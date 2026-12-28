import * as THREE from 'three';

/**
 * Shared procedural PBR texture & lightweight PMREM environment library.
 * - Generates compact 256/512px textures ONCE and reuses them across all materials.
 * - Caps anisotropy at 4 for mobile GPU efficiency (Galaxy A34 60 FPS target).
 * - Provides fabric/satin/leather/metal/concrete PBR enhancement without extra network downloads.
 */
export class PBRMaterialLibrary {
  constructor(renderer = null) {
    this.renderer = renderer;
    this.maxAniso = Math.min(4, renderer?.capabilities?.getMaxAnisotropy?.() || 4);
    this._maps = new Map();
    this._envs = new Map();
    this._trackedTextures = [];
    this._trackedMaterials = [];
  }

  _rand(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  _finishTex(canvas, { srgb = false, repeat = [1, 1], clamp = false } = {}) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    tex.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = this.maxAniso;
    tex.needsUpdate = true;
    this._trackedTextures.push(tex);
    return tex;
  }

  _heightToNormalCanvas(heights, size, strength = 1.6) {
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
        const nx = -dx;
        const ny = -dy;
        const nz = 1.0;
        const inv = 1.0 / Math.hypot(nx, ny, nz);
        const i = (y * size + x) * 4;
        d[i] = Math.round((nx * inv * 0.5 + 0.5) * 255);
        d[i + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
        d[i + 2] = Math.round((nz * inv * 0.5 + 0.5) * 255);
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  getCottonMaps() {
    if (this._maps.has('cotton')) return this._maps.get('cotton');
    const size = 256;
    const rand = this._rand(1103);
    const h = new Float32Array(size * size);

    const rCan = document.createElement('canvas');
    rCan.width = rCan.height = size;
    const rCtx = rCan.getContext('2d');
    const rImg = rCtx.createImageData(size, size);

    const aoCan = document.createElement('canvas');
    aoCan.width = aoCan.height = size;
    const aoCtx = aoCan.getContext('2d');
    const aoImg = aoCtx.createImageData(size, size);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        // Subtle knit/jersey weave + micro seam ridges
        const warp = Math.sin(x * 0.92 + Math.sin(y * 0.16) * 0.4) * 0.5 + 0.5;
        const weft = Math.sin(y * 1.15) * 0.5 + 0.5;
        const grain = (rand() - 0.5) * 0.18;
        const fold = Math.sin(x * 0.049 + y * 0.025) * 0.12 + 0.5;
        const val = warp * 0.42 + weft * 0.36 + grain + 0.12;
        h[y * size + x] = val;

        // Matte cotton roughness 0.84..0.97
        const rv = Math.round((0.84 + 0.13 * Math.min(1, Math.max(0, 1 - val * 0.55))) * 255);
        // Subtle crease AO 0.82..1.0
        const av = Math.round((0.82 + 0.18 * Math.min(1, Math.max(0, fold * 0.8 + val * 0.25))) * 255);
        const i = (y * size + x) * 4;
        rImg.data[i] = rImg.data[i + 1] = rImg.data[i + 2] = rv;
        rImg.data[i + 3] = 255;
        aoImg.data[i] = aoImg.data[i + 1] = aoImg.data[i + 2] = av;
        aoImg.data[i + 3] = 255;
      }
    }
    rCtx.putImageData(rImg, 0, 0);
    aoCtx.putImageData(aoImg, 0, 0);

    const nCan = this._heightToNormalCanvas(h, size, 1.35);
    const maps = {
      normalMap: this._finishTex(nCan, { repeat: [12, 12] }),
      roughnessMap: this._finishTex(rCan, { repeat: [12, 12] }),
      aoMap: this._finishTex(aoCan, { repeat: [1, 1] }),
    };
    this._maps.set('cotton', maps);
    return maps;
  }

