// The rink itself: the ice, the boards with their made-up sponsors, the glass a pane at a time, the nets, the players' benches
// (far side), the penalty boxes and the scorer's table (near side), and the safety netting at the ends. Units are feet; the
// places come from the rule book.
using System.Collections;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Networking;

namespace Nhl3D
{
    public class Rink
    {
        const float HL = ArenaBuilder.HL, HW = ArenaBuilder.HW;
        public const float BenchHalf = 34f, BoxHalf = 14.6f; // how far the benches and the penalty boxes reach either side of centre
        const float Cap = 3.5f, SideGlass = 5.5f, EndGlass = 8f;

        public Material[] goalLamps = new Material[2]; public Vector3[] goalGlow = new Vector3[2];
        public IceWear wear;
        readonly Transform root; readonly Color homeC, homeC2, awayC; readonly System.Random rng;
        readonly float row0, back, backTop; // the first row's distance outside the boards; the wall behind the benches, and its height
        Material ice;
        static Texture2D scratches, sponsors; public static Texture2D Sponsors => sponsors ? sponsors : sponsors = LoadSponsors();

        static Texture2D LoadSponsors()
        {
            var t = new Texture2D(2, 2, TextureFormat.RGBA32, true) { wrapMode = TextureWrapMode.Clamp, anisoLevel = 8 };
            t.LoadImage(Resources.Load<TextAsset>("Rink/sponsors").bytes, true); return t;
        }

        public Rink(Transform root, ClubData home, ClubData away, float row0, float back, float backTop, float roof, MonoBehaviour host)
        {
            this.root = root; this.row0 = row0; this.back = back; this.backTop = backTop;
            homeC = Mats.Hex(home.primary, new Color(0.2f, 0.2f, 0.3f)); homeC2 = Mats.Hex(home.secondary, Color.white); awayC = Mats.Hex(away.primary, Color.grey);
            int seed = 17; foreach (char ch in home.tri ?? "") seed = seed * 31 + ch; // (every building sells its own boards, the same ones each night)
            rng = new System.Random(seed);
            if (!scratches) scratches = IceWear.Scratches();
            _ = Sponsors;
            Ice(home, host); Boards(); Glass(); Nets(); Benches(); Boxes(); Netting(roof);
        }

        // --- the ice ---------------------------------------------------------------------------

        void Ice(ClubData home, MonoBehaviour host)
        {
            var v = new List<Vector3> { Vector3.zero }; var uv = new List<Vector2> { Vector2.zero }; var tri = new List<int>();
            var stops = Rim.Stops(0, Rim.Length);
            foreach (float s in stops) { Rim.At(s, out var p, out _); v.Add(new Vector3(p.x, 0, p.y)); uv.Add(p); }
            for (int i = 1; i + 1 < v.Count; i++) tri.AddRange(new[] { 0, i, i + 1 });
            ice = Mats.Own("NHL/Ice");
            ice.SetTexture("_Scratch", scratches); ice.SetTexture("_Marks", sponsors); ice.SetFloat("_LogoSize", 0);
            var pick = Shuffled(8); ice.SetVector("_Pick", new Vector4(pick[0], pick[1], pick[2], pick[3]));
            var go = MeshKit.Obj("Ice", root, MeshKit.Build(v, uv, tri), ice, false);
            go.GetComponent<MeshRenderer>().receiveShadows = true;
            wear = go.AddComponent<IceWear>(); wear.Set(ice);
            if (!string.IsNullOrEmpty(home.logo)) host.StartCoroutine(Logo(home.logo));
        }

        IEnumerator Logo(string url)
        {
            using var req = UnityWebRequestTexture.GetTexture(url);
            yield return req.SendWebRequest();
            if (req.result != UnityWebRequest.Result.Success || !ice) yield break;
            var tex = Mats.Mipped(DownloadHandlerTexture.GetContent(req));
            ice.SetTexture("_Logo", tex); ice.SetFloat("_LogoSize", 25f);
        }

        int[] Shuffled(int n) { var a = new int[n]; for (int i = 0; i < n; i++) a[i] = i; for (int i = n - 1; i > 0; i--) { int j = rng.Next(i + 1); (a[i], a[j]) = (a[j], a[i]); } return a; }

        // --- the boards --------------------------------------------------------------------------

