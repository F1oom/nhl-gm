// The bridge to the app (the GameObject is named "Bridge"; the app calls these through
// unityInstance.SendMessage):
//   LoadMatch(json)   the arena, both clubs and who's who: builds the scene
//   PushFrames(json)  the next chunk of the position timeline
//   SetBoard("period|clock|home shots|away shots|power play|time left")  what the arena's own scoreboard says (Screens.cs)
//   SetClock("t|speed|paused|through")  where the app's playback is: game-second, game-seconds per real second, paused (0/1), how far through the period (0-1), and which period
//   SetCamera(mode)   broadcast, director or ice
//   Hold(kind)        play is held on a goal ("goal"), or goes on (""). (The goal light and the building's show see to themselves: GoalMoment.cs)
//   Calm("1" or "0")  the viewer's system asks for less motion: no flashing, sweeping or sparkling after a goal
//   Replay(json)      replays to play at set times on the show's clock (a goal's, a period's highlights)
//   Rewind("")        forget the timeline and the replays, for another stretch of them (the highlights: one moment to another), in the same building
//   Photo(msg)        photo mode: a camera of your own while play's stopped, and the picture it takes (CameraRig.Photo)
//   Audit(msg)        for scripts/visual's pictures and timings only; the app never calls it
// It tells the app it's ready through the NhlReady() plugin (Plugins/WebGL/Bridge.jslib).
using System.Collections.Generic;
using System.Runtime.InteropServices;
using UnityEngine;

namespace Nhl3D
{
    public class Bridge : MonoBehaviour
    {
#if UNITY_WEBGL && !UNITY_EDITOR
        [DllImport("__Internal")] static extern void NhlReady();
        [DllImport("__Internal")] static extern void NhlLog(string msg);
        [DllImport("__Internal")] static extern void NhlPicture(byte[] jpg, int length);
#else
        static void NhlReady() { }
        static void NhlPicture(byte[] jpg, int length) { }
        static void NhlLog(string msg) { Debug.Log(msg); }
#endif

        MatchSetup setup;
        readonly Timeline timeline = new Timeline(); Soon[] soon = new Soon[0], later = new Soon[0];
        readonly PuckOnBlade onBlade = new PuckOnBlade();
        readonly List<RoleData> roles = new List<RoleData>();
        PlayerView[] players = new PlayerView[0];
        Texture homeLogo, awayLogo;
        Pose[] poses = new Pose[0];
        Transform world, puck;
        int fedTo; float fedFor; // whoever's about to hit a one-timer, and how long the camera stays with him
        TrailRenderer puckTrail; Vector3 lastPuck; // a streak behind a shot or a hard pass, so you can follow it
        CameraRig rig;
        Crowd crowd; readonly CrowdMood mood = new CrowdMood(); float through = 0.35f; int period = 1;
        ArenaBuilder arena;
        float clock, speed = 1f, synced, syncedAt, prevClock; bool paused = true;
        string hold = "";
        Font font;
        Color homeC, homeC2, awayC, awayC2;
        int homeGoals, awayGoals;
        float homeCheerUntil, awayCheerUntil; // real time: the building after a goal
        float fightUntil; // real time: the whole building on its feet for a fight
        GoalMoment moment; StanleyCup cup; Snow snow; Twine twine; float puckWas; int shooter = -1; readonly List<(float from, int id)> goals = new List<(float, int)>(); // the lights and the show for a goal, the snow off the skates, the nets' give
        readonly Dictionary<int, Vector2> going = new Dictionary<int, Vector2>(); // how fast each man was going a moment ago
        readonly Benches benches = new Benches(); // everybody who isn't on the ice
        readonly Boxes boxes = new Boxes(); readonly HashSet<int> boxed = new HashSet<int>(), sat = new HashSet<int>(), gone = new HashSet<int>(); // the penalty boxes, and who's there or on his way; who the timeline has sat there; who's been thrown out
        float[] due = new float[0]; Vector2[] door = new Vector2[0]; Benches.Spot[] spots = new Benches.Spot[0];
        readonly List<(ReplayClip c, Timeline tl)> replays = new List<(ReplayClip, Timeline)>();
        bool wasReplay; int cupWas;
        // the puck carrier's name tag (drawn on screen under his skates) and a ring on the ice around him
        readonly Dictionary<int, Texture2D> tags = new Dictionary<int, Texture2D>();
        int tagRole = -1; float tagAlpha; Vector3 tagFeet;
        Transform ring; Material ringMat;

        void Start()
        {
            Application.targetFrameRate = 60;
#if UNITY_WEBGL && !UNITY_EDITOR
            WebGLInput.captureAllKeyboardInput = false; // the keys are the app's: this scene reads none, and by default Unity takes every one from the whole page
#endif
            font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            rig = new GameObject("Camera").AddComponent<CameraRig>();
            // no app yet (a standalone build): a demo arena so there's something to look at
            if (Application.isEditor || Application.absoluteURL.Contains("demo")) LoadMatch(JsonUtility.ToJson(new MatchSetup()));
            NhlReady();
        }

