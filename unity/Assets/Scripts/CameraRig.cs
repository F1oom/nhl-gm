// The cameras:
//  - broadcast: the main game camera, high at centre ice opposite the benches (each arena's height and distance from its
//    profile). Its operator knows the play: the timeline is worked out ahead, so the pan is a smooth curve through where the
//    puck is about to be (Timeline.Lead) rather than a chase after it, and the zoom moves only when play settles in a zone;
//  - director: cuts like a TV truck (Director.cs): the game camera, low behind the net on a shot, and in a stoppage close-ups,
//    the bench, the crowd and the building;
//  - ice: low at the near boards, sliding along them to wherever nobody is in the way;
//  - close: at head height, trailing the play.
// A replay has its own cameras (whatever the mode): the play from the side or at ice level, low behind the net, and over the crease.
// A change of camera is a cut. A man right up against a low camera fades out of its picture (Fade.cs).
using System.Collections.Generic;
using UnityEngine;

namespace Nhl3D
{
    public class CameraRig : MonoBehaviour
    {
        public string mode = "broadcast";
        public float camHeight = 48, camBack = 88;
        public Seat[] stands; public float blimp; // outdoors: seats to show the fans in, and how high the blimp is (0 under a roof)
        Camera cam;
        public Camera Cam => cam;
        Vector3 look, lookVel, posVel;
        Vector3 focus, focusVel; // the point of play, easing after the puck (it flies on passes and shots; a camera shouldn't)
        public string replayCam = ""; public float replaySide = 1f; // a replay's camera ("" when live)
        bool snapNext; string on = ""; // the camera that's on: a change of it is a cut
        public bool held; public Vector3 heldPos, heldLook; public float heldFov = 30f; // the audit's fixed camera (Bridge.Audit)
        /// Cut to wherever the camera should be next frame (into or out of a replay).
        public void Snap() { snapNext = true; }

        // what the bridge knows this frame
        public readonly List<Man> men = new List<Man>(); // everybody on the ice
        public readonly Director director = new Director(); public readonly Fade fade = new Fade();
        public Vector3 lead; public float deep; // where the pan should be, and how far into a zone play is for a while (0 to 1)
        public Vector3 cupAt; // where the Stanley Cup is, once it's out
        public float clock; public int carrier = -1; public bool fight, party; public float withHim; /* (0 to 1: staying with the man about to hit a one-timer) */ // the show's clock; a fight or a celebration on: `play` is the middle of it
        Vector3 pan, panVel; float span = 118f, spanVel, spanTo = 118f; // the game camera's, kept going while another is on
        float began; // when it was cut to, on the show's clock
        float slide, slideTo, slideVel; // how far the ice-level camera has gone along the boards to see past somebody
        float shotUntil = -1, shotNext, shotSide; Vector3 manAt, manFrom, spot; float goalUntil = -1; Vector3 goalAt; float goalSide;

        void Awake()
        {
            cam = gameObject.AddComponent<Camera>();
            cam.nearClipPlane = 1f; cam.farClipPlane = 3000f;
            cam.clearFlags = CameraClearFlags.SolidColor;
            cam.backgroundColor = new Color(0.03f, 0.03f, 0.04f);
            cam.fieldOfView = 30f;
            cam.allowHDR = true; // the lamps and LED boards go past white, for the bloom
            cam.allowMSAA = true;
            gameObject.AddComponent<AudioListener>();
            gameObject.AddComponent<PostFX>();
        }

        /// A moment for the director to cut to: "shot" (behind the net the puck is going at), "goal" (on the scorer, when no stoppage is planned: the last goal of a game).
        public void Cue(string what, Vector3 at, float side)
        {
            if (mode != "director") return;
            if (what == "goal") { if (goalUntil < clock - 20f || goalUntil > clock + 20f) { goalAt = at; goalSide = side; goalUntil = clock + 3.2f; } else if (clock < goalUntil) goalAt = at; }
            else if (clock >= shotNext || clock < shotNext - 30f) { shotSide = side; shotUntil = clock + 2.4f; shotNext = clock + 9f; } // (not again for a rebound: a truck lets a shot breathe)
        }

        public void Follow(Vector3 puck, float dt) => Follow(puck, puck, dt);

        /// Follow play: the puck, and the middle of the players nearest it (the close camera frames them, not an empty puck).
        /// A camera out in the stands (broadcast, or behind the net) sees through the seats and the upper
        /// deck in front of it: everything nearer than just outside the boards on its side is clipped.
        float NearClip()
        {
            Vector3 p = transform.position, f = transform.forward;
            Vector3 edge; if (blimp > 0 && p.y > 150f) return 20f;
            if (p.z < -ArenaBuilder.HW - 4f) edge = new Vector3(p.x, 4.4f, -ArenaBuilder.HW - 1.2f); // the near side, its glass and all
            else if (Mathf.Abs(p.x) > ArenaBuilder.HL + 2f) edge = new Vector3(Mathf.Sign(p.x) * (ArenaBuilder.HL + 1.5f), 8f, p.z); // behind an end
            else return cam.fieldOfView < 20f ? 2f : 1f;
            return Mathf.Max(1f, Vector3.Dot(edge - p, f) - 0.5f);
        }

