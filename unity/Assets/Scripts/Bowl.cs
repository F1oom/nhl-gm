// The seating bowl, a tier at a time from the ice up: rows of seats in sections, with stairs between them that run straight up the tier;
// entrances cut into the upper tiers and doors behind the last rows; a walkway behind each tier under the front of the next; suites, lit
// from inside; the ribbon boards; the walls up to the roof. It also knows every seat's way out (Crowd.cs walks people along it).
// Everything is a few big meshes: Shaders/House.shader draws the building, Seat.shader the seats, Suite.shader the rooms.
using System.Collections.Generic;
using UnityEngine;

namespace Nhl3D
{
    /// A seat: where a person's feet go, the way he faces, and its tier, row and nearest aisle.
    public struct Seat { public Vector3 pos, face; public int tier, row, aisle; }

    public class Bowl
    {
        const float SeatWide = 1.92f, Half = 2f; // (half an aisle's width)
        const float Walk = 6f, Head = 7.6f, Slab = 3.1f, Room = 9.2f, VomHalf = 2.7f, VomWide = 5.1f; const int VomRows = 4;

        class Tier { public string kind; public float off, y, depth, rise; public int rows, vom = -1; public List<float> aisles; public float Out(float row) => off + row * depth; public float Tread(int row) => y + (row + 1) * rise; public bool HasVom(int a) => vom >= 0 && a % 2 == 0; }

        public readonly List<Seat> seats = new List<Seat>();
        public readonly List<(Vector3 pos, Vector3 face, int job, bool home)> ushers = new List<(Vector3, Vector3, int, bool)>();
        public float top, reach; // the last row's height, and how far out the back wall is
        public float lowerTop, lowerReach, deckFront, deckY; // the end of the lowest tier; the front of the top one
        readonly List<Tier> tiers = new List<Tier>();
        readonly Transform root; readonly ArenaData a; readonly System.Func<Vector2, int, bool> inPit;
        readonly Parts shell = new Parts(); readonly SeatMesh chairs = new SeatMesh(); readonly Color trim;
        readonly Material ribbon; readonly Zone[] zones;

        static readonly Color Tread = new Color(0.47f, 0.47f, 0.49f), Riser = new Color(0.33f, 0.33f, 0.35f), Wall = new Color(0.36f, 0.36f, 0.39f), Dark = new Color(0.13f, 0.13f, 0.15f), Steel = new Color(0.62f, 0.63f, 0.66f), Edge = new Color(0.85f, 0.78f, 0.45f), Warm = new Color(1f, 0.86f, 0.66f);

        public Bowl(Transform root, ArenaData a, Color homeC, Color homeC2, float row0, float rowY, float lowerDepth, float lowerRise, System.Func<Vector2, int, bool> inPit, Material ribbon)
        {
            this.root = root; this.a = a; this.inPit = inPit; this.ribbon = ribbon; zones = Landmarks.Zones(a); homeC = Muted(homeC); trim = Color.Lerp(homeC, new Color(0.2f, 0.2f, 0.22f), 0.35f);
            float tight = Mathf.Clamp01(a.intimacy);
            var kinds = System.Array.FindAll(a.tiers, t => t != "gondola" && t != "bridge");
            int uppers = System.Array.FindAll(kinds, t => t == "upper").Length, gaps = kinds.Length - 1;
            // how many rows up top: as many as it takes to seat the building's own capacity
            int upper = 8; for (; upper < 30; upper++) { Lay(upper, false); if (Count() + suiteSeats >= a.capacity * 1.01f) break; }
            Lay(upper, true);

            void Lay(int upperRows, bool build)
            {
                tiers.Clear(); suiteSeats = 0; float off = row0, y = rowY; int suites = a.suiteRings;
                for (int k = 0; k < kinds.Length; k++)
                {
                    string kind = kinds[k]; bool first = k == 0;
                    if (!first)
                    {
                        // the next tier starts out over the walkway; a ring or two of suites may come between
                        float hang = System.Array.IndexOf(a.extras, "overhang") >= 0 ? -7f : 1f;
                        int left = gaps - k + 1, rings = Mathf.Min(2, left == 1 ? suites : Mathf.Min(1, suites)); suites -= rings; suiteSeats += rings * (int)(Oval.Round(off + 3f) / 2.35f * 6f / 7f);
                        if (build) Between(tiers[k - 1], off, y, off + hang, rings);
                        off += hang; y += Head + Slab;
                        for (int r = 0; r < rings; r++) { off += 1.2f; y += Room; }
                        off += 1f; // (room for the front row's feet behind the parapet)
                    }
                    var t = new Tier { kind = kind, off = off, y = y, depth = kind == "upper" ? 2.65f : lowerDepth, rise = kind == "lower" ? lowerRise : kind == "club" ? 1.35f : 1.6f + tight * 0.3f + (k > 2 ? 0.2f : 0f) };
                    t.rows = kind == "lower" ? (a.lowerRows > 0 ? a.lowerRows : Mathf.RoundToInt(17 + tight * 6)) : kind == "club" ? 8 : Mathf.Max(6, upperRows / (first ? 1 : uppers));
                    if (kind == "upper" && t.rows > 9) t.vom = Mathf.Max(2, t.rows / 4);
                    t.aisles = Aisles(t.Out(t.rows * 0.5f)); tiers.Add(t);
                    if (build) Rows(k);
                    off = t.Out(t.rows); y = t.Tread(t.rows - 1);
                    if (first) { lowerTop = y; lowerReach = off; }
                    if (k == kinds.Length - 1) { deckFront = t.off; deckY = t.y; }
                }
                top = y; reach = off + Walk;
                if (build) Back(suites);
            }
            shell.Make("Stands", root, Mats.Of("NHL/House"));
            var m = Mats.Own("NHL/Seat"); m.SetColor("_Color", Color.Lerp(homeC, new Color(0.16f, 0.17f, 0.2f), 0.35f));
            chairs.Make("Seats", root, m);
        }