        public void LoadMatch(string json)
        {
            setup = JsonUtility.FromJson<MatchSetup>(json);
            if (world) { Destroy(world.gameObject); StartCoroutine(Tidy()); }
            world = new GameObject("World").transform;
            timeline.Clear(); roles.Clear(); players = new PlayerView[0]; poses = new Pose[0];
            replays.Clear(); wasReplay = false; rig.director.Clear(); rig.fade.Clear(); rig.men.Clear();
            foreach (var tg in tags.Values) if (tg) Destroy(tg);
            tags.Clear(); tagRole = -1; tagAlpha = 0;
            homeLogo = awayLogo = null; dressing++;
            StartCoroutine(Logos()); StartCoroutine(Kits());
            homeC = Mats.Hex(setup.home.primary, new Color(0.15f, 0.2f, 0.45f)); homeC2 = Mats.Hex(setup.home.secondary, Color.white);
            awayC = Mats.Hex(setup.away.primary, new Color(0.6f, 0.1f, 0.1f)); awayC2 = Mats.Hex(setup.away.secondary, Color.white);
            arena = new ArenaBuilder();
            arena.Build(setup.arena, setup.home, setup.away, this).SetParent(world, true);
            crowd = new GameObject("Crowd").AddComponent<Crowd>();
            crowd.transform.SetParent(world, false);
            var staff = arena.rink.Staff(); staff.AddRange(arena.ushers); crowd.bowl = arena.bowl; crowd.cold = setup.arena.stadium.Is ? setup.arena.stadium.roof == "closed" ? 0.12f : setup.arena.stadium.cold : -1f;
            KitData hk = setup.home.kit, ak = setup.away.kit; // (what the fans have on that isn't a jersey is in the colours of their club's home one)
            crowd.Jerseys(setup.wear, setup.roles);
            crowd.Fill(arena.seats, staff, setup.arena.capacity, Mats.Hex(hk.fans, homeC), Mats.Hex(hk.fans2, homeC2), Mats.Hex(ak.fans, awayC), Mats.Hex(ak.fans2, awayC2));
            crowd.viewer = rig.Cam; crowd.mood = mood;
            if (!rig.GetComponent<IceMirror>()) rig.gameObject.AddComponent<IceMirror>();
            new GameObject("Contacts").AddComponent<Contact>().transform.SetParent(world, false);
            rig.stands = arena.stadium?.Close(); rig.blimp = arena.stadium != null && setup.arena.stadium.roof == "open" ? 400f : 0f; rig.camHeight = setup.arena.camHeight; rig.camBack = setup.arena.camBack;
            snow = Snow.Make(world); twine = new Twine(arena.rink.twine); going.Clear(); goals.Clear(); shooter = -1;
            moment = GoalMoment.Make(world, arena, setup.arena.stadium, snow, homeC, homeC2); cup = StanleyCup.Make(world, homeC, homeC2); ModelSkater.Ceremony = ModelSkater.CupOut = ModelSkater.CupStands = false;
            ringMat = Mats.Unlit(Plates.Ring(), Color.white);
            ring = MeshKit.Prim(PrimitiveType.Quad, "CarrierRing", world, new Vector3(0, 0.06f, 0), new Vector3(5.2f, 5.2f, 1f), ringMat, Quaternion.Euler(90, 0, 0)).transform;
            ring.gameObject.SetActive(false);
            puck = MeshKit.Prim(PrimitiveType.Cylinder, "Puck", world, new Vector3(0, 0.08f, 0), new Vector3(0.25f, 0.04f, 0.25f), Mats.Lit(new Color(0.03f, 0.03f, 0.03f), 0.5f)).transform;
            IceMirror.Show(puck.gameObject);
            puckTrail = PuckTrail(world);
            AddRoles(setup.roles);
            Scoreboard();
            StartCoroutine(RenderReflection());
            foreach (var (what, at, face, size) in Landmarks.Where) NhlLog($"3D has {what}|{at.x:F1}|{at.y:F1}|{at.z:F1}|{face.x:F2}|{face.z:F2}|{size:F0}");
            NhlLog($"3D: {setup.arena.name}, {arena.seats.Count} seats, {crowd.Count} fans");
        }

        /// One engine serves every game, so what the last one made (its arena's meshes, both clubs' kits and logos) has to go:
        /// Unity keeps whatever was made in code until it's told to look for what nothing uses any more.
        System.Collections.IEnumerator Tidy()
        {
            yield return null; // (Destroy waits for the end of the frame)
            yield return Resources.UnloadUnusedAssets();
        }

        /// Both clubs' logos, for the crests on the jerseys.
        System.Collections.IEnumerator Logos()
        {
            foreach (var home in new[] { true, false })
            {
                var url = home ? setup.home.logo : setup.away.logo;
                if (string.IsNullOrEmpty(url)) continue;
                using var req = UnityEngine.Networking.UnityWebRequestTexture.GetTexture(url);
                yield return req.SendWebRequest();
                if (req.result != UnityEngine.Networking.UnityWebRequest.Result.Success) continue;
                var tex = Mats.Mipped(UnityEngine.Networking.DownloadHandlerTexture.GetContent(req));
                if (home) homeLogo = tex; else awayLogo = tex;
                arena.screens.Crest(home, tex);
            }
        }

        readonly Texture[] sheets = new Texture[2], crests = new Texture[2]; int dressing; // (home and away; which match or change of uniform they're for)
        /// Both clubs' uniforms: the cloth and the crest, on everybody there.
        System.Collections.IEnumerator Kits()
        {
            int mine = dressing; System.Array.Clear(sheets, 0, 2); System.Array.Clear(crests, 0, 2);
            for (int k = 0; k < 4; k++)
            {
                bool home = k % 2 == 0, cloth = k < 2; var kit = home ? setup.home.kit : setup.away.kit; var url = cloth ? kit.sheet : kit.crest;
                if (string.IsNullOrEmpty(url)) continue;
                using var req = UnityEngine.Networking.UnityWebRequestTexture.GetTexture(url);
                yield return req.SendWebRequest();
                if (mine != dressing) yield break;
                if (req.result != UnityEngine.Networking.UnityWebRequest.Result.Success) continue;
                var got = UnityEngine.Networking.DownloadHandlerTexture.GetContent(req);
                if (cloth) sheets[k % 2] = Mats.Sheet(got); else crests[k % 2] = Mats.Mipped(got);
                for (int i = 0; i < players.Length; i++) if (players[i] && i < roles.Count && roles[i].team == (home ? "home" : "away")) players[i].Wear(sheets[k % 2], crests[k % 2]);
            }
            NhlLog("3D: dressed");
        }

        /// The picture of the jerseys in the stands (the fans wear plain ones in the clubs' colours until it comes).
        public void Stands(string url) { if (crowd && !string.IsNullOrEmpty(url)) StartCoroutine(Fans(url, crowd)); }
        System.Collections.IEnumerator Fans(string url, Crowd who)
        {
            using var req = UnityEngine.Networking.UnityWebRequestTexture.GetTexture(url);
            yield return req.SendWebRequest();
            if (who && req.result == UnityEngine.Networking.UnityWebRequest.Result.Success) { who.Wear(Mats.Sheet(UnityEngine.Networking.DownloadHandlerTexture.GetContent(req))); NhlLog("3D: the fans are dressed"); }
        }

