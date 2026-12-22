// Builds an arena from its profile (src/engine/arenas.ts): the rink (Rink.cs), the seating bowl
// tier by tier with suite rings and LED ribbon boards between them, gondolas or bridges, the
// scoreboard, the roof, and the lights. Units are feet; x runs along the rink, z across it (the
// benches at +z, opposite the main camera).
using System.Collections.Generic;
using UnityEngine;

namespace Nhl3D
{
    public class ArenaBuilder
    {
        public const float HL = 100f, HW = 42.5f, CORNER = 28f;
        public readonly List<(Vector3 pos, Vector3 face)> seats = new List<(Vector3, Vector3)>(); // every seat: where, and the way it faces
        public float bowlTop; // height of the last row
        public Transform root;
        public Transform scoreboard;
        public TextMesh[] scoreTexts = new TextMesh[0];
        public ReflectionProbe reflection;
        public Material ribbonMat; public Texture ribbonIdle, ribbonGoal;
        public Material[] screenMats = new Material[0];
        public Rink rink;
        const float LowerDepth = 2.85f, RowY = 3.2f; static float LowerRise(float tight) => 1.05f + tight * 0.35f;
        int pitRows; // how many of the first rows stop short of the benches
        /// A stretch of a low row that would run through the benches (far side) or the penalty boxes (near side).
        bool InPit(Vector2 p, int row) => row < pitRows && Mathf.Abs(Mathf.Abs(p.y) - HW) < 14f && Mathf.Abs(p.x) < (p.y > 0 ? Rink.BenchHalf : Rink.BoxHalf);
        List<(Vector2 p, Vector2 n)> outline;

        public Transform Build(ArenaData a, ClubData home, ClubData away, MonoBehaviour host)
        {
            root = new GameObject("Arena").transform;
            outline = MeshKit.Outline(HL, HW, CORNER);
            Color homeC = Mats.Hex(home.primary, new Color(0.2f, 0.2f, 0.3f)), homeC2 = Mats.Hex(home.secondary, Color.white);
            this.home = home;

            // the first rows make way for the benches and the penalty boxes: back to the first row at least 9 ft behind the boards
            float tight = Mathf.Clamp01(a.intimacy), row0 = 7f - tight * 2f; pitRows = Mathf.CeilToInt((9f - row0) / LowerDepth);
            // (corners added along the straights where those gaps start and end)
            foreach (float z in new[] { 1f, -1f }) { float half = z > 0 ? Rink.BenchHalf : Rink.BoxHalf; int at = outline.FindIndex(o => o.n.y * z > 0.999f); outline.Insert(at + 1, (new Vector2(half, HW * z), new Vector2(0, z))); outline.Insert(at + (z > 0 ? 2 : 1), (new Vector2(-half, HW * z), new Vector2(0, z))); }
            // a dark floor under everything (the event level beyond the boards)
            MeshKit.Prim(PrimitiveType.Quad, "Floor", root, new Vector3(0, -0.05f, 0), new Vector3(420, 300, 1), Mats.Lit(new Color(0.08f, 0.08f, 0.09f)), Quaternion.Euler(90, 0, 0));
            Bowl(a, homeC, homeC2);
            rink = new Rink(root, home, away, row0, row0 + pitRows * LowerDepth, RowY + pitRows * LowerRise(tight), bowlTop + 24f, host);
            Scoreboard(a, homeC);
            Banners(a, homeC, homeC2);
            Roof(a);
            Lights(a);
            // the arena's many lights leave no hard shadows from the building: only the players cast them
            foreach (var r in root.GetComponentsInChildren<MeshRenderer>()) r.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            return root;
        }

        // --- the bowl ----------------------------------------------------------------------------

