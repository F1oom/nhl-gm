// The position timeline as it streams in: frames by game-second, and where everyone is at
// any moment between them. Positions follow a smooth curve through the frames (Catmull-Rom,
// so a skater curves through his path instead of turning sharp corners every tenth of a
// second), each player's velocity comes from the same curve, and nothing blends across a
// stoppage.
using System.Collections.Generic;
using UnityEngine;

namespace Nhl3D
{
    public struct Pose { public Vector2 pos; public Vector2 vel; public float heading; public int act; public bool present; public float slowest; } // (slowest: his least speed over the next 0.7 s)

    /// What's about to happen to a man with the puck in it, read from the frames that are already here: he can load up for a
    /// pass before it goes, and have his blade where one's going to get to him.
    public struct Soon
    {
        public bool passing, coming, shooting;
        public float shotIn; // seconds till his shot goes (nothing: it's gone)
        public float shotAim; public bool oneTimer; public Vector3 feedFrom; // which way the net is (a heading); // it's hit straight off a pass, and which way the man passing it is (from him, the rink's axes)
        public float passIn, comeIn; // seconds till it leaves his stick, and till one gets to him
        public bool tipping; public float tipIn; public Vector3 tipAt, tipTo; // a tip: when the puck gets to him (gone by: less than nothing), where (from him, the rink's axes, and how high), and which way it goes from there
        public bool squared; // going for a man to grab hold of him, or being kept off him: he faces the way the game says, whichever way he's moving
        public bool drawing; public float drawIn; public Vector3 drawDir; // a faceoff: when the puck's drawn out from under the two of them (just gone: less than nothing), and which way
        public Vector3 passDir, comeAt, comeDir; // which way it goes; where it comes within his reach (from him, the rink's axes), and which way it's going there
        /// A step of the puck (from him, the rink's axes) while he's tipping one: whether it goes by the place he holds his blade
        /// (ahead of him and out to his stick side) nearer than `best` did, and how far along the step it does.
        public bool Tip(Vector3 a, Vector3 b, float heading, ref float best, out float k)
        {
            float h = heading * Mathf.Deg2Rad; var blade = new Vector3(Mathf.Cos(h) * 1.9f + Mathf.Sin(h) * 2.9f, 0f, Mathf.Sin(h) * 1.9f - Mathf.Cos(h) * 2.9f);
            var d = b - a; d.y = 0f; k = 0f; if (d.magnitude < 0.5f) return false;
            var to = blade - a; to.y = 0f; k = Mathf.Clamp01(Vector3.Dot(to, d) / d.sqrMagnitude);
            float off = (to - d * k).magnitude; if (off >= best) return false;
            best = off; tipping = true; tipAt = Vector3.Lerp(a, b, k); tipTo = d.normalized;
            return true;
        }
        /// Where a puck coming in along `dir` (past him or to him) and ending up at `at` first comes within `reach` of him.
        public static Vector3 Meet(Vector3 at, Vector3 dir, float reach)
        {
            at.y = 0f; dir.y = 0f; dir.Normalize();
            if (at.magnitude > reach) return at.normalized * reach;
            float b = Vector3.Dot(at, dir);
            return at - dir * (b + Mathf.Sqrt(Mathf.Max(0f, b * b - at.sqrMagnitude + reach * reach)));
        }
    }

    public class Timeline
    {
        readonly List<FrameData> frames = new List<FrameData>();
        public float Last => frames.Count > 0 ? frames[frames.Count - 1].t : 0f;
        public float First => frames.Count > 0 ? frames[0].t : 0f;
        public int Count => frames.Count;

        public void Add(FrameData[] chunk)
        {
            foreach (var f in chunk)
            {
                if (frames.Count > 0 && f.t <= frames[frames.Count - 1].t) continue;
                frames.Add(f);
            }
        }

        public void Clear() { frames.Clear(); }

        int IndexAt(float t)
        {
            int lo = 0, hi = frames.Count - 1, ans = 0;
            while (lo <= hi)
            {
                int m = (lo + hi) >> 1;
                if (frames[m].t <= t) { ans = m; lo = m + 1; } else hi = m - 1;
            }
            return ans;
        }

        static bool Find(FrameData f, int role, out Vector2 pos, out float heading, out int act)
        {
            var p = f.p;
            for (int i = 0; i + 4 < p.Length; i += 5)
            {
                if ((int)p[i] != role) continue;
                pos = new Vector2(p[i + 1], p[i + 2]);
                heading = p[i + 3];
                act = (int)p[i + 4];
                return true;
            }
            pos = Vector2.zero; heading = 0; act = 0;
            return false;
        }

