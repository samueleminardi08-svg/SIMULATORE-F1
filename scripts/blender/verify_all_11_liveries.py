"""
Renders all 11 F1 2026 teams' bespoke knitted glove (L + R un-mirrored!) & sleeve liveries
gripping each team's real steering wheel (`wheel_<team>.obj` + `steer_<team>` Action) in Blender Cycles!

Outputs (in F1_ARMS_SCRATCH_DIR):
  - v6_all11_liveries_grid.png (4x3 high-res contact sheet of ALL 11 teams at 0°)
  - v6_ferrari_livery_closeup.png (hero close-up checking logo uprightness & knitted sublimation)
  - v6_mercedes_livery_closeup.png
"""

import math
import os
import bpy
from mathutils import Vector, Euler
import numpy as np

DEFAULT_SCRATCH = r"C:\Users\utente\.gemini\antigravity\brain\8bd51a64-f8ce-4f58-bd6f-f5e543ad133e\scratch"
SCRATCH_DIR = os.environ.get("F1_ARMS_SCRATCH_DIR", DEFAULT_SCRATCH)
WDIR = os.path.join(SCRATCH_DIR, "wheels_11")
LIV_DIR = os.path.abspath(r"public\assets\3d\drivers\liveries")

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
        bsdf.inputs['Base Color'].default_value = (0.032, 0.035, 0.042, 1.0)
        bsdf.inputs['Roughness'].default_value = 0.42
    ob.data.materials.append(mat)
    return ob


def clone_material_on_obj(obj, new_name):
    src = obj.data.materials[0]
    m = src.copy()
    m.name = new_name
    obj.data.materials[0] = m
    return m


def set_base_color_image(mat, img_path):
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if not bsdf:
        return
    link = bsdf.inputs['Base Color'].links[0] if bsdf.inputs['Base Color'].links else None
    if link and link.from_node.type == 'TEX_IMAGE':
        img = bpy.data.images.load(img_path, check_existing=False)
        img.colorspace_settings.name = 'sRGB'
        link.from_node.image = img


def stitch_grid(img_paths, out_path, cols=4):
    loaded = [bpy.data.images.load(p) for p in img_paths]
    w, h = loaded[0].size[0], loaded[0].size[1]
    rows = math.ceil(len(loaded) / cols)
    canvas = np.full((rows * h, cols * w, 4), [0.08, 0.10, 0.13, 1.0], dtype=np.float32)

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
    if arm.animation_data:
        for tr in arm.animation_data.nla_tracks:
            tr.mute = True
    arm.scale = Vector((1.0, 1.0, 1.0))
    arm.location = Vector((0.0, 0.0, 0.0))
    arm.rotation_euler = Euler((0.0, 0.0, 0.0), 'XYZ')

    # Ensure independent materials for L and R gloves so we can verify L/R un-mirrored logos!
    glove_l = bpy.data.objects['F1Glove_L']
    glove_r = bpy.data.objects['F1Glove_R']
    sleeve_l = bpy.data.objects['F1Sleeve_L']
    sleeve_r = bpy.data.objects['F1Sleeve_R']

    mat_gl = clone_material_on_obj(glove_l, "VerifyGlove_L")
    mat_gr = clone_material_on_obj(glove_r, "VerifyGlove_R")
    mat_sl = clone_material_on_obj(sleeve_l, "VerifySleeve")
    sleeve_r.data.materials[0] = mat_sl

    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 18
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 640
    scene.render.resolution_y = 400
    scene.view_settings.view_transform = 'AgX'

    world = bpy.data.worlds.new("VerifyLivWorld")
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs['Color'].default_value = (0.26, 0.30, 0.36, 1.0)
        bg.inputs['Strength'].default_value = 0.85
    scene.world = world

    sun_d = bpy.data.lights.new("SunLiv", 'SUN')
    sun_d.energy = 3.5
    sun = bpy.data.objects.new("SunLiv", sun_d)
    sun.rotation_euler = Euler((math.radians(42), math.radians(-18), math.radians(28)), 'XYZ')
    scene.collection.objects.link(sun)

    fill_d = bpy.data.lights.new("FillLiv", 'AREA')
    fill_d.energy = 18.0
    fill_d.size = 0.8
    fill = bpy.data.objects.new("FillLiv", fill_d)
    fill.location = Vector((0.0, +0.46, +0.34))
    fill.rotation_euler = (Vector((0, 0, 0)) - fill.location).to_track_quat('-Z', 'Y').to_euler()
    scene.collection.objects.link(fill)

    cam_d = bpy.data.cameras.new("CamLiv")
    cam_d.lens_unit = 'FOV'
    cam_d.sensor_fit = 'VERTICAL'
    cam_d.angle = math.radians(46.0)
    cam_d.clip_start = 0.01
    cam = bpy.data.objects.new("CamLiv", cam_d)
    scene.collection.objects.link(cam)
    scene.camera = cam

    tmp_dir = os.path.join(SCRATCH_DIR, "tmp_11_liveries")
    os.makedirs(tmp_dir, exist_ok=True)
    paths = []

    for idx, team in enumerate(ALL_11_TEAMS):
        arm.animation_data.action = bpy.data.actions[f"steer_{team}"]
        set_base_color_image(mat_gl, os.path.join(LIV_DIR, f"{team}_glove_l.webp"))
        set_base_color_image(mat_gr, os.path.join(LIV_DIR, f"{team}_glove_r.webp"))
        set_base_color_image(mat_sl, os.path.join(LIV_DIR, f"{team}_sleeve.webp"))

        w_obj = import_wheel_obj(os.path.join(WDIR, f"wheel_{team}.obj"), f"Wheel_{team}")
        scene.frame_set(34)
        w_obj.rotation_euler = Euler((0.0, 0.0, 0.0), 'XYZ')
        bpy.context.view_layer.update()

        cam.location = Vector((0.0, +0.35, +0.085))
        cam.rotation_euler = (Vector((0.0, 0.0, -0.012)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
        p0 = os.path.join(tmp_dir, f"{idx:02d}_{team}.png")
        scene.render.filepath = p0
        bpy.ops.render.render(write_still=True)
        paths.append(p0)

        # Render high-res closeups of Ferrari & Mercedes to verify logo orientation & knit detail!
        if team in ('ferrari', 'mercedes', 'mclaren', 'red_bull'):
            scene.render.resolution_x = 1080
            scene.render.resolution_y = 640
            cam.location = Vector((0.0, +0.32, +0.095))
            cam.rotation_euler = (Vector((0.0, 0.0, -0.014)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
            scene.render.filepath = os.path.join(SCRATCH_DIR, f"v6_{team}_livery_closeup.png")
            bpy.ops.render.render(write_still=True)
            scene.render.resolution_x = 640
            scene.render.resolution_y = 400

        print(f"[{idx+1:2d}/11] {team:13s}: livery rendered OK")
        bpy.data.objects.remove(w_obj, do_unlink=True)

    stitch_grid(paths, os.path.join(SCRATCH_DIR, "v6_all11_liveries_grid.png"), cols=4)


if __name__ == "__main__":
    main()
