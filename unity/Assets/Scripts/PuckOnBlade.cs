// Where the puck is drawn. The timeline keeps a carried puck a set distance ahead of the man who has it; on screen it
// belongs on the blade of his stick. So while a skater carries it, it's drawn where his blade has it, and when he gets it
// or lets it go the small difference dies away in a tenth of a second or two. Only the picture changes: nothing in the
// game reads this.
using UnityEngine;

namespace Nhl3D
{
    public class PuckOnBlade
    {
        Vector3 gap, gapV, drawn, lastRaw; ModelSkater had; bool begun;

        /// (a replay starts or ends, a seek: nothing carries over)
        public void Snap() { begun = false; }

        /// Call it once a frame after everyone is posed: the timeline's puck, and the man who has it (or none).
        public Vector3 Place(Vector3 raw, ModelSkater carrier, float dt)
        {
            if (carrier && carrier.goalie && !carrier.Holding) carrier = null; // a goalie's puck is under his pads, unless it's in his glove
            var at = carrier ? carrier.PuckSpot : raw;
            if (!begun || (raw - lastRaw).magnitude > 15f) { begun = true; gap = gapV = Vector3.zero; had = carrier; }
            else if (carrier != had) { gap = drawn - at; gapV = Vector3.zero; had = carrier; }
            const float w = 20f;
            float e = Mathf.Exp(-w * dt);
            var v = gapV + gap * w;
            gapV = (gapV - v * (w * dt)) * e;
            gap = (gap + v * dt) * e;
            lastRaw = raw;
            drawn = at + gap;
            return drawn;
        }
    }
}