        ClubData home;
        void Bowl(ArenaData a, Color homeC, Color homeC2)
        {
            float tight = Mathf.Clamp01(a.intimacy);
            var seatMat = Mats.Lit(Color.Lerp(homeC * 0.75f, new Color(0.3f, 0.3f, 0.33f), 0.45f), 0.15f);
            var concrete = Mats.Lit(new Color(0.42f, 0.42f, 0.44f), 0.1f);
            var fascia = Mats.Lit(new Color(0.2f, 0.2f, 0.22f), 0.3f);
            ribbonIdle = Plates.Strip($"{home.shortName}  {home.shortName}", homeC * 0.85f, Color.white, 512, 32);
            ribbonGoal = Plates.Strip("GOAL  GOAL  GOAL", Color.white, homeC, 512, 32);
            ribbonMat = Mats.Unlit(ribbonIdle, new Color(1.6f, 1.6f, 1.6f, 1));
            ribbonMat.renderQueue = 2000; // drawn with the solid geometry
            var ribbon = ribbonMat;
            var suiteGlass = Mats.Lit(new Color(0.16f, 0.17f, 0.2f), 0.7f);
            float off = 7f - tight * 2f, y = RowY;
            int suitesLeft = a.suiteRings;
            bool first = true;
            foreach (var tier in a.tiers)
            {
                if (tier == "gondola" || tier == "bridge") continue; // hung over the bowl, below
                int rows = tier == "lower" ? Mathf.RoundToInt(17 + tight * 6) : tier == "club" ? 8 : Mathf.RoundToInt(18 + (1 - tight) * 6);
                float depth = tier == "upper" ? 2.65f : LowerDepth;
                float rise = tier == "lower" ? LowerRise(tight) : tier == "club" ? 1.35f : 1.75f + tight * 0.35f;
                if (!first)
                {
                    // between tiers: a fascia with an LED ribbon board, then (if any are left) a ring of suites
                    MeshKit.Obj("Fascia", root, MeshKit.Wall(outline, off, y, y + 3.2f), fascia, false);
                    MeshKit.Obj("Ribbon", root, MeshKit.Wall(outline, off - 0.05f, y + 0.8f, y + 2.6f), ribbon, false);
                    MeshKit.Obj("Ledge", root, MeshKit.Ring(outline, off, off + 3f, y + 3.2f), concrete);
                    y += 3.2f; off += 3f;
                    if (suitesLeft > 0)
                    {
                        MeshKit.Obj("Suites", root, MeshKit.Wall(outline, off, y, y + 10f), suiteGlass, false);
                        MeshKit.Obj("SuiteLedge", root, MeshKit.Ring(outline, off, off + 4f, y + 10f), concrete);
                        y += 10f; off += 4f; suitesLeft--;
                    }
                }
                MeshKit.Obj($"Seats-{tier}", root, MeshKit.Steps(outline, off, y, rows, depth, rise, first ? InPit : null), seatMat);
                if (first) MeshKit.Obj("Walk", root, MeshKit.Steps(outline, 0.45f, y - 0.05f, 1, off - 0.45f, 0.05f, InPit), concrete);
                // the seats themselves (where the crowd sits): every 1.9 ft along each row, with an aisle every 14 seats
                for (int r = 0; r < rows; r++)
                {
                    float o = off + r * depth + depth * 0.45f, h = y + (r + 1) * rise;
                    float run = 0; int count = 0;
                    for (int i = 0; i < outline.Count; i++)
                    {
                        var (p0, n0) = outline[i]; var (p1, n1) = outline[(i + 1) % outline.Count];
                        Vector2 a0 = p0 + n0 * o, a1 = p1 + n1 * o;
                        float len = Vector2.Distance(a0, a1);
                        while (run < len)
                        {
                            float t = run / len;
                            var q = Vector2.Lerp(a0, a1, t); var n = Vector2.Lerp(n0, n1, t).normalized;
                            if (count++ % 15 != 14 && !(first && InPit(new Vector2(q.x, Mathf.Sign(q.y) * HW), r) && Mathf.Abs(n.y) > 0.97f))
                                seats.Add((new Vector3(q.x, h, q.y), new Vector3(-n.x, 0, -n.y)));
                            run += 1.9f;
                        }
                        run -= len;
                    }
                }
                off += rows * depth; y += rows * rise;
                first = false;
            }
            bowlTop = y;
            // the back wall and the top concourse
            MeshKit.Obj("BackWall", root, MeshKit.Wall(outline, off, y, y + 14f), concrete, false);
            // seating gondolas hung over the bowl on both sides (Little Caesars Arena). A press gondola (Bell Centre,
            // Scotiabank Arena) isn't drawn: the main camera is in it.
            if (System.Array.IndexOf(a.tiers, "gondola") >= 0)
            {
                float gy = y * 0.82f, gz = HW + off * 0.6f;
                foreach (float s in new[] { 1f, -1f })
                {
                    var g = MeshKit.Prim(PrimitiveType.Cube, "Gondola", root, new Vector3(0, gy, gz * s), new Vector3(110, 9, 9), fascia);
                    MeshKit.Prim(PrimitiveType.Cube, "GondolaGlass", g.transform, new Vector3(0, 0, -0.51f * s), new Vector3(0.98f, 0.5f, 0.02f), suiteGlass);
                }
            }
            // bridges over the ends (Madison Square Garden's Chase Bridges)
            if (System.Array.IndexOf(a.tiers, "bridge") >= 0 || a.press == "bridge")
            {
                float by = y * 0.86f;
                foreach (float s in new[] { 1f, -1f })
                {
                    var b = MeshKit.Prim(PrimitiveType.Cube, "Bridge", root, new Vector3(s * (HL + off * 0.55f), by, 0), new Vector3(10, 7, 150), fascia);
                    MeshKit.Prim(PrimitiveType.Cube, "BridgeBoard", b.transform, new Vector3(-0.51f * s, -0.05f, 0), new Vector3(0.02f, 0.5f, 0.95f), ribbon);
                }
            }
        }

