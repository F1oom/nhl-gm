"""Makes the 3D view's players in Blender (headless) and exports them to the Unity project.

    "C:\\Program Files (x86)\\Steam\\steamapps\\common\\Blender\\blender.exe" -b -P scripts/blender/make_players.py

Each variant is an MPFB body (CC0; the build, height and skin tone vary) on the game-engine
skeleton, dressed in hockey gear modelled around it (gear.py): skaters, a goalie and an
official. The parts are joined into one skinned mesh, thinned to about 31,000 triangles (the
face kept sharper than the gear) and written to unity/Assets/Resources/Players as FBX, with
the skin, eye and eyebrow textures beside them. Team colours, stripes, names and numbers
are applied in Unity.
"""
import math, os, re, shutil, sys
sys.path.insert(0, os.path.dirname(__file__))
import bmesh
import bpy
from common import mpfb, clear_scene, preview, DATA
import gear

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = os.path.join(ROOT, "unity", "Assets", "Resources", "Players")
PREVIEW = os.environ.get("PREVIEW")  # a folder for preview renders, if wanted

VARIANTS = [
    # name, kind, macro details, skin, eyebrows
    ("skater_a", "skater", {"muscle": 0.72, "weight": 0.55, "height": 0.62, "proportions": 0.8, "race": {"caucasian": 1.0, "african": 0.0, "asian": 0.0}}, "young_caucasian_male", "eyebrow001"),
    ("skater_b", "skater", {"muscle": 0.8, "weight": 0.6, "height": 0.66, "proportions": 0.85, "race": {"caucasian": 0.0, "african": 1.0, "asian": 0.0}}, "young_african_male", "eyebrow003"),
    ("skater_c", "skater", {"muscle": 0.66, "weight": 0.5, "height": 0.55, "proportions": 0.75, "race": {"caucasian": 0.85, "african": 0.0, "asian": 0.15}}, "young_caucasian_male", "eyebrow006"),
    ("skater_d", "skater", {"muscle": 0.7, "weight": 0.52, "height": 0.58, "proportions": 0.8, "race": {"caucasian": 0.1, "african": 0.0, "asian": 0.9}}, "young_asian_male", "eyebrow009"),
    ("goalie_a", "goalie", {"muscle": 0.68, "weight": 0.58, "height": 0.68, "proportions": 0.8, "race": {"caucasian": 1.0, "african": 0.0, "asian": 0.0}}, "young_caucasian_male", "eyebrow002"),
    ("official_a", "official", {"muscle": 0.55, "weight": 0.55, "height": 0.58, "proportions": 0.7, "age": 0.7, "race": {"caucasian": 1.0, "african": 0.0, "asian": 0.0}}, "middleage_caucasian_male", "eyebrow004"),
]


def mhmat_texture(mhmat):
    """The diffuse texture an .mhmat names (beside it)."""
    with open(mhmat, encoding="utf-8") as f:
        for line in f:
            m = re.match(r"\s*diffuseTexture\s+(\S+)", line)
            if m:
                return os.path.join(os.path.dirname(mhmat), m.group(1))
    return None


