// Woven mesh: the goal nets and the safety netting. Threads up close, an even veil from far off (Lines.cginc), never a shimmer.
Shader "NHL/Mesh"
{
    Properties { _Color ("Thread", Color) = (1,1,1,1) _Cell ("Feet between threads", Float) = 0.12 _Duty ("Thread's share", Float) = 0.12 _Turn ("Diamonds", Float) = 0 }
    SubShader
    {
        Tags { "Queue"="Transparent-5" "RenderType"="Transparent" "IgnoreProjector"="True" }
        ZWrite Off Cull Off
        Blend SrcAlpha OneMinusSrcAlpha
        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "Rig.cginc"
            #include "Lines.cginc"
            half4 _Color; float _Cell, _Duty, _Turn;
            float4 _Hit, _HitWay; // where the puck struck it (in the net's own space; w: how hard), which way it was going (w: how long ago)
            struct v2f { float4 pos : SV_POSITION; float2 uv : TEXCOORD0; float3 w : TEXCOORD1; };
            v2f vert (appdata_full v)
            {
                // struck, it gives where the puck went in and springs back, and rings run out from there to the frame, which holds it (texcoord1.x: 0 there)
                if (_Hit.w > 0)
                {
                    float r = distance(v.vertex.xyz, _Hit.xyz), age = _HitWay.w, late = max(age - 0.05, 0);
                    float give = exp(-r * r / 2.6) * (age < 0.05 ? age / 0.05 : exp(-late * 4.6) * cos(late * 13));
                    float rings = sin(r * 3.4 - age * 19) * exp(-r * 0.3 - age * 1.9) * saturate((age * 17 - r) * 1.5);
                    v.vertex.xyz += _HitWay.xyz * (_Hit.w * v.texcoord1.x * (1.1 * give + 0.3 * rings));
                }
                v2f o; o.pos = UnityObjectToClipPos(v.vertex); o.w = mul(unity_ObjectToWorld, v.vertex).xyz;
                float2 q = v.texcoord.xy; o.uv = (_Turn > 0.5 ? float2(q.x + q.y, q.x - q.y) * 0.7071 : q) / _Cell; return o;
            }
            half4 frag (v2f i) : SV_Target
            {
                half a = 1 - (1 - Threads(i.uv.x, _Duty)) * (1 - Threads(i.uv.y, _Duty));
                return half4(_Color.rgb * RigLight(i.w, half3(0, 0.7, 0), half3(0, 1, 0), 1), a * _Color.a);
            }
            ENDCG
        }
    }
}