        void Boards()
        {
            // the sections: broken at the red and blue lines, about 23 ft each, the ends in five
            const float r = HL - ArenaBuilder.CORNER; float E = Rim.Near(r) - r;
            var cuts = new List<float> { 0.5f, 24.5f, 25.5f, 48.5f, r };
            for (int i = 1; i <= 5; i++) cuts.Add(r + E * i / 5f);
            foreach (float x in new[] { 48.5f, 25.5f, 24.5f, 0.5f, -0.5f, -24.5f, -25.5f, -48.5f, -r }) cuts.Add(Rim.Near(x));
            for (int i = 1; i <= 5; i++) cuts.Add(Rim.Near(-r) + E * i / 5f);
            foreach (float x in new[] { -48.5f, -25.5f, -24.5f, -0.5f }) cuts.Add(Rim.Far(x));
            cuts.Add(Rim.Length + 0.5f);

            Color white = new Color(0.93f, 0.94f, 0.95f), kick = new Color(0.96f, 0.76f, 0.05f), cap = Color.Lerp(homeC, Color.white, 0.06f);
            // white strips and coloured ones by turns, each list in this building's own order (the last two are the club's: its colour shows through)
            int[] pale = { 0, 2, 4, 6, 8, 9, 11, 13 }, deep = { 1, 14, 3, 5, 15, 7, 10, 12 }; int[] po = Shuffled(8), dor = Shuffled(8); int k = 0;
            var v = new List<Vector3>(); var n = new List<Vector3>(); var uv = new List<Vector2>(); var at = new List<Vector2>(); var col = new List<Color>(); var tri = new List<int>();
            void Strip(float s0, float s1, float o0, float y0, float o1, float y1, Color c, int tile = -1)
            {
                var stops = Rim.Stops(s0, s1); int b = v.Count; float dy = y1 - y0, d = o1 - o0, len = Mathf.Sqrt(dy * dy + d * d);
                foreach (float s in stops)
                {
                    Rim.At(s, out var p, out var nn); var nor = new Vector3(nn.x * -dy, d, nn.y * -dy) / len; float t = (s - s0) / (s1 - s0);
                    for (int e = 0; e < 2; e++)
                    {
                        var q = p + nn * (e == 0 ? o0 : o1); v.Add(new Vector3(q.x, e == 0 ? y0 : y1, q.y)); n.Add(nor); col.Add(c.linear); at.Add(new Vector2(s, e == 0 ? y0 : y1));
                        uv.Add(tile < 0 ? new Vector2(-1, 0) : new Vector2((tile % 2 + Mathf.Lerp(0.002f, 0.998f, t)) * 0.5f, 1f - (tile / 2 + (e == 0 ? 0.98f : 0.02f)) / 12f));
                    }
                }
                for (int i = 0; i + 1 < stops.Count; i++) { int q = b + i * 2; tri.AddRange(new[] { q, q + 1, q + 2, q + 1, q + 3, q + 2 }); }
            }
            for (int i = 0; i + 1 < cuts.Count; i++)
            {
                float s0 = cuts[i], s1 = cuts[i + 1]; bool gap = s1 - s0 < 2f;
                int tile = gap ? -1 : k % 2 == 0 ? pale[po[k / 2 % 8]] : deep[dor[k / 2 % 8]]; if (!gap) k++;
                Strip(s0, s1, 0, 0.68f, 0, 3.36f, tile >= 14 ? homeC : white, tile);
            }
            Strip(0, Rim.Length, 0.02f, 0, 0, 0.68f, kick);
            Strip(0, Rim.Length, -0.05f, 3.36f, -0.05f, 3.46f, cap);
            Strip(0, Rim.Length, -0.05f, 3.46f, 0.45f, Cap, cap);
            Strip(0, Rim.Length, 0.45f, Cap, 0.45f, 0, white * 0.8f);
            var m = new Mesh(); m.SetVertices(v); m.SetNormals(n); m.SetUVs(0, uv); m.SetUVs(1, at); m.SetColors(col); m.SetTriangles(tri, 0); m.RecalculateBounds();
            var mat = Mats.Own("NHL/Boards"); mat.SetTexture("_MainTex", sponsors); mat.SetTexture("_Scratch", scratches);
            IceMirror.Show(MeshKit.Obj("Boards", root, m, mat, false));
        }

