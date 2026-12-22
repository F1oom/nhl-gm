"""Hockey gear grown from an MPFB body, so it moves with the same bones (scripts/blender/make_players.py).

Each piece is a copy of the part of the body that certain bones move, pushed out along the
normals to the thickness of the gear underneath (shoulder pads, elbow pads, breezers, shin
guards), smoothed so the anatomy under it disappears, and given a little thickness. The
body itself is then cut down to what shows: the head and neck.
"""
import math
import bmesh
import bpy
from mathutils import Vector, Matrix, noise


def baked_copy(body, name):
    """A copy of the body with its shape (MPFB's targets) and the helper mask applied, still weighted to the rig."""
    ob = body.copy(); ob.data = body.data.copy(); ob.name = name
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    for o in bpy.context.selected_objects: o.select_set(False)
    ob.select_set(True)
    if ob.data.shape_keys:
        bpy.ops.object.shape_key_remove(all=True, apply_mix=True)
    for m in list(ob.modifiers):
        if m.type == "MASK":
            bpy.ops.object.modifier_apply(modifier=m.name)
    return ob


def weights(ob):
    """vertex index -> {group name: weight}"""
    names = {g.index: g.name for g in ob.vertex_groups}
    return [{names[g.group]: g.weight for g in v.groups} for v in ob.data.vertices]


def keep_only(ob, keep):
    """Delete every vertex for which keep(index, co, weights) is false."""
    w = weights(ob)
    bm = bmesh.new(); bm.from_mesh(ob.data); bm.verts.ensure_lookup_table()
    drop = [v for v in bm.verts if not keep(v.index, v.co, w[v.index])]
    bmesh.ops.delete(bm, geom=drop, context="VERTS")
    bm.to_mesh(ob.data); bm.free()
    ob.data.update()


def smooth_normals(ob, passes=10):
    """The vertex normals, each averaged with its neighbours' a few times. A hull folds into thin fins where it closes
    off (the shoulder end of a sleeve), and there neighbouring normals point nearly opposite ways: moved along
    them, the surface tears through itself (the dark streaks). Averaged, the offset stays one smooth sheet."""
    me = ob.data; me.update()
    bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
    n = [v.normal.copy() for v in bm.verts]
    nb = [[e.other_vert(v).index for e in v.link_edges] for v in bm.verts]
    bm.free()
    for _ in range(passes):
        n = [sum((n[j] for j in nb[i]), n[i].copy()).normalized() for i in range(len(n))]
    return n


def push(ob, amount, iterations=0, smooth=0.0):
    """Move each vertex out along its (smoothed) normal by amount(co, weights) metres, then (optionally) smooth."""
    w = weights(ob)
    me = ob.data
    norms = smooth_normals(ob)
    for v in me.vertices:
        v.co += norms[v.index] * amount(v.co, w[v.index])
    if iterations:
        m = ob.modifiers.new("smooth", "LAPLACIANSMOOTH")
        m.iterations = iterations; m.lambda_factor = smooth; m.use_volume_preserve = True
        m.use_normalized = True
        bpy.context.view_layer.objects.active = ob
        # keep the armature modifier last
        bpy.ops.object.modifier_move_to_index(modifier=m.name, index=0)
        bpy.ops.object.modifier_apply(modifier=m.name)


