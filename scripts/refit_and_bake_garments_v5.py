"""DarkAvatar V5.0 — Garment body-refit + high-res sculpted baked folds (Normal + AO).

Refits all 9 garments affected by the V5.0 upper-back (lats/traps) & glutes upgrade:
  - regata_ribana.glb         (refit + high-res sculpted fold Normal/AO bake)
  - calca_carpenter.glb       (refit + high-res sculpted fold Normal/AO bake)
  - calca_jeans_reta.glb      (refit + high-res sculpted fold Normal/AO bake)
  - camiseta_reserva_chumbo.glb (refit)
  - shorts_nike_preto.glb     (refit)
  - cueca_ch_verde.glb        (refit + downscale 4096x384 waistband -> 1024x128)
  - cueca_base.glb            (refit)
  - cinto_base.glb            (refit)
  - cinto_piramide.glb        (refit)

Run:
  blender -b --python scripts/refit_and_bake_garments_v5.py -- <corpo_v5_glb> <unpacked_dir> <models_dir> <field_dir>
"""
import math
import os
import sys
import numpy as np
from PIL import Image, ImageFilter

import bpy
import bmesh
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
CORPO_GLB = argv[0]
UNPACKED_DIR = argv[1]
MODELS_DIR = argv[2]
FIELD_DIR = argv[3]

sys.path.insert(0, FIELD_DIR)
from body_v5_field import body_v5_delta_blender, _gauss, _smoothstep

TMP_DIR = os.path.join(FIELD_DIR, "tex_garments_tmp")
os.makedirs(TMP_DIR, exist_ok=True)

GARMENTS = [
    {"file": "regata_ribana.glb", "src": "unpacked", "clear": 0.0040, "bake": "tank", "z_min": 0.90, "z_max": 1.54},
    {"file": "camiseta_reserva_chumbo.glb", "src": "models", "clear": 0.0060, "bake": None, "z_min": 0.88, "z_max": 1.54},
    {"file": "calca_carpenter.glb", "src": "unpacked", "clear": 0.0065, "bake": "pants", "z_min": 0.02, "z_max": 1.06},
    {"file": "calca_jeans_reta.glb", "src": "unpacked", "clear": 0.0060, "bake": "pants", "z_min": 0.02, "z_max": 1.06},
    {"file": "shorts_nike_preto.glb", "src": "unpacked", "clear": 0.0060, "bake": None, "z_min": 0.45, "z_max": 1.06},
    {"file": "cueca_ch_verde.glb", "src": "unpacked", "clear": 0.0038, "bake": None, "z_min": 0.72, "z_max": 1.05, "downscale_wide": True},
    {"file": "cueca_base.glb", "src": "unpacked", "clear": 0.0038, "bake": None, "z_min": 0.72, "z_max": 1.05},
    {"file": "cinto_base.glb", "src": "unpacked", "clear": 0.0050, "bake": None, "z_min": 0.90, "z_max": 1.06},
    {"file": "cinto_piramide.glb", "src": "unpacked", "clear": 0.0050, "bake": None, "z_min": 0.90, "z_max": 1.06},
]


