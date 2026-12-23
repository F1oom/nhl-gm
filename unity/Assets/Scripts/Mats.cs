// Materials made in code from the project's own shaders (the build always includes them).
using System.Collections.Generic;
using UnityEngine;

namespace Nhl3D
{
    public static class Mats
    {
        static readonly Dictionary<string, Material> cache = new Dictionary<string, Material>();

        public static Color Hex(string hex, Color fallback)
        {
            return !string.IsNullOrEmpty(hex) && ColorUtility.TryParseHtmlString(hex, out var c) ? c : fallback;
        }

        public static Material Lit(Color c, float gloss = 0.3f, float metal = 0f, Texture tex = null)
        {
            string key = $"lit{c}{gloss}{metal}{(tex ? tex.GetHashCode() : 0)}";
            if (cache.TryGetValue(key, out var m) && m) return m;
            m = new Material(Shader.Find("NHL/Lit")) { enableInstancing = true };
            m.SetColor("_Color", c);
            m.SetFloat("_Glossiness", gloss);
            m.SetFloat("_Metallic", metal);
            if (tex) m.SetTexture("_MainTex", tex);
            cache[key] = m;
            return m;
        }

        public static Material Glow(Color c, Color emission)
        {
            var m = new Material(Shader.Find("NHL/Lit"));
            m.SetColor("_Color", c);
            m.SetColor("_Emission", emission);
            return m;
        }

        /// The one plain material of a shader that needs no settings.
        public static Material Of(string shader)
        {
            if (!cache.TryGetValue(shader, out var m) || !m) cache[shader] = m = new Material(Shader.Find(shader));
            return m;
        }

        /// A downloaded picture made fit to be seen small: with mipmaps, so it doesn't sparkle from far off. (The original goes.)
        public static Texture2D Mipped(Texture2D got)
        {
            var t = new Texture2D(got.width, got.height, TextureFormat.RGBA32, true) { wrapMode = TextureWrapMode.Clamp, anisoLevel = 8 };
            t.SetPixels32(got.GetPixels32()); t.Apply(true, true); Object.Destroy(got);
            return t;
        }

        /// A picture with several parts to it, whose smaller copies stop before the parts run together.
        public static Texture2D Sheet(Texture2D got)
        {
            var t = new Texture2D(got.width, got.height, TextureFormat.RGBA32, 5, false) { wrapMode = TextureWrapMode.Clamp, filterMode = FilterMode.Trilinear, anisoLevel = 8 };
            t.SetPixels32(got.GetPixels32()); t.Apply(true, true); Object.Destroy(got);
            return t;
        }

        /// A new material of a shader, to be set up by whoever asks.
        public static Material Own(string shader) => new Material(Shader.Find(shader));

        public static Material Glass(Color tint)
        {
            var m = new Material(Shader.Find("NHL/Glass"));
            m.SetColor("_Color", tint);
            return m;
        }

        /// A player's clear visor: you see his face through it, and it shows as its edge and the lights in it.
        public static Material Visor(bool worn)
        {
            string key = "visor" + worn;
            if (cache.TryGetValue(key, out var m) && m) return m;
            m = Glass(new Color(0.8f, 0.88f, 0.95f, worn ? 0.05f : 0f)); m.SetFloat("_Rim", worn ? 0.3f : 0f); m.SetFloat("_Edge", worn ? 1f : 0f);
            return cache[key] = m;
        }

        public static Material Unlit(Texture tex, Color tint)
        {
            var m = new Material(Shader.Find("NHL/Unlit"));
            if (tex) m.SetTexture("_MainTex", tex);
            m.SetColor("_Color", tint);
            return m;
        }

        public static Material Crowd(string shader)
        {
            var m = new Material(Shader.Find(shader)) { enableInstancing = true };
            return m;
        }
    }
}
