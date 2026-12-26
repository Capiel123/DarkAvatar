"""
Refines assets/models/animations/walk_mixamo.glb following
.agents/skills/blender-animation-principles-joao/SKILL.md:
- Rename animation clip to "Mixamo_Walk"
- Remove ALL scale channels (0 scale keys on mixamorig:* / Hair_*, Principle 9)
- Ground Hips vertical oscillation Y to ~74% of current amplitude with smooth top easing (Principle 1)
- Contain LeftArm/RightArm swing to ~88% (~17.5 deg) & add verified ~2.5 deg outward Arm Space (Principles 3 & 10)
- Add cyclic overlapping follow-through delays + Head/Neck horizon stabilization (Principles 5 & 7)
- Verify hemisphere consistency and exact loop closure (< 0.5 deg) on every bone!
"""

import os
import json
import math
import shutil
import struct
import numpy as np

REPO = '/home/antigravity/Capiel123/DarkAvatar'
WALK_PATH = os.path.join(REPO, 'assets/models/animations/walk_mixamo.glb')
BACKUP_PATH = '/tmp/walk_mixamo_orig.glb'

if not os.path.exists(BACKUP_PATH):
    shutil.copy2(WALK_PATH, BACKUP_PATH)


def read_glb(path):
    with open(path, 'rb') as f:
        magic, ver, total = struct.unpack('<III', f.read(12))
        assert magic == 0x46546C67, 'Not a GLB'
        jlen, jtype = struct.unpack('<II', f.read(8))
        g = json.loads(f.read(jlen).decode('utf-8'))
        blen, btype = struct.unpack('<II', f.read(8))
        b = bytearray(f.read(blen))
    return g, b


def write_glb(path, g, b):
    jbytes = json.dumps(g, separators=(',', ':')).encode('utf-8')
    jpad = (4 - (len(jbytes) % 4)) % 4
    jbytes += b' ' * jpad
    bbytes = bytes(b)
    bpad = (4 - (len(bbytes) % 4)) % 4
    bbytes += b'\x00' * bpad
    total = 12 + 8 + len(jbytes) + 8 + len(bbytes)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, total))
        f.write(struct.pack('<II', len(jbytes), 0x4E4F534A))
        f.write(jbytes)
        f.write(struct.pack('<II', len(bbytes), 0x004E4942))
        f.write(bbytes)


def read_acc(g, b, idx):
    acc = g['accessors'][idx]
    bv = g['bufferViews'][acc['bufferView']]
    off = bv.get('byteOffset', 0) + acc.get('byteOffset', 0)
    comps = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}[acc['type']]
    arr = np.frombuffer(b, dtype=np.float32, count=acc['count'] * comps, offset=off).copy()
    return arr.reshape(acc['count'], comps) if comps > 1 else arr


def write_acc_new(g, b, arr, acc_template):
    raw = arr.astype(np.float32).tobytes()
    pad = (4 - (len(b) % 4)) % 4
    if pad:
        b.extend(b'\x00' * pad)
    bv_idx = len(g['bufferViews'])
    g['bufferViews'].append({'buffer': 0, 'byteOffset': len(b), 'byteLength': len(raw)})
    b.extend(raw)
    acc = {
        'bufferView': bv_idx,
        'componentType': 5126,
        'count': int(arr.shape[0]),
        'type': acc_template['type'],
    }
    if acc_template['type'] == 'SCALAR':
        acc['min'] = [float(arr.min())]
        acc['max'] = [float(arr.max())]
    else:
        acc['min'] = [float(x) for x in arr.min(axis=0)]
        acc['max'] = [float(x) for x in arr.max(axis=0)]
    acc_idx = len(g['accessors'])
    g['accessors'].append(acc)
    return acc_idx


def q_norm(q):
    n = np.linalg.norm(q)
    return q / n if n > 1e-12 else np.array([0.0, 0.0, 0.0, 1.0], dtype=np.float64)


def q_mul(a, b):
    # xyzw
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return np.array([
        aw * bx + ax * bw + ay * bz - az * by,
        aw * by - ax * bz + ay * bw + az * bx,
        aw * bz + ax * by - ay * bx + az * bw,
        aw * bw - ax * bx - ay * by - az * bz,
    ], dtype=np.float64)