def hull(ob):
    """Wrap a part in its convex hull (a glove over the fingers, a boot over the toes); the kept vertices keep their weights.

    The hull is built beside the body's own faces, so those are removed afterwards: left in, they lie on the hull with
    mixed winding and the overlaps flicker."""
    bm = bmesh.new(); bm.from_mesh(ob.data)
    old = list(bm.faces)
    res = bmesh.ops.convex_hull(bm, input=bm.verts, use_existing_faces=False)
    shell = {g for g in res["geom"] if isinstance(g, bmesh.types.BMFace)}
    bmesh.ops.delete(bm, geom=[f for f in old if f.is_valid and f not in shell], context="FACES_ONLY")
    bmesh.ops.delete(bm, geom=[e for e in bm.edges if not e.link_faces], context="EDGES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(ob.data); bm.free(); ob.data.update()


def subdivide(ob, levels=2):
    m = ob.modifiers.new("subd", "SUBSURF")
    m.levels = levels; m.render_levels = levels
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.modifier_move_to_index(modifier=m.name, index=0)
    bpy.ops.object.modifier_apply(modifier=m.name)


def open_faces(ob, drop):
    """Delete the faces whose centre satisfies drop(centre, normal): the neck hole, the hem, the cuffs."""
    bm = bmesh.new(); bm.from_mesh(ob.data); bm.faces.ensure_lookup_table()
    gone = [f for f in bm.faces if drop(f.calc_center_median(), f.normal)]
    bmesh.ops.delete(bm, geom=gone, context="FACES")
    bm.to_mesh(ob.data); bm.free(); ob.data.update()


def hull_by_side(ob, side_of):
    """A convex hull for each side separately (left and right hands, left and right feet)."""
    for side in ("l", "r"):
        part = ob.copy(); part.data = ob.data.copy(); bpy.context.scene.collection.objects.link(part)
        keep_only(part, lambda i, co, w, s=side: side_of(co, w) == s)
        hull(part)
        part.name = f"{ob.name}_{side}"
        yield part


def thicken(ob, t=0.008):
    m = ob.modifiers.new("solid", "SOLIDIFY")
    m.thickness = t; m.offset = -1; m.use_rim = True
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.modifier_move_to_index(modifier=m.name, index=0)
    bpy.ops.object.modifier_apply(modifier=m.name)


def material(ob, name, color):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1.0)
    ob.data.materials.clear(); ob.data.materials.append(mat)
    return mat


def wsum(w, *prefixes):
    return sum(v for k, v in w.items() if any(k.startswith(p) for p in prefixes))


def landmarks(arm):
    """Heights and positions of the joints (rest pose, world space)."""
    b = arm.data.bones
    g = lambda n, tail=False: arm.matrix_world @ (b[n].tail_local if tail else b[n].head_local)
    return {
        "waist": g("spine_01").z, "hip": g("pelvis").z, "knee": g("calf_l").z, "ankle": g("foot_l").z,
        "neck": g("neck_01").z, "head": g("head").z, "brow": g("head").z + 0.058, "head_y": g("head").y, "elbow_l": g("lowerarm_l"), "wrist_l": g("hand_l"),
        "elbow_r": g("lowerarm_r"), "wrist_r": g("hand_r"), "shoulder_l": g("upperarm_l"), "shoulder_r": g("upperarm_r"),
    }


def along(co, a, b):
    """How far co is from a toward b (0 at a, 1 at b)."""
    ab = b - a
    return (co - a).dot(ab) / max(1e-6, ab.length_squared)


def bake_in_place(body):
    """Apply MPFB's shaping (its targets, as shape keys) and the helper mask to the body itself. Returns where
    MPFB's joint markers sit (the mouth, the jaw: helper cubes the mask takes away), by name."""
    bpy.context.view_layer.objects.active = body
    for o in bpy.context.selected_objects: o.select_set(False)
    body.select_set(True)
    if body.data.shape_keys:
        bpy.ops.object.shape_key_remove(all=True, apply_mix=True)
    joints = {}
    for g in body.vertex_groups:
        if g.name.startswith("joint-"):
            pts = [body.matrix_world @ v.co for v in body.data.vertices if any(x.group == g.index and x.weight > 0.5 for x in v.groups)]
            if pts: joints[g.name] = sum(pts, Vector()) / len(pts)
    for m in list(body.modifiers):
        if m.type == "MASK":
            bpy.ops.object.modifier_apply(modifier=m.name)
    return joints


