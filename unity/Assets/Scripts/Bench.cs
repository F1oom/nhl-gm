// Who's on the bench, and how they get there. The timeline only has the men on the ice: one going off is there till he
// reaches the boards in front of his bench, and one coming on is there from the moment he starts from them. In between is
// up to the picture. A man coming off goes over the boards, along to a free place and sits down; one who's next gets up
// a moment before he's due, comes to the boards and hops over. Only the picture changes: nothing in the game reads this.
using System.Collections.Generic;
using UnityEngine;

namespace Nhl3D
{
    public class Benches
    {
        /// Where a man off the ice is, and what he's doing there.
        public struct Spot
        {
            public bool show; // draw him here (or, if he's on the ice, `pos` is how far from his place there)
            public Vector2 pos, vel; public float floor, heading, sit, over; // (sit: 0 standing, 1 sat down; over: 0 to 1 over the boards, nothing below 0)
        }

        const float Floor = 0.8f, Aisle = ArenaBuilder.HW + 2.1f, Seat = ArenaBuilder.HW + 6f, Hop = 0.85f, Walk = 5.5f;
        const float Steps = 32f; // (where the bench's floor ends, and the steps down to the dressing rooms begin)
        const int Seats = 14;
        enum Way { Ice, Off, Along, Back, Sat, Up, On, Out }
        class Man { public Way way; public Vector2 pos, from, gap; public float t, sit; public int slot = -1; public bool begun; }
        readonly Dictionary<int, Man> men = new Dictionary<int, Man>();
        readonly Dictionary<int, int> taken = new Dictionary<int, int>(); // seat -> who's in it (the visitors' are 100 on)

        /// The picture jumps in time: everybody who's off is sat down already.
        public void Snap() { foreach (var m in men.Values) m.begun = false; }
        /// He's been somewhere else (the penalty box): he's on the ice as if he'd always been.
        public void Gone(int who, bool home) { if (men.TryGetValue(who, out var m)) { Leave(who, m, home); m.begun = false; } }
        public void Clear() { men.Clear(); taken.Clear(); }

        /// On the ice as far as the timeline goes, but stood in front of his bench with nowhere to go yet (a change at a whistle): he's as well sat down.
        public static bool Waiting(Vector2 at) => at.y > 40.2f && Mathf.Abs(at.x) < 34f;

        static float SeatX(int slot, bool home) => (home ? -1f : 1f) * (5.6f + slot * 1.95f);
        int Free(int who, bool home, bool goalie, float x)
        {
            int best = -1; float d = 1e9f;
            for (int s = 0; s < Seats; s++)
            {
                if (taken.TryGetValue(home ? s : 100 + s, out int w) && w != who) continue;
                float q = Mathf.Abs(SeatX(s, home) - x) + (goalie ? (13 - s) * 50f : s == 13 ? 60f : 0f); // (the end by the door is the goalie's)
                if (q < d) { d = q; best = s; }
            }
            // (all taken, with the next men still sat there: he stands in front of them till there's room)
            for (int s = Seats; best < 0 && s < Seats + 12; s++) if (!taken.TryGetValue(home ? s : 100 + s, out int w) || w == who) best = s;
            return Mathf.Max(best, 0);
        }
        void Take(int who, Man m, bool home, bool goalie, float x) { Leave(who, m, home); m.slot = Free(who, home, goalie, x); taken[home ? m.slot : 100 + m.slot] = who; }
        void Leave(int who, Man m, bool home) { int k = home ? m.slot : 100 + m.slot; if (m.slot >= 0 && taken.TryGetValue(k, out int w) && w == who) taken.Remove(k); m.slot = -1; }

