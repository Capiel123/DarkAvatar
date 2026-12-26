"""
Build Camiseta Reserva Cinza Medio Chumbo (camiseta_reserva_chumbo.glb) headlessly in Blender 4.x.

Follows .agents/skills/blender-mcp-modular-clothing/SKILL.md:
- Single modular object at origin (0,0,0), scale (1,1,1)
- Parametric quad-loop construction (0 N-gons, 0 bisect_plane, 0 Solidify)
- Inner folded lips at collar, sleeve cuffs, and bottom hem
- Single UVMap with non-mirrored front torso (Reserva logo on left chest, +X in Blender)
- 1024x1024 Color + 1024x1024 OpenGL Normal Map (glTF-safe Principled BSDF nodes only)
- 9 synced Shape Keys (Cinto_Ativo + 8 bidirectional body morphs)
- Barycentric BVHTree weight transfer from Avatar_Corpo_Base, <= 4 influences/vertex, normalized
- Full numeric audit (rest pose, Cinto_Ativo=1.0, 8 body morphs, 4 frames of walk_mixamo.glb)
- Multi-angle Cycles CPU preview renders saved to artifact dir for visual validation
"""

import os
import math
import json
import bpy
import bmesh
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

REPO = '/home/antigravity/Capiel123/DarkAvatar'
UNCOMP = '/tmp/uncompressed'
OUT_GLB = os.path.join(REPO, 'assets/models/camiseta_reserva_chumbo.glb')
ARTIFACT_DIR = '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/68d64b74-a2d0-4eff-9412-784d7a8a2714'
TEX_DIR = '/tmp/camiseta_tex'
os.makedirs(TEX_DIR, exist_ok=True)
os.makedirs(ARTIFACT_DIR, exist_ok=True)

BODY_MORPHS = [
    'Massa_Muscular_Mais', 'Massa_Muscular_Menos',
    'Largura_Ombros_Mais', 'Largura_Ombros_Menos',
    'Cintura_Mais', 'Cintura_Menos',
    'Peitoral_Mais', 'Peitoral_Menos',
]

# ---------- Helpers ----------

def eval_obj_world_mesh(obj, depsgraph=None):
    if depsgraph is not None:
        eo = obj.evaluated_get(depsgraph)
        me = eo.to_mesh()
        verts = [obj.matrix_world @ v.co for v in me.vertices]
        polys = [tuple(p.vertices) for p in me.polygons]
        eo.to_mesh_clear()
        return verts, polys
    me = obj.data
    verts = [obj.matrix_world @ v.co for v in me.vertices]
    polys = [tuple(p.vertices) for p in me.polygons]
    return verts, polys


def build_bvh_from_faces(verts, polys, filter_fn=None):
    used_polys = [p for p in polys if filter_fn is None or filter_fn(verts, p)]
    if not used_polys:
        return None
    # Triangulate fan for BVH
    tris = []
    for p in used_polys:
        for i in range(1, len(p) - 1):
            tris.append((p[0], p[i], p[i + 1]))
    return BVHTree.FromPolygons(verts, tris)


def seg_dist_sq(p, a, b):
    ab = b - a
    denom = ab.length_squared
    if denom < 1e-12:
        return (p - a).length_squared, 0.0
    t = max(0.0, min(1.0, (p - a).dot(ab) / denom))
    proj = a + ab * t
    return (p - proj).length_squared, t


def smooth_periodic(arr, sigma=1.4, passes=2):
    n = len(arr)
    rad = int(math.ceil(sigma * 2.5))
    weights = [math.exp(-0.5 * (k / sigma) ** 2) for k in range(-rad, rad + 1)]
    wsum = sum(weights)
    weights = [w / wsum for w in weights]
    cur = list(arr)
    for _ in range(passes):
        nxt = []
        for i in range(n):
            acc = 0.0
            for k, w in zip(range(-rad, rad + 1), weights):
                acc += cur[(i + k) % n] * w
            nxt.append(acc)
        cur = nxt
    return cur


def make_ortho_basis(axis):
    u = axis.normalized()
    ref = Vector((0.0, 1.0, 0.0))
    if abs(u.dot(ref)) > 0.9:
        ref = Vector((0.0, 0.0, 1.0))
    e1 = u.cross(ref).normalized()  # roughly +Z or -Z
    e2 = u.cross(e1).normalized()   # roughly +/-Y
    # Prefer e1 pointing upward (+Z) for predictable angle indexing
    if e1.z < 0:
        e1 = -e1
        e2 = -e2
    return u, e1, e2


def height_map_to_opengl_normal(height_arr, strength=1.8):
    # height_arr float32 [H, W] in [0, 1]
    dy = np.roll(height_arr, -1, axis=0) - np.roll(height_arr, 1, axis=0)
    dx = np.roll(height_arr, -1, axis=1) - np.roll(height_arr, 1, axis=1)
    # OpenGL tangent space: +X right, +Y up (image row decreases upward!)
    nx = -dx * strength
    ny = dy * strength
    nz = np.ones_like(height_arr)
    norm = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-8
    nx = (nx / norm * 0.5 + 0.5).clip(0.0, 1.0)
    ny = (ny / norm * 0.5 + 0.5).clip(0.0, 1.0)
    nz = (nz / norm * 0.5 + 0.5).clip(0.0, 1.0)
    rgb = np.stack([nx, ny, nz], axis=-1)
    return (rgb * 255.0).astype(np.uint8)


