// A football stadium or a ballpark, for an outdoor game, from its profile (src/engine/stadiums.ts): the stands a level at a time from the
// field up (rows of seats in sections, stairs, entrances, suites, ribbon boards, canopies), the outfield of a ballpark, the roof if it has
// one, the light towers and the big screens, and whatever nobody would mistake the place without. The rink lies in the middle of it.
// The ground is Shaders/Field.shader; what's round the rink and past the stands is Outside.cs. Feet; x along the rink, z away from the
// main camera, which looks out from the near side (or from behind home plate).
using System.Collections.Generic;
using UnityEngine;

namespace Nhl3D
{
    /// A stretch of stand seen from above: a line of points and the way out from the field at each. A row runs along it, so many feet out.
    public class Stretch
    {
        public readonly Vector2[] p, n; public bool from, to, arc; // another stretch carries on from its start; from its end
        readonly float[] at; public readonly bool bent;
        public Stretch(IList<Vector2> p, IList<Vector2> n) { this.p = new List<Vector2>(p).ToArray(); this.n = new List<Vector2>(n).ToArray(); at = new float[p.Count]; for (int i = 1; i < at.Length; i++) at[i] = at[i - 1] + Vector2.Distance(p[i - 1], p[i]); for (int i = 1; i < at.Length; i++) at[i] /= at[at.Length - 1]; bent = p.Count > 2; }
        public static Stretch Line(Vector2 a, Vector2 b, Vector2 n) => new Stretch(new[] { a, b }, new[] { n, n });
        public static Stretch Arc(Vector2 c, float r, float g0, float g1, int k = 12) { var p = new List<Vector2>(); var n = new List<Vector2>(); for (int i = 0; i <= k; i++) { float g = Mathf.Lerp(g0, g1, i / (float)k) * Mathf.Deg2Rad; var o = new Vector2(Mathf.Cos(g), Mathf.Sin(g)); p.Add(c + o * r); n.Add(o); } return new Stretch(p, n) { arc = true }; }
        public float Wide(float o) { float w = 0; for (int i = 1; i < p.Length; i++) w += Vector2.Distance(p[i - 1] + n[i - 1] * o, p[i] + n[i] * o); return w; }
        void Find(float t, out int i, out float f) { i = 1; while (i < at.Length - 1 && t > at[i]) i++; f = (t - at[i - 1]) / (at[i] - at[i - 1]); }
        public Vector3 On(float t, float o, float y) { Find(t, out int i, out float f); var q = Vector2.LerpUnclamped(p[i - 1] + n[i - 1] * o, p[i] + n[i] * o, f); return new Vector3(q.x, y, q.y); }
        public Vector3 Out(float t) { Find(t, out int i, out float f); var q = Vector2.Lerp(n[i - 1], n[i], Mathf.Clamp01(f)).normalized; return new Vector3(q.x, 0, q.y); }
        /// How many straight pieces a part of it wants.
        public int Bends(float t0, float t1) => bent ? Mathf.Max(1, Mathf.CeilToInt((t1 - t0) * (p.Length - 1) * 0.99f)) : 1;
    }

    public class Stadium
    {
        const float SeatWide = 1.92f, Half = 2f, Room = 9.2f, VomHalf = 3f, VomWide = 5.2f; const int VomRows = 4;
        public readonly List<Seat> seats = new List<Seat>(); public readonly List<(Vector3 pos, Vector3 face, int job, bool home)> ushers = new List<(Vector3, Vector3, int, bool)>();
        public float top; public Material glow; // the last row's height; the floodlights
        public readonly float X, Z; public readonly bool ball; public readonly float homeZ = -185f, right = 325f, centre = 395f, left = 325f; // football: where the stands start; baseball: home plate and the fence
        public float nearTop, nearZ = -200f; // the top edge of the near stands, for their shade
        readonly StadiumData d; readonly Transform root; readonly Screens screens; readonly System.Random rng;
        readonly Parts shell = new Parts(), lamps = new Parts(); readonly SeatMesh chairs = new SeatMesh(); readonly Color homeC, homeC2, wall, steel, trim;
        readonly Sheet ribbons = new Sheet(), suites = new Sheet(), pads = new Sheet(), signs = new Sheet(); float rooms;
        readonly List<(Stretch g, Level l, bool side)> built = new List<(Stretch, Level, bool)>();

        static readonly Color Tread = new Color(0.52f, 0.52f, 0.53f, 0.25f), Riser = new Color(0.38f, 0.38f, 0.4f), Slab = new Color(0.3f, 0.3f, 0.32f), Dark = new Color(0.12f, 0.12f, 0.135f), Rail = new Color(0.66f, 0.67f, 0.7f), Edge = new Color(0.8f, 0.72f, 0.35f), Warm = new Color(1f, 0.85f, 0.62f), Lamp = new Color(1f, 0.985f, 0.95f);

        /// One level of a stand: which letter, where its first row starts, and its rows.
        class Level { public char kind; public float off, y, depth, rise, front; public int rows; public float Out(float r) => off + r * depth; public float Step(int r) => y + (r + 1) * rise; public float End => off + rows * depth; public float Top => rows > 0 ? y + rows * rise : y; }

        /// Flat pictures gathered into one mesh.
        class Sheet
        {
            public readonly List<Vector3> v = new List<Vector3>(); public readonly List<Vector2> uv = new List<Vector2>(); public readonly List<int> tri = new List<int>();
            public void Quad(Vector3 a, Vector3 b, Vector3 c, Vector3 e, Rect r) { int i = v.Count; v.Add(a); v.Add(b); v.Add(c); v.Add(e); uv.Add(new Vector2(r.xMin, r.yMin)); uv.Add(new Vector2(r.xMax, r.yMin)); uv.Add(new Vector2(r.xMin, r.yMax)); uv.Add(new Vector2(r.xMax, r.yMax)); tri.AddRange(new[] { i, i + 2, i + 1, i + 2, i + 3, i + 1 }); }
            public void Make(string name, Transform root, Material m) { if (v.Count > 0) MeshKit.Obj(name, root, MeshKit.Build(v, uv, tri), m, false); }
        }

        bool Has(string x) => System.Array.IndexOf(d.extras, x) >= 0;
        float U() => (float)rng.NextDouble();

        public Stadium(Transform root, StadiumData d, Screens screens, Color homeC, Color homeC2)
        {
            this.root = root; this.d = d; this.screens = screens; this.homeC = homeC; this.homeC2 = homeC2; int seed = 5; foreach (char c in d.name) seed = seed * 31 + c; rng = new System.Random(seed);
            wall = Mats.Hex(d.wall, Color.grey); steel = Mats.Hex(d.steel, Rail); trim = Color.Lerp(homeC, new Color(0.2f, 0.2f, 0.22f), 0.25f); ball = d.kind == "baseball"; bool cfl = d.cfl;
            X = cfl ? 243f : 200f; Z = cfl ? 114f : 103f; if (Has("monster")) { left = 312f; centre = 385f; right = 318f; }
            if (ball) Ballpark(); else Football();
            Roof(); Towers(); Boards(); Extras();
            shell.Make("Stands", root, Mats.Of("NHL/House")); glow = Mats.Own("NHL/House"); glow.SetFloat("_Glow", d.day ? 1.6f : 5.5f); lamps.Make("Lamps", root, glow);
            var seat = Mats.Own("NHL/Seat"); seat.SetColor("_Color", Mats.Hex(d.seat, homeC) * 0.8f); chairs.Make("Seats", root, seat);
            ribbons.Make("Ribbon", root, screens.ribbon); suites.Make("Suites", root, Mats.Of("NHL/Suite")); pads.Make("Pads", root, Mats.Lit(Color.white, 0.15f, 0f, Rink.Sponsors)); signs.Make("Signs", root, screens.print);
        }

        // --- the plans -----------------------------------------------------------------------------

        void Football()
        {
            float R = 62f; string far = d.sides[0], near = d.sides[1], l = d.sides[2], r = d.sides[3];
            // round from the far side, anticlockwise seen from above
            Stretch S(float x0, float z0, float x1, float z1, float nx, float nz) => Stretch.Line(new Vector2(x0, z0), new Vector2(x1, z1), new Vector2(nx, nz));
            Stretch C(float sx, float sz, float g) => Stretch.Arc(new Vector2(sx * (X - R), sz * (Z - R)), R, g, g + 90f);
            var ring = new (Stretch g, string s, bool side)[] { (S(X - R, Z, -X + R, Z, 0, 1), far, true), (C(-1, 1, 90), Corner(far, l), false), (S(-X, Z - R, -X, -Z + R, -1, 0), l, false), (C(-1, -1, 180), Corner(near, l), false), (S(-X + R, -Z, X - R, -Z, 0, -1), near, true), (C(1, -1, 270), Corner(near, r), false), (S(X, -Z + R, X, Z - R, 1, 0), r, false), (C(1, 1, 0), Corner(far, r), false) };
            string Corner(string side, string end) => end == "" ? "" : d.wrap && end.IndexOf('U') >= 0 ? side : side.IndexOf('S') == 1 && end.IndexOf('S') == 1 && d.wrap ? "LS" : "L";
            for (int i = 0; i < 8; i++) { ring[i].g.from = ring[(i + 7) % 8].s == ring[i].s; ring[i].g.to = ring[(i + 1) % 8].s == ring[i].s; }
            foreach (var (g, s, side) in ring) if (s != "") Stand(g, s, d.rows, 4.6f, side);
            // the goal posts, back behind the rink
            float gx = d.cfl ? 165f : 180f; var gold = new Color(0.92f, 0.76f, 0.1f);
            foreach (float s in new[] { -1f, 1f }) { shell.Tube(new[] { new Vector3(s * (gx + 6.5f), 0, 0), new Vector3(s * (gx + 6.5f), 7.5f, 0), new Vector3(s * (gx + 5f), 9.4f, 0), new Vector3(s * gx, 10f, 0) }, 0.36f, gold, 0f); shell.Tube(new[] { new Vector3(s * gx, 10f, -9.25f), new Vector3(s * gx, 10f, 9.25f) }, 0.24f, gold, 0f); foreach (float z in new[] { -9.25f, 9.25f }) shell.Tube(new[] { new Vector3(s * gx, 10f, z), new Vector3(s * gx, 36f, z) }, 0.2f, gold, 0f); shell.Box(new Vector3(s * (gx + 6.5f), 3.2f, 0), new Vector3(2f, 6.4f, 2f), homeC, 0f); }
        }