        /// The clubs change what they're wearing (KitPair).
        public void Dress(string json)
        {
            if (setup == null) return;
            var to = JsonUtility.FromJson<KitPair>(json); setup.home.kit = to.home; setup.away.kit = to.away; dressing++;
            for (int i = 0; i < players.Length; i++) if (players[i] && i < roles.Count && roles[i].team != "ref") players[i].Change(roles[i].team == "home" ? to.home : to.away);
            StartCoroutine(Kits()); StartCoroutine(Tidy());
        }

        System.Collections.IEnumerator RenderReflection()
        {
            yield return null; yield return new WaitForSeconds(1.5f); // after the logo has loaded
            if (arena?.reflection == null) yield break;
            crowd.everyone = true; // (the ice mirrors all sides of the bowl, not only the one the camera sees)
            yield return null;
            arena.reflection.RenderProbe();
            yield return null;
            crowd.everyone = false;
        }

        /// In the cold you can see them breathe.
        void Breath(Vector2 at, float heading, float high, Vector2 vel, float dt)
        {
            float cold = setup.arena.stadium.cold; if (cold < 0.45f || setup.arena.stadium.roof == "closed" || Random.value > dt * 0.55f) return; var way = new Vector3(Mathf.Cos(heading * Mathf.Deg2Rad), 0, Mathf.Sin(heading * Mathf.Deg2Rad)); var from = new Vector3(at.x, high, at.y) + way * 0.9f;
            for (int i = 0; i < 3; i++) snow.Smoke(from + Random.insideUnitSphere * 0.08f, new Vector3(vel.x, 0, vel.y) * 0.75f + way * Random.Range(1f, 2.4f) + Vector3.up * 0.3f, Random.Range(0.14f, 0.24f), 0.16f * cold, Random.Range(0.6f, 1.1f), false);
        }

        void AddRoles(RoleData[] add)
        {
            if (add == null) return;
            foreach (var r in add) roles.Add(r);
            if (players.Length >= roles.Count) return;
            var next = new PlayerView[roles.Count];
            players.CopyTo(next, 0);
            for (int i = players.Length; i < roles.Count; i++)
            {
                var r = roles[i];
                bool home = r.team == "home";
                Color jersey, trim, pants, helmet;
                if (r.team == "ref") { jersey = new Color(0.92f, 0.92f, 0.92f); trim = Color.black; pants = Color.black; helmet = Color.black; }
                // home clubs wear their dark jerseys, visitors white
                else if (home) { jersey = homeC; trim = homeC2; pants = homeC * 0.4f; helmet = homeC; }
                else { jersey = new Color(0.95f, 0.95f, 0.95f); trim = awayC; pants = awayC * 0.45f; helmet = awayC; }
                // the Blender-made players if they're in the build; the procedural figures if not
                PlayerView view = ModelSkater.TryMake(world, r, home, home ? homeC : awayC, home ? homeC2 : awayC2, font, home ? setup.home.kit : setup.away.kit);
                if (view == null) view = Skater.Make(world, r, jersey, trim, pants, helmet, font);
                else if (r.team != "ref") view.Wear(sheets[home ? 0 : 1], crests[home ? 0 : 1]);
                next[i] = view;
                IceMirror.Show(view.gameObject);
                next[i].gameObject.SetActive(false);
            }
            players = rig.views = next;
            poses = new Pose[roles.Count];
        }

        public void PushFrames(string json)
        {
            var chunk = JsonUtility.FromJson<FrameChunk>(json);
            AddRoles(chunk.roles);
            timeline.Add(chunk.frames);
        }

        public void SetClock(string msg)
        {
            var parts = msg.Split('|');
            if (parts.Length < 3) return;
            float t = float.Parse(parts[0], System.Globalization.CultureInfo.InvariantCulture);
            speed = float.Parse(parts[1], System.Globalization.CultureInfo.InvariantCulture);
            paused = parts[2] == "1";
            if (parts.Length > 3 && arena != null) arena.rink.wear.Through(float.Parse(parts[3], System.Globalization.CultureInfo.InvariantCulture));
            if (parts.Length > 3) float.TryParse(parts[3], System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out through);
            if (parts.Length > 4) int.TryParse(parts[4], out period);
            synced = t; syncedAt = Time.time;
            if (Mathf.Abs(t - clock) > 1.5f) clock = t; // far off (a seek, a new period): jump
        }

        bool filmedReplay; // the arena's own camera cuts when a replay starts or ends
        public void SetBoard(string msg) { if (arena != null) arena.screens.Tell(msg); }

        public void SetCamera(string mode) { rig.mode = mode; }

        public void Rewind(string _)
        {
            timeline.Clear(); replays.Clear(); rig.director.Clear(); goals.Clear(); shooter = -1; wasReplay = false; tagRole = -1; tagAlpha = 0f;
            foreach (var s in players) if (s) s.Snap();
            puckTrail.Clear(); rig.Snap(); twine.Snap(); moment.Snap(); snow.Clear(); going.Clear(); onBlade.Snap(); apart.Snap(); benches.Snap(); boxes.Snap();
        }

        /// Photo mode: "on" and "off"; "orbit|x|y", "pan|x|y", "dolly|times" and "lens|degrees" move the camera; "take|wide" takes the picture, that many dots across.
        public void Photo(string msg)
        {
            var a = msg.Split('|'); if (a[0] == "take") { StartCoroutine(Picture((int)float.Parse(a[1], System.Globalization.CultureInfo.InvariantCulture))); return; }
            rig.Photo(a[0], a.Length > 1 ? float.Parse(a[1], System.Globalization.CultureInfo.InvariantCulture) : 0f, a.Length > 2 ? float.Parse(a[2], System.Globalization.CultureInfo.InvariantCulture) : 0f);
        }
        System.Collections.IEnumerator Picture(int wide)
        {
            yield return new WaitForEndOfFrame();
            int high = Mathf.Max(16, Mathf.RoundToInt(wide * (float)Screen.height / Screen.width));
            var rt = new RenderTexture(wide, high, 24, RenderTextureFormat.ARGB32) { antiAliasing = 4 }; var was = rig.Cam.targetTexture; var on = RenderTexture.active;
            rig.Cam.targetTexture = rt; rig.Cam.Render(); rig.Cam.targetTexture = was;
            var flat = RenderTexture.GetTemporary(wide, high, 0, RenderTextureFormat.ARGB32); Graphics.Blit(rt, flat); RenderTexture.active = flat;
            var tex = new Texture2D(wide, high, TextureFormat.RGB24, false); tex.ReadPixels(new Rect(0, 0, wide, high), 0, 0); tex.Apply(false);
            RenderTexture.active = on; RenderTexture.ReleaseTemporary(flat); rt.Release(); Destroy(rt);
            var jpg = tex.EncodeToJPG(94); Destroy(tex); NhlPicture(jpg, jpg.Length);
        }

