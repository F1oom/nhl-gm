// Woven mesh: the goal nets and the safety netting. Threads up close, an even veil from far off (Lines.cginc), never a shimmer.
Shader "NHL/Mesh"
{
    Properties { _Color ("Thread", Color) = (1,1,1,1) _Cell ("Feet between threads", Float) = 0.12 _Duty ("Thread's share", Float) = 0.12 _Turn ("Diamonds", Float) = 0 }
    SubShader
    {
        Tags { "Queue"="Transparent-5" "RenderType"="Transparent" "IgnoreProjector"="True" }
        ZWrite Off Cull Off
        Blend SrcAlpha OneMinusSrcAlpha
        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "Rig.cginc"
            #include "Lines.cginc"
            half4 _Color; float _Cell, _Duty, _Turn;
            struct v2f { float4 pos : SV_POSITION; float2 uv : TEXCOORD0; float3 w : TEXCOORD1; };
            v2f vert (appdata_base v)
            {
                v2f o; o.pos = UnityObjectToClipPos(v.vertex); o.w = mul(unity_ObjectToWorld, v.vertex).xyz;
                float2 q = v.texcoord.xy; o.uv = (_Turn > 0.5 ? float2(q.x + q.y, q.x - q.y) * 0.7071 : q) / _Cell; return o;
            }
            half4 frag (v2f i) : SV_Target
            {
                half a = 1 - (1 - Threads(i.uv.x, _Duty)) * (1 - Threads(i.uv.y, _Duty));
                return half4(_Color.rgb * RigLight(i.w, half3(0, 0.7, 0), half3(0, 1, 0), 1), a * _Color.a);
            }
            ENDCG
        }
    }
}