        static Vector2 CatmullRom(Vector2 p0, Vector2 p1, Vector2 p2, Vector2 p3, float t)
        {
            float t2 = t * t, t3 = t2 * t;
            return 0.5f * (2f * p1 + (-p0 + p2) * t + (2f * p0 - 5f * p1 + 4f * p2 - p3) * t2 + (-p0 + 3f * p1 - 3f * p2 + p3) * t3);
        }
        static Vector2 CatmullRomD(Vector2 p0, Vector2 p1, Vector2 p2, Vector2 p3, float t)
        {
            float t2 = t * t;
            return 0.5f * ((-p0 + p2) + 2f * (2f * p0 - 5f * p1 + 4f * p2 - p3) * t + 3f * (-p0 + 3f * p1 - 3f * p2 + p3) * t2);
        }

        /// Everyone's pose at time t, by role index (roles not on the ice are absent), and who has the puck.
        /// Whether the puck's in the net for a goal at the moment last sampled (nothing else that gets near it counts).
        public bool Goal { get; private set; }
        /// Where the Stanley Cup is then (FrameData.k).
        public int Cup { get; private set; }

        public void Sample(float t, Pose[] into, out Vector3 puck, out bool cut, out int carrier)
        {
            for (int i = 0; i < into.Length; i++) into[i].present = false;
            puck = Vector3.zero; cut = false; carrier = -1; Goal = false; Cup = 0;
            if (frames.Count == 0) return;
            int i1 = IndexAt(t);
            var a = frames[i1];
            var b = i1 + 1 < frames.Count ? frames[i1 + 1] : a;
            // the neighbours for the curve, unless play stopped between them
            var a0 = i1 > 0 && !a.cut ? frames[i1 - 1] : a;
            var b1 = i1 + 2 < frames.Count && !frames[i1 + 2].cut ? frames[i1 + 2] : b;
            float span = Mathf.Max(1e-4f, b.t - a.t);
            float k = b.t > a.t ? Mathf.Clamp01((t - a.t) / span) : 0f;
            bool stopped = b.cut; if (stopped) { k = 0f; b = a; b1 = a; }
            cut = a.cut; Goal = a.n || b.n; Cup = a.k;
            carrier = k > 0.5f ? b.c : a.c;
            // the puck moves too fast for a curve to help: straight between frames
            puck = Vector3.Lerp(new Vector3(a.puck[0], a.puck[2], a.puck[1]), new Vector3(b.puck[0], b.puck[2], b.puck[1]), k);
            var p = a.p;
            for (int i = 0; i + 4 < p.Length; i += 5)
            {
                int role = (int)p[i];
                if (role < 0 || role >= into.Length) continue;
                var pa = new Vector2(p[i + 1], p[i + 2]);
                float ha = p[i + 3];
                int act = (int)p[i + 4];
                Vector2 pos = pa, vel = Vector2.zero; float h = ha;
                if (Find(b, role, out var pb, out var hb, out var actB))
                {
                    var p0 = Find(a0, role, out var q0, out _, out _) ? q0 : pa - (pb - pa);
                    var p3 = Find(b1, role, out var q3, out _, out _) ? q3 : pb + (pb - pa);
                    pos = CatmullRom(p0, pa, pb, p3, k);
                    vel = b == a && !stopped ? Vector2.zero : CatmullRomD(p0, pa, pb, p3, k) / span; // (out of frames: he waits where he is, and doesn't run on the spot)
                    h = ha + Mathf.DeltaAngle(ha, hb) * k;
                    if (k > 0.5f) act = actB;
                }
                into[role].pos = pos;
                into[role].vel = vel;
                into[role].heading = h;
                into[role].act = act;
                into[role].present = true;
                into[role].slowest = Slowest(i1, role);
            }
        }

        /// The slowest he'll be going over the next seven tenths of a second: is he stopping, or only easing off?
        float Slowest(int from, int role)
        {
            float least = 99f; if (!Find(frames[from], role, out var was, out _, out _)) return least;
            for (int j = from + 1; j < frames.Count && j <= from + 7 && !frames[j].cut; j++)
            {
                if (!Find(frames[j], role, out var now, out _, out _)) break;
                least = Mathf.Min(least, (now - was).magnitude / Mathf.Max(0.01f, frames[j].t - frames[j - 1].t)); was = now;
            }
            return least;
        }

        static Vector3 Puck(FrameData f) => new Vector3(f.puck[0], f.puck[2], f.puck[1]);

