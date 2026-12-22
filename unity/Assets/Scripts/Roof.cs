// Overhead: the roof and its steelwork, catwalks with the lamps on them, speakers, air ducts and the banners. How the roof is shaped comes
// from the building (src/engine/arenas.ts); how its steel runs is our own guess for most of them.
using System.Collections.Generic;
using UnityEngine;

namespace Nhl3D
{
    public class Roof
    {
        const float HL = ArenaBuilder.HL, HW = ArenaBuilder.HW;
        static readonly Color Deck = new Color(0.2f, 0.2f, 0.225f), Steel = new Color(0.42f, 0.43f, 0.46f), Dark = new Color(0.09f, 0.09f, 0.1f), Duct = new Color(0.52f, 0.53f, 0.56f), White = new Color(0.62f, 0.62f, 0.62f);
        readonly Transform root; readonly ArenaData a; readonly float top, sx, sz; readonly Parts p = new Parts(), lamps = new Parts();
        public const float LampGlow = 4.2f; public readonly Material glow; public readonly float hang; // the game's lamps (they go down for a goal), and how high the walks they're on hang

        /// The roof's height over a spot.
        public float At(float x, float z)
        {
            if (a.roof == "saddle") return top + 20 * (x * x / (sx * sx) - z * z / (sz * sz)); // Calgary's: up at the ends, down at the sides
            if (a.roof == "historic" && a.scoreboard != "dual") { float r = Mathf.Clamp01(Mathf.Sqrt(x * x / (sx * sx) + z * z / (sz * sz))); return top - 12f * (1 - r * r); } // the Garden's: hung on cables, it sags in the middle
            if (a.roof == "historic") return top + 26f * (1 - Mathf.Max(Mathf.Abs(x) / sx, Mathf.Abs(z) / sz)); // Seattle's: four slopes to a point
            return top;
        }

        public Roof(Transform root, ArenaData a, float bowlTop, float reach, Color homeC)
        {
            this.root = root; this.a = a; top = bowlTop + 30f; sx = HL + reach + 12f; sz = HW + reach + 12f;
            Cover();
            if (a.roof == "historic" && a.scoreboard != "dual") Cables();
            else if (a.roof == "historic") Buttresses();
            else if (a.roof == "saddle") { for (int i = -5; i <= 5; i++) Net(i / 5.5f); }
            else Trusses();
            hang = top - (a.roof == "truss" ? 22f : 17f); Catwalks(hang); Speakers(hang - 3f);
            if (a.roof != "historic") foreach (float s in new[] { -1f, 1f }) { var path = new List<Vector3>(); for (int i = -6; i <= 6; i++) path.Add(new Vector3(i * 22f, At(i * 22f, s * 84f) - 13f, s * 84f)); p.Tube(path, 2.6f, Duct, 0f, 12); for (int i = -5; i <= 5; i++) p.Box(new Vector3(i * 24f, At(i * 24f, s * 84f) - 13.5f, s * 81.2f), new Vector3(3f, 1.2f, 1f), Dark); }
            p.Make("Roof", root, Mats.Of("NHL/House")); glow = Mats.Own("NHL/House"); glow.SetFloat("_Glow", LampGlow); lamps.Make("Lamps", root, glow);
        }

        void Cover()
        {
            bool curved = a.roof == "saddle" || a.roof == "historic"; int n = curved ? 24 : 1, m = curved ? 20 : 1; var deck = a.roof == "historic" && a.scoreboard != "dual" ? White * 0.75f : Deck;
            for (int i = 0; i < n; i++) for (int j = 0; j < m; j++)
            {
                Vector3 P(int ii, int jj) { float x = Mathf.Lerp(-sx, sx, ii / (float)n), z = Mathf.Lerp(-sz, sz, jj / (float)m); return new Vector3(x, At(x, z), z); }
                p.Quad(P(i, j), P(i + 1, j), P(i, j + 1), P(i + 1, j + 1), deck, 0f);
            }
            if (a.roof == "glass")
            {
                // a strip of daylight-blue glass down each side
                foreach (float s in new[] { -1f, 1f }) for (int i = -9; i <= 9; i++) p.Quad(new Vector3(i * 13f - 5.6f, top - 0.3f, s * 104f), new Vector3(i * 13f + 5.6f, top - 0.3f, s * 104f), new Vector3(i * 13f - 5.6f, top - 0.3f, s * 122f), new Vector3(i * 13f + 5.6f, top - 0.3f, s * 122f), new Color(0.12f, 0.19f, 0.32f), 0.75f);
            }
            if (!curved) for (float x = -sx + 6; x < sx; x += 12f) p.Bar(new Vector3(x, top - 0.7f, -sz), new Vector3(x, top - 0.7f, sz), 0.9f, Steel * 0.7f); // the roof's ribs
        }

