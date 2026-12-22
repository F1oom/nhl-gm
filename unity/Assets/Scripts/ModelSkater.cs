// A player made in Blender (scripts/blender/make_players.py -> Resources/Players): a real
// body and face in hockey gear, on the game-engine skeleton. The game dresses him in his
// club's uniform (home dark, visitors white; stripes on the hem, the sleeves and the socks;
// his name and number on the back; the crest on the chest) and poses the skeleton every
// frame with the same motion as the procedural figures (Skater.cs): the stride, crossovers,
// backward skating, the stick on the ice with both hands on it, shots, passes, checks, the
// faceoff crouch, celebrations, the goalie's stance and butterfly, the head following the
// puck. Bones are turned in world space from their rest pose (two-bone IK for the legs and
// arms), so the skeleton's own axes don't matter.
using System.Collections.Generic;
using UnityEngine;

namespace Nhl3D
{
    public abstract class PlayerView : MonoBehaviour
    {
        public float floorY; // the floor he stands on (the ice, or the bench's floor)
        public Vector2 velocity; // his velocity (feet a second, on the ice), from the timeline's curve
        public abstract void Pose(Vector2 pos, float heading, int act, bool hasPuck, Vector3 puck, float dt);
        public virtual void SetCrest(Texture tex) { }
        /// The picture jumps in time (into or out of a replay): no smoothing across it.
        public virtual void Snap() { }
    }

    public class ModelSkater : PlayerView
    {
        const float M = 3.28084f; // the models are in metres, the rink in feet
        public bool goalie, official;
        Transform holder, pelvis, spine1, spine2, spine3, head, thighL, calfL, footL, thighR, calfR, footR, armL, foreL, handL, armR, foreR, handR, stick, blade;
        readonly List<(Transform t, Quaternion r, Vector3 p)> rest = new List<(Transform, Quaternion, Vector3)>();
        Quaternion footRestL, footRestR; float footY, pelvisY;
        float phase, speed, speedRaw, accel, yaw, yawVel, velYaw, turnRate, actStart, backBlend, stopTimer, stopSide = 1f;
        Vector3 lastPos, vel, puckAt;
        Vector3 curL, curR, curEnd; bool handsInit; // the hands and the stick blade, smoothed in his own frame
        float punchSeed = -1f;
        float actT; // game seconds into what he's doing now (a shot's wind-up and release line up with the puck at any speed)
        float lastFight = -99f; // when he last had his gloves off (the stick stays on the ice until he's off to the box)
        int act = -1;
        bool first = true;
        /// The ice spray thrown up by a hockey stop (one system for the whole rink, set by the bridge).
        public static ParticleSystem Spray;
        Material jerseyMat;
        string tri = "";

        // --- making one ---------------------------------------------------------------------

        static readonly Dictionary<string, (Mesh mesh, Layout layout)> prepared = new Dictionary<string, (Mesh, Layout)>();
        struct Layout { public float shoulderY, neckY; }

        /// Clubs whose home sweater is their lighter colour (most wear the darker one at home).
        static readonly HashSet<string> LightAtHome = new HashSet<string> { "NSH", "MTL", "WSH", "FLA", "NJD", "PHI" };
        /// Clubs whose sweaters have a shoulder yoke in the dark colour: (at home, on the road).
        static readonly Dictionary<string, (bool home, bool road)> Yokes = new Dictionary<string, (bool, bool)>
        {
            ["BOS"] = (false, true), ["EDM"] = (false, true), ["NSH"] = (true, false), ["CHI"] = (false, false), ["PIT"] = (false, true),
        };
        /// The stripes on a sweater's hem, its sleeves and the socks, as each club has them: the pattern's letter, and a band across the
        /// chest. In metres up from the edge: two bands in the stripe colour, two in the other one.
        static readonly Dictionary<char, (Vector4 a, Vector4 b)> Patterns = new Dictionary<char, (Vector4, Vector4)>
        {
            ['T'] = (new Vector4(0.045f, 0.07f, 0.1f, 0.125f), new Vector4(0.07f, 0.1f, 0, 0)), // three touching
            ['D'] = (new Vector4(0.045f, 0.072f, 0.095f, 0.122f), Vector4.zero), // two apart
            ['S'] = (new Vector4(0.06f, 0.115f, 0, 0), new Vector4(0.045f, 0.06f, 0.115f, 0.13f)), // a wide one, edged
            ['O'] = (new Vector4(0.05f, 0.105f, 0, 0), Vector4.zero), // one
            ['H'] = (new Vector4(-1f, 0.07f, 0, 0), new Vector4(0.07f, 0.09f, 0, 0)), // the whole hem
            ['G'] = (new Vector4(0.035f, 0.055f, 0.115f, 0.135f), new Vector4(0.075f, 0.095f, 0, 0)), // three apart
            ['N'] = (Vector4.zero, Vector4.zero),
        };
        static readonly Dictionary<string, char> Stripes = new Dictionary<string, char>
        {
            ["ANA"] = 'S', ["BOS"] = 'T', ["BUF"] = 'T', ["CGY"] = 'S', ["CAR"] = 'H', ["CHI"] = 'T', ["COL"] = 'H', ["CBJ"] = 'S', ["DAL"] = 'O', ["DET"] = 'O', ["EDM"] = 'T',
            ["FLA"] = 'S', ["LAK"] = 'O', ["MIN"] = 'S', ["MTL"] = 'S', ["NSH"] = 'O', ["NJD"] = 'S', ["NYI"] = 'T', ["NYR"] = 'T', ["OTT"] = 'G', ["PHI"] = 'H', ["PIT"] = 'G',
            ["SJS"] = 'S', ["SEA"] = 'S', ["STL"] = 'T', ["TBL"] = 'O', ["TOR"] = 'D', ["UTA"] = 'G', ["VAN"] = 'S', ["VGK"] = 'H', ["WSH"] = 'D', ["WPG"] = 'G',
        };
        static Texture2D folds;
        /// The creases of loose cloth: a tiling normal map (alpha: how high the cloth stands), long down the cloth and wandering.
        static Texture2D Folds()
        {
            if (folds) return folds;
            const int N = 256; const float T = 6.28318f;
            var h = new float[N * N]; var rnd = new System.Random(7);
            for (int k = 0; k < 9; k++)
            {
                int fx = 1 + rnd.Next(5), fy = rnd.Next(5) - 2, wx = 1 + rnd.Next(2), wy = 1 + rnd.Next(3); float p0 = (float)rnd.NextDouble() * T, p1 = (float)rnd.NextDouble() * T, amp = 1f / (0.6f + fx * 0.55f);
                for (int y = 0; y < N; y++) for (int x = 0; x < N; x++)
                {
                    float u = x / (float)N, v = y / (float)N, s = Mathf.Sin(T * (fx * u + fy * v) + p0 + 1.5f * Mathf.Sin(T * (wx * u + wy * v) + p1));
                    float where = 0.5f + 0.5f * Mathf.Sin(T * (wy * v + (wx - 1) * u) + p1 * 1.7f); // (a crease comes and goes along its length)
                    h[y * N + x] += amp * Mathf.Pow(1f - Mathf.Abs(s), 2.2f) * where;
                }
            }
            float most = 0f; foreach (var a in h) most = Mathf.Max(most, a);
            var px = new Color[N * N];
            for (int y = 0; y < N; y++) for (int x = 0; x < N; x++)
            {
                float H(int i, int j) => h[((j + N) % N) * N + (i + N) % N] / most;
                var n = new Vector3(-(H(x + 1, y) - H(x - 1, y)) * 11f, -(H(x, y + 1) - H(x, y - 1)) * 11f, 1f).normalized;
                px[y * N + x] = new Color(n.x * 0.5f + 0.5f, n.y * 0.5f + 0.5f, n.z * 0.5f + 0.5f, H(x, y));
            }
            folds = new Texture2D(N, N, TextureFormat.RGBA32, true, true) { wrapMode = TextureWrapMode.Repeat, filterMode = FilterMode.Trilinear, anisoLevel = 4 };
            folds.SetPixels(px); folds.Apply(true, true);
            return folds;
        }
        static Texture2D weave;
        /// The woven mesh of a hockey sweater, as a small tiling normal map (made once).
        static Texture2D Weave()
        {
            if (weave) return weave;
            const int N = 64;
            weave = new Texture2D(N, N, TextureFormat.RGBA32, true, true) { wrapMode = TextureWrapMode.Repeat, filterMode = FilterMode.Trilinear, anisoLevel = 4 };
            float H(int x, int y)
            {
                // a grid of small round holes in a knit
                float u = (x % 16) / 16f - 0.5f, v = (y % 16) / 16f - 0.5f;
                float hole = Mathf.Clamp01(1f - Mathf.Sqrt(u * u + v * v) / 0.28f);
                float knit = 0.15f * Mathf.Sin(x * 0.785f) * Mathf.Sin(y * 0.785f);
                return -hole * hole + knit;
            }
            var px = new Color[N * N];
            for (int y = 0; y < N; y++) for (int x = 0; x < N; x++)
            {
                float dx = H((x + 1) % N, y) - H((x + N - 1) % N, y), dy = H(x, (y + 1) % N) - H(x, (y + N - 1) % N);
                var n = new Vector3(-dx * 1.5f, -dy * 1.5f, 1f).normalized;
                px[y * N + x] = new Color(n.x * 0.5f + 0.5f, n.y * 0.5f + 0.5f, n.z * 0.5f + 0.5f, 1);
            }
            weave.SetPixels(px); weave.Apply(true, true);
            return weave;
        }

