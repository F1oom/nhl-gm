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
        public List<Seat> seats => bowl.seats; // every seat there is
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

        void Lights(ArenaData a)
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
            key.shadowBias = 0.03f; key.shadowNormalBias = 0.2f;
        }
    }
}
