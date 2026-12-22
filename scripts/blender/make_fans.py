"""Makes the crowd's fans in Blender (headless) for the 3D view:

    "C:\\Program Files (x86)\\Steam\\steamapps\\common\\Blender\\blender.exe" -b -P scripts/blender/make_fans.py

Four people (a man, a woman, a heavy man, an older woman), each an MPFB body (CC0) in clothes shaped round it: a sweater,
trousers, shoes, and everything a fan may or may not have (short or long hair, a cap, a toque, a scarf, a drink, a phone).
Each is made at two levels of detail and put into every pose in POSES; the crowd's shader reads the poses from a texture, so
one mesh can sit, clap, stand and throw its arms up. The faces are twelve MPFB heads (CC0 skins) drawn from the front.

Written to unity/Assets/Resources/Crowd: fans.bytes (read by Scripts/FanData.cs, which has the same layout as `write` here)
and faces.png. The body faces -y and is in metres; the file is in Unity's axes (x, up, forward).
"""
import math, os, pickle, struct, subprocess, sys
sys.path.insert(0, os.path.dirname(__file__))
import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from common import mpfb, clear_scene, DATA
import gear
from gear import grid, tube, smoothstep, wsum, X, Y, Z

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = os.environ.get("OUT_DIR") or os.path.join(ROOT, "unity", "Assets", "Resources", "Crowd")
PREVIEW = os.environ.get("PREVIEW")
JOB = (sys.argv + ["--", ""])[(sys.argv + ["--"]).index("--") + 1]  # one part of the work: a kind, "faces0" to "faces3", or "join"
PARTS = os.environ.get("PARTS") or os.path.join(ROOT, ".cache", "fans")  # where the parts wait to be joined

def race(c=0.0, a=0.0, s=0.0): return {"caucasian": c, "african": a, "asian": s}

KINDS = {
    "man": {"gender": 1.0, "weight": 0.56, "muscle": 0.5, "height": 0.55, "race": race(0.34, 0.33, 0.33)},
    "woman": {"gender": 0.0, "weight": 0.5, "muscle": 0.45, "height": 0.46, "race": race(0.34, 0.33, 0.33)},
    "heavy": {"gender": 1.0, "weight": 1.0, "muscle": 0.3, "height": 0.5, "race": race(0.34, 0.33, 0.33)},
    "older": {"gender": 0.0, "weight": 0.72, "muscle": 0.4, "height": 0.42, "age": 0.7, "race": race(0.34, 0.33, 0.33)},
}
# The faces: six men, then six women (Crowd.cs counts on that order).
FACES = [
    ("young_caucasian_male", 1, race(c=1), 0.5, "eyebrow001"), ("middleage_caucasian_male", 1, race(c=1), 0.68, "eyebrow005"), ("old_caucasian_male", 1, race(c=1), 0.9, "eyebrow004"),
    ("young_african_male", 1, race(a=1), 0.5, "eyebrow003"), ("middleage_african_male", 1, race(a=1), 0.68, "eyebrow008"), ("young_asian_male", 1, race(s=1), 0.5, "eyebrow009"),
    ("young_caucasian_female", 0, race(c=1), 0.5, "eyebrow010"), ("middleage_caucasian_female", 0, race(c=1), 0.68, "eyebrow006"), ("old_caucasian_female", 0, race(c=1), 0.9, "eyebrow011"),
    ("young_african_female", 0, race(a=1), 0.5, "eyebrow002"), ("young_asian_female", 0, race(s=1), 0.5, "eyebrow012"), ("middleage_asian_female", 0, race(s=1), 0.68, "eyebrow007"),
]
FACE_W, FACE_LOW, FACE_HIGH, FACE_PX = 0.20, 0.145, 0.105, (160, 200)  # the window on a face: its width, and how far below and above the eyes
# The order of the poses is Crowd.shader's.
POSES = ["lap", "lean", "back", "talk", "drink", "sip", "phone", "clap0", "clap1", "stand", "arms", "fists", "sclap0", "sclap1", "ohno", "walk0", "walk1", "folded"]
TORSO, SLEEVE, SKIN, HEAD, PANTS, SHOES, HAIR, CAP, ACCENT, SCARF, CUP, PHONE, SCREEN = range(13)
ALWAYS, SHORT, LONG, CAPPED, TOQUE, SCARFED, DRINKS, PHONES = range(8)


# --- the poses ---------------------------------------------------------------------------------

def aim(arm, name, direction):
    """Turns a bone so it points along `direction` (armature space), its head where it is."""
    pb = arm.pose.bones[name]; bpy.context.view_layer.update(); cur = pb.matrix.copy()
    rot = (cur.to_3x3() @ Vector((0, 1, 0))).normalized().rotation_difference(Vector(direction).normalized()).to_matrix().to_4x4()
    head = cur.translation.copy(); pb.matrix = Matrix.Translation(head) @ rot @ Matrix.Translation(-head) @ cur; bpy.context.view_layer.update()


