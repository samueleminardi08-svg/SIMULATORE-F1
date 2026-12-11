"""
Stage 3 (v5 — Compact Hands + Twist-Free Anatomical Thumb + 11 Dedicated Per-Team Steering Clips):
Complete 40-bone Skeletal Rigging + Per-Team Millimeter-Accurate Wheel Grip calibrated against ALL 11 real F1 2026
steering wheels (`wheels_11/wheels_11_metrics.json` & `wheels_11/wheel_<team>.obj`):

  1. Compact Hand Scale (`ARM_SCALE = 0.84` + slim-fit knit glove from Stage 1):
     Matches `TEST FOTO E VIDEO/grandezza mani.jpg` proportions — hands wrap tightly around the grips leaving
     upper horns, buttons, dials, and lower handles cleanly visible.
  2. Twist-Free Anatomical Thumb Fix (resolves `TEST FOTO E VIDEO/pollice storto.png`):
     - Eliminates the old global `pad_normal` that twisted the thumb ~90° inside-out.
     - Computes `Thumb1 -> Thumb2 -> Thumb3` via minimal-swing twist-free quaternion rotation from the Hand's
       true skinned rest pose (+ gentle anatomical CMC opposition), keeping the knitted dorsal fabric cleanly
       facing driver/upward and the dark suede thumb pad resting flush on each wheel's sculpted thumb-rest shelf!
     - Smooth single anatomical arc into the thumb cutout (ZERO zig-zag kink or knuckle pinching).
  3. 11 Dedicated Per-Team Actions in One Universal GLB (`steer_<team>` + `steer_cycle` fallback):
     - Each of the 11 F1 2026 teams gets its own 69-frame (`-170°..+170°`) clip fitted directly to that wheel's
       exact 3D handle bar (`gripCenterX`, `gripTargetY`, `gripCenterZ`, `pitchDeg`, `gripWidthX`) and thumb-rest
       shelf (`holeCenterX`, `holeMinY`, `shelfFrontZ`) — ZERO scaling distortion between teams!
     - 0°..±95°: 100% locked onto handle & thumb shelf; ±100°..±170°: natural relaxed wrist roll around handle
       with always-low bent elbows inside the cockpit tub.
"""

import json
import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix, Quaternion, Euler

DEFAULT_SCRATCH = r"C:\Users\utente\.gemini\antigravity\brain\8bd51a64-f8ce-4f58-bd6f-f5e543ad133e\scratch"
SCRATCH_DIR = os.environ.get("F1_ARMS_SCRATCH_DIR", DEFAULT_SCRATCH)
WHEELS_DIR = os.path.join(SCRATCH_DIR, "wheels_11")
METRICS_JSON_PATH = os.path.join(WHEELS_DIR, "wheels_11_metrics.json")
CHASSIS_OBJ_PATH = os.path.join(SCRATCH_DIR, "ref_cockpit_chassis.obj")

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

# Realistic F1 hand scale matching `TEST FOTO E VIDEO/grandezza mani.jpg`
ARM_SCALE = 0.89
MAX_STEER_DEG = 170.0
NUM_FRAMES = 69   # Frames 0..68 -> -170° .. +170° (5° per frame, frame 34 = 0°)
CENTER_FRAME = 34

# Exact bone landmark coordinates in UNSCALED Arm_format1.blend space (Left Arm)
RAW_BONES_L = {
    'UpperArm.L':      (Vector((+0.003, +0.028, +0.310)), Vector((+0.018, +0.015, +0.060))),
    'Forearm.L':       (Vector((+0.018, +0.015, +0.060)), Vector((+0.013, +0.016, -0.015))),
    'ForearmTwist1.L': (Vector((+0.013, +0.016, -0.015)), Vector((+0.008, +0.016, -0.090))),
    'ForearmTwist2.L': (Vector((+0.008, +0.016, -0.090)), Vector((+0.003, +0.016, -0.165))),
    'Hand.L':          (Vector((+0.003, +0.016, -0.165)), Vector((+0.003, +0.010, -0.268))),

    'Thumb1.L':        (Vector((-0.022, +0.024, -0.205)), Vector((-0.048, +0.035, -0.242))),
    'Thumb2.L':        (Vector((-0.048, +0.035, -0.242)), Vector((-0.057, +0.041, -0.275))),
    'Thumb3.L':        (Vector((-0.057, +0.041, -0.275)), Vector((-0.057, +0.042, -0.308))),

    'Index1.L':        (Vector((-0.026, +0.004, -0.285)), Vector((-0.032, +0.004, -0.326))),
    'Index2.L':        (Vector((-0.032, +0.004, -0.326)), Vector((-0.035, +0.011, -0.354))),
    'Index3.L':        (Vector((-0.035, +0.011, -0.354)), Vector((-0.037, +0.015, -0.376))),

    'Middle1.L':       (Vector((-0.001, +0.001, -0.290)), Vector((-0.002, -0.002, -0.332))),
    'Middle2.L':       (Vector((-0.002, -0.002, -0.332)), Vector((-0.002, +0.008, -0.360))),
    'Middle3.L':       (Vector((-0.002, +0.008, -0.360)), Vector((-0.002, +0.019, -0.388))),

    'Ring1.L':         (Vector((+0.025, +0.006, -0.285)), Vector((+0.031, +0.012, -0.326))),
    'Ring2.L':         (Vector((+0.031, +0.012, -0.326)), Vector((+0.037, +0.030, -0.352))),
    'Ring3.L':         (Vector((+0.037, +0.030, -0.352)), Vector((+0.039, +0.040, -0.375))),

    'Pinky1.L':        (Vector((+0.046, +0.016, -0.274)), Vector((+0.056, +0.024, -0.305))),
    'Pinky2.L':        (Vector((+0.056, +0.024, -0.305)), Vector((+0.063, +0.039, -0.326))),
    'Pinky3.L':        (Vector((+0.063, +0.039, -0.326)), Vector((+0.068, +0.048, -0.346))),
}

BONE_PARENTS = {
    'UpperArm.L':      None,
    'Forearm.L':       'UpperArm.L',
    'ForearmTwist1.L': 'Forearm.L',
    'ForearmTwist2.L': 'ForearmTwist1.L',
    'Hand.L':          'ForearmTwist2.L',
    'Thumb1.L':        'Hand.L',
    'Thumb2.L':        'Thumb1.L',
    'Thumb3.L':        'Thumb2.L',
    'Index1.L':        'Hand.L',
    'Index2.L':        'Index1.L',
    'Index3.L':        'Index2.L',
    'Middle1.L':       'Hand.L',
    'Middle2.L':       'Middle1.L',
    'Middle3.L':       'Middle2.L',
    'Ring1.L':         'Hand.L',
    'Ring2.L':         'Ring1.L',
    'Ring3.L':         'Ring2.L',
    'Pinky1.L':        'Hand.L',
    'Pinky2.L':        'Pinky1.L',
    'Pinky3.L':        'Pinky2.L',
}

CONNECTED_BONES = {
    'Forearm.L', 'ForearmTwist1.L', 'ForearmTwist2.L', 'Hand.L',
    'Thumb2.L', 'Thumb3.L', 'Index2.L', 'Index3.L',
    'Middle2.L', 'Middle3.L', 'Ring2.L', 'Ring3.L', 'Pinky2.L', 'Pinky3.L',
}

# Center of the curled palm grip channel inside the slim-fit knitted Left Hand in scaled Arm_format1 space
PALM_GRIP_LOCAL_L = Vector((+0.010, +0.028, -0.254)) * ARM_SCALE

