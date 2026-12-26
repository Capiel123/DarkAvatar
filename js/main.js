import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

import { ACERVO_POSITIONS } from './scene/AcervoScene.js';
import { StageManager } from './scene/StageManager.js';
import { CameraController } from './scene/CameraController.js';
import { AvatarManager } from './avatar/AvatarManager.js';
import { AnimationManager } from './avatar/AnimationManager.js';
import { ThumbnailRenderer } from './closet/ThumbnailRenderer.js';
import { UIController } from './ui/UIController.js';
import { AvatarLifeManager } from './life/AvatarLifeManager.js';
import { WeatherSyncManager } from './env/WeatherSyncManager.js';

const UPDATE_LOG_KEY = 'darkavatar_update_log';

function appendUpdateLog(version, eventText) {
  try {
    const raw = localStorage.getItem(UPDATE_LOG_KEY);
    const list = raw ? JSON.parse(raw) : [];
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');
    list.unshift({ time: `${hh}:${mm}:${ss}`, version: version || '?', event: eventText });
    const trimmed = list.slice(0, 8);
    localStorage.setItem(UPDATE_LOG_KEY, JSON.stringify(trimmed));
    return trimmed;
  } catch {
    return [];
  }
}

function getUpdateLog() {
  try {
    const raw = localStorage.getItem(UPDATE_LOG_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function withVersion(path, verTag) {
  if (!path || !verTag) return path;
  const sep = path.includes('?') ? '&' : '?';
  return `${path}${sep}v=${verTag}`;
}

function registerPWA(onLogEvent = () => {}) {
  if ('serviceWorker' in navigator) {
    const hadController = Boolean(navigator.serviceWorker.controller);
    let reloading = false;

    navigator.serviceWorker.addEventListener('message', (event) => {
      if (event.data?.type === 'SW_UPDATED') {
        onLogEvent(`SW atualizado (${event.data.cache})`);
      }
    });

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloading) return;
      reloading = true;
      onLogEvent('Nova versão detectada — recarregando');
      window.location.reload();
    });

    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' })
        .then((reg) => {
          reg.update().catch(() => {});
          document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') {
              reg.update().catch(() => {});
            }
          });
        })
        .catch((err) => {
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
  let appVersion = 'V3.2';
  let ui;
  const logUpdate = (eventText) => {
    const list = appendUpdateLog(appVersion, eventText);
    ui?.setUpdateLog(list, appVersion);
  };

  registerPWA(logUpdate);

  const canvas = document.getElementById('scene-canvas');
  const stage = new StageManager(canvas);

  const res = await fetch('./config/avatar-config.json', { cache: 'no-store' });
  if (!res.ok) throw new Error('Falha ao carregar avatar-config.json');
  const config = await res.json();
  appVersion = config.version || appVersion;
  const verTag = encodeURIComponent(appVersion);

  // Bust HTTP cache on all GLB & animation URLs automatically per app version
  if (config.base?.path) config.base.path = withVersion(config.base.path, verTag);
  for (const it of config.items || []) {
    if (it.path) it.path = withVersion(it.path, verTag);
  }
  for (const h of config.hairOptions || []) {
    if (h.path) h.path = withVersion(h.path, verTag);
  }
  for (const c of config.animations?.clips || []) {
    if (c.path) c.path = withVersion(c.path, verTag);
  }

  const camCtrl = new CameraController(canvas, config.cameraPresets);

  // Shared GLTFLoader + DRACOLoader (local vendored decoder)
  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath(config.dracoDecoderPath);
  const gltfLoader = new GLTFLoader();
  gltfLoader.setDRACOLoader(dracoLoader);
  stage.acervo.gltfLoader = gltfLoader;

  let animMgr = null;
  let walkTarget = null;
  let walkArrive = null;
  let walkInPlace = false;
  let walkSpeed = 1.08;
  let walkBaseScale = 0.82;
  let walkMoveBlend = 0;
  const R_WALK = 2.45;
  let prevYaw = 0;
  let prevVel = new THREE.Vector3();
  let bmIdleEnabled = true;
  try {
    const savedBm = localStorage.getItem('darkavatar_blackmirror_idle');
    if (savedBm !== null) bmIdleEnabled = savedBm === 'true';
  } catch {}
  let lastInteractionAt = performance.now();
  let knockPhase = 'none'; // 'none' | 'turn' | 'play'
  let knockTimer = 0;
  let knockTurnStartYaw = 0;
  let knockRipple1Done = false;
  let knockRipple2Done = false;
  let camShakeAmp = 0;
  const camShakeOffset = new THREE.Vector3();
  const resetInactivity = () => { lastInteractionAt = performance.now(); };
  window.addEventListener('pointerdown', resetInactivity, { passive: true });
  window.addEventListener('wheel', resetInactivity, { passive: true });
  window.addEventListener('keydown', resetInactivity, { passive: true });

  const avatar = new AvatarManager(stage.scene, gltfLoader, config, ({ beltMorph }) => {
    ui?.updateBeltStatus(beltMorph);
  });

  let currentEnv = 'closet';

  const life = new AvatarLifeManager({
    onChange: (snap) => ui?.updateLifeStats(snap),
    onDialog: (text, moodTag, ttlMs) => ui?.showDialog(text, moodTag, ttlMs),
  });

  const getOutfitSummary = () => ({
    equippedIds: Array.from(avatar.equippedIds),
    itemsConfig: config.items || [],
    hairId: avatar.hairOptionId,
  });

  const cancelKnock = () => {
    avatar?.cancelDrinking?.();
    knockPhase = 'none';
    knockTimer = 0;
    knockRipple1Done = false;
    knockRipple2Done = false;
  };

  const startKnockSequence = () => {
    if (!animMgr || avatar.isSleeping || !animMgr.actions?.has('knock')) return;
    walkTarget = null;
    walkInPlace = false;
    walkMoveBlend = 0;
    stage.hideWalkMarker();
    knockPhase = 'turn';
    knockTimer = 0;
    knockTurnStartYaw = avatar.root.rotation.y;
    knockRipple1Done = false;
    knockRipple2Done = false;
    ui?.setAnimStatus('Observando...');
  };

  const setAnimState = (mode, statusText) => {
    if (!animMgr) return;
    if (mode === 'walk') {
      animMgr.play('walk', 0.30);
      ui?.setAnimStatus(statusText || 'Caminhando');
    } else {
      animMgr.play('idle', 0.30);
      ui?.setAnimStatus(statusText || 'Mixamo Idle ativo');
    }
    const dist = Math.hypot(avatar.root.position.x, avatar.root.position.z);
    ui?.setWalkUIState(mode === 'walk', dist > 0.35);
  };

  const applyEnvironment = (env) => {
    const next = env === 'bedroom' || env === 'acervo' ? env : 'closet';
    currentEnv = next;
    walkTarget = null;
    walkArrive = null;
    walkInPlace = false;
    walkMoveBlend = 0;
    cancelKnock();
    stage.hideWalkMarker();
    resetInactivity();

    ui?.setActiveEnvironment(next);
    stage.setEnvironment(next, life.state.isSleeping);
    camCtrl.setEnvironmentBounds(next);

    if (next === 'acervo') {
      const a = stage.acervo;
      a.init({ items: config.items || [], getThumb: (id) => ui?.thumbUrls?.get(id) });
      a.buildStatue(avatar.baseGroup);
      avatar.setSleeping(false);
      avatar.sleepBlend = 0;
      avatar.root.rotation.set(0, 0.2, 0);
      avatar.root.position.set(ACERVO_POSITIONS.spawn.x, avatar.currentHeightBoost, ACERVO_POSITIONS.spawn.z);
      ui?.setActiveAcervoShortcut(null);
      camCtrl.goToPreset('acervo', true, new THREE.Vector3(0, 0, 0));
      setAnimState('idle', 'No Acervo');
      life.onEnterAcervo?.();
    } else if (next === 'bedroom') {
      ui?.setActiveCameraPill('room');
      camCtrl.goToPreset('room', false, new THREE.Vector3(0, 0, 0));
      if (life.state.isSleeping) {
        avatar.setSleeping(true, stage.bedroom.sleepPose.position, stage.bedroom.bedAnchor);
        setAnimState('idle', 'Dormindo');
      } else {
        avatar.setSleeping(false, stage.bedroom.sleepPose.position, stage.bedroom.bedAnchor);
        avatar.sleepBlend = 0;
        avatar.root.rotation.set(0, -0.34, 0);
        avatar.root.position.set(0.45, avatar.currentHeightBoost, -0.35);
        setAnimState('idle', 'No Quarto');
      }
      stage.followTarget(avatar.root.position);
    } else {
      avatar.setSleeping(false);
      avatar.sleepBlend = 0;
      avatar.root.rotation.set(0, 0, 0);
      avatar.root.position.set(0, avatar.currentHeightBoost, 0);
      stage.followTarget(avatar.root.position);
      ui?.setActiveCameraPill('full');
      camCtrl.goToPreset('full', false, avatar.root.position);
      setAnimState('idle', 'Mixamo Idle ativo');
    }
  };

  const setSleepState = (sleeping) => {
    const next = Boolean(sleeping);
    if (next && currentEnv !== 'bedroom') {
      applyEnvironment('bedroom');
    }
    walkTarget = null;
    walkInPlace = false;
    walkMoveBlend = 0;
    cancelKnock();
    stage.hideWalkMarker();
    resetInactivity();

    life.setSleeping(next);
    stage.setSleepDimming(next);
    avatar.setSleeping(next, stage.bedroom.sleepPose.position, stage.bedroom.bedAnchor);
    setAnimState('idle', next ? 'Dormindo' : 'No Quarto');
    if (next) {
      ui?.setActiveCameraPill('room');
      camCtrl.goToPreset('room', false, new THREE.Vector3(0, 0, 0));
    }
  };

  const recenterAvatar = () => {
    if (currentEnv === 'bedroom') {
      setSleepState(false);
      avatar.root.position.set(0.45, avatar.currentHeightBoost, -0.35);
      avatar.root.rotation.set(0, -0.34, 0);
      stage.followTarget(avatar.root.position);
      ui?.setActiveCameraPill('room');
      camCtrl.goToPreset('room', false, new THREE.Vector3(0, 0, 0));
      return;
    }
    walkTarget = null;
    walkInPlace = false;
    walkMoveBlend = 0;
    cancelKnock();
    stage.hideWalkMarker();
    const dx = -avatar.root.position.x;
    const dz = -avatar.root.position.z;
    avatar.root.position.set(0, 0, 0);
    avatar.root.rotation.y = 0;
    camCtrl.followDelta(dx, dz);
    stage.followTarget(avatar.root.position);
    camCtrl.goToPreset(camCtrl.activePreset, false, avatar.root.position);
    setAnimState('idle');
  };

  const climate = new WeatherSyncManager();
  let climateFirstSync = true;
  const applyClimate = (snap, meta = {}) => {
    if (!snap) return;
    if (snap.mode === 'auto') {
      stage.setBedroomTimeOfDay(snap.timeOfDay);
      stage.bedroom.setRainEnabled(Boolean(snap.isRaining));
      stage.setBedroomWeather({ isRaining: snap.isRaining, isCloudy: snap.isCloudy });
      ui?.setTimeOfDayState(snap.timeOfDay, true);
      ui?.setRainState(snap.isRaining);
    }
    ui?.setClimateInfo(snap);
    if (meta.synced && climateFirstSync && snap.weather) {
      climateFirstSync = false;
      if (currentEnv === 'bedroom') life.onClimateSynced(snap);
    }
  };

  const performDrink = (drinkId = 'agua') => {
    if (life.state.isSleeping || avatar.isSleeping) setSleepState(false);
    if (currentEnv !== 'bedroom') applyEnvironment('bedroom');
    walkTarget = null;
    walkArrive = null;
    walkInPlace = false;
    walkMoveBlend = 0;
    cancelKnock();
    stage.hideWalkMarker();
    resetInactivity();
    setAnimState('idle', 'Bebendo...');
    stage.bedroom?.triggerFridgeOpen(2.8);
    life.drink(drinkId, climate.getSnapshot());
    avatar.startDrinking(drinkId, () => setAnimState('idle', 'No Quarto'));
    ui?.setAnimStatus('Bebendo...');
  };

  const walkTo = (x, z, onArrive = null) => {
    let tx;
    let tz;
    walkArrive = onArrive;
    if (currentEnv === 'acervo') {
      const c = stage.acervo.clampWalkPoint(x, z);
      tx = c.x;
      tz = c.z;
    } else if (currentEnv === 'bedroom') {
      if (avatar.isSleeping) setSleepState(false);
      const c = stage.bedroom.clampWalkPoint(x, z);
      tx = c.x;
      tz = c.z;
    } else {
      const maxR = onArrive ? 5.2 : R_WALK;
      const r = Math.hypot(x, z);
      const scale = r > maxR ? maxR / r : 1;
      tx = x * scale;
      tz = z * scale;
    }
    cancelKnock();
    walkInPlace = false;
    walkTarget = new THREE.Vector3(tx, 0, tz);
    stage.showWalkMarker(tx, tz);
    ui?.fadeWalkHint();
    setAnimState('walk', 'Caminhando...');
  };

  const fadeEl = document.getElementById('fade-overlay');
  let transitioning = false;
  const transitionTo = (env) => {
    if (transitioning || currentEnv === env) return;
    transitioning = true;
    fadeEl?.classList.add('is-on');
    setTimeout(() => {
      applyEnvironment(env);
      setTimeout(() => {
        fadeEl?.classList.remove('is-on');
        transitioning = false;
      }, 60);
    }, 210);
  };
  const faceToward = (x, z) => {
    avatar.root.rotation.y = Math.atan2(x - avatar.root.position.x, z - avatar.root.position.z);
  };
  const equipFromAcervo = async (id, name) => {
    const equippedNow = await avatar.toggleItem(id);
    ui.syncEquipped(avatar.equippedIds);
    life.onItemToggled(id, equippedNow, getOutfitSummary());
    if (equippedNow) life.onAcervoEquip?.(id, name);
  };
  const acervoShortcut = (id) => {
    if (currentEnv !== 'acervo') return;
    ui?.setActiveAcervoShortcut(id);
    camCtrl.goToPreset(id, false, new THREE.Vector3(0, 0, 0));
  };

  ui = new UIController(config, {
    onSelectCamera: (id) => camCtrl.goToPreset(id, false, id === 'room' ? new THREE.Vector3(0, 0, 0) : avatar.root.position),
    onToggleItem: async (id) => {
      const equippedNow = await avatar.toggleItem(id);
      ui.syncEquipped(avatar.equippedIds);
      life.onItemToggled(id, equippedNow, getOutfitSummary());
    },
    onSetAttachment: async (id, patch) => {
      await avatar.setItemAttachment(id, patch);
      ui.syncEquipped(avatar.equippedIds);
    },
    getAttachment: (id) => avatar.getItemAttachment(id),
    onSaveOutfit: () => avatar.exportOutfitState(),
    onApplyOutfit: async (state) => {
      await avatar.applyOutfitState(state);
      ui.syncEquipped(avatar.equippedIds);
      ui.setActiveHair(avatar.hairOptionId);
      ui.setBeardState(avatar.beardEnabled);
      ui.updateBeltStatus(avatar.currentBeltMorph);
      life.syncOutfitState(getOutfitSummary(), false);
    },
    onSelectHair: async (hairId) => {
      await avatar.setHairOption(hairId);
      life.onHairChanged(hairId);
    },
    onToggleBeard: (isOn) => {
      avatar.setBeardEnabled(isOn);
    },
    onChangeMorph: (key, val) => {
      avatar.setBodyMorph(key, val);
    },
    onChangeSlider: (id, val) => {
      avatar.setBodySlider(id, val);
    },
    onResetMorphs: () => {
      avatar.resetBodyMorphs();
    },
    onToggleWalk: () => {
      resetInactivity();
      if (avatar.isSleeping) setSleepState(false);
      cancelKnock();
      walkTarget = null;
      walkMoveBlend = 0;
      stage.hideWalkMarker();
      walkInPlace = !walkInPlace;
      setAnimState(walkInPlace ? 'walk' : 'idle', walkInPlace ? 'Caminhada ativa' : 'Mixamo Idle ativo');
    },
    onRecenter: recenterAvatar,
    onToggleBlackMirror: (enabled) => {
      bmIdleEnabled = Boolean(enabled);
      resetInactivity();
    },
    onTestKnock: () => {
      startKnockSequence();
    },
    onForceUpdate: async () => {
      logUpdate('Limpeza manual de cache');
      try {
        if ('caches' in window) {
          const keys = await caches.keys();
          await Promise.all(keys.map((k) => caches.delete(k)));
        }
        const sw = navigator.serviceWorker?.controller;
        sw?.postMessage({ type: 'FORCE_CLEAR_CACHE' });
        const reg = await navigator.serviceWorker?.getRegistration();
        await reg?.update();
      } catch {}
      window.location.reload();
    },
    onToggleStageMode: (mode) => {
      stage.setLightingMode(mode);
    },
    onSelectEnvironment: (env) => applyEnvironment(env),
    onFeed: (mealId) => {
      life.feed(mealId);
      stage.bedroom?.triggerFoodPulse();
    },
    onToggleSleep: () => setSleepState(!life.state.isSleeping),
    onTalk: () => life.talk(currentEnv, { timeOfDay: stage.timeOfDay, rainEnabled: stage.bedroom.rainEnabled, climate: climate.getSnapshot() }),
    onSimulateNight: (hrs) => {
      const snap = life.simulateNight(hrs);
      ui?.updateLifeStats(snap);
    },
    onToggleDialogsMuted: (muted) => {
      life.setMuted(muted);
    },
    onToggleTimeOfDay: (mode) => {
      if (mode === 'auto') {
        climate.setMode('auto');
        applyClimate(climate.getSnapshot());
        climate.sync(false, false);
        return;
      }
      climate.setMode('manual');
      stage.setBedroomTimeOfDay(mode);
      ui.setClimateInfo(climate.getSnapshot());
      life.onTimeOfDayChanged(mode);
    },
    onToggleRain: (enabled) => {
      climate.setMode('manual');
      stage.bedroom.setRainEnabled(enabled);
      ui.setClimateInfo(climate.getSnapshot());
      life.onRainToggled(enabled);
    },
    onDrink: (drinkId) => performDrink(drinkId),
    onSyncClimate: async () => {
      climate.setMode('auto');
      applyClimate(climate.getSnapshot());
      await climate.requestPreciseLocation();
      life.onClimateSynced(climate.getSnapshot(), true);
    },
    onMobileDrawerToggle: (collapsed) => {
      camCtrl.setMobileDrawerState(!collapsed, currentEnv);
    },
  });
  try {
    const savedMuted = localStorage.getItem('darkavatar_dialogs_muted');
    if (savedMuted !== null) {
      life.setMuted(savedMuted === 'true');
    } else {
      ui.setDialogsMutedState(Boolean(life.state.muted));
    }
  } catch {}
  try {
    const savedStageMode = localStorage.getItem('darkavatar_stage_mode');
    if (savedStageMode === 'fitting') stage.setLightingMode('fitting');
  } catch {}
  try {
    const savedTime = localStorage.getItem('darkavatar_room_time');
    if (climate.mode !== 'auto' && (savedTime === 'night' || savedTime === 'dusk' || savedTime === 'day')) {
      stage.setBedroomTimeOfDay(savedTime);
      ui.setTimeOfDayState(savedTime);
    }
    const savedRain = localStorage.getItem('darkavatar_room_rain');
    if (climate.mode !== 'auto' && savedRain !== null) {
      const rainOn = savedRain === 'true';
      stage.bedroom.setRainEnabled(rainOn);
      ui.setRainState(rainOn);
    }
  } catch {}
  applyClimate(climate.getSnapshot());
  climate.start((snap, meta) => applyClimate(snap, meta || {}));
  logUpdate('App iniciado');
  ui.setUpdateLog(getUpdateLog(), appVersion);

  ui.setProgress(22, 'Carregando corpo base e esqueleto...');
  const baseInfo = await avatar.loadBase();
  ui.renderBodyMorphSliders(baseInfo.bodySliders.length ? baseInfo.bodySliders : baseInfo.bodyMorphs);

  animMgr = new AnimationManager(baseInfo.root, baseInfo.skeleton);
  const idleCfg = config.animations.clips.find((c) => c.id === 'idle') || config.animations.clips[0];
  const walkCfg = config.animations.clips.find((c) => c.id === 'walk');
  if (idleCfg) {
    ui.setProgress(38, 'Carregando animação Mixamo Idle...');
    const idleGltf = await gltfLoader.loadAsync(idleCfg.path);
    const ok = animMgr.registerGLTFClip(idleCfg.id, idleGltf, idleCfg.loop !== false, idleCfg.clipName || null, Number(idleCfg.timeScale) || 1);
    if (ok) {
      animMgr.play(idleCfg.id, 0);
      ui.setAnimStatus(`${idleCfg.label} ativo`);
    } else {
      ui.setAnimStatus('Idle indisponível');
    }
  }
  if (walkCfg) {
    walkBaseScale = Number(walkCfg.timeScale) || 0.82;
    walkSpeed = Number(walkCfg.walkSpeed) || 0.82;
    ui.setProgress(48, 'Carregando animação de caminhada...');
    const walkGltf = await gltfLoader.loadAsync(walkCfg.path);
    const walkOk = animMgr.registerGLTFClip(walkCfg.id, walkGltf, walkCfg.loop !== false, walkCfg.clipName || null, walkBaseScale);
    if (!walkOk) {
      console.warn('[DarkAvatar] Failed to register walk clip:', walkCfg.clipName || walkCfg.id);
    }
  }
  const knockCfg = config.animations.clips.find((c) => c.id === 'knock');
  if (knockCfg) {
    try {
      const knockGltf = await gltfLoader.loadAsync(knockCfg.path);
      animMgr.registerGLTFClip(knockCfg.id, knockGltf, false, knockCfg.clipName || null, Number(knockCfg.timeScale) || 1);
      animMgr.mixer.addEventListener('finished', (e) => {
        if (knockPhase === 'play' && e.action === animMgr.actions.get('knock')) {
          cancelKnock();
          resetInactivity();
          setAnimState('idle', 'Mixamo Idle ativo');
        }
      });
    } catch (err) {
      console.warn('[DarkAvatar] Knock clip skipped:', err);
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

  // Initialize persistent Pou-style life stats & welcome dialog
  life.boot(getOutfitSummary(), currentEnv, climate.getSnapshot());
  setInterval(() => life.tick(1), 1000);

  ui.setProgress(96, 'Preparando miniaturas 3D...');

  const onResize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    stage.resize(w, h);
    camCtrl.resize(w, h);
    if (ui?.panelEl) {
      camCtrl.setMobileDrawerState(!ui.panelEl.classList.contains('is-collapsed'), currentEnv);
    }
  };
  window.addEventListener('resize', onResize);
  onResize();
  if (window.innerWidth <= 768) {
    camCtrl.goToPreset(camCtrl.activePreset, true, avatar.root.position);
  }

  ui.onAcervoShortcut = acervoShortcut;
  ui.onRackSlide = (d) => stage.acervo.slideRack(d);

  // Click/tap-to-walk on the floor plane (ignores OrbitControls drags!) + bedroom interactables
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hitPoint = new THREE.Vector3();
  let pointerDownInfo = null;

  canvas.addEventListener('pointerdown', (e) => {
    pointerDownInfo = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId };
  });
  canvas.addEventListener('pointerup', (e) => {
    if (!pointerDownInfo || pointerDownInfo.id !== e.pointerId) return;
    const dx = e.clientX - pointerDownInfo.x;
    const dy = e.clientY - pointerDownInfo.y;
    const dtMs = performance.now() - pointerDownInfo.t;
    pointerDownInfo = null;
    if (currentEnv === 'acervo' && camCtrl.activePreset === 'arara' && Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      stage.acervo.slideRack(dx < 0 ? -1 : 1);
      return;
    }
    if (Math.hypot(dx, dy) >= 14 || dtMs >= 480) return;

    const rect = canvas.getBoundingClientRect();
    ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camCtrl.camera);

    // Check bedroom interactables first (bed -> sleep/wake, food bowl -> eat ramen!)
    const interactables = stage.getInteractableMeshes();
    if (interactables.length) {
      const hits = raycaster.intersectObjects(interactables, false);
      if (hits.length) {
        const kind = hits[0].object?.userData?.interactable;
        const itemId = hits[0].object?.userData?.itemId;
        if (kind === 'door_acervo') {
          const d = stage.acervoDoorPos;
          walkTo(d.x, d.z + 0.85, () => { faceToward(d.x, d.z); transitionTo('acervo'); });
          return;
        }
        if (kind === 'door_exit') {
          const p = ACERVO_POSITIONS.exitWalk;
          walkTo(p.x, p.z, () => transitionTo('closet'));
          return;
        }
        if (kind === 'statue') {
          const sp = ACERVO_POSITIONS.statue;
          faceToward(sp.x, sp.z);
          life.onStatueClick?.();
          acervoShortcut('estatua');
          return;
        }
        if (kind === 'item') {
          const it = (config.items || []).find((i) => i.id === itemId);
          equipFromAcervo(itemId, it?.name);
          return;
        }
        if (kind === 'accessory') {
          if (camCtrl.activePreset !== 'caixa') {
            acervoShortcut('caixa');
            life.onAccessoryBox?.();
            return;
          }
          const it = (config.items || []).find((i) => i.id === itemId);
          equipFromAcervo(itemId, it?.name);
          return;
        }
        if (kind === 'fridge') {
          stage.bedroom?.triggerFridgeOpen(3.2);
          ui.openDrinkPopover();
          life.onFridgeOpened?.();
          return;
        }
        if (kind === 'bed') {
          setSleepState(!life.state.isSleeping);
          return;
        }
        if (kind === 'food') {
          life.feed('ramen');
          stage.bedroom?.triggerFoodPulse();
          return;
        }
      }
    }

    if (raycaster.ray.intersectPlane(floorPlane, hitPoint)) {
      const distToSelf = Math.hypot(hitPoint.x - avatar.root.position.x, hitPoint.z - avatar.root.position.z);
      if (distToSelf > 0.14 && hitPoint.length() <= 4.2 && currentEnv !== 'acervo') {
        walkTo(hitPoint.x, hitPoint.z);
      } else if (distToSelf > 0.14 && currentEnv === 'acervo' && hitPoint.x > -3.6 && hitPoint.x < 3.6 && hitPoint.z > -3.4 && hitPoint.z < 4.6) {
        walkTo(hitPoint.x, hitPoint.z);
      }
    }
  });

  const debugHandle = {
    ready: true,
    thumbnailsDone: false,
    hairThumbnailsDone: false,
    config,
    getState: () => ({
      mode: ui.activeMode,
      environment: currentEnv,
      activeCategory: ui.activeCategoryId,
      position: avatar.root.position.toArray().map((n) => Number(n.toFixed(3))),
      rotationX: Number(avatar.root.rotation.x.toFixed(3)),
      rotationY: Number(avatar.root.rotation.y.toFixed(3)),
      isSleeping: avatar.isSleeping,
      sleepBlend: Number(avatar.sleepBlend.toFixed(3)),
      knockPhase,
      walkTarget: walkTarget ? [Number(walkTarget.x.toFixed(3)), Number(walkTarget.z.toFixed(3))] : null,
      walkInPlace,
      isDrinking: avatar.isDrinking,
      drinkBlend: Number(avatar.drinkBlend.toFixed(3)),
      climate: climate.getSnapshot(),
      life: life.getSnapshot(),
      lastDialog: life.lastDialog,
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
    climate: {
      getState: () => climate.getSnapshot(),
      syncNow: () => climate.sync(true, false),
      setAuto: (a) => { climate.setMode(a ? 'auto' : 'manual'); applyClimate(climate.getSnapshot()); },
      applyMock: (m) => { climate.applyMock(m); applyClimate(climate.getSnapshot()); },
    },
    setEnvironment: (env) => applyEnvironment(env),
    setStageMode: (mode) => {
      ui.stageMode = mode === 'fitting' ? 'fitting' : 'dark';
      ui.setStageModeLabel(ui.stageMode);
      stage.setLightingMode(ui.stageMode);
    },
    life: {
      getState: () => life.getSnapshot(),
      feed: (mealId) => {
        const resMeal = life.feed(mealId);
        stage.bedroom?.triggerFoodPulse();
        return resMeal;
      },
      drink: (id) => performDrink(id),
      toggleSleep: () => setSleepState(!life.state.isSleeping),
      setSleeping: (s) => setSleepState(s),
      setMuted: (m) => {
        life.setMuted(m);
        ui.setDialogsMutedState(m);
      },
      talk: () => life.talk(currentEnv, { timeOfDay: stage.timeOfDay, rainEnabled: stage.bedroom.rainEnabled, climate: climate.getSnapshot() }),
      simulateNight: (hrs = 8) => life.simulateNight(hrs),
      getLastDialog: () => life.lastDialog,
    },
    setTimeOfDay: (mode) => {
      stage.setBedroomTimeOfDay(mode);
      ui.setTimeOfDayState(mode);
      life.onTimeOfDayChanged(mode);
    },
    setRain: (enabled) => {
      stage.bedroom.setRainEnabled(enabled);
      ui.setRainState(enabled);
      life.onRainToggled(enabled);
    },
    triggerKnock: startKnockSequence,
    setMode: (m) => ui.setMode(m),
    setBodyMorph: (k, v) => {
      avatar.setBodyMorph(k, v);
      const s = ui.sliderInputs.get(k);
      if (s) {
        s.input.value = String(v);
        s.valEl.textContent = `${Math.round(v * 100)}%`;
      }
    },
    setBodySlider: (id, v) => {
      avatar.setBodySlider(id, v);
      const s = ui.sliderInputs.get(id);
      if (s) {
        s.input.value = String(v);
        ui._updateBipolarTrack(s.input, v);
        s.valEl.textContent = ui._formatBipolarLabel(v, s.midLabel);
      }
    },
    setHair: async (id) => {
      ui.setActiveHair(id);
      await avatar.setHairOption(id);
      life.onHairChanged(id);
    },
    toggleItem: async (id) => {
      const resToggle = await avatar.toggleItem(id);
      ui.syncEquipped(avatar.equippedIds);
      life.onItemToggled(id, resToggle, getOutfitSummary());
      return resToggle;
    },
    walkTo,
    setAnimMode: (mode) => {
      walkTarget = null;
      stage.hideWalkMarker();
      walkInPlace = mode === 'walk';
      setAnimState(mode === 'walk' ? 'walk' : 'idle');
    },
    recenter: recenterAvatar,
    setCamera: (id, instant = false) => {
      ui.setActiveCameraPill(id);
      camCtrl.goToPreset(id, instant, id === 'room' ? new THREE.Vector3(0, 0, 0) : avatar.root.position);
    },
    setCameraRaw: (pos, target) => {
      camCtrl._goalPos = null;
      camCtrl._goalTarget = null;
      camCtrl.camera.position.set(...pos);
      camCtrl.controls.target.set(...target);
      camCtrl.controls.update();
    },
  };
  window.__DARKAVATAR_APP__ = debugHandle;
  window.__NOIR_APP__ = debugHandle;

  const startTime = performance.now();
  let lastTime = startTime;
  const curVel = new THREE.Vector3();
  const loop = (now) => {
    requestAnimationFrame(loop);
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    const elapsed = (now - startTime) / 1000;

    curVel.set(0, 0, 0);
    let isWalking = walkInPlace;

    if (walkTarget && !avatar.isSleeping) {
      const dx = walkTarget.x - avatar.root.position.x;
      const dz = walkTarget.z - avatar.root.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= 0.06) {
        walkTarget = null;
        const arrive = walkArrive;
        walkArrive = null;
        if (arrive) setTimeout(arrive, 0);
        walkMoveBlend = 0;
        stage.hideWalkMarker();
        setAnimState('idle', currentEnv === 'bedroom' ? 'No Quarto' : 'Mixamo Idle ativo');
      } else {
        isWalking = true;
        const decelFactor = dist < 0.45 ? Math.max(0.28, dist / 0.45) : 1.0;
        walkMoveBlend += (decelFactor - walkMoveBlend) * (1 - Math.exp(-9.0 * dt));
        const speedMul = Math.max(0.25, walkMoveBlend);
        const step = Math.min(dist, walkSpeed * speedMul * dt);
        const mx = (dx / dist) * step;
        const mz = (dz / dist) * step;
        avatar.root.position.x += mx;
        avatar.root.position.z += mz;
        curVel.set(mx / Math.max(dt, 1e-4), 0, mz / Math.max(dt, 1e-4));

        // Shortest-angle smooth yaw turn toward travel vector (+Z forward in glTF)
        const desiredYaw = Math.atan2(dx, dz);
        let diff = desiredYaw - avatar.root.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        avatar.root.rotation.y += diff * (1 - Math.exp(-8.5 * dt));

        if (currentEnv !== 'bedroom') {
          camCtrl.followDelta(mx, mz);
        }
        stage.followTarget(avatar.root.position);
        const away = Math.hypot(avatar.root.position.x, avatar.root.position.z) > 0.35;
        ui.setWalkUIState(true, away);
      }
    } else if (walkInPlace && !avatar.isSleeping) {
      walkMoveBlend += (1.0 - walkMoveBlend) * (1 - Math.exp(-7.0 * dt));
    } else {
      walkMoveBlend = 0;
    }

    if (isWalking && animMgr) {
      animMgr.setTimeScale('walk', walkBaseScale * (0.45 + 0.55 * walkMoveBlend));
    }

    // Black Mirror knock sequence: calm turn toward camera + brief reading pause -> knock + ripples + subtle shake
    if (knockPhase === 'turn') {
      knockTimer += dt;
      const dxC = camCtrl.camera.position.x - avatar.root.position.x;
      const dzC = camCtrl.camera.position.z - avatar.root.position.z;
      const desiredYaw = Math.atan2(dxC, dzC);
      let diff = desiredYaw - knockTurnStartYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const tTurn = Math.min(1, knockTimer / 0.33);
      const ease = tTurn * tTurn * (3 - 2 * tTurn);
      avatar.root.rotation.y = knockTurnStartYaw + diff * ease;

      if (knockTimer >= 0.45) {
        knockPhase = 'play';
        knockTimer = 0;
        animMgr?.play('knock', 0.28);
        ui?.setAnimStatus('Batendo na tela...');
        life.onKnock();
      }
    } else if (knockPhase === 'play') {
      knockTimer += dt;
      if (knockTimer >= 0.85 && !knockRipple1Done) {
        knockRipple1Done = true;
        ui?.triggerGlassRipple();
        camShakeAmp = 0.022;
      }
      if (knockTimer >= 1.35 && !knockRipple2Done) {
        knockRipple2Done = true;
        ui?.triggerGlassRipple();
        camShakeAmp = 0.018;
      }
    }

    const yawVel = (avatar.root.rotation.y - prevYaw) / Math.max(dt, 1e-4);
    prevYaw = avatar.root.rotation.y;

    const axW = (curVel.x - prevVel.x) / Math.max(dt, 1e-4);
    const azW = (curVel.z - prevVel.z) / Math.max(dt, 1e-4);
    prevVel.copy(curVel);
    const cy = Math.cos(avatar.root.rotation.y);
    const sy = Math.sin(avatar.root.rotation.y);
    const accelLocalX = axW * cy - azW * sy;
    const accelLocalZ = (isWalking ? 1.8 : 0) + (axW * sy + azW * cy);

    // Black Mirror 10s inactivity trigger: only in Provador mode while awake!
    if (currentEnv === 'closet' && bmIdleEnabled && knockPhase === 'none' && !isWalking && !walkTarget && !avatar.isSleeping && animMgr?.actions?.has('knock')) {
      if ((now - lastInteractionAt) >= 10000) {
        startKnockSequence();
      }
    }

    animMgr?.update(dt);
    avatar.applyDrinkPose(dt);
    avatar.updateHairDynamics(dt, yawVel, accelLocalX, accelLocalZ, isWalking);
    avatar.updateHeadLookAt(dt, camCtrl.camera.position, knockPhase === 'none' && !avatar.isSleeping && avatar.drinkBlend < 0.05);
    avatar.applySleepPose(dt, elapsed);
    avatar.update(dt);
    camCtrl.update(dt);
    stage.updateTreadmill(dt, currentEnv === 'closet' && walkInPlace && !walkTarget ? walkSpeed * walkMoveBlend : 0, avatar.root.rotation.y);
    stage.update(elapsed, dt, camCtrl.camera);

    // Apply transient micro camera shake without drifting OrbitControls
    if (camShakeAmp > 0.0005) {
      camShakeOffset.set(
        Math.sin(elapsed * 58) * camShakeAmp,
        Math.cos(elapsed * 49) * camShakeAmp * 0.65,
        0,
      );
      camCtrl.camera.position.add(camShakeOffset);
      stage.render(camCtrl.camera);
      camCtrl.camera.position.sub(camShakeOffset);
      camShakeAmp *= Math.exp(-11.5 * dt);
    } else {
      camShakeAmp = 0;
      stage.render(camCtrl.camera);
    }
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
