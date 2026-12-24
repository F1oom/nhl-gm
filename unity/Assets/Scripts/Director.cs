// The TV truck: which camera is on in a stoppage or a replay, and where a camera on the ice can stand so nobody is in its way.
//  - A stoppage (the app sends when each starts and when the puck is dropped, Bridge.Stops): a close-up of whoever it's about,
//    the bench, the crowd or the building, then the game camera again well before the faceoff.
//  - A replay: the same moment from two or three cameras, slower each time, inside the time the app gives it.
// Everything runs on the show's clock, so it pauses with the game and comes out the same each time.
using System.Collections.Generic;
using UnityEngine;

namespace Nhl3D
{
    /// One man on the ice this frame, as far as a camera cares.
    public struct Man { public Vector2 pos, vel; public float heading; public int role, id, act; public bool home, official, goalie; }

    public class Director
    {
        /// What to show from one time to another on the show's clock.
        public struct Shot { public float from, to; public string kind; public int id; public bool home; public int seed; }

        // --- stoppages ------------------------------------------------------------------------------

        const float Back = 3.4f; // the game camera is on this long before the puck is dropped
        readonly List<Shot> shots = new List<Shot>();
        float benchFrom = -1f, benchTo = -1f, benchX; // a timeout: when they're at the benches, and where the one that called it is
        public void Clear() { shots.Clear(); cup.Clear(); pre.Clear(); preWho = null; benchFrom = benchTo = -1f; cupFrom = -1f; }
        // the Stanley Cup's just been won: every camera there is goes to it, whichever one's been picked
        readonly List<Shot> cup = new List<Shot>(); float cupFrom = -1f, cupTo; public bool CupHome { get; private set; }
        /// Seconds since the horn that won it (less than nothing: it hasn't been).
        public float CupSince(float clock) => cupFrom >= 0f && clock >= cupFrom && clock <= cupTo + 5f ? clock - cupFrom : -1f;
        /// The celebration, shot by shot, by the times it keeps (src/engine/choreo/cup.ts).
        void Won(StopData s, System.Func<int, int> who)
        {
            cup.Clear(); cupFrom = s.from; cupTo = s.to; bool home = CupHome = s.team != "away"; float t = 0; int n = 0;
            void Add(string kind, float until, int id = -1) { cup.Add(new Shot { from = s.from + t, to = s.from + until, kind = kind, id = id, home = home, seed = 40 + n++ }); t = until; }
            Add("wide", 5f); Add("cup mob", 9.5f, who(0)); Add("cup pile", 13f, who(0)); Add("crowd", 15.6f); Add("building", 19.5f);
            Add("cup line high", 27.5f); Add("cup line", 34.5f); Add("man", 37.8f, who(1)); Add("man", 41f, who(2)); Add("cup line low", 46.2f); Add("crowd", 49.2f);
            Add("cup table", 53.4f); Add("cup lift", 60f); Add("cup lap", 71.4f, who(2)); Add("wide lap", 76f); Add("cup lap", 83.4f, who(3)); Add("crowd", 86f); Add("cup lap", 95.4f, who(4)); Add("building", 99f); Add("cup photo", s.to - s.from + 60f);
        }
        public bool CupNow(float clock, out Shot shot) { foreach (var c in cup) if (clock >= c.from && clock < c.to) { shot = c; return true; } shot = default; return false; }
        // the show before the game (the times are src/engine/choreo/pregame.ts's): every camera's on it, whichever one's been picked
        const float PreAway = 7f, PreHome = 21f, PreEach = 4.6f, PreAnthem = 49f;
        float preWatch = 49f, preLights = 60f; // (that much later when there's an anthem: it's as long as the show is over its 64 seconds)
        readonly List<Shot> pre = new List<Shot>(); float preFrom, preTo; int[] preWho; int preN;
        /// Seconds into the pre-game show (less than nothing: it isn't on).
        public float PreSince(float clock) => preWho != null && clock >= preFrom && clock < preTo ? clock - preFrom : -1f;
        void Pregame(StopData s)
        {
            pre.Clear(); preFrom = s.from; preTo = s.to; preWho = s.who ?? new int[0]; preN = Mathf.Max(0, preWho.Length - 2); float t = 0; int n = 0; float anthem = Mathf.Max(0f, s.to - s.from - 64f); preWatch = 49f + anthem; preLights = 60f + anthem;
            void Add(string kind, float until, int id = -1) { if (until <= t) return; pre.Add(new Shot { from = s.from + t, to = s.from + until, kind = kind, id = id, home = true, seed = 80 + n++ }); t = until; }
            Add("building", 3.4f); Add("pre ice", PreAway); Add("pre out", PreAway + 4.2f); Add("pre line", PreHome);
            for (int i = 0; i < preN; i++) Add("pre man", PreHome + (i + 1) * PreEach, preWho[i]);
            // the anthem: along the home side, the building, the visitors, and from up high, about nine seconds each
            Add("pre ice", PreAnthem);
            if (anthem > 1f) { string[] round = { "pre home", "pre high", "pre line", "pre ice" }; int cuts = Mathf.Max(1, Mathf.RoundToInt(anthem / 9f)); for (int i = 0; i < cuts; i++) Add(round[i % 4], PreAnthem + anthem * (i + 1) / cuts); }
            if (preN > 0 && preWho[preN] >= 0) { float half = (preWatch + preLights) / 2f; Add("pre star", half, preWho[preN]); Add("pre star", preLights, preWho[preN + 1]); }
            Add("wide", s.to - s.from);
        }
        /// The anthem: the lights stop where they are.
        public bool Anthem(float clock) { float t = PreSince(clock); return t >= PreAnthem && t < preWatch; }
        public bool PreNow(float clock, out Shot shot) { if (PreSince(clock) >= 0f) foreach (var c in pre) if (clock >= c.from && clock < c.to) { shot = c; return true; } shot = default; return false; }
        /// The house lights before the game (0: up, 1: down), and who the spotlights are on: a man, or (nobody named) the visitors along their line, or centre ice.
        public float PreLit(float clock, out int id, out bool line)
        {
            float t = PreSince(clock); id = -1; line = false; if (t < 0f) return 0f;
            if (t >= PreAway && t < PreHome) line = true;
            else if (t >= PreHome && t < PreHome + preN * PreEach) id = preWho[Mathf.Min(preN - 1, (int)((t - PreHome) / PreEach))];
            else if (t >= preWatch && t < preLights && preN > 0) id = preWho[t < (preWatch + preLights) / 2f ? preN : preN + 1];
            return Mathf.SmoothStep(0f, 1f, Mathf.InverseLerp(1.2f, 3.4f, t)) * (1f - Mathf.SmoothStep(0f, 1f, Mathf.InverseLerp(preLights, preLights + 2.6f, t)));
        }