        // --- the glass ---------------------------------------------------------------------------

        readonly List<Vector3> gv = new List<Vector3>(), gn = new List<Vector3>(); readonly List<Vector2> gu = new List<Vector2>(), gs = new List<Vector2>(), gp = new List<Vector2>(); readonly List<int> gt = new List<int>();
        void Pane(Vector2 a, Vector2 b, float y0, float y1)
        {
            int i = gv.Count; float w = Vector2.Distance(a, b); var d = (b - a) / w; var n = new Vector3(d.y, 0, -d.x); var id = new Vector2((float)rng.NextDouble(), (float)rng.NextDouble());
            foreach (var (p, u, y) in new[] { (a, 0f, y0), (b, w, y0), (a, 0f, y1), (b, w, y1) }) { gv.Add(new Vector3(p.x, y, p.y)); gn.Add(n); gu.Add(new Vector2(u, y - y0)); gs.Add(new Vector2(w, y1 - y0)); gp.Add(id); }
            gt.AddRange(new[] { i, i + 2, i + 1, i + 2, i + 3, i + 1 });
        }

        void Glass()
        {
            // all the way round but for the players' benches: low along the sides, high at the ends
            float s0 = Rim.Far(BenchHalf), s1 = Rim.Far(-BenchHalf); int n = Mathf.RoundToInt((s1 - s0) / 4.05f);
            for (int i = 0; i < n; i++)
            {
                Rim.At(Mathf.Lerp(s0, s1, i / (float)n) + 0.012f, out var a, out var na); Rim.At(Mathf.Lerp(s0, s1, (i + 1) / (float)n) - 0.012f, out var b, out var nb);
                float x = Mathf.Abs((a.x + b.x) / 2);
                Pane(a + na * 0.2f, b + nb * 0.2f, Cap, Cap + (x < 66f ? SideGlass : EndGlass));
            }
            foreach (float s in new[] { 1f, -1f })
            {
                // the ends of the benches, and between the boxes and the scorer's table
                Pane(new Vector2(s * BenchHalf, HW + 0.2f), new Vector2(s * BenchHalf, HW + row0), Cap, Cap + SideGlass);
                foreach (float x in new[] { 4.1f, BoxHalf }) { Pane(new Vector2(s * x, -HW - 0.25f), new Vector2(s * x, -HW - 3.6f), Cap, Cap + 4.2f); Pane(new Vector2(s * x, -HW - 3.65f), new Vector2(s * x, -HW - 7f), Cap, Cap + 4.2f); }
            }
            for (float x = -BenchHalf; x < BenchHalf - 1; x += 4f) Pane(new Vector2(x + 0.01f, HW + back - 0.15f), new Vector2(Mathf.Min(x + 3.99f, BenchHalf), HW + back - 0.15f), backTop, backTop + 2.6f);
            var m = new Mesh(); m.SetVertices(gv); m.SetNormals(gn); m.SetUVs(0, gu); m.SetUVs(1, gs); m.SetUVs(2, gp); m.SetTriangles(gt, 0); m.RecalculateBounds();
            var mat = Mats.Own("NHL/Pane"); mat.SetTexture("_Scratch", scratches);
            MeshKit.Obj("Glass", root, m, mat, false).GetComponent<MeshRenderer>().receiveShadows = false;
        }

        // --- the nets ----------------------------------------------------------------------------

        /// A smooth curve through points (and its mirror image across z = 0, so only half of it is given): n + 1 places along it.
        static Vector3[] Curve(Vector3[] half, int n)
        {
            var p = new List<Vector3>(half); for (int i = half.Length - 2; i >= 0; i--) p.Add(new Vector3(half[i].x, half[i].y, -half[i].z));
            var o = new Vector3[n + 1];
            for (int i = 0; i <= n; i++)
            {
                float t = i / (float)n * (p.Count - 1); int k = Mathf.Min((int)t, p.Count - 2); t -= k;
                Vector3 a = p[Mathf.Max(k - 1, 0)], b = p[k], c = p[k + 1], d = p[Mathf.Min(k + 2, p.Count - 1)];
                o[i] = 0.5f * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
            }
            return o;
        }