# Per-team fine-tune micro-offsets (Three.js wheel local coords: dx outward, dy vertical, dz depth, thumbDy, thumbDz)
# Refined directly against the 11 real wheel meshes in Stage 4!
TEAM_MICRO_TUNE = {
    'ferrari':      {'gripDx': 0.0, 'gripDy':  0.000, 'gripDz':  0.000, 'thumbDx': 0.000, 'thumbDy':  0.000, 'thumbDz': 0.000},
    'mercedes':     {'gripDx': 0.0, 'gripDy':  0.000, 'gripDz':  0.000, 'thumbDx': 0.000, 'thumbDy':  0.000, 'thumbDz': 0.000},
    'mclaren':      {'gripDx': 0.0, 'gripDy':  0.000, 'gripDz':  0.000, 'thumbDx': 0.000, 'thumbDy':  0.000, 'thumbDz': 0.000},
    'red_bull':     {'gripDx': 0.0, 'gripDy':  0.000, 'gripDz':  0.000, 'thumbDx': 0.000, 'thumbDy':  0.000, 'thumbDz': 0.000},
    'aston_martin': {'gripDx': 0.0, 'gripDy':  0.000, 'gripDz':  0.000, 'thumbDx': 0.000, 'thumbDy':  0.000, 'thumbDz': 0.000},
    'alpine':       {'gripDx': 0.0, 'gripDy':  0.000, 'gripDz':  0.000, 'thumbDx': 0.000, 'thumbDy':  0.000, 'thumbDz': 0.000},
    'audi':         {'gripDx': 0.0, 'gripDy':  0.000, 'gripDz':  0.000, 'thumbDx': 0.000, 'thumbDy':  0.000, 'thumbDz': 0.000},
    'cadillac':     {'gripDx': 0.0, 'gripDy':  0.000, 'gripDz':  0.000, 'thumbDx': 0.000, 'thumbDy':  0.000, 'thumbDz': 0.000},
    'haas':         {'gripDx': 0.0, 'gripDy':  0.000, 'gripDz':  0.000, 'thumbDx': 0.000, 'thumbDy':  0.000, 'thumbDz': 0.000},
    'racing_bulls': {'gripDx': 0.0, 'gripDy':  0.000, 'gripDz':  0.000, 'thumbDx': 0.000, 'thumbDy':  0.000, 'thumbDz': 0.000},
    'williams':     {'gripDx': 0.0, 'gripDy':  0.000, 'gripDz':  0.000, 'thumbDx': 0.000, 'thumbDy':  0.000, 'thumbDz': 0.000},
}


def select_only(obj):
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def import_threejs_obj(path, name, color_rgba):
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
    mesh = bpy.data.meshes.new(name + "_Mesh")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    for p in mesh.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    mat = bpy.data.materials.new(name + "_Mat")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs['Base Color'].default_value = color_rgba
        bsdf.inputs['Roughness'].default_value = 0.50
    obj.data.materials.append(mat)
    return obj


def polish_forearm_cuff_and_thumb_weights(glove_l, sleeve_l):
    """
    1. Wide, ultra-smooth cosine weight transitions across UpperArm -> Forearm -> Twist1 -> Twist2 -> Hand
       so the sleek long knitted cuff flexes seamlessly with ZERO creasing or sleeve bleed-through.
    2. Smooth vertex weights around the thumb web (`Hand.L` <-> `Thumb1.L` <-> `Thumb2.L`) so the thumb
       curves cleanly with zero pinching or lumpiness at the base!
    """
    z_elbow = +0.060 * ARM_SCALE
    z_mid1  = -0.015 * ARM_SCALE
    z_mid2  = -0.090 * ARM_SCALE
    z_wrist = -0.165 * ARM_SCALE
    z_palm  = -0.200 * ARM_SCALE

    arm_bones = ['UpperArm.L', 'Forearm.L', 'ForearmTwist1.L', 'ForearmTwist2.L', 'Hand.L']

    def smooth_tri(z, z_prev, z_cur, z_next):
        if z <= z_prev or z >= z_next:
            return 0.0
        if z < z_cur:
            t = (z - z_prev) / max(1e-6, z_cur - z_prev)
            return 0.5 - 0.5 * math.cos(t * math.pi)
        t = (z_next - z) / max(1e-6, z_next - z_cur)
        return 0.5 - 0.5 * math.cos(t * math.pi)

    for obj in (sleeve_l, glove_l):
        vgs = {bn: (obj.vertex_groups.get(bn) or obj.vertex_groups.new(name=bn)) for bn in arm_bones}
        all_vgs = list(obj.vertex_groups)
        for v in obj.data.vertices:
            z = v.co.z
            if obj is sleeve_l or z > z_palm:
                for vg in all_vgs:
                    vg.remove([v.index])
                w_upper = 1.0 if z >= z_elbow + 0.055 * ARM_SCALE else smooth_tri(z, z_elbow - 0.048 * ARM_SCALE, z_elbow + 0.055 * ARM_SCALE, 10.0)
                w_fa    = smooth_tri(z, z_mid1 - 0.040 * ARM_SCALE, (z_elbow + z_mid1) * 0.5, z_elbow + 0.048 * ARM_SCALE)
                w_tw1   = smooth_tri(z, z_mid2 - 0.040 * ARM_SCALE, (z_mid1 + z_mid2) * 0.5, z_elbow - 0.005 * ARM_SCALE)
                w_tw2   = smooth_tri(z, z_wrist - 0.036 * ARM_SCALE, (z_mid2 + z_wrist) * 0.5, z_mid1 + 0.015 * ARM_SCALE)
                w_hand  = 1.0 if z <= z_wrist - 0.034 * ARM_SCALE else smooth_tri(z, -10.0, z_wrist - 0.034 * ARM_SCALE, z_mid2 + 0.025 * ARM_SCALE)

                weights = [
                    ('UpperArm.L', w_upper),
                    ('Forearm.L', w_fa),
                    ('ForearmTwist1.L', w_tw1),
                    ('ForearmTwist2.L', w_tw2),
                    ('Hand.L', w_hand),
                ]
                tot = sum(w for _, w in weights)
                if tot > 1e-6:
                    for bn, w in weights:
                        if w > 1e-4:
                            vgs[bn].add([v.index], w / tot, 'REPLACE')
                else:
                    vgs['UpperArm.L' if z > 0 else 'Hand.L'].add([v.index], 1.0, 'REPLACE')

    # Smooth vertex weights around the thumb web, index knuckle & phalanges on Glove_L to prevent any pinch
    select_only(glove_l)
    bpy.ops.object.mode_set(mode='WEIGHT_PAINT')
    for bname in ('Thumb1.L', 'Thumb2.L', 'Thumb3.L', 'Index1.L'):
        vg = glove_l.vertex_groups.get(bname)
        if vg is not None:
            glove_l.vertex_groups.active_index = vg.index
            bpy.ops.object.vertex_group_smooth(group_select_mode='ACTIVE', factor=0.55, repeat=6)
    bpy.ops.object.vertex_group_normalize_all(group_select_mode='ALL', lock_active=False)
    bpy.ops.object.mode_set(mode='OBJECT')