        /// A timeout on now: every camera that follows play goes to the bench that called it.
        public bool Timeout(float clock, out float x) { x = benchX; return clock >= benchFrom && clock < benchTo; }

        /// The shots for a stoppage. Real broadcasts hold one for two to four seconds.
        public void Plan(StopData s)
        {
            float end = s.to - Back, t = s.from; int seed = Mathf.Abs((int)(s.from * 7f)); bool home = s.team != "away"; int n = 0;
            int Who(int k) => s.who != null && k < s.who.Length ? s.who[k] : -1;
            void Add(string kind, float secs, int id = -1, bool? of = null) { if (t + 1.8f > end) return; float to = Mathf.Min(t + secs, end); shots.Add(new Shot { from = t, to = to, kind = kind, id = id, home = of ?? home, seed = seed + n++ }); t = to; }
            switch (s.cause)
            {
                case "goal":
                    t += 0.9f; Add("man", 2.9f, Who(0)); if (s.replay > t) { float was = end; end = s.replay; Add(home ? "crowd" : "bench", 9f); end = was; }
                    t = Mathf.Max(t, s.replayEnd); Add("man", 2.8f, Who(1), !home); if (seed % 2 == 0) Add("bench", 2.6f);
                    break;
                case "period": t = Mathf.Max(t, s.replayEnd); Add("building", 3.6f); break;
                case "fight": t = s.to - 13f; Add("crowd", 2.8f, -1, true); Add("bench", 2.6f); break; // (the fight itself is Fight, below)
                case "scrum": t = s.to - 9.5f; Add("bench", 2.8f); break;
                case "penaltyShot": break;
                case "cup": Won(s, Who); break;
                case "pregame": Pregame(s); break;
                case "timeout": benchFrom = s.from; benchTo = s.to - 8f; benchX = home ? -17f : 17f; t += 1.2f; Add("bench", 4f, -1, home); Add("bench", 3.4f, -1, !home); Add("crowd", 3f); break;
                default:
                    t += 1.5f; if (Who(0) >= 0) Add("man", 3f, Who(0)); int k = seed % 3; Add(k == 0 ? "bench" : k == 1 ? "crowd" : "man", 2.6f, Who(1)); break;
            }
        }

        /// The shot on now in a stoppage, if any.
        public bool Now(float clock, out Shot shot)
        {
            for (int i = shots.Count - 1; i >= 0; i--) { if (shots[i].to < clock - 90f) { shots.RemoveAt(i); continue; } if (clock >= shots[i].from && clock < shots[i].to) { shot = shots[i]; return true; } }
            shot = default; return false;
        }

        /// A fight: mostly from beside them, with the game camera now and then.
        public static bool FightClose(float clock) => Mathf.Repeat(clock, 13f) < 8.5f;

        // --- replays --------------------------------------------------------------------------------