        /// The fence: how far from home plate, from right (0) round to left (1).
        public float Fence(float a) { float t = 2 * a - 1; return centre - (centre - (t < 0 ? right : left)) * t * t; }
        /// A dozen seats a few rows up, all round, for the cameras that look at the fans.
        public Seat[] Close()
        {
            var low = seats.FindAll(s => s.pos.y > 8f && s.pos.y < 17f && s.row > 3); var some = new Seat[Mathf.Min(12, low.Count)]; for (int i = 0; i < some.Length; i++) some[i] = low[(int)((i * 7 % some.Length + 0.45f) / some.Length * low.Count)]; return some;
        }

        public Vector2 AtFence(float a, float back = 0) { float g = Mathf.LerpUnclamped(45f, 135f, a) * Mathf.Deg2Rad; return new Vector2(0, homeZ) + new Vector2(Mathf.Cos(g), Mathf.Sin(g)) * (Fence(a) + back); }
        Stretch Curve(float a0, float a1, float back) { int k = Mathf.Max(4, Mathf.RoundToInt((a1 - a0) * 26)); var p = new List<Vector2>(); var n = new List<Vector2>(); for (int i = 0; i <= k; i++) { float a = Mathf.Lerp(a0, a1, i / (float)k), e = 0.004f; p.Add(AtFence(a, back)); var t = (AtFence(a + e) - AtFence(a - e)).normalized; n.Add(new Vector2(t.y, -t.x)); } return new Stretch(p, n); }

        const float Foul = 52f; public readonly float[] foul = new float[8]; // the seats down each line, right then left: where along it they start to come in, how fast, where they stop (feet from home), and how far from the line they are there
        /// How far from the foul line the seats are, so far along it: well back round the infield, then angling in toward the pole.
        static float Off(float u, float from, float k) { float v = Mathf.Max(0, u - from); return Foul - k * (v < 40f ? v * v / 80f : v - 20f); }

        /// Part of the seats down a line.
        Stretch Line(int side, float u0, float u1)
        {
            const float Q = 0.70710678f; var h = new Vector2(0, homeZ); float s = side == 0 ? 1 : -1; Vector2 way = new Vector2(s * Q, Q), n = new Vector2(s * Q, -Q); float at = foul[side * 4], k = foul[side * 4 + 1]; int m = Mathf.Max(2, Mathf.CeilToInt((u1 - u0) / 16f)); var p = new List<Vector2>(); var o = new List<Vector2>();
            for (int i = 0; i <= m; i++) { float u = Mathf.Lerp(side == 0 ? u0 : u1, side == 0 ? u1 : u0, i / (float)m), slope = k * Mathf.Clamp01((u - at) / 40f); p.Add(h + way * u + n * Off(u, at, k)); o.Add((n + way * slope).normalized); } return new Stretch(p, o);
        }

        /// The seats round the corner behind a foul pole, from the line's to the outfield's (and it works out how the line's come in to meet them).
        Stretch Corner(int side)
        {
            const float Q = 0.70710678f, R = 9f; var h = new Vector2(0, homeZ); float s = side == 0 ? 1 : -1; Vector2 way = new Vector2(s * Q, Q), n = new Vector2(s * Q, -Q), pole = AtFence(side, 1.3f), t = (AtFence(side + 0.004f) - AtFence(side - 0.004f)).normalized, n1 = new Vector2(t.y, -t.x), n0 = n; float at = 0, k = 0, end = 0, off = 0;
            for (int i = 0; i < 8; i++) { var p0 = pole + (n0 - n1) * R - h; end = Vector2.Dot(p0, way); off = Vector2.Dot(p0, n); at = end * 0.42f; k = (Foul - off) / (end - at - 20f); n0 = (n + way * k).normalized; }
            foul[side * 4] = at; foul[side * 4 + 1] = k; foul[side * 4 + 2] = end; foul[side * 4 + 3] = off; float g0 = Mathf.Atan2(n0.y, n0.x) * Mathf.Rad2Deg, g1 = Mathf.Atan2(n1.y, n1.x) * Mathf.Rad2Deg; if (side == 1) { (g0, g1) = (g1, g0); if (g1 < g0) g1 += 360f; } return Stretch.Arc(pole - n1 * R, R, g0, g1, 8);
        }

        /// The outfield between two blocks of seats: a few rows of its own, a walk with the food stands behind them, and people along the rail on top.
        void Between(float a, float b)
        {
            var g = Curve(a, b, 1.3f); float y = d.fence - 1.4f; Front(g, 1.2f, d.fence - 0.4f, y + 2.6f, wall); bool rocks = Has("waterfall") || Has("ivy"); float high = y; g.from = g.to = true;
            Flat(g, 2f, y, 30f, y, Tread * 0.85f, Tread.a);
            if (!rocks) foreach (var (p, q) in new[] { (a, Mathf.Min(b, 0.462f)), (Mathf.Max(a, 0.538f), b) }) if (q - p > 0.035f) Rows(Curve(p, q, 1.3f), new Level { kind = 'O', off = 3f, y = y, depth = 2.7f, rise = 1.12f, rows = 6 }, -1);
            Walk(g, 30f, high, 9.6f); Flat(g, 29f, high + 9.6f, 43f, high + 9.6f, Slab * 1.3f); Face(g, 29f, high + 8f, high + 11f, trim); Behind(g, 42f, high + 9.6f, false);
            float w = g.Wide(36); for (int i = 0; i < w / 5f; i++) if (U() < 0.7f) ushers.Add((g.On((i + 0.5f) / (w / 5f), 31f + U() * 2f, high + 9.6f), -g.Out((i + 0.5f) / (w / 5f)), 1, true));
        }

