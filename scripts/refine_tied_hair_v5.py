"""DarkAvatar V5.3 — Refine tied-hair hairline (cabelo_preso_coque.glb, cabelo_preso_rabo.glb).

Fixes:
  1. Removes the 6 protruding 42-vert ear-wisp/baby-hair lumps (islands 22..27)
  2. Recesses the 20 thick radial 70-vert "pineapple" strand ropes smoothly into the crown
  3. Reshapes the main scalp cap (Island 0) frontal hairline into a clean drawn arch
     (z_line = 1.696 - 0.018 * (x / 0.075)^2) conformed 3.5..5.5mm outside skull BVH
  4. Applies 1 level of Catmull-Clark Subdivision ONLY on Island 0 for a silky hairline
  5. Leaves Cabelo_Preso_Coque, Cabelo_Preso_Rabo, and Xuxinha_Cetim untouched.

Run:
  blender -b --python scripts/refine_tied_hair_v5.py -- <corpo_glb> <tied_glb_1> [tied_glb_2 ...]
"""
import math
import os
import sys

import bpy
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
CORPO_GLB = argv[0] if len(argv) > 0 else "assets/models/corpo.glb"
TIED_GLBS = argv[1:] if len(argv) > 1 else [
    "assets/models/cabelo_preso_coque.glb",
    "assets/models/cabelo_preso_rabo.glb",
]


def _smoothstep(e0, e1, x):
    if e1 == e0:
        return 0.0
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3.0 - 2.0 * t)


def build_body_bvh(corpo_glb):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=corpo_glb)
    body = bpy.data.objects["Avatar_Corpo_Base"]
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bm.transform(body.matrix_world)
    bm.normal_update()
    bvh = BVHTree.FromBMesh(bm)
    return bm, bvh


def find_islands(bm):
    bm.verts.ensure_lookup_table()
    vis = set()
    islands = []
    for v in bm.verts:
        if v.index in vis:
            continue
        stack = [v]
        comp = []
        vis.add(v.index)
        while stack:
            cur = stack.pop()
            comp.append(cur)
            for e in cur.link_edges:
                o = e.other_vert(cur)
                if o.index not in vis:
                    vis.add(o.index)
                    stack.append(o)
        islands.append(comp)
    islands.sort(key=len, reverse=True)
    return islands


def conform_to_skull(p, bvh, skull_ref, min_sd, max_sd=None, pull_factor=0.75):
    loc, nrm, _, _ = bvh.find_nearest(p)
    if loc is None:
        return p
    n_out = nrm.normalized()
    if (loc - skull_ref).dot(n_out) < 0.0:
        n_out = -n_out
    sd = (p - loc).dot(n_out)
    if sd < min_sd:
        return loc + n_out * min_sd
    if max_sd is not None and sd > max_sd:
        target_sd = max_sd + (sd - max_sd) * (1.0 - pull_factor)
        return loc + n_out * target_sd
    return p


