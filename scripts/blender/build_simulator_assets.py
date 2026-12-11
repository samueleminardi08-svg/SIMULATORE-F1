"""
Genera in Blender headless tutti gli asset PBR di qualita simulatore per le 24 piste F1 2026:
- Alberi LOD1 volumetrici PBR (0 coni, 0 dodecaedri): fir_tree_lod1, pine_tree_lod1,
  deciduous_tree_lod1, palm_tree_lod1, mediterranean_cypress.
- Kit Architettonico Regionale PBR (con fondazione -14m per pendii): bld_riviera_a, bld_riviera_b,
  bld_modern_tower_a, bld_modern_tower_b, bld_historic_euro, bld_chalet_alpine, bld_vegas_resort,
  paddock_hospitality.
- Arredo Pista FIA & Marine: tecpro_barrier, tire_barrier, marshal_post, tv_camera_tower, yacht_luxury.
"""

import math
import os
import random
import bpy
import bmesh
import mathutils
from mathutils import Vector, Euler

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
NATURE_DIR = os.path.join(ROOT, "public", "assets", "3d", "models", "nature")
OPT_DIR = os.path.join(ROOT, "public", "assets", "3d", "models", "optional")
TMP_TEX = os.path.join(ROOT, "scripts", "blender", "_tmp_sim_tex")
TMP_RAW = os.path.join(ROOT, "scripts", "blender", "_tmp_sim_raw")

os.makedirs(TMP_RAW, exist_ok=True)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, base_color=(0.7, 0.7, 0.7, 1.0), roughness=0.7, metallic=0.05, tex_path=None, emissive_tex=None, emissive_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = base_color
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if tex_path and os.path.exists(tex_path):
        img = bpy.data.images.load(tex_path, check_existing=True)
        tex_node = nt.nodes.new("ShaderNodeTexImage")
        tex_node.image = img
        nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
        if emissive_strength > 0.0 and not emissive_tex and "Emission Color" in bsdf.inputs:
            nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Emission Color"])
            bsdf.inputs["Emission Strength"].default_value = emissive_strength
    if emissive_tex and os.path.exists(emissive_tex) and "Emission Color" in bsdf.inputs:
        e_img = bpy.data.images.load(emissive_tex, check_existing=True)
        e_node = nt.nodes.new("ShaderNodeTexImage")
        e_node.image = e_img
        nt.links.new(e_node.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emissive_strength
    return mat


def box_uv(bm, cx, cy, cz, sx, sy, sz, mat_idx=0, rx=0.0, ry=0.0, rz=0.0, uv_scale=(1.0, 1.0), box_project=False):
    mat = (
        mathutils.Matrix.Translation((cx, cy, cz))
        @ Euler((rx, ry, rz), "XYZ").to_matrix().to_4x4()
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
        if box_project:
            for loop in f.loops:
                co = loop.vert.co
                n = f.normal
                if abs(n.z) > 0.7:
                    loop[uv_layer].uv = (co.x * uv_scale[0], co.y * uv_scale[1])
                elif abs(n.x) > 0.7:
                    loop[uv_layer].uv = (co.y * uv_scale[0], co.z * uv_scale[1])
                else:
                    loop[uv_layer].uv = (co.x * uv_scale[0], co.z * uv_scale[1])
        else:
            # Map each face cleanly [0..uv_scale[0]] x [0..uv_scale[1]]
            pts = [l.vert.co for l in f.loops]
            n = f.normal
            if abs(n.z) > 0.7:
                xs = [p.x for p in pts]
                ys = [p.y for p in pts]
                dx = max(1e-4, max(xs) - min(xs))
                dy = max(1e-4, max(ys) - min(ys))
                for l in f.loops:
                    l[uv_layer].uv = (((l.vert.co.x - min(xs)) / dx) * uv_scale[0], ((l.vert.co.y - min(ys)) / dy) * uv_scale[1])
            elif abs(n.x) > 0.7:
                ys = [p.y for p in pts]
                zs = [p.z for p in pts]
                dy = max(1e-4, max(ys) - min(ys))
                dz = max(1e-4, max(zs) - min(zs))
                for l in f.loops:
                    l[uv_layer].uv = (((l.vert.co.y - min(ys)) / dy) * uv_scale[0], ((l.vert.co.z - min(zs)) / dz) * uv_scale[1])
            else:
                xs = [p.x for p in pts]
                zs = [p.z for p in pts]
                dx = max(1e-4, max(xs) - min(xs))
                dz = max(1e-4, max(zs) - min(zs))
                for l in f.loops:
                    l[uv_layer].uv = (((l.vert.co.x - min(xs)) / dx) * uv_scale[0], ((l.vert.co.z - min(zs)) / dz) * uv_scale[1])
    return list(faces)


def add_cylinder(bm, cx, cy, cz, r1, r2, depth, segs=10, mat_idx=0, rx=0.0, ry=0.0, rz=0.0):
    mat = (
        mathutils.Matrix.Translation((cx, cy, cz))
        @ Euler((rx, ry, rz), "XYZ").to_matrix().to_4x4()
    )
    res = bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth, matrix=mat
    )
    uv_layer = bm.loops.layers.uv.verify()
    faces = set()
    for v in res["verts"]:
        for f in v.link_faces:
            faces.add(f)
    for f in faces:
        f.material_index = mat_idx
        for loop in f.loops:
            co = loop.vert.co
            loop[uv_layer].uv = (math.atan2(co.y - cy, co.x - cx) / (2 * math.pi) + 0.5, (co.z - cz) * 0.25 + 0.5)
    return list(faces)


def export_raw(out_name):
    out_path = os.path.join(TMP_RAW, out_name)
    bpy.ops.object.select_all(action="DESELECT")
    for o in bpy.data.objects:
        if o.type == "MESH":
            o.select_set(True)
            bpy.context.view_layer.objects.active = o
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_normals=True,
        export_texcoords=True,
        export_materials="EXPORT",
        export_yup=True,
    )
    print("Exported:", out_path, flush=True)


# ==============================================================================
# 1. ALBERI VOLUMETRICI PBR LOD1 (ZERO CONI / ZERO DODECAEDRI)
# ==============================================================================