        void Ballpark()
        {
            // behind home and along both lines
            const float Q = 0.70710678f; var h = new Vector2(0, homeZ); Vector2 lw = new Vector2(-Q, Q), rw = new Vector2(Q, Q), ln = new Vector2(-Q, -Q), rn = new Vector2(Q, -Q);
            var round = new[] { Corner(0), Corner(1) }; string s = d.main; bool monster = Has("monster"); int cut = s.IndexOf('S') >= 0 ? s.IndexOf('S') : s.IndexOf('U'); string low = cut > 0 ? s.Substring(0, cut) : s;
            var all = new List<(Stretch g, string s)>();
            void Along(int side, float to) // the part near home has every level, the rest only the lowest
            {
                float end = foul[side * 4 + 2]; Stretch near = Line(side, 0, end * Mathf.Min(to, 1f)); if (to < 0.97f) { var rest = Line(side, end * to, end); if (side == 0) { rest.from = false; rest.to = !monster; } else { rest.to = false; rest.from = !monster; } all.Add((rest, low)); }
                if (side == 1) near.to = true; else near.from = true; all.Add((near, s));
            }
            Along(1, 1f - d.upper[0]); var back = Stretch.Arc(h, Foul, 225f, 315f, 14); back.from = back.to = true; all.Add((back, s)); Along(0, d.upper[1] - 2f);
            for (int i = 0; i < 2; i++)
            {
                var g = round[i]; if (i == 1 && monster) { Face(g, 0, 0, 37f, new Color(0.07f, 0.27f, 0.17f)); Flat(g, 0, 37f, 24f, 37f, Slab * 1.3f); Behind(g, 24f, 37f, false); continue; } // (the wall itself turns the corner)
                if (i == 0) g.from = true; else g.to = true; all.Add((g, low));
            }
            foreach (var (g, st) in all) Stand(g, st, d.rows, 3.4f, true);
            // the outfield: its wall, and the seats behind it
            var green = Color.Lerp(wall, new Color(0.1f, 0.24f, 0.17f), 0.6f); bool ivy = Has("ivy"); const int N = 72;
            for (int i = 0; i < N; i++)
            {
                float a0 = i / (float)N, a1 = (i + 1) / (float)N, am = (a0 + a1) / 2; float high = Has("monster") && am > 0.66f ? 37f : d.fence; Vector2 p = AtFence(a0), q = AtFence(a1), pb = AtFence(a0, 1.2f), qb = AtFence(a1, 1.2f);
                Vector3 V(Vector2 v, float y) => new Vector3(v.x, y, v.y); var c = ivy ? new Color(0.42f, 0.2f, 0.14f) * (0.85f + 0.3f * U()) : high > 30 ? new Color(0.07f, 0.27f, 0.17f) : green;
                shell.Quad(V(q, 0), V(p, 0), V(q, high), V(p, high), c, 0f).Quad(V(q, high), V(p, high), V(qb, high), V(pb, high), ivy ? c : new Color(0.85f, 0.75f, 0.12f), 0f).Quad(V(pb, 0), V(qb, 0), V(pb, high), V(qb, high), Slab, 0f);
                // the ads on the padding
                if (!ivy && high < 30 && i % 6 == 2 && i + 2 < N) { Vector2 e = AtFence((i + 2.6f) / N), f = AtFence(a0); var inw = (new Vector2(0, homeZ) - f).normalized * 0.25f; int k = rng.Next(12); pads.Quad(V(e + inw, 1.3f), V(f + inw, 1.3f), V(e + inw, high - 1.6f), V(f + inw, high - 1.6f), new Rect(k % 2 * 0.5f, 1f - (k / 2 + 1) / 12f, 0.5f, 1f / 12f)); }
                if (ivy) for (int j = 0; j < 46; j++)
                {
                    // the vines: bare and brown in winter, with leaves still hanging on here and there
                    float t = U(), y = U() * U() * high * 0.96f + 0.3f, z = 0.5f + U() * 1.5f; var m = Vector2.Lerp(p, q, t); var inw = (new Vector2(0, homeZ) - m).normalized * (0.15f + 0.35f * U()); var r = (q - p).normalized * z * 0.5f; var lc = U() < 0.3f ? new Color(0.26f, 0.3f, 0.12f) : Color.Lerp(new Color(0.3f, 0.2f, 0.1f), new Color(0.42f, 0.33f, 0.18f), U());
                    shell.Quad(V(m + inw - r, y - z * 0.4f), V(m + inw + r, y - z * 0.5f), V(m + inw * 1.6f - r * 0.8f, y + z * 0.5f), V(m + inw * 1.5f + r, y + z * 0.4f), lc, 0f);
                }
            }
            var blocks = new List<(float a, float b, int k)>(); for (int k = 0; k + 3 < d.outfield.Length; k += 4) blocks.Add((d.outfield[k], d.outfield[k + 1], k)); float all_ = monster ? 0.662f : 1f, on = 0f;
            for (int i = 0; i < blocks.Count; i++)
            {
                // each block starts where the last thing did: at the pole, against the next block, or after the walk between them
                var (a0, a1, k) = blocks[i]; if (a0 - on > 0.05f) Between(on, a0); else a0 = on; float next = i + 1 < blocks.Count ? blocks[i + 1].a : all_; if (next - a1 <= 0.05f) a1 = next; on = a1; d.outfield[k] = a0; d.outfield[k + 1] = a1;
                var g = Curve(a0, a1, 1.3f); Rows(g, new Level { kind = 'O', off = 3f, y = d.outfield[k + 3], depth = 2.7f, rise = 1.12f, rows = (int)d.outfield[k + 2] }, 8); Behind(g, 3f + d.outfield[k + 2] * 2.7f, d.outfield[k + 3] + d.outfield[k + 2] * 1.12f, false); Front(g, 1.2f, d.fence, d.outfield[k + 3] + 2.6f, wall);
            }
            if (all_ - on > 0.005f) Between(on, all_);
            // the poles, the batter's eye, the dugouts, the screen behind the plate and the mound
            var yellow = new Color(0.95f, 0.8f, 0.08f); foreach (float a in new[] { 0.004f, 0.996f }) { var p = AtFence(a); shell.Tube(new[] { new Vector3(p.x, 0, p.y), new Vector3(p.x, 58, p.y) }, 0.4f, yellow, 0f); shell.Box(new Vector3(p.x, 34, p.y), new Vector3(2.4f, 46, 0.2f), yellow * 0.8f, 0f, Quaternion.Euler(0, a < 0.5f ? 45 : -45, 0)); }
            if (!ivy) { Vector2 e0 = AtFence(0.465f, 6f), e1 = AtFence(0.535f, 6f); shell.Quad(new Vector3(e1.x, 0, e1.y), new Vector3(e0.x, 0, e0.y), new Vector3(e1.x, 34, e1.y), new Vector3(e0.x, 34, e0.y), new Color(0.04f, 0.1f, 0.07f), 0f); }
            foreach (var (way, n) in new[] { (lw, ln), (rw, rn) })
            {
                Vector2 a = h + n * (Foul - 5f) + way * 42f, b = a + way * 72f; var turn = Quaternion.LookRotation(new Vector3(n.x, 0, n.y)); var m = (a + b) / 2; Vector3 P(float x, float y, float z) => new Vector3(m.x, 0, m.y) + turn * new Vector3(x, y, z);
                shell.Box(P(0, 5.2f, 2.5f), new Vector3(74, 0.9f, 9), homeC, 0f, turn).Box(P(0, 1.6f, -2f), new Vector3(74, 0.3f, 0.3f), Rail, 0f, turn).Box(P(0, 3f, 6.6f), new Vector3(74, 6f, 0.5f), Dark, 0f, turn).Box(P(0, 1.1f, 5.2f), new Vector3(70, 0.4f, 1.6f), new Color(0.45f, 0.3f, 0.17f), 0f, turn).Box(P(0, 5.2f, -2.05f), new Vector3(74, 0.95f, 0.2f), homeC2, 0f, turn);
                for (int i = 0; i <= 6; i++) shell.Box(P(-36 + i * 12, 2.6f, -1.8f), new Vector3(0.35f, 5.2f, 0.35f), Rail, 0f, turn);
            }
            shell.Turned(new Vector3(0, -0.1f, homeZ + 60.5f), new Color(0.42f, 0.26f, 0.16f), 0f, 28, (0f, 9f), (0.45f, 6f), (0.9f, 2.4f), (0.95f, 0f));
        }

        // --- a stand -------------------------------------------------------------------------------

        void Stand(Stretch g, string s, int rows, float wallHigh, bool side)
        {
            float off = 0, y = wallHigh; Level last = null; bool roofed = s.EndsWith("R");
            for (int i = 0; i < s.Length; i++)
            {
                char k = s[i]; if (k == 'R') break;
                if (k == 'L')
                {
                    var l = new Level { kind = k, off = 4f, y = y, depth = 2.75f, rise = rows > 50 ? 1.02f : 1.1f, rows = rows }; Front(g, 0, 0, wallHigh, wall); Hang(g, wallHigh);
                    Rows(g, l, rows >= 24 ? rows / 2 : -1); last = l;
                }
                else
                {
                    // under every level but the first: a walk behind the last row, and what holds the next one up
                    float back = last.rows > 0 ? last.End : last.off + 5f, floor = last.rows > 0 ? last.Top : last.y + Room;
                    if (last.rows > 0) { Walk(g, back, floor, 9.6f); y = floor + 9.6f; off = back + 3f; } else { y = floor; off = last.off + (k == 'S' ? 1.4f : 0); }
                    if (k == 'S') { var l = new Level { kind = k, off = off, y = y }; Suites(g, off, y); last = l; }
                    else
                    {
                        float over = k == 'U' ? -13f : -3f; int n = k == 'U' ? d.upperRows : 8; if (last.kind == 'S') over += 2f;
                        var l = new Level { kind = k, off = off + over, y = y + 3.4f, depth = 2.6f, rise = k == 'U' ? 1.78f : 1.55f, rows = n };
                        Under(g, l, y); Rows(g, l, n >= 14 ? 4 : -1); last = l;
                    }
                }
            }
            float end = last.rows > 0 ? last.End : last.off + 5f, high = last.rows > 0 ? last.Top : last.y + Room; Behind(g, end, high, true);
            if (last.rows == 0) shell.Quad(g.On(1, last.off, high), g.On(0, last.off, high), g.On(1, end + 14, high), g.On(0, end + 14, high), Slab * 1.4f, 0f);
            top = Mathf.Max(top, high); if (g.p[0].y < 0 && g.p[g.p.Length - 1].y < 0 && side) { nearTop = Mathf.Max(nearTop, high + (roofed ? 20 : 9)); foreach (var q in g.p) nearZ = Mathf.Min(nearZ, q.y - (roofed ? last.off : end + 10f)); }
            built.Add((g, last, side)); if (roofed) Canopy(g, last, side);
            // its ends, where nothing carries on
            foreach (float t in new[] { 0f, 1f }) if (t == 0 ? !g.from : !g.to) { var e = wall * 0.9f; e.a = 0; shell.Quad(g.On(t, end, 0), g.On(t, end + 10, 0), g.On(t, end, high + 3), g.On(t, end + 10, high + 3), e, 0f); }
        }

        void Each(Stretch g, System.Action<float, float> draw) { int m = g.Bends(0, 1); for (int i = 0; i < m; i++) draw(i / (float)m, (i + 1) / (float)m); }
        void Face(Stretch g, float o, float y0, float y1, Color c, float glow = 0f) => Each(g, (a, b) => shell.Quad(g.On(b, o, y0), g.On(a, o, y0), g.On(b, o, y1), g.On(a, o, y1), c, glow));
        void Flat(Stretch g, float o0, float y0, float o1, float y1, Color c, float glow = 0f) => Each(g, (a, b) => shell.Quad(g.On(b, o0, y0), g.On(a, o0, y0), g.On(b, o1, y1), g.On(a, o1, y1), c, glow));

        /// The wall the seats start behind, with a rail on it.
        void Front(Stretch g, float o, float y0, float y1, Color c)
        {
            Face(g, o, y0, y1, c); Flat(g, o, y1, o + 0.9f, y1, c * 1.15f); Face(g, o + 0.9f, y0, y1, Slab); Railing(g, o + 0.45f, y1, 1.5f, 9f); if (o < 1) Flat(g, o + 0.9f, y1 - 1.2f, 4.2f, y1 - 1.2f, Tread, Tread.a);
        }
        /// The event's banners and the sponsors', hung along it.
        void Hang(Stretch g, float high)
        {
            float w = g.Wide(0); int n = Mathf.FloorToInt(w / 30f); if (n < 1) return;
            for (int i = 0; i < n; i++)
            {
                float a = (i + 0.06f) / n, b = (i + 0.94f) / n; if (i % 2 == 0) signs.Quad(g.On(b, -0.12f, 0.5f), g.On(a, -0.12f, 0.5f), g.On(b, -0.12f, high - 0.35f), g.On(a, -0.12f, high - 0.35f), new Rect(0, 0, 1, 1));
                else { int k = rng.Next(12); pads.Quad(g.On(b, -0.12f, 0.9f), g.On(a, -0.12f, 0.9f), g.On(b, -0.12f, high - 0.7f), g.On(a, -0.12f, high - 0.7f), new Rect(k % 2 * 0.5f, 1f - (k / 2 + 1) / 12f, 0.5f, 1f / 12f)); }
            }
        }
        void Railing(Stretch g, float o, float y, float h, float every)
        {
            int n = Mathf.Max(1, Mathf.RoundToInt(g.Wide(o) / every)); for (int i = 0; i <= n; i++) { var p = g.On(i / (float)n, o, y); shell.Bar(p, p + Vector3.up * h, 0.14f, Rail, 0f); if (i < n) { var q = g.On((i + 1) / (float)n, o, y); shell.Bar(p + Vector3.up * h, q + Vector3.up * h, 0.16f, Rail, 0f); shell.Bar(p + Vector3.up * h * 0.5f, q + Vector3.up * h * 0.5f, 0.09f, Rail, 0f); } }
        }

