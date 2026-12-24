// The ground of a stadium: a football field (American or Canadian) or a ballpark, worked out here from the rule books' measurements so the
// lines are sharp from any camera; the white decking round the rink with the event's name on the grass beyond it; and the snow that has
// been cleared off some of it and not the rest. Everything outside the stands is the parking lots.
Shader "NHL/Field"
{
    Properties
    {
        _Art ("Lettering: numbers, the club, the event, the year", 2D) = "black" {}
        _Kind ("0 American football, 1 Canadian, 2 baseball", Float) = 0
        _Club ("The club's colour", Color) = (0.1,0.1,0.4,1) _Second ("Its second", Color) = (1,1,1,1)
        _Home ("Home plate (z), fence: right, centre, left", Vector) = (-185,325,395,325)
        _Right ("The seats down the right line: where they start in, how fast, where they stop", Vector) = (139,0.27,331,5) _Left ("And the left", Vector) = (139,0.27,331,5)
        _Bounds ("Where the stands start: x, z", Vector) = (200,102,0,0)
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" "Queue"="Geometry+10" }
        Pass
        {
            Tags { "LightMode"="ForwardBase" }
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "Rig.cginc"
            #include "Lines.cginc"
            sampler2D _Art; float _Kind; half4 _Club, _Second; float4 _Home, _Bounds, _Right, _Left;
            struct v2f { float4 pos : SV_POSITION; float3 w : TEXCOORD0; };
            v2f vert (appdata_base v) { v2f o; o.w = mul(unity_ObjectToWorld, v.vertex).xyz; o.pos = mul(UNITY_MATRIX_VP, float4(o.w, 1)); return o; }

            /// The lettering in one band of the picture: q from 0 to 1 across it.
            half Letters(float2 q, float2 at, float2 size, float2 perFoot)
            {
                if (q.x < 0 || q.y < 0 || q.x > 1 || q.y > 1) return 0;
                return tex2Dgrad(_Art, at + q * size, float2(perFoot.x * size.x, 0), float2(0, perFoot.y * size.y)).r;
            }
            float Box(float2 p, float2 h) { float2 q = abs(p) - h; return length(max(q, 0)) + min(max(q.x, q.y), 0); }

            half4 frag (v2f i) : SV_Target
            {
                float2 p = i.w.xz, a = abs(p); float px = max(length(fwidth(p)), 1e-4), d = RigOutside(i.w);
                half blades = lerp(0.5, RigGrain(p * 5) * 0.6 + RigGrain(p * 1.3) * 0.4, saturate(1.5 - px * 2)), patch_ = RigGrain(p * 0.045) * 0.6 + RigGrain(p * 0.13) * 0.4;
                half3 grass = half3(0.045, 0.115, 0.03), white = half3(0.74, 0.76, 0.76), c; half line_ = 0, inside;
                float2 foot = float2(ddx(p.x) == 0 ? px : px, px);
                bool letters = p.y > 0 && a.x < 88;
                if (_Kind < 1.5)
                {
                    bool cfl = _Kind > 0.5; float FW = cfl ? 97.5 : 80, goal = cfl ? 165 : 150, ends = cfl ? 225 : 180;
                    inside = Fill(Box(p, float2(ends, FW)));
                    c = grass * (frac(p.x / 30) < 0.5 ? 1.12 : 0.92); // mown in five-yard bands
                    float five = abs(frac(p.x / 15 + 0.5) - 0.5) * 15;
                    line_ = Cover(five, 0.17) * step(a.x, goal + 0.5) * inside;
                    float hash = cfl ? 25.5 : 9.25, one = abs(frac(p.x / 3 + 0.5) - 0.5) * 3; // the hash marks, a yard apart, and the ticks along the sidelines
                    line_ = max(line_, Cover(one, 0.17) * max(Fill(abs(a.y - hash) - 1), Fill(abs(a.y - FW + 2.2) - 1)) * step(a.x, goal));
                    line_ = max(line_, Fill(abs(Box(p, float2(ends + 3, FW + 3))) - 3)); // the white border
                    line_ = max(line_, Cover(a.x - goal, 0.34) * inside);
                    // the numbers: feet from the goal line, in tens of yards
                    float ten = floor((p.x + 15) / 30) * 30, yard = cfl ? (165 - abs(ten)) / 3 : 50 - abs(ten) / 3, n = floor(yard / 10 + 0.5), row = FW - (cfl ? 27 : 30); float s = p.y > 0 ? 1 : -1;
                    if (n > 0.5 && n < 5.6 && !letters) line_ = max(line_, Letters(float2((p.x - ten) * -s / 13 + 0.5, (a.y - row) * -1 / 6.5 + 0.5).xy, float2((n - 1) * 0.2, 0.75), float2(0.2, 0.25), px / float2(13, 6.5)));
                    // the end zones, in the club's colour with its name along them
                    if (a.x > goal && a.x < ends)
                    {
                        half paint = 0.82 + 0.18 * blades; c = _Club.rgb * paint; float side = p.x > 0 ? 1 : -1;
                        half name = Letters(float2(p.y * side / 128 + 0.5, 0.5 - (a.x - (goal + ends) / 2) / (cfl ? 44 : 23)), float2(0, 0.5), float2(1, 0.25), px / float2(128, 23)); c = lerp(c, _Second.rgb, name * 0.95);
                    }
                    c = lerp(half3(0.05, 0.085, 0.045), c, saturate(Fill(Box(p, float2(ends + 6, FW + 6)))));
                    inside = 1;
                }
                else
                {
                    float2 q = p - float2(0, _Home.x); float r = length(q), th = atan2(q.x, q.y) / 0.7853982; // -1 the left line, 1 the right
                    float side = th < 0 ? _Home.w : _Home.y, t = clamp(th, -1, 1), wall = _Home.z - (_Home.z - side) * t * t;
                    float2 e = float2(q.x + q.y, q.y - q.x) * 0.70710678; // along the first base line, along the third
                    float2 m = floor(e / 22); c = grass * (fmod(abs(m.x + m.y), 2) < 0.5 ? 1.15 : 0.9); // mown both ways
                    half3 dirt = half3(0.23, 0.115, 0.06) * (0.85 + 0.3 * blades), track = half3(0.2, 0.12, 0.075) * (0.85 + 0.3 * blades);
                    half skin = Fill(length(q - float2(0, 60.5)) - 95) * Fill(-4 - min(e.x, e.y)) * step(0, q.y); skin *= 1 - Fill(Box(e - 45, float2(41, 41)));
                    float bases = min(min(length(e - float2(90, 0)), length(e - float2(0, 90))), length(e - 90)); skin = max(skin, Fill(bases - 13) * step(-4, min(e.x, e.y))); skin = max(skin, Fill(min(r, length(q - float2(0, 60.5)) + 4) - 13));
                    skin = max(skin, Fill(min(abs(e.y), abs(e.x)) - 2) * step(0, min(e.x, e.y) + 2) * step(max(e.x, e.y), 92)); // the base paths
                    c = lerp(c, dirt, skin);
                    float edge = min(wall - r, 1000); if (abs(th) > 1 || q.y < 0) 
                    {
                        // foul ground: well back round home, then closing in on the pole with the seats (Stadium.Off)
                        float4 f = e.x > e.y ? _Right : _Left; float u = max(e.x, e.y), v = max(0, u - f.x), off = 52 - f.y * (v < 40 ? v * v / 80 : v - 20);
                        edge = u < 0 ? 52 - r : min(off + min(e.x, e.y), (f.z + 4 - u));
                    }
                    c = lerp(c, track, Fill(edge - 14)); if (abs(th) <= 1 && q.y > 0) c = lerp(c, half3(0.075, 0.077, 0.085) * (0.8 + 0.4 * patch_), Fill(edge)); else c = lerp(c, half3(0.075, 0.077, 0.085) * (0.8 + 0.4 * patch_), Fill(edge + 5));
                    line_ = max(Cover(e.y, 0.17) * step(6, e.x), Cover(e.x, 0.17) * step(6, e.y)) * step(r, side);
                    line_ = max(line_, Fill(min(min(Box(e - float2(89.2, 0.8), 0.8), Box(e - float2(0.8, 89.2), 0.8)), min(Box(e - 90, 0.8), Box(q - float2(0, 60.5), float2(1, 0.25))))));
                    float2 bx = float2(abs(q.x) - 4.2, q.y); line_ = max(line_, Cover(Box(bx, float2(2, 3)), 0.15)); line_ = max(line_, Fill(Box(q + float2(0, 0.7), float2(0.7, 0.7))));
                    inside = 1;
                }
                c *= 0.82 + 0.36 * patch_; c *= 0.85 + 0.3 * blades;
                c = lerp(c, white, line_ * (0.8 + 0.2 * blades));

                // the snow: where it hasn't been cleared, thinner out on the field and drifted at its edges
                float drift = RigGrain(p * 0.028 + 7) * 0.55 + RigGrain(p * 0.09) * 0.3 + RigGrain(p * 0.7) * 0.15; half deep = _RigFlood.y, lies = deep < 0.02 ? 0 : smoothstep(0.98 - deep, 1.12 - deep, drift + 0.12);
                lies *= smoothstep(26, 40, d + 10 * RigGrain(p * 0.1)); lies = max(lies, deep > 0.02 ? 0.12 * RigGrain(p * 2.2) * deep : 0); lies = lies * smoothstep(0.1, 0.55, lies + 0.75 * RigGrain(p * 1.7) - 0.35 * RigGrain(p * 6) * saturate(1.4 - px * 2)); half dents = saturate(RigGrain(p * 0.8) * 1.2 - 0.3) * lies;
                c = lerp(c, half3(0.78, 0.82, 0.88) * (0.95 - 0.1 * dents), lies);

                // the event's name on the grass behind the benches, painted in the club's colours
                if (letters)
                {
                    half t1 = Letters(float2(p.x / 170 + 0.5, (p.y - 63.5) / 15), float2(0, 0.25), float2(1, 0.25), px / float2(170, 15)), rim = Fill(Box(p - float2(0, 71), float2(88, 9)) - 1);
                    c = lerp(c, lerp(white, c, 0.12), rim * 0.94); c = lerp(c, _Club.rgb, t1 * 0.96); c = lerp(c, _Club.rgb, Fill(abs(Box(p - float2(0, 71), float2(88, 9))) - 0.45));
                }

                // the deck: white panels, a club-coloured band at its edge, and the rubber path round the boards
                float bench = Box(p - float2(0, 50), float2(38, 9)), box = Box(p + float2(0, 49), float2(20, 8)), deck = min(min(d - 15, bench), box);
                float2 g = p / float2(8, 4); half seam = max(Cover(abs(frac(g.x) - 0.5) * 8 - 4, 0.05), Cover(abs(frac(g.y) - 0.5) * 4 - 2, 0.05));
                half3 boards = half3(0.62, 0.65, 0.68) * (1 - 0.35 * seam) * (0.93 + 0.1 * RigGrain(floor(g) * 3.7)); boards = lerp(boards, half3(0.05, 0.05, 0.055), Fill(d - 4)); // (rubber mats to walk on in skates)
                boards = lerp(boards, half3(0.8, 0.84, 0.9), deep * 0.6 * smoothstep(0.35, 0.8, RigGrain(p * 0.35)) * step(4, d));
                c = lerp(c, _Club.rgb, Fill(deck - 1.6)); c = lerp(c, boards, Fill(deck));
                // the lots outside
                half out_ = Fill(-Box(p, _Bounds.xy + 60)); if (_Bounds.x > 0) { half3 lot = half3(0.07, 0.072, 0.08) * (0.8 + 0.4 * patch_); lot = lerp(lot, white * 0.5, Cover(abs(frac(p.x / 9) - 0.5) * 9 - 4.5, 0.2) * step(0.5, frac(p.y / 64)) * 0.5); c = lerp(c, lerp(lot, half3(0.7, 0.74, 0.8), saturate(deep * (0.4 + drift))), out_); }

                // a soft dark edge where the boards stand
                half shade = 1 - 0.45 * saturate(1 - d / 3.5);
                half3 light = RigLight(i.w, half3(0, 1, 0), _WorldSpaceLightPos0.xyz, 1);
                return half4(min(max(RigAir(i.w, c * light * shade), 0), 6), 1);
            }
            ENDCG
        }
    }
}
