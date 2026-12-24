// Everything outdoors that isn't the stands (Stadium.cs): the light, the sky and what's on the horizon, the city, trees or palms past the last
// row, the ground (Shaders/Field.shader), what's set up round the rink for the day, and the snow or the rain.
using System.Collections.Generic;
using UnityEngine;

namespace Nhl3D
{
    public class Outside : MonoBehaviour
    {
        StadiumData d; Stadium s; System.Random rng; Color homeC, homeC2; Material ground, sky;
        float U() => (float)rng.NextDouble(); float U(float a, float b) => a + (b - a) * U();
        bool Back(string x) => System.Array.IndexOf(d.back, x) >= 0;
        bool Fair => d.day && (d.sky == "clear" || d.sky == "sun" || d.sky == "wind");

        public static Outside Make(Transform root, StadiumData d, Stadium s, Screens screens, Color homeC, Color homeC2, Light key)
        {
            var o = new GameObject("Outside").AddComponent<Outside>(); o.transform.SetParent(root, false); o.d = d; o.s = s; o.homeC = homeC; o.homeC2 = homeC2; o.rng = new System.Random(d.name.Length * 91 + 7);
            o.Light(key); o.Sky(key); o.Ground(screens); o.Around(screens); if (d.roof != "closed") { o.Skyline(); o.Fall(); }
            return o;
        }

        // --- the light -----------------------------------------------------------------------------

        void Light(Light key)
        {
            bool roof = d.roof == "closed"; Vector4 V(float r, float g, float b) => new Vector4(r, g, b);
            float thick = d.sky == "snow" ? (d.day ? 0.00048f : 0.0008f) : d.sky == "rain" ? 0.0005f : d.sky == "overcast" ? 0.00022f : 0.0002f; if (roof) thick = 0.0002f;
            if (Fair)
            {
                // a low winter sun from behind the main camera, over the near stands
                key.transform.rotation = Quaternion.Euler(37f, 27f, 0f); key.shadowStrength = 0.95f;
                Rig.Outdoors(V(1.5f, 1.36f, 1.14f), V(0.36f, 0.43f, 0.56f), V(0.3f, 0.32f, 0.36f), V(0.03f, 0.035f, 0.045f), 1f, d.snow, 0f, new Color(0.62f, 0.72f, 0.86f), thick, new Vector4(s.nearZ, d.roof == "open" ? s.nearTop : 0, 0, 0));
            }
            else if (d.day)
            {
                key.transform.rotation = Quaternion.Euler(68f, 20f, 0f); key.shadowStrength = 0.45f; bool wet = d.sky == "rain";
                Rig.Outdoors(V(0.34f, 0.35f, 0.37f) * (wet ? 0.8f : 1f), V(0.78f, 0.82f, 0.88f) * (wet ? 0.8f : 1f), V(0.3f, 0.32f, 0.35f), V(0.1f, 0.1f, 0.1f), 0.92f, d.snow, d.sky == "snow" ? 1f : 0f, d.sky == "snow" ? new Color(0.6f, 0.645f, 0.7f) : new Color(0.62f, 0.66f, 0.72f), thick, Vector4.zero);
            }
            else
            {
                // under the floodlights
                key.transform.rotation = Quaternion.Euler(62f, 24f, 0f); key.shadowStrength = 0.6f;
                Rig.Outdoors(V(0.66f, 0.66f, 0.65f), V(0.5f, 0.52f, 0.56f), V(0.34f, 0.36f, 0.4f), roof ? V(0.42f, 0.42f, 0.43f) : V(0.3f, 0.31f, 0.34f), roof ? 0.45f : 0.3f, d.snow, d.sky == "snow" ? 1f : 0f, d.sky == "snow" ? new Color(0.2f, 0.215f, 0.255f) : new Color(0.05f, 0.058f, 0.085f), thick, Vector4.zero);
            }
        }

        // --- the sky -------------------------------------------------------------------------------

