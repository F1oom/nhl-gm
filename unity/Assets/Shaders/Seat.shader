// Rows of seats. The mesh is one bent strip a row (Scripts/Bowl.cs, SeatMesh); each seat's own back, with its round top corners, its pan
// and the gap to the next one are cut out of it here, and blend into an even row far off.
Shader "NHL/Seat"
{
    Properties { _Color ("Seat", Color) = (0.2,0.25,0.4,1) }
    SubShader
    {
        Tags { "RenderType"="Opaque" "Queue"="AlphaTest-20" }
        Pass
        {
            Tags { "LightMode"="ForwardBase" }
            Cull Off AlphaToMask On
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "Rig.cginc"
            #include "Lines.cginc"
            half4 _Color;
            struct a2v { float4 vertex : POSITION; float3 normal : NORMAL; float4 uv : TEXCOORD0; };
            struct v2f { float4 pos : SV_POSITION; float4 uv : TEXCOORD0; half3 light : TEXCOORD1; float3 w : TEXCOORD2; };
            v2f vert (a2v v)
            {
                v2f o; float3 w = mul(unity_ObjectToWorld, v.vertex).xyz; o.pos = mul(UNITY_MATRIX_VP, float4(w, 1)); o.uv = v.uv; o.w = w;
                o.light = RigLight(w, UnityObjectToWorldNormal(v.normal), _WorldSpaceLightPos0.xyz, 1); return o;
            }
            half4 frag (v2f i) : SV_Target
            {
                float part = floor(i.uv.z + 0.5), one = frac(i.uv.x), seat = floor(i.uv.x), far = saturate(Step1(i.uv.x) * 2.5); bool back = part > 1.5;
                // each seat's outline: feet across from its middle, and up its back
                float2 p = float2(abs(one - 0.5) * 1.92, i.uv.y * 1.5); float half_ = back ? 0.86 : 0.84;
                float2 q = float2(p.x - (half_ - 0.3), back && part < 2.5 ? p.y - 1.2 : part > 3.5 ? 0.3 - p.y : -1); float sd = length(max(q, 0)) + min(max(q.x, q.y), 0) - 0.3;
                half there = lerp(Fill(sd), 0.88, far);
                half tone = 0.93 + 0.14 * frac(sin(seat * 12.99 + i.uv.w * 78.2) * 437.5);
                // the plastic's shape: a rim round the back and a hollow in the pan, both darker low down
                half shape = part < 0.5 ? 0.55 : part < 1.5 ? lerp(0.75, 0.5, i.uv.y) : part < 2.5 ? lerp(0.62, 1.08, i.uv.y) * (1 - 0.22 * smoothstep(0.24, 0.02, abs(sd + 0.13)) * (1 - far)) : part < 3.5 ? 1.2 : lerp(0.95, 0.5, i.uv.y);
                clip(there - 0.06);
                half3 c = _Color.rgb * (shape * lerp(tone, 1, far));
                if (_RigOpen > 0.5) { half lies = part < 0.5 || part > 2.5 && part < 3.5 ? 1 : part > 0.5 && part < 1.5 ? 1 : 0; c = RigAir(i.w, i.light * RigSnow(i.w, half3(0, lies, 0), c, 0.8)); return half4(c, there); }
                return half4(c * i.light, there);
            }
            ENDCG
        }
    }
}
