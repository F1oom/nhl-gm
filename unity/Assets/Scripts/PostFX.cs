// Runs the broadcast look (Shaders/PostFX.shader) on the camera's HDR image: bloom, filmic
// tone mapping, a little grading and a vignette. Outdoors the grade warms or cools with
// the weather.
using UnityEngine;

namespace Nhl3D
{
    [RequireComponent(typeof(Camera))]
    public class PostFX : MonoBehaviour
    {
        public float threshold = 1.2f, knee = 0.5f, bloom = 0.5f, exposure = 0.88f, contrast = 1.06f, saturation = 1.08f, vignette = 0.55f;
        public Color tint = new Color(1f, 0.99f, 0.97f);
        Material mat;
        const int Levels = 5;
        readonly RenderTexture[] chain = new RenderTexture[Levels];

        void OnEnable()
        {
            var sh = Shader.Find("Hidden/NHL/PostFX");
            if (sh == null || !sh.isSupported) { enabled = false; return; }
            mat = new Material(sh) { hideFlags = HideFlags.HideAndDontSave };
        }

        void OnRenderImage(RenderTexture src, RenderTexture dst)
        {
            if (mat == null) { Graphics.Blit(src, dst); return; }
            mat.SetFloat("_Threshold", threshold); mat.SetFloat("_Knee", knee);
            mat.SetFloat("_BloomIntensity", bloom); mat.SetFloat("_Exposure", exposure);
            mat.SetFloat("_Contrast", contrast); mat.SetFloat("_Saturation", saturation);
            mat.SetFloat("_Vignette", vignette); mat.SetColor("_Tint", tint);
            int w = src.width / 2, h = src.height / 2;
            var fmt = src.format;
            int n = 0;
            for (; n < Levels && w >= 8 && h >= 8; n++, w /= 2, h /= 2)
            {
                chain[n] = RenderTexture.GetTemporary(w, h, 0, fmt);
                chain[n].filterMode = FilterMode.Bilinear;
                Graphics.Blit(n == 0 ? src : chain[n - 1], chain[n], mat, n == 0 ? 0 : 1);
            }
            for (int i = n - 1; i > 0; i--) Graphics.Blit(chain[i], chain[i - 1], mat, 2);
            mat.SetTexture("_Bloom", n > 0 ? chain[0] : Texture2D.blackTexture);
            Graphics.Blit(src, dst, mat, 3);
            for (int i = 0; i < n; i++) { RenderTexture.ReleaseTemporary(chain[i]); chain[i] = null; }
        }
    }
}
