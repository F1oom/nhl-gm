// What sets one building apart from the next: Columbus's cannon, the shark's head in San Jose, the castle in Las Vegas, and so on. Which
// club has what is in src/engine/arenas.ts, with where we know it from. The things that stand among the seats get a platform of their own,
// and Bowl.cs leaves those seats out.
using System.Collections.Generic;
using UnityEngine;

namespace Nhl3D
{
    /// A stretch of a tier's top rows given over to something else: which tier, where round the bowl (Oval's q), and its size.
    public struct Zone { public string name, tier; public float q, half; public int rows; }

    public static class Landmarks
    {
        static readonly Color Dark = new Color(0.1f, 0.1f, 0.11f), Steel = new Color(0.5f, 0.51f, 0.54f), Wood = new Color(0.36f, 0.2f, 0.11f), Stone = new Color(0.55f, 0.54f, 0.52f), Warm = new Color(1f, 0.84f, 0.6f), Gold = new Color(0.72f, 0.56f, 0.24f), White = new Color(0.85f, 0.85f, 0.84f), Black = new Color(0.05f, 0.05f, 0.055f);
        static bool Has(ArenaData a, string what) => System.Array.IndexOf(a.extras, what) >= 0;

        /// Where each one is, and the way it faces (for the audit's pictures).
        public static readonly List<(string what, Vector3 at, Vector3 face, float size)> Where = new List<(string, Vector3, Vector3, float)>();

        public static Zone[] Zones(ArenaData a)
        {
            var l = new List<Zone>(); void Add(string name, string tier, float q, float half, int rows) { if (Has(a, name)) l.Add(new Zone { name = name, tier = tier, q = q, half = half, rows = rows }); }
            Add("cannon", "lower", 0.5f, 9f, 4); Add("stage", "lower", 3.5f, 13f, 5); Add("castle", "club", 7.5f, 24f, 6); Add("organ", "upper", 3.5f, 13f, 5); Add("lighthouse", "upper", 2.5f, 8f, 5); Add("bar", "upper", 7.5f, 24f, 5);
            return l.ToArray();
        }

        /// What a building does for a home goal (GoalMoment.cs): the cannon's mouth and which way it points, the shark's head, how far it comes
        /// down and where its mouth is, and the coils.
        public class Shows { public Vector3 gun, gunWay, mouth, mouthWay; public Transform shark; public float drop; public readonly List<Vector3> coils = new List<Vector3>(); }

