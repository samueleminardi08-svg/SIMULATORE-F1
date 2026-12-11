"""
Stage 2 (v2 — Authentic FIA Knitted Nomex Glove Material matching `guanti belli.jpg` & `grandezza mani.jpg`):
Clean 3-island anatomical UV unwrap + Zero-artifact 2K Cycles PBR baking from `Glove_HP` -> `Glove_LP` (2048x2048)
and `Sleeve_HP` -> `Sleeve_LP` (1024x1024).

Material design (matching `guanti belli.jpg` texture/construction in neutral medium-light graphite grey):
  - Pronounced 3D knitted Nomex honeycomb/jersey micro-mesh weave running longitudinally along fingers,
    back of hand, and sleek tapered gauntlet cuff (readable even at cockpit camera distance!).
  - Medium-light neutral graphite grey yarn crests (`#6e7580`) over deep knit pores (`#343940`) for tactile fabric depth
    (ready for future team colorways/liveries).
  - Crisp contrasting dark charcoal-black suede palm & inner-thumb seam lining (matching the black inner edge in
    `guanti belli.jpg`) with subtle micro-silicone motorsport grip print.
  - Crisp external FIA piped stitching along the lateral borders of all 5 fingers & thumb.
  - Strictly matte cloth roughness (`0.88-0.96`) with micro-AO baked into ORM so knit pores stay crisp in cockpit shadow.

Outputs (in F1_ARMS_SCRATCH_DIR):
  - tex/glove_albedo.png, glove_normal.png, glove_orm.png
  - tex/sleeve_albedo.png, sleeve_normal.png, sleeve_orm.png
  - stage2_textured_arm.blend
  - stage2_pbr_dorsal.png, stage2_pbr_palm.png, stage2_pbr_closeup.png, stage2_pbr_arm.png
"""

import math
import os
import bpy
import bmesh
import numpy as np
from mathutils import Vector

DEFAULT_SCRATCH = r"C:\Users\utente\.gemini\antigravity\brain\8bd51a64-f8ce-4f58-bd6f-f5e543ad133e\scratch"
SCRATCH_DIR = os.environ.get("F1_ARMS_SCRATCH_DIR", DEFAULT_SCRATCH)
TEX_DIR = os.path.join(SCRATCH_DIR, "tex")
os.makedirs(TEX_DIR, exist_ok=True)


def select_only(obj):
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def smooth_fingernail_caps_final(obj):
    """Smooth out any remaining fingernail ridge on all 5 gloved fingertips cleanly."""
    fingertips = [
        (Vector((-0.058, 0.042, -0.300)), 0.019),
        (Vector((-0.036, 0.015, -0.369)), 0.020),
        (Vector((-0.002, 0.018, -0.380)), 0.021),
        (Vector((+0.038, 0.038, -0.368)), 0.020),
        (Vector((+0.066, 0.045, -0.339)), 0.019),
    ]
    vg = obj.vertex_groups.new(name="__nail_smooth")
    mesh = obj.data
    for v in mesh.vertices:
        p = v.co
        n = v.normal
        best = 0.0
        for tc, rad in fingertips:
            d = (p - tc).length
            if d < rad and n.y < 0.45:
                w = (1.0 - d / rad) ** 0.65
                if w > best:
                    best = w
        if best > 0.02:
            vg.add([v.index], best, 'REPLACE')
    select_only(obj)
    mod = obj.modifiers.new("SmoothNails", 'SMOOTH')
    mod.factor = 0.55
    mod.iterations = 24
    mod.vertex_group = vg.name
    bpy.ops.object.modifier_apply(modifier=mod.name)
    vg_ref = obj.vertex_groups.get("__nail_smooth")
    if vg_ref is not None:
        obj.vertex_groups.remove(vg_ref)


