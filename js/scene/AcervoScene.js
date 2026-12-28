import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

/**
 * DarkAvatar V4.0 — Acervo (Boutique Minimalista Brutalista · Estética Rick Owens)
 * - 9.0m x 9.4m x 5.0m com paredes FrontSide voltadas para dentro (nunca tampam a câmera em órbita 360°).
 * - Concreto travertino claro PBR + piso em cimento queimado/basalto acetinado + AO baked nos cantos.
 * - Claraboia arquitetônica em caixotão (coffered skylight well) com aletas difusoras e céu natural (zero bloco/mancha).
 * - Janela real na parede direita (vão aberto de verdade) com esquadria preta, vista exterior e banho de luz no piso.
 * - Móveis no perímetro deixando o centro 100% livre para caminhar com fluidez.
 */
const RACK_ORDER = ['tronco', 'calcas', 'shorts', 'cintos'];
const RACK_SPACING = 0.62;
const RACK_X = -3.82;
const RACK_Z0 = -1.35;
const SHOE_IDS = ['bota_dr_martens', 'tenis_airforce1_branco'];
const ACC_IDS = [
  'anel_prego_ch',
  'anel_quadrado_prata',
  'pulseira_hematita',
  'munhequeira_punk',
  'relogio_redmi_watch',
  'corrente_grumet',
  'colar_perolas_vw',
];

export const ACERVO_POSITIONS = {
  spawn: { x: 0.0, z: 0.95 },
  exitDoor: { x: 4.44, z: 3.45 },
  exitWalk: { x: 3.45, z: 3.45 },
  statue: { x: 2.55, z: -2.55 },
  totem: { x: -2.85, z: -3.75 },
  sideboard: { x: 3.92, z: 1.15 },
  pool: { x: -0.15, z: -2.85 },
};

const ROOM = {
  minX: -4.5,
  maxX: 4.5,
  minZ: -4.4,
  maxZ: 5.0,
  H: 5.0,
};

export class AcervoScene {
  constructor(renderer, gltfLoader = null, pbrLib = null) {
    this.group = new THREE.Group();
    this.group.name = 'AcervoBoutique';
    this.group.visible = false;
    this.gltfLoader = gltfLoader;
    this.pbrLib = pbrLib;

    this.interactables = [];
    this.textures = [];
    this.geometries = [];
    this.materials = [];

    this.rackItems = [];
    this.rackOffset = 0;
    this.rackTarget = 0;
    this.rackMinOffset = 0;
    this.rackMaxOffset = 0;

    this.statueBuilt = false;
    this.initialized = false;
    this.bounds = { minX: -3.05, maxX: 3.15, minZ: -1.75, maxZ: 4.15 };

    this.envRT = pbrLib ? pbrLib.buildStudioBrightEnv(renderer, 'acervo') : this._buildFallbackEnv(renderer);
    this._build();
  }

  _t(t) { this.textures.push(t); return t; }
  _g(g) { this.geometries.push(g); return g; }
  _m(m) { this.materials.push(m); return m; }