        // --- scoreboard, roof, lights ------------------------------------------------------------

        void Scoreboard(ArenaData a, Color homeC)
        {
            float size = a.scoreboardSize == "huge" ? 32f : a.scoreboardSize == "large" ? 25f : 18f;
            float h = Mathf.Max(38f, bowlTop * 0.62f);
            var frame = Mats.Lit(new Color(0.07f, 0.07f, 0.08f), 0.6f, 0.3f);
            var screen = Mats.Glow(new Color(0.02f, 0.03f, 0.05f), new Color(0.12f, 0.16f, 0.26f));
            screenMats = new[] { screen };
            var spots = a.scoreboard == "dual" ? new[] { new Vector3(-70, h, 0), new Vector3(70, h, 0) } : a.scoreboard == "offset" ? new[] { new Vector3(25, h, 0) } : new[] { Vector3.zero + Vector3.up * h };
            var texts = new List<TextMesh>();
            var font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            foreach (var at in spots)
            {
                var sb = new GameObject("Scoreboard").transform;
                sb.SetParent(root, false); sb.localPosition = at;
                scoreboard = sb;
                MeshKit.Prim(PrimitiveType.Cube, "Frame", sb, Vector3.zero, new Vector3(size, size * 0.62f, size), frame);
                MeshKit.Prim(PrimitiveType.Cube, "Ring", sb, new Vector3(0, -size * 0.38f, 0), new Vector3(size * 0.9f, 2.2f, size * 0.9f), Mats.Glow(Color.black, homeC * 1.4f));
                for (int f = 0; f < 4; f++)
                {
                    var rot = Quaternion.Euler(0, f * 90, 0);
                    var face = MeshKit.Prim(PrimitiveType.Quad, "Screen", sb, rot * new Vector3(0, 0, -size * 0.51f), new Vector3(size * 0.92f, size * 0.55f, 1), screen, rot);
                    var go = new GameObject("Score");
                    go.transform.SetParent(face.transform, false);
                    go.transform.localPosition = new Vector3(0, 0, -0.01f);
                    go.transform.localScale = Vector3.one * 0.04f;
                    var tm = go.AddComponent<TextMesh>();
                    tm.font = font; tm.fontSize = 64; tm.characterSize = 0.5f;
                    tm.anchor = TextAnchor.MiddleCenter; tm.alignment = TextAlignment.Center;
                    tm.color = Color.white; tm.text = "";
                    go.GetComponent<MeshRenderer>().sharedMaterial = font.material;
                    texts.Add(tm);
                }
                // cables to the roof
                MeshKit.Prim(PrimitiveType.Cylinder, "Cable", sb, new Vector3(0, size * 0.31f + 15, 0), new Vector3(0.3f, 15, 0.3f), frame);
            }
            scoreTexts = texts.ToArray();
        }

        /// The home club's banners in the rafters: its Stanley Cups over one end, its retired numbers over the other.
        void Banners(ArenaData a, Color homeC, Color homeC2)
        {
            if (a.banners == null || a.banners.Length == 0) return;
            var trim = homeC2.grayscale > 0.8f ? Color.white : homeC2;
            int[] count = new int[2];
            foreach (var b in a.banners)
            {
                int end = b.kind == "cup" ? 0 : 1;
                int i = count[end]++;
                int perRow = 12, row = i / perRow, col = i % perRow;
                float s = end == 0 ? 1f : -1f;
                float x = s * (HL + 34f + row * 12f);
                float z = (col - (perRow - 1) / 2f) * 9.5f;
                float y = bowlTop + 4f + row * 6f;
                var tex = Plates.Banner(b.top, b.big, b.kind == "cup" ? homeC : Color.Lerp(homeC, Color.black, 0.15f), Color.white, trim);
                var m = Mats.Unlit(tex, Color.white);
                m.renderQueue = 2450;
                var q = MeshKit.Prim(PrimitiveType.Quad, "Banner", root, new Vector3(x, y, z), new Vector3(7.5f, 13f, 1), m, Quaternion.Euler(0, s > 0 ? 90 : -90, 0));
                q.GetComponent<MeshRenderer>().shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
                // and its back, for the cameras at the other end
                var back = MeshKit.Prim(PrimitiveType.Quad, "BannerBack", root, new Vector3(x + s * 0.05f, y, z), new Vector3(7.5f, 13f, 1), m, Quaternion.Euler(0, s > 0 ? -90 : 90, 0));
                back.GetComponent<MeshRenderer>().shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            }
        }

