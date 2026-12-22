// Takes the pictures CrowdFar.shader draws: a fan in one pose, how much of each spot is shirt (red), skin (green), hair, trousers and
// shoes (blue) or a stripe of the shirt (alpha), times how light it is there.
Shader "Hidden/NHL/CrowdShot"
{
    Properties { _Places ("Places", 2D) = "black" {} _Norms ("Normals", 2D) = "black" {} }
    SubShader
    {
        Pass
        {
            Cull Off
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.5
            #include "UnityCG.cginc"
            sampler2D_float _Places; sampler2D _Norms; float _Step, _Pose, _Hair;
            struct a2v { float4 vertex : POSITION; float4 color : COLOR; float4 uv : TEXCOORD0; float2 at : TEXCOORD1; };
            struct v2f { float4 pos : SV_POSITION; half4 c : TEXCOORD0; float3 uv : TEXCOORD1; };
            v2f vert (a2v v)
            {
                v2f o; float2 at = float2(v.at.x, v.at.y + _Pose * _Step); float3 p = tex2Dlod(_Places, float4(at, 0, 0)).xyz, n = tex2Dlod(_Norms, float4(at, 0, 0)).xyz * 2 - 1;
                if (v.uv.w > 0.5 && abs(v.uv.w - _Hair) > 0.5) p = float3(0, 0.5, 0);
                n = normalize(mul((float3x3)unity_ObjectToWorld, n)); float part = v.uv.z;
                half lit = v.color.r * (0.58 + 0.42 * saturate(dot(n, normalize(float3(0.25, 0.8, 0.6)))));
                o.c = (part < 1.5 ? half4(1, 0, 0, 0) : part < 3.5 ? half4(0, 1, 0, 0) : half4(0, 0, 1, 0)) * max(lit, 0.42);
                o.uv = v.uv.xyz; o.pos = mul(UNITY_MATRIX_VP, float4(mul(unity_ObjectToWorld, float4(p, 1)).xyz, 1)); return o;
            }
            half4 frag (v2f i) : SV_Target
            {
                // the stripes and the crest or number, as Crowd.shader has them
                float v = i.uv.y, u = i.uv.x > 2 ? i.uv.x - 4 : i.uv.x, s = 0;
                if (i.uv.z < 0.5) s = max(max(step(0.09, v) * step(v, 0.17), step(0.20, v) * step(v, 0.225)), 0.6 * step(length(float2(u, (v - 0.6) * 0.6)), 0.085));
                else if (i.uv.z < 1.5) s = max(step(0.62, v) * step(v, 0.70), step(0.73, v) * step(v, 0.76));
                return half4(i.c.r * (1 - s), i.c.g, i.c.b, i.c.r * s);
            }
            ENDCG
        }
    }
}
