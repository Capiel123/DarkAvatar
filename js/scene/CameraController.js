import * as THREE from 'three';

const ENV_BOUNDS = {
  closet: { minX: -5.4, maxX: 5.4, minY: 0.16, maxY: 4.5, minZ: -5.4, maxZ: 5.4, minDist: 0.46, maxDist: 5.4 },
  bedroom: { minX: -4.8, maxX: 4.8, minY: 0.18, maxY: 3.4, minZ: -4.2, maxZ: 5.2, minDist: 0.46, maxDist: 5.8 },
  office: { minX: -4.4, maxX: 4.4, minY: 0.18, maxY: 3.3, minZ: -3.6, maxZ: 4.6, minDist: 0.46, maxDist: 5.4 },
  acervo: { minX: -4.2, maxX: 4.2, minY: 0.18, maxY: 4.5, minZ: -4.1, maxZ: 4.7, minDist: 0.46, maxDist: 5.2 },
};

function wrapAngle(rad) {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function shortestDeltaAngle(from, to) {
  return wrapAngle(to - from);
}

/**
 * DarkAvatar V7.1 — Unified Spherical Camera Engine with Analytic Spring Arm.
 * - Eliminates OrbitControls damping-vs-clamp drift completely (clamping only affects
 *   rendered curEffectiveRadius, never mutating user goalTheta / goalPhi / goalRadius).
 * - Seamless modes: 'follow' (3rd-person avatar follow), 'inspect' (head-to-toe focusY),
 *   and 'stage' (room / Acervo furniture / desk focus).
 * - Full multi-touch support: 1-finger orbit, 2-finger pinch zoom + vertical pan (feet->head),
 *   right-drag / Shift+drag vertical pan on desktop, clean single-tap & double-tap callbacks.
 * - Adaptive portrait FOV and smooth PerspectiveCamera.setViewOffset for mobile drawer.
 */
export class CameraController {
  constructor(domElement, presets, { onTap = null, onSwipe = null, onUserInteract = null } = {}) {
    this.domElement = domElement;
    this.presets = presets || {};
    this.onTap = onTap;
    this.onSwipe = onSwipe;
    this.onUserInteract = onUserInteract;

    const w = window.innerWidth || 1280;
    const h = window.innerHeight || 720;
    this.camera = new THREE.PerspectiveCamera(38, w / Math.max(1, h), 0.08, 42);
    this._width = w;
    this._height = h;
    this._updateAdaptiveFov(w, h);

    // Spherical coordinates (Three.js Y-up convention):
    // dir = (sin(phi)*sin(theta), cos(phi), sin(phi)*cos(theta))
    this.mode = 'follow'; // 'follow' | 'inspect' | 'stage'
    this.activePreset = 'full';
    this._env = 'closet';
    this._roomBounds = { ...ENV_BOUNDS.closet };
    this._minDist = ENV_BOUNDS.closet.minDist;
    this._maxDist = ENV_BOUNDS.closet.maxDist;

    this.curTarget = new THREE.Vector3(0, 0.92, 0);
    this.goalTarget = new THREE.Vector3(0, 0.92, 0);
    this.goalFocusY = 0.92;
    this.curFocusY = 0.92;

    this.goalTheta = 0.14;
    this.curTheta = 0.14;
    this.goalPhi = 1.44;
    this.curPhi = 1.44;
    this.goalRadius = 3.05;
    this.curRadius = 3.05;
    this.curEffectiveRadius = 3.05;

    // Mobile drawer optical shift via camera.setViewOffset (zero camera teleport!)
    this._mobileDrawerExpanded = false;
    this._drawerOffsetGoal = 0.0;
    this._drawerOffsetCur = 0.0;
    this._lastAppliedOffsetPx = -1;

    // Compat surface for legacy callers (e.g. main.js reads camCtrl.controls.target)
    this.controls = {
      target: this.curTarget,
      update: () => this._applyCameraTransform(),
    };
    this._goalPos = null;
    this._goalTarget = null;

    // Pre-allocated scratch vectors (zero allocations in update())
    this._dir = new THREE.Vector3();
    this._tmpOffset = new THREE.Vector3();
    this._tmpPos = new THREE.Vector3();
    this._stageBaseTarget = new THREE.Vector3();
    this._snapPending = false;

    // Multi-touch / pointer gesture tracker
    this._pointers = new Map();
    this._gestureMaxPointers = 0;
    this._gestureMoved = false;
    this._gestureStartTime = 0;
    this._gestureStartX = 0;
    this._gestureStartY = 0;
    this._gestureTotalDx = 0;
    this._gestureTotalDy = 0;
    this._prevPinchDist = 0;
    this._prevMidY = 0;
    this._lastTap = { x: 0, y: 0, t: 0 };
    this._rightDragging = false;

    // Apply initial 'full' preset cleanly
    if (this.presets.full) {
      this._applyPresetValues(this.presets.full, null, true);
      this.mode = 'follow';
    } else {
      this._applyCameraTransform();
    }

    this._bindEvents();
  }

  _updateAdaptiveFov(w, h) {
    const aspect = w / Math.max(1, h);
    const fov = aspect >= 1.15 ? 38 : THREE.MathUtils.clamp(38 + (1.15 - aspect) * 20, 38, 52);
    if (Math.abs(this.camera.fov - fov) > 0.05) {
      this.camera.fov = fov;
    }
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  _bindEvents() {
    const el = this.domElement;
    if (!el) return;

    this._onPointerDown = (e) => {
      this.onUserInteract?.();
      try { el.setPointerCapture(e.pointerId); } catch {}
      this._pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this._pointers.size === 1) {
        this._gestureMaxPointers = 1;
        this._gestureMoved = false;
        this._gestureStartTime = performance.now();
        this._gestureStartX = e.clientX;
        this._gestureStartY = e.clientY;
        this._gestureTotalDx = 0;
        this._gestureTotalDy = 0;
        this._rightDragging = e.button === 2 || e.button === 1;
      } else {
        this._gestureMaxPointers = Math.max(this._gestureMaxPointers, this._pointers.size);
        this._gestureMoved = true;
        this._rightDragging = false;
        this._syncPinchBaseline();
      }
    };

    this._onPointerMove = (e) => {
      const prev = this._pointers.get(e.pointerId);
      if (!prev) return;

      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      prev.x = e.clientX;
      prev.y = e.clientY;

      if (this._pointers.size === 1) {
        this._gestureTotalDx += Math.abs(dx);
        this._gestureTotalDy += Math.abs(dy);
        if (Math.hypot(e.clientX - this._gestureStartX, e.clientY - this._gestureStartY) > 9) {
          this._gestureMoved = true;
        }
        if (this._gestureMoved) {
          if (this._rightDragging || e.shiftKey) {
            this._panVertical(dy);
          } else {
            this._orbit(dx, dy);
          }
        }
      } else if (this._pointers.size >= 2) {
        this._gestureMaxPointers = Math.max(this._gestureMaxPointers, this._pointers.size);
        this._gestureMoved = true;
        this._handleTwoFingerGesture();
      }
    };

    this._onPointerUpOrCancel = (e) => {
      if (!this._pointers.has(e.pointerId)) return;
      const isCancel = e.type === 'pointercancel';
      const upX = e.clientX;
      const upY = e.clientY;
      this._pointers.delete(e.pointerId);
      try { el.releasePointerCapture(e.pointerId); } catch {}

      if (this._pointers.size === 1) {
        this._prevPinchDist = 0;
      }
      if (this._pointers.size === 0) {
        const dtMs = performance.now() - this._gestureStartTime;
        const distFromStart = Math.hypot(upX - this._gestureStartX, upY - this._gestureStartY);
        const totalDx = upX - this._gestureStartX;
        const totalDy = upY - this._gestureStartY;
        const maxP = this._gestureMaxPointers;
        const wasMoved = this._gestureMoved;
        const wasRight = this._rightDragging;
        this._rightDragging = false;
        this._prevPinchDist = 0;
        this._gestureMaxPointers = 0;

        if (!isCancel && maxP === 1 && !wasRight) {
          if (!wasMoved && distFromStart < 11 && dtMs < 360) {
            const now = performance.now();
            const isDouble =
              now - this._lastTap.t < 310 &&
              Math.hypot(upX - this._lastTap.x, upY - this._lastTap.y) < 30;
            if (isDouble) {
              this._lastTap.t = 0;
            } else {
              this._lastTap.x = upX;
              this._lastTap.y = upY;
              this._lastTap.t = now;
            }
            this.onTap?.(upX, upY, isDouble);
          } else if (Math.abs(totalDx) > 48 && Math.abs(totalDx) > Math.abs(totalDy) * 1.5 && dtMs < 550) {
            this.onSwipe?.(totalDx, totalDy);
          }
        }
      }
    };

    this._onWheel = (e) => {
      e.preventDefault();
      this.onUserInteract?.();
      const factor = Math.exp(THREE.MathUtils.clamp(e.deltaY, -160, 160) * 0.0016);
      this.goalRadius = THREE.MathUtils.clamp(this.goalRadius * factor, this._minDist, this._maxDist);
      if (this.mode === 'follow' && this.goalRadius < 1.35) {
        this.mode = 'inspect';
      } else if (this.mode === 'inspect' && this.goalRadius > 2.2) {
        this.mode = 'follow';
      }
    };

    this._onContextMenu = (e) => e.preventDefault();

    el.addEventListener('pointerdown', this._onPointerDown);
    el.addEventListener('pointermove', this._onPointerMove);
    el.addEventListener('pointerup', this._onPointerUpOrCancel);
    el.addEventListener('pointercancel', this._onPointerUpOrCancel);
    el.addEventListener('wheel', this._onWheel, { passive: false });
    el.addEventListener('contextmenu', this._onContextMenu);
  }

  _syncPinchBaseline() {
    if (this._pointers.size < 2) {
      this._prevPinchDist = 0;
      return;
    }
    const vals = Array.from(this._pointers.values());
    const a = vals[0];
    const b = vals[1];
    this._prevPinchDist = Math.max(12, Math.hypot(b.x - a.x, b.y - a.y));
    this._prevMidY = (a.y + b.y) * 0.5;
  }

  _handleTwoFingerGesture() {
    const vals = Array.from(this._pointers.values());
    const a = vals[0];
    const b = vals[1];
    const dist = Math.max(12, Math.hypot(b.x - a.x, b.y - a.y));
    const midY = (a.y + b.y) * 0.5;

    if (this._prevPinchDist > 0) {
      const ratio = this._prevPinchDist / dist;
      this.goalRadius = THREE.MathUtils.clamp(this.goalRadius * ratio, this._minDist, this._maxDist);
      const dMidY = midY - this._prevMidY;
      if (Math.abs(dMidY) > 0.2) {
        this._panVertical(dMidY);
      }
    }
    this._prevPinchDist = dist;
    this._prevMidY = midY;
  }

  _orbit(dx, dy) {
    const isTouch = window.innerWidth <= 768;
    const sens = isTouch ? 0.0066 : 0.0052;
    this.goalTheta -= dx * sens;
    this.goalPhi = THREE.MathUtils.clamp(this.goalPhi - dy * sens, 0.20, 1.84);
  }

  _panVertical(dy) {
    const scale = THREE.MathUtils.clamp(this.curRadius * 0.0018, 0.0014, 0.0046);
    if (this.mode === 'stage') {
      this.goalTarget.y = THREE.MathUtils.clamp(this.goalTarget.y + dy * scale, 0.14, 2.25);
    } else {
      this.goalFocusY = THREE.MathUtils.clamp(this.goalFocusY + dy * scale, 0.12, 1.66);
      if (this.mode === 'follow' && (this.goalFocusY > 1.25 || this.goalFocusY < 0.55)) {
        this.mode = 'inspect';
      }
    }
  }

  _applyPresetValues(preset, anchor = null, instant = false) {
    if (!preset) return;
    const ox = anchor ? anchor.x : 0;
    const oz = anchor ? anchor.z : 0;
    const px = preset.position[0] + ox;
    const py = preset.position[1];
    const pz = preset.position[2] + oz;
    const tx = preset.target[0] + ox;
    const ty = preset.target[1];
    const tz = preset.target[2] + oz;

    this._setGoalFromPosTarget(px, py, pz, tx, ty, tz, instant);
  }

  _setGoalFromPosTarget(px, py, pz, tx, ty, tz, instant = false) {
    const ox = px - tx;
    const oy = py - ty;
    const oz = pz - tz;
    const radius = THREE.MathUtils.clamp(Math.hypot(ox, oy, oz), this._minDist, this._maxDist);
    const phi = THREE.MathUtils.clamp(Math.acos(THREE.MathUtils.clamp(oy / Math.max(radius, 1e-4), -1, 1)), 0.20, 1.84);
    const theta = Math.atan2(ox, oz);

    this.goalTarget.set(tx, ty, tz);
    this.goalFocusY = THREE.MathUtils.clamp(ty, 0.12, 1.66);
    if (instant) {
      this.goalTheta = theta;
      this.curTheta = theta;
      this.goalPhi = phi;
      this.curPhi = phi;
      this.goalRadius = radius;
      this.curRadius = radius;
      this.curTarget.copy(this.goalTarget);
      this.curFocusY = this.goalFocusY;
      this.curEffectiveRadius = this._computeSpringArmDist(this.curTarget, this.curTheta, this.curPhi, this.curRadius);
      this._applyCameraTransform();
    } else {
      this.goalTheta = this.curTheta + shortestDeltaAngle(this.curTheta, theta);
      this.goalPhi = phi;
      this.goalRadius = radius;
    }
  }

  setRaw(pos, target) {
    this.mode = 'stage';
    this._setGoalFromPosTarget(pos[0], pos[1], pos[2], target[0], target[1], target[2], true);
  }

  setFocusY(y, instant = false) {
    const clamped = THREE.MathUtils.clamp(y, 0.12, 1.66);
    this.goalFocusY = clamped;
    this.mode = 'inspect';
    if (instant) {
      this.curFocusY = clamped;
      this.curTarget.y = clamped;
      this.goalTarget.y = clamped;
      this._applyCameraTransform();
    }
  }

  setRoomClamp(bounds = null) {
    if (bounds) this._roomBounds = { ...bounds };
  }

  followDelta() {
    // Compatibility no-op: update(dt, avatarPos) tracks avatar directly without drift.
  }

  getYaw() {
    return this.curTheta;
  }

  engageFollow(avatarPos, { keepAngle = true, preferredRadius = null, focusY = 0.94 } = {}) {
    this.mode = 'follow';
    this.activePreset = 'full';
    if (avatarPos) {
      this.goalTarget.set(avatarPos.x, focusY, avatarPos.z);
    }
    this.goalFocusY = focusY;
    if (typeof preferredRadius === 'number') {
      this.goalRadius = THREE.MathUtils.clamp(preferredRadius, this._minDist, this._maxDist);
    } else if (this.goalRadius > 3.6) {
      this.goalRadius = 2.85;
    }
    if (!keepAngle) {
      this.goalPhi = 1.32;
    } else {
      this.goalPhi = THREE.MathUtils.clamp(this.goalPhi, 0.95, 1.56);
    }
  }

  focusAvatarZone(zone, avatarPos = null, instant = false) {
    const isMobile = (window.innerWidth || 1280) <= 768;
    const ax = avatarPos ? avatarPos.x : this.curTarget.x;
    const az = avatarPos ? avatarPos.z : this.curTarget.z;
    this.activePreset = zone;

    if (zone === 'upper') {
      this.mode = 'inspect';
      this.goalFocusY = 1.50;
      this.goalRadius = THREE.MathUtils.clamp(isMobile ? 0.96 : 0.92, this._minDist, this._maxDist);
      this.goalPhi = 1.48;
      this.goalTarget.set(ax, 1.50, az);
      if (instant) {
        this.curFocusY = this.goalFocusY;
        this.curRadius = this.goalRadius;
        this.curPhi = this.goalPhi;
        this.curTarget.copy(this.goalTarget);
        this.curEffectiveRadius = this._computeSpringArmDist(this.curTarget, this.curTheta, this.curPhi, this.curRadius);
        this._applyCameraTransform();
      }
      return;
    }

    if (zone === 'feet') {
      this.mode = 'inspect';
      this.goalFocusY = 0.20;
      this.goalRadius = THREE.MathUtils.clamp(isMobile ? 1.50 : 1.08, this._minDist, this._maxDist);
      this.goalPhi = 1.46;
      this.goalTarget.set(ax, 0.20, az);
      if (instant) {
        this.curFocusY = this.goalFocusY;
        this.curRadius = this.goalRadius;
        this.curPhi = this.goalPhi;
        this.curTarget.copy(this.goalTarget);
        this.curEffectiveRadius = this._computeSpringArmDist(this.curTarget, this.curTheta, this.curPhi, this.curRadius);
        this._applyCameraTransform();
      }
      return;
    }

    if (zone === 'full') {
      const inRoom = this._env === 'bedroom' || this._env === 'office' || this._env === 'acervo';
      this.mode = 'follow';
      this.goalFocusY = 0.92;
      this.goalRadius = THREE.MathUtils.clamp(inRoom ? (isMobile ? 2.55 : 2.75) : (isMobile ? 2.95 : 3.08), this._minDist, this._maxDist);
      this.goalPhi = inRoom ? 1.32 : 1.44;
      this.goalTarget.set(ax, 0.92, az);
      if (instant) {
        this.curFocusY = this.goalFocusY;
        this.curRadius = this.goalRadius;
        this.curPhi = this.goalPhi;
        this.curTarget.copy(this.goalTarget);
        this.curEffectiveRadius = this._computeSpringArmDist(this.curTarget, this.curTheta, this.curPhi, this.curRadius);
        this._applyCameraTransform();
      }
      return;
    }

    this.goToPreset(zone, instant, avatarPos);
  }

  goToPreset(id, instant = false, anchor = null) {
    if (id === 'full' || id === 'upper' || id === 'feet') {
      this.focusAvatarZone(id, anchor, instant);
      return;
    }
    const preset = this.presets[id];
    if (!preset) return;
    this.activePreset = id;
    if (id === 'acervo') {
      this.mode = 'follow';
      this._applyPresetValues(preset, anchor, instant);
      this.goalFocusY = 0.96;
      if (instant) this.curFocusY = 0.96;
    } else {
      this.mode = 'stage';
      this._applyPresetValues(preset, null, instant);
    }
  }

  setMobileDrawerState(expanded, env = this._env) {
    const nextExp = Boolean(expanded);
    this._mobileDrawerExpanded = nextExp;
    if (env) this._env = env;
    const isMobile = (window.innerWidth || 1280) <= 768;
    // Shift optical center upward via setViewOffset (never moves camera or resets angle/zoom!)
    this._drawerOffsetGoal = isMobile && nextExp ? 0.145 : 0.0;
  }

  setEnvironmentBounds(env) {
    const key = ENV_BOUNDS[env] ? env : 'closet';
    this._env = key;
    const b = ENV_BOUNDS[key];
    this._roomBounds = { minX: b.minX, maxX: b.maxX, minY: b.minY, maxY: b.maxY, minZ: b.minZ, maxZ: b.maxZ };
    this._minDist = b.minDist;
    this._maxDist = b.maxDist;
    this.goalRadius = THREE.MathUtils.clamp(this.goalRadius, this._minDist, this._maxDist);
  }

  resize(width, height) {
    this._width = Math.max(1, width);
    this._height = Math.max(1, height);
    this._updateAdaptiveFov(this._width, this._height);
    const isMobile = this._width <= 768;
    this._drawerOffsetGoal = isMobile && this._mobileDrawerExpanded ? 0.145 : 0.0;
    this._lastAppliedOffsetPx = -1;
    this._applyViewOffset();
  }

  _applyViewOffset() {
    const w = this._width;
    const h = this._height;
    if (this._drawerOffsetCur < 0.001) {
      if (this._lastAppliedOffsetPx !== 0) {
        this._lastAppliedOffsetPx = 0;
        this.camera.clearViewOffset();
        this.camera.updateProjectionMatrix();
      }
      return;
    }
    const px = Math.round(h * this._drawerOffsetCur);
    if (px !== this._lastAppliedOffsetPx) {
      this._lastAppliedOffsetPx = px;
      this.camera.setViewOffset(w, h, 0, px, w, h);
    }
  }

  /**
   * Analytic Ray-AABB intersection from target along spherical direction (zero alloc).
   * Shortens camera distance smoothly before hitting room bounds without mutating goalRadius.
   */
  _computeSpringArmDist(target, theta, phi, desiredDist) {
    const sinPhi = Math.sin(phi);
    const dx = sinPhi * Math.sin(theta);
    const dy = Math.cos(phi);
    const dz = sinPhi * Math.cos(theta);
    const b = this._roomBounds;
    let maxT = desiredDist;

    const testAxis = (orig, dir, minB, maxB) => {
      if (dir > 1e-5) {
        const t = (maxB - orig) / dir;
        if (t < maxT) maxT = t;
      } else if (dir < -1e-5) {
        const t = (minB - orig) / dir;
        if (t < maxT) maxT = t;
      }
    };

    testAxis(target.x, dx, b.minX, b.maxX);
    testAxis(target.y, dy, b.minY, b.maxY);
    testAxis(target.z, dz, b.minZ, b.maxZ);

    return THREE.MathUtils.clamp(maxT, this._minDist, desiredDist);
  }

  _applyCameraTransform() {
    const sinPhi = Math.sin(this.curPhi);
    const dx = sinPhi * Math.sin(this.curTheta);
    const dy = Math.cos(this.curPhi);
    const dz = sinPhi * Math.cos(this.curTheta);

    this.camera.position.set(
      this.curTarget.x + dx * this.curEffectiveRadius,
      Math.max(this._roomBounds.minY, this.curTarget.y + dy * this.curEffectiveRadius),
      this.curTarget.z + dz * this.curEffectiveRadius,
    );
    this.camera.lookAt(this.curTarget);
  }

  getDebugInfo() {
    return {
      mode: this.mode,
      env: this._env,
      preset: this.activePreset,
      fov: Number(this.camera.fov.toFixed(1)),
      theta: Number(this.curTheta.toFixed(3)),
      phi: Number(this.curPhi.toFixed(3)),
      radius: Number(this.curRadius.toFixed(3)),
      effectiveRadius: Number(this.curEffectiveRadius.toFixed(3)),
      focusY: Number(this.curFocusY.toFixed(3)),
      drawerOffsetY: this._lastAppliedOffsetPx > 0 ? this._lastAppliedOffsetPx : 0,
      target: this.curTarget.toArray().map((n) => Number(n.toFixed(3))),
      pos: this.camera.position.toArray().map((n) => Number(n.toFixed(3))),
    };
  }

  update(dt, avatarPos = null) {
    const safeDt = Math.min(Math.max(dt || 0.016, 0.001), 0.05);

    // Track avatar target cleanly in follow & inspect modes (never drifts!)
    if ((this.mode === 'follow' || this.mode === 'inspect') && avatarPos) {
      this.goalTarget.set(avatarPos.x, this.goalFocusY, avatarPos.z);
    }

    const aTarget = 1 - Math.exp(-8.5 * safeDt);
    const aOrbit = 1 - Math.exp(-11.0 * safeDt);
    const aZoom = 1 - Math.exp(-10.0 * safeDt);
    const aFocus = 1 - Math.exp(-11.0 * safeDt);

    this.curTarget.lerp(this.goalTarget, aTarget);
    this.curFocusY += (this.goalFocusY - this.curFocusY) * aFocus;
    this.curTheta += (this.goalTheta - this.curTheta) * aOrbit;
    this.curPhi += (this.goalPhi - this.curPhi) * aOrbit;
    this.curRadius += (this.goalRadius - this.curRadius) * aZoom;

    // Spring-arm pull-in is fast; extend-out is smooth and gentle
    const armLimit = this._computeSpringArmDist(this.curTarget, this.curTheta, this.curPhi, this.curRadius);
    const armRate = armLimit < this.curEffectiveRadius ? 18.0 : 6.0;
    this.curEffectiveRadius += (armLimit - this.curEffectiveRadius) * (1 - Math.exp(-armRate * safeDt));

    // Smooth optical shift for mobile bottom drawer
    if (Math.abs(this._drawerOffsetGoal - this._drawerOffsetCur) > 0.0004) {
      this._drawerOffsetCur += (this._drawerOffsetGoal - this._drawerOffsetCur) * (1 - Math.exp(-9.0 * safeDt));
      if (Math.abs(this._drawerOffsetGoal - this._drawerOffsetCur) <= 0.0005) {
        this._drawerOffsetCur = this._drawerOffsetGoal;
      }
      this._applyViewOffset();
    }

    this._applyCameraTransform();
  }
}