        void Nets()
        {
            Color red = new Color(0.80f, 0.04f, 0.06f), white = new Color(0.7f, 0.71f, 0.73f), pad = new Color(0.94f, 0.95f, 0.96f);
            var twine = Mats.Own("NHL/Mesh"); twine.SetColor("_Color", new Color(0.84f, 0.85f, 0.87f, 0.95f)); twine.SetFloat("_Cell", 0.135f); twine.SetFloat("_Duty", 0.13f); twine.SetFloat("_Turn", 1);
            foreach (float s in new[] { 1f, -1f })
            {
                var net = new GameObject(s > 0 ? "NetRight" : "NetLeft").transform;
                net.SetParent(root, false); net.localPosition = new Vector3(HL * 0.89f * s, 0, 0); net.localRotation = Quaternion.Euler(0, s > 0 ? 0 : 180, 0); // (built with x going back from the goal line)
                const int N = 28;
                Vector3 V(float x, float y, float z) => new Vector3(x, y, z);
                var foot = Curve(new[] { V(0, 0.1f, -3.1f), V(0.9f, 0.1f, -3.42f), V(2.0f, 0.1f, -3.62f), V(2.95f, 0.1f, -3.3f), V(3.36f, 0.1f, -2.2f), V(3.45f, 0.1f, 0) }, N);
                var top = Curve(new[] { V(0, 4.08f, -3.1f), V(0.5f, 4.07f, -3.08f), V(1.05f, 4.03f, -2.95f), V(1.5f, 3.98f, -2.55f), V(1.68f, 3.95f, -1.6f), V(1.72f, 3.95f, 0) }, N);
                // the frame: posts and crossbar 2 3/8 in across, the rest thinner and white
                var f = new Parts();
                f.Tube(new[] { V(0, 0, -3.1f), V(0, 3.98f, -3.1f), V(0, 4.06f, -3.07f), V(0, 4.08f, -3.0f), V(0, 4.08f, 3.0f), V(0, 4.06f, 3.07f), V(0, 3.98f, 3.1f), V(0, 0, 3.1f) }, 0.1f, red, 0.72f, 14);
                f.Tube(top, 0.055f, white, 0.6f); f.Tube(foot, 0.07f, white, 0.5f);
                f.Tube(new[] { top[N / 2], Vector3.Lerp(top[N / 2], foot[N / 2], 0.5f) + V(0.12f, 0, 0), foot[N / 2] }, 0.05f, white, 0.6f);
                // the white padding along the bottom, and up the middle of the back
                for (int i = 1; i < N - 1; i++)
                {
                    Vector3 a = foot[i], b = foot[i + 1], ia = V(a.x - 0.16f, 0, a.z * 0.94f), ib = V(b.x - 0.16f, 0, b.z * 0.94f); float h = 0.62f;
                    Vector3 ta = Vector3.Lerp(a, top[i], h / 4f), tb = Vector3.Lerp(b, top[i + 1], h / 4f); ta.y = tb.y = h; a.y = b.y = 0.02f;
                    f.Quad(b, a, tb, ta, pad, 0.35f); f.Quad(a, b, ta, tb, pad, 0.35f);
                    f.Quad(ia, ib, ta, tb, pad, 0.35f); // (its inner slope, so pucks come back out along the ice)
                }
                f.Box(V(0.07f, 3.72f, 0), V(0.04f, 0.5f, 0.9f), pad, 0.3f);
                IceMirror.Show(f.Make("Frame", net));
                // the netting: down from the top curve to the bottom one all the way round, and across the top
                var v = new List<Vector3>(); var uv = new List<Vector2>(); var tri = new List<int>(); float along = 0;
                const int R = 10;
                for (int i = 0; i <= N; i++)
                {
                    if (i > 0) along += (Vector3.Distance(foot[i], foot[i - 1]) + Vector3.Distance(top[i], top[i - 1])) / 2f;
                    for (int j = 0; j <= R; j++)
                    {
                        float t = j / (float)R; var p = Vector3.Lerp(top[i], foot[i], t);
                        var inward = V(1.2f, p.y, 0) - p; inward.y = 0; p += inward.normalized * (Mathf.Sin(t * Mathf.PI) * 0.16f * Mathf.Min(1f, Mathf.Min(i, N - i) / 4f)); // it hangs in a little
                        v.Add(p); uv.Add(new Vector2(along, t * 4.2f));
                        if (i > 0 && j > 0) { int q = v.Count - 1; tri.AddRange(new[] { q, q - 1, q - R - 1, q - 1, q - R - 2, q - R - 1 }); }
                    }
                }
                int o = v.Count;
                for (int i = 0; i <= N; i++) for (int j = 0; j <= 4; j++)
                {
                    var bar = V(0, 4.08f, Mathf.Clamp(top[i].z * 1.15f, -3f, 3f)); var p = Vector3.Lerp(bar, top[i], j / 4f); p.y -= Mathf.Sin(j / 4f * Mathf.PI) * 0.06f;
                    v.Add(p); uv.Add(new Vector2(p.z, p.x));
                    if (i > 0 && j > 0) { int q = o + i * 5 + j; tri.AddRange(new[] { q, q - 1, q - 5, q - 1, q - 6, q - 5 }); }
                }
                MeshKit.Obj("Mesh", net, MeshKit.Build(v, uv, tri), twine, false).GetComponent<MeshRenderer>().receiveShadows = false;
                // the goal light, on top of the glass behind the net: a red dome on a black housing
                int lamp = s > 0 ? 1 : 0; var lampAt = new Vector3(HL * s + 0.5f * s, Cap + EndGlass, 0);
                MeshKit.Prim(PrimitiveType.Cube, "LampBase", root, lampAt + V(0, 0.35f, 0), V(1.3f, 0.7f, 1.3f), Mats.Lit(new Color(0.06f, 0.06f, 0.07f), 0.5f));
                goalLamps[lamp] = Mats.Glow(new Color(0.35f, 0.04f, 0.04f), new Color(0.12f, 0.01f, 0.01f));
                IceMirror.Show(MeshKit.Prim(PrimitiveType.Sphere, "GoalLight", root, lampAt + V(0, 1.05f, 0), V(1.1f, 1.1f, 1.1f), goalLamps[lamp]));
                goalGlow[lamp] = lampAt + V(-4f * s, 2f, 0);
            }
        }

