#!/usr/bin/env python3
"""
Post-processing script for Hyper3D Rodin 3D assets inside Blender 4.x / 5.x.

Usage (CLI):
  blender --background --python scripts/blender/prepare_rodin_asset.py -- \
    --input assets_import/rodin/raw/w_abudhabi_hotel.glb \
    --output assets_import/rodin/w_abudhabi_hotel.glb \
    --category landmark --target-tris 14000 --target-height-m 26.0 \
    --foundation-depth-m 12.0 --emissive-windows

Can also be imported directly inside Blender MCP `execute_blender_code`:
  from prepare_rodin_asset import prepare_rodin_objects
"""

import argparse
import math
import os
import re
import sys

try:
    import bpy
    import bmesh
    from mathutils import Matrix, Vector
except ImportError:
    bpy = None
    bmesh = None
    Matrix = None
    Vector = None


CATEGORY_BUDGETS = {
    "landmark": {"default_tris": 14000, "max_tris": 20000, "default_foundation": 12.0},
    "building": {"default_tris": 3500, "max_tris": 5000, "default_foundation": 12.0},
    "mechanic": {"default_tris": 6000, "max_tris": 8000, "default_foundation": 0.0},
}


def _count_tris(objects):
    total = 0
    for obj in objects:
        if obj.type != "MESH" or not obj.data:
            continue
        for poly in obj.data.polygons:
            vcount = len(poly.vertices)
            if vcount >= 3:
                total += vcount - 2
    return total


def _world_bbox(objects):
    min_v = Vector((float("inf"), float("inf"), float("inf")))
    max_v = Vector((float("-inf"), float("-inf"), float("-inf")))
    found = False
    for obj in objects:
        if obj.type != "MESH":
            continue
        mw = obj.matrix_world
        for corner in obj.bound_box:
            wc = mw @ Vector(corner)
            min_v.x = min(min_v.x, wc.x)
            min_v.y = min(min_v.y, wc.y)
            min_v.z = min(min_v.z, wc.z)
            max_v.x = max(max_v.x, wc.x)
            max_v.y = max(max_v.y, wc.y)
            max_v.z = max(max_v.z, wc.z)
            found = True
    if not found:
        return Vector((0, 0, 0)), Vector((0, 0, 0))
    return min_v, max_v


def _configure_emissive_windows(objects):
    pattern = re.compile(r"(glass|window|led|neon|screen|light|glow|emissive|curtain)", re.IGNORECASE)
    for obj in objects:
        if obj.type != "MESH" or not obj.data:
            continue
        for mat in obj.data.materials:
            if not mat or not mat.use_nodes or not mat.node_tree:
                continue
            if not pattern.search(mat.name or ""):
                continue
            bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
            if not bsdf:
                continue
            if "Emission Color" in bsdf.inputs:
                bsdf.inputs["Emission Color"].default_value = (0.85, 0.92, 1.0, 1.0)
            if "Emission Strength" in bsdf.inputs:
                cur = bsdf.inputs["Emission Strength"].default_value
                bsdf.inputs["Emission Strength"].default_value = max(cur, 0.45)


