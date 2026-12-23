// Renders a player through a shot to a contact sheet, to check the animations without the web build:
//   Unity.exe -batchmode -quit -projectPath unity -executeMethod Nhl3D.PoseRender.Run -logFile Logs/poses.log
// (not -nographics: it renders). Writes unity/Logs/poses.png: a wrist shot and a slap shot, frame by frame,
// from the side and from in front.
// Nhl3D.PoseRender.Sheets renders any animation as a contact sheet: twelve frames, each from the side and from in front.
//   Unity.exe -batchmode -quit -projectPath unity -executeMethod Nhl3D.PoseRender.Sheets -logFile unity/Logs/sheets.log -sheets wrist,slap -tag before
// (-sheets: names from Scenes() below, or clips of real plays by file name; all of them if it's left out. -tag: a
// folder of its own, to lay two runs side by side.) Writes unity/Logs/sheets/<tag>/<name>.png and measures.csv: how far
// the skates slide sideways, how much the stick stretches, what passes through what, and how sharply a joint snaps.
// index.html there shows them all. The clips of real plays are unity/Logs/clips/*.json, made by scripts/anim-usage.ts.
// Nhl3D.PoseRender.Lineup writes unity/Logs/lineup.png instead: every body (eight skaters, two goalies, two
// officials) dressed by the game, the head and shoulders from in front and from behind.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using UnityEditor;
using UnityEngine;

using Object = UnityEngine.Object;

namespace Nhl3D
{
    public static class PoseRender
    {
        const int W = 260, H = 300;

        /// Batch mode doesn't re-skin the mesh from the bones, so bake it (as posed) and render that instead.
        static void Baked(ModelSkater s, Camera cam)
        {
            var smr = s.GetComponentInChildren<SkinnedMeshRenderer>();
            var mesh = new Mesh();
            smr.BakeMesh(mesh, true); // in the renderer's space, its own scale baked in
            var go = new GameObject("Baked");
            go.transform.SetParent(smr.transform.parent, false); // so the rig's parents scale and place it as they do the live mesh
            go.transform.localPosition = smr.transform.localPosition; go.transform.localRotation = smr.transform.localRotation;
            go.AddComponent<MeshFilter>().sharedMesh = mesh;
            go.AddComponent<MeshRenderer>().sharedMaterials = smr.sharedMaterials;
            smr.enabled = false;
            cam.Render();
            smr.enabled = true;
            Object.DestroyImmediate(go); Object.DestroyImmediate(mesh);
        }

        /// Every body make_players.py writes, dressed as the game dresses it (the face, the beard and hair in their colours).
        public static void Lineup()
        {
            var cam = new GameObject("Cam").AddComponent<Camera>();
            cam.backgroundColor = new Color(0.82f, 0.86f, 0.9f); cam.clearFlags = CameraClearFlags.SolidColor;
            cam.fieldOfView = 22f;
            var sun = new GameObject("Sun").AddComponent<Light>(); sun.type = LightType.Directional; sun.intensity = 1.2f;
            sun.transform.rotation = Quaternion.Euler(35, -60, 0);
            RenderSettings.ambientLight = new Color(0.6f, 0.6f, 0.65f);
            var font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            var bodies = new (string kind, int count)[] { ("F", 8), ("G", 2), ("ref", 2) };
            int n = 12;
            var sheet = new Texture2D(W * n, H * 2, TextureFormat.RGB24, false);
            var rt = new RenderTexture(W, H, 24); cam.targetTexture = rt;
            var shot = new Texture2D(W, H, TextureFormat.RGB24, false);
            int col = 0;
            foreach (var (kind, count) in bodies)
                for (int k = 0; k < count; k++)
                {
                    int id = 1; while (Mathf.Abs(id * 7919) % count != k) id++; // the id that draws this body (ModelSkater.TryMake)
                    var role = new RoleData { id = id, team = "home", kind = kind, number = 10 + col, name = "Test Player" };
                    var s = ModelSkater.TryMake(null, role, col % 2 == 0, new Color(0.05f, 0.15f, 0.45f), Color.white, font, "TOR");
                    if (s == null) { Debug.LogError("LINEUP: no model for " + kind + " " + k); EditorApplication.Exit(1); return; }
                    for (int i = 0; i < 30; i++) s.Pose(Vector2.zero, 0f, Act.Glide, kind == "F", new Vector3(1.6f, 0.08f, 0f), 1f / 30f);
                    var head = System.Array.Find(s.GetComponentsInChildren<Transform>(), t => t.name == "head").position + Vector3.up * 0.25f; // his head, wherever his height puts it
                    for (int view = 0; view < 2; view++)
                    {
                        // he faces +x: in front from there and a little to his left, then from behind
                        cam.transform.position = head + (view == 0 ? new Vector3(5f, 0.3f, 1.8f) : new Vector3(-5f, 0.5f, -1.5f));
                        cam.transform.LookAt(head + Vector3.down * 0.35f);
                        Baked(s, cam);
                        RenderTexture.active = rt;
                        shot.ReadPixels(new Rect(0, 0, W, H), 0, 0); shot.Apply();
                        RenderTexture.active = null;
                        sheet.SetPixels(col * W, (1 - view) * H, W, H, shot.GetPixels());
                    }
                    Object.DestroyImmediate(s.gameObject);
                    col++;
                }
            sheet.Apply();
            var path = Path.Combine(Directory.GetCurrentDirectory(), "Logs", "lineup.png");
            File.WriteAllBytes(path, sheet.EncodeToPNG());
            Debug.Log("LINEUP written to " + path);
        }

        // --- contact sheets of any animation ------------------------------------------------------

        /// Where a man is and what he's doing at a moment.
        struct Now { public Vector2 pos, vel; public float heading; public int act; public bool has, on, carry, free; public Soon soon; public float slowest; }

        class Man { public RoleData role; public bool home = true; public Func<float, Now> at; public ModelSkater view; public Measure m; }

        /// One animation to render: who's in it, the puck, and the moments shown (t0 to t1; it runs from a little before, to settle).
        class Scene
        {
            public string name, title;
            public float t0, t1, lead = 1.2f, height = 7.4f, facing;
            public Man[] men; public Func<float, Vector3> puck; public int focus, cheer = -1, fall = -1, kneel = -1;
            public Action<float> sample; // a real clip: read the timeline once for everybody
        }

        static Man Mk(string kind, Func<float, Vector2> pos, Func<float, int> act = null, Func<float, bool> has = null, Func<float, float> heading = null, bool home = true, int id = 3, Func<float, Vector3> puck = null)
        {
            var man = new Man { home = home, role = new RoleData { id = id, team = kind == "ref" || kind == "lines" ? "ref" : home ? "home" : "away", kind = kind, number = 10 + id, name = "Test Player" } };
            man.at = t =>
            {
                const float e = 0.05f;
                var p = pos(t); var v = (pos(t + e) - pos(t - e)) / (2f * e);
                // he faces where he's going; standing, the puck (as the position layer has it)
                float h = heading != null ? heading(t) : v.magnitude > 3f ? Mathf.Atan2(v.y, v.x) * Mathf.Rad2Deg : puck != null ? Mathf.Atan2(puck(t).z - p.y, puck(t).x - p.x) * Mathf.Rad2Deg : 0f;
                return new Now { pos = p, vel = v, heading = h, act = act != null ? act(t) : v.magnitude > 6f ? Act.Skate : Act.Glide, has = has != null && has(t), carry = has != null && has(t), free = !(has != null && has(t)), on = true };
            };
            return man;
        }

        /// What a staged man has coming (a real clip's timeline knows).
        static Soon Next(Man m, Func<float, Vector3> puck, float t)
        {
            var s = new Soon(); var now = m.at(t);
            for (float u = -0.6f; now.act == Act.Faceoff && u < 1.4f; u += 0.02f) { Vector3 a = puck(t + u), b = puck(t + u + 0.05f) - a; if (a.y > 0.2f || new Vector2(b.x, b.z).magnitude < 0.5f) continue; s.drawing = true; s.drawIn = u; s.drawDir = b.normalized; break; }
            float best = 4.5f;
            for (float u = -0.7f; now.act == Act.Tip && u < 0.9f; u += 0.1f)
            {
                Vector3 From(float at) { var him = m.at(at).pos; return puck(at) - new Vector3(him.x, 0f, him.y); }
                if (s.Tip(From(t + u), From(t + u + 0.1f), m.at(t + u).heading, ref best, out float k)) s.tipIn = u + 0.1f * k;
            }
            for (float u = -0.1f; now.act == Act.Slap && u < 1.1f; u += 0.02f)
            {
                var p = m.at(t + u).pos; var a = puck(t + u); var b = puck(t + u + 0.05f); var him = new Vector3(p.x, 0f, p.y);
                if ((b - a).magnitude < 2.5f || (b - him).magnitude < (a - him).magnitude + 0.8f || (a - him).magnitude > 6f) continue;
                s.shooting = true; s.shotIn = Mathf.Max(0f, u); s.shotAim = m.at(t + u).heading; var from = puck(t + u - 0.45f) - him; from.y = 0f;
                if (from.magnitude > 9f) { s.oneTimer = true; s.feedFrom = from.normalized; }
                break;
            }
            for (float u = 0.02f; u < (now.carry ? 0.5f : 1.2f); u += 0.02f)
            {
                var n = m.at(t + u);
                if (n.carry == now.carry) continue;
                if (now.carry && n.act == Act.Pass) { s.passing = true; s.passIn = u; s.passDir = Vector3.ProjectOnPlane(puck(t + u + 0.05f) - puck(t + u), Vector3.up).normalized; }
                if (!now.carry)
                {
                    Vector3 Rel(float at) { var p = m.at(at).pos; return puck(at) - new Vector3(p.x, 0f, p.y); }
                    var a = Rel(t + u - 0.02f); s.coming = true; s.comeIn = u; s.comeDir = Vector3.ProjectOnPlane(a - Rel(t + u - 0.07f), Vector3.up).normalized; s.comeAt = Soon.Meet(a, s.comeDir, 3.75f);
                }
                break;
            }
            return s;
        }

