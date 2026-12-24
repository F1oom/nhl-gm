// Falling snow and rain. One mesh of thousands of flakes, never touched after it's made: each lives in a box that goes round with the camera,
// comes in at the top as it leaves at the bottom, and drifts on the wind, all worked out here.
Shader "NHL/Fall"
{
    Properties { _Kind ("0 snow, 1 rain", Float) = 0 _Wind ("Wind, and how fast it falls", Vector) = (4,-5,1,0) _Reach ("The box", Vector) = (150,70,150,0) _Solid ("How solid", Float) = 0.9 }
    SubShader
    {
        Tags { "Queue"="Transparent+5" "RenderType"="Transparent" "IgnoreProjector"="True" }
        Pass
        {
            ZWrite Off Cull Off Blend SrcAlpha OneMinusSrcAlpha
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "Rig.cginc"
            float _Kind, _Solid; float4 _Wind, _Reach;
            struct a2v { float4 seed : POSITION; float4 a : TEXCOORD0; }; // where in the box (0 to 1); a: corner, size, a number of its own
            struct v2f { float4 pos : SV_POSITION; float2 q : TEXCOORD0; half4 c : TEXCOORD1; };
            v2f vert (a2v v)
            {
                v2f o; float t = _Time.y, me = v.a.w; float3 reach = _Reach.xyz, eye = _WorldSpaceCameraPos, ahead = -UNITY_MATRIX_V[2].xyz;
                float3 mid = eye + ahead * reach.x * 0.62; mid.y = max(eye.y + ahead.y * reach.x * 0.4, reach.y * 0.42);
                float3 go = _Wind.xyz * (0.75 + 0.5 * me), sway = _Kind < 0.5 ? float3(sin(t * (0.7 + me) + me * 40), 0, cos(t * (0.6 + me * 0.8) + me * 70)) * 1.3 : 0;
                float3 w = (frac(v.seed.xyz + (go * t - mid) / (reach * 2)) - 0.5) * reach * 2 + mid + sway;
                float far = distance(w, eye), tall = v.a.z; float4 m = mul(UNITY_MATRIX_VP, float4(w, 1));
                float px = tall * abs(UNITY_MATRIX_P._m11) * _ScreenParams.y * 0.5 / max(m.w, 0.1), more = max(1, 1.15 / max(px, 1e-3)); // (never smaller than a pixel: fainter)
                float3 right = UNITY_MATRIX_V[0].xyz, up = UNITY_MATRIX_V[1].xyz, p;
                if (_Kind < 0.5) p = w + (right * v.a.x + up * v.a.y) * tall * more;
                else { float3 along = normalize(go); p = w + right * (v.a.x * 0.012 * max(1, more * 0.4)) + along * (v.a.y * 0.9); }
                o.pos = mul(UNITY_MATRIX_VP, float4(p, 1)); o.q = v.a.xy;
                half fade = saturate((far - 5) / 8) * saturate((reach.x * 1.55 - far) / 40) * step(0.1, w.y); if (m.w < 3 || fade <= 0) o.pos = float4(2, 2, 2, 1);
                half3 light = _RigSky.rgb * 0.9 + _RigKey.rgb * 0.55 + _RigIce.rgb * 0.25;
                o.c = half4(min(light, 1.6) * (_Kind < 0.5 ? half3(0.95, 0.97, 1) : half3(0.7, 0.75, 0.82)), _Solid * fade * (_Kind < 0.5 ? 1 / pow(more, 0.7) : 0.35)); return o;
            }
            half4 frag (v2f i) : SV_Target { float r = _Kind < 0.5 ? length(i.q) : abs(i.q.x); return half4(i.c.rgb, i.c.a * saturate((1 - r) * 1.8)); }
            ENDCG
        }
    }
}
