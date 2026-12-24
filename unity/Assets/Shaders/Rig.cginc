// The arena's light, in one place: every lit surface (Lit, Kit, Crowd) works out the whole rig here, once, instead of being
// drawn again for each lamp. An arena is lit by a wide grid of lamps straight over the ice, so there are three parts: the rig
// itself (the one real light, "Key": it casts the shadows), the soft light of all those lamps from above, and what the white
// ice throws back up. Past the glass the rig fades and the house takes over: dim, coming from the ice side.
// Scripts/Rig.cs sets the numbers.
#ifndef NHL_RIG_INCLUDED
#define NHL_RIG_INCLUDED
#include "UnityCG.cginc"
#include "UnityStandardUtils.cginc"

half4 _RigKey, _RigSky, _RigIce, _RigHouse; // colours, in linear light
float4 _RigGlow; half4 _RigGlowColor; // the goal light: where it is and how far it reaches (w), and its colour
float _RigGlowOn; // 1 while it's lit
float4 _RigGlowWay; // which way it's shining as it turns (x, z), and how much of it goes that way (w: 0, the same all round)
half _RigDown; // 1: the house lights are down for a goal (Scripts/GoalMoment.cs)
float _RigSpots; // how many spotlights are on: 0 but for a goal, or 6
float4 _SpotAt[6], _SpotTo[6]; half4 _SpotColor[6]; // the spotlights then: where each hangs, where it points (w: the cosine at its edge), its colour

// Outdoors (Scripts/Outside.cs): the key is the sun or the floodlights, the sky lights everything from above, and there's weather in the air.
float _RigOpen;      // 1 in a stadium
float4 _RigFlood;    // x: how much of the light is left far from the rink (1 by day), y: the snow lying about (0 to 1), z: how wet the ice end of things is, w: a shine on the lit side of far things
half4 _RigAir;       // the colour of the air a long way off, and how thick it is (per foot)
float4 _RigShade;    // the near stands' shadow on a sunny day: where their top edge is (z) and how high; the same for the end the sun is at (x, height); 0: none

half _MirrorOn; // 1 while the ice's mirror picture is being drawn (Scripts/IceMirror.cs)

/// How far outside the boards a point is, in feet (0 over the ice).
float RigOutside(float3 w)
{
    float2 q = abs(w.xz) - float2(72, 14.5); // the rink: 200 x 85 with 28 ft corners
    return max(0, length(max(q, 0)) + min(max(q.x, q.y), 0) - 28);
}

/// The spotlights of a goal, all six.
half3 RigSpots(float3 w, half3 n)
{
    half3 c = 0;
    // (a loop that runs no times, not an `if`: a browser may work out both sides of an `if`, and none are lit nearly all the time)
    [loop] for (int i = 0; i < (int)_RigSpots; i++)
    {
        float3 d = w - _SpotAt[i].xyz; d /= max(length(d), 0.01); float edge = _SpotTo[i].w;
        half on = smoothstep(edge, lerp(edge, 1, 0.85), dot(d, _SpotTo[i].xyz));
        c += _SpotColor[i].rgb * (on * saturate(0.35 - 0.65 * dot(n, d)));
    }
    return c;
}

/// What the air between here and w does to a colour.
half3 RigAir(float3 w, half3 c) { return lerp(c, _RigAir.rgb, 1 - exp(-distance(w, _WorldSpaceCameraPos) * _RigAir.w)); }

float RigGrain(float2 p) { float2 i = floor(p), f = frac(p); f = f * f * (3 - 2 * f); float4 h = frac(sin(float4(dot(i, float2(127.1, 311.7)), dot(i + float2(1, 0), float2(127.1, 311.7)), dot(i + float2(0, 1), float2(127.1, 311.7)), dot(i + 1, float2(127.1, 311.7)))) * 43758.5453); return lerp(lerp(h.x, h.y, f.x), lerp(h.z, h.w, f.x), f.y); }

