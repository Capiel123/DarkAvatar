import * as THREE from 'three';

/**
 * Nordic minimalist luxury cave-hybrid bedroom (V2.9):
 * - No fireplace/heat (calibrated for Brazil climate & breathable mystery)
 * - Panoramic minimalist window on right wall with serene twilight mountain-lake view & natural light wash
 * - Scandinavian frosted alabaster bedside lamp (replaces candle flame)
 * - 360-degree dynamic cutaway wallGroups (back, left, right): any wall/rock blocking camera automatically hides!
 * - Zero heavy external assets (all procedural CanvasTextures, 60 FPS mobile friendly)
 */
export class BedroomScene {
  constructor(renderer) {
    this.group = new THREE.Group();
    this.group.name = 'NordicCaveBedroom';
    this.group.visible = false;

    this.interactables = [];
    this.windowLights = [];
    this.coveMats = [];
    this.lampGlowMats = [];
    this.dimFactor = 1.0;
    this.targetDimFactor = 1.0;
    this.foodBowlGroup = null;
    this.foodPulseTime = 0;

    // Directional cutaway containers so 360° orbit NEVER gets stuck behind a rock or wall
    this.wallGroups = {
      back: new THREE.Group(),
      left: new THREE.Group(),
      right: new THREE.Group(),
    };
    this.wallGroups.back.name = 'BedroomWall_Back';
    this.wallGroups.left.name = 'BedroomWall_Left';
    this.wallGroups.right.name = 'BedroomWall_Right';
    this.group.add(this.wallGroups.back, this.wallGroups.left, this.wallGroups.right);

    // Coordinates shared with AvatarManager & main.js for walking & sleeping
    this.bounds = { minX: -2.35, maxX: 2.25, minZ: -2.05, maxZ: 2.25 };
    this.bedObstacle = { minX: -2.55, maxX: -0.05, minZ: -2.8, maxZ: -0.15 };
    this.bedAnchor = new THREE.Vector3(0.24, 0, -1.25);
    this.sleepPose = {
      position: new THREE.Vector3(-0.94, 0.558, -0.54),
      yaw: 0.0,
    };

    this.textures = [];
    this.geometries = [];
    this.materials = [];

    this.envRT = this._buildNordicWindowEnv(renderer);
    this._buildTextures();
    this._buildFloorAndRug();
    this._buildWallsAndWindow();
    this._buildCaveRocks();
    this._buildBed();
    this._buildNightstandAndLamp();
    this._buildSideTableAndBowl();
  }

  _trackTex(tex) {
    this.textures.push(tex);
    return tex;
  }

  _trackGeo(geo) {
    this.geometries.push(geo);
    return geo;
  }

  _trackMat(mat) {
    this.materials.push(mat);
    return mat;
  }

