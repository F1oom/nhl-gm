"""Makes the 3D view's players in Blender (headless) and exports them to the Unity project.

    "C:\\Program Files (x86)\\Steam\\steamapps\\common\\Blender\\blender.exe" -b -P scripts/blender/make_players.py

Each variant is an MPFB body (CC0; the build, height, face and skin tone vary) on the game-engine
skeleton, dressed in hockey gear modelled around it (gear.py), with a beard and the hair under
the helmet for some: eight skaters, two goalies and two officials. The parts are joined into one skinned mesh, thinned to about 31,000 triangles (the
face kept sharper than the gear) and written to unity/Assets/Resources/Players as FBX, with
the skin, eye and eyebrow textures beside them. Team colours, stripes, names and numbers
are applied in Unity.

The models aren't in git. models.json has the version of each one: raise a model's number when a change here or in gear.py
makes it look different, and scripts/make-models.ps1 (which every Unity build runs) makes it again wherever it's old or missing.
"""
import json, math, os, re, shutil, sys
sys.path.insert(0, os.path.dirname(__file__))
import bmesh
import bpy
from common import mpfb, clear_scene, preview, DATA
import gear

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = os.path.join(ROOT, "unity", "Assets", "Resources", "Players")
PREVIEW = os.environ.get("PREVIEW")  # a folder for preview renders, if wanted

def race(c=0.0, a=0.0, s=0.0):
    return {"caucasian": c, "african": a, "asian": s}


# Each one: kind, build (MPFB's macro details), skin, eyebrows, face (MPFB targets and weights), and the look: the hair
# under the helmet (None, "short" or "flow"), the beard (None, "short" or "full") and their colour. Unity picks a
# skater by the player's id, so a lineup mixes them.
VARIANTS = {
    "skater_a": ("skater", {"muscle": 0.72, "weight": 0.55, "height": 0.62, "proportions": 0.8, "race": race(c=1)}, "young_caucasian_male", "eyebrow001",
                 {}, {"hair": "short", "color": "4a3324"}),
    "skater_b": ("skater", {"muscle": 0.8, "weight": 0.6, "height": 0.66, "proportions": 0.85, "race": race(a=1)}, "young_african_male", "eyebrow003",
                 {"chin-width-incr": 0.4, "nose-flaring-incr": 0.3}, {"hair": "short", "beard": "short", "color": "1b1512"}),
    "skater_c": ("skater", {"muscle": 0.66, "weight": 0.5, "height": 0.55, "proportions": 0.75, "race": race(c=0.85, s=0.15)}, "young_caucasian_male", "eyebrow006",
                 {"head-oval": 0.5, "nose-scale-vert-incr": 0.3}, {"hair": "short", "color": "2c201a"}),
    "skater_d": ("skater", {"muscle": 0.7, "weight": 0.52, "height": 0.58, "proportions": 0.8, "race": race(s=0.9, c=0.1)}, "young_asian_male", "eyebrow009",
                 {"head-round": 0.4}, {"hair": "short", "color": "141110"}),
    # a big defenceman: tall and heavy, a playoff beard and the flow
    "skater_e": ("skater", {"muscle": 0.85, "weight": 0.66, "height": 0.8, "proportions": 0.85, "race": race(c=1)}, "young_caucasian_male2", "eyebrow007",
                 {"head-square": 0.6, "chin-prominent-incr": 0.5, "nose-hump-incr": 0.5}, {"hair": "flow", "beard": "full", "color": "6a3a22"}),
    # a small, quick forward: blond flow, clean-shaven
    "skater_f": ("skater", {"muscle": 0.64, "weight": 0.45, "height": 0.42, "proportions": 0.8, "race": race(c=1)}, "young_caucasian_male", "eyebrow010",
                 {"head-invertedtriangular": 0.5, "nose-point-up": 0.3}, {"hair": "flow", "color": "a3814f"}),
    # a veteran: older, a greying trimmed beard
    "skater_g": ("skater", {"muscle": 0.7, "weight": 0.58, "height": 0.6, "proportions": 0.75, "age": 0.66, "race": race(c=1)}, "middleage_caucasian_male", "eyebrow005",
                 {"head-rectangular": 0.5, "nose-scale-depth-incr": 0.3}, {"hair": "short", "beard": "short", "color": "6f6a64"}),
    "skater_h": ("skater", {"muscle": 0.78, "weight": 0.56, "height": 0.7, "proportions": 0.85, "race": race(c=0.5, a=0.5)}, "young_african_male", "eyebrow008",
                 {"chin-prominent-incr": 0.3, "head-diamond": 0.4}, {"hair": "short", "beard": "full", "color": "1d1714"}),
    "goalie_a": ("goalie", {"muscle": 0.68, "weight": 0.58, "height": 0.68, "proportions": 0.8, "race": race(c=1)}, "young_caucasian_male", "eyebrow002",
                 {}, {"hair": "short", "color": "4a3324"}),
    "goalie_b": ("goalie", {"muscle": 0.72, "weight": 0.6, "height": 0.78, "proportions": 0.8, "race": race(c=0.7, s=0.3)}, "young_caucasian_male2", "eyebrow011",
                 {"head-oval": 0.4}, {"hair": "flow", "beard": "short", "color": "3a2a1e"}),
    "official_a": ("official", {"muscle": 0.55, "weight": 0.55, "height": 0.58, "proportions": 0.7, "age": 0.7, "race": race(c=1)}, "middleage_caucasian_male", "eyebrow004",
                   {}, {"hair": "short", "color": "5d554e"}),
    "official_b": ("official", {"muscle": 0.6, "weight": 0.6, "height": 0.64, "proportions": 0.7, "age": 0.72, "race": race(a=1)}, "middleage_african_male", "eyebrow003",
                   {"head-square": 0.4}, {"hair": "short", "beard": "short", "color": "2a2420"}),
}