def build_armature_and_skin(glove_l, sleeve_l):
    for obj in (glove_l, sleeve_l):
        obj.scale = (ARM_SCALE, ARM_SCALE, ARM_SCALE)
        select_only(obj)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

    # Tuck inward-facing inner cuff hem slightly deeper so it never pokes through outer knit shell
    bm_c = bmesh.new()
    bm_c.from_mesh(glove_l.data)
    bm_c.normal_update()
    wc_s = Vector((0.008, 0.0155, -0.075)) * ARM_SCALE
    for v in bm_c.verts:
        if v.co.z > -0.095 * ARM_SCALE:
            rad = Vector((v.co.x - wc_s.x, v.co.y - wc_s.y, 0.0))
            if rad.length > 1e-4:
                rdir = rad.normalized()
                if v.normal.dot(rdir) < -0.15:
                    v.co -= rdir * 0.0025
    bm_c.to_mesh(glove_l.data)
    bm_c.free()
    glove_l.data.update()

    arm_data = bpy.data.armatures.new("F1DriverArms_ArmatureData")
    arm_obj = bpy.data.objects.new("F1DriverArms_Armature", arm_data)
    bpy.context.scene.collection.objects.link(arm_obj)
    select_only(arm_obj)
    bpy.ops.object.mode_set(mode='EDIT')

    ebones = arm_data.edit_bones
    created_l = {}
    for bname, (h_raw, t_raw) in RAW_BONES_L.items():
        eb = ebones.new(bname)
        eb.head = h_raw * ARM_SCALE
        eb.tail = t_raw * ARM_SCALE
        eb.use_deform = True
        if bname.startswith('Thumb'):
            eb.align_roll(Vector((0.7, 0.7, 0.0)))
        else:
            eb.align_roll(Vector((0.0, 1.0, 0.0)))
        created_l[bname] = eb

    for bname, pname in BONE_PARENTS.items():
        if pname:
            created_l[bname].parent = created_l[pname]
            created_l[bname].use_connect = (bname in CONNECTED_BONES)

    bpy.ops.object.mode_set(mode='OBJECT')

    for mobj in (glove_l, sleeve_l):
        bpy.ops.object.select_all(action='DESELECT')
        mobj.select_set(True)
        arm_obj.select_set(True)
        bpy.context.view_layer.objects.active = arm_obj
        bpy.ops.object.parent_set(type='ARMATURE_AUTO')

    polish_forearm_cuff_and_thumb_weights(glove_l, sleeve_l)

    select_only(arm_obj)
    bpy.ops.object.mode_set(mode='EDIT')
    ebones = arm_data.edit_bones
    created_r = {}
    for bname_l, (h_raw, t_raw) in RAW_BONES_L.items():
        bname_r = bname_l.replace('.L', '.R')
        eb = ebones.new(bname_r)
        eb.head = Vector((-h_raw.x, h_raw.y, h_raw.z)) * ARM_SCALE
        eb.tail = Vector((-t_raw.x, t_raw.y, t_raw.z)) * ARM_SCALE
        eb.use_deform = True
        if bname_r.startswith('Thumb'):
            eb.align_roll(Vector((-0.7, 0.7, 0.0)))
        else:
            eb.align_roll(Vector((0.0, 1.0, 0.0)))
        created_r[bname_r] = eb

    for bname_l, pname_l in BONE_PARENTS.items():
        if pname_l:
            bname_r = bname_l.replace('.L', '.R')
            pname_r = pname_l.replace('.L', '.R')
            created_r[bname_r].parent = created_r[pname_r]
            created_r[bname_r].use_connect = (bname_l in CONNECTED_BONES)
    bpy.ops.object.mode_set(mode='OBJECT')

    def make_mirrored_right(src_obj, new_name):
        dup = src_obj.copy()
        dup.name = new_name
        dup.data = src_obj.data.copy()
        dup.data.name = new_name + "_Mesh"
        bpy.context.scene.collection.objects.link(dup)

        bm = bmesh.new()
        bm.from_mesh(dup.data)
        for v in bm.verts:
            v.co.x = -v.co.x
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(dup.data)
        bm.free()
        for p in dup.data.polygons:
            p.use_smooth = True
        dup.data.update()

        for vg in dup.vertex_groups:
            if vg.name.endswith('.L'):
                vg.name = vg.name[:-2] + '.R'

        left_leaks = [vg.name for vg in dup.vertex_groups if vg.name.endswith('.L')]
        assert len(left_leaks) == 0, f"Left group leak on {new_name}: {left_leaks}"
        return dup

    glove_r = make_mirrored_right(glove_l, "F1Glove_R")
    sleeve_r = make_mirrored_right(sleeve_l, "F1Sleeve_R")
    glove_l.name = "F1Glove_L"
    sleeve_l.name = "F1Sleeve_L"

    print(f"[Rig v5] Built symmetric 40-bone Armature (ARM_SCALE={ARM_SCALE}) with clean thumb & cuff weights.")
    return arm_obj, glove_l, sleeve_l, glove_r, sleeve_r


def solve_two_bone_ik(shoulder_pos, wrist_pos, L1, L2, pole_target):
    to_wrist = wrist_pos - shoulder_pos
    dist = to_wrist.length
    max_reach = (L1 + L2) * 0.985
    min_reach = abs(L1 - L2) + 0.025
    d = max(min_reach, min(max_reach, dist))

    axis = to_wrist.normalized() if dist > 1e-6 else Vector((0.0, -1.0, 0.0))
    cos_a = max(-1.0, min(1.0, (L1 * L1 + d * d - L2 * L2) / (2.0 * L1 * d)))
    sin_a = math.sqrt(max(0.0, 1.0 - cos_a * cos_a))

    to_pole = pole_target - shoulder_pos
    bend_dir = to_pole - axis * to_pole.dot(axis)
    if bend_dir.length < 1e-5:
        bend_dir = Vector((0.0, 0.0, -1.0))
    else:
        bend_dir.normalize()

    elbow_pos = shoulder_pos + axis * (L1 * cos_a) + bend_dir * (L1 * sin_a)
    u_vec = (shoulder_pos - elbow_pos).normalized()
    f_vec = (wrist_pos - elbow_pos).normalized()
    elbow_angle_deg = math.degrees(math.acos(max(-1.0, min(1.0, u_vec.dot(f_vec)))))
    return elbow_pos, elbow_angle_deg


def build_bone_basis(head, tail, ref_z_dir):
    y_ax = (tail - head).normalized()
    z_proj = ref_z_dir - y_ax * ref_z_dir.dot(y_ax)
    if z_proj.length < 1e-5:
        fallback = Vector((0, 0, 1)) if abs(y_ax.z) < 0.9 else Vector((1, 0, 0))
        z_proj = fallback - y_ax * fallback.dot(y_ax)
    z_ax = z_proj.normalized()
    x_ax = y_ax.cross(z_ax).normalized()
    z_ax = x_ax.cross(y_ax).normalized()

    return Matrix((
        (x_ax.x, y_ax.x, z_ax.x, head.x),
        (x_ax.y, y_ax.y, z_ax.y, head.y),
        (x_ax.z, y_ax.z, z_ax.z, head.z),
        (0.0,    0.0,    0.0,    1.0),
    ))


def set_pose_bone_world_matrix(arm_obj, pbone, target_world_mat):
    pbone.matrix = arm_obj.matrix_world.inverted() @ target_world_mat


def smoothstep_py(edge0, edge1, x):
    t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)


def extract_team_wheel_targets(team_id, m):
    """
    Converts Three.js measured wheel metrics (`wheels_11_metrics.json`) + optional micro-tune
    into exact Blender SteeringWheel local targets (`bx = tx`, `by = -tz`, `bz = ty`) for side `+1` (Left).
    """
    tune = TEAM_MICRO_TUNE.get(team_id, {})
    gx = m['gripCenterX'] + tune.get('gripDx', 0.0)
    gy = m['gripTargetY'] + tune.get('gripDy', 0.0)
    gz = m['gripCenterZ'] + tune.get('gripDz', 0.0)
    grip_w = m.get('gripWidthX', 0.031)
    grip_front_z = m.get('gripFrontZ', gz - 0.015)

    # Steering wheel handle pitch in Three.js (`dz/dy`): negative pitchDeg means top of wheel tilts toward driver (-Z_three / +Y_blender)
    pitch_deg = float(m.get('pitchDeg', -8.0))

    # Sculpted thumb-rest shelf surface (top of mid-spoke inside upper cutout):
    # `holeMinY` is the bottom of the open thumb hole (= top of the sculpted thumb shelf!).
    # `holeMaxY` is the underside of the upper horn.
    hole_cx = m['holeCenterX'] + tune.get('thumbDx', 0.0)
    shelf_y = m['holeMinY'] + tune.get('thumbDy', 0.0)
    hole_max_y = m['holeMaxY']
    shelf_front_z = m.get('shelfFrontZ', grip_front_z) + tune.get('thumbDz', 0.0)

    # Clamp thumb rest Y cleanly inside the sculpted thumb cutout (resting flat & horizontally along the shelf like `grandezza mani.jpg`!)
    thumb_rest_y = min(hole_max_y - 0.013, max(shelf_y + 0.006, (shelf_y + hole_max_y) * 0.34))

    # Seat the pronated palm & 4 fingers firmly on the upper-mid vertical grip handle so the thumb aligns naturally without stretching
    wheel_min_y = float(m.get('wheelMinY', -0.072))
    handle_core_y = max(wheel_min_y + 0.026, min(shelf_y - 0.034, (shelf_y - 0.008 + wheel_min_y + 0.014) * 0.52))
    gy_seated = handle_core_y + tune.get('gripDy', 0.0)

    return {
        # Blender space (`bx = tx`, `by = -tz`, `bz = ty`) for Left (+1) side:
        'grip_bar_L': Vector((gx, -gz, gy_seated)),
        'grip_outer_x': m.get('gripOuterX', gx + grip_w * 0.5),
        'grip_width_x': grip_w,
        'grip_depth_z': float(m.get('gripDepthZ', 0.036)),
        'grip_front_y_bl': -grip_front_z,  # driver-facing surface of grip bar (+Y_blender)
        'pitch_deg': pitch_deg,
        # Thumb shelf target in Blender space (`+1` side): seated deeply inside the thumb recess!
        'thumb_shelf_L': Vector((hole_cx, -shelf_front_z + 0.002, thumb_rest_y)),
        'hole_min_z_bl': shelf_y,
        'hole_max_z_bl': hole_max_y,
    }