        /// A truss: two chords, and zigzag members between them.
        void Truss(Vector3 a0, Vector3 a1, float deep, float bay, float thick, Color c)
        {
            int n = Mathf.Max(2, Mathf.RoundToInt(Vector3.Distance(a0, a1) / bay)); var d = Vector3.down * deep; p.Bar(a0, a1, thick, c, 0f); p.Bar(a0 + d, a1 + d, thick, c, 0f);
            for (int i = 0; i <= n; i++) { var q = Vector3.Lerp(a0, a1, i / (float)n); p.Bar(q, q + d, thick * 0.55f, c, 0f); if (i < n) { var e = Vector3.Lerp(a0, a1, (i + 1) / (float)n); if (i % 2 == 0) p.Bar(q + d, e, thick * 0.55f, c, 0f); else p.Bar(q, e + d, thick * 0.55f, c, 0f); } }
        }
        void Trusses()
        {
            float y = top - 1.5f; bool big = a.roof == "truss";
            if (a.steel == "grid") { for (int i = -3; i <= 3; i++) Truss(new Vector3(i * 46f, y, -sz), new Vector3(i * 46f, y, sz), 9f, 15f, 1f, Steel); for (int i = -2; i <= 2; i++) Truss(new Vector3(-sx, y, i * 52f), new Vector3(sx, y, i * 52f), 9f, 15f, 1f, Steel); }
            else if (a.steel == "along") { for (int i = -2; i <= 2; i++) Truss(new Vector3(-sx, y, i * 40f), new Vector3(sx, y, i * 40f), 12f, 17f, 1.3f, Steel); for (int i = -4; i <= 4; i++) p.Bar(new Vector3(i * 40f, y - 12f, -sz), new Vector3(i * 40f, y - 12f, sz), 0.7f, Steel); }
            else { int n = big ? 3 : 4; float step = big ? 58f : 40f; for (int i = -n; i <= n; i++) Truss(new Vector3(i * step, y, -sz), new Vector3(i * step, y, sz), big ? 16f : 11f, big ? 18f : 14f, big ? 1.8f : 1.2f, big ? White : Steel); foreach (float z in new[] { -62f, 62f }) Truss(new Vector3(-sx, y, z), new Vector3(sx, y, z), 6f, 12f, 0.7f, Steel); }
        }
        /// Madison Square Garden: a ring in the middle, cables out from it, and the panels between them.
        void Cables()
        {
            const int N = 48; Vector3 On(float r, int i) { float g = i * Mathf.PI * 2 / N, x = Mathf.Cos(g) * sx * r, z = Mathf.Sin(g) * sz * r; return new Vector3(x, At(x, z) - 0.8f, z); }
            for (int i = 0; i < N; i++) { for (int k = 1; k < 7; k++) p.Bar(On(k / 7f + 0.03f, i), On((k + 1) / 7f + 0.03f, i), i % 4 == 0 ? 1.8f : 0.8f, i % 4 == 0 ? new Color(0.6f, 0.5f, 0.32f) : White * 0.8f, 0f); foreach (float r in new[] { 0.17f, 0.36f, 0.55f, 0.74f, 0.93f }) p.Bar(On(r, i), On(r, i + 1), r < 0.2f ? 2.4f : 1f, White * 0.7f, 0f); }
        }
        /// Seattle's 1962 roof: great ridges from the corners to the middle, and the slopes' own beams.
        void Buttresses()
        {
            foreach (var (x, z) in new[] { (1f, 1f), (1f, -1f), (-1f, 1f), (-1f, -1f) }) Truss(new Vector3(x * sx, top - 1f, z * sz), new Vector3(0, At(0, 0) - 1f, 0), 10f, 17f, 2f, White);
            foreach (var (x, z) in new[] { (1f, 0f), (-1f, 0f), (0f, 1f), (0f, -1f) }) Truss(new Vector3(x * sx, top - 1f, z * sz), new Vector3(0, At(0, 0) - 1f, 0), 8f, 15f, 1.5f, White);
            for (int k = 1; k < 7; k++) { float r = k / 7f; Vector3 C(float x, float z) => new Vector3(x * sx * r, At(x * sx * r, z * sz * r) - 1f, z * sz * r); foreach (var (a0, b0) in new[] { (C(1, 1), C(-1, 1)), (C(-1, 1), C(-1, -1)), (C(-1, -1), C(1, -1)), (C(1, -1), C(1, 1)) }) p.Bar(a0, b0, 0.9f, White * 0.8f, 0f); }
        }
        /// The Saddledome: cables both ways under the concrete.
        void Net(float t)
        {
            Vector3 X(float s) => new Vector3(s * sx, At(s * sx, t * sz) - 0.7f, t * sz); Vector3 Z(float s) => new Vector3(t * sx, At(t * sx, s * sz) - 0.7f, s * sz);
            for (int i = -8; i < 8; i++) { p.Bar(X(i / 8f), X((i + 1) / 8f), 1.4f, Deck * 1.7f, 0f); p.Bar(Z(i / 8f), Z((i + 1) / 8f), 1.4f, Deck * 1.7f, 0f); }
        }

