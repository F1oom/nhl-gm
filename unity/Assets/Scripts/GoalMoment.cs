// A goal, as the building tells it. The puck crosses the line and the red light behind that net turns. When it's the home side's, the house
// lights go down with the horn, spotlights in the club's colours sweep the ice and two find the men celebrating, and lamps sparkle round the
// seats; Columbus fires its cannon, San Jose's shark comes down out of the roof, and Tampa's coils spark. The lights are back up before the
// replay. It follows the game's own clock, and it's told nothing: it sees the puck go in and the home men throw up their arms.
// Nothing here flashes the whole picture. For anyone whose system asks for less motion (`Calm`), the lamp only glows, the house lights ease
// halfway down, and nothing sweeps, sparkles or fires.
using System.Collections.Generic;
using UnityEngine;

namespace Nhl3D
{
    public class GoalMoment : MonoBehaviour
    {
        public static bool Calm;
        const float Down = 0.35f, Dark = 0.95f, Up = 4.3f, Over = 5.35f; // seconds from the home side's goal: the lights start down, are down, start back, are back
        class Lamp { public Vector3 at; public Material dome; public Transform mirror, beam; }
        readonly Lamp[] lamps = new Lamp[2]; // the left net's, then the right's
        readonly Transform[] cones = new Transform[Rig.Spots]; readonly Material[] coneMats = new Material[Rig.Spots]; readonly Vector3[] hangs = new Vector3[Rig.Spots], aims = new Vector3[Rig.Spots];
        readonly Vector4[] at = new Vector4[Rig.Spots], to = new Vector4[Rig.Spots], colour = new Vector4[Rig.Spots];
        float lampsOn = Roof.LampGlow; bool open, outdoors, high; int burst; // (open: under the sun)
        Material beamMat, sparkle, roofLamps; MeshRenderer sparks; Color one, two; float turn, sweep, lit = -99f, home = -99f, clockWas; int net = -1, warm = 4; bool was, dark = true; Vector3 party, eyeWas;
        Landmarks.Shows own; Snow snow; bool fired; readonly List<LineRenderer> bolts = new List<LineRenderer>(); float jag;

        /// The show before the game: how far down the lights are for it (0 to 1), and what the two spotlights are on.
        public float pre; public Vector3 preAt; public bool preWide, preStill; float still; // (still: the sweeping ones settle for the anthem)
        /// How far down the house lights are, 0 to 1.
        public float Level { get; private set; }

        /// A club's colour as a light: as bright as it goes, and never so deep that it lights nothing. In linear light.
        static Color Light(Color c)
        {
            Color.RGBToHSV(c, out float h, out float s, out float v); if (v < 0.16f || s < 0.12f) return new Color(0.95f, 0.97f, 1f);
            var l = Color.HSVToRGB(h, Mathf.Min(s, 0.94f), 1f).linear; float g = l.r * 0.3f + l.g * 0.55f + l.b * 0.15f; return l * Mathf.Clamp(0.32f / g, 0.75f, 1.9f);
        }

        /// A cone a foot long and a foot across at its far end, along z; `near` is how wide it starts, as a share of that.
        static Mesh Cone(float near)
        {
            var v = new List<Vector3>(); var n = new List<Vector3>(); var uv = new List<Vector2>(); var tri = new List<int>(); const int N = 28, L = 8;
            for (int i = 0; i <= L; i++) for (int k = 0; k <= N; k++)
            {
                float z = i / (float)L, r = Mathf.Lerp(near, 1f, z), a = k * Mathf.PI * 2 / N; v.Add(new Vector3(Mathf.Cos(a) * r, Mathf.Sin(a) * r, z)); n.Add(new Vector3(Mathf.Cos(a), Mathf.Sin(a), 0)); uv.Add(new Vector2(k / (float)N, z));
                if (i > 0 && k > 0) { int q = v.Count - 1, b = q - N - 1; tri.AddRange(new[] { b - 1, b, q - 1, b, q, q - 1 }); }
            }
            var m = new Mesh(); m.SetVertices(v); m.SetNormals(n); m.SetUVs(0, uv); m.SetTriangles(tri, 0); m.RecalculateBounds(); return m;
        }