        /// Two men fighting: they go round each other, close, and trade punches; the second goes down at `down` (0: he doesn't).
        static Man[] Fight(float down)
        {
            Func<float, float> r = t => 3.2f - 1.8f * Ease(1.7f, 2.3f, t), th = t => 0.3f * t;
            Func<float, int> act = t => t < 0f ? Act.Glide : Act.Fight;
            return new[]
            {
                Mk("F", t => new Vector2(-Mathf.Cos(th(t)), -Mathf.Sin(th(t))) * r(t), act, heading: t => th(t) * Mathf.Rad2Deg),
                Mk("F", t => new Vector2(Mathf.Cos(th(t)), Mathf.Sin(th(t))) * r(t), t => down > 0f && t >= down ? Act.Down : act(t), heading: t => th(t) * Mathf.Rad2Deg + 180f, home: false, id: 4),
            };
        }

        /// A scrum: pairs with hold of each other, a shove from one at 1.25 s and from the other at 2.5 s; two linesmen in at 4 s.
        static Man[] Scrum(int pairs)
        {
            float Back(float t, float at) => 1.35f * Ease(at + 0.15f, at + 0.4f, t) * (1f - Ease(at + 0.52f, at + 1.15f, t));
            var men = new List<Man>();
            for (int k = 0; k < pairs; k++)
            {
                float y = k * 3.7f, late = k * 0.4f; int n = k;
                Func<float, float> r0 = t => 1.35f + 3f * (1f - Ease(-1f, 0f, t)) + 2.6f * Ease(4f, 4.9f, t);
                Func<float, Vector2> a = t => new Vector2(-r0(t) + 0.45f * Mathf.Sin(1.1f * t + n * 2f) - Back(t, 2.5f + late), y), b = t => new Vector2(r0(t) + 0.45f * Mathf.Sin(1.1f * t + n * 2f) + Back(t, 1.25f + late), y);
                Func<float, float, int> act = (t, at) => t < 0f ? Act.Skate : t >= 4f ? Act.Glide : t >= at + late && t < at + late + 0.52f ? Act.Shove : Act.Scrum;
                men.Add(Mk("F", a, t => act(t, 1.25f), heading: t => 0f, id: 3 + n * 4)); men.Add(Mk("D", b, t => act(t, 2.5f), heading: t => 180f, home: false, id: 4 + n * 5));
            }
            if (pairs > 1) for (int s = 0; s < 2; s++)
            {
                float dir = s == 0 ? 1f : -1f, from = s == 0 ? 0f : 3.7f;
                men.Add(Mk("lines", t => new Vector2(0f, from - dir * (5.5f - 3.4f * Ease(2.4f, 3.3f, t) - 1.8f * Ease(4f, 4.7f, t))), t => t > 2.7f ? Act.Part : Act.Skate, heading: t => 90f * dir, id: 30 + s));
            }
            return men.ToArray();
        }

        static float Ease(float a, float b, float t) { float k = Mathf.Clamp01((t - a) / (b - a)); return k * k * (3 - 2 * k); }
        /// The distance covered speeding up (or slowing down) from v0 to v1 between ta and tb.
        static float Ramp(float v0, float v1, float ta, float tb, float t)
        {
            if (t <= ta) return v0 * (t - ta);
            float d = tb - ta, u = Mathf.Min(t, tb) - ta;
            return v0 * u + (v1 - v0) * u * u / (2f * d) + (t > tb ? v1 * (t - tb) : 0f);
        }
        static Func<float, int> Do(int act, float from, float to, int otherwise = Act.Glide) => t => t >= from && t < to ? act : otherwise;

        /// The puck where the position layer has it when it's carried: 1.6 feet ahead of him.
        static Func<float, Vector3> Carried(Func<float, Vector2> pos) => t =>
        {
            var p = pos(t); var v = pos(t + 0.05f) - pos(t - 0.05f);
            var d = v.magnitude > 0.3f ? v.normalized : Vector2.right;
            return new Vector3(p.x + d.x * 1.6f, 0.08f, p.y + d.y * 1.6f);
        };
        static Func<float, Vector3> Then(Func<float, Vector3> a, float at, Func<float, Vector3> b) => t => t < at ? a(t) : b(t);
        static Func<float, Vector3> Line(Vector3 a, Vector3 b, float ta, float tb, float past = 1.5f) => t => Vector3.LerpUnclamped(a, b, Mathf.Clamp((t - ta) / (tb - ta), 0f, past));

