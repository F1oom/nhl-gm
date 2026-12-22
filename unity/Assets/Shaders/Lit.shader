// Opaque lit surface with a per-instance colour (GPU instancing), an optional texture and gloss.
// Used for the boards, seats, sticks, the scoreboard frame and the ice. The light is Rig.cginc's.
Shader "NHL/Lit"
{
    Properties
    {
        _Color ("Color", Color) = (1,1,1,1)
        _MainTex ("Texture", 2D) = "white" {}
        _Glossiness ("Smoothness", Range(0,1)) = 0.3
        _Metallic ("Metallic", Range(0,1)) = 0.0
        _Emission ("Emission", Color) = (0,0,0,0)
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" }
        LOD 200
        CGPROGRAM
        #pragma surface surf Rig keepalpha addshadow noforwardadd noambient novertexlights nolightmap nodynlightmap nodirlightmap noshadowmask nometa exclude_path:deferred exclude_path:prepass
        #pragma multi_compile_instancing
        #pragma target 3.0
        #include "Rig.cginc"
        sampler2D _MainTex;
        half _Glossiness;
        half _Metallic;
        fixed4 _Emission;
        struct Input { float2 uv_MainTex; float3 worldPos; };
        UNITY_INSTANCING_BUFFER_START(Props)
            UNITY_DEFINE_INSTANCED_PROP(fixed4, _Color)
        UNITY_INSTANCING_BUFFER_END(Props)
        void surf (Input IN, inout RigOut o)
        {
            fixed4 c = tex2D(_MainTex, IN.uv_MainTex) * UNITY_ACCESS_INSTANCED_PROP(Props, _Color);
            o.Albedo = c.rgb;
            o.Metallic = _Metallic;
            o.Smoothness = _Glossiness;
            o.Emission = _Emission.rgb;
            o.Alpha = 1;
            o.World = IN.worldPos;
        }
        ENDCG
    }
    FallBack "Diffuse"
}
