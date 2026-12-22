"""Shared helpers for the Blender scripts that make the 3D view's players (run headless:
blender -b --factory-startup? no: the MPFB add-on must load, so plain `blender -b -P <script>`)."""
import math, os, sys
import bpy

MPFB = "bl_ext.user_default.mpfb"
DATA = os.path.join(os.environ["APPDATA"], "Blender Foundation", "Blender", "5.3", "extensions", ".user", "user_default", "mpfb", "data")


def mpfb(module, name):
    mod = __import__(f"{MPFB}.services.{module}", fromlist=[name])
    return getattr(mod, name)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def preview(path, targets=None, size=(900, 900), views=("front", "side", "back")):
    """Render quick previews (workbench, textured) from the front, the side and the back."""
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.light = "STUDIO"
    scene.display.shading.color_type = "TEXTURE"
    scene.display.shading.show_shadows = True
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.render.film_transparent = False
    world = bpy.data.worlds.new("w"); scene.world = world
    cam_data = bpy.data.cameras.new("cam"); cam = bpy.data.objects.new("cam", cam_data)
    scene.collection.objects.link(cam); scene.camera = cam
    cam_data.lens = 70
    out = []
    for v in views:
        ang = {"front": 0, "side": 90, "back": 180, "three": 35}[v]
        r = 6.5
        a = math.radians(ang)
        cam.location = (math.sin(a) * -r * 0 + r * math.sin(a), -r * math.cos(a), 1.05)
        cam.rotation_euler = (math.radians(90), 0, a)
        p = f"{path}_{v}.png"
        scene.render.filepath = p
        bpy.ops.render.render(write_still=True)
        out.append(p)
    return out


def closeups(path, kind="skater", size=640):
    """Quick pictures of one man from all round and up close (workbench, plain colours): <path>_<view>.png."""
    from mathutils import Vector
    scene = bpy.context.scene; scene.render.engine = "BLENDER_WORKBENCH"; sh = scene.display.shading
    sh.light = "STUDIO"; sh.color_type = "MATERIAL"; sh.show_shadows = True; sh.show_cavity = True; sh.show_backface_culling = True
    scene.render.resolution_x, scene.render.resolution_y = size * 16 // 9, size; scene.world = scene.world or bpy.data.worlds.new("w"); scene.world.color = (0.6, 0.65, 0.7)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); scene.collection.objects.link(cam); scene.camera = cam; cam.data.sensor_fit = "VERTICAL"; cam.data.sensor_height = 36
    views = {"front": ((0.6, -7, 1.2), (0, 0, 0.93), 100), "back": ((-3.5, 6, 1.5), (0, 0, 0.93), 100), "side": ((7, -0.8, 1.2), (0, 0, 0.93), 100),
             "head": ((1.0, -2.2, 1.95), (0, -0.06, 1.77), 170), "head3": ((1.6, -1.7, 1.85), (0, -0.06, 1.76), 170), "headup": ((0.5, -1.5, 3.2), (0, -0.1, 1.77), 170), "headside": ((2.4, -0.3, 1.9), (0, -0.06, 1.78), 170), "hand": ((1.6, -1.7, 1.5), (0.55, -0.28, 1.14), 170),
             "hand2": ((-0.9, -1.9, 1.0), (0.5, -0.28, 1.14), 170), "foot": ((1.9, -1.6, 0.5), (0.2, -0.08, 0.12), 150), "legs": ((-2.2, -3.4, 0.9), (0, 0, 0.55), 110), "handr": ((-1.9, -1.4, 1.5), (-0.55, -0.28, 1.14), 150)}
    for v, (at, to, lens) in views.items():
        cam.data.lens = lens; cam.location = at; cam.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = f"{path}_{v}.png"; bpy.ops.render.render(write_still=True)