        void Sky(Light key)
        {
            sky = Mats.Own("NHL/Sky"); void C(string n, float r, float g, float b) => sky.SetVector(n, new Vector4(r, g, b, 1)); bool grey = d.sky == "snow" || d.sky == "rain" || d.sky == "overcast";
            var way = -key.transform.forward; sky.SetVector("_SunWay", new Vector4(way.x, way.y, way.z)); sky.SetFloat("_Stars", !d.day && !grey ? 0.8f : 0f);
            if (Fair) { C("_Top", 0.075f, 0.2f, 0.52f); C("_Low", 0.5f, 0.63f, 0.8f); C("_Cloud", 1.25f, 1.22f, 1.18f); C("_Under", 0.55f, 0.6f, 0.7f); C("_Sun", 1f, 0.86f, 0.62f); sky.SetFloat("_Much", d.sky == "wind" ? 0.62f : d.sky == "sun" ? 0.3f : 0.42f); C("_Rock", 0.11f, 0.13f, 0.19f); C("_RockLit", 0.34f, 0.32f, 0.3f); C("_Drift", 0.95f, 0.96f, 1f); }
            else if (d.day) { bool sn = d.sky == "snow"; float k = sn ? 0.88f : d.sky == "rain" ? 0.62f : 0.82f; C("_Top", 0.52f * k, 0.57f * k, 0.64f * k); C("_Low", 0.76f * k, 0.8f * k, 0.85f * k); C("_Cloud", 0.8f * k, 0.83f * k, 0.87f * k); C("_Under", 0.45f * k, 0.49f * k, 0.56f * k); sky.SetFloat("_Much", 1.05f); C("_Rock", 0.2f, 0.23f, 0.28f); C("_RockLit", 0.36f, 0.38f, 0.42f); C("_Drift", 0.8f, 0.83f, 0.88f); }
            else { C("_Top", 0.012f, 0.022f, 0.062f); C("_Low", 0.1f, 0.11f, 0.17f); C("_Cloud", 0.13f, 0.135f, 0.165f); C("_Under", 0.05f, 0.058f, 0.088f); sky.SetFloat("_Much", grey ? 1f : d.sky == "wind" ? 0.6f : 0.3f); C("_Rock", 0.014f, 0.018f, 0.032f); C("_RockLit", 0.03f, 0.036f, 0.055f); C("_Drift", 0.12f, 0.14f, 0.19f); if (d.sky == "snow") { C("_Low", 0.2f, 0.21f, 0.245f); C("_Top", 0.09f, 0.1f, 0.13f); C("_Cloud", 0.21f, 0.215f, 0.24f); C("_Under", 0.115f, 0.122f, 0.15f); } }
            sky.SetVector("_Range", Back("mountains") ? new Vector4(0.34f, 0.5f, 2.2f, 0.62f) : Back("foothills") ? new Vector4(0.13f, 0.2f, 2.6f, 0.1f) : Vector4.zero);
            if (Back("foothills") && d.day) { C("_Rock", 0.14f, 0.15f, 0.12f); C("_RockLit", 0.3f, 0.28f, 0.2f); }
            var v = new List<Vector3>(); var t = new List<int>(); foreach (var f in new[] { Vector3.up, Vector3.down, Vector3.left, Vector3.right, Vector3.forward, Vector3.back }) { var a = new Vector3(f.y, f.z, f.x); var b = Vector3.Cross(f, a); int i = v.Count; v.Add(f - a - b); v.Add(f + a - b); v.Add(f - a + b); v.Add(f + a + b); t.AddRange(new[] { i, i + 1, i + 2, i + 2, i + 1, i + 3 }); }
            var m = MeshKit.Build(v, new List<Vector2>(new Vector2[v.Count]), t); m.bounds = new Bounds(Vector3.zero, Vector3.one * 20000); MeshKit.Obj("Sky", transform, m, sky, false);
        }

        void OnDestroy() { if (ground) Destroy(ground); if (sky) Destroy(sky); if (fall) Destroy(fall); }

        // --- the ground, and what's on it ------------------------------------------------------------

