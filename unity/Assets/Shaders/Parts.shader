// Things built up from boxes and pipes into one mesh (the benches, the net frames): the colour and gloss are the mesh's own.
Shader "NHL/Parts"
{
    SubShader
    {
        Tags { "RenderType"="Opaque" }
        CGPROGRAM
        #pragma surface surf Rig keepalpha noforwardadd noambient novertexlights nolightmap nodynlightmap nodirlightmap noshadowmask nometa exclude_path:deferred exclude_path:prepass
        #pragma target 3.0
        #include "Rig.cginc"
        struct Input { float3 worldPos; fixed4 color : COLOR; };
        void surf (Input IN, inout RigOut o) { o.Albedo = IN.color.rgb; o.Metallic = 0; o.Smoothness = IN.color.a; o.Alpha = 1; o.World = IN.worldPos; }
        ENDCG
    }
}
