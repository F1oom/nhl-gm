// What a stick looks like: a flat-sided shaft with tape and a knob at the butt, a thin blade that curves and is taped, and a
// goalie's wide paddle. ModelSkater.MakeStick lays the stick out in plain blocks (where the shaft, the paddle and the
// blade are, which way the blade runs); this puts the real shapes over those blocks and hides them, so the look and the
// way he handles it can change apart.
using System.Collections.Generic;
using UnityEngine;

namespace Nhl3D
{
    public static class StickLook
    {
        static readonly Dictionary<string, Mesh> meshes = new Dictionary<string, Mesh>();
        // the colours on a stick, as a strip of pixels: shaft, grip tape, the club's bands, blade tape, bare blade, paddle
        const int Shaft = 0, Grip = 1, Band = 2, Tape = 3, Bare = 4, Paddle = 5, Colors = 6;

        public static void Dress(Transform stick, Transform blade, bool goalie, int id, Color club)
        {
            float end = 0f; var line = new List<Vector3>(); float low = 0f, high = 0f; bool has = false;
            foreach (Transform t in stick) if (t.name == "Shaft") end = t.localPosition.z + t.localScale.z / 2f;
            foreach (Transform t in blade)
            {
                if (t.name != "BladeMesh") continue;
                // the block's middle line, from the end nearest the heel
                var s = t.localScale; bool alongX = s.x > s.z; var half = t.localRotation * (alongX ? Vector3.right : Vector3.forward) * (Mathf.Max(s.x, s.z) / 2f);
                Vector3 a = t.localPosition - half, b = t.localPosition + half; if (a.sqrMagnitude > b.sqrMagnitude) (a, b) = (b, a);
                if (line.Count == 0) line.Add(a); line.Add(b);
                if (!has) { low = t.localPosition.y - s.y / 2f; high = t.localPosition.y + s.y / 2f; has = true; }
            }
            if (end <= 0f || line.Count < 2) return;
            bool white = Mathf.Abs(id * 31) % 5 < 2; // some tape their blades white (two looks a club, no more: sticks that look the same are drawn together)
            var shaftC = goalie ? new Color(0.9f, 0.9f, 0.9f) : new Color(0.06f, 0.06f, 0.068f);
            var tapeW = new Color(0.86f, 0.86f, 0.84f); var tapeB = new Color(0.035f, 0.035f, 0.035f);
            var pal = new Color[Colors]; pal[Shaft] = shaftC; pal[Grip] = tapeW; pal[Band] = club; pal[Tape] = white ? tapeW : tapeB; pal[Bare] = goalie ? shaftC : new Color(0.09f, 0.09f, 0.1f); pal[Paddle] = shaftC;
            var mat = Mats.Lit(Color.white, 0.4f, 0f, Strip(pal));
            bool unit = Mathf.Abs(end - 1f) < 0.01f; // (a stick laid out one long and stretched to reach)
            foreach (var t in new[] { stick, blade }) foreach (Transform c in t) { var r = c.GetComponent<Renderer>(); if (r) r.enabled = false; }
            Put(stick, "ShaftLook", $"shaft{goalie}{end}", () => ShaftMesh(end, unit ? 4.7f : end, goalie), mat);
            Put(blade, "BladeLook", $"blade{goalie}{line.Count}{line[line.Count - 1]}", () => BladeMesh(line, low, high, goalie), mat);
        }

        static void Put(Transform on, string name, string key, System.Func<Mesh> make, Material mat)
        {
            if (!meshes.TryGetValue(key, out var m) || !m) meshes[key] = m = make();
            var go = new GameObject(name); go.transform.SetParent(on, false);
            go.AddComponent<MeshFilter>().sharedMesh = m; go.AddComponent<MeshRenderer>().sharedMaterial = mat;
        }

        static readonly Dictionary<string, Texture2D> strips = new Dictionary<string, Texture2D>();
        static Texture2D Strip(Color[] c)
        {
            string key = string.Join("", System.Array.ConvertAll(c, x => ColorUtility.ToHtmlStringRGB(x)));
            if (strips.TryGetValue(key, out var t) && t) return t;
            t = new Texture2D(c.Length, 1, TextureFormat.RGBA32, false) { filterMode = FilterMode.Point, wrapMode = TextureWrapMode.Clamp };
            t.SetPixels(c); t.Apply(false, true); strips[key] = t; return t;
        }

