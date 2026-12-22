// The goal light's red dome. Its ribbed plastic glows all over when it's on, and most where the mirror turning inside is throwing the lamp
// (_Way: which way that is, and w how strongly it shows; _On: how brightly it's lit).
Shader "NHL/Beacon"
{
    Properties { _On ("Lit", Float) = 0 _Way ("Which way the mirror faces", Vector) = (1,0,0,1) }
    SubShader
    {
        Tags { "RenderType"="Opaque" }
        Pass
        {
            Tags { "LightMode"="ForwardBase" }
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "Rig.cginc"
            float _On; float4 _Way;
            struct v2f { float4 pos : SV_POSITION; float3 n : TEXCOORD0; float3 w : TEXCOORD1; float3 p : TEXCOORD2; };
            v2f vert (appdata_base v) { v2f o; o.pos = UnityObjectToClipPos(v.vertex); o.n = UnityObjectToWorldNormal(v.normal); o.w = mul(unity_ObjectToWorld, v.vertex).xyz; o.p = v.vertex.xyz; return o; }
            half4 frag (v2f i) : SV_Target
            {
                float3 n = normalize(i.n), v = normalize(_WorldSpaceCameraPos - i.w); half nv = saturate(dot(n, v));
                half rib = 0.86 + 0.14 * cos(atan2(i.p.z, i.p.x) * 28);
                half3 c = half3(0.42, 0.012, 0.012) * rib * RigLight(i.w, n, _WorldSpaceLightPos0.xyz, 1) + RigMirror(i.w, n, v, 0.85) * RigSheen(half3(0.04, 0.04, 0.04), 0.85, nv);
                // the lamp inside: hottest where the mirror throws it, and straight through the middle as you look at it
                half at = saturate(dot(n, _Way.xyz)); at *= at; at *= at;
                half core = nv * nv * saturate(1 - abs(i.p.y - 0.45) * 1.6);
                c += _On * rib * (half3(1.5, 0.05, 0.03) * (0.5 + 0.9 * core) + half3(9, 0.9, 0.45) * at * at * _Way.w);
                return half4(c, 1);
            }
            ENDCG
        }
    }
}
