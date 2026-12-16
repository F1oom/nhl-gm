// Renders a player through a shot to a contact sheet, to check the animations without the web build:
//   Unity.exe -batchmode -quit -projectPath unity -executeMethod Nhl3D.PoseRender.Run -logFile Logs/poses.log
// (not -nographics: it renders). Writes unity/Logs/poses.png: a wrist shot and a slap shot, frame by frame,
// from the side and from in front.
// Nhl3D.PoseRender.Lineup writes unity/Logs/lineup.png instead: every body (eight skaters, two goalies, two
// officials) dressed by the game, the head and shoulders from in front and from behind.
using System.IO;
using UnityEditor;
using UnityEngine;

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
