// The goals' netting: a puck that goes in carries on into the twine, which gives, springs back and ripples (Shaders/Mesh.shader), and drops
// to the ice. The game only says the puck is in the net; what it does in there is ours, and picture only. It runs on the game's own time,
// so a replay shows it slowly.
using UnityEngine;

namespace Nhl3D
{
    public class Twine
    {
        const float Line = ArenaBuilder.HL * 0.89f; // the goal line, where the nets stand (Rink.cs builds them)
        static readonly int Hit = Shader.PropertyToID("_Hit"), Way = Shader.PropertyToID("_HitWay");
        readonly Material[] net; // the right goal's netting, then the left's
        readonly Vector3[] was = new Vector3[16]; readonly float[] at = new float[16]; int n; float now; // where the puck has just been
        int stage; Vector3 p, v; float age = 99f, power; int which; Vector3 hit, way; // 1 on its way to the twine, 2 off it

        public bool In => stage > 0;
        public Twine(Material[] net) { this.net = net; }

        public void Snap() { stage = 0; n = 0; age = 99f; Show(); }

        public static bool Inside(Vector3 q) => Mathf.Abs(q.x) > Line + 0.12f && Mathf.Abs(q.x) < Line + 3.4f && Mathf.Abs(q.z) < 3.05f && q.y < 4.1f;

        /// How far back the netting hangs, at a height and a distance from the middle.
        static float Deep(float y, float z) => Mathf.Lerp(3.45f - 0.03f * z * z, 1.72f - 0.035f * z * z, Mathf.Clamp01(y / 4f)) - 0.2f;

        /// The puck where the game has it, once a frame; where to draw it comes back.
        public Vector3 Puck(Vector3 raw, float dt, bool goal)
        {
            now += dt; if (age < 9f) { age += dt; Show(); }
            if (!goal || !Inside(raw)) { stage = 0; was[n % 16] = raw; at[n % 16] = now; n++; return raw; }
            float s = Mathf.Sign(raw.x);
            if (stage == 0)
            {
                // how it was going: over the last tenth of a second or so
                Vector3 from = raw; float t = 0; for (int k = 1; k < Mathf.Min(n, 16); k++) { int i = (n - k) % 16; if (now - at[i] > 0.2f) break; from = was[i]; t = now - at[i]; if (t > 0.09f) break; }
                v = t > 0.004f ? (raw - from) / t : new Vector3(s * 60f, 0, 0); float speed = Mathf.Clamp(v.magnitude, 35f, 120f); if (v.x * s < 12f) v = new Vector3(s * 40f, v.y, v.z); v = v.normalized * speed; v.y = Mathf.Clamp(v.y, -6f, 14f);
                p = raw; p.x = s * Mathf.Min(Mathf.Abs(raw.x), Line + 0.9f); p.y = Mathf.Min(raw.y, 3.6f); stage = 1; if (t <= 0f && n == 0) { stage = 2; v = Vector3.zero; } // (already in there when the picture comes to it)
            }
            float deep = Line + Deep(p.y, p.z);
            if (stage == 1)
            {
                p += v * dt; p.y = Mathf.Clamp(p.y, 0.08f, 3.7f); p.z = Mathf.Clamp(p.z, -2.7f, 2.7f); deep = Line + Deep(p.y, p.z);
                if (Mathf.Abs(p.x) >= deep)
                {
                    p.x = s * deep; which = s > 0 ? 0 : 1; hit = new Vector3(deep - Line, p.y, s * p.z); power = Mathf.Clamp(v.magnitude / 85f, 0.45f, 1.15f); age = 0;
                    way = new Vector3(Mathf.Abs(v.x), v.y * 0.5f, s * v.z).normalized; way = (way + new Vector3(0.6f, 0.12f, 0)).normalized;
                    v = new Vector3(-s * v.magnitude * 0.035f, Mathf.Max(0, v.y) * 0.1f, v.z * 0.08f); stage = 2; Show();
                }
            }
            else if (age < 0.1f && power > 0) { p.x = s * (deep + 0.95f * power * Mathf.Sin(age / 0.1f * Mathf.PI)); } // the twine takes it
            else
            {
                v.y -= 32f * dt; p += v * dt;
                if (p.y < 0.08f) { p.y = 0.08f; v.y = v.y < -5f ? -v.y * 0.22f : 0f; v.x *= 0.6f; v.z *= 0.6f; }
                if (p.y < 0.1f) { v.x *= Mathf.Exp(-1.6f * dt); v.z *= Mathf.Exp(-1.6f * dt); }
                p.x = s * Mathf.Clamp(Mathf.Abs(p.x), Line + 0.4f, Line + Deep(p.y, p.z)); p.z = Mathf.Clamp(p.z, -2.7f, 2.7f);
            }
            return p;
        }

        void Show()
        {
            for (int k = 0; k < 2; k++)
            {
                if (!net[k]) continue; bool on = k == which && age < 2.4f;
                net[k].SetVector(Hit, on ? new Vector4(hit.x, hit.y, hit.z, power) : Vector4.zero); net[k].SetVector(Way, new Vector4(way.x, way.y, way.z, age));
            }
        }
    }
}
