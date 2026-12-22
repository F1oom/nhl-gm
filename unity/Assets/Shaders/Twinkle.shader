// The strobes of a goal: hundreds of small lamps and cameras round the building, each popping in its own time and fading (none of them
// more than about once a second and a half), so the place sparkles and the picture as a whole never flashes.
Shader "NHL/Twinkle"
{
    Properties { _On ("How brightly", Float) = 0 _T ("Seconds", Float) = 0 _One ("One colour, in linear light", Vector) = (1,1,1,1) _Two ("The other", Vector) = (1,1,1,1) }
    SubShader
    {
        Tags { "Queue"="Transparent+11" "RenderType"="Transparent" "IgnoreProjector"="True" }
        ZWrite Off Cull Off Blend One One
        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "UnityCG.cginc"
            float _On, _T; float4 _One, _Two;
            struct a2v { float4 at : POSITION; float4 k : TEXCOORD0; }; // k: which corner, how big, a number of its own
            struct v2f { float4 pos : SV_POSITION; float2 q : TEXCOORD0; half3 c : TEXCOORD1; };
            v2f vert (a2v v)
            {
                v2f o; float me = v.k.w, every = 1.5 + 2.2 * frac(me * 7.31), t = _T / every + me * 17, age = frac(t) * every, turn = floor(t);
                half pop = saturate(age * 30) * exp(-age * 9) * step(0.3, frac(sin(turn * 12.9898 + me * 78.233) * 437.58)); // (now and then one misses its turn)
                float3 w = mul(unity_ObjectToWorld, float4(v.at.xyz, 1)).xyz, right = UNITY_MATRIX_V[0].xyz, up = UNITY_MATRIX_V[1].xyz;
                float far = distance(w, _WorldSpaceCameraPos), size = v.k.z * max(1, far / 90) * (pop > 0.01 ? 1 : 0);
                o.pos = mul(UNITY_MATRIX_VP, float4(w + (right * v.k.x + up * v.k.y) * size, 1)); o.q = v.k.xy;
                float which = frac(me * 3.77); o.c = (which < 0.4 ? _One.rgb : which < 0.6 ? _Two.rgb : float3(1, 1, 1.08)) * (pop * _On); return o;
            }
            half4 frag (v2f i) : SV_Target
            {
                float r = length(i.q); half a = saturate(1 - r); a = a * a * 0.35 + saturate(1 - r * 5) * 1.6;
                a += (saturate(1 - abs(i.q.x) * 22) * saturate(1 - abs(i.q.y) * 1.1) + saturate(1 - abs(i.q.y) * 22) * saturate(1 - abs(i.q.x) * 1.1)) * 0.5; // a small star, as a lens makes of it
                return half4(i.c * a, 1);
            }
            ENDCG
        }
    }
}