        /// Every animation worth a sheet. All of them face or travel toward +x, so "side" and "front" mean the same on each.
        static IEnumerable<Scene> Scenes()
        {
            Func<float, Vector2> still = t => Vector2.zero;
            Func<float, Vector2> Go(float v) => t => new Vector2(v * t, 0f);
            Func<float, Vector3> ahead = t => new Vector3(60f, 0.08f, 0f);
            Func<float, Vector3> puck0 = t => new Vector3(1.6f, 0.08f, 0f);
            Scene One(string name, string title, float t0, float t1, Func<float, Vector2> pos, Func<float, Vector3> pk, Func<float, int> act = null, Func<float, bool> has = null, string kind = "F", Func<float, float> heading = null) =>
                new Scene { name = name, title = title, t0 = t0, t1 = t1, puck = pk,
                    height = new[] { "wrist", "wrist-moving", "backhand", "backhand-moving", "slap", "slap-close", "slap-moving", "celebrate", "poke" }.Contains(name) ? 9.5f : 7.4f, men = new[] { Mk(kind, pos, act, has, heading, puck: pk) } };

            // skating
            yield return One("stand", "Standing, waiting", 0f, 2.2f, still, ahead);
            yield return One("stand-easy", "Standing, the puck far away", -1.2f, 3.1f, still, t => new Vector3(80f, 0.08f, 10f));
            yield return new Scene { name = "stand-easy-2", title = "The same, another man", t0 = -1.2f, t1 = 3.1f, height = 9.5f, puck = t => new Vector3(80f, 0.08f, 10f), men = new[] { Mk("F", still, id: 9, puck: t => new Vector3(80f, 0.08f, 10f)) } };
            yield return One("goalie-easy", "Goalie: the puck at the other end", 0f, 3.3f, still, t => new Vector3(150f, 0.08f, 10f), kind: "G");
            yield return One("stride-fast", "Forward stride, 28 ft/s", 0f, 1f, Go(28f), t => new Vector3(28f * t + 30f, 0.08f, 0f));
            yield return One("stride-easy", "Forward stride, 14 ft/s", 0f, 1.4f, Go(14f), t => new Vector3(14f * t + 30f, 0.08f, 0f));
            yield return One("glide", "Gliding, 5 ft/s", 0f, 1.6f, Go(5f), ahead);
            Func<float, Vector2> start = t => new Vector2(Ramp(0f, 26f, 0f, 1.4f, t), 0f);
            yield return One("start", "Quick start", 0f, 1.5f, start, t => new Vector3(start(t).x + 25f, 0.08f, 0f));
            Func<float, Vector2> stop = t => new Vector2(Ramp(24f, 0f, 0f, 1f, t), 0f);
            Func<float, Vector2> slow = t => new Vector2(Ramp(24f, 11f, 0f, 0.7f, t), 0f);
            yield return One("slow-down", "Slowing down, 24 to 11 ft/s", -0.1f, 1.4f, slow, t => new Vector3(60f, 0.08f, 14f));
            yield return One("stop-left", "Hockey stop, the puck to his right", -0.1f, 1.4f, t => new Vector2(Ramp(26f, 0f, 0f, 0.9f, t), 0f), t => new Vector3(20f, 0.08f, -14f));
            yield return One("stop", "Hockey stop from 24 ft/s", -0.1f, 1.4f, stop, t => new Vector3(20f, 0.08f, 14f));
            Func<float, Vector2> Arc(float v, float r) => t => { float a = Mathf.Clamp(t, -0.6f, 2.2f) * v / r; return new Vector2(r * Mathf.Sin(a), r * (1f - Mathf.Cos(a))) + (t < -0.6f ? new Vector2(Mathf.Cos(a), Mathf.Sin(a)) * v * (t + 0.6f) : Vector2.zero); };
            yield return One("turn", "Wide turn, 20 ft/s", 0f, 1.4f, Arc(20f, 28f), t => { var p = Arc(20f, 28f)(t + 0.7f); return new Vector3(p.x, 0.08f, p.y); });
            yield return One("crossover", "Crossovers, 20 ft/s", 0f, 1.6f, Arc(20f, 13f), t => { var p = Arc(20f, 13f)(t + 0.7f); return new Vector3(p.x, 0.08f, p.y); });
            // (backward: he travels -x and faces the puck at +x)
            yield return One("backward", "Backward, 16 ft/s", 0f, 1.4f, t => new Vector2(-16f * t, 0f), t => new Vector3(-16f * t + 25f, 0.08f, 0f));
            yield return One("pivot-to-back", "Forward to backward", -0.2f, 1.2f, t => new Vector2(-18f * t, 0f), t => new Vector3(-18f * t + (t < 0f ? -25f : 25f), 0.08f, 6f));
            yield return One("pivot-to-forward", "Backward to forward", -0.2f, 1.2f, t => new Vector2(18f * t, 0f), t => new Vector3(18f * t + (t < 0f ? -25f : 25f), 0.08f, 6f));
            // the puck
            Func<float, bool> yes = t => true;
            yield return One("stickhandle", "Stickhandling on the spot", 0f, 1.6f, still, puck0, null, yes);
            yield return One("carry", "Carrying it, 22 ft/s", 0f, 1.2f, Go(22f), Carried(Go(22f)), null, yes);
            yield return One("pass", "A pass", -0.4f, 0.7f, Go(8f), Then(Carried(Go(8f)), 0f, Line(new Vector3(1.6f, 0.08f, 0f), new Vector3(45f, 0.08f, 25f), 0f, 0.6f)), Do(Act.Pass, 0f, 0.3f, Act.Skate), t => t < 0f);
            yield return One("pass-ahead", "A pass straight ahead", -0.4f, 0.7f, Go(14f), Then(Carried(Go(14f)), 0f, Line(new Vector3(1.6f, 0.08f, 0f), new Vector3(60f, 0.08f, 4f), 0f, 0.65f)), Do(Act.Pass, 0f, 0.3f, Act.Skate), t => t < 0f);
            yield return One("pass-backhand", "A pass off the backhand", -0.4f, 0.7f, Go(12f), Then(Carried(Go(12f)), 0f, Line(new Vector3(1.6f, 0.08f, 0f), new Vector3(20f, 0.08f, -35f), 0f, 0.5f)), Do(Act.Pass, 0f, 0.3f, Act.Skate), t => t < 0f);
            yield return One("receive-behind", "Taking a pass from behind", -0.6f, 0.5f, Go(16f), Then(Line(new Vector3(-35f, 0.08f, -22f), new Vector3(1.6f, 0.08f, 0f), -0.6f, 0f), 0f, Carried(Go(16f))), null, t => t >= 0f);
            yield return One("receive", "Taking a pass", -0.6f, 0.5f, Go(10f), Then(Line(new Vector3(20f, 0.08f, 45f), new Vector3(1.6f, 0.08f, 0f), -0.6f, 0f), 0f, Carried(Go(10f))), null, t => t >= 0f);
            Func<float, Vector3> Shot(float off, float lift) => Then(puck0, off, Line(new Vector3(1.6f, 0.08f, 0f), new Vector3(41.6f, lift, 0f), off, off + 0.3f));
            Func<float, float> net = t => 0f;
            yield return One("wrist", "Wrist or snap shot", 0f, 1.25f, still, Shot(0.5f, 3f), Do(Act.Shoot, 0f, 1.1f), t => t < 0.5f, heading: net);
            yield return new Scene { name = "snap", title = "The same, another man", t0 = 0f, t1 = 1.25f, height = 9.5f, puck = Shot(0.5f, 3f), men = new[] { Mk("F", still, Do(Act.Shoot, 0f, 1.1f), t => t < 0.5f, net, id: 8, puck: Shot(0.5f, 3f)) } };
            yield return One("wrist-moving", "Wrist shot in stride", -0.2f, 1.2f, Go(16f), Then(Carried(Go(16f)), 0.5f, Line(new Vector3(9.6f, 0.08f, 0f), new Vector3(49.6f, 3f, 0f), 0.5f, 0.8f)), Do(Act.Shoot, 0f, 1.1f, Act.Skate), t => t < 0.5f, heading: net);
            yield return One("backhand", "Backhand", 0f, 1.25f, still, Then(puck0, 0.5f, Line(new Vector3(3.6f, 0.08f, 1.2f), new Vector3(41.6f, 3f, 0f), 0.5f, 0.8f)), Do(Act.Backhand, 0f, 1.1f), t => t < 0.5f, heading: net);
            yield return One("backhand-moving", "Backhand in stride", -0.2f, 1.2f, Go(16f), Then(Carried(Go(16f)), 0.5f, Line(new Vector3(11.6f, 0.08f, 1.2f), new Vector3(49.6f, 3f, 0f), 0.5f, 0.8f)), Do(Act.Backhand, 0f, 1.1f, Act.Skate), t => t < 0.5f, heading: net);
            yield return One("slap", "Slap shot", 0f, 1.65f, still, Shot(0.9f, 3f), Do(Act.Slap, 0f, 1.5f), t => t < 0.9f, heading: net);
            yield return One("slap-close", "Slap shot, the moment of it", 0.6f, 1.15f, still, Shot(0.9f, 3f), Do(Act.Slap, 0f, 1.5f), t => t < 0.9f, heading: net);
            yield return One("slap-moving", "Slap shot in stride", 0f, 1.65f, Go(16f), Then(Carried(Go(16f)), 0.9f, Line(new Vector3(16f, 0.08f, -3.3f), new Vector3(56f, 3f, 0f), 0.9f, 1.2f)), Do(Act.Slap, 0f, 1.5f, Act.Skate), t => t < 0.9f, heading: net);
            // (off a pass from his stick side, out where he is; hit where the position layer has it hit)
            {
                Func<float, float, Func<float, Vector3>> fed = (x, gone) => Then(Line(new Vector3(x + 12f, 0.08f, -42f), new Vector3(x + 1.1f, 0.08f, -3.3f), gone, 0.9f), 0.9f, Line(new Vector3(x + 1.1f, 0.08f, -3.3f), new Vector3(x + 41f, 3f, 0f), 0.9f, 1.2f));
                for (int i = 0; i < 3; i++)
                {
                    float x = i == 2 ? 68f : 35f; int k = i == 1 ? 1 : 0; Func<float, Vector2> spot = t => new Vector2(x, 0f);
                    yield return new Scene { name = new[] { "one-timer", "one-timer-knee", "one-timer-slot" }[i], title = new[] { "One-timer", "One-timer, down on his back knee", "One-timer from in close" }[i], t0 = 0f, t1 = 1.65f, height = 9.5f, kneel = k, puck = fed(x, 0.42f), men = new[] { Mk("F", spot, Do(Act.Slap, 0f, 1.5f), t => false, net, puck: fed(x, 0.42f)) } };
                }
            }
            // (out in front of the net, half turned to the point; he looks round after it)
            Func<float, float> inFront = t => 180f * Ease(0.95f, 1.4f, t);
            Func<float, float, Func<float, Vector3>> tipped = (y, side) => { var on = new Vector3(1.9f, y, side); return Then(Line(new Vector3(48f, 0.08f, -17f), on, 0.15f, 0.6f), 0.6f, Line(on, new Vector3(-9f, 1.8f, 1.5f), 0.6f, 0.7f, 1f)); };
            yield return One("tip", "A tip in front", 0.2f, 1.3f, still, tipped(0.35f, -2.9f), Do(Act.Tip, 0f, 1.2f), heading: inFront);
            yield return One("tip-high", "A tip, waist high", 0.2f, 1.3f, still, tipped(2.1f, -2.6f), Do(Act.Tip, 0f, 1.2f), heading: inFront);
            yield return One("poke", "A poke check", -0.1f, 0.7f, Go(6f), t => new Vector3(6f * t + 4.5f, 0.08f, 0f), Do(Act.Poke, 0f, 0.4f));
            // in on the goalie, alone: across to his backhand; to his forehand; and off a shot fake. And one in open ice
            Func<float, Func<float, Vector2>> across = to => t => new Vector2(20f * t, to * (5f * Ease(0.3f, 1.1f, t) - 2.5f));
            Func<float, Func<float, Vector3>> let = to => Then(Carried(across(to)), 1.1f, Line(new Vector3(24f, 0.08f, to * 3f), new Vector3(35f, 1.5f, to * 2f), 1.1f, 1.35f));
            yield return One("deke", "A deke, to his backhand", 0f, 1.6f, across(1f), let(1f), t => t < 0f ? Act.Skate : t < 0.75f ? Act.Deke : Act.Backhand, t => t < 1.1f);
            yield return One("deke-forehand", "A deke, to his forehand", 0f, 1.6f, across(-1f), let(-1f), t => t < 0f ? Act.Skate : t < 0.75f ? Act.DekeR : Act.Shoot, t => t < 1.1f);
            yield return One("deke-fake", "A shot fake, then the deke", 0f, 1.6f, across(1f), let(1f), t => t < 0f ? Act.Skate : t < 0.4f ? Act.Shoot : t < 0.8f ? Act.Deke : Act.Backhand, t => t < 1.1f);
            yield return One("deke-open", "Going round a man", -0.2f, 1.2f, Go(18f), Carried(Go(18f)), Do(Act.Deke, 0f, 0.75f, Act.Skate), yes);
            // contact
            {
                // a hit in open ice: he's skated at, then knocked away (10 ft/s), as the position layer does it
                Func<float, Vector2> vic = t => new Vector2(3.2f + (t < 0f ? 6f * t : 14f * t - 4f * Mathf.Clamp(t, 0, 1) * Mathf.Clamp(t, 0, 1)), 0f);
                Func<float, Vector2> hit = t => new Vector2(t < 0f ? 24f * t : 8.4f * t, 0f);
                Func<float, Vector3> pk = t => new Vector3(vic(t).x + 1.6f, 0.08f, 0f);
                yield return new Scene { name = "hit", title = "A hit, and the man taking it", t0 = -0.4f, t1 = 1f, height = 9.5f, puck = pk, men = new[] { Mk("F", hit, t => t < -0.35f ? Act.Skate : t < 0f ? Act.Lineup : t < 0.5f ? Act.Check : Act.Skate, puck: pk), Mk("F", vic, Do(Act.Hit, 0f, 0.9f, Act.Skate), yes, home: false, id: 4, puck: pk) } };
                // into the boards: the rink's near side, seen along it and from the ice
                const float B = -42.5f;
                Func<float, Vector2> vb = t => new Vector2(12f * Mathf.Min(t, 0.1f) + 3f * Mathf.Clamp(t - 0.1f, 0f, 0.6f), Mathf.Max(B + 1.5f, B + 3.5f - 10f * Mathf.Max(0f, t)));
                Func<float, Vector2> hb = t => new Vector2(12f * Mathf.Min(t, 0.1f), t < 0f ? B + 6.5f - 20f * t : Mathf.Max(B + 4f, B + 6.5f - 8f * t));
                Func<float, Vector3> pb = t => new Vector3(vb(t).x + 1.6f, 0.08f, vb(t).y);
                yield return new Scene { name = "hit-boards", title = "A hit into the boards", t0 = -0.3f, t1 = 1.1f, height = 9.5f, facing = 180f, puck = pb, men = new[] { Mk("F", hb, t => t < -0.35f ? Act.Skate : t < 0f ? Act.Lineup : t < 0.5f ? Act.Check : Act.Skate, puck: pb), Mk("F", vb, Do(Act.Hit, 0f, 0.9f, Act.Skate), yes, home: false, id: 4, puck: pb) } };
                Func<float, Vector2> b1 = t => new Vector2(-1.2f, B + 2f), b2 = t => new Vector2(1.6f, B + 2.4f);
                Func<float, Vector3> pw = t => new Vector3(0.2f, 0.08f, B + 0.6f);
                yield return new Scene { name = "board-battle", title = "A battle along the boards", t0 = 0f, t1 = 1.8f, height = 9.5f, facing = 180f, puck = pw, men = new[] { Mk("F", b1, t => Mathf.Repeat(t, 1.1f) < 0.8f ? Act.Check : Act.Glide, puck: pw), Mk("D", b2, t => Mathf.Repeat(t, 0.9f) < 0.6f ? Act.Check : Act.Glide, home: false, id: 4, puck: pw) } };
                Func<float, Vector3> pn = t => new Vector3(-20f, 0.08f, 8f);
                yield return new Scene { name = "net-front", title = "Battling in front of the net", t0 = 0f, t1 = 1.8f, height = 9.5f, puck = pn, men = new[] { Mk("F", t => new Vector2(-1.3f, 0f), t => Mathf.Repeat(t, 1.2f) < 0.5f ? Act.Check : Act.Glide, puck: pn), Mk("D", t => new Vector2(1.5f, 0.6f), t => Mathf.Repeat(t, 1.2f) < 0.5f ? Act.Check : Act.Glide, home: false, id: 4, puck: pn) } };
                yield return new Scene { name = "fight", title = "A fight: gloves off, and in close", t0 = -0.2f, t1 = 3.1f, height = 9.5f, facing = 35f, puck = pn, men = Fight(0f) };
                yield return new Scene { name = "fight-close", title = "A fight, trading punches", t0 = 4f, t1 = 6.4f, lead = 4.8f, height = 7.5f, facing = 35f, puck = pn, men = Fight(0f) };
                yield return new Scene { name = "fight-end", title = "A fight: one of them goes down", t0 = 3.4f, t1 = 6f, lead = 4.2f, height = 9f, facing = 35f, puck = pn, men = Fight(4f) };
                yield return new Scene { name = "scrum", title = "A scrum at the net", t0 = 0f, t1 = 1.8f, height = 9.5f, puck = pn, men = Scrum(1) };
                yield return new Scene { name = "scrum-shoves", title = "A scrum: a shove each way", t0 = 1.1f, t1 = 3.7f, lead = 2f, height = 7.5f, puck = pn, men = Scrum(1) };
                yield return new Scene { name = "scrum-linesmen", title = "A scrum, two pairs, broken up", t0 = 2.6f, t1 = 5.4f, lead = 3f, height = 10.5f, facing = 90f, puck = pn, men = Scrum(2) };
            }
            {
                Func<float, Vector2> back = t => new Vector2(Ramp(10f, -9f, 0f, 0.12f, Mathf.Min(t, 0.12f)) - 9f * Mathf.Max(0f, t - 0.12f) + 3.2f * Mathf.Pow(Mathf.Clamp(t - 0.12f, 0f, 1.4f), 2f), 0f);
                yield return new Scene { name = "down-back", title = "Put on his back, getting up", t0 = -0.3f, t1 = 2.9f, height = 9f, fall = 1, puck = ahead, men = new[] { Mk("F", back, Do(Act.Down, 0f, 2f, Act.Skate), heading: t => 0f) } };
            }
            yield return One("down", "Tripped, getting up", -0.3f, 2.9f, t => new Vector2(Ramp(14f, 0f, 0f, 1.4f, t), 0f), ahead, Do(Act.Down, 0f, 2f, Act.Skate));
            yield return One("block", "A shot block", -0.3f, 1.8f, t => new Vector2(Ramp(12f, 0f, -0.5f, 0.3f, t), 0f), Then(Line(new Vector3(40f, 0.08f, 0f), new Vector3(3f, 1f, 0f), 0f, 0.5f), 0.5f, Line(new Vector3(3f, 1f, 0f), new Vector3(8f, 0.08f, 12f), 0.5f, 1.1f)), Do(Act.Save, 0f, 1f));
            yield return new Scene { name = "block-slide", title = "A shot block, going fast", t0 = -0.3f, t1 = 1.4f, puck = Then(Line(new Vector3(40f, 0.08f, 0f), new Vector3(8.5f, 1f, 0f), 0f, 0.5f), 0.5f, Line(new Vector3(8.5f, 1f, 0f), new Vector3(14f, 0.08f, 12f), 0.5f, 1.1f)), men = new[] { Mk("D", t => new Vector2(Ramp(18f, 6f, -0.2f, 0.9f, t), 0f), Do(Act.Save, 0f, 1f), id: 5) } };
            yield return new Scene { name = "block-stand", title = "A shot block, on his feet", t0 = -0.3f, t1 = 1.4f, puck = Then(Line(new Vector3(40f, 0.08f, 0f), new Vector3(3f, 1f, 0f), 0f, 0.5f), 0.5f, Line(new Vector3(3f, 1f, 0f), new Vector3(8f, 0.08f, 12f), 0.5f, 1.1f)), men = new[] { Mk("D", still, Do(Act.Save, 0f, 1f), id: 10) } };
            // the goalie
            Func<float, Vector3> shotAtHim = Then(t => new Vector3(35f, 0.08f, 0f), 0.4f, Line(new Vector3(35f, 0.08f, 0f), new Vector3(1.5f, 1.5f, 0f), 0.4f, 0.7f, 1f));
            yield return One("goalie-stance", "Goalie: the stance", 0f, 2.2f, still, t => new Vector3(35f, 0.08f, 0f), kind: "G");
            yield return One("goalie-save", "Goalie: a save (butterfly) and getting up", 0f, 1.9f, still, shotAtHim, Do(Act.Save, 0.35f, 1.3f), kind: "G");
            yield return One("goalie-glove", "Goalie: a shot high to the glove side", 0.2f, 1.4f, still, Then(t => new Vector3(35f, 0.08f, 0f), 0.4f, Line(new Vector3(35f, 0.08f, 0f), new Vector3(1.2f, 3.6f, 2f), 0.4f, 0.7f, 1f)), Do(Act.Save, 0.35f, 1.3f), kind: "G");
            yield return One("goalie-blocker", "Goalie: a shot high to the blocker side", 0.2f, 1.4f, still, Then(t => new Vector3(35f, 0.08f, 0f), 0.4f, Line(new Vector3(35f, 0.08f, 0f), new Vector3(1.2f, 3.6f, -2f), 0.4f, 0.7f, 1f)), Do(Act.Save, 0.35f, 1.3f), kind: "G");
            yield return One("goalie-pad", "Goalie: a low shot to his right", 0.2f, 1.9f, still, Then(t => new Vector3(35f, 0.08f, 0f), 0.4f, Line(new Vector3(35f, 0.08f, 0f), new Vector3(1.1f, 0.3f, -2.2f), 0.4f, 0.7f, 1f)), Do(Act.Save, 0.35f, 1.1f), kind: "G");
            yield return One("goalie-beaten", "Goalie: beaten, the puck in the net behind him", 0f, 1.9f, still, Then(t => new Vector3(35f, 0.08f, 0f), 0.4f, Line(new Vector3(35f, 0.08f, 0f), new Vector3(-4f, 0.8f, 1.8f), 0.4f, 0.75f, 1f)), Do(Act.Beaten, 0.35f, 1.3f), kind: "G");
            yield return One("goalie-push", "Goalie: pushing across", -0.1f, 1.1f, t => new Vector2(0f, 5f * Ease(0f, 0.8f, t) - 2.5f), t => new Vector3(30f, 0.08f, Mathf.Lerp(-22f, 22f, Mathf.Clamp01(t / 0.5f))), kind: "G");
            yield return One("goalie-cover", "Goalie: covering a loose puck", 0f, 2f, still, t => new Vector3(2.2f, 0.08f, 0.5f), Do(Act.Save, 0.2f, 1.7f), kind: "G");
            // the rest
            {
                // (as the game has it: held out over the dot, a drop, a moment under the sticks, and drawn back to the left)
                Func<float, Vector3> dot = t => t < 0.85f ? new Vector3(0f, 2.7f, 0.4f) : t < 1.2f ? new Vector3(0f, 0.08f + 2.62f * (1f - (t - 0.85f) * (t - 0.85f) / 0.1225f), 0.4f * (1.2f - t) / 0.35f) : new Vector3(-Mathf.Max(0f, t - 1.4f) * 24f, 0.08f, -Mathf.Max(0f, t - 1.4f) * 10f);
                yield return new Scene { name = "faceoff", title = "A faceoff, and the linesman's drop", t0 = 0f, t1 = 2.1f, height = 10f, puck = dot, men = new[] { Mk("F", t => new Vector2(-2.9f, 0f), Do(Act.Faceoff, -1f, 1.75f), heading: t => 0f), Mk("F", t => new Vector2(2.9f, 0f), Do(Act.Faceoff, -1f, 1.75f), heading: t => 180f, home: false, id: 4), Mk("lines", t => new Vector2(0f, 3f + 6f * Mathf.Pow(Mathf.Max(0f, t - 1.45f), 2f)), Do(Act.Faceoff, -0.4f, 1.4f), heading: t => -90f, id: -3) } };
            }
            // a goal: how each man shows it (by himself), then all five together
            Func<float, int> goalAct = t => t < 0f ? Act.Skate : t < 0.62f ? Act.Shoot : Act.Celebrate;
            for (int i = 0; i < 3; i++)
            {
                int k = i; yield return new Scene { name = "celebrate-" + (i + 1), title = "Shoots, scores, celebrates", t0 = 0.4f, t1 = 3.7f, height = 10.5f, cheer = k, puck = Then(Carried(Go(9f)), 0.5f, Line(new Vector3(6f, 0.08f, 0f), new Vector3(46f, 2f, 0f), 0.5f, 0.8f, 1f)), men = new[] { Mk("F", Go(9f), goalAct, t => t < 0.5f, id: 3 + i, puck: Carried(Go(9f))) } };
            }
            {
                Func<float, Vector2> sc = t => new Vector2(Ramp(12f, 0f, 0.8f, 3f, t), 0f);
                Func<float, Vector2> To(float ang, float from, float land) => t => { var d = new Vector2(Mathf.Cos(ang), Mathf.Sin(ang)); return sc(t) + d * (2.7f + from * Mathf.Pow(Mathf.Max(0f, land - t) / land, 1.6f)); };
                Func<float, Vector3> inNet = t => new Vector3(60f, 0.08f, 10f);
                yield return new Scene { name = "celebrate-all", title = "Five men, a goal", t0 = 0.5f, t1 = 5.2f, height = 13f, puck = inNet, men = new[] { Mk("F", sc, goalAct, id: 3), Mk("F", To(0.6f, 24f, 2f), Do(Act.Celebrate, 0.62f, 9f, Act.Skate), id: 4), Mk("F", To(2.3f, 34f, 2.5f), Do(Act.Celebrate, 0.62f, 9f, Act.Skate), id: 5), Mk("D", To(3.6f, 45f, 3f), Do(Act.Celebrate, 0.62f, 9f, Act.Skate), id: 6), Mk("D", To(5.2f, 55f, 3.4f), Do(Act.Celebrate, 0.62f, 9f, Act.Skate), id: 7) } };
            }
            yield return One("goalie-celebrate", "Goalie: he's won it", -0.3f, 2.5f, still, t => new Vector3(20f, 0.08f, 0f), Do(Act.Celebrate, 0f, 9f), kind: "G");
{
                // on the bench: sat there; off the ice, over the boards and down; up, over and away
                float hw = ArenaBuilder.HW; Func<float, Vector3> play = t => new Vector3(-30f + 12f * t, 0.08f, 0f);
                Man Sub(int id, Func<float, bool> on, Func<float, Vector2> pos, float h) { var m = Mk("F", pos, t => Act.Bench, heading: t => h, id: id); var at = m.at; m.at = t => { var n = at(t); n.on = on(t); return n; }; return m; }
                yield return new Scene { name = "bench-sit", title = "Sat on the bench", t0 = 0f, t1 = 3f, height = 9f, facing = -90f, puck = play, men = new[] { Sub(3, t => false, t => new Vector2(-17f, 40f), 90f), Sub(4, t => false, t => new Vector2(-17f, 40f), 90f), Sub(5, t => false, t => new Vector2(-17f, 40f), 90f) } };
                yield return new Scene { name = "bench-off", title = "Off the ice and onto the bench", t0 = -0.3f, t1 = 3.6f, height = 10f, facing = 90f, puck = play, men = new[] { Sub(3, t => t < 0f, t => new Vector2(-17f, hw - 1.1f + 5f * Mathf.Min(0f, t)), 90f) } };
                yield return new Scene { name = "bench-out", title = "Thrown out: along the bench and down the steps", t0 = 0.6f, t1 = 5.2f, height = 12f, facing = 90f, puck = play, men = new[] { Sub(3, t => t < 0f, t => new Vector2(-17f, hw - 1.1f + 5f * Mathf.Min(0f, t)), 90f) } };
                // the penalty box: in through the door and sat down; up as the time runs out, and out of it
                Man Pen(Func<float, bool> on, Func<float, Vector2> pos, float h) { var m = Mk("F", pos, t => on(t) && t < 5f ? Act.Box : Act.Glide, heading: t => h, id: 6); var at = m.at; m.at = t => { var n = at(t); n.on = on(t); return n; }; return m; }
                yield return new Scene { name = "box-in", title = "Into the penalty box", t0 = -1f, t1 = 4f, height = 10f, facing = 90f, puck = play, men = new[] { Pen(t => t < 0f, t => new Vector2(-8f, -hw + 1.6f - 9f * Mathf.Min(0f, t)), -90f) } };
                yield return new Scene { name = "box-out", title = "Out of the penalty box", t0 = 7f, t1 = 11f, lead = 9f, height = 10f, facing = 90f, puck = play, men = new[] { Pen(t => t < 0f || t > 10f, t => new Vector2(-8f, -hw + 1.6f + 7f * Mathf.Max(0f, t - 10f) * Mathf.Max(0f, t - 10f) - 9f * Mathf.Min(0f, t)), 90f) } };
                yield return new Scene { name = "bench-on", title = "Up, over the boards and away", t0 = -2f, t1 = 1.3f, height = 10f, facing = -90f, puck = play, men = new[] { Sub(3, t => t >= 0f, t => new Vector2(-17f, hw - 0.5f - 7f * Mathf.Max(0f, t) * Mathf.Max(0f, t)), -90f) } };
            }
            yield return One("line-change", "Off at a line change", 0f, 2f, t => new Vector2(Ramp(18f, 3f, 0.6f, 1.8f, t), 0f), t => new Vector3(-40f, 0.08f, -20f), t => Act.Bench);
            yield return One("official-skate", "An official skating, 16 ft/s", 0f, 1.4f, Go(16f), t => new Vector3(16f * t + 20f, 0.08f, 15f), kind: "ref");
            yield return One("official-stand", "An official standing", 0f, 2f, still, t => new Vector3(20f, 0.08f, 0f), kind: "ref");
            // the signals: each after a second standing there, and a moment after it
            foreach (var (sign, title) in new[] { (Act.SigGoal, "goal"), (Act.SigArm, "arm-up"), (Act.SigIcing, "icing"), (Act.SigOffside, "offside"), (Act.SigWashout, "washout"), (Act.SigTrip, "tripping"), (Act.SigHook, "hooking"), (Act.SigSlash, "slashing"), (Act.SigHigh, "high-sticking"), (Act.SigHold, "holding"), (Act.SigInterfere, "interference"), (Act.SigRough, "roughing"), (Act.SigCross, "cross-checking"), (Act.SigBoard, "boarding"), (Act.SigElbow, "elbowing"), (Act.SigBox, "to-the-box") })
                yield return new Scene { name = "signal-" + title, title = "Signal: " + title, t0 = -0.3f, t1 = 2.7f, height = 9f, puck = t => new Vector3(20f, 0.08f, 0f), men = new[] { Mk("ref", still, Do(sign, 0f, 2.1f), id: -2, puck: t => new Vector3(20f, 0.08f, 0f)) } };
            yield return One("official-back", "An official backing up, 12 ft/s", 0f, 1.6f, t => new Vector2(-12f * t, 0f), t => new Vector3(-12f * t + 40f, 0.08f, 8f), kind: "ref");
            yield return One("official-turn", "An official, forward to backward to standing", 0f, 4f, t => new Vector2(Ramp(15f, 1f, 1.8f, 3.4f, t), 0f), t => new Vector3(24f - 30f * t, 0.08f, 14f), kind: "ref");
            yield return new Scene { name = "official-rest", title = "Officials with the puck far away", t0 = -1f, t1 = 3f, height = 11f, puck = t => new Vector3(50f, 0.08f, 4f), men = new[] { 1, 0, 2, 3 }.Select(i => Mk(i < 2 ? "ref" : "lines", t => new Vector2(i * 0.6f, i == 1 ? 0f : i == 0 ? -3.4f : (i - 1f) * 3.4f), id: -1 - i, puck: t => new Vector3(50f, 0.08f, 4f))).ToArray() };
        }