        bool lineup;
        float auditStop = -1f; // the audit's stopping point on the show's clock (-1: none)

        /// The audit's controls: "cam|x|y|z|tx|ty|tz|fov" holds the camera there and "cam" lets it go; "step|s" makes every
        /// frame s seconds long, so each run draws the same pictures (0: real time); "until|t" stops the clock dead at t and
        /// logs it; "lineup|1" stands everybody at centre ice while there's no play (to look at the uniforms); "fps|n" sets the frame cap (-1: none); "off|what" leaves something out, to time what it costs.
        public void Audit(string msg)
        {
            var a = msg.Split('|');
            float F(int i) => float.Parse(a[i], System.Globalization.CultureInfo.InvariantCulture);
            if (a[0] == "cam") { rig.held = a.Length >= 8; if (rig.held) { rig.heldPos = new Vector3(F(1), F(2), F(3)); rig.heldLook = new Vector3(F(4), F(5), F(6)); rig.heldFov = F(7); } else rig.Snap(); }
            else if (a[0] == "step") Time.captureDeltaTime = F(1);
            else if (a[0] == "until") auditStop = F(1);
            else if (a[0] == "watch") watching = a[1] == "1";
            else if (a[0] == "lineup") lineup = a[1] == "1";
            else if (a[0] == "fps") Application.targetFrameRate = (int)F(1);
            else if (a[0] == "lod" && crowd) { crowd.full = F(1); crowd.lighter = F(2); }
            else if (a[0] == "off" && world)
            {
                if (a[1] == "players") { foreach (var p in players) if (p) foreach (var r in p.GetComponentsInChildren<Renderer>(true)) r.enabled = false; }
                else if (a[1] == "crowd") crowd.enabled = false;
                else if (a[1] == "mirror") rig.GetComponent<IceMirror>().on = false;
                else if (a[1] == "post") rig.GetComponent<PostFX>().enabled = false;
                else if (a[1] == "shadows") foreach (var l in FindObjectsByType<Light>()) l.shadows = LightShadows.None;
            }
        }

        /// The stoppages coming up, for the director to plan his shots (Director.cs).
        public void Stops(string json) { foreach (var s in JsonUtility.FromJson<StopSet>(json).stops) { rig.director.Plan(s); if (s.cause == "goal" && s.who != null && s.who.Length > 0) goals.Add((s.from, s.who[0])); } }

        /// The wipe into and out of each replay (one long one across the gap between two).
        void Wipes()
        {
            ReplayClip near = null; float k = 0, best = 9f; float pace = Mathf.Max(1f, speed), lead = Wipe.Lead * pace;
            foreach (var (c, _) in replays) foreach (float edge in new[] { c.from, c.to }) { float d = (clock - edge) / lead; if (Mathf.Abs(d) < Mathf.Abs(best)) { best = d; near = c; k = d; } }
            // the gap between two highlights is shorter than a wipe out and a wipe in: it stays across
            if (near != null) foreach (var (c, _) in replays) foreach (var (e, _) in replays) if (c.to <= clock && clock <= e.from && e.from - c.to < lead * 2.2f) { near = e; best = k = 0; }
            if (near == null || Mathf.Abs(best) >= 1f) { if (wipe) wipe.enabled = false; return; }
            if (!wipe) wipe = rig.gameObject.AddComponent<Wipe>();
            bool home = near.team != "away"; wipe.Show(k, home ? homeC : awayC, home ? homeC2 : awayC2, home ? homeLogo : awayLogo);
        }
        Wipe wipe; int wasAngle;

        bool watching;
        /// For scripts/visual/camera.mjs: where the camera is each frame, where the puck is in its picture, how much of the picture
        /// the biggest man fills, and whether a man much nearer the camera hides the puck.
        void Watch(float t, bool replay)
        {
            var c = rig.Cam; var v = c.WorldToViewportPoint(puck.position); var p = c.transform.position; var e = c.transform.eulerAngles; float most = 0; bool hid = false;
            for (int i = 0; i < players.Length; i++)
            {
                if (!poses[i].present || players[i] == null || rig.Unseen(i)) continue;
                var at = new Vector3(poses[i].pos.x, 0, poses[i].pos.y); var lo = c.WorldToViewportPoint(at); var hi = c.WorldToViewportPoint(at + Vector3.up * 6.2f); if (hi.z < 0.5f) continue;
                float w = 1.2f / (hi.z * Mathf.Tan(c.fieldOfView * 0.5f * Mathf.Deg2Rad) * c.aspect) / 2f, x0 = Mathf.Clamp01(hi.x - w), x1 = Mathf.Clamp01(hi.x + w), y0 = lo.z < 0.1f ? 0 : Mathf.Clamp01(lo.y), y1 = Mathf.Clamp01(hi.y);
                most = Mathf.Max(most, (x1 - x0) * Mathf.Max(0, y1 - y0)); hid |= hi.z < v.z * 0.6f && v.x > x0 && v.x < x1 && v.y > y0 && v.y < y1;
            }
            NhlLog(string.Format(System.Globalization.CultureInfo.InvariantCulture, "CAM {0:F3} {1:F4} {2:F3} {3:F3} {4:F4} {5:F3} {6:F3} {7:F3} {8:F3} {9:F3} {10} {11}", t, p.x, p.y, p.z, Mathf.DeltaAngle(0, e.y), Mathf.DeltaAngle(0, e.x), c.fieldOfView, v.z > 0 ? v.x : -9, v.y, most, hid ? 1 : 0, replay ? 1 : 0));
        }

        public void Replay(string json)
        {
            var set = JsonUtility.FromJson<ReplaySet>(json);
            foreach (var c in set.clips)
            {
                if (c.frames == null || c.frames.Length == 0) continue;
                var tl = new Timeline(); tl.Add(c.frames);
                replays.Add((c, tl));
            }
        }

