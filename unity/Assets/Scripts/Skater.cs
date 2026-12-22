// A procedural hockey player (or official), built and animated in code.
//
// Build: rounded shoulder pads and chest under the jersey (hem and sleeve stripes in the
// trim colour, the name and number on the back), padded pants, socks with stripes,
// skates with holders and steel blades, gloves, a helmet with ear guards and a visor;
// goalies get a chest protector, leg pads, a blocker, a catching glove, a caged mask and
// the wide-paddled stick; referees and linesmen wear the stripes (referees with orange
// armbands).
//
// Animation (from speed, turning and what he's doing, every frame):
//  - legs by two-bone IK to where each skate should be: the stride (each skate pushes out
//    to the side and back, then recovers under the body), crossovers in tight turns,
//    backward C-cuts when he's skating backward facing the play (defenders), a glide;
//  - the body leans forward with speed, rolls into turns and over the pushing leg;
//  - the stick runs from the top hand to a blade on the ice, with both hands (IK) on it:
//    stickhandling sweeps with the puck, one hand off and the arm swinging at speed
//    without it, wrist shots and slap shots (a wind-up from far out), passes, a body
//    check, the faceoff crouch, arms up to celebrate;
//  - the head follows the puck;
//  - goalies: the crouched stance squared to the puck, shuffles, the butterfly on a save.
using UnityEngine;

namespace Nhl3D
{
    public class Skater : PlayerView
    {
        public bool goalie, official, defence;
        Transform body, torso, head, hipL, hipR, kneeL, kneeR, footL, footR, shL, shR, elL, elR, handL, handR, stick, blade;
        float w = 1f;
        const float Thigh = 1.32f, Shin = 1.3f, Ankle = 0.42f, UpperArm = 1.0f, Fore = 0.95f;
        float phase, speed, yaw, turnRate, actStart, lastYaw;
        Vector3 lastPos, vel;
        int act = -1;
        bool first = true, backward;
        Vector3 puckAt;

        public static Skater Make(Transform parent, RoleData role, Color jersey, Color trim, Color pants, Color helmet, Font font)
        {
            var go = new GameObject($"{role.kind} {role.name}");
            go.transform.SetParent(parent, false);
            var s = go.AddComponent<Skater>();
            s.goalie = role.kind == "G";
            s.official = role.kind == "ref" || role.kind == "lines";
            s.defence = role.kind == "D";
            s.Build(role, jersey, trim, pants, helmet, font);
            return s;
        }

        // --- the build ---------------------------------------------------------------------------

        static Texture2D stripes;
        static Texture2D Stripes()
        {
            if (stripes) return stripes;
            stripes = new Texture2D(64, 4, TextureFormat.RGBA32, false) { wrapMode = TextureWrapMode.Repeat, filterMode = FilterMode.Bilinear };
            for (int x = 0; x < 64; x++) for (int y = 0; y < 4; y++) stripes.SetPixel(x, y, (x / 4) % 2 == 0 ? new Color(0.06f, 0.06f, 0.06f) : new Color(0.95f, 0.95f, 0.95f));
            stripes.Apply();
            return stripes;
        }

        GameObject P(PrimitiveType t, Transform parent, Vector3 pos, Vector3 scale, Material m, Vector3? euler = null)
            => MeshKit.Prim(t, t.ToString(), parent, pos, scale, m, euler.HasValue ? Quaternion.Euler(euler.Value) : (Quaternion?)null);

        Transform J(string name, Transform parent, Vector3 pos)
        {
            var t = new GameObject(name).transform; t.SetParent(parent, false); t.localPosition = pos; return t;
        }