        void Ground(Screens screens)
        {
            ground = Mats.Own("NHL/Field"); ground.SetFloat("_Kind", s.ball ? 2 : d.cfl ? 1 : 0); ground.SetTexture("_Art", screens.fieldArt); var c = homeC.grayscale > 0.6f ? homeC * 0.7f : homeC; ground.SetColor("_Club", c); ground.SetColor("_Second", homeC2);
            ground.SetVector("_Home", new Vector4(s.homeZ, s.right, s.centre, s.left)); ground.SetVector("_Right", new Vector4(s.foul[0], s.foul[1], s.foul[2], s.foul[3])); ground.SetVector("_Left", new Vector4(s.foul[4], s.foul[5], s.foul[6], s.foul[7])); ground.SetVector("_Bounds", s.ball ? new Vector4(520, 520) : new Vector4(s.X, s.Z));
            MeshKit.Prim(PrimitiveType.Quad, "Ground", transform, new Vector3(0, -0.05f, 0), new Vector3(3600, 3600, 1), ground, Quaternion.Euler(90, 0, 0)).layer = Screens.Seen;
        }

        void Around(Screens screens)
        {
            const float HW = ArenaBuilder.HW; var p = new Parts(); Color rail = new Color(0.66f, 0.67f, 0.7f), black = new Color(0.05f, 0.05f, 0.055f), white = new Color(0.86f, 0.87f, 0.88f); var face = Quaternion.LookRotation(Vector3.back);
            // the posts that hold the netting up behind each net (not the ones that would stand between the play and the main camera)
            foreach (float e in new[] { -1f, 1f }) for (int i = 0; i <= 2; i++) { float z = i * 17f, x = e * (Mathf.Abs(i) == 2 ? 93.5f : 100.7f); p.Tube(new[] { new Vector3(x, 0, z), new Vector3(x, 35f, z) }, 0.24f, rail, 0f); if (i < 2) p.Bar(new Vector3(x, 34.6f, z), new Vector3(e * (Mathf.Abs(i + 1) == 2 ? 93.5f : 100.7f), 34.6f, z + 17f), 0.16f, rail, 0f); p.Bar(new Vector3(x, 33f, z), new Vector3(x + e * 15f, 0, z), 0.09f, rail, 0f); }
            // the players' walks in from the corners: rubber mats between low rails, through an arch in the club's colours
            float far = s.ball ? 128f : s.X - 6f;
            foreach (float e in new[] { -1f, 1f })
            {
                p.Box(new Vector3(e * (38f + far) / 2, 0.03f, 54f), new Vector3(far - 38f, 0.1f, 8f), black, 0f); int n = (int)((far - 40f) / 8f);
                foreach (float z in new[] { 49.6f, 58.4f }) for (int i = 0; i <= n; i++) { float x = e * (40f + i * 8f); p.Bar(new Vector3(x, 0, z), new Vector3(x, 3.4f, z), 0.18f, rail, 0f); if (i < n) { p.Bar(new Vector3(x, 3.4f, z), new Vector3(x + e * 8f, 3.4f, z), 0.14f, rail, 0f); p.Quad(new Vector3(x, 0.5f, z), new Vector3(x + e * 7.7f, 0.5f, z), new Vector3(x, 3.1f, z), new Vector3(x + e * 7.7f, 3.1f, z), e < 0 ? homeC : white, 0f); } }
                var arch = new List<Vector3>(); for (int i = 0; i <= 14; i++) { float g = Mathf.PI * i / 14f; arch.Add(new Vector3(e * (far - 14f), 3f + Mathf.Sin(g) * 9f, 54f + Mathf.Cos(g) * 7.5f)); } arch.Insert(0, new Vector3(e * (far - 14f), 0, 61.5f)); arch.Add(new Vector3(e * (far - 14f), 0, 46.5f)); p.Tube(arch, 1.7f, e < 0 ? homeC : white, 0f, 12);
                s.ushers.Add((new Vector3(e * 66f, 0.05f, 60.4f), Vector3.back, 1, true)); s.ushers.Add((new Vector3(e * 92f, 0.05f, 47.6f), new Vector3(-e, 0, 0.3f), 1, true)); s.ushers.Add((new Vector3(e * 118f, 0.05f, 60.6f), Vector3.back, 1, true)); s.ushers.Add((new Vector3(e * 108f, 0.05f, e * 11f), new Vector3(-e, 0, 0), 1, true)); s.ushers.Add((new Vector3(e * 109f, 0.05f, e * -16f), new Vector3(-e, 0, 0), 1, true));
            }
            // the event's name on boards of its own, and the flags of the day
            foreach (float e in new[] { -1f, 1f }) { var at = new Vector3(e * 108f, 0, 82f); float turn = 180f - e * -14f; var r = Quaternion.Euler(0, turn, 0); p.Box(at + Vector3.up * 8.6f, new Vector3(35, 11, 1.2f), black, 0f, r); foreach (float x in new[] { -14f, 14f }) { p.Bar(at + r * new Vector3(x, 0, -0.4f), at + r * new Vector3(x, 14, -0.4f), 0.9f, rail, 0f); p.Bar(at + r * new Vector3(x, 0, -6f), at + r * new Vector3(x, 8, -0.4f), 0.5f, rail, 0f); } Sign(screens.slateBig, at + Vector3.up * 8.6f + r * Vector3.forward * 0.75f, r, 33.5f, 9.6f); }
            for (int i = 0; i < 9; i++) if (i != 4) s.Flag(new Vector3(-80f + i * 20f, 0, 86f), 18f, i % 3 == 0 ? homeC : i % 3 == 1 ? Color.white : homeC2, 8f, 5f);
            // a stage at the far end, for the anthems and the band
            float sx = s.ball ? 150f : s.X - 38f; var st = new Vector3(sx, 0, -6f); p.Box(st + Vector3.up * 2f, new Vector3(24, 4, 46), black, 0f); p.Box(st + new Vector3(-12.1f, 2f, 0), new Vector3(0.3f, 3.8f, 45), homeC, 0f);
            foreach (float z in new[] { -22f, 22f }) foreach (float x in new[] { -10f, 10f }) { for (int k = 0; k < 6; k++) { float y = 4 + k * 4f; foreach (float o in new[] { -0.6f, 0.6f }) p.Bar(st + new Vector3(x + o, y, z), st + new Vector3(x + o, y + 4, z), 0.25f, rail, 0f); p.Bar(st + new Vector3(x - 0.6f, y, z), st + new Vector3(x + 0.6f, y + 4, z), 0.16f, rail, 0f); } }
            p.Quad(st + new Vector3(-13, 29, -25), st + new Vector3(-13, 29, 25), st + new Vector3(13, 26.5f, -25), st + new Vector3(13, 26.5f, 25), new Color(0.13f, 0.13f, 0.14f), 0f); p.Box(st + new Vector3(10, 14, 0), new Vector3(0.6f, 20, 42), black, 0f); Sign(screens.slateBig, st + new Vector3(9.5f, 16, 0), Quaternion.LookRotation(Vector3.left), 40, 11.5f);
            foreach (float z in new[] { -19f, 19f }) for (int k = 0; k < 5; k++) p.Box(st + new Vector3(-9, 24 - k * 2f, z), new Vector3(3.2f, 1.7f, 4f), black, 0f, Quaternion.Euler(0, 0, k * -3f)); for (int i = 0; i < 4; i++) p.Box(st + new Vector3(4, 5.6f, -7 + i * 4.6f), new Vector3(2.4f, 3.2f, 3.2f), new Color(0.12f, 0.1f, 0.1f), 0f);
            // the ice plant: the big truck that keeps the ice cold, and its pipes
            float tz = s.ball ? 96f : s.Z - 14f; var tr = new Vector3(-(s.ball ? 176f : s.X - 52f), 0, tz); p.Box(tr + Vector3.up * 7.6f, new Vector3(50, 9.4f, 8.6f), white, 0f); p.Box(tr + new Vector3(0, 7.6f, -4.4f), new Vector3(46, 5, 0.1f), homeC, 0f); p.Box(tr + new Vector3(30, 5.6f, 0), new Vector3(8, 8.6f, 8.2f), homeC, 0f); p.Box(tr + new Vector3(32.4f, 7.6f, 0), new Vector3(3.6f, 3f, 8.4f), black, 0f);
            foreach (float x in new[] { -18f, -13f, 13f, 27f, 32f }) foreach (float z in new[] { -3.4f, 3.4f }) p.Tube(new[] { tr + new Vector3(x, 1.8f, z - 0.6f), tr + new Vector3(x, 1.8f, z + 0.6f) }, 1.8f, black, 0f, 12); foreach (float o in new[] { 0f, 1.7f }) p.Tube(new[] { tr + new Vector3(16 + o, 1.2f, -4.4f), tr + new Vector3(20 + o, 0.6f, -12), new Vector3(-92 + o, 0.6f, 47 + o) }, 0.55f, new Color(0.16f, 0.17f, 0.19f), 0f);
            if (s.ball) { Scaffold(p, new Vector3(0, 0, -133f), rail, black); Pond(p, new Vector3(-118f, 0, 128f), white); }
            if (d.snow > 0)
                // the snow they've shovelled off the deck, in banks along its edges
                for (int i = 0; i < 46; i++) { float g = U() * Mathf.PI * 2, c = Mathf.Cos(g), n = Mathf.Sin(g); var at = new Vector3(c * U(122, 134), -0.25f, n * U(68, 76)); if (at.z > 38 && Mathf.Abs(at.x) < 128) at.z += 30f; if (Mathf.Abs(at.z - 54) < 9 || s.ball && at.z < -60 && Mathf.Abs(at.x) < 40) continue; float r = U(3f, 8f), h = U(0.8f, 2.6f) * (0.4f + d.snow); p.Turned(at, new Color(0.9f, 0.92f, 0.96f), 0f, 11, (0f, r), (h * 0.35f, r * 0.82f), (h * 0.75f, r * 0.5f), (h, r * 0.16f), (h * 1.02f, 0f)); }
            p.Make("RoundTheRink", transform, Mats.Of("NHL/House"));
        }

