import * as THREE from 'three';

const QUALITY_KEY = 'darkavatar_gfx_quality';

const FULLSCREEN_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const BRIGHT_FRAG = /* glsl */ `
  precision mediump float;
  uniform sampler2D uTex;
  uniform float uThreshold;
  uniform float uKnee;
  varying vec2 vUv;
  void main() {
    vec3 c = texture2D(uTex, vUv).rgb;
    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float soft = clamp(lum - uThreshold + uKnee, 0.0, 2.0 * uKnee);
    soft = (soft * soft) / max(4.0 * uKnee, 1e-4);
    float contrib = max(soft, lum - uThreshold) / max(lum, 1e-4);
    gl_FragColor = vec4(c * max(0.0, contrib), 1.0);
  }
`;

const BLUR_FRAG = /* glsl */ `
  precision mediump float;
  uniform sampler2D uTex;
  uniform vec2 uDir;
  varying vec2 vUv;
  void main() {
    vec3 sum = texture2D(uTex, vUv).rgb * 0.227027;
    sum += texture2D(uTex, vUv + uDir * 1.384615).rgb * 0.316216;
    sum += texture2D(uTex, vUv - uDir * 1.384615).rgb * 0.316216;
    sum += texture2D(uTex, vUv + uDir * 3.230769).rgb * 0.070270;
    sum += texture2D(uTex, vUv - uDir * 3.230769).rgb * 0.070270;
    gl_FragColor = vec4(sum, 1.0);
  }
`;

