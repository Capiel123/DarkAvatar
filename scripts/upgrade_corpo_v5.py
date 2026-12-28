"""DarkAvatar V5.0 — Headless Blender 4.0.2 upgrade for corpo.glb.

Applies:
  1. Forehead skin weight cleanup (100% Head above bz=1.56 before Jaw weights)
  2. Anatomical nose bridge straightening & tip refinement, tucked ears, closed neutral mouth,
     subtle hooded upper eyelid relaxation, upper back (lats/traps) + glutes volume upgrade
  3. Fuller straight-arched eyebrows offset safely (+3.2..+4.2mm) off brow ridge via BVHTree
  4. Facial rig bones (Eye_L, Eye_R, Brow_L, Brow_R, Jaw) + skinning
  5. Living eye texture repaint (dark-espresso iris + baked upper-eyelid shadow) + Avatar_Cornea
     shell & moist lower tear meniscus
  6. Custom split normals on face transferred from smooth ellipsoid (Arcane sculpted shading)
  7. Neutral-olive skin albedo recalibration + low-opacity blood-flow/subtone masks +
     downscaled WebP normal/roughness + baked assets/textures/avatar_skin_thickness.webp
  8. 15-bone hair chains (3 segments per strand), smooth continuous weights, crown anti-float
     snap, unified top crown normals, soft feathered frontal hairline RGBA, and
     assets/textures/hair_flow_map.webp

Run:
  blender -b --python scripts/upgrade_corpo_v5.py -- <unpacked_corpo_glb> <out_corpo_glb> <textures_dir> <field_dir>
"""
import math
import os
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

import bpy
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
SRC_GLB = argv[0] if len(argv) > 0 else "assets/models/corpo.glb"
DST_GLB = argv[1] if len(argv) > 1 else "assets/models/corpo.glb"
TEX_DIR = argv[2] if len(argv) > 2 else "assets/textures"
FIELD_DIR = argv[3] if len(argv) > 3 else os.path.dirname(os.path.abspath(__file__))

os.makedirs(TEX_DIR, exist_ok=True)
sys.path.insert(0, FIELD_DIR)
from body_v5_field import body_v5_delta_blender, _gauss, _smoothstep


def apply_vertex_delta(obj, delta_fn):
    """Apply delta_fn(world_co) -> Vector or (dx,dy,dz) to Basis & all relative Shape Keys."""
    mw = obj.matrix_world
    mwi = mw.inverted()
    mwi3 = mwi.to_3x3()
    me = obj.data
    n = len(me.vertices)
    deltas_local = []
    moved = 0
    for i in range(n):
        w = mw @ me.vertices[i].co
        d = delta_fn(w)
        if d is None:
            deltas_local.append(None)
            continue
        dx, dy, dz = d
        if abs(dx) < 1e-7 and abs(dy) < 1e-7 and abs(dz) < 1e-7:
            deltas_local.append(None)
            continue
        dl = mwi3 @ Vector((dx, dy, dz))
        deltas_local.append(dl)
        moved += 1

    if me.shape_keys and me.shape_keys.key_blocks:
        basis = me.shape_keys.key_blocks[0]
        # Update Basis and EVERY relative shape key so morph offsets remain intact
        for kb in me.shape_keys.key_blocks:
            for i, dl in enumerate(deltas_local):
                if dl is not None:
                    kb.data[i].co += dl
        for i, dl in enumerate(deltas_local):
            if dl is not None:
                me.vertices[i].co = basis.data[i].co.copy()
    else:
        for i, dl in enumerate(deltas_local):
            if dl is not None:
                me.vertices[i].co += dl

    me.update()
    return moved


def build_world_bvh(obj):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.transform(obj.matrix_world)
    bm.normal_update()
    bvh = BVHTree.FromBMesh(bm)
    return bm, bvh


def dilate_rgb(arr, mask, iters=8):
    """Simple fast NumPy seam dilation filling transparent/unwritten texels."""
    out = arr.copy()
    valid = mask.copy()
    for _ in range(iters):
        if valid.all():
            break
        acc = np.zeros_like(out, dtype=np.float32)
        cnt = np.zeros(valid.shape, dtype=np.float32)
        for dy, dx in [(-1, 0), (1, 0), (0, -1), (0, 1)]:
            sv = np.roll(np.roll(valid, dy, axis=0), dx, axis=1)
            sa = np.roll(np.roll(out, dy, axis=0), dx, axis=1)
            acc += sa * sv[..., None]
            cnt += sv
        fill = (~valid) & (cnt > 0)
        if not fill.any():
            break
        out[fill] = acc[fill] / cnt[fill, None]
        valid[fill] = True
    return out


def rasterize_vertex_scalar_to_uv(obj, values, size=512):
    """Barycentric rasterizer of per-vertex scalar array -> UV image (H, W) float32 + mask."""
    me = obj.data
    uv_layer = me.uv_layers.active.data
    img = np.zeros((size, size), dtype=np.float32)
    mask = np.zeros((size, size), dtype=bool)
    for poly in me.polygons:
        lis = poly.loop_indices
        if len(lis) < 3:
            continue
        # Triangulate fan
        for t in range(1, len(lis) - 1):
            i0, i1, i2 = lis[0], lis[t], lis[t + 1]
            v0 = me.loops[i0].vertex_index
            v1 = me.loops[i1].vertex_index
            v2 = me.loops[i2].vertex_index
            p0 = uv_layer[i0].uv
            p1 = uv_layer[i1].uv
            p2 = uv_layer[i2].uv
            # Note: image row 0 is top (PIL convention), Blender UV v=0 is bottom
            x0, y0 = p0.x * (size - 1), (1.0 - p0.y) * (size - 1)
            x1, y1 = p1.x * (size - 1), (1.0 - p1.y) * (size - 1)
            x2, y2 = p2.x * (size - 1), (1.0 - p2.y) * (size - 1)
            minx = max(0, int(math.floor(min(x0, x1, x2))))
            maxx = min(size - 1, int(math.ceil(max(x0, x1, x2))))
            miny = max(0, int(math.floor(min(y0, y1, y2))))
            maxy = min(size - 1, int(math.ceil(max(y0, y1, y2))))
            denom = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
            if abs(denom) < 1e-8 or minx > maxx or miny > maxy:
                continue
            xs = np.arange(minx, maxx + 1, dtype=np.float32)[None, :]
            ys = np.arange(miny, maxy + 1, dtype=np.float32)[:, None]
            w0 = ((y1 - y2) * (xs - x2) + (x2 - x1) * (ys - y2)) / denom
            w1 = ((y2 - y0) * (xs - x2) + (x0 - x2) * (ys - y2)) / denom
            w2 = 1.0 - w0 - w1
            inside = (w0 >= -0.02) & (w1 >= -0.02) & (w2 >= -0.02)
            if not inside.any():
                continue
            val = w0 * values[v0] + w1 * values[v1] + w2 * values[v2]
            sub = img[miny:maxy + 1, minx:maxx + 1]
            subm = mask[miny:maxy + 1, minx:maxx + 1]
            sub[inside] = val[inside]
            subm[inside] = True
    return img, mask


def blender_img_to_pil(bl_img):
    w, h = bl_img.size[0], bl_img.size[1]
    arr = np.array(bl_img.pixels[:], dtype=np.float32).reshape(h, w, 4)
    # Flip Y: Blender pixel row 0 is bottom; PIL row 0 is top
    arr = np.flipud(np.clip(arr, 0.0, 1.0))
    return Image.fromarray((arr * 255.0 + 0.5).astype(np.uint8), mode="RGBA")