        void Sign(Material m, Vector3 at, Quaternion r, float w, float h)
        {
            var v = new List<Vector3>(); foreach (var (x, y) in new[] { (1f, -1f), (-1f, -1f), (1f, 1f), (-1f, 1f) }) v.Add(at + r * new Vector3(x * w / 2, y * h / 2, 0)); MeshKit.Obj("Sign", transform, MeshKit.Build(v, new List<Vector2> { Vector2.zero, Vector2.right, Vector2.up, Vector2.one }, new List<int> { 0, 2, 1, 2, 3, 1 }), m, false);
        }

        /// The tower the main camera stands on, out past the infield.
        static void Scaffold(Parts p, Vector3 at, Color rail, Color black)
        {
            const float H = 42f, W = 7f; for (int k = 0; k < 7; k++) { float y0 = k * H / 7f, y1 = (k + 1) * H / 7f; foreach (float x in new[] { -W, W }) foreach (float z in new[] { -5f, 5f }) p.Bar(at + new Vector3(x, y0, z), at + new Vector3(x, y1, z), 0.3f, rail, 0f); foreach (float z in new[] { -5f, 5f }) { p.Bar(at + new Vector3(-W, y0, z), at + new Vector3(W, y1, z), 0.16f, rail, 0f); p.Bar(at + new Vector3(-W, y1, z), at + new Vector3(W, y1, z), 0.2f, rail, 0f); } foreach (float x in new[] { -W, W }) p.Bar(at + new Vector3(x, y0, -5), at + new Vector3(x, y1, 5), 0.16f, rail, 0f); }
            p.Box(at + Vector3.up * H, new Vector3(W * 2 + 2, 0.5f, 12), new Color(0.4f, 0.32f, 0.22f), 0f); foreach (float x in new[] { -W - 1, W + 1 }) p.Bar(at + new Vector3(x, H + 3.4f, -6), at + new Vector3(x, H + 3.4f, 6), 0.2f, rail, 0f);
        }

