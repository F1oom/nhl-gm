// Builds an arena from its profile (src/engine/arenas.ts): the rink (Rink.cs), the seating bowl
// (Bowl.cs), the scoreboard (Hanging.cs) and all the screens (Screens.cs), the roof (Roof.cs), the
// building's own landmarks (Landmarks.cs), and the lights. Units are feet; x runs along the rink, z across it (the
// benches at +z, opposite the main camera).
using System.Collections.Generic;
using UnityEngine;

namespace Nhl3D
{
    public class ArenaBuilder
    {
        public const float HL = 100f, HW = 42.5f, CORNER = 28f;
        public Bowl bowl; public Screens screens;
        public Stadium stadium; // outdoors: instead of the bowl and the roof
        public List<Seat> seats => stadium != null ? stadium.seats : bowl.seats; // every seat there is
        public List<(Vector3 pos, Vector3 face, int job, bool home)> ushers => stadium != null ? stadium.ushers : bowl.ushers;
        public Material lamps => stadium != null ? stadium.glow : roof.glow; public float hang => stadium != null ? 92f : roof.hang; // the game's lights, and how high the ones for a goal are
        public float bowlTop; // height of the last row
        public Transform root;
        public ReflectionProbe reflection;
        public Rink rink; public Roof roof; public Landmarks.Shows shows;
        const float LowerDepth = 2.85f, RowY = 3.2f; static float LowerRise(float tight) => 1.05f + tight * 0.35f;
        int pitRows; // how many of the first rows stop short of the benches
        /// A stretch of a low row that would run through the benches (far side) or the penalty boxes (near side).
        bool InPit(Vector2 p, int row) => row < pitRows && Mathf.Abs(Mathf.Abs(p.y) - HW) < 14f && Mathf.Abs(p.x) < (p.y > 0 ? Rink.BenchHalf : Rink.BoxHalf);

        public Transform Build(ArenaData a, ClubData home, ClubData away, MonoBehaviour host)
        {
            root = new GameObject("Arena").transform;
            Color homeC = Mats.Hex(home.primary, new Color(0.2f, 0.2f, 0.3f)), homeC2 = Mats.Hex(home.secondary, Color.white);

            if (a.stadium != null && a.stadium.Is) return Outdoors(a.stadium, home, away, homeC, homeC2, host);

            // the first rows make way for the benches and the penalty boxes: back to the first row at least 9 ft behind the boards
            float tight = Mathf.Clamp01(a.intimacy), row0 = 7f - tight * 2f; pitRows = Mathf.CeilToInt((9f - row0) / LowerDepth);
            // a dark floor under everything (the event level beyond the boards)
            MeshKit.Prim(PrimitiveType.Quad, "Floor", root, new Vector3(0, -0.05f, 0), new Vector3(420, 300, 1), Mats.Lit(new Color(0.08f, 0.08f, 0.09f)), Quaternion.Euler(90, 0, 0));
            screens = Screens.Make(root, home, away);
            bowl = new Bowl(root, a, homeC, homeC2, row0, RowY, LowerDepth, LowerRise(tight), InPit, screens.ribbon); bowlTop = bowl.top;
            rink = new Rink(root, home, away, row0, row0 + pitRows * LowerDepth, RowY + pitRows * LowerRise(tight), bowlTop + 24f, host);
            roof = new Roof(root, a, bowlTop, bowl.reach, homeC);
            Hanging.Build(root, a, screens, roof.At(0, 0));
            Roof.Banners(root, a, roof, Mathf.Max(bowlTop - 2f, bowl.deckY + 14f), homeC, homeC2);
            shows = Landmarks.Build(root, a, bowl, roof, screens, homeC, homeC2);
            foreach (var r in root.GetComponentsInChildren<MeshRenderer>()) if (r.name == "Ice" || r.name == "Stands" || r.name == "Seats") r.gameObject.layer = Screens.Seen;
            Lights(a);
            // the arena's many lights leave no hard shadows from the building: only the players cast them
            foreach (var r in root.GetComponentsInChildren<MeshRenderer>()) r.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            return root;
        }

