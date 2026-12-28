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
    this._texLoader = new THREE.TextureLoader();
    this._trackedTextures = [];
    this._trackedMaterials = [];
    this.detailUniforms = {
      uDetailStrength: { value: 1.0 },
    };
  }

  setDetailTier(tier = 'max') {
    const val = tier === 'low' ? 0.0 : tier === 'high' ? 0.78 : 1.0;
    this.detailUniforms.uDetailStrength.value = val;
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
    const h = new Float32Array(size * size);
    const rCan = document.createElement('canvas');
    rCan.width = rCan.height = size;
    const ctx = rCan.getContext('2d');
    ctx.fillStyle = 'rgb(42,42,42)'; // ~0.16 base polished silver roughness
    ctx.fillRect(0, 0, size, size);
    h.fill(0.5);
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
      const yi = Math.floor(y) % size;
      const dv = (rand() - 0.5) * 0.25;
      for (let x = 0; x < size; x++) h[yi * size + x] += dv;
    }
    const nCan = this._heightToNormalCanvas(h, size, 0.9);
    const maps = {
      roughnessMap: this._finishTex(rCan, { repeat: [2, 2] }),
      normalMap: this._finishTex(nCan, { repeat: [3, 3] }),
    };
    this._maps.set('metal', maps);
    return maps;
  }

  getSkinPoreMaps() {
    if (this._maps.has('skinPore')) return this._maps.get('skinPore');
    const size = 256;
    const rand = this._rand(5501);
    const h = new Float32Array(size * size);
    for (let i = 0; i < h.length; i++) h[i] = 0.5 + (rand() - 0.5) * 0.08;
    // Subtle organic skin pores (cell pits) tiled cleanly via shader without bloating base albedo
    for (let k = 0; k < 2400; k++) {
      const cx = Math.floor(rand() * size);
      const cy = Math.floor(rand() * size);
      const rad = 1.0 + rand() * 1.8;
      const r2 = rad * rad;
      const depth = 0.18 + rand() * 0.16;
      const ir = Math.ceil(rad);
      for (let dy = -ir; dy <= ir; dy++) {
        for (let dx = -ir; dx <= ir; dx++) {
          const d2 = dx * dx + dy * dy;
          if (d2 > r2) continue;
          const x = (cx + dx + size) % size;
          const y = (cy + dy + size) % size;
          const w = 1.0 - d2 / r2;
          h[y * size + x] -= depth * w * w;
        }
      }
    }
    const nCan = this._heightToNormalCanvas(h, size, 1.35);
    const maps = {
      normalMap: this._finishTex(nCan, { repeat: [1, 1] }),
    };
    this._maps.set('skinPore', maps);
    return maps;
  }

  _loadCachedWebp(key, url, { srgb = false, repeat = false } = {}) {
    if (this._maps.has(key)) return this._maps.get(key);
    const tex = this._texLoader.load(url);
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    tex.flipY = false; // matches glTF embedded UV convention
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = this.maxAniso;
    this._trackedTextures.push(tex);
    this._maps.set(key, tex);
    return tex;
  }

  getSkinThicknessMap() {
    return this._loadCachedWebp('skinThickness', './assets/textures/avatar_skin_thickness.webp', { srgb: false, repeat: false });
  }

  getHairFlowMap() {
    return this._loadCachedWebp('hairFlow', './assets/textures/hair_flow_map.webp', { srgb: false, repeat: true });
  }

  /**
   * Injects a lightweight screen-space derivative tiling Detail Normal Map (256px)
   * on top of ANY base normalMap (even when mat.normalMap is already assigned!).
   */
  _injectDetailNormalHook(mat, detailTex, cacheKey, tileScale, strength) {
    if (!mat || !detailTex || mat.userData.__v5DetailKey === cacheKey) return;
    mat.userData.__v5DetailKey = cacheKey;
    const detailUni = this.detailUniforms.uDetailStrength;
    mat.customProgramCacheKey = () => cacheKey;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uV5DetailNormal = { value: detailTex };
      shader.uniforms.uV5DetailStrength = detailUni;
      shader.uniforms.uV5DetailScale = { value: tileScale };
      shader.uniforms.uV5DetailBase = { value: strength };

      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vV5Uv;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvV5Uv = uv;');

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec2 vV5Uv;
uniform sampler2D uV5DetailNormal;
uniform float uV5DetailStrength;
uniform float uV5DetailScale;
uniform float uV5DetailBase;
vec3 v5ApplyDetailNormal(vec3 n, vec3 pos, vec2 uv) {
  float s = uV5DetailBase * uV5DetailStrength;
  if (s <= 0.005) return n;
  vec3 dn = texture2D(uV5DetailNormal, uv * uV5DetailScale).xyz * 2.0 - 1.0;
  vec3 dp1 = dFdx(pos);
  vec3 dp2 = dFdy(pos);
  vec2 duv1 = dFdx(uv);
  vec2 duv2 = dFdy(uv);
  vec3 dp2perp = cross(dp2, n);
  vec3 dp1perp = cross(n, dp1);
  vec3 T = dp2perp * duv1.x + dp1perp * duv2.x;
  vec3 B = dp2perp * duv1.y + dp1perp * duv2.y;
  float invmax = inversesqrt(max(dot(T, T), dot(B, B)) + 1e-6);
  // Subtle fade at far screen distances to avoid shimmering
  float mipFade = 1.0 - smoothstep(0.015, 0.06, length(duv1) + length(duv2));
  vec2 dxy = dn.xy * (s * mipFade);
  return normalize(n + (T * dxy.x + B * dxy.y) * invmax);
}`
        )
        .replace(
          '#include <normal_fragment_maps>',
          '#include <normal_fragment_maps>\nnormal = v5ApplyDetailNormal(normal, -vViewPosition, vV5Uv);'
        );
    };
    mat.needsUpdate = true;
  }

  /**
   * Arcane-inspired skin enhancement:
   * - 256x256 tiling skin pore Detail Normal (distance-faded)
   * - Lightweight Wrap Diffuse + warm Fake SSS terminator weighted by baked Thickness Map
   */
  enhanceSkinMaterial(mesh) {
    if (!mesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const thicknessTex = this.getSkinThicknessMap();
    const poreTex = this.getSkinPoreMaps().normalMap;
    const detailUni = this.detailUniforms.uDetailStrength;

    for (const mat of mats) {
      if (!mat || !('roughness' in mat) || mat.userData.__v5Skin) continue;
      mat.userData.__v5Skin = true;
      this.optimizeTextureCaps(mat);
      mat.envMapIntensity = 0.44;
      if (mat.normalScale) mat.normalScale.set(0.62, 0.62);
      mat.customProgramCacheKey = () => 'skin_arcane_sss_v5';
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uThicknessMap = { value: thicknessTex };
        shader.uniforms.uSkinDetailNormal = { value: poreTex };
        shader.uniforms.uDetailStrength = detailUni;

        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec2 vV5Uv;')
          .replace('#include <uv_vertex>', '#include <uv_vertex>\nvV5Uv = uv;');

        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
varying vec2 vV5Uv;
uniform sampler2D uThicknessMap;
uniform sampler2D uSkinDetailNormal;
uniform float uDetailStrength;
vec3 v5SkinPoreNormal(vec3 n, vec3 pos, vec2 uv) {
  float s = 0.20 * uDetailStrength;
  if (s <= 0.005) return n;
  vec3 dn = texture2D(uSkinDetailNormal, uv * 22.0).xyz * 2.0 - 1.0;
  vec3 dp1 = dFdx(pos);
  vec3 dp2 = dFdy(pos);
  vec2 duv1 = dFdx(uv);
  vec2 duv2 = dFdy(uv);
  vec3 dp2perp = cross(dp2, n);
  vec3 dp1perp = cross(n, dp1);
  vec3 T = dp2perp * duv1.x + dp1perp * duv2.x;
  vec3 B = dp2perp * duv1.y + dp1perp * duv2.y;
  float invmax = inversesqrt(max(dot(T, T), dot(B, B)) + 1e-6);
  float mipFade = 1.0 - smoothstep(0.008, 0.04, length(duv1) + length(duv2));
  vec2 dxy = dn.xy * (s * mipFade);
  return normalize(n + (T * dxy.x + B * dxy.y) * invmax);
}`
          )
          .replace(
            '#include <normal_fragment_maps>',
            '#include <normal_fragment_maps>\nnormal = v5SkinPoreNormal(normal, -vViewPosition, vV5Uv);'
          )
          .replace(
            '#include <lights_fragment_end>',
            `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
  {
    float thick = texture2D(uThicknessMap, vV5Uv).r;
    vec3 sssTint = vec3(0.76, 0.36, 0.24);
    vec3 v5SssAcc = vec3(0.0);
    for (int i = 0; i < NUM_DIR_LIGHTS; i++) {
      vec3 lDir = directionalLights[i].direction;
      vec3 lCol = directionalLights[i].color;
      float ndl = dot(geometryNormal, lDir);
      // Soft Arcane terminator without sunburned cheek cast
      float wrap = clamp((ndl + 0.20) / 1.20, 0.0, 1.0) - clamp(ndl, 0.0, 1.0);
      float band = smoothstep(-0.22, 0.06, ndl) * (1.0 - smoothstep(0.06, 0.34, ndl));
      float back = pow(clamp(dot(geometryViewDir, -lDir), 0.0, 1.0), 3.0) * thick;
      v5SssAcc += lCol * (sssTint * (band * (0.015 + 0.045 * thick) + back * 0.16) + vec3(0.92, 0.87, 0.80) * (wrap * 0.04));
    }
    reflectedLight.directDiffuse += diffuseColor.rgb * v5SssAcc;
  }
#endif`
          );
      };
      mat.needsUpdate = true;
    }
  }

  /**
   * Kajiya-Kay dual-lobe anisotropic specular guided by wavy 2A/2B Hair Flow Map.
   * Uses smooth view-space vertical tangent (zero UV-seam blocky triangle facets!).
   */
  enhanceHairMaterial(mesh) {
    if (!mesh) return;
    const meshName = String(mesh.name || '').toLowerCase();
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const flowTex = this.getHairFlowMap();

    for (const mat of mats) {
      if (!mat) continue;
      this.optimizeTextureCaps(mat);
      const matName = String(mat.name || '').toLowerCase();

      // Soft feathered frontal hairline root cap: smooth alpha blending, zero depth-write seam
      if (meshName.includes('base_raiz') || matName.includes('raiz')) {
        mat.transparent = true;
        mat.depthWrite = false;
        mat.side = THREE.DoubleSide;
        mat.polygonOffset = true;
        mat.polygonOffsetFactor = -1;
        mat.polygonOffsetUnits = -1;
        mat.envMapIntensity = 0.12;
        mat.roughness = 0.92;
        mat.needsUpdate = true;
        continue;
      }

      if (!('roughness' in mat) || mat.userData.__v5Hair) continue;
      mat.userData.__v5Hair = true;
      mat.envMapIntensity = 0.09;
      mat.roughness = 0.92;
      if ('specularIntensity' in mat) mat.specularIntensity = 0.25;
      mat.customProgramCacheKey = () => 'hair_aniso_flow_v5d';
      const detailUni = this.detailUniforms.uDetailStrength;
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uHairFlowMap = { value: flowTex };
        shader.uniforms.uDetailStrength = detailUni;

        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec2 vV5Uv;\nvarying vec3 vV5UpView;')
          .replace('#include <uv_vertex>', '#include <uv_vertex>\nvV5Uv = uv;\nvV5UpView = normalize(mat3(viewMatrix) * vec3(0.0, 1.0, 0.0));');

        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
varying vec2 vV5Uv;
varying vec3 vV5UpView;
uniform sampler2D uHairFlowMap;
uniform float uDetailStrength;
float v5StrandSpec(vec3 T, vec3 V, vec3 L, float expVal) {
  vec3 H = normalize(L + V);
  float dotTH = dot(T, H);
  float sinTH = sqrt(max(0.0, 1.0 - dotTH * dotTH));
  float dirAtten = smoothstep(-0.85, 0.15, dotTH);
  return dirAtten * pow(sinTH, expVal);
}`
          )
          .replace(
            '#include <lights_fragment_end>',
            `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
  {
    vec3 flow = texture2D(uHairFlowMap, vV5Uv * vec2(1.8, 1.8)).rgb;
    float waveX = (flow.x - 0.5) * 0.42;
    float shift = (flow.z - 0.5) * 0.14;
    vec3 upProj = vV5UpView - geometryNormal * dot(vV5UpView, geometryNormal);
    vec3 baseT = (length(upProj) > 0.05) ? normalize(upProj) : normalize(cross(geometryNormal, vec3(1.0, 0.0, 0.0)) + vec3(0.0, 1e-4, 0.0));
    vec3 sideT = normalize(cross(geometryNormal, baseT) + vec3(1e-4, 0.0, 0.0));
    vec3 tFlow = normalize(baseT + sideT * waveX);
    vec3 t1 = normalize(tFlow + geometryNormal * (shift - 0.05));
    vec3 t2 = normalize(tFlow + geometryNormal * (shift + 0.11));
    vec3 specAcc = vec3(0.0);
    float anisoScale = 0.55 + 0.45 * uDetailStrength;
    for (int i = 0; i < NUM_DIR_LIGHTS; i++) {
      vec3 lDir = directionalLights[i].direction;
      vec3 lCol = directionalLights[i].color;
      float ndl = smoothstep(0.18, 0.70, dot(geometryNormal, lDir));
      float s1 = v5StrandSpec(t1, geometryViewDir, lDir, 68.0);
      float s2 = v5StrandSpec(t2, geometryViewDir, lDir, 22.0);
      specAcc += lCol * ndl * (vec3(0.75, 0.78, 0.85) * s1 * 0.014 + vec3(0.32, 0.20, 0.14) * s2 * 0.010);
    }
    reflectedLight.directSpecular += specAcc * anisoScale;
  }
#endif`
          );
      };
      mat.needsUpdate = true;
    }
  }

  /**
   * Living eyes upgrade: crisp neutral catchlight cornea shell (zero blue/milky glaze!) + rich dark iris.
   */
  enhanceEyeMaterials(baseGroup) {
    if (!baseGroup) return;
    baseGroup.traverse((obj) => {
      if (!obj.isMesh && !obj.isSkinnedMesh) return;
      const nm = String(obj.name || '').toLowerCase();
      if (nm.includes('avatar_cornea')) {
        const corneaMat = new THREE.MeshPhysicalMaterial({
          name: 'Mat_Cornea_Umida_V5',
          color: new THREE.Color(0x000000),
          transparent: true,
          opacity: 0.24,
          blending: THREE.AdditiveBlending,
          roughness: 0.015,
          metalness: 0.0,
          clearcoat: 0.55,
          clearcoatRoughness: 0.018,
          ior: 1.38,
          reflectivity: 1.0,
          envMapIntensity: 0.22,
          depthWrite: false,
          side: THREE.FrontSide,
        });
        obj.material = corneaMat;
        obj.castShadow = false;
        obj.receiveShadow = false;
        obj.renderOrder = 2;
        this._trackedMaterials.push(corneaMat);
      } else if (nm.includes('avatar_olhos')) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) {
          if (!mat) continue;
          this.optimizeTextureCaps(mat);
          mat.roughness = 0.18;
          mat.envMapIntensity = 0.45;
        }
      }
    });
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

  _upgradeToPhysicalFabric(mat, sheenColor = 0x5c6475, sheen = 0.48, sheenRoughness = 0.72) {
    if (mat.isMeshPhysicalMaterial) {
      mat.sheen = sheen;
      mat.sheenRoughness = sheenRoughness;
      mat.sheenColor = new THREE.Color(sheenColor);
      return mat;
    }
    const phys = new THREE.MeshPhysicalMaterial({
      name: mat.name,
      color: mat.color ? mat.color.clone() : new THREE.Color(0xffffff),
      map: mat.map || null,
      normalMap: mat.normalMap || null,
      normalScale: mat.normalScale ? mat.normalScale.clone() : new THREE.Vector2(1, 1),
      roughnessMap: mat.roughnessMap || null,
      roughness: mat.roughness ?? 0.88,
      metalnessMap: mat.metalnessMap || null,
      metalness: mat.metalness ?? 0.0,
      aoMap: mat.aoMap || null,
      aoMapIntensity: mat.aoMapIntensity ?? 1.0,
      emissive: mat.emissive ? mat.emissive.clone() : new THREE.Color(0x000000),
      emissiveMap: mat.emissiveMap || null,
      emissiveIntensity: mat.emissiveIntensity ?? 1.0,
      side: mat.side,
      transparent: mat.transparent,
      opacity: mat.opacity,
      alphaTest: mat.alphaTest,
      sheen,
      sheenRoughness,
      sheenColor: new THREE.Color(sheenColor),
    });
    this._trackedMaterials.push(phys);
    return phys;
  }

  /**
   * Enhance garment/accessory/scrunchie materials using shared procedural PBR maps,
   * fabric sheen, baked AO preservation, and tiling 256px Detail Normal hooks.
   */
  enhanceGarmentMaterial(mesh, itemMeta = null) {
    if (!mesh) return;
    const meshName = String(mesh.name || '').toLowerCase();
    const itemId = String(itemMeta?.id || '').toLowerCase();
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const isSatin = meshName.includes('xuxinha') || itemId === 'xuxinha_cetim' || /cetim|satin/i.test(itemMeta?.fabric || '');
    const isBakedFoldGarment = itemId === 'calca_carpenter' || itemId === 'calca_jeans_reta' || itemId === 'regata_ribana';

    const hasUv = Boolean(mesh.geometry?.attributes?.uv);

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
          sheenColor: new THREE.Color(0x7c879e),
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

      // Polished silver / steel jewelry & buckles (+ micro-scratch tiling detail normal!)
      const isMetalMat = metalVal > 0.65 || (metalStr && !fabricStr && !/couro|algod/i.test(matName));
      if (isMetalMat) {
        const mMaps = this.getMetalMaps();
        if (!mat.roughnessMap) {
          mat.roughnessMap = mMaps.roughnessMap;
          mat.roughness = 1.0; // roughnessMap controls 0.12..0.28 range
        } else {
          mat.roughness = Math.min(mat.roughness, 0.26);
        }
        mat.metalness = Math.max(metalVal, 0.92);
        mat.envMapIntensity = 1.75;
        if (hasUv) {
          this._injectDetailNormalHook(mat, mMaps.normalMap, 'detail_metal_v5', 8.0, 0.18);
        }
        return mat;
      }

      // Leather boots, sneakers, belts, watch strap, cuff (+ pebble tiling detail normal!)
      if (/couro|leather/i.test(fabricStr) || /couro|leather/i.test(matName)) {
        const lMaps = this.getLeatherMaps();
        if (!mat.normalMap) {
          mat.normalMap = lMaps.normalMap;
          mat.normalScale = new THREE.Vector2(0.36, 0.36);
        } else if (hasUv) {
          this._injectDetailNormalHook(mat, lMaps.normalMap, 'detail_leather_v5', 10.0, 0.24);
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

      // Matte cotton, jersey, ribbed knit, denim, twill (+ sheen on heavy dark fabrics + tiling weave!)
      if (/algod|ribana|jeans|sarja|tactel|malha|lona/i.test(fabricStr) || /camiseta|regata|calca|cueca|shorts|meia/i.test(itemId)) {
        const cMaps = this.getCottonMaps();
        const hadBakedAO = Boolean(mat.aoMap);
        if (!mat.normalMap) {
          mat.normalMap = cMaps.normalMap;
          mat.normalScale = new THREE.Vector2(0.14, 0.14);
        }
        if (!mat.roughnessMap) {
          mat.roughness = Math.max(0.86, Number(mat.roughness || 0.88));
        }
        if (hasUv && !mesh.geometry.attributes.uv1) {
          mesh.geometry.setAttribute('uv1', mesh.geometry.attributes.uv);
        }
        if (!hadBakedAO && hasUv) {
          mat.aoMap = cMaps.aoMap;
          mat.aoMapIntensity = 0.22;
        } else if (hadBakedAO) {
          mat.aoMapIntensity = isBakedFoldGarment ? 0.42 : 0.45;
        }

        // Enable grazing-angle Sheen on dark heavyweight garments for realistic rim silhouette
        const darkGarment = /regata_ribana|calca_carpenter|calca_jeans_reta|camiseta_reserva_chumbo|shorts_nike_preto|cueca_base/.test(itemId);
        let finalMat = mat;
        if (darkGarment) {
          const isDenim = itemId === 'calca_jeans_reta';
          finalMat = this._upgradeToPhysicalFabric(
            mat,
            isDenim ? 0x6c7a92 : itemId === 'camiseta_reserva_chumbo' ? 0x6c717a : 0x5c6475,
            isDenim ? 0.52 : 0.48,
            isDenim ? 0.68 : 0.74,
          );
          if (isBakedFoldGarment && finalMat.normalScale) {
            finalMat.normalScale.set(0.65, 0.65);
          }
        }
        finalMat.envMapIntensity = 0.48;
        // Inject 256px tiling cotton weave detail normal on top of base/baked fold normal map!
        if (hasUv) {
          this._injectDetailNormalHook(finalMat, cMaps.normalMap, 'detail_cotton_v5', 14.0, isBakedFoldGarment ? 0.22 : 0.16);
        }
        return finalMat;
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