def turn(arm, name, axis, deg):
    pb = arm.pose.bones[name]; bpy.context.view_layer.update(); cur = pb.matrix.copy(); head = cur.translation.copy()
    pb.matrix = Matrix.Translation(head) @ Matrix.Rotation(math.radians(deg), 4, axis) @ Matrix.Translation(-head) @ cur; bpy.context.view_layer.update()


def reach(arm, s, at, pole):
    """The arm on side s to a place, from his shoulder: out to his own side, forward, up (in lengths of his arm)."""
    sx = 1 if s == "l" else -1; pb = arm.pose.bones; bpy.context.view_layer.update()
    S, E, H = (pb[f"{n}_{s}"].matrix.translation.copy() for n in ("upperarm", "lowerarm", "hand")); a, b = (E - S).length, (H - E).length
    T = S + Vector((sx * at[0], -at[1], at[2])) * (a + b); d = T - S; L = min(d.length, (a + b) * 0.995); d.normalize(); T = S + d * L
    p = Vector((sx * pole[0], -pole[1], pole[2])); p = (p - d * p.dot(d)).normalized(); k = (a * a - b * b + L * L) / (2 * L); e = S + d * k + p * math.sqrt(max(0.0, a * a - k * k))
    aim(arm, f"upperarm_{s}", e - S); aim(arm, f"lowerarm_{s}", T - e); aim(arm, f"hand_{s}", (T - e).normalized() * 0.9 + d * 0.1)


def legs(arm, spread=0.14, knee=-0.08, tuck=0.12):
    for s, sx in (("l", 1), ("r", -1)):
        aim(arm, f"thigh_{s}", (sx * spread, -1, knee)); aim(arm, f"calf_{s}", (sx * 0.03, tuck if s == "l" else tuck - 0.16, -1)); aim(arm, f"foot_{s}", (sx * 0.15, -1, -0.45))


def lean(arm, deg, up=0.0):
    """Bent forward at the waist by deg, the head lifted again by up."""
    turn(arm, "spine_01", "X", deg * 0.5); turn(arm, "spine_02", "X", deg * 0.3); turn(arm, "spine_03", "X", deg * 0.2); turn(arm, "neck_01", "X", -up * 0.5); turn(arm, "head", "X", -up * 0.5)


def pose(arm, name):
    for pb in arm.pose.bones: pb.matrix_basis = Matrix.Identity(4)
    bpy.context.view_layer.update(); out = (1, -0.6, -0.8); both = lambda at, pole=out: [reach(arm, s, at, pole) for s in "lr"]
    if name in ("lap", "lean", "back", "talk", "drink", "sip", "phone", "clap0", "clap1"): legs(arm, spread={"back": 0.3, "lean": 0.24, "clap0": 0.2, "clap1": 0.2}.get(name, 0.12), tuck=-0.25 if name == "back" else 0.1)
    if name == "lap": lean(arm, 6, 4); both((-0.16, 0.52, -0.66))
    elif name == "lean": lean(arm, 34, 30); both((-0.2, 0.66, -0.5), (1, 0, -0.5))
    elif name == "back": lean(arm, -9, -4); reach(arm, "l", (-0.42, 0.42, -0.36), out); reach(arm, "r", (-0.42, 0.34, -0.30), out)
    elif name == "talk":
        lean(arm, 4, 0); turn(arm, "spine_02", "Z", 14); turn(arm, "neck_01", "Z", 22); turn(arm, "head", "Z", 24); reach(arm, "l", (-0.1, 0.5, -0.66), out); reach(arm, "r", (0.0, 0.62, -0.28), out)
    elif name == "drink": lean(arm, 3, 2); reach(arm, "l", (-0.1, 0.5, -0.66), out); reach(arm, "r", (-0.05, 0.56, -0.40), out)
    elif name == "sip": lean(arm, -3, 8); reach(arm, "l", (-0.1, 0.5, -0.66), out); reach(arm, "r", (-0.26, 0.36, 0.20), (1, 0.1, -0.5))
    elif name == "phone": lean(arm, 10, -20); both((-0.23, 0.56, -0.24))
    elif name in ("clap0", "clap1"): lean(arm, 8, 8); both((-0.08 if name == "clap0" else -0.29, 0.6, -0.12))
    elif name == "stand": lean(arm, 2); both((0.12, 0.10, -0.97), (0.6, -1, 0))
    elif name == "arms": lean(arm, -5, 10); both((0.36, 0.06, 0.93), (1, -0.2, -0.3)); turn(arm, "clavicle_l", "Y", -14); turn(arm, "clavicle_r", "Y", 14)
    elif name == "fists":
        lean(arm, 3, 6); reach(arm, "r", (0.12, 0.22, 0.90), (1, 0, -0.2)); reach(arm, "l", (0.12, 0.5, 0.18), (1, -0.4, -0.7))
    elif name in ("sclap0", "sclap1"): lean(arm, 4, 4); both((-0.06 if name == "sclap0" else -0.29, 0.6, 0.02))
    elif name == "ohno": lean(arm, 5, 10); both((-0.13, 0.14, 0.50), (1, 0.15, 0.25))
    elif name in ("walk0", "walk1"):
        a, b = ("l", "r") if name == "walk0" else ("r", "l"); lean(arm, 5, 3)
        for s, f in ((a, 1), (b, -1)):
            aim(arm, f"thigh_{s}", (0, -0.42 * f, -1)); aim(arm, f"calf_{s}", (0, 0.05 if f > 0 else 0.62, -1)); reach(arm, s, (0.12, -0.30 * f + 0.1, -0.9), (0.6, -1, 0))
    elif name == "folded": lean(arm, -1); reach(arm, "l", (-0.42, 0.40, -0.34), out); reach(arm, "r", (-0.42, 0.32, -0.28), out)
    # standing, he's in front of his seat: his feet where they were
    return 0.28 if name in POSES[9:15] else 0.0


