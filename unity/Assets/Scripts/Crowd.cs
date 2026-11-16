// The crowd: a fan in (nearly) every seat, drawn with GPU instancing in batches of 1,023.
// The fans are people made in Blender (scripts/blender/make_fans.py -> Resources/Crowd):
// men and women of different builds, seated (and some standing in the back rows), each
// with a level of detail for the near rows and one for the far rows; the farthest seats
// get a simple block figure. Each fan has his own shirt (most in the home club's colours,
// some white or black, a block of the visitors' fans in theirs), trousers, skin tone and
// hair. Home fans jump up and throw their arms in the air for a home goal, the visitors'
// fans for theirs, and everyone claps in the tense moments.
using System.Collections.Generic;
using UnityEngine;

namespace Nhl3D
{
    public class Crowd : MonoBehaviour
    {
        public const int Layer = 8; // the crowd's layer: the spotlights over the ice leave it out
        const float M = 3.28084f;
        public float exciteHome, exciteAway, clap; // 0..1, set by the bridge
        float shownHome, shownAway, shownClap;
        public Transform viewer; // the camera, for the levels of detail

        struct Fan { public Matrix4x4 m; public Vector4 shirt, skin, hair, pants, fan; public int kind; public Vector3 pos; }
        readonly List<Fan> fans = new List<Fan>();
        Mesh[] near, far; Mesh block;
        Material mat;
        // the batches for this frame, rebuilt as the camera moves
        readonly List<(Mesh mesh, Matrix4x4[] m, MaterialPropertyBlock b, int n)> batches = new List<(Mesh, Matrix4x4[], MaterialPropertyBlock, int)>();
        Vector3 lastView = new Vector3(9999, 0, 0);
        float nextLod;

        static readonly string[] Kinds = { "fan_m", "fan_f", "fan_h", "fan_s" };

        public void Fill(List<(Vector3 pos, Vector3 face)> seats, int capacity, Color home, Color home2, Color away, Color away2)
        {
            mat = Mats.Crowd();
            block = BlockFan();
            near = new Mesh[Kinds.Length]; far = new Mesh[Kinds.Length];
            for (int k = 0; k < Kinds.Length; k++)
            {
                near[k] = LoadMesh($"Crowd/{Kinds[k]}") ?? block;
                far[k] = LoadMesh($"Crowd/{Kinds[k]}_far") ?? block;
            }
            // which way the fan models face (their feet are in front of them, seated)
            var turn = Quaternion.identity;
            if (near[0] != block) turn = Facing(near[0]);
            var rng = new System.Random(capacity);
            float fill = Mathf.Clamp01(capacity / (float)Mathf.Max(1, seats.Count)) * 0.985f;
            float maxY = 0; foreach (var s in seats) maxY = Mathf.Max(maxY, s.pos.y);
            // a block of the visitors' fans: a wedge of seats in one corner
            float awayAngle = (float)rng.NextDouble() * Mathf.PI * 2;
            Color[] skins = { new Color(0.96f, 0.8f, 0.69f), new Color(0.92f, 0.74f, 0.6f), new Color(0.8f, 0.6f, 0.45f), new Color(0.62f, 0.44f, 0.31f), new Color(0.42f, 0.29f, 0.2f), new Color(0.3f, 0.2f, 0.14f) };
            Color[] hairs = { new Color(0.08f, 0.06f, 0.05f), new Color(0.2f, 0.13f, 0.08f), new Color(0.38f, 0.26f, 0.15f), new Color(0.75f, 0.6f, 0.38f), new Color(0.55f, 0.55f, 0.55f) };
            foreach (var (pos, face) in seats)
            {
                if (rng.NextDouble() > fill) continue;
                double r = rng.NextDouble();
                float ang = Mathf.Atan2(pos.z, pos.x);
                bool awayBlock = Mathf.Abs(Mathf.DeltaAngle(ang * Mathf.Rad2Deg, awayAngle * Mathf.Rad2Deg)) < 14f && rng.NextDouble() < 0.7;
                Color shirt; float side;
                if (awayBlock) { shirt = r < 0.65 ? away : r < 0.85 ? away2 : Color.white; side = -1; }
                else if (r < 0.48) { shirt = home; side = 1; }
                else if (r < 0.6) { shirt = home2; side = 1; }
                else if (r < 0.72) { shirt = Color.white; side = 1; }
                else if (r < 0.84) { shirt = new Color(0.1f, 0.1f, 0.11f); side = 0.6f; }
                else if (r < 0.9) { shirt = new Color(0.45f, 0.45f, 0.47f); side = 0.6f; }
                else if (r < 0.94) { shirt = away; side = -1; }
                else { shirt = Color.HSVToRGB((float)rng.NextDouble(), 0.45f, 0.65f); side = 0; }
                shirt *= 0.82f + (float)rng.NextDouble() * 0.25f;
                var skin = skins[rng.Next(skins.Length)] * (0.92f + (float)rng.NextDouble() * 0.1f);
                var hair = rng.NextDouble() < 0.18 ? (Vector4)(home * 0.9f) : (Vector4)hairs[rng.Next(hairs.Length)]; // some in a club cap
                var pants = rng.NextDouble() < 0.6 ? new Color(0.12f, 0.14f, 0.2f) : rng.NextDouble() < 0.5 ? new Color(0.1f, 0.1f, 0.1f) : new Color(0.45f, 0.4f, 0.33f);
                // standing room at the very back
                int kind = pos.y > maxY - 1.0f && rng.NextDouble() < 0.6 ? 3 : rng.Next(3);
                float sc = M * (0.95f + (float)rng.NextDouble() * 0.1f);
                var rot = Quaternion.LookRotation(face, Vector3.up) * turn * Quaternion.Euler(0, (float)(rng.NextDouble() - 0.5) * 16f, 0);
                fans.Add(new Fan { m = Matrix4x4.TRS(pos, rot, Vector3.one * sc), shirt = shirt, skin = skin, hair = hair, pants = pants, fan = new Vector4(side, (float)rng.NextDouble(), 0, 0), kind = kind, pos = pos });
            }
        }

