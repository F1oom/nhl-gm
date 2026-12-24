// How the building feels about the game. It watches what the 3D view is told (the players' actions, the puck, the score, the clock) and
// turns it into a mood: up for a goal, applauding a save or a hit, groaning, clapping along, leaning in, standing for the last minutes
// of a close one, or leaving a lost one early. `Pose` then says what each fan makes of it. Picture only: nothing here goes back.
using System.Collections.Generic;
using UnityEngine;

namespace Nhl3D
{
    public class CrowdMood
    {
        float cheerH, cheerA, stirH, stirA, groanH, groanA, clapAt, clapUntil, pressed; // until when, on Unity's clock
        Vector4 cheer, stir, house; int[] was = new int[0]; float puckFast;

        float cup = -1f; bool cupHome;
        /// The Stanley Cup's just been won (seconds since; less than nothing: no), and whether it's by the home side.
        public void Cup(float since, bool home) { cup = since; cupHome = home; }

        /// Once a frame. `cheering`: whose players are celebrating; `through` and `period`: how far into the game it is; `lead`: the home side's.
        public void Watch(Pose[] poses, List<RoleData> roles, Vector3 puck, float puckSpeed, bool homeCheers, bool awayCheers, bool fight, bool live, float through, int period, int lead)
        {
            float t = Time.time, dt = Time.deltaTime;
            if (puckSpeed > 55f && puckSpeed < 400f) puckFast = t;
            if (homeCheers) { cheerH = t + 4.5f; groanA = t + 3f; stirH = 0; }
            if (awayCheers) { cheerA = t + 4.5f; groanH = t + 3.5f; stirA = 0; }
            if (was.Length != poses.Length) was = new int[poses.Length];
            for (int i = 0; i < poses.Length && i < roles.Count; i++)
            {
                int act = poses[i].present ? poses[i].act : -1, before = was[i]; was[i] = act;
                if (!live || act == before) continue;
                bool home = roles[i].team == "home";
                // a shot stopped: his own fans applaud, the others can't believe it (most when it came in hard)
                if (before == Act.Save && roles[i].kind == "G" && t - puckFast < 1.6f && Mathf.Abs(puck.x) > 60f && t > cheerH && t > cheerA)
                { if (home) { stirH = t + 2.4f; groanA = t + 1.5f; } else { groanH = t + 1.5f; stirA = t + 2.4f; } }
                else if (act == Act.Check && Random.value < 0.6f) { if (home) stirH = Mathf.Max(stirH, t + 1.4f); else stirA = Mathf.Max(stirA, t + 1.4f); }
            }
            // the play in tight for a while gets them clapping
            pressed = Mathf.Abs(puck.x) > 62f && live ? pressed + dt : 0f;
            if (pressed > 2.5f && t > clapAt) { clapUntil = t + 5f; clapAt = t + 14f; }
            // the last minutes: up for a close one, off to the car park when it's lost
            bool late = period >= 3; float end = period > 3 ? 1f : through, stand = late && Mathf.Abs(lead) <= 1 ? 0.75f * Mathf.InverseLerp(0.82f, 0.98f, end) : 0f;
            float gone = !late || lead > -3 ? (late && lead >= 4 ? 0.12f : 0f) : lead == -3 ? 0.18f : 0.36f; float lost = late && lead >= 3 ? 0.3f : 0f;
            gone *= Mathf.InverseLerp(0.4f, 0.95f, end); lost *= Mathf.InverseLerp(0.4f, 0.95f, end);
            Vector4 To(Vector4 v, Vector4 to, float rise, float fall) { for (int k = 0; k < 4; k++) v[k] = Mathf.MoveTowards(v[k], to[k], dt * (to[k] > v[k] ? rise : fall)); return v; }
            float On(float until) => t < until ? 1f : 0f;
            if (cup >= 0f)
            {
                // on their feet for the whole of it: cheering, and clapping both sides through the handshakes. The visitors': their own fans go wild, and a good many of the others have seen enough
                bool hands = cup > 18f && cup < 47f; stand = 1f; lost = 0f; gone = cupHome ? 0f : 0.42f * Mathf.InverseLerp(6f, 60f, cup); pressed = 0f;
                if (cupHome) { cheerH = hands ? 0f : t + 1f; stirH = hands ? t + 1f : 0f; groanH = 0f; if (cup > 6f) { groanA = 0f; stirA = hands ? t + 1f : 0f; } }
                else { cheerA = hands ? 0f : t + 1f; stirA = hands ? t + 1f : 0f; groanA = 0f; if (cup > 9f) { groanH = 0f; stirH = hands || cup > 56f && cup < 66f ? t + 1f : 0f; } }
            }
            cheer = To(cheer, new Vector4(Mathf.Max(On(cheerH), fight ? 1f : 0f), Mathf.Max(On(cheerA), fight ? 1f : 0f), On(clapUntil), Mathf.Abs(puck.x) > 58f ? 1f : 0.25f), 2.4f, 0.8f);
            stir = To(stir, new Vector4(On(stirH), On(stirA), On(groanH), On(groanA)), 2.4f, 1.1f);
            house = new Vector4(Mathf.MoveTowards(house.x, stand, dt * 0.05f), gone, lost, 0);
        }

