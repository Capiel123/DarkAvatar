import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

/**
 * DarkAvatar V3.1.1 — Acervo (Closet Galeria Rick Owens / Nórdico Minimalista)
 * - Paredes e teto com cutaway automático 360° (nunca tampam a câmera)
 * - Iluminação natural suave pela claraboia + concreto cinza arquitetônico
 * - Lâmina d'água reflexiva com cascata minimalista animada
 * - Estátua preta agachada/sentada estilo mesa Rick Owens (tampo de vidro + objetos em cima)
 * - Arara com peças .glb reais penduradas em cabides (deslizável)
 * - Totem vertical com caixas de vidro e calçados .glb reais
 * - Caixa de couro chique sobre aparador com acessórios .glb reais do usuário
 */
const RACK_ORDER = ['tronco', 'calcas', 'shorts', 'cintos'];
const RACK_SPACING = 0.62;
const RACK_X = -2.95;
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
  spawn: { x: 2.15, z: 2.25 },
  exitDoor: { x: 3.55, z: 2.35 },
  exitWalk: { x: 2.85, z: 2.35 },
  statue: { x: 2.25, z: -2.05 },
};

export class AcervoScene {
  constructor(renderer, gltfLoader = null) {
    this.group = new THREE.Group();
    this.group.name = 'AcervoBoutique';
    this.group.visible = false;
    this.gltfLoader = gltfLoader;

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
    this.bounds = { minX: -2.35, maxX: 2.85, minZ: -0.9, maxZ: 3.65 };

    // Cutaway containers para órbita 360° limpa
    this.wallGroups = {
      back: new THREE.Group(),
      left: new THREE.Group(),
      right: new THREE.Group(),
      ceiling: new THREE.Group(),
    };
    this.group.add(
      this.wallGroups.back,
      this.wallGroups.left,
      this.wallGroups.right,
      this.wallGroups.ceiling,
    );

    this.envRT = this._buildEnv(renderer);
    this._build();
  }

  _t(t) { this.textures.push(t); return t; }
  _g(g) { this.geometries.push(g); return g; }
  _m(m) { this.materials.push(m); return m; }