        /// Rings of points joined into a skin; ring i to i + 1 takes color[i]. Flat-sided: every face has its own corners.
        static Mesh Skin(List<Vector3[]> rings, List<int> color, bool smoothAlong)
        {
            var v = new List<Vector3>(); var uv = new List<Vector2>(); var tri = new List<int>(); int n = rings[0].Length;
            void Quad(Vector3 a, Vector3 b, Vector3 c, Vector3 d, int col)
            {
                int k = v.Count; v.AddRange(new[] { a, b, c, d }); var u = new Vector2((col + 0.5f) / Colors, 0.5f); uv.AddRange(new[] { u, u, u, u });
                tri.AddRange(new[] { k, k + 1, k + 2, k, k + 2, k + 3 });
            }
            for (int i = 0; i < rings.Count - 1; i++) for (int j = 0; j < n; j++) { int q = (j + 1) % n; Quad(rings[i][j], rings[i + 1][j], rings[i + 1][q], rings[i][q], color[i]); }
            foreach (int i in new[] { 0, rings.Count - 1 })
            {
                var mid = Vector3.zero; foreach (var p in rings[i]) mid += p / n;
                for (int j = 0; j < n; j++) { int q = (j + 1) % n; if (i == 0) Quad(mid, rings[i][j], rings[i][q], mid, color[0]); else Quad(mid, rings[i][q], rings[i][j], mid, color[color.Count - 1]); }
            }
            var m = new Mesh(); m.SetVertices(v); m.SetUVs(0, uv); m.SetTriangles(tri, 0); m.RecalculateNormals();
            // facing out, whichever way the rings ran
            var nm = m.normals; float outward = 0f; var c0 = Vector3.zero; foreach (var p in rings[0]) c0 += p / n; var c1 = Vector3.zero; foreach (var p in rings[1]) c1 += p / n;
            for (int k = 0; k < 4 * n; k++) outward += Vector3.Dot(nm[k], v[k] - (c0 + c1) / 2f);
            if (outward < 0f) { tri.Reverse(); m.SetTriangles(tri, 0); m.RecalculateNormals(); }
            if (smoothAlong)
            {
                // the long faces run smoothly into each other round the curve
                nm = m.normals; var sum = new Dictionary<(Vector3, int), Vector3>();
                for (int k = 0; k < v.Count; k++) { var key = (v[k], Side(nm[k])); sum.TryGetValue(key, out var s); sum[key] = s + nm[k]; }
                for (int k = 0; k < v.Count; k++) nm[k] = sum[(v[k], Side(nm[k]))].normalized;
                m.SetNormals(nm);
            }
            m.RecalculateBounds(); return m;
        }
        static int Side(Vector3 n) => Mathf.Abs(n.y) > 0.6f ? (n.y > 0 ? 1 : 2) : n.x + n.z * 0.3f > 0 ? 3 : 4;

        /// A rectangle with its corners cut, across the shaft at z.
        static Vector3[] Cut(float z, float w, float h, float y, float c) => new[]
        {
            new Vector3(-w + c, y - h, z), new Vector3(w - c, y - h, z), new Vector3(w, y - h + c, z), new Vector3(w, y + h - c, z),
            new Vector3(w - c, y + h, z), new Vector3(-w + c, y + h, z), new Vector3(-w, y + h - c, z), new Vector3(-w, y - h + c, z),
        };