def refine_one(glb_path, body_bvh):
    print(f"\n[V5.3] Refining tied hair {glb_path} ...", flush=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=glb_path)

    ico = bpy.data.objects.get("Icosphere")
    if ico and ico.type == "MESH" and len(ico.data.vertices) == 42:
        bpy.data.objects.remove(ico, do_unlink=True)

    base = bpy.data.objects.get("Cabelo_Preso_Base")
    if not base:
        print("  SKIP: Cabelo_Preso_Base not found")
        return

    arm = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
    skull_ref = Vector((0.0, 0.01, 1.60))
    mw = base.matrix_world
    mwi = mw.inverted()

    bm = bmesh.new()
    bm.from_mesh(base.data)
    islands = find_islands(bm)
    print(f"  initial islands={len(islands)} sizes={[len(c) for c in islands[:10]]} ... {[len(c) for c in islands[-6:]]}")

    to_delete = []
    cap_vert_indices = set()
    removed_lumps = 0
    recessed_ropes = 0

    # Canonical unified widow's-peak hairline (EXACT same curve as loose hair & buzzcut!)
    def widow_peak_z(x):
        ax = abs(x)
        peak = -0.0085 * math.exp(-((ax / 0.017) ** 2))
        temple = 0.0040 * math.exp(-(((ax - 0.040) / 0.018) ** 2))
        side_drop = -0.026 * _smoothstep(0.038, 0.076, ax)
        return 1.699 + peak + temple + side_drop

    for idx, comp in enumerate(islands):
        n = len(comp)
        if idx == 0:
            # Main smooth scalp cap (493 verts)
            boundary_set = {v.index for v in comp if any(e.is_boundary for e in v.link_edges)}
            for v in comp:
                cap_vert_indices.add(v.index)
                p = mw @ v.co
                # Smoothly shape frontal hairline border into exact widow's-peak arch
                if p.y < -0.068 and p.z > 1.640:
                    z_line = widow_peak_z(p.x)
                    if v.index in boundary_set and abs(p.x) < 0.084:
                        p.z = z_line
                    elif p.z < z_line:
                        p.z = z_line + 0.001
                    elif p.z < z_line + 0.030:
                        pull = _smoothstep(z_line + 0.030, z_line, p.z) * 0.55
                        p.z = p.z * (1.0 - pull) + max(p.z, z_line + 0.003) * pull
                    p = conform_to_skull(p, body_bvh, skull_ref, min_sd=0.0022, max_sd=0.0044, pull_factor=0.90)
                else:
                    p = conform_to_skull(p, body_bvh, skull_ref, min_sd=0.0022, max_sd=0.0068, pull_factor=0.75)
                v.co = mwi @ p
        elif 40 <= n <= 46:
            # Delete awkward protruding ear-wisp/baby-hair lumps (islands 22..27)
            pts = [mw @ v.co for v in comp]
            avg_x = sum(abs(p.x) for p in pts) / len(pts)
            avg_y = sum(p.y for p in pts) / len(pts)
            if avg_x > 0.062 and avg_y < -0.015:
                to_delete.extend(comp)
                removed_lumps += 1
        elif 58 <= n <= 85:
            # Recess thick radial "pineapple" strand ropes strictly ABOVE widow's-peak & flush into cap (NO forehead triangles!)
            recessed_ropes += 1
            for v in comp:
                p = mw @ v.co
                if p.y < -0.045 and p.z > 1.635:
                    z_line = widow_peak_z(p.x)
                    if p.z < z_line + 0.008:
                        p.z = z_line + 0.008
                    p.y += 0.010 * _smoothstep(-0.045, -0.105, p.y)
                    p = conform_to_skull(p, body_bvh, skull_ref, min_sd=0.0014, max_sd=0.0030, pull_factor=0.96)
                else:
                    p = conform_to_skull(p, body_bvh, skull_ref, min_sd=0.0018, max_sd=0.0052, pull_factor=0.82)
                v.co = mwi @ p
        else:
            # Top tiny cap disk (56 verts) — seat slightly BELOW crown surface so it never makes a dark center stripe
            for v in comp:
                p = mw @ v.co
                p = conform_to_skull(p, body_bvh, skull_ref, min_sd=0.0012, max_sd=0.0028, pull_factor=0.95)
                v.co = mwi @ p

    # Store integer indices BEFORE creating int layer (which reallocates BMVert pointers in bmesh!)
    delete_indices = {v.index for v in to_delete}
    cap_layer = bm.verts.layers.int.new("is_main_cap")
    bm.verts.ensure_lookup_table()
    for v in bm.verts:
        v[cap_layer] = 1 if v.index in cap_vert_indices else 0

    del_verts = [v for v in bm.verts if v.index in delete_indices]
    if del_verts:
        bmesh.ops.delete(bm, geom=del_verts, context="VERTS")

    bm.normal_update()
    bm.to_mesh(base.data)
    bm.free()
    base.data.update()
    print(f"  removed_lumps={removed_lumps}, recessed_ropes={recessed_ropes}")

    # Split main cap (Island 0) -> Subsurf(1) -> join back with ropes
    bm_cap = bmesh.new()
    bm_cap.from_mesh(base.data)
    cap_l = bm_cap.verts.layers.int.get("is_main_cap")
    del_non_cap = [v for v in bm_cap.verts if v[cap_l] == 0]
    if del_non_cap:
        bmesh.ops.delete(bm_cap, geom=del_non_cap, context="VERTS")
    cap_me = bpy.data.meshes.new("Cabelo_Preso_Cap_Sub")
    bm_cap.to_mesh(cap_me)
    bm_cap.free()

    bm_ropes = bmesh.new()
    bm_ropes.from_mesh(base.data)
    ropes_l = bm_ropes.verts.layers.int.get("is_main_cap")
    del_cap = [v for v in bm_ropes.verts if v[ropes_l] == 1]
    if del_cap:
        bmesh.ops.delete(bm_ropes, geom=del_cap, context="VERTS")
    bm_ropes.to_mesh(base.data)
    bm_ropes.free()

    for m in base.data.materials:
        cap_me.materials.append(m)
    cap_obj = bpy.data.objects.new("Cabelo_Preso_Cap_Sub", cap_me)
    bpy.context.scene.collection.objects.link(cap_obj)
    cap_obj.matrix_world = base.matrix_world.copy()
    cap_obj.parent = base.parent

    # Smooth subdivide ONLY Island 0 (Catmull-Clark level 1, idempotent — skip if already subdivided)
    if len(cap_obj.data.vertices) < 1500:
        bpy.ops.object.select_all(action="DESELECT")
        cap_obj.select_set(True)
        bpy.context.view_layer.objects.active = cap_obj
        sub = cap_obj.modifiers.new("SubsurfCap", "SUBSURF")
        sub.levels = 1
        sub.render_levels = 1
        sub.boundary_smooth = "ALL"
        bpy.ops.object.modifier_apply(modifier=sub.name)
    else:
        print(f"  skipping Subsurf (already subdivided: {len(cap_obj.data.vertices)} verts)")

    # Re-conform subdivided cap closely & SEAL center seam (x=0) so ZERO white skin slit appears on top!
    cmw = cap_obj.matrix_world
    cmwi = cmw.inverted()
    for v in cap_obj.data.vertices:
        p = cmw @ v.co
        if p.z > 1.640 and abs(p.x) < 0.0085:
            p.x = 0.0
        if p.y < -0.068 and p.z > 1.640:
            p = conform_to_skull(p, body_bvh, skull_ref, min_sd=0.0020, max_sd=0.0038, pull_factor=0.88)
        elif p.z > 1.650:
            p = conform_to_skull(p, body_bvh, skull_ref, min_sd=0.0020, max_sd=0.0062, pull_factor=0.78)
        v.co = cmwi @ p
    cap_obj.data.update()

    # Copy Head group + join back into Cabelo_Preso_Base
    if "mixamorig:Head" not in cap_obj.vertex_groups:
        cap_obj.vertex_groups.new(name="mixamorig:Head")
    vg_cap_h = cap_obj.vertex_groups["mixamorig:Head"]
    vg_cap_h.add(list(range(len(cap_obj.data.vertices))), 1.0, "REPLACE")

    bpy.ops.object.select_all(action="DESELECT")
    cap_obj.select_set(True)
    base.select_set(True)
    bpy.context.view_layer.objects.active = base
    bpy.ops.object.join()

    # Seal any remaining center-part gap across ALL cap/rope vertices near x=0 above z=1.66
    bm_seal = bmesh.new()
    bm_seal.from_mesh(base.data)
    mw_s = base.matrix_world
    mwi_s = mw_s.inverted()
    for v in bm_seal.verts:
        p = mw_s @ v.co
        if p.z > 1.655 and abs(p.x) < 0.008:
            p.x = 0.0
            v.co = mwi_s @ p
    bm_seal.normal_update()
    bm_seal.to_mesh(base.data)
    bm_seal.free()
    base.data.update()

    # Ensure smooth shading, FULL radial crown normal unification (eliminates dark vertical center stripe!), and Head=1.0 skinning
    for poly in base.data.polygons:
        poly.use_smooth = True
    base.data.calc_normals_split()
    crown_c = Vector((0.0, 0.005, 1.62))
    nrms_out = []
    bm_mw_n = base.matrix_world
    for l in base.data.loops:
        v = base.data.vertices[l.vertex_index]
        p = bm_mw_n @ v.co
        if p.z > 1.645:
            rad = (p - crown_c).normalized()
            w = _smoothstep(1.645, 1.705, p.z) * 0.96
            nrms_out.append(l.normal.lerp(rad, w).normalized())
        else:
            nrms_out.append(l.normal.copy())
    base.data.use_auto_smooth = True
    base.data.normals_split_custom_set(nrms_out)
    for vg in list(base.vertex_groups):
        if vg.name != "mixamorig:Head":
            for v in base.data.vertices:
                vg.remove([v.index])
    vg_h = base.vertex_groups.get("mixamorig:Head") or base.vertex_groups.new(name="mixamorig:Head")
    vg_h.add(list(range(len(base.data.vertices))), 1.0, "REPLACE")
    base.data.update()

    if arm and not any(m.type == "ARMATURE" for m in base.modifiers):
        am = base.modifiers.new("Armature", "ARMATURE")
        am.object = arm

    print(f"  final Cabelo_Preso_Base: verts={len(base.data.vertices)} polys={len(base.data.polygons)}")

    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format="GLB",
        export_image_format="AUTO",
        export_normals=True,
        export_tangents=False,
        export_morph=False,
        export_skins=True,
        export_apply=False,
        export_yup=True,
        export_materials="EXPORT",
    )
    print(f"  exported {glb_path}: {os.path.getsize(glb_path) // 1024}KB")


def main():
    body_bm, body_bvh = build_body_bvh(CORPO_GLB)
    for glb in TIED_GLBS:
        refine_one(glb, body_bvh)
    body_bm.free()
    print("\n[V5.3] Tied hair refinement complete!")


if __name__ == "__main__":
    main()
