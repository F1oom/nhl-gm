// The ice's surface through a period: fresh and dark after the flood, then cut up. Most of it is where play always goes (the
// slot, the faceoff circles, the crease, along the boards), and on top of that every man leaves tracks where he really skates.
using System.Collections.Generic;
using UnityEngine;

namespace Nhl3D
{
    public class IceWear : MonoBehaviour
    {
        const int PPF = 4, W = 200 * PPF, H = 84 * PPF;
        Texture2D tex;
        readonly float[] usual = new float[W * H]; readonly byte[] cut = new byte[W * H], now = new byte[W * H];
        readonly Dictionary<int, Vector2> last = new Dictionary<int, Vector2>();
        float through = 0.35f, shown = -1f, wait; bool dirty = true;

        public void Set(Material ice)
        {
            tex = new Texture2D(W, H, TextureFormat.R8, false, true) { wrapMode = TextureWrapMode.Clamp, filterMode = FilterMode.Bilinear };
            ice.SetTexture("_Wear", tex);
            for (int y = 0; y < H; y++) for (int x = 0; x < W; x++)
            {
                float fx = Mathf.Abs((x + 0.5f) / PPF - 100f), fy = Mathf.Abs((y + 0.5f) / PPF - H / 2f / PPF);
                float Spot(float cx, float cy, float r) => Mathf.Exp(-((fx - cx) * (fx - cx) + (fy - cy) * (fy - cy)) / (r * r));
                float u = 0.42f + 0.5f * Spot(78, 0, 13) + 0.35f * Spot(86, 0, 6) + 0.4f * Spot(69, 22, 11) + 0.25f * Spot(20, 22, 7) + 0.25f * Spot(0, 0, 8);
                u += 0.25f * Mathf.SmoothStep(0, 1, Mathf.InverseLerp(33, 39, fy)) + 0.3f * Mathf.InverseLerp(90, 97, fx) + 0.35f * Mathf.InverseLerp(40, 42, fy) * Mathf.InverseLerp(34, 28, fx);
                usual[y * W + x] = u * (0.7f + 0.6f * Mathf.PerlinNoise(x * 0.028f, y * 0.028f));
            }
            Send();
        }

        /// How far through the period play is (0 to 1). Back to the start of one: the ice has been flooded.
        public void Through(float t)
        {
            if (t < through - 0.3f) { System.Array.Clear(cut, 0, cut.Length); last.Clear(); dirty = true; }
            through = t; if (Mathf.Abs(t - shown) > 0.01f) dirty = true;
        }

        /// A man's two blades, from where he was a moment ago to here.
        public void Skate(int who, Vector2 to)
        {
            if (!last.TryGetValue(who, out var from)) { last[who] = to; return; }
            var d = to - from; float len = d.magnitude;
            if (len < 0.35f) return;
            last[who] = to;
            if (len > 8f) return; // (a faceoff, a seek: he didn't skate there)
            var side = new Vector2(-d.y, d.x) / len * 0.42f;
            for (float s = 0; s < len; s += 1f / PPF) for (int k = -1; k <= 1; k += 2)
            {
                var p = from + d * (s / len) + side * k;
                int x = (int)((p.x + 100f) * PPF), y = (int)((p.y + H / 2f / PPF) * PPF);
                if (x >= 0 && y >= 0 && x < W && y < H) cut[y * W + x] = (byte)Mathf.Min(150, cut[y * W + x] + 14);
            }
            dirty = true;
        }

        void Send()
        {
            for (int i = 0; i < now.Length; i++) now[i] = (byte)Mathf.Min(255f, usual[i] * (22f + 135f * through) + cut[i] * 0.8f);
            tex.SetPixelData(now, 0); tex.Apply(false);
            shown = through; dirty = false; wait = 0;
        }

        void Update() { wait += Time.deltaTime; if (dirty && tex && wait > 1f) Send(); }
        void OnDestroy() { if (tex) Destroy(tex); }