        [Serializable] class RealClip { public string name; public int focus; public float t0, t1; public RoleData[] roles; public FrameData[] frames; }

        /// A clip of a real play: everyone within 14 feet of the man it's about, moved by the game's own timeline.
        static Scene Real(string file)
        {
            var c = JsonUtility.FromJson<RealClip>(File.ReadAllText(file));
            var tl = new Timeline(); tl.Add(c.frames);
            var poses = new Pose[c.roles.Length]; Vector3 pk = Vector3.zero; int carrier = -1; float last = float.NaN;
            var soon = new Soon[poses.Length];
            void Read(float t) { if (t == last) return; last = t; t = Mathf.Clamp(t, tl.First, tl.Last); tl.Sample(t, poses, out pk, out _, out carrier); tl.Ahead(t, carrier, soon); }
            var mid = (c.t0 + c.t1) / 2f;
            Read(mid);
            var f = poses[c.focus];
            var near = new List<int> { c.focus };
            for (int i = 0; i < poses.Length; i++) if (i != c.focus && poses[i].present && Vector2.Distance(poses[i].pos, f.pos) < 14f) near.Add(i);
            // (a line change: his whole club, on the ice and off it)
            if (c.name.Contains("bench")) for (float t = c.t0; t <= c.t1; t += 0.5f) { Read(t); for (int i = 0; i < poses.Length; i++) if (c.roles[i].team == c.roles[c.focus].team && !near.Contains(i)) near.Add(i); }
            var men = near.Select(i => new Man
            {
                role = c.roles[i], home = c.roles[i].team == "home",
                at = t => { Read(t); var p = poses[i]; return new Now { pos = p.pos, vel = p.vel, heading = p.heading, act = p.act, on = p.present, soon = soon[i], slowest = p.slowest, carry = i == carrier, free = carrier < 0, has = i == carrier || carrier < 0 && Vector2.Distance(p.pos, new Vector2(pk.x, pk.z)) < 3f && pk.y < 0.5f }; },
            }).ToArray();
            return new Scene { name = c.name, title = c.name, t0 = c.t0, t1 = c.t1, lead = 1.2f, height = 10f, facing = f.heading, men = men, focus = 0, puck = t => { Read(t); return new Vector3(pk.x, 0.08f + pk.y, pk.z); } };
        }