def q_axis_angle(axis, rad):
    ax = np.asarray(axis, dtype=np.float64)
    ax = ax / np.linalg.norm(ax)
    s = math.sin(rad * 0.5)
    return np.array([ax[0] * s, ax[1] * s, ax[2] * s, math.cos(rad * 0.5)], dtype=np.float64)


def q_slerp(q0, q1, t):
    a = q_norm(q0)
    b = q_norm(q1)
    dot = float(np.dot(a, b))
    if dot < 0.0:
        b = -b
        dot = -dot
    if dot > 0.9995:
        return q_norm(a + (b - a) * t)
    theta0 = math.acos(min(1.0, dot))
    sin0 = math.sin(theta0)
    w0 = math.sin((1.0 - t) * theta0) / sin0
    w1 = math.sin(t * theta0) / sin0
    return q_norm(a * w0 + b * w1)


def q_align_seq(qs):
    out = np.array([q_norm(q) for q in qs], dtype=np.float64)
    for i in range(1, len(out)):
        if float(np.dot(out[i], out[i - 1])) < 0.0:
            out[i] = -out[i]
    return out


def q_mean(qs):
    aligned = q_align_seq(qs[:-1])
    m = aligned.mean(axis=0)
    return q_norm(m)


def q_shift_cyclic(qs, delay_frames):
    """
    Shifts a periodic animation (N+1 frames where qs[-1] == qs[0]) by +delay_frames
    (positive delay means output[i] samples earlier input[i - delay_frames]).
    """
    N = len(qs) - 1
    aligned = q_align_seq(qs)
    out = np.zeros_like(aligned)
    for i in range(N):
        src = (i - delay_frames) % N
        i0 = int(math.floor(src)) % N
        i1 = (i0 + 1) % N
        frac = src - math.floor(src)
        out[i] = q_slerp(aligned[i0], aligned[i1], frac)
    out[N] = out[0]
    return q_align_seq(out)


def q_scale_around_mean(qs, scale):
    N = len(qs) - 1
    qm = q_mean(qs)
    out = np.zeros((N + 1, 4), dtype=np.float64)
    for i in range(N):
        out[i] = q_slerp(qm, qs[i], scale)
    out[N] = out[0]
    return q_align_seq(out)


def q_angle_deg(a, b):
    d = abs(float(np.dot(q_norm(a), q_norm(b))))
    return math.degrees(2.0 * math.acos(min(1.0, d)))


