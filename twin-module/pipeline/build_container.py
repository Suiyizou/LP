# Blender 4.2 headless scene builder for the 装箱数字孪生 (container loading digital twin).
# Reads realdata/pack-plan.json (output of LogisticsPlus packing worker) and builds:
#   - 40HQ container shell (neon edge bars + glass walls + steel floor)
#   - every placed cargo box at its real coordinates
#   - lights, camera, dark studio world
#   - renders beauty still / loading animation frames, exports .glb and .blend
#
# Usage:
#   blender --background --factory-startup --python tools/blender/build_container.py -- \
#       --plan realdata/pack-plan.json --outdir out/blender --anim 1 --frames 264 --fps 24

import bpy
import json
import math
import os
import sys
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def arg(name, default=None):
    if name in argv:
        return argv[argv.index(name) + 1]
    return default


PLAN_PATH = arg("--plan", "realdata/pack-plan.json")
OUTDIR = arg("--outdir", "out/blender")
ANIM = arg("--anim", "0") == "1"
FPS = int(arg("--fps", "30"))
ANIM_FRAMES = int(arg("--frames", "264"))
RES_X = int(arg("--resx", "1920"))
RES_Y = int(arg("--resy", "1080"))
SAMPLES = int(arg("--samples", "16"))

OUTDIR = os.path.abspath(OUTDIR)
os.makedirs(OUTDIR, exist_ok=True)
os.makedirs(os.path.join(OUTDIR, "anim"), exist_ok=True)

plan = json.load(open(PLAN_PATH, encoding="utf-8"))
C = plan["container"]
L, W, H = float(C["L"]), float(C["W"]), float(C["H"])
ITEMS = plan["items"]
if not ITEMS or not plan.get("validatedOrder") or plan.get("status") not in ("pass","review"):
    raise ValueError("Re-export a plan with a validated loading path.")
if [it.get("order") for it in ITEMS] != list(range(1,len(ITEMS)+1)):
    raise ValueError("Invalid loading order")
DOOR = L if plan["doorEnd"] == "max" else 0
WALL = L - DOOR

# ----------------------------------------------------------------------------- helpers


def s2l(c):
    c = c / 255.0
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_lin(h, boost=1.0):
    h = h.lstrip("#")
    return (min(1.0, s2l(int(h[0:2], 16)) * boost), min(1.0, s2l(int(h[2:4], 16)) * boost), min(1.0, s2l(int(h[4:6], 16)) * boost))


