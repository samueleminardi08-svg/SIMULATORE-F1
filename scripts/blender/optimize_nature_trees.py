"""
Optimize high-poly Poly Haven tree models (1.6M - 17M tris) into lightweight,
game-ready PBR GLBs (~2,000 - 4,000 tris each) for 60 FPS WebGL instancing:
  1. Pure NumPy polygon/UV extraction (zero slow Edit Mode on multi-million-poly meshes).
  2. Keeps and decimates the real Poly Haven trunk/bark geometry (preserving UVs & bark textures).
  3. Extracts an outer-canopy foliage crop via NumPy and renders a crisp 512x512 RGBA
     branchlet cluster texture on a transparent background.
  4. Voxel-downsamples the real foliage vertex cloud into ~200-240 canopy clusters and builds
     crossed foliage cards with outward spherical crown normals mapped to the branchlet sprite.

Run with:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --python "scripts/blender/optimize_nature_trees.py"
"""

import math
import os
import random
import numpy as np
import bpy
import bmesh
from mathutils import Vector, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
NATURE_DIR = os.path.join(REPO_ROOT, "public", "assets", "3d", "models", "nature")
OUT_TMP_DIR = os.path.join(REPO_ROOT, "scripts", "blender", "_tmp_trees")

TREE_JOBS = [
    {
        "id": "fir_tree_01",
        "src": os.path.join(NATURE_DIR, "fir_tree_01.glb"),
        "keep_obj_prefix": "NurbsPath.001",
        "foliage_mat_tokens": ("twig", "leaves"),
        "trunk_target_tris": 800,
        "target_clusters": 220,
        "card_scale_mult": 1.52,
        "patch_radius": 1.15,
    },
    {
        "id": "pine_tree_01",
        "src": os.path.join(NATURE_DIR, "pine_tree_01", "pine_tree_01.gltf"),
        "keep_obj_prefix": "NurbsPath.022",
        "foliage_mat_tokens": ("twig", "leaves"),
        "trunk_target_tris": 800,
        "target_clusters": 220,
        "card_scale_mult": 1.55,
        "patch_radius": 1.15,
    },
    {
        "id": "tree_small_02",
        "src": os.path.join(NATURE_DIR, "tree_small_02.glb"),
        "keep_obj_prefix": None,
        "foliage_mat_tokens": ("leaves", "twig"),
        "trunk_target_tris": 900,
        "target_clusters": 190,
        "card_scale_mult": 1.45,
        "patch_radius": 0.78,
    },
    {
        "id": "island_tree_01",
        "src": os.path.join(NATURE_DIR, "island_tree_01.glb"),
        "keep_obj_prefix": None,
        "foliage_mat_tokens": ("leaves", "twig"),
        "trunk_target_tris": 1000,
        "target_clusters": 220,
        "card_scale_mult": 1.55,
        "patch_radius": 1.28,
        "use_crown_center_sprite": True,
    },
]