        /// An outdoor game: the rink on its own in the middle of a field, the stands well back from it, and the sky.
        Transform Outdoors(StadiumData d, ClubData home, ClubData away, Color homeC, Color homeC2, MonoBehaviour host)
        {
            screens = Screens.Make(root, home, away, d); stadium = new Stadium(root, d, screens, homeC, homeC2); bowlTop = stadium.top; shows = new Landmarks.Shows(); Landmarks.Where.Clear();
            rink = new Rink(root, home, away, 7f, 14.6f, 4.8f, 34.5f, host);
            foreach (var r in root.GetComponentsInChildren<MeshRenderer>()) if (r.name == "Ice" || r.name == "Stands" || r.name == "Seats") r.gameObject.layer = Screens.Seen;
            var key = Lights(null); reflection.size = new Vector3(620, 260, 560); reflection.farClipPlane = 4000f; reflection.transform.localPosition = new Vector3(0, 9, 0); RenderSettings.fog = false;
            Outside.Make(root, d, stadium, screens, homeC, homeC2, key);
            foreach (var r in root.GetComponentsInChildren<MeshRenderer>()) r.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            return root;
        }

        // --- the penalty box doors -----------------------------------------------------------------

        /// The doors to the penalty boxes, home then visitors: where they are along the boards (each is hung at the end nearer centre; Rink.cs builds them).
        public static readonly float[] BoxGaps = { -9.4f, -6.6f, 6.6f, 9.4f };
        /// A plain one, for the pose sheets.
        public static Transform Door(Transform root, bool home, Material kick, Material white)
        {
            const float w = 2.8f; float s = home ? -1f : 1f;
            var d = new GameObject(home ? "BoxDoorHome" : "BoxDoorAway").transform;
            d.SetParent(root, false); d.localPosition = new Vector3(s * 6.6f, 0f, -HW);
            MeshKit.Prim(PrimitiveType.Cube, "Kick", d, new Vector3(s * w / 2f, 0.375f, -0.25f), new Vector3(w - 0.06f, 0.75f, 0.5f), kick);
            MeshKit.Prim(PrimitiveType.Cube, "Panel", d, new Vector3(s * w / 2f, 2.13f, -0.25f), new Vector3(w - 0.06f, 2.76f, 0.48f), white);
            MeshKit.Prim(PrimitiveType.Cube, "Pane", d, new Vector3(s * w / 2f, 6.25f, -0.25f), new Vector3(w - 0.1f, 5.5f, 0.05f), ClearGlass());
            return d;
        }
        /// Glass that doesn't go white seen edge on.
        static Material ClearGlass() { var m = Mats.Glass(new Color(0.85f, 0.93f, 1f, 0.03f)); m.SetFloat("_Rim", 0.12f); return m; }
        /// Swung into the box: 0 shut, 1 wide open.
        public static void Swing(Transform door, bool home, float open) { if (door) door.localRotation = Quaternion.Euler(0f, (home ? -1f : 1f) * 88f * Mathf.SmoothStep(0f, 1f, open), 0f); }

        Light Lights(ArenaData a)
        {
            // the ice reflects the bowl, the lamps and the boards (rendered once the arena is built)
            var probeGo = new GameObject("IceReflection");
            probeGo.transform.SetParent(root, false);
            probeGo.transform.localPosition = new Vector3(0, 6, 0);
            var probe = probeGo.AddComponent<ReflectionProbe>();
            probe.mode = UnityEngine.Rendering.ReflectionProbeMode.Realtime;
            probe.refreshMode = UnityEngine.Rendering.ReflectionProbeRefreshMode.ViaScripting;
            probe.timeSlicingMode = UnityEngine.Rendering.ReflectionProbeTimeSlicingMode.NoTimeSlicing;
            probe.size = new Vector3(260, 140, 160);
            probe.resolution = 256;
            probe.hdr = true;
            probe.boxProjection = true;
            probe.cullingMask = ~(1 << IceMirror.Layer); // (the men, the boards and the nets are mirrored properly: IceMirror)
            probe.intensity = 0.9f;
            reflection = probe;
            // a little haze in the rafters
            RenderSettings.fog = true;
            RenderSettings.fogMode = FogMode.ExponentialSquared;
            RenderSettings.fogDensity = 0.0009f;
            RenderSettings.fogColor = new Color(0.07f, 0.075f, 0.09f);
            // the bowl is dim and the ice bright, as in a broadcast: Shaders/Rig.cginc works the light out, and this one real
            // light is there for its direction and for the players' shadows
            Rig.Apply();
            var key = new GameObject("Key").AddComponent<Light>();
            key.transform.SetParent(root, false); // (gone with the arena when the next match loads)
            key.type = LightType.Directional;
            key.transform.rotation = Quaternion.Euler(76, 20, 0); // the roof lights are overhead: short shadows just under the players
            key.intensity = 1f; key.color = Color.white;
            key.shadows = LightShadows.Soft; key.shadowStrength = 0.85f;
            key.shadowBias = 0.03f; key.shadowNormalBias = 0.2f; return key;
        }
    }
}
