"""Hockey gear shaped round an MPFB body, so it moves with the same bones (scripts/blender/make_players.py).

Nearly every piece is a loft: rings of points, one after another, joined into a smooth skin. Where a piece goes over the
body, each ring is first measured off the body itself (`Body.around`) and then pushed out by the padding a player wears
there, so the same few lines fit a small forward and a big defenceman. The cloth takes its weights from the body under it;
hard gear (helmet, boots, gloves, pads) rides on one bone.

The body faces -y, stands on z = 0 and is in metres. The skate blades end 6 cm under his soles: the animation counts on it.
Material names are what Unity knows the parts by (ModelSkater.Parts).
"""
import math
import bmesh
import bpy
from mathutils import Vector, Matrix, noise, kdtree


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


def material(ob, name, color):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1.0)
    ob.data.materials.clear(); ob.data.materials.append(mat)
    return mat


def on_bone(ob, arm, bone, weight=1.0):
    vg = ob.vertex_groups.new(name=bone); vg.add(list(range(len(ob.data.vertices))), weight, "REPLACE")
    ob.modifiers.new("Armature", "ARMATURE").object = arm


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


# --- lofts -------------------------------------------------------------------------------------

def smoothstep(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a))); return t * t * (3 - 2 * t)


def grid(name, rings, mat, closed=True, cap0=False, cap1=False, face_mat=None):
    """A skin over rings of points (all the same length). `mat` is its material, or face_mat(i, j) gives the one between ring
    i and i + 1 at place j. Caps close the ends. The UVs are metres round and along, for the weave of the cloth."""
    me = bpy.data.meshes.new(name); n = len(rings[0]); verts = [p for r in rings for p in r]; faces = []; names = []; uvs = []
    along = [0.0]
    for a, b in zip(rings, rings[1:]): along.append(along[-1] + sum((p - q).length for p, q in zip(a, b)) / n)
    rounds = [[0.0] for _ in rings]
    for r, acc in zip(rings, rounds):
        for j in range(n): acc.append(acc[-1] + (r[(j + 1) % n] - r[j]).length)
    for i in range(len(rings) - 1):
        for j in range(n if closed else n - 1):
            k = (j + 1) % n
            faces.append((i * n + j, i * n + k, (i + 1) * n + k, (i + 1) * n + j)); names.append(face_mat(i, j) if face_mat else mat)
            uvs.append([(rounds[i][j], along[i]), (rounds[i][j + 1], along[i]), (rounds[i + 1][j + 1], along[i + 1]), (rounds[i + 1][j], along[i + 1])])
    for on, i in ((cap0, 0), (cap1, len(rings) - 1)):
        if not on: continue
        verts.append(sum(rings[i], Vector()) / n); c = len(verts) - 1
        for j in range(n): faces.append((i * n + j, i * n + (j + 1) % n, c)); names.append(names[0 if i == 0 else -1] if not face_mat else mat); uvs.append([(0, 0)] * 3)
    me.from_pydata(verts, [], faces)
    order = list(dict.fromkeys(x for x in names if x))
    for x in order:
        m = bpy.data.materials.get(x) or bpy.data.materials.new(x); m.diffuse_color = (*COLORS.get(x.split("_")[0], (0.5, 0.5, 0.5)), 1); me.materials.append(m)
    for p, x in zip(me.polygons, names): p.material_index = order.index(x) if x else 0; p.use_smooth = True
    uv = me.uv_layers.new(name="UVMap").data
    for p, q in zip(me.polygons, uvs):
        for li, c in zip(p.loop_indices, q): uv[li].uv = c
    # a hole: faces with no material
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
    gone = [f for f, x in zip(bm.faces, names) if x is None]
    if gone: bmesh.ops.delete(bm, geom=gone, context="FACES")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    return ob


COLORS = {"Jersey": (0.02, 0.08, 0.32), "JerseySleeve": (0.02, 0.08, 0.32), "Pants": (0.02, 0.03, 0.1), "Socks": (0.02, 0.08, 0.32), "Boots": (0.02, 0.02, 0.02), "Gloves": (0.02, 0.08, 0.32), "Cuff": (0.8, 0.8, 0.8),
          "Helmet": (0.02, 0.08, 0.32), "Tongue": (0.8, 0.8, 0.8), "Strap": (0.02, 0.02, 0.02), "Webbing": (0.75, 0.68, 0.52), "Holder": (0.8, 0.8, 0.8), "Blade": (0.6, 0.62, 0.65), "Cage": (0.6, 0.62, 0.65),
          "Pads": (0.8, 0.8, 0.8), "PadsTrim": (0.02, 0.08, 0.32), "PadsAccent": (0.7, 0.1, 0.05), "PadsStrap": (0.02, 0.02, 0.02), "Trim": (0.02, 0.08, 0.32), "Accent": (0.7, 0.1, 0.05), "Visor": (0.7, 0.8, 0.9)}


def solid(ob, t, inward=True, lining=False):
    """Gives a sheet some thickness; its last material lines the inside."""
    m = ob.modifiers.new("solid", "SOLIDIFY"); m.thickness = t; m.offset = -1 if inward else 1; m.use_rim = True; m.material_offset = 99 if lining else 0
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.modifier_apply(modifier=m.name)
    return ob


def tube(name, path, r, mat, n=8, flat=1.0, side=None, caps=True):
    """A tube along a path (r: a radius, or r(t) along it), squashed by `flat` along `side`."""
    rings = []; prev = None
    for i, p in enumerate(path):
        d = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        u = side - d * side.dot(d) if side else (prev - d * prev.dot(d) if prev else d.orthogonal())
        u.normalize(); prev = u; v = d.cross(u)
        rr = r(i / (len(path) - 1)) if callable(r) else r
        rings.append([p + u * (math.cos(a) * rr * flat) + v * (math.sin(a) * rr) for a in (2 * math.pi * j / n for j in range(n))])
    return grid(name, rings, mat, cap0=caps, cap1=caps)