        public static GoalMoment Make(Transform world, ArenaBuilder arena, StadiumData setup, Snow snow, Color homeC, Color homeC2)
        {
            var g = new GameObject("GoalMoment").AddComponent<GoalMoment>(); g.transform.SetParent(world, false); g.snow = snow; g.own = arena.shows; g.roofLamps = arena.lamps; g.lampsOn = g.roofLamps.GetFloat("_Glow"); g.outdoors = arena.stadium != null; g.open = g.outdoors && setup.day; g.high = g.outdoors && setup.roof == "open";
            g.one = Light(homeC); g.two = Light(homeC2); if (Mathf.Abs(g.one.r - g.two.r) + Mathf.Abs(g.one.g - g.two.g) + Mathf.Abs(g.one.b - g.two.b) < 0.5f) g.two = new Color(0.95f, 0.97f, 1f);
            // the red lights, on the glass behind each net: a black foot, a chrome ring, the ribbed dome, and the mirror that turns in it
            g.beamMat = Mats.Own("NHL/Beam"); g.beamMat.SetFloat("_Fade", 1.7f); var cone = Cone(0.1f);
            for (int k = 0; k < 2; k++)
            {
                var l = g.lamps[k] = new Lamp { at = arena.rink.lampAt[k], dome = Mats.Own("NHL/Beacon") };
                var foot = new Parts(); Color black = new Color(0.05f, 0.05f, 0.055f), chrome = new Color(0.75f, 0.76f, 0.78f);
                foot.Box(new Vector3(0, 0.12f, 0), new Vector3(0.5f, 0.28f, 1.5f), black, 0.4f).Turned(Vector3.zero, black, 0.45f, 20, (0.2f, 0.78f), (0.62f, 0.72f), (0.66f, 0.6f)).Turned(Vector3.zero, chrome, 0.9f, 24, (0.6f, 0.68f), (0.72f, 0.68f), (0.74f, 0.6f));
                var f = foot.Make("LampFoot", g.transform); f.transform.localPosition = l.at; IceMirror.Show(f);
                var dome = new Parts().Turned(Vector3.zero, Color.red, 0.9f, 28, (0f, 0.6f), (0.62f, 0.56f), (0.8f, 0.5f), (0.92f, 0.38f), (1.0f, 0.2f), (1.02f, 0f)).Make("GoalLight", g.transform, l.dome);
                dome.transform.localPosition = l.at + Vector3.up * 0.72f; IceMirror.Show(dome);
                l.beam = MeshKit.Obj("LampBeam", g.transform, cone, g.beamMat, false).transform; l.beam.localPosition = l.at + Vector3.up * 1.15f; l.beam.localScale = new Vector3(5.5f, 3.4f, 30f); l.beam.gameObject.SetActive(false);
            }
            // the spotlights: four on the walks over the ice, and two over the middle that look for the scorer
            float y = arena.hang - 2.4f; var spot = Cone(0.03f);
            for (int i = 0; i < Rig.Spots; i++)
            {
                g.hangs[i] = i < 4 ? new Vector3((i % 2 * 2 - 1) * 52f, y, (i / 2 * 2 - 1) * 34f) : new Vector3(i == 4 ? -16f : 16f, y, i == 4 ? 40f : -40f); g.coneMats[i] = Mats.Own("NHL/Beam"); g.coneMats[i].SetFloat("_Fade", 0.75f);
                g.cones[i] = MeshKit.Obj("Spot", g.transform, spot, g.coneMats[i], false).transform; if (i < 4 && g.outdoors && setup.roof == "open") g.hangs[i] = arena.stadium.TowerBy(new Vector3((i % 2 * 2 - 1) * 110f, 125f, (i / 2 * 2 - 1) * 215f)); g.cones[i].localPosition = g.hangs[i]; g.cones[i].gameObject.SetActive(false);
            }
            // the sparkle: cameras in the seats and strobes along the walks
            var v = new List<Vector3>(); var q = new List<Vector4>(); var tri = new List<int>(); var rng = new System.Random(7); float U() => (float)rng.NextDouble();
            void Lamp(Vector3 p, float size) { int b = v.Count; float me = U(); for (int k = 0; k < 4; k++) { v.Add(p); q.Add(new Vector4((k & 1) * 2 - 1, (k >> 1) * 2 - 1, size, me)); } tri.AddRange(new[] { b, b + 2, b + 1, b + 2, b + 3, b + 1 }); }
            for (int i = 0; i < 420 && arena.seats.Count > 0; i++) { var s = arena.seats[rng.Next(arena.seats.Count)]; Lamp(s.pos + Vector3.up * 4.6f + s.face * 0.9f, 0.9f); }
            foreach (float s in new[] { -1f, 1f }) for (int i = 0; i < 14; i++) Lamp(new Vector3(-98f + i * 15f, y + 1f, s * 41.5f), 1.7f);
            var m = MeshKit.Build(v, new List<Vector2>(new Vector2[v.Count]), tri); m.SetUVs(0, q); m.bounds = new Bounds(Vector3.zero, new Vector3(500, 300, 400));
            g.sparkle = Mats.Own("NHL/Twinkle"); g.sparkle.SetVector("_One", g.one); g.sparkle.SetVector("_Two", g.two); g.sparks = MeshKit.Obj("Sparkle", g.transform, m, g.sparkle, false).GetComponent<MeshRenderer>(); g.sparks.enabled = false;
            foreach (var c in g.own.coils) for (int i = 0; i < 4; i++)
            {
                var r = new GameObject("Bolt").AddComponent<LineRenderer>(); r.transform.SetParent(g.transform, false); r.material = Mats.Unlit(null, Color.white); r.material.SetColor("_Color", new Color(2.6f, 2.2f, 4.2f, 0.9f)); r.positionCount = 9; r.widthMultiplier = 0.16f; r.enabled = false;
                r.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off; g.bolts.Add(r);
            }
            return g;
        }

