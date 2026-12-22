// What the ice mirrors: the players, the puck, the boards and the nets, drawn once more upside down into a half-size picture
// that Shaders/Ice.shader smears across the ice. Only things on the Mirrored layer are drawn, always from their lighter
// models, with no shadows.
using UnityEngine;

namespace Nhl3D
{
    [RequireComponent(typeof(Camera))]
    public class IceMirror : MonoBehaviour
    {
        public const int Layer = 8;
        public bool on = true;
        Camera main, mine; RenderTexture rt; float reach; int lod;

        void Awake()
        {
            main = GetComponent<Camera>();
            mine = new GameObject("IceMirror").AddComponent<Camera>();
            mine.gameObject.AddComponent<Turn>().owner = this;
            mine.enabled = false;
        }

        /// Everything under a thing, except writing, is seen in the ice.
        public static void Show(GameObject go) { foreach (var r in go.GetComponentsInChildren<Renderer>(true)) if (!r.GetComponent<TextMesh>()) r.gameObject.layer = Layer; }

        void LateUpdate()
        {
            bool draw = on && transform.position.y > 0.3f;
            mine.enabled = draw; Shader.SetGlobalFloat("_MirrorReady", draw ? 1 : 0);
            if (!draw) return;
            int w = Mathf.Max(64, main.pixelWidth / 2), h = Mathf.Max(64, main.pixelHeight / 2);
            if (!rt || rt.width != w || rt.height != h)
            {
                if (rt) rt.Release();
                rt = new RenderTexture(w, h, 16, RenderTextureFormat.ARGBHalf) { useMipMap = true, autoGenerateMips = true, filterMode = FilterMode.Trilinear, wrapMode = TextureWrapMode.Clamp };
                Shader.SetGlobalTexture("_MirrorTex", rt);
            }
            mine.CopyFrom(main);
            mine.targetTexture = rt; mine.depth = main.depth - 10; mine.cullingMask = 1 << Layer; mine.clearFlags = CameraClearFlags.SolidColor; mine.backgroundColor = Color.clear; mine.allowMSAA = false; mine.useOcclusionCulling = false;
            var flip = Matrix4x4.Scale(new Vector3(1, -1, 1));
            var p = transform.position; mine.transform.position = new Vector3(p.x, -p.y, p.z);
            var f = transform.forward; mine.transform.rotation = Quaternion.LookRotation(new Vector3(f.x, -f.y, f.z), Vector3.up);
            mine.worldToCameraMatrix = main.worldToCameraMatrix * flip; mine.projectionMatrix = main.projectionMatrix;
        }

        void OnDestroy() { if (rt) rt.Release(); if (mine) Destroy(mine.gameObject); }

        class Turn : MonoBehaviour
        {
            public IceMirror owner;
            void OnPreCull() { owner.reach = QualitySettings.shadowDistance; owner.lod = QualitySettings.maximumLODLevel; QualitySettings.shadowDistance = 0; QualitySettings.maximumLODLevel = 1; }
            void OnPreRender() { GL.invertCulling = true; Shader.SetGlobalFloat("_MirrorOn", 1); }
            void OnPostRender() { GL.invertCulling = false; Shader.SetGlobalFloat("_MirrorOn", 0); QualitySettings.shadowDistance = owner.reach; QualitySettings.maximumLODLevel = owner.lod; }
        }
    }
}