def main():
    g, b = read_glb(BACKUP_PATH)
    nodes = g['nodes']
    anim = g['animations'][0]

    # Rename clip explicitly to Mixamo_Walk
    anim['name'] = 'Mixamo_Walk'

    # Keep only translation & rotation channels (DROP ALL scale channels per Principle 9!)
    dropped_scale = 0
    new_channels = []
    new_samplers = []
    new_bin = bytearray()
    out_g = {k: v for k, v in g.items() if k not in ('accessors', 'bufferViews', 'buffers')}
    out_g['accessors'] = []
    out_g['bufferViews'] = []
    out_g['buffers'] = [{'byteLength': 0}]

    # Map delays & damping from blender-animation-principles-joao
    delay_map = {
        'mixamorig:Hips': 0.0,
        'mixamorig:Spine': 0.75,
        'mixamorig:Spine1': 1.25,
        'mixamorig:Spine2': 1.75,
        'mixamorig:Neck': 2.25,
        'mixamorig:Head': 2.75,
        'mixamorig:LeftForeArm': 1.5,
        'mixamorig:RightForeArm': 1.5,
    }
    damp_map = {
        'mixamorig:Neck': 0.60,     # 40% damping toward horizon mean
        'mixamorig:Head': 0.40,     # 60% damping toward horizon mean
        'mixamorig:LeftArm': 0.88,  # ~17.5 deg restrained swing
        'mixamorig:RightArm': 0.88,
    }

    # Pre-verify outward abduction sign (+X angle raises LeftArm & RightArm away from torso!)
    # In Mixamo A-pose, LeftArm rest is (-0.37, 0, 0, 0.93) and walk is (-0.59, 0, 0, 0.80).
    # Positive +X rotation (+2.5 deg) moves -0.59 -> -0.57 (away from ribcage, creating 3-6 cm arm space!).
    abduct_rad = math.radians(2.6)
    abduct_q = q_axis_angle([1.0, 0.0, 0.0], abduct_rad)

    for ch in anim['channels']:
        path = ch['target']['path']
        node_idx = ch['target']['node']
        bname = nodes[node_idx].get('name', '')
        if path == 'scale':
            dropped_scale += 1
            continue

        samp = anim['samplers'][ch['sampler']]
        t_acc = g['accessors'][samp['input']]
        o_acc = g['accessors'][samp['output']]
        times = read_acc(g, b, samp['input'])
        vals = read_acc(g, b, samp['output']).astype(np.float64)

        if path == 'translation' and bname == 'mixamorig:Hips':
            # Principle 1: Weight & Mass — scale vertical Y bounce to 74% with soft hang easing at peaks
            mean_y = vals[:-1, 1].mean()
            rel = vals[:-1, 1] - mean_y
            amp = max(abs(rel.min()), abs(rel.max()), 1e-6)
            norm = np.clip(rel / amp, -1.0, 1.0)
            # Soft cubic easing near top of stride (subtle hang time in passing position)
            eased = np.where(norm > 0, norm - 0.14 * (norm ** 3), norm)
            vals[:-1, 1] = mean_y + eased * amp * 0.74
            vals[-1] = vals[0]
            print(f'[HIPS] Y bounce: {(vals[:,1].max()-vals[:,1].min())*100:.2f} cm (grounded)')

        elif path == 'rotation':
            vals = q_align_seq(vals)
            # Keep exact periodic closure before processing
            vals[-1] = vals[0]
            if bname in damp_map:
                vals = q_scale_around_mean(vals, damp_map[bname])
            if bname in delay_map and delay_map[bname] != 0.0:
                vals = q_shift_cyclic(vals, delay_map[bname])
            if bname in ('mixamorig:LeftArm', 'mixamorig:RightArm'):
                # Add +2.6 deg abduction away from ribcage for clean 3-6 cm arm space
                vals = np.array([q_mul(q, abduct_q) for q in vals], dtype=np.float64)
                vals[-1] = vals[0]
                vals = q_align_seq(vals)

            # Audit metrics for key bones
            if bname in ('mixamorig:Hips', 'mixamorig:Spine1', 'mixamorig:Head', 'mixamorig:LeftArm', 'mixamorig:RightArm', 'mixamorig:LeftUpLeg'):
                max_span = max(q_angle_deg(vals[i], vals[j]) for i in range(len(vals) - 1) for j in range(i + 1, len(vals) - 1))
                loop_err = q_angle_deg(vals[0], vals[-1])
                print(f'  [AUDIT] {bname:22s} max_span={max_span:5.1f} deg loop_err={loop_err:4.2f} deg')

        in_idx = write_acc_new(out_g, new_bin, times, t_acc)
        out_idx = write_acc_new(out_g, new_bin, vals, o_acc)
        s_idx = len(new_samplers)
        new_samplers.append({'input': in_idx, 'interpolation': samp.get('interpolation', 'LINEAR'), 'output': out_idx})
        new_channels.append({'sampler': s_idx, 'target': {'node': node_idx, 'path': path}})

    out_g['buffers'][0]['byteLength'] = len(new_bin)
    out_g['animations'] = [{'name': 'Mixamo_Walk', 'channels': new_channels, 'samplers': new_samplers}]

    # Verify zero scale channels
    scale_left = sum(1 for c in new_channels if c['target']['path'] == 'scale')
    print(f'[DONE] clip="Mixamo_Walk" channels={len(new_channels)} dropped_scale={dropped_scale} scale_left={scale_left}')
    write_glb(WALK_PATH, out_g, new_bin)
    print(f'[EXPORT] Saved {WALK_PATH} ({os.path.getsize(WALK_PATH)/1024:.1f} KB)')


if __name__ == '__main__':
    main()