def make_skater_gear(body, arm, goalie=False, official=False, look=None):
    """The gear, and (look) what shows of the man under it: {"hair": None, "short" or "flow", "beard": None,
    "short" or "full", "color": "rrggbb"}."""
    L = landmarks(arm)
    parts = {}
    J = bake_in_place(body)
    look = look or {}
    for key, make in (("beard", lambda: beard(body, L, J, look["beard"], look.get("color", "3b2a20"))),
                      ("hair", lambda: hair_under_helmet(body, L, look["hair"], look.get("color", "3b2a20")))):
        if not look.get(key): continue
        ob = make()
        print(f"LOOK {key} {look[key]}: {len(ob.data.polygons)} faces")
        if ob.data.polygons: parts[key] = ob
        else: bpy.data.objects.remove(ob)

    # --- the jersey: a loose shell over the torso (and the shoulder pads) and one down each arm, hanging over the breezers
    pad = 1.0 if official else (1.5 if goalie else 1.0)
    t = baked_copy(body, "JerseyBody")
    keep_only(t, lambda i, co, w: L["hip"] - 0.2 < co.z < L["neck"] + 0.02 and wsum(w, "spine", "clavicle", "pelvis", "neck") > 0.6 and wsum(w, "upperarm") < 0.12 and abs(co.x) < 0.21 and wsum(w, "head") < 0.2)
    hull(t)
    open_faces(t, lambda c, n: (n.z > 0.6 and c.z > L["neck"] - 0.06 and abs(c.x) < 0.11) or (n.z < -0.6 and c.z < L["hip"] - 0.12))
    subdivide(t, 2)
    # out to the gear first, then the folds (pushed out past a wrinkle tighter than the push, a surface turns inside out)
    push(t, lambda co, w: (0.02 if official else 0.045) * pad + (max(0.0, 0.03 - abs(abs(co.x) - 0.2) * 0.3) if co.z > L["shoulder_l"].z - 0.08 and not official else 0.0))
    folds(t, 0.012, stretch=(1, 1, 0.3), hem=L["hip"] - 0.2)
    material(t, "Jersey", (0.1, 0.2, 0.5))
    parts["jersey"] = t
    for side in ("l", "r"):
        sl = baked_copy(body, f"Sleeve_{side}")
        sx = 1 if side == "l" else -1
        def in_sleeve(i, co, w, side=side, sx=sx):
            if co.x * sx < 0.17: return False
            if wsum(w, f"upperarm_{side}") > 0.6: return True
            return wsum(w, f"lowerarm_{side}") > 0.4 and along(co, L[f"elbow_{side}"], L[f"wrist_{side}"]) < (0.62 if not official else 0.85)
        keep_only(sl, in_sleeve)
        hull(sl)
        wr = L[f"wrist_{side}"]; sh = L[f"shoulder_{side}"]
        axis = (wr - sh).normalized()
        open_faces(sl, lambda c, n, axis=axis: n.dot(axis) > 0.7)
        subdivide(sl, 2)
        push(sl, lambda co, w, side=side: (0.018 if official else 0.03) * pad + max(0.0, 0.02 - (co - L[f"elbow_{side}"]).length * 0.2))
        folds(sl, 0.01, stretch=(0.5, 0.5, 1.0), around=L[f"elbow_{side}"])
        material(sl, "Jersey", (0.1, 0.2, 0.5))
        parts[f"sleeve_{side}"] = sl

    if not official:
        # --- the breezers: puffy padded shorts from the waist to above the knee
        p = baked_copy(body, "Pants")
        keep_only(p, lambda i, co, w: L["knee"] + 0.1 < co.z < L["hip"] - 0.02 and wsum(w, "pelvis", "thigh") > 0.3)
        for leg in hull_by_side(p, lambda co, w: "l" if co.x > 0 else "r"):
            open_faces(leg, lambda c, n: n.z < -0.6 or n.z > 0.6)
            subdivide(leg, 2)
            push(leg, lambda co, w: 0.045 + (0.025 if goalie else 0))
            folds(leg, 0.009, stretch=(1, 1, 0.35))
            material(leg, "Pants", (0.08, 0.08, 0.08))
            parts[leg.name.lower()] = leg
        bpy.data.objects.remove(p)

    # --- the socks over the shin guards, from the boot top to over the knee (an official's long black pants, to the skates)
    s = baked_copy(body, "Socks")
    keep_only(s, lambda i, co, w: L["ankle"] + (0.06 if not official else 0.0) < co.z < (L["knee"] + 0.18 if not official else L["hip"] + 0.02) and wsum(w, "calf", "thigh", "foot", "pelvis") > 0.3)
    for leg in hull_by_side(s, lambda co, w: "l" if co.x > 0 else "r"):
        open_faces(leg, lambda c, n: n.z < -0.6 or n.z > 0.6)
        subdivide(leg, 1)
        push(leg, lambda co, w: (0.01 if official else 0.022))
        material(leg, "Socks", (0.1, 0.2, 0.5))
        parts[leg.name.lower()] = leg
    bpy.data.objects.remove(s)

    # --- the gloves: a flared cuff over the wrist, a padded backhand, four finger rolls and a thumb
    if not official and not goalie:
        for side in ("l", "r"):
            gl = glove(arm, side, scale=1.25)
            material(gl, "Gloves", (0.1, 0.2, 0.5))
            parts[f"glove_{side}"] = gl
    elif goalie:
        # the goalie's blocker hand and trapper hand are built in add_goalie_gear; a glove under each
        for side in ("l", "r"):
            gl = glove(arm, side, scale=1.05)
            material(gl, "Gloves", (0.1, 0.2, 0.5))
            parts[f"glove_{side}"] = gl

    # --- the helmet: a shell fitted to the skull, open at the face, down over the ears; a visor (a goalie's mask covers the face)
    tmp = baked_copy(body, "HeadShape") # (the body's own vertices are before MPFB's shaping)
    hv = [v.co.copy() for v, w in zip(tmp.data.vertices, weights(tmp)) if wsum(w, "head") > 0.5 and v.co.z > L["brow"] - 0.04]
    bpy.data.objects.remove(tmp)
    cx = 0.0; cy = (max(v.y for v in hv) + min(v.y for v in hv)) / 2 + 0.008; top = max(v.z for v in hv)
    rx = max(abs(v.x) for v in hv) + (0.035 if goalie else 0.028)
    ry = (max(v.y for v in hv) - min(v.y for v in hv)) / 2 + (0.035 if goalie else 0.026)
    cz = L["brow"] - 0.01; rz = top - cz + (0.03 if goalie else 0.024)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=20, radius=1)
    h = bpy.context.active_object; h.name = "Helmet"
    h.scale = (rx, ry, rz); h.location = (cx, cy, cz)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    face_y = cy - ry * 0.35
    def cut(c, n):
        rel = c.z - cz
        if goalie: return rel < -0.2
        front = c.y < face_y  # the face side (-y is the front)
        return (front and rel < 0.0) or (not front and rel < -0.085) or rel < -0.1
    open_faces(h, cut)
    thicken(h, 0.01)
    material(h, "Helmet", (0.1, 0.2, 0.5))
    vg = h.vertex_groups.new(name="head"); vg.add(list(range(len(h.data.vertices))), 1.0, "REPLACE")
    h.modifiers.new("Armature", "ARMATURE").object = arm
    parts["helmet"] = h
    if not goalie:
        for sx in (1, -1):
            bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=1)
            e = bpy.context.active_object; e.name = "EarGuard"
            e.scale = (0.022, 0.048, 0.042); e.location = (sx * (rx - 0.004), cy + 0.012, cz - 0.05)
            bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
            on_bone(e, arm, "head"); material(e, "Helmet", (0.1, 0.2, 0.5))
            parts[f"ear_{sx}"] = e
            # the chin strap, from the ear guard down to the chin
            a0 = Vector((sx * (rx - 0.01), cy + 0.005, cz - 0.075)); a1 = Vector((sx * 0.025, cy - ry * 0.8, cz - 0.15))
            st = strap(a0, a1, 0.012, 0.004); st.name = "Strap"
            on_bone(st, arm, "head"); material(st, "Strap", (0.05, 0.05, 0.05))
            parts[f"strap_{sx}"] = st
    if not goalie and not official:
        bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=20, radius=1)
        v = bpy.context.active_object; v.name = "Visor"
        v.scale = (rx - 0.005, ry - 0.005, rz); v.location = (cx, cy, cz)
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        open_faces(v, lambda c, n: not (c.y < face_y - 0.02 and -0.075 < c.z - cz < 0.005 and abs(c.x) < rx * 0.85))
        material(v, "Visor", (0.7, 0.8, 0.9))
        vg = v.vertex_groups.new(name="head"); vg.add(list(range(len(v.data.vertices))), 1.0, "REPLACE")
        v.modifiers.new("Armature", "ARMATURE").object = arm
        parts["visor"] = v
    if goalie:
        # the cage over the face
        bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=16, radius=1)
        c_ = bpy.context.active_object; c_.name = "Cage"
        c_.scale = (rx * 0.8, ry + 0.01, rz * 0.85); c_.location = (cx, cy - 0.02, cz - 0.05)
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        open_faces(c_, lambda c, n: not (c.y < cy - ry * 0.5 and c.z < cz + 0.03))
        wf = c_.modifiers.new("wire", "WIREFRAME"); wf.thickness = 0.006
        bpy.context.view_layer.objects.active = c_
        bpy.ops.object.modifier_apply(modifier=wf.name)
        material(c_, "Cage", (0.85, 0.85, 0.88))
        vg = c_.vertex_groups.new(name="head"); vg.add(list(range(len(c_.data.vertices))), 1.0, "REPLACE")
        c_.modifiers.new("Armature", "ARMATURE").object = arm
        parts["cage"] = c_

    # --- the skates: a boot over the foot and ankle, the holder and the steel blade under it
    sk = baked_copy(body, "Skates")
    keep_only(sk, lambda i, co, w: co.z < L["ankle"] + 0.11 and wsum(w, "foot", "ball", "calf") > 0.3)
    for boot in hull_by_side(sk, lambda co, w: "l" if co.x > 0 else "r"):
        subdivide(boot, 1)
        push(boot, lambda co, w: 0.01)
        material(boot, "Boots", (0.05, 0.05, 0.05))
        parts[boot.name.lower()] = boot
    soles = min(v.co.z for v in sk.data.vertices)
    bpy.data.objects.remove(sk)
    for side in ("l", "r"):
        foot = arm.data.bones[f"foot_{side}"]; ball = arm.data.bones[f"ball_{side}"]
        a = arm.matrix_world @ foot.head_local; b = arm.matrix_world @ ball.head_local
        fwd = Vector((b.x - a.x, b.y - a.y, 0)).normalized()
        t = bone_box(arm, f"Tongue_{side}", f"foot_{side}", tuple(a + fwd * 0.045 + Vector((0, 0, 0.075))), (0.06, 0.035, 0.09), bevel=0.012)
        t.rotation_euler = (math.radians(-12), 0, math.atan2(fwd.x, -fwd.y))
        material(t, "Tongue", (0.9, 0.9, 0.9))
        parts[f"tongue_{side}"] = t
    for side in ("l", "r"):
        foot = arm.data.bones[f"foot_{side}"]; ball = arm.data.bones[f"ball_{side}"]
        a = arm.matrix_world @ foot.head_local; b = arm.matrix_world @ ball.tail_local
        mid = (a + b) / 2
        for nm, (dz, h_, w_, mat, col) in {"Holder": (-0.035, 0.05, 0.022, "Holder", (0.9, 0.9, 0.9)), "Blade": (-0.075, 0.03, 0.005, "Blade", (0.8, 0.82, 0.85))}.items():
            bpy.ops.mesh.primitive_cube_add(size=1)
            c = bpy.context.active_object; c.name = f"{nm}_{side}"
            length = (Vector((b.x, b.y)) - Vector((a.x, a.y))).length + 0.1
            c.scale = (w_, length, h_)
            c.location = (mid.x, mid.y + 0.02, a.z + dz - (a.z - (L["ankle"] - 0.08)) * 0.0)
            c.location.z = soles + dz + 0.03
            ang = math.atan2(b.x - a.x, -(b.y - a.y))
            c.rotation_euler = (0, 0, -ang)
            bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
            material(c, mat, col)
            vg = c.vertex_groups.new(name=f"foot_{side}"); vg.add(list(range(len(c.data.vertices))), 1.0, "REPLACE")
            mod = c.modifiers.new("Armature", "ARMATURE"); mod.object = arm
            c.parent = arm
            parts[f"{nm.lower()}_{side}"] = c

    if goalie:
        add_goalie_gear(arm, L, parts)

    # --- the body: only the head and neck show (and an official's bare hands, from inside the cuffs)
    def bare(co, w):
        if not official: return False
        side = "l" if co.x > 0 else "r"
        return wsum(w, "hand", "thumb", "index", "middle", "ring", "pinky", "lowerarm") > 0.5 and along(co, L[f"elbow_{side}"], L[f"wrist_{side}"]) > 0.76
    keep_only(body, lambda i, co, w: (wsum(w, "head", "neck") > 0.25 and co.z > L["neck"] - 0.06) or bare(co, w))
    return parts


