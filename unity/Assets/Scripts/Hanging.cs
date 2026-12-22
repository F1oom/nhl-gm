// The scoreboard hung over the ice (two of them in Seattle): its shape and size are the building's own (src/engine/arenas.ts), and what's on
// it comes from Screens.cs. Every face has the game on it with the score under it; most boards have a ring of lamps round the bottom too.
using System.Collections.Generic;
using UnityEngine;

namespace Nhl3D
{
    public static class Hanging
    {
        static readonly Color Shell = new Color(0.1f, 0.1f, 0.115f), Steel = new Color(0.45f, 0.46f, 0.49f);

        /// The faces of a board seen from above, each a line from left to right as you stand in front of it.
        static List<List<Vector2>> Faces(string shape, float w, float d)
        {
            var l = new List<List<Vector2>>(); float hx = w / 2, hz = d / 2;
            if (shape == "wedge")
            {
                // three-sided: a point toward centre ice, a screen for each side of the building, and a bowed one for the end behind it
                var end = new List<Vector2>(); for (int i = 0; i <= 10; i++) { float t = i / 10f * 2 - 1; end.Add(new Vector2(hx - 2.6f * t * t, hz * t)); }
                float ex = hx - 2.6f; l.Add(end); l.Add(new List<Vector2> { new Vector2(ex, hz), new Vector2(-hx, 1.2f) }); l.Add(new List<Vector2> { new Vector2(-hx, -1.2f), new Vector2(ex, -hz) }); return l;
            }
            float r = shape == "round" ? Mathf.Min(hx, hz) * 0.42f : 0.01f; int n = shape == "round" ? 6 : 0;
            for (int k = 0; k < 4; k++)
            {
                var f = new List<Vector2>();
                foreach (int c in new[] { (k + 3) % 4, k })
                {
                    var mid = new Vector2(c == 0 || c == 3 ? hx - r : r - hx, c < 2 ? hz - r : r - hz); float a0 = c == k ? k * 90f : k * 90f - 45f;
                    for (int i = 0; i <= n; i++) { float a = (a0 + (n > 0 ? 45f * i / n : c == k ? 45f : 0f)) * Mathf.Deg2Rad; f.Add(n > 0 ? mid + new Vector2(Mathf.Cos(a), Mathf.Sin(a)) * r : new Vector2(c == 0 || c == 3 ? hx : -hx, c < 2 ? hz : -hz)); }
                }
                l.Add(f);
            }
            return l;
        }

        class Sheet { public readonly List<Vector3> v = new List<Vector3>(); public readonly List<Vector2> uv = new List<Vector2>(); public readonly List<int> tri = new List<int>(); }
        /// A bent sheet along a face, from height y0 to y1; `lean`: how far its foot is drawn in; its picture runs from uv r.min to r.max.
        static void Bend(Sheet s, List<Vector2> f, float grow, float y0, float y1, Rect r, float lean = 0f)
        {
            float len = Long(f), at = 0; for (int i = 0; i < f.Count; i++)
            {
                if (i > 0) at += Vector2.Distance(f[i - 1], f[i]); float u = Mathf.Lerp(r.xMin, r.xMax, at / len); var p = f[i] * grow; var foot = p * (1f - lean);
                s.v.Add(new Vector3(foot.x, y0, foot.y)); s.uv.Add(new Vector2(u, r.yMin)); s.v.Add(new Vector3(p.x, y1, p.y)); s.uv.Add(new Vector2(u, r.yMax));
                if (i > 0) { int k = s.v.Count - 4; s.tri.AddRange(new[] { k, k + 1, k + 2, k + 2, k + 1, k + 3 }); }
            }
        }
        static float Long(List<Vector2> f) { float l = 0; for (int i = 1; i < f.Count; i++) l += Vector2.Distance(f[i - 1], f[i]); return l; }
        static void Rim(Parts p, List<List<Vector2>> faces, float grow, float y, float tall, float wide, Color c)
        {
            foreach (var f in faces) for (int i = 1; i < f.Count; i++) { Vector2 a = f[i - 1] * grow, b = f[i] * grow; if ((a - b).sqrMagnitude > 0.01f) p.Bar(new Vector3(a.x, y, a.y), new Vector3(b.x, y, b.y), tall, c); }
            foreach (var f in faces) p.Box(new Vector3(f[0].x * grow, y, f[0].y * grow), new Vector3(wide, tall, wide), c);
        }
        static void Lid(Parts p, List<List<Vector2>> faces, float grow, float y, Color c)
        {
            foreach (var f in faces) for (int i = 1; i < f.Count; i++) { Vector2 a = f[i - 1] * grow, b = f[i] * grow; p.Quad(new Vector3(a.x, y, a.y), new Vector3(b.x, y, b.y), new Vector3(0, y, 0), new Vector3(0, y, 0) + new Vector3(b.x - a.x, 0, b.y - a.y) * 0.001f, c, 0f); }
        }