        /// The scratches themselves, a tile that repeats every 26 ft: red and green their slope, blue how white they are, alpha a
        /// cloudiness. Skates cut long shallow arcs, many of them in pairs, and shorter hooks where someone turned or stopped.
        public static Texture2D Scratches()
        {
            const int N = 1024; const float K = N / 26f; var h = new float[N * N]; var rng = new System.Random(89);
            float U() => (float)rng.NextDouble();
            void Arc(float x, float y, float r, float a, float span, float w, float deep)
            {
                float step = 0.8f / r;
                for (float t = 0; t < span; t += step)
                {
                    float px = x + Mathf.Cos(a + t) * r, py = y + Mathf.Sin(a + t) * r, fade = deep * Mathf.Min(1f, Mathf.Min(t, span - t) / span * 5f);
                    int x0 = Mathf.FloorToInt(px - w), y0 = Mathf.FloorToInt(py - w), m = Mathf.CeilToInt(w * 2f);
                    for (int j = 0; j <= m; j++) for (int i = 0; i <= m; i++)
                    {
                        float dx = x0 + i - px, dy = y0 + j - py, g = 1f - (dx * dx + dy * dy) / (w * w);
                        if (g <= 0) continue;
                        int q = ((y0 + j) & (N - 1)) * N + ((x0 + i) & (N - 1)); if (g * fade > h[q]) h[q] = g * fade;
                    }
                }
            }
            for (int k = 0; k < 420; k++)
            {
                float r = K * (5f + U() * U() * 60f), a = U() * 6.28f, len = K * (2f + U() * 9f), x = U() * N, y = U() * N, deep = 0.2f + 0.8f * U() * U(), w = 0.75f + U() * 0.55f;
                Arc(x, y, r, a, len / r, w, deep);
                if (k % 3 == 0) Arc(x + Mathf.Cos(a) * K * 0.7f, y + Mathf.Sin(a) * K * 0.7f, r, a, len / r, w, deep * 0.8f);
            }
            for (int k = 0; k < 130; k++) { float r = K * (0.5f + U() * 1.6f), a = U() * 6.28f; float x = U() * N, y = U() * N; for (int j = 0; j < 3; j++) Arc(x, y, r + j * 2.2f, a, 0.5f + U() * 1.1f, 0.9f, 0.35f + 0.5f * U()); }
            var px = new Color32[N * N];
            float Cloud(float x, float y, float f) // a noise that joins up at the tile's edges
            {
                float u = x / N, v = y / N;
                float P(float s, float t) => Mathf.PerlinNoise(s * f + 40.3f, t * f + 50.1f);
                return Mathf.Lerp(Mathf.Lerp(P(u, v), P(u - 1, v), u), Mathf.Lerp(P(u, v - 1), P(u - 1, v - 1), u), v);
            }
            for (int y = 0; y < N; y++) for (int x = 0; x < N; x++)
            {
                float l = h[y * N + ((x - 1) & (N - 1))], r = h[y * N + ((x + 1) & (N - 1))], d = h[((y - 1) & (N - 1)) * N + x], u = h[((y + 1) & (N - 1)) * N + x];
                float cl = Mathf.Clamp01(0.5f + ((Cloud(x, y, 5f) - 0.5f) * 0.7f + (Cloud(x, y, 21f) - 0.5f) * 0.5f) * 1.5f);
                px[y * N + x] = new Color32((byte)(127.5f + (l - r) * 120f), (byte)(127.5f + (d - u) * 120f), (byte)(h[y * N + x] * 255f), (byte)(cl * 255f));
            }
            var t2 = new Texture2D(N, N, TextureFormat.RGBA32, true, true) { wrapMode = TextureWrapMode.Repeat, anisoLevel = 8 };
            t2.SetPixels32(px); t2.Apply(true, true);
            return t2;
        }
    }
}
