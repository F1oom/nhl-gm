// A player made in Blender (scripts/blender/make_players.py -> Resources/Players): a real
// body and face in hockey gear, on the game-engine skeleton. The game dresses him in his
// club's uniform (what it's wearing tonight: KitData, drawn by the app; stripes on the hem, the sleeves and the socks;
// his name and number on the back; the crest on the chest) and poses the skeleton every
// frame with the same motion as the procedural figures (Skater.cs): the stride, crossovers,
// backward skating, the stick on the ice with both hands on it, shots, passes, checks, the
// faceoff crouch, celebrations, the goalie's stance and butterfly, the head following the
// puck. Bones are turned in world space from their rest pose (two-bone IK for the legs and
// arms), so the skeleton's own axes don't matter.
using System.Collections.Generic;
using System.Linq;
using UnityEngine;

namespace Nhl3D
{
    public abstract class PlayerView : MonoBehaviour
    {
        public float floorY; // the floor he stands on (the ice, or the bench's floor)
        public float sit, over = -1f; // on the bench: how far he's sat down; and how far he is over the boards (0 to 1, or less than nothing)
        public Vector2 velocity; // his velocity (feet a second, on the ice), from the timeline's curve
        public bool carrying; // the puck is his (hasPuck is also true of a man standing over a loose one)
        public bool puckFree; // nobody has it
        public float slowest = 99f; // the slowest he'll be going in the next seven tenths of a second
        public Soon soon; // the pass he's about to make, or take
        public PlayerView rival; public Vector3 rivalAt; // the nearest of theirs, if he's close enough to lean on
        public readonly List<PlayerView> near = new List<PlayerView>(); // everybody his stick could get to
        public abstract void Pose(Vector2 pos, float heading, int act, bool hasPuck, Vector3 puck, float dt);
        /// His club's cloth and crest, once they've loaded.
        public virtual void Wear(Texture sheet, Texture crest) { }
        /// A change of uniform.
        public virtual void Change(KitData kit) { }
        /// The picture jumps in time (into or out of a replay): no smoothing across it.
        public virtual void Snap() { }
    }

    public class ModelSkater : PlayerView
    {
        const float M = 3.28084f; // the models are in metres, the rink in feet
        public bool goalie, official;
        Transform holder, pelvis, spine1, spine2, spine3, neck, head, thighL, calfL, footL, thighR, calfR, footR, armL, foreL, handL, armR, foreR, handR, stick, blade;
        readonly List<(Transform t, Quaternion r, Vector3 p)> rest = new List<(Transform, Quaternion, Vector3)>();
        Quaternion footRestL, footRestR; float footY, pelvisY;
        float phase, speed, speedRaw, accel, yaw, yawVel, velYaw, turnRate, bank, bankV, striding, actStart, backBlend, stopTimer, stopT, stopSide = 1f;
        Vector3 lastPos, vel, puckAt;
        // blending: what's asked for this frame, what's shown, and the difference, which dies away after he starts something new
        enum P { Drop, Lean, Roll, YawL, YawR, Twist, Shift, Fore, FlX, FlY, FlZ, FrX, FrY, FrZ, TopX, TopY, TopZ, LowX, LowY, LowZ, BladeX, BladeY, BladeZ, Grip, Pitch, ToeL, ToeR, Count }
        readonly float[] raw = new float[(int)P.Count], shown = new float[(int)P.Count], off = new float[(int)P.Count], offV = new float[(int)P.Count];
        bool blendInit; int blendKey = -1; float blendRate = 10f;
        Quaternion shinL, shinR, ankleL, ankleR; float hipY, thighLen, shinLen; // a goalie's legs: which way his pads face, and how he folds down onto them
        float downL, downR, setYaw; bool upLeft, wasDown;
        float fell = 99f, toeL, toeR, pitch; bool onBack; public int fallAs = -1; // going down: how long since, onto his back or his front, and how far the whole of him's tipped over (fallAs: for the test sheets)
        float cheerWait, cheerW, hug, frameDt; readonly Vector3[] elbows = new Vector3[2]; bool scored, home; int cheer; public int cheerAs = -1; // (cheerAs: for the test sheets)
        ModelSkater mate; Vector3 hugAt, hugOver; // a goal: how he shows it, and the man he's got his arms round
        float quiet, easy, sway, breath, slack; int rest_; float restAt; // standing about: how relaxed he is, and how he stands when he is
        Vector3 puckWas, puckV, aim; bool aimed; float going, heldFor, toGlove, toBlocker, toChest, kickL, kickR, across; // a shot at him: where it'll reach him (his frame), and what he puts there
        const float Strike = 0.9f; // a slap shot: how long into it the blade meets the puck (the position layer starts it that long before)
        static readonly Vector3 StrikeAt = new Vector3(3.3f, 0f, 1.1f); // and where, from him: out to his stick side, and toward the net (choreo.ts: STRIKE)
        bool oneT, kneel; float facedAt, feed = 60f, wound = 1f, netYaw, opened, flex; Mesh bowed; MeshFilter shaftLook; Mesh straight; Vector3[] shaftV, bowV; // a slap shot: hit straight off a pass, down on his back knee; which way the pass comes from (degrees round to his stick side from the net); how big the swing is; the way to the net, and how far his hips are open from it; how far the shaft's bent
        public int kneelAs = -1; // (for the test sheets)
        /// The puck's in his glove, or smothered against his chest: it's drawn there (PuckSpot).
        public bool Holding { get; private set; }
        /// A pass is on his blade: it's his from here, as far as the picture goes (the timeline has it run on to his skates).
        public bool Caught => !goalie && !official && !carrying && taking > 0.6f && soon.coming && soon.comeIn < 0.12f && puckAt.y < 1f
            && new Vector2(puckAt.x - transform.position.x, puckAt.z - transform.position.z).magnitude < 4.1f && (PuckSpot - transform.position - soon.comeAt).magnitude < 1.6f;
        float tipped = -1f; Vector3 tipSpot = new Vector3(1.4f, 0.1f, 3.6f), tipOff = Vector3.left; // a tip: how long since the puck got to him (not yet: less than nothing), where (his frame), and which way it went
        bool snapShot, hurried; int wasAct; Vector3 pokeAt;
        float covering; Vector3 coverAt; // a goalie smothering one that's lying there: how far down on it he is, and where it is (his frame)
        float pushed, pushSide = 1f; // a goalie going across: how far through a push he is, and which way
        float drawn = -9f, slid, choke, holdsOut, inHand, stopArms; Vector3 drawTo; bool Won => drawTo.z < 0f; // a faceoff: how long since the puck was drawn away (less than nothing: not yet) and which way it goes (his frame); how far down the stick his bottom hand is
        float blocked, stungAt = -9f; int blockHow; // blocking a shot: how far down he's got, when it hit him, and how he does it (0 standing, 1 a knee, 2 both)
        float locked, lockedAt = -9f, against, facing, heave, closing, bodyTurn, hold; Vector3 holdAt; // a battle: how far he's into it, where the other man is (to his right, in front), whose shove it is
        float taking, gave = 9f, sentAt = -9f; Vector3 takeAt, takeDir, sendDir; // taking a pass: how far his blade's gone out to it, where, and how long he's had it
        /// The Stanley Cup's been won (the bridge says): nobody's playing any more; and whether it's on its table.
        public static bool Ceremony, CupStands, CupOut;
        bool Cheering => act == Act.Celebrate || act == Act.Party; bool Rite => act >= Act.Party && act <= Act.Kneel;
        bool bareCup, liftsOff; float shakeW, partied; Vector3 shakeAt, cupL, cupR;
        bool Saving => goalie && (act == Act.Save || act == Act.Beaten);
        Vector3 knock, knockFrom; float knockYaw, sinceHit = 9f, handsOff; bool drove; // a hit: which way it sends him and how hard, and what it does to him
        float boardTurn, chestYaw, headYaw, headPitch, headYawV, headPitchV; // the head turns at a head's speed
        Vector3 footWasL, footWasR, footVelL, footVelR; bool feetInit, headInit; // the skates on the ice: which way each is travelling
        float size = 1f, stickLen = 4.8f, reachL, reachR, palm; // his height against the average man's, his stick, his arms
        Quaternion gripRestL, gripRestR; // each hand's own axes: down the fingers, and across the knuckles to the first finger
        ModelSkater foe; int turn_; bool trading; float empty; Vector3 heldL, heldR, heldAlong, gripAt; float guard, grab, swing = -1f, taken = -1f; int swingAt, takenAt; bool lands, ducks; // a fight: the other man, how far he's got hold of him, how far through a punch he is (none: less than nothing) and what kind, and the same for one coming at him
        float actT; // game seconds into what he's doing now (a shot's wind-up and release line up with the puck at any speed)
        float lastFight = -99f; // when he last had his gloves off (the stick stays on the ice until he's off to the box)
        int act = -1;
        bool first = true;
        /// The ice spray thrown up by a hockey stop (one system for the whole rink, set by the bridge).
        public static ParticleSystem Spray;
        /// The clock the animations run on (the contact sheets put their own in: batch mode's doesn't move).
        public static System.Func<float> Clock = () => Time.time;
        /// Where the puck sits on his blade while he carries it (PuckOnBlade draws it there).
        public Vector3 PuckSpot { get; private set; }
        float dribble, cup = 1f, reachFor, seed = -1f; Vector3 looseAt; // the puck from side to side, which side of it the blade is on (1 behind it on the forehand, -1 the backhand), and how much he's going after a loose one
        Material jerseyMat; Material[] made; System.Action<KitData> dress;

        // --- making one ---------------------------------------------------------------------

        static readonly Dictionary<string, (Mesh mesh, Layout layout)> prepared = new Dictionary<string, (Mesh, Layout)>();
        struct Layout { public float shoulderY, neckY, hemY, arm; }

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

        public static ModelSkater TryMake(Transform parent, RoleData role, bool home, Color primary, Color secondary, Font font, KitData kit = null)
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
            s.Build(prefab, variant, role, home, primary, kit != null && kit.body != "" ? kit : Unsent(home, primary, secondary), font);
            return s;
        }

        /// A uniform for when the app hasn't sent one: the club's colour at home, white on the road.
        static KitData Unsent(bool home, Color primary, Color secondary)
        {
            string H(Color c) => "#" + ColorUtility.ToHtmlStringRGB(c);
            string p = H(primary), q = H(secondary), w = "#e6e6e8", b = home ? p : w, ink = home ? w : p;
            return new KitData { body = b, sleeve = b, sock = b, pants = H(primary * 0.72f), helmet = b, gloves = p, trim = q, collar = ink, collarTrim = ink, number = ink, outline = q, name = ink, armNumber = ink, armOutline = q, fans = p, fans2 = q };
        }

        static Transform Find(Transform t, string name)
        {
            if (t.name == name) return t;
            foreach (Transform c in t) { var f = Find(c, name); if (f) return f; }
            return null;
        }

        void Build(GameObject prefab, string variant, RoleData role, bool home, Color primary, KitData wear, Font font)
        {
            this.home = home;
            holder = new GameObject("Model").transform;
            holder.SetParent(transform, false);
            var model = Instantiate(prefab, holder);
            model.name = variant;
            var smr = model.GetComponentInChildren<SkinnedMeshRenderer>();
            smr.updateWhenOffscreen = false; kit = smr;
            Transform F(string n) => Find(model.transform, n);
            pelvis = F("pelvis"); spine1 = F("spine_01"); spine2 = F("spine_02"); spine3 = F("spine_03"); neck = F("neck_01"); head = F("head");
            thighL = F("thigh_l"); calfL = F("calf_l"); footL = F("foot_l"); thighR = F("thigh_r"); calfR = F("calf_r"); footR = F("foot_r");
            armL = F("upperarm_l"); foreL = F("lowerarm_l"); handL = F("hand_l"); armR = F("upperarm_r"); foreR = F("lowerarm_r"); handR = F("hand_r");
            // face him down +z (his toes point where he's going), then lay out the uniform in his frame, in metres
            var ball = F("ball_l");
            var fwd = ball.position - footL.position; fwd.y = 0;
            holder.localRotation = Quaternion.FromToRotation(fwd.normalized, Vector3.forward);
            if (!prepared.TryGetValue(variant, out var prep)) { prep = Prepare(smr, transform); prepared[variant] = prep; }
            smr.sharedMesh = prep.mesh;
            var farSmr = far = FarModel(model.transform, variant); // (the same man with an eighth of the triangles, for the cameras up in the stands)
            // the blades on the ice; then to feet
            float minY = float.MaxValue;
            foreach (var v in prep.mesh.vertices) minY = Mathf.Min(minY, transform.InverseTransformPoint(smr.transform.TransformPoint(v)).y);
            holder.localPosition = new Vector3(0, -minY * M, 0);
            holder.localScale = Vector3.one * M;
            made = smr.sharedMaterials;
            dress = k => { Dress(smr, variant, role, k, font, prep.layout); if (farSmr) farSmr.sharedMaterials = new[] { smr.sharedMaterials[0], smr.sharedMaterials[2] }; };
            dress(wear);
            foreach (var r in new[] { smr, farSmr }) if (r) r.localBounds = Around(r);
            if (farSmr)
            {
                var lod = holder.gameObject.AddComponent<LODGroup>();
                lod.SetLODs(new[] { new LOD(0.17f, new Renderer[] { smr }), new LOD(0f, new Renderer[] { farSmr }) });
                lod.localReferencePoint = new Vector3(0, 1f, 0); lod.size = 2f;
            }
            Contact.Add(this, footL, footR, pelvis);
            foreach (var t in new[] { pelvis, spine1, spine2, spine3, neck, head, thighL, calfL, footL, thighR, calfR, footR, collarL = F("clavicle_l"), collarR = F("clavicle_r"), armL, foreL, handL, armR, foreR, handR })
                if (t) rest.Add((t, t.localRotation, t.localPosition));
            footRestL = Quaternion.Inverse(transform.rotation) * footL.rotation;
            footRestR = Quaternion.Inverse(transform.rotation) * footR.rotation;
            footY = transform.InverseTransformPoint(footL.position).y;
            pelvisY = transform.InverseTransformPoint(pelvis.position).y;
            size = pelvisY / 3.6f;
            shinL = Quaternion.Inverse(calfL.rotation) * transform.rotation; shinR = Quaternion.Inverse(calfR.rotation) * transform.rotation;
            ankleL = Quaternion.Inverse(calfL.rotation) * footL.rotation; ankleR = Quaternion.Inverse(calfR.rotation) * footR.rotation;
            hipY = transform.InverseTransformPoint(thighL.position).y;
            thighLen = Vector3.Distance(thighL.position, calfL.position); shinLen = Vector3.Distance(calfL.position, footL.position);
            seed = Mathf.Repeat(role.id * 0.618f, 1f) * 50f;
            stickLen = goalie ? 4.7f * size : 4.8f * size;
            Trunk(smr, prep.mesh);
            gripRestL = HandAxes(handL, F("index_01_l"), F("pinky_01_l"), out palm);
            gripRestR = HandAxes(handR, F("index_01_r"), F("pinky_01_r"), out palm);
            reachL = (foreL.position - armL.position).magnitude + (handL.position - foreL.position).magnitude;
            reachR = (foreR.position - armR.position).magnitude + (handR.position - foreR.position).magnitude;
            if (!official) { MakeStick(); StickLook.Dress(stick, blade, goalie, role.id, Mats.Hex(wear.gloves, primary)); }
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
                var d = q - e; var outer = Vector3.ProjectOnPlane(new Vector3(Mathf.Sign(sh.x), 0f, 0f), ax).normalized; // (x: to the front; y: to the outside)
                way = new Vector2(Vector3.Dot(d, Vector3.ProjectOnPlane(Vector3.forward, ax).normalized), Vector3.Dot(d, outer));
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
            return (mesh, new Layout { shoulderY = P("upperarm_l").y, neckY = P("neck_01").y, hemY = hem, arm = (elbowL - wristL).magnitude + (shoulderL - elbowL).magnitude - cuffL });
        }

        void Dress(SkinnedMeshRenderer smr, string variant, RoleData role, KitData k, Font font, Layout lay)
        {
            var white = new Color(0.9f, 0.9f, 0.91f); var black = new Color(0.05f, 0.05f, 0.05f);
            Color C(string hex, Color other) => official ? other : Mats.Hex(hex, other);
            Color baseC = C(k.body, white), sleeve = C(k.sleeve, white), dark = C(k.pants, black), gloves = C(k.gloves, white), trim = C(k.trim, white), helmet = C(k.helmet, black), gear = black;
            Color hair = new Color(0.23f, 0.16f, 0.12f), brows = new Color(0.25f, 0.18f, 0.12f);
            Texture2D skin = null; var tint = Vector4.one; bool visor = false;
            var prefabMats = made;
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
            void Put(int at, Color c, float gloss) { var l = c.linear; slot[at] = new Vector4(l.r, l.g, l.b, gloss); }
            for (int i = 0; i < Slots; i++) Put(i, new Color(0.5f, 0.5f, 0.5f), 0.3f);
            Put(0, baseC, 0.12f); Put(1, sleeve, 0.12f); Put(2, dark, 0.18f); Put(3, C(k.sock, black), 0.1f); Put(5, new Color(0.05f, 0.05f, 0.055f), 0.42f);
            Put(6, Color.white, 0.32f); Put(7, new Color(0.86f, 0.86f, 0.86f), 0.3f); Put(8, hair, 0.12f); Put(9, hair, 0.12f);
            Put(10, gloves, 0.3f); Put(11, helmet, official ? 0.45f : 0.58f);
            Put(12, white, 0.4f); Put(13, gear, 0.4f); Put(14, white, 0.5f); Put(15, new Color(0.82f, 0.84f, 0.88f), 0.85f); Put(16, white, 0.42f);
            Put(17, trim, 0.3f); Put(18, gloves, 0.45f); Put(19, trim, 0.45f); Put(20, new Color(0.78f, 0.71f, 0.56f), 0.15f);
            var m = new Material(Shader.Find("NHL/Kit"));
            m.SetVectorArray("_Slot", slot);
            m.SetColor("_Stripe", Color.black);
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
                m.SetFloat("_HemY", lay.hemY); m.SetFloat("_YokeY", k.yoke); m.SetVector("_Shoulder", new Vector4(lay.arm, lay.shoulderY - lay.hemY, 0f, 0f));
                m.SetColor("_Collar", C(k.collar, white)); m.SetColor("_CollarTrim", C(k.collarTrim, white));
                m.SetFloat("_NeckY", lay.neckY);
                m.SetVector("_FrontRect", new Vector4(k.crestX, lay.hemY + k.crestY, k.crestW / 2f, k.crestH / 2f));
                var edge = C(k.crestEdge, Color.clear); m.SetColor("_CrestEdge", edge);
            }
            if (!official) Nameplate(m, role, font, k, lay);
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

        public override void Wear(Texture sheet, Texture crest)
        {
            if (!jerseyMat || official) return;
            if (sheet) { jerseyMat.SetTexture("_Kit", sheet); jerseyMat.SetFloat("_KitOn", 1f); }
            if (crest) jerseyMat.SetTexture("_FrontTex", crest);
        }

        public override void Change(KitData k) { if (!official && k.body != "") dress(k); }

        /// The name and number for the back of his jersey, rendered once into a texture.
        void Nameplate(Material m, RoleData role, Font font, KitData k, Layout lay)
        {
            float y = lay.shoulderY;
            m.SetVector("_BackRect", new Vector4(0, y - 0.235f, 0.19f, 0.225f)); // 38 x 46 cm: the name, then numbers about 30 cm tall
            m.SetVector("_SleeveRect", new Vector4(y - 0.075f - k.armDrop, 0.055f, 0.045f, 0.24f));
            if (role.number < 0 || font == null) return;
            Color C(string hex) => Mats.Hex(hex, Color.clear);
            var last = role.name.Contains(" ") ? role.name.Substring(role.name.LastIndexOf(' ') + 1) : role.name;
            m.SetTexture("_BackTex", Plates.Render(last.ToUpperInvariant(), role.number.ToString(), C(k.name), C(k.number), C(k.outline), C(k.plate)));
            m.SetTexture("_SleeveTex", Plates.Number(role.number.ToString(), C(k.armNumber), C(k.armOutline), 128, 104));
        }

        /// A hand's own axes as it hangs in the model (z down the fingers, y across the knuckles to the first finger), and how
        /// far the middle of the palm is from the wrist.
        static Quaternion HandAxes(Transform hand, Transform index, Transform pinky, out float palm)
        {
            var knuckles = (index.position + pinky.position) / 2f - hand.position;
            palm = knuckles.magnitude * 0.8f;
            return Quaternion.Inverse(hand.rotation) * Quaternion.LookRotation(knuckles, index.position - pinky.position);
        }

        /// His stick: rigid, from the butt (its origin) down the shaft (z) to the heel. The blade runs on from the heel in the
        /// same plane as the shaft, away from him, curved a little to the forehand (the left: they all shoot right).
        void MakeStick()
        {
            stick = new GameObject("Stick").transform; stick.SetParent(transform, false);
            var shaft = Mats.Lit(goalie ? new Color(0.92f, 0.92f, 0.92f) : new Color(0.07f, 0.07f, 0.08f), 0.55f);
            var tape = Mats.Lit(goalie ? new Color(0.92f, 0.92f, 0.92f) : new Color(0.05f, 0.05f, 0.05f), 0.25f);
            var white = Mats.Lit(new Color(0.9f, 0.9f, 0.9f), 0.3f);
            MeshKit.Prim(PrimitiveType.Cube, "Shaft", stick, new Vector3(0, 0, stickLen / 2f), new Vector3(0.07f, 0.1f, stickLen), shaft);
            MeshKit.Prim(PrimitiveType.Cube, "Knob", stick, new Vector3(0, 0, 0.2f), new Vector3(0.095f, 0.125f, 0.4f), white);
            if (goalie) MeshKit.Prim(PrimitiveType.Cube, "Paddle", stick, new Vector3(0, 0.05f, stickLen - 1.05f), new Vector3(0.085f, 0.3f, 2.1f), shaft);
            blade = new GameObject("Blade").transform; blade.SetParent(stick, false); blade.localPosition = new Vector3(0, 0, stickLen);
            float h = goalie ? 0.36f : 0.25f, piece = goalie ? 0.44f : 0.36f;
            var at = new Vector3(0, h / 2f, -0.06f);
            for (int i = 0; i < 3; i++)
            {
                var turn = Quaternion.Euler(0, -3f - 8f * i, 0);
                var seg = MeshKit.Prim(PrimitiveType.Cube, "BladeMesh", blade, at + turn * new Vector3(0, 0, piece / 2f), new Vector3(0.055f, h - (i == 2 ? 0.04f : 0f), piece + 0.02f), tape);
                seg.transform.localRotation = turn;
                at += turn * new Vector3(0, 0, piece);
            }
        }

        // --- posing him ---------------------------------------------------------------------