def curve(pts, k):
    """A smooth line through some points (Catmull-Rom), k steps between each two."""
    out = []; q = [pts[0] * 2 - pts[1], *pts, pts[-1] * 2 - pts[-2]]
    for i in range(1, len(q) - 2):
        a, b, c, d = q[i - 1:i + 3]
        for s in range(k):
            t = s / k; out.append(0.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out + [pts[-1].copy()]


def slab(name, outline, u, v, w, at, thick, mat, taper=1.0):
    """A flat shape (outline points in u, v) given a thickness along w; `taper` narrows it toward low v."""
    lo = min(q for _, q in outline); hi = max(q for _, q in outline)
    f = lambda q: (taper + (1 - taper) * (q - lo) / max(1e-6, hi - lo)) * thick / 2
    rings = [[at + u * p + v * q + w * (s * f(q)) for p, q in outline] for s in (-1, 1)]
    ob = grid(name, rings, mat, cap0=True, cap1=True)
    for p in ob.data.polygons: p.use_smooth = False
    return ob


class Body:
    """The man under the gear: points all over his skin, with their weights."""

    def __init__(self, body):
        c = baked_copy(body, "Under"); w = weights(c); co = [v.co.copy() for v in c.data.vertices]
        self.at = list(co); self.w = list(w)
        for e in c.data.edges:
            a, b = e.vertices; self.at.append((co[a] + co[b]) / 2); self.w.append({k: (w[a].get(k, 0) + w[b].get(k, 0)) / 2 for k in w[a].keys() | w[b].keys()})
        self.co = co; self.vw = w
        bpy.data.objects.remove(c)

    def pick(self, f):
        return [p for p, w in zip(self.at, self.w) if f(p, w)]

    @staticmethod
    def around(pts, c, u, v, n, h=0.022, floor=0.02):
        """How far his skin is from c, in n directions round the ring u, v (points within h of its plane)."""
        ax = u.cross(v); r = [0.0] * n
        for p in pts:
            d = p - c
            if abs(d.dot(ax)) > h: continue
            x, y = d.dot(u), d.dot(v); a = math.atan2(y, x) / (2 * math.pi) * n; m = math.hypot(x, y)
            for j in (int(math.floor(a)), int(math.floor(a)) + 1): r[j % n] = max(r[j % n], m)
        known = [j for j in range(n) if r[j] > 0]
        if not known: return [floor] * n
        for j in range(n):
            if r[j] == 0:
                a = next(k for k in range(1, n + 1) if r[(j - k) % n] > 0 and (j - k) % n in known); b = next(k for k in range(1, n + 1) if (j + k) % n in known)
                r[j] = -(r[(j - a) % n] * b + r[(j + b) % n] * a) / (a + b)
        r = [abs(x) for x in r]
        for _ in range(3): r = [(r[j - 1] + 2 * r[j] + r[(j + 1) % n]) / 4 for j in range(n)]
        return [max(floor, x) for x in r]

    def dress(self, ob, arm, allow, fix=None, soft=4):
        """Weights for a cloth piece: those of the skin nearest it (only the bones `allow` names), softened, then fix(co, w)."""
        idx = [i for i, w in enumerate(self.vw) if wsum(w, *allow) > 0.5]
        kd = kdtree.KDTree(len(idx))
        for i in idx: kd.insert(self.co[i], i)
        kd.balance()
        W = []
        for v in ob.data.vertices:
            acc = {}
            for _, i, d in kd.find_n(v.co, 6):
                for k, x in self.vw[i].items():
                    if any(k.startswith(p) for p in allow): acc[k] = acc.get(k, 0) + x / (d + 0.01)
            t = sum(acc.values()) or 1; W.append({k: x / t for k, x in acc.items()})
        nb = [[] for _ in W]
        for e in ob.data.edges: a, b = e.vertices; nb[a].append(b); nb[b].append(a)
        for _ in range(soft):
            nxt = []
            for i, w in enumerate(W):
                acc = {k: x * 2 for k, x in w.items()}
                for j in nb[i]:
                    for k, x in W[j].items(): acc[k] = acc.get(k, 0) + x * 2 / len(nb[i])
                t = sum(acc.values()); nxt.append({k: x / t for k, x in acc.items()})
            W = nxt
        groups = {}
        for i, w in enumerate(W):
            if fix: w = fix(ob.data.vertices[i].co, w)
            for k, x in w.items():
                if x > 0.01: (groups.get(k) or groups.setdefault(k, ob.vertex_groups.new(name=k))).add([i], x, "REPLACE")
        ob.modifiers.new("Armature", "ARMATURE").object = arm


X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))


# --- the cloth ---------------------------------------------------------------------------------

def jersey_body(B, arm, L, goalie, official, over):
    """The sweater: over the shoulder pads, hanging straight from the chest to below the hips, over the breezers."""
    under = [v.co.copy() for o in over for v in o.data.vertices]
    N = 52; extra = 0.022 if goalie else 0.0; pts = B.pick(lambda p, w: wsum(w, "spine", "clavicle", "pelvis", "neck", "thigh") > 0.5 and wsum(w, "upperarm") < 0.3 and abs(p.x) < 0.23)
    hem = L["hip"] - (0.17 if not official else 0.06); top = L["shoulder_l"].z - 0.05; dirs = [2 * math.pi * j / N for j in range(N)]
    rows = 26; zs = [top + (hem - top) * i / (rows - 1) for i in range(rows)]; rs = []; prev = None
    cy = lambda z: -0.035
    for z in zs:
        r = B.around(pts, Vector((0, cy(z), max(z, L["hip"] - 0.06))), X, Y, N, h=0.03)
        if z < L["waist"] - 0.03 and under: r = [max(a, b - 0.022 - 0.012 * goalie) for a, b in zip(r, B.around(under, Vector((0, cy(z), z)), X, Y, N, h=0.03))]
        up = smoothstep(L["waist"] + 0.1, top, z); low = 1 - smoothstep(L["hip"] - 0.03, L["waist"] + 0.05, z)
        pad = (0.03 + 0.024 * up + 0.03 * low + extra) if not official else 0.016 + 0.012 * low
        r = [x + pad for x in r]
        # the cloth hangs from the widest place above it, drawing in only a little
        if prev: r = [max(x, q - (0.0035 if not official else 0.007)) for x, q in zip(r, prev)]
        rs.append(r); prev = r
    # and it hangs: straight from the chest to where the shorts hold it out, not drawn in at the waist
    top_i = min(range(rows), key=lambda i: abs(zs[i] - (L["waist"] + 0.24))); sag = 0.955 if not official else 0.86
    for i in range(top_i, rows):
        t = (i - top_i) / (rows - 1 - top_i); rs[i] = [max(x, (a + (b - a) * t) * (1 - (1 - sag) * math.sin(t * math.pi))) for x, a, b in zip(rs[i], rs[top_i], rs[-1])]
    for _ in range(2): rs = [rs[0], *[[(a + 2 * b + c) / 4 for a, b, c in zip(*rs[i - 1:i + 2])] for i in range(1, rows - 1)], rs[-1]]
    ring = lambda z, r: [Vector((math.cos(a) * q, cy(z) + math.sin(a) * q, z)) for a, q in zip(dirs, r)]
    rings = [ring(z, r) for z, r in zip(zs, rs)][::-1]
    # over the shoulders to the neck hole, lower in front
    last = rings[-1]; nk = Vector((0, -0.022, L["neck"] - 0.012)); caps = 9
    for i in range(1, caps + 1):
        t = i / caps; ring_ = []
        for a, p in zip(dirs, last):
            hole = nk + Vector((math.cos(a) * 0.084, math.sin(a) * (0.082 + (0.022 if goalie and a > math.pi else 0.0) * smoothstep(0.2, 1, -math.sin(a))), -(0.066 if goalie else 0.036) * smoothstep(0.2, 1, -math.sin(a)) + 0.004))  # (a goalie's is cut lower, for the mask's chin)
            flat = p.lerp(hole, t); rise = 1 - (1 - t) ** (2.9 if not official else 2.4)
            # square at the shoulder pads, then up the slope to the neck
            ring_.append(Vector((flat.x, flat.y, p.z + (hole.z - p.z) * (0.86 * rise + 0.14 * t * t))))
        rings.append(ring_)
    # turned in at the hem and the collar, so neither is a paper edge
    c0 = sum(rings[0], Vector()) / N
    rings.insert(0, [p.lerp(Vector((c0.x, c0.y, p.z + 0.012)), 0.05) for p in rings[0]])
    c1 = sum(rings[-1], Vector()) / N; rings.append([p.lerp(c1, 0.12) - Z * 0.012 for p in rings[-1]])
    if goalie:  # (the shirt goes on down inside, to the neck, so there's no gap under the mask)
        lip = rings[-1]; rings.append([p.lerp(c1, 0.32) - Z * 0.022 for p in lip]); rings.append([p.lerp(c1, 0.97) - Z * 0.012 for p in lip])
    ob = grid("JerseyBody", rings, "Jersey")
    folds(ob, 0.007 if official else 0.011, stretch=(1.1, 1.1, 0.28), hem=hem)

    def fix(co, w):
        # below the hips it rides on the pelvis, and gives half way to the thigh in front of each leg
        t = 1 - smoothstep(L["hip"] - 0.08, L["hip"] + 0.06, co.z); side = "thigh_l" if co.x > 0 else "thigh_r"
        out = {k: x for k, x in w.items() if not k.startswith("thigh")}; g = sum(out.values()) or 1; share = 0.6 * t * smoothstep(0.0, 0.13, abs(co.x))
        out = {k: x / g * (1 - share) for k, x in out.items()} or {"pelvis": 1 - share}; out[side] = share
        return out
    B.dress(ob, arm, ("spine", "clavicle", "pelvis", "neck", "thigh"), fix, soft=6)
    return ob