        // the poses, in make_fans.py's order
        const int Lap = 0, Lean = 1, Back = 2, Talk = 3, Drink = 4, Sip = 5, Phone = 6, Clap = 7, Stand = 9, Arms = 10, Fists = 11, UpClap = 12, OhNo = 14, Folded = 17;

        /// One fan's own ways, worked out once: his numbers (0 to 1), whose side he's on (0 neither, 1 home, 2 away), and what he's there for
        /// (0 a fan, 1 a coach, 2 at a desk).
        public readonly struct Self
        {
            public readonly float me, spell, late, style, speed, cheers, claps, keen, watches, leaves; public readonly int side, job; public readonly bool cup, phone;
            public Self(float w, int bits, int job)
            {
                side = (int)(w / 2); me = w - side * 2; this.job = job; cup = (bits & 64) != 0; phone = (bits & 128) != 0;
                spell = 7 + Own(me, 1) * 10; late = Own(me, 2) * 0.55f; style = Own(me, 3); speed = 11 + 5 * Own(me, 4); watches = Own(me, 5); cheers = Own(me, 6); claps = Own(me, 7); keen = Own(me, 8); leaves = Own(me, 9);
            }
        }
        static float Own(float seed, float n) => Mathf.Repeat(Mathf.Sin(seed * 78.233f + n * 12.9898f) * 437.585f, 1f);

        /// What he does in his k-th spell of sitting there.
        int Idle(in Self f, float k)
        {
            float r = Own(f.me, k * 0.37f + 3.1f);
            if (f.job == 2) return r < 0.6f ? Lean : Lap;
            if (f.job == 1) return r < 0.7f ? Folded : Stand;
            if (f.watches < house.x) return r < 0.7f ? Stand : UpClap;
            if (r < cheer.w * 0.6f) return Lean;
            r = Own(f.me, k * 0.71f + 8.3f);
            if (f.cup) return r < 0.5f ? Drink : r < 0.75f ? Sip : Talk;
            if (f.phone) return r < 0.6f ? Phone : r < 0.8f ? Lap : Lean;
            return r < 0.34f ? Lap : r < 0.6f ? Lean : r < 0.82f ? Back : Talk;
        }

        /// What he's doing now, packed for the shaders (Crowd.cginc's _FanP).
        public Vector4 Pose(in Self f)
        {
            float t = Time.time, u = t / f.spell + f.me * 13f, k = Mathf.Floor(u), s = Mathf.SmoothStep(0, 1, (u - k) * f.spell / 1.1f), act = 0, q = 0; int c = 0, d = 0; bool jumps = false;
            float left = (f.side == 2 ? house.z : house.y) - f.leaves;
            if (f.job == 0 && left > 0) return new Vector4(0, 0, 0, 128);
            int b = Idle(f, k), a = s < 1 ? Idle(f, k - 1) : b;
            if (f.job == 0 && left > -0.015f) { a = b = Stand; } // going home: he gets up, and then his seat is empty
            else if (f.job == 0)
            {
                float ch = f.side == 0 ? Mathf.Max(cheer.x, cheer.y) * 0.5f : f.side == 1 ? cheer.x : cheer.y, up = f.side == 0 ? 0 : f.side == 1 ? stir.x : stir.y, groan = f.side == 0 ? 0 : f.side == 1 ? stir.z : stir.w;
                // (nobody is first, and nobody keeps time)
                float On(float x, float late) => Mathf.SmoothStep(0, 1, (x - late) / 0.4f);
                if (ch > 0.01f && f.cheers < 0.92f)
                {
                    act = On(ch, f.late); float beat = 0.5f + 0.5f * Mathf.Sin(t * f.speed + f.me * 6.28f); jumps = f.style < 0.8f;
                    c = jumps ? Arms : UpClap; d = jumps ? Fists : UpClap + 1; q = f.style < 0.45f ? 0.25f * beat : jumps ? 0.6f + 0.4f * beat : beat;
                }
                else if (up > 0.01f || groan <= 0.01f && cheer.z > 0.01f && f.claps < 0.75f)
                {
                    act = On(Mathf.Max(up, cheer.z), f.late); c = up > 0.01f && f.claps < 0.5f ? UpClap : Clap; d = c + 1; q = 0.5f + 0.5f * Mathf.Sin(t * f.speed + f.me * 6.28f);
                }
                else if (groan > 0.01f) { act = On(groan, f.late); c = d = f.keen < 0.45f ? OhNo : Lean; }
            }
            return new Vector4(a + 32 * b, c + 32 * d, Mathf.Floor(s * 63f) + 64 * Mathf.Floor(q * 63f), Mathf.Floor(act * 63f) + (jumps ? 64 : 0));
        }
    }
}
