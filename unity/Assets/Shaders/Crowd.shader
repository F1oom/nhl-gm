// The crowd, drawn instanced: each fan in his own shirt, trousers, skin tone and hair (the
// fan model's vertex colours mark the parts: red how far along the arm, green skin, blue
// legs, alpha hair). Fans sway a little; when their club scores they stand and throw their
// arms up (_ExciteHome for home fans, _ExciteAway for the visitors'), and in tense moments
// they clap (_Clap).
Shader "NHL/Crowd"
{
    Properties { _Color ("Shirt", Color) = (1,1,1,1) }
    SubShader
    {
        Tags { "RenderType"="Opaque" }
        CGPROGRAM
        #pragma surface surf Lambert vertex:vert addshadow
        #pragma multi_compile_instancing
        #pragma target 3.0
        float _ExciteHome, _ExciteAway, _Clap, _Excite;
        struct Input { float4 col; };
        UNITY_INSTANCING_BUFFER_START(Props)
            UNITY_DEFINE_INSTANCED_PROP(fixed4, _Color)
            UNITY_DEFINE_INSTANCED_PROP(fixed4, _Skin)
            UNITY_DEFINE_INSTANCED_PROP(fixed4, _Hair)
            UNITY_DEFINE_INSTANCED_PROP(fixed4, _Pants)
            UNITY_DEFINE_INSTANCED_PROP(float4, _Fan) // x: +1 home fan, -1 away, 0 neutral; y: a random phase
        UNITY_INSTANCING_BUFFER_END(Props)
        void vert (inout appdata_full v, out Input o)
        {
            UNITY_INITIALIZE_OUTPUT(Input, o);
            UNITY_SETUP_INSTANCE_ID(v);
            float4 fan = UNITY_ACCESS_INSTANCED_PROP(Props, _Fan);
            float phase = fan.y * 6.2831;
            float cheer = fan.x > 0.5 ? _ExciteHome : fan.x < -0.5 ? _ExciteAway : max(_ExciteHome, _ExciteAway) * 0.4;
            cheer *= step(0.15, frac(fan.y * 7.3)); // most of them, not all
            float arm = v.color.r, legs = v.color.b;
            // up on their feet, arms in the air, bouncing
            float bounce = max(0, sin(_Time.y * 8 + phase)) * 0.12;
            v.vertex.y += cheer * (0.32 + bounce) * (1 - legs * 0.6);
            v.vertex.y += arm * cheer * 0.75;
            // clapping: forearms and hands in toward each other
            v.vertex.x *= 1 - arm * _Clap * 0.25 * (0.5 + 0.5 * sin(_Time.y * 14 + phase));
            // a little sway
            v.vertex.x += sin(_Time.y * 1.3 + phase) * 0.02 * v.vertex.y;
            o.col = v.color;
        }
        void surf (Input IN, inout SurfaceOutput o)
        {
            fixed3 c = UNITY_ACCESS_INSTANCED_PROP(Props, _Color).rgb;
            c = lerp(c, UNITY_ACCESS_INSTANCED_PROP(Props, _Pants).rgb, step(0.5, IN.col.b));
            c = lerp(c, UNITY_ACCESS_INSTANCED_PROP(Props, _Skin).rgb, step(0.5, IN.col.g));
            c = lerp(c, UNITY_ACCESS_INSTANCED_PROP(Props, _Hair).rgb, step(0.5, IN.col.a));
            o.Albedo = c;
        }
        ENDCG
    }
    FallBack "Diffuse"
}