        public static ModelSkater TryMake(Transform parent, RoleData role, bool home, Color primary, Color secondary, Font font, string tri = "")
        {
            bool goalie = role.kind == "G", official = role.kind == "ref" || role.kind == "lines";
            // a body for him, the same every game (by his id): eight skaters, two goalies, two officials
            string kind = goalie ? "goalie_" : official ? "official_" : "skater_", letters = goalie || official ? "ab" : "abcdefgh";
            // (one whose face goes with his skin, when the app has told us it: skin.ts)
            if (role.skin >= 0 && !goalie && !official) letters = role.body.Length == 1 && letters.Contains(role.body) ? role.body : role.skin >= 2 ? "bhc" : role.skin == 1 ? "ac" : "acefg";
            else if (role.skin >= 2 && official) letters = "b";
            string variant = kind + letters[Mathf.Abs(role.id * 7919) % letters.Length];
            var prefab = Resources.Load<GameObject>("Players/" + variant);
            if (prefab == null) { variant = kind + "a"; prefab = Resources.Load<GameObject>("Players/" + variant); } // (a build from before the others)
            if (prefab == null) return null;
            if (!Application.isPlaying) Rig.Apply(); // (the pose sheets have no arena to light him)
            var go = new GameObject($"{role.kind} {role.name}");
            go.transform.SetParent(parent, false);
            var s = go.AddComponent<ModelSkater>();
            s.goalie = goalie; s.official = official;
            // the club's dark colour (home sweaters, breezers, helmets, gloves) and its accent
            bool swap = secondary.grayscale < primary.grayscale && !LightAtHome.Contains(tri);
            s.tri = tri;
            s.Build(prefab, variant, role, home, swap ? secondary : primary, swap ? primary : secondary, font);
            return s;
        }

        static Transform Find(Transform t, string name)
        {
            if (t.name == name) return t;
            foreach (Transform c in t) { var f = Find(c, name); if (f) return f; }
            return null;
        }

        void Build(GameObject prefab, string variant, RoleData role, bool home, Color primary, Color secondary, Font font)
        {
            holder = new GameObject("Model").transform;
            holder.SetParent(transform, false);
            var model = Instantiate(prefab, holder);
            model.name = variant;
            var smr = model.GetComponentInChildren<SkinnedMeshRenderer>();
            smr.updateWhenOffscreen = false;
            Transform F(string n) => Find(model.transform, n);
            pelvis = F("pelvis"); spine1 = F("spine_01"); spine2 = F("spine_02"); spine3 = F("spine_03"); head = F("head");
            thighL = F("thigh_l"); calfL = F("calf_l"); footL = F("foot_l"); thighR = F("thigh_r"); calfR = F("calf_r"); footR = F("foot_r");
            armL = F("upperarm_l"); foreL = F("lowerarm_l"); handL = F("hand_l"); armR = F("upperarm_r"); foreR = F("lowerarm_r"); handR = F("hand_r");
            // face him down +z (his toes point where he's going), then lay out the uniform in his frame, in metres
            var ball = F("ball_l");
            var fwd = ball.position - footL.position; fwd.y = 0;
            holder.localRotation = Quaternion.FromToRotation(fwd.normalized, Vector3.forward);
            if (!prepared.TryGetValue(variant, out var prep)) { prep = Prepare(smr, transform); prepared[variant] = prep; }
            smr.sharedMesh = prep.mesh;
            var farSmr = FarModel(model.transform, variant); // (the same man with an eighth of the triangles, for the cameras up in the stands)
            // the blades on the ice; then to feet
            float minY = float.MaxValue;
            foreach (var v in prep.mesh.vertices) minY = Mathf.Min(minY, transform.InverseTransformPoint(smr.transform.TransformPoint(v)).y);
            holder.localPosition = new Vector3(0, -minY * M, 0);
            holder.localScale = Vector3.one * M;
            Dress(smr, variant, role, home, primary, secondary, font, prep.layout);
            foreach (var r in new[] { smr, farSmr }) if (r) r.localBounds = Around(r);
            if (farSmr)
            {
                farSmr.sharedMaterials = new[] { smr.sharedMaterials[0], smr.sharedMaterials[2] };
                var lod = holder.gameObject.AddComponent<LODGroup>();
                lod.SetLODs(new[] { new LOD(0.17f, new Renderer[] { smr }), new LOD(0f, new Renderer[] { farSmr }) });
                lod.localReferencePoint = new Vector3(0, 1f, 0); lod.size = 2f;
            }
            Contact.Add(this, footL, footR, pelvis);
            foreach (var t in new[] { pelvis, spine1, spine2, spine3, head, thighL, calfL, footL, thighR, calfR, footR, armL, foreL, handL, armR, foreR, handR })
                if (t) rest.Add((t, t.localRotation, t.localPosition));
            footRestL = Quaternion.Inverse(transform.rotation) * footL.rotation;
            footRestR = Quaternion.Inverse(transform.rotation) * footR.rotation;
            footY = transform.InverseTransformPoint(footL.position).y;
            pelvisY = transform.InverseTransformPoint(pelvis.position).y;
            if (!official) { MakeStick(); StickLook.Dress(stick, blade, goalie, role.id, official ? Color.black : primary); }
            lastPos = transform.position;
        }

        /// The parts of him that go into the one material, by the start of their material's name in the model (the first that fits), each at its place
        /// in the shader's list (Kit.shader: 0 to 5 are the uniform, 6 and 7 have textures).
        static readonly (string name, int slot)[] Parts =
        {
            ("JerseySleeve", 1), ("PadsTrim", 18), ("PadsAccent", 19), ("PadsStrap", 13), ("Cuff", 17), ("Trim", 18), ("Accent", 19), ("Webbing", 20),
            ("Jersey", 0), ("Pants", 2), ("Socks", 3), ("Boots", 5), ("Skin", 6), ("Eyes", 7), ("Hair", 9), ("Gloves", 10),
            ("Helmet", 11), ("Tongue", 12), ("Strap", 13), ("Holder", 14), ("Blade", 15), ("Cage", 15), ("Pads", 16),
        };
        const int Slots = 22, Plain = 21;
        static int SlotOf(string material)
        {
            foreach (var (name, slot) in Parts) if (material.StartsWith(name) && !material.StartsWith("Eyebrows")) return slot;
            return Plain;
        }

        /// The model's many materials brought down to three: him (0), his eyebrows (1, see-through at the edges) and his visor (2, clear).
        static Mesh Merge(SkinnedMeshRenderer smr, out int[] slots)
        {
            var src = smr.sharedMesh; var mats = smr.sharedMaterials;
            var v = src.vertices; var nm = src.normals; var tg = src.tangents; var uv = src.uv; var bw = src.boneWeights; var cl = src.colors; // (red: how thick his beard grows there)
            var nv = new List<Vector3>(); var nn = new List<Vector3>(); var nt = new List<Vector4>(); var nu = new List<Vector2>(); var nb = new List<BoneWeight>(); var nc = new List<Color>(); var ns = new List<int>();
            var tris = new[] { new List<int>(), new List<int>(), new List<int>() };
            for (int sm = 0; sm < src.subMeshCount; sm++)
            {
                string mn = sm < mats.Length && mats[sm] ? mats[sm].name : "";
                int into = mn.StartsWith("Eyebrows") ? 1 : mn.StartsWith("Visor") ? 2 : 0, slot = into == 0 ? SlotOf(mn) : Plain;
                var map = new Dictionary<int, int>(); // (a corner shared by two materials becomes two)
                foreach (var i in src.GetTriangles(sm))
                {
                    if (!map.TryGetValue(i, out int k))
                    {
                        map[i] = k = nv.Count;
                        nv.Add(v[i]); nn.Add(nm[i]); nt.Add(i < tg.Length ? tg[i] : new Vector4(1, 0, 0, 1)); nu.Add(i < uv.Length ? uv[i] : Vector2.zero); nb.Add(bw[i]); nc.Add(i < cl.Length ? cl[i] : Color.clear); ns.Add(slot);
                    }
                    tris[into].Add(k);
                }
            }
            var m = new Mesh { name = src.name };
            if (nv.Count > 65000) m.indexFormat = UnityEngine.Rendering.IndexFormat.UInt32;
            m.SetVertices(nv); m.SetNormals(nn); m.SetTangents(nt); m.SetUVs(0, nu); m.SetColors(nc);
            m.boneWeights = nb.ToArray(); m.bindposes = src.bindposes;
            m.subMeshCount = 3;
            for (int k = 0; k < 3; k++) m.SetTriangles(tris[k], k);
            m.RecalculateBounds();
            slots = ns.ToArray();
            return m;
        }

        static readonly Dictionary<string, Mesh> preparedFar = new Dictionary<string, Mesh>();
        /// The far-off version of this man (scripts/blender/make_far.py), hung on the same bones; null in a build without them.
        SkinnedMeshRenderer FarModel(Transform model, string variant)
        {
            var prefab = Resources.Load<GameObject>($"Players/{variant}_far");
            if (!prefab) return null;
            var go = Instantiate(prefab, model.parent);
            var was = go.GetComponentInChildren<SkinnedMeshRenderer>();
            var bones = new Transform[was.bones.Length];
            for (int i = 0; i < bones.Length; i++) bones[i] = (was.bones[i] ? Find(model, was.bones[i].name) : null) ?? pelvis;
            if (!preparedFar.TryGetValue(variant, out var mesh))
            {
                mesh = Prepare(was, transform).Item1;
                // both stand in the same rest pose here, so each bone can take hold of this mesh where it is
                var bind = new Matrix4x4[bones.Length];
                for (int i = 0; i < bones.Length; i++) bind[i] = bones[i].worldToLocalMatrix * was.transform.localToWorldMatrix;
                mesh.bindposes = bind;
                mesh.subMeshCount = 3; var visor = mesh.GetTriangles(2); mesh.subMeshCount = 2; mesh.SetTriangles(visor, 1); // (no eyebrows out there)
                preparedFar[variant] = mesh;
            }
            var far = new GameObject("Far").AddComponent<SkinnedMeshRenderer>();
            far.transform.SetParent(model, false);
            far.sharedMesh = mesh; far.bones = bones; far.rootBone = pelvis;
            go.SetActive(false); Destroy(go);
            return far;
        }