        // --- what a sheet can't show at a glance: measured every step of the way ---------------------

        class Measure
        {
            Transform[] joints; Quaternion[] was; Transform footL, footR, handL, handR, knuckleA, knuckleB, head, pelvis, chest, thighL, thighR, stick, blade; Vector3 lastL, lastR, alongL, alongR, downL, downR; bool begun; float footY;
            public float slide, slideN, stickMin = 99f, stickMax, grip, gripN, puckGap, puckN, snap, snapAt, through, throughN, wall, under, stickOn, own, armIn, armInN, armAt, wristL, wristR, wristAt, bentN; public string snapOf = "-", armOf = "";
            readonly ModelSkater man; Transform foreL, foreR; Vector3 reachL, reachR;
            public Measure(ModelSkater s)
            {
                man = s;
                Transform F(string n) => s.GetComponentsInChildren<Transform>(true).FirstOrDefault(t => t.name == n);
                footL = F("foot_l"); footR = F("foot_r"); handL = F("hand_l"); handR = F("hand_r"); head = F("head"); pelvis = F("pelvis"); chest = F("spine_03"); thighL = F("thigh_l"); thighR = F("thigh_r");
                knuckleA = F("index_01_r"); knuckleB = F("pinky_01_r"); stick = F("Stick"); blade = F("Blade");
                joints = new[] { "pelvis", "spine_01", "spine_03", "head", "thigh_l", "thigh_r", "calf_l", "calf_r", "upperarm_l", "upperarm_r", "lowerarm_l", "lowerarm_r", "hand_l", "hand_r" }.Select(F).Where(t => t).ToArray();
                was = new Quaternion[joints.Length]; foreL = F("lowerarm_l"); foreR = F("lowerarm_r");
                Vector3 Fingers(Transform h, string side) => Quaternion.Inverse(h.rotation) * ((F("index_01" + side).position + F("pinky_01" + side).position) / 2f - h.position).normalized;
                reachL = Fingers(handL, "_l"); reachR = Fingers(handR, "_r");
                footY = Mathf.Min(footL.position.y, footR.position.y);
                // each blade: which way it runs, and where it meets the ice (he's standing in his rest pose here)
                Vector3 In(Transform foot, Vector3 v) => Quaternion.Inverse(foot.rotation) * v;
                alongL = In(footL, s.transform.forward); alongR = In(footR, s.transform.forward); downL = In(footL, Vector3.down * footY); downR = In(footR, Vector3.down * footY);
            }
            /// The closest two segments come to each other.
            static float Gap(Vector3 a, Vector3 b, Vector3 c, Vector3 d)
            {
                float best = 99f;
                for (int i = 0; i <= 12; i++) { var p = Vector3.Lerp(a, b, i / 12f); var cd = d - c; var q = c + cd * Mathf.Clamp01(Vector3.Dot(p - c, cd) / Mathf.Max(1e-6f, cd.sqrMagnitude)); best = Mathf.Min(best, Vector3.Distance(p, q)); }
                return best;
            }
            static bool Outside(Vector3 p)
            {
                const float r = 28f;
                float x = Mathf.Abs(p.x), z = Mathf.Abs(p.z);
                if (x > 72f && z > 14.5f) return new Vector2(x - 72f, z - 14.5f).magnitude > r;
                return x > 100f || z > 42.5f;
            }
            public void Step(Transform root, float dt, float t, bool count, bool has, Vector3 puck, IEnumerable<Measure> others)
            {
                for (int i = 0; i < joints.Length; i++)
                {
                    var q = Quaternion.Inverse(joints[i].parent.rotation) * joints[i].rotation;
                    if (begun && count) { float a = Quaternion.Angle(was[i], q) / dt; if (a > snap) { snap = a; snapAt = t; snapOf = joints[i].name; } }
                    was[i] = q;
                }
                foreach (var left in new[] { true, false })
                {
                    var foot = left ? footL : footR; var last = left ? lastL : lastR; var at = foot.position + foot.rotation * (left ? downL : downR);
                    if (begun && count && at.y < 0.06f)
                    {
                        // a blade on the ice glides along its own length: anything sideways is a slide
                        var v = (at - last) / dt; v.y = 0; var d = foot.rotation * (left ? alongL : alongR); d.y = 0; d.Normalize();
                        slide += (v - d * Vector3.Dot(v, d)).magnitude; slideN++;
                    }
                    if (left) lastL = at; else lastR = at;
                }
                begun = true;
                if (!count) return;
                throughN++;
                // his arms: the elbow, the forearm and the glove outside his own body (feet deep, the middle of each), and how far each wrist is bent
                float deep = 0f; string which = ""; int nth = 0;
                foreach (var left in new[] { true, false })
                {
                    Vector3 e = (left ? foreL : foreR).position, h = (left ? handL : handR).position, f = (left ? handL : handR).rotation * (left ? reachL : reachR);
                    foreach (var p in new[] { Vector3.Lerp(e, h, 0.4f), Vector3.Lerp(e, h, 0.75f), h, h + f * 0.25f }) { float d = man.Inside(p, 0f, out _); if (d > deep) { deep = d; var o = Quaternion.Inverse(chest.rotation) * (h - (left ? foreL : foreR).parent.position); which = (left ? "L" : "R") + nth % 4 + " reach " + o.magnitude.ToString("0.00") + " root " + root.InverseTransformPoint(p).ToString("0.00") + " chest " + root.InverseTransformPoint(chest.position).ToString("0.00"); } nth++; }
                    float bent = Vector3.Angle(h - e, f); if (bent > Mathf.Max(wristL, wristR)) wristAt = t; if (left) wristL = Mathf.Max(wristL, bent); else wristR = Mathf.Max(wristR, bent);
                    if (bent > 65f) bentN += 0.5f;
                }
                if (deep > 0.05f) armInN++; if (deep > armIn) { armIn = deep; armAt = t; armOf = which; }
                bool hit = false, out_ = Outside(head.position) || Outside(handL.position) || Outside(handR.position) || Outside(footL.position) || Outside(footR.position);
                if (stick && stick.gameObject.activeSelf)
                {
                    Vector3 a = stick.position, b = blade.position; float len = (b - a).magnitude;
                    stickOn++; stickMin = Mathf.Min(stickMin, len); stickMax = Mathf.Max(stickMax, len);
                    var palm = Vector3.Lerp(handR.position, (knuckleA.position + knuckleB.position) / 2f, 0.8f);
                    grip += Gap(palm, palm + Vector3.up * 0.01f, a, b); gripN++;
                    var from = Vector3.Lerp(a, b, 0.12f);
                    foreach (var o in others.Append(this))
                    {
                        if (Gap(from, b, o.pelvis.position, o.chest.position) < 0.42f || Gap(from, b, o.thighL.position, o.footL.position) < 0.24f || Gap(from, b, o.thighR.position, o.footR.position) < 0.24f || Gap(from, b, o.chest.position, o.head.position) < 0.3f) { hit = true; if (o == this) own++; }
                    }
                    if (Outside(b)) out_ = true;
                    if (b.y < -0.25f) under++;
                    var mid = blade.position + blade.forward * 0.5f;
                    if (has) { puckGap += new Vector2(mid.x - puck.x, mid.z - puck.z).magnitude; puckN++; }
                }
                if (hit) through++;
                if (out_) wall++;
            }
            static string N(float v) => v.ToString("0.##", CultureInfo.InvariantCulture);
            public string Row(string scene, string who) => string.Join(",", scene, who, N(slideN > 0 ? slide / slideN : 0), stickOn > 0 ? N(stickMin) : "", stickOn > 0 ? N(stickMax) : "", gripN > 0 ? N(grip / gripN) : "", puckN > 0 ? N(puckGap / puckN) : "", N(100f * through / Mathf.Max(1f, throughN)), N(100f * wall / Mathf.Max(1f, throughN)), N(snap), snapOf, N(snapAt), N(armIn * 12f), N(armAt), N(100f * armInN / Mathf.Max(1f, throughN)), N(wristL), N(wristR), N(wristAt), N(100f * bentN / Mathf.Max(1f, throughN)));
            public const string Head = "sheet,who,skate slide ft/s,stick min ft,stick max ft,right hand off stick ft,puck off blade ft,stick through a body %,through the boards %,fastest joint deg/s,joint,at s,arm in body in,at s,arm in body %,left wrist deg,right wrist deg,at s,wrist bent %";
        }