        /// A deke, how far he's into each half of it: the way he makes as if to go, and the way he goes. (Off a shot fake he's sold it already.)
        float DekeT => actT + (wasAct == Act.Shoot ? 0.2f : 0f);
        float DekeSell => Smooth(0f, 0.2f, DekeT) * (1f - Smooth(0.28f, 0.46f, DekeT));
        float DekeGo => Smooth(0.3f, 0.52f, DekeT) * (1f - Smooth(0.95f, 1.25f, DekeT));
        static float Smooth(float a, float b, float x) { float t = Mathf.Clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); }

        public override void Snap() { first = true; held[0] = held[1] = false; locked = hold = blocked = bodyTurn = closing = 0f; lockedAt = -9f; downL = downR = going = 0f; wasDown = aimed = Holding = false; puckV = Vector3.zero; puckWas = puckAt; blendInit = feetInit = headInit = false; headYawV = headPitchV = 0; stopTimer = 0; accel = 0; turnRate = 0; bank = bankV = 0; }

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
            // (a goal: he finishes his shot before he knows it's in; and the others take a moment to)
            if (a == Act.Celebrate && act != a)
            {
                if (((act == Act.Shoot || act == Act.Backhand) && actT < 0.85f) || (act == Act.Slap && actT < Strike + 0.45f) || (act == Act.Tip && actT < 0.55f)) a = act;
                else if (act != Act.Shoot && act != Act.Backhand && act != Act.Slap && act != Act.Tip && (cheerWait += dt) < Mathf.PerlinNoise(seed + 60f, 0.5f) * 0.6f) a = act;
            }
            else cheerWait = 0f;
            if (a != act)
            {
                if (a == Act.Celebrate) { scored = act == Act.Shoot || act == Act.Backhand || act == Act.Slap || act == Act.Tip; cheer = cheerAs >= 0 ? cheerAs : Random.Range(0, 3); hug = 0f; }
                if (a == Act.Party) { scored = false; if (act != Act.Lift) hug = 0f; }
                if (a == Act.Lift) liftsOff = CupStands;
                if (a == Act.Hit) { knock = Vector3.zero; knockFrom = vel; knockYaw = yaw; sinceHit = 0f; }
                if (a == Act.Check) drove = act == Act.Lineup; // (a man just leaning on another, in a battle, hasn't come at him)
                if (a == Act.Shoot) snapShot = speed > 15f || Mathf.PerlinNoise(seed + 90f, Clock() * 3f) > 0.55f; // in stride he snaps it; with time, he drags it
                if (a == Act.Down && !goalie && fell > 2.2f)
                {
                    // whichever way he was going when he went: tripped, onto his front; run into, or put down in a fight, onto his back
                    fell = 0f; var by = rival ? transform.InverseTransformPoint(rival.transform.position) : -Vector3.forward;
                    onBack = fallAs >= 0 ? fallAs == 1 : act == Act.Fight || (by.z > 0.9f && by.magnitude < 6f);
                }
                wasAct = act; act = a; actStart = Clock(); actT = 0f;
                if (soon.shooting && (act == Act.Shoot || act == Act.Backhand || act == Act.Slap)) actT = Mathf.Max(0f, (act == Act.Slap ? Strike : 0.47f) - soon.shotIn); // (no time to wind up: a rebound, a quick one. The blade goes through it when it goes)
                hurried = act == Act.Slap && actT > 0.62f; // (with no wind-up behind it he doesn't come through as hard)
                if (Saving && going < 0.2f) aimed = false;
                if (act == Act.Slap)
                {
                    // how he'll hit it: the full swing from out at the point, a shorter one the nearer he is, or the faster he's going; off a pass, open to the man it comes from, and now and then right down on his back knee
                    oneT = soon.shooting && soon.oneTimer; netYaw = 90f - (soon.shooting ? soon.shotAim : heading); facedAt = Mathf.Clamp(Mathf.DeltaAngle(netYaw, yaw), -45f, 105f); float far = Mathf.Abs(89f - Mathf.Abs(pos.x));
                    wound = oneT ? 0.4f * Smooth(28f, 50f, far) : Mathf.Lerp(0.55f, 1f, Smooth(20f, 42f, far)) * (1f - 0.35f * Smooth(8f, 18f, speed));
                    if (oneT) feed = Mathf.Clamp(Mathf.DeltaAngle(netYaw, Quaternion.LookRotation(soon.feedFrom).eulerAngles.y), 28f, 82f); else feed = 62f;
                    kneel = kneelAs >= 0 ? kneelAs == 1 : oneT && speed < 9f && Mathf.PerlinNoise(seed + 170f, Clock() * 2.3f) > 0.5f;
                }
            }
            else actT += act == Act.Slap && hurried && actT < 1.3f ? dt * 0.6f : dt;
            if (act == Act.Slap && soon.shooting && soon.shotIn > 0.03f && !hurried) actT = Mathf.MoveTowards(actT, Strike - soon.shotIn, dt * 0.6f); // (the stick comes down when the puck goes)
            if (soon.drawing && drawn < 0f) { drawn = -soon.drawIn; drawTo = transform.InverseTransformDirection(soon.drawDir); } else drawn = act != Act.Faceoff ? -9f : drawn > -9f ? drawn + dt : drawn;
            slid = Mathf.MoveTowards(slid, act == Act.Slap && actT > 0.42f && actT < Strike + 0.25f ? 1f : 0f, dt * 4f); // (a slap shot: his bottom hand slides down the stick as it comes through)
            choke = Mathf.MoveTowards(choke, act == Act.Faceoff && !official ? 1f : 0f, dt * 3f);
            guard = Mathf.MoveTowards(guard, act == Act.Fight || Scrumming ? 1f : 0f, dt * 3.5f);
            frameDt = dt; cheerW = Mathf.MoveTowards(cheerW, Cheering || act == Act.Lift ? 1f : 0f, dt * 5f);
            if (!Ceremony) bareCup = false; else if (!official && (Rite && act != Act.Slump || CupOut)) bareCup = true;
            if (act == Act.Party) { partied = Clock(); cheer = Mathf.PerlinNoise(seed + 77f, Clock() * 0.23f) > 0.5f ? 2 : 3; }
            sinceHit += dt; fell += dt;
            if (act == Act.Hit && sinceHit < 0.25f) { var j = v - knockFrom; if (j.magnitude > knock.magnitude) knock = Vector3.ClampMagnitude(j, 14f); }
            bool thrown = sinceHit < 0.7f || act == Act.Lineup || act == Act.Check; // (a collision isn't him braking or turning)
            if (thrown) accel = Mathf.Max(accel, -5f);
            if (act == Act.Fight) lastFight = Clock();
            // how fast his direction of travel is turning (degrees a second)
            if (speed > 2f)
            {
                float vy = Quaternion.LookRotation(vel).eulerAngles.y;
                if (dt > 0) turnRate = Mathf.Lerp(turnRate, Mathf.DeltaAngle(velYaw, vy) / dt, ka);
                velYaw = vy;
            }
            else turnRate = Mathf.Lerp(turnRate, 0, ka);
            if (sinceHit < 0.7f) turnRate = 0f;
            // how far over he has to lean to hold that turn: his weight against the pull of it (to his right, if it's positive)
            {
                float pull = speed > 3f && !goalie ? speed * turnRate * Mathf.Deg2Rad / 32.2f : 0f;
                var inside = speed > 0.1f ? Vector3.Cross(Vector3.up, vel / speed) : Vector3.zero;
                float lean = Mathf.Atan(pull) * Mathf.Rad2Deg * Vector3.Dot(inside, transform.right);
                bank = Mathf.SmoothDamp(bank, stopTimer > 0 || blocked > 0f ? 0f : Mathf.Clamp(lean, official ? -15f : -33f, official ? 15f : 33f), ref bankV, 0.12f, 240f, dt);
            }
            Vector3 toPuck = puck - p; toPuck.y = 0;
            // a hockey stop: coming to a dead stop from speed, he turns sideways and digs both edges in (only easing off, he sits back on his skates)
            if (stopTimer <= 0 && accel < -14f && speed > 15f && slowest < 4f && sinceHit > 0.9f && act != Act.Lineup && act != Act.Check && act != Act.Shoot && act != Act.Backhand && act != Act.Slap && !goalie && !Holding && act != Act.Bench && act != Act.Box)
            {
                stopTimer = 0.9f; stopT = 0f;
                stopSide = Vector3.Cross(vel, toPuck).y >= 0 ? 1f : -1f;
            }
            if (stopTimer > 0)
            {
                stopTimer -= dt; stopT += dt;
                if (stopT > 0.3f && (speed < 2.5f || accel > 2f)) stopTimer = 0f;
                if (Spray && dt > 0 && stopT > 0.08f && speed > 4f)
                {
                    var ep = new ParticleSystem.EmitParams();
                    for (int i = 0; i < 3; i++)
                    {
                        ep.position = p + vel.normalized * 1.1f + transform.forward * Random.Range(-0.7f, 0.7f) + Vector3.up * 0.15f; // (off the front of the blades)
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
            if (act == Act.Bench && Mathf.Abs(floorY) > 0.1f && (over >= 0f || sit > 0f || speed < 3f)) { want = 90f - heading; backTarget = 0f; }
            else if (Ceremony) backTarget = 0f;
            else if (goalie)
            {
                if (toPuck.sqrMagnitude > 1f) want = Quaternion.LookRotation(toPuck).eulerAngles.y;
                backTarget = 0;
                if (act != Act.Bench)
                {
                    // his back stays to his net, and once he's down he can't spin round on his knees: a puck behind him, he looks for it
                    if (Mathf.Abs(p.x) > 76f) { float home = p.x > 0f ? -90f : 90f; want = home + Mathf.Clamp(Mathf.DeltaAngle(home, want), -80f, 80f); }
                    if (downL + downR <= 0f) setYaw = yaw;
                    else want = setYaw + (toPuck.sqrMagnitude < 25f ? 0f : Mathf.Clamp(Mathf.DeltaAngle(setYaw, want), -35f, 35f)); // (one that's got to him, he's square to already)
                }
            }
            else
            {
                float d = speed > 0.1f && toPuck.sqrMagnitude > 4f ? Vector3.Dot(vel.normalized, toPuck.normalized) : 0f;
                if (!hasPuck && speed > 3f && speed < 26f && d < -0.35f && act != Act.Bench && act != Act.Box) backTarget = 1f;
                else if (hasPuck || speed < 2f || d > -0.1f) backTarget = 0f;
            }
            backBlend = Mathf.MoveTowards(backBlend, backTarget, dt * 3f);
            if (Ceremony) backBlend = Mathf.MoveTowards(backBlend, 0f, dt * 6f);
            if (backBlend > 0.5f && toPuck.sqrMagnitude > 4f) want = Quaternion.LookRotation(toPuck).eulerAngles.y;
            if (Cheering)
            {
                Mates(dt);
                backBlend = Mathf.MoveTowards(backBlend, 0f, dt * 6f); if (speed <= 2f) want = yaw;
                if (mate) { var to = mate.transform.position - p; float m = new Vector2(to.x, to.z).magnitude; if (m > 0.4f && m < 7f) want = Mathf.LerpAngle(want, Quaternion.LookRotation(new Vector3(to.x, 0f, to.z)).eulerAngles.y, (1f - Smooth(5f, 11f, speed)) * (1f - Smooth(5f, 7f, m))); } // (as he pulls up, he turns to him)
            }
            else { hug = 0f; mate = null; }
            if (fell < 1.5f) want = yaw; // (down, he slides whichever way he's going)
            if (Signalling && act != Act.SigArm) { want = 90f - heading; backBlend = Mathf.MoveTowards(backBlend, 0f, dt * 6f); }
            if (Scrumming || act == Act.Part || act == Act.Fight || soon.squared && (act == Act.Glide || act == Act.Skate)) { want = 90f - heading; backBlend = Mathf.MoveTowards(backBlend, 0f, dt * 6f); }
            if (stopTimer > 0 && !Scrumming) want = velYaw + 80f * stopSide;
            bool slapping = act == Act.Slap && !goalie;
            if (slapping) { netYaw = 90f - (soon.shooting ? soon.shotAim : heading); want = netYaw + SlapOpen(actT); backBlend = Mathf.MoveTowards(backBlend, 0f, dt * 6f); stopTimer = 0f; }
            if (sinceHit < 0.55f) want = knockYaw; // knocked off his line, not turning onto a new one
            if (dt > 0) yaw = Mathf.SmoothDampAngle(yaw, want, ref yawVel, stopTimer > 0 ? 0.06f : slapping ? 0.045f : 0.14f, slapping ? 1100f : 900f, dt);
            opened = slapping ? Mathf.DeltaAngle(netYaw, yaw) : 0f;
            transform.rotation = Quaternion.Euler(0, yaw, 0);
            if (goalie && !Ceremony) Read(puck, dt); else if (goalie) { downL = Mathf.MoveTowards(downL, 0f, dt * 2f); downR = Mathf.MoveTowards(downR, 0f, dt * 2f); }
            Idle(dt);
            Animate(hasPuck, dt);
        }

        void Animate(bool hasPuck, float dt)
        {
            foreach (var (t, r, lp) in rest) { t.localRotation = r; t.localPosition = lp; }
            float k = Mathf.Clamp01(speed / 30f);
            float since = Clock() - actStart;
            bool back = backBlend > 0.5f;
            // how much of each way of skating: striding (not when coasting to a stop), quick starts, crossovers
            float strideW = Smooth(3.5f, 9f, speed) * Smooth(-7f, -1.5f, accel);
            strideW *= Smooth(1.9f, 2.5f, fell);
            if (sinceHit < 0.9f) strideW *= Smooth(0.5f, 0.9f, sinceHit); // he's not striding, he's staying up
            strideW = Mathf.Max(strideW, Smooth(4f, 12f, accel) * Smooth(0.2f, 1.5f, speed) * (1f - backBlend)); // (from a standstill, it's the first steps that get him going)
            if (act == Act.Slap && !goalie) strideW *= 1f - Smooth(0f, 0.2f, actT) * (1f - Smooth(1.35f, 1.6f, actT)); // (he glides into a slap shot)
            striding = blendInit ? Mathf.MoveTowards(striding, strideW, dt * 5f) : strideW; strideW = striding; // (a stride winds down; it doesn't stop dead)
            float accW = Smooth(4f, 14f, accel) * (1f - backBlend);
            float crossW = Smooth(28f, 60f, Mathf.Abs(turnRate)) * Smooth(7f, 12f, speed) * Smooth(5f, 14f, Mathf.Abs(bank)) * strideW;
            float runW = accW * (1f - Smooth(11f, 19f, speed)) * Smooth(0.75f, 0.95f, speed > 0.5f ? Vector3.Dot(vel / speed, transform.forward) : 1f); // the first few strides are run, on his toes
            // about two pushes a second at full speed (a full left-right cycle about once a second), quicker from a standstill
            float cadence = back ? 0.45f + 0.022f * speed : Mathf.Lerp(0.35f + 0.026f * speed, 1.75f, runW);
            phase += dt * cadence * Mathf.PI * 2f;
            // quick hands standing still, longer pushes at speed, and never quite the same twice
            float mood = Mathf.PerlinNoise(seed, Clock() * 0.7f);
            dribble += dt * Mathf.PI * 2f * Mathf.Lerp(1.5f, 0.75f, k) * Mathf.Lerp(0.55f, 1.35f, mood);
            float drop = goalie ? 1.2f * size : official ? 0.13f + 0.14f * strideW + 0.38f * k + 0.25f * runW + (back ? 0.32f * Smooth(2f, 9f, speed) : 0f) : 0.32f + 0.12f * strideW + 0.42f * k + 0.3f * runW + (back ? 0.42f * Smooth(2f, 9f, speed) : 0f); // the knees bend deeper the faster he goes
            float lean = goalie ? 38f : official ? (back ? 10f + 8f * Smooth(2f, 9f, speed) : 7f + 8f * strideW + 17f * k + 5f * accW + 10f * runW) : back ? 18f + 9f * Smooth(2f, 9f, speed) : 18f + 5f * strideW + 20f * k + 6f * accW + 14f * runW;
            float over = bank * Mathf.Deg2Rad, inward = Mathf.Sin(over) * 3f; // into the turn: hips inside, skates outside
            float roll = -bank * 0.85f;
            if (!goalie) drop += 3f * (1f - Mathf.Cos(over)) + 0.2f * Mathf.Abs(Mathf.Sin(over));
            float fy = footY;
            Vector3 fl, fr; float yawL = 0, yawR = 0, stopTurn = 0f;
            if (goalie)
            {
                // the crouch: feet wide, knees bent and in, chest over them
                fl = new Vector3(-1.15f * size, fy, 0f); fr = new Vector3(1.15f * size, fy, 0f); yawL = -14f; yawR = 14f;
                {
                    // across his crease. The skate he pushes off stays where it is on the ice while the rest of him goes, then closes up
                    // behind him; short, square steps when it's a little way, and for a long one the front skate turned to
                    // where he's going and gliding, with one hard push behind it
                    var go = transform.InverseTransformDirection(vel); float side = go.x >= 0f ? 1f : -1f, fast = Mathf.Abs(go.x);
                    float wt = Smooth(0.7f, 2f, fast) * (1f - Mathf.Max(downL, downR)), far = Smooth(4.5f, 8f, fast), len = Mathf.Lerp(1.1f, 2.9f, far) * size;
                    if (pushSide != side && fast > 0.7f) { pushSide = side; pushed = 0f; }
                    pushed = fast < 0.5f ? Mathf.MoveTowards(pushed, 0f, dt * 2f) : Mathf.Repeat(pushed + fast * dt / len, 1f);
                    float half = 0.5f * len, off_ = pushed < 0.5f ? pushed * len : half * (1f - Smooth(0.5f, 1f, pushed)); // (the pushing skate: how far behind him it's been left)
                    float step = pushed < 0.5f ? half * Smooth(0f, 0.5f, pushed) : half - (pushed - 0.5f) * len; // (the front one, stepping: out ahead of him, then it stays put while he comes over it)
                    float lift = 0.12f * size * Mathf.Sin(Mathf.PI * Mathf.Clamp01(pushed < 0.5f ? 0f : (pushed - 0.5f) * 2f)), liftF = 0.1f * size * (1f - far) * Mathf.Sin(Mathf.PI * Mathf.Clamp01(pushed * 2f));
                    var trail = new Vector3(-side * off_, lift, -0.25f * far * off_); var front = new Vector3(side * Mathf.Lerp(step, 0.12f, far), liftF, 0.12f * far);
                    if (side > 0f) { fl += trail * wt; fr += front * wt; yawR += 72f * far * wt; } else { fr += trail * wt; fl += front * wt; yawL -= 72f * far * wt; }
                    drop += 0.16f * size * wt * far; roll -= side * (2f + 5f * far) * wt;
                    // out of his net and back into it: the skates in and out, one after the other
                    float inOut = Smooth(1.5f, 4f, Mathf.Abs(go.z)) * (1f - wt) * (1f - Mathf.Max(downL, downR)), c = Mathf.Sin(phase);
                    fl.x -= 0.32f * Mathf.Max(0f, c) * inOut; fr.x += 0.32f * Mathf.Max(0f, -c) * inOut; yawL -= 16f * c * inOut; yawR -= 16f * c * inOut;
                }
                // down in the butterfly: both knees to the ice at once, faster than you can see; up again a leg at a time
                bool down = Saving;
                if (down) { downL = Mathf.MoveTowards(downL, 1f, dt / 0.2f); downR = Mathf.MoveTowards(downR, 1f, dt / 0.2f); }
                else
                {
                    if (wasDown) upLeft = transform.InverseTransformPoint(puckAt).x > 0f; // off the leg away from the puck
                    if (upLeft) { downL = Mathf.MoveTowards(downL, 0f, dt / 0.38f); if (downL < 0.4f) downR = Mathf.MoveTowards(downR, 0f, dt / 0.38f); }
                    else { downR = Mathf.MoveTowards(downR, 0f, dt / 0.38f); if (downR < 0.4f) downL = Mathf.MoveTowards(downL, 0f, dt / 0.38f); }
                }
                wasDown = down;
                float w = (Smooth(0f, 1f, downL) + Smooth(0f, 1f, downR)) * 0.5f;
                drop = Mathf.Lerp(drop, hipY - 1.62f * size, w); lean = Mathf.Lerp(lean, 20f, w);
                // he goes to it, whole body: over toward it, and round it if it's at his chest
                lean += 9f * toChest + (act == Act.Beaten ? 12f * Smooth(0.55f, 0.9f, actT) : 0f);
                roll -= across * 5f; drop += 0.2f * size * Mathf.Max(kickL, kickR);
                { float c = Smooth(0f, 1f, covering); lean = Mathf.Lerp(lean, 58f, c); drop += 0.3f * size * c; roll -= Mathf.Clamp(coverAt.x, -2f, 2f) * 5f * c; } // right down over it
            }
            else
            {
                // gliding: both blades on the ice, one a little ahead
                var gl = new Vector3(-0.48f, fy, 0.25f); var gr = new Vector3(0.48f, fy, -0.15f);
                var sl = Stride(-1f, phase, k, runW, cadence, back, out float yl);
                var sr = Stride(1f, phase + Mathf.PI, k, runW, cadence, back, out float yr);
                // coasting round a turn: the inside skate leads
                float lead = Mathf.Sin(over) * 1.1f;
                gl.z -= lead; gr.z += lead;
                if (crossW > 0f)
                {
                    float outside = bank >= 0f ? -1f : 1f;
                    sl = Vector3.Lerp(sl, Cross(-1f, outside, phase, k), crossW); sr = Vector3.Lerp(sr, Cross(1f, outside, phase + Mathf.PI, k), crossW);
                    yl = Mathf.Lerp(yl, 0f, crossW); yr = Mathf.Lerp(yr, 0f, crossW);
                }
                if (back) { gl.x = -0.72f; gr.x = 0.72f; } // a wider base going backward
                fl = Vector3.Lerp(gl, sl, strideW); fr = Vector3.Lerp(gr, sr, strideW);
                yawL = Mathf.Lerp(-8f, yl, strideW); yawR = Mathf.Lerp(8f, yr, strideW);
                roll += Mathf.Sin(phase) * 4f * strideW; // over the gliding leg
                if (!back) drop += 0.09f * (0.4f + k) * strideW * Mathf.Cos(phase * 2f); // down into each push, up as it ends
                fl.x -= inward * 0.4f; fr.x -= inward * 0.4f;
                // easing off: feet apart, sitting back against it
                float ease = Smooth(5f, 15f, -accel) * Smooth(4f, 9f, speed) * (stopTimer > 0 || sinceHit < 0.9f ? 0f : 1f) * (1f - 0.6f * backBlend);
                drop += 0.32f * ease; lean -= 7f * ease; fl.x -= 0.28f * ease; fr.x += 0.28f * ease; fl.z += 0.45f * ease; fr.z += 0.15f * ease;
                if (stopTimer > 0)
                {
                    // the stop: hips and skates across his line of travel, a wide base out ahead of him, knees deep, his weight
                    // thrown back against it, and his chest and eyes still round toward where he was going
                    float dig = Smooth(0f, 0.16f, stopT), g = Mathf.Clamp(-accel / 32f, 0.25f, 0.95f) * dig, back_ = Mathf.Atan(g) * Mathf.Rad2Deg * 0.75f * Smooth(1f, 7f, speed);
                    float ahead = -stopSide * Mathf.Sin(back_ * Mathf.Deg2Rad) * 2.6f; // (his feet slide out in front)
                    fl = new Vector3(-0.72f + ahead, fy, stopSide > 0f ? 0.4f : -0.3f); fr = new Vector3(0.72f + ahead, fy, stopSide > 0f ? -0.3f : 0.4f); yawL = yawR = 0;
                    drop += 0.25f + 0.55f * dig; lean = 24f; roll = -stopSide * back_ * 0.8f; stopTurn = stopSide * 34f * dig;
                }
            }
            float swayX = 0f, coil = stopTurn, fore = 0f; // his shoulders turned, and his weight ahead of his feet
            switch (act)
            {
                case Act.Lineup: // coming in: knees bent, coiled behind a shoulder
                {
                    float f = Smooth(0f, 0.25f, actT);
                    lean += 9f * f; drop += 0.5f * f; coil = 24f * f; fore = -0.1f * f;
                    break;
                }
                case Act.Check:
                    if (drove)
                    {
                        // through him, up off his back leg behind the shoulder; then he gathers himself
                        float f = Smooth(0f, 0.15f, actT) * (1f - Smooth(0.22f, 0.5f, actT));
                        lean += Mathf.Lerp(9f, 20f, f); drop += Mathf.Lerp(0.35f, 0.02f, f); fore = 1.2f * f; coil = Mathf.Lerp(10f, 46f, f); roll += 7f * f;
                        fl = Vector3.Lerp(fl, new Vector3(-0.5f, fy, 0.5f), f); fr = Vector3.Lerp(fr, new Vector3(0.65f, fy, -1.0f), f);
                    }
                    else if (!rival) { lean += 10f; drop += 0.25f; }
                    break;
                case Act.Faceoff:
                    if (official)
                    {
                        // over the dot, one knee giving; he straightens as soon as it's gone
                        lean = 30f; drop = 0.5f * size; fl = new Vector3(-0.6f, fy, 0.25f); fr = new Vector3(0.6f, fy, -0.25f);
                    }
                    else if (!goalie)
                    {
                        // low and wide over the dot, and a little lower as it's dropped
                        float set = Smooth(-0.6f, -0.3f, drawn);
                        lean = 40f + 4f * set; drop += 0.6f + 0.1f * set; fl = new Vector3(-1.0f, fy, 0.15f); fr = new Vector3(1.0f, fy, -0.1f); yawL = -14f; yawR = 16f;
                    }
                    break;
                case Act.Deke: case Act.DekeR:
                    if (carrying && !goalie)
                    {
                        // he sells it one way, head, shoulder and all, then pushes off that foot and goes the other
                        float to = act == Act.Deke ? -1f : 1f, sell = DekeSell, go = DekeGo, dir = to * (go - sell);
                        lean += 9f * sell + 6f * go; drop += 0.34f * sell + 0.24f * go; roll -= 13f * dir; swayX += 0.42f * dir; coil -= 20f * dir;
                        fl.x -= 0.4f * (to > 0f ? sell + 0.6f * go : 0.5f * go); fr.x += 0.4f * (to < 0f ? sell + 0.6f * go : 0.5f * go);
                    }
                    break;
                case Act.SigTrip: lean = 56f; drop = 1.15f * size; roll -= 7f; fr.z += 0.45f; fl.z -= 0.3f; break; // (down to his own shin)
                case Act.Party: case Act.Shake: case Act.Lift: case Act.Slump: case Act.Pose: case Act.Kneel: if (!official) RiteBody(ref lean, ref drop, ref roll, ref coil, ref fl, ref fr, ref yawL, ref yawR, fy); break;
                case Act.Celebrate: CheerBody(ref lean, ref drop, ref roll, ref coil, ref fl, ref fr, fy); break;
                case Act.Scrum: case Act.Shove: if (!goalie && !official) { Scrum(dt); ScrumBody(ref lean, ref drop, ref roll, ref coil, ref fore, ref swayX, ref fl, ref fr, ref yawL, ref yawR, fy); } break;
                case Act.Part: lean = 13f + 3f * Mathf.Sin(Clock() * 3.1f + seed); drop += 0.28f; fl = new Vector3(-0.85f, fy, 0.35f); fr = new Vector3(0.85f, fy, -0.4f); yawL = -14f; yawR = 14f; break; // (feet wide, leaning in to keep them off each other)
                case Act.Fight: if (!goalie) { Fists(dt); FightBody(ref lean, ref drop, ref roll, ref coil, ref fore, ref swayX, ref fl, ref fr, ref yawL, ref yawR, fy); } break;
            }
            // a shot: the body loads, then goes through it
            {
                // (as he slows down; at speed the stride does all this)
                float idle = (1f - Smooth(3f, 12f, speed)) * (act == Act.Glide || act == Act.Skate || act == Act.Faceoff ? 1f : 0.3f) * (Saving ? 0f : 1f), e = Smooth(0f, 1f, easy);
                lean += 1.3f * breath * idle; drop += 0.015f * breath * idle; idle *= slack; drop += 0.05f * sway * idle;
                if (official)
                {
                    // at ease: a hand on each hip or both behind him, his weight on one leg; or bent over with them on his knees, watching
                    roll += 1.5f * sway * idle; swayX = 0.16f * sway * idle;
                    if (rest_ == 2) { lean += 27f * e; drop += 0.42f * e; fl.x -= 0.15f * e; fr.x += 0.15f * e; } else { lean -= 5f * e; drop -= 0.07f * e; roll += 1.8f * e * (seed > 25f ? 1f : -1f); }
                }
                else if (goalie) { roll += 2f * sway * idle; swayX = 0.16f * sway * idle; lean -= 14f * e; drop -= 0.55f * size * e; fl.x += 0.25f * e; fr.x -= 0.25f * e; }
                else
                {
                    roll -= 2.5f * sway * idle; swayX = 0.2f * sway * idle;
                    // coasting: a skate slides a little ahead, then the other
                    float ahead = (Mathf.PerlinNoise(seed + 50f, Clock() * 0.45f) - 0.5f) * 1.1f * (1f - strideW) * (act == Act.Glide || act == Act.Skate ? 1f : 0f) * Smooth(0.8f, 3f, speed) * slack;
                    fl.z += ahead; fr.z -= ahead;
                    if (rest_ == 1) { lean += 24f * e; drop += 0.35f * e; fl.x -= 0.2f * e; fr.x += 0.2f * e; } else { lean -= 9f * e; drop -= 0.2f * e; }
                }
            }
            Block(ref lean, ref drop, ref roll, ref coil, ref fore, ref fl, ref fr, ref yawL, ref yawR, fy, dt);
            Battle(ref lean, ref drop, ref roll, ref coil, ref fore, ref swayX, ref fl, ref fr, ref yawL, ref yawR, fy, dt);
            Knocked(ref lean, ref drop, ref roll, ref coil, ref fore, ref fl, ref fr, fy);
            OffIce(ref lean, ref drop, ref roll, ref coil, ref fore, ref fl, ref fr, ref yawL, ref yawR, fy);
            float shotYaw = -coil, shift = swayX + (goalie ? across * 0.32f : inward * 0.6f);
            if (act == Act.Tip)
            {
                // (where it'll get to him, or got to him; not knowing, straight out in front of his stick)
                if (soon.tipping) { tipped = -soon.tipIn; tipSpot = transform.InverseTransformPoint(transform.position + soon.tipAt); tipOff = transform.InverseTransformDirection(soon.tipTo); }
                else { tipSpot = new Vector3(1.4f, 0.1f, 3.6f); tipOff = Vector3.left; tipped = actT - 0.6f; }
            }
            ShotBody(ref lean, ref drop, ref shotYaw, ref shift, ref fore, ref fl, ref fr, ref yawL, ref yawR, fy);
            pitch = toeL = toeR = 0f;
            // the arms, as he'd like them; then everything eased in from whatever he was doing before
            bool lowOn = Reach(hasPuck, dt, strideW, drop, lean, out var top, out var low, out var end);
            if (fell < 2.6f) lowOn = Fall(lowOn, ref drop, ref lean, ref roll, ref fore, ref shift, ref shotYaw, ref fl, ref fr, ref yawL, ref yawR, ref top, ref low, ref end, fy);
            Set(P.Pitch, pitch); Set(P.ToeL, toeL); Set(P.ToeR, toeR);
            Set(P.Drop, drop); Set(P.Lean, lean); Set(P.Roll, roll); Set(P.YawL, yawL); Set(P.YawR, yawR); Set(P.Twist, shotYaw); Set(P.Shift, shift); Set(P.Fore, fore);
            Set(P.FlX, fl); Set(P.FrX, fr); Set(P.TopX, top); Set(P.LowX, low); Set(P.BladeX, end); Set(P.Grip, lowOn ? 1f : 0f);
            Blend((act == Act.Party ? cheer * 8000 : 0) + (act == Act.Fight && foe && foe.act == Act.Down ? 4000 : 0) + (this.over >= 0f ? 1000 : Mathf.Abs(floorY) > 0.1f ? 2000 : 0) + (act == Act.Shove ? Act.Scrum : act) * 16 + (stopTimer > 0 ? 8 : 0) + (lowOn ? 4 : 0) + (back ? 2 : 0) + (carrying ? 1 : 0), dt);
            drop = shown[(int)P.Drop]; lean = shown[(int)P.Lean]; roll = shown[(int)P.Roll]; shift = shown[(int)P.Shift]; shotYaw = shown[(int)P.Twist];
            fl = Shown(P.FlX); fr = Shown(P.FrX); fl.y = Mathf.Max(fl.y, fy - 0.05f); fr.y = Mathf.Max(fr.y, fy - 0.05f);

            var right = transform.right; var fwd = transform.forward;
            // the weight shifts over the gliding leg with each push
            pelvis.position += Vector3.down * drop + right * (Mathf.Sin(phase) * Mathf.Lerp(0.1f, 0.24f, backBlend) * strideW + shift) + fwd * shown[(int)P.Fore];
            pitch = shown[(int)P.Pitch]; toeL = shown[(int)P.ToeL]; toeR = shown[(int)P.ToeR];
            pelvis.rotation = Quaternion.AngleAxis(lean * 0.3f + pitch, right) * Quaternion.AngleAxis(roll, fwd) * pelvis.rotation;
            float twist = Mathf.Sin(phase) * Mathf.Lerp(11f + 4f * runW, 4f, backBlend) * strideW; // the shoulders turn against the hips
            // two hands on a stick: the bottom hand's shoulder comes forward and down to it
            float two = goalie || official ? 0f : shown[(int)P.Grip];
            chestYaw = 0f;
            foreach (var (sp, f) in new[] { (spine1, 0.25f), (spine2, 0.25f), (spine3, 0.2f) })
            {
                if (!sp) continue;
                float turn = twist * f * 2f + shotYaw * f * 1.4f - 18f * f * two;
                chestYaw += turn;
                sp.rotation = Quaternion.AngleAxis(turn, Vector3.up) * Quaternion.AngleAxis(-11f * f * two, fwd) * Quaternion.AngleAxis(lean * f, right) * sp.rotation;
            }
            if (!goalie) { float dip = fy * (1f - Mathf.Cos(over * 0.8f)); fl.y -= dip; fr.y -= dip; } // (tipped over, the ankle's nearer the ice)
            var wl = InLeg(thighL, calfL, footL, transform.TransformPoint(fl)); var wr = InLeg(thighR, calfR, footR, transform.TransformPoint(fr));
            yawL = shown[(int)P.YawL]; yawR = shown[(int)P.YawR];
            bool edges = !goalie && stopTimer <= 0 && sit <= 0f && this.over < 0f && act != Act.Fight && !Scrumming && fell > 2.3f;
            Edge(wl, fl.y - fy, edges, dt, ref footWasL, ref footVelL, ref yawL);
            Edge(wr, fr.y - fy, edges, dt, ref footWasR, ref footVelR, ref yawR);
            feetInit = true;
            if (!goalie)
            {
                IK(thighL, calfL, footL, wl, thighL.position + Quaternion.AngleAxis(Mathf.Max(0f, toeL) + Mathf.Min(0f, pitch), right) * fwd * 4f + right * -0.5f);
                IK(thighR, calfR, footR, wr, thighR.position + Quaternion.AngleAxis(Mathf.Max(0f, toeR) + Mathf.Min(0f, pitch), right) * fwd * 4f + right * 0.5f);
            }
            var edge = Quaternion.AngleAxis(goalie ? 0f : -bank * 0.8f, Vector3.forward); // on his edges
            footL.rotation = transform.rotation * Quaternion.Euler(toeL, yawL, 0) * edge * footRestL;
            footR.rotation = transform.rotation * Quaternion.Euler(toeR, yawR, 0) * edge * footRestR;
            if (goalie) { Pads(thighL, calfL, footL, wl, -1f, Smooth(0f, 1f, downL), kickL, shinL, ankleL); Pads(thighR, calfR, footR, wr, 1f, Smooth(0f, 1f, downR), kickR, shinR, ankleR); }
            Look(dt);
            if (official) { Officials(k, dt); return; }
            Hands(dt);
        }

        void Set(P i, float v) => raw[(int)i] = v;
        void Set(P i, Vector3 v) { raw[(int)i] = v.x; raw[(int)i + 1] = v.y; raw[(int)i + 2] = v.z; }
        Vector3 Shown(P i) => new Vector3(shown[(int)i], shown[(int)i + 1], shown[(int)i + 2]);

        /// Nobody stands like a statue: he breathes, his weight goes from skate to skate, his hands are never quite still. And
        /// with nothing going on (he's standing, the puck's a long way off) he eases out of his ready stance: upright, a hand
        /// off the stick; or bent over with it across his knees, getting his wind back. Each man his own way, for a while.
        void Idle(float dt)
        {
            float t = Clock();
            breath = Mathf.Sin(t * (1.5f + 0.35f * Mathf.Repeat(seed, 1f)) + seed);
            sway = (Mathf.PerlinNoise(seed + 40f, t * 0.35f) - 0.5f) * 2f;
            var to = puckAt - transform.position; to.y = 0;
            slack = carrying ? 0.15f : 0.25f + 0.75f * Smooth(8f, 30f, to.magnitude); // (close to the puck he's set, and there are legs about)
            if (official) slack = 0.6f + 0.4f * Smooth(8f, 30f, to.magnitude);
            bool still = speed < (goalie ? 5f : 1.6f) && !carrying && !Saving && (act == Act.Glide || act == Act.Skate) && to.magnitude > (goalie ? 105f : official ? 24f : 60f);
            quiet = still ? quiet + dt : 0f;
            if (Ceremony && !official) { quiet = 0f; rest_ = 0; easy = Mathf.MoveTowards(easy, speed < 3f || goalie ? 1f : 0f, dt * 1.5f); return; } // (nobody's set for anything)
            easy = Mathf.MoveTowards(easy, quiet > 1.2f ? 1f : 0f, dt * (still ? 0.7f : 2.5f));
            if (easy <= 0f && t > restAt) { rest_ = Mathf.PerlinNoise(seed + 60f, t * 0.05f) > 0.52f ? 1 : 0; if (official) rest_ = (int)Mathf.Repeat(seed * 7.3f + Mathf.Floor(t / 23f), 3f); restAt = t + 4f; }
        }

        /// A goalie reading a shot: where it's going to reach him, and what goes there. A glove to his left, the blocker to his
        /// right, a pad along the ice, his chest for the rest. (One that's going to beat him: he's late, and short.)
        void Read(Vector3 puck, float dt)
        {
            if (dt > 0f)
            {
                var v = (puck - puckWas) / dt;
                puckV = v.magnitude > 250f ? Vector3.zero : Vector3.Lerp(puckV, v, 1f - Mathf.Exp(-dt / 0.025f));
                puckWas = puck;
            }
            Vector3 at = transform.InverseTransformPoint(puck), going_ = transform.InverseTransformDirection(puckV);
            if (Saving)
            {
                if (going_.z < -20f && at.z > 0.6f)
                {
                    var c = at + going_ * Mathf.Max(0f, (at.z - 1.2f) / -going_.z);
                    c = new Vector3(Mathf.Clamp(c.x, -3.2f, 3.2f), Mathf.Clamp(c.y, 0.1f, 4.4f), 1.2f);
                    if (act == Act.Beaten) c = new Vector3(c.x * 0.7f, c.y * 0.7f, c.z);
                    aim = aimed ? Vector3.Lerp(aim, c, 1f - Mathf.Exp(-dt / 0.05f)) : c; aimed = true;
                }
                else if (aimed && act == Act.Save && puckV.magnitude < 6f && at.magnitude < 4f) aim = Vector3.Lerp(aim, new Vector3(at.x, at.y, 1.2f), 1f - Mathf.Exp(-dt / 0.05f));
            }
            // lying there in front of him, or against a pad: he falls on it
            bool cover = act == Act.Save && actT > 0.1f && at.y < 0.9f && at.z > -0.3f && at.magnitude < 4.6f && puckV.magnitude < 9f && (covering > 0.6f || Vector3.Dot(going_, new Vector3(at.x, 0f, at.z).normalized) < 1.5f); // (not one that's on its way out)
            if (cover) { var c = new Vector3(Mathf.Clamp(at.x, -2.6f, 2.2f), 0f, Mathf.Clamp(at.z, 1.0f, 3.1f)); coverAt = covering <= 0f ? c : Vector3.Lerp(coverAt, c, 1f - Mathf.Exp(-dt / 0.05f)); }
            covering = Mathf.MoveTowards(covering, cover ? 1f : 0f, dt / (cover ? 0.3f : 0.45f));
            bool go = Saving && aimed && (act != Act.Beaten || actT > 0.07f);
            going = Mathf.MoveTowards(going, go ? 1f : 0f, dt / (go ? 0.2f : 0.45f));
            float r = Smooth(0f, 1f, going) * (1f - Smooth(0f, 1f, covering)), high = Smooth(0.75f, 1.25f, aim.y);
            float left = Smooth(0.6f, 1.1f, -aim.x), right = Smooth(0.6f, 1.1f, aim.x), step = dt / 0.13f; // (a second shot while he's down: he has to get from the one to the other)
            toGlove = Mathf.MoveTowards(toGlove, left * high * r, step); toBlocker = Mathf.MoveTowards(toBlocker, right * high * r, step);
            kickL = Mathf.MoveTowards(kickL, left * (1f - high) * r, step); kickR = Mathf.MoveTowards(kickR, right * (1f - high) * r, step);
            toChest = Mathf.MoveTowards(toChest, (1f - left) * (1f - right) * high * r, step);
            across = Mathf.MoveTowards(across, Mathf.Clamp(aim.x, -2f, 2f) * r, dt * 14f);
            Holding = act == Act.Save && toGlove + toChest > 0.5f && puckV.magnitude < 12f && at.y > 0.9f && at.magnitude < 4.5f;
            heldFor = Mathf.MoveTowards(heldFor, Holding ? 0.65f : 0f, Holding ? dt : dt * 1.6f);
        }

        /// A goalie's leg, from his crouch (0) to the butterfly (1): the knee on the ice nearly under him, the shin flared out
        /// flat to the side, and the face of the pad turned to the shooter.
        void Pads(Transform thigh, Transform calf, Transform foot, Vector3 stand, float side, float down, float kick, Quaternion shin, Quaternion ankle)
        {
            Vector3 right = transform.right, fwd = transform.forward, hip = thigh.position;
            float kneeY = floorY + 0.5f * size, fall = Mathf.Min(hip.y - kneeY, thighLen * 0.98f), inward = -0.12f * side;
            var knee = new Vector3(hip.x, hip.y - fall, hip.z) + right * inward + fwd * Mathf.Sqrt(Mathf.Max(0.01f, thighLen * thighLen - fall * fall - 0.0144f));
            var ankleAt = knee + (right * (0.93f * side) - fwd * 0.3f).normalized * (shinLen * 0.99f);
            ankleAt.y = Mathf.Max(floorY + 0.42f * size, ankleAt.y);
            if (kick > 0f)
            {
                // a pad save: the leg thrown out along the ice, straight to the toe
                float wide = Mathf.Sqrt(Mathf.Max(0.01f, thighLen * thighLen - fall * fall));
                var kneeOut = new Vector3(hip.x, hip.y - fall, hip.z) + (right * side + fwd * 0.35f).normalized * wide;
                var toe = kneeOut + (right * side - fwd * 0.05f).normalized * (shinLen * 0.99f); toe.y = Mathf.Max(floorY + 0.42f * size, toe.y);
                knee = Vector3.Lerp(knee, kneeOut, kick); ankleAt = Vector3.Lerp(ankleAt, toe, kick);
            }
            var standing = foot.rotation;
            var at = Vector3.Lerp(stand, ankleAt, down);
            var pole = Vector3.Lerp(hip + fwd * 3f - right * (0.5f * side) - Vector3.up, knee, down);
            IK(thigh, calf, foot, at, pole);
            // the pad's face to the front
            var axis = (foot.position - calf.position).normalized;
            var face = Vector3.ProjectOnPlane(calf.rotation * shin * Vector3.forward, axis); var to = Vector3.ProjectOnPlane(fwd + Vector3.up * (0.12f * down), axis);
            calf.rotation = Quaternion.AngleAxis(Vector3.SignedAngle(face, to, axis), axis) * calf.rotation;
            foot.rotation = Quaternion.Slerp(standing, calf.rotation * ankle, down);
        }

        /// Taking a hit: his chest goes the way he's sent before his skates do, a foot is thrown out that way to catch him, his
        /// arms come up, and he rocks back over his feet. Against the boards the glass stops him.
        void Knocked(ref float lean, ref float drop, ref float roll, ref float coil, ref float fore, ref Vector3 fl, ref Vector3 fr, float fy)
        {
            const float all = 1.15f;
            handsOff = 0f;
            if (goalie || official || sinceHit > all || knock.sqrMagnitude < 4f) return;
            float t = sinceHit, hard = Mathf.Clamp(knock.magnitude / 9f, 0.6f, 1.2f), end = 1f - Smooth(0.75f, all, t);
            var way = transform.InverseTransformDirection(knock); way.y = 0; way.Normalize();
            // thrown over, then a rock back the other way
            float tip = (t / 0.17f * Mathf.Exp(1f - t / 0.17f) - 0.3f * Smooth(0.35f, 0.6f, t)) * hard * end;
            float room = Inside(transform.position + knock.normalized * 1.5f) + 1.5f; // how far he is from the boards, that way
            float most = Mathf.Asin(Mathf.Clamp((room - 0.8f) / 5f, 0.05f, 0.9f)) * Mathf.Rad2Deg;
            float over = Mathf.Min(tip * 52f, most);
            lean += way.z * over * (way.z < 0f ? 1f : 0.8f); roll -= way.x * over;
            coil += -way.x * 26f * tip;
            float give = Smooth(0f, 0.18f, t) * end;
            drop += 0.5f * hard * give;
            // the catching step
            float step = Smooth(0.04f, 0.24f, t) * (1f - Smooth(0.6f, all, t)), up = Mathf.Sin(Mathf.Clamp01((t - 0.04f) / 0.2f) * Mathf.PI) * 0.35f;
            var to = way * Mathf.Min(1.8f * hard, Mathf.Max(0.2f, room - 0.6f));
            bool left = Mathf.Abs(way.x) > 0.35f ? way.x < 0f : way.z < 0f;
            var catching = new Vector3((left ? -0.55f : 0.55f) + to.x, fy + up, to.z); var other = new Vector3(left ? 0.6f : -0.6f, fy, -to.z * 0.25f);
            fl = Vector3.Lerp(fl, left ? catching : other, step); fr = Vector3.Lerp(fr, left ? other : catching, step);
            handsOff = Smooth(0f, 0.06f, t) * (1f - Smooth(0.45f, 0.95f, t)) * Mathf.Min(1f, hard);
        }

        /// A crossover, on the same beat as the stride. The outside skate pushes out to the side, then is lifted across in front
        /// of the other and set down inside it; the inside skate pushes away under him, behind it, and comes back in.
        Vector3 Cross(float side, float outside, float ph, float k)
        {
            float psi = Mathf.Repeat(ph, Mathf.PI * 2f), big = 0.75f + 0.45f * k;
            bool outer = side == outside, onIce = psi < Mathf.PI;
            float u = (onIce ? psi : psi - Mathf.PI) / Mathf.PI, e = u * u * (3 - 2 * u), arc = Mathf.Sin(u * Mathf.PI);
            var set = outer ? new Vector2(-0.45f, 0.45f) : new Vector2(-0.65f, 0.2f); // where each is put down (x: toward the outside of the turn)
            var off = outer ? new Vector2(1.05f, -0.35f) : new Vector2(0.5f, -0.75f); // and where it leaves the ice
            var at = onIce ? Vector2.Lerp(set, off, e) : Vector2.Lerp(off, set, e) + new Vector2(0f, outer ? 0.4f : -0.1f) * arc;
            return new Vector3(at.x * outside * big, footY + (onIce ? 0f : arc * (outer ? 0.38f : 0.22f)), at.y * big);
        }

        /// A poke check, out and back: how far out his stick is. He jabs again if the first one doesn't do it.
        float Jab() { float t = Mathf.Repeat(actT, 0.56f); return Smooth(0f, 0.13f, t) * (1f - Smooth(0.2f, 0.48f, t)); }

        /// Off the ice: over the boards, a hand on them and a leg at a time; and sat on the bench, leaning on his knees.
        void OffIce(ref float lean, ref float drop, ref float roll, ref float coil, ref float fore, ref Vector3 fl, ref Vector3 fr, ref float yawL, ref float yawR, float fy)
        {
            if (sit > 0f)
            {
                float w = sit, easyBack = Mathf.PerlinNoise(seed + 140f, Clock() * 0.06f);
                lean = Mathf.Lerp(lean, Mathf.Lerp(34f, 12f, Smooth(0.35f, 0.65f, easyBack)), w) + 16f * Mathf.Sin(Mathf.PI * w); drop = Mathf.Lerp(drop, pelvisY - 1.85f, w); roll = Mathf.Lerp(roll, 0f, w); coil *= 1f - w; fore = Mathf.Lerp(fore, 0f, w);
                fl = Vector3.Lerp(fl, new Vector3(-0.55f, fy, 1.45f * size), w); fr = Vector3.Lerp(fr, new Vector3(0.55f, fy, 1.3f * size), w); yawL = Mathf.Lerp(yawL, -12f, w); yawR = Mathf.Lerp(yawR, 12f, w);
            }
            if (over >= 0f)
            {
                float u = over, w = Smooth(0f, 0.12f, u) * (1f - Smooth(0.88f, 1f, u));
                float Tuck(float a, float b) => Mathf.Sin(Mathf.PI * Mathf.Clamp01((u - a) / (b - a)));
                float first = Tuck(0.08f, 0.74f), last = Tuck(0.24f, 0.94f);
                lean = Mathf.Lerp(lean, 30f + 8f * Mathf.Sin(Mathf.PI * u), w); drop = Mathf.Lerp(drop, 0.75f - 0.35f * Mathf.Sin(Mathf.PI * u), w); roll = Mathf.Lerp(roll, 9f, w); coil = Mathf.Lerp(coil, 12f, w);
                fl = Vector3.Lerp(fl, new Vector3(-0.5f, fy + 1.75f * first, Mathf.Lerp(0.1f, 0.6f, Smooth(0.1f, 0.5f, u)) + 0.6f * first), w);
                fr = Vector3.Lerp(fr, new Vector3(0.5f + 0.25f * last, fy + 1.85f * last, Mathf.Lerp(-0.3f, 0.1f, Smooth(0.5f, 0.95f, u)) - 0.5f * last * (1f - u)), w);
            }
        }

        /// In front of a shot: down on a knee (going fast, on both, sliding), chest up behind it, the stick laid along the ice on one
        /// side and a glove out on the other; or, now and then, up on his feet, square, legs together and arms in. It stings a little
        /// when it gets him. Then up again, a leg at a time.
        void Block(ref float lean, ref float drop, ref float roll, ref float coil, ref float fore, ref Vector3 fl, ref Vector3 fr, ref float yawL, ref float yawR, float fy, float dt)
        {
            bool on = !goalie && !official && act == Act.Save;
            if (on && blocked <= 0f) { blockHow = speed > 13f ? 2 : Mathf.Repeat(seed * 7.3f + Mathf.Floor(Clock()) * 0.37f, 1f) < 0.3f ? 0 : 1; stungAt = -9f; }
            blocked = Mathf.MoveTowards(blocked, on ? 1f : 0f, dt / (on ? 0.32f : 0.55f));
            if (blocked <= 0f) return;
            // (it's hit him when it's right there and turns away)
            var to = puckAt - transform.position; to.y = 0f;
            if (on && stungAt < 0f && to.magnitude < 3.2f && actT > 0.2f) stungAt = Clock();
            float w = Smooth(0f, 1f, blocked), since = Clock() - stungAt, sting = stungAt > 0f && since < 0.5f ? Smooth(0f, 0.06f, since) * (1f - Smooth(0.08f, 0.5f, since)) : 0f;
            if (blockHow == 0)
            {
                lean = Mathf.Lerp(lean, 20f + 8f * sting, w); drop = Mathf.Lerp(drop, 0.4f + 0.12f * sting, w); roll = Mathf.Lerp(roll, 0f, w); coil = Mathf.Lerp(coil, 14f - 16f * sting, w);
                fl = Vector3.Lerp(fl, new Vector3(-0.32f, fy, 0.15f), w); fr = Vector3.Lerp(fr, new Vector3(0.32f, fy, -0.1f), w); fore -= 0.2f * sting * w;
                return;
            }
            // one knee down, the other foot planted out in front (or both down); the hips no lower than a thigh stands on its knee
            float knee = Mathf.Max(0f, hipY - thighLen - 0.3f);
            lean = Mathf.Lerp(lean, 12f + 12f * sting, w); drop = Mathf.Lerp(drop, knee, w); roll = Mathf.Lerp(roll, blockHow == 1 ? 5f : 0f, w); coil = Mathf.Lerp(coil, 6f - 18f * sting, w); fore -= 0.15f * sting * w;
            // (coming up, the front leg does it: the back foot is drawn in under him later)
            float back = on ? w : Smooth(0.25f, 0.9f, blocked);
            fr = Vector3.Lerp(fr, new Vector3(0.6f, fy + 0.25f, -shinLen * 0.92f), back); yawR = Mathf.Lerp(yawR, 12f, back);
            if (blockHow == 1) { fl = Vector3.Lerp(fl, new Vector3(-0.55f, fy, 1.15f), w); yawL = Mathf.Lerp(yawL, -8f, w); }
            else { fl = Vector3.Lerp(fl, new Vector3(-0.6f, fy + 0.25f, -shinLen * 0.92f), w); yawL = Mathf.Lerp(yawL, -12f, w); }
        }

        /// Up against one of theirs, for a puck on the boards or for the ice in front of the net: low, feet wide, his weight into
        /// the man wherever he is (a shoulder, his chest, or his back end), the far leg driving. They take turns: one shoves while
        /// the other gives, and their feet keep shuffling under them.
        void Battle(ref float lean, ref float drop, ref float roll, ref float coil, ref float fore, ref float shift, ref Vector3 fl, ref Vector3 fr, ref float yawL, ref float yawR, float fy, float dt)
        {
            bool on = !goalie && !official && rival && act == Act.Check && !drove;
            if (on) lockedAt = Clock();
            // (it's the one battle, though the game only calls it now and then)
            bool still = !goalie && !official && rival && Clock() - lockedAt < 0.75f && (act == Act.Check && !drove || act == Act.Glide || act == Act.Skate) && speed < 14f && sinceHit > 0.8f;
            locked = Mathf.MoveTowards(locked, still ? 1f : 0f, dt / (still ? 0.28f : 0.4f));
            if (locked <= 0f) return;
            if (rival)
            {
                var d = transform.InverseTransformDirection(rivalAt - transform.position); d.y = 0f; d.Normalize();
                float k = locked < 0.1f ? 1f : 1f - Mathf.Exp(-dt / 0.15f);
                against = Mathf.Lerp(against, d.x, k); facing = Mathf.Lerp(facing, d.z, k);
                if (rival is ModelSkater o) heave = Mathf.Sin(Clock() * 4.3f + seed + o.seed + 1.5f * Mathf.PerlinNoise(seed + o.seed, Clock() * 0.7f)) * (seed > o.seed ? 1f : -1f);
            }
            float w = Smooth(0f, 1f, locked), feet = w * (1f - Smooth(6f, 12f, speed)), into = 1f + 0.45f * heave;
            // chest to chest there's no room to bend into him: up straighter, hips back
            float chests = rival ? Mathf.Clamp01(-Vector3.Dot(transform.forward, rival.transform.forward) * 1.4f - 0.3f) * Mathf.Clamp01(facing * 1.5f) : 0f;
            closing = Mathf.Lerp(closing, chests, 1f - Mathf.Exp(-dt / 0.15f)); chests = closing;
            lean = Mathf.Lerp(lean, Mathf.Lerp(27f + 11f * facing * into, 14f + 4f * heave, chests), w); // (his back to the man: he sits into him)
            drop = Mathf.Lerp(drop, 0.62f - 0.1f * heave + 0.12f * Mathf.Max(0f, -facing), w);
            roll = Mathf.Lerp(roll, -11f * against * into, w); shift += w * (0.32f + 0.26f * heave) * against; fore += w * (0.4f * (1f - chests) - 0.3f * chests + 0.24f * heave) * facing;
            coil += w * (14f * against + 5f * heave);
            // his feet: wide, the one away from the man farther out and back, pushing; now and then one's picked up and set down
            Vector3 Step(float side)
            {
                float c = Clock() * 1.5f + seed + (side > 0f ? 0.5f : 0f), n = Mathf.Floor(c), u = Smooth(0.62f, 1f, c - n);
                Vector3 At(float m) => new Vector3(Mathf.PerlinNoise(m * 0.73f + seed, side) - 0.5f, 0f, Mathf.PerlinNoise(side, m * 0.61f + seed) - 0.5f) * 0.7f;
                return Vector3.Lerp(At(n), At(n + 1f), u) + Vector3.up * (0.2f * Mathf.Sin(Mathf.PI * u));
            }
            float farL = Mathf.Max(0f, against), farR = Mathf.Max(0f, -against);
            var l = new Vector3(-0.8f - 0.45f * farL, fy, 0.3f - 0.4f * farL - 0.35f * facing) + Step(-1f);
            var r = new Vector3(0.8f + 0.45f * farR, fy, -0.3f - 0.4f * farR - 0.35f * facing) + Step(1f);
            fl = Vector3.Lerp(fl, l, feet); fr = Vector3.Lerp(fr, r, feet);
            yawL = Mathf.Lerp(yawL, -18f, feet); yawR = Mathf.Lerp(yawR, 18f, feet);
        }

        /// Eases from one thing to the next. When what he's doing changes (`key`), the difference between how he stands and how
        /// the new action has him is kept, and dies away smoothly over a few tenths of a second: nothing snaps, and the new
        /// action still runs on its own time underneath (a shot leaves when it should).
        void Blend(int key, float dt)
        {
            if (!blendInit) { blendInit = true; blendKey = key; for (int i = 0; i < raw.Length; i++) { off[i] = offV[i] = 0; shown[i] = raw[i]; } return; }
            if (key != blendKey)
            {
                blendKey = key;
                blendRate = blocked > 0.2f && act != Act.Save ? 7f : wasAct == Act.Slap && kneel && (act == Act.Glide || act == Act.Skate) ? 6f : wasAct == Act.Poke && (act == Act.Glide || act == Act.Skate) ? 8f : act == Act.Poke ? 16f : act == Act.Tip ? 20f : act == Act.Deke || act == Act.DekeR ? 16f : act == Act.Pass || act == Act.Save || act == Act.Shoot || act == Act.Backhand || act == Act.Slap ? 15f : act == Act.Hit || act == Act.Down || act == Act.Check && drove ? 22f : 10f;
                for (int i = 0; i < raw.Length; i++) { off[i] = shown[i] - raw[i]; offV[i] = 0; }
            }
            float e = Mathf.Exp(-blendRate * dt);
            for (int i = 0; i < raw.Length; i++)
            {
                float x = off[i], v = offV[i] + blendRate * x;
                off[i] = (x + v * dt) * e; offV[i] = (offV[i] - blendRate * v * dt) * e;
                shown[i] = raw[i] + off[i];
            }
        }

        /// Where a skate can really be: a foot farther out than the leg is long comes in along the ice, rather than up off it,
        /// and the last of the reach is taken gently so the knee never snaps straight.
        static Vector3 InLeg(Transform hip, Transform knee, Transform ankle, Vector3 at)
        {
            float len = ((knee.position - hip.position).magnitude + (ankle.position - knee.position).magnitude) * 0.985f, h = hip.position.y - at.y;
            float most = Mathf.Sqrt(Mathf.Max(0.04f, len * len - h * h));
            var from = new Vector3(at.x - hip.position.x, 0, at.z - hip.position.z); float d = from.magnitude, soft = most * 0.75f;
            if (d <= soft) return at;
            float to = soft + (most - soft) * (1f - Mathf.Exp(-(d - soft) / (most - soft)));
            from *= to / d;
            return new Vector3(hip.position.x + from.x, at.y, hip.position.z + from.z);
        }

        /// A blade on the ice runs along its own length: turn the skate to the way it's really travelling (heel first is as
        /// good as toe first), so it never slides sideways. In the air it keeps the turn the stride gives it.
        void Edge(Vector3 at, float lift, bool on, float dt, ref Vector3 was, ref Vector3 vel, ref float yawOut)
        {
            if (!feetInit) { was = at; vel = this.vel; }
            if (dt > 1e-5f) vel = Vector3.Lerp(vel, (at - was) / dt, 1f - Mathf.Exp(-dt / 0.03f));
            was = at;
            var v = transform.InverseTransformDirection(vel); v.y = 0;
            float w = on ? Smooth(1.5f, 4f, v.magnitude) * (1f - Smooth(0.05f, 0.3f, lift)) : 0f;
            if (w <= 0f) return;
            float a = Mathf.Atan2(v.x, v.z) * Mathf.Rad2Deg;
            if (a > 90f) a -= 180f; else if (a < -90f) a += 180f;
            w *= 1f - Smooth(55f, 85f, Mathf.Abs(a)); // (turning through sideways, he steps)
            yawOut = Mathf.Lerp(yawOut, Mathf.Clamp(a, -60f, 60f), w);
        }

        /// A shot's key poses (his frame: x to his stick side, y up, z at the net), in game seconds into it: where his top
        /// hand is and where the heel of the blade is. A wrist shot draws the puck back beside his back foot, sweeps it
        /// through and finishes pointing at the net; a slap shot takes the blade up behind him, comes down through the ice
        /// and finishes high. (They're a stick's length apart, give or take: Hands() makes it exact.)
        static readonly (float t, Vector3 hand, Vector3 blade)[] WristKeys =
        {
            (0f, new Vector3(-0.3f, 3.3f, 1.1f), new Vector3(1.0f, 0.03f, 3.4f)),
            (0.3f, new Vector3(-0.1f, 3.4f, 1.5f), new Vector3(2.5f, 0.03f, 0.2f)),
            (0.38f, new Vector3(-0.2f, 3.4f, 1.45f), new Vector3(2.5f, 0.03f, 0.5f)),
            (0.5f, new Vector3(-0.8f, 3.2f, 0.95f), new Vector3(1.4f, 0.03f, 3.3f)),
            (0.6f, new Vector3(-0.95f, 3.1f, 0.85f), new Vector3(0.5f, 0.7f, 4.9f)),
            (0.78f, new Vector3(-0.95f, 3.15f, 0.95f), new Vector3(-0.1f, 1.7f, 5.4f)),
            (1.1f, new Vector3(-0.6f, 3.2f, 1.05f), new Vector3(0.5f, 0.7f, 4.8f)),
        };
        /// A snap shot: hardly drawn back at all, and away.
        static readonly (float t, Vector3 hand, Vector3 blade)[] SnapKeys =
        {
            (0f, new Vector3(-0.3f, 3.3f, 1.1f), new Vector3(1.0f, 0.03f, 3.4f)),
            (0.22f, new Vector3(-0.4f, 3.3f, 1.2f), new Vector3(1.5f, 0.03f, 2.9f)),
            (0.4f, new Vector3(-0.2f, 3.4f, 1.4f), new Vector3(2.1f, 0.03f, 1.7f)),
            (0.5f, new Vector3(-0.7f, 3.2f, 1.0f), new Vector3(1.4f, 0.03f, 3.3f)),
            (0.58f, new Vector3(-0.85f, 3.15f, 0.95f), new Vector3(0.7f, 0.45f, 4.7f)),
            (0.74f, new Vector3(-0.85f, 3.2f, 1.0f), new Vector3(0.2f, 1.1f, 5.2f)),
            (1.05f, new Vector3(-0.5f, 3.25f, 1.05f), new Vector3(0.7f, 0.4f, 4.6f)),
        };
        /// A backhand: the puck pulled across to his other side, back beside his foot, swept through off the back of the blade
        /// and lifted, his top hand pulling away across him.
        static readonly (float t, Vector3 hand, Vector3 blade)[] BackKeys =
        {
            (0f, new Vector3(-0.3f, 3.3f, 1.1f), new Vector3(1.0f, 0.03f, 3.4f)),
            (0.16f, new Vector3(-0.05f, 3.35f, 1.35f), new Vector3(-1.1f, 0.03f, 3.0f)),
            (0.32f, new Vector3(0.45f, 3.35f, 1.35f), new Vector3(-2.2f, 0.03f, 0.9f)),
            (0.4f, new Vector3(0.45f, 3.3f, 1.4f), new Vector3(-2.1f, 0.03f, 1.2f)),
            (0.5f, new Vector3(0.1f, 3.25f, 1.25f), new Vector3(-1.2f, 0.03f, 3.3f)),
            (0.6f, new Vector3(-0.25f, 3.3f, 1.2f), new Vector3(0.0f, 0.8f, 4.7f)),
            (0.78f, new Vector3(-0.55f, 3.5f, 1.25f), new Vector3(1.1f, 2.1f, 5.0f)),
            (1.1f, new Vector3(-0.5f, 3.3f, 1.1f), new Vector3(1.0f, 0.8f, 4.5f)),
        };
        /// A slap shot, in the net's frame whichever way his hips are (x out to his stick side, z at the net): the puck's set out
        /// beside his front foot, the blade goes up behind him, comes down into the ice a foot behind it, and through it.
        static readonly (float t, Vector3 hand, Vector3 blade)[] SlapKeys =
        {
            (0f, new Vector3(-0.3f, 3.3f, 1.1f), new Vector3(1.0f, 0.03f, 3.6f)),
            (0.17f, new Vector3(0.15f, 3.3f, 1.1f), new Vector3(2.8f, 0.05f, 1.0f)),
            (0.36f, new Vector3(0.7f, 3.4f, 0.5f), new Vector3(3.9f, 1.3f, -1.9f)),
            (0.56f, new Vector3(1.35f, 3.95f, -0.2f), new Vector3(2.1f, 6.7f, -3.1f)),
            (0.67f, new Vector3(1.35f, 3.95f, -0.25f), new Vector3(2.0f, 6.6f, -3.3f)),
            (0.78f, new Vector3(1.3f, 3.6f, 0.45f), new Vector3(3.6f, 3.5f, -2.8f)),
            (0.86f, new Vector3(1.05f, 3.3f, 1.05f), new Vector3(3.6f, 0.8f, -0.95f)),
            (0.888f, new Vector3(0.8f, 3.2f, 1.3f), new Vector3(3.1f, 0.03f, 0.15f)),
            (0.914f, new Vector3(0.5f, 3.15f, 1.55f), new Vector3(2.76f, 0.03f, 0.95f)),
            (0.98f, new Vector3(-0.1f, 3.2f, 1.8f), new Vector3(1.3f, 0.8f, 4.4f)),
            (1.08f, new Vector3(-0.6f, 3.75f, 1.75f), new Vector3(-0.3f, 2.9f, 5.9f)),
            (1.22f, new Vector3(-0.7f, 4.15f, 1.55f), new Vector3(-1.3f, 4.7f, 5.5f)),
            (1.36f, new Vector3(-0.65f, 4.05f, 1.5f), new Vector3(-1.1f, 4.2f, 5.4f)),
            (1.7f, new Vector3(-0.4f, 3.3f, 1.1f), new Vector3(0.6f, 0.5f, 4.6f)),
        };
        /// The short one, for a one-timer: the blade on the ice where he wants it, back to his waist or so as the pass comes, through
        /// it, and finishing low, at the net.
        static readonly (float t, Vector3 hand, Vector3 blade)[] OneKeys =
        {
            (0f, new Vector3(-0.3f, 3.3f, 1.1f), new Vector3(1.0f, 0.03f, 3.6f)),
            (0.2f, new Vector3(0.2f, 3.3f, 1.0f), new Vector3(2.9f, 0.06f, 0.7f)),
            (0.36f, new Vector3(0.45f, 3.3f, 0.75f), new Vector3(3.6f, 0.35f, -0.6f)),
            (0.56f, new Vector3(1.0f, 3.5f, 0.15f), new Vector3(3.4f, 3.0f, -3.1f)),
            (0.67f, new Vector3(1.05f, 3.5f, 0.1f), new Vector3(3.3f, 3.3f, -3.2f)),
            (0.78f, new Vector3(1.2f, 3.4f, 0.55f), new Vector3(3.8f, 1.9f, -2.3f)),
            (0.86f, new Vector3(1.0f, 3.2f, 1.1f), new Vector3(3.6f, 0.45f, -0.8f)),
            (0.888f, new Vector3(0.75f, 3.12f, 1.3f), new Vector3(3.1f, 0.03f, 0.2f)),
            (0.914f, new Vector3(0.5f, 3.1f, 1.55f), new Vector3(2.76f, 0.03f, 0.95f)),
            (0.98f, new Vector3(-0.1f, 3.1f, 1.8f), new Vector3(1.3f, 0.5f, 4.5f)),
            (1.08f, new Vector3(-0.55f, 3.25f, 1.8f), new Vector3(-0.1f, 1.5f, 5.9f)),
            (1.22f, new Vector3(-0.6f, 3.4f, 1.7f), new Vector3(-0.7f, 2.3f, 5.8f)),
            (1.36f, new Vector3(-0.55f, 3.35f, 1.6f), new Vector3(-0.5f, 1.9f, 5.6f)),
            (1.7f, new Vector3(-0.4f, 3.3f, 1.1f), new Vector3(0.6f, 0.5f, 4.6f)),
        };
        /// How far his hips are open from the net (degrees round to his stick side) through a slap shot.
        float SlapOpen(float t) => Mathf.Lerp(facedAt, feed, Smooth(0f, 0.4f, t)) + 8f * Smooth(0.36f, 0.6f, t) - (feed + 2f) * Smooth(0.65f, 0.95f, t) - 16f * Smooth(0.94f, 1.2f, t) + 10f * Smooth(1.32f, 1.6f, t);
        /// From the net's frame to his own.
        Vector3 Net(Vector3 v, float k = 1f) => Quaternion.Euler(0f, -opened * k, 0f) * v; // (k: how far into the shot he is; before it, they're the same)
        /// How far the shaft bends (feet, at the bottom hand): loaded as the blade digs into the ice, and gone just after the puck is; a little of it on a wrist shot.
        float Flexed()
        {
            if (goalie || official) return 0f;
            if (act == Act.Slap) return (0.3f + 0.12f * wound) * Smooth(Strike - 0.05f, Strike, actT) * (1f - Smooth(Strike + 0.01f, Strike + 0.07f, actT)) - 0.05f * Smooth(Strike + 0.06f, Strike + 0.09f, actT) * (1f - Smooth(Strike + 0.09f, Strike + 0.15f, actT));
            if (act == Act.Shoot) return (snapShot ? 0.16f : 0.2f) * Smooth(0.38f, 0.47f, actT) * (1f - Smooth(0.48f, 0.56f, actT));
            return 0f;
        }
        static float Bow(float u) => u <= 0f || u >= 1f ? 0f : 6.75f * u * u * (1f - u); // (most two thirds of the way down it, about where the bottom hand is)

        /// Bends the shaft toward the net (its butt and its heel stay where they are); straight again, it goes back to the mesh they all share.
        void Bend(Vector3 along)
        {
            flex = Flexed();
            if (!shaftLook) { var look = stick.Find("ShaftLook"); if (!look) return; shaftLook = look.GetComponent<MeshFilter>(); straight = shaftLook.sharedMesh; }
            if (Mathf.Abs(flex) < 0.004f) { if (shaftLook.sharedMesh != straight) shaftLook.sharedMesh = straight; flex = 0f; return; }
            if (!bowed) { bowed = Instantiate(straight); shaftV = straight.vertices; bowV = new Vector3[shaftV.Length]; }
            var way = stick.InverseTransformDirection(Bends(along));
            for (int i = 0; i < shaftV.Length; i++) bowV[i] = shaftV[i] + way * (flex * Bow(shaftV[i].z / stickLen));
            bowed.vertices = bowV; shaftLook.sharedMesh = bowed;
        }
        Vector3 Bends(Vector3 along) { var net = act == Act.Slap ? Quaternion.Euler(0f, netYaw, 0f) * Vector3.forward : transform.forward; return Vector3.ProjectOnPlane(net, along).normalized; }

        /// Through every key without stopping at any (a blade goes through the puck, it doesn't stop on it).
        static void ShotKeys((float t, Vector3 hand, Vector3 blade)[] keys, float t, out Vector3 hand, out Vector3 blade)
        {
            int i = 0, n = keys.Length;
            while (i < n - 2 && t > keys[i + 1].t) i++;
            float span = keys[i + 1].t - keys[i].t, u = Mathf.Clamp01((t - keys[i].t) / span), u2 = u * u, u3 = u2 * u;
            Vector3 Curve(System.Func<int, Vector3> at)
            {
                Vector3 Slope(int k) => k <= 0 || k >= n - 1 ? Vector3.zero : (at(k + 1) - at(k - 1)) / (keys[k + 1].t - keys[k - 1].t);
                return (2 * u3 - 3 * u2 + 1) * at(i) + (u3 - 2 * u2 + u) * span * Slope(i) + (3 * u2 - 2 * u3) * at(i + 1) + (u3 - u2) * span * Slope(i + 1);
            }
            hand = Curve(k => keys[k].hand);
            blade = Curve(k => keys[k].blade);
            blade.y = Mathf.Max(blade.y, 0.03f);
        }

        /// A shot, through the body: a wrist or snap shot loads on the back leg with the shoulders turned away, then
        /// sweeps through onto the front leg; a slap shot winds right up and comes down hard through it; a tip and a
        /// stick check crouch over the blade.
        void ShotBody(ref float lean, ref float drop, ref float yawOut, ref float shift, ref float fore, ref Vector3 fl, ref Vector3 fr, ref float yawL, ref float yawR, float fy)
        {
            if (goalie || official) return;
            float t = actT;
            float w = Sending(out float s, out float ang);
            if (w > 0f)
            {
                // a pass: the shoulders go back with the puck, and come round after it
                float hand = ang < 35f ? 1f : -1f, load = Smooth(-0.3f, -0.13f, s), go = Smooth(-0.13f, 0.1f, s);
                yawOut += w * (hand * (20f * load - 38f * go) + Mathf.Clamp(ang, -90f, 90f) * 0.3f * go);
                lean += w * (4f * load + 7f * go); drop += w * 0.16f * load; shift += w * hand * (0.2f * load - 0.4f * go);
            }
            if (taking > 0f)
            {
                // taking one: he turns to it, a little lower
                float e = Smooth(0f, 1f, taking);
                yawOut += e * Mathf.Clamp(Mathf.Atan2(takeAt.x, takeAt.z) * Mathf.Rad2Deg - 12f, -80f, 80f) * 0.4f; lean += 5f * e; drop += 0.14f * e;
            }
            if (act == Act.Shoot)
            {
                // weight on the back foot, then through onto the front one; on a hard one the back foot comes up off the ice behind
                // him. His chest finishes square to the net, and he stands up out of it
                float big = snapShot ? 0.55f : 1f, load = Smooth(0f, 0.36f, t), rel = Smooth(0.38f, 0.56f, t), done = Smooth(0.8f, 1.15f, t);
                yawOut = 36f * load * big - (36f * big + 14f) * rel + 10f * done;
                lean += 6f * load + 12f * rel - 8f * done; drop += (0.42f * load - 0.12f * rel) * (1f - 0.6f * done); shift = (0.42f * load - 0.8f * rel) * (0.6f + 0.4f * big) * (1f - done);
                float kick = Smooth(0.46f, 0.68f, t) * (1f - Smooth(0.85f, 1.12f, t)) * (snapShot ? 0.45f : 1f);
                fl = new Vector3(-0.6f, fy, 0.35f + 0.45f * rel); fr = new Vector3(0.75f - 0.15f * kick, fy + 0.55f * kick, -0.4f - 1.1f * kick);
                return;
            }
            else if (act == Act.Backhand)
            {
                // the other way about: his stick-side shoulder leads, the weight's back on his other foot, and he unwinds through
                // it, up onto the front one
                float load = Smooth(0f, 0.34f, t), rel = Smooth(0.38f, 0.6f, t), done = Smooth(0.8f, 1.15f, t);
                yawOut = -40f * load + 58f * rel - 12f * done;
                lean += 9f * load + 3f * rel - 6f * done; drop += (0.45f * load - 0.25f * rel) * (1f - 0.6f * done); shift = (-0.4f * load + 0.72f * rel) * (1f - done);
                float kick = Smooth(0.48f, 0.7f, t) * (1f - Smooth(0.85f, 1.12f, t));
                fr = new Vector3(0.6f, fy, 0.35f + 0.4f * rel); fl = new Vector3(-0.75f + 0.15f * kick, fy + 0.35f * kick, -0.4f - 0.8f * kick);
                return;
            }
            else if (act == Act.Slap)
            {
                // Side on to the net, his front shoulder at it and the puck out in front of him, the weight on his back leg and his
                // chest wound right round. He steps at the net, and it unwinds from the middle out: shoulders, hips, arms, and the
                // stick last. Up onto the front leg, the back skate dragged up off the ice behind him (or his back knee on it), and his
                // chest comes round past the net. (All in the net's frame: his hips turn inside it.)
                float setUp = Smooth(0f, 0.34f, t), back = Smooth(0.14f, 0.58f, t), down = Smooth(0.62f, 0.89f, t), fol = Smooth(0.9f, 1.14f, t), done = Smooth(1.32f, 1.62f, t), step = Smooth(0.56f, 0.82f, t);
                float coilBy = 26f + 22f * wound, low = oneT ? 0.14f : 0f, kn = kneel ? Smooth(0.72f, 0.96f, t) * (1f - Smooth(1.36f, 1.75f, t)) : 0f;
                lean = Mathf.Lerp(lean, 19f, setUp * (1f - done)); drop = Mathf.Lerp(drop, 0.38f, setUp * (1f - done)); // (however fast he's going)
                yawOut = coilBy * back - (coilBy + 4f) * down - 30f * fol + 28f * done;
                lean += (5f * back + 13f * down - 13f * fol) * (1f - 0.6f * done) + 4f * low; drop += ((0.3f + low) * setUp + 0.22f * down) * (1f - 0.6f * fol) * (1f - 0.7f * done);
                var over = Net(new Vector3(0.12f * down, 0f, -0.42f * back + 1.2f * Smooth(0.58f, 0.92f, t) - 0.65f * done)); shift = over.x; fore += over.z;
                float kick = Smooth(0.93f, 1.12f, t) * (1f - Smooth(1.22f, 1.5f, t)) * (0.6f + 0.4f * wound), lift = 0.2f * Mathf.Sin(Mathf.PI * Mathf.Clamp01((t - 0.55f) / 0.25f));
                var front = Vector3.Lerp(new Vector3(-0.5f, 0f, 0.3f), new Vector3(-0.15f, 0f, 0.8f), setUp); front.z += 0.65f * step - 0.75f * done; front.x -= 0.25f * done; front.y = lift;
                var rear = Vector3.Lerp(new Vector3(0.5f, 0f, -0.2f), new Vector3(0.1f, 0f, -1.05f), setUp); rear += new Vector3(0.12f, 0.55f, -0.45f) * kick + new Vector3(0.35f, 0f, 0.75f) * done;
                fl = Net(front, setUp) + Vector3.up * fy; fr = Net(rear, setUp) + Vector3.up * fy;
                yawL = Mathf.Lerp(-8f, Mathf.Lerp(70f, 32f, step) - opened, setUp * (1f - done)); yawR = Mathf.Lerp(8f, Mathf.Lerp(88f, 50f, fol) - opened, setUp * (1f - done)); yawL = Mathf.Clamp(yawL, -55f, 55f); yawR = Mathf.Clamp(yawR, -55f, 55f);
                if (kn > 0f) { drop = Mathf.Lerp(drop, Mathf.Max(0f, hipY - thighLen - 0.3f), kn); fr = Vector3.Lerp(fr, new Vector3(0.55f, fy + 0.25f, -shinLen * 0.92f), kn); yawR = Mathf.Lerp(yawR, 14f, kn); }
                return;
            }
            else if (act == Act.Tip)
            {
                // set in front of the net: low, feet wide, leaning on the man behind him. A jab of the shoulder as it gets there, then
                // up and round to see where it went
                float set = Smooth(0f, 0.3f, t), hit = Smooth(-0.1f, 0.02f, tipped) * (1f - Smooth(0.08f, 0.35f, tipped)), done = Smooth(0.2f, 0.55f, tipped);
                float round = Mathf.Clamp(tipSpot.x * 7f, -28f, 24f), high = Smooth(1f, 2.4f, tipSpot.y);
                yawOut = round * set * (1f - done) + 13f * hit; lean += (19f - 9f * high) * set * (1f - 0.5f * done) + 5f * hit; drop += (0.55f - 0.25f * high) * set * (1f - 0.7f * done) + 0.12f * hit;
                shift = 0.22f * hit - 0.12f * set * (1f - done);
                fl = new Vector3(-0.95f, fy, 0.3f); fr = new Vector3(1f, fy, -0.3f);
                return;
            }
            else if (act == Act.Faceoff)
            {
                // the one who wins it hauls it back, shoulders and all; the other goes in after it with his shoulder
                float go = Smooth(-0.06f, 0.14f, drawn), done = Smooth(0.25f, 0.6f, drawn);
                yawOut = (Won ? 30f : -18f) * go * (1f - done); lean += (Won ? -13f : 5f) * go; shift = (Won ? 0.4f : -0.35f) * go; drop -= 0.2f * done;
                if (!Won) fr += new Vector3(-0.1f, 0f, 0.6f) * go;
            }
            else if (act == Act.Poke)
            {
                // a lunge behind the stick: the shoulder through, the front skate out under it, the back leg stretched
                float j = Jab();
                yawOut = 6f + 20f * j; lean += 7f + 12f * j; drop += 0.18f + 0.24f * j; shift = -0.12f * j;
                fl = new Vector3(-0.55f, fy, 0.4f + 0.75f * j); fr = new Vector3(0.75f + 0.1f * j, fy, -0.45f - 0.6f * j);
                return;
            }
            else return;
            // planted: feet apart, the back one turned out
            fl = new Vector3(-0.7f, fy, 0.35f); fr = new Vector3(0.75f, fy, -0.35f);
        }

        /// A pass he's making: the seconds since it left his stick (before it does, less than nothing), and which way it goes from
        /// him (degrees round to his right). The weight is how far he's into it.
        float Sending(out float s, out float ang)
        {
            s = 9f; ang = 0f;
            if (goalie || official) return 0f;
            if (carrying && soon.passing && act != Act.Shoot && act != Act.Backhand && act != Act.Slap && act != Act.Tip) { s = -soon.passIn; sendDir = soon.passDir; sentAt = Clock(); }
            else if (act == Act.Pass) { s = actT; if (Clock() - actT - sentAt > 0.2f) sendDir = Vector3.zero; } // (one nobody saw coming: straight ahead)
            else return 0f;
            var d = sendDir == Vector3.zero ? Vector3.forward : transform.InverseTransformDirection(sendDir);
            ang = Mathf.Clamp(Mathf.Atan2(d.x, d.z) * Mathf.Rad2Deg, -115f, 115f);
            return Smooth(-0.32f, -0.2f, s);
        }

        /// Where a skate is in the stride (side -1 left, +1 right), and how far it's turned out (degrees).
        Vector3 Stride(float side, float ph, float k, float runW, float cadence, bool back, out float yawOut)
        {
            float fy = footY;
            float psi = Mathf.Repeat(ph, Mathf.PI * 2f);
            if (back)
            {
                // a C-cut: heel out, the blade carves out to the side and round in front, and comes back in under him, never
                // leaving the ice; the other foot glides under his weight and then takes its turn
                float wide = 0.45f + 1.25f * k, push = 0.5f - 0.5f * Mathf.Cos(psi);
                yawOut = 0f;
                return new Vector3(side * (0.55f + wide * push), fy, 0.15f - (0.3f + 0.45f * k) * Mathf.Cos(psi - 0.7f));
            }
            // the run: the skate planted, turned out, and staying where it is on the ice as he drives off it
            float dig = Mathf.Min(speed * 0.5f / cadence, 2.4f);
            float reach = 0.6f + 1.25f * k;
            var under = Vector3.Lerp(new Vector3(side * 0.36f, fy, 0.35f), new Vector3(side * 0.4f, fy, 0.35f + dig * 0.35f), runW);
            var pushed = Vector3.Lerp(new Vector3(side * (0.45f + reach), fy, -0.8f * reach), new Vector3(side * 0.75f, fy, 0.35f - dig * 0.65f), runW);
            if (psi < Mathf.PI)
            {
                // the push: the blade on the ice, turned out, driving out to the side and back
                float t = psi / Mathf.PI; t = Mathf.Lerp(t * t * (3 - 2 * t), t, runW);
                yawOut = side * (30f + 18f * runW);
                return Vector3.Lerp(under, pushed, t);
            }
            // the recovery: low over the ice, and back under the hips (a run picks the knee up)
            float r = (psi - Mathf.PI) / Mathf.PI; float e = r * r * (3 - 2 * r);
            yawOut = side * Mathf.Lerp(30f, Mathf.Lerp(4f, 40f, runW), e);
            return Vector3.Lerp(pushed, under, e) + Vector3.up * Mathf.Sin(r * Mathf.PI) * (0.12f + 0.13f * k + 0.35f * runW);
        }

        /// His eyes on the puck, at the speed a head turns. Behind him he can't follow it: he looks back over the shoulder it
        /// went by, and less and less the further round it is, so there's never a jump from one shoulder to the other.
        /// Going down, and getting up again (his frame, feet for a six-footer): when; how far he's tipped over; how high his hips are;
        /// his back bent, a roll; how far ahead his hips are; each skate (off the ice) and how far its toe's turned down; the hand on
        /// his stick, the other one, and the blade. On his front: a skate's caught, out go his hands, down on his chest and he slides,
        /// up on his hands and knees, a foot under him. On his back: his skates go out from under him, he lands on his seat and
        /// back, sits up, and round onto a knee.
        static readonly float[][] FrontKeys =
        {
            new[] { 0f, 8f, 2.75f, 28f, 0f, 0.2f, -0.5f, 0.1f, -0.7f, 25f, 0.5f, 0f, 0.3f, 0f, -0.9f, 2.9f, 1.9f, 1.1f, 2.7f, 2.0f, -0.6f, 0.03f, 5.6f },
            new[] { 0.2f, 40f, 2.15f, 20f, -5f, 0.6f, -0.5f, 0.6f, -1.6f, 55f, 0.5f, 0.1f, -0.9f, 35f, -1.0f, 1.6f, 2.8f, 1.0f, 1.3f, 3.0f, -0.4f, 0.1f, 6.8f },
            new[] { 0.42f, 80f, 0.8f, -4f, -6f, 0.9f, -0.5f, 0.8f, -1.8f, 80f, 0.6f, 0.4f, -1.9f, 75f, -1.2f, 0.32f, 3.6f, 1.2f, 0.28f, 3.4f, -0.5f, 0.03f, 7.7f },
            new[] { 0.62f, 85f, 0.72f, -14f, 0f, 0.9f, -0.55f, 0.3f, -2.0f, 85f, 0.65f, 0.6f, -1.9f, 85f, -1.3f, 0.3f, 3.6f, 1.3f, 0.28f, 3.2f, -0.5f, 0.03f, 7.7f },
            new[] { 1.0f, 82f, 0.75f, -18f, 3f, 0.9f, -0.55f, 0.35f, -1.9f, 85f, 0.65f, 0.25f, -1.9f, 85f, -1.1f, 0.3f, 3.2f, 1.2f, 0.28f, 2.7f, -0.4f, 0.03f, 7.3f },
            new[] { 1.36f, 48f, 1.8f, 22f, 4f, 0.9f, -0.5f, 0.2f, -0.45f, 60f, 0.5f, 0.2f, -0.45f, 60f, -0.9f, 0.4f, 2.8f, 1.0f, 0.3f, 2.6f, -0.3f, 0.03f, 6.9f },
            new[] { 1.7f, 8f, 1.95f, 34f, 0f, 0.8f, -0.55f, 0f, 1.7f, 0f, 0.5f, 0.2f, -0.55f, 60f, -0.7f, 2.1f, 2.4f, 0.8f, 2.0f, 2.2f, 0.2f, 0.03f, 6.0f },
            new[] { 2.1f, 0f, 2.6f, 32f, 0f, 0.45f, -0.5f, 0f, 0.8f, 0f, 0.5f, 0f, -0.35f, 8f, -0.5f, 2.9f, 1.7f, 0.8f, 2.3f, 2.0f, 0.6f, 0.03f, 4.9f },
        };
        static readonly float[][] BackKeys2 =
        {
            new[] { 0f, -8f, 2.75f, 8f, 0f, -0.2f, -0.5f, 0f, 0.6f, -8f, 0.5f, 0.1f, 0.9f, -15f, -1.5f, 3.2f, 1.2f, 1.6f, 3.2f, 0.9f, -2.6f, 1.2f, 4.8f },
            new[] { 0.2f, -28f, 1.9f, 14f, 4f, -0.9f, -0.55f, 0.35f, 1.0f, -25f, 0.55f, 0.8f, 1.2f, -35f, -1.8f, 2.6f, 0.2f, 1.8f, 2.1f, -0.4f, -3.2f, 2.2f, 3.8f },
            new[] { 0.42f, -58f, 0.8f, 16f, 5f, -1.3f, -0.6f, 0.6f, 1.1f, -40f, 0.6f, 1.1f, 1.1f, -45f, -1.9f, 0.5f, -1.9f, 1.8f, 0.35f, -2.2f, -3.6f, 0.2f, 1.9f },
            new[] { 0.66f, -60f, 0.75f, 24f, 0f, -1.3f, -0.6f, 0.1f, 1.0f, -10f, 0.65f, 0.4f, 1.1f, -20f, -1.9f, 0.32f, -2.0f, 1.8f, 0.3f, -2.3f, -3.4f, 0.03f, 1.9f },
            new[] { 1.02f, -22f, 0.8f, 26f, 4f, -1.3f, -0.6f, 0f, 0.7f, 0f, 0.65f, 0f, 0.4f, 0f, -1.3f, 1.2f, 0.1f, 1.4f, 0.3f, -1.9f, -1.8f, 0.03f, 4.0f },
            new[] { 1.38f, 14f, 1.6f, 34f, 10f, -1.1f, -0.6f, 0f, 0.0f, 0f, 0.6f, 0.2f, -1.9f, 50f, -1.0f, 1.6f, 0.6f, 1.3f, 0.5f, 0.6f, -0.6f, 0.03f, 4.4f },
            new[] { 1.7f, 8f, 1.95f, 32f, 0f, -0.9f, -0.55f, 0f, 0.0f, 0f, 0.5f, 0.2f, -2.25f, 60f, -0.7f, 2.1f, 0.7f, 0.8f, 2.0f, 0.5f, 0.2f, 0.03f, 4.3f },
            new[] { 2.1f, 0f, 2.6f, 32f, 0f, -0.35f, -0.5f, 0f, 0.0f, 0f, 0.5f, 0f, -1.1f, 8f, -0.5f, 2.9f, 0.9f, 0.8f, 2.3f, 1.2f, 0.6f, 0.03f, 4.1f },
        };
        readonly float[] fallen = new float[23];
        bool Fall(bool lowOn, ref float drop, ref float lean, ref float roll, ref float fore, ref float shift, ref float twist, ref Vector3 fl, ref Vector3 fr, ref float yawL, ref float yawR, ref Vector3 top, ref Vector3 low, ref Vector3 end, float fy)
        {
            if (goalie || official) return lowOn;
            var keys = onBack ? BackKeys2 : FrontKeys; int n = keys.Length, i = 0; float t = Mathf.Min(fell, keys[n - 1][0]);
            while (i < n - 2 && t > keys[i + 1][0]) i++;
            float span = keys[i + 1][0] - keys[i][0], u = Mathf.Clamp01((t - keys[i][0]) / span), u2 = u * u, u3 = u2 * u;
            for (int c = 1; c < fallen.Length; c++)
            {
                float Slope(int k) => k <= 0 || k >= n - 1 || (keys[k + 1][c] - keys[k][c]) * (keys[k][c] - keys[k - 1][c]) <= 0f ? 0f : (keys[k + 1][c] - keys[k - 1][c]) / (keys[k + 1][0] - keys[k - 1][0]);
                fallen[c] = (2 * u3 - 3 * u2 + 1) * keys[i][c] + (u3 - 2 * u2 + u) * span * Slope(i) + (3 * u2 - 2 * u3) * keys[i + 1][c] + (u3 - u2) * span * Slope(i + 1);
            }
            var f = fallen; float w = 1f - Smooth(2.1f, 2.6f, fell), down = Smooth(0.2f, 0.45f, fell) * (1f - Smooth(1.0f, 1.4f, fell));
            Vector3 V(int k) => new Vector3(f[k], f[k + 1], f[k + 2]) * size;
            // (the boards: he doesn't go through them, he's up against them)
            float way = onBack ? -1f : 1f, back = Mathf.Max(0f, 0.3f - Inside(transform.position + transform.forward * (way * 3.9f * size))) * -way * Smooth(0.1f, 0.4f, fell) * (1f - Smooth(1.2f, 1.9f, fell)); var off_ = new Vector3(0f, 0f, back);
            float kick = 0.12f * Mathf.Sin(fell * 9f + seed) * down; // (his legs, still going)
            pitch = f[1] * w; drop = Mathf.Lerp(drop, hipY - f[2] * size, w); lean = Mathf.Lerp(lean, f[3], w); roll = Mathf.Lerp(roll, f[4], w); fore = Mathf.Lerp(fore, f[5] * size + back, w); shift *= 1f - w; twist *= 1f - w;
            fl = Vector3.Lerp(fl, V(6) + off_ + Vector3.up * (fy + Mathf.Max(0f, kick)), w); fr = Vector3.Lerp(fr, V(10) + off_ + Vector3.up * (fy + Mathf.Max(0f, -kick)), w); toeL = f[9] * w; toeR = f[13] * w; yawL = Mathf.Lerp(yawL, -6f, w); yawR = Mathf.Lerp(yawR, 6f, w);
            top = Vector3.Lerp(top, V(14) + off_, w); low = Vector3.Lerp(low, V(17) + off_, w); end = Vector3.Lerp(end, V(20) + off_, w);
            return fell > 2f && lowOn;
        }

        /// A goal: who he goes to (the scorer, if he's near; the scorer, whoever's first to him), and how nearly he's got there.
        void Mates(float dt)
        {
            ModelSkater best = null; float least = 99f;
            foreach (var v in near)
                if (v is ModelSkater o && o && o != this && o.Cheering && o.home == home && o.gameObject.activeSelf)
                {
                    float d = Vector3.Distance(o.transform.position, transform.position) - (o.scored ? 2.5f : 0f) - (o == mate ? 1f : 0f);
                    if (d < least) { least = d; best = o; }
                }
            mate = best;
            var to = mate ? mate.transform.position - transform.position : Vector3.zero;
            bool close = mate && to.magnitude < (hug > 0f ? 4.6f : 3.9f) && actT > 0.5f && Vector3.Angle(transform.forward, to) < (hug > 0f ? 75f : 55f);
            hug = Mathf.MoveTowards(hug, close ? 1f : 0f, dt / 0.45f);
        }

        /// The body in a celebration: a pump of the fist with a knee up, or arms up and his weight back; then bouncing in the hug.
        void CheerBody(ref float lean, ref float drop, ref float roll, ref float coil, ref Vector3 fl, ref Vector3 fr, float fy)
        {
            float t = actT, h = Smooth(0f, 1f, hug);
            lean = Mathf.Lerp(lean, 2f, 0.75f);
            if (goalie) { drop *= 0.55f; lean = 6f; }
            else if (cheer == 1 && scored)
            {
                // two big pumps, up off one skate for the first
                float p = Pump(t), first = Smooth(0.12f, 0.34f, t) * (1f - Smooth(0.55f, 0.85f, t));
                lean += 16f * p; drop += 0.35f * p; coil += 20f * p; roll -= 5f * p;
                fr = Vector3.Lerp(fr, new Vector3(0.45f, fy + 1.15f, 0.75f), first * (1f - h));
            }
            else { lean -= 6f * (1f - h); roll += 3f * Mathf.Sin(t * 5.3f + seed) * (1f - h); }
            // all together: leaning in on each other, bouncing
            lean = Mathf.Lerp(lean, 13f, h); drop += (0.16f + 0.13f * Mathf.Sin(Clock() * 8.5f + seed)) * h;
        }
        static float Pump(float t) => Mathf.Max(Smooth(0.2f, 0.42f, t) * (1f - Smooth(0.55f, 0.8f, t)), Smooth(0.95f, 1.12f, t) * (1f - Smooth(1.25f, 1.5f, t)));

        /// His hands and stick in a celebration (his frame).
        void CheerHands(float dt, float chestY, float chestZ, ref Vector3 top, ref Vector3 low, ref Vector3 end)
        {
            float t = actT, beat = Mathf.Sin(t * 7.5f + seed);
            var up = new Vector3(-1.05f, chestY + 2.15f + 0.14f * beat, chestZ + 0.55f); var upEnd = up + new Vector3(-1.5f - 0.35f * beat, 4.1f, 0.5f);
            var free = new Vector3(1.15f, chestY + 2.05f - 0.16f * beat, chestZ + 0.6f);
            if (cheer == 1 || !scored && cheer == 0)
            {
                // the stick held out low, the other fist pulled in; then up they go
                float p = scored ? Pump(t) : Mathf.Max(0f, Mathf.Sin(t * 9f)) * (1f - Smooth(1.2f, 1.6f, t)), later = scored ? Smooth(1.5f, 1.9f, t) : Smooth(1.6f, 2.1f, t) * 0.4f;
                var fist = Vector3.Lerp(new Vector3(1.0f, chestY + 0.75f, chestZ + 1.35f), new Vector3(0.85f, chestY - 1.0f, chestZ + 0.65f), p);
                var wide = new Vector3(-1.45f, chestY - 0.5f, chestZ + 0.8f);
                top = Vector3.Lerp(wide, up, later); end = Vector3.Lerp(wide + new Vector3(-2.6f, 1.2f, 3.2f), upEnd, later); low = Vector3.Lerp(fist, free, later);
            }
            else if (cheer == 2)
            {
                // the stick straight up in one hand, the other arm out to them
                top = up; end = upEnd; float call = 0.5f + 0.5f * Mathf.Sin(t * 4.2f);
                low = new Vector3(1.75f - 0.3f * call, chestY + 0.15f + 0.45f * call, chestZ + 1.35f);
            }
            else { top = up; end = upEnd; low = free; }
            if (goalie)
            {
                // (his stick's in his right hand, his catching glove's the left)
                top = new Vector3(1.4f, chestY + 2.3f + 0.12f * beat, chestZ + 0.65f); end = top + new Vector3(0.9f, 2.6f, 1.2f); low = new Vector3(-1.4f, chestY + 2.4f - 0.12f * beat, chestZ + 0.6f);
            }
            if (hug <= 0f || !mate) return;
            // arms round him: the free one round his back (or patting his helmet), the stick up behind his shoulder
            float h = Smooth(0.1f, 1f, hug);
            var him = transform.InverseTransformPoint(Vector3.Lerp(mate.spine3.position, mate.head.position, 0.25f)); var flat = new Vector3(him.x, 0f, him.z); float m = Mathf.Max(0.5f, flat.magnitude);
            // (no further round than his arms go in front of him)
            var f = Quaternion.Euler(0f, Mathf.Clamp(Mathf.Atan2(flat.x, flat.z) * Mathf.Rad2Deg, -18f, 40f), 0f) * Vector3.forward; var r = new Vector3(f.z, 0f, -f.x); m = Mathf.Clamp(m, 1.3f, 2.4f);
            bool pat = !scored && !goalie && cheer == 1;
            var round = f * (m + 0.45f) + r * 0.72f + Vector3.up * (him.y - 0.1f);
            if (pat) { var hd = transform.InverseTransformPoint(mate.head.position); round = hd + r * 0.25f - f * 0.15f + Vector3.up * (0.75f + 0.22f * Mathf.Max(0f, Mathf.Sin(Clock() * 13f))); }
            var over = f * (m + 0.1f) - r * 0.85f + Vector3.up * (him.y + 0.35f);
            float ease = hug < 0.12f ? 1f : 1f - Mathf.Exp(-dt / 0.08f); hugAt = Vector3.Lerp(hugAt, round, ease); hugOver = Vector3.Lerp(hugOver, over, ease); over = hugOver;
            if (goalie) { low = Vector3.Lerp(low, f * (m + 0.2f) - r * 0.95f + Vector3.up * him.y, h); top = Vector3.Lerp(top, f * (m - 0.1f) + r * 1.1f + Vector3.up * him.y, h); end = Vector3.Lerp(end, top + new Vector3(0.6f, 2.8f, 0.4f), h); return; }
            low = Vector3.Lerp(low, hugAt, h); top = Vector3.Lerp(top, over, h); end = Vector3.Lerp(end, over - r * 0.9f + new Vector3(0f, 4.2f, 0f) + f * 0.6f, h);
        }

        // --- the Stanley Cup ---------------------------------------------------------------------------

        /// How he stands: jumping about with the rest of them; the handshakes; with the Cup; beaten, bent over his stick; and for the picture.
        void RiteBody(ref float lean, ref float drop, ref float roll, ref float coil, ref Vector3 fl, ref Vector3 fr, ref float yawL, ref float yawR, float fy)
        {
            float t = Clock(), slow = 1f - Smooth(3f, 9f, speed);
            if (act == Act.Party)
            {
                CheerBody(ref lean, ref drop, ref roll, ref coil, ref fl, ref fr, fy);
                // up and down on the spot, everybody to his own beat
                float beat = Mathf.Sin(t * (7.6f + 0.9f * Mathf.Sin(seed)) + seed * 5f); drop += (0.09f - 0.13f * beat) * slow; coil += 7f * Mathf.Sin(t * 2.3f + seed) * slow; return;
            }
            if (act == Act.Shake)
            {
                // hardly skating, a little bow to each, the right shoulder round to him
                lean = Mathf.Lerp(lean, 9f, 0.7f) + 2.5f * shakeW; coil += 13f * shakeW; roll += 1.5f * shakeW; return;
            }
            if (act == Act.Lift)
            {
                float up = Up(); lean = Mathf.Lerp(24f, -5f, up) + Mathf.Lerp(0f, 7f, 1f - slow); drop = Mathf.Lerp(0.55f, goalie ? 0.1f : -0.02f, up) + 0.14f * Hoist() + drop * 0.35f; roll += 1.6f * Mathf.Sin(t * 1.9f + seed);
                if (slow > 0.5f) { fl = new Vector3(-0.78f, fy, 0.22f); fr = new Vector3(0.78f, fy, -0.22f); yawL = -14f; yawR = 14f; }
                return;
            }
            if (act == Act.Slump)
            {
                if (speed > 3f) { lean += 8f; return; }
                float breath_ = Mathf.Sin(t * 1.7f + seed); bool bent = Mathf.PerlinNoise(seed + 31f, 0.5f) > 0.42f;
                lean = goalie ? 20f : (bent ? 43f : 13f) + 1.5f * breath_; drop += goalie ? 0f : (bent ? 0.5f : 0.02f) + 0.02f * breath_; fl = new Vector3(-0.85f, fy, 0.15f); fr = new Vector3(0.85f, fy, -0.1f); yawL = -12f; yawR = 12f; return;
            }
            lean = 1.5f; roll = 0.8f * Mathf.Sin(t * 0.9f + seed); coil = 0f;
            if (act == Act.Kneel && !goalie)
            {
                // down on his right knee
                drop = hipY - thighLen - 0.32f; lean = 3f; fl = new Vector3(-0.5f, fy, 1.15f); fr = new Vector3(0.5f, fy + 0.25f, -shinLen * 0.92f); yawL = -4f; yawR = 12f;
            }
            else { drop = goalie ? 0.12f : 0.03f; fl = new Vector3(-0.55f, fy, 0.1f); fr = new Vector3(0.55f, fy, -0.05f); yawL = -12f; yawR = 12f; }
        }
        /// Getting the Cup up: off its table (he takes hold of it first), or from another man's hands, over his head already.
        float Up() => liftsOff ? Smooth(0.85f, 1.75f, actT) : Smooth(-0.2f, 0.35f, actT);
        /// And up and down with it, once it's there: a few big ones, then hardly at all as he skates.
        float Hoist() { float t = actT - (liftsOff ? 2.1f : 0.8f); return t < 0f ? 0f : (0.5f - 0.5f * Mathf.Cos(t * 4.6f)) * (t < 4.1f ? 1f : 0.25f); }

        /// Where his hands go then (his frame): his left and his right.
        void RiteHands(float dt, float chestY, float chestZ, ref Vector3 top, ref Vector3 low, ref Vector3 end)
        {
            Vector3 left = new Vector3(-1.1f, chestY - 1.75f, chestZ + 0.35f), right = new Vector3(1.1f, chestY - 1.75f, chestZ + 0.35f); float t = Clock();
            if (act == Act.Party) { if (goalie) scored = false; CheerHands(dt, chestY, chestZ, ref top, ref low, ref end); return; }
            if (act == Act.Slump && !goalie)
            {
                // the stick across his knees, his weight on it; or just hanging there
                bool bent = Mathf.PerlinNoise(seed + 31f, 0.5f) > 0.42f && speed <= 3f;
                top = bent ? new Vector3(-0.95f, chestY - 1.35f, chestZ + 0.35f) : new Vector3(-0.75f, chestY - 1.2f, chestZ + 0.8f); low = new Vector3(0.95f, chestY - 1.35f, chestZ + 0.35f); end = bent ? new Vector3(4.1f, chestY - 1.5f, chestZ + 0.45f) : new Vector3(1.2f, 0.03f, 3.4f) * size; return;
            }
            if (act == Act.Shake)
            {
                // his right hand out to whoever's coming, from the last man's to the next
                ModelSkater him = null; float best = 99f;
                foreach (var o in near) if (o is ModelSkater m && m && m.gameObject.activeSelf && !m.official && m.home != home && m.act == Act.Shake)
                    { var d = transform.InverseTransformPoint(m.transform.position); float cost = Mathf.Abs(d.z - 0.6f); if (d.x > 0.4f && d.x < 5f && d.z > -1.6f && d.z < 6.5f && cost < best) { best = cost; him = m; } }
                shakeW = Mathf.MoveTowards(shakeW, him ? 1f : 0f, dt * 3.2f); var hang = right; var want = new Vector3(1.55f, chestY - 0.75f, chestZ + 1.35f);
                if (him) { var d = transform.InverseTransformPoint(him.transform.position) * 0.5f; want = new Vector3(Mathf.Clamp(d.x, 1.05f, 2.1f), chestY - 0.72f + 0.1f * Mathf.Sin(t * 17f + seed), Mathf.Clamp(d.z, 0.15f, 1.75f)); }
                if (shakeW <= 0.05f) shakeAt = want; shakeAt = Vector3.Lerp(shakeAt, want, 1f - Mathf.Exp(-dt / 0.055f)); right = Vector3.Lerp(hang, shakeAt, Smooth(0f, 1f, shakeW));
            }
            else if (act == Act.Lift)
            {
                // both hands to it on the table, in close to his chest, and up as far as his arms go
                float up = Up(), h = Hoist(), hold = Smooth(0f, 0.6f, actT); var l0 = new Vector3(-0.72f, 3.0f, 2.25f); var r0 = new Vector3(0.62f, 4.15f, 2.3f);
                if (!liftsOff) { l0 = new Vector3(-0.95f, chestY + 1.2f, chestZ + 1.4f); r0 = new Vector3(0.95f, chestY + 1.4f, chestZ + 1.4f); }
                var l1 = new Vector3(-0.92f, chestY + 2.3f - 0.5f * h, chestZ + 0.55f); var r1 = new Vector3(0.88f, chestY + 2.55f - 0.5f * h, chestZ + 0.5f); float by = Mathf.Sin(up * Mathf.PI) * 0.35f;
                left = Vector3.Lerp(Vector3.Lerp(left, l0, hold), l1 + Vector3.forward * by, up); right = Vector3.Lerp(Vector3.Lerp(right, r0, hold), r1 + Vector3.forward * by, up);
            }
            else if (act == Act.Pose || act == Act.Kneel)
            {
                float own = Mathf.Repeat(seed * 3.71f, 1f);
                if (act == Act.Kneel) { left = new Vector3(-0.6f, 2.0f * size, 1.35f); right = own < 0.35f ? new Vector3(1.05f, chestY + 1.9f + 0.08f * Mathf.Sin(t * 5f), chestZ + 0.7f) : new Vector3(0.95f, chestY - 1.15f, chestZ + 0.75f); }
                // (round the next man's shoulders; and here and there an arm up, one finger to the roof)
                else { left = new Vector3(-1.95f, chestY + 0.5f, 0.15f); right = own < 0.3f ? new Vector3(1.05f, chestY + 2.05f + 0.1f * Mathf.Sin(t * 4.4f + seed), chestZ + 0.5f) : new Vector3(1.95f, chestY + 0.5f, 0.15f); }
            }
            if (goalie) { top = right; low = left; } else { top = left; low = right; }
            end = top + new Vector3(0.5f, -2f, 3f);
        }
        const float BaseAt = 0.22f, NeckAt = 1.98f, BaseWide = 0.735f, NeckWide = 0.44f; // where on the Cup his hands are, and how thick it is there
        /// The Cup as he has it: its left end's the base, on one hand, and its neck's on the other.
        public bool CupHold(out Vector3 at, out Quaternion turn)
        {
            var d = (cupR - cupL).normalized; at = Vector3.zero; turn = Quaternion.identity; if (act != Act.Lift || d.sqrMagnitude < 0.5f) return false;
            var side = Vector3.Cross(Vector3.up, d); side = side.sqrMagnitude < 1e-4f ? transform.forward : side.normalized; var axis = Quaternion.AngleAxis(Mathf.Atan2(BaseWide - NeckWide, NeckAt - BaseAt) * Mathf.Rad2Deg, side) * d; var up = Vector3.Cross(d, side).normalized;
            if (up.y < 0f) up = -up; up = Vector3.ProjectOnPlane(up, axis).normalized;
            at = cupL + up * BaseWide - axis * BaseAt; turn = Quaternion.LookRotation(up, axis) * Quaternion.AngleAxis(70f, Vector3.up); return true;
        }

        /// The two of them trade punches in turns, one on top for a while and then the other. Each works it out for himself from the
        /// clock and who they are, and they come to the same answer.
        void Fists(float dt)
        {
            if (rival is ModelSkater him && (him.act == Act.Fight || him.act == Act.Down)) foe = him; else if (actT > 0.5f && !rival) foe = null;
            float apart = foe ? Vector3.Distance(foe.transform.position, transform.position) : 99f;
            grab = Mathf.MoveTowards(grab, foe && foe.act == Act.Fight && apart < 4.2f ? 1f : 0f, dt * 3.5f);
            swing = taken = -1f; lands = ducks = false;
            const float each = 0.5f;
            // (from the start of one, never half way through)
            int slot = (int)Mathf.Floor(Clock() / each); bool ready = foe && foe.act == Act.Fight && grab >= 0.8f; if (slot != turn_) { turn_ = slot; trading = ready; }
            if (!ready || !trading) return;
            float pair = seed + foe.seed, now = Clock() / each, u = now - Mathf.Floor(now); int n = (int)Mathf.Floor(now);
            float Toss(int i, int k) => Mathf.Repeat(Mathf.Abs(Mathf.Sin((i % 997) * 12.9898f + k * 78.233f + pair * 3.17f)) * 43758.547f, 1f);
            bool first = seed < foe.seed, mine = Toss(n / 5, 1) < 0.5f == first;
            bool Throws(bool one, bool onTop) => Toss(n, one ? 2 : 3) < (onTop ? 0.85f : 0.25f);
            if (Throws(first, mine)) { swing = u; swingAt = (int)(Toss(n, first ? 4 : 5) * 2.99f); }
            if (Throws(!first, !mine)) { taken = u; takenAt = (int)(Toss(n, first ? 5 : 4) * 2.99f); lands = Toss(n, first ? 7 : 6) < 0.6f; ducks = !lands; }
        }
        bool Lefty => Mathf.Repeat(seed * 7.13f, 1f) < 0.22f; // (which hand he throws with)
        /// Into a punch: the arm drawn back, and thrown. And one that lands on him, or that he ducks under.
        float Cock => swing < 0f ? 0f : Smooth(0f, 0.28f, swing) * (1f - Smooth(0.34f, 0.48f, swing));
        float Thrown => swing < 0f ? 0f : Smooth(0.34f, 0.5f, swing) * (1f - Smooth(0.6f, 0.98f, swing));
        float Rocked => taken < 0f || !lands ? 0f : Smooth(0.46f, 0.56f, taken) * (1f - Smooth(0.62f, 1f, taken));
        float Ducked => taken < 0f || !ducks ? 0f : Smooth(0.12f, 0.42f, taken) * (1f - Smooth(0.6f, 1f, taken));

        void FightBody(ref float lean, ref float drop, ref float roll, ref float coil, ref float fore, ref float sway, ref Vector3 fl, ref Vector3 fr, ref float yawL, ref float yawR, float fy)
        {
            float m = Lefty ? -1f : 1f, on = Smooth(0f, 1f, grab), t = Clock(), bob = Mathf.Sin(t * 5.2f + seed);
            if (foe && foe.act == Act.Down)
            {
                // it's over: he stands over him, getting his breath
                lean = 17f + 2f * Mathf.Sin(t * 5f); drop += 0.12f; roll = 0f; fl = new Vector3(-0.75f, fy, 0.25f); fr = new Vector3(0.75f, fy, -0.25f); yawL = -14f; yawR = 14f;
                return;
            }
            // up on his feet with his fists in front of him, his weight going from one skate to the other; then in tight, hauling on
            // each other, and every punch comes from his hips
            float tug = foe ? Mathf.Sin(t * 2.3f + seed + foe.seed) * (seed < foe.seed ? 1f : -1f) : 0f, side = foe ? Mathf.Sin(t * 1.4f + (seed + foe.seed) * 2f) * (seed < foe.seed ? 1f : -1f) : 0f;
            float hitFrom = foe && foe.Lefty ? 1f : -1f; // (the side of him the other man's fist comes from: a right hand, his left)
            lean = 5f + 9f * on + 5f * tug * on + 9f * Thrown - 4f * Cock - 17f * Rocked + 17f * Ducked;
            drop += 0.22f + 0.05f * bob * (1f - on) + 0.1f * on + 0.12f * Thrown + 0.42f * Ducked;
            roll = (3f * bob * (1f - on) + 4f * side * on) + hitFrom * 9f * Rocked - m * 4f * Thrown;
            coil = -(m * (15f + 24f * Cock - 50f * Thrown) - hitFrom * 22f * Rocked);
            fore = 0.16f * tug * on + 0.4f * Thrown - 0.35f * Rocked; sway = 0.12f * bob * (1f - on) + 0.16f * side * on;
            // (little steps, to keep his feet under him)
            float step = t * 6.5f + seed; Vector3 lead = new Vector3(-m * 0.78f, fy + 0.13f * Mathf.Max(0f, Mathf.Sin(step)), 0.5f + 0.14f * Mathf.Cos(step)), back = new Vector3(m * 0.78f, fy + 0.13f * Mathf.Max(0f, -Mathf.Sin(step)), -0.5f - 0.14f * Mathf.Cos(step) - 0.25f * Rocked);
            fl = m > 0f ? lead : back; fr = m > 0f ? back : lead; yawL = m > 0f ? -10f : -32f; yawR = m > 0f ? 32f : 10f;
        }

        void FightHands(float chestY, float chestZ, out Vector3 left, out Vector3 right)
        {
            float m = Lefty ? -1f : 1f, on = Smooth(0f, 1f, grab), t = Clock();
            if (foe && foe.act == Act.Down)
            {
                left = new Vector3(-1.05f, chestY - 1.75f, chestZ + 0.55f); right = new Vector3(1.05f, chestY - 1.7f, chestZ + 0.5f);
                return;
            }
            // fists up at his chin, the front one out feeling for him
            float feel = Mathf.Max(0f, Mathf.Sin(t * 3.7f + seed * 1.7f)) * (1f - on), bob = 0.07f * Mathf.Sin(t * 5.2f + seed);
            var front = new Vector3(-m * 0.42f, chestY + 1.05f * size + bob, chestZ + 1.2f + 0.45f * feel); var fist = new Vector3(m * 0.5f, chestY + 0.95f * size - bob, chestZ + 0.85f);
            if (foe && foe.head && foe.spine3)
            {
                Vector3 hd = transform.InverseTransformPoint(foe.head.position) + new Vector3(0f, 0.12f * size, 0f), sh = transform.InverseTransformPoint(foe.spine3.position);
                // a handful of his sweater, up by the shoulder, shaken about
                // (never right up against his own shoulder: the arm would have nowhere to go; and it gives as they're thrown about)
                var hold = sh + new Vector3(-m * 0.55f, 0.3f + 0.1f * Mathf.Sin(t * 7f + seed), -0.62f); hold = new Vector3(Mathf.Clamp(hold.x, -1.5f, 1.5f), Mathf.Clamp(hold.y, chestY - 0.9f, chestY + 1.5f), Mathf.Max(hold.z, chestZ + 1.15f));
                gripAt = grab < 0.1f ? hold : Vector3.Lerp(gripAt, hold, 1f - Mathf.Exp(-14f * frameDt));
                front = Vector3.Lerp(front, gripAt, on);
                // over the top; round the side; or up from underneath
                Vector3 cock = swingAt == 0 ? new Vector3(m * 1.15f, chestY + 1.15f, chestZ - 0.35f) : swingAt == 1 ? new Vector3(m * 1.75f, chestY + 0.45f, chestZ + 0.2f) : new Vector3(m * 0.95f, chestY - 1.15f, chestZ + 0.15f);
                Vector3 at = hd + (swingAt == 0 ? new Vector3(m * 0.12f, 0.12f, -0.5f) : swingAt == 1 ? new Vector3(m * 0.42f, 0f, -0.25f) : new Vector3(m * 0.08f, -0.4f, -0.42f));
                at.z = Mathf.Max(at.z, chestZ + 1f); at.x = Mathf.Clamp(at.x, -1.4f, 1.4f);
                // (through it, if it misses)
                fist = Vector3.Lerp(Vector3.Lerp(fist, cock, Cock), at, Thrown);
                if (Thrown > 0f) fist += (swingAt == 1 ? new Vector3(m * 0.5f, 0f, 0.15f) : swingAt == 0 ? new Vector3(m * 0.15f, 0.35f, 0f) : new Vector3(0f, -0.3f, 0.25f)) * Mathf.Sin(Thrown * Mathf.PI);
                // (one coming at him: the free hand comes up to cover)
                fist = Vector3.Lerp(fist, new Vector3(m * 0.45f, chestY + 0.85f, chestZ + 0.75f), Ducked * (swing < 0f ? 0.8f : 0f));
            }
            left = m > 0f ? front : fist; right = m > 0f ? fist : front;
        }

        /// A scrum after the whistle: they've got hold of each other, nose to nose, gloves and sticks still in hand. They haul each other
        /// about, one gives the other a shove now and then (the game says when), and now and then it's a glove in the face. Each works
        /// it out for himself from the clock and who they are, and they come to the same answer.
        bool Scrumming => act == Act.Scrum || act == Act.Shove;
        float wash, washed, scuffle; int washSlot; bool washOn;
        void Scrum(float dt)
        {
            // his man: the one he's facing
            ModelSkater him = null; float best = 6.5f;
            foreach (var o in near) if (o is ModelSkater m && m && m.gameObject.activeSelf && !m.official && !m.goalie && m.home != home)
                {
                    var d = transform.InverseTransformPoint(m.transform.position); float far = new Vector2(d.x * 2.2f, d.z).magnitude + (d.z < 0f ? 5f : 0f) - (m == foe ? 0.8f : 0f);
                    if (far < best) { best = far; him = m; }
                }
            foe = him; swing = taken = -1f; lands = ducks = false;
            float apart = foe ? Vector3.Distance(foe.transform.position, transform.position) : 99f;
            grab = Mathf.MoveTowards(grab, foe && foe.Scrumming && apart < 4.6f ? 1f : 0f, dt * 4f);
            const float each = 1.7f; float now = Clock() / each, u = now - Mathf.Floor(now); int n = (int)Mathf.Floor(now);
            // (from the start of one, never half way through)
            if (n != washSlot) { washSlot = n; washOn = foe && grab >= 0.9f; }
            float washTo = 0f, washedTo = 0f;
            if (foe && washOn)
            {
            float toss = Mathf.Repeat(Mathf.Abs(Mathf.Sin((n % 997) * 12.9898f + (seed + foe.seed) * 3.17f)) * 43758.547f, 1f), w = Smooth(0.08f, 0.28f, u) * (1f - Smooth(0.68f, 0.92f, u)) * Smooth(0f, 1f, grab);
            if (toss < 0.24f == seed < foe.seed && toss < 0.48f) washTo = w; else if (toss < 0.48f) washedTo = w;
            float calm = 1f - Mathf.Max(Mathf.Max(Shoving, Loading), Mathf.Max(foe.Shoving, Reeling)); washTo *= calm; washedTo *= calm;
            }
            wash = Mathf.MoveTowards(wash, washTo, dt * 5f); washed = Mathf.MoveTowards(washed, washedTo, dt * 5f);
        }
        /// A shove: drawn in, and out through him. And one he's just been given.
        float Loading => act != Act.Shove ? 0f : Smooth(0f, 0.12f, actT) * (1f - Smooth(0.14f, 0.26f, actT));
        float Shoving => act != Act.Shove ? 0f : Smooth(0.14f, 0.27f, actT) * (1f - Smooth(0.36f, 0.56f, actT));
        float reel; float Reeling => reel;

        void ScrumBody(ref float lean, ref float drop, ref float roll, ref float coil, ref float fore, ref float sway, ref Vector3 fl, ref Vector3 fr, ref float yawL, ref float yawR, float fy)
        {
            float on = Smooth(0f, 1f, grab), t = Clock(), tug = foe ? Mathf.Sin(t * 2.6f + seed + foe.seed) * (seed < foe.seed ? 1f : -1f) : 0f, side = foe ? Mathf.Sin(t * 1.7f + (seed + foe.seed) * 2f) * (seed < foe.seed ? 1f : -1f) : 0f;
            reel = Mathf.MoveTowards(reel, foe && foe.act == Act.Shove && foe.actT > 0.16f && foe.actT < 0.5f ? 1f : 0f, frameDt * (foe && foe.act == Act.Shove ? 5f : 2.4f));
            float r = Smooth(0f, 1f, reel);
            lean = 10f + 4f * on + 4f * tug * on - 5f * Loading + 15f * Shoving - 21f * r - 7f * washed;
            drop += 0.26f + 0.1f * on + 0.16f * Loading + 0.05f * Shoving + 0.06f * r;
            roll = 5f * side * on; coil = 9f * tug * on - 10f * wash + 8f * washed;
            fore = 0.14f * tug * on + 0.35f * Shoving - 0.3f * r; sway = 0.18f * side * on;
            // short, quick steps to hold his ground; one goes back to catch him when he's shoved
            scuffle += frameDt * (6f + 3f * r); float step = scuffle + seed, up = 0.12f + 0.08f * r;
            fl = new Vector3(-0.85f, fy + up * Mathf.Max(0f, Mathf.Sin(step)), 0.45f + 0.16f * Mathf.Cos(step) - 0.35f * r); fr = new Vector3(0.85f, fy + up * Mathf.Max(0f, -Mathf.Sin(step)), -0.5f - 0.16f * Mathf.Cos(step) - 0.55f * r - 0.25f * Shoving);
            yawL = -16f; yawR = 26f;
        }

        void ScrumHands(float chestY, float chestZ, out Vector3 left, out Vector3 right, out Vector3 blade)
        {
            float on = Smooth(0f, 1f, grab), t = Clock(), r = Smooth(0f, 1f, reel);
            // hands up in front of him, coming in
            left = new Vector3(-0.8f, chestY - 0.35f, chestZ + 1.25f); right = new Vector3(0.6f, chestY + 0.15f, chestZ + 1.35f);
            if (foe && foe.head && foe.spine3)
            {
                Vector3 hd = transform.InverseTransformPoint(foe.head.position), sp = transform.InverseTransformPoint(foe.spine3.position); float shake = Mathf.Sin(t * 6.3f + seed);
                // the free hand has his sweater by the collar; the one with the stick in it is on his arm
                var collar = sp + new Vector3(0.38f, 0.32f + 0.08f * shake, -0.6f); var arm = sp + new Vector3(-0.95f, -0.45f - 0.06f * shake, -0.45f);
                Vector3 In(Vector3 p) => new Vector3(Mathf.Clamp(p.x, -1.5f, 1.5f), Mathf.Clamp(p.y, chestY - 1.3f, chestY + 1.3f), Mathf.Clamp(p.z, chestZ + 0.95f, chestZ + 2.3f));
                collar = In(collar); arm = In(arm); float k = grab < 0.1f ? 1f : 1f - Mathf.Exp(-13f * frameDt);
                gripAt = Vector3.Lerp(gripAt, collar, k); armAt = Vector3.Lerp(armAt, arm, k);
                left = Vector3.Lerp(left, armAt, on); right = Vector3.Lerp(right, gripAt, on);
                // a glove in his face, rubbed about
                var face = hd + new Vector3(0.12f + 0.13f * Mathf.Sin(t * 11f + foe.seed), 0.02f + 0.08f * Mathf.Cos(t * 9f), -0.62f); face.z = Mathf.Max(face.z, chestZ + 0.95f); face.x = Mathf.Clamp(face.x, -1f, 1.4f);
                right = Vector3.Lerp(right, face, wash);
                // a shove: both hands in to his own chest, and out through the other man's
                left = Vector3.Lerp(left, new Vector3(-0.7f, chestY - 0.3f, chestZ + 0.95f), Loading); right = Vector3.Lerp(right, new Vector3(0.7f, chestY - 0.15f, chestZ + 0.95f), Loading);
                left = Vector3.Lerp(left, new Vector3(-0.55f, chestY + 0.1f, chestZ + 2.25f), Shoving); right = Vector3.Lerp(right, new Vector3(0.55f, chestY + 0.15f, chestZ + 2.3f), Shoving);
            }
            // (shoved: his hands come off him and up, to keep his balance)
            left = Vector3.Lerp(left, new Vector3(-1.45f, chestY - 0.35f, chestZ + 0.95f), r); right = Vector3.Lerp(right, new Vector3(1.4f, chestY - 0.1f, chestZ + 1.0f), r);
            // the stick hangs from that hand, down and back outside his leg
            blade = left + new Vector3(-0.95f, -4f * size, -2.1f);
        }
        Vector3 armAt;

        /// The gloves and the stick, dropped on the ice when he fights. They lie there till he's off to the box.
        Transform[] shed; Vector3[] shedFrom, shedTo; float shedAt = -99f; SkinnedMeshRenderer kit, far, bareHands; Mesh kitMesh, farMesh; bool gloveless;
        bool Fought => bareCup || Clock() - lastFight <= 18f && Clock() >= lastFight;
        void Drop()
        {
            if (goalie && stick && stick.gameObject.activeSelf == bareCup) stick.gameObject.SetActive(!bareCup);
            if (goalie || official || !stick) return;
            if (Fought != gloveless)
            {
                gloveless = Fought;
                if (!shed_) MakeBare();
                if (bareHands) { bareHands.gameObject.SetActive(gloveless); kit.sharedMesh = gloveless ? Without(kit, kitMesh) : kitMesh; if (far) far.sharedMesh = gloveless ? Without(far, farMesh) : farMesh; }
                if (shed != null) foreach (var g in shed) g.gameObject.SetActive(gloveless);
                if (gloveless)
                {
                    shedAt = Clock(); int n = shed == null ? 0 : shed.Length; shedFrom = new Vector3[n + 1]; shedTo = new Vector3[n + 1];
                    for (int i = 0; i <= n; i++)
                    {
                        shedFrom[i] = i == n ? stick.position : (i == 0 ? handL : handR).position;
                        // (the Cup's won: up in the air with them, and down anywhere)
                        if (bareCup) { float a = seed * 9f + i * 2.4f, far_ = 4f + 5f * Mathf.Repeat(seed * 5.3f + i * 0.37f, 1f); shedTo[i] = InBoards(new Vector3(transform.position.x + Mathf.Cos(a) * far_, 0f, transform.position.z + Mathf.Sin(a) * far_), 1f); continue; }
                        var to = transform.TransformPoint(i == n ? new Vector3(2.6f, 0f, -1.6f) : i == 0 ? new Vector3(-2.3f, 0f, -0.9f) : new Vector3(1.2f, 0f, -2.7f)); to.y = 0f;
                        shedTo[i] = InBoards(to, i == n ? 5.5f : 0.6f);
                    }
                }
            }
            if (!gloveless || shedTo == null) return;
            if (bareCup)
            {
                // (picked up, once the handshakes start; and the other side had theirs taken for them)
                bool there = Clock() - partied < 1f && Clock() >= partied && act == Act.Party && !CupOut; if (stick.gameObject.activeSelf != there) stick.gameObject.SetActive(there); foreach (var g in shed) if (g.gameObject.activeSelf != there) g.gameObject.SetActive(there);
                if (!there) return;
            }
            else if (!stick.gameObject.activeSelf) stick.gameObject.SetActive(true);
            float air = bareCup ? 1.15f + 0.3f * Mathf.Repeat(seed * 1.7f, 1f) : 0.42f, high = bareCup ? 6f + 5f * Mathf.Repeat(seed * 2.9f, 1f) : 0f;
            // they fall, and slide a little way
            for (int i = 0; i < shedTo.Length; i++)
            {
                bool st = i == shedTo.Length - 1; var g = st ? stick : shed[i]; float u = Clock() - shedAt - 0.07f * i, fall = Mathf.Clamp01(u / air), along = bareCup ? Mathf.Clamp01(u / (air * 1.2f)) : 1f - Mathf.Pow(1f - Mathf.Clamp01(u / 1.1f), 3f);
                var p = Vector3.Lerp(shedFrom[i], shedTo[i], along); float low = st ? 0.06f : 0.2f; p.y = Mathf.Lerp(shedFrom[i].y, low, fall * fall) + high * 4f * fall * (1f - fall);
                float spin = seed * 40f + i * 130f + (bareCup ? 420f : 70f) * along;
                g.position = p; g.rotation = Quaternion.Euler(st ? Mathf.Lerp(50f, 0f, fall) : 0f, spin, st ? 90f * fall : (1f - fall) * 80f);
            }
        }
        bool shed_; static readonly Dictionary<Mesh, Mesh> bare = new Dictionary<Mesh, Mesh>(); static readonly Dictionary<(Mesh, bool), Mesh> loose_ = new Dictionary<(Mesh, bool), Mesh>(); static Mesh handsMesh; static string[] handsBones;

        /// Which corners of a prepared mesh are his gloves: their leather, cuffs and palms (Parts has the slots; the palm shares its with the helmet's strap, so it goes by the hand).
        static bool[] Gloves(SkinnedMeshRenderer r, Mesh m)
        {
            var at = new List<Vector4>(); m.GetUVs(3, at); var bw = m.boneWeights; var hand = r.bones.Select(b => b && b.name.StartsWith("hand")).ToArray();
            return at.Select((q, i) => Mathf.Abs(q.w - 10f) < 0.5f || Mathf.Abs(q.w - 17f) < 0.5f || Mathf.Abs(q.w - 13f) < 0.5f && hand[bw[i].boneIndex0]).ToArray();
        }
        /// The same man with no gloves on.
        static Mesh Without(SkinnedMeshRenderer r, Mesh m)
        {
            if (bare.TryGetValue(m, out var o) && o) return o;
            var on = Gloves(r, m); var tris = m.GetTriangles(0); var keep = new List<int>();
            for (int i = 0; i < tris.Length; i += 3) if (!on[tris[i]]) { keep.Add(tris[i]); keep.Add(tris[i + 1]); keep.Add(tris[i + 2]); }
            o = Instantiate(m); o.SetTriangles(keep, 0); return bare[m] = o;
        }

        /// Bare hands for him, borrowed from the officials' model (it's the same body underneath), and his gloves as things of their own.
        void MakeBare()
        {
            shed_ = true;
            kitMesh = kit.sharedMesh; if (far) farMesh = far.sharedMesh; var him = kit.sharedMaterials[0];
            if (!handsMesh)
            {
                var from = Resources.Load<GameObject>("Players/official_a"); var smr = from ? from.GetComponentInChildren<SkinnedMeshRenderer>() : null; if (!smr) return;
                int sub = System.Array.FindIndex(smr.sharedMaterials, s => s && s.name.StartsWith("Skin")); if (sub < 0) return;
                handsBones = smr.bones.Select(b => b ? b.name : "").ToArray(); var bw = smr.sharedMesh.boneWeights;
                bool Arm_(int v) { string b = handsBones[bw[v].boneIndex0]; return b.StartsWith("hand") || b.StartsWith("lowerarm") || b.StartsWith("thumb") || b.StartsWith("index") || b.StartsWith("middle") || b.StartsWith("ring") || b.StartsWith("pinky"); }
                var tris = smr.sharedMesh.GetTriangles(sub); var keep = new List<int>();
                for (int i = 0; i < tris.Length; i += 3) if (Arm_(tris[i]) && Arm_(tris[i + 1]) && Arm_(tris[i + 2])) { keep.Add(tris[i]); keep.Add(tris[i + 1]); keep.Add(tris[i + 2]); }
                var mesh = Instantiate(smr.sharedMesh); mesh.subMeshCount = 1; mesh.SetTriangles(keep, 0);
                // (skin, as his one material has it)
                mesh.colors = null; mesh.SetUVs(2, new Vector4[mesh.vertexCount]); mesh.SetUVs(3, mesh.vertices.Select(q => new Vector4(q.x, q.y, q.z, SlotOf("Skin"))).ToArray());
                handsMesh = mesh;
            }
            var bones = handsBones.Select(n => n.Length > 0 ? Find(kit.transform.parent, n) : null).ToArray();
            for (int i = 0; i < bones.Length; i++) if (!bones[i]) bones[i] = pelvis;
            var go = new GameObject("BareHands") { layer = gameObject.layer }; go.transform.SetParent(kit.transform.parent, false);
            bareHands = go.AddComponent<SkinnedMeshRenderer>(); bareHands.sharedMesh = handsMesh; bareHands.bones = bones; bareHands.rootBone = kit.rootBone; bareHands.sharedMaterial = him; bareHands.localBounds = Around(bareHands);
            shed = new Transform[2];
            for (int h = 0; h < 2; h++)
            {
                var g = new GameObject("Glove") { layer = gameObject.layer }.transform; g.SetParent(transform, false); g.localScale = Vector3.one * M; shed[h] = g;
                g.gameObject.AddComponent<MeshFilter>().sharedMesh = Glove(h == 0); g.gameObject.AddComponent<MeshRenderer>().sharedMaterial = him;
            }
        }
        /// One glove by itself, palm down, about its middle (in metres, as the model is).
        Mesh Glove(bool left)
        {
            var key = (kitMesh, left); if (loose_.TryGetValue(key, out var made) && made) return made;
            var bw = kitMesh.boneWeights; var bones = kit.bones; var binds = kitMesh.bindposes; var v = kitMesh.vertices; var nm = kitMesh.normals; string s = left ? "_l" : "_r";
            var band = new List<Vector4>(); var bind = new List<Vector4>(); kitMesh.GetUVs(2, band); kitMesh.GetUVs(3, bind); var on = Gloves(kit, kitMesh);
            var hand = left ? handL : handR; int hi = System.Array.IndexOf(bones, hand); var turn = Quaternion.Euler(0f, 0f, 90f) * Quaternion.Inverse(left ? gripRestL : gripRestR);
            var to = new Dictionary<int, int>(); var pts = new List<Vector3>(); var ns = new List<Vector3>(); var t2 = new List<Vector4>(); var t3 = new List<Vector4>(); var tr = new List<int>(); var tris = kitMesh.GetTriangles(0);
            for (int i = 0; i < tris.Length; i += 3)
            {
                if (!on[tris[i]] || !bones[bw[tris[i]].boneIndex0].name.EndsWith(s)) continue;
                for (int j = 0; j < 3; j++)
                {
                    int q = tris[i + j];
                    if (!to.TryGetValue(q, out int at)) { at = pts.Count; to[q] = at; pts.Add(turn * binds[hi].MultiplyPoint3x4(v[q])); ns.Add((turn * binds[hi].MultiplyVector(nm[q])).normalized); t2.Add(band[q]); t3.Add(bind[q]); }
                    tr.Add(at);
                }
            }
            var mid = Vector3.zero; float scale = kit.bones[hi].lossyScale.x / M; foreach (var p in pts) mid += p / Mathf.Max(1, pts.Count);
            for (int i = 0; i < pts.Count; i++) pts[i] = (pts[i] - mid) * scale;
            var mesh = new Mesh(); mesh.SetVertices(pts); mesh.SetNormals(ns); mesh.SetTangents(pts.Select(_ => new Vector4(1f, 0f, 0f, 1f)).ToArray()); mesh.SetUVs(0, new Vector2[pts.Count]); mesh.SetUVs(2, t2); mesh.SetUVs(3, t3); mesh.SetTriangles(tr, 0); mesh.RecalculateBounds(); loose_[key] = mesh;
            return mesh;
        }

        void Look(float dt)
        {
            if (!head) return;
            var look = puckAt - head.position;
            if (act == Act.Lift) look = transform.forward * 12f + Vector3.up * (liftsOff && actT < 0.9f ? -9f : 5f);
            else if (act == Act.Pose || act == Act.Kneel) look = transform.forward * 30f;
            else if (act == Act.Slump) look = transform.forward * 5f + Vector3.down * 5f;
            else if (act == Act.Shake && rival is ModelSkater met && met.head) look = met.head.position - head.position;
            else if (Cheering && !(CupOut && !mate)) look = (mate ? mate.head.position : transform.position + transform.forward * 9f + Vector3.up * (4.9f * size)) - head.position;
            var flat = look; flat.y = 0;
            float yawTo = 0f, pitchTo = 0f;
            if (act != Act.Fight && !Scrumming && act != Act.Part && !(Signalling && act >= Act.SigTrip) && flat.magnitude > 0.7f) // (a fighter looks at his man, straight ahead)
            {
                float a = Vector3.SignedAngle(transform.forward, flat, Vector3.up), far = Mathf.Abs(a);
                yawTo = Mathf.Sign(a) * (far < 100f ? Mathf.Min(far, 70f) : Mathf.Lerp(70f, 20f, (far - 100f) / 70f));
                pitchTo = Mathf.Clamp(-Mathf.Atan2(look.y, flat.magnitude) * Mathf.Rad2Deg, -25f, 40f) * 0.6f * (1f - Smooth(100f, 150f, far));
                // he carries it with his head up, and a glance down now and then
                if (carrying && (act == Act.Deke || act == Act.DekeR)) { pitchTo *= 0.3f; yawTo = (act == Act.Deke ? 1f : -1f) * (32f * DekeSell - 22f * DekeGo); }
                else if (act == Act.Slap && !goalie)
                {
                    // a look up at the net as the stick goes back, then his eyes on the puck till he's hit it (a pass coming: on that all the way)
                    float net = oneT ? 0f : Smooth(0.1f, 0.25f, actT) * (1f - Smooth(0.5f, 0.66f, actT)), at = Mathf.Clamp(-opened, -72f, 72f);
                    if (!oneT && actT < Strike) { var on = Net(StrikeAt); yawTo = Mathf.Clamp(Mathf.Atan2(on.x, on.z) * Mathf.Rad2Deg, -70f, 70f); pitchTo = 24f; }
                    yawTo = Mathf.Lerp(yawTo, at, net); pitchTo = Mathf.Lerp(pitchTo, 2f, net);
                }
                else if (carrying) { pitchTo *= Mathf.Lerp(0.15f, 0.9f, Smooth(0.52f, 0.7f, Mathf.PerlinNoise(seed + 20f, Clock() * 0.8f))); yawTo *= 0.4f; }
            }
            float quick = 0.13f;
            if (act == Act.Fight && foe && foe.head)
            {
                // his eyes on the other man's; the head snaps back when one lands, and goes down behind his arm from one that doesn't
                var h = transform.InverseTransformPoint(foe.head.position) - transform.InverseTransformPoint(head.position); float from = foe.Lefty ? 1f : -1f;
                yawTo = Mathf.Clamp(Mathf.Atan2(h.x, h.z) * Mathf.Rad2Deg, -35f, 35f) - from * 38f * Rocked; pitchTo = Mathf.Clamp(-Mathf.Atan2(h.y, Mathf.Max(0.5f, new Vector2(h.x, h.z).magnitude)) * Mathf.Rad2Deg, -30f, 45f) * 0.8f - 26f * Rocked + 20f * Ducked;
                quick = Rocked > 0f ? 0.04f : 0.1f;
            }
            if (Scrumming && foe && foe.head)
            {
                // in his face; a glove in his own, and his head goes back and away from it
                var h = transform.InverseTransformPoint(foe.head.position) - transform.InverseTransformPoint(head.position); float rub = Mathf.Sin(Clock() * 11f + seed);
                yawTo = Mathf.Clamp(Mathf.Atan2(h.x, h.z) * Mathf.Rad2Deg, -35f, 35f) + washed * (26f + 9f * rub); pitchTo = Mathf.Clamp(-Mathf.Atan2(h.y, Mathf.Max(0.5f, new Vector2(h.x, h.z).magnitude)) * Mathf.Rad2Deg, -30f, 35f) * 0.8f - 15f * washed + 16f * Reeling;
                quick = 0.09f;
            }
            yawTo = Mathf.Clamp(yawTo - chestYaw, -75f, 75f) * (1f - 0.7f * Mathf.Clamp01(Mathf.Abs(pitch) / 60f)); // (his shoulders may be turned already)
            pitchTo = Mathf.Clamp(pitchTo - shown[(int)P.Lean] * 0.8f - pitch, -55f, 40f); // (and he's bent over: the head comes up)
            if (!headInit) { headInit = true; headYaw = yawTo; headPitch = pitchTo; headYawV = headPitchV = 0f; }
            headYaw = Mathf.SmoothDamp(headYaw, yawTo, ref headYawV, quick, quick < 0.1f ? 900f : 420f, dt);
            headPitch = Mathf.SmoothDamp(headPitch, pitchTo, ref headPitchV, quick, quick < 0.1f ? 700f : 300f, dt);
            // level eyes, however far he's leaning over
            head.rotation = Quaternion.AngleAxis(-shown[(int)P.Roll] * 0.7f, transform.forward) * head.rotation;
            // the neck takes some of it
            if (neck) neck.rotation = Quaternion.AngleAxis(headYaw * 0.35f, Vector3.up) * Quaternion.AngleAxis(headPitch * 0.3f, transform.right) * neck.rotation;
            head.rotation = Quaternion.AngleAxis(headYaw * (neck ? 0.65f : 1f), Vector3.up) * Quaternion.AngleAxis(headPitch * (neck ? 0.7f : 1f), transform.right) * head.rotation;
        }

        /// Where he'd like his hands and the heel of his blade (his frame), and whether the bottom hand is on the stick. The
        /// top hand is the left, on the butt; a goalie's stick hand is his right.
        bool Reach(bool hasPuck, float dt, float strideW, float drop, float lean, out Vector3 top, out Vector3 low, out Vector3 end)
        {
            // the top hand: in front of his hip, wherever his chest has got to
            float chestY = 4.4f * size - drop, chestZ = Mathf.Sin(lean * 0.6f * Mathf.Deg2Rad) * 0.9f;
            top = goalie ? new Vector3(1.15f, chestY - 1.25f, chestZ + 0.8f) : new Vector3(-0.45f, chestY - 0.6f, chestZ + 0.7f);
            end = goalie ? new Vector3(0.1f, 0.03f, 2.0f) : new Vector3(1.0f * size, 0.03f, 3.7f * size);
            low = Vector3.zero;
            bool lowOn = !goalie;
            if (!goalie && strideW > 0f && backBlend < 0.5f && !carrying)
            {
                // the hands and the stick go with the shoulders, side to side
                float sw = Mathf.Sin(phase) * strideW * (0.6f + 0.4f * Mathf.Clamp01(speed / 24f));
                top += new Vector3(-0.2f * sw, 0.06f * Mathf.Abs(sw), -0.3f * sw); end += new Vector3(-0.75f * sw, 0f, 0.15f * sw);
            }
            // skating hard without the puck: one hand on it, the other arm swinging across him with the stride
            float s = Mathf.Sin(phase);
            low = new Vector3(0.85f - 0.55f * Mathf.Max(0f, s) + 0.1f * Mathf.Min(0f, s), chestY - 1.2f + 0.45f * Mathf.Max(0f, s) + 0.15f * Mathf.Abs(s), chestZ + 0.4f + 1.05f * s);
            if (goalie) low = new Vector3(-1.5f, chestY - 0.42f, chestZ + 0.8f); // the catching glove, open and out to the side
            else if (carrying && (act != Act.Pass || soon.passing))
            {
                // stickhandling: from side to side in front of him, the blade behind it one way and then hopping over to bring it back
                float wide = Mathf.Lerp(0.62f, 0.3f, Mathf.Clamp01(speed / 24f)) * Mathf.Lerp(0.5f, 1.35f, Mathf.PerlinNoise(seed + 9f, Clock() * 0.6f));
                var at = new Vector3((0.75f + wide * Mathf.Sin(dribble)) * size, 0f, (3.55f + 0.25f * Mathf.Sin(dribble * 0.5f) - 0.2f * Mathf.Abs(Mathf.Sin(dribble))) * size);
                float side = Mathf.Clamp(-Mathf.Cos(dribble) * 2.2f, -1f, 1f);
                cup = side;
                end = Heel(at, top, side) + Vector3.up * (0.16f * (1f - side * side));
            }
            else if (!hasPuck && speed > 16f && strideW > 0.6f && act == Act.Skate && backBlend <= 0.5f && taking <= 0f && gave > 0.4f) lowOn = false;
            else if (!hasPuck && backBlend > 0.5f && speed > 5f && taking <= 0f && (act == Act.Skate || act == Act.Glide))
            {
                // going backward: the stick out in one hand, in the lane, sweeping a little; the other arm out for balance
                lowOn = false;
                float sweep = Mathf.PerlinNoise(seed + 30f, Clock() * 0.5f) - 0.5f;
                top = new Vector3(-0.1f, chestY - 0.55f, chestZ + 1.15f);
                end = new Vector3((0.55f + 1.8f * sweep) * size, 0.03f, 4.6f * size);
                low = new Vector3(1.25f, chestY - 0.95f, chestZ + 0.55f + 0.15f * s);
            }
            {
                // small restless movements of the hands and the blade, and how he holds it when he's at ease
                float idle = (1f - Smooth(3f, 12f, speed)) * (carrying ? 0f : 1f), e = Smooth(0f, 1f, easy), t = Clock();
                idle *= slack;
                float a = Mathf.PerlinNoise(seed + 70f, t * 0.6f) - 0.5f, b = Mathf.PerlinNoise(seed + 80f, t * 0.5f) - 0.5f;
                end += new Vector3(a * 1.1f, 0f, b * 0.7f) * idle; top += new Vector3(a * 0.15f, b * 0.12f, a * 0.1f) * idle; low += new Vector3(b * 0.2f, a * 0.2f, b * 0.1f) * idle;
                if (e > 0f && goalie)
                {
                    low = Vector3.Lerp(low, new Vector3(-0.95f, chestY - 1.75f, chestZ + 0.55f), e);
                }
                else if (e > 0f && !official && rest_ == 1)
                {
                    // the stick across his knees, both hands on it
                    top = Vector3.Lerp(top, new Vector3(-0.85f, 2.25f * size, chestZ + 0.35f), e); var over = new Vector3(3.4f * size, 2.15f * size, chestZ + 0.75f); end = new Vector3(Mathf.Lerp(end.x, over.x, e), Mathf.Lerp(end.y, over.y, e * e), Mathf.Lerp(end.z, over.z, e)); // (round to the side, and up)
                }
                else if (e > 0f && !official)
                {
                    lowOn = lowOn && e < 0.35f;
                    top = Vector3.Lerp(top, new Vector3(-0.8f, chestY - 0.95f, chestZ + 0.6f), e); end = Vector3.Lerp(end, new Vector3(-0.3f, 0.03f, 3.6f * size), e);
                    low = Vector3.Lerp(low, new Vector3(1.0f, chestY - 1.75f, chestZ + 0.05f), e);
                }
            }
            if (Mathf.Abs(floorY) > 0.1f && !goalie && over < 0f)
            {
                // at the bench, right behind the boards: the stick stood up in front of him
                lowOn = false;
                top = new Vector3(-0.35f, chestY - 0.05f, chestZ + 0.75f); end = new Vector3(-0.15f, 0.03f, 1.6f);
                low = new Vector3(0.75f, chestY - 1.35f, chestZ + 0.35f);
            }
            if (sit > 0f && !goalie)
            {
                // sat down: the stick stood up between his knees, both hands on it
                top = Vector3.Lerp(top, new Vector3(-0.15f, 3.0f * size, 1.55f), sit); end = Vector3.Lerp(end, new Vector3(0.15f, 0.03f, 4.0f), sit); low = Vector3.Lerp(low, new Vector3(0.3f, 2.4f * size, 1.7f), sit); if (sit > 0.6f) lowOn = true;
            }
            if (over >= 0f)
            {
                // the stick held up out of the way in his top hand, the other on the boards till he's over them
                float w = Smooth(0f, 0.15f, over) * (1f - Smooth(0.85f, 1f, over)), on = Smooth(0.05f, 0.2f, over) * (1f - Smooth(0.62f, 0.8f, over));
                lowOn = false;
                top = Vector3.Lerp(top, new Vector3(-0.85f, chestY - 0.35f, chestZ + 1.0f), w); end = Vector3.Lerp(end, new Vector3(-0.1f, chestY + 1.0f, chestZ + 5.2f), w);
                var rail = transform.InverseTransformPoint(new Vector3(transform.position.x, 3.55f, ArenaBuilder.HW + 0.2f)); rail.x = 1.0f;
                low = Vector3.Lerp(Vector3.Lerp(low, new Vector3(1.3f, chestY - 0.6f, chestZ + 0.6f), w), rail, on);
            }
            if (!carrying && act != Act.Pass) cup = 1f;
            Passes(ref top, ref end, dt);
            if (stopTimer > 0 && !carrying && act != Act.Poke) { lowOn = true; end = Vector3.Lerp(end, new Vector3(stopSide > 0f ? 0.5f : 1.8f, 0.03f, stopSide > 0f ? 4.1f : 3.4f) * size, Smooth(0f, 0.2f, stopT)); } // both hands on the stick, the blade on the ice in front of him
            // a loose puck within reach: his blade goes to it
            var loose = transform.InverseTransformPoint(puckAt);
            bool near = !goalie && !carrying && puckFree && taking <= 0f && loose.y < 0.6f && loose.z > 0.8f && new Vector2(loose.x, loose.z).magnitude < 6.2f && (act == Act.Glide || act == Act.Skate || act == Act.Check);
            reachFor = Mathf.MoveTowards(reachFor, near ? 1f : 0f, dt * 6f);
            if (near) looseAt = reachFor < 0.2f ? loose : Vector3.Lerp(looseAt, loose, 1f - Mathf.Exp(-dt * 25f));
            // (right at his feet in a battle: the blade as near as he can use it, and his skates do the rest)
            var digs = looseAt; if (locked > 0f) { digs.x = Mathf.Clamp(digs.x, -0.8f, 2.4f); float dm = new Vector2(digs.x, digs.z).magnitude; digs.z = Mathf.Max(digs.z, 1f); var df = new Vector3(digs.x, 0f, digs.z); df = df.normalized * Mathf.Max(dm, 2.9f * size); digs = Vector3.Lerp(digs, new Vector3(df.x, digs.y, df.z), locked); }
            if (reachFor > 0f && !goalie) end = Vector3.Lerp(end, Heel(digs, top, 1f), reachFor * reachFor * (3f - 2f * reachFor));
            switch (act)
            {
                case Act.Shoot: if (!goalie) { ShotKeys(snapShot ? SnapKeys : WristKeys, actT, out top, out end); top.y *= size; } break; // a wrist or snap shot
                case Act.Backhand: if (!goalie) { ShotKeys(BackKeys, actT, out top, out end); top.y *= size; cup = 1f - 2f * Smooth(0.04f, 0.16f, actT); } break;
                case Act.Slap:
                    if (!goalie)
                    {
                        // a slap shot: as big a swing as he has the time and the room for
                        ShotKeys(SlapKeys, actT, out top, out end); ShotKeys(OneKeys, actT, out var t1, out var e1);
                        float into = Smooth(0f, 0.18f, actT); top = Net(Vector3.Lerp(t1, top, wound), into); end = Net(Vector3.Lerp(e1, end, wound), into); top.y *= size;
                    }
                    break;
                case Act.Deke: case Act.DekeR:
                    if (carrying && !goalie)
                    {
                        // the puck pushed right out to one side of him, then hauled across in front of his skates to the other
                        bool left = act == Act.Deke; float over = Smooth(0.27f, 0.54f, DekeT), out_ = Smooth(0f, 0.2f, DekeT);
                        Vector3 right = new Vector3(2.9f, 0f, 2.9f), wide = new Vector3(-2.1f, 0f, 2.7f), mid = new Vector3(0.75f, 0f, 3.5f);
                        var at = Vector3.Lerp(Vector3.Lerp(mid, left ? right : wide, out_), left ? wide : right, over); at.z -= 0.25f * Mathf.Sin(over * Mathf.PI);
                        at *= size;
                        float x = Mathf.InverseLerp(2.9f, -2.1f, at.x / size);
                        top = Vector3.Lerp(new Vector3(-0.35f, chestY - 0.95f, chestZ + 0.6f), new Vector3(0.45f, chestY - 0.85f, chestZ + 0.85f), x);
                        // (behind it whichever way it's going, hopping over it between)
                        float turn = Smooth(0.2f, 0.29f, DekeT); cup = (left ? -1f : 1f) * (1f - 2f * turn);
                        if (!left) cup = Mathf.Lerp(cup, 1f, Smooth(0.54f, 0.64f, DekeT));
                        end = Heel(at, top, cup) + Vector3.up * (0.16f * (1f - cup * cup));
                    }
                    break;
                case Act.Tip:
                    if (!goalie)
                    {
                        // the stick out where the shot's coming, a firm bottom hand well down it; the blade goes to the puck itself, gives a
                        // little and turns it toward the net, then he brings it back in
                        float into = Smooth(-0.32f, -0.06f, tipped), flick = Smooth(-0.02f, 0.12f, tipped), back = Smooth(0.25f, 0.6f, tipped);
                        var ready = new Vector3(1.5f, 0.12f, 3.7f) * size; ready.y = Mathf.Max(0.12f, tipSpot.y * 0.5f);
                        var at = tipSpot; at.y = 0f; float far = Mathf.Clamp(at.magnitude, 2.9f * size, 5f * size), ang = Mathf.Clamp(Mathf.Atan2(at.x, at.z) * Mathf.Rad2Deg, -35f, 78f);
                        at = Quaternion.Euler(0f, ang, 0f) * Vector3.forward * far;
                        top = new Vector3(-0.2f + 0.25f * Smooth(1f, 2.4f, tipSpot.y), chestY - 0.75f + 0.25f * Smooth(1f, 2.4f, tipSpot.y), chestZ + 0.75f);
                        var touch = Heel(at, top, 1f); touch.y = Mathf.Max(0.03f, tipSpot.y - 0.12f);
                        end = Vector3.Lerp(ready, touch, into) + (tipOff * 1.1f + Vector3.up * (0.45f - 0.2f * Smooth(1f, 2.4f, tipSpot.y))) * flick * (1f - back);
                        end = Vector3.Lerp(end, new Vector3(1f, 0.05f, 3.6f) * size, back);
                    }
                    break;
                case Act.Poke:
                    if (!goalie)
                    {
                        // one-handed, at the puck itself: the arm shoots out behind the stick and the blade sweeps through it, then
                        // it's drawn back; the other arm goes back for his balance
                        float ang = Mathf.Clamp(Mathf.Atan2(loose.x, loose.z) * Mathf.Rad2Deg, -55f, 65f), far = Mathf.Clamp(new Vector2(loose.x, loose.z).magnitude, 4f * size, 6.6f * size), j = Jab();
                        if (loose.z < 0.5f || loose.magnitude > 12f) { ang = 5f; far = 5.8f * size; }
                        var to = Quaternion.Euler(0f, ang, 0f) * Vector3.forward;
                        pokeAt = actT < 0.02f ? to * far : Vector3.Lerp(pokeAt, to * far, 1f - Mathf.Exp(-dt / 0.07f));
                        var dir = pokeAt.normalized; var side = new Vector3(dir.z, 0f, -dir.x);
                        top = new Vector3(-0.35f, chestY - 0.95f, chestZ + 0.95f) + (dir * 1.2f + new Vector3(0f, 0.3f, 0f)) * j;
                        end = dir * Mathf.Lerp(4.1f * size, pokeAt.magnitude, j) + side * (0.45f - 0.8f * Smooth(0.1f, 0.26f, Mathf.Repeat(actT, 0.56f))) + Vector3.up * 0.03f;
                        low = new Vector3(1.35f, chestY - 1.1f + 0.25f * j, chestZ - 0.1f - 0.4f * j);
                        lowOn = false;
                    }
                    break;
                case Act.Faceoff:
                    if (!goalie)
                    {
                        // the blade down on his own side of the dot, his bottom hand well down the stick. As the puck lands they both
                        // go at it: one blade gets round it and pulls it back, the other comes through late, over nothing
                        var dot = loose.y < 0.4f && drawn < 0.05f && loose.z > 1.5f && loose.z < 4f ? new Vector3(loose.x, 0f, loose.z) : new Vector3(0f, 0f, 2.9f);
                        var wait = dot + new Vector3(0.75f, 0.03f, -0.95f);
                        top = new Vector3(-1.0f, chestY - 0.5f, 0.35f);
                        var on = Heel(dot, top, Won ? -1f : 1f);
                        var pull = new Vector3(Mathf.Clamp(0.6f + drawTo.x * 1.4f, -0.4f, 1.7f), 0.03f, 2.15f);
                        float go = Smooth(-0.16f, -0.01f, drawn), back = Smooth(0f, 0.2f, drawn);
                        end = Won ? Vector3.Lerp(Vector3.Lerp(wait, on, go), pull, back) : Vector3.Lerp(wait, dot + new Vector3(-0.7f, 0.1f, -0.3f), Smooth(-0.08f, 0.16f, drawn));
                        top += (Won ? new Vector3(0f, 0.1f, 0.1f) : new Vector3(0.1f, 0f, 0.5f)) * Smooth(0f, 0.2f, drawn);
                    }
                    break;
                case Act.Lineup:
                case Act.Check:
                    if (!goalie && (act == Act.Lineup || drove))
                    {
                        // elbows in and the stick down across him; the arms finish the hit with a shove
                        float f = act == Act.Check ? Smooth(0f, 0.1f, actT) * (1f - Smooth(0.2f, 0.5f, actT)) : 0f;
                        top = new Vector3(-0.5f, chestY - 0.75f, chestZ + 0.75f + 0.5f * f); end = new Vector3(1.5f * size, 0.03f + 0.5f * f, 3.3f * size);
                    }
                    break;
                case Act.Party: case Act.Shake: case Act.Lift: case Act.Slump: case Act.Pose: case Act.Kneel: if (!official) { lowOn = false; RiteHands(dt, chestY, chestZ, ref top, ref low, ref end); } break;
                case Act.Celebrate: lowOn = false; CheerHands(dt, chestY, chestZ, ref top, ref low, ref end); break;
                case Act.Save:
                case Act.Beaten:
                    if (goalie)
                    {
                        top = new Vector3(1.35f, 1.75f * size, chestZ + 1.0f); end = new Vector3(0.05f, 0.03f, 1.9f); low = new Vector3(-1.5f, 2.45f * size, chestZ + 0.9f);
                        // the glove out to it, and once it's in there, pulled in to him
                        float mine = Smooth(0.15f, 0.65f, heldFor);
                        low = Vector3.Lerp(low, Vector3.Lerp(new Vector3(aim.x, aim.y, 1.15f), new Vector3(-0.75f, chestY - 0.35f, chestZ + 1.15f), mine), toGlove);
                        low = Vector3.Lerp(low, new Vector3(-0.3f, Mathf.Clamp(aim.y, 1.5f, chestY), chestZ + 1.05f), toChest);
                        // the blocker turned into it, the stick up with it
                        var block = new Vector3(aim.x, aim.y, 1.2f);
                        top = Vector3.Lerp(top, block, toBlocker); top = Vector3.Lerp(top, new Vector3(0.75f, 1.75f * size, chestZ + 1.0f), toChest);
                        end = Vector3.Lerp(end, new Vector3(block.x - 0.9f, Mathf.Max(0.03f, block.y - 1.75f), 1.9f), toBlocker);
                        end.x += (kickR - kickL) * 0.7f;
                        if (covering > 0f)
                        {
                            // the glove comes down flat on top of the puck, and the paddle goes down along the ice in front of it to keep sticks out
                            float c = Smooth(0f, 1f, covering), over_ = Mathf.Sin(Mathf.PI * Mathf.Clamp01(covering));
                            low = Vector3.Lerp(low, coverAt + new Vector3(-0.1f, 0.42f + 0.5f * over_, -0.15f), c);
                            // (somebody right on top of him: the paddle's kept in tight, along his pads)
                            float crowd = 9f; foreach (var o in this.near) if (o && o.gameObject.activeSelf) { var q = transform.InverseTransformPoint(o.transform.position); if (q.z > 0f) crowd = Mathf.Min(crowd, new Vector2(q.x - coverAt.x, q.z).magnitude); }
                            float tight = 1f - Smooth(3f, 5f, crowd);
                            top = Vector3.Lerp(top, new Vector3(coverAt.x + 1.6f, 0.62f, coverAt.z + 0.05f - 0.5f * tight), c); end = Vector3.Lerp(end, new Vector3(coverAt.x - 0.35f, 0.03f, coverAt.z + 1.25f - 1.1f * tight), c);
                        }
                    }
                    break;
                case Act.Scrum: case Act.Shove: if (!goalie && !official) { lowOn = false; ScrumHands(chestY, chestZ, out top, out low, out end); } break;
                case Act.Fight: lowOn = false; if (!goalie) FightHands(chestY, chestZ, out top, out low); end = top + new Vector3(0.5f, -2f, 3f); break;
            }
            if (goalie && bareCup && (act == Act.Glide || act == Act.Skate)) { top = new Vector3(1.35f, chestY - 1.45f, chestZ + 0.5f); low = new Vector3(-1.4f, chestY - 1.4f, chestZ + 0.5f); end = top + new Vector3(0.5f, -2f, 3f); }
            if (!goalie && !official && Fought && (act == Act.Glide || act == Act.Skate || act == Act.Box))
            {
                // nothing in his hands after a fight: his arms hang, and swing a little as he goes
                float swing_ = Mathf.Sin(phase) * Mathf.Clamp01(speed / 12f); lowOn = false;
                top = new Vector3(-1.1f, chestY - 1.75f, chestZ + 0.35f - 0.6f * swing_); low = new Vector3(1.1f, chestY - 1.75f, chestZ + 0.35f + 0.6f * swing_); end = top + new Vector3(0.5f, -2f, 3f);
            }
            // in a battle with the man in front of him and the puck somewhere else: a hand on him, the stick down beside him
            {
                bool hands = locked > 0.4f && !carrying && facing > (hold > 0f ? 0.45f : 0.65f) && against > -0.45f && reachFor < 0.3f && rival is ModelSkater && (act == Act.Check || act == Act.Glide || act == Act.Skate);
                hold = Mathf.MoveTowards(hold, hands ? 1f : 0f, dt / 0.3f);
                if (hands)
                {
                    var o = (ModelSkater)rival; var him = transform.InverseTransformPoint(Vector3.Lerp(o.pelvis.position, o.spine3.position, 0.7f)); var flat = new Vector3(him.x, 0f, him.z);
                    him -= flat.normalized * 0.65f; him.x = Mathf.Clamp(him.x + 0.25f, -0.2f, 1.5f); him.z = Mathf.Clamp(him.z, chestZ + 0.5f, chestZ + 1.9f);
                    holdAt = hold < 0.12f ? him : Vector3.Lerp(holdAt, him, 1f - Mathf.Exp(-dt / 0.09f));
                }
                if (hold > 0f)
                {
                    float w = Smooth(0f, 1f, hold);
                    if (hands) lowOn = false;
                    low = Vector3.Lerp(low, holdAt + Vector3.forward * (0.12f * heave), w);
                    top = Vector3.Lerp(top, new Vector3(-0.95f, chestY - 1.2f, chestZ + 0.35f), w); end = Vector3.Lerp(end, new Vector3(-2.3f, 0.03f, 3.3f) * size, w);
                }
            }
            if (blocked > 0f)
            {
                float w = Smooth(0f, 1f, blocked);
                if (blockHow == 0)
                {
                    // the stick on the ice in front of him, the other arm in tight, the glove over what hurts
                    if (blocked > 0.4f) lowOn = false;
                    low = Vector3.Lerp(low, new Vector3(0.45f, chestY - 1.75f, chestZ + 0.55f), w); top = Vector3.Lerp(top, new Vector3(-0.8f, chestY - 1.35f, chestZ + 0.5f), w); end = Vector3.Lerp(end, new Vector3(-1.1f, 0.03f, 3.9f) * size, w);
                }
                else
                {
                    if (blocked > 0.4f) lowOn = false;
                    // (his chest's a good deal lower down here)
                    top = Vector3.Lerp(top, new Vector3(-1.35f, 1.35f, chestZ + 0.75f), w); end = Vector3.Lerp(end, new Vector3(-4.2f, 0.03f, 3.1f) * size, w);
                    low = Vector3.Lerp(low, new Vector3(1.75f, 1.5f, chestZ + 0.55f), w);
                }
            }
            // hit: the bottom hand comes off, the stick off the ice, both arms out for his balance
            if (handsOff > 0f)
            {
                lowOn = false;
                top = Vector3.Lerp(top, new Vector3(-1.1f, chestY - 0.1f, chestZ + 1.0f), handsOff);
                low = Vector3.Lerp(low, new Vector3(1.5f, chestY + 0.05f, chestZ + 0.7f), handsOff);
                end = Vector3.Lerp(end, new Vector3(-0.6f, 1.5f, 5.0f) * size, handsOff);
            }
            return lowOn;
        }

        /// The blade for a pass. Making one, it draws the puck back from where it's going and sweeps it through, the blade staying
        /// low after it (off the backhand, if it's going to his stick side). Taking one, it's out where the puck will come, flat on
        /// the ice, and gives with it.
        void Passes(ref Vector3 top, ref Vector3 end, float dt)
        {
            if (goalie || official) return;
            float w = Sending(out float s, out float ang);
            if (w > 0f)
            {
                float fore = ang < 35f ? 1f : -1f; // (forehand or backhand)
                var d = Quaternion.Euler(0f, ang, 0f) * Vector3.forward;
                var mid = Quaternion.Euler(0f, ang * 0.3f, 0f) * new Vector3(fore > 0f ? 0.95f : 0.2f, 0f, 3.35f) * size;
                float back = Smooth(-0.3f, -0.12f, s), sweep = Mathf.Clamp01((s + 0.12f) / 0.26f); sweep = sweep * sweep * (2f - sweep);
                var at = mid + d * (Mathf.Lerp(-1.5f * back, 1.9f, sweep) * size);
                at.z = Mathf.Max(at.z, 0.9f * size);
                var blade = Heel(at, top, fore); blade.y += 0.4f * Smooth(0.03f, 0.18f, s);
                end = Vector3.Lerp(end, blade, w); if (w > 0.5f) cup = fore;
                top += new Vector3(-0.15f, 0f, 0.15f) * (w * Smooth(-0.1f, 0.12f, s));
            }
            bool to = soon.coming && !carrying && sinceHit > 0.8f && (act == Act.Glide || act == Act.Skate);
            if (to)
            {
                var a = transform.InverseTransformDirection(soon.comeAt); a.y = 0f;
                float r = Mathf.Clamp(Mathf.Atan2(a.x, a.z) * Mathf.Rad2Deg, -75f, 105f) * Mathf.Deg2Rad; // (behind him: as far round as he can get it)
                a = new Vector3(Mathf.Sin(r), 0f, Mathf.Cos(r)) * (3.75f * size);
                takeAt = taking <= 0f ? a : Vector3.Lerp(takeAt, a, 1f - Mathf.Exp(-dt / 0.08f)); takeDir = transform.InverseTransformDirection(soon.comeDir);
            }
            if (carrying) { gave = taking > 0f && gave > 8f ? 0f : gave + dt; } else gave = 9f;
            taking = Mathf.MoveTowards(taking, to && soon.comeIn < 0.5f ? 1f : 0f, dt / (to ? 0.28f : 0.22f));
            if (taking > 0f)
            {
                // (it gives a foot or so as it comes)
                var at = takeAt + takeDir * (1.1f * Smooth(0f, 0.09f, carrying ? gave : -1f));
                end = Vector3.Lerp(end, Heel(at, top, 1f), Smooth(0f, 1f, taking));
            }
        }

        /// Where the heel goes to have the puck in the middle of the blade, on one side of it or the other (his frame).
        static Vector3 Heel(Vector3 puck, Vector3 top, float side)
        {
            var f = puck - top; f.y = 0; f.Normalize();
            var r = new Vector3(f.z, 0f, -f.x);
            return new Vector3(puck.x, 0.03f, puck.z) - f * 0.55f + r * (0.16f * side);
        }

        /// The hands and the stick. The stick is one length and never bends: with the blade on the ice the top hand goes where
        /// that puts it (sliding down the shaft when it's in close, as a real one does); in the air the blade goes where the
        /// hands send it. If his arm can't get there, the blade gives.
        void Hands(float dt)
        {
            var top = transform.TransformPoint(Shown(P.TopX)); var low = transform.TransformPoint(Shown(P.LowX)); var end = transform.TransformPoint(Shown(P.BladeX));
            float grip = shown[(int)P.Grip], ice = floorY + 0.03f;
            end.y = Mathf.Max(end.y, ice);
            var armT = goalie ? armR : armL; var armB = goalie ? armL : armR;
            float reachT = (goalie ? reachR : reachL) * 0.98f + palm * 0.8f, reachB = (goalie ? reachL : reachR) * 0.98f + palm * 0.8f;
            bool has = stick && !Fought; // the gloves and stick come off for a fight
            Vector3 InReach(Vector3 p, Vector3 from, float r) => from + Vector3.ClampMagnitude(p - from, r);
            if (floorY < 0.1f && act != Act.Bench && act != Act.Box) { top = InBoards(top, 0.45f); low = InBoards(low, 0.45f); }
            Round(); bool clear = !goalie && !official; const float room = 0.27f; // (half a glove)
            if (clear) { Shrug(collarL, armL, top, -1f); Shrug(collarR, armR, low, 1f); top = Clear(top, room, -1f); }
            top = InReach(top, armT.position, reachT);
            var along = (end - top).normalized;
            if (has)
            {
                float held = goalie ? stickLen - 2.35f * size : 0.15f; // from the butt to the middle of the top hand (a goalie's is at the top of the paddle)
                float slack = goalie ? 0.3f : 0.9f; // how far down he can slide it
                float len = stickLen - held, onIce = 1f - Smooth(0.1f, 0.9f, end.y - ice);
                for (int i = 0; i < 5; i++)
                {
                    var d = top - end; float m = Mathf.Max(0.01f, d.magnitude), want = Mathf.Clamp(m, len - slack, len);
                    top = Vector3.Lerp(top, end + d / m * want, onIce);
                    for (int j = 0; j < (clear ? 6 : 1); j++) { if (clear) top = Clear(top, room, -1f); top = InReach(top, armT.position, reachT); }
                }
                float far = Mathf.Clamp((end - top).magnitude, len - slack, len);
                along = (end - top).normalized;
                var tip = top + along * far;
                if (onIce > 0f)
                {
                    // still on the ice, wherever that leaves it: in or out along it
                    float h = Mathf.Clamp(top.y - ice, 0f, len * 0.98f);
                    far = Mathf.Clamp(far, Mathf.Min(len, Mathf.Sqrt(h * h + 1.2f)), len);
                    float need = Mathf.Sqrt(Mathf.Max(0.01f, far * far - h * h));
                    var f = end - top; f.y = 0; f = f.sqrMagnitude > 1e-4f ? f.normalized : transform.forward;
                    var flat = top + f * need; flat.y = top.y - h;
                    tip = Vector3.Lerp(tip, flat, onIce);
                }
                tip = OffBoards(top, tip, dt);
                if (!goalie && !official) tip = OffBodies(top, tip, dt);
                along = (tip - top).normalized;
                far = Mathf.Clamp((tip - top).magnitude, len - slack, len);
                stick.position = top + along * (far - stickLen);
                stick.rotation = Quaternion.LookRotation(along, Mathf.Abs(along.y) > 0.98f ? transform.forward : Vector3.up);
                // the blade flat on the ice (a stick's lie is about 45 degrees; it's only cheated a little either side)
                float dip = Mathf.Clamp(-Mathf.Asin(Mathf.Clamp(along.y, -1f, 1f)) * Mathf.Rad2Deg, 25f, 70f);
                blade.localRotation = Quaternion.Euler(-Mathf.Lerp(45f, dip, 1f - Smooth(0.2f, 1f, blade.position.y - ice)), 0, 0);
                if (!goalie)
                {
                    // the puck, in the middle of the blade (a slap shot: lying where he'll hit it, till he does)
                    var bf = along; bf.y = 0; bf.Normalize();
                    var br = new Vector3(bf.z, 0f, -bf.x);
                    PuckSpot = blade.position + bf * 0.55f - br * (0.16f * cup);
                    if (act == Act.Slap) PuckSpot = Vector3.Lerp(PuckSpot, transform.position + Quaternion.Euler(0f, netYaw, 0f) * StrikeAt, Smooth(0.04f, 0.2f, actT)); // (set out to the side of him)
                    PuckSpot = new Vector3(PuckSpot.x, floorY + 0.08f, PuckSpot.z);
                    // the bottom hand, a comfortable way down the shaft: as far as his arm gets
                    var from = top - armB.position;
                    float bb = Vector3.Dot(from, along), cc = from.sqrMagnitude - reachB * reachB, disc = bb * bb - cc;
                    float down = Mathf.Clamp(disc > 0f ? -bb + Mathf.Sqrt(disc) : -bb, 0.5f, (1.35f + 0.95f * Smooth(0f, 1f, choke) + 0.6f * Smooth(0f, 1f, slid)) * size);
                    low = Vector3.Lerp(low, top + along * down, grip);
                    Bend(along); if (flex != 0f) low += Bends(along) * (flex * Bow((stickLen - far + down) / stickLen));
                    Chips();
                }
            }
            else grip = 0f;
            // (letting go of it: his hands go from where they had hold of it)
            float letGo = 0f;
            if (!goalie && !official) { if (has) { empty = 0f; heldL = transform.InverseTransformPoint(top); heldR = transform.InverseTransformPoint(low); } else { empty += frameDt; letGo = 1f - Smooth(0f, 0.3f, empty); top = Vector3.Lerp(top, transform.TransformPoint(heldL), letGo); low = Vector3.Lerp(low, transform.TransformPoint(heldR), letGo); } }
            if (clear) { if (!has) top = Clear(top, room, -1f); if (grip < 1f) low = Vector3.Lerp(Clear(low, room, 1f), low, grip); } // (a hand that's on nothing stays outside of him too)
            if (act == Act.Lift)
            {
                // (his hands round the Cup, one under its base and one under its neck)
                cupL = goalie ? low : top; cupR = goalie ? top : low; along = (cupR - cupL).normalized; letGo = Smooth(0.2f, 0.7f, actT); heldAlong = transform.InverseTransformDirection(along); grip = letGo;
            }
            // each glove closes on the shaft: the palm at it, the thumb side toward the blade
            if (goalie)
            {
                Arm(armR, foreR, handR, gripRestR, top, along, has ? 1f : 0f, 1f);
                // the glove open to the puck: palm to it, fingers up and out (as far as his wrist goes)
                var palmTo = Vector3.Slerp(transform.forward, (puckAt - low).normalized, Holding ? 0f : 0.5f); var fingers = Vector3.up * 0.8f - transform.right * 0.6f;
                if (covering > 0f) { float c = Smooth(0f, 1f, covering); palmTo = Vector3.Slerp(palmTo, Vector3.down, c); fingers = Vector3.Slerp(fingers, transform.forward - transform.right * 0.2f, c); }
                catchUp = Vector3.ProjectOnPlane(fingers, palmTo).normalized; catchPalm = palmTo;
                Arm(armL, foreL, handL, gripRestL, low, along, 1f, -1f);
                fingers = handL.rotation * gripRestL * Vector3.forward; palmTo = Vector3.ProjectOnPlane(palmTo, fingers).normalized;
                PuckSpot = handL.position + fingers * (palm * 0.8f) + palmTo * 0.42f; // in the pocket
            }
            else { if (has) heldAlong = transform.InverseTransformDirection(along); else if (letGo > 0f) along = transform.TransformDirection(heldAlong); Arm(armL, foreL, handL, gripRestL, top, along, has ? 1f : letGo, -1f); Arm(armR, foreR, handR, gripRestR, low, along, Mathf.Max(grip, letGo), 1f); }
            Drop();
            if (gloveless && bareHands) { float shut = act == Act.Party || act == Act.Fight && !(foe && foe.act == Act.Down) ? 1f : act == Act.Lift ? 0.5f : 0.4f; Curl(true, shut); Curl(false, act == Act.Shake ? 0.4f - 0.3f * shakeW : shut); }
        }

        /// The blade digs in just behind the puck: a little snow, thrown at the net.
        void Chips()
        {
            bool now = act == Act.Slap && actT > Strike - 0.025f;
            if (now && !dug && Spray && actT < Strike + 0.1f)
            {
                var net = Quaternion.Euler(0f, netYaw, 0f) * Vector3.forward; var at = transform.position + Quaternion.Euler(0f, netYaw, 0f) * (StrikeAt - Vector3.forward * 0.9f); var ep = new ParticleSystem.EmitParams();
                for (int i = 0; i < 12; i++)
                {
                    ep.position = at + net * Random.Range(-0.2f, 0.9f) + Vector3.up * 0.08f; ep.velocity = net * Random.Range(8f, 20f) + Vector3.up * Random.Range(1f, 5f) + Random.insideUnitSphere * 2.5f;
                    ep.startSize = Random.Range(0.08f, 0.24f); ep.startLifetime = Random.Range(0.25f, 0.55f); Spray.Emit(ep, 1);
                }
            }
            dug = now;
        }
        bool dug;

        /// How far inside the boards a place is (feet; less than nothing is through them).
        public static float Inside(Vector3 p)
        {
            const float r = 28f;
            float x = Mathf.Abs(p.x) - (ArenaBuilder.HL - r), z = Mathf.Abs(p.z) - (ArenaBuilder.HW - r);
            return r - (x > 0f && z > 0f ? Mathf.Sqrt(x * x + z * z) : Mathf.Max(x, z));
        }

        /// A place kept at least this far inside the boards.
        public static Vector3 InBoards(Vector3 p, float by)
        {
            float d = by - Inside(p);
            if (d <= 0f || d > 4f) return p;
            const float e = 0.05f;
            var g = new Vector3(Inside(p + Vector3.right * e) - Inside(p - Vector3.right * e), 0f, Inside(p + Vector3.forward * e) - Inside(p - Vector3.forward * e));
            return p + g.normalized * d;
        }

        /// The stick swung round, along the boards, when it would go through them: the way it's already turned, or else
        /// whichever way is shorter.
        Vector3 OffBoards(Vector3 top, Vector3 tip, float dt)
        {
            float want = 0f;
            var d = tip - top; var f = new Vector3(d.x, 0, d.z); float m = f.magnitude;
            if (m > 0.3f && floorY < 0.1f && act != Act.Bench && act != Act.Box && Inside(top) > 0f)
            {
                var reach = f / m * (m + 1.05f); // to the toe of the blade
                bool Clear(float a) => Inside(top + Quaternion.AngleAxis(a, Vector3.up) * reach) > 0.15f;
                float Turn(float side)
                {
                    float a = 0f;
                    while (a < 150f && !Clear(a * side)) a += 10f;
                    if (a <= 0f || a >= 150f) return a;
                    float lo = a - 10f, hi = a;
                    for (int i = 0; i < 6; i++) { float mid = (lo + hi) / 2f; if (Clear(mid * side)) hi = mid; else lo = mid; }
                    return hi;
                }
                if (!Clear(0f))
                {
                    if (Mathf.Abs(boardTurn) > 4f) want = Turn(Mathf.Sign(boardTurn)) * Mathf.Sign(boardTurn);
                    else { float r = Turn(1f), l = Turn(-1f); want = r <= l + 15f ? r : -l; } // (to his forehand if there's little in it)
                }
            }
            boardTurn = headInit && dt > 0f ? Mathf.MoveTowards(boardTurn, want, 500f * dt) : want;
            return Mathf.Abs(boardTurn) < 0.01f ? tip : top + Quaternion.AngleAxis(boardTurn, Vector3.up) * d;
        }

        /// The closest two straight pieces come to each other.
        static float Gap(Vector3 a, Vector3 b, Vector3 c, Vector3 d)
        {
            var u = b - a; var v = d - c; var w = a - c;
            float A = Vector3.Dot(u, u), B = Vector3.Dot(u, v), C = Vector3.Dot(v, v), D = Vector3.Dot(u, w), E = Vector3.Dot(v, w), den = A * C - B * B;
            float s = den > 1e-5f ? Mathf.Clamp01((B * E - C * D) / den) : 0f;
            float t = C > 1e-5f ? Mathf.Clamp01((B * s + E) / C) : 0f;
            s = A > 1e-5f ? Mathf.Clamp01((B * t - D) / A) : 0f;
            return (w + u * s - v * t).magnitude;
        }

        /// How clear of this man a stick is (less than nothing: it's through him).
        float Clear(Vector3 a, Vector3 b) => Mathf.Min(
            Mathf.Min(Gap(a, b, pelvis.position, spine3.position) - 0.5f, Gap(a, b, spine3.position, head.position) - 0.36f),
            Mathf.Min(Gap(a, b, thighL.position, footL.position), Gap(a, b, thighR.position, footR.position)) - 0.32f);

        /// The stick swung round when it would go through another man: to whichever side of him is nearer, and kept there.
        Vector3 OffBodies(Vector3 top, Vector3 tip, float dt)
        {
            float want = 0f; var d = tip - top;
            if (near.Count > 0 && floorY < 0.1f && act != Act.Bench && act != Act.Box && act != Act.Fight && !Scrumming && act != Act.Faceoff && act != Act.Celebrate && !Rite)
            {
                // (a man shooting, passing or poking has somewhere to put it: only a little)
                float most = act == Act.Shoot || act == Act.Backhand || act == Act.Slap || act == Act.Tip || act == Act.Poke || Sending(out _, out _) > 0.3f ? 24f : 72f;
                float Room(float a)
                {
                    var e = Quaternion.AngleAxis(a, Vector3.up) * d; float r = 9f; var from = top + e * 0.1f; var to = top + e;
                    foreach (var o in near) if (o is ModelSkater m && m && m.gameObject.activeSelf && !m.goalie) r = Mathf.Min(r, m.Clear(from, to));
                    r = Mathf.Min(r, Clear(from, to) + 0.1f); // (nor through himself, nor round behind him)
                    r = Mathf.Min(r, 0.5f * (transform.InverseTransformPoint(to).z - 0.7f));
                    if (a != 0f) { var f = new Vector3(e.x, 0f, e.z); if (Inside(top + f + f.normalized * 1.05f) < 0.1f) r = Mathf.Min(r, -0.5f); }
                    return r;
                }
                float now = Room(0f);
                if (now < 0f)
                {
                    float best = -99f, side = Mathf.Abs(bodyTurn) > 3f ? Mathf.Sign(bodyTurn) : 0f;
                    for (int s = -1; s <= 1; s += 2)
                        for (float a = 8f; a <= most; a += 8f)
                        {
                            float r = Room(a * s), score = Mathf.Min(r, 0f) * 100f - a - (side != 0f && s != side ? 30f : 0f);
                            if (score > best) { best = score; want = a * s; }
                            if (r >= 0f) break;
                        }
                    if (best <= now * 100f) want = 0f; // (nowhere better)
                }
            }
            bodyTurn = headInit && dt > 0f ? Mathf.MoveTowards(bodyTurn, Mathf.Lerp(bodyTurn, want, 1f - Mathf.Exp(-dt / 0.06f)), 420f * dt) : want;
            return Mathf.Abs(bodyTurn) < 0.05f ? tip : top + Quaternion.AngleAxis(bodyTurn, Vector3.up) * d;
        }

        // How big round he is, hips to collar (off the jersey he's wearing): what his own arms have to stay outside of.
        struct Girth { public Transform bone; public Quaternion turn; public float wide, front, back; }
        Transform collarL, collarR;
        /// A shoulder goes with a hand that reaches out in front of him or across him (a collarbone's worth: it's what keeps his arm off his chest).
        void Shrug(Transform collar, Transform arm, Vector3 at, float side)
        {
            if (!collar) return; Vector3 to = Quaternion.Inverse(trunkTurn[trunk.Length - 2]) * (at - arm.position);
            float across = Smooth(-0.2f, 0.9f, -side * to.x) * Smooth(0f, 0.6f, to.z), far = Smooth(1.1f, 1.7f, to.magnitude) * Smooth(0.2f, 1f, to.z), high = Smooth(0.1f, 1f, to.y);
            var up = trunkTurn[trunk.Length - 2] * Vector3.up; var fwd = trunkTurn[trunk.Length - 2] * Vector3.forward;
            collar.rotation = Quaternion.AngleAxis(-side * 30f * Mathf.Max(across, far * 0.6f), up) * Quaternion.AngleAxis(side * 18f * high, fwd) * collar.rotation;
        }
        Girth[] trunk; Vector3[] trunkAt; Quaternion[] trunkTurn;
        /// Where his trunk is this moment (once a frame, before his arms are done).
        void Round()
        {
            if (trunk == null || trunk.Length < 2) return; int n = trunk.Length; if (trunkAt == null) { trunkAt = new Vector3[n + 1]; trunkTurn = new Quaternion[n]; }
            for (int i = 0; i < n; i++) { trunkAt[i] = trunk[i].bone.position; trunkTurn[i] = trunk[i].bone.rotation * trunk[i].turn; } trunkAt[n] = neck.position + (neck.position - spine3.position).normalized * 0.15f;
        }
        public float Inside(Vector3 p, float r, out Vector3 way) { Round(); return Deep(p, r, out way); }
        void Trunk(SkinnedMeshRenderer smr, Mesh mesh)
        {
            var v = mesh.vertices; var bw = mesh.boneWeights; var names = smr.bones.Select(b => b ? b.name : "").ToArray(); var made = new List<Girth>();
            var pts = new List<Vector3>();
            for (int i = 0; i < v.Length; i++) { string b = names[bw[i].boneIndex0]; if (b == "pelvis" || b.StartsWith("spine")) pts.Add(transform.InverseTransformPoint(smr.transform.TransformPoint(v[i]))); }
            foreach (var b in new[] { pelvis, spine1, spine2, spine3, neck })
            {
                if (!b) continue; var c = transform.InverseTransformPoint(b.position); var g = new Girth { bone = b, turn = Quaternion.Inverse(b.rotation) * transform.rotation };
                foreach (var p in pts) if (Mathf.Abs(p.y - c.y) < 0.2f) { g.wide = Mathf.Max(g.wide, Mathf.Abs(p.x - c.x)); g.front = Mathf.Max(g.front, p.z - c.z); g.back = Mathf.Max(g.back, c.z - p.z); }
                made.Add(g);
            }
            trunk = made.ToArray();
        }
        /// How far inside his own body a point is (feet; nothing outside it), and the way out, given `r` of room round it.
        float Deep(Vector3 p, float r, out Vector3 way)
        {
            way = Vector3.zero; if (!Slice(p, r, out var q, out var turn, out float x, out float front, out float back)) return 0f;
            float z = q.z > 0f ? front : back;
            float rho = Mathf.Sqrt(q.x * q.x / (x * x) + q.z * q.z / (z * z)); if (rho >= 1f) return 0f;
            way = turn * new Vector3(q.x / (x * x), 0f, q.z / (z * z) + 0.02f).normalized;
            return (1f - rho) * Mathf.Min(x, z);
        }
        /// Him cut across at the height of a point: where the point is from the middle of him, and how far out he goes each way.
        bool Slice(Vector3 p, float r, out Vector3 q, out Quaternion turn, out float x, out float front, out float back)
        {
            q = Vector3.zero; turn = Quaternion.identity; x = front = back = 1f; if (trunkAt == null) return false;
            int at = 0; float u = 0f, best = float.MaxValue; int last = trunk.Length; // (the last stretch: the top of his spine to his neck)
            for (int i = 0; i < last; i++)
            {
                Vector3 a = trunkAt[i], d = trunkAt[i + 1] - a; float w = Vector3.Dot(p - a, d) / d.sqrMagnitude;
                if (i == 0 && w < -0.3f || i == last - 1 && w > 1f) continue;
                w = Mathf.Clamp01(w); float far = (p - a - d * w).sqrMagnitude; if (far < best) { best = far; at = i; u = w; }
            }
            if (best == float.MaxValue) return false;
            Girth lo = trunk[at], hi = trunk[Mathf.Min(at + 1, last - 1)]; var mid = Vector3.Lerp(trunkAt[at], trunkAt[at + 1], u);
            turn = Quaternion.Slerp(trunkTurn[at], trunkTurn[Mathf.Min(at + 1, last - 1)], u); q = Quaternion.Inverse(turn) * (p - mid); q.y = 0f;
            x = Mathf.Lerp(lo.wide, hi.wide, u) + r; front = Mathf.Lerp(lo.front, hi.front, u) + r; back = Mathf.Lerp(lo.back, hi.back, u) + r; return true;
        }
        /// A hand's place, outside of him: brought out in front, never round the side or the back.
        Vector3 Clear(Vector3 p, float r, float side)
        {
            if (!Slice(p, r, out var q, out var turn, out float x, out float front, out float back)) return p;
            // (and not past the middle of him to the other side, but as far as it's out ahead of him)
            float over = -side * q.x - (0.45f + 1.6f * Mathf.Max(0f, q.z - 0.8f * front)); if (over > 0f && q.z > -back) { p += turn * new Vector3(side * over, 0f, 0f); q.x += side * over; }
            if (Mathf.Abs(q.x) >= x || q.z < -back) return p;
            float z = front * Mathf.Sqrt(1f - q.x * q.x / (x * x)); return q.z >= z ? p : p + turn * new Vector3(0f, 0f, z - q.z);
        }
        public string Girths => string.Join(" ", trunk.Select(g => g.bone.name + " w" + g.wide.ToString("0.00") + " f" + g.front.ToString("0.00") + " b" + g.back.ToString("0.00") + " y" + transform.InverseTransformPoint(g.bone.position).y.ToString("0.00"))) + " | palm " + palm.ToString("0.00") + " reach " + reachL.ToString("0.00") + " shoulder x " + transform.InverseTransformPoint(armR.position).x.ToString("0.00");

        /// An arm to a palm's place, the hand turned round the shaft (as much as `grip`); the elbow out, down and back.
        void Arm(Transform upper, Transform fore, Transform hand, Quaternion axes, Vector3 at, Vector3 shaft, float grip, float side)
        {
            // a hand going up past his shoulder goes round the front of it: through it, the arm would have to turn inside out
            at += transform.forward * (1.6f * Mathf.Max(0f, 1.3f * size - Vector3.Distance(at, upper.position)));
            float high = Smooth(-1f, 1f, at.y - upper.position.y);
            var pole = upper.position + transform.right * (2.6f * side) - Vector3.up * Mathf.Lerp(1.4f, 0.2f, high) - transform.forward * Mathf.Lerp(1.8f, 0.3f, high);
            if (guard > 0f && !goalie) { bool own = side > 0f != Lefty; pole = Vector3.Lerp(pole, upper.position + transform.right * (0.9f * side) - Vector3.up * 2.5f + transform.forward * 0.1f, Smooth(0f, 1f, guard) * (own && swingAt == 1 ? 1f - Mathf.Max(Cock, Thrown) : 1f)); } // (elbows in under his fists; out for one that comes round the side)
            if (cheerW > 0f && !goalie) pole = Vector3.Lerp(pole, upper.position + transform.right * (1.7f * side) - Vector3.up * 1.7f + transform.forward * 0.7f, Smooth(0f, 1f, cheerW)); // (arms anywhere from his waist to over his head: the elbow down and out, so it can't turn over)
            if (choke > 0f && upper == armL) pole = Vector3.Lerp(pole, upper.position - transform.right * 2.6f + Vector3.up * 1.5f + transform.forward * 0.5f, Smooth(0f, 1f, choke)); // (over a faceoff: his top elbow up and out)
            {
                // (in a crush of men the hands go everywhere: the elbow comes round after them, it doesn't jump from one side to the other)
                int a = upper == armL ? 0 : 1; var to = (at - upper.position).normalized; var want = Vector3.ProjectOnPlane(pole - upper.position, to).normalized;
                if ((cheerW > 0f || guard > 0f) && elbows[a].sqrMagnitude > 0.1f && want.sqrMagnitude > 0.1f)
                {
                    var was = Vector3.ProjectOnPlane(transform.TransformDirection(elbows[a]), to).normalized;
                    if (was.sqrMagnitude > 0.1f) { want = Quaternion.AngleAxis(Mathf.Clamp(Vector3.SignedAngle(was, want, to), -(guard > 0f ? 900f : 540f) * frameDt, (guard > 0f ? 900f : 540f) * frameDt), to) * was; pole = upper.position + want * 2.6f; }
                }
                elbows[a] = transform.InverseTransformDirection(want);
            }
            if (trunkAt != null) { Hold(upper, fore, hand, axes, at, shaft, grip, side, pole); return; }
            ArmIK(upper, fore, hand, at, pole);
            for (int i = 0; i < 2; i++)
            {
                var straight = hand.rotation;
                // (across the shaft the way his forearm comes to it, but always from outside in: it can't flip over)
                var fingers = (hand.position - fore.position).normalized * 0.6f + transform.right * -side + transform.forward * 0.4f;
                if (goalie) fingers = transform.right * 0.7f - Vector3.up * 0.5f + transform.forward * 0.3f; // (the back of the hand, and the blocker on it, to the front)
                var across = fingers - shaft * Vector3.Dot(fingers, shaft);
                var turned = across.sqrMagnitude > 0.01f ? Quaternion.LookRotation(across, shaft) * Quaternion.Inverse(axes) : straight;
                var rot = Quaternion.Slerp(straight, turned, grip);
                var wrist = at - rot * axes * Vector3.forward * palm;
                ArmIK(upper, fore, hand, wrist, pole);
                hand.rotation = rot;
            }
        }

        Vector3 catchUp, catchPalm; // (a goalie's glove: where he'd have the fingers and the palm)
        readonly bool[] held = new bool[2]; readonly float[] wrung = new float[2]; readonly Vector3[] crook = new Vector3[2]; readonly Quaternion[] wristWas = new Quaternion[2], foreWas = new Quaternion[2], upperWas = new Quaternion[2];
        /// A hand on the stick. The hand has to be where it is; the elbow is free to go round the line from his shoulder to it, and
        /// goes where a man's does: clear of his body, with his wrist as near straight as the shaft lets it be, his forearm not wrung.
        void Hold(Transform upper, Transform fore, Transform hand, Quaternion axes, Vector3 at, Vector3 shaft, float grip, float side, Vector3 pole)
        {
            Vector3 sh = upper.position; float l1 = (fore.position - sh).magnitude, l2 = (hand.position - fore.position).magnitude; int a = upper == armL ? 0 : 1;
            var line = (at - sh).normalized; var usual = Vector3.ProjectOnPlane(pole - sh, line); if (usual.sqrMagnitude < 1e-4f) usual = Vector3.ProjectOnPlane(Vector3.down, line); usual.Normalize();
            var inward = transform.right * -side * 0.3f + transform.forward * 0.15f;
            // which way his fingers go: on past his wrist, as near as a hand closed on the shaft can (it can sit a little skew on it)
            bool catching = goalie && a == 0, blocking = goalie && a == 1 && grip > 0.5f; var face = (transform.forward + Vector3.up * 0.12f).normalized; float reach = official ? 0f : palm; // (an official's is his wrist's place)
            Vector3 Fingers(Vector3 d) {
                if (catching) return Vector3.RotateTowards(d, catchUp, 62f * Mathf.Deg2Rad, 0f);
                // (a blocker's face is to the shooter: the hand lies flat behind it, and he holds the paddle on a slant to have it so)
                if (blocking) { var flat = Vector3.ProjectOnPlane(d - Vector3.up * 0.2f, face); flat -= shaft * (Vector3.Dot(flat, shaft) * 0.35f); flat = Vector3.ProjectOnPlane(flat, face); return flat.sqrMagnitude > 1e-4f ? Vector3.RotateTowards(d, flat.normalized, 60f * Mathf.Deg2Rad, 0f) : d; }
                var f = d + inward; f -= shaft * Vector3.Dot(f, shaft); f = f.sqrMagnitude > 1e-5f ? f.normalized : transform.forward; return (f + shaft * Mathf.Clamp(Vector3.Dot(d, shaft), -0.45f, 0.45f)).normalized; }
            void Bent(float deg, out Vector3 elbow, out Vector3 wrist, out Vector3 d, out Vector3 f)
            {
                var out_ = Quaternion.AngleAxis(deg, line) * usual; d = (at - (sh + line * (l1 * 0.6f) + out_ * (l1 * 0.6f))).normalized; f = Fingers(d); elbow = wrist = sh;
                for (int i = 0; i < 2; i++)
                {
                    wrist = at - f * reach; var to = wrist - sh; float m = Mathf.Clamp(to.magnitude, Mathf.Abs(l1 - l2) + 0.15f, (l1 + l2) * 0.995f); to.Normalize();
                    float cos = Mathf.Clamp((l1 * l1 + m * m - l2 * l2) / (2f * l1 * m), -1f, 1f); var o = Vector3.ProjectOnPlane(out_, to).normalized;
                    elbow = sh + to * (l1 * cos) + o * (l1 * Mathf.Sqrt(1f - cos * cos)); d = (wrist - elbow).normalized; f = Fingers(d);
                }
            }
            Vector3 hung = fore.position - sh, bends = Vector3.Cross(hung, hand.position - fore.position).normalized; // (his arm as it hangs: which way it bends)
            float Cost(float deg)
            {
                Bent(deg, out var e, out var w, out var d, out var f);
                float bend = Mathf.Max(0f, Vector3.Angle(d, f) - 15f) / 40f, c = bend * bend * grip;
                if (catching) { float off = Vector3.Angle(f, catchUp) / 60f; c += off * off; }
                else if (blocking) { float off = (90f - Vector3.Angle(f, face)) / 35f; c += off * off; }
                float i1 = Deep(e, 0.24f, out _), i2 = Deep(Vector3.Lerp(e, w, 0.5f), 0.22f, out _); c += (i1 * i1 + i2 * i2) * 80f;
                var thumb = Vector3.ProjectOnPlane(shaft, d); var easy = Vector3.ProjectOnPlane(sh - e, d);
                if (!catching && !blocking && thumb.sqrMagnitude > 0.05f && easy.sqrMagnitude > 0.01f) { float over = Mathf.Max(0f, Vector3.Angle(thumb, easy) - 75f) / 45f; c += over * over * 1.6f * grip; }
                // (nor his upper arm turned in its shoulder more than it goes)
                float rolled = Mathf.Max(0f, Vector3.Angle(Quaternion.FromToRotation(hung, e - sh) * bends, Vector3.Cross(e - sh, w - e)) - 45f) / 45f; c += rolled * rolled * (official ? 0f : 0.7f);
                float high = Mathf.Max(0f, e.y - Mathf.Max(sh.y, w.y) + 0.1f); c += high * high * 3f;
                return c + deg * deg * (official ? 0.0002f : 0.00004f);
            }
            // (where his elbow was a moment ago, as a turn from the usual place for it)
            var last = Vector3.ProjectOnPlane(transform.TransformDirection(crook[a]), line); bool known = held[a] && frameDt > 0f && last.sqrMagnitude > 0.04f; float was = known ? Vector3.SignedAngle(usual, last, line) : 0f;
            float best = 0f, least = float.MaxValue; const float step = 20f;
            for (int i = -6; i <= 6; i++) { float c = Cost(i * step) + (known ? Mathf.Abs(Mathf.DeltaAngle(i * step, was)) * 0.0014f : 0f); if (c < least) { least = c; best = i * step; } }
            { float c0 = Cost(best - step), c1 = Cost(best), c2 = Cost(best + step), den = c0 - 2f * c1 + c2; if (den > 1e-5f) best += Mathf.Clamp(0.5f * (c0 - c2) / den, -0.5f, 0.5f) * step; }
            if (known) best = was + Mathf.Clamp(Mathf.DeltaAngle(was, best) * (1f - Mathf.Exp(-frameDt / 0.045f)), -900f * frameDt, 900f * frameDt);
            crook[a] = transform.InverseTransformDirection(Quaternion.AngleAxis(best, line) * usual);
            Bent(best, out var elbow, out var wrist, out var dir, out var fingers);
            ArmIK(upper, fore, hand, wrist, elbow);
            var straight = hand.rotation; var up = catching ? Vector3.Cross(fingers, catchPalm).normalized : blocking ? Vector3.Cross(fingers, face).normalized : Vector3.ProjectOnPlane(shaft, fingers).normalized;
            var rot = Quaternion.Slerp(straight, Quaternion.LookRotation(fingers, up) * Quaternion.Inverse(axes), grip);
            // his forearm turns with his hand (half of it: the rest is at the wrist), or the cuff wrings
            var q = rot * Quaternion.Inverse(straight); float twist = 2f * Mathf.Atan2(Vector3.Dot(new Vector3(q.x, q.y, q.z), dir), q.w) * Mathf.Rad2Deg; twist = 50f * Mathf.Sin(twist * Mathf.Deg2Rad); if (held[a] && frameDt > 0f) twist = Mathf.MoveTowards(wrung[a], twist, 600f * frameDt); wrung[a] = twist; // (as far as a forearm goes, and no jump from all the way one way to all the way the other)
            fore.rotation = Quaternion.AngleAxis(twist, dir) * fore.rotation; hand.rotation = rot;
            if (held[a] && frameDt > 0f)
            {
                upper.localRotation = Quaternion.RotateTowards(upperWas[a], upper.localRotation, 2400f * frameDt); fore.localRotation = Quaternion.RotateTowards(foreWas[a], fore.localRotation, 2400f * frameDt); hand.rotation = rot;
            }
            if (held[a] && frameDt > 0f) hand.localRotation = Quaternion.RotateTowards(wristWas[a], hand.localRotation, 1600f * frameDt); // (a wrist turns only so fast)
            wristWas[a] = hand.localRotation; held[a] = true; foreWas[a] = fore.localRotation; upperWas[a] = upper.localRotation;
        }

        void Officials(float k, float dt)
        {
            // the puck in his right hand: held out over the dot for a faceoff, then he lets it go
            var at = transform.InverseTransformPoint(puckAt); float flat = new Vector2(at.x, at.z).magnitude;
            bool has = at.y > (act == Act.Faceoff ? 2.55f : 3f) && at.y < 3.4f && flat < 3.2f && (act == Act.Faceoff || flat < 1.5f);
            Holding = has;
            holdsOut = Mathf.MoveTowards(holdsOut, act == Act.Faceoff ? 1f : 0f, dt * 2.6f); inHand = Mathf.MoveTowards(inHand, has ? 1f : 0f, dt * 4f);
            float over = Smooth(0f, 1f, holdsOut), c = Smooth(0f, 1f, inHand), e = Smooth(0f, 1f, easy) * (1f - over) * (1f - Smooth(0f, 0.4f, striding)), back = Smooth(0f, 1f, backBlend) * Smooth(3f, 9f, speed);
            float stop = Mathf.MoveTowards(stopArms, stopTimer > 0f ? 1f : 0f, dt * 5f); stopArms = stop;
            bool part = act == Act.Part, sig = Signalling || part; signed_ = Mathf.MoveTowards(signed_, sig ? 1f : 0f, sig ? 1f : dt / 0.4f);
            Round();
            for (int i = 0; i < 2; i++)
            {
                float s = i == 0 ? -1f : 1f; Transform arm = i == 0 ? armL : armR, fore = i == 0 ? foreL : foreR, hand = i == 0 ? handL : handR, calf = i == 0 ? calfL : calfR;
                float len = Vector3.Distance(arm.position, fore.position) + Vector3.Distance(fore.position, hand.position);
                var sh = transform.InverseTransformPoint(arm.position); var hip = transform.InverseTransformPoint(pelvis.position);
                // hanging, a little bent; skating, the elbows come up and they swing, each with the other leg
                float sw = Mathf.Sin(phase) * s, w = striding;
                var at_ = sh + new Vector3(s * 0.2f, -0.9f, 0.2f) * len;
                at_ = Vector3.Lerp(at_, sh + new Vector3(s * (0.16f - 0.16f * sw), -0.72f + 0.1f * sw, 0.24f + (0.3f + 0.22f * k) * sw) * len, w * (1f - back));
                at_ = Vector3.Lerp(at_, sh + new Vector3(s * 0.42f, -0.7f, 0.36f + 0.05f * sw) * len, Mathf.Max(back, stop));
                var pole = new Vector3(s * 1.2f, -0.6f, -2.5f);
                if (e > 0f)
                {
                    var to = rest_ == 0 ? hip + new Vector3(s * 0.66f, 0.42f, 0.12f) : rest_ == 1 ? hip + new Vector3(s * 0.16f, 0.12f, -0.72f) : transform.InverseTransformPoint(calf.position) + new Vector3(s * 0.05f, 0.32f, 0.34f);
                    at_ = Vector3.Lerp(at_, to, e); if (rest_ == 1) at_.x += s * 0.5f * Mathf.Sin(Mathf.PI * e); // (round his hips, not through them)
                    pole = Vector3.Lerp(pole, rest_ == 2 ? new Vector3(s * 2.5f, 0f, 0.2f) : new Vector3(s * 3f, 0f, -1.6f), e);
                }
                if (i == 0) at_ = Vector3.Lerp(at_, new Vector3(-0.35f, 3.0f, -0.85f), over); // (dropping it: this one behind his back)
                else { at_ = Vector3.Lerp(at_, new Vector3(0.95f, 2.75f, 0.75f + 0.2f * sw * w), c * (1f - over)); at_ = Vector3.Lerp(at_, new Vector3(0.12f, 2.95f, 2.35f), over); pole.y -= over; }
                float fist = Mathf.Lerp(Mathf.Lerp(0.3f, 0.6f, w), rest_ == 2 ? 0.15f : 0.55f, e);
                if (signed_ > 0f)
                {
                    // a signal: the arm swings round to it from wherever it was, and back the same way
                    var free = (at_ - sh) / len; if (!signOn[i]) { signOn[i] = true; signAt[i] = free; signPole[i] = pole; }
                    if (sig && (part ? HandsOn(s, sh, len, out var to, out var out_, out float grip) : Sign(s, actT, sh, len, calf, out to, out out_, out grip)))
                    {
                        // (a long way round, from one signal straight to another: by way of the front of him, not past his neck)
                        to = Vector3.Slerp(to, new Vector3(s * 0.4f, 0.1f, 0.9f), Smooth(45f, 130f, Vector3.Angle(signAt[i], to)));
                        float ease = 1f - Mathf.Exp(-13f * dt), turn = Mathf.Min(Vector3.Angle(signAt[i], to) * ease, 620f * dt);
                        signAt[i] = Vector3.RotateTowards(signAt[i].normalized, to.normalized, turn * Mathf.Deg2Rad, 0f) * Mathf.Lerp(signAt[i].magnitude, to.magnitude, ease);
                        signPole[i] = Vector3.Lerp(signPole[i], out_, ease); signGrip[i] = Mathf.Lerp(signGrip[i], grip, ease);
                    }
                    else if (sig) { signAt[i] = Vector3.Slerp(signAt[i], free, 1f - Mathf.Exp(-9f * dt)); signPole[i] = Vector3.Lerp(signPole[i], pole, 1f - Mathf.Exp(-9f * dt)); signGrip[i] = fist; }
                    float on = Smooth(0f, 1f, signed_);
                    // (down again by way of the front of him and out to this side, the more so the further it has to come)
                    float apart = Vector3.Angle(free, signAt[i]); var by = (free.normalized + signAt[i].normalized + new Vector3(s * 0.6f, 0f, 0.9f) * (apart / 80f)).normalized * ((free.magnitude + signAt[i].magnitude) * 0.5f);
                    at_ = sh + Vector3.Slerp(Vector3.Slerp(free, by, on), Vector3.Slerp(by, signAt[i], on), on) * len; pole = Vector3.Lerp(pole, signPole[i], on); fist = Mathf.Lerp(fist, signGrip[i], on);
                }
                else signOn[i] = false;
                // (round the outside of him, not through him)
                var there = transform.TransformPoint(at_); for (int j = 0; j < 4; j++) { float deep = Deep(there, 0.16f, out var way); if (deep < 0.004f) break; there += way * deep; }
                Hold(arm, fore, hand, i == 0 ? gripRestL : gripRestR, there, transform.right, 0f, s, arm.position + transform.rotation * pole);
                Curl(i == 0, fist);
            }
            PuckSpot = handR.position + (handR.position - foreR.position).normalized * 0.32f - Vector3.up * 0.06f;
        }

        /// Getting in between two men: a hand on whoever's nearest on this side (the chest of one in front of him).
        bool HandsOn(float s, Vector3 sh, float len, out Vector3 to, out Vector3 pole, out float grip)
        {
            to = new Vector3(s * 0.35f, -0.15f, 0.75f); pole = new Vector3(s * 1.8f, -1.6f, -0.6f); grip = 0.12f; float best = 1e9f;
            foreach (var o in near) if (o is ModelSkater m && m && m.gameObject.activeSelf && !m.official && !m.goalie && m.spine3)
                {
                    var p = transform.InverseTransformPoint(m.spine3.position); if (p.z < -0.6f) continue;
                    var flat = new Vector3(p.x, 0f, p.z); p -= flat.normalized * 0.55f; p.y -= 0.15f; var d = p - sh; float score = d.magnitude + 1.5f * Mathf.Max(0f, -s * p.x);
                    if (score < best) { best = score; to = Vector3.ClampMagnitude(d / len, 0.95f); }
                }
            return true;
        }
        bool Signalling => official && act >= Act.SigGoal && act <= Act.SigBox;
        float signed_; readonly bool[] signOn = new bool[2]; readonly Vector3[] signAt = new Vector3[2], signPole = new Vector3[2]; readonly float[] signGrip = new float[2];
        /// The rulebook's signals: where this hand goes, from his shoulder, in lengths of his arm (x to his right), which way the elbow
        /// points and how closed the hand is. False: this arm has no part in it. `s` is -1 for the left arm.
        bool Sign(float s, float t, Vector3 sh, float len, Transform calf, out Vector3 to, out Vector3 pole, out float grip)
        {
            bool r = s > 0f; float beat = 0.5f + 0.5f * Mathf.Sin(t * Mathf.PI * 2f * 1.5f);
            to = Vector3.zero; pole = new Vector3(s * 2.2f, -2f, -0.3f); grip = 0.9f;
            switch (act)
            {
                case Act.SigArm: if (!r) return false; to = new Vector3(0.12f, 0.97f, 0.08f); pole = new Vector3(2f, 0f, -1.5f); grip = 0.08f; return true;
                case Act.SigGoal: if (!r) return false; to = new Vector3(-0.06f, -0.14f, 0.97f); pole = new Vector3(1.2f, -2f, 0f); grip = 0.1f; return true;
                case Act.SigOffside: if (!r) return false; to = new Vector3(-0.05f, 0.0f, 0.985f); pole = new Vector3(1.2f, -2f, 0f); grip = 0.08f; return true;
                case Act.SigBox: if (!r) { to = new Vector3(-0.12f, -0.62f, 0.02f); pole = new Vector3(-3f, 0f, -1.6f); grip = 0.5f; return true; } to = new Vector3(0.05f, -0.1f, 0.96f); pole = new Vector3(1.2f, -2f, 0f); grip = 0.1f; return true;
                case Act.SigIcing: to = r ? new Vector3(-0.5f, -0.36f, 0.5f) : new Vector3(0.48f, -0.46f, 0.38f); grip = 0.4f; return true;
                case Act.SigWashout: { float u = Smooth(0f, 0.42f, Mathf.Repeat(t, 1.05f)) * (1f - Smooth(0.75f, 1.05f, Mathf.Repeat(t, 1.05f))); to = Vector3.Slerp(new Vector3(-s * 0.18f, -0.3f, 0.72f), new Vector3(s * 0.95f, -0.12f, 0.12f), u); pole = new Vector3(s * 1.5f, -2f, -1f); grip = 0.05f; return true; }
                case Act.SigTrip: if (!r) return false; { var k = transform.InverseTransformPoint(calf.position) + new Vector3(0.38f, -0.55f, -0.45f + 0.95f * beat); to = (k - sh) / len; to = Vector3.ClampMagnitude(to, 0.98f); pole = new Vector3(2f, 0f, -2f); grip = 0.05f; return true; }
                case Act.SigHook: to = new Vector3(-s * 0.05f, -0.42f + 0.05f * beat, 0.35f + 0.42f * beat); return true;
                case Act.SigSlash: to = r ? new Vector3(-0.24f, -0.27f + 0.42f * beat, 0.52f) : new Vector3(0.36f, -0.42f, 0.62f); grip = r ? 0.05f : 0.8f; return true;
                case Act.SigHigh: to = r ? new Vector3(-0.02f, 0.4f, 0.5f) : new Vector3(0.56f, 0.18f, 0.5f); return true;
                case Act.SigHold: to = r ? new Vector3(-0.24f, -0.3f, 0.5f) : new Vector3(0.4f, -0.2f, 0.58f); return true;
                case Act.SigInterfere: to = r ? new Vector3(-0.46f, 0.0f, 0.52f) : new Vector3(0.46f, 0.0f, 0.42f); return true;
                case Act.SigRough: if (!r) return false; to = new Vector3(0.22f, -0.04f, 0.42f + 0.54f * beat); return true;
                case Act.SigCross: to = new Vector3(-s * 0.12f, -0.2f, 0.4f + 0.54f * beat); return true;
                case Act.SigBoard: to = r ? new Vector3(-0.2f + 0.4f * beat, -0.26f, 0.56f) : new Vector3(0.34f, -0.28f, 0.52f); grip = r ? 1f : 0.1f; return true;
                case Act.SigElbow: to = r ? new Vector3(-0.56f, -0.42f - 0.08f * beat, 0.34f + 0.12f * beat) : new Vector3(0.42f, -0.3f, 0.5f); grip = r ? 0.2f : 0.9f; return true;
            }
            return false;
        }

        /// An official's bare hands: the fingers half closed (0 flat, 1 a fist).
        void Curl(bool left, float how)
        {
            var f = left ? fingersL : fingersR;
            if (f == null) { f = new Transform[13]; int n = 0; string s = left ? "_l" : "_r"; var hand = left ? handL : handR; foreach (var name in new[] { "index", "middle", "ring", "pinky" }) for (int j = 1; j <= 3; j++) f[n++] = Under(hand, $"{name}_0{j}{s}"); var th_ = new[] { Under(hand, "thumb_01" + s), Under(hand, "thumb_02" + s), Under(hand, "thumb_03" + s) }; f[12] = th_[0]; if (left) { fingersL = f; thumbL = th_; } else { fingersR = f; thumbR = th_; } }
            if (!f[0] || !f[1] || !f[9]) return;
            // (from how they hang in the model, whatever they did last time)
            var hang = left ? hangL : hangR; if (hang == null) { hang = f.Concat(new[] { (left ? thumbL : thumbR)[1] }).Select(x => x ? x.localRotation : Quaternion.identity).ToArray(); if (left) hangL = hang; else hangR = hang; }
            for (int i = 0; i < 13; i++) if (f[i]) f[i].localRotation = hang[i];
            if ((left ? thumbL : thumbR)[1]) (left ? thumbL : thumbR)[1].localRotation = hang[13];
            // the fingers come together and close on the palm, each on its own hinges; then the thumb folds over them
            var along = (f[4].position - f[3].position).normalized; var to = Vector3.ProjectOnPlane(f[9].position - f[0].position, along).normalized; var palmTo = Vector3.Cross(left ? -to : to, along);
            for (int k = 0; k < 12; k += 3)
            {
                if (!f[k] || !f[k + 1] || !f[k + 2]) continue;
                var d = (f[k + 1].position - f[k].position).normalized; var d1 = Vector3.Slerp(d, along, 0.85f * how).normalized;
                f[k].rotation = Quaternion.FromToRotation(d, d1) * f[k].rotation;
                var hinge = Vector3.Cross(d1, palmTo).normalized;
                for (int j = 0; j < 3; j++) f[k + j].rotation = Quaternion.AngleAxis(how * (j == 0 ? 78f : j == 1 ? 98f : 62f), hinge) * f[k + j].rotation;
            }
            float over = Smooth(0.6f, 1f, how);
            if (over <= 0f || !f[12]) return;
            var th = left ? thumbL : thumbR; if (!th[0] || !th[1] || !th[2]) return;
            var td = (th[1].position - th[0].position).normalized; th[0].rotation = Quaternion.Slerp(Quaternion.identity, Quaternion.FromToRotation(td, (along * 0.75f + palmTo * 0.75f + to * 0.1f).normalized), over) * th[0].rotation;
            td = (th[2].position - th[1].position).normalized; th[1].rotation = Quaternion.Slerp(Quaternion.identity, Quaternion.FromToRotation(td, (to + palmTo * 0.35f + along * 0.25f).normalized), 0.85f * over) * th[1].rotation;
        }
        Transform[] fingersL, fingersR, thumbL, thumbR; Quaternion[] hangL, hangR;
        static Transform Under(Transform t, string name) { foreach (var c in t.GetComponentsInChildren<Transform>()) if (c.name == name) return c; return null; }

        /// An arm: like IK, but the elbow only bends as a hinge does. Turning each bone the shortest way (fine for a leg, which
        /// never strays far from how it hangs) flips an arm over when it folds or goes up.
        static void ArmIK(Transform a, Transform b, Transform c, Vector3 target, Vector3 pole)
        {
            if (!a || !b || !c) return;
            Vector3 u = b.position - a.position, l = c.position - b.position, pa = a.position;
            float l1 = u.magnitude, l2 = l.magnitude;
            var to = target - pa;
            float d = Mathf.Clamp(to.magnitude, Mathf.Abs(l1 - l2) + 0.15f, (l1 + l2) * 0.995f);
            var dir = to.sqrMagnitude > 1e-6f ? to.normalized : Vector3.down;
            var hinge = Vector3.Cross(dir, pole - pa);
            if (hinge.sqrMagnitude < 1e-6f) hinge = Vector3.Cross(dir, Vector3.up);
            hinge.Normalize();
            float cos = Mathf.Clamp((l1 * l1 + d * d - l2 * l2) / (2f * l1 * d), -1f, 1f);
            var mid = pa + Quaternion.AngleAxis(Mathf.Acos(cos) * Mathf.Rad2Deg, hinge) * dir * l1;
            var end = pa + dir * d;
            var was = Vector3.Cross(u, l);
            if (was.sqrMagnitude < 1e-6f) { IK(a, b, c, target, pole); return; }
            a.rotation = Quaternion.LookRotation(mid - pa, -hinge) * Quaternion.Inverse(Quaternion.LookRotation(u, was)) * a.rotation;
            l = c.position - b.position;
            b.rotation = Quaternion.LookRotation(end - mid, -hinge) * Quaternion.Inverse(Quaternion.LookRotation(l, Vector3.Cross(b.position - pa, l))) * b.rotation;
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
                // (two at a time: Mathf.Max of three makes an array, and one for every pixel and stroke came to 25 MB a man)
                float dx = Mathf.Max(0f, Mathf.Max(Mathf.Min(ax, bx) - px, px - Mathf.Max(ax, bx)));
                float dy = Mathf.Max(0f, Mathf.Max(Mathf.Min(ay, by) - py, py - Mathf.Max(ay, by)));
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
            Draw(px, w, h, number, Digits, 10, 16, 1.25f, outline == fill ? 0f : 0.6f, 1.4f, fill, outline, 2, 2, w - 4, h - 4);
            return Make(w, h, px);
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
        public static Texture Render(string name, string number, Color letters, Color ink, Color outline, Color plate)
        {
            const int w = 256, h = 304;
            var px = new Color[w * h];
            var text = Plain(name);
            if (plate.a > 0f && text.Length > 0) { int half = Mathf.Min(122, 18 + text.Length * 14); for (int y = 1; y < 62; y++) for (int x = w / 2 - half; x < w / 2 + half; x++) px[(h - 1 - y) * w + x] = plate; } // (a strip of cloth of its own)
            Draw(px, w, h, text, Letters, 6, 10, 0.9f, 0f, 1.6f, letters, letters, 18, 6, 220, 52);
            Draw(px, w, h, number, Digits, 10, 16, 1.2f, outline == ink ? 0f : 0.55f, 1.4f, ink, outline, 4, 62, 248, 238);
            return Make(w, h, px);
        }
    }
}