        /// Who's sat in a penalty box, and who's been thrown out of the game (whether or not we saw him go).
        public void Away(float t, HashSet<int> box, HashSet<int> gone)
        {
            box.Clear(); gone.Clear(); if (frames.Count == 0) return;
            var f = frames[IndexAt(t)];
            if (f.b != null) box.UnionWith(f.b);
            if (f.g != null) gone.UnionWith(f.g);
        }

        /// How long till each man who's off the ice is on it, and where he'll be then (99: not soon).
        public void Due(float t, float within, float[] due, Vector2[] at)
        {
            for (int i = 0; i < due.Length; i++) due[i] = 99f;
            for (int j = IndexAt(t) + 1; j < frames.Count && frames[j].t < t + within && !frames[j].cut; j++)
                for (int i = 0; i + 4 < frames[j].p.Length; i += 5)
                {
                    int role = (int)frames[j].p[i];
                    if (role < 0 || role >= due.Length || due[role] < 99f) continue;
                    if (Benches.Waiting(new Vector2(frames[j].p[i + 1], frames[j].p[i + 2]))) continue;
                    due[role] = frames[j].t - t; at[role] = new Vector2(frames[j].p[i + 1], frames[j].p[i + 2]);
                }
        }

        /// The next pass and who gets it, for everyone at time t (`carrier` as Sample gave it).
        public void Ahead(float t, int carrier, Soon[] into)
        {
            for (int i = 0; i < into.Length; i++) into[i] = default;
            int i0 = IndexAt(t);
            // a shot: when the puck really goes, however long he had to wind up
            var next = i0 + 1 < frames.Count && !frames[i0 + 1].cut ? frames[i0 + 1] : null;
            for (int i = 0; next != null && i + 4 < next.p.Length; i += 5)
            {
                int role = (int)next.p[i], what = (int)next.p[i + 4];
                if (what != Act.Shoot && what != Act.Slap && what != Act.Backhand || role < 0 || role >= into.Length) continue;
                for (int j = Mathf.Max(0, i0 - 1); j + 1 < frames.Count && j < i0 + 11 && !frames[j + 1].cut; j++)
                {
                    if (!Find(frames[j], role, out var p0, out _, out _) || !Find(frames[j + 1], role, out var p1, out float aim, out _)) break;
                    var a = new Vector2(frames[j].puck[0], frames[j].puck[1]); var b = new Vector2(frames[j + 1].puck[0], frames[j + 1].puck[1]);
                    if ((b - a).magnitude < 50f * (frames[j + 1].t - frames[j].t) || (b - p1).magnitude < (a - p0).magnitude + 1.5f || (a - p0).magnitude > 6f) continue;
                    into[role].shooting = true; into[role].shotIn = Mathf.Max(0f, frames[j].t - t); into[role].shotAim = aim;
                    // (who had it last: a mate a way off, and it's come straight to him, and he never stopped it)
                    int m = j; while (m > 0 && m > j - 10 && frames[m].c < 0 && !frames[m].cut) m--;
                    var fed = new Vector2(frames[m].puck[0], frames[m].puck[1]) - p0;
                    if (what == Act.Slap && frames[m].c >= 0 && frames[m].c != role && fed.magnitude > 9f) { into[role].oneTimer = true; into[role].feedFrom = new Vector3(fed.x, 0f, fed.y).normalized; }
                    break;
                }
            }
            // a tip: the puck comes to him from the point, and off his blade
            var here = frames[i0];
            for (int i = 0; i + 4 < here.p.Length; i += 5)
            {
                int role = (int)here.p[i]; if ((int)here.p[i + 4] != Act.Tip || role < 0 || role >= into.Length) continue;
                float best = 4.5f;
                for (int j = Mathf.Max(0, i0 - 7); j + 1 < frames.Count && j < i0 + 9; j++)
                {
                    if (frames[j + 1].cut || !Find(frames[j], role, out var p0, out float h0, out _) || !Find(frames[j + 1], role, out var p1, out _, out _)) continue;
                    if (into[role].Tip(Puck(frames[j]) - new Vector3(p0.x, 0f, p0.y), Puck(frames[j + 1]) - new Vector3(p1.x, 0f, p1.y), h0, ref best, out float k)) into[role].tipIn = Mathf.Lerp(frames[j].t, frames[j + 1].t, k) - t;
                }
            }
            // a scrum or a fight: about to be in it, or just out of it (a cut isn't looked past)
            for (int way = -1; way <= 1; way += 2)
                for (int j = i0, n = 0; j >= 0 && j < frames.Count && n < (way < 0 ? 14 : 9); j += way, n++)
                {
                    if (n > 0 && (way < 0 ? frames[j + 1].cut : frames[j].cut)) break;
                    for (int i = 0; i + 4 < frames[j].p.Length; i += 5)
                    {
                        int role = (int)frames[j].p[i], did = (int)frames[j].p[i + 4];
                        if ((did == Act.Scrum || did == Act.Shove || did == Act.Fight || did == Act.Part) && role >= 0 && role < into.Length) into[role].squared = true;
                    }
                }
            // a faceoff: the puck lands, lies there a moment, and it's away
            for (int j = Mathf.Max(1, i0 - 6); j + 1 < frames.Count && j < i0 + 16 && !frames[j + 1].cut; j++)
            {
                Vector3 a = Puck(frames[j]), d = Puck(frames[j + 1]) - a;
                if (a.y > 0.2f || Puck(frames[Mathf.Max(0, j - 4)]).y < 0.2f || d.y > 0.2f || new Vector2(d.x, d.z).magnitude < 0.8f) continue;
                for (int i = 0; i + 4 < frames[j].p.Length; i += 5)
                {
                    int role = (int)frames[j].p[i];
                    if ((int)frames[j].p[i + 4] != Act.Faceoff || role < 0 || role >= into.Length) continue;
                    into[role].drawing = true; into[role].drawIn = frames[j].t - t; into[role].drawDir = d.normalized;
                }
                break;
            }
            bool gone = carrier < 0;
            for (int j = i0 + 1; j < frames.Count && frames[j].t < t + 1.3f && !frames[j].cut; j++)
            {
                var f = frames[j];
                if (!gone)
                {
                    if (f.c == carrier) continue;
                    gone = true;
                    if (f.t < t + 0.5f && carrier < into.Length && Find(f, carrier, out _, out _, out int act) && act == Act.Pass)
                    {
                        var d = j + 1 < frames.Count && !frames[j + 1].cut ? Puck(frames[j + 1]) - Puck(f) : Puck(f) - Puck(frames[j - 1]); d.y = 0f;
                        into[carrier].passing = d.sqrMagnitude > 0.5f; into[carrier].passIn = Mathf.Max(0f, f.t - 0.05f - t); into[carrier].passDir = d.normalized; // (the puck is somebody's till half way between two frames)
                    }
                }
                if (f.c < 0) continue;
                // the last of its flight: the frame it got to him in
                for (int k = j; f.c < into.Length && k > 0 && k > j - 5 && !frames[k].cut; k--)
                {
                    if (!Find(frames[k], f.c, out var p1, out _, out _) || !Find(frames[k - 1], f.c, out var p0, out _, out _)) break;
                    var a = Puck(frames[k]) - new Vector3(p1.x, 0f, p1.y); var d = a - (Puck(frames[k - 1]) - new Vector3(p0.x, 0f, p0.y)); d.y = 0f;
                    if (d.magnitude < 25f * (frames[k].t - frames[k - 1].t)) continue;
                    if (a.y > 1.5f) break;
                    into[f.c].coming = true; into[f.c].comeIn = frames[k].t - t; into[f.c].comeDir = d.normalized; into[f.c].comeAt = Soon.Meet(a, d, 3.75f);
                    break;
                }
                break;
            }
        }