        /// The game camera, `wide` feet of ice across its picture.
        void GameView(Vector3 at, float wide, out Vector3 pos, out Vector3 target, out float fov)
        {
            // broadcast: across from the benches at press level; tighter when play is deep in a zone
            pos = new Vector3(at.x * 0.55f, camHeight, -(ArenaBuilder.HW + camBack));
            target = new Vector3(at.x, 0f, Mathf.Clamp(at.z * 0.35f, -10f, 14f) + 4f - 20f * Mathf.InverseLerp(-20f, -37f, at.z));
            float dist = Vector3.Distance(pos, new Vector3(at.x, 0f, 4f)); // (not to where it points: the zoom would twitch as play goes back and forth across the ice)
            fov = 2f * Mathf.Atan(wide / 2f / dist) * Mathf.Rad2Deg / Mathf.Max(0.9f, cam.aspect) * 1.05f;
            // tilt up just enough that the bottom edge of the frame is the near boards (the seats between
            // the camera and the ice are clipped away below, and would otherwise show as a dark band)
            // (Hanging.Clear works out from the same sums how low a scoreboard can hang)
            Vector3 to = target - pos;
            float horiz = new Vector2(to.x, to.z).magnitude;
            float toBoards = (-ArenaBuilder.HW - pos.z) * horiz / Mathf.Max(1f, to.z);
            float low = Mathf.Lerp(4f, -4f, Mathf.InverseLerp(-20f, -37f, at.z)); // (down past the near boards when the play is along them: the men there are whole, over a strip of the front rows)
            float maxPitch = Mathf.Atan2(pos.y - low, toBoards) * Mathf.Rad2Deg - Mathf.Clamp(fov, 12f, 60f) / 2f;
            float pitch = Mathf.Atan2(-to.y, horiz) * Mathf.Rad2Deg;
            if (pitch > maxPitch) target.y = pos.y - Mathf.Tan(maxPitch * Mathf.Deg2Rad) * horiz;
        }

        /// The lens that shows `tall` feet from top to bottom at a distance.
        static float Lens(float tall, float far) => 2f * Mathf.Atan(tall / 2f / Mathf.Max(1f, far)) * Mathf.Rad2Deg;

        /// Two men squared up: the close camera goes round to the side of them, so neither has his back to it.
        Vector3 sideOn = new Vector3(-0.73f, 0f, -0.68f); float squared, closeSide = -1f; // (which side of the play the close camera is on: -1 the near one)
        float closeX = -1f, bare, alone; // which end of the play it's at (-1: the left), how long it's had nobody in its picture, and how much the puck's off by itself (0 to 1)
        public void Between(Vector2 line, float dt)
        {
            squared = Mathf.MoveTowards(squared, line.sqrMagnitude > 0.1f ? 1f : 0f, dt * 0.8f);
            if (line.sqrMagnitude < 0.1f) return;
            var s = new Vector3(-line.y, 0f, line.x).normalized;
            // (from the near side of the ice, unless it's been going round from there)
            if (squared < 0.1f ? s.z > 0f : Vector3.Dot(s, sideOn) < 0f) s = -s;
            sideOn = Vector3.Slerp(sideOn, s, 1f - Mathf.Exp(-dt / 0.7f)).normalized;
        }

        // photo mode: a camera that goes round a point, from as far off as you like
        public bool photo; Vector3 about; float far, turn, tilt, lens;
        public void Photo(string what, float x, float y)
        {
            if (what == "on")
            {
                var f = transform.forward; if (photo) return; photo = true; lens = cam.fieldOfView; turn = transform.eulerAngles.y; tilt = Mathf.DeltaAngle(0f, transform.eulerAngles.x);
                far = Mathf.Max(8f, Vector3.Distance(transform.position, look)); about = transform.position + f * far;
            }
            else if (what == "off") { if (photo) { photo = false; Snap(); } }
            else if (what == "orbit") { turn += x; tilt = Mathf.Clamp(tilt + y, -35f, 89f); }
            else if (what == "pan") { float k = 2f * far * Mathf.Tan(lens * 0.5f * Mathf.Deg2Rad); about += transform.right * (-x * k) + Vector3.ProjectOnPlane(transform.up, tilt > 25f ? Vector3.up : transform.forward) * (y * k); about = Inside(about, 0f); }
            else if (what == "walk") { var f = new Vector3(transform.forward.x, 0, transform.forward.z).normalized; about = Inside(about + (new Vector3(f.z, 0, -f.x) * x + f * y) * Mathf.Clamp(far * 0.03f, 0.25f, 4f), 0f); }
            else if (what == "dolly") far = Mathf.Clamp(far * x, 3f, blimp > 0 ? 700f : 230f);
            else if (what == "lens") lens = Mathf.Clamp(x, 6f, 80f);
        }
        /// Kept in the building (or, outdoors, somewhere near it).
        Vector3 Inside(Vector3 p, float low)
        {
            float x = blimp > 0 ? 520f : 190f, z = blimp > 0 ? 520f : 150f; return new Vector3(Mathf.Clamp(p.x, -x, x), Mathf.Clamp(p.y, low, blimp > 0 ? 420f : 92f), Mathf.Clamp(p.z, -z, z));
        }