def build_lod1_tree_from_source(src_glb, out_name, target_clusters=24, card_scale=1.95, trunk_tris=56, cypress_mode=False):
    reset_scene()
    bpy.ops.import_scene.gltf(filepath=src_glb)

    canopy_obj = None
    trunk_objs = []
    for o in bpy.data.objects:
        if o.type != "MESH":
            continue
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        oname = o.name.lower()
        has_canopy_mat = any(
            s.material and ("canopy" in s.material.name.lower() or "leaf" in s.material.name.lower() or "twig" in s.material.name.lower())
            for s in o.material_slots
        )
        if ("canopy" in oname or has_canopy_mat) and canopy_obj is None:
            canopy_obj = o
        else:
            trunk_objs.append(o)

    if canopy_obj is None:
        raise RuntimeError(f"Canopy mesh not found in {src_glb}")

    canopy_mat = canopy_obj.material_slots[0].material if canopy_obj.material_slots else None
    if canopy_mat and canopy_mat.use_nodes:
        bsdf = next((n for n in canopy_mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if bsdf:
            bsdf.inputs["Roughness"].default_value = 0.88

    # Campiona i centri dei cluster esistenti dalla chioma reale Poly Haven
    me_c = canopy_obj.data
    polys = me_c.polygons
    raw_centers = [Vector(p.center) for p in polys]
    # Calcola bounding box reale della chioma
    if raw_centers:
        min_z = min(v.z for v in raw_centers)
        max_z = max(v.z for v in raw_centers)
        max_r = max(0.8, max(math.hypot(v.x, v.y) for v in raw_centers))
        crown_center = Vector((0.0, 0.0, 0.5 * (min_z + max_z)))
    else:
        min_z, max_z, max_r = 2.0, 8.0, 2.2
        crown_center = Vector((0.0, 0.0, 5.0))

    # Decima i tronchi reali mantenendo il materiale corteccia autentico
    trunk_mat = None
    kept_trunk = None
    if trunk_objs:
        # Prendi il tronco principale (quello con più poligoni)
        trunk_objs.sort(key=lambda obj: len(obj.data.polygons), reverse=True)
        kept_trunk = trunk_objs[0]
        for extra in trunk_objs[1:]:
            bpy.data.objects.remove(extra, do_unlink=True)
        if kept_trunk.material_slots:
            trunk_mat = kept_trunk.material_slots[0].material
        if cypress_mode:
            bpy.data.objects.remove(kept_trunk, do_unlink=True)
            kept_trunk = None
        else:
            poly_cnt = len(kept_trunk.data.polygons)
            if poly_cnt > trunk_tris:
                mod = kept_trunk.modifiers.new(name="Dec", type="DECIMATE")
                mod.decimate_type = "COLLAPSE"
                mod.ratio = max(0.01, min(1.0, float(trunk_tris) / float(poly_cnt)))
                bpy.ops.object.select_all(action="DESELECT")
                kept_trunk.select_set(True)
                bpy.context.view_layer.objects.active = kept_trunk
                bpy.ops.object.modifier_apply(modifier=mod.name)

    # Costruisci chioma volumetrica multi-carta botanica (o profilo cipresso mediterraneo)
    rng = random.Random(202612)
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    if cypress_mode:
        # Cipresso mediterraneo alto ~11m (fusto + chioma affusolata a ciuffi botanici reali)
        kept_trunk_me = bpy.data.meshes.new("CypressTrunk")
        bm_t = bmesh.new()
        add_cylinder(bm_t, 0.0, 0.0, 3.0, 0.28, 0.08, 6.0, segs=7, mat_idx=0)
        bm_t.to_mesh(kept_trunk_me)
        bm_t.free()
        if trunk_mat:
            kept_trunk_me.materials.append(trunk_mat)
        kept_trunk = bpy.data.objects.new("CypressTrunk", kept_trunk_me)
        bpy.context.scene.collection.objects.link(kept_trunk)

        crown_center = Vector((0.0, 0.0, 6.2))
        clusters = []
        levels = 10
        for lv in range(levels):
            t = lv / (levels - 1)
            z = 2.0 + t * 8.6
            # Profilo affusolato a fiamma naturale del cipresso
            rad = 1.05 * math.sin(math.pow(t, 0.62) * math.pi) + 0.18
            n_ring = 3 if rad > 0.65 else 2
            for k in range(n_ring):
                ang = (k / n_ring) * math.pi * 2.0 + lv * 0.9
                rr = rad * (0.45 if k % 2 == 0 else 0.72)
                clusters.append((Vector((math.cos(ang) * rr, math.sin(ang) * rr, z)), max(0.85, rad * 1.45)))
        for c_pos, r in clusters:
            base_yaw = rng.uniform(0.0, math.pi * 2.0)
            for a_off in (0.0, math.pi * 0.5):
                rot = Euler((rng.uniform(-0.18, 0.18), 0.0, base_yaw + a_off), "XYZ").to_matrix()
                local_pts = [Vector((-r, 0.0, -r * 1.15)), Vector((r, 0.0, -r * 1.15)), Vector((r, 0.0, r * 1.15)), Vector((-r, 0.0, r * 1.15))]
                verts = [bm.verts.new(c_pos + (rot @ lp)) for lp in local_pts]
                face = bm.faces.new(verts)
                for loop, uv in zip(face.loops, [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)]):
                    loop[uv_layer].uv = uv
    else:
        # Voxel downsample dei centri della chioma originale Poly Haven
        span_z = max(1.0, max_z - min_z)
        cell = max(0.75, (max_r * 1.4 + span_z * 0.45) / (target_clusters ** (1.0 / 3.0) * 1.4))
        buckets = {}
        for v in raw_centers:
            key = (int(math.floor(v.x / cell)), int(math.floor(v.y / cell)), int(math.floor(v.z / cell)))
            if key not in buckets:
                buckets[key] = [Vector((0.0, 0.0, 0.0)), 0]
            buckets[key][0] += v
            buckets[key][1] += 1
        clusters = [s / cnt for s, cnt in buckets.values()]
        if len(clusters) > target_clusters:
            rng.shuffle(clusters)
            clusters = clusters[:target_clusters]

        r_card = cell * card_scale
        for c in clusters:
            base_yaw = rng.uniform(0.0, math.pi * 2.0)
            r = r_card * rng.uniform(0.88, 1.16)
            for idx, a_off in enumerate((0.0, math.pi * 0.5)):
                pitch = rng.uniform(-0.35, 0.35) if idx == 1 else rng.uniform(-0.22, 0.22)
                rot = Euler((pitch, 0.0, base_yaw + a_off), "XYZ").to_matrix()
                local_pts = [Vector((-r, 0.0, -r)), Vector((r, 0.0, -r)), Vector((r, 0.0, r)), Vector((-r, 0.0, r))]
                verts = [bm.verts.new(c + (rot @ lp)) for lp in local_pts]
                face = bm.faces.new(verts)
                for loop, uv in zip(face.loops, [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)]):
                    loop[uv_layer].uv = uv

    # Rimuovi vecchia chioma ad alta densita
    bpy.data.objects.remove(canopy_obj, do_unlink=True)

    new_me = bpy.data.meshes.new(f"{out_name}_CanopyMesh")
    bm.to_mesh(new_me)
    bm.free()

    # Normali sferiche verso l'esterno della chioma per illuminazione volumetrica morbida senza facce piatte
    custom_normals = []
    for poly in new_me.polygons:
        for li in poly.loop_indices:
            vi = new_me.loops[li].vertex_index
            n = new_me.vertices[vi].co - crown_center
            if n.length_squared < 1e-6:
                n = Vector((0.0, 0.0, 1.0))
            else:
                n.normalize()
            custom_normals.append(tuple(n))
    new_me.normals_split_custom_set(custom_normals)

    if canopy_mat:
        new_me.materials.append(canopy_mat)
    new_canopy = bpy.data.objects.new(f"{out_name}_Canopy", new_me)
    bpy.context.scene.collection.objects.link(new_canopy)

    export_raw(out_name)