def beard(body, L, J, kind, color):
    """A beard: the skin of the jaw, the chin and the upper lip lifted a few millimetres into a shell that keeps the
    skin's weights. "full" is a playoff beard up the cheeks and down the throat; "short" is trimmed to the jaw."""
    full = kind == "full"
    # the lips meet about 2.4 cm under the tip of the nose, the face's most forward point between the jaw and the
    # eyes (MPFB's mouth marker sits up at the nose)
    jaw = J.get("joint-jaw"); eye = J.get("joint-l-eye")
    w = weights(body)
    mid = [v.co for v, vw in zip(body.data.vertices, w) if wsum(vw, "head") > 0.5 and abs(v.co.x) < 0.01
           and (jaw is None or jaw.z < v.co.z) and (eye is None or v.co.z < eye.z)]
    mouth_z = min(mid, key=lambda c: c.y).z - 0.024
    b = baked_copy(body, "Beard")

    def keep(i, co, w):
        if wsum(w, "head", "neck") < 0.5 or co.y > L["head_y"] - 0.01: return False  # the face side of the ears
        dz = co.z - mouth_z
        if abs(co.x) < 0.029 and -0.016 < dz < 0.009: return False  # the lips
        side = max(0.0, abs(co.x) - 0.03)
        top = (0.017 + side * 0.55) if full else ((0.015 if abs(co.x) < 0.026 else -0.01) + side * 0.45)
        return dz < top and dz > (-0.095 if full else -0.07)
    keep_only(b, keep)
    push(b, lambda co, w: 0.0065 if full else 0.003)
    folds(b, 0.0025 if full else 0.001, stretch=(2, 2, 1))
    material(b, f"Beard_{color}", (0.2, 0.15, 0.1))
    return b