        /// The club's colour as a building wears it: a bright one is toned down.
        static Color Muted(Color c) { float l = c.grayscale; c = l > 0.3f ? c * (0.3f / l) : c; c.a = 1; return c; }
        int suiteSeats;
        int Count() { float n = 0; foreach (var t in tiers) for (int r = 0; r < t.rows; r++) n += (Oval.Round(t.Out(r)) - t.aisles.Count * Half * 2f) / SeatWide - (r == 0 && t == tiers[0] ? 40 : 0); return (int)n; }

        /// Where the stairs go in a tier: every joint between a side and a corner, and evenly between them, about fifteen seats apart.
        static List<float> Aisles(float mid)
        {
            var l = new List<float>(); int inCorner = Mathf.Max(2, Mathf.RoundToInt(Mathf.PI / 2f * (ArenaBuilder.CORNER + mid) / 30f));
            for (int k = 0; k < 8; k++) { int n = k % 2 == 0 ? inCorner : k == 1 || k == 5 ? 5 : 1; for (int i = 0; i < n; i++) l.Add(k + i / (float)n); }
            return l;
        }

        // --- a tier ------------------------------------------------------------------------------

        void Rows(int k)
        {
            var t = tiers[k]; bool first = k == 0; int n = t.aisles.Count;
            for (int r = 0; r < t.rows; r++)
            {
                float o = t.Out(r), y0 = t.Tread(r) - t.rise, y1 = t.Tread(r), oSeat = o + t.depth * 0.45f;
                bool vomRow = t.vom >= 0 && r >= t.vom && r < t.vom + VomRows;
                for (int i = 0; i < n; i++)
                {
                    float qa = t.aisles[i], qb = i + 1 < n ? t.aisles[i + 1] : 8f;
                    // the concrete, right across the section and its aisle (but not over an entrance)
                    float sa = Oval.S(qa, o) + (vomRow && t.HasVom(i) ? VomHalf : 0), sb = Oval.S(qb, o) - (vomRow && t.HasVom((i + 1) % n) ? VomHalf : 0);
                    var stops = Oval.Stops(sa, sb, o);
                    if (first && r < 4) { foreach (float g in Gaps) { float at = Oval.S(g, o); if (at > sa + 0.05f && at < sb - 0.05f) stops.Add(at); } stops.Sort(); }
                    for (int j = 1; j < stops.Count; j++)
                    {
                        float q0 = Oval.Q(stops[j - 1], o), q1 = Oval.Q(stops[j] - 0.001f, o); if (first && Pit(q0, q1, r)) continue;
                        shell.Quad(Oval.On(q1, o, y0), Oval.On(q0, o, y0), Oval.On(q1, o, y1), Oval.On(q0, o, y1), Riser);
                        shell.Quad(Oval.On(q1, o, y1), Oval.On(q0, o, y1), Oval.On(q1, o + t.depth, y1), Oval.On(q0, o + t.depth, y1), Tread);
                    }
                    // the seats, between this aisle and the next
                    float wa = vomRow && t.HasVom(i) ? VomWide : Half, wb = vomRow && t.HasVom((i + 1) % n) ? VomWide : Half;
                    float s0 = Oval.S(qa, oSeat) + wa, s1 = Oval.S(qb, oSeat) - wb;
                    foreach (var (f, g) in Clear(k, r, oSeat, Free(s0, s1, oSeat, first ? r : 99)))
                    {
                        int count = Mathf.FloorToInt((g - f) / SeatWide); if (count < 1) continue; float wide = (g - f) / count;
                        chairs.Row(f, g, wide, o, y1, r * 7 + i * 13 + k * 31);
                        for (int c = 0; c < count; c++)
                        {
                            float s = f + (c + 0.5f) * wide, q = Oval.Q(s, oSeat); var face = -Oval.Out(q);
                            seats.Add(new Seat { pos = Oval.On(q, oSeat, y1), face = face, tier = k, row = r, aisle = s < (s0 + s1) / 2 ? i : (i + 1) % n });
                        }
                    }
                    Stairs(t, i, r, first);
                }
            }
            for (int i = 0; i < n; i++) { if (t.HasVom(i)) Entrance(t, i); Rail(t, i, first, k); }
        }