        void Build(RoleData role, Color jersey, Color trim, Color pants, Color helmet, Font font)
        {
            w = goalie ? 1.22f : 1f;
            var jm = official ? Mats.Lit(Color.white, 0.2f, 0, Stripes()) : Mats.Lit(jersey, 0.22f);
            var tm = Mats.Lit(trim, 0.25f);
            var pm = Mats.Lit(pants, 0.35f);
            var hm = Mats.Lit(helmet, 0.85f, 0.1f);
            var black = Mats.Lit(new Color(0.05f, 0.05f, 0.055f), 0.55f);
            var white = Mats.Lit(new Color(0.93f, 0.93f, 0.93f), 0.45f);
            var steel = Mats.Lit(new Color(0.82f, 0.84f, 0.88f), 0.9f, 0.95f);
            var skin = Mats.Lit(new Color(0.86f, 0.69f, 0.57f), 0.35f);
            var glove = official ? black : Mats.Lit(Color.Lerp(pants, trim, 0.25f), 0.35f);

            body = J("Body", transform, new Vector3(0, 3.0f, 0));
            // pants (padded shorts), the hips
            P(PrimitiveType.Sphere, body, new Vector3(0, -0.3f, 0), new Vector3(1.28f * w, 0.95f, 0.88f * w), pm);
            P(PrimitiveType.Sphere, body, new Vector3(0, -0.64f, 0), new Vector3(1.12f * w, 0.32f, 0.82f * w), pm);
            torso = J("Torso", body, new Vector3(0, 0.1f, 0));
            // the jersey over the pads: chest, belly, the big shoulders, a hem stripe
            P(PrimitiveType.Capsule, torso, new Vector3(0, 0.45f, 0), new Vector3(1.12f * w, 0.6f, 0.76f * w), jm);
            P(PrimitiveType.Sphere, torso, new Vector3(0, 1.08f, 0), new Vector3(1.38f * w, 1.55f, 0.86f * w), jm);
            P(PrimitiveType.Sphere, torso, new Vector3(0, 1.6f, 0), new Vector3(1.86f * w, 0.58f, 0.94f * w), jm);
            if (!official)
            {
                P(PrimitiveType.Sphere, torso, new Vector3(0, 0.12f, 0), new Vector3(1.18f * w, 0.2f, 0.8f * w), tm);
                P(PrimitiveType.Sphere, torso, new Vector3(0, 0.3f, 0), new Vector3(1.16f * w, 0.12f, 0.79f * w), Mats.Lit(jersey.grayscale > 0.8f ? trim * 0.7f : Color.white, 0.25f));
            }
            if (goalie) P(PrimitiveType.Sphere, torso, new Vector3(0, 1.0f, 0.18f), new Vector3(1.7f, 1.6f, 1.0f), jm); // the chest protector under it
            P(PrimitiveType.Capsule, torso, new Vector3(0, 1.98f, 0), new Vector3(0.38f, 0.22f, 0.38f), skin); // neck
            head = J("Head", torso, new Vector3(0, 2.28f, 0.02f));
            P(PrimitiveType.Sphere, head, new Vector3(0, -0.02f, 0.06f), new Vector3(0.6f, 0.72f, 0.66f), skin);
            if (goalie)
            {
                P(PrimitiveType.Sphere, head, new Vector3(0, 0.05f, 0.02f), new Vector3(0.78f, 0.86f, 0.86f), Mats.Lit(Color.Lerp(jersey, Color.white, 0.25f), 0.9f, 0.2f));
                P(PrimitiveType.Sphere, head, new Vector3(0, -0.12f, 0.34f), new Vector3(0.52f, 0.5f, 0.2f), steel); // the cage
            }
            else
            {
                P(PrimitiveType.Sphere, head, new Vector3(0, 0.16f, -0.03f), new Vector3(0.78f, 0.6f, 0.88f), hm); // the shell
                P(PrimitiveType.Sphere, head, new Vector3(0, 0.08f, 0.34f), new Vector3(0.66f, 0.16f, 0.2f), hm); // the brim
                foreach (float sx in new[] { -1f, 1f }) P(PrimitiveType.Sphere, head, new Vector3(0.33f * sx, -0.02f, 0.02f), new Vector3(0.14f, 0.32f, 0.3f), hm); // ear guards
                if (!official) P(PrimitiveType.Sphere, head, new Vector3(0, -0.02f, 0.33f), new Vector3(0.58f, 0.2f, 0.12f), Mats.Glass(new Color(0.75f, 0.85f, 0.95f, 0.35f))); // the visor
            }
            // the name and number on the back
            if (font != null && !official && role.number >= 0)
            {
                var ink = trim.grayscale > 0.55f && jersey.grayscale > 0.55f ? new Color(0.08f, 0.08f, 0.1f) : trim;
                Text(font, torso, role.number.ToString(), new Vector3(0, 1.0f, -0.45f * w), 0.08f, ink);
                var last = role.name.Contains(" ") ? role.name.Substring(role.name.LastIndexOf(' ') + 1) : role.name;
                Text(font, torso, last.ToUpperInvariant(), new Vector3(0, 1.58f, -0.48f * w), 0.026f, ink);
            }
            if (role.kind == "ref") foreach (float sx in new[] { -1f, 1f }) P(PrimitiveType.Cylinder, torso, new Vector3(1.0f * sx, 1.25f, 0), new Vector3(0.42f, 0.12f, 0.42f), Mats.Lit(new Color(1f, 0.42f, 0.05f), 0.3f));

            // arms: shoulder → elbow → hand, the sleeve in the jersey colour with a stripe, an elbow pad, the glove
            shL = J("ShoulderL", torso, new Vector3(-0.86f * w, 1.55f, 0));
            shR = J("ShoulderR", torso, new Vector3(0.86f * w, 1.55f, 0));
            foreach (var (sh, side) in new[] { (shL, -1f), (shR, 1f) })
            {
                P(PrimitiveType.Capsule, sh, new Vector3(0, -UpperArm * 0.5f, 0), new Vector3(0.36f * w, UpperArm * 0.55f, 0.36f * w), jm);
                if (!official) P(PrimitiveType.Sphere, sh, new Vector3(0, -UpperArm * 0.62f, 0), new Vector3(0.38f * w, 0.13f, 0.38f * w), tm);
                var el = J(side < 0 ? "ElbowL" : "ElbowR", sh, new Vector3(0, -UpperArm, 0));
                P(PrimitiveType.Capsule, el, new Vector3(0, -Fore * 0.45f, 0), new Vector3(0.32f * w, Fore * 0.5f, 0.32f * w), official ? jm : glove);
                var hand = J(side < 0 ? "HandL" : "HandR", el, new Vector3(0, -Fore, 0));
                if (goalie && side < 0) P(PrimitiveType.Sphere, hand, new Vector3(-0.05f, 0, 0.1f), new Vector3(0.62f, 0.7f, 0.72f), white); // the catching glove
                else if (goalie) P(PrimitiveType.Cube, hand, new Vector3(0.12f, 0, 0.12f), new Vector3(0.12f, 0.95f, 0.65f), white); // the blocker
                else P(PrimitiveType.Sphere, hand, Vector3.zero, new Vector3(0.42f, 0.42f, 0.52f), glove);
                if (side < 0) { elL = el; handL = hand; } else { elR = el; handR = hand; }
            }

            // legs: hip → knee → ankle (IK), the sock with stripes (or the goalie's pad), the skate
            hipL = J("HipL", body, new Vector3(-0.36f * w, -0.62f, 0));
            hipR = J("HipR", body, new Vector3(0.36f * w, -0.62f, 0));
            foreach (var (hip, side) in new[] { (hipL, -1f), (hipR, 1f) })
            {
                P(PrimitiveType.Capsule, hip, new Vector3(0, -Thigh * 0.5f, 0), new Vector3(0.46f * w, Thigh * 0.55f, 0.46f * w), pm);
                var knee = J(side < 0 ? "KneeL" : "KneeR", hip, new Vector3(0, -Thigh, 0));
                if (goalie)
                {
                    P(PrimitiveType.Cube, knee, new Vector3(0, -Shin * 0.45f, 0.22f), new Vector3(0.82f, Shin * 1.2f, 0.62f), white);
                    P(PrimitiveType.Cube, knee, new Vector3(0, -Shin * 0.45f, 0.54f), new Vector3(0.84f, 0.16f, 0.04f), Mats.Lit(jersey, 0.3f));
                }
                else
                {
                    P(PrimitiveType.Capsule, knee, new Vector3(0, -Shin * 0.5f, 0), new Vector3(0.36f, Shin * 0.55f, 0.36f), official ? black : jm);
                    if (!official) P(PrimitiveType.Sphere, knee, new Vector3(0, -Shin * 0.55f, 0), new Vector3(0.38f, 0.12f, 0.38f), tm);
                }
                var foot = J(side < 0 ? "FootL" : "FootR", knee, new Vector3(0, -Shin, 0));
                P(PrimitiveType.Sphere, foot, new Vector3(0, -0.12f, 0.12f), new Vector3(0.36f, 0.38f, 0.95f), black); // the boot
                P(PrimitiveType.Cube, foot, new Vector3(0, -0.3f, 0.12f), new Vector3(0.12f, 0.14f, 0.95f), white); // the holder
                P(PrimitiveType.Cube, foot, new Vector3(0, -0.4f, 0.12f), new Vector3(0.04f, 0.08f, 1.02f), steel); // the blade
                if (side < 0) { kneeL = knee; footL = foot; } else { kneeR = knee; footR = foot; }
            }

            // the stick: a shaft from the top hand to the blade (built along +z; scaled to reach the ice every frame)
            if (!official)
            {
                stick = J("Stick", transform, Vector3.zero);
                var tape = Mats.Lit(goalie ? Color.white : new Color(0.07f, 0.07f, 0.08f), 0.55f);
                P(PrimitiveType.Cube, stick, new Vector3(0, 0, 0.5f), new Vector3(goalie ? 0.11f : 0.08f, goalie ? 0.12f : 0.1f, 1f), tape);
                if (goalie) P(PrimitiveType.Cube, stick, new Vector3(0, 0, 0.82f), new Vector3(0.12f, 0.32f, 0.36f), tape); // the paddle
                blade = J("Blade", stick, new Vector3(0, 0, 1f));
                P(PrimitiveType.Cube, blade, new Vector3(goalie ? -0.55f : -0.42f, 0.02f, 0.05f), new Vector3(goalie ? 1.2f : 0.95f, goalie ? 0.36f : 0.24f, 0.06f), tape);
                P(PrimitiveType.Cube, blade, new Vector3(goalie ? -0.55f : -0.42f, 0.02f, 0.05f), new Vector3(goalie ? 1.0f : 0.7f, goalie ? 0.3f : 0.2f, 0.065f), white); // the tape
            }
            lastPos = transform.position;
        }

