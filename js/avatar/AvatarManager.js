import * as THREE from 'three';

function canonBoneName(name) {
  return String(name || '').replace(/[:_.\s-]+/g, '').toLowerCase();
}

/**
 * Manages modular GLB loading, skeleton re-binding onto corpo.glb's master skeleton,
 * smooth coupled Cinto_Ativo morph transitions, and auto-discovered body Shape Keys.
 */
export class AvatarManager {
  constructor(scene, gltfLoader, config, onStatusChange = () => {}, pbrLib = null) {
    this.scene = scene;
    this.gltfLoader = gltfLoader;
    this.config = config;
    this.onStatusChange = onStatusChange;
    this.pbrLib = pbrLib;
    this.longHairMaterial = null;

    this.root = new THREE.Group();
    this.root.name = 'AvatarRoot';
    this.scene.add(this.root);

    this.baseGroup = null;
    this.masterSkeleton = null;
    this.masterBoneMap = new Map();
    this.bodyMesh = null;

    // Cache of loaded garment/hair GLB wrappers (id -> { group, meshes, gltf })
    this.itemCache = new Map();
    this.equippedIds = new Set();
    this.slotMap = new Map(); // slot -> itemId (legacy single-slot ref)
    this.slotItemsMap = new Map(); // slot -> [itemId, ...] (supports multi-slot e.g. colar max 2)
    this.itemAttachments = new Map(); // itemId -> { side: 'left'|'right', finger?: 'index'|... }
    this.hairOptionId = config.hairOptions.find((h) => h.default)?.id || config.hairOptions[0]?.id;
    this.beardEnabled = true;

    // Morph state (V1.4 bipolar centered sliders -1..+1 -> paired positive glTF morph targets)
    this.bodyMorphValues = {};
    this.bodySliderValues = {};
    this.discoveredBodySliders = [];
    this.discoveredBodyMorphs = [];
    this.currentBeltMorph = 1.0;
    this.targetBeltMorph = 1.0;
    this.currentHeightBoost = 0.0;
    this.targetHeightBoost = 0.0;

    // Real-time Hair_* damped spring + anatomical torso/shoulder collision states (zero-alloc)
    this.hairBones = [];
    this.hairSprings = new Map();
    this.hairCollQuats = new Map();
    this.currentHairClearanceBias = 0.0;
    this.targetHairClearanceBias = 0.0;
    this._hcAxisX = new THREE.Vector3(1, 0, 0);
    this._hcAxisZ = new THREE.Vector3(0, 0, 1);
    this._hcQTmp = new THREE.Quaternion();
    this._hcQPush = new THREE.Quaternion();
    this._hcQParent = new THREE.Quaternion();
    this._hcQBone = new THREE.Quaternion();
    this._hcQNew = new THREE.Quaternion();
    this._hcQTarget = new THREE.Quaternion();
    this._hcQId = new THREE.Quaternion();
    this._hcSpinePos = new THREE.Vector3();
    this._hcShLPos = new THREE.Vector3();
    this._hcShRPos = new THREE.Vector3();
    this._hcArmLPos = new THREE.Vector3();
    this._hcArmRPos = new THREE.Vector3();
    this._hcLeft = new THREE.Vector3();
    this._hcUp = new THREE.Vector3();
    this._hcFwd = new THREE.Vector3();
    this._hcBonePos = new THREE.Vector3();
    this._hcBoneDir = new THREE.Vector3();
    this._hcSample = new THREE.Vector3();
    this._hcPushed = new THREE.Vector3();
    this._hcDelta = new THREE.Vector3();
    this._hcNewDir = new THREE.Vector3();
    this._hcColliders = Array.from({ length: 6 }, () => ({ c: new THREE.Vector3(), r: 0.1 }));

    // Black Mirror subtle Head/Neck/Spine2 Look-At state (full vertical + horizontal tracking)
    this._lookYaw = 0.0;
    this._lookPitch = 0.0;
    this._lookHeadPos = new THREE.Vector3();
    this._lookToCam = new THREE.Vector3();
    this._lookQuat = new THREE.Quaternion();
    this._lookAxisY = new THREE.Vector3(0, 1, 0);
    this._lookAxisX = new THREE.Vector3(1, 0, 0);

    // V5.0 Facial Rig bones (Eye_L, Eye_R, Brow_L, Brow_R, Jaw)
    this.eyeLBone = null;
    this.eyeRBone = null;
    this.browLBone = null;
    this.browRBone = null;
    this.jawBone = null;
    this.facialRest = new Map();
    this._eyeYaw = 0.0;
    this._eyePitch = 0.0;
    this._browLift = 0.0;
    this._jawOpen = 0.0;
    this._eyeClock = 0.0;

    // Sleep pose state (smoothly transitions standing <-> supine on bedroom mattress)
    this.isSleeping = false;
    this.sleepBlend = 0.0;
    this.sleepStartYaw = 0.0;
    this.sleepTargetPos = new THREE.Vector3(-0.94, 0.558, -0.54);
    this.sleepStandPos = new THREE.Vector3(0.24, 0.0, -1.25);
    this._qSleepTmp = new THREE.Quaternion();
    this._qBlendTmp = new THREE.Quaternion();
    this._qId = new THREE.Quaternion();
    this._eSleepTmp = new THREE.Euler();

    // Procedural drinking animation state & held prop (zero-alloc scratch math)
    this.isDrinking = false;
    this.drinkTime = 0.0;
    this.drinkDuration = 3.8;
    this.drinkBlend = 0.0;
    this.currentDrinkId = 'agua';
    this.drinkPropGroup = null;
    this.drinkVariants = new Map();
    this.onDrinkFinished = null;

    this._dkPSh = new THREE.Vector3();
    this._dkPEl = new THREE.Vector3();
    this._dkPWr = new THREE.Vector3();
    this._dkPHd = new THREE.Vector3();
    this._dkRight = new THREE.Vector3();
    this._dkUp = new THREE.Vector3();
    this._dkFwd = new THREE.Vector3();
    this._dkMouth = new THREE.Vector3();
    this._dkBottleDir = new THREE.Vector3();
    this._dkPSip = new THREE.Vector3();
    this._dkPArc = new THREE.Vector3();
    this._dkTgt = new THREE.Vector3();
    this._dkToTgt = new THREE.Vector3();
    this._dkToTgtN = new THREE.Vector3();
    this._dkPole = new THREE.Vector3();
    this._dkPerp = new THREE.Vector3();
    this._dkElIk = new THREE.Vector3();
    this._dkCurDir = new THREE.Vector3();
    this._dkDesDir = new THREE.Vector3();
    this._dkPropUp = new THREE.Vector3();
    this._dkGripLocal = new THREE.Vector3(-0.72, 0.05, 0.69).normalize();
    this._dkLocalY = new THREE.Vector3(0, 1, 0);
    this._dkQDelta = new THREE.Quaternion();
    this._dkQParent = new THREE.Quaternion();
    this._dkQBone = new THREE.Quaternion();
    this._dkQNew = new THREE.Quaternion();
    this._dkQTarget = new THREE.Quaternion();
    this._dkQSaved = new THREE.Quaternion();
    this._dkEHead = new THREE.Euler();

    // Procedural working animation state & wireless headphones (zero-alloc scratch math)
    this.isWorking = false;
    this.workBlend = 0.0;
    this.workStartYaw = 0.0;
    this.workTargetYaw = Math.PI;
    this.workSeatPos = new THREE.Vector3(-0.22, 0, -0.96);
    this.workStandPos = new THREE.Vector3(-0.22, 0, -0.42);
    this.workKeyboardWorld = new THREE.Vector3(-0.30, 0.785, -1.47);
    this.workMouseWorld = new THREE.Vector3(0.06, 0.785, -1.46);
    this.workMouseOffset = { x: 0, z: 0 };
    this.workHeadphonesGroup = null;

    this._wkP0 = new THREE.Vector3();
    this._wkP1 = new THREE.Vector3();
    this._wkP2 = new THREE.Vector3();
    this._wkRight = new THREE.Vector3();
    this._wkUp = new THREE.Vector3();
    this._wkFwd = new THREE.Vector3();
    this._wkTgt = new THREE.Vector3();
    this._wkPole = new THREE.Vector3();
    this._wkToTgt = new THREE.Vector3();
    this._wkToTgtN = new THREE.Vector3();
    this._wkPerp = new THREE.Vector3();
    this._wkMidIk = new THREE.Vector3();
    this._wkCurDir = new THREE.Vector3();
    this._wkDesDir = new THREE.Vector3();
    this._wkETmp = new THREE.Euler();
    this._wkQTmp = new THREE.Quaternion();
    this._wkQBlend = new THREE.Quaternion();
    this._wkPosTmp = new THREE.Vector3();
  }