        /// A cut: to another match, another angle, or a different moment.
        public void Snap() { was = false; lit = -99f; }

        static float Ease(float a, float b, float x) => Mathf.SmoothStep(0, 1, Mathf.InverseLerp(a, b, x));

        /// Once a frame. `clock`: the show's; `rate`: how fast its picture runs (a replay's is slow); `goal`: the puck's in the net for one; `cheer`: the home men are celebrating, live.
        public void Step(float clock, float rate, Vector3 puck, bool goal, bool replay, bool cheer, Vector3 scorer, float speed, Vector3 eye)
        {
            float dt = Time.deltaTime; if (Mathf.Abs(clock - clockWas) > 3f) { Snap(); home = -99f; } clockWas = clock;
            // the red light: on as the puck crosses the line, for as long as it's in there and a few seconds at least
            bool inside = goal && Twine.Inside(puck); if (inside && !was) { lit = clock; net = puck.x >= 0 ? 1 : 0; } was = inside;
            float since = clock - lit; bool on = net >= 0 && since >= 0 && (since < 5f || inside && since < 9f), first = warm > 0; if (warm > 0) warm--;
            turn += dt * 400f * (replay ? Mathf.Max(rate, 0.35f) : 1f); var way = Quaternion.Euler(0, turn, 0) * Vector3.forward;
            for (int k = 0; k < 2; k++)
            {
                bool here = on && k == net; var l = lamps[k]; if (here && !Calm) l.dome.SetVector("_Way", new Vector4(way.x, 0, way.z, 1)); else l.dome.SetVector("_Way", Vector4.zero);
                l.dome.SetFloat("_On", here ? Ease(-0.02f, 0.12f, since) : 0f); bool beam = here && !Calm; if (l.beam.gameObject.activeSelf != (beam || first)) l.beam.gameObject.SetActive(beam || first);
                l.beam.localRotation = Quaternion.LookRotation(way + Vector3.down * 0.12f);
            }
            beamMat.SetVector("_Color", on ? new Vector4(1.5f, 0.07f, 0.045f) * (1f + 0.8f * Level) : Vector4.zero);
            if (on) Rig.GoalGlow(lamps[net].at + new Vector3(net == 1 ? -2.5f : 2.5f, 1.4f, 0), 36f, new Color(2.6f, 0.16f, 0.1f), Calm ? Vector3.zero : way); else Rig.GoalGlow(Vector3.zero, 1f, Color.black);

            // the home side's moment (not when the game is running so fast that it would all be a blink)
            if (cheer && !replay && speed <= 4f && clock - home > 12f) { home = clock; fired = false; party = scorer; sweep = 0; }
            float e = replay ? 99f : clock - home, level = e < 0 || e > Over ? 0 : Ease(Down, Dark, e) * (1 - Ease(Up, Over, e)); bool before = pre > 0.001f && !replay; if (before) { level = pre; e = 99f; party = scorer = preAt; } if (open) level = 0; Level = level; if (Calm) level *= 0.5f; // (nobody turns the sun down)
            if (level > 0) party = Vector3.Lerp(party, scorer, 1f - Mathf.Exp(-dt * 5f));
            // the two on the scorer hang where they light his face for whichever camera is on: they move when the picture cuts
            if ((eye - eyeWas).sqrMagnitude > 200f) for (int i = 4; i < Rig.Spots; i++) { var s = eye - party; s.y = 0; s = Quaternion.Euler(0, i == 4 ? -38f : 38f, 0) * s.normalized * 40f; hangs[i] = new Vector3(Mathf.Clamp(party.x + s.x, -98f, 98f), hangs[i].y, Mathf.Clamp(party.z + s.z, -42f, 42f)); if (high) hangs[i] = new Vector3(party.x + s.x * 4.5f, 150f, party.z + s.z * 4.5f); cones[i].localPosition = hangs[i]; }
            eyeWas = eye;
            if (level > 0 || dark)
            {
                float swell = Calm ? 0.8f : 0.8f + 0.2f * Mathf.Sin(sweep * 4.2f); // the seats, washed in the club's colour, breathing slowly
                Rig.Down(level, one * ((before ? 0.16f : 0.3f) * swell), before ? 1f : 0f); roofLamps.SetFloat("_Glow", Mathf.Lerp(lampsOn, 0.22f, level)); Spots(level, first); dark = level > 0;
            }
            else if (first || cones[0].gameObject.activeSelf) Spots(0, first);
            sweep += dt;
            bool sparkling = level > 0.05f && !Calm && !before; sparks.enabled = sparkling || first; if (sparks.enabled) { sparkle.SetFloat("_On", sparkling ? 5f * level : 0f); sparkle.SetFloat("_T", sweep); }
            Own(e, level);
        }