        void Roof(ArenaData a)
        {
            float top = bowlTop + 26f;
            var dark = Mats.Lit(new Color(0.2f, 0.2f, 0.22f), 0.05f);
            var steel = Mats.Lit(new Color(0.38f, 0.38f, 0.41f), 0.2f);
            if (a.roof == "saddle")
            {
                // the Saddledome's hyperbolic paraboloid: up at the ends, down at the sides
                var v = new List<Vector3>(); var uv = new List<Vector2>(); var tri = new List<int>();
                int n = 40; float sx = HL + 140, sz = HW + 140;
                for (int i = 0; i <= n; i++) for (int j = 0; j <= n; j++)
                {
                    float x = Mathf.Lerp(-sx, sx, i / (float)n), z = Mathf.Lerp(-sz, sz, j / (float)n);
                    v.Add(new Vector3(x, top + 18 * (x * x / (sx * sx) - z * z / (sz * sz)), z)); uv.Add(new Vector2(i, j));
                    if (i > 0 && j > 0) { int k = i * (n + 1) + j; tri.AddRange(new[] { k - n - 2, k - 1, k - n - 1, k - n - 1, k - 1, k }); }
                }
                MeshKit.Obj("Roof", root, MeshKit.Build(v, uv, tri), dark, false);
            }
            else if (a.roof == "historic")
            {
                var dome = MeshKit.Prim(PrimitiveType.Sphere, "Roof", root, new Vector3(0, top - 30, 0), new Vector3(560, 120, 480), dark);
                dome.transform.localScale = new Vector3(560, 120, 480);
                // a sphere's faces point out: flip it so we see its inside
                var m = Object.Instantiate(dome.GetComponent<MeshFilter>().sharedMesh);
                var t = m.triangles; for (int i = 0; i < t.Length; i += 3) { var x = t[i]; t[i] = t[i + 1]; t[i + 1] = x; }
                m.triangles = t; m.RecalculateNormals();
                dome.GetComponent<MeshFilter>().sharedMesh = m;
            }
            else MeshKit.Prim(PrimitiveType.Quad, "Roof", root, new Vector3(0, top, 0), new Vector3(560, 460, 1), dark, Quaternion.Euler(-90, 0, 0));
            // trusses and the light rings over the ice
            for (int i = -3; i <= 3; i++) MeshKit.Prim(PrimitiveType.Cube, "Truss", root, new Vector3(i * 40, top - 4, 0), new Vector3(2, 4, 360), steel);
            var lamp = Mats.Glow(new Color(0.9f, 0.9f, 0.9f), new Color(3.5f, 3.4f, 3.2f));
            for (int i = -5; i <= 5; i++) for (int j = -2; j <= 2; j++)
                MeshKit.Prim(PrimitiveType.Cylinder, "Lamp", root, new Vector3(i * 18, top - 6.5f, j * 16), new Vector3(2.4f, 0.4f, 2.4f), lamp);
        }

        void Lights(ArenaData a)
        {
            // the ice reflects the bowl, the lamps and the boards (rendered once the arena is built)
            var probeGo = new GameObject("IceReflection");
            probeGo.transform.SetParent(root, false);
            probeGo.transform.localPosition = new Vector3(0, 6, 0);
            var probe = probeGo.AddComponent<ReflectionProbe>();
            probe.mode = UnityEngine.Rendering.ReflectionProbeMode.Realtime;
            probe.refreshMode = UnityEngine.Rendering.ReflectionProbeRefreshMode.ViaScripting;
            probe.timeSlicingMode = UnityEngine.Rendering.ReflectionProbeTimeSlicingMode.NoTimeSlicing;
            probe.size = new Vector3(260, 140, 160);
            probe.resolution = 256;
            probe.hdr = true;
            probe.boxProjection = true;
            probe.cullingMask = ~(1 << IceMirror.Layer); // (the men, the boards and the nets are mirrored properly: IceMirror)
            probe.intensity = 0.9f;
            reflection = probe;
            // a little haze in the rafters
            RenderSettings.fog = true;
            RenderSettings.fogMode = FogMode.ExponentialSquared;
            RenderSettings.fogDensity = 0.0009f;
            RenderSettings.fogColor = new Color(0.07f, 0.075f, 0.09f);
            // the bowl is dim and the ice bright, as in a broadcast: Shaders/Rig.cginc works the light out, and this one real
            // light is there for its direction and for the players' shadows
            Rig.Apply();
            var key = new GameObject("Key").AddComponent<Light>();
            key.transform.SetParent(root, false); // (gone with the arena when the next match loads)
            key.type = LightType.Directional;
            key.transform.rotation = Quaternion.Euler(76, 20, 0); // the roof lights are overhead: short shadows just under the players
            key.intensity = 1f; key.color = Color.white;
            key.shadows = LightShadows.Soft; key.shadowStrength = 0.85f;
            key.shadowBias = 0.03f; key.shadowNormalBias = 0.2f;
        }
    }
}
