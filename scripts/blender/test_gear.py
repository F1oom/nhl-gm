import os, sys
sys.path.insert(0, os.path.dirname(__file__))
import bpy
from common import mpfb, clear_scene, preview, DATA
import gear

clear_scene()
HumanService = mpfb("humanservice", "HumanService")
macro = {"gender": 1.0, "age": 0.5, "muscle": 0.72, "weight": 0.55, "proportions": 0.8, "height": 0.62, "cupsize": 0.5, "firmness": 0.5,
         "race": {"asian": 0.0, "caucasian": 1.0, "african": 0.0}}
body = HumanService.create_human(macro_detail_dict=macro)
HumanService.add_builtin_rig(body, "game_engine")
HumanService.set_character_skin(os.path.join(DATA, "skins", "young_caucasian_male", "young_caucasian_male.mhmat"), body, skin_type="MAKESKIN")
HumanService.add_mhclo_asset(os.path.join(DATA, "eyes", "low-poly", "low-poly.mhclo"), body, asset_type="Eyes", subdiv_levels=0)
HumanService.add_mhclo_asset(os.path.join(DATA, "eyebrows", "eyebrow001", "eyebrow001.mhclo"), body, asset_type="Eyebrows", subdiv_levels=0)
arm = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
parts = gear.make_skater_gear(body, arm, goalie=os.environ.get("GOALIE") == "1")
for n, o in parts.items(): print("PART", n, len(o.data.vertices))
print("BODY", len(body.data.vertices))
bpy.context.scene.display.shading.color_type = "MATERIAL"
preview(os.path.join(os.environ["OUT"], "gear"), views=("front", "side", "back", "three"))
