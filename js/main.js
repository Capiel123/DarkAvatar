import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

import { StageManager } from './scene/StageManager.js';
import { CameraController } from './scene/CameraController.js';
import { AvatarManager } from './avatar/AvatarManager.js';
import { AnimationManager } from './avatar/AnimationManager.js';
import { ThumbnailRenderer } from './closet/ThumbnailRenderer.js';
import { UIController } from './ui/UIController.js';

function registerPWA() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js', { scope: './' }).catch((err) => {
        console.warn('[DarkAvatar] Service worker registration skipped:', err);
      });
    });
  }

  const installBtn = document.getElementById('install-pwa-btn');
  let deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    if (installBtn) installBtn.hidden = false;
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    if (installBtn) installBtn.hidden = true;
  });
  installBtn?.addEventListener('click', async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    try {
      await deferredPrompt.userChoice;
    } finally {
      deferredPrompt = null;
      installBtn.hidden = true;
    }
  });
}

async function boot() {
  registerPWA();

  const canvas = document.getElementById('scene-canvas');
  const stage = new StageManager(canvas);

  const res = await fetch('./config/avatar-config.json');
  if (!res.ok) throw new Error('Falha ao carregar avatar-config.json');
  const config = await res.json();

  const camCtrl = new CameraController(canvas, config.cameraPresets);

  // Shared GLTFLoader + DRACOLoader (local vendored decoder)
  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath(config.dracoDecoderPath);
  const gltfLoader = new GLTFLoader();
  gltfLoader.setDRACOLoader(dracoLoader);

  let ui;
  let animMgr = null;

  const avatar = new AvatarManager(stage.scene, gltfLoader, config, ({ beltMorph }) => {
    ui?.updateBeltStatus(beltMorph);
  });

  ui = new UIController(config, {
    onSelectCamera: (id) => camCtrl.goToPreset(id),
    onToggleItem: async (id) => {
      await avatar.toggleItem(id);
      ui.syncEquipped(avatar.equippedIds);
    },
    onSelectHair: async (hairId) => {
      await avatar.setHairOption(hairId);
    },
    onToggleBeard: (isOn) => {
      avatar.setBeardEnabled(isOn);
    },
    onChangeMorph: (key, val) => {
      avatar.setBodyMorph(key, val);
    },
    onResetMorphs: () => {
      avatar.resetBodyMorphs();
    },
  });

  ui.setProgress(22, 'Carregando corpo base e esqueleto...');
  const baseInfo = await avatar.loadBase();
  ui.renderBodyMorphSliders(baseInfo.bodyMorphs);

  animMgr = new AnimationManager(baseInfo.root, baseInfo.skeleton);
  const defaultAnim = config.animations.clips.find((c) => c.id === config.animations.default) || config.animations.clips[0];
  if (defaultAnim) {
    ui.setProgress(42, 'Carregando animação Mixamo Idle...');
    const idleGltf = await gltfLoader.loadAsync(defaultAnim.path);
    const ok = animMgr.registerGLTFClip(defaultAnim.id, idleGltf, defaultAnim.loop !== false);
    if (ok) {
      animMgr.play(defaultAnim.id, 0);
      ui.setAnimStatus(`${defaultAnim.label} ativo`);
    } else {
      ui.setAnimStatus('Idle indisponível');
    }
  }

  const defaults = config.items.filter((i) => i.defaultEquipped);
  for (let i = 0; i < defaults.length; i++) {
    const it = defaults[i];
    ui.setProgress(52 + Math.round(((i + 1) / defaults.length) * 32), `Equipando ${it.name}...`);
    await avatar.equipItem(it.id, true);
  }
  ui.syncEquipped(avatar.equippedIds);
  ui.updateBeltStatus(avatar.currentBeltMorph);

  ui.setProgress(96, 'Preparando miniaturas 3D...');

  const onResize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    stage.resize(w, h);
    camCtrl.resize(w, h);
  };
  window.addEventListener('resize', onResize);
  onResize();

  const debugHandle = {
    ready: true,
    thumbnailsDone: false,
    hairThumbnailsDone: false,
    config,
    getState: () => ({
      mode: ui.activeMode,
      activeCategory: ui.activeCategoryId,
      avatar: avatar.getDebugInfo(),
      animation: animMgr ? animMgr.getDebugInfo() : null,
      thumbnails: Array.from(ui.thumbUrls.keys()),
      hairThumbnails: Array.from(ui.hairThumbUrls.keys()),
      camera: {
        pos: camCtrl.camera.position.toArray().map((n) => Number(n.toFixed(3))),
        target: camCtrl.controls.target.toArray().map((n) => Number(n.toFixed(3))),
        preset: camCtrl.activePreset,
      },
      renderInfo: {
        calls: stage.renderer.info.render.calls,
        triangles: stage.renderer.info.render.triangles,
        geometries: stage.renderer.info.memory.geometries,
        textures: stage.renderer.info.memory.textures,
      },
    }),
    setMode: (m) => ui.setMode(m),
    setBodyMorph: (k, v) => {
      avatar.setBodyMorph(k, v);
      const s = ui.sliderInputs.get(k);
      if (s) {
        s.input.value = String(v);
        s.valEl.textContent = `${Math.round(v * 100)}%`;
      }
    },
    setHair: async (id) => {
      ui.setActiveHair(id);
      await avatar.setHairOption(id);
    },
    toggleItem: async (id) => {
      const resToggle = await avatar.toggleItem(id);
      ui.syncEquipped(avatar.equippedIds);
      return resToggle;
    },
    setCamera: (id, instant = false) => {
      ui.setActiveCameraPill(id);
      camCtrl.goToPreset(id, instant);
    },
  };
  window.__DARKAVATAR_APP__ = debugHandle;
  window.__NOIR_APP__ = debugHandle;

  const startTime = performance.now();
  let lastTime = startTime;
  const loop = (now) => {
    requestAnimationFrame(loop);
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    const elapsed = (now - startTime) / 1000;
    animMgr?.update(dt);
    avatar.update(dt);
    camCtrl.update(dt);
    stage.update(elapsed);
    stage.render(camCtrl.camera);
  };
  requestAnimationFrame(loop);

  ui.setProgress(100, 'Pronto.');
  ui.hideLoading();

  // Generate "Fits"-style isolated 3D thumbnails for garments & hair styles in background
  const thumbRenderer = new ThumbnailRenderer(gltfLoader, 256);
  (async () => {
    for (const item of config.items) {
      try {
        const dataUrl = await thumbRenderer.renderItem(item);
        ui.setItemThumbnail(item.id, dataUrl);
      } catch (err) {
        console.warn(`[Thumbnail] Failed for ${item.id}:`, err);
      }
    }
    debugHandle.thumbnailsDone = true;

    for (const hOpt of config.hairOptions) {
      try {
        const dataUrl = await thumbRenderer.renderHairOption(hOpt, config.base.path);
        ui.setHairThumbnail(hOpt.id, dataUrl);
      } catch (err) {
        console.warn(`[HairThumbnail] Failed for ${hOpt.id}:`, err);
      }
    }
    debugHandle.hairThumbnailsDone = true;
    thumbRenderer.dispose();
  })();
}

boot().catch((err) => {
  console.error('[DarkAvatar] Fatal boot error:', err);
  const ov = document.getElementById('loading-overlay');
  const lt = document.getElementById('loading-text');
  const toast = document.getElementById('error-toast');
  if (lt) lt.textContent = 'Erro ao iniciar o palco 3D.';
  if (toast) {
    toast.textContent = String(err?.message || err);
    toast.hidden = false;
  }
  if (ov) ov.classList.remove('is-done');
});
