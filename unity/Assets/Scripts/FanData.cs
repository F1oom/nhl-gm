// Reads the fans Blender made (scripts/blender/make_fans.py -> Resources/Crowd/fans.bytes): four bodies, each at two levels of
// detail, and every pose they can take. A body's poses go into a texture, a row (or a few) for each, where the crowd's shaders
// look its points up; the mesh itself only knows which point is which.
using System.IO;
using UnityEngine;

namespace Nhl3D
{
    public class FanBody
    {
        public Mesh mesh; public Material mat; // (the material carries this body's poses)
        public Texture2D places, norms; public float step;
    }

    public static class FanData
    {
        const int Wide = 512;
        public static FanBody[,] bodies; // which body, and near (0) or lighter (1)
        public static Color[] skins;     // each face's skin, for hands and necks
        public static int poses;

        public static bool Load()
        {
            if (bodies != null) return true;
            var file = Resources.Load<TextAsset>("Crowd/fans");
            if (!file) { Debug.LogError("The crowd's fans are missing: run scripts/blender/make_fans.py"); return false; }
            using var r = new BinaryReader(new MemoryStream(file.bytes));
            if (new string(r.ReadChars(4)) != "FAN1") { Debug.LogError("fans.bytes is not what this version reads"); return false; }
            int kinds = r.ReadInt32(), versions = r.ReadInt32(); poses = r.ReadInt32(); skins = new Color[r.ReadInt32()];
            for (int i = 0; i < skins.Length; i++) skins[i] = new Color(r.ReadSingle(), r.ReadSingle(), r.ReadSingle());
            var all = new FanBody[kinds, versions];
            for (int k = 0; k < kinds; k++) for (int l = 0; l < versions; l++) all[k, l] = Read(r);
            Resources.UnloadAsset(file); bodies = all; return true;
        }

        static FanBody Read(BinaryReader r)
        {
            int n = r.ReadInt32(), t = r.ReadInt32(), rows = (n + Wide - 1) / Wide, high = rows * poses;
            var b = new FanBody { step = 1f / poses, places = Sheet(high, TextureFormat.RGBAHalf), norms = Sheet(high, TextureFormat.RGBA32) };
            var uv = new Vector4[n]; var at = new Vector2[n]; var col = new Color32[n]; var v = new Vector3[n];
            for (int i = 0; i < n; i++)
            {
                uv[i] = new Vector4(r.ReadSingle(), r.ReadSingle(), r.ReadSingle(), r.ReadSingle()); col[i] = new Color32(r.ReadByte(), r.ReadByte(), 0, 255);
                at[i] = new Vector2((i % Wide + 0.5f) / Wide, (i / Wide + 0.5f) / high);
            }
            var place = new ushort[Wide * high * 4]; var norm = new Color32[Wide * high];
            for (int p = 0; p < poses; p++)
                for (int i = 0; i < n; i++)
                {
                    int o = p * rows * Wide + i; var q = new Vector3(r.ReadInt16(), r.ReadInt16(), r.ReadInt16()) / 8000f;
                    for (int c = 0; c < 3; c++) place[o * 4 + c] = Mathf.FloatToHalf(q[c]);
                    byte N() => (byte)(r.ReadSByte() + 127); norm[o] = new Color32(N(), N(), N(), 255);
                    if (p == 0) v[i] = q;
                }
            var tri = new int[t * 3]; for (int i = 0; i < tri.Length; i++) tri[i] = r.ReadUInt16();
            b.places.SetPixelData(place, 0); b.places.Apply(false, true); b.norms.SetPixelData(norm, 0); b.norms.Apply(false, true);
            b.mesh = new Mesh { name = "Fan" }; b.mesh.SetVertices(v); b.mesh.SetUVs(0, uv); b.mesh.SetUVs(1, at); b.mesh.SetColors(col); b.mesh.SetTriangles(tri, 0);
            b.mesh.bounds = new Bounds(new Vector3(0, 1, 0), new Vector3(3, 3, 3)); b.mesh.UploadMeshData(true);
            return b;
        }

        static Texture2D Sheet(int high, TextureFormat format) => new Texture2D(Wide, high, format, false, true) { filterMode = FilterMode.Point, wrapMode = TextureWrapMode.Clamp };
    }
}