        /// A little rink in the outfield, for the kids.
        void Pond(Parts p, Vector3 at, Color white)
        {
            p.Box(at + Vector3.up * 0.04f, new Vector3(84, 0.1f, 44), new Color(0.88f, 0.93f, 0.98f), 0f); foreach (float s1 in new[] { -1f, 1f }) { p.Box(at + new Vector3(0, 1.6f, s1 * 22), new Vector3(84, 3.2f, 0.5f), white, 0f); p.Box(at + new Vector3(s1 * 42, 1.6f, 0), new Vector3(0.5f, 3.2f, 44), white, 0f); p.Box(at + new Vector3(0, 3.3f, s1 * 22), new Vector3(84, 0.25f, 0.7f), homeC, 0f); p.Box(at + new Vector3(s1 * 34, 0.1f, 0), new Vector3(0.5f, 0.06f, 43), new Color(0.75f, 0.05f, 0.08f), 0f); foreach (var (a, b) in new[] { (-3f, 3f) }) { p.Bar(at + new Vector3(s1 * 34, 0, a), at + new Vector3(s1 * 34, 4, a), 0.24f, new Color(0.8f, 0.05f, 0.08f), 0f); p.Bar(at + new Vector3(s1 * 34, 0, b), at + new Vector3(s1 * 34, 4, b), 0.24f, new Color(0.8f, 0.05f, 0.08f), 0f); p.Bar(at + new Vector3(s1 * 34, 4, a), at + new Vector3(s1 * 34, 4, b), 0.24f, new Color(0.8f, 0.05f, 0.08f), 0f); } }
            p.Box(at + Vector3.up * 0.1f, new Vector3(0.5f, 0.06f, 43), new Color(0.75f, 0.05f, 0.08f), 0f); for (int i = 0; i < 12; i++) s.ushers.Add((at + new Vector3(U(-38, 38), 0.1f, U(-18, 18)), Quaternion.Euler(0, U() * 360, 0) * Vector3.forward, 1, U() < 0.7f));
        }