        void Rows(Stretch g, Level l, int vom)
        {
            int n = Mathf.Max(1, Mathf.RoundToInt(g.Wide((l.off + l.End) / 2) / 37f)); bool upper = l.kind == 'U' || l.kind == 'C'; bool Vom(int i) => vom >= 0 && i > 0 && i < n && i % 2 == 1; int tier = seats.Count;
            for (int r = 0; r < l.rows; r++)
            {
                float o = l.Out(r), oSeat = o + l.depth * 0.45f, w = g.Wide(o), ws = g.Wide(oSeat), y1 = l.Step(r), y0 = y1 - l.rise; bool cut = vom >= 0 && r >= vom && r < vom + VomRows;
                for (int i = 0; i < n; i++)
                {
                    float qa = i / (float)n, qb = (i + 1) / (float)n, ta = qa + (cut && Vom(i) ? VomHalf / w : 0), tb = qb - (cut && Vom(i + 1) ? VomHalf / w : 0); int m = g.Bends(ta, tb);
                    for (int j = 0; j < m; j++) { float a = Mathf.Lerp(ta, tb, j / (float)m), b = Mathf.Lerp(ta, tb, (j + 1) / (float)m); shell.Quad(g.On(b, o, y0), g.On(a, o, y0), g.On(b, o, y1), g.On(a, o, y1), Riser, 0f); shell.Quad(g.On(b, o, y1), g.On(a, o, y1), g.On(b, o + l.depth, y1), g.On(a, o + l.depth, y1), Tread, Tread.a); }
                    float sa = qa + (cut && Vom(i) ? VomWide : Half) / ws, sb = qb - (cut && Vom(i + 1) ? VomWide : Half) / ws; int count = Mathf.FloorToInt((sb - sa) * ws / SeatWide); if (count < 1) continue;
                    m = g.Bends(sa, sb); var line = new List<(Vector3 p, Vector3 n)>(); for (int j = 0; j <= m; j++) { float t = Mathf.Lerp(sa, sb, j / (float)m); line.Add((g.On(t, o, y1), g.Out(t))); } chairs.Strip(line, count, r * 7 + i * 13);
                    for (int c = 0; c < count; c++) { float t = Mathf.Lerp(sa, sb, (c + 0.5f) / count); seats.Add(new Seat { pos = g.On(t, oSeat, y1), face = -g.Out(t), tier = -1, row = r }); }
                }
                // the stairs' painted edges, and a step halfway
                for (int i = 0; i <= n; i++)
                {
                    if (i == 0 && g.from) continue; if (cut && Vom(i)) continue; float t = i / (float)n; Vector3 P(float x, float oo, float y) => g.On(t + x / w, oo, y); float a = i == 0 ? 0.1f : -Half + 0.2f, b = i == n && !g.to ? -0.1f : Half - 0.2f;
                    shell.Quad(P(b, o, y1 + 0.03f), P(a, o, y1 + 0.03f), P(b, o + 0.25f, y1 + 0.03f), P(a, o + 0.25f, y1 + 0.03f), Edge, 0f);
                    if (r > 0) { shell.Quad(P(b, o - 1.1f, y0), P(a, o - 1.1f, y0), P(b, o - 1.1f, y0 + l.rise / 2), P(a, o - 1.1f, y0 + l.rise / 2), Riser, 0f); shell.Quad(P(b, o - 1.1f, y0 + l.rise / 2), P(a, o - 1.1f, y0 + l.rise / 2), P(b, o, y0 + l.rise / 2), P(a, o, y0 + l.rise / 2), Tread, Tread.a); }
                    if (r % 4 == 1 && r + 2 < l.rows && !(vom >= 0 && Vom(i) && r + 2 >= vom && r <= vom + VomRows)) { Vector3 u = Vector3.up * 2.9f, p = P(0, o + 1.4f, y1), q = P(0, l.Out(r + 2) + 1.4f, l.Step(r + 2)); shell.Bar(p, p + u, 0.13f, Rail, 0f); shell.Bar(q, q + u, 0.13f, Rail, 0f); shell.Bar(p + u, q + u, 0.15f, Rail, 0f); }
                }
                // the ends of it, stepped with the rows
                foreach (float t in new[] { 0f, 1f }) if (t == 0 ? !g.from : !g.to) { float under = upper ? l.y - 4.6f + r * l.rise : 0; shell.Quad(g.On(t, o, under), g.On(t, o + l.depth, under + (upper ? l.rise : 0)), g.On(t, o, y1 + 2.8f), g.On(t, o + l.depth, y1 + 2.8f + l.rise), wall, 0f); }
            }
            for (int i = 1; i < n; i++) if (Vom(i)) Entrance(g, l, vom, i / (float)n);
        }

        /// A way in: a short tunnel up through the rows, with the lit concourse at the back of it.
        void Entrance(Stretch g, Level l, int r0, float t)
        {
            int r1 = r0 + VomRows; float o0 = l.Out(r0), o1 = l.Out(r1), floor = l.Step(r0 - 1), roof = l.Step(r1 - 1), w = g.Wide(o0); Vector3 P(float x, float o, float y) => g.On(t + x / w, o, y);
            shell.Quad(P(VomHalf, o0, floor), P(-VomHalf, o0, floor), P(VomHalf, o1, floor), P(-VomHalf, o1, floor), Tread, Tread.a);
            foreach (float e in new[] { -1f, 1f }) { float a = e * VomHalf, b = e * (VomHalf + 0.4f); shell.Quad(P(a, o0, floor), P(a, o1, floor), P(a, o0, floor + l.rise + 2.8f), P(a, o1, roof + 2.8f), wall * 0.7f, 0f).Quad(P(b, o0, floor), P(b, o1, floor), P(b, o0, floor + l.rise + 2.8f), P(b, o1, roof + 2.8f), wall, 0f).Quad(P(a, o0, floor + l.rise + 2.8f), P(b, o0, floor + l.rise + 2.8f), P(a, o1, roof + 2.8f), P(b, o1, roof + 2.8f), trim, 0f).Quad(P(a, o0, floor), P(b, o0, floor), P(a, o0, floor + l.rise + 2.8f), P(b, o0, floor + l.rise + 2.8f), trim, 0f); }
            float door = Mathf.Min(floor + 7.6f, roof + 1f); shell.Quad(P(VomHalf, o1, door), P(-VomHalf, o1, door), P(VomHalf, o1, roof + 3f), P(-VomHalf, o1, roof + 3f), trim, 0f); shell.Quad(P(VomHalf, o1 + 0.4f, roof), P(-VomHalf, o1 + 0.4f, roof), P(VomHalf, o1 + 0.4f, roof + 3f), P(-VomHalf, o1 + 0.4f, roof + 3f), wall, 0f);
            Hall(P, VomHalf, o1, floor, door - floor, t);
        }
        void Hall(System.Func<float, float, float, Vector3> P, float half, float o, float floor, float high, float t)
        {
            float own = Mathf.Repeat(t * 77.1f + o, 1f), lit = d.day ? 0.55f : 1f; void B(float x0, float x1, float y0, float y1, float deep, Color c) => shell.Quad(P(x1, o + deep, floor + y0), P(x0, o + deep, floor + y0), P(x1, o + deep, floor + y1), P(x0, o + deep, floor + y1), c * lit, 1f);
            B(-half, half, 0, high * 0.45f, 8f, Warm * 0.08f); B(-half, half, high * 0.45f, high, 8f, Warm * 0.17f); B(-half * 0.8f, half * 0.7f, high * 0.62f, high * 0.8f, 7.8f, own < 0.35f ? new Color(0.75f, 0.42f, 0.12f) : own < 0.6f ? homeC : Warm * 0.75f);
            float x = Mathf.Lerp(-half, half, 0.2f + 0.6f * own); B(x - 0.7f, x + 0.7f, 0, 4.4f, 5f, new Color(0.03f, 0.03f, 0.045f)); B(x - 0.3f, x + 0.3f, 4.4f, 5.3f, 5f, new Color(0.1f, 0.07f, 0.055f));
            foreach (float e in new[] { -half, half }) shell.Quad(P(e, o, floor), P(e, o + 8, floor), P(e, o, floor + high), P(e, o + 8, floor + high), Warm * (0.1f * lit), 1f); shell.Quad(P(half, o, floor), P(-half, o, floor), P(half, o + 8, floor), P(-half, o + 8, floor), Warm * (0.07f * lit), 1f); shell.Quad(P(half, o, floor + high), P(-half, o, floor + high), P(half, o + 8, floor + high), P(-half, o + 8, floor + high), Warm * (0.12f * lit), 1f);
        }

