// The Stanley Cup, once it's been won: on its table at centre ice, over the head of whoever has it, handed from one man to the next, and on
// the ice for the picture. The app says where it is (FrameData.k); in somebody's hands it goes where his hands are. Its shape is the real
// one's: thirty-five and a quarter inches tall, a barrel of five bands, three collars, a neck and the bowl on top. When the home side's won
// it, paper in their colours comes down from the rafters.
using System.Collections.Generic;
using UnityEngine;

namespace Nhl3D
{
    public class StanleyCup : MonoBehaviour
    {
        public const int None = 0, OnIce = 1, OnTable = 2, Hands = 3; // FrameData.k: where it is; from Hands on, a man's role + 3
        public static readonly Vector3 Table = new Vector3(0f, 0f, -3f), Picture = new Vector3(-0.55f, 0f, -6.3f); const float Top = 2.5f;
        Transform cup, table; MeshRenderer paper; Material paperMat; int was; float changed, lifted = -1f; Vector3 fromAt; Quaternion fromTurn; bool first = true; int warm = 4;

        /// Where it is now, for the cameras and for everybody's eyes.
        public Vector3 At => cup.position + cup.up * 1.6f;
        public bool Out => was != None;

        public static StanleyCup Make(Transform world, Color one, Color two)
        {
            var s = new GameObject("StanleyCup").AddComponent<StanleyCup>(); s.transform.SetParent(world, false);
            s.cup = s.Silver(); s.table = s.Cloth(); s.Paper(one, two);
            IceMirror.Show(s.cup.gameObject); IceMirror.Show(s.table.gameObject);
            return s;
        }

        // --- its shape --------------------------------------------------------------------------------

        Transform Silver()
        {
            // up the outside from the foot to the lip, then down the inside of the bowl: height, radius, and what's there (1: names, 2: fluting)
            var p = new List<(float y, float r, int what)>();
            void At(float y, float r, int what = 0) => p.Add((y, r, what));
            At(0f, 0.66f); At(0f, 0.735f); At(0.035f, 0.745f); At(0.06f, 0.735f); At(0.075f, 0.708f);
            for (int k = 0; k < 5; k++)
            {
                float y = 0.085f + k * 0.283f;
                At(y, 0.694f); At(y + 0.008f, 0.708f); At(y + 0.022f, 0.712f); At(y + 0.034f, 0.704f, 1); At(y + 0.25f, 0.704f, 1); At(y + 0.262f, 0.712f); At(y + 0.275f, 0.706f);
            }
            At(1.502f, 0.694f); At(1.515f, 0.71f); At(1.535f, 0.7f); At(1.56f, 0.655f); At(1.585f, 0.6f);
            // the collars, each narrower than the last
            foreach (var (y, r) in new[] { (1.6f, 0.575f), (1.735f, 0.505f), (1.86f, 0.44f) }) { At(y, r + 0.02f); At(y + 0.014f, r + 0.022f); At(y + 0.026f, r, 1); At(y + 0.105f, r - 0.012f, 1); At(y + 0.118f, r - 0.03f); }
            At(1.99f, 0.405f); At(2.04f, 0.36f); At(2.09f, 0.29f); At(2.15f, 0.235f); At(2.2f, 0.215f); At(2.225f, 0.24f); At(2.245f, 0.24f); At(2.262f, 0.215f);
            // the bowl Lord Stanley bought
            At(2.285f, 0.235f, 2); At(2.33f, 0.31f, 2); At(2.39f, 0.375f, 2); At(2.47f, 0.42f, 2); At(2.55f, 0.442f, 2); At(2.575f, 0.452f); At(2.6f, 0.446f); At(2.75f, 0.455f); At(2.87f, 0.468f); At(2.915f, 0.483f); At(2.935f, 0.48f);
            At(2.925f, 0.462f); At(2.75f, 0.442f); At(2.5f, 0.405f); At(2.38f, 0.33f); At(2.32f, 0.2f); At(2.305f, 0f);
            const int N = 72; var v = new List<Vector3>(); var n = new List<Vector3>(); var uv = new List<Vector2>(); var c = new List<Color>(); var tri = new List<int>();
            for (int i = 0; i + 1 < p.Count; i++)
            {
                // (smooth along the bowl and the neck, sharp at the edge of a band)
                Vector2 Way(int k) { k = Mathf.Clamp(k, 0, p.Count - 2); var d = new Vector2(p[k + 1].r - p[k].r, p[k + 1].y - p[k].y).normalized; return new Vector2(d.y, -d.x); }
                Vector2 me = Way(i), before = Way(i - 1), after = Way(i + 1); bool flat = p[i].what == 1 && p[i + 1].what == 1; bool Smooth(int k, Vector2 with) => !flat && k >= 0 && k < p.Count - 1 && !(p[k].what == 1 && p[k + 1].what == 1) && Vector2.Angle(me, with) < 38f;
                var n0 = Smooth(i - 1, before) ? (me + before).normalized : me; var n1 = Smooth(i + 1, after) ? (me + after).normalized : me;
                int s = v.Count; var col = new Color(p[i].what == 1 && p[i + 1].what == 1 ? 1f : 0f, p[i].what == 2 && p[i + 1].what == 2 ? 1f : 0f, 0f, 1f);
                for (int k = 0; k <= N; k++)
                {
                    float a = k * Mathf.PI * 2f / N; var o = new Vector3(Mathf.Cos(a), 0f, Mathf.Sin(a));
                    v.Add(o * p[i].r + Vector3.up * p[i].y); v.Add(o * p[i + 1].r + Vector3.up * p[i + 1].y); n.Add(o * n0.x + Vector3.up * n0.y); n.Add(o * n1.x + Vector3.up * n1.y);
                    uv.Add(new Vector2(k / (float)N, p[i].y)); uv.Add(new Vector2(k / (float)N, p[i + 1].y)); c.Add(col); c.Add(col);
                    if (k > 0) { int b = s + k * 2; tri.AddRange(new[] { b - 2, b - 1, b, b - 1, b + 1, b }); }
                }
            }
            var m = new Mesh { name = "StanleyCup" }; m.SetVertices(v); m.SetNormals(n); m.SetUVs(0, uv); m.SetColors(c); m.SetTriangles(tri, 0); m.RecalculateBounds();
            return MeshKit.Obj("Cup", transform, m, Mats.Of("NHL/Silver"), true).transform;
        }

