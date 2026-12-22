// The puck carrier's name tag, in the style of the app's broadcast graphics (src/ui/Broadcast.tsx): his number on the
// club's colour, which ends on a slant with a thin line in its second colour, then his last name on a dark plate. The
// lettering is a picture of each character at the size it's drawn (scripts/visual/tag-letters.mjs), so it stays sharp.
using UnityEngine;

namespace Nhl3D
{
    public static class NameTag
    {
        const int H = 64; const float Lean = 0.34f;
        [System.Serializable] class Sheet { public string chars = ""; public int row, @base; public float[] x, y, w; }
        static Sheet sheet; static Color32[] ink; static int inkW, inkH;

        static void Load()
        {
            if (sheet != null) return;
            sheet = JsonUtility.FromJson<Sheet>(Resources.Load<TextAsset>("Rink/tag").text);
            var t = new Texture2D(2, 2, TextureFormat.RGBA32, false); t.LoadImage(Resources.Load<TextAsset>("Rink/tagletters").bytes, false);
            ink = t.GetPixels32(); inkW = t.width; inkH = t.height; Object.Destroy(t);
        }

        /// The characters there's a picture of; an accent without one is dropped, not the letter.
        static string Known(string s)
        {
            var sb = new System.Text.StringBuilder();
            foreach (var ch in s.Normalize(System.Text.NormalizationForm.FormC))
            {
                if (ch == ' ' || sheet.chars.IndexOf(ch) >= 0) { sb.Append(ch); continue; }
                foreach (var d in ch.ToString().Normalize(System.Text.NormalizationForm.FormD)) if (sheet.chars.IndexOf(d) >= 0) sb.Append(d);
            }
            return sb.ToString();
        }

        static float Wide(string s) { float w = 0; foreach (var ch in s) w += ch == ' ' ? 10 : sheet.w[sheet.chars.IndexOf(ch)]; return w; }

        static void Write(Color[] px, int w, string s, float x, Color c)
        {
            foreach (var ch in s)
            {
                if (ch == ' ') { x += 10; continue; }
                int i = sheet.chars.IndexOf(ch), n = Mathf.CeilToInt(sheet.w[i]) + 6, at = Mathf.RoundToInt(x) - 3, sx = (int)sheet.x[i] - 3, sy = (int)sheet.y[i];
                for (int b = 0; b < sheet.row; b++) for (int a = 0; a < n; a++)
                {
                    int tx = at + a, ty = b + 1; if (tx < 0 || tx >= w || ty >= H || sx + a < 0 || sx + a >= inkW) continue;
                    float k = ink[(inkH - 1 - sy - b) * inkW + sx + a].a / 255f; if (k <= 0) continue;
                    int o = (H - 1 - ty) * w + tx; float al = px[o].a; var m = Color.Lerp(px[o], c, k); m.a = Mathf.Max(al, k); px[o] = m;
                }
                x += sheet.w[i];
            }
        }

        public static Texture2D Make(string number, string name, Color club, Color second)
        {
            Load();
            string last = name.Trim(); int sp = last.IndexOf(' ');
            if (sp > 0) last = last.Substring(sp + 1); // "Mitch Marner" -> Marner, "James van Riemsdyk" -> van Riemsdyk
            last = Known(last); number = Known(number);
            float slant = H * Lean, numW = number.Length > 0 ? Wide(number) + 26 + slant : 0, line = numW > 0 ? 5 : 0;
            int w = Mathf.CeilToInt(numW + line + 10 + Wide(last) + 16);
            var px = new Color[w * H]; var plate = new Color(0.035f, 0.038f, 0.045f, 0.92f);
            // the thin line: the second colour, or white where that's too dark or too close to the first (as Wipe.cs)
            var light = second.grayscale < 0.12f || Mathf.Abs(second.r - club.r) + Mathf.Abs(second.g - club.g) + Mathf.Abs(second.b - club.b) < 0.35f ? Color.white : second;
            for (int y = 0; y < H; y++)
            {
                float edge = numW - slant * (1f - (y + 0.5f) / H); // (rows run up from the bottom; the slant leans right at the top)
                for (int x = 0; x < w; x++)
                {
                    float a = Mathf.Clamp01(edge - x), b = Mathf.Clamp01(edge + line - x);
                    var c = Color.Lerp(plate, light, numW > 0 ? b : 0); c = Color.Lerp(c, club, numW > 0 ? a : 0); c.a = numW > 0 && b > 0 ? Mathf.Lerp(plate.a, 1f, b) : plate.a;
                    px[y * w + x] = c;
                }
            }
            if (numW > 0) Write(px, w, number, 13, Bright(club) > 0.19f ? new Color(0.063f, 0.094f, 0.125f) : Color.white);
            Write(px, w, last, numW + line + (numW > 0 ? 4 : 14), Color.white);
            var t = new Texture2D(w, H, TextureFormat.RGBA32, true) { wrapMode = TextureWrapMode.Clamp, filterMode = FilterMode.Trilinear, anisoLevel = 1 };
            t.SetPixels(px); t.Apply(true, true);
            return t;
        }

        /// How bright a colour is to the eye: dark ink reads better than white above about 0.19 (teamColors.ts clubAccent).
        static float Bright(Color c) { var l = c.linear; return 0.2126f * l.r + 0.7152f * l.g + 0.0722f * l.b; }
    }
}