        /// Where a camera following the puck should be pointing at time t: its place averaged over a stretch from just before to
        /// just after, most weight in the middle, so the pan is one smooth curve that's already turning when the play does.
        /// `deep`: how far into a zone it is (0 to 1), over a longer stretch. Nothing is read across a stop where everyone reset.
        public Vector3 Lead(float t, float rate, out float deep)
        {
            deep = 0; if (frames.Count == 0) return Vector3.zero;
            int i0 = IndexAt(t); float from = frames[i0].t, w0 = 0, w1 = 0, near = 0; Vector3 sum = Vector3.zero;
            float mid = t + 0.65f * rate, half = 1.25f * rate, midZ = t + 0.8f * rate, halfZ = 3.2f * rate;
            void Take(FrameData f, float weigh)
            {
                float a = (f.t - mid) / half, b = (f.t - midZ) / halfZ;
                if (Mathf.Abs(a) < 1f) { float k = 0.5f + 0.5f * Mathf.Cos(Mathf.PI * a); k *= weigh; sum += new Vector3(f.puck[0], 0, f.puck[1]) * k; w0 += k; }
                if (Mathf.Abs(b) < 1f) { float k = (0.5f + 0.5f * Mathf.Cos(Mathf.PI * b)) * weigh; near += Mathf.InverseLerp(38f, 74f, Mathf.Abs(f.puck[0])) * k; w1 += k; }
            }
            for (int i = i0; i >= 0 && frames[i].t > midZ - halfZ; i--) { Take(frames[i], 1f); if (frames[i].cut) break; }
            for (int i = i0 + 1; i < frames.Count && frames[i].t < midZ + halfZ && !frames[i].cut; i++) Take(frames[i], 1f);
            deep = w1 > 0 ? near / w1 : 0; return w0 > 0 ? sum / w0 : new Vector3(frames[i0].puck[0], 0, frames[i0].puck[1]);
        }