        /// Its table: black cloth down to the ice in folds, a silver line round the edge.
        Transform Cloth()
        {
            const int N = 96; var v = new List<Vector3>(); var n = new List<Vector3>(); var c = new List<Color>(); var tri = new List<int>(); var black = new Color(0.03f, 0.03f, 0.034f).linear; black.a = 0.25f; var line = new Color(0.62f, 0.63f, 0.66f).linear; line.a = 0.6f;
            (float y, Color c)[] rows = { (Top, black), (Top - 0.02f, black), (Top - 0.16f, black), (Top - 0.161f, line), (Top - 0.215f, line), (Top - 0.216f, black), (1.5f, black), (0.7f, black), (0.03f, black) };
            Vector3 P(int i, int k)
            {
                float a = k * Mathf.PI * 2f / N, down = Mathf.InverseLerp(Top - 0.1f, 0f, rows[i].y), fold = Mathf.Sin(a * 17f) * 0.10f * down + 0.18f * down;
                // (a rounded square)
                float cx = Mathf.Cos(a), cz = Mathf.Sin(a), r = 1f / Mathf.Pow(Mathf.Pow(Mathf.Abs(cx), 6f) + Mathf.Pow(Mathf.Abs(cz), 6f), 1f / 6f);
                return new Vector3(cx * (r * 1.25f + fold), rows[i].y, cz * (r * 1.05f + fold));
            }
            for (int i = 0; i < rows.Length; i++) for (int k = 0; k <= N; k++)
            {
                v.Add(P(i, k)); var side = P(i, k + 1) - P(i, k - 1); var up = i == 0 ? Vector3.zero : P(i - 1, k) - P(Mathf.Min(i + 1, rows.Length - 1), k); n.Add(i == 0 ? Vector3.up : Vector3.Cross(up, side).normalized); c.Add(rows[i].c);
                if (i > 0 && k > 0) { int q = v.Count - 1, b = q - N - 1; tri.AddRange(new[] { b - 1, b, q - 1, b, q, q - 1 }); }
            }
            int mid = v.Count; v.Add(Vector3.up * Top); n.Add(Vector3.up); c.Add(black); for (int k = 0; k < N; k++) tri.AddRange(new[] { mid, k + 1, k });
            var m = new Mesh(); m.SetVertices(v); m.SetNormals(n); m.SetColors(c); m.SetTriangles(tri, 0); m.RecalculateBounds();
            var t = MeshKit.Obj("CupTable", transform, m, Mats.Of("NHL/Parts"), true).transform; t.localPosition = Table; return t;
        }