        // --- a landmark's place among the seats (Landmarks.cs) ---------------------------------------

        bool In(in Zone z, int k) => k == Place(z); // (a club level that isn't there: the lower tier's top)
        int Place(in Zone z) { for (int k = tiers.Count - 1; k >= 0; k--) if (tiers[k].kind == z.tier) return k; return 0; }
        bool Zoned(int k, int r, float q, float o) { foreach (var z in zones) if (In(z, k) && r >= tiers[k].rows - z.rows) { Span(z, tiers[k], o, out float l, out float h); float s = Oval.S(q, o), lap = Oval.Round(o); if (s > l && s < h || s + lap > l && s + lap < h) return true; } return false; }
        /// The parts of a row that no landmark stands on.
        List<(float, float)> Clear(int k, int r, float o, IEnumerable<(float, float)> row)
        {
            var l = new List<(float, float)>(row);
            foreach (var z in zones) if (In(z, k) && r >= tiers[k].rows - z.rows)
            {
                Span(z, tiers[k], o, out float a, out float b); float lap = Oval.Round(o);
                foreach (float at in new[] { 0f, -lap }) { var kept = new List<(float, float)>(); foreach (var (f, g) in l) { if (g <= a + at || f >= b + at) { kept.Add((f, g)); continue; } if (f < a + at) kept.Add((f, a + at)); if (g > b + at) kept.Add((b + at, g)); } l = kept; }
            }
            return l;
        }
        /// Where a zone starts and ends, feet round at o: its sides run straight up the tier.
        static void Span(in Zone z, Tier t, float o, out float l, out float h) { float o0 = t.Out(t.rows - z.rows), m = Oval.S(z.q, o0); l = Oval.S(Oval.Q(m - z.half, o0), o) - 0.7f; h = Oval.S(Oval.Q(m + z.half, o0), o) + 0.7f; if (h < l) h += Oval.Round(o); } // (one may lie across the place where the path starts again)
        /// Builds its platform over the rows it takes, level with the last of them: its middle, and how deep it is.
        public bool Platform(in Zone zone, out Vector3 at, out float deep)
        {
            var p = new Parts(); var t = tiers[Place(zone)]; int r0 = t.rows - zone.rows; float o0 = t.Out(r0), o1 = t.Out(t.rows) + 0.5f, y = t.Tread(t.rows - 1) + 0.12f, below = t.Tread(Mathf.Max(0, r0 - 1)); float q = zone.q, half = zone.half; deep = o1 - o0;
            Vector3 P(float w, float o, float yy) => Oval.OnS(Oval.S(q, o0) + w, o0, yy) + Oval.Out(Oval.Q(Oval.S(q, o0) + w, o0)) * (o - o0);
            for (int i = 0; i < 6; i++)
            {
                float a0 = Mathf.Lerp(-half, half, i / 6f), a1 = Mathf.Lerp(-half, half, (i + 1) / 6f); p.Quad(P(a1, o0, y), P(a0, o0, y), P(a1, o1, y), P(a0, o1, y), Dark * 1.6f, 0f); p.Quad(P(a1, o0, below), P(a0, o0, below), P(a1, o0, y + 0.1f), P(a0, o0, y + 0.1f), trim, 0f);
                p.Bar(P(a0, o0, y + 3f), P(a1, o0, y + 3f), 0.16f, Steel, 0f); p.Bar(P(a0, o0, y), P(a0, o0, y + 3f), 0.12f, Steel, 0f); p.Bar(P(a0, o0, y + 1.5f), P(a1, o0, y + 1.5f), 0.08f, Steel, 0f);
            }
            foreach (float e in new[] { -half, half }) { p.Quad(P(e, o0, below), P(e, o1, below), P(e, o0, y), P(e, o1, y), trim * 0.8f, 0f); p.Bar(P(e, o0, y + 3f), P(e, o1, y + 3f), 0.16f, Steel, 0f); p.Bar(P(e, o0, y), P(e, o0, y + 3f), 0.12f, Steel, 0f); }
            p.Make("Platform", root, Mats.Of("NHL/House")); at = P(0, (o0 + o1) / 2, y); return true;
        }

        bool Pit(float q0, float q1, int r) { Oval.At((q0 + q1) / 2, out var p, out _); return inPit(p, r); }
        /// Where the benches and the penalty boxes start and end.
        static readonly float[] Gaps = { 1 + (72 - Rink.BenchHalf) / 144f, 1 + (72 + Rink.BenchHalf) / 144f, 5 + (72 - Rink.BoxHalf) / 144f, 5 + (72 + Rink.BoxHalf) / 144f };

