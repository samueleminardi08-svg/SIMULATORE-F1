"""
Exports exact UV-space 3D position/normal maps and anatomical logo placement landmarks
from `stage2_textured_arm.blend` (`Glove_LP` and `Sleeve_LP`) so `scripts/build-team-glove-liveries.mjs`
can composite seamless 3D-aligned team graphics + crisp vector logos (L & R un-mirrored!)
onto the Cycles-baked knitted Nomex base textures.

Outputs (in F1_ARMS_SCRATCH_DIR):
  - tex/glove_objpos.png (2048x2048 linear: R=(x+0.12)/0.24, G=(y+0.10)/0.20, B=(z+0.42)/0.38)
  - tex/glove_objnorm.png (2048x2048 linear: R=(nx+1)/2, G=(ny+1)/2, B=(nz+1)/2)
  - tex/sleeve_objpos.png (1024x1024 linear: R=(x+0.15)/0.30, G=(y+0.15)/0.30, B=(z+0.15)/0.58)
  - glove_uv_landmarks.json (exact UV centers, scales & upright tangent angles for dorsal hand crest & cuff badge)
"""

import json
import math
import os
import bpy
import bmesh
from mathutils import Vector

DEFAULT_SCRATCH = r"C:\Users\utente\.gemini\antigravity\brain\8bd51a64-f8ce-4f58-bd6f-f5e543ad133e\scratch"
SCRATCH_DIR = os.environ.get("F1_ARMS_SCRATCH_DIR", DEFAULT_SCRATCH)
TEX_DIR = os.path.join(SCRATCH_DIR, "tex")
os.makedirs(TEX_DIR, exist_ok=True)


def select_only(obj):
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def bake_emit_map(obj, img_name, size, out_path, shader_builder):
    orig_mats = list(obj.data.materials)
    mat = bpy.data.materials.new(img_name + "_Mat")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new('ShaderNodeOutputMaterial')
    emit = nt.nodes.new('ShaderNodeEmission')
    emit.inputs['Strength'].default_value = 1.0
    nt.links.new(emit.outputs['Emission'], out.inputs['Surface'])

    col_sock = shader_builder(nt)
    nt.links.new(col_sock, emit.inputs['Color'])

    img = bpy.data.images.new(img_name, width=size, height=size, alpha=False, float_buffer=False)
    img.colorspace_settings.name = 'Non-Color'
    tex_node = nt.nodes.new('ShaderNodeTexImage')
    tex_node.image = img
    nt.nodes.active = tex_node

    obj.data.materials.clear()
    obj.data.materials.append(mat)

    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 1
    scene.render.bake.use_selected_to_active = False
    scene.render.bake.margin = 16
    scene.render.bake.margin_type = 'ADJACENT_FACES'

    select_only(obj)
    obj.hide_viewport = False
    obj.hide_render = False
    bpy.ops.object.bake(type='EMIT')

    img.filepath_raw = out_path
    img.file_format = 'PNG'
    img.save()
    print(f"[UV Map] Baked {img_name} -> {out_path} ({size}x{size})")

    obj.data.materials.clear()
    for m in orig_mats:
        obj.data.materials.append(m)
    bpy.data.materials.remove(mat)


def make_pos_shader(xmin, xmax, ymin, ymax, zmin, zmax):
    def build(nt):
        tc = nt.nodes.new('ShaderNodeTexCoord')
        sep = nt.nodes.new('ShaderNodeSeparateXYZ')
        nt.links.new(tc.outputs['Object'], sep.inputs['Vector'])

        def remap(sock, lo, hi):
            mr = nt.nodes.new('ShaderNodeMapRange')
            mr.clamp = True
            mr.inputs['From Min'].default_value = lo
            mr.inputs['From Max'].default_value = hi
            mr.inputs['To Min'].default_value = 0.0
            mr.inputs['To Max'].default_value = 1.0
            nt.links.new(sock, mr.inputs['Value'])
            return mr.outputs['Result']

        comb = nt.nodes.new('ShaderNodeCombineColor')
        nt.links.new(remap(sep.outputs['X'], xmin, xmax), comb.inputs['Red'])
        nt.links.new(remap(sep.outputs['Y'], ymin, ymax), comb.inputs['Green'])
        nt.links.new(remap(sep.outputs['Z'], zmin, zmax), comb.inputs['Blue'])
        return comb.outputs['Color']
    return build