        static void Text(Font font, Transform parent, string text, Vector3 at, float size, Color c)
        {
            var go = new GameObject("Text");
            go.transform.SetParent(parent, false);
            go.transform.localPosition = at;
            go.transform.localRotation = Quaternion.Euler(0, 180, 0);
            go.transform.localScale = Vector3.one * size;
            var t = go.AddComponent<TextMesh>();
            t.font = font; t.fontSize = 64; t.characterSize = 0.5f; t.anchor = TextAnchor.MiddleCenter; t.alignment = TextAlignment.Center; t.fontStyle = FontStyle.Bold;
            t.text = text; t.color = c;
            go.GetComponent<MeshRenderer>().sharedMaterial = font.material;
        }

        // --- the pose ----------------------------------------------------------------------------

        /// Move to a pose from the timeline: position on the ice (x, z), heading in degrees (0 = +x), the act, the puck.
        public override void Pose(Vector2 pos, float heading, int a, bool hasPuck, Vector3 puck, float dt)
        {
            var p = new Vector3(pos.x, floorY, pos.y);
            puckAt = puck;
            if (first) { lastPos = p; yaw = 90f - heading; lastYaw = yaw; first = false; }
            var v = dt > 0 ? (p - lastPos) / dt : Vector3.zero;
            vel = Vector3.Lerp(vel, v, Mathf.Clamp01(dt * 8f));
            speed = vel.magnitude;
            lastPos = p;
            transform.position = p;
            if (a != act) { act = a; actStart = Time.time; }

            // which way he faces: where he's going, except skating backward facing the puck (a defender's
            // gap), and a goalie always squares up to it
            Vector3 toPuck = puck - p; toPuck.y = 0;
            float want = 90f - heading;
            backward = false;
            if (goalie || official) { if (toPuck.sqrMagnitude > 1f) want = Quaternion.LookRotation(goalie ? toPuck : (speed > 6 ? vel : toPuck)).eulerAngles.y; }
            else if (!hasPuck && speed > 3f && speed < 26f && toPuck.sqrMagnitude > 4f && Vector3.Dot(vel.normalized, toPuck.normalized) < -0.35f && act != Act.Bench && act != Act.Box)
            { want = Quaternion.LookRotation(toPuck).eulerAngles.y; backward = true; }
            float step = Mathf.DeltaAngle(yaw, want);
            yaw += Mathf.Clamp(step, -600f * dt, 600f * dt);
            turnRate = Mathf.Lerp(turnRate, dt > 0 ? Mathf.DeltaAngle(lastYaw, yaw) / dt : 0, Mathf.Clamp01(dt * 6f));
            lastYaw = yaw;
            transform.rotation = Quaternion.Euler(0, yaw, 0);
            Animate(hasPuck, dt);
        }