        public void Hold(string kind) { hold = kind; }
        public void Calm(string on) { GoalMoment.Calm = on == "1"; }

        /// Snow off a man's blades: more the harder he turns or pushes off, and none when he's gliding.
        void Cuts(int who, Vector2 at, Vector2 vel, float gameDt)
        {
            if (gameDt < 1e-4f) return; float ease = 1f - Mathf.Exp(-gameDt * 9f); if (!going.TryGetValue(who, out var old)) { going[who] = vel; return; }
            var push = (vel - old) * 9f; going[who] = Vector2.Lerp(old, vel, ease); float pull = push.magnitude;
            if (vel.sqrMagnitude > 49f && pull > 16f && pull < 120f) snow.Carve(at, vel, push / pull, Mathf.InverseLerp(16f, 42f, pull) * Mathf.InverseLerp(7f, 20f, vel.magnitude));
        }

        public void SetScore(string msg)
        {
            var parts = msg.Split('|');
            if (parts.Length >= 2) { int.TryParse(parts[0], out homeGoals); int.TryParse(parts[1], out awayGoals); Scoreboard(); }
        }

        void Scoreboard()
        {
            if (arena == null) return;
            arena.screens.Score(homeGoals, awayGoals);
        }

        float gameDtPeek(float now) => Mathf.Max(0f, now - prevClock);

        /// A thin dark streak that trails the puck for a fifth of a second.
        static TrailRenderer PuckTrail(Transform parent)
        {
            var go = new GameObject("PuckTrail");
            go.transform.SetParent(parent, false);
            var tr = go.AddComponent<TrailRenderer>();
            tr.time = 0.2f; tr.minVertexDistance = 0.3f; tr.emitting = false;
            tr.widthCurve = new AnimationCurve(new Keyframe(0, 0.32f), new Keyframe(1, 0.02f));
            tr.textureMode = LineTextureMode.Stretch;
            tr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off; tr.receiveShadows = false;
            tr.alignment = LineAlignment.View;
            // fading from the puck back along the streak
            var tex = new Texture2D(64, 2, TextureFormat.RGBA32, false) { wrapMode = TextureWrapMode.Clamp };
            for (int x = 0; x < 64; x++) { float a = Mathf.Pow(1f - x / 63f, 1.6f) * 0.7f; tex.SetPixel(x, 0, new Color(1, 1, 1, a)); tex.SetPixel(x, 1, new Color(1, 1, 1, a)); }
            tex.Apply();
            tr.material = Mats.Unlit(tex, new Color(0.08f, 0.09f, 0.11f, 1f));
            return tr;
        }

        /// Who has the puck: his tag fades in under him, and fades out a moment after a pass or a shot leaves his stick.
        void CarrierTag(int carrier, float dt)
        {
            bool carrying = carrier >= 0 && carrier < poses.Length && carrier < roles.Count && poses[carrier].present && roles[carrier].team != "ref";
            if (carrying && carrier != tagRole) { tagRole = carrier; tagAlpha = Mathf.Min(tagAlpha, 0.3f); }
            bool onIce = tagRole >= 0 && tagRole < poses.Length && poses[tagRole].present;
            tagAlpha = Mathf.MoveTowards(tagAlpha, carrying && onIce ? 1f : 0f, dt * (carrying ? 6f : 2.2f));
            if (onIce) tagFeet = new Vector3(poses[tagRole].pos.x, 0f, poses[tagRole].pos.y);
            bool show = tagAlpha > 0.01f && tagRole >= 0 && !rig.photo;
            if (ring.gameObject.activeSelf != show) ring.gameObject.SetActive(show);
            if (!show) return;
            ring.position = new Vector3(tagFeet.x, 0.06f, tagFeet.z);
            var c = tagRole < roles.Count && roles[tagRole].team == "home" ? homeC : awayC;
            c.a = tagAlpha * 0.95f; // the club colour as it is: a strong colour reads on white ice (brighter, it would bloom to white)
            ringMat.SetColor("_Color", c);
        }

        Texture2D TagFor(int role)
        {
            if (tags.TryGetValue(role, out var t)) return t;
            var r = roles[role];
            bool home = r.team == "home"; t = NameTag.Make(r.number >= 0 ? r.number.ToString() : "", r.name ?? "", home ? homeC : awayC, home ? homeC2 : awayC2);
            tags[role] = t;
            return t;
        }

        void OnGUI()
        {
            if (Event.current.type != EventType.Repaint || setup == null || tagRole < 0 || tagRole >= roles.Count || tagAlpha <= 0.01f || rig == null || rig.photo || !rig.Cam || wipe && wipe.enabled) return;
            var sp = rig.Cam.WorldToScreenPoint(tagFeet);
            if (sp.z <= 0f) return; // behind the camera
            // off the edge of the picture: no tag pinned to the side for someone you can't see
            float m = Screen.width * 0.03f;
            if (sp.x < -m || sp.x > Screen.width + m || sp.y < -m || sp.y > Screen.height + m) return;
            var tex = TagFor(tagRole);
            // just under his skates: a size to read, not one that grows with the picture (a full screen's is hardly bigger than a small
            // view's), nor so wide a long name covers the play; smaller on a shot from far off, and none once he's only a speck
            float dots = Mathf.Clamp(Screen.dpi / 96f, 1f, 2f), tall = Screen.height / dots, h = Mathf.Min(tall * 0.042f, 13f + tall * 0.0139f, 30f) * dots;
            float man = Mathf.Abs(rig.Cam.WorldToScreenPoint(tagFeet + rig.Cam.transform.up * 6f).y - sp.y); h *= Mathf.Clamp(man / (h * 2f), 0.7f, 1f);
            float seen = Mathf.InverseLerp(h * 0.7f, h * 1.1f, man); if (seen <= 0f) return;
            h = Mathf.Min(h, Screen.width * 0.2f * tex.height / tex.width); float w = h * tex.width / tex.height;
            float x = Mathf.Clamp(sp.x - w / 2f, 4f, Screen.width - w - 4f);
            float y = Mathf.Clamp(Screen.height - sp.y + h * 0.3f, 4f, Screen.height - h - 4f);
            var was = GUI.color;
            GUI.color = new Color(1f, 1f, 1f, tagAlpha * seen);
            GUI.DrawTexture(new Rect(x, y, w, h), tex, ScaleMode.StretchToFill, true);
            GUI.color = was;
        }

