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

        # Nose bridge straightening & refined upper width (matching 1v1ekt.jpg)
        if 1.590 < bz < 1.652 and ax < 0.025 and by < -0.140:
            bridge_z = _smoothstep(1.608, 1.620, bz) * (1.0 - _smoothstep(1.642, 1.651, bz))
            bridge_x = _gauss(ax, 0.0, 0.0095)
            bridge_y = _smoothstep(-0.145, -0.155, by)
            t_lin = max(0.0, min(1.0, (1.646 - bz) / (1.646 - 1.603)))
            target_y = -0.1564 + t_lin * (-0.1746 - (-0.1564))
            if by > target_y:
                dy += (target_y - by) * 0.86 * bridge_z * bridge_x * bridge_y
            # Subtle upper/mid bridge narrowing (fixes slightly thick bridge between eyebrows)
            upper_narrow = _smoothstep(1.616, 1.630, bz) * (1.0 - _smoothstep(1.646, 1.652, bz))
            if 0.0025 < ax < 0.0155:
                dx -= (1.0 if bx > 0 else -1.0) * 0.0018 * upper_narrow * _gauss(ax, 0.0078, 0.0042) * bridge_y

            tip_w = _gauss(bz, 1.6035, 0.0055) * _gauss(ax, 0.0, 0.0085) * _smoothstep(-0.160, -0.170, by)
            dy -= 0.0011 * tip_w
            dz += 0.0005 * tip_w
            alar_w = _gauss(bz, 1.599, 0.0055) * _gauss(ax, 0.0155, 0.0045) * _smoothstep(-0.150, -0.162, by)
            dx -= (1.0 if bx > 0 else -1.0) * 0.0012 * alar_w

        # Ears: smooth rounded vertical-oval helix & clean lobe-to-jaw transition (matching 8xh9ox.jpg)
        if 1.582 < bz < 1.678 and ax > 0.070 and -0.075 < by < 0.025:
            sx = 1.0 if bx > 0 else -1.0
            # Strongly round down the protruding upper-rear corner/spike (out=(0.0949,-0.0367,1.6349))
            upper_corner = _smoothstep(1.628, 1.652, bz) * _smoothstep(0.073, 0.088, ax)
            dz -= 0.0082 * upper_corner
            back_spike = _smoothstep(-0.048, -0.024, by) * _smoothstep(1.622, 1.644, bz) * _smoothstep(0.074, 0.091, ax)
            dy -= 0.0095 * back_spike
            dx -= sx * 0.0072 * back_spike
            # Gentle rounded vertical oval outer arch (slightly less steep tilt: push upper-back forward, lower-back slightly back)
            tilt_fix = ((bz - 1.624) / 0.028) * _smoothstep(0.072, 0.086, ax) * _smoothstep(-0.062, -0.030, by)
            dy -= 0.0038 * max(-1.0, min(1.0, tilt_fix))
            # Softly broaden/round earlobe & ease forward into jawline (removes dark pinch crease)
            lobe_z = _gauss(bz, 1.605, 0.013) * _smoothstep(0.071, 0.083, ax) * _smoothstep(-0.068, -0.040, by)
            dz -= 0.0032 * lobe_z
            dx += sx * 0.0018 * lobe_z
            dy += 0.0028 * lobe_z * _smoothstep(-0.058, -0.042, by)
            # Fill pinched crease directly under earlobe / jaw junction
            jaw_crease = _gauss(bz, 1.600, 0.010) * _gauss(ax, 0.075, 0.006) * _gauss(by, -0.050, 0.013)
            dx += sx * 0.0032 * jaw_crease
            dy -= 0.0022 * jaw_crease

        # Subtle clavicle ridge & lower-pectoral crispness (matching r1e4dm.jpg)
        if 1.24 < bz < 1.48 and ax < 0.22 and by < -0.06:
            # Delicate clavicle curve from sternum outward
            clav_z_target = 1.425 + 0.022 * _smoothstep(0.02, 0.16, ax)
            clav_w = _gauss(bz, clav_z_target, 0.011) * _smoothstep(0.022, 0.060, ax) * (1.0 - _smoothstep(0.14, 0.19, ax)) * _smoothstep(-0.065, -0.105, by)
            dy -= 0.0024 * clav_w
            # Subtle lower-pec fullness & clean inferior crease
            pec_w = _gauss(ax, 0.086, 0.044) * _gauss(bz, 1.318, 0.038) * _smoothstep(-0.07, -0.125, by)
            dy -= 0.0032 * pec_w
            pec_crease = _gauss(bz, 1.268, 0.010) * _gauss(ax, 0.085, 0.045) * _smoothstep(-0.08, -0.125, by)
            dy += 0.0014 * pec_crease

        # Keep OLD mouth & lips untouched (user preferred original chiseled mouth/lips)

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

    # Targeted Laplacian smoothing on outer ear helix & earlobe-to-jaw junction (kills sharp elf tip & dark crease)
    bm_ear = bmesh.new()
    bm_ear.from_mesh(body.data)
    bm_ear.verts.ensure_lookup_table()
    b_mw_e = body.matrix_world
    b_mwi_e = b_mw_e.inverted()
    ear_mask = {}
    for v in bm_ear.verts:
        p = b_mw_e @ v.co
        ax = abs(p.x)
        if 1.588 < p.z < 1.668 and ax > 0.0725 and -0.072 < p.y < 0.015:
            # Stronger smoothing on outer upper-rear helix & lower jaw-lobe junction
            w_outer = _smoothstep(0.0725, 0.082, ax) * _smoothstep(1.588, 1.600, p.z) * (1.0 - _smoothstep(1.656, 1.668, p.z))
            w_jaw = _gauss(p.z, 1.602, 0.012) * _gauss(ax, 0.076, 0.006) * _gauss(p.y, -0.050, 0.014)
            w = min(1.0, max(w_outer * 0.62, w_jaw * 0.72))
            if w > 0.02:
                ear_mask[v.index] = w
    if ear_mask:
        for _ in range(6):
            new_pos = {}
            for vi, w in ear_mask.items():
                v = bm_ear.verts[vi]
                nb = [e.other_vert(v).co for e in v.link_edges]
                if not nb:
                    continue
                avg = sum(nb, Vector()) / len(nb)
                new_pos[vi] = v.co.lerp(avg, w * 0.42)
            for vi, np_co in new_pos.items():
                bm_ear.verts[vi].co = np_co
        bm_ear.normal_update()
        # Keep Basis shape key in sync
        if body.data.shape_keys and body.data.shape_keys.key_blocks:
            basis = body.data.shape_keys.key_blocks[0]
            deltas = {vi: bm_ear.verts[vi].co - basis.data[vi].co for vi in ear_mask}
            for kb in body.data.shape_keys.key_blocks:
                for vi, dl in deltas.items():
                    kb.data[vi].co += dl
        bm_ear.to_mesh(body.data)
        body.data.update()
        print(f"  [V6.1] smoothed {len(ear_mask)} ear/jaw-junction verts (6 Laplacian iters)")
    bm_ear.free()

    # Smooth Avatar_Corpo_Tornozelo seam normals & positions against Pernas (top) and Pes (bottom)
    tornozelo = bpy.data.objects.get("Avatar_Corpo_Tornozelo")
    feet_seam = bpy.data.objects.get("Avatar_Corpo_Pes")
    if tornozelo and legs and feet_seam:
        _, legs_bvh = build_world_bvh(legs)
        _, feet_bvh = build_world_bvh(feet_seam)
        t_mw = tornozelo.matrix_world
        t_mwi3 = t_mw.inverted().to_3x3()
        tornozelo.data.calc_normals_split()
        t_nrms = []
        for l in tornozelo.data.loops:
            v = tornozelo.data.vertices[l.vertex_index]
            p = t_mw @ v.co
            n_cur = (t_mw.to_3x3() @ l.normal).normalized()
            if p.z > 0.105:
                loc, nrm, _, _ = legs_bvh.find_nearest(p)
                if nrm is not None:
                    n_ref = nrm.normalized()
                    if n_ref.dot(n_cur) < 0.0:
                        n_ref = -n_ref
                    bw = _smoothstep(0.105, 0.155, p.z)
                    n_cur = n_cur.lerp(n_ref, bw * 0.95).normalized()
            elif p.z < 0.068:
                loc, nrm, _, _ = feet_bvh.find_nearest(p)
                if nrm is not None:
                    n_ref = nrm.normalized()
                    if n_ref.dot(n_cur) < 0.0:
                        n_ref = -n_ref
                    bw = 1.0 - _smoothstep(0.042, 0.068, p.z)
                    n_cur = n_cur.lerp(n_ref, bw * 0.95).normalized()
            t_nrms.append((t_mwi3 @ n_cur).normalized())
        tornozelo.data.use_auto_smooth = True
        tornozelo.data.normals_split_custom_set(t_nrms)
        tornozelo.data.update()
        # Also blend matching boundary normals on Pernas bottom ring so both sides agree
        _, torn_bvh = build_world_bvh(tornozelo)
        l_mw = legs.matrix_world
        l_mwi3 = l_mw.inverted().to_3x3()
        legs.data.calc_normals_split()
        l_nrms = []
        for l in legs.data.loops:
            v = legs.data.vertices[l.vertex_index]
            p = l_mw @ v.co
            n_cur = (l_mw.to_3x3() @ l.normal).normalized()
            if p.z < 0.178:
                loc, nrm, _, _ = torn_bvh.find_nearest(p)
                if nrm is not None:
                    n_ref = nrm.normalized()
                    if n_ref.dot(n_cur) < 0.0:
                        n_ref = -n_ref
                    bw = 1.0 - _smoothstep(0.130, 0.178, p.z)
                    n_cur = n_cur.lerp(n_ref, bw * 0.50).normalized()
            l_nrms.append((l_mwi3 @ n_cur).normalized())
        legs.data.use_auto_smooth = True
        legs.data.normals_split_custom_set(l_nrms)
        legs.data.update()
        print("  [V6.1] matched split normals across Pernas <-> Tornozelo <-> Pes seam")

    # Keep Marca_Barba untouched so it matches the restored original mouth & chin

    # ------------------------------------------------------------------
    # 2. EYEBROWS: 1-level Subsurf + clean smooth tapered envelope (NO top bump/ball!)
    # ------------------------------------------------------------------
    print("[V6] Step 2A.4: Subdividing & smoothing Avatar_Sobrancelhas envelope ...")
    bpy.ops.object.select_all(action="DESELECT")
    brows.select_set(True)
    bpy.context.view_layer.objects.active = brows
    sub_b = brows.modifiers.new("SubsurfBrow", "SUBSURF")
    sub_b.levels = 1
    sub_b.render_levels = 1
    bpy.ops.object.modifier_apply(modifier=sub_b.name)
    print(f"  subdivided Avatar_Sobrancelhas -> verts={len(brows.data.vertices)} polys={len(brows.data.polygons)}")

    body_bm, body_bvh = build_world_bvh(body)
    b_mw = brows.matrix_world
    b_mwi = b_mw.inverted()
    for v in brows.data.vertices:
        p = b_mw @ v.co
        ax = abs(p.x)
        t = max(0.0, min(1.0, (ax - 0.0110) / (0.0550 - 0.0110)))
        # Clean masculine straight-to-soft-arch centerline (no chevron peak, no lump)
        z_center = 1.6484 + 0.0012 * math.sin(min(1.0, t / 0.72) * math.pi * 0.5) - 0.0020 * _smoothstep(0.68, 1.0, t)
        # Smoothly tapered half-height: full 3.1mm at inner/mid -> clean 1.1mm crisp tail
        half_h = 0.0031 * (1.0 - 0.64 * _smoothstep(0.58, 1.0, t)) * (0.86 + 0.14 * _smoothstep(0.0, 0.14, t))
        rel_z = p.z - 1.6489
        # Normalize & soft-clamp rel_z strictly inside [-half_h, +half_h] (eliminates upper ball/bump!)
        norm_rz = max(-1.0, min(1.0, rel_z / 0.0036))
        # Subtle round-flat easing so top and bottom edges read clean & natural
        eased_rz = math.copysign(abs(norm_rz) ** 0.88, norm_rz)
        p.z = z_center + eased_rz * half_h

        # Project onto brow ridge BVH and seat closely (+1.8..+2.5mm, clip-free looking UP)
        loc, nrm, idx, dist = body_bvh.find_nearest(p)
        if loc is not None and nrm is not None:
            if nrm.y > 0.2:
                nrm = -nrm
            tip_taper = 0.85 + 0.15 * math.sin(t * math.pi)
            offset = (0.0020 + 0.0005 * (1.0 - abs(eased_rz) * 0.7)) * tip_taper
            offset = max(0.0018, min(0.0026, offset))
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

    def make_bone(name, head_pt, tail_pt, parent, roll_target=None):
        b = eb.get(name) or eb.new(name)
        b.head = arm.matrix_world.inverted() @ head_pt
        b.tail = arm.matrix_world.inverted() @ tail_pt
        if roll_target is not None:
            b.align_roll(arm.matrix_world.inverted().to_3x3() @ roll_target)
        b.parent = parent
        b.use_connect = False
        b.use_deform = True
        return b

    # Canonical axes matching mixamorig:Head (+X=Avatar Right, +Y=UP, +Z=BACK -> tail +Z, roll +Y)
    make_bone("Eye_L", el_pivot, el_pivot + Vector((0.0, 0.0, 0.025)), head_eb, Vector((0.0, 1.0, 0.0)))
    make_bone("Eye_R", er_pivot, er_pivot + Vector((0.0, 0.0, 0.025)), head_eb, Vector((0.0, 1.0, 0.0)))
    make_bone("Brow_L", bl_c, bl_c + Vector((0.0, 0.0, 0.022)), head_eb, Vector((0.0, 1.0, 0.0)))
    make_bone("Brow_R", br_c, br_c + Vector((0.0, 0.0, 0.022)), head_eb, Vector((0.0, 1.0, 0.0)))
    # Jaw TMJ pivot (glTF 0, 1.592, 0.048 -> Blender 0, -0.048, 1.592)
    make_bone("Jaw", Vector((0.0, -0.048, 1.592)), Vector((0.0, -0.048, 1.617)), head_eb, Vector((0.0, 1.0, 0.0)))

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

    # Verify canonical facial bone axes against mixamorig:Head in Object Mode
    for bn in ("mixamorig:Head", "Eye_L", "Eye_R", "Jaw"):
        mb = arm.data.bones[bn].matrix_local
        print(f"  bone axis {bn:15s}: X={tuple(round(c,3) for c in mb.col[0][:3])} Y={tuple(round(c,3) for c in mb.col[1][:3])} Z={tuple(round(c,3) for c in mb.col[2][:3])}")

    # Ensure vertex groups exist on Avatar_Corpo_Base, Avatar_Olhos, Avatar_Sobrancelhas, Marca_Barba, Cabelo_Longo_2B
    def ensure_vg(obj, name):
        return obj.vertex_groups.get(name) or obj.vertex_groups.new(name=name)

    def clear_all_weights(obj, vi):
        for vg in obj.vertex_groups:
            vg.remove([vi])

    # 3a/3b. Smooth chin-safe Head/Jaw weight lock (eliminates z=1.560 distortion cliff!)
    def apply_clean_head_jaw_weights(obj, vg_head, vg_jaw):
        omw = obj.matrix_world
        idx_to_name = {vg.index: vg.name for vg in obj.vertex_groups}
        jaw_cnt = 0
        for v in obj.data.vertices:
            p = omw @ v.co
            w_skull = _smoothstep(1.585, 1.620, p.z)
            w_face = _smoothstep(1.500, 1.526, p.z) * _smoothstep(-0.040, -0.072, p.y)
            head_lock = max(w_skull, w_face)
            if head_lock <= 1e-4:
                continue

            cur = {idx_to_name[g.group]: g.weight for g in v.groups if g.weight > 1e-5}
            w_sum = sum(cur.values())
            if w_sum > 1e-6:
                cur = {k: val / w_sum for k, val in cur.items()}
            else:
                cur = {"mixamorig:Head": 1.0}

            head_total = cur.get("mixamorig:Head", 0.0) + cur.get("Jaw", 0.0)
            kept = {}
            for k, val in cur.items():
                if k in ("mixamorig:Head", "Jaw"):
                    continue
                nv = val * (1.0 - head_lock)
                head_total += val - nv
                if nv > 1e-4:
                    kept[k] = nv

            jw = 0.0
            if 1.508 < p.z < 1.574 and p.y < -0.075 and abs(p.x) < 0.052:
                jz = (1.0 - _smoothstep(1.564, 1.574, p.z)) * _smoothstep(1.508, 1.524, p.z)
                jy = _smoothstep(-0.075, -0.118, p.y)
                jx = 1.0 - _smoothstep(0.032, 0.052, abs(p.x))
                jw = head_total * min(0.88, jz * jy * jx * 0.88)

            clear_all_weights(obj, v.index)
            for k, nv in kept.items():
                ensure_vg(obj, k).add([v.index], nv, "REPLACE")
            hw = head_total - jw
            if hw > 1e-4:
                vg_head.add([v.index], hw, "REPLACE")
            if jw > 1e-4:
                vg_jaw.add([v.index], jw, "REPLACE")
                jaw_cnt += 1
        return jaw_cnt

    vg_head_b = ensure_vg(body, "mixamorig:Head")
    vg_jaw_b = ensure_vg(body, "Jaw")
    jaw_cnt_b = apply_clean_head_jaw_weights(body, vg_head_b, vg_jaw_b)
    print(f"  smooth Head/Jaw lock on body: Jaw-weighted verts={jaw_cnt_b}")

    vg_head_br = ensure_vg(beard, "mixamorig:Head")
    vg_jaw_br = ensure_vg(beard, "Jaw")
    jaw_cnt_br = apply_clean_head_jaw_weights(beard, vg_head_br, vg_jaw_br)
    print(f"  smooth Head/Jaw lock on beard: Jaw-weighted verts={jaw_cnt_br}")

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

        # Build exact 3D->UV anatomical masks for subtle blood-flow, veins, cavities, nails & expression marks
        me = body.data
        n_v = len(me.vertices)
        m_blush = np.zeros(n_v, dtype=np.float32)
        m_lips = np.zeros(n_v, dtype=np.float32)
        m_eyeao = np.zeros(n_v, dtype=np.float32)
        m_body_warm = np.zeros(n_v, dtype=np.float32)
        m_veins = np.zeros(n_v, dtype=np.float32)
        m_cavity = np.zeros(n_v, dtype=np.float32)
        m_expr = np.zeros(n_v, dtype=np.float32)
        m_relief = np.zeros(n_v, dtype=np.float32)
        m_nails = np.zeros(n_v, dtype=np.float32)

        bm_mw = body.matrix_world
        for i, v in enumerate(me.vertices):
            p = bm_mw @ v.co
            ax = abs(p.x)
            # Cheeks/malar blush + nose tip/bridge warmth + thin-cartilage ear helix warmth
            cheek = _gauss(ax, 0.044, 0.020) * _gauss(p.z, 1.608, 0.017) * _smoothstep(-0.118, -0.140, p.y)
            nose = _gauss(ax, 0.0, 0.014) * _gauss(p.z, 1.604, 0.012) * _smoothstep(-0.156, -0.171, p.y)
            ear = _smoothstep(0.072, 0.088, ax) * _gauss(p.z, 1.622, 0.026) * _smoothstep(0.015, -0.025, p.y)
            m_blush[i] = min(1.0, cheek * 0.95 + nose * 0.72 + ear * 0.92)

            # Natural dusty rose-brown lip pigment
            lip = _gauss(p.z, 1.578, 0.0068) * (1.0 - _smoothstep(0.019, 0.029, ax)) * _smoothstep(-0.148, -0.160, p.y)
            m_lips[i] = min(1.0, lip)

            # Soft under-eye / orbital Arcane painterly shadow framing
            orb = _gauss(ax, 0.0295, 0.016) * _gauss(p.z, 1.627, 0.008) * _smoothstep(-0.130, -0.144, p.y)
            m_eyeao[i] = min(1.0, orb)

            # Warm/reddish blood-flow on upper chest, clavicles, shoulders, sternum, elbows, armpits, groin
            chest = _gauss(ax, 0.082, 0.048) * _gauss(p.z, 1.335, 0.055) * _smoothstep(-0.075, -0.132, p.y)
            clav_warm = _gauss(p.z, 1.430, 0.026) * _smoothstep(0.02, 0.17, ax) * (1.0 - _smoothstep(0.18, 0.25, ax)) * _smoothstep(-0.04, -0.10, p.y)
            delt_warm = _gauss(ax, 0.215, 0.042) * _gauss(p.z, 1.405, 0.048)
            stern = _gauss(ax, 0.0, 0.032) * _gauss(p.z, 1.355, 0.065) * _smoothstep(-0.09, -0.14, p.y)
            armpit = _gauss(ax, 0.168, 0.038) * _gauss(p.z, 1.365, 0.042) * _smoothstep(0.03, -0.04, p.y)
            elbow = _gauss(ax, 0.365, 0.045) * _gauss(p.z, 1.37, 0.06)
            groin = _gauss(ax, 0.0, 0.065) * _gauss(p.z, 0.875, 0.055) * _smoothstep(-0.03, -0.10, p.y)
            m_body_warm[i] = min(1.0, chest * 0.72 + clav_warm * 0.78 + delt_warm * 0.48 + stern * 0.48 + armpit * 0.72 + elbow * 0.55 + groin * 0.58)

            # Noticeable realistic veins on forearms, inner elbow/biceps & dorsal hands (matching 8xh9ox.jpg & ejb6ev.jpg)
            if 0.22 < ax < 0.63 and 1.15 < p.z < 1.50:
                arm_v1 = math.exp(-((p.z - (1.356 - (ax - 0.26) * 0.17) + 0.007 * math.sin(ax * 38.0)) / 0.0085) ** 2) * _smoothstep(0.00, -0.065, p.y)
                arm_v2 = math.exp(-((p.z - (1.326 - (ax - 0.28) * 0.22) - 0.006 * math.cos(ax * 44.0)) / 0.0075) ** 2) * _smoothstep(0.01, -0.055, p.y)
                # Cephalic / biceps inner-elbow vein fork
                bic_v = math.exp(-((p.z - (1.375 - (ax - 0.24) * 0.09)) / 0.0085) ** 2) * _smoothstep(0.22, 0.28, ax) * (1.0 - _smoothstep(0.39, 0.45, ax)) * _smoothstep(-0.01, -0.06, p.y)
                hand_v = _smoothstep(0.49, 0.535, ax) * (1.0 - _smoothstep(0.60, 0.635, ax)) * (0.45 + 0.55 * math.sin(p.y * 195.0 + ax * 42.0)) * _smoothstep(0.02, -0.035, p.y)
                m_veins[i] = min(1.0, (arm_v1 * 0.95 + arm_v2 * 0.78) * _smoothstep(0.23, 0.29, ax) * (1.0 - _smoothstep(0.55, 0.61, ax)) + bic_v * 0.85 + hand_v * 0.78)

            # Facial & ear cavity AO (nostrils, ear concha, mouth corners, under-chin)
            nostril = _gauss(ax, 0.0095, 0.0045) * _gauss(p.z, 1.596, 0.0040) * _smoothstep(-0.155, -0.166, p.y)
            ear_concha = _smoothstep(0.073, 0.082, ax) * (1.0 - _smoothstep(0.086, 0.094, ax)) * _gauss(p.z, 1.622, 0.015) * _gauss(p.y, -0.047, 0.010)
            mouth_corner = _gauss(ax, 0.0235, 0.0055) * _gauss(p.z, 1.577, 0.0048) * _smoothstep(-0.145, -0.156, p.y)
            under_chin = _gauss(ax, 0.0, 0.036) * _gauss(p.z, 1.518, 0.014) * _smoothstep(-0.08, -0.125, p.y)
            m_cavity[i] = min(1.0, nostril * 0.95 + ear_concha * 0.85 + mouth_corner * 0.72 + under_chin * 0.62)

            # Soft low-opacity expression marks (nasolabial fold, glabella line, natural eyelid crease)
            naso_x = 0.018 + (1.602 - p.z) * 0.42
            naso = _gauss(ax, naso_x, 0.0048) * _smoothstep(1.568, 1.582, p.z) * (1.0 - _smoothstep(1.598, 1.608, p.z)) * _smoothstep(-0.142, -0.156, p.y)
            glab = _gauss(ax, 0.006, 0.0038) * _gauss(p.z, 1.651, 0.009) * _smoothstep(-0.148, -0.156, p.y)
            lid_crease = _gauss(ax, 0.0293, 0.011) * _gauss(p.z, 1.646, 0.0026) * _smoothstep(-0.130, -0.140, p.y)
            m_expr[i] = min(1.0, naso * 0.85 + glab * 0.55 + lid_crease * 0.75)

            # Selective anatomical relief (clavicles, lower pec, sternum, lateral/rear deltoid, forearm tendons)
            clav_z = 1.425 + 0.022 * _smoothstep(0.02, 0.16, ax)
            clav_r = _gauss(p.z, clav_z, 0.009) * _smoothstep(0.022, 0.055, ax) * (1.0 - _smoothstep(0.14, 0.19, ax)) * _smoothstep(-0.065, -0.105, p.y)
            pec_inf = _gauss(p.z, 1.268, 0.009) * _gauss(ax, 0.085, 0.044) * _smoothstep(-0.08, -0.125, p.y)
            stern_c = _gauss(ax, 0.0, 0.012) * _gauss(p.z, 1.320, 0.052) * _smoothstep(-0.10, -0.135, p.y)
            delt_sep = _gauss(ax, 0.215, 0.016) * _gauss(p.z, 1.395, 0.045)
            m_relief[i] = min(1.0, clav_r * 0.90 + pec_inf * 0.85 + stern_c * 0.70 + delt_sep * 0.65)

            # Fingernails (hands) & dorsal hand tendons
            if ax > 0.575 and 1.15 < p.z < 1.36:
                m_nails[i] = min(1.0, _smoothstep(0.580, 0.618, ax) * (0.5 + 0.5 * math.sin(p.y * 120.0)))

        # Rasterize masks at 512 and smoothly blur/upscale to 1024 (zero polygon facet edges!)
        def mask_to_1024(vals, blur_r=4.0, mesh_obj=None):
            src = mesh_obj or body
            m512, valid = rasterize_vertex_scalar_to_uv(src, vals, 512)
            m512_d = dilate_rgb(m512[..., None], valid, iters=4)[..., 0]
            mp = Image.fromarray((np.clip(m512_d, 0, 1) * 255).astype(np.uint8), mode="L")
            mp = mp.filter(ImageFilter.GaussianBlur(radius=blur_r)).resize((1024, 1024), Image.Resampling.BILINEAR)
            return np.array(mp, dtype=np.float32) / 255.0

        bm_blush = mask_to_1024(m_blush, 5.0)
        bm_lips = mask_to_1024(m_lips, 2.2)
        bm_eyeao = mask_to_1024(m_eyeao, 3.5)
        bm_warm = mask_to_1024(m_body_warm, 5.5)
        bm_veins = mask_to_1024(m_veins, 1.5)
        bm_cavity = mask_to_1024(m_cavity, 2.2)
        bm_expr = mask_to_1024(m_expr, 1.8)
        bm_relief = mask_to_1024(m_relief, 1.8)
        bm_nails_hand = mask_to_1024(m_nails, 1.4)

        # Also add subtle dorsal foot veins & toenail gloss from Avatar_Corpo_Pes (if sharing skin UV)
        feet_obj = bpy.data.objects.get("Avatar_Corpo_Pes")
        bm_foot_veins = np.zeros((1024, 1024), dtype=np.float32)
        bm_toenails = np.zeros((1024, 1024), dtype=np.float32)
        if feet_obj and feet_obj.data.uv_layers:
            fmw = feet_obj.matrix_world
            fv = np.zeros(len(feet_obj.data.vertices), dtype=np.float32)
            fn_ = np.zeros(len(feet_obj.data.vertices), dtype=np.float32)
            for i, v in enumerate(feet_obj.data.vertices):
                fp = fmw @ v.co
                # Dorsal foot veins (z > 0.020, mid-foot)
                dors = _smoothstep(0.018, 0.036, fp.z) * _smoothstep(-0.18, -0.09, fp.y) * (1.0 - _smoothstep(-0.04, 0.01, fp.y))
                fv[i] = min(1.0, dors * (0.45 + 0.55 * math.sin(abs(fp.x) * 160.0 + fp.y * 45.0)))
                # Toenail tips (front-most dorsal edge)
                fn_[i] = min(1.0, _smoothstep(-0.185, -0.212, fp.y) * _smoothstep(0.012, 0.028, fp.z))
            bm_foot_veins = mask_to_1024(fv, 1.6, feet_obj)
            bm_toenails = mask_to_1024(fn_, 1.2, feet_obj)
        bm_veins_all = np.clip(bm_veins + bm_foot_veins * 0.85, 0.0, 1.0)
        bm_nails_all = np.clip(bm_nails_hand + bm_toenails, 0.0, 1.0)

        # Low-opacity tasteful Blood-Flow, Reddish Chest/Clavicle, Blue-Green Veins, Cavity AO & Soft Expression Marks
        blush_col = np.array([0.66, 0.31, 0.25], dtype=np.float32)
        lip_col = np.array([0.52, 0.27, 0.26], dtype=np.float32)
        orb_col = np.array([0.34, 0.26, 0.24], dtype=np.float32)
        warm_col = np.array([0.63, 0.31, 0.25], dtype=np.float32)
        vein_col = np.array([0.18, 0.33, 0.40], dtype=np.float32)  # readable blue-green vein undertone
        cav_col = np.array([0.16, 0.12, 0.11], dtype=np.float32)

        a = a * (1.0 - 0.075 * bm_blush[..., None]) + blush_col * (0.075 * bm_blush[..., None])
        a = a * (1.0 - 0.11 * bm_warm[..., None]) + warm_col * (0.11 * bm_warm[..., None])
        a = a * (1.0 - 0.12 * bm_eyeao[..., None]) + orb_col * (0.12 * bm_eyeao[..., None])
        a = a * (1.0 - 0.24 * bm_lips[..., None]) + lip_col * (0.24 * bm_lips[..., None])
        a = a * (1.0 - 0.28 * bm_veins_all[..., None]) + vein_col * (0.28 * bm_veins_all[..., None])
        a = a * (1.0 - 0.18 * bm_cavity[..., None]) + cav_col * (0.18 * bm_cavity[..., None])
        # Subtle expression marks (15–20% max opacity so avatar stays young & natural)
        a = a * (1.0 - 0.17 * bm_expr[..., None]) + orb_col * (0.17 * bm_expr[..., None])
        # Very light sculptural AO shading along clavicles & lower pec crease
        a = a * (1.0 - 0.11 * bm_relief[..., None])

        out_skin = Image.fromarray((np.clip(a, 0, 1) * 255.0 + 0.5).astype(np.uint8), mode="RGB")
        replace_blender_image_with_pil(skin_albedo_img, out_skin, os.path.join(tmp_dir, "avatar_skin_albedo.png"), "sRGB")

    # Downscale skin normal (2048 -> 1024) + selectively bake subtle anatomy, veins, nails & expression relief
    skin_nrm_img = bpy.data.images.get("avatar_skin_normal")
    if skin_nrm_img:
        npil = blender_img_to_pil(skin_nrm_img).convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)
        npil = npil.filter(ImageFilter.GaussianBlur(radius=0.55))
        n_arr = np.array(npil, dtype=np.float32) / 255.0
        # Combine selective height field (relief + stronger raised veins + nail grooves + soft expression creases)
        h_extra = (
            bm_relief * 0.52
            + bm_veins_all * 0.95
            + bm_nails_all * 0.42
            - bm_expr * 0.22
        ).astype(np.float32)
        gy_e, gx_e = np.gradient(h_extra)
        # Blend cleanly into existing normal map (normalized)
        nx = (n_arr[..., 0] * 2.0 - 1.0) - gx_e * 3.4
        ny = (n_arr[..., 1] * 2.0 - 1.0) + gy_e * 3.4
        nz = (n_arr[..., 2] * 2.0 - 1.0)
        nl = np.maximum(np.sqrt(nx * nx + ny * ny + nz * nz), 1e-6)
        n_out = np.stack([(nx / nl) * 0.5 + 0.5, (ny / nl) * 0.5 + 0.5, (nz / nl) * 0.5 + 0.5], axis=-1)
        npil_out = Image.fromarray((np.clip(n_out, 0, 1) * 255.0 + 0.5).astype(np.uint8), mode="RGB")
        replace_blender_image_with_pil(skin_nrm_img, npil_out, os.path.join(tmp_dir, "avatar_skin_normal.png"), "Non-Color")

    # Downscale & balance skin roughness (1024 -> 512) + lower roughness ONLY on finger/toe nails (satin gloss!)
    skin_rgh_img = bpy.data.images.get("avatar_skin_roughness")
    if skin_rgh_img:
        rpil = blender_img_to_pil(skin_rgh_img).convert("L").resize((512, 512), Image.Resampling.LANCZOS)
        rarr = np.array(rpil, dtype=np.float32) / 255.0
        rarr = np.clip(rarr * 0.92 + 0.08, 0.42, 0.68)
        nails_512 = np.array(
            Image.fromarray((np.clip(bm_nails_all, 0, 1) * 255.0).astype(np.uint8), mode="L").resize((512, 512), Image.Resampling.BILINEAR),
            dtype=np.float32,
        ) / 255.0
        # Satin natural nail roughness ~0.24 while keeping surrounding skin 0.42..0.68
        rarr = rarr * (1.0 - 0.85 * nails_512) + 0.24 * (0.85 * nails_512)
        out_rgh = Image.fromarray((np.clip(rarr, 0.18, 0.72) * 255.0 + 0.5).astype(np.uint8), mode="L")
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
    # 6. PRESERVE ORIGINAL CRISP CHISELED FACE & JAWLINE NORMALS
    # ------------------------------------------------------------------
    print("[V5.3] Step 2C: Preserving original crisp chiseled face & jawline normals (no ellipsoid blur) ...")

    # ------------------------------------------------------------------
    # 7. HAIR: close V-hole, gentle anti-helmet snap, 15-bone coherent weights, apex-only normal blend
    # ------------------------------------------------------------------
    print("[V5.3] Step 2E: Upgrading Cabelo_Longo_2B, Base_Raiz, 15-bone weights & Flow Map ...")
    h_mw = hair.matrix_world
    h_mwi = h_mw.inverted()

    # 7a-0. Gently nudge innermost center-part front hair cards inward to close forehead parting gap
    def close_part_fn(p):
        if abs(p.x) < 0.022 and p.z > 1.690 and p.y < -0.095:
            return -p.x * 0.32 * _smoothstep(1.690, 1.715, p.z), 0.0, 0.0
        return None

    closed_part = apply_vertex_delta(hair, close_part_fn)
    print(f"  closed center-part front hair cards: {closed_part} verts")

    # 7a. Gentle signed-distance-safe anti-helmet snap (push inside/too-close out; tame only extreme crown outliers)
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

    # Canonical unified widow's-peak hairline (shared with tied hair & buzzcut!)
    def widow_peak_z(x):
        ax = abs(x)
        peak = -0.0085 * math.exp(-((ax / 0.017) ** 2))
        temple = 0.0040 * math.exp(-(((ax - 0.040) / 0.018) ** 2))
        side_drop = -0.026 * _smoothstep(0.038, 0.076, ax)
        return 1.699 + peak + temple + side_drop

    # Reshape Cabelo_Longo_Base_Raiz frontal border to widow's peak & eliminate the 2.2cm rectangular jump!
    rc_mw = root_cap.matrix_world
    rc_mwi = rc_mw.inverted()
    bm_rc = bmesh.new()
    bm_rc.from_mesh(root_cap.data)
    bm_rc.verts.ensure_lookup_table()
    rc_front_bnd = {v.index for v in bm_rc.verts if any(e.is_boundary for e in v.link_edges) and (rc_mw @ v.co).y < -0.068 and (rc_mw @ v.co).z > 1.655}
    for v in bm_rc.verts:
        p = rc_mw @ v.co
        if p.y < -0.068 and p.z > 1.640:
            z_line = widow_peak_z(p.x)
            if v.index in rc_front_bnd:
                p.z = z_line
            elif p.z < z_line:
                p.z = z_line + 0.001
            elif p.z < z_line + 0.032:
                t_b = _smoothstep(z_line + 0.032, z_line, p.z)
                p.z = p.z * (1.0 - t_b * 0.5) + max(p.z, z_line + 0.003) * (t_b * 0.5)
        v.co = rc_mwi @ p
    bm_rc.normal_update()
    bm_rc.to_mesh(root_cap.data)
    bm_rc.free()
    root_cap.data.update()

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
                # Hug skull closely so hair root cap NEVER looks detached/floating on forehead or sides!
                target_sd = max(0.0016, min(0.0036, sd))
                if abs(target_sd - sd) > 1e-4:
                    target = loc + n_out * target_sd
                    return target.x - p.x, target.y - p.y, target.z - p.z
                return None
            # Main hair mesh: keep forehead ridge comfortably outside skull (zero V-notch)
            if p.z > 1.63 and p.y < -0.10 and abs(p.x) < 0.06 and sd < 0.0065:
                target = loc + n_out * 0.0070
                return target.x - p.x, target.y - p.y, target.z - p.z
            if sd < 0.0045:
                target = loc + n_out * 0.0058
                return target.x - p.x, target.y - p.y, target.z - p.z
            # Pull floating temple/side hair cards closer to head (fixes detached sides!)
            if p.z > 1.60 and p.y < -0.005 and abs(p.x) > 0.055 and sd > 0.014:
                side_w = _smoothstep(1.60, 1.64, p.z) * _smoothstep(0.055, 0.072, abs(p.x))
                pull = (sd - 0.013) * side_w * 0.62
                return -n_out.x * pull, -n_out.y * pull, -n_out.z * pull
            # Gently tame extreme crown outliers (prevents horizontal helmet ridge on back of head)
            if p.z > 1.65 and sd > 0.028:
                zone = _smoothstep(1.65, 1.72, p.z)
                pull = (sd - 0.025) * zone * 0.52
                return -n_out.x * pull, -n_out.y * pull, -n_out.z * pull
            return None
        return apply_vertex_delta(obj, _df)

    inside_before = _count_inside_skull(hair)
    snapped_long = hair_snap_fn(hair, is_cap=False)
    snapped_long += hair_snap_fn(hair, is_cap=False)
    snapped_cap = hair_snap_fn(root_cap, is_cap=True)
    inside_after = _count_inside_skull(hair)
    print(f"  signed-distance hair snap (2-pass): hair={snapped_long}, root_cap={snapped_cap} | inside skull: {inside_before} -> {inside_after}")

    # 7b. Coherent Gaussian-blended 15-bone skin weights across Head -> _01 -> _02 -> _03 (zero back slit!)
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

        # Smooth Side <-> Back transition + wide Gaussian blending across all 3 back chains
        w_back = _smoothstep(-0.055, 0.025, p.y)
        w_side = 1.0 - w_back
        side_ch = "Hair_Side_L" if p.x >= 0.0 else "Hair_Side_R"
        gw = [math.exp(-0.5 * ((p.x - bx_) / 0.085) ** 2) for _, bx_ in back_x]
        gs = sum(gw) or 1.0
        ch_weights = []
        if w_side > 0.01:
            ch_weights.append((side_ch, w_side))
        if w_back > 0.01:
            for (ch_name, _), g_val in zip(back_x, gw):
                ch_weights.append((ch_name, w_back * (g_val / gs)))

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

    # 7c. Subtle apex-only center-part seam blend (keeps natural continuous strand normals on back of head!)
    skull_c = Vector((0.0, 0.01, 1.62))
    hair.data.calc_normals_split()
    h_nrms = []
    for l in hair.data.loops:
        v = hair.data.vertices[l.vertex_index]
        p = h_mw @ v.co
        if p.z > 1.69 and abs(p.x) < 0.06:
            blend = _smoothstep(1.69, 1.74, p.z) * (1.0 - _smoothstep(0.02, 0.06, abs(p.x))) * 0.38
            rad = (p - skull_c).normalized()
            h_nrms.append(l.normal.lerp(rad, blend).normalized())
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

    # Crisp organic 3D-rasterized widow's-peak hairline alpha directly on Cabelo_Longo_Base_Raiz (NO boxy cutout, NO blurry sides!)
    root_img = bpy.data.images.get("hair_scalp_root_rgba")
    if root_img:
        rw, rh = root_img.size[0], root_img.size[1]
        rc_alpha_v = np.zeros(len(root_cap.data.vertices), dtype=np.float32)
        for i, v in enumerate(root_cap.data.vertices):
            p = rc_mw @ v.co
            if p.y < -0.045:
                zl = widow_peak_z(p.x)
                # Tight crisp natural fade over 9mm right along the widow's peak (zero smeared forehead blur!)
                rc_alpha_v[i] = _smoothstep(zl - 0.002, zl + 0.007, p.z)
            else:
                rc_alpha_v[i] = 1.0
        r512, rvalid = rasterize_vertex_scalar_to_uv(root_cap, rc_alpha_v, 512)
        r512_d = dilate_rgb(r512[..., None], rvalid, iters=6)[..., 0]
        r_pil = Image.fromarray((np.clip(r512_d, 0.0, 1.0) * 255.0 + 0.5).astype(np.uint8), mode="L")
        r_pil = r_pil.filter(ImageFilter.GaussianBlur(radius=0.8)).resize((rw, rh), Image.Resampling.BILINEAR)
        alpha_final = np.array(r_pil, dtype=np.float32) / 255.0
        # Subtle organic hair-strand micro-edge breakup (very restrained, NOT pineapple baby hairs!)
        yy, xx = np.mgrid[0:rh, 0:rw].astype(np.float32)
        u = xx / rw
        wisp = 0.08 * np.sin(u * 2.0 * math.pi * 64.0) + 0.05 * np.cos(u * 2.0 * math.pi * 128.0)
        edge_zone = np.clip(1.0 - np.abs(alpha_final - 0.5) * 2.4, 0.0, 1.0)
        alpha_final = np.clip(alpha_final + wisp * edge_zone, 0.0, 1.0)
        rgb = np.zeros((rh, rw, 3), dtype=np.float32)
        rgb[..., 0] = 0.025
        rgb[..., 1] = 0.018
        rgb[..., 2] = 0.014
        rgba = np.concatenate([rgb, alpha_final[..., None]], axis=-1)
        out_rt = Image.fromarray((np.clip(rgba, 0, 1) * 255.0 + 0.5).astype(np.uint8), mode="RGBA")
        replace_blender_image_with_pil(root_img, out_rt, os.path.join(tmp_dir, "hair_scalp_root_rgba.png"), "sRGB")
        print("  [V6.1] baked crisp 3D-rasterized widow's-peak hair_scalp_root_rgba")

    # Generate wavy 2A/2B Hair Flow Map (512x512 WebP)
    fsz = 512
    yy, xx = np.mgrid[0:fsz, 0:fsz].astype(np.float32)
    fu = xx / fsz
    fv = yy / fsz
    wave_ang = np.cos(fv * 2.0 * math.pi * 3.0 + np.sin(fu * 2.0 * math.pi * 2.0) * 0.65) * 0.34
    wave_ang += np.cos(fv * 2.0 * math.pi * 6.0 + fu * 2.0 * math.pi * 4.0) * 0.10
    tx = np.sin(wave_ang)
    ty = np.cos(wave_ang)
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
    # 7.5. CORRECTIVE SHAPE KEYS (zero runtime polygon cost!)
    # ------------------------------------------------------------------
    print("[V6] Step 2F: Adding 3 corrective shape keys on Avatar_Corpo_Base ...")
    if not body.data.shape_keys:
        body.shape_key_add(name="Basis", from_mix=False)
    basis_kb = body.data.shape_keys.key_blocks["Basis"]
    b_mw_c = body.matrix_world
    b_mwi3_c = b_mw_c.inverted().to_3x3()

    def add_corr_key(key_name, delta_fn):
        kb = body.data.shape_keys.key_blocks.get(key_name) or body.shape_key_add(name=key_name, from_mix=False)
        kb.value = 0.0
        moved = 0
        for i, v in enumerate(basis_kb.data):
            p = b_mw_c @ v.co
            d = delta_fn(p)
            if d is None:
                kb.data[i].co = v.co.copy()
            else:
                dv = b_mwi3_c @ Vector(d)
                kb.data[i].co = v.co + dv
                if dv.length > 1e-6:
                    moved += 1
        print(f"  corrective key {key_name:22s}: moved {moved} verts")

    # 1) Biceps peak & forearm brachioradialis flex (driven by drinkBlend / elbow flexion)
    def corr_biceps(p):
        ax = abs(p.x)
        if not (0.23 < ax < 0.52 and 1.28 < p.z < 1.46):
            return None
        # Biceps peak on anterior upper arm (focus on right arm too, symmetric for general flexion)
        bic = _gauss(ax, 0.315, 0.042) * _gauss(p.z, 1.388, 0.028) * _smoothstep(-0.02, -0.065, p.y)
        fore = _gauss(ax, 0.435, 0.040) * _gauss(p.z, 1.365, 0.024) * _smoothstep(-0.01, -0.055, p.y)
        # Subtle vein pop along anterior forearm
        vein = math.exp(-((p.z - (1.355 - (ax - 0.26) * 0.18)) / 0.009) ** 2) * _smoothstep(0.28, 0.34, ax) * (1.0 - _smoothstep(0.49, 0.52, ax)) * _smoothstep(-0.02, -0.06, p.y)
        amp = 0.0078 * bic + 0.0046 * fore + 0.0014 * vein
        if amp < 1e-5:
            return None
        return 0.0, -amp, amp * 0.55

    # 2) Shoulder / axilla / pectoral crease preservation (driven by Mixamo_Knock & Walk)
    def corr_shoulder(p):
        ax = abs(p.x)
        if not (0.09 < ax < 0.28 and 1.26 < p.z < 1.49):
            return None
        sx = 1.0 if p.x >= 0 else -1.0
        delt = _gauss(ax, 0.215, 0.036) * _gauss(p.z, 1.415, 0.038)
        axil = _gauss(ax, 0.168, 0.028) * _gauss(p.z, 1.345, 0.036) * _smoothstep(0.02, -0.05, p.y)
        pec_in = _gauss(ax, 0.135, 0.032) * _gauss(p.z, 1.345, 0.034) * _smoothstep(-0.06, -0.11, p.y)
        return sx * 0.0038 * delt, -0.0042 * (axil + pec_in * 0.8), 0.0032 * (delt * 0.6 + axil)

    # 3) Hip / glute roundness preservation during UpLeg walk swing
    def corr_hip_glute(p):
        ax = abs(p.x)
        if not (0.76 < p.z < 0.98 and ax < 0.22 and p.y > -0.01):
            return None
        gl_y = _gauss(p.z, 0.855, 0.048) * _smoothstep(0.0, 0.045, p.y)
        gl_x = (0.35 + 0.65 * _smoothstep(0.008, 0.042, ax)) * (1.0 - _smoothstep(0.155, 0.215, ax))
        if gl_y * gl_x < 1e-4:
            return None
        return 0.0, 0.0068 * gl_y * gl_x, 0.0022 * gl_y * gl_x

    add_corr_key("Corr_Biceps_Flex", corr_biceps)
    add_corr_key("Corr_Shoulder_Fold", corr_shoulder)
    add_corr_key("Corr_Hip_Glute_Walk", corr_hip_glute)

    # ------------------------------------------------------------------
    # 8. EXPORT corpo.glb (AUTO images, custom normals, all shape keys; WebP packed afterwards via PIL)
    # ------------------------------------------------------------------
    print(f"[V6] Exporting {DST_GLB} (AUTO images, normals, morphs) ...")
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
    print(f"[V6] DONE corpo.glb (pre-WebP): {os.path.getsize(DST_GLB) // 1024}KB, bones={len(arm.data.bones)}, cornea_faces={len(cornea_me.polygons)}")


if __name__ == "__main__":
    main()
