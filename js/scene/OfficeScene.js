import * as THREE from 'three';

/**
 * Lightweight static BufferGeometry merger (zero external imports).
 * Normalizes attributes to position, normal, uv (non-indexed) and disposes sources.
 */
function mergeStaticGeos(geos) {
  const normalized = [];
  let totalVerts = 0;

  for (const raw of geos) {
    if (!raw) continue;
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      const count = g.attributes.position.count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    totalVerts += g.attributes.position.count;
    normalized.push(g);
    raw.dispose();
  }

  const pos = new Float32Array(totalVerts * 3);
  const nor = new Float32Array(totalVerts * 3);
  const uv = new Float32Array(totalVerts * 2);

  let vOff = 0;
  for (const g of normalized) {
    const pArr = g.attributes.position.array;
    const nArr = g.attributes.normal.array;
    const uArr = g.attributes.uv.array;
    const count = g.attributes.position.count;

    pos.set(pArr, vOff * 3);
    nor.set(nArr, vOff * 3);
    uv.set(uArr, vOff * 2);
    vOff += count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  merged.computeBoundingSphere();
  return merged;
}

function makeTransformedBox(w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

function makeTransformedCyl(rt, rb, h, segs, x, y, z, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.CylinderGeometry(rt, rb, h, segs);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

function makeSeededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Nordic Minimalist Dark Home Office / Creative Studio ("Escritório").
 * Performance-locked for Galaxy A34 60 FPS:
 * - Static geometry batching via mergeStaticGeos (~34-44 draw calls total for the room)
 * - ZERO shadow-casting lights inside OfficeScene (uses StageManager's single keyLight)
 * - Compact <= 512px procedural PBR textures with anisotropy <= 4
 * - Zero runtime allocations inside update()
 */
export class OfficeScene {
  constructor(renderer, pbrLib = null) {
    this.renderer = renderer;
    this.pbrLib = pbrLib;
    this.maxAniso = Math.min(4, renderer?.capabilities?.getMaxAnisotropy?.() || 4);

    this.group = new THREE.Group();
    this.group.name = 'NordicOfficeScene';
    this.group.visible = false;

    this.textures = [];
    this.geometries = [];
    this.materials = [];
    this.interactables = [];

    this.wallGroups = {
      back: new THREE.Group(),
      left: new THREE.Group(),
      right: new THREE.Group(),
      ceiling: new THREE.Group(),
    };
    this.wallGroups.back.name = 'OfficeWall_Back';
    this.wallGroups.left.name = 'OfficeWall_Left';
    this.wallGroups.right.name = 'OfficeWall_Right';
    this.wallGroups.ceiling.name = 'OfficeWall_Ceiling';
    this.group.add(
      this.wallGroups.back,
      this.wallGroups.left,
      this.wallGroups.right,
      this.wallGroups.ceiling,
    );

    // State
    this.timeOfDay = 'dusk';
    this.rainEnabled = true;
    this.isCloudy = false;
    this.curtainClosed = false;
    this._curtainBlend = 0.0; // 0 = open, 1 = closed
    this.acEnabled = true;
    this._acBlend = 1.0; // 1 = open louver, 0 = closed
    this.isWorkingVisual = false;

    // Navigation & Workstation anchors
    this.bounds = { minX: -2.45, maxX: 2.35, minZ: -1.10, maxZ: 2.15 };
    this.deskMainObstacle = { minX: -1.42, maxX: 1.08, minZ: -2.40, maxZ: -1.04 };
    this.deskLObstacle = { minX: 0.62, maxX: 1.88, minZ: -1.45, maxZ: 0.14 };
    this.gamerChairObstacle = { minX: 0.16, maxX: 0.90, minZ: -0.52, maxZ: 0.22 };

    this.spawnPos = new THREE.Vector3(1.82, 0, 0.62);
    this.workStandAnchor = new THREE.Vector3(-0.22, 0, -0.42);
    this.workSeatPos = new THREE.Vector3(-0.22, 0, -0.90);
    this.workKeyboardWorld = new THREE.Vector3(-0.30, 0.785, -1.47);
    this.workMouseWorld = new THREE.Vector3(0.06, 0.785, -1.46);
    this.bedroomDoorAnchor = new THREE.Vector3(-2.15, 0, 1.32);

    // Pre-allocated animation scratch colors (zero rAF allocations)
    this._rgbColorA = new THREE.Color();
    this._rgbColorB = new THREE.Color();
    this._mouseBasePos = new THREE.Vector3(0.06, 0.768, -1.47);
    this._windowLights = [];
    this._rgbMats = [];
    this._fanRingMats = [];
    this._coveGlowMats = [];
    this._monitorScreenMats = [];

    this.envRT = this._buildOfficeEnv();

    // Shared procedural PBR textures
    this.woodPBR = this._createNordicWoodTextures();
    this.floorWoodPBR = this._createDarkOakFloorTextures();
    this.stonePBR = this._createNordicStoneTextures();
    this.viewTextures = {
      day: this._createScenicWindowTexture('day'),
      dusk: this._createScenicWindowTexture('dusk'),
      night: this._createScenicWindowTexture('night'),
    };

    // Build modular sections
    this._buildRoomShellAndWindow();
    this._buildStoneAccents();
    this._buildCeilingCoveAndCurtain();
    this._buildAirConditioner();
    this._buildBedroomDoor();
    this._buildDesksAndRGB();
    this._buildWorkstationHardware();
    this._buildPeripherals();
    this._buildChairs();
    this._buildRainParticles();

    this.setTimeOfDay(this.timeOfDay);
    this.setCurtainClosed(this.curtainClosed, true);
    this.setAcEnabled(this.acEnabled, true);
  }

  _trackGeo(g) {
    this.geometries.push(g);
    return g;
  }

  _trackMat(m) {
    this.materials.push(m);
    return m;
  }

  _trackTex(t) {
    this.textures.push(t);
    return t;
  }

  _finishTex(canvas, { srgb = false, repeat = [1, 1], clamp = false } = {}) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    tex.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
    tex.anisotropy = this.maxAniso;
    tex.needsUpdate = true;
    return this._trackTex(tex);
  }

  _heightToNormalCanvas(heights, size, strength = 1.8) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(size, size);
    const d = img.data;
    const at = (x, y) => heights[((y + size) % size) * size + ((x + size) % size)];
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
        const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
        const inv = 1.0 / Math.hypot(-dx, -dy, 1.0);
        const i = (y * size + x) * 4;
        d[i] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
        d[i + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
        d[i + 2] = Math.round((inv * 0.5 + 0.5) * 255);
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  _buildOfficeEnv() {
    const s = new THREE.Scene();
    s.background = new THREE.Color(0x161b24);
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(12, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0x161b24, side: THREE.BackSide }),
    );
    s.add(box);

    const addPanel = (hex, mul, w, h, pos, tgt = [0, 1.1, 0]) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(mul), side: THREE.DoubleSide }),
      );
      m.position.set(...pos);
      m.lookAt(...tgt);
      s.add(m);
    };
    // Big cool-neutral panoramic daylight panel
    addPanel(0xdbe8f8, 3.6, 6.2, 3.8, [0, 1.9, -4.8], [0, 1.0, 0]);
    // Warm architectural cove overhead
    addPanel(0xffe7cc, 1.4, 5.2, 4.0, [0, 5.2, 0.2], [0, 0, 0]);
    // Subtle RGB desk bounce
    addPanel(0x4694d8, 0.85, 3.4, 1.4, [-0.5, 1.0, -3.2], [0, 1.0, 0]);
    addPanel(0x6d52c4, 0.65, 2.8, 1.4, [1.5, 1.0, -2.5], [0, 1.0, 0]);
    // Gentle fill behind viewer so dark wood & chairs keep crisp specular separation
    addPanel(0x7c869a, 0.72, 5.0, 3.0, [0, 2.2, 4.8], [0, 1.0, 0]);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const rt = pmrem.fromScene(s, 0.045);
    pmrem.dispose();
    return rt;
  }

  _createNordicWoodTextures() {
    const size = 512;
    const rand = makeSeededRand(7001);
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(size, size);
    const d = img.data;

    const rCan = document.createElement('canvas');
    rCan.width = rCan.height = size;
    const rCtx = rCan.getContext('2d');
    const rImg = rCtx.createImageData(size, size);

    const h = new Float32Array(size * size);
    const planks = 6;
    const plankH = size / planks;
    const plankShifts = Array.from({ length: planks }, () => ({
      tone: (rand() - 0.5) * 22,
      phase: rand() * 30,
      freq: 0.022 + rand() * 0.015,
    }));

    for (let y = 0; y < size; y++) {
      const pIdx = Math.min(planks - 1, Math.floor(y / plankH));
      const py = y % plankH;
      const seam = py < 2 || py > plankH - 2;
      const sh = plankShifts[pIdx];
      for (let x = 0; x < size; x++) {
        const warp = Math.sin(x * 0.012 + sh.phase) * 8.5 + Math.cos(x * 0.031 + y * 0.006) * 3.4;
        const ring = Math.sin((y + warp) * sh.freq * 6.28318) * 0.5 + 0.5;
        const fine = Math.sin((y + warp * 0.4) * 0.65 + Math.sin(x * 0.04) * 1.4) * 0.5 + 0.5;
        const micro = (rand() - 0.5) * 0.06;
        const g = ring * 0.62 + fine * 0.28 + micro;
        const seamMul = seam ? 0.55 : 1.0;

        // Warm Nordic smoked walnut / solid oak
        const r = Math.min(255, Math.max(0, (82 + g * 58 + sh.tone) * seamMul));
        const gr = Math.min(255, Math.max(0, (56 + g * 40 + sh.tone * 0.72) * seamMul));
        const b = Math.min(255, Math.max(0, (37 + g * 26 + sh.tone * 0.48) * seamMul));

        const idx = (y * size + x) * 4;
        d[idx] = r;
        d[idx + 1] = gr;
        d[idx + 2] = b;
        d[idx + 3] = 255;

        const hv = seam ? 0.08 : 0.35 + g * 0.55;
        h[y * size + x] = hv;

        // Satin oiled wood roughness 0.34..0.58
        const rv = Math.round((seam ? 0.78 : (0.56 - g * 0.20)) * 255);
        rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rv;
        rImg.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    rCtx.putImageData(rImg, 0, 0);
    const nCan = this._heightToNormalCanvas(h, size, 2.0);
    return {
      map: this._finishTex(c, { srgb: true, repeat: [1, 1] }),
      normalMap: this._finishTex(nCan, { repeat: [1, 1] }),
      roughnessMap: this._finishTex(rCan, { repeat: [1, 1] }),
    };
  }

  _createDarkOakFloorTextures() {
    const size = 512;
    const rand = makeSeededRand(7042);
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(size, size);
    const d = img.data;
    const h = new Float32Array(size * size);
    const planks = 8;
    const plankH = size / planks;
    const offsets = Array.from({ length: planks }, () => ({
      tone: (rand() - 0.5) * 14,
      splitX: Math.floor(rand() * size),
      phase: rand() * 20,
    }));

    for (let y = 0; y < size; y++) {
      const pi = Math.min(planks - 1, Math.floor(y / plankH));
      const py = y % plankH;
      const hSeam = py < 2 || py > plankH - 2;
      const info = offsets[pi];
      for (let x = 0; x < size; x++) {
        const vSeam = Math.abs(x - info.splitX) < 2;
        const seam = hSeam || vSeam;
        const grain = Math.sin((y + Math.sin(x * 0.014 + info.phase) * 5.0) * 0.24) * 0.5 + 0.5;
        const micro = (rand() - 0.5) * 0.05;
        const g = grain * 0.72 + micro + 0.14;
        const mul = seam ? 0.52 : 1.0;

        const i = (y * size + x) * 4;
        d[i] = Math.min(255, Math.max(0, (48 + g * 28 + info.tone) * mul));
        d[i + 1] = Math.min(255, Math.max(0, (37 + g * 22 + info.tone * 0.8) * mul));
        d[i + 2] = Math.min(255, Math.max(0, (29 + g * 17 + info.tone * 0.6) * mul));
        d[i + 3] = 255;
        h[y * size + x] = seam ? 0.12 : 0.4 + g * 0.42;
      }
    }
    ctx.putImageData(img, 0, 0);
    const nCan = this._heightToNormalCanvas(h, size, 1.5);
    return {
      map: this._finishTex(c, { srgb: true, repeat: [2.8, 2.8] }),
      normalMap: this._finishTex(nCan, { repeat: [2.8, 2.8] }),
    };
  }

  _createNordicStoneTextures() {
    const size = 512;
    const rand = makeSeededRand(7099);
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(size, size);
    const d = img.data;

    const rCan = document.createElement('canvas');
    rCan.width = rCan.height = size;
    const rCtx = rCan.getContext('2d');
    const rImg = rCtx.createImageData(size, size);

    const h = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const strata =
          Math.sin(y * 0.035 + Math.sin(x * 0.025) * 1.9) * 0.35 +
          Math.sin(x * 0.018 - y * 0.022) * 0.25 +
          Math.cos((x + y) * 0.075) * 0.12;
        const veinRaw = Math.abs(Math.sin(x * 0.016 + y * 0.029 + Math.sin(y * 0.04) * 1.5));
        const vein = Math.pow(Math.max(0, 1.0 - veinRaw * 8.0), 2.0);
        const grit = (rand() - 0.5) * 0.09;
        const val = 0.5 + strata * 0.45 + grit;

        const base = 44 + val * 30 + vein * 48;
        const idx = (y * size + x) * 4;
        d[idx] = Math.min(255, Math.max(0, base * 0.96));
        d[idx + 1] = Math.min(255, Math.max(0, base * 1.00));
        d[idx + 2] = Math.min(255, Math.max(0, base * 1.06));
        d[idx + 3] = 255;

        h[y * size + x] = val * 0.72 + vein * 0.22;
        const rv = Math.round((0.52 + (1 - val) * 0.28 - vein * 0.18) * 255);
        rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = Math.max(45, Math.min(230, rv));
        rImg.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    rCtx.putImageData(rImg, 0, 0);
    const nCan = this._heightToNormalCanvas(h, size, 2.2);
    return {
      map: this._finishTex(c, { srgb: true, repeat: [1.5, 2.2] }),
      normalMap: this._finishTex(nCan, { repeat: [1.5, 2.2] }),
      roughnessMap: this._finishTex(rCan, { repeat: [1.5, 2.2] }),
    };
  }

  _createScenicWindowTexture(mode = 'dusk') {
    const w = 512;
    const h = 256;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    const rand = makeSeededRand(mode === 'day' ? 81 : mode === 'night' ? 83 : 82);

    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.65);
    if (mode === 'day') {
      sky.addColorStop(0, '#5d7fa4');
      sky.addColorStop(0.55, '#9cb6ce');
      sky.addColorStop(1, '#d8e3ec');
    } else if (mode === 'night') {
      sky.addColorStop(0, '#070b16');
      sky.addColorStop(0.6, '#121d33');
      sky.addColorStop(1, '#233452');
    } else {
      sky.addColorStop(0, '#1e2740');
      sky.addColorStop(0.45, '#4c516d');
      sky.addColorStop(0.8, '#9d6c5d');
      sky.addColorStop(1, '#d6a47e');
    }
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h * 0.66);

    if (mode === 'night') {
      ctx.fillStyle = 'rgba(225, 238, 255, 0.78)';
      for (let i = 0; i < 48; i++) {
        ctx.fillRect(rand() * w, rand() * h * 0.45, 1.5, 1.5);
      }
      ctx.fillStyle = 'rgba(225, 238, 255, 0.9)';
      ctx.beginPath();
      ctx.arc(w * 0.76, h * 0.22, 12, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const sunX = w * 0.72;
      const sunY = mode === 'day' ? h * 0.22 : h * 0.48;
      const sunGrad = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 90);
      sunGrad.addColorStop(0, mode === 'day' ? 'rgba(255,252,240,0.72)' : 'rgba(255,204,154,0.68)');
      sunGrad.addColorStop(1, 'rgba(255,190,140,0)');
      ctx.fillStyle = sunGrad;
      ctx.fillRect(0, 0, w, h * 0.68);
    }

    const drawMountain = (baseY, amp, col, freq) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.68);
      for (let x = 0; x <= w; x += 8) {
        const y = baseY - (Math.sin(x * freq + 0.8) * 0.55 + Math.cos(x * freq * 2.1) * 0.35 + (rand() - 0.5) * 0.1) * amp;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h * 0.68);
      ctx.closePath();
      ctx.fill();
    };

    if (mode === 'day') {
      drawMountain(142, 46, '#62768c', 0.011);
      drawMountain(154, 34, '#3d4f60', 0.017);
      drawMountain(164, 22, '#222e36', 0.025);
    } else if (mode === 'night') {
      drawMountain(142, 46, '#141c2c', 0.011);
      drawMountain(154, 34, '#0c1320', 0.017);
      drawMountain(164, 22, '#070b12', 0.025);
    } else {
      drawMountain(142, 46, '#393f56', 0.011);
      drawMountain(154, 34, '#242938', 0.017);
      drawMountain(164, 22, '#141922', 0.025);
    }

    // Pine silhouettes along shore
    ctx.fillStyle = mode === 'day' ? '#1a2826' : mode === 'night' ? '#05080f' : '#0f141c';
    for (let x = 0; x < w; x += 10) {
      const th = 14 + rand() * 20;
      ctx.beginPath();
      ctx.moveTo(x, 168);
      ctx.lineTo(x + 4, 168 - th);
      ctx.lineTo(x + 8, 168);
      ctx.fill();
    }

    // Calm Nordic lake reflection
    const lake = ctx.createLinearGradient(0, h * 0.65, 0, h);
    if (mode === 'day') {
      lake.addColorStop(0, '#5a738b');
      lake.addColorStop(1, '#22313f');
    } else if (mode === 'night') {
      lake.addColorStop(0, '#131d2f');
      lake.addColorStop(1, '#070a11');
    } else {
      lake.addColorStop(0, '#5a4e5c');
      lake.addColorStop(1, '#151922');
    }
    ctx.fillStyle = lake;
    ctx.fillRect(0, h * 0.65, w, h * 0.35);

    ctx.fillStyle = mode === 'night' ? 'rgba(180,210,255,0.16)' : mode === 'day' ? 'rgba(255,255,255,0.22)' : 'rgba(255,198,150,0.22)';
    for (let i = 0; i < 24; i++) {
      const ry = h * 0.67 + i * 3.4;
      const rw = 28 + rand() * 90;
      ctx.fillRect(w * 0.72 - rw * 0.5 + (rand() - 0.5) * 35, ry, rw, 1.4);
    }

    return this._finishTex(c, { srgb: true, clamp: true });
  }

  _createMonitorTexture(kind = 'editing') {
    const w = kind === 'laptop' ? 256 : 512;
    const h = kind === 'laptop' ? 160 : 256;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');

    ctx.fillStyle = '#0c0e13';
    ctx.fillRect(0, 0, w, h);

    if (kind === 'editing') {
      // DaVinci / Premiere cinema timeline UI
      ctx.fillStyle = '#151922';
      ctx.fillRect(0, 0, w, 18);
      ctx.fillStyle = '#7e90aa';
      ctx.font = 'bold 10px monospace';
      ctx.fillText('DARK_CUT_MASTER.drp  •  24fps  •  ACEScg  •  01:04:18:11', 12, 12);

      // Viewer preview (2.39:1 cinema noir frame)
      ctx.fillStyle = '#08090d';
      ctx.fillRect(104, 24, 286, 128);
      const pv = ctx.createLinearGradient(104, 38, 390, 138);
      pv.addColorStop(0, '#101829');
      pv.addColorStop(0.55, '#2b3954');
      pv.addColorStop(1, '#584452');
      ctx.fillStyle = pv;
      ctx.fillRect(104, 38, 286, 100);
      // Silhouette subject in cinema frame
      ctx.fillStyle = '#07090e';
      ctx.beginPath();
      ctx.arc(247, 74, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(212, 138);
      ctx.lineTo(228, 92);
      ctx.lineTo(266, 92);
      ctx.lineTo(282, 138);
      ctx.fill();
      // Left media bin
      ctx.fillStyle = '#141820';
      ctx.fillRect(8, 24, 88, 128);
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = i === 1 ? '#29486a' : '#202633';
        ctx.fillRect(14, 32 + i * 19, 76, 14);
        ctx.fillStyle = '#7fa6d1';
        ctx.fillRect(18, 37 + i * 19, 36 + (i % 3) * 10, 3);
      }
      // Right color wheels
      ctx.fillStyle = '#141820';
      ctx.fillRect(398, 24, 106, 128);
      [[428, 62, '#6298d4'], [474, 62, '#9a6ad4'], [451, 114, '#5ec4a8']].forEach(([cx, cy, col]) => {
        ctx.strokeStyle = col;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(cx, cy, 18, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#eef4ff';
        ctx.beginPath();
        ctx.arc(cx + 4, cy - 3, 2.5, 0, Math.PI * 2);
        ctx.fill();
      });

      // Multi-track timeline
      ctx.fillStyle = '#11141c';
      ctx.fillRect(8, 160, 496, 88);
      const tracks = [
        { y: 168, h: 16, segs: [[30, 120, '#3a6ea5'], [156, 88, '#4e84bd'], [250, 155, '#3a6ea5'], [412, 82, '#6650a8']] },
        { y: 188, h: 14, segs: [[70, 95, '#7e55b5'], [215, 130, '#8f62c9'], [360, 110, '#624794']] },
        { y: 206, h: 15, segs: [[20, 210, '#2e7d6c'], [236, 250, '#2e7d6c']] },
        { y: 225, h: 14, segs: [[20, 160, '#44687a'], [205, 175, '#44687a'], [392, 92, '#44687a']] },
      ];
      tracks.forEach((tr) => {
        ctx.fillStyle = '#171c26';
        ctx.fillRect(14, tr.y, 484, tr.h);
        tr.segs.forEach(([sx, sw, col]) => {
          ctx.fillStyle = col;
          ctx.fillRect(sx, tr.y + 1, sw, tr.h - 2);
        });
      });
      // Playhead
      ctx.fillStyle = '#ff5c6c';
      ctx.fillRect(228, 158, 2, 90);
      ctx.fillRect(223, 156, 12, 5);
    } else if (kind === 'illustration') {
      // Illustration + 3D viewport UI
      ctx.fillStyle = '#151922';
      ctx.fillRect(0, 0, w, 18);
      ctx.fillStyle = '#8b9cb5';
      ctx.font = 'bold 10px monospace';
      ctx.fillText('CONCEPT_ILLUSTRATION_V4  •  RIG + GRAPH EDITOR', 12, 12);

      // Illustration art canvas
      const art = ctx.createLinearGradient(88, 28, 368, 176);
      art.addColorStop(0, '#101421');
      art.addColorStop(0.5, '#272c48');
      art.addColorStop(1, '#182436');
      ctx.fillStyle = art;
      ctx.fillRect(88, 28, 276, 148);
      // Stylized character bust sketch lines
      ctx.strokeStyle = '#9ac0ff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(224, 86, 28, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#c496ff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(165, 174);
      ctx.quadraticCurveTo(188, 114, 224, 114);
      ctx.quadraticCurveTo(260, 114, 283, 174);
      ctx.stroke();
      // Glow halo
      const halo = ctx.createRadialGradient(224, 86, 6, 224, 86, 62);
      halo.addColorStop(0, 'rgba(130, 175, 255, 0.25)');
      halo.addColorStop(1, 'rgba(130, 175, 255, 0)');
      ctx.fillStyle = halo;
      ctx.fillRect(88, 28, 276, 148);

      // Left tool palette & color wheel
      ctx.fillStyle = '#141820';
      ctx.fillRect(8, 28, 72, 220);
      ctx.strokeStyle = '#6db0ff';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(44, 72, 20, 0, Math.PI * 1.4);
      ctx.stroke();
      ctx.strokeStyle = '#aa6dff';
      ctx.beginPath();
      ctx.arc(44, 72, 20, Math.PI * 1.4, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#2b3344' : '#222836';
        ctx.fillRect(18, 112 + i * 20, 52, 12);
      }

      // Right layers
      ctx.fillStyle = '#141820';
      ctx.fillRect(374, 28, 130, 220);
      for (let i = 0; i < 7; i++) {
        ctx.fillStyle = i === 2 ? '#2c3d5e' : '#1d222e';
        ctx.fillRect(382, 38 + i * 26, 114, 18);
        ctx.fillStyle = '#8fa6cc';
        ctx.fillRect(390, 45 + i * 26, 62, 3);
      }

      // Animation Bezier graph editor bottom
      ctx.fillStyle = '#11151d';
      ctx.fillRect(88, 184, 276, 64);
      ctx.strokeStyle = '#202938';
      ctx.lineWidth = 1;
      for (let gx = 104; gx < 364; gx += 28) {
        ctx.beginPath(); ctx.moveTo(gx, 184); ctx.lineTo(gx, 248); ctx.stroke();
      }
      ctx.strokeStyle = '#5ad4ff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(96, 236);
      ctx.bezierCurveTo(148, 236, 182, 194, 232, 202);
      ctx.bezierCurveTo(280, 210, 310, 238, 356, 192);
      ctx.stroke();
      ctx.strokeStyle = '#d47cff';
      ctx.beginPath();
      ctx.moveTo(96, 222);
      ctx.bezierCurveTo(160, 196, 210, 240, 268, 198);
      ctx.bezierCurveTo(310, 194, 332, 224, 356, 214);
      ctx.stroke();
    } else {
      // Laptop storyboard + render queue
      ctx.fillStyle = '#151922';
      ctx.fillRect(0, 0, w, 16);
      ctx.fillStyle = '#9bb2d4';
      ctx.font = 'bold 8px monospace';
      ctx.fillText('STORYBOARD  •  RENDER QUEUE', 8, 11);
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = '#1c2330';
        ctx.fillRect(10 + (i % 2) * 120, 24 + Math.floor(i / 2) * 44, 112, 36);
        ctx.fillStyle = i === 0 ? '#3f76b8' : i === 1 ? '#7050b8' : '#2f5d6b';
        ctx.fillRect(14 + (i % 2) * 120, 28 + Math.floor(i / 2) * 44, 42, 28);
        ctx.fillStyle = '#8aa2c4';
        ctx.fillRect(62 + (i % 2) * 120, 34 + Math.floor(i / 2) * 44, 52, 3);
        ctx.fillRect(62 + (i % 2) * 120, 42 + Math.floor(i / 2) * 44, 38, 3);
      }
      ctx.fillStyle = '#141923';
      ctx.fillRect(10, 116, 236, 34);
      ctx.fillStyle = '#253147';
      ctx.fillRect(18, 134, 220, 8);
      ctx.fillStyle = '#52d6a6';
      ctx.fillRect(18, 134, 162, 8);
      ctx.fillStyle = '#c8d6ee';
      ctx.fillText('RENDER 74%  •  EXR 16-BIT', 18, 128);
    }

    return this._finishTex(c, { srgb: true, clamp: true });
  }

  _buildRoomShellAndWindow() {
    const floorMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.floorWoodPBR.map,
      normalMap: this.floorWoodPBR.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.58,
      metalness: 0.08,
      envMapIntensity: 0.42,
    }));
    const floor = new THREE.Mesh(this._trackGeo(new THREE.PlaneGeometry(6.3, 5.5)), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, 0);
    floor.receiveShadow = true;
    floor.name = 'OfficeFloor';
    this.group.add(floor);
    this.walkFloor = floor;

    // Minimalist charcoal rug under workstation area
    const rugMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x1a1c21,
      roughness: 0.94,
      metalness: 0.02,
      envMapIntensity: 0.14,
    }));
    const rug = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(3.45, 0.014, 2.35)), rugMat);
    rug.position.set(0.05, 0.007, -0.92);
    rug.receiveShadow = true;
    this.group.add(rug);

    // Matte Nordic dark-graphite architectural walls
    const wallMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x2f343d,
      roughness: 0.86,
      metalness: 0.04,
      envMapIntensity: 0.28,
    }));
    const trimMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x111317,
      roughness: 0.48,
      metalness: 0.42,
      envMapIntensity: 0.35,
    }));
    this._sharedWallMat = wallMat;
    this._sharedTrimMat = trimMat;

    // Left & Right solid walls + baseboards merged per wallGroup
    const leftWall = new THREE.Mesh(
      this._trackGeo(mergeStaticGeos([
        makeTransformedBox(0.16, 3.15, 5.45, -3.14, 1.575, 0),
        makeTransformedBox(0.03, 0.09, 5.40, -3.045, 0.045, 0),
      ])),
      wallMat,
    );
    leftWall.receiveShadow = true;
    this.wallGroups.left.add(leftWall);

    const rightWall = new THREE.Mesh(
      this._trackGeo(mergeStaticGeos([
        makeTransformedBox(0.16, 3.15, 5.45, 3.14, 1.575, 0),
        makeTransformedBox(0.03, 0.09, 5.40, 3.045, 0.045, 0),
      ])),
      wallMat,
    );
    rightWall.receiveShadow = true;
    this.wallGroups.right.add(rightWall);

    // Back wall surrounding FULL-WIDTH PANORAMIC WINDOW (x: -2.18..+2.18, y: 0.14..2.74)
    const backShell = new THREE.Mesh(
      this._trackGeo(mergeStaticGeos([
        makeTransformedBox(6.40, 0.14, 0.20, 0, 0.07, -2.68),    // sill wall below window
        makeTransformedBox(6.40, 0.41, 0.20, 0, 2.945, -2.68),  // lintel above window
      ])),
      wallMat,
    );
    backShell.receiveShadow = true;
    this.wallGroups.back.add(backShell);

    // Black aluminum panoramic window mullions + frame
    const mullionGeo = this._trackGeo(mergeStaticGeos([
      makeTransformedBox(4.42, 0.055, 0.14, 0, 0.165, -2.64),     // bottom sill frame
      makeTransformedBox(4.42, 0.055, 0.14, 0, 2.715, -2.64),     // top header frame
      makeTransformedBox(0.055, 2.60, 0.14, -2.18, 1.44, -2.64),  // left jamb
      makeTransformedBox(0.055, 2.60, 0.14, 2.18, 1.44, -2.64),   // right jamb
      makeTransformedBox(0.038, 2.55, 0.08, -0.74, 1.44, -2.64),  // inner divider L
      makeTransformedBox(0.038, 2.55, 0.08, 0.74, 1.44, -2.64),   // inner divider R
    ]));
    this.wallGroups.back.add(new THREE.Mesh(mullionGeo, trimMat));

    // Subtle glass pane
    const glassMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xaec8e0,
      transparent: true,
      opacity: 0.055,
      roughness: 0.42,
      metalness: 0.02,
      depthWrite: false,
      envMapIntensity: 0.25,
    }));
    const glassPane = new THREE.Mesh(this._trackGeo(new THREE.PlaneGeometry(4.36, 2.56)), glassMat);
    glassPane.position.set(0, 1.44, -2.65);
    this.wallGroups.back.add(glassPane);

    // Scenic Nordic exterior backdrop behind window
    this.windowViewMat = this._trackMat(new THREE.MeshBasicMaterial({
      map: this.viewTextures.dusk,
      color: 0xffffff,
      toneMapped: false,
    }));
    const backdrop = new THREE.Mesh(this._trackGeo(new THREE.PlaneGeometry(5.6, 3.15)), this.windowViewMat);
    backdrop.position.set(0, 1.46, -3.55);
    this.wallGroups.back.add(backdrop);

    // Soft daylight wash pool projected onto the floor inside the panoramic window
    const washCan = document.createElement('canvas');
    washCan.width = 128;
    washCan.height = 128;
    const wCtx = washCan.getContext('2d');
    const wg = wCtx.createLinearGradient(0, 0, 0, 128);
    wg.addColorStop(0, 'rgba(205, 224, 248, 0.24)');
    wg.addColorStop(0.55, 'rgba(180, 200, 230, 0.08)');
    wg.addColorStop(1, 'rgba(180, 200, 230, 0.0)');
    wCtx.fillStyle = wg;
    wCtx.fillRect(0, 0, 128, 128);
    const washTex = this._finishTex(washCan, { srgb: true, clamp: true });
    this.windowFloorWashMat = this._trackMat(new THREE.MeshBasicMaterial({
      map: washTex,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    }));
    const floorWash = new THREE.Mesh(this._trackGeo(new THREE.PlaneGeometry(4.2, 2.6)), this.windowFloorWashMat);
    floorWash.rotation.x = -Math.PI / 2;
    floorWash.position.set(0, 0.004, -1.25);
    this.group.add(floorWash);

    // Unshadowed natural window bounce PointLight (ZERO extra shadow maps!)
    this.windowLight = new THREE.PointLight(0xd2e4ff, 1.15, 7.5, 1.6);
    this.windowLight.position.set(0, 1.95, -2.18);
    this.wallGroups.back.add(this.windowLight);
    this._windowLights.push({ light: this.windowLight, baseIntensity: 1.15 });
  }

  _buildStoneAccents() {
    const stoneMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.stonePBR.map,
      normalMap: this.stonePBR.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: this.stonePBR.roughnessMap,
      roughness: 0.85,
      metalness: 0.06,
      envMapIntensity: 0.42,
    }));

    // Architectural stone piers flanking panoramic window (flush y=0 to y=3.15 — ZERO gaps!)
    const pierGeos = [
      makeTransformedBox(0.98, 3.15, 0.28, -2.67, 1.575, -2.60),
      makeTransformedBox(0.98, 3.15, 0.28, 2.67, 1.575, -2.60),
      // Sleek vertical slate accent strips inside the piers
      makeTransformedBox(0.06, 3.15, 0.31, -2.20, 1.575, -2.59),
      makeTransformedBox(0.06, 3.15, 0.31, 2.20, 1.575, -2.59),
    ];

    // Sculpted organic Nordic dark slate monolith boulders flanking the window corners
    const rand = makeSeededRand(913);
    const makeRockGeo = (rx, ry, rz, px, py, pz, seedShift) => {
      const g = new THREE.IcosahedronGeometry(0.45, 2);
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vy = pos.getY(i);
        const vz = pos.getZ(i);
        const n = 0.82 + 0.22 * Math.sin(vx * 5.2 + seedShift) * Math.cos(vy * 4.4 - vz * 3.8 + rand() * 0.15);
        pos.setXYZ(i, vx * n * rx, vy * n * ry, vz * n * rz);
      }
      g.computeVertexNormals();
      g.translate(px, py, pz);
      return g;
    };

    pierGeos.push(
      makeRockGeo(1.05, 1.95, 0.72, -2.64, 0.78, -2.42, 0.4),
      makeRockGeo(0.75, 1.05, 0.65, -2.35, 0.38, -2.45, 2.1),
      makeRockGeo(1.02, 1.85, 0.70, 2.64, 0.74, -2.42, 4.3),
      makeRockGeo(0.72, 1.15, 0.62, 2.38, 0.42, -2.45, 6.2),
    );

    const backStoneMesh = new THREE.Mesh(this._trackGeo(mergeStaticGeos(pierGeos)), stoneMat);
    backStoneMesh.receiveShadow = true;
    this.wallGroups.back.add(backStoneMesh);

    // Side accent slate boulder along right wall far corner
    const rightAccent = new THREE.Mesh(
      this._trackGeo(mergeStaticGeos([
        makeRockGeo(0.68, 1.38, 1.12, 2.86, 0.56, -1.92, 8.7),
      ])),
      stoneMat,
    );
    rightAccent.receiveShadow = true;
    this.wallGroups.right.add(rightAccent);
  }

  _buildCeilingCoveAndCurtain() {
    const ceilingMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x1c1f25,
      roughness: 0.90,
      metalness: 0.04,
      envMapIntensity: 0.18,
    }));

    // Architectural ceiling cove ("sanca") — perimeter soffit + floating center drop island
    const soffitGeo = this._trackGeo(mergeStaticGeos([
      makeTransformedBox(6.40, 0.08, 5.55, 0, 3.16, 0),            // upper slab
      makeTransformedBox(6.40, 0.22, 0.62, 0, 3.04, -2.44),        // back drop soffit
      makeTransformedBox(6.40, 0.22, 0.62, 0, 3.04, 2.44),         // front drop soffit
      makeTransformedBox(0.62, 0.22, 4.30, -2.84, 3.04, 0),        // left drop soffit
      makeTransformedBox(0.62, 0.22, 4.30, 2.84, 3.04, 0),         // right drop soffit
      makeTransformedBox(4.32, 0.14, 3.42, 0, 2.98, 0),            // floating central island
    ]));
    this.wallGroups.ceiling.add(new THREE.Mesh(soffitGeo, ceilingMat));

    // Continuous glowing LED strip tucked inside the cove gap around the floating island
    const coveLedMat = this._trackMat(new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xffe7c6).multiplyScalar(1.35),
      toneMapped: false,
    }));
    this._coveGlowMats.push(coveLedMat);
    const ledGeo = this._trackGeo(mergeStaticGeos([
      makeTransformedBox(4.38, 0.024, 0.032, 0, 3.015, -1.725),
      makeTransformedBox(4.38, 0.024, 0.032, 0, 3.015, 1.725),
      makeTransformedBox(0.032, 0.024, 3.48, -2.175, 3.015, 0),
      makeTransformedBox(0.032, 0.024, 3.48, 2.175, 3.015, 0),
      // Curtain recess subtle top strip
      makeTransformedBox(4.40, 0.018, 0.022, 0, 2.89, -2.42),
    ]));
    this.wallGroups.ceiling.add(new THREE.Mesh(ledGeo, coveLedMat));

    // Curtain rail mounted inside back wall group so cutaway keeps window + curtain together
    const rail = new THREE.Mesh(
      this._trackGeo(new THREE.BoxGeometry(4.64, 0.035, 0.045)),
      this._sharedTrimMat,
    );
    rail.position.set(0, 2.86, -2.44);
    this.wallGroups.back.add(rail);

    // Interactive blackout curtain panels with pleated sine folds
    const curtainMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x1a1c22,
      roughness: 0.94,
      metalness: 0.02,
      side: THREE.DoubleSide,
      envMapIntensity: 0.16,
    }));
    const buildCurtainGeo = () => {
      const g = new THREE.PlaneGeometry(2.26, 2.82, 18, 1);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        p.setZ(i, Math.sin(x * 16.5) * 0.042);
      }
      g.computeVertexNormals();
      return this._trackGeo(g);
    };
    const cGeo = buildCurtainGeo();
    this.curtainLeft = new THREE.Mesh(cGeo, curtainMat);
    this.curtainLeft.position.set(-1.98, 1.44, -2.44);
    this.curtainLeft.userData.interactable = 'curtain';
    this.wallGroups.back.add(this.curtainLeft);

    this.curtainRight = new THREE.Mesh(cGeo, curtainMat);
    this.curtainRight.position.set(1.98, 1.44, -2.44);
    this.curtainRight.userData.interactable = 'curtain';
    this.wallGroups.back.add(this.curtainRight);

    this.interactables.push(this.curtainLeft, this.curtainRight);

    // Invisible easier-to-tap curtain hitbox on right/left side edges
    const curtainHitMat = this._trackMat(new THREE.MeshBasicMaterial({ visible: false }));
    const hitL = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.65, 2.75, 0.25)), curtainHitMat);
    hitL.position.set(-1.95, 1.44, -2.40);
    hitL.userData.interactable = 'curtain';
    const hitR = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.65, 2.75, 0.25)), curtainHitMat);
    hitR.position.set(1.95, 1.44, -2.40);
    hitR.userData.interactable = 'curtain';
    this.wallGroups.back.add(hitL, hitR);
    this.interactables.push(hitL, hitR);
  }

  _buildAirConditioner() {
    const bodyMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x262930,
      roughness: 0.42,
      metalness: 0.25,
      envMapIntensity: 0.48,
    }));
    const acGroup = new THREE.Group();
    acGroup.position.set(2.96, 2.48, -0.35);

    const chassis = new THREE.Mesh(
      this._trackGeo(mergeStaticGeos([
        makeTransformedBox(0.22, 0.26, 0.96, 0, 0, 0),
        makeTransformedBox(0.04, 0.04, 0.92, -0.105, -0.09, 0), // vent lip
        makeTransformedBox(0.03, 0.14, 0.88, -0.108, 0.04, 0),  // sleek front fascia
      ])),
      bodyMat,
    );
    chassis.userData.interactable = 'ac';
    acGroup.add(chassis);

    // Animated bottom louver flap
    const louver = new THREE.Mesh(
      this._trackGeo(new THREE.BoxGeometry(0.018, 0.052, 0.88)),
      bodyMat,
    );
    louver.position.set(-0.115, -0.115, 0);
    acGroup.add(louver);
    this.acLouver = louver;

    // LED temperature display ("20°C")
    const dispC = document.createElement('canvas');
    dispC.width = 128;
    dispC.height = 64;
    const dCtx = dispC.getContext('2d');
    dCtx.clearRect(0, 0, 128, 64);
    dCtx.fillStyle = '#7ce0ff';
    dCtx.font = 'bold 34px monospace';
    dCtx.textAlign = 'center';
    dCtx.textBaseline = 'middle';
    dCtx.fillText('20°C', 64, 34);
    this._acDispTex = this._finishTex(dispC, { srgb: true, clamp: true });
    this._acDispMat = this._trackMat(new THREE.MeshBasicMaterial({
      map: this._acDispTex,
      transparent: true,
      opacity: 0.92,
      toneMapped: false,
    }));
    const dispMesh = new THREE.Mesh(this._trackGeo(new THREE.PlaneGeometry(0.14, 0.068)), this._acDispMat);
    dispMesh.rotation.y = -Math.PI / 2;
    dispMesh.position.set(-0.125, -0.01, -0.26);
    dispMesh.userData.interactable = 'ac';
    acGroup.add(dispMesh);
    this.acDisplayMesh = dispMesh;

    this.wallGroups.right.add(acGroup);
    this.interactables.push(chassis, dispMesh);
  }

  _buildBedroomDoor() {
    const doorGroup = new THREE.Group();
    doorGroup.position.set(-3.04, 0, 1.32);

    const doorLeafMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x121418,
      roughness: 0.56,
      metalness: 0.28,
      envMapIntensity: 0.35,
    }));
    const metalMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xaab2bd,
      roughness: 0.24,
      metalness: 0.92,
      envMapIntensity: 0.95,
    }));
    const glowMat = this._trackMat(new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xffd7a4).multiplyScalar(1.25),
      toneMapped: false,
    }));

    const frame = new THREE.Mesh(
      this._trackGeo(mergeStaticGeos([
        makeTransformedBox(0.08, 2.34, 0.07, 0.02, 1.17, -0.49),
        makeTransformedBox(0.08, 2.34, 0.07, 0.02, 1.17, 0.49),
        makeTransformedBox(0.08, 0.07, 1.05, 0.02, 2.34, 0),
        makeTransformedBox(0.12, 0.025, 1.06, 0.03, 0.0125, 0),
      ])),
      this._sharedTrimMat,
    );
    doorGroup.add(frame);

    const slab = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.055, 2.28, 0.92)), doorLeafMat);
    slab.position.set(0.01, 1.15, 0);
    slab.userData.interactable = 'door_bedroom';
    doorGroup.add(slab);

    const handle = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.045, 0.36, 0.022)), metalMat);
    handle.position.set(0.055, 1.06, -0.32);
    doorGroup.add(handle);

    // Subtle warm crack of light from Bedroom
    const seam = new THREE.Mesh(
      this._trackGeo(mergeStaticGeos([
        makeTransformedBox(0.018, 0.014, 0.90, 0.045, 0.028, 0),
        makeTransformedBox(0.016, 2.24, 0.014, 0.045, 1.15, -0.46),
      ])),
      glowMat,
    );
    doorGroup.add(seam);

    const hit = new THREE.Mesh(
      this._trackGeo(new THREE.BoxGeometry(0.28, 2.45, 1.16)),
      this._trackMat(new THREE.MeshBasicMaterial({ visible: false })),
    );
    hit.position.set(0.10, 1.22, 0);
    hit.userData.interactable = 'door_bedroom';
    doorGroup.add(hit);

    this.wallGroups.left.add(doorGroup);
    this.interactables.push(slab, hit);
  }

  _buildDesksAndRGB() {
    const woodMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.woodPBR.map,
      normalMap: this.woodPBR.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: this.woodPBR.roughnessMap,
      roughness: 0.72,
      metalness: 0.04,
      envMapIntensity: 0.56,
    }));

    // Solid 2.0m main desk (x: -1.15..+0.85, z: -2.08..-1.28, top y=0.75)
    // + Secondary L-shaped desk return (x: +0.85..+1.57, z: -1.68..-0.06, top y=0.75)
    const topsGeo = this._trackGeo(mergeStaticGeos([
      makeTransformedBox(2.00, 0.055, 0.80, -0.15, 0.7225, -1.68),
      makeTransformedBox(0.72, 0.055, 1.62, 1.21, 0.7225, -0.87),
    ]));
    const deskTop = new THREE.Mesh(topsGeo, woodMat);
    deskTop.castShadow = true;
    deskTop.receiveShadow = true;
    deskTop.userData.interactable = 'work_desk';
    this.group.add(deskTop);

    // Matte black powder-coated steel frames for both desks
    const frameMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x131519,
      roughness: 0.42,
      metalness: 0.68,
      envMapIntensity: 0.48,
    }));
    const frameGeo = this._trackGeo(mergeStaticGeos([
      // Left U-leg of main 2m desk
      makeTransformedBox(0.05, 0.695, 0.05, -1.04, 0.3475, -1.98),
      makeTransformedBox(0.05, 0.695, 0.05, -1.04, 0.3475, -1.38),
      makeTransformedBox(0.05, 0.045, 0.66, -1.04, 0.0225, -1.68),
      // Corner inner leg supporting L junction
      makeTransformedBox(0.05, 0.695, 0.05, 0.80, 0.3475, -1.98),
      makeTransformedBox(0.05, 0.695, 0.05, 1.48, 0.3475, -1.62),
      // End U-leg of L-desk
      makeTransformedBox(0.05, 0.695, 0.05, 0.94, 0.3475, -0.14),
      makeTransformedBox(0.05, 0.695, 0.05, 1.48, 0.3475, -0.14),
      makeTransformedBox(0.60, 0.045, 0.05, 1.21, 0.0225, -0.14),
      // Cable modesty crossbar under main desk
      makeTransformedBox(1.80, 0.14, 0.028, -0.12, 0.59, -1.98),
      makeTransformedBox(0.028, 0.045, 1.42, 1.48, 0.665, -0.88),
    ]));
    const deskFrame = new THREE.Mesh(frameGeo, frameMat);
    deskFrame.castShadow = false;
    deskFrame.receiveShadow = true;
    this.group.add(deskFrame);

    // RGB LED strip behind 2m main desk + outer edge of L-desk
    const rgbMat = this._trackMat(new THREE.MeshBasicMaterial({
      color: new THREE.Color(0x46b8ff).multiplyScalar(1.55),
      toneMapped: false,
    }));
    this._rgbMats.push(rgbMat);
    const rgbStripGeo = this._trackGeo(mergeStaticGeos([
      makeTransformedBox(1.98, 0.018, 0.018, -0.15, 0.725, -2.092),
      makeTransformedBox(0.018, 0.018, 1.60, 1.582, 0.725, -0.87),
    ]));
    this.group.add(new THREE.Mesh(rgbStripGeo, rgbMat));

    // Soft additive wall/floor RGB ambient glow behind desk
    const glowCan = document.createElement('canvas');
    glowCan.width = 128;
    glowCan.height = 64;
    const gCtx = glowCan.getContext('2d');
    const gg = gCtx.createRadialGradient(64, 32, 4, 64, 32, 58);
    gg.addColorStop(0, 'rgba(255,255,255,0.42)');
    gg.addColorStop(0.55, 'rgba(255,255,255,0.14)');
    gg.addColorStop(1, 'rgba(255,255,255,0)');
    gCtx.fillStyle = gg;
    gCtx.fillRect(0, 0, 128, 64);
    const glowTex = this._finishTex(glowCan, { srgb: true, clamp: true });
    this._rgbWashMat = this._trackMat(new THREE.MeshBasicMaterial({
      map: glowTex,
      color: 0x46b8ff,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    const rgbWash = new THREE.Mesh(this._trackGeo(new THREE.PlaneGeometry(2.8, 1.2)), this._rgbWashMat);
    rgbWash.position.set(-0.15, 0.56, -2.14);
    this.group.add(rgbWash);

    // Single unshadowed RGB bounce PointLight behind desk
    this.rgbBounceLight = new THREE.PointLight(0x46b8ff, 0.72, 4.2, 1.8);
    this.rgbBounceLight.position.set(-0.10, 0.92, -2.02);
    this.group.add(this.rgbBounceLight);

    // Hitbox for clicking the desk to work
    const deskHit = new THREE.Mesh(
      this._trackGeo(new THREE.BoxGeometry(2.05, 0.92, 0.95)),
      this._trackMat(new THREE.MeshBasicMaterial({ visible: false })),
    );
    deskHit.position.set(-0.15, 0.96, -1.68);
    deskHit.userData.interactable = 'work_desk';
    this.group.add(deskHit);
    this.interactables.push(deskTop, deskHit);
  }

  _buildWorkstationHardware() {
    const metalMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x16181e,
      roughness: 0.34,
      metalness: 0.78,
      envMapIntensity: 0.65,
    }));
    const glassMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xcbe0f8,
      transparent: true,
      opacity: 0.22,
      roughness: 0.06,
      metalness: 0.22,
      depthWrite: false,
      envMapIntensity: 1.0,
    }));

    // === 1. Dual Monitors on Articulated Arm ===
    const monGroup = new THREE.Group();
    const mountParts = [
      // Desk clamp + main vertical pole
      makeTransformedBox(0.08, 0.07, 0.09, -0.16, 0.77, -2.02),
      makeTransformedCyl(0.018, 0.018, 0.44, 10, -0.16, 0.97, -2.00),
      // Articulated left arm -> Monitor 1 (27" main editing) — tucked cleanly behind bezel
      makeTransformedBox(0.026, 0.030, 0.20, -0.24, 1.15, -1.94, 0, 0.56, 0),
      makeTransformedCyl(0.020, 0.020, 0.036, 8, -0.32, 1.15, -1.87),
      // Monitor 1 bezel
      makeTransformedBox(0.62, 0.355, 0.022, -0.34, 1.15, -1.78),
      // Articulated right arm -> Monitor 2 (24" illustration/3D) — tucked cleanly behind bezel
      makeTransformedBox(0.026, 0.030, 0.30, 0.00, 1.14, -1.91, 0, -0.82, 0),
      makeTransformedCyl(0.020, 0.020, 0.036, 8, 0.16, 1.14, -1.81),
      // Monitor 2 bezel angled toward user
      makeTransformedBox(0.50, 0.295, 0.022, 0.23, 1.14, -1.70, 0, -0.36, 0),
      // Laptop articulated arm on left side
      makeTransformedBox(0.07, 0.06, 0.08, -0.96, 0.77, -1.96),
      makeTransformedCyl(0.015, 0.015, 0.26, 10, -0.96, 0.89, -1.95),
      makeTransformedBox(0.024, 0.024, 0.26, -0.90, 0.96, -1.83, 0, -0.44, 0),
      // Laptop tray + chassis base
      makeTransformedBox(0.32, 0.016, 0.23, -0.82, 0.97, -1.70, 0.12, 0.42, 0),
      makeTransformedBox(0.31, 0.012, 0.21, -0.82, 0.985, -1.70, 0.12, 0.42, 0),
      // Laptop screen lid (seated cleanly on hinge)
      makeTransformedBox(0.31, 0.205, 0.008, -0.865, 1.064, -1.785, -0.18, 0.42, 0),
    ];
    const hwMesh = new THREE.Mesh(this._trackGeo(mergeStaticGeos(mountParts)), metalMat);
    hwMesh.castShadow = false;
    hwMesh.userData.interactable = 'work_desk';
    monGroup.add(hwMesh);

    // Procedural monitor screens (editing + illustration + laptop)
    const makeScreen = (tex, w, h, x, y, z, rx, ry) => {
      const mat = this._trackMat(new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
      this._monitorScreenMats.push(mat);
      const mesh = new THREE.Mesh(this._trackGeo(new THREE.PlaneGeometry(w, h)), mat);
      mesh.position.set(x, y, z);
      mesh.rotation.set(rx, ry, 0);
      mesh.userData.interactable = 'work_desk';
      monGroup.add(mesh);
      return mesh;
    };
    const m1 = makeScreen(this._createMonitorTexture('editing'), 0.59, 0.325, -0.34, 1.15, -1.766, 0, 0);
    const m2 = makeScreen(this._createMonitorTexture('illustration'), 0.47, 0.268, 0.224, 1.14, -1.686, 0, -0.36);
    const ml = makeScreen(this._createMonitorTexture('laptop'), 0.292, 0.184, -0.862, 1.064, -1.778, -0.18, 0.42);
    this.interactables.push(hwMesh, m1, m2, ml);

    this.group.add(monGroup);

    // === 2. Aquarium-Style Glass PC Case ("Gabinete Aquário") with RGB ===
    const pcGroup = new THREE.Group();
    pcGroup.position.set(0.64, 0.75, -1.74);
    pcGroup.rotation.y = -0.24;

    const pcParts = [
      // Bottom, top, rear, right metal walls (open front + left for true aquarium glass view!)
      makeTransformedBox(0.24, 0.025, 0.42, 0, 0.0125, 0),
      makeTransformedBox(0.24, 0.022, 0.42, 0, 0.429, 0),
      makeTransformedBox(0.24, 0.40, 0.022, 0, 0.22, -0.199),
      makeTransformedBox(0.028, 0.40, 0.42, 0.106, 0.22, 0),
      // Motherboard + PSU shroud
      makeTransformedBox(0.016, 0.30, 0.28, 0.068, 0.24, -0.02),
      // Beefy dual-fan GPU horizontally mounted
      makeTransformedBox(0.115, 0.044, 0.275, 0.008, 0.165, -0.015),
      // AIO pump block on CPU
      makeTransformedBox(0.056, 0.062, 0.062, 0.036, 0.285, -0.03),
      // Feet
      makeTransformedCyl(0.018, 0.018, 0.016, 8, -0.085, 0.004, 0.16),
      makeTransformedCyl(0.018, 0.018, 0.016, 8, 0.085, 0.004, 0.16),
      makeTransformedCyl(0.018, 0.018, 0.016, 8, -0.085, 0.004, -0.16),
      makeTransformedCyl(0.018, 0.018, 0.016, 8, 0.085, 0.004, -0.16),
    ];
    const pcChassis = new THREE.Mesh(this._trackGeo(mergeStaticGeos(pcParts)), metalMat);
    pcChassis.castShadow = false;
    pcGroup.add(pcChassis);

    // Clear cornerless front + left aquarium tempered glass panels
    const pcGlass = new THREE.Mesh(
      this._trackGeo(mergeStaticGeos([
        makeTransformedBox(0.212, 0.395, 0.006, -0.014, 0.22, 0.206),
        makeTransformedBox(0.006, 0.395, 0.408, -0.117, 0.22, 0),
      ])),
      glassMat,
    );
    pcGroup.add(pcGlass);

    // Animated RGB fan rings (3 side + 2 bottom + AIO ring + GPU LED bar)
    const fanRingMat = this._trackMat(new THREE.MeshBasicMaterial({
      color: new THREE.Color(0x5ac8ff).multiplyScalar(1.8),
      toneMapped: false,
    }));
    this._fanRingMats.push(fanRingMat);

    const makeRing = (r, x, y, z, rx, ry) => {
      const g = new THREE.TorusGeometry(r, 0.006, 6, 16);
      if (rx) g.rotateX(rx);
      if (ry) g.rotateY(ry);
      g.translate(x, y, z);
      return g;
    };
    const fanGeos = [
      // 3 vertical side intake fans
      makeRing(0.044, 0.072, 0.11, 0.125, 0, Math.PI / 2),
      makeRing(0.044, 0.072, 0.22, 0.125, 0, Math.PI / 2),
      makeRing(0.044, 0.072, 0.33, 0.125, 0, Math.PI / 2),
      // 2 bottom fans
      makeRing(0.044, -0.015, 0.032, 0.06, Math.PI / 2, 0),
      makeRing(0.044, -0.015, 0.032, -0.065, Math.PI / 2, 0),
      // AIO pump ring + GPU RGB bar
      makeRing(0.022, 0.005, 0.285, -0.03, 0, Math.PI / 2),
      makeTransformedBox(0.012, 0.012, 0.255, -0.052, 0.165, -0.015),
    ];
    pcGroup.add(new THREE.Mesh(this._trackGeo(mergeStaticGeos(fanGeos)), fanRingMat));

    this.group.add(pcGroup);
  }

  _buildPeripherals() {
    // Large matte charcoal desk mat
    const matCloth = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x16181c,
      roughness: 0.92,
      metalness: 0.02,
      envMapIntensity: 0.15,
    }));
    const deskMat = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.84, 0.005, 0.34)), matCloth);
    deskMat.position.set(-0.14, 0.7525, -1.48);
    deskMat.receiveShadow = true;
    this.group.add(deskMat);

    const periphMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x1b1e25,
      roughness: 0.38,
      metalness: 0.45,
      envMapIntensity: 0.45,
    }));

    // Wireless RGB Keyboard (compact 75% mechanical with keycap grid + RGB underglow rim)
    const kbBody = new THREE.Mesh(
      this._trackGeo(mergeStaticGeos([
        makeTransformedBox(0.34, 0.018, 0.125, -0.30, 0.764, -1.48, 0.06, 0, 0),
        makeTransformedBox(0.315, 0.011, 0.10, -0.30, 0.774, -1.48, 0.06, 0, 0),
      ])),
      periphMat,
    );
    this.group.add(kbBody);

    // Subtle RGB underglow rim beneath keycap plate
    this._kbRgbMat = this._trackMat(new THREE.MeshBasicMaterial({
      color: new THREE.Color(0x6ab4ff).multiplyScalar(1.3),
      toneMapped: false,
    }));
    this._rgbMats.push(this._kbRgbMat);
    const kbGlow = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.332, 0.004, 0.118)), this._kbRgbMat);
    kbGlow.position.set(-0.30, 0.769, -1.48);
    kbGlow.rotation.x = 0.06;
    this.group.add(kbGlow);

    // Procedural matte dark keycap-grid CanvasTexture with crisp backlit row gaps
    const kc = document.createElement('canvas');
    kc.width = 256;
    kc.height = 128;
    const kctx = kc.getContext('2d');
    const kgrad = kctx.createLinearGradient(0, 0, 256, 0);
    kgrad.addColorStop(0, '#38b6ff');
    kgrad.addColorStop(0.5, '#7e6bff');
    kgrad.addColorStop(1, '#3bd4c2');
    kctx.fillStyle = kgrad;
    kctx.fillRect(0, 0, 256, 128);
    kctx.fillStyle = '#15181f';
    const rows = 5;
    const cols = 15;
    const padX = 6;
    const padY = 8;
    const cellW = (256 - padX * 2) / cols;
    const cellH = (128 - padY * 2) / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (r === 4 && c >= 4 && c <= 9) {
          if (c === 4) kctx.fillRect(padX + c * cellW + 2, padY + r * cellH + 2, cellW * 6 - 4, cellH - 4);
          continue;
        }
        kctx.fillRect(padX + c * cellW + 1.8, padY + r * cellH + 1.8, cellW - 3.6, cellH - 3.6);
      }
    }
    const keyTex = this._finishTex(kc, { srgb: true, clamp: true });
    const keyMat = this._trackMat(new THREE.MeshBasicMaterial({ map: keyTex, toneMapped: false }));
    const keyPlate = new THREE.Mesh(this._trackGeo(new THREE.PlaneGeometry(0.308, 0.096)), keyMat);
    keyPlate.rotation.x = -Math.PI / 2 + 0.06;
    keyPlate.position.set(-0.30, 0.781, -1.48);
    this.group.add(keyPlate);

    // Wireless Mouse (animated gently while working)
    const mouseGeo = this._trackGeo(new THREE.CapsuleGeometry(0.026, 0.044, 4, 10));
    mouseGeo.rotateX(Math.PI / 2);
    mouseGeo.scale(1.08, 0.62, 1.0);
    this.wirelessMouse = new THREE.Mesh(mouseGeo, periphMat);
    this.wirelessMouse.position.copy(this._mouseBasePos);
    this.group.add(this.wirelessMouse);

    // Wireless Over-Ear Headphones resting on minimalist stand clear of laptop screen
    const hpStand = new THREE.Mesh(
      this._trackGeo(mergeStaticGeos([
        makeTransformedCyl(0.052, 0.056, 0.014, 14, -1.05, 0.757, -1.52),
        makeTransformedCyl(0.009, 0.009, 0.25, 8, -1.05, 0.885, -1.52),
        makeTransformedBox(0.045, 0.016, 0.045, -1.05, 1.01, -1.52),
      ])),
      this._sharedTrimMat,
    );
    this.group.add(hpStand);

    const hpMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x1e2128,
      roughness: 0.34,
      metalness: 0.55,
      envMapIntensity: 0.68,
    }));
    const hpGroup = new THREE.Group();
    hpGroup.position.set(-1.05, 0.96, -1.52);
    const band = new THREE.TorusGeometry(0.088, 0.010, 6, 18, Math.PI * 1.05);
    band.rotateZ(-0.08);
    band.translate(0, -0.04, 0);
    const cupL = new THREE.CylinderGeometry(0.042, 0.042, 0.028, 12);
    cupL.rotateZ(Math.PI / 2);
    cupL.translate(-0.082, -0.068, 0);
    const cupR = new THREE.CylinderGeometry(0.042, 0.042, 0.028, 12);
    cupR.rotateZ(Math.PI / 2);
    cupR.translate(0.082, -0.068, 0);
    hpGroup.add(new THREE.Mesh(this._trackGeo(mergeStaticGeos([band, cupL, cupR])), hpMat));
    this.deskHeadphones = hpGroup;
    this.group.add(hpGroup);
  }

  _buildChairs() {
    // === 1. Stylish Chic Grey Ergonomic Office Chair (at main 2m desk) ===
    const greyChair = new THREE.Group();
    greyChair.position.set(-0.22, 0, -0.96);

    const greyFabric = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x7b828d,
      roughness: 0.84,
      metalness: 0.04,
      envMapIntensity: 0.32,
    }));
    const chromeBase = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x9fa7b2,
      roughness: 0.28,
      metalness: 0.86,
      envMapIntensity: 0.88,
    }));

    const baseLegs = [makeTransformedCyl(0.028, 0.028, 0.38, 10, 0, 0.24, 0)];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      baseLegs.push(makeTransformedBox(0.032, 0.026, 0.30, Math.sin(a) * 0.145, 0.062, Math.cos(a) * 0.145, 0, a, 0));
      baseLegs.push(makeTransformedCyl(0.024, 0.024, 0.026, 8, Math.sin(a) * 0.28, 0.024, Math.cos(a) * 0.28, 0, a, Math.PI / 2));
    }
    // T-armrest stems
    baseLegs.push(
      makeTransformedBox(0.026, 0.21, 0.034, -0.275, 0.54, 0.02),
      makeTransformedBox(0.026, 0.21, 0.034, 0.275, 0.54, 0.02),
      makeTransformedBox(0.056, 0.024, 0.23, -0.275, 0.645, -0.02),
      makeTransformedBox(0.056, 0.024, 0.23, 0.275, 0.645, -0.02),
      // Spine support behind backrest (positive Z since chair faces -Z!)
      makeTransformedBox(0.065, 0.42, 0.036, 0, 0.62, 0.24, -0.10, 0, 0),
    );
    const greyBaseMesh = new THREE.Mesh(this._trackGeo(mergeStaticGeos(baseLegs)), chromeBase);
    greyBaseMesh.castShadow = false;
    greyChair.add(greyBaseMesh);

    const greySoftParts = [
      // Seat cushion (top at y=0.46m!)
      makeTransformedBox(0.51, 0.072, 0.48, 0, 0.424, -0.02),
      // Sculpted ergonomic backrest + lumbar + floating headrest
      makeTransformedBox(0.46, 0.54, 0.052, 0, 0.78, 0.21, -0.09, 0, 0),
      makeTransformedBox(0.40, 0.12, 0.062, 0, 0.62, 0.19, -0.06, 0, 0),
      makeTransformedBox(0.28, 0.14, 0.052, 0, 1.15, 0.24, 0.08, 0, 0),
    ];
    const greySeatMesh = new THREE.Mesh(this._trackGeo(mergeStaticGeos(greySoftParts)), greyFabric);
    greySeatMesh.castShadow = true;
    greySeatMesh.receiveShadow = true;
    greyChair.add(greySeatMesh);

    this.officeChair = greyChair;
    this.group.add(greyChair);

    // === 2. White & Black Gaming Chair (at L-desk side station) ===
    const gamerChair = new THREE.Group();
    gamerChair.position.set(0.54, 0, -0.14);
    gamerChair.rotation.y = 2.05;

    const whiteLeather = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xe6e9ee,
      roughness: 0.42,
      metalness: 0.05,
      envMapIntensity: 0.45,
    }));
    const blackLeather = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x15171c,
      roughness: 0.52,
      metalness: 0.12,
      envMapIntensity: 0.35,
    }));

    const gBase = [makeTransformedCyl(0.028, 0.028, 0.39, 10, 0, 0.245, 0)];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      gBase.push(makeTransformedBox(0.036, 0.028, 0.31, Math.sin(a) * 0.15, 0.062, Math.cos(a) * 0.15, 0, a, 0));
      gBase.push(makeTransformedCyl(0.025, 0.025, 0.028, 8, Math.sin(a) * 0.29, 0.025, Math.cos(a) * 0.29, 0, a, Math.PI / 2));
    }
    // 4D armrests + side bolsters + lumbar & neck pillows + sleek rear racing spine (black!)
    gBase.push(
      makeTransformedBox(0.034, 0.24, 0.04, -0.28, 0.55, 0.02),
      makeTransformedBox(0.034, 0.24, 0.04, 0.28, 0.55, 0.02),
      makeTransformedBox(0.072, 0.026, 0.25, -0.28, 0.67, -0.02),
      makeTransformedBox(0.072, 0.026, 0.25, 0.28, 0.67, -0.02),
      // Side bucket wings on seat & backrest
      makeTransformedBox(0.068, 0.10, 0.49, -0.235, 0.455, -0.01, 0, 0, 0.18),
      makeTransformedBox(0.068, 0.10, 0.49, 0.235, 0.455, -0.01, 0, 0, -0.18),
      makeTransformedBox(0.085, 0.62, 0.095, -0.235, 0.84, 0.19, -0.11, 0.24, 0),
      makeTransformedBox(0.085, 0.62, 0.095, 0.235, 0.84, 0.19, -0.11, -0.24, 0),
      // Sleek rear racing spine accent bar (strictly on back side)
      makeTransformedBox(0.08, 0.72, 0.018, 0, 0.86, 0.262, -0.11, 0, 0),
      // Lumbar + headrest pillows (positioned cleanly on front side of backrest)
      makeTransformedBox(0.30, 0.12, 0.056, 0, 0.60, 0.155, -0.08, 0, 0),
      makeTransformedBox(0.24, 0.11, 0.052, 0, 1.15, 0.145, -0.04, 0, 0),
    );
    const gamerBlackMesh = new THREE.Mesh(this._trackGeo(mergeStaticGeos(gBase)), blackLeather);
    gamerBlackMesh.castShadow = false;
    gamerChair.add(gamerBlackMesh);

    const gWhite = [
      makeTransformedBox(0.42, 0.078, 0.49, 0, 0.43, -0.01),
      makeTransformedBox(0.42, 0.78, 0.065, 0, 0.87, 0.22, -0.11, 0, 0),
    ];
    const gamerWhiteMesh = new THREE.Mesh(this._trackGeo(mergeStaticGeos(gWhite)), whiteLeather);
    gamerWhiteMesh.castShadow = true;
    gamerWhiteMesh.receiveShadow = true;
    gamerChair.add(gamerWhiteMesh);

    this.gamingChair = gamerChair;
    this.group.add(gamerChair);
  }

  _buildRainParticles() {
    const count = 180;
    const pos = new Float32Array(count * 3);
    this.rainSpeeds = new Float32Array(count);
    const rand = makeSeededRand(9901);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (rand() - 0.5) * 4.8;
      pos[i * 3 + 1] = rand() * 3.1;
      pos[i * 3 + 2] = -2.85 - rand() * 0.55;
      this.rainSpeeds[i] = 3.2 + rand() * 1.9;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this._trackGeo(g);
    const m = this._trackMat(new THREE.PointsMaterial({
      color: 0xc2d8f2,
      size: 0.032,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    }));
    this.rainPoints = new THREE.Points(g, m);
    this.wallGroups.back.add(this.rainPoints);
  }

  setTimeOfDay(mode) {
    this.timeOfDay = mode === 'night' ? 'night' : mode === 'day' ? 'day' : 'dusk';
    if (this.windowViewMat) {
      this.windowViewMat.map = this.viewTextures[this.timeOfDay];
      this.windowViewMat.needsUpdate = true;
    }
  }

  setRainEnabled(enabled) {
    this.rainEnabled = Boolean(enabled);
    if (this.rainPoints) this.rainPoints.visible = this.rainEnabled && !this.curtainClosed;
  }

  setCloudyFactor(cloudy) {
    this.isCloudy = Boolean(cloudy);
  }

  setCurtainClosed(closed, instant = false) {
    this.curtainClosed = Boolean(closed);
    if (instant) {
      this._curtainBlend = this.curtainClosed ? 1.0 : 0.0;
      this._applyCurtainTransform();
    }
    if (this.rainPoints) this.rainPoints.visible = this.rainEnabled && !this.curtainClosed;
    return this.curtainClosed;
  }

  toggleCurtain(instant = false) {
    return this.setCurtainClosed(!this.curtainClosed, instant);
  }

  setAcEnabled(enabled, instant = false) {
    this.acEnabled = Boolean(enabled);
    if (instant) {
      this._acBlend = this.acEnabled ? 1.0 : 0.0;
      this._applyAcTransform();
    }
    return this.acEnabled;
  }

  toggleAc() {
    return this.setAcEnabled(!this.acEnabled);
  }

  setWorkingVisual(active) {
    this.isWorkingVisual = Boolean(active);
    if (this.deskHeadphones) this.deskHeadphones.visible = !this.isWorkingVisual;
    if (!this.isWorkingVisual && this.wirelessMouse) {
      this.wirelessMouse.position.copy(this._mouseBasePos);
    }
  }

  setMouseOffset(dx, dz) {
    if (!this.wirelessMouse) return;
    this.wirelessMouse.position.set(
      this._mouseBasePos.x + dx,
      this._mouseBasePos.y,
      this._mouseBasePos.z + dz,
    );
  }

  _applyCurtainTransform() {
    if (!this.curtainLeft || !this.curtainRight) return;
    const b = this._curtainBlend;
    // Open (0): gathered sleekly at window edges; Closed (1): full overlapping blackout seal at center
    const sx = 0.20 + 0.84 * b;
    const px = 2.04 - 0.94 * b;
    this.curtainLeft.scale.x = sx;
    this.curtainLeft.position.x = -px;
    this.curtainRight.scale.x = sx;
    this.curtainRight.position.x = px;
  }

  _applyAcTransform() {
    if (this.acLouver) {
      this.acLouver.rotation.z = -0.68 * this._acBlend;
    }
    if (this._acDispMat) {
      this._acDispMat.opacity = 0.08 + 0.88 * this._acBlend;
    }
  }

  clampWalkPoint(x, z) {
    let cx = Math.max(this.bounds.minX, Math.min(this.bounds.maxX, x));
    let cz = Math.max(this.bounds.minZ, Math.min(this.bounds.maxZ, z));

    const pushOut = (ob) => {
      if (cx > ob.minX && cx < ob.maxX && cz > ob.minZ && cz < ob.maxZ) {
        const dL = Math.abs(cx - ob.minX);
        const dR = Math.abs(ob.maxX - cx);
        const dF = Math.abs(ob.maxZ - cz);
        const m = Math.min(dL, dR, dF);
        if (m === dF) cz = ob.maxZ + 0.14;
        else if (m === dL) cx = ob.minX - 0.14;
        else cx = ob.maxX + 0.14;
      }
    };
    pushOut(this.deskMainObstacle);
    pushOut(this.deskLObstacle);
    pushOut(this.gamerChairObstacle);
    return { x: cx, z: cz };
  }

  getVisibleInteractables() {
    return this.interactables.filter((mesh) => {
      let cur = mesh;
      while (cur) {
        if (!cur.visible) return false;
        cur = cur.parent;
      }
      return true;
    });
  }

  update(elapsed, dt = 0.016, camera = null) {
    if (!this.group.visible) return;
    const safeDt = Math.min(dt, 0.05);

    // 360° cutaway walls & ceiling with hysteresis (never blocks camera orbit!)
    if (camera) {
      const cp = camera.position;
      if (this.wallGroups.back.visible && cp.z < -2.20) this.wallGroups.back.visible = false;
      else if (!this.wallGroups.back.visible && cp.z > -1.85) this.wallGroups.back.visible = true;

      if (this.wallGroups.left.visible && cp.x < -2.20) this.wallGroups.left.visible = false;
      else if (!this.wallGroups.left.visible && cp.x > -1.85) this.wallGroups.left.visible = true;

      if (this.wallGroups.right.visible && cp.x > 2.20) this.wallGroups.right.visible = false;
      else if (!this.wallGroups.right.visible && cp.x < 1.85) this.wallGroups.right.visible = true;

      if (this.wallGroups.ceiling.visible && cp.y > 2.75) this.wallGroups.ceiling.visible = false;
      else if (!this.wallGroups.ceiling.visible && cp.y < 2.55) this.wallGroups.ceiling.visible = true;
    }

    // Smooth curtain slide
    const targetCurtain = this.curtainClosed ? 1.0 : 0.0;
    if (Math.abs(targetCurtain - this._curtainBlend) > 0.002) {
      this._curtainBlend += (targetCurtain - this._curtainBlend) * (1 - Math.exp(-4.5 * safeDt));
      if (Math.abs(targetCurtain - this._curtainBlend) <= 0.004) this._curtainBlend = targetCurtain;
      this._applyCurtainTransform();
    }

    // Smooth AC louver & display
    const targetAc = this.acEnabled ? 1.0 : 0.0;
    if (Math.abs(targetAc - this._acBlend) > 0.002) {
      this._acBlend += (targetAc - this._acBlend) * (1 - Math.exp(-4.2 * safeDt));
      if (Math.abs(targetAc - this._acBlend) <= 0.004) this._acBlend = targetAc;
      this._applyAcTransform();
    }

    // Light modulation reacting to time of day, weather & blackout curtain
    const curtainOpenMul = 1.0 - 0.86 * this._curtainBlend;
    const cloudMul = (this.isCloudy || this.rainEnabled) ? 0.84 : 1.0;
    const todMul = this.timeOfDay === 'day' ? 1.38 : this.timeOfDay === 'night' ? 0.56 : 1.0;
    for (const wl of this._windowLights) {
      wl.light.intensity = wl.baseIntensity * todMul * cloudMul * curtainOpenMul;
    }
    if (this.windowFloorWashMat) {
      this.windowFloorWashMat.opacity = (this.timeOfDay === 'day' ? 0.85 : this.timeOfDay === 'night' ? 0.34 : 0.62) * cloudMul * curtainOpenMul;
    }

    // Subtle sophisticated RGB breathing (deep cyan <-> electric indigo <-> violet)
    const hueA = 0.56 + 0.14 * (0.5 + 0.5 * Math.sin(elapsed * 0.35));
    const hueB = 0.58 + 0.15 * (0.5 + 0.5 * Math.sin(elapsed * 0.35 + 0.9));
    this._rgbColorA.setHSL(hueA, 0.88, 0.62);
    this._rgbColorB.setHSL(hueB, 0.90, 0.64);
    const boost = 1.25 + 0.65 * this._curtainBlend + (this.isWorkingVisual ? 0.25 : 0);

    for (const m of this._rgbMats) {
      m.color.copy(this._rgbColorA).multiplyScalar(boost);
    }
    for (const m of this._fanRingMats) {
      m.color.copy(this._rgbColorB).multiplyScalar(boost * 1.15);
    }
    if (this._rgbWashMat) {
      this._rgbWashMat.color.copy(this._rgbColorA);
      this._rgbWashMat.opacity = 0.24 + 0.36 * this._curtainBlend;
    }
    if (this.rgbBounceLight) {
      this.rgbBounceLight.color.copy(this._rgbColorA);
      this.rgbBounceLight.intensity = 0.55 + 0.95 * this._curtainBlend;
    }
    for (const cm of this._coveGlowMats) {
      const cBoost = 1.05 + 0.45 * this._curtainBlend;
      cm.color.setRGB(1.0 * cBoost, 0.905 * cBoost, 0.776 * cBoost);
    }

    // Exterior rain particles only when visible & curtain open
    if (this.rainPoints && this.rainEnabled && !this.curtainClosed && this.wallGroups.back.visible && this.rainSpeeds) {
      const attr = this.rainPoints.geometry.getAttribute('position');
      const arr = attr.array;
      for (let i = 0; i < this.rainSpeeds.length; i++) {
        let y = arr[i * 3 + 1] - this.rainSpeeds[i] * safeDt;
        if (y < 0.08) y = 3.1;
        arr[i * 3 + 1] = y;
      }
      attr.needsUpdate = true;
    }
  }

  dispose() {
    this.envRT?.dispose();
    this.textures.forEach((t) => t.dispose());
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
  }
}