/// Snow lying on whatever faces up.
half3 RigSnow(float3 w, half3 n, half3 c, half much)
{
    half deep = _RigFlood.y * much; if (deep < 0.01) return c;
    half on = smoothstep(1 - deep, 1.25 - deep, saturate(n.y) * (0.55 + 0.45 * RigGrain(w.xz * 0.9) + 0.25 * RigGrain(w.xz * 0.17 + w.y)));
    return lerp(c, half3(0.8, 0.84, 0.9), on);
}

/// Outdoors: the light falling on a surface facing n at w, d feet outside the boards.
half3 RigOpen(float3 w, half3 n, half3 keyDir, half shadow, float d)
{
    half up = n.y * 0.5 + 0.5, lit = saturate(dot(n, keyDir)) * shadow;
    // what's behind the near stands, seen from the sun, is in their shade
    if (_RigShade.y > 0) { float run = (w.z - _RigShade.x) / max(-keyDir.z, 0.02); lit *= run > 0 ? smoothstep(-5, 5, w.y + run * keyDir.y - _RigShade.y) : 1; }
    if (_RigShade.w > 0) { float run = (w.x - _RigShade.z) * sign(-_RigShade.z) / max(abs(keyDir.x), 0.02); lit *= run > 0 ? smoothstep(-5, 5, w.y + run * keyDir.y - _RigShade.w) : 1; }
    half near = lerp(1, _RigFlood.x, smoothstep(10, 210, d)), high = lerp(1, _RigFlood.x, smoothstep(60, 170, w.y));
    half3 c = _RigKey.rgb * (lit * near * high) + _RigSky.rgb * ((0.25 + 0.75 * up) * lerp(1, near, 0.75) * lerp(1, high, 0.6));
    c += _RigIce.rgb * ((1 - up) * exp(-max(0, w.y) * 0.02) / (1 + d * 0.012)); // back up off the ice and the snow
    // the floodlights on the stands opposite them
    half3 over = normalize(half3(-w.x, 40, -w.z * 1.4) + half3(0, 0.001, 0));
    c += _RigHouse.rgb * ((saturate(dot(n, over)) * 0.75 + 0.25) * saturate(d * 0.04) * high);
    return c;
}

/// The light falling on a surface facing n at w. `shadow` is the key's (1: lit).
half3 RigLight(float3 w, half3 n, half3 keyDir, half shadow)
{
    float d = RigOutside(w);
    half over = 1 - smoothstep(0, 30, d) * 0.94;             // the rig is aimed at the ice, and spills onto the first rows
    over *= 1 - smoothstep(28, 60, w.y);                     // nothing above the lamps' throw but what comes back up
    half up = n.y * 0.5 + 0.5;
    half facing = saturate(dot(n, keyDir));
    half3 c = _RigKey.rgb * (facing * shadow);
    c += _RigSky.rgb * (up * lerp(1, lerp(0.55, 1, shadow), saturate(facing * 1.6))); // (in a shadow some of the soft light is gone too; not on what stands upright, where a shadow's edge is ragged)
    c += _RigIce.rgb * ((1 - up) * exp(-max(0, w.y) * 0.03));
    c *= over;
    // the house: from the bright ice up into the seats
    half3 toIce = normalize(half3(-w.x, 18 - w.y * 0.5, -w.z * 1.6) + half3(0, 0.001, 0));
    half face = saturate(dot(n, toIce) * 0.6 + 0.4);
    [loop] for (int o = 0; o < (int)_RigOpen; o++) c = RigOpen(w, n, keyDir, shadow, d); // (a stadium: none of the above)
    if (_RigOpen < 0.5)
    {
    c += _RigHouse.rgb * (face * saturate(d * 0.05) / (1 + d * 0.006));
    // the roof: what the ice throws up as far as that (nothing on the ice or in the seats is so high and faces down)
    c += _RigIce.rgb * ((1 - up) * 0.3 * smoothstep(45, 95, w.y));
    }
    // the goal light (a loop for the same reason as the spotlights')
    [loop] for (int k = 0; k < (int)_RigGlowOn; k++)
    {
        float3 g = _RigGlow.xyz - w; float gd = max(length(g), 0.01);
        half fall = saturate(1 - gd / max(_RigGlow.w, 0.01)), way = saturate(0.5 - 0.5 * dot(g.xz, _RigGlowWay.xz) / gd); way *= way; way *= way;
        c += _RigGlowColor.rgb * (fall * fall * saturate(dot(n, g / gd) * 0.7 + 0.3) * lerp(1, 0.2 + 1.6 * way, _RigGlowWay.w));
    }
    c += RigSpots(w, n);
    return c;
}

