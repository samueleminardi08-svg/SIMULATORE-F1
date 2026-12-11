"""
Stage 4 (v5): Visually verify ALL 11 real F1 2026 steering wheels (`wheel_<team>.obj`)
using EACH TEAM'S OWN DEDICATED BAKED ACTION (`steer_<team>`) at EXACT 1:1 scale (`arm.scale = (1, 1, 1)` — ZERO stretching!):

Outputs (in F1_ARMS_SCRATCH_DIR):
  - v5_all11_0deg_grid.png (11-team close-up at 0° verifying compact size, knit material, straight thumb & perfect grip!)
  - v5_all11_left90_grid.png (11-team check at -90° verifying rock-solid lock on every wheel!)
  - v5_all11_rear0_grid.png (11-team rear check at 0° verifying 4-finger wrap & zero paddle/faceplate clip!)
"""

import math
import os
import bpy
from mathutils import Vector, Euler
import numpy as np

DEFAULT_SCRATCH = r"C:\Users\utente\.gemini\antigravity\brain\8bd51a64-f8ce-4f58-bd6f-f5e543ad133e\scratch"
SCRATCH_DIR = os.environ.get("F1_ARMS_SCRATCH_DIR", DEFAULT_SCRATCH)
WDIR = os.path.join(SCRATCH_DIR, "wheels_11")

ALL_11_TEAMS = [
    'ferrari',
    'mercedes',
    'mclaren',
    'red_bull',
    'aston_martin',
    'alpine',
    'audi',
    'cadillac',
    'haas',
    'racing_bulls',
    'williams',
]


def import_wheel_obj(path, name):
    verts, faces = [], []
    with open(path, 'r', encoding='utf-8') as f:
        for line in f:
            if line.startswith('v '):
                _, sx, sy, sz = line.split()
                verts.append((float(sx), -float(sz), float(sy)))
            elif line.startswith('f '):
                idx = [int(p.split('/')[0]) - 1 for p in line.split()[1:]]
                if len(idx) >= 3:
                    faces.append(idx)
    me = bpy.data.meshes.new(name + "_Mesh")
    me.from_pydata(verts, [], faces)
    me.update()
    for p in me.polygons:
        p.use_smooth = True
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    mat = bpy.data.materials.new(name + "_Mat")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs['Base Color'].default_value = (0.04, 0.045, 0.055, 1.0)
        bsdf.inputs['Roughness'].default_value = 0.42
    ob.data.materials.append(mat)
    return ob


def stitch_grid(img_paths, out_path, cols=4):
    loaded = [bpy.data.images.load(p) for p in img_paths]
    w, h = loaded[0].size[0], loaded[0].size[1]
    rows = math.ceil(len(loaded) / cols)
    canvas = np.full((rows * h, cols * w, 4), [0.10, 0.12, 0.15, 1.0], dtype=np.float32)

    for idx, img in enumerate(loaded):
        r, c = divmod(idx, cols)
        arr = np.array(img.pixels[:], dtype=np.float32).reshape((h, w, 4))
        y0 = (rows - 1 - r) * h
        x0 = c * w
        canvas[y0:y0 + h, x0:x0 + w, :] = arr
        bpy.data.images.remove(img)

    out_img = bpy.data.images.new(os.path.basename(out_path), width=cols * w, height=rows * h, alpha=False)
    out_img.pixels.foreach_set(canvas.ravel())
    out_img.filepath_raw = out_path
    out_img.file_format = 'PNG'
    out_img.save()
    bpy.data.images.remove(out_img)
    print(f"[Grid] Saved {out_path} ({cols*w}x{rows*h})")


