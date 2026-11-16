"""Makes the crowd's fans in Blender (headless) for the 3D view:

    "C:\\Program Files (x86)\\Steam\\steamapps\\common\\Blender\\blender.exe" -b -P scripts/blender/make_fans.py

Each fan is an MPFB body (CC0) as its low-poly proxy (proxy741), posed seated (or standing,
for the standing-room rows), the pose baked in, and thinned to two levels of detail: about
200 triangles for the nearer rows, about 50 for the far ones. The vertex colours tell
Unity's crowd shader what each part is: red how far along the arm (for raising the arms
when the building gets loud), green skin (face, neck, hands), blue legs (trousers), alpha
hair. Exported to unity/Assets/Resources/Crowd (no rig: the crowd is drawn instanced).
"""
import math, os, sys
sys.path.insert(0, os.path.dirname(__file__))
import bmesh
import bpy
from mathutils import Matrix, Vector
from common import mpfb, clear_scene, preview, DATA

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = os.path.join(ROOT, "unity", "Assets", "Resources", "Crowd")
PREVIEW = os.environ.get("PREVIEW")

VARIANTS = [
    ("fan_m", {"gender": 1.0, "weight": 0.6, "muscle": 0.5, "height": 0.55}, "sit"),
    ("fan_f", {"gender": 0.0, "weight": 0.5, "muscle": 0.45, "height": 0.45}, "sit"),
    ("fan_h", {"gender": 1.0, "weight": 0.85, "muscle": 0.4, "height": 0.5}, "sit"),
    ("fan_s", {"gender": 1.0, "weight": 0.55, "muscle": 0.5, "height": 0.6}, "stand"),
]


def aim(arm, name, direction):
    """Turn a bone (in the pose) so it points along `direction` (armature space), keeping its head where it is."""
    pb = arm.pose.bones[name]
    bpy.context.view_layer.update()
    cur = pb.matrix.copy()
    y = (cur.to_3x3() @ Vector((0, 1, 0))).normalized()
    rot = y.rotation_difference(direction.normalized()).to_matrix().to_4x4()
    head = cur.translation.copy()
    pb.matrix = Matrix.Translation(head) @ rot @ Matrix.Translation(-head) @ cur
    bpy.context.view_layer.update()


def build(name, details, pose):
    clear_scene()
    HumanService = mpfb("humanservice", "HumanService")
    macro = {"gender": 1.0, "age": 0.5, "muscle": 0.5, "weight": 0.5, "proportions": 0.5, "height": 0.5, "cupsize": 0.5, "firmness": 0.5, "race": {"asian": 0.33, "caucasian": 0.34, "african": 0.33}}
    macro.update(details)
    body = HumanService.create_human(macro_detail_dict=macro)
    HumanService.add_builtin_rig(body, "game_engine")
    proxy = HumanService.add_mhclo_asset(os.path.join(DATA, "proxymeshes", "proxy741", "proxy741.proxy"), body, asset_type="Proxymeshes", subdiv_levels=0)
    arm = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="POSE")
    down = Vector((0, 0, -1)); fwd = Vector((0, -1, 0))
    if pose == "sit":
        for s, sx in (("l", 1), ("r", -1)):
            aim(arm, f"thigh_{s}", Vector((sx * 0.12, -1, -0.08)))
            aim(arm, f"calf_{s}", Vector((sx * 0.05, -0.15, -1)))
            aim(arm, f"foot_{s}", Vector((0, -1, -0.35)))
            aim(arm, f"upperarm_{s}", Vector((sx * 0.25, -0.45, -1)))
            aim(arm, f"lowerarm_{s}", Vector((-sx * 0.25, -1, -0.15)))
    else:
        for s, sx in (("l", 1), ("r", -1)):
            aim(arm, f"upperarm_{s}", Vector((sx * 0.18, 0.02, -1)))
            aim(arm, f"lowerarm_{s}", Vector((sx * 0.05, -0.25, -1)))
    bpy.ops.object.mode_set(mode="OBJECT")
    # the parts, from the weights (before the pose is baked)
    groups = {g.index: g.name for g in proxy.vertex_groups}
    def wsum(v, *pre): return sum(g.weight for g in v.groups if any(groups[g.group].startswith(p) for p in pre))
    me = proxy.data
    head_z = max(v.co.z for v in me.vertices)
    marks = []
    for v in me.vertices:
        armw = min(1.0, wsum(v, "hand", "thumb", "index", "middle", "ring", "pinky") * 1.0 + wsum(v, "lowerarm") * 0.7 + wsum(v, "upperarm") * 0.35)
        skin = min(1.0, wsum(v, "head", "neck") + wsum(v, "hand", "thumb", "index", "middle", "ring", "pinky"))
        legs = min(1.0, wsum(v, "thigh", "calf", "foot", "ball"))
        hair = 1.0 if (wsum(v, "head") > 0.5 and v.co.z > head_z - 0.09 and v.co.y > -0.08) else 0.0
        if hair: skin = 0.0
        marks.append((armw, skin, legs, hair))
    # bake the pose
    bpy.context.view_layer.objects.active = proxy
    for o in bpy.context.selected_objects: o.select_set(False)
    proxy.select_set(True)
    if proxy.data.shape_keys: bpy.ops.object.shape_key_remove(all=True, apply_mix=True)
    for m in list(proxy.modifiers):
        if m.type == "ARMATURE": bpy.ops.object.modifier_apply(modifier=m.name)
        else: proxy.modifiers.remove(m)
    proxy.parent = None
    # colours by vertex (face-corner colours, as FBX carries them)
    ca = me.color_attributes.new("Col", "BYTE_COLOR", "CORNER")
    for poly in me.polygons:
        for li in poly.loop_indices:
            vi = me.loops[li].vertex_index
            ca.data[li].color = (*marks[vi][:3], marks[vi][3])
    # feet on the floor, facing +y in Unity's terms (Blender -y is the front)
    lowest = min(v.co.z for v in me.vertices)
    for v in me.vertices: v.co.z -= lowest
    for o in list(bpy.data.objects):
        if o != proxy: bpy.data.objects.remove(o)
    if PREVIEW:
        bpy.context.scene.display.shading.color_type = "VERTEX"
        preview(os.path.join(PREVIEW, name), views=("three",))
    os.makedirs(OUT, exist_ok=True)
    for lod, ratio in (("", 0.32), ("_far", 0.08)):
        ob = proxy.copy(); ob.data = proxy.data.copy(); bpy.context.scene.collection.objects.link(ob)
        m = ob.modifiers.new("decimate", "DECIMATE"); m.ratio = ratio
        bpy.context.view_layer.objects.active = ob
        for o in bpy.context.selected_objects: o.select_set(False)
        ob.select_set(True)
        bpy.ops.object.modifier_apply(modifier=m.name)
        for poly in ob.data.polygons: poly.use_smooth = True
        tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
        bpy.ops.export_scene.fbx(filepath=os.path.join(OUT, f"{name}{lod}.fbx"), use_selection=True, object_types={"MESH"},
                                 apply_unit_scale=True, apply_scale_options="FBX_SCALE_UNITS", axis_forward="-Z", axis_up="Y", colors_type="LINEAR", mesh_smooth_type="FACE")
        print(f"MADE {name}{lod}: {tris} triangles")
        bpy.data.objects.remove(ob)


for v in VARIANTS:
    build(*v)
print("DONE")
