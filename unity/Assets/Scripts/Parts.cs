// Builds many small solid things into one mesh, each with its own colour and gloss, so a whole players' bench is one draw.
using System.Collections.Generic;
using UnityEngine;

namespace Nhl3D
{
    public class Parts
    {
        readonly List<Vector3> v = new List<Vector3>(), n = new List<Vector3>();
        readonly List<Color> c = new List<Color>();
        readonly List<int> tri = new List<int>();

        static Color Paint(Color k, float gloss) { k = k.linear; k.a = gloss; return k; } // (a mesh's colours go to the shader as they are)

        public Parts Quad(Vector3 a, Vector3 b, Vector3 d, Vector3 e, Color col, float gloss = 0.3f) // a b along the bottom, d e above them, as seen
        {
            int i = v.Count; var nn = Vector3.Cross(d - a, b - a).normalized; var p = Paint(col, gloss);
            foreach (var q in new[] { a, b, d, e }) { v.Add(q); n.Add(nn); c.Add(p); }
            tri.AddRange(new[] { i, i + 2, i + 1, i + 2, i + 3, i + 1 });
            return this;
        }

        public Parts Box(Vector3 at, Vector3 size, Color col, float gloss = 0.3f, Quaternion? turn = null)
        {
            var r = turn ?? Quaternion.identity; var h = size / 2f;
            foreach (var (f, u) in new[] { (Vector3.forward, Vector3.up), (Vector3.back, Vector3.up), (Vector3.left, Vector3.up), (Vector3.right, Vector3.up), (Vector3.up, Vector3.forward), (Vector3.down, Vector3.forward) })
            {
                var s = Vector3.Cross(u, f); // to the right, looking at the face from outside: -s .. s
                Vector3 P(float x, float y) => at + r * Vector3.Scale(f - s * x + u * y, h);
                Quad(P(1, -1), P(-1, -1), P(1, 1), P(-1, 1), col, gloss);
            }
            return this;
        }

        /// A square bar from one place to another (no ends).
        public Parts Bar(Vector3 a, Vector3 b, float wide, Color col, float gloss = 0.3f)
        {
            var f = (b - a).normalized; var s = Vector3.Cross(f, Mathf.Abs(f.y) > 0.9f ? Vector3.right : Vector3.up).normalized * (wide / 2); var u = Vector3.Cross(s, f).normalized * (wide / 2);
            Quad(a + s + u, a - s + u, b + s + u, b - s + u, col, gloss); Quad(a - s - u, a + s - u, b - s - u, b + s - u, col, gloss); Quad(a + s - u, a + s + u, b + s - u, b + s + u, col, gloss); Quad(a - s + u, a - s - u, b - s + u, b - s - u, col, gloss);
            return this;
        }

        /// A pipe along a path.
        public Parts Tube(IList<Vector3> path, float radius, Color col, float gloss = 0.5f, int sides = 10)
        {
            var p = Paint(col, gloss); int start = v.Count; Vector3 side = Vector3.zero;
            for (int i = 0; i < path.Count; i++)
            {
                var along = (path[Mathf.Min(i + 1, path.Count - 1)] - path[Mathf.Max(i - 1, 0)]).normalized;
                side = side == Vector3.zero ? Vector3.Cross(along, Mathf.Abs(along.y) > 0.9f ? Vector3.right : Vector3.up).normalized : Vector3.ProjectOnPlane(side, along).normalized;
                var other = Vector3.Cross(along, side);
                for (int k = 0; k <= sides; k++)
                {
                    float a = k * Mathf.PI * 2f / sides; var o = side * Mathf.Cos(a) + other * Mathf.Sin(a);
                    v.Add(path[i] + o * radius); n.Add(o); c.Add(p);
                    if (i == 0 || k == 0) continue;
                    int j = start + i * (sides + 1) + k, q = j - sides - 1;
                    tri.AddRange(new[] { q - 1, q, j - 1, q, j, j - 1 });
                }
            }
            return this;
        }

        /// A round thing standing up: a list of (height, radius), closed at the top.
        public Parts Turned(Vector3 at, Color col, float gloss, int sides, params (float y, float r)[] shape)
        {
            var p = Paint(col, gloss);
            for (int i = 0; i + 1 < shape.Length; i++)
            {
                var (y0, r0) = shape[i]; var (y1, r1) = shape[i + 1]; int s0 = v.Count;
                for (int k = 0; k <= sides; k++)
                {
                    float a = k * Mathf.PI * 2f / sides; var o = new Vector3(Mathf.Cos(a), 0, Mathf.Sin(a)); var nn = (o * (y1 - y0) + Vector3.up * (r0 - r1)).normalized;
                    v.Add(at + o * r0 + Vector3.up * y0); v.Add(at + o * r1 + Vector3.up * y1); n.Add(nn); n.Add(nn); c.Add(p); c.Add(p);
                    if (k == 0) continue;
                    int b = s0 + k * 2; tri.AddRange(new[] { b - 2, b - 1, b, b - 1, b + 1, b });
                }
            }
            return this;
        }

        public GameObject Make(string name, Transform parent, Material mat = null)
        {
            var m = new Mesh();
            if (v.Count > 65000) m.indexFormat = UnityEngine.Rendering.IndexFormat.UInt32;
            m.SetVertices(v); m.SetNormals(n); m.SetColors(c); m.SetTriangles(tri, 0); m.RecalculateBounds();
            return MeshKit.Obj(name, parent, m, mat ? mat : Mats.Of("NHL/Parts"), false);
        }
    }
}