        /// The walks the crew work from, in a ring over the ice and across it, with the game's lamps along them.
        void Catwalks(float y)
        {
            const float X = 104f, Z = 40f; var mesh = new Color(0.24f, 0.24f, 0.26f);
            void Run(Vector3 s, Vector3 e)
            {
                var f = (e - s).normalized; var side = Vector3.Cross(Vector3.up, f) * 1.6f; p.Quad(s - side, s + side, e - side, e + side, mesh, 0f);
                foreach (var o in new[] { side, -side }) { p.Bar(s + o + Vector3.up * 3.4f, e + o + Vector3.up * 3.4f, 0.16f, Steel); p.Bar(s + o + Vector3.up * 1.8f, e + o + Vector3.up * 1.8f, 0.1f, Steel); p.Bar(s + o, e + o, 0.4f, Steel); }
                int n = Mathf.Max(1, Mathf.RoundToInt(Vector3.Distance(s, e) / 13f)); for (int i = 0; i <= n; i++) { var q = Vector3.Lerp(s, e, i / (float)n); foreach (var o in new[] { side, -side }) p.Bar(q + o, new Vector3(q.x + o.x, i % 2 == 0 ? At(q.x, q.z) - 2f : q.y + 3.4f, q.z + o.z), 0.16f, Steel); }
            }
            Vector3 V(float x, float z) => new Vector3(x, y, z);
            foreach (float s in new[] { -1f, 1f }) { Run(V(-X, s * Z), V(X, s * Z)); Run(V(s * X, -Z), V(s * X, Z)); Run(V(s * 50f, -Z), V(s * 50f, Z)); }
            // the lamps: hard, white and close together, tipped at the ice, some over the goals
            void Lamp(float x, float z, float tipX, float tipZ)
            {
                var r = Quaternion.Euler(tipZ, 0, tipX); var at = new Vector3(x, y - 1.3f, z); p.Box(at, new Vector3(2.1f, 0.55f, 1.6f), Dark, 0f, r); p.Bar(at, at + Vector3.up * 1.3f, 0.14f, Dark);
                Vector3 L(float lx, float lz) => at + r * new Vector3(lx, -0.3f, lz); for (int k = 0; k < 2; k++) { float c = k - 0.5f; lamps.Quad(L(c - 0.38f, -0.6f), L(c + 0.38f, -0.6f), L(c - 0.38f, 0.6f), L(c + 0.38f, 0.6f), new Color(1f, 0.985f, 0.96f), 1f); }
            }
            foreach (float s in new[] { -1f, 1f })
            {
                for (int i = 0; i < 22; i++) { float x = -X + 5f + i * (2 * X - 10f) / 21f; Lamp(x, s * (Z - 2.6f), 0, s * 20f); if (i % 2 == 0) Lamp(x, s * (Z + 2.6f), 0, s * 30f); }
                for (int i = 0; i < 7; i++) { Lamp(s * (X - 2.6f), -30f + i * 10f, -s * 22f, 0); Lamp(s * 52.6f, -30f + i * 10f, -s * 8f, 0); }
            }
        }