def build_palm_lod1(src_glb, out_name):
    reset_scene()
    bpy.ops.import_scene.gltf(filepath=src_glb)
    for o in bpy.data.objects:
        if o.type != "MESH":
            continue
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        n_polys = len(o.data.polygons)
        target = 80 if "trunk" in o.name.lower() or "plam" in o.name.lower() or n_polys < 1500 else 360
        if n_polys > target:
            mod = o.modifiers.new(name="Dec", type="DECIMATE")
            mod.decimate_type = "COLLAPSE"
            mod.ratio = max(0.02, min(1.0, float(target) / float(n_polys)))
            bpy.ops.object.modifier_apply(modifier=mod.name)
    # Normalizza minZ=0, centro X/Y=0, altezza 10.5m
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    mins = Vector((1e9, 1e9, 1e9))
    maxs = Vector((-1e9, -1e9, -1e9))
    for o in meshes:
        for c in o.bound_box:
            wc = o.matrix_world @ Vector(c)
            mins.x = min(mins.x, wc.x); mins.y = min(mins.y, wc.y); mins.z = min(mins.z, wc.z)
            maxs.x = max(maxs.x, wc.x); maxs.y = max(maxs.y, wc.y); maxs.z = max(maxs.z, wc.z)
    cx = 0.5 * (mins.x + maxs.x)
    cy = 0.5 * (mins.y + maxs.y)
    h = max(0.1, maxs.z - mins.z)
    sc = 10.5 / h
    for o in meshes:
        o.location = (-cx * sc, -cy * sc, -mins.z * sc)
        o.scale = (sc, sc, sc)
    export_raw(out_name)


# ==============================================================================
# 2. KIT ARCHITETTONICO REGIONALE PBR (UNIT-NORMALIZED X/Y = 1m, Z = 1m + -0.55m gonna)
#    Nota: scala di istanza (w, h, d) -> la gonna arriva fino a -0.55 * h (es. -12m)!
# ==============================================================================

def build_riviera_building(out_name, variant=0):
    reset_scene()
    tex_facade = os.path.join(TMP_TEX, f"riviera_facade_{variant}.png")
    tex_em = os.path.join(TMP_TEX, f"riviera_em_{variant}.png")
    tex_roof = os.path.join(TMP_TEX, "terracotta_roof.png")
    tex_stone = os.path.join(TMP_TEX, "stone_base.png")

    mat_wall = make_mat("RivieraWall", (0.96, 0.94, 0.90, 1.0), 0.78, 0.02, tex_facade, tex_em, 0.45)
    mat_stone = make_mat("RivieraPlinth", (0.76, 0.73, 0.68, 1.0), 0.86, 0.02, tex_stone)
    mat_roof = make_mat("TerracottaRoof", (0.88, 0.65, 0.52, 1.0), 0.72, 0.05, tex_roof)
    mat_trim = make_mat("CorniceTrim", (0.90, 0.88, 0.83, 1.0), 0.70, 0.05)

    me = bpy.data.meshes.new(out_name)
    obj = bpy.data.objects.new(out_name, me)
    bpy.context.collection.objects.link(obj)
    for m in (mat_wall, mat_stone, mat_roof, mat_trim):
        obj.data.materials.append(m)

    bm = bmesh.new()
    # Gonna fondazione profonda (-0.55..0.06) in pietra calcarea mediterranea
    box_uv(bm, 0.0, 0.0, -0.245, 1.01, 1.01, 0.61, mat_idx=1, uv_scale=(2.0, 2.0))
    # Corpo principale (0.06..0.86)
    box_uv(bm, 0.0, 0.0, 0.46, 0.96, 0.94, 0.80, mat_idx=0, uv_scale=(2.0, 2.0))
    # Balconi / fasce marcapiano sporgenti su 2 o 3 piani
    for bz in (0.28, 0.50, 0.72):
        box_uv(bm, 0.0, -0.49, bz, 0.72, 0.08, 0.035, mat_idx=3)
        box_uv(bm, 0.0, 0.49, bz, 0.72, 0.08, 0.035, mat_idx=3)
    # Cornicione superiore
    box_uv(bm, 0.0, 0.0, 0.875, 1.03, 1.01, 0.04, mat_idx=3)
    # Tetto mansardato o a padiglione mediterraneo
    if variant == 0:
        box_uv(bm, 0.0, 0.0, 0.945, 0.88, 0.86, 0.11, mat_idx=2, uv_scale=(2.0, 1.0))
        box_uv(bm, 0.0, 0.0, 1.015, 0.35, 0.35, 0.05, mat_idx=3)
    else:
        box_uv(bm, 0.0, 0.0, 0.925, 0.92, 0.90, 0.08, mat_idx=2, uv_scale=(2.0, 1.0))
        box_uv(bm, -0.22, 0.0, 0.99, 0.24, 0.24, 0.06, mat_idx=3)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    export_raw(f"{out_name}.glb")


