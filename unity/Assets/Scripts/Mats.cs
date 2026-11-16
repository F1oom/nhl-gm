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

        public static Material Glass(Color tint)
        {
            var m = new Material(Shader.Find("NHL/Glass"));
            m.SetColor("_Color", tint);
            return m;
        }

        public static Material Unlit(Texture tex, Color tint)
        {
            var m = new Material(Shader.Find("NHL/Unlit"));
            if (tex) m.SetTexture("_MainTex", tex);
            m.SetColor("_Color", tint);
            return m;
        }

        public static Material Crowd()
        {
            var m = new Material(Shader.Find("NHL/Crowd")) { enableInstancing = true };
            return m;
        }
    }
}