        void Paper(Color one, Color two)
        {
            var rng = new System.Random(11); float U() => (float)rng.NextDouble(); var v = new List<Vector3>(); var q = new List<Vector4>(); var r = new List<Vector4>(); var tri = new List<int>();
            for (int i = 0; i < 2600; i++)
            {
                // (two drops of it: as the horn goes, and as the Cup goes up)
                bool second = i % 5 < 2; var at = new Vector3((U() * 2f - 1f) * 92f, 58f + U() * 14f, (U() * 2f - 1f) * 46f); var own = new Vector4(U(), U(), U(), U()); float go = second ? 55.5f + U() * 16f : 2f + U() * 15f, fall = 4.6f + U() * 3.4f; int b = v.Count;
                for (int k = 0; k < 4; k++) { v.Add(at); q.Add(new Vector4((k & 1) * 2 - 1, (k >> 1) * 2 - 1, go, fall)); r.Add(own); }
                tri.AddRange(new[] { b, b + 2, b + 1, b + 2, b + 3, b + 1 });
            }
            var m = new Mesh(); m.SetVertices(v); m.SetUVs(0, q); m.SetUVs(1, r); m.SetTriangles(tri, 0); m.bounds = new Bounds(Vector3.zero, new Vector3(400, 300, 300));
            paperMat = Mats.Own("NHL/Confetti"); paperMat.SetVector("_One", one.linear); paperMat.SetVector("_Two", two.linear); paperMat.SetFloat("_T", -1f);
            paper = MeshKit.Obj("Confetti", transform, m, paperMat, false).GetComponent<MeshRenderer>(); paper.gameObject.layer = 0;
        }

        // --- where it is ------------------------------------------------------------------------------

        /// Once a frame, after the men. `k`: where the app says it is; `since`: seconds since the horn (less than nothing: not won); `home`: the home side's won it.
        public void Step(int k, PlayerView[] men, float clock, float since, bool home)
        {
            // (everything's drawn for a moment as the match loads: a browser builds a shader the first time it's used)
            if (warm > 0) warm--;
            bool falls = home && since >= 0f && !GoalMoment.Calm; paper.enabled = falls || warm > 0; paperMat.SetFloat("_T", falls ? since : -1f);
            if (k != was) { fromAt = cup.position; fromTurn = cup.rotation; changed = clock; first = was < OnTable || k < Hands; if (was == OnTable && k >= Hands) lifted = clock; was = k; }
            if (clock < changed) changed = clock - 9f;
            bool show = k != None || warm > 0; if (cup.gameObject.activeSelf != show) cup.gameObject.SetActive(show);
            bool stood = k == OnTable || k >= Hands && since < 60f || warm > 0; if (table.gameObject.activeSelf != stood) table.gameObject.SetActive(stood);
            if (k == None) { cup.position = new Vector3(0, -20f, 0); return; }
            Vector3 at; Quaternion turn;
            if (k == OnTable) { at = Table + Vector3.up * Top; turn = Quaternion.Euler(0f, 20f, 0f); }
            else if (k == OnIce) { at = Picture; turn = Quaternion.Euler(0f, 20f, 0f); }
            else if (k - Hands < men.Length && men[k - Hands] is ModelSkater m && m.CupHold(out at, out turn))
            {
                // off the table it comes up once he's got hold of it; from another man's hands it goes across
                float t = clock - changed, w = first ? 1f : lifted == changed ? Mathf.SmoothStep(0f, 1f, Mathf.InverseLerp(0.75f, 1.75f, t)) : Mathf.SmoothStep(0f, 1f, Mathf.InverseLerp(0f, 0.7f, t));
                if (w < 1f) { at = Vector3.Lerp(fromAt, at, w) + Vector3.back * (0.35f * Mathf.Sin(w * Mathf.PI) * (lifted == changed ? 1f : 0f)); turn = Quaternion.Slerp(fromTurn, turn, w); }
            }
            else return;
            cup.position = at; cup.rotation = turn;
        }

        void OnDestroy() { if (paperMat) Destroy(paperMat); }
    }
}
