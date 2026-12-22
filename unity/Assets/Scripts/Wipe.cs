// The wipe into and out of a replay: a slanted sweep in a club's colours with its crest on it. The cut happens while it covers the picture.
using UnityEngine;

namespace Nhl3D
{
    public class Wipe : MonoBehaviour
    {
        public const float Lead = 0.42f; // seconds each side of the cut
        const float Slant = 0.34f; // how far the edge leans, as a share of the picture's height
        float at; Color club, second; Texture crest;

        /// `k` runs from -1 (about to come in) through 0 (covering everything) to 1 (gone).
        public void Show(float k, Color club, Color second, Texture crest) { at = k; this.club = club; this.second = second; this.crest = crest; enabled = true; }

        static void Bar(float x0, float x1, float h, Color c)
        {
            GUI.color = c.linear; GUI.DrawTexture(new Rect(x0, -2, x1 - x0, h + 4), Texture2D.whiteTexture, ScaleMode.StretchToFill, false); // (what's drawn here isn't converted to linear light, as a material's colour is)
        }

        void OnGUI()
        {
            if (Event.current.type != EventType.Repaint) return;
            GUI.depth = -10; // over the name tag
            float w = Screen.width, h = Screen.height, lean = h * Slant, u = h * 0.02f, half = (w + lean) / 2 + u * 7;
            // it comes in fast, slows as it covers the picture, and leaves fast
            float ease = Mathf.Sign(at) * at * at * 0.35f + at * 0.65f, mid = w / 2 + ease * (w / 2 + half), a = mid - half, b = mid + half;
            var was = GUI.color; var flat = GUI.matrix; Color dark = Color.Lerp(club, Color.black, 0.45f), light = second.grayscale < 0.12f || (Mathf.Abs(second.r - club.r) + Mathf.Abs(second.g - club.g) + Mathf.Abs(second.b - club.b)) < 0.35f ? Color.white : second; dark.a = light.a = 1;
            var skew = Matrix4x4.identity; skew.m01 = -Slant; skew.m03 = lean / 2; GUI.matrix = skew * flat; // (everything below leans)
            Bar(a, b, h, dark); Bar(a + u * 2, a + u * 3, h, light); Bar(b - u * 3, b - u * 2, h, light); Bar(a + u * 5, b - u * 5, h, club);
            Bar(mid - h * 0.44f, mid + h * 0.44f, h, dark); Bar(mid - h * 0.42f, mid + h * 0.42f, h, new Color(0.93f, 0.94f, 0.95f)); // the crest, on white: a blue one shows on a blue club's
            GUI.matrix = flat;
            if (crest)
            {
                float s = h * 0.46f * (1f + 0.06f * at), cx = mid; GUI.color = Color.white;
                float r = (float)crest.width / Mathf.Max(1, crest.height); GUI.DrawTexture(new Rect(cx - s * r / 2, h / 2 - s / 2, s * r, s), crest, ScaleMode.ScaleToFit, true);
            }
            GUI.color = was;
        }
    }
}