        /// One man, one frame. `on`: he's on the ice, at `at`. `due`: how long till he's on it again, if that's soon (else anything over 3), and `door`: where. `gone`: thrown out of the game.
        public Spot Step(int who, bool home, bool goalie, bool on, bool still, Vector2 at, float due, Vector2 door, float dt, bool gone = false)
        {
            if (!men.TryGetValue(who, out var m)) men[who] = m = new Man();
            if (on && Waiting(at) && still && (m.way != Way.Ice || !m.begun) && m.way != Way.On) on = false;
            var s = new Spot { over = -1f, heading = -90f, floor = Floor };
            if (!m.begun)
            {
                // the start, or a jump
                m.begun = true; m.gap = Vector2.zero; m.t = 0f;
                if (gone && !on) { m.way = Way.Out; m.t = 1f; m.pos = Vector2.zero; Leave(who, m, home); }
                else if (on) { m.way = Way.Ice; Leave(who, m, home); }
                else { m.way = Way.Sat; m.sit = 1f; if (m.slot < 0) Take(who, m, home, goalie, home ? -17f : 17f); m.pos = Place(m, home); if (Standing(m)) m.sit = 0f; }
            }
            if (on && m.way != Way.Ice && (m.way != Way.On || m.t >= 1f))
            {
                // his skates are down: from here he's the timeline's, and what's left of the difference goes
                m.gap = m.way == Way.On ? m.pos - at : Vector2.zero;
                m.way = Way.Ice; m.sit = 0f; Leave(who, m, home);
            }
            if (on && m.way == Way.Ice)
            {
                m.gap *= Mathf.Exp(-dt / 0.45f); if (m.gap.magnitude < 0.02f) m.gap = Vector2.zero;
                m.pos = at + m.gap;
                s.show = false; s.pos = m.gap; s.floor = 0f; return s;
            }
            var was = m.pos;
            if (m.way == Way.Ice)
            {
                // gone from the ice: over the boards if that's where he was, else (a cut, the penalty box) he's sat down already
                m.t = 0f; m.sit = 0f; Take(who, m, home, goalie, was.x);
                if (was.y > ArenaBuilder.HW - 5f && Mathf.Abs(was.x) < 34f) { m.way = Way.Off; m.from = new Vector2(was.x, Mathf.Min(was.y, ArenaBuilder.HW - 1.1f)); }
                else { m.way = Way.Sat; m.sit = Standing(m) ? 0f : 1f; m.pos = was = Place(m, home); }
            }
            if (Standing(m) && (m.way == Way.Along || m.way == Way.Back || m.way == Way.Sat))
            {
                // a seat's come free
                int s_ = Free(who, home, goalie, m.pos.x);
                if (s_ < Seats) { Take(who, m, home, goalie, m.pos.x); m.way = Way.Along; }
            }
            // thrown out: along behind the boards to the end of the bench, and down the steps to the dressing room
            if (gone && (m.way == Way.Along || m.way == Way.Back || m.way == Way.Sat)) { m.way = Way.Out; m.t = 0f; Leave(who, m, home); }
            if (m.way == Way.Out)
            {
                if (m.t >= 1f) return s;
                float side = home ? -1f : 1f, pace = 5f;
                m.sit = Mathf.MoveTowards(m.sit, 0f, dt / 0.5f);
                if (m.sit < 0.4f) { m.pos.y = Mathf.MoveTowards(m.pos.y, Aisle, 3f * dt); if (m.pos.y < Aisle + 1f) m.pos.x += side * pace * dt; }
                float down = Mathf.Abs(m.pos.x) - Steps; s.floor = Floor - 0.75f * Mathf.Max(0f, down);
                if (s.floor < -6.5f) m.t = 1f;
                s.show = m.t < 1f; s.pos = m.pos; s.sit = Mathf.SmoothStep(0f, 1f, m.sit); s.heading = side > 0f ? 0f : 180f; s.vel = Vector2.ClampMagnitude((m.pos - was) / Mathf.Max(dt, 1e-4f), 12f);
                return s;
            }
            var seat = Place(m, home);
            if (due < 1.9f && (m.way == Way.Sat || m.way == Way.Back || m.way == Way.Along)) m.way = Way.Up;
            switch (m.way)
            {
                case Way.Off:
                {
                    m.t = Mathf.Min(1f, m.t + dt / Hop); s.over = m.t; s.heading = 90f;
                    float u = m.t, x = m.from.x + Mathf.Clamp(seat.x - m.from.x, -1f, 1f) * u;
                    m.pos = new Vector2(x, Mathf.Lerp(m.from.y, Aisle, Ease(u))); s.floor = Height(u, 0f, Floor);
                    if (m.t >= 1f) m.way = Way.Along;
                    break;
                }
                case Way.Along:
                    m.pos.x = Mathf.MoveTowards(m.pos.x, seat.x, Walk * dt); m.pos.y = Mathf.MoveTowards(m.pos.y, Aisle, dt);
                    if (Mathf.Abs(m.pos.x - seat.x) < 0.02f) m.way = Way.Back;
                    break;
                case Way.Back:
                    // back to the bench, and down
                    m.pos.y = Mathf.MoveTowards(m.pos.y, seat.y, 2.4f * dt);
                    if (!goalie && !Standing(m) && seat.y - m.pos.y < 0.9f) m.sit = Mathf.MoveTowards(m.sit, 1f, dt / 0.6f);
                    if (m.pos.y >= seat.y - 0.01f && (goalie || Standing(m) || m.sit >= 1f)) m.way = Way.Sat;
                    break;
                case Way.Sat: m.pos = seat; break;
                case Way.Up:
                    m.sit = Mathf.MoveTowards(m.sit, 0f, dt / 0.45f);
                    if (m.sit < 0.45f) m.pos.y = Mathf.MoveTowards(m.pos.y, Aisle, Walk * dt);
                    if (due < 0.62f || on) { m.way = Way.On; m.t = 0f; m.sit = 0f; m.from = m.pos; }
                    else if (due > 3f) m.way = Way.Back; // (he isn't, after all)
                    break;
                case Way.On:
                {
                    m.t = Mathf.Min(1f, m.t + dt / Hop); s.over = m.t;
                    m.pos = new Vector2(m.from.x, Mathf.Lerp(m.from.y, ArenaBuilder.HW - 1.5f, Ease(m.t))); s.floor = Height(m.t, Floor, 0f);
                    break;
                }
            }
            s.show = true; s.pos = m.pos; s.sit = Mathf.SmoothStep(0f, 1f, m.sit); s.vel = dt > 1e-4f ? Vector2.ClampMagnitude((m.pos - was) / dt, 12f) : Vector2.zero;
            if (goalie) s.over = -1f; // (he goes through the door)
            return s;
        }