        // --- the benches, the boxes, the scorer's table --------------------------------------------

        static readonly Color Rubber = new Color(0.09f, 0.09f, 0.1f), Steel = new Color(0.62f, 0.64f, 0.67f), Dark = new Color(0.13f, 0.13f, 0.15f), Panel = new Color(0.86f, 0.87f, 0.89f);
        float U(float a, float b) => Mathf.Lerp(a, b, (float)rng.NextDouble());

        /// A gate in the boards: its two seams, the gap at the top and its latch. (side: 1 the far boards, -1 the near)
        void Gate(Parts p, float x, float side, float wide = 2.7f)
        {
            foreach (float e in new[] { -1f, 1f }) p.Box(new Vector3(x + e * wide / 2, 1.75f, side * (HW - 0.012f)), new Vector3(0.05f, 3.4f, 0.03f), Dark, 0.2f);
            p.Box(new Vector3(x + wide / 2 - 0.05f, 3.52f, side * (HW + 0.2f)), new Vector3(0.09f, 0.08f, 0.56f), Dark, 0.2f);
            p.Box(new Vector3(x - wide / 2 + 0.05f, 3.52f, side * (HW + 0.2f)), new Vector3(0.09f, 0.08f, 0.56f), Dark, 0.2f);
            p.Box(new Vector3(x + wide / 2 - 0.35f, 3.58f, side * (HW + 0.3f)), new Vector3(0.5f, 0.1f, 0.12f), Steel, 0.75f);
        }

        void Bottles(Parts p, float x, float y, float z, int n)
        {
            for (int i = 0; i < n; i++)
            {
                bool green = rng.NextDouble() < 0.3; Color body = green ? new Color(0.25f, 0.62f, 0.2f) : new Color(0.9f, 0.92f, 0.93f), lid = green ? new Color(0.95f, 0.45f, 0.08f) : homeC;
                var at = new Vector3(x + i * 0.3f + U(-0.03f, 0.03f), y, z + U(-0.06f, 0.06f));
                p.Turned(at, body, 0.45f, 9, (0, 0.105f), (0.24f, 0.11f), (0.3f, 0.098f), (0.36f, 0.11f), (0.55f, 0.105f)).Turned(at, lid, 0.4f, 9, (0.55f, 0.11f), (0.63f, 0.10f), (0.66f, 0.035f), (0.76f, 0.03f), (0.78f, 0));
            }
        }