  getSatinMaps() {
    if (this._maps.has('satin')) return this._maps.get('satin');
    const size = 256;
    const rand = this._rand(2207);
    const h = new Float32Array(size * size);

    const rCan = document.createElement('canvas');
    rCan.width = rCan.height = size;
    const rCtx = rCan.getContext('2d');
    const rImg = rCtx.createImageData(size, size);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        // Fine diagonal satin twill + soft gather creases matching scrunchie photo
        const twill = Math.sin((x * 1.45 + y * 0.65)) * 0.22 + Math.sin(x * 2.9 - y * 0.4) * 0.08;
        const gather = Math.sin(x * 0.147 + Math.sin(y * 0.098) * 1.4) * 0.45
          + Math.cos(y * 0.196 - x * 0.074) * 0.22;
        const micro = (rand() - 0.5) * 0.06;
        const val = 0.5 + twill * 0.45 + gather * 0.35 + micro;
        h[y * size + x] = val;

        // Low satin roughness 0.18..0.34 (darker valleys slightly softer, crests sleek)
        const rv = Math.round((0.18 + 0.16 * Math.min(1, Math.max(0, 0.55 - gather * 0.35 + micro))) * 255);
        const i = (y * size + x) * 4;
        rImg.data[i] = rImg.data[i + 1] = rImg.data[i + 2] = rv;
        rImg.data[i + 3] = 255;
      }
    }
    rCtx.putImageData(rImg, 0, 0);
    const nCan = this._heightToNormalCanvas(h, size, 1.9);
    const maps = {
      normalMap: this._finishTex(nCan, { repeat: [2, 2] }),
      roughnessMap: this._finishTex(rCan, { repeat: [2, 2] }),
    };
    this._maps.set('satin', maps);
    return maps;
  }

  getLeatherMaps() {
    if (this._maps.has('leather')) return this._maps.get('leather');
    const size = 256;
    const rand = this._rand(3313);
    const h = new Float32Array(size * size);

    const rCan = document.createElement('canvas');
    rCan.width = rCan.height = size;
    const rCtx = rCan.getContext('2d');
    const rImg = rCtx.createImageData(size, size);

    // Pebble cells via fast tiled jittered dots
    for (let i = 0; i < h.length; i++) h[i] = 0.32 + rand() * 0.08;
    for (let k = 0; k < 1400; k++) {
      const cx = Math.floor(rand() * size);
      const cy = Math.floor(rand() * size);
      const rad = 2 + rand() * 3.2;
      const r2 = rad * rad;
      const amp = 0.35 + rand() * 0.30;
      const ir = Math.ceil(rad);
      for (let dy = -ir; dy <= ir; dy++) {
        for (let dx = -ir; dx <= ir; dx++) {
          const d2 = dx * dx + dy * dy;
          if (d2 > r2) continue;
          const x = (cx + dx + size) % size;
          const y = (cy + dy + size) % size;
          const w = 1.0 - d2 / r2;
          const idx = y * size + x;
          h[idx] = Math.max(h[idx], 0.3 + amp * Math.sqrt(w));
        }
      }
    }

    for (let i = 0; i < size * size; i++) {
      // Leather roughness 0.34..0.54 (creases matte, tops semi-gloss)
      const rv = Math.round((0.54 - Math.min(1, Math.max(0, h[i] - 0.3)) * 0.24) * 255);
      const o = i * 4;
      rImg.data[o] = rImg.data[o + 1] = rImg.data[o + 2] = rv;
      rImg.data[o + 3] = 255;
    }
    rCtx.putImageData(rImg, 0, 0);
    const nCan = this._heightToNormalCanvas(h, size, 1.5);
    const maps = {
      normalMap: this._finishTex(nCan, { repeat: [4, 4] }),
      roughnessMap: this._finishTex(rCan, { repeat: [4, 4] }),
    };
    this._maps.set('leather', maps);
    return maps;
  }

  getMetalMaps() {
    if (this._maps.has('metal')) return this._maps.get('metal');
    const size = 256;
    const rand = this._rand(4421);
    const rCan = document.createElement('canvas');
    rCan.width = rCan.height = size;
    const ctx = rCan.getContext('2d');
    ctx.fillStyle = 'rgb(42,42,42)'; // ~0.16 base polished silver roughness
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 420; i++) {
      const y = rand() * size;
      const a = 0.06 + rand() * 0.14;
      const v = Math.round((0.12 + rand() * 0.16) * 255);
      ctx.strokeStyle = `rgba(${v},${v},${v},${a})`;
      ctx.lineWidth = 0.8 + rand() * 1.1;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y + (rand() - 0.5) * 6);
      ctx.stroke();
    }
    const maps = {
      roughnessMap: this._finishTex(rCan, { repeat: [2, 2] }),
    };
    this._maps.set('metal', maps);
    return maps;
  }

  /**
   * Architectural concrete / travertine (wall) or burnt cement / basalt (floor) PBR set.
   */
  getConcreteMaps(variant = 'wall', repeat = [2, 1]) {
    const key = `concrete_${variant}_${repeat.join('x')}`;
    if (this._maps.has(key)) return this._maps.get(key);

    const isFloor = variant === 'floor';
    const size = 512;
    const rand = this._rand(isFloor ? 8819 : 7717);
    const h = new Float32Array(size * size);

    const aCan = document.createElement('canvas');
    aCan.width = aCan.height = size;
    const aCtx = aCan.getContext('2d');

    const rCan = document.createElement('canvas');
    rCan.width = rCan.height = size;
    const rCtx = rCan.getContext('2d');

    if (isFloor) {
      // Rick Owens honed basalt / burnt cement floor
      aCtx.fillStyle = '#52555a';
      aCtx.fillRect(0, 0, size, size);
      rCtx.fillStyle = 'rgb(88,88,88)'; // ~0.34 base
      rCtx.fillRect(0, 0, size, size);
    } else {
      // Bright brutalist travertine-concrete gallery walls
      aCtx.fillStyle = '#c4c0b8';
      aCtx.fillRect(0, 0, size, size);
      rCtx.fillStyle = 'rgb(220,220,220)'; // ~0.86 base
      rCtx.fillRect(0, 0, size, size);
    }

    // Soft trowel / mineral patches
    for (let i = 0; i < (isFloor ? 220 : 180); i++) {
      const cx = rand() * size;
      const cy = rand() * size;
      const rad = 22 + rand() * 88;
      const delta = (rand() - 0.5) * (isFloor ? 28 : 26);
      const base = isFloor ? 82 : 194;
      const v = Math.max(24, Math.min(240, Math.round(base + delta)));
      const g = aCtx.createRadialGradient(cx, cy, rad * 0.1, cx, cy, rad);
      g.addColorStop(0, `rgba(${v},${v - (isFloor ? 0 : 2)},${v - (isFloor ? -4 : 6)},0.22)`);
      g.addColorStop(1, `rgba(${v},${v},${v},0)`);
      aCtx.fillStyle = g;
      aCtx.beginPath();
      aCtx.arc(cx, cy, rad, 0, Math.PI * 2);
      aCtx.fill();

      const rv = isFloor ? Math.round(62 + rand() * 58) : Math.round(196 + rand() * 44);
      const rg = rCtx.createRadialGradient(cx, cy, rad * 0.1, cx, cy, rad);
      rg.addColorStop(0, `rgba(${rv},${rv},${rv},0.28)`);
      rg.addColorStop(1, `rgba(${rv},${rv},${rv},0)`);
      rCtx.fillStyle = rg;
      rCtx.beginPath();
      rCtx.arc(cx, cy, rad, 0, Math.PI * 2);
      rCtx.fill();
    }

    // Fine pores & formwork speckling
    for (let i = 0; i < 4200; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const sz = 1 + rand() * 2.2;
      const dark = rand() > 0.45;
      aCtx.fillStyle = dark
        ? `rgba(20,22,26,${isFloor ? 0.14 : 0.08})`
        : `rgba(245,244,240,${isFloor ? 0.08 : 0.12})`;
      aCtx.fillRect(x, y, sz, sz);
    }

    // Crisp brutalist slab joints (subtle shadow lines)
    aCtx.strokeStyle = isFloor ? 'rgba(18,20,24,0.34)' : 'rgba(72,70,66,0.22)';
    aCtx.lineWidth = isFloor ? 2.5 : 2;
    rCtx.strokeStyle = 'rgb(235,235,235)';
    rCtx.lineWidth = isFloor ? 3 : 2.5;
    if (isFloor) {
      for (const p of [0, 256]) {
        aCtx.beginPath(); aCtx.moveTo(p, 0); aCtx.lineTo(p, size); aCtx.stroke();
        aCtx.beginPath(); aCtx.moveTo(0, p); aCtx.lineTo(size, p); aCtx.stroke();
        rCtx.beginPath(); rCtx.moveTo(p, 0); rCtx.lineTo(p, size); rCtx.stroke();
        rCtx.beginPath(); rCtx.moveTo(0, p); rCtx.lineTo(size, p); rCtx.stroke();
      }
    } else {
      aCtx.strokeRect(1, 1, size - 2, size - 2);
      // Formwork tie holes
      for (const hx of [48, 256, 464]) {
        for (const hy of [110, 390]) {
          aCtx.fillStyle = 'rgba(75,72,68,0.28)';
          aCtx.beginPath(); aCtx.arc(hx, hy, 4.5, 0, Math.PI * 2); aCtx.fill();
        }
      }
      aCtx.beginPath(); aCtx.moveTo(0, 256); aCtx.lineTo(size, 256); aCtx.stroke();
    }

    // Build height buffer from albedo luminance for matching normal map
    const aData = aCtx.getImageData(0, 0, size, size).data;
    for (let i = 0; i < size * size; i++) {
      h[i] = aData[i * 4] / 255.0;
    }
    const nCan = this._heightToNormalCanvas(h, size, isFloor ? 1.8 : 2.3);

    const maps = {
      map: this._finishTex(aCan, { srgb: true, repeat }),
      normalMap: this._finishTex(nCan, { repeat }),
      roughnessMap: this._finishTex(rCan, { repeat }),
    };
    this._maps.set(key, maps);
    return maps;
  }

  /**
   * Baked ambient occlusion gradient for gallery walls (darkens floor/ceiling seams & side corners).
   */
  getCornerAOMap() {
    if (this._maps.has('cornerAO')) return this._maps.get('cornerAO');
    const size = 256;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);

    // Bottom floor seam AO
    const bot = ctx.createLinearGradient(0, size, 0, size * 0.72);
    bot.addColorStop(0, 'rgba(32,34,38,0.52)');
    bot.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = bot;
    ctx.fillRect(0, size * 0.72, size, size * 0.28);

    // Top ceiling seam AO
    const top = ctx.createLinearGradient(0, 0, 0, size * 0.22);
    top.addColorStop(0, 'rgba(42,44,48,0.34)');
    top.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = top;
    ctx.fillRect(0, 0, size, size * 0.22);

    // Side corners AO
    const lft = ctx.createLinearGradient(0, 0, size * 0.16, 0);
    lft.addColorStop(0, 'rgba(42,44,48,0.32)');
    lft.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = lft;
    ctx.fillRect(0, 0, size * 0.16, size);

    const rgt = ctx.createLinearGradient(size, 0, size * 0.84, 0);
    rgt.addColorStop(0, 'rgba(42,44,48,0.32)');
    rgt.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = rgt;
    ctx.fillRect(size * 0.84, 0, size * 0.16, size);

    const tex = this._finishTex(c, { clamp: true });
    this._maps.set('cornerAO', tex);
    return tex;
  }

  /**
   * Compact baked PMREM environment map (~256-512px cube equivalent) tailored for realistic
   * specular highlights on polished silver jewelry, satin scrunchie, glass vitrines, and honed stone.
   */
  buildStudioBrightEnv(renderer, mode = 'dark') {
    const r = renderer || this.renderer;
    if (!r) return null;
    if (this._envs.has(mode)) return this._envs.get(mode);

    const s = new THREE.Scene();
    const bgHex = mode === 'acervo' ? 0xcad0d8 : mode === 'fitting' ? 0x3b4048 : 0x040406;
    s.background = new THREE.Color(bgHex);
    s.add(new THREE.Mesh(
      new THREE.BoxGeometry(16, 16, 16),
      new THREE.MeshBasicMaterial({ color: bgHex, side: THREE.BackSide }),
    ));

    const addPanel = (colorHex, intensity, w, h, pos, target = [0, 1.3, 0]) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(colorHex).multiplyScalar(intensity),
          side: THREE.DoubleSide,
        }),
      );
      m.position.set(...pos);
      m.lookAt(...target);
      s.add(m);
    };

    if (mode === 'acervo') {
      // Bright architectural Rick Owens flagship skylight + side window + concrete bounce
      addPanel(0xf4f8fc, 5.2, 6.0, 5.5, [0.0, 7.2, -0.3], [0, 0, 0]);
      addPanel(0xfff5e8, 4.4, 4.5, 4.6, [7.2, 2.4, -1.6], [0, 1.2, -0.5]);
      addPanel(0xd4dde8, 2.0, 7.0, 4.2, [-7.2, 2.5, 0.0], [0, 1.2, 0]);
      addPanel(0xdde4ee, 2.1, 7.5, 4.0, [0.0, 2.2, 7.2], [0, 1.2, 0]);
      addPanel(0x5d5a54, 1.0, 12.0, 12.0, [0.0, -4.5, 0.0], [0, 1, 0]);
      // Crisp silver specular strips
      addPanel(0xffffff, 7.5, 0.9, 5.0, [-3.0, 3.8, 3.6]);
      addPanel(0xf0f6ff, 6.5, 0.8, 4.5, [3.2, 3.4, 3.8]);
    } else if (mode === 'fitting') {
      addPanel(0xffffff, 4.8, 4.8, 4.8, [-3.0, 3.6, 3.4]);
      addPanel(0xe6f0ff, 3.6, 4.2, 4.2, [3.6, 2.2, 2.8]);
      addPanel(0xffffff, 6.2, 1.6, 4.8, [2.2, 2.8, -3.4]);
      addPanel(0xdce8f8, 5.2, 1.6, 4.4, [-2.4, 2.6, -3.2]);
      addPanel(0xf5f7fa, 2.8, 5.0, 2.0, [0.0, 6.0, 0.8]);
      addPanel(0x50555d, 1.0, 10, 10, [0, -3.8, 0], [0, 1, 0]);
    } else {
      // Dark stage: deep obsidian base + focused bright strips (silvers gleam, floor stays moody!)
      addPanel(0xffe6d2, 4.4, 2.6, 3.4, [-3.0, 3.4, 3.4]);
      addPanel(0x6480b0, 1.25, 3.8, 3.4, [3.8, 1.9, 2.8]);
      addPanel(0xcde2ff, 5.8, 1.3, 4.0, [2.2, 2.8, -3.4]);
      addPanel(0xc4dcff, 4.8, 1.2, 3.6, [-2.4, 2.4, -3.2]);
      addPanel(0xe6f0ff, 2.6, 2.2, 0.8, [0.0, 5.4, 1.4], [0, 1.4, 0]);
    }

    const pmrem = new THREE.PMREMGenerator(r);
    const rt = pmrem.fromScene(s, 0.032);
    pmrem.dispose();
    this._envs.set(mode, rt);
    return rt;
  }

  /**
   * Ensure existing embedded GLB textures stay fast and crisp without excessive anisotropy.
   */
  optimizeTextureCaps(mat) {
    if (!mat) return;
    for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap']) {
      const tex = mat[k];
      if (!tex || !tex.isTexture) continue;
      if (tex.anisotropy > this.maxAniso) tex.anisotropy = this.maxAniso;
      tex.generateMipmaps = true;
    }
  }

  /**
   * Enhance garment/accessory/scrunchie materials using shared procedural PBR maps.
   */
  enhanceGarmentMaterial(mesh, itemMeta = null) {
    if (!mesh) return;
    const meshName = String(mesh.name || '').toLowerCase();
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const isSatin = meshName.includes('xuxinha') || itemMeta?.id === 'xuxinha_cetim' || /cetim|satin/i.test(itemMeta?.fabric || '');

    const outMats = mats.map((mat) => {
      if (!mat) return mat;
      this.optimizeTextureCaps(mat);
      const matName = String(mat.name || '').toLowerCase();

      // Satin scrunchie -> rich MeshPhysicalMaterial with sheen, clearcoat & twill normal/roughness
      if (isSatin || matName.includes('cetim') || matName.includes('satin')) {
        const sMaps = this.getSatinMaps();
        const satinMat = new THREE.MeshPhysicalMaterial({
          name: 'Mat_Xuxinha_Cetim_PBR',
          color: new THREE.Color(0x0d0f14),
          roughness: 0.95, // multiplied by roughnessMap (0.18..0.34)
          roughnessMap: sMaps.roughnessMap,
          normalMap: sMaps.normalMap,
          normalScale: new THREE.Vector2(0.55, 0.55),
          metalness: 0.05,
          sheen: 1.0,
          sheenRoughness: 0.24,
          sheenColor: new THREE.Color(0x6d778c),
          clearcoat: 0.18,
          clearcoatRoughness: 0.28,
          envMapIntensity: 1.65,
        });
        this._trackedMaterials.push(satinMat);
        return satinMat;
      }

      if (!('roughness' in mat)) return mat;

      const fabricStr = String(itemMeta?.fabric || '');
      const metalStr = String(itemMeta?.metal || '');
      const metalVal = Number(mat.metalness || 0);

      // Polished silver / steel jewelry & buckles
      const isMetalMat = metalVal > 0.65 || (metalStr && !fabricStr && !/couro|algod/i.test(matName));
      if (isMetalMat) {
        if (!mat.roughnessMap) {
          mat.roughnessMap = this.getMetalMaps().roughnessMap;
          mat.roughness = 1.0; // roughnessMap controls 0.12..0.28 range
        } else {
          mat.roughness = Math.min(mat.roughness, 0.26);
        }
        mat.metalness = Math.max(metalVal, 0.92);
        mat.envMapIntensity = 1.75;
        return mat;
      }

      // Leather boots, sneakers, belts, watch strap, cuff
      if (/couro|leather/i.test(fabricStr) || /couro|leather/i.test(matName)) {
        const lMaps = this.getLeatherMaps();
        if (!mat.normalMap) {
          mat.normalMap = lMaps.normalMap;
          mat.normalScale = new THREE.Vector2(0.36, 0.36);
        }
        if (!mat.roughnessMap) {
          mat.roughnessMap = lMaps.roughnessMap;
          mat.roughness = 1.0;
        } else {
          mat.roughness = Math.min(0.55, Math.max(0.34, mat.roughness));
        }
        mat.envMapIntensity = 0.92;
        return mat;
      }

      // Matte cotton, jersey, ribbed knit, denim, twill
      if (/algod|ribana|jeans|sarja|tactel|malha/i.test(fabricStr) || /camiseta|regata|calca|cueca|shorts|meia/i.test(itemMeta?.id || '')) {
        const cMaps = this.getCottonMaps();
        if (!mat.normalMap) {
          mat.normalMap = cMaps.normalMap;
          mat.normalScale = new THREE.Vector2(0.14, 0.14);
        }
        if (!mat.roughnessMap) {
          mat.roughness = Math.max(0.86, Number(mat.roughness || 0.88));
        }
        if (!mat.aoMap && mesh.geometry?.attributes?.uv) {
          if (!mesh.geometry.attributes.uv1 && mesh.geometry.attributes.uv) {
            // Three.js r152+ uses uv1 for aoMap; reuse buffer view without cloning vertex data!
            mesh.geometry.setAttribute('uv1', mesh.geometry.attributes.uv);
          }
          mat.aoMap = cMaps.aoMap;
          mat.aoMapIntensity = 0.22;
        }
        mat.envMapIntensity = 0.48;
      }

      return mat;
    });

    mesh.material = Array.isArray(mesh.material) ? outMats : outMats[0];
  }

  dispose() {
    this._trackedTextures.forEach((t) => t.dispose());
    this._trackedMaterials.forEach((m) => m.dispose());
    for (const env of this._envs.values()) env?.dispose();
    this._maps.clear();
    this._envs.clear();
    this._trackedTextures = [];
    this._trackedMaterials = [];
  }
}