        void Animate(bool hasPuck, float dt)
        {
            float k = Mathf.Clamp01(speed / 28f);
            float since = Time.time - actStart;
            float cadence = backward ? 1.3f : 1.1f;
            phase += dt * (0.6f + speed * 0.075f) * cadence * Mathf.PI * 2f;
            bool gliding = speed < 3.5f;
            bool cross = !backward && !goalie && speed > 12f && Mathf.Abs(turnRate) > 70f;
            float crouch = goalie ? 0.75f : official ? 0.12f : 0.22f + 0.3f * k;
            float hipY = 3.55f - crouch; // the hip joints sit 0.62 ft below this
            float lean = goalie ? 14f : official ? 6f + 8f * k : backward ? 4f : 10f + 24f * k;
            float roll = Mathf.Clamp(-turnRate * speed * 0.004f, -18f, 18f); // into the turn

            // the skates (in his own frame: x to his right, z ahead, y up)
            Vector3 fl, fr;
            if (goalie)
            {
                fl = new Vector3(-0.95f, 0.42f, 0.1f); fr = new Vector3(0.95f, 0.42f, 0.1f);
                if (act == Act.Save || act == Act.Beaten) { hipY = 1.25f; fl = new Vector3(-1.9f, 0.3f, -0.7f); fr = new Vector3(1.9f, 0.3f, -0.7f); lean = 4f; }
                else if (speed > 2f) { float sh = Mathf.Sin(phase) * 0.35f; fl.x += sh; fr.x += sh; } // the shuffle
            }
            else if (gliding)
            {
                fl = new Vector3(-0.55f, 0.42f, 0.15f); fr = new Vector3(0.55f, 0.42f, -0.05f);
            }
            else
            {
                fl = Stride(-1f, phase, k, cross && turnRate < 0);
                fr = Stride(1f, phase + Mathf.PI, k, cross && turnRate > 0);
                roll += Mathf.Sin(phase) * 5f * k; // over the pushing leg
            }

            switch (act)
            {
                case Act.Lineup: case Act.Check: case Act.Shove: lean += 22f; hipY -= 0.25f; roll += 12f; break;
                case Act.Faceoff: lean = goalie ? lean : 48f; hipY -= goalie ? 0f : 0.55f; fl = new Vector3(-0.85f, 0.42f, 0.1f); fr = new Vector3(0.85f, 0.42f, 0.1f); break;
                case Act.Celebrate: lean = -4f; break;
            }

            body.localPosition = new Vector3(0, hipY, 0);
            body.localRotation = Quaternion.Euler(lean * 0.35f, 0, roll);
            torso.localRotation = Quaternion.Euler(lean * 0.65f, 0, 0);
            Leg(hipL, kneeL, footL, transform.TransformPoint(fl));
            Leg(hipR, kneeR, footR, transform.TransformPoint(fr));

            // the head follows the puck
            var look = puckAt - head.position;
            if (look.sqrMagnitude > 0.5f)
            {
                var want = Quaternion.LookRotation(look);
                var rel = Quaternion.Inverse(torso.rotation) * want;
                var e = rel.eulerAngles;
                float yawH = Mathf.Clamp(Mathf.DeltaAngle(0, e.y), -70f, 70f), pitch = Mathf.Clamp(Mathf.DeltaAngle(0, e.x), -30f, 45f);
                head.localRotation = Quaternion.Slerp(head.localRotation, Quaternion.Euler(pitch, yawH, 0), Mathf.Clamp01(dt * 8f));
            }

            if (official) { Officials(k); return; }
            Hands(hasPuck, k, since);
        }