        public void Follow(Vector3 puck, Vector3 play, float dt)
        {
            if (photo)
            {
                transform.position = Inside(about - Quaternion.Euler(tilt, turn, 0f) * Vector3.forward * far, 0.5f); transform.LookAt(about); cam.fieldOfView = lens;
                cam.nearClipPlane = Mathf.Abs(transform.position.x) < ArenaBuilder.HL && Mathf.Abs(transform.position.z) < ArenaBuilder.HW ? 0.3f : NearClip();
                // (out in the stands it sees through the seats in front of it, but never so far that the bottom of the picture is bare)
                float dip = transform.up.y * Mathf.Tan(lens * 0.5f * Mathf.Deg2Rad) - transform.forward.y; cam.nearClipPlane = Mathf.Max(0.3f, Mathf.Min(cam.nearClipPlane, dip > 0.01f ? transform.position.y / dip * 0.96f : 1f));
                QualitySettings.shadowDistance = Mathf.Clamp(Vector3.Distance(transform.position, about) + 60f, 60f, 260f);
                Shader.SetGlobalFloat("_Through", transform.position.z < -ArenaBuilder.HW - 4f && cam.nearClipPlane > 2f ? 1 : 0); Clear(true, dt, -1); on = "";
                return;
            }
            if (held)
            {
                transform.position = heldPos; transform.LookAt(heldLook);
                cam.nearClipPlane = 0.2f; cam.fieldOfView = heldFov;
                QualitySettings.shadowDistance = Mathf.Clamp(Vector3.Distance(heldPos, heldLook) + 45f, 60f, 260f);
                Shader.SetGlobalFloat("_Through", 0); Clear(true, dt, -1); on = "";
                return;
            }
            // which camera is on
            bool live = replayCam == ""; if (live && director.Timeout(clock, out float bench)) { play = lead = new Vector3(bench, 0f, 34f); puck = new Vector3(bench * 0.4f, 0f, 24f); } Director.Shot shot = default; string now = mode;
            if (!live) now = "replay " + replayCam;
            else if (director.CupNow(clock, out shot))
            {
                if (shot.kind == "man") { int k = Find(shot.id); if (k < 0 || Mathf.Abs(men[k].pos.y) > ArenaBuilder.HW - 1.5f) shot.kind = "crowd"; }
                now = shot.kind.StartsWith("wide") ? "broadcast" : $"{shot.kind} {shot.from:F1}"; if (shot.kind == "wide lap") play = lead = new Vector3(cupAt.x * 0.6f, 0f, cupAt.z * 0.6f);
            }
            else if (director.PreNow(clock, out shot))
            {
                if (shot.id >= 0 && Find(shot.id) < 0) shot.kind = "pre ice"; // (he isn't out yet)
                now = shot.kind == "wide" ? "broadcast" : $"{shot.kind} {shot.from:F1}"; play = lead = puck = Vector3.zero;
            }
            else if (mode == "director")
            {
                now = "broadcast";
                if (fight) { if (Director.FightClose(clock)) now = "fight"; }
                else if (director.Now(clock, out shot))
                {
                    int k = shot.kind == "man" ? Find(shot.id) : -1;
                    if (shot.kind == "man" && (k < 0 || Mathf.Abs(men[k].pos.y) > ArenaBuilder.HW - 1.5f)) shot.kind = "bench"; // (he's gone off: the camera stays with his bench)
                    if (shot.kind == "bench" && Benched(shot.home) < 4) shot.kind = "crowd"; // (hardly anybody there yet)
                    now = shot.kind == "bench" ? $"bench {shot.home}" : $"{shot.kind} {shot.from:F1}";
                }
                else if (clock < shotUntil && clock > shotUntil - 3f) now = "shot";
                else if (clock < goalUntil && clock > goalUntil - 4f) now = "goal";
            }
            bool cut = snapNext || now != on; bool first = snapNext; on = now; snapNext = false; if (cut) began = clock; float into = clock - began;

            // the game camera's pan and zoom, always going: it's ready when it's cut to
            Vector3 aim = fight || party ? play : lead; aim.x = Mathf.Clamp(aim.x, -78f, 78f); aim.y = 0;
            float want = fight ? 64f : party ? 84f : Mathf.Lerp(118f, 92f, deep);
            if (Mathf.Abs(want - spanTo) > 6f || want >= 117.9f && spanTo > 112f || want <= 92.1f && spanTo < 98f || fight || party) spanTo = want; // (it leaves a small change alone)
            if (first) { pan = aim; panVel = Vector3.zero; span = spanTo = want; spanVel = 0; focus = new Vector3(play.x, 0, play.z); focusVel = Vector3.zero; slideTo = slide = Slide(puck, 0); slideVel = 0; }
            pan = Vector3.SmoothDamp(pan, aim, ref panVel, Mathf.Lerp(0.3f, 0.9f, Mathf.InverseLerp(12f, 60f, Vector3.Distance(pan, aim))), Mathf.Infinity, Mathf.Max(dt, 1e-5f));
            span = Mathf.SmoothDamp(span, spanTo, ref spanVel, 1.3f, Mathf.Infinity, Mathf.Max(dt, 1e-5f));
            focus = Vector3.SmoothDamp(focus, new Vector3(play.x, 0, play.z), ref focusVel, Mathf.Lerp(0.6f, 0.35f, withHim));

            Vector3 pos, target; float fov, ease = 0.35f; bool rigid = false; int subject = -1;
            if (now == "replay side") { GameView(lead, 62f, out pos, out target, out fov); rigid = true; }
            else if (now == "replay net")
            {
                // low behind the glass at the end the play went to, looking back up the ice
                pos = new Vector3(replaySide * 104f, 8.5f, Mathf.Clamp(lead.z * 0.25f, -8f, 8f) - 6f);
                target = Vector3.Lerp(new Vector3(replaySide * 84f, 2f, 0f), new Vector3(puck.x, 1.8f, puck.z), 0.6f);
                fov = 34f; ease = 0.3f;
            }
            else if (now == "replay over")
            {
                // up over the crease, looking down into the net
                pos = new Vector3(replaySide * 72f, 23f, 0f);
                target = new Vector3(replaySide * 83.5f, 0f, Mathf.Clamp(puck.z * 0.2f, -4f, 4f));
                fov = 43f;
            }
            else if (now == "replay ice")
            {
                // low on the near side, close behind the play and facing the net it's going at, looking down a
                // little so the frame is the ice and the players rather than the crowd across
                pos = new Vector3(Mathf.Clamp(lead.x - replaySide * 22f + slide, -88f, 88f), 6.5f, Mathf.Max(-ArenaBuilder.HW + 3f, lead.z - 30f));
                target = new Vector3(Mathf.Lerp(lead.x, puck.x, 0.35f) + replaySide * 4f, 1.2f, Mathf.Lerp(lead.z, puck.z, 0.35f));
                fov = 40f;
            }
            else if (now == "ice")
            {
                // just inside the glass, at the boards
                pos = new Vector3(Mathf.Clamp(lead.x * 0.92f + slide, -90f, 90f), 5.4f, -ArenaBuilder.HW + 1.8f);
                { var p = Director.Inside(new Vector2(pos.x, pos.z), 1.8f); pos.x = p.x; pos.z = p.y; } // (round the corner of the rink)
                target = Vector3.Lerp(new Vector3(lead.x, 2f, lead.z), new Vector3(puck.x, 2f, puck.z), 0.25f);
                fov = 46f; ease = 0.3f;
            }
            else if (now == "close")
            {
                // close: trailing the play at head height, a little to the near side
                // trailing the play at head height from the near side, kept clear of the nets
                // (play coming back at it: it sets off early, by as long as it takes to follow, or they'd skate right under it and leave it looking down at bare ice)
                // (a puck sliding along with nobody near it: from farther off, so whoever's going for it is in the picture too)
                float near = 1e9f; foreach (var m in men) if (m.role >= 4) near = Mathf.Min(near, Vector2.Distance(m.pos, new Vector2(puck.x, puck.z)));
                alone = cut ? 0f : Mathf.MoveTowards(alone, fight || party ? 0f : Mathf.InverseLerp(7f, 18f, near), dt * 1.6f); float off = 1f + 0.8f * alone;
                Vector3 From(float side, float end)
                {
                    float backX = end * Mathf.Max(0f, end * focusVel.x) * 1.3f, backZ = side * Mathf.Max(0f, side * focusVel.z) * 1.3f;
                    return new Vector3(Mathf.Clamp(focus.x + backX + end * 16f * off, -78f, 78f), 7.5f, Mathf.Clamp(focus.z + backZ + side * 15f * off, -38f, 30f));
                }
                // (nobody in its picture, as when they all skate past it to centre after a goal, or by underneath it along the boards: it cuts to the other end of them)
                var mid = new Vector3(focus.x, 3f, focus.z);
                bare = !cut && !fight && !party && Seen(transform.position, transform.position + transform.forward, cam.fieldOfView) == 0 ? bare + dt : 0f;
                if (cut) { closeX = -1f; if (Seen(From(-1f, -1f), mid, 42f) < 2 && Seen(From(-1f, 1f), mid, 42f) >= 2) closeX = 1f; bare = 0f; }
                else if (bare > 0.3f && Seen(From(-1f, -closeX), mid, 42f) >= (bare > 0.8f ? 1 : 2)) { closeX = -closeX; bare = 0f; cut = true; }
                float Off(Vector3 p) => new Vector2(p.x - focus.x, p.z - focus.z).magnitude;
                // (and when it's up against the glass with the play in its own corner, it goes round to the other side of them)
                if (cut || focus.x * closeX < 60f) closeSide = -1f;
                if (Off(From(closeSide, closeX)) < 11f && Off(From(-closeSide, closeX)) > 13f) closeSide = -closeSide;
                pos = From(closeSide, closeX);
                // (a one-timer from down by the end boards: from up the ice of him, where there's room)
                float back = closeX * Mathf.Lerp(16f, -16f, Mathf.SmoothStep(0f, 1f, Mathf.InverseLerp(50f, 64f, focus.x * closeX)));
                pos = Vector3.Lerp(pos, new Vector3(Mathf.Clamp(focus.x + back, -78f, 78f), 7.5f, Mathf.Clamp(focus.z - 15f, -38f, 30f)), withHim);
                if (squared > 0f) { var at = focus + Quaternion.Euler(0f, 36f, 0f) * sideOn * 16f; /* (a linesman comes in square to them: not from behind him) */ pos = Vector3.Lerp(pos, new Vector3(Mathf.Clamp(at.x, -86f, 86f), 8.5f, Mathf.Clamp(at.z, -38f, 38f)), Mathf.SmoothStep(0f, 1f, squared)); }
                target = new Vector3(focus.x, 3f, focus.z);
                fov = 42f; ease = Mathf.Lerp(0.7f, 0.32f, withHim);
                // (turned toward the puck, and wide enough to have it in, when it gets away from the men)
                if (!fight && !party)
                {
                    var p = new Vector3(lead.x, 1.5f, lead.z); target = Vector3.Lerp(target, p, Mathf.Lerp(0.55f, 0.1f, withHim)); // (a one-timer: on him, and not off ahead to the net, till he's hit it)
                    fov = Mathf.Clamp(Vector3.Angle(target - transform.position, p - transform.position) * 1.7f + 12f, 42f, Mathf.Lerp(58f, 48f, withHim));
                    // a pass right across the ice: it looks ahead of itself, not at its own feet, till it has backed off far enough to see him
                    Vector3 ahead = focus - pos, gap = target - transform.position; ahead.y = gap.y = 0f; ahead.Normalize();
                    float under = 1f - Mathf.SmoothStep(0f, 1f, Mathf.InverseLerp(6f, 15f, Vector3.Dot(gap, ahead))); ease = Mathf.Lerp(ease, 0.32f, under);
                    var clear = transform.position + ahead * 24f; clear.y = 3f; target = Vector3.Lerp(target, clear, under);
                }
            }
            else if (now == "shot")
            {
                // low behind the net, looking back up the ice at the shooter
                pos = new Vector3(shotSide * 104f, 9f, -10f);
                target = Vector3.Lerp(new Vector3(shotSide * 80f, 2f, 0f), new Vector3(puck.x, 2f, puck.z), 0.6f);
                fov = 38f; ease = 0.3f;
            }
            else if (now == "goal")
            {
                pos = goalAt + new Vector3(-goalSide * 14f, 6f, -16f);
                // kept inside the rink: from out past the boards the glass and the crowd fill the frame
                pos.x = Mathf.Clamp(pos.x, -ArenaBuilder.HL + 6f, ArenaBuilder.HL - 6f);
                pos.z = Mathf.Clamp(pos.z, -ArenaBuilder.HW + 4f, ArenaBuilder.HW - 4f);
                target = goalAt + Vector3.up * 3.5f;
                fov = 34f;
            }
            else if (now == "fight")
            {
                if (cut) { var two = new Man { pos = new Vector2(play.x, play.z), role = -1, heading = squared > 0.05f ? Mathf.Atan2(sideOn.z, sideOn.x) * Mathf.Rad2Deg : -90f }; /* (from the side of the two of them, so neither has his back to it) */ var ring = men.FindAll(m => (m.pos - two.pos).sqrMagnitude > 25f); var p = Director.FaceOn(two, ring, 24f); spot = new Vector3(p.x, 6.4f, p.y) - play; }
                pos = play + spot; pos.y = 6.4f; { var p = Director.Inside(new Vector2(pos.x, pos.z), 4f); pos.x = p.x; pos.z = p.y; }
                target = new Vector3(play.x, 3.3f, play.z); fov = Lens(9.5f, Vector3.Distance(pos, target)); ease = 0.6f;
            }
            else if (shot.kind == "man")
            {
                // a long lens on one man, from in front of him, going part of the way with him
                var m = men[Find(shot.id)]; subject = m.role; var at = new Vector3(m.pos.x, 0, m.pos.y);
                if (cut) { var p = Director.FaceOn(m, men, 27f); manAt = at; manFrom = new Vector3(p.x, 6f, p.y); }
                pos = manFrom + (at - manAt) * 0.6f; { var p = Director.Inside(new Vector2(pos.x, pos.z), 4f); pos.x = p.x; pos.z = p.y; }
                target = at + new Vector3(m.vel.x, 0, m.vel.y) * 0.12f + Vector3.up * 4f; float far = Mathf.Max(9f, Vector3.Distance(pos, target));
                fov = Lens(Mathf.Lerp(6.4f, 5.6f, into / 3f), far); ease = 0.18f;
            }
            else if (shot.kind == "bench")
            {
                float bx = shot.home ? -21f : 21f, e = into / 3f;
                pos = new Vector3(bx * 0.45f + bx * 0.12f * e, 7.4f, ArenaBuilder.HW - 18f); target = new Vector3(bx, 5.6f, ArenaBuilder.HW + 4f); fov = 28f - 2f * e; rigid = true;
            }
            else if (shot.kind == "crowd")
            {
                // the fans across the ice, from over it (the home side's are everywhere; the visitors' are at one end)
                float cx = (shot.seed % 4) switch { 0 => -58f, 1 => 40f, 2 => -38f, _ => 60f }, e = into / 3f;
                pos = new Vector3(cx * 0.72f + 2.5f * e, 15f, 8f); target = new Vector3(cx + 1.5f * e, 14f, ArenaBuilder.HW + 22f); fov = 21f - 1.5f * e; rigid = true;
                if (stands != null && stands.Length > 0) { var s = stands[shot.seed % stands.Length]; var side = new Vector3(s.face.z, 0, -s.face.x); pos = s.pos + s.face * 34f + side * (9f - 2.5f * e) + Vector3.up * 5f; target = s.pos - s.face * 6f + side * (1.5f * e) + Vector3.up * 5f; fov = 34f - 2f * e; }
            }
            else if (now.StartsWith("cup ")) { CupView(shot, into, cut, out pos, out target, out fov); ease = 0.3f; rigid = shot.kind != "cup lap" && shot.kind != "cup mob" && shot.kind != "cup pile"; }
            else if (now.StartsWith("pre ")) { PreView(shot, into, out pos, out target, out fov); ease = 0.11f; rigid = shot.kind != "pre man" && shot.kind != "pre star"; }
            else if (shot.kind == "building" && blimp > 0 && shot.seed % 3 != 2)
            {
                // from the blimp, coming round the stadium
                float g = (shot.seed % 2 == 0 ? 236f : 304f) * Mathf.Deg2Rad + into * 0.022f; pos = new Vector3(Mathf.Cos(g) * blimp * 0.92f, blimp * 1.02f, Mathf.Sin(g) * blimp * 0.92f); target = new Vector3(0, 0, 14f); fov = 50f - into * 0.6f; rigid = true;
            }
            else if (shot.kind == "building")
            {
                float e = into / 3.6f, s = shot.seed % 2 == 0 ? 1f : -1f;
                pos = new Vector3((-86f + 8f * e) * s, 46f - 3f * e, -44f); target = new Vector3((30f + 6f * e) * s, 20f, 26f); fov = 66f; rigid = true;
            }
            else { GameView(pan, span, out pos, out target, out fov); rigid = true; now = on = "broadcast"; }

            // the ice-level cameras slide along to see past anybody in the way
            if (now == "ice" || now == "replay ice")
            {
                if (cut) { slide = slideTo = Slide(puck, 0); slideVel = 0; if (now == "ice") pos.x = Mathf.Clamp(lead.x * 0.92f + slide, -90f, 90f); }
                else slideTo = Slide(puck, slideTo);
                slide = Mathf.SmoothDamp(slide, slideTo, ref slideVel, 0.55f, Mathf.Infinity, Mathf.Max(dt, 1e-5f));
            }
            fov = Mathf.Clamp(fov, 5f, 68f);
            if (cut) { transform.position = pos; look = target; posVel = lookVel = Vector3.zero; cam.fieldOfView = fov; }
            else if (rigid) { transform.position = pos; look = target; posVel = lookVel = Vector3.zero; cam.fieldOfView = fov; } // (these are smooth already)
            else
            {
                transform.position = Vector3.SmoothDamp(transform.position, pos, ref posVel, ease);
                look = Vector3.SmoothDamp(look, target, ref lookVel, Mathf.Min(ease, 0.28f));
                cam.fieldOfView = Mathf.Lerp(cam.fieldOfView, fov, 1f - Mathf.Exp(-dt * 2.5f));
            }
            transform.LookAt(look);
            cam.nearClipPlane = NearClip();
            // shadows as far as the play and a bit beyond: the shorter their reach, the crisper they are
            QualitySettings.shadowDistance = Mathf.Clamp(Vector3.Distance(transform.position, look) + 60f, 80f, 260f);
            Shader.SetGlobalFloat("_Through", now == "broadcast" || now == "replay side" ? 1 : 0); // (the fans in front of the ice aren't drawn: Crowd.cginc)
            Clear(transform.position.y > 14f, dt, subject, cut, now == "fight" || shot.kind == "man" ? new Vector2(look.x, look.z) : (Vector2?)null);
        }