        public int Count => fans.Count;

        static Mesh LoadMesh(string path)
        {
            var go = Resources.Load<GameObject>(path);
            var mf = go ? go.GetComponentInChildren<MeshFilter>() : null;
            if (!mf) return null;
            // the file's units and axes live on its objects' transforms: bake them into the mesh (metres, y up)
            var mtx = mf.transform.localToWorldMatrix;
            var m = Instantiate(mf.sharedMesh);
            var v = m.vertices; var n = m.normals;
            for (int i = 0; i < v.Length; i++) v[i] = mtx.MultiplyPoint3x4(v[i]);
            for (int i = 0; i < n.Length; i++) n[i] = mtx.MultiplyVector(n[i]).normalized;
            m.vertices = v; if (n.Length == v.Length) m.normals = n;
            m.RecalculateBounds();
            // stand them on the floor
            float lo = m.bounds.min.y;
            for (int i = 0; i < v.Length; i++) v[i].y -= lo;
            m.vertices = v; m.RecalculateBounds();
            return m;
        }

        /// The rotation that turns a fan model to face +z (a seated fan's feet are ahead of him).
        static Quaternion Facing(Mesh m)
        {
            var v = m.vertices; Vector3 feet = Vector3.zero; int n = 0;
            var b = m.bounds;
            foreach (var p in v) if (p.y < b.min.y + b.size.y * 0.12f) { feet += p; n++; }
            if (n == 0) return Quaternion.identity;
            feet /= n; feet.y = 0;
            var c = b.center; c.y = 0;
            var f = (feet - c).normalized;
            return f.sqrMagnitude > 0.5f ? Quaternion.FromToRotation(f, Vector3.forward) : Quaternion.identity;
        }

