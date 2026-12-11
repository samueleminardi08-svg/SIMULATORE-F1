"""
Genera in Blender headless 4 strutture modulari imponenti ad alta fedelta da simulatore per i 24 circuiti F1 2026:
1. grandstand_main.glb   (16m x 20m x 18m): tribuna coperta a 2 livelli con gradoni 3D reali,
   scale d'accesso, parapetti, balconata VIP vetrata, tralicci reticolari e fondazione -14m.
2. grandstand_open.glb   (16m x 18m x 14m): grande gradinata scoperta ad alta pendenza (gradoni 3D reali),
   impalcatura tubolare posteriore, fascia sponsor frontale, corrimano e fondazione -14m.
3. grandstand_street.glb (16m x 13m x 11.5m): tribuna modulare urbana stile Monaco / Baku / Singapore
   su telaio compatto con tettoia leggera, gradoni 3D, parapetti e fondazione -12m.
4. sponsor_bridge.glb    (22.4m span x 3.2m x 9.6m): ponte/portale sponsor F1 ad arco reticolare
   con tralicci acciaio, piloni con basamento -10m e doppia fascia sponsor ad alta risoluzione.

Ogni mesh ha centro X/Z a 0, base marciapiede a Y = 0 (con gonna di fondazione sotto 0 per pendii) e fronte verso +Z (glTF +Y up).
"""

import math
import os
import bpy
import bmesh
import mathutils

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT_DIR = os.path.join(ROOT, "scripts", "blender", "_tmp_structures")
TEX_TMP = os.path.join(ROOT, "scripts", "blender", "_tmp_tex")

CONCRETE_TEX = os.path.join(ROOT, "SPALTI", "Concrete", "Concrete_3k_diff.jpg")
METAL_TEX = os.path.join(ROOT, "SPALTI", "Free Grandstand_Textures", "metal_rust_diff_2k.jpg")
ROOF_TEX = os.path.join(ROOT, "SPALTI", "Free Grandstand_Textures", "corrugated_iron_02_diff_2k.jpg")
CROWD_TEX = os.path.join(TEX_TMP, "crowd_packed.png")
SPONSOR_TEX = os.path.join(TEX_TMP, "sponsor_fascia.png")
BRIDGE_TEX = os.path.join(TEX_TMP, "bridge_pirelli.png")

