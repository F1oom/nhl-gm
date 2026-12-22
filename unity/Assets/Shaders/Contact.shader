// The dark patch where a man meets the ice: one soft round smudge under each skate and a wider, fainter one under him,
// all of them drawn in one go (Scripts/Contact.cs).
Shader "NHL/Contact"
{
    SubShader
    {
        Tags { "Queue"="Transparent-20" "RenderType"="Transparent" "IgnoreProjector"="True" }
        ZWrite Off
        Blend Zero OneMinusSrcAlpha
        Offset -1, -1
        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #pragma instancing_options assumeuniformscaling nolightprobe nolightmap nolodfade
            #include "UnityCG.cginc"
            UNITY_INSTANCING_BUFFER_START(Props)
                UNITY_DEFINE_INSTANCED_PROP(float, _Dark)
            UNITY_INSTANCING_BUFFER_END(Props)
            struct v2f { float4 pos : SV_POSITION; float3 uv : TEXCOORD0; };
            v2f vert (appdata_base v)
            {
                v2f o;
                UNITY_SETUP_INSTANCE_ID(v);
                o.pos = UnityObjectToClipPos(v.vertex);
                o.uv = float3(v.texcoord.xy * 2 - 1, UNITY_ACCESS_INSTANCED_PROP(Props, _Dark));
                return o;
            }
            half4 frag (v2f i) : SV_Target
            {
                half r = saturate(1 - dot(i.uv.xy, i.uv.xy));
                return half4(0, 0, 0, r * r * i.uv.z);
            }
            ENDCG
        }
    }
}
