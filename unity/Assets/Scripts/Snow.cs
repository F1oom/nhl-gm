// The snow: what skates throw up when a man stops hard or digs in, and a cannon's smoke. The players ask for spray through a particle
// system (ModelSkater.Spray) that nobody sees; each particle they ask for becomes a handful of fine flecks and a little powder here. A
// fleck is worked out once, as it's thrown: Shaders/Snow.shader flies it, lands it and lets it lie. It all runs on the game's own time,
// so a slow-motion replay has slow snow and a pause stops it in the air.
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace Nhl3D
{
    public class Snow : MonoBehaviour
    {
        const int Max = 8000; // flecks in the air or lying about: the oldest makes way
        struct Corner { public Vector3 from, v; public Vector4 a, b, c; }
        readonly Corner[] all = new Corner[Max * 4];
        Mesh mesh; int next, first = -1, count; float now, till; MeshRenderer show;
        ParticleSystem asks; readonly ParticleSystem.Particle[] asked = new ParticleSystem.Particle[256]; float owed, dt;
        static readonly int NowId = Shader.PropertyToID("_SnowNow");

        public static Snow Make(Transform parent)
        {
            var s = MeshKit.Obj("Snow", parent, null, Mats.Own("NHL/Snow"), false).AddComponent<Snow>(); s.show = s.GetComponent<MeshRenderer>(); s.show.receiveShadows = false;
            var m = s.mesh = new Mesh { indexFormat = IndexFormat.UInt32 }; m.MarkDynamic();
            m.SetVertexBufferParams(Max * 4, new VertexAttributeDescriptor(VertexAttribute.Position), new VertexAttributeDescriptor(VertexAttribute.Normal), new VertexAttributeDescriptor(VertexAttribute.TexCoord0, VertexAttributeFormat.Float32, 4),
                new VertexAttributeDescriptor(VertexAttribute.TexCoord1, VertexAttributeFormat.Float32, 4), new VertexAttributeDescriptor(VertexAttribute.TexCoord2, VertexAttributeFormat.Float32, 4));
            for (int i = 0; i < s.all.Length; i++) s.all[i].b = new Vector4(-99f, 0, 0, 0);
            m.SetVertexBufferData(s.all, 0, 0, s.all.Length);
            var tri = new int[Max * 6]; for (int i = 0; i < Max; i++) { int q = i * 4, k = i * 6; tri[k] = q; tri[k + 1] = q + 2; tri[k + 2] = q + 1; tri[k + 3] = q + 2; tri[k + 4] = q + 3; tri[k + 5] = q + 1; }
            m.SetIndexBufferParams(tri.Length, IndexFormat.UInt32); m.SetIndexBufferData(tri, 0, 0, tri.Length); m.subMeshCount = 1;
            m.SetSubMesh(0, new SubMeshDescriptor(0, tri.Length), MeshUpdateFlags.DontRecalculateBounds); m.bounds = new Bounds(Vector3.zero, new Vector3(400, 200, 300));
            s.GetComponent<MeshFilter>().sharedMesh = m;
            // what the players ask through
            var ps = s.asks = new GameObject("SprayAsked").AddComponent<ParticleSystem>(); ps.transform.SetParent(s.transform, false); ps.Stop();
            var main = ps.main; main.loop = false; main.playOnAwake = false; main.maxParticles = 256; main.simulationSpace = ParticleSystemSimulationSpace.World;
            var emission = ps.emission; emission.enabled = false; var shape = ps.shape; shape.enabled = false; ps.GetComponent<ParticleSystemRenderer>().enabled = false; ps.Play();
            ModelSkater.Spray = ps;
            return s;
        }

        /// The game time that passed this frame. (Once a frame, before the men move.)
        public void Step(float gameDt) { dt = Mathf.Min(gameDt, 0.25f); now += dt; if (now > 2000f) Restart(); }
        void Restart() { now = 0; till = 0; for (int i = 0; i < all.Length; i++) all[i].b = new Vector4(-99f, 0, 0, 0); mesh.SetVertexBufferData(all, 0, 0, all.Length); }
        /// A cut to or from a replay: nothing in the air comes along.
        public void Clear() { now += 100f; till = 0; }

        const float G = 27f;
        void Add(Vector3 from, Vector3 v, float size, float solid, float life, float grow, float kind, float drag, float falls)
        {
            // when it lands: its height is solved for once, here
            float lands = 99f;
            if (kind < 0.5f)
            {
                float lo = 0, hi = 3f; float High(float t) { float s = (1 - Mathf.Exp(-drag * t)) / drag; return from.y + v.y * s + falls * (s - t) / drag; }
                for (int i = 0; i < 12; i++) { float mid = (lo + hi) / 2; if (High(mid) > 0.05f) lo = mid; else hi = mid; }
                lands = hi; life += lands;
            }
            float me = Random.value; int q = next * 4;
            for (int k = 0; k < 4; k++) all[q + k] = new Corner { from = from, v = v, a = new Vector4((k & 1) * 2 - 1, (k >> 1) * 2 - 1, size, me), b = new Vector4(now, life, grow, kind), c = new Vector4(lands, solid, drag, falls) };
            if (first < 0) first = next; count++; next = (next + 1) % Max; till = Mathf.Max(till, now + life);
        }

        public void Fleck(Vector3 from, Vector3 v) => Add(from, v, 0.011f + 0.026f * Random.value * Random.value, Random.Range(0.65f, 1f), Random.Range(3f, 7f), 0, 0, Random.Range(1.2f, 2.6f), G);
        public void Puff(Vector3 from, Vector3 v, float size, float solid, float life) => Add(from, v, size, solid, life, 1.7f, 1, 3.4f, 2.4f);
        /// Gun smoke: it rolls out, hangs and thins. `hot`: lit from inside as it leaves.
        public void Smoke(Vector3 from, Vector3 v, float size, float solid, float life, bool hot) => Add(from, v, size, solid, life, 2.6f, hot ? 3 : 2, 1.9f, -0.7f);

        /// A lick of fire.
        public void Flame(Vector3 from, Vector3 v, float size, float life) => Add(from, v, size, 0.8f, life, 0.9f, 4, 1.7f, 3f);

        /// Blades cutting ice (a hard turn, a push off): a few flecks low to the ice, thrown the way he's sliding. `hard` 0 to 1.
        public void Carve(Vector2 at, Vector2 vel, Vector2 push, float hard)
        {
            owed += hard * dt * 150f;
            for (; owed >= 1f; owed--)
            {
                var side = Random.insideUnitSphere; var v = new Vector3(vel.x * 0.35f - push.x * Random.Range(2f, 7f), Random.Range(0.8f, 3.2f), vel.y * 0.35f - push.y * Random.Range(2f, 7f)) + side * 1.4f;
                Fleck(new Vector3(at.x, 0.06f, at.y) + new Vector3(side.x, 0, side.z) * 0.5f, v);
            }
        }

        /// A stick or a puck knocking a little snow off the ice.
        public void Chip(Vector3 at, Vector3 way, int n) { for (int i = 0; i < n; i++) Fleck(new Vector3(at.x, 0.06f, at.z) + Random.insideUnitSphere * 0.15f, way * Random.Range(2f, 14f) + Vector3.up * Random.Range(1f, 4.5f) + Random.insideUnitSphere * 2f); }

        void LateUpdate()
        {
            // what the players asked for this frame: the same amount of snow a second whatever the frame rate, or how slow the replay
            int n = asks.GetParticles(asked);
            if (n > 0)
            {
                asks.Clear(); float each = dt * 60f * 13f;
                for (int i = 0; i < n; i++)
                {
                    var p = asked[i]; var v = p.velocity; var flat = new Vector3(v.x, 0, v.z); float many = each + Random.value;
                    for (int k = 1; k <= many; k++)
                    {
                        // a sheet that starts at the blades: most of it low and forward, the finest thrown highest
                        float u = Random.value, lift = u * u; var spread = Random.insideUnitSphere;
                        Fleck(new Vector3(p.position.x, 0.07f, p.position.z) + new Vector3(spread.x, 0, spread.z) * 0.35f, flat * Random.Range(0.45f, 1.25f) + Vector3.up * (1.2f + lift * 9.5f) + spread * 1.6f);
                    }
                    if (Random.value < dt * 60f * 0.8f) Puff(new Vector3(p.position.x, 0.25f, p.position.z), flat * Random.Range(0.5f, 0.95f) + Vector3.up * Random.Range(1.5f, 4.5f), Random.Range(0.25f, 0.62f), Random.Range(0.3f, 0.6f), Random.Range(0.45f, 1f));
                }
            }
            if (count > 0)
            {
                if (count >= Max) mesh.SetVertexBufferData(all, 0, 0, all.Length, 0, Quiet);
                else { int end = first + count, a = Mathf.Min(end, Max) - first; mesh.SetVertexBufferData(all, first * 4, first * 4, a * 4, 0, Quiet); if (end > Max) mesh.SetVertexBufferData(all, 0, 0, (end - Max) * 4, 0, Quiet); }
                first = -1; count = 0;
            }
            Shader.SetGlobalFloat(NowId, now); if (warm > 0) warm--; show.enabled = now < till || warm > 0;
        }
        int warm = 4; // (drawn, with nothing in it, as the match loads: the browser builds a shader the first time it's used)
        const MeshUpdateFlags Quiet = MeshUpdateFlags.DontRecalculateBounds | MeshUpdateFlags.DontValidateIndices | MeshUpdateFlags.DontNotifyMeshUsers;
        void OnDestroy() { if (mesh) Destroy(mesh); }
    }
}