def hair_under_helmet(body, L, kind, color):
    """The hair that shows below the back of the helmet: trimmed at the nape ("short"), or the flow down to the
    collar ("flow"), lifted off the skin and streaked like hair."""
    flow = kind == "flow"
    rim = L["brow"] - 0.01 - 0.085  # where the helmet ends at the back (the cut in make_skater_gear)
    h = baked_copy(body, "Hair")
    low = L["neck"] + 0.012 if flow else rim - 0.035

    def keep(i, co, w):
        return wsum(w, "head", "neck") > 0.4 and co.y > L["head_y"] - 0.005 and low < co.z < rim + 0.025
    keep_only(h, keep)
    # the flow stands off the neck more the lower it hangs (out over the collar), and ends in a ragged edge
    push(h, lambda co, w: (0.012 + max(0.0, rim - co.z) * 0.75) if flow else 0.004)
    folds(h, 0.004, stretch=(4, 4, 0.5), hem=low if flow else None)
    material(h, f"Hair_{color}", (0.2, 0.15, 0.1))
    return h


def bone_box(arm, name, bone, center, size, weights_to=None, bevel=0.02):
    """A rounded box (a pad, a blocker) on a bone."""
    bpy.ops.mesh.primitive_cube_add(size=1)
    c = bpy.context.active_object; c.name = name
    c.scale = size; c.location = center
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if bevel:
        m = c.modifiers.new("bevel", "BEVEL"); m.width = bevel; m.segments = 3
        bpy.ops.object.modifier_apply(modifier=m.name)
    for bname, wt in (weights_to or {bone: 1.0}).items():
        vg = c.vertex_groups.new(name=bname)
        vg.add(list(range(len(c.data.vertices))), wt, "REPLACE")
    c.modifiers.new("Armature", "ARMATURE").object = arm
    return c