        /// Stacks of speakers hung in curves round the scoreboard, aimed at the seats.
        void Speakers(float y)
        {
            for (int i = 0; i < 8; i++)
            {
                float g = (i + 0.5f) * Mathf.PI / 4f; var at = new Vector3(Mathf.Cos(g) * 62f, y, Mathf.Sin(g) * 31f); if (a.scoreboard == "dual") at.x *= 0.5f; var face = Quaternion.LookRotation(new Vector3(at.x, 0, at.z * 1.6f)); var q = at;
                for (int k = 0; k < 9; k++) { var r = face * Quaternion.Euler(k * 4.2f, 0, 0); p.Box(q, new Vector3(3.6f, 1.05f, 2f), Dark, 0f, r); p.Box(q + r * new Vector3(0, 0, 1.02f), new Vector3(3.3f, 0.85f, 0.06f), Dark * 1.9f, 0f, r); q += r * new Vector3(0, -1.12f, 0); }
                foreach (float s in new[] { -1.3f, 1.3f }) p.Bar(at + face * new Vector3(s, 0.5f, 0), at + face * new Vector3(s, 0, 0) + Vector3.up * 16f, 0.13f, Steel);
            }
        }

        /// The home club's banners: its Stanley Cups over one end, its retired numbers over the other, on pipes hung from the roof.
        public static void Banners(Transform root, ArenaData a, Roof roof, float y, Color homeC, Color homeC2)
        {
            if (a.banners == null || a.banners.Length == 0) return;
            var trim = homeC2.grayscale > 0.8f ? Color.white : homeC2; int[] count = new int[2], all = new int[2]; foreach (var b in a.banners) all[b.kind == "cup" ? 0 : 1]++;
            var pipes = new Parts(); const int perRow = 12;
            foreach (var b in a.banners)
            {
                int end = b.kind == "cup" ? 0 : 1, i = count[end]++, row = i / perRow, col = i % perRow, here = Mathf.Min(perRow, all[end] - row * perRow);
                float s = end == 0 ? 1f : -1f, x = s * (HL + 24f + row * 13f), z = (col - (here - 1) / 2f) * 9.6f, yy = y + row * 5f;
                var tex = Plates.Banner(b.top, b.big, b.kind == "cup" ? homeC : Color.Lerp(homeC, Color.black, 0.15f), Color.white, trim);
                var m = Mats.Unlit(tex, new Color(0.8f, 0.8f, 0.8f, 1f)); m.renderQueue = 2460; // (after the crowd, which would be drawn over it: it leaves no depth)
                MeshKit.Prim(PrimitiveType.Quad, "Banner", root, new Vector3(x, yy, z), new Vector3(8.4f, 14.6f, 1), m, Quaternion.Euler(0, s > 0 ? 90 : -90, 0)); // and its back, for the cameras at the other end
                MeshKit.Prim(PrimitiveType.Quad, "BannerBack", root, new Vector3(x + s * 0.06f, yy, z), new Vector3(8.4f, 14.6f, 1), m, Quaternion.Euler(0, s > 0 ? -90 : 90, 0));
                if (col == 0) { float w = here * 9.6f / 2f; pipes.Bar(new Vector3(x, yy + 7.35f, -w), new Vector3(x, yy + 7.35f, w), 0.3f, Steel); foreach (float e in new[] { -0.9f, -0.3f, 0.3f, 0.9f }) pipes.Bar(new Vector3(x, yy + 7.35f, w * e), new Vector3(x, roof.At(x, w * e) - 1f, w * e), 0.1f, Steel); }
            }
            pipes.Make("BannerPipes", root, Mats.Of("NHL/House"));
        }
    }
}
