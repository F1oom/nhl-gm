// What the arena's screens show. The scoreboard's big faces show the game itself, filmed by a camera of the arena's own (it only films
// while the viewer can see a scoreboard), with a strip under it: the score, the clock, the period, the shots and any power play. The ribbon
// boards go round between the club, the building's made-up sponsors and the score, and all of it goes wild for a home goal. Pictures are
// painted (Shaders/Paint.shader) only when what they say changes; Shaders/Screen.shader shows them.
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace Nhl3D
{
    public class Screens : MonoBehaviour
    {
        public const float RibbonShape = 32f, VideoShape = 640f / 288f, StripShape = 6.4f; // how many times wider than high each picture is
        public Material ribbon, video, strip, slate;
        public readonly List<Bounds> faces = new List<Bounds>(); // where the scoreboards are
        ClubData home, away; Color homeC, homeC2, awayC; Texture2D homeLogo, awayLogo;
        RenderTexture ribbonRt, videoRt, stripRt, slateRt, goalRt;
        int period = 1, homeGoals, awayGoals, homeShots, awayShots; string clock = "20:00", power = "", powerLeft = "", shown = "", rolled = "";
        Camera feed; Vector3 at, vel; static Letters letters;

        public Material print, slateBig; public RenderTexture fieldArt; RenderTexture eventRt; StadiumData day; // outdoors: the event's name, printed on banners and lit on signs; and the lettering on the grass

        public static Screens Make(Transform root, ClubData home, ClubData away, StadiumData day = null)
        {
            var s = new GameObject("Screens").AddComponent<Screens>(); s.transform.SetParent(root, false); s.home = home; s.away = away; s.day = day;
            s.homeC = Mats.Hex(home.primary, new Color(0.2f, 0.2f, 0.3f)); s.homeC2 = Mats.Hex(home.secondary, Color.white); s.awayC = Mats.Hex(away.primary, Color.grey);
            s.ribbonRt = Rt(2048, 64, true); s.stripRt = Rt(1024, 160, false); s.slateRt = Rt(512, 288, false); s.goalRt = Rt(640, 288, false);
            s.videoRt = new RenderTexture(640, 288, 24, RenderTextureFormat.ARGBHalf) { useMipMap = true, autoGenerateMips = true, filterMode = FilterMode.Trilinear, wrapMode = TextureWrapMode.Clamp };
            Material Mat(Texture t, float bright, float lampsX, float lampsY) { var m = Mats.Own("NHL/Screen"); m.SetTexture("_MainTex", t); m.SetFloat("_Bright", bright); m.SetVector("_Lamps", new Vector4(lampsX, lampsY)); return m; }
            s.ribbon = Mat(s.ribbonRt, 0.95f, 1024, 32); s.strip = Mat(s.stripRt, 1.2f, 512, 80); s.slate = Mat(s.slateRt, 1.0f, 256, 144); s.video = Mat(s.videoRt, 1.1f, 640, 288); s.video.SetFloat("_Video", 1);
            s.feed = new GameObject("ArenaCamera").AddComponent<Camera>(); s.feed.transform.SetParent(s.transform, false); s.feed.enabled = false; s.feed.gameObject.AddComponent<Plain>();
            s.feed.targetTexture = s.videoRt; s.feed.cullingMask = 1 << IceMirror.Layer | 1 << Seen; s.feed.clearFlags = CameraClearFlags.SolidColor; s.feed.backgroundColor = new Color(0.02f, 0.02f, 0.03f); s.feed.nearClipPlane = 1f; s.feed.farClipPlane = 260f; s.feed.fieldOfView = 21f; s.feed.depth = -30; s.feed.allowMSAA = false; s.feed.allowHDR = true;
            if (day != null) { s.eventRt = Rt(1024, 160, false); s.fieldArt = Rt(1024, 512, false); s.print = Mats.Own("NHL/Lit"); s.print.SetTexture("_MainTex", s.eventRt); s.print.SetFloat("_Glossiness", 0.15f); s.slateBig = Mat(s.eventRt, 0.95f, 512, 80); s.Grass(); }
            s.Slates(); return s;
        }
        static RenderTexture Rt(int w, int h, bool repeat) => new RenderTexture(w, h, 0, RenderTextureFormat.ARGB32, RenderTextureReadWrite.sRGB) { useMipMap = true, autoGenerateMips = false, filterMode = FilterMode.Trilinear, anisoLevel = 8, wrapMode = repeat ? TextureWrapMode.Repeat : TextureWrapMode.Clamp };
        public const int Seen = 9; // the layer of what the arena's own camera films besides the men and the boards: the ice and the stands

        public void Crest(bool isHome, Texture2D t) { if (isHome) homeLogo = t; else awayLogo = t; shown = rolled = ""; Slates(); }
        public void Score(int h, int a) { homeGoals = h; awayGoals = a; }
        /// "period|clock|home shots|away shots|the side on a power play|how long it has left"
        public void Tell(string msg)
        {
            var p = msg.Split('|'); if (p.Length < 4) return;
            int.TryParse(p[0], out period); clock = p[1]; int.TryParse(p[2], out homeShots); int.TryParse(p[3], out awayShots); power = p.Length > 4 ? p[4] : ""; powerLeft = p.Length > 5 ? p[5] : "";
        }
        static string Name(int p) => p == 1 ? "1ST" : p == 2 ? "2ND" : p == 3 ? "3RD" : p == 4 ? "OT" : p == 5 ? "SO" : $"{p - 3}OT";

        /// Once a frame. `goal`: the home side has just scored.
        public void Tick(bool goal, Vector3 play, Camera viewer, bool jumped)
        {
            float beat = GoalMoment.Calm ? 0.45f : Mathf.Abs(Mathf.Sin(Time.time * 6f)); // (under two beats a second, and none for anyone who asks for less motion)
            // the ribbon: something new every ten seconds or so
            int turn = (int)(Time.time / 9f) % 6; string say = goal ? "goal" : power == home.tri && turn % 2 == 0 && power != "" ? $"pp|{powerLeft}" : turn == 0 || turn == 3 ? "club" : turn == 2 || turn == 5 ? $"score|{homeGoals}|{awayGoals}|{clock}|{period}|{homeShots}|{awayShots}" : turn == 1 ? "ads" : "ads2";
            if (say != rolled) { rolled = say; Roll(say.Split('|')[0]); }
            ribbon.SetTextureOffset("_MainTex", new Vector2(Mathf.Repeat(Time.time * (goal ? 0.05f : 0.006f), 1f), 0)); ribbon.SetFloat("_Bright", goal ? 0.9f + 0.9f * beat : 0.95f);
            string now = $"{period}|{clock}|{homeShots}|{awayShots}|{power}|{powerLeft}|{homeGoals}|{awayGoals}"; if (now != shown) { shown = now; Strip(); }
            video.SetTexture("_MainTex", goal ? goalRt : videoRt); video.SetFloat("_Video", goal ? 0 : 1); video.SetColor("_Flash", goal ? new Color(1, 1, 1, 0.35f * Mathf.Pow(beat, 6)) : Color.clear);
            // the arena's camera, over the near boards: it films every third frame, and only while there's a screen in sight
            at = jumped ? play : Vector3.SmoothDamp(at, play, ref vel, 0.5f); feed.enabled = false;
            if (goal || Time.frameCount % 3 != 0 || !viewer) return;
            GeometryUtility.CalculateFrustumPlanes(viewer, planes); bool sees = false; foreach (var b in faces) sees |= GeometryUtility.TestPlanesAABB(planes, b);
            if (!sees) return;
            feed.enabled = true; feed.transform.position = new Vector3(Mathf.Clamp(at.x * 0.8f, -80f, 80f), 20f, -ArenaBuilder.HW + 3f); feed.transform.LookAt(new Vector3(at.x, 1f, Mathf.Clamp(at.z, -14f, 20f) + 2f));
            // tilted down until the glass is the top of the picture (the crowd isn't filmed: only the lit seats would show, empty)
            Vector3 from = feed.transform.position, f = feed.transform.forward; float flat = new Vector2(f.x, f.z).magnitude, wall = Mathf.Min((ArenaBuilder.HW - from.z) * flat / Mathf.Max(f.z, 0.05f), (ArenaBuilder.HL - from.x * Mathf.Sign(f.x)) * flat / Mathf.Max(Mathf.Abs(f.x), 0.05f));
            float least = feed.fieldOfView / 2 + Mathf.Atan2(from.y - 9f, wall) * Mathf.Rad2Deg; var e = feed.transform.eulerAngles; if (e.x < least) feed.transform.eulerAngles = new Vector3(least, e.y, 0);
        }
        readonly Plane[] planes = new Plane[6];
        void OnDestroy() { foreach (var r in new[] { ribbonRt, videoRt, stripRt, slateRt, goalRt, eventRt, fieldArt }) if (r) r.Release(); foreach (var m in new[] { ribbon, video, strip, slate, print, slateBig }) if (m) Destroy(m); }

        /// The arena's camera takes a plain picture: no shadows, no mirror in the ice, the lighter models.
        class Plain : MonoBehaviour
        {
            float reach, ready; int lod;
            void OnPreCull() { reach = QualitySettings.shadowDistance; lod = QualitySettings.maximumLODLevel; QualitySettings.shadowDistance = 0; QualitySettings.maximumLODLevel = 1; }
            void OnPreRender() { ready = Shader.GetGlobalFloat("_MirrorReady"); Shader.SetGlobalFloat("_MirrorReady", 0); }
            void OnPostRender() { Shader.SetGlobalFloat("_MirrorReady", ready); QualitySettings.shadowDistance = reach; QualitySettings.maximumLODLevel = lod; }
        }

        // --- the pictures --------------------------------------------------------------------------

        static readonly Color Night = new Color(0.03f, 0.04f, 0.07f), Soft = new Color(0.72f, 0.77f, 0.86f), Amber = new Color(1f, 0.78f, 0.25f);
        /// A colour white lettering reads well on.
        static Color Deep(Color c) { float l = c.grayscale; return l > 0.5f ? c * (0.5f / l) : c; }

        void Strip()
        {
            var p = new Painter(stripRt, Night); const int W = 1024, H = 160;
            for (int s = 0; s < 2; s++)
            {
                bool left = s == 0; var c = left ? awayC : homeC; var logo = left ? awayLogo : homeLogo; float X(float x, float w) => left ? x : W - x - w; // (the visitors on the left)
                p.Box(X(0, 392), 0, 392, H, Deep(c)); p.Box(X(0, 392), H - 40, 392, 40, Color.Lerp(Deep(c), Color.black, 0.45f));
                if (logo) p.Picture(logo, X(12, 132), 4, 132, 132 - 12, Color.white);
                p.Write(left ? away.tri : home.tri, X(156, 130) + 65, 34, 46, 0, Color.white);
                p.Write($"SHOTS {(left ? awayShots : homeShots)}", X(156, 226) + 113, H - 30, 20, 0, Soft);
                p.Write((left ? awayGoals : homeGoals).ToString(), X(292, 100) + 50, 20, 76, 0, Color.white);
            }
            bool pp = power != "";
            p.Write(clock, W / 2, pp ? 14 : 24, pp ? 54 : 62, 0, Color.white); p.Write(Name(period), W / 2, pp ? 80 : 108, pp ? 22 : 30, 0, Amber);
            if (pp) { p.Box(400, H - 44, 224, 44, Amber); p.Write($"PP {power} {powerLeft}", W / 2, H - 33, 22, 0, Color.black); }
            p.Done();
        }

        void Roll(string what)
        {
            const int W = 2048, H = 64; var bg = Deep(homeC); var p = new Painter(ribbonRt, what == "score" ? Night : what == "goal" ? Color.white : bg);
            if (what == "ads" || what == "ads2") { int at0 = home.tri.Length > 0 ? home.tri[0] * 3 + (what == "ads" ? 0 : 4) : 0; for (int i = 0; i < 4; i++) { int k = (at0 + i) % 14; p.Part(Rink.Sponsors, new Rect(k % 2 * 0.5f, 1f - (k / 2 + 1) / 12f, 0.5f, 1f / 12f), i * 512, 0, 512, H); } }
            else if (what == "score")
                for (int i = 0; i < 2; i++)
                {
                    float x = i * 1024; void Side(ClubData c, Color col, Texture2D logo, int goals, float at) { p.Box(x + at, 0, 250, H, Deep(col)); if (logo) p.Picture(logo, x + at + 8, 3, 58, 58, Color.white); p.Write(c.tri, x + at + 125, 16, 32, 0, Color.white); p.Write(goals.ToString(), x + at + 218, 14, 36, 0, Color.white); }
                    Side(away, awayC, awayLogo, awayGoals, 0); Side(home, homeC, homeLogo, homeGoals, 258);
                    p.Write($"{Name(period)}  {clock}", x + 632, 17, 30, 0, Amber); p.Write($"SHOTS {awayShots}-{homeShots}", x + 888, 20, 24, 0, Soft, 210);
                }
            else
            {
                string text = what == "goal" ? "GOAL!" : what == "pp" ? "POWER PLAY" : home.shortName; var ink = what == "goal" ? bg : Color.white; int n = what == "goal" ? 6 : 4; float w = W / (float)n;
                for (int i = 0; i < n; i++) { float x = i * w; if (homeLogo) p.Picture(homeLogo, x + 10, 3, 58, 58, Color.white); p.Write(text, x + 40 + w / 2, 14, 36, 0, ink, w - 110); if (what == "club") p.Box(x, 0, 6, H, Color.Lerp(homeC2, bg, 0.2f)); }
            }
            p.Done();
        }

        /// The event's name between the two clubs' crests, on a club-coloured board.
        void Event()
        {
            const int W = 1024, H = 160; Color a = Deep(homeC), b = Deep(awayC); var p = new Painter(eventRt, Night); p.Slant(-40, 0, 230, H, 44, a); p.Slant(W - 190, 0, 260, H, 44, b); p.Box(0, 0, W, 6, Color.white); p.Box(0, H - 6, W, 6, Color.white);
            if (homeLogo) p.Picture(homeLogo, 18, 14, 140, 132, Color.white); if (awayLogo) p.Picture(awayLogo, W - 158, 14, 140, 132, Color.white);
            string t = day.title; if (day.year != "" && t.StartsWith(day.year + " ")) t = t.Substring(day.year.Length + 1); p.Write(t, W / 2, 34, 56, 0, Color.white, 620); p.Write($"{day.year}  {day.name}", W / 2, 108, 24, 0, Amber, 600); p.Done();
        }
        /// White on black, a quarter of the picture each (Shaders/Field.shader): the yard numbers, the club, the event, its year.
        void Grass()
        {
            var p = new Painter(fieldArt, Color.black); for (int i = 0; i < 5; i++) p.Write($"{(i + 1) * 10}", (i + 0.5f) * 204.8f, 14, 100, 0, Color.white, 170); p.Write(home.shortName, 512, 128 + 14, 100, 0, Color.white, 990); p.Write(day.title, 512, 256 + 20, 88, 0, Color.white, 990); p.Write(day.year, 512, 384 + 20, 88, 0, Color.white, 990); p.Done();
        }

        void Slates()
        {
            if (day != null) Event();
            var bg = Deep(homeC); foreach (bool goal in new[] { false, true })
            {
                var rt = goal ? goalRt : slateRt; int W = rt.width, H = rt.height; var p = new Painter(rt, Color.Lerp(bg, Color.black, 0.25f));
                for (int i = -1; i < 6; i++) p.Slant(i * W / 4f, 0, W / 8f, H, H * 0.4f, bg);
                if (goal) { if (homeLogo) { p.Picture(homeLogo, 20, 56, 176, 176, Color.white); } p.Write("GOAL!", 420, 92, 104, 0, Color.white, 400); }
                else if (homeLogo) p.Picture(homeLogo, W / 2 - 125, H / 2 - 125, 250, 250, Color.white); else p.Write(home.shortName, W / 2, H / 2 - 30, 60, 0, Color.white, W - 60);
                p.Done();
            }
        }

        class Letters { public string chars = ""; public float row, cap, @base, width, height; public float[] x, y, w; [System.NonSerialized] public Texture2D tex; }

        /// Paints one picture: measured in its own pixels, from the top left.
        class Painter
        {
            static Material mat; static readonly List<Mesh> pool = new List<Mesh>();
            readonly RenderTexture rt; readonly Color clear; readonly List<(Texture t, List<Vector3> v, List<Vector2> uv, List<Color> c)> layers = new List<(Texture, List<Vector3>, List<Vector2>, List<Color>)>();
            public Painter(RenderTexture rt, Color clear)
            {
                this.rt = rt; this.clear = clear; if (!mat) mat = Mats.Own("Hidden/NHL/Paint");
                if (letters == null) { letters = JsonUtility.FromJson<Letters>(Resources.Load<TextAsset>("Rink/letters").text); }
                if (!letters.tex) { var t = new Texture2D(2, 2, TextureFormat.RGBA32, true) { wrapMode = TextureWrapMode.Clamp, filterMode = FilterMode.Trilinear }; t.LoadImage(Resources.Load<TextAsset>("Rink/lettering").bytes, true); letters.tex = t; }
            }
            void Four(Texture t, Rect uv, Vector2 a, Vector2 b, Vector2 d, Vector2 e, Color c) // bottom left, bottom right, top left, top right
            {
                if (layers.Count == 0 || layers[layers.Count - 1].t != t) layers.Add((t, new List<Vector3>(), new List<Vector2>(), new List<Color>()));
                var l = layers[layers.Count - 1]; c = c.linear; foreach (var q in new[] { a, b, d, e }) { l.v.Add(new Vector3(q.x / rt.width, 1f - q.y / rt.height, 0)); l.c.Add(c); }
                l.uv.Add(new Vector2(uv.xMin, uv.yMin)); l.uv.Add(new Vector2(uv.xMax, uv.yMin)); l.uv.Add(new Vector2(uv.xMin, uv.yMax)); l.uv.Add(new Vector2(uv.xMax, uv.yMax));
            }
            static readonly Rect All = new Rect(0, 0, 1, 1);
            public void Part(Texture t, Rect uv, float x, float y, float w, float h, Color? c = null) => Four(t, uv, new Vector2(x, y + h), new Vector2(x + w, y + h), new Vector2(x, y), new Vector2(x + w, y), c ?? Color.white);
            public void Box(float x, float y, float w, float h, Color c) => Part(Texture2D.whiteTexture, All, x, y, w, h, c);
            public void Slant(float x, float y, float w, float h, float lean, Color c) => Four(Texture2D.whiteTexture, All, new Vector2(x, y + h), new Vector2(x + w, y + h), new Vector2(x + lean, y), new Vector2(x + w + lean, y), c);
            /// A picture as big as fits, keeping its shape.
            public void Picture(Texture t, float x, float y, float w, float h, Color c) { float k = Mathf.Min(w / t.width, h / t.height), pw = t.width * k, ph = t.height * k; Part(t, All, x + (w - pw) / 2, y + (h - ph) / 2, pw, ph, c); }
            /// A line of capitals `cap` pixels high from `y` down, about x (align 0), from it (1) or up to it (-1); narrowed to fit `most`.
            public void Write(string text, float x, float y, float cap, int align, Color c, float most = 0)
            {
                var L = letters; float k = cap / L.cap, wide = 0; var sb = new System.Text.StringBuilder();
                foreach (var ch in (text ?? "").Normalize(System.Text.NormalizationForm.FormD)) { char u = char.ToUpperInvariant(ch); if (u == ' ' || L.chars.IndexOf(u) >= 0) sb.Append(u); }
                foreach (var ch in sb.ToString()) wide += (ch == ' ' ? 26 : L.w[L.chars.IndexOf(ch)]) * k;
                float sx = most > 0 && wide > most ? most / wide : 1; wide *= sx; float at = align == 0 ? x - wide / 2 : align < 0 ? x - wide : x, top = y - (L.@base - L.cap) * k;
                foreach (var ch in sb.ToString())
                {
                    if (ch == ' ') { at += 26 * k * sx; continue; }
                    int i = L.chars.IndexOf(ch); const float M = 4; Part(L.tex, new Rect((L.x[i] - M) / L.width, 1f - (L.y[i] + L.row) / L.height, (L.w[i] + 2 * M) / L.width, L.row / L.height), at - M * k * sx, top, (L.w[i] + 2 * M) * k * sx, L.row * k, c); at += L.w[i] * k * sx;
                }
            }
            public void Done()
            {
                var cb = new CommandBuffer { name = "Paint" }; cb.SetRenderTarget(rt); cb.ClearRenderTarget(false, true, clear.linear); int n = 0; var pb = new MaterialPropertyBlock();
                foreach (var (t, v, uv, c) in layers)
                {
                    if (pool.Count <= n) pool.Add(new Mesh()); var m = pool[n]; if (!m) m = pool[n] = new Mesh(); n++; m.Clear(); var tri = new List<int>(); for (int i = 0; i < v.Count; i += 4) tri.AddRange(new[] { i, i + 2, i + 1, i + 2, i + 3, i + 1 });
                    m.SetVertices(v); m.SetUVs(0, uv); m.SetColors(c); m.SetTriangles(tri, 0); pb.SetTexture("_MainTex", t); pb.SetFloat("_Letters", t == letters.tex ? 1 : 0); cb.DrawMesh(m, Matrix4x4.identity, mat, 0, 0, pb);
                }
                Graphics.ExecuteCommandBuffer(cb); cb.Release(); rt.GenerateMips();
            }
        }
    }
}