        /// Everything else about the building's own: after the bowl and before the crowd comes in.
        public static Shows Build(Transform root, ArenaData a, Bowl bowl, Roof roof, Screens screens, Color homeC, Color homeC2)
        {
            Where.Clear(); var p = new Parts(); var shows = new Shows(); var led = new List<(Vector3 l, Vector3 r, float h)>();
            foreach (var z in Zones(a))
            {
                // the platform's middle, and the ways along it and out from it
                if (!bowl.Platform(z, out var at, out float deep)) continue; var outw = Oval.Out(z.q); var right = Vector3.Cross(Vector3.up, -outw);
                var m = new Frame { at = at, r = right, f = -outw }; // (x to the right as you look out over the ice, z toward the ice)
                Where.Add((z.name, at + Vector3.up * (z.name == "castle" || z.name == "lighthouse" ? 8f : 3f), -outw, z.half));
                if (z.name == "cannon") { Cannon(p, m); shows.gunWay = (m.P(0, 4.1f, 5f) - m.P(0, 3.5f, -1.6f)).normalized; shows.gun = m.P(0, 4.1f, 5f) + shows.gunWay * 0.4f; } else if (z.name == "stage") Stage(p, m, z.half, bowl); else if (z.name == "castle") Castle(p, m, z.half, deep, homeC); else if (z.name == "organ") Organ(p, m); else if (z.name == "lighthouse") Lighthouse(p, m, homeC); else if (z.name == "bar") Bar(p, m, z.half, deep, bowl);
            }
            if (Has(a, "shark")) Where.Add(("shark", new Vector3(110f, roof.At(118f, 0) - 44f, 0), new Vector3(-0.8f, 0, -0.6f), 10f)); if (Has(a, "coils")) Where.Add(("coils", new Vector3(62f, roof.At(62f, 0) - 20f, 0), new Vector3(-0.6f, 0, -0.8f), 14f));
            if (Has(a, "gondolas")) Where.Add(("gondolas", new Vector3(0, bowl.deckY + 30f, ArenaBuilder.HW + bowl.deckFront - 13f), new Vector3(0.5f, 0, -0.85f), 60f)); if (Has(a, "bridges")) Where.Add(("bridge", new Vector3(ArenaBuilder.HL + bowl.deckFront - 6f, bowl.deckY + 19f, 0), new Vector3(-0.85f, 0, -0.5f), 60f)); if (Has(a, "press-gondola")) Where.Add(("gondola", new Vector3(0, a.camHeight, -ArenaBuilder.HW - a.camBack), new Vector3(0.4f, 0, 0.9f), 50f)); if (Has(a, "loge")) Where.Add(("loge", Oval.On(1.3f, bowl.lowerReach, bowl.lowerTop + 2f), new Vector3(0, 0, -1f), 12f));
            
            if (Has(a, "coils")) foreach (float s in new[] { -1f, 1f }) { Coil(p, new Vector3(s * 62f, 0, 0), roof); shows.coils.Add(new Vector3(s * 62f, roof.At(s * 62f, 0) - 26.4f, 0)); }
            if (Has(a, "press-gondola")) PressGondola(p, a, bowl, roof);
            if (Has(a, "gondolas")) foreach (float s in new[] { -1f, 1f }) Gondola(p, s, bowl, roof, led, root);
            if (Has(a, "bridges")) foreach (float s in new[] { -1f, 1f }) Bridge(p, s, bowl, roof, led);
            var lit = Mats.Own("NHL/House"); lit.SetFloat("_Spot", 0.42f); p.Make("Landmarks", root, lit);
            if (Has(a, "shark"))
            {
                // (a thing of its own: it comes down)
                var head = new Parts(); var at = new Vector3(118f, roof.At(118f, 0) - 42f, 0); Shark(head, at, roof); shows.shark = head.Make("Shark", root, lit).transform; shows.drop = 15f;
                shows.mouthWay = new Vector3(-at.x, -26f, 0).normalized; shows.mouth = at + shows.mouthWay * 9f + Vector3.down * 2.5f;
            }
            if (led.Count > 0)
            {
                var v = new List<Vector3>(); var uv = new List<Vector2>(); var tri = new List<int>();
                foreach (var (l, r, h) in led) { int k = v.Count; float reps = Vector3.Distance(l, r) / (h * Screens.RibbonShape); v.Add(l); v.Add(r); v.Add(l + Vector3.up * h); v.Add(r + Vector3.up * h); uv.Add(Vector2.zero); uv.Add(new Vector2(reps, 0)); uv.Add(Vector2.up); uv.Add(new Vector2(reps, 1)); tri.AddRange(new[] { k, k + 2, k + 1, k + 2, k + 3, k + 1 }); }
                MeshKit.Obj("Boards", root, MeshKit.Build(v, uv, tri), screens.ribbon, false);
            }
            return shows;
        }

        struct Frame
        {
            public Vector3 at, r, f; public Vector3 P(float x, float y, float z) => at + r * x + Vector3.up * y + f * z; public Quaternion Turn => Quaternion.LookRotation(f, Vector3.up);
            public void Box(Parts p, float x, float y, float z, float w, float h, float d, Color c, float glow = 0f, float yaw = 0f, float pitch = 0f) => p.Box(P(x, y, z), new Vector3(w, h, d), c, glow, Turn * Quaternion.Euler(pitch, yaw, 0));
        }
        static void Pipe(Parts p, Vector3 a, Vector3 b, float r, Color c, int sides = 12) => p.Tube(new[] { a, b }, r, c, 0f, sides);
        static void Round(Parts p, Vector3 at, Vector3 axis, float r, float wide, Color c) { Pipe(p, at - axis * wide / 2, at + axis * wide / 2, r, c, 18); foreach (float s in new[] { -1f, 1f }) Disc(p, at + axis * (wide / 2 * s), axis, r, c); }
        static void Disc(Parts p, Vector3 at, Vector3 axis, float r, Color c, float glow = 0f)
        {
            var u = Vector3.Cross(axis, Mathf.Abs(axis.y) > 0.9f ? Vector3.right : Vector3.up).normalized; var w = Vector3.Cross(axis, u); const int N = 16;
            for (int i = 0; i < N; i += 2) { Vector3 E(int k) => at + (u * Mathf.Cos(k * Mathf.PI * 2 / N) + w * Mathf.Sin(k * Mathf.PI * 2 / N)) * r; p.Quad(at, E(i), E(i + 2), E(i + 1), c, glow); }
        }