        /// The walls round a cut in the stands: the ends, the back, and the floor.
        void Pit(Parts p, float half, float side, float floor, Color colour)
        {
            float mid = (0.45f + back) / 2;
            p.Box(new Vector3(0, floor / 2, side * (HW + mid)), new Vector3(half * 2, floor, back - 0.45f), Rubber, 0.15f);
            p.Box(new Vector3(0, backTop / 2, side * (HW + back + 0.05f)), new Vector3(half * 2, backTop, 0.3f), Color.Lerp(colour, Dark, 0.3f), 0.25f);
            p.Box(new Vector3(0, backTop - 0.12f, side * (HW + back - 0.12f)), new Vector3(half * 2, 0.24f, 0.12f), Panel, 0.4f);
            foreach (float e in new[] { -1f, 1f }) p.Box(new Vector3(e * (half + 0.1f), backTop / 2, side * (HW + mid + 0.2f)), new Vector3(0.25f, backTop, back - 0.6f), Panel, 0.35f);
        }

        void Benches()
        {
            var p = new Parts(); const float Floor = 0.8f; // (the players on the bench stand at this height: Bridge)
            Pit(p, BenchHalf, 1, Floor, homeC);
            // the space between the benches
            foreach (float e in new[] { -1f, 1f }) p.Box(new Vector3(e * 3.1f, 1.9f, HW + 3.4f), new Vector3(0.2f, 3.8f, 6f), Panel, 0.35f);
            foreach (float e in new[] { -1f, 1f })
            {
                Color club = e < 0 ? homeC : awayC; float x0 = 3.4f, x1 = BenchHalf - 0.4f, mid = e * (x0 + x1) / 2, w = x1 - x0;
                // the bench and its back, and the coaches' step behind it
                p.Box(new Vector3(mid, Floor + 1.45f, HW + 5.9f), new Vector3(w - 1f, 0.16f, 1.15f), new Color(0.78f, 0.79f, 0.8f), 0.45f);
                for (float x = x0 + 1; x < x1; x += 4.5f) p.Box(new Vector3(e * x, Floor + 0.7f, HW + 5.9f), new Vector3(0.14f, 1.4f, 0.9f), Dark, 0.3f);
                p.Box(new Vector3(mid, Floor + 2.3f, HW + 6.62f), new Vector3(w - 1f, 0.9f, 0.14f), club, 0.35f);
                p.Box(new Vector3(mid, Floor + 0.3f, HW + (6.8f + back) / 2), new Vector3(w, 0.6f, back - 6.8f), Dark, 0.15f);
                // the ledge inside the boards: bottles, towels, tape
                p.Box(new Vector3(mid, 3.2f, HW + 0.72f), new Vector3(w, 0.08f, 0.55f), Panel, 0.4f);
                for (float x = x0 + 3.5f; x < x1 - 3; x += U(3.2f, 5.2f)) Bottles(p, e * x - 0.5f, 3.24f, HW + 0.72f, 2 + rng.Next(4));
                for (int i = 0; i < 4; i++)
                {
                    float x = e * U(x0 + 2, x1 - 2); // a towel over the boards' inside edge
                    p.Box(new Vector3(x, 3.26f, HW + 0.74f), new Vector3(0.95f, 0.05f, 0.6f), new Color(0.93f, 0.93f, 0.94f), 0.05f).Box(new Vector3(x, 2.85f, HW + 1.03f), new Vector3(0.95f, 0.8f, 0.05f), new Color(0.9f, 0.9f, 0.91f), 0.05f);
                }
                for (int i = 0; i < 5; i++) p.Turned(new Vector3(e * U(x0 + 1, x1 - 1), 3.24f, HW + 0.7f + U(-0.12f, 0.12f)), rng.Next(2) == 0 ? new Color(0.92f, 0.92f, 0.9f) : Dark, 0.2f, 10, (0, 0.13f), (0.1f, 0.13f), (0.1f, 0));
                // the stick rack against the end wall: spares standing blade up
                float rx = e * (x1 - 0.35f);
                foreach (float y in new[] { 1.2f, 3.6f }) p.Box(new Vector3(rx, Floor + y, HW + 4.4f), new Vector3(0.12f, 0.12f, 4.6f), Steel, 0.6f);
                for (int i = 0; i < 11; i++)
                {
                    float z = HW + 2.4f + i * 0.4f; Color shaft = rng.Next(3) == 0 ? new Color(0.75f, 0.12f, 0.1f) : rng.Next(3) == 0 ? new Color(0.85f, 0.86f, 0.88f) : Dark;
                    var lean = Quaternion.Euler(U(-3, 3), 0, e * 4); var at = new Vector3(rx - e * 0.2f, Floor + 2.55f, z);
                    p.Box(at, new Vector3(0.095f, 5f, 0.065f), shaft, 0.5f, lean).Box(at + lean * new Vector3(0, -2.2f, 0), new Vector3(0.11f, 0.55f, 0.08f), new Color(0.92f, 0.92f, 0.92f), 0.1f, lean);
                    p.Box(at + lean * new Vector3(-e * 0.42f, 2.62f, 0), new Vector3(0.95f, 0.25f, 0.05f), rng.Next(2) == 0 ? Dark : new Color(0.9f, 0.9f, 0.9f), 0.15f, lean * Quaternion.Euler(0, 0, e * 38));
                }
                // the padded post where the glass starts again, and two gates
                p.Turned(new Vector3(e * BenchHalf, Cap, HW + 0.2f), Dark, 0.3f, 14, (0, 0.24f), (SideGlass, 0.24f), (SideGlass + 0.12f, 0.12f), (SideGlass + 0.14f, 0));
                Gate(p, e * 6.4f, 1); Gate(p, e * 28.5f, 1);
            }
            p.Make("Benches", root);
        }