        /// Room for any pose he can get into, round his hips (so nobody has to measure him every frame).
        static Bounds Around(SkinnedMeshRenderer r)
        {
            var root = r.rootBone ? r.rootBone : r.transform;
            float unit = 1f / Mathf.Max(1e-5f, root.lossyScale.x); // a foot, in the root bone's own units
            return new Bounds(Vector3.zero, Vector3.one * (14f * unit));
        }

        /// The uniform's layout, once per model: how far each vertex is from the hem, cuff or sock bottom, and where it sits on the body.
        static (Mesh, Layout) Prepare(SkinnedMeshRenderer smr, Transform frame)
        {
            var mesh = Merge(smr, out var slots);
            var verts = mesh.vertices;
            var beard = mesh.colors; mesh.colors = null;
            var bones = smr.bones;
            int n = verts.Length;
            var p = new Vector3[n];
            for (int i = 0; i < n; i++) p[i] = frame.InverseTransformPoint(smr.transform.TransformPoint(verts[i]));
            var part = new int[n];
            for (int i = 0; i < n; i++) part[i] = slots[i] <= 5 ? slots[i] : -1;
            Vector3 P(string name) { foreach (var b in bones) if (b && b.name == name) return frame.InverseTransformPoint(b.position); return Vector3.zero; }
            var wristL = P("hand_l"); var elbowL = P("lowerarm_l"); var wristR = P("hand_r"); var elbowR = P("lowerarm_r");
            float hem = float.MaxValue, pantsMin = float.MaxValue, pantsTop = float.MinValue, sockMin = float.MaxValue, cuffL = float.MaxValue, cuffR = float.MaxValue, soleL = float.MaxValue, soleR = float.MaxValue;
            var thighL = P("thigh_l"); var thighR = P("thigh_r");
            var footMidL = (P("foot_l") + P("ball_l")) / 2; var footMidR = (P("foot_r") + P("ball_r")) / 2;
            
            // (his left is at -x in the model as it comes in, so ask the skeleton)
            bool Left(Vector3 q) => q.x > 0 == wristL.x > 0;
            var shoulderL = P("upperarm_l"); var shoulderR = P("upperarm_r");
            // up the sleeve from the wrist, round the bend at the elbow, and which way out from the arm a point is
            float Up(Vector3 q, out Vector2 way)
            {
                Vector3 w = Left(q) ? wristL : wristR, e = Left(q) ? elbowL : elbowR, sh = Left(q) ? shoulderL : shoulderR;
                Vector3 fore = (e - w).normalized, up = (sh - e).normalized; bool upper = Vector3.Dot(q - e, (fore + up).normalized) > 0f; var ax = upper ? up : fore;
                var side = Vector3.Cross(fore, up).normalized; var d = q - e; way = new Vector2(Vector3.Dot(d, side), Vector3.Dot(d, Vector3.Cross(ax, side)));
                return (e - w).magnitude + Vector3.Dot(d, ax);
            }
            for (int i = 0; i < n; i++)
            {
                switch (part[i])
                {
                    case 0: hem = Mathf.Min(hem, p[i].y); break;
                    case 1: if (Left(p[i])) cuffL = Mathf.Min(cuffL, Up(p[i], out _)); else cuffR = Mathf.Min(cuffR, Up(p[i], out _)); break;
                    case 2: pantsMin = Mathf.Min(pantsMin, p[i].y); pantsTop = Mathf.Max(pantsTop, p[i].y); break;
                    case 5: if (Left(p[i])) soleL = Mathf.Min(soleL, p[i].y); else soleR = Mathf.Min(soleR, p[i].y); break;
                    case 3: sockMin = Mathf.Min(sockMin, p[i].y); break;
                }
            }
            var band = new List<Vector4>(n); var bind = new List<Vector4>(n);
            for (int i = 0; i < n; i++)
            {
                float b = 0, by = 0, bz = 0;
                switch (part[i])
                {
                    case 0: b = p[i].y - hem; break;
                    case 1: { b = Up(p[i], out var way) - (Left(p[i]) ? cuffL : cuffR); by = way.x; bz = way.y; } break;
                    case 2:
                        b = p[i].y - pantsMin; by = pantsTop - p[i].y;
                        { var hip = Left(p[i]) ? thighL : thighR; float ox = (p[i].x - hip.x) * Mathf.Sign(hip.x), oz = p[i].z - hip.z; bz = ox / Mathf.Max(0.01f, Mathf.Sqrt(ox * ox + oz * oz)); }
                        break;
                    case 5:
                        { var fm = Left(p[i]) ? footMidL : footMidR; b = p[i].y - (Left(p[i]) ? soleL : soleR); by = p[i].x - fm.x; bz = p[i].z - fm.z; }
                        break;
                    case 3: b = p[i].y - sockMin; break;
                }
                band.Add(new Vector4(b, by, bz, slots[i] == 6 ? beard[i].r : 0f));
                bind.Add(new Vector4(p[i].x, p[i].y, p[i].z, part[i] < 0 ? slots[i] : part[i]));
            }
            mesh.SetUVs(2, band);
            mesh.SetUVs(3, bind);
            return (mesh, new Layout { shoulderY = P("upperarm_l").y, neckY = P("neck_01").y });
        }

        void Dress(SkinnedMeshRenderer smr, string variant, RoleData role, bool home, Color primary, Color secondary, Font font, Layout lay)
        {
            var white = new Color(0.9f, 0.9f, 0.91f);
            // home clubs in their dark jerseys, visitors in white; officials in stripes and black
            Color baseC = official ? white : home ? primary : white;
            Color stripe = official ? Color.black : home ? (secondary.grayscale > 0.85f ? white : secondary) : primary;
            Color stripe2 = official ? Color.black : home ? white : secondary;
            Color deep = secondary.grayscale < primary.grayscale ? secondary : primary; // his breezers, gloves and helmet are in the club's darker colour
            Color dark = official ? new Color(0.05f, 0.05f, 0.05f) : deep * 0.72f; dark.a = 1f;
            Color bright = deep == primary ? secondary : primary;
            Color club = home ? deep : white, gear = new Color(0.05f, 0.05f, 0.05f);
            Color hair = new Color(0.23f, 0.16f, 0.12f), brows = new Color(0.25f, 0.18f, 0.12f);
            Texture2D skin = null; var tint = Vector4.one; bool visor = false;
            var prefabMats = smr.sharedMaterials;
            foreach (var pm in prefabMats)
            {
                string mn = pm ? pm.name : "";
                if (mn.StartsWith("Skin")) skin = SkinTexture(mn, variant, role.skin, out tint);
                else if (mn.StartsWith("Eyebrows")) brows = HairColor(mn, brows);
                else if (mn.StartsWith("Hair")) hair = HairColor(mn, hair);
                else if (mn.StartsWith("Visor")) visor = true;
            }
            if (role.skin >= 2) hair = brows = new Color(0.09f, 0.07f, 0.06f); // (dark hair with darker skin)
            // every part's colour and gloss (Parts has the order)
            var slot = new Vector4[Slots];
            void Put(int k, Color c, float gloss) { var l = c.linear; slot[k] = new Vector4(l.r, l.g, l.b, gloss); }
            for (int k = 0; k < Slots; k++) Put(k, new Color(0.5f, 0.5f, 0.5f), 0.3f);
            Put(0, baseC, 0.12f); Put(1, baseC, 0.12f); Put(2, dark, 0.18f); Put(3, official ? dark : baseC, 0.1f); Put(5, new Color(0.05f, 0.05f, 0.055f), 0.42f);
            Put(6, Color.white, 0.32f); Put(7, new Color(0.86f, 0.86f, 0.86f), 0.3f); Put(8, hair, 0.12f); Put(9, hair, 0.12f);
            Put(10, deep, 0.3f); Put(11, official ? dark : club, official ? 0.45f : 0.58f);
            Put(12, white, 0.4f); Put(13, gear, 0.4f); Put(14, white, 0.5f); Put(15, new Color(0.82f, 0.84f, 0.88f), 0.85f); Put(16, white, 0.42f);
            Put(17, bright.grayscale > 0.12f ? bright : white, 0.3f); Put(18, deep, 0.45f); Put(19, bright, 0.45f); Put(20, new Color(0.78f, 0.71f, 0.56f), 0.15f);
            var m = new Material(Shader.Find("NHL/Kit"));
            m.SetVectorArray("_Slot", slot);
            m.SetColor("_Stripe", stripe); m.SetColor("_Stripe2", stripe2);
            var pat = Patterns[official ? 'N' : Stripes.TryGetValue(tri, out var letter) ? letter : 'T']; var none = Vector4.zero;
            m.SetVector("_BandsA", pat.a); m.SetVector("_BandsB", pat.b);
            m.SetFloat("_VStripes", official ? 26 : 0);
            if (role.kind == "ref") { m.SetVector("_Arm", new Vector4(0.33f, 0.4f, 0, 0)); m.SetColor("_ArmColor", new Color(0.95f, 0.35f, 0.04f)); } // (a linesman has none)
            m.SetTexture("_Weave", Weave()); m.SetTexture("_Folds", Folds());
            if (skin) m.SetTexture("_SkinTex", skin);
            m.SetVector("_SkinTint", tint);
            m.SetTexture("_EyesTex", Resources.Load<Texture2D>("Players/eyes"));
            m.SetColor("_Belt", dark * 0.6f);
            m.SetColor("_Laces", new Color(0.92f, 0.92f, 0.92f, official ? 0 : 1));
            jerseyMat = m;
            if (!official)
            {
                Vector4 Sock(Vector4 v) => new Vector4(v.y > v.x ? 0.12f + Mathf.Max(0.03f, v.x) * 1.35f : 0, v.y > v.x ? 0.12f + v.y * 1.35f : 0, v.w > v.z ? 0.12f + v.z * 1.35f : 0, v.w > v.z ? 0.12f + v.w * 1.35f : 0); // (round the shin)
                m.SetVector("_SockA", Sock(pat.a)); m.SetVector("_SockB", Sock(pat.b));
                if (tri == "MTL" && home) { m.SetVector("_Chest", new Vector4(lay.shoulderY - 0.215f, 0.07f, 0.09f, 0)); m.SetColor("_ChestColor", deep); }
                m.SetColor("_Side", new Color(stripe.r, stripe.g, stripe.b, 1));
                bool yoke = Yokes.TryGetValue(tri, out var y) && (home ? y.home : y.road);
                if (yoke) { m.SetColor("_Yoke", home ? secondary : primary); m.SetFloat("_YokeY", lay.shoulderY - 0.05f); }
                m.SetColor("_Collar", home ? (secondary.grayscale > 0.85f ? white : secondary) : primary);
                m.SetFloat("_NeckY", lay.neckY);
            }
            Nameplate(m, role, font, baseC, stripe, stripe2, lay);
            brows.a = 0.9f;
            smr.sharedMaterials = new[] { m, Mats.Unlit(Resources.Load<Texture2D>($"Players/{variant}_brows"), brows), Mats.Visor(visor) };
        }