def replace_blender_image_with_pil(bl_img, pil_img, tmp_path, colorspace=None):
    pil_img.save(tmp_path, format="PNG")
    bl_img.filepath = tmp_path
    bl_img.filepath_raw = tmp_path
    bl_img.reload()
    bl_img.pack()
    if colorspace:
        bl_img.colorspace_settings.name = colorspace


def main():
    tmp_dir = os.path.join(os.path.dirname(os.path.abspath(DST_GLB)), "..", "..", "tmp_v5_tex")
    # Keep temp textures inside FIELD_DIR (scratch dir), never inside repo!
    tmp_dir = os.path.join(FIELD_DIR, "tex_v5_tmp")
    os.makedirs(tmp_dir, exist_ok=True)

    print(f"[V5] Importing {SRC_GLB} ...")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=SRC_GLB)

    # Remove glTF display-shape Icosphere if present so it never pollutes export
    ico = bpy.data.objects.get("Icosphere")
    if ico and ico.type == "MESH" and len(ico.data.vertices) == 42:
        bpy.data.objects.remove(ico, do_unlink=True)

    arm = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
    body = bpy.data.objects["Avatar_Corpo_Base"]
    legs = bpy.data.objects["Avatar_Corpo_Pernas"]
    eyes = bpy.data.objects["Avatar_Olhos"]
    brows = bpy.data.objects["Avatar_Sobrancelhas"]
    lashes = bpy.data.objects["Avatar_Cilios"]
    hair = bpy.data.objects["Cabelo_Longo_2B"]
    root_cap = bpy.data.objects["Cabelo_Longo_Base_Raiz"]
    beard = bpy.data.objects["Marca_Barba"]

    # ------------------------------------------------------------------
    # 1. ANATOMICAL DEFORMATIONS (face + nose + ears + mouth + lids + back/glutes)
    # ------------------------------------------------------------------
    print("[V5] Step 2A: Anatomical sculpting on Avatar_Corpo_Base & Pernas ...")

    def face_and_body_delta(p):
        bx, by, bz = p.x, p.y, p.z
        ax = abs(bx)
        dx, dy, dz = body_v5_delta_blender(bx, by, bz)

        # Nose bridge straightening (fills concavity around bz=1.622..1.644) & refined tip
        if 1.590 < bz < 1.650 and ax < 0.025 and by < -0.140:
            # Straighten bridge (y goes more negative = forward!)
            bridge_z = _smoothstep(1.608, 1.620, bz) * (1.0 - _smoothstep(1.640, 1.649, bz))
            bridge_x = _gauss(ax, 0.0, 0.009)
            bridge_y = _smoothstep(-0.146, -0.156, by)
            # Target linear interpolation from glabella (-0.1558 at z=1.645) to tip (-0.1745 at z=1.603)
            # pushes scooped dip around z=1.625..1.638 forward cleanly by ~2.5..3.5mm
            t_lin = max(0.0, min(1.0, (1.645 - bz) / (1.645 - 1.603)))
            target_y = -0.1558 + t_lin * (-0.1745 - (-0.1558))
            if by > target_y:
                dy += (target_y - by) * 0.72 * bridge_z * bridge_x * bridge_y
            # Subtle broadening of straight bridge so it looks noble rather than pinched
            if ax > 0.002 and ax < 0.012:
                dx += (1.0 if bx > 0 else -1.0) * 0.0011 * bridge_z * _gauss(ax, 0.006, 0.003) * bridge_y

            # Tip refinement: slightly sharper balanced projection, gently tuck wide alar wings
            tip_w = _gauss(bz, 1.6035, 0.0055) * _gauss(ax, 0.0, 0.0085) * _smoothstep(-0.160, -0.170, by)
            dy -= 0.0014 * tip_w
            dz += 0.0007 * tip_w
            alar_w = _gauss(bz, 1.599, 0.0055) * _gauss(ax, 0.0155, 0.0045) * _smoothstep(-0.150, -0.162, by)
            dx -= (1.0 if bx > 0 else -1.0) * 0.0012 * alar_w

        # Ears: tuck outer helix closer to skull (matching 230900 & 230940 photos)
        if 1.578 < bz < 1.664 and ax > 0.072 and -0.068 < by < 0.025:
            ear_z = _smoothstep(1.578, 1.595, bz) * (1.0 - _smoothstep(1.648, 1.664, bz))
            ear_x = _smoothstep(0.072, 0.091, ax)
            ear_y = _smoothstep(0.022, -0.010, by) * _smoothstep(-0.068, -0.045, by)
            # Stronger tuck on upper helix where ears flare most
            upper_boost = 0.78 + 0.36 * _smoothstep(1.615, 1.645, bz)
            tuck = 0.0052 * ear_z * ear_x * ear_y * upper_boost
            dx -= (1.0 if bx > 0 else -1.0) * tuck

        # Neutral relaxed closed mouth: gently seal any inner parting & balance upper lip
        if 1.564 < bz < 1.591 and ax < 0.030 and by < -0.145:
            lip_x = _gauss(ax, 0.0, 0.015) * (1.0 - _smoothstep(0.023, 0.030, ax))
            lip_y = _smoothstep(-0.148, -0.159, by)
            # Bring upper lip vermilion slightly down/forward & lower lip slightly up/inward
            if bz >= 1.578:
                ul = _gauss(bz, 1.5815, 0.004)
                dz -= 0.0011 * ul * lip_x * lip_y
                dy -= 0.0013 * ul * lip_x * lip_y
            else:
                ll = _gauss(bz, 1.5750, 0.0038)
                dz += 0.0011 * ll * lip_x * lip_y

        # Subtle hooded-almond upper eyelid relaxation (gentle, keeps dark iris fully open)
        if 1.637 < bz < 1.651 and 0.014 < ax < 0.045 and by < -0.132:
            lid_x = _gauss(ax, 0.0293, 0.009)
            lid_z = _gauss(bz, 1.6435, 0.0036)
            lid_y = _smoothstep(-0.133, -0.140, by)
            dz -= 0.00045 * lid_x * lid_z * lid_y
            dy -= 0.00025 * lid_x * lid_z * lid_y

        return dx, dy, dz

    moved_body = apply_vertex_delta(body, face_and_body_delta)
    moved_legs = apply_vertex_delta(legs, lambda p: body_v5_delta_blender(p.x, p.y, p.z))
    print(f"  moved body verts={moved_body}, legs verts={moved_legs}")

    # Nudge Marca_Barba slightly to follow closed mouth / cheek silhouette
    def beard_delta(p):
        dx, dy, dz = 0.0, 0.0, 0.0
        ax = abs(p.x)
        if 1.564 < p.z < 1.591 and ax < 0.030 and p.y < -0.145:
            lip_x = _gauss(ax, 0.0, 0.015)
            lip_y = _smoothstep(-0.148, -0.159, p.y)
            if p.z >= 1.578:
                ul = _gauss(p.z, 1.5815, 0.004)
                dz -= 0.0010 * ul * lip_x * lip_y
                dy -= 0.0011 * ul * lip_x * lip_y
        return dx, dy, dz
    apply_vertex_delta(beard, beard_delta)

    # ------------------------------------------------------------------
    # 2. EYEBROWS: natural full straight-arched contour, BVHTree offset (+2.8..+3.4mm)
    # ------------------------------------------------------------------
    print("[V5] Step 2A.4: Reshaping & offsetting Avatar_Sobrancelhas off forehead ...")
    body_bm, body_bvh = build_world_bvh(body)
    b_mw = brows.matrix_world
    b_mwi = b_mw.inverted()
    for v in brows.data.vertices:
        p = b_mw @ v.co
        ax = abs(p.x)
        t = max(0.0, min(1.0, (ax - 0.0105) / (0.0545 - 0.0105)))
        z_center = 1.6486 + 0.0019 * math.sin(min(1.0, t / 0.72) * math.pi * 0.5) - 0.0028 * _smoothstep(0.66, 1.0, t)
        rel_z = p.z - 1.6490
        thick_scale = 1.08 * (1.0 - 0.34 * _smoothstep(0.62, 1.0, t))
        p.z = z_center + rel_z * thick_scale

        # Project onto forehead BVH and push safely outward (+2.8mm..+3.4mm)
        loc, nrm, idx, dist = body_bvh.find_nearest(p)
        if loc is not None and nrm is not None:
            if nrm.y > 0.2:
                nrm = -nrm
            tip_taper = 0.80 + 0.20 * math.sin(t * math.pi)
            offset = (0.0031 + 0.0005 * (1.0 - abs(rel_z) * 180.0)) * tip_taper
            offset = max(0.0028, min(0.0035, offset))
            p = loc + nrm.normalized() * offset
        v.co = b_mwi @ p
    brows.data.update()

    # Give Mat_Sobrancelha natural deep espresso-brown color (not flat cartoon black)
    mat_brow = bpy.data.materials.get("Mat_Sobrancelha")
    if mat_brow and mat_brow.use_nodes:
        bsdf = mat_brow.node_tree.nodes.get("Principled BSDF")
        if bsdf:
            bsdf.inputs["Base Color"].default_value = (0.025, 0.017, 0.013, 1.0)
            bsdf.inputs["Roughness"].default_value = 0.78

    # ------------------------------------------------------------------
    # 3. FOREHEAD WEIGHT CLEANUP + FACIAL RIG (Eye_L, Eye_R, Brow_L, Brow_R, Jaw)
    # ------------------------------------------------------------------
    print("[V5] Step 2B: Cleaning forehead weights & adding 5 facial bones ...")

    # Compute eyeball sphere pivot centers (push center +0.012m behind front apex for realistic rotation)
    e_mw = eyes.matrix_world
    eye_l_pts = [e_mw @ v.co for v in eyes.data.vertices if (e_mw @ v.co).x >= 0]
    eye_r_pts = [e_mw @ v.co for v in eyes.data.vertices if (e_mw @ v.co).x < 0]
    el_c = sum(eye_l_pts, Vector()) / len(eye_l_pts)
    er_c = sum(eye_r_pts, Vector()) / len(eye_r_pts)
    # True eyeball sphere center lies ~11mm behind cornea front in Blender +Y
    el_pivot = Vector((el_c.x, el_c.y + 0.011, el_c.z))
    er_pivot = Vector((er_c.x, er_c.y + 0.011, er_c.z))

    bl_pts = [b_mw @ v.co for v in brows.data.vertices if (b_mw @ v.co).x >= 0]
    br_pts = [b_mw @ v.co for v in brows.data.vertices if (b_mw @ v.co).x < 0]
    bl_c = sum(bl_pts, Vector()) / len(bl_pts)
    br_c = sum(br_pts, Vector()) / len(br_pts)

    # Enter Edit Mode on Armature to add 5 facial bones + expand 10 -> 15 hair bones
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm.data.edit_bones
    head_eb = eb["mixamorig:Head"]

    def make_bone(name, head_pt, tail_pt, parent):
        b = eb.get(name) or eb.new(name)
        b.head = arm.matrix_world.inverted() @ head_pt
        b.tail = arm.matrix_world.inverted() @ tail_pt
        b.parent = parent
        b.use_connect = False
        b.use_deform = True
        return b

    make_bone("Eye_L", el_pivot, el_pivot + Vector((0.0, -0.025, 0.0)), head_eb)
    make_bone("Eye_R", er_pivot, er_pivot + Vector((0.0, -0.025, 0.0)), head_eb)
    make_bone("Brow_L", bl_c, bl_c + Vector((0.0, 0.0, 0.022)), head_eb)
    make_bone("Brow_R", br_c, br_c + Vector((0.0, 0.0, 0.022)), head_eb)
    # Jaw TMJ pivot (glTF 0, 1.592, 0.048 -> Blender 0, -0.048, 1.592) -> chin (0, -0.132, 1.525)
    make_bone("Jaw", Vector((0.0, -0.048, 1.592)), Vector((0.0, -0.132, 1.525)), head_eb)

    # Expand hair bone chains 2 -> 3 segments (_01, _02, _03) reaching hair tips (~z=1.04)
    hair_chains = ["Hair_Back_C", "Hair_Back_L", "Hair_Back_R", "Hair_Side_L", "Hair_Side_R"]
    chain_pts = {}
    for ch in hair_chains:
        b1 = eb[f"{ch}_01"]
        b2 = eb[f"{ch}_02"]
        p0 = arm.matrix_world @ b1.head
        p_mid_old = arm.matrix_world @ b1.tail
        p_end_old = arm.matrix_world @ b2.tail
        # Straight gravity drape from existing lower lock so _03 tip bones hang vertically
        end_z = 1.06 if "Back" in ch else 1.13
        p3 = Vector((p_end_old.x, p_end_old.y, end_z))
        p1 = p0.lerp(p3, 0.33)
        p2 = p0.lerp(p3, 0.66)
        b1.head = arm.matrix_world.inverted() @ p0
        b1.tail = arm.matrix_world.inverted() @ p1
        b2.head = arm.matrix_world.inverted() @ p1
        b2.tail = arm.matrix_world.inverted() @ p2
        b2.use_connect = True
        b3 = eb.get(f"{ch}_03") or eb.new(f"{ch}_03")
        b3.head = arm.matrix_world.inverted() @ p2
        b3.tail = arm.matrix_world.inverted() @ p3
        b3.parent = b2
        b3.use_connect = True
        b3.use_deform = True
        chain_pts[ch] = (p0, p1, p2, p3)

    bpy.ops.object.mode_set(mode="OBJECT")

    # Ensure vertex groups exist on Avatar_Corpo_Base, Avatar_Olhos, Avatar_Sobrancelhas, Marca_Barba, Cabelo_Longo_2B
    def ensure_vg(obj, name):
        return obj.vertex_groups.get(name) or obj.vertex_groups.new(name=name)

    def clear_all_weights(obj, vi):
        for vg in obj.vertex_groups:
            vg.remove([vi])

    # 3a. Fix forehead stray Neck weights on Avatar_Corpo_Base + apply soft Jaw weight
    vg_head_b = ensure_vg(body, "mixamorig:Head")
    vg_jaw_b = ensure_vg(body, "Jaw")
    bm_mw = body.matrix_world
    jaw_cnt = 0
    for v in body.data.vertices:
        p = bm_mw @ v.co
        if p.z > 1.560:
            # Zero out ALL groups above bz=1.560 -> pure Head (or Head+Jaw on lower mandible)
            jw = 0.0
            if p.z < 1.5775 and p.y < -0.065 and abs(p.x) < 0.062:
                # Smooth lower lip / chin / mandible weight for lip sync
                jz = 1.0 - _smoothstep(1.568, 1.5775, p.z)
                jy = _smoothstep(-0.065, -0.115, p.y)
                jx = 1.0 - _smoothstep(0.036, 0.062, abs(p.x))
                jbot = _smoothstep(1.500, 1.525, p.z)
                jw = min(0.92, jz * jy * jx * jbot * 0.92)
            clear_all_weights(body, v.index)
            if jw > 1e-4:
                vg_jaw_b.add([v.index], jw, "REPLACE")
                vg_head_b.add([v.index], 1.0 - jw, "REPLACE")
                jaw_cnt += 1
            else:
                vg_head_b.add([v.index], 1.0, "REPLACE")
    print(f"  cleaned forehead weights above z=1.560, Jaw-weighted verts={jaw_cnt}")

    # 3b. Soft Jaw weight on Marca_Barba
    vg_head_br = ensure_vg(beard, "mixamorig:Head")
    vg_jaw_br = ensure_vg(beard, "Jaw")
    br_mw = beard.matrix_world
    for v in beard.data.vertices:
        p = br_mw @ v.co
        if p.z > 1.500:
            jw = 0.0
            if p.z < 1.5775 and p.y < -0.065 and abs(p.x) < 0.062:
                jz = 1.0 - _smoothstep(1.568, 1.5775, p.z)
                jy = _smoothstep(-0.065, -0.115, p.y)
                jx = 1.0 - _smoothstep(0.036, 0.062, abs(p.x))
                jbot = _smoothstep(1.500, 1.525, p.z)
                jw = min(0.92, jz * jy * jx * jbot * 0.92)
            clear_all_weights(beard, v.index)
            if jw > 1e-4:
                vg_jaw_br.add([v.index], jw, "REPLACE")
                vg_head_br.add([v.index], 1.0 - jw, "REPLACE")
            else:
                vg_head_br.add([v.index], 1.0, "REPLACE")

    # 3c. Re-skin Avatar_Olhos -> Eye_L / Eye_R
    vg_el = ensure_vg(eyes, "Eye_L")
    vg_er = ensure_vg(eyes, "Eye_R")
    for v in eyes.data.vertices:
        p = e_mw @ v.co
        clear_all_weights(eyes, v.index)
        if p.x >= 0:
            vg_el.add([v.index], 1.0, "REPLACE")
        else:
            vg_er.add([v.index], 1.0, "REPLACE")

    # 3d. Re-skin Avatar_Sobrancelhas -> Brow_L / Brow_R
    vg_bl = ensure_vg(brows, "Brow_L")
    vg_br = ensure_vg(brows, "Brow_R")
    for v in brows.data.vertices:
        p = b_mw @ v.co
        clear_all_weights(brows, v.index)
        if p.x >= 0:
            vg_bl.add([v.index], 1.0, "REPLACE")
        else:
            vg_br.add([v.index], 1.0, "REPLACE")

    # ------------------------------------------------------------------
    # 4. LIVING EYES: repaint avatar_eye_color + build Avatar_Cornea & tear meniscus
    # ------------------------------------------------------------------
    print("[V5] Step 2B.2: Repainting eye iris/eyelid shadow & creating Avatar_Cornea ...")
    eye_img = bpy.data.images.get("avatar_eye_color")
    if eye_img:
        epil = blender_img_to_pil(eye_img).convert("RGB")
        ew, eh = epil.size
        yy, xx = np.mgrid[0:eh, 0:ew].astype(np.float32)
        u = (xx - ew * 0.5) / (ew * 0.5)
        v = (yy - eh * 0.5) / (eh * 0.5)  # -1 top, +1 bottom
        r = np.sqrt(u * u + v * v)
        ang = np.arctan2(v, u)

        # Natural warm slightly-muted sclera (off-white, subtle pinkish corner tint)
        base_scl = np.zeros((eh, ew, 3), dtype=np.float32)
        base_scl[..., 0] = 0.88 - 0.12 * np.clip(r, 0, 1)
        base_scl[..., 1] = 0.85 - 0.15 * np.clip(r, 0, 1)
        base_scl[..., 2] = 0.81 - 0.17 * np.clip(r, 0, 1)
        # Soft corner pink tint
        corner = np.clip((np.abs(u) - 0.55) / 0.45, 0, 1) ** 1.5
        base_scl[..., 0] += corner * 0.06
        base_scl[..., 1] -= corner * 0.03
        base_scl[..., 2] -= corner * 0.04

        # Rich deep espresso-brown iris (photo 230957!) with radial fibers & dark limbal ring
        iris_r = 0.56
        pupil_r = 0.21
        fibers = 0.5 + 0.5 * np.sin(ang * 38.0 + np.sin(r * 24.0) * 1.4)
        fibers2 = 0.5 + 0.5 * np.cos(ang * 71.0 - r * 12.0)
        fib = fibers * 0.6 + fibers2 * 0.4
        t_iris = np.clip((r - pupil_r) / (iris_r - pupil_r), 0, 1)
        # Inner warm amber-brown ring -> deep dark espresso outer iris
        ir_r = 0.17 * (1.0 - t_iris * 0.68) + 0.075 * fib * (1.0 - t_iris * 0.35)
        ir_g = 0.105 * (1.0 - t_iris * 0.72) + 0.042 * fib * (1.0 - t_iris * 0.35)
        ir_b = 0.068 * (1.0 - t_iris * 0.76) + 0.025 * fib * (1.0 - t_iris * 0.4)
        # Crisp dark limbal ring at outer edge of iris
        limbal = np.exp(-((r - (iris_r - 0.022)) / 0.036) ** 2)
        ir_col = np.stack([ir_r, ir_g, ir_b], axis=-1) * (1.0 - 0.62 * limbal[..., None])

        # Blend sclera / iris / pupil smoothly
        iris_mask = 1.0 - np.clip((r - (iris_r - 0.015)) / 0.045, 0, 1)
        pupil_mask = 1.0 - np.clip((r - (pupil_r - 0.015)) / 0.035, 0, 1)
        col = base_scl * (1.0 - iris_mask[..., None]) + ir_col * iris_mask[..., None]
        col = col * (1.0 - pupil_mask[..., None]) + np.array([0.012, 0.010, 0.011])[None, None, :] * pupil_mask[..., None]

        # Soft upper-eyelid ambient shadow baked across top ~30% of eyeball
        lid_shadow = 1.0 - 0.42 * np.clip((-v - 0.04) / 0.62, 0, 1) ** 1.35
        # Soft side AO vignette
        side_ao = 1.0 - 0.14 * np.clip((np.abs(u) - 0.42) / 0.58, 0, 1) ** 1.4
        col *= (lid_shadow * side_ao)[..., None]

        # Subtle crisp painted catchlight hint inside iris for life even in dark lighting
        cl = np.exp(-(((u + 0.16) / 0.065) ** 2 + ((v + 0.18) / 0.055) ** 2))
        col = np.clip(col + cl[..., None] * 0.14, 0.0, 1.0)

        out_eye = Image.fromarray((col * 255.0 + 0.5).astype(np.uint8), mode="RGB")
        replace_blender_image_with_pil(eye_img, out_eye, os.path.join(tmp_dir, "avatar_eye_color.png"), "sRGB")

    # Build lightweight Avatar_Cornea SkinnedMesh (cornea domes + lower tear meniscus)
    old_cornea = bpy.data.objects.get("Avatar_Cornea")
    if old_cornea:
        bpy.data.objects.remove(old_cornea, do_unlink=True)
    c_bm = bmesh.new()
    # Two slight cornea domes (+0.85mm offset from Avatar_Olhos surface along outward normal)
    bm_eye = bmesh.new()
    bm_eye.from_mesh(eyes.data)
    bm_eye.transform(eyes.matrix_world)
    bm_eye.normal_update()
    v_map = {}
    eye_left_verts = set()
    for f in bm_eye.faces:
        fc = f.calc_center_median()
        if fc.y > -0.130:
            continue
        new_vs = []
        for v in f.verts:
            if v.index not in v_map:
                nrm = v.normal.normalized()
                if nrm.y > 0:
                    nrm = -nrm
                pos = v.co + nrm * 0.00085
                nv = c_bm.verts.new(pos)
                v_map[v.index] = nv
                if pos.x >= 0:
                    eye_left_verts.add(nv)
            new_vs.append(v_map[v.index])
        try:
            c_bm.faces.new(new_vs)
        except ValueError:
            pass
    bm_eye.free()

    # Add two subtle curved lower tear meniscus ribbons tucked along lower lid edge
    meniscus_verts = set()
    for sx, center in [(1.0, el_c), (-1.0, er_c)]:
        segs = 10
        row_bot = []
        row_top = []
        for s in range(segs + 1):
            t = s / segs  # 0 inner, 1 outer
            ang_m = (t - 0.5) * 1.45
            lx = center.x + sx * math.sin(ang_m) * 0.0135
            lz = center.z - 0.0085 + 0.0018 * (math.cos(ang_m) - 0.7)
            ly = center.y - 0.0052 + 0.0038 * (1.0 - math.cos(ang_m))
            vb = c_bm.verts.new((lx, ly, lz - 0.0007))
            vt = c_bm.verts.new((lx, ly - 0.0004, lz + 0.0007))
            row_bot.append(vb); row_top.append(vt)
            meniscus_verts.add(vb); meniscus_verts.add(vt)
        for s in range(segs):
            try:
                c_bm.faces.new([row_bot[s], row_bot[s + 1], row_top[s + 1], row_top[s]])
            except ValueError:
                pass

    cornea_me = bpy.data.meshes.new("Avatar_Cornea_Mesh")
    c_bm.normal_update()
    c_bm.to_mesh(cornea_me)
    c_bm.free()
    for p in cornea_me.polygons:
        p.use_smooth = True

    cornea_obj = bpy.data.objects.new("Avatar_Cornea", cornea_me)
    bpy.context.scene.collection.objects.link(cornea_obj)
    cornea_obj.parent = arm
    arm_mod = cornea_obj.modifiers.new("Armature", "ARMATURE")
    arm_mod.object = arm

    mat_cornea = bpy.data.materials.get("Mat_Cornea_Umida") or bpy.data.materials.new("Mat_Cornea_Umida")
    mat_cornea.use_nodes = True
    mat_cornea.blend_method = "BLEND"
    mat_cornea.shadow_method = "NONE"
    bsdf_c = mat_cornea.node_tree.nodes.get("Principled BSDF")
    if bsdf_c:
        bsdf_c.inputs["Base Color"].default_value = (0.94, 0.96, 1.0, 1.0)
        bsdf_c.inputs["Roughness"].default_value = 0.03
        bsdf_c.inputs["Alpha"].default_value = 0.22
        bsdf_c.inputs["IOR"].default_value = 1.38
        if "Coat Weight" in bsdf_c.inputs:
            bsdf_c.inputs["Coat Weight"].default_value = 1.0
            bsdf_c.inputs["Coat Roughness"].default_value = 0.02
    cornea_me.materials.append(mat_cornea)

    # Skin cornea domes to Eye_L / Eye_R and tear meniscus to mixamorig:Head
    vg_cel = ensure_vg(cornea_obj, "Eye_L")
    vg_cer = ensure_vg(cornea_obj, "Eye_R")
    vg_chead = ensure_vg(cornea_obj, "mixamorig:Head")
    for i, v in enumerate(cornea_me.vertices):
        if abs(v.co.z - (el_c.z - 0.0085)) < 0.0025 and v.co.y > el_c.y - 0.006:
            vg_chead.add([i], 1.0, "REPLACE")
        elif v.co.x >= 0:
            vg_cel.add([i], 1.0, "REPLACE")
        else:
            vg_cer.add([i], 1.0, "REPLACE")

    # ------------------------------------------------------------------
    # 5. SKIN ALBEDO (neutral olive + blood-flow layer), NORMAL, ROUGHNESS & THICKNESS BAKE
    # ------------------------------------------------------------------
    print("[V5] Step 2D: Recalibrating skin albedo, blood-flow masks, and baking thickness map ...")
    skin_albedo_img = bpy.data.images.get("avatar_skin_albedo")
    if skin_albedo_img:
        apil = blender_img_to_pil(skin_albedo_img).convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)
        a = np.array(apil, dtype=np.float32) / 255.0

        # Tone down pale/chalky brightness -> natural neutral-olive skin matching user's photos
        # Slight warm-olive shift (keep reds controlled, gently lower excessive shoulder brightness)
        lum = a[..., 0] * 0.299 + a[..., 1] * 0.587 + a[..., 2] * 0.114
        # Compress bright highlights gently while keeping shadows clean
        gain = 0.89 - 0.06 * np.clip((lum - 0.55) / 0.35, 0.0, 1.0)
        a[..., 0] = np.clip(a[..., 0] * gain * 0.99, 0.0, 1.0)
        a[..., 1] = np.clip(a[..., 1] * gain * 1.00, 0.0, 1.0)
        a[..., 2] = np.clip(a[..., 2] * gain * 0.92, 0.0, 1.0)

        # Build exact 3D->UV anatomical masks for subtle blood-flow & painterly Arcane subtone
        me = body.data
        n_v = len(me.vertices)
        m_blush = np.zeros(n_v, dtype=np.float32)
        m_lips = np.zeros(n_v, dtype=np.float32)
        m_eyeao = np.zeros(n_v, dtype=np.float32)
        m_body_warm = np.zeros(n_v, dtype=np.float32)

        for i, v in enumerate(me.vertices):
            p = bm_mw @ v.co
            ax = abs(p.x)
            # Cheeks/malar blush + nose tip/bridge warmth + ear helix warmth
            cheek = _gauss(ax, 0.044, 0.020) * _gauss(p.z, 1.608, 0.017) * _smoothstep(-0.118, -0.140, p.y)
            nose = _gauss(ax, 0.0, 0.014) * _gauss(p.z, 1.604, 0.012) * _smoothstep(-0.156, -0.171, p.y)
            ear = _smoothstep(0.072, 0.088, ax) * _gauss(p.z, 1.622, 0.026) * _smoothstep(0.015, -0.025, p.y)
            m_blush[i] = min(1.0, cheek * 0.95 + nose * 0.72 + ear * 0.85)

            # Natural dusty rose-brown lip pigment
            lip = _gauss(p.z, 1.578, 0.0068) * (1.0 - _smoothstep(0.019, 0.029, ax)) * _smoothstep(-0.148, -0.160, p.y)
            m_lips[i] = min(1.0, lip)

            # Soft under-eye / orbital Arcane painterly shadow framing
            orb = _gauss(ax, 0.0295, 0.016) * _gauss(p.z, 1.627, 0.008) * _smoothstep(-0.130, -0.144, p.y)
            m_eyeao[i] = min(1.0, orb)

            # Subtle warm blood-flow layer on chest/sternum, elbows, armpits, groin
            chest = _gauss(ax, 0.078, 0.042) * _gauss(p.z, 1.325, 0.045) * _smoothstep(-0.08, -0.135, p.y)
            stern = _gauss(ax, 0.0, 0.032) * _gauss(p.z, 1.355, 0.065) * _smoothstep(-0.09, -0.14, p.y)
            armpit = _gauss(ax, 0.168, 0.038) * _gauss(p.z, 1.365, 0.042) * _smoothstep(0.03, -0.04, p.y)
            elbow = _gauss(ax, 0.365, 0.045) * _gauss(p.z, 1.37, 0.06)
            groin = _gauss(ax, 0.0, 0.065) * _gauss(p.z, 0.875, 0.055) * _smoothstep(-0.03, -0.10, p.y)
            m_body_warm[i] = min(1.0, chest * 0.65 + stern * 0.42 + armpit * 0.72 + elbow * 0.55 + groin * 0.60)

        # Rasterize masks at 512 and smoothly blur/upscale to 1024 (zero polygon facet edges!)
        def mask_to_1024(vals, blur_r=4.0):
            m512, valid = rasterize_vertex_scalar_to_uv(body, vals, 512)
            # Dilate mask gently into UV margins so seams never show
            m512_d = dilate_rgb(m512[..., None], valid, iters=4)[..., 0]
            mp = Image.fromarray((np.clip(m512_d, 0, 1) * 255).astype(np.uint8), mode="L")
            mp = mp.filter(ImageFilter.GaussianBlur(radius=blur_r)).resize((1024, 1024), Image.Resampling.BILINEAR)
            return np.array(mp, dtype=np.float32) / 255.0

        bm_blush = mask_to_1024(m_blush, 5.0)
        bm_lips = mask_to_1024(m_lips, 2.2)
        bm_eyeao = mask_to_1024(m_eyeao, 3.5)
        bm_warm = mask_to_1024(m_body_warm, 6.0)

        # Low-opacity tasteful Blood-Flow & Painterly Subtone compositing (subtle natural finish)
        blush_col = np.array([0.66, 0.31, 0.25], dtype=np.float32)
        lip_col = np.array([0.52, 0.27, 0.26], dtype=np.float32)
        orb_col = np.array([0.34, 0.26, 0.24], dtype=np.float32)
        warm_col = np.array([0.60, 0.32, 0.26], dtype=np.float32)

        a = a * (1.0 - 0.075 * bm_blush[..., None]) + blush_col * (0.075 * bm_blush[..., None])
        a = a * (1.0 - 0.08 * bm_warm[..., None]) + warm_col * (0.08 * bm_warm[..., None])
        a = a * (1.0 - 0.12 * bm_eyeao[..., None]) + orb_col * (0.12 * bm_eyeao[..., None])
        a = a * (1.0 - 0.24 * bm_lips[..., None]) + lip_col * (0.24 * bm_lips[..., None])

        out_skin = Image.fromarray((np.clip(a, 0, 1) * 255.0 + 0.5).astype(np.uint8), mode="RGB")
        replace_blender_image_with_pil(skin_albedo_img, out_skin, os.path.join(tmp_dir, "avatar_skin_albedo.png"), "sRGB")

    # Downscale skin normal (2048 -> 1024) for mobile budget & slightly softer Arcane cheek planes
    skin_nrm_img = bpy.data.images.get("avatar_skin_normal")
    if skin_nrm_img:
        npil = blender_img_to_pil(skin_nrm_img).convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)
        # Soften harsh high-frequency cheek noise gently while keeping features crisp
        npil = npil.filter(ImageFilter.GaussianBlur(radius=0.6))
        replace_blender_image_with_pil(skin_nrm_img, npil, os.path.join(tmp_dir, "avatar_skin_normal.png"), "Non-Color")

    # Downscale & balance skin roughness (1024 -> 512)
    skin_rgh_img = bpy.data.images.get("avatar_skin_roughness")
    if skin_rgh_img:
        rpil = blender_img_to_pil(skin_rgh_img).convert("L").resize((512, 512), Image.Resampling.LANCZOS)
        rarr = np.array(rpil, dtype=np.float32) / 255.0
        # Keep healthy satin skin roughness range 0.44..0.64 (never waxy plastic!)
        rarr = np.clip(rarr * 0.92 + 0.08, 0.42, 0.68)
        out_rgh = Image.fromarray((rarr * 255.0 + 0.5).astype(np.uint8), mode="L")
        replace_blender_image_with_pil(skin_rgh_img, out_rgh, os.path.join(tmp_dir, "avatar_skin_roughness.png"), "Non-Color")

    # Bake Thickness Map via inward raycasts on body_bvh (512x512 WebP)
    body_bm.free()
    body_bm, body_bvh = build_world_bvh(body)
    body_bm.verts.ensure_lookup_table()
    # Deterministic 7-ray inward cone around -normal
    cone_dirs_local = [
        Vector((0, 0, 1)),
        Vector((0.42, 0, 0.907)).normalized(),
        Vector((-0.42, 0, 0.907)).normalized(),
        Vector((0, 0.42, 0.907)).normalized(),
        Vector((0, -0.42, 0.907)).normalized(),
        Vector((0.28, 0.28, 0.917)).normalized(),
        Vector((-0.28, -0.28, 0.917)).normalized(),
    ]
    thickness_v = np.zeros(len(body_bm.verts), dtype=np.float32)
    for vi, bv in enumerate(body_bm.verts):
        inward = -bv.normal.normalized()
        if inward.length_squared < 1e-6:
            thickness_v[vi] = 0.08
            continue
        # Orthonormal frame around inward
        ref = Vector((0, 0, 1)) if abs(inward.z) < 0.85 else Vector((1, 0, 0))
        t1 = inward.cross(ref).normalized()
        t2 = inward.cross(t1).normalized()
        orig = bv.co + inward * 0.0018
        total_d = 0.0
        hits = 0
        for cd in cone_dirs_local:
            rdir = (t1 * cd.x + t2 * cd.y + inward * cd.z).normalized()
            loc, nrm, idx, dist = body_bvh.ray_cast(orig, rdir, 0.14)
            if loc is not None and dist > 0.0015:
                total_d += dist
                hits += 1
        avg_d = (total_d / hits) if hits > 0 else 0.08
        trans = max(0.0, min(1.0, 1.0 - avg_d / 0.068))
        # Gently boost known translucent regions: ears, nose tip/wings, lips
        p = bv.co
        ax = abs(p.x)
        if ax > 0.072 and 1.58 < p.z < 1.66 and -0.06 < p.y < 0.025:
            trans = max(trans, 0.78)
        elif ax < 0.020 and 1.595 < p.z < 1.622 and p.y < -0.152:
            trans = max(trans, 0.56)
        elif ax < 0.026 and 1.569 < p.z < 1.588 and p.y < -0.154:
            trans = max(trans, 0.42)
        thickness_v[vi] = trans

    t_img, t_mask = rasterize_vertex_scalar_to_uv(body, thickness_v, 512)
    t_dil = dilate_rgb(t_img[..., None], t_mask, iters=8)[..., 0]
    tpil = Image.fromarray((np.clip(t_dil, 0, 1) * 255.0 + 0.5).astype(np.uint8), mode="L")
    tpil = tpil.filter(ImageFilter.GaussianBlur(radius=2.0))
    thick_path = os.path.join(TEX_DIR, "avatar_skin_thickness.webp")
    tpil.save(thick_path, format="WEBP", quality=82)
    print(f"  saved {thick_path} ({os.path.getsize(thick_path) // 1024}KB)")

    # ------------------------------------------------------------------
    # 6. CUSTOM SPLIT NORMALS ON FACE (Data Transfer from smooth ellipsoid)
    # ------------------------------------------------------------------
    print("[V5] Step 2C: Transferring custom split normals from smooth face proxy ...")
    tmp_body = body.copy()
    tmp_body.data = body.data.copy()
    bpy.context.scene.collection.objects.link(tmp_body)
    if tmp_body.data.shape_keys:
        tmp_body.shape_key_clear()

    # Create smooth ellipsoid inside the head (glTF 0, 1.608, 0.068 -> Blender 0, -0.068, 1.608)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=20, radius=1.0, location=(0.0, -0.068, 1.608))
    proxy = bpy.context.active_object
    proxy.name = "Face_Normal_Proxy"
    proxy.scale = (0.095, 0.108, 0.125)
    bpy.ops.object.transform_apply(scale=True)
    for p in proxy.data.polygons:
        p.use_smooth = True

    vg_fn = tmp_body.vertex_groups.get("Face_Smooth_Normals") or tmp_body.vertex_groups.new(name="Face_Smooth_Normals")
    for vg in list(tmp_body.vertex_groups):
        if vg.name != "Face_Smooth_Normals":
            pass
    for v in tmp_body.data.vertices:
        p = tmp_body.matrix_world @ v.co
        ax = abs(p.x)
        if 1.505 < p.z < 1.715 and p.y < -0.015 and ax < 0.082:
            fz = _smoothstep(1.505, 1.535, p.z) * (1.0 - _smoothstep(1.685, 1.715, p.z))
            fy = _smoothstep(-0.015, -0.055, p.y)
            fx = 1.0 - _smoothstep(0.068, 0.082, ax)
            w = 0.80 * fz * fy * fx
            # Reduce blend over nose, eye sockets, and mouth so sculpted features stay crisp!
            nose_mask = _gauss(ax, 0.0, 0.018) * _gauss(p.z, 1.614, 0.022) * _smoothstep(-0.145, -0.160, p.y)
            eye_mask = _gauss(ax, 0.0295, 0.016) * _gauss(p.z, 1.637, 0.012) * _smoothstep(-0.126, -0.140, p.y)
            mouth_mask = _gauss(ax, 0.0, 0.026) * _gauss(p.z, 1.578, 0.010) * _smoothstep(-0.146, -0.158, p.y)
            keep_detail = max(nose_mask * 0.58, eye_mask * 0.65, mouth_mask * 0.58)
            w *= (1.0 - keep_detail)
            if w > 0.01:
                vg_fn.add([v.index], w, "REPLACE")

    dt_mod = tmp_body.modifiers.new("DataTransferFace", "DATA_TRANSFER")
    dt_mod.object = proxy
    dt_mod.use_loop_data = True
    dt_mod.data_types_loops = {"CUSTOM_NORMAL"}
    dt_mod.loop_mapping = "POLYINTERP_NEAREST"
    dt_mod.vertex_group = "Face_Smooth_Normals"
    dt_mod.mix_factor = 0.72
    tmp_body.data.use_auto_smooth = True
    bpy.ops.object.select_all(action="DESELECT")
    tmp_body.select_set(True)
    bpy.context.view_layer.objects.active = tmp_body
    # Remove armature mod on temp copy before applying data transfer
    for m in list(tmp_body.modifiers):
        if m.type == "ARMATURE":
            tmp_body.modifiers.remove(m)
    bpy.ops.object.modifier_apply(modifier=dt_mod.name)
    tmp_body.data.calc_normals_split()
    loop_normals = [l.normal.copy() for l in tmp_body.data.loops]
    body.data.use_auto_smooth = True
    body.data.normals_split_custom_set(loop_normals)
    body.data.update()
    bpy.data.objects.remove(tmp_body, do_unlink=True)
    bpy.data.objects.remove(proxy, do_unlink=True)
    print(f"  applied {len(loop_normals)} custom split normals to Avatar_Corpo_Base")

    # ------------------------------------------------------------------
    # 7. HAIR: anti-float snap, 15-bone smooth weights, top seam unify, soft hairline, flow map
    # ------------------------------------------------------------------
    print("[V5] Step 2E: Upgrading Cabelo_Longo_2B, Base_Raiz, 15-bone weights & Flow Map ...")
    h_mw = hair.matrix_world
    h_mwi = h_mw.inverted()

    # 7a. Signed-distance-safe anti-float snap (prevents skull penetration & pulls only true crown outliers)
    skull_ref = Vector((0.0, 0.01, 1.59))

    def _count_inside_skull(obj):
        omw = obj.matrix_world
        cnt = 0
        for v in obj.data.vertices:
            p = omw @ v.co
            if p.z <= 1.56:
                continue
            loc, nrm, idx, dist = body_bvh.find_nearest(p)
            if loc is None:
                continue
            n_out = nrm.normalized()
            if (loc - skull_ref).dot(n_out) < 0.0:
                n_out = -n_out
            if (p - loc).dot(n_out) < 0.0:
                cnt += 1
        return cnt

    def hair_snap_fn(obj, is_cap=False):
        def _df(p):
            if p.z < 1.56:
                return None
            loc, nrm, idx, dist = body_bvh.find_nearest(p)
            if loc is None:
                return None
            n_out = nrm.normalized()
            if (loc - skull_ref).dot(n_out) < 0.0:
                n_out = -n_out
            sd = (p - loc).dot(n_out)
            if is_cap:
                if sd < 0.003:
                    target = loc + n_out * 0.004
                    return target.x - p.x, target.y - p.y, target.z - p.z
                return None
            # Main hair mesh: extra forehead ridge clearance eliminates center V-notch
            if p.z > 1.63 and p.y < -0.10 and abs(p.x) < 0.06 and sd < 0.009:
                target = loc + n_out * 0.009
                return target.x - p.x, target.y - p.y, target.z - p.z
            if sd < 0.007:
                target = loc + n_out * 0.009
                return target.x - p.x, target.y - p.y, target.z - p.z
            # Only pull inward true floating outliers on upper crown (>22mm -> ~18mm)
            if p.z > 1.60 and sd > 0.022:
                zone = _smoothstep(1.60, 1.64, p.z)
                pull = (sd - 0.018) * zone * 0.85
                return -n_out.x * pull, -n_out.y * pull, -n_out.z * pull
            return None
        return apply_vertex_delta(obj, _df)

    inside_before = _count_inside_skull(hair)
    snapped_long = hair_snap_fn(hair, is_cap=False)
    snapped_long += hair_snap_fn(hair, is_cap=False)
    snapped_cap = hair_snap_fn(root_cap, is_cap=True)
    inside_after = _count_inside_skull(hair)
    print(f"  signed-distance hair snap (2-pass): hair={snapped_long}, root_cap={snapped_cap} | inside skull: {inside_before} -> {inside_after}")

    # 7b. Smooth Side/Back blended skin weights across Head -> _01 -> _02 -> _03 (zero tearing!)
    for ch in hair_chains:
        for seg in ("01", "02", "03"):
            ensure_vg(hair, f"{ch}_{seg}")
    vg_head_h = ensure_vg(hair, "mixamorig:Head")

    back_x = [
        ("Hair_Back_L", 0.095),
        ("Hair_Back_C", 0.0),
        ("Hair_Back_R", -0.095),
    ]

    for v in hair.data.vertices:
        p = h_mw @ v.co
        clear_all_weights(hair, v.index)
        if p.z > 1.54:
            vg_head_h.add([v.index], 1.0, "REPLACE")
            continue

        # Smooth Side <-> Back transition so triangles straddling y = -0.015 never tear
        w_back = _smoothstep(-0.045, 0.015, p.y)
        w_side = 1.0 - w_back
        side_ch = "Hair_Side_L" if p.x >= 0.0 else "Hair_Side_R"
        bd = sorted([(abs(p.x - bx_), ch) for ch, bx_ in back_x], key=lambda t: t[0])
        (d0, ch0), (d1, ch1) = bd[0], bd[1]
        iw0 = 1.0 / ((d0 + 0.012) ** 2)
        iw1 = 1.0 / ((d1 + 0.012) ** 2)
        s_iw = iw0 + iw1
        bw0, bw1 = iw0 / s_iw, iw1 / s_iw
        ch_weights = []
        if w_side > 0.01:
            ch_weights.append((side_ch, w_side))
        if w_back > 0.01:
            ch_weights.append((ch0, w_back * bw0))
            ch_weights.append((ch1, w_back * bw1))

        # Vertical segment split: >1.54 Head, 1.54..1.40 Head->_01, 1.40..1.25 _01->_02, 1.25..1.02 _02->_03
        if p.z > 1.40:
            t_v = _smoothstep(1.40, 1.54, p.z)
            seg_pair = [("Head", t_v), ("01", 1.0 - t_v)]
        elif p.z > 1.25:
            t_v = _smoothstep(1.25, 1.40, p.z)
            seg_pair = [("01", t_v), ("02", 1.0 - t_v)]
        else:
            t_v = _smoothstep(1.02, 1.25, p.z)
            seg_pair = [("02", t_v), ("03", 1.0 - t_v)]

        accum = {}
        for seg, sw_ in seg_pair:
            if sw_ < 0.002:
                continue
            if seg == "Head":
                accum["mixamorig:Head"] = accum.get("mixamorig:Head", 0.0) + sw_
            else:
                for ch, cw in ch_weights:
                    val = cw * sw_
                    if val >= 0.002:
                        bname = f"{ch}_{seg}"
                        accum[bname] = accum.get(bname, 0.0) + val

        top4 = sorted(accum.items(), key=lambda kv: kv[1], reverse=True)[:4]
        w_sum = sum(val for _, val in top4) or 1.0
        for bname, val in top4:
            ensure_vg(hair, bname).add([v.index], val / w_sum, "REPLACE")

    # 7c. Top crown seam unification: blend upper-crown normals 92% radially outward
    skull_c = Vector((0.0, 0.01, 1.62))
    hair.data.calc_normals_split()
    h_nrms = []
    for l in hair.data.loops:
        v = hair.data.vertices[l.vertex_index]
        p = h_mw @ v.co
        if p.z > 1.62:
            rad = (p - skull_c).normalized()
            n_new = l.normal.lerp(rad, 0.92).normalized()
            h_nrms.append(n_new)
        else:
            h_nrms.append(l.normal.copy())
    hair.data.use_auto_smooth = True
    hair.data.normals_split_custom_set(h_nrms)
    hair.data.update()

    # Lower Mat_Cabelo_Longo_Brilho normal map strength to avoid harsh UV seam highlights on crown
    mat_hair_long = bpy.data.materials.get("Mat_Cabelo_Longo_Brilho")
    if mat_hair_long and mat_hair_long.use_nodes and mat_hair_long.node_tree:
        for nd in mat_hair_long.node_tree.nodes:
            if nd.type == "NORMAL_MAP" and "Strength" in nd.inputs:
                nd.inputs["Strength"].default_value = 0.12
                print("  set Mat_Cabelo_Longo_Brilho Normal Map strength -> 0.12")

    # Smooth hair_long_color horizontally to erase UV center seam & keep dark rich tone
    hcol_img = bpy.data.images.get("hair_long_color")
    if hcol_img:
        hpil = blender_img_to_pil(hcol_img).convert("RGB")
        ha = np.array(hpil, dtype=np.float32) / 255.0
        # Subtle wrap-blend near x=0/W seam
        w_seam = 24
        for x in range(w_seam):
            t = x / w_seam
            avg = 0.5 * (ha[:, x] + ha[:, -1 - x])
            ha[:, x] = avg * (1.0 - t) + ha[:, x] * t
            ha[:, -1 - x] = avg * (1.0 - t) + ha[:, -1 - x] * t
        # Deepen slightly to rich natural black-espresso hair matching user photos
        ha = np.clip(ha * 0.78, 0.015, 0.45)
        out_hc = Image.fromarray((ha * 255.0 + 0.5).astype(np.uint8), mode="RGB")
        replace_blender_image_with_pil(hcol_img, out_hc, os.path.join(tmp_dir, "hair_long_color.png"), "sRGB")

    # Preserve original hair_scalp_root_rgba UV mask, softly feathered with espresso-black RGB
    root_img = bpy.data.images.get("hair_scalp_root_rgba")
    if root_img:
        rpil = blender_img_to_pil(root_img).convert("RGBA")
        rw, rh = rpil.size
        rarr = np.array(rpil, dtype=np.float32) / 255.0
        yy, xx = np.mgrid[0:rh, 0:rw].astype(np.float32)
        u = xx / rw
        v = yy / rh
        wisp = 0.82 + 0.18 * np.sin(u * 2.0 * math.pi * 64.0 + np.sin(v * 18.0) * 1.4)
        alpha_orig = np.clip(rarr[..., 3] * wisp, 0.0, 1.0)
        alpha_pil = Image.fromarray((alpha_orig * 255.0 + 0.5).astype(np.uint8), mode="L")
        alpha_pil = alpha_pil.filter(ImageFilter.GaussianBlur(radius=2.2))
        alpha_blur = np.array(alpha_pil, dtype=np.float32) / 255.0
        rgb = np.zeros((rh, rw, 3), dtype=np.float32)
        rgb[..., 0] = 0.028
        rgb[..., 1] = 0.020
        rgb[..., 2] = 0.016
        rgba = np.concatenate([rgb, alpha_blur[..., None]], axis=-1)
        out_rt = Image.fromarray((np.clip(rgba, 0, 1) * 255.0 + 0.5).astype(np.uint8), mode="RGBA")
        replace_blender_image_with_pil(root_img, out_rt, os.path.join(tmp_dir, "hair_scalp_root_rgba.png"), "sRGB")

    # Ensure root_cap sits neatly +1.6mm off forehead
    def cap_offset(p):
        if p.y < -0.09 and p.z > 1.56:
            return 0.0, -0.0014, 0.0005
        return None
    apply_vertex_delta(root_cap, cap_offset)

    # Generate wavy 2A/2B Hair Flow Map (512x512 WebP)
    fsz = 512
    yy, xx = np.mgrid[0:fsz, 0:fsz].astype(np.float32)
    fu = xx / fsz
    fv = yy / fsz
    # Strand wave slope dX/dY along wavy locks (tileable!)
    wave_ang = np.cos(fv * 2.0 * math.pi * 3.0 + np.sin(fu * 2.0 * math.pi * 2.0) * 0.65) * 0.34
    wave_ang += np.cos(fv * 2.0 * math.pi * 6.0 + fu * 2.0 * math.pi * 4.0) * 0.10
    tx = np.sin(wave_ang)
    ty = np.cos(wave_ang)
    # Fine strand shift noise in Blue channel (breaks highlight into realistic organic hair strands)
    shift = (
        0.5
        + 0.24 * np.sin(fu * 2.0 * math.pi * 54.0 + np.sin(fv * 2.0 * math.pi * 3.0) * 2.2)
        + 0.16 * np.sin(fu * 2.0 * math.pi * 118.0 + fv * 2.0 * math.pi * 2.0)
        + 0.10 * np.cos(fu * 2.0 * math.pi * 211.0)
    )
    flow_rgb = np.stack([
        np.clip(tx * 0.5 + 0.5, 0.0, 1.0),
        np.clip(ty * 0.5 + 0.5, 0.0, 1.0),
        np.clip(shift, 0.0, 1.0),
    ], axis=-1)
    flow_pil = Image.fromarray((flow_rgb * 255.0 + 0.5).astype(np.uint8), mode="RGB")
    flow_path = os.path.join(TEX_DIR, "hair_flow_map.webp")
    flow_pil.save(flow_path, format="WEBP", quality=84)
    print(f"  saved {flow_path} ({os.path.getsize(flow_path) // 1024}KB)")

    body_bm.free()

    # ------------------------------------------------------------------
    # 8. EXPORT corpo.glb (AUTO images, custom normals, all shape keys; WebP packed afterwards via PIL)
    # ------------------------------------------------------------------
    print(f"[V5] Exporting {DST_GLB} (AUTO images, normals, morphs) ...")
    bpy.ops.export_scene.gltf(
        filepath=DST_GLB,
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
    print(f"[V5] DONE corpo.glb (pre-WebP): {os.path.getsize(DST_GLB) // 1024}KB, bones={len(arm.data.bones)}, cornea_faces={len(cornea_me.polygons)}")


if __name__ == "__main__":
    main()