        /// Where the people who work the game are: the coaches behind each bench (job 1), and those at the scorer's table and the box doors (job 2, 1).
        public List<(Vector3 pos, Vector3 face, int job, bool home)> Staff()
        {
            var all = new List<(Vector3, Vector3, int, bool)>(); float z = HW + (6.8f + back) / 2;
            foreach (float e in new[] { -1f, 1f }) foreach (float x in new[] { 9.5f, 16.5f, 24f }) all.Add((new Vector3(e * x + (x > 16 ? e : 0), 1.4f, z), Vector3.back, 1, e < 0));
            for (int i = -1; i <= 1; i++) all.Add((new Vector3(i * 2.5f, 0.05f, -HW - 4.1f), Vector3.forward, 2, true));
            foreach (float e in new[] { -1f, 1f }) all.Add((new Vector3(e * 4.9f, 0.05f, -HW - 4.6f), Vector3.forward, 1, true));
            return all;
        }

        void Boxes()
        {
            var p = new Parts(); const float Floor = 0.05f; // (a man sent off stands on this one at the ice's own height)
            Pit(p, BoxHalf, -1, Floor, Color.Lerp(homeC, Dark, 0.3f));
            foreach (float e in new[] { -1f, 1f })
            {
                Color club = e < 0 ? homeC : awayC; float mid = e * (4.1f + BoxHalf) / 2, w = BoxHalf - 4.1f;
                foreach (float x in new[] { 4.1f, BoxHalf }) p.Box(new Vector3(e * x, Cap / 2, -HW - 3.8f), new Vector3(0.18f, Cap, 6.6f), Panel, 0.35f);
                p.Box(new Vector3(mid, 1.5f, -HW - 6.2f), new Vector3(w - 1f, 0.16f, 1.15f), new Color(0.78f, 0.79f, 0.8f), 0.45f).Box(new Vector3(mid, 2.5f, -HW - 6.9f), new Vector3(w - 1f, 1f, 0.14f), club, 0.35f);
                foreach (float x in new[] { -1f, 1f }) p.Box(new Vector3(mid + x * (w / 2 - 1.2f), 0.75f, -HW - 6.2f), new Vector3(0.14f, 1.4f, 0.9f), Dark, 0.3f);
                p.Box(new Vector3(mid, 3.2f, -HW - 0.72f), new Vector3(w - 0.3f, 0.08f, 0.55f), Panel, 0.4f); Bottles(p, mid - 0.6f, 3.24f, -HW - 0.72f, 4);
                Gate(p, e * 6.2f, -1);
            }
            // the scorer's table: a long desk behind the glass, screens, a phone, microphones, chairs
            p.Box(new Vector3(0, 2.75f, -HW - 1.7f), new Vector3(7.8f, 0.12f, 2.2f), new Color(0.2f, 0.16f, 0.13f), 0.45f).Box(new Vector3(0, 1.4f, -HW - 0.75f), new Vector3(7.8f, 2.7f, 0.1f), Panel, 0.3f);
            for (int i = -1; i <= 1; i++)
            {
                float x = i * 2.5f; var tilt = Quaternion.Euler(8, i * 6, 0);
                p.Box(new Vector3(x, 3.35f, -HW - 1.25f), new Vector3(1.35f, 0.82f, 0.09f), Dark, 0.55f, tilt).Box(new Vector3(x, 3.35f, -HW - 1.31f), new Vector3(1.22f, 0.7f, 0.02f), new Color(0.35f, 0.55f, 0.8f), 0.7f, tilt);
                p.Box(new Vector3(x, 2.86f, -HW - 1.25f), new Vector3(0.5f, 0.1f, 0.35f), Dark, 0.4f).Box(new Vector3(x, 2.84f, -HW - 2.0f), new Vector3(1.1f, 0.05f, 0.42f), Dark, 0.3f);
                p.Tube(new[] { new Vector3(x + 0.95f, 2.8f, -HW - 1.5f), new Vector3(x + 0.95f, 3.1f, -HW - 1.55f), new Vector3(x + 0.92f, 3.3f, -HW - 1.8f) }, 0.022f, Dark, 0.4f, 6);
                p.Box(new Vector3(x, 1.65f, -HW - 4f), new Vector3(1.4f, 0.16f, 1.35f), Dark, 0.3f).Box(new Vector3(x, 2.6f, -HW - 4.7f), new Vector3(1.35f, 1.5f, 0.14f), Dark, 0.3f).Box(new Vector3(x, 0.8f, -HW - 4f), new Vector3(0.16f, 1.6f, 0.16f), Steel, 0.6f);
            }
            // the ice resurfacer's doors, in the corner at the visitors' end
            foreach (float s in new[] { 0f, 5.2f, 10.4f }) { Rim.At(Rim.Near(-HL + ArenaBuilder.CORNER) + 45f + s, out var q, out var n); p.Box(new Vector3(q.x - n.x * 0.012f, 1.75f, q.y - n.y * 0.012f), new Vector3(0.03f, 3.4f, 0.05f), Dark, 0.2f, Quaternion.LookRotation(Vector3.Cross(Vector3.up, new Vector3(n.x, 0, n.y)))); }
            p.Make("Boxes", root);
        }

