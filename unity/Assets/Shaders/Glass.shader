// A clear visor: nearly nothing, brighter at grazing angles. (The rink's glass is Pane.shader.)
Shader "NHL/Glass"
{
    Properties
    {
        _Color ("Tint", Color) = (0.85,0.92,1,0.08)
        _Rim ("Rim", Range(0,1)) = 0.35
    }
    SubShader
    {
        Tags { "Queue"="Transparent" "RenderType"="Transparent" "IgnoreProjector"="True" }
        ZWrite Off
        Blend SrcAlpha OneMinusSrcAlpha
        Cull Off
        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "UnityCG.cginc"
            fixed4 _Color;
            half _Rim;
            struct v2f { float4 pos : SV_POSITION; float3 n : TEXCOORD0; float3 v : TEXCOORD1; };
            v2f vert (appdata_base v)
            {
                v2f o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.n = UnityObjectToWorldNormal(v.normal);
                o.v = normalize(WorldSpaceViewDir(v.vertex));
                return o;
            }
            fixed4 frag (v2f i) : SV_Target
            {
                half f = 1 - abs(dot(normalize(i.n), normalize(i.v)));
                fixed4 c = _Color;
                c.a = saturate(_Color.a + f * f * _Rim);
                c.rgb += f * 0.25;
                return c;
            }
            ENDCG
        }
    }
}