        static string Arg(string name) { var a = Environment.GetCommandLineArgs(); int i = Array.IndexOf(a, name); return i >= 0 && i + 1 < a.Length ? a[i + 1] : null; }

        public static void Sheets()
        {
            try { MakeSheets(); }
            catch (Exception e) { Debug.LogError("SHEETS failed: " + e); EditorApplication.Exit(1); }
        }

        static void MakeSheets()
        {
            const int S = 250, Cols = 6; bool film = Array.IndexOf(Environment.GetCommandLineArgs(), "-film") >= 0; // (-film: every moment as a picture of its own, 120 a second, to make a video of)
            var logs = Path.Combine(Directory.GetCurrentDirectory(), "Logs");
            var dir = Path.Combine(logs, "sheets", Arg("-tag") ?? "now");
            Directory.CreateDirectory(dir);
            var want = Arg("-sheets")?.Split(',').Select(x => x.Trim()).Where(x => x.Length > 0).ToArray();
            var clips = Path.Combine(logs, "clips");
            var scenes = Scenes().Concat(Directory.Exists(clips) ? Directory.GetFiles(clips, "*.json").OrderBy(x => x).Select(Real) : Enumerable.Empty<Scene>()).Where(s => want == null || want.Contains(s.name)).ToList();
            foreach (var missing in want?.Where(x => scenes.All(s => s.name != x)) ?? Enumerable.Empty<string>()) Debug.LogError("SHEETS: there's no \"" + missing + "\"");

            var cam = new GameObject("Cam").AddComponent<Camera>();
            cam.backgroundColor = new Color(0.62f, 0.68f, 0.75f); cam.clearFlags = CameraClearFlags.SolidColor;
            cam.fieldOfView = 16f; cam.nearClipPlane = 1f; cam.farClipPlane = 400f;
            var sun = new GameObject("Sun").AddComponent<Light>(); sun.type = LightType.Directional; sun.intensity = 1.1f; sun.shadows = LightShadows.Soft; sun.shadowStrength = 0.6f;
            sun.transform.rotation = Quaternion.Euler(60, -30, 0);
            float shadows = QualitySettings.shadowDistance; QualitySettings.shadowDistance = 90f;
            RenderSettings.ambientLight = new Color(0.55f, 0.55f, 0.6f);
            var font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            Rink();
            var puck = MeshKit.Prim(PrimitiveType.Cylinder, "Puck", null, Vector3.zero, new Vector3(0.25f, 0.04f, 0.25f), Mats.Lit(new Color(0.02f, 0.02f, 0.02f), 0.3f)).transform;
            var label = new GameObject("Label").AddComponent<TextMesh>();
            label.font = font; label.GetComponent<MeshRenderer>().sharedMaterial = font.material; label.fontSize = 48; label.color = new Color(0.05f, 0.08f, 0.15f); label.anchor = TextAnchor.UpperLeft;
            label.transform.SetParent(cam.transform, false);

            var rt = new RenderTexture(S, S, 24) { antiAliasing = 4 }; cam.targetTexture = rt;
            var shot = new Texture2D(S, S, TextureFormat.RGB24, false);
            var wide = film ? new RenderTexture(1280, 720, 24) { antiAliasing = 8 } : null; var frame = film ? new Texture2D(1280, 720, TextureFormat.RGB24, false) : null;
            float clock = 0f; ModelSkater.Clock = () => clock;
            var onBlade = new PuckOnBlade(); var apart = new Apart(); int closeWas = 0, closeNow = 0; // (two men in the same place, in the clips of real play: before they're moved apart, and after)
            var csv = new StringBuilder(Measure.Head + "\n");
            foreach (var sc in scenes)
            {
                UnityEngine.Random.InitState(7);
                onBlade.Snap(); apart.Snap(); var benches = new Benches(); bool byBench = sc.name.Contains("bench"), byBox = sc.name.Contains("box"); var boxes = new Boxes(); var bodies = new Apart.Body[sc.men.Length];
                clock = 500f; // (the same moment for every sheet: his small random movements go by the clock)
                foreach (var m in sc.men)
                {
                    m.view = ModelSkater.TryMake(null, m.role, m.home, m.home ? new Color(0.05f, 0.15f, 0.45f) : new Color(0.6f, 0.08f, 0.1f), Color.white, font, m.home ? "TOR" : "MTL");
                    if (m.view != null) { m.view.cheerAs = sc.cheer; m.view.fallAs = sc.fall; m.view.kneelAs = sc.kneel; }
                    if (m.view == null) throw new Exception("no player models in Resources/Players (scripts/blender/make_players.py makes them)");
                }
                var sheet = new Texture2D(S * Cols, S * 4, TextureFormat.RGB24, false);
                int Frames = film ? Mathf.CeilToInt((sc.t1 - sc.t0) * 120f) + 1 : 12; if (film) Directory.CreateDirectory(Path.Combine(dir, sc.name));
                float t = sc.t0 - sc.lead, start = clock - t; int shown = 0; const float step = 1f / 60f;
                bool first = true;
                while (shown < Frames)
                {
                    float due = sc.t0 + (sc.t1 - sc.t0) * shown / (Frames - 1);
                    float dt = first ? 1e-4f : Mathf.Min(step, due - t);
                    // (a step no shorter than a millisecond, so the measures don't divide by nothing)
                    if (!first && dt < 1e-3f) dt = 1e-3f;
                    if (!first) t += dt;
                    clock = start + t;
                    var raw = sc.puck(t); ModelSkater carrier = null;
                    for (int i = 0; i < bodies.Length; i++) { var m = sc.men[i]; var n = m.at(t); bodies[i] = new Apart.Body { pos = n.pos, act = n.act, on = n.on, team = m.role.team == "ref" ? 2 : m.home ? 0 : 1, fixed_ = m.role.kind == "G" }; }
                    int Close() { int c = 0; if (sc.name.StartsWith("real") && !first && t >= sc.t0) for (int i = 0; i < bodies.Length; i++) for (int j = i + 1; j < bodies.Length; j++) if (bodies[i].on && bodies[j].on && !bodies[i].fixed_ && !bodies[j].fixed_ && bodies[i].act != Act.Fight && bodies[i].act != Act.Bench && bodies[j].act != Act.Bench && (bodies[i].pos - bodies[j].pos).magnitude < 1.4f) c++; return c; }
                    boxes.Doors(dt); if (byBox) { ArenaBuilder.Swing(doors[0], true, boxes.open[0]); ArenaBuilder.Swing(doors[1], false, boxes.open[1]); }
                    closeWas += Close();
                    apart.Step(bodies, sc.men.Select(m => (PlayerView)m.view).ToArray(), dt);
                    closeNow += Close();
                    foreach (var m in sc.men)
                    {
                        var n = m.at(t);
                        if (byBox && n.on && n.act == Act.Box) boxes.Coming(m.role.id, m.home, n.pos, n.vel);
                        if ((byBench || byBox && (!n.on ? boxes.Has(m.role.id) || m == sc.men[0] : n.act != Act.Box && boxes.Has(m.role.id))) && m.role.team != "ref")
                        {
                            float till = 99f; for (float u = 0.05f; (!n.on || Benches.Waiting(n.pos)) && u < 2.2f; u += 0.05f) if (m.at(t + u).on && !Benches.Waiting(m.at(t + u).pos)) { till = u; break; }
                            if (byBox) for (float u = 0.05f; !n.on && u < 3.2f; u += 0.05f) if (m.at(t + u).on) { till = u; break; }
                            var o = byBox ? boxes.Step(m.role.id, m.home, n.on, n.pos, till, dt) : benches.Step(m.role.id, m.home, m.role.kind == "G", n.on, n.vel.magnitude < 1f && (n.act == Act.Glide || n.act == Act.Skate), n.pos, till, n.pos, dt, sc.name == "bench-out");
                            if (!o.show) { bodies[Array.IndexOf(sc.men, m)].pos += o.pos; m.view.sit = 0f; m.view.over = -1f; }
                            else
                            {
                                m.view.gameObject.SetActive(true); m.view.floorY = o.floor; m.view.sit = o.sit; m.view.over = o.over; m.view.carrying = false; m.view.soon = default; m.view.slowest = 99f; m.view.rival = null; m.view.near.Clear();
                                m.view.velocity = o.vel.sqrMagnitude > 1e-6f ? o.vel : new Vector2(1e-3f, 0f);
                                m.view.Pose(o.pos, o.heading, Act.Bench, false, raw, dt);
                                continue;
                            }
                        }
                        m.view.gameObject.SetActive(n.on);
                        if (!n.on) continue;
                        m.view.velocity = n.vel.sqrMagnitude > 1e-6f ? n.vel : new Vector2(1e-3f, 0f); // (at exactly nothing he works it out from where he last was: the origin, the first time)
                        m.view.floorY = 0f;
                        m.view.carrying = n.carry; m.view.slowest = sc.name.StartsWith("real") ? n.slowest : Enumerable.Range(0, 8).Min(i => m.at(t + i * 0.1f).vel.magnitude); m.view.soon = sc.name.StartsWith("real") ? n.soon : Next(m, sc.puck, t); m.view.puckFree = n.free && !sc.men.Any(o => o != m && o.at(t).carry);
                        int who = Array.IndexOf(sc.men, m); var moved = apart.Moved(who); m.view.soon.comeAt -= new Vector3(moved.x, 0f, moved.y);
                        m.view.Pose(bodies[who].pos, n.heading, n.act, n.has, n.carry && !first ? puck.position : raw, dt);
                        if (n.carry || m.view.Holding || m.view.Caught) carrier = m.view;
                    }
                    puck.position = onBlade.Place(raw, carrier, dt);
                    foreach (var m in sc.men)
                    {
                        if (!m.view.gameObject.activeSelf) continue;
                        if (m.m == null && sc == scenes[0]) Debug.Log("GIRTH " + m.view.Girths);
                        m.m ??= new Measure(m.view);
                        m.m.Step(m.view.transform, dt, t - sc.t0, t >= sc.t0 && !first, m.at(t).carry, puck.position, sc.men.Where(o => o != m && o.m != null && o.view.gameObject.activeSelf).Select(o => o.m));
                    }
                    first = false;
                    if (t < due - 1e-4f) continue;
                    // the picture: side (from his right, as the main camera has it when he's going to the right), then front
                    var at = sc.men.Length > 1 && !sc.name.StartsWith("real") ? sc.men.Aggregate(Vector3.zero, (v, m) => v + m.view.transform.position) / sc.men.Length : sc.men[sc.focus].view.transform.position;
                    var look = at + Vector3.up * (sc.height * 0.36f);
                    var baked = sc.men.Where(m => m.view.gameObject.activeSelf).SelectMany(m => m.view.GetComponentsInChildren<SkinnedMeshRenderer>()).Where(r => r.name != "Far").Select(Bake).ToList();
                    float far = sc.height / 2f / Mathf.Tan(8f * Mathf.Deg2Rad);
                    if (film)
                    {
                        // (from in front of him on his stick side, where the swing is; a goalie or an official from straight ahead, near enough)
                        cam.transform.position = look + (Quaternion.Euler(0, -sc.facing, 0) * (sc.men[0].role.kind == "F" || sc.men[0].role.kind == "D" ? new Vector3(0.62f, 0, -1f) : new Vector3(1.1f, 0, -0.35f)) + Vector3.up * 0.24f).normalized * far * 1.02f; cam.transform.LookAt(look);
                        label.text = ""; cam.targetTexture = wide; cam.Render(); RenderTexture.active = wide; frame.ReadPixels(new Rect(0, 0, 1280, 720), 0, 0); frame.Apply(); RenderTexture.active = null; cam.targetTexture = rt;
                        File.WriteAllBytes(Path.Combine(dir, sc.name, shown.ToString("0000") + ".jpg"), frame.EncodeToJPG(95));
                    }
                    for (int view = 0; view < 2 && !film; view++)
                    {
                        var dirn = Quaternion.Euler(0, -sc.facing, 0) * (view == 0 ? new Vector3(0, 0, -1f) : new Vector3(1f, 0, 0));
                        cam.transform.position = look + (dirn + Vector3.up * 0.16f).normalized * far;
                        cam.transform.LookAt(look);
                        label.text = (shown == 0 && view == 0 ? sc.title + "\n" : "") + (t - sc.t0).ToString("0.00", CultureInfo.InvariantCulture) + " s " + (view == 0 ? "side" : "front");
                        label.characterSize = 0.0062f; label.transform.localPosition = new Vector3(-0.272f, 0.276f, 2f); label.transform.localRotation = Quaternion.identity;
                        cam.Render();
                        RenderTexture.active = rt; shot.ReadPixels(new Rect(0, 0, S, S), 0, 0); shot.Apply(); RenderTexture.active = null;
                        int row = shown / Cols * 2 + view;
                        sheet.SetPixels(shown % Cols * S, (3 - row) * S, S, S, shot.GetPixels());
                    }
                    foreach (var (go, mesh, smr) in baked) { smr.enabled = true; Object.DestroyImmediate(go); Object.DestroyImmediate(mesh); }
                    shown++;
                }
                if (!film) { sheet.Apply(); File.WriteAllBytes(Path.Combine(dir, sc.name + ".png"), sheet.EncodeToPNG()); }
                Object.DestroyImmediate(sheet);
                foreach (var m in sc.men) if (m.m != null && m.m.armIn > 0.25f) Debug.Log("ARM " + sc.name + " " + m.role.kind + " " + (m.m.armIn * 12f).ToString("0.0") + " in at " + m.m.armAt.ToString("0.00") + " " + m.at(sc.t0 + m.m.armAt).act + " " + m.m.armOf);
                foreach (var m in sc.men) if (m.m != null && m.m.through > 0) Debug.Log("THROUGH " + sc.name + " " + m.role.kind + " " + m.role.team + ": " + (int)m.m.through + " of " + (int)m.m.throughN + ", himself " + (int)m.m.own);
                foreach (var m in sc.men) { if (m.m != null) csv.AppendLine(m.m.Row(sc.name, m.role.kind + " " + m.role.team)); Object.DestroyImmediate(m.view.gameObject); }
                Debug.Log("SHEET " + sc.name);
            }
            ModelSkater.Clock = () => Time.time;
            QualitySettings.shadowDistance = shadows; // (or it's saved into the project)
            // (sheets from an earlier run that weren't made again keep their measures)
            var table = Path.Combine(dir, "measures.csv");
            if (File.Exists(table)) foreach (var line in File.ReadAllLines(table).Skip(1)) if (scenes.All(x => x.name != line.Split(',')[0])) csv.AppendLine(line);
            File.WriteAllText(table, csv.ToString());
            // a page to look through them all
            var page = new StringBuilder("<!doctype html><meta charset=utf-8><title>Animation sheets</title><style>body{font:16px sans-serif;margin:24px;background:#eef1f5}img{width:100%;max-width:1500px;display:block}</style>");
            foreach (var png in Directory.GetFiles(dir, "*.png").Select(Path.GetFileNameWithoutExtension).OrderBy(x => x.StartsWith("real") ? 1 : 0).ThenBy(x => x)) page.Append("<h2 id=\"" + png + "\">" + png + "</h2><img loading=lazy src=\"" + png + ".png\">");
            File.WriteAllText(Path.Combine(dir, "index.html"), page.ToString());
            if (closeWas > 0) Debug.Log("CLOSE two men within 1.4 feet, frames: " + closeWas + " in the game's positions, " + closeNow + " as drawn");
            Debug.Log("SHEETS written to " + dir + ": " + scenes.Count);
        }