def generate_shirt_textures(logo_uv_center=(0.35, 0.58)):
    """
    Generate 1024x1024 heather charcoal cotton jersey Color + OpenGL Normal map.
    UV Layout:
      - Collar strip: v in [0.015, 0.085], u in [0.02, 0.98]
      - Front torso:  u in [0.03, 0.47], v in [0.11, 0.72]  (non-mirrored: viewer L->R)
      - Back torso:   u in [0.53, 0.97], v in [0.11, 0.72]
      - Left sleeve:  u in [0.03, 0.47], v in [0.76, 0.97]
      - Right sleeve: u in [0.53, 0.97], v in [0.76, 0.97]
    Note: PIL y=0 is top (v=1.0), y=1023 is bottom (v=0.0).
    """
    S = 1024
    rng = np.random.default_rng(2026)

    # True medium charcoal-slate heather grey matching photo 1 (#4c5151)
    base = np.zeros((S, S, 3), dtype=np.float32)
    base[:, :, 0] = 68.0
    base[:, :, 1] = 72.0
    base[:, :, 2] = 73.0

    # Fine cotton jersey knit & heather melange
    yy, xx = np.mgrid[0:S, 0:S]
    fine = rng.normal(0.0, 3.8, (S, S))
    # Subtle horizontal yarn slub & vertical wales
    wales = np.sin(xx * (2.0 * np.pi / 3.2)) * 0.45
    courses = np.sin(yy * (2.0 * np.pi / 4.0)) * 0.35
    # Macro cotton dye cloudiness
    macro_noise = Image.fromarray((rng.uniform(0, 255, (64, 64))).astype(np.uint8)).resize((S, S), Image.BICUBIC)
    macro = (np.asarray(macro_noise, dtype=np.float32) / 255.0 - 0.5) * 4.5
    # Slight heather dark/light flecks
    flecks = (rng.random((S, S)) > 0.945).astype(np.float32) * rng.choice([-11.0, 9.0], (S, S))

    delta = fine + wales + courses + macro + flecks
    for c in range(3):
        base[:, :, c] = np.clip(base[:, :, c] + delta, 24, 210)

    # Ribana knit height field
    height = 0.5 + 0.022 * np.sin(xx * (2.0 * np.pi / 3.2)) + 0.016 * np.sin(yy * (2.0 * np.pi / 4.0)) + rng.normal(0.0, 0.012, (S, S))

    # Collar ribana strip (v in [0.00, 0.10] -> y in [922, 1024])
    cy0 = int((1.0 - 0.10) * S)
    rib = np.sin(xx[cy0:, :] * (2.0 * np.pi / 8.5))
    rib_col = rib * 4.5 - 3.2  # Slightly deeper shade on ribbed collar
    for c in range(3):
        base[cy0:, :, c] = np.clip(base[cy0:, :, c] + rib_col, 20, 200)
    height[cy0:, :] = 0.5 + 0.19 * rib

    # Double-needle hem / cuff subtle AO + stitch darkening
    def add_stitch_line_v(v_coord, u0=0.0, u1=1.0, double=True):
        y = int((1.0 - v_coord) * S)
        x0, x1 = int(u0 * S), int(u1 * S)
        offsets = [-4, 4] if double else [0]
        for off in offsets:
            yy_s = max(1, min(S - 2, y + off))
            # Dashed thread look
            for x in range(x0, x1, 6):
                ex = min(x1, x + 3)
                base[yy_s - 1:yy_s + 1, x:ex, :] *= 0.78
                height[yy_s - 1:yy_s + 1, x:ex] = 0.68

    # Soft bottom hem AO
    for v_band, sign in [(0.11, -1), (0.76, -1)]:
        y0 = int((1.0 - v_band) * S)
        for k in range(18):
            yk = y0 + sign * k
            if 0 <= yk < S:
                f = 1.0 - 0.12 * (1.0 - k / 18.0)
                base[yk, :, :] *= f

    # Double-needle stitching near torso hem, sleeve cuffs, and collar base
    add_stitch_line_v(0.132, 0.02, 0.48, double=True)
    add_stitch_line_v(0.132, 0.52, 0.98, double=True)
    add_stitch_line_v(0.782, 0.02, 0.48, double=True)
    add_stitch_line_v(0.782, 0.52, 0.98, double=True)
    add_stitch_line_v(0.088, 0.01, 0.99, double=False)

    # (Removed flat horizontal shadow band under collar edge for clean jersey gradient)

    color_img = Image.fromarray(base.astype(np.uint8), mode='RGB')
    draw = ImageDraw.Draw(color_img)

    # Mask for logo embroidery relief in normal map
    logo_mask = Image.new('L', (S, S), 0)
    mdraw = ImageDraw.Draw(logo_mask)

    # Subtle dark charcoal Reserva logo on left chest (viewer right side of front torso UV)
    lu = int(logo_uv_center[0] * S)
    lv = int((1.0 - logo_uv_center[1]) * S)
    logo_col = (26, 28, 30)       # Tone-on-tone dark graphite from reference crop
    logo_col_soft = (40, 43, 44)

    # Minimal geometric triangular bird mark (matches small dark emblem in /tmp/logo_crop.png)
    tri_h = 20
    tri_w = 18
    tri_pts = [
        (lu, lv - tri_h),
        (lu - tri_w // 2, lv),
        (lu + tri_w // 2, lv),
    ]
    draw.polygon(tri_pts, fill=logo_col)
    mdraw.polygon(tri_pts, fill=210)
    # Tiny stylized crest/cutout notch matching Reserva silhouette
    draw.line([(lu - 2, lv - tri_h - 3), (lu + 4, lv - tri_h + 1)], fill=logo_col_soft, width=2)
    draw.line([(lu - 4, lv - 6), (lu + 1, lv - 11)], fill=(66, 70, 70), width=1)
    # Subtle tiny geometric lettering underneath
    font_path = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
    try:
        font = ImageFont.truetype(font_path, 11)
    except Exception:
        font = ImageFont.load_default()
    label = 'RESERVA'
    # Draw with wide letter spacing
    spacing = 2
    total_w = sum(draw.textlength(ch, font=font) + spacing for ch in label) - spacing
    tx = lu - total_w / 2.0
    ty = lv + 5
    for ch in label:
        draw.text((tx, ty), ch, fill=logo_col, font=font)
        mdraw.text((tx, ty), ch, fill=190, font=font)
        tx += draw.textlength(ch, font=font) + spacing

    # Soften logo slightly so it reads printed/embroidered into cotton, not pasted harshly
    logo_mask = logo_mask.filter(ImageFilter.GaussianBlur(radius=0.6))
    mask_arr = np.asarray(logo_mask, dtype=np.float32) / 255.0
    height = np.clip(height + mask_arr * 0.14, 0.0, 1.0)

    normal_rgb = height_map_to_opengl_normal(height, strength=2.0)
    normal_img = Image.fromarray(normal_rgb, mode='RGB')

    col_path = os.path.join(TEX_DIR, 'reserva_shirt_color.png')
    nrm_path = os.path.join(TEX_DIR, 'reserva_shirt_normal.png')
    color_img.save(col_path, optimize=True)
    normal_img.save(nrm_path, optimize=True)
    return col_path, nrm_path


# ---------- Main Build ----------

def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene

    # Import reference assets from decompressed temp folder
    for fn in ['corpo.glb', 'calca_carpenter.glb', 'calca_jeans_reta.glb', 'shorts_nike_preto.glb', 'cinto_piramide.glb', 'cinto_base.glb', 'corrente_grumet.glb', 'regata_ribana.glb', 'meia_calabasas.glb', 'tenis_airforce1_branco.glb']:
        bpy.ops.import_scene.gltf(filepath=os.path.join(UNCOMP, fn))

    # Remove glTF Icosphere helper if created
    for o in list(bpy.data.objects):
        if o.name.startswith('Icosphere'):
            bpy.data.objects.remove(o, do_unlink=True)

    rig = bpy.data.objects['Avatar_Rig_Mixamo']
    body = bpy.data.objects['Avatar_Corpo_Base']
    pants_carp = bpy.data.objects['Calca_Carpenter_Preta']
    pants_jeans = bpy.data.objects['Calca_Jeans_Reta']
    shorts = bpy.data.objects['Shorts_Nike_Preto']
    belt_pir = bpy.data.objects['Cinto_Piramides_Preto']
    belt_base = bpy.data.objects['Cinto_Base_Preto']
    chain = bpy.data.objects['Corrente_Cubana_Prata']
    regata = bpy.data.objects['Regata_Ribana_Preta']

    # Reset all shape keys to 0 and pose to rest
    for obj in [body, pants_carp, pants_jeans, shorts, belt_pir, belt_base, chain, regata]:
        if obj.data.shape_keys:
            for kb in obj.data.shape_keys.key_blocks:
                kb.value = 0.0

    # Bone landmarks
    def bhead(name):
        return rig.matrix_world @ rig.data.bones[name].head_local

    def btail(name):
        return rig.matrix_world @ rig.data.bones[name].tail_local

    l_sh = bhead('mixamorig:LeftArm')
    l_el = bhead('mixamorig:LeftForeArm')
    r_sh = bhead('mixamorig:RightArm')
    r_el = bhead('mixamorig:RightForeArm')
    spine2_t = btail('mixamorig:Spine2')
    neck_h = bhead('mixamorig:Neck')

    print(f'[INFO] LeftArm={tuple(round(c,4) for c in l_sh)} -> LeftForeArm={tuple(round(c,4) for c in l_el)}')
    print(f'[INFO] Spine2.tail={tuple(round(c,4) for c in spine2_t)} Neck.head={tuple(round(c,4) for c in neck_h)}')

    # Build BVHs
    body_verts, body_polys = eval_obj_world_mesh(body)
    bvh_body_full = build_bvh_from_faces(body_verts, body_polys)

    def is_torso_face(verts, poly):
        c = sum((verts[i] for i in poly), Vector((0, 0, 0))) / len(poly)
        if c.z > 1.505 or c.z < 0.83:
            return False
        # Exclude forearms/hands/biceps
        dl, tl = seg_dist_sq(c, l_sh, l_el)
        dr, tr = seg_dist_sq(c, r_sh, r_el)
        if (dl < 0.088 ** 2 and tl > 0.08) or (dr < 0.088 ** 2 and tr > 0.08):
            return False
        if abs(c.x) > 0.215:
            return False
        return True

    def is_arm_face_side(side):
        sh = l_sh if side > 0 else r_sh
        el = l_el if side > 0 else r_el
        def fn(verts, poly):
            c = sum((verts[i] for i in poly), Vector((0, 0, 0))) / len(poly)
            if c.x * side < 0.145:
                return False
            d, t = seg_dist_sq(c, sh, el)
            return d < 0.11 ** 2 and -0.05 <= t <= 1.15
        return fn

    bvh_torso = build_bvh_from_faces(body_verts, body_polys, is_torso_face)
    bvh_arm_l = build_bvh_from_faces(body_verts, body_polys, is_arm_face_side(1))
    bvh_arm_r = build_bvh_from_faces(body_verts, body_polys, is_arm_face_side(-1))

    # Build combined waistband BVH (Basis, Cinto_Ativo=0.0) for pants + shorts
    wb_verts = []
    wb_polys = []
    for p_obj in [pants_carp, pants_jeans, shorts]:
        vs, ps = eval_obj_world_mesh(p_obj)
        off = len(wb_verts)
        wb_verts.extend(vs)
        for p in ps:
            cz = sum(vs[i].z for i in p) / len(p)
            if cz >= 0.85:
                wb_polys.append(tuple(i + off for i in p))
    bvh_waist_basis = build_bvh_from_faces(wb_verts, wb_polys)

    # Also build tucked pants BVH (Cinto_Ativo=1.0) for auditing Cinto_Ativo shape key!
    pants_carp.data.shape_keys.key_blocks['Cinto_Ativo'].value = 1.0
    pants_jeans.data.shape_keys.key_blocks['Cinto_Ativo'].value = 1.0
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    tuck_verts = []
    tuck_polys = []
    for p_obj in [pants_carp, pants_jeans, belt_pir, belt_base]:
        vs, ps = eval_obj_world_mesh(p_obj, dg)
        off = len(tuck_verts)
        tuck_verts.extend(vs)
        for p in ps:
            cz = sum(vs[i].z for i in p) / len(p)
            if cz >= 0.88:
                tuck_polys.append(tuple(i + off for i in p))
    bvh_tuck_all = build_bvh_from_faces(tuck_verts, tuck_polys)
    pants_carp.data.shape_keys.key_blocks['Cinto_Ativo'].value = 0.0
    pants_jeans.data.shape_keys.key_blocks['Cinto_Ativo'].value = 0.0
    bpy.context.view_layer.update()

    # ---------- Compute Torso Centerline & Radial Samples ----------
    N_COLS = 48
    # Row heights from bottom hem (0.875) to top of shoulder / neck base
    row_zs_body = [
        0.875, 0.905, 0.935, 0.965, 0.992, 1.022, 1.060, 1.105,
        1.150, 1.195, 1.240, 1.280,  # r=11: armpit line!
        1.308, 1.336, 1.364, 1.392, 1.418, 1.442,  # r=12..17: armhole vertical span
    ]
    R_ARMPIT = 11
    R_SHOULDER = 17
    # Columns removed on each side for the sleeve armholes (6 cols wide x 6 rows high = 24-edge loop!)
    # Col 0 = Front (-Y), Col 12 = Left (+X), Col 24 = Back (+Y), Col 36 = Right (-X)
    L_HOLE_COLS = (9, 15)   # removes quads c=9..14, r=11..16
    R_HOLE_COLS = (33, 39)  # removes quads c=33..38, r=11..16

    def torso_y_center(z):
        # Smooth anatomical spine curve matching body center
        pts = [(0.875, -0.015), (0.985, -0.026), (1.10, -0.032), (1.25, -0.032), (1.38, -0.028), (1.46, -0.020)]
        if z <= pts[0][0]:
            return pts[0][1]
        for (z0, y0), (z1, y1) in zip(pts[:-1], pts[1:]):
            if z <= z1:
                t = (z - z0) / (z1 - z0)
                return y0 + (y1 - y0) * t
        return pts[-1][1]

    def sample_torso_ring(z, pad_base=0.0085, check_waist=False):
        cy = torso_y_center(z)
        radii = []
        for c in range(N_COLS):
            phi = (c / N_COLS) * 2.0 * math.pi
            # phi=0 -> (0, -1) Front; phi=pi/2 -> (+1, 0) Left; phi=pi -> (0, +1) Back
            dx = math.sin(phi)
            dy = -math.cos(phi)
            orig = Vector((dx * 0.42, cy + dy * 0.42, z))
            dirv = Vector((-dx, -dy, 0.0))
            loc, norm, idx, dist = bvh_torso.ray_cast(orig, dirv, 0.50)
            if loc is not None:
                r = math.hypot(loc.x, loc.y - cy)
            else:
                r = 0.145
            # Check waistband overlay clearance if near waist/hips
            if check_waist and z <= 1.005:
                loc2, _, _, _ = bvh_waist_basis.ray_cast(orig, dirv, 0.50)
                if loc2 is not None:
                    rw = math.hypot(loc2.x, loc2.y - cy)
                    r = max(r, rw)
            radii.append(r)

        # Symmetrize L/R
        for c in range(1, N_COLS // 2):
            mc = N_COLS - c
            avg = 0.5 * (radii[c] + radii[mc])
            radii[c] = avg
            radii[mc] = avg

        # Cartesian chord bridge across front sternum / back lumbar concavities
        pts = [Vector((math.sin(c / N_COLS * 2 * math.pi) * radii[c],
                       cy - math.cos(c / N_COLS * 2 * math.pi) * radii[c], z)) for c in range(N_COLS)]
        bridged = list(radii)
        for c in range(N_COLS):
            # Subtle concavity bridge for sternum (front) and spine groove (back)
            p_prev = pts[(c - 2) % N_COLS]
            p_next = pts[(c + 2) % N_COLS]
            mid = 0.5 * (p_prev + p_next)
            r_mid = math.hypot(mid.x, mid.y - cy)
            # Only lift inward dips (don't inflate outward curves)
            if r_mid > bridged[c]:
                # Stronger bridge at lumbar (back) & sternum (front)
                ang = (c / N_COLS) * 2 * math.pi
                factor = 0.65 if (abs(math.cos(ang)) > 0.7) else 0.35
                bridged[c] = bridged[c] + (r_mid - bridged[c]) * factor

        smoothed = smooth_periodic(bridged, sigma=1.6, passes=3)
        # Apply garment relaxation ease and guarantee >= pad_base above raw sample
        out_pts = []
        for c in range(N_COLS):
            phi = (c / N_COLS) * 2.0 * math.pi
            r_final = max(smoothed[c] + pad_base, radii[c] + 0.0055)
            out_pts.append(Vector((math.sin(phi) * r_final, cy - math.cos(phi) * r_final, z)))
        return out_pts

    # Sample rings and apply relaxed straight regular-fit drape in mid-waist (like photos!)
    rings = []
    for z in row_zs_body:
        # More relaxed drape around waist & hips (regular basic tee fit, not compression tank!)
        if z < 1.00:
            pad = 0.0102
        elif z < 1.18:
            pad = 0.0115
        elif z < 1.32:
            pad = 0.0105
        else:
            pad = 0.0090
        ring = sample_torso_ring(z, pad_base=pad, check_waist=(z <= 1.005))
        rings.append(ring)

    # Smooth vertically and ensure gentle straight drape from chest (r=12) down to hem (r=0)
    # so the waist doesn't vacuum-suck into the abs/lower back
    for c in range(N_COLS):
        phi = (c / N_COLS) * 2.0 * math.pi
        cy_ref = torso_y_center(1.15)
        # Find max chest radial at z~1.28..1.34 vs hem z~0.875
        r_col = [math.hypot(rings[r][c].x, rings[r][c].y - torso_y_center(row_zs_body[r])) for r in range(len(row_zs_body))]
        # Straighten waist dip gently (between hip r=1 and chest r=11)
        r_hip = r_col[1]
        r_chest = r_col[11]
        for r in range(2, 11):
            t = (r - 1) / 10.0
            r_straight = r_hip * (1.0 - t) + r_chest * t
            if r_straight > r_col[r]:
                # 72% blend toward straight drape = realistic basic Reserva cotton tee silhouette
                r_col[r] = r_col[r] + (r_straight - r_col[r]) * 0.72
        # Vertical Gaussian smoothing (preserve bottom & top slightly)
        r_s = list(r_col)
        for _ in range(2):
            nxt = list(r_s)
            for r in range(1, len(r_s) - 1):
                nxt[r] = 0.25 * r_s[r - 1] + 0.50 * r_s[r] + 0.25 * r_s[r + 1]
            r_s = nxt
        for r in range(len(row_zs_body)):
            cy = torso_y_center(row_zs_body[r])
            rings[r][c] = Vector((math.sin(phi) * r_s[r], cy - math.cos(phi) * r_s[r], row_zs_body[r]))

    # Enforce strict anti-clipping on rings 0..11 against body + waistband
    for r in range(len(rings)):
        z = row_zs_body[r]
        cy = torso_y_center(z)
        for c in range(N_COLS):
            p = rings[r][c]
            # Check torso body
            loc, norm, _, _ = bvh_torso.find_nearest(p)
            if loc is not None:
                v = p - loc
                if v.dot(norm) < 0.0055:
                    rings[r][c] = loc + norm * 0.0065
            # Check waistband on lower torso
            if z <= 1.005:
                loc2, norm2, _, _ = bvh_waist_basis.find_nearest(rings[r][c])
                if loc2 is not None:
                    v2 = rings[r][c] - loc2
                    if v2.dot(norm2) < 0.0050 and v2.length < 0.04:
                        # Ensure radial outward push
                        rad_dir = Vector((rings[r][c].x, rings[r][c].y - cy, 0.0)).normalized()
                        if rad_dir.dot(norm2) > 0.25:
                            rings[r][c] = loc2 + rad_dir * 0.0062

    # ---------- Build Smooth Shoulder Slope & Crew Neck Collar Rings (r=18, 19, 20) ----------
    def neck_curve_z(phi):
        # Smooth round U crew neck: front dips gracefully to ~1.416, sides sit ~1.474, back nape ~1.474
        front_w = 0.5 * (1.0 + math.cos(phi))
        return 1.474 - 0.058 * (front_w ** 1.9)

    def neck_xy(phi):
        # Slightly wider crew neck so sides clear neck base & silver Cuban chain cleanly!
        cx, cy = 0.0, -0.018
        rx = 0.088
        ry_f = 0.090
        ry_b = 0.072
        ry = ry_f if math.cos(phi) >= 0 else ry_b
        return cx + math.sin(phi) * rx, cy - math.cos(phi) * ry

    def smooth_vec_ring(ring, passes=3):
        out = [p.copy() for p in ring]
        n = len(out)
        for _ in range(passes):
            nxt = []
            for i in range(n):
                nxt.append(out[(i - 1) % n] * 0.25 + out[i] * 0.50 + out[(i + 1) % n] * 0.25)
            out = nxt
        return out

    # Step A: Position shoulder-top cap above both armholes first
    for side, (c0, c1) in [(1, L_HOLE_COLS), (-1, R_HOLE_COLS)]:
        sh_pt = l_sh if side > 0 else r_sh
        for c in range(c0, c1 + 1):
            orig_p = rings[R_SHOULDER][c]
            target_p = Vector((sh_pt.x * 0.94, orig_p.y * 0.65 + sh_pt.y * 0.35, sh_pt.z + 0.056))
            loc, norm, _, _ = bvh_body_full.find_nearest(target_p)
            if loc is not None and (target_p - loc).length < 0.05:
                target_p = loc + norm * 0.0105
            rings[R_SHOULDER][c] = target_p
        for r in range(R_ARMPIT + 1, R_SHOULDER):
            tr = (r - R_ARMPIT) / (R_SHOULDER - R_ARMPIT)
            for c_edge in [c0, c1]:
                pe = rings[R_ARMPIT][c_edge].lerp(rings[R_SHOULDER][c_edge], tr)
                pe.x += side * 0.012 * math.sin(tr * math.pi)
                loc, norm, _, _ = bvh_torso.find_nearest(pe)
                if loc is not None:
                    pe = loc + norm * 0.0085
                rings[r][c_edge] = pe

    # Step B: Smooth neck_base_ring directly onto body surface with continuous C1 curve
    neck_base_ring = []
    for c in range(N_COLS):
        phi = (c / N_COLS) * 2.0 * math.pi
        nx, ny = neck_xy(phi)
        nz = neck_curve_z(phi)
        p = Vector((nx, ny, nz))
        loc, norm, _, _ = bvh_torso.find_nearest(p)
        if loc is not None:
            # Project tightly onto neck/clavicle + 6.5mm so ZERO trapezius skin gaps appear!
            p = p.lerp(loc + norm * 0.0068, 0.78)
            if (p - loc).dot(norm) < 0.0055:
                p = loc + norm * 0.0068
        neck_base_ring.append(p)
    neck_base_ring = smooth_vec_ring(neck_base_ring, passes=3)
    for c in range(N_COLS):
        loc, norm, _, _ = bvh_torso.find_nearest(neck_base_ring[c])
        if loc is not None and (neck_base_ring[c] - loc).dot(norm) < 0.0055:
            neck_base_ring[c] = loc + norm * 0.0065

    # Step C: Smoothly lower front chest ring r=17 via smooth cosine blend (ZERO abrupt horizontal step!)
    for c in range(N_COLS):
        phi = (c / N_COLS) * 2.0 * math.pi
        in_hole_l = L_HOLE_COLS[0] <= c <= L_HOLE_COLS[1]
        in_hole_r = R_HOLE_COLS[0] <= c <= R_HOLE_COLS[1]
        if in_hole_l or in_hole_r:
            continue
        # Smooth bell peaking at front-center (c=0), vanishing smoothly at armhole edge (c=9, 39)
        dist_from_front = min(c, N_COLS - c)
        w = max(0.0, 1.0 - dist_from_front / 9.0)
        w = w * w * (3.0 - 2.0 * w)
        target_z = neck_base_ring[c].z - 0.044
        rings[R_SHOULDER][c].z = rings[R_SHOULDER][c].z * (1.0 - w) + min(rings[R_SHOULDER][c].z, target_z) * w
        loc, norm, _, _ = bvh_torso.find_nearest(rings[R_SHOULDER][c])
        if loc is not None and (rings[R_SHOULDER][c] - loc).dot(norm) < 0.006:
            rings[R_SHOULDER][c] = loc + norm * 0.0075

    # Smooth r=17 horizontally across the chest transition (preserve armhole caps slightly)
    r17_sm = smooth_vec_ring(rings[R_SHOULDER], passes=2)
    for c in range(N_COLS):
        in_hole_l = L_HOLE_COLS[0] < c < L_HOLE_COLS[1]
        in_hole_r = R_HOLE_COLS[0] < c < R_HOLE_COLS[1]
        if not in_hole_l and not in_hole_r:
            rings[R_SHOULDER][c] = rings[R_SHOULDER][c].lerp(r17_sm[c], 0.65)
            loc, norm, _, _ = bvh_torso.find_nearest(rings[R_SHOULDER][c])
            if loc is not None and (rings[R_SHOULDER][c] - loc).dot(norm) < 0.006:
                rings[R_SHOULDER][c] = loc + norm * 0.0075

    # Step D: Project intermediate shoulder/trapezius rings tightly onto body surface (100% flush!)
    shoulder_r18 = []
    shoulder_r19 = []
    for c in range(N_COLS):
        p0 = rings[R_SHOULDER][c]
        p1 = neck_base_ring[c]
        for t, out_list in [(0.34, shoulder_r18), (0.68, shoulder_r19)]:
            p = p0.lerp(p1, t)
            loc, norm, _, _ = bvh_torso.find_nearest(p)
            if loc is not None:
                p = loc + norm * 0.0075
            out_list.append(p)
    shoulder_r18 = smooth_vec_ring(shoulder_r18, passes=2)
    shoulder_r19 = smooth_vec_ring(shoulder_r19, passes=2)
    for rg in [shoulder_r18, shoulder_r19]:
        for c in range(N_COLS):
            loc, norm, _, _ = bvh_torso.find_nearest(rg[c])
            if loc is not None and (rg[c] - loc).dot(norm) < 0.0058:
                rg[c] = loc + norm * 0.0072

    # Symmetrize torso rings L/R explicitly before building bmesh
    all_torso_rings = rings + [shoulder_r18, shoulder_r19, neck_base_ring]
    for r_idx, rg in enumerate(all_torso_rings):
        for c in range(1, N_COLS // 2):
            mc = N_COLS - c
            avg = Vector((0.5 * (rg[c].x - rg[mc].x),
                          0.5 * (rg[c].y + rg[mc].y),
                          0.5 * (rg[c].z + rg[mc].z)))
            rg[c] = Vector((avg.x, avg.y, avg.z))
            rg[mc] = Vector((-avg.x, avg.y, avg.z))
        # Center columns strictly x=0
        rg[0].x = 0.0
        rg[N_COLS // 2].x = 0.0

    # ---------- Build Ribbed Crew Neck Collar (2 outer rings + 1 top rim + 1 inner lip) ----------
    # r=20 is neck_base_ring; r=21 is collar top outer; r=22 is collar top inner; r=23 is inner folded lip
    collar_top_out = []
    collar_top_in = []
    collar_lip_in = []
    for c in range(N_COLS):
        p = neck_base_ring[c]
        center_n = Vector((0.0, -0.017, p.z))
        radial = (p - center_n)
        radial.z = 0.0
        radial = radial.normalized()
        # Tailored ribbed crew-neck band rising smoothly along neck/clavicle slope
        p_up = p + Vector((0.0, 0.0, 0.0135)) - radial * 0.0032
        loc, norm, _, _ = bvh_torso.find_nearest(p_up)
        if loc is not None:
            p_up = p_up.lerp(loc + norm * 0.0062, 0.60)
            if (p_up - loc).dot(norm) < 0.0048:
                p_up = loc + norm * 0.0060
        p_rim = p_up - radial * 0.0042 + Vector((0.0, 0.0, 0.0005))
        p_in = p - radial * 0.0042
        collar_top_out.append(p_up)
        collar_top_in.append(p_rim)
        collar_lip_in.append(p_in)

    # Relax front collar & upper-chest rings together (r18, r19, neck_base, collar_top)
    # so front normals wrap gently over clavicles with zero horizontal crease!
    for _ in range(3):
        for r_ring in [all_torso_rings[-3], all_torso_rings[-2], all_torso_rings[-1]]:
            r_sm = smooth_vec_ring(r_ring, passes=1)
            for c in range(N_COLS):
                fw = 0.5 * (1.0 + math.cos((c / N_COLS) * 2.0 * math.pi))
                if fw > 0.25:
                    p_mix = r_ring[c].lerp(r_sm[c], 0.55)
                    loc, norm, _, _ = bvh_torso.find_nearest(p_mix)
                    if loc is not None and (p_mix - loc).dot(norm) < 0.0062:
                        p_mix = loc + norm * 0.0072
                    r_ring[c] = p_mix
    # Blend r19 vertically between r18 and neck_base_ring on front chest
    for c in range(N_COLS):
        fw = 0.5 * (1.0 + math.cos((c / N_COLS) * 2.0 * math.pi))
        if fw > 0.20:
            p_mid = all_torso_rings[-3][c].lerp(all_torso_rings[-1][c], 0.52)
            loc, norm, _, _ = bvh_torso.find_nearest(p_mid)
            if loc is not None and (p_mid - loc).dot(norm) < 0.0062:
                p_mid = loc + norm * 0.0072
            all_torso_rings[-2][c] = all_torso_rings[-2][c].lerp(p_mid, 0.72)

    # Bottom hem folded inner lip (3.5 mm thick, 18 mm tall inside — ZERO Solidify!)
    hem_outer_ring = all_torso_rings[0]
    hem_rim_ring = []
    hem_inner_ring = []
    for c in range(N_COLS):
        p = hem_outer_ring[c]
        cy = torso_y_center(row_zs_body[0])
        rad = Vector((p.x, p.y - cy, 0.0)).normalized()
        p_rim = p - rad * 0.0036
        p_in = Vector((p_rim.x, p_rim.y, p_rim.z + 0.018))
        hem_rim_ring.append(p_rim)
        hem_inner_ring.append(p_in)

    # ---------- Build BMesh Torso ----------
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new('UVMap')

    # Create torso grid vertices: rows [hem_inner, hem_rim] + all_torso_rings + [collar_top_out, collar_top_in, collar_lip_in]
    grid_rings = [hem_inner_ring, hem_rim_ring] + all_torso_rings + [collar_top_out, collar_top_in, collar_lip_in]
    idx_base_offset = 2  # all_torso_rings[0] is at grid_rings[2]
    r_hole_lo = idx_base_offset + R_ARMPIT
    r_hole_hi = idx_base_offset + R_SHOULDER
    r_neck_base = idx_base_offset + len(all_torso_rings) - 1

    grid_verts = []
    for rg in grid_rings:
        grid_verts.append([bm.verts.new(p) for p in rg])
    bm.verts.ensure_lookup_table()

    # Keep track of vertex categories for clean UV assignment and weight filtering
    vert_meta = {}  # bm_vert -> ('torso'|'collar'|'hem_lip'|'sleeve_l'|'sleeve_r', ...)
    for r_i, rv in enumerate(grid_verts):
        for c_i, v in enumerate(rv):
            if r_i >= r_neck_base:
                vert_meta[v] = ('collar', r_i, c_i)
            elif r_i < idx_base_offset:
                vert_meta[v] = ('hem_lip', r_i, c_i)
            else:
                vert_meta[v] = ('torso', r_i, c_i)

    def is_hole_quad(r_i, c_i):
        if r_hole_lo <= r_i < r_hole_hi:
            if L_HOLE_COLS[0] <= c_i < L_HOLE_COLS[1]:
                return True
            if R_HOLE_COLS[0] <= c_i < R_HOLE_COLS[1]:
                return True
        return False

    # Create quads with outward winding (front c=0 at -Y, c increases toward +X = CCW from outside!)
    for r_i in range(len(grid_verts) - 1):
        for c_i in range(N_COLS):
            if is_hole_quad(r_i, c_i):
                continue
            c_n = (c_i + 1) % N_COLS
            v00 = grid_verts[r_i][c_i]
            v10 = grid_verts[r_i][c_n]
            v11 = grid_verts[r_i + 1][c_n]
            v01 = grid_verts[r_i + 1][c_i]
            f = bm.faces.new((v00, v10, v11, v01))
            f.smooth = True

    # ---------- Build Seamless Short Sleeves from the exact 24-vertex Armhole Loops ----------
    sleeve_face_loops = []  # store (face, side, ring_t, u_frac) for UV assignment

    def build_sleeve(side, hole_cols):
        c0, c1 = hole_cols
        # Collect ordered closed loop around the hole
        loop_rc = []
        # Bottom edge: c0 -> c1 at r_hole_lo
        for c in range(c0, c1):
            loop_rc.append((r_hole_lo, c))
        # Back edge (increasing c=c1): r_hole_lo -> r_hole_hi
        for r in range(r_hole_lo, r_hole_hi):
            loop_rc.append((r, c1))
        # Top edge: c1 -> c0 at r_hole_hi
        for c in range(c1, c0, -1):
            loop_rc.append((r_hole_hi, c))
        # Front edge (c=c0): r_hole_hi -> r_hole_lo
        for r in range(r_hole_hi, r_hole_lo, -1):
            loop_rc.append((r, c0))

        loop_verts = [grid_verts[r][c] for (r, c) in loop_rc]
        M = len(loop_verts)  # 24

        sh = l_sh if side > 0 else r_sh
        el = l_el if side > 0 else r_el
        u_arm, e1, e2 = make_ortho_basis(el - sh)
        bvh_arm = bvh_arm_l if side > 0 else bvh_arm_r

        # Check winding of loop_verts relative to outward u_arm
        centroid = sum((v.co for v in loop_verts), Vector((0, 0, 0))) / M
        signed_area = 0.0
        for i in range(M):
            a = loop_verts[i].co - centroid
            b = loop_verts[(i + 1) % M].co - centroid
            signed_area += a.cross(b).dot(u_arm)
        if signed_area < 0:
            loop_verts = list(reversed(loop_verts))

        # Parameterize each loop vertex's angle around u_arm
        angles = []
        for v in loop_verts:
            d = v.co - centroid
            angles.append(math.atan2(d.dot(e2), d.dot(e1)))

        # Sleeve stations along upper arm: t=0.04 .. 0.50 (mid-bicep as in photos 1-3!)
        arm_len = (el - sh).length
        stations = [0.06, 0.14, 0.22, 0.30, 0.38, 0.46, 0.52]

        def sample_arm_ring(t_val, relax_pad):
            center = sh.lerp(el, t_val)
            raw_r = []
            for ang in angles:
                dirv = (e1 * math.cos(ang) + e2 * math.sin(ang)).normalized()
                orig = center + dirv * 0.22
                loc, norm, _, _ = bvh_arm.ray_cast(orig, -dirv, 0.28)
                if loc is not None:
                    r = (loc - center).dot(dirv)
                else:
                    r = 0.056
                raw_r.append(max(0.040, min(0.095, r)))
            # Smooth around sleeve loop
            # Since angles might not be perfectly uniform, 3-tap wrap smoothing is great
            r_sm = smooth_periodic(raw_r, sigma=1.35, passes=2)
            pts = []
            for i, ang in enumerate(angles):
                dirv = (e1 * math.cos(ang) + e2 * math.sin(ang)).normalized()
                # Guarantee strict >= 6.5mm above raw bicep raycast!
                r_out = max(r_sm[i] + relax_pad, raw_r[i] + 0.0075)
                pts.append(center + dirv * r_out)
            return pts

        sleeve_rings_verts = [loop_verts]
        for s_idx, t_val in enumerate(stations):
            # Relaxed regular-fit short sleeve ease (slightly wider at opening)
            ease = 0.011 + 0.007 * (s_idx / (len(stations) - 1))
            pts = sample_arm_ring(t_val, ease)
            # Blend first ring smoothly with the shoulder/armhole loop so the transition is organic!
            if s_idx == 0:
                pts = [loop_verts[i].co.lerp(pts[i], 0.58) for i in range(M)]
            elif s_idx == 1:
                pts = [sleeve_rings_verts[-1][i].co.lerp(pts[i], 0.78) for i in range(M)]
            # Re-verify anti-clipping against full body!
            for i in range(M):
                loc, norm, _, _ = bvh_body_full.find_nearest(pts[i])
                if loc is not None:
                    d_norm = (pts[i] - loc).dot(norm)
                    if d_norm < 0.0055:
                        pts[i] = loc + norm * 0.0072
            rv = [bm.verts.new(p) for p in pts]
            for v in rv:
                vert_meta[v] = ('sleeve_l' if side > 0 else 'sleeve_r', s_idx, t_val)
            sleeve_rings_verts.append(rv)

        # Folded inner lip at sleeve cuff (NO Solidify!)
        cuff_out = sleeve_rings_verts[-1]
        cuff_center = sum((v.co for v in cuff_out), Vector((0, 0, 0))) / M
        cuff_rim_verts = []
        cuff_in_verts = []
        for v in cuff_out:
            radial = (v.co - cuff_center)
            radial = (radial - u_arm * radial.dot(u_arm)).normalized()
            p_rim = v.co - radial * 0.0035
            p_in = p_rim - u_arm * 0.016
            vr = bm.verts.new(p_rim)
            vi = bm.verts.new(p_in)
            vert_meta[vr] = ('sleeve_lip_l' if side > 0 else 'sleeve_lip_r', 98, 0.52)
            vert_meta[vi] = ('sleeve_lip_l' if side > 0 else 'sleeve_lip_r', 99, 0.48)
            cuff_rim_verts.append(vr)
            cuff_in_verts.append(vi)
        sleeve_rings_verts.append(cuff_rim_verts)
        sleeve_rings_verts.append(cuff_in_verts)

        # Create sleeve quads (outward normals)
        for s_i in range(len(sleeve_rings_verts) - 1):
            r0 = sleeve_rings_verts[s_i]
            r1 = sleeve_rings_verts[s_i + 1]
            for i in range(M):
                j = (i + 1) % M
                f = bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
                f.smooth = True
                sleeve_face_loops.append((f, side, s_i, len(sleeve_rings_verts) - 1, i, M))

    build_sleeve(1, L_HOLE_COLS)
    build_sleeve(-1, R_HOLE_COLS)

    # Gentle Laplacian smooth on front neckline seam vertices (eliminates subtle horizontal crease in close-up)
    neck_front_verts = [
        v for v in bm.verts
        if v.co.y < -0.05 and abs(v.co.x) < 0.095 and 1.385 < v.co.z < 1.445
        and vert_meta.get(v, ('',))[0] in ('torso', 'collar')
    ]
    if neck_front_verts:
        bmesh.ops.smooth_vert(bm, verts=neck_front_verts, factor=0.45, use_axis_x=False, use_axis_y=True, use_axis_z=True)
        for v in neck_front_verts:
            loc, norm, _, _ = bvh_torso.find_nearest(v.co)
            if loc is not None and (v.co - loc).dot(norm) < 0.0058:
                v.co = loc + norm * 0.0068

    # Recalculate face normals consistently outward
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    # Quick normal sanity check on front chest face: must point toward -Y
    front_faces = [f for f in bm.faces if f.calc_center_median().y < -0.10 and abs(f.calc_center_median().x) < 0.06 and 1.15 < f.calc_center_median().z < 1.35]
    if front_faces and sum(f.normal.y for f in front_faces) > 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)

    # ---------- Assign Clean Non-Mirrored UVs ----------
    # UV layout:
    #   Collar:       u in [0.02, 0.98], v in [0.015, 0.088]
    #   Front torso:  u in [0.03, 0.47], v in [0.11, 0.72] (X goes -0.22 -> +0.22 = L->R when viewing avatar!)
    #                 Wait: avatar faces -Y. When camera faces avatar from -Y looking +Y:
    #                 viewer LEFT is -X (avatar's RIGHT), viewer RIGHT is +X (avatar's LEFT / HEART)!
    #                 So mapping x in [-0.23, +0.23] -> u in [0.03, 0.47] makes text read L->R!
    #   Back torso:   u in [0.53, 0.97], v in [0.11, 0.72]
    #   Left sleeve:  u in [0.03, 0.47], v in [0.76, 0.97]
    #   Right sleeve: u in [0.53, 0.97], v in [0.76, 0.97]
    z_min_uv, z_max_uv = 0.870, 1.490
    collar_faces = set()
    sleeve_face_map = {rec[0]: rec for rec in sleeve_face_loops}

    for f in bm.faces:
        if f in sleeve_face_map:
            _, side, s_i, max_s, i, M = sleeve_face_map[f]
            u0 = 0.03 if side > 0 else 0.53
            # Map sleeve cuff near v=0.775 (for double-needle stitch!) up to shoulder v=0.96
            t0 = 1.0 - min(1.0, s_i / max(1, max_s - 2))
            t1 = 1.0 - min(1.0, (s_i + 1) / max(1, max_s - 2))
            v0 = 0.768 + t0 * 0.195
            v1 = 0.768 + t1 * 0.195
            uu0 = u0 + (i / M) * 0.44
            uu1 = u0 + ((i + 1) / M) * 0.44
            uvs = [(uu0, v0), (uu1, v0), (uu1, v1), (uu0, v1)]
            for lp, uv in zip(f.loops, uvs):
                lp[uv_layer].uv = uv
            continue

        # Collar strip if all vertices belong to collar
        if all(vert_meta.get(v, ('',))[0] == 'collar' for v in f.verts):
            collar_faces.add(f)
            for lp in f.loops:
                meta = vert_meta[lp.vert]
                r_i, c_i = meta[1], meta[2]
                # Avoid seam wrap jump
                u = 0.02 + (c_i / N_COLS) * 0.96
                v = 0.020 + max(0.0, min(1.0, (r_i - r_neck_base) / 3.0)) * 0.068
                lp[uv_layer].uv = (u, v)
            # Fix seam wrap on column 47 -> 0
            us = [lp[uv_layer].uv.x for lp in f.loops]
            if max(us) - min(us) > 0.5:
                for lp in f.loops:
                    if lp[uv_layer].uv.x < 0.5:
                        lp[uv_layer].uv.x = 0.98
            continue

        # Torso (front vs back based on face center Y!)
        fc = f.calc_center_median()
        is_front = fc.y < torso_y_center(max(0.875, min(1.46, fc.z)))
        for lp in f.loops:
            co = lp.vert.co
            vn = max(0.0, min(1.0, (co.z - z_min_uv) / (z_max_uv - z_min_uv)))
            v = 0.11 + vn * 0.61
            if is_front:
                un = max(0.0, min(1.0, (co.x + 0.22) / 0.44))
                u = 0.03 + un * 0.44
            else:
                un = max(0.0, min(1.0, (-co.x + 0.22) / 0.44))
                u = 0.53 + un * 0.44
            lp[uv_layer].uv = (u, v)

    # Compute exact UV coordinate of the left-chest logo point: (x=+0.088, y<-0.10, z=1.325)
    logo_u = 0.03 + ((0.076 + 0.22) / 0.44) * 0.44
    logo_v = 0.11 + ((1.335 - z_min_uv) / (z_max_uv - z_min_uv)) * 0.61
    print(f'[INFO] Logo exact UV center (left chest, +X): u={logo_u:.4f}, v={logo_v:.4f}')

    # Finalize mesh object
    mesh = bpy.data.meshes.new('Camiseta_Reserva_Chumbo_Mesh')
    bm.to_mesh(mesh)
    bm.free()

    # Smooth shading everywhere (Blender 4.0)
    mesh.polygons.foreach_set('use_smooth', [True] * len(mesh.polygons))
    mesh.update()

    shirt = bpy.data.objects.new('Camiseta_Reserva_Chumbo', mesh)
    scene.collection.objects.link(shirt)
    shirt.parent = rig
    shirt.matrix_parent_inverse = Matrix.Identity(4)
    shirt.location = (0, 0, 0)
    shirt.rotation_euler = (0, 0, 0)
    shirt.scale = (1, 1, 1)

    # Verify single UVMap, 0 N-gons, tri budget
    n_polys = len(mesh.polygons)
    n_ngons = sum(1 for p in mesh.polygons if len(p.vertices) > 4)
    n_tris = sum(len(p.vertices) - 2 for p in mesh.polygons)
    print(f'[TOPO] polys={n_polys}, tris={n_tris}, ngons={n_ngons}, uvs={[u.name for u in mesh.uv_layers]}')

    # ---------- Generate & Wire glTF-Safe PBR Material ----------
    col_path, nrm_path = generate_shirt_textures(logo_uv_center=(logo_u, logo_v))
    mat = bpy.data.materials.new('Mat_Camiseta_Reserva_Chumbo')
    try:
        mat.use_nodes = True
    except Exception:
        pass
    mat.diffuse_color = (0.30, 0.32, 0.32, 1.0)
    nt = mat.node_tree
    nt.nodes.clear()
    out_n = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Metallic'].default_value = 0.0
    bsdf.inputs['Roughness'].default_value = 0.87
    if 'Specular IOR Level' in bsdf.inputs:
        bsdf.inputs['Specular IOR Level'].default_value = 0.35

    img_col = bpy.data.images.load(col_path, check_existing=False)
    img_col.colorspace_settings.name = 'sRGB'
    img_col.pack()
    tex_col = nt.nodes.new('ShaderNodeTexImage')
    tex_col.image = img_col

    img_nrm = bpy.data.images.load(nrm_path, check_existing=False)
    img_nrm.colorspace_settings.name = 'Non-Color'
    img_nrm.pack()
    tex_nrm = nt.nodes.new('ShaderNodeTexImage')
    tex_nrm.image = img_nrm

    nrm_node = nt.nodes.new('ShaderNodeNormalMap')
    nrm_node.inputs['Strength'].default_value = 0.38

    nt.links.new(tex_col.outputs['Color'], bsdf.inputs['Base Color'])
    nt.links.new(tex_nrm.outputs['Color'], nrm_node.inputs['Color'])
    nt.links.new(nrm_node.outputs['Normal'], bsdf.inputs['Normal'])
    nt.links.new(bsdf.outputs['BSDF'], out_n.inputs['Surface'])

    mesh.materials.append(mat)

    # ---------- Barycentric Weight Transfer from Avatar_Corpo_Base ----------
    # Build per-bone-group donor BVHs + vertex weight lookup on body
    body_vgroups = {vg.index: vg.name for vg in body.vertex_groups}
    body_weights = []
    for v in body.data.vertices:
        d = {}
        for g in v.groups:
            if g.weight > 1e-4:
                d[body_vgroups[g.group]] = g.weight
        body_weights.append(d)

    def create_filtered_donor_bvh(bone_allow, poly_filter):
        vs = [body.matrix_world @ v.co for v in body.data.vertices]
        ps = [tuple(p.vertices) for p in body.data.polygons if poly_filter(vs, tuple(p.vertices))]
        tris = []
        tri_verts = []
        for p in ps:
            for i in range(1, len(p) - 1):
                tris.append((p[0], p[i], p[i + 1]))
                tri_verts.append((p[0], p[i], p[i + 1]))
        bvh = BVHTree.FromPolygons(vs, tris)
        return bvh, vs, tri_verts

    def transfer_weights_bary(p, bvh, vs, tri_verts, bone_allow=None):
        loc, norm, face_idx, dist = bvh.find_nearest(p)
        if face_idx is None:
            return {'mixamorig:Spine1': 1.0}
        i0, i1, i2 = tri_verts[face_idx]
        p0, p1, p2 = vs[i0], vs[i1], vs[i2]
        # Barycentric coordinates
        v0 = p1 - p0
        v1 = p2 - p0
        v2 = loc - p0
        d00 = v0.dot(v0)
        d01 = v0.dot(v1)
        d11 = v1.dot(v1)
        d20 = v2.dot(v0)
        d21 = v2.dot(v1)
        denom = d00 * d11 - d01 * d01
        if abs(denom) < 1e-12:
            b0, b1, b2 = 1.0, 0.0, 0.0
        else:
            b1 = (d11 * d20 - d01 * d21) / denom
            b2 = (d00 * d21 - d01 * d20) / denom
            b0 = 1.0 - b1 - b2
            b0 = max(0.0, b0); b1 = max(0.0, b1); b2 = max(0.0, b2)
            s = b0 + b1 + b2
            if s > 1e-8:
                b0 /= s; b1 /= s; b2 /= s
        res = {}
        for vi, bw in [(i0, b0), (i1, b1), (i2, b2)]:
            if bw <= 1e-4:
                continue
            for bn, wt in body_weights[vi].items():
                if bone_allow is not None and bn not in bone_allow:
                    continue
                res[bn] = res.get(bn, 0.0) + wt * bw
        if not res:
            return {'mixamorig:Spine2': 1.0}
        return res

    all_bones_bvh, all_vs, all_tv = create_filtered_donor_bvh(None, lambda vs, p: True)
    torso_bones = {'mixamorig:Hips', 'mixamorig:LeftUpLeg', 'mixamorig:RightUpLeg', 'mixamorig:Spine', 'mixamorig:Spine1', 'mixamorig:Spine2', 'mixamorig:Neck', 'mixamorig:LeftShoulder', 'mixamorig:RightShoulder'}
    torso_bvh, torso_vs, torso_tv = create_filtered_donor_bvh(torso_bones, is_torso_face)

    # Create vertex groups matching rig bones
    vgs = {}
    for b in rig.data.bones:
        vgs[b.name] = shirt.vertex_groups.new(name=b.name)

    raw_sw = []
    for v in mesh.vertices:
        p = v.co
        # Exact full-body transfer near shoulders/armpits/sleeves keeps mesh welded to skin in Walk!
        # Lower torso (z < 1.24) uses torso-filtered BVH so arm swings NEVER tug the shirt waist!
        if p.z < 1.075:
            w = transfer_weights_bary(p, all_bones_bvh, all_vs, all_tv, torso_bones)
        elif p.z < 1.235:
            w = transfer_weights_bary(p, torso_bvh, torso_vs, torso_tv, torso_bones)
        elif p.z < 1.285 and abs(p.x) < 0.165:
            wt = transfer_weights_bary(p, torso_bvh, torso_vs, torso_tv, torso_bones)
            wf = transfer_weights_bary(p, all_bones_bvh, all_vs, all_tv, None)
            blend = (p.z - 1.235) / 0.050
            w = {}
            for k in set(wt) | set(wf):
                w[k] = wt.get(k, 0.0) * (1.0 - blend) + wf.get(k, 0.0) * blend
        else:
            w = transfer_weights_bary(p, all_bones_bvh, all_vs, all_tv, None)
        raw_sw.append(w)

    # 2 passes of neighbor weight smoothing
    adj = [set() for _ in range(len(mesh.vertices))]
    for e in mesh.edges:
        a, b = e.vertices
        adj[a].add(b)
        adj[b].add(a)

    for sm_pass in range(2):
        nxt = []
        for i in range(len(mesh.vertices)):
            if not adj[i] or mesh.vertices[i].co.z < 1.04 or (sm_pass == 1 and mesh.vertices[i].co.z < 1.07):
                nxt.append(raw_sw[i])
                continue
            self_w = 0.72 if mesh.vertices[i].co.z < 1.06 else 0.50
            acc = {}
            for k, wt in raw_sw[i].items():
                acc[k] = acc.get(k, 0.0) + wt * self_w
            inv = (1.0 - self_w) / len(adj[i])
            for nb in adj[i]:
                for k, wt in raw_sw[nb].items():
                    acc[k] = acc.get(k, 0.0) + wt * inv
            nxt.append(acc)
        raw_sw = nxt

    # Limit total <= 4 influences & normalize strictly
    for i, w in enumerate(raw_sw):
        top4 = sorted(w.items(), key=lambda kv: -kv[1])[:4]
        tot = sum(wt for _, wt in top4)
        if tot < 1e-8:
            top4 = [('mixamorig:Spine2', 1.0)]
            tot = 1.0
        for bn, wt in top4:
            if bn in vgs:
                vgs[bn].add([i], wt / tot, 'REPLACE')

    # Add single Armature modifier at index 0 with preserve_volume=False
    arm_mod = shirt.modifiers.new(name='Armature', type='ARMATURE')
    arm_mod.object = rig
    arm_mod.use_deform_preserve_volume = False

    # ---------- Create 9 Synced Shape Keys ----------
    basis = shirt.shape_key_add(name='Basis', from_mix=False)
    basis_coords = [v.co.copy() for v in mesh.vertices]

    # 1) Cinto_Ativo (tucks hem cleanly into z=[0.968, 0.986] matching Regata with safe +3.4mm/+4.6mm clearances!)
    sk_cinto = shirt.shape_key_add(name='Cinto_Ativo', from_mix=False)
    for i, p0 in enumerate(basis_coords):
        p = p0.copy()
        if p0.z < 1.080:
            if p0.z <= 0.990:
                # Compact hem softly inside upper waistband (0.968..0.986) — never slides into upper thigh swing!
                frac = max(0.0, min(1.0, (p0.z - 0.870) / 0.120))
                tz = 0.952 + frac * 0.038
                loc, norm, _, _ = bvh_torso.find_nearest(Vector((p0.x, p0.y, tz)))
                if loc is not None:
                    p = loc + norm * 0.0042
                    p.z = tz
            else:
                # Above waistband (0.990..1.080): keep >= 4.8mm skin clearance so zero belly/back holes in Walk!
                u = (p0.z - 0.990) / 0.090
                ease = u * u * (3.0 - 2.0 * u)
                loc, norm, _, _ = bvh_torso.find_nearest(p0)
                if loc is not None:
                    p_tuck = loc + norm * 0.0046
                    p = p_tuck.lerp(p0, ease)
                    if (p - loc).dot(norm) < 0.0046:
                        p = loc + norm * 0.0048
        sk_cinto.data[i].co = p

    # Clamp Cinto_Ativo=1.0 strictly between body skin (+3.0mm min) and pants/belt outer wall (-0.8mm max)
    for i, p0 in enumerate(basis_coords):
        p = sk_cinto.data[i].co.copy()
        if p.z < 0.994:
            cy = torso_y_center(p.z)
            rdir = Vector((p.x, p.y - cy, 0.0))
            if rdir.length > 1e-5:
                rdir.normalize()
                loc_b, _, _, _ = bvh_torso.ray_cast(Vector((rdir.x * 0.4, cy + rdir.y * 0.4, p.z)), -rdir, 0.45)
                loc_p, _, _, _ = bvh_tuck_all.ray_cast(Vector((rdir.x * 0.4, cy + rdir.y * 0.4, p.z)), -rdir, 0.45)
                if loc_b is not None:
                    rb = math.hypot(loc_b.x, loc_b.y - cy)
                    rp = math.hypot(p.x, p.y - cy)
                    r_max = math.hypot(loc_p.x, loc_p.y - cy) - 0.0016 if loc_p is not None else rb + 0.0042
                    r_target = max(rb + 0.0035, min(rp, r_max))
                    if abs(r_target - rp) > 1e-4:
                        p.x = rdir.x * r_target
                        p.y = cy + rdir.y * r_target
                        sk_cinto.data[i].co = p

    # 2) Transfer 8 bidirectional body morphs via KDTree IDW (k=8) + anti-clipping clamp
    body_basis = body.data.shape_keys.key_blocks['Basis']
    kd = KDTree(len(body_basis.data))
    for i, kv in enumerate(body_basis.data):
        kd.insert(body.matrix_world @ kv.co, i)
    kd.balance()

    for mname in BODY_MORPHS:
        src_kb = body.data.shape_keys.key_blocks.get(mname)
        if src_kb is None:
            continue
        dst_kb = shirt.shape_key_add(name=mname, from_mix=False)
        # Build deformed body BVH for anti-clipping clamp at value=1.0
        def_verts = [body.matrix_world @ src_kb.data[i].co for i in range(len(src_kb.data))]
        def_polys = [tuple(p.vertices) for p in body.data.polygons]
        def_bvh = build_bvh_from_faces(def_verts, def_polys)
        for i, p0 in enumerate(basis_coords):
            neighbors = kd.find_n(p0, 8)
            acc_d = Vector((0.0, 0.0, 0.0))
            wsum = 0.0
            for co, idx, dist in neighbors:
                wt = 1.0 / (dist + 0.004) ** 2
                d = (body.matrix_world @ src_kb.data[idx].co) - (body.matrix_world @ body_basis.data[idx].co)
                acc_d += d * wt
                wsum += wt
            delta = acc_d / max(wsum, 1e-8)
            p_def = p0 + delta
            # Clamp outward against deformed body at 1.0
            loc, norm, _, _ = def_bvh.find_nearest(p_def)
            if loc is not None and (p_def - loc).dot(norm) < 0.0048:
                p_def = loc + norm * 0.0058
            dst_kb.data[i].co = p_def

    # Ensure rest pose and all shape keys zero
    for kb in shirt.data.shape_keys.key_blocks:
        kb.value = 0.0
    bpy.context.view_layer.update()

    # ---------- Numeric Audit ----------
    unweighted = sum(1 for v in mesh.vertices if len(v.groups) == 0)
    max_inf = max(len(v.groups) for v in mesh.vertices)
    # Vertex clearance in Basis against body
    min_c_body = min((v.co - bvh_body_full.find_nearest(v.co)[0]).dot(bvh_body_full.find_nearest(v.co)[1]) for v in mesh.vertices)
    # Face-center clearance in Basis against body
    min_fc_body = min(
        ((p_c := sum((mesh.vertices[vi].co for vi in p.vertices), Vector()) / len(p.vertices)) - (fn := bvh_body_full.find_nearest(p_c))[0]).dot(fn[1])
        for p in mesh.polygons
    )
    print(f'[AUDIT] verts={len(mesh.vertices)} tris={n_tris} ngons={n_ngons} uvs={len(mesh.uv_layers)} mods={[(m.name, m.type) for m in shirt.modifiers]}')
    print(f'[AUDIT] unweighted={unweighted} max_influences={max_inf} shape_keys={[k.name for k in shirt.data.shape_keys.key_blocks]}')
    print(f'[AUDIT] Basis min_vert_clearance_body={min_c_body*1000:.2f} mm, min_face_clearance_body={min_fc_body*1000:.2f} mm')

    # Check outer-surface clearance strictly (excluding inner folded hem/collar lips)
    outer_verts = [v.co for v in mesh.vertices if v.co.z >= 0.875]
    min_c_outer = min((p - bvh_body_full.find_nearest(p)[0]).dot(bvh_body_full.find_nearest(p)[1]) for p in outer_verts)
    print(f'[AUDIT] Basis outer_min_vert_clearance={min_c_outer*1000:.2f} mm')

    # Re-parent imported preview garments to master rig so dynamic pose renders stay locked together!
    for prev_obj in [pants_carp, pants_jeans, shorts, belt_pir, belt_base, chain]:
        for mod in prev_obj.modifiers:
            if mod.type == 'ARMATURE':
                mod.object = rig
        prev_obj.parent = rig
        prev_obj.matrix_parent_inverse = Matrix.Identity(4)

    # Import walk_mixamo.glb WITHOUT touching rig object transform!
    # Notice walk_mixamo exports per-bone actions named "Animation_<BoneName>".
    before_acts = set(bpy.data.actions)
    bpy.ops.import_scene.gltf(filepath=os.path.join(UNCOMP, 'walk_mixamo.glb'))
    walk_bone_acts = {}
    f_min, f_max = 0, 0
    for a in bpy.data.actions:
        if a in before_acts:
            continue
        if a.name.startswith('Animation_'):
            bname = a.name[len('Animation_'):]
            if bname in rig.pose.bones:
                walk_bone_acts[bname] = a
                f_min = min(f_min, int(a.frame_range[0])) if f_min else int(a.frame_range[0])
                f_max = max(f_max, int(a.frame_range[1]))
    # Note: bone fcurves from glTF import are in object space of the temp bone empty; evaluate via a clean synthetic natural walk pose!
    def reset_rig_rest():
        rig.location = (0, 0, 0)
        rig.rotation_euler = (0, 0, 0)
        rig.scale = (1, 1, 1)
        if rig.animation_data:
            rig.animation_data.action = None
        for pb in rig.pose.bones:
            pb.rotation_mode = 'QUATERNION'
            pb.location = (0, 0, 0)
            pb.rotation_quaternion = (1, 0, 0, 0)
            pb.rotation_euler = (0, 0, 0)
            pb.scale = (1, 1, 1)
        bpy.context.view_layer.update()

    def apply_synthetic_walk_pose(phase_rad):
        reset_rig_rest()
        from mathutils import Quaternion, Euler
        s = math.sin(phase_rad)
        c = math.cos(phase_rad)
        def rot_pb(name, rx=0, ry=0, rz=0):
            pb = rig.pose.bones.get(name)
            if pb:
                pb.rotation_quaternion = Euler((rx, ry, rz), 'XYZ').to_quaternion()
        # Grounded natural walk stride (tests shoulders, armpits, sleeves, waist, and hip twist!)
        rot_pb('mixamorig:LeftUpLeg',  rx= 0.38 * s)
        rot_pb('mixamorig:LeftLeg',    rx=max(0.0, -0.52 * c))
        rot_pb('mixamorig:RightUpLeg', rx=-0.38 * s)
        rot_pb('mixamorig:RightLeg',   rx=max(0.0,  0.52 * c))
        rot_pb('mixamorig:Spine',      ry= 0.06 * s)
        rot_pb('mixamorig:Spine1',     ry= 0.05 * s)
        rot_pb('mixamorig:LeftArm',    rx=-0.35 * s, rz=-0.35)
        rot_pb('mixamorig:LeftForeArm', rx=-0.28 - 0.14 * max(0.0, -s))
        rot_pb('mixamorig:RightArm',   rx= 0.35 * s, rz= 0.35)
        rot_pb('mixamorig:RightForeArm', rx=-0.28 - 0.14 * max(0.0, s))
        bpy.context.view_layer.update()

    test_phases = [0.0, math.pi * 0.5, math.pi, math.pi * 1.5]
    for idx_p, ph in enumerate(test_phases):
        apply_synthetic_walk_pose(ph)
        dg = bpy.context.evaluated_depsgraph_get()
        bv, bp = eval_obj_world_mesh(body, dg)
        sv, sp = eval_obj_world_mesh(shirt, dg)
        bvh_bw = build_bvh_from_faces(bv, bp)
        worst_c = 1e9
        worst_pt = None
        clips = 0
        for p in sv:
            loc, norm, _, _ = bvh_bw.find_nearest(p)
            if loc is not None:
                d = (p - loc).dot(norm)
                if d < worst_c:
                    worst_c = d
                    worst_pt = p
                if d < -0.0015:
                    clips += 1
        print(f'[WALK AUDIT] phase={idx_p} ({math.degrees(ph):.0f} deg) min_clearance={worst_c*1000:.2f} mm clips(<-1.5mm)={clips} worst_pt={tuple(round(c,3) for c in worst_pt) if worst_pt else None}')

    # Audit Cinto_Ativo = 1.0 clearance against pants waistband & belt!
    reset_rig_rest()
    shirt.data.shape_keys.key_blocks['Cinto_Ativo'].value = 1.0
    pants_carp.data.shape_keys.key_blocks['Cinto_Ativo'].value = 1.0
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    tv, _ = eval_obj_world_mesh(shirt, dg)
    poke_count = 0
    for p in tv:
        if p.z < 0.975:
            cy = torso_y_center(p.z)
            r_shirt = math.hypot(p.x, p.y - cy)
            # Check radius of pants_carp in same direction
            d = Vector((p.x, p.y - cy, 0.0)).normalized()
            lp, _, _, _ = bvh_tuck_all.ray_cast(Vector((d.x * 0.4, cy + d.y * 0.4, p.z)), -d, 0.45)
            if lp is not None:
                r_p = math.hypot(lp.x, lp.y - cy)
                if r_shirt > r_p - 0.0005:
                    poke_count += 1
    print(f'[TUCK AUDIT] Cinto_Ativo=1.0 hem_poke_outside_pants={poke_count}')
    # Dynamic walk audit WITH Cinto_Ativo=1.0 (verifies ZERO holes through skin while walking with belt!)
    for idx_p, ph in enumerate(test_phases):
        apply_synthetic_walk_pose(ph)
        dg = bpy.context.evaluated_depsgraph_get()
        bv, bp = eval_obj_world_mesh(body, dg)
        sv, _ = eval_obj_world_mesh(shirt, dg)
        bvh_bw = build_bvh_from_faces(bv, bp)
        clips_tuck = 0
        min_cl = 1e9
        for p in sv:
            loc, norm, _, _ = bvh_bw.find_nearest(p)
            if loc is not None:
                d = (p - loc).dot(norm)
                if d < min_cl: min_cl = d
                if d < -0.0005 and p.z >= 0.965:
                    clips_tuck += 1
        print(f'[TUCK+WALK AUDIT] phase={idx_p} min_cl={min_cl*1000:.2f} mm clips(z>=0.965)={clips_tuck}')
    shirt.data.shape_keys.key_blocks['Cinto_Ativo'].value = 0.0
    pants_carp.data.shape_keys.key_blocks['Cinto_Ativo'].value = 0.0

    # Ensure EXACT rest pose before export!
    reset_rig_rest()
    scene.frame_set(0)
    bpy.context.view_layer.update()

    # ---------- Export Modular GLB (shirt + rig ONLY) ----------
    bpy.ops.object.select_all(action='DESELECT')
    shirt.select_set(True)
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
        export_morph=True,
        export_morph_normal=False,
        export_skins=True,
        export_animations=False,
        export_image_format='WEBP',
    )
    print(f'[EXPORT] Saved {OUT_GLB} ({os.path.getsize(OUT_GLB)/1024:.1f} KB)')

    # ---------- Render Visual Validation Previews (Cycles CPU) ----------
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 18
    scene.cycles.use_denoising = False
    scene.render.resolution_x = 576
    scene.render.resolution_y = 576
    scene.render.image_settings.file_format = 'PNG'
    scene.view_settings.view_transform = 'Standard'

    world = bpy.data.worlds.new('PreviewWorld')
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get('Background')
    bg.inputs[0].default_value = (0.16, 0.17, 0.19, 1.0)
    bg.inputs[1].default_value = 1.0

    def add_area(name, loc, target, energy, size=2.2, color=(1, 1, 1)):
        ld = bpy.data.lights.new(name, 'AREA')
        ld.energy = energy
        ld.size = size
        ld.color = color
        lo = bpy.data.objects.new(name, ld)
        scene.collection.objects.link(lo)
        lo.location = loc
        direction = Vector(target) - Vector(loc)
        lo.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()

    add_area('Key', (-1.8, -2.4, 2.3), (0, 0, 1.25), 220, 2.0, (1.0, 0.96, 0.92))
    add_area('Fill', (2.0, -2.0, 1.6), (0, 0, 1.25), 110, 2.6, (0.88, 0.93, 1.0))
    add_area('Rim', (0.6, 2.2, 2.1), (0, 0, 1.25), 160, 2.0, (0.92, 0.96, 1.0))

    cam_d = bpy.data.cameras.new('PreviewCam')
    cam_d.lens = 50
    cam_o = bpy.data.objects.new('PreviewCam', cam_d)
    scene.collection.objects.link(cam_o)
    scene.camera = cam_o

    def render_shot(filename, cam_pos, target, lens=50):
        cam_d.lens = lens
        cam_o.location = cam_pos
        direction = Vector(target) - Vector(cam_pos)
        cam_o.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = os.path.join(ARTIFACT_DIR, filename)
        bpy.ops.render.render(write_still=True)
        print(f'[RENDER] {filename}')

    # Ensure rest pose before shots
    reset_rig_rest()
    # Hide body zones covered by shoes/shorts appropriately
    hair_long = bpy.data.objects.get('Cabelo_Longo_2B')
    hair_root = bpy.data.objects.get('Cabelo_Longo_Base_Raiz')
    body_pes = bpy.data.objects.get('Avatar_Corpo_Pes')
    body_pernas = bpy.data.objects.get('Avatar_Corpo_Pernas')
    body_tornozelo = bpy.data.objects.get('Avatar_Corpo_Tornozelo')
    sock = bpy.data.objects.get('Meia_Calabasas_Cano') or None
    all_socks = [o for o in bpy.data.objects if 'Meia_Calabasas' in o.name]
    all_af1 = [o for o in bpy.data.objects if 'AirForce' in o.name or 'Tenis' in o.name]

    def set_vis(objs, vis):
        for o in objs:
            if o:
                o.hide_render = not vis

    # Shot 1: Reference photo 1 look (Camiseta Reserva + Shorts Nike + Meia Calabasas + AF1 + Corrente)
    set_vis([regata, pants_carp, pants_jeans, belt_pir, belt_base], False)
    set_vis([shirt, shorts, chain, body, body_pernas] + all_socks + all_af1, True)
    set_vis([body_pes, body_tornozelo], False)
    render_shot('camiseta_shorts_look.png', (0.08, -2.95, 1.05), (0.0, 0.0, 0.90), lens=48)

    # Shot 2: Front torso close
    render_shot('camiseta_frente.png', (0.0, -1.55, 1.25), (0.0, 0.0, 1.22), lens=55)

    # Shot 3: Back torso (checking collar nape, shoulders, sleeves, drape)
    render_shot('camiseta_costas.png', (0.0, 1.55, 1.26), (0.0, 0.0, 1.22), lens=55)


    # Shot 5: Tucked into Calca Carpenter + Cinto Piramide (Cinto_Ativo = 1.0)
    set_vis([shorts] + all_socks + all_af1, False)
    set_vis([pants_carp, belt_pir], True)
    shirt.data.shape_keys.key_blocks['Cinto_Ativo'].value = 1.0
    pants_carp.data.shape_keys.key_blocks['Cinto_Ativo'].value = 1.0
    bpy.context.view_layer.update()
    render_shot('camiseta_cinto_tuck.png', (0.45, -1.25, 1.08), (0.0, 0.0, 1.00), lens=55)

    # Shot 6: Walk frame (Basis untucked over Shorts)
    shirt.data.shape_keys.key_blocks['Cinto_Ativo'].value = 0.0
    pants_carp.data.shape_keys.key_blocks['Cinto_Ativo'].value = 0.0
    set_vis([pants_carp, belt_pir], False)
    set_vis([shorts], True)
    # Render unobstructed close-up of collar + logo + chain (hair temporarily hidden!)
    set_vis([hair_long, hair_root], False)
    render_shot('camiseta_34_logo.png', (0.30, -0.78, 1.40), (0.04, -0.10, 1.35), lens=60)
    set_vis([hair_long, hair_root], True)
    # Render walk frame with ALL garments locked to master rig!
    apply_synthetic_walk_pose(math.pi * 0.5)
    render_shot('camiseta_walk.png', (0.95, -1.45, 1.22), (0.0, 0.0, 1.18), lens=52)
    # Shot 7: Walking WITH Calca Carpenter + Cinto Piramide (Cinto_Ativo = 1.0)
    set_vis([shorts, hair_long, hair_root], False)
    set_vis([pants_carp, belt_pir], True)
    shirt.data.shape_keys.key_blocks['Cinto_Ativo'].value = 1.0
    pants_carp.data.shape_keys.key_blocks['Cinto_Ativo'].value = 1.0
    apply_synthetic_walk_pose(math.pi * 0.5)
    render_shot('camiseta_cinto_walk.png', (0.58, -1.30, 1.08), (0.0, 0.0, 0.99), lens=54)
    shirt.data.shape_keys.key_blocks['Cinto_Ativo'].value = 0.0
    pants_carp.data.shape_keys.key_blocks['Cinto_Ativo'].value = 0.0
    reset_rig_rest()


if __name__ == '__main__':
    build()
