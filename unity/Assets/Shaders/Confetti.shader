// Paper in the winners' colours, let go from the rafters when the Stanley Cup is won at home (Scripts/StanleyCup.cs). Every piece's whole fall is
// worked out here from where it started, so a couple of thousand cost nothing to move: it flutters down, turning over, and lies on the ice.
Shader "NHL/Confetti"
{
    SubShader
    {
        Tags { "RenderType"="Opaque" }
        Cull Off
        Pass
        {
            Tags { "LightMode"="ForwardBase" }
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "Rig.cginc"
            float _T; half4 _One, _Two;
            struct In { float4 vertex : POSITION; float4 q : TEXCOORD0; float4 r : TEXCOORD1; }; // vertex: where it starts; q: its corner (xy), when it's let go, how fast it falls; r: four numbers of its own
            struct V { float4 pos : SV_POSITION; half3 c : COLOR; };
            V vert(In v)
            {
                V o; float t = _T - v.q.z, h = v.vertex.y, falls = h / v.q.w, a = clamp(t, 0, falls), down = step(falls, t);
                float3 p = v.vertex.xyz; p.y = max(0.05 + 0.03 * v.r.w, h - a * v.q.w);
                p.x += sin(a * (1.1 + v.r.x) + v.r.y * 6.28) * 2.4 + (v.r.z - 0.5) * a * 0.9; p.z += cos(a * (0.9 + v.r.y) + v.r.x * 6.28) * 2.0 + (v.r.w - 0.5) * a * 0.8;
                float turn = a * (3 + 5 * v.r.x) + v.r.z * 6.28, spin = v.r.y * 6.28 + a * 0.8; float flat = turn * (1 - down) + down * 0;
                float2 k = v.q.xy * (0.075 + 0.06 * v.r.w); k.y *= 1.8;
                float3 e = float3(k.x, -k.y * sin(flat), k.y * cos(flat)); float3 n = float3(0, cos(flat), sin(flat));
                float s = sin(spin), c = cos(spin); e.xz = float2(e.x * c - e.z * s, e.x * s + e.z * c); n.xz = float2(-n.z * s, n.z * c);
                p += e * step(0, t);
                n *= n.y < 0 ? -1 : 1;
                half3 col = v.r.w < 0.4 ? _One.rgb : v.r.w < 0.75 ? _Two.rgb : half3(0.9, 0.9, 0.92);
                o.c = col * (RigLight(p, n, _WorldSpaceLightPos0.xyz, 1) * 0.95 + pow(saturate(n.y), 24) * 0.12);
                o.pos = t < 0 ? float4(0, 0, -9, 1) : mul(UNITY_MATRIX_VP, float4(p, 1)); return o;
            }
            half4 frag(V i) : SV_Target { return half4(i.c, 1); }
            ENDCG
        }
    }
}
