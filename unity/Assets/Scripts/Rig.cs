// The numbers for the arena's light (Shaders/Rig.cginc works it out): how bright each part of it is, in linear light, where 1
// on white ice is about as bright as the picture goes. Set for every shader at once.
using UnityEngine;

namespace Nhl3D
{
    public static class Rig
    {
        static readonly int Glow = Shader.PropertyToID("_RigGlow"), GlowColor = Shader.PropertyToID("_RigGlowColor"), GlowWay = Shader.PropertyToID("_RigGlowWay"), DownId = Shader.PropertyToID("_RigDown"), Lit = Shader.PropertyToID("_RigSpots"), GlowOn = Shader.PropertyToID("_RigGlowOn"),
            KeyId = Shader.PropertyToID("_RigKey"), SkyId = Shader.PropertyToID("_RigSky"), IceId = Shader.PropertyToID("_RigIce"), HouseId = Shader.PropertyToID("_RigHouse"),
            SpotAt = Shader.PropertyToID("_SpotAt"), SpotTo = Shader.PropertyToID("_SpotTo"), SpotColor = Shader.PropertyToID("_SpotColor");
        static readonly int Open = Shader.PropertyToID("_RigOpen"), Flood = Shader.PropertyToID("_RigFlood"), Air = Shader.PropertyToID("_RigAir"), Shade = Shader.PropertyToID("_RigShade");
        static readonly Vector4 InKey = new Vector4(0.62f, 0.61f, 0.595f),  // the lamps, straight down: what a shadow takes away
            InSky = new Vector4(0.62f, 0.635f, 0.655f),                    // all of them together, from everywhere above
            InIce = new Vector4(0.5f, 0.53f, 0.57f),                      // back up off the ice
            InHouse = new Vector4(0.62f, 0.62f, 0.66f);                   // the seats
        static Vector4 Key = InKey, Sky = InSky, Ice = InIce, House = InHouse;
        public const int Spots = 6;
        public static bool Outdoor { get; private set; }

        /// A stadium's light instead: the sun or the floodlights, the sky, what the snow and ice throw back, the stands' own; how much of the light is
        /// left far from the rink, the snow lying about and falling, the air's colour and how thick it is, and the near stands' shade.
        public static void Outdoors(Vector4 key, Vector4 sky, Vector4 ice, Vector4 house, float far, float lying, float falling, Color air, float thick, Vector4 shade)
        {
            Outdoor = true; Key = key; Sky = sky; Ice = ice; House = house; Shader.SetGlobalFloat(Open, 1); Shader.SetGlobalVector(Flood, new Vector4(far, lying, falling, 0)); Shader.SetGlobalVector(Air, new Vector4(air.r, air.g, air.b, thick)); Shader.SetGlobalVector(Shade, shade); Down(0f, Color.black);
        }

        public static void Apply()
        {
            Outdoor = false; Key = InKey; Sky = InSky; Ice = InIce; House = InHouse; Shader.SetGlobalFloat(Open, 0); Shader.SetGlobalVector(Flood, new Vector4(1, 0, 0, 0)); Shader.SetGlobalVector(Air, Vector4.zero); Shader.SetGlobalVector(Shade, Vector4.zero);
            Rest();
        }

        /// No goal on: nothing down, no spotlights, no red light.
        public static void Rest()
        {
            Down(0f, Color.black); Aim(new Vector4[Spots], new Vector4[Spots], new Vector4[Spots]);
            GoalGlow(Vector3.zero, 1f, Color.black);
        }

        /// The lights for a goal: `down` 0, the game's own, to 1, nearly out over the ice and the seats in the club's colour (in linear light). `deep`: darker still, for the introductions.
        public static void Down(float down, Color club, float deep = 0f)
        {
            float d = Mathf.Lerp(1f, 0.5f, deep * down);
            Shader.SetGlobalFloat(DownId, down); Shader.SetGlobalFloat(Lit, down > 0.001f ? Spots : 0);
            Shader.SetGlobalVector(KeyId, Key * Mathf.Lerp(1f, 0.24f, down) * d); Shader.SetGlobalVector(SkyId, Sky * Mathf.Lerp(1f, 0.27f, down) * d); Shader.SetGlobalVector(IceId, Ice * Mathf.Lerp(1f, 0.32f, down) * d);
            Shader.SetGlobalVector(HouseId, Vector4.Lerp(House, new Vector4(0.09f + club.r, 0.09f + club.g, 0.1f + club.b) * d, down));
        }

        /// The spotlights: where each one hangs, the way it points (w: the cosine at its edge) and its colour (black: off).
        public static void Aim(Vector4[] at, Vector4[] to, Vector4[] c) { Shader.SetGlobalVectorArray(SpotAt, at); Shader.SetGlobalVectorArray(SpotTo, to); Shader.SetGlobalVectorArray(SpotColor, c); }

        /// The red a goal light throws (black: off), and which way it's shining as it turns (none: all round).
        public static void GoalGlow(Vector3 at, float reach, Color c, Vector3 way = default)
        {
            Shader.SetGlobalFloat(GlowOn, c.r + c.g + c.b > 0.001f ? 1 : 0); Shader.SetGlobalVector(GlowWay, new Vector4(way.x, 0, way.z, way == Vector3.zero ? 0 : 1));
            Shader.SetGlobalVector(Glow, new Vector4(at.x, at.y, at.z, reach));
            Shader.SetGlobalVector(GlowColor, c);
        }
    }
}