# --- what he wears -------------------------------------------------------------------------------

def person(details, face=None):
    clear_scene(); HS = mpfb("humanservice", "HumanService")
    macro = {"gender": 1.0, "age": 0.5, "muscle": 0.5, "weight": 0.5, "proportions": 0.5, "height": 0.5, "cupsize": 0.45, "firmness": 0.5, "race": race(1)}; macro.update(details)
    body = HS.create_human(macro_detail_dict=macro); HS.add_builtin_rig(body, "game_engine")
    if face:
        HS.set_character_skin(os.path.join(DATA, "skins", face[0], f"{face[0]}.mhmat"), body, skin_type="MAKESKIN")
        HS.add_mhclo_asset(os.path.join(DATA, "eyes", "low-poly", "low-poly.mhclo"), body, asset_type="Eyes", subdiv_levels=0)
        HS.add_mhclo_asset(os.path.join(DATA, "eyebrows", face[4], f"{face[4]}.mhclo"), body, asset_type="Eyebrows", subdiv_levels=0)
    J = gear.bake_in_place(body); arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    return body, arm, J["joint-l-eye"].z


def piece(body, arm, keep, out=0.0, smooth=0, tris=100):
    """A part of his own skin, moved out by `out` and thinned to about `tris` triangles, on his own weights."""
    ob = gear.baked_copy(body, "piece"); gear.keep_only(ob, keep)
    if out or smooth: gear.push(ob, out if callable(out) else (lambda co, w: out), smooth, 0.6)
    n = sum(len(p.vertices) - 2 for p in ob.data.polygons); m = ob.modifiers.new("d", "DECIMATE"); m.ratio = min(1.0, tris / max(1, n)); bpy.context.view_layer.objects.active = ob
    bpy.ops.object.modifier_move_to_index(modifier=m.name, index=0); bpy.ops.object.modifier_apply(modifier=m.name)
    if not any(m.type == "ARMATURE" for m in ob.modifiers): ob.modifiers.new("Armature", "ARMATURE").object = arm
    return ob


def rows_by(v, lo, hi, n): return [lo + (hi - lo) * i / (n - 1) for i in range(n)]


