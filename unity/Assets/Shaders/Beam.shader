// A beam of light in the haze: a cone (Scripts/GoalMoment.cs), bright where you look through the most of it, soft at its sides, fading
// along its length. It only adds light.
Shader "NHL/Beam"
{
    Properties { _Color ("Colour, in linear light", Vector) = (1,1,1,1) _Fade ("How fast it fades along its length", Float) = 1.4 }
    SubShader
    {
        Tags { "Queue"="Transparent+10" "RenderType"="Transparent" "IgnoreProjector"="True" }
        ZWrite Off Cull Off Blend One One
        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "UnityCG.cginc"
            float4 _Color; float _Fade;
            struct v2f { float4 pos : SV_POSITION; float along : TEXCOORD0; float3 n : TEXCOORD1; float3 w : TEXCOORD2; };
            v2f vert (appdata_base v) { v2f o; o.pos = UnityObjectToClipPos(v.vertex); o.along = v.texcoord.y; o.n = UnityObjectToWorldNormal(v.normal); o.w = mul(unity_ObjectToWorld, v.vertex).xyz; return o; }
            half4 frag (v2f i) : SV_Target
            {
                float3 to = _WorldSpaceCameraPos - i.w; float far = length(to); half through = abs(dot(normalize(i.n), to / max(far, 0.01)));
                half a = through * through * pow(saturate(1 - i.along), _Fade) * saturate(far / 12 - 0.3); // (nothing right against the lens)
                return half4(_Color.rgb * a, 1);
            }
            ENDCG
        }
    }
}
