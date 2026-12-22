// The rink's edge by distance along it: a way to walk round the boards (or any line a set distance outside them) in feet,
// starting at the middle of the far side (by the benches) and going clockwise from above, which is left to right as seen
// from the ice.
using System.Collections.Generic;
using UnityEngine;

namespace Nhl3D
{
    public static class Rim
    {
        const float A = ArenaBuilder.HL - ArenaBuilder.CORNER, B = ArenaBuilder.HW - ArenaBuilder.CORNER, R = ArenaBuilder.CORNER, Q = R * Mathf.PI / 2f;
        public const float Length = 4 * A + 4 * B + 4 * Q;
        static readonly float[] joints = { 0, A, A + Q, A + Q + 2 * B, A + 2 * Q + 2 * B, 3 * A + 2 * Q + 2 * B, 3 * A + 3 * Q + 2 * B, 3 * A + 3 * Q + 4 * B, 3 * A + 4 * Q + 4 * B, Length };
        /// Where the long near side starts and ends (x falls from A to -A along it).
        public static float Near(float x) => joints[4] + (A - x);
        /// The far side's distance for an x (negative x: the far end of the lap).
        public static float Far(float x) => x >= 0 ? x : Length + x;

        public static void At(float s, out Vector2 p, out Vector2 n)
        {
            s = Mathf.Repeat(s, Length);
            int k = 0; while (k < 8 && s >= joints[k + 1]) k++;
            float d = s - joints[k];
            Vector2 Turn(float cx, float cz, float from, out Vector2 nn) { float a = from + d / R; nn = new Vector2(Mathf.Sin(a), Mathf.Cos(a)); return new Vector2(cx, cz) + nn * R; }
            const float H = Mathf.PI / 2f;
            switch (k)
            {
                case 0: p = new Vector2(d, B + R); n = Vector2.up; break;
                case 1: p = Turn(A, B, 0, out n); break;
                case 2: p = new Vector2(A + R, B - d); n = Vector2.right; break;
                case 3: p = Turn(A, -B, H, out n); break;
                case 4: p = new Vector2(A - d, -B - R); n = Vector2.down; break;
                case 5: p = Turn(-A, -B, 2 * H, out n); break;
                case 6: p = new Vector2(-A - R, -B + d); n = Vector2.left; break;
                case 7: p = Turn(-A, B, 3 * H, out n); break;
                default: p = new Vector2(-A + d, B + R); n = Vector2.up; break;
            }
        }

        /// The places to put a corner between two distances: both ends, where a curve starts or stops, and every few feet of it.
        public static List<float> Stops(float s0, float s1, float curve = 2.2f)
        {
            var at = new List<float> { s0 };
            for (int lap = 0; lap <= 1; lap++) for (int k = 0; k < 9; k++)
            {
                float a = joints[k] + lap * Length, b = joints[k + 1] + lap * Length;
                if (a > s0 + 0.01f && a < s1 - 0.01f) at.Add(a);
                if (k % 2 == 0 || k == 8) continue;
                int n = Mathf.CeilToInt((b - a) / curve);
                for (int i = 1; i < n; i++) { float s = Mathf.Lerp(a, b, i / (float)n); if (s > s0 + 0.01f && s < s1 - 0.01f) at.Add(s); }
            }
            at.Add(s1);
            return at;
        }
    }
}
