// The Stanley Cup (Scripts/StanleyCup.cs): polished silver, its barrel in bands with the winners' names cut into them, and the lower part of
// the bowl fluted. uv.x runs round it (0 to 1), uv.y is the height in feet, and the colour says what each part is: red for a band with
// names, green for fluting.
Shader "NHL/Silver"
{
    SubShader
    {
        Tags { "RenderType"="Opaque" }
        Cull Off
        CGPROGRAM
        #pragma surface surf Rig vertex:vert keepalpha addshadow noforwardadd noambient novertexlights nolightmap nodynlightmap nodirlightmap noshadowmask nometa exclude_path:deferred exclude_path:prepass
        #pragma target 3.0
        #include "Rig.cginc"
        struct Input { float3 worldPos; float2 at; fixed4 color : COLOR; };
        void vert(inout appdata_full v, out Input o) { UNITY_INITIALIZE_OUTPUT(Input, o); o.at = v.texcoord.xy; }
        float Hash(float2 p) { p = frac(p * float2(123.34, 456.21)); p += dot(p, p + 45.32); return frac(p.x * p.y); }
        void surf(Input IN, inout RigOut o)
        {
            // the names: columns of them round each band, a few words to a line, each letter only a nick in the silver
            float across = IN.at.x * 13, col = floor(across), row = floor(IN.at.y / 0.021), inRow = frac(IN.at.y / 0.021), u = frac(across);
            float letter = floor(u * 34), len = 0.45 + 0.45 * Hash(float2(col, row));
            float cut = step(0.06, u) * step(u, 0.06 + len * 0.86) * step(0.2, Hash(float2(letter + col * 40, row))) * step(0.22, inRow) * step(inRow, 0.74);
            cut *= 0.35 + 0.65 * step(0.28, abs(frac(u * 34) - 0.5) * 2);
            float detail = saturate(1.4 - fwidth(IN.at.x * 442) * 0.9); // (from far off only a softness is left of them)
            float names = IN.color.r * lerp(0.28, cut, detail);
            float edge = IN.color.r * smoothstep(0.03, 0.0, abs(u - 0.5) - 0.485); // the line between one champion and the next
            float flute = IN.color.g * (0.5 + 0.5 * sin(IN.at.x * 6.2831853 * 34));
            o.Albedo = float3(0.93, 0.93, 0.95) * (1 - 0.3 * names) * (1 - 0.25 * edge * detail) * (1 - 0.3 * flute);
            o.Metallic = 0.86; o.Smoothness = 0.88 - 0.2 * names; o.Alpha = 1; o.World = IN.worldPos;
        }
        ENDCG
    }
}