        // --- past the last row -----------------------------------------------------------------------

        void Skyline()
        {
            var p = new Parts(); float x0 = s.ball ? 385f : s.X + 170f, z0 = s.ball ? 340f : s.Z + 190f;
            Vector3 Out(float g, float more) { float c = Mathf.Cos(g), n = Mathf.Sin(g), r = 1f / Mathf.Sqrt(c * c / ((x0 + more) * (x0 + more)) + n * n / ((z0 + more) * (z0 + more))); return new Vector3(c * r, 0, n * r); }
            bool palms = Back("palms"), trees = !palms && (Back("trees") || Back("flat") || Back("foothills") || Back("mountains"));
            for (int i = 0; i < (trees ? 330 : 60); i++) { var at = Out(U() * Mathf.PI * 2, U() * U() * 520f); if (palms) { Leafy(p, at, U(24, 44)); continue; } if (U() < 0.45f) Pine(p, at, U(34, 72)); else Bare(p, at, U(30, 62)); }
            if (palms) for (int i = 0; i < 110; i++) Palm(p, Out(U() * Mathf.PI * 2, U() * 260f), U(48, 84));
            p.Make("Trees", transform, Mats.Of("NHL/House"));
            // the city: near blocks and far towers, thickest the way the main camera looks
            var v = new List<Vector3>(); var nn = new List<Vector3>(); var c = new List<Color>(); var uv = new List<Vector4>(); var tri = new List<int>(); float tall = d.back.Length > 0 && d.back[0] == "city" ? 1.15f : 0.62f; int town = Back("city") ? 150 : Back("arch") ? 90 : 34;
            Color[] walls = { new Color(0.42f, 0.4f, 0.38f), new Color(0.5f, 0.44f, 0.36f), new Color(0.3f, 0.33f, 0.38f), new Color(0.45f, 0.28f, 0.22f), new Color(0.22f, 0.27f, 0.34f), new Color(0.56f, 0.55f, 0.52f) };
            void Block(Vector3 at, float w, float dp, float h, float turn, float me, Color k)
            {
                var r = Quaternion.Euler(0, turn, 0); k = k.linear; void Wall(Vector3 a, Vector3 b, Vector3 n) { int i = v.Count; float len = Vector3.Distance(a, b); foreach (var (q, x, y) in new[] { (a, 0f, 0f), (b, len, 0f), (a + Vector3.up * h, 0f, h), (b + Vector3.up * h, len, h) }) { v.Add(q); nn.Add(n); c.Add(k); uv.Add(new Vector4(x, y, me, 0)); } tri.AddRange(new[] { i, i + 2, i + 1, i + 2, i + 3, i + 1 }); }
                Vector3 A = at + r * new Vector3(-w / 2, 0, -dp / 2), B = at + r * new Vector3(w / 2, 0, -dp / 2), C = at + r * new Vector3(w / 2, 0, dp / 2), D = at + r * new Vector3(-w / 2, 0, dp / 2); Wall(A, B, r * Vector3.back); Wall(B, C, r * Vector3.right); Wall(C, D, r * Vector3.forward); Wall(D, A, r * Vector3.left);
                int j = v.Count; foreach (var q in new[] { A, B, D, C }) { v.Add(q + Vector3.up * h); nn.Add(Vector3.up); c.Add(k * 0.7f); uv.Add(new Vector4(0, 0, me, 1)); } tri.AddRange(new[] { j, j + 2, j + 1, j + 2, j + 3, j + 1 });
            }
            for (int i = 0; i < town; i++)
            {
                bool big = Back("city") && i % 5 < 3; float g = big ? Mathf.PI / 2 + (U() + U() - 1f) * 1.9f : U() * Mathf.PI * 2; var at = Out(g, big ? U(900, 2300) : U(120, 700)); float h = big ? (U(110, 300) + (U() < 0.2f ? U(120, 330) : 0)) * tall : U(18, 48), w = big ? U(60, 120) : U(50, 150); var k = walls[rng.Next(walls.Length)] * U(0.5f, 0.85f); float turn = rng.Next(4) * 7f, me = U();
                Block(at, w, U(0.7f, 1.2f) * w, h, turn, me, k); if (big && U() < 0.5f) Block(at + Vector3.up * h, w * 0.62f, w * 0.6f, h * U(0.12f, 0.35f), turn, me + 0.13f, k);
            }
            var m = new Mesh { indexFormat = UnityEngine.Rendering.IndexFormat.UInt32 }; m.SetVertices(v); m.SetNormals(nn); m.SetColors(c); m.SetUVs(0, uv); m.SetTriangles(tri, 0); m.RecalculateBounds(); var tm = Mats.Own("NHL/Tower"); tm.SetFloat("_Night", d.day ? 0 : 1); MeshKit.Obj("City", transform, m, tm, false);
            if (Back("arch"))
            {
                // the Gateway Arch, past centre field
                var a = new Parts(); Vector3 last = Vector3.zero; for (int i = 0; i <= 40; i++) { float t = Mathf.Lerp(-1, 1, i / 40f), x = t * 315f, y = 630f - 630f * ((float)System.Math.Cosh(t * 2.9f) - 1f) / ((float)System.Math.Cosh(2.9f) - 1f); var q = new Vector3(160f + x, y, 1650f - x * 0.35f); if (i > 0) a.Bar(last, q, Mathf.Lerp(24f, 50f, Mathf.Abs(t)), new Color(0.78f, 0.8f, 0.84f), 0f); last = q; } a.Make("GatewayArch", transform, Mats.Of("NHL/House"));
            }
        }

