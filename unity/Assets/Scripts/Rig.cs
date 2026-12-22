// The numbers for the arena's light (Shaders/Rig.cginc works it out): how bright each part of it is, in linear light, where 1
// on white ice is about as bright as the picture goes. Set for every shader at once.
using UnityEngine;

namespace Nhl3D
{
    public static class Rig
    {
        static readonly int Glow = Shader.PropertyToID("_RigGlow"), GlowColor = Shader.PropertyToID("_RigGlowColor");

        public static void Apply()
        {
            Shader.SetGlobalVector("_RigKey", new Vector4(0.62f, 0.61f, 0.595f));      // the lamps, straight down: what a shadow takes away
            Shader.SetGlobalVector("_RigSky", new Vector4(0.62f, 0.635f, 0.655f));     // all of them together, from everywhere above
            Shader.SetGlobalVector("_RigIce", new Vector4(0.5f, 0.53f, 0.57f));     // back up off the ice
            Shader.SetGlobalVector("_RigHouse", new Vector4(0.62f, 0.62f, 0.66f));    // the seats
            GoalGlow(Vector3.zero, 1f, Color.black);
        }

        /// The red a goal light throws (black: off).
        public static void GoalGlow(Vector3 at, float reach, Color c)
        {
            Shader.SetGlobalVector(Glow, new Vector4(at.x, at.y, at.z, reach));
            Shader.SetGlobalVector(GlowColor, c);
        }
    }
}