  _tuneMaterialEnv(mesh) {
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (!mat) continue;
      this.pbrLib?.optimizeTextureCaps(mat);
      if (!('envMapIntensity' in mat)) continue;
      const metal = Number(mat.metalness || 0);
      if (metal > 0.7) {
        mat.envMapIntensity = 1.65;
      } else if (metal > 0.25) {
        mat.envMapIntensity = 1.05;
      } else {
        mat.envMapIntensity = 0.54;
      }
    }
  }

  async loadBase() {
    const gltf = await this.gltfLoader.loadAsync(this.config.base.path);
    this.baseGroup = gltf.scene;
    this.baseGroup.name = 'AvatarBase';
    this.root.add(this.baseGroup);

    const noShadow = new Set(this.config.base.shadowExcludedNodes || []);
    const meshes = [];
    this.baseGroup.traverse((obj) => {
      if (obj.isSkinnedMesh) {
        meshes.push(obj);
        if (!this.masterSkeleton) {
          this.masterSkeleton = obj.skeleton;
        }
        const skipShadow = noShadow.has(obj.name) || noShadow.has(obj.parent?.name);
        obj.castShadow = !skipShadow;
        obj.receiveShadow = !obj.name.toLowerCase().includes('cornea');
        obj.frustumCulled = false;
        this._tuneMaterialEnv(obj);

        const nm = obj.name || '';
        const pnm = obj.parent?.name || '';
        if (nm === this.config.base.bodyMeshName || nm.startsWith(this.config.base.bodyMeshName)) {
          this.bodyMesh = obj;
        }
        if (nm.startsWith('Avatar_Corpo_')) {
          this.pbrLib?.enhanceSkinMaterial(obj);
        }
        if (nm === 'Cabelo_Longo_2B' || pnm === 'Cabelo_Longo_2B' || nm === 'Cabelo_Longo_Base_Raiz' || pnm === 'Cabelo_Longo_Base_Raiz') {
          this.pbrLib?.enhanceHairMaterial(obj);
          if (nm === 'Cabelo_Longo_2B' || pnm === 'Cabelo_Longo_2B') {
            this.longHairMesh = obj;
            this.longHairMaterial = Array.isArray(obj.material) ? obj.material[0] : obj.material;
          }
        }
      }
    });

    // Living eyes: cornea glossy wet shell + dark iris tuning
    this.pbrLib?.enhanceEyeMaterials(this.baseGroup);

    if (!this.masterSkeleton) {
      throw new Error('Esqueleto master não encontrado em corpo.glb');
    }

    // Build canonical bone name -> index map
    this.masterSkeleton.bones.forEach((b, idx) => {
      this.masterBoneMap.set(b.name, idx);
      this.masterBoneMap.set(canonBoneName(b.name), idx);
    });

    // Discover body Shape Keys / bipolar sliders automatically from corpo.glb
    this._discoverBodyMorphs();

    // Locate dynamic Hair_* bones (15-bone 3-segment chains) + V5 facial rig bones
    this._initHairBones();
    this._initFacialRig();

    // Feather Cabelo_Longo_2B skin weights only on legacy 2-bone meshes lacking _02/_03 weights
    this._smoothLongHairSkinWeights(this.longHairMesh);

    // Initialize procedural drink bottles/can on RightHand
    this._initDrinkProp();

    // Initialize wireless over-ear headphones on Head bone (visible only while working)
    this._initWorkHeadphones();

    // Apply initial hair/beard toggles
    await this.setHairOption(this.hairOptionId);
    this.setBeardEnabled(this.beardEnabled);

    return {
      gltf,
      root: this.baseGroup,
      skeleton: this.masterSkeleton,
      bodyMorphs: this.discoveredBodyMorphs,
      bodySliders: this.discoveredBodySliders,
      meshes,
    };
  }

  _initFacialRig() {
    this.eyeLBone = this._findMasterBone('Eye_L');
    this.eyeRBone = this._findMasterBone('Eye_R');
    this.browLBone = this._findMasterBone('Brow_L');
    this.browRBone = this._findMasterBone('Brow_R');
    this.jawBone = this._findMasterBone('Jaw');
    this.facialRest.clear();
    for (const [k, b] of [
      ['Eye_L', this.eyeLBone],
      ['Eye_R', this.eyeRBone],
      ['Brow_L', this.browLBone],
      ['Brow_R', this.browRBone],
      ['Jaw', this.jawBone],
    ]) {
      if (b) {
        this.facialRest.set(k, {
          pos: b.position.clone(),
          quat: b.quaternion.clone(),
        });
      }
    }
  }

  setJawOpen(amount = 0.0) {
    this._jawOpen = THREE.MathUtils.clamp(Number(amount) || 0, 0, 1);
  }

  _smoothLongHairSkinWeights(mesh) {
    if (!mesh?.geometry || !mesh.skeleton?.bones) return;
    const pos = mesh.geometry.attributes.position;
    const si = mesh.geometry.attributes.skinIndex;
    const sw = mesh.geometry.attributes.skinWeight;
    if (!pos || !si || !sw) return;

    const bones = mesh.skeleton.bones;
    const findIdx = (n) => bones.findIndex((b) => canonBoneName(b.name) === canonBoneName(n));
    // Skip legacy feather hack when V5 Blender _02/_03 weights are already authored!
    const seg2Indices = new Set(
      bones.map((b, i) => (b.name.startsWith('Hair_') && (b.name.endsWith('_02') || b.name.endsWith('_03')) ? i : -1)).filter((i) => i >= 0),
    );
    if (seg2Indices.size > 0) {
      let hasDynamic = 0;
      for (let i = 0; i < Math.min(pos.count, 4000); i++) {
        if (
          (seg2Indices.has(si.getX(i)) && sw.getX(i) > 0.05) ||
          (seg2Indices.has(si.getY(i)) && sw.getY(i) > 0.05) ||
          (seg2Indices.has(si.getZ(i)) && sw.getZ(i) > 0.05) ||
          (seg2Indices.has(si.getW(i)) && sw.getW(i) > 0.05)
        ) {
          hasDynamic++;
          if (hasDynamic > 20) return;
        }
      }
    }

    const headIdx = findIdx('mixamorig:Head');
    const sideLIdx = findIdx('Hair_Side_L_01');
    const sideRIdx = findIdx('Hair_Side_R_01');
    if (headIdx < 0 || sideLIdx < 0 || sideRIdx < 0) return;

    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      if (v.y <= 1.32 || v.y >= 1.54 || v.z < -0.045 || Math.abs(v.x) < 0.055) continue;

      const t = this._smoothstep(1.54, 1.35, v.y);
      const targetBone = v.x >= 0 ? sideLIdx : sideRIdx;
      const ids = [si.getX(i), si.getY(i), si.getZ(i), si.getW(i)];
      const ws = [sw.getX(i), sw.getY(i), sw.getZ(i), sw.getW(i)];

      const headSlot = ids.indexOf(headIdx);
      if (headSlot < 0 || ws[headSlot] <= 0.05) continue;

      const moveW = ws[headSlot] * t * 0.92;
      ws[headSlot] -= moveW;

      let tgtSlot = ids.indexOf(targetBone);
      if (tgtSlot >= 0) {
        ws[tgtSlot] += moveW;
      } else {
        let minSlot = 0;
        for (let j = 1; j < 4; j++) if (ws[j] < ws[minSlot]) minSlot = j;
        ids[minSlot] = targetBone;
        ws[minSlot] = moveW;
      }

      const sum = ws[0] + ws[1] + ws[2] + ws[3];
      if (sum > 1e-5) {
        const inv = 1 / sum;
        si.setXYZW(i, ids[0], ids[1], ids[2], ids[3]);
        sw.setXYZW(i, ws[0] * inv, ws[1] * inv, ws[2] * inv, ws[3] * inv);
      }
    }
    si.needsUpdate = true;
    sw.needsUpdate = true;
  }

  _initHairBones() {
    this.hairBones = [];
    this.hairSprings.clear();
    this.hairCollQuats.clear();
    this.baseGroup?.updateMatrixWorld(true);
    const wanted = new Set(this.config.base.hairBones || []);
    const qW = new THREE.Quaternion();
    const dirY = new THREE.Vector3();
    const axX = new THREE.Vector3();
    const axZ = new THREE.Vector3();
    const dx = new THREE.Vector3();
    const dz = new THREE.Vector3();
    for (const bone of this.masterSkeleton?.bones || []) {
      if (wanted.has(bone.name) || bone.name.startsWith('Hair_')) {
        const isBack = bone.name.includes('Back');
        const isBackCenter = bone.name.includes('Back_C');
        const isSideL = bone.name.includes('Side_L');
        const seg = bone.name.endsWith('_03') ? 3 : bone.name.endsWith('_02') ? 2 : 1;
        const isTip = seg >= 2;
        bone.getWorldQuaternion(qW);
        dirY.set(0, 1, 0).applyQuaternion(qW).normalize();
        axX.set(1, 0, 0).applyQuaternion(qW).normalize();
        axZ.set(0, 0, 1).applyQuaternion(qW).normalize();
        dx.crossVectors(axX, dirY);
        dz.crossVectors(axZ, dirY);
        const pitchSign = isBack ? (dx.z <= 0 ? 1 : -1) : (dx.z >= 0 ? 1 : -1);
        const rollSign = dz.x >= 0 ? 1 : -1;
        this.hairBones.push({ bone, name: bone.name, restQuat: bone.quaternion.clone(), isBack, isBackCenter, isSideL, seg, isTip, pitchSign, rollSign });
        this.hairSprings.set(bone.name, { pitch: 0, roll: 0, vp: 0, vr: 0 });
        this.hairCollQuats.set(bone.name, new THREE.Quaternion());
      }
    }
    // Sort parents (_01 -> _02 -> _03) so iterative collision propagates root-to-tip cleanly
    this.hairBones.sort((a, b) => a.seg - b.seg);
  }

  _discoverBodyMorphs() {
    this.discoveredBodyMorphs = [];
    this.discoveredBodySliders = [];
    const dict = this.bodyMesh?.morphTargetDictionary;
    if (!dict) return;
    const hidden = new Set(this.config.hiddenBodyMorphs || []);
    const labels = this.config.morphLabels || {};

    for (const [key] of Object.entries(dict)) {
      if (hidden.has(key)) continue;
      this.discoveredBodyMorphs.push({
        key,
        label: labels[key] || key.replace(/_/g, ' '),
      });
      this.bodyMorphValues[key] = 0.0;
    }

    // Build bipolar slider list when paired _Mais / _Menos targets exist
    for (const spec of this.config.bodySliders || []) {
      if (dict[spec.posKey] !== undefined && dict[spec.negKey] !== undefined) {
        this.discoveredBodySliders.push(spec);
        this.bodySliderValues[spec.id] = 0.0;
      }
    }
  }

  /**
   * Re-bind a garment SkinnedMesh loaded from a separate GLB onto corpo.glb's masterSkeleton,
   * remapping skinIndex values by bone name so animations deform every piece in lockstep.
   */
  _rebindSkinnedMeshToMaster(mesh) {
    const srcBones = mesh.skeleton?.bones;
    if (!srcBones || !this.masterSkeleton) return;

    const indexRemap = new Int16Array(srcBones.length);
    for (let i = 0; i < srcBones.length; i++) {
      const bname = srcBones[i].name;
      const dst = this.masterBoneMap.get(bname) ?? this.masterBoneMap.get(canonBoneName(bname));
      indexRemap[i] = dst !== undefined ? dst : 0;
    }

    const skinIdxAttr = mesh.geometry.getAttribute('skinIndex');
    if (skinIdxAttr && !mesh.geometry.userData.__noirRemapped) {
      for (let i = 0; i < skinIdxAttr.count; i++) {
        skinIdxAttr.setXYZW(
          i,
          indexRemap[skinIdxAttr.getX(i)] ?? 0,
          indexRemap[skinIdxAttr.getY(i)] ?? 0,
          indexRemap[skinIdxAttr.getZ(i)] ?? 0,
          indexRemap[skinIdxAttr.getW(i)] ?? 0,
        );
      }
      skinIdxAttr.needsUpdate = true;
      mesh.geometry.userData.__noirRemapped = true;
    }

    mesh.bind(this.masterSkeleton, mesh.bindMatrix);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
  }

  async _ensureItemLoaded(id, path, itemMeta = null) {
    if (this.itemCache.has(id)) return this.itemCache.get(id);

    const meta = itemMeta || this.config.items.find((it) => it.id === id) || null;
    const gltf = await this.gltfLoader.loadAsync(path);
    const holder = new THREE.Group();
    holder.name = `Modular_${id}`;
    const meshes = [];

    // Extract ONLY meshes (skip duplicate exported armature nodes so masterSkeleton stays clean)
    gltf.scene.updateMatrixWorld(true);
    const found = [];
    gltf.scene.traverse((obj) => {
      if (obj.isSkinnedMesh || obj.isMesh) {
        found.push(obj);
      }
    });

    for (const m of found) {
      // Detach cleanly keeping its own bind matrix
      m.removeFromParent();
      if (m.isSkinnedMesh) {
        this._rebindSkinnedMeshToMaster(m);
      } else {
        m.castShadow = true;
        m.receiveShadow = true;
      }
      if (this.pbrLib) {
        const mn = String(m.name || '').toLowerCase();
        if (id.startsWith('hair_') && mn.includes('cabelo_preso') && this.longHairMaterial) {
          m.material = this.longHairMaterial;
        } else {
          this.pbrLib.enhanceGarmentMaterial(m, meta);
        }
      } else if (id.startsWith('hair_') && String(m.name || '').toLowerCase().includes('cabelo_preso') && this.longHairMaterial) {
        m.material = this.longHairMaterial;
      }
      this._tuneMaterialEnv(m);
      holder.add(m);
      meshes.push(m);
    }

    holder.visible = false;
    this.root.add(holder);

    const entry = { id, holder, meshes, gltf };
    this.itemCache.set(id, entry);
    return entry;
  }

  _recomputeBeltTarget() {
    let active = false;
    let maxBoost = 0.0;
    let maxHairBias = 0.0;
    const culledParts = new Set();
    const culledGarments = new Set();
    for (const eqId of this.equippedIds) {
      const meta = this.config.items.find((it) => it.id === eqId);
      if (meta?.activatesBeltMorph) {
        active = true;
      }
      const boost = Number(meta?.heightBoost) || 0.0;
      if (boost > maxBoost) maxBoost = boost;
      const hb = Number(meta?.hairClearanceBias) || 0.0;
      if (hb > maxHairBias) maxHairBias = hb;
      if (Array.isArray(meta?.cullBodyParts)) {
        for (const p of meta.cullBodyParts) culledParts.add(p);
      }
      if (Array.isArray(meta?.cullGarmentParts)) {
        for (const g of meta.cullGarmentParts) culledGarments.add(g);
      }
    }
    this.targetBeltMorph = active ? 1.0 : 0.0;
    this.targetHeightBoost = maxBoost;
    this.targetHairClearanceBias = maxHairBias;

    // Body Culling: hide covered sub-meshes (e.g. Avatar_Corpo_Pes when socks/footwear equipped)
    if (this.baseGroup) {
      const allCullable = new Set();
      for (const it of this.config.items || []) {
        if (Array.isArray(it.cullBodyParts)) {
          for (const p of it.cullBodyParts) allCullable.add(p);
        }
      }
      this.baseGroup.traverse((obj) => {
        if (!obj.isMesh && !obj.isSkinnedMesh) return;
        for (const part of allCullable) {
          if (obj.name === part || obj.name.startsWith(part) || obj.parent?.name === part) {
            obj.visible = !culledParts.has(part);
            break;
          }
        }
      });
    }

    // Garment-part Culling: hide sock foot sub-meshes inside boots/shoes while keeping ankle cuffs visible
    const allCullableGarments = new Set();
    for (const it of this.config.items || []) {
      if (Array.isArray(it.cullGarmentParts)) {
        for (const g of it.cullGarmentParts) allCullableGarments.add(g);
      }
    }
    if (allCullableGarments.size > 0) {
      for (const cached of this.itemCache.values()) {
        for (const m of cached.meshes) {
          for (const gPart of allCullableGarments) {
            if (m.name === gPart || m.name.startsWith(gPart) || m.parent?.name === gPart) {
              m.visible = !culledGarments.has(gPart);
              break;
            }
          }
        }
      }
    }

    this.onStatusChange({
      beltActive: active,
      beltMorph: this.currentBeltMorph,
      targetBeltMorph: this.targetBeltMorph,
      heightBoostCm: Number((maxBoost * 100).toFixed(1)),
    });
  }

  _applyMorphToMesh(mesh, morphName, value) {
    if (!mesh?.morphTargetDictionary || !mesh.morphTargetInfluences) return;
    const idx = mesh.morphTargetDictionary[morphName];
    if (idx !== undefined) {
      mesh.morphTargetInfluences[idx] = value;
    }
  }

  _syncAllMorphsOnEntry(entry) {
    for (const m of entry.meshes) {
      // Coupled belt morph
      this._applyMorphToMesh(m, 'Cinto_Ativo', this.currentBeltMorph);
      // Body shape keys
      for (const [k, v] of Object.entries(this.bodyMorphValues)) {
        this._applyMorphToMesh(m, k, v);
      }
    }
  }

  _findMasterBone(boneName) {
    if (!this.masterSkeleton || !boneName) return null;
    const idx = this.masterBoneMap.get(boneName) ?? this.masterBoneMap.get(canonBoneName(boneName));
    return idx !== undefined ? this.masterSkeleton.bones[idx] : null;
  }

  _updateBoneAttachment(meta, entry) {
    if (!meta?.attachMode || !entry) return;
    const sockets = this.config.attachSockets?.[meta.attachMode];
    if (!sockets) return;

    const current = this.itemAttachments.get(meta.id) || { ...(meta.defaultAttach || { side: 'left', finger: 'index' }) };
    this.itemAttachments.set(meta.id, current);
    const side = current.side === 'right' ? 'right' : 'left';

    if (meta.attachMode === 'wrist') {
      const spec = sockets[side];
      const bone = this._findMasterBone(spec?.bone);
      if (!bone) return;
      if (entry.holder.parent !== bone) {
        bone.add(entry.holder);
      }
      // Compute stack index among equipped wrist items on this same side
      const sameSideWrists = Array.from(this.equippedIds).filter((eqId) => {
        const m = this.config.items.find((i) => i.id === eqId);
        if (m?.attachMode !== 'wrist') return false;
        const att = this.itemAttachments.get(eqId) || m.defaultAttach || { side: 'left' };
        return (att.side || 'left') === side;
      });
      const stackIdx = Math.max(0, sameSideWrists.indexOf(meta.id));
      const [px, py, pz] = spec.pos || [0, 0.214, 0];
      const [rx, ry, rz] = spec.rot || [0, 0, 0];
      const stepY = spec.stackStepY ?? -0.036;
      entry.holder.position.set(px, py + stackIdx * stepY, pz);
      entry.holder.rotation.set(rx, ry, rz);
      entry.holder.scale.setScalar(spec.scale || 1.0);
    } else if (meta.attachMode === 'finger') {
      const sideSpec = sockets[side];
      const fingerKey = current.finger || 'index';
      const fSpec = sideSpec?.fingers?.[fingerKey] || sideSpec?.fingers?.index;
      const bone = this._findMasterBone(sideSpec?.bone);
      if (!bone || !fSpec) return;
      if (entry.holder.parent !== bone) {
        bone.add(entry.holder);
      }
      const [px, py, pz] = fSpec.pos || [0, 0.11, -0.024];
      const [rx, ry, rz] = fSpec.rot || [0, 0, 0];
      entry.holder.position.set(px, py, pz);
      entry.holder.rotation.set(rx, ry, rz);
      entry.holder.scale.setScalar(fSpec.scale || 1.0);
    }
  }

  _restackWrists() {
    for (const eqId of this.equippedIds) {
      const m = this.config.items.find((i) => i.id === eqId);
      if (m?.attachMode === 'wrist') {
        const entry = this.itemCache.get(eqId);
        if (entry) this._updateBoneAttachment(m, entry);
      }
    }
  }

  getItemAttachment(id) {
    const meta = this.config.items.find((i) => i.id === id);
    return this.itemAttachments.get(id) || { ...(meta?.defaultAttach || { side: 'left', finger: 'index' }) };
  }

  async setItemAttachment(id, patch) {
    const meta = this.config.items.find((i) => i.id === id);
    if (!meta?.attachMode) return;
    const prev = this.getItemAttachment(id);
    const next = { ...prev, ...patch };
    this.itemAttachments.set(id, next);
    if (!this.equippedIds.has(id)) {
      await this.equipItem(id);
    } else {
      const entry = this.itemCache.get(id);
      if (entry) this._updateBoneAttachment(meta, entry);
      if (meta.attachMode === 'wrist') this._restackWrists();
    }
  }

  exportOutfitState() {
    const attachments = {};
    for (const id of this.equippedIds) {
      if (this.itemAttachments.has(id)) {
        attachments[id] = { ...this.itemAttachments.get(id) };
      }
    }
    return {
      equippedIds: Array.from(this.equippedIds),
      attachments,
      hairOptionId: this.hairOptionId,
      beardEnabled: this.beardEnabled,
      bodySliders: { ...this.bodySliderValues },
    };
  }

  async applyOutfitState(state) {
    if (!state) return;
    // Unequip all current items
    for (const id of Array.from(this.equippedIds)) {
      this.unequipItem(id);
    }
    if (state.attachments) {
      for (const [id, att] of Object.entries(state.attachments)) {
        this.itemAttachments.set(id, { ...att });
      }
    }
    for (const id of state.equippedIds || []) {
      await this.equipItem(id, true);
    }
    if (state.hairOptionId) {
      await this.setHairOption(state.hairOptionId);
    }
    if (typeof state.beardEnabled === 'boolean') {
      this.setBeardEnabled(state.beardEnabled);
    }
    if (state.bodySliders && typeof state.bodySliders === 'object') {
      for (const [k, v] of Object.entries(state.bodySliders)) {
        this.setBodySlider(k, v);
      }
    }
  }

  async equipItem(id, forceImmediateBelt = false) {
    const meta = this.config.items.find((it) => it.id === id);
    if (!meta) return;

    // Slot conflict resolution (supports multi-slot limits e.g. colar: max 2!)
    if (meta.slot) {
      const limit = Number(this.config.slotLimits?.[meta.slot]) || 1;
      const list = this.slotItemsMap.get(meta.slot) || [];
      if (!list.includes(id)) {
        while (list.length >= limit) {
          const oldest = list.shift();
          if (oldest && oldest !== id) {
            this.unequipItem(oldest);
          }
        }
        list.push(id);
        this.slotItemsMap.set(meta.slot, list);
      }
      this.slotMap.set(meta.slot, id);
    }

    const entry = await this._ensureItemLoaded(meta.id, meta.path);
    entry.holder.visible = true;
    this.equippedIds.add(meta.id);

    if (meta.attachMode) {
      this._updateBoneAttachment(meta, entry);
      if (meta.attachMode === 'wrist') this._restackWrists();
    }

    this._recomputeBeltTarget();
    if (forceImmediateBelt) {
      this.currentBeltMorph = this.targetBeltMorph;
      this.currentHeightBoost = this.targetHeightBoost;
      this.currentHairClearanceBias = this.targetHairClearanceBias;
      this.root.position.y = this.currentHeightBoost;
      // Sync ALL already-loaded garments so load order never leaves Cinto_Ativo stale at 0!
      for (const cached of this.itemCache.values()) {
        this._syncAllMorphsOnEntry(cached);
      }
    } else {
      this._syncAllMorphsOnEntry(entry);
    }
  }

  unequipItem(id) {
    const meta = this.config.items.find((it) => it.id === id);
    if (!meta) return;
    const entry = this.itemCache.get(id);
    if (entry) entry.holder.visible = false;
    this.equippedIds.delete(id);
    if (meta.slot) {
      const list = (this.slotItemsMap.get(meta.slot) || []).filter((x) => x !== id);
      if (list.length > 0) {
        this.slotItemsMap.set(meta.slot, list);
        this.slotMap.set(meta.slot, list[list.length - 1]);
      } else {
        this.slotItemsMap.delete(meta.slot);
        this.slotMap.delete(meta.slot);
      }
    }
    if (meta.attachMode === 'wrist') this._restackWrists();
    this._recomputeBeltTarget();
  }

  async toggleItem(id) {
    const meta = this.config.items.find((it) => it.id === id);
    if (this.equippedIds.has(id)) {
      this.unequipItem(id);
      // Fallback: removing designer underwear equips Cueca Base automatically;
      // clicking Cueca Base itself removes it completely!
      if (meta?.slot === 'underwear' && !meta.isBaseUnderwear) {
        const baseUw = this.config.items.find((it) => it.slot === 'underwear' && it.isBaseUnderwear);
        if (baseUw) {
          await this.equipItem(baseUw.id);
        }
      }
      return false;
    }
    await this.equipItem(id);
    return true;
  }

  async setHairOption(hairId) {
    this.hairOptionId = hairId;
    const longNodes = new Set(this.config.base.longHairNodes || []);
    const chosen = this.config.hairOptions.find((h) => h.id === hairId);
    if (!chosen) return;

    // Toggle built-in base long hair nodes (root cap stays visible on tied hairstyles!)
    const showLong = chosen.type === 'base_nodes';
    const showRootCap = showLong || Boolean(chosen.showRootCap);
    this.baseGroup?.traverse((obj) => {
      if (!obj.isMesh && !obj.isSkinnedMesh) return;
      const nm = obj.name || '';
      const pnm = obj.parent?.name || '';
      if (nm === 'Cabelo_Longo_Base_Raiz' || pnm === 'Cabelo_Longo_Base_Raiz') {
        obj.visible = showRootCap;
      } else if (longNodes.has(nm) || longNodes.has(pnm)) {
        obj.visible = showLong;
      }
    });

    // Toggle external hair GLBs (Corte Zero, Coque Baixo, Rabo de Cavalo)
    for (const opt of this.config.hairOptions) {
      if (opt.type !== 'glb') continue;
      const cacheKey = `hair_${opt.id}`;
      if (chosen.type === 'glb' && opt.id === hairId) {
        const entry = await this._ensureItemLoaded(cacheKey, opt.path, { id: opt.id, fabric: 'Cabelo' });
        entry.holder.visible = true;
      } else if (this.itemCache.has(cacheKey)) {
        this.itemCache.get(cacheKey).holder.visible = false;
      }
    }
  }

  setBeardEnabled(enabled) {
    this.beardEnabled = Boolean(enabled);
    const beardNodes = new Set(this.config.base.beardNodes || []);
    this.baseGroup?.traverse((obj) => {
      if (beardNodes.has(obj.name) || beardNodes.has(obj.parent?.name)) {
        if (obj.isMesh || obj.isSkinnedMesh) obj.visible = this.beardEnabled;
      }
    });
  }

  setBodyMorph(key, value) {
    const clamped = Math.max(0, Math.min(1, Number(value) || 0));
    this.bodyMorphValues[key] = clamped;

    // Apply to base meshes (body + lower torso hair if present)
    this.baseGroup?.traverse((obj) => {
      if (obj.isMesh || obj.isSkinnedMesh) {
        this._applyMorphToMesh(obj, key, clamped);
      }
    });

    // Apply to all loaded garment entries
    for (const entry of this.itemCache.values()) {
      for (const m of entry.meshes) {
        this._applyMorphToMesh(m, key, clamped);
      }
    }
  }

  setBodySlider(id, value) {
    const spec = this.discoveredBodySliders.find((s) => s.id === id);
    if (!spec) return;
    const v = Math.max(-1, Math.min(1, Number(value) || 0));
    this.bodySliderValues[id] = v;
    this.setBodyMorph(spec.posKey, Math.max(0, v));
    this.setBodyMorph(spec.negKey, Math.max(0, -v));
  }

  resetBodyMorphs() {
    for (const spec of this.discoveredBodySliders) {
      this.bodySliderValues[spec.id] = 0;
    }
    for (const item of this.discoveredBodyMorphs) {
      this.setBodyMorph(item.key, 0);
    }
  }

  getHeadWorldPosition(out = new THREE.Vector3()) {
    const head = this._findMasterBone('mixamorig:Head');
    if (!head) {
      return out.copy(this.root.position).setY(this.root.position.y + 1.56);
    }
    head.getWorldPosition(out);
    out.y += 0.085;
    return out;
  }

  /**
   * Additive damped-spring secondary inertia + analytical anatomical collision constraints
   * for Hair_* bones (zero per-frame allocations).
   * - Runs full 10-bone dynamics + pectoral/sternum/shoulder/upper-back collision for 'longo'.
   * - Runs gentle 2-bone sway + back collision on Hair_Back_C_* for 'preso_rabo'.
   * Must run AFTER updateHeadLookAt() and root.updateMatrixWorld(true)!
   */
  updateHairDynamics(dt, yawVel = 0, accelLocalX = 0, accelLocalZ = 0, isWalking = false) {
    const isLong = this.hairOptionId === 'longo';
    const isPony = this.hairOptionId === 'preso_rabo';
    if (!this.hairBones.length || (!isLong && !isPony)) return;
    const safeDt = Math.min(dt, 0.05);
    if (safeDt <= 1e-4) return;

    // Smoothly transition clearance bias when equipping/removing relaxed tops like Camiseta Reserva
    this.currentHairClearanceBias += (this.targetHairClearanceBias - this.currentHairClearanceBias) * (1 - Math.exp(-6.0 * safeDt));
    const hBias = this.currentHairClearanceBias;

    const qTmp = this._hcQTmp;
    const axisX = this._hcAxisX;
    const axisZ = this._hcAxisZ;

    // Head look compensation keeps front strands hanging naturally when looking down/sideways
    // (mixamorig:Head local +X points right: positive pitch looks UP, negative pitch looks DOWN)
    const lookPitchDown = Math.max(0.0, -this._lookPitch);
    const lookPitchUp = Math.max(0.0, this._lookPitch);
    const lookYaw = this._lookYaw;

    // Pass 1: damped spring inertia + head-tilt gravity compensation (sleek 15-bone 3-segment chains)
    for (const { bone, name, restQuat, isBack, isBackCenter, isSideL, seg, pitchSign, rollSign } of this.hairBones) {
      if (isPony && !isBackCenter) continue;
      // Always reset to rest pose first so bones without animation tracks (Hair_*_03) never drift/fly!
      if (restQuat) bone.quaternion.copy(restQuat);
      const st = this.hairSprings.get(name);
      if (!st) continue;
      const segScale = seg === 1 ? 0.45 : seg === 2 ? 0.30 : 0.18;
      const rawRoll = (yawVel * 0.022 + accelLocalX * 0.010) * segScale;

      let targetPitch;
      let targetRoll;
      let minSideRoll = 0.0;

      if (isBack) {
        const backScale = isPony ? 0.65 : 1.0;
        const backClear = (0.008 + 0.024 * hBias + lookPitchUp * 0.16) * segScale * backScale;
        const walkBackBias = isWalking ? 0.028 * segScale * backScale : 0.0;
        targetPitch = Math.max(
          0.0,
          Math.min(0.08, backClear + walkBackBias + Math.max(0, accelLocalZ) * 0.012 * segScale * backScale),
        );
        targetRoll = Math.max(-0.08, Math.min(0.08, rawRoll * backScale));
      } else {
        const sideTurnBias = isSideL ? Math.max(0, -lookYaw) : Math.max(0, lookYaw);
        const sideIntoChin = isSideL ? Math.max(0, lookYaw) : Math.max(0, -lookYaw);
        const sidePitchBase = (0.006 + 0.032 * hBias + lookPitchDown * 0.16 - lookPitchUp * 0.05 + sideIntoChin * 0.09) * segScale;
        const walkSideTrail = isWalking ? -0.006 * segScale : 0.0;
        const accelTrail = -Math.max(0, accelLocalZ) * 0.003 * segScale;
        targetPitch = Math.max(-0.03, Math.min(0.08, sidePitchBase + walkSideTrail + accelTrail));

        const sideRollBase = (0.010 + 0.022 * hBias + sideTurnBias * 0.045 + lookPitchDown * 0.025) * segScale;
        const walkSideRoll = (isWalking && hBias > 0.3) ? 0.004 * segScale : 0.0;
        minSideRoll = sideRollBase * 0.65;
        targetRoll = isSideL
          ? Math.max(minSideRoll, Math.min(0.09, rawRoll + sideRollBase + walkSideRoll))
          : Math.max(-0.09, Math.min(-minSideRoll, rawRoll - sideRollBase - walkSideRoll));
      }

      // Progressive heavy root -> mid -> tip damping
      const stiff = seg === 3 ? 42 : seg === 2 ? 56 : 72;
      const damp = seg === 3 ? 13.0 : seg === 2 ? 15.0 : 17.5;
      st.vp += ((targetPitch - st.pitch) * stiff - st.vp * damp) * safeDt;
      st.vr += ((targetRoll - st.roll) * stiff - st.vr * damp) * safeDt;
      st.pitch += st.vp * safeDt;
      st.roll += st.vr * safeDt;

      if (isBack) {
        st.pitch = Math.max(0.0, Math.min(0.08, st.pitch));
        st.roll = Math.max(-0.09, Math.min(0.09, st.roll));
      } else {
        st.pitch = Math.max(-0.03, Math.min(0.08, st.pitch));
        st.roll = isSideL
          ? Math.max(minSideRoll * 0.75, Math.min(0.09, st.roll))
          : Math.max(-0.09, Math.min(-minSideRoll * 0.75, st.roll));
      }

      if (Math.abs(st.pitch) > 1e-4 || Math.abs(st.roll) > 1e-4) {
        qTmp.setFromAxisAngle(axisX, pitchSign * st.pitch);
        bone.quaternion.multiply(qTmp);
        qTmp.setFromAxisAngle(axisZ, rollSign * st.roll);
        bone.quaternion.multiply(qTmp);
      }
    }

    // Pass 2: analytical torso/pectoral/sternum/shoulder/back collision solver in world space
    const spine2 = this._findMasterBone('mixamorig:Spine2');
    const shL = this._findMasterBone('mixamorig:LeftShoulder');
    const shR = this._findMasterBone('mixamorig:RightShoulder');
    const armL = this._findMasterBone('mixamorig:LeftArm');
    const armR = this._findMasterBone('mixamorig:RightArm');
    if (!spine2 || !shL || !shR || !armL || !armR) return;

    this.root.updateMatrixWorld(true);
    spine2.getWorldPosition(this._hcSpinePos);
    shL.getWorldPosition(this._hcShLPos);
    shR.getWorldPosition(this._hcShRPos);
    armL.getWorldPosition(this._hcArmLPos);
    armR.getWorldPosition(this._hcArmRPos);

    this._hcLeft.subVectors(this._hcShLPos, this._hcShRPos);
    if (this._hcLeft.lengthSq() < 1e-6) return;
    this._hcLeft.normalize();
    spine2.getWorldQuaternion(this._hcQParent);
    this._hcUp.set(0, 1, 0).applyQuaternion(this._hcQParent).normalize();
    this._hcFwd.crossVectors(this._hcUp, this._hcLeft).normalize();
    this._hcDelta.set(0, 0, 1).applyQuaternion(this.root.quaternion);
    if (this._hcFwd.dot(this._hcDelta) < 0) this._hcFwd.negate();

    const peitoral = Number(this.bodyMorphValues?.Peitoral_Mais || 0);
    const massa = Number(this.bodyMorphValues?.Massa_Muscular_Mais || 0);
    const ombros = Number(this.bodyMorphValues?.Largura_Ombros_Mais || 0);
    const c = this._hcColliders;

    // Tightened V5.1 colliders (~10% smaller so strands drape naturally close to body)
    c[0].c.copy(this._hcSpinePos).addScaledVector(this._hcLeft, 0.072).addScaledVector(this._hcUp, 0.072).addScaledVector(this._hcFwd, 0.052);
    c[0].r = 0.086 + 0.014 * peitoral + 0.010 * massa + 0.010 * hBias;
    c[1].c.copy(this._hcSpinePos).addScaledVector(this._hcLeft, -0.072).addScaledVector(this._hcUp, 0.072).addScaledVector(this._hcFwd, 0.052);
    c[1].r = c[0].r;
    c[2].c.copy(this._hcSpinePos).addScaledVector(this._hcUp, 0.136).addScaledVector(this._hcFwd, 0.028);
    c[2].r = 0.070 + 0.008 * massa + 0.010 * hBias;
    c[3].c.lerpVectors(this._hcShLPos, this._hcArmLPos, 0.44).addScaledVector(this._hcUp, 0.014);
    c[3].r = 0.068 + 0.012 * ombros + 0.010 * hBias;
    c[4].c.lerpVectors(this._hcShRPos, this._hcArmRPos, 0.44).addScaledVector(this._hcUp, 0.014);
    c[4].r = c[3].r;
    c[5].c.copy(this._hcSpinePos).addScaledVector(this._hcUp, 0.105).addScaledVector(this._hcFwd, -0.020);
    c[5].r = 0.082 + 0.010 * massa + 0.008 * hBias;

    const collAlpha = 1 - Math.exp(-16.0 * safeDt);

    for (const { bone, name, isBack, isBackCenter, isSideL, seg, isTip } of this.hairBones) {
      if (isPony && !isBackCenter) continue;
      const prevColl = this.hairCollQuats.get(name);
      if (!prevColl) continue;

      bone.updateMatrixWorld(true);
      bone.getWorldPosition(this._hcBonePos);
      bone.getWorldQuaternion(this._hcQBone);
      this._hcBoneDir.set(0, 1, 0).applyQuaternion(this._hcQBone).normalize();

      let bestAngle = 0;
      this._hcQPush.copy(this._hcQId);
      const colStart = isBack ? 5 : 0;
      const colEnd = isBack ? 6 : 5;
      const sLen1 = isTip ? 0.060 : 0.080;
      const sLen2 = isTip ? 0.115 : 0.135;

      for (let iter = 0; iter < 2; iter++) {
        const sLen = iter === 0 ? sLen1 : sLen2;
        this._hcSample.copy(this._hcBonePos).addScaledVector(this._hcBoneDir, sLen);
        if (!isBack) {
          this._hcSample.addScaledVector(this._hcFwd, isTip ? 0.008 : 0.014);
        }

        this._hcPushed.copy(this._hcSample);
        let hit = false;
        for (let ci = colStart; ci < colEnd; ci++) {
          const col = c[ci];
          this._hcDelta.subVectors(this._hcPushed, col.c);
          const dist = this._hcDelta.length();
          if (dist < col.r) {
            hit = true;
            if (dist < 1e-4) {
              this._hcDelta.copy(this._hcFwd);
            } else {
              this._hcDelta.multiplyScalar(1 / dist);
            }
            if (!isBack) {
              this._hcDelta.addScaledVector(this._hcFwd, 0.56);
              this._hcDelta.addScaledVector(this._hcLeft, isSideL ? 0.10 : -0.10);
              this._hcDelta.normalize();
            } else {
              this._hcDelta.copy(this._hcFwd).negate();
            }
            this._hcPushed.copy(col.c).addScaledVector(this._hcDelta, col.r);
          }
        }
        if (hit) {
          this._hcNewDir.subVectors(this._hcPushed, this._hcBonePos);
          if (this._hcNewDir.lengthSq() > 1e-5) {
            this._hcNewDir.normalize();
            const dot = THREE.MathUtils.clamp(this._hcBoneDir.dot(this._hcNewDir), -1, 1);
            const ang = Math.acos(dot);
            if (ang > bestAngle) {
              bestAngle = ang;
              this._hcQPush.setFromUnitVectors(this._hcBoneDir, this._hcNewDir);
            }
          }
        }
      }

      // Per-segment tight clamp so cumulative chain hangs sleek & natural (zero spear flare!)
      const maxAng = THREE.MathUtils.degToRad(seg === 1 ? 8 : seg === 2 ? 5 : 3);
      if (bestAngle > maxAng) {
        const s = maxAng / bestAngle;
        this._hcQTmp.copy(this._hcQId).slerp(this._hcQPush, s);
        this._hcQPush.copy(this._hcQTmp);
      }

      if (bestAngle > 0.002) {
        bone.parent.getWorldQuaternion(this._hcQParent);
        this._hcQNew.copy(this._hcQPush).multiply(this._hcQBone);
        this._hcQTarget.copy(this._hcQParent).invert().multiply(this._hcQNew);
        this._hcQTmp.copy(bone.quaternion).invert().multiply(this._hcQTarget);
        prevColl.slerp(this._hcQTmp, collAlpha);
      } else {
        prevColl.slerp(this._hcQId, collAlpha * 0.65);
      }

      bone.quaternion.multiply(prevColl);
      bone.updateMatrixWorld(true);
    }
  }

  /**
   * Full-range reactive Black Mirror Head + Neck + Spine2 + V5 Facial Rig Look-At toward the camera.
   * Eyes lead ahead with subtle micro-saccades, brows gently rise when looking up, Jaw ready for lip sync.
   */
  updateHeadLookAt(dt, cameraPos, active = true) {
    const spine2 = this._findMasterBone('mixamorig:Spine2');
    const neck = this._findMasterBone('mixamorig:Neck');
    const head = this._findMasterBone('mixamorig:Head');
    if (!head || !cameraPos) return;

    const safeDt = Math.min(dt, 0.05);
    this._eyeClock += safeDt;
    let targetYaw = 0.0;
    let targetPitch = 0.0;
    let targetEyeYaw = 0.0;
    let targetEyePitch = 0.0;

    if (active && !this.isSleeping && this.sleepBlend <= 0.02) {
      if (this.workBlend > 0.35) {
        // Calm monitor/laptop gaze scanning while working at the studio desk
        const phase = this._eyeClock * 0.42;
        const scanYaw = Math.sin(phase) * 0.24 + Math.sin(phase * 2.1 + 1.2) * 0.10;
        const scanPitch = -0.10 + Math.cos(phase * 0.7) * 0.05;
        targetYaw = scanYaw * 0.72;
        targetPitch = scanPitch * 0.65;
        targetEyeYaw = scanYaw * 0.45 + Math.sin(this._eyeClock * 2.6) * 0.015;
        targetEyePitch = -0.06 + Math.cos(this._eyeClock * 1.8) * 0.012;
      } else {
        head.getWorldPosition(this._lookHeadPos);
        this._lookToCam.subVectors(cameraPos, this._lookHeadPos);
        const distXZ = Math.hypot(this._lookToCam.x, this._lookToCam.z);
        const dist3D = this._lookToCam.length();
        if (dist3D > 0.22) {
          const camWorldYaw = Math.atan2(this._lookToCam.x, this._lookToCam.z);
          let relYaw = camWorldYaw - this.root.rotation.y;
          while (relYaw > Math.PI) relYaw -= Math.PI * 2;
          while (relYaw < -Math.PI) relYaw += Math.PI * 2;

          const absYaw = Math.abs(relYaw);
          const frontWeight = 1.0 - this._smoothstep(1.74, 2.53, absYaw);
          if (frontWeight > 0.001) {
            const maxYaw = THREE.MathUtils.degToRad(28);
            const maxPitchUp = THREE.MathUtils.degToRad(30);
            const maxPitchDown = THREE.MathUtils.degToRad(26);
            const rawPitch = Math.atan2(this._lookToCam.y, Math.max(distXZ, 0.14));
            targetYaw = THREE.MathUtils.clamp(relYaw * 0.66, -maxYaw, maxYaw) * frontWeight;
            targetPitch = THREE.MathUtils.clamp(rawPitch * 0.66, -maxPitchDown, maxPitchUp) * frontWeight;

            // Eyes actively track remaining angle straight into the camera lens (with subtle micro-saccades)
            const sacX = Math.sin(this._eyeClock * 1.9) * 0.005 + Math.sin(this._eyeClock * 5.3) * 0.003;
            const sacY = Math.cos(this._eyeClock * 2.3) * 0.004;
            targetEyeYaw = THREE.MathUtils.clamp((relYaw - this._lookYaw) * 0.85 + sacX, -0.35, 0.35) * frontWeight;
            targetEyePitch = THREE.MathUtils.clamp((rawPitch - this._lookPitch) * 0.85 + sacY, -0.22, 0.22) * frontWeight;
          }
        }
      }
    }

    const alpha = 1 - Math.exp(-5.0 * safeDt);
    const alphaEye = 1 - Math.exp(-11.0 * safeDt);
    this._lookYaw += (targetYaw - this._lookYaw) * alpha;
    this._lookPitch += (targetPitch - this._lookPitch) * alpha;
    this._eyeYaw += (targetEyeYaw - this._eyeYaw) * alphaEye;
    this._eyePitch += (targetEyePitch - this._eyePitch) * alphaEye;

    if (Math.abs(this._lookYaw) >= 1e-4 || Math.abs(this._lookPitch) >= 1e-4) {
      if (spine2) {
        this._lookQuat.setFromAxisAngle(this._lookAxisY, this._lookYaw * 0.10);
        spine2.quaternion.multiply(this._lookQuat);
        this._lookQuat.setFromAxisAngle(this._lookAxisX, this._lookPitch * 0.14);
        spine2.quaternion.multiply(this._lookQuat);
      }
      if (neck) {
        this._lookQuat.setFromAxisAngle(this._lookAxisY, this._lookYaw * 0.32);
        neck.quaternion.multiply(this._lookQuat);
        this._lookQuat.setFromAxisAngle(this._lookAxisX, this._lookPitch * 0.36);
        neck.quaternion.multiply(this._lookQuat);
      }
      this._lookQuat.setFromAxisAngle(this._lookAxisY, this._lookYaw * 0.58);
      head.quaternion.multiply(this._lookQuat);
      this._lookQuat.setFromAxisAngle(this._lookAxisX, this._lookPitch * 0.50);
      head.quaternion.multiply(this._lookQuat);
    }

    // Drive Eye_L & Eye_R (reset to rest before applying offset so zero drift accumulates!)
    for (const [key, b] of [['Eye_L', this.eyeLBone], ['Eye_R', this.eyeRBone]]) {
      const rest = this.facialRest.get(key);
      if (!b || !rest) continue;
      b.quaternion.copy(rest.quat);
      this._lookQuat.setFromAxisAngle(this._lookAxisY, this._eyeYaw);
      b.quaternion.multiply(this._lookQuat);
      this._lookQuat.setFromAxisAngle(this._lookAxisX, this._eyePitch);
      b.quaternion.multiply(this._lookQuat);
    }

    // Drive Brow_L & Brow_R: subtle reactive upward lift when looking UP, relaxed when looking down
    const targetBrowLift = this.isSleeping ? -0.0008 : THREE.MathUtils.clamp(this._lookPitch * 0.0042, -0.001, 0.0028);
    this._browLift += (targetBrowLift - this._browLift) * (1 - Math.exp(-6.0 * safeDt));
    for (const [key, b] of [['Brow_L', this.browLBone], ['Brow_R', this.browRBone]]) {
      const rest = this.facialRest.get(key);
      if (!b || !rest) continue;
      b.position.copy(rest.pos);
      b.position.y += this._browLift;
    }

    // Drive Jaw: relaxed closed neutral (0.0); ready for future lip-sync via setJawOpen(amount)
    if (this.jawBone) {
      const rest = this.facialRest.get('Jaw');
      if (rest) {
        this.jawBone.quaternion.copy(rest.quat);
        if (this._jawOpen > 0.001) {
          this._lookQuat.setFromAxisAngle(this._lookAxisX, -this._jawOpen * 0.28);
          this.jawBone.quaternion.multiply(this._lookQuat);
        }
      }
    }
  }

  setSleeping(sleeping, sleepPos = null, standPos = null) {
    const next = Boolean(sleeping);
    if (next && !this.isSleeping) {
      this.sleepStartYaw = this.root.rotation.y;
    }
    this.isSleeping = next;
    if (sleepPos) this.sleepTargetPos.copy(sleepPos);
    if (standPos) this.sleepStandPos.copy(standPos);
  }

  /**
   * Smoothly blends standing animation into a relaxed supine sleeping pose on the bed,
   * including gentle chest breathing on Spine1/Spine2 and relaxed head.
   */
  applySleepPose(dt, elapsed) {
    const safeDt = Math.min(dt, 0.05);
    const target = this.isSleeping ? 1.0 : 0.0;
    const diff = target - this.sleepBlend;
    if (Math.abs(diff) > 0.001) {
      this.sleepBlend += diff * (1 - Math.exp(-3.4 * safeDt));
      if (Math.abs(target - this.sleepBlend) <= 0.002) this.sleepBlend = target;
    }

    const w = this.sleepBlend;
    if (w <= 0.001) return;

    // Smooth ease cubic
    const e = w * w * (3 - 2 * w);

    // Smoothly align yaw to 0 (shortest angle) so avatar lies straight along the bed axis
    let yawDiff = -this.sleepStartYaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    this.root.rotation.y = this.sleepStartYaw + yawDiff * e;

    // Rotate avatar root to lie supine (-90° around X puts head at -Z pillows, face UP toward +Y!)
    this.root.rotation.x = -Math.PI * 0.5 * e;
    this.root.rotation.z = 0;

    // Lerp position between standing bed anchor and mattress top
    if (this.isSleeping || w > 0.01) {
      this.root.position.lerpVectors(this.sleepStandPos, this.sleepTargetPos, e);
    }

    // Gentle head tilt & breathing expansion in chest (reuse pre-allocated quaternions!)
    const breath = Math.sin(elapsed * 1.45) * 0.022;
    const addBreath = (boneName, amount) => {
      const b = this._findMasterBone(boneName);
      if (!b) return;
      this._eSleepTmp.set(amount, 0, 0, 'XYZ');
      this._qSleepTmp.setFromEuler(this._eSleepTmp);
      b.quaternion.multiply(this._qSleepTmp);
    };

    const head = this._findMasterBone('mixamorig:Head');
    if (head) {
      this._eSleepTmp.set(0.06, 0.14, 0.04, 'XYZ');
      this._qSleepTmp.setFromEuler(this._eSleepTmp);
      this._qBlendTmp.copy(this._qId).slerp(this._qSleepTmp, e * 0.7);
      head.quaternion.multiply(this._qBlendTmp);
    }
    addBreath('mixamorig:Spine1', breath * e);
    addBreath('mixamorig:Spine2', -breath * 0.65 * e);
  }

  _initDrinkProp() {
    const rightHand = this._findMasterBone('mixamorig:RightHand');
    if (!rightHand || this.drinkPropGroup) return;

    const prop = new THREE.Group();
    prop.name = 'DrinkProp';
    prop.position.set(0.012, 0.105, -0.018);
    // Align prop local +Y (mouthpiece) along the grip axis pointing out of the thumb side
    prop.quaternion.setFromUnitVectors(this._dkLocalY, this._dkGripLocal);
    prop.visible = false;

    const makeBottleVariant = (glassColor, liqColor, capColor, labelColor, opacity = 0.48, heightScale = 1.0, radiusScale = 1.0) => {
      const grp = new THREE.Group();
      const pts = [
        new THREE.Vector2(0.001, -0.095 * heightScale),
        new THREE.Vector2(0.030 * radiusScale, -0.095 * heightScale),
        new THREE.Vector2(0.032 * radiusScale, -0.082 * heightScale),
        new THREE.Vector2(0.032 * radiusScale, 0.012 * heightScale),
        new THREE.Vector2(0.025 * radiusScale, 0.038 * heightScale),
        new THREE.Vector2(0.013 * radiusScale, 0.068 * heightScale),
        new THREE.Vector2(0.013 * radiusScale, 0.092 * heightScale),
        new THREE.Vector2(0.001, 0.092 * heightScale),
      ];
      const bGeo = new THREE.LatheGeometry(pts, 14);
      const bMat = new THREE.MeshPhysicalMaterial({
        color: glassColor,
        transparent: opacity < 0.99,
        opacity,
        roughness: 0.10,
        metalness: 0.06,
        depthWrite: opacity >= 0.85,
      });
      grp.add(new THREE.Mesh(bGeo, bMat));

      if (liqColor !== null) {
        const lGeo = new THREE.CylinderGeometry(0.026 * radiusScale, 0.026 * radiusScale, 0.088 * heightScale, 12);
        const lMat = new THREE.MeshStandardMaterial({
          color: liqColor,
          transparent: true,
          opacity: 0.72,
          roughness: 0.18,
          emissive: liqColor,
          emissiveIntensity: 0.18,
        });
        const liq = new THREE.Mesh(lGeo, lMat);
        liq.position.y = -0.038 * heightScale;
        grp.add(liq);
      }

      const lblGeo = new THREE.CylinderGeometry(0.0332 * radiusScale, 0.0332 * radiusScale, 0.040 * heightScale, 14, 1, true);
      const lblMat = new THREE.MeshStandardMaterial({ color: labelColor, roughness: 0.45 });
      const lbl = new THREE.Mesh(lblGeo, lblMat);
      lbl.position.y = -0.032 * heightScale;
      grp.add(lbl);

      const capGeo = new THREE.CylinderGeometry(0.014 * radiusScale, 0.014 * radiusScale, 0.016 * heightScale, 12);
      const capMat = new THREE.MeshStandardMaterial({ color: capColor, roughness: 0.35, metalness: capColor === 0xcbd5df ? 0.85 : 0.05 });
      const cap = new THREE.Mesh(capGeo, capMat);
      cap.position.y = 0.092 * heightScale;
      grp.add(cap);
      return grp;
    };

    const makeCanVariant = () => {
      const grp = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.027, 0.027, 0.146, 14),
        new THREE.MeshStandardMaterial({ color: 0x101216, roughness: 0.28, metalness: 0.84 }),
      );
      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0278, 0.0278, 0.022, 14),
        new THREE.MeshStandardMaterial({ color: 0x35e0ff, emissive: 0x0b7b99, emissiveIntensity: 0.55, roughness: 0.25 }),
      );
      band.position.y = 0.018;
      const top = new THREE.Mesh(
        new THREE.CylinderGeometry(0.025, 0.026, 0.010, 14),
        new THREE.MeshStandardMaterial({ color: 0xc2c8d1, roughness: 0.22, metalness: 0.92 }),
      );
      top.position.y = 0.074;
      grp.add(body, band, top);
      return grp;
    };

    const variants = {
      agua: makeBottleVariant(0xd0ecff, 0x72c6f5, 0x2c8fd6, 0x18344c, 0.44, 1.0, 1.0),
      agua_gas: makeBottleVariant(0x2f7d5e, 0x62bd96, 0xcbd5df, 0x112b21, 0.68, 0.98, 0.98),
      cafe_gelado: makeBottleVariant(0x3b2316, null, 0x121215, 0xd8a26a, 0.96, 0.90, 0.95),
      cha_mate: makeBottleVariant(0xb97728, 0xd99230, 0x1d4a30, 0x20321f, 0.82, 0.92, 0.95),
      energetico: makeCanVariant(),
    };

    this.drinkVariants.clear();
    for (const [id, meshGroup] of Object.entries(variants)) {
      meshGroup.visible = id === 'agua';
      meshGroup.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      prop.add(meshGroup);
      this.drinkVariants.set(id, meshGroup);
    }

    rightHand.add(prop);
    this.drinkPropGroup = prop;
  }

  startDrinking(drinkId = 'agua', onFinished = null) {
    if (this.isSleeping || this.sleepBlend > 0.05) return false;
    this.currentDrinkId = this.drinkVariants.has(drinkId) ? drinkId : 'agua';
    for (const [id, grp] of this.drinkVariants.entries()) {
      grp.visible = id === this.currentDrinkId;
    }
    this.drinkTime = 0.0;
    this.isDrinking = true;
    this.onDrinkFinished = typeof onFinished === 'function' ? onFinished : null;
    return true;
  }

  cancelDrinking() {
    this.isDrinking = false;
    this.drinkTime = 0.0;
    this.drinkBlend = 0.0;
    this.onDrinkFinished = null;
    if (this.drinkPropGroup) this.drinkPropGroup.visible = false;
  }

  _smoothstep(edge0, edge1, x) {
    const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  _aimBoneWorld(bone, curDir, desDir, blend) {
    if (curDir.lengthSq() < 1e-6 || desDir.lengthSq() < 1e-6) return;
    this._dkQDelta.setFromUnitVectors(curDir, desDir);
    bone.getWorldQuaternion(this._dkQBone);
    bone.parent.getWorldQuaternion(this._dkQParent);
    this._dkQTarget.copy(this._dkQParent).invert().multiply(this._dkQNew.copy(this._dkQDelta).multiply(this._dkQBone));
    bone.quaternion.slerp(this._dkQTarget, blend);
    bone.updateMatrixWorld(true);
  }

  /**
   * Procedural 3.8s drinking animation using world-space 2-bone analytical IK on RightArm/RightForeArm/RightHand.
   * Respects anticipation, curved arc lift, two natural sips with delayed head tilt, and slow-out release.
   */
  applyDrinkPose(dt) {
    if (!this.isDrinking) {
      if (this.drinkBlend > 0) this.drinkBlend = 0;
      if (this.drinkPropGroup?.visible) this.drinkPropGroup.visible = false;
      return;
    }
    if (this.isSleeping || this.sleepBlend > 0.05) {
      this.cancelDrinking();
      return;
    }

    const safeDt = Math.min(dt, 0.05);
    this.drinkTime += safeDt;
    const t = this.drinkTime;

    if (t >= this.drinkDuration) {
      const cb = this.onDrinkFinished;
      this.cancelDrinking();
      cb?.();
      return;
    }

    const arm = this._findMasterBone('mixamorig:RightArm');
    const foreArm = this._findMasterBone('mixamorig:RightForeArm');
    const hand = this._findMasterBone('mixamorig:RightHand');
    const head = this._findMasterBone('mixamorig:Head');
    const neck = this._findMasterBone('mixamorig:Neck');
    const spine2 = this._findMasterBone('mixamorig:Spine2');
    if (!arm || !foreArm || !hand || !head) return;

    if (this.drinkPropGroup) {
      this.drinkPropGroup.visible = t >= 0.12 && t <= 3.56;
    }

    // Smooth blend curve: anticipation (0..0.35), lift (0.35..1.25), hold/sip (1.25..2.95), lower (2.95..3.8)
    let armBlend = 0;
    if (t < 0.35) {
      armBlend = 0;
    } else if (t < 1.25) {
      armBlend = this._smoothstep(0.35, 1.25, t);
    } else if (t < 2.95) {
      armBlend = 1.0;
    } else {
      armBlend = 1.0 - this._smoothstep(2.95, 3.75, t);
    }
    this.drinkBlend = armBlend;

    // Two-sip bottle tilt profile (radians)
    let tiltRad = 0;
    if (t >= 1.20 && t < 2.05) {
      tiltRad = THREE.MathUtils.degToRad(44) * Math.sin(this._smoothstep(1.20, 2.05, t) * Math.PI * 0.85);
    } else if (t >= 2.05 && t < 2.35) {
      tiltRad = THREE.MathUtils.degToRad(16);
    } else if (t >= 2.35 && t < 3.00) {
      const k = this._smoothstep(2.35, 2.75, t) * (1.0 - this._smoothstep(2.75, 3.00, t));
      tiltRad = THREE.MathUtils.degToRad(16) + THREE.MathUtils.degToRad(36) * k;
    }

    // Delayed head tilt back during sips (+0.08s overlap per animation principles)
    let headBack = 0;
    if (t >= 1.28 && t < 2.13) {
      headBack = THREE.MathUtils.degToRad(11) * Math.sin(this._smoothstep(1.28, 2.13, t) * Math.PI * 0.88);
    } else if (t >= 2.13 && t < 2.40) {
      headBack = THREE.MathUtils.degToRad(4);
    } else if (t >= 2.40 && t < 3.05) {
      const k = this._smoothstep(2.40, 2.78, t) * (1.0 - this._smoothstep(2.78, 3.05, t));
      headBack = THREE.MathUtils.degToRad(4) + THREE.MathUtils.degToRad(9) * k;
    }

    // Anticipation glance slightly right/down before lifting arm
    let glanceYaw = 0;
    let glancePitch = 0;
    if (t < 0.85) {
      const g = this._smoothstep(0.0, 0.32, t) * (1.0 - this._smoothstep(0.45, 0.85, t));
      glanceYaw = THREE.MathUtils.degToRad(-12) * g;
      glancePitch = THREE.MathUtils.degToRad(8) * g;
    }

    if (neck && (Math.abs(headBack) > 1e-4 || Math.abs(glanceYaw) > 1e-4)) {
      this._dkEHead.set(-headBack * 0.35 + glancePitch * 0.35, glanceYaw * 0.35, 0, 'XYZ');
      this._dkQDelta.setFromEuler(this._dkEHead);
      neck.quaternion.multiply(this._dkQDelta);
    }
    if (Math.abs(headBack) > 1e-4 || Math.abs(glanceYaw) > 1e-4) {
      this._dkEHead.set(-headBack * 0.65 + glancePitch * 0.65, glanceYaw * 0.65, 0, 'XYZ');
      this._dkQDelta.setFromEuler(this._dkEHead);
      head.quaternion.multiply(this._dkQDelta);
    }
    if (spine2 && armBlend > 0.001) {
      this._dkEHead.set(-THREE.MathUtils.degToRad(2.5) * armBlend, 0, 0, 'XYZ');
      this._dkQDelta.setFromEuler(this._dkEHead);
      spine2.quaternion.multiply(this._dkQDelta);
    }

    if (armBlend <= 0.002) return;

    this.root.updateMatrixWorld(true);
    arm.getWorldPosition(this._dkPSh);
    foreArm.getWorldPosition(this._dkPEl);
    hand.getWorldPosition(this._dkPWr);
    head.getWorldPosition(this._dkPHd);

    const L1 = this._dkPSh.distanceTo(this._dkPEl);
    const L2 = this._dkPEl.distanceTo(this._dkPWr);

    const qRoot = this.root.quaternion;
    this._dkRight.set(-1, 0, 0).applyQuaternion(qRoot).normalize();
    this._dkUp.set(0, 1, 0).applyQuaternion(qRoot).normalize();
    this._dkFwd.set(0, 0, 1).applyQuaternion(qRoot).normalize();

    // Mouth position in world space (face forward along +Z in avatar space)
    this._dkMouth.copy(this._dkPHd)
      .addScaledVector(this._dkUp, 0.035)
      .addScaledVector(this._dkFwd, 0.125);

    // Desired bottle +Y direction (tilts gently back toward mouth)
    const cosT = Math.cos(tiltRad);
    const sinT = Math.sin(tiltRad);
    this._dkBottleDir.set(0, 0, 0)
      .addScaledVector(this._dkUp, cosT)
      .addScaledVector(this._dkFwd, -sinT)
      .addScaledVector(this._dkRight, -0.10 * sinT)
      .normalize();

    // Target wrist position keeping ~2-3cm clearance in front of lips
    this._dkPSip.copy(this._dkMouth)
      .addScaledVector(this._dkBottleDir, -0.145)
      .addScaledVector(this._dkRight, 0.025)
      .addScaledVector(this._dkFwd, 0.04);

    // Curved arc waypoint outward & forward so forearm clears torso/shirt naturally
    const arcEnv = Math.sin(armBlend * Math.PI);
    this._dkTgt.copy(this._dkPSip)
      .addScaledVector(this._dkRight, 0.13 * arcEnv)
      .addScaledVector(this._dkFwd, 0.10 * arcEnv)
      .addScaledVector(this._dkUp, -0.05 * arcEnv);

    // Law-of-cosines 2-bone elbow placement
    this._dkToTgt.subVectors(this._dkTgt, this._dkPSh);
    const rawD = this._dkToTgt.length();
    const minD = Math.max(0.08, Math.abs(L1 - L2) + 0.02);
    const maxD = Math.max(minD + 0.02, L1 + L2 - 0.015);
    const d = THREE.MathUtils.clamp(rawD, minD, maxD);
    this._dkToTgtN.copy(this._dkToTgt).multiplyScalar(1 / Math.max(rawD, 1e-5));

    const cosA = THREE.MathUtils.clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
    const along = L1 * cosA;
    const h = Math.sqrt(Math.max(0, L1 * L1 - along * along));

    // Pole vector: elbow slightly outward, down, and forward (reserved natural posture)
    this._dkPole.set(0, 0, 0)
      .addScaledVector(this._dkRight, 0.65)
      .addScaledVector(this._dkUp, -0.58)
      .addScaledVector(this._dkFwd, 0.48)
      .normalize();
    this._dkPerp.copy(this._dkPole).addScaledVector(this._dkToTgtN, -this._dkPole.dot(this._dkToTgtN));
    if (this._dkPerp.lengthSq() < 1e-5) {
      this._dkPerp.copy(this._dkRight);
    } else {
      this._dkPerp.normalize();
    }

    this._dkElIk.copy(this._dkPSh)
      .addScaledVector(this._dkToTgtN, along)
      .addScaledVector(this._dkPerp, h);

    // Rotate upper arm toward IK elbow
    this._dkCurDir.subVectors(this._dkPEl, this._dkPSh).normalize();
    this._dkDesDir.subVectors(this._dkElIk, this._dkPSh).normalize();
    this._aimBoneWorld(arm, this._dkCurDir, this._dkDesDir, armBlend);

    // Refresh elbow & wrist positions then rotate forearm toward target wrist
    arm.getWorldPosition(this._dkPSh);
    foreArm.getWorldPosition(this._dkPEl);
    hand.getWorldPosition(this._dkPWr);
    this._dkCurDir.subVectors(this._dkPWr, this._dkPEl).normalize();
    this._dkDesDir.subVectors(this._dkTgt, this._dkPEl).normalize();
    this._aimBoneWorld(foreArm, this._dkCurDir, this._dkDesDir, armBlend);

    // Orient wrist so the bottle prop's world +Y aligns smoothly with bottleDir
    if (this.drinkPropGroup) {
      hand.updateMatrixWorld(true);
      this.drinkPropGroup.getWorldQuaternion(this._dkQSaved);
      this._dkPropUp.set(0, 1, 0).applyQuaternion(this._dkQSaved).normalize();
      this._aimBoneWorld(hand, this._dkPropUp, this._dkBottleDir, armBlend);
    }
  }

  _initWorkHeadphones() {
    const head = this._findMasterBone('mixamorig:Head');
    if (!head || this.workHeadphonesGroup) return;

    const grp = new THREE.Group();
    grp.name = 'WorkHeadphonesProp';
    grp.visible = false;

    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x1b1e25,
      roughness: 0.34,
      metalness: 0.56,
      envMapIntensity: 0.72,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: 0xaab4c2,
      roughness: 0.24,
      metalness: 0.90,
      envMapIntensity: 0.92,
    });

    // Over-ear headband slightly lifted/wide to clear hair cleanly
    const band = new THREE.Mesh(
      new THREE.TorusGeometry(0.114, 0.011, 8, 22, Math.PI * 1.06),
      bodyMat,
    );
    band.rotation.z = -0.095;
    band.position.set(0, 0.096, -0.004);

    const cupGeo = new THREE.CylinderGeometry(0.044, 0.044, 0.032, 14);
    cupGeo.rotateZ(Math.PI / 2);
    const cupL = new THREE.Mesh(cupGeo, bodyMat);
    cupL.position.set(0.106, 0.056, -0.004);
    const cupR = new THREE.Mesh(cupGeo, bodyMat);
    cupR.position.set(-0.106, 0.056, -0.004);

    const ringGeo = new THREE.TorusGeometry(0.033, 0.003, 6, 16);
    ringGeo.rotateY(Math.PI / 2);
    const ringL = new THREE.Mesh(ringGeo, accentMat);
    ringL.position.set(0.123, 0.056, -0.004);
    const ringR = new THREE.Mesh(ringGeo, accentMat);
    ringR.position.set(-0.123, 0.056, -0.004);

    grp.add(band, cupL, cupR, ringL, ringR);
    head.add(grp);
    this.workHeadphonesGroup = grp;
  }

  setWorking(working, cfg = null) {
    const next = Boolean(working);
    if (next && !this.isWorking) {
      this.cancelDrinking();
      this.isSleeping = false;
      this.workStartYaw = this.root.rotation.y;
    }
    this.isWorking = next;
    if (cfg) {
      if (cfg.seatPos) this.workSeatPos.copy(cfg.seatPos);
      if (cfg.standPos) this.workStandPos.copy(cfg.standPos);
      if (typeof cfg.yaw === 'number') this.workTargetYaw = cfg.yaw;
      if (cfg.keyboardWorld) this.workKeyboardWorld.copy(cfg.keyboardWorld);
      if (cfg.mouseWorld) this.workMouseWorld.copy(cfg.mouseWorld);
    }
    if (!next) {
      this.workMouseOffset.x = 0;
      this.workMouseOffset.z = 0;
    }
  }

  _solveTwoBoneIK(upperBone, lowerBone, endBone, targetWorld, poleWorld, blend) {
    if (!upperBone || !lowerBone || !endBone || blend <= 0.002) return;
    upperBone.getWorldPosition(this._wkP0);
    lowerBone.getWorldPosition(this._wkP1);
    endBone.getWorldPosition(this._wkP2);

    const L1 = this._wkP0.distanceTo(this._wkP1);
    const L2 = this._wkP1.distanceTo(this._wkP2);
    if (L1 < 1e-4 || L2 < 1e-4) return;

    this._wkToTgt.subVectors(targetWorld, this._wkP0);
    const rawD = this._wkToTgt.length();
    const minD = Math.max(0.06, Math.abs(L1 - L2) + 0.02);
    const maxD = Math.max(minD + 0.02, L1 + L2 - 0.015);
    const d = THREE.MathUtils.clamp(rawD, minD, maxD);
    this._wkToTgtN.copy(this._wkToTgt).multiplyScalar(1 / Math.max(rawD, 1e-5));

    const cosA = THREE.MathUtils.clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
    const along = L1 * cosA;
    const h = Math.sqrt(Math.max(0, L1 * L1 - along * along));

    this._wkPerp.copy(poleWorld).addScaledVector(this._wkToTgtN, -poleWorld.dot(this._wkToTgtN));
    if (this._wkPerp.lengthSq() < 1e-5) {
      this._wkPerp.set(0, 0, 1);
    } else {
      this._wkPerp.normalize();
    }

    this._wkMidIk.copy(this._wkP0)
      .addScaledVector(this._wkToTgtN, along)
      .addScaledVector(this._wkPerp, h);

    this._wkCurDir.subVectors(this._wkP1, this._wkP0).normalize();
    this._wkDesDir.subVectors(this._wkMidIk, this._wkP0).normalize();
    this._aimBoneWorld(upperBone, this._wkCurDir, this._wkDesDir, blend);

    lowerBone.getWorldPosition(this._wkP1);
    endBone.getWorldPosition(this._wkP2);
    this._wkCurDir.subVectors(this._wkP2, this._wkP1).normalize();
    this._wkDesDir.subVectors(targetWorld, this._wkP1).normalize();
    this._aimBoneWorld(lowerBone, this._wkCurDir, this._wkDesDir, blend);
  }

  /**
   * Procedural seated studio working animation (zero-alloc 2-bone IK):
   * - Sits neatly on ergonomic grey office chair facing -Z desk
   * - Left hand types / hits editing shortcuts on wireless RGB keyboard
   * - Right hand alternates between wireless mouse (updating workMouseOffset) and keyboard
   * - Wears wireless over-ear headphones once blended in
   */
  applyWorkPose(dt, elapsed) {
    const safeDt = Math.min(dt, 0.05);
    const target = this.isWorking ? 1.0 : 0.0;
    const diff = target - this.workBlend;
    if (Math.abs(diff) > 0.001) {
      this.workBlend += diff * (1 - Math.exp(-4.2 * safeDt));
      if (Math.abs(target - this.workBlend) <= 0.002) this.workBlend = target;
    }

    const w = this.workBlend;
    if (w <= 0.001) {
      if (this.workHeadphonesGroup?.visible) this.workHeadphonesGroup.visible = false;
      this.workMouseOffset.x = 0;
      this.workMouseOffset.z = 0;
      return;
    }

    const e = w * w * (3 - 2 * w);
    if (this.workHeadphonesGroup) {
      this.workHeadphonesGroup.visible = e > 0.45;
    }

    // Smooth shortest-angle yaw rotation toward desk (-Z / Math.PI)
    let yawDiff = this.workTargetYaw - this.workStartYaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    this.root.rotation.x = 0;
    this.root.rotation.z = 0;
    this.root.rotation.y = this.workStartYaw + yawDiff * e;

    // Position pelvis cleanly onto the chair seat cushion (y=0.46m -> root.y ~ -0.39)
    this.root.position.x = THREE.MathUtils.lerp(this.workStandPos.x, this.workSeatPos.x, e);
    this.root.position.z = THREE.MathUtils.lerp(this.workStandPos.z, this.workSeatPos.z, e);
    const seatRootY = -0.39 + this.currentHeightBoost * 0.25;
    this.root.position.y = THREE.MathUtils.lerp(this.currentHeightBoost, seatRootY, e);

    // Subtle relaxed forward posture & breathing in spine
    const breath = Math.sin(elapsed * 1.48) * 0.012;
    const addSpinePitch = (name, rad) => {
      const b = this._findMasterBone(name);
      if (!b) return;
      this._wkETmp.set(rad, 0, 0, 'XYZ');
      this._wkQTmp.setFromEuler(this._wkETmp);
      this._wkQBlend.copy(this._qId).slerp(this._wkQTmp, e);
      b.quaternion.multiply(this._wkQBlend);
    };
    addSpinePitch('mixamorig:Spine', 0.07 + breath);
    addSpinePitch('mixamorig:Spine1', 0.05 - breath * 0.5);
    addSpinePitch('mixamorig:Spine2', 0.03);

    this.root.updateMatrixWorld(true);

    // Basis vectors in avatar local space
    const qRoot = this.root.quaternion;
    this._wkRight.set(-1, 0, 0).applyQuaternion(qRoot).normalize();
    this._wkUp.set(0, 1, 0).applyQuaternion(qRoot).normalize();
    this._wkFwd.set(0, 0, 1).applyQuaternion(qRoot).normalize();

    // Seated legs via 2-bone IK (knees forward under desk, feet flat on floor)
    const footY = 0.068 + this.currentHeightBoost;
    const lUpLeg = this._findMasterBone('mixamorig:LeftUpLeg');
    const lLeg = this._findMasterBone('mixamorig:LeftLeg');
    const lFoot = this._findMasterBone('mixamorig:LeftFoot');
    const rUpLeg = this._findMasterBone('mixamorig:RightUpLeg');
    const rLeg = this._findMasterBone('mixamorig:RightLeg');
    const rFoot = this._findMasterBone('mixamorig:RightFoot');

    // Avatar Left is -_wkRight (since _wkRight points avatar Right = -local X)
    this._wkTgt.set(this.workSeatPos.x, footY, this.workSeatPos.z)
      .addScaledVector(this._wkFwd, 0.37)
      .addScaledVector(this._wkRight, -0.13);
    this._wkPole.copy(this._wkFwd).addScaledVector(this._wkUp, 0.22).addScaledVector(this._wkRight, -0.10).normalize();
    this._solveTwoBoneIK(lUpLeg, lLeg, lFoot, this._wkTgt, this._wkPole, e);

    this._wkTgt.set(this.workSeatPos.x, footY, this.workSeatPos.z)
      .addScaledVector(this._wkFwd, 0.37)
      .addScaledVector(this._wkRight, 0.13);
    this._wkPole.copy(this._wkFwd).addScaledVector(this._wkUp, 0.22).addScaledVector(this._wkRight, 0.10).normalize();
    this._solveTwoBoneIK(rUpLeg, rLeg, rFoot, this._wkTgt, this._wkPole, e);

    // Arms working on wireless RGB keyboard & wireless mouse
    const lArm = this._findMasterBone('mixamorig:LeftArm');
    const lFore = this._findMasterBone('mixamorig:LeftForeArm');
    const lHand = this._findMasterBone('mixamorig:LeftHand');
    const rArm = this._findMasterBone('mixamorig:RightArm');
    const rFore = this._findMasterBone('mixamorig:RightForeArm');
    const rHand = this._findMasterBone('mixamorig:RightHand');

    // Left hand: subtle editing shortcut/typing cadence on keyboard
    this._wkTgt.copy(this.workKeyboardWorld);
    this._wkTgt.x += Math.sin(elapsed * 2.4) * 0.028 - 0.04;
    this._wkTgt.y += Math.abs(Math.sin(elapsed * 7.8)) * 0.011 + 0.028;
    this._wkTgt.z += Math.cos(elapsed * 1.9) * 0.014;
    this._wkPole.set(0, 0, 0)
      .addScaledVector(this._wkRight, -0.44)
      .addScaledVector(this._wkUp, -0.80)
      .addScaledVector(this._wkFwd, -0.36)
      .normalize();
    this._solveTwoBoneIK(lArm, lFore, lHand, this._wkTgt, this._wkPole, e);
    // Rotate left hand palm downward over keycaps instead of side-edge chop
    if (lHand) {
      this._wkETmp.set(0.0, 0.0, 0.92 * e, 'XYZ');
      this._wkQTmp.setFromEuler(this._wkETmp);
      lHand.quaternion.multiply(this._wkQTmp);
    }

    // Right hand: 72% gliding wireless mouse, 28% typing on right side of keyboard
    const cycle = (elapsed % 11.0) / 11.0;
    const onMouse = cycle < 0.72;
    if (onMouse) {
      const mx = Math.sin(elapsed * 1.8) * 0.032 + Math.cos(elapsed * 3.1) * 0.011;
      const mz = Math.cos(elapsed * 1.5) * 0.020;
      this.workMouseOffset.x = mx * e;
      this.workMouseOffset.z = mz * e;
      this._wkTgt.copy(this.workMouseWorld);
      this._wkTgt.x += mx;
      this._wkTgt.y += 0.028;
      this._wkTgt.z += mz;
    } else {
      this.workMouseOffset.x *= 0.90;
      this.workMouseOffset.z *= 0.90;
      this._wkTgt.copy(this.workKeyboardWorld);
      this._wkTgt.x += 0.08 + Math.cos(elapsed * 3.1) * 0.024;
      this._wkTgt.y += Math.abs(Math.sin(elapsed * 8.4 + 1.1)) * 0.012 + 0.028;
      this._wkTgt.z += Math.sin(elapsed * 2.2) * 0.012;
    }
    this._wkPole.set(0, 0, 0)
      .addScaledVector(this._wkRight, 0.44)
      .addScaledVector(this._wkUp, -0.80)
      .addScaledVector(this._wkFwd, -0.36)
      .normalize();
    this._solveTwoBoneIK(rArm, rFore, rHand, this._wkTgt, this._wkPole, e);
    if (rHand) {
      this._wkETmp.set(0.0, 0.0, -0.62 * e, 'XYZ');
      this._wkQTmp.setFromEuler(this._wkETmp);
      rHand.quaternion.multiply(this._wkQTmp);
    }
  }

  update(dt) {
    // Smoothly lift avatar root Y for equipped footwear sole height (barefoot/socks = 0)
    // Skip when sleeping or working so sleep/work poses control root Y cleanly
    const hDiff = this.targetHeightBoost - this.currentHeightBoost;
    if (Math.abs(hDiff) > 0.0002) {
      const hAlpha = 1 - Math.exp(-10.0 * Math.min(dt, 0.05));
      this.currentHeightBoost += hDiff * hAlpha;
      if (Math.abs(this.targetHeightBoost - this.currentHeightBoost) <= 0.0003) {
        this.currentHeightBoost = this.targetHeightBoost;
      }
      if (this.sleepBlend <= 0.001 && !this.isSleeping && this.workBlend <= 0.001 && !this.isWorking) {
        this.root.position.y = this.currentHeightBoost;
      }
    }

    // Smoothly transition Cinto_Ativo morph target (0.0 <-> 1.0)
    const diff = this.targetBeltMorph - this.currentBeltMorph;
    if (Math.abs(diff) > 0.001) {
      const alpha = 1 - Math.exp(-9.5 * Math.min(dt, 0.05));
      this.currentBeltMorph += diff * alpha;
      if (Math.abs(this.targetBeltMorph - this.currentBeltMorph) <= 0.002) {
        this.currentBeltMorph = this.targetBeltMorph;
      }
      for (const entry of this.itemCache.values()) {
        for (const m of entry.meshes) {
          this._applyMorphToMesh(m, 'Cinto_Ativo', this.currentBeltMorph);
        }
      }
      this.onStatusChange({
        beltActive: this.targetBeltMorph > 0.5,
        beltMorph: this.currentBeltMorph,
        targetBeltMorph: this.targetBeltMorph,
      });
    }
  }

  /**
   * V6.0 zero-allocation corrective shape key drivers linked to drinkBlend, knock, walk & UpLeg swing.
   */
  updateCorrectiveShapes(dt, isWalking = false, isKnocking = false) {
    const dict = this.bodyMesh?.morphTargetDictionary;
    const inf = this.bodyMesh?.morphTargetInfluences;
    if (!dict || !inf) return;

    const safeDt = Math.min(dt, 0.05);
    const alpha = 1 - Math.exp(-10.0 * safeDt);

    // 1) Biceps & forearm flex (driven by drinkBlend + subtle elbow angle)
    const iBic = dict.Corr_Biceps_Flex;
    if (iBic !== undefined) {
      let targetBic = this.drinkBlend;
      const rFore = this._findMasterBone('mixamorig:RightForeArm');
      if (rFore && isKnocking) targetBic = Math.max(targetBic, 0.55);
      if (rFore) {
        const bend = Math.min(1.0, Math.abs(rFore.rotation.x) * 0.7 + Math.abs(rFore.rotation.z) * 0.5);
        targetBic = Math.max(targetBic, THREE.MathUtils.clamp((bend - 0.18) * 1.15, 0.0, 0.65));
      }
      inf[iBic] = (inf[iBic] || 0) + (Math.min(1.0, targetBic) - (inf[iBic] || 0)) * alpha;
    }

    // 2) Shoulder / axilla / pec crease preservation during Knock & Walk (synced to garments like regata_ribana!)
    const iSh = dict.Corr_Shoulder_Fold;
    if (iSh !== undefined) {
      const targetSh = isKnocking ? 0.92 : (isWalking ? 0.45 : Math.max(0.0, this.drinkBlend * 0.65));
      const nextSh = (inf[iSh] || 0) + (targetSh - (inf[iSh] || 0)) * alpha;
      inf[iSh] = nextSh;
      for (const entry of this.itemCache.values()) {
        for (const m of entry.meshes) {
          this._applyMorphToMesh(m, 'Corr_Shoulder_Fold', nextSh);
        }
      }
    }

    // 3) Hip / glute roundness preservation linked to UpLeg swing in Mixamo_Walk
    const iHip = dict.Corr_Hip_Glute_Walk;
    if (iHip !== undefined) {
      let swing = 0.0;
      if (isWalking) {
        const lLeg = this._findMasterBone('mixamorig:LeftUpLeg');
        const rLeg = this._findMasterBone('mixamorig:RightUpLeg');
        const lx = lLeg ? Math.abs(lLeg.rotation.x) : 0;
        const rx = rLeg ? Math.abs(rLeg.rotation.x) : 0;
        swing = THREE.MathUtils.clamp(Math.max(lx, rx) * 2.1, 0.25, 1.0);
      }
      inf[iHip] = (inf[iHip] || 0) + (swing - (inf[iHip] || 0)) * alpha;
    }
  }

  getDebugInfo() {
    const morphs = {};
    if (this.bodyMesh?.morphTargetDictionary) {
      for (const [k, i] of Object.entries(this.bodyMesh.morphTargetDictionary)) {
        morphs[k] = Number((this.bodyMesh.morphTargetInfluences[i] || 0).toFixed(3));
      }
    }
    const garmentMorphs = {};
    for (const [id, entry] of this.itemCache.entries()) {
      for (const m of entry.meshes) {
        if (m.morphTargetDictionary) {
          const d = {};
          for (const [k, i] of Object.entries(m.morphTargetDictionary)) {
            d[k] = Number((m.morphTargetInfluences[i] || 0).toFixed(3));
          }
          garmentMorphs[id] = d;
        }
      }
    }
    const sampleBone = this.masterSkeleton?.bones.find((b) => canonBoneName(b.name).includes('spine2')) || this.masterSkeleton?.bones[0];
    const leftUpLeg = this.masterSkeleton?.bones.find((b) => canonBoneName(b.name).endsWith('leftupleg'));
    const rightUpLeg = this.masterSkeleton?.bones.find((b) => canonBoneName(b.name).endsWith('rightupleg'));
    return {
      equippedIds: Array.from(this.equippedIds),
      hairOptionId: this.hairOptionId,
      beardEnabled: this.beardEnabled,
      currentBeltMorph: Number(this.currentBeltMorph.toFixed(3)),
      targetBeltMorph: this.targetBeltMorph,
      bodyMorphs: morphs,
      bodySliders: { ...this.bodySliderValues },
      hairBoneCount: this.hairBones.length,
      facialRigBones: Array.from(this.facialRest.keys()),
      hairSampleQuat: this.hairBones[0]
        ? this.hairBones[0].bone.quaternion.toArray().map((n) => Number(n.toFixed(5)))
        : [],
      legSampleQuats: {
        leftUpLeg: leftUpLeg ? leftUpLeg.quaternion.toArray().map((n) => Number(n.toFixed(5))) : [],
        rightUpLeg: rightUpLeg ? rightUpLeg.quaternion.toArray().map((n) => Number(n.toFixed(5))) : [],
      },
      garmentMorphs,
      sampleBoneQuat: sampleBone ? sampleBone.quaternion.toArray().map((n) => Number(n.toFixed(5))) : [],
    };
  }
}