def make_norm_shader():
    def build(nt):
        geom = nt.nodes.new('ShaderNodeNewGeometry')
        vtr = nt.nodes.new('ShaderNodeVectorTransform')
        vtr.vector_type = 'NORMAL'
        vtr.convert_from = 'WORLD'
        vtr.convert_to = 'OBJECT'
        nt.links.new(geom.outputs['Normal'], vtr.inputs['Vector'])
        sep = nt.nodes.new('ShaderNodeSeparateXYZ')
        nt.links.new(vtr.outputs['Vector'], sep.inputs['Vector'])

        def remap(sock):
            mr = nt.nodes.new('ShaderNodeMapRange')
            mr.clamp = True
            mr.inputs['From Min'].default_value = -1.0
            mr.inputs['From Max'].default_value = 1.0
            mr.inputs['To Min'].default_value = 0.0
            mr.inputs['To Max'].default_value = 1.0
            nt.links.new(sock, mr.inputs['Value'])
            return mr.outputs['Result']

        comb = nt.nodes.new('ShaderNodeCombineColor')
        nt.links.new(remap(sep.outputs['X']), comb.inputs['Red'])
        nt.links.new(remap(sep.outputs['Y']), comb.inputs['Green'])
        nt.links.new(remap(sep.outputs['Z']), comb.inputs['Blue'])
        return comb.outputs['Color']
    return build


def sample_uv_frame_at(obj, target_3d, normal_filter_fn, radius=0.014):
    """
    Finds the exact UV position (in image coords where x=u, y=1-v for top-left origin!)
    plus local UV tangent vectors corresponding to 3D +X (ulnar) and 3D -Z (toward fingertips!)
    so logos & typography can be placed with zero distortion and exact orientation.
    """
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.faces.ensure_lookup_table()
    bm.normal_update()
    uv_layer = bm.loops.layers.uv.active

    # Collect (pos3d, uv_img) for all loops near target_3d matching normal filter
    samples = []
    for f in bm.faces:
        if not normal_filter_fn(f.normal, f.calc_center_median()):
            continue
        for lp in f.loops:
            co = lp.vert.co
            d = (co - target_3d).length
            if d <= radius:
                uv = lp[uv_layer].uv
                # Image top-left coordinates: ix = u, iy = 1.0 - v (matches glTF flipY=false!)
                samples.append((d, co.copy(), Vector((uv.x, 1.0 - uv.y))))

    bm.free()
    if len(samples) < 4:
        return None

    samples.sort(key=lambda s: s[0])
    # Weighted center UV
    wsum = 0.0
    uv_c = Vector((0.0, 0.0))
    p_c = Vector((0.0, 0.0, 0.0))
    for d, co, uv in samples:
        w = 1.0 / (0.002 + d)
        wsum += w
        uv_c += uv * w
        p_c += co * w
    uv_c /= wsum
    p_c /= wsum

    # Fit linear map d_uv = A * [dx, dz] (since on dorsal hand & dorsal cuff, tangent plane is roughly XZ!)
    # Solve 2x2 least squares for (du/dx, du/dz) and (dv/dx, dv/dz)
    sxx = sxz = szz = 0.0
    sux = suz = svx = svz = 0.0
    for d, co, uv in samples:
        dx = co.x - p_c.x
        dz = co.z - p_c.z
        du = uv.x - uv_c.x
        dv = uv.y - uv_c.y
        sxx += dx * dx
        sxz += dx * dz
        szz += dz * dz
        sux += du * dx
        suz += du * dz
        svx += dv * dx
        svz += dv * dz

    det = sxx * szz - sxz * sxz
    if abs(det) < 1e-12:
        return None
    du_dx = (szz * sux - sxz * suz) / det
    du_dz = (-sxz * sux + sxx * suz) / det
    dv_dx = (szz * svx - sxz * svz) / det
    dv_dz = (-sxz * svx + sxx * svz) / det

    # Vector in image-pixel space for moving 1 cm along +X (thumb -> pinky on Left dorsal hand)
    vec_plus_x = Vector((du_dx, dv_dx))
    # Vector in image-pixel space for moving 1 cm along -Z (wrist -> knuckles/fingertips = UP when viewing hand on wheel!)
    vec_to_fingers = Vector((-du_dz, -dv_dz))
    # Vector in image-pixel space for moving 1 cm along +Z (knuckles -> wrist/cuff)
    vec_to_wrist = Vector((du_dz, dv_dz))

    # UV pixels per meter (assuming 2048x2048)
    px_per_m_x = vec_plus_x.length * 2048.0
    px_per_m_z = vec_to_fingers.length * 2048.0

    # Angle of "UP" (toward fingertips, -Z) in image coordinates (in standard SVG where +Y is down, -Y is up -> 0 deg = (0,-1))
    # If logo UP axis aligns with vec_to_fingers, rotation deg clockwise in SVG is atan2(vx, -vy)
    ang_fingers_up_deg = math.degrees(math.atan2(vec_to_fingers.x, -vec_to_fingers.y))
    # Check handedness (det of [right_vec, down_vec] where right = +X and down = +Z = to_wrist)
    # On Left dorsal hand viewed from driver: thumb (-X) is RIGHT/INNER, pinky (+X) is LEFT/OUTER!
    # Wait: let's check both! When looking at your Left Hand dorsal side gripping a steering wheel:
    # - Knuckles (-Z) are UP/AWAY from you
    # - Wrist (+Z) is DOWN/TOWARD you
    # - Pinky (+X) is on the LEFT (outer side of wheel)
    # - Thumb (-X) is on the RIGHT (inner side toward wheel center)!
    # Therefore, from the driver's POV looking at Left Hand:
    #   SCREEN RIGHT = -X (toward thumb)!
    #   SCREEN UP    = -Z (toward knuckles/fingers)!
    vec_screen_right = -vec_plus_x
    vec_screen_down = vec_to_wrist
    det_handed = vec_screen_right.x * vec_screen_down.y - vec_screen_right.y * vec_screen_down.x

    return {
        'uv_img': [round(uv_c.x, 5), round(uv_c.y, 5)],
        'px_2048': [round(uv_c.x * 2048.0, 1), round(uv_c.y * 2048.0, 1)],
        'vec_screen_right': [round(vec_screen_right.x, 4), round(vec_screen_right.y, 4)],
        'vec_screen_up': [round(vec_to_fingers.x, 4), round(vec_to_fingers.y, 4)],
        'px_per_cm_x': round(px_per_m_x / 100.0, 2),
        'px_per_cm_z': round(px_per_m_z / 100.0, 2),
        'rot_cw_deg': round(ang_fingers_up_deg, 2),
        'uv_flipped_x': det_handed < 0.0,
        'sample_count': len(samples),
    }


