import * as THREE from 'three';

function canonBoneName(name) {
  return String(name || '').replace(/[:_.\s-]+/g, '').toLowerCase();
}

/**
 * Modular AnimationMixer controller prepared for Mixamo clips.
 * Keeps the default Idle clip looping seamlessly and supports future crossFades.
 */
export class AnimationManager {
  constructor(rootObject, masterSkeleton) {
    this.root = rootObject;
    this.skeleton = masterSkeleton;
    this.mixer = new THREE.AnimationMixer(rootObject);
    this.clips = new Map();
    this.actions = new Map();
    this.timeScales = new Map();
    this.currentId = null;

    // Build canonical lookup -> actual Three.js bone object name
    this.boneLookup = new Map();
    if (masterSkeleton) {
      for (const bone of masterSkeleton.bones) {
        this.boneLookup.set(bone.name, bone.name);
        this.boneLookup.set(canonBoneName(bone.name), bone.name);
      }
    }
  }

  /**
   * Re-target clip track bone names onto masterSkeleton so Mixamo/glTF colon stripping never breaks playback.
   */
  _retargetClip(clip) {
    const tracks = [];
    for (const track of clip.tracks) {
      const dotIdx = track.name.lastIndexOf('.');
      if (dotIdx <= 0) continue;
      const rawNode = track.name.slice(0, dotIdx);
      const prop = track.name.slice(dotIdx + 1);
      const matched = this.boneLookup.get(rawNode) || this.boneLookup.get(canonBoneName(rawNode));
      if (!matched) continue;
      const cloned = track.clone();
      cloned.name = `${matched}.${prop}`;
      tracks.push(cloned);
    }
    return new THREE.AnimationClip(clip.name || 'Idle', clip.duration, tracks);
  }

  registerGLTFClip(id, gltf, loop = true, preferredName = null, defaultTimeScale = 1) {
    if (!gltf?.animations?.length) {
      console.warn(`[AnimationManager] No animations found in clip "${id}"`);
      return false;
    }
    let rawClip = null;
    if (preferredName) {
      const targetLower = String(preferredName).toLowerCase();
      rawClip = gltf.animations.find((c) => c.name === preferredName)
        || gltf.animations.find((c) => String(c.name || '').toLowerCase() === targetLower)
        || null;
    }
    if (!rawClip) {
      rawClip = gltf.animations[0];
    }
    const retargeted = this._retargetClip(rawClip);
    this.clips.set(id, retargeted);

    const action = this.mixer.clipAction(retargeted);
    action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    action.clampWhenFinished = !loop;
    action.enabled = true;
    this.actions.set(id, action);
    this.timeScales.set(id, Number(defaultTimeScale) || 1);
    return retargeted.tracks.length > 0;
  }

  play(id, fadeSeconds = 0.25) {
    const next = this.actions.get(id);
    if (!next) return false;
    if (this.currentId === id && next.isRunning()) return true;

    const prev = this.currentId ? this.actions.get(this.currentId) : null;
    // Stop any unrelated running actions before transitioning
    for (const [actId, act] of this.actions.entries()) {
      if (actId !== id && act !== prev && act.isRunning()) {
        act.stop();
      }
    }

    next.stopFading();
    next.reset();
    next.enabled = true;
    next.setEffectiveTimeScale(this.timeScales.get(id) ?? 1);
    next.setEffectiveWeight(1);
    next.play();
    if (prev && prev !== next) {
      prev.crossFadeTo(next, fadeSeconds, false);
    }
    this.currentId = id;
    return true;
  }

  setTimeScale(id, scale) {
    const act = this.actions.get(id);
    if (act) act.setEffectiveTimeScale(scale);
  }

  update(dt) {
    if (this.mixer) {
      this.mixer.update(Math.min(dt, 0.05));
    }
  }

  getDebugInfo() {
    const clip = this.currentId ? this.clips.get(this.currentId) : null;
    return {
      currentId: this.currentId,
      clipName: clip ? clip.name : null,
      trackCount: clip ? clip.tracks.length : 0,
      duration: clip ? Number(clip.duration.toFixed(3)) : 0,
      time: this.mixer ? Number(this.mixer.time.toFixed(3)) : 0,
    };
  }
}