def make_parts(body, arm, eye, low):
    """[(object, slot, option)]; low: the lighter version for the middle rows."""
    B = gear.Body(body); L = gear.landmarks(arm); k = 0.42 if low else 1.0; parts = []; add = lambda ob, slot, opt=ALWAYS: parts.append((ob, slot, opt))
    fingers = ("hand", "thumb", "index", "middle", "ring", "pinky")
    # the sweater: a loft from the hips to the collar, hanging straight
    N, R = (8, 5) if low else (16, 10); dirs = [2 * math.pi * (j + 0.5) / N - math.pi / 2 for j in range(N)]; hem, top = L["hip"] - 0.05, L["shoulder_l"].z - 0.03
    pts = B.pick(lambda p, w: wsum(w, "spine", "clavicle", "pelvis", "neck", "thigh", "breast") > 0.5 and wsum(w, "upperarm") < 0.35 and abs(p.x) < 0.27); zs = rows_by(0, hem, top, R); rs = []
    for z in zs: rs.append([x + 0.026 + 0.012 * (1 - smoothstep(hem, hem + 0.14, z)) for x in B.around(pts, Vector((0, -0.02, max(z, L["hip"] - 0.05))), X, Y, N, h=0.035)])
    for i in range(R - 2, -1, -1): rs[i] = [max(a, b - 0.012) for a, b in zip(rs[i], rs[i + 1])]
    rings = [[Vector((math.cos(a) * q, -0.02 + math.sin(a) * q, z)) for a, q in zip(dirs, r)] for z, r in zip(zs, rs)]; last = rings[-1]; C = 2 if low else 4
    collar = [min(0.085, x + 0.010) for x in B.around(B.pick(lambda p, w: wsum(w, "neck", "head", "spine_03") > 0.5 and abs(p.x) < 0.1), Vector((0, -0.012, L["neck"] + 0.012)), X, Y, N, h=0.02)]
    for i in range(1, C + 1):
        t = i / C; ring = []
        for a, p, q in zip(dirs, last, [(x + y) / 2 for x, y in zip(collar, collar[1:] + collar[:1])]):
            hole = Vector((math.cos(a) * q, -0.012 + math.sin(a) * q, L["neck"] + 0.012 - 0.025 * smoothstep(0.2, 1, -math.sin(a)))); f = p.lerp(hole, t); ring.append(Vector((f.x, f.y, p.z + (hole.z - p.z) * (1 - (1 - t) ** 1.7))))
        rings.append(ring)
    t = grid("Torso", rings, "x"); 
    def drape(co, w):
        # in front, the hem lies on his legs when he sits
        share = 0.75 * (1 - smoothstep(hem + 0.01, hem + 0.13, co.z)) * smoothstep(0.0, -0.06, co.y); out = {k_: x * (1 - share) for k_, x in w.items()}
        l = smoothstep(-0.07, 0.07, co.x); out["thigh_l"] = out.get("thigh_l", 0) + share * l; out["thigh_r"] = out.get("thigh_r", 0) + share * (1 - l); return out
    B.dress(t, arm, ("spine", "clavicle", "pelvis", "neck"), drape, soft=3); add(t, TORSO)
    for s, sx in (("l", 1), ("r", -1)):
        S, E, H = L[f"shoulder_{s}"], L[f"elbow_{s}"], L[f"wrist_{s}"]; n = 4 if low else 8
        ap = B.pick(lambda p, w: wsum(w, f"upperarm_{s}", f"lowerarm_{s}", f"clavicle_{s}") > 0.55 and p.x * sx > 0.10)
        path = [S - Vector((sx * 0.075, 0, 0.012)), S.lerp(E, 0.2), E, H] if low else [S - Vector((sx * 0.075, 0, 0.012)), S - Vector((sx * 0.02, 0, 0.004)), S.lerp(E, 0.25), S.lerp(E, 0.7), E, E.lerp(H, 0.45), E.lerp(H, 0.93), H]; rr = []; u = Y
        for i, c in enumerate(path):
            d = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized(); u = (u - d * u.dot(d)).normalized(); v = d.cross(u); r = [min(x, 0.075) + 0.013 for x in B.around(ap, c, u, v, n, h=0.03, floor=0.028)]
            if i == len(path) - 1: r = [x * 0.86 for x in r]
            if i == 0: r = [0.034] * n
            elif i == 1: r = [min(x, 0.066) for x in r]
            rr.append([c + u * (math.cos(2 * math.pi * j / n) * q) + v * (math.sin(2 * math.pi * j / n) * q) for j, q in enumerate(r)])
        ob = grid(f"Sleeve_{s}", rr, "x", cap0=True); B.dress(ob, arm, (f"upperarm_{s}", f"lowerarm_{s}", f"clavicle_{s}"), soft=1); add(ob, SLEEVE)
        hand = piece(body, arm, lambda i, co, w: wsum(w, *[f"{x}_" for x in fingers]) > 0.45 and co.x * sx > 0, tris=10 if low else 80)
        # (the fingers move with the hand)
        for g in list(hand.vertex_groups): hand.vertex_groups.remove(g)
        hand.vertex_groups.new(name=f"hand_{s}").add(range(len(hand.data.vertices)), 1.0, "REPLACE"); add(hand, SKIN)
        foot = [v.co.copy() for v, w in zip(body.data.vertices, gear.weights(body)) if wsum(w, f"foot_{s}", f"ball_{s}") > 0.5 and v.co.z < L["ankle"] + 0.03]
        bm = bmesh.new(); mid = sum(foot, Vector()) / len(foot)
        for p in foot: q = mid + (p - mid) * 1.09; q.z = max(q.z, -0.012); bm.verts.new(q)
        bmesh.ops.convex_hull(bm, input=bm.verts); bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS"); me = bpy.data.meshes.new("Shoe"); bm.to_mesh(me); bm.free(); shoe = bpy.data.objects.new("Shoe", me); bpy.context.scene.collection.objects.link(shoe)
        m = shoe.modifiers.new("d", "DECIMATE"); m.ratio = min(1, (12 if low else 48) / max(1, len(me.polygons))); bpy.context.view_layer.objects.active = shoe; bpy.ops.object.modifier_apply(modifier="d")
        gear.on_bone(shoe, arm, f"foot_{s}"); add(shoe, SHOES)
    add(piece(body, arm, lambda i, co, w: wsum(w, "thigh", "calf", "pelvis", "foot") > 0.5 and L["ankle"] - 0.02 < co.z < L["hip"] + 0.04, out=lambda co, w: (0.012 + 0.014 * (1 - smoothstep(L["ankle"], L["knee"], co.z))) * (1 - smoothstep(L["hip"] - 0.12, L["hip"] - 0.02, co.z)) - 0.006 * smoothstep(L["hip"] - 0.06, L["hip"], co.z), smooth=6, tris=88 if low else 300), PANTS)
    add(piece(body, arm, lambda i, co, w: wsum(w, "head", "neck") > 0.4 and co.z > L["neck"] - 0.06 and abs(co.x) < 0.085, tris=70 if low else 380), HEAD)

    # hair and hats: a skull of rings from an edge up to the crown
    hp = B.pick(lambda p, w: wsum(w, "head") > 0.5); hx, y0, y1, crown = gear.head_size(B, L); cy = (y0 + y1) / 2 + 0.008; n = 7 if low else 16; tab = {}

    def radius(z, j):
        z = round(z, 3)
        if z not in tab: tab[z] = B.around(hp, Vector((0, cy, z)), X, Y, n, h=0.014, floor=0.03)
        return tab[z][j]

    def shell(name, edge, lift, slot, opt, rows, hang=None, wide=0.0):
        rows = max(3, int(rows * (0.6 if low else 1))); rr = []; flare = eye + 0.02
        for i in range(rows):
            t = i / rows; ring = []
            for j in range(n):
                a = 2 * math.pi * j / n; back = math.degrees(math.acos(max(-1, min(1, -math.sin(a))))); e = edge(back); z = e + (crown - 0.012 - e) * math.sin(t * math.pi / 2)  # (back: 0 at the face, 180 behind)
                q = radius(max(z, flare - 0.03), j) + lift * (1 - 0.25 * t)
                if hang and z < flare: q += hang * (flare - z)
                q = min(q, (max(hx, (y1 - y0) / 2) + lift) * 1.04 * math.sqrt(max(0.0, 1 - max(0.0, (z + lift * t * 0.8 - flare) / (crown + lift - flare)) ** 2.2)))
                ring.append(Vector((math.cos(a) * q * (1 + wide), cy + math.sin(a) * q, z + lift * t * 0.8)))
            rr.append(ring)
        tip = Vector((0, cy, crown + lift)); rr.append([Vector((tip.x + (p.x - tip.x) * 0.45, tip.y + (p.y - tip.y) * 0.45, p.z + (tip.z - p.z) * 0.8)) for p in rr[-1]])
        ob = grid(name, rr, "x", cap1=True); me = ob.data; me.vertices[len(me.vertices) - 1].co = tip; return ob, rr
    line = lambda pts_: (lambda d: next(u + (v - u) * smoothstep(a, b, d) for (a, u), (b, v) in zip(pts_, pts_[1:]) if d <= b))
    h, _ = shell("Short", line([(0, eye + 0.075), (45, eye + 0.062), (72, eye + 0.0), (95, eye - 0.012), (120, eye - 0.055), (180, eye - 0.075)]), 0.013, HAIR, SHORT, 5); gear.on_bone(h, arm, "head"); add(h, HAIR, SHORT)
    h, _ = shell("Long", line([(0, eye + 0.072), (40, eye + 0.05), (62, eye - 0.06), (85, eye - 0.17), (120, eye - 0.21), (180, eye - 0.23)]), 0.018, HAIR, LONG, 8, hang=0.10); B.dress(h, arm, ("head", "neck"), soft=1)
    # (it hangs from the head: only its ends follow the neck)
    for g in list(h.vertex_groups): h.vertex_groups.remove(g)
    gh, gn = h.vertex_groups.new(name="head"), h.vertex_groups.new(name="neck_01")
    for v in h.data.vertices: w = 0.7 * (1 - smoothstep(eye - 0.22, eye - 0.10, v.co.z)); gh.add([v.index], 1 - w, "REPLACE"); gn.add([v.index], w, "REPLACE")
    add(h, HAIR, LONG)
    c, rr = shell("Cap", line([(0, eye + 0.055), (180, eye + 0.030)]), 0.021, CAP, CAPPED, 5); gear.on_bone(c, arm, "head"); add(c, CAP, CAPPED)
    front = eye + 0.058; m = 4 if low else 7; brim = []
    for out_, dz in ((0.0, 0.0), (0.05, -0.004), (0.078, -0.016)):
        ring = []
        for j in range(m):
            a = math.radians(-90 + 118 * (j / (m - 1) - 0.5)); q = radius(round(front, 3), int(round((a % (2 * math.pi)) / (2 * math.pi) * n)) % n) + 0.018; side = abs(j / (m - 1) - 0.5) * 2; ring.append(Vector((math.cos(a) * q, cy + math.sin(a) * q - out_ * (1 - side ** 2.4), front + dz - 0.012 * side ** 2)))
        brim.append(ring)
    b = grid("Brim", brim, "x", closed=False); gear.solid(b, 0.006); gear.on_bone(b, arm, "head"); add(b, ACCENT, CAPPED)
    q, rr = shell("Toque", line([(0, eye + 0.045), (90, eye + 0.018), (180, eye - 0.02)]), 0.024, CAP, TOQUE, 5); gear.on_bone(q, arm, "head"); add(q, CAP, TOQUE)
    band = grid("Fold", [[p + (p - Vector((0, cy, p.z))).normalized() * o_ + Z * dz for p in rr[0]] for o_, dz in ((0.0, -0.004), (0.009, 0.0), (0.009, 0.032), (0.0, 0.040))], "x"); gear.on_bone(band, arm, "head"); add(band, ACCENT, TOQUE)
    pom = bpy.data.meshes.new("Pom"); bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.034, matrix=Matrix.Translation((0, cy, crown + 0.045))); bm.to_mesh(pom); bm.free(); pom = bpy.data.objects.new("Pom", pom); bpy.context.scene.collection.objects.link(pom); gear.on_bone(pom, arm, "head"); add(pom, ACCENT, TOQUE)
    # a scarf: round the neck, and one end down the front
    ring = [Vector((math.sin(a) * 0.092, -0.022 - math.cos(a) * 0.088, L["neck"] + 0.028 + 0.012 * -math.cos(a))) for a in (2 * math.pi * j / (6 if low else 10) for j in range(6 if low else 10))]
    s1 = tube("Scarf", [*ring, ring[0]], 0.034, "x", n=4 if low else 6, caps=False); zf = L["neck"] - 0.02; chest = lambda z: B.around(pts, Vector((0, -0.02, z)), X, Y, 16, h=0.035)[12] + 0.05
    s2 = grid("Tail", [[Vector((0.045 + 0.034 * e, -0.02 - max(0.10, chest(z)) - 0.004, z)) for e in (-1, 1)] for z in (zf, zf - 0.12, zf - 0.26, zf - 0.38)], "x", closed=False)
    for ob in (s1, s2): gear.solid(s2, 0.012) if ob is s2 else None; B.dress(ob, arm, ("spine", "neck", "clavicle"), soft=1); add(ob, SCARF, SCARFED)
    # a drink in his right hand and a phone between both (it rides on the right)
    db = arm.data.bones; hr, ix, pk = db["hand_r"].head_local, db["index_01_r"].head_local, db["pinky_01_r"].head_local; palm = (hr + ix + pk) / 3; along = ((ix + pk) / 2 - hr).normalized(); up = (ix - pk).normalized(); side = along.cross(up)
    side = side if side.z < 0 else -side; o = palm + side * 0.045 + along * 0.02
    cup = grid("Cup", [[o + up * h_ + along * (math.cos(a) * r_) + side * (math.sin(a) * r_) for a in (2 * math.pi * j / (5 if low else 8) for j in range(5 if low else 8))] for h_, r_ in ((-0.075, 0.032), (0.075, 0.043))], "x", cap0=True, cap1=True)
    gear.on_bone(cup, arm, "hand_r"); add(cup, CUP, DRINKS)
    o = palm + along * 0.075 + side * 0.03
    for off, slot, w_, h_ in ((0.0, PHONE, 0.037, 0.074), (-0.006, SCREEN, 0.033, 0.068)):
        ph = gear.slab("Phone", [(-w_, -h_), (w_, -h_), (w_, h_), (-w_, h_)], along, up, side, o - side * 0, 0.008 if slot == PHONE else 0.002, "x")
        if slot == SCREEN:
            for v in ph.data.vertices: v.co += side * -0.006
        gear.on_bone(ph, arm, "hand_r"); add(ph, slot, PHONES)
    if low: parts = [x for x in parts if x[2] in (ALWAYS, SHORT, LONG, CAPPED, TOQUE) and not (x[2] == TOQUE and x[1] == ACCENT)]
    return parts, L