  _buildFallbackEnv(renderer) {
    const s = new THREE.Scene();
    s.background = new THREE.Color(0xc8ced6);
    const sky = new THREE.Mesh(
      new THREE.PlaneGeometry(6, 6),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0xf4f8fc).multiplyScalar(4.8), side: THREE.DoubleSide }),
    );
    sky.rotation.x = Math.PI / 2;
    sky.position.set(0, 7, 0);
    s.add(sky);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const rt = pmrem.fromScene(s, 0.035);
    pmrem.dispose();
    return rt;
  }

  _seededRand(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  _makeSkylightSkyTex() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(140, 120, 14, 128, 128, 175);
    g.addColorStop(0.0, '#f8fbff');
    g.addColorStop(0.55, '#e2ebf5');
    g.addColorStop(1.0, '#c6d5e6');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);

    // Subtle soft overcast cloud wisps
    const rand = this._seededRand(515);
    for (let i = 0; i < 14; i++) {
      const cx = rand() * 256;
      const cy = rand() * 256;
      const r = 34 + rand() * 58;
      const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
      cg.addColorStop(0, 'rgba(255,255,255,0.28)');
      cg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    const t = this._t(new THREE.CanvasTexture(c));
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  _makeExteriorCourtyardTex() {
    const W = 512;
    const H = 384;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d');
    const rand = this._seededRand(9021);

    // Clear soft daylight sky gradient
    const sky = ctx.createLinearGradient(0, 0, 0, H * 0.66);
    sky.addColorStop(0.0, '#7ba4cf');
    sky.addColorStop(0.45, '#b2cce4');
    sky.addColorStop(0.85, '#dde7ef');
    sky.addColorStop(1.0, '#eef1ee');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H * 0.68);

    // Soft daylight clouds
    for (let i = 0; i < 16; i++) {
      const cx = rand() * W;
      const cy = H * (0.08 + rand() * 0.36);
      const cw = 55 + rand() * 115;
      const ch = 12 + rand() * 22;
      const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, cw * 0.5);
      g.addColorStop(0, 'rgba(255,255,255,0.48)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(cx, cy, cw, ch, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Minimalist brutalist distant skyline / sunlit limestone garden wall
    ctx.fillStyle = '#d3d0c8';
    ctx.fillRect(0, H * 0.58, W, H * 0.14);
    ctx.fillStyle = '#c4bfb5';
    ctx.fillRect(36, H * 0.44, 84, H * 0.28);
    ctx.fillRect(362, H * 0.47, 118, H * 0.25);

    // Soft organic architectural courtyard cypress / olive silhouettes
    const drawTree = (tx, baseY, w, h, col) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(tx, baseY - h * 0.52, w * 0.5, h * 0.52, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(42, 48, 38, 0.32)';
      ctx.fillRect(tx - 3, baseY - 22, 6, 26);
    };
    drawTree(152, H * 0.72, 26, 98, '#536252');
    drawTree(182, H * 0.73, 30, 116, '#485647');
    drawTree(228, H * 0.74, 62, 66, '#5c6b58');
    drawTree(318, H * 0.72, 24, 92, '#4f5e4d');
    drawTree(342, H * 0.73, 28, 108, '#465344');

    // Sunlit pale gravel courtyard terrace
    const ground = ctx.createLinearGradient(0, H * 0.70, 0, H);
    ground.addColorStop(0.0, '#c8c4bc');
    ground.addColorStop(0.45, '#b6b1a8');
    ground.addColorStop(1.0, '#8d8a83');
    ctx.fillStyle = ground;
    ctx.fillRect(0, H * 0.70, W, H * 0.30);

    // Fine architectural gravel lines
    ctx.strokeStyle = 'rgba(90, 86, 80, 0.14)';
    ctx.lineWidth = 1;
    for (let y = Math.round(H * 0.72); y < H; y += 10) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    const t = this._t(new THREE.CanvasTexture(c));
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }

  _makeWindowFloorWashTex() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 256, 256);

    const g = ctx.createLinearGradient(256, 128, 16, 128);
    g.addColorStop(0.0, 'rgba(255, 248, 232, 0.34)');
    g.addColorStop(0.45, 'rgba(236, 242, 250, 0.17)');
    g.addColorStop(1.0, 'rgba(230, 238, 248, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(16, 24, 240, 208);

    // Subtle soft mullion shadows echoing the real window frame
    ctx.fillStyle = 'rgba(20, 22, 26, 0.10)';
    ctx.fillRect(16, 88, 240, 8);
    ctx.fillRect(16, 160, 240, 8);

    const t = this._t(new THREE.CanvasTexture(c));
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  _leatherTex() {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const x = c.getContext('2d');
    const rand = this._seededRand(4242);
    x.fillStyle = '#161518';
    x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 3600; i++) {
      const v = 18 + rand() * 20;
      x.fillStyle = `rgba(${v},${v},${v + 2},0.42)`;
      x.fillRect(rand() * 256, rand() * 256, 1.5, 1.5);
    }
    x.strokeStyle = 'rgba(195,188,176,0.48)';
    x.lineWidth = 2;
    x.setLineDash([6, 5]);
    x.strokeRect(10, 10, 236, 236);
    const t = this._t(new THREE.CanvasTexture(c));
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }

  _rippleTex() {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const x = c.getContext('2d');
    const rand = this._seededRand(606);
    x.fillStyle = 'rgb(128,128,255)';
    x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 90; i++) {
      const cx = rand() * 256;
      const cy = rand() * 256;
      const r = 10 + rand() * 36;
      const g = x.createRadialGradient(cx, cy, r * 0.55, cx, cy, r);
      const dx = rand() > 0.5 ? 152 : 104;
      g.addColorStop(0, 'rgba(128,128,255,0)');
      g.addColorStop(0.7, `rgba(${dx},${dx},255,0.58)`);
      g.addColorStop(1, 'rgba(128,128,255,0)');
      x.fillStyle = g;
      x.beginPath();
      x.arc(cx, cy, r, 0, Math.PI * 2);
      x.fill();
    }
    const t = this._t(new THREE.CanvasTexture(c));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2.2, 1.5);
    return t;
  }

  _waterfallTex() {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 256;
    const x = c.getContext('2d');
    const rand = this._seededRand(717);
    x.fillStyle = 'rgba(190,214,234,0.22)';
    x.fillRect(0, 0, 128, 256);
    for (let i = 0; i < 80; i++) {
      const px = rand() * 128;
      const py = rand() * 256;
      const h = 24 + rand() * 64;
      const a = 0.22 + rand() * 0.48;
      x.fillStyle = `rgba(235,244,252,${a})`;
      x.fillRect(px, py, 1.5 + rand() * 2.2, h);
    }
    const t = this._t(new THREE.CanvasTexture(c));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1, 1.5);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  _wallPlane(w, h, mat, x, y, z, ry = 0, rx = 0) {
    const geo = this._g(new THREE.PlaneGeometry(w, h));
    if (geo.attributes.uv && !geo.attributes.uv1) {
      geo.setAttribute('uv1', geo.attributes.uv);
    }
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, 0);
    m.receiveShadow = true;
    this.group.add(m);
    return m;
  }

  _box(w, h, d, mat, x, y, z, { cast = true, receive = true, parent = this.group } = {}) {
    const m = new THREE.Mesh(this._g(new THREE.BoxGeometry(w, h, d)), mat);
    m.position.set(x, y, z);
    m.castShadow = cast;
    m.receiveShadow = receive;
    parent.add(m);
    return m;
  }

  _build() {
    const { minX, maxX, minZ, maxZ, H } = ROOM;
    const W = maxX - minX; // 9.0
    const D = maxZ - minZ; // 9.4
    const xc = (minX + maxX) / 2;
    const zc = (minZ + maxZ) / 2;

    const wallMaps = this.pbrLib ? this.pbrLib.getConcreteMaps('wall', [3.2, 1.7]) : null;
    const floorMaps = this.pbrLib ? this.pbrLib.getConcreteMaps('floor', [4.0, 4.2]) : null;
    const cornerAO = this.pbrLib ? this.pbrLib.getCornerAOMap() : null;
    const leatherMaps = this.pbrLib ? this.pbrLib.getLeatherMaps() : null;

    // Bright brutalist travertine-concrete gallery walls (FrontSide only — never occlude 360° camera!)
    const wallMat = this._m(new THREE.MeshStandardMaterial({
      color: wallMaps ? 0xe6e3dc : 0xc6c2ba,
      map: wallMaps?.map || null,
      normalMap: wallMaps?.normalMap || null,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: wallMaps?.roughnessMap || null,
      roughness: wallMaps ? 1.0 : 0.86,
      metalness: 0.03,
      aoMap: cornerAO || null,
      aoMapIntensity: 0.55,
      envMapIntensity: 0.72,
      side: THREE.FrontSide,
    }));

    // Honed basalt / burnt cement gallery floor (static PMREM reflections, zero heavy SSR!)
    const floorMat = this._m(new THREE.MeshStandardMaterial({
      color: floorMaps ? 0xb4b7bd : 0x56595f,
      map: floorMaps?.map || null,
      normalMap: floorMaps?.normalMap || null,
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughnessMap: floorMaps?.roughnessMap || null,
      roughness: floorMaps ? 1.0 : 0.34,
      metalness: 0.12,
      envMapIntensity: 1.08,
      side: THREE.FrontSide,
    }));

    const plasterMat = this._m(new THREE.MeshStandardMaterial({
      color: 0xe6e8ec,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.55,
      side: THREE.FrontSide,
    }));
    const ceilingMat = this._m(new THREE.MeshStandardMaterial({
      color: 0xd0cec8,
      roughness: 0.88,
      metalness: 0.02,
      envMapIntensity: 0.60,
      side: THREE.FrontSide,
    }));
    const blackMetal = this._m(new THREE.MeshStandardMaterial({
      color: 0x16181c,
      roughness: 0.36,
      metalness: 0.86,
      envMapIntensity: 1.15,
    }));
    const steel = this._m(new THREE.MeshStandardMaterial({
      color: 0xc8ced6,
      roughness: 0.22,
      metalness: 0.94,
      envMapIntensity: 1.65,
    }));
    const stoneTrim = this._m(new THREE.MeshStandardMaterial({
      color: 0x45474b,
      roughness: 0.70,
      metalness: 0.06,
      envMapIntensity: 0.80,
    }));
    this.blackMetal = blackMetal;

    // 1. Floor (FrontSide upward)
    const floor = new THREE.Mesh(this._g(new THREE.PlaneGeometry(W, D)), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(xc, 0, zc);
    floor.receiveShadow = true;
    this.group.add(floor);
    this.floor = floor;

    // 2. Back, Left, Front walls (all FrontSide facing INWARD — zero occlusion when orbiting!)
    this._wallPlane(W, H, wallMat, xc, H / 2, minZ, 0);              // Back (-Z, normal +Z)
    this._wallPlane(D, H, wallMat, minX, H / 2, zc, Math.PI / 2);    // Left (-X, normal +X)
    this._wallPlane(W, H, wallMat, xc, H / 2, maxZ, Math.PI);        // Front (+Z, normal -Z)

    // 3. Right wall (+X, normal -X) built around a REAL window opening: z∈[-3.2, -0.3], y∈[0.15, 4.15]
    const wZ0 = -3.2, wZ1 = -0.3, wY0 = 0.15, wY1 = 4.15;
    const winW = wZ1 - wZ0;
    const winH = wY1 - wY0;
    const winCz = (wZ0 + wZ1) / 2;
    const winCy = (wY0 + wY1) / 2;

    this._wallPlane(wZ0 - minZ, H, wallMat, maxX, H / 2, (minZ + wZ0) / 2, -Math.PI / 2);
    this._wallPlane(maxZ - wZ1, H, wallMat, maxX, H / 2, (wZ1 + maxZ) / 2, -Math.PI / 2);
    this._wallPlane(winW, H - wY1, wallMat, maxX, (wY1 + H) / 2, winCz, -Math.PI / 2);
    this._wallPlane(winW, wY0, wallMat, maxX, wY0 / 2, winCz, -Math.PI / 2);

    // Deep brutalist concrete reveal + sill around the real window opening
    const revD = 0.42;
    const revX = maxX + revD / 2;
    this._box(revD, 0.10, winW + 0.12, plasterMat, revX, wY0 - 0.04, winCz, { cast: false });
    this._box(revD, 0.12, winW + 0.12, plasterMat, revX, wY1 + 0.05, winCz, { cast: false });
    this._box(revD, winH + 0.04, 0.12, plasterMat, revX, winCy, wZ0 - 0.05, { cast: false });
    this._box(revD, winH + 0.04, 0.12, plasterMat, revX, winCy, wZ1 + 0.05, { cast: false });

    // Minimalist matte-black steel window mullions (2 slender vertical bars + transom)
    this._box(0.05, winH, 0.04, blackMetal, maxX + 0.08, winCy, winCz - 0.96, { cast: true });
    this._box(0.05, winH, 0.04, blackMetal, maxX + 0.08, winCy, winCz + 0.96, { cast: true });
    this._box(0.04, 0.04, winW, blackMetal, maxX + 0.08, wY0 + winH * 0.68, winCz, { cast: false });
    this._box(0.06, 0.05, winW, blackMetal, maxX + 0.06, wY0, winCz, { cast: false });
    this._box(0.06, 0.05, winW, blackMetal, maxX + 0.06, wY1, winCz, { cast: false });

    // Subtle reflective architectural glass pane
    const winGlass = new THREE.Mesh(
      this._g(new THREE.PlaneGeometry(winW, winH)),
      this._m(new THREE.MeshPhysicalMaterial({
        color: 0xe6f0fa,
        roughness: 0.04,
        metalness: 0.05,
        transparent: true,
        opacity: 0.09,
        depthWrite: false,
        envMapIntensity: 1.9,
      })),
    );
    winGlass.rotation.y = -Math.PI / 2;
    winGlass.position.set(maxX + 0.12, winCy, winCz);
    winGlass.renderOrder = 3;
    this.group.add(winGlass);

    // Real simulated outdoor courtyard backdrop outside the opening
    const extBackdrop = new THREE.Mesh(
      this._g(new THREE.PlaneGeometry(9.2, 6.4)),
      this._m(new THREE.MeshBasicMaterial({ map: this._makeExteriorCourtyardTex(), fog: false, side: THREE.FrontSide })),
    );
    extBackdrop.rotation.y = -Math.PI / 2;
    extBackdrop.position.set(maxX + 3.1, 2.35, winCz);
    this.group.add(extBackdrop);

    // Daylight patch washing subtly onto the honed basalt floor (zero extra shadows!)
    const floorWash = new THREE.Mesh(
      this._g(new THREE.PlaneGeometry(4.4, winW + 0.4)),
      this._m(new THREE.MeshBasicMaterial({
        map: this._makeWindowFloorWashTex(),
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      })),
    );
    floorWash.rotation.x = -Math.PI / 2;
    floorWash.position.set(maxX - 2.2, 0.004, winCz);
    this.group.add(floorWash);

    // Soft unshadowed natural fill bounce right inside the window (60 FPS mobile safe)
    const winBounce = new THREE.PointLight(0xfff4e6, 2.6, 9.5, 1.55);
    winBounce.position.set(maxX - 0.55, 2.35, winCz);
    this.group.add(winBounce);

    // Recessed matte-black shadow-gap baseboards + subtle pilasters (signature Rick Owens detail)
    this._box(W, 0.06, 0.04, blackMetal, xc, 0.03, minZ + 0.02, { cast: false });
    this._box(0.04, 0.06, D, blackMetal, minX + 0.02, 0.03, zc, { cast: false });
    this._box(W, 0.06, 0.04, blackMetal, xc, 0.03, maxZ - 0.02, { cast: false });
    this._box(0.04, 0.06, maxZ - wZ1, blackMetal, maxX - 0.02, 0.03, (wZ1 + maxZ) / 2, { cast: false });
    [[-4.35, -4.25], [4.35, -4.25], [-4.35, 4.85], [4.35, 4.85]].forEach(([px, pz]) => {
      this._box(0.30, H, 0.30, stoneTrim, px, H / 2, pz, { cast: false });
    });

    // 4. Architectural Coffered Skylight Well (replaces fake floating beam/block!)
    const sx0 = -2.0, sx1 = 2.0, sz0 = -2.1, sz1 = 1.5;
    const skyW = sx1 - sx0;
    const skyD = sz1 - sz0;
    const skyCx = (sx0 + sx1) / 2;
    const skyCz = (sz0 + sz1) / 2;
    const wellH = 0.78;

    // 4 ceiling slab planes framing the skylight opening (FrontSide downward!)
    const ceilPlane = (w, d, x, z) => {
      const m = new THREE.Mesh(this._g(new THREE.PlaneGeometry(w, d)), ceilingMat);
      m.rotation.x = Math.PI / 2;
      m.position.set(x, H, z);
      m.receiveShadow = true;
      this.group.add(m);
    };
    ceilPlane(sx0 - minX, D, (minX + sx0) / 2, zc);
    ceilPlane(maxX - sx1, D, (sx1 + maxX) / 2, zc);
    ceilPlane(skyW, sz0 - minZ, skyCx, (minZ + sz0) / 2);
    ceilPlane(skyW, maxZ - sz1, skyCx, (sz1 + maxZ) / 2);

    // Coffered white-plaster light-well walls rising upward above the opening
    this._wallPlane(skyW, wellH, plasterMat, skyCx, H + wellH / 2, sz0, 0);
    this._wallPlane(skyW, wellH, plasterMat, skyCx, H + wellH / 2, sz1, Math.PI);
    this._wallPlane(skyD, wellH, plasterMat, sx0, H + wellH / 2, skyCz, Math.PI / 2);
    this._wallPlane(skyD, wellH, plasterMat, sx1, H + wellH / 2, skyCz, -Math.PI / 2);

    // Soft overcast natural daylight sky plane capping the skylight well (zero blown-out white block!)
    const skyCap = new THREE.Mesh(
      this._g(new THREE.PlaneGeometry(skyW, skyD)),
      this._m(new THREE.MeshBasicMaterial({ map: this._makeSkylightSkyTex(), fog: false, side: THREE.FrontSide })),
    );
    skyCap.rotation.x = Math.PI / 2;
    skyCap.position.set(skyCx, H + wellH, skyCz);
    this.group.add(skyCap);

    // 5 architectural diffuser louvers across skylight (gives crisp museum light lines!)
    for (let i = 0; i < 5; i++) {
      const lz = sz0 + ((i + 0.5) / 5) * skyD;
      this._box(skyW, 0.14, 0.045, blackMetal, skyCx, H + 0.10, lz, { cast: false, receive: true });
    }
    // Thin center spine steel frame
    this._box(0.05, 0.09, skyD, blackMetal, skyCx, H + 0.07, skyCz, { cast: false });

    // Clean perimeter furniture layout leaving center wide open!
    this._buildPoolAndWaterfall(stoneTrim);
    this._buildTotem(blackMetal);
    this._buildRack(blackMetal);
    this._buildSideboard(steel, leatherMaps);
    this._buildStatuePedestal(blackMetal);
    this._buildExitDoor(blackMetal);
  }

  _buildPoolAndWaterfall(stone) {
    const { x: cx, z: cz } = ACERVO_POSITIONS.pool;
    const w = 2.6, d = 1.45, t = 0.14;
    this._box(w + 0.3, 0.09, t, stone, cx, 0.045, cz - d / 2 - t / 2);
    this._box(w + 0.3, 0.09, t, stone, cx, 0.045, cz + d / 2 + t / 2);
    this._box(t, 0.09, d, stone, cx - w / 2 - t / 2, 0.045, cz);
    this._box(t, 0.09, d, stone, cx + w / 2 + t / 2, 0.045, cz);

    this.rippleTex = this._rippleTex();
    this.waterMat = this._m(new THREE.MeshStandardMaterial({
      color: 0x16222c,
      roughness: 0.06,
      metalness: 0.36,
      normalMap: this.rippleTex,
      normalScale: new THREE.Vector2(0.30, 0.30),
      envMapIntensity: 2.2,
    }));
    const water = new THREE.Mesh(this._g(new THREE.PlaneGeometry(w, d)), this.waterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.set(cx, 0.065, cz);
    water.receiveShadow = true;
    this.group.add(water);

    // Minimalist stone cascade flush against the back wall above the pool
    this._box(1.56, 2.55, 0.24, stone, cx, 1.275, -4.26);
    this._box(1.26, 0.06, 0.30, this.blackMetal, cx, 2.38, -4.12);
    this.waterfallTex = this._waterfallTex();
    const fallMat = this._m(new THREE.MeshBasicMaterial({
      map: this.waterfallTex,
      color: 0xdcebf7,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
      side: THREE.DoubleSide,
    }));
    const fall = new THREE.Mesh(this._g(new THREE.PlaneGeometry(1.14, 2.32)), fallMat);
    fall.position.set(cx, 1.22, -4.00);
    this.group.add(fall);
  }

  _buildTotem(blackMetal) {
    const p = ACERVO_POSITIONS.totem;
    const g = new THREE.Group();
    g.position.set(p.x, 0, p.z);
    g.rotation.y = 0.24;
    this.group.add(g);
    this.totemGroup = g;

    this._box(0.88, 2.22, 0.46, blackMetal, 0, 1.11, 0, { parent: g });

    const glassMat = this._m(new THREE.MeshPhysicalMaterial({
      color: 0xd8e8f6,
      roughness: 0.05,
      metalness: 0.08,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      envMapIntensity: 2.0,
    }));
    const lightMat = this._m(new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xf2f7fc).multiplyScalar(1.28),
      toneMapped: false,
    }));

    this.shoeSlots = [];
    SHOE_IDS.forEach((id, i) => {
      const y = 1.60 - i * 0.62;
      this._box(0.70, 0.018, 0.34, lightMat, 0, y + 0.24, 0.32, { parent: g, cast: false, receive: false });
      this._box(0.70, 0.03, 0.36, blackMetal, 0, y - 0.24, 0.32, { parent: g });

      const vitrine = new THREE.Mesh(this._g(new THREE.BoxGeometry(0.74, 0.46, 0.44)), glassMat);
      vitrine.position.set(0, y, 0.32);
      vitrine.renderOrder = 4;
      vitrine.userData.interactable = 'item';
      vitrine.userData.itemId = id;
      g.add(vitrine);
      this.interactables.push(vitrine);

      const edges = new THREE.LineSegments(
        this._g(new THREE.EdgesGeometry(vitrine.geometry)),
        this._m(new THREE.LineBasicMaterial({ color: 0xeaf0f6, transparent: true, opacity: 0.50 })),
      );
      vitrine.add(edges);

      const holder = new THREE.Group();
      holder.position.set(0, y - 0.19, 0.32);
      g.add(holder);
      this.shoeSlots.push({ id, holder, baseY: y - 0.19 });
    });
  }

  _buildRack(blackMetal) {
    const g = new THREE.Group();
    this.rackGroup = g;
    this.group.add(g);

    const rail = new THREE.Mesh(this._g(new THREE.CylinderGeometry(0.022, 0.022, 5.2, 10)), blackMetal);
    rail.rotation.x = Math.PI / 2;
    rail.position.set(RACK_X + 0.02, 2.08, 0.65);
    rail.castShadow = true;
    this.group.add(rail);
    [-1.95, 3.25].forEach((z) => {
      this._box(0.05, 2.16, 0.05, blackMetal, RACK_X + 0.02, 1.08, z);
    });
  }

  _centerMeshAt(root, { targetHeight = null, maxDim = null, anchor = 'center' } = {}) {
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    if (box.isEmpty()) return root;
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());

    let scale = 1;
    if (maxDim) {
      const m = Math.max(size.x, size.y, size.z);
      if (m > 0.001) scale = maxDim / m;
    } else if (targetHeight && size.y > 0.001) {
      scale = targetHeight / size.y;
    }
    if (scale !== 1) {
      root.scale.multiplyScalar(scale);
      root.updateMatrixWorld(true);
      box.setFromObject(root);
      box.getCenter(center);
    }

    root.position.x -= center.x;
    root.position.z -= center.z;
    if (anchor === 'top') root.position.y -= box.max.y;
    else if (anchor === 'bottom') root.position.y -= box.min.y;
    else root.position.y -= center.y;
    return root;
  }

  _extractStaticModel(gltfScene) {
    const grp = new THREE.Group();
    gltfScene.updateMatrixWorld(true);
    gltfScene.traverse((o) => {
      if (!o.isMesh && !o.isSkinnedMesh) return;
      const m = new THREE.Mesh(o.geometry, o.material);
      m.castShadow = true;
      m.receiveShadow = true;
      grp.add(m);
    });
    return grp;
  }

  _loadItemModel(item, onLoaded) {
    if (!this.gltfLoader || !item?.path) return;
    this.gltfLoader.load(
      item.path,
      (gltf) => onLoaded(this._extractStaticModel(gltf.scene)),
      undefined,
      () => {},
    );
  }

  init({ items = [] } = {}) {
    this.items = items;
    if (this.initialized) return;
    this.initialized = true;

    const byId = new Map(items.map((i) => [i.id, i]));

    // 1) Roupas penduradas em cabides na arara deslizável
    const byCat = new Map();
    items.forEach((it) => {
      if (!RACK_ORDER.includes(it.category)) return;
      if (!byCat.has(it.category)) byCat.set(it.category, []);
      byCat.get(it.category).push(it);
    });
    let k = 0;
    RACK_ORDER.forEach((cat) => {
      (byCat.get(cat) || []).forEach((it) => {
        const holder = new THREE.Group();
        holder.userData.baseZ = RACK_Z0 + k * RACK_SPACING;
        holder.position.set(RACK_X, 2.08, holder.userData.baseZ);
        holder.rotation.y = Math.PI / 2;

        const hook = new THREE.Mesh(this._g(new THREE.TorusGeometry(0.032, 0.006, 6, 12)), this.blackMetal);
        hook.position.set(0, -0.02, 0);
        holder.add(hook);
        const bar = new THREE.Mesh(this._g(new THREE.BoxGeometry(0.42, 0.016, 0.018)), this.blackMetal);
        bar.position.set(0, -0.09, 0);
        holder.add(bar);

        const hb = new THREE.Mesh(
          this._g(new THREE.BoxGeometry(0.48, 0.92, 0.24)),
          this._m(new THREE.MeshBasicMaterial({ visible: false })),
        );
        hb.position.set(0, -0.52, 0);
        hb.userData.interactable = 'item';
        hb.userData.itemId = it.id;
        holder.add(hb);
        this.interactables.push(hb);

        const fallback = new THREE.Mesh(
          this._g(new THREE.BoxGeometry(0.36, 0.56, 0.04)),
          this._m(new THREE.MeshStandardMaterial({ color: 0x2c2f35, roughness: 0.85 })),
        );
        fallback.position.set(0, -0.4, 0);
        fallback.castShadow = true;
        holder.add(fallback);

        this._loadItemModel(it, (model) => {
          fallback.visible = false;
          this._centerMeshAt(model, { anchor: 'top' });
          model.position.y -= 0.04;
          holder.add(model);
        });

        this.rackGroup.add(holder);
        this.rackItems.push(holder);
        k++;
      });
    });
    this.rackMaxOffset = 0;
    this.rackMinOffset = -Math.max(0, (k - 5) * RACK_SPACING);

    // 2) Calçados reais nas caixas de vidro do Totem
    for (const slot of this.shoeSlots) {
      const it = byId.get(slot.id);
      if (!it) continue;
      this._loadItemModel(it, (model) => {
        this._centerMeshAt(model, { maxDim: 0.32, anchor: 'bottom' });
        model.rotation.y = 0.14;
        slot.holder.add(model);
      });
    }

    // 3) Acessórios reais do usuário na caixa de couro
    const fbMat = this._m(new THREE.MeshStandardMaterial({ color: 0xc8ccd4, roughness: 0.24, metalness: 0.92 }));
    for (const slot of this.accSlots) {
      const it = byId.get(slot.id);
      if (!it) continue;
      const fb = new THREE.Mesh(this._g(new THREE.TorusGeometry(slot.id.startsWith('anel') ? 0.025 : 0.05, 0.007, 6, 16)), fbMat);
      fb.rotation.x = Math.PI / 2;
      fb.position.y = 0.012;
      slot.holder.add(fb);
      this._loadItemModel(it, (model) => {
        fb.visible = false;
        this._centerMeshAt(model, { maxDim: slot.id.startsWith('anel') ? 0.06 : 0.15, anchor: 'bottom' });
        model.rotation.x = -0.35;
        slot.holder.add(model);
      });
    }
  }

  slideRack(dir) {
    this.rackTarget = Math.max(this.rackMinOffset, Math.min(this.rackMaxOffset, this.rackTarget + dir * RACK_SPACING * 2));
  }

  _buildSideboard(steel, leatherMaps) {
    const darkWood = this._m(new THREE.MeshStandardMaterial({ color: 0x1b1c20, roughness: 0.48, metalness: 0.18 }));
    const leather = this._m(new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this._leatherTex(),
      normalMap: leatherMaps?.normalMap || null,
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughness: 0.40,
      metalness: 0.10,
    }));
    const velvet = this._m(new THREE.MeshStandardMaterial({ color: 0x0d0d11, roughness: 0.96, metalness: 0.0 }));

    const p = ACERVO_POSITIONS.sideboard;
    const g = new THREE.Group();
    g.position.set(p.x, 0, p.z);
    this.group.add(g);
    this.sideboard = g;

    this._box(0.72, 0.88, 1.95, darkWood, 0, 0.44, 0, { parent: g });
    this._box(0.54, 0.055, 1.66, leather, -0.02, 0.908, 0, { parent: g });
    this._box(0.48, 0.014, 1.58, velvet, -0.02, 0.935, 0, { parent: g });
    this._box(0.05, 0.025, 0.12, steel, -0.295, 0.91, 0, { parent: g });
    const lid = this._box(0.54, 0.03, 1.66, leather, 0.22, 1.15, 0, { parent: g });
    lid.rotation.z = -1.25;

    this.accSlots = [];
    ACC_IDS.forEach((id, i) => {
      const z = -0.66 + i * 0.22;
      if (i > 0) this._box(0.46, 0.022, 0.01, leather, -0.02, 0.942, z - 0.11, { parent: g });
      const holder = new THREE.Group();
      holder.position.set(-0.02, 0.945, z);
      g.add(holder);
      this.accSlots.push({ id, holder });

      const hb = new THREE.Mesh(
        this._g(new THREE.BoxGeometry(0.36, 0.18, 0.20)),
        this._m(new THREE.MeshBasicMaterial({ visible: false })),
      );
      hb.position.set(-0.02, 1.0, z);
      hb.userData.interactable = 'accessory';
      hb.userData.itemId = id;
      g.add(hb);
      this.interactables.push(hb);
    });
  }

  _buildStatuePedestal(blackMetal) {
    const p = ACERVO_POSITIONS.statue;
    const g = new THREE.Group();
    g.position.set(p.x, 0, p.z);
    this.group.add(g);
    this.statueGroup = g;

    this._box(1.18, 0.16, 1.18, blackMetal, 0, 0.08, 0, { parent: g });

    const glassMat = this._m(new THREE.MeshPhysicalMaterial({
      color: 0xd8e6f2,
      roughness: 0.05,
      metalness: 0.05,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      envMapIntensity: 2.2,
    }));
    const tableY = 1.40;
    const top = new THREE.Mesh(this._g(new THREE.BoxGeometry(1.12, 0.032, 1.12)), glassMat);
    top.position.set(0, tableY, 0);
    top.renderOrder = 5;
    top.userData.interactable = 'statue';
    g.add(top);
    this.interactables.push(top);

    const edges = new THREE.LineSegments(
      this._g(new THREE.EdgesGeometry(top.geometry)),
      this._m(new THREE.LineBasicMaterial({ color: 0xedf4fa, transparent: true, opacity: 0.62 })),
    );
    top.add(edges);

    [[-0.5, -0.5], [0.5, -0.5]].forEach(([px, pz]) => {
      this._box(0.024, tableY - 0.16, 0.024, blackMetal, px, (tableY + 0.16) / 2, pz, { parent: g });
    });

    const bookMat = this._m(new THREE.MeshStandardMaterial({ color: 0x16171a, roughness: 0.72, metalness: 0.1 }));
    const vaseMat = this._m(new THREE.MeshStandardMaterial({ color: 0x34363b, roughness: 0.52, metalness: 0.2 }));
    const brassMat = this._m(new THREE.MeshStandardMaterial({ color: 0xbcb09b, roughness: 0.22, metalness: 0.92 }));

    const book = this._box(0.32, 0.04, 0.24, bookMat, -0.22, tableY + 0.036, 0.15, { parent: g });
    book.rotation.y = 0.24;
    const vase = new THREE.Mesh(this._g(new THREE.CylinderGeometry(0.06, 0.085, 0.22, 18)), vaseMat);
    vase.position.set(0.22, tableY + 0.126, -0.14);
    vase.castShadow = true;
    g.add(vase);
    const orb = new THREE.Mesh(this._g(new THREE.SphereGeometry(0.052, 16, 16)), brassMat);
    orb.position.set(-0.20, tableY + 0.105, 0.14);
    orb.castShadow = true;
    g.add(orb);
  }

  buildStatue(baseGroup) {
    if (this.statueBuilt || !baseGroup) return;
    try {
      const clone = SkeletonUtils.clone(baseGroup);
      const blackStone = this._m(new THREE.MeshStandardMaterial({
        color: 0x191a1e,
        roughness: 0.84,
        metalness: 0.06,
        envMapIntensity: 0.85,
      }));
      clone.traverse((o) => {
        if (o.isMesh || o.isSkinnedMesh) {
          o.material = blackStone;
          o.castShadow = true;
          o.receiveShadow = true;
          o.frustumCulled = false;
          o.visible = !/cabelo|hair|lash|cilio|barba|beard|sobrancelha|brow/i.test(o.name);
        }
      });

      const holder = new THREE.Group();
      holder.add(clone);
      holder.position.set(0, 0.16, 0.06);
      const p = ACERVO_POSITIONS.statue;
      holder.rotation.y = Math.atan2(-p.x, 2.2 - p.z) + 0.16;
      this.statueGroup.add(holder);
      holder.updateMatrixWorld(true);

      const bones = {};
      clone.traverse((o) => {
        if (!o.isBone) return;
        const k = o.name.toLowerCase().replace(/[^a-z]/g, '').replace(/^mixamorig/, '');
        if (!(k in bones)) bones[k] = o;
      });
      const wp = (b) => b.getWorldPosition(new THREE.Vector3());
      const aim = (bone, child, dir) => {
        if (!bone || !child) return;
        bone.updateWorldMatrix(true, true);
        const cur = wp(child).sub(wp(bone)).normalize();
        const q = new THREE.Quaternion().setFromUnitVectors(cur, dir.clone().normalize());
        const parentQ = bone.parent.getWorldQuaternion(new THREE.Quaternion());
        const boneQ = bone.getWorldQuaternion(new THREE.Quaternion());
        const newWorld = q.multiply(boneQ);
        bone.quaternion.copy(parentQ.invert().multiply(newWorld));
        bone.updateWorldMatrix(true, true);
      };

      const hips = bones.hips;
      if (hips) hips.position.y -= 0.54 / (hips.parent?.getWorldScale(new THREE.Vector3()).y || 1);
      holder.updateMatrixWorld(true);

      if (bones.spine) bones.spine.rotation.x += 0.34;
      if (bones.spine1) bones.spine1.rotation.x += 0.24;
      if (bones.spine2) bones.spine2.rotation.x += 0.16;

      ['left', 'right'].forEach((s) => {
        const side = s === 'left' ? 1 : -1;
        aim(bones[`${s}upleg`], bones[`${s}leg`], new THREE.Vector3(side * 0.22, 0.35, 0.92));
        aim(bones[`${s}leg`], bones[`${s}foot`], new THREE.Vector3(0, -1, -0.15));
        aim(bones[`${s}arm`], bones[`${s}forearm`], new THREE.Vector3(side * 0.14, -0.82, 0.55));
        aim(bones[`${s}forearm`], bones[`${s}hand`], new THREE.Vector3(-side * 0.2, -0.35, 0.9));
      });
      if (bones.head) bones.head.rotation.x += 0.26;
      this.statueBuilt = true;
    } catch (err) {
      console.warn('[Acervo] estátua indisponível', err);
    }
  }

  _buildExitDoor(blackMetal) {
    const p = ACERVO_POSITIONS.exitDoor;
    const g = new THREE.Group();
    g.position.set(p.x, 0, p.z);
    g.rotation.y = -Math.PI / 2;
    this.group.add(g);

    const doorMat = this._m(new THREE.MeshStandardMaterial({ color: 0x0d0e12, roughness: 0.52, metalness: 0.36 }));
    const frameMat = this._m(new THREE.MeshStandardMaterial({ color: 0x22252b, roughness: 0.68, metalness: 0.2 }));
    const light = this._m(new THREE.MeshBasicMaterial({ color: new THREE.Color(0xbce0ff).multiplyScalar(1.22), toneMapped: false }));

    this._box(1.16, 2.46, 0.14, frameMat, 0, 1.23, -0.02, { parent: g, cast: false });
    const door = this._box(0.94, 2.34, 0.06, doorMat, 0, 1.17, 0.04, { parent: g, cast: false });
    door.userData.interactable = 'door_exit';
    this.interactables.push(door);

    this._box(0.026, 0.44, 0.04, blackMetal, 0.35, 1.08, 0.09, { parent: g, cast: false });
    this._box(0.018, 2.36, 0.02, light, -0.48, 1.18, 0.07, { parent: g, cast: false, receive: false });
    this._box(0.018, 2.36, 0.02, light, 0.48, 1.18, 0.07, { parent: g, cast: false, receive: false });
    this._box(0.98, 0.018, 0.02, light, 0, 2.36, 0.07, { parent: g, cast: false, receive: false });
  }

  clampWalkPoint(x, z) {
    const b = this.bounds;
    let cx = Math.max(b.minX, Math.min(b.maxX, x));
    let cz = Math.max(b.minZ, Math.min(b.maxZ, z));
    // Avoid pool & cascade
    if (cx > -1.70 && cx < 1.40 && cz < -1.80) cz = -1.80;
    // Avoid statue pedestal
    if (cx > 1.70 && cz < -1.65) {
      if (cx - 1.70 < -1.65 - cz) cx = 1.70;
      else cz = -1.65;
    }
    // Avoid shoe totem
    if (cx < -2.10 && cz < -2.95) cz = -2.95;
    // Avoid accessory sideboard
    if (cx > 3.25 && cz > -0.15 && cz < 2.35) cx = 3.25;
    return { x: cx, z: cz };
  }

  update(elapsed, dt) {
    if (this.rippleTex) {
      this.rippleTex.offset.x = elapsed * 0.014;
      this.rippleTex.offset.y = Math.sin(elapsed * 0.25) * 0.02 + elapsed * 0.01;
    }
    if (this.waterfallTex) {
      this.waterfallTex.offset.y = -elapsed * 0.52;
    }
    if (this.rackItems.length) {
      this.rackOffset += (this.rackTarget - this.rackOffset) * (1 - Math.exp(-7 * dt));
      this.rackItems.forEach((c) => {
        const z = c.userData.baseZ + this.rackOffset;
        c.position.z = z;
        c.visible = z > RACK_Z0 - 0.55 && z < RACK_Z0 + RACK_SPACING * 6.2;
      });
    }
  }

  getVisibleInteractables() {
    return this.interactables.filter((m) => {
      let cur = m;
      while (cur) {
        if (cur.visible === false) return false;
        cur = cur.parent;
      }
      return true;
    });
  }

  dispose() {
    this.textures.forEach((t) => t.dispose());
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
  }
}
