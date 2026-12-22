// The dark patches under the players (Shaders/Contact.shader): one under each skate, darkest when it's on the ice, and a wide
// faint one under the whole man, so he stands on the ice instead of hovering over it.
using System.Collections.Generic;
using UnityEngine;

namespace Nhl3D
{
    public class Contact : MonoBehaviour
    {
        static readonly List<(ModelSkater s, Transform l, Transform r, Transform mid)> men = new List<(ModelSkater, Transform, Transform, Transform)>();
        public static void Add(ModelSkater s, Transform footL, Transform footR, Transform mid) { men.Add((s, footL, footR, mid)); }

        const int Max = 250;
        readonly Matrix4x4[] at = new Matrix4x4[Max]; readonly float[] dark = new float[Max];
        Material mat; MaterialPropertyBlock block; int n;

        void Awake() { men.Clear(); mat = new Material(Shader.Find("NHL/Contact")) { enableInstancing = true }; block = new MaterialPropertyBlock(); }

        void Patch(Vector3 p, float floor, float wide, float d)
        {
            if (n >= Max || d < 0.02f) return;
            at[n] = Matrix4x4.TRS(new Vector3(p.x, floor + 0.045f, p.z), Quaternion.Euler(90, 0, 0), Vector3.one * wide);
            dark[n++] = d;
        }

        void LateUpdate()
        {
            n = 0;
            foreach (var (s, l, r, mid) in men)
            {
                if (!s || !s.gameObject.activeInHierarchy) continue;
                foreach (var f in new[] { l, r })
                {
                    float up = f.position.y - s.floorY - 0.45f; // (the ankle is about half a foot up when the blade's on the ice)
                    Patch(f.position, s.floorY, 1.9f, 0.6f * Mathf.Clamp01(1f - up * 0.9f));
                }
                Patch(mid.position, s.floorY, 5.5f, 0.3f);
            }
            if (n == 0) return;
            block.SetFloatArray("_Dark", dark);
            Graphics.DrawMeshInstanced(MeshKit.PrimMesh(PrimitiveType.Quad), 0, mat, at, n, block, UnityEngine.Rendering.ShadowCastingMode.Off, false);
        }
    }
}