        /// The skin texture the material names ("Skin_young_african_male": Players/skin_young_african_male, shared by the
        /// players who have that skin), or one beside the model (a build from before).
        /// With a tone (skin.ts) the texture is tinted to that tone's colour, on whichever of the light and dark ones is nearer.
        static Texture2D SkinTexture(string materialName, string variant, int tone, out Vector4 tint)
        {
            tint = Vector4.one;
            string skin = materialName.Length > 5 ? materialName.Substring(5) : "";
            int dot = skin.IndexOf('.'); if (dot >= 0) skin = skin.Substring(0, dot); // (Blender's ".001")
            bool dark = skin.Contains("african");
            if (tone >= 0 && dark != tone >= 4) { skin = skin.Contains("middleage") ? "middleage_" : "young_"; skin += tone >= 4 ? "african_male" : "caucasian_male"; }
            if (tone >= 1 && TextureTone.TryGetValue(skin, out var from))
            {
                Color to = Tones[Mathf.Min(tone, 4)], a = ((Color)from).linear; to = to.linear;
                tint = new Vector4(to.r / a.r, to.g / a.g, to.b / a.b, 1f);
            }
            var t = skin.Length > 0 ? Resources.Load<Texture2D>("Players/skin_" + skin) : null;
            return t ? t : Resources.Load<Texture2D>($"Players/{variant}_skin");
        }

        /// The five tones: what the cheeks and forehead of the players in each measure in the NHL's own photos.
        static readonly Color32[] Tones = { new Color32(210, 155, 135, 255), new Color32(203, 145, 114, 255), new Color32(182, 122, 92, 255), new Color32(150, 98, 70, 255), new Color32(113, 66, 47, 255) };
        /// The middle colour of each skin texture.
        static readonly Dictionary<string, Color32> TextureTone = new Dictionary<string, Color32> {
            ["middleage_african_male"] = new Color32(102, 64, 44, 255), ["young_african_male"] = new Color32(90, 57, 41, 255), ["middleage_caucasian_male"] = new Color32(214, 171, 142, 255),
            ["young_asian_male"] = new Color32(207, 166, 139, 255), ["young_caucasian_male"] = new Color32(227, 174, 142, 255), ["young_caucasian_male2"] = new Color32(207, 166, 138, 255) };

        /// The colour make_players.py writes into the name of a hair material ("Hair_6a3a22", "Hair_a3814f.001").
        static Color HairColor(string materialName, Color fallback)
        {
            int u = materialName.IndexOf('_');
            if (u < 0 || materialName.Length < u + 7) return fallback;
            return ColorUtility.TryParseHtmlString("#" + materialName.Substring(u + 1, 6), out var c) ? c : fallback;
        }

        public override void SetCrest(Texture tex)
        {
            if (jerseyMat && tex && !official) jerseyMat.SetTexture("_FrontTex", tex);
        }

        /// The name and number for the back of his jersey, rendered once into a texture.
        void Nameplate(Material m, RoleData role, Font font, Color baseC, Color ink, Color outline, Layout lay)
        {
            float y = lay.shoulderY;
            m.SetVector("_BackRect", new Vector4(0, y - 0.235f, 0.19f, 0.225f)); // 38 x 46 cm: the name, then numbers about 30 cm tall
            m.SetVector("_FrontRect", new Vector4(0, y - 0.215f, 0.12f, 0.12f));
            m.SetVector("_SleeveRect", new Vector4(y - 0.1f, 0.055f, 0.045f, 0.24f));
            if (official || role.number < 0 || font == null) return;
            if (ink.grayscale > 0.85f && baseC.grayscale > 0.85f) ink = new Color(0.1f, 0.1f, 0.12f);
            if (Mathf.Abs(outline.grayscale - ink.grayscale) < 0.08f) outline = baseC; // no outline in the same colour as the numbers: it only fattens them
            var last = role.name.Contains(" ") ? role.name.Substring(role.name.LastIndexOf(' ') + 1) : role.name;
            m.SetTexture("_BackTex", Plates.Render(last.ToUpperInvariant(), role.number.ToString(), ink, outline, font));
            m.SetTexture("_SleeveTex", Plates.Number(role.number.ToString(), ink, outline, 128, 104));
        }

        void MakeStick()
        {
            stick = new GameObject("Stick").transform; stick.SetParent(transform, false);
            var tape = Mats.Lit(goalie ? Color.white : new Color(0.07f, 0.07f, 0.08f), 0.55f);
            MeshKit.Prim(PrimitiveType.Cube, "Shaft", stick, new Vector3(0, 0, 0.5f), new Vector3(goalie ? 0.11f : 0.08f, goalie ? 0.12f : 0.1f, 1f), tape);
            blade = new GameObject("Blade").transform; blade.SetParent(stick, false); blade.localPosition = new Vector3(0, 0, 1f);
            MeshKit.Prim(PrimitiveType.Cube, "BladeMesh", blade, new Vector3(goalie ? -0.55f : -0.42f, 0.02f, 0.05f), new Vector3(goalie ? 1.2f : 0.95f, goalie ? 0.36f : 0.24f, 0.06f), tape);
            MeshKit.Prim(PrimitiveType.Cube, "Tape", blade, new Vector3(goalie ? -0.55f : -0.42f, 0.02f, 0.05f), new Vector3(goalie ? 1.0f : 0.7f, goalie ? 0.3f : 0.2f, 0.065f), Mats.Lit(Color.white, 0.4f));
        }

        // --- posing him ---------------------------------------------------------------------

        static float Smooth(float a, float b, float x) { float t = Mathf.Clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); }

        public override void Snap() { first = true; stopTimer = 0; accel = 0; turnRate = 0; }

        public override void Pose(Vector2 pos, float heading, int a, bool hasPuck, Vector3 puck, float dt)
        {
            var p = new Vector3(pos.x, floorY, pos.y);
            puckAt = puck;
            var v = new Vector3(velocity.x, 0, velocity.y);
            if (velocity == Vector2.zero && dt > 0) v = (p - lastPos) / dt;
            if (first) { lastPos = p; yaw = 90f - heading; velYaw = yaw; first = false; vel = v; speed = speedRaw = v.magnitude; }
            // his speed and acceleration, smoothed (a tenth of a second or so)
            float ks = 1f - Mathf.Exp(-dt / 0.12f), ka = 1f - Mathf.Exp(-dt / 0.25f);
            float raw = v.magnitude;
            if (dt > 0) accel = Mathf.Lerp(accel, (raw - speedRaw) / dt, ka);
            speedRaw = raw;
            vel = Vector3.Lerp(vel, v, ks);
            speed = vel.magnitude;
            transform.position = p;
            lastPos = p;
            if (a != act) { act = a; actStart = Time.time; actT = 0f; } else actT += dt;
            if (act == Act.Fight || act == Act.Down) lastFight = Time.time;
            // how fast his direction of travel is turning (degrees a second)
            if (speed > 2f)
            {
                float vy = Quaternion.LookRotation(vel).eulerAngles.y;
                if (dt > 0) turnRate = Mathf.Lerp(turnRate, Mathf.DeltaAngle(velYaw, vy) / dt, ka);
                velYaw = vy;
            }
            else turnRate = Mathf.Lerp(turnRate, 0, ka);
            Vector3 toPuck = puck - p; toPuck.y = 0;
            // a hockey stop: braking hard at speed, he turns sideways and digs both edges in
            if (stopTimer <= 0 && accel < -15f && speed > 8f && !goalie && !official && act != Act.Bench && act != Act.Box)
            {
                stopTimer = 0.55f;
                stopSide = Vector3.Cross(vel, toPuck).y >= 0 ? 1f : -1f;
            }
            if (stopTimer > 0)
            {
                stopTimer -= dt;
                if (Spray && dt > 0)
                {
                    var ep = new ParticleSystem.EmitParams();
                    for (int i = 0; i < 3; i++)
                    {
                        ep.position = p + transform.right * Random.Range(-0.8f, 0.8f) + Vector3.up * 0.2f;
                        ep.velocity = vel.normalized * Random.Range(6f, 14f) + Vector3.up * Random.Range(2f, 6f) + Random.insideUnitSphere * 2f;
                        ep.startSize = Random.Range(0.15f, 0.4f);
                        ep.startLifetime = Random.Range(0.35f, 0.7f);
                        Spray.Emit(ep, 1);
                    }
                }
            }
            // which way he faces
            float want = speed > 2f ? velYaw : 90f - heading;
            float backTarget = backBlend;
            if (goalie || official)
            {
                if (toPuck.sqrMagnitude > 1f) want = Quaternion.LookRotation(goalie ? toPuck : (speed > 6 ? vel : toPuck)).eulerAngles.y;
                backTarget = 0;
            }
            else
            {
                float d = speed > 0.1f && toPuck.sqrMagnitude > 4f ? Vector3.Dot(vel.normalized, toPuck.normalized) : 0f;
                if (!hasPuck && speed > 3f && speed < 26f && d < -0.35f && act != Act.Bench && act != Act.Box) backTarget = 1f;
                else if (hasPuck || speed < 2f || d > -0.1f) backTarget = 0f;
            }
            backBlend = Mathf.MoveTowards(backBlend, backTarget, dt * 3f);
            if (backBlend > 0.5f && toPuck.sqrMagnitude > 4f) want = Quaternion.LookRotation(toPuck).eulerAngles.y;
            if (stopTimer > 0) want = velYaw + 80f * stopSide;
            if (dt > 0) yaw = Mathf.SmoothDampAngle(yaw, want, ref yawVel, stopTimer > 0 ? 0.06f : 0.14f, 900f, dt);
            transform.rotation = Quaternion.Euler(0, yaw, 0);
            Animate(hasPuck, dt);
        }