        /// The parts of a row that are clear of the benches and the penalty boxes.
        IEnumerable<(float, float)> Free(float s0, float s1, float o, int r)
        {
            bool In(float s) { Oval.At(Oval.Q(s, o), out var p, out _); return inPit(p, r); }
            if (r > 8) { yield return (s0, s1); yield break; }
            float from = float.NaN;
            for (float s = s0; ; s += 0.25f)
            {
                bool end = s >= s1; if (end) s = s1; bool ok = !In(s);
                if (ok && float.IsNaN(from)) from = s;
                if ((!ok || end) && !float.IsNaN(from)) { if (s - from > 2.2f) yield return (from, s); from = float.NaN; }
                if (end) yield break;
            }
        }

        /// One row's worth of an aisle's stairs: a step halfway up to it, and a painted edge on both.
        void Stairs(Tier t, int i, int r, bool first)
        {
            float o = t.Out(r), y1 = t.Tread(r), y0 = y1 - t.rise, mid = y0 + t.rise / 2, s = Oval.S(t.aisles[i], o); const float In = 1.15f, Up = 0.02f;
            if (first && Pit(t.aisles[i], t.aisles[i], r)) return;
            bool vom = t.HasVom(i) && r >= t.vom && r <= t.vom + VomRows;
            foreach (var (a0, a1) in vom ? new[] { (-VomWide + 0.3f, -VomHalf - 0.1f), (VomHalf + 0.1f, VomWide - 0.3f) } : new[] { (-Half + 0.15f, Half - 0.15f) })
            {
                Vector3 P(float w, float oo, float y) => Oval.OnS(Oval.S(t.aisles[i], oo) + w, oo, y);
                if (r > 0)
                {
                    shell.Quad(P(a1, o - In, y0), P(a0, o - In, y0), P(a1, o - In, mid), P(a0, o - In, mid), Riser);
                    shell.Quad(P(a1, o - In, mid), P(a0, o - In, mid), P(a1, o, mid), P(a0, o, mid), Tread * 1.08f);
                    shell.Quad(P(a1, o - In, mid + Up), P(a0, o - In, mid + Up), P(a1, o - In + 0.2f, mid + Up), P(a0, o - In + 0.2f, mid + Up), Edge);
                }
                shell.Quad(P(a1, o, y1 + Up), P(a0, o, y1 + Up), P(a1, o + 0.2f, y1 + Up), P(a0, o + 0.2f, y1 + Up), Edge);
            }
        }

        /// A handrail up the middle of an aisle, in lengths with gaps to cross by.
        void Rail(Tier t, int i, bool first, int k)
        {
            float q = t.aisles[i];
            for (int r = first ? 5 : 1; r + 2 < t.rows; r += 4)
            {
                if (t.HasVom(i) && r + 2 >= t.vom && r <= t.vom + VomRows || Zoned(k, r + 2, q, t.Out(r + 2))) continue;
                Vector3 b = Oval.On(q, t.Out(r) + 1.5f, t.Tread(r)), e = Oval.On(q, t.Out(r + 2) + 1.5f, t.Tread(r + 2)); var up = Vector3.up * 2.9f;
                Bar(b, b + up, 0.13f); Bar(e, e + up, 0.13f); Bar(b + up, e + up, 0.15f);
            }
        }
        void Bar(Vector3 a, Vector3 b, float w, Color? c = null) => shell.Bar(a, b, w, c ?? Steel);

        /// An entrance: a short tunnel out from under the rows, with a lit way in at the back of it and walls round it.
        void Entrance(Tier t, int i)
        {
            int r0 = t.vom, r1 = t.vom + VomRows; float o0 = t.Out(r0), o1 = t.Out(r1), floor = t.Tread(r0 - 1), roof = t.Tread(r1 - 1); float q = t.aisles[i];
            Vector3 P(float w, float o, float y) => Oval.OnS(Oval.S(q, o) + w, o, y);
            shell.Quad(P(VomHalf, o0, floor), P(-VomHalf, o0, floor), P(VomHalf, o1, floor), P(-VomHalf, o1, floor), Tread * 0.9f);
            foreach (float e in new[] { -1f, 1f })
            {
                // the side walls climb with the rows, a rail's height above them
                for (int r = r0; r < r1; r++)
                {
                    float o = t.Out(r), oe = t.Out(r + 1), h = t.Tread(r) + 2.7f; var inside = Wall * 0.8f;
                    shell.Quad(P(e * VomHalf, o, floor), P(e * VomHalf, oe, floor), P(e * VomHalf, o, h), P(e * VomHalf, oe, h), inside);
                    shell.Quad(P(e * (VomHalf + 0.35f), o, t.Tread(r)), P(e * (VomHalf + 0.35f), oe, t.Tread(r)), P(e * (VomHalf + 0.35f), o, h), P(e * (VomHalf + 0.35f), oe, h), Wall);
                    shell.Quad(P(e * VomHalf, o, h), P(e * (VomHalf + 0.35f), o, h), P(e * VomHalf, oe, h), P(e * (VomHalf + 0.35f), oe, h), trim);
                    shell.Quad(P(e * VomHalf, o, h - t.rise), P(e * (VomHalf + 0.35f), o, h - t.rise), P(e * VomHalf, o, h), P(e * (VomHalf + 0.35f), o, h), trim);
                }
            }
            // the wall over the way in, and the way in
            float lintel = roof + 2.9f, door = Mathf.Min(floor + 7.2f, roof + 1.2f);
            shell.Quad(P(VomHalf, o1, door), P(-VomHalf, o1, door), P(VomHalf, o1, lintel), P(-VomHalf, o1, lintel), trim);
            shell.Quad(P(VomHalf + 0.35f, o1 + 0.35f, roof), P(-VomHalf - 0.35f, o1 + 0.35f, roof), P(VomHalf + 0.35f, o1 + 0.35f, lintel), P(-VomHalf - 0.35f, o1 + 0.35f, lintel), Wall);
            shell.Quad(P(VomHalf + 0.35f, o1, lintel), P(-VomHalf - 0.35f, o1, lintel), P(VomHalf + 0.35f, o1 + 0.35f, lintel), P(-VomHalf - 0.35f, o1 + 0.35f, lintel), trim);
            Hall(q, o1, floor, VomHalf, door - floor);
        }