        static Mesh ShaftMesh(float end, float feet, bool goalie)
        {
            var rings = new List<Vector3[]>(); var col = new List<int>(); float k = end / feet; // (z in the stick's own units; the rest is feet)
            const float W = 0.036f, H = 0.05f;
            void Ring(float z, float w, float h, float y, int then) { rings.Add(Cut(z * k, w, h, y, Mathf.Min(w, h) * 0.38f)); col.Add(then); }
            // the knob of tape at the butt, the taped grip, the shaft with the club's bands
            Ring(0f, 0.044f, 0.058f, 0, Grip); Ring(0.02f, 0.055f, 0.07f, 0, Grip); Ring(0.09f, 0.055f, 0.07f, 0, Grip); Ring(0.12f, W + 0.004f, H + 0.004f, 0, Grip);
            float grip = goalie ? 0.45f : 0.62f; Ring(grip, W + 0.004f, H + 0.004f, 0, Shaft); Ring(grip + 0.005f, W, H, 0, Shaft);
            if (goalie)
            {
                // the paddle: from just under the top hand down to the heel
                float top = feet - 2.1f;
                Ring(top - 0.18f, W, H, 0, Paddle); Ring(top + 0.02f, 0.04f, 0.12f, 0.045f, Paddle); Ring(top + 0.12f, 0.04f, 0.148f, 0.05f, Paddle);
                Ring(feet - 1.2f, 0.04f, 0.148f, 0.05f, Band); Ring(feet - 0.95f, 0.04f, 0.148f, 0.05f, Paddle); Ring(feet, 0.036f, 0.148f, 0.05f, Paddle);
            }
            else
            {
                Ring(feet * 0.5f, W, H, 0, Band); Ring(feet * 0.5f + 0.42f, W, H, 0, Shaft); Ring(feet * 0.5f + 0.5f, W, H, 0, Band); Ring(feet * 0.5f + 0.56f, W, H, 0, Shaft);
                Ring(feet - 0.3f, W * 0.95f, H, 0, Bare); Ring(feet + 0.02f, W * 0.7f, H * 1.1f, 0, Bare);
            }
            col.RemoveAt(col.Count - 1);
            return Skin(rings, col, false);
        }

        /// Along the middle line of the blocks: the heel as deep as the shaft, the blade thin, curving more toward the toe, which is round.
        static Mesh BladeMesh(List<Vector3> line, float low, float high, bool goalie)
        {
            var total = 0f; for (int i = 1; i < line.Count; i++) total += (line[i] - line[i - 1]).magnitude;
            Vector3 At(float d) { for (int i = 1; i < line.Count; i++) { float s = (line[i] - line[i - 1]).magnitude; if (d <= s || i == line.Count - 1) return Vector3.LerpUnclamped(line[i - 1], line[i], d / s); d -= s; } return line[0]; }
            var run = (line[line.Count - 1] - line[0]).normalized; run.y = 0; run.Normalize(); var side = Vector3.Cross(Vector3.up, run);
            bool straight = line.Count == 2; // (blocks with no curve of their own get one, toward the shooting side)
            var rings = new List<Vector3[]>(); var col = new List<int>(); const int N = 18; float h = high - low;
            for (int i = 0; i <= N; i++)
            {
                float t = i / (float)N; t = 1f - Mathf.Pow(1f - t, 1.35f); var c = At(t * total); c.y = 0;
                if (straight) c += side * (0.13f * t * t);
                // round at the toe, a little rocker underneath, deepest past the middle
                float toe = Mathf.Sqrt(Mathf.Clamp01(1f - Mathf.Pow(Mathf.Clamp01((t - 0.8f) / 0.2f), 2.6f) * 0.82f));
                float bottom = low + h * (0.05f * Mathf.Pow(Mathf.Abs(t - 0.45f) * 2f, 2f) + (1f - toe) * 0.38f), top = low + h * (Mathf.Lerp(goalie ? 0.98f : 0.86f, 1f, Mathf.SmoothStep(0, 1, t * 1.6f)) - (1f - toe) * 0.62f);
                float w = Mathf.Lerp(0.034f, 0.019f, Mathf.SmoothStep(0, 1, t * 3f)) * (goalie ? 1.25f : 1f);
                var ahead = At(Mathf.Min(total, t * total + 0.03f)) - At(Mathf.Max(0, t * total - 0.03f)); ahead.y = 0; var s = Vector3.Cross(Vector3.up, ahead.normalized); if (straight) s = (s - run * (0.26f * t / total)).normalized;
                float e = Mathf.Min(0.012f, (top - bottom) * 0.3f);
                rings.Add(new[] { c - s * w * 0.6f + Vector3.up * bottom, c + s * w * 0.6f + Vector3.up * bottom, c + s * w + Vector3.up * (bottom + e), c + s * w + Vector3.up * (top - e), c + s * w * 0.6f + Vector3.up * top, c - s * w * 0.6f + Vector3.up * top, c - s * w + Vector3.up * (top - e), c - s * w + Vector3.up * (bottom + e) });
                if (i < N) col.Add(t < (goalie ? 0.12f : 0.2f) ? Bare : t > 0.93f ? Bare : Tape);
            }
            return Skin(rings, col, true);
        }
    }
}