        void Pine(Parts p, Vector3 at, float h) { var c = Color.Lerp(new Color(0.07f, 0.16f, 0.1f), new Color(0.12f, 0.2f, 0.12f), U()); p.Turned(at, new Color(0.22f, 0.16f, 0.11f), 0f, 5, (0f, h * 0.03f), (h * 0.2f, h * 0.026f)); for (int k = 0; k < 4; k++) p.Turned(at, c * (0.85f + 0.1f * k), 0f, 8, (h * (0.1f + k * 0.21f), h * (0.23f - k * 0.05f)), (h * (0.4f + k * 0.2f), 0.02f)); }
        void Bare(Parts p, Vector3 at, float h) { var c = new Color(0.24f, 0.19f, 0.16f) * U(0.8f, 1.2f); var top = at + new Vector3(U(-2, 2), h * 0.45f, U(-2, 2)); p.Bar(at, top, h * 0.035f, c, 0f); for (int i = 0; i < 7; i++) { var q = top + new Vector3(U(-1, 1) * h * 0.3f, U(0.15f, 0.55f) * h, U(-1, 1) * h * 0.3f); p.Bar(top + Vector3.down * U(0, h * 0.12f), q, h * 0.014f, c, 0f); for (int k = 0; k < 3; k++) p.Bar(Vector3.Lerp(top, q, U(0.4f, 0.8f)), q + new Vector3(U(-1, 1), U(-0.2f, 0.9f), U(-1, 1)) * h * 0.13f, h * 0.007f, c, 0f); } }
        void Leafy(Parts p, Vector3 at, float h) { var c = new Color(0.11f, 0.2f, 0.07f) * U(0.75f, 1.25f); p.Turned(at, new Color(0.27f, 0.2f, 0.14f), 0f, 6, (0f, h * 0.03f), (h * 0.45f, h * 0.024f)); for (int k = 0; k < 4; k++) { float r = h * U(0.16f, 0.26f), y = h * U(0.42f, 0.66f); p.Turned(at + new Vector3(U(-1, 1) * h * 0.17f, 0, U(-1, 1) * h * 0.17f), c * U(0.85f, 1.15f), 0f, 8, (y - r * 0.6f, r * 0.45f), (y, r), (y + r * 0.7f, r * 0.75f), (y + r * 1.1f, 0.02f)); } }
        void Palm(Parts p, Vector3 at, float h) { var trunk = new Color(0.36f, 0.29f, 0.22f); var top = at + new Vector3(U(-4, 4), h, U(-4, 4)); p.Bar(at, top, 1.7f, trunk, 0f); for (int i = 0; i < 13; i++) { float g = i * 0.483f + U() * 0.3f, l = h * 0.17f; var o = new Vector3(Mathf.Cos(g), 0, Mathf.Sin(g)); var side = new Vector3(-o.z, 0, o.x) * 1.5f; float droop = U(-0.2f, 0.5f); Vector3 mid = top + o * l * 0.6f + Vector3.up * l * droop, tip = top + o * l * 1.1f + Vector3.up * l * (droop - 0.75f); var c = new Color(0.13f, 0.24f, 0.09f) * U(0.7f, 1.15f); p.Quad(top - side * 0.4f, top + side * 0.4f, mid - side, mid + side, c, 0f); p.Quad(mid - side, mid + side, tip - side * 0.2f, tip + side * 0.2f, c * 0.85f, 0f); } }