        /// A lit way in, seen from the seats: the hall behind it, a few feet deep.
        void Hall(float q, float o, float floor, float half, float high)
        {
            Vector3 P(float w, float d, float y) => Oval.OnS(Oval.S(q, o) + w, o, floor + y) + Oval.Out(q) * d; const float Deep = 9f;
            void Back(float x0, float x1, float y0, float y1, float d, Color c) => shell.Quad(P(x1, d, y0), P(x0, d, y0), P(x1, d, y1), P(x0, d, y1), c, 1f);
            // the concourse: its far wall, darker toward the floor, a stand's lit sign on it and somebody going by
            Back(-half, half, 0, high * 0.45f, Deep, Warm * 0.09f); Back(-half, half, high * 0.45f, high, Deep, Warm * 0.17f); float own = Mathf.Repeat(q * 7.13f + o, 1f);
            Back(-half * 0.8f, half * 0.75f, high * 0.62f, high * 0.8f, Deep - 0.1f, own < 0.35f ? new Color(0.75f, 0.45f, 0.14f) : own < 0.6f ? new Color(0.2f, 0.45f, 0.75f) : Warm * 0.8f);
            float x = Mathf.Lerp(-half, half, 0.2f + 0.6f * own); Back(x - 0.7f, x + 0.7f, 0, 4.4f, Deep - 2f, new Color(0.03f, 0.03f, 0.045f)); Back(x - 0.3f, x + 0.3f, 4.4f, 5.4f, Deep - 2f, new Color(0.1f, 0.07f, 0.055f));
            shell.Quad(P(half, 0, 0), P(-half, 0, 0), P(half, Deep, 0), P(-half, Deep, 0), Warm * 0.07f, 1f);
            shell.Quad(P(half, 0, high), P(-half, 0, high), P(half, Deep, high), P(-half, Deep, high), Warm * 0.1f, 1f); shell.Quad(P(half * 0.5f, 3f, high - 0.05f), P(-half * 0.5f, 3f, high - 0.05f), P(half * 0.5f, 5f, high - 0.05f), P(-half * 0.5f, 5f, high - 0.05f), Warm, 1f);
            foreach (float e in new[] { -half, half }) shell.Quad(P(e, 0, 0), P(e, Deep, 0), P(e, 0, high), P(e, Deep, high), Warm * 0.11f, 1f);
        }

        // --- between the tiers, and behind them ----------------------------------------------------

        /// Something the same all the way round: what `draw` makes between each two stops.
        static void All(float o, System.Action<float, float> draw) { var s = Oval.Stops(0, Oval.Round(o), o); for (int i = 1; i < s.Count; i++) draw(i == 1 ? 0f : Oval.Q(s[i - 1], o), i == s.Count - 1 ? 8f : Oval.Q(s[i], o)); }
        void Face(float o, float y0, float y1, Color c, float glow = 0f) => All(o, (q0, q1) => shell.Quad(Oval.On(q1, o, y0), Oval.On(q0, o, y0), Oval.On(q1, o, y1), Oval.On(q0, o, y1), c, glow));
        void Flat(float o0, float o1, float y, Color c, float glow = 0f) => All(o1, (q0, q1) => shell.Quad(Oval.On(q1, o0, y), Oval.On(q0, o0, y), Oval.On(q1, o1, y), Oval.On(q0, o1, y), c, glow));

