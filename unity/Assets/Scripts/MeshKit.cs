// Geometry helpers: the rink's rounded-rectangle outline (and rings offset from it),
// walls, stepped seating rows, boxes and simple solids, all in feet.
using System.Collections.Generic;
using UnityEngine;

namespace Nhl3D
{
    public static class MeshKit
    {
        /// Points around a rounded rectangle (half length, half width, corner radius), counter-clockwise from +x, with outward normals.
        public static List<(Vector2 p, Vector2 n)> Outline(float hl, float hw, float r, int perCorner = 14)
        {
            var pts = new List<(Vector2, Vector2)>();
            Vector2[] centers = { new Vector2(hl - r, hw - r), new Vector2(-(hl - r), hw - r), new Vector2(-(hl - r), -(hw - r)), new Vector2(hl - r, -(hw - r)) };
            for (int c = 0; c < 4; c++)
            {
                float a0 = c * Mathf.PI / 2;
                for (int i = 0; i <= perCorner; i++)
                {
                    float a = a0 + (Mathf.PI / 2) * i / perCorner;
                    var n = new Vector2(Mathf.Cos(a), Mathf.Sin(a));
                    pts.Add((centers[c] + n * r, n));
                }
            }
            return pts;
        }

        /// The outline with points put in at the edges of the gaps (from x to x, pairs of them) in its near side, the straight at the lowest y.
        public static List<(Vector2 p, Vector2 n)> Cut(List<(Vector2 p, Vector2 n)> outline, float[] gaps)
        {
            var o = new List<(Vector2, Vector2)>();
            for (int i = 0; i < outline.Count; i++)
            {
                var (p, n) = outline[i]; var (q, _) = outline[(i + 1) % outline.Count];
                o.Add((p, n));
                if (p.y < 0f && Mathf.Abs(p.y - q.y) < 0.01f && q.x - p.x > 80f) foreach (float x in gaps) o.Add((new Vector2(x, p.y), n));
            }
            return o;
        }
        public static bool InGap(Vector2 a, Vector2 b, float[] gaps)
        {
            if (gaps == null || a.y > 0f || Mathf.Abs(a.y - b.y) > 0.01f) return false;
            float x = (a.x + b.x) / 2f;
            for (int i = 0; i + 1 < gaps.Length; i += 2) if (x > gaps[i] && x < gaps[i + 1]) return true;
            return false;
        }

        /// A vertical wall along an outline (offset outward by `off`), from height y0 to y1, facing inward (or both ways).
        public static Mesh Wall(List<(Vector2 p, Vector2 n)> outline, float off, float y0, float y1, bool inward = true, float uScale = 0.05f, float[] gaps = null)
        {
            if (gaps != null) outline = Cut(outline, gaps);
            var v = new List<Vector3>(); var uv = new List<Vector2>(); var tri = new List<int>();
            float u = 0;
            for (int i = 0; i <= outline.Count; i++)
            {
                var (p, n) = outline[i % outline.Count];
                var q = p + n * off;
                if (i > 0) { var (pp, pn) = outline[(i - 1) % outline.Count]; u += Vector2.Distance(pp + pn * off, q) * uScale; }
                v.Add(new Vector3(q.x, y0, q.y)); uv.Add(new Vector2(u, 0));
                v.Add(new Vector3(q.x, y1, q.y)); uv.Add(new Vector2(u, 1));
                if (i == 0 || InGap(outline[i - 1].p, p, gaps)) continue;
                int b = v.Count - 4;
                // Unity's front faces wind clockwise as seen: inward faces the ice
                if (inward) { tri.AddRange(new[] { b, b + 2, b + 1, b + 2, b + 3, b + 1 }); }
                else { tri.AddRange(new[] { b, b + 1, b + 2, b + 2, b + 1, b + 3 }); }
            }
            return Build(v, uv, tri);
        }

        /// A flat ring between two offsets of an outline at height y (a tread of seats, a concourse, a ledge).
        public static Mesh Ring(List<(Vector2 p, Vector2 n)> outline, float off0, float off1, float y, float y1 = float.NaN, float[] gaps = null)
        {
            if (gaps != null) outline = Cut(outline, gaps);
            if (float.IsNaN(y1)) y1 = y;
            var v = new List<Vector3>(); var uv = new List<Vector2>(); var tri = new List<int>();
            for (int i = 0; i <= outline.Count; i++)
            {
                var (p, n) = outline[i % outline.Count];
                var a = p + n * off0; var b = p + n * off1;
                v.Add(new Vector3(a.x, y, a.y)); uv.Add(new Vector2(i, 0));
                v.Add(new Vector3(b.x, y1, b.y)); uv.Add(new Vector2(i, 1));
                if (i == 0 || InGap(outline[i - 1].p, p, gaps)) continue;
                int k = v.Count - 4;
                tri.AddRange(new[] { k, k + 2, k + 1, k + 2, k + 3, k + 1 });
            }
            return Build(v, uv, tri);
        }