def add_goalie_gear(arm, L, parts):
    """The leg pads (knee to toe, 11 inches wide), the blocker on the stick hand, the catching glove on the other."""
    b = arm.data.bones
    for side, sx in (("l", 1), ("r", -1)):
        knee = arm.matrix_world @ b[f"calf_{side}"].head_local
        ankle = arm.matrix_world @ b[f"foot_{side}"].head_local
        h = knee.z - ankle.z + 0.24
        pad = bone_box(arm, f"Pad_{side}", f"calf_{side}", ((knee.x + ankle.x) / 2, min(knee.y, ankle.y) - 0.07, (knee.z + ankle.z) / 2 + 0.06), (0.28, 0.2, h), bevel=0.04)
        material(pad, "Pads", (0.95, 0.95, 0.95))
        parts[f"pad_{side}"] = pad
        thigh = bone_box(arm, f"ThighRise_{side}", f"thigh_{side}", (knee.x, knee.y - 0.08, knee.z + 0.17), (0.24, 0.12, 0.16), bevel=0.03)
        material(thigh, "Pads", (0.95, 0.95, 0.95))
        parts[f"thighrise_{side}"] = thigh
    hr = arm.matrix_world @ b["hand_r"].head_local
    blocker = bone_box(arm, "Blocker", "hand_r", (hr.x - 0.03, hr.y - 0.06, hr.z - 0.05), (0.06, 0.22, 0.38), bevel=0.02)
    material(blocker, "Pads", (0.95, 0.95, 0.95))
    parts["blocker"] = blocker
    hl = arm.matrix_world @ b["hand_l"].head_local
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=14, radius=1)
    g = bpy.context.active_object; g.name = "Trapper"
    g.scale = (0.07, 0.16, 0.2); g.location = (hl.x + 0.06, hl.y - 0.05, hl.z - 0.06)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    vg = g.vertex_groups.new(name="hand_l"); vg.add(list(range(len(g.data.vertices))), 1.0, "REPLACE")
    g.modifiers.new("Armature", "ARMATURE").object = arm
    material(g, "Pads", (0.95, 0.95, 0.95))
    parts["trapper"] = g