def gather(parts, arm, L, eye):
    """Every part in every pose: per vertex (u, v, slot, option), (shade, face), and its places and normals."""
    uv, col, tri, place, norm = [], [], [], [[] for _ in POSES], [[] for _ in POSES]; at = 0
    chin = L["neck"]; hem, top = L["hip"] - 0.05, L["shoulder_l"].z + 0.05
    for ob, slot, opt in parts:
        me = ob.data
        for p in me.polygons: p.use_smooth = slot not in (PHONE, SCREEN)
        for v in me.vertices:
            c, n = v.co, v.normal; u, w, face = c.x, 0.0, 0.0
            if slot == TORSO: u, w = c.x + (4 if n.y > 0 else 0), (c.z - hem) / (top - hem)
            elif slot == SLEEVE:
                s = "l" if c.x > 0 else "r"; S, E, H = L[f"shoulder_{s}"], L[f"elbow_{s}"], L[f"wrist_{s}"]; w = 0.5 * min(1, max(0, (c - S).dot(E - S) / (E - S).length_squared)) + 0.5 * min(1, max(0, (c - E).dot(H - E) / (H - E).length_squared))
            elif slot == HEAD: u, w = c.x / FACE_W + 0.5, (c.z - eye + FACE_LOW) / (FACE_LOW + FACE_HIGH); face = smoothstep(0.02, 0.45, -n.y / max(0.05, math.hypot(n.x, n.y))) if c.y < L["head_y"] + 0.005 else 0.0
            elif slot == SCARF: w = c.z - L["neck"] + (c.x + 0.1 if abs(c.z - L["neck"]) < 0.05 else 0)
            uv.append((u, w, slot, opt)); col.append([1.0, face])
        me.calc_loop_triangles(); tri += [tuple(at + i for i in t.vertices) for t in me.loop_triangles]; at += len(me.vertices)
    for k, name in enumerate(POSES):
        ahead = pose(arm, name); dg = bpy.context.evaluated_depsgraph_get(); floor = 1e9; ps, ns = [], []
        for ob, slot, opt in parts:
            ev = ob.evaluated_get(dg); me = ev.to_mesh(); mw = ev.matrix_world
            for v in me.vertices: ps.append(mw @ v.co); ns.append((mw.to_3x3() @ v.normal).normalized())
            if slot == SHOES: floor = min(floor, min((mw @ v.co).z for v in me.vertices))
            ev.to_mesh_clear()
        place[k] = [p - Z * floor - Y * ahead for p in ps]; norm[k] = ns
    # how open each place is to the light, sitting down (what is optional shades nothing)
    solid_ = [t for t in tri if uv[t[0]][3] in (ALWAYS,)]; tree = BVHTree.FromPolygons(place[0], solid_); rays = []
    for i in range(40): z = 1 - (i + 0.5) / 40; a = i * 2.39996; r = math.sqrt(1 - z * z); rays.append(Vector((math.cos(a) * r, math.sin(a) * r, z)))
    for i, (p, n) in enumerate(zip(place[0], norm[0])):
        q = Z.rotation_difference(n); hit = got = 0
        for r in rays:
            d = q @ r; w = max(0.05, 0.6 + d.z); got += w
            if tree.ray_cast(p + n * 0.006, d, 0.7)[0] is not None: hit += w
        col[i][0] = 0.42 + 0.58 * (1 - hit / got) ** 0.8
    return {"uv": uv, "col": col, "tri": tri, "place": place, "norm": norm}


