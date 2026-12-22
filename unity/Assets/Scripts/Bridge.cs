// The bridge to the app (the GameObject is named "Bridge"; the app calls these through
// unityInstance.SendMessage):
//   LoadMatch(json)   the arena, both clubs and who's who: builds the scene
//   PushFrames(json)  the next chunk of the position timeline
//   SetBoard("period|clock|home shots|away shots|power play|time left")  what the arena's own scoreboard says (Screens.cs)
//   SetClock("t|speed|paused|through")  where the app's playback is: game-second, game-seconds per real second, paused (0/1), how far through the period (0-1), and which period
//   SetCamera(mode)   broadcast, director or ice
//   Hold(kind)        play has stopped for a goal ("goal") or resumes (""): the goal light goes on behind the net it went in
//   Replay(json)      replays to play at set times on the show's clock (a goal's, a period's highlights)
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
#else
        static void NhlReady() { }
        static void NhlLog(string msg) { Debug.Log(msg); }
#endif

        MatchSetup setup;
        readonly Timeline timeline = new Timeline();
        readonly List<RoleData> roles = new List<RoleData>();
        PlayerView[] players = new PlayerView[0];
        Texture homeLogo, awayLogo;
        Pose[] poses = new Pose[0];
        Transform world, puck;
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
        float lampUntil; int lampNet = -1; // real time: the goal light behind the net the puck went in (0 left, 1 right)
        readonly HashSet<int> seen = new HashSet<int>(); // roles that have been on the ice (dressed tonight)
        readonly List<(ReplayClip c, Timeline tl)> replays = new List<(ReplayClip, Timeline)>();
        bool wasReplay;
        // the puck carrier's name tag (drawn on screen under his skates) and a ring on the ice around him
        readonly Dictionary<int, Texture2D> tags = new Dictionary<int, Texture2D>();
        int tagRole = -1; float tagAlpha; Vector3 tagFeet;
        Transform ring; Material ringMat;

        void Start()
        {
            Application.targetFrameRate = 60;
            font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            rig = new GameObject("Camera").AddComponent<CameraRig>();
            // no app yet (a standalone build): a demo arena so there's something to look at
            if (Application.isEditor || Application.absoluteURL.Contains("demo")) LoadMatch(JsonUtility.ToJson(new MatchSetup()));
            NhlReady();
        }

        public void LoadMatch(string json)
        {
            setup = JsonUtility.FromJson<MatchSetup>(json);
            if (world) Destroy(world.gameObject);
            world = new GameObject("World").transform;
            timeline.Clear(); roles.Clear(); players = new PlayerView[0]; poses = new Pose[0];
            replays.Clear(); wasReplay = false; rig.director.Clear(); rig.fade.Clear(); rig.men.Clear();
            foreach (var tg in tags.Values) if (tg) Destroy(tg);
            tags.Clear(); tagRole = -1; tagAlpha = 0;
            homeLogo = awayLogo = null;
            StartCoroutine(Logos());
            homeC = Mats.Hex(setup.home.primary, new Color(0.15f, 0.2f, 0.45f)); homeC2 = Mats.Hex(setup.home.secondary, Color.white);
            awayC = Mats.Hex(setup.away.primary, new Color(0.6f, 0.1f, 0.1f)); awayC2 = Mats.Hex(setup.away.secondary, Color.white);
            arena = new ArenaBuilder();
            arena.Build(setup.arena, setup.home, setup.away, this).SetParent(world, true);
            crowd = new GameObject("Crowd").AddComponent<Crowd>();
            crowd.transform.SetParent(world, false);
            var staff = arena.rink.Staff(); staff.AddRange(arena.bowl.ushers); crowd.bowl = arena.bowl;
            crowd.Fill(arena.seats, staff, setup.arena.capacity, homeC, homeC2, awayC, awayC2);
            crowd.viewer = rig.Cam; crowd.mood = mood;
            if (!rig.GetComponent<IceMirror>()) rig.gameObject.AddComponent<IceMirror>();
            new GameObject("Contacts").AddComponent<Contact>().transform.SetParent(world, false);
            rig.camHeight = setup.arena.camHeight; rig.camBack = setup.arena.camBack;
            ModelSkater.Spray = MakeSpray(world);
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
                if (crowd) crowd.Crest(home, tex);
                arena.screens.Crest(home, tex);
                for (int i = 0; i < players.Length; i++)
                    if (players[i] && i < roles.Count && roles[i].team == (home ? "home" : "away")) players[i].SetCrest(tex);
            }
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

        /// The ice spray from hockey stops: little white flecks thrown up and falling back.
        static ParticleSystem MakeSpray(Transform parent)
        {
            var go = new GameObject("IceSpray");
            go.transform.SetParent(parent, false);
            var ps = go.AddComponent<ParticleSystem>();
            ps.Stop();
            var main = ps.main;
            main.loop = false; main.playOnAwake = false; main.maxParticles = 1500;
            main.startColor = new Color(0.95f, 0.97f, 1f, 0.9f);
            main.gravityModifier = 1.2f; main.simulationSpace = ParticleSystemSimulationSpace.World;
            var emission = ps.emission; emission.enabled = false;
            var shape = ps.shape; shape.enabled = false;
            var col = ps.colorOverLifetime; col.enabled = true;
            var g = new Gradient();
            g.SetKeys(new[] { new GradientColorKey(Color.white, 0), new GradientColorKey(Color.white, 1) }, new[] { new GradientAlphaKey(0.9f, 0), new GradientAlphaKey(0f, 1) });
            col.color = g;
            var tex = new Texture2D(16, 16, TextureFormat.RGBA32, false);
            for (int y = 0; y < 16; y++) for (int x = 0; x < 16; x++) { float d = Vector2.Distance(new Vector2(x, y), new Vector2(7.5f, 7.5f)) / 7.5f; tex.SetPixel(x, y, new Color(1, 1, 1, Mathf.Clamp01(1 - d) * 0.9f)); }
            tex.Apply();
            var r = go.GetComponent<ParticleSystemRenderer>();
            r.material = Mats.Unlit(tex, Color.white);
            r.renderMode = ParticleSystemRenderMode.Billboard;
            ps.Play();
            return ps;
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
                PlayerView view = ModelSkater.TryMake(world, r, home, home ? homeC : awayC, home ? homeC2 : awayC2, font, home ? setup.home.tri : setup.away.tri);
                if (view == null) view = Skater.Make(world, r, jersey, trim, pants, helmet, font);
                else if (r.team != "ref") view.SetCrest(home ? homeLogo : awayLogo);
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

        float auditStop = -1f; // the audit's stopping point on the show's clock (-1: none)

        /// The audit's controls: "cam|x|y|z|tx|ty|tz|fov" holds the camera there and "cam" lets it go; "step|s" makes every
        /// frame s seconds long, so each run draws the same pictures (0: real time); "until|t" stops the clock dead at t and
        /// logs it; "fps|n" sets the frame cap (-1: none); "off|what" leaves something out, to time what it costs.
        public void Audit(string msg)
        {
            var a = msg.Split('|');
            float F(int i) => float.Parse(a[i], System.Globalization.CultureInfo.InvariantCulture);
            if (a[0] == "cam") { rig.held = a.Length >= 8; if (rig.held) { rig.heldPos = new Vector3(F(1), F(2), F(3)); rig.heldLook = new Vector3(F(4), F(5), F(6)); rig.heldFov = F(7); } else rig.Snap(); }
            else if (a[0] == "step") Time.captureDeltaTime = F(1);
            else if (a[0] == "until") auditStop = F(1);
            else if (a[0] == "watch") watching = a[1] == "1";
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
        public void Stops(string json) { foreach (var s in JsonUtility.FromJson<StopSet>(json).stops) rig.director.Plan(s); }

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

        public void Hold(string kind)
        {
            // the goal light, behind whichever net the puck is in (it goes off as play resumes, or after a while)
            if (kind == "goal" && hold != "goal" && puck != null) { lampNet = puck.position.x >= 0 ? 1 : 0; lampUntil = Time.time + 6f; }
            hold = kind;
        }

        /// The goal lights: the one that's on turns over between bright and brighter, the way the real ones spin.
        void GoalLights()
        {
            if (arena == null) return;
            bool lit = false;
            for (int k = 0; k < 2; k++)
            {
                var m = arena.rink.goalLamps[k];
                if (m == null) continue;
                bool on = k == lampNet && Time.time < lampUntil;
                float spin = 0.75f + 0.25f * Mathf.Sin(Time.time * 14f);
                m.SetColor("_Emission", on ? new Color(4.5f, 0.35f, 0.2f) * spin : new Color(0.12f, 0.01f, 0.01f));
                if (on) { Rig.GoalGlow(arena.rink.goalGlow[k], 34f, new Color(3f, 0.25f, 0.14f) * spin); lit = true; }
            }
            if (!lit) Rig.GoalGlow(Vector3.zero, 1f, Color.black);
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
            bool show = tagAlpha > 0.01f && tagRole >= 0;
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
            t = Plates.Tag(r.number >= 0 ? r.number.ToString() : "", r.name ?? "", r.team == "home" ? homeC : awayC);
            tags[role] = t;
            return t;
        }

        void OnGUI()
        {
            if (Event.current.type != EventType.Repaint || setup == null || tagRole < 0 || tagRole >= roles.Count || tagAlpha <= 0.01f || rig == null || !rig.Cam || wipe && wipe.enabled) return;
            var sp = rig.Cam.WorldToScreenPoint(tagFeet);
            if (sp.z <= 0f) return; // behind the camera
            // off the edge of the picture: no tag pinned to the side for someone you can't see
            float m = Screen.width * 0.03f;
            if (sp.x < -m || sp.x > Screen.width + m || sp.y < -m || sp.y > Screen.height + m) return;
            var tex = TagFor(tagRole);
            // the same size on screen however far the camera is: just under his skates
            float h = Mathf.Clamp(Screen.height * 0.045f, 18f, 46f);
            float w = h * tex.width / tex.height;
            float x = Mathf.Clamp(sp.x - w / 2f, 4f, Screen.width - w - 4f);
            float y = Mathf.Clamp(Screen.height - sp.y + h * 0.3f, 4f, Screen.height - h - 4f);
            var was = GUI.color;
            GUI.color = new Color(1f, 1f, 1f, tagAlpha);
            GUI.DrawTexture(new Rect(x, y, w, h), tex, ScaleMode.StretchToFill, true);
            GUI.color = was;
        }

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
            if (timeline.Count == 0) { rig.Follow(Vector3.zero, dt); return; }
            // a replay on now? (it plays its own frames in slow motion; the live game goes on underneath)
            ReplayClip rc = null; Timeline rtl = null;
            foreach (var (c, tl) in replays) if (clock >= c.from && clock < c.to) { rc = c; rtl = tl; break; }
            replays.RemoveAll(r => clock > r.c.to + 5f);
            bool inReplay = rc != null; float replayT = 0; int angle = 0; Director.Angle view = default;
            if (inReplay) view = Director.Replay(rc, clock, out replayT, out angle);
            if (inReplay != wasReplay || angle != wasAngle)
            {
                foreach (var s in players) if (s) s.Snap();
                puckTrail.Clear(); rig.Snap();
                wasReplay = inReplay; wasAngle = angle;
            }
            rig.replayCam = inReplay ? view.cam : ""; rig.replaySide = inReplay ? Mathf.Sign(rc.side == 0 ? 1 : rc.side) : 1f;
            float t = inReplay ? Mathf.Clamp(replayT, rtl.First, rtl.Last) : Mathf.Clamp(clock, timeline.First, timeline.Last);
            (inReplay ? rtl : timeline).Sample(t, poses, out var pk, out _, out int carrier);
            float rate = inReplay ? view.speed : 1f; // game time per show second
            puck.position = new Vector3(pk.x, 0.08f + pk.y, pk.z);
            // the streak shows while the puck is really moving (a shot, a hard pass), not while it's carried
            float puckSpeed = gameDtPeek(clock) * rate > 1e-4f ? Vector3.Distance(puck.position, lastPuck) / (gameDtPeek(clock) * rate) : 0f;
            puckTrail.transform.position = puck.position;
            puckTrail.emitting = puckSpeed > 45f && puckSpeed < 400f;
            if (puckSpeed >= 400f) puckTrail.Clear(); // a jump (a faceoff, a seek), not a shot
            lastPuck = puck.position;
            float gameDt = Mathf.Max(0f, clock - prevClock) * rate; // the game time that passed this frame (slower in a replay)
            prevClock = clock;
            bool homeCheer = false, awayCheer = false;
            for (int i = 0; i < players.Length; i++)
            {
                var p = poses[i]; var s = players[i];
                if (s == null) continue;
                bool show = p.present; // on the ice, or still skating off to the bench or the box
                if (show) seen.Add(i);
                // the rest of tonight's lineup stands at the bench
                bool bench = !show && seen.Contains(i) && roles[i].team != "ref";
                if (s.gameObject.activeSelf != (show || bench)) s.gameObject.SetActive(show || bench);
                if (bench)
                {
                    bool homeTeam = roles[i].team == "home";
                    int slot = 0; for (int j = 0; j < i; j++) if (j < players.Length && !poses[j].present && seen.Contains(j) && roles[j].team == roles[i].team) slot++;
                    float x = homeTeam ? -30f + slot * 2.1f : 30f - slot * 2.1f;
                    s.floorY = 0.8f; s.velocity = Vector2.zero;
                    s.Pose(new Vector2(Mathf.Clamp(x, -31f, 31f), ArenaBuilder.HW + 3.6f), -90f, Act.Glide, false, puck.position, Mathf.Max(gameDt, 1e-4f));
                    continue;
                }
                if (!show) continue;
                s.floorY = 0f;
                bool hasPuck = i == carrier || carrier < 0 && Vector2.Distance(p.pos, new Vector2(pk.x, pk.z)) < 3f && pk.y < 0.5f;
                s.velocity = p.vel;
                if (!inReplay) arena.rink.wear.Skate(i, p.pos);
                s.Pose(p.pos, p.heading, p.act, hasPuck, puck.position, Mathf.Max(gameDt, 1e-4f));
                if (p.act == Act.Celebrate) { if (roles[i].team == "home") homeCheer = true; else if (roles[i].team == "away") awayCheer = true; }
                if (p.act == Act.Fight && !inReplay) fightUntil = Time.time + 2.5f;
                if ((p.act == Act.Shoot || p.act == Act.Slap) && rig.mode == "director" && !inReplay) rig.Cue("shot", new Vector3(p.pos.x, 0, p.pos.y), p.pos.x >= 0 ? 1f : -1f); // behind the net he's shooting at
                if (p.act == Act.Celebrate && !inReplay) rig.Cue("goal", new Vector3(p.pos.x, 0, p.pos.y), Mathf.Sign(p.pos.x) >= 0 ? 1f : -1f);
            }
            CarrierTag(carrier, dt);
            GoalLights();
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
            for (int i = 0; i < players.Length; i++) if (poses[i].present) rig.men.Add(new Man { pos = poses[i].pos, vel = poses[i].vel, heading = poses[i].heading, act = poses[i].act, role = i, id = roles[i].team == "ref" ? -1 : roles[i].id, home = roles[i].team == "home", official = roles[i].team == "ref", goalie = roles[i].kind == "G" });
            rig.fade.Warm(rig.men.Count > 0);
            rig.lead = (inReplay ? rtl : timeline).Lead(t, inReplay ? rate : Mathf.Max(1f, speed), out rig.deep);
            // a fight, or a celebration (a goal, a shootout won): the camera goes to them, not the puck
            int nCel = 0, nFight = 0; Vector3 cel = Vector3.zero, fc = Vector3.zero;
            for (int i = 0; i < players.Length; i++)
            {
                var pp = poses[i]; if (!pp.present) continue;
                if (pp.act == Act.Celebrate) { nCel++; cel += new Vector3(pp.pos.x, 0, pp.pos.y); }
                if (pp.act == Act.Fight || pp.act == Act.Down) { nFight++; fc += new Vector3(pp.pos.x, 0, pp.pos.y); }
            }
            rig.fight = nFight >= 2 && !inReplay; rig.party = !rig.fight && nCel >= 4 && !inReplay; Wipes();
            if (nFight >= 2 && !inReplay) { fc /= nFight; rig.Follow(fc, fc, dt); }
            else if (nCel >= 4 && !inReplay) { cel /= nCel; rig.Follow(cel, cel, dt); }
            else rig.Follow(puck.position, play, dt);
            arena.screens.Tick(Time.time < homeCheerUntil && !inReplay, play, rig.Cam, inReplay != filmedReplay); filmedReplay = inReplay;
            if (watching) Watch(clock, inReplay);
            timeline.Trim(clock - 120f);
        }
    }
}