        /// A bronze field gun of the 1850s on its carriage, pointing out over the ice.
        static void Cannon(Parts p, Frame m)
        {
            var bronze = new Color(0.5f, 0.36f, 0.16f); Vector3 breech = m.P(0, 3.5f, -1.6f), muzzle = m.P(0, 4.1f, 5f), d = (muzzle - breech).normalized;
            p.Tube(new[] { breech - d * 0.5f, breech - d * 0.3f, breech, breech + d * 0.05f, breech + d * 2.4f, breech + d * 2.5f, muzzle - d * 0.7f, muzzle - d * 0.15f, muzzle }, 0.42f, bronze, 0f, 16); Disc(p, muzzle + d * 0.01f, d, 0.4f, bronze); Disc(p, muzzle + d * 0.03f, d, 0.24f, Black); Disc(p, breech - d * 0.5f, -d, 0.42f, bronze); Pipe(p, breech - d * 0.85f, breech - d * 0.5f, 0.17f, bronze);
            foreach (float s in new[] { -1f, 1f })
            {
                // a wheel: rim, hub and spokes
                var hub = m.P(s * 2.5f, 2.4f, 0.6f); const int N = 14; for (int i = 0; i < N; i++) { Vector3 W(float k, float r) => hub + (m.f * Mathf.Cos(k * Mathf.PI * 2 / N) + Vector3.up * Mathf.Sin(k * Mathf.PI * 2 / N)) * r; p.Bar(W(i, 2.25f), W(i + 1, 2.25f), 0.36f, Wood, 0f); p.Bar(W(i, 2.42f), W(i + 1, 2.42f), 0.24f, Black, 0f); p.Bar(W(i, 0.2f), W(i, 2.2f), 0.17f, Wood * 1.2f, 0f); }
                Round(p, hub, m.r, 0.42f, 0.7f, Wood); m.Box(p, s * 0.75f, 2.7f, 0.2f, 0.36f, 1f, 4f, Wood, 0f, 0f, 4f);
            }
            Pipe(p, m.P(-2.5f, 2.4f, 0.6f), m.P(2.5f, 2.4f, 0.6f), 0.17f, Black); p.Bar(m.P(0, 2.5f, -0.5f), m.P(0, 0.3f, -6.2f), 0.75f, Wood, 0f);
            foreach (float s in new[] { -5.8f, 5.8f }) { p.Turned(m.P(s, 0, -1f), Wood, 0f, 12, (0, 1f), (1.2f, 1.25f), (2.6f, 1f), (2.6f, 0f)); p.Turned(m.P(s, 0, 2.2f), Black, 0f, 10, (0, 0.6f), (0.6f, 0.7f), (1.1f, 0.35f), (1.2f, 0f)); }
        }

        /// Nashville's band stage.
        static void Stage(Parts p, Frame m, float half, Bowl bowl)
        {
            foreach (float s in new[] { -1f, 1f }) { p.Bar(m.P(s * (half - 1f), 0, 2f), m.P(s * (half - 1f), 7.2f, 2f), 0.8f, Steel, 0f); m.Box(p, s * (half - 3.4f), 2.6f, 0.5f, 2.8f, 5.2f, 2.2f, Black); m.Box(p, s * (half - 3.4f), 2.6f, 1.63f, 2.4f, 4.7f, 0.05f, Dark * 2f); }
            p.Bar(m.P(-half + 1f, 7f, 2f), m.P(half - 1f, 7f, 2f), 0.8f, Steel, 0f); for (int i = 0; i < 8; i++) { float x = -half + 3f + i * (2 * half - 6f) / 7f; m.Box(p, x, 6.3f, 2f, 0.8f, 0.8f, 0.8f, Black); Disc(p, m.P(x, 5.88f, 2f), Vector3.down, 0.32f, i % 2 == 0 ? new Color(1f, 0.7f, 0.2f) : new Color(0.5f, 0.6f, 1f), 1f); }
            // drums, amplifiers and the band
            var drum = new Color(0.55f, 0.1f, 0.1f); Round(p, m.P(0, 1.6f, -1.4f), m.f, 1.05f, 1.4f, drum); Disc(p, m.P(0, 1.6f, -0.68f), m.f, 0.95f, White); foreach (var (x, y, z) in new[] { (-1.7f, 1.9f, -2f), (1.7f, 1.7f, -2f), (-0.6f, 2.9f, -1.8f), (0.6f, 2.9f, -1.8f) }) { p.Turned(m.P(x, y - 0.5f, z), drum, 0f, 12, (0, 0.55f), (0.7f, 0.55f), (0.7f, 0)); } foreach (float x in new[] { -2.3f, 2.3f }) { Disc(p, m.P(x, 4f, -1.6f), (Vector3.up * 3 + m.f).normalized, 0.8f, Gold); p.Bar(m.P(x, 0, -1.6f), m.P(x, 4f, -1.6f), 0.08f, Steel); }
            foreach (float x in new[] { -5.4f, 5.4f }) m.Box(p, x, 1.6f, -2.4f, 2.6f, 3.2f, 1.2f, Dark * 1.4f);
            foreach (var (x, z) in new[] { (0f, -3.4f), (-4f, 1.2f), (0.6f, 1.8f), (4.3f, 1f) }) { bowl.ushers.Add((m.P(x, 0, z), m.f, 1, true)); if (z > 0) p.Bar(m.P(x + 0.2f, 0, z + 1.1f), m.P(x + 0.2f, 4.9f, z + 1.1f), 0.08f, Steel); }
        }