def write(path, kinds, skins):
    """Little-endian. "FAN1", kinds, versions of each, poses, faces; each face's skin (3 floats); then for each kind and version: vertices, triangles; per
    vertex 4 floats and 2 bytes; for each pose, per vertex 3 int16 (eighths of a millimetre) and 3 int8; then 3 uint16 a triangle."""
    with open(path, "wb") as f:
        f.write(b"FAN1" + struct.pack("<4i", len(kinds), 2, len(POSES), len(skins)))
        for s in skins: f.write(struct.pack("<3f", *s))
        for versions in kinds:
            for m in versions:
                f.write(struct.pack("<2i", len(m["uv"]), len(m["tri"])))
                for u, c in zip(m["uv"], m["col"]): f.write(struct.pack("<4f2B", *u, *(int(min(1, max(0, x)) * 255 + 0.5) for x in c)))
                # Unity: x mirrored with the forward axis (Blender -y), so the triangles keep their winding turned
                for ps, ns in zip(m["place"], m["norm"]):
                    f.write(b"".join(struct.pack("<3h3b", *(int(max(-32767, min(32767, x * 8000))) for x in (-p.x, p.z, -p.y)), *(int(max(-127, min(127, x * 127))) for x in (-n.x, n.z, -n.y))) for p, n in zip(ps, ns)))
                f.write(b"".join(struct.pack("<3H", a, b, c) for a, b, c in m["tri"]))