def sleeve(B, arm, L, side, goalie, official):
    sx = 1 if side == "l" else -1; N = 28; S, E, H = L[f"shoulder_{side}"], L[f"elbow_{side}"], L[f"wrist_{side}"]
    pts = B.pick(lambda p, w: wsum(w, f"upperarm_{side}", f"lowerarm_{side}", f"clavicle_{side}") > 0.55 and p.x * sx > 0.13)
    end = E.lerp(H, 1.0 if official else 0.72); dn = Z * (0.022 if not official else 0.012); path = curve([S - Vector((sx * 0.052, 0, 0)) - dn, S.lerp(E, 0.12) - dn * 0.7, S.lerp(E, 0.55), E, end], 7)
    rings = []; u = None; extra = 0.02 if goalie else 0.0
    for i, c in enumerate(path):
        d = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        u = (Y if u is None else u); u = (u - d * u.dot(d)).normalized(); v = d.cross(u)
        t = i / (len(path) - 1); r = B.around(pts, c, u, v, N, h=0.03, floor=0.03 if official else 0.045); r = [min(x, 0.078) for x in r]
        el = math.exp(-((c - E).length / 0.07) ** 2); cap = 1 - smoothstep(0.0, 0.34, t)
        pad = 0.012 - 0.003 * smoothstep(0.6, 1, t) if official else 0.02 + 0.012 * cap + 0.014 * el + 0.006 * smoothstep(0.75, 1, t) + extra
        r = [max(x + pad, 0.0 if official else 0.064) for x in r]
        tuck = 0.6 if official else 0.74; r = [x * (tuck + (1 - tuck) * smoothstep(0.02, 0.26, t)) for x in r]  # (its end goes in under the shoulder of the sweater)
        ring = [c + u * (math.cos(a) * q) + v * (math.sin(a) * q) for a, q in zip((2 * math.pi * j / N for j in range(N)), r)]
        rings.append(ring)
    c0 = path[0] - (path[1] - path[0]).normalized() * 0.035  # a round end, inside the body of the sweater
    rings.insert(0, [c0.lerp(p, 0.62) for p in rings[0]])
    rings.append([p.lerp(path[-1], 0.1) - (path[-1] - path[-2]).normalized() * 0.01 for p in rings[-1]])
    ob = grid(f"Sleeve_{side}", rings, "JerseySleeve", cap0=True)
    folds(ob, 0.0045 if official else 0.008, stretch=(0.8, 0.8, 1.0), around=E)
    B.dress(ob, arm, (f"upperarm_{side}", f"lowerarm_{side}", f"clavicle_{side}"), soft=5)
    return ob


def breezers(B, arm, L, goalie):
    """Padded shorts: a waist, and a boxy leg each side to just over the knee."""
    out = {}; N = 40; extra = 0.02 if goalie else 0.0
    pts = B.pick(lambda p, w: wsum(w, "pelvis", "thigh", "spine_01") > 0.5); zs = [L["waist"] + 0.0 - 0.024 * i for i in range(10)]; rings = []
    for z in zs:
        c = Vector((0, -0.03, z)); r = B.around(pts, c, X, Y, N, h=0.03); pad = 0.012 + 0.026 * smoothstep(0, 0.12, zs[0] - z) + extra * 0.5
        rings.append([c + X * (math.cos(2 * math.pi * j / N) * (q + pad)) + Y * (math.sin(2 * math.pi * j / N) * (q + pad)) for j, q in enumerate(r)])
    ob = grid("Pants_top", rings, "Pants"); B.dress(ob, arm, ("pelvis", "thigh", "spine_01"), soft=5); out["pants_top"] = ob
    n = 32
    for side, sx in (("l", 1), ("r", -1)):
        hip = arm.matrix_world @ arm.data.bones[f"thigh_{side}"].head_local; knee = arm.matrix_world @ arm.data.bones[f"calf_{side}"].head_local
        lp = B.pick(lambda p, w: wsum(w, f"thigh_{side}", "pelvis") > 0.5 and p.x * sx > 0.0); rings = []; K = 15
        a0, a1 = hip.z - 0.03, knee.z + (0.075 if not goalie else 0.12)
        for i in range(K):
            t = i / (K - 1); z = a0 + (a1 - a0) * t; f = (hip.z - z) / (hip.z - knee.z); c = hip.lerp(knee, f); c.y -= 0.012
            r = B.around(lp, c, X, Y, n, h=0.03); ring = []
            for j, q in enumerate(r):
                a = 2 * math.pi * j / n; out_ = math.cos(a) * sx; front = -math.sin(a)
                pad = 0.028 + 0.014 * smoothstep(-0.2, 0.9, out_) + (0.014 if not goalie else -0.03 * t) * smoothstep(0, 0.8, front) - 0.022 * smoothstep(0.1, 0.9, -out_) + extra + 0.008 * t
                # boxy: the pads square it off
                box = 1 / (abs(math.cos(a)) ** 3.4 + abs(math.sin(a)) ** 3.4) ** (1 / 3.4); q = q + pad; q *= 1 + (box - 1) * 0.42
                ring.append(c + X * (math.cos(a) * q) + Y * (math.sin(a) * q))
            rings.append(ring)
        c1 = sum(rings[-1], Vector()) / n; rings.append([p.lerp(c1, 0.13) + Z * 0.006 for p in rings[-1]])  # the padding's edge, and up inside
        rings.append([p.lerp(c1, 0.16) + Z * 0.05 for p in rings[-2]])
        leg = grid(f"Pants_{side}", rings, "Pants"); folds(leg, 0.005, stretch=(1, 1, 0.5))
        B.dress(leg, arm, (f"thigh_{side}", "pelvis"), soft=6); out[f"pants_{side}"] = leg
    return out


def socks(B, arm, L, goalie, official, boots):
    out = {}; n = 28
    for side, sx in (("l", 1), ("r", -1)):
        g = lambda b: arm.matrix_world @ arm.data.bones[f"{b}_{side}"].head_local
        hip, knee, ankle = g("thigh"), g("calf"), g("foot"); pts = B.pick(lambda p, w: wsum(w, f"calf_{side}", f"thigh_{side}", f"foot_{side}", *(("pelvis",) if official else ())) > 0.5 and p.x * sx > 0)
        if official: pts = pts + [v.co.copy() for v in boots[side].data.vertices if v.co.z > 0.125]  # (his trousers hang over the boots)
        bottom = ankle.z + (0.035 if official else 0.075); top = hip.z + 0.03 if official else knee.z + 0.15; K = 30 if official else 24; rings = []
        for i in range(K):
            z = bottom + (top - bottom) * i / (K - 1); c = ankle.lerp(knee, (z - ankle.z) / (knee.z - ankle.z)) if z < knee.z else knee.lerp(hip, (z - knee.z) / (hip.z - knee.z)); c.y -= 0.006
            r = B.around(pts, c, X, Y, n, h=0.034); ring = []; shin = smoothstep(ankle.z + 0.1, ankle.z + 0.22, z) * (1 - smoothstep(knee.z + 0.03, knee.z + 0.14, z)); cap = math.exp(-((z - knee.z - 0.005) / 0.05) ** 2)
            for j, q in enumerate(r):
                a = 2 * math.pi * j / n; front = -math.sin(a); f = smoothstep(-0.1, 0.8, front)
                pad = 0.014 + 0.006 * math.exp(-((z - bottom) / 0.05) ** 2) if official else 0.01 + (shin * (0.008 + 0.018 * f) + cap * 0.016 * f) * (0.2 if goalie else 1)
                ring.append(c + X * (math.cos(a) * (q + pad)) + Y * (math.sin(a) * (q + pad)))
            rings.append(ring)
        c0 = sum(rings[0], Vector()) / n; rings.insert(0, [p.lerp(c0, 0.15) + Z * 0.008 for p in rings[0]])
        ob = grid(f"Socks_{side}", rings, "Socks"); folds(ob, 0.006 if official else 0.0028, stretch=(1, 1, 0.8) if not official else (1, 1, 0.35))
        B.dress(ob, arm, (f"calf_{side}", f"thigh_{side}", f"foot_{side}") + (("pelvis",) if official else ()), soft=5); out[f"socks_{side}"] = ob
    if official:  # the seat of the trousers
        pts = B.pick(lambda p, w: wsum(w, "pelvis", "thigh", "spine_01") > 0.5); rings = []
        for i in range(9):
            z = L["waist"] + 0.01 - 0.028 * i; c = Vector((0, -0.03, z)); r = B.around(pts, c, X, Y, 36, h=0.03)
            rings.append([c + X * (math.cos(2 * math.pi * j / 36) * (q + 0.013)) + Y * (math.sin(2 * math.pi * j / 36) * (q + 0.013)) for j, q in enumerate(r)])
        ob = grid("Socks_seat", rings, "Socks"); B.dress(ob, arm, ("pelvis", "thigh", "spine_01"), soft=5); out["seat"] = ob
    return out