        public struct Angle { public string cam; public float share, start, speed; } // how much of the replay's time it has; where it starts (seconds from the moment) and how slow it is

        // the whole play from the game side, then low behind the net, then from over the crease
        static readonly Angle[] Goal = { A("side", 0.41f, -3.15f, 0.88f), A("net", 0.325f, -1.0f, 0.56f), A("over", 0.265f, -0.35f, 0.44f) };
        static readonly Angle[] GoalLow = { A("ice", 0.41f, -3.15f, 0.88f), A("net", 0.325f, -1.0f, 0.56f), A("over", 0.265f, -0.35f, 0.44f) };
        // a period's highlights have less to spare: two
        static readonly Angle[] Reel = { A("side", 0.55f, -3.1f, 0.78f), A("net", 0.45f, -1.0f, 0.5f) };
        static readonly Angle[] ReelLow = { A("ice", 0.55f, -3.1f, 0.78f), A("over", 0.45f, -0.8f, 0.45f) };
        static Angle A(string cam, float share, float start, float speed) => new Angle { cam = cam, share = share, start = start, speed = speed };

        /// Which camera a replay is on, and the moment it shows. `n` changes at each cut.
        public static Angle Replay(ReplayClip c, float clock, out float t, out int n)
        {
            var set = c.cam == "goal" ? (Mathf.Abs((int)c.at) % 2 == 0 ? Goal : GoalLow) : c.cam == "reel" ? Reel : ReelLow;
            float whole = c.to - c.from, on = clock - c.from; n = 0;
            while (n < set.Length - 1 && on >= set[n].share * whole) { on -= set[n].share * whole; n++; }
            t = c.at + set[n].start + on * set[n].speed; return set[n];
        }

        // --- where to stand --------------------------------------------------------------------------

        /// How much the men are in the way between a camera and what it films (0: a clear view), now and as they're about to be.
        public static float Blocked(Vector2 cam, Vector2 at, IList<Man> men, int subject)
        {
            float sum = 0;
            for (int k = 0; k < 3; k++)
            {
                float ahead = k * 0.45f; Vector2 to = at - cam; float far = to.magnitude; if (far < 1f) return 9f; to /= far;
                for (int i = 0; i < men.Count; i++)
                {
                    var m = men[i]; if (m.role == subject) continue;
                    Vector2 d = m.pos + m.vel * ahead - cam; float along = Vector2.Dot(d, to); if (along < 0.3f || along > far - 1.5f) continue;
                    float off = Mathf.Abs(d.x * to.y - d.y * to.x), wide = 1.8f + along * 0.06f; // (a body, his stick, and a bit)
                    float near = 1f + 2f * Mathf.InverseLerp(16f, 4f, along);
                    sum += Mathf.Clamp01(1.6f - off / wide) * near * (k == 0 ? 1.2f : 0.8f);
                    if (along < 12f) sum += Mathf.InverseLerp(0.9f, 0.1f, off / along) * Mathf.InverseLerp(12f, 4f, along); // or just big in the picture
                }
            }
            return sum;
        }

        /// The nearest place to p that's inside the boards (rounded corners and all) by a margin.
        public static Vector2 Inside(Vector2 p, float by)
        {
            const float C = ArenaBuilder.CORNER; var mid = new Vector2(Mathf.Clamp(p.x, C - ArenaBuilder.HL, ArenaBuilder.HL - C), Mathf.Clamp(p.y, C - ArenaBuilder.HW, ArenaBuilder.HW - C));
            var out_ = p - mid; return mid + Vector2.ClampMagnitude(out_, C - by);
        }

        /// The best place to film a man from: in front of him rather than behind, with nobody between, inside the glass or out over the near seats.
        public static Vector2 FaceOn(Man m, IList<Man> men, float far)
        {
            Vector2 at = m.pos + m.vel * 0.8f, best = at + new Vector2(0, -far); float least = 1e9f; float h = m.heading * Mathf.Deg2Rad; Vector2 face = new Vector2(Mathf.Cos(h), Mathf.Sin(h));
            for (int k = 0; k < 24; k++)
            {
                float a = k * Mathf.PI / 12f; Vector2 dir = new Vector2(Mathf.Cos(a), Mathf.Sin(a)), p = at + dir * far;
                var q = Inside(p, 4f); float short_ = Vector2.Distance(p, q); p = q; if (Vector2.Distance(p, at) < far * 0.5f) continue; dir = (p - at).normalized;
                float cost = short_ * 0.03f + Blocked(p, at, men, m.role) * 1.3f + (1f - Mathf.Cos(Mathf.Acos(Mathf.Clamp(Vector2.Dot(dir, face), -1f, 1f)) - 0.45f)) * 1.6f; // (a little to one side of straight on)
                if (cost < least) { least = cost; best = p; }
            }
            return best;
        }
    }
}