# --- the faces -----------------------------------------------------------------------------------

def draw_faces(folder, which):
    """Each face straight from the front, evenly lit."""
    for i in which:
        f = FACES[i]
        body, arm, eye = person({"gender": f[1], "race": f[2], "age": f[3]}, f); sc = bpy.context.scene; sc.render.engine = "BLENDER_WORKBENCH"; sh = sc.display.shading; sh.light = "STUDIO"; sh.color_type = "TEXTURE"; sh.show_shadows = False; sh.show_cavity = False; sh.show_specular_highlight = False
        sh.light = "FLAT"; sc.view_settings.view_transform = "Standard"; sc.render.resolution_x, sc.render.resolution_y = FACE_PX; sc.render.film_transparent = False; sc.world = bpy.data.worlds.new("w")
        cd = bpy.data.cameras.new("c"); cd.type = "ORTHO"; cd.ortho_scale = FACE_LOW + FACE_HIGH; cam = bpy.data.objects.new("c", cd); sc.collection.objects.link(cam); sc.camera = cam; cam.location = (0, -2, eye + (FACE_HIGH - FACE_LOW) / 2); cam.rotation_euler = (math.radians(90), 0, 0)
        p = os.path.join(folder, f"face{i}.png"); sc.render.filepath = p; bpy.ops.render.render(write_still=True)


def atlas(files, out):
    """The faces in one picture, two rows of six; returns the colour of each one's skin (for hands and necks)."""
    import numpy as np
    W, H = FACE_PX; big = np.zeros((H * 2, W * 6, 4), dtype=np.float32); big[..., 3] = 1; skins = []
    for i, p in enumerate(files):
        im = bpy.data.images.load(p); im.colorspace_settings.name = "Non-Color"; px = np.array(im.pixels[:], dtype=np.float32).reshape(H, W, 4)
        cheek = np.concatenate([px[int(H * 0.40):int(H * 0.50), int(W * 0.26):int(W * 0.36), :3].reshape(-1, 3), px[int(H * 0.40):int(H * 0.50), int(W * 0.64):int(W * 0.74), :3].reshape(-1, 3)]); skin = np.median(cheek, axis=0); skins.append(tuple(float(x) for x in skin))
        # past the edge of the face, its own skin (no dark rim where the picture meets the side of the head)
        bg = np.abs(px[..., :3] - px[-1, 0, :3]).sum(axis=2) < 0.08; px[bg, :3] = skin; r, c = i // 6, i % 6; big[r * H:(r + 1) * H, c * W:(c + 1) * W, :3] = px[..., :3]
    im = bpy.data.images.new("faces", W * 6, H * 2, alpha=False); im.colorspace_settings.name = "Non-Color"; im.pixels[:] = big.ravel(); im.filepath_raw = out; im.file_format = "PNG"; im.save()
    return skins


