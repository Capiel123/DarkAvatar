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
    this.controls.minPolarAngle = 0.24;
    this.controls.maxPolarAngle = Math.PI * 0.515;
    this.controls.update();

    this._goalPos = null;
    this._goalTarget = null;
    this.activePreset = 'full';

    // Stop eased preset transition immediately when the user grabs the camera
    this.controls.addEventListener('start', () => {
      this._goalPos = null;
      this._goalTarget = null;
    });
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

  goToPreset(id, instant = false, anchor = null) {
    const preset = this.presets[id];
    if (!preset) return;
    this.activePreset = id;
    const ox = anchor ? anchor.x : 0;
    const oz = anchor ? anchor.z : 0;
    const pos = new THREE.Vector3(preset.position[0] + ox, preset.position[1], preset.position[2] + oz);
    const tgt = new THREE.Vector3(preset.target[0] + ox, preset.target[1], preset.target[2] + oz);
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
    if (env === 'bedroom') {
      this.controls.minDistance = 0.72;
      this.controls.maxDistance = 6.4;
      this.controls.maxPolarAngle = Math.PI * 0.49;
    } else {
      this.controls.minDistance = 0.65;
      this.controls.maxDistance = 4.4;
      this.controls.maxPolarAngle = Math.PI * 0.515;
    }
    this.controls.update();
  }

  resize(width, height) {
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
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
  }
}