        /// Las Vegas's castle: a gatehouse between two towers, with the club's pennants.
        static void Castle(Parts p, Frame m, float half, float deep, Color homeC)
        {
            void Teeth(float x0, float x1, float y, float z) { int n = Mathf.RoundToInt((x1 - x0) / 2.4f); for (int i = 0; i < n; i++) m.Box(p, Mathf.Lerp(x0, x1, (i + 0.5f) / n), y + 0.7f, z, 1.3f, 1.4f, 1f, Stone * 1.05f); }
            void Block(float x, float w, float h, float z, float d, float shade)
            {
                m.Box(p, x, h / 2, z, w, h, d, Stone * shade); // and its courses of stone
                for (float y = 1.2f; y < h; y += 1.5f) p.Bar(m.P(x - w / 2, y, z + d / 2 + 0.02f), m.P(x + w / 2, y, z + d / 2 + 0.02f), 0.09f, Stone * 0.55f, 0f);
            }
            float zf = deep / 2 - 5f; Block(0, half * 1.5f, 10f, zf - 1f, 2f, 0.9f); Teeth(-half * 0.75f, half * 0.75f, 10f, zf - 0.4f);
            foreach (float s in new[] { -1f, 1f }) { float x = s * half * 0.72f; Block(x, 8f, 15f, zf - 0.5f, 7f, 1f); foreach (float e in new[] { -1f, 1f }) Teeth(x - 4.3f, x + 4.3f, 15f, zf - 0.5f + e * 3.2f); m.Box(p, x, 9.5f, zf + 3.05f, 0.9f, 3.2f, 0.1f, Warm * 0.7f, 1f); p.Quad(m.P(x - 1.5f, 1.2f, zf + 3.1f), m.P(x + 1.5f, 1.2f, zf + 3.1f), m.P(x - 1.5f, 7f, zf + 3.1f), m.P(x + 1.5f, 7f, zf + 3.1f), homeC, 0f); }
            // the gate: an arch with a lit way in, and its portcullis
            for (int i = 0; i < 10; i++) { float a0 = i * Mathf.PI / 10, a1 = (i + 1) * Mathf.PI / 10; p.Bar(m.P(Mathf.Cos(a0) * 4f, 4f + Mathf.Sin(a0) * 4f, zf + 0.2f), m.P(Mathf.Cos(a1) * 4f, 4f + Mathf.Sin(a1) * 4f, zf + 0.2f), 1f, Stone * 1.15f, 0f); p.Quad(m.P(Mathf.Cos(a1) * 3.6f, 0, zf + 0.06f), m.P(Mathf.Cos(a0) * 3.6f, 0, zf + 0.06f), m.P(Mathf.Cos(a1) * 3.6f, 4f + Mathf.Sin(a1) * 3.6f, zf + 0.06f), m.P(Mathf.Cos(a0) * 3.6f, 4f + Mathf.Sin(a0) * 3.6f, zf + 0.06f), Gold * 0.55f, 1f); }
            for (int i = -3; i <= 3; i++) p.Bar(m.P(i, 0.5f, zf + 0.15f), m.P(i, 4f + Mathf.Sqrt(Mathf.Max(0, 12.9f - i * i)), zf + 0.15f), 0.18f, Black, 0f); for (int i = 0; i < 3; i++) p.Bar(m.P(-3.4f, 2.4f + i * 1.6f, zf + 0.15f), m.P(3.4f, 2.4f + i * 1.6f, zf + 0.15f), 0.18f, Black, 0f);
        }

