import * as THREE from 'three';

function canonBoneName(name) {
  return String(name || '').replace(/[:_.\s-]+/g, '').toLowerCase();
}

/**
 * Manages modular GLB loading, skeleton re-binding onto corpo.glb's master skeleton,
 * smooth coupled Cinto_Ativo morph transitions, and auto-discovered body Shape Keys.
 */
export class AvatarManager {
  constructor(scene, gltfLoader, config, onStatusChange = () => {}) {
    this.scene = scene;
    this.gltfLoader = gltfLoader;
    this.config = config;
    this.onStatusChange = onStatusChange;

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

    // Real-time Hair_* damped spring states
    this.hairBones = [];
    this.hairSprings = new Map();
    this.currentHairClearanceBias = 0.0;
    this.targetHairClearanceBias = 0.0;

    // Black Mirror subtle Head/Neck Look-At state
    this._lookYaw = 0.0;
    this._lookPitch = 0.0;
    this._lookHeadPos = new THREE.Vector3();
    this._lookToCam = new THREE.Vector3();
    this._lookQuat = new THREE.Quaternion();
    this._lookAxisY = new THREE.Vector3(0, 1, 0);
    this._lookAxisX = new THREE.Vector3(1, 0, 0);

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
  }

  _tuneMaterialEnv(mesh) {
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (!mat || !('envMapIntensity' in mat)) continue;
      const metal = Number(mat.metalness || 0);
      if (metal > 0.7) {
        mat.envMapIntensity = 1.45;
      } else if (metal > 0.25) {
        mat.envMapIntensity = 0.95;
      } else {
        mat.envMapIntensity = 0.52;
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
        obj.receiveShadow = true;
        obj.frustumCulled = false;
        this._tuneMaterialEnv(obj);

        if (obj.name === this.config.base.bodyMeshName || obj.name.startsWith(this.config.base.bodyMeshName)) {
          this.bodyMesh = obj;
        }
      }
    });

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

    // Locate dynamic Hair_* bones for real-time secondary inertia
    this._initHairBones();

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

  _initHairBones() {
    this.hairBones = [];
    this.hairSprings.clear();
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
        const isSideL = bone.name.includes('Side_L');
        const isTip = bone.name.endsWith('_02');
        bone.getWorldQuaternion(qW);
        dirY.set(0, 1, 0).applyQuaternion(qW).normalize();
        axX.set(1, 0, 0).applyQuaternion(qW).normalize();
        axZ.set(0, 0, 1).applyQuaternion(qW).normalize();
        dx.crossVectors(axX, dirY);
        dz.crossVectors(axZ, dirY);
        // Back_* outward = toward -Z (back); Side_* outward = toward +Z (front)
        const pitchSign = isBack ? (dx.z <= 0 ? 1 : -1) : (dx.z >= 0 ? 1 : -1);
        // Positive roll = toward +X (avatar left); negative roll = toward -X (avatar right)
        const rollSign = dz.x >= 0 ? 1 : -1;
        this.hairBones.push({ bone, isBack, isSideL, isTip, pitchSign, rollSign });
        this.hairSprings.set(bone.name, { pitch: 0, roll: 0, vp: 0, vr: 0 });
      }
    }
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

  async _ensureItemLoaded(id, path) {
    if (this.itemCache.has(id)) return this.itemCache.get(id);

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

    // Toggle built-in base long hair nodes (type: 'none' hides all hair!)
    const showLong = chosen.type === 'base_nodes';
    this.baseGroup?.traverse((obj) => {
      if (longNodes.has(obj.name) || longNodes.has(obj.parent?.name)) {
        if (obj.isMesh || obj.isSkinnedMesh) obj.visible = showLong;
      }
    });

    // Toggle external hair GLBs (e.g. Corte Zero)
    for (const opt of this.config.hairOptions) {
      if (opt.type !== 'glb') continue;
      const cacheKey = `hair_${opt.id}`;
      if (chosen.type === 'glb' && opt.id === hairId) {
        const entry = await this._ensureItemLoaded(cacheKey, opt.path);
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

  /**
   * Additive damped-spring secondary inertia for Hair_* bones driven by locomotion
   * acceleration and turn velocity. Strictly clamped outward so hair NEVER clips back/shoulders!
   */
  updateHairDynamics(dt, yawVel = 0, accelLocalX = 0, accelLocalZ = 0, isWalking = false) {
    if (!this.hairBones.length || this.hairOptionId !== 'longo') return;
    const safeDt = Math.min(dt, 0.05);
    if (safeDt <= 1e-4) return;

    // Smoothly transition clearance bias when equipping/removing relaxed tops like Camiseta Reserva
    this.currentHairClearanceBias += (this.targetHairClearanceBias - this.currentHairClearanceBias) * (1 - Math.exp(-6.0 * safeDt));
    const hBias = this.currentHairClearanceBias;

    const qTmp = new THREE.Quaternion();
    const axisX = new THREE.Vector3(1, 0, 0);
    const axisZ = new THREE.Vector3(0, 0, 1);

    for (const { bone, isBack, isSideL, isTip, pitchSign, rollSign } of this.hairBones) {
      const st = this.hairSprings.get(bone.name);
      if (!st) continue;
      const mult = isTip ? 1.32 : 1.0;
      const rawRoll = (yawVel * 0.030 + accelLocalX * 0.015) * mult;

      let targetPitch;
      let targetRoll;
      let minSideRoll = 0.0;

      if (isBack) {
        const backClear = (0.030 + 0.045 * hBias) * (isTip ? 0.35 : 1.0);
        const walkBackBias = isWalking ? 0.040 * mult : 0.0;
        targetPitch = Math.max(
          0.0,
          Math.min(0.28 * mult, backClear + walkBackBias + Math.max(0, accelLocalZ) * 0.018 * mult),
        );
        targetRoll = Math.max(-0.16, Math.min(0.16, rawRoll));
      } else {
        // Hair_Side_L/R skins both front chest and 630 back-shoulder verts; gentle negative trail avoids pushing back strands into sleeves
        const sidePitchBase = -(0.010 + 0.030 * hBias) * (isTip ? 0.38 : 1.0);
        const walkSideTrail = isWalking ? -0.020 * (isTip ? 0.50 : 1.0) : 0.0;
        const accelTrail = -Math.max(0, accelLocalZ) * 0.008 * (isTip ? 0.60 : 1.0);
        targetPitch = Math.max(-0.12, Math.min(0.04, sidePitchBase + walkSideTrail + accelTrail));

        const sideRollBase = (0.035 + 0.085 * hBias) * (isTip ? 0.30 : 1.0);
        const walkSideRoll = (isWalking && hBias > 0.3) ? 0.010 * (isTip ? 0.30 : 1.0) : 0.0;
        minSideRoll = sideRollBase * 0.85;
        targetRoll = isSideL
          ? Math.max(minSideRoll, Math.min(0.22, rawRoll + sideRollBase + walkSideRoll))
          : Math.max(-0.22, Math.min(-minSideRoll, rawRoll - sideRollBase - walkSideRoll));
      }

      // Heavy, non-oscillating 2A/2B hair weight damping
      const stiff = isTip ? 46 : 68;
      const damp = isTip ? 12.0 : 15.0;
      st.vp += ((targetPitch - st.pitch) * stiff - st.vp * damp) * safeDt;
      st.vr += ((targetRoll - st.roll) * stiff - st.vr * damp) * safeDt;
      st.pitch += st.vp * safeDt;
      st.roll += st.vr * safeDt;

      // Strict anti-collision clamps
      if (isBack) {
        st.pitch = Math.max(0.0, Math.min(0.30, st.pitch));
        st.roll = Math.max(-0.18, Math.min(0.18, st.roll));
      } else {
        st.pitch = Math.max(-0.12, Math.min(0.05, st.pitch));
        st.roll = isSideL
          ? Math.max(minSideRoll * 0.8, Math.min(0.22, st.roll))
          : Math.max(-0.22, Math.min(-minSideRoll * 0.8, st.roll));
      }

      if (Math.abs(st.pitch) > 1e-4 || Math.abs(st.roll) > 1e-4) {
        qTmp.setFromAxisAngle(axisX, pitchSign * st.pitch);
        bone.quaternion.multiply(qTmp);
        qTmp.setFromAxisAngle(axisZ, rollSign * st.roll);
        bone.quaternion.multiply(qTmp);
      }
    }
  }

  /**
   * Subtle Black Mirror reactive Head + Neck Look-At toward the camera.
   * Split 35% Neck / 65% Head, clamped ±26° yaw & ±13° pitch, returns calmly to forward when camera orbits behind.
   */
  updateHeadLookAt(dt, cameraPos, active = true) {
    const neck = this._findMasterBone('mixamorig:Neck');
    const head = this._findMasterBone('mixamorig:Head');
    if (!head || !cameraPos) return;

    const safeDt = Math.min(dt, 0.05);
    let targetYaw = 0.0;
    let targetPitch = 0.0;

    if (active && !this.isSleeping && this.sleepBlend <= 0.02) {
      head.getWorldPosition(this._lookHeadPos);
      this._lookToCam.subVectors(cameraPos, this._lookHeadPos);
      const distXZ = Math.hypot(this._lookToCam.x, this._lookToCam.z);
      if (distXZ > 0.25) {
        const camWorldYaw = Math.atan2(this._lookToCam.x, this._lookToCam.z);
        let relYaw = camWorldYaw - this.root.rotation.y;
        while (relYaw > Math.PI) relYaw -= Math.PI * 2;
        while (relYaw < -Math.PI) relYaw += Math.PI * 2;

        // If camera is behind avatar (> 105°), drift eyes calmly back forward
        if (Math.abs(relYaw) < 1.83) {
          const maxYaw = THREE.MathUtils.degToRad(26);
          const maxPitch = THREE.MathUtils.degToRad(13);
          const rawPitch = Math.atan2(this._lookToCam.y, distXZ);
          targetYaw = THREE.MathUtils.clamp(relYaw, -maxYaw, maxYaw);
          // Positive X pitch in Mixamo looks slightly down; invert so looking up at high camera pitches chin up
          targetPitch = THREE.MathUtils.clamp(-rawPitch, -maxPitch, maxPitch);
        }
      }
    }

    const alpha = 1 - Math.exp(-4.0 * safeDt);
    this._lookYaw += (targetYaw - this._lookYaw) * alpha;
    this._lookPitch += (targetPitch - this._lookPitch) * alpha;

    if (Math.abs(this._lookYaw) < 1e-4 && Math.abs(this._lookPitch) < 1e-4) return;

    if (neck) {
      this._lookQuat.setFromAxisAngle(this._lookAxisY, this._lookYaw * 0.35);
      neck.quaternion.multiply(this._lookQuat);
      this._lookQuat.setFromAxisAngle(this._lookAxisX, this._lookPitch * 0.30);
      neck.quaternion.multiply(this._lookQuat);
    }
    this._lookQuat.setFromAxisAngle(this._lookAxisY, this._lookYaw * 0.65);
    head.quaternion.multiply(this._lookQuat);
    this._lookQuat.setFromAxisAngle(this._lookAxisX, this._lookPitch * 0.70);
    head.quaternion.multiply(this._lookQuat);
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

  update(dt) {
    // Smoothly lift avatar root Y for equipped footwear sole height (barefoot/socks = 0)
    // Skip when sleeping or blending into/out of bed so sleepPose controls Y cleanly
    const hDiff = this.targetHeightBoost - this.currentHeightBoost;
    if (Math.abs(hDiff) > 0.0002) {
      const hAlpha = 1 - Math.exp(-10.0 * Math.min(dt, 0.05));
      this.currentHeightBoost += hDiff * hAlpha;
      if (Math.abs(this.targetHeightBoost - this.currentHeightBoost) <= 0.0003) {
        this.currentHeightBoost = this.targetHeightBoost;
      }
      if (this.sleepBlend <= 0.001 && !this.isSleeping) {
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