os.makedirs(OUT_DIR, exist_ok=True)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_pbr_mat(name, base_color=(0.5, 0.5, 0.5, 1.0), roughness=0.75, metallic=0.05, tex_path=None, alpha=1.0, emissive_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = base_color
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic

    if alpha < 1.0 and "Alpha" in bsdf.inputs:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.blend_method = "BLEND"

    if tex_path and os.path.exists(tex_path):
        img = bpy.data.images.load(tex_path, check_existing=True)
        tex_node = nt.nodes.new("ShaderNodeTexImage")
        tex_node.image = img
        nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
        if emissive_strength > 0.0 and "Emission Color" in bsdf.inputs:
            nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Emission Color"])
            bsdf.inputs["Emission Strength"].default_value = emissive_strength

    return mat


def add_box(bm, cx, cy, cz, sx, sy, sz, mat_idx=0, rot_x=0.0, rot_y=0.0, rot_z=0.0, uv_tile=1.0):
    mat = (
        mathutils.Matrix.Translation((cx, cy, cz))
        @ mathutils.Euler((rot_x, rot_y, rot_z), "XYZ").to_matrix().to_4x4()
        @ mathutils.Matrix.Diagonal((sx, sy, sz, 1.0))
    )
    res = bmesh.ops.create_cube(bm, size=1.0, matrix=mat)
    uv_layer = bm.loops.layers.uv.verify()
    faces = set()
    for v in res["verts"]:
        for f in v.link_faces:
            faces.add(f)
    for f in faces:
        f.material_index = mat_idx
        for loop in f.loops:
            co = loop.vert.co
            n = f.normal
            if abs(n.z) > 0.7:
                loop[uv_layer].uv = (co.x * 0.15 * uv_tile, co.y * 0.15 * uv_tile)
            elif abs(n.x) > 0.7:
                loop[uv_layer].uv = (co.y * 0.15 * uv_tile, co.z * 0.15 * uv_tile)
            else:
                loop[uv_layer].uv = (co.x * 0.15 * uv_tile, co.z * 0.15 * uv_tile)
    return list(faces)


def add_uv_panel(bm, cx, cy, cz, width_x, height_z, yaw_z=0.0, tilt_x=0.0, mat_idx=0, u_scale=1.0, v_scale=1.0):
    hx = width_x * 0.5
    hz = height_z * 0.5
    local_pts = [
        mathutils.Vector((-hx, 0.0, -hz)),
        mathutils.Vector((hx, 0.0, -hz)),
        mathutils.Vector((hx, 0.0, hz)),
        mathutils.Vector((-hx, 0.0, hz)),
    ]
    xf = (
        mathutils.Matrix.Translation((cx, cy, cz))
        @ mathutils.Euler((tilt_x, 0.0, yaw_z), "XYZ").to_matrix().to_4x4()
    )
    verts = [bm.verts.new(xf @ p) for p in local_pts]
    face = bm.faces.new(verts)
    face.material_index = mat_idx
    uv_layer = bm.loops.layers.uv.verify()
    uvs = [(0.0, 0.0), (u_scale, 0.0), (u_scale, v_scale), (0.0, v_scale)]
    for loop, uv in zip(face.loops, uvs):
        loop[uv_layer].uv = uv
    return face


def build_tiered_crowd_slope(bm, width_x, y_front, y_back, z_bottom, z_top, rows, crowd_mat_idx, step_mat_idx, rail_mat_idx=None):
    """
    Costruisce gradoni 3D reali (risers e pedate) con strip di spettatori mappati per fila + corridoi scale centrali/laterali.
    """
    depth = y_back - y_front
    rise = z_top - z_bottom
    uv_layer = bm.loops.layers.uv.verify()

    # Gradoni 3D fisici raggruppati in 8-12 livelli per rilievo reale senza esplosione poligonale
    tier_count = max(6, min(12, rows // 2))
    step_d = depth / tier_count
    step_h = rise / tier_count
    hx = (width_x - 0.3) * 0.5

    for t in range(tier_count):
        y0 = y_front + t * step_d
        y1 = y0 + step_d
        zt = z_bottom + (t + 1) * step_h
        zb = max(z_bottom - 0.4, zt - step_h * 1.45)
        add_box(bm, 0.0, 0.5 * (y0 + y1), 0.5 * (zb + zt), width_x - 0.16, step_d + 0.04, zt - zb, mat_idx=step_mat_idx)

        # Quad spettatori sulla seduta/schienale inclinato sopra ogni gradone
        p0 = mathutils.Vector((-hx, y0 + 0.04, zt - step_h * 0.35))
        p1 = mathutils.Vector((hx, y0 + 0.04, zt - step_h * 0.35))
        p2 = mathutils.Vector((hx, y1 - 0.02, zt + 0.32))
        p3 = mathutils.Vector((-hx, y1 - 0.02, zt + 0.32))
        verts = [bm.verts.new(p) for p in (p0, p1, p2, p3)]
        face = bm.faces.new(verts)
        face.material_index = crowd_mat_idx
        u_rep = max(1.0, round(width_x / 8.0))
        v0 = (t / tier_count) * 2.0
        v1 = ((t + 1) / tier_count) * 2.0
        for loop, uv in zip(face.loops, [(0.0, v0), (u_rep, v0), (u_rep, v1), (0.0, v1)]):
            loop[uv_layer].uv = uv

    # Corrimano laterali e scalette d'accesso in acciaio
    if rail_mat_idx is not None:
        mid_y = 0.5 * (y_front + y_back)
        mid_z = 0.5 * (z_bottom + z_top) + 0.72
        slope_len = math.hypot(depth, rise)
        slope_ang = math.atan2(rise, depth)
        for sx in (-hx + 0.1, hx - 0.1):
            add_box(bm, sx, mid_y, mid_z, 0.08, slope_len, 0.08, mat_idx=rail_mat_idx, rot_x=slope_ang)
            add_box(bm, sx, y_front + 0.12, z_bottom + 0.45, 0.08, 0.08, 0.9, mat_idx=rail_mat_idx)
            add_box(bm, sx, y_back - 0.12, z_top + 0.45, 0.08, 0.08, 0.9, mat_idx=rail_mat_idx)


def finalize_and_export(out_glb):
    bpy.ops.object.select_all(action="DESELECT")
    for o in bpy.data.objects:
        if o.type == "MESH":
            o.select_set(True)
            bpy.context.view_layer.objects.active = o
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        export_format="GLB",
        use_selection=False,
        export_apply=True,
        export_materials="EXPORT",
        export_yup=True,
    )
    print("Exported:", out_glb)


def build_grandstand_main():
    reset_scene()
    W = 16.0
    D = 20.0
    y_front = -D * 0.5
    y_back = D * 0.5

    mat_concrete = make_pbr_mat("Concrete", (0.50, 0.52, 0.55, 1.0), 0.86, 0.04, CONCRETE_TEX)
    mat_steel = make_pbr_mat("Steel", (0.14, 0.17, 0.22, 1.0), 0.44, 0.72, METAL_TEX)
    mat_roof = make_pbr_mat("Roof", (0.84, 0.87, 0.91, 1.0), 0.42, 0.28, ROOF_TEX)
    mat_crowd = make_pbr_mat("Crowd_Seats", (0.95, 0.95, 0.95, 1.0), 0.82, 0.02, CROWD_TEX)
    mat_sponsor = make_pbr_mat("Sponsor_Fascia", (0.95, 0.95, 0.95, 1.0), 0.44, 0.06, SPONSOR_TEX, emissive_strength=0.18)
    mat_glass = make_pbr_mat("VIP_Glass", (0.12, 0.24, 0.36, 1.0), 0.10, 0.45, None, alpha=0.72)

    mesh = bpy.data.meshes.new("GrandstandMainMesh")
    obj = bpy.data.objects.new("GrandstandMain", mesh)
    bpy.context.collection.objects.link(obj)
    for m in (mat_concrete, mat_steel, mat_roof, mat_crowd, mat_sponsor, mat_glass):
        obj.data.materials.append(m)

    bm = bmesh.new()

    # 1. Basamento inferiore + gonna di fondazione profonda (-14m per ancoraggio sicuro su colline)
    add_box(bm, 0.0, 0.0, -6.2, W, D, 15.6, mat_idx=0)
    add_box(bm, 0.0, y_front + 0.28, 2.0, W, 0.56, 0.9, mat_idx=0)
    add_uv_panel(bm, 0.0, y_front - 0.02, 1.25, W, 1.2, mat_idx=4, u_scale=1.0, v_scale=1.0)

    # 2. Livello 1 (basso): gradoni 3D + folla
    build_tiered_crowd_slope(bm, W, y_front + 0.55, 0.6, 2.0, 7.3, 14, crowd_mat_idx=3, step_mat_idx=0, rail_mat_idx=1)

    # 3. Fascia VIP / Hospitality intermedia con montanti vetrati
    add_box(bm, 0.0, 4.6, 8.8, W - 0.1, 8.8, 2.8, mat_idx=0)
    add_uv_panel(bm, 0.0, -0.05, 8.75, W - 0.3, 2.25, mat_idx=5, u_scale=2.0, v_scale=1.0)
    for mx in (-W * 0.48, -W * 0.24, 0.0, W * 0.24, W * 0.48):
        add_box(bm, mx, -0.04, 8.75, 0.22, 0.24, 2.5, mat_idx=1)
    add_uv_panel(bm, 0.0, -0.35, 7.45, W, 1.05, mat_idx=4, u_scale=1.0, v_scale=1.0)

    # 4. Livello 2 (superiore a sbalzo)
    add_box(bm, 0.0, 3.2, 10.0, W, 12.8, 0.55, mat_idx=1)
    build_tiered_crowd_slope(bm, W, -3.0, y_back - 0.5, 10.35, 15.6, 16, crowd_mat_idx=3, step_mat_idx=0, rail_mat_idx=1)
    add_uv_panel(bm, 0.0, -3.26, 10.05, W, 0.95, mat_idx=4, u_scale=1.0, v_scale=1.0)

    # 5. Parete posteriore + pilastri + capriate reticolari
    add_box(bm, 0.0, y_back - 0.25, 8.8, W, 0.5, 17.6, mat_idx=0)
    for px in (-W * 0.46, 0.0, W * 0.46):
        add_box(bm, px, y_back - 0.6, 9.0, 0.65, 0.85, 18.0, mat_idx=1)
        add_box(bm, px, 1.0, 17.85, 0.48, 18.8, 0.68, mat_idx=1, rot_x=0.05)
        add_box(bm, px, 4.5, 16.5, 0.32, 10.5, 0.32, mat_idx=1, rot_x=0.28)
    # Travetti trasversali sotto tettoia
    for ty in (-6.5, -1.5, 3.5, 7.5):
        add_box(bm, 0.0, ty, 17.6 - ty * 0.04, W - 0.2, 0.28, 0.36, mat_idx=1)

    # 6. Tettoia a sbalzo + fascia sponsor alta
    add_box(bm, 0.0, 0.8, 18.25, W + 0.3, 19.4, 0.42, mat_idx=2, rot_x=0.04)
    add_uv_panel(bm, 0.0, -8.95, 17.68, W + 0.3, 1.15, mat_idx=4, u_scale=1.0, v_scale=1.0)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    finalize_and_export(os.path.join(OUT_DIR, "grandstand_main_raw.glb"))


def build_grandstand_open():
    reset_scene()
    W = 16.0
    D = 18.0
    y_front = -D * 0.5
    y_back = D * 0.5

    mat_concrete = make_pbr_mat("Concrete", (0.46, 0.48, 0.51, 1.0), 0.88, 0.04, CONCRETE_TEX)
    mat_steel = make_pbr_mat("Steel_Scaffold", (0.18, 0.21, 0.26, 1.0), 0.52, 0.68, METAL_TEX)
    mat_crowd = make_pbr_mat("Crowd_Seats", (0.95, 0.95, 0.95, 1.0), 0.84, 0.02, CROWD_TEX)
    mat_sponsor = make_pbr_mat("Sponsor_Fascia", (0.95, 0.95, 0.95, 1.0), 0.44, 0.06, SPONSOR_TEX, emissive_strength=0.18)

    mesh = bpy.data.meshes.new("GrandstandOpenMesh")
    obj = bpy.data.objects.new("GrandstandOpen", mesh)
    bpy.context.collection.objects.link(obj)
    for m in (mat_concrete, mat_steel, mat_crowd, mat_sponsor):
        obj.data.materials.append(m)

    bm = bmesh.new()

    # Basamento / gonna fondazione (-14m per colline) + muretto frontale
    add_box(bm, 0.0, 0.0, -6.9, W, D, 14.2, mat_idx=0)
    add_box(bm, 0.0, y_front + 0.35, 1.3, W, 0.7, 2.6, mat_idx=0)
    add_uv_panel(bm, 0.0, y_front - 0.02, 1.4, W, 1.35, mat_idx=3, u_scale=1.0, v_scale=1.0)

    # Gradinata 3D alta 14m
    build_tiered_crowd_slope(bm, W, y_front + 0.7, y_back - 0.4, 2.5, 13.8, 22, crowd_mat_idx=2, step_mat_idx=1, rail_mat_idx=1)

    # Tralicci posteriori in impalcatura metallica
    add_box(bm, 0.0, y_back - 0.2, 7.0, W, 0.35, 14.0, mat_idx=1)
    for px in (-W * 0.46, -W * 0.16, W * 0.16, W * 0.46):
        add_box(bm, px, y_back - 0.5, 7.0, 0.42, 0.6, 14.0, mat_idx=1)
        add_box(bm, px, 2.5, 3.0, 0.32, 10.0, 0.32, mat_idx=1)
    # Parapetto superiore
    add_box(bm, 0.0, y_back - 0.3, 14.35, W, 0.22, 1.05, mat_idx=1)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    finalize_and_export(os.path.join(OUT_DIR, "grandstand_open_raw.glb"))


def build_grandstand_street():
    reset_scene()
    W = 16.0
    D = 13.5
    y_front = -D * 0.5
    y_back = D * 0.5

    mat_concrete = make_pbr_mat("Concrete", (0.48, 0.50, 0.54, 1.0), 0.86, 0.04, CONCRETE_TEX)
    mat_steel = make_pbr_mat("Steel_Frame", (0.15, 0.18, 0.23, 1.0), 0.46, 0.72, METAL_TEX)
    mat_roof = make_pbr_mat("Canopy_White", (0.90, 0.92, 0.95, 1.0), 0.38, 0.12, ROOF_TEX)
    mat_crowd = make_pbr_mat("Crowd_Seats", (0.95, 0.95, 0.95, 1.0), 0.84, 0.02, CROWD_TEX)
    mat_sponsor = make_pbr_mat("Sponsor_Fascia", (0.95, 0.95, 0.95, 1.0), 0.44, 0.06, SPONSOR_TEX, emissive_strength=0.18)

    mesh = bpy.data.meshes.new("GrandstandStreetMesh")
    obj = bpy.data.objects.new("GrandstandStreet", mesh)
    bpy.context.collection.objects.link(obj)
    for m in (mat_concrete, mat_steel, mat_roof, mat_crowd, mat_sponsor):
        obj.data.materials.append(m)

    bm = bmesh.new()

    # Impalcatura e fondazione compatta -12m (ideale per marciapiedi stretti di Monaco/Baku/Singapore)
    add_box(bm, 0.0, 0.0, -5.8, W, D, 12.2, mat_idx=0)
    add_box(bm, 0.0, y_front + 0.25, 0.9, W, 0.45, 1.8, mat_idx=1)
    add_uv_panel(bm, 0.0, y_front - 0.02, 1.05, W, 1.05, mat_idx=4, u_scale=1.0, v_scale=1.0)

    # Gradinata urbana compatta 14 file
    build_tiered_crowd_slope(bm, W, y_front + 0.5, y_back - 0.4, 1.75, 8.6, 14, crowd_mat_idx=3, step_mat_idx=1, rail_mat_idx=1)

    # Montanti e tettoia leggera stile GP cittadino
    for px in (-W * 0.47, 0.0, W * 0.47):
        add_box(bm, px, y_back - 0.35, 6.2, 0.38, 0.45, 12.4, mat_idx=1)
        add_box(bm, px, 0.4, 11.4, 0.30, 12.8, 0.38, mat_idx=1, rot_x=0.05)
    add_box(bm, 0.0, 0.3, 11.75, W + 0.2, 13.4, 0.26, mat_idx=2, rot_x=0.04)
    add_uv_panel(bm, 0.0, -6.42, 11.28, W + 0.2, 0.95, mat_idx=4, u_scale=1.0, v_scale=1.0)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    finalize_and_export(os.path.join(OUT_DIR, "grandstand_street_raw.glb"))


def build_sponsor_bridge():
    reset_scene()
    SPAN = 22.4
    mat_steel = make_pbr_mat("Steel_Truss", (0.14, 0.16, 0.20, 1.0), 0.46, 0.70, METAL_TEX)
    mat_bridge = make_pbr_mat("Bridge_Banner", (0.98, 0.98, 0.98, 1.0), 0.40, 0.06, BRIDGE_TEX, emissive_strength=0.24)
    mat_concrete = make_pbr_mat("Concrete_Pier", (0.48, 0.50, 0.54, 1.0), 0.86, 0.04, CONCRETE_TEX)

    mesh = bpy.data.meshes.new("SponsorBridgeMesh")
    obj = bpy.data.objects.new("SponsorBridge", mesh)
    bpy.context.collection.objects.link(obj)
    for m in (mat_steel, mat_bridge, mat_concrete):
        obj.data.materials.append(m)

    bm = bmesh.new()

    # Piloni laterali reticolari con zoccolo in cemento esteso fino a -10m per pendii
    for sx in (-1.0, 1.0):
        px = sx * (SPAN * 0.5)
        add_box(bm, px, 0.0, -4.5, 1.8, 3.0, 10.2, mat_idx=2)
        for dy in (-0.85, 0.85):
            add_box(bm, px, dy, 4.8, 0.52, 0.52, 9.6, mat_idx=0)
        # Controventi orizzontali
        for hz in (2.2, 4.8, 7.2):
            add_box(bm, px, 0.0, hz, 0.42, 2.0, 0.34, mat_idx=0)

    # Trave reticolare superiore + passerella pedonale + pannelli Pirelli frontale e posteriore
    add_box(bm, 0.0, 0.0, 7.05, SPAN + 1.2, 2.5, 0.42, mat_idx=0)
    add_box(bm, 0.0, 0.0, 9.35, SPAN + 1.2, 2.5, 0.42, mat_idx=0)
    add_box(bm, 0.0, 0.0, 8.2, SPAN + 1.0, 2.35, 2.3, mat_idx=1)
    for tx in range(-10, 11, 2):
        add_box(bm, float(tx), -1.18, 8.2, 0.22, 0.22, 2.35, mat_idx=0)
        add_box(bm, float(tx), 1.18, 8.2, 0.22, 0.22, 2.35, mat_idx=0)

    add_uv_panel(bm, 0.0, -1.26, 8.2, SPAN + 1.0, 2.45, yaw_z=0.0, mat_idx=1, u_scale=1.0, v_scale=1.0)
    add_uv_panel(bm, 0.0, 1.26, 8.2, SPAN + 1.0, 2.45, yaw_z=math.pi, mat_idx=1, u_scale=1.0, v_scale=1.0)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    finalize_and_export(os.path.join(OUT_DIR, "sponsor_bridge_raw.glb"))


if __name__ == "__main__":
    build_grandstand_main()
    build_grandstand_open()
    build_grandstand_street()
    build_sponsor_bridge()
