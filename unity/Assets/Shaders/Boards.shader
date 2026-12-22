// The boards: each section's own colour (the mesh's) with the sponsors' picture over it, the seams between the panels, the
// lines carried up from the ice, and the black marks pucks leave. The light is Rig.cginc's.
Shader "NHL/Boards"
{
    Properties { _MainTex ("Sponsors", 2D) = "black" {} _Scratch ("Scratches", 2D) = "black" {} }
    SubShader
    {
        Tags { "RenderType"="Opaque" }
        CGPROGRAM
        #pragma surface surf Rig vertex:vert keepalpha noforwardadd noambient novertexlights nolightmap nodynlightmap nodirlightmap noshadowmask nometa exclude_path:deferred exclude_path:prepass
        #pragma target 3.0
        #include "Rig.cginc"
        #include "Lines.cginc"
        sampler2D _MainTex, _Scratch;
        struct Input { float2 tile; float2 along; float3 worldPos; fixed4 color : COLOR; };
        void vert (inout appdata_full v, out Input o) { UNITY_INITIALIZE_OUTPUT(Input, o); o.tile = v.texcoord.xy; o.along = v.texcoord1.xy; }
        void surf (Input IN, inout RigOut o)
        {
            half3 c = IN.color.rgb;
            half4 t = tex2D(_MainTex, IN.tile);
            half face = IN.tile.x >= 0;
            c = lerp(c, t.rgb, t.a * face);
            float ax = abs(IN.worldPos.x);
            half up = saturate((IN.along.y - 0.02) * 40) * saturate((3.36 - IN.along.y) * 40); // the red, blue and goal lines go on up the face
            c = lerp(c, half3(0.57, 0.008, 0.022), up * max(Fill(ax - 0.5), Cover(ax - 89, 1.0 / 12)));
            c = lerp(c, half3(0.004, 0.045, 0.36), up * Fill(abs(ax - 25) - 0.5));
            c *= 1 - 0.45 * Threads(IN.along.x / 8, 0.0045); // the seams
            c *= 1 - 0.35 * Cover(IN.along.y - 0.68, 0.02);
            half2 s = tex2D(_Scratch, float2(IN.along.x / 19, IN.along.y / 9)).ba;
            c *= 1 - 0.35 * s.x * saturate(1.3 - IN.along.y * 0.4) * face;
            o.Albedo = c; o.Metallic = 0; o.Smoothness = 0.62 - 0.2 * s.y; o.Alpha = 1; o.World = IN.worldPos;
        }
        ENDCG
    }
}
