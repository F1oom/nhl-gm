// Builds an arena from its profile (src/engine/arenas.ts): the ice and its markings, the
// home club's logo at centre ice, the boards with their yellow kick plate and ads, the
// glass (taller behind the nets), the nets, the benches (far side) and penalty boxes (near
// side), the seating bowl tier by tier with suite rings and LED ribbon boards between them,
// gondolas or bridges, the scoreboard, the roof, and the lights. Units are feet; x runs
// along the rink, z across it (the benches at +z, opposite the main camera).
using System.Collections;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Networking;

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
        /// The goal lights on the glass behind each net (0: the left net, 1: the right), and the red they throw.
        public Material[] goalLamps = new Material[2];
        public Light[] goalGlow = new Light[2];
        List<(Vector2 p, Vector2 n)> outline;

        public Transform Build(ArenaData a, ClubData home, ClubData away, MonoBehaviour host)
        {
            root = new GameObject("Arena").transform;
            outline = MeshKit.Outline(HL, HW, CORNER);
            Color homeC = Mats.Hex(home.primary, new Color(0.2f, 0.2f, 0.3f)), homeC2 = Mats.Hex(home.secondary, Color.white);
            this.home = home;

            Ice(home, host);
            Boards(homeC);
            Nets();
            Benches();
            Bowl(a, homeC, homeC2);
            Scoreboard(a, homeC);
            Netting();
            Banners(a, homeC, homeC2);
            Roof(a);
            Lights(a);
            // the arena's many lights leave no hard shadows from the building: only the players cast them
            foreach (var r in root.GetComponentsInChildren<MeshRenderer>()) r.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            return root;
        }

        // --- the ice ---------------------------------------------------------------------------

        void Ice(ClubData home, MonoBehaviour host)
        {
            var v = new List<Vector3> { Vector3.zero }; var uv = new List<Vector2> { new Vector2(0.5f, 0.5f) }; var tri = new List<int>();
            foreach (var (p, _) in outline) { v.Add(new Vector3(p.x, 0, p.y)); uv.Add(new Vector2((p.x + HL) / (2 * HL), (p.y + HW) / (2 * HW))); }
            for (int i = 1; i < v.Count; i++) { int j = i + 1 < v.Count ? i + 1 : 1; tri.AddRange(new[] { 0, j, i }); }
            var ice = MeshKit.Obj("Ice", root, MeshKit.Build(v, uv, tri), Mats.Lit(new Color(0.74f, 0.78f, 0.83f), 0.86f, 0f, RinkTexture.Make()), false);
            ice.GetComponent<MeshRenderer>().receiveShadows = true;
            // a dark floor under everything (the event level beyond the boards)
            MeshKit.Prim(PrimitiveType.Quad, "Floor", root, new Vector3(0, -0.05f, 0), new Vector3(420, 300, 1), Mats.Lit(new Color(0.08f, 0.08f, 0.09f)), Quaternion.Euler(90, 0, 0));
            if (!string.IsNullOrEmpty(home.logo)) host.StartCoroutine(Logo(home.logo));
        }

        IEnumerator Logo(string url)
        {
            using var req = UnityWebRequestTexture.GetTexture(url);
            yield return req.SendWebRequest();
            if (req.result != UnityWebRequest.Result.Success) yield break;
            var tex = DownloadHandlerTexture.GetContent(req);
            tex.anisoLevel = 8;
            // centre ice: the logo inside the centre circle, under the ice's sheen
            var q = MeshKit.Prim(PrimitiveType.Quad, "CentreLogo", root, new Vector3(0, 0.03f, 0), new Vector3(22, 22, 1), Mats.Unlit(tex, new Color(1, 1, 1, 0.92f)), Quaternion.Euler(90, 0, 0));
            q.GetComponent<MeshRenderer>().shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
        }

        // --- boards, glass, nets, benches --------------------------------------------------------

        /// The doors to the penalty boxes, home then visitors: where they are along the boards, and the doors themselves (hung at the end nearer centre).
        public static readonly float[] BoxGaps = { -9.4f, -6.6f, 6.6f, 9.4f };
        public readonly Transform[] doors = new Transform[2];
        public static Transform Door(Transform root, bool home, Material kick, Material white)
        {
            const float w = 2.8f; float s = home ? -1f : 1f;
            var d = new GameObject(home ? "BoxDoorHome" : "BoxDoorAway").transform;
            d.SetParent(root, false); d.localPosition = new Vector3(s * 6.6f, 0f, -HW);
            MeshKit.Prim(PrimitiveType.Cube, "Kick", d, new Vector3(s * w / 2f, 0.375f, -0.25f), new Vector3(w - 0.06f, 0.75f, 0.5f), kick);
            MeshKit.Prim(PrimitiveType.Cube, "Panel", d, new Vector3(s * w / 2f, 2.13f, -0.25f), new Vector3(w - 0.06f, 2.76f, 0.48f), white);
            MeshKit.Prim(PrimitiveType.Cube, "Pane", d, new Vector3(s * w / 2f, 6.25f, -0.25f), new Vector3(w - 0.1f, 5.5f, 0.05f), ClearGlass());
            return d;
        }
        /// Glass that doesn't go white seen edge on.
        static Material ClearGlass() { var m = Mats.Glass(new Color(0.85f, 0.93f, 1f, 0.03f)); m.SetFloat("_Rim", 0.12f); return m; }
        /// Swung into the box: 0 shut, 1 wide open.
        public static void Swing(Transform door, bool home, float open) { if (door) door.localRotation = Quaternion.Euler(0f, (home ? -1f : 1f) * 88f * Mathf.SmoothStep(0f, 1f, open), 0f); }

        void Boards(Color homeC)
        {
            var white = Mats.Lit(new Color(0.95f, 0.95f, 0.95f), 0.5f);
            var kick = Mats.Lit(new Color(0.95f, 0.78f, 0.1f), 0.4f);
            MeshKit.Obj("Kickplate", root, MeshKit.Wall(outline, 0, 0, 0.75f, gaps: BoxGaps), kick);
            MeshKit.Obj("Boards", root, MeshKit.Wall(outline, 0, 0.75f, 3.5f, gaps: BoxGaps), Mats.Lit(Color.white, 0.4f, 0, AdTexture(homeC)));
            MeshKit.Obj("BoardsBack", root, MeshKit.Wall(outline, 0.5f, 0, 3.5f, false, gaps: BoxGaps), white);
            MeshKit.Obj("Rail", root, MeshKit.Ring(outline, -0.05f, 0.55f, 3.5f, gaps: BoxGaps), white);
            doors[0] = Door(root, true, kick, white); doors[1] = Door(root, false, kick, white);
            // the glass: about 5.5 ft above the boards along the sides, 8 ft behind the nets
            var v = new List<Vector3>(); var uv = new List<Vector2>(); var tri = new List<int>();
            var panes = MeshKit.Cut(outline, BoxGaps);
            for (int i = 0; i <= panes.Count; i++)
            {
                var (p, n) = panes[i % panes.Count];
                var q = p + n * 0.25f;
                float top = 3.5f + Mathf.Lerp(5.5f, 8f, Mathf.InverseLerp(60f, 85f, Mathf.Abs(p.x)));
                v.Add(new Vector3(q.x, 3.5f, q.y)); uv.Add(new Vector2(i, 0));
                v.Add(new Vector3(q.x, top, q.y)); uv.Add(new Vector2(i, 1));
                if (i == 0 || MeshKit.InGap(panes[i - 1].p, p, BoxGaps)) continue;
                int b = v.Count - 4;
                if (p.y > HW - 0.1f && n.y > 0.99f && Mathf.Abs(panes[i - 1].p.x - p.x) > 80f)
                {
                    // none in front of the benches: they go over the boards there
                    float from = panes[i - 1].p.x, to = p.x, d = Mathf.Sign(to - from);
                    foreach (var (x0, x1) in new[] { (from, 33f * d * -1f), (3f * d * -1f, 3f * d), (33f * d, to) })
                    {
                        int g = v.Count;
                        foreach (var x in new[] { x0, x1 }) { v.Add(new Vector3(x, 3.5f, q.y)); uv.Add(new Vector2(x, 0)); v.Add(new Vector3(x, 9f, q.y)); uv.Add(new Vector2(x, 1)); }
                        tri.AddRange(new[] { g, g + 2, g + 1, g + 2, g + 3, g + 1 });
                    }
                    // (the next stretch starts from here)
                    v.Add(new Vector3(q.x, 3.5f, q.y)); uv.Add(new Vector2(i, 0)); v.Add(new Vector3(q.x, top, q.y)); uv.Add(new Vector2(i, 1));
                    continue;
                }
                tri.AddRange(new[] { b, b + 2, b + 1, b + 2, b + 3, b + 1 });
            }
            var glassMat = Mats.Glass(new Color(0.85f, 0.93f, 1f, 0.03f));
            glassMat.SetFloat("_Rim", 0.12f);
            var glass = MeshKit.Obj("Glass", root, MeshKit.Build(v, uv, tri), glassMat, false);
            glass.GetComponent<MeshRenderer>().receiveShadows = false;
            // the stanchions between panes, every 8 ft or so
            var post = Mats.Lit(new Color(0.85f, 0.85f, 0.88f), 0.6f, 0.4f);
            for (int i = 0; i < outline.Count; i += 2)
            {
                var (p, n) = outline[i];
                float top = 3.5f + Mathf.Lerp(5.5f, 8f, Mathf.InverseLerp(60f, 85f, Mathf.Abs(p.x)));
                MeshKit.Prim(PrimitiveType.Cube, "Stanchion", root, new Vector3(p.x + n.x * 0.25f, (3.5f + top) / 2, p.y + n.y * 0.25f), new Vector3(0.12f, top - 3.5f, 0.12f), post);
            }
        }

        /// The ad boards: panels in the home club's colour and neutral ones (made-up sponsors, as Football Manager does).
        Texture2D AdTexture(Color homeC)
        {
            const int w = 2048, h = 64;
            var tex = new Texture2D(w, h, TextureFormat.RGBA32, true) { wrapMode = TextureWrapMode.Repeat };
            var px = new Color32[w * h];
            Color[] panels = { homeC, Color.white, new Color(0.08f, 0.1f, 0.18f), homeC * 0.75f, Color.white, new Color(0.75f, 0.1f, 0.12f) };
            int pw = w / 12;
            for (int x = 0; x < w; x++)
            {
                int k = x / pw;
                Color c = panels[k % panels.Length];
                int lx = x % pw;
                for (int y = 0; y < h; y++)
                {
                    // a simple wordmark: a bold bar and a dot, in a contrasting colour
                    bool mark = (lx > pw * 0.25f && lx < pw * 0.7f && y > h * 0.38f && y < h * 0.62f) || ((lx - pw * 0.8f) * (lx - pw * 0.8f) + (y - h / 2f) * (y - h / 2f) < 64);
                    Color pc = mark ? (c.grayscale > 0.6f ? homeC : Color.white) : c;
                    px[y * w + x] = pc;
                }
            }
            tex.SetPixels32(px);
            tex.Apply(true, true);
            return tex;
        }

        void Nets()
        {
            var red = Mats.Lit(new Color(0.8f, 0.05f, 0.05f), 0.6f, 0.2f);
            var mesh = Mats.Glass(new Color(1, 1, 1, 0.35f));
            foreach (float s in new[] { 1f, -1f })
            {
                var net = new GameObject(s > 0 ? "NetRight" : "NetLeft").transform;
                net.SetParent(root, false);
                net.localPosition = new Vector3(89f * s, 0, 0);
                // posts (6 ft apart) and crossbar (4 ft up), the base frame bending back 3.3 ft
                MeshKit.Prim(PrimitiveType.Cylinder, "Post", net, new Vector3(0, 2, 3), new Vector3(0.2f, 2, 0.2f), red);
                MeshKit.Prim(PrimitiveType.Cylinder, "Post", net, new Vector3(0, 2, -3), new Vector3(0.2f, 2, 0.2f), red);
                MeshKit.Prim(PrimitiveType.Cylinder, "Bar", net, new Vector3(0, 4, 0), new Vector3(0.2f, 3, 0.2f), red, Quaternion.Euler(90, 0, 0));
                MeshKit.Prim(PrimitiveType.Cube, "Mesh", net, new Vector3(1.5f * s, 2, 0), new Vector3(3, 4, 6), mesh);
                MeshKit.Prim(PrimitiveType.Cube, "Base", net, new Vector3(1.6f * s, 0.05f, 0), new Vector3(3.3f, 0.1f, 6.2f), Mats.Lit(Color.white));
                // the goal light, on top of the glass behind the net: a red dome on a black housing
                int k = s > 0 ? 1 : 0;
                var lampAt = new Vector3(HL * s + 0.5f * s, 11.5f, 0);
                MeshKit.Prim(PrimitiveType.Cube, "LampBase", root, lampAt + new Vector3(0, 0.35f, 0), new Vector3(1.3f, 0.7f, 1.3f), Mats.Lit(new Color(0.06f, 0.06f, 0.07f), 0.5f));
                goalLamps[k] = Mats.Glow(new Color(0.35f, 0.04f, 0.04f), new Color(0.12f, 0.01f, 0.01f));
                MeshKit.Prim(PrimitiveType.Sphere, "GoalLight", root, lampAt + new Vector3(0, 1.05f, 0), new Vector3(1.1f, 1.1f, 1.1f), goalLamps[k]);
                var glow = new GameObject("GoalGlow").AddComponent<Light>();
                glow.transform.SetParent(root, false);
                glow.transform.localPosition = lampAt + new Vector3(-4f * s, 2f, 0);
                glow.type = LightType.Point; glow.color = new Color(1f, 0.1f, 0.06f); glow.range = 30f; glow.intensity = 0f;
                glow.shadows = LightShadows.None; glow.enabled = false;
                goalGlow[k] = glow;
            }
        }

        void Benches()
        {
            var floor = Mats.Lit(new Color(0.15f, 0.15f, 0.17f));
            var seat = Mats.Lit(new Color(0.1f, 0.1f, 0.12f));
            // the two benches across the rink from the main camera, the penalty boxes and timekeeper on the near side
            foreach (var (x0, x1) in new[] { (-32f, -4f), (4f, 32f) })
            {
                MeshKit.Prim(PrimitiveType.Cube, "BenchFloor", root, new Vector3((x0 + x1) / 2, 0.4f, HW + 4f), new Vector3(x1 - x0, 0.8f, 6.5f), floor);
                MeshKit.Prim(PrimitiveType.Cube, "Bench", root, new Vector3((x0 + x1) / 2, 1.9f, HW + 6.2f), new Vector3(x1 - x0, 0.4f, 1.6f), seat);
            }
            foreach (var (x0, x1) in new[] { (-13f, -4f), (4f, 13f), (-3f, 3f) })
            {
                MeshKit.Prim(PrimitiveType.Cube, "BoxFloor", root, new Vector3((x0 + x1) / 2, 0.4f, -HW - 4f), new Vector3(x1 - x0, 0.8f, 6.5f), floor);
                MeshKit.Prim(PrimitiveType.Cube, "BoxSeat", root, new Vector3((x0 + x1) / 2, 1.9f, -HW - 6.2f), new Vector3(x1 - x0, 0.4f, 1.6f), seat);
            }
            // glass between the boxes and the timekeeper
            foreach (float x in new[] { -13f, -3.5f, 3.5f, 13f })
                MeshKit.Prim(PrimitiveType.Cube, "BoxGlass", root, new Vector3(x, 4.6f, -HW - 4f), new Vector3(0.08f, 7.6f, 6.5f), ClearGlass());
        }

        // --- the bowl ----------------------------------------------------------------------------

        ClubData home;
        void Bowl(ArenaData a, Color homeC, Color homeC2)
        {
            float tight = Mathf.Clamp01(a.intimacy);
            var seatMat = Mats.Lit(Color.Lerp(homeC * 0.55f, new Color(0.12f, 0.12f, 0.14f), 0.35f), 0.25f);
            var concrete = Mats.Lit(new Color(0.22f, 0.22f, 0.24f));
            var fascia = Mats.Lit(new Color(0.06f, 0.06f, 0.07f), 0.5f);
            ribbonIdle = Plates.Strip($"{home.shortName}  {home.shortName}", homeC * 0.85f, Color.white, 512, 32);
            ribbonGoal = Plates.Strip("GOAL  GOAL  GOAL", Color.white, homeC, 512, 32);
            ribbonMat = Mats.Unlit(ribbonIdle, new Color(1.6f, 1.6f, 1.6f, 1));
            ribbonMat.renderQueue = 2000; // drawn with the solid geometry
            var ribbon = ribbonMat;
            var suiteGlass = Mats.Lit(new Color(0.05f, 0.07f, 0.1f), 0.95f, 0.3f);
            float off = 7f - tight * 2f, y = 3.2f;
            int suitesLeft = a.suiteRings;
            bool first = true;
            foreach (var tier in a.tiers)
            {
                if (tier == "gondola" || tier == "bridge") continue; // hung over the bowl, below
                int rows = tier == "lower" ? Mathf.RoundToInt(17 + tight * 6) : tier == "club" ? 8 : Mathf.RoundToInt(18 + (1 - tight) * 6);
                float depth = tier == "upper" ? 2.65f : 2.85f;
                float rise = tier == "lower" ? 1.05f + tight * 0.35f : tier == "club" ? 1.35f : 1.75f + tight * 0.35f;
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
                MeshKit.Obj($"Seats-{tier}", root, MeshKit.Steps(outline, off, y, rows, depth, rise), seatMat);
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
                            if (count++ % 15 != 14 && !(n.y > 0.97f && Mathf.Abs(q.x) < 34f && r < 2))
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

        /// The safety netting above the glass behind each net, up into the stands.
        void Netting()
        {
            var tex = new Texture2D(32, 32, TextureFormat.RGBA32, true) { wrapMode = TextureWrapMode.Repeat };
            for (int y = 0; y < 32; y++) for (int x = 0; x < 32; x++) tex.SetPixel(x, y, (x % 8 == 0 || y % 8 == 0) ? new Color(0.1f, 0.1f, 0.1f, 0.55f) : new Color(0, 0, 0, 0));
            tex.Apply(true, true);
            var mat = Mats.Unlit(tex, Color.white);
            mat.mainTextureScale = new Vector2(60, 6);
            var v = new List<Vector3>(); var uv = new List<Vector2>(); var tri = new List<int>();
            foreach (float s in new[] { 1f, -1f })
            {
                var pts = outline.FindAll(o => o.p.x * s > 62f);
                pts.Sort((p0, p1) => Mathf.Atan2(p0.p.y, p0.p.x * s).CompareTo(Mathf.Atan2(p1.p.y, p1.p.x * s)));
                float u = 0; int start = v.Count;
                for (int i = 0; i < pts.Count; i++)
                {
                    var q = pts[i].p + pts[i].n * 0.4f;
                    if (i > 0) u += Vector2.Distance(pts[i - 1].p, pts[i].p) / 120f;
                    v.Add(new Vector3(q.x, 11.5f, q.y)); uv.Add(new Vector2(u, 0));
                    v.Add(new Vector3(q.x, 30f, q.y)); uv.Add(new Vector2(u, 1));
                    if (i == 0) continue;
                    int b = v.Count - 4;
                    tri.AddRange(new[] { b, b + 1, b + 2, b + 2, b + 1, b + 3, b, b + 2, b + 1, b + 2, b + 3, b + 1 });
                }
            }
            var net = MeshKit.Obj("Netting", root, MeshKit.Build(v, uv, tri), mat, false);
            net.GetComponent<MeshRenderer>().receiveShadows = false;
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
            var dark = Mats.Lit(new Color(0.05f, 0.05f, 0.06f));
            var steel = Mats.Lit(new Color(0.18f, 0.18f, 0.2f), 0.4f, 0.5f);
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
            probe.intensity = 0.9f;
            reflection = probe;
            // a little haze in the rafters
            RenderSettings.fog = true;
            RenderSettings.fogMode = FogMode.ExponentialSquared;
            RenderSettings.fogDensity = 0.0009f;
            RenderSettings.fogColor = new Color(0.07f, 0.075f, 0.09f);
            // the bowl is dim and the ice bright, as in a broadcast
            RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Trilight;
            RenderSettings.ambientSkyColor = new Color(0.1f, 0.1f, 0.12f);
            RenderSettings.ambientEquatorColor = new Color(0.35f, 0.35f, 0.38f);
            RenderSettings.ambientGroundColor = new Color(0.45f, 0.48f, 0.52f);
            var sun = new GameObject("Key").AddComponent<Light>();
            sun.type = LightType.Directional;
            sun.transform.rotation = Quaternion.Euler(80, 20, 0); // the roof lights are overhead: short shadows straight under the players
            sun.intensity = 0.85f;
            sun.color = new Color(1f, 0.98f, 0.95f);
            sun.shadows = LightShadows.Soft;
            sun.shadowStrength = 0.55f;
            var fill = new GameObject("Fill").AddComponent<Light>();
            fill.type = LightType.Directional;
            fill.transform.rotation = Quaternion.Euler(60, 205, 0);
            fill.intensity = 0.35f;
            fill.shadows = LightShadows.None;
            QualitySettings.shadowDistance = 260;
            // the light rig over the ice: four banks angled down on the zones and centre (highlights on the ice and the players' helmets)
            foreach (var at in new[] { new Vector3(-60, 0, -10), new Vector3(60, 0, -10), new Vector3(-20, 0, 18), new Vector3(20, 0, 18) })
            {
                var spot = new GameObject("Bank").AddComponent<Light>();
                spot.transform.SetParent(root, false);
                spot.type = LightType.Spot;
                spot.transform.position = at + Vector3.up * (bowlTop + 18f) - Vector3.forward * 30f;
                spot.transform.LookAt(at);
                spot.spotAngle = 70f; spot.range = bowlTop + 160f;
                spot.intensity = 0.55f; spot.color = new Color(1f, 0.97f, 0.92f);
                spot.shadows = LightShadows.None;
                spot.renderMode = LightRenderMode.ForcePixel;
                spot.cullingMask = ~(1 << Crowd.Layer);
            }
        }
    }
}