        /// Tampa's organ, with its pipes behind it.
        static void Organ(Parts p, Frame m)
        {
            m.Box(p, 0, 2f, 0.5f, 7f, 4f, 2.6f, Wood); m.Box(p, 0, 4.6f, -0.3f, 7f, 1.6f, 1.2f, Wood * 1.15f); for (int i = 0; i < 4; i++) m.Box(p, 0, 3.3f + i * 0.35f, -1.1f + i * 0.28f, 5f, 0.12f, 0.6f, White); m.Box(p, 0, 1.6f, -2.8f, 4f, 0.3f, 1.2f, Wood);
            foreach (float s in new[] { -1f, 1f }) for (int i = 0; i < 9; i++) { float x = s * (1.2f + i * 1.1f), h = 6f + 5.5f * Mathf.Abs(Mathf.Sin(i * 0.55f + 0.5f)); Pipe(p, m.P(x, 1f, -5f), m.P(x, h, -5f), 0.42f, i % 3 == 0 ? Gold : Steel * 1.4f); m.Box(p, x, 2.2f, -4.6f, 0.4f, 0.35f, 0.1f, Black); }
            m.Box(p, 0, 0.7f, -5f, 21f, 1.4f, 1.8f, Wood);
        }

        /// Minnesota's lighthouse, up in its corner.
        static void Lighthouse(Parts p, Frame m, Color homeC)
        {
            var o = m.P(0, 0, 0.5f); p.Turned(o, Stone, 0f, 16, (0, 4.4f), (1.5f, 4.1f), (1.5f, 3.3f)); var red = new Color(0.55f, 0.08f, 0.09f);
            for (int i = 0; i < 5; i++) { float y0 = 1.5f + i * 3f, y1 = y0 + 3f; p.Turned(o, i % 2 == 0 ? White : red, 0f, 20, (y0, 3.1f - i * 0.24f), (y1, 3.1f - (i + 1) * 0.24f)); }
            p.Turned(o, Black, 0f, 16, (16.5f, 1.9f), (16.7f, 3f), (17f, 3f), (17f, 1.5f)); for (int i = 0; i < 12; i++) { float g = i * Mathf.PI / 6, g1 = g + Mathf.PI / 6; Vector3 R(float a, float y) => o + new Vector3(Mathf.Cos(a) * 2.9f, y, Mathf.Sin(a) * 2.9f); p.Bar(R(g, 17f), R(g, 19f), 0.1f, Black); p.Bar(R(g, 19f), R(g1, 19f), 0.12f, Black); }
            p.Turned(o, new Color(1f, 0.93f, 0.7f), 1f, 12, (17f, 1.3f), (20f, 1.3f)); for (int i = 0; i < 6; i++) { float g = i * Mathf.PI / 3; p.Bar(o + new Vector3(Mathf.Cos(g) * 1.4f, 17f, Mathf.Sin(g) * 1.4f), o + new Vector3(Mathf.Cos(g) * 1.4f, 20f, Mathf.Sin(g) * 1.4f), 0.16f, Black); }
            p.Turned(o, red, 0f, 12, (20f, 1.8f), (20.3f, 1.8f), (22f, 0.3f), (22.8f, 0.12f), (23.2f, 0f)); m.Box(p, 0, 3.2f, 3.5f, 1.7f, 3.4f, 0.5f, Wood); foreach (float y in new[] { 8.5f, 12.5f }) m.Box(p, 0, y, 3.65f - (y - 1.5f) * 0.08f, 0.8f, 1.3f, 0.3f, Warm, 1f);
        }

        /// Raleigh's bar in place of some of its top rows.
        static void Bar(Parts p, Frame m, float half, float deep, Bowl bowl)
        {
            m.Box(p, 0, 1.8f, -2.5f, half * 1.3f, 3.6f, 2f, Wood); m.Box(p, 0, 3.7f, -2.4f, half * 1.34f, 0.2f, 2.6f, Dark * 2f); m.Box(p, 0, 0.5f, -1.45f, half * 1.28f, 0.25f, 0.1f, Warm, 1f);
            float zb = -deep / 2 + 1f; m.Box(p, 0, 4.5f, zb, half * 1.3f, 9f, 0.6f, Wood * 0.7f); for (int i = 0; i < 3; i++) { m.Box(p, 0, 4.4f + i * 1.5f, zb + 0.7f, half * 1.2f, 0.12f, 0.8f, Wood * 1.3f); m.Box(p, 0, 4.25f + i * 1.5f, zb + 0.36f, half * 1.2f, 0.12f, 0.05f, Warm, 1f); for (int j = 0; j < 40; j++) m.Box(p, (j - 19.5f) * half * 0.029f, 4.9f + i * 1.5f, zb + 0.7f, 0.22f, 0.85f, 0.22f, j % 3 == 0 ? new Color(0.45f, 0.25f, 0.08f) : j % 3 == 1 ? new Color(0.1f, 0.3f, 0.16f) : White * 0.8f); }
            for (int j = -5; j <= 5; j++) { p.Turned(m.P(j * half * 0.115f, 0, 0.6f), Dark * 1.6f, 0f, 10, (0, 0.6f), (0.1f, 0.6f), (0.1f, 0.1f), (2.4f, 0.1f), (2.4f, 0.6f), (2.6f, 0.6f), (2.6f, 0)); if (j % 2 == 0) bowl.ushers.Add((m.P(j * half * 0.115f + 1.4f, 0, 1.6f), m.f, 1, true)); }
        }