def make_mat(name, color, rough=0.5, metal=0.0, emit=None, emit_strength=0.0, alpha=1.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (color[0], color[1], color[2], 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emit is not None:
        b.inputs["Emission Color"].default_value = (emit[0], emit[1], emit[2], 1)
        b.inputs["Emission Strength"].default_value = emit_strength
    if alpha < 1.0:
        b.inputs["Alpha"].default_value = alpha
        try:
            m.surface_render_method = "BLENDED"
        except Exception:
            pass
    return m


def add_box(name, sx, sy, sz, cx, cy, cz, material=None, bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(cx, cy, cz))
    o = bpy.context.active_object
    o.name = name
    o.scale = (sx, sy, sz)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if material is not None:
        o.data.materials.append(material)
    if bevel > 0:
        mod = o.modifiers.new("bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 1
        mod.limit_method = "ANGLE"
    return o


def look_at(obj, target):
    d = Vector(target) - obj.location
    obj.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()


# ----------------------------------------------------------------------------- reset
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
scene.render.engine = "BLENDER_EEVEE_NEXT"
scene.render.resolution_x = RES_X
scene.render.resolution_y = RES_Y
scene.render.resolution_percentage = 100
scene.render.fps = FPS
scene.render.image_settings.file_format = "PNG"
scene.render.film_transparent = False
try:
    scene.eevee.taa_render_samples = SAMPLES
    scene.eevee.use_raytracing = False
except Exception:
    pass
try:
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
except Exception:
    pass

# world: dark navy studio
world = bpy.data.worlds.new("World")
scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes["Background"]
bg.inputs[0].default_value = (0.006, 0.016, 0.040, 1)
bg.inputs[1].default_value = 0.7

# ----------------------------------------------------------------------------- materials
CYAN = (0.06, 0.52, 0.90)
NEON = make_mat("NeonCyan", (0.02, 0.10, 0.20), rough=0.3, metal=0.2, emit=CYAN, emit_strength=3.2)
NEON_DOOR = make_mat("NeonDoor", (0.05, 0.20, 0.35), rough=0.25, metal=0.2, emit=(0.16, 0.62, 1.0), emit_strength=5.0)
GLASS = make_mat("ContainerGlass", (0.03, 0.10, 0.22), rough=0.15, metal=0.0, emit=(0.02, 0.09, 0.20), emit_strength=0.12, alpha=0.045)
FLOOR_SLAB = make_mat("ContainerFloor", (0.035, 0.065, 0.11), rough=0.55, metal=0.25)
STAGE_FLOOR = make_mat("StageFloor", (0.012, 0.022, 0.045), rough=0.32, metal=0.55)

cargo_mats = {}
for cg in plan["cargos"]:
    col = hex_lin(cg["color"], 0.95)
    kind = cg["type"]
    rough = 0.62 if kind == "normal" else 0.42
    metal = 0.15 if kind == "normal" else 0.35
    em = 0.10 if kind == "normal" else 0.16
    cargo_mats[cg["id"]] = make_mat("Cargo_" + cg["id"], col, rough=rough, metal=metal, emit=col, emit_strength=em)

# ----------------------------------------------------------------------------- stage
add_box("StageFloor", 70, 44, 0.04, L / 2, 0, -0.085, STAGE_FLOOR)
# soft cyan ring/grid accent under the container
GRID = make_mat("Grid", (0.02, 0.05, 0.1), rough=0.4, emit=(0.05, 0.35, 0.7), emit_strength=0.9)
for gi in range(0, int(L) + 1, 2):
    add_box("grid_x_%d" % gi, 0.012, W + 0.5, 0.006, gi, 0, -0.062, GRID)

# ----------------------------------------------------------------------------- container
T = 0.045  # edge bar thickness
# floor slab (top surface at z = 0)
add_box("ContFloor", L, W, 0.05, L / 2, 0, -0.025, FLOOR_SLAB)

# glass walls: two sides, front wall, roof
for nm, sx, sy, sz, cx, cy, cz in [
    ("GlassSideR", L, 0.012, H, L / 2, W / 2, H / 2),
    ("GlassSideL", L, 0.012, H, L / 2, -W / 2, H / 2),
    ("GlassFront", 0.012, W, H, WALL, 0, H / 2),
    ("GlassRoof", L, W, 0.012, L / 2, 0, H),
]:
    add_box(nm, sx, sy, sz, cx, cy, cz, GLASS)

# neon edge bars
edges = []
for z in (0.0, H):
    edges.append(((L + T, T, T), (L / 2, W / 2, z), NEON))
    edges.append(((L + T, T, T), (L / 2, -W / 2, z), NEON))
    edges.append(((T, W + T, T), (WALL, 0, z), NEON))
    edges.append(((T, W + T, T), (DOOR, 0, z), NEON_DOOR))
for x in (0.0, L):
    m = NEON_DOOR if x == DOOR else NEON
    edges.append(((T, T, H + T), (x, W / 2, H / 2), m))
    edges.append(((T, T, H + T), (x, -W / 2, H / 2), m))
for i, (size, loc, mat) in enumerate(edges):
    add_box("edge_%02d" % i, size[0], size[1], size[2], loc[0], loc[1], loc[2], mat, bevel=0.008)

# ----------------------------------------------------------------------------- cargo
# Planner order, including support dependencies and the measured door.
N = len(ITEMS)
ANIM_FRAMES = max(ANIM_FRAMES,N*6+FPS)
anim_objs = []
for idx, it in enumerate(ITEMS):
    w, h, d = float(it["w"]), float(it["h"]), float(it["d"])
    cx, cy, cz = float(it["x"]) + w / 2, float(it["y"]) + h / 2, float(it["z"]) + d / 2
    m = cargo_mats.get(it["cargoId"])
    o = add_box("cargo_%03d" % idx, w, h, d, cx, cy, cz, m, bevel=0.006)
    if ANIM:
        f0 = 1 + idx * (ANIM_FRAMES - FPS) // N
        f1 = (idx + 1) * (ANIM_FRAMES - FPS) // N
        o.hide_render = True
        o.hide_viewport = True
        o.keyframe_insert("hide_render", frame=1)
        o.keyframe_insert("hide_viewport", frame=1)
        o.hide_render = False
        o.hide_viewport = False
        o.keyframe_insert("hide_render", frame=f0)
        o.keyframe_insert("hide_viewport", frame=f0)
        # Sample the same motion used by the interactive player.
        for frame in range(f0, f1+1):
            pts = it["path"]
            pos = (frame-f0) / max(1, f1-f0) * (len(pts)-1)
            i = min(len(pts)-2, int(pos))
            x, y, z = [a+(b-a)*(pos-i) for a,b in zip(pts[i],pts[i+1])]
            o.location = (x+w/2, z+h/2, y+d/2)
            o.keyframe_insert("location", frame=frame)
        anim_objs.append(o)

if ANIM:
    scene.frame_start = 1
    scene.frame_end = ANIM_FRAMES

# ----------------------------------------------------------------------------- lights
def add_area(name, energy, size, loc, target, color=(1, 1, 1)):
    ld = bpy.data.lights.new(name, type="AREA")
    ld.energy = energy
    ld.size = size
    ld.color = color
    lo = bpy.data.objects.new(name, ld)
    scene.collection.objects.link(lo)
    lo.location = loc
    look_at(lo, target)
    return lo


target = (L / 2, 0, 1.0)
add_area("Key", 2600, 10, (L * 0.05, -7.5, 8.5), target, (0.95, 0.97, 1.0))
add_area("Fill", 900, 9, (L * 0.95, 6.5, 5.5), target, (0.75, 0.85, 1.0))
add_area("Top", 1600, 8, (L * 0.55, 0.0, 10.5), (L / 2, 0, 0.5), (0.6, 0.85, 1.0))
add_area("Rim", 1200, 6, (-4.5, -2.5, 3.5), target, (0.35, 0.7, 1.0))

# ----------------------------------------------------------------------------- camera
cam_data = bpy.data.cameras.new("Camera")
cam_data.lens = 42
cam_data.sensor_width = 36
cam = bpy.data.objects.new("Camera", cam_data)
scene.collection.objects.link(cam)
scene.camera = cam
ctarget = Vector((L / 2 + 0.15, 0, H * 0.28))
cdir = Vector((-0.66, 0.60, 0.45)).normalized()
cam.location = ctarget + cdir * 19.5
cam_data.lens = 40
cam_data.shift_y = -0.02
look_at(cam, ctarget)

# ----------------------------------------------------------------------------- export GLB + blend
try:
    bpy.ops.object.select_all(action="DESELECT")
    for o in scene.objects:
        if o.type == "MESH":
            try: o.select_set(True)
            except Exception: pass
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUTDIR, "container_loaded.glb"), export_format="GLB", use_selection=True)
    print("GLB exported")
except Exception as e:
    print("GLB export failed:", e)

# ----------------------------------------------------------------------------- render beauty still
if not ANIM:
    scene.render.filepath = os.path.join(OUTDIR, "packing_blender_full.png")
    bpy.ops.render.render(write_still=True)
    print("BEAUTY RENDERED ->", scene.render.filepath)

# ----------------------------------------------------------------------------- animation frames
if ANIM:
    scene.render.image_settings.file_format = "JPEG"
    scene.render.image_settings.quality = 92
    scene.render.filepath = os.path.join(OUTDIR, "anim", "f_")
    bpy.ops.render.render(animation=True)
    print("ANIM RENDERED ->", os.path.join(OUTDIR, "anim"))

try:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(os.path.join(OUTDIR, "container_loaded.blend")))
    print("BLEND SAVED")
except Exception as e:
    print("blend save failed:", e)
print("DONE")