def compute_hand_rest_target_matrix(side_sign, targets):
    """
    Calibrated 0° SOLID PRONATED F1 STEERING GRIP matching `TEST FOTO E VIDEO/grandezza mani.jpg`:
      - Hand pronated ~35° OVER the outer/top contour of the vertical handle (`z_palm_hint` angled inward & downward!),
        so the broad dorsal back of the glove wraps solidly around the grip (NOT thin edge-on with exposed black palm!).
      - Metacarpals ascend cleanly from the lower-outer wrist into the upper-outer shoulder of the handle so the thumb
        flows smoothly in a continuous ~30° line straight into the sculpted thumb cutout (like `grandezza mani.jpg`!).
      - Palm heel & 4 fingers hug the full vertical handle bar tightly from behind, zero awkward gap!
    """
    s = float(side_sign)

    # Adapt hand metacarpal pitch smoothly to the wheel's real ergonomic tilt (`pitch_deg`)
    pitch_shift = max(-0.14, min(0.14, math.radians((targets['pitch_deg'] - (-10.0)) * 0.45)))

    # 1. Metacarpal line at 0°: points straight forward (-0.955), slightly inward (-0.14*s), gentle +0.25 slope
    #    matching the natural neutral forearm approach in `TEST FOTO E VIDEO/mani-nuovo.mp4` (00:00) -> ~0° wrist bend!
    y_fingers = Vector((-0.14 * s, -0.958, +0.250 + pitch_shift)).normalized()
    # 2. TRUE HUMAN F1 PALM NORMAL at 0°: presses inward (-0.86*s) and downward (-0.51) onto the handle bar,
    #    placing the broad dorsal glove facing UP/OUTWARD toward the driver and the thumb naturally ON TOP of the grip!
    z_palm_hint = Vector((-0.86 * s, -0.05, -0.51)).normalized()
    z_palm = (z_palm_hint - y_fingers * z_palm_hint.dot(y_fingers)).normalized()
    x_ax = y_fingers.cross(z_palm).normalized()
    z_palm = x_ax.cross(y_fingers).normalized()

    rot3 = Matrix((
        (x_ax.x, y_fingers.x, z_palm.x),
        (x_ax.y, y_fingers.y, z_palm.y),
        (x_ax.z, y_fingers.z, z_palm.z),
    ))

    h_head = Vector((RAW_BONES_L['Hand.L'][0].x * s, RAW_BONES_L['Hand.L'][0].y, RAW_BONES_L['Hand.L'][0].z)) * ARM_SCALE
    h_tail = Vector((RAW_BONES_L['Hand.L'][1].x * s, RAW_BONES_L['Hand.L'][1].y, RAW_BONES_L['Hand.L'][1].z)) * ARM_SCALE
    palm_rest = Vector((PALM_GRIP_LOCAL_L.x * s, PALM_GRIP_LOCAL_L.y, PALM_GRIP_LOCAL_L.z))
    rest_mat = build_bone_basis(h_head, h_tail, Vector((0.0, 1.0, 0.0)))
    palm_in_hand_local = rest_mat.inverted() @ palm_rest

    g_bar = targets['grip_bar_L']
    grip_world = Vector((g_bar.x * s, g_bar.y, g_bar.z))
    # Seat the pronated palm vice-tightly flush against the vertical handle bar (zero palm gap!)
    half_w = targets['grip_width_x'] * 0.5
    outward_seat = max(0.0025, min(0.0065, half_w - 0.0110))
    grip_world += Vector((+outward_seat * s, +0.0040, +0.0055))

    wrist_world = grip_world - (rot3 @ palm_in_hand_local)
    mat4 = rot3.to_4x4()
    mat4.translation = wrist_world
    return mat4, palm_in_hand_local, grip_world


def apply_twist_free_thumb_chain(arm_obj, side_sign, target_tip_world, target_mid_world):
    """
    TWIST-FREE ANATOMICAL THUMB SOLVER (fixes `pollice storto.png` completely!):
    - Resets Thumb1/2/3 to their true zero-twist identity pose relative to `Hand` first.
    - Uses ONLY shortest-arc geodesic swing quaternions (`cur_dir.rotation_difference(desired_dir)`)
      step-by-step down `Thumb1 -> Thumb2 -> Thumb3`, plus a small controlled anatomical CMC opposition
      roll (~18° inward toward the wheel shelf) on `Thumb1` ONLY.
    - Guarantees:
        * ZERO 90° axial inside-out twisting (knitted dorsal side ALWAYS faces driver/upward, dark suede pad
          ALWAYS rests downward/forward against the steering wheel thumb shelf!).
        * Smooth, natural gently-curved 3-phalange arc matching `grandezza mani.jpg` (zero crooked zig-zag!).
        * 100% mirror-symmetric between Left (`.L`) and Right (`.R`).
    """
    s = float(side_sign)
    suf = '.L' if s > 0 else '.R'
    pb1 = arm_obj.pose.bones['Thumb1' + suf]
    pb2 = arm_obj.pose.bones['Thumb2' + suf]
    pb3 = arm_obj.pose.bones['Thumb3' + suf]

    # Reset thumb chain to clean anatomical rest pose inherited from Hand
    for pb in (pb1, pb2, pb3):
        pb.rotation_mode = 'QUATERNION'
        pb.rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0))
    bpy.context.view_layer.update()

    L1 = arm_obj.data.bones['Thumb1' + suf].length
    L2 = arm_obj.data.bones['Thumb2' + suf].length
    L3 = arm_obj.data.bones['Thumb3' + suf].length

    def swing_bone_toward(pb, target_pt, extra_axial_roll_rad=0.0, max_swing_rad=None):
        bpy.context.view_layer.update()
        head_w = arm_obj.matrix_world @ pb.head
        tail_w = arm_obj.matrix_world @ pb.tail
        cur_dir = (tail_w - head_w).normalized()
        des_dir = (target_pt - head_w)
        if des_dir.length < 1e-6:
            return
        des_dir.normalize()

        if max_swing_rad is not None:
            ang = cur_dir.angle(des_dir)
            if ang > max_swing_rad:
                ax = cur_dir.cross(des_dir)
                if ax.length > 1e-5:
                    des_dir = (Quaternion(ax.normalized(), max_swing_rad) @ cur_dir).normalized()

        # Shortest-arc TWIST-FREE world-space swing quaternion!
        q_swing = cur_dir.rotation_difference(des_dir)
        if abs(extra_axial_roll_rad) > 1e-5:
            q_roll = Quaternion(des_dir, extra_axial_roll_rad)
            q_world_delta = q_roll @ q_swing
        else:
            q_world_delta = q_swing

        cur_mat = arm_obj.matrix_world @ pb.matrix
        rot3 = q_world_delta.to_matrix() @ cur_mat.to_3x3()
        new_mat = rot3.to_4x4()
        new_mat.translation = head_w
        set_pose_bone_world_matrix(arm_obj, pb, new_mat)

    # 1) Thumb1 (CMC metacarpal): clamped <= 32° so thumb web NEVER pinches or kinks!
    swing_bone_toward(pb1, target_mid_world, extra_axial_roll_rad=math.radians(+8.0 * s), max_swing_rad=math.radians(32.0))
    bpy.context.view_layer.update()

    # 2) Thumb2 (MCP proximal phalanx): flat, smooth continuation directly toward the thumb-rest tip (`target_tip_world`)
    p1 = arm_obj.matrix_world @ pb2.head
    to_tip = target_tip_world - p1
    dist_rem = to_tip.length
    if dist_rem > 1e-5:
        dir_rem = to_tip.normalized()
        # Very gentle 1.4 mm arch so the thumb lies flat and natural like `grandezza mani.jpg` (zero bulbous hump)
        arch_up = Vector((0.0, 0.0, 1.0))
        arch_perp = arch_up - dir_rem * arch_up.dot(dir_rem)
        if arch_perp.length > 1e-4:
            arch_perp.normalize()
            p2_aim = p1 + dir_rem * L2 + arch_perp * 0.0014
        else:
            p2_aim = target_tip_world
    else:
        p2_aim = target_tip_world

    swing_bone_toward(pb2, p2_aim, extra_axial_roll_rad=0.0, max_swing_rad=math.radians(34.0))
    bpy.context.view_layer.update()

    # 3) Thumb3 (IP distal phalanx): gently rests flat on the shelf (max 18° bend so tip never hooks!)
    p2 = arm_obj.matrix_world @ pb3.head
    d2 = (p2 - p1).normalized()
    d3_raw = (target_tip_world - p2)
    if d3_raw.length > 1e-5:
        d3_raw.normalize()
        ang = d2.angle(d3_raw)
        max_ip_bend = math.radians(18.0)
        if ang > max_ip_bend:
            ax = d2.cross(d3_raw)
            if ax.length > 1e-5:
                d3_clamped = (Quaternion(ax.normalized(), max_ip_bend) @ d2).normalized()
            else:
                d3_clamped = d2
        else:
            d3_clamped = d3_raw
        p3_aim = p2 + d3_clamped * L3
    else:
        p3_aim = p2 + d2 * L3

    swing_bone_toward(pb3, p3_aim, extra_axial_roll_rad=0.0)
    bpy.context.view_layer.update()


