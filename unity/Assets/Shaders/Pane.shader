// The rink's glass, a pane at a time: clear, its cut edges catching the light, a faint picture of the building in it (stronger
// at a low angle), and rubbed cloudy low down where pucks and players hit it.
Shader "NHL/Pane"
{
    Properties { _Scratch ("Scratches", 2D) = "black" {} _Edge ("Edge colour", Color) = (0.78,0.93,0.88,1) }
    SubShader
    {
        Tags { "Queue"="Transparent" "RenderType"="Transparent" "IgnoreProjector"="True" }
        ZWrite Off Cull Off
        Blend One OneMinusSrcAlpha
        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "Rig.cginc"
            #include "Lines.cginc"
            sampler2D _Scratch; half4 _Edge;
            struct appdata { float4 vertex : POSITION; float3 normal : NORMAL; float2 at : TEXCOORD0; float2 size : TEXCOORD1; float2 pane : TEXCOORD2; };
            struct v2f { float4 pos : SV_POSITION; float3 n : TEXCOORD0; float3 w : TEXCOORD1; float4 at : TEXCOORD2; float2 pane : TEXCOORD3; };
            v2f vert (appdata v)
            {
                v2f o; o.pos = UnityObjectToClipPos(v.vertex); o.n = UnityObjectToWorldNormal(v.normal); o.w = mul(unity_ObjectToWorld, v.vertex).xyz;
                o.at = float4(v.at, v.size); o.pane = v.pane; return o;
            }
            half4 frag (v2f i) : SV_Target
            {
                half3 v = normalize(_WorldSpaceCameraPos - i.w), n = normalize(i.n); if (dot(n, v) < 0) n = -n;
                half nv = saturate(dot(n, v)), f = 0.03 + 0.55 * pow(1 - nv, 4);
                // (each pane sits at a very slightly different angle, so the reflections break at the joints)
                half3 c = min(RigMirror(i.w, normalize(n + half3(i.pane.x - 0.5, 0, i.pane.y - 0.5) * 0.05), v, 0.93), 2) * f;
                half a = f * 0.55;
                half edge = max(Cover(min(i.at.x, i.at.z - i.at.x), 0.03), Cover(i.at.w - i.at.y, 0.035)) * 0.62;
                half4 s = tex2D(_Scratch, i.at.xy / 11 + i.pane);
                half rub = (s.b * 0.05 + saturate(s.a - 0.5) * 0.10) * saturate(1.25 - i.at.y / 3.6);
                half3 light = RigLight(i.w, half3(0, 0.6, 0), half3(0, 1, 0), 1);
                c = c * (1 - edge) + _Edge.rgb * light * edge + light * rub * 0.8;
                a = saturate(a + edge + rub);
                return half4(c, a);
            }
            ENDCG
        }
    }
}