        // --- what's coming down ----------------------------------------------------------------------

        Material fall;
        void Fall()
        {
            bool snow = d.sky == "snow", rain = d.sky == "rain"; if (!snow && !rain) return; int n = snow ? 15000 : 8000; var v = new List<Vector3>(n * 4); var a = new List<Vector4>(n * 4); var t = new List<int>(n * 6);
            for (int i = 0; i < n; i++) { var q = new Vector3(U(), U(), U()); float size = snow ? 0.075f + 0.15f * U() * U() : 0.05f, me = U(); int b = v.Count; foreach (var (x, y) in new[] { (-1f, -1f), (1f, -1f), (-1f, 1f), (1f, 1f) }) { v.Add(q); a.Add(new Vector4(x, y, size, me)); } t.AddRange(new[] { b, b + 2, b + 1, b + 2, b + 3, b + 1 }); }
            var m = new Mesh { indexFormat = UnityEngine.Rendering.IndexFormat.UInt32 }; m.SetVertices(v); m.SetUVs(0, a); m.SetTriangles(t, 0); m.bounds = new Bounds(Vector3.zero, Vector3.one * 20000);
            fall = Mats.Own("NHL/Fall"); fall.SetFloat("_Kind", rain ? 1 : 0); fall.SetVector("_Wind", rain ? new Vector4(3.5f, -30f, 1.5f, 0) : new Vector4(4.4f, -4.6f, 1.2f, 0)); fall.SetVector("_Reach", new Vector4(150, 62, 150, 0)); fall.SetFloat("_Solid", snow ? 0.92f : 0.8f); MeshKit.Obj("Fall", transform, m, fall, false).GetComponent<MeshRenderer>().receiveShadows = false;
        }
    }
}