def unwrap_glove_clean_three_islands(glove_lp):
    """
    Re-unwrap Glove_LP into ONLY 3 clean, large, non-fragmented anatomical islands:
      1. Dorsal (back of hand + back of all 5 fingers)
      2. Palm (palm + inner face of all 5 fingers)
      3. Cuff (clean unwrapped gauntlet cylinder)
    """
    select_only(glove_lp)
    bm = bmesh.new()
    bm.from_mesh(glove_lp.data)
    bm.faces.ensure_lookup_table()
    bm.edges.ensure_lookup_table()
    bm.normal_update()

    face_zone = {}
    for f in bm.faces:
        c = f.calc_center_median()
        if c.z > -0.155:
            face_zone[f] = 'cuff'
        else:
            face_zone[f] = 'dorsal' if f.normal.y <= 0.0 else 'palm'

    for _ in range(8):
        next_zone = {}
        for f in bm.faces:
            if face_zone[f] == 'cuff':
                next_zone[f] = 'cuff'
                continue
            counts = {'dorsal': 0, 'palm': 0}
            counts[face_zone[f]] += 1
            for e in f.edges:
                for nf in e.link_faces:
                    if nf is not f and face_zone[nf] != 'cuff':
                        counts[face_zone[nf]] += 1
            next_zone[f] = 'dorsal' if counts['dorsal'] >= counts['palm'] else 'palm'
        face_zone = next_zone

    visited = set()
    for f in bm.faces:
        if f in visited:
            continue
        ztype = face_zone[f]
        comp = []
        stack = [f]
        visited.add(f)
        while stack:
            cur = stack.pop()
            comp.append(cur)
            for e in cur.edges:
                for nf in e.link_faces:
                    if nf not in visited and face_zone[nf] == ztype:
                        visited.add(nf)
                        stack.append(nf)
        if len(comp) < 80:
            neighbor_counts = {}
            for cf in comp:
                for e in cf.edges:
                    for nf in e.link_faces:
                        nz = face_zone[nf]
                        if nz != ztype:
                            neighbor_counts[nz] = neighbor_counts.get(nz, 0) + 1
            if neighbor_counts:
                best_z = max(neighbor_counts, key=neighbor_counts.get)
                for cf in comp:
                    face_zone[cf] = best_z

    for e in bm.edges:
        e.seam = False
        if len(e.link_faces) == 2:
            z0 = face_zone[e.link_faces[0]]
            z1 = face_zone[e.link_faces[1]]
            if z0 != z1:
                e.seam = True
            elif z0 == 'cuff':
                v0, v1 = e.verts[0].co, e.verts[1].co
                mid = (v0 + v1) * 0.5
                if mid.x > 0.014 and (v0.y - 0.016) * (v1.y - 0.016) <= 0.0:
                    e.seam = True

    bm.to_mesh(glove_lp.data)
    bm.free()

    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.unwrap(method='ANGLE_BASED', margin=0.014)
    bpy.ops.uv.pack_islands(margin=0.014, rotate=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    print("[UV] Glove_LP re-unwrapped cleanly into 3 unified anatomical islands (0 confetti).")


def build_knit_lattice_nodes(nt, coord_x, coord_z, pitch_u=0.00235, pitch_v=0.00265):
    """
    Constructs a true 3D knitted Nomex honeycomb/jersey stitch pattern (matching `guanti belli.jpg`):
      - Longitudinal knit wales along `coord_z` (parallel columns of knit loops running straight down fingers & cuff)
      - Staggered interlocking knit pores (honeycomb / open-jersey texture!)
      - Crisp yarn-crest highlights and recessed knit pores (0..1 height output)
    """
    def math_node(op, a=None, b=None):
        n = nt.nodes.new('ShaderNodeMath')
        n.operation = op
        if isinstance(a, (int, float)):
            n.inputs[0].default_value = a
        elif a is not None:
            nt.links.new(a, n.inputs[0])
        if isinstance(b, (int, float)):
            n.inputs[1].default_value = b
        elif b is not None:
            nt.links.new(b, n.inputs[1])
        return n

    # Phase coordinates: u = 2*pi * x / pitch_u, v = 2*pi * z / pitch_v
    ku = (2.0 * math.pi) / pitch_u
    kv = (2.0 * math.pi) / pitch_v
    u_ph = math_node('MULTIPLY', coord_x, ku)
    v_ph = math_node('MULTIPLY', coord_z, kv)

    # 1) Longitudinal rib wale: cos(u) -> [0..1]
    cos_u = math_node('COSINE', u_ph.outputs['Value'])
    wale_01 = math_node('MULTIPLY_ADD', cos_u.outputs['Value'], 0.5)
    wale_01.inputs[2].default_value = 0.5

    # 2) Interlocking staggered honeycomb/jersey pores using two diagonal waves + horizontal courses:
    #    d1 = cos(u*0.5 + v), d2 = cos(u*0.5 - v) -> creates crisp diamond/honeycomb knitted mesh eyelets!
    u_half = math_node('MULTIPLY', u_ph.outputs['Value'], 0.5)
    sum_uv = math_node('ADD', u_half.outputs['Value'], v_ph.outputs['Value'])
    dif_uv = math_node('SUBTRACT', u_half.outputs['Value'], v_ph.outputs['Value'])
    cos_d1 = math_node('COSINE', sum_uv.outputs['Value'])
    cos_d2 = math_node('COSINE', dif_uv.outputs['Value'])

    # Honeycomb dimple field: 0.5 + 0.5 * cos_d1 * cos_d2 (sharp round/oval knit eyelets at staggered grid!)
    prod_d = math_node('MULTIPLY', cos_d1.outputs['Value'], cos_d2.outputs['Value'])
    honey_raw = math_node('MULTIPLY_ADD', prod_d.outputs['Value'], 0.5)
    honey_raw.inputs[2].default_value = 0.5

    # Shape eyelets so yarn bridges are plump & rounded while pores drop crisply like open-knit Nomex (`guanti belli.jpg`)
    honey_shaped = nt.nodes.new('ShaderNodeMapRange')
    honey_shaped.interpolation_type = 'SMOOTHSTEP'
    honey_shaped.inputs['From Min'].default_value = 0.14
    honey_shaped.inputs['From Max'].default_value = 0.78
    nt.links.new(honey_raw.outputs['Value'], honey_shaped.inputs['Value'])

    # Combine longitudinal knit wales (38%) + staggered jersey/honeycomb knit loops (62%)
    w_part = math_node('MULTIPLY', wale_01.outputs['Value'], 0.36)
    h_part = math_node('MULTIPLY', honey_shaped.outputs['Result'], 0.64)
    knit_base = math_node('ADD', w_part.outputs['Value'], h_part.outputs['Value'])

    # Fine horizontal V-loop yarn stitch modulation (subtle secondary loop along each knit column)
    v_double = math_node('MULTIPLY', v_ph.outputs['Value'], 2.0)
    v_shift = math_node('ADD', v_double.outputs['Value'], cos_u.outputs['Value'])
    cos_vloop = math_node('COSINE', v_shift.outputs['Value'])
    vloop_01 = math_node('MULTIPLY_ADD', cos_vloop.outputs['Value'], 0.08)
    vloop_01.inputs[2].default_value = 0.92

    knit_final = math_node('MULTIPLY', knit_base.outputs['Value'], vloop_01.outputs['Value'])
    return knit_final.outputs['Value']


def mix_rgba(nt, factor, col_a, col_b, blend_type='MIX'):
    """Safe Blender 4/5 ShaderNodeMix(RGBA) helper: explicitly uses Color sockets [6]=A, [7]=B, out[2]=Result."""
    m = nt.nodes.new('ShaderNodeMix')
    m.data_type = 'RGBA'
    m.blend_type = blend_type
    m.clamp_factor = True
    if isinstance(factor, (int, float)):
        m.inputs[0].default_value = float(factor)
    elif factor is not None:
        nt.links.new(factor, m.inputs[0])
    if isinstance(col_a, (tuple, list)):
        m.inputs[6].default_value = col_a
    elif col_a is not None:
        nt.links.new(col_a, m.inputs[6])
    if isinstance(col_b, (tuple, list)):
        m.inputs[7].default_value = col_b
    elif col_b is not None:
        nt.links.new(col_b, m.inputs[7])
    return m.outputs[2]


def mix_float(nt, factor, val_a, val_b):
    """Safe Blender 4/5 ShaderNodeMix(FLOAT) helper: explicitly uses Float sockets [2]=A, [3]=B, out[0]=Result."""
    m = nt.nodes.new('ShaderNodeMix')
    m.data_type = 'FLOAT'
    m.clamp_factor = True
    if isinstance(factor, (int, float)):
        m.inputs[0].default_value = float(factor)
    elif factor is not None:
        nt.links.new(factor, m.inputs[0])
    if isinstance(val_a, (int, float)):
        m.inputs[2].default_value = float(val_a)
    elif val_a is not None:
        nt.links.new(val_a, m.inputs[2])
    if isinstance(val_b, (int, float)):
        m.inputs[3].default_value = float(val_b)
    elif val_b is not None:
        nt.links.new(val_b, m.inputs[3])
    return m.outputs[0]


def build_glove_bake_shader():
    """
    Photoreal FIA Knitted Nomex Racing Glove shader matching `guanti belli.jpg` shape/texture
    in neutral medium-light graphite grey (`grandezza mani.jpg`):
      - Seamless triplanar-cylindrical 3D knitted Nomex honeycomb/jersey mesh across dorsal, fingers, thumb, and cuff
      - Crisp contrasting matte charcoal-black suede palm & inner thumb border (right up to the external piped seam!)
      - Dense tactile micro-silicone grip pattern on palm & inner fingers
      - Crisp external FIA piped seam highlight along lateral digit borders
    """
    mat = bpy.data.materials.new("Glove_HP_BakeMat")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Metallic'].default_value = 0.0
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    texcoord = nt.nodes.new('ShaderNodeTexCoord')
    geom = nt.nodes.new('ShaderNodeNewGeometry')
    sep_pos = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(texcoord.outputs['Object'], sep_pos.inputs['Vector'])

    vec_tr = nt.nodes.new('ShaderNodeVectorTransform')
    vec_tr.vector_type = 'NORMAL'
    vec_tr.convert_from = 'WORLD'
    vec_tr.convert_to = 'OBJECT'
    nt.links.new(geom.outputs['Normal'], vec_tr.inputs['Vector'])
    sep_n = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(vec_tr.outputs['Vector'], sep_n.inputs['Vector'])

    # --- Seamless circumferential knit coordinate `u` + longitudinal `z` ---
    # Blend planar X (on dorsal/palm where |n.y| is high) with planar Y (on lateral finger edges where |n.x| is high)
    # so the knit mesh wraps around every finger & thumb with ZERO stretching or smearing!
    knit_xz = build_knit_lattice_nodes(nt, sep_pos.outputs['X'], sep_pos.outputs['Z'], pitch_u=0.00245, pitch_v=0.00280)
    knit_yz = build_knit_lattice_nodes(nt, sep_pos.outputs['Y'], sep_pos.outputs['Z'], pitch_u=0.00245, pitch_v=0.00280)

    abs_nx = nt.nodes.new('ShaderNodeMath')
    abs_nx.operation = 'ABSOLUTE'
    nt.links.new(sep_n.outputs['X'], abs_nx.inputs[0])

    side_blend = nt.nodes.new('ShaderNodeMapRange')
    side_blend.interpolation_type = 'SMOOTHSTEP'
    side_blend.inputs['From Min'].default_value = 0.42
    side_blend.inputs['From Max'].default_value = 0.78
    nt.links.new(abs_nx.outputs['Value'], side_blend.inputs['Value'])

    knit_height_out = mix_float(nt, side_blend.outputs['Result'], knit_xz, knit_yz)

    # Subtle micro-fiber fuzzy Nomex yarn grain (high-frequency noise)
    yarn_grain = nt.nodes.new('ShaderNodeTexNoise')
    yarn_grain.inputs['Scale'].default_value = 1450.0
    yarn_grain.inputs['Detail'].default_value = 8.0
    yarn_grain.inputs['Roughness'].default_value = 0.78
    nt.links.new(texcoord.outputs['Object'], yarn_grain.inputs['Vector'])

    macro_noise = nt.nodes.new('ShaderNodeTexNoise')
    macro_noise.inputs['Scale'].default_value = 32.0
    macro_noise.inputs['Detail'].default_value = 5.0
    macro_noise.inputs['Roughness'].default_value = 0.60
    nt.links.new(texcoord.outputs['Object'], macro_noise.inputs['Vector'])

    # --- Anatomical Zone Masks ---
    # 1) Contrasting black suede strictly on the TRUE inner palm & inner finger/thumb gripping pads
    #    (keeps dorsal thumb, radial hand edge, and wrist/cuff 100% knitted Nomex just like `guanti belli.jpg`!)
    palm_ny = nt.nodes.new('ShaderNodeMapRange')
    palm_ny.interpolation_type = 'SMOOTHSTEP'
    palm_ny.inputs['From Min'].default_value = 0.34
    palm_ny.inputs['From Max'].default_value = 0.56
    nt.links.new(sep_n.outputs['Y'], palm_ny.inputs['Value'])

    palm_z = nt.nodes.new('ShaderNodeMapRange')
    palm_z.interpolation_type = 'SMOOTHSTEP'
    palm_z.inputs['From Min'].default_value = -0.200
    palm_z.inputs['From Max'].default_value = -0.222
    nt.links.new(sep_pos.outputs['Z'], palm_z.inputs['Value'])

    palm_mask = nt.nodes.new('ShaderNodeMath')
    palm_mask.operation = 'MULTIPLY'
    nt.links.new(palm_ny.outputs['Result'], palm_mask.inputs[0])
    nt.links.new(palm_z.outputs['Result'], palm_mask.inputs[1])

    # 2) Sleek gauntlet cuff slightly finer/tighter rib subtle tone shift (keeps seamless continuous knit!)
    cuff_mask = nt.nodes.new('ShaderNodeMapRange')
    cuff_mask.inputs['From Min'].default_value = -0.158
    cuff_mask.inputs['From Max'].default_value = -0.140
    nt.links.new(sep_pos.outputs['Z'], cuff_mask.inputs['Value'])

    # 3) Velvety suede + fine hexagonal silicone micro-grip on palm & inner fingers
    suede_noise = nt.nodes.new('ShaderNodeTexNoise')
    suede_noise.inputs['Scale'].default_value = 1150.0
    suede_noise.inputs['Detail'].default_value = 8.0
    suede_noise.inputs['Roughness'].default_value = 0.80
    nt.links.new(texcoord.outputs['Object'], suede_noise.inputs['Vector'])

    vor = nt.nodes.new('ShaderNodeTexVoronoi')
    vor.feature = 'F1'
    vor.inputs['Scale'].default_value = 360.0
    vor.inputs['Randomness'].default_value = 0.04
    nt.links.new(texcoord.outputs['Object'], vor.inputs['Vector'])

    sil_dot = nt.nodes.new('ShaderNodeMapRange')
    sil_dot.inputs['From Min'].default_value = 0.35
    sil_dot.inputs['From Max'].default_value = 0.22
    nt.links.new(vor.outputs['Distance'], sil_dot.inputs['Value'])

    sil_z1 = nt.nodes.new('ShaderNodeMapRange')
    sil_z1.inputs['From Min'].default_value = -0.205
    sil_z1.inputs['From Max'].default_value = -0.220
    nt.links.new(sep_pos.outputs['Z'], sil_z1.inputs['Value'])

    sil_z2 = nt.nodes.new('ShaderNodeMapRange')
    sil_z2.inputs['From Min'].default_value = -0.368
    sil_z2.inputs['From Max'].default_value = -0.348
    nt.links.new(sep_pos.outputs['Z'], sil_z2.inputs['Value'])

    sil_zone = nt.nodes.new('ShaderNodeMath')
    sil_zone.operation = 'MULTIPLY'
    nt.links.new(sil_z1.outputs['Result'], sil_zone.inputs[0])
    nt.links.new(sil_z2.outputs['Result'], sil_zone.inputs[1])

    sil_palm = nt.nodes.new('ShaderNodeMath')
    sil_palm.operation = 'MULTIPLY'
    nt.links.new(sil_zone.outputs['Value'], sil_palm.inputs[0])
    nt.links.new(palm_mask.outputs['Value'], sil_palm.inputs[1])

    sil_mask = nt.nodes.new('ShaderNodeMath')
    sil_mask.operation = 'MULTIPLY'
    nt.links.new(sil_palm.outputs['Value'], sil_mask.inputs[0])
    nt.links.new(sil_dot.outputs['Result'], sil_mask.inputs[1])

    # 4) Crisp external FIA piped stitching seam along lateral edges of fingers & thumb
    abs_ny = nt.nodes.new('ShaderNodeMath')
    abs_ny.operation = 'ABSOLUTE'
    nt.links.new(sep_n.outputs['Y'], abs_ny.inputs[0])

    lat_band = nt.nodes.new('ShaderNodeMapRange')
    lat_band.inputs['From Min'].default_value = 0.11
    lat_band.inputs['From Max'].default_value = 0.025
    nt.links.new(abs_ny.outputs['Value'], lat_band.inputs['Value'])

    stitch_wave = nt.nodes.new('ShaderNodeTexWave')
    stitch_wave.wave_type = 'BANDS'
    stitch_wave.bands_direction = 'Z'
    stitch_wave.inputs['Scale'].default_value = 230.0
    nt.links.new(texcoord.outputs['Object'], stitch_wave.inputs['Vector'])

    stitch_dash = nt.nodes.new('ShaderNodeMapRange')
    stitch_dash.inputs['From Min'].default_value = 0.45
    stitch_dash.inputs['From Max'].default_value = 0.72
    nt.links.new(stitch_wave.outputs['Fac'], stitch_dash.inputs['Value'])

    stitch_z = nt.nodes.new('ShaderNodeMapRange')
    stitch_z.inputs['From Min'].default_value = -0.215
    stitch_z.inputs['From Max'].default_value = -0.240
    nt.links.new(sep_pos.outputs['Z'], stitch_z.inputs['Value'])

    stitch_tmp = nt.nodes.new('ShaderNodeMath')
    stitch_tmp.operation = 'MULTIPLY'
    nt.links.new(lat_band.outputs['Result'], stitch_tmp.inputs[0])
    nt.links.new(stitch_dash.outputs['Result'], stitch_tmp.inputs[1])

    stitch_mask = nt.nodes.new('ShaderNodeMath')
    stitch_mask.operation = 'MULTIPLY'
    nt.links.new(stitch_tmp.outputs['Value'], stitch_mask.inputs[0])
    nt.links.new(stitch_z.outputs['Result'], stitch_mask.inputs[1])

    # --- Albedo: Medium-Light Neutral Graphite Grey Knitted Nomex (matching `grandezza mani.jpg` + `guanti belli.jpg`) ---
    # Deep knit pore shadow (linear ~0.032, sRGB ~#32363d) -> Raised knit yarn crest (linear ~0.145, sRGB ~#696f79)
    col_knit = mix_rgba(
        nt,
        knit_height_out,
        (0.032, 0.035, 0.040, 1.0),
        (0.142, 0.149, 0.162, 1.0),
    )

    # Subtle micro-yarn fiber fuzz variation on crests
    col_fuzz = mix_rgba(nt, 0.16, col_knit, yarn_grain.outputs['Color'], blend_type='OVERLAY')

    # Slight sleek tonal continuity on cuff band (keeps unified single-piece knitted look of `guanti belli.jpg`)
    col_cuff = mix_rgba(nt, cuff_mask.outputs['Result'], col_fuzz, (0.88, 0.89, 0.91, 1.0), blend_type='MULTIPLY')

    # Contrasting deep charcoal-black suede palm & inner thumb edge (like `guanti belli.jpg`!)
    col_suede = mix_rgba(
        nt,
        suede_noise.outputs['Fac'],
        (0.014, 0.015, 0.019, 1.0),
        (0.025, 0.027, 0.032, 1.0),
    )
    col_palm = mix_rgba(nt, palm_mask.outputs['Value'], col_cuff, col_suede)

    # Dark rubberized micro-silicone grip print on palm
    col_sil = mix_rgba(nt, sil_mask.outputs['Value'], col_palm, (0.007, 0.008, 0.010, 1.0))

    # Crisp tonal FIA external seam thread
    col_stitch = mix_rgba(nt, stitch_mask.outputs['Value'], col_sil, (0.185, 0.195, 0.212, 1.0))

    col_final = mix_rgba(nt, 0.12, col_stitch, macro_noise.outputs['Color'], blend_type='MULTIPLY')
    nt.links.new(col_final, bsdf.inputs['Base Color'])

    # --- Roughness: strictly matte knitted Nomex [0.88..0.96], satin silicone palm dots [0.68] ---
    r_base = nt.nodes.new('ShaderNodeMapRange')
    r_base.inputs['To Min'].default_value = 0.96
    r_base.inputs['To Max'].default_value = 0.88
    nt.links.new(knit_height_out, r_base.inputs['Value'])

    r_palm_out = mix_float(nt, palm_mask.outputs['Value'], r_base.outputs['Result'], 0.93)
    r_sil_out = mix_float(nt, sil_mask.outputs['Value'], r_palm_out, 0.68)
    nt.links.new(r_sil_out, bsdf.inputs['Roughness'])

    # --- Pronounced Tactile 3D Knitted Normal Map (clearly visible like `guanti belli.jpg`!) ---
    knit_with_grain = nt.nodes.new('ShaderNodeMath')
    knit_with_grain.operation = 'MULTIPLY_ADD'
    knit_with_grain.inputs[1].default_value = 0.14
    nt.links.new(yarn_grain.outputs['Fac'], knit_with_grain.inputs[0])
    nt.links.new(knit_height_out, knit_with_grain.inputs[2])

    bump_fabric_out = mix_float(nt, palm_mask.outputs['Value'], knit_with_grain.outputs['Value'], suede_noise.outputs['Fac'])

    sil_height = nt.nodes.new('ShaderNodeMath')
    sil_height.operation = 'MULTIPLY_ADD'
    sil_height.inputs[1].default_value = 0.65
    nt.links.new(sil_mask.outputs['Value'], sil_height.inputs[0])
    nt.links.new(bump_fabric_out, sil_height.inputs[2])

    total_height = nt.nodes.new('ShaderNodeMath')
    total_height.operation = 'MULTIPLY_ADD'
    total_height.inputs[1].default_value = 0.75
    nt.links.new(stitch_mask.outputs['Value'], total_height.inputs[0])
    nt.links.new(sil_height.outputs['Value'], total_height.inputs[2])

    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.78
    bump.inputs['Distance'].default_value = 0.0018
    nt.links.new(total_height.outputs['Value'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])

    return mat


def build_sleeve_bake_shader():
    """
    Authentic FIA 3-layer matte Nomex racing suit sleeve shader (harmonized neutral charcoal-slate
    with subtle Nomex twill weave and delicate vertical quilting in Normal).
    """
    mat = bpy.data.materials.new("Sleeve_HP_BakeMat")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Metallic'].default_value = 0.0
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    texcoord = nt.nodes.new('ShaderNodeTexCoord')
    sep_pos = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(texcoord.outputs['Object'], sep_pos.inputs['Vector'])

    w1 = nt.nodes.new('ShaderNodeTexWave')
    w1.wave_type = 'BANDS'
    w1.bands_direction = 'DIAGONAL'
    w1.inputs['Scale'].default_value = 360.0
    w1.inputs['Distortion'].default_value = 0.32
    nt.links.new(texcoord.outputs['Object'], w1.inputs['Vector'])

    rot = nt.nodes.new('ShaderNodeVectorRotate')
    rot.rotation_type = 'Y_AXIS'
    rot.inputs['Angle'].default_value = math.pi * 0.5
    nt.links.new(texcoord.outputs['Object'], rot.inputs['Vector'])

    w2 = nt.nodes.new('ShaderNodeTexWave')
    w2.wave_type = 'BANDS'
    w2.bands_direction = 'DIAGONAL'
    w2.inputs['Scale'].default_value = 360.0
    w2.inputs['Distortion'].default_value = 0.32
    nt.links.new(rot.outputs['Vector'], w2.inputs['Vector'])

    weave = nt.nodes.new('ShaderNodeMath')
    weave.operation = 'MULTIPLY'
    nt.links.new(w1.outputs['Fac'], weave.inputs[0])
    nt.links.new(w2.outputs['Fac'], weave.inputs[1])

    quilt_wave = nt.nodes.new('ShaderNodeTexWave')
    quilt_wave.wave_type = 'BANDS'
    quilt_wave.bands_direction = 'X'
    quilt_wave.wave_profile = 'SIN'
    quilt_wave.inputs['Scale'].default_value = 14.0
    quilt_wave.inputs['Distortion'].default_value = 0.12
    nt.links.new(texcoord.outputs['Object'], quilt_wave.inputs['Vector'])

    macro = nt.nodes.new('ShaderNodeTexNoise')
    macro.inputs['Scale'].default_value = 26.0
    macro.inputs['Detail'].default_value = 6.0
    macro.inputs['Roughness'].default_value = 0.65
    nt.links.new(texcoord.outputs['Object'], macro.inputs['Vector'])

    elb1 = nt.nodes.new('ShaderNodeMapRange')
    elb1.inputs['From Min'].default_value = -0.02
    elb1.inputs['From Max'].default_value = 0.02
    nt.links.new(sep_pos.outputs['Z'], elb1.inputs['Value'])

    elb2 = nt.nodes.new('ShaderNodeMapRange')
    elb2.inputs['From Min'].default_value = 0.12
    elb2.inputs['From Max'].default_value = 0.08
    nt.links.new(sep_pos.outputs['Z'], elb2.inputs['Value'])

    elb_mask = nt.nodes.new('ShaderNodeMath')
    elb_mask.operation = 'MULTIPLY'
    nt.links.new(elb1.outputs['Result'], elb_mask.inputs[0])
    nt.links.new(elb2.outputs['Result'], elb_mask.inputs[1])

    # Neutral matte dark charcoal Nomex suit (clean contrast against the medium-light graphite knitted glove!)
    col_weave = mix_rgba(
        nt,
        weave.outputs['Value'],
        (0.032, 0.036, 0.043, 1.0),
        (0.052, 0.058, 0.068, 1.0),
    )
    col_elb = mix_rgba(nt, elb_mask.outputs['Value'], col_weave, (0.024, 0.027, 0.033, 1.0))
    col_macro = mix_rgba(nt, 0.15, col_elb, macro.outputs['Color'], blend_type='MULTIPLY')
    nt.links.new(col_macro, bsdf.inputs['Base Color'])

    r_map = nt.nodes.new('ShaderNodeMapRange')
    r_map.inputs['To Min'].default_value = 0.92
    r_map.inputs['To Max'].default_value = 0.98
    nt.links.new(weave.outputs['Value'], r_map.inputs['Value'])
    nt.links.new(r_map.outputs['Result'], bsdf.inputs['Roughness'])

    h_mix = nt.nodes.new('ShaderNodeMath')
    h_mix.operation = 'MULTIPLY_ADD'
    h_mix.inputs[1].default_value = 0.35
    nt.links.new(quilt_wave.outputs['Fac'], h_mix.inputs[0])
    nt.links.new(weave.outputs['Value'], h_mix.inputs[2])

    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.28
    bump.inputs['Distance'].default_value = 0.0010
    nt.links.new(h_mix.outputs['Value'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])

    return mat


def bake_pass(hp_obj, lp_obj, img_name, size, bake_type, colorspace, cage_extrusion, out_path):
    img = bpy.data.images.new(img_name, width=size, height=size, alpha=False, float_buffer=False)
    img.colorspace_settings.name = colorspace

    mat = lp_obj.data.materials[0]
    nt = mat.node_tree
    tex_node = nt.nodes.get("__BakeTarget")
    if tex_node is None:
        tex_node = nt.nodes.new('ShaderNodeTexImage')
        tex_node.name = "__BakeTarget"
    tex_node.image = img
    nt.nodes.active = tex_node

    bpy.ops.object.select_all(action='DESELECT')
    hp_obj.hide_viewport = False
    hp_obj.hide_render = False
    lp_obj.hide_viewport = False
    lp_obj.hide_render = False
    hp_obj.select_set(True)
    lp_obj.select_set(True)
    bpy.context.view_layer.objects.active = lp_obj

    scene = bpy.context.scene
    scene.render.bake.use_selected_to_active = True
    scene.render.bake.cage_extrusion = cage_extrusion
    scene.render.bake.max_ray_distance = cage_extrusion * 2.5
    scene.render.bake.margin = 16
    scene.render.bake.margin_type = 'ADJACENT_FACES'

    if bake_type == 'DIFFUSE':
        scene.render.bake.use_pass_direct = False
        scene.render.bake.use_pass_indirect = False
        scene.render.bake.use_pass_color = True
        bpy.ops.object.bake(type='DIFFUSE')
    elif bake_type == 'NORMAL':
        scene.render.bake.normal_space = 'TANGENT'
        bpy.ops.object.bake(type='NORMAL')
    elif bake_type == 'ROUGHNESS':
        bpy.ops.object.bake(type='ROUGHNESS')
    elif bake_type == 'AO':
        bpy.ops.object.bake(type='AO')

    img.filepath_raw = out_path
    img.file_format = 'PNG'
    img.save()
    print(f"[Bake] Saved {bake_type:9s} -> {out_path} ({size}x{size})")
    return img


def pack_orm_png(ao_img, rough_img, out_path, size, albedo_img=None):
    ao_px = np.array(ao_img.pixels[:], dtype=np.float32).reshape((size, size, 4))
    rg_px = np.array(rough_img.pixels[:], dtype=np.float32).reshape((size, size, 4))
    ao_ch = np.clip(0.38 + 0.62 * ao_px[:, :, 0], 0.0, 1.0)
    # Enhance micro-AO in knitted pores slightly using albedo luminance variation on the glove
    if albedo_img is not None:
        al_px = np.array(albedo_img.pixels[:], dtype=np.float32).reshape((size, size, 4))
        lum = 0.2126 * al_px[:, :, 0] + 0.7152 * al_px[:, :, 1] + 0.0722 * al_px[:, :, 2]
        micro_ao = np.clip(0.76 + 0.24 * np.clip(lum / 0.48, 0.0, 1.0), 0.72, 1.0)
        ao_ch = np.clip(ao_ch * micro_ao, 0.28, 1.0)

    rg_ch = np.clip(rg_px[:, :, 0], 0.65, 0.99)
    orm = np.zeros((size, size, 4), dtype=np.float32)
    orm[:, :, 0] = ao_ch
    orm[:, :, 1] = rg_ch
    orm[:, :, 2] = 0.0
    orm[:, :, 3] = 1.0

    orm_img = bpy.data.images.new(os.path.basename(out_path), width=size, height=size, alpha=False)
    orm_img.colorspace_settings.name = 'Non-Color'
    orm_img.pixels.foreach_set(orm.ravel())
    orm_img.filepath_raw = out_path
    orm_img.file_format = 'PNG'
    orm_img.save()
    print(f"[Pack ORM] Saved -> {out_path} (AO min={ao_ch.min():.2f}, Rough mean={rg_ch.mean():.2f})")
    return orm_img


def assign_gltf_pbr_material(lp_obj, mat_name, albedo_path, normal_path, orm_path):
    mat = bpy.data.materials.new(mat_name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Metallic'].default_value = 0.0
    if 'Specular IOR Level' in bsdf.inputs:
        bsdf.inputs['Specular IOR Level'].default_value = 0.22
    if 'Sheen Weight' in bsdf.inputs:
        bsdf.inputs['Sheen Weight'].default_value = 0.0
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    img_alb = bpy.data.images.load(albedo_path, check_existing=True)
    img_alb.colorspace_settings.name = 'sRGB'
    img_alb.pack()
    n_alb = nt.nodes.new('ShaderNodeTexImage')
    n_alb.image = img_alb
    nt.links.new(n_alb.outputs['Color'], bsdf.inputs['Base Color'])

    img_nrm = bpy.data.images.load(normal_path, check_existing=True)
    img_nrm.colorspace_settings.name = 'Non-Color'
    img_nrm.pack()
    n_nrm = nt.nodes.new('ShaderNodeTexImage')
    n_nrm.image = img_nrm
    n_nmap = nt.nodes.new('ShaderNodeNormalMap')
    n_nmap.inputs['Strength'].default_value = 1.0
    nt.links.new(n_nrm.outputs['Color'], n_nmap.inputs['Color'])
    nt.links.new(n_nmap.outputs['Normal'], bsdf.inputs['Normal'])

    img_orm = bpy.data.images.load(orm_path, check_existing=True)
    img_orm.colorspace_settings.name = 'Non-Color'
    img_orm.pack()
    n_orm = nt.nodes.new('ShaderNodeTexImage')
    n_orm.image = img_orm
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(n_orm.outputs['Color'], sep.inputs['Color'])
    nt.links.new(sep.outputs['Green'], bsdf.inputs['Roughness'])
    nt.links.new(sep.outputs['Blue'], bsdf.inputs['Metallic'])

    gltf_group = bpy.data.node_groups.get("glTF Material Output")
    if gltf_group is None:
        gltf_group = bpy.data.node_groups.new("glTF Material Output", 'ShaderNodeTree')
        gltf_group.interface.new_socket(name="Occlusion", in_out='INPUT', socket_type='NodeSocketFloat')
    n_gltf = nt.nodes.new('ShaderNodeGroup')
    n_gltf.node_tree = gltf_group
    nt.links.new(sep.outputs['Red'], n_gltf.inputs['Occlusion'])

    lp_obj.data.materials.clear()
    lp_obj.data.materials.append(mat)
    return mat


def render_pbr_previews(glove_lp, sleeve_lp):
    """Render natural daylight-balanced Cycles close-ups comparing against `guanti belli.jpg`."""
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 28
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 1000
    scene.render.resolution_y = 1000
    scene.view_settings.view_transform = 'AgX'

    for o in bpy.data.objects:
        if o.type == 'MESH':
            keep = o in (glove_lp, sleeve_lp)
            o.hide_render = not keep
            o.hide_viewport = not keep

    world = bpy.data.worlds.new("StudioPreviewWorld")
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs['Color'].default_value = (0.10, 0.11, 0.14, 1.0)
        bg.inputs['Strength'].default_value = 0.55
    scene.world = world

    lights = []
    light_specs = [
        ("KeyLight", (0.55, -0.65, 0.45), 22.0, 0.45, (1.0, 0.97, 0.92)),
        ("FillLight", (-0.65, -0.35, -0.15), 9.0, 0.80, (0.85, 0.92, 1.0)),
        ("RimLight", (0.10, +0.75, 0.30), 16.0, 0.50, (1.0, 1.0, 1.0)),
    ]
    for lname, loc, energy, size, col in light_specs:
        ld = bpy.data.lights.new(lname, 'AREA')
        ld.energy = energy
        ld.size = size
        ld.color = col
        lo = bpy.data.objects.new(lname, ld)
        lo.location = Vector(loc)
        lo.rotation_euler = (Vector((0, 0, -0.22)) - lo.location).to_track_quat('-Z', 'Y').to_euler()
        scene.collection.objects.link(lo)
        lights.append((lo, ld))

    cam_d = bpy.data.cameras.new('PBRCam')
    cam_d.lens = 65.0
    cam = bpy.data.objects.new('PBRCam', cam_d)
    scene.collection.objects.link(cam)
    scene.camera = cam

    shots = [
        ("stage2_pbr_dorsal",  (0.03, -0.46, -0.22), (0.00, 0.01, -0.22)),
        ("stage2_pbr_palm",    (-0.04, +0.46, -0.24), (0.00, 0.02, -0.24)),
        ("stage2_pbr_closeup", (-0.12, -0.24, -0.24), (-0.01, 0.01, -0.25)),
        ("stage2_pbr_arm",     (0.32, -0.92, -0.02), (0.00, 0.02, -0.02)),
    ]
    for sname, loc, tgt in shots:
        cam.location = Vector(loc)
        cam.rotation_euler = (Vector(tgt) - cam.location).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = os.path.join(SCRATCH_DIR, f"{sname}.png")
        bpy.ops.render.render(write_still=True)

    bpy.data.objects.remove(cam, do_unlink=True)
    bpy.data.cameras.remove(cam_d)
    for lo, ld in lights:
        bpy.data.objects.remove(lo, do_unlink=True)
        bpy.data.lights.remove(ld)


def main():
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'

    glove_hp = bpy.data.objects['Glove_HP']
    glove_lp = bpy.data.objects['Glove_LP']
    sleeve_hp = bpy.data.objects['Sleeve_HP']
    sleeve_lp = bpy.data.objects['Sleeve_LP']

    print("[Stage 2 v2] Final fingertip cap smooth & 3-island clean UV unwrap...")
    smooth_fingernail_caps_final(glove_hp)
    smooth_fingernail_caps_final(glove_lp)
    unwrap_glove_clean_three_islands(glove_lp)

    g_mat = build_glove_bake_shader()
    glove_hp.data.materials.clear()
    glove_hp.data.materials.append(g_mat)

    s_mat = build_sleeve_bake_shader()
    sleeve_hp.data.materials.clear()
    sleeve_hp.data.materials.append(s_mat)

    for lp_obj, mname in [(glove_lp, "TmpGloveBake"), (sleeve_lp, "TmpSleeveBake")]:
        tm = bpy.data.materials.new(mname)
        tm.use_nodes = True
        lp_obj.data.materials.clear()
        lp_obj.data.materials.append(tm)

    for o in bpy.data.objects:
        if o.type == 'MESH':
            o.hide_render = True

    print("[Stage 2 v2] Baking Glove 2048x2048 knitted Nomex PBR maps (2.2mm ray cage)...")
    g_alb_p = os.path.join(TEX_DIR, "glove_albedo.png")
    g_nrm_p = os.path.join(TEX_DIR, "glove_normal.png")
    g_rgh_p = os.path.join(TEX_DIR, "glove_roughness.png")
    g_ao_p  = os.path.join(TEX_DIR, "glove_ao.png")
    g_orm_p = os.path.join(TEX_DIR, "glove_orm.png")

    scene.cycles.samples = 12
    g_alb = bake_pass(glove_hp, glove_lp, "Glove_Albedo", 2048, 'DIFFUSE', 'sRGB', 0.0022, g_alb_p)
    g_nrm = bake_pass(glove_hp, glove_lp, "Glove_Normal", 2048, 'NORMAL', 'Non-Color', 0.0022, g_nrm_p)
    g_rgh = bake_pass(glove_hp, glove_lp, "Glove_Rough", 2048, 'ROUGHNESS', 'Non-Color', 0.0022, g_rgh_p)
    scene.cycles.samples = 16
    g_ao = bake_pass(glove_hp, glove_lp, "Glove_AO", 2048, 'AO', 'Non-Color', 0.0022, g_ao_p)
    pack_orm_png(g_ao, g_rgh, g_orm_p, 2048, albedo_img=g_alb)

    print("[Stage 2 v2] Baking Sleeve 1024x1024 Nomex PBR maps...")
    s_alb_p = os.path.join(TEX_DIR, "sleeve_albedo.png")
    s_nrm_p = os.path.join(TEX_DIR, "sleeve_normal.png")
    s_rgh_p = os.path.join(TEX_DIR, "sleeve_roughness.png")
    s_ao_p  = os.path.join(TEX_DIR, "sleeve_ao.png")
    s_orm_p = os.path.join(TEX_DIR, "sleeve_orm.png")

    scene.cycles.samples = 12
    bake_pass(sleeve_hp, sleeve_lp, "Sleeve_Albedo", 1024, 'DIFFUSE', 'sRGB', 0.0040, s_alb_p)
    bake_pass(sleeve_hp, sleeve_lp, "Sleeve_Normal", 1024, 'NORMAL', 'Non-Color', 0.0040, s_nrm_p)
    s_rgh = bake_pass(sleeve_hp, sleeve_lp, "Sleeve_Rough", 1024, 'ROUGHNESS', 'Non-Color', 0.0040, s_rgh_p)
    scene.cycles.samples = 16
    s_ao = bake_pass(sleeve_hp, sleeve_lp, "Sleeve_AO", 1024, 'AO', 'Non-Color', 0.0040, s_ao_p)
    pack_orm_png(s_ao, s_rgh, s_orm_p, 1024)

    print("[Stage 2 v2] Assigning packed glTF PBR materials...")
    assign_gltf_pbr_material(glove_lp, "F1Glove_PBR", g_alb_p, g_nrm_p, g_orm_p)
    assign_gltf_pbr_material(sleeve_lp, "F1Sleeve_PBR", s_alb_p, s_nrm_p, s_orm_p)

    # Remove high-poly objects so stage2 blend is lightweight & clean for Stage 3
    for rm_name in ('Glove_HP', 'Sleeve_HP', 'Arm'):
        obj = bpy.data.objects.get(rm_name)
        if obj:
            bpy.data.objects.remove(obj, do_unlink=True)

    print("[Stage 2 v2] Rendering Cycles PBR verification previews...")
    render_pbr_previews(glove_lp, sleeve_lp)

    out_blend = os.path.join(SCRATCH_DIR, "stage2_textured_arm.blend")
    bpy.ops.wm.save_as_mainfile(filepath=out_blend)
    print(f"[Stage 2 v2] Saved: {out_blend}")


if __name__ == "__main__":
    main()
