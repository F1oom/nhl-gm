// The crowd, drawn instanced: each fan in his own shirt, trousers, skin tone and hair (the
// fan model's vertex colours mark the parts: red how far along the arm, green skin, blue
// legs, alpha hair). Fans sway a little; when their club scores they stand and throw their
// arms up (_ExciteHome for home fans, _ExciteAway for the visitors'), and in tense moments
// they clap (_Clap). There are thousands of them, so this is one plain pass with the light
// (Rig.cginc's) worked out at the corners, and each fan is only a place and two numbers.
Shader "NHL/Crowd"
{
    SubShader
    {
        Tags { "RenderType"="Opaque" }
        Pass
        {
            Tags { "LightMode"="ForwardBase" }
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #pragma instancing_options assumeuniformscaling nolightprobe nolightmap nolodfade
            #pragma target 3.0
            #include "Rig.cginc"
            float _ExciteHome, _ExciteAway, _Clap;
            float4 _Skins[6], _Hairs[6], _Pants[3];
            UNITY_INSTANCING_BUFFER_START(Props)
                UNITY_DEFINE_INSTANCED_PROP(float4, _FanA) // shirt; a: a random phase (0..1), + 2 for a home fan, + 4 for an away one
                UNITY_DEFINE_INSTANCED_PROP(float4, _FanB) // which skin, hair and trousers; w: how light his skin is
            UNITY_INSTANCING_BUFFER_END(Props)
            struct a2v { float4 vertex : POSITION; float3 normal : NORMAL; float4 color : COLOR; UNITY_VERTEX_INPUT_INSTANCE_ID };
            struct v2f { float4 pos : SV_POSITION; half3 c : TEXCOORD0; };
            v2f vert (a2v v)
            {
                v2f o;
                UNITY_SETUP_INSTANCE_ID(v);
                float4 fa = UNITY_ACCESS_INSTANCED_PROP(Props, _FanA), fb = UNITY_ACCESS_INSTANCED_PROP(Props, _FanB);
                float side = floor(fa.a * 0.5), rnd = fa.a - side * 2, phase = rnd * 6.2831;
                float cheer = side > 0.5 ? (side < 1.5 ? _ExciteHome : _ExciteAway) : max(_ExciteHome, _ExciteAway) * 0.4;
                cheer *= step(0.15, frac(rnd * 7.3)); // most of them, not all
                float arm = v.color.r, legs = v.color.b;
                // up on their feet, arms in the air, bouncing
                float bounce = max(0, sin(_Time.y * 8 + phase)) * 0.12;
                v.vertex.y += cheer * (0.32 + bounce) * (1 - legs * 0.6);
                v.vertex.y += arm * cheer * 0.75;
                // clapping: forearms and hands in toward each other
                v.vertex.x *= 1 - arm * _Clap * 0.25 * (0.5 + 0.5 * sin(_Time.y * 14 + phase));
                // a little sway
                v.vertex.x += sin(_Time.y * 1.3 + phase) * 0.02 * v.vertex.y;
                float3 w = mul(unity_ObjectToWorld, float4(v.vertex.xyz, 1)).xyz;
                half3 n = normalize(mul((float3x3)unity_ObjectToWorld, v.normal));
                half3 c = fa.rgb;
                c = v.color.b > 0.5 ? _Pants[(int)(fb.z + 0.5)].rgb : c;
                c = v.color.g > 0.5 ? _Skins[(int)(fb.x + 0.5)].rgb * fb.w : c;
                c = v.color.a > 0.5 ? _Hairs[(int)(fb.y + 0.5)].rgb : c;
                o.c = c * RigLight(w, n, _WorldSpaceLightPos0.xyz, 1);
                o.pos = mul(UNITY_MATRIX_VP, float4(w, 1));
                return o;
            }
            half4 frag (v2f i) : SV_Target { return half4(i.c, 1); }
            ENDCG
        }
    }
}