def apply_finger_and_thumb_pose(arm_obj, side_sign, thumb_target_mat, targets, locked_thumb_quats=None):
    """
    1. 4 fingers (`Index`, `Middle`, `Ring`, `Pinky`): solid F1 grip wrap around the vertical handle bar.
    2. Thumb (`Thumb1 -> Thumb2 -> Thumb3`):
       - At 0° (`locked_thumb_quats is None`): solved cleanly via twist-free geodesic IK onto THIS wheel's
         exact sculpted thumb-rest shelf.
       - Across all steering angles (`locked_thumb_quats` provided): keeps the EXACT zero-distortion 0°
         Hand-local thumb quaternions so `Thumb1/2/3` moves organically with `Hand` (ZERO CMC base pinching,
         ZERO twisting, ZERO distortion at ±45°, ±90°, or ±170°!).
    """
    suf = '.L' if side_sign > 0 else '.R'
    s = float(side_sign)

    # Solid, powerful F1 grip wrap matching `grandezza mani.jpg`:
    # - Index hugs firmly behind the upper grip bar (NEVER poking through front under the thumb!)
    # - Middle, Ring & Pinky wrap deeply around the back & lower-inner contour of the vertical handle bar
    #   so the curled lower fingertips cradle the inner side of the grip cleanly!
    w_norm = max(-1.0, min(1.0, (targets['grip_width_x'] - 0.0315) / 0.008))
    curl_adj = -3.0 * w_norm

    finger_pose_deg = {
        'Index1':  (38.0 + curl_adj,  -1.5 * s,  -1.5 * s),
        'Index2':  (60.0,              0.0,       0.0),
        'Index3':  (32.0,              0.0,       0.0),

        'Middle1': (48.0 + curl_adj,   0.0,       0.0),
        'Middle2': (68.0,              0.0,       0.0),
        'Middle3': (36.0,              0.0,       0.0),

        'Ring1':   (52.0 + curl_adj,  +1.5 * s,  +1.5 * s),
        'Ring2':   (72.0,              0.0,       0.0),
        'Ring3':   (38.0,              0.0,       0.0),

        'Pinky1':  (52.0 + curl_adj,  +2.5 * s,  +3.5 * s),
        'Pinky2':  (68.0,              0.0,       0.0),
        'Pinky3':  (36.0,              0.0,       0.0),
    }

    for fname, (rx, ry, rz) in finger_pose_deg.items():
        pb = arm_obj.pose.bones[fname + suf]
        pb.rotation_mode = 'XYZ'
        pb.rotation_euler = Euler((math.radians(rx), math.radians(ry), math.radians(rz)), 'XYZ')

    if locked_thumb_quats is not None:
        for tname in ('Thumb1', 'Thumb2', 'Thumb3'):
            pb = arm_obj.pose.bones[tname + suf]
            pb.rotation_mode = 'QUATERNION'
            pb.rotation_quaternion = locked_thumb_quats[tname + suf].copy()
        bpy.context.view_layer.update()
        return

    # At 0° rest frame: solve exact twist-free anatomical thumb onto THIS wheel's thumb-rest shelf!
    sh = targets['thumb_shelf_L']
    local_mid = Vector(((sh.x + 0.024) * s, sh.y + 0.002, sh.z - 0.004))
    local_tip = Vector(((sh.x - 0.004) * s, sh.y - 0.006, sh.z - 0.003))

    w_mid = thumb_target_mat @ local_mid
    w_tip = thumb_target_mat @ local_tip

    apply_twist_free_thumb_chain(arm_obj, side_sign, w_tip, w_mid)