        /// The lowest a board can hang and stay out of the game camera's picture at its widest.
        static float Clear(ArenaData a, float x, float d)
        {
            // (as CameraRig frames it: 118 ft of ice across, tilted up until the near boards are the bottom edge)
            float back = ArenaBuilder.HW + a.camBack, reach = back + 4f, half = Mathf.Atan(59f / Mathf.Sqrt(a.camHeight * a.camHeight + reach * reach)) * 1.05f / (16f / 9f);
            float pitch = Mathf.Min(Mathf.Atan2(a.camHeight, reach + 14f), Mathf.Atan2(a.camHeight - 4f, a.camBack) - half);
            return a.camHeight - Mathf.Tan(pitch - half) * (back - d / 2);
        }

        /// Hangs the board or boards. Returns where the (first) one is.
        public static Vector3 Build(Transform root, ArenaData a, Screens screens, float roof)
        {
            bool two = a.scoreboard == "dual"; var spots = two ? new[] { new Vector3(-68, 0, 0), new Vector3(68, 0, 0) } : new[] { new Vector3(a.scoreboard == "offset" ? 22 : 0, 0, 0) };
            var b = a.board; var faces = Faces(b.shape, b.w, b.d); float ringH = 2.6f, gap = 1.1f, foot = b.rings > 0 ? ringH + gap : 0; bool stack = b.shape == "stack"; float low = stack ? b.h * 0.34f : 0;
            float bottom = Mathf.Max(33f, Clear(a, 0, b.d) + 1.5f), y0 = Mathf.Min(bottom, roof - b.h - 9f) + foot + low, y1 = y0 + b.h - low;
            Sheet video = new Sheet(), strip = new Sheet(), ribbon = new Sheet(), slate = new Sheet(); var p = new Parts();
            foreach (var f in faces)
            {
                float len = Long(f), hs = Mathf.Min(len / Screens.StripShape, (y1 - y0) * 0.34f), yv = y0 + hs + 0.35f, shape = len / (y1 - yv);
                Bend(strip, f, 1.012f, y0, y0 + hs, new Rect(0, 0, 1, 1));
                float u = Mathf.Min(1f, shape / Screens.VideoShape), v = Mathf.Min(1f, Screens.VideoShape / shape); Bend(video, f, 1.012f, yv, y1, new Rect((1 - u) / 2, (1 - v) / 2, u, v));
                Bend(new Sheet(), f, 1f, y0, y1, default);
                // (a second row below, smaller and tipped toward the seats down by the glass)
                if (stack) { float hl = low - 1f, sv = len * 0.86f / hl; float u2 = Mathf.Min(1f, sv / Screens.VideoShape), v2 = Mathf.Min(1f, Screens.VideoShape / sv); Bend(video, f, 0.96f, y0 - low, y0 - 1f, new Rect((1 - u2) / 2, (1 - v2) / 2, u2, v2), 0.12f); }
                for (int i = 1; i < f.Count; i++) p.Quad(new Vector3(f[i - 1].x, y0, f[i - 1].y), new Vector3(f[i].x, y0, f[i].y), new Vector3(f[i - 1].x, y1, f[i - 1].y), new Vector3(f[i].x, y1, f[i].y), Shell, 0f);
            }
            Rim(p, faces, 1.014f, y0 - 0.2f, 0.45f, 0.55f, Shell * 1.5f); Rim(p, faces, 1.014f, y1 + 0.2f, 0.45f, 0.55f, Shell * 1.5f); Lid(p, faces, 1f, y0 - (stack ? low : 0f), Shell); Lid(p, faces, 1f, y1, Shell);
            void Ring(float grow, float at, float tall)
            {
                float whole = 0; foreach (var f in faces) whole += Long(f) * grow; float reps = Mathf.Max(1, Mathf.Round(whole / (tall * Screens.RibbonShape) * 2) / 2), done = 0; // (half a turn of the picture at a time, so it meets itself)
                foreach (var f in faces) { float len = Long(f) * grow; Bend(ribbon, f, grow, at, at + tall, new Rect(done / whole * reps, 0, len / whole * reps, 1)); done += len; }
                Rim(p, faces, grow * 0.995f, at - 0.1f, 0.3f, 0.3f, Shell * 1.5f); Rim(p, faces, grow * 0.995f, at + tall + 0.1f, 0.3f, 0.3f, Shell * 1.5f); Lid(p, faces, grow * 0.99f, at - 0.05f, Shell); Lid(p, faces, grow * 0.99f, at + tall + 0.05f, Shell);
            }
            float under = y0 - low - foot;
            if (b.rings > 0) Ring(b.ringWide, under, ringH);
            if (b.rings > 1) Ring(b.ringWide, y1 + gap, ringH);
            if (b.under)
            {
                // screens on the underside, for the rows by the glass: one tipped to each side
                float ux = b.w * 0.34f, uz = b.d * 0.3f, uy = under - 0.4f;
                foreach (float e in new[] { -1f, 1f }) { int k = slate.v.Count; foreach (var (x, z) in new[] { (-ux, 0.4f), (ux, 0.4f), (-ux, uz), (ux, uz) }) { slate.v.Add(new Vector3(x * e, uy - (z < 1 ? 1.6f : 0f), z * e)); slate.uv.Add(new Vector2(x > 0 ? 1 : 0, z < 1 ? 0 : 1)); } slate.tri.AddRange(new[] { k, k + 1, k + 2, k + 2, k + 1, k + 3 }); }
            }
            // what holds it up: a frame on top, and cables to the roof
            float yt = y1 + (b.rings > 1 ? ringH + gap + 0.6f : 0.6f), cx = b.w * 0.32f, cz = b.d * 0.3f;
            foreach (float s in new[] { -1f, 1f }) { p.Bar(new Vector3(-cx * 1.3f, yt + 1f, s * cz), new Vector3(cx * 1.3f, yt + 1f, s * cz), 1f, Steel); p.Bar(new Vector3(s * cx, yt + 1f, -cz * 1.3f), new Vector3(s * cx, yt + 1f, cz * 1.3f), 1f, Steel); }
            foreach (float sx in new[] { -1f, 1f }) foreach (float sz in new[] { -1f, 1f }) { p.Bar(new Vector3(sx * cx, yt + 1f, sz * cz), new Vector3(sx * cx, roof - 5f, sz * cz), 0.22f, Steel); if (b.rings > 0) p.Bar(new Vector3(sx * cx, under + ringH, sz * cz), new Vector3(sx * cx, y0, sz * cz), 0.5f, Shell); }
            var first = Vector3.zero;
            foreach (var at in spots)
            {
                var t = new GameObject("Scoreboard").transform; t.SetParent(root, false); t.localPosition = at; if (at.x < 0) t.localRotation = Quaternion.Euler(0, 180, 0);
                void Put(string name, Sheet s, Material m) { if (s.v.Count > 0) MeshKit.Obj(name, t, MeshKit.Build(s.v, s.uv, s.tri), m, false); }
                Put("Video", video, screens.video); Put("Score", strip, screens.strip); Put("Ring", ribbon, screens.ribbon); Put("Under", slate, screens.slate); p.Make("Frame", t, Mats.Of("NHL/House"));
                screens.faces.Add(new Bounds(at + Vector3.up * (y0 + y1) / 2, new Vector3(b.w, b.h, Mathf.Max(b.w, b.d)))); if (first == Vector3.zero) first = at + Vector3.up * under;
            }
            return first;
        }
    }
}