        /// Drop frames well behind the playhead (keeps memory flat over a long game).
        public void Trim(float before)
        {
            int n = 0;
            while (n < frames.Count - 3 && frames[n + 1].t < before) n++;
            if (n > 0) frames.RemoveRange(0, n);
        }
    }

    /// Men close together. The game only has where each man's middle is, so two of them fighting over a puck can end up in the
    /// same place: here they're moved apart (in the picture only) till they're shoulder to shoulder, and each is told who's
    /// round him and which of theirs he's up against.
    public class Apart
    {
        public struct Body { public Vector2 pos; public int team, act; public bool on, fixed_; } // (team: 0 home, 1 away, 2 an official; fixed_: a goalie holds his ground)
        const float Wide = 1.95f; // as close as two men stand, middle to middle
        Vector2[] off = new Vector2[0], q = new Vector2[0]; bool[] was = new bool[0];
        public void Snap() { for (int i = 0; i < was.Length; i++) was[i] = false; }
        public Vector2 Moved(int i) => i < off.Length ? off[i] : Vector2.zero;
        static bool Down(int act) => act == Act.Fight || act == Act.Scrum || act == Act.Shove || act == Act.Down || act == Act.Bench || act == Act.Box;

        public void Step(Body[] b, PlayerView[] views, float dt)
        {
            int n = b.Length;
            if (off.Length != n) { off = new Vector2[n]; q = new Vector2[n]; was = new bool[n]; }
            for (int i = 0; i < n; i++) q[i] = b[i].pos;
            for (int pass = 0; pass < 4; pass++)
                for (int i = 0; i < n; i++)
                {
                    if (!b[i].on || Down(b[i].act)) continue;
                    for (int j = i + 1; j < n; j++)
                    {
                        if (!b[j].on || Down(b[j].act) || b[i].fixed_ && b[j].fixed_) continue;
                        var d = q[j] - q[i]; float m = d.magnitude;
                        // (a hit goes in closer)
                        float room = b[i].act == Act.Hit || b[j].act == Act.Hit || b[i].act == Act.Lineup || b[j].act == Act.Lineup ? 1.5f : Wide;
                        if (m >= room) continue;
                        d = m > 0.05f ? d / m : new Vector2(1f, 0f);
                        float push = room - m, mine = b[i].fixed_ ? 0f : b[j].fixed_ ? 1f : 0.5f;
                        q[i] -= d * (push * mine); q[j] += d * (push * (1f - mine));
                    }
                }
            float k = 1f - Mathf.Exp(-dt / 0.09f);
            for (int i = 0; i < n; i++)
            {
                var want = q[i] - b[i].pos;
                off[i] = was[i] ? Vector2.Lerp(off[i], want, k) : want;
                was[i] = b[i].on;
                if (!b[i].on) continue;
                // (never pushed through the boards)
                var p = b[i].pos + off[i]; var w = new Vector3(p.x, 0f, p.y);
                float least = Mathf.Min(1.1f, ModelSkater.Inside(new Vector3(b[i].pos.x, 0f, b[i].pos.y)));
                if (ModelSkater.Inside(w) < least) { w = ModelSkater.InBoards(w, least); off[i] = new Vector2(w.x, w.z) - b[i].pos; }
                b[i].pos += off[i];
            }
            for (int i = 0; i < n; i++)
            {
                var v = views[i]; if (v == null) continue;
                v.near.Clear(); v.rival = null; float best = 4.6f;
                if (!b[i].on) continue;
                for (int j = 0; j < n; j++)
                {
                    if (j == i || !b[j].on || views[j] == null) continue;
                    float m = (b[j].pos - b[i].pos).magnitude;
                    if (m < 7.5f) v.near.Add(views[j]);
                    if (m < best && b[i].team + b[j].team == 1 && !b[j].fixed_) { best = m; v.rival = views[j]; v.rivalAt = new Vector3(b[j].pos.x, 0f, b[j].pos.y); }
                }
            }
        }
    }
}