def build_modern_tower(out_name, variant=0):
    reset_scene()
    tex_glass = os.path.join(TMP_TEX, f"modern_curtain_{variant}.png")
    tex_em = os.path.join(TMP_TEX, f"modern_em_{variant}.png")
    tex_stone = os.path.join(TMP_TEX, "concrete_podium.png")

    mat_glass = make_mat("CurtainWall", (0.75, 0.84, 0.92, 1.0), 0.16, 0.65, tex_glass, tex_em, 0.75)
    mat_podium = make_mat("TowerPodium", (0.45, 0.49, 0.55, 1.0), 0.62, 0.18, tex_stone)
    mat_metal = make_mat("MullionSteel", (0.18, 0.22, 0.28, 1.0), 0.35, 0.78)
    mat_beacon = make_mat("RoofBeacon", (0.95, 0.98, 1.0, 1.0), 0.2, 0.1, None, None, 0.0)

    me = bpy.data.meshes.new(out_name)
    obj = bpy.data.objects.new(out_name, me)
    bpy.context.collection.objects.link(obj)
    for m in (mat_glass, mat_podium, mat_metal, mat_beacon):
        obj.data.materials.append(m)

    bm = bmesh.new()
    # Fondazione profonda + podio urbano
    box_uv(bm, 0.0, 0.0, -0.22, 1.02, 1.02, 0.56, mat_idx=1, uv_scale=(2.0, 2.0))
    if variant == 0:
        # Torre a doppio gradone (podium + shaft + crown)
        box_uv(bm, 0.0, 0.0, 0.36, 0.94, 0.94, 0.62, mat_idx=0, uv_scale=(2.0, 3.0))
        box_uv(bm, 0.0, 0.0, 0.78, 0.76, 0.76, 0.28, mat_idx=0, uv_scale=(2.0, 2.0))
        box_uv(bm, 0.0, 0.0, 0.655, 0.97, 0.97, 0.025, mat_idx=2)
        box_uv(bm, 0.0, 0.0, 0.94, 0.79, 0.79, 0.04, mat_idx=2)
        box_uv(bm, 0.0, 0.0, 0.98, 0.38, 0.38, 0.06, mat_idx=2)
    else:
        # Grattacielo slanciato con costolature verticali in acciaio
        box_uv(bm, 0.0, 0.0, 0.45, 0.88, 0.88, 0.82, mat_idx=0, uv_scale=(2.0, 4.0))
        for cx in (-0.44, 0.44):
            for cy in (-0.44, 0.44):
                box_uv(bm, cx, cy, 0.46, 0.06, 0.06, 0.84, mat_idx=2)
        box_uv(bm, 0.0, 0.0, 0.90, 0.92, 0.92, 0.05, mat_idx=2)
        box_uv(bm, 0.0, 0.0, 0.96, 0.55, 0.55, 0.07, mat_idx=1)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    export_raw(f"{out_name}.glb")


def build_historic_euro(out_name):
    reset_scene()
    tex_fac = os.path.join(TMP_TEX, "historic_euro.png")
    tex_em = os.path.join(TMP_TEX, "riviera_em_0.png")
    tex_roof = os.path.join(TMP_TEX, "slate_roof.png")
    tex_stone = os.path.join(TMP_TEX, "stone_base.png")

    mat_wall = make_mat("EuroStone", (0.88, 0.82, 0.72, 1.0), 0.82, 0.02, tex_fac, tex_em, 0.38)
    mat_base = make_mat("EuroPlinth", (0.58, 0.54, 0.48, 1.0), 0.88, 0.02, tex_stone)
    mat_roof = make_mat("SlateRoof", (0.30, 0.34, 0.40, 1.0), 0.65, 0.08, tex_roof)
    mat_trim = make_mat("StoneCornice", (0.78, 0.72, 0.62, 1.0), 0.75, 0.03)

    me = bpy.data.meshes.new(out_name)
    obj = bpy.data.objects.new(out_name, me)
    bpy.context.collection.objects.link(obj)
    for m in (mat_wall, mat_base, mat_roof, mat_trim):
        obj.data.materials.append(m)

    bm = bmesh.new()
    box_uv(bm, 0.0, 0.0, -0.25, 1.01, 1.01, 0.58, mat_idx=1, uv_scale=(2.0, 2.0))
    box_uv(bm, 0.0, 0.0, 0.44, 0.95, 0.95, 0.78, mat_idx=0, uv_scale=(2.0, 2.0))
    box_uv(bm, 0.0, 0.0, 0.84, 1.02, 1.02, 0.04, mat_idx=3)
    box_uv(bm, 0.0, 0.0, 0.92, 0.88, 0.88, 0.12, mat_idx=2, uv_scale=(2.0, 1.0))
    box_uv(bm, 0.0, 0.0, 0.99, 0.62, 0.62, 0.04, mat_idx=2)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    export_raw(f"{out_name}.glb")


def build_chalet_alpine(out_name):
    reset_scene()
    tex_chalet = os.path.join(TMP_TEX, "chalet_facade.png")
    tex_em = os.path.join(TMP_TEX, "riviera_em_1.png")
    tex_roof = os.path.join(TMP_TEX, "slate_roof.png")
    tex_stone = os.path.join(TMP_TEX, "stone_base.png")

    mat_wood = make_mat("ChaletWood", (0.76, 0.64, 0.50, 1.0), 0.82, 0.02, tex_chalet, tex_em, 0.35)
    mat_base = make_mat("ChaletStone", (0.55, 0.54, 0.52, 1.0), 0.88, 0.02, tex_stone)
    mat_roof = make_mat("ChaletRoof", (0.24, 0.27, 0.32, 1.0), 0.68, 0.08, tex_roof)

    me = bpy.data.meshes.new(out_name)
    obj = bpy.data.objects.new(out_name, me)
    bpy.context.collection.objects.link(obj)
    for m in (mat_wood, mat_base, mat_roof):
        obj.data.materials.append(m)

    bm = bmesh.new()
    box_uv(bm, 0.0, 0.0, -0.25, 1.00, 1.00, 0.58, mat_idx=1, uv_scale=(2.0, 2.0))
    box_uv(bm, 0.0, 0.0, 0.42, 0.94, 0.92, 0.72, mat_idx=0, uv_scale=(2.0, 1.5))
    # Tetto spiovente alpino a doppia falda
    box_uv(bm, -0.26, 0.0, 0.84, 0.62, 1.06, 0.06, mat_idx=2, ry=-0.38, uv_scale=(2.0, 2.0))
    box_uv(bm, 0.26, 0.0, 0.84, 0.62, 1.06, 0.06, mat_idx=2, ry=0.38, uv_scale=(2.0, 2.0))
    box_uv(bm, 0.0, 0.0, 0.80, 0.88, 0.86, 0.14, mat_idx=0)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    export_raw(f"{out_name}.glb")