        static bool Standing(Man m) => m.slot >= Seats;
        static Vector2 Place(Man m, bool home) => Standing(m) ? new Vector2(SeatX(2 + (m.slot - Seats) * 2 % 11, home), ArenaBuilder.HW + 3.4f) : new Vector2(SeatX(Mathf.Max(0, m.slot), home), Seat);
        static float Ease(float u) => u * u * (3f - 2f * u);
        /// How high his feet's floor is on the way over: up, over, and down onto the other side.
        static float Height(float u, float a, float b) => Mathf.Lerp(a, b, Ease(Mathf.Clamp01((u - 0.45f) / 0.5f))) + (1.75f - 0.5f * Mathf.Max(a, b)) * Mathf.Pow(Mathf.Max(0f, Mathf.Sin(Mathf.PI * Mathf.Clamp01((u - 0.08f) / 0.88f))), 1.3f);
    }

    /// The penalty boxes: in through the door, along to a seat, and sat down till his time's up; then up, and out of the same
    /// door as it opens. Like the benches, only the picture: the timeline has him gone at the door, and back there when he's out.
    public class Boxes
    {
        const float HW = ArenaBuilder.HW;
        static readonly float[] Seats = { 9.1f, 11.3f, 7.1f, 5.1f, 12.4f };
        class Man { public bool begun, inside, going; public Vector2 pos, vel, gap; public float sit; public int slot, leg; }
        readonly Dictionary<int, Man> men = new Dictionary<int, Man>();
        readonly Dictionary<int, int> taken = new Dictionary<int, int>();
        readonly float[] want = new float[2]; public readonly float[] open = new float[2]; // the doors, home then visitors: how far open

        public void Clear() { men.Clear(); taken.Clear(); open[0] = open[1] = 0f; }
        public void Snap() { foreach (var m in men.Values) m.begun = false; }
        public bool Has(int who) => men.ContainsKey(who);
        public void Forget(int who) { if (men.Remove(who, out var m)) Leave(who, m); }
        void Leave(int who, Man m) { if (taken.TryGetValue(m.slot, out int w) && w == who) taken.Remove(m.slot); }
        /// Once a frame, after everybody: the doors follow whoever's going through.
        public void Doors(float dt) { for (int i = 0; i < 2; i++) { open[i] = Mathf.MoveTowards(open[i], want[i], dt / 0.45f); want[i] = 0f; } }
        /// A man on his way over, at `at`: it's open when he gets there.
        public void Coming(int who, bool home, Vector2 at, Vector2 vel)
        {
            var m = Get(who, home); m.begun = true; m.inside = false; m.going = false; m.leg = 0; m.sit = 0f; m.gap = Vector2.zero; m.pos = at; m.vel = vel;
            if (Vector2.Distance(at, Door(home)) < 13f) want[home ? 0 : 1] = 1f;
        }
        /// Him, with a seat of his own. (Not begun: one we haven't seen come over is sat there already.)
        Man Get(int who, bool home)
        {
            if (men.TryGetValue(who, out var m)) return m;
            men[who] = m = new Man { slot = home ? 4 : 104 };
            for (int s = 0; s < 5; s++) if (!taken.ContainsKey(home ? s : 100 + s)) { m.slot = home ? s : 100 + s; taken[m.slot] = who; break; }
            return m;
        }

