import * as THREE from 'three';
import { AcervoScene } from './AcervoScene.js';
import { BedroomScene } from './BedroomScene.js';
import { OfficeScene } from './OfficeScene.js';
import { PBRMaterialLibrary } from './PBRMaterialLibrary.js';
import { PostProcessPipeline } from './PostProcessPipeline.js';

/**
 * Dark Gothic / Black Mirror virtual containment stage + modular Nordic cave bedroom.
 * Performance-locked for smooth 60 FPS mobile rendering:
 * - pixelRatio capped at Math.min(devicePixelRatio, 2)
 * - EXACTLY 1 DirectionalLight with 1024x1024 PCFShadowMap (mirrors Blender Luz_Key)
 * - Lightweight HemisphereLight + custom procedural HDRI via PMREMGenerator
 */
export class StageManager {
  constructor(canvas) {
    this.canvas = canvas;
    this.lightingMode = 'dark';
    this.environmentMode = 'closet';
    this.isSleeping = false;
    this.timeOfDay = 'dusk';
    this.isCloudy = false;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x060609);
    this.scene.fog = new THREE.FogExp2(0x060609, 0.115);

    // Shared PBR texture library + lightweight optimized PMREM HDRI maps
    this.pbrLib = new PBRMaterialLibrary(this.renderer);
    this.envRT = this.pbrLib.buildStudioBrightEnv(this.renderer, 'dark');
    this.fittingEnvRT = this.pbrLib.buildStudioBrightEnv(this.renderer, 'fitting');
    this.scene.environment = (this.lightingMode === 'fitting' ? this.fittingEnvRT : this.envRT).texture;
    this.scene.environmentIntensity = 0.78;

    this._setupLights();
    this._setupStage();

    // Modular Nordic minimalist cave bedroom (hidden until user enters Quarto mode)
    this.bedroom = new BedroomScene(this.renderer);
    this.scene.add(this.bedroom.group);

    // V4.0 Acervo (boutique Rick Owens com janela real e claraboia arquitetônica)
    this.acervo = new AcervoScene(this.renderer, null, this.pbrLib);
    this.scene.add(this.acervo.group);

    // V7.0 Escritório Nórdico Dark (2m + L desk, aquarium RGB PC, dual monitors, blackout curtain, AC)
    this.office = new OfficeScene(this.renderer, this.pbrLib);
    this.scene.add(this.office.group);