def load_body_data(corpo_glb):
    """Extract world-space body mesh verts, polys, and Massa_Muscular_Mais positions."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=corpo_glb)
    parts = []
    for name in ("Avatar_Corpo_Base", "Avatar_Corpo_Pernas"):
        o = bpy.data.objects.get(name)
        if not o:
            continue
        mw = o.matrix_world
        me = o.data
        base_co = [mw @ v.co for v in me.vertices]
        mm_co = None
        if me.shape_keys and "Massa_Muscular_Mais" in me.shape_keys.key_blocks:
            kb = me.shape_keys.key_blocks["Massa_Muscular_Mais"]
            mm_co = [mw @ kb.data[i].co for i in range(len(me.vertices))]
        polys = [tuple(p.vertices) for p in me.polygons]
        parts.append((base_co, mm_co, polys))
    return parts


def make_bvh_from_parts(parts, use_mm=False):
    bm = bmesh.new()
    for base_co, mm_co, polys in parts:
        coords = mm_co if (use_mm and mm_co is not None) else base_co
        vmap = [bm.verts.new(c) for c in coords]
        for poly in polys:
            try:
                bm.faces.new([vmap[i] for i in poly])
            except ValueError:
                pass
    bm.normal_update()
    bvh = BVHTree.FromBMesh(bm)
    return bm, bvh


def signed_dist_to_body(bvh, p):
    loc, nrm, idx, dist = bvh.find_nearest(p)
    if loc is None or nrm is None:
        return 1.0, Vector((0, 0, 1)), p
    diff = p - loc
    s = 1.0 if diff.dot(nrm) >= 0.0 else -1.0
    return s * dist, nrm.normalized(), loc


def apply_delta_array_with_shapekeys(obj, deltas_local):
    me = obj.data
    if me.shape_keys and me.shape_keys.key_blocks:
        basis = me.shape_keys.key_blocks[0]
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


def laplacian_smooth_deltas(me, push_vecs, iters=3):
    """Smooth outward clearance corrections across neighboring vertices so zero spikes appear."""
    adj = [set() for _ in range(len(me.vertices))]
    for e in me.edges:
        a, b = e.vertices
        adj[a].add(b)
        adj[b].add(a)
    cur = [v.copy() for v in push_vecs]
    for _ in range(iters):
        nxt = [None] * len(cur)
        for i, pv in enumerate(cur):
            nbs = adj[i]
            if not nbs:
                nxt[i] = pv
                continue
            avg = Vector((0, 0, 0))
            for j in nbs:
                avg += cur[j]
            avg /= len(nbs)
            # Keep original push as lower bound so clearing vertices never sink back in
            blended = pv * 0.55 + avg * 0.45
            if blended.length < pv.length:
                nxt[i] = pv
            else:
                nxt[i] = blended
        cur = nxt
    return cur


def refit_garment(obj, body_bvh, body_mm_bvh, spec):
    me = obj.data
    mw = obj.matrix_world
    mwi3 = mw.inverted().to_3x3()
    clearance = spec["clear"]
    z0, z1 = spec["z_min"], spec["z_max"]

    # Step 0: Smooth posterior rise on underwear so back waistband sits above gluteal cleft
    if spec.get("file") in ("cueca_ch_verde.glb", "cueca_base.glb"):
        rise_deltas = []
        for v in me.vertices:
            w = mw @ v.co
            if w.y > -0.03 and w.z > 0.84:
                wy = _smoothstep(-0.03, 0.04, w.y)
                wz = _smoothstep(0.84, 0.92, w.z)
                rise_deltas.append(mwi3 @ Vector((0.0, 0.0, 0.018 * wy * wz)))
            else:
                rise_deltas.append(None)
        apply_delta_array_with_shapekeys(obj, rise_deltas)

    # Step A: Exact shared field delta on Basis + all relative Shape Keys
    field_deltas = []
    for v in me.vertices:
        w = mw @ v.co
        dx, dy, dz = body_v5_delta_blender(w.x, w.y, w.z)
        if abs(dx) < 1e-7 and abs(dy) < 1e-7 and abs(dz) < 1e-7:
            field_deltas.append(None)
        else:
            field_deltas.append(mwi3 @ Vector((dx, dy, dz)))
    apply_delta_array_with_shapekeys(obj, field_deltas)

    # Step B: BVHTree anti-clipping clearance pass in upper-back & glute/hip zones (and full torso/legs)
    pushes = [Vector((0, 0, 0)) for _ in range(len(me.vertices))]
    pushed_cnt = 0
    for i, v in enumerate(me.vertices):
        p = mw @ v.co
        if p.z < z0 or p.z > z1:
            continue
        # Only push vertices inside or closer than clearance in affected upper-back / glute zones (or any penetration)
        sd, nrm, loc = signed_dist_to_body(body_bvh, p)
        in_back = (1.12 < p.z < 1.54 and p.y > -0.05)
        in_glute = (0.74 < p.z < 1.05 and p.y > -0.08)
        req = clearance if (in_back or in_glute) else (clearance * 0.55)
        if sd < req and sd > -0.045:
            need = req - sd
            pushes[i] = nrm * need
            pushed_cnt += 1

    if pushed_cnt > 0:
        smooth_pushes = laplacian_smooth_deltas(me, pushes, iters=3)
        clear_deltas = [mwi3 @ pv if pv.length > 1e-6 else None for pv in smooth_pushes]
        apply_delta_array_with_shapekeys(obj, clear_deltas)

    # Step C: Numeric audit at rest (0.0) and Massa_Muscular_Mais = 1.0
    pen_rest = 0
    max_pen_rest = 0.0
    pen_mm = 0
    max_pen_mm = 0.0
    has_mm = me.shape_keys and "Massa_Muscular_Mais" in me.shape_keys.key_blocks
    mm_kb = me.shape_keys.key_blocks["Massa_Muscular_Mais"] if has_mm else None

    for i, v in enumerate(me.vertices):
        p = mw @ v.co
        if p.z < z0 or p.z > z1:
            continue
        sd, _, _ = signed_dist_to_body(body_bvh, p)
        if sd < -0.0015 and sd > -0.04:
            pen_rest += 1
            max_pen_rest = max(max_pen_rest, -sd)
        if has_mm:
            pm = mw @ mm_kb.data[i].co
            sdm, _, _ = signed_dist_to_body(body_mm_bvh, pm)
            if sdm < -0.0015 and sdm > -0.04:
                pen_mm += 1
                max_pen_mm = max(max_pen_mm, -sdm)

    # One extra safety clearance pass if Massa_Muscular_Mais clips noticeably in back/glute
    if pen_mm > 0 and has_mm:
        mm_pushes = [Vector((0, 0, 0)) for _ in range(len(me.vertices))]
        for i in range(len(me.vertices)):
            pm = mw @ mm_kb.data[i].co
            if pm.z < z0 or pm.z > z1:
                continue
            sdm, nrm, _ = signed_dist_to_body(body_mm_bvh, pm)
            if sdm < clearance * 0.7 and sdm > -0.04:
                mm_pushes[i] = nrm * (clearance * 0.7 - sdm)
        sm_mm = laplacian_smooth_deltas(me, mm_pushes, iters=2)
        for i, pv in enumerate(sm_mm):
            if pv.length > 1e-6:
                mm_kb.data[i].co += mwi3 @ pv
        # Re-audit mm
        pen_mm = 0; max_pen_mm = 0.0
        for i in range(len(me.vertices)):
            pm = mw @ mm_kb.data[i].co
            if pm.z < z0 or pm.z > z1:
                continue
            sdm, _, _ = signed_dist_to_body(body_mm_bvh, pm)
            if sdm < -0.0015 and sdm > -0.04:
                pen_mm += 1
                max_pen_mm = max(max_pen_mm, -sdm)

    print(f"  audit {spec['file']:28s} pushed={pushed_cnt:4d} rest_pen={pen_rest} ({max_pen_rest*1000:.1f}mm) mm_pen={pen_mm} ({max_pen_mm*1000:.1f}mm)")


# ------------------------------------------------------------------
# HIGH-RES SCULPTED FOLDS -> NORMAL + AO BAKER (pants & regata)
# ------------------------------------------------------------------
def fold_displacement(p, kind):
    """Subtle asymmetric organic garment fold height (meters) — zero zebra rings."""
    x, y, z = p.x, p.y, p.z
    ax = abs(x)
    sx = 1.0 if x >= 0 else -1.0

    if kind == "pants":
        h = 0.0
        leg_ang = math.atan2(y, ax - 0.105)
        asym = 0.45 + 0.55 * math.sin(leg_ang * 2.0 + sx * 1.15)
        # Subtle waistband pocket/belt-loop diagonal tuck
        wb = _gauss(z, 0.965, 0.032)
        h += wb * 0.0007 * math.sin(math.atan2(y, x) * 11.0 + z * 18.0)
        # Organic asymmetric diagonal hip/thigh tension whiskers
        front = _smoothstep(0.05, -0.09, y)
        w_zone = _gauss(z, 0.835, 0.068) * (1.0 - _smoothstep(0.11, 0.21, ax))
        h += w_zone * (0.35 + 0.65 * front) * asym * 0.0012 * math.sin((z - 0.84) * 58.0 + ax * 68.0 * sx)
        # Soft back-of-knee diagonal crease
        back = _smoothstep(-0.02, 0.10, y)
        h += _gauss(z, 0.505, 0.058) * (0.3 + 0.7 * back) * asym * 0.0012 * math.sin((z - 0.50) * 52.0 + ax * 42.0 * sx + leg_ang * 1.5)
        # Heavy vertical gravity drape pleats along thigh & calf
        drape_env = _smoothstep(0.08, 0.22, z) * (1.0 - _smoothstep(0.70, 0.88, z))
        h += drape_env * 0.0011 * (math.sin(leg_ang * 4.0 + z * 5.2 * sx) * 0.65 + math.sin(leg_ang * 7.0 - z * 6.5) * 0.35)
        # Gentle asymmetric hem stack
        stack = _gauss(z, 0.125, 0.060) * _smoothstep(0.025, 0.07, z)
        h += stack * asym * 0.0014 * math.sin((z - 0.11) * 62.0 + leg_ang * 2.2)
        return h

    h = 0.0
    t_ang = math.atan2(y, x)
    asym_t = 0.45 + 0.55 * math.sin(t_ang * 2.0 + 0.8)
    pec = _gauss(z, 1.315, 0.065) * _smoothstep(0.05, -0.10, y)
    h += pec * asym_t * 0.0007 * math.sin((z - 1.31) * 52.0 - ax * 48.0)
    waist = _gauss(z, 1.07, 0.095)
    h += waist * asym_t * 0.0010 * math.sin((z - 1.06) * 48.0 + t_ang * 2.8)
    h += waist * 0.0008 * math.sin(t_ang * 6.0 + z * 9.0)
    arm_t = _gauss(z, 1.42, 0.055) * _smoothstep(0.07, 0.145, ax)
    h += arm_t * 0.0007 * math.sin((z - 1.42) * 60.0 + y * 44.0)
    return h


def dilate_arr(arr, mask, iters=8):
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


def ensure_gltf_output_node(mat):
    """Create or fetch Blender 4.0 glTF Material Output node group for AO occlusionTexture export."""
    ng = bpy.data.node_groups.get("glTF Material Output")
    if not ng:
        ng = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
        if hasattr(ng, "interface"):
            ng.interface.new_socket(name="Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
        else:
            ng.inputs.new("NodeSocketFloat", "Occlusion")
    nt = mat.node_tree
    for node in nt.nodes:
        if node.type == "GROUP" and node.node_tree == ng:
            return node
    gnode = nt.nodes.new("ShaderNodeGroup")
    gnode.node_tree = ng
    gnode.location = (400, -250)
    return gnode


def blender_img_to_pil(bl_img):
    w, h = bl_img.size[0], bl_img.size[1]
    arr = np.array(bl_img.pixels[:], dtype=np.float32).reshape(h, w, 4)
    arr = np.flipud(np.clip(arr, 0.0, 1.0))
    return Image.fromarray((arr * 255.0 + 0.5).astype(np.uint8), mode="RGBA")


def blend_reoriented_normals(base_rgb, detail_rgb, strength=1.0):
    """UDN/RNM blend of existing garment weave normal map + high-res baked fold normal map."""
    b = base_rgb * 2.0 - 1.0
    d = detail_rgb * 2.0 - 1.0
    d[..., :2] *= strength
    n = np.stack([b[..., 0] + d[..., 0], b[..., 1] + d[..., 1], b[..., 2] * np.maximum(0.25, d[..., 2])], axis=-1)
    ln = np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-6)
    return np.clip((n / ln) * 0.5 + 0.5, 0.0, 1.0)


def _gauss_np(x, mu, sigma):
    d = (x - mu) / sigma
    return np.exp(-0.5 * d * d)


def _smoothstep_np(e0, e1, x):
    if e1 == e0:
        return np.zeros_like(x)
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def fold_displacement_np(x, y, z, kind):
    """Vectorized organic asymmetric garment fold height field — zero zebra stripes."""
    ax = np.abs(x)
    sx = np.where(x >= 0.0, 1.0, -1.0)

    if kind == "pants":
        h = np.zeros_like(x, dtype=np.float32)
        leg_ang = np.arctan2(y, ax - 0.105)
        asym = 0.45 + 0.55 * np.sin(leg_ang * 2.0 + sx * 1.15)
        wb = _gauss_np(z, 0.965, 0.032)
        h += wb * 0.0007 * np.sin(np.arctan2(y, x) * 11.0 + z * 18.0)

        front = _smoothstep_np(0.05, -0.09, y)
        w_zone = _gauss_np(z, 0.835, 0.068) * (1.0 - _smoothstep_np(0.11, 0.21, ax))
        h += w_zone * (0.35 + 0.65 * front) * asym * 0.0012 * np.sin((z - 0.84) * 58.0 + ax * 68.0 * sx)

        back = _smoothstep_np(-0.02, 0.10, y)
        h += _gauss_np(z, 0.505, 0.058) * (0.3 + 0.7 * back) * asym * 0.0012 * np.sin((z - 0.50) * 52.0 + ax * 42.0 * sx + leg_ang * 1.5)

        drape_env = _smoothstep_np(0.08, 0.22, z) * (1.0 - _smoothstep_np(0.70, 0.88, z))
        h += drape_env * 0.0011 * (np.sin(leg_ang * 4.0 + z * 5.2 * sx) * 0.65 + np.sin(leg_ang * 7.0 - z * 6.5) * 0.35)

        stack = _gauss_np(z, 0.125, 0.060) * _smoothstep_np(0.025, 0.07, z)
        h += stack * asym * 0.0014 * np.sin((z - 0.11) * 62.0 + leg_ang * 2.2)
        return h

    h = np.zeros_like(x, dtype=np.float32)
    t_ang = np.arctan2(y, x)
    asym_t = 0.45 + 0.55 * np.sin(t_ang * 2.0 + 0.8)
    pec = _gauss_np(z, 1.315, 0.065) * _smoothstep_np(0.05, -0.10, y)
    h += pec * asym_t * 0.0007 * np.sin((z - 1.31) * 52.0 - ax * 48.0)

    waist = _gauss_np(z, 1.07, 0.095)
    h += waist * asym_t * 0.0010 * np.sin((z - 1.06) * 48.0 + t_ang * 2.8)
    h += waist * 0.0008 * np.sin(t_ang * 6.0 + z * 9.0)

    arm_t = _gauss_np(z, 1.42, 0.055) * _smoothstep_np(0.07, 0.145, ax)
    h += arm_t * 0.0007 * np.sin((z - 1.42) * 60.0 + y * 44.0)
    return h


def bake_folds_for_garment(obj, kind, base_name):
    """Fast vectorized sculpted-fold bake -> Normal (1024) + real BVHTree AO (512) wired into glTF."""
    me = obj.data
    if not me.uv_layers:
        return
    fab_mat = None
    fab_mat_idx = 0
    for idx, m in enumerate(me.materials):
        if m and "prata" not in m.name.lower() and "silver" not in m.name.lower():
            fab_mat = m
            fab_mat_idx = idx
            break
    if not fab_mat or not fab_mat.use_nodes:
        return

    print(f"  baking sculpted folds ({kind}) for {base_name} mat={fab_mat.name} ...", flush=True)
    # 1) Create sculpted high-res temp copy (Subsurf level 1) for real BVHTree hemispherical AO
    hi = obj.copy()
    hi.data = me.copy()
    bpy.context.scene.collection.objects.link(hi)
    if hi.data.shape_keys:
        hi.shape_key_clear()
    for m in list(hi.modifiers):
        hi.modifiers.remove(m)
    sub = hi.modifiers.new("Subsurf", "SUBSURF")
    sub.levels = 1
    sub.render_levels = 1
    bpy.ops.object.select_all(action="DESELECT")
    hi.select_set(True)
    bpy.context.view_layer.objects.active = hi
    bpy.ops.object.modifier_apply(modifier=sub.name)

    hi_mw = hi.matrix_world
    hi_mwi3 = hi_mw.inverted().to_3x3()
    for v in hi.data.vertices:
        p = hi_mw @ v.co
        d = fold_displacement(p, kind)
        nrm = (hi_mw.to_3x3() @ v.normal).normalized()
        v.co += hi_mwi3 @ (nrm * d)
    hi.data.update()

    hi_bm = bmesh.new()
    hi_bm.from_mesh(hi.data)
    hi_bm.transform(hi_mw)
    hi_bm.normal_update()
    hi_bvh = BVHTree.FromBMesh(hi_bm)

    # Fast vertex-level hemispherical AO on low-poly vertices (6 rays against sculpted Subsurf hi_bvh)
    mw = obj.matrix_world
    rot3 = mw.to_3x3()
    vert_ao = np.ones(len(me.vertices), dtype=np.float32)
    for vi, v in enumerate(me.vertices):
        p = mw @ v.co
        n0 = (rot3 @ v.normal).normalized()
        if n0.length_squared < 1e-6:
            continue
        ref = Vector((0, 0, 1)) if abs(n0.z) < 0.85 else Vector((1, 0, 0))
        t0 = n0.cross(ref).normalized()
        b0 = n0.cross(t0).normalized()
        orig = p + n0 * 0.004
        occ = 0.0
        n_rays = 6
        for ri in range(n_rays):
            phi = ri * 2.3999632
            elev = 0.28 + 0.62 * ((ri + 0.5) / n_rays)
            se = math.sqrt(max(0.0, 1.0 - elev * elev))
            rdir = (t0 * (math.cos(phi) * se) + b0 * (math.sin(phi) * se) + n0 * elev).normalized()
            hit_l, _, _, hd = hi_bvh.ray_cast(orig, rdir, 0.16)
            if hit_l is not None and hd > 0.003:
                occ += (1.0 - hd / 0.16)
        vert_ao[vi] = max(0.55, min(1.0, 1.0 - (occ / n_rays) * 0.52))

    hi_bm.free()
    bpy.data.objects.remove(hi, do_unlink=True)

    # 2) Rasterize low-poly UV -> world pos, T, B, N, vertex AO at 512x512
    me_t = me.copy()
    me_t.calc_tangents(uvmap=me_t.uv_layers.active.name)
    nrm_sz = 1024
    ao_sz = 512
    bake_sz = 512
    pos_buf = np.zeros((bake_sz, bake_sz, 3), dtype=np.float32)
    t_buf = np.zeros((bake_sz, bake_sz, 3), dtype=np.float32)
    b_buf = np.zeros((bake_sz, bake_sz, 3), dtype=np.float32)
    n_buf = np.zeros((bake_sz, bake_sz, 3), dtype=np.float32)
    ao_buf = np.ones((bake_sz, bake_sz), dtype=np.float32)
    valid = np.zeros((bake_sz, bake_sz), dtype=bool)
    uv_data = me_t.uv_layers.active.data

    for poly in me_t.polygons:
        if poly.material_index != fab_mat_idx:
            continue
        lis = poly.loop_indices
        for k in range(1, len(lis) - 1):
            i0, i1, i2 = lis[0], lis[k], lis[k + 1]
            v0, v1, v2 = me_t.loops[i0].vertex_index, me_t.loops[i1].vertex_index, me_t.loops[i2].vertex_index
            p0, p1, p2 = mw @ me_t.vertices[v0].co, mw @ me_t.vertices[v1].co, mw @ me_t.vertices[v2].co
            n0 = (rot3 @ me_t.loops[i0].normal).normalized()
            n1 = (rot3 @ me_t.loops[i1].normal).normalized()
            n2 = (rot3 @ me_t.loops[i2].normal).normalized()
            tg0 = (rot3 @ me_t.loops[i0].tangent).normalized()
            tg1 = (rot3 @ me_t.loops[i1].tangent).normalized()
            tg2 = (rot3 @ me_t.loops[i2].tangent).normalized()
            bt0 = (n0.cross(tg0) * me_t.loops[i0].bitangent_sign).normalized()
            bt1 = (n1.cross(tg1) * me_t.loops[i1].bitangent_sign).normalized()
            bt2 = (n2.cross(tg2) * me_t.loops[i2].bitangent_sign).normalized()

            u0, u1, u2 = uv_data[i0].uv, uv_data[i1].uv, uv_data[i2].uv
            x0, y0 = (u0.x % 1.0) * (bake_sz - 1), (1.0 - (u0.y % 1.0)) * (bake_sz - 1)
            x1, y1 = (u1.x % 1.0) * (bake_sz - 1), (1.0 - (u1.y % 1.0)) * (bake_sz - 1)
            x2, y2 = (u2.x % 1.0) * (bake_sz - 1), (1.0 - (u2.y % 1.0)) * (bake_sz - 1)
            if max(abs(x0 - x1), abs(x1 - x2), abs(x0 - x2)) > bake_sz * 0.45:
                continue
            if max(abs(y0 - y1), abs(y1 - y2), abs(y0 - y2)) > bake_sz * 0.45:
                continue
            minx = max(0, int(math.floor(min(x0, x1, x2))))
            maxx = min(bake_sz - 1, int(math.ceil(max(x0, x1, x2))))
            miny = max(0, int(math.floor(min(y0, y1, y2))))
            maxy = min(bake_sz - 1, int(math.ceil(max(y0, y1, y2))))
            denom = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
            if abs(denom) < 1e-8 or minx > maxx or miny > maxy:
                continue
            xs = np.arange(minx, maxx + 1, dtype=np.float32)[None, :]
            ys = np.arange(miny, maxy + 1, dtype=np.float32)[:, None]
            w0 = ((y1 - y2) * (xs - x2) + (x2 - x1) * (ys - y2)) / denom
            w1 = ((y2 - y0) * (xs - x2) + (x0 - x2) * (ys - y2)) / denom
            w2 = 1.0 - w0 - w1
            ins = (w0 >= -0.02) & (w1 >= -0.02) & (w2 >= -0.02)
            if not ins.any():
                continue
            sl = (slice(miny, maxy + 1), slice(minx, maxx + 1))
            for arr, a0, a1, a2 in [
                (pos_buf, p0, p1, p2),
                (t_buf, tg0, tg1, tg2),
                (b_buf, bt0, bt1, bt2),
                (n_buf, n0, n1, n2),
            ]:
                for c in range(3):
                    vals = w0 * a0[c] + w1 * a1[c] + w2 * a2[c]
                    sub_a = arr[sl][..., c]
                    sub_a[ins] = vals[ins]
            ao_vals = w0 * vert_ao[v0] + w1 * vert_ao[v1] + w2 * vert_ao[v2]
            ao_buf[sl][ins] = ao_vals[ins]
            valid[sl][ins] = True

    bpy.data.meshes.remove(me_t)
    print(f"    rasterized {int(valid.sum())} valid texels ({bake_sz}x{bake_sz})", flush=True)

    # 3) Vectorized analytical high-res fold normal + cavity AO (instant < 0.2s!)
    px = pos_buf[..., 0]
    py = pos_buf[..., 1]
    pz = pos_buf[..., 2]
    tx, ty, tz = t_buf[..., 0], t_buf[..., 1], t_buf[..., 2]
    bx_, by_, bz_ = b_buf[..., 0], b_buf[..., 1], b_buf[..., 2]
    tlen = np.maximum(np.sqrt(tx * tx + ty * ty + tz * tz), 1e-6)
    blen = np.maximum(np.sqrt(bx_ * bx_ + by_ * by_ + bz_ * bz_), 1e-6)
    tx, ty, tz = tx / tlen, ty / tlen, tz / tlen
    bx_, by_, bz_ = bx_ / blen, by_ / blen, bz_ / blen

    eps = 0.0025
    h_c = fold_displacement_np(px, py, pz, kind)
    dh_dt = (fold_displacement_np(px + eps * tx, py + eps * ty, pz + eps * tz, kind) -
             fold_displacement_np(px - eps * tx, py - eps * ty, pz - eps * tz, kind)) / (2.0 * eps)
    dh_db = (fold_displacement_np(px + eps * bx_, py + eps * by_, pz + eps * bz_, kind) -
             fold_displacement_np(px - eps * bx_, py - eps * by_, pz - eps * bz_, kind)) / (2.0 * eps)

    # Tangent-space fold normal (OpenGL +Y matches glTF)
    fnx = -dh_dt * 0.45
    fny = dh_db * 0.45
    fnz = np.ones_like(fnx)
    fnl = np.maximum(np.sqrt(fnx * fnx + fny * fny + fnz * fnz), 1e-6)
    nrm_fold = np.full((bake_sz, bake_sz, 3), [0.5, 0.5, 1.0], dtype=np.float32)
    nrm_fold[valid, 0] = (fnx[valid] / fnl[valid]) * 0.5 + 0.5
    nrm_fold[valid, 1] = (fny[valid] / fnl[valid]) * 0.5 + 0.5
    nrm_fold[valid, 2] = (fnz[valid] / fnl[valid]) * 0.5 + 0.5

    # Combine real BVHTree vertex AO with subtle fold-trough cavity darkening
    cavity = np.clip(-h_c * 24.0, 0.0, 0.08)
    ao_combined = np.clip(ao_buf * (1.0 - cavity), 0.80, 1.0)
    ao_final = np.ones((bake_sz, bake_sz), dtype=np.float32)
    ao_final[valid] = ao_combined[valid]

    nrm_dil = dilate_arr(nrm_fold, valid, iters=8)
    fold_nrm_pil = Image.fromarray((np.clip(nrm_dil, 0, 1) * 255.0 + 0.5).astype(np.uint8), mode="RGB")
    fold_nrm_pil = fold_nrm_pil.filter(ImageFilter.GaussianBlur(radius=0.7)).resize((nrm_sz, nrm_sz), Image.Resampling.BILINEAR)
    fold_nrm_arr = np.array(fold_nrm_pil, dtype=np.float32) / 255.0

    ao_dil = dilate_arr(ao_final[..., None], valid, iters=8)[..., 0]
    ao_pil = Image.fromarray((np.clip(ao_dil, 0, 1) * 255.0 + 0.5).astype(np.uint8), mode="L")
    ao_pil = ao_pil.filter(ImageFilter.GaussianBlur(radius=1.0)).resize((ao_sz, ao_sz), Image.Resampling.BILINEAR)
    ao_path = os.path.join(TMP_DIR, f"{base_name}_baked_ao.png")
    ao_pil.save(ao_path, format="PNG")

    nt = fab_mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if not bsdf:
        for n in nt.nodes:
            if n.type == "BSDF_PRINCIPLED":
                bsdf = n
                break
    existing_nrm_img = None
    existing_nrm_node = None
    if bsdf and bsdf.inputs["Normal"].is_linked:
        src_node = bsdf.inputs["Normal"].links[0].from_node
        if src_node.type == "NORMAL_MAP" and src_node.inputs["Color"].is_linked:
            tex_node = src_node.inputs["Color"].links[0].from_node
            if tex_node.type == "TEX_IMAGE" and tex_node.image:
                existing_nrm_img = tex_node.image
                existing_nrm_node = tex_node

    if existing_nrm_img:
        base_np = np.array(blender_img_to_pil(existing_nrm_img).convert("RGB").resize((nrm_sz, nrm_sz), Image.Resampling.LANCZOS), dtype=np.float32) / 255.0
        blended = blend_reoriented_normals(base_np, fold_nrm_arr, strength=0.62)
    else:
        blended = fold_nrm_arr

    nrm_path = os.path.join(TMP_DIR, f"{base_name}_baked_normal.png")
    Image.fromarray((np.clip(blended, 0, 1) * 255.0 + 0.5).astype(np.uint8), mode="RGB").save(nrm_path, format="PNG")

    if existing_nrm_img and existing_nrm_node:
        existing_nrm_img.filepath = nrm_path
        existing_nrm_img.filepath_raw = nrm_path
        existing_nrm_img.reload()
        existing_nrm_img.pack()
        existing_nrm_img.colorspace_settings.name = "Non-Color"
    elif bsdf:
        n_img = bpy.data.images.load(nrm_path)
        n_img.colorspace_settings.name = "Non-Color"
        n_img.pack()
        t_node = nt.nodes.new("ShaderNodeTexImage")
        t_node.image = n_img
        nm_node = nt.nodes.new("ShaderNodeNormalMap")
        nm_node.inputs["Strength"].default_value = 0.85
        nt.links.new(t_node.outputs["Color"], nm_node.inputs["Color"])
        nt.links.new(nm_node.outputs["Normal"], bsdf.inputs["Normal"])

    ao_img = bpy.data.images.load(ao_path)
    ao_img.colorspace_settings.name = "Non-Color"
    ao_img.pack()
    ao_tex_node = nt.nodes.new("ShaderNodeTexImage")
    ao_tex_node.image = ao_img
    ao_tex_node.location = (120, -250)
    gnode = ensure_gltf_output_node(fab_mat)
    nt.links.new(ao_tex_node.outputs["Color"], gnode.inputs["Occlusion"])

    print(f"    baked {base_name}: normal={nrm_sz}px + AO={ao_sz}px wired!", flush=True)


def downscale_wide_images():
    for im in bpy.data.images:
        w, h = im.size[0], im.size[1]
        if w > 1024 and h > 0:
            nw = 1024
            nh = max(64, int(round(h * (1024.0 / w))))
            pil = blender_img_to_pil(im).resize((nw, nh), Image.Resampling.LANCZOS)
            p = os.path.join(TMP_DIR, f"ds_{im.name}.png")
            pil.save(p, format="PNG")
            im.filepath = p
            im.filepath_raw = p
            im.reload()
            im.pack()
            print(f"    downscaled {im.name}: {w}x{h} -> {nw}x{nh}", flush=True)


def main():
    print("[V5] Loading updated corpo.glb collision meshes ...", flush=True)
    parts = load_body_data(CORPO_GLB)
    body_bm, body_bvh = make_bvh_from_parts(parts, use_mm=False)
    body_mm_bm, body_mm_bvh = make_bvh_from_parts(parts, use_mm=True)

    for spec in GARMENTS:
        fn = spec["file"]
        src_dir = UNPACKED_DIR if spec["src"] == "unpacked" else MODELS_DIR
        src_path = os.path.join(src_dir, fn)
        dst_path = os.path.join(MODELS_DIR, fn)
        base_name = os.path.splitext(fn)[0]
        print(f"\n[V5] Processing {fn} ...", flush=True)

        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=src_path)
        ico = bpy.data.objects.get("Icosphere")
        if ico and ico.type == "MESH" and len(ico.data.vertices) == 42:
            bpy.data.objects.remove(ico, do_unlink=True)

        meshes = [o for o in bpy.data.objects if o.type == "MESH"]
        for obj in meshes:
            refit_garment(obj, body_bvh, body_mm_bvh, spec)
            if spec["bake"]:
                bake_folds_for_garment(obj, spec["bake"], base_name)

        if spec.get("downscale_wide"):
            downscale_wide_images()

        bpy.ops.export_scene.gltf(
            filepath=dst_path,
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
        print(f"  exported {fn}: {os.path.getsize(dst_path) // 1024}KB", flush=True)

    body_bm.free()
    body_mm_bm.free()
    print("\n[V5] All 9 garments refitted & exported!", flush=True)


if __name__ == "__main__":
    main()
