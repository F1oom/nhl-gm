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
