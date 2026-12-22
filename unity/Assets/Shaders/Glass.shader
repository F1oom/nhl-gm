// A clear visor: nearly nothing, brighter at grazing angles. (The rink's glass is Pane.shader.)
Shader "NHL/Glass"
{
    Properties
    {
        _Color ("Tint", Color) = (0.85,0.92,1,0.08)
        _Rim ("Rim", Range(0,1)) = 0.35
        [HideInInspector] _Fade ("A faded man's visor", Float) = 1
        _Edge ("A visor: its lower edge, and the lights in it", Range(0,1)) = 0
    }
    SubShader
    {
        Tags { "Queue"="Transparent" "RenderType"="Transparent" "IgnoreProjector"="True" }
        ZWrite Off
        Blend SrcAlpha OneMinusSrcAlpha
        Cull Off
        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "UnityCG.cginc"
            fixed4 _Color;
            half _Rim, _Edge; float _Fade;
            struct v2f { float4 pos : SV_POSITION; float3 n : TEXCOORD0; float3 v : TEXCOORD1; float2 uv : TEXCOORD2; };
            v2f vert (appdata_base v)
            {
                v2f o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.n = UnityObjectToWorldNormal(v.normal);
                o.v = normalize(WorldSpaceViewDir(v.vertex));
                o.uv = v.texcoord.xy;
                return o;
            }
            fixed4 frag (v2f i) : SV_Target
            {
                half f = 1 - abs(dot(normalize(i.n), normalize(i.v)));
                fixed4 c = _Color;
                c.a = saturate(_Color.a + f * f * _Rim);
                c.rgb += f * 0.25;
                if (_Edge > 0.0)
                {
                    float3 n = normalize(i.n), v = normalize(i.v), r = reflect(-v, n);
                    c.a = saturate(_Color.a + f * f * f * f * _Rim);
                    // two rows of the arena's lights, high up on either side, and the cut edge all round
                    float up = saturate(r.y), rows = smoothstep(0.55, 0.62, up) * (1.0 - smoothstep(0.70, 0.76, up)) * smoothstep(0.1, 0.35, abs(r.x));
                    float edge = max(1.0 - smoothstep(0.02, 0.05, i.uv.y), 1.0 - smoothstep(0.008, 0.02, min(i.uv.x, 1.0 - i.uv.x)));
                    c.a = max(c.a, max(rows * 0.30, edge * 0.42)) * _Edge;
                    c.rgb = lerp(c.rgb, float3(1.0, 1.0, 1.0), max(rows, edge * 0.6));
                }
                c.a *= _Fade * _Fade; return c;
            }
            ENDCG
        }
    }
}
