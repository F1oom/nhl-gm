// The cameras:
//  - broadcast: the main game camera, high at centre ice opposite the benches (each
//    arena's height and distance from its profile), panning with the puck and zooming in
//    a little on play in a zone;
//  - director: cuts like a TV truck: the broadcast view, low behind the net on a shot,
//    and a tight shot of the scorer while play stops after a goal;
//  - ice: low along the near boards behind the glass, following the puck.
// And for replays (whatever the mode): low behind the net the play went at, or at ice level along the
// boards, cutting in and out (no glide across the jump in time).
using UnityEngine;

namespace Nhl3D
{
    public class CameraRig : MonoBehaviour
    {
        public string mode = "broadcast";
        public float camHeight = 48, camBack = 88;
        Camera cam;
        public Camera Cam => cam;
        Vector3 look, lookVel, posVel;
        float x, xVel;
        Vector3 focus, focusVel; // the point of play, easing after the puck (it flies on passes and shots; a camera shouldn't)
        string shot = "wide"; float shotUntil; Vector3 shotTarget; float shotSide;
        public string replayCam = ""; public float replaySide = 1f; // a replay's camera ("" when live)
        bool snapNext;
        /// Cut to wherever the camera should be next frame (into or out of a replay).
        public void Snap() { snapNext = true; }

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

        /// A moment for the director to cut to: "shot" (behind the net the puck is going at), "goal" (on the scorer).
        public void Cue(string what, Vector3 at, float side)
        {
            if (mode != "director") return;
            shot = what; shotTarget = at; shotSide = side;
            shotUntil = Time.time + (what == "goal" ? 3.2f : 2.2f);
        }

        public void Follow(Vector3 puck, float dt) => Follow(puck, puck, dt);

        /// Follow play: the puck, and the middle of the players nearest it (the close camera frames them, not an empty puck).
        /// A camera out in the stands (broadcast, or behind the net) sees through the seats and the upper
        /// deck in front of it: everything nearer than just outside the boards on its side is clipped.
        float NearClip()
        {
            Vector3 p = transform.position, f = transform.forward;
            Vector3 edge;
            if (p.z < -ArenaBuilder.HW - 4f) edge = new Vector3(p.x, 9f, -ArenaBuilder.HW - 2.5f); // the near side
            else if (Mathf.Abs(p.x) > ArenaBuilder.HL + 2f) edge = new Vector3(Mathf.Sign(p.x) * (ArenaBuilder.HL + 1.5f), 8f, p.z); // behind an end
            else return 1f;
            return Mathf.Max(1f, Vector3.Dot(edge - p, f) - 0.5f);
        }

        /// Two men squared up: the close camera goes round to the side of them, so neither has his back to it.
        Vector3 sideOn = new Vector3(-0.73f, 0f, -0.68f); float squared;
        public void Between(Vector2 line, float dt)
        {
            squared = Mathf.MoveTowards(squared, line.sqrMagnitude > 0.1f ? 1f : 0f, dt * 0.8f);
            if (line.sqrMagnitude < 0.1f) return;
            var s = new Vector3(-line.y, 0f, line.x).normalized;
            // (from the near side of the ice, unless it's been going round from there)
            if (squared < 0.1f ? s.z > 0f : Vector3.Dot(s, sideOn) < 0f) s = -s;
            sideOn = Vector3.Slerp(sideOn, s, 1f - Mathf.Exp(-dt / 0.7f)).normalized;
        }

