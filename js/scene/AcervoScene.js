import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

/**
 * DarkAvatar V3.1 — Acervo: boutique gótica nórdica (concreto escuro, claraboia, lâmina d'água,
 * estátua sob vidro, totem de calçados, arara deslizante e bandeja de acessórios).
 * 100% procedural Three.js: sem assets externos, 1 luz com sombra (gerida pelo StageManager).
 */
const RACK_ORDER = ['tronco', 'calcas', 'shorts', 'cintos'];
const RACK_SPACING = 0.56;
const RACK_X = -3.12;
const RACK_Z0 = -1.5;
const SHOE_IDS = ['bota_dr_martens', 'tenis_airforce1_branco'];
const ACC_IDS = ['anel_prego_ch', 'anel_quadrado_prata', 'pulseira_hematita', 'munhequeira_punk', 'relogio_redmi_watch', 'corrente_grumet', 'colar_perolas_vw'];

export const ACERVO_POSITIONS = {
  spawn: { x: 2.5, z: 2.0 },
  exitDoor: { x: 3.58, z: 2.2 },
  exitWalk: { x: 3.0, z: 2.2 },
  statue: { x: 2.5, z: -2.3 },
};

export class AcervoScene {
  constructor(renderer) {
    this.group = new THREE.Group();
    this.group.name = 'AcervoBoutique';
    this.group.visible = false;
    this.interactables = [];
    this.textures = [];
    this.geometries = [];
    this.materials = [];
    this.rackCards = [];
    this.rackOffset = 0;
    this.rackTarget = 0;
    this.rackMinOffset = 0;
    this.rackMaxOffset = 0;
    this.cardRefs = []; // {itemId, mesh, label}
    this.statueBuilt = false;
    this.initialized = false;
    this.bounds = { minX: -2.8, maxX: 2.95, minZ: -2.6, maxZ: 3.4 };
    this.envRT = this._buildEnv(renderer);
    this._build();
  }

  _t(t) { this.textures.push(t); return t; }
  _g(g) { this.geometries.push(g); return g; }
  _m(m) { this.materials.push(m); return m; }