        /// The safety netting over the glass at each end, hung from the roof: fine dark mesh that only just veils the seats behind.
        void Netting(float roof)
        {
            var v = new List<Vector3>(); var uv = new List<Vector2>(); var tri = new List<int>();
            foreach (var (a, b) in new[] { (Rim.Far(66f), Rim.Near(66f)), (Rim.Near(-66f), Rim.Far(-66f)) })
            {
                var stops = Rim.Stops(a, b, 4f);
                for (int i = 0; i < stops.Count; i++)
                {
                    Rim.At(stops[i], out var p, out var n); var q = p + n * 0.3f; float y0 = Cap + EndGlass;
                    v.Add(new Vector3(q.x, y0, q.y)); uv.Add(new Vector2(stops[i], 0)); v.Add(new Vector3(q.x, roof, q.y)); uv.Add(new Vector2(stops[i], roof - y0));
                    if (i > 0) { int k = v.Count - 4; tri.AddRange(new[] { k, k + 1, k + 2, k + 2, k + 1, k + 3 }); }
                }
            }
            var mat = Mats.Own("NHL/Mesh"); mat.SetColor("_Color", new Color(0.03f, 0.03f, 0.035f, 0.55f)); mat.SetFloat("_Cell", 0.16f); mat.SetFloat("_Duty", 0.035f);
            MeshKit.Obj("Netting", root, MeshKit.Build(v, uv, tri), mat, false).GetComponent<MeshRenderer>().receiveShadows = false;
        }
    }
}
