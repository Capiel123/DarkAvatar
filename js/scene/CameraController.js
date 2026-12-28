import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/**
 * Smooth OrbitControls wrapper with clamped polar angles, zoom bounds,
 * and interruptible camera preset transitions.
 */
export class CameraController {
  constructor(domElement, presets) {
    this.presets = presets;
    this.camera = new THREE.PerspectiveCamera(
      38,
      window.innerWidth / window.innerHeight,
      0.08,
      40,
    );

    const full = presets.full;
    this.camera.position.set(...full.position);

    this.controls = new OrbitControls(this.camera, domElement);
    this.controls.target.set(...full.target);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.enablePan = false;
    this.controls.rotateSpeed = 0.72;
    this.controls.zoomSpeed = 0.85;
    this.controls.minDistance = 0.65;
    this.controls.maxDistance = 4.4;
    this.controls.minPolarAngle = 0.16;
    this.controls.maxPolarAngle = Math.PI * 0.62;
    this.controls.update();

    this._goalPos = null;
    this._goalTarget = null;
    this._lastAnchor = null;
    this._mobileDrawerExpanded = false;
    this._mobileEnv = 'closet';
    this._roomClamp = null;
    this.activePreset = 'full';

    // Stop eased preset transition immediately when the user grabs the camera
    this.controls.addEventListener('start', () => {
      this._goalPos = null;
      this._goalTarget = null;
    });
  }

  setRoomClamp(bounds = null) {
    this._roomClamp = bounds ? { ...bounds } : null;
  }

  followDelta(dx, dz) {
    if (!dx && !dz) return;
    this.camera.position.x += dx;
    this.camera.position.z += dz;
    this.controls.target.x += dx;
    this.controls.target.z += dz;
    if (this._goalPos) {
      this._goalPos.x += dx;
      this._goalPos.z += dz;
    }
    if (this._goalTarget) {
      this._goalTarget.x += dx;
      this._goalTarget.z += dz;
    }
  }

  _computeFramedPreset(id, anchor = null) {
    const preset = this.presets[id];
    if (!preset) return null;
    const ox = anchor ? anchor.x : 0;
    const oz = anchor ? anchor.z : 0;
    const pos = new THREE.Vector3(preset.position[0] + ox, preset.position[1], preset.position[2] + oz);
    const tgt = new THREE.Vector3(preset.target[0] + ox, preset.target[1], preset.target[2] + oz);

    if (window.innerWidth <= 768 && this._mobileDrawerExpanded) {
      // Shift framing upward in screen space so the avatar sits cleanly above the mobile bottom sheet
      let dyTgt = 0;
      let distScale = 1.0;
      if (id === 'full') {
        dyTgt = -0.34;
        distScale = 1.48;
      } else if (id === 'upper') {
        dyTgt = -0.14;
        distScale = 1.22;
      } else if (id === 'room' || id === 'office') {
        dyTgt = -0.22;
        distScale = 1.12;
      } else if (id === 'office_desk') {
        dyTgt = -0.14;
        distScale = 1.18;
      } else {
        dyTgt = -0.2;
        distScale = 1.14;
      }
      tgt.y += dyTgt;
      const offset = pos.clone().sub(tgt).multiplyScalar(distScale);
      pos.copy(tgt).add(offset);
    }

    return { pos, tgt };
  }

  setMobileDrawerState(expanded, env = this._mobileEnv) {
    const nextExp = Boolean(expanded);
    const nextEnv = env === 'bedroom' || env === 'acervo' || env === 'office' ? env : 'closet';
    const changed = nextExp !== this._mobileDrawerExpanded || nextEnv !== this._mobileEnv;
    this._mobileDrawerExpanded = nextExp;
    this._mobileEnv = nextEnv;
    if (window.innerWidth <= 768 && changed) {
      this.setEnvironmentBounds(nextEnv);
      this.goToPreset(this.activePreset, false, this._lastAnchor);
    }
  }

  goToPreset(id, instant = false, anchor = null) {
    if (!this.presets[id]) return;
    this.activePreset = id;
    this._lastAnchor = anchor ? anchor.clone() : null;
    const framed = this._computeFramedPreset(id, anchor);
    if (!framed) return;
    const { pos, tgt } = framed;
    if (instant) {
      this.camera.position.copy(pos);
      this.controls.target.copy(tgt);
      this._goalPos = null;
      this._goalTarget = null;
      this.controls.update();
    } else {
      this._goalPos = pos;
      this._goalTarget = tgt;
    }
  }

  setEnvironmentBounds(env) {
    this._mobileEnv = env === 'bedroom' || env === 'acervo' || env === 'office' ? env : 'closet';
    if (env === 'acervo') {
      this.controls.minDistance = 0.75;
      this.controls.maxDistance = 4.8;
      this.controls.minPolarAngle = 0.18;
      this.controls.maxPolarAngle = Math.PI * 0.56;
      this._roomClamp = { minX: -4.25, maxX: 4.25, minZ: -4.15, maxZ: 4.75, minY: 0.35, maxY: 4.65 };
    } else if (env === 'office') {
      this.controls.minDistance = 0.72;
      this.controls.maxDistance = 5.4;
      this.controls.minPolarAngle = 0.22;
      this.controls.maxPolarAngle = Math.PI * 0.55;
      this._roomClamp = { minX: -2.95, maxX: 2.95, minZ: -2.45, maxZ: 2.55, minY: 0.35, maxY: 2.88 };
    } else if (env === 'bedroom') {
      this.controls.minDistance = 0.72;
      this.controls.maxDistance = 6.4;
      this.controls.minPolarAngle = 0.18;
      this.controls.maxPolarAngle = Math.PI * 0.56;
      this._roomClamp = null;
    } else {
      this.controls.minDistance = 0.65;
      this.controls.maxDistance = window.innerWidth <= 768 ? 5.4 : 4.4;
      this.controls.minPolarAngle = 0.16;
      this.controls.maxPolarAngle = Math.PI * 0.62;
      this._roomClamp = null;
    }
    this.controls.update();
  }

  resize(width, height) {
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.setEnvironmentBounds(this._mobileEnv);
  }

  update(dt) {
    if (this._goalPos && this._goalTarget) {
      const alpha = 1 - Math.exp(-6.5 * Math.min(dt, 0.05));
      this.camera.position.lerp(this._goalPos, alpha);
      this.controls.target.lerp(this._goalTarget, alpha);
      if (
        this.camera.position.distanceTo(this._goalPos) < 0.004 &&
        this.controls.target.distanceTo(this._goalTarget) < 0.004
      ) {
        this.camera.position.copy(this._goalPos);
        this.controls.target.copy(this._goalTarget);
        this._goalPos = null;
        this._goalTarget = null;
      }
    }
    this.controls.update();
    if (this._roomClamp) {
      const b = this._roomClamp;
      this.camera.position.x = THREE.MathUtils.clamp(this.camera.position.x, b.minX, b.maxX);
      this.camera.position.z = THREE.MathUtils.clamp(this.camera.position.z, b.minZ, b.maxZ);
      this.camera.position.y = THREE.MathUtils.clamp(this.camera.position.y, b.minY, b.maxY);
    } else if (this.camera.position.y < 0.24) {
      this.camera.position.y = 0.24;
    }
  }
}
