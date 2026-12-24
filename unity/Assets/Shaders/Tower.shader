// The city past the stands: plain blocks whose windows are drawn here (floors 12 ft high), lit by the sky by day and from inside by night.
// The mesh's colour is the wall's; its uv is feet along the wall and up it; the third number is the building's own, the fourth 1 for a roof.
Shader "NHL/Tower"
{
    Properties { _Night ("Night", Float) = 0 }
    SubShader
    {
        Tags { "RenderType"="Opaque" "Queue"="Geometry+22" }
        Pass
        {
            Tags { "LightMode"="ForwardBase" }
            Cull Off
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "Rig.cginc"
            #include "Lines.cginc"
            float _Night;
            struct a2v { float4 vertex : POSITION; float3 normal : NORMAL; half4 color : COLOR; float4 uv : TEXCOORD0; };
            struct v2f { float4 pos : SV_POSITION; float4 uv : TEXCOORD0; half3 c : TEXCOORD1; half3 n : TEXCOORD2; float3 w : TEXCOORD3; };
            v2f vert (a2v v) { v2f o; o.w = mul(unity_ObjectToWorld, v.vertex).xyz; o.pos = mul(UNITY_MATRIX_VP, float4(o.w, 1)); o.uv = v.uv; o.c = v.color.rgb; o.n = UnityObjectToWorldNormal(v.normal); return o; }
            half4 frag (v2f i) : SV_Target
            {
                half3 n = normalize(i.n), light = _RigSky.rgb * (0.45 + 0.35 * n.y) + _RigKey.rgb * saturate(dot(n, _WorldSpaceLightPos0.xyz)) * (1 - _Night) + 0.02, c = i.c;
                if (i.uv.w > 0.5) return half4(RigAir(i.w, RigSnow(i.w, half3(0, 1, 0), c, 1) * light), 1);
                float kind = frac(i.uv.z * 7.3), wide = kind < 0.4 ? 6 : kind < 0.7 ? 11 : 4.5; float2 g = float2(i.uv.x / wide, i.uv.y / 12), cell = floor(g), f = frac(g); float small = max(Step1(g.x), Step1(g.y));
                half2 e = smoothstep(0, max(fwidth(g) * 1.2, 0.02), 0.5 - float2(kind < 0.4 ? 0.12 : kind < 0.7 ? 0.05 : 0.16, 0.2) - abs(f - 0.5)); half pane = lerp(e.x * e.y, 0.42, saturate(small * 1.6 - 0.6));
                float h = frac(sin(dot(cell + i.uv.z * 91, float2(12.9898, 78.233))) * 43758.5453); half on = lerp(step(h, 0.42), 0.42, saturate(small * 1.6 - 0.6));
                half3 warm = lerp(half3(1.0, 0.74, 0.42), half3(0.72, 0.85, 1.0), step(0.72, frac(h * 17))) * (0.35 + 0.65 * frac(h * 31));
                half3 glass = lerp(_RigAir.rgb * 0.22 + light * 0.03, warm * 0.85 * on + 0.01, _Night);
                c = lerp(c * light, glass, pane); return half4(min(max(RigAir(i.w, c), 0), 4), 1);
            }
            ENDCG
        }
    }
}