        /// The walk behind a level's last row, open to the field, with the stands selling food at the back of it and people standing there.
        void Walk(Stretch g, float o, float y, float high)
        {
            Flat(g, o, y, o + 12f, y, Tread * 0.85f, Tread.a); float w = g.Wide(o + 12); int n = Mathf.Max(1, Mathf.RoundToInt(w / 37f)); Vector3 P(float t, float x, float oo, float yy) => g.On(t + x / w, oo, yy);
            for (int i = 0; i < n; i++)
            {
                float t = (i + 0.5f) / n, half = Mathf.Min(w / n / 2, 18.5f), open = 6.5f; int m = g.Bends(0, 1f / n);
                foreach (float e in new[] { -1f, 1f }) shell.Quad(P(t, e * half, o + 12, y), P(t, e * open, o + 12, y), P(t, e * half, o + 12, y + high), P(t, e * open, o + 12, y + high), wall * 0.7f, 0f);
                shell.Quad(P(t, open, o + 12, y + 7.4f), P(t, -open, o + 12, y + 7.4f), P(t, open, o + 12, y + high), P(t, -open, o + 12, y + high), i % 3 == 0 ? homeC : trim * 0.8f, 0f);
                Hall((x, oo, yy) => g.On(t + x / w, oo, yy), open, o + 12, y, 7.4f, t); shell.Bar(P(t, half, o + 1.5f, y), P(t, half, o + 1.5f, y + high), 1.3f, Slab * 1.3f, 0f);
                if (U() < 0.5f) ushers.Add((P(t, -5f, o + 2.2f, y), -g.Out(t), 1, true));
            }
        }

        /// The front and the underside of a level that hangs over the one below, with the ribbon board along it.
        void Under(Stretch g, Level l, float y)
        {
            float f = l.off - 1.1f, lip = l.y + 2.6f; Face(g, f, y - 1.2f, lip, trim); Flat(g, f, lip, f + 0.8f, lip, wall); Face(g, f + 0.8f, l.y, lip, wall * 0.8f); Flat(g, f + 0.8f, l.y, l.off, l.y, Tread, Tread.a); Railing(g, f + 0.4f, lip, 0.9f, 8f); Band(g, f - 0.15f, y - 0.8f, lip - 0.6f);
            Flat(g, f, y - 1.2f, l.End, l.Top - 5.5f, Slab, 0f); int n = Mathf.Max(1, Mathf.RoundToInt(g.Wide(l.off) / 37f)); // the beams under it
            for (int i = 0; i <= n; i++) { float t = i / (float)n; shell.Bar(g.On(t, f + 2, y - 2.4f), g.On(t, l.End, l.Top - 7.5f), 2f, Slab * 1.25f, 0f); }
            for (int i = 0; i < n * 3; i++) { float t = (i + 0.5f) / (n * 3); var p = g.On(t, f + 3f, y - 1.3f); shell.Box(p, new Vector3(0.9f, 0.1f, 0.9f), Warm * (d.day ? 0.5f : 1f), 1f); }
        }
        void Band(Stretch g, float o, float y0, float y1)
        {
            float w = g.Wide(o), reps = Mathf.Max(1, Mathf.Round(w / ((y1 - y0) * Screens.RibbonShape))); Each(g, (a, b) => ribbons.Quad(g.On(b, o, y0), g.On(a, o, y0), g.On(b, o, y1), g.On(a, o, y1), new Rect(-b * reps, 0, (b - a) * reps, 1)));
        }

        /// A ring of suites: people out on the balcony, and the rooms behind the glass.
        void Suites(Stretch g, float o, float y)
        {
            Face(g, o, y - 1f, y + 2.3f, wall); Flat(g, o, y + 2.3f, o + 0.4f, y + 2.3f, wall); Flat(g, o, y, o + 5f, y, Dark); Face(g, o + 0.4f, y + Room - 0.9f, y + Room, wall * 0.9f); Flat(g, o + 0.4f, y + Room, o + 5.5f, y + Room, Slab); Flat(g, o + 0.4f, y + Room - 0.9f, o + 5.5f, y + Room - 0.9f, Slab);
            float w = g.Wide(o + 2.5f); int n = Mathf.FloorToInt(w / 2.4f); for (int i = 0; i < n; i++) if (i % 7 != 6 && U() < 0.75f) { float t = (i + 0.5f) / n; seats.Add(new Seat { pos = g.On(t, o + 2.5f, y + 0.35f), face = -g.Out(t), tier = -1 }); }
            float all = Mathf.Max(1, Mathf.Round(g.Wide(o + 4.4f) / 14f)), first = rooms; rooms += all; Each(g, (a, b) => { int i = suites.v.Count; suites.Quad(g.On(b, o + 4.4f, y), g.On(a, o + 4.4f, y), g.On(b, o + 4.4f, y + Room - 0.9f), g.On(a, o + 4.4f, y + Room - 0.9f), new Rect(first + b * all, 0, (a - b) * all, 1)); });
        }

        /// Behind the last row: a walk, a wall with a fence on it, the outside of the building, and flags along the top.
        void Behind(Stretch g, float o, float y, bool tall)
        {
            Flat(g, o, y, o + 10f, y, Tread * 0.9f, Tread.a); Face(g, o + 10f, y, y + 4.5f, wall); Face(g, o + 10.8f, 0, y + 4.5f, wall * 0.85f); Flat(g, o + 10f, y + 4.5f, o + 10.8f, y + 4.5f, wall); Railing(g, o + 10.4f, y + 4.5f, 5f, 12f);
            int n = Mathf.Max(1, Mathf.RoundToInt(g.Wide(o + 10) / 64f)); for (int i = 0; i < n; i++) { float t = (i + 0.5f) / n; if (U() < 0.45f) ushers.Add((g.On(t, o + 3f, y), -g.Out(t), 1, true)); if (tall && !d.roofed) Flag(g.On(t, o + 10.4f, y + 4.5f), 21f, i % 2 == 0 ? homeC : i % 4 == 1 ? homeC2 : Color.white, 12f, 7f); }
        }
        public void Flag(Vector3 at, float high, Color c, float wide, float tall)
        {
            shell.Bar(at, at + Vector3.up * high, 0.28f, Rail, 0f); Vector3 P(float u, float v) => at + Vector3.up * (high - tall * (1 - v) - 0.3f - u * u * 0.9f) + new Vector3(u * wide, 0, Mathf.Sin(u * 6f + at.x) * 0.9f * u); for (int i = 0; i < 5; i++) { float a = i / 5f, b = (i + 1) / 5f; shell.Quad(P(a, 0), P(b, 0), P(a, 1), P(b, 1), c * (i % 2 == 0 ? 1f : 0.82f), 0f); }
        }

        /// A roof over the last rows of a side, held from behind, with the lights along its front edge.
        void Canopy(Stretch g, Level l, bool side)
        {
            bool wave = Has("wave"), frieze = Has("frieze"); float back = l.End + 14f, front = Mathf.Max(l.off - 6f, l.End - (wave ? 74f : 48f)), y = l.Top + 15f; int n = Mathf.Max(g.bent ? 8 : 4, Mathf.RoundToInt(g.Wide(l.off) / 30f)); var skin = wave ? new Color(0.86f, 0.88f, 0.9f) : steel;
            float High(float t, float u) => y + (wave ? 30f * Mathf.Pow(Mathf.Sin(Mathf.PI * Mathf.Clamp01(t)), 1.4f) * (0.55f + 0.45f * u) + 4f * u : 5f * u); // (u: 0 at the back, 1 over the field)
            for (int i = 0; i < n * 2; i++)
            {
                float a = i / (n * 2f), b = (i + 1) / (n * 2f); for (int k = 0; k < 4; k++) { float u0 = k / 4f, u1 = (k + 1) / 4f, o0 = Mathf.Lerp(back, front, u0), o1 = Mathf.Lerp(back, front, u1); shell.Quad(g.On(b, o1, High(b, u1)), g.On(a, o1, High(a, u1)), g.On(b, o0, High(b, u0)), g.On(a, o0, High(a, u0)), skin * (i % 2 == 0 ? 1f : 0.93f), 0f); }
                shell.Quad(g.On(b, front, High(b, 1) - 2.2f), g.On(a, front, High(a, 1) - 2.2f), g.On(b, front, High(b, 1)), g.On(a, front, High(a, 1)), frieze ? Color.white : trim, 0f);
                if (frieze) for (int k = 0; k < 2; k++)
                {
                    // the white arches along its edge
                    float a0 = Mathf.Lerp(a, b, k / 2f), a1 = Mathf.Lerp(a, b, (k + 1) / 2f); for (int j = 0; j < 6; j++) { float s0 = j / 6f, s1 = (j + 1) / 6f; float D(float s) => 9f * Mathf.Pow(Mathf.Abs(2 * s - 1), 2.2f) + 2.2f; float t0 = Mathf.Lerp(a0, a1, s0), t1 = Mathf.Lerp(a0, a1, s1); shell.Quad(g.On(t1, front - 0.2f, High(t1, 1) - D(s1)), g.On(t0, front - 0.2f, High(t0, 1) - D(s0)), g.On(t1, front - 0.2f, High(t1, 1)), g.On(t0, front - 0.2f, High(t0, 1)), Color.white, 0f); }
                }
            }
            for (int i = 0; i <= n; i++)
            {
                // the trusses that carry it
                float t = i / (float)n; Vector3 a = g.On(t, back, High(t, 0) - 1f), b = g.On(t, front + 1f, High(t, 1) - 1f), dn = Vector3.down * 7f; shell.Bar(g.On(t, back, l.Top), a, 1.6f, steel, 0f); shell.Bar(a + dn, b + Vector3.down, 0.8f, steel, 0f); for (int k = 0; k < 6; k++) { Vector3 p = Vector3.Lerp(a, b, k / 6f), q = Vector3.Lerp(a + dn, b + Vector3.down, (k + 0.5f) / 6f), r = Vector3.Lerp(a, b, (k + 1) / 6f); shell.Bar(p, q, 0.45f, steel, 0f); shell.Bar(q, r, 0.45f, steel, 0f); }
                if (wave) shell.Bar(g.On(t, back + 9f, 0), g.On(t, back, High(t, 0)), 2.6f, steel, 0f);
            }
            int m = Mathf.RoundToInt(g.Wide(front) / 7f); for (int i = 0; i < m; i++) { float t = (i + 0.5f) / m; var p = g.On(t, front + 1.5f, High(t, 1) - 3.4f); if (side) Bank(p, new Vector3(0, 0, 0), 1, 2, 2.2f); }
        }