# --- the hard gear -----------------------------------------------------------------------------

def skate(arm, side):
    """The boot (toe cap, laced front, tendon guard), the holder's two posts, and the steel, curved up at the toe."""
    a = arm.matrix_world @ arm.data.bones[f"foot_{side}"].head_local; b = arm.matrix_world @ arm.data.bones[f"ball_{side}"].tail_local
    f = Vector((b.x - a.x, b.y - a.y, 0)).normalized(); s = Vector((-f.y, f.x, 0)); toe = (Vector((b.x, b.y, 0)) - Vector((a.x, a.y, 0))).length + 0.012
    o = Vector((a.x, a.y, 0)); n = 30; out = {}
    # height, how far the boot reaches forward and back of the ankle, its half width
    prof = [(-0.002, toe - 0.014, 0.07, 0.038), (0.004, toe, 0.076, 0.045), (0.02, toe + 0.006, 0.08, 0.050), (0.042, toe + 0.003, 0.08, 0.051), (0.056, toe - 0.01, 0.078, 0.049), (0.066, toe - 0.036, 0.076, 0.047),
            (0.078, toe - 0.082, 0.073, 0.045), (0.094, toe - 0.122, 0.069, 0.044), (0.11, toe - 0.144, 0.067, 0.043), (0.13, toe - 0.158, 0.066, 0.044), (0.155, toe - 0.163, 0.068, 0.046), (0.178, toe - 0.160, 0.072, 0.048)]
    rings = []
    for z, fr, bk, w in prof:
        ring = []
        for j in range(n):
            t = 2 * math.pi * j / n; c, q = math.cos(t), math.sin(t); e = 2.9
            k = 1 / (abs(c) ** e + abs(q) ** e) ** (1 / e); x = c * k * (fr if c > 0 else bk); y = q * k * w * (1 - 0.10 * smoothstep(0.12, 0.22, x))
            ring.append(o + f * x + s * y + Z * (z + (0.014 * smoothstep(0.55, 1, -c) + 0.018 * smoothstep(0.6, 1, c) if z > 0.17 else 0)))
        rings.append(ring)
    cc = sum(rings[-1], Vector()) / n; rings.append([p.lerp(cc, 0.14) for p in rings[-1]]); rings.append([p.lerp(cc, 0.2) - Z * 0.05 for p in rings[-2]])
    boot = grid(f"Boot_{side}", rings, "Boots", cap0=True); on_bone(boot, arm, f"foot_{side}"); out[f"boot_{side}"] = boot
    # the tongue, standing up out of the laces and folded a little forward
    path = curve([o + f * (toe - 0.14) + Z * 0.09, o + f * (toe - 0.168) + Z * 0.14, o + f * (toe - 0.163) + Z * 0.185, o + f * (toe - 0.143) + Z * 0.205], 3)
    out[f"tongue_{side}"] = t = tube(f"Tongue_{side}", path, 0.031, "Tongue", n=10, flat=0.24, side=f); on_bone(t, arm, f"foot_{side}")
    P = lambda q: [(x, z) for x, z in q]
    for nm, q, th, tp in (("post0", P([(-0.066, 0.004), (0.026, 0.004), (0.012, -0.034), (-0.052, -0.034)]), 0.05, 0.42),
                          ("post1", P([(toe - 0.135, 0.004), (toe - 0.025, 0.004), (toe - 0.045, -0.034), (toe - 0.112, -0.034)]), 0.054, 0.4),
                          ("beam", P([(-0.062, -0.026), (toe - 0.032, -0.026), (toe - 0.026, -0.04), (-0.066, -0.04)]), 0.017, 0.8)):
        out[f"{nm}_{side}"] = h = slab(f"Holder_{nm}_{side}", q, f, Z, s, o, th, "Holder", tp); on_bone(h, arm, f"foot_{side}")
    q = [(-0.078, -0.036), (-0.082, -0.046), (-0.07, -0.057), (-0.03, -0.0598), (0.05, -0.06), (toe - 0.09, -0.0598), (toe - 0.04, -0.057), (toe - 0.016, -0.05), (toe - 0.008, -0.04), (toe - 0.012, -0.034)]
    out[f"blade_{side}"] = h = slab(f"Blade_{side}", q, f, Z, s, o, 0.005, "Blade"); on_bone(h, arm, f"foot_{side}")
    return out


def hand_axes(arm, side):
    """Where the stick lies in the hand and how the hand is turned: along the fingers, across to the first finger, and out of its back."""
    g = lambda b: arm.matrix_world @ arm.data.bones[f"{b}_{side}"].head_local
    wrist = g("hand"); kn = (g("index_01") + g("pinky_01")) / 2; al = (kn - wrist); reach = al.length; al.normalize()
    ac = g("index_01") - g("pinky_01"); ac = (ac - al * ac.dot(al)).normalized(); bk = al.cross(ac)
    if bk.x * (1 if side == "l" else -1) < 0: bk = -bk
    return wrist, al, ac, bk, wrist + al * (reach * 0.8)


def glove(arm, side, k=1.0):
    """A hockey glove closed round a stick: a flared cuff, a back of padded rolls, four fingers wrapped round the shaft, the thumb
    over them from the other side."""
    wrist, al, ac, bk, c = hand_axes(arm, side); obs = []
    # the cuff
    rings = []; n = 22
    for t, r in ((0.0, 0.069), (0.012, 0.071), (0.3, 0.066), (0.62, 0.057), (0.85, 0.05), (1, 0.047)):
        o = wrist - al * (0.118 * (1 - t) - 0.012) * k + bk * 0.004
        rings.append([o + (ac * (math.cos(2 * math.pi * j / n) * 1.04) + bk * (math.sin(2 * math.pi * j / n) * 0.9)) * (r * k) for j in range(n)])
    c0 = sum(rings[0], Vector()) / n; rings.insert(0, [p.lerp(c0, 0.18) + al * 0.004 for p in rings[0]])
    rings.insert(0, [p.lerp(c0, 0.2) + al * 0.05 for p in rings[1]])
    obs.append(grid("cuff", rings, "Gloves", face_mat=lambda i, j: "Cuff" if i in (1, 2, 3) and bk.dot(rings[i][j] - c0) > 0.0 else "Gloves"))
    # the back of the hand: rolls across it, from the wrist to the knuckles
    m = 14; rings = []; rows = 19
    for i in range(rows):
        t = i / (rows - 1); roll = abs(math.sin(t * math.pi * 3)) ** 0.5; at = wrist + al * ((-0.006 + t * 0.112) * k) + bk * ((0.024 + 0.014 * math.sin(t * math.pi * 0.6)) * k)
        w = (0.044 + 0.008 * t) * k; h = (0.017 + 0.010 * roll) * k * (0.75 if i in (0, rows - 1) else 1)
        rings.append([at + ac * (math.copysign(abs(math.cos(a)) ** 0.6, math.cos(a)) * w) + bk * (math.copysign(abs(math.sin(a)) ** 0.75, math.sin(a)) * h) for a in (2 * math.pi * j / m for j in range(m))])
    obs.append(grid("back", rings, "Gloves", cap0=True, cap1=True))
    # the palm, thin, against the shaft
    rings = [[wrist + al * (t * k) - bk * (0.016 * k) + ac * (math.cos(a) * 0.042 * k) + bk * (math.sin(a) * 0.017 * k) for a in (2 * math.pi * j / 10 for j in range(10))] for t in (-0.01, 0.02, 0.05, 0.07)]
    obs.append(grid("palm", rings, "Strap", cap0=True, cap1=True))
    # the fingers: three padded joints each, round the shaft from the knuckles to the palm
    for i in range(4):
        x = (-0.0375 + i * 0.025) * k; R = (0.036 + (0.002 if i in (1, 2) else 0)) * k; path = []; steps = 15
        for s in range(steps):
            a = math.radians(74 - 214 * s / (steps - 1)); path.append(c + ac * x + al * (math.cos(a) * R + 0.004) + bk * (math.sin(a) * R))
        obs.append(tube("finger", path, lambda t: (0.0118 + 0.0052 * abs(math.sin(min(1, t * 1.02) * math.pi * 3)) ** 0.5) * k, "Gloves", n=9, side=ac, flat=0.92))
    # the thumb: from the wrist's inside, along the shaft and over the first finger
    path = curve([wrist + ac * 0.034 * k + al * 0.012 - bk * 0.004, c + ac * 0.052 * k - al * 0.03 * k - bk * 0.012 * k, c + ac * 0.066 * k - al * 0.004 - bk * 0.032 * k, c + ac * 0.058 * k + al * 0.026 * k - bk * 0.04 * k], 5)
    obs.append(tube("thumb", path, lambda t: (0.0165 + 0.004 * abs(math.sin(t * math.pi * 2)) ** 0.6 - 0.003 * t) * k, "Gloves", n=10))
    ob = join(obs, f"Glove_{side}"); on_bone(ob, arm, f"hand_{side}")
    return ob


