// The sky over a stadium, and what stands on the horizon: a gradient, the sun, drifting cloud, stars, and one or two ranges of mountains or
// hills with their own light and snow. Drawn last of the solid things, as far away as can be.
Shader "NHL/Sky"
{
    Properties
    {
        _Top ("Overhead", Color) = (0.1,0.25,0.6,1) _Low ("At the horizon", Color) = (0.6,0.7,0.8,1) _Cloud ("Cloud, lit", Color) = (0.9,0.9,0.9,1) _Under ("Cloud, underneath", Color) = (0.5,0.5,0.55,1)
        _Sun ("The sun's colour (0: none)", Color) = (0,0,0,1) _SunWay ("Where it is", Vector) = (0,1,0,0)
        _Much ("How much cloud", Float) = 0.4 _Stars ("Stars", Float) = 0
        _Range ("Mountains: height, which way (radians), how wide, how much snow", Vector) = (0,0,1,0.6) _Rock ("Their colour", Color) = (0.2,0.22,0.28,1) _RockLit ("In the light", Color) = (0.4,0.4,0.42,1) _Drift ("The snow's", Color) = (0.8,0.85,0.9,1)
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" "Queue"="Geometry+60" }
        Pass
        {
            Cull Off ZWrite Off ZTest LEqual
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "Rig.cginc"
            half4 _Top, _Low, _Cloud, _Under, _Sun, _Rock, _RockLit, _Drift; float4 _SunWay, _Range; float _Much, _Stars;
            struct v2f { float4 pos : SV_POSITION; float3 d : TEXCOORD0; };
            v2f vert (appdata_base v)
            {
                v2f o; o.d = v.vertex.xyz; o.pos = mul(UNITY_MATRIX_VP, float4(_WorldSpaceCameraPos + v.vertex.xyz * 40, 1));
                #if UNITY_REVERSED_Z
                o.pos.z = 1e-7 * o.pos.w;
                #else
                o.pos.z = 0.9999999 * o.pos.w;
                #endif
                return o;
            }
            float Fbm(float2 p) { float s = 0, k = 0.5; [unroll] for (int j = 0; j < 5; j++) { s += k * RigGrain(p); p = float2(p.x * 1.62 - p.y * 1.18, p.x * 1.18 + p.y * 1.62) + 3.7; k *= 0.5; } return s; }
            /// How high the range stands that way.
            float Ridge(float2 way, float seed, float rough)
            {
                float2 p = way * rough + seed; float s = 0, k = 0.55; [unroll] for (int j = 0; j < 5; j++) { float n = 1 - abs(2 * RigGrain(p) - 1); s += k * n * n; p = p * 2.13 + 1.7; k *= 0.48; } return s;
            }
            half4 frag (v2f i) : SV_Target
            {
                float3 d = normalize(i.d); float up = max(d.y, 0);
                half3 c = lerp(_Low.rgb, _Top.rgb, pow(saturate(up * 1.25), 0.55));
                float sun = saturate(dot(d, _SunWay.xyz)); c += _Sun.rgb * (0.25 * pow(sun, 8) + 0.5 * pow(sun, 90));
                [branch] if (_Stars > 0.01) { float3 q = d * 210; float3 cell = floor(q); float h = frac(sin(dot(cell, float3(12.99, 78.23, 37.7))) * 43758.5); float r = length(frac(q) - 0.5); c += _Stars * step(0.9965, h) * saturate(1 - r * 3.5) * (0.4 + 1.6 * frac(h * 971)) * smoothstep(0.08, 0.4, d.y); }
                [branch] if (_Much > 0.01)
                {
                    float2 uv = d.xz / (up + 0.13) * 1.15 + _Time.y * float2(0.0035, 0.0016); float n = Fbm(uv), m = Fbm(uv + _SunWay.xz * 0.16 + 0.02);
                    half there = smoothstep(1.02 - _Much, 1.32 - _Much, n + 0.32), thick = saturate((m - n) * 2.2 + 0.55);
                    c = lerp(c, lerp(_Under.rgb, _Cloud.rgb + _Sun.rgb * 0.12 * pow(sun, 6), thick), there * smoothstep(-0.02, 0.09, d.y));
                }
                c += _Sun.rgb * 30 * smoothstep(0.99975, 0.99992, sun) * (1 - saturate(_Much * 1.3 - 0.5));
                [branch] if (_Range.x > 0)
                {
                    float2 way = normalize(d.xz + 1e-5); float at = atan2(way.x, way.y), off = abs(fmod(at - _Range.y + 9.42478, 6.2831853) - 3.14159265), mask = smoothstep(_Range.z * 1.15, _Range.z * 0.35, off), el = d.y / max(length(d.xz), 0.01);
                    [unroll] for (int k = 0; k < 2; k++)
                    {
                        float seed = k * 9.1 + 2.3, rough = k == 0 ? 3.1 : 4.6, tall = _Range.x * (k == 0 ? 1 : 0.55) * (0.18 + 0.82 * mask), h = Ridge(way, seed, rough) * tall + 0.004;
                        if (el < h)
                        {
                            // its slopes: a height for every spot below the ridge line, lit from the sun's side
                            float2 s = float2(at * 9, el * 34 / max(_Range.x * 7, 0.6)); float e = 0.035, a = Fbm(s * 1.7 + seed), b = Fbm(s * 1.7 + seed + float2(e, 0)), lit = saturate(0.45 + (a - b) * (_SunWay.x > 0 ? 9 : -9));
                            half3 rock = lerp(_Rock.rgb, _RockLit.rgb, lit); float line_ = 1 - _Range.w + 0.4 * (a - 0.5);
                            rock = lerp(rock, _Drift.rgb * (0.5 + 0.5 * lit), smoothstep(line_ - 0.12, line_ + 0.12, el / max(tall * 0.85, 0.001)) * smoothstep(0.25, 0.5, a + 0.12));
                            float air = (k == 0 ? 0.42 : 0.25) + 0.35 * exp(-el * 26); c = lerp(rock, _Low.rgb, saturate(air + (_RigAir.w > 0.0009 ? 0.45 : 0)));
                        }
                    }
                }
                if (d.y < 0) c = lerp(c, _Low.rgb * 0.7, saturate(-d.y * 20));
                return half4(min(max(c, 0), 40), 1);
            }
            ENDCG
        }
    }
}