        void Animate(bool hasPuck, float dt)
        {
            foreach (var (t, r, lp) in rest) { t.localRotation = r; t.localPosition = lp; }
            float k = Mathf.Clamp01(speed / 30f);
            float since = Time.time - actStart;
            bool back = backBlend > 0.5f;
            // how much of each way of skating: striding (not when coasting to a stop), quick starts, crossovers
            float strideW = Smooth(3.5f, 9f, speed) * Smooth(-7f, -1.5f, accel);
            float accW = Smooth(4f, 14f, accel) * (1f - backBlend);
            float crossW = Smooth(55f, 120f, Mathf.Abs(turnRate)) * strideW * (1f - backBlend);
            // about two pushes a second at full speed (a full left-right cycle about once a second), quicker from a standstill
            float cadence = back ? 0.55f + 0.03f * speed : 0.35f + 0.026f * speed + 0.7f * accW;
            phase += dt * cadence * Mathf.PI * 2f;
            float drop = goalie ? 0.75f : official ? 0.08f + 0.2f * k : 0.15f + 0.55f * k + 0.15f * accW; // the knees bend deeper the faster he goes
            float lean = goalie ? 14f : official ? 6f + 10f * k : back ? 8f : 10f + 30f * k + 12f * accW;
            float roll = Mathf.Clamp(-turnRate * speed * 0.0045f, -22f, 22f); // into the turn
            float fy = footY;
            Vector3 fl, fr; float yawL = 0, yawR = 0;
            if (goalie)
            {
                fl = new Vector3(-0.95f, fy, 0.1f); fr = new Vector3(0.95f, fy, 0.1f); yawL = -12f; yawR = 12f;
                if (act == Act.Save) { drop = pelvisY - 1.3f; fl = new Vector3(-1.9f, fy - 0.05f, -0.8f); fr = new Vector3(1.9f, fy - 0.05f, -0.8f); lean = 4f; }
                else if (speed > 2f) { float sh = Mathf.Sin(phase) * 0.3f; fl.x += sh; fr.x += sh; } // the shuffle
            }
            else
            {
                // gliding: both blades on the ice, one a little ahead
                var gl = new Vector3(-0.48f, fy, 0.25f); var gr = new Vector3(0.48f, fy, -0.15f);
                var sl = Stride(-1f, phase, k, accW, crossW > 0.5f && turnRate < 0, back, out float yl);
                var sr = Stride(1f, phase + Mathf.PI, k, accW, crossW > 0.5f && turnRate > 0, back, out float yr);
                fl = Vector3.Lerp(gl, sl, strideW); fr = Vector3.Lerp(gr, sr, strideW);
                yawL = Mathf.Lerp(-8f, yl, strideW); yawR = Mathf.Lerp(8f, yr, strideW);
                roll += Mathf.Sin(phase) * 4f * strideW; // over the gliding leg
                if (stopTimer > 0)
                {
                    // the stop: skates side by side across his line of travel, knees deep, leaning away from it
                    fl = new Vector3(-0.75f, fy, 0.15f); fr = new Vector3(0.75f, fy, -0.15f); yawL = yawR = 0;
                    drop += 0.45f; lean = 15f; roll = -stopSide * 14f;
                }
            }
            switch (act)
            {
                case Act.Check: lean += 22f; drop += 0.25f; roll += 12f; break;
                case Act.Faceoff: if (!goalie) { lean = 45f; drop += 0.55f; fl = new Vector3(-0.85f, fy, 0.1f); fr = new Vector3(0.85f, fy, 0.1f); } break;
                case Act.Celebrate: lean = -4f; break;
                case Act.Fight: if (!goalie) { lean = 12f; drop += 0.3f; fl = new Vector3(-0.75f, fy, 0.35f); fr = new Vector3(0.7f, fy, -0.45f); yawL = -20f; yawR = 25f; roll = 0f; } break; // squared up, feet apart
                case Act.Down: if (!goalie) { drop = Mathf.Max(drop, 1.9f); lean = 32f; fl = new Vector3(-0.6f, fy, -1.3f); fr = new Vector3(0.6f, fy, -1.1f); yawL = yawR = 0f; roll = 0f; } break; // on his knees
            }
            // a shot: the body loads, then goes through it
            float shotYaw = 0f, shift = 0f;
            ShotBody(ref lean, ref drop, ref shotYaw, ref shift, ref fl, ref fr, fy);
            var right = transform.right; var fwd = transform.forward;
            // the weight shifts over the gliding leg with each push
            pelvis.position += Vector3.down * drop + right * (Mathf.Sin(phase) * 0.1f * strideW * (1f - backBlend) + shift);
            pelvis.rotation = Quaternion.AngleAxis(lean * 0.3f, right) * Quaternion.AngleAxis(roll, fwd) * pelvis.rotation;
            float twist = Mathf.Sin(phase) * 7f * strideW; // the shoulders turn against the hips
            foreach (var (sp, f) in new[] { (spine1, 0.25f), (spine2, 0.25f), (spine3, 0.2f) })
                if (sp) sp.rotation = Quaternion.AngleAxis(twist * f * 2f + shotYaw * f * 1.4f, Vector3.up) * Quaternion.AngleAxis(lean * f, right) * sp.rotation;
            IK(thighL, calfL, footL, transform.TransformPoint(fl), thighL.position + fwd * 4f + right * -0.5f);
            IK(thighR, calfR, footR, transform.TransformPoint(fr), thighR.position + fwd * 4f + right * 0.5f);
            footL.rotation = transform.rotation * Quaternion.Euler(0, yawL, 0) * footRestL;
            footR.rotation = transform.rotation * Quaternion.Euler(0, yawR, 0) * footRestR;
            if (act != Act.Fight && act != Act.Down) Look(dt); // (a fighter looks at his man, straight ahead)
            if (official) { Officials(k); return; }
            Hands(hasPuck, k, since, strideW, dt);
        }

        /// A shot's key poses (his frame: x to his stick side, y up, z at the net), in game seconds into it: where his top
        /// hand is and where the blade is. A wrist shot draws the puck back past his back foot, sweeps it through and
        /// finishes pointing at the net; a slap shot takes the blade up behind his head, comes down through the ice and
        /// finishes high.
        static readonly (float t, Vector3 hand, Vector3 blade)[] WristKeys =
        {
            (0f, new Vector3(-0.05f, 3.5f, 0.9f), new Vector3(0.8f, 0.05f, 2.6f)),
            (0.4f, new Vector3(0.15f, 3.7f, 0.2f), new Vector3(1.5f, 0.05f, -1.3f)),
            (0.6f, new Vector3(0.1f, 3.4f, 1.2f), new Vector3(0.6f, 0.1f, 2.9f)),
            (0.95f, new Vector3(-0.2f, 4.3f, 1.5f), new Vector3(0.3f, 3.1f, 5.3f)),
        };
        static readonly (float t, Vector3 hand, Vector3 blade)[] SlapKeys =
        {
            (0f, new Vector3(-0.05f, 3.5f, 0.9f), new Vector3(0.8f, 0.05f, 2.6f)),
            (0.6f, new Vector3(0.4f, 4.7f, 0.1f), new Vector3(2.1f, 7.4f, -2.2f)),
            (0.76f, new Vector3(0.0f, 3.3f, 0.9f), new Vector3(0.8f, 0.0f, 2.3f)),
            (1.15f, new Vector3(-0.3f, 4.5f, 1.4f), new Vector3(0.0f, 5.0f, 5.3f)),
        };
        static void ShotKeys((float t, Vector3 hand, Vector3 blade)[] keys, float t, out Vector3 hand, out Vector3 blade)
        {
            int i = 0;
            while (i < keys.Length - 2 && t > keys[i + 1].t) i++;
            float f = Smooth(keys[i].t, keys[i + 1].t, t);
            hand = Vector3.Lerp(keys[i].hand, keys[i + 1].hand, f);
            blade = Vector3.Lerp(keys[i].blade, keys[i + 1].blade, f);
        }

