import os, sys
sys.path.insert(0, os.path.dirname(__file__))
import bpy
from common import mpfb, clear_scene, DATA
import gear
clear_scene()
HumanService = mpfb("humanservice", "HumanService")
body = HumanService.create_human(macro_detail_dict={"gender": 1.0, "age": 0.5, "muscle": 0.72, "weight": 0.55, "proportions": 0.8, "height": 0.62, "cupsize": 0.5, "firmness": 0.5, "race": {"asian": 0.0, "caucasian": 1.0, "african": 0.0}})
HumanService.add_builtin_rig(body, "game_engine")
arm = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
L = gear.landmarks(arm)
print("LM", {k: (round(v, 3) if isinstance(v, float) else tuple(round(x, 3) for x in v)) for k, v in L.items()})
c = gear.baked_copy(body, "c")
w = gear.weights(c)
hv = [v.co for v in c.data.vertices if gear.wsum(w[v.index], "head") > 0.5]
print("HEADV", len(hv), "z", round(min(v.z for v in hv), 3), round(max(v.z for v in hv), 3), "y", round(min(v.y for v in hv), 3), round(max(v.y for v in hv), 3))
print("ARMLOC", tuple(arm.location), tuple(body.location), body.parent.name if body.parent else None)
b = arm.data.bones["head"]; print("HEADBONE", tuple(arm.matrix_world @ b.head_local), tuple(arm.matrix_world @ b.tail_local))