  _seededRand(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  _buildNordicWindowEnv(renderer) {
    const studioScene = new THREE.Scene();
    studioScene.background = new THREE.Color(0x18202c);

    const box = new THREE.Mesh(
      new THREE.BoxGeometry(16, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0x18202c, side: THREE.BackSide }),
    );
    studioScene.add(box);

    const addPanel = (colorHex, intensity, w, h, pos, target = [0, 1.0, -0.5]) => {
      const c = new THREE.Color(colorHex).multiplyScalar(intensity);
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }),
      );
      mesh.position.set(...pos);
      mesh.lookAt(...target);
      studioScene.add(mesh);
    };

    // Cool-silver serene twilight sky bouncing in from the panoramic right window
    addPanel(0xc8dcf4, 4.4, 5.2, 3.2, [5.0, 1.9, -0.8]);
    // Soft pale-horizon warm undertone
    addPanel(0xf3d7b8, 2.2, 4.4, 1.6, [4.6, 1.1, -2.0]);
    // Warm subtle alabaster bounce from bedside lamp on the left
    addPanel(0xffd7a4, 2.1, 2.4, 2.2, [-4.2, 1.4, -1.6]);
    // Overhead soft skylight bounce so the room feels mysterious yet breathable
    addPanel(0xcfdbe8, 1.9, 5.0, 4.0, [0, 5.2, 0.2]);
    // Gentle front fill so avatar clothing reads clearly from every orbit angle
    addPanel(0xb6c6dc, 1.6, 4.8, 3.6, [-1.5, 2.4, 4.8]);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const rt = pmrem.fromScene(studioScene, 0.04);
    pmrem.dispose();
    return rt;
  }

  _buildTextures() {
    this.oakTex = this._makeOakTexture();
    this.oakBump = this._makeOakBump();
    this.rockTex = this._makeRockTexture();
    this.rockBump = this._makeRockBump();
    this.plasterTex = this._makePlasterTexture();
    this.rugTex = this._makeRugTexture();
    this.linenTex = this._makeLinenTexture();
    this.windowViewTex = this._makeSereneLandscapeTexture();
    this.floorLightTex = this._makeWindowFloorWashTexture();
  }

  _makeOakTexture() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');
    const rand = this._seededRand(42);

    ctx.fillStyle = '#3f3225';
    ctx.fillRect(0, 0, 512, 512);

    const planks = 6;
    const pw = 512 / planks;
    for (let i = 0; i < planks; i++) {
      const x = i * pw;
      const shade = (rand() - 0.5) * 18;
      const r = Math.round(78 + shade);
      const g = Math.round(62 + shade * 0.85);
      const b = Math.round(47 + shade * 0.7);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x, 0, pw, 512);

      for (let s = 0; s < 55; s++) {
        const gx = x + rand() * pw;
        const alpha = 0.04 + rand() * 0.09;
        ctx.strokeStyle = rand() > 0.45 ? `rgba(30,22,16,${alpha})` : `rgba(148,118,88,${alpha})`;
        ctx.lineWidth = 0.8 + rand() * 1.4;
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        const wave = (rand() - 0.5) * 12;
        ctx.bezierCurveTo(gx + wave, 170, gx - wave, 340, gx + (rand() - 0.5) * 6, 512);
        ctx.stroke();
      }

      ctx.fillStyle = 'rgba(18, 13, 10, 0.58)';
      ctx.fillRect(x, 0, 2, 512);
      const jointY = Math.round(rand() * 380 + 60);
      ctx.fillRect(x, jointY, pw, 2);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3.2, 3.0);
    tex.anisotropy = 4;
    return this._trackTex(tex);
  }

  _makeOakBump() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    const rand = this._seededRand(43);
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 6; i++) {
      const x = (i * 256) / 6;
      ctx.fillStyle = '#262626';
      ctx.fillRect(x, 0, 2, 256);
      for (let s = 0; s < 26; s++) {
        const gx = x + rand() * (256 / 6);
        const v = Math.round(98 + rand() * 68);
        ctx.strokeStyle = `rgb(${v},${v},${v})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx + (rand() - 0.5) * 5, 256);
        ctx.stroke();
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3.2, 3.0);
    return this._trackTex(tex);
  }

  _makeRockTexture() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');
    const rand = this._seededRand(108);

    ctx.fillStyle = '#383430';
    ctx.fillRect(0, 0, 512, 512);

    for (let y = 0; y < 512; y += 6) {
      const lum = 50 + Math.sin(y * 0.085) * 10 + (rand() - 0.5) * 16;
      const r = Math.round(lum + 4);
      const g = Math.round(lum + 2);
      const b = Math.round(lum - 1);
      ctx.fillStyle = `rgba(${r},${g},${b},0.55)`;
      ctx.fillRect(0, y, 512, 6 + rand() * 5);
    }

    for (let i = 0; i < 480; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      const rad = 4 + rand() * 28;
      const dark = rand() > 0.44;
      ctx.fillStyle = dark
        ? `rgba(18,16,15,${0.08 + rand() * 0.16})`
        : `rgba(128,118,108,${0.07 + rand() * 0.14})`;
      ctx.beginPath();
      ctx.ellipse(x, y, rad * 1.4, rad * 0.65, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }

    for (let i = 0; i < 22; i++) {
      let x = rand() * 512;
      let y = rand() * 512;
      ctx.strokeStyle = `rgba(14,12,11,${0.24 + rand() * 0.28})`;
      ctx.lineWidth = 1 + rand() * 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let s = 0; s < 6; s++) {
        x += (rand() - 0.5) * 44;
        y += (rand() - 0.5) * 28;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1.5, 1.5);
    tex.anisotropy = 4;
    return this._trackTex(tex);
  }

  _makeRockBump() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    const rand = this._seededRand(109);
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 420; i++) {
      const v = Math.round(48 + rand() * 160);
      ctx.fillStyle = `rgba(${v},${v},${v},0.35)`;
      ctx.beginPath();
      ctx.ellipse(rand() * 256, rand() * 256, 6 + rand() * 22, 3 + rand() * 11, rand() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1.5, 1.5);
    return this._trackTex(tex);
  }

  _makePlasterTexture() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');
    const rand = this._seededRand(77);
    ctx.fillStyle = '#2d2d30';
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 360; i++) {
      const v = Math.round(38 + rand() * 24);
      ctx.fillStyle = `rgba(${v + 2},${v + 2},${v + 5},0.16)`;
      ctx.beginPath();
      ctx.arc(rand() * 512, rand() * 512, 14 + rand() * 44, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 1.2);
    return this._trackTex(tex);
  }

  _makeRugTexture() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    const rand = this._seededRand(204);
    ctx.fillStyle = '#5c554d';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 2) {
      for (let x = 0; x < 256; x += 2) {
        const d = (rand() - 0.5) * 26;
        ctx.fillStyle = `rgb(${Math.round(92 + d)},${Math.round(85 + d * 0.9)},${Math.round(77 + d * 0.85)})`;
        ctx.fillRect(x, y, 2, 2);
      }
    }
    ctx.strokeStyle = 'rgba(38, 34, 30, 0.42)';
    ctx.lineWidth = 4;
    ctx.strokeRect(12, 12, 232, 232);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    return this._trackTex(tex);
  }

  _makeLinenTexture() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    const rand = this._seededRand(311);
    ctx.fillStyle = '#6c665f';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 128; i++) {
      ctx.fillStyle = `rgba(255,250,242,${0.018 + rand() * 0.032})`;
      ctx.fillRect(0, i * 2, 256, 1);
      ctx.fillRect(i * 2, 0, 1, 256);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    return this._trackTex(tex);
  }

  /**
   * Tranquil misty Nordic dusk/dawn mountain & lake landscape painted procedurally on 1024x512 canvas.
   */
  _makeSereneLandscapeTexture() {
    const W = 1024;
    const H = 512;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d');
    const rand = this._seededRand(707);

    // Sky gradient: calm slate blue melting into soft pale golden horizon
    const sky = ctx.createLinearGradient(0, 0, 0, H * 0.66);
    sky.addColorStop(0.0, '#1f2c3f');
    sky.addColorStop(0.38, '#3f5670');
    sky.addColorStop(0.72, '#8fa3b4');
    sky.addColorStop(1.0, '#ebd5b8');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H * 0.68);

    // Soft pale morning sun/moon haze behind clouds
    const glow = ctx.createRadialGradient(W * 0.62, H * 0.42, 18, W * 0.62, H * 0.42, 290);
    glow.addColorStop(0.0, 'rgba(255, 244, 224, 0.85)');
    glow.addColorStop(0.35, 'rgba(242, 214, 178, 0.34)');
    glow.addColorStop(1.0, 'rgba(242, 214, 178, 0.0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H * 0.68);

    // Subtle wispy clouds
    for (let i = 0; i < 16; i++) {
      const cx = rand() * W;
      const cy = H * (0.14 + rand() * 0.32);
      const cw = 90 + rand() * 220;
      const ch = 10 + rand() * 26;
      const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, cw * 0.5);
      cg.addColorStop(0, 'rgba(244, 238, 228, 0.16)');
      cg.addColorStop(1, 'rgba(244, 238, 228, 0.0)');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.ellipse(cx, cy, cw, ch, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Layered misty mountain ranges
    const drawRidge = (baseY, amp, freq, col, seedOff) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(0, H);
      for (let x = 0; x <= W; x += 8) {
        const t = x / W;
        const y = baseY
          - Math.sin(t * Math.PI * freq + seedOff) * amp
          - Math.sin(t * Math.PI * freq * 2.3 + seedOff * 1.9) * (amp * 0.36)
          - Math.cos(t * Math.PI * 7.5 + seedOff) * (amp * 0.12);
        ctx.lineTo(x, y);
      }
      ctx.lineTo(W, H);
      ctx.closePath();
      ctx.fill();
    };

    drawRidge(H * 0.58, 72, 2.2, '#5e6f82', 0.5);
    // Mist layer between mountain ridges
    const mist1 = ctx.createLinearGradient(0, H * 0.44, 0, H * 0.64);
    mist1.addColorStop(0, 'rgba(218, 224, 230, 0.0)');
    mist1.addColorStop(1, 'rgba(218, 224, 230, 0.45)');
    ctx.fillStyle = mist1;
    ctx.fillRect(0, H * 0.44, W, H * 0.22);

    drawRidge(H * 0.62, 54, 2.9, '#394958', 2.1);

    // Distant pine/forest shoreline silhouettes
    ctx.fillStyle = '#202b33';
    ctx.fillRect(0, H * 0.645, W, H * 0.04);
    for (let x = 0; x < W; x += 10 + rand() * 8) {
      const th = 14 + rand() * 26;
      const tw = 7 + rand() * 6;
      ctx.beginPath();
      ctx.moveTo(x, H * 0.65 - th);
      ctx.lineTo(x - tw, H * 0.655);
      ctx.lineTo(x + tw, H * 0.655);
      ctx.closePath();
      ctx.fill();
    }

    // Calm reflective lake
    const lake = ctx.createLinearGradient(0, H * 0.65, 0, H);
    lake.addColorStop(0.0, '#728394');
    lake.addColorStop(0.28, '#465868');
    lake.addColorStop(0.7, '#283440');
    lake.addColorStop(1.0, '#18212a');
    ctx.fillStyle = lake;
    ctx.fillRect(0, H * 0.65, W, H * 0.35);

    // Pale horizon reflection streak on water
    const refl = ctx.createRadialGradient(W * 0.62, H * 0.69, 8, W * 0.62, H * 0.78, 260);
    refl.addColorStop(0.0, 'rgba(245, 226, 198, 0.48)');
    refl.addColorStop(1.0, 'rgba(245, 226, 198, 0.0)');
    ctx.fillStyle = refl;
    ctx.fillRect(0, H * 0.65, W, H * 0.35);

    // Subtle water ripples
    for (let i = 0; i < 60; i++) {
      const ry = H * (0.67 + rand() * 0.31);
      const rx = rand() * W;
      const rw = 20 + rand() * 110;
      ctx.fillStyle = `rgba(220, 232, 244, ${0.03 + rand() * 0.06})`;
      ctx.fillRect(rx, ry, rw, 1.5);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return this._trackTex(tex);
  }

  _makeWindowFloorWashTexture() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 256, 256);
    const g = ctx.createLinearGradient(256, 0, 0, 0);
    g.addColorStop(0.0, 'rgba(216, 232, 248, 0.28)');
    g.addColorStop(0.45, 'rgba(224, 226, 232, 0.12)');
    g.addColorStop(1.0, 'rgba(224, 226, 232, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 20, 256, 216);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return this._trackTex(tex);
  }

  _createRockGeometry(seed, radius = 1.0, sx = 1.0, sy = 1.0, sz = 1.0) {
    const geo = new THREE.IcosahedronGeometry(radius, 3);
    const pos = geo.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const n1 = Math.sin(v.x * 2.3 + seed * 1.7) * Math.cos(v.y * 2.9 - seed * 0.9) * Math.sin(v.z * 2.1 + seed * 2.3);
      const strata = Math.sin(v.y * 6.8 + n1 * 1.4 + seed) * 0.08;
      const n2 = Math.cos((v.x + v.z) * 4.4 + seed * 3.1) * 0.065;
      const disp = 1.0 + n1 * 0.20 + strata + n2;
      v.multiplyScalar(disp);
      v.x *= sx;
      v.y *= sy;
      v.z *= sz;
      if (v.y < -radius * sy * 0.62) {
        v.y = -radius * sy * 0.62;
      }
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    geo.computeVertexNormals();
    return this._trackGeo(geo);
  }

  _buildFloorAndRug() {
    const floorMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.oakTex,
      bumpMap: this.oakBump,
      bumpScale: 0.015,
      roughness: 0.56,
      metalness: 0.04,
      envMapIntensity: 0.72,
    }));

    const floor = new THREE.Mesh(this._trackGeo(new THREE.PlaneGeometry(7.2, 6.8)), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, -0.25);
    floor.receiveShadow = true;
    floor.userData.isFloor = true;
    this.group.add(floor);
    this.floorMesh = floor;

    // Soft natural twilight/morning light patch streaming from the right window onto the oak floor
    const washMat = this._trackMat(new THREE.MeshBasicMaterial({
      map: this.floorLightTex,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    }));
    const wash = new THREE.Mesh(this._trackGeo(new THREE.PlaneGeometry(3.6, 2.75)), washMat);
    wash.rotation.x = -Math.PI / 2;
    wash.position.set(1.18, 0.004, -1.15);
    this.windowFloorWashMat = washMat;
    this.group.add(wash);

    // Minimalist woven bouclé rug under bed
    const rugMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.rugTex,
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.35,
    }));
    const rug = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(3.2, 0.014, 2.85)), rugMat);
    rug.position.set(-0.95, 0.007, -1.32);
    rug.receiveShadow = true;
    this.group.add(rug);
  }

  _buildWallsAndWindow() {
    const wallMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.plasterTex,
      roughness: 0.85,
      metalness: 0.02,
      envMapIntensity: 0.55,
    }));
    const plinthMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x1e1f22,
      roughness: 0.65,
      metalness: 0.12,
    }));
    const frameMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x15171b,
      roughness: 0.38,
      metalness: 0.72,
    }));

    // === BACK WALL GROUP (cutaway when camera goes behind z < -1.35) ===
    const backWall = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(7.2, 3.45, 0.18)), wallMat);
    backWall.position.set(0, 1.725, -3.15);
    backWall.receiveShadow = true;
    this.wallGroups.back.add(backWall);

    const backPlinth = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(7.2, 0.09, 0.08)), plinthMat);
    backPlinth.position.set(0, 0.045, -3.04);
    this.wallGroups.back.add(backPlinth);

    // Nordic vertical slatted wood accent panel behind the bed
    const slatMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x624b35,
      roughness: 0.54,
      metalness: 0.04,
      envMapIntensity: 0.65,
    }));
    const slatBacking = new THREE.Mesh(
      this._trackGeo(new THREE.BoxGeometry(2.35, 2.75, 0.04)),
      this._trackMat(new THREE.MeshStandardMaterial({ color: 0x1a1614, roughness: 0.9 })),
    );
    slatBacking.position.set(-1.12, 1.5, -3.02);
    this.wallGroups.back.add(slatBacking);

    const slatGeo = this._trackGeo(new THREE.BoxGeometry(0.042, 2.72, 0.045));
    for (let i = 0; i < 26; i++) {
      const s = new THREE.Mesh(slatGeo, slatMat);
      s.position.set(-2.22 + i * 0.088, 1.5, -2.99);
      s.receiveShadow = true;
      this.wallGroups.back.add(s);
    }

    // Subtle soft warm-neutral cove light framing headboard
    const coveMat = this._trackMat(new THREE.MeshBasicMaterial({ color: 0xf4d8b0 }));
    this.coveMats.push(coveMat);
    const backCove = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(2.38, 0.025, 0.03)), coveMat);
    backCove.position.set(-1.12, 2.88, -2.98);
    this.wallGroups.back.add(backCove);

    const sideCove = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.025, 2.4, 0.025)), coveMat);
    sideCove.position.set(0.06, 1.5, -2.98);
    this.wallGroups.back.add(sideCove);

    const beam = new THREE.Mesh(
      this._trackGeo(new THREE.BoxGeometry(6.8, 0.16, 0.26)),
      this._trackMat(new THREE.MeshStandardMaterial({ color: 0x3b2d21, roughness: 0.68 })),
    );
    beam.position.set(-0.05, 3.24, -2.85);
    this.wallGroups.back.add(beam);

    // === LEFT WALL GROUP (cutaway when camera goes left x < -1.45) ===
    const leftWall = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.18, 3.45, 5.2)), wallMat);
    leftWall.position.set(-3.18, 1.725, -0.65);
    leftWall.receiveShadow = true;
    this.wallGroups.left.add(leftWall);

    // === RIGHT WALL + PANORAMIC TRANQUIL WINDOW GROUP (cutaway when camera goes right x > 1.45) ===
    // Built as 4 framing wall sections around a large panoramic window opening (2.65m x 1.65m, center y=1.68, z=-1.15)
    const wallX = 3.05;
    const winW = 2.65;
    const winH = 1.65;
    const winCenterZ = -1.15;
    const winCenterY = 1.68;

    const belowWin = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.18, winCenterY - winH * 0.5, 4.4)), wallMat);
    belowWin.position.set(wallX, (winCenterY - winH * 0.5) * 0.5, -1.05);
    belowWin.receiveShadow = true;
    this.wallGroups.right.add(belowWin);

    const topH = 3.45 - (winCenterY + winH * 0.5);
    const aboveWin = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.18, topH, 4.4)), wallMat);
    aboveWin.position.set(wallX, winCenterY + winH * 0.5 + topH * 0.5, -1.05);
    this.wallGroups.right.add(aboveWin);

    // Side piers flanking the window
    const backPierLen = (winCenterZ - winW * 0.5) - (-3.25);
    if (backPierLen > 0.05) {
      const pierBack = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.18, winH, backPierLen)), wallMat);
      pierBack.position.set(wallX, winCenterY, -3.25 + backPierLen * 0.5);
      this.wallGroups.right.add(pierBack);
    }
    const frontPierLen = 1.15 - (winCenterZ + winW * 0.5);
    if (frontPierLen > 0.05) {
      const pierFront = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.18, winH, frontPierLen)), wallMat);
      pierFront.position.set(wallX, winCenterY, winCenterZ + winW * 0.5 + frontPierLen * 0.5);
      this.wallGroups.right.add(pierFront);
    }

    // Serene outdoor landscape backdrop slightly recessed outside the window opening
    const viewMat = this._trackMat(new THREE.MeshBasicMaterial({
      map: this.windowViewTex,
      side: THREE.DoubleSide,
    }));
    this.windowViewMat = viewMat;
    const viewPlane = new THREE.Mesh(this._trackGeo(new THREE.PlaneGeometry(winW + 0.14, winH + 0.12)), viewMat);
    viewPlane.position.set(wallX + 0.16, winCenterY, winCenterZ);
    viewPlane.rotation.y = -Math.PI / 2;
    this.wallGroups.right.add(viewPlane);

    // Minimalist matte-black aluminum window frame + slender vertical mullion
    const barThick = 0.055;
    const topFrame = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.24, barThick, winW + barThick)), frameMat);
    topFrame.position.set(wallX, winCenterY + winH * 0.5, winCenterZ);
    const botFrame = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.28, barThick + 0.015, winW + barThick)), frameMat);
    botFrame.position.set(wallX - 0.02, winCenterY - winH * 0.5, winCenterZ);
    const lFrame = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.24, winH, barThick)), frameMat);
    lFrame.position.set(wallX, winCenterY, winCenterZ - winW * 0.5);
    const rFrame = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.24, winH, barThick)), frameMat);
    rFrame.position.set(wallX, winCenterY, winCenterZ + winW * 0.5);
    const mullion = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.08, winH, 0.03)), frameMat);
    mullion.position.set(wallX + 0.02, winCenterY, winCenterZ - 0.05);
    this.wallGroups.right.add(topFrame, botFrame, lFrame, rFrame, mullion);

    // Subtle reflective window glass pane
    const glass = new THREE.Mesh(
      this._trackGeo(new THREE.PlaneGeometry(winW, winH)),
      this._trackMat(new THREE.MeshPhysicalMaterial({
        color: 0xcfe0f2,
        transparent: true,
        opacity: 0.12,
        roughness: 0.08,
        metalness: 0.1,
        depthWrite: false,
      })),
    );
    glass.position.set(wallX + 0.04, winCenterY, winCenterZ);
    glass.rotation.y = -Math.PI / 2;
    this.wallGroups.right.add(glass);

    // Natural twilight sky light streaming softly in from the window (unshadowed, 60 FPS safe!)
    const windowLight = new THREE.PointLight(0xdce8f8, 3.6, 10.5, 1.4);
    windowLight.position.set(2.35, 1.78, -1.15);
    this.group.add(windowLight);
    this.windowLights.push({ light: windowLight, baseIntensity: 3.6 });
  }

  _buildCaveRocks() {
    const rockMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.rockTex,
      bumpMap: this.rockBump,
      bumpScale: 0.08,
      roughness: 0.88,
      metalness: 0.04,
      envMapIntensity: 0.58,
    }));

    const rockProtos = [
      this._createRockGeometry(1.1, 0.90, 1.12, 0.95, 0.62),
      this._createRockGeometry(3.7, 0.80, 1.28, 0.78, 0.60),
      this._createRockGeometry(6.4, 0.60, 0.85, 1.38, 0.58),
      this._createRockGeometry(9.2, 0.42, 1.18, 0.65, 0.75),
    ];

    const place = (targetGroup, protoIdx, x, y, z, rx, ry, rz, sx, sy, sz) => {
      const m = new THREE.Mesh(rockProtos[protoIdx], rockMat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      m.scale.set(sx, sy, sz);
      m.castShadow = true;
      m.receiveShadow = true;
      targetGroup.add(m);
      return m;
    };

    // Hug rocks flush to their respective directional walls so cutaway cleanly clears camera view 360°!
    // Left wall rocks
    place(this.wallGroups.left, 2, -3.02, 1.35, -2.55, 0.08, 0.35, 0.04, 0.88, 1.48, 0.82);
    place(this.wallGroups.left, 1, -3.06, 2.38, -1.42, 0.06, 0.72, -0.14, 0.68, 1.10, 0.88);
    place(this.wallGroups.left, 3, -2.92, 0.25, -0.78, 0.0, 1.45, 0.0, 0.75, 0.82, 0.92);

    // Back wall rocks (accenting the architectural slatted panel)
    place(this.wallGroups.back, 2, 0.72, 1.36, -2.98, 0.05, 0.16, 0.06, 0.88, 1.46, 0.65);
    place(this.wallGroups.back, 0, 1.48, 2.52, -2.96, 0.14, -0.4, 0.18, 1.18, 0.70, 0.68);
    place(this.wallGroups.back, 1, 0.80, 0.36, -2.84, -0.03, 0.52, 0.02, 0.78, 0.66, 0.56);
    place(this.wallGroups.back, 1, -1.98, 3.16, -2.72, 0.12, 0.25, 0.04, 1.32, 0.52, 0.72);

    // Right wall rocks (framing the panoramic window edges cleanly without blocking the view!)
    place(this.wallGroups.right, 2, 2.92, 1.55, -2.82, -0.05, 1.12, 0.08, 0.72, 1.48, 0.82);
    place(this.wallGroups.right, 0, 2.86, 2.86, -1.12, 0.10, -0.45, 0.08, 0.75, 0.58, 1.65);
    place(this.wallGroups.right, 3, 2.88, 0.22, -2.55, 0.0, 0.78, 0.0, 0.72, 0.72, 0.78);
  }

  _buildBed() {
    const bedGroup = new THREE.Group();
    bedGroup.name = 'MinimalistDoubleBed';
    bedGroup.position.set(-1.18, 0, -1.52);

    const markBed = (obj) => {
      obj.userData.interactable = 'bed';
      this.interactables.push(obj);
      return obj;
    };

    const oakFrameMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x4b3827,
      roughness: 0.52,
      metalness: 0.04,
      envMapIntensity: 0.65,
    }));
    const mattressMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xcbc5bd,
      map: this.linenTex,
      roughness: 0.90,
      metalness: 0.0,
      envMapIntensity: 0.40,
    }));
    const duvetMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x575553,
      map: this.linenTex,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.38,
    }));
    const pillowMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x999187,
      map: this.linenTex,
      roughness: 0.90,
      metalness: 0.0,
      envMapIntensity: 0.38,
    }));
    const accentMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x6f4a37,
      roughness: 0.90,
      metalness: 0.0,
    }));

    const plinth = new THREE.Mesh(
      this._trackGeo(new THREE.BoxGeometry(1.74, 0.14, 1.98)),
      this._trackMat(new THREE.MeshStandardMaterial({ color: 0x1e1a16, roughness: 0.85 })),
    );
    plinth.position.set(0, 0.07, 0);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    bedGroup.add(markBed(plinth));

    const underGlow = new THREE.Mesh(
      this._trackGeo(new THREE.BoxGeometry(1.82, 0.02, 2.04)),
      this._trackMat(new THREE.MeshBasicMaterial({ color: 0xe6cfa8, transparent: true, opacity: 0.48 })),
    );
    underGlow.position.set(0, 0.145, 0);
    this.coveMats.push(underGlow.material);
    bedGroup.add(underGlow);

    const deck = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(2.06, 0.095, 2.24)), oakFrameMat);
    deck.position.set(0, 0.20, 0);
    deck.castShadow = true;
    deck.receiveShadow = true;
    bedGroup.add(markBed(deck));

    const headboard = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(2.06, 0.62, 0.08)), oakFrameMat);
    headboard.position.set(0, 0.56, -1.08);
    headboard.castShadow = true;
    headboard.receiveShadow = true;
    bedGroup.add(markBed(headboard));

    const mattress = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(1.78, 0.21, 2.02)), mattressMat);
    mattress.position.set(0, 0.352, -0.02);
    mattress.castShadow = true;
    mattress.receiveShadow = true;
    bedGroup.add(markBed(mattress));

    const duvetGeo = new THREE.BoxGeometry(1.86, 0.11, 1.18, 12, 2, 10);
    const dp = duvetGeo.attributes.position;
    for (let i = 0; i < dp.count; i++) {
      const x = dp.getX(i);
      const y = dp.getY(i);
      const z = dp.getZ(i);
      const edge = Math.max(Math.abs(x) / 0.93, Math.abs(z) / 0.59);
      const puff = y > 0 ? Math.sin(x * 3.1) * 0.012 + Math.cos(z * 3.6) * 0.01 + (1 - Math.pow(edge, 3)) * 0.022 : 0;
      const droop = edge > 0.9 ? -0.042 : 0;
      dp.setY(i, y + puff + droop);
    }
    duvetGeo.computeVertexNormals();
    this._trackGeo(duvetGeo);
    const duvet = new THREE.Mesh(duvetGeo, duvetMat);
    duvet.position.set(0, 0.478, 0.42);
    duvet.castShadow = true;
    duvet.receiveShadow = true;
    bedGroup.add(markBed(duvet));

    const fold = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(1.83, 0.048, 0.22)), mattressMat);
    fold.position.set(0, 0.476, -0.14);
    fold.rotation.x = 0.05;
    fold.castShadow = true;
    fold.receiveShadow = true;
    bedGroup.add(markBed(fold));

    const makePillow = (w, h, d) => {
      const pGeo = new THREE.BoxGeometry(w, h, d, 8, 4, 6);
      const pp = pGeo.attributes.position;
      for (let i = 0; i < pp.count; i++) {
        const px = pp.getX(i) / (w * 0.5);
        const py = pp.getY(i) / (h * 0.5);
        const pz = pp.getZ(i) / (d * 0.5);
        const inflate = Math.max(0.28, Math.cos(px * 1.15) * Math.cos(pz * 1.15));
        pp.setY(i, py * (h * 0.5) * (0.45 + 0.72 * inflate));
      }
      pGeo.computeVertexNormals();
      return this._trackGeo(pGeo);
    };

    const bigPillowGeo = makePillow(0.72, 0.16, 0.44);
    [-0.44, 0.44].forEach((px) => {
      const p = new THREE.Mesh(bigPillowGeo, pillowMat);
      p.position.set(px, 0.515, -0.78);
      p.rotation.x = 0.09;
      p.castShadow = true;
      p.receiveShadow = true;
      bedGroup.add(markBed(p));
    });

    const smallPillowGeo = makePillow(0.42, 0.13, 0.30);
    [-0.36, 0.36].forEach((px, idx) => {
      const p = new THREE.Mesh(smallPillowGeo, accentMat);
      p.position.set(px, 0.525, -0.52);
      p.rotation.set(0.22, idx === 0 ? 0.1 : -0.1, 0);
      p.castShadow = true;
      p.receiveShadow = true;
      bedGroup.add(markBed(p));
    });

    this.group.add(bedGroup);
  }

  _buildNightstandAndLamp() {
    const nsGroup = new THREE.Group();
    nsGroup.position.set(-2.55, 0, -2.02);

    const stoneMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x32302d,
      roughness: 0.74,
      metalness: 0.08,
    }));
    const block = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.48, 0.42, 0.46)), stoneMat);
    block.position.y = 0.21;
    block.castShadow = true;
    block.receiveShadow = true;
    nsGroup.add(block);

    // Scandinavian minimalist table lamp (matte black metal base + frosted alabaster glass globe)
    const metalMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x16171a,
      roughness: 0.38,
      metalness: 0.78,
    }));
    const base = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.085, 0.098, 0.028, 20)), metalMat);
    base.position.set(0.04, 0.434, 0.02);
    nsGroup.add(base);

    const stem = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.012, 0.014, 0.22, 12)), metalMat);
    stem.position.set(0.04, 0.54, 0.02);
    nsGroup.add(stem);

    const globeMat = this._trackMat(new THREE.MeshBasicMaterial({ color: 0xfbe8cf }));
    this.lampGlowMats.push(globeMat);
    const globe = new THREE.Mesh(this._trackGeo(new THREE.SphereGeometry(0.092, 20, 16)), globeMat);
    globe.position.set(0.04, 0.71, 0.02);
    nsGroup.add(globe);

    // Soft ambient warm-neutral lamp PointLight (NO shadow map, NO fire flicker!)
    const lampLight = new THREE.PointLight(0xffe1bc, 2.2, 6.8, 1.7);
    lampLight.position.set(-2.45, 0.85, -1.92);
    this.group.add(lampLight);
    this.windowLights.push({ light: lampLight, baseIntensity: 2.2 });

    this.group.add(nsGroup);
  }

  _buildSideTableAndBowl() {
    const tbl = new THREE.Group();
    tbl.position.set(1.55, 0, 0.35);

    const markFood = (obj) => {
      obj.userData.interactable = 'food';
      this.interactables.push(obj);
      return obj;
    };

    const woodMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x4b3827,
      roughness: 0.55,
      metalness: 0.04,
    }));
    const top = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.28, 0.26, 0.045, 24)), woodMat);
    top.position.y = 0.52;
    top.castShadow = true;
    top.receiveShadow = true;
    tbl.add(markFood(top));

    const stem = new THREE.Mesh(
      this._trackGeo(new THREE.CylinderGeometry(0.11, 0.16, 0.5, 20)),
      this._trackMat(new THREE.MeshStandardMaterial({ color: 0x262422, roughness: 0.78 })),
    );
    stem.position.y = 0.25;
    stem.castShadow = true;
    stem.receiveShadow = true;
    tbl.add(markFood(stem));

    this.foodBowlGroup = new THREE.Group();
    this.foodBowlGroup.position.set(0, 0.545, 0);
    const bowlMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x2a2928, roughness: 0.40, metalness: 0.16 }));
    const bowl = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.125, 0.072, 0.095, 20)), bowlMat);
    bowl.position.y = 0.048;
    bowl.castShadow = true;
    this.foodBowlGroup.add(markFood(bowl));

    const broth = new THREE.Mesh(
      this._trackGeo(new THREE.CircleGeometry(0.112, 20)),
      this._trackMat(new THREE.MeshStandardMaterial({
        color: 0xb97434,
        roughness: 0.20,
        emissive: 0x3b1b06,
        emissiveIntensity: 0.35,
      })),
    );
    broth.rotation.x = -Math.PI / 2;
    broth.position.y = 0.088;
    this.foodBowlGroup.add(broth);

    const stickGeo = this._trackGeo(new THREE.CylinderGeometry(0.004, 0.006, 0.24, 6));
    const stickMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x9b7249, roughness: 0.6 }));
    [-0.012, 0.012].forEach((offset) => {
      const st = new THREE.Mesh(stickGeo, stickMat);
      st.rotation.z = Math.PI / 2;
      st.rotation.y = 0.22;
      st.position.set(0.02, 0.1, 0.095 + offset);
      this.foodBowlGroup.add(st);
    });

    tbl.add(this.foodBowlGroup);
    this.group.add(tbl);
  }

  triggerFoodPulse() {
    this.foodPulseTime = 1.6;
  }

  setSleepDimming(isSleeping) {
    this.targetDimFactor = isSleeping ? 0.52 : 1.0;
  }

  clampWalkPoint(x, z) {
    let cx = Math.max(this.bounds.minX, Math.min(this.bounds.maxX, x));
    let cz = Math.max(this.bounds.minZ, Math.min(this.bounds.maxZ, z));
    const b = this.bedObstacle;
    if (cx > b.minX && cx < b.maxX && cz > b.minZ && cz < b.maxZ) {
      const dxRight = Math.abs(b.maxX - cx);
      const dzFront = Math.abs(b.maxZ - cz);
      if (dxRight <= dzFront) {
        cx = b.maxX + 0.18;
      } else {
        cz = b.maxZ + 0.18;
      }
    }
    return { x: cx, z: cz };
  }

  /**
   * Updates cutaway visibility for 360° unobstructed orbit, dim lighting, and food bowl feedback.
   */
  update(elapsed, dt = 0.016, camera = null) {
    if (!this.group.visible) return;
    const safeDt = Math.min(dt, 0.05);
    this.dimFactor += (this.targetDimFactor - this.dimFactor) * (1 - Math.exp(-3.0 * safeDt));

    // Smooth cutaway walls/rocks when orbiting around the room (hysteresis prevents flicker!)
    if (camera) {
      const cp = camera.position;
      if (this.wallGroups.back.visible && cp.z < -2.10) this.wallGroups.back.visible = false;
      else if (!this.wallGroups.back.visible && cp.z > -1.75) this.wallGroups.back.visible = true;

      if (this.wallGroups.left.visible && cp.x < -2.20) this.wallGroups.left.visible = false;
      else if (!this.wallGroups.left.visible && cp.x > -1.85) this.wallGroups.left.visible = true;

      if (this.wallGroups.right.visible && cp.x > 2.20) this.wallGroups.right.visible = false;
      else if (!this.wallGroups.right.visible && cp.x < 1.85) this.wallGroups.right.visible = true;
    }

    for (const wl of this.windowLights) {
      wl.light.intensity = wl.baseIntensity * this.dimFactor;
    }
    for (const cm of this.coveMats) {
      cm.color.setRGB(0.90 * this.dimFactor, 0.81 * this.dimFactor, 0.69 * this.dimFactor);
    }
    for (const lm of this.lampGlowMats) {
      lm.color.setRGB(0.98 * (0.45 + 0.55 * this.dimFactor), 0.91 * (0.45 + 0.55 * this.dimFactor), 0.81 * (0.45 + 0.55 * this.dimFactor));
    }
    if (this.windowViewMat) {
      const tint = 0.42 + 0.58 * this.dimFactor;
      this.windowViewMat.color.setRGB(tint, tint, tint * 1.04);
    }
    if (this.windowFloorWashMat) {
      this.windowFloorWashMat.opacity = 0.85 * this.dimFactor;
    }

    if (this.foodBowlGroup && this.foodPulseTime > 0) {
      this.foodPulseTime = Math.max(0, this.foodPulseTime - safeDt);
      const p = 1.0 + Math.sin(this.foodPulseTime * 10.0) * 0.1 * (this.foodPulseTime / 1.6);
      this.foodBowlGroup.scale.setScalar(p);
    } else if (this.foodBowlGroup) {
      this.foodBowlGroup.scale.setScalar(1.0);
    }
  }

  dispose() {
    this.envRT?.dispose();
    this.textures.forEach((t) => t.dispose());
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
  }
}
