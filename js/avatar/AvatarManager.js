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
    this.slotMap = new Map(); // slot -> itemId
    this.hairOptionId = config.hairOptions.find((h) => h.default)?.id || config.hairOptions[0]?.id;
    this.beardEnabled = true;

    // Morph state
    this.bodyMorphValues = {};
    this.discoveredBodyMorphs = [];
    this.currentBeltMorph = 1.0;
    this.targetBeltMorph = 1.0;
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

    // Discover body Shape Keys automatically from corpo.glb
    this._discoverBodyMorphs();

    // Apply initial hair/beard toggles
    await this.setHairOption(this.hairOptionId);
    this.setBeardEnabled(this.beardEnabled);

    return {
      gltf,
      root: this.baseGroup,
      skeleton: this.masterSkeleton,
      bodyMorphs: this.discoveredBodyMorphs,
      meshes,
    };
  }

  _discoverBodyMorphs() {
    this.discoveredBodyMorphs = [];
    if (!this.bodyMesh?.morphTargetDictionary) return;
    const hidden = new Set(this.config.hiddenBodyMorphs || []);
    const labels = this.config.morphLabels || {};

    for (const [key] of Object.entries(this.bodyMesh.morphTargetDictionary)) {
      if (hidden.has(key)) continue;
      this.discoveredBodyMorphs.push({
        key,
        label: labels[key] || key.replace(/_/g, ' '),
      });
      this.bodyMorphValues[key] = 0.0;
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
    for (const eqId of this.equippedIds) {
      const meta = this.config.items.find((it) => it.id === eqId);
      if (meta?.activatesBeltMorph) {
        active = true;
        break;
      }
    }
    this.targetBeltMorph = active ? 1.0 : 0.0;
    this.onStatusChange({
      beltActive: active,
      beltMorph: this.currentBeltMorph,
      targetBeltMorph: this.targetBeltMorph,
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

  async equipItem(id, forceImmediateBelt = false) {
    const meta = this.config.items.find((it) => it.id === id);
    if (!meta) return;

    // Unequip conflicting item in the same slot (e.g. swapping Cinto Pirâmide <-> Cinto Couro Base)
    if (meta.slot && this.slotMap.has(meta.slot)) {
      const prevId = this.slotMap.get(meta.slot);
      if (prevId && prevId !== id) {
        this.unequipItem(prevId);
      }
    }

    const entry = await this._ensureItemLoaded(meta.id, meta.path);
    entry.holder.visible = true;
    this.equippedIds.add(meta.id);
    if (meta.slot) this.slotMap.set(meta.slot, meta.id);

    this._recomputeBeltTarget();
    if (forceImmediateBelt) {
      this.currentBeltMorph = this.targetBeltMorph;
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
    if (meta.slot && this.slotMap.get(meta.slot) === id) {
      this.slotMap.delete(meta.slot);
    }
    this._recomputeBeltTarget();
  }

  async toggleItem(id) {
    if (this.equippedIds.has(id)) {
      this.unequipItem(id);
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

    // Toggle built-in base long hair nodes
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
      if (opt.id === hairId) {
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

  resetBodyMorphs() {
    for (const item of this.discoveredBodyMorphs) {
      this.setBodyMorph(item.key, 0);
    }
  }

  update(dt) {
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
    return {
      equippedIds: Array.from(this.equippedIds),
      hairOptionId: this.hairOptionId,
      beardEnabled: this.beardEnabled,
      currentBeltMorph: Number(this.currentBeltMorph.toFixed(3)),
      targetBeltMorph: this.targetBeltMorph,
      bodyMorphs: morphs,
      garmentMorphs,
      sampleBoneQuat: sampleBone ? sampleBone.quaternion.toArray().map((n) => Number(n.toFixed(5))) : [],
    };
  }
}
