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
const ACTIVE_OUTFIT_KEY = 'darkavatar_active_outfit_v1';
const NPC_AUTONOMY_KEY = 'darkavatar_npc_autonomy';
const LAST_ENV_KEY = 'darkavatar_last_env';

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

    navigator.serviceWorker.addEventListener('message', (event) => {
      if (event.data?.type === 'SW_UPDATED') {
        onLogEvent(`SW atualizado (${event.data.cache})`);
      }
    });

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController) return;
      onLogEvent('Nova versão pronta (aplica na próxima abertura)');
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
  let appVersion = 'V4.0';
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

  let onCanvasTap = null;
  let onCanvasSwipe = null;
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    logUpdate('Contexto WebGL perdido — aguardando restauração');
  });
  canvas.addEventListener('webglcontextrestored', () => {
    logUpdate('Contexto WebGL restaurado');
  });

  const camCtrl = new CameraController(canvas, config.cameraPresets, {
    onTap: (x, y, isDoubleTap) => onCanvasTap?.(x, y, isDoubleTap),
    onSwipe: (dx, dy) => onCanvasSwipe?.(dx, dy),
    onUserInteract: () => resetInactivity(),
  });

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
  let freeWalkMode = false;
  let manualMovingPrev = false;
  let joyX = 0;
  let joyY = 0;
  const keysPressed = new Set();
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
  }, stage.pbrLib);

  const loadSavedActiveOutfit = () => {
    try {
      const raw = localStorage.getItem(ACTIVE_OUTFIT_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  };
  const saveActiveOutfit = (showDialog = false) => {
    try {
      const state = avatar.exportOutfitState();
      state.savedAt = Date.now();
      localStorage.setItem(ACTIVE_OUTFIT_KEY, JSON.stringify(state));
      userOutfitBeforeNpc = null;
      lastNpcClimateProfile = null;
      if (showDialog) life.onOutfitSaved?.();
      return state;
    } catch {
      return null;
    }
  };

  let npcAutonomyEnabled = true;
  try {
    const savedNpc = localStorage.getItem(NPC_AUTONOMY_KEY);
    if (savedNpc !== null) npcAutonomyEnabled = savedNpc === 'true';
  } catch {}
  let npcAutonomyPausedUntil = 0;
  let lastNpcClimateProfile = null;
  let userOutfitBeforeNpc = null;

  let currentEnv = 'closet';

  let stopWorking = () => {};
  const life = new AvatarLifeManager({
    onChange: (snap) => ui?.updateLifeStats(snap),
    onDialog: (text, moodTag, ttlMs) => ui?.showDialog(text, moodTag, ttlMs),
    onWorkEvent: (evt) => ui?.showWorkRewardToast?.(evt),
    onWorkStoppedByExhaustion: () => stopWorking('exhausted'),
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
    if (!animMgr || avatar.isSleeping || avatar.isWorking || !animMgr.actions?.has('knock')) return;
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
    ui?.setWalkUIState(mode === 'walk' || freeWalkMode, dist > 0.35);
  };

  const restoreUserOutfitIfNpcSwapped = async () => {
    if (!userOutfitBeforeNpc) return;
    const backup = userOutfitBeforeNpc;
    userOutfitBeforeNpc = null;
    lastNpcClimateProfile = null;
    await avatar.applyOutfitState(backup);
    ui?.syncEquipped(avatar.equippedIds);
    ui?.setActiveHair(avatar.hairOptionId);
    ui?.setBeardState(avatar.beardEnabled);
    ui?.updateBeltStatus(avatar.currentBeltMorph);
    life.syncOutfitState(getOutfitSummary(), true);
  };

  const syncOfficeDevicesUI = () => {
    if (!stage.office) return;
    ui?.setOfficeDeviceState?.({
      curtainClosed: stage.office.curtainClosed,
      acEnabled: stage.office.acEnabled,
    });
  };

  stopWorking = (reason = 'manual') => {
    const wasWorking = avatar.isWorking || life.state.isWorking;
    avatar.setWorking(false);
    stage.office?.setWorkingVisual(false);
    life.setWorking(false, reason);
    ui?.hideOfficeDeskPrompt?.();
    if (wasWorking && currentEnv === 'office') {
      setAnimState('idle', 'No Escritório');
    }
  };

  const startWorking = (instant = false) => {
    if (life.state.energy <= 12) {
      life.setWorking(true);
      return false;
    }
    if (currentEnv !== 'office') {
      applyEnvironment('office');
    }
    const off = stage.office;
    const engage = () => {
      walkTarget = null;
      walkArrive = null;
      walkInPlace = false;
      walkMoveBlend = 0;
      stage.hideWalkMarker();
      cancelKnock();
      ui?.hideOfficeDeskPrompt?.();
      const ok = life.setWorking(true);
      if (!ok) return;
      avatar.setWorking(true, {
        seatPos: off.workSeatPos,
        standPos: off.workStandAnchor,
        yaw: Math.PI,
        keyboardWorld: off.workKeyboardWorld,
        mouseWorld: off.workMouseWorld,
      });
      if (instant) {
        avatar.workBlend = 1.0;
        avatar.workStartYaw = Math.PI;
        avatar.root.rotation.set(0, Math.PI, 0);
        avatar.root.position.set(off.workSeatPos.x, -0.39 + avatar.currentHeightBoost * 0.25, off.workSeatPos.z);
        if (avatar.workHeadphonesGroup) avatar.workHeadphonesGroup.visible = true;
      }
      off.setWorkingVisual(true);
      setAnimState('idle', 'Trabalhando...');
      camCtrl.goToPreset('office_desk', instant, new THREE.Vector3(0, 0, 0));
    };

    const dist = Math.hypot(
      avatar.root.position.x - off.workStandAnchor.x,
      avatar.root.position.z - off.workStandAnchor.z,
    );
    if (instant || dist < 0.35) {
      engage();
    } else {
      walkTo(off.workStandAnchor.x, off.workStandAnchor.z, engage);
    }
    return true;
  };

  const toggleOfficeCurtain = (forceVal = null, instant = false) => {
    const next = typeof forceVal === 'boolean' ? forceVal : !stage.office.curtainClosed;
    stage.setOfficeCurtain(next, instant);
    life.onCurtainToggled(next);
    syncOfficeDevicesUI();
    return next;
  };

  const toggleOfficeAc = (forceVal = null) => {
    const next = typeof forceVal === 'boolean' ? forceVal : !stage.office.acEnabled;
    stage.office.setAcEnabled(next);
    life.onAcToggled(next);
    syncOfficeDevicesUI();
    return next;
  };

  const applyEnvironment = (env) => {
    const next = env === 'bedroom' || env === 'acervo' || env === 'office' ? env : 'closet';
    const prevEnv = currentEnv;
    currentEnv = next;
    if (prevEnv === 'office' && next !== 'office' && (avatar.isWorking || life.state.isWorking)) {
      stopWorking('silent');
    }
    if (prevEnv === 'bedroom' && next !== 'bedroom' && userOutfitBeforeNpc) {
      restoreUserOutfitIfNpcSwapped().catch(() => {});
    }
    walkTarget = null;
    walkArrive = null;
    walkInPlace = false;
    freeWalkMode = false;
    manualMovingPrev = false;
    joyX = 0;
    joyY = 0;
    walkMoveBlend = 0;
    ui?.setJoystickVisible(false);
    try { localStorage.setItem(LAST_ENV_KEY, next); } catch {}
    cancelKnock();
    stage.hideWalkMarker();
    ui?.hideOfficeDeskPrompt?.();
    resetInactivity();

    ui?.setActiveEnvironment(next);
    stage.setEnvironment(next, life.state.isSleeping);
    camCtrl.setEnvironmentBounds(next);

    if (next === 'office') {
      avatar.setSleeping(false);
      avatar.sleepBlend = 0;
      avatar.setWorking(false);
      avatar.workBlend = 0;
      stage.office.setWorkingVisual(false);
      const pref = life.state.npcProfile || {};
      if (typeof pref.curtainClosed === 'boolean') {
        stage.office.setCurtainClosed(pref.curtainClosed, true);
        stage._applyOfficeAtmosphere();
      }
      if (typeof pref.acEnabled === 'boolean') {
        stage.office.setAcEnabled(pref.acEnabled, true);
      }
      syncOfficeDevicesUI();
      avatar.root.rotation.set(0, 2.35, 0);
      avatar.root.position.set(stage.office.spawnPos.x, avatar.currentHeightBoost, stage.office.spawnPos.z);
      ui?.setActiveCameraPill('room');
      camCtrl.goToPreset('office', false, new THREE.Vector3(0, 0, 0));
      setAnimState('idle', 'No Escritório');
      life.onEnterOffice?.();
    } else if (next === 'acervo') {
      const a = stage.acervo;
      a.init({ items: config.items || [], getThumb: (id) => ui?.thumbUrls?.get(id) });
      a.buildStatue(avatar.baseGroup);
      avatar.setSleeping(false);
      avatar.sleepBlend = 0;
      avatar.root.rotation.set(0, 0.2, 0);
      avatar.root.position.set(ACERVO_POSITIONS.spawn.x, avatar.currentHeightBoost, ACERVO_POSITIONS.spawn.z);
      ui?.setActiveAcervoShortcut('acervo');
      ui?.setActiveCameraPill('full');
      camCtrl.goToPreset('acervo', true, avatar.root.position);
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
      evaluateNpcRoomClothing(climate.getSnapshot(), { isSleeping: life.state.isSleeping });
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
    freeWalkMode = false;
    manualMovingPrev = false;
    joyX = 0;
    joyY = 0;
    walkMoveBlend = 0;
    ui?.setJoystickVisible(false);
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
    if (currentEnv === 'bedroom') {
      evaluateNpcRoomClothing(climate.getSnapshot(), { isSleeping: next });
    }
  };

  const recenterAvatar = () => {
    freeWalkMode = false;
    manualMovingPrev = false;
    joyX = 0;
    joyY = 0;
    ui?.setJoystickVisible(false);
    if (currentEnv === 'bedroom') {
      setSleepState(false);
      avatar.root.position.set(0.45, avatar.currentHeightBoost, -0.35);
      avatar.root.rotation.set(0, -0.34, 0);
      stage.followTarget(avatar.root.position);
      ui?.setActiveCameraPill('room');
      camCtrl.goToPreset('room', false, new THREE.Vector3(0, 0, 0));
      return;
    }
    if (currentEnv === 'office') {
      stopWorking('silent');
      avatar.root.position.set(stage.office.spawnPos.x, avatar.currentHeightBoost, stage.office.spawnPos.z);
      avatar.root.rotation.set(0, 2.35, 0);
      stage.followTarget(avatar.root.position);
      ui?.setActiveCameraPill('room');
      camCtrl.goToPreset('office', false, new THREE.Vector3(0, 0, 0));
      setAnimState('idle', 'No Escritório');
      return;
    }
    walkTarget = null;
    walkInPlace = false;
    walkMoveBlend = 0;
    cancelKnock();
    stage.hideWalkMarker();
    if (currentEnv === 'acervo') {
      avatar.root.position.set(ACERVO_POSITIONS.spawn.x, avatar.currentHeightBoost, ACERVO_POSITIONS.spawn.z);
      avatar.root.rotation.set(0, 0.2, 0);
      stage.followTarget(avatar.root.position);
      ui?.setActiveAcervoShortcut('acervo');
      ui?.setActiveCameraPill('full');
      camCtrl.goToPreset('acervo', false, avatar.root.position);
      setAnimState('idle', 'No Acervo');
      return;
    }
    avatar.root.position.set(0, avatar.currentHeightBoost, 0);
    avatar.root.rotation.y = 0;
    stage.followTarget(avatar.root.position);
    camCtrl.focusAvatarZone('full', avatar.root.position, false);
    ui?.setActiveCameraPill('full');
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
    if (currentEnv === 'bedroom' && snap.weather) {
      evaluateNpcRoomClothing(snap, { isSleeping: life.state.isSleeping });
    }
  };

  let npcChanging = false;
  const evaluateNpcRoomClothing = async (snap, { isSleeping = life.state.isSleeping, force = false } = {}) => {
    if (npcChanging || !npcAutonomyEnabled || currentEnv !== 'bedroom') return false;
    if (!force && Date.now() < npcAutonomyPausedUntil) return false;
    const temp = snap?.weather?.temperature;
    if (typeof temp !== 'number' || !Number.isFinite(temp)) return false;

    const eq = avatar.equippedIds;
    const want = new Set(eq);
    let profile = null;

    if (isSleeping && temp >= 25) {
      profile = 'sleep_hot';
      for (const id of ['camiseta_reserva_chumbo', 'regata_ribana', 'calca_carpenter', 'calca_jeans_reta', 'cinto_piramide', 'cinto_base', 'bota_dr_martens', 'tenis_airforce1_branco', 'meia_nike_branca', 'meia_calabasas']) {
        want.delete(id);
      }
      want.add('shorts_nike_preto');
    } else if (!isSleeping && temp >= 28) {
      profile = 'hot';
      const hasHeavy = ['camiseta_reserva_chumbo', 'calca_carpenter', 'calca_jeans_reta', 'bota_dr_martens'].some((id) => eq.has(id));
      if (hasHeavy || (!eq.has('regata_ribana') && !eq.has('shorts_nike_preto'))) {
        want.delete('camiseta_reserva_chumbo');
        want.delete('calca_carpenter');
        want.delete('calca_jeans_reta');
        want.delete('bota_dr_martens');
        want.delete('tenis_airforce1_branco');
        want.delete('cinto_piramide');
        want.delete('cinto_base');
        want.add('regata_ribana');
        want.add('shorts_nike_preto');
      }
    } else if (!isSleeping && temp >= 25) {
      profile = 'warm';
      if (eq.has('camiseta_reserva_chumbo')) {
        want.delete('camiseta_reserva_chumbo');
        want.add('regata_ribana');
      }
    } else if (!isSleeping && (temp <= 19 || (snap.isRaining && temp <= 22))) {
      profile = 'cool';
      if (!eq.has('camiseta_reserva_chumbo')) {
        want.delete('regata_ribana');
        want.add('camiseta_reserva_chumbo');
      }
      if (!eq.has('calca_carpenter') && !eq.has('calca_jeans_reta')) {
        want.delete('shorts_nike_preto');
        want.add('calca_jeans_reta');
      }
    }

    if (!profile || (!force && profile === lastNpcClimateProfile)) return false;
    const validIds = new Set((config.items || []).map((i) => i.id));
    const filteredWant = Array.from(want).filter((id) => validIds.has(id));
    const changed = filteredWant.length !== eq.size || filteredWant.some((id) => !eq.has(id));
    if (!changed) {
      lastNpcClimateProfile = profile;
      return false;
    }

    npcChanging = true;
    try {
      if (!userOutfitBeforeNpc) {
        userOutfitBeforeNpc = avatar.exportOutfitState();
      }
      const nextState = {
        ...avatar.exportOutfitState(),
        equippedIds: filteredWant,
      };
      await avatar.applyOutfitState(nextState);
      ui?.syncEquipped(avatar.equippedIds);
      ui?.updateBeltStatus(avatar.currentBeltMorph);
      life.syncOutfitState(getOutfitSummary(), true);
      lastNpcClimateProfile = profile;
      life.onNpcAutoChange?.(profile, snap);
      return true;
    } finally {
      npcChanging = false;
    }
  };

  const performDrink = (drinkId = 'agua') => {
    if (life.state.isSleeping || avatar.isSleeping) setSleepState(false);
    if (avatar.isWorking || life.state.isWorking) stopWorking('silent');
    if (currentEnv !== 'bedroom' && currentEnv !== 'office') applyEnvironment('bedroom');
    walkTarget = null;
    walkArrive = null;
    walkInPlace = false;
    walkMoveBlend = 0;
    cancelKnock();
    stage.hideWalkMarker();
    resetInactivity();
    setAnimState('idle', 'Bebendo...');
    if (currentEnv === 'bedroom') stage.bedroom?.triggerFridgeOpen(2.8);
    life.drink(drinkId, climate.getSnapshot());
    avatar.startDrinking(drinkId, () => setAnimState('idle', currentEnv === 'office' ? 'No Escritório' : 'No Quarto'));
    ui?.setAnimStatus('Bebendo...');
  };

  const walkTo = (x, z, onArrive = null) => {
    let tx;
    let tz;
    walkArrive = onArrive;
    if (currentEnv === 'office') {
      if (avatar.isWorking || life.state.isWorking) stopWorking('silent');
      const c = stage.office.clampWalkPoint(x, z);
      tx = c.x;
      tz = c.z;
    } else if (currentEnv === 'acervo') {
      const c = stage.acervo.clampWalkPoint(x, z);
      tx = c.x;
      tz = c.z;
      ui?.setActiveAcervoShortcut('acervo');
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
    camCtrl.engageFollow(avatar.root.position);
    ui?.setActiveCameraPill('full');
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
    saveActiveOutfit(false);
    life.onItemToggled(id, equippedNow, getOutfitSummary());
    if (equippedNow) life.onAcervoEquip?.(id, name);
  };
  const acervoShortcut = (id) => {
    if (currentEnv !== 'acervo') return;
    ui?.setActiveAcervoShortcut(id);
    const anchor = id === 'acervo' ? avatar.root.position : new THREE.Vector3(0, 0, 0);
    camCtrl.goToPreset(id, false, anchor);
  };

  ui = new UIController(config, {
    onSelectCamera: (id) => {
      const targetPreset = id === 'room' && currentEnv === 'office' ? 'office' : id;
      camCtrl.goToPreset(targetPreset, false, id === 'room' ? new THREE.Vector3(0, 0, 0) : avatar.root.position);
    },
    onToggleItem: async (id) => {
      const equippedNow = await avatar.toggleItem(id);
      ui.syncEquipped(avatar.equippedIds);
      if (currentEnv === 'bedroom') npcAutonomyPausedUntil = Date.now() + 20 * 60 * 1000;
      saveActiveOutfit(false);
      life.onItemToggled(id, equippedNow, getOutfitSummary());
    },
    onSetAttachment: async (id, patch) => {
      await avatar.setItemAttachment(id, patch);
      ui.syncEquipped(avatar.equippedIds);
      saveActiveOutfit(false);
    },
    getAttachment: (id) => avatar.getItemAttachment(id),
    onSaveOutfit: () => avatar.exportOutfitState(),
    onApplyOutfit: async (state) => {
      await avatar.applyOutfitState(state);
      ui.syncEquipped(avatar.equippedIds);
      ui.setActiveHair(avatar.hairOptionId);
      ui.setBeardState(avatar.beardEnabled);
      ui.syncBodySliders(avatar.bodySliderValues);
      ui.updateBeltStatus(avatar.currentBeltMorph);
      if (currentEnv === 'bedroom') npcAutonomyPausedUntil = Date.now() + 20 * 60 * 1000;
      saveActiveOutfit(false);
      life.syncOutfitState(getOutfitSummary(), false);
    },
    onPersistActiveOutfit: () => {
      saveActiveOutfit(true);
    },
    onToggleNpcAutonomy: (enabled) => {
      npcAutonomyEnabled = Boolean(enabled);
      try { localStorage.setItem(NPC_AUTONOMY_KEY, String(npcAutonomyEnabled)); } catch {}
      if (npcAutonomyEnabled && currentEnv === 'bedroom') {
        npcAutonomyPausedUntil = 0;
        evaluateNpcRoomClothing(climate.getSnapshot(), { isSleeping: life.state.isSleeping, force: true });
      }
    },
    onChangeGfxQuality: (mode) => {
      stage.setGraphicsQuality(mode);
    },
    onSelectHair: async (hairId) => {
      await avatar.setHairOption(hairId);
      saveActiveOutfit(false);
      life.onHairChanged(hairId, climate.getSnapshot());
    },
    onToggleBeard: (isOn) => {
      avatar.setBeardEnabled(isOn);
      saveActiveOutfit(false);
    },
    onChangeMorph: (key, val) => {
      avatar.setBodyMorph(key, val);
    },
    onChangeSlider: (id, val) => {
      avatar.setBodySlider(id, val);
      saveActiveOutfit(false);
    },
    onResetMorphs: () => {
      avatar.resetBodyMorphs();
      saveActiveOutfit(false);
    },
    onToggleWalk: () => {
      resetInactivity();
      if (avatar.isSleeping) setSleepState(false);
      if (avatar.isWorking || life.state.isWorking) stopWorking('silent');
      cancelKnock();
      walkTarget = null;
      walkArrive = null;
      walkMoveBlend = 0;
      stage.hideWalkMarker();
      if (currentEnv === 'closet') {
        freeWalkMode = false;
        joyX = 0;
        joyY = 0;
        ui?.setJoystickVisible(false);
        walkInPlace = !walkInPlace;
        setAnimState(walkInPlace ? 'walk' : 'idle', walkInPlace ? 'Caminhada ativa' : 'Mixamo Idle ativo');
        return;
      }
      walkInPlace = false;
      freeWalkMode = !freeWalkMode;
      joyX = 0;
      joyY = 0;
      manualMovingPrev = false;
      ui?.setJoystickVisible(freeWalkMode);
      if (freeWalkMode) {
        camCtrl.engageFollow(avatar.root.position);
        ui?.setActiveCameraPill('full');
        if (currentEnv === 'acervo') ui?.setActiveAcervoShortcut('acervo');
        ui?.fadeWalkHint();
        setAnimState('idle', 'Modo livre ativo');
      } else {
        setAnimState('idle', currentEnv === 'office' ? 'No Escritório' : currentEnv === 'acervo' ? 'No Acervo' : 'No Quarto');
      }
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
        ui.setNpcAutonomyState(npcAutonomyEnabled);
  ui.setGfxQualityState(stage.post?.qualityMode || 'auto');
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
      stage.office.setRainEnabled(enabled);
      if (currentEnv === 'office') stage._applyOfficeAtmosphere();
      ui.setClimateInfo(climate.getSnapshot());
      life.onRainToggled(enabled);
    },
    onToggleWork: () => {
      if (avatar.isWorking || life.state.isWorking) {
        stopWorking('manual');
      } else {
        startWorking(false);
      }
    },
    onToggleCurtain: () => toggleOfficeCurtain(),
    onToggleAc: () => toggleOfficeAc(),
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
  ui.setNpcAutonomyState(npcAutonomyEnabled);
  ui.setGfxQualityState(stage.post?.qualityMode || 'auto');
  stage.setGraphicsQuality(stage.post?.qualityMode || 'auto');
  logUpdate('App iniciado');
  ui.setUpdateLog(getUpdateLog(), appVersion);

  const savedActiveOutfit = loadSavedActiveOutfit();
  if (savedActiveOutfit?.hairOptionId && config.hairOptions.some((h) => h.id === savedActiveOutfit.hairOptionId)) {
    avatar.hairOptionId = savedActiveOutfit.hairOptionId;
  }
  if (typeof savedActiveOutfit?.beardEnabled === 'boolean') {
    avatar.beardEnabled = savedActiveOutfit.beardEnabled;
  }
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

  if (savedActiveOutfit && Array.isArray(savedActiveOutfit.equippedIds)) {
    const validIds = new Set((config.items || []).map((i) => i.id));
    if (savedActiveOutfit.attachments && typeof savedActiveOutfit.attachments === 'object') {
      for (const [id, att] of Object.entries(savedActiveOutfit.attachments)) {
        if (validIds.has(id)) avatar.itemAttachments.set(id, { ...att });
      }
    }
    const toEquip = savedActiveOutfit.equippedIds.filter((id) => validIds.has(id));
    for (let i = 0; i < toEquip.length; i++) {
      const it = config.items.find((x) => x.id === toEquip[i]);
      ui.setProgress(52 + Math.round(((i + 1) / Math.max(1, toEquip.length)) * 32), `Restaurando ${it?.name || toEquip[i]}...`);
      await avatar.equipItem(toEquip[i], true);
    }
    if (savedActiveOutfit.bodySliders && typeof savedActiveOutfit.bodySliders === 'object') {
      for (const [k, v] of Object.entries(savedActiveOutfit.bodySliders)) {
        avatar.setBodySlider(k, v);
      }
      ui.syncBodySliders(savedActiveOutfit.bodySliders);
    }
  } else {
    const defaults = config.items.filter((i) => i.defaultEquipped);
    for (let i = 0; i < defaults.length; i++) {
      const it = defaults[i];
      ui.setProgress(52 + Math.round(((i + 1) / defaults.length) * 32), `Equipando ${it.name}...`);
      await avatar.equipItem(it.id, true);
    }
  }
  ui.setActiveHair(avatar.hairOptionId);
  ui.setBeardState(avatar.beardEnabled);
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

  ui.onAcervoShortcut = acervoShortcut;
  ui.onRackSlide = (d) => stage.acervo.slideRack(d);

  // Clean tap/double-tap & swipe callbacks dispatched by unified CameraController
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hitPoint = new THREE.Vector3();

  onCanvasSwipe = (dx) => {
    if (currentEnv === 'acervo' && camCtrl.activePreset === 'arara') {
      stage.acervo.slideRack(dx < 0 ? -1 : 1);
    }
  };

  onCanvasTap = (clientX, clientY, isDoubleTap) => {
    const rect = canvas.getBoundingClientRect();
    ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camCtrl.camera);

    // Double-tap on avatar toggles intuitive head/feet/full smart zoom without walking
    if (isDoubleTap && avatar?.root) {
      const avHits = raycaster.intersectObject(avatar.root, true);
      if (avHits.length) {
        const relY = avHits[0].point.y - avatar.root.position.y;
        const zone = camCtrl.curRadius < 1.35
          ? 'full'
          : relY > 1.32
            ? 'upper'
            : relY < 0.42
              ? 'feet'
              : 'full';
        camCtrl.focusAvatarZone(zone, avatar.root.position, false);
        ui?.setActiveCameraPill(zone);
        if (currentEnv === 'acervo' && zone === 'full') ui?.setActiveAcervoShortcut('acervo');
        return;
      }
    }

    // Check interactables first (doors, desk, curtain, AC, Acervo furniture, fridge, bed, food)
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
        if (kind === 'door_office') {
          const p = stage.bedroom.officeDoorAnchor;
          walkTo(p.x, p.z, () => { faceToward(-3.1, p.z); transitionTo('office'); });
          return;
        }
        if (kind === 'door_bedroom') {
          const p = stage.office.bedroomDoorAnchor;
          walkTo(p.x, p.z, () => { faceToward(-3.1, p.z); transitionTo('bedroom'); });
          return;
        }
        if (kind === 'work_desk') {
          ui?.showOfficeDeskPrompt?.(avatar.isWorking || life.state.isWorking);
          return;
        }
        if (kind === 'curtain') {
          toggleOfficeCurtain();
          return;
        }
        if (kind === 'ac') {
          toggleOfficeAc();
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

    if (raycaster.ray.direction.y < -0.04 && raycaster.ray.intersectPlane(floorPlane, hitPoint)) {
      ui?.hideOfficeDeskPrompt?.();
      const distToSelf = Math.hypot(hitPoint.x - avatar.root.position.x, hitPoint.z - avatar.root.position.z);
      if (distToSelf > 0.14 && distToSelf < 14.0) {
        if (currentEnv === 'office') {
          walkTo(hitPoint.x, hitPoint.z);
        } else if (currentEnv !== 'acervo' && hitPoint.length() <= 4.2) {
          walkTo(hitPoint.x, hitPoint.z);
        } else if (currentEnv === 'acervo' && hitPoint.x > -4.35 && hitPoint.x < 4.35 && hitPoint.z > -4.25 && hitPoint.z < 4.85) {
          walkTo(hitPoint.x, hitPoint.z);
        }
      }
    }
  };

  // Multi-touch virtual joystick (isolated from canvas orbit so both thumbs work together)
  const joyEl = ui?.walkJoystickEl;
  const joyKnobEl = ui?.walkJoystickKnobEl;
  const JOY_MAX_PX = 36;
  let joyPointerId = null;
  let joyCenterX = 0;
  let joyCenterY = 0;
  const updateJoystickFromEvent = (e) => {
    const dx = e.clientX - joyCenterX;
    const dy = e.clientY - joyCenterY;
    const dist = Math.hypot(dx, dy);
    const scale = dist > JOY_MAX_PX ? JOY_MAX_PX / dist : 1;
    const kx = dx * scale;
    const ky = dy * scale;
    joyX = kx / JOY_MAX_PX;
    joyY = ky / JOY_MAX_PX;
    if (joyKnobEl) {
      joyKnobEl.style.transform = `translate3d(${kx.toFixed(1)}px, ${ky.toFixed(1)}px, 0px)`;
    }
  };
  const releaseJoystick = (e) => {
    if (e && joyPointerId !== null && e.pointerId !== joyPointerId) return;
    joyPointerId = null;
    joyX = 0;
    joyY = 0;
    if (joyKnobEl) joyKnobEl.style.transform = 'translate3d(0px, 0px, 0px)';
  };
  joyEl?.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    e.preventDefault();
    resetInactivity();
    if (joyPointerId !== null) return;
    joyPointerId = e.pointerId;
    const r = joyEl.getBoundingClientRect();
    joyCenterX = r.left + r.width * 0.5;
    joyCenterY = r.top + r.height * 0.5;
    try { joyEl.setPointerCapture(e.pointerId); } catch {}
    updateJoystickFromEvent(e);
  });
  joyEl?.addEventListener('pointermove', (e) => {
    if (e.pointerId !== joyPointerId) return;
    e.stopPropagation();
    updateJoystickFromEvent(e);
  });
  joyEl?.addEventListener('pointerup', (e) => {
    e.stopPropagation();
    releaseJoystick(e);
  });
  joyEl?.addEventListener('pointercancel', (e) => {
    e.stopPropagation();
    releaseJoystick(e);
  });

  // Desktop WASD / Arrow keys camera-relative walking
  const WALK_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
  window.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (WALK_KEYS.has(e.code)) keysPressed.add(e.code);
  });
  window.addEventListener('keyup', (e) => {
    keysPressed.delete(e.code);
  });
  window.addEventListener('blur', () => {
    keysPressed.clear();
    releaseJoystick();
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
      graphics: stage.getGraphicsDebug(),
      renderInfo: {
        calls: stage.renderer.info.render.calls,
        triangles: stage.renderer.info.render.triangles,
        geometries: stage.renderer.info.memory.geometries,
        textures: stage.renderer.info.memory.textures,
      },
    }),
    outfit: {
      getSaved: () => loadSavedActiveOutfit(),
      saveNow: () => saveActiveOutfit(false),
      clearSaved: () => { try { localStorage.removeItem(ACTIVE_OUTFIT_KEY); } catch {} },
    },
    npc: {
      evaluate: (force = true) => evaluateNpcRoomClothing(climate.getSnapshot(), { isSleeping: life.state.isSleeping, force }),
      getState: () => ({ enabled: npcAutonomyEnabled, lastProfile: lastNpcClimateProfile, hasBackup: Boolean(userOutfitBeforeNpc), pausedUntil: npcAutonomyPausedUntil }),
    },
    graphics: {
      setQuality: (mode) => { ui?.setGfxQualityState(mode); return stage.setGraphicsQuality(mode); },
      getInfo: () => stage.getGraphicsDebug(),
    },
    climate: {
      getState: () => climate.getSnapshot(),
      syncNow: () => climate.sync(true, false),
      setAuto: (a) => { climate.setMode(a ? 'auto' : 'manual'); applyClimate(climate.getSnapshot()); },
      applyMock: (m) => { climate.applyMock(m); applyClimate(climate.getSnapshot()); },
    },
    setEnvironment: (env) => applyEnvironment(env),
    office: {
      setWorking: (active, instant = true) => (active ? startWorking(instant) : stopWorking('manual')),
      toggleCurtain: (v = null, instant = false) => toggleOfficeCurtain(v, instant),
      toggleAc: (v = null) => toggleOfficeAc(v),
      forceWorkCycle: (forcePayout = true) => life.forceWorkCycleForTest(forcePayout),
      setLifeHudCollapsed: (v) => ui?.setLifeHudCollapsed?.(v),
      getState: () => ({
        curtainClosed: stage.office.curtainClosed,
        acEnabled: stage.office.acEnabled,
        isWorking: avatar.isWorking,
        workBlend: Number(avatar.workBlend.toFixed(3)),
        money: life.state.money,
        motivation: life.state.motivation,
        gigsCompleted: life.state.gigsCompleted,
      }),
      getRenderStats: () => {
        const prevRT = stage.renderer.getRenderTarget();
        stage.renderer.setRenderTarget(null);
        stage.renderer.info.reset();
        stage.renderer.render(stage.scene, camCtrl.camera);
        const calls = stage.renderer.info.render.calls;
        const triangles = stage.renderer.info.render.triangles;
        stage.renderer.setRenderTarget(prevRT);
        let shadowLights = 0;
        stage.scene.traverse((o) => { if (o.isLight && o.castShadow) shadowLights++; });
        return { calls, triangles, shadowLights };
      },
    },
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
      stage.office.setRainEnabled(enabled);
      if (currentEnv === 'office') stage._applyOfficeAtmosphere();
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
      saveActiveOutfit(false);
      life.onHairChanged(id, climate.getSnapshot());
    },
    toggleItem: async (id) => {
      const resToggle = await avatar.toggleItem(id);
      ui.syncEquipped(avatar.equippedIds);
      saveActiveOutfit(false);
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
      const targetPreset = id === 'room' && currentEnv === 'office' ? 'office' : id;
      ui.setActiveCameraPill(id);
      camCtrl.goToPreset(targetPreset, instant, id === 'room' || id === 'office' ? new THREE.Vector3(0, 0, 0) : avatar.root.position);
    },
    setCameraRaw: (pos, target) => {
      camCtrl.setRaw(pos, target);
    },
    setEnvironment: (env) => applyEnvironment(env),
    getWalkTarget: () => walkTarget ? [Number(walkTarget.x.toFixed(3)), Number(walkTarget.z.toFixed(3))] : null,
    cam: {
      getInfo: () => camCtrl.getDebugInfo(),
      setFocusY: (y, instant = true) => camCtrl.setFocusY(y, instant),
      focusZone: (zone, instant = false) => {
        camCtrl.focusAvatarZone(zone, avatar.root.position, instant);
        ui?.setActiveCameraPill(zone);
      },
      engageFollow: () => {
        camCtrl.engageFollow(avatar.root.position);
        ui?.setActiveCameraPill('full');
      },
      setJoystick: (x, y) => {
        freeWalkMode = true;
        joyX = Math.max(-1, Math.min(1, x));
        joyY = Math.max(-1, Math.min(1, y));
        ui?.setJoystickVisible(true);
        ui?.setWalkUIState(true, Math.hypot(avatar.root.position.x, avatar.root.position.z) > 0.35);
        if (Math.hypot(joyX, joyY) > 0.08) {
          camCtrl.engageFollow(avatar.root.position);
          ui?.setActiveCameraPill('full');
        }
      },
      setDrawerOpen: (expanded) => {
        const collapsed = !expanded;
        ui.panelEl.classList.toggle('is-collapsed', collapsed);
        document.body.classList.toggle('is-drawer-collapsed', collapsed);
        ui.drawerHandleEl?.setAttribute('aria-expanded', String(!collapsed));
        const hint = ui.drawerHandleEl?.querySelector('.handle-hint');
        if (hint) hint.textContent = collapsed ? 'expandir ▴' : 'recolher ▾';
        camCtrl.setMobileDrawerState(expanded, currentEnv);
      },
    },
  };
  window.__DARKAVATAR_APP__ = debugHandle;
  window.__NOIR_APP__ = debugHandle;

  const startTime = performance.now();
  let lastTime = startTime;
  const curVel = new THREE.Vector3();
  const headWorldTmp = new THREE.Vector3();
  const loop = (now) => {
    requestAnimationFrame(loop);
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    const elapsed = (now - startTime) / 1000;

    curVel.set(0, 0, 0);
    let isWalking = walkInPlace;

    let ix = joyX;
    let iy = joyY;
    if (keysPressed.size > 0) {
      if (keysPressed.has('KeyA') || keysPressed.has('ArrowLeft')) ix -= 1;
      if (keysPressed.has('KeyD') || keysPressed.has('ArrowRight')) ix += 1;
      if (keysPressed.has('KeyW') || keysPressed.has('ArrowUp')) iy -= 1;
      if (keysPressed.has('KeyS') || keysPressed.has('ArrowDown')) iy += 1;
    }
    const inputMag = Math.hypot(ix, iy);
    if (inputMag > 1) {
      ix /= inputMag;
      iy /= inputMag;
    }
    const hasManualInput = inputMag > 0.08 && !avatar.isSleeping;

    if (hasManualInput) {
      if (walkTarget) {
        walkTarget = null;
        walkArrive = null;
        stage.hideWalkMarker();
      }
      if (avatar.isWorking || life.state.isWorking) stopWorking('silent');
      cancelKnock();
      if (camCtrl.mode !== 'follow' && camCtrl.mode !== 'inspect') {
        camCtrl.engageFollow(avatar.root.position);
        ui?.setActiveCameraPill('full');
      }
      isWalking = true;
      const moveIntensity = Math.min(1, inputMag);
      walkMoveBlend += (moveIntensity - walkMoveBlend) * (1 - Math.exp(-9.0 * dt));
      const camYaw = camCtrl.getYaw();
      const fwdX = -Math.sin(camYaw);
      const fwdZ = -Math.cos(camYaw);
      const rightX = Math.cos(camYaw);
      const rightZ = -Math.sin(camYaw);
      const dirX = rightX * ix + fwdX * (-iy);
      const dirZ = rightZ * ix + fwdZ * (-iy);
      const dirLen = Math.hypot(dirX, dirZ) || 1;
      const step = walkSpeed * Math.max(0.32, moveIntensity) * dt;
      let nx = avatar.root.position.x + (dirX / dirLen) * step;
      let nz = avatar.root.position.z + (dirZ / dirLen) * step;
      if (currentEnv === 'office') {
        const c = stage.office.clampWalkPoint(nx, nz);
        nx = c.x;
        nz = c.z;
      } else if (currentEnv === 'bedroom') {
        const c = stage.bedroom.clampWalkPoint(nx, nz);
        nx = c.x;
        nz = c.z;
      } else if (currentEnv === 'acervo') {
        const c = stage.acervo.clampWalkPoint(nx, nz);
        nx = c.x;
        nz = c.z;
      } else {
        const r = Math.hypot(nx, nz);
        if (r > R_WALK) {
          nx *= R_WALK / r;
          nz *= R_WALK / r;
        }
      }
      const mx = nx - avatar.root.position.x;
      const mz = nz - avatar.root.position.z;
      avatar.root.position.x = nx;
      avatar.root.position.z = nz;
      curVel.set(mx / Math.max(dt, 1e-4), 0, mz / Math.max(dt, 1e-4));

      const desiredYaw = Math.atan2(dirX, dirZ);
      let diff = desiredYaw - avatar.root.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      avatar.root.rotation.y += diff * (1 - Math.exp(-9.0 * dt));

      stage.followTarget(avatar.root.position);
      const away = Math.hypot(avatar.root.position.x, avatar.root.position.z) > 0.35;
      ui.setWalkUIState(true, away);
      if (!manualMovingPrev) {
        manualMovingPrev = true;
        setAnimState('walk', 'Caminhando...');
      }
    } else if (walkTarget && !avatar.isSleeping) {
      manualMovingPrev = false;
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
        setAnimState('idle', freeWalkMode ? 'Modo livre ativo' : currentEnv === 'bedroom' ? 'No Quarto' : currentEnv === 'office' ? 'No Escritório' : currentEnv === 'acervo' ? 'No Acervo' : 'Mixamo Idle ativo');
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

        stage.followTarget(avatar.root.position);
        const away = Math.hypot(avatar.root.position.x, avatar.root.position.z) > 0.35;
        ui.setWalkUIState(true, away);
      }
    } else if (walkInPlace && !avatar.isSleeping) {
      manualMovingPrev = false;
      walkMoveBlend += (1.0 - walkMoveBlend) * (1 - Math.exp(-7.0 * dt));
    } else {
      if (manualMovingPrev) {
        manualMovingPrev = false;
        setAnimState('idle', freeWalkMode ? 'Modo livre ativo' : currentEnv === 'office' ? 'No Escritório' : currentEnv === 'acervo' ? 'No Acervo' : currentEnv === 'bedroom' ? 'No Quarto' : 'Mixamo Idle ativo');
      }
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
    avatar.applyWorkPose(dt, elapsed);
    if (currentEnv === 'office' && avatar.workBlend > 0.35) {
      stage.office?.setMouseOffset(avatar.workMouseOffset.x, avatar.workMouseOffset.z);
    }
    avatar.updateHeadLookAt(dt, camCtrl.camera.position, knockPhase === 'none' && !avatar.isSleeping && avatar.drinkBlend < 0.05);
    if (avatar.hairOptionId === 'longo' || avatar.hairOptionId === 'preso_rabo' || avatar.workBlend > 0.01) {
      avatar.root.updateMatrixWorld(true);
    }
    avatar.updateHairDynamics(dt, yawVel, accelLocalX, accelLocalZ, isWalking);
    avatar.applySleepPose(dt, elapsed);
    avatar.update(dt);
    avatar.updateCorrectiveShapes(dt, isWalking, knockPhase !== 'none');
    camCtrl.update(dt, avatar.root.position);
    stage.post?.updateDofState(dt, camCtrl.camera, avatar.getHeadWorldPosition(headWorldTmp), camCtrl.activePreset);
    stage.updateTreadmill(dt, currentEnv === 'closet' && walkInPlace && !walkTarget && !hasManualInput ? walkSpeed * walkMoveBlend : 0, avatar.root.rotation.y);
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