        readonly Apart apart = new Apart(); Apart.Body[] bodies = new Apart.Body[0]; PlayerView[] bodyOf = new PlayerView[0];
        void Update()
        {
            if (setup == null) return;
            float dt = Time.deltaTime;
            // run our own clock at the playback speed, and ease it toward where the app's clock is now (its last report, carried forward)
            bool running = !paused && hold == "";
            if (running) clock += speed * dt;
            float target = running ? synced + (Time.time - syncedAt) * speed : synced;
            float drift = target - clock;
            if (Mathf.Abs(drift) > 1.5f) clock = target; else clock += drift * Mathf.Clamp01(dt * 0.8f);
            if (auditStop >= 0f && clock >= auditStop) { clock = synced = auditStop; paused = true; NhlLog($"AUDIT stopped at {auditStop}"); auditStop = -1f; }
            if (timeline.Count == 0)
            {
                // (the audit's line-up: everybody at centre ice, one facing the camera and the next with his back to it)
                for (int i = 0; lineup && i < players.Length; i++) { players[i].gameObject.SetActive(true); players[i].Pose(new Vector2((i - (players.Length - 1) / 2f) * 4.2f, 0f), i % 2 == 0 ? -90f : 90f, 0, false, new Vector3(0, 0, 60f), 0.02f); }
                rig.Follow(Vector3.zero, dt); return;
            }
            // a replay on now? (it plays its own frames in slow motion; the live game goes on underneath)
            ReplayClip rc = null; Timeline rtl = null;
            foreach (var (c, tl) in replays) if (clock >= c.from && clock < c.to) { rc = c; rtl = tl; break; }
            replays.RemoveAll(r => clock > r.c.to + 5f);
            bool inReplay = rc != null; float replayT = 0; int angle = 0; Director.Angle view = default;
            if (inReplay) view = Director.Replay(rc, clock, out replayT, out angle);
            if (inReplay != wasReplay || angle != wasAngle)
            {
                foreach (var s in players) if (s) s.Snap();
                puckTrail.Clear(); rig.Snap(); twine.Snap(); moment.Snap(); snow.Clear(); going.Clear(); onBlade.Snap(); apart.Snap(); benches.Snap(); boxes.Snap();
                wasReplay = inReplay; wasAngle = angle;
            }
            rig.replayCam = inReplay ? view.cam : ""; rig.replaySide = inReplay ? Mathf.Sign(rc.side == 0 ? 1 : rc.side) : 1f;
            float t = inReplay ? Mathf.Clamp(replayT, rtl.First, rtl.Last) : Mathf.Clamp(clock, timeline.First, timeline.Last);
            (inReplay ? rtl : timeline).Sample(t, poses, out var pk, out bool cut, out int carrier);
            if (soon.Length != poses.Length) soon = new Soon[poses.Length];
            (inReplay ? rtl : timeline).Ahead(t, carrier, soon);
            float rate = inReplay ? view.speed : 1f; // game time per show second
            bool goal = (inReplay ? rtl : timeline).Goal;
            // the Stanley Cup's been won: nobody's playing now, and all their eyes are on it, not on a puck
            float since = inReplay ? -1f : rig.director.CupSince(clock); int where = since >= 0f ? timeline.Cup : 0; ModelSkater.Ceremony = since >= 1.9f; ModelSkater.CupOut = where != 0; ModelSkater.CupStands = where == StanleyCup.OnTable || cupWas == StanleyCup.OnTable; cupWas = where;
            var puckRaw = new Vector3(pk.x, 0.08f + pk.y, pk.z); if (ModelSkater.Ceremony && (cup.Out || since > 15f)) puckRaw = cup.Out ? cup.At : new Vector3(0f, 5f, 0f);
            float puckDt = gameDtPeek(clock) * rate;
            float upTo = inReplay || timeline.Count == 0 ? clock : timeline.Last; // (no time passes for them past the last of the frames)
            float gameDt = Mathf.Max(0f, Mathf.Min(clock, upTo) - Mathf.Min(prevClock, upTo)) * rate; // the game time that passed this frame (slower in a replay)
            prevClock = clock; snow.Step(gameDt);
            int scorer = -1; foreach (var g in goals) if (clock > g.from - 1f && clock < g.from + 9f) scorer = g.id;
            bool homeCheer = false, awayCheer = false;
            // the benches: who's sat there, who's climbing on or off
            if (due.Length != players.Length) { due = new float[players.Length]; door = new Vector2[players.Length]; spots = new Benches.Spot[players.Length]; }
            (inReplay ? rtl : timeline).Due(t, 3.2f, due, door); (inReplay ? rtl : timeline).Away(t, sat, gone);
            if (cut && gameDt > 0.5f) { benches.Snap(); boxes.Snap(); }
            for (int i = 0; i < players.Length; i++)
            {
                if (roles[i].team == "ref") continue;
                bool atHome = roles[i].team == "home";
                // (a game joined partway, or jumped about in: the box has whoever should be there, seen going or not)
                if (!inReplay && !poses[i].present && boxed.Contains(i) != sat.Contains(i)) { if (!boxed.Remove(i)) boxed.Add(i); else { boxes.Forget(i); benches.Gone(i, atHome); } }
                if (!inReplay && poses[i].present && poses[i].act == Act.Box) { boxed.Add(i); boxes.Coming(i, atHome, poses[i].pos, poses[i].vel); }
                else if (boxed.Contains(i) && (!inReplay || !poses[i].present))
                {
                    spots[i] = boxes.Step(i, atHome, poses[i].present, poses[i].pos, due[i] / rate, Mathf.Max(gameDt, 1e-4f));
                    if (poses[i].present) { poses[i].pos += spots[i].pos; if (spots[i].pos == Vector2.zero) { boxed.Remove(i); boxes.Forget(i); benches.Gone(i, atHome); } }
                    continue;
                }
                spots[i] = benches.Step(i, roles[i].team == "home", roles[i].kind == "G", poses[i].present, poses[i].vel.magnitude < 1f && (poses[i].act == Act.Glide || poses[i].act == Act.Skate), poses[i].pos, due[i] / rate, door[i], Mathf.Max(gameDt, 1e-4f), gone.Contains(i));
                if (poses[i].present && !spots[i].show) poses[i].pos += spots[i].pos;
            }
            boxes.Doors(gameDt);
            for (int i = 0; i < 2; i++) if (arena != null) ArenaBuilder.Swing(arena.rink.doors[i], i == 0, boxes.open[i]);
            // nobody stands in the same place as another man
            if (bodies.Length != players.Length) { bodies = new Apart.Body[players.Length]; bodyOf = new PlayerView[players.Length]; }
            for (int i = 0; i < players.Length; i++)
            {
                bodyOf[i] = players[i];
                bodies[i] = new Apart.Body { pos = poses[i].pos, act = poses[i].act, on = poses[i].present && players[i] != null && !spots[i].show, team = roles[i].team == "home" ? 0 : roles[i].team == "away" ? 1 : 2, fixed_ = roles[i].kind == "G" };
            }
            apart.Step(bodies, bodyOf, Mathf.Max(gameDt, 1e-4f));
            for (int i = 0; i < players.Length && i < soon.Length; i++) if (soon[i].coming) { var o = apart.Moved(i); soon[i].comeAt -= new Vector3(o.x, 0f, o.y); }
            for (int i = 0; i < players.Length; i++)
            {
                var p = poses[i]; var s = players[i];
                if (s == null) continue;
                bool show = p.present; // on the ice, or still skating off to the bench or the box
                bool bench = spots[i].show;
                if (s.gameObject.activeSelf != (show || bench)) s.gameObject.SetActive(show || bench);
                if (bench)
                {
                    var o = spots[i];
                    s.floorY = o.floor; s.sit = o.sit; s.over = o.over; s.velocity = o.vel.sqrMagnitude > 1e-6f ? o.vel : new Vector2(1e-3f, 0f); s.carrying = false; s.soon = default; s.slowest = 99f; s.rival = null; s.near.Clear();
                    s.Pose(o.pos, o.heading, Act.Bench, false, puck.position, Mathf.Max(gameDt, 1e-4f)); if (Rig.Outdoor && gameDt > 0) Breath(o.pos, o.heading, o.floor + 4.1f, Vector2.zero, gameDt);
                    continue;
                }
                s.sit = 0f; s.over = -1f;
                if (!show) continue;
                s.floorY = 0f;
                bool hasPuck = i == carrier || carrier < 0 && Vector2.Distance(p.pos, new Vector2(pk.x, pk.z)) < 3f && pk.y < 0.5f;
                s.velocity = p.vel; s.carrying = i == carrier; s.puckFree = carrier < 0; s.soon = soon[i]; s.slowest = p.slowest;
                if (!inReplay) arena.rink.wear.Skate(i, bodies[i].pos);
                Cuts(i, bodies[i].pos, p.vel, gameDt);
                if (Rig.Outdoor && gameDt > 0) Breath(bodies[i].pos, p.heading, 5.5f, p.vel, gameDt);
                s.Pose(bodies[i].pos, p.heading, p.act, hasPuck, i == carrier ? puck.position : puckRaw, Mathf.Max(gameDt, 1e-4f));
                if (p.act == Act.Party && since < 11f || p.act == Act.Celebrate) { if (roles[i].team == "home") homeCheer = true; else if (roles[i].team == "away") awayCheer = true; }
                if (roles[i].team == "home" && !inReplay && (scorer >= 0 ? roles[i].id == scorer : p.act == Act.Shoot || p.act == Act.Slap || p.act == Act.Tip)) shooter = i;
                if (p.act == Act.Fight && !inReplay) fightUntil = Time.time + 2.5f;
                if ((p.act == Act.Shoot || p.act == Act.Slap || p.act == Act.Backhand) && rig.mode == "director" && !inReplay) rig.Cue("shot", new Vector3(p.pos.x, 0, p.pos.y), p.pos.x >= 0 ? 1f : -1f); // behind the net he's shooting at
                if (p.act == Act.Celebrate && !inReplay) rig.Cue("goal", new Vector3(p.pos.x, 0, p.pos.y), Mathf.Sign(p.pos.x) >= 0 ? 1f : -1f);
            }
            cup.Step(where, players, clock, since, rig.director.CupHome); if (cup.Out) rig.cupAt = cup.At; mood.Cup(since, rig.director.CupHome);
            bool lit = homeCheer && since < 11f || since >= 56.6f && since < 61f && rig.director.CupHome; // (the house lights: for the horn, and as it goes up)
            // the show before the game: the lights down, and the spotlights on whoever's being introduced
            float dark = rig.director.PreLit(clock, out int lead, out bool line); if (inReplay) dark = 0f; bool before = !inReplay && rig.director.PreSince(clock) >= 0f; moment.pre = dark; moment.preWide = line; moment.preStill = rig.director.Anthem(clock);
            if (before) { var on = line ? new Vector3(25f, 0f, 0f) : new Vector3(0f, 0f, 0f); if (lead >= 0) for (int i = 0; i < roles.Count && i < poses.Length; i++) if (roles[i].id == lead && poses[i].present) { on = new Vector3(poses[i].pos.x, 0f, poses[i].pos.y); break; } moment.preAt = Vector3.Lerp(moment.preAt, on, 1f - Mathf.Exp(-dt * 9f)); }
            bool puckOut = since < 15f && !before; if (puck.gameObject.activeSelf != puckOut) puck.gameObject.SetActive(puckOut);
            // the puck, on the blade of the man who has it
            var has = carrier >= 0 && carrier < players.Length && poses[carrier].present ? players[carrier] as ModelSkater : null;
            if (!has) for (int i = 0; i < players.Length; i++) if (players[i] is ModelSkater g && (g.Holding || g.Caught) && poses[i].present) { has = g; break; } // (or in the goalie's glove, or just got to a man's stick)
            puck.position = twine.Puck(onBlade.Place(puckRaw, has, gameDt), puckDt, goal); // (in the net, it goes on into the twine)
            // the streak shows while the puck is really moving (a shot, a hard pass), not while it's carried
            float puckSpeed = puckDt > 1e-4f ? Vector3.Distance(puck.position, lastPuck) / puckDt : 0f;
            puckTrail.transform.position = puck.position;
            puckTrail.emitting = carrier < 0 && puckSpeed > 45f && puckSpeed < 400f;
            if (puckSpeed >= 400f) puckTrail.Clear(); // a jump (a faceoff, a seek), not a shot
            // a shot's own chips of ice, as the stick meets the puck
            if (puckSpeed > 50f && puckSpeed < 400f && puckWas < 38f && puckRaw.y < 0.6f && Mathf.Abs(pk.x) < 88f) snow.Chip(puckRaw, (puck.position - lastPuck).normalized, 16);
            puckWas = puckSpeed; lastPuck = puck.position;
            CarrierTag(carrier, dt);
            moment.Step(clock, rate, puckRaw, goal, inReplay, lit, since > 50f ? cup.At : shooter >= 0 && shooter < poses.Length && poses[shooter].present ? new Vector3(poses[shooter].pos.x, 0, poses[shooter].pos.y) : puckRaw, speed, rig.Cam.transform.position);
            // the building's mood: the home fans up for a home goal, the visitors' fans for theirs, and all the rest (CrowdMood)
            if (homeCheer) homeCheerUntil = Time.time + 4.5f;
            if (awayCheer) awayCheerUntil = Time.time + 4.5f;
            mood.Watch(poses, roles, puck.position, puckSpeed, homeCheer, awayCheer, Time.time < fightUntil, !inReplay, through, period, homeGoals - awayGoals);
            // the middle of the three skaters nearest the puck
            Vector3 play = puck.position; float d1 = 1e9f, d2 = 1e9f, d3 = 1e9f; Vector3 q1 = play, q2 = play, q3 = play;
            for (int i = 0; i < players.Length; i++)
            {
                var pp = poses[i];
                if (!pp.present || pp.act == Act.Bench || pp.act == Act.Box || i < roles.Count && (roles[i].kind == "G" || roles[i].team == "ref")) continue;
                var w = new Vector3(pp.pos.x, 0, pp.pos.y);
                float d = (w - new Vector3(pk.x, 0, pk.z)).sqrMagnitude;
                if (d < d1) { d3 = d2; q3 = q2; d2 = d1; q2 = q1; d1 = d; q1 = w; }
                else if (d < d2) { d3 = d2; q3 = q2; d2 = d; q2 = w; }
                else if (d < d3) { d3 = d; q3 = w; }
            }
            if (d3 < 1e8f) play = (q1 * 2f + q2 + q3 + new Vector3(pk.x, 0, pk.z) * 2f) / 6f;
            // for the cameras: who's where, and the pan
            rig.men.Clear(); rig.clock = clock; rig.carrier = carrier;
            for (int i = 0; i < players.Length; i++) if (poses[i].present) rig.men.Add(new Man { pos = poses[i].pos, vel = poses[i].vel, heading = players[i] ? 90f - players[i].transform.eulerAngles.y : poses[i].heading, /* (as he's drawn: a scorer turns to his mates) */ act = poses[i].act, role = i, id = roles[i].team == "ref" ? -1 : roles[i].id, home = roles[i].team == "home", official = roles[i].team == "ref", goalie = roles[i].kind == "G" });
            rig.fade.Warm(rig.men.Count > 0);
            rig.lead = (inReplay ? rtl : timeline).Lead(t, inReplay ? rate : Mathf.Max(1f, speed), out rig.deep);
            // a fight, or a celebration (a goal, a shootout won): the camera goes to them, not the puck
            int nCel = 0, nFight = 0, nPunch = 0; Vector3 cel = Vector3.zero, fc = Vector3.zero; int one = -1, two = -1;
            for (int i = 0; i < players.Length; i++)
            {
                var pp = poses[i]; if (!pp.present) continue;
                if (pp.act == Act.Celebrate || pp.act == Act.Party) { nCel++; cel += new Vector3(pp.pos.x, 0, pp.pos.y); }
                bool scrum = pp.act == Act.Scrum || pp.act == Act.Shove;
                if (pp.act == Act.Fight || scrum) { nPunch++; if (one < 0) one = i; else if (roles[i].team != roles[one].team && (two < 0 || (pp.pos - poses[one].pos).sqrMagnitude < (poses[two].pos - poses[one].pos).sqrMagnitude)) two = i; }
                if (pp.act == Act.Fight || pp.act == Act.Down || scrum) { nFight++; fc += new Vector3(pp.pos.x, 0, pp.pos.y); }
            }
            rig.fight = nPunch >= 1 && nFight >= 2 && !inReplay; rig.party = !rig.fight && nCel >= 4 && !inReplay; Wipes();
            rig.Between(two >= 0 && !inReplay ? poses[two].pos - poses[one].pos : Vector2.zero, dt);
            if (rig.fight) { fc /= nFight; rig.Follow(fc, fc, dt); }
            else if (nCel >= 4 && !inReplay) { cel /= nCel; rig.Follow(cel, cel, dt); }
            else
            {
                // a one-timer: on to the man who'll hit it while the pass is on its way, and with him till he's followed through
                // (an operator who knows the play: he starts across before the pass is made)
                if (later.Length != soon.Length) later = new Soon[soon.Length];
                (inReplay ? rtl : timeline).Ahead(t + 0.7f, carrier, later); fedFor -= dt; float on = 0.6f;
                for (int i = 0; i < soon.Length && i < poses.Length; i++) if ((soon[i].oneTimer || later[i].oneTimer) && poses[i].present) { fedTo = i; fedFor = 0.45f; if (soon[i].oneTimer) on = 0.9f; }
                bool his = fedFor > 0f && fedTo < poses.Length && poses[fedTo].present; if (his && carrier < 0) on = 0.9f;
                var at = his ? Vector3.Lerp(play, new Vector3(poses[fedTo].pos.x, 0f, poses[fedTo].pos.y), on) : play; rig.withHim = Mathf.MoveTowards(rig.withHim, his ? 1f : 0f, dt * 2f);
                rig.Follow(puck.position, at, dt);
            }
            arena.screens.Tick(Time.time < homeCheerUntil && !inReplay, play, rig.Cam, inReplay != filmedReplay); filmedReplay = inReplay;
            if (watching) Watch(clock, inReplay);
            timeline.Trim(clock - 120f);
        }
    }
}