        void Spots(float level, bool first)
        {
            still = Mathf.MoveTowards(still, pre > 0.001f && preStill ? 1f : 0f, Time.deltaTime / 2f);
            for (int i = 0; i < Rig.Spots; i++)
            {
                Vector3 aim; float t = sweep;
                if (i >= 4) aim = party + (pre > 0.001f && preWide ? new Vector3(0, 2f, i == 4 ? -7f : 7f) : new Vector3(i == 4 ? -1.5f : 1.5f, 2f, 0));
                else if (Calm) aim = new Vector3(hangs[i].x * 0.7f, 0, hangs[i].z * 0.4f);
                else { float g = t * 1.25f * (i % 2 == 0 ? 1f : -1f) + i * 1.7f; aim = new Vector3(Mathf.Clamp(hangs[i].x * 0.55f, -60f, 60f) + Mathf.Cos(g) * 44f, 0, Mathf.Sin(g * 1.31f) * 46f); aim.y = Mathf.Max(0, Mathf.Abs(aim.z) - 42f) * 0.6f; }
                if (i < 4 && still > 0f && !Calm) aim = Vector3.Lerp(aim, new Vector3(i % 2 == 0 ? -25f : 25f, 0f, i < 2 ? -7f : 7f), still);
                aims[i] = aim; var d = aim - hangs[i]; float far = d.magnitude, wide = i >= 4 ? 7.5f : 9f; d /= far;
                var c = i >= 4 ? new Color(1f, 0.98f, 0.94f) * (pre > 0.001f ? 0.8f : 0.62f) : (i == 1 || i == 2 ? two : one) * 1.35f; c *= level;
                at[i] = hangs[i]; to[i] = new Vector4(d.x, d.y, d.z, far / Mathf.Sqrt(far * far + wide * wide)); colour[i] = c;
                bool on = level > 0.01f || first; if (cones[i].gameObject.activeSelf != on) cones[i].gameObject.SetActive(on); if (!on) continue;
                cones[i].localRotation = Quaternion.LookRotation(d); cones[i].localScale = new Vector3(wide, wide, far * 1.02f); coneMats[i].SetVector("_Color", (Vector4)c * (i >= 4 ? 0.13f : 0.26f));
            }
            Rig.Aim(at, to, colour);
        }

