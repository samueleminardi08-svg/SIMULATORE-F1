"""
Esporta SPALTI/Free+Grandstand.fbx in un modulo GLB normalizzato e leggero:
- Fronte (seggiolini bassi) orientato verso +Z in glTF/Three.js (-Y in Blender)
- Campata (12.4m) lungo X, profondita (~9.25m) lungo Z
- Centro X/Z a 0 e appoggio a terra minY = 0
- Decimate leggero sui seggiolini (Paint - Sand Beige) per 60 FPS
"""

import math
import os
import sys
import bpy
import mathutils

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
FBX_PATH = os.path.join(ROOT, "SPALTI", "Free+Grandstand.fbx")
OUT_RAW = os.path.join(ROOT, "scripts", "blender", "_tmp_grandstand_raw.glb")

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=FBX_PATH)

meshes = [o for o in bpy.data.objects if o.type == "MESH"]
if not meshes:
    raise RuntimeError("Nessuna mesh trovata in Free+Grandstand.fbx")

# Ruota +90 deg attorno a Z: -X (fronte) -> -Y_bl (+Z_gltf), Y (12.4m span) -> X_bl (+X_gltf)
rot_z90 = mathutils.Matrix.Rotation(math.pi * 0.5, 4, "Z")
for obj in meshes:
    obj.matrix_world = rot_z90 @ obj.matrix_world

bpy.context.view_layer.update()

# Calcola bounding box combinato in world space
min_x = min_y = min_z = float("inf")
max_x = max_y = max_z = float("-inf")
for obj in meshes:
    for corner in obj.bound_box:
        wc = obj.matrix_world @ mathutils.Vector(corner)
        min_x = min(min_x, wc.x)
        max_x = max(max_x, wc.x)
        min_y = min(min_y, wc.y)
        max_y = max(max_y, wc.y)
        min_z = min(min_z, wc.z)
        max_z = max(max_z, wc.z)

cx = 0.5 * (min_x + max_x)
cy = 0.5 * (min_y + max_y)
trans = mathutils.Matrix.Translation((-cx, -cy, -min_z))
for obj in meshes:
    obj.matrix_world = trans @ obj.matrix_world

bpy.context.view_layer.update()

# Applica tutte le trasformazioni
bpy.ops.object.select_all(action="DESELECT")
for obj in meshes:
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

# Riduce i poligoni dei seggiolini (Paint - Sand Beige) per mantenere i 60 FPS
seats = bpy.data.objects.get("Paint - Sand Beige")
if seats and seats.type == "MESH":
    bpy.ops.object.select_all(action="DESELECT")
    seats.select_set(True)
    bpy.context.view_layer.objects.active = seats
    mod = seats.modifiers.new(name="DecimateSeats", type="DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = 0.25
    bpy.ops.object.modifier_apply(modifier=mod.name)
    print("Seats decimated polys:", len(seats.data.polygons))

# Ripulisci/ottimizza materiali per Three.js
for mat in bpy.data.materials:
    if not mat or not mat.node_tree:
        continue
    bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if not bsdf:
        continue
    mname = mat.name.lower()
    if "paint" in mname or "sand" in mname:
        # Base neutra chiara per permettere tinting con instanceColor
        for link in list(bsdf.inputs["Base Color"].links):
            mat.node_tree.links.remove(link)
        bsdf.inputs["Base Color"].default_value = (0.88, 0.90, 0.92, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.65
        bsdf.inputs["Metallic"].default_value = 0.05
    elif "glass" in mname:
        bsdf.inputs["Base Color"].default_value = (0.72, 0.84, 0.94, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.14
        bsdf.inputs["Metallic"].default_value = 0.08
        if "Alpha" in bsdf.inputs:
            bsdf.inputs["Alpha"].default_value = 0.35
        mat.blend_method = "BLEND"
    elif "metal" in mname:
        bsdf.inputs["Roughness"].default_value = 0.52
        bsdf.inputs["Metallic"].default_value = 0.65
    elif "concrete" in mname:
        bsdf.inputs["Roughness"].default_value = 0.86
        bsdf.inputs["Metallic"].default_value = 0.04

os.makedirs(os.path.dirname(OUT_RAW), exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=OUT_RAW,
    export_format="GLB",
    use_selection=False,
    export_apply=True,
    export_materials="EXPORT",
    export_yup=True,
)
print("Exported raw GLB:", OUT_RAW)
