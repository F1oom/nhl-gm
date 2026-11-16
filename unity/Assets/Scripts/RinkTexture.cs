// The ice surface and its markings at NHL dimensions (200 x 85 ft, 28 ft corners), drawn at
// 8 pixels a foot: the centre red line, the blue lines (25 ft from centre), goal lines
// 11 ft from the boards (x = ±89), the five faceoff circles (15 ft radius) and nine dots,
// the creases (6 ft radius, light blue), the trapezoids behind the nets and the
// referee's crease.
using UnityEngine;

namespace Nhl3D
{
    public static class RinkTexture
    {
        const int PPF = 8; // pixels per foot
        const int W = 200 * PPF, H = 85 * PPF;
        static Color32[] px;

        static readonly Color32 Ice = new Color32(236, 242, 248, 255);
        static readonly Color32 Red = new Color32(196, 30, 42, 255);
        static readonly Color32 Blue = new Color32(18, 62, 160, 255);
        static readonly Color32 Crease = new Color32(120, 176, 230, 255);

        static int X(float ft) => Mathf.RoundToInt((ft + 100f) * PPF);
        static int Y(float ft) => Mathf.RoundToInt((ft + 42.5f) * PPF);
        static void Set(int x, int y, Color32 c) { if (x >= 0 && x < W && y >= 0 && y < H) px[y * W + x] = c; }

        static void Rect(float x0, float y0, float x1, float y1, Color32 c)
        {
            for (int y = Y(y0); y <= Y(y1); y++) for (int x = X(x0); x <= X(x1); x++) Set(x, y, c);
        }
        static void Disc(float cx, float cy, float r, Color32 c)
        {
            for (int y = Y(cy - r); y <= Y(cy + r); y++) for (int x = X(cx - r); x <= X(cx + r); x++)
            {
                float dx = x / (float)PPF - 100f - cx, dy = y / (float)PPF - 42.5f - cy;
                if (dx * dx + dy * dy <= r * r) Set(x, y, c);
            }
        }
        static void Circle(float cx, float cy, float r, float w, Color32 c, float fromDeg = 0, float toDeg = 360)
        {
            for (int y = Y(cy - r - w); y <= Y(cy + r + w); y++) for (int x = X(cx - r - w); x <= X(cx + r + w); x++)
            {
                float dx = x / (float)PPF - 100f - cx, dy = y / (float)PPF - 42.5f - cy;
                float d = Mathf.Sqrt(dx * dx + dy * dy);
                if (Mathf.Abs(d - r) > w / 2) continue;
                float a = Mathf.Atan2(dy, dx) * Mathf.Rad2Deg; if (a < 0) a += 360;
                if (fromDeg <= toDeg ? (a >= fromDeg && a <= toDeg) : (a >= fromDeg || a <= toDeg)) Set(x, y, c);
            }
        }
        static void Line(float x0, float y0, float x1, float y1, float w, Color32 c)
        {
            int n = Mathf.CeilToInt(Vector2.Distance(new Vector2(x0, y0), new Vector2(x1, y1)) * PPF * 2);
            for (int i = 0; i <= n; i++) { float t = i / (float)n; Disc(Mathf.Lerp(x0, x1, t), Mathf.Lerp(y0, y1, t), w / 2, c); }
        }