def look(path, m, poses, opts):
    """A preview: some of the poses side by side, coloured by part, wearing `opts`."""
    clear_scene(); colors = [(.1, .16, .5), (.1, .16, .5), (.8, .6, .48), (.85, .64, .5), (.12, .13, .18), (.05, .05, .05), (.2, .12, .07), (.6, .08, .1), (.95, .95, .95), (.8, .1, .1), (.9, .9, .9), (.05, .05, .05), (.5, .8, 1)]
    for i, name in enumerate(poses):
        k = POSES.index(name); keep = {ALWAYS, *opts[i % len(opts)]}; t = [x for x in m["tri"] if m["uv"][x[0]][3] in keep]; me = bpy.data.meshes.new(name); me.from_pydata([p + X * (i * 1.05) for p in m["place"][k]], [], t)
        for s, c in enumerate(colors): mat = bpy.data.materials.get(f"m{s}") or bpy.data.materials.new(f"m{s}"); mat.diffuse_color = (*c, 1); me.materials.append(mat)
        for p, x in zip(me.polygons, t): p.material_index = int(m["uv"][x[0]][2]); p.use_smooth = True
        ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    sc = bpy.context.scene; sc.render.engine = "BLENDER_WORKBENCH"; sh = sc.display.shading; sh.light = "STUDIO"; sh.color_type = "MATERIAL"; sh.show_cavity = True; sc.world = bpy.data.worlds.new("w")
    n = len(poses); sc.render.resolution_x, sc.render.resolution_y = 1900, int(1900 / n / 1.05 * 2.5); cd = bpy.data.cameras.new("c"); cd.type = "ORTHO"; cd.ortho_scale = n * 1.05; cam = bpy.data.objects.new("c", cd); sc.collection.objects.link(cam); sc.camera = cam
    a = math.radians(28); mid = Vector(((n - 1) * 1.05 / 2, -0.2, 1.05)); cam.location = mid + Vector((math.sin(a) * 9, -math.cos(a) * 9, 2.0)); cam.rotation_euler = (mid - cam.location).to_track_quat("-Z", "Y").to_euler(); cd.ortho_scale = n * 1.0
    sc.render.filepath = path; bpy.ops.render.render(write_still=True)


def make_kind(name):
    versions = []
    for low in (False, True):
        body, arm, eye = person(KINDS[name]); parts, L = make_parts(body, arm, eye, low); m = gather(parts, arm, L, eye); versions.append(m)
        always = sum(1 for t in m["tri"] if m["uv"][t[0]][3] == ALWAYS); print(f"MADE {name}{'_low' if low else ''}: {len(m['uv'])} points, {len(m['tri'])} triangles, {always} without the extras")
    if PREVIEW:
        o = [[SHORT], [LONG], [SHORT, CAPPED], [SHORT, TOQUE, SCARFED], [SHORT, DRINKS], [LONG, DRINKS], [LONG, PHONES]] if name in ("man", "heavy") else [[LONG], [LONG, TOQUE], [SHORT], [LONG, SCARFED], [LONG, DRINKS], [SHORT, DRINKS], [LONG, PHONES]]
        for tag, v, ps in (("1", 0, POSES[:9]), ("2", 0, POSES[9:]), ("low", 1, POSES[:9])): look(os.path.join(PREVIEW, f"fan_{name}_{tag}.png"), versions[v], ps, o)
    for m in versions:
        for k in ("place", "norm"): m[k] = [[Vector(p).to_tuple() for p in ps] for ps in m[k]]
    with open(os.path.join(PARTS, f"{name}.pickle"), "wb") as f: pickle.dump(versions, f)


def join():
    kinds = [pickle.load(open(os.path.join(PARTS, f"{k}.pickle"), "rb")) for k in KINDS]
    for versions in kinds:
        for m in versions:
            for k in ("place", "norm"): m[k] = [[Vector(p) for p in ps] for ps in m[k]]
    skins = atlas([os.path.join(PARTS, f"face{i}.png") for i in range(len(FACES))], os.path.join(OUT, "faces.png")); out = os.path.join(OUT, "fans.bytes"); write(out, kinds, skins); print(f"MADE fans.bytes: {os.path.getsize(out) / 1024:.0f} KB")


os.makedirs(OUT, exist_ok=True); os.makedirs(PARTS, exist_ok=True)
if JOB in KINDS: make_kind(JOB)
elif JOB.startswith("faces"): draw_faces(PARTS, range(int(JOB[5:]), len(FACES), 4))
elif JOB == "join": join()
else:
    # everything: the parts side by side, then joined
    run = lambda job: subprocess.Popen([bpy.app.binary_path, "-b", "-P", os.path.abspath(__file__), "--", job], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors="replace")
    for jobs in ([*KINDS, *(f"faces{i}" for i in range(4))], ["join"]):
        for job, p in [(j, run(j)) for j in jobs]:
            said = p.communicate()[0].splitlines(); print("\n".join(x for x in said if x.startswith("MADE") or "Error" in x))
print("DONE")