def on_bone(ob, arm, bone, weight=1.0):
    vg = ob.vertex_groups.new(name=bone); vg.add(list(range(len(ob.data.vertices))), weight, "REPLACE")
    ob.modifiers.new("Armature", "ARMATURE").object = arm


def strap(a, b, width, thick):
    """A thin flat strap from a to b."""
    bpy.ops.mesh.primitive_cube_add(size=1)
    c = bpy.context.active_object
    d = b - a
    c.scale = (thick, width, d.length)
    c.location = (a + b) / 2
    c.rotation_mode = "QUATERNION"
    c.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return c


def folds(ob, amp, stretch=(1, 1, 1), hem=None, around=None):
    """Cloth folds: the surface moved in and out along its normals by stretched noise (long vertical folds where it
    hangs, rings where it bunches at a joint), and a wavy hem."""
    me = ob.data
    norms = smooth_normals(ob)
    sx, sy, sz = stretch
    for v in me.vertices:
        co = v.co
        q = Vector((co.x * 9 * sx, co.y * 9 * sy, co.z * 9 * sz))
        d = noise.noise(q) * amp + noise.noise(q * 2.1) * amp * 0.3
        if around is not None:
            r = (co - around).length
            d += math.sin(r * 70) * amp * 0.5 * max(0.0, 1 - r * 6)
        if hem is not None and co.z < hem + 0.08:
            ang = math.atan2(co.y, co.x)
            d += math.sin(ang * 7) * 0.008 * (1 - (co.z - hem) / 0.08)
        v.co = co + norms[v.index] * d


