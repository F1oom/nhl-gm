// A man right up against a low camera's lens: he fades out of the picture instead of filling it (Kit.shader's NHL_FADE dissolves him).
using System.Collections.Generic;
using UnityEngine;

namespace Nhl3D
{
    public class Fade
    {
        class Who { public Renderer[] all; public float a = 1f; public int kit; }
        readonly Dictionary<PlayerView, Who> men = new Dictionary<PlayerView, Who>(); readonly MaterialPropertyBlock block = new MaterialPropertyBlock(); static readonly int Id = Shader.PropertyToID("_Fade");
        int going, warm = 4; // how many are part faded now; frames left of drawing everybody the faded way as the match loads

        /// Once a frame. The browser builds a shader the first time it's used, which holds everything up for a fifth of a second: the
        /// dissolving one is used (on nobody faded) as soon as there are men to draw, while the match is still loading.
        public void Warm(bool men) { if (warm <= 0 || !men) return; warm--; if (warm > 0) Shader.EnableKeyword("NHL_FADE"); else if (going == 0) Shader.DisableKeyword("NHL_FADE"); }

        public void Clear() { men.Clear(); going = 0; Shader.DisableKeyword("NHL_FADE"); }
        public bool Gone(PlayerView v) => men.TryGetValue(v, out var w) && w.a < 0.5f;

        /// Eases a man toward `to` (1: all there, 0: gone). At once on a cut.
        public void To(PlayerView v, float to, float dt, bool cut)
        {
            if (!men.TryGetValue(v, out var w)) { if (to >= 1f) return; men[v] = w = new Who { all = v.GetComponentsInChildren<Renderer>(true) }; }
            float a = cut ? to : Mathf.MoveTowards(w.a, to, dt * 6f); if (Mathf.Approximately(a, w.a)) return;
            if (w.a >= 1f) w.all = v.GetComponentsInChildren<Renderer>(true); // (he may have dropped his gloves since)
            bool was = w.a < 1f, now = a < 1f; w.a = a; if (was != now) { going += now ? 1 : -1; if (going > 0) Shader.EnableKeyword("NHL_FADE"); else Shader.DisableKeyword("NHL_FADE"); }
            foreach (var r in w.all)
            {
                if (!r) continue;
                // (his kit dissolves; his stick and the rest go halfway through)
                if (r is SkinnedMeshRenderer) { if (now) { r.GetPropertyBlock(block); block.SetFloat(Id, a); r.SetPropertyBlock(block); } else r.SetPropertyBlock(null); }
                else r.forceRenderingOff = a < 0.5f;
            }
        }
    }
}