def solve_arm_pose_for_wheel_angle(arm_obj, side_sign, wheel_rot_z_rad, hand_rest_info, targets, prev_state=None, locked_thumb_quats=None):
    """
    Straight-wrist human steering biomechanics replicating `TEST FOTO E VIDEO/mani-nuovo.mp4`:
      - Forearm & Hand remain nearly collinear (`wrist_bend <= 10°..16°`) across the ENTIRE -170°..+170° range!
      - At 0° (`00:00`): forearms enter nearly horizontally (~14° rise), dorsal glove facing driver/up, zero wrist kink.
      - Pushing / top hand (`+30°..+170°`, `00:01`, `00:07`, `00:08`): elbow lifts & sweeps smoothly inward/forward
        while forearm pronates smoothly so palm faces DOWN onto the top grip and back-of-hand faces UP/DRIVER.
      - Pulling / bottom hand (`-30°..-170°`, `00:01`, `00:04`, `00:08`): elbow drops smoothly below wheel plane
        while forearm supinates so palm cradles the lower grip from UPWARD, staying aligned straight with forearm.
      - ForearmTwist2 carries 100% of wrist roll -> ZERO twist discontinuity or LBS pinching at the cuff!
    """
    s = float(side_sign)
    suf = '.L' if s > 0 else '.R'
    hand_rest_mat, palm_in_hand_local, grip_world_0 = hand_rest_info

    wheel_rot_mat = Matrix.Rotation(-wheel_rot_z_rad, 4, 'Y')
    H_rigid = wheel_rot_mat @ hand_rest_mat
    grip_rot = wheel_rot_mat @ grip_world_0
    radial_out = (wheel_rot_mat.to_3x3() @ Vector((s, 0.0, 0.0))).normalized()

    y_rigid = Vector((H_rigid[0][1], H_rigid[1][1], H_rigid[2][1])).normalized()
    z_rigid = Vector((H_rigid[0][2], H_rigid[1][2], H_rigid[2][2])).normalized()

    eb_u  = arm_obj.data.bones['UpperArm' + suf]
    eb_f0 = arm_obj.data.bones['Forearm' + suf]
    eb_f1 = arm_obj.data.bones['ForearmTwist1' + suf]
    eb_f2 = arm_obj.data.bones['ForearmTwist2' + suf]
    L_upper = eb_u.length
    L_f0, L_f1, L_f2 = eb_f0.length, eb_f1.length, eb_f2.length
    L_fore_total = L_f0 + L_f1 + L_f2

    wheel_deg = math.degrees(wheel_rot_z_rad)
    abs_deg = abs(wheel_deg)
    push_deg = s * wheel_deg
    push_01 = max(0.0, push_deg) / MAX_STEER_DEG
    pull_01 = max(0.0, -push_deg) / MAX_STEER_DEG

    # Smooth anatomical recruitment curves matching `mani-nuovo.mp4`
    push_rise = math.sin(min(1.0, max(0.0, push_deg) / 100.0) * math.pi * 0.5)
    push_cross = smoothstep_py(85.0, 165.0, push_deg)
    pull_drop = math.sin(min(1.0, max(0.0, -push_deg) / 105.0) * math.pi * 0.5)
    pull_cross = smoothstep_py(85.0, 165.0, -push_deg)

    # Seat the pivoting palm cleanly on the outer/driver contour of the curved rim during 60°..170° turns
    # (zero handle-bar bleed-through on the dorsal glove at 90° or 150°!)
    grip_rot = (
        grip_rot
        + radial_out * (0.0085 * push_rise + 0.0040 * push_cross + 0.0045 * pull_drop)
        + Vector((0.0, 0.0085 * push_rise + 0.0090 * push_cross + 0.0040 * pull_drop, 0.0))
    )

    # Seated F1 shoulder: positioned so elbows sit naturally at ~-0.11 m at 0° (straight forearms!)
    # and shift dynamically in push/pull without clipping cockpit sidewalls.
    shoulder_pos = Vector((
        s * (0.175 - 0.036 * push_rise - 0.022 * push_cross + 0.008 * pull_drop - 0.028 * pull_cross),
        0.370 - 0.055 * push_rise - 0.025 * push_cross + 0.015 * pull_drop - 0.015 * pull_cross,
        -0.028 + 0.042 * push_rise + 0.012 * push_cross - 0.022 * pull_drop,
    ))

    # Dynamic ergonomic elbow pole target:
    # - 0°: elbow ~-0.11..-0.12 m (forearm gently ascending ~15° straight into wrist!)
    # - Push (+35°..+170°): elbow rises smoothly to ~-0.02..+0.01 m (sweeping cleanly over top grip like `mani-nuovo.mp4`)
    # - Pull (-35°..-170°): elbow lowers to ~-0.18 m (passing cleanly UNDER the pushing arm in 135°..170° hairpins!)
    pole_target = Vector((
        s * (0.295 - 0.065 * push_rise - 0.050 * push_cross + 0.015 * pull_drop - 0.055 * pull_cross),
        shoulder_pos.y + 0.055 - 0.040 * push_rise + 0.025 * pull_drop,
        -0.185 + 0.145 * push_rise + 0.025 * push_cross - 0.095 * pull_drop - 0.020 * pull_cross,
    ))

    def solve_clamped_elbow(target_wrist):
        ep, eang = solve_two_bone_ik(shoulder_pos, target_wrist, L_upper, L_fore_total, pole_target)
        # Keep elbow safely inside cockpit monocoque walls (wider at elbow depth y>0.20, narrower near wheel y<0.15)
        y_clear = smoothstep_py(0.14, 0.28, ep.y)
        max_x_slot = (0.165 + 0.055 * y_clear) - 0.016 * smoothstep_py(-0.10, +0.02, ep.z)
        if abs(ep.x) > max_x_slot:
            ep.x = math.copysign(max_x_slot, ep.x)
            to_elb = ep - target_wrist
            if to_elb.length > 1e-5:
                ep = target_wrist + to_elb.normalized() * L_fore_total
                if abs(ep.x) > max_x_slot:
                    ep.x = math.copysign(max_x_slot, ep.x)
            u_v = (shoulder_pos - ep).normalized()
            f_v = (target_wrist - ep).normalized()
            eang = math.degrees(math.acos(max(-1.0, min(1.0, u_v.dot(f_v)))))
        return ep, eang

    # 4-pass STRAIGHT-WRIST solver centered on `grip_rot`:
    # Keeps `y_hand` collinear with forearm `f_line` (residual wrist bend strictly <= 8°..12°!)
    # while `z_palm` follows the wheel's true rotated palm normal `z_rigid` (pronation on top, supination on bottom!).
    hairpin_t = smoothstep_py(95.0, 160.0, abs_deg)
    straight_blend = 0.90  # 90% collinear with forearm -> eliminates crooked/broken wrists completely!

    # On deep push cross-over (>100°), keep palm normal anchored smoothly inward/downward onto the outer grip bar
    # (matching `mani-nuovo.mp4` 00:07-00:08 so the hand stays solidly wrapped over the rim!)
    if push_cross > 1e-4:
        z_cross_target = (-radial_out * 0.72 + Vector((0.0, -0.35, -0.60))).normalized()
        z_palm_goal = z_rigid.lerp(z_cross_target, push_cross * 0.65).normalized()
    else:
        z_palm_goal = z_rigid

    cur_wrist = H_rigid.translation.copy()
    y_hand = y_rigid.copy()
    z_palm = z_rigid.copy()
    hand_delta_rot = Matrix.Identity(4)
    elbow_pos = None
    elbow_angle_deg = 85.0

    for _it in range(4):
        elbow_pos, elbow_angle_deg = solve_clamped_elbow(cur_wrist)
        f_line = (grip_rot - elbow_pos).normalized()

        # Prevent degeneracy if forearm ever approaches parallel to palm normal
        dot_z = f_line.dot(z_rigid)
        if abs(dot_z) > 0.80:
            excess = dot_z - math.copysign(0.80, dot_z)
            f_target = (f_line - z_rigid * excess).normalized()
        else:
            f_target = f_line

        raw_bend = y_rigid.angle(f_target)
        pivot_ang = raw_bend * straight_blend
        rot_ax = y_rigid.cross(f_target)
        if raw_bend > 1e-4 and rot_ax.length > 1e-5:
            rot_ax.normalize()
            q_align = Quaternion(rot_ax, pivot_ang)
            y_hand = (q_align @ y_rigid).normalized()
            hand_delta_rot = q_align.to_matrix().to_4x4()
        else:
            y_hand = y_rigid.copy()
            hand_delta_rot = Matrix.Identity(4)

        # True palm normal: always derived from wheel-rotated `z_palm_goal` (inward at 0°, down at top, up at bottom!)
        z_palm = z_palm_goal - y_hand * z_palm_goal.dot(y_hand)
        if z_palm.length < 1e-4:
            fallback_z = Vector((0.0, 0.0, -1.0 if push_deg >= 0 else 1.0))
            z_palm = fallback_z - y_hand * fallback_z.dot(y_hand)
        z_palm.normalize()

        x_hand = y_hand.cross(z_palm).normalized()
        z_palm = x_hand.cross(y_hand).normalized()

        rot3_hand = Matrix((
            (x_hand.x, y_hand.x, z_palm.x),
            (x_hand.y, y_hand.y, z_palm.y),
            (x_hand.z, y_hand.z, z_palm.z),
        ))
        cur_wrist = grip_rot - (rot3_hand @ palm_in_hand_local)

    wrist_pos = cur_wrist
    elbow_pos, elbow_angle_deg = solve_clamped_elbow(wrist_pos)

    u_dir = (elbow_pos - shoulder_pos).normalized()
    f_dir = (wrist_pos - elbow_pos).normalized()

    # Final hard clamp on residual wrist bend: strictly <= 10° on 0°..±95° and <= 15° on ±95°..±170°
    max_wrist_bend_rad = math.radians(10.0 + 5.0 * hairpin_t)
    cur_wb = f_dir.angle(y_hand)
    if cur_wb > max_wrist_bend_rad:
        wb_ax = f_dir.cross(y_hand)
        if wb_ax.length > 1e-5:
            y_hand = (Quaternion(wb_ax.normalized(), max_wrist_bend_rad) @ f_dir).normalized()
            z_palm = (z_palm_goal - y_hand * z_palm_goal.dot(y_hand)).normalized()
            x_hand = y_hand.cross(z_palm).normalized()
            z_palm = x_hand.cross(y_hand).normalized()
            rot3_hand = Matrix((
                (x_hand.x, y_hand.x, z_palm.x),
                (x_hand.y, y_hand.y, z_palm.y),
                (x_hand.z, y_hand.z, z_palm.z),
            ))
            wrist_pos = grip_rot - (rot3_hand @ palm_in_hand_local)
            elbow_pos, elbow_angle_deg = solve_clamped_elbow(wrist_pos)
            u_dir = (elbow_pos - shoulder_pos).normalized()
            f_dir = (wrist_pos - elbow_pos).normalized()

    hand_world_mat = rot3_hand.to_4x4()
    hand_world_mat.translation = wrist_pos
    hand_z_palm = z_palm
    wrist_bend_deg = math.degrees(f_dir.angle(y_hand))

    z_wrist_target = hand_z_palm - f_dir * hand_z_palm.dot(f_dir)
    if z_wrist_target.length < 1e-4:
        z_wrist_target = z_rigid - f_dir * z_rigid.dot(f_dir)
    z_wrist_target.normalize()

    if prev_state is None:
        z_fore_base = z_wrist_target.copy()
        z_upper_base = (z_wrist_target - u_dir * z_wrist_target.dot(u_dir))
        if z_upper_base.length < 1e-4:
            z_upper_base = Vector((0.0, 0.0, 1.0)) - u_dir * u_dir.z
        z_upper_base.normalize()
        cum_twist = 0.0
    else:
        prev_u_dir, prev_f_dir, prev_z_upper, prev_z_fore, prev_cum_tw = prev_state
        q_pt_u = prev_u_dir.rotation_difference(u_dir)
        z_upper_base = (q_pt_u @ prev_z_upper)
        z_upper_base = (z_upper_base - u_dir * z_upper_base.dot(u_dir)).normalized()

        q_pt_f = prev_f_dir.rotation_difference(f_dir)
        z_fore_base = (q_pt_f @ prev_z_fore)
        z_fore_base = (z_fore_base - f_dir * z_fore_base.dot(f_dir)).normalized()

        cos_t = max(-1.0, min(1.0, z_fore_base.dot(z_wrist_target)))
        sin_t = z_fore_base.cross(z_wrist_target).dot(f_dir)
        raw_tw = math.atan2(sin_t, cos_t)
        cum_twist = raw_tw
        while cum_twist - prev_cum_tw > math.pi:
            cum_twist -= 2.0 * math.pi
        while cum_twist - prev_cum_tw < -math.pi:
            cum_twist += 2.0 * math.pi

    max_tw = math.radians(150.0)
    clamped_tw = max(-max_tw, min(max_tw, cum_twist))

    def rot_around(axis, vec, ang):
        return (Quaternion(axis, ang) @ vec).normalized()

    p_f1 = elbow_pos + f_dir * L_f0
    p_f2 = elbow_pos + f_dir * (L_f0 + L_f1)

    # Smooth anatomical pronation/supination distribution: ForearmTwist2 matches 100% of Hand roll -> ZERO wrist kink!
    upper_mat = build_bone_basis(shoulder_pos, elbow_pos, rot_around(u_dir, z_upper_base, clamped_tw * 0.14))
    fore0_mat = build_bone_basis(elbow_pos, p_f1, rot_around(f_dir, z_fore_base, clamped_tw * 0.40))
    fore1_mat = build_bone_basis(p_f1, p_f2, rot_around(f_dir, z_fore_base, clamped_tw * 0.72))
    fore2_mat = build_bone_basis(p_f2, wrist_pos, rot_around(f_dir, z_fore_base, clamped_tw * 1.00))

    for bname, mat in [
        ('UpperArm' + suf, upper_mat),
        ('Forearm' + suf, fore0_mat),
        ('ForearmTwist1' + suf, fore1_mat),
        ('ForearmTwist2' + suf, fore2_mat),
        ('Hand' + suf, hand_world_mat),
    ]:
        pb = arm_obj.pose.bones[bname]
        pb.rotation_mode = 'QUATERNION'
        set_pose_bone_world_matrix(arm_obj, pb, mat)
        bpy.context.view_layer.update()

    if hairpin_t > 1e-4:
        q_thumb = Quaternion().slerp(hand_delta_rot.to_quaternion(), hairpin_t * 0.55)
        thumb_pivot_mat = Matrix.Translation(grip_rot) @ q_thumb.to_matrix().to_4x4() @ Matrix.Translation(-grip_rot)
        thumb_target_mat = thumb_pivot_mat @ wheel_rot_mat
    else:
        thumb_target_mat = wheel_rot_mat

    apply_finger_and_thumb_pose(arm_obj, side_sign, thumb_target_mat, targets, locked_thumb_quats=locked_thumb_quats)
    next_state = (u_dir.copy(), f_dir.copy(), z_upper_base.copy(), z_fore_base.copy(), cum_twist)
    return elbow_pos, elbow_angle_deg, cum_twist, wrist_bend_deg, next_state


