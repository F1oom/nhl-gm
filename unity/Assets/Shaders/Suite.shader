// The suites, seen from the ice: a strip of glass, and behind it a row of rooms worked out here (where the line of sight meets each room's
// walls, floor and ceiling), so they turn as the camera moves though nothing is built. Every room has its own light, wall, screen and people.
// The mesh's u counts rooms and its v goes up one; a room is about 14 by 8.3 ft and 12 deep.
Shader "NHL/Suite"
{
    SubShader
    {
        Tags { "RenderType"="Opaque" "Queue"="Geometry+20" }
        Pass
        {
            Tags { "LightMode"="ForwardBase" }
            Cull Off
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "Rig.cginc"
            #include "Lines.cginc"
            struct v2f { float4 pos : SV_POSITION; float2 uv : TEXCOORD0; float3 w : TEXCOORD1; float3 n : TEXCOORD2; };
            v2f vert (appdata_base v) { v2f o; o.w = mul(unity_ObjectToWorld, v.vertex).xyz; o.pos = mul(UNITY_MATRIX_VP, float4(o.w, 1)); o.n = UnityObjectToWorldNormal(v.normal); o.uv = v.texcoord.xy; return o; }
            float Own(float a, float b) { return frac(sin(a * 12.9898 + b * 78.233) * 43758.5453); }
            half4 frag (v2f i) : SV_Target
            {
                const float3 Size = float3(14, 8.3, 12); float room = floor(i.uv.x); float2 at = frac(i.uv); at.y = i.uv.y;
                float3 inw = normalize(i.n); if (dot(inw, float3(i.w.x, 0, i.w.z)) < 0) inw = -inw; // (into the room: away from the ice)
                float3 side = cross(float3(0, 1, 0), inw), v = i.w - _WorldSpaceCameraPos; if (ddx(i.uv.x) * dot(ddx(i.w), side) + ddy(i.uv.x) * dot(ddy(i.w), side) < 0) side = -side;
                float3 d = float3(dot(v, side), v.y, dot(v, inw)), p = float3(at.x * Size.x, at.y * Size.y, 0); d.z = max(d.z, 1e-3);
                float3 t = (step(0, d) * Size - p) / (abs(d) < 1e-4 ? 1e-4 : d); float k = min(t.x, min(t.y, t.z)); float3 h = p + d * k;
                float r = Own(room, 1), r2 = Own(room, 2), lit = 0.3 + 0.7 * Own(room, 3); if (Own(room, 9) < 0.16) lit = 0.1;
                half3 wall = lerp(half3(0.62, 0.5, 0.38), half3(0.5, 0.52, 0.56), step(0.5, r)), c; float deep = h.z / Size.z;
                if (t.z <= k + 1e-4)
                {
                    c = wall * 0.75; float2 b = h.xy; // the back: a wood panel, a door, and a screen that's on
                    c = lerp(c, half3(0.22, 0.13, 0.08), step(abs(b.x - lerp(2.5, 11.5, r2)), 1.5) * step(b.y, 6.8));
                    float2 s = float2(b.x - lerp(9.0, 5.0, step(0.5, r2)), b.y - 5.0); half on = step(abs(s.x), 2.1) * step(abs(s.y), 1.2);
                    c = lerp(c, half3(0.55, 0.85, 1.2) * (1.0 + 0.25 * sin(_Time.y * 3 + room * 5)) * (s.y > -0.5 ? 1 : 1.5), on);
                }
                else if (t.y <= k + 1e-4) { if (d.y > 0) { float2 g = abs(frac(h.xz / 3.5) - 0.5) * 3.5; c = lerp(half3(0.6, 0.56, 0.5), half3(3.2, 2.8, 2.1), smoothstep(0.42, 0.3, length(g))); } else c = half3(0.2, 0.17, 0.16); }
                else c = wall * lerp(1.0, 0.72, deep);
                // people standing about, a few feet in
                [unroll] for (int j = 0; j < 3; j++)
                {
                    float a = Own(room, 11 + j), z = 2.0 + 2.6 * j; if (a < 0.3 || z >= h.z) continue;
                    float3 q = p + d * (z / d.z); float x = q.x - (1.5 + 11 * Own(room, 21 + j)), tall = 5.2 + 0.9 * Own(room, 31 + j), y = q.y + 0.35;
                    float body = length(float2(max(abs(x) - 0.28, 0), max(y - (tall - 1.55), 0))) - 0.5, head = length(float2(x, (y - tall + 0.45) * 0.85)) - 0.36, sd = min(body, head);
                    half3 cloth = head < body ? half3(0.5, 0.34, 0.26) : lerp(half3(0.08, 0.09, 0.14), half3(0.55, 0.55, 0.58), step(0.6, Own(room, 41 + j)));
                    c = lerp(c, cloth, saturate(0.5 - sd / max(length(float2(ddx(p.x), ddy(p.y))) * 1.5, 0.02)));
                    if (sd < 0) break;
                }
                c *= half3(1, 0.86, 0.68) * lit * (0.62 - 0.22 * deep);
                // the glass's frame, the wall between rooms, and a little of the bright ice in the glass
                float edge = min(at.x, 1 - at.x) * Size.x, frame = max(max(smoothstep(0.42, 0.34, edge), Cover(at.x * Size.x - 7, 0.08)), max(step(0.95, at.y), step(at.y, 0.03)));
                half3 light = RigLight(i.w, -inw, _WorldSpaceLightPos0.xyz, 1);
                c = lerp(c + 0.012, half3(0.17, 0.17, 0.19) * light, frame);
                return half4(min(max(c, 0), 4), 1);
            }
            ENDCG
        }
    }
}