        /// A shot, through the body: a wrist or snap shot loads on the back leg with the shoulders turned away, then
        /// sweeps through onto the front leg; a slap shot winds right up and comes down hard through it; a tip and a
        /// stick check crouch over the blade.
        void ShotBody(ref float lean, ref float drop, ref float yawOut, ref float shift, ref Vector3 fl, ref Vector3 fr, float fy)
        {
            if (goalie || official) return;
            float t = actT;
            if (act == Act.Shoot)
            {
                float load = Smooth(0f, 0.45f, t), rel = Smooth(0.45f, 0.62f, t), fol = Smooth(0.62f, 0.95f, t);
                yawOut = 35f * load - 60f * rel - 12f * fol;
                lean += 8f * load + 16f * rel; drop += 0.25f * load + 0.1f * rel; shift = 0.3f * load - 0.6f * rel;
            }
            else if (act == Act.Slap)
            {
                float back = Smooth(0f, 0.6f, t), down = Smooth(0.6f, 0.78f, t), fol = Smooth(0.78f, 1.15f, t);
                yawOut = 55f * back - 80f * down - 18f * fol;
                lean += -4f * back + 28f * down; drop += 0.2f * back + 0.25f * down; shift = 0.35f * back - 0.75f * down;
            }
            else if (act == Act.Tip) { lean += 18f; drop += 0.4f; }
            else if (act == Act.Poke) { lean += 16f; drop += 0.15f; }
            else return;
            // planted: feet apart, the back one turned out
            fl = new Vector3(-0.7f, fy, 0.35f); fr = new Vector3(0.75f, fy, -0.35f);
        }

        /// Where a skate is in the stride (side -1 left, +1 right), and how far it's turned out (degrees).
        Vector3 Stride(float side, float ph, float k, float accW, bool crossOver, bool back, out float yawOut)
        {
            float fy = footY;
            float psi = Mathf.Repeat(ph, Mathf.PI * 2f);
            float reach = (0.45f + 1.3f * k) * (1f - 0.4f * accW); // short, choppy pushes from a standstill
            var under = new Vector3(side * 0.42f, fy, 0.3f + 0.3f * accW);
            var pushed = back ? new Vector3(side * (0.45f + reach * 0.8f), fy, 0.6f * k) : new Vector3(side * (0.45f + reach), fy, -0.85f * reach + 0.6f * accW);
            if (psi < Mathf.PI)
            {
                // the push: the blade on the ice, turned out, driving out to the side and back
                float t = psi / Mathf.PI; t = t * t * (3 - 2 * t);
                yawOut = side * (back ? -15f : 30f + 15f * accW);
                return Vector3.Lerp(under, pushed, t);
            }
            // the recovery: lifted and brought back under the hips (crossing over in front in a tight turn)
            float r = (psi - Mathf.PI) / Mathf.PI; float e = r * r * (3 - 2 * r);
            var land = crossOver ? new Vector3(-side * 0.32f, fy, 0.5f) : under;
            yawOut = side * Mathf.Lerp(30f, 4f, e);
            return Vector3.Lerp(pushed, land, e) + Vector3.up * Mathf.Sin(r * Mathf.PI) * (0.16f + 0.18f * k);
        }

        void Look(float dt)
        {
            if (!head) return;
            var look = puckAt - head.position;
            if (look.sqrMagnitude < 0.5f) return;
            var flat = look; flat.y = 0;
            float yawH = Mathf.Clamp(Vector3.SignedAngle(transform.forward, flat, Vector3.up), -65f, 65f);
            float pitch = Mathf.Clamp(-Mathf.Atan2(look.y, flat.magnitude) * Mathf.Rad2Deg, -25f, 40f);
            head.rotation = Quaternion.AngleAxis(yawH, Vector3.up) * Quaternion.AngleAxis(pitch * 0.6f, transform.right) * head.rotation;
        }

        void Hands(bool hasPuck, float k, float since, float strideW, float dt)
        {
            // where the blade should be (his frame), and whether the bottom hand is on the stick
            Vector3 b = goalie ? new Vector3(0.15f, 0.05f, 1.7f) : new Vector3(0.7f, 0.05f, 2.4f);
            bool rightOn = true, freeHands = false, shotHands = false;
            Vector3 lh = Vector3.zero, rh = Vector3.zero;
            if (!goalie && hasPuck && act != Act.Shoot && act != Act.Pass) b.x = Mathf.Sin(phase * 1.3f) * 0.9f + 0.3f; // stickhandling
            else if (!goalie && !hasPuck && speed > 16f && strideW > 0.6f && act == Act.Skate) rightOn = false; // one hand on it, the other arm swinging
            switch (act)
            {
                case Act.Shoot: ShotKeys(WristKeys, actT, out lh, out b); shotHands = true; break; // a wrist or snap shot
                case Act.Slap: ShotKeys(SlapKeys, actT, out lh, out b); shotHands = true; break; // a slap shot
                case Act.Tip: b = actT < 0.25f ? new Vector3(0.15f, 0.05f, 2.1f) : Vector3.Lerp(new Vector3(0.15f, 0.05f, 2.1f), new Vector3(-0.35f, 0.4f, 2.3f), Smooth(0.25f, 0.4f, actT)); break; // the blade down in front, a flick
                case Act.Poke: b = Vector3.Lerp(new Vector3(0.6f, 0.05f, 2.4f), new Vector3(0.2f, 0.05f, 4.1f), Smooth(0f, 0.15f, actT)); rightOn = false; break; // a stick check, one-handed
                case Act.Pass: b = Vector3.Lerp(new Vector3(1.2f, 0.05f, 1.0f), new Vector3(-0.1f, 0.05f, 3.0f), Mathf.Clamp01(since / 0.35f)); break;
                case Act.Faceoff: b = new Vector3(0.1f, 0.05f, 2.4f); break;
                case Act.Celebrate:
                    freeHands = true;
                    lh = new Vector3(-0.8f, 7.0f, 0.5f); rh = new Vector3(0.9f, 7.2f, 0.6f);
                    b = new Vector3(1.4f, 8.2f, 1.0f);
                    break;
                case Act.Save: if (goalie) b = new Vector3(0.2f, 0.05f, 1.3f); break;
                case Act.Fight:
                {
                    // a fist in his sweater, the other cocked and thrown at his head
                    freeHands = true;
                    if (punchSeed < 0f) punchSeed = Random.value; // his own rhythm
                    float pt = Mathf.Repeat(Time.time * 1.5f + punchSeed, 1f);
                    float thrown = pt < 0.22f ? pt / 0.22f : pt < 0.42f ? 1f - (pt - 0.22f) / 0.2f : 0f;
                    lh = new Vector3(-0.15f, 4.4f, 1.5f);
                    rh = Vector3.Lerp(new Vector3(0.75f, 5.0f, 0.15f), new Vector3(0.15f, 5.3f, 2.1f), thrown);
                    b = rh;
                    break;
                }
                case Act.Down: freeHands = true; lh = new Vector3(-0.8f, 0.45f, 1.0f); rh = new Vector3(0.8f, 0.45f, 1.1f); b = rh; break; // hands on the ice
            }
            // a shot: both hands on the stick, the bottom one a hand's width down the shaft from the top one
            if (shotHands) { freeHands = true; rh = lh + (b - lh).normalized * 1.35f; }
            var chest = spine3 ? spine3 : pelvis;
            Vector3 top = freeHands ? rh : transform.InverseTransformPoint(chest.position + transform.TransformVector(goalie ? new Vector3(0.45f, -0.5f, 0.8f) : new Vector3(-0.25f, -0.75f, 0.75f)));
            if (!freeHands) { if (goalie) rh = top; else { lh = top; rh = top + (b - top) * 0.38f; } }
            if (goalie) lh = act == Act.Save ? new Vector3(-1.3f, 3.3f, 1.1f) : new Vector3(-1.15f, 2.4f, 1.0f);
            if (!rightOn && !freeHands)
            {
                // the free arm swings across the body with the stride
                float s = Mathf.Sin(phase);
                rh = new Vector3(0.55f + 0.45f * s, 2.3f, 0.55f + 0.5f * Mathf.Abs(s));
            }
            // smooth it all in his own frame (quicker for a shot or a pass)
            float rate = act == Act.Shoot || act == Act.Slap || act == Act.Tip || act == Act.Poke || act == Act.Pass ? 30f : 9f;
            float a = handsInit ? 1f - Mathf.Exp(-dt * rate) : 1f;
            handsInit = true;
            curL = Vector3.Lerp(curL, lh, a); curR = Vector3.Lerp(curR, rh, a); curEnd = Vector3.Lerp(curEnd, b, a);
            IK(armL, foreL, handL, transform.TransformPoint(curL), armL.position + transform.right * -2.5f - transform.forward * 2.5f);
            IK(armR, foreR, handR, transform.TransformPoint(curR), armR.position + transform.right * 2.5f - transform.forward * 2.5f);
            // the stick from where his top hand actually got to (an arm can't always reach the mark), to the blade
            var topHand = goalie ? handR : handL;
            var wTop = topHand ? topHand.position : transform.TransformPoint(goalie ? curR : curL);
            var wEnd = transform.TransformPoint(curEnd);
            var along = wEnd - wTop;
            float len = Mathf.Max(0.5f, along.magnitude);
            if (stick) stick.gameObject.SetActive(Time.time - lastFight > 18f); // the gloves and stick come off for a fight
            if (stick)
            {
                stick.position = wTop;
                stick.rotation = Quaternion.LookRotation(along / len, Vector3.up);
                stick.localScale = new Vector3(1f, 1f, len);
                blade.localScale = new Vector3(1f, 1f, 1f / len);
            }
        }

