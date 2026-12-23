// What the crowd's shaders share: the numbers each fan is drawn with. Scripts/Crowd.cs sets them, and works out which pose he's in
// (Scripts/CrowdMood.cs) once for each fan. Every pose is in a texture (scripts/blender/make_fans.py), so he can go from any of them
// to any other here.
#ifndef NHL_CROWD_INCLUDED
#define NHL_CROWD_INCLUDED
#include "Rig.cginc"
#include "Wear.cginc"

float4 _Skins[12], _Hairs[6], _Pants[5], _Cloth[10];

UNITY_INSTANCING_BUFFER_START(Props)
    UNITY_DEFINE_INSTANCED_PROP(float4, _FanA) // his shirt; w: a number of his own (0 to 1), + 2 for a home fan, + 4 for an away one
    UNITY_DEFINE_INSTANCED_PROP(float4, _FanB) // which face, hair and trousers; w: how light his skin is
    UNITY_DEFINE_INSTANCED_PROP(float4, _FanC) // x: his second colour + 16 * his hat's; y: what he has (bits); z: which body; w: his jersey + 16 * its number
    UNITY_DEFINE_INSTANCED_PROP(float4, _FanP) // his pose, packed: x: a + 32 b, y: c + 32 d, z: s (in 63rds) + 64 q, w: act (in 63rds) + 64 if he's jumping + 128 if he has gone home
UNITY_INSTANCING_BUFFER_END(Props)

float Bit(float bits, float n) { return step(1, fmod(floor(bits / exp2(n) + 0.001), 2)); } // 1 to 7: the parts he has (make_fans.py); 8: mirrored; 9: a club sweater; 10: an open jacket; 11: a beard

// The game camera sees the ice over the fans in the near seats: one whose head would be in front of the ice isn't drawn.
float _Through; // (CameraRig: only while the game camera is on)
bool InTheWay(float3 at)
{
    float3 c = _WorldSpaceCameraPos, h = at + float3(0, 6.2, 0); if (_Through < 0.5 || at.z > 0 || c.y < h.y + 1) return false;
    float2 hit = abs(c.xz + (h.xz - c.xz) * (c.y / (c.y - h.y))) - float2(100.0 - 28.0, 42.5 - 28.0); // where the line over his head meets the ice
    return length(max(hit, 0)) + min(max(hit.x, hit.y), 0) < 29.0;
}

struct FanPose { float a, b, s, c, d, q, act, hop, gone; }; // between a and b by s, then between that and (c to d by q) by act; hop: feet off the floor

FanPose Pose(float4 p, float me)
{
    FanPose o; o.b = floor(p.x / 32); o.a = p.x - o.b * 32; o.d = floor(p.y / 32); o.c = p.y - o.d * 32;
    float q = floor(p.z / 64); o.q = q / 63; o.s = (p.z - q * 64) / 63;
    o.gone = step(128, p.w); float w = p.w - 128 * o.gone, jumps = step(64, w); o.act = (w - 64 * jumps) / 63;
    o.hop = jumps * o.act * 0.13 * max(0, sin(_Time.y * (6.5 + me) + me * 40)); return o;
}
#endif