  _buildEnv(renderer) {
    const s = new THREE.Scene();
    s.add(new THREE.Mesh(
      new THREE.BoxGeometry(16, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0x262a32, side: THREE.BackSide }),
    ));
    // Claraboia ampla trazendo luz natural nublada
    const sky = new THREE.Mesh(
      new THREE.PlaneGeometry(4.2, 4.6),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0xe6eff8).multiplyScalar(5.5), side: THREE.DoubleSide }),
    );
    sky.rotation.x = Math.PI / 2;
    sky.position.set(0.2, 7.0, 0.0);
    s.add(sky);

    const fill = new THREE.Mesh(
      new THREE.PlaneGeometry(7, 4),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0xb6c3d1).multiplyScalar(1.35), side: THREE.DoubleSide }),
    );
    fill.position.set(0, 2.2, 7.5);
    fill.lookAt(0, 1.2, 0);
    s.add(fill);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const rt = pmrem.fromScene(s, 0.04);
    pmrem.dispose();
    return rt;
  }

  _concreteTex(base = 96, rep = [3, 1.5]) {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const x = c.getContext('2d');
    x.fillStyle = `rgb(${base},${base + 3},${base + 7})`;
    x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2400; i++) {
      const v = base + (Math.random() - 0.5) * 30;
      x.fillStyle = `rgba(${v},${v + 2},${v + 5},0.30)`;
      x.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 3, 1 + Math.random() * 3);
    }
    x.strokeStyle = 'rgba(0,0,0,0.20)';
    x.lineWidth = 2;
    x.strokeRect(0, 0, 256, 256);
    const t = this._t(new THREE.CanvasTexture(c));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rep[0], rep[1]);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }

  _leatherTex() {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const x = c.getContext('2d');
    x.fillStyle = '#141316';
    x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 4200; i++) {
      const v = 16 + Math.random() * 18;
      x.fillStyle = `rgba(${v},${v},${v + 2},0.45)`;
      x.beginPath();
      x.arc(Math.random() * 256, Math.random() * 256, 0.8 + Math.random() * 1.4, 0, Math.PI * 2);
      x.fill();
    }
    // Costura pespontada na borda
    x.strokeStyle = 'rgba(185,180,170,0.42)';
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
    x.fillStyle = 'rgb(128,128,255)';
    x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 95; i++) {
      const cx = Math.random() * 256;
      const cy = Math.random() * 256;
      const r = 10 + Math.random() * 38;
      const g = x.createRadialGradient(cx, cy, r * 0.55, cx, cy, r);
      const dx = Math.random() > 0.5 ? 154 : 102;
      g.addColorStop(0, 'rgba(128,128,255,0)');
      g.addColorStop(0.7, `rgba(${dx},${dx},255,0.6)`);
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
    x.fillStyle = 'rgba(180,210,235,0.28)';
    x.fillRect(0, 0, 128, 256);
    for (let i = 0; i < 90; i++) {
      const px = Math.random() * 128;
      const py = Math.random() * 256;
      const h = 24 + Math.random() * 64;
      const a = 0.25 + Math.random() * 0.55;
      x.fillStyle = `rgba(225,240,255,${a})`;
      x.fillRect(px, py, 1.5 + Math.random() * 2.5, h);
    }
    const t = this._t(new THREE.CanvasTexture(c));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1, 1.5);
    t.colorSpace = THREE.SRGBColorSpace;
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
    const wallMat = this._m(new THREE.MeshStandardMaterial({
      color: 0xaab0b8,
      map: this._concreteTex(96, [3, 1.4]),
      roughness: 0.88,
      metalness: 0.04,
      envMapIntensity: 0.9,
    }));
    const floorMat = this._m(new THREE.MeshStandardMaterial({
      color: 0x8f949c,
      map: this._concreteTex(64, [3.5, 4]),
      roughness: 0.34,
      metalness: 0.14,
      envMapIntensity: 1.05,
    }));
    const blackMetal = this._m(new THREE.MeshStandardMaterial({
      color: 0x16181c,
      roughness: 0.38,
      metalness: 0.82,
    }));
    const steel = this._m(new THREE.MeshStandardMaterial({
      color: 0xb6bbc2,
      roughness: 0.32,
      metalness: 0.92,
    }));
    this.blackMetal = blackMetal;

    const H = 4.5;
    const Z0 = -3.4;
    const Z1 = 4.6;
    const depth = Z1 - Z0;
    const zc = (Z0 + Z1) / 2;

    const floor = new THREE.Mesh(this._g(new THREE.PlaneGeometry(7.2, depth)), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, zc);
    floor.receiveShadow = true;
    this.group.add(floor);
    this.floor = floor;

    // Paredes com cutaway automático
    const back = new THREE.Mesh(this._g(new THREE.PlaneGeometry(7.2, H)), wallMat);
    back.position.set(0, H / 2, Z0);
    back.receiveShadow = true;
    this.wallGroups.back.add(back);

    const left = new THREE.Mesh(this._g(new THREE.PlaneGeometry(depth, H)), wallMat);
    left.rotation.y = Math.PI / 2;
    left.position.set(-3.6, H / 2, zc);
    left.receiveShadow = true;
    this.wallGroups.left.add(left);

    const right = new THREE.Mesh(this._g(new THREE.PlaneGeometry(depth, H)), wallMat);
    right.rotation.y = -Math.PI / 2;
    right.position.set(3.6, H / 2, zc);
    right.receiveShadow = true;
    this.wallGroups.right.add(right);

    // Claraboia ampla no teto (moldura arquitetônica + vidro luminoso + feixe de luz)
    const cg = this.wallGroups.ceiling;
    const hx0 = -1.25, hx1 = 1.45, hz0 = -1.9, hz1 = 1.7;
    const frameMat = this._m(new THREE.MeshStandardMaterial({ color: 0x383c42, roughness: 0.78, metalness: 0.1 }));
    this._box(hx0 + 3.6, 0.16, depth, frameMat, (hx0 - 3.6) / 2, H, zc, { parent: cg, cast: false });
    this._box(3.6 - hx1, 0.16, depth, frameMat, (hx1 + 3.6) / 2, H, zc, { parent: cg, cast: false });
    this._box(hx1 - hx0, 0.16, hz0 - Z0, frameMat, (hx0 + hx1) / 2, H, (Z0 + hz0) / 2, { parent: cg, cast: false });
    this._box(hx1 - hx0, 0.16, Z1 - hz1, frameMat, (hx0 + hx1) / 2, H, (hz1 + Z1) / 2, { parent: cg, cast: false });

    // Vidro da claraboia + travessas metálicas
    const skyW = hx1 - hx0;
    const skyD = hz1 - hz0;
    const skyCx = (hx0 + hx1) / 2;
    const skyCz = (hz0 + hz1) / 2;
    const skyGlow = new THREE.Mesh(
      this._g(new THREE.PlaneGeometry(skyW, skyD)),
      this._m(new THREE.MeshBasicMaterial({ color: new THREE.Color(0xeaf2fb).multiplyScalar(1.35), side: THREE.DoubleSide, fog: false })),
    );
    skyGlow.rotation.x = Math.PI / 2;
    skyGlow.position.set(skyCx, H + 0.04, skyCz);
    cg.add(skyGlow);
    for (const zBar of [-0.7, 0.5]) {
      this._box(skyW, 0.06, 0.05, blackMetal, skyCx, H - 0.02, zBar, { parent: cg, cast: false });
    }

    // Feixe sutil de luz natural descendo da claraboia (não bloqueia cliques nem câmera)
    const beamMat = this._m(new THREE.MeshBasicMaterial({
      color: 0xdce9f7,
      transparent: true,
      opacity: 0.045,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    }));
    const beam = new THREE.Mesh(this._g(new THREE.CylinderGeometry(1.2, 2.0, 4.3, 16, 1, true)), beamMat);
    beam.position.set(skyCx, 2.2, skyCz);
    cg.add(beam);

    this._buildPoolAndWaterfall();
    this._buildTotem(blackMetal);
    this._buildRack(blackMetal);
    this._buildSideboard(steel);
    this._buildStatuePedestal(blackMetal);
    this._buildExitDoor(blackMetal);
  }

  _buildPoolAndWaterfall() {
    const stone = this._m(new THREE.MeshStandardMaterial({ color: 0x3b3f47, roughness: 0.65, metalness: 0.08 }));
    const cx = 0.0, cz = -1.75, w = 2.5, d = 1.45, t = 0.14;
    this._box(w + 0.3, 0.08, t, stone, cx, 0.04, cz - d / 2 - t / 2);
    this._box(w + 0.3, 0.08, t, stone, cx, 0.04, cz + d / 2 + t / 2);
    this._box(t, 0.08, d, stone, cx - w / 2 - t / 2, 0.04, cz);
    this._box(t, 0.08, d, stone, cx + w / 2 + t / 2, 0.04, cz);

    this.rippleTex = this._rippleTex();
    this.waterMat = this._m(new THREE.MeshStandardMaterial({
      color: 0x101820,
      roughness: 0.05,
      metalness: 0.38,
      normalMap: this.rippleTex,
      normalScale: new THREE.Vector2(0.32, 0.32),
      envMapIntensity: 2.8,
    }));
    const water = new THREE.Mesh(this._g(new THREE.PlaneGeometry(w, d)), this.waterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.set(cx, 0.055, cz);
    water.receiveShadow = true;
    this.group.add(water);

    // Lâmina / cascata minimalista de pedra escorrendo na parede do fundo sobre a piscina
    const spoutWall = this.wallGroups.back;
    this._box(1.5, 2.35, 0.22, stone, cx, 1.18, -3.26, { parent: spoutWall });
    this._box(1.22, 0.06, 0.28, this.blackMetal, cx, 2.18, -3.14, { parent: spoutWall });
    this.waterfallTex = this._waterfallTex();
    const fallMat = this._m(new THREE.MeshBasicMaterial({
      map: this.waterfallTex,
      color: 0xd0e4f5,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      side: THREE.DoubleSide,
    }));
    const fall = new THREE.Mesh(this._g(new THREE.PlaneGeometry(1.12, 2.12)), fallMat);
    fall.position.set(cx, 1.11, -3.02);
    spoutWall.add(fall);
  }

  _buildTotem(blackMetal) {
    const g = new THREE.Group();
    g.position.set(-2.35, 0, -2.95);
    this.group.add(g);
    this.totemGroup = g;

    // Monólito estreito brutalista
    this._box(0.86, 2.15, 0.46, blackMetal, 0, 1.075, 0, { parent: g });

    const glassMat = this._m(new THREE.MeshStandardMaterial({
      color: 0xcbe0f2,
      roughness: 0.05,
      metalness: 0.1,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      envMapIntensity: 2.0,
    }));
    const lightMat = this._m(new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xe6f0fa).multiplyScalar(1.35),
      toneMapped: false,
    }));

    this.shoeSlots = [];
    SHOE_IDS.forEach((id, i) => {
      const y = 1.56 - i * 0.62;
      // Nicho + fita de luz
      this._box(0.68, 0.02, 0.34, lightMat, 0, y + 0.24, 0.32, { parent: g, cast: false, receive: false });
      this._box(0.68, 0.03, 0.36, blackMetal, 0, y - 0.24, 0.32, { parent: g });

      // Caixa de vidro envolvendo o calçado
      const vitrine = new THREE.Mesh(this._g(new THREE.BoxGeometry(0.72, 0.46, 0.44)), glassMat);
      vitrine.position.set(0, y, 0.32);
      vitrine.renderOrder = 4;
      vitrine.userData.interactable = 'item';
      vitrine.userData.itemId = id;
      g.add(vitrine);
      this.interactables.push(vitrine);

      const edges = new THREE.LineSegments(
        this._g(new THREE.EdgesGeometry(vitrine.geometry)),
        this._m(new THREE.LineBasicMaterial({ color: 0xe6eef7, transparent: true, opacity: 0.48 })),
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
    rail.position.set(RACK_X + 0.02, 2.02, 0.75);
    rail.castShadow = true;
    this.wallGroups.left.add(rail);
    [-1.85, 3.35].forEach((z) => {
      this._box(0.05, 2.1, 0.05, blackMetal, RACK_X + 0.02, 1.05, z, { parent: this.wallGroups.left });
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
      (gltf) => {
        const model = this._extractStaticModel(gltf.scene);
        onLoaded(model);
      },
      undefined,
      () => {},
    );
  }

  /** Carrega os .glb reais das roupas na arara, dos tênis no totem e dos acessórios na caixa de couro. */
  init({ items = [] } = {}) {
    this.items = items;
    if (this.initialized) return;
    this.initialized = true;

    const byId = new Map(items.map((i) => [i.id, i]));

    // 1) Roupas penduradas na arara (modelos 3D reais em cabides)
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
        holder.position.set(RACK_X, 2.02, holder.userData.baseZ);
        holder.rotation.y = Math.PI / 2;

        // Cabide minimalista preto
        const hook = new THREE.Mesh(this._g(new THREE.TorusGeometry(0.032, 0.006, 6, 12)), this.blackMetal);
        hook.position.set(0, -0.02, 0);
        holder.add(hook);
        const bar = new THREE.Mesh(this._g(new THREE.BoxGeometry(0.42, 0.016, 0.018)), this.blackMetal);
        bar.position.set(0, -0.09, 0);
        holder.add(bar);

        // Hitbox confortável para clicar na peça
        const hb = new THREE.Mesh(
          this._g(new THREE.BoxGeometry(0.48, 0.92, 0.24)),
          this._m(new THREE.MeshBasicMaterial({ visible: false })),
        );
        hb.position.set(0, -0.52, 0);
        hb.userData.interactable = 'item';
        hb.userData.itemId = it.id;
        holder.add(hb);
        this.interactables.push(hb);

        // Fallback discreto caso o .glb falhe
        const fallback = new THREE.Mesh(
          this._g(new THREE.BoxGeometry(0.36, 0.56, 0.04)),
          this._m(new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.85 })),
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

    // 2) Calçados reais dentro das caixas de vidro do Totem
    for (const slot of this.shoeSlots) {
      const it = byId.get(slot.id);
      if (!it) continue;
      this._loadItemModel(it, (model) => {
        this._centerMeshAt(model, { maxDim: 0.32, anchor: 'bottom' });
        model.rotation.y = 0.12;
        slot.holder.add(model);
      });
    }

    // 3) Acessórios reais do usuário na caixa de couro chique (com fallback se 403)
    const fbMat = this._m(new THREE.MeshStandardMaterial({ color: 0xc2c6ce, roughness: 0.28, metalness: 0.9 }));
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

  _buildSideboard(steel) {
    const darkWood = this._m(new THREE.MeshStandardMaterial({ color: 0x191b1f, roughness: 0.5, metalness: 0.25 }));
    const leather = this._m(new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this._leatherTex(),
      roughness: 0.42,
      metalness: 0.12,
    }));
    const velvet = this._m(new THREE.MeshStandardMaterial({ color: 0x0c0c0f, roughness: 0.96, metalness: 0.0 }));

    const g = new THREE.Group();
    g.position.set(3.15, 0, -0.15);
    this.group.add(g);
    this.sideboard = g;

    // Aparador minimalista
    this._box(0.72, 0.88, 1.95, darkWood, 0, 0.44, 0, { parent: g });

    // Caixa de couro chique aberta (tampa traseira levantada + divisórias de veludo + fecho em aço)
    this._box(0.54, 0.055, 1.66, leather, -0.02, 0.908, 0, { parent: g });
    this._box(0.48, 0.014, 1.58, velvet, -0.02, 0.935, 0, { parent: g });
    this._box(0.05, 0.025, 0.12, steel, -0.295, 0.91, 0, { parent: g }); // fecho de aço escovado
    const lid = this._box(0.54, 0.03, 1.66, leather, 0.22, 1.15, 0, { parent: g });
    lid.rotation.z = -1.25;

    this.accSlots = [];
    ACC_IDS.forEach((id, i) => {
      const z = -0.66 + i * 0.22;
      if (i > 0) {
        this._box(0.46, 0.022, 0.01, leather, -0.02, 0.942, z - 0.11, { parent: g });
      }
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

    // Pedestal baixo escuro
    this._box(1.18, 0.16, 1.18, blackMetal, 0, 0.08, 0, { parent: g });

    // Mesa de vidro apoiada acima da estátua agachada (estilo Rick Owens Table)
    const glassMat = this._m(new THREE.MeshPhysicalMaterial({
      color: 0xd4e4f0,
      roughness: 0.06,
      metalness: 0.05,
      transparent: true,
      opacity: 0.28,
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
      this._m(new THREE.LineBasicMaterial({ color: 0xeaf2fa, transparent: true, opacity: 0.6 })),
    );
    top.add(edges);

    // Finos apoios de vidro/metal nos cantos traseiros para sustentar o tampo
    [[-0.5, -0.5], [0.5, -0.5]].forEach(([px, pz]) => {
      this._box(0.024, tableY - 0.16, 0.024, blackMetal, px, (tableY + 0.16) / 2, pz, { parent: g });
    });

    // Objetos minimalistas sobre a mesa de vidro
    const bookMat = this._m(new THREE.MeshStandardMaterial({ color: 0x141518, roughness: 0.72, metalness: 0.1 }));
    const vaseMat = this._m(new THREE.MeshStandardMaterial({ color: 0x2c2e33, roughness: 0.55, metalness: 0.2 }));
    const brassMat = this._m(new THREE.MeshStandardMaterial({ color: 0xb0a38e, roughness: 0.28, metalness: 0.9 }));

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

  /** Clona o avatar em pedra preta fosca agachada/sentada sustentando a mesa de vidro (Rick Owens). */
  buildStatue(baseGroup) {
    if (this.statueBuilt || !baseGroup) return;
    try {
      const clone = SkeletonUtils.clone(baseGroup);
      const blackStone = this._m(new THREE.MeshStandardMaterial({
        color: 0x16171a,
        roughness: 0.86,
        metalness: 0.06,
        envMapIntensity: 0.75,
      }));
      clone.traverse((o) => {
        if (o.isMesh || o.isSkinnedMesh) {
          o.material = blackStone;
          o.castShadow = true;
          o.receiveShadow = true;
          o.frustumCulled = false;
          // Oculta cabelo/cílios para evitar mechas atravessando os ombros e manter escultura monolítica
          o.visible = !/cabelo|hair|lash|cilio|barba|beard|sobrancelha|brow/i.test(o.name);
        }
      });

      const holder = new THREE.Group();
      holder.add(clone);
      holder.position.set(0, 0.16, 0.06);
      const p = ACERVO_POSITIONS.statue;
      holder.rotation.y = Math.atan2(-p.x, 3.0 - p.z) + 0.18;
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

      // Pose agachada/sentada compacta sob a mesa de vidro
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
      if (bones.head) {
        bones.head.rotation.x += 0.26;
      }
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
    this.wallGroups.right.add(g);

    const doorMat = this._m(new THREE.MeshStandardMaterial({ color: 0x0b0c0f, roughness: 0.55, metalness: 0.35 }));
    const frameMat = this._m(new THREE.MeshStandardMaterial({ color: 0x202329, roughness: 0.7, metalness: 0.2 }));
    const light = this._m(new THREE.MeshBasicMaterial({ color: new THREE.Color(0xa6d6ff).multiplyScalar(1.3), toneMapped: false }));

    // Batente arquitetônico + folha + puxador
    this._box(1.12, 2.42, 0.16, frameMat, 0, 1.21, -0.02, { parent: g });
    const door = this._box(0.92, 2.30, 0.06, doorMat, 0, 1.15, 0.04, { parent: g, cast: false });
    door.userData.interactable = 'door_exit';
    this.interactables.push(door);

    this._box(0.025, 0.42, 0.04, blackMetal, 0.34, 1.08, 0.09, { parent: g, cast: false });
    this._box(0.018, 2.32, 0.02, light, -0.47, 1.16, 0.07, { parent: g, cast: false, receive: false });
    this._box(0.018, 2.32, 0.02, light, 0.47, 1.16, 0.07, { parent: g, cast: false, receive: false });
    this._box(0.96, 0.018, 0.02, light, 0, 2.32, 0.07, { parent: g, cast: false, receive: false });
  }

  clampWalkPoint(x, z) {
    const b = this.bounds;
    let cx = Math.max(b.minX, Math.min(b.maxX, x));
    let cz = Math.max(b.minZ, Math.min(b.maxZ, z));
    if (Math.abs(cx) < 1.55 && cz < -0.75) cz = -0.75; // lâmina d'água
    if (cx > 1.45 && cz < -1.15) cx = 1.45; // estátua
    if (cx < -1.55 && cz < -2.0) cz = -2.0; // totem
    return { x: cx, z: cz };
  }

  update(elapsed, dt, camera = null) {
    // Cutaway dinâmico 360° (com histerese) para nunca tampar a câmera ou o andar
    if (camera) {
      const cp = camera.position;
      if (this.wallGroups.back.visible && cp.z < -2.4) this.wallGroups.back.visible = false;
      else if (!this.wallGroups.back.visible && cp.z > -1.9) this.wallGroups.back.visible = true;

      if (this.wallGroups.left.visible && cp.x < -2.4) this.wallGroups.left.visible = false;
      else if (!this.wallGroups.left.visible && cp.x > -1.9) this.wallGroups.left.visible = true;

      if (this.wallGroups.right.visible && cp.x > 2.4) this.wallGroups.right.visible = false;
      else if (!this.wallGroups.right.visible && cp.x < 1.9) this.wallGroups.right.visible = true;

      if (this.wallGroups.ceiling.visible && cp.y > 3.7) this.wallGroups.ceiling.visible = false;
      else if (!this.wallGroups.ceiling.visible && cp.y < 3.2) this.wallGroups.ceiling.visible = true;
    }

    if (this.rippleTex) {
      this.rippleTex.offset.x = elapsed * 0.015;
      this.rippleTex.offset.y = Math.sin(elapsed * 0.25) * 0.02 + elapsed * 0.01;
    }
    if (this.waterfallTex) {
      this.waterfallTex.offset.y = -elapsed * 0.55;
    }

    if (this.rackItems.length) {
      this.rackOffset += (this.rackTarget - this.rackOffset) * (1 - Math.exp(-7 * dt));
      this.rackItems.forEach((c) => {
        const z = c.userData.baseZ + this.rackOffset;
        c.position.z = z;
        c.visible = z > RACK_Z0 - 0.4 && z < RACK_Z0 + RACK_SPACING * 5.8;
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
    this.envRT?.dispose();
    this.textures.forEach((t) => t.dispose());
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
  }
}