def join(obs, name):
    for o in bpy.context.selected_objects: o.select_set(False)
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]; bpy.ops.object.join(); obs[0].name = name
    return obs[0]


def head_size(B, L):
    hv = B.pick(lambda p, w: wsum(w, "head") > 0.5 and p.z > L["brow"] - 0.012); top = max(p.z for p in hv)
    return max(abs(p.x) for p in hv), min(p.y for p in hv), max(p.y for p in hv), top


def helmet(B, arm, L, official):
    """Two shells of hard plastic: a raised middle, a step along each temple, slots for air, cut high at the brow and low
    behind the ears. A visor hangs from the brow; the strap goes under the chin."""
    out = {}; hx, y0, y1, top = head_size(B, L); cz = L["brow"] - 0.004; cy = (y0 + y1) / 2 + 0.002; rx = hx + 0.021; ry = (y1 - y0) / 2 + 0.024; rz = top - cz + 0.021
    N = 64; K = 17; step = 2 * math.pi / N
    # the rim, up from cz, by the angle from the front (0) to the back (180)
    rim_at = [(0, 0.016), (42, 0.014), (58, 0.004), (70, -0.024), (80, -0.056), (96, -0.066), (116, -0.052), (138, -0.058), (180, -0.074)]

    def rim(d):
        for (a, u), (b, v) in zip(rim_at, rim_at[1:]):
            if d <= b: return u + (v - u) * smoothstep(a, b, d)
        return rim_at[-1][1]

    def at(ang, s, lift=0.0):
        """A place on the shell: the angle round from the front, and 0 at the crown to 1 at the rim."""
        d = math.degrees(abs((ang + math.pi) % (2 * math.pi) - math.pi)); low = rim(d); L1 = rz * math.pi / 2 * 0.98; stop = math.acos(max(0, low) / rz) / (math.pi / 2) * L1 + max(0, -low); go = s * stop
        psi = min(go, L1) / L1 * math.pi / 2; z = rz * math.cos(psi) ** 0.9 if psi < math.pi / 2 - 1e-6 else 0; z -= max(0, go - L1); hor = math.sin(psi) ** 0.88
        if z < 0: hor = 1 - 0.55 * (z / 0.1) ** 2 * (0.4 + 0.6 * smoothstep(120, 180, d))
        e = 2.35; c, q = math.sin(ang), -math.cos(ang); k = 1 / (abs(c) ** e + abs(q) ** e) ** (1 / e)
        x, y = c * k * rx * hor, q * k * ry * hor
        # the raised middle, the step over the temples, the lump at the back, and the lip of the rim
        mid = (1 - smoothstep(0.030, 0.038, abs(x))) * smoothstep(-0.02, 0.02, z); side = smoothstep(0.012, 0.022, z) * (1 - smoothstep(0.05, 0.062, z)) * smoothstep(48, 60, d)
        back = smoothstep(135, 160, d) * math.exp(-((z + 0.01) / 0.03) ** 2); lip = smoothstep(0.93, 1, s) * 0.0025
        r = 1 + (0.0058 * mid + 0.0045 * side + 0.007 * back + lip + lift) / 0.12
        return Vector((x * r, cy + y * r, cz + z * (1 + (0.0058 * mid + lift) / 0.12)))
    ring = lambda s: [at(j * step, s) for j in range(N)]
    rings = [ring(0.035 + 0.965 * i / (K - 1)) for i in range(K)]

    def vent(i, j):
        a = (j + 0.5) * 360 / N; d = min(a, 360 - a)
        front = 6 <= i <= 9 and (13 < d < 19 or 27 < d < 33); temple = i == 10 and (72 < d < 88); crown = i in (3, 4) and 62 < d < 74; back = 5 <= i <= 8 and (150 < d < 156 or 163 < d < 169)
        return not official and (front or temple or crown or back)
    # the slots are sunk a little
    sunk = {}
    for i in range(K - 1):
        for j in range(N):
            if vent(i, j):
                for q in ((i, j), (i, (j + 1) % N), (i + 1, j), (i + 1, (j + 1) % N)): sunk[q] = sunk.get(q, 0) + 1
    for (i, j), c in sunk.items():
        if c >= 2: p = rings[i][j]; rings[i][j] = p.lerp(Vector((0, cy, cz)), 0.035)
    h = grid("Helmet", rings, "Helmet", cap0=True, face_mat=lambda i, j: "Strap" if vent(i, j) else "Helmet"); solid(h, 0.009); on_bone(h, arm, "head"); out["helmet"] = h
    # the strap, from behind the temples under the chin
    chin = min(p.z for p in B.pick(lambda p, w: wsum(w, "head") > 0.6 and p.y < -0.12)); jaw = Vector((0, -0.112, chin - 0.006))
    pts = [at(sx * math.radians(82), 0.95, -0.004) for sx in (1, -1)]
    path = curve([pts[0], Vector((0.066, cy - 0.028, (pts[0].z + jaw.z) / 2 - 0.012)), Vector((0.03, jaw.y + 0.006, jaw.z)), jaw + Z * -0.001, Vector((-0.03, jaw.y + 0.006, jaw.z)), Vector((-0.066, cy - 0.028, (pts[1].z + jaw.z) / 2 - 0.012)), pts[1]], 4)
    out["strap"] = st = tube("Strap", path, 0.0065, "Strap", n=6, flat=0.3, side=Vector((0, 0.35, 1)).normalized()); on_bone(st, arm, "head")
    # the visor
    n = 25; rows = 7; rings = []; span = math.radians(76)
    for i in range(rows):
        t = i / (rows - 1); ring_ = []
        for j in range(n):
            a = -span + 2 * span * j / (n - 1); d = abs(a) / span; lowz = -0.082 + 0.05 * smoothstep(0.62, 1, d); z = 0.022 + (lowz - 0.022) * t
            e = 2.35; c, q = math.sin(a), -math.cos(a); k = 1 / (abs(c) ** e + abs(q) ** e) ** (1 / e); g = 0.0105 + 0.006 * t
            ring_.append(Vector((c * k * (rx + g), cy + q * k * (ry + g), cz + z)))
        rings.append(ring_)
    v = grid("Visor", rings, "Visor", closed=False)
    uv = v.data.uv_layers[0].data  # (across, and 0 at the bottom edge to 1 at the brow: the shader draws the edge)
    for p in v.data.polygons:
        for li, vi in zip(p.loop_indices, p.vertices): uv[li].uv = ((vi % n) / (n - 1), 1 - (vi // n) / (rows - 1))
    on_bone(v, arm, "head"); out["visor"] = v
    return out


def mask(B, arm, L):
    """A goalie's mask: a domed shell with ridges running back from the brow and a step at the temples, a long narrow chin that
    juts out, a framed wire cage standing off a square opening, holes for air, and webbing straps with metal clips."""
    out = {}; hx, y0, y1, top = head_size(B, L); cz = L["brow"] - 0.004; cy = (y0 + y1) / 2 + 0.002; rx = hx + 0.026; rz = top - cz + 0.03; fr = -(y0 - cy) + 0.040; bk = (y1 - cy) + 0.03
    low_at = [(0, -0.170), (14, -0.168), (30, -0.147), (52, -0.120), (80, -0.100), (110, -0.092), (180, -0.082)]
    OPEN_TOP, OPEN_SIDE, N = 0.034, 35, 72

    def low(d):
        for (a, u), (b, v) in zip(low_at, low_at[1:]):
            if d <= b: return u + (v - u) * (d - a) / (b - a)
        return low_at[-1][1]

    def shell(ang, h, lift=0.0):
        """The shell at an angle round from the front and a height from the brow."""
        d = math.degrees(abs((ang + math.pi) % (2 * math.pi) - math.pi)); H = min(1.0, max(0.0, h) / rz); hor = (1 - H ** 2.3) ** (1 / 2.3) if H < 1 else 0.0
        c, q = math.sin(ang), -math.cos(ang); under = smoothstep(-0.03, -0.17, h) if h < -0.03 else 0.0; under = min(1, max(0, (-0.03 - h) / 0.14)); front = q < 0
        # square across the cage, drawing in to a narrow chin below it
        e = 2.7 - 1.35 * under if front else 2.3; k = 1 / (abs(c) ** e + abs(q) ** e) ** (1 / e)
        x = c * k * rx * hor; y = q * k * hor * (fr + 0.012 * smoothstep(0.55, 1, under) if front else bk * (1 - 0.25 * under))
        # the ridges over the dome, the brow's ledge, the step where the back plate meets the shell, the lip of the chin
        up = smoothstep(0.045, 0.075, h) * (1 - smoothstep(0.90, 0.985, H)); ax = abs(x) - 0.012 * smoothstep(0, 1, H)
        r = 0.009 * up * (1 - smoothstep(0.026, 0.033, ax)) - 0.004 * up * math.exp(-((ax - 0.040) / 0.006) ** 2) + 0.004 * up * math.exp(-((ax - 0.058) / 0.010) ** 2)
        r += 0.005 * (1 - smoothstep(38, 60, d)) * math.exp(-((h - 0.045) / 0.011) ** 2)
        r += 0.011 * smoothstep(58, 66, d) * (1 - smoothstep(0.040, 0.052, h)) * (1 - 0.6 * smoothstep(150, 180, d))
        r += 0.006 * (1 - smoothstep(20, 40, d)) * smoothstep(-0.149, -0.170, h) if h < -0.149 else 0.0
        g = 1 + (r + lift) / 0.13
        return Vector((x * g, cy + y * g, cz + h * (1 + (r + lift) / 0.13 if h > 0 else 1)))

    hs = [rz * math.cos(math.radians(2 + (math.degrees(math.acos(OPEN_TOP / rz)) - 2) * i / 12)) for i in range(13)] + [0.014, -0.010, -0.034, -0.055, -0.075]; tail = [0.27, 0.45, 0.63, 0.82, 1.0]

    def at(a, i):
        lean = 0.42 * smoothstep(0.045, 0.12, hs[i]) if i < len(hs) else 0; ang = a + lean * math.sin(a)  # (the paint sweeps back over the dome)
        d = math.degrees(abs((ang + math.pi) % (2 * math.pi) - math.pi)); h = hs[i] if i < len(hs) else -0.075 + (low(d) + 0.075) * tail[i - len(hs)]
        return shell(ang, h)
    K = len(hs) + len(tail); rings = [[at(2 * math.pi * j / N, i) for j in range(N)] for i in range(K)]

    def face(i, j):
        d = (j + 0.5) * 360 / N; d = min(d, 360 - d); inside = 12 <= i < len(hs)
        if inside and d < OPEN_SIDE: return None
        if i > len(hs) - 1 and d < OPEN_SIDE: return "Trim" if d > 20 else "Pads"  # the chin
        if i < 11 and d < 10: return "Pads"
        if i < 11 and d < 15: return "Accent"
        if d > 115: return "Pads"
        return "Accent" if d > 105 else "Trim"
    m = grid("Mask", rings, "Pads", cap0=True, face_mat=face); m.data.materials.append(bpy.data.materials.get("Strap") or bpy.data.materials.new("Strap")); solid(m, 0.007, lining=True); on_bone(m, arm, "head"); out["mask"] = m
    parts = []

    def normal(a, h):
        n = (shell(a + 0.03, h) - shell(a - 0.03, h)).cross(shell(a, h + 0.004) - shell(a, h - 0.004)); n.normalize(); o = shell(a, h) - Vector((0, cy, cz)); return n if n.dot(o) > 0 else -n

    def patch(deg, h, shape, mat, lift=0.0012, deep=0.0):
        """A flat piece on the shell: its outline in metres round and up from a place on it."""
        a = math.radians(deg); n = normal(a, h); o = shell(a, h) + n * lift; u = Z.cross(n).normalized(); v = n.cross(u); ring = [o + u * x * (1 if deg > 0 else -1) + v * y for x, y in shape]
        parts.append(grid("bit", [ring, [p - n * (0.004 + deep) for p in ring]], mat, cap0=True))
    hole = lambda r: [(math.cos(t) * r, math.sin(t) * r) for t in (2 * math.pi * k / 10 for k in range(10))]
    wedge = [(-0.012, 0.006), (-0.008, 0.009), (0.011, 0.007), (0.013, 0.003), (0.002, -0.009), (-0.003, -0.009)]
    for sd in (1, -1):
        patch(sd * 24, 0.088, wedge, "Strap"); patch(sd * 58, 0.072, hole(0.0055), "Strap"); patch(sd * 80, 0.002, [(x * 1.1, -y * 1.5) for x, y in wedge], "Strap"); patch(sd * 80, -0.045, hole(0.0065), "Strap")
        patch(sd * 34, -0.128, [(x * 0.9, y * 0.8) for x, y in wedge], "Strap")
        # the webbing: over the temple to the back plate, and from the jaw round under the ear
        for (d0, h0), (d1, h1), wide in (((62, 0.066), (112, 0.030), 0.011), ((44, -0.104), (104, -0.078), 0.012)):
            line = [(d0 + (d1 - d0) * t / 8, h0 + (h1 - h0) * t / 8) for t in range(9)]
            rows = [[shell(math.radians(sd * d), h + w, 0.002 + g) for d, h in line] for w, g in ((-wide, -0.003), (-wide, 0.001), (wide, 0.001), (wide, -0.003))]
            parts.append(grid("web", rows, "Webbing", closed=False))
            d, h = line[2]; patch(sd * d, h, [(-0.007, -wide - 0.003), (0.007, -wide - 0.003), (0.007, wide + 0.003), (-0.007, wide + 0.003)], "Cage", lift=0.0045)
            d, h = line[2]; patch(sd * d, h, [(-0.004, -wide), (0.004, -wide), (0.004, wide), (-0.004, wide)], "Webbing", lift=0.0055)

    # the cage: a heavy frame round the opening, bent bars inside it, standing off the shell
    def on(x, h, lift):
        lo, hi = 0.0, math.radians(75)
        for _ in range(22):
            a = (lo + hi) / 2
            if shell(a, h, lift).x < abs(x): lo = a
            else: hi = a
        v = shell(lo, h, lift); return Vector((math.copysign(v.x, x), v.y, v.z)) if abs(x) > 1e-4 else shell(0, h, lift)
    # It bows: round from side to side, so it wraps the face, and out from the brow to its fullest at the mouth and back in to the chin.
    TOP, BOT = OPEN_TOP + 0.008, -0.116; half = lambda h: 0.088 if h > -0.045 else 0.088 - 0.034 * ((-0.045 - h) / 0.071) ** 1.5

    def bow(x, h):
        t = min(1.0, max(0.0, (TOP - h) / (TOP - BOT))); w = half(h); u = min(1.0, abs(x) / w); side = on(w, h, 0.007).y
        front = shell(0, h).y - 0.008 - 0.030 * math.sin(math.pi * t ** 1.15); return Vector((x, side + (front - side) * (1 - u ** 2.1), cz + h))
    corner = 0.016; line = lambda a, b, n: [(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n) for k in range(n)]
    right = [(half(h), h) for h in [TOP - corner + (BOT + corner - TOP + corner) * k / 9 for k in range(10)]]; foot = half(BOT) - corner * 0.7
    edge = [*line((-half(TOP) + corner, TOP), (half(TOP) - corner, TOP), 12), (half(TOP) - corner, TOP), (half(TOP) - corner * 0.3, TOP - corner * 0.3), *right, *line((foot, BOT), (-foot, BOT), 8), (-foot, BOT), *[(-x, h) for x, h in right[::-1]], (-half(TOP) + corner * 0.3, TOP - corner * 0.3)]
    ring = [bow(x, h) for x, h in edge]; wires = [tube("w", [*ring, ring[0]], 0.0034, "Cage", n=6, caps=False)]
    for h in (0.012, -0.028, -0.054, -0.083):
        w = half(h); wires.append(tube("w", [bow(-w + 2 * w * k / 14, h) for k in range(15)], 0.0024, "Cage", n=5, caps=False))
    for x in (-0.060, -0.030, 0.0, 0.030, 0.060):
        b = BOT if abs(x) < 0.05 else BOT + 0.016; wires.append(tube("w", [bow(x * (1 - 0.25 * smoothstep(0.02, 0.116, -h)), h) - Y * 0.003 for h in [TOP + (b - TOP) * k / 11 for k in range(12)]], 0.0024, "Cage", n=5, caps=False))
    # the clips that hold it: two at the brow, one each side, one at the chin
    for d, h in ((14, TOP + 0.005), (-14, TOP + 0.005), (46, 0.0), (-46, 0.0), (0, BOT - 0.005)): patch(d, h, [(-0.006, -0.008), (0.006, -0.008), (0.006, 0.008), (-0.006, 0.008)], "Cage", lift=0.009, deep=0.008)
    out["cage"] = c = join([*wires, *parts], "Cage"); on_bone(c, arm, "head")
    return out


def leg_pad(arm, side):
    """A leg pad: a flat, stiff face with a raised roll down each edge and breaks at the knee, wider over the boot; the piece above
    the knee rides on the thigh, as it bends there."""
    sx = 1 if side == "l" else -1; g = lambda b: arm.matrix_world @ arm.data.bones[f"{b}_{side}"].head_local; knee, ankle = g("calf"), g("foot")
    cx = (knee.x + ankle.x) / 2; back = max(knee.y, ankle.y) - 0.012; z0, z1 = ankle.z - 0.062, knee.z + 0.15; K = 34
    # across the face, from the inside edge to the outside (in half widths) and out from the shin
    face = [(-1.0, 0.25), (-1.02, 0.6), (-0.97, 0.93), (-0.86, 1.06), (-0.74, 1.02), (-0.66, 0.9), (-0.4, 0.93), (0, 0.95), (0.4, 0.93), (0.62, 0.9), (0.7, 1.03), (0.84, 1.1), (0.97, 0.97), (1.03, 0.62), (1.0, 0.2), (0.6, 0.0), (0, -0.02), (-0.6, 0.0)]
    rings = []
    for i in range(K):
        t = i / (K - 1); z = z0 + (z1 - z0) * t; w = 0.138 + 0.006 * math.sin(t * math.pi) - 0.02 * smoothstep(0.93, 1, t); d = 0.148 - 0.022 * smoothstep(0, 0.5, t)
        kz = (z - knee.z) / 0.06; brk = 0.018 * (math.exp(-((kz + 1.3) / 0.22) ** 2) + math.exp(-((kz - 0.1) / 0.22) ** 2) + math.exp(-((kz - 1.5) / 0.22) ** 2)); out_ = 0.062 * smoothstep(-0.03, 0.13, z - knee.z); bow = 0.018 * math.cos(t * math.pi * 1.2) + 0.028 * (1 - smoothstep(0, 0.16, t))
        end = 0.85 if i in (0, K - 1) else 1
        rings.append([Vector((cx + sx * x * w * end, back - out_ - (y * end * d + bow * smoothstep(0, 0.8, y)) + (brk * smoothstep(0.7, 0.95, y)), z)) for x, y in face])

    def paint(i, j):
        t = (i + 0.5) / (K - 1); x = (face[j][0] + face[(j + 1) % len(face)][0]) / 2; front = face[j][1] > 0.55
        if not front: return "Pads" if face[j][1] > 0.1 else "Strap"
        if x > 0.66: return "Trim" if not 0.36 < t < 0.42 else "Accent"
        if 0.36 < t < 0.42: return "Accent"
        if 0.42 < t < 0.56 or t < 0.1: return "Trim"
        return "Pads"
    pad = grid(f"Pad_{side}", rings, "Pads", cap0=True, cap1=True, face_mat=paint); on_bone(pad, arm, f"calf_{side}"); out = {f"pad_{side}": pad}
    # above the knee
    rings = []; c = Vector((knee.x, knee.y - 0.17, knee.z + 0.09)); M = 9
    for i in range(M):
        t = i / (M - 1); w = 0.112 - 0.012 * t; h = 0.036 * (1 - 0.35 * abs(2 * t - 1) ** 4)
        rings.append([c + Z * (0.15 * t) + X * (math.copysign(abs(math.cos(a)) ** 0.45, math.cos(a)) * w) + Y * (math.copysign(abs(math.sin(a)) ** 0.55, math.sin(a)) * h) for a in (2 * math.pi * j / 20 for j in range(20))])
    out[f"thighrise_{side}"] = th = grid(f"ThighRise_{side}", rings, "Pads", cap0=True, cap1=True, face_mat=lambda i, j: "Trim" if i in (3, 4) else "Pads"); on_bone(th, arm, f"thigh_{side}")
    # the straps round the calf
    for q in (0.3, 0.52, 0.7):
        z = ankle.z + (knee.z - ankle.z) * q; cc = ankle.lerp(knee, q); out[f"strap_{side}{q}"] = s = tube(f"PadStrap_{side}", [Vector((cc.x + math.cos(a) * 0.105, back - 0.02 + math.sin(a) * 0.1, z)) for a in (math.pi * k / 10 for k in range(11))], 0.012, "Strap", n=6, flat=0.25, side=Vector((0, 0.7, 0.0001))); on_bone(s, arm, f"calf_{side}")
    return out


def blocker(arm):
    """The board on the back of the stick hand, and the padding over its fingers."""
    wrist, al, ac, bk, c = hand_axes(arm, "r"); n = 28; o = c + bk * 0.064 - al * 0.055; HL, HW = 0.19, 0.103; rings = []
    for h, s in ((-0.016, 0.9), (-0.012, 0.97), (0.0, 1.0), (0.012, 0.985), (0.019, 0.93), (0.022, 0.72), (0.022, 0.45), (0.022, 0.2)):
        ring = []
        for j in range(n):
            a = 2 * math.pi * j / n; u = math.copysign(abs(math.cos(a)) ** 0.42, math.cos(a)) * HL * s; v = math.copysign(abs(math.sin(a)) ** 0.42, math.sin(a)) * HW * s
            ring.append(o + al * u + ac * v + bk * (h + 0.9 * max(0, -u - 0.1) ** 1.6))  # (bent up over the forearm)
        rings.append(ring)

    def paint(i, j):
        if i < 3: return "PadsTrim"
        return "Pads" if i < 5 else "PadsTrim"
    board = grid("Blocker", rings, "PadsTrim", cap0=True, cap1=True, face_mat=paint)
    guard = grid("guard", [[o + al * (0.10 + t * 0.075) + bk * (-0.03 - 0.02 * t) + ac * (math.copysign(abs(math.cos(a)) ** 0.6, math.cos(a)) * 0.07) + bk * (math.sin(a) * 0.024) for a in (2 * math.pi * j / 14 for j in range(14))] for t in (0, 0.33, 0.66, 1)], "Pads", cap0=True, cap1=True)
    ob = join([board, guard], "Blocker"); on_bone(ob, arm, "hand_r"); return ob


def trapper(arm):
    """The catching glove: a deep pocket open to the palm's side, laced webbing between the thumb and the first finger, a wide cuff."""
    wrist, al, ac, bk, c = hand_axes(arm, "l"); n = 36; o = c + al * 0.035 + ac * 0.022; obs = []

    def out_to(a):
        """How far the edge is from the middle: longest over the pocket (between the fingers and the thumb), short at the heel."""
        return 0.112 + 0.046 * math.exp(-((((a - math.radians(48) + math.pi) % (2 * math.pi)) - math.pi) / 0.75) ** 2) + 0.012 * math.cos(a)
    rings = []; R = 10
    for i in range(R):
        q = (i + 0.35) / (R - 0.65)
        rings.append([o + (al * math.cos(a) + ac * math.sin(a)) * (out_to(a) * q) + bk * (0.034 - 0.118 * q ** 2.4) for a in (2 * math.pi * j / n for j in range(n))])

    def paint(i, j):
        a = 360 * (j + 0.5) / n
        if 32 < a < 66 and i >= 4: return "PadsStrap" if j % 2 else "Pads"
        return "PadsTrim" if i in (5, 6) and not 20 < a < 78 else "Pads"
    bowl = solid(grid("bowl", rings, "Pads", cap0=True, face_mat=paint), 0.02, inward=False); obs.append(bowl)
    rim = rings[-1]; obs.append(tube("rim", [*rim, rim[0]], 0.0125, "PadsAccent", n=7, caps=False))
    cuff = []
    for t, r in ((0, 0.092), (0.02, 0.096), (0.5, 0.082), (1, 0.066)):
        q = wrist - al * (0.165 * (1 - t) - 0.02); cuff.append([q + ac * (math.cos(2 * math.pi * j / 22) * r * 1.05) + bk * (math.sin(2 * math.pi * j / 22) * r * 0.85) for j in range(22)])
    obs.append(solid(grid("cuff", cuff, "Pads", face_mat=lambda i, j: "PadsTrim" if i == 1 else "Pads"), 0.014))
    ob = join(obs, "Trapper"); on_bone(ob, arm, "hand_l"); return ob


# --- all of it ---------------------------------------------------------------------------------

def make_skater_gear(body, arm, goalie=False, official=False, look=None):
    """The gear, and (look) what shows of the man under it: {"hair": None, "short" or "flow", "beard": None,
    "short" or "full", "color": "rrggbb"}."""
    L = landmarks(arm); parts = {}; J = bake_in_place(body); look = look or {}; B = Body(body)
    if look.get("beard"): beard(body, L, J, look["beard"])
    if look.get("hair"): parts["hair"] = hair_under_helmet(B, arm, L, look["hair"], look.get("color", "3b2a20"))
    for side in ("l", "r"): parts.update(skate(arm, side))
    if official: bpy.data.objects.remove(parts.pop("tongue_l")); bpy.data.objects.remove(parts.pop("tongue_r"))
    shorts = {} if official else breezers(B, arm, L, goalie); parts.update(shorts)
    parts.update(socks(B, arm, L, goalie, official, {k: parts[f"boot_{k}"] for k in ("l", "r")}))
    parts["jersey"] = jersey_body(B, arm, L, goalie, official, list(shorts.values()))
    for side in ("l", "r"): parts[f"sleeve_{side}"] = sleeve(B, arm, L, side, goalie, official)
    if goalie:
        parts.update(mask(B, arm, L)); parts["blocker"] = blocker(arm); parts["trapper"] = trapper(arm); parts["glove_r"] = glove(arm, "r", 0.95)
        for side in ("l", "r"): parts.update(leg_pad(arm, side))
    else:
        parts.update(helmet(B, arm, L, official))
        if official: bpy.data.objects.remove(parts.pop("visor"))
        else:
            for side in ("l", "r"): parts[f"glove_{side}"] = glove(arm, side)
    # the man himself: only the head and neck show, and an official's hands
    for v in body.data.vertices:  # (his neck goes straight down inside the collar)
        r = math.hypot(v.co.x, v.co.y + 0.022); t = 1 - smoothstep(L["neck"] + 0.0, L["neck"] + 0.035, v.co.z)
        if v.co.z > L["neck"] - 0.1 and r > 0.074 and t > 0 and abs(v.co.x) < 0.2: f = 1 + (0.074 / r - 1) * t; v.co.x *= f; v.co.y = (v.co.y + 0.022) * f - 0.022
    keep_only(body, lambda i, co, w: (wsum(w, "head", "neck") > 0.25 and co.z > L["neck"] - 0.06) or (official and wsum(w, "hand", "index", "middle", "ring", "pinky", "thumb") > 0.35) or (official and any((co - L[f"wrist_{q}"]).length < 0.075 and wsum(w, f"lowerarm_{q}") > 0.3 for q in ("l", "r"))))
    return parts


# --- what shows of the man ----------------------------------------------------------------------

def beard(body, L, J, kind):
    """A beard: how thick it grows at each point of his skin, painted into the mesh (the vertex colours: Kit.shader draws the
    hair there). "full" is a playoff beard up the cheeks and down the throat, standing off the skin; "short" is trimmed to the jaw."""
    full = kind == "full"; w = weights(body); me = body.data
    # the lips meet about 2.4 cm under the tip of the nose, the face's most forward point between the jaw and the
    # eyes (MPFB's mouth marker sits up at the nose)
    jaw = J.get("joint-jaw"); eye = J.get("joint-l-eye")
    mid = [v.co for v, vw in zip(me.vertices, w) if wsum(vw, "head") > 0.5 and abs(v.co.x) < 0.01
           and (jaw is None or jaw.z < v.co.z) and (eye is None or v.co.z < eye.z)]
    mouth_z = min(mid, key=lambda c: c.y).z - 0.024; norms = smooth_normals(body); grown = []
    paint = me.color_attributes.new("beard", "FLOAT_COLOR", "POINT")
    for v, vw in zip(me.vertices, w):
        co = v.co; dz = co.z - mouth_z; side = max(0.0, abs(co.x) - 0.03)
        top = (0.017 + side * 0.55) if full else ((0.015 if abs(co.x) < 0.026 else -0.008) + side * 0.45); low = -0.095 if full else -0.07
        k = (1 - smoothstep(top - 0.005, top + 0.005, dz)) * smoothstep(low - 0.012, low + 0.012, dz) * (1 - smoothstep(L["head_y"] - 0.02, L["head_y"], co.y))
        k *= max(smoothstep(0.024, 0.031, abs(co.x)), smoothstep(0.006, 0.011, dz), 1 - smoothstep(-0.018, -0.012, dz))  # (the lips)
        if wsum(vw, "head", "neck") < 0.5: k = 0.0
        paint.data[v.index].color = (k, k, k, 1); grown.append(k)
    if full:
        for v, k in zip(me.vertices, grown): v.co = v.co + norms[v.index] * (0.006 * k)


def hair_under_helmet(B, arm, L, kind, color):
    """The hair that shows below the back of the helmet: trimmed at the nape ("short"), or the flow down to the
    collar ("flow"), standing off the neck and ending in a ragged edge."""
    flow = kind == "flow"; rim = L["brow"] - 0.078; low = L["neck"] + 0.004 if flow else rim - 0.03; n = 31; rows = 9
    pts = B.pick(lambda p, w: wsum(w, "head", "neck") > 0.4); rings = []
    for i in range(rows):
        t = i / (rows - 1); ring = []
        for j in range(n):
            a = math.radians(-8 + 196 * j / (n - 1)); edge = smoothstep(0, 0.16, min(j, n - 1 - j) / (n - 1)); jag = 0.5 + 0.5 * math.sin(j * 2.1) * math.sin(j * 0.77 + 1)
            z = rim + 0.03 + (low - rim - 0.03) * t * (0.55 + 0.45 * edge) - (0.012 if flow else 0.004) * jag * t; c = Vector((0, L["head_y"] + 0.01, z))
            if j == 0: r = B.around(pts, Vector((0, L["head_y"] + 0.01, rim + 0.03 + (low - rim - 0.03) * t)), X, Y, 40, h=0.016)
            q = a / (2 * math.pi) * 40; k = math.floor(q); q = r[k % 40] * (1 - q + k) + r[(k + 1) % 40] * (q - k)
            off = (0.004 + (0.008 + 0.012 * t if flow else 0.003) * (1 - 0.35 * max(0, 2 * t - 1) ** 2)) * edge + 0.0025 * math.sin(j * 1.9) * edge * t
            ring.append(c + X * (math.cos(a) * (q + off)) + Y * (math.sin(a) * (q + off)))
        rings.append(ring)
    h = grid("Hair", rings, f"Hair_{color}", closed=False); solid(h, 0.004)
    B.dress(h, arm, ("head", "neck"), soft=2)
    return h