def mhmat_texture(mhmat):
    """The diffuse texture an .mhmat names (beside it)."""
    with open(mhmat, encoding="utf-8") as f:
        for line in f:
            m = re.match(r"\s*diffuseTexture\s+(\S+)", line)
            if m:
                return os.path.join(os.path.dirname(mhmat), m.group(1))
    return None


def build(name, kind, details, skin, brows, face, look):
    clear_scene()
    HumanService = mpfb("humanservice", "HumanService")
    macro = {"gender": 1.0, "age": 0.5, "muscle": 0.5, "weight": 0.5, "proportions": 0.5, "height": 0.5, "cupsize": 0.5, "firmness": 0.5, "race": {"asian": 0.0, "caucasian": 1.0, "african": 0.0}}
    macro.update(details)
    body = HumanService.create_human(macro_detail_dict=macro)
    # his own face (before the rig, which is fitted to the shape)
    TargetService = mpfb("targetservice", "TargetService")
    for target, weight in face.items():
        TargetService.load_target(body, TargetService.target_full_path(target), weight=weight)
    HumanService.add_builtin_rig(body, "game_engine")
    skin_mat = os.path.join(DATA, "skins", skin, f"{skin}.mhmat")
    HumanService.set_character_skin(skin_mat, body, skin_type="MAKESKIN")
    eyes = HumanService.add_mhclo_asset(os.path.join(DATA, "eyes", "low-poly", "low-poly.mhclo"), body, asset_type="Eyes", subdiv_levels=0)
    eyebrows = HumanService.add_mhclo_asset(os.path.join(DATA, "eyebrows", brows, f"{brows}.mhclo"), body, asset_type="Eyebrows", subdiv_levels=0)
    arm = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
    parts = gear.make_skater_gear(body, arm, goalie=kind == "goalie", official=kind == "official", look=look)

    # name the body's materials so Unity can find them
    # (the skin's material names its texture, which players with the same skin share)
    for ob, mname in ((body, f"Skin_{skin}"),) + tuple((o, n) for o, n in ((eyes, "Eyes"), (eyebrows, f"Eyebrows_{look.get('color', '3b2a20')}")) if o):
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
    for src, dst in ((mhmat_texture(skin_mat), f"skin_{skin}.png"),
                     (mhmat_texture(os.path.join(DATA, "eyebrows", brows, f"{brows}.mhmat")), f"{name}_brows.png")):
        if src and os.path.exists(src):
            shutil.copyfile(src, os.path.join(OUT, dst))
    # which version this is, beside it (a name starting with a dot: Unity leaves it alone)
    note = os.path.join(OUT, ".made.json")
    made = json.load(open(note)) if os.path.exists(note) else {}
    made[name] = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "models.json")))[name]
    with open(note, "w") as f: json.dump(made, f, indent=2)
    print(f"MADE {name}: {verts} vertices")


only = os.environ.get("ONLY")
for name, v in VARIANTS.items():
    if only and name != only: continue
    build(name, *v)
eye = os.path.join(DATA, "eyes", "materials")
for f in os.listdir(eye):
    if f.endswith(".png") and "brown" in f.lower():
        shutil.copyfile(os.path.join(eye, f), os.path.join(OUT, "eyes.png")); break
print("DONE")