        static float S(bool home) => home ? -1f : 1f;
        static Vector2 Door(bool home) => new Vector2(S(home) * 8f, -HW);
        static Vector2 Way(int leg, Man m, bool home)
        {
            float x = S(home) * Seats[m.slot % 5];
            return leg == 0 ? new Vector2(S(home) * 8f, -HW + 1.6f) : leg == 1 ? new Vector2(S(home) * 8.1f, -HW - 2.6f) : leg == 2 ? new Vector2(x, -HW - 4f) : new Vector2(x, -HW - 6f);
        }

        /// One man, one frame. `on`: he's on the ice, at `at` (then only `pos` counts: how far the picture has him from there). `due`: how long till he is.
        public Benches.Spot Step(int who, bool home, bool on, Vector2 at, float due, float dt)
        {
            var m = Get(who, home);
            var o = new Benches.Spot { over = -1f, heading = 90f };
            if (on)
            {
                if (m.inside) { m.inside = false; m.gap = m.pos - at; if (m.gap.magnitude > 6f) m.gap = Vector2.zero; }
                m.begun = true; m.sit = 0f; m.leg = 0; m.going = false;
                m.gap *= Mathf.Exp(-dt / 0.4f); if (m.gap.magnitude < 0.02f) m.gap = Vector2.zero;
                m.pos = at + m.gap; m.vel = Vector2.zero; o.pos = m.gap;
                if (m.pos.y < -HW + 3f) want[home ? 0 : 1] = 1f;
                return o;
            }
            if (!m.begun) { m.begun = true; m.inside = true; m.leg = 4; m.sit = 1f; m.pos = Way(3, m, home); m.vel = Vector2.zero; m.going = false; }
            m.inside = true;
            if (due < 3f && !m.going) { m.going = true; m.leg = 2; }
            float pace = 5.5f;
            if (m.going)
            {
                // up, and to the door for when he's due
                m.sit = Mathf.MoveTowards(m.sit, 0f, dt / 0.5f);
                float left = 0f; var from = m.pos; for (int l = m.leg; l >= 0; l--) { left += Vector2.Distance(from, Way(l, m, home)); from = Way(l, m, home); }
                pace = m.sit > 0.35f ? 0f : Mathf.Clamp(left / Mathf.Max(due, 0.15f), 2f, 9f);
                if (due < 1.6f) want[home ? 0 : 1] = 1f;
            }
            else if (m.leg == 3) { pace = 2.4f; if (m.pos.y < -HW - 5.2f) m.sit = Mathf.MoveTowards(m.sit, 1f, dt / 0.6f); }
            if (m.leg <= 3)
            {
                var to = Way(m.leg, m, home) - m.pos; float d = to.magnitude;
                var v = d > 1e-3f ? to / d * Mathf.Min(pace, !m.going && m.leg == 3 || m.going && m.leg == 0 ? d * 5f + 0.2f : pace) : Vector2.zero;
                m.vel = Vector2.MoveTowards(m.vel, v, 32f * dt); m.pos += m.vel * dt;
                if (d < (m.leg == 3 ? 0.06f : 0.55f)) { if (!m.going) m.leg++; else if (m.leg > 0) m.leg--; }
            }
            else { m.vel = Vector2.zero; m.pos = Vector2.Lerp(m.pos, Way(3, m, home), 1f - Mathf.Exp(-dt / 0.2f)); m.sit = Mathf.MoveTowards(m.sit, 1f, dt / 0.6f); }
            if (!m.going && m.leg < 2) want[home ? 0 : 1] = 1f;
            o.show = true; o.pos = m.pos; o.vel = m.vel; o.sit = Mathf.SmoothStep(0f, 1f, m.sit);
            o.floor = Mathf.Lerp(0.11f, 0.8f, Mathf.SmoothStep(0f, 1f, Mathf.InverseLerp(-HW - 0.1f, -HW - 1.3f, m.pos.y)));
            return o;
        }
    }
}