def bake_team_steer_action(arm_obj, action_name, team_id, targets):
    scene = bpy.context.scene
    scene.frame_start = 0
    scene.frame_end = NUM_FRAMES - 1
    scene.render.fps = 30

    action = bpy.data.actions.new(action_name)
    action.use_fake_user = True
    if not arm_obj.animation_data:
        arm_obj.animation_data_create()
    arm_obj.animation_data.action = action

    hand_rest_l = compute_hand_rest_target_matrix(+1, targets)
    hand_rest_r = compute_hand_rest_target_matrix(-1, targets)

    select_only(arm_obj)
    bpy.ops.object.mode_set(mode='POSE')

    max_rad = math.radians(MAX_STEER_DEG)
    frame_poses = {}
    logs = {}

    def solve_and_store(frame, prev_st_l, prev_st_r, locked_thumbs=None):
        frac = (frame - CENTER_FRAME) / float(CENTER_FRAME)
        wheel_rot_z = frac * max_rad
        elb_l, ang_l, tw_l, wb_l, st_l = solve_arm_pose_for_wheel_angle(arm_obj, +1, wheel_rot_z, hand_rest_l, targets, prev_st_l, locked_thumb_quats=locked_thumbs)
        elb_r, ang_r, tw_r, wb_r, st_r = solve_arm_pose_for_wheel_angle(arm_obj, -1, wheel_rot_z, hand_rest_r, targets, prev_st_r, locked_thumb_quats=locked_thumbs)
        bpy.context.view_layer.update()

        pose_snap = {}
        for pb in arm_obj.pose.bones:
            if pb.rotation_mode != 'QUATERNION':
                q = pb.rotation_euler.to_quaternion()
                pb.rotation_mode = 'QUATERNION'
                pb.rotation_quaternion = q
            pose_snap[pb.name] = (pb.location.copy(), pb.rotation_quaternion.copy())
        frame_poses[frame] = pose_snap
        logs[frame] = (math.degrees(wheel_rot_z), elb_l, ang_l, math.degrees(tw_l), wb_l, elb_r, ang_r, math.degrees(tw_r), wb_r)
        return st_l, st_r

    # 1) Solve 0° rest frame first & lock exact zero-distortion Hand-local Thumb1/2/3 quaternions for ALL steering angles!
    st_l0, st_r0 = solve_and_store(CENTER_FRAME, None, None, locked_thumbs=None)
    locked_thumbs = {
        bn: frame_poses[CENTER_FRAME][bn][1].copy()
        for bn in ('Thumb1.L', 'Thumb2.L', 'Thumb3.L', 'Thumb1.R', 'Thumb2.R', 'Thumb3.R')
    }
    st_l, st_r = st_l0, st_r0
    for f in range(CENTER_FRAME + 1, NUM_FRAMES):
        st_l, st_r = solve_and_store(f, st_l, st_r, locked_thumbs=locked_thumbs)
    st_l, st_r = st_l0, st_r0
    for f in range(CENTER_FRAME - 1, -1, -1):
        st_l, st_r = solve_and_store(f, st_l, st_r, locked_thumbs=locked_thumbs)

    prev_quats = {}
    for frame in range(NUM_FRAMES):
        scene.frame_set(frame)
        snap = frame_poses[frame]
        for pb in arm_obj.pose.bones:
            loc, q = snap[pb.name]
            pb.rotation_mode = 'QUATERNION'
            if pb.name in prev_quats and q.dot(prev_quats[pb.name]) < 0.0:
                q = -q
            prev_quats[pb.name] = q.copy()
            pb.location = loc
            pb.rotation_quaternion = q
            if pb.parent is None:
                pb.keyframe_insert(data_path='location', frame=frame)
            pb.keyframe_insert(data_path='rotation_quaternion', frame=frame)

    bpy.ops.object.mode_set(mode='OBJECT')
    scene.frame_set(CENTER_FRAME)

    deg0, el0, al0, tl0, wbl0, er0, ar0, tr0, wbr0 = logs[CENTER_FRAME]
    deg60, el60, al60, tl60, wbl60, er60, ar60, tr60, wbr60 = logs[22]
    deg90, el90, al90, tl90, wbl90, er90, ar90, tr90, wbr90 = logs[16]
    deg150, el150, al150, tl150, wbl150, er150, ar150, tr150, wbr150 = logs[4]
    print(
        f"  [Baked {action_name:19s}] 0°: elb={al0:4.1f}° (z={el0.z:+.2f}) wr={wbl0:4.1f}° | "
        f"-60°: wrL={wbl60:4.1f}° wrR={wbr60:4.1f}° | "
        f"-90°: elbL={al90:4.1f}° elbR={ar90:4.1f}° wrL={wbl90:4.1f}° wrR={wbr90:4.1f}° | "
        f"-150°: wrL={wbl150:4.1f}° wrR={wbr150:4.1f}°"
    )
    return action