        /// San Jose's shark: the head the team skates out through, up in the rafters while they play.
        static void Shark(Parts p, Vector3 at, Roof roof)
        {
            var f = (new Vector3(-at.x, -26f, 0)).normalized; var r = Vector3.Cross(Vector3.up, f).normalized; var u = Vector3.Cross(f, r); Color hide = new Color(0.3f, 0.42f, 0.47f), belly = new Color(0.72f, 0.74f, 0.74f), gum = new Color(0.45f, 0.1f, 0.12f); Vector3 P(float x, float y, float z) => at + r * x + u * y + f * z; const int N = 20;
            // the head (back to nose) and the jaw under it: at each place along, half its width, its top and its bottom
            var head = new[] { (0f, 4.6f, 4.6f, -1.2f), (3f, 5.0f, 5.0f, -0.6f), (6f, 4.9f, 4.7f, 0.1f), (9f, 4.4f, 3.9f, 0.5f), (12f, 3.6f, 3.0f, 0.8f), (14.5f, 2.6f, 2.3f, 0.9f), (16.5f, 1.4f, 1.7f, 0.95f), (17.4f, 0.2f, 1.25f, 1.1f) };
            var jaw = new[] { (0f, 4.6f, -1.2f, -5.2f), (3f, 4.7f, -2.6f, -5.8f), (6f, 4.3f, -3.9f, -6.4f), (9f, 3.5f, -5.0f, -6.9f), (11.5f, 2.3f, -5.8f, -7.2f), (13f, 0.8f, -6.4f, -7.2f) };
            foreach (var (shape, top) in new[] { (head, true), (jaw, false) })
                for (int i = 1; i < shape.Length; i++) for (int k = 0; k < N; k++)
                {
                    Vector3 E(int s, int q) { var (z, w, y1, y0) = shape[s]; float g = q * Mathf.PI * 2 / N; return P(Mathf.Cos(g) * w, (y1 + y0) / 2 + Mathf.Sin(g) * (y1 - y0) / 2, z); } float mid = Mathf.Sin((k + 0.5f) * Mathf.PI * 2 / N);
                    var c = top ? (mid > -0.15f ? hide : mid > -0.6f ? belly : gum) : (mid > 0.55f ? gum : belly); p.Quad(E(i - 1, k), E(i - 1, k + 1), E(i, k), E(i, k + 1), c, 0f);
                }
            p.Quad(P(-4.4f, -5f, 0.4f), P(4.4f, -5f, 0.4f), P(-4.4f, 1f, 0.4f), P(4.4f, 1f, 0.4f), Black, 0f); // the dark of its throat
            foreach (float s in new[] { -1f, 1f })
            {
                // its teeth, its eyes and its gills
                for (int k = 0; k < 11; k++) for (int j = 0; j < 2; j++) { var shape = j == 0 ? head : jaw; float t = (k + 0.6f) / 11f * (shape.Length - 1.4f) + 0.6f; int i = Mathf.Min((int)t, shape.Length - 2); float e = t - i; var (z0, w0, a0, b0) = shape[i]; var (z1, w1, a1, b1) = shape[i + 1]; float z = Mathf.Lerp(z0, z1, e), w = Mathf.Lerp(w0, w1, e) * 0.8f, y = j == 0 ? Mathf.Lerp(b0, b1, e) + 0.55f : Mathf.Lerp(a0, a1, e) - 0.35f, long_ = (j == 0 ? -1.75f : 1.5f); p.Quad(P(s * w, y, z - 0.45f), P(s * w, y, z + 0.45f), P(s * w * 0.95f, y + long_, z), P(s * w * 0.95f, y + long_, z + 0.02f), White * 1.1f, 0f); p.Quad(P(s * (w - 0.4f), y, z), P(s * w, y, z + 0.45f), P(s * w * 0.95f, y + long_, z), P(s * w * 0.95f, y + long_, z + 0.02f), White * 0.9f, 0f); }
                Disc(p, P(s * 4.35f, 2.95f, 9.2f), (r * s + u * 0.35f + f * 0.45f).normalized, 0.75f, Black); Disc(p, P(s * 4.47f, 3.15f, 9.4f), (r * s + u * 0.35f + f * 0.45f).normalized, 0.2f, White, 1f); for (int k = 0; k < 4; k++) p.Bar(P(s * 5.02f, 3.0f, 1f + k * 1.1f), P(s * 5.05f, -0.2f, 1.4f + k * 1.1f), 0.28f, Black, 0f);
                foreach (float z in new[] { 1.5f, 8f }) { var h = P(s * 3f, 3.6f, z); p.Bar(h, new Vector3(h.x, roof.At(h.x, h.z) + 18f, h.z), 0.14f, Steel); }
            }
        }