        /// A bank of floodlights aimed at a place.
        readonly List<Vector3> banks = new List<Vector3>();
        /// Where a spotlight would hang: the light tower nearest a place (or about there, where they're all along a roof).
        public Vector3 TowerBy(Vector3 near)
        {
            var best = near; float d = 150f; foreach (var b in banks) { float far = new Vector2(b.x - near.x, b.z - near.z).magnitude; if (far < d) { d = far; best = b; } } return best;
        }

        void Bank(Vector3 at, Vector3 aim, int down, int across, float size)
        {
            var r = Quaternion.LookRotation(aim - at); for (int i = 0; i < across; i++) for (int j = 0; j < down; j++) { var c = at + r * new Vector3((i - (across - 1) / 2f) * size * 1.2f, (j - (down - 1) / 2f) * size * 1.2f, 0); shell.Box(c - r * Vector3.forward * 0.6f, new Vector3(size, size, 1f), Dark, 0f, r); float h = size * 0.42f; lamps.Quad(c + r * new Vector3(h, -h, 0.05f), c + r * new Vector3(-h, -h, 0.05f), c + r * new Vector3(h, h, 0.05f), c + r * new Vector3(-h, h, 0.05f), Lamp, 1f); }
        }

        void Towers()
        {
            if (d.roof == "closed") { foreach (float s in new[] { -1f, 1f }) for (int i = -6; i <= 6; i++) Bank(new Vector3(i * 24f, top + 28f, s * 92f), new Vector3(i * 12f, 0, 0), 2, 4, 2.4f); return; }
            if (d.roof == "arches") { foreach (float s in new[] { -1f, 1f }) for (int i = -8; i <= 8; i++) Bank(new Vector3(i * 22f, top + 42f, s * 118f), new Vector3(i * 10f, 0, 0), 2, 4, 2.4f); return; }
            // on masts behind the stands
            var at = new List<(Vector3 p, Vector3 o)>(); foreach (var (g, l, side) in built)
            {
                float w = g.Wide(l.End); bool roofed = false; foreach (var s in d.sides) roofed |= side && s.EndsWith("R"); if (!ball && !side || roofed && !ball) continue; int n = g.arc ? 1 : Mathf.Max(1, Mathf.RoundToInt(w / 170f)); if (ball && (d.main.EndsWith("R") && g.arc || w < 90f)) continue;
                float o = l.rows > 0 ? l.End + 14f : l.off + 18f, y = l.rows > 0 ? l.Top : l.y + Room; for (int i = 0; i < n; i++) { float t = (i + 0.5f) / n; at.Add((g.On(t, o, y), g.Out(t))); }
            }
            if (ball) foreach (float a in new[] { 0.2f, 0.8f }) { var p = AtFence(a, 95f); at.Add((new Vector3(p.x, 20f, p.y), Vector3.forward)); }
            foreach (var (p, o) in at)
            {
                float high = Mathf.Max(52f, 118f - p.y * 0.45f); Vector3 side = Vector3.Cross(Vector3.up, o) * 3.2f, tip = p + Vector3.up * high; var foot = new Vector3(p.x, 0, p.z);
                foreach (float s in new[] { -1f, 1f }) shell.Bar(foot + side * s + o * 2, tip + side * s * 0.6f + o * 2, 0.9f, steel, 0f); for (int i = 0; i < 9; i++) { Vector3 a = Vector3.Lerp(p, tip, i / 9f) + o * 2, b = Vector3.Lerp(p, tip, (i + 1) / 9f) + o * 2; float s = i % 2 == 0 ? 1 : -1; shell.Bar(a + side * s * 0.9f, b - side * s * 0.8f, 0.4f, steel, 0f); }
                banks.Add(tip); Bank(tip, new Vector3(p.x * 0.15f, 0, p.z * 0.1f + (ball ? 10f : 0f)), 5, 9, 2.9f);
            }
        }

        // --- the screens ---------------------------------------------------------------------------

        void Quad(Material m, Vector3 at, Quaternion r, float w, float h, bool face = true)
        {
            var q = new Sheet(); q.Quad(at + r * new Vector3(w / 2, -h / 2, 0), at + r * new Vector3(-w / 2, -h / 2, 0), at + r * new Vector3(w / 2, h / 2, 0), at + r * new Vector3(-w / 2, h / 2, 0), new Rect(0, 0, 1, 1)); q.Make("Screen", root, m); if (face) screens.faces.Add(new Bounds(at, new Vector3(w, h, w)));
        }

        /// A big screen on its legs, facing the rink: the game on it, the score under it, and a sponsor either side.
        void Board(Vector3 at, float w, float legs)
        {
            var way = new Vector3(-at.x, 0, -at.z).normalized; var r = Quaternion.LookRotation(way); float h = w / Screens.VideoShape, s = w / Screens.StripShape, wing = w * 0.2f, high = h + s + 3f; var mid = at + Vector3.up * (high / 2);
            shell.Box(mid - way * 2.2f, new Vector3(w + wing * 2 + 6, high + 3, 3.6f), Dark, 0f, r); shell.Box(mid + Vector3.up * (high / 2 + 4.6f) - way * 2.2f, new Vector3(w * 0.8f, 6.4f, 3f), homeC, 0f, r);
            Quad(screens.video, at + Vector3.up * (s + 2f + h / 2), r, w, h); Quad(screens.strip, at + Vector3.up * (s / 2 + 0.8f), r, w, s, false); Quad(screens.print, mid + Vector3.up * (high / 2 + 4.6f) - way * 0.55f, r, 35f, 5.5f, false);
            foreach (float e in new[] { -1f, 1f }) for (int k = 0; k < 4; k++) { float ph = (high - 2f) / 4f; var c = at + r * new Vector3(e * (w / 2 + wing / 2 + 1.4f), 0, 0) + Vector3.up * (1f + (k + 0.5f) * ph); int a = rng.Next(12); var rr = new Rect(a % 2 * 0.5f, 1f - (a / 2 + 1) / 12f, 0.5f, 1f / 12f); Vector3 P(float x, float y) => c + r * new Vector3(x * wing / 2, y * ph * 0.42f, 0); pads.Quad(P(1, -1), P(-1, -1), P(1, 1), P(-1, 1), rr); }
            for (int i = -2; i <= 2; i++) { var p = at + r * new Vector3(i * w / 4.4f, 0, -2.4f); shell.Bar(new Vector3(p.x, 0, p.z), p, 2.2f, steel, 0f); }
            for (int i = 0; i < 9; i++) shell.Box(at + r * new Vector3((i / 8f - 0.5f) * w, high + 9.4f, -1.4f), new Vector3(1.6f, 1.2f, 1.6f), Dark, 0f, r);
        }

        void Boards()
        {
            if (Has("bigscreen"))
            {
                // hung over the middle: a screen on each side as long as the rink nearly, and one on each end
                float y = 128f; const float L = 160f, H = 72f, D = 44f; shell.Box(new Vector3(0, y, 0), new Vector3(L, H, D - 3), Dark, 0f);
                foreach (float s in new[] { -1f, 1f }) { var r = Quaternion.LookRotation(new Vector3(0, 0, s)); Quad(screens.video, new Vector3(0, y + 1f, s * (D / 2 + 0.6f)), r, L - 3, H - 5); Quad(screens.slate, new Vector3(s * (L / 2 + 0.6f), y + 7, 0), Quaternion.LookRotation(new Vector3(s, 0, 0)), 50, 28); Quad(screens.strip, new Vector3(s * (L / 2 + 0.6f), y - 15, 0), Quaternion.LookRotation(new Vector3(s, 0, 0)), 50, 8, false); shell.Box(new Vector3(0, y + s * (H / 2 + 1), 0), new Vector3(L + 4, 2.4f, D + 4), steel, 0f); foreach (float z in new[] { -1f, 1f }) shell.Box(new Vector3(s * (L / 2 + 0.5f), y, z * (D / 2)), new Vector3(3, H + 4, 3), steel, 0f); }
                for (int i = -4; i <= 4; i++) foreach (float s in new[] { -1f, 1f }) { shell.Bar(new Vector3(i * 19f, y + H / 2, s * 16f), new Vector3(i * 19f, top + 78f, s * 24f), 1.1f, steel, 0f); }
                shell.Box(new Vector3(0, y - H / 2 - 5f, 0), new Vector3(70, 7, 26), Dark, 0f); foreach (float s in new[] { -1f, 1f }) Quad(screens.ribbon, new Vector3(0, y - H / 2 - 5f, s * 13.2f), Quaternion.LookRotation(new Vector3(0, 0, s)), 68, 5, false); return;
            }
            if (ball) { float a = Has("monster") ? 0.42f : Has("ivy") ? 0.5f : d.outfield.Length >= 8 ? (d.outfield[1] + d.outfield[4]) / 2 : 0.6f; int rows = 0; for (int k = 0; k + 3 < d.outfield.Length; k += 4) rows = Mathf.Max(rows, (int)d.outfield[k + 2]); var p = AtFence(a, Has("ivy") ? 58f : rows * 2.7f + 34f); if (Mathf.Abs(a - 0.5f) < 0.06f && !Has("ivy")) p = AtFence(0.6f, rows * 2.7f + 30f); Board(new Vector3(p.x, Has("ivy") ? 40f : 42f, p.y), Has("ivy") ? 76f : 104f, 0); return; }
            // football: over the ends, the open one if there is one
            foreach (float s in new[] { -1f, 1f })
            {
                string e = d.sides[s < 0 ? 2 : 3]; float back = 0, y = 24f; foreach (var (g, l, side) in built) if (!side && !g.bent && Mathf.Sign(g.p[0].x) == s) { back = l.End + 20f; y = (l.rows > 0 ? l.Top : l.y + Room) + 10f; }
                if (Has("ship") && s < 0) continue; if (e == "") back = 14f; if (d.roofed) { back -= 40f; y = Mathf.Min(y + 2f, top + 8f); } Board(new Vector3(s * (X + back), y, 0), d.roofed ? 84f : 112f, 0);
            }
        }

