// The arena's LED screens: the ribbon boards and every face of the scoreboard. A picture that shines, in little lamps you can make out up
// close. `_Video` 1: the picture is the game itself (Scripts/Screens.cs), brighter than a screen can show, so it's brought down to fit.
Shader "NHL/Screen"
{
    Properties { _MainTex ("Picture", 2D) = "black" {} _Bright ("Brightness", Float) = 1.15 _Lamps ("Lamps across the picture", Vector) = (640,288,0,0) _Flash ("Flash", Color) = (0,0,0,0) _Video ("The game", Float) = 0 }
    SubShader
    {
        Tags { "RenderType"="Opaque" "Queue"="Geometry+21" }
        Pass
        {
            Cull Off Offset -1, -1
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "UnityCG.cginc"
            #include "Lines.cginc"
            sampler2D _MainTex; float4 _MainTex_ST, _Lamps; half4 _Flash; half _Bright, _Video;
            struct v2f { float4 pos : SV_POSITION; float2 uv : TEXCOORD0; half facing : TEXCOORD1; };
            v2f vert (appdata_base v)
            {
                v2f o; o.pos = UnityObjectToClipPos(v.vertex); o.uv = TRANSFORM_TEX(v.texcoord, _MainTex);
                o.facing = abs(dot(UnityObjectToWorldNormal(v.normal), normalize(WorldSpaceViewDir(v.vertex)))); return o;
            }
            half4 frag (v2f i) : SV_Target
            {
                half3 c = tex2D(_MainTex, i.uv).rgb; if (_Video > 0.5) c = pow(max(c, 0), 1.2) * 0.6;
                c = lerp(c, _Flash.rgb, _Flash.a);
                float2 g = i.uv * _Lamps.xy; half see = saturate(1 - max(Step1(g.x), Step1(g.y)) * 2.2); // (nothing of the lamps once they're smaller than a pixel)
                half2 e = abs(frac(g) - 0.5); c *= lerp(1, 1.35 * smoothstep(0.52, 0.3, max(e.x, e.y)), see);
                return half4(min(max(c * _Bright * lerp(0.55, 1, saturate(i.facing * 2.5)), 0) + 0.006, 4), 1);
            }
            ENDCG
        }
    }
}