        /// Stepped seating: `rows` rows starting at offset `off`, height `y`, each `depth` deep and `rise` higher (`gone`: a stretch of a row left out).
        public static Mesh Steps(List<(Vector2 p, Vector2 n)> outline, float off, float y, int rows, float depth, float rise, System.Func<Vector2, int, bool> gone = null)
        {
            var v = new List<Vector3>(); var uv = new List<Vector2>(); var tri = new List<int>();
            void Quad(Vector3 a, Vector3 b, Vector3 c, Vector3 d)
            {
                int k = v.Count;
                v.Add(a); v.Add(b); v.Add(c); v.Add(d);
                uv.Add(Vector2.zero); uv.Add(Vector2.right); uv.Add(Vector2.up); uv.Add(Vector2.one);
                tri.AddRange(new[] { k, k + 1, k + 2, k + 2, k + 1, k + 3 }); // treads face up, risers face the ice
            }
            for (int r = 0; r < rows; r++)
            {
                float o0 = off + r * depth, o1 = o0 + depth, h = y + r * rise;
                for (int i = 0; i < outline.Count; i++)
                {
                    var (p0, n0) = outline[i]; var (p1, n1) = outline[(i + 1) % outline.Count];
                    if (gone != null && gone((p0 + p1) / 2, r)) continue;
                    Vector2 a0 = p0 + n0 * o0, a1 = p1 + n1 * o0, b0 = p0 + n0 * o1, b1 = p1 + n1 * o1;
                    // riser (facing the ice), then the tread
                    Quad(new Vector3(a0.x, h, a0.y), new Vector3(a1.x, h, a1.y), new Vector3(a0.x, h + rise, a0.y), new Vector3(a1.x, h + rise, a1.y));
                    Quad(new Vector3(a0.x, h + rise, a0.y), new Vector3(a1.x, h + rise, a1.y), new Vector3(b0.x, h + rise, b0.y), new Vector3(b1.x, h + rise, b1.y));
                }
            }
            return Build(v, uv, tri);
        }

        public static Mesh Build(List<Vector3> v, List<Vector2> uv, List<int> tri)
        {
            var m = new Mesh();
            if (v.Count > 65000) m.indexFormat = UnityEngine.Rendering.IndexFormat.UInt32;
            m.SetVertices(v); m.SetUVs(0, uv); m.SetTriangles(tri, 0);
            m.RecalculateNormals(); m.RecalculateBounds();
            return m;
        }

        public static GameObject Obj(string name, Transform parent, Mesh mesh, Material mat, bool shadows = true)
        {
            var go = new GameObject(name);
            go.transform.SetParent(parent, false);
            go.AddComponent<MeshFilter>().sharedMesh = mesh;
            var r = go.AddComponent<MeshRenderer>();
            r.sharedMaterial = mat;
            r.shadowCastingMode = shadows ? UnityEngine.Rendering.ShadowCastingMode.On : UnityEngine.Rendering.ShadowCastingMode.Off;
            return go;
        }

        static readonly Dictionary<PrimitiveType, Mesh> prims = new Dictionary<PrimitiveType, Mesh>();
        /// Unity's built-in cube, sphere, capsule, cylinder and quad (without CreatePrimitive's collider: there's no physics in the build).
        public static Mesh PrimMesh(PrimitiveType type)
        {
            if (prims.TryGetValue(type, out var m) && m) return m;
            string file = type == PrimitiveType.Cube ? "Cube.fbx" : type == PrimitiveType.Sphere ? "Sphere.fbx" : type == PrimitiveType.Capsule ? "Capsule.fbx" : type == PrimitiveType.Cylinder ? "Cylinder.fbx" : "Quad.fbx";
            m = Resources.GetBuiltinResource<Mesh>(file);
            prims[type] = m;
            return m;
        }

        public static GameObject Prim(PrimitiveType type, string name, Transform parent, Vector3 pos, Vector3 scale, Material mat, Quaternion? rot = null)
        {
            var go = new GameObject(name);
            go.AddComponent<MeshFilter>().sharedMesh = PrimMesh(type);
            go.AddComponent<MeshRenderer>();
            go.transform.SetParent(parent, false);
            go.transform.localPosition = pos;
            go.transform.localScale = scale;
            go.transform.localRotation = rot ?? Quaternion.identity;
            go.GetComponent<MeshRenderer>().sharedMaterial = mat;
            return go;
        }
    }
}