const COMPOSITE_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uSceneTex;
  uniform sampler2D uDepthTex;
  uniform sampler2D uBloomTex;
  uniform vec2 uTexelSize;
  uniform float uNear;
  uniform float uFar;
  uniform float uExposure;
  uniform float uBloomStrength;
  uniform float uVignette;
  uniform float uSsaoStrength;
  uniform float uDofAmount;
  uniform float uFocusDist;
  varying vec2 vUv;

  float linearizeDepth(float d) {
    float z = d * 2.0 - 1.0;
    return (2.0 * uNear * uFar) / max(uFar + uNear - z * (uFar - uNear), 1e-4);
  }

  vec3 acesFilm(vec3 x) {
    const float a = 2.51;
    const float b = 0.03;
    const float c = 2.43;
    const float d = 0.59;
    const float e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
  }

  vec3 sampleFXAA(vec2 uv) {
    vec3 m = texture2D(uSceneTex, uv).rgb;
    float lM = dot(m, vec3(0.299, 0.587, 0.114));
    vec3 nw = texture2D(uSceneTex, uv + vec2(-1.0, -1.0) * uTexelSize).rgb;
    vec3 ne = texture2D(uSceneTex, uv + vec2( 1.0, -1.0) * uTexelSize).rgb;
    vec3 sw = texture2D(uSceneTex, uv + vec2(-1.0,  1.0) * uTexelSize).rgb;
    vec3 se = texture2D(uSceneTex, uv + vec2( 1.0,  1.0) * uTexelSize).rgb;
    float lNW = dot(nw, vec3(0.299, 0.587, 0.114));
    float lNE = dot(ne, vec3(0.299, 0.587, 0.114));
    float lSW = dot(sw, vec3(0.299, 0.587, 0.114));
    float lSE = dot(se, vec3(0.299, 0.587, 0.114));

    vec2 dir;
    dir.x = -((lNW + lNE) - (lSW + lSE));
    dir.y =  ((lNW + lSW) - (lNE + lSE));
    float dirReduce = max((lNW + lNE + lSW + lSE) * 0.03125, 0.0078125);
    float rcpMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
    dir = clamp(dir * rcpMin, vec2(-4.0), vec2(4.0)) * uTexelSize;

    vec3 rgbA = 0.5 * (
      texture2D(uSceneTex, uv + dir * (1.0 / 3.0 - 0.5)).rgb +
      texture2D(uSceneTex, uv + dir * (2.0 / 3.0 - 0.5)).rgb
    );
    vec3 rgbB = rgbA * 0.5 + 0.25 * (
      texture2D(uSceneTex, uv + dir * -0.5).rgb +
      texture2D(uSceneTex, uv + dir *  0.5).rgb
    );
    float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
    float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
    float lB = dot(rgbB, vec3(0.299, 0.587, 0.114));
    return (lB < lMin || lB > lMax) ? rgbA : rgbB;
  }

  void main() {
    vec3 col = sampleFXAA(vUv);
    float centerDepth = linearizeDepth(texture2D(uDepthTex, vUv).r);

    // Smart Bokeh DoF — COMPLETELY skipped in Full Body mode (uDofAmount == 0)
    if (uDofAmount > 0.01) {
      float coc = clamp((abs(centerDepth - uFocusDist) - 0.22) * 0.52, 0.0, 1.0) * uDofAmount;
      if (coc > 0.02) {
        vec2 rad = uTexelSize * (coc * 5.2);
        vec3 acc = col;
        float wsum = 1.0;
        const vec2 taps[8] = vec2[8](
          vec2( 0.92,  0.38), vec2(-0.92, -0.38),
          vec2(-0.38,  0.92), vec2( 0.38, -0.92),
          vec2( 0.65, -0.65), vec2(-0.65,  0.65),
          vec2( 0.20,  0.48), vec2(-0.48, -0.20)
        );
        for (int i = 0; i < 8; i++) {
          vec2 suv = vUv + taps[i] * rad;
          float sd = linearizeDepth(texture2D(uDepthTex, suv).r);
          float scoc = clamp((abs(sd - uFocusDist) - 0.18) * 0.55, 0.0, 1.0);
          float w = mix(0.25, 1.0, scoc);
          acc += texture2D(uSceneTex, suv).rgb * w;
          wsum += w;
        }
        col = acc / wsum;
      }
    }

    // Ultra-light bilateral Mini-SSAO (ONLY in High / Desktop-Auto mode)
    if (uSsaoStrength > 0.005 && centerDepth < 16.0) {
      float occ = 0.0;
      float r = clamp(2.2 / max(centerDepth, 0.6), 1.5, 5.5);
      const vec2 aoTaps[6] = vec2[6](
        vec2( 1.0,  0.0), vec2(-0.5,  0.866), vec2(-0.5, -0.866),
        vec2( 0.0,  1.8), vec2(-1.56, -0.9), vec2( 1.56, -0.9)
      );
      for (int i = 0; i < 6; i++) {
        float sd = linearizeDepth(texture2D(uDepthTex, vUv + aoTaps[i] * uTexelSize * r).r);
        float diff = centerDepth - sd;
        if (diff > 0.015 && diff < 0.42) {
          occ += (1.0 - diff / 0.42);
        }
      }
      float ao = 1.0 - clamp((occ / 6.0) * uSsaoStrength * 2.2, 0.0, 0.36);
      col *= ao;
    }

    // Subtle Bloom
    if (uBloomStrength > 0.002) {
      col += texture2D(uBloomTex, vUv).rgb * uBloomStrength;
    }

    // ACES Filmic Tone Mapping (single pass, no double-tonemap!)
    // Matches Three.js ACESFilmicToneMapping exposure scale (divide by 0.6)
    col = acesFilm(col * (uExposure * 0.88));

    // Subtle editorial color grading (rich deep blacks + gentle contrast)
    float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = mix(vec3(luma), col, 1.03);

    // Gentle focus vignette around avatar
    vec2 vigUv = (vUv - 0.5) * vec2(1.05, 1.0);
    float vig = 1.0 - smoothstep(0.44, 1.06, length(vigUv)) * uVignette;
    col *= vig;

    // Accurate IEC 61966-2-1 Linear -> sRGB (preserves rich deep blacks!)
    vec3 lo = col * 12.92;
    vec3 hi = 1.055 * pow(max(col, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
    col = mix(lo, hi, step(vec3(0.0031308), col));
    gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  }
`;

/**
 * Lightweight single-pipeline WebGL2 post-processing optimized for 60 FPS mobile & crisp desktop:
 * - HalfFloat HDR render target + DepthTexture (graceful direct-render fallback if unsupported)
 * - 1/4-res separable 5-tap Bloom (subtle highlights on silver, windows, skylight)
 * - Composite pass: FXAA + Smart Face-only DoF + High-only Mini-SSAO + ACES Filmic + subtle vignette
 * - Automatic FPS watchdog in 'auto' mode drops SSAO/bloom before frames stall
 */
export class PostProcessPipeline {
  constructor(renderer) {
    this.renderer = renderer;
    this.isMobile = window.innerWidth <= 768 || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    this.qualityMode = this._loadQualityMode();
    this.supported = this._checkSupport();
    this.enabled = this.supported && this.qualityMode !== 'off';

    this.bloomEnabled = true;
    this.ssaoEnabled = false;
    this.dofEnabled = true;
    this.dofAmount = 0.0;
    this.focusDist = 1.1;

    this._emaDt = 1 / 60;
    this._lowFpsTimer = 0;
    this._degradeLevel = 0;
    this._headTmp = new THREE.Vector3();

    this._width = window.innerWidth;
    this._height = window.innerHeight;
    this._dpr = Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.5 : 2.0);

    if (this.supported) {
      this._initPasses();
      this._applyQualityProfile();
    }
    this._syncBodyClass();
  }

  _loadQualityMode() {
    try {
      const m = localStorage.getItem(QUALITY_KEY);
      if (m === 'max' || m === 'high' || m === 'low' || m === 'auto') return m;
      if (m === 'balanced') return 'high';
      if (m === 'off') return 'low';
    } catch {}
    return 'auto';
  }

  _saveQualityMode() {
    try { localStorage.setItem(QUALITY_KEY, this.qualityMode); } catch {}
  }

  _checkSupport() {
    try {
      const gl = this.renderer?.getContext?.();
      if (!gl || !this.renderer.capabilities.isWebGL2) return false;
      const extColorBuf = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
      return Boolean(extColorBuf);
    } catch {
      return false;
    }
  }

  _initPasses() {
    // Fullscreen triangle (faster than quad, zero diagonal seam)
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    this._triGeo = geo;

    this._orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this._quadScene = new THREE.Scene();

    this._brightMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: BRIGHT_FRAG,
      uniforms: {
        uTex: { value: null },
        uThreshold: { value: 1.24 },
        uKnee: { value: 0.45 },
      },
      depthTest: false,
      depthWrite: false,
    });

    this._blurMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: BLUR_FRAG,
      uniforms: {
        uTex: { value: null },
        uDir: { value: new THREE.Vector2(1, 0) },
      },
      depthTest: false,
      depthWrite: false,
    });

    this._compMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: COMPOSITE_FRAG,
      uniforms: {
        uSceneTex: { value: null },
        uDepthTex: { value: null },
        uBloomTex: { value: null },
        uTexelSize: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
        uNear: { value: 0.08 },
        uFar: { value: 40.0 },
        uExposure: { value: 1.04 },
        uBloomStrength: { value: 0.11 },
        uVignette: { value: 0.16 },
        uSsaoStrength: { value: 0.0 },
        uDofAmount: { value: 0.0 },
        uFocusDist: { value: 1.1 },
      },
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });

    this._quadMesh = new THREE.Mesh(this._triGeo, this._compMat);
    this._quadMesh.frustumCulled = false;
    this._quadScene.add(this._quadMesh);

    this._createTargets();
  }

  _createTargets() {
    this._hdrRT?.dispose();
    this._bloomA?.dispose();
    this._bloomB?.dispose();

    const rw = Math.max(16, Math.round(this._width * this._dpr));
    const rh = Math.max(16, Math.round(this._height * this._dpr));
    const bw = Math.max(8, rw >> 2);
    const bh = Math.max(8, rh >> 2);

    const depthTex = new THREE.DepthTexture(rw, rh);
    depthTex.type = THREE.UnsignedIntType;
    depthTex.minFilter = THREE.NearestFilter;
    depthTex.magFilter = THREE.NearestFilter;

    this._hdrRT = new THREE.WebGLRenderTarget(rw, rh, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
      depthTexture: depthTex,
    });

    this._bloomA = new THREE.WebGLRenderTarget(bw, bh, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
    });

    this._bloomB = new THREE.WebGLRenderTarget(bw, bh, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
    });

    this._compMat.uniforms.uTexelSize.value.set(1 / rw, 1 / rh);
    this._bw = bw;
    this._bh = bh;
  }

  getResolvedTier() {
    if (!this.supported || this.qualityMode === 'low') return 'low';
    if (this.qualityMode === 'max') return 'max';
    if (this.qualityMode === 'high') return 'high';
    // 'auto'
    if (this.isMobile) return this._degradeLevel >= 1 ? 'low' : 'high';
    if (this._degradeLevel >= 2) return 'low';
    if (this._degradeLevel === 1) return 'high';
    return 'max';
  }

  _applyQualityProfile() {
    this.isMobile = window.innerWidth <= 768 || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    const tier = this.getResolvedTier();

    if (!this.supported || tier === 'low') {
      this.enabled = false;
      this.bloomEnabled = false;
      this.ssaoEnabled = false;
      this.dofEnabled = false;
      this._dpr = Math.min(window.devicePixelRatio || 1, 1.25);
    } else if (tier === 'max') {
      this.enabled = true;
      this.bloomEnabled = true;
      this.ssaoEnabled = true;
      this.dofEnabled = true;
      this._dpr = Math.min(window.devicePixelRatio || 1, 2.0);
    } else {
      // 'high' (mobile default in 'auto'): Bloom + FXAA + Face-only DoF, SSAO off for stable 60 FPS
      this.enabled = true;
      this.bloomEnabled = true;
      this.ssaoEnabled = false;
      this.dofEnabled = true;
      this._dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    }

    this.renderer.setPixelRatio(this._dpr);
    if (this.supported) {
      this._createTargets();
      this._compMat.uniforms.uSsaoStrength.value = this.ssaoEnabled ? 0.22 : 0.0;
      this._compMat.uniforms.uBloomStrength.value = this.bloomEnabled ? 0.11 : 0.0;
    }
    this._syncBodyClass();
  }

  _syncBodyClass() {
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.toggle('has-webgl-post', Boolean(this.enabled));
    }
  }

  setQuality(mode) {
    const mapped = mode === 'balanced' ? 'high' : mode === 'off' ? 'low' : mode;
    const valid = mapped === 'max' || mapped === 'high' || mapped === 'low' ? mapped : 'auto';
    this.qualityMode = valid;
    this._degradeLevel = 0;
    this._lowFpsTimer = 0;
    this._saveQualityMode();
    this._applyQualityProfile();
    this.renderer.setSize(this._width, this._height, false);
    return this.qualityMode;
  }

  resize(width, height) {
    this._width = Math.max(16, width);
    this._height = Math.max(16, height);
    this._applyQualityProfile();
    this.renderer.setSize(this._width, this._height, false);
  }

  /**
   * Smart Depth-of-Field controller + automatic mobile FPS watchdog.
   * Full body shots ALWAYS have uDofAmount = 0.0 (sharp clothes, zero DoF GPU cost).
   */
  updateDofState(dt, camera, headWorldPos, activePreset) {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.1);
    this._emaDt += (safeDt - this._emaDt) * 0.08;

    // Watchdog in 'auto' mode (ignores very slow software headless frames < 12 FPS)
    const fps = 1.0 / this._emaDt;
    if (this.qualityMode === 'auto' && this.enabled && fps > 12 && fps < 38) {
      this._lowFpsTimer += safeDt;
      if (this._lowFpsTimer > 3.0 && this._degradeLevel < 2) {
        this._degradeLevel += 1;
        this._lowFpsTimer = 0;
        this._applyQualityProfile();
      }
    } else {
      this._lowFpsTimer = Math.max(0, this._lowFpsTimer - safeDt * 0.5);
    }

    if (!this.dofEnabled || !camera || !headWorldPos) {
      this.dofAmount = 0;
      return;
    }

    this._headTmp.copy(headWorldPos);
    const dist = camera.position.distanceTo(this._headTmp);
    let target = 0.0;
    if (activePreset === 'upper' || dist < 1.48) {
      const t = THREE.MathUtils.clamp((1.55 - dist) / 0.52, 0.0, 1.0);
      target = t * t * (3 - 2 * t) * 0.85;
      if (activePreset === 'upper') target = Math.max(target, 0.72);
    }
    this.dofAmount += (target - this.dofAmount) * (1 - Math.exp(-7.5 * safeDt));
    if (this.dofAmount < 0.008) this.dofAmount = 0.0;
    this.focusDist = dist;
  }

  render(scene, camera) {
    if (!this.enabled || !this._hdrRT) {
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.render(scene, camera);
      return;
    }

    // Render scene linearly into HDR Float/HalfFloat target (composite applies ACES once!)
    const prevTM = this.renderer.toneMapping;
    const exposure = this.renderer.toneMappingExposure || 1.04;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.setRenderTarget(this._hdrRT);
    this.renderer.clear();
    this.renderer.render(scene, camera);

    // 1/4-res separable Bloom passes
    if (this.bloomEnabled) {
      this._quadMesh.material = this._brightMat;
      this._brightMat.uniforms.uTex.value = this._hdrRT.texture;
      this.renderer.setRenderTarget(this._bloomA);
      this.renderer.render(this._quadScene, this._orthoCam);

      this._quadMesh.material = this._blurMat;
      this._blurMat.uniforms.uTex.value = this._bloomA.texture;
      this._blurMat.uniforms.uDir.value.set(1.0 / this._bw, 0.0);
      this.renderer.setRenderTarget(this._bloomB);
      this.renderer.render(this._quadScene, this._orthoCam);

      this._blurMat.uniforms.uTex.value = this._bloomB.texture;
      this._blurMat.uniforms.uDir.value.set(0.0, 1.0 / this._bh);
      this.renderer.setRenderTarget(this._bloomA);
      this.renderer.render(this._quadScene, this._orthoCam);
    }

    // Single Composite Pass -> Screen
    this.renderer.setRenderTarget(null);
    this._quadMesh.material = this._compMat;
    const u = this._compMat.uniforms;
    u.uSceneTex.value = this._hdrRT.texture;
    u.uDepthTex.value = this._hdrRT.depthTexture;
    u.uBloomTex.value = this._bloomA.texture;
    u.uNear.value = camera.near;
    u.uFar.value = camera.far;
    u.uExposure.value = exposure;
    u.uDofAmount.value = this.dofAmount;
    u.uFocusDist.value = this.focusDist;
    u.uBloomStrength.value = this.bloomEnabled ? 0.11 : 0.0;
    u.uSsaoStrength.value = this.ssaoEnabled ? 0.22 : 0.0;
    this.renderer.render(this._quadScene, this._orthoCam);

    this.renderer.toneMapping = prevTM;
  }

  getDebugInfo() {
    return {
      supported: this.supported,
      enabled: this.enabled,
      qualityMode: this.qualityMode,
      resolvedTier: this.getResolvedTier(),
      isMobile: this.isMobile,
      bloomEnabled: this.bloomEnabled,
      ssaoEnabled: this.ssaoEnabled,
      dofEnabled: this.dofEnabled,
      dofAmount: Number(this.dofAmount.toFixed(3)),
      focusDist: Number(this.focusDist.toFixed(3)),
      degradeLevel: this._degradeLevel,
      dpr: this._dpr,
      fpsEst: Math.round(1.0 / Math.max(this._emaDt, 1e-4)),
    };
  }

  dispose() {
    this._hdrRT?.dispose();
    this._bloomA?.dispose();
    this._bloomB?.dispose();
    this._triGeo?.dispose();
    this._brightMat?.dispose();
    this._blurMat?.dispose();
    this._compMat?.dispose();
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.remove('has-webgl-post');
    }
  }
}