        public void Follow(Vector3 puck, Vector3 play, float dt)
        {
            if (shot != "wide" && Time.time > shotUntil) shot = "wide";
            Vector3 pos, target; float fov;
            if (snapNext) { x = Mathf.Clamp(puck.x, -78f, 78f); xVel = 0f; focus = new Vector3(play.x, 0, play.z); focusVel = Vector3.zero; } // a cut: where the play is now, not easing over from before
            x = Mathf.SmoothDamp(x, Mathf.Clamp(puck.x, -78f, 78f), ref xVel, 0.55f); // (0.9 trailed a rush out of the frame)
            focus = Vector3.SmoothDamp(focus, new Vector3(play.x, 0, play.z), ref focusVel, 0.6f);
            if (replayCam == "net")
            {
                // low behind the glass at the end the play went to, looking back up the ice
                pos = new Vector3(replaySide * 104f, 8.5f, Mathf.Clamp(puck.z * 0.25f, -8f, 8f) - 6f);
                target = new Vector3(puck.x, 1.8f, puck.z);
                fov = 36f;
            }
            else if (replayCam == "ice")
            {
                // low on the near side, close behind the play and facing the net it's going at, looking down a
                // little so the frame is the ice and the players rather than the crowd across
                pos = new Vector3(Mathf.Clamp(focus.x - replaySide * 18f, -88f, 88f), 6.5f, Mathf.Max(-ArenaBuilder.HW + 3f, focus.z - 28f));
                target = new Vector3(focus.x + replaySide * 5f, 0.6f, focus.z);
                fov = 42f;
            }
            else if (mode == "ice")
            {
                pos = new Vector3(x * 0.92f, 5.2f, -ArenaBuilder.HW + 1.8f); // just inside the glass, at the boards
                target = new Vector3(puck.x, 1.5f, puck.z);
                fov = 48f;
            }
            else if (mode == "close")
            {
                // close: trailing the play at head height, a little to the near side
                // trailing the play at head height from the near side, kept clear of the nets
                pos = new Vector3(Mathf.Clamp(focus.x - 16f, -78f, 78f), 7.5f, Mathf.Clamp(focus.z - 15f, -38f, 30f));
                if (squared > 0f) { var at = focus + Quaternion.Euler(0f, 36f, 0f) * sideOn * 16f; /* (a linesman comes in square to them: not from behind him) */ pos = Vector3.Lerp(pos, new Vector3(Mathf.Clamp(at.x, -86f, 86f), 8.5f, Mathf.Clamp(at.z, -38f, 38f)), Mathf.SmoothStep(0f, 1f, squared)); }
                target = new Vector3(focus.x, 3f, focus.z);
                fov = 42f;
            }
            else if (mode == "director" && shot == "shot")
            {
                // low behind the net, looking back up the ice at the shooter
                pos = new Vector3(shotSide * 104f, 9f, -10f);
                target = new Vector3(puck.x, 2f, puck.z);
                fov = 38f;
            }
            else if (mode == "director" && shot == "goal")
            {
                pos = shotTarget + new Vector3(-shotSide * 14f, 6f, -16f);
                // kept inside the rink: from out past the boards the glass and the crowd fill the frame
                pos.x = Mathf.Clamp(pos.x, -ArenaBuilder.HL + 6f, ArenaBuilder.HL - 6f);
                pos.z = Mathf.Clamp(pos.z, -ArenaBuilder.HW + 4f, ArenaBuilder.HW - 4f);
                target = shotTarget + Vector3.up * 3.5f;
                fov = 34f;
            }
            else
            {
                // broadcast: across from the benches at press level; tighter when play is deep in a zone
                float deep = Mathf.InverseLerp(30f, 80f, Mathf.Abs(puck.x));
                pos = new Vector3(x * 0.55f, camHeight, -(ArenaBuilder.HW + camBack));
                target = new Vector3(Mathf.Lerp(x, puck.x, 0.6f), 0f, Mathf.Clamp(puck.z * 0.35f, -10f, 14f) + 4f);
                float dist = Vector3.Distance(pos, target);
                float span = Mathf.Lerp(118f, 92f, deep); // feet of ice across the frame
                fov = 2f * Mathf.Atan(span / 2f / dist) * Mathf.Rad2Deg / Mathf.Max(0.9f, cam.aspect) * 1.05f;
                // tilt up just enough that the bottom edge of the frame is the near boards (the seats between
                // the camera and the ice are clipped away below, and would otherwise show as a dark band)
                Vector3 to = target - pos;
                float horiz = new Vector2(to.x, to.z).magnitude;
                float toBoards = (-ArenaBuilder.HW - pos.z) * horiz / Mathf.Max(1f, to.z);
                float maxPitch = Mathf.Atan2(pos.y - 4f, toBoards) * Mathf.Rad2Deg - Mathf.Clamp(fov, 12f, 60f) / 2f;
                float pitch = Mathf.Atan2(-to.y, horiz) * Mathf.Rad2Deg;
                if (pitch > maxPitch) target.y = pos.y - Mathf.Tan(maxPitch * Mathf.Deg2Rad) * horiz;
            }
            bool cut = snapNext || (mode == "director" && replayCam == "" && Vector3.Distance(transform.position, pos) > 60f);
            if (cut) { transform.position = pos; look = target; posVel = Vector3.zero; lookVel = Vector3.zero; if (snapNext) cam.fieldOfView = Mathf.Clamp(fov, 12f, 60f); snapNext = false; }
            else
            {
                transform.position = Vector3.SmoothDamp(transform.position, pos, ref posVel, replayCam != "" ? 0.3f : mode == "broadcast" ? 0.6f : mode == "close" ? 0.7f : 0.35f);
                look = Vector3.SmoothDamp(look, target, ref lookVel, 0.25f);
            }
            transform.LookAt(look);
            cam.nearClipPlane = NearClip();
            cam.fieldOfView = Mathf.Lerp(cam.fieldOfView, Mathf.Clamp(fov, 12f, 60f), Mathf.Clamp01(dt * 3f));
        }
    }
}