        /// What only this building does.
        void Own(float e, float level)
        {
            if (own.shark) own.shark.localPosition = new Vector3(0, -own.drop * (Calm ? 0 : Ease(0.3f, 1.7f, e) * (1 - Ease(3.6f, 5.8f, e))), 0);
            if (own.shark && !Calm && e > 1.6f && e < 3.8f && Random.value < Time.deltaTime * 26f) { var f = own.mouthWay; snow.Smoke(own.mouth + Vector3.down * own.drop + Random.insideUnitSphere * 1.6f, f * Random.Range(9f, 17f) + Random.insideUnitSphere * 3f, Random.Range(1f, 1.9f), 0.32f, Random.Range(1f, 1.8f), false); }
            if (own.gun != Vector3.zero && !fired && !Calm && e > 0.55f && e < 1.5f)
            {
                fired = true; var d = own.gunWay;
                for (int i = 0; i < 90; i++) { float u = Random.value; snow.Smoke(own.gun + d * (u * 1.5f) + Random.insideUnitSphere * 0.5f, d * Random.Range(4f, 52f) * (0.35f + u) + Random.insideUnitSphere * (4f + 10f * u) + Vector3.up * 2f, Random.Range(0.6f, 1.9f), Random.Range(0.14f, 0.38f), Random.Range(1.8f, 4.4f), i > 60); }
            }
            // outdoors: jets of fire at the corners of the deck, one pair after another
            if (outdoors && !Calm && e > 0.3f && e < 5f)
            {
                int now = (int)((e - 0.3f) / 0.55f); if (now != burst || e < 0.35f && burst != 0) { burst = now; if (now < 8) foreach (float s in new[] { -1f, 1f }) { var at = new Vector3(s * (now % 2 == 0 ? 112f : 60f), 0.5f, 66f); for (int i = 0; i < 70; i++) { float u = Random.value; snow.Flame(at + Vector3.up * u * 2f, new Vector3(Random.Range(-3f, 3f), 8f + 66f * u, Random.Range(-3f, 3f)), Mathf.Lerp(2.4f, 1.1f, u) * Random.Range(0.7f, 1.3f), Random.Range(0.35f, 0.95f)); } } }
            }
            else burst = -1;
            if (bolts.Count == 0) return;
            bool on = level > 0.4f && !Calm; jag -= Time.deltaTime; bool again = jag <= 0; if (again) jag = 0.09f;
            for (int i = 0; i < bolts.Count; i++)
            {
                var b = bolts[i]; b.enabled = on && (i * 7 + (int)(sweep * 2.4f)) % 3 != 0; if (!b.enabled || !again) continue;
                var c = own.coils[i / 4]; float g = i * 1.571f + Mathf.Floor(sweep * 2.4f) * 2.1f; var o = new Vector3(Mathf.Cos(g), 0, Mathf.Sin(g)); Vector3 s = c + o * 3.4f, t = c + o * 14f + Vector3.down * (3f + 5f * Mathf.Repeat(g * 0.37f, 1f));
                for (int k = 0; k < 9; k++) { float u = k / 8f; b.SetPosition(k, Vector3.Lerp(s, t, u) + Random.insideUnitSphere * (1.5f * Mathf.Sin(u * Mathf.PI) + 0.15f)); }
            }
        }

        void OnDestroy() { Rig.Rest(); foreach (var l in lamps) if (l != null) Destroy(l.dome); foreach (var m in coneMats) Destroy(m); Destroy(beamMat); Destroy(sparkle); }
    }
}