        Vector3 lapWay = Vector3.right;
        /// The shots of the celebration, and the handshakes, and the Cup.
        void CupView(Director.Shot shot, float into, bool cut, out Vector3 pos, out Vector3 target, out float fov)
        {
            float e = into / Mathf.Max(0.1f, shot.to - shot.from);
            switch (shot.kind)
            {
                case "cup mob":
                {
                    // low, going slowly round the pile of them
                    int k = Find(shot.id); if (cut || k >= 0) spot = k >= 0 ? new Vector3(men[k].pos.x, 0f, men[k].pos.y) : new Vector3(pan.x, 0f, pan.z);
                    float a = (-100f + 34f * e + (spot.x > 0f ? -30f : 30f)) * Mathf.Deg2Rad; var p = Director.Inside(new Vector2(spot.x + Mathf.Cos(a) * 25f, spot.z + Mathf.Sin(a) * 25f), 3f);
                    pos = new Vector3(p.x, 5.2f, p.y); target = spot + Vector3.up * 3.9f; fov = Lens(11.5f, Vector3.Distance(pos, target)); return;
                }
                case "cup pile":
                {
                    // from over their heads, down into the middle of it
                    int k = Find(shot.id); if (cut || k >= 0) spot = k >= 0 ? new Vector3(men[k].pos.x, 0f, men[k].pos.y) : new Vector3(pan.x, 0f, pan.z);
                    float a = (spot.x > 0f ? 205f : -25f) + 26f * e; pos = spot + new Vector3(Mathf.Cos(a * Mathf.Deg2Rad) * 15f, 15.5f - 1.5f * e, Mathf.Sin(a * Mathf.Deg2Rad) * 15f); { var p = Director.Inside(new Vector2(pos.x, pos.z), 1.5f); pos.x = p.x; pos.z = p.y; } target = spot + Vector3.up * 4f; fov = Lens(9f, Vector3.Distance(pos, target)); return;
                }
                case "cup line high": pos = new Vector3(-34f + 10f * e, 19f - 3f * e, -36f); target = new Vector3(2f, 2f, 0f); fov = 40f - 4f * e; return;
                case "cup line": pos = new Vector3(-13f + 7f * e, 5.6f, -13.5f); target = new Vector3(2.5f + 2f * e, 4f, 0.4f); fov = 32f; return;
                case "cup line low": pos = new Vector3(15f - 6f * e, 4.4f, -14.5f); target = new Vector3(-3f, 3.9f, 0.2f); fov = 33f; return;
                case "cup table": pos = StanleyCup.Table + new Vector3(3.4f - 2.2f * e, 4.2f, -11.5f + 1.6f * e); target = StanleyCup.Table + Vector3.up * 3.75f; fov = Lens(4.8f - 0.7f * e, Vector3.Distance(pos, target)); return;
                case "cup lift": pos = new Vector3(4.2f - 2.4f * e, 3.6f, -20f + 1.2f * e); target = new Vector3(0f, 4.6f + 0.8f * Mathf.SmoothStep(0f, 1f, e * 1.6f), -1.2f); fov = Lens(9.4f, Vector3.Distance(pos, target)); return;
                case "cup lap":
                {
                    // going on ahead of him, looking back at him with it, the crowd behind him
                    int k = Find(shot.id); var at = k >= 0 ? new Vector3(men[k].pos.x, 0f, men[k].pos.y) : new Vector3(cupAt.x, 0f, cupAt.z); if (k < 0 && cupAt.y < -5f) at = Vector3.zero;
                    var v = k >= 0 ? new Vector3(men[k].vel.x, 0f, men[k].vel.y) : Vector3.zero; if (cut) lapWay = v.magnitude > 3f ? v.normalized : new Vector3(0.75f, 0f, -0.66f);
                    // (stood still with it: from in front of him; and always a little to the inside of the ice)
                    var to = v.magnitude > 4f ? v.normalized : new Vector3(0.25f, 0f, -0.97f); lapWay = Vector3.Slerp(lapWay, to, 1f - Mathf.Exp(-Time.deltaTime * 1.6f)).normalized;
                    var in_ = (new Vector3(0f, 0f, -12f) - at); in_.y = 0f; pos = at + lapWay * 16.5f + in_.normalized * 5f; { var p = Director.Inside(new Vector2(pos.x, pos.z), 4f); pos.x = p.x; pos.z = p.y; }
                    pos.y = 4.2f; target = at + Vector3.up * 4.9f; fov = Mathf.Clamp(Lens(10.2f, Vector3.Distance(pos, target)), 18f, 50f); return;
                }
                default: // the picture: square on to them, closing in
                    e = Mathf.SmoothStep(0f, 1f, into / 9f); pos = new Vector3(0f, 7.4f - 1.6f * e, -39f + 9f * e); target = new Vector3(0f, 3.4f, -3f); fov = Lens(15f - 2.6f * e, Vector3.Distance(pos, target)); return;
            }
        }