        /// Where a skate is in the stride (side -1 left, +1 right): out to the side and back on the push, lifted and back under on the recovery.
        Vector3 Stride(float side, float ph, float k, bool crossOver)
        {
            float psi = Mathf.Repeat(ph, Mathf.PI * 2f);
            float reach = 0.55f + 1.25f * k;
            Vector3 under = new Vector3(side * 0.42f, 0.42f, 0.35f);
            Vector3 pushed = backward ? new Vector3(side * (0.42f + reach * 0.85f), 0.42f, 0.55f * k) : new Vector3(side * (0.42f + reach), 0.42f, -0.95f * k);
            if (psi < Mathf.PI)
            {
                float t = psi / Mathf.PI; t = t * t * (3 - 2 * t);
                return Vector3.Lerp(under, pushed, t);
            }
            float r = (psi - Mathf.PI) / Mathf.PI;
            // the recovery: up and back under the body (crossing over in front of the other skate in a tight turn)
            Vector3 land = crossOver ? new Vector3(-side * 0.35f, 0.42f, 0.55f) : under;
            return Vector3.Lerp(pushed, land, r) + Vector3.up * Mathf.Sin(r * Mathf.PI) * (0.25f + 0.25f * k);
        }

        void Hands(bool hasPuck, float k, float since)
        {
            // the blade's spot on the ice (his frame), and whether the right hand is on the stick
            Vector3 b = goalie ? new Vector3(0.15f, 0.05f, 1.7f) : new Vector3(0.75f, 0.05f, 2.5f);
            bool rightOn = true;
            Vector3 lh = Vector3.zero, rh = Vector3.zero; bool freeHands = false;
            if (!goalie && hasPuck && act != Act.Shoot && act != Act.Backhand && act != Act.Pass) b.x = Mathf.Sin(phase * 1.6f) * 1.1f + 0.3f; // stickhandling
            else if (!goalie && !hasPuck && speed > 20f && act == Act.Skate) rightOn = false; // one hand on it, the other arm pumping
            float far = Mathf.Abs(transform.position.x) < 60f ? 1f : 0f; // a long way out: a slap shot
            switch (act)
            {
                case Act.Backhand: b = Vector3.Lerp(new Vector3(-1.8f, 0.05f, 0.8f), new Vector3(0.3f, 0.9f, 3.4f), Mathf.Clamp01(since / 0.4f)); break;
                case Act.Shoot:
                {
                    float f = Mathf.Clamp01(since / (far > 0 ? 0.55f : 0.35f));
                    if (far > 0)
                    {
                        // the slap shot: the stick high behind, down through the puck, a high follow-through
                        b = f < 0.5f ? Vector3.Lerp(new Vector3(1f, 0.05f, 1.6f), new Vector3(1.5f, 4.6f, -1.6f), f / 0.5f)
                          : f < 0.75f ? Vector3.Lerp(new Vector3(1.5f, 4.6f, -1.6f), new Vector3(0.9f, 0.05f, 2.4f), (f - 0.5f) / 0.25f)
                          : Vector3.Lerp(new Vector3(0.9f, 0.05f, 2.4f), new Vector3(0.4f, 3.4f, 3.4f), (f - 0.75f) / 0.25f);
                    }
                    else b = Vector3.Lerp(new Vector3(1.1f, 0.05f, 0.7f), new Vector3(0.2f, 0.9f, 3.4f), f); // the wrist shot
                    break;
                }
                case Act.Pass: b = Vector3.Lerp(new Vector3(1.2f, 0.05f, 1.0f), new Vector3(-0.1f, 0.05f, 3.0f), Mathf.Clamp01(since / 0.3f)); break;
                case Act.Faceoff: b = new Vector3(0.1f, 0.05f, 2.4f); break;
                case Act.Celebrate:
                    freeHands = true;
                    lh = transform.TransformPoint(new Vector3(-0.8f, 7.2f, 0.5f)); rh = transform.TransformPoint(new Vector3(0.9f, 7.4f, 0.6f));
                    b = new Vector3(1.4f, 8.2f, 1.0f);
                    break;
                case Act.Beaten: case Act.Save:
                    if (goalie) b = new Vector3(0.2f, 0.05f, 1.3f);
                    break;
            }
            if (stick)
            {
                // the top of the stick in the left hand at the belly, the blade on its spot
                // a skater's top hand (left) at the belly; a goalie holds his stick in the blocker (right)
                var top = freeHands ? rh : torso.TransformPoint(goalie ? new Vector3(0.45f, 0.55f, 0.8f) : new Vector3(-0.25f, 0.75f, 0.75f));
                var end = transform.TransformPoint(b);
                var along = end - top;
                float len = Mathf.Max(0.5f, along.magnitude);
                stick.position = top;
                stick.rotation = Quaternion.LookRotation(along / len, Vector3.up); // the blade's toe to his left of the heel, standing on its edge
                stick.localScale = new Vector3(1f, 1f, len); // the shaft stretches to reach; the blade's children stay square:
                blade.localScale = new Vector3(1f, 1f, 1f / len);
                if (!freeHands)
                {
                    if (goalie) rh = top;
                    else { lh = top; rh = top + along * 0.38f; }
                }
            }
            // the goalie's catching glove: out and open, up high on a save
            if (goalie) lh = transform.TransformPoint(act == Act.Save || act == Act.Beaten ? new Vector3(-1.3f, 3.3f, 1.1f) : new Vector3(-1.15f, 2.4f, 1.0f));
            if (!rightOn && !freeHands)
            {
                float sw = Mathf.Sin(phase) * 1.1f * k;
                rh = transform.TransformPoint(new Vector3(0.95f, 2.1f, sw));
            }
            Arm(shL, elL, handL, lh, -1f);
            Arm(shR, elR, handR, rh, 1f);
        }

