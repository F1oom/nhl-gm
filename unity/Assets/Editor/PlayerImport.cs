// Import settings for the players made in Blender (scripts/blender/make_players.py ->
// Assets/Resources/Players): keep every bone as a transform (the game poses them), no
// animation or materials from the file (the game dresses them in team colours), smooth
// normals recalculated, and textures held to a size that suits a broadcast camera.
using UnityEditor;
using UnityEngine;

namespace Nhl3D
{
    public class PlayerImport : AssetPostprocessor
    {
        bool Ours => assetPath.Replace('\\', '/').Contains("Resources/Players/") || assetPath.Replace('\\', '/').Contains("Resources/Crowd/");

        void OnPreprocessModel()
        {
            if (!Ours) return;
            var m = (ModelImporter)assetImporter;
            m.animationType = ModelImporterAnimationType.Generic;
            m.importAnimation = false;
            m.materialImportMode = ModelImporterMaterialImportMode.ImportStandard; // (kept for their names: the game swaps in its own by name)
            m.materialLocation = ModelImporterMaterialLocation.InPrefab;
            m.importNormals = ModelImporterNormals.Calculate;
            m.importTangents = ModelImporterTangents.CalculateMikk; // for the fabric's normal map
            m.normalSmoothingAngle = 80f;
            m.importBlendShapes = false;
            m.optimizeGameObjects = false;
            m.isReadable = true; // the game reads the mesh to lay out the stripes and the name and number
            m.globalScale = 1f;
        }

        void OnPreprocessTexture()
        {
            if (!Ours) return;
            var t = (TextureImporter)assetImporter;
            t.maxTextureSize = assetPath.Contains("skin_") || assetPath.Contains("_skin") ? 1024 : 512;
            t.alphaIsTransparency = assetPath.Contains("_brows");
            t.mipmapEnabled = true;
            if (assetPath.Contains("Crowd/faces")) { t.maxTextureSize = 1024; t.npotScale = TextureImporterNPOTScale.None; t.wrapMode = TextureWrapMode.Clamp; }
        }
    }
}
