// The building: stands, stairs, walls, steelwork. The colour is the mesh's own; an alpha near 1 means it shines by itself (a lit hall, a
// lamp). There's a lot of it on the screen, so it only takes the light (Rig.cginc) and mirrors nothing.
Shader "NHL/House"
{
    Properties { _Glow ("How brightly the lit parts shine", Float) = 1.6 _Spot ("A light of its own", Float) = 0 }
    SubShader
    {
        Tags { "RenderType"="Opaque" "Queue"="Geometry+20" }
        Pass
        {
            Tags { "LightMode"="ForwardBase" }
            Cull Off
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "Rig.cginc"
            float _Glow, _Spot;
            struct v2f { float4 pos : SV_POSITION; half4 c : TEXCOORD0; float3 w : TEXCOORD1; half3 n : TEXCOORD2; };
            v2f vert (appdata_full v)
            {
                v2f o; o.w = mul(unity_ObjectToWorld, v.vertex).xyz; o.pos = mul(UNITY_MATRIX_VP, float4(o.w, 1)); o.n = UnityObjectToWorldNormal(v.normal); o.c = v.color; return o;
            }
            half4 frag (v2f i, fixed face : VFACE) : SV_Target
            {
                half3 n = i.n / max(length(i.n), 1e-3) * (face > 0 ? 1 : -1); half glow = saturate((i.c.a - 0.5) * 2);
                if (_RigOpen > 0.5) i.c.rgb = RigSnow(i.w, n, i.c.rgb, glow > 0.02 ? 0 : i.c.a > 0.2 ? 0.45 : 1); // (steps people have walked on have less)
                half3 c = i.c.rgb * lerp(RigLight(i.w, n, _WorldSpaceLightPos0.xyz, 1) + _Spot * (0.45 + 0.55 * saturate(n.y * 0.5 + 0.5)), _Glow, glow);
                if (_RigOpen > 0.5) c = RigAir(i.w, c);
                return half4(min(max(c, 0), 8), 1);
            }
            ENDCG
        }
    }
}
