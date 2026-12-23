// Takes the pictures CrowdFar.shader draws: a fan in one pose, how much of each spot is shirt (red), skin (green) or hair, trousers and
// shoes (blue), times how light it is there; or (_What 1) which place on a jersey it is (Wear.cginc: red, green), if it is one (blue).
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
            #include "Wear.cginc"
            sampler2D_float _Places; sampler2D _Norms; float _Step, _Pose, _Hair, _What;
            struct a2v { float4 vertex : POSITION; float4 color : COLOR; float4 uv : TEXCOORD0; float2 at : TEXCOORD1; };
            struct v2f { float4 pos : SV_POSITION; half4 c : TEXCOORD0; float4 uv : TEXCOORD1; }; // (uv: across the body, up it, the part, its back)
            v2f vert (a2v v)
            {
                v2f o; float2 at = float2(v.at.x, v.at.y + _Pose * _Step); float3 p = tex2Dlod(_Places, float4(at, 0, 0)).xyz, n = tex2Dlod(_Norms, float4(at, 0, 0)).xyz * 2 - 1;
                if (v.uv.w > 0.5 && abs(v.uv.w - _Hair) > 0.5) p = float3(0, 0.5, 0);
                n = normalize(mul((float3x3)unity_ObjectToWorld, n)); float part = v.uv.z;
                half lit = v.color.r * (0.58 + 0.42 * saturate(dot(n, normalize(float3(0.25, 0.8, 0.6)))));
                o.c = (part < 1.5 ? half4(1, 0, 0, 0) : part < 3.5 ? half4(0, 1, 0, 0) : half4(0, 0, 1, 0)) * max(lit, 0.42);
                float back = part < 0.5 && v.uv.x > 2; o.uv = float4(v.uv.x - 4 * back, v.uv.yz, back); o.pos = mul(UNITY_MATRIX_VP, float4(mul(unity_ObjectToWorld, float4(p, 1)).xyz, 1)); return o;
            }
            half4 frag (v2f i) : SV_Target
            {
                if (_What < 0.5) return i.c;
                float back = step(0.5, i.uv.w); return i.uv.z < 1.5 ? half4(saturate(WearAt(i.uv.z, i.uv.x * (1 - 2 * back), back, i.uv.y)), 1, 1) : half4(0, 0, 0, 1);
            }
            ENDCG
        }
    }
}
