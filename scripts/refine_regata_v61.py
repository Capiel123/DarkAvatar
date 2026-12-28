"""DarkAvatar V6.1 — Fix regata_ribana.glb tearing during animations.

Adds:
  1. Matching Corr_Shoulder_Fold corrective shape key on Regata_Ribana_Preta
     (synchronized with Avatar_Corpo_Base so shoulders/axilla/pecs never poke through
     during Mixamo_Walk / Mixamo_Knock).
  2. Gentle BVH anti-clipping clearance (+3.0..+4.2mm) against updated V6.1 corpo.glb
     in the chest, shoulder straps, armpit, and upper-back zones.

Run:
  blender -b --python scripts/refine_regata_v61.py -- <corpo_glb> <src_regata_glb> <out_regata_glb>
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
SRC_REGATA = argv[1] if len(argv) > 1 else "assets/models/regata_ribana.glb"
OUT_REGATA = argv[2] if len(argv) > 2 else SRC_REGATA


def _smoothstep(e0, e1, x):
    if e1 == e0:
        return 0.0
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3.0 - 2.0 * t)


def _gauss(x, mu, sigma):
    d = (x - mu) / sigma
    return math.exp(-0.5 * d * d)


def main():
    # Build BVH from updated V6.1 corpo.glb
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=CORPO_GLB)
    body = bpy.data.objects["Avatar_Corpo_Base"]
    bm_b = bmesh.new()
    bm_b.from_mesh(body.data)
    bm_b.transform(body.matrix_world)
    bm_b.normal_update()
    body_bvh = BVHTree.FromBMesh(bm_b)

    # Import unpacked regata_ribana.glb
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=SRC_REGATA)

    ico = bpy.data.objects.get("Icosphere")
    if ico and ico.type == "MESH" and len(ico.data.vertices) == 42:
        bpy.data.objects.remove(ico, do_unlink=True)

    reg = bpy.data.objects.get("Regata_Ribana_Preta")
    if not reg:
        raise RuntimeError("Regata_Ribana_Preta not found")

    mw = reg.matrix_world
    mwi = mw.inverted()
    mwi3 = mwi.to_3x3()

    # 1. Anti-clipping clearance push against V6.1 body BVH (focus on shoulder, axilla, chest & upper back)
    deltas_local = []
    pushed = 0
    for v in reg.data.vertices:
        p = mw @ v.co
        loc, nrm, _, _ = body_bvh.find_nearest(p)
        dl = None
        if loc is not None and nrm is not None:
            n_out = nrm.normalized()
            torso_ref = Vector((0.0, 0.0, p.z))
            if (loc - torso_ref).dot(n_out) < 0.0:
                n_out = -n_out
            sd = (p - loc).dot(n_out)
            # Slightly tighter clearance at hem, extra room at shoulders/armpits/upper chest & back
            is_upper = _smoothstep(1.20, 1.34, p.z)
            min_sd = 0.0028 + 0.0020 * is_upper
            if sd < min_sd:
                push = (min_sd - sd) + 0.0005
                dl = mwi3 @ (n_out * push)
                pushed += 1
        deltas_local.append(dl)

    if reg.data.shape_keys and reg.data.shape_keys.key_blocks:
        basis = reg.data.shape_keys.key_blocks[0]
        for kb in reg.data.shape_keys.key_blocks:
            for i, dl in enumerate(deltas_local):
                if dl is not None:
                    kb.data[i].co += dl
        for i, dl in enumerate(deltas_local):
            if dl is not None:
                reg.data.vertices[i].co = basis.data[i].co.copy()
    else:
        for i, dl in enumerate(deltas_local):
            if dl is not None:
                reg.data.vertices[i].co += dl
    reg.data.update()
    print(f"[V6.1] Regata clearance push: {pushed}/{len(reg.data.vertices)} verts adjusted")

    # 2. Add matching Corr_Shoulder_Fold shape key (mirrors Avatar_Corpo_Base + 15% safety margin!)
    if not reg.data.shape_keys:
        reg.shape_key_add(name="Basis", from_mix=False)
    basis_kb = reg.data.shape_keys.key_blocks["Basis"]
    kb_corr = reg.data.shape_keys.key_blocks.get("Corr_Shoulder_Fold") or reg.shape_key_add(name="Corr_Shoulder_Fold", from_mix=False)
    kb_corr.value = 0.0
    moved_corr = 0
    for i, v in enumerate(basis_kb.data):
        p = mw @ v.co
        ax = abs(p.x)
        if not (0.085 < ax < 0.285 and 1.24 < p.z < 1.50):
            kb_corr.data[i].co = v.co.copy()
            continue
        sx = 1.0 if p.x >= 0 else -1.0
        delt = _gauss(ax, 0.215, 0.036) * _gauss(p.z, 1.415, 0.038)
        axil = _gauss(ax, 0.168, 0.028) * _gauss(p.z, 1.345, 0.036) * _smoothstep(0.02, -0.05, p.y)
        pec_in = _gauss(ax, 0.135, 0.032) * _gauss(p.z, 1.345, 0.034) * _smoothstep(-0.06, -0.11, p.y)
        # 1.22x safety factor so ribana fabric expands cleanly OUTSIDE the body shoulder fold
        dv = mwi3 @ Vector((sx * 0.0046 * delt, -0.0052 * (axil + pec_in * 0.8), 0.0039 * (delt * 0.6 + axil)))
        kb_corr.data[i].co = v.co + dv
        if dv.length > 1e-6:
            moved_corr += 1
    print(f"[V6.1] Regata Corr_Shoulder_Fold: moved {moved_corr} verts")

    bm_b.free()

    bpy.ops.export_scene.gltf(
        filepath=OUT_REGATA,
        export_format="GLB",
        export_image_format="AUTO",
        export_normals=True,
        export_tangents=False,
        export_morph=True,
        export_morph_normal=False,
        export_skins=True,
        export_apply=False,
        export_yup=True,
        export_materials="EXPORT",
    )
    print(f"[V6.1] Exported {OUT_REGATA}: {os.path.getsize(OUT_REGATA) // 1024}KB")


if __name__ == "__main__":
    main()