def build_vegas_resort(out_name):
    reset_scene()
    tex_fac = os.path.join(TMP_TEX, "vegas_facade.png")
    tex_em = os.path.join(TMP_TEX, "vegas_em.png")
    tex_stone = os.path.join(TMP_TEX, "concrete_podium.png")

    mat_fac = make_mat("VegasTower", (0.84, 0.78, 0.68, 1.0), 0.25, 0.55, tex_fac, tex_em, 1.15)
    mat_podium = make_mat("VegasPodium", (0.22, 0.24, 0.30, 1.0), 0.52, 0.25, tex_stone)
    mat_neon = make_mat("VegasTrim", (0.98, 0.78, 0.28, 1.0), 0.25, 0.4, None, None, 0.0)

    me = bpy.data.meshes.new(out_name)
    obj = bpy.data.objects.new(out_name, me)
    bpy.context.collection.objects.link(obj)
    for m in (mat_fac, mat_podium, mat_neon):
        obj.data.materials.append(m)

    bm = bmesh.new()
    box_uv(bm, 0.0, 0.0, -0.22, 1.02, 1.02, 0.54, mat_idx=1)
    box_uv(bm, 0.0, 0.0, 0.16, 1.00, 1.00, 0.24, mat_idx=1)
    box_uv(bm, 0.0, 0.0, 0.56, 0.78, 0.74, 0.62, mat_idx=0, uv_scale=(2.0, 3.0))
    box_uv(bm, 0.0, 0.0, 0.90, 0.84, 0.80, 0.06, mat_idx=2)
    box_uv(bm, 0.0, 0.0, 0.96, 0.54, 0.50, 0.08, mat_idx=0)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    export_raw(f"{out_name}.glb")


def build_paddock_hospitality(out_name):
    reset_scene()
    tex_hosp = os.path.join(TMP_TEX, "paddock_hosp.png")
    tex_em = os.path.join(TMP_TEX, "paddock_em.png")
    mat_wall = make_mat("HospWall", (0.92, 0.94, 0.97, 1.0), 0.35, 0.35, tex_hosp, tex_em, 0.55)
    mat_dark = make_mat("HospFrame", (0.14, 0.17, 0.22, 1.0), 0.42, 0.65)
    mat_deck = make_mat("HospDeck", (0.62, 0.50, 0.38, 1.0), 0.75, 0.05)

    me = bpy.data.meshes.new(out_name)
    obj = bpy.data.objects.new(out_name, me)
    bpy.context.collection.objects.link(obj)
    for m in (mat_wall, mat_dark, mat_deck):
        obj.data.materials.append(m)

    bm = bmesh.new()
    # Unita normalizzata 1x1x1 (verra scalata a 13.5 x 4.6 x 7.5m)
    box_uv(bm, 0.0, 0.0, -0.25, 1.0, 1.0, 0.52, mat_idx=1)
    # Piano terra vetrate team
    box_uv(bm, 0.0, 0.0, 0.28, 0.94, 0.92, 0.54, mat_idx=0, uv_scale=(2.0, 1.0))
    # Terrazza VIP intermedia a sbalzo + parapetto
    box_uv(bm, 0.0, -0.06, 0.56, 1.02, 1.08, 0.05, mat_idx=1)
    box_uv(bm, 0.0, -0.58, 0.66, 1.00, 0.03, 0.14, mat_idx=1)
    # Piano superiore + tettoia pergola
    box_uv(bm, 0.0, 0.08, 0.78, 0.86, 0.78, 0.38, mat_idx=0, uv_scale=(2.0, 1.0))
    box_uv(bm, 0.0, -0.02, 0.98, 1.04, 1.06, 0.04, mat_idx=2)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    export_raw(f"{out_name}.glb")


def build_media_center(out_name):
    reset_scene()
    tex_fac = os.path.join(TMP_TEX, "media_facade.png")
    tex_em = os.path.join(TMP_TEX, "media_em.png")
    tex_pod = os.path.join(TMP_TEX, "concrete_podium.png")

    mat_glass = make_mat("MediaGlass", (0.78, 0.86, 0.94, 1.0), 0.18, 0.62, tex_fac, tex_em, 0.78)
    mat_pod = make_mat("MediaConcrete", (0.58, 0.62, 0.68, 1.0), 0.76, 0.08, tex_pod)
    mat_steel = make_mat("MediaTruss", (0.16, 0.20, 0.26, 1.0), 0.38, 0.76)
    mat_accent = make_mat("MediaFIA", (0.82, 0.12, 0.14, 1.0), 0.45, 0.12)

    me = bpy.data.meshes.new(out_name)
    obj = bpy.data.objects.new(out_name, me)
    bpy.context.collection.objects.link(obj)
    for m in (mat_glass, mat_pod, mat_steel, mat_accent):
        obj.data.materials.append(m)

    bm = bmesh.new()
    # Fondazione profonda (-0.55..0.05) + podio broadcast
    box_uv(bm, 0.0, 0.0, -0.25, 1.02, 1.02, 0.60, mat_idx=1, uv_scale=(2.0, 2.0))
    box_uv(bm, 0.0, 0.0, 0.16, 0.98, 0.96, 0.22, mat_idx=1, uv_scale=(2.0, 1.0))
    # Corpo sala stampa vetrato + piano superiore regia TV a sbalzo verso -Y (pista)
    box_uv(bm, 0.0, 0.04, 0.46, 0.92, 0.84, 0.42, mat_idx=0, uv_scale=(2.0, 1.5))
    box_uv(bm, 0.0, -0.06, 0.76, 0.96, 0.94, 0.22, mat_idx=0, uv_scale=(2.0, 1.0))
    # Fascia marcapiano rossa F1 e costole exo-strutturali in acciaio
    box_uv(bm, 0.0, -0.06, 0.65, 1.00, 0.98, 0.035, mat_idx=3)
    for px in (-0.42, -0.14, 0.14, 0.42):
        box_uv(bm, px, -0.49, 0.50, 0.04, 0.06, 0.80, mat_idx=2)
        box_uv(bm, px, 0.49, 0.50, 0.04, 0.06, 0.80, mat_idx=2)
    # Tettoia frangisole & parabole/antenne broadcast
    box_uv(bm, 0.0, -0.04, 0.91, 1.04, 1.02, 0.05, mat_idx=2)
    box_uv(bm, -0.22, 0.10, 0.97, 0.36, 0.32, 0.08, mat_idx=1)
    box_uv(bm, 0.25, 0.12, 1.01, 0.04, 0.04, 0.18, mat_idx=2)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    export_raw(f"{out_name}.glb")