        public static Texture2D Make()
        {
            px = new Color32[W * H];
            var rng = new System.Random(89);
            // the ice isn't one flat colour: a faint cloudiness (the paint under it, the flooding) ...
            for (int y = 0; y < H; y++) for (int x = 0; x < W; x++)
            {
                float n = Mathf.PerlinNoise(x * 0.011f, y * 0.011f) * 0.6f + Mathf.PerlinNoise(x * 0.06f, y * 0.06f) * 0.4f;
                int d = Mathf.RoundToInt((n - 0.5f) * 10f) + rng.Next(-2, 3);
                px[y * W + x] = new Color32((byte)(Ice.r + d), (byte)(Ice.g + d), (byte)(Ice.b + d / 2), 255);
            }
            // ... and the skate marks: long faint arcs, thickest where play goes (the slot, the faceoff dots, along the boards)
            for (int k = 0; k < 900; k++)
            {
                float cx = (float)(rng.NextDouble() * 190 - 95), cy = (float)(rng.NextDouble() * 80 - 40);
                float r = 6 + (float)rng.NextDouble() * 40, a0 = (float)(rng.NextDouble() * 6.28), span = 0.3f + (float)rng.NextDouble() * 0.9f;
                byte shade = (byte)(rng.Next(0, 2) == 0 ? 218 : 247);
                for (float t = 0; t < span; t += 0.6f / r)
                {
                    float x = cx + Mathf.Cos(a0 + t) * r, yy = cy + Mathf.Sin(a0 + t) * r;
                    int ix = X(x), iy = Y(yy);
                    if (ix < 0 || ix >= W || iy < 0 || iy >= H) continue;
                    var c = px[iy * W + ix];
                    px[iy * W + ix] = new Color32((byte)((c.r + shade) / 2), (byte)((c.g + shade) / 2), (byte)((c.b + shade + 6) / 2), 255);
                }
            }
            const float thin = 2f / 12f; // 2-inch lines
            // the creases (filled light blue, red outline): a 6 ft semicircle in front of each goal line
            foreach (float s in new[] { 1f, -1f })
            {
                float gx = 89f * s;
                for (int y = Y(-6); y <= Y(6); y++) for (int x = X(Mathf.Min(gx, gx - 6 * s)); x <= X(Mathf.Max(gx, gx - 6 * s)); x++)
                {
                    float dx = x / (float)PPF - 100f - gx, dy = y / (float)PPF - 42.5f;
                    if (dx * s <= 0 && dx * dx + dy * dy <= 36f) Set(x, y, Crease);
                }
                Circle(gx, 0, 6, thin, Red, s > 0 ? 90 : 270, s > 0 ? 270 : 90);
                // goal line across the rink, and the trapezoid behind the net (22 ft at the goal line, 28 ft at the end boards)
                Rect(gx - thin / 2, -40, gx + thin / 2, 40, Red);
                Line(gx, 11, 100 * s, 14, thin, Red);
                Line(gx, -11, 100 * s, -14, thin, Red);
                // the end-zone faceoff circles and dots, with the hash marks
                foreach (float t in new[] { 22f, -22f })
                {
                    float cx = 69f * s;
                    Circle(cx, t, 15, thin, Red);
                    Disc(cx, t, 1f, Red);
                    foreach (float side in new[] { 1f, -1f }) foreach (float h in new[] { -2.9f, 2.9f })
                        Rect(cx + h - thin / 2, t + side * 14.8f, cx + h + thin / 2, t + side * 17f, Red);
                }
                // the neutral-zone dots (5 ft inside the blue lines)
                foreach (float t in new[] { 22f, -22f }) Disc(20f * s, t, 1f, Red);
                // the blue line (12 inches wide)
                Rect(25f * s - 0.5f, -42.5f, 25f * s + 0.5f, 42.5f, Blue);
            }
            // the centre red line (12 inches), the centre circle and dot (blue)
            Rect(-0.5f, -42.5f, 0.5f, 42.5f, Red);
            Circle(0, 0, 15, thin, Blue);
            Disc(0, 0, 0.5f, Blue);
            // the referee's crease: a 10 ft semicircle at the boards in front of the scorer's bench (the near side)
            Circle(0, -42.5f, 10, thin, Red, 0, 180);

            var tex = new Texture2D(W, H, TextureFormat.RGBA32, true) { wrapMode = TextureWrapMode.Clamp, anisoLevel = 8 };
            tex.SetPixels32(px);
            tex.Apply(true, true);
            px = null;
            return tex;
        }
    }
}