        /// Behind the last row of a tier: a walkway with doors off it, under the front of the next; then the ribbon board, and the suites.
        void Between(Tier below, float off, float y, float front, int rings)
        {
            Walkway(below, off, y, Head);
            float c = y + Head, s = c + Slab;
            Flat(front, off + Walk, c, Dark);
            // small lamps under the edge, over the last rows
            float q = 0; float per = Oval.Round(front + 2f); for (float at = 6f; at < per; at += 13f) { q = Oval.Q(at, front + 2f); var p = Oval.On(q, front + 2.2f, c - 0.03f); var r = Vector3.Cross(Vector3.up, Oval.Out(q)); var u = Oval.Out(q); shell.Quad(p - r * 0.4f - u * 0.4f, p + r * 0.4f - u * 0.4f, p - r * 0.4f + u * 0.4f, p + r * 0.4f + u * 0.4f, Warm, 1f); }
            Ribbon(front, c + 0.2f, s - 0.25f); Face(front, c, s, Dark);
            for (int i = 0; i < rings; i++)
            {
                float f = front + i * 1.2f, floor = s + i * Room;
                Suites(f, floor);
                if (i + 1 < rings) { Flat(f, f + 5f, floor + Room - 0.9f, Dark); Face(f + 1.2f, floor + Room - 0.9f, floor + Room, trim); }
            }
            if (rings > 0) { float f = front + rings * 1.2f, y1 = s + rings * Room; Flat(f, f + 5f, y1 - 1f, Dark); Face(f, y1 - 1f, y1, Dark); }
            // the parapet in front of the next tier's first row
            float o = front + rings * 1.2f, yy = s + rings * Room; Parapet(o, yy, 2.5f); Flat(o, o + 1.1f, yy, Tread * 0.8f);
        }
        void Parapet(float o, float y, float h)
        {
            Face(o - 0.3f, y, y + h, trim); Face(o - 0.02f, y, y + h, Wall * 0.8f); Flat(o - 0.3f, o, y + h, Wall);
            float per = Oval.Round(o); int n = Mathf.RoundToInt(per / 6f);
            for (int i = 0; i < n; i++) { float q = Oval.Q(i * per / n, o); Bar(Oval.On(q, o - 0.15f, y + h), Oval.On(q, o - 0.15f, y + h + 0.75f), 0.1f); }
            var st = Oval.Stops(0, per, o - 0.15f); for (int i = 1; i < st.Count; i++) Bar(Oval.OnS(st[i - 1], o - 0.15f, y + h + 0.75f), Oval.OnS(st[i] - 0.01f, o - 0.15f, y + h + 0.75f), 0.14f);
        }

        void Walkway(Tier t, float off, float y, float high)
        {
            Flat(off, off + Walk, y, Tread * 0.85f); float o = off + Walk;
            if (t == tiers[0] && System.Array.IndexOf(a.extras, "loge") >= 0)
            {
                // tables with a small screen each, along the front of it
                float at = off + 0.9f, per = Oval.Round(at); int n = Mathf.RoundToInt(per / 9f);
                for (int i = 0; i < n; i++) { float q = Oval.Q((i + 0.5f) * per / n, at); var m = Oval.On(q, at, y); var turn = Quaternion.LookRotation(-Oval.Out(q)); shell.Box(m + Vector3.up * 2.6f, new Vector3(6.2f, 0.18f, 1.7f), Steel, 0f, turn); shell.Box(m + Vector3.up * 1.3f, new Vector3(5.6f, 2.6f, 0.2f), trim, 0f, turn); shell.Box(m + Vector3.up * 3.2f + turn * new Vector3(1.8f, 0, 0.3f), new Vector3(1.4f, 0.8f, 0.08f), new Color(0.45f, 0.65f, 0.95f), 1f, turn); }
            }
            // the wall, with a door at the top of each aisle that has no other way out
            var doors = new List<float>(); for (int i = 0; i < t.aisles.Count; i++) if (!t.HasVom(i)) doors.Add(t.aisles[i]);
            const float D = 3f, Tall = 7f;
            for (int i = 0; i < doors.Count; i++)
            {
                float s0 = Oval.S(doors[i], o) + D, s1 = (i + 1 < doors.Count ? Oval.S(doors[i + 1], o) : Oval.Round(o) + Oval.S(doors[0], o)) - D; var st = Oval.Stops(s0, s1, o);
                for (int j = 1; j < st.Count; j++) shell.Quad(Oval.OnS(st[j], o, y), Oval.OnS(st[j - 1], o, y), Oval.OnS(st[j], o, y + high), Oval.OnS(st[j - 1], o, y + high), Wall * 0.75f);
                float q = doors[i], s = Oval.S(q, o); Vector3 P(float w, float yy) => Oval.OnS(s + w, o, y + yy);
                shell.Quad(P(D, Tall), P(-D, Tall), P(D, high), P(-D, high), trim); Hall(q, o, y, D, Tall);
                if (i % 3 == 1) ushers.Add((Oval.OnS(s + D + 1.6f, o - 1.6f, y), -Oval.Out(q), 1, true));
            }
        }

        void Ribbon(float o, float y0, float y1)
        {
            var v = new List<Vector3>(); var uv = new List<Vector2>(); var tri = new List<int>(); float oo = o - 0.12f, per = Oval.Round(oo), high = y1 - y0, reps = Mathf.Max(1, Mathf.Round(per / (high * Screens.RibbonShape)));
            var st = Oval.Stops(0, per, oo);
            for (int i = 0; i < st.Count; i++)
            {
                float s = i == st.Count - 1 ? per - 0.001f : st[i]; float u = reps * (1f - st[i] / per); v.Add(Oval.OnS(s, oo, y0)); uv.Add(new Vector2(u, 0)); v.Add(Oval.OnS(s, oo, y1)); uv.Add(new Vector2(u, 1));
                if (i > 0) { int k = v.Count - 4; tri.AddRange(new[] { k + 2, k, k + 3, k, k + 1, k + 3 }); }
            }
            MeshKit.Obj("Ribbon", root, MeshKit.Build(v, uv, tri), ribbon, false);
        }