        // --- the roofs over the whole of it --------------------------------------------------------

        void Roof()
        {
            if (d.roof == "open") return; float ox = X + 95f, oz = Z + 95f; foreach (var (g, l, side) in built) if (!g.bent) { float o = Mathf.Max(l.End, l.off + 6f) + 12f; if (side) oz = Mathf.Max(oz, Z + o); else ox = Mathf.Max(ox, X + o); }
            bool arches = d.roof == "arches", dark = steel.grayscale < 0.4f; float edge = top + 14f, peak = arches ? 74f : dark ? 34f : 62f; const int N = 28, M = 20;
            float At(float x, float z) { float r = Mathf.Clamp01(1 - Mathf.Pow(Mathf.Abs(x) / ox, 2.4f)) * Mathf.Clamp01(1 - Mathf.Pow(Mathf.Abs(z) / oz, 2.4f)); return edge + peak * Mathf.Sqrt(r); }
            var skin = dark ? new Color(0.16f, 0.165f, 0.18f) : arches ? new Color(0.62f, 0.64f, 0.67f) : new Color(0.78f, 0.8f, 0.83f); const float Hx = 205f, Hz = 112f; // (the hole in it, when it's open)
            for (int i = 0; i < N; i++) for (int j = 0; j < M; j++)
            {
                float x0 = Mathf.Lerp(-ox, ox, i / (float)N), x1 = Mathf.Lerp(-ox, ox, (i + 1) / (float)N), z0 = Mathf.Lerp(-oz, oz, j / (float)M), z1 = Mathf.Lerp(-oz, oz, (j + 1) / (float)M); if (arches && Mathf.Abs(x0 + x1) / 2 < Hx && Mathf.Abs(z0 + z1) / 2 < Hz) continue;
                Vector3 P(float x, float z) => new Vector3(x, At(x, z), z); shell.Quad(P(x0, z0), P(x1, z0), P(x0, z1), P(x1, z1), skin * ((i + j) % 2 == 0 ? 1f : 0.94f), 0f);
                if (dark && !arches && j > 5 && j < 14) shell.Quad(P(x0 + 3, z0) + Vector3.down, P(x1 - 3, z0) + Vector3.down, P(x0 + 3, z1) + Vector3.down, P(x1 - 3, z1) + Vector3.down, new Color(0.16f, 0.2f, 0.3f), 0.8f);
            }
            for (int i = 0; i <= 14; i++) { float x = Mathf.Lerp(-ox, ox, i / 14f); for (int j = 0; j < 16; j++) { float z0 = Mathf.Lerp(-oz, oz, j / 16f), z1 = Mathf.Lerp(-oz, oz, (j + 1) / 16f); if (arches && Mathf.Abs(x) < Hx && Mathf.Abs(z0 + z1) / 2 < Hz) continue; Vector3 a = new Vector3(x, At(x, z0) - 1.4f, z0), b = new Vector3(x, At(x, z1) - 1.4f, z1); shell.Bar(a, b, 1.5f, steel, 0f); shell.Bar(a + Vector3.down * 9, b + Vector3.down * 9, 1.1f, steel, 0f); shell.Bar(j % 2 == 0 ? a : a + Vector3.down * 9, j % 2 == 0 ? b + Vector3.down * 9 : b, 0.7f, steel, 0f); } }
            if (arches) foreach (float s in new[] { -1f, 1f })
            {
                // the two great arches the roof hangs from, end to end
                Vector3 A(float t, float dy, float dz) => new Vector3(t * (ox + 60f), 292f * (1 - t * t) + dy - 6f, s * (Hz + 14f) + dz); const int K = 44;
                for (int i = 0; i < K; i++) { float t0 = Mathf.Lerp(-1, 1, i / (float)K), t1 = Mathf.Lerp(-1, 1, (i + 1) / (float)K); foreach (var (y, z) in new[] { (0f, -8f), (0f, 8f), (-30f, -8f), (-30f, 8f) }) shell.Bar(A(t0, y, z), A(t1, y, z), 2.6f, Color.white * 0.9f, 0f); foreach (float z in new[] { -8f, 8f }) shell.Bar(A(t0, i % 2 == 0 ? 0 : -30, z), A(t1, i % 2 == 0 ? -30 : 0, z), 1.3f, Color.white * 0.85f, 0f); shell.Bar(A(t0, -30, -8), A(t0, -30, 8), 1.1f, Color.white * 0.85f, 0f); }
                for (int i = -10; i <= 10; i++) { float x = i * 20f; if (Mathf.Abs(x) > Hx) continue; shell.Bar(new Vector3(x, At(x, s * Hz), s * Hz), new Vector3(x, 292f * (1 - Mathf.Pow(x / (ox + 60f), 2)) - 36f, s * (Hz + 14f)), 0.6f, steel, 0f); }
            }
            // the walls up to it, in glass where it's known for that
            foreach (float s in new[] { -1f, 1f })
            {
                shell.Quad(new Vector3(-ox, 0, s * oz), new Vector3(ox, 0, s * oz), new Vector3(-ox, edge + 2, s * oz), new Vector3(ox, edge + 2, s * oz), wall * 0.75f, 0f); bool glass = Has("glassends") || dark; const int G = 16;
                for (int i = 0; i < G; i++) { float z0 = Mathf.Lerp(-oz, oz, i / (float)G), z1 = Mathf.Lerp(-oz, oz, (i + 1) / (float)G); bool pane = glass && i > 2 && i < 13; shell.Quad(new Vector3(s * ox, 0, z0), new Vector3(s * ox, 0, z1), new Vector3(s * ox, At(s * ox, 0) + 2, z0), new Vector3(s * ox, edge + 2, z1), pane ? (d.day ? new Color(0.55f, 0.68f, 0.85f) : new Color(0.07f, 0.1f, 0.19f)) : wall * 0.75f, pane ? 1f : 0f); if (pane) { shell.Bar(new Vector3(s * (ox - 1), 0, z0), new Vector3(s * (ox - 1), edge, z0), 1.8f, steel, 0f); for (int k = 1; k < 7; k++) shell.Bar(new Vector3(s * (ox - 1), edge * k / 7f, z0), new Vector3(s * (ox - 1), edge * k / 7f, z1), 0.7f, steel, 0f); } }
            }
        }

        // --- what nobody would mistake it without ----------------------------------------------------

        void Extras()
        {
            if (Has("monster")) Monster(); if (Has("rooftops")) Rooftops();
            if (Has("waterfall"))
            {
                // the rocks past centre field, with water down them
                var c = AtFence(0.6f, 34f); for (int i = 0; i < 150; i++) { float g = U() * 6.28f, r = Mathf.Sqrt(U()), h = (1 - r) * 44f + U() * 7f, z = 7f + U() * 12f; shell.Box(new Vector3(c.x + Mathf.Cos(g) * r * 62f, h / 2, c.y + Mathf.Sin(g) * r * 24f), new Vector3(z, h, z * 0.9f), Color.Lerp(new Color(0.5f, 0.36f, 0.26f), new Color(0.36f, 0.28f, 0.22f), U()), 0f, Quaternion.Euler(U() * 14, U() * 360, U() * 14)); }
                foreach (float x in new[] { -16f, 4f, 22f }) for (int k = 0; k < 4; k++) shell.Quad(new Vector3(c.x + x - 3, 32 - k * 8, c.y - 12 - k * 4), new Vector3(c.x + x + 3, 32 - k * 8, c.y - 12 - k * 4), new Vector3(c.x + x - 2.6f, 40 - k * 8, c.y - 8 - k * 4), new Vector3(c.x + x + 2.6f, 40 - k * 8, c.y - 8 - k * 4), new Color(0.75f, 0.85f, 0.95f), 0f); for (int i = 0; i < 16; i++) Tree(new Vector3(c.x - 60 + i * 8f, 8f, c.y + 26 + U() * 14), 26 + U() * 14);
            }
            if (Has("apple")) { var c = AtFence(0.46f, 16f); shell.Turned(new Vector3(c.x, 8, c.y), new Color(0.78f, 0.06f, 0.08f), 0f, 26, (0f, 4f), (1.5f, 7.4f), (5f, 9.6f), (9f, 9.9f), (12.6f, 8.2f), (14.6f, 5f), (14f, 2f), (13f, 0.4f)); shell.Tube(new[] { new Vector3(c.x, 20, c.y), new Vector3(c.x + 0.8f, 24.6f, c.y) }, 0.5f, new Color(0.3f, 0.2f, 0.1f), 0f); shell.Box(new Vector3(c.x + 3.4f, 24, c.y), new Vector3(5.4f, 0.5f, 2.6f), new Color(0.15f, 0.5f, 0.18f), 0f, Quaternion.Euler(0, 20, 22)); shell.Box(new Vector3(c.x, 4, c.y), new Vector3(24, 8, 14), Dark, 0f); }
            if (Has("zigzag"))
                // the pavilions' folded roofs
                for (int k = 0; k + 3 < d.outfield.Length; k += 4) { var g = Curve(d.outfield[k], d.outfield[k + 1], 1.3f); float o0 = 3f + d.outfield[k + 2] * 1.5f, o1 = 3f + d.outfield[k + 2] * 2.7f + 10f, y = d.outfield[k + 3] + d.outfield[k + 2] * 1.12f + 14f; int n = 18; for (int i = 0; i < n; i++) { float a = i / (float)n, b = (i + 1) / (float)n, ya = i % 2 == 0 ? 0 : 7, yb = 7 - ya; shell.Quad(g.On(b, o0, y + yb), g.On(a, o0, y + ya), g.On(b, o1, y + yb), g.On(a, o1, y + ya), new Color(0.75f, 0.83f, 0.88f) * (i % 2 == 0 ? 1 : 0.88f), 0f); if (i % 2 == 0) shell.Bar(g.On(a, o1 - 4, 0), g.On(a, o1 - 4, y), 0.8f, steel, 0f); } }
            if (Has("cauldron")) { var c = new Vector3(-X - 62, 0, 96); shell.Turned(c, new Color(0.5f, 0.53f, 0.56f), 0f, 20, (0f, 7f), (30f, 2.6f), (78f, 2.2f), (92f, 6f), (104f, 9f), (107f, 9.3f)); shell.Turned(c + Vector3.up * 106f, new Color(1f, 0.55f, 0.14f), 1f, 14, (0f, 6f), (6f, 5f), (13f, 2.2f), (18f, 0f)); }
            if (Has("ship")) Ship(new Vector3(-X - 62f, 42f, 0));
            if (Has("tower")) { } // (its levels are in the plan)
        }

