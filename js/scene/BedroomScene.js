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
    this.timeOfDay = 'dusk';
    this.rainEnabled = true;
    this.isCloudy = false;
    this.rainPoints = null;
    this.rainSpeeds = null;
    this.windowPointLight = null;
    this.lampPointLight = null;
    this.foodBowlGroup = null;
    this.foodPulseTime = 0;
    this.fridgeGroup = null;
    this.fridgeDoorPivot = null;
    this.fridgeOpenTimer = 0;
    this.fridgeDoorAngle = 0;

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
    this.fridgeObstacle = { minX: 1.54, maxX: 2.38, minZ: -3.00, maxZ: -2.08 };
    this.fridgeAnchor = new THREE.Vector3(1.65, 0, -1.65);
    this.officeDoorAnchor = new THREE.Vector3(-2.18, 0, 0.88);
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
    this._buildBalcony();
    this._buildRain();
    this._buildCaveRocks();
    this._buildBed();
    this._buildNightstandAndLamp();
    this._buildSideTableAndBowl();
    this._buildFrigobar();
    this._buildOfficeDoor();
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
    this.concreteTex = this._makeConcreteTexture();
    this.rugTex = this._makeRugTexture();
    this.linenTex = this._makeLinenTexture();
    this.windowViewTexDusk = this._makeSereneLandscapeTexture('dusk');
    this.windowViewTexNight = this._makeSereneLandscapeTexture('night');
    this.windowViewTex = this.windowViewTexDusk;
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

  _makeConcreteTexture() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    const rand = this._seededRand(512);
    ctx.fillStyle = '#2b2e33';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 900; i++) {
      const x = rand() * 256;
      const y = rand() * 256;
      const r = 1 + rand() * 4.5;
      const shade = 34 + Math.round(rand() * 24);
      ctx.fillStyle = `rgba(${shade},${shade + 2},${shade + 6},${0.08 + rand() * 0.14})`;
      ctx.fillRect(x, y, r, r);
    }
    // Subtle architectural slab joints
    ctx.strokeStyle = 'rgba(14, 16, 20, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 128);
    ctx.lineTo(256, 128);
    ctx.stroke();
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 3);
    return this._trackTex(tex);
  }

  /**
   * Tranquil misty Nordic dusk/night mountain & lake landscape painted procedurally on 1024x512 canvas.
   */
  _makeSereneLandscapeTexture(mode = 'dusk') {
    const isNight = mode === 'night';
    const isDay = mode === 'day';
    const W = 1024;
    const H = 512;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d');
    const rand = this._seededRand(isNight ? 909 : isDay ? 505 : 707);

    // Sky gradient: crisp Nordic blue day vs warm amber dusk vs moonlit midnight
    const sky = ctx.createLinearGradient(0, 0, 0, H * 0.66);
    if (isNight) {
      sky.addColorStop(0.0, '#070b15');
      sky.addColorStop(0.40, '#101a2e');
      sky.addColorStop(0.76, '#1e2e46');
      sky.addColorStop(1.0, '#364d6c');
    } else if (isDay) {
      sky.addColorStop(0.0, '#588bc2');
      sky.addColorStop(0.42, '#82b0dc');
      sky.addColorStop(0.76, '#bed6ec');
      sky.addColorStop(1.0, '#dfeef8');
    } else {
      sky.addColorStop(0.0, '#1e2c42');
      sky.addColorStop(0.36, '#465972');
      sky.addColorStop(0.72, '#a3979a');
      sky.addColorStop(1.0, '#f0cfa5');
    }
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H * 0.68);

    // Subtle stars at night
    if (isNight) {
      for (let i = 0; i < 120; i++) {
        const sx = rand() * W;
        const sy = rand() * H * 0.48;
        const sr = 0.6 + rand() * 1.4;
        ctx.fillStyle = `rgba(220, 234, 255, ${0.25 + rand() * 0.65})`;
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Soft glow (crisp sun by day / low sun haze at dusk / moon halo at night)
    const glowX = isNight ? W * 0.64 : isDay ? W * 0.68 : W * 0.58;
    const glowY = isNight ? H * 0.25 : isDay ? H * 0.22 : H * 0.46;
    const glow = ctx.createRadialGradient(glowX, glowY, isNight ? 10 : 18, glowX, glowY, isNight ? 210 : isDay ? 280 : 300);
    if (isNight) {
      glow.addColorStop(0.0, 'rgba(218, 234, 255, 0.85)');
      glow.addColorStop(0.28, 'rgba(130, 168, 224, 0.30)');
      glow.addColorStop(1.0, 'rgba(80, 118, 178, 0.0)');
    } else if (isDay) {
      glow.addColorStop(0.0, 'rgba(255, 253, 245, 0.96)');
      glow.addColorStop(0.32, 'rgba(228, 242, 255, 0.46)');
      glow.addColorStop(1.0, 'rgba(180, 215, 245, 0.0)');
    } else {
      glow.addColorStop(0.0, 'rgba(255, 236, 204, 0.90)');
      glow.addColorStop(0.36, 'rgba(242, 198, 152, 0.38)');
      glow.addColorStop(1.0, 'rgba(242, 198, 152, 0.0)');
    }
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H * 0.68);

    // Subtle moon disc at night or soft sun disc by day
    if (isNight) {
      ctx.fillStyle = '#edf4ff';
      ctx.beginPath();
      ctx.arc(glowX, glowY, 17, 0, Math.PI * 2);
      ctx.fill();
    } else if (isDay) {
      ctx.fillStyle = 'rgba(255, 254, 248, 0.92)';
      ctx.beginPath();
      ctx.arc(glowX, glowY, 22, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle wispy clouds
    for (let i = 0; i < (isDay ? 20 : 16); i++) {
      const cx = rand() * W;
      const cy = H * (0.12 + rand() * 0.34);
      const cw = 90 + rand() * 220;
      const ch = 10 + rand() * 28;
      const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, cw * 0.5);
      cg.addColorStop(
        0,
        isNight
          ? 'rgba(155, 180, 220, 0.09)'
          : isDay
            ? 'rgba(255, 255, 255, 0.30)'
            : 'rgba(248, 228, 208, 0.17)',
      );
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

    drawRidge(H * 0.57, 74, 2.2, isNight ? '#1b273a' : isDay ? '#7f98b2' : '#5f697a', 0.5);
    const mist1 = ctx.createLinearGradient(0, H * 0.44, 0, H * 0.64);
    mist1.addColorStop(0, 'rgba(218, 224, 230, 0.0)');
    mist1.addColorStop(1, isNight ? 'rgba(105, 134, 178, 0.28)' : isDay ? 'rgba(224, 238, 250, 0.46)' : 'rgba(226, 214, 206, 0.44)');
    ctx.fillStyle = mist1;
    ctx.fillRect(0, H * 0.44, W, H * 0.22);

    drawRidge(H * 0.62, 54, 2.9, isNight ? '#121b28' : isDay ? '#566f87' : '#3a4654', 2.1);

    // Distant pine/forest shoreline silhouettes
    ctx.fillStyle = isNight ? '#0a1018' : isDay ? '#2d454c' : '#1e2830';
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
    if (isNight) {
      lake.addColorStop(0.0, '#2a3c58');
      lake.addColorStop(0.30, '#172336');
      lake.addColorStop(0.72, '#0e1624');
      lake.addColorStop(1.0, '#090f18');
    } else if (isDay) {
      lake.addColorStop(0.0, '#96bbd8');
      lake.addColorStop(0.28, '#5f8bb0');
      lake.addColorStop(0.70, '#3a6282');
      lake.addColorStop(1.0, '#26445d');
    } else {
      lake.addColorStop(0.0, '#858a94');
      lake.addColorStop(0.28, '#4c596a');
      lake.addColorStop(0.7, '#283340');
      lake.addColorStop(1.0, '#182028');
    }
    ctx.fillStyle = lake;
    ctx.fillRect(0, H * 0.65, W, H * 0.35);

    // Horizon reflection streak on water
    const refl = ctx.createRadialGradient(glowX, H * 0.70, 8, glowX, H * 0.79, 250);
    refl.addColorStop(
      0.0,
      isNight
        ? 'rgba(182, 212, 252, 0.44)'
        : isDay
          ? 'rgba(244, 250, 255, 0.62)'
          : 'rgba(248, 214, 174, 0.52)',
    );
    refl.addColorStop(1.0, 'rgba(245, 226, 198, 0.0)');
    ctx.fillStyle = refl;
    ctx.fillRect(0, H * 0.65, W, H * 0.35);

    // Subtle water ripples
    for (let i = 0; i < 60; i++) {
      const ry = H * (0.67 + rand() * 0.31);
      const rx = rand() * W;
      const rw = 20 + rand() * 110;
      ctx.fillStyle = isNight
        ? `rgba(176, 208, 250, ${0.04 + rand() * 0.06})`
        : isDay
          ? `rgba(240, 248, 255, ${0.08 + rand() * 0.12})`
          : `rgba(232, 222, 212, ${0.03 + rand() * 0.06})`;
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

    // === RIGHT WALL + LOW-SILL PANORAMIC BALCONY WINDOW (cutaway when camera passes x > 2.20) ===
    const wallX = 3.05;
    const winW = 2.72;
    const winH = 2.28;
    const winCenterZ = -1.15;
    const winCenterY = 1.38; // sill at y=0.24m, top at y=2.52m so balcony & railing show clearly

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

    // Distant serene landscape backdrop pushed outward beyond balcony for real 3D depth
    const viewMat = this._trackMat(new THREE.MeshBasicMaterial({
      map: this.windowViewTex,
      side: THREE.DoubleSide,
    }));
    this.windowViewMat = viewMat;
    const viewPlane = new THREE.Mesh(this._trackGeo(new THREE.PlaneGeometry(8.4, 5.4)), viewMat);
    viewPlane.position.set(wallX + 4.2, 1.85, winCenterZ);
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
        opacity: 0.11,
        roughness: 0.08,
        metalness: 0.1,
        depthWrite: false,
      })),
    );
    glass.position.set(wallX + 0.04, winCenterY, winCenterZ);
    glass.rotation.y = -Math.PI / 2;
    this.wallGroups.right.add(glass);

    // Natural twilight/moon sky light streaming softly in from the window (unshadowed, 60 FPS safe)
    const windowLight = new THREE.PointLight(0xffdfc0, 3.8, 10.5, 1.4);
    windowLight.position.set(2.35, 1.68, -1.15);
    this.group.add(windowLight);
    this.windowPointLight = windowLight;
    this.windowLights.push({ light: windowLight, baseIntensity: 3.8, kind: 'window' });
  }

  _buildBalcony() {
    const wallX = 3.05;
    const winCenterZ = -1.15;

    const concreteMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.concreteTex,
      roughness: 0.72,
      metalness: 0.08,
      envMapIntensity: 0.65,
    }));
    const railMetalMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x121418,
      roughness: 0.34,
      metalness: 0.80,
    }));
    const smokedGlassMat = this._trackMat(new THREE.MeshPhysicalMaterial({
      color: 0x16202c,
      transparent: true,
      opacity: 0.36,
      roughness: 0.08,
      metalness: 0.18,
      depthWrite: false,
      side: THREE.DoubleSide,
    }));

    // Narrow dark architectural concrete balcony slab (flush at y = 0.0)
    const slab = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(1.36, 0.14, 3.30)), concreteMat);
    slab.position.set(wallX + 0.74, -0.07, winCenterZ);
    slab.receiveShadow = true;
    this.wallGroups.right.add(slab);

    // Subtle wet/polished reflection band near outer edge of the balcony floor
    const edgeSheenMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x242c38,
      roughness: 0.14,
      metalness: 0.30,
      envMapIntensity: 1.45,
      transparent: true,
      opacity: 0.68,
    }));
    const edgeSheen = new THREE.Mesh(this._trackGeo(new THREE.PlaneGeometry(0.52, 3.24)), edgeSheenMat);
    edgeSheen.rotation.x = -Math.PI / 2;
    edgeSheen.position.set(wallX + 1.14, 0.003, winCenterZ);
    this.wallGroups.right.add(edgeSheen);

    // Matte-black metal railing (front handrail, bottom channel, 4 posts, side return rails)
    const topRail = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.045, 0.038, 3.26)), railMetalMat);
    topRail.position.set(wallX + 1.38, 1.04, winCenterZ);
    const botRail = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.05, 0.04, 3.26)), railMetalMat);
    botRail.position.set(wallX + 1.38, 0.02, winCenterZ);
    this.wallGroups.right.add(topRail, botRail);

    const postGeo = this._trackGeo(new THREE.BoxGeometry(0.036, 1.04, 0.036));
    [-2.74, -1.68, -0.62, 0.44].forEach((pz) => {
      const post = new THREE.Mesh(postGeo, railMetalMat);
      post.position.set(wallX + 1.38, 0.52, pz);
      this.wallGroups.right.add(post);
    });

    const sideRailGeo = this._trackGeo(new THREE.BoxGeometry(1.30, 0.036, 0.04));
    [-2.74, 0.44].forEach((sz) => {
      const sTop = new THREE.Mesh(sideRailGeo, railMetalMat);
      sTop.position.set(wallX + 0.72, 1.04, sz);
      this.wallGroups.right.add(sTop);
    });

    // Smoked glass balustrade panels (front + sides)
    const frontGlass = new THREE.Mesh(this._trackGeo(new THREE.PlaneGeometry(3.20, 0.96)), smokedGlassMat);
    frontGlass.position.set(wallX + 1.36, 0.54, winCenterZ);
    frontGlass.rotation.y = -Math.PI / 2;
    this.wallGroups.right.add(frontGlass);

    const sideGlassGeo = this._trackGeo(new THREE.PlaneGeometry(1.28, 0.96));
    [-2.74, 0.44].forEach((sz) => {
      const sg = new THREE.Mesh(sideGlassGeo, smokedGlassMat);
      sg.position.set(wallX + 0.72, 0.54, sz);
      this.wallGroups.right.add(sg);
    });

    // Minimalist dark concrete overhang canopy framing the balcony top
    const canopy = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(1.42, 0.12, 3.45)), concreteMat);
    canopy.position.set(wallX + 0.74, 2.74, winCenterZ);
    this.wallGroups.right.add(canopy);
  }

  _buildRain() {
    const c = document.createElement('canvas');
    c.width = 16;
    c.height = 64;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(8, 0, 8, 64);
    g.addColorStop(0.0, 'rgba(205, 224, 250, 0.0)');
    g.addColorStop(0.35, 'rgba(210, 228, 252, 0.55)');
    g.addColorStop(0.85, 'rgba(225, 238, 255, 0.92)');
    g.addColorStop(1.0, 'rgba(225, 238, 255, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(6, 0, 4, 64);
    const rainTex = this._trackTex(new THREE.CanvasTexture(c));

    const count = 240;
    const rand = this._seededRand(2026);
    const positions = new Float32Array(count * 3);
    const speeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      positions[i * 3 + 0] = 3.42 + rand() * 2.13;
      positions[i * 3 + 1] = 0.05 + rand() * 3.20;
      positions[i * 3 + 2] = -2.85 + rand() * 3.45;
      speeds[i] = 4.6 + rand() * 2.4;
    }

    const geo = this._trackGeo(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = this._trackMat(new THREE.PointsMaterial({
      color: 0xd0e2fa,
      map: rainTex,
      size: 0.085,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
    const points = new THREE.Points(geo, mat);
    points.name = 'BalconyRain';
    points.visible = this.rainEnabled;
    this.rainPoints = points;
    this.rainMat = mat;
    this.rainSpeeds = speeds;
    this.wallGroups.right.add(points);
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

    // Right wall rocks (tall corner column seated cleanly below y=0 with ZERO gap above floor!)
    place(this.wallGroups.right, 2, 2.92, 1.24, -2.82, -0.02, 1.12, 0.04, 0.76, 2.48, 0.84);
    place(this.wallGroups.right, 0, 2.86, 2.86, -1.12, 0.10, -0.45, 0.08, 0.75, 0.58, 1.65);
    place(this.wallGroups.right, 3, 2.84, 0.20, -2.52, 0.0, 0.78, 0.0, 0.72, 0.72, 0.78);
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
    this.lampPointLight = lampLight;
    this.windowLights.push({ light: lampLight, baseIntensity: 2.2, kind: 'lamp' });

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

  _makeFridgeDisplayTex() {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 48;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#070a0f';
    ctx.fillRect(0, 0, 128, 48);
    ctx.strokeStyle = 'rgba(130, 210, 255, 0.32)';
    ctx.lineWidth = 2;
    ctx.strokeRect(2, 2, 124, 44);
    ctx.fillStyle = '#9fe4ff';
    ctx.font = 'bold 26px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('04°C', 64, 25);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return this._trackTex(tex);
  }

  _makeBottleLabelTex(title, bgHex, accentHex, textHex = '#f2f6fb') {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 64;
    const ctx = c.getContext('2d');
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, 128, 64);
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 0, 128, 10);
    ctx.fillRect(0, 54, 128, 10);
    ctx.fillStyle = textHex;
    ctx.font = '700 20px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, 64, 33);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return this._trackTex(tex);
  }

  _buildFrigobar() {
    const fGroup = new THREE.Group();
    fGroup.name = 'NordicMinibar';
    fGroup.position.set(1.96, 0, -2.60);
    fGroup.rotation.y = -0.14;

    const markFridge = (obj) => {
      obj.userData.interactable = 'fridge';
      this.interactables.push(obj);
      return obj;
    };

    const bodyMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x17191f,
      roughness: 0.42,
      metalness: 0.56,
      envMapIntensity: 0.9,
    }));
    const innerMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x1f2834,
      roughness: 0.50,
      metalness: 0.25,
      emissive: 0x102230,
      emissiveIntensity: 0.52,
    }));
    const metalMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xaab2bd,
      roughness: 0.28,
      metalness: 0.88,
      envMapIntensity: 1.35,
    }));
    const shelfGlassMat = this._trackMat(new THREE.MeshPhysicalMaterial({
      color: 0xcfe8fa,
      transparent: true,
      opacity: 0.34,
      roughness: 0.08,
      metalness: 0.06,
      depthWrite: false,
    }));

    // 4 subtle feet
    const footGeo = this._trackGeo(new THREE.CylinderGeometry(0.022, 0.026, 0.032, 10));
    [[-0.23, -0.19], [0.23, -0.19], [-0.23, 0.19], [0.23, 0.19]].forEach(([fx, fz]) => {
      const foot = new THREE.Mesh(footGeo, metalMat);
      foot.position.set(fx, 0.016, fz);
      fGroup.add(foot);
    });

    // Hollow outer cabinet (no Z-fighting, clean visible interior shelves)
    const addBox = (w, h, d, mat, x, y, z, interact = true, cast = true) => {
      const m = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
      m.position.set(x, y, z);
      m.castShadow = cast;
      m.receiveShadow = true;
      if (interact) markFridge(m);
      fGroup.add(m);
      return m;
    };

    // Base, top, back, left, right walls
    addBox(0.58, 0.05, 0.50, bodyMat, 0, 0.055, 0);
    addBox(0.58, 0.05, 0.50, bodyMat, 0, 0.825, 0);
    addBox(0.58, 0.72, 0.045, bodyMat, 0, 0.44, -0.228);
    addBox(0.045, 0.72, 0.50, bodyMat, -0.268, 0.44, 0);
    addBox(0.045, 0.72, 0.50, bodyMat, 0.268, 0.44, 0);

    // Brushed dark cool-lit interior lining
    addBox(0.49, 0.012, 0.42, innerMat, 0, 0.086, -0.01, false, false);
    addBox(0.49, 0.71, 0.012, innerMat, 0, 0.44, -0.20, false, false);
    addBox(0.012, 0.71, 0.42, innerMat, -0.24, 0.44, -0.01, false, false);
    addBox(0.012, 0.71, 0.42, innerMat, 0.24, 0.44, -0.01, false, false);

    // Cold LED strip at interior ceiling (emissive MeshBasicMaterial — zero extra lights!)
    const ledMat = this._trackMat(new THREE.MeshBasicMaterial({ color: 0xd4f0ff }));
    const ledBar = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.42, 0.012, 0.028)), ledMat);
    ledBar.position.set(0, 0.79, 0.14);
    fGroup.add(ledBar);
    const ledSideMat = this._trackMat(new THREE.MeshBasicMaterial({ color: 0x9fdcff, transparent: true, opacity: 0.72 }));
    [-0.225, 0.225].forEach((lx) => {
      const sideLed = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.008, 0.62, 0.014)), ledSideMat);
      sideLed.position.set(lx, 0.46, 0.18);
      fGroup.add(sideLed);
    });

    // Two tempered glass shelves with slim steel front trim
    [0.34, 0.56].forEach((sy) => {
      const shelf = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.48, 0.010, 0.39)), shelfGlassMat);
      shelf.position.set(0, sy, -0.005);
      fGroup.add(shelf);
      const trim = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.48, 0.014, 0.014)), metalMat);
      trim.position.set(0, sy, 0.188);
      fGroup.add(trim);
    });

    // Reusable lathe bottle profile (normalized height ~0.18m)
    const bottlePts = [
      new THREE.Vector2(0.001, 0.0),
      new THREE.Vector2(0.032, 0.0),
      new THREE.Vector2(0.034, 0.014),
      new THREE.Vector2(0.034, 0.105),
      new THREE.Vector2(0.027, 0.130),
      new THREE.Vector2(0.013, 0.156),
      new THREE.Vector2(0.013, 0.180),
      new THREE.Vector2(0.001, 0.180),
    ];
    const bottleGeo = this._trackGeo(new THREE.LatheGeometry(bottlePts, 14));
    const capGeo = this._trackGeo(new THREE.CylinderGeometry(0.0145, 0.0145, 0.018, 12));
    const labelGeo = this._trackGeo(new THREE.CylinderGeometry(0.0352, 0.0352, 0.044, 14, 1, true));
    const liqGeo = this._trackGeo(new THREE.CylinderGeometry(0.029, 0.029, 0.10, 12));

    const waterGlassMat = this._trackMat(new THREE.MeshPhysicalMaterial({
      color: 0xd0ecff,
      transparent: true,
      opacity: 0.44,
      roughness: 0.08,
      metalness: 0.04,
      depthWrite: false,
    }));
    const waterLiqMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x7bc6f0,
      transparent: true,
      opacity: 0.65,
      roughness: 0.15,
      emissive: 0x1e5c82,
      emissiveIntensity: 0.28,
    }));
    const waterCapMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x2c8fd6, roughness: 0.35 }));
    const waterLabelMat = this._trackMat(new THREE.MeshStandardMaterial({
      map: this._makeBottleLabelTex('H2O', '#132536', '#4dc3ff'),
      roughness: 0.45,
    }));

    const gasGlassMat = this._trackMat(new THREE.MeshPhysicalMaterial({
      color: 0x2f7d5e,
      transparent: true,
      opacity: 0.68,
      roughness: 0.08,
      metalness: 0.08,
    }));
    const gasCapMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xcbd5df, roughness: 0.25, metalness: 0.9 }));
    const gasLabelMat = this._trackMat(new THREE.MeshStandardMaterial({
      map: this._makeBottleLabelTex('GÁS', '#102920', '#79e0b5'),
      roughness: 0.45,
    }));

    const coffeeMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x3b2316, roughness: 0.24, metalness: 0.08 }));
    const coffeeCapMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x121215, roughness: 0.42 }));
    const coffeeLabelMat = this._trackMat(new THREE.MeshStandardMaterial({
      map: this._makeBottleLabelTex('ICED', '#1c1410', '#d8a26a'),
      roughness: 0.5,
    }));

    const mateMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xb97728,
      roughness: 0.20,
      transparent: true,
      opacity: 0.86,
      emissive: 0x3a2006,
      emissiveIntensity: 0.25,
    }));
    const mateCapMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x1d4a30, roughness: 0.45 }));
    const mateLabelMat = this._trackMat(new THREE.MeshStandardMaterial({
      map: this._makeBottleLabelTex('MATE', '#1b2b1d', '#e8aa46'),
      roughness: 0.45,
    }));

    const placeBottle = (parent, x, y, z, glassMat, capMat, labelMat, liqMat = null, scaleY = 1.0, scaleXZ = 1.0) => {
      const b = new THREE.Group();
      b.position.set(x, y, z);
      b.scale.set(scaleXZ, scaleY, scaleXZ);
      const body = new THREE.Mesh(bottleGeo, glassMat);
      b.add(body);
      if (liqMat) {
        const liq = new THREE.Mesh(liqGeo, liqMat);
        liq.position.y = 0.056;
        b.add(liq);
      }
      const lbl = new THREE.Mesh(labelGeo, labelMat);
      lbl.position.y = 0.064;
      b.add(lbl);
      const cap = new THREE.Mesh(capGeo, capMat);
      cap.position.y = 0.184;
      b.add(cap);
      parent.add(b);
      return b;
    };

    // Upper shelf (y=0.565): 3 Mineral Water + 2 Sparkling Water
    placeBottle(fGroup, -0.17, 0.565, 0.06, waterGlassMat, waterCapMat, waterLabelMat, waterLiqMat, 0.96, 0.96);
    placeBottle(fGroup, -0.09, 0.565, 0.08, waterGlassMat, waterCapMat, waterLabelMat, waterLiqMat, 0.96, 0.96);
    placeBottle(fGroup, -0.01, 0.565, 0.05, waterGlassMat, waterCapMat, waterLabelMat, waterLiqMat, 0.96, 0.96);
    placeBottle(fGroup, 0.09, 0.565, 0.07, gasGlassMat, gasCapMat, gasLabelMat, null, 0.94, 0.94);
    placeBottle(fGroup, 0.17, 0.565, 0.05, gasGlassMat, gasCapMat, gasLabelMat, null, 0.94, 0.94);

    // Lower shelf (y=0.345): 2 Iced Coffee + 2 Chá Mate + 3 Slim Energy Zero cans
    placeBottle(fGroup, -0.17, 0.345, 0.06, coffeeMat, coffeeCapMat, coffeeLabelMat, null, 0.88, 0.92);
    placeBottle(fGroup, -0.09, 0.345, 0.08, coffeeMat, coffeeCapMat, coffeeLabelMat, null, 0.88, 0.92);
    placeBottle(fGroup, -0.01, 0.345, 0.05, mateMat, mateCapMat, mateLabelMat, null, 0.88, 0.92);
    placeBottle(fGroup, 0.06, 0.345, 0.08, mateMat, mateCapMat, mateLabelMat, null, 0.88, 0.92);

    const canGeo = this._trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 0.138, 12));
    const canRimGeo = this._trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.010, 12));
    const canBandGeo = this._trackGeo(new THREE.CylinderGeometry(0.0258, 0.0258, 0.020, 12));
    const canMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x101216, roughness: 0.28, metalness: 0.82 }));
    const canAccentMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x35e0ff,
      emissive: 0x0b7b99,
      emissiveIntensity: 0.55,
      roughness: 0.25,
    }));
    [[0.13, 0.09], [0.185, 0.06], [0.155, -0.02]].forEach(([cx, cz]) => {
      const can = new THREE.Mesh(canGeo, canMat);
      can.position.set(cx, 0.345 + 0.069, cz);
      const top = new THREE.Mesh(canRimGeo, metalMat);
      top.position.y = 0.070;
      const band = new THREE.Mesh(canBandGeo, canAccentMat);
      band.position.y = 0.025;
      can.add(top, band);
      fGroup.add(can);
    });

    // Bottom interior (y=0.092): 1.5L large water bottle + glass carafe
    placeBottle(fGroup, -0.10, 0.092, 0.04, waterGlassMat, waterCapMat, waterLabelMat, waterLiqMat, 1.22, 1.32);
    placeBottle(fGroup, 0.09, 0.092, 0.05, waterGlassMat, gasCapMat, waterLabelMat, waterLiqMat, 1.08, 1.18);

    // Smoked glass front door hinged on left edge (pivots smoothly when opened!)
    const pivot = new THREE.Group();
    pivot.position.set(-0.285, 0.44, 0.245);
    this.fridgeDoorPivot = pivot;

    const frameTop = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.57, 0.045, 0.032)), bodyMat);
    frameTop.position.set(0.285, 0.375, 0);
    const frameBot = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.57, 0.045, 0.032)), bodyMat);
    frameBot.position.set(0.285, -0.375, 0);
    const frameL = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.045, 0.705, 0.032)), bodyMat);
    frameL.position.set(0.0225, 0, 0);
    const frameR = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.045, 0.705, 0.032)), bodyMat);
    frameR.position.set(0.5475, 0, 0);
    const doorGlass = new THREE.Mesh(
      this._trackGeo(new THREE.PlaneGeometry(0.49, 0.705)),
      this._trackMat(new THREE.MeshPhysicalMaterial({
        color: 0x1b2633,
        transparent: true,
        opacity: 0.22,
        roughness: 0.06,
        metalness: 0.16,
        depthWrite: false,
      })),
    );
    doorGlass.position.set(0.285, 0, 0.004);
    doorGlass.renderOrder = 3;
    const handle = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.018, 0.32, 0.032)), metalMat);
    handle.position.set(0.525, 0.02, 0.032);
    const display = new THREE.Mesh(
      this._trackGeo(new THREE.PlaneGeometry(0.11, 0.04)),
      this._trackMat(new THREE.MeshBasicMaterial({ map: this._makeFridgeDisplayTex() })),
    );
    display.position.set(0.285, 0.375, 0.018);

    [frameTop, frameBot, frameL, frameR, doorGlass, handle, display].forEach((m) => {
      markFridge(m);
      pivot.add(m);
    });
    fGroup.add(pivot);

    // Slate tray on top of minibar (y=0.85) with crystal glass of iced water + ready bottle
    const tray = new THREE.Mesh(
      this._trackGeo(new THREE.BoxGeometry(0.38, 0.014, 0.24)),
      this._trackMat(new THREE.MeshStandardMaterial({ color: 0x26282e, roughness: 0.72, metalness: 0.1 })),
    );
    tray.position.set(0, 0.857, 0.02);
    tray.receiveShadow = true;
    markFridge(tray);
    fGroup.add(tray);

    const glassOuter = new THREE.Mesh(
      this._trackGeo(new THREE.CylinderGeometry(0.034, 0.029, 0.095, 14)),
      waterGlassMat,
    );
    glassOuter.position.set(-0.075, 0.912, 0.03);
    const glassWater = new THREE.Mesh(
      this._trackGeo(new THREE.CylinderGeometry(0.028, 0.025, 0.068, 12)),
      waterLiqMat,
    );
    glassWater.position.set(-0.075, 0.90, 0.03);
    const iceMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xeaf6ff, roughness: 0.12, transparent: true, opacity: 0.75 }));
    const iceGeo = this._trackGeo(new THREE.BoxGeometry(0.018, 0.018, 0.018));
    [[-0.082, 0.928, 0.026], [-0.067, 0.932, 0.036]].forEach(([ix, iy, iz]) => {
      const cube = new THREE.Mesh(iceGeo, iceMat);
      cube.position.set(ix, iy, iz);
      cube.rotation.set(0.4, 0.7, 0.2);
      fGroup.add(cube);
    });
    markFridge(glassOuter);
    fGroup.add(glassOuter, glassWater);

    const topBottle = placeBottle(fGroup, 0.075, 0.864, 0.01, waterGlassMat, waterCapMat, waterLabelMat, waterLiqMat, 1.0, 1.0);
    topBottle.traverse((o) => { if (o.isMesh) markFridge(o); });

    this.fridgeGroup = fGroup;
    this.group.add(fGroup);
  }

  triggerFridgeOpen(duration = 2.6) {
    this.fridgeOpenTimer = Math.max(this.fridgeOpenTimer, duration);
  }

  triggerFoodPulse() {
    this.foodPulseTime = 1.6;
  }

  setSleepDimming(isSleeping) {
    this.targetDimFactor = isSleeping ? 0.52 : 1.0;
  }

  setCloudyFactor(isCloudy = false) {
    this.isCloudy = Boolean(isCloudy);
  }

  setTimeOfDay(mode) {
    this.timeOfDay = mode === 'night' ? 'night' : mode === 'day' ? 'day' : 'dusk';
    const isNight = this.timeOfDay === 'night';
    const isDay = this.timeOfDay === 'day';
    if (this.windowViewMat) {
      this.windowViewMat.map = isNight ? this.windowViewTexNight : isDay ? this.windowViewTexDay : this.windowViewTexDusk;
      this.windowViewMat.needsUpdate = true;
    }
    if (this.windowFloorWashMat) {
      this.windowFloorWashMat.color.setHex(isNight ? 0xa8c6ee : isDay ? 0xf2f7ff : 0xfff2e0);
    }
    if (this.rainMat) {
      this.rainMat.color.setHex(isNight ? 0xaac4ee : isDay ? 0xe4effc : 0xdce6f2);
      this.rainMat.opacity = isNight ? 0.36 : isDay ? 0.46 : 0.44;
    }
    for (const wl of this.windowLights) {
      if (wl.kind === 'window') {
        wl.light.color.setHex(isNight ? 0x8fb6ec : isDay ? 0xeef6ff : 0xffdfc0);
        wl.baseIntensity = isNight ? 2.2 : isDay ? 5.0 : 3.8;
      } else if (wl.kind === 'lamp') {
        wl.light.color.setHex(isNight ? 0xffd9ad : isDay ? 0xffe8c8 : 0xffe1bc);
        wl.baseIntensity = isNight ? 2.6 : isDay ? 0.65 : 2.2;
      }
    }
  }

  _buildOfficeDoor() {
    const doorGroup = new THREE.Group();
    doorGroup.name = 'OfficeDoorGroup';
    doorGroup.position.set(-3.07, 0, 0.88);

    const frameMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x0d0f13,
      roughness: 0.45,
      metalness: 0.42,
      envMapIntensity: 0.35,
    }));
    const leafMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x14171c,
      roughness: 0.56,
      metalness: 0.24,
      envMapIntensity: 0.32,
    }));
    const handleMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xb0b8c4,
      roughness: 0.24,
      metalness: 0.90,
      envMapIntensity: 0.92,
    }));
    const seamGlowMat = this._trackMat(new THREE.MeshBasicMaterial({
      color: new THREE.Color(0x9ecaff).multiplyScalar(1.25),
      toneMapped: false,
    }));

    const frameL = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.08, 2.34, 0.065)), frameMat);
    frameL.position.set(0.02, 1.17, -0.49);
    const frameR = frameL.clone();
    frameR.position.set(0.02, 1.17, 0.49);
    const frameTop = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.08, 0.065, 1.045)), frameMat);
    frameTop.position.set(0.02, 2.34, 0);
    const threshold = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.11, 0.022, 1.06)), frameMat);
    threshold.position.set(0.03, 0.011, 0);
    doorGroup.add(frameL, frameR, frameTop, threshold);

    const slab = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.055, 2.28, 0.92)), leafMat);
    slab.position.set(0.01, 1.15, 0);
    slab.userData.interactable = 'door_office';
    doorGroup.add(slab);

    const handle = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.042, 0.36, 0.02)), handleMat);
    handle.position.set(0.052, 1.06, -0.32);
    doorGroup.add(handle);

    // Discreet cool-blue light slit hinting at the Nordic Dark studio behind the door
    const sideLight = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.016, 2.26, 0.014)), seamGlowMat);
    sideLight.position.set(0.046, 1.15, -0.456);
    const bottomLight = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.016, 0.014, 0.90)), seamGlowMat);
    bottomLight.position.set(0.046, 0.024, 0);
    doorGroup.add(sideLight, bottomLight);

    const hit = new THREE.Mesh(
      this._trackGeo(new THREE.BoxGeometry(0.28, 2.42, 1.16)),
      this._trackMat(new THREE.MeshBasicMaterial({ visible: false })),
    );
    hit.position.set(0.10, 1.21, 0);
    hit.userData.interactable = 'door_office';
    doorGroup.add(hit);

    this.wallGroups.left.add(doorGroup);
    this.interactables.push(slab, hit);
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

  setRainEnabled(enabled) {
    this.rainEnabled = Boolean(enabled);
    if (this.rainPoints) this.rainPoints.visible = this.rainEnabled;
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
    const f = this.fridgeObstacle;
    if (f && cx > f.minX && cx < f.maxX && cz > f.minZ && cz < f.maxZ) {
      const dxLeft = Math.abs(cx - f.minX);
      const dzFront = Math.abs(f.maxZ - cz);
      if (dxLeft <= dzFront) {
        cx = f.minX - 0.12;
      } else {
        cz = f.maxZ + 0.12;
      }
    }
    return { x: cx, z: cz };
  }

  /**
   * Updates cutaway visibility for 360° unobstructed orbit, dim lighting, rain particles, fridge door & food bowl feedback.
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

    const cloudMul = this.isCloudy || this.rainEnabled ? 0.88 : 1.0;
    for (const wl of this.windowLights) {
      wl.light.intensity = wl.baseIntensity * this.dimFactor * (wl.kind === 'window' ? cloudMul : 1.0);
    }
    for (const cm of this.coveMats) {
      cm.color.setRGB(0.90 * this.dimFactor, 0.81 * this.dimFactor, 0.69 * this.dimFactor);
    }
    for (const lm of this.lampGlowMats) {
      lm.color.setRGB(0.98 * (0.45 + 0.55 * this.dimFactor), 0.91 * (0.45 + 0.55 * this.dimFactor), 0.81 * (0.45 + 0.55 * this.dimFactor));
    }
    if (this.windowViewMat) {
      const dayDim = this.timeOfDay === 'night' ? 0.88 : this.timeOfDay === 'day' ? 1.06 : 1.0;
      const tint = (0.42 + 0.58 * this.dimFactor) * dayDim * cloudMul;
      this.windowViewMat.color.setRGB(tint, tint, tint * (this.timeOfDay === 'day' ? 1.02 : 1.04));
    }
    if (this.windowFloorWashMat) {
      const baseWash = this.timeOfDay === 'night' ? 0.58 : this.timeOfDay === 'day' ? 0.92 : 0.85;
      this.windowFloorWashMat.opacity = baseWash * this.dimFactor * cloudMul;
    }

    // Animate exterior rain particles only when balcony/window wall is visible
    if (this.rainPoints && this.rainEnabled && this.wallGroups.right.visible && this.rainSpeeds) {
      const attr = this.rainPoints.geometry.getAttribute('position');
      const arr = attr.array;
      for (let i = 0; i < this.rainSpeeds.length; i++) {
        let y = arr[i * 3 + 1] - this.rainSpeeds[i] * safeDt;
        let z = arr[i * 3 + 2] + 0.22 * safeDt;
        if (y < 0.02) y = 3.25;
        if (z > 0.60) z -= 3.45;
        arr[i * 3 + 1] = y;
        arr[i * 3 + 2] = z;
      }
      attr.needsUpdate = true;
    }

    if (this.foodBowlGroup && this.foodPulseTime > 0) {
      this.foodPulseTime = Math.max(0, this.foodPulseTime - safeDt);
      const p = 1.0 + Math.sin(this.foodPulseTime * 10.0) * 0.1 * (this.foodPulseTime / 1.6);
      this.foodBowlGroup.scale.setScalar(p);
    } else if (this.foodBowlGroup) {
      this.foodBowlGroup.scale.setScalar(1.0);
    }

    if (this.fridgeDoorPivot) {
      let targetAngle = 0.0;
      if (this.fridgeOpenTimer > 0) {
        this.fridgeOpenTimer = Math.max(0, this.fridgeOpenTimer - safeDt);
        targetAngle = -0.72;
      }
      this.fridgeDoorAngle += (targetAngle - this.fridgeDoorAngle) * (1 - Math.exp(-5.8 * safeDt));
      if (Math.abs(targetAngle - this.fridgeDoorAngle) < 0.002) {
        this.fridgeDoorAngle = targetAngle;
      }
      this.fridgeDoorPivot.rotation.y = this.fridgeDoorAngle;
    }
  }

  dispose() {
    this.envRT?.dispose();
    this.textures.forEach((t) => t.dispose());
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
  }
}