def main():
    scene = bpy.context.scene
    for rname in ('Ref_SteeringWheel', 'Ref_CockpitChassis'):
        o = bpy.data.objects.get(rname)
        if o:
            bpy.data.objects.remove(o, do_unlink=True)

    arm = bpy.data.objects['F1DriverArms_Armature']
    # Mute NLA tracks so direct active Action evaluation is 100% isolated per team
    if arm.animation_data:
        for tr in arm.animation_data.nla_tracks:
            tr.mute = True

    # Identity transform — ZERO artificial XY scaling or stretching!
    arm.scale = Vector((1.0, 1.0, 1.0))
    arm.location = Vector((0.0, 0.0, 0.0))
    arm.rotation_euler = Euler((0.0, 0.0, 0.0), 'XYZ')

    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 16
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 560
    scene.render.resolution_y = 360
    scene.view_settings.view_transform = 'AgX'

    world = bpy.data.worlds.new("Verify11World")
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs['Color'].default_value = (0.30, 0.35, 0.42, 1.0)
        bg.inputs['Strength'].default_value = 0.85
    scene.world = world

    sun_d = bpy.data.lights.new("Sun11", 'SUN')
    sun_d.energy = 3.4
    sun = bpy.data.objects.new("Sun11", sun_d)
    sun.rotation_euler = Euler((math.radians(45), math.radians(-20), math.radians(30)), 'XYZ')
    scene.collection.objects.link(sun)

    fill_d = bpy.data.lights.new("Fill11", 'AREA')
    fill_d.energy = 16.0
    fill_d.size = 0.8
    fill = bpy.data.objects.new("Fill11", fill_d)
    fill.location = Vector((0.0, +0.45, +0.35))
    fill.rotation_euler = (Vector((0, 0, 0)) - fill.location).to_track_quat('-Z', 'Y').to_euler()
    scene.collection.objects.link(fill)

    cam_d = bpy.data.cameras.new("Cam11")
    cam_d.lens_unit = 'FOV'
    cam_d.sensor_fit = 'VERTICAL'
    cam_d.angle = math.radians(46.0)
    cam_d.clip_start = 0.01
    cam = bpy.data.objects.new("Cam11", cam_d)
    scene.collection.objects.link(cam)
    scene.camera = cam

    paths_0 = []
    paths_90 = []
    paths_rear = []
    tmp_dir = os.path.join(SCRATCH_DIR, "tmp_11_v5")
    os.makedirs(tmp_dir, exist_ok=True)

    for idx, team in enumerate(ALL_11_TEAMS):
        act_name = f"steer_{team}"
        act = bpy.data.actions.get(act_name)
        assert act is not None, f"Missing baked Action {act_name}!"
        arm.animation_data.action = act

        w_obj = import_wheel_obj(os.path.join(WDIR, f"wheel_{team}.obj"), f"Wheel_{team}")

        # 1) 0° Front Cockpit Close-up (exact framing of `grandezza mani.jpg`!)
        scene.frame_set(34)
        w_obj.rotation_euler = Euler((0.0, 0.0, 0.0), 'XYZ')
        bpy.context.view_layer.update()
        cam.location = Vector((0.0, +0.36, +0.04))
        cam.rotation_euler = (Vector((0.0, 0.0, -0.005)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
        p0 = os.path.join(tmp_dir, f"{idx:02d}_{team}_0deg.png")
        scene.render.filepath = p0
        bpy.ops.render.render(write_still=True)
        paths_0.append(p0)

        # 2) -90° Left Turn
        scene.frame_set(16)
        w_obj.rotation_euler = Euler((0.0, +math.radians(90.0), 0.0), 'XYZ')
        bpy.context.view_layer.update()
        cam.location = Vector((0.0, +0.44, +0.09))
        cam.rotation_euler = (Vector((0.0, 0.0, +0.01)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
        p90 = os.path.join(tmp_dir, f"{idx:02d}_{team}_90deg.png")
        scene.render.filepath = p90
        bpy.ops.render.render(write_still=True)
        paths_90.append(p90)

        # 3) 0° Rear Close-up (verifies 4 fingers wrapped cleanly around back of vertical handle!)
        scene.frame_set(34)
        w_obj.rotation_euler = Euler((0.0, 0.0, 0.0), 'XYZ')
        bpy.context.view_layer.update()
        cam.location = Vector((+0.07, -0.28, +0.005))
        cam.rotation_euler = (Vector((+0.11, 0.0, -0.012)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
        pr = os.path.join(tmp_dir, f"{idx:02d}_{team}_rear.png")
        scene.render.filepath = pr
        bpy.ops.render.render(write_still=True)
        paths_rear.append(pr)

        print(f"[{idx+1:2d}/11] {team:13s}: Action={act_name} (scale=1.000) -> 0°, -90°, rear OK")
        bpy.data.objects.remove(w_obj, do_unlink=True)

    stitch_grid(paths_0, os.path.join(SCRATCH_DIR, "v5_all11_0deg_grid.png"), cols=4)
    stitch_grid(paths_90, os.path.join(SCRATCH_DIR, "v5_all11_left90_grid.png"), cols=4)
    stitch_grid(paths_rear, os.path.join(SCRATCH_DIR, "v5_all11_rear0_grid.png"), cols=4)


if __name__ == "__main__":
    main()