        /// One of Tampa's pair of coils in the roof.
        static void Coil(Parts p, Vector3 at, Roof roof)
        {
            float y = roof.At(at.x, 0) - 27f; at.y = y; p.Turned(at, new Color(0.5f, 0.28f, 0.14f), 0f, 14, (1.6f, 1.1f), (10f, 1.1f)); for (int i = 0; i < 9; i++) p.Turned(at + Vector3.up * (2f + i * 0.9f), Black, 0f, 14, (0, 1.14f), (0.12f, 1.14f)); p.Turned(at, Dark * 1.5f, 0f, 14, (10f, 2.4f), (12f, 2.4f));
            var ring = new List<Vector3>(); for (int i = 0; i <= 24; i++) { float g = i * Mathf.PI / 12; ring.Add(at + new Vector3(Mathf.Cos(g) * 2.8f, 0.6f, Mathf.Sin(g) * 2.8f)); } p.Tube(ring, 0.95f, new Color(0.75f, 0.76f, 0.78f), 0f, 12); Disc(p, at + Vector3.up * 0.6f, Vector3.down, 2.4f, Steel * 1.3f);
            foreach (float s in new[] { -1.8f, 1.8f }) p.Bar(at + new Vector3(s, 12f, 0), at + new Vector3(s, 26f, 0), 0.2f, Steel);
        }

        /// A press box hung out over the seats on the game camera's side (the camera is in it).
        static void PressGondola(Parts p, ArenaData a, Bowl bowl, Roof roof)
        {
            float z = -(ArenaBuilder.HW + a.camBack), y = a.camHeight - 6f; const float L = 62f; var shell = new Color(0.24f, 0.24f, 0.26f);
            p.Box(new Vector3(0, y - 0.6f, z - 1f), new Vector3(2 * L, 1.2f, 11f), shell, 0f); p.Box(new Vector3(0, y + 10.2f, z - 1f), new Vector3(2 * L, 0.8f, 11f), shell, 0f); p.Box(new Vector3(0, y + 1.6f, z + 4.3f), new Vector3(2 * L, 3.4f, 0.4f), shell * 1.2f, 0f); p.Box(new Vector3(0, y + 5f, z - 6.4f), new Vector3(2 * L, 10f, 0.3f), shell * 0.8f, 0f);
            for (int i = -6; i <= 6; i++) { p.Quad(new Vector3(i * 9.4f - 3f, y + 9.7f, z - 2.5f), new Vector3(i * 9.4f + 3f, y + 9.7f, z - 2.5f), new Vector3(i * 9.4f - 3f, y + 9.7f, z - 1.9f), new Vector3(i * 9.4f + 3f, y + 9.7f, z - 1.9f), Warm, 1f); p.Bar(new Vector3(i * 10f, y, z + 4.2f), new Vector3(i * 10f, y + 10f, z + 4.2f), 0.35f, shell * 1.4f, 0f); if (i % 2 == 0) p.Bar(new Vector3(i * 10f, y + 10f, z), new Vector3(i * 10f, roof.At(i * 10f, z) - 1f, z), 0.4f, Steel, 0f); }
            for (int i = -9; i <= 9; i++) if (Mathf.Abs(i) > 1) { bowl.ushers.Add((new Vector3(i * 6.2f, y, z + 2f), Vector3.forward, 2, true)); p.Box(new Vector3(i * 6.2f + 1f, y + 4.1f, z + 3.9f), new Vector3(1.5f, 0.9f, 0.08f), new Color(0.4f, 0.6f, 0.9f), 1f); }
        }