        void Tree(Vector3 at, float high) { var c = Color.Lerp(new Color(0.08f, 0.19f, 0.11f), new Color(0.13f, 0.24f, 0.12f), U()); shell.Turned(at, new Color(0.25f, 0.18f, 0.12f), 0f, 6, (0f, high * 0.035f), (high * 0.2f, high * 0.03f)); for (int k = 0; k < 4; k++) shell.Turned(at, c * (0.85f + 0.1f * k), 0f, 9, (high * (0.12f + k * 0.2f), high * (0.24f - k * 0.05f)), (high * (0.42f + k * 0.2f), 0.02f)); }

        /// Fenway's left field: the wall itself is the fence; on it the scoreboard worked by hand, on it the seats, and the lights over them.
        void Monster()
        {
            Vector2 a = AtFence(0.97f), b = AtFence(0.7f); var way = (b - a).normalized; var inw = new Vector2(way.y, -way.x); if (Vector2.Dot(inw, new Vector2(0, homeZ) - a) < 0) inw = -inw; float len = Vector2.Distance(a, b);
            Vector3 P(float x, float y, float z) { float t = 0.97f - 0.27f * x / len; var p = AtFence(t, -z); return new Vector3(p.x, y, p.y); }
            // the scoreboard: a line for each club, the numbers on their white plates
            var board = new Color(0.05f, 0.2f, 0.125f); float x0 = len * 0.28f, x1 = len * 0.86f; shell.Quad(P(x0, 3, 0.4f), P(x1, 3, 0.4f), P(x0, 19, 0.4f), P(x1, 19, 0.4f), board, 0f); foreach (float y in new[] { 3f, 8.4f, 13.7f, 19f }) shell.Bar(P(x0, y, 0.5f), P(x1, y, 0.5f), 0.35f, Color.white, 0f); foreach (float x in new[] { x0, x1 }) shell.Bar(P(x, 3, 0.5f), P(x, 19, 0.5f), 0.35f, Color.white, 0f);
            for (int r = 0; r < 2; r++) for (int i = 0; i < 9; i++) { float x = Mathf.Lerp(x0, x1, 0.36f + i * 0.068f), y = r == 0 ? 11f : 5.7f; shell.Quad(P(x - 1.7f, y - 1.9f, 0.55f), P(x + 1.7f, y - 1.9f, 0.55f), P(x - 1.7f, y + 1.9f, 0.55f), P(x + 1.7f, y + 1.9f, 0.55f), i < 3 ? new Color(0.9f, 0.9f, 0.86f) : board * 0.7f, 0f); }
            Vector3 m = P(len * 0.42f, 16.3f, 0.7f), e = P(len * 0.72f, 16.3f, 0.7f), up = Vector3.up * 2f; signs.Quad(P(len * 0.38f, 14.3f, 0.7f), P(len * 0.76f, 14.3f, 0.7f), P(len * 0.38f, 18.4f, 0.7f), P(len * 0.76f, 18.4f, 0.7f), new Rect(0, 0, 1, 1));
            for (int i = 0; i < 2; i++) { int k = i * 5 + 2; float x = len * (0.12f + i * 0.78f); pads.Quad(P(x - 14, 24, 0.4f), P(x + 14, 24, 0.4f), P(x - 14, 33, 0.4f), P(x + 14, 33, 0.4f), new Rect(k % 2 * 0.5f, 1f - (k / 2 + 1) / 12f, 0.5f, 1f / 12f)); }
            // the seats on top
            var g = Curve(0.68f, 0.985f, 1.5f); Rows(g, new Level { kind = 'O', off = 1.5f, y = 36.5f, depth = 3.2f, rise = 1.5f, rows = 4 }, -1); Railing(g, 0.3f, 37f, 3.2f, 8f); Behind(g, 14.5f, 42.5f, false);
        }

        /// The houses across the street from Wrigley, with seats of their own on their roofs.
        void Rooftops()
        {
            for (int s = 0; s < 2; s++) for (int i = 0; i < 7; i++)
            {
                float a = (s == 0 ? 0.08f : 0.6f) + i * 0.052f; var p = AtFence(a, 124f); var f = new Vector2(0, homeZ) - p; f.Normalize(); var r = Quaternion.LookRotation(new Vector3(f.x, 0, f.y)); float h = 38f + (i * 37 % 11), w = 27f; var brick = Color.Lerp(new Color(0.5f, 0.27f, 0.2f), new Color(0.62f, 0.52f, 0.42f), (i * 53 % 10) / 10f); Vector3 P(float x, float y, float z) => new Vector3(p.x, 0, p.y) + r * new Vector3(x, y, z);
                shell.Box(P(0, h / 2, -20), new Vector3(w, h, 40), brick, 0f, r); shell.Box(P(0, h + 0.6f, 0.4f), new Vector3(w + 1, 1.6f, 1.4f), brick * 1.25f, 0f, r);
                for (int fl = 0; fl < 3; fl++) foreach (float x in new[] { -8.5f, 0f, 8.5f }) { bool lit = !d.day && U() < 0.6f; shell.Box(P(x, 7 + fl * 12f, 0.1f), new Vector3(4.2f, 7, 0.4f), lit ? new Color(0.9f, 0.62f, 0.3f) : new Color(0.12f, 0.15f, 0.2f), lit ? 0.85f : 0f, r); shell.Box(P(x, 3 + fl * 12f, 0.4f), new Vector3(5, 0.6f, 0.8f), new Color(0.75f, 0.72f, 0.66f), 0f, r); }
                for (int k = 0; k < 6; k++) { shell.Box(P(0, h + 1.5f + k * 1.7f, -5 - k * 2.8f), new Vector3(w - 3, 0.35f, 2.8f), Rail * 0.8f, 0f, r); for (int j = 0; j < 11; j++) if (U() < 0.86f) seats.Add(new Seat { pos = P(-10.5f + j * 2.1f, h + 1.7f + k * 1.7f, -5 - k * 2.8f), face = new Vector3(f.x, 0, f.y), tier = -1, row = k }); }
                foreach (float x in new[] { -w / 2 + 1.5f, w / 2 - 1.5f }) shell.Bar(P(x, h, -19), P(x, h + 11, -19), 0.4f, Rail, 0f);
            }
        }

        /// Tampa's pirate ship, over the end zone.
        void Ship(Vector3 at)
        {
            var wood = new Color(0.36f, 0.22f, 0.13f); Vector3 P(float x, float y, float z) => at + new Vector3(-z, y, x); // (side on to the rink)
            for (int k = 0; k < 14; k++) { float a = k / 14f, b = (k + 1) / 14f; float Wd(float t) => 13f * Mathf.Sqrt(Mathf.Clamp01(1 - Mathf.Pow(Mathf.Abs(2 * t - 1.05f), 3))); float Sh(float t) => 12f + 9f * Mathf.Pow(2 * t - 1, 2); float xa = -52 + a * 104, xb = -52 + b * 104; foreach (float s in new[] { -1f, 1f }) { shell.Quad(P(xa, 0, s * Wd(a) * 0.5f), P(xb, 0, s * Wd(b) * 0.5f), P(xa, Sh(a), s * Wd(a)), P(xb, Sh(b), s * Wd(b)), wood * (k % 2 == 0 ? 1 : 0.9f), 0f); shell.Bar(P(xa, Sh(a) * 0.7f, s * Wd(a) * 0.97f), P(xb, Sh(b) * 0.7f, s * Wd(b) * 0.97f), 0.8f, new Color(0.8f, 0.62f, 0.2f), 0f); } shell.Quad(P(xa, Sh(a) - 3, -Wd(a)), P(xb, Sh(b) - 3, -Wd(b)), P(xa, Sh(a) - 3, Wd(a)), P(xb, Sh(b) - 3, Wd(b)), wood * 1.4f, 0f); }
            foreach (var (x, h) in new[] { (-24f, 58f), (6f, 72f), (32f, 52f) }) { shell.Tube(new[] { P(x, 8, 0), P(x, h, 0) }, 0.8f, wood, 0f); for (int k = 0; k < 2; k++) { float y = h * (0.42f + k * 0.28f), w = 15f - k * 4f; shell.Bar(P(x - w, y + h * 0.2f, 0), P(x + w, y + h * 0.2f, 0), 0.7f, wood, 0f); shell.Quad(P(x - w, y, -3), P(x + w, y, -3), P(x - w, y + h * 0.2f, -0.6f), P(x + w, y + h * 0.2f, -0.6f), new Color(0.72f, 0.12f, 0.13f), 0f); } }
            shell.Box(new Vector3(at.x, at.y / 2, at.z), new Vector3(30, at.y, 110), wall * 0.8f, 0f);
        }
    }
}