    // Lightweight WebGL2 post-processing (Bloom 1/4 res + FXAA + Smart Face DoF + High-only Mini-SSAO + ACES)
    this.post = new PostProcessPipeline(this.renderer);
  }

  _buildDarkStudioEnv() {
    const studioScene = new THREE.Scene();
    studioScene.background = new THREE.Color(0x040406);

    // Deep dark enclosure box
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(14, 14, 14),
      new THREE.MeshBasicMaterial({ color: 0x040406, side: THREE.BackSide }),
    );
    studioScene.add(box);

    const addPanel = (colorHex, intensity, w, h, pos, target = [0, 1.3, 0]) => {
      const c = new THREE.Color(colorHex).multiplyScalar(intensity);
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }),
      );
      mesh.position.set(...pos);
      mesh.lookAt(...target);
      studioScene.add(mesh);
    };

    // Warm-neutral softbox key (front-left-high, mirrors Blender Luz_Key)
    addPanel(0xffe6d2, 5.5, 3.2, 4.0, [-3.0, 3.4, 3.4]);
    // Soft cool-blue fill panel (front-right)
    addPanel(0x5e78a8, 1.35, 4.5, 4.0, [3.8, 1.8, 2.8]);
    // Crisp cool-silver rim strips behind avatar (separates dark hair, tank & boots!)
    addPanel(0xcbe0ff, 7.8, 1.8, 4.8, [2.2, 2.8, -3.4]);
    addPanel(0xcbe0ff, 6.2, 1.6, 4.2, [-2.4, 2.4, -3.2]);
    // Subtle overhead strip for gleaming Cuban chain & belt studs
    addPanel(0xdce6f5, 2.4, 2.6, 0.9, [0.0, 5.4, 1.4], [0, 1.4, 0]);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const rt = pmrem.fromScene(studioScene, 0.035);
    pmrem.dispose();
    return rt;
  }

  _setupLights() {
    // Low moody ambient balance so shadows stay rich like Blender AgX
    const hemi = new THREE.HemisphereLight(0x88a0c8, 0x050508, 0.22);
    this.scene.add(hemi);
    this.hemiLight = hemi;

    // SINGLE shadow-casting DirectionalLight (1024x1024), steeper studio angle so shadow anchors cleanly under boots
    const key = new THREE.DirectionalLight(0xfff0e4, 2.75);
    key.position.set(-1.15, 3.85, 1.55);
    key.target.position.set(0, 0.85, 0);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 7.5;
    key.shadow.camera.left = -1.35;
    key.shadow.camera.right = 1.35;
    key.shadow.camera.top = 1.65;
    key.shadow.camera.bottom = -1.65;
    key.shadow.bias = -0.00025;
    key.shadow.normalBias = 0.008;
    key.shadow.radius = 2.5;
    this.scene.add(key);
    this.scene.add(key.target);
    key.target.updateMatrixWorld();
    this.keyLight = key;

    // Discreet cool-neutral Rim Light (castShadow = false -> STILL EXACTLY 1 shadow-casting light!)
    const rim = new THREE.DirectionalLight(0xcce0ff, 0.95);
    rim.position.set(1.55, 2.35, -2.35);
    rim.target.position.set(0, 1.15, 0);
    rim.castShadow = false;
    this.scene.add(rim);
    this.scene.add(rim.target);
    rim.target.updateMatrixWorld();
    this.rimLight = rim;
  }

  _buildFloorTexture() {
    const size = 512;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    const half = size / 2;

    ctx.fillStyle = '#07080b';
    ctx.fillRect(0, 0, size, size);

    // Subtle dark obsidian radial pool (lifted slightly in center so directional shadows read clearly!)
    const grad = ctx.createRadialGradient(half, half, 6, half, half, half);
    grad.addColorStop(0, 'rgba(92, 104, 130, 0.30)');
    grad.addColorStop(0.28, 'rgba(42, 48, 62, 0.16)');
    grad.addColorStop(0.65, 'rgba(14, 16, 22, 0.05)');
    grad.addColorStop(1, 'rgba(6, 6, 9, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Very fine architectural grid
    ctx.strokeStyle = 'rgba(155, 170, 198, 0.032)';
    ctx.lineWidth = 1;
    const step = 32;
    for (let i = 0; i <= size; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(176, 192, 220, 0.08)';
    [54, 96, 152, 214].forEach((r, idx) => {
      ctx.lineWidth = idx === 0 ? 1.4 : 0.9;
      ctx.beginPath();
      ctx.arc(half, half, r, 0, Math.PI * 2);
      ctx.stroke();
    });

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  _setupStage() {
    this.stageGroup = new THREE.Group();
    this.stageGroup.name = 'DarkGothicStage';

    // V3.1.1 — Porta arquitetônica no fim do palco Dark (conectada à borda do piso)
    {
      const dg = new THREE.Group();
      dg.position.set(0, 0, -5.65);
      const portalWallMat = new THREE.MeshStandardMaterial({ color: 0x0e1015, roughness: 0.78, metalness: 0.18 });
      const doorLeafMat = new THREE.MeshStandardMaterial({ color: 0x050608, roughness: 0.48, metalness: 0.55 });
      const handleMat = new THREE.MeshStandardMaterial({ color: 0x9aa2ad, roughness: 0.28, metalness: 0.9 });
      const cold = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xa6d6ff).multiplyScalar(1.35), toneMapped: false });

      // Monólito/parede de fim de cenário + soleira + batente
      const wall = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.85, 0.28), portalWallMat);
      wall.position.set(0, 1.425, -0.14);
      dg.add(wall);
      const threshold = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.03, 0.55), portalWallMat);
      threshold.position.set(0, 0.015, 0.14);
      dg.add(threshold);

      // Folha da porta real + puxador vertical + fenda de luz fria
      const slab = new THREE.Mesh(new THREE.BoxGeometry(1.02, 2.42, 0.08), doorLeafMat);
      slab.position.set(0, 1.22, 0.02);
      slab.userData.interactable = 'door_acervo';
      dg.add(slab);
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.42, 0.045), handleMat);
      handle.position.set(0.36, 1.1, 0.08);
      dg.add(handle);

      [-0.52, 0.52].forEach((x) => {
        const e = new THREE.Mesh(new THREE.BoxGeometry(0.02, 2.44, 0.03), cold);
        e.position.set(x, 1.22, 0.055);
        dg.add(e);
      });
      const top = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.02, 0.03), cold);
      top.position.set(0, 2.44, 0.055);
      dg.add(top);

      const hit = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.6, 0.6), new THREE.MeshBasicMaterial({ visible: false }));
      hit.position.set(0, 1.3, 0.1);
      hit.userData.interactable = 'door_acervo';
      dg.add(hit);

      this.darkInteractables = [slab, hit];
      this.stageGroup.add(dg);
      this.acervoDoorPos = new THREE.Vector3(0, 0, -5.65);
    }

    const floorTex = this._buildFloorTexture();
    const floorGeo = new THREE.CircleGeometry(6.5, 64);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x07080b,
      map: floorTex,
      roughness: 0.42,
      metalness: 0.26,
      envMapIntensity: 0.16,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0;
    floor.receiveShadow = false; // shadowCatcher is the sole Closet shadow receiver (no double-shadow z-fighting)
    this.stageGroup.add(floor);
    this.walkFloor = floor;
    this.floorMat = floorMat;

    // Dedicated lightweight ShadowMaterial catcher for crisp anchored shadow in Closet
    const shadowCatcherMat = new THREE.ShadowMaterial({ opacity: 0.44, depthWrite: false });
    const shadowCatcher = new THREE.Mesh(
      new THREE.CircleGeometry(4.5, 48),
      shadowCatcherMat,
    );
    shadowCatcher.rotation.x = -Math.PI / 2;
    shadowCatcher.position.y = 0.0012;
    shadowCatcher.receiveShadow = true;
    this.stageGroup.add(shadowCatcher);
    this.shadowCatcher = shadowCatcher;
    this.shadowCatcherMat = shadowCatcherMat;

    // Soft contact AO blob anchored right under avatar boots
    const aoCanvas = document.createElement('canvas');
    aoCanvas.width = 128;
    aoCanvas.height = 128;
    const aoCtx = aoCanvas.getContext('2d');
    const aoGrad = aoCtx.createRadialGradient(64, 64, 4, 64, 64, 60);
    aoGrad.addColorStop(0, 'rgba(0, 0, 0, 0.46)');
    aoGrad.addColorStop(0.55, 'rgba(0, 0, 0, 0.18)');
    aoGrad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
    aoCtx.fillStyle = aoGrad;
    aoCtx.fillRect(0, 0, 128, 128);
    const aoTex = new THREE.CanvasTexture(aoCanvas);
    this.contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.68, 0.68),
      new THREE.MeshBasicMaterial({ map: aoTex, transparent: true, depthWrite: false }),
    );
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.y = 0.0018;
    this.contactShadow.visible = true;
    this.stageGroup.add(this.contactShadow);

    // Scrolling treadmill grid overlay for walk-in-place grounding
    const gridCanvas = document.createElement('canvas');
    gridCanvas.width = 128;
    gridCanvas.height = 128;
    const gctx = gridCanvas.getContext('2d');
    gctx.clearRect(0, 0, 128, 128);
    gctx.strokeStyle = 'rgba(175, 192, 224, 0.14)';
    gctx.lineWidth = 1.5;
    gctx.beginPath();
    gctx.moveTo(0, 0);
    gctx.lineTo(128, 0);
    gctx.moveTo(0, 0);
    gctx.lineTo(0, 128);
    gctx.stroke();
    this.treadmillTex = new THREE.CanvasTexture(gridCanvas);
    this.treadmillTex.wrapS = THREE.RepeatWrapping;
    this.treadmillTex.wrapT = THREE.RepeatWrapping;
    this.treadmillTex.repeat.set(20, 20);
    this.treadmillTex.anisotropy = 4;

    const treadmillMat = new THREE.MeshBasicMaterial({
      map: this.treadmillTex,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    const treadmillFloor = new THREE.Mesh(new THREE.CircleGeometry(5.6, 64), treadmillMat);
    treadmillFloor.rotation.x = -Math.PI / 2;
    treadmillFloor.position.y = 0.001;
    this.stageGroup.add(treadmillFloor);

    // Subtle dark-gothic pulsing walk target reticle
    this.walkMarker = new THREE.Group();
    this.walkMarker.visible = false;
    this.walkMarker.position.y = 0.004;
    this._markerOuterMat = new THREE.MeshBasicMaterial({
      color: 0xc8daf4,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    const mOuter = new THREE.Mesh(new THREE.RingGeometry(0.14, 0.152, 48), this._markerOuterMat);
    mOuter.rotation.x = -Math.PI / 2;
    this._markerInnerMat = new THREE.MeshBasicMaterial({
      color: 0xe6effc,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const mInner = new THREE.Mesh(new THREE.RingGeometry(0.032, 0.044, 32), this._markerInnerMat);
    mInner.rotation.x = -Math.PI / 2;
    const chPts = [
      new THREE.Vector3(-0.20, 0, 0), new THREE.Vector3(-0.08, 0, 0),
      new THREE.Vector3(0.08, 0, 0), new THREE.Vector3(0.20, 0, 0),
      new THREE.Vector3(0, 0, -0.20), new THREE.Vector3(0, 0, -0.08),
      new THREE.Vector3(0, 0, 0.08), new THREE.Vector3(0, 0, 0.20),
    ];
    const mCross = new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(chPts),
      new THREE.LineBasicMaterial({ color: 0xbacde8, transparent: true, opacity: 0.36 }),
    );
    this.walkMarker.add(mOuter, mInner, mCross);
    this.stageGroup.add(this.walkMarker);
    this._markerOuterMesh = mOuter;

    this.ringMaterials = [];
    const ringSpecs = [
      { r: 0.56, w: 0.005, opacity: 0.28 },
      { r: 1.08, w: 0.0035, opacity: 0.14 },
      { r: 1.88, w: 0.0035, opacity: 0.08 },
    ];
    ringSpecs.forEach(({ r, w, opacity }) => {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xbac7dd,
        transparent: true,
        opacity,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(new THREE.RingGeometry(r - w, r + w, 96), mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = 0.0015;
      this.stageGroup.add(mesh);
      this.ringMaterials.push(mat);
    });

    const tickMat = new THREE.LineBasicMaterial({
      color: 0x8ea0bc,
      transparent: true,
      opacity: 0.16,
    });
    const tickPts = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const r0 = i % 4 === 0 ? 0.50 : 0.53;
      const r1 = i % 4 === 0 ? 0.62 : 0.59;
      tickPts.push(
        new THREE.Vector3(Math.cos(a) * r0, 0.002, Math.sin(a) * r0),
        new THREE.Vector3(Math.cos(a) * r1, 0.002, Math.sin(a) * r1),
      );
    }
    this.stageGroup.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(tickPts), tickMat));

    // Subtle gothic obsidian containment monoliths fading into dark fog
    const pylonGeo = new THREE.BoxGeometry(0.13, 4.6, 0.07);
    const pylonMat = new THREE.MeshStandardMaterial({
      color: 0x08090d,
      roughness: 0.28,
      metalness: 0.62,
      envMapIntensity: 0.35,
    });
    const seamGeo = new THREE.BoxGeometry(0.005, 3.8, 0.005);
    const seamMat = new THREE.MeshBasicMaterial({
      color: 0x8094b4,
      transparent: true,
      opacity: 0.10,
    });

    const nPylons = 8;
    const radius = 4.65;
    for (let i = 0; i < nPylons; i++) {
      const ang = (i / nPylons) * Math.PI * 2 + Math.PI / 8 + 0.14;
      const p = new THREE.Group();
      const body = new THREE.Mesh(pylonGeo, pylonMat);
      body.position.y = 2.3;
      p.add(body);
      const seam = new THREE.Mesh(seamGeo, seamMat);
      seam.position.set(0, 1.9, -0.04);
      p.add(seam);
      p.position.set(Math.sin(ang) * radius, 0, Math.cos(ang) * radius);
      p.lookAt(0, 0, 0);
      this.stageGroup.add(p);
    }

    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xaab8d0,
      transparent: true,
      opacity: 0.06,
    });
    const halo = new THREE.Mesh(new THREE.TorusGeometry(2.15, 0.0045, 8, 96), haloMat);
    halo.rotation.x = Math.PI / 2;
    halo.position.y = 2.85;
    this.stageGroup.add(halo);

    this.scene.add(this.stageGroup);
  }

  resize(width, height) {
    if (this.post) {
      this.post.resize(width, height);
    } else {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(width, height, false);
    }
  }

  showWalkMarker(x, z) {
    if (!this.walkMarker) return;
    this.walkMarker.position.set(x, 0.004, z);
    this.walkMarker.visible = true;
  }

  hideWalkMarker() {
    if (this.walkMarker) this.walkMarker.visible = false;
  }

  followTarget(pos) {
    if (this.environmentMode !== 'closet') return;
    if (this.contactShadow) {
      this.contactShadow.position.set(pos.x, 0.0018, pos.z);
    }
    if (this.keyLight) {
      this.keyLight.target.position.set(pos.x, 0.85, pos.z);
      this.keyLight.position.set(pos.x - 1.15, 3.85, pos.z + 1.55);
      this.keyLight.target.updateMatrixWorld();
    }
    if (this.rimLight) {
      this.rimLight.target.position.set(pos.x, 1.15, pos.z);
      this.rimLight.position.set(pos.x + 1.55, 2.35, pos.z - 2.35);
      this.rimLight.target.updateMatrixWorld();
    }
  }

  updateTreadmill(dt, speed, yaw) {
    if (!this.treadmillTex || speed <= 0) return;
    // 13m diameter / 20 repeats = 0.65m per grid tile
    const tileMeters = 11.2 / 20;
    const dist = (speed * dt) / tileMeters;
    this.treadmillTex.offset.x += Math.sin(yaw) * dist;
    this.treadmillTex.offset.y -= Math.cos(yaw) * dist;
  }

  setLightingMode(mode) {
    this.lightingMode = mode === 'fitting' ? 'fitting' : 'dark';
    if (this.environmentMode !== 'closet') return;
    const isFitting = this.lightingMode === 'fitting';
    this.scene.environment = this.envRT.texture;
    if (this.shadowCatcherMat) {
      this.shadowCatcherMat.opacity = isFitting ? 0.26 : 0.44;
    }
    if (isFitting) {
      this.scene.background.setHex(0x2c3038);
      this.scene.fog.color.setHex(0x2c3038);
      this.scene.fog.density = 0.045;
      this.scene.environmentIntensity = 1.18;
      if (this.hemiLight) {
        this.hemiLight.color.setHex(0xf2f4f8);
        this.hemiLight.groundColor.setHex(0x4a505c);
        this.hemiLight.intensity = 0.92;
      }
      if (this.keyLight) {
        this.keyLight.color.setHex(0xffffff);
        this.keyLight.intensity = 3.0;
      }
      if (this.rimLight) {
        this.rimLight.color.setHex(0xdbe8ff);
        this.rimLight.intensity = 0.62;
      }
      if (this.floorMat) this.floorMat.color.setHex(0x3a404b);
      this.renderer.toneMappingExposure = 1.14;
    } else {
      this.scene.background.setHex(0x060609);
      this.scene.fog.color.setHex(0x060609);
      this.scene.fog.density = 0.115;
      this.scene.environmentIntensity = 0.78;
      if (this.hemiLight) {
        this.hemiLight.color.setHex(0x88a0c8);
        this.hemiLight.groundColor.setHex(0x050508);
        this.hemiLight.intensity = 0.22;
      }
      if (this.keyLight) {
        this.keyLight.color.setHex(0xfff0e4);
        this.keyLight.intensity = 2.75;
      }
      if (this.rimLight) {
        this.rimLight.color.setHex(0xcce0ff);
        this.rimLight.intensity = 0.95;
      }
      if (this.floorMat) this.floorMat.color.setHex(0x07080b);
      this.renderer.toneMappingExposure = 1.04;
    }
  }

  _applyBedroomAtmosphere() {
    if (this.environmentMode !== 'bedroom') return;
    const isNight = this.timeOfDay === 'night';
    const isDay = this.timeOfDay === 'day';
    const sleep = this.isSleeping;
    const cloudy = Boolean(this.isCloudy || this.bedroom.rainEnabled);

    if (isNight) {
      this.scene.background.setHex(0x090c14);
      this.scene.fog.color.setHex(0x0a0e18);
      this.scene.fog.density = cloudy ? 0.042 : 0.036;
      this.scene.environmentIntensity = sleep ? 0.42 : (cloudy ? 0.68 : 0.74);
      if (this.hemiLight) {
        this.hemiLight.color.setHex(0x7e9bc4);
        this.hemiLight.groundColor.setHex(0x1d1c24);
        this.hemiLight.intensity = sleep ? 0.24 : (cloudy ? 0.50 : 0.56);
      }
      if (this.keyLight) {
        this.keyLight.color.setHex(0xa8c4ec);
        this.keyLight.intensity = sleep ? 0.72 : (cloudy ? 1.28 : 1.48);
      }
      this.renderer.toneMappingExposure = sleep ? 0.82 : 1.00;
    } else if (isDay) {
      this.scene.background.setHex(0x242d3a);
      this.scene.fog.color.setHex(0x242d3a);
      this.scene.fog.density = cloudy ? 0.020 : 0.015;
      this.scene.environmentIntensity = sleep ? 0.68 : (cloudy ? 1.08 : 1.28);
      if (this.hemiLight) {
        this.hemiLight.color.setHex(0xeef5ff);
        this.hemiLight.groundColor.setHex(0x52483e);
        this.hemiLight.intensity = sleep ? 0.44 : (cloudy ? 0.90 : 1.10);
      }
      if (this.keyLight) {
        this.keyLight.color.setHex(0xf8fbff);
        this.keyLight.intensity = sleep ? 1.32 : (cloudy ? 2.45 : 3.05);
      }
      this.renderer.toneMappingExposure = sleep ? 0.94 : (cloudy ? 1.10 : 1.18);
    } else {
      this.scene.background.setHex(0x161922);
      this.scene.fog.color.setHex(0x181c26);
      this.scene.fog.density = cloudy ? 0.030 : 0.025;
      this.scene.environmentIntensity = sleep ? 0.60 : (cloudy ? 0.96 : 1.06);
      if (this.hemiLight) {
        this.hemiLight.color.setHex(0xd8d6e4);
        this.hemiLight.groundColor.setHex(0x3b2f26);
        this.hemiLight.intensity = sleep ? 0.36 : (cloudy ? 0.76 : 0.84);
      }
      if (this.keyLight) {
        this.keyLight.color.setHex(0xffe4c4);
        this.keyLight.intensity = sleep ? 1.12 : (cloudy ? 2.15 : 2.50);
      }
      this.renderer.toneMappingExposure = sleep ? 0.90 : 1.12;
    }

    if (this.rimLight) {
      this.rimLight.color.setHex(isNight ? 0xaac8f4 : 0xdde8f8);
      this.rimLight.intensity = sleep ? 0.18 : 0.42;
      this.rimLight.position.set(-2.2, 2.5, -2.8);
      this.rimLight.target.position.set(0, 1.0, -0.5);
      this.rimLight.target.updateMatrixWorld();
    }

    this.bedroom.setTimeOfDay(this.timeOfDay);
    this.bedroom.setCloudyFactor(Boolean(this.isCloudy));
    this.bedroom.setSleepDimming(sleep);
  }

  _applyOfficeAtmosphere() {
    if (this.environmentMode !== 'office') return;
    const isNight = this.timeOfDay === 'night';
    const isDay = this.timeOfDay === 'day';
    const closed = Boolean(this.office.curtainClosed);
    const cloudy = Boolean(this.isCloudy || this.office.rainEnabled);
    const openMul = closed ? 0.42 : 1.0;

    if (isNight) {
      this.scene.background.setHex(0x090b12);
      this.scene.fog.color.setHex(0x0b0e16);
      this.scene.fog.density = 0.022;
      this.scene.environmentIntensity = (cloudy ? 0.62 : 0.72) * (closed ? 0.78 : 1.0);
      if (this.hemiLight) {
        this.hemiLight.color.setHex(0x7c97c4);
        this.hemiLight.groundColor.setHex(0x1b1a22);
        this.hemiLight.intensity = (closed ? 0.34 : 0.56) * (cloudy ? 0.9 : 1.0);
      }
      if (this.keyLight) {
        this.keyLight.color.setHex(0xa6c4ee);
        this.keyLight.intensity = (cloudy ? 1.25 : 1.48) * openMul;
      }
      this.renderer.toneMappingExposure = closed ? 0.98 : 1.04;
    } else if (isDay) {
      this.scene.background.setHex(closed ? 0x12151c : 0x263140);
      this.scene.fog.color.setHex(closed ? 0x12151c : 0x263140);
      this.scene.fog.density = closed ? 0.020 : 0.012;
      this.scene.environmentIntensity = closed ? 0.66 : (cloudy ? 1.06 : 1.26);
      if (this.hemiLight) {
        this.hemiLight.color.setHex(closed ? 0x9aa8bf : 0xeef5ff);
        this.hemiLight.groundColor.setHex(0x463d34);
        this.hemiLight.intensity = closed ? 0.42 : (cloudy ? 0.88 : 1.08);
      }
      if (this.keyLight) {
        this.keyLight.color.setHex(closed ? 0xbfd0ea : 0xfafcff);
        this.keyLight.intensity = (cloudy ? 2.30 : 2.85) * openMul;
      }
      this.renderer.toneMappingExposure = closed ? 1.02 : 1.16;
    } else {
      this.scene.background.setHex(closed ? 0x10131a : 0x1a1e28);
      this.scene.fog.color.setHex(closed ? 0x10131a : 0x1a1e28);
      this.scene.fog.density = 0.016;
      this.scene.environmentIntensity = closed ? 0.64 : (cloudy ? 0.94 : 1.08);
      if (this.hemiLight) {
        this.hemiLight.color.setHex(closed ? 0xa2b0c8 : 0xd9d7e6);
        this.hemiLight.groundColor.setHex(0x3a3028);
        this.hemiLight.intensity = closed ? 0.40 : (cloudy ? 0.74 : 0.86);
      }
      if (this.keyLight) {
        this.keyLight.color.setHex(closed ? 0xc2d2eb : 0xffe4c4);
        this.keyLight.intensity = (cloudy ? 2.0 : 2.38) * openMul;
      }
      this.renderer.toneMappingExposure = closed ? 1.00 : 1.12;
    }

    if (this.rimLight) {
      this.rimLight.color.setHex(closed ? 0x92bcff : 0xdbe8ff);
      this.rimLight.intensity = closed ? 0.65 : 0.48;
      this.rimLight.position.set(1.8, 2.2, 2.4);
      this.rimLight.target.position.set(-0.2, 0.95, -1.0);
      this.rimLight.target.updateMatrixWorld();
    }

    this.office.setTimeOfDay(this.timeOfDay);
    this.office.setCloudyFactor(Boolean(this.isCloudy));
  }

  setOfficeCurtain(closed, instant = false) {
    const res = this.office.setCurtainClosed(closed, instant);
    if (this.environmentMode === 'office') this._applyOfficeAtmosphere();
    return res;
  }

  setBedroomTimeOfDay(mode) {
    this.timeOfDay = mode === 'night' ? 'night' : mode === 'day' ? 'day' : 'dusk';
    this.bedroom.setTimeOfDay(this.timeOfDay);
    this.office.setTimeOfDay(this.timeOfDay);
    if (this.environmentMode === 'bedroom') {
      this._applyBedroomAtmosphere();
    } else if (this.environmentMode === 'office') {
      this._applyOfficeAtmosphere();
    }
  }

  setBedroomWeather({ isRaining = false, isCloudy = false } = {}) {
    this.isCloudy = Boolean(isCloudy);
    this.bedroom.setRainEnabled(Boolean(isRaining));
    this.bedroom.setCloudyFactor(this.isCloudy);
    this.office.setRainEnabled(Boolean(isRaining));
    this.office.setCloudyFactor(this.isCloudy);
    if (this.environmentMode === 'bedroom') {
      this._applyBedroomAtmosphere();
    } else if (this.environmentMode === 'office') {
      this._applyOfficeAtmosphere();
    }
  }

  setEnvironment(env, isSleeping = false) {
    this.environmentMode = env === 'bedroom' ? 'bedroom' : env === 'acervo' ? 'acervo' : env === 'office' ? 'office' : 'closet';
    this.isSleeping = Boolean(isSleeping);
    const inRoom = this.environmentMode === 'bedroom';
    const inOffice = this.environmentMode === 'office';

    this.stageGroup.visible = this.environmentMode === 'closet';
    this.bedroom.group.visible = inRoom;
    this.acervo.group.visible = this.environmentMode === 'acervo';
    this.office.group.visible = inOffice;

    if (inOffice) {
      this.scene.environment = this.office.envRT.texture;
      if (this.keyLight) {
        this.keyLight.position.set(0.85, 3.25, -2.35);
        this.keyLight.target.position.set(-0.15, 0.85, -0.85);
        const sc = this.keyLight.shadow.camera;
        sc.near = 0.5; sc.far = 11.0; sc.left = -3.4; sc.right = 3.4; sc.top = 2.8; sc.bottom = -2.8;
        this.keyLight.shadow.bias = -0.0004;
        this.keyLight.shadow.normalBias = 0.015;
        sc.updateProjectionMatrix();
        this.keyLight.target.updateMatrixWorld();
      }
      this._applyOfficeAtmosphere();
      return;
    }

    if (this.environmentMode === 'acervo') {
      this.scene.environment = this.acervo.envRT.texture;
      this.scene.background.setHex(0xd4d9df);
      this.scene.fog.color.setHex(0xc8cdd4);
      this.scene.fog.density = 0.004;
      this.scene.environmentIntensity = 1.15;
      if (this.hemiLight) {
        this.hemiLight.color.setHex(0xf4f7fb);
        this.hemiLight.groundColor.setHex(0x6a655e);
        this.hemiLight.intensity = 1.05;
      }
      if (this.keyLight) {
        this.keyLight.color.setHex(0xfff8ef);
        this.keyLight.intensity = 2.65;
        this.keyLight.position.set(2.8, 6.8, 1.8);
        this.keyLight.target.position.set(0, 0.4, 0);
        const sc = this.keyLight.shadow.camera;
        sc.near = 1.0; sc.far = 15.0; sc.left = -5.2; sc.right = 5.2; sc.top = 5.2; sc.bottom = -5.2;
        this.keyLight.shadow.bias = -0.0003;
        this.keyLight.shadow.normalBias = 0.015;
        this.keyLight.shadow.radius = 2.6;
        sc.updateProjectionMatrix();
        this.keyLight.target.updateMatrixWorld();
      }
      if (this.rimLight) {
        this.rimLight.color.setHex(0xeef4ff);
        this.rimLight.intensity = 0.55;
        this.rimLight.position.set(-2.4, 3.2, -3.2);
        this.rimLight.target.position.set(0, 1.1, 0);
        this.rimLight.target.updateMatrixWorld();
      }
      this.renderer.toneMappingExposure = 1.05;
      return;
    }

    if (inRoom) {
      this.scene.environment = this.bedroom.envRT.texture;
      if (this.keyLight) {
        this.keyLight.position.set(2.8, 3.0, 2.2);
        this.keyLight.target.position.set(-0.5, 0.8, -0.8);
        this.keyLight.shadow.camera.near = 0.5;
        this.keyLight.shadow.camera.far = 11.0;
        this.keyLight.shadow.camera.left = -3.4;
        this.keyLight.shadow.camera.right = 3.4;
        this.keyLight.shadow.camera.top = 2.8;
        this.keyLight.shadow.camera.bottom = -2.8;
        this.keyLight.shadow.bias = -0.0004;
        this.keyLight.shadow.normalBias = 0.016;
        this.keyLight.shadow.camera.updateProjectionMatrix();
        this.keyLight.target.updateMatrixWorld();
      }
      this._applyBedroomAtmosphere();
    } else {
      if (this.keyLight) {
        this.keyLight.shadow.camera.near = 0.5;
        this.keyLight.shadow.camera.far = 7.5;
        this.keyLight.shadow.camera.left = -1.35;
        this.keyLight.shadow.camera.right = 1.35;
        this.keyLight.shadow.camera.top = 1.65;
        this.keyLight.shadow.camera.bottom = -1.65;
        this.keyLight.shadow.bias = -0.00025;
        this.keyLight.shadow.normalBias = 0.008;
        this.keyLight.shadow.camera.updateProjectionMatrix();
      }
      this.followTarget(new THREE.Vector3(0, 0, 0));
      this.setLightingMode(this.lightingMode);
    }
  }

  setSleepDimming(isSleeping) {
    this.isSleeping = Boolean(isSleeping);
    if (this.environmentMode !== 'bedroom') return;
    this._applyBedroomAtmosphere();
  }

  getInteractableMeshes() {
    if (this.environmentMode === 'bedroom') return this.bedroom.getVisibleInteractables ? this.bedroom.getVisibleInteractables() : this.bedroom.interactables;
    if (this.environmentMode === 'office') return this.office.getVisibleInteractables();
    if (this.environmentMode === 'acervo') return this.acervo.getVisibleInteractables();
    return this.darkInteractables || [];
  }

  update(elapsed, dt = 0.016, camera = null) {
    if (this.ringMaterials[0]) {
      this.ringMaterials[0].opacity = 0.23 + 0.06 * Math.sin(elapsed * 0.9);
    }
    if (this.walkMarker?.visible) {
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 5.2);
      const sc = 0.88 + 0.28 * pulse;
      this._markerOuterMesh.scale.set(sc, sc, 1);
      this._markerOuterMat.opacity = 0.56 - 0.30 * pulse;
      this._markerInnerMat.opacity = 0.62 + 0.26 * Math.sin(elapsed * 5.2);
    }
    if (this.environmentMode === 'bedroom') {
      this.bedroom.update(elapsed, dt, camera);
    } else if (this.environmentMode === 'office') {
      this.office.update(elapsed, dt, camera);
    } else if (this.environmentMode === 'acervo') {
      this.acervo.update(elapsed, dt, camera);
    }
  }

  setGraphicsQuality(mode) {
    const out = this.post ? this.post.setQuality(mode) : 'low';
    const tier = this.post ? this.post.getResolvedTier() : 'low';
    this.pbrLib?.setDetailTier(tier);
    if (this.keyLight?.shadow) {
      const targetSize = tier === 'low' ? 512 : 1024;
      if (this.keyLight.shadow.mapSize.x !== targetSize) {
        this.keyLight.shadow.mapSize.set(targetSize, targetSize);
        this.keyLight.shadow.map?.dispose();
        this.keyLight.shadow.map = null;
      }
    }
    return out;
  }

  getGraphicsDebug() {
    return this.post ? this.post.getDebugInfo() : { supported: false, enabled: false };
  }

  render(camera) {
    if (this.post) {
      this.post.render(this.scene, camera);
    } else {
      this.renderer.render(this.scene, camera);
    }
  }

  dispose() {
    this.post?.dispose();
    this.pbrLib?.dispose();
    this.bedroom?.dispose();
    this.acervo?.dispose();
    this.office?.dispose();
    this.renderer.dispose();
  }
}