        /// The shots of the pre-game show.
        void PreView(Director.Shot shot, float into, out Vector3 pos, out Vector3 target, out float fov)
        {
            float e = Mathf.SmoothStep(0f, 1f, into / Mathf.Max(0.1f, shot.to - shot.from)); int k = shot.id >= 0 ? Find(shot.id) : -1;
            switch (shot.kind)
            {
                case "pre out": pos = new Vector3(-6f + 5f * e, 8f - 1.5f * e, -13f); target = new Vector3(21f + 2f * e, 3.4f, 20f - 15f * e); fov = 40f - 6f * e; return; // over the boards and out to their line
                case "pre line": { float z = -13f + 26f * into / Mathf.Max(0.1f, shot.to - shot.from); pos = new Vector3(6.5f, 5.4f, z * 0.8f); target = new Vector3(25f, 4.1f, z); fov = Lens(9f, 18.6f); return; } // along it, face by face
                case "pre home": { float z = 13f - 26f * into / Mathf.Max(0.1f, shot.to - shot.from); pos = new Vector3(-8.5f, 5f, z * 0.8f); target = new Vector3(-25f, 4.2f, z); fov = Lens(8f, 16.6f); return; }
                case "pre high": pos = new Vector3(18f - 10f * e, 30f, -44f); target = new Vector3(0f, 0f, 2f); fov = 50f - 4f * e; return; // both lines, and the crest in the light
                case "pre man":
                case "pre star":
                {
                    // from centre ice: he comes toward it, then turns into his place on the line
                    var m = k >= 0 ? men[k].pos : new Vector2(-25f, 0f); float s = m.x > 0f && shot.kind == "pre star" ? -1f : 1f; bool star = shot.kind == "pre star";
                    float back = star ? 15f - 2f * e : 0f; // (a star's in close, from a little to one side)
                    pos = star ? new Vector3(m.x + s * back, 5f, m.y - 4.5f + 3f * e) : new Vector3(3.5f, 5.2f, Mathf.Lerp(-4f, Mathf.Clamp(m.y * 0.8f, -12f, 12f) - 3f, e));
                    target = new Vector3(m.x, star ? 4.4f : 3.7f, m.y); fov = Mathf.Clamp(Lens(star ? 5.6f - 0.6f * e : 9.4f - 2.2f * e, Vector3.Distance(pos, target)), 9f, 40f); return;
                }
                default: pos = new Vector3(-30f + 9f * e, 17f - 3f * e, -34f); target = new Vector3(2f, 0f, 3f); fov = 46f - 4f * e; return; // centre ice, in the dark
            }
        }