        /// A ring of suites: people at the front rail, and the rooms behind them.
        void Suites(float o, float floor, bool people = true)
        {
            if (people)
            {
                Face(o, floor, floor + 2.3f, trim * 0.8f); Flat(o, o + 0.35f, floor + 2.3f, Wall); Flat(o, o + 4.2f, floor, Dark);
                float oSeat = o + 2.5f, per = Oval.Round(oSeat); int n = Mathf.FloorToInt(per / 2.35f);
                for (int i = 0; i < n; i++) { if (i % 7 == 6) continue; float q = Oval.Q((i + 0.5f) * per / n, oSeat); seats.Add(new Seat { pos = Oval.On(q, oSeat, floor + 0.35f), face = -Oval.Out(q), tier = -1 }); }
            }
            var v = new List<Vector3>(); var uv = new List<Vector2>(); var tri = new List<int>(); float oo = o + (people ? 4.2f : 0f), y1 = floor + Room - 0.9f, round = Oval.Round(oo), rooms = Mathf.Round(round / 14f); var st = Oval.Stops(0, round, oo);
            for (int i = 0; i < st.Count; i++)
            {
                float s = i == st.Count - 1 ? round - 0.001f : st[i], u = st[i] / round * rooms; v.Add(Oval.OnS(s, oo, floor)); uv.Add(new Vector2(u, 0)); v.Add(Oval.OnS(s, oo, y1)); uv.Add(new Vector2(u, 1));
                if (i > 0) { int k = v.Count - 4; tri.AddRange(new[] { k + 2, k, k + 3, k, k + 1, k + 3 }); }
            }
            MeshKit.Obj("Suites", root, MeshKit.Build(v, uv, tri), Mats.Of("NHL/Suite"), false);
        }

        /// Behind the top tier: the last walkway, and the wall up to the roof (with the press box or more suites in it).
        void Back(int suites)
        {
            var t = tiers[tiers.Count - 1]; float off = t.Out(t.rows), y = top; Walkway(t, off, y, 9f); float o = off + Walk;
            bool band = suites > 0 || a.press == "top";
            Face(o, y + 9f, y + 11f, trim);
            if (band) { Suites(o + 0.1f, y + 11f, false); Face(o, y + 11f + Room - 0.9f, y + 60f, Wall * 0.7f); }
            else Face(o, y + 11f, y + 60f, Wall * 0.7f);
            // the way out at the very bottom, in front of the first row
            // (but not over the benches and the penalty boxes, where it would cut the men sat there in half)
            float at = tiers[0].off; var cuts = Oval.Stops(0, Oval.Round(at), at); foreach (float g in Gaps) cuts.Add(Oval.S(g, at)); cuts.Sort();
            for (int i = 1; i < cuts.Count; i++)
            {
                if (cuts[i] - cuts[i - 1] < 0.01f) continue;
                float q0 = i == 1 ? 0f : Oval.Q(cuts[i - 1], at), q1 = i == cuts.Count - 1 ? 8f : Oval.Q(cuts[i] - 0.001f, at); if (Pit(q0, q1, 0)) continue;
                shell.Quad(Oval.On(q1, 0.45f, tiers[0].y), Oval.On(q0, 0.45f, tiers[0].y), Oval.On(q1, at, tiers[0].y), Oval.On(q0, at, tiers[0].y), Tread * 0.9f);
            }
        }

        // --- the way out ---------------------------------------------------------------------------