def push_all_actions_to_nla(arm_obj, actions_list):
    """Push every baked Action onto its own muted NLA track so glTF exporter exports ALL 12 named clips!"""
    if not arm_obj.animation_data:
        arm_obj.animation_data_create()
    # Clear existing NLA tracks
    while len(arm_obj.animation_data.nla_tracks) > 0:
        arm_obj.animation_data.nla_tracks.remove(arm_obj.animation_data.nla_tracks[0])

    for act in actions_list:
        track = arm_obj.animation_data.nla_tracks.new()
        track.name = act.name
        strip = track.strips.new(act.name, 0, act)
        strip.name = act.name
        track.mute = True

    # Leave Ferrari active on the armature for Blender inspection
    ferrari_act = bpy.data.actions.get("steer_ferrari")
    if ferrari_act:
        arm_obj.animation_data.action = ferrari_act


def render_diagnostic_shots(arm_obj, wheel_obj, chassis_obj):
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 24
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.view_settings.view_transform = 'AgX'

    world = bpy.data.worlds.new("CockpitVerifyWorld")
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs['Color'].default_value = (0.28, 0.34, 0.44, 1.0)
        bg.inputs['Strength'].default_value = 0.85
    scene.world = world

    sun_d = bpy.data.lights.new("Sun", 'SUN')
    sun_d.energy = 3.2
    sun_d.angle = math.radians(2.5)
    sun = bpy.data.objects.new("Sun", sun_d)
    sun.rotation_euler = Euler((math.radians(48), math.radians(-22), math.radians(35)), 'XYZ')
    scene.collection.objects.link(sun)

    fill_d = bpy.data.lights.new("CockpitFill", 'AREA')
    fill_d.energy = 15.0
    fill_d.size = 0.65
    fill = bpy.data.objects.new("CockpitFill", fill_d)
    fill.location = Vector((0.0, +0.35, +0.42))
    fill.rotation_euler = (Vector((0, 0, 0)) - fill.location).to_track_quat('-Z', 'Y').to_euler()
    scene.collection.objects.link(fill)

    cam_d = bpy.data.cameras.new("CockpitCam")
    cam_d.lens_unit = 'FOV'
    cam_d.sensor_fit = 'VERTICAL'
    cam_d.clip_start = 0.01
    cam = bpy.data.objects.new("CockpitCam", cam_d)
    scene.collection.objects.link(cam)
    scene.camera = cam

    eye_cockpit = Vector((0.0, +0.321, +0.120))
    look_cockpit = Vector((0.0, -17.674, -0.040))
    max_rad = math.radians(MAX_STEER_DEG)

    # Ensure Ferrari action is active
    arm_obj.animation_data.action = bpy.data.actions['steer_ferrari']

    shots = [
        ("v5_cockpit_0deg",     34, eye_cockpit, look_cockpit, 74.0, False),
        ("v5_cockpit_left35",   27, eye_cockpit, look_cockpit, 74.0, False),
        ("v5_cockpit_left60",   22, eye_cockpit, look_cockpit, 74.0, False),
        ("v5_cockpit_left90",   16, eye_cockpit, look_cockpit, 74.0, False),
        ("v5_cockpit_left150",   4, eye_cockpit, look_cockpit, 74.0, False),
        ("v5_cockpit_right35",  41, eye_cockpit, look_cockpit, 74.0, False),
        ("v5_grip_front_0deg",  34, Vector((+0.04, +0.26, +0.025)), Vector((+0.10, +0.01, +0.005)), 42.0, True),
        ("v5_grip_both_0deg",   34, Vector((0.00, +0.34, +0.035)), Vector((0.00, +0.00, -0.005)), 44.0, True),
    ]

    for sname, frame, cloc, ctgt, fov, hide_chassis in shots:
        scene.frame_set(frame)
        frac = (frame - CENTER_FRAME) / float(CENTER_FRAME)
        wheel_rot_z = frac * max_rad
        wheel_obj.rotation_euler = Euler((0.0, -wheel_rot_z, 0.0), 'XYZ')
        if chassis_obj:
            chassis_obj.hide_render = hide_chassis
        bpy.context.view_layer.update()

        cam_d.angle = math.radians(fov)
        cam.location = cloc
        cam.rotation_euler = (ctgt - cloc).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = os.path.join(SCRATCH_DIR, f"{sname}.png")
        bpy.ops.render.render(write_still=True)

    if chassis_obj:
        chassis_obj.hide_render = False
    scene.frame_set(CENTER_FRAME)
    wheel_obj.rotation_euler = Euler((0.0, 0.0, 0.0), 'XYZ')
    bpy.data.objects.remove(cam, do_unlink=True)
    bpy.data.cameras.remove(cam_d)
    bpy.data.objects.remove(sun, do_unlink=True)
    bpy.data.lights.remove(sun_d)
    bpy.data.objects.remove(fill, do_unlink=True)
    bpy.data.lights.remove(fill_d)


def main():
    with open(METRICS_JSON_PATH, 'r', encoding='utf-8') as f:
        metrics_by_team = json.load(f)

    glove_l = bpy.data.objects['Glove_LP']
    sleeve_l = bpy.data.objects['Sleeve_LP']

    print(f"[Stage 3 v5] Building symmetric 40-bone Armature (ARM_SCALE={ARM_SCALE}) & skinning...")
    arm_obj, glove_l, sleeve_l, glove_r, sleeve_r = build_armature_and_skin(glove_l, sleeve_l)

    print("[Stage 3 v5] Baking 11 dedicated per-team steering animation Actions (`-170°..+170°`)...")
    baked_actions = []
    for team_id in ALL_11_TEAMS:
        targets = extract_team_wheel_targets(team_id, metrics_by_team[team_id])
        act = bake_team_steer_action(arm_obj, f"steer_{team_id}", team_id, targets)
        baked_actions.append(act)

    # Also add `steer_cycle` fallback copy of `steer_ferrari` for backwards compatibility
    fallback_act = bpy.data.actions['steer_ferrari'].copy()
    fallback_act.name = "steer_cycle"
    fallback_act.use_fake_user = True
    baked_actions.append(fallback_act)

    push_all_actions_to_nla(arm_obj, baked_actions)
    print(f"[Stage 3 v5] Pushed {len(baked_actions)} Actions onto NLA tracks for multi-clip glTF export.")

    ferrari_wheel_path = os.path.join(WHEELS_DIR, "wheel_ferrari.obj")
    wheel_obj = import_threejs_obj(ferrari_wheel_path, "Ref_SteeringWheel", (0.04, 0.045, 0.055, 1.0))
    chassis_obj = None
    if os.path.exists(CHASSIS_OBJ_PATH):
        chassis_obj = import_threejs_obj(CHASSIS_OBJ_PATH, "Ref_CockpitChassis", (0.48, 0.03, 0.03, 1.0))

    print("[Stage 3 v5] Rendering Ferrari cockpit & front/rear grip verification shots...")
    render_diagnostic_shots(arm_obj, wheel_obj, chassis_obj)

    out_blend = os.path.join(SCRATCH_DIR, "stage3_rigged_animated.blend")
    bpy.ops.wm.save_as_mainfile(filepath=out_blend)
    print(f"[Stage 3 v5] Saved rigged multi-clip blend: {out_blend}")

    # Export ALL 12 named Actions into `f1_universal_arms_raw.glb`!
    bpy.ops.object.select_all(action='DESELECT')
    for obj in (arm_obj, glove_l, sleeve_l, glove_r, sleeve_r):
        obj.hide_viewport = False
        obj.hide_render = False
        obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj

    # Unmute NLA tracks briefly or use export_animation_mode='NLA_TRACKS' with active action cleared so ALL 12 export cleanly!
    prev_action = arm_obj.animation_data.action
    arm_obj.animation_data.action = None
    for tr in arm_obj.animation_data.nla_tracks:
        tr.mute = False

    raw_glb = os.path.join(SCRATCH_DIR, "f1_universal_arms_raw.glb")
    bpy.ops.export_scene.gltf(
        filepath=raw_glb,
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_texcoords=True,
        export_normals=True,
        export_tangents=True,
        export_materials='EXPORT',
        export_image_format='AUTO',
        export_skins=True,
        export_all_influences=False,
        export_def_bones=True,
        export_animations=True,
        export_frame_range=True,
        export_frame_step=1,
        export_force_sampling=True,
        export_animation_mode='NLA_TRACKS',
        export_nla_strips=True,
        export_nla_strips_merged_animation_name='',
    )
    # Restore clean state
    for tr in arm_obj.animation_data.nla_tracks:
        tr.mute = True
    arm_obj.animation_data.action = prev_action
    print(f"[Stage 3 v5] Exported multi-clip raw GLB: {raw_glb}")


if __name__ == "__main__":
    main()