        /// How many of a side's players are at the bench.
        int Benched(bool home) { int n = 0; for (int i = 0; i < views.Length; i++) if (views[i] && views[i].gameObject.activeSelf && views[i].transform.position.z > ArenaBuilder.HW && views[i].transform.position.x < 0 == home) n++; return n; }

        /// How many of the players would be in a camera's picture, near enough to make out.
        int Seen(Vector3 from, Vector3 at, float lens)
        {
            Vector2 f = new Vector2(at.x - from.x, at.z - from.z).normalized; float half = Mathf.Atan(Mathf.Tan(lens * 0.5f * Mathf.Deg2Rad) * Mathf.Max(0.9f, cam.aspect)) * Mathf.Rad2Deg - 2f; int n = 0;
            foreach (var m in men) { if (m.role < 4 || Mathf.Abs(m.pos.y) > ArenaBuilder.HW) continue; Vector2 d = m.pos - new Vector2(from.x, from.z); if (d.magnitude > 6f && d.magnitude < 60f && Vector2.Angle(f, d) < half) n++; }
            return n;
        }

        int Find(int id) { for (int i = 0; i < men.Count; i++) if (men[i].id == id && id >= 0) return i; return -1; }

        /// How far along the boards from its usual place the ice-level camera sees the puck best.
        float Slide(Vector3 puck, float was)
        {
            float best = 0, least = 1e9f, home = lead.x * 0.92f; Vector2 at = new Vector2(puck.x, puck.z);
            for (int k = -8; k <= 8; k++)
            {
                float s = k * 4f, x = home + s; if (Mathf.Abs(x) > 90f) continue;
                var from = new Vector2(x, -ArenaBuilder.HW + 1.8f); float far = Vector2.Distance(from, at);
                float cost = Director.Blocked(from, at, men, far < 20f ? carrier : -1) + s * s * 0.0012f + Mathf.Abs(s - was) * 0.022f + Mathf.Max(0f, 17f - far) * 0.12f; // (not so near that the man with it fills the picture)
                if (cost < least) { least = cost; best = s; }
            }
            return best;
        }

