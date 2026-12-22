// The bridge to the app (the GameObject is named "Bridge"; the app calls these through
// unityInstance.SendMessage):
//   LoadMatch(json)   the arena, both clubs and who's who: builds the scene
//   PushFrames(json)  the next chunk of the position timeline
//   SetClock("t|speed|paused")  where the app's playback is: game-second, game-seconds per real second, paused (0/1)
//   SetCamera(mode)   broadcast, director or ice
//   Hold(kind)        play has stopped for a goal ("goal") or resumes (""): the goal light goes on behind the net it went in
//   Replay(json)      replays to play at set times on the show's clock (a goal's, a period's highlights)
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
        readonly Timeline timeline = new Timeline(); Soon[] soon = new Soon[0];
        readonly PuckOnBlade onBlade = new PuckOnBlade();
        readonly List<RoleData> roles = new List<RoleData>();
        PlayerView[] players = new PlayerView[0];
        Texture homeLogo, awayLogo;
        Pose[] poses = new Pose[0];
        Transform world, puck;
        TrailRenderer puckTrail; Vector3 lastPuck; // a streak behind a shot or a hard pass, so you can follow it
        CameraRig rig;
        Crowd crowd;
        ArenaBuilder arena;
        float clock, speed = 1f, synced, syncedAt, prevClock; bool paused = true;
        string hold = "";
        Font font;
        Color homeC, homeC2, awayC, awayC2;
        int homeGoals, awayGoals;
        float homeCheerUntil, awayCheerUntil; // real time: the building after a goal
        float fightUntil; // real time: the whole building on its feet for a fight
        float lampUntil; int lampNet = -1; // real time: the goal light behind the net the puck went in (0 left, 1 right)
        readonly Benches benches = new Benches(); // everybody who isn't on the ice
        readonly Boxes boxes = new Boxes(); readonly HashSet<int> boxed = new HashSet<int>(), sat = new HashSet<int>(), gone = new HashSet<int>(); // the penalty boxes, and who's there or on his way; who the timeline has sat there; who's been thrown out
        float[] due = new float[0]; Vector2[] door = new Vector2[0]; Benches.Spot[] spots = new Benches.Spot[0];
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
            replays.Clear(); wasReplay = false;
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
            crowd.Fill(arena.seats, setup.arena.capacity, homeC, homeC2, awayC, awayC2);
            crowd.viewer = rig.transform;
            rig.camHeight = setup.arena.camHeight; rig.camBack = setup.arena.camBack;
            ModelSkater.Spray = MakeSpray(world);
            ringMat = Mats.Unlit(Plates.Ring(), Color.white);
            ring = MeshKit.Prim(PrimitiveType.Quad, "CarrierRing", world, new Vector3(0, 0.06f, 0), new Vector3(5.2f, 5.2f, 1f), ringMat, Quaternion.Euler(90, 0, 0)).transform;
            ring.gameObject.SetActive(false);
            puck = MeshKit.Prim(PrimitiveType.Cylinder, "Puck", world, new Vector3(0, 0.08f, 0), new Vector3(0.25f, 0.04f, 0.25f), Mats.Lit(new Color(0.03f, 0.03f, 0.03f), 0.5f)).transform;
            puckTrail = PuckTrail(world);
            AddRoles(setup.roles);
            Scoreboard();
            StartCoroutine(RenderReflection());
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
                var tex = UnityEngine.Networking.DownloadHandlerTexture.GetContent(req);
                if (home) homeLogo = tex; else awayLogo = tex;
                for (int i = 0; i < players.Length; i++)
                    if (players[i] && i < roles.Count && roles[i].team == (home ? "home" : "away")) players[i].SetCrest(tex);
            }
        }

        System.Collections.IEnumerator RenderReflection()
        {
            yield return null; yield return new WaitForSeconds(1.5f); // after the logo has loaded
            if (arena?.reflection) arena.reflection.RenderProbe();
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
                next[i].gameObject.SetActive(false);
            }
            players = next;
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
            synced = t; syncedAt = Time.time;
            if (Mathf.Abs(t - clock) > 1.5f) clock = t; // far off (a seek, a new period): jump
        }

        public void SetCamera(string mode) { rig.mode = mode; }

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
            for (int k = 0; k < 2; k++)
            {
                var m = arena.goalLamps[k]; var l = arena.goalGlow[k];
                if (m == null) continue;
                bool on = k == lampNet && Time.time < lampUntil;
                float spin = 0.75f + 0.25f * Mathf.Sin(Time.time * 14f);
                m.SetColor("_Emission", on ? new Color(4.5f, 0.35f, 0.2f) * spin : new Color(0.12f, 0.01f, 0.01f));
                if (l) { l.enabled = on; l.intensity = on ? 3.5f * spin : 0f; }
            }
        }

        public void SetScore(string msg)
        {
            var parts = msg.Split('|');
            if (parts.Length >= 2) { int.TryParse(parts[0], out homeGoals); int.TryParse(parts[1], out awayGoals); Scoreboard(); }
        }

        void Scoreboard()
        {
            if (arena == null) return;
            foreach (var t in arena.scoreTexts) t.text = $"{setup.away.shortName}  {awayGoals}\n{setup.home.shortName}  {homeGoals}";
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
            if (Event.current.type != EventType.Repaint || setup == null || tagRole < 0 || tagRole >= roles.Count || tagAlpha <= 0.01f || rig == null || !rig.Cam) return;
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
            if (timeline.Count == 0) { rig.Follow(Vector3.zero, dt); return; }
            // a replay on now? (it plays its own frames in slow motion; the live game goes on underneath)
            ReplayClip rc = null; Timeline rtl = null;
            foreach (var (c, tl) in replays) if (clock >= c.from && clock < c.to) { rc = c; rtl = tl; break; }
            replays.RemoveAll(r => clock > r.c.to + 5f);
            bool inReplay = rc != null;
            if (inReplay != wasReplay)
            {
                foreach (var s in players) if (s) s.Snap();
                puckTrail.Clear(); rig.Snap(); onBlade.Snap(); apart.Snap(); benches.Snap(); boxes.Snap();
                wasReplay = inReplay;
            }
            rig.replayCam = inReplay ? rc.cam : ""; rig.replaySide = inReplay ? Mathf.Sign(rc.side == 0 ? 1 : rc.side) : 1f;
            float t = inReplay ? Mathf.Clamp(rc.start + (clock - rc.from) * rc.speed, rtl.First, rtl.Last) : Mathf.Clamp(clock, timeline.First, timeline.Last);
            (inReplay ? rtl : timeline).Sample(t, poses, out var pk, out bool cut, out int carrier);
            if (soon.Length != poses.Length) soon = new Soon[poses.Length];
            (inReplay ? rtl : timeline).Ahead(t, carrier, soon);
            float rate = inReplay ? rc.speed : 1f; // game time per show second
            var puckRaw = new Vector3(pk.x, 0.08f + pk.y, pk.z);
            float puckDt = gameDtPeek(clock) * rate;
            float gameDt = Mathf.Max(0f, clock - prevClock) * rate; // the game time that passed this frame (slower in a replay)
            prevClock = clock;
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
            for (int i = 0; i < 2; i++) if (arena != null) ArenaBuilder.Swing(arena.doors[i], i == 0, boxes.open[i]);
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
                    s.Pose(o.pos, o.heading, Act.Bench, false, puck.position, Mathf.Max(gameDt, 1e-4f));
                    continue;
                }
                s.sit = 0f; s.over = -1f;
                if (!show) continue;
                s.floorY = 0f;
                bool hasPuck = i == carrier || carrier < 0 && Vector2.Distance(p.pos, new Vector2(pk.x, pk.z)) < 3f && pk.y < 0.5f;
                s.velocity = p.vel; s.carrying = i == carrier; s.puckFree = carrier < 0; s.soon = soon[i]; s.slowest = p.slowest;
                s.Pose(bodies[i].pos, p.heading, p.act, hasPuck, i == carrier ? puck.position : puckRaw, Mathf.Max(gameDt, 1e-4f));
                if (p.act == Act.Celebrate) { if (roles[i].team == "home") homeCheer = true; else if (roles[i].team == "away") awayCheer = true; }
                if (p.act == Act.Fight && !inReplay) fightUntil = Time.time + 2.5f;
                if ((p.act == Act.Shoot || p.act == Act.Slap || p.act == Act.Backhand) && rig.mode == "director" && !inReplay) rig.Cue("shot", new Vector3(p.pos.x, 0, p.pos.y), p.pos.x >= 0 ? 1f : -1f); // behind the net he's shooting at
                if (p.act == Act.Celebrate && !inReplay) rig.Cue("goal", new Vector3(p.pos.x, 0, p.pos.y), Mathf.Sign(p.pos.x) >= 0 ? 1f : -1f);
            }
            // the puck, on the blade of the man who has it
            var has = carrier >= 0 && carrier < players.Length && poses[carrier].present ? players[carrier] as ModelSkater : null;
            if (!has) for (int i = 0; i < players.Length; i++) if (players[i] is ModelSkater g && (g.Holding || g.Caught) && poses[i].present) { has = g; break; } // (or in the goalie's glove, or just got to a man's stick)
            puck.position = onBlade.Place(puckRaw, has, gameDt);
            // the streak shows while the puck is really moving (a shot, a hard pass), not while it's carried
            float puckSpeed = puckDt > 1e-4f ? Vector3.Distance(puck.position, lastPuck) / puckDt : 0f;
            puckTrail.transform.position = puck.position;
            puckTrail.emitting = carrier < 0 && puckSpeed > 45f && puckSpeed < 400f;
            if (puckSpeed >= 400f) puckTrail.Clear(); // a jump (a faceoff, a seek), not a shot
            lastPuck = puck.position;
            CarrierTag(carrier, dt);
            GoalLights();
            // the building: the home fans up for a home goal, the visitors' fans for theirs; clapping when play is near a net
            if (homeCheer) homeCheerUntil = Time.time + 4.5f;
            if (awayCheer) awayCheerUntil = Time.time + 4.5f;
            crowd.exciteHome = Time.time < homeCheerUntil || Time.time < fightUntil ? 1f : 0f;
            crowd.exciteAway = Time.time < awayCheerUntil || Time.time < fightUntil ? 1f : 0f;
            crowd.clap = Mathf.Abs(pk.x) > 62f ? 0.7f : 0f;
            // the ribbon boards scroll, and flash GOAL for a home goal
            if (arena.ribbonMat)
            {
                bool goal = Time.time < homeCheerUntil;
                arena.ribbonMat.mainTexture = goal ? arena.ribbonGoal : arena.ribbonIdle;
                arena.ribbonMat.mainTextureOffset = new Vector2(Time.time * (goal ? 0.6f : 0.05f), 0);
                float pulse = goal ? 1.6f + Mathf.Abs(Mathf.Sin(Time.time * 9f)) * 1.6f : 1.5f;
                arena.ribbonMat.SetColor("_Color", new Color(pulse, pulse, pulse, 1));
                foreach (var sm in arena.screenMats) sm.SetColor("_Emission", goal ? homeC * (1.5f + Mathf.Abs(Mathf.Sin(Time.time * 9f))) : new Color(0.12f, 0.16f, 0.26f));
            }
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
            // a fight, or a celebration (a goal, a shootout won): the camera goes to them, not the puck
            int nCel = 0, nFight = 0, nPunch = 0; Vector3 cel = Vector3.zero, fc = Vector3.zero; int one = -1, two = -1;
            for (int i = 0; i < players.Length; i++)
            {
                var pp = poses[i]; if (!pp.present) continue;
                if (pp.act == Act.Celebrate) { nCel++; cel += new Vector3(pp.pos.x, 0, pp.pos.y); }
                bool scrum = pp.act == Act.Scrum || pp.act == Act.Shove;
                if (pp.act == Act.Fight || scrum) { nPunch++; if (one < 0) one = i; else if (roles[i].team != roles[one].team && (two < 0 || (pp.pos - poses[one].pos).sqrMagnitude < (poses[two].pos - poses[one].pos).sqrMagnitude)) two = i; }
                if (pp.act == Act.Fight || pp.act == Act.Down || scrum) { nFight++; fc += new Vector3(pp.pos.x, 0, pp.pos.y); }
            }
            rig.Between(two >= 0 && !inReplay ? poses[two].pos - poses[one].pos : Vector2.zero, dt);
            if (nPunch >= 1 && nFight >= 2 && !inReplay) { fc /= nFight; rig.Follow(fc, fc, dt); }
            else if (nCel >= 4 && !inReplay) { cel /= nCel; rig.Follow(cel, cel, dt); }
            else rig.Follow(puck.position, play, dt);
            timeline.Trim(clock - 120f);
        }
    }
}