def main():
    glove_lp = bpy.data.objects['Glove_LP']
    sleeve_lp = bpy.data.objects['Sleeve_LP']

    # 1) Bake exact Object-Space position & normal maps for Glove (2048) & Sleeve (1024)
    bake_emit_map(
        glove_lp, "Glove_ObjPos", 2048,
        os.path.join(TEX_DIR, "glove_objpos.png"),
        make_pos_shader(-0.12, 0.12, -0.10, 0.10, -0.42, -0.04),
    )
    bake_emit_map(
        glove_lp, "Glove_ObjNorm", 2048,
        os.path.join(TEX_DIR, "glove_objnorm.png"),
        make_norm_shader(),
    )
    bake_emit_map(
        sleeve_lp, "Sleeve_ObjPos", 1024,
        os.path.join(TEX_DIR, "sleeve_objpos.png"),
        make_pos_shader(-0.15, 0.15, -0.15, 0.15, -0.15, 0.43),
    )

    # 2) Measure exact UV anchor frames for dorsal hand crest, cockpit-facing radial-dorsal crest, and cuff!
    dorsal_filter = lambda n, c: n.y < -0.35 and c.z < -0.160
    cuff_filter = lambda n, c: n.y < -0.35 and c.z > -0.150
    # Cockpit-facing radial-dorsal zone (facing straight at the driver's eyes at 0° steering!)
    # On Arm_format1 Left Hand: radial side is -X (nx < -0.30, ny <= +0.15), z around -0.205..-0.175 (above wrist, below thumb base)
    cockpit_hand_filter = lambda n, c: n.x < -0.25 and n.y < 0.25 and c.z < -0.160
    cockpit_cuff_filter = lambda n, c: n.x < -0.35 and n.y < 0.30 and c.z > -0.150

    def sample_radial_uv_frame(obj, target_3d, n_filter, radius=0.016):
        """Fits UV tangent frame on the radial (-X) surface where tangent plane is (Y, Z)!"""
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bm.faces.ensure_lookup_table()
        bm.normal_update()
        uv_layer = bm.loops.layers.uv.active
        samples = []
        for f in bm.faces:
            if not n_filter(f.normal, f.calc_center_median()):
                continue
            for lp in f.loops:
                co = lp.vert.co
                d = (co - target_3d).length
                if d <= radius:
                    uv = lp[uv_layer].uv
                    samples.append((d, co.copy(), Vector((uv.x, 1.0 - uv.y))))
        bm.free()
        if len(samples) < 4:
            return None
        wsum = 0.0
        uv_c = Vector((0.0, 0.0))
        p_c = Vector((0.0, 0.0, 0.0))
        for d, co, uv in samples:
            w = 1.0 / (0.002 + d)
            wsum += w
            uv_c += uv * w
            p_c += co * w
        uv_c /= wsum
        p_c /= wsum
        # Fit d_uv = A * [dy, dz] (on radial -X face, driver-POV SCREEN UP = -Z (toward thumb/knuckles),
        # SCREEN RIGHT = +Y (toward palm/wheel center on Left Hand!))
        syy = syz = szz = 0.0
        suy = suz = svy = svz = 0.0
        for d, co, uv in samples:
            dy = co.y - p_c.y
            dz = co.z - p_c.z
            du = uv.x - uv_c.x
            dv = uv.y - uv_c.y
            syy += dy * dy
            syz += dy * dz
            szz += dz * dz
            suy += du * dy
            suz += du * dz
            svy += dv * dy
            svz += dv * dz
        det = syy * szz - syz * syz
        if abs(det) < 1e-12:
            return None
        du_dy = (szz * suy - syz * suz) / det
        du_dz = (-syz * suy + syy * suz) / det
        dv_dy = (szz * svy - syz * svz) / det
        dv_dz = (-syz * svy + syy * svz) / det

        vec_to_fingers = Vector((-du_dz, -dv_dz))  # SCREEN UP (-Z)
        vec_screen_right = Vector((du_dy, dv_dy))  # SCREEN RIGHT (+Y toward wheel!)
        vec_screen_down = -vec_to_fingers
        det_handed = vec_screen_right.x * vec_screen_down.y - vec_screen_right.y * vec_screen_down.x
        ang_up_deg = math.degrees(math.atan2(vec_to_fingers.x, -vec_to_fingers.y))
        return {
            'uv_img': [round(uv_c.x, 5), round(uv_c.y, 5)],
            'px_2048': [round(uv_c.x * 2048.0, 1), round(uv_c.y * 2048.0, 1)],
            'px_per_cm_x': round(vec_screen_right.length * 20.48, 2),
            'px_per_cm_z': round(vec_to_fingers.length * 20.48, 2),
            'rot_cw_deg': round(ang_up_deg, 2),
            'uv_flipped_x': det_handed < 0.0,
            'sample_count': len(samples),
        }

    landmarks = {
        'dorsal_crest': sample_uv_frame_at(glove_lp, Vector((0.002, -0.015, -0.232)), dorsal_filter, radius=0.018),
        'dorsal_knuckles': sample_uv_frame_at(glove_lp, Vector((0.002, -0.016, -0.275)), dorsal_filter, radius=0.018),
        'cuff_dorsal': sample_uv_frame_at(glove_lp, Vector((0.005, -0.014, -0.115)), cuff_filter, radius=0.018),
        'cockpit_hand_crest': sample_radial_uv_frame(glove_lp, Vector((-0.032, 0.002, -0.205)), cockpit_hand_filter, radius=0.016),
        'cockpit_cuff_crest': sample_radial_uv_frame(glove_lp, Vector((-0.028, 0.006, -0.114)), cockpit_cuff_filter, radius=0.016),
        'pos_ranges': {
            'glove': {'x': [-0.12, 0.12], 'y': [-0.10, 0.10], 'z': [-0.42, -0.04]},
            'sleeve': {'x': [-0.15, 0.15], 'y': [-0.15, 0.15], 'z': [-0.15, 0.43]},
        },
    }

    lm_path = os.path.join(SCRATCH_DIR, "glove_uv_landmarks.json")
    with open(lm_path, 'w', encoding='utf-8') as f:
        json.dump(landmarks, f, indent=2)
    print("[Landmarks]", json.dumps(landmarks, indent=2))


if __name__ == "__main__":
    main()