def build_paddock_club(out_name):
    reset_scene()
    tex_hosp = os.path.join(TMP_TEX, "paddock_hosp.png")
    tex_em = os.path.join(TMP_TEX, "paddock_em.png")
    tex_stone = os.path.join(TMP_TEX, "stone_base.png")

    mat_glass = make_mat("ClubGlass", (0.90, 0.93, 0.97, 1.0), 0.22, 0.45, tex_hosp, tex_em, 0.62)
    mat_base = make_mat("ClubStone", (0.76, 0.72, 0.66, 1.0), 0.78, 0.06, tex_stone)
    mat_dark = make_mat("ClubFrame", (0.14, 0.17, 0.23, 1.0), 0.36, 0.72)
    mat_canopy = make_mat("ClubCanopy", (0.94, 0.95, 0.97, 1.0), 0.42, 0.22)

    me = bpy.data.meshes.new(out_name)
    obj = bpy.data.objects.new(out_name, me)
    bpy.context.collection.objects.link(obj)
    for m in (mat_glass, mat_base, mat_dark, mat_canopy):
        obj.data.materials.append(m)

    bm = bmesh.new()
    box_uv(bm, 0.0, 0.0, -0.25, 1.02, 1.02, 0.58, mat_idx=1, uv_scale=(2.0, 2.0))
    # Suite vetrate su 3 livelli con terrazza VIP aggettante
    box_uv(bm, 0.0, 0.02, 0.22, 0.94, 0.88, 0.34, mat_idx=0, uv_scale=(2.5, 1.0))
    box_uv(bm, 0.0, -0.04, 0.42, 1.02, 1.02, 0.04, mat_idx=2)
    box_uv(bm, 0.0, 0.04, 0.60, 0.88, 0.82, 0.32, mat_idx=0, uv_scale=(2.5, 1.0))
    box_uv(bm, 0.0, -0.02, 0.78, 1.00, 0.98, 0.035, mat_idx=2)
    # Tettoia pergola aerodinamica bianca a lame frangisole
    box_uv(bm, 0.0, -0.04, 0.93, 1.06, 1.08, 0.045, mat_idx=3)
    for lx in (-0.38, -0.19, 0.0, 0.19, 0.38):
        box_uv(bm, lx, -0.04, 0.86, 0.035, 1.00, 0.12, mat_idx=2)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    export_raw(f"{out_name}.glb")


def build_skyline_campus(out_name):
    reset_scene()
    tex_fac = os.path.join(TMP_TEX, "campus_facade.png")
    tex_em = os.path.join(TMP_TEX, "campus_em.png")
    tex_pod = os.path.join(TMP_TEX, "concrete_podium.png")

    mat_glass = make_mat("CampusGlass", (0.80, 0.88, 0.95, 1.0), 0.18, 0.66, tex_fac, tex_em, 0.82)
    mat_pod = make_mat("CampusPodium", (0.44, 0.48, 0.54, 1.0), 0.64, 0.20, tex_pod)
    mat_fin = make_mat("CampusAlum", (0.84, 0.87, 0.91, 1.0), 0.32, 0.82)

    me = bpy.data.meshes.new(out_name)
    obj = bpy.data.objects.new(out_name, me)
    bpy.context.collection.objects.link(obj)
    for m in (mat_glass, mat_pod, mat_fin):
        obj.data.materials.append(m)

    bm = bmesh.new()
    box_uv(bm, 0.0, 0.0, -0.24, 1.02, 1.02, 0.56, mat_idx=1, uv_scale=(2.0, 2.0))
    # Complesso a doppio padiglione collegato da atrio vetrato (look padiglioni Fiera/CBD)
    box_uv(bm, -0.25, 0.0, 0.44, 0.44, 0.92, 0.80, mat_idx=0, uv_scale=(2.0, 3.0))
    box_uv(bm, 0.25, 0.0, 0.38, 0.44, 0.92, 0.68, mat_idx=0, uv_scale=(2.0, 2.5))
    box_uv(bm, 0.0, 0.0, 0.32, 0.18, 0.72, 0.52, mat_idx=1)
    for fx in (-0.45, -0.05, 0.05, 0.45):
        box_uv(bm, fx, 0.0, 0.44, 0.03, 0.96, 0.82, mat_idx=2)
    box_uv(bm, -0.25, 0.0, 0.87, 0.48, 0.96, 0.05, mat_idx=2)
    box_uv(bm, 0.25, 0.0, 0.75, 0.48, 0.96, 0.05, mat_idx=2)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    export_raw(f"{out_name}.glb")


def build_footbridge_arch(out_name):
    reset_scene()
    mat_steel = make_mat("BridgeSteel", (0.20, 0.24, 0.30, 1.0), 0.38, 0.78)
    mat_cladding = make_mat("BridgeCladding", (0.90, 0.92, 0.96, 1.0), 0.34, 0.28)
    mat_glass = make_mat("BridgeGlass", (0.22, 0.36, 0.52, 1.0), 0.14, 0.72)
    mat_accent = make_mat("BridgeAccent", (0.86, 0.12, 0.14, 1.0), 0.42, 0.12)

    me = bpy.data.meshes.new(out_name)
    obj = bpy.data.objects.new(out_name, me)
    bpy.context.collection.objects.link(obj)
    for m in (mat_steel, mat_cladding, mat_glass, mat_accent):
        obj.data.materials.append(m)

    bm = bmesh.new()
    # Campata standard 22.4m (come sponsor_bridge) lungo asse X, luce libera >= 6.4m sopra la pista
    span = 22.4
    half_s = span * 0.5
    for sx in (-half_s, half_s):
        # Pilastri reticolari con plinto interrato (-3m..0m)
        box_uv(bm, sx, 0.0, -1.5, 1.6, 2.8, 3.0, mat_idx=0)
        box_uv(bm, sx, 0.0, 4.1, 1.2, 2.4, 8.2, mat_idx=1)
        box_uv(bm, sx, -1.25, 4.1, 1.26, 0.14, 8.2, mat_idx=3)
    # Tunnel passerella sopraelevata vetrata a z = 7.4..9.4m
    box_uv(bm, 0.0, 0.0, 6.95, span + 1.4, 2.6, 0.42, mat_idx=0)
    box_uv(bm, 0.0, 0.0, 8.15, span + 1.0, 2.3, 1.95, mat_idx=2)
    box_uv(bm, 0.0, -1.20, 7.20, span + 1.0, 0.18, 0.44, mat_idx=3)
    box_uv(bm, 0.0, 1.20, 7.20, span + 1.0, 0.18, 0.44, mat_idx=3)
    # Copertura superiore & arcata di controventamento
    box_uv(bm, 0.0, 0.0, 9.28, span + 1.6, 2.8, 0.34, mat_idx=1)
    for rx in range(-9, 10, 3):
        box_uv(bm, float(rx), 0.0, 8.20, 0.22, 2.52, 2.20, mat_idx=0)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    export_raw(f"{out_name}.glb")