def prepare_rodin_objects(
    target_height_m=None,
    category="landmark",
    target_tris=None,
    foundation_depth_m=None,
    emissive_windows=False,
    align_wide_x=False,
    meshes=None,
):
    if bpy is None:
        raise RuntimeError("prepare_rodin_objects must run inside Blender (bpy unavailable).")

    preset = CATEGORY_BUDGETS.get(category, CATEGORY_BUDGETS["landmark"])
    resolved_tris = int(target_tris if target_tris is not None else preset["default_tris"])
    resolved_foundation = float(
        foundation_depth_m if foundation_depth_m is not None else preset["default_foundation"]
    )

    if meshes is None:
        meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if not meshes:
        raise RuntimeError("No MESH objects found in scene to prepare.")

    bpy.ops.object.select_all(action="DESELECT")
    for obj in meshes:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    main_obj = bpy.context.view_layer.objects.active

    # Apply existing transforms
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Align widest horizontal footprint along local X axis when requested (e.g. over-track bridges)
    if align_wide_x:
        min_v, max_v = _world_bbox([main_obj])
        if (max_v.y - min_v.y) > (max_v.x - min_v.x):
            main_obj.rotation_euler.z = math.pi * 0.5
            bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)

    # Decimate if exceeding triangle budget (preserve UV seams when supported)
    orig_tris = _count_tris([main_obj])
    if orig_tris > resolved_tris and resolved_tris > 0:
        ratio = max(0.05, min(1.0, float(resolved_tris) / float(orig_tris)))
        mod = main_obj.modifiers.new(name="RodinDecimate", type="DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = ratio
        mod.use_collapse_triangulate = True
        try:
            mod.delimit = {"UV"}
        except Exception:
            pass
        bpy.ops.object.modifier_apply(modifier=mod.name)

    # Uniform scale to real-world metric height (Blender Z-up)
    min_v, max_v = _world_bbox([main_obj])
    cur_h = max(1e-4, max_v.z - min_v.z)
    if target_height_m is not None and float(target_height_m) > 0:
        s = float(target_height_m) / cur_h
        main_obj.scale = (s, s, s)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        min_v, max_v = _world_bbox([main_obj])

    # Align XY center to (0, 0) and base bounding box bottom to Z = 0
    center_x = (min_v.x + max_v.x) * 0.5
    center_y = (min_v.y + max_v.y) * 0.5
    shift = Vector((-center_x, -center_y, -min_v.z))
    main_obj.data.transform(Matrix.Translation(shift))
    main_obj.location = (0.0, 0.0, 0.0)
    main_obj.rotation_euler = (0.0, 0.0, 0.0)

    if emissive_windows:
        _configure_emissive_windows([main_obj])

    # Add buried concrete foundation plinth (-Z in Blender -> -Y in GLTF Y-up)
    if resolved_foundation > 0.05:
        min_v, max_v = _world_bbox([main_obj])
        span_x = max(2.0, (max_v.x - min_v.x) * 0.92)
        span_y = max(2.0, (max_v.y - min_v.y) * 0.92)

        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        bmesh.ops.scale(bm, vec=(span_x, span_y, resolved_foundation), verts=bm.verts)
        bmesh.ops.translate(bm, vec=(0.0, 0.0, -resolved_foundation * 0.5), verts=bm.verts)
        plinth_mesh = bpy.data.meshes.new("RodinFoundationPlinth")
        bm.to_mesh(plinth_mesh)
        bm.free()

        plinth_obj = bpy.data.objects.new("FoundationPlinth", plinth_mesh)
        bpy.context.collection.objects.link(plinth_obj)
        mat_name = "RodinConcreteFoundation"
        mat = bpy.data.materials.get(mat_name) or bpy.data.materials.new(name=mat_name)
        mat.use_nodes = True
        bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if bsdf:
            bsdf.inputs["Base Color"].default_value = (0.19, 0.21, 0.24, 1.0)
            bsdf.inputs["Roughness"].default_value = 0.88
        plinth_obj.data.materials.append(mat)

        bpy.ops.object.select_all(action="DESELECT")
        main_obj.select_set(True)
        plinth_obj.select_set(True)
        bpy.context.view_layer.objects.active = main_obj
        bpy.ops.object.join()

    final_tris = _count_tris([main_obj])
    return {
        "name": main_obj.name,
        "orig_tris": orig_tris,
        "final_tris": final_tris,
        "foundation_depth_m": resolved_foundation,
    }


def _parse_cli_args():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []

    parser = argparse.ArgumentParser(description="Prepare Hyper3D Rodin GLB/FBX for GIOCO F1")
    parser.add_argument("--input", required=True, help="Input model path (.glb/.gltf/.fbx/.obj)")
    parser.add_argument("--output", required=True, help="Output .glb path")
    parser.add_argument("--category", choices=["landmark", "building", "mechanic"], default="landmark")
    parser.add_argument("--target-tris", type=int, default=None)
    parser.add_argument("--target-height-m", type=float, default=None)
    parser.add_argument("--foundation-depth-m", type=float, default=None)
    parser.add_argument("--emissive-windows", action="store_true")
    parser.add_argument("--align-wide-x", action="store_true")
    return parser.parse_args(argv)


def main():
    if bpy is None:
        print("This script must be executed inside Blender: blender --background --python prepare_rodin_asset.py -- ...")
        sys.exit(1)

    args = _parse_cli_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)

    ext = os.path.splitext(args.input)[1].lower()
    if ext in (".glb", ".gltf"):
        bpy.ops.import_scene.gltf(filepath=args.input)
    elif ext == ".fbx":
        bpy.ops.import_scene.fbx(filepath=args.input)
    elif ext == ".obj":
        bpy.ops.wm.obj_import(filepath=args.input)
    else:
        raise ValueError(f"Unsupported input format: {ext}")

    stats = prepare_rodin_objects(
        target_height_m=args.target_height_m,
        category=args.category,
        target_tris=args.target_tris,
        foundation_depth_m=args.foundation_depth_m,
        emissive_windows=args.emissive_windows,
        align_wide_x=args.align_wide_x,
    )

    os.makedirs(os.path.dirname(os.path.abspath(args.output)), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=args.output,
        export_format="GLB",
        export_yup=True,
        export_normals=True,
        export_texcoords=True,
        export_materials="EXPORT",
    )
    print(
        f"[prepare_rodin_asset] OK {args.output}: {stats['orig_tris']} -> {stats['final_tris']} tris "
        f"(foundation -{stats['foundation_depth_m']:.1f}m)"
    )


if __name__ == "__main__":
    main()
