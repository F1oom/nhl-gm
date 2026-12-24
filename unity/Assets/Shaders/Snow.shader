// Snow off the skates, and smoke: every fleck's whole flight is worked out here from how it was thrown (Scripts/Snow.cs), so thousands cost
// nothing to move. A fleck tumbles, catching the lamps now and then, slows in the air, lands and lies there a while; a puff spreads and thins.
Shader "NHL/Snow"
{
    SubShader
    {
        Tags { "Queue"="Transparent-3" "RenderType"="Transparent" "IgnoreProjector"="True" }
        ZWrite Off Cull Off Blend SrcAlpha OneMinusSrcAlpha
        Pass
        {
            Tags { "LightMode"="ForwardBase" }
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "Rig.cginc"
            float _SnowNow;
            // a: which corner, how big, a number of its own. b: when it was thrown, how long it lasts, how much it spreads, what it is (0 a fleck, 1 a puff, 2 smoke, 3 smoke with fire in it).
            // c: how long till it lands, how solid it is, how fast the air slows it, how fast it falls
            struct a2v { float4 from : POSITION; float3 v : NORMAL; float4 a : TEXCOORD0; float4 b : TEXCOORD1; float4 c : TEXCOORD2; };
            struct v2f { float4 pos : SV_POSITION; float4 q : TEXCOORD0; half4 c : TEXCOORD1; float2 lie : TEXCOORD2; };
            v2f vert (a2v v)
            {
                v2f o; float age = _SnowNow - v.b.x, life = v.b.y, me = v.a.w, kind = v.b.w;
                if (age < 0 || age >= life) { o.pos = float4(2, 2, 2, 1); o.q = 0; o.c = 0; o.lie = 0; return o; }
                float t = min(age, v.c.x), k = v.c.z, s = (1 - exp(-k * t)) / k; bool down = age >= v.c.x, puff = kind > 0.5;
                float3 w = v.from.xyz + v.v * s; w.y += v.c.w * (s - t) / k; if (!puff) w.y = max(w.y, 0.055);
                float size = v.a.z * (puff ? 1 + v.b.z * (1 - exp(-age * 2.5)) : down ? 1.5 : 1);
                // never smaller than a pixel: fainter instead
                float4 mid = mul(UNITY_MATRIX_VP, float4(w, 1)); float px = size * UNITY_MATRIX_P._m11 * _ScreenParams.y * 0.5 / max(mid.w, 0.1), up_ = max(1, 0.75 / max(px, 1e-3)); size *= up_;
                float turn = me * 40 + (down && !puff ? v.c.x : age) * (puff ? (me - 0.5) * 1.2 : 9 * (me - 0.5)); float2 e = v.a.xy, q = float2(e.x * cos(turn) - e.y * sin(turn), e.x * sin(turn) + e.y * cos(turn));
                float3 right = UNITY_MATRIX_V[0].xyz, up = UNITY_MATRIX_V[1].xyz; if (down && !puff) { right = float3(1, 0, 0); up = float3(0, 0, 1); }
                w += (right * q.x + up * q.y) * size;
                o.pos = mul(UNITY_MATRIX_VP, float4(w, 1)); if (mid.w < 1.5) o.pos = float4(2, 2, 2, 1);
                half3 light = RigLight(w, half3(0, 0.9, 0), half3(0, 1, 0), 1); half a = v.c.y / pow(up_, 1.4);
                half3 c;
                if (!puff)
                {
                    half glint = down ? 0 : pow(abs(sin(age * (11 + 9 * me) + me * 60)), 14) * 2.2;
                    c = light * half3(0.97, 0.985, 1.0) * (1.05 + glint); a *= 1 - smoothstep(0.55, 1, age / life);
                }
                else
                {
                    float f = age / life; a *= saturate(age * 30) * (1 - f) * (1 - f); c = kind > 1.5 ? (light * 0.75 + 0.07) * (0.7 + 0.6 * frac(me * 9.7)) : light;
                    if (kind > 3.5) c = lerp(half3(5.5, 2.9, 0.9), half3(2.4, 0.32, 0.04), saturate(f * 1.5)); else if (kind > 2.5) c += half3(7, 2.6, 0.6) * exp(-age * 11);
                }
                o.c = half4(c, a); o.q = float4(e, me, kind); o.lie = float2(q.y, age / life); return o;
            }
            half4 frag (v2f i) : SV_Target
            {
                float r = length(i.q.xy), me = i.q.z; half a;
                if (i.q.w < 0.5) { float g = atan2(i.q.y, i.q.x); a = saturate((1 - r * (1.1 + 0.16 * sin(g * 2 + me * 30) + 0.12 * sin(g * 5 + me * 70))) * 2); } // a crumb, not a dot
                else
                {
                    float2 p = i.q.xy * 2.3 + me * 50; float n = sin(p.x * 1.7 + sin(p.y * 2.1)) * sin(p.y * 1.9 + sin(p.x * 1.3)) * 0.5 + sin(p.x * 4.1 + p.y * 2.7) * sin(p.y * 4.7 - p.x) * 0.25;
                    a = saturate((1 - r - 0.5 * (n + 0.35) - 0.25 * i.lie.y) * 1.25); a = a * a * (3 - 2 * a); // (it frays as it thins)
                    if (i.q.w > 1.5) i.c.rgb *= 0.8 + 0.45 * i.lie.x + 0.3 * n; // lit from above
                }
                return half4(i.c.rgb, i.c.a * a);
            }
            ENDCG
        }
    }
}