        void Rebuild()
        {
            batches.Clear();
            var groups = new Dictionary<Mesh, List<Fan>>();
            var cam = viewer ? viewer.position : Vector3.zero;
            foreach (var f in fans)
            {
                float d = Vector3.Distance(cam, f.pos);
                var mesh = d < 95f ? near[f.kind] : d < 240f ? far[f.kind] : block;
                if (!groups.TryGetValue(mesh, out var list)) groups[mesh] = list = new List<Fan>();
                list.Add(f);
            }
            foreach (var kv in groups)
            {
                var list = kv.Value;
                for (int i = 0; i < list.Count; i += 1023)
                {
                    int n = Mathf.Min(1023, list.Count - i);
                    var ms = new Matrix4x4[n]; var sh = new Vector4[n]; var sk = new Vector4[n]; var ha = new Vector4[n]; var pa = new Vector4[n]; var fa = new Vector4[n];
                    for (int j = 0; j < n; j++) { var f = list[i + j]; ms[j] = f.m; sh[j] = f.shirt; sk[j] = f.skin; ha[j] = f.hair; pa[j] = f.pants; fa[j] = f.fan; }
                    var b = new MaterialPropertyBlock();
                    b.SetVectorArray("_Color", sh); b.SetVectorArray("_Skin", sk); b.SetVectorArray("_Hair", ha); b.SetVectorArray("_Pants", pa); b.SetVectorArray("_Fan", fa);
                    batches.Add((kv.Key, ms, b, n));
                }
            }
        }

        void Update()
        {
            if (fans.Count == 0) return;
            if (Time.time > nextLod && viewer && (viewer.position - lastView).sqrMagnitude > 64f) { Rebuild(); lastView = viewer.position; nextLod = Time.time + 0.4f; }
            else if (batches.Count == 0) Rebuild();
            shownHome = Mathf.MoveTowards(shownHome, exciteHome, Time.deltaTime * (exciteHome > shownHome ? 3f : 0.5f));
            shownAway = Mathf.MoveTowards(shownAway, exciteAway, Time.deltaTime * (exciteAway > shownAway ? 3f : 0.5f));
            shownClap = Mathf.MoveTowards(shownClap, clap, Time.deltaTime * 1.5f);
            Shader.SetGlobalFloat("_ExciteHome", shownHome);
            Shader.SetGlobalFloat("_ExciteAway", shownAway);
            Shader.SetGlobalFloat("_Clap", shownClap);
            foreach (var (mesh, m, b, n) in batches)
                Graphics.DrawMeshInstanced(mesh, 0, mat, m, n, b, UnityEngine.Rendering.ShadowCastingMode.Off, true, Layer);
        }

        /// A simple seated figure for the farthest seats (its colours mark the parts like the real fans').
        static Mesh BlockFan()
        {
            var v = new List<Vector3>(); var c = new List<Color>(); var tri = new List<int>();
            void Box(Vector3 ctr, Vector3 size, Color col)
            {
                Vector3 h = size / 2;
                Vector3[] k = { new Vector3(-h.x, -h.y, -h.z), new Vector3(h.x, -h.y, -h.z), new Vector3(h.x, h.y, -h.z), new Vector3(-h.x, h.y, -h.z), new Vector3(-h.x, -h.y, h.z), new Vector3(h.x, -h.y, h.z), new Vector3(h.x, h.y, h.z), new Vector3(-h.x, h.y, h.z) };
                int[][] faces = { new[] { 0, 3, 2, 1 }, new[] { 4, 5, 6, 7 }, new[] { 0, 1, 5, 4 }, new[] { 3, 7, 6, 2 }, new[] { 0, 4, 7, 3 }, new[] { 1, 2, 6, 5 } };
                foreach (var f in faces) { int s = v.Count; foreach (var i in f) { v.Add(ctr + k[i]); c.Add(col); } tri.AddRange(new[] { s, s + 1, s + 2, s, s + 2, s + 3 }); }
            }
            // in metres, like the real fans (the crowd scales them to feet)
            Box(new Vector3(0, 0.22f, 0.2f), new Vector3(0.36f, 0.16f, 0.4f), new Color(0, 0, 1, 0)); // lap (trousers)
            Box(new Vector3(0, 0.6f, 0), new Vector3(0.4f, 0.52f, 0.23f), new Color(0, 0, 0, 0)); // torso (shirt)
            Box(new Vector3(0, 0.96f, 0.01f), new Vector3(0.18f, 0.21f, 0.2f), new Color(0, 1, 0, 0)); // head (skin)
            var m = new Mesh();
            m.SetVertices(v); m.SetColors(c); m.SetTriangles(tri, 0);
            m.RecalculateNormals(); m.RecalculateBounds();
            return m;
        }
    }
}
