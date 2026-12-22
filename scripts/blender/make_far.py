"""The far-off versions of the players: the same men with about an eighth of the triangles, for the cameras up in the stands
(where a man is a hundred pixels tall). Reads the models make_players.py made and writes <name>_far.fbx beside them.

  blender --background --factory-startup --python scripts/blender/make_far.py
"""
import glob
import os
import sys

import bmesh
import bpy

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "unity", "Assets", "Resources", "Players")
RATIO = 0.12
only = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []

for path in sorted(glob.glob(os.path.join(OUT, "*.fbx"))):
    name = os.path.splitext(os.path.basename(path))[0]
    if name.endswith("_far") or (only and name not in only): continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=path, use_anim=False, colors_type="LINEAR")
    mesh = next(o for o in bpy.data.objects if o.type == "MESH")
    was = sum(len(p.vertices) - 2 for p in mesh.data.polygons)
    bpy.context.view_layer.objects.active = mesh
    # eyebrows, eyes and boot tongues can't be seen from there
    drop = {i for i, m in enumerate(mesh.data.materials) if m and m.name.split("_")[0].split(".")[0] in ("Eyebrows", "Eyes", "Tongue")}
    bm = bmesh.new(); bm.from_mesh(mesh.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in drop], context="FACES")
    bm.to_mesh(mesh.data); bm.free()
    m = mesh.modifiers.new("decimate", "DECIMATE"); m.ratio = RATIO; m.use_collapse_triangulate = True
    bpy.ops.object.modifier_move_to_index(modifier=m.name, index=0)
    bpy.ops.object.modifier_apply(modifier=m.name)
    for o in bpy.data.objects: o.select_set(o.type in ("MESH", "ARMATURE"))
    bpy.ops.export_scene.fbx(
        filepath=os.path.join(OUT, f"{name}_far.fbx"), use_selection=True, object_types={"ARMATURE", "MESH"},
        add_leaf_bones=False, use_armature_deform_only=False, bake_anim=False, mesh_smooth_type="FACE", colors_type="LINEAR",
        apply_unit_scale=True, apply_scale_options="FBX_SCALE_UNITS", axis_forward="-Z", axis_up="Y", path_mode="STRIP")
    print(f"MADE {name}_far: {was} -> {len(mesh.data.polygons)} triangles, {[m.name for m in mesh.data.materials]}")