        /// His mesh as it's posed now, standing in for the live one (batch mode doesn't re-skin it).
        static (GameObject go, Mesh mesh, SkinnedMeshRenderer smr) Bake(SkinnedMeshRenderer smr)
        {
            var mesh = new Mesh(); smr.BakeMesh(mesh, true);
            var go = new GameObject("Baked");
            go.transform.SetParent(smr.transform.parent, false);
            go.transform.localPosition = smr.transform.localPosition; go.transform.localRotation = smr.transform.localRotation;
            go.AddComponent<MeshFilter>().sharedMesh = mesh;
            go.AddComponent<MeshRenderer>().sharedMaterials = smr.sharedMaterials;
            smr.enabled = false;
            return (go, mesh, smr);
        }

        /// The ice with a line every five feet (so a sliding skate shows), and the boards.
        static readonly Transform[] doors = new Transform[2];
        static void Rink()
        {
            const int N = 128;
            var tex = new Texture2D(N, N, TextureFormat.RGB24, true) { wrapMode = TextureWrapMode.Repeat, anisoLevel = 8 };
            for (int y = 0; y < N; y++) for (int x = 0; x < N; x++) tex.SetPixel(x, y, x < 3 || y < 3 ? new Color(0.45f, 0.6f, 0.8f) : new Color(0.93f, 0.95f, 0.97f));
            tex.Apply();
            var ice = Mats.Lit(Color.white, 0.1f, 0f, tex); ice.mainTextureScale = new Vector2(40f, 40f);
            MeshKit.Prim(PrimitiveType.Quad, "Ice", null, Vector3.zero, new Vector3(200f, 200f, 1f), ice, Quaternion.Euler(90, 0, 0));
            var wall = Mats.Lit(new Color(0.88f, 0.9f, 0.93f), 0.2f); var kick = Mats.Lit(new Color(0.95f, 0.8f, 0.15f), 0.2f);
            var o = MeshKit.Outline(100f, 42.5f, 28f);
            MeshKit.Prim(PrimitiveType.Cube, "BenchFloor", null, new Vector3(-18f, 0.4f, ArenaBuilder.HW + 4f), new Vector3(28f, 0.8f, 6.5f), Mats.Lit(new Color(0.3f, 0.3f, 0.34f))); MeshKit.Prim(PrimitiveType.Cube, "Bench", null, new Vector3(-18f, 1.9f, ArenaBuilder.HW + 6.2f), new Vector3(28f, 0.4f, 1.6f), Mats.Lit(new Color(0.2f, 0.2f, 0.25f)));
            MeshKit.Obj("Boards", null, MeshKit.Wall(o, 0f, 0.6f, 3.5f, gaps: ArenaBuilder.BoxGaps), wall); MeshKit.Obj("Kickplate", null, MeshKit.Wall(o, 0f, 0f, 0.6f, gaps: ArenaBuilder.BoxGaps), kick); MeshKit.Obj("Back", null, MeshKit.Wall(o, 0.5f, 0f, 3.5f, false, gaps: ArenaBuilder.BoxGaps), wall);
            doors[0] = ArenaBuilder.Door(null, true, kick, wall); doors[1] = ArenaBuilder.Door(null, false, kick, wall);
            foreach (float x in new[] { -8.5f, 8.5f }) { MeshKit.Prim(PrimitiveType.Cube, "BoxFloor", null, new Vector3(x, 0.4f, -ArenaBuilder.HW - 4f), new Vector3(9f, 0.8f, 6.5f), Mats.Lit(new Color(0.3f, 0.3f, 0.34f))); MeshKit.Prim(PrimitiveType.Cube, "BoxSeat", null, new Vector3(x, 1.9f, -ArenaBuilder.HW - 6.2f), new Vector3(9f, 0.4f, 1.6f), Mats.Lit(new Color(0.2f, 0.2f, 0.25f))); }
        }

