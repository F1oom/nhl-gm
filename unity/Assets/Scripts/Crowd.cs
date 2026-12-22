// The crowd: a fan in (nearly) every seat, drawn with GPU instancing, a section of seats at a time: a section the camera
// can't see isn't drawn, and one that fills little of the picture gets the lighter models.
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
        const float M = 3.28084f;
        public float exciteHome, exciteAway, clap; // 0..1, set by the bridge
        float shownHome, shownAway, shownClap;
        public Camera viewer; // the camera, for the sections it sees and their levels of detail
        public bool everyone; // draw every section, whatever the camera sees (while the ice's reflection is made)

        class Section { public Bounds box; public int kind; public Matrix4x4[] m; public MaterialPropertyBlock b; }
        readonly List<Section> sections = new List<Section>();
        Mesh[] near, far; Mesh block;
        Material mat;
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
            var byPlace = new Dictionary<(int, int, int), (List<Matrix4x4> m, List<Vector4> a, List<Vector4> b)>();
            Vector4 Lin(Color c) => c.linear;
            mat.SetVectorArray("_Skins", System.Array.ConvertAll(skins, Lin));
            var caps = new List<Vector4>(System.Array.ConvertAll(hairs, Lin)); caps.Add(Lin(home * 0.9f)); // the last one: a club cap
            mat.SetVectorArray("_Hairs", caps);
            mat.SetVectorArray("_Pants", new[] { Lin(new Color(0.12f, 0.14f, 0.2f)), Lin(new Color(0.1f, 0.1f, 0.1f)), Lin(new Color(0.45f, 0.4f, 0.33f)) });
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
                int skin = rng.Next(skins.Length); float pale = 0.84f + (float)rng.NextDouble() * 0.2f;
                int hair = rng.NextDouble() < 0.18 ? hairs.Length : rng.Next(hairs.Length); // some in a club cap
                int pants = rng.NextDouble() < 0.6 ? 0 : rng.NextDouble() < 0.5 ? 1 : 2;
                // standing room at the very back
                int kind = pos.y > maxY - 1.0f && rng.NextDouble() < 0.6 ? 3 : rng.Next(3);
                float sc = M * (0.95f + (float)rng.NextDouble() * 0.1f);
                var rot = Quaternion.LookRotation(face, Vector3.up) * turn * Quaternion.Euler(0, (float)(rng.NextDouble() - 0.5) * 16f, 0);
                var key = (kind, Mathf.FloorToInt((ang + Mathf.PI) / (Mathf.PI * 2) * 23.99f), Mathf.FloorToInt(pos.y / 24f)); // a slice of the bowl, 24 ft of height at a time
                if (!byPlace.TryGetValue(key, out var g)) byPlace[key] = g = (new List<Matrix4x4>(), new List<Vector4>(), new List<Vector4>());
                g.m.Add(Matrix4x4.TRS(pos, rot, Vector3.one * sc));
                var sh = shirt.linear;
                g.a.Add(new Vector4(sh.r, sh.g, sh.b, (float)rng.NextDouble() * 0.999f + (side > 0.5f ? 2 : side < -0.5f ? 4 : 0)));
                g.b.Add(new Vector4(skin, hair, pants, pale));
                Count++;
            }
            const int Most = 250; // (what fits in one draw on the web)
            foreach (var kv in byPlace)
                for (int i = 0; i < kv.Value.m.Count; i += Most)
                {
                    int n = Mathf.Min(Most, kv.Value.m.Count - i);
                    var s = new Section { kind = kv.Key.Item1, m = kv.Value.m.GetRange(i, n).ToArray(), b = new MaterialPropertyBlock() };
                    s.b.SetVectorArray("_FanA", kv.Value.a.GetRange(i, n)); s.b.SetVectorArray("_FanB", kv.Value.b.GetRange(i, n));
                    s.box = new Bounds(s.m[0].GetColumn(3), Vector3.zero);
                    foreach (var m in s.m) s.box.Encapsulate((Vector3)m.GetColumn(3));
                    s.box.Expand(new Vector3(6, 14, 6));
                    sections.Add(s);
                }
        }

        public int Count { get; private set; }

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

        readonly Plane[] planes = new Plane[6];
        void LateUpdate()
        {
            if (sections.Count == 0 || !viewer) return;
            shownHome = Mathf.MoveTowards(shownHome, exciteHome, Time.deltaTime * (exciteHome > shownHome ? 3f : 0.5f));
            shownAway = Mathf.MoveTowards(shownAway, exciteAway, Time.deltaTime * (exciteAway > shownAway ? 3f : 0.5f));
            shownClap = Mathf.MoveTowards(shownClap, clap, Time.deltaTime * 1.5f);
            Shader.SetGlobalFloat("_ExciteHome", shownHome);
            Shader.SetGlobalFloat("_ExciteAway", shownAway);
            Shader.SetGlobalFloat("_Clap", shownClap);
            GeometryUtility.CalculateFrustumPlanes(viewer, planes);
            var at = viewer.transform.position;
            float zoom = Mathf.Tan(viewer.fieldOfView * 0.5f * Mathf.Deg2Rad) / 0.36f; // a long lens brings them closer
            foreach (var s in sections)
            {
                Mesh mesh;
                if (everyone) mesh = block;
                else
                {
                    if (!GeometryUtility.TestPlanesAABB(planes, s.box)) continue;
                    float d = Mathf.Sqrt(s.box.SqrDistance(at)) * zoom;
                    mesh = d < 65f ? near[s.kind] : d < 190f ? far[s.kind] : block;
                }
                Graphics.DrawMeshInstanced(mesh, 0, mat, s.m, s.m.Length, s.b, UnityEngine.Rendering.ShadowCastingMode.Off, false);
            }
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
