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
        const int Seats = 14;
        enum Way { Ice, Off, Along, Back, Sat, Up, On }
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

        /// One man, one frame. `on`: he's on the ice, at `at`. `due`: how long till he's on it again, if that's soon (else anything over 3), and `door`: where.
        public Spot Step(int who, bool home, bool goalie, bool on, bool still, Vector2 at, float due, Vector2 door, float dt)
        {
            if (!men.TryGetValue(who, out var m)) men[who] = m = new Man();
            if (on && Waiting(at) && still && (m.way != Way.Ice || !m.begun) && m.way != Way.On) on = false;
            var s = new Spot { over = -1f, heading = -90f, floor = Floor };
            if (!m.begun)
            {
                // the start, or a jump
                m.begun = true; m.gap = Vector2.zero; m.t = 0f;
                if (on) { m.way = Way.Ice; Leave(who, m, home); }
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
}