        public static void Run()
        {
            var cam = new GameObject("Cam").AddComponent<Camera>();
            cam.backgroundColor = new Color(0.82f, 0.86f, 0.9f); cam.clearFlags = CameraClearFlags.SolidColor;
            cam.fieldOfView = 32f;
            var sun = new GameObject("Sun").AddComponent<Light>(); sun.type = LightType.Directional; sun.intensity = 1.2f;
            sun.transform.rotation = Quaternion.Euler(50, -30, 0);
            RenderSettings.ambientLight = new Color(0.55f, 0.55f, 0.6f);
            var font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            var role = new RoleData { id = 3, team = "home", kind = "F", number = 34, name = "Test Shooter" };
            var s = ModelSkater.TryMake(null, role, true, new Color(0.05f, 0.15f, 0.45f), Color.white, font, "TOR");
            if (s == null) { Debug.LogError("POSES: no player model"); EditorApplication.Exit(1); return; }

            // each row: an act and the times to show (game seconds into it); each frame from the side, then from in front
            var rows = new (int act, float[] at, string name)[]
            {
                (Act.Shoot, new[] { 0f, 0.25f, 0.45f, 0.55f, 0.65f, 0.8f, 0.95f }, "wrist"),
                (Act.Slap, new[] { 0f, 0.3f, 0.6f, 0.7f, 0.8f, 0.95f, 1.15f }, "slap"),
            };
            int cols = 7;
            var sheet = new Texture2D(W * cols, H * rows.Length * 2, TextureFormat.RGB24, false);
            var rt = new RenderTexture(W, H, 24); cam.targetTexture = rt;
            var shot = new Texture2D(W, H, TextureFormat.RGB24, false);
            for (int r = 0; r < rows.Length; r++)
            {
                for (int c = 0; c < cols; c++)
                {
                    // settle gliding, then run the act up to this moment in small steps (the hands ease, so step it as the game does)
                    var pos = Vector2.zero; float heading = 0f; // facing +x (the net)
                    var puck = new Vector3(1.6f, 0.08f, 0f);
                    for (int i = 0; i < 30; i++) s.Pose(pos, heading, Act.Glide, true, puck, 1f / 30f);
                    float t = 0f, target = rows[r].at[c];
                    s.Pose(pos, heading, rows[r].act, true, puck, 1e-4f);
                    while (t < target - 1e-4f) { float dt = Mathf.Min(1f / 60f, target - t); s.Pose(pos, heading, rows[r].act, true, puck, dt); t += dt; }
                    for (int view = 0; view < 2; view++)
                    {
                        var at = new Vector3(0, 3f, 0);
                        cam.transform.position = view == 0 ? new Vector3(0, 4.5f, -16f) : new Vector3(14f, 4.5f, -4f);
                        cam.transform.LookAt(at);
                        Baked(s, cam);
                        RenderTexture.active = rt;
                        shot.ReadPixels(new Rect(0, 0, W, H), 0, 0); shot.Apply();
                        RenderTexture.active = null;
                        int y0 = (rows.Length * 2 - 1 - (r * 2 + view)) * H;
                        sheet.SetPixels(c * W, y0, W, H, shot.GetPixels());
                    }
                }
            }
            sheet.Apply();
            var path = Path.Combine(Directory.GetCurrentDirectory(), "Logs", "poses.png");
            File.WriteAllBytes(path, sheet.EncodeToPNG());
            Debug.Log("POSES written to " + path);
        }
    }
}
