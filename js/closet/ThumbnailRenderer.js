import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/**
 * Generates crisp "Fits"-style isolated 3D thumbnails for BOTH clothing items
 * and hair options (combined onto a cached static head/bust snapshot) using
 * ONE shared hidden offscreen WebGLRenderer.
 */
export class ThumbnailRenderer {
  constructor(gltfLoader, size = 256) {
    this.gltfLoader = gltfLoader;
    this.size = size;
    this.cache = new Map();
    this._baseGltfPromise = null;
    this._renderer = null;
    this._scene = null;
    this._envRT = null;
    this._camera = new THREE.PerspectiveCamera(34, 1, 0.02, 10);
  }

  _ensureRenderer() {
    if (this._renderer) return;
    this._renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'low-power',
    });
    this._renderer.setPixelRatio(1);
    this._renderer.setSize(this.size, this.size, false);
    this._renderer.outputColorSpace = THREE.SRGBColorSpace;
    this._renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this._renderer.toneMappingExposure = 1.06;

    this._scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this._renderer);
    const room = new RoomEnvironment();
    this._envRT = pmrem.fromScene(room, 0.04);
    this._scene.environment = this._envRT.texture;
    this._scene.environmentIntensity = 0.72;
    room.dispose();
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight(0xd8e2f8, 0x0c0e14, 0.48);
    this._scene.add(hemi);
    const key = new THREE.DirectionalLight(0xfff0e4, 2.15);
    key.position.set(-1.5, 2.2, 2.5);
    this._scene.add(key);
    const rim = new THREE.DirectionalLight(0xaac4f0, 1.35);
    rim.position.set(1.8, 1.4, -2.0);
    this._scene.add(rim);
  }

  _toStaticMesh(obj) {
    const geo = obj.geometry.clone();
    geo.deleteAttribute('skinIndex');
    geo.deleteAttribute('skinWeight');
    const mat = Array.isArray(obj.material)
      ? obj.material.map((m) => m.clone())
      : obj.material.clone();
    const m = new THREE.Mesh(geo, mat);
    m.applyMatrix4(obj.matrixWorld);
    return { mesh: m, geo, mat };
  }

  _captureGroup(group, cfg, tempGeos, tempMats, boxOverride = null) {
    const box = boxOverride || new THREE.Box3().setFromObject(group);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const yOff = cfg.targetYOffset || 0;
    group.position.set(-center.x, -center.y + yOff, -center.z);
    this._scene.add(group);

    const maxDim = Math.max(size.x, size.y, size.z, 0.05);
    const fovRad = THREE.MathUtils.degToRad(this._camera.fov);
    const dist = (maxDim / (2 * Math.tan(fovRad / 2))) * (cfg.distanceScale || 1.38);

    const az = THREE.MathUtils.degToRad(cfg.azimuth ?? 24);
    const el = THREE.MathUtils.degToRad(cfg.elevation ?? 12);
    this._camera.position.set(
      Math.sin(az) * Math.cos(el) * dist,
      Math.sin(el) * dist,
      Math.cos(az) * Math.cos(el) * dist,
    );
    this._camera.lookAt(0, 0, 0);

    this._renderer.clear();
    this._renderer.render(this._scene, this._camera);
    const dataUrl = this._renderer.domElement.toDataURL('image/png');

    this._scene.remove(group);
    tempGeos.forEach((g) => g.dispose());
    tempMats.forEach((m) => m.dispose());
    return dataUrl;
  }

  async renderItem(item) {
    const key = `item:${item.id}`;
    if (this.cache.has(key)) return this.cache.get(key);
    this._ensureRenderer();

    const gltf = await this.gltfLoader.loadAsync(item.path);
    const group = new THREE.Group();
    const tempGeos = [];
    const tempMats = [];

    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((obj) => {
      if (!obj.isMesh && !obj.isSkinnedMesh) return;
      const { mesh, geo, mat } = this._toStaticMesh(obj);
      group.add(mesh);
      tempGeos.push(geo);
      if (Array.isArray(mat)) tempMats.push(...mat);
      else tempMats.push(mat);
    });

    const cfg = item.thumbCamera || { azimuth: 24, elevation: 12, distanceScale: 1.38 };
    const dataUrl = this._captureGroup(group, cfg, tempGeos, tempMats);
    this.cache.set(key, dataUrl);
    return dataUrl;
  }

  _loadBaseOnce(basePath) {
    if (!this._baseGltfPromise) {
      this._baseGltfPromise = this.gltfLoader.loadAsync(basePath);
    }
    return this._baseGltfPromise;
  }

  /**
   * Renders a crisp 3D bust portrait thumbnail for a hair style (long hair or buzzcut #0).
   */
  async renderHairOption(opt, basePath) {
    const key = `hair:${opt.id}`;
    if (this.cache.has(key)) return this.cache.get(key);
    this._ensureRenderer();

    const baseGltf = await this._loadBaseOnce(basePath);
    baseGltf.scene.updateMatrixWorld(true);

    const group = new THREE.Group();
    const tempGeos = [];
    const tempMats = [];

    const includeBaseNames = new Set([
      'Avatar_Corpo_Base',
      'Avatar_Olhos',
      'Avatar_Sobrancelhas',
      'Avatar_Cilios',
    ]);
    if (opt.type === 'base_nodes') {
      (opt.nodes || []).forEach((n) => includeBaseNames.add(n));
    }

    const matchesSet = (obj, set) => set.has(obj.name) || set.has(obj.parent?.name);
    let headRefBox = null;

    baseGltf.scene.traverse((obj) => {
      if (!obj.isMesh && !obj.isSkinnedMesh) return;
      if (!matchesSet(obj, includeBaseNames)) return;
      const { mesh, geo, mat } = this._toStaticMesh(obj);
      // Clip body geometry below upper neck/shoulders using a clean horizontal bounding frame
      group.add(mesh);
      tempGeos.push(geo);
      if (Array.isArray(mat)) tempMats.push(...mat);
      else tempMats.push(mat);

      if (obj.name.startsWith('Avatar_Olhos') || obj.parent?.name?.startsWith('Avatar_Olhos')) {
        headRefBox = new THREE.Box3().setFromObject(mesh);
      }
    });

    if (opt.type === 'glb' && opt.path) {
      const hGltf = await this.gltfLoader.loadAsync(opt.path);
      hGltf.scene.updateMatrixWorld(true);
      hGltf.scene.traverse((obj) => {
        if (!obj.isMesh && !obj.isSkinnedMesh) return;
        const { mesh, geo, mat } = this._toStaticMesh(obj);
        group.add(mesh);
        tempGeos.push(geo);
        if (Array.isArray(mat)) tempMats.push(...mat);
        else tempMats.push(mat);
      });
    }

    // Frame consistently around the head (long hair pulls slightly wider to show waves)
    const eyeCenter = headRefBox
      ? headRefBox.getCenter(new THREE.Vector3())
      : new THREE.Vector3(0, 1.636, 0.138);

    const frameBox = opt.id === 'longo'
      ? new THREE.Box3(
          new THREE.Vector3(-0.18, eyeCenter.y - 0.34, -0.15),
          new THREE.Vector3(0.18, eyeCenter.y + 0.14, 0.15),
        )
      : new THREE.Box3(
          new THREE.Vector3(-0.145, eyeCenter.y - 0.19, -0.14),
          new THREE.Vector3(0.145, eyeCenter.y + 0.14, 0.14),
        );

    const cfg = opt.thumbCamera || { azimuth: 28, elevation: 6, distanceScale: 1.15 };
    const dataUrl = this._captureGroup(group, cfg, tempGeos, tempMats, frameBox);
    this.cache.set(key, dataUrl);
    return dataUrl;
  }

  dispose() {
    this._baseGltfPromise = null;
    this._envRT?.dispose();
    this._renderer?.dispose();
    this._renderer = null;
  }
}
