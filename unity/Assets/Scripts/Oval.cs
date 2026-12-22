// The rink's outline as a path that everything in the building follows: places are measured round it (`q`, from 0 to 8: a corner, a side, a
// corner, an end, and so on), outward from the boards in feet (`o`), and up. Going outward the corners get longer and the straights
// don't, so an aisle keeps its place (its q) from the bottom row to the top.
using System.Collections.Generic;
using UnityEngine;

namespace Nhl3D
{
    public static class Oval
    {
        const float R = ArenaBuilder.CORNER, X = ArenaBuilder.HL - R, Z = ArenaBuilder.HW - R;

        static float Len(int k, float o) => k % 2 == 0 ? Mathf.PI / 2f * (R + o) : k == 1 || k == 5 ? 2 * X : 2 * Z;
        /// All the way round, `o` feet out.
        public static float Round(float o) => 4 * (X + Z) + 2 * Mathf.PI * (R + o);
        /// Feet round to q at o, and back.
        public static float S(float q, float o) { int k = Mathf.Min((int)q, 7); float s = 0; for (int i = 0; i < k; i++) s += Len(i, o); return s + (q - k) * Len(k, o); }
        public static float Q(float s, float o)
        {
            s = Mathf.Repeat(s, Round(o));
            for (int k = 0; k < 8; k++) { float l = Len(k, o); if (s <= l) return k + s / l; s -= l; }
            return 0;
        }

        /// The point on the boards at q, and the way out from it.
        public static void At(float q, out Vector2 p, out Vector2 n)
        {
            q = Mathf.Repeat(q, 8f); int k = (int)q; float t = q - k; int c = (k + 1) / 2 % 4; // the corner this is in, or that the straight leads to
            Vector2 Mid(int i) => new Vector2(i == 0 || i == 3 ? X : -X, i < 2 ? Z : -Z);
            if (k % 2 == 0) { float a = (k / 2 + t) * Mathf.PI / 2f; n = new Vector2(Mathf.Cos(a), Mathf.Sin(a)); p = Mid(k / 2) + n * R; return; }
            float b = (k / 2 + 1) * Mathf.PI / 2f; n = new Vector2(Mathf.Round(Mathf.Cos(b)), Mathf.Round(Mathf.Sin(b)));
            p = Vector2.Lerp(Mid(k / 2) + n * R, Mid(c) + n * R, t);
        }
        public static Vector3 On(float q, float o, float y) { At(q, out var p, out var n); return new Vector3(p.x + n.x * o, y, p.y + n.y * o); }
        public static Vector3 OnS(float s, float o, float y) => On(Q(s, o), o, y);
        public static Vector3 Out(float q) { At(q, out _, out var n); return new Vector3(n.x, 0, n.y); }

        /// The places to stop at going from s0 to s1 (feet round, at o), so that straight pieces between them follow the curve.
        public static List<float> Stops(float s0, float s1, float o, float bend = 0.13f)
        {
            var l = new List<float> { s0 }; float per = Round(o), at = 0;
            for (int lap = -1; lap <= 1; lap++)
            {
                at = lap * per;
                for (int k = 0; k < 8; k++)
                {
                    float len = Len(k, o);
                    if (at > s0 + 0.05f && at < s1 - 0.05f) l.Add(at);
                    if (k % 2 == 0) { int n = Mathf.CeilToInt(Mathf.PI / 2f / bend); for (int i = 1; i < n; i++) { float s = at + len * i / n; if (s > s0 + 0.05f && s < s1 - 0.05f) l.Add(s); } }
                    at += len;
                }
            }
            l.Add(s1); return l;
        }
    }
}