        // --- the men by the lens ---------------------------------------------------------------------

        public PlayerView[] views = new PlayerView[0];
        /// Whether somebody is left out of the picture (too near the lens).
        public bool Unseen(int role) => role < views.Length && views[role] && fade.Gone(views[role]);
        void Clear(bool all, float dt, int subject, bool cut = true, Vector2? closeUp = null)
        {
            var c = transform.position; var eye = new Vector2(c.x, c.z); Vector2 to = closeUp.HasValue ? closeUp.Value - eye : Vector2.up; float far = to.magnitude; to /= Mathf.Max(far, 0.01f);
            for (int i = 0; i < men.Count; i++)
            {
                var m = men[i]; if (m.role >= views.Length || !views[m.role]) continue;
                float d = Vector2.Distance(m.pos, new Vector2(c.x, c.z)); bool his = m.role == subject || m.role == carrier; float least = (his ? 4f : 8f) + (Unseen(m.role) ? 1.5f : 0f);
                // (in a close-up, nor anybody who steps in front of whoever it's of)
                float along = Vector2.Dot(m.pos - eye, to); bool inFront = closeUp.HasValue && !his && along > 0f && along < far - 4.5f && Mathf.Abs((m.pos - eye).x * to.y - (m.pos - eye).y * to.x) < (Unseen(m.role) ? 3f : 2.3f);
                fade.To(views[m.role], all || d > least && !inFront ? 1f : 0f, dt, cut); // (all there or not: nobody half there for long)
            }
        }
    }
}