/// What a surface mirrors: the arena's reflection picture, sharper the glossier it is.
half3 RigMirror(float3 w, half3 n, half3 v, half gloss)
{
    float3 r = reflect(-v, n);
    r = BoxProjectedCubemapDirection(r, w, unity_SpecCube0_ProbePosition, unity_SpecCube0_BoxMin, unity_SpecCube0_BoxMax);
    half rough = 1 - gloss;
    half4 e = UNITY_SAMPLE_TEXCUBE_LOD(unity_SpecCube0, r, rough * (1.7 - 0.7 * rough) * 6);
    // (its colour is muted: taken at centre ice, it is nearly all stands, and a red crowd turned blue boards purple)
    half3 c = DecodeHDR(e, unity_SpecCube0_HDR) * (1 - 0.82 * _RigDown); // (the picture was taken with the lights up)
    return lerp(dot(c, half3(0.21, 0.72, 0.07)).xxx, c, 0.3);
}

/// How much of it, for a surface of this gloss seen from this angle (Lazarov's fit).
half3 RigSheen(half3 f0, half gloss, half nv)
{
    half4 r = (1 - gloss) * half4(-1, -0.0275, -0.572, 0.022) + half4(1, 0.0425, 1.04, -0.04);
    half a = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y;
    half2 ab = half2(-1.04, 1.04) * a + r.zw;
    return f0 * ab.x + saturate(ab.y);
}

struct RigOut
{
    fixed3 Albedo; fixed3 Normal; half3 Emission; half Metallic; half Smoothness; half Specular; fixed Alpha;
    half Cloth;    // 1: woven, catching a soft light round its edges
    float3 World;
};

half4 LightingRig(RigOut s, half3 viewDir, half atten)
{
    half3 n = normalize(s.Normal), v = viewDir;
    half nv = saturate(dot(n, v));
    half3 light = RigLight(s.World, n, _WorldSpaceLightPos0.xyz, atten);
    half3 f0 = lerp(half3(0.04, 0.04, 0.04), s.Albedo, s.Metallic);
    half3 c = s.Albedo * (1 - s.Metallic) * light;
    c += s.Cloth * (s.Albedo * 0.2 + 0.05) * light * pow(1 - nv, 3);
    // the lamps' own highlight, then everything else the surface mirrors
    half3 h = normalize(_WorldSpaceLightPos0.xyz + v);
    half pw = exp2(s.Smoothness * 9 + 1);
    half over = 1 - smoothstep(0, 40, RigOutside(s.World));
    c += f0 * _RigKey.rgb * (pow(saturate(dot(n, h)), pw) * (pw + 2) * 0.06 * atten * over * (1 - s.Cloth));
    c += RigMirror(s.World, n, v, s.Smoothness) * RigSheen(f0, s.Smoothness, nv) * ((1 - s.Cloth * 0.8) * (0.25 + 0.75 * over)); // (out in the seats the picture, taken at centre ice, is only a guess)
    // (in the picture the ice mirrors, higher things are fainter: rough ice loses them; everything else is solid)
    half seen = lerp(1, exp(-max(0, s.World.y) * 0.13), _MirrorOn);
    return half4(c * seen, seen);
}
#endif
