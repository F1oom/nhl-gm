// Headless builds (scripts/build-unity.ps1 runs these):
//   Unity.exe -batchmode -quit -projectPath unity -buildTarget WebGL -executeMethod Nhl3D.BuildScript.WebGL
// It makes the one scene (a "Bridge" object; everything else is built at run time), makes
// sure the project's shaders are always in the build (materials are made in code), sets
// the WebGL player up for the app (gzip with a fallback, so any server can serve it) and
// builds to unity/Builds/WebGL.
using System.Linq;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEditor.Rendering;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;

namespace Nhl3D
{
    public static class BuildScript
    {
        const string ScenePath = "Assets/Scenes/Main.unity";

        public static void WebGL()
        {
            MakeScene();
            IncludeShaders("NHL/Lit", "NHL/Glass", "NHL/Unlit", "NHL/Crowd", "NHL/CrowdFar", "Hidden/NHL/CrowdShot", "NHL/Kit", "NHL/Contact", "NHL/Ice", "NHL/Boards", "NHL/Parts", "NHL/Pane", "NHL/Mesh", "NHL/House", "NHL/Seat", "NHL/Suite", "NHL/Screen", "NHL/Beam", "NHL/Beacon", "NHL/Twinkle", "NHL/Snow", "NHL/Silver", "NHL/Confetti", "NHL/Field", "NHL/Sky", "NHL/Fall", "NHL/Tower", "Hidden/NHL/Paint", "Hidden/NHL/PostFX"); // (the text shader ships with the player's built-in resources)
            PlayerSettings.productName = "NHL GM 3D";
            PlayerSettings.companyName = "NHL GM";
            PlayerSettings.runInBackground = true;
            PlayerSettings.gpuSkinning = true; // the players' skinned meshes on the GPU
            PlayerSettings.colorSpace = ColorSpace.Linear;
            PlayerSettings.SetUseDefaultGraphicsAPIs(BuildTarget.WebGL, false);
            PlayerSettings.SetGraphicsAPIs(BuildTarget.WebGL, new[] { GraphicsDeviceType.OpenGLES3 });
            PlayerSettings.WebGL.compressionFormat = WebGLCompressionFormat.Gzip;
            PlayerSettings.WebGL.decompressionFallback = true;
            PlayerSettings.WebGL.exceptionSupport = WebGLExceptionSupport.ExplicitlyThrownExceptionsOnly;
            PlayerSettings.WebGL.dataCaching = true;
            PlayerSettings.WebGL.nameFilesAsHashes = false;
            PlayerSettings.SplashScreen.show = false;
            // every quality level: 4x MSAA, soft shadows, four per-pixel lights, realtime reflections (WebGL uses the default level)
            for (int q = 0; q < QualitySettings.names.Length; q++)
            {
                QualitySettings.SetQualityLevel(q, false);
                QualitySettings.antiAliasing = 4;
                QualitySettings.pixelLightCount = 4;
                QualitySettings.realtimeReflectionProbes = true;
                QualitySettings.shadows = ShadowQuality.All;
                QualitySettings.shadowResolution = ShadowResolution.High;
                QualitySettings.shadowCascades = 1; // (the camera keeps the shadows' reach short instead: CameraRig)
                QualitySettings.anisotropicFiltering = AnisotropicFiltering.ForceEnable;
                QualitySettings.lodBias = 1f;
            }
            // shadows looked up as each surface is drawn: cascades would mean drawing the whole building once more first, for its depth
            foreach (var tier in new[] { GraphicsTier.Tier1, GraphicsTier.Tier2, GraphicsTier.Tier3 })
            {
                var ts = EditorGraphicsSettings.GetTierSettings(NamedBuildTarget.WebGL, tier);
                ts.cascadedShadowMaps = false;
                EditorGraphicsSettings.SetTierSettings(NamedBuildTarget.WebGL, tier, ts);
            }
            var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions
            {
                scenes = new[] { ScenePath },
                locationPathName = "Builds/WebGL",
                target = BuildTarget.WebGL,
                options = BuildOptions.None,
            });
            Debug.Log($"NHL3D BUILD {report.summary.result}: {report.summary.totalSize / 1048576f:F1} MB, {report.summary.totalErrors} errors, {report.summary.totalTime}");
            if (report.summary.result != BuildResult.Succeeded) EditorApplication.Exit(1);
        }

        static void MakeScene()
        {
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            new GameObject("Bridge").AddComponent<Bridge>();
            System.IO.Directory.CreateDirectory("Assets/Scenes");
            EditorSceneManager.SaveScene(scene, ScenePath);
            EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(ScenePath, true) };
        }

        static void IncludeShaders(params string[] names)
        {
            var gs = AssetDatabase.LoadAssetAtPath<GraphicsSettings>("ProjectSettings/GraphicsSettings.asset");
            var so = new SerializedObject(gs);
            var list = so.FindProperty("m_AlwaysIncludedShaders");
            foreach (var n in names)
            {
                var sh = Shader.Find(n);
                if (sh == null) { Debug.LogWarning($"NHL3D: shader {n} not found"); continue; }
                bool has = Enumerable.Range(0, list.arraySize).Any(i => list.GetArrayElementAtIndex(i).objectReferenceValue == sh);
                if (has) continue;
                list.InsertArrayElementAtIndex(list.arraySize);
                list.GetArrayElementAtIndex(list.arraySize - 1).objectReferenceValue = sh;
            }
            // keep the GPU-instancing variants (the crowd is drawn instanced from code, so no material in the build "uses" them)
            var strip = so.FindProperty("m_InstancingStripping");
            if (strip != null) strip.intValue = 2; // keep all
            so.ApplyModifiedProperties();
            AssetDatabase.SaveAssets();
        }
    }
}