        /// Detroit's gondolas: two floors of seats hung from the roof along each side.
        static void Gondola(Parts p, float s, Bowl bowl, Roof roof, List<(Vector3, Vector3, float)> led, Transform root)
        {
            const float L = 66f, Deep = 10f; float z = s * (ArenaBuilder.HW + bowl.deckFront - 13f), y = bowl.deckY + 20f; var shell = new Color(0.22f, 0.22f, 0.24f); var face = new Vector3(0, 0, -s);
            for (int k = 0; k < 2; k++)
            {
                float yy = y + k * 11f; p.Box(new Vector3(0, yy - 0.7f, z), new Vector3(2 * L, 1.4f, Deep), shell, 0f); p.Box(new Vector3(0, yy + 1.2f, z - s * (Deep / 2 - 0.2f)), new Vector3(2 * L, 2.4f, 0.35f), shell * 1.3f, 0f); p.Box(new Vector3(0, yy + 5f, z + s * Deep / 2), new Vector3(2 * L, 10f, 0.3f), shell * 0.7f, 0f);
                for (int i = -9; i <= 9; i++) { float x = i * 7f; p.Quad(new Vector3(x - 2.4f, yy + 9.55f, z - 0.4f), new Vector3(x + 2.4f, yy + 9.55f, z - 0.4f), new Vector3(x - 2.4f, yy + 9.55f, z + 0.4f), new Vector3(x + 2.4f, yy + 9.55f, z + 0.4f), Warm, 1f); }
                for (int r = 0; r < 2; r++) for (int i = 0; i < 62; i++) { if (i % 16 == 15) continue; bowl.seats.Add(new Seat { pos = new Vector3(-L + 3f + i * 2.05f, yy + 0.2f + r * 0.9f, z - s * (2.4f - r * 3.2f)), face = face, tier = -1 }); } p.Box(new Vector3(0, yy + 0.5f, z + s * 1.4f), new Vector3(2 * L, 0.95f, 3.2f), shell, 0f);
            }
            p.Box(new Vector3(0, y + 22f - 0.4f, z), new Vector3(2 * L, 0.8f, Deep), shell, 0f);
            float zf = z - s * (Deep / 2 + 0.12f); var l = new Vector3(s * -L, y - 1.3f, zf); led.Add((s > 0 ? new Vector3(-L, y - 1.6f, zf) : new Vector3(L, y - 1.6f, zf), s > 0 ? new Vector3(L, y - 1.6f, zf) : new Vector3(-L, y - 1.6f, zf), 2f));
            foreach (float x in new[] { -60f, -30f, 0f, 30f, 60f }) foreach (float e in new[] { -4.4f, 4.4f }) p.Bar(new Vector3(x, y, z + e), new Vector3(x, roof.At(x, z + e) - 1f, z + e), 0.6f, Steel, 0f);
        }

        /// Madison Square Garden's bridges, over the seats at both ends, with boards on them.
        static void Bridge(Parts p, float s, Bowl bowl, Roof roof, List<(Vector3, Vector3, float)> led)
        {
            float x = s * (ArenaBuilder.HL + bowl.deckFront - 6f), y = bowl.deckY + 19f, L = ArenaBuilder.HW + bowl.reach - 14f; const float Wide = 11f; var shell = new Color(0.25f, 0.25f, 0.28f); var face = new Vector3(-s, 0, 0);
            p.Box(new Vector3(x, y - 1f, 0), new Vector3(Wide, 2f, 2 * L), shell, 0f); foreach (float e in new[] { -1f, 1f }) p.Box(new Vector3(x + e * (Wide / 2 - 0.2f), y + 1.3f, 0), new Vector3(0.35f, 2.6f, 2 * L), shell * 1.25f, 0f);
            for (int r = 0; r < 2; r++) for (int i = 0; i < (int)(2 * L / 2.05f) - 6; i++) { if (i % 16 == 15) continue; bowl.seats.Add(new Seat { pos = new Vector3(x - s * (3f - r * 3f), y + 0.1f + r * 1.1f, -L + 6f + i * 2.05f), face = face, tier = -1 }); } p.Box(new Vector3(x + s * 1.6f, y + 0.55f, 0), new Vector3(3.6f, 1.1f, 2 * L), shell, 0f);
            foreach (float e in new[] { -1f, 1f }) { float xf = x + e * (Wide / 2 + 0.12f), at = L * 0.8f; bool looksIn = e == -s; float d = xf - x > 0 ? 1f : -1f; led.Add((new Vector3(xf, y - 1.8f, -at * d), new Vector3(xf, y - 1.8f, at * d), looksIn ? 2.4f : 3.6f)); }
            for (int i = -3; i <= 3; i++) foreach (float e in new[] { -5f, 5f }) { float z = i * L / 3.4f; p.Bar(new Vector3(x + e, y, z), new Vector3(x + e, roof.At(x + e, z) - 1f, z), 0.5f, Steel, 0f); }
        }
    }
}
