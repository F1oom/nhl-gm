// The crowd: a fan in (nearly) every seat, and the people who work the game (coaches, the scorer's table). They are drawn many at a
// time, a section of seats at once: a section the camera can't see isn't drawn, a near one gets full figures, one farther off a
// lighter version, and the far rows are flat pictures of the same people (CrowdFar.shader), taken here as the arena loads.
// Each fan has his own build, face, hair, clothes, hat and habits. About three in five wear a club's jersey: any the club has, but
// most of them tonight's or the home one, with one of its players' numbers on the back (Wear.cginc). What he does comes from his own number and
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
        const int Short = 1 << 1, Long = 1 << 2, Cap = 1 << 3, Toque = 1 << 4, Scarf = 1 << 5, Cup = 1 << 6, Phone = 1 << 7, Mirrored = 1 << 8, Sweater = 1 << 9, Jacket = 1 << 10, Beard = 1 << 11, Parka = 1 << 12, Mitts = 1 << 13;
        public float cold = -1f; // outdoors: how cold it is (0 to 1): what they've come in (Before Fill.)
        const int Man = 0, Woman = 1, Heavy = 2, Older = 3;

        struct Fan { public Matrix4x4 m; public Vector4 a, b, c; public int job; public Seat seat; }
        class Batch
        {
            public Matrix4x4[] m; public MaterialPropertyBlock b = new MaterialPropertyBlock();
            readonly Vector4[] pose; readonly CrowdMood.Self[] who; readonly bool[] gone; readonly Fan[] fans; int seen = -99; float at = -9f;
            public Batch(List<Fan> f)
            {
                m = f.ConvertAll(x => x.m).ToArray();
                b.SetVectorArray("_FanA", f.ConvertAll(x => x.a)); b.SetVectorArray("_FanB", f.ConvertAll(x => x.b)); b.SetVectorArray("_FanC", f.ConvertAll(x => x.c));
                pose = new Vector4[m.Length]; gone = new bool[m.Length]; fans = f.ToArray(); who = f.ConvertAll(x => new CrowdMood.Self(x.a.w, (int)x.c.y, x.job)).ToArray();
            }
            /// Works out what each of them is doing: every frame up close, now and then far off.
            public void Act(CrowdMood mood, int every, Crowd crowd)
            {
                if (Time.frameCount - seen < every) return;
                bool watched = Time.time - at < 0.7f; seen = Time.frameCount; at = Time.time;
                for (int i = 0; i < pose.Length; i++)
                {
                    pose[i] = mood.Pose(who[i]); bool left = pose[i].w >= 128;
                    if (left && !gone[i] && watched) crowd.Leave(fans[i]); // (one who went while nobody was looking has gone already)
                    gone[i] = left;
                }
                b.SetVectorArray("_FanP", pose);
            }
        }
        class Section { public Bounds box; public Batch all; public readonly Batch[] kinds = new Batch[4]; }
        readonly List<Section> sections = new List<Section>();
        Material[,] mats; Material farMat; Mesh card; RenderTexture shots, places;

        static readonly Color[] Hairs = { new Color(0.08f, 0.06f, 0.05f), new Color(0.2f, 0.13f, 0.08f), new Color(0.38f, 0.26f, 0.15f), new Color(0.72f, 0.56f, 0.34f), new Color(0.62f, 0.61f, 0.6f), new Color(0.42f, 0.2f, 0.1f) };
        static readonly Color[] Trousers = { new Color(0.13f, 0.17f, 0.27f), new Color(0.2f, 0.26f, 0.38f), new Color(0.09f, 0.09f, 0.1f), new Color(0.47f, 0.41f, 0.32f), new Color(0.3f, 0.3f, 0.31f) };
        Color[] cloth;

        public void Fill(List<Seat> seats, List<(Vector3 pos, Vector3 face, int job, bool home)> staff, int capacity, Color home, Color home2, Color away, Color away2)
        {
            if (!FanData.Load()) return;
            cloth = new[] { home, home2, away, away2, new Color(0.9f, 0.9f, 0.9f), new Color(0.08f, 0.08f, 0.09f), new Color(0.4f, 0.41f, 0.43f), new Color(0.12f, 0.15f, 0.26f), new Color(0.45f, 0.33f, 0.22f), new Color(0.3f, 0.36f, 0.28f) };
            Dress();
            rng = new System.Random(capacity);
            float fill = Mathf.Clamp01(capacity / (float)Mathf.Max(1, seats.Count)) * 0.98f;
            // a block of the visitors' fans: a wedge of seats in one corner
            float awayAngle = R() * 360f;
            var byPlace = new Dictionary<(int, int), List<Fan>>();
            foreach (var seat in seats)
            {
                var (pos, face) = (seat.pos, seat.face);
                if (R() > fill) continue;
                float ang = Mathf.Atan2(pos.z, pos.x) * Mathf.Rad2Deg;
                bool theirs = Mathf.Abs(Mathf.DeltaAngle(ang, awayAngle)) < 14f && R() < 0.7f;
                var key = (Mathf.FloorToInt((ang + 180f) / 360f * (cold >= 0 ? 47.99f : 23.99f)), Mathf.FloorToInt(pos.y / 24f)); // a slice of the bowl, 24 ft of height at a time
                if (!byPlace.TryGetValue(key, out var list)) byPlace[key] = list = new List<Fan>();
                var fan = Someone(pos, face, theirs); fan.seat = seat; list.Add(fan); Count++;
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
            Color shirt; int second, side, bits = 0; float r = R(), jersey = 0;
            void In(bool home) { int k = Jersey(home); shirt = bodies[k]; second = home ? 1 : 3; side = home ? 1 : 2; bits |= Sweater; jersey = k + 16 * Number(home); }
            shirt = Color.white; second = side = 0;
            bool wrapped = cold >= 0 && Chance(cold < 0.1f ? 0 : 0.08f + 0.44f * cold); // (a winter coat over it all)
            if (wrapped) { float w = R(); shirt = w < 0.24f ? cloth[theirs ? 2 : 0] : w < 0.34f ? cloth[theirs ? 3 : 1] : w < 0.93f ? cloth[5 + rng.Next(5)] : Color.HSVToRGB(R(), 0.6f, 0.42f); second = theirs ? 3 : 1; side = theirs ? 2 : 1; bits |= Parka; }
            else if (theirs) In(false);
            else if (r < 0.57f) In(true);
            else if (r < 0.65f) { shirt = cloth[0]; second = 1; side = 1; }
            else if (r < 0.69f) { shirt = cloth[1]; second = 0; side = 1; }
            else if (r < 0.725f) In(false);
            else if (r < 0.93f) { shirt = cloth[5 + rng.Next(5)]; second = Chance(0.4f) ? 0 : 4; side = Chance(0.8f) ? 1 : 0; if (Chance(0.6f)) bits |= Jacket; }
            else { shirt = Color.HSVToRGB(R(), 0.4f, 0.55f); second = 4; side = 0; if (cold >= 0) shirt = cloth[5 + rng.Next(5)] * 0.9f; if (Chance(0.4f)) bits |= Jacket; }
            if (cold >= 0 && (bits & (Parka | Sweater)) == 0) bits |= Chance(cold) ? Parka : Chance(cold * 5f) ? Jacket : 0;
            shirt *= 0.86f + R() * 0.2f;
            bits |= man ? (Chance(0.05f) ? Long : Short) : Chance(kind == Older ? 0.45f : 0.12f) ? Short : Long;
            int hat = side == 2 ? 2 : Chance(0.7f) ? 0 : Chance(0.5f) ? 5 : 1;
            float h = R(), cap = man ? 0.2f : 0.07f, toque = man ? 0.07f : 0.09f, scarf = 0.06f; if (cold >= 0) { toque = 0.02f + 0.7f * cold; cap = (man ? 0.3f : 0.16f) * (1.2f - 0.7f * cold); scarf = 0.02f + 0.4f * cold; if (Chance(cold * 1.3f - 0.35f)) bits |= Mitts; }
            if (h < cap) bits |= Cap; else if (h < cap + toque) bits |= Toque;
            if (Chance(scarf)) bits |= Scarf;
            float held = R(); if (held < 0.13f) bits |= Cup; else if (held < 0.21f) bits |= Phone;
            if (man && Chance(0.3f)) bits |= Beard;
            if (Chance(0.5f)) bits |= Mirrored;
            float size = Chance(0.06f) ? 0.72f + R() * 0.12f : 0.95f + R() * 0.1f; // (some have brought the kids)
            return Make(At(pos, face, size, (R() - 0.5f) * 18f), shirt, side, f, hair, One(0.36f, 0.22f, 0.22f, 0.12f, 0.08f), second, hat, bits, kind, 0, jersey);
        }

        /// A coach behind his bench (job 1), arms folded, in a suit; or somebody at a desk (job 2) in a club jacket.
        Fan Staff(Vector3 pos, Vector3 face, int job, bool home)
        {
            int kind = job == 1 ? (Chance(0.6f) ? Man : Heavy) : rng.Next(4); bool man = kind == Man || kind == Heavy; var (f, hair) = Head(man);
            var suit = job == 1 ? (Chance(0.4f) ? new Color(0.07f, 0.07f, 0.08f) : Chance(0.5f) ? new Color(0.09f, 0.11f, 0.18f) : new Color(0.2f, 0.2f, 0.22f)) : cloth[home ? 0 : 5] * 0.7f;
            if (cold > 0.2f) { int own = home ? 0 : 2; return Make(At(pos, face, 1f + R() * 0.05f, (R() - 0.5f) * 24f), Chance(0.75f) ? cloth[own] * 0.8f : cloth[5], home ? 1 : 2, f, hair, 2, own + 1, Chance(0.7f) ? own : 5, (man ? Short : Long) | Parka | (Chance(0.35f + 0.6f * cold) ? Toque : Cap) | (Chance(cold * 0.6f) ? Scarf : 0) | (Chance(cold - 0.3f) ? Mitts : 0) | (Chance(0.5f) ? Mirrored : 0) | (man && Chance(0.3f) ? Beard : 0), kind, job); }
            return Make(At(pos, face, 1f + R() * 0.05f, (R() - 0.5f) * 24f), suit, 0, f, hair, 2, 4, 0, (man ? Short : Long) | Jacket | (Chance(0.5f) ? Mirrored : 0) | (man && Chance(0.3f) ? Beard : 0), kind, job);
        }

        Fan Make(Matrix4x4 m, Color shirt, int side, int face, int hair, int trousers, int second, int hat, int bits, int kind, int job, float jersey = 0)
        {
            var s = shirt.linear;
            return new Fan { m = m, a = new Vector4(s.r, s.g, s.b, R() * 0.999f + side * 2), b = new Vector4(face, hair, trousers, 0.88f + R() * 0.16f), c = new Vector4(second + 16 * hat, bits, kind, jersey), job = job };
        }

        // --- their jerseys -------------------------------------------------------------------------

        WearData wear = new WearData(); Color[] bodies = { Color.white, Color.white }; readonly List<int>[] numbers = { new List<int>(), new List<int>() }; Texture2D worn;

        /// Which jerseys there are to wear, and whose numbers to have on them. (Before Fill.)
        public void Jerseys(WearData w, RoleData[] men)
        {
            if (w != null && w.home > 0 && w.away > 0 && w.body.Length >= w.home + w.away) { wear = w; bodies = System.Array.ConvertAll(w.body, h => Mats.Hex(h, Color.white)); }
            else { wear = new WearData { home = 1, away = 1 }; }
            foreach (var r in men) if (r.number > 0 && r.number < 100 && (r.team == "home" || r.team == "away")) numbers[r.team == "home" ? 0 : 1].Add(r.number);
            Vector4[] Inks(string[] from) { var v = new Vector4[12]; for (int i = 0; i < 12; i++) v[i] = (i < from.Length ? Mats.Hex(from[i], Color.white) : Color.white).linear; return v; }
            Shader.SetGlobalVectorArray("_WearInk", Inks(wear.ink)); Shader.SetGlobalVectorArray("_WearEdge", Inks(wear.edge)); Shader.SetGlobalVector("_WearCells", Vector4.zero);
        }

        /// One of a club's jerseys: tonight's most of all, then its home one, and now and then any of the rest.
        int Jersey(bool home)
        {
            int n = home ? wear.home : wear.away, now = home ? wear.homeNow : wear.awayNow; float r = R();
            return Mathf.Min((home ? 0 : wear.home) + (r < 0.42f ? now : r < 0.74f ? 0 : rng.Next(n)), bodies.Length - 1);
        }

        /// One of its players' numbers, some worn more than others.
        int Number(bool home) { var l = numbers[home ? 0 : 1]; float r = R(); return l.Count > 0 ? l[(int)(r * r * 0.999f * l.Count)] : 1 + (int)(r * 98); }

        /// The picture of them all.
        public void Wear(Texture2D sheet)
        {
            if (worn) Destroy(worn); worn = sheet; const float High = 320f, Figures = 192f;
            Shader.SetGlobalTexture("_Wear", sheet); Shader.SetGlobalVector("_WearCells", new Vector4(0.5f, High / sheet.height, Figures / sheet.height, 1));
        }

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
            // and, half the size, which place on a jersey each spot of them is
            places = new RenderTexture(W / 2 * Across, H / 2 * down, 16, RenderTextureFormat.ARGB32, RenderTextureReadWrite.Linear) { useMipMap = true, autoGenerateMips = false, filterMode = FilterMode.Trilinear, wrapMode = TextureWrapMode.Clamp, name = "FarJerseys" };
            shots.Create(); places.Create();
            var mat = new Material(Shader.Find("Hidden/NHL/CrowdShot")); var cb = new CommandBuffer { name = "FarFans" }; var pb = new MaterialPropertyBlock();
            // the camera stands in front of him (+z) and a little above, and he turns
            var from = new Vector3(0, 0, 5); var look = Matrix4x4.Scale(new Vector3(1, 1, -1)) * Matrix4x4.TRS(from, Quaternion.LookRotation(Vector3.back), Vector3.one).inverse;
            var tilt = Quaternion.Euler(9f, 0, 0);
            for (int what = 0; what < 2; what++)
            {
            cb.SetRenderTarget(what == 0 ? shots : places); cb.ClearRenderTarget(true, true, Color.clear); float half = what == 0 ? Half : Half * W / (W - 2);
            cb.SetViewProjectionMatrices(look, Matrix4x4.Ortho(-half, half, Foot, Top, 1f, 9f));
            for (int k = 0; k < 4; k++)
            {
                var b = FanData.bodies[k, 0];
                for (int p = 0; p < FanData.poses; p++) for (int s = 0; s < views; s++)
                {
                    int cell = (k * FanData.poses + p) * views + s;
                    cb.SetViewport(what == 0 ? new Rect(cell % Across * W + 1, cell / Across * H, W - 2, H) : new Rect(cell % Across * (W / 2), cell / Across * (H / 2), W / 2, H / 2));
                    pb.SetTexture("_Places", b.places); pb.SetTexture("_Norms", b.norms); pb.SetFloat("_Step", b.step); pb.SetFloat("_Pose", p); pb.SetFloat("_Hair", k == Woman ? 2 : 1); pb.SetFloat("_What", what);
                    cb.DrawMesh(b.mesh, Matrix4x4.Rotate(tilt * Quaternion.Euler(0, -45f * s, 0)), mat, 0, 0, pb);
                }
            }
            }
            Graphics.ExecuteCommandBuffer(cb); cb.Release(); shots.GenerateMips(); places.GenerateMips(); Destroy(mat);
            farMat.SetTexture("_Shots", shots); farMat.SetTexture("_Places", places); farMat.SetVector("_Cell", new Vector4(1f / Across, 1f / down, Across, 0)); farMat.SetVector("_Frame", new Vector4(Half, Foot, Top, 0));
        }

        void OnDestroy() { if (shots) shots.Release(); if (places) places.Release(); if (worn) Destroy(worn); if (mats != null) foreach (var m in mats) Destroy(m); if (farMat) Destroy(farMat); }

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
                if (everyone || d > lighter) { s.all.Act(mood, d > 420f ? 13 + turn % 5 : d > 240f ? 8 + turn % 4 : 5 + turn % 3, this); Draw(card, farMat, s.all); continue; }
                int l = d < full ? 0 : 1;
                for (int k = 0; k < 4; k++) if (s.kinds[k] != null) { s.kinds[k].Act(mood, 1, this); Draw(FanData.bodies[k, l].mesh, mats[k, l], s.kinds[k]); }
            }
            if (walkers.Count > 0) WalkOut(at, zoom);
        }

        // --- on the way out ------------------------------------------------------------------------

        /// Somebody going home: along his row, up or down the stairs and out of a door (Bowl.WayOut).
        class Walker { public Fan f; public Vector3[] way; public float gone, total; public Vector3 face; public float pace; }
        public Bowl bowl; readonly List<Walker> walkers = new List<Walker>(); readonly List<Vector3> way = new List<Vector3>(); readonly HashSet<Vector3> up = new HashSet<Vector3>();
        const int Afoot = 500; // no more than this many at once (a crowd leaving faster than that is only seen to thin out)

        void Leave(in Fan f)
        {
            if (walkers.Count >= Afoot || bowl == null || !bowl.WayOut(f.seat, way) || !up.Add(f.seat.pos)) return; // (a fan is in two lists, for two distances: he only leaves once)
            var w = new Walker { f = f, way = way.ToArray(), face = f.seat.face, pace = 0.85f + 0.3f * Mathf.Repeat(f.a.w * 7f, 1f) }; for (int i = 1; i < w.way.Length; i++) w.total += Vector3.Distance(w.way[i - 1], w.way[i]);
            walkers.Add(w);
        }

        /// Up to so many people drawn from numbers that change every frame.
        class Loose { public int n; public readonly Matrix4x4[] m = new Matrix4x4[Most]; public readonly Vector4[] a = new Vector4[Most], b = new Vector4[Most], c = new Vector4[Most], p = new Vector4[Most]; public readonly MaterialPropertyBlock pb = new MaterialPropertyBlock(); }
        readonly Loose[] loose = new Loose[5];
        void Flush(int k)
        {
            var l = loose[k]; if (l == null || l.n == 0) return;
            l.pb.SetVectorArray("_FanA", l.a); l.pb.SetVectorArray("_FanB", l.b); l.pb.SetVectorArray("_FanC", l.c); l.pb.SetVectorArray("_FanP", l.p);
            Graphics.DrawMeshInstanced(k == 4 ? card : FanData.bodies[k, 1].mesh, 0, k == 4 ? farMat : mats[k, 1], l.m, l.n, l.pb, ShadowCastingMode.Off, false); l.n = 0;
        }

        void WalkOut(Vector3 eye, float zoom)
        {
            float dt = Mathf.Min(Time.deltaTime, 0.1f);
            for (int i = walkers.Count - 1; i >= 0; i--)
            {
                var w = walkers[i]; float d = w.gone; int k = 1; while (k < w.way.Length - 1 && d > Vector3.Distance(w.way[k - 1], w.way[k])) { d -= Vector3.Distance(w.way[k - 1], w.way[k]); k++; }
                Vector3 from = w.way[k - 1], to = w.way[k], dir = to - from; float len = Mathf.Max(dir.magnitude, 0.01f); var pos = from + dir * Mathf.Clamp01(d / len);
                bool stairs = Mathf.Abs(dir.y) > 0.5f; w.gone += dt * w.pace * (k == 1 ? 2.2f : stairs ? 2.7f : 4.2f); // sidling past knees, then the stairs, then the hall
                if (w.gone >= w.total) { up.Remove(w.f.seat.pos); walkers.RemoveAt(i); continue; }
                var flat = new Vector3(dir.x, 0, dir.z); if (flat.sqrMagnitude > 0.01f) w.face = Vector3.RotateTowards(w.face, flat.normalized, dt * 5f, 1f); w.face.y = 0;
                float size = ((Vector3)w.f.m.GetColumn(1)).magnitude; int s = Vector3.Distance(pos, eye) * zoom < lighter ? (int)w.f.c.z : 4; var l = loose[s] ??= new Loose(); if (l.n == Most) Flush(s);
                float q = 0.5f + 0.5f * Mathf.Sin(w.gone * 1.45f + w.f.a.w * 9f);
                l.m[l.n] = Matrix4x4.TRS(pos, Quaternion.LookRotation(w.face.sqrMagnitude > 0.001f ? w.face : Vector3.forward, Vector3.up), Vector3.one * size); l.a[l.n] = w.f.a; l.b[l.n] = w.f.b; l.c[l.n] = w.f.c; l.p[l.n] = new Vector4(9 + 32 * 9, 15 + 32 * 16, 63 + 64 * Mathf.Floor(q * 63f), 63); l.n++;
            }
            for (int k = 0; k < 5; k++) Flush(k);
        }

        static void Draw(Mesh mesh, Material mat, Batch b) => Graphics.DrawMeshInstanced(mesh, 0, mat, b.m, b.m.Length, b.b, ShadowCastingMode.Off, false);
    }
}