def build(name, kind, details, skin, brows):
    clear_scene()
    HumanService = mpfb("humanservice", "HumanService")
    macro = {"gender": 1.0, "age": 0.5, "muscle": 0.5, "weight": 0.5, "proportions": 0.5, "height": 0.5, "cupsize": 0.5, "firmness": 0.5, "race": {"asian": 0.0, "caucasian": 1.0, "african": 0.0}}
    macro.update(details)
    body = HumanService.create_human(macro_detail_dict=macro)
    HumanService.add_builtin_rig(body, "game_engine")
    skin_mat = os.path.join(DATA, "skins", skin, f"{skin}.mhmat")
    HumanService.set_character_skin(skin_mat, body, skin_type="MAKESKIN")
    eyes = HumanService.add_mhclo_asset(os.path.join(DATA, "eyes", "low-poly", "low-poly.mhclo"), body, asset_type="Eyes", subdiv_levels=0)
    eyebrows = HumanService.add_mhclo_asset(os.path.join(DATA, "eyebrows", brows, f"{brows}.mhclo"), body, asset_type="Eyebrows", subdiv_levels=0)
    arm = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
    parts = gear.make_skater_gear(body, arm, goalie=kind == "goalie", official=kind == "official")

    # name the body's materials so Unity can find them
    for ob, mname in ((body, "Skin"),) + tuple((o, n) for o, n in ((eyes, "Eyes"), (eyebrows, "Eyebrows")) if o):
        for slot in ob.material_slots:
            if slot.material: slot.material = slot.material.copy(); slot.material.name = mname
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    # UVs on the gear, for the woven-mesh fabric (Unity tiles a detail map over them)
    for o in meshes:
        if o in (body, eyes, eyebrows): continue
        for x in bpy.context.selected_objects: x.select_set(False)
        o.select_set(True); bpy.context.view_layer.objects.active = o
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.02)
        bpy.ops.object.mode_set(mode="OBJECT")
    # thin it: the gear to about a fifth, the face less
    for o in meshes:
        bpy.context.view_layer.objects.active = o
        nv = len(o.data.vertices)
        ratio = 0.8 if o == body else (1.0 if nv < 400 else 0.3 if nv > 8000 else 0.5) # smooth outlines (GPU skinning carries it); the folded shells are denser
        if ratio < 1.0:
            m = o.modifiers.new("decimate", "DECIMATE"); m.ratio = ratio
            bpy.ops.object.modifier_move_to_index(modifier=m.name, index=0)
            bpy.ops.object.modifier_apply(modifier=m.name)
        for poly in o.data.polygons: poly.use_smooth = True
    # one skinned mesh
    for o in bpy.context.selected_objects: o.select_set(False)
    for o in meshes: o.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.join()
    body.name = name
    # only one armature modifier
    mods = [m for m in body.modifiers if m.type == "ARMATURE"]
    for m in mods[1:]: body.modifiers.remove(m)
    if not mods: body.modifiers.new("Armature", "ARMATURE").object = arm
    body.parent = arm
    # what Unity can use: at most 4 bones on a vertex (it drops the rest), weights that sum to one, no loose
    # vertices, and only the material slots in use (each is a draw call)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.vertex_group_limit_total(group_select_mode="BONE_DEFORM", limit=4)
    bpy.ops.object.vertex_group_normalize_all(group_select_mode="BONE_DEFORM", lock_active=False)
    bpy.ops.object.material_slot_remove_unused()
    bm = bmesh.new(); bm.from_mesh(body.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bm.to_mesh(body.data); bm.free(); body.data.update()
    verts = len(body.data.vertices)

    os.makedirs(OUT, exist_ok=True)
    if PREVIEW:
        bpy.context.scene.display.shading.color_type = "MATERIAL"
        preview(os.path.join(PREVIEW, name), views=("three",))
    for o in bpy.context.selected_objects: o.select_set(False)
    body.select_set(True); arm.select_set(True)
    bpy.ops.export_scene.fbx(
        filepath=os.path.join(OUT, f"{name}.fbx"), use_selection=True, object_types={"ARMATURE", "MESH"},
        add_leaf_bones=False, use_armature_deform_only=True, bake_anim=False, mesh_smooth_type="FACE",
        apply_unit_scale=True, apply_scale_options="FBX_SCALE_UNITS", axis_forward="-Z", axis_up="Y", path_mode="STRIP")
    # the textures Unity puts on the skin, eyes and eyebrows
    for src, dst in ((mhmat_texture(skin_mat), f"{name}_skin.png"),
                     (mhmat_texture(os.path.join(DATA, "eyebrows", brows, f"{brows}.mhmat")), f"{name}_brows.png")):
        if src and os.path.exists(src):
            shutil.copyfile(src, os.path.join(OUT, dst))
    print(f"MADE {name}: {verts} vertices")


only = os.environ.get("ONLY")
for v in VARIANTS:
    if only and v[0] != only: continue
    build(*v)
eye = os.path.join(DATA, "eyes", "materials")
for f in os.listdir(eye):
    if f.endswith(".png") and "brown" in f.lower():
        shutil.copyfile(os.path.join(eye, f), os.path.join(OUT, "eyes.png")); break
print("DONE")