        /// From a seat to a door: along the row, up or down the stairs, and out. False where there's no way (a suite).
        public bool WayOut(in Seat s, List<Vector3> path)
        {
            path.Clear(); if (s.tier < 0) return false;
            var t = tiers[s.tier]; float q = t.aisles[s.aisle]; bool vom = t.HasVom(s.aisle); float side = Side(s.pos, q);
            Vector3 P(float w, float o, float y) => Oval.OnS(Oval.S(q, o) + w, o, y);
            float o0 = t.Out(s.row) + 0.55f, by = 0.95f * side; path.Add(s.pos); 
            bool inVom = vom && s.row >= t.vom && s.row < t.vom + VomRows; const float Edge2 = (VomHalf + VomWide) / 2f;
            path.Add(P(inVom ? Edge2 * side : by, o0, t.Tread(s.row)));
            if (vom)
            {
                int r1 = t.vom + VomRows;
                if (s.row > r1) path.Add(P(by, t.Out(r1) + 1.4f, t.Tread(r1)));
                if (s.row >= t.vom) { if (s.row >= r1) path.Add(P(Edge2 * side, t.Out(r1) + 0.4f, t.Tread(r1))); path.Add(P(Edge2 * side, t.Out(t.vom) - 1.2f, t.Tread(t.vom - 1))); }
                else path.Add(P(by, t.Out(t.vom - 1) + 1f, t.Tread(t.vom - 1)));
                path.Add(P(0.8f * side, t.Out(t.vom) + 1f, t.Tread(t.vom - 1))); path.Add(P(0.8f * side, t.Out(r1) + 7f, t.Tread(t.vom - 1)));
            }
            else { float end = t.Out(t.rows); path.Add(P(by, end + 1.5f, t.Tread(t.rows - 1))); path.Add(P(by, end + Walk + 7f, t.Tread(t.rows - 1))); }
            return true;
        }
        static float Side(Vector3 pos, float q) { var n = Oval.Out(q); Oval.At(q, out var p, out _); var round = new Vector3(-n.z, 0, n.x); return Vector3.Dot(pos - new Vector3(p.x, pos.y, p.y), round) >= 0 ? 1f : -1f; }
        public float Slope(int tier) => tiers[tier].rise / tiers[tier].depth;
        /// A place on a tier (0 the lowest): q round it, so many rows up.
        public Vector3 On(int tier, float q, float row) { var t = tiers[Mathf.Clamp(tier, 0, tiers.Count - 1)]; return Oval.On(q, t.Out(row), t.y + (row + 1) * t.rise); }
        public int Tiers => tiers.Count;
        public int RowsOf(int tier) => tiers[Mathf.Clamp(tier, 0, tiers.Count - 1)].rows;
    }

    /// Rows of seats as bent strips, five faces to a row whatever its length: Shaders/Seat.shader cuts them into single seats.
    public class SeatMesh
    {
        readonly List<Vector3> v = new List<Vector3>(), n = new List<Vector3>(); readonly List<Vector4> uv = new List<Vector4>(); readonly List<int> tri = new List<int>();

        public void Row(float s0, float s1, float wide, float o, float y, int seed)
        {
            float at = o + 1.28f; var st = Oval.Stops(s0, s1, at); float own = Mathf.Repeat(seed * 0.618f, 1f);
            // (outward, up) from the front of the pan round to the back's foot behind
            var prof = new[] { new Vector2(0.62f, 1.08f), new Vector2(0.58f, 1.42f), new Vector2(1.86f, 1.3f), new Vector2(2.24f, 2.72f), new Vector2(2.36f, 2.7f), new Vector2(2.02f, 1.1f) };
            for (int f = 0; f < 5; f++)
            {
                Vector2 a = prof[f], b = prof[f + 1], d = (b - a).normalized; int start = v.Count;
                for (int i = 0; i < st.Count; i++)
                {
                    float q = Oval.Q(st[i], at); var outw = Oval.Out(q); var nn = outw * -d.y + Vector3.up * d.x; float u = (st[i] - s0) / wide;
                    v.Add(Oval.On(q, o + a.x, y + a.y)); v.Add(Oval.On(q, o + b.x, y + b.y)); n.Add(nn); n.Add(nn); uv.Add(new Vector4(u, 0, f, own)); uv.Add(new Vector4(u, 1, f, own));
                    if (i > 0) { int k = v.Count - 4; tri.AddRange(new[] { k + 2, k, k + 3, k, k + 1, k + 3 }); }
                }
            }
        }

        /// A row along any line (a stadium's): where the row starts and the way out at each point of it, and how many seats.
        public void Strip(List<(Vector3 p, Vector3 n)> line, int count, int seed)
        {
            float own = Mathf.Repeat(seed * 0.618f, 1f); var prof = new[] { new Vector2(0.62f, 1.08f), new Vector2(0.58f, 1.42f), new Vector2(1.86f, 1.3f), new Vector2(2.24f, 2.72f), new Vector2(2.36f, 2.7f), new Vector2(2.02f, 1.1f) };
            for (int f = 0; f < 5; f++)
            {
                Vector2 a = prof[f], b = prof[f + 1], d = (b - a).normalized; int start = v.Count;
                for (int i = 0; i < line.Count; i++)
                {
                    var (p, o) = line[i]; var nn = o * -d.y + Vector3.up * d.x; float u = i / (float)(line.Count - 1) * count; v.Add(p + o * a.x + Vector3.up * a.y); v.Add(p + o * b.x + Vector3.up * b.y); n.Add(nn); n.Add(nn); uv.Add(new Vector4(u, 0, f, own)); uv.Add(new Vector4(u, 1, f, own));
                    if (i > 0) { int k = v.Count - 4; tri.AddRange(new[] { k + 2, k, k + 3, k, k + 1, k + 3 }); }
                }
            }
        }

        public void Make(string name, Transform root, Material mat)
        {
            var m = new Mesh { indexFormat = UnityEngine.Rendering.IndexFormat.UInt32 }; m.SetVertices(v); m.SetNormals(n); m.SetUVs(0, uv); m.SetTriangles(tri, 0); m.RecalculateBounds();
            MeshKit.Obj(name, root, m, mat, false);
        }
    }
}