        void Officials(float k)
        {
            float sw = Mathf.Sin(phase) * 0.9f * k;
            Arm(shL, elL, handL, transform.TransformPoint(new Vector3(-0.95f, 1.9f, -sw)), -1f);
            Arm(shR, elR, handR, transform.TransformPoint(new Vector3(0.95f, 1.9f, sw)), 1f);
        }

        void Leg(Transform hip, Transform knee, Transform foot, Vector3 ankleTarget)
        {
            // the ankle sits above the blade: the target is the boot's spot
            var pole = hip.position + transform.forward * 4f; // knees bend forward
            TwoBone(hip, knee, Thigh, Shin, ankleTarget + Vector3.up * (Ankle - 0.42f), pole);
            foot.rotation = Quaternion.LookRotation(transform.forward, Vector3.up); // the skate flat on the ice
        }

        void Arm(Transform sh, Transform el, Transform hand, Vector3 target, float side)
        {
            var pole = sh.position + transform.right * side * 2.5f - transform.forward * 2.5f; // elbows out and back
            TwoBone(sh, el, UpperArm, Fore, target, pole);
            hand.rotation = Quaternion.LookRotation(transform.forward, transform.up);
        }

        /// Two-bone IK: point `upper` (a bone hanging along its local -y) and `lower` so the end reaches `target`, bending toward `pole`.
        static void TwoBone(Transform upper, Transform lower, float l1, float l2, Vector3 target, Vector3 pole)
        {
            var root = upper.position;
            var to = target - root;
            float d = Mathf.Clamp(to.magnitude, 0.05f, l1 + l2 - 0.001f);
            var dir = to.sqrMagnitude > 1e-6f ? to.normalized : Vector3.down;
            float cos = Mathf.Clamp((l1 * l1 + d * d - l2 * l2) / (2f * l1 * d), -1f, 1f);
            float a = Mathf.Acos(cos) * Mathf.Rad2Deg;
            var axis = Vector3.Cross(dir, (pole - root).normalized);
            if (axis.sqrMagnitude < 1e-6f) axis = Vector3.Cross(dir, Vector3.forward);
            axis.Normalize();
            var upperDir = Quaternion.AngleAxis(a, axis) * dir; // toward the pole
            var mid = root + upperDir * l1;
            var lowerDir = (root + dir * d - mid).normalized;
            var fwd = Vector3.Cross(axis, upperDir);
            upper.rotation = Quaternion.LookRotation(fwd, -upperDir);
            var fwd2 = Vector3.Cross(axis, lowerDir);
            lower.rotation = Quaternion.LookRotation(fwd2, -lowerDir);
        }
    }
}