def glove(arm, side, scale=1.0):
    """A hockey glove on the hand's bones: the cuff, the backhand, the finger rolls, the thumb."""
    bones = arm.data.bones
    W = arm.matrix_world
    wrist = W @ bones[f"hand_{side}"].head_local
    knuck = (W @ bones[f"index_01_{side}"].head_local + W @ bones[f"pinky_01_{side}"].head_local) / 2
    along = (knuck - wrist).normalized()
    across = (W @ bones[f"index_01_{side}"].head_local - W @ bones[f"pinky_01_{side}"].head_local).normalized()
    up = along.cross(across).normalized()
    across = up.cross(along).normalized()
    basis = Matrix((across, along, up)).transposed()  # columns: x across the knuckles, y toward the fingers, z out of the hand
    bm = bmesh.new()

    def place(geom_verts, center, rot=None):
        m = Matrix.Translation(center) @ (basis.to_4x4() if rot is None else (basis @ rot).to_4x4())
        bmesh.ops.transform(bm, matrix=m, verts=geom_verts)

    k = scale
    # the cuff: open toward the elbow, flared
    r = bmesh.ops.create_cone(bm, cap_ends=False, segments=16, radius1=0.078 * k, radius2=0.062 * k, depth=0.13 * k)
    for v in r["verts"]: v.co.y *= 0.85  # a little flatter across the back
    place(r["verts"], wrist - along * 0.06 * k, Matrix.Rotation(math.radians(90), 3, "X"))
    # the backhand (a rounded block)
    n_before = len(bm.verts)
    r = bmesh.ops.create_cube(bm, size=1)
    for v in r["verts"]: v.co.x *= 0.1 * k; v.co.y *= 0.11 * k; v.co.z *= 0.07 * k
    edges = [e for e in bm.edges if all(v in r["verts"] for v in e.verts)]
    bmesh.ops.bevel(bm, geom=r["verts"] + edges, offset=0.012, segments=2, affect="EDGES")
    bm.verts.ensure_lookup_table()
    place(list(bm.verts)[n_before:], wrist + along * 0.055 * k)
    # the finger rolls, curling down a little toward the palm; pinky to index, the middle one longest (equal
    # lengths would put the four end caps in one plane, where they flicker)
    for i, d in enumerate((0.078, 0.087, 0.094, 0.089)):
        r = bmesh.ops.create_cone(bm, cap_ends=True, segments=10, radius1=0.017 * k, radius2=0.0155 * k, depth=d * k)
        x = (-0.036 + i * 0.024) * k
        place(r["verts"], wrist + along * ((0.107 + d / 2) * k) + across * x - up * 0.012 * k, Matrix.Rotation(math.radians(90 - 18), 3, "X"))
    # the thumb, along the thumb's bones
    t0 = W @ bones[f"thumb_01_{side}"].head_local; t1 = W @ bones[f"thumb_03_{side}"].tail_local
    r = bmesh.ops.create_cone(bm, cap_ends=True, segments=10, radius1=0.017 * k, radius2=0.015 * k, depth=(t1 - t0).length + 0.02)
    rot = Vector((0, 0, 1)).rotation_difference((t1 - t0).normalized()).to_matrix()
    bmesh.ops.transform(bm, matrix=Matrix.Translation((t0 + t1) / 2) @ rot.to_4x4(), verts=r["verts"])
    # the basis is left-handed (it mirrors), which turns the closed pieces inside out: point every face outward again
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(f"Glove_{side}")
    bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(f"Glove_{side}", me)
    bpy.context.scene.collection.objects.link(ob)
    for poly in me.polygons: poly.use_smooth = True
    on_bone(ob, arm, f"hand_{side}")
    return ob
