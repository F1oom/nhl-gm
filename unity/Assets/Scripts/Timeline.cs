// The position timeline as it streams in: frames by game-second, and where everyone is at
// any moment between them. Positions follow a smooth curve through the frames (Catmull-Rom,
// so a skater curves through his path instead of turning sharp corners every tenth of a
// second), each player's velocity comes from the same curve, and nothing blends across a
// stoppage.
using System.Collections.Generic;
using UnityEngine;

namespace Nhl3D
{
    public struct Pose { public Vector2 pos; public Vector2 vel; public float heading; public int act; public bool present; }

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
        public void Sample(float t, Pose[] into, out Vector3 puck, out bool cut, out int carrier)
        {
            for (int i = 0; i < into.Length; i++) into[i].present = false;
            puck = Vector3.zero; cut = false; carrier = -1;
            if (frames.Count == 0) return;
            int i1 = IndexAt(t);
            var a = frames[i1];
            var b = i1 + 1 < frames.Count ? frames[i1 + 1] : a;
            // the neighbours for the curve, unless play stopped between them
            var a0 = i1 > 0 && !a.cut ? frames[i1 - 1] : a;
            var b1 = i1 + 2 < frames.Count && !frames[i1 + 2].cut ? frames[i1 + 2] : b;
            float span = Mathf.Max(1e-4f, b.t - a.t);
            float k = b.t > a.t ? Mathf.Clamp01((t - a.t) / span) : 0f;
            if (b.cut) { k = 0f; b = a; b1 = a; }
            cut = a.cut;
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
                    vel = CatmullRomD(p0, pa, pb, p3, k) / span;
                    h = ha + Mathf.DeltaAngle(ha, hb) * k;
                    if (k > 0.5f) act = actB;
                }
                into[role].pos = pos;
                into[role].vel = vel;
                into[role].heading = h;
                into[role].act = act;
                into[role].present = true;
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
}