  _buildEnv(renderer) {
    const s = new THREE.Scene();
    s.add(new THREE.Mesh(new THREE.BoxGeometry(16, 16, 16), new THREE.MeshBasicMaterial({ color: 0x14171b, side: THREE.BackSide })));
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(3, 3.4), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xdbe6f2).multiplyScalar(6.0), side: THREE.DoubleSide }));
    sky.rotation.x = Math.PI / 2;
    sky.position.set(0.5, 7.0, 0.2);
    s.add(sky);
    const fill = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x9fb0c4).multiplyScalar(0.9), side: THREE.DoubleSide }));
    fill.position.set(0, 2.0, 7.5);
    fill.lookAt(0, 1.2, 0);
    s.add(fill);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const rt = pmrem.fromScene(s, 0.04);
    pmrem.dispose();
    return rt;
  }

  _concreteTex(base = 46, rep = [3, 1.5]) {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const x = c.getContext('2d');
    x.fillStyle = `rgb(${base},${base + 2},${base + 5})`;
    x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) {
      const v = base + (Math.random() - 0.5) * 34;
      x.fillStyle = `rgba(${v},${v + 2},${v + 5},0.35)`;
      x.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 3, 1 + Math.random() * 3);
    }
    x.strokeStyle = 'rgba(0,0,0,0.28)';
    x.lineWidth = 2;
    x.strokeRect(0, 0, 256, 256);
    const t = this._t(new THREE.CanvasTexture(c));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rep[0], rep[1]);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }

  _rippleTex() {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const x = c.getContext('2d');
    x.fillStyle = 'rgb(128,128,255)';
    x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 90; i++) {
      const cx = Math.random() * 256;
      const cy = Math.random() * 256;
      const r = 10 + Math.random() * 40;
      const g = x.createRadialGradient(cx, cy, r * 0.6, cx, cy, r);
      const dx = Math.random() > 0.5 ? 150 : 106;
      g.addColorStop(0, 'rgba(128,128,255,0)');
      g.addColorStop(0.7, `rgba(${dx},${dx},255,0.55)`);
      g.addColorStop(1, 'rgba(128,128,255,0)');
      x.fillStyle = g;
      x.beginPath();
      x.arc(cx, cy, r, 0, Math.PI * 2);
      x.fill();
    }
    const t = this._t(new THREE.CanvasTexture(c));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2, 1.4);
    return t;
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
    const wallMat = this._m(new THREE.MeshStandardMaterial({ color: 0x8a8d91, map: this._concreteTex(52, [3, 1.4]), roughness: 0.92, metalness: 0.02 }));
    const floorMat = this._m(new THREE.MeshStandardMaterial({ color: 0x777b80, map: this._concreteTex(36, [3.5, 4]), roughness: 0.36, metalness: 0.12, envMapIntensity: 0.9 }));
    const blackMetal = this._m(new THREE.MeshStandardMaterial({ color: 0x0c0d0f, roughness: 0.42, metalness: 0.85 }));
    const steel = this._m(new THREE.MeshStandardMaterial({ color: 0xa9adb3, roughness: 0.38, metalness: 0.95 }));
    this.blackMetal = blackMetal;

    const H = 4.6;
    const Z0 = -3.4;
    const Z1 = 4.7;
    const depth = Z1 - Z0;
    const zc = (Z0 + Z1) / 2;

    const floor = new THREE.Mesh(this._g(new THREE.PlaneGeometry(7.2, depth)), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, zc);
    floor.receiveShadow = true;
    this.group.add(floor);
    this.floor = floor;

    // Paredes (face única voltada para dentro => cutaway natural ao orbitar por fora)
    const back = new THREE.Mesh(this._g(new THREE.PlaneGeometry(7.2, H)), wallMat);
    back.position.set(0, H / 2, Z0);
    back.receiveShadow = true;
    this.group.add(back);
    const left = new THREE.Mesh(this._g(new THREE.PlaneGeometry(depth, H)), wallMat);
    left.rotation.y = Math.PI / 2;
    left.position.set(-3.6, H / 2, zc);
    left.receiveShadow = true;
    this.group.add(left);
    const right = new THREE.Mesh(this._g(new THREE.PlaneGeometry(depth, H)), wallMat);
    right.rotation.y = -Math.PI / 2;
    right.position.set(3.6, H / 2, zc);
    right.receiveShadow = true;
    this.group.add(right);

    // Teto com claraboia retangular x[-0.6,1.6] z[-1.4,1.8]
    const hx0 = -0.6, hx1 = 1.6, hz0 = -1.4, hz1 = 1.8, th = 0.3, cy = H + th / 2;
    this._box(hx0 + 3.6, th, depth, blackMetal, (hx0 - 3.6) / 2, cy, zc);
    this._box(3.6 - hx1, th, depth, blackMetal, (hx1 + 3.6) / 2, cy, zc);
    this._box(hx1 - hx0, th, hz0 - Z0, blackMetal, (hx0 + hx1) / 2, cy, (Z0 + hz0) / 2);
    this._box(hx1 - hx0, th, Z1 - hz1, blackMetal, (hx0 + hx1) / 2, cy, (hz1 + Z1) / 2);
    const glow = new THREE.Mesh(
      this._g(new THREE.PlaneGeometry(hx1 - hx0, hz1 - hz0)),
      this._m(new THREE.MeshBasicMaterial({ color: new THREE.Color(0xdde8f4).multiplyScalar(1.6), fog: false })),
    );
    glow.rotation.x = Math.PI / 2;
    glow.position.set((hx0 + hx1) / 2, H + 0.12, (hz0 + hz1) / 2);
    this.group.add(glow);

    this._buildPool();
    this._buildTotem(blackMetal);
    this._buildRack(blackMetal);
    this._buildSideboard(steel);
    this._buildStatuePedestal(blackMetal);
    this._buildExitDoor();
  }

  _buildPool() {
    const stone = this._m(new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.7, metalness: 0.1 }));
    const cx = 0, cz = -1.6, w = 2.6, d = 1.5, t = 0.12;
    this._box(w + 0.3, 0.07, t, stone, cx, 0.035, cz - d / 2 - t / 2);
    this._box(w + 0.3, 0.07, t, stone, cx, 0.035, cz + d / 2 + t / 2);
    this._box(t, 0.07, d, stone, cx - w / 2 - t / 2, 0.035, cz);
    this._box(t, 0.07, d, stone, cx + w / 2 + t / 2, 0.035, cz);
    this.rippleTex = this._rippleTex();
    this.waterMat = this._m(new THREE.MeshStandardMaterial({
      color: 0x050709, roughness: 0.04, metalness: 0.35, normalMap: this.rippleTex,
      normalScale: new THREE.Vector2(0.28, 0.28), envMapIntensity: 2.4,
    }));
    const water = new THREE.Mesh(this._g(new THREE.PlaneGeometry(w, d)), this.waterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.set(cx, 0.045, cz);
    water.receiveShadow = true;
    this.group.add(water);
  }

  _cardTexture(label, sub, thumb) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 320;
    const tex = this._t(new THREE.CanvasTexture(c));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const draw = (img) => {
      const x = c.getContext('2d');
      x.fillStyle = '#0b0c0e';
      x.fillRect(0, 0, 256, 320);
      x.strokeStyle = 'rgba(255,255,255,0.22)';
      x.lineWidth = 2;
      x.strokeRect(5, 5, 246, 310);
      if (img) {
        const s = Math.min(236 / img.width, 236 / img.height);
        x.drawImage(img, 128 - (img.width * s) / 2, 14 + (236 - img.height * s) / 2, img.width * s, img.height * s);
      }
      x.fillStyle = '#e8e8ea';
      x.font = '600 19px system-ui, sans-serif';
      x.textAlign = 'center';
      x.fillText(label.length > 22 ? `${label.slice(0, 21)}…` : label, 128, 276);
      x.fillStyle = '#7f8590';
      x.font = '14px system-ui, sans-serif';
      x.fillText(sub, 128, 300);
      tex.needsUpdate = true;
    };
    draw(null);
    return { tex, draw };
  }

  _makeCard(itemId, label, sub, w, h) {
    const { tex, draw } = this._cardTexture(label, sub);
    const mesh = new THREE.Mesh(this._g(new THREE.PlaneGeometry(w, h)), this._m(new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, toneMapped: false })));
    mesh.userData.interactable = 'item';
    mesh.userData.itemId = itemId;
    this.interactables.push(mesh);
    this.cardRefs.push({ itemId, draw });
    return mesh;
  }

  _buildTotem(blackMetal) {
    const g = new THREE.Group();
    g.position.set(-2.5, 0, -3.1);
    this.group.add(g);
    this._box(0.95, 2.1, 0.4, blackMetal, 0, 1.05, 0, { parent: g });
    const lightMat = this._m(new THREE.MeshBasicMaterial({ color: new THREE.Color(0xdfe9ff).multiplyScalar(1.4), toneMapped: false }));
    SHOE_IDS.forEach((id, i) => {
      const y = 1.58 - i * 0.62;
      this._box(0.86, 0.03, 0.02, lightMat, 0, y + 0.29, 0.21, { parent: g, cast: false, receive: false });
      const card = this._makeCard(id, id === 'bota_dr_martens' ? 'Dr. Martens' : 'Air Force 1', 'calçado', 0.5, 0.56);
      card.scale.setScalar(0.95);
      card.position.set(0, y, 0.215);
      g.add(card);
    });
    this.totemGroup = g;
  }

  _buildRack(blackMetal) {
    const g = new THREE.Group();
    this.rackGroup = g;
    this.group.add(g);
    // trilho
    const rail = new THREE.Mesh(this._g(new THREE.CylinderGeometry(0.02, 0.02, 4.6, 10)), blackMetal);
    rail.rotation.x = Math.PI / 2;
    rail.position.set(RACK_X + 0.1, 2.05, 0.8);
    rail.castShadow = true;
    this.group.add(rail);
    [-1.95, 3.4].forEach((z) => this._box(0.04, 2.2, 0.04, blackMetal, RACK_X + 0.1, 1.1, z, {}));
  }

  /** Preenche araras/bandeja/totem com miniaturas reais. */
  init({ items = [], getThumb = () => null } = {}) {
    this.items = items;
    this.getThumb = getThumb;
    if (!this.initialized) {
      const byCat = new Map();
      items.forEach((it) => {
        if (!RACK_ORDER.includes(it.category)) return;
        if (!byCat.has(it.category)) byCat.set(it.category, []);
        byCat.get(it.category).push(it);
      });
      let k = 0;
      RACK_ORDER.forEach((cat) => {
        (byCat.get(cat) || []).forEach((it) => {
          const card = this._makeCard(it.id, it.name, cat, 0.4, 0.5);
          card.userData.baseZ = RACK_Z0 + k * RACK_SPACING;
          card.position.set(RACK_X, 1.55, card.userData.baseZ);
          card.rotation.y = 1.05;
          const hook = new THREE.Mesh(this._g(new THREE.TorusGeometry(0.04, 0.007, 6, 12)), this.blackMetal);
          hook.position.set(0, 0.31, 0);
          card.add(hook);
          this.rackGroup.add(card);
          this.rackCards.push(card);
          k++;
        });
      });
      this.rackMaxOffset = 0;
      this.rackMinOffset = -Math.max(0, (k - 6) * RACK_SPACING);
      this.initialized = true;
    }
    this.refreshThumbs();
  }

  refreshThumbs() {
    if (!this.getThumb) return;
    const cfgs = new Map((this.items || []).map((i) => [i.id, i]));
    this.cardRefs.forEach((ref) => {
      const url = this.getThumb(ref.itemId);
      if (!url || ref.loaded === url) return;
      ref.loaded = url;
      const img = new Image();
      img.onload = () => ref.draw(img);
      img.src = url;
    });
    void cfgs;
  }

  slideRack(dir) {
    this.rackTarget = Math.max(this.rackMinOffset, Math.min(this.rackMaxOffset, this.rackTarget + dir * RACK_SPACING * 2));
  }

  _buildSideboard(steel) {
    const wood = this._m(new THREE.MeshStandardMaterial({ color: 0x101113, roughness: 0.55, metalness: 0.3 }));
    const velvet = this._m(new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 1, metalness: 0 }));
    const g = new THREE.Group();
    g.position.set(3.25, 0, -0.2);
    this.group.add(g);
    this._box(0.7, 0.88, 1.9, wood, 0, 0.44, 0, { parent: g });
    this._box(0.5, 0.012, 1.6, steel, -0.02, 0.894, 0, { parent: g });
    this._box(0.46, 0.01, 1.52, velvet, -0.02, 0.905, 0, { parent: g });
    const hit = new THREE.MeshStandardMaterial({ color: 0xc9ccd2, roughness: 0.22, metalness: 1.0, envMapIntensity: 1.6 });
    const pearl = new THREE.MeshStandardMaterial({ color: 0xf0ede6, roughness: 0.25, metalness: 0.1 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x23262b, roughness: 0.3, metalness: 0.8 });
    this.materials.push(hit, pearl, dark);
    const specs = {
      anel_prego_ch: () => new THREE.Mesh(this._g(new THREE.TorusGeometry(0.03, 0.008, 8, 20)), hit),
      anel_quadrado_prata: () => new THREE.Mesh(this._g(new THREE.TorusGeometry(0.03, 0.01, 4, 4)), hit),
      pulseira_hematita: () => new THREE.Mesh(this._g(new THREE.TorusGeometry(0.06, 0.012, 8, 24)), dark),
      munhequeira_punk: () => new THREE.Mesh(this._g(new THREE.CylinderGeometry(0.065, 0.065, 0.07, 20, 1, true)), dark),
      relogio_redmi_watch: () => {
        const w = new THREE.Group();
        w.add(new THREE.Mesh(this._g(new THREE.BoxGeometry(0.06, 0.012, 0.07)), dark));
        const band = new THREE.Mesh(this._g(new THREE.TorusGeometry(0.055, 0.009, 6, 20)), dark);
        band.rotation.x = Math.PI / 2;
        w.add(band);
        return w;
      },
      corrente_grumet: () => new THREE.Mesh(this._g(new THREE.TorusGeometry(0.12, 0.007, 6, 36)), hit),
      colar_perolas_vw: () => new THREE.Mesh(this._g(new THREE.TorusGeometry(0.1, 0.011, 8, 30)), pearl),
    };
    this.accItems = [];
    ACC_IDS.forEach((id, i) => {
      const obj = specs[id]();
      const z = -0.66 + i * 0.22;
      obj.position.set(-0.02, id.startsWith('anel') ? 0.94 : 0.93, z);
      if (obj.isMesh && obj.geometry.type === 'TorusGeometry') obj.rotation.x = Math.PI / 2 - (id.startsWith('anel') ? 0.5 : 0);
      if (obj.isMesh && obj.geometry.type === 'CylinderGeometry') obj.rotation.z = 0;
      obj.traverse((m) => { if (m.isMesh) m.castShadow = true; });
      // hitbox invisível maior para toque no celular
      const hb = new THREE.Mesh(this._g(new THREE.BoxGeometry(0.3, 0.14, 0.2)), this._m(new THREE.MeshBasicMaterial({ visible: false })));
      hb.position.copy(obj.position);
      hb.position.y += 0.03;
      hb.userData.interactable = 'accessory';
      hb.userData.itemId = id;
      g.add(obj);
      g.add(hb);
      this.interactables.push(hb);
      this.accItems.push({ id, obj });
    });
    this.sideboard = g;
  }

  _buildStatuePedestal(blackMetal) {
    const p = ACERVO_POSITIONS.statue;
    const g = new THREE.Group();
    g.position.set(p.x, 0, p.z);
    this.group.add(g);
    this._box(1.1, 0.28, 1.1, blackMetal, 0, 0.14, 0, { parent: g });
    this._box(0.5, 0.44, 0.5, blackMetal, 0, 0.5, -0.02, { parent: g });
    const glassMat = this._m(new THREE.MeshStandardMaterial({
      color: 0xbfd2e4, roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.14, depthWrite: false, envMapIntensity: 2.2,
    }));
    const glass = new THREE.Mesh(this._g(new THREE.BoxGeometry(1.0, 1.55, 1.0)), glassMat);
    glass.position.y = 0.28 + 0.775;
    glass.userData.interactable = 'statue';
    glass.renderOrder = 5;
    g.add(glass);
    this.interactables.push(glass);
    const edges = new THREE.LineSegments(
      this._g(new THREE.EdgesGeometry(glass.geometry)),
      this._m(new THREE.LineBasicMaterial({ color: 0xe6eef7, transparent: true, opacity: 0.55 })),
    );
    glass.add(edges);
    this.statueGroup = g;
  }

  /** Clona o corpo carregado, congela em pose sentada e aplica material de gesso. */
  buildStatue(baseGroup) {
    if (this.statueBuilt || !baseGroup) return;
    try {
      const clone = SkeletonUtils.clone(baseGroup);
      const plaster = this._m(new THREE.MeshStandardMaterial({ color: 0x9b9893, roughness: 0.88, metalness: 0.0 }));
      clone.traverse((o) => {
        if (o.isMesh || o.isSkinnedMesh) {
          o.material = plaster;
          o.castShadow = true;
          o.receiveShadow = true;
          o.frustumCulled = false;
          o.visible = !/cabelo|hair|lash|cilio|barba|beard|sobrancelha|brow/i.test(o.name);
        }
      });
      const holder = new THREE.Group();
      holder.add(clone);
      holder.position.set(0, 0.28, 0);
      const p = ACERVO_POSITIONS.statue;
      holder.rotation.y = Math.atan2(-p.x, 4.0 - p.z) + 0.15;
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
      const hipsDrop = 0.42;
      if (hips) hips.position.y -= hipsDrop / (hips.parent?.getWorldScale(new THREE.Vector3()).y || 1);
      holder.updateMatrixWorld(true);
      ['left', 'right'].forEach((s) => {
        const side = s === 'left' ? 1 : -1;
        aim(bones[`${s}upleg`], bones[`${s}leg`], new THREE.Vector3(side * 0.08, -0.04, 1));
        aim(bones[`${s}leg`], bones[`${s}foot`], new THREE.Vector3(0, -1, 0.05));
        aim(bones[`${s}arm`], bones[`${s}forearm`], new THREE.Vector3(side * 0.22, -1, 0.1));
        aim(bones[`${s}forearm`], bones[`${s}hand`], new THREE.Vector3(side * 0.1, -0.55, 0.8));
      });
      if (bones.head) {
        bones.head.rotation.x += 0.18; // leve olhar para baixo
      }
      this.statueBuilt = true;
    } catch (err) {
      console.warn('[Acervo] estátua indisponível', err);
    }
  }

  _buildExitDoor() {
    const p = ACERVO_POSITIONS.exitDoor;
    const g = new THREE.Group();
    g.position.set(p.x - 0.03, 0, p.z);
    g.rotation.y = -Math.PI / 2;
    this.group.add(g);
    const black = this._m(new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.6, metalness: 0.4 }));
    const light = this._m(new THREE.MeshBasicMaterial({ color: new THREE.Color(0x9fd0ff).multiplyScalar(1.3), toneMapped: false }));
    const door = this._box(0.9, 2.3, 0.05, black, 0, 1.15, 0, { parent: g, cast: false });
    door.userData.interactable = 'door_exit';
    this.interactables.push(door);
    this._box(0.02, 2.3, 0.02, light, -0.46, 1.15, 0.02, { parent: g, cast: false, receive: false });
    this._box(0.02, 2.3, 0.02, light, 0.46, 1.15, 0.02, { parent: g, cast: false, receive: false });
    this._box(0.94, 0.02, 0.02, light, 0, 2.31, 0.02, { parent: g, cast: false, receive: false });
  }

  clampWalkPoint(x, z) {
    const b = this.bounds;
    let cx = Math.max(b.minX, Math.min(b.maxX, x));
    let cz = Math.max(b.minZ, Math.min(b.maxZ, z));
    if (Math.abs(cx) < 1.7 && cz < -0.7) cz = -0.7; // lâmina d'água
    if (cx > 1.55 && cz < -1.2) cx = 1.55; // estátua
    if (cx < -1.5 && cz < -2.2) cz = -2.2; // totem
    return { x: cx, z: cz };
  }

  update(elapsed, dt) {
    if (this.rippleTex) {
      this.rippleTex.offset.x = elapsed * 0.012;
      this.rippleTex.offset.y = Math.sin(elapsed * 0.2) * 0.02 + elapsed * 0.008;
    }
    if (this.rackCards.length) {
      this.rackOffset += (this.rackTarget - this.rackOffset) * (1 - Math.exp(-7 * dt));
      this.rackCards.forEach((c) => {
        const z = c.userData.baseZ + this.rackOffset;
        c.position.z = z;
        const inRange = z > RACK_Z0 - 0.3 && z < RACK_Z0 + RACK_SPACING * 6.4;
        c.visible = inRange;
      });
    }
  }

  getVisibleInteractables() {
    return this.interactables.filter((m) => m.visible !== false);
  }

  dispose() {
    this.envRT?.dispose();
    this.textures.forEach((t) => t.dispose());
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
  }
}