def log(msg):
    print(msg, flush=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def get_world_bbox(objs):
    mins = Vector((1e9, 1e9, 1e9))
    maxs = Vector((-1e9, -1e9, -1e9))
    for obj in objs:
        if obj.type != "MESH":
            continue
        mw = obj.matrix_world
        for corner in obj.bound_box:
            wc = mw @ Vector(corner)
            mins.x = min(mins.x, wc.x)
            mins.y = min(mins.y, wc.y)
            mins.z = min(mins.z, wc.z)
            maxs.x = max(maxs.x, wc.x)
            maxs.y = max(maxs.y, wc.y)
            maxs.z = max(maxs.z, wc.z)
    return mins, maxs


def apply_all_transforms(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def decimate_object_to_tris(obj, target_tris):
    poly_count = len(obj.data.polygons)
    if poly_count <= target_tris or poly_count == 0:
        return
    ratio = max(0.002, min(1.0, float(target_tris) / float(poly_count)))
    mod = obj.modifiers.new(name="Decimate", type="DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = ratio
    mod.use_collapse_triangulate = True
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)


def make_foliage_materials_opaque(obj, foliage_mat_indices):
    for slot_idx in foliage_mat_indices:
        if slot_idx >= len(obj.material_slots):
            continue
        mat = obj.material_slots[slot_idx].material
        if not mat or not mat.use_nodes:
            continue
        if hasattr(mat, "blend_method"):
            mat.blend_method = "OPAQUE"
        nt = mat.node_tree
        bsdf = nt.nodes.get("Principled BSDF")
        if bsdf and "Alpha" in bsdf.inputs:
            for link in list(nt.links):
                if link.to_node == bsdf and link.to_socket.name == "Alpha":
                    nt.links.remove(link)
            bsdf.inputs["Alpha"].default_value = 1.0
        if bsdf and "Roughness" in bsdf.inputs:
            bsdf.inputs["Roughness"].default_value = 0.82


def extract_submesh_numpy(src_obj, keep_poly_mask, name, all_coords, loop_verts, poly_loop_start, poly_loop_total, poly_mats):
    """Build a brand-new Blender Mesh containing ONLY polygons where keep_poly_mask is True, preserving UVs & materials."""
    src_me = src_obj.data
    kept_indices = np.flatnonzero(keep_poly_mask)
    if len(kept_indices) == 0:
        return None

    starts = poly_loop_start[kept_indices]
    totals = poly_loop_total[kept_indices]
    # Fast path: handle triangles & quads vectorized or via flattened loop gather
    if np.all(totals == 3):
        loop_idx_mat = np.column_stack((starts, starts + 1, starts + 2))
        flat_loops = loop_idx_mat.ravel()
        face_vert_orig = loop_verts[flat_loops]
        uniq_verts, inv = np.unique(face_vert_orig, return_inverse=True)
        new_coords = all_coords[uniq_verts]
        faces = inv.reshape((-1, 3)).tolist()
    else:
        flat_loops_list = []
        faces_raw = []
        offset = 0
        for st, tot in zip(starts, totals):
            l_slice = loop_verts[st : st + tot]
            flat_loops_list.append(np.arange(st, st + tot, dtype=np.int32))
            faces_raw.append(l_slice)
        flat_loops = np.concatenate(flat_loops_list)
        face_vert_orig = loop_verts[flat_loops]
        uniq_verts, inv = np.unique(face_vert_orig, return_inverse=True)
        new_coords = all_coords[uniq_verts]
        faces = []
        pos = 0
        for tot in totals:
            faces.append(inv[pos : pos + tot].tolist())
            pos += int(tot)

    new_me = bpy.data.meshes.new(name)
    new_me.from_pydata(new_coords.tolist(), [], faces)

    # Copy material assignments
    for slot in src_obj.material_slots:
        new_me.materials.append(slot.material)
    new_me.polygons.foreach_set("material_index", poly_mats[kept_indices].tolist())

    # Copy UVs if present
    if src_me.uv_layers.active:
        src_uv = np.empty(len(src_me.loops) * 2, dtype=np.float32)
        src_me.uv_layers.active.data.foreach_get("uv", src_uv)
        src_uv = src_uv.reshape((-1, 2))
        dst_uv = src_uv[flat_loops].ravel()
        uv_layer = new_me.uv_layers.new(name="UVMap")
        uv_layer.data.foreach_set("uv", dst_uv)

    new_me.update()
    new_obj = bpy.data.objects.new(name, new_me)
    bpy.context.scene.collection.objects.link(new_obj)
    return new_obj


def sample_voxel_clusters_numpy(foliage_verts_np, target_clusters):
    if len(foliage_verts_np) == 0:
        return [], 0.8, Vector((0, 0, 2.0))

    mins = foliage_verts_np.min(axis=0)
    maxs = foliage_verts_np.max(axis=0)
    span = maxs - mins
    crown_center = Vector(((mins[0] + maxs[0]) * 0.5, (mins[1] + maxs[1]) * 0.5, (mins[2] + maxs[2]) * 0.5))
    volume = max(0.1, float(span[0] * span[1] * span[2]))
    cell_size = max(0.18, (volume / float(max(40, target_clusters))) ** (1.0 / 3.0) * 0.72)

    clusters = []
    for _attempt in range(6):
        q = np.floor(foliage_verts_np / cell_size).astype(np.int32)
        qx = q[:, 0].astype(np.int64) + 32768
        qy = q[:, 1].astype(np.int64) + 32768
        qz = q[:, 2].astype(np.int64) + 32768
        keys = (qx << 32) | (qy << 16) | qz
        uniq_keys, inv, counts = np.unique(keys, return_inverse=True, return_counts=True)
        n_uniq = len(uniq_keys)
        if n_uniq <= target_clusters * 1.35 and n_uniq >= target_clusters * 0.65:
            sums = np.zeros((n_uniq, 3), dtype=np.float64)
            np.add.at(sums, inv, foliage_verts_np)
            centers = sums / counts[:, None]
            clusters = [Vector((float(c[0]), float(c[1]), float(c[2]))) for c in centers]
            break
        if _attempt == 5:
            sums = np.zeros((n_uniq, 3), dtype=np.float64)
            np.add.at(sums, inv, foliage_verts_np)
            centers = sums / counts[:, None]
            clusters = [Vector((float(c[0]), float(c[1]), float(c[2]))) for c in centers]
            break
        ratio = (n_uniq / float(target_clusters)) ** (1.0 / 3.0)
        cell_size *= max(0.65, min(1.5, ratio))

    if len(clusters) > int(target_clusters * 1.4):
        rng = random.Random(42)
        rng.shuffle(clusters)
        clusters = clusters[: int(target_clusters * 1.2)]

    return clusters, cell_size, crown_center


def render_branchlet_sprite(cluster_center, patch_radius, out_png_path):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 512
    scene.render.resolution_y = 512
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = 0.0

    world = bpy.data.worlds.new("SpriteWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.72, 0.72, 0.72, 1.0)
        bg.inputs["Strength"].default_value = 1.15

    light_data = bpy.data.lights.new(name="SpriteSun", type="SUN")
    light_data.energy = 1.4
    light_obj = bpy.data.objects.new(name="SpriteSun", object_data=light_data)
    light_obj.rotation_euler = Euler((math.radians(38), math.radians(15), math.radians(22)))
    scene.collection.objects.link(light_obj)

    cam_data = bpy.data.cameras.new("SpriteCam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = patch_radius * 1.48
    cam_data.clip_start = 0.01
    cam_data.clip_end = patch_radius * 6.0
    cam_obj = bpy.data.objects.new("SpriteCam", cam_data)
    scene.collection.objects.link(cam_obj)

    cam_dir = Vector((0.85, -0.55, 0.35)).normalized()
    cam_obj.location = cluster_center + cam_dir * (patch_radius * 2.5)
    direction = (cluster_center - cam_obj.location).normalized()
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam_obj

    scene.render.filepath = out_png_path
    bpy.ops.render.render(write_still=True)

    bpy.data.objects.remove(cam_obj, do_unlink=True)
    bpy.data.cameras.remove(cam_data)
    bpy.data.objects.remove(light_obj, do_unlink=True)
    bpy.data.lights.remove(light_data)


def build_crossed_cards_mesh(name, clusters, card_radius, crown_center, sprite_png_path):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    rng = random.Random(20260711)

    angles = [0.0, math.pi / 3.0, (2.0 * math.pi) / 3.0]
    for c in clusters:
        base_yaw = rng.uniform(0.0, math.pi * 2.0)
        r = card_radius * rng.uniform(0.84, 1.18)
        for idx, a_off in enumerate(angles):
            yaw = base_yaw + a_off
            pitch = rng.uniform(-0.32, 0.32) if idx > 0 else rng.uniform(-0.18, 0.18)
            rot = Euler((pitch, 0.0, yaw), "XYZ").to_matrix()
            local_pts = [
                Vector((-r, 0.0, -r)),
                Vector((r, 0.0, -r)),
                Vector((r, 0.0, r)),
                Vector((-r, 0.0, r)),
            ]
            uvs = [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)]
            b_verts = [bm.verts.new(c + (rot @ lp)) for lp in local_pts]
            face = bm.faces.new(b_verts)
            for loop, uv in zip(face.loops, uvs):
                loop[uv_layer].uv = uv

    bm.to_mesh(me)
    bm.free()

    custom_normals = []
    for poly in me.polygons:
        for li in poly.loop_indices:
            vi = me.loops[li].vertex_index
            vco = me.vertices[vi].co
            n = vco - crown_center
            if n.length_squared < 1e-6:
                n = Vector((0.0, 0.0, 1.0))
            else:
                n.normalize()
            custom_normals.append(tuple(n))
    me.normals_split_custom_set(custom_normals)

    mat = bpy.data.materials.new(name=f"{name}_Mat")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    img = bpy.data.images.load(sprite_png_path)
    tex_node = nt.nodes.new("ShaderNodeTexImage")
    tex_node.image = img
    nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(tex_node.outputs["Alpha"], bsdf.inputs["Alpha"])
    bsdf.inputs["Roughness"].default_value = 0.88
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.08

    me.materials.append(mat)
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def process_tree(job):
    tid = job["id"]
    log(f"\n[optimize_trees] Processing {tid} from {job['src']}...")
    clear_scene()
    bpy.ops.import_scene.gltf(filepath=job["src"])

    mesh_objs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if job["keep_obj_prefix"]:
        kept = [o for o in mesh_objs if o.name.startswith(job["keep_obj_prefix"])]
        if not kept:
            kept = [mesh_objs[0]]
        keep_set = set(kept)
        for o in list(bpy.context.scene.objects):
            if o not in keep_set:
                bpy.data.objects.remove(o, do_unlink=True)
        mesh_objs = kept

    for o in mesh_objs:
        apply_all_transforms(o)

    mins, maxs = get_world_bbox(mesh_objs)
    cx = (mins.x + maxs.x) * 0.5
    cy = (mins.y + maxs.y) * 0.5
    min_z = mins.z
    for o in mesh_objs:
        o.location.x -= cx
        o.location.y -= cy
        o.location.z -= min_z
        apply_all_transforms(o)

    if len(mesh_objs) > 1:
        bpy.ops.object.select_all(action="DESELECT")
        for o in mesh_objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = mesh_objs[0]
        bpy.ops.object.join()
    main_obj = bpy.context.view_layer.objects.active or mesh_objs[0]
    me = main_obj.data

    foliage_mat_indices = set()
    branch_mat_indices = set()
    for idx, slot in enumerate(main_obj.material_slots):
        mname = (slot.material.name if slot.material else "").lower()
        if any(tok in mname for tok in job["foliage_mat_tokens"]):
            foliage_mat_indices.add(idx)
        elif "branches" in mname:
            branch_mat_indices.add(idx)

    n_polys = len(me.polygons)
    n_verts = len(me.vertices)
    n_loops = len(me.loops)
    log(f"[optimize_trees] {tid}: polys={n_polys}, verts={n_verts}, foliage_mats={foliage_mat_indices}")

    poly_mats = np.empty(n_polys, dtype=np.int32)
    me.polygons.foreach_get("material_index", poly_mats)
    poly_loop_start = np.empty(n_polys, dtype=np.int32)
    me.polygons.foreach_get("loop_start", poly_loop_start)
    poly_loop_total = np.empty(n_polys, dtype=np.int32)
    me.polygons.foreach_get("loop_total", poly_loop_total)
    loop_verts = np.empty(n_loops, dtype=np.int32)
    me.loops.foreach_get("vertex_index", loop_verts)

    all_coords = np.empty(n_verts * 3, dtype=np.float32)
    me.vertices.foreach_get("co", all_coords)
    all_coords = all_coords.reshape((-1, 3))

    is_foliage_poly = np.isin(poly_mats, list(foliage_mat_indices))
    foliage_first_verts = loop_verts[poly_loop_start[is_foliage_poly]]
    stride = max(1, len(foliage_first_verts) // 160000)
    sampled_vi = np.unique(foliage_first_verts[::stride])
    foliage_pts = all_coords[sampled_vi]

    clusters, cell_size, crown_center = sample_voxel_clusters_numpy(foliage_pts, job["target_clusters"])
    best_cluster = crown_center
    if clusters and not job.get("use_crown_center_sprite"):
        sorted_c = sorted(clusters, key=lambda v: v.z)
        mid_slice = sorted_c[int(len(sorted_c) * 0.45) : int(len(sorted_c) * 0.78)]
        if mid_slice:
            best_cluster = max(mid_slice, key=lambda v: math.hypot(v.x, v.y))
    elif clusters:
        best_cluster = min(clusters, key=lambda v: (v - crown_center).length_squared)
    log(f"[optimize_trees] {tid}: clusters={len(clusters)}, cell={cell_size:.2f}")

    # Pure NumPy sphere crop for branchlet sprite (instantaneous, zero Edit Mode!)
    c_np = np.array([best_cluster.x, best_cluster.y, best_cluster.z], dtype=np.float32)
    inside_vert = np.sum((all_coords - c_np) ** 2, axis=1) <= (job["patch_radius"] ** 2)
    crop_mask = is_foliage_poly & inside_vert[loop_verts[poly_loop_start]]

    sprite_obj = extract_submesh_numpy(
        main_obj, crop_mask, f"{tid}_sprite_crop", all_coords, loop_verts, poly_loop_start, poly_loop_total, poly_mats
    )
    make_foliage_materials_opaque(sprite_obj, foliage_mat_indices)

    # Pure NumPy trunk extraction (dropping multi-million foliage & fine twigs!)
    is_drop_poly = is_foliage_poly.copy()
    if branch_mat_indices:
        is_branch = np.isin(poly_mats, list(branch_mat_indices))
        if int(np.sum(is_branch)) > 50000:
            is_drop_poly |= is_branch
    trunk_obj = extract_submesh_numpy(
        main_obj, ~is_drop_poly, f"{tid}_trunk", all_coords, loop_verts, poly_loop_start, poly_loop_total, poly_mats
    )

    # Delete original 4M-17M poly mesh right away to free memory!
    bpy.data.objects.remove(main_obj, do_unlink=True)

    # Render sprite with trunk hidden
    if trunk_obj:
        trunk_obj.hide_render = True
    os.makedirs(OUT_TMP_DIR, exist_ok=True)
    sprite_png = os.path.join(OUT_TMP_DIR, f"{tid}_sprite.png")
    render_branchlet_sprite(best_cluster, job["patch_radius"], sprite_png)
    bpy.data.objects.remove(sprite_obj, do_unlink=True)
    if trunk_obj:
        trunk_obj.hide_render = False
    log(f"[optimize_trees] {tid}: sprite rendered -> {sprite_png}")

    # Decimate compact trunk object
    if trunk_obj:
        decimate_object_to_tris(trunk_obj, job["trunk_target_tris"])
        for idx in sorted(foliage_mat_indices | branch_mat_indices, reverse=True):
            if idx < len(trunk_obj.material_slots):
                slot = trunk_obj.material_slots[idx]
                mname = (slot.material.name if slot.material else "").lower()
                if any(tok in mname for tok in job["foliage_mat_tokens"]) or idx in foliage_mat_indices:
                    bpy.ops.object.select_all(action="DESELECT")
                    trunk_obj.select_set(True)
                    bpy.context.view_layer.objects.active = trunk_obj
                    trunk_obj.active_material_index = idx
                    bpy.ops.object.material_slot_remove()

    card_radius = cell_size * job["card_scale_mult"]
    canopy_obj = build_crossed_cards_mesh(
        f"{tid}_canopy",
        clusters,
        card_radius,
        crown_center,
        sprite_png,
    )

    bpy.ops.outliner.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)

    out_glb = os.path.join(OUT_TMP_DIR, f"{tid}_raw.glb")
    bpy.ops.object.select_all(action="DESELECT")
    if trunk_obj:
        trunk_obj.select_set(True)
    canopy_obj.select_set(True)
    bpy.context.view_layer.objects.active = canopy_obj
    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_normals=True,
        export_texcoords=True,
        export_materials="EXPORT",
    )
    t_tris = len(trunk_obj.data.polygons) if trunk_obj else 0
    c_tris = len(canopy_obj.data.polygons)
    log(f"[optimize_trees] {tid}: DONE trunk_tris={t_tris}, canopy_tris={c_tris}, total={t_tris + c_tris}")


def main():
    only = os.environ.get("ONLY_TREE", "").strip()
    for job in TREE_JOBS:
        if only and job["id"] != only:
            continue
        process_tree(job)
    log("\n[optimize_trees] All trees exported to " + OUT_TMP_DIR)


if __name__ == "__main__":
    main()
