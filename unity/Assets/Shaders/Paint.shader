// Paints a flat picture (Scripts/Screens.cs): boxes, club logos and lettering, from corners given in the picture's own 0 to 1.
Shader "Hidden/NHL/Paint"
{
    Properties { _MainTex ("", 2D) = "white" {} }
    SubShader
    {
        Pass
        {
            Cull Off ZWrite Off ZTest Always
            Blend SrcAlpha OneMinusSrcAlpha
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "UnityCG.cginc"
            sampler2D _MainTex; half _Letters; // 1: only the picture's alpha counts (lettering)
            struct v2f { float4 pos : SV_POSITION; float2 uv : TEXCOORD0; half4 c : TEXCOORD1; };
            v2f vert (appdata_full v) { v2f o; o.pos = float4(v.vertex.x * 2 - 1, v.vertex.y * 2 - 1, 0.5, 1); o.uv = v.texcoord.xy; o.c = v.color; return o; }
            half4 frag (v2f i) : SV_Target { half4 t = tex2D(_MainTex, i.uv); return half4(lerp(t.rgb, 1, _Letters), t.a) * i.c; }
            ENDCG
        }
    }
}