        void Officials(float k)
        {
            float sw = Mathf.Sin(phase) * 0.9f * k;
            IK(armL, foreL, handL, transform.TransformPoint(new Vector3(-0.95f, 2.3f, -sw)), armL.position - transform.right * 2.5f - transform.forward * 2.5f);
            IK(armR, foreR, handR, transform.TransformPoint(new Vector3(0.95f, 2.3f, sw)), armR.position + transform.right * 2.5f - transform.forward * 2.5f);
        }

        /// Two-bone IK in world space: turn a then b (from their rest pose) so c reaches the target, the middle joint toward the pole.
        static void IK(Transform a, Transform b, Transform c, Vector3 target, Vector3 pole)
        {
            if (!a || !b || !c) return;
            Vector3 pa = a.position, pb = b.position, pc = c.position;
            float l1 = (pb - pa).magnitude, l2 = (pc - pb).magnitude;
            var to = target - pa;
            float d = Mathf.Clamp(to.magnitude, 0.01f, l1 + l2 - 0.001f);
            var dir = to.sqrMagnitude > 1e-6f ? to.normalized : Vector3.down;
            float cos = Mathf.Clamp((l1 * l1 + d * d - l2 * l2) / (2f * l1 * d), -1f, 1f);
            var axis = Vector3.Cross(dir, pole - pa);
            if (axis.sqrMagnitude < 1e-6f) axis = Vector3.Cross(dir, Vector3.up);
            axis.Normalize();
            var mid = pa + Quaternion.AngleAxis(Mathf.Acos(cos) * Mathf.Rad2Deg, axis) * dir * l1;
            a.rotation = Quaternion.FromToRotation(pb - pa, mid - pa) * a.rotation;
            pb = b.position; pc = c.position;
            b.rotation = Quaternion.FromToRotation(pc - pb, pa + dir * d - pb) * b.rotation;
        }
    }

    /// Names and numbers for the backs of the jerseys: block athletic lettering with an outline, drawn straight into textures.
    public static class Plates
    {
        /// Block digits on a 10 x 16 grid, strokes three units thick with square corners.
        static readonly Dictionary<char, float[][]> Digits = new Dictionary<char, float[][]>
        {
            ['0'] = new[] { new[] { 1.5f, 1.5f, 8.5f, 1.5f, 8.5f, 14.5f, 1.5f, 14.5f, 1.5f, 1.5f } },
            ['1'] = new[] { new[] { 5f, 1.5f, 5f, 14.5f }, new[] { 2.5f, 3.5f, 5f, 1.5f }, new[] { 2.2f, 14.5f, 7.8f, 14.5f } },
            ['2'] = new[] { new[] { 1.5f, 1.5f, 8.5f, 1.5f, 8.5f, 8f, 1.5f, 8f, 1.5f, 14.5f, 8.5f, 14.5f } },
            ['3'] = new[] { new[] { 1.5f, 1.5f, 8.5f, 1.5f, 8.5f, 14.5f, 1.5f, 14.5f }, new[] { 3f, 8f, 8.5f, 8f } },
            ['4'] = new[] { new[] { 1.5f, 1.5f, 1.5f, 9.5f, 8.8f, 9.5f }, new[] { 7f, 1.5f, 7f, 14.5f } },
            ['5'] = new[] { new[] { 8.5f, 1.5f, 1.5f, 1.5f, 1.5f, 8f, 8.5f, 8f, 8.5f, 14.5f, 1.5f, 14.5f } },
            ['6'] = new[] { new[] { 8.5f, 1.5f, 1.5f, 1.5f, 1.5f, 14.5f, 8.5f, 14.5f, 8.5f, 8f, 1.5f, 8f } },
            ['7'] = new[] { new[] { 1.5f, 1.5f, 8.5f, 1.5f, 8.5f, 4f, 4.5f, 14.5f } },
            ['8'] = new[] { new[] { 1.5f, 1.5f, 8.5f, 1.5f, 8.5f, 14.5f, 1.5f, 14.5f, 1.5f, 1.5f }, new[] { 1.5f, 8f, 8.5f, 8f } },
            ['9'] = new[] { new[] { 8.5f, 8f, 1.5f, 8f, 1.5f, 1.5f, 8.5f, 1.5f, 8.5f, 14.5f, 1.5f, 14.5f } },
        };

        /// Block capitals on a 6 x 10 grid.
        static readonly Dictionary<char, float[][]> Letters = new Dictionary<char, float[][]>
        {
            ['A'] = new[] { new[] { .5f, 9.5f, .5f, .5f, 5.5f, .5f, 5.5f, 9.5f }, new[] { .5f, 5f, 5.5f, 5f } },
            ['B'] = new[] { new[] { .5f, .5f, 4.5f, .5f, 5.5f, 1.5f, 5.5f, 4f, 4.5f, 5f, .5f, 5f }, new[] { 4.5f, 5f, 5.5f, 6f, 5.5f, 8.5f, 4.5f, 9.5f, .5f, 9.5f, .5f, .5f } },
            ['C'] = new[] { new[] { 5.5f, .5f, .5f, .5f, .5f, 9.5f, 5.5f, 9.5f } },
            ['D'] = new[] { new[] { .5f, .5f, 4f, .5f, 5.5f, 2f, 5.5f, 8f, 4f, 9.5f, .5f, 9.5f, .5f, .5f } },
            ['E'] = new[] { new[] { 5.5f, .5f, .5f, .5f, .5f, 9.5f, 5.5f, 9.5f }, new[] { .5f, 5f, 4.5f, 5f } },
            ['F'] = new[] { new[] { 5.5f, .5f, .5f, .5f, .5f, 9.5f }, new[] { .5f, 5f, 4.5f, 5f } },
            ['G'] = new[] { new[] { 5.5f, .5f, .5f, .5f, .5f, 9.5f, 5.5f, 9.5f, 5.5f, 5f, 3f, 5f } },
            ['H'] = new[] { new[] { .5f, .5f, .5f, 9.5f }, new[] { 5.5f, .5f, 5.5f, 9.5f }, new[] { .5f, 5f, 5.5f, 5f } },
            ['I'] = new[] { new[] { 3f, .5f, 3f, 9.5f }, new[] { 1f, .5f, 5f, .5f }, new[] { 1f, 9.5f, 5f, 9.5f } },
            ['J'] = new[] { new[] { 5f, .5f, 5f, 9.5f, .5f, 9.5f, .5f, 7f } },
            ['K'] = new[] { new[] { .5f, .5f, .5f, 9.5f }, new[] { 5.5f, .5f, .5f, 5.5f }, new[] { 2f, 4.5f, 5.5f, 9.5f } },
            ['L'] = new[] { new[] { .5f, .5f, .5f, 9.5f, 5.5f, 9.5f } },
            ['M'] = new[] { new[] { .5f, 9.5f, .5f, .5f, 3f, 4f, 5.5f, .5f, 5.5f, 9.5f } },
            ['N'] = new[] { new[] { .5f, 9.5f, .5f, .5f, 5.5f, 9.5f, 5.5f, .5f } },
            ['O'] = new[] { new[] { .5f, .5f, 5.5f, .5f, 5.5f, 9.5f, .5f, 9.5f, .5f, .5f } },
            ['P'] = new[] { new[] { .5f, 9.5f, .5f, .5f, 5.5f, .5f, 5.5f, 5f, .5f, 5f } },
            ['Q'] = new[] { new[] { .5f, .5f, 5.5f, .5f, 5.5f, 9.5f, .5f, 9.5f, .5f, .5f }, new[] { 3.5f, 7f, 6f, 10f } },
            ['R'] = new[] { new[] { .5f, 9.5f, .5f, .5f, 5.5f, .5f, 5.5f, 5f, .5f, 5f }, new[] { 2.5f, 5f, 5.5f, 9.5f } },
            ['S'] = new[] { new[] { 5.5f, .5f, .5f, .5f, .5f, 5f, 5.5f, 5f, 5.5f, 9.5f, .5f, 9.5f } },
            ['T'] = new[] { new[] { .5f, .5f, 5.5f, .5f }, new[] { 3f, .5f, 3f, 9.5f } },
            ['U'] = new[] { new[] { .5f, .5f, .5f, 9.5f, 5.5f, 9.5f, 5.5f, .5f } },
            ['V'] = new[] { new[] { .5f, .5f, 3f, 9.5f, 5.5f, .5f } },
            ['W'] = new[] { new[] { .5f, .5f, .5f, 9.5f, 3f, 6f, 5.5f, 9.5f, 5.5f, .5f } },
            ['X'] = new[] { new[] { .5f, .5f, 5.5f, 9.5f }, new[] { 5.5f, .5f, .5f, 9.5f } },
            ['Y'] = new[] { new[] { .5f, .5f, 3f, 5f, 5.5f, .5f }, new[] { 3f, 5f, 3f, 9.5f } },
            ['Z'] = new[] { new[] { .5f, .5f, 5.5f, .5f, .5f, 9.5f, 5.5f, 9.5f } },
            ['-'] = new[] { new[] { 1f, 5f, 5f, 5f } },
        };

        static float SegDist(float px, float py, float ax, float ay, float bx, float by)
        {
            if (ax == bx || ay == by)
            {
                // an axis-aligned stroke: square ends, so the corners fill
                float dx = Mathf.Max(Mathf.Min(ax, bx) - px, 0, px - Mathf.Max(ax, bx));
                float dy = Mathf.Max(Mathf.Min(ay, by) - py, 0, py - Mathf.Max(ay, by));
                return Mathf.Max(dx, dy);
            }
            float vx = bx - ax, vy = by - ay, wx = px - ax, wy = py - ay;
            float t = Mathf.Clamp01((wx * vx + wy * vy) / (vx * vx + vy * vy));
            float qx = ax + vx * t - px, qy = ay + vy * t - py;
            return Mathf.Sqrt(qx * qx + qy * qy);
        }

        static string Plain(string s)
        {
            var d = s.Normalize(System.Text.NormalizationForm.FormD);
            var sb = new System.Text.StringBuilder();
            foreach (var ch in d)
            {
                if (System.Globalization.CharUnicodeInfo.GetUnicodeCategory(ch) == System.Globalization.UnicodeCategory.NonSpacingMark) continue;
                char u = char.ToUpperInvariant(ch);
                if (Letters.ContainsKey(u) || u == ' ') sb.Append(u);
            }
            return sb.ToString();
        }

        /// Draws text in a glyph set (grid gw x gh, strokes `half` thick, an outline `edge` beyond) centred in a box (top-left origin).
        static void Draw(Color[] px, int w, int h, string text, Dictionary<char, float[][]> glyphs, float gw, float gh, float half, float edge, float gap, Color fill, Color outline, int x0, int y0, int bw, int bh)
        {
            int n = text.Length;
            if (n == 0) return;
            float adv = gw + gap, margin = half + edge;
            float units = n * gw + (n - 1) * gap + 2 * margin, unitsH = gh + 2 * margin;
            float scale = Mathf.Min(bw / units, bh / unitsH);
            float ox = x0 + (bw - units * scale) / 2f + margin * scale, oy = y0 + (bh - unitsH * scale) / 2f + margin * scale;
            float aa = 1f / scale;
            for (int py = y0; py < y0 + bh; py++) for (int pxl = x0; pxl < x0 + bw; pxl++)
            {
                float gy = (py + 0.5f - oy) / scale;
                if (gy < -margin - 1 || gy > gh + margin + 1) continue;
                float best = 99f;
                float gxAll = (pxl + 0.5f - ox) / scale;
                int d0 = Mathf.Max(0, Mathf.FloorToInt((gxAll - gw - margin) / adv)), d1 = Mathf.Min(n - 1, Mathf.FloorToInt((gxAll + margin) / adv));
                for (int d = d0; d <= d1; d++)
                {
                    if (!glyphs.TryGetValue(text[d], out var strokes)) continue;
                    float gx = gxAll - d * adv;
                    foreach (var s in strokes)
                        for (int k = 0; k + 3 < s.Length; k += 2)
                            best = Mathf.Min(best, SegDist(gx, gy, s[k], s[k + 1], s[k + 2], s[k + 3]));
                }
                float fillA = Mathf.Clamp01((half - best) / aa + 0.5f), outA = Mathf.Clamp01((half + edge - best) / aa + 0.5f);
                if (outA <= 0) continue;
                int i = (h - 1 - py) * w + pxl; // textures are bottom-up
                var c = Color.Lerp(outline, fill, fillA);
                var under = px[i];
                px[i] = new Color(Mathf.Lerp(under.r, c.r, outA), Mathf.Lerp(under.g, c.g, outA), Mathf.Lerp(under.b, c.b, outA), Mathf.Max(under.a, outA));
            }
        }

        static Texture2D Make(int w, int h, Color[] px)
        {
            var t = new Texture2D(w, h, TextureFormat.RGBA32, true) { wrapMode = TextureWrapMode.Clamp, anisoLevel = 4 };
            t.SetPixels(px); t.Apply(true, true);
            return t;
        }

        /// A banner for the rafters: the club's colour with a trim, a line of capitals and a big year or number.
        public static Texture Banner(string top, string big, Color bg, Color fg, Color trim)
        {
            const int w = 128, h = 224;
            var px = new Color[w * h];
            for (int y = 0; y < h; y++) for (int x = 0; x < w; x++)
            {
                bool border = x < 6 || x >= w - 6 || y < 6 || y >= h - 6;
                bool inner = !border && (x < 10 || x >= w - 10 || y < 10 || y >= h - 10);
                // the bottom cut into a point, as banners are
                float tip = Mathf.Abs(x - w / 2f) / (w / 2f) * 22f;
                bool cut = y < tip;
                px[y * w + x] = cut ? new Color(0, 0, 0, 0) : border ? trim : inner ? bg * 0.8f : bg;
            }
            var words = Plain(top).Split(' ');
            int ty = 18;
            foreach (var word in words)
            {
                if (word.Length == 0) continue;
                Draw(px, w, h, word, Letters, 6, 10, 0.9f, 0f, 1.4f, fg, fg, 14, ty, w - 28, 22);
                ty += 26;
            }
            Draw(px, w, h, big, Digits, 10, 16, 1.5f, 0.0f, 1.2f, fg, fg, 12, Mathf.Max(ty + 6, 96), w - 24, 96);
            return Make(w, h, px);
        }

        /// A line of block capitals (an LED ribbon's message), centred on a coloured strip.
        public static Texture Strip(string text, Color bg, Color fg, int w, int h)
        {
            var px = new Color[w * h];
            for (int i = 0; i < px.Length; i++) px[i] = bg;
            Draw(px, w, h, Plain(text), Letters, 6, 10, 1.0f, 0f, 2.2f, fg, fg, 4, 3, w - 8, h - 6);
            var t = Make(w, h, px);
            t.wrapMode = TextureWrapMode.Repeat;
            return t;
        }

        /// A sleeve's number alone.
        public static Texture Number(string number, Color fill, Color outline, int w, int h)
        {
            var px = new Color[w * h];
            Draw(px, w, h, number, Digits, 10, 16, 1.25f, 0.6f, 1.4f, fill, outline, 2, 2, w - 4, h - 4);
            return Make(w, h, px);
        }

        /// The puck carrier's tag, like a broadcast's: the number on a block of the club's colour,
        /// then the last name in white on a dark plate with rounded ends.
        public static Texture2D Tag(string number, string name, Color club)
        {
            string last = name.Trim();
            int sp = last.IndexOf(' ');
            if (sp > 0) last = last.Substring(sp + 1); // "Mitch Marner" -> MARNER, "James van Riemsdyk" -> VAN RIEMSDYK
            last = Plain(last);
            bool hasNum = number.Length > 0;
            const int h = 64, pad = 16;
            int numW = hasNum ? 70 : 0;
            int nameW = Mathf.Max(1, last.Length) * 24;
            int w = Mathf.Min(560, numW + pad + nameW + pad);
            var px = new Color[w * h];
            var plate = new Color(0.05f, 0.07f, 0.11f, 0.9f);
            const float r = 12f;
            for (int y = 0; y < h; y++) for (int x = 0; x < w; x++)
            {
                // a rounded rectangle, softened a pixel at the edge
                float dx = Mathf.Max(r - x - 0.5f, 0, x + 0.5f - (w - r)), dy = Mathf.Max(r - y - 0.5f, 0, y + 0.5f - (h - r));
                float a = Mathf.Clamp01(r - Mathf.Sqrt(dx * dx + dy * dy) + 0.5f);
                var c = x < numW ? new Color(club.r, club.g, club.b, 1f) : plate;
                if (hasNum && x >= numW && x < numW + 3) c = Color.Lerp(club, Color.white, 0.35f); // a thin rule between
                c.a *= a;
                px[y * w + x] = c;
            }
            if (hasNum)
            {
                float lum = club.r * 0.3f + club.g * 0.59f + club.b * 0.11f;
                var ink = lum > 0.62f ? new Color(0.06f, 0.07f, 0.1f) : Color.white;
                Draw(px, w, h, number, Digits, 10, 16, 1.7f, 0f, 1.6f, ink, ink, 6, 8, numW - 12, h - 16);
            }
            Draw(px, w, h, last, Letters, 6, 10, 1.0f, 0f, 1.7f, Color.white, Color.white, numW + pad - 4, 14, w - numW - 2 * pad + 8, h - 28);
            var t = Make(w, h, px);
            t.filterMode = FilterMode.Trilinear;
            return t;
        }

        /// A soft ring for the ice under the puck carrier.
        public static Texture2D Ring()
        {
            const int n = 128;
            var px = new Color[n * n];
            for (int y = 0; y < n; y++) for (int x = 0; x < n; x++)
            {
                float d = Vector2.Distance(new Vector2(x + 0.5f, y + 0.5f), new Vector2(n / 2f, n / 2f)) / (n / 2f);
                float ring = Mathf.Clamp01((0.11f - Mathf.Abs(d - 0.84f)) / 0.03f); // the band, crisp at both edges
                float fill = d < 0.84f ? 0.12f + 0.2f * d : 0f; // a wash inside it
                px[y * n + x] = new Color(1, 1, 1, Mathf.Max(ring, fill));
            }
            return Make(n, n, px);
        }

        /// The back of the sweater: the name across the shoulders, the number under it.
        public static Texture Render(string name, string number, Color ink, Color outline, Font font)
        {
            const int w = 256, h = 304;
            var px = new Color[w * h];
            Draw(px, w, h, Plain(name), Letters, 6, 10, 0.9f, 0f, 1.6f, ink, ink, 18, 6, 220, 52);
            Draw(px, w, h, number, Digits, 10, 16, 1.2f, 0.55f, 1.4f, ink, outline, 4, 62, 248, 238);
            return Make(w, h, px);
        }
    }
}
