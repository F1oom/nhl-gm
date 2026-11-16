import os, sys
sys.path.insert(0, os.path.dirname(__file__))
import bpy
from common import mpfb, clear_scene, preview, DATA

clear_scene()
HumanService = mpfb("humanservice", "HumanService")
macro = {"gender": 1.0, "age": 0.5, "muscle": 0.72, "weight": 0.55, "proportions": 0.8, "height": 0.62, "cupsize": 0.5, "firmness": 0.5,
         "race": {"asian": 0.0, "caucasian": 1.0, "african": 0.0}}
body = HumanService.create_human(macro_detail_dict=macro)
HumanService.add_builtin_rig(body, "game_engine")
HumanService.set_character_skin(os.path.join(DATA, "skins", "young_caucasian_male", "young_caucasian_male.mhmat"), body, skin_type="MAKESKIN")
HumanService.add_mhclo_asset(os.path.join(DATA, "eyes", "low-poly", "low-poly.mhclo"), body, asset_type="Eyes", subdiv_levels=0)
HumanService.add_mhclo_asset(os.path.join(DATA, "eyebrows", "eyebrow001", "eyebrow001.mhclo"), body, asset_type="Eyebrows", subdiv_levels=0)
HumanService.add_mhclo_asset(os.path.join(DATA, "hair", "short02", "short02.mhclo"), body, asset_type="Hair", subdiv_levels=0)
for o in bpy.data.objects:
    print("OBJ", o.name, o.type, len(o.data.vertices) if o.type == "MESH" else "", [m.name for m in getattr(o, "modifiers", [])])
arm = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
print("BONES", [b.name for b in arm.data.bones])
print("DIMS", body.dimensions[:])
preview(os.path.join(os.environ["OUT"], "body"))