# ==============================================================================
# 3. ARREDO PISTA FIA & SUPERYACHT
# ==============================================================================

def build_tecpro_barrier(out_name):
    reset_scene()
    mat_red = make_mat("TecProRed", (0.78, 0.10, 0.13, 1.0), 0.52, 0.05)
    mat_white = make_mat("TecProWhite", (0.90, 0.92, 0.95, 1.0), 0.50, 0.05)
    mat_strap = make_mat("TecProStrap", (0.12, 0.14, 0.18, 1.0), 0.65, 0.25)

    me = bpy.data.meshes.new(out_name)
    obj = bpy.data.objects.new(out_name, me)
    bpy.context.collection.objects.link(obj)
    for m in (mat_red, mat_white, mat_strap):
        obj.data.materials.append(m)

    bm = bmesh.new()
    # 2 moduli affiancati (4.0m x 1.15m x 1.05m) con fondazione -0.4m per appoggio su bordi
    for i, mx in enumerate((-1.0, 1.0)):
        m_idx = i % 2
        box_uv(bm, mx, 0.0, 0.45, 1.94, 0.92, 1.18, mat_idx=m_idx)
        box_uv(bm, mx, -0.48, 0.52, 1.94, 0.14, 0.88, mat_idx=1 - m_idx)
    box_uv(bm, 0.0, 0.0, 0.96, 4.02, 0.96, 0.08, mat_idx=2)
    box_uv(bm, 0.0, 0.0, 0.22, 4.02, 0.96, 0.08, mat_idx=2)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    export_raw(f"{out_name}.glb")


def build_tire_barrier(out_name):
    reset_scene()
    mat_rubber = make_mat("TireRubber", (0.10, 0.11, 0.13, 1.0), 0.88, 0.02)
    mat_belt = make_mat("ConveyorBelt", (0.16, 0.17, 0.20, 1.0), 0.78, 0.05)
    mat_band = make_mat("FIA_SafetyBand", (0.82, 0.14, 0.14, 1.0), 0.60, 0.04)

    me = bpy.data.meshes.new(out_name)
    obj = bpy.data.objects.new(out_name, me)
    bpy.context.collection.objects.link(obj)
    for m in (mat_rubber, mat_belt, mat_band):
        obj.data.materials.append(m)

    bm = bmesh.new()
    # 5 colonne di gomme alte 1.12m (3 gomme impilate per colonna = ~4.0m larghezza)
    for col in range(-2, 3):
        x = col * 0.78
        for row_y in (-0.34, 0.34):
            for tier_z in (0.18, 0.54, 0.90):
                add_cylinder(bm, x, row_y, tier_z, 0.36, 0.36, 0.32, segs=12, mat_idx=0)
    # Nastro protettivo frontale in gomma + banda superiore FIA
    box_uv(bm, 0.0, -0.72, 0.54, 3.96, 0.08, 1.04, mat_idx=1)
    box_uv(bm, 0.0, -0.74, 0.96, 3.96, 0.10, 0.22, mat_idx=2)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    export_raw(f"{out_name}.glb")


def build_marshal_post(out_name):
    reset_scene()
    mat_orange = make_mat("MarshalOrange", (0.92, 0.36, 0.08, 1.0), 0.55, 0.05)
    mat_white = make_mat("MarshalWhite", (0.92, 0.94, 0.96, 1.0), 0.55, 0.05)
    mat_steel = make_mat("MarshalSteel", (0.18, 0.20, 0.24, 1.0), 0.45, 0.68)
    mat_led = make_mat("FIAFlagLED", (0.10, 0.85, 0.28, 1.0), 0.3, 0.1, None, None, 0.0)

    me = bpy.data.meshes.new(out_name)
    obj = bpy.data.objects.new(out_name, me)
    bpy.context.collection.objects.link(obj)
    for m in (mat_orange, mat_white, mat_steel, mat_led):
        obj.data.materials.append(m)

    bm = bmesh.new()
    # Pedana (-1.2m gonna per pendenze) + tettoia commissari + pannello LED bandiere FIA
    box_uv(bm, 0.0, 0.0, -0.55, 2.8, 2.2, 1.25, mat_idx=2)
    box_uv(bm, 0.0, 0.65, 1.1, 2.6, 0.16, 2.2, mat_idx=1)
    box_uv(bm, 0.0, 0.56, 0.55, 2.62, 0.18, 0.6, mat_idx=0)
    for px in (-1.2, 1.2):
        box_uv(bm, px, -0.75, 1.15, 0.12, 0.12, 2.3, mat_idx=2)
    box_uv(bm, 0.0, 0.0, 2.32, 2.9, 2.1, 0.14, mat_idx=0)
    # Palo e pannello digitale FIA laterale
    box_uv(bm, -1.65, -0.4, 1.6, 0.14, 0.14, 3.2, mat_idx=2)
    box_uv(bm, -1.65, -0.45, 2.85, 0.95, 0.18, 0.72, mat_idx=3)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    export_raw(f"{out_name}.glb")


