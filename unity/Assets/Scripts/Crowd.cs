// The crowd: a fan in (nearly) every seat, and the people who work the game (coaches, the scorer's table). They are drawn many at a
// time, a section of seats at once: a section the camera can't see isn't drawn, a near one gets full figures, one farther off a
// lighter version, and the far rows are flat pictures of the same people (CrowdFar.shader), taken here as the arena loads.
// Each fan has his own build, face, hair, clothes, hat and habits. What he does comes from his own number and
// the building's mood (CrowdMood.cs).
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace Nhl3D
{
    public class Crowd : MonoBehaviour
    {
        const float M = 3.28084f; const int Most = 250; // (what fits in one draw on the web)
        public float full = 30f, lighter = 82f; // feet from the camera (through a normal lens) to which each version is drawn
        public Camera viewer; // the camera, for the sections it sees and their levels of detail
        public CrowdMood mood;
        public bool everyone; // draw every section, whatever the camera sees (while the ice's reflection is made)
        public int Count { get; private set; }

        // what a fan can have: the bits in _FanC.y (1 to 7 are make_fans.py's parts)
        const int Short = 1 << 1, Long = 1 << 2, Cap = 1 << 3, Toque = 1 << 4, Scarf = 1 << 5, Cup = 1 << 6, Phone = 1 << 7, Mirrored = 1 << 8, Sweater = 1 << 9, Jacket = 1 << 10, Beard = 1 << 11;
        const int Man = 0, Woman = 1, Heavy = 2, Older = 3;

        struct Fan { public Matrix4x4 m; public Vector4 a, b, c; public int job; }
        class Batch
        {
            public Matrix4x4[] m; public MaterialPropertyBlock b = new MaterialPropertyBlock();
            readonly Vector4[] pose; readonly CrowdMood.Self[] who; int seen = -99;
            public Batch(List<Fan> f)
            {
                m = f.ConvertAll(x => x.m).ToArray();
                b.SetVectorArray("_FanA", f.ConvertAll(x => x.a)); b.SetVectorArray("_FanB", f.ConvertAll(x => x.b)); b.SetVectorArray("_FanC", f.ConvertAll(x => x.c));
                pose = new Vector4[m.Length]; who = f.ConvertAll(x => new CrowdMood.Self(x.a.w, (int)x.c.y, x.job)).ToArray();
            }
            /// Works out what each of them is doing: every frame up close, now and then far off.
            public void Act(CrowdMood mood, int every)
            {
                if (Time.frameCount - seen < every) return;
                seen = Time.frameCount; for (int i = 0; i < pose.Length; i++) pose[i] = mood.Pose(who[i]);
                b.SetVectorArray("_FanP", pose);
            }
        }
        class Section { public Bounds box; public Batch all; public readonly Batch[] kinds = new Batch[4]; }
        readonly List<Section> sections = new List<Section>();
        Material[,] mats; Material farMat; Mesh card; RenderTexture shots;

        static readonly Color[] Hairs = { new Color(0.08f, 0.06f, 0.05f), new Color(0.2f, 0.13f, 0.08f), new Color(0.38f, 0.26f, 0.15f), new Color(0.72f, 0.56f, 0.34f), new Color(0.62f, 0.61f, 0.6f), new Color(0.42f, 0.2f, 0.1f) };
        static readonly Color[] Trousers = { new Color(0.13f, 0.17f, 0.27f), new Color(0.2f, 0.26f, 0.38f), new Color(0.09f, 0.09f, 0.1f), new Color(0.47f, 0.41f, 0.32f), new Color(0.3f, 0.3f, 0.31f) };
        Color[] cloth;

        public void Fill(List<(Vector3 pos, Vector3 face)> seats, List<(Vector3 pos, Vector3 face, int job, bool home)> staff, int capacity, Color home, Color home2, Color away, Color away2)
        {
            if (!FanData.Load()) return;
            cloth = new[] { home, home2, away, away2, new Color(0.9f, 0.9f, 0.9f), new Color(0.08f, 0.08f, 0.09f), new Color(0.4f, 0.41f, 0.43f), new Color(0.12f, 0.15f, 0.26f), new Color(0.45f, 0.33f, 0.22f), new Color(0.3f, 0.36f, 0.28f) };
            Dress();
            rng = new System.Random(capacity);
            float fill = Mathf.Clamp01(capacity / (float)Mathf.Max(1, seats.Count)) * 0.97f;
            // a block of the visitors' fans: a wedge of seats in one corner
            float awayAngle = R() * 360f;
            var byPlace = new Dictionary<(int, int), List<Fan>>();
            foreach (var (pos, face) in seats)
            {
                if (R() > fill) continue;
                float ang = Mathf.Atan2(pos.z, pos.x) * Mathf.Rad2Deg;
                bool theirs = Mathf.Abs(Mathf.DeltaAngle(ang, awayAngle)) < 14f && R() < 0.7f;
                var key = (Mathf.FloorToInt((ang + 180f) / 360f * 23.99f), Mathf.FloorToInt(pos.y / 24f)); // a slice of the bowl, 24 ft of height at a time
                if (!byPlace.TryGetValue(key, out var list)) byPlace[key] = list = new List<Fan>();
                list.Add(Someone(pos, face, theirs)); Count++;
            }
            foreach (var list in byPlace.Values) for (int i = 0; i < list.Count; i += Most) Add(list.GetRange(i, Mathf.Min(Most, list.Count - i)));
            foreach (float side in new[] { 1f, -1f })
            {
                var crew = new List<Fan>(); foreach (var s in staff) if (s.pos.z * side > 0) crew.Add(Staff(s.pos, s.face, s.job, s.home));
                if (crew.Count > 0) Add(crew);
            }
        }

        System.Random rng;
        float R() => (float)rng.NextDouble();
        bool Chance(float p) => R() < p;
        int One(params float[] odds) { float r = R(); for (int i = 0; i < odds.Length; i++) { r -= odds[i]; if (r < 0) return i; } return odds.Length - 1; }

        void Add(List<Fan> f)
        {
            var s = new Section { all = new Batch(f), box = new Bounds(f[0].m.GetColumn(3), Vector3.zero) };
            foreach (var x in f) s.box.Encapsulate((Vector3)x.m.GetColumn(3));
            s.box.Expand(new Vector3(6, 14, 6));
            for (int k = 0; k < 4; k++) { var of = f.FindAll(x => (int)x.c.z == k); if (of.Count > 0) s.kinds[k] = new Batch(of); }
            sections.Add(s);
        }

        Matrix4x4 At(Vector3 pos, Vector3 face, float size, float turn) => Matrix4x4.TRS(pos, Quaternion.LookRotation(face, Vector3.up) * Quaternion.Euler(0, turn, 0), Vector3.one * (M * size));

        /// A face and hair to go with it, for a man (faces 0 to 5) or a woman (6 to 11).
        (int face, int hair) Head(bool man)
        {
            int f = man ? One(0.28f, 0.2f, 0.12f, 0.14f, 0.09f, 0.17f) : 6 + One(0.3f, 0.2f, 0.12f, 0.15f, 0.15f, 0.08f);
            int hair = f == 2 || f == 8 ? (Chance(0.8f) ? 4 : 1) : f == 3 || f == 4 || f == 5 || f >= 9 ? (Chance(0.85f) ? 0 : 1) : One(0.2f, 0.32f, 0.22f, 0.16f, 0.04f, 0.06f);
            return (f, hair);
        }

        Fan Someone(Vector3 pos, Vector3 face, bool theirs)
        {
            int kind = One(0.42f, 0.26f, 0.2f, 0.12f); bool man = kind == Man || kind == Heavy; var (f, hair) = Head(man);
            Color shirt; int second, side, bits = 0; float r = R();
            if (theirs) { bool alt = r > 0.7f; shirt = alt ? cloth[4] : cloth[2]; second = alt ? 2 : 3; side = 2; bits |= Sweater; }
            else if (r < 0.44f) { shirt = cloth[0]; second = 1; side = 1; if (Chance(0.75f)) bits |= Sweater; }
            else if (r < 0.60f) { shirt = cloth[4]; second = 0; side = 1; if (Chance(0.75f)) bits |= Sweater; }
            else if (r < 0.66f) { shirt = cloth[1]; second = 0; side = 1; }
            else if (r < 0.70f) { shirt = cloth[2]; second = 3; side = 2; bits |= Sweater; }
            else if (r < 0.93f) { shirt = cloth[5 + rng.Next(5)]; second = Chance(0.4f) ? 0 : 4; side = Chance(0.8f) ? 1 : 0; if (Chance(0.6f)) bits |= Jacket; }
            else { shirt = Color.HSVToRGB(R(), 0.4f, 0.55f); second = 4; side = 0; if (Chance(0.4f)) bits |= Jacket; }
            shirt *= 0.86f + R() * 0.2f;
            bits |= man ? (Chance(0.05f) ? Long : Short) : Chance(kind == Older ? 0.45f : 0.12f) ? Short : Long;
            int hat = side == 2 ? 2 : Chance(0.7f) ? 0 : Chance(0.5f) ? 5 : 1;
            float h = R(); if (h < (man ? 0.2f : 0.07f)) bits |= Cap; else if (h < (man ? 0.27f : 0.16f)) bits |= Toque;
            if (Chance(0.06f)) bits |= Scarf;
            float held = R(); if (held < 0.13f) bits |= Cup; else if (held < 0.21f) bits |= Phone;
            if (man && Chance(0.3f)) bits |= Beard;
            if (Chance(0.5f)) bits |= Mirrored;
            float size = Chance(0.06f) ? 0.72f + R() * 0.12f : 0.95f + R() * 0.1f; // (some have brought the kids)
            return Make(At(pos, face, size, (R() - 0.5f) * 18f), shirt, side, f, hair, One(0.36f, 0.22f, 0.22f, 0.12f, 0.08f), second, hat, bits, kind, 0);
        }

        /// A coach behind his bench (job 1), arms folded, in a suit; or somebody at a desk (job 2) in a club jacket.
        Fan Staff(Vector3 pos, Vector3 face, int job, bool home)
        {
            int kind = job == 1 ? (Chance(0.6f) ? Man : Heavy) : rng.Next(4); bool man = kind == Man || kind == Heavy; var (f, hair) = Head(man);
            var suit = job == 1 ? (Chance(0.4f) ? new Color(0.07f, 0.07f, 0.08f) : Chance(0.5f) ? new Color(0.09f, 0.11f, 0.18f) : new Color(0.2f, 0.2f, 0.22f)) : cloth[home ? 0 : 5] * 0.7f;
            return Make(At(pos, face, 1f + R() * 0.05f, (R() - 0.5f) * 24f), suit, 0, f, hair, 2, 4, 0, (man ? Short : Long) | Jacket | (Chance(0.5f) ? Mirrored : 0) | (man && Chance(0.3f) ? Beard : 0), kind, job);
        }

        Fan Make(Matrix4x4 m, Color shirt, int side, int face, int hair, int trousers, int second, int hat, int bits, int kind, int job)
        {
            var s = shirt.linear;
            return new Fan { m = m, a = new Vector4(s.r, s.g, s.b, R() * 0.999f + side * 2), b = new Vector4(face, hair, trousers, 0.88f + R() * 0.16f), c = new Vector4(second + 16 * hat, bits, kind, 0), job = job };
        }

        /// A club's crest, for its fans' sweaters.
        public void Crest(bool home, Texture2D tex) { if (mats != null) foreach (var m in mats) m.SetTexture(home ? "_CrestH" : "_CrestA", tex); }

        /// The materials, and the colours all the fans draw from.
        void Dress()
        {
            Vector4 Lin(Color c) => c.linear;
            Shader.SetGlobalVectorArray("_Skins", System.Array.ConvertAll(FanData.skins, Lin)); Shader.SetGlobalVectorArray("_Hairs", System.Array.ConvertAll(Hairs, Lin));
            Shader.SetGlobalVectorArray("_Pants", System.Array.ConvertAll(Trousers, Lin)); Shader.SetGlobalVectorArray("_Cloth", System.Array.ConvertAll(cloth, Lin));
            var faces = Resources.Load<Texture2D>("Crowd/faces"); mats = new Material[4, 2];
            for (int k = 0; k < 4; k++) for (int l = 0; l < 2; l++)
            {
                var b = FanData.bodies[k, l]; var m = mats[k, l] = Mats.Crowd("NHL/Crowd"); m.SetTexture("_Places", b.places); m.SetTexture("_Norms", b.norms); m.SetFloat("_Step", b.step); m.SetTexture("_Faces", faces);
            }
            farMat = Mats.Crowd("NHL/CrowdFar"); card = MeshKit.Build(new List<Vector3> { new Vector3(-0.5f, 0, 0), new Vector3(0.5f, 0, 0), new Vector3(0.5f, 1, 0), new Vector3(-0.5f, 1, 0) }, new List<Vector2> { Vector2.zero, Vector2.right, Vector2.one, Vector2.up }, new List<int> { 0, 2, 1, 0, 3, 2 });
            card.bounds = new Bounds(Vector3.up, Vector3.one * 4); Shoot();
        }

        /// The far rows' pictures: every body in every pose from five sides, in one sheet.
        void Shoot()
        {
            const int W = 72, H = 132, Across = 19; const float Half = 0.65f, Foot = -0.06f, Top = 2.34f; int views = 5, cells = 4 * FanData.poses * views, down = (cells + Across - 1) / Across;
            shots = new RenderTexture(W * Across, H * down, 16, RenderTextureFormat.ARGB32, RenderTextureReadWrite.Linear) { useMipMap = true, autoGenerateMips = false, filterMode = FilterMode.Trilinear, wrapMode = TextureWrapMode.Clamp, name = "FarFans" };
            shots.Create();
            var mat = new Material(Shader.Find("Hidden/NHL/CrowdShot")); var cb = new CommandBuffer { name = "FarFans" }; var pb = new MaterialPropertyBlock();
            cb.SetRenderTarget(shots); cb.ClearRenderTarget(true, true, Color.clear);
            // the camera stands in front of him (+z) and a little above, and he turns
            var from = new Vector3(0, 0, 5); var look = Matrix4x4.Scale(new Vector3(1, 1, -1)) * Matrix4x4.TRS(from, Quaternion.LookRotation(Vector3.back), Vector3.one).inverse;
            cb.SetViewProjectionMatrices(look, Matrix4x4.Ortho(-Half, Half, Foot, Top, 1f, 9f));
            var tilt = Quaternion.Euler(9f, 0, 0);
            for (int k = 0; k < 4; k++)
            {
                var b = FanData.bodies[k, 0];
                for (int p = 0; p < FanData.poses; p++) for (int s = 0; s < views; s++)
                {
                    int cell = (k * FanData.poses + p) * views + s;
                    cb.SetViewport(new Rect(cell % Across * W + 1, cell / Across * H, W - 2, H));
                    pb.SetTexture("_Places", b.places); pb.SetTexture("_Norms", b.norms); pb.SetFloat("_Step", b.step); pb.SetFloat("_Pose", p); pb.SetFloat("_Hair", k == Woman ? 2 : 1);
                    cb.DrawMesh(b.mesh, Matrix4x4.Rotate(tilt * Quaternion.Euler(0, -45f * s, 0)), mat, 0, 0, pb);
                }
            }
            Graphics.ExecuteCommandBuffer(cb); cb.Release(); shots.GenerateMips(); Destroy(mat);
            farMat.SetTexture("_Shots", shots); farMat.SetVector("_Cell", new Vector4(1f / Across, 1f / down, Across, 0)); farMat.SetVector("_Frame", new Vector4(Half, Foot, Top, 0));
        }

        void OnDestroy() { if (shots) shots.Release(); if (mats != null) foreach (var m in mats) Destroy(m); if (farMat) Destroy(farMat); }

        readonly Plane[] planes = new Plane[6];
        void LateUpdate()
        {
            if (sections.Count == 0 || !viewer) return;
            GeometryUtility.CalculateFrustumPlanes(viewer, planes);
            var at = viewer.transform.position;
            float zoom = Mathf.Tan(viewer.fieldOfView * 0.5f * Mathf.Deg2Rad) / 0.36f; // a long lens brings them closer
            int turn = 0;
            foreach (var s in sections)
            {
                turn++;
                float d = Mathf.Sqrt(s.box.SqrDistance(at)) * zoom;
                if (!everyone && !GeometryUtility.TestPlanesAABB(planes, s.box)) continue;
                if (everyone || d > lighter) { s.all.Act(mood, 5 + turn % 3); Draw(card, farMat, s.all); continue; }
                int l = d < full ? 0 : 1;
                for (int k = 0; k < 4; k++) if (s.kinds[k] != null) { s.kinds[k].Act(mood, 1); Draw(FanData.bodies[k, l].mesh, mats[k, l], s.kinds[k]); }
            }
        }

        static void Draw(Mesh mesh, Material mat, Batch b) => Graphics.DrawMeshInstanced(mesh, 0, mat, b.m, b.m.Length, b.b, ShadowCastingMode.Off, false);
    }
}
