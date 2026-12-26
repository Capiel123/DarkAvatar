import * as THREE from 'three';

/**
 * Nordic minimalist luxury bedroom carved into dark cave stone.
 * Modular room container so future rooms (living room, kitchen, bath) can connect seamlessly.
 * Performance-locked for 60 FPS mobile:
 * - Zero external heavy assets (procedural CanvasTexture oak, cave basalt, linen, rug)
 * - Shared rock geometries reused across outcrops and linear fireplace hearth
 * - 2 unshadowed warm PointLights with organic fire flicker
 */
export class BedroomScene {
  constructor(renderer) {
    this.group = new THREE.Group();
    this.group.name = 'NordicCaveBedroom';
    this.group.visible = false;

    this.interactables = [];
    this.fireLights = [];
    this.flames = [];
    this.emberMats = [];
    this.sparks = null;
    this.sparkData = [];
    this.coveMats = [];
    this.dimFactor = 1.0;
    this.targetDimFactor = 1.0;
    this.foodBowlGroup = null;
    this.foodPulseTime = 0;

    // Coordinates shared with AvatarManager & main.js for walking & sleeping
    this.bounds = { minX: -2.4, maxX: 2.1, minZ: -2.1, maxZ: 2.2 };
    // Bed collision footprint (expanded slightly for capsule margin)
    this.bedObstacle = { minX: -2.6, maxX: -0.05, minZ: -2.8, maxZ: -0.15 };
    this.bedAnchor = new THREE.Vector3(0.22, 0, -1.25);
    this.sleepPose = {
      position: new THREE.Vector3(-0.94, 0.558, -0.54),
      yaw: 0.0,
    };

    this.textures = [];
    this.geometries = [];
    this.materials = [];

    this.envRT = this._buildWarmCaveEnv(renderer);
    this._buildTextures();
    this._buildRoomShell();
    this._buildCaveRocks();
    this._buildBed();
    this._buildNightstandAndCandle();
    this._buildFireplace();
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

  _buildWarmCaveEnv(renderer) {
    const studioScene = new THREE.Scene();
    studioScene.background = new THREE.Color(0x090604);

    const box = new THREE.Mesh(
      new THREE.BoxGeometry(16, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0x090604, side: THREE.BackSide }),
    );
    studioScene.add(box);

    const addPanel = (colorHex, intensity, w, h, pos, target = [0, 1.0, 0]) => {
      const c = new THREE.Color(colorHex).multiplyScalar(intensity);
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }),
      );
      mesh.position.set(...pos);
      mesh.lookAt(...target);
      studioScene.add(mesh);
    };

    // Hearth fire glow from the right side
    addPanel(0xff8a26, 6.2, 2.8, 2.2, [4.2, 1.1, -1.6], [-0.5, 0.9, -0.5]);
    addPanel(0xffb85c, 3.6, 3.2, 1.4, [3.2, 2.4, 1.8], [0, 0.8, -0.8]);
    // Soft warm amber cove reflection behind bed
    addPanel(0xffcc88, 2.8, 4.8, 1.2, [-1.0, 2.2, -4.4], [-0.5, 1.0, 0]);
    // Cool moonlight subtle fill from front-left opening so cave stone & dark clothing keep readable silhouette
    addPanel(0x5f7396, 1.15, 4.0, 3.6, [-4.0, 2.8, 3.6], [0, 1.0, -0.5]);
    // Warm overhead bounce
    addPanel(0xffd6a6, 1.5, 3.4, 2.4, [0, 5.2, 0.2], [0, 0.5, -0.5]);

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
    this.flameTex = this._makeFlameTexture();
  }

  _makeOakTexture() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');
    const rand = this._seededRand(42);

    ctx.fillStyle = '#2d2218';
    ctx.fillRect(0, 0, 512, 512);

    const planks = 6;
    const pw = 512 / planks;
    for (let i = 0; i < planks; i++) {
      const x = i * pw;
      const shade = (rand() - 0.5) * 18;
      const r = Math.round(52 + shade);
      const g = Math.round(38 + shade * 0.8);
      const b = Math.round(27 + shade * 0.6);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x, 0, pw, 512);

      // Subtle wood grain fibers
      for (let s = 0; s < 55; s++) {
        const gx = x + rand() * pw;
        const alpha = 0.04 + rand() * 0.1;
        ctx.strokeStyle = rand() > 0.45 ? `rgba(22,15,10,${alpha})` : `rgba(110,80,54,${alpha})`;
        ctx.lineWidth = 0.8 + rand() * 1.4;
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        const wave = (rand() - 0.5) * 12;
        ctx.bezierCurveTo(gx + wave, 170, gx - wave, 340, gx + (rand() - 0.5) * 6, 512);
        ctx.stroke();
      }

      // Plank seams
      ctx.fillStyle = 'rgba(10, 7, 5, 0.72)';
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
      ctx.fillStyle = '#202020';
      ctx.fillRect(x, 0, 2, 256);
      for (let s = 0; s < 26; s++) {
        const gx = x + rand() * (256 / 6);
        const v = Math.round(95 + rand() * 75);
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

    ctx.fillStyle = '#24201c';
    ctx.fillRect(0, 0, 512, 512);

    // Stratified mineral layers
    for (let y = 0; y < 512; y += 6) {
      const lum = 28 + Math.sin(y * 0.085) * 8 + (rand() - 0.5) * 14;
      const r = Math.round(lum + 5);
      const g = Math.round(lum + 1);
      const b = Math.round(lum - 3);
      ctx.fillStyle = `rgba(${r},${g},${b},0.55)`;
      ctx.fillRect(0, y, 512, 6 + rand() * 5);
    }

    // Blotches and basalt speckles
    for (let i = 0; i < 480; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      const rad = 4 + rand() * 28;
      const dark = rand() > 0.42;
      ctx.fillStyle = dark
        ? `rgba(12,10,9,${0.08 + rand() * 0.16})`
        : `rgba(88,74,60,${0.06 + rand() * 0.12})`;
      ctx.beginPath();
      ctx.ellipse(x, y, rad * 1.4, rad * 0.65, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle mineral fissures
    for (let i = 0; i < 24; i++) {
      let x = rand() * 512;
      let y = rand() * 512;
      ctx.strokeStyle = `rgba(9,8,7,${0.25 + rand() * 0.3})`;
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
      const v = Math.round(45 + rand() * 165);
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
    ctx.fillStyle = '#1f1b18';
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 360; i++) {
      const v = Math.round(22 + rand() * 24);
      ctx.fillStyle = `rgba(${v + 4},${v},${v - 3},0.16)`;
      ctx.beginPath();
      ctx.arc(rand() * 512, rand() * 512, 12 + rand() * 44, 0, Math.PI * 2);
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
    ctx.fillStyle = '#403830';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 2) {
      for (let x = 0; x < 256; x += 2) {
        const d = (rand() - 0.5) * 28;
        ctx.fillStyle = `rgb(${Math.round(68 + d)},${Math.round(59 + d * 0.9)},${Math.round(50 + d * 0.8)})`;
        ctx.fillRect(x, y, 2, 2);
      }
    }
    // Minimal woven border line
    ctx.strokeStyle = 'rgba(28, 22, 17, 0.5)';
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
    ctx.fillStyle = '#5c554c';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 128; i++) {
      ctx.fillStyle = `rgba(255,244,230,${0.015 + rand() * 0.035})`;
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

  _makeFlameTexture() {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 192;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 128, 192);
    const grad = ctx.createRadialGradient(64, 146, 6, 64, 120, 74);
    grad.addColorStop(0.0, 'rgba(255, 252, 224, 1.0)');
    grad.addColorStop(0.28, 'rgba(255, 210, 78, 0.94)');
    grad.addColorStop(0.62, 'rgba(255, 118, 22, 0.56)');
    grad.addColorStop(1.0, 'rgba(180, 38, 0, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(64, 14);
    ctx.bezierCurveTo(106, 76, 116, 152, 64, 178);
    ctx.bezierCurveTo(12, 152, 22, 76, 64, 14);
    ctx.closePath();
    ctx.fill();
    return this._trackTex(new THREE.CanvasTexture(c));
  }

  /**
   * Reusable stratified cave rock generator (3–4 shared geometries instanced across the room).
   */
  _createRockGeometry(seed, radius = 1.0, sx = 1.0, sy = 1.0, sz = 1.0) {
    const geo = new THREE.IcosahedronGeometry(radius, 3);
    const pos = geo.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const n1 = Math.sin(v.x * 2.3 + seed * 1.7) * Math.cos(v.y * 2.9 - seed * 0.9) * Math.sin(v.z * 2.1 + seed * 2.3);
      const strata = Math.sin(v.y * 6.8 + n1 * 1.4 + seed) * 0.085;
      const n2 = Math.cos((v.x + v.z) * 4.4 + seed * 3.1) * 0.07;
      const disp = 1.0 + n1 * 0.22 + strata + n2;
      v.multiplyScalar(disp);
      v.x *= sx;
      v.y *= sy;
      v.z *= sz;
      // Flatten slight bottom ledge for crisp floor seating
      if (v.y < -radius * sy * 0.62) {
        v.y = -radius * sy * 0.62;
      }
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    geo.computeVertexNormals();
    return this._trackGeo(geo);
  }

  _buildRoomShell() {
    const floorMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.oakTex,
      bumpMap: this.oakBump,
      bumpScale: 0.018,
      roughness: 0.62,
      metalness: 0.05,
      envMapIntensity: 0.65,
    }));

    // Smoked Nordic oak floor (wide open so front camera is never occluded)
    const floor = new THREE.Mesh(this._trackGeo(new THREE.PlaneGeometry(7.2, 6.8)), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, -0.25);
    floor.receiveShadow = true;
    floor.userData.isFloor = true;
    this.group.add(floor);
    this.floorMesh = floor;

    // Minimalist woven bouclé rug under bed & extending into bedside
    const rugMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.rugTex,
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.3,
    }));
    const rug = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(3.2, 0.014, 2.85)), rugMat);
    rug.position.set(-0.95, 0.007, -1.32);
    rug.receiveShadow = true;
    this.group.add(rug);

    // Architectural dark microcement walls (Back + Left + partial Right hearth wall; +Z/+X open for camera!)
    const wallMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.plasterTex,
      roughness: 0.88,
      metalness: 0.02,
      envMapIntensity: 0.45,
    }));

    const backWall = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(7.2, 3.45, 0.18)), wallMat);
    backWall.position.set(0, 1.725, -3.15);
    backWall.receiveShadow = true;
    this.group.add(backWall);

    const leftWall = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.18, 3.45, 5.2)), wallMat);
    leftWall.position.set(-3.18, 1.725, -0.65);
    leftWall.receiveShadow = true;
    this.group.add(leftWall);

    const rightWall = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.18, 3.45, 3.2)), wallMat);
    rightWall.position.set(3.05, 1.725, -1.62);
    rightWall.receiveShadow = true;
    this.group.add(rightWall);

    // Subtle floating Nordic slatted wood accent panel behind the bed
    const slatMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x4b3826,
      roughness: 0.56,
      metalness: 0.04,
      envMapIntensity: 0.65,
    }));
    const slatBacking = new THREE.Mesh(
      this._trackGeo(new THREE.BoxGeometry(2.35, 2.75, 0.04)),
      this._trackMat(new THREE.MeshStandardMaterial({ color: 0x110d0a, roughness: 0.92 })),
    );
    slatBacking.position.set(-1.12, 1.5, -3.02);
    this.group.add(slatBacking);

    const slatGeo = this._trackGeo(new THREE.BoxGeometry(0.042, 2.72, 0.045));
    const slatCount = 26;
    for (let i = 0; i < slatCount; i++) {
      const s = new THREE.Mesh(slatGeo, slatMat);
      s.position.set(-2.22 + i * 0.088, 1.5, -2.99);
      s.receiveShadow = true;
      this.group.add(s);
    }

    // Minimalist architectural stone plinth / baseboard
    const plinthMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x141210,
      roughness: 0.65,
      metalness: 0.12,
    }));
    const backPlinth = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(7.2, 0.09, 0.08)), plinthMat);
    backPlinth.position.set(0, 0.045, -3.04);
    this.group.add(backPlinth);

    // Architectural overhead timber beam framing the sanctuary
    const beamMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x2a1f16,
      roughness: 0.72,
      metalness: 0.05,
    }));
    const beam = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(6.8, 0.18, 0.28)), beamMat);
    beam.position.set(-0.05, 3.22, -2.85);
    this.group.add(beam);

    // Warm golden indirect LED cove strips (fire-amber glow)
    const coveMat = this._trackMat(new THREE.MeshBasicMaterial({ color: 0xffaa44 }));
    this.coveMats.push(coveMat);
    const backCove = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(2.38, 0.025, 0.03)), coveMat);
    backCove.position.set(-1.12, 2.88, -2.98);
    this.group.add(backCove);

    const sideCove = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.025, 2.4, 0.025)), coveMat);
    sideCove.position.set(0.06, 1.5, -2.98);
    this.group.add(sideCove);
  }

  _buildCaveRocks() {
    const rockMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.rockTex,
      bumpMap: this.rockBump,
      bumpScale: 0.095,
      roughness: 0.91,
      metalness: 0.05,
      envMapIntensity: 0.55,
    }));

    // 4 reusable cave rock archetypes
    const rockProtos = [
      this._createRockGeometry(1.1, 0.95, 1.15, 0.95, 0.78),
      this._createRockGeometry(3.7, 0.85, 1.35, 0.78, 0.72),
      this._createRockGeometry(6.4, 0.65, 0.92, 1.45, 0.75),
      this._createRockGeometry(9.2, 0.45, 1.25, 0.68, 0.95),
    ];

    const place = (protoIdx, x, y, z, rx, ry, rz, sx, sy, sz) => {
      const m = new THREE.Mesh(rockProtos[protoIdx], rockMat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      m.scale.set(sx, sy, sz);
      m.castShadow = true;
      m.receiveShadow = true;
      this.group.add(m);
      return m;
    };

    // Left cave wall corner protruding organically past the straight plaster wall
    place(0, -2.92, 1.15, -2.55, 0.12, 0.35, 0.06, 1.05, 1.55, 0.92);
    place(2, -3.05, 2.25, -1.55, 0.05, 0.65, -0.18, 0.82, 1.28, 1.05);
    place(1, -3.08, 0.48, -0.82, 0.08, 1.42, 0.04, 0.82, 0.85, 1.02);
    place(3, -2.72, 0.22, -2.02, 0.0, 0.82, 0.0, 1.15, 0.85, 0.95);
    place(3, -2.85, 0.2, 0.35, 0.1, 2.1, -0.05, 0.92, 0.72, 0.88);

    // Center-back cave rock seam between slatted headboard wall & hearth
    place(2, 0.68, 1.38, -2.98, 0.06, 0.18, 0.08, 0.96, 1.52, 0.72);
    place(0, 1.42, 2.48, -2.92, 0.18, -0.45, 0.22, 1.25, 0.75, 0.78);
    place(1, 0.75, 0.36, -2.72, -0.04, 0.55, 0.02, 0.86, 0.72, 0.62);

    // Dramatic cave massif framing the modern right-hand linear fireplace
    place(0, 2.52, 2.38, -2.42, 0.15, -0.5, 0.12, 1.18, 1.05, 1.1);
    place(2, 2.86, 1.42, -2.45, -0.06, 1.1, 0.1, 0.86, 1.52, 0.96);
    place(2, 2.88, 1.5, -0.42, 0.08, 1.85, -0.06, 0.78, 1.42, 0.88);
    place(3, 2.48, 0.18, -0.25, 0.0, 0.9, 0.0, 1.02, 0.76, 0.92);

    // Overhead cave overhang bridging the back-left corner
    place(1, -1.95, 3.16, -2.55, 0.14, 0.25, 0.05, 1.45, 0.62, 0.92);
    place(1, 0.25, 3.24, -2.65, -0.08, -0.35, -0.04, 1.22, 0.55, 0.85);
    place(3, -2.55, 2.95, -0.95, 0.1, 1.15, -0.1, 1.25, 0.72, 1.05);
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
      color: 0x3b2a1c,
      roughness: 0.56,
      metalness: 0.05,
      envMapIntensity: 0.6,
    }));
    const mattressMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xbcb3a7,
      map: this.linenTex,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.35,
    }));
    const duvetMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x4b443c,
      map: this.linenTex,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.35,
    }));
    const pillowMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x867b6e,
      map: this.linenTex,
      roughness: 0.9,
      metalness: 0.0,
      envMapIntensity: 0.35,
    }));
    const accentMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x693e28,
      roughness: 0.9,
      metalness: 0.0,
    }));

    // Recessed plinth base for floating Nordic platform effect
    const plinth = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(1.74, 0.14, 1.98)),
      this._trackMat(new THREE.MeshStandardMaterial({ color: 0x16100b, roughness: 0.85 })));
    plinth.position.set(0, 0.07, 0);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    bedGroup.add(markBed(plinth));

    // Warm under-bed ambient glow strip
    const underGlow = new THREE.Mesh(
      this._trackGeo(new THREE.BoxGeometry(1.82, 0.02, 2.04)),
      this._trackMat(new THREE.MeshBasicMaterial({ color: 0xff9b33, transparent: true, opacity: 0.72 })),
    );
    underGlow.position.set(0, 0.145, 0);
    this.coveMats.push(underGlow.material);
    bedGroup.add(underGlow);

    // Wide minimalist floating platform deck
    const deck = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(2.06, 0.095, 2.24)), oakFrameMat);
    deck.position.set(0, 0.20, 0);
    deck.castShadow = true;
    deck.receiveShadow = true;
    bedGroup.add(markBed(deck));

    // Low sleek headboard integrated into deck
    const headboard = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(2.06, 0.62, 0.08)), oakFrameMat);
    headboard.position.set(0, 0.56, -1.08);
    headboard.castShadow = true;
    headboard.receiveShadow = true;
    bedGroup.add(markBed(headboard));

    // Double mattress (top surface at y ≈ 0.458)
    const mattress = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(1.78, 0.21, 2.02)), mattressMat);
    mattress.position.set(0, 0.352, -0.02);
    mattress.castShadow = true;
    mattress.receiveShadow = true;
    bedGroup.add(markBed(mattress));

    // Folded soft duvet on lower half (sculpted BoxGeometry for organic fabric droop)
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

    // Folded collar sheet trim along top edge of duvet
    const fold = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(1.83, 0.048, 0.22)), mattressMat);
    fold.position.set(0, 0.476, -0.14);
    fold.rotation.x = 0.05;
    fold.castShadow = true;
    fold.receiveShadow = true;
    bedGroup.add(markBed(fold));

    // Two wide minimalist pillows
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

    // Two small terracotta accent cushions
    const smallPillowGeo = makePillow(0.42, 0.13, 0.3);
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

  _buildNightstandAndCandle() {
    const nsGroup = new THREE.Group();
    nsGroup.position.set(-2.55, 0, -2.02);

    const stoneMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x26221e,
      roughness: 0.76,
      metalness: 0.08,
    }));
    const block = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.48, 0.42, 0.46)), stoneMat);
    block.position.y = 0.21;
    block.castShadow = true;
    block.receiveShadow = true;
    nsGroup.add(block);

    // Smoked glass minimalist lantern base
    const base = new THREE.Mesh(
      this._trackGeo(new THREE.CylinderGeometry(0.085, 0.095, 0.04, 16)),
      this._trackMat(new THREE.MeshStandardMaterial({ color: 0x161210, roughness: 0.4, metalness: 0.65 })),
    );
    base.position.set(0.04, 0.44, 0.02);
    nsGroup.add(base);

    // Wax pillar candle
    const candle = new THREE.Mesh(
      this._trackGeo(new THREE.CylinderGeometry(0.042, 0.044, 0.16, 16)),
      this._trackMat(new THREE.MeshStandardMaterial({
        color: 0xdccab0,
        roughness: 0.75,
        emissive: 0x4d2808,
        emissiveIntensity: 0.45,
      })),
    );
    candle.position.set(0.04, 0.54, 0.02);
    nsGroup.add(candle);

    // Living candle flame sprites (crossed billboards so visible from all angles)
    const flameMat = this._trackMat(new THREE.MeshBasicMaterial({
      map: this.flameTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }));
    const fGeo = this._trackGeo(new THREE.PlaneGeometry(0.085, 0.135));
    const f1 = new THREE.Mesh(fGeo, flameMat);
    f1.position.set(0.04, 0.665, 0.02);
    const f2 = new THREE.Mesh(fGeo, flameMat);
    f2.position.copy(f1.position);
    f2.rotation.y = Math.PI / 2;
    nsGroup.add(f1, f2);
    this.flames.push({ meshes: [f1, f2], baseScale: 1.0, baseY: 0.665, phase: 0.4 });

    // Bedside candle warm point light (NO shadow map!)
    const candleLight = new THREE.PointLight(0xffb44c, 2.5, 6.2, 1.8);
    candleLight.position.set(-2.45, 0.78, -1.92);
    this.group.add(candleLight);
    this.fireLights.push({ light: candleLight, baseIntensity: 2.5, amp: 0.42, phase: 0.9, speed: 6.4 });

    this.group.add(nsGroup);
  }

  _buildFireplace() {
    const fpGroup = new THREE.Group();
    fpGroup.name = 'CaveLinearFireplace';
    fpGroup.position.set(2.42, 0, -1.42);
    fpGroup.rotation.y = -Math.PI / 2;

    const stoneMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x1a1715,
      roughness: 0.78,
      metalness: 0.12,
    }));
    const metalMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x0e0c0b,
      roughness: 0.36,
      metalness: 0.85,
    }));

    // Architectural sleek hearth plinth carved flush into the cave rock
    const hearthBase = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(1.72, 0.32, 0.62)), stoneMat);
    hearthBase.position.set(0, 0.16, 0);
    hearthBase.castShadow = true;
    hearthBase.receiveShadow = true;
    fpGroup.add(hearthBase);

    // Recessed firebox frame
    const backBox = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(1.48, 0.66, 0.12)), metalMat);
    backBox.position.set(0, 0.65, -0.24);
    fpGroup.add(backBox);
    const topLintel = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(1.62, 0.12, 0.56)), stoneMat);
    topLintel.position.set(0, 1.02, -0.02);
    fpGroup.add(topLintel);
    [-0.75, 0.75].forEach((sx) => {
      const cheek = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.12, 0.68, 0.54)), stoneMat);
      cheek.position.set(sx, 0.65, -0.02);
      fpGroup.add(cheek);
    });

    // Glowing ember bed
    const emberMat = this._trackMat(new THREE.MeshBasicMaterial({ color: 0xff6a14 }));
    this.emberMats.push(emberMat);
    const emberBed = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(1.16, 0.04, 0.24)), emberMat);
    emberBed.position.set(0, 0.34, -0.02);
    fpGroup.add(emberBed);

    // Volcanic pebbles around embers
    const pebbleGeo = this._trackGeo(new THREE.DodecahedronGeometry(0.055, 0));
    const pebbleMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x181412, roughness: 0.95 }));
    const rand = this._seededRand(515);
    for (let i = 0; i < 16; i++) {
      const peb = new THREE.Mesh(pebbleGeo, pebbleMat);
      peb.position.set((rand() - 0.5) * 1.15, 0.36 + rand() * 0.02, (rand() - 0.5) * 0.26);
      peb.scale.set(0.8 + rand() * 0.8, 0.5 + rand() * 0.4, 0.8 + rand() * 0.7);
      peb.rotation.set(rand() * 3, rand() * 3, rand() * 3);
      fpGroup.add(peb);
    }

    // Multiple warm fire flame cards along the linear burner
    const flameMat = this._trackMat(new THREE.MeshBasicMaterial({
      map: this.flameTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }));
    const fGeo = this._trackGeo(new THREE.PlaneGeometry(0.28, 0.42));
    [-0.44, -0.22, 0.0, 0.22, 0.44].forEach((fx, idx) => {
      const m1 = new THREE.Mesh(fGeo, flameMat);
      m1.position.set(fx, 0.51, -0.02 + (rand() - 0.5) * 0.06);
      const m2 = new THREE.Mesh(fGeo, flameMat);
      m2.position.copy(m1.position);
      m2.rotation.y = Math.PI / 2;
      const sc = 0.78 + (idx === 2 ? 0.38 : rand() * 0.22);
      m1.scale.set(sc, sc * (0.95 + rand() * 0.35), 1);
      m2.scale.copy(m1.scale);
      fpGroup.add(m1, m2);
      this.flames.push({ meshes: [m1, m2], baseScale: sc, baseY: 0.51, phase: idx * 1.45 });
    });

    // Subtle rising sparks/embers (28 points)
    const count = 28;
    const sparkPos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const sx = (rand() - 0.5) * 1.05;
      const sy = 0.38 + rand() * 0.65;
      const sz = (rand() - 0.5) * 0.16;
      sparkPos[i * 3] = sx;
      sparkPos[i * 3 + 1] = sy;
      sparkPos[i * 3 + 2] = sz;
      this.sparkData.push({
        baseX: sx,
        baseZ: sz,
        speed: 0.22 + rand() * 0.35,
        phase: rand() * Math.PI * 2,
      });
    }
    const sparkGeo = this._trackGeo(new THREE.BufferGeometry());
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
    const sparkMat = this._trackMat(new THREE.PointsMaterial({
      color: 0xffb94c,
      size: 0.032,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    this.sparks = new THREE.Points(sparkGeo, sparkMat);
    fpGroup.add(this.sparks);

    // Hearth warm fire PointLight (NO shadow map!)
    const fireLight = new THREE.PointLight(0xff8a1c, 5.2, 9.2, 1.55);
    fireLight.position.set(1.85, 0.92, -1.38);
    this.group.add(fireLight);
    this.fireLights.push({ light: fireLight, baseIntensity: 5.2, amp: 1.05, phase: 0.0, speed: 5.2 });

    this.group.add(fpGroup);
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
      color: 0x3b2b1e,
      roughness: 0.58,
      metalness: 0.05,
    }));
    // Minimalist sculptural Nordic stool/side-table
    const top = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.28, 0.26, 0.045, 24)), woodMat);
    top.position.y = 0.52;
    top.castShadow = true;
    top.receiveShadow = true;
    tbl.add(markFood(top));

    const stem = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.11, 0.16, 0.5, 20)),
      this._trackMat(new THREE.MeshStandardMaterial({ color: 0x1d1916, roughness: 0.8 })));
    stem.position.y = 0.25;
    stem.castShadow = true;
    stem.receiveShadow = true;
    tbl.add(markFood(stem));

    // Dark ceramic ramen bowl (pulses softly after feeding!)
    this.foodBowlGroup = new THREE.Group();
    this.foodBowlGroup.position.set(0, 0.545, 0);
    const bowlMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x22201f, roughness: 0.42, metalness: 0.15 }));
    const bowl = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.125, 0.072, 0.095, 20)), bowlMat);
    bowl.position.y = 0.048;
    bowl.castShadow = true;
    this.foodBowlGroup.add(markFood(bowl));

    const broth = new THREE.Mesh(
      this._trackGeo(new THREE.CircleGeometry(0.112, 20)),
      this._trackMat(new THREE.MeshStandardMaterial({
        color: 0xb96a2a,
        roughness: 0.18,
        emissive: 0x421805,
        emissiveIntensity: 0.55,
      })),
    );
    broth.rotation.x = -Math.PI / 2;
    broth.position.y = 0.088;
    this.foodBowlGroup.add(broth);

    // Chopsticks resting on rim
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
    this.targetDimFactor = isSleeping ? 0.56 : 1.0;
  }

  /**
   * Clamps a target walk coordinate inside the bedroom floor and outside the bed footprint.
   */
  clampWalkPoint(x, z) {
    let cx = Math.max(this.bounds.minX, Math.min(this.bounds.maxX, x));
    let cz = Math.max(this.bounds.minZ, Math.min(this.bounds.maxZ, z));
    const b = this.bedObstacle;
    if (cx > b.minX && cx < b.maxX && cz > b.minZ && cz < b.maxZ) {
      // Push to nearest open edge of the bed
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

  update(elapsed, dt = 0.016) {
    if (!this.group.visible) return;
    const safeDt = Math.min(dt, 0.05);
    this.dimFactor += (this.targetDimFactor - this.dimFactor) * (1 - Math.exp(-3.0 * safeDt));

    // Organic fire flicker
    for (const f of this.fireLights) {
      const wave =
        Math.sin(elapsed * f.speed + f.phase) * 0.55 +
        Math.sin(elapsed * (f.speed * 2.13) + f.phase * 1.9) * 0.3 +
        Math.sin(elapsed * (f.speed * 3.7) - f.phase) * 0.15;
      f.light.intensity = Math.max(0.2, (f.baseIntensity + wave * f.amp) * this.dimFactor);
    }

    for (const fl of this.flames) {
      const wob = Math.sin(elapsed * 7.8 + fl.phase) * 0.09 + Math.sin(elapsed * 13.4 - fl.phase) * 0.05;
      const sx = fl.baseScale * (1.0 - wob * 0.35);
      const sy = fl.baseScale * (1.0 + wob * 1.45);
      for (const m of fl.meshes) {
        m.scale.set(sx, sy, 1);
        m.position.y = fl.baseY + wob * 0.028;
      }
    }

    for (const em of this.emberMats) {
      const pulse = 0.78 + 0.22 * Math.sin(elapsed * 3.4);
      em.color.setRGB(pulse * this.dimFactor, 0.36 * pulse * this.dimFactor, 0.06 * pulse);
    }

    for (const cm of this.coveMats) {
      const glow = (0.78 + 0.12 * Math.sin(elapsed * 1.4)) * this.dimFactor;
      cm.color.setRGB(glow, 0.54 * glow, 0.2 * glow);
    }

    if (this.sparks) {
      const pos = this.sparks.geometry.attributes.position;
      for (let i = 0; i < this.sparkData.length; i++) {
        const sp = this.sparkData[i];
        let y = pos.getY(i) + sp.speed * safeDt;
        if (y > 1.06) y = 0.36;
        const x = sp.baseX + Math.sin(elapsed * 2.1 + sp.phase) * 0.055;
        pos.setXYZ(i, x, y, sp.baseZ);
      }
      pos.needsUpdate = true;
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