def build_tv_camera_tower(out_name):
    reset_scene()
    mat_steel = make_mat("TowerSteel", (0.24, 0.28, 0.33, 1.0), 0.45, 0.75)
    mat_cabin = make_mat("TowerDeck", (0.85, 0.87, 0.90, 1.0), 0.55, 0.15)
    mat_cam = make_mat("CameraBody", (0.10, 0.12, 0.16, 1.0), 0.35, 0.60)

    me = bpy.data.meshes.new(out_name)
    obj = bpy.data.objects.new(out_name, me)
    bpy.context.collection.objects.link(obj)
    for m in (mat_steel, mat_cabin, mat_cam):
        obj.data.materials.append(m)

    bm = bmesh.new()
    # Basamento -2m + 4 montanti traliccio alti 11m + piattaforma broadcast
    box_uv(bm, 0.0, 0.0, -0.9, 2.2, 2.2, 2.0, mat_idx=0)
    for sx in (-0.75, 0.75):
        for sy in (-0.75, 0.75):
            box_uv(bm, sx, sy, 5.5, 0.16, 0.16, 11.0, mat_idx=0)
    for hz in (2.2, 5.0, 7.8, 10.2):
        box_uv(bm, 0.0, 0.0, hz, 1.65, 1.65, 0.14, mat_idx=0)
    box_uv(bm, 0.0, 0.0, 11.05, 2.6, 2.6, 0.22, mat_idx=1)
    # Parapetto e tettoia
    for px, py, sx, sy in ((0.0, -1.25, 2.6, 0.08), (0.0, 1.25, 2.6, 0.08), (-1.25, 0.0, 0.08, 2.6), (1.25, 0.0, 0.08, 2.6)):
        box_uv(bm, px, py, 11.65, sx, sy, 1.0, mat_idx=0)
    box_uv(bm, 0.0, 0.0, 13.1, 2.8, 2.8, 0.14, mat_idx=1)
    # Telecamera broadcast rivolta verso -Y (+Z gltf)
    box_uv(bm, 0.0, -0.9, 12.15, 0.42, 0.95, 0.40, mat_idx=2)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    export_raw(f"{out_name}.glb")


def build_yacht_luxury(out_name):
    reset_scene()
    mat_hull = make_mat("YachtHullWhite", (0.94, 0.95, 0.97, 1.0), 0.24, 0.10)
    mat_boot = make_mat("YachtNavyBoot", (0.07, 0.14, 0.26, 1.0), 0.30, 0.15)
    mat_teak = make_mat("YachtTeakDeck", (0.62, 0.45, 0.28, 1.0), 0.72, 0.02)
    mat_glass = make_mat("YachtBridgeGlass", (0.06, 0.10, 0.16, 1.0), 0.08, 0.80)

    me = bpy.data.meshes.new(out_name)
    obj = bpy.data.objects.new(out_name, me)
    bpy.context.collection.objects.link(obj)
    for m in (mat_hull, mat_boot, mat_teak, mat_glass):
        obj.data.materials.append(m)

    bm = bmesh.new()
    # Superyacht lungo 32m (asse Y lungo, prua verso -Y = +Z glTF)
    # Scafo inferiore + linea galleggiamento (-1.5m .. +1.8m)
    box_uv(bm, 0.0, 1.5, -0.3, 6.8, 23.0, 2.2, mat_idx=1)
    box_uv(bm, 0.0, 1.5, 1.4, 7.0, 23.4, 1.5, mat_idx=0)
    # Prua affusolata (3 gradoni)
    box_uv(bm, 0.0, -11.8, 1.3, 4.6, 5.2, 2.6, mat_idx=0, rz=0.0)
    box_uv(bm, 0.0, -14.8, 1.5, 2.2, 3.2, 2.2, mat_idx=0)
    # Ponte teak prodiero & poppiero
    box_uv(bm, 0.0, 1.0, 2.18, 6.4, 24.0, 0.12, mat_idx=2)
    # Ponte principale vetrato + ponte superiore + sun deck + radar arch
    box_uv(bm, 0.0, 2.5, 3.3, 5.8, 16.5, 2.1, mat_idx=3)
    box_uv(bm, 0.0, 2.5, 4.45, 6.1, 17.0, 0.24, mat_idx=0)
    box_uv(bm, 0.0, 3.5, 5.5, 4.8, 11.5, 1.85, mat_idx=3)
    box_uv(bm, 0.0, 3.5, 6.5, 5.1, 12.0, 0.22, mat_idx=0)
    # Flybridge & arco radar
    box_uv(bm, 0.0, 4.5, 7.6, 3.8, 0.85, 2.1, mat_idx=0)
    box_uv(bm, 0.0, 4.5, 8.75, 4.4, 1.1, 0.25, mat_idx=0)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    export_raw(f"{out_name}.glb")


if __name__ == "__main__":
    # 1. Alberi LOD1
    build_lod1_tree_from_source(os.path.join(NATURE_DIR, "fir_tree_01.glb"), "fir_tree_lod1.glb", target_clusters=24, card_scale=2.05)
    build_lod1_tree_from_source(os.path.join(NATURE_DIR, "pine_tree_01.glb"), "pine_tree_lod1.glb", target_clusters=24, card_scale=2.05)
    build_lod1_tree_from_source(os.path.join(NATURE_DIR, "tree_small_02.glb"), "deciduous_tree_lod1.glb", target_clusters=22, card_scale=1.95)
    build_lod1_tree_from_source(os.path.join(NATURE_DIR, "pine_tree_01.glb"), "mediterranean_cypress.glb", cypress_mode=True)
    build_palm_lod1(os.path.join(OPT_DIR, "palm_tree.glb"), "palm_tree_lod1.glb")

    # 2. Kit Architettonico Regionale PBR
    build_riviera_building("bld_riviera_a", variant=0)
    build_riviera_building("bld_riviera_b", variant=1)
    build_modern_tower("bld_modern_tower_a", variant=0)
    build_modern_tower("bld_modern_tower_b", variant=1)
    build_historic_euro("bld_historic_euro")
    build_chalet_alpine("bld_chalet_alpine")
    build_vegas_resort("bld_vegas_resort")
    build_paddock_hospitality("paddock_hospitality")
    build_media_center("bld_media_center")
    build_paddock_club("bld_paddock_club")
    build_skyline_campus("bld_skyline_campus")

    # 3. Arredo Pista FIA & Superyacht
    build_tecpro_barrier("tecpro_barrier")
    build_tire_barrier("tire_barrier")
    build_marshal_post("marshal_post")
    build_tv_camera_tower("tv_camera_tower")
    build_yacht_luxury("yacht_luxury")
    build_footbridge_arch("footbridge_arch")
