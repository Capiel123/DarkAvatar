/**
 * DarkAvatar UI controller:
 * - Always-visible 50/50 Primary Mode Switcher: "Closet" | "Corpo & Rosto"
 * - 4-column Closet Sub-tabs (zero horizontal clipping!)
 * - 3D preview cards for hair options inside Corpo & Rosto
 * - Desktop collapsible sidebar + Mobile collapsible bottom drawer
 */
export class UIController {
  constructor(config, {
    onSelectCamera,
    onToggleItem,
    onSetAttachment,
    getAttachment,
    onSaveOutfit,
    onApplyOutfit,
    onSelectHair,
    onToggleBeard,
    onChangeMorph,
    onChangeSlider,
    onResetMorphs,
    onToggleWalk,
    onRecenter,
    onToggleBlackMirror,
    onTestKnock,
    onForceUpdate,
    onToggleStageMode,
    onSelectEnvironment,
    onFeed,
    onToggleSleep,
    onTalk,
    onSimulateNight,
    onToggleDialogsMuted,
    onToggleTimeOfDay,
    onToggleRain,
    onDrink,
    onSyncClimate,
    onToggleWork,
    onToggleCurtain,
    onToggleAc,
    onPersistActiveOutfit,
    onToggleNpcAutonomy,
    onChangeGfxQuality,
    onMobileDrawerToggle,
  }) {
    this.config = config;
    this.onSelectCamera = onSelectCamera;
    this.onToggleItem = onToggleItem;
    this.onSetAttachment = onSetAttachment;
    this.getAttachment = getAttachment;
    this.onSaveOutfit = onSaveOutfit;
    this.onApplyOutfit = onApplyOutfit;
    this.onSelectHair = onSelectHair;
    this.onToggleBeard = onToggleBeard;
    this.onChangeMorph = onChangeMorph;
    this.onChangeSlider = onChangeSlider;
    this.onResetMorphs = onResetMorphs;
    this.onToggleWalk = onToggleWalk;
    this.onRecenter = onRecenter;
    this.onToggleBlackMirror = onToggleBlackMirror;
    this.onTestKnock = onTestKnock;
    this.onForceUpdate = onForceUpdate;
    this.onToggleStageMode = onToggleStageMode;
    this.onSelectEnvironment = onSelectEnvironment;
    this.onFeed = onFeed;
    this.onToggleSleep = onToggleSleep;
    this.onTalk = onTalk;
    this.onSimulateNight = onSimulateNight;
    this.onToggleDialogsMuted = onToggleDialogsMuted;
    this.onToggleTimeOfDay = onToggleTimeOfDay;
    this.onDrink = onDrink;
    this.onSyncClimate = onSyncClimate;
    this.onToggleRain = onToggleRain;
    this.onToggleWork = onToggleWork;
    this.onToggleCurtain = onToggleCurtain;
    this.onToggleAc = onToggleAc;
    this.onPersistActiveOutfit = onPersistActiveOutfit;
    this.onToggleNpcAutonomy = onToggleNpcAutonomy;
    this.onChangeGfxQuality = onChangeGfxQuality;
    this.onMobileDrawerToggle = onMobileDrawerToggle;

    this.panelEl = document.getElementById('editor-panel');
    this.modeBtns = Array.from(document.querySelectorAll('.mode-btn'));
    this.subtabsEl = document.getElementById('closet-subtabs');
    this.closetFiltersEl = document.getElementById('closet-filters');
    this.accSubfiltersEl = document.getElementById('accessory-subfilters');
    this.closetGridEl = document.getElementById('closet-grid');
    this.outfitsPanelEl = document.getElementById('outfits-panel');
    this.outfitNameInputEl = document.getElementById('outfit-name-input');
    this.saveOutfitBtnEl = document.getElementById('save-outfit-btn');
    this.outfitsListEl = document.getElementById('outfits-list');
    this.bodyPanelEl = document.getElementById('body-panel');
    this.hairGridEl = document.getElementById('hair-grid');
    this.beardBtnEl = document.getElementById('beard-toggle');
    this.bmIdleToggleEl = document.getElementById('bm-idle-toggle');
    this.dialogsToggleEl = document.getElementById('dialogs-toggle');
    this.npcAutonomyToggleEl = document.getElementById('npc-autonomy-toggle');
    this.gfxQualityRowEl = document.getElementById('gfx-quality-row');
    this.applyOutfitBtnEl = document.getElementById('apply-outfit-btn');
    this.hairPresoVariantsEl = document.getElementById('hair-preso-variants');
    this.bmTestBtnEl = document.getElementById('bm-test-btn');
    this.forceUpdateBtnEl = document.getElementById('force-update-btn');
    this.updateLogBoxEl = document.getElementById('update-log-box');
    this.stageModeBtnEl = document.getElementById('stage-mode-btn');
    this.timeModeBtnEl = document.getElementById('time-mode-btn');
    this.rainToggleBtnEl = document.getElementById('rain-toggle-btn');
    this.roomCamBtnEl = document.querySelector('[data-camera="room"]');
    this.envBtns = Array.from(document.querySelectorAll('[data-env]'));
    this.sceneChipBtnEl = document.getElementById('scene-chip-btn');
    this.sceneMenuEl = document.getElementById('scene-menu');
    this.sceneChipLabelEl = document.getElementById('scene-chip-label');
    this.camChipBtnEl = document.getElementById('cam-chip-btn');
    this.camMenuEl = document.getElementById('cam-menu');
    this.camChipLabelEl = document.getElementById('cam-chip-label');
    this.walkJoystickEl = document.getElementById('walk-joystick');
    this.walkJoystickKnobEl = document.getElementById('walk-joystick-knob');
    this.acervoNavEl = document.getElementById('acervo-nav');
    this.rackPrevEl = document.getElementById('rack-prev');
    this.rackNextEl = document.getElementById('rack-next');
    this.sceneChipBtnEl?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.camMenuEl && !this.camMenuEl.hidden) {
        this.camMenuEl.hidden = true;
        this.camChipBtnEl?.setAttribute('aria-expanded', 'false');
      }
      const open = this.sceneMenuEl.hidden;
      this.sceneMenuEl.hidden = !open;
      this.sceneChipBtnEl.setAttribute('aria-expanded', String(open));
    });
    this.camChipBtnEl?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.sceneMenuEl && !this.sceneMenuEl.hidden) {
        this.sceneMenuEl.hidden = true;
        this.sceneChipBtnEl?.setAttribute('aria-expanded', 'false');
      }
      const open = this.camMenuEl.hidden;
      this.camMenuEl.hidden = !open;
      this.camChipBtnEl.setAttribute('aria-expanded', String(open));
    });
    document.addEventListener('pointerdown', (e) => {
      if (this.sceneMenuEl && !this.sceneMenuEl.hidden && !e.target.closest('#scene-chip')) {
        this.sceneMenuEl.hidden = true;
        this.sceneChipBtnEl?.setAttribute('aria-expanded', 'false');
      }
      if (this.camMenuEl && !this.camMenuEl.hidden && !e.target.closest('#cam-chip')) {
        this.camMenuEl.hidden = true;
        this.camChipBtnEl?.setAttribute('aria-expanded', 'false');
      }
    });
    this.acervoNavEl?.querySelectorAll('[data-acervo]').forEach((b) => {
      b.addEventListener('click', () => this.onAcervoShortcut?.(b.dataset.acervo));
    });
    this.rackPrevEl?.addEventListener('click', () => this.onRackSlide?.(1));
    this.rackNextEl?.addEventListener('click', () => this.onRackSlide?.(-1));
    this.lifeHudEl = document.getElementById('life-hud');
    this.lifeHudToggleEl = document.getElementById('life-hud-toggle');
    this.lifeHudBodyEl = document.getElementById('life-hud-body');
    this.lifeMoneyPillEl = document.getElementById('life-money-pill');
    this.lifeMiniStatusEl = document.getElementById('life-mini-status');
    this.lifeHungerValEl = document.getElementById('life-hunger-val');
    this.lifeHungerBarEl = document.getElementById('life-hunger-bar');
    this.lifeEnergyValEl = document.getElementById('life-energy-val');
    this.lifeEnergyBarEl = document.getElementById('life-energy-bar');
    this.lifeMoodValEl = document.getElementById('life-mood-val');
    this.lifeMoodBarEl = document.getElementById('life-mood-bar');
    this.lifeMotivationStatEl = document.getElementById('life-motivation-stat');
    this.lifeMotivationValEl = document.getElementById('life-motivation-val');
    this.lifeMotivationBarEl = document.getElementById('life-motivation-bar');
    this.lifeWorkBtnEl = document.getElementById('life-work-btn');
    this.lifeCurtainBtnEl = document.getElementById('life-curtain-btn');
    this.lifeAcBtnEl = document.getElementById('life-ac-btn');
    this.lifeFeedBtnEl = document.getElementById('life-feed-btn');
    this.lifeSleepBtnEl = document.getElementById('life-sleep-btn');
    this.lifeTalkBtnEl = document.getElementById('life-talk-btn');
    this.lifeNightBtnEl = document.getElementById('life-night-btn');
    this.lifeFoodPopoverEl = document.getElementById('life-food-popover');
    this.lifeHydrationValEl = document.getElementById('life-hydration-val');
    this.lifeHydrationBarEl = document.getElementById('life-hydration-bar');
    this.lifeDrinkBtnEl = document.getElementById('life-drink-btn');
    this.lifeDrinkPopoverEl = document.getElementById('life-drink-popover');
    this.lifeClimateBtnEl = document.getElementById('life-climate-btn');
    this.lifeClimateTextEl = document.getElementById('life-climate-text');
    this.deskPromptEl = document.getElementById('office-desk-prompt');
    this.deskPromptWorkBtnEl = document.getElementById('desk-prompt-work-btn');
    this.deskPromptCurtainBtnEl = document.getElementById('desk-prompt-curtain-btn');
    this.deskPromptCloseBtnEl = document.getElementById('desk-prompt-close-btn');
    this.workRewardToastEl = document.getElementById('work-reward-toast');
    this._rewardToastTimer = null;
    this._isLifeHudCollapsed = false;
    this.dialogEl = document.getElementById('avatar-dialog');
    this.dialogMoodEl = document.getElementById('dialog-mood-tag');
    this.dialogTextEl = document.getElementById('dialog-text');
    this.dialogCloseBtnEl = document.getElementById('dialog-close-btn');
    this.glassRippleEl = document.getElementById('glass-ripple');
    this._dialogFadeTimer = null;
    this._dialogHideTimer = null;
    this.slidersEl = document.getElementById('morph-sliders');
    this.resetBodyBtnEl = document.getElementById('reset-body-btn');
    this.drawerHandleEl = document.getElementById('mobile-drawer-handle');
    this.drawerLabelEl = document.getElementById('drawer-active-label');
    this.desktopToggleEl = document.getElementById('desktop-panel-toggle');
    this.animStatusEl = document.getElementById('anim-status');
    this.animToggleBtnEl = document.getElementById('anim-toggle-btn');
    this.animToggleLabelEl = document.getElementById('anim-toggle-label');
    this.recenterBtnEl = document.getElementById('recenter-btn');
    this.walkHintEl = document.getElementById('walk-hint');
    this.beltStatusEl = document.getElementById('belt-status');
    this.loadingOverlayEl = document.getElementById('loading-overlay');
    this.loadingTextEl = document.getElementById('loading-text');
    this.loadingFillEl = document.getElementById('loading-fill');
    this.errorToastEl = document.getElementById('error-toast');

    this.closetCategories = config.categories.filter((c) => c.type === 'closet');
    this.activeMode = 'closet';
    this.activeCategoryId = this.closetCategories[0]?.id || 'tronco';
    this.activeFilter = 'all'; // 'all' | 'owned' | 'favorites'
    this.activeAccSubfilter = 'all';
    this.activeHairId = config.hairOptions.find((h) => h.default)?.id || config.hairOptions[0]?.id;
    this.lastPresoVariant = 'preso_coque';
    this.equippedIds = new Set(config.items.filter((i) => i.defaultEquipped).map((i) => i.id));
    this.favoriteItemIds = this._loadFavoriteItems();
    this.savedOutfits = this._loadSavedOutfits();
    this.thumbUrls = new Map();
    this.hairThumbUrls = new Map();
    this.sliderInputs = new Map();
    this.cardEls = new Map();
    this.hairCardEls = new Map();

    this._bindStaticControls();
    this._renderSubtabs();
    this._renderAccessorySubfilters();
    this._renderHairCards();
    this._renderOutfitsList();
    this.setMode('closet');
  }

  _loadFavoriteItems() {
    try {
      const raw = localStorage.getItem('darkavatar_fav_items');
      return new Set(raw ? JSON.parse(raw) : []);
    } catch {
      return new Set();
    }
  }

  _saveFavoriteItems() {
    try {
      localStorage.setItem('darkavatar_fav_items', JSON.stringify(Array.from(this.favoriteItemIds)));
    } catch {}
  }

  _loadSavedOutfits() {
    try {
      const raw = localStorage.getItem('darkavatar_outfits');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  _persistSavedOutfits() {
    try {
      localStorage.setItem('darkavatar_outfits', JSON.stringify(this.savedOutfits));
    } catch {}
  }

  _bindStaticControls() {
    // Camera dropdown items
    document.querySelectorAll('[data-camera]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.camera;
        if (this.camMenuEl) this.camMenuEl.hidden = true;
        this.camChipBtnEl?.setAttribute('aria-expanded', 'false');
        this.setActiveCameraPill(id);
        this.onSelectCamera(id);
      });
    });

    // Primary Mode Switcher (Closet | Corpo & Rosto)
    this.modeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this._expandMobileDrawer();
        this.setMode(btn.dataset.mode);
      });
    });

    // Desktop sidebar toggle
    this.desktopToggleEl.addEventListener('click', () => {
      const hidden = this.panelEl.classList.toggle('is-hidden-desktop');
      document.body.classList.toggle('is-sidebar-hidden', hidden);
    });

    // Mobile drawer REAL drag-to-expand / drag-to-collapse handle (with tap fallback!)
    let dragStartY = null;
    let dragMoved = false;
    const setCollapsed = (collapsed) => {
      this.panelEl.classList.toggle('is-collapsed', collapsed);
      document.body.classList.toggle('is-drawer-collapsed', collapsed);
      this.drawerHandleEl.setAttribute('aria-expanded', String(!collapsed));
      const hint = this.drawerHandleEl.querySelector('.handle-hint');
      if (hint) hint.textContent = collapsed ? 'expandir ▴' : 'recolher ▾';
      this.onMobileDrawerToggle?.(collapsed);
    };
    this.drawerHandleEl.addEventListener('pointerdown', (e) => {
      dragStartY = e.clientY;
      dragMoved = false;
      try { this.drawerHandleEl.setPointerCapture(e.pointerId); } catch {}
    });
    this.drawerHandleEl.addEventListener('pointermove', (e) => {
      if (dragStartY === null) return;
      const dy = e.clientY - dragStartY;
      if (Math.abs(dy) > 10) {
        dragMoved = true;
        this.panelEl.style.transition = 'none';
        const clamped = Math.max(-140, Math.min(260, dy));
        this.panelEl.style.transform = `translateY(${clamped}px)`;
      }
    });
    const finishDrag = (e) => {
      if (dragStartY === null) return;
      const dy = (e?.clientY ?? dragStartY) - dragStartY;
      dragStartY = null;
      this.panelEl.style.transition = '';
      this.panelEl.style.transform = '';
      if (!dragMoved) {
        setCollapsed(!this.panelEl.classList.contains('is-collapsed'));
      } else if (dy > 42) {
        setCollapsed(true);
      } else if (dy < -42) {
        setCollapsed(false);
      }
    };
    this.drawerHandleEl.addEventListener('pointerup', finishDrag);
    this.drawerHandleEl.addEventListener('pointercancel', finishDrag);

    // Black Mirror 10s Idle Reaction toggle & Test button
    let bmOn = true;
    try {
      const saved = localStorage.getItem('darkavatar_blackmirror_idle');
      if (saved !== null) bmOn = saved === 'true';
    } catch {}
    this.setBlackMirrorState(bmOn);
    this.bmIdleToggleEl?.addEventListener('click', () => {
      const next = !this.bmIdleToggleEl.classList.contains('is-on');
      this.setBlackMirrorState(next);
      try { localStorage.setItem('darkavatar_blackmirror_idle', String(next)); } catch {}
      this.onToggleBlackMirror?.(next);
    });
    let dialogsMuted = false;
    try {
      const savedMuted = localStorage.getItem('darkavatar_dialogs_muted');
      if (savedMuted !== null) dialogsMuted = savedMuted === 'true';
    } catch {}
    this.setDialogsMutedState(dialogsMuted);
    this.dialogsToggleEl?.addEventListener('click', () => {
      const nextMuted = this.dialogsToggleEl.classList.contains('is-on');
      this.setDialogsMutedState(nextMuted);
      try { localStorage.setItem('darkavatar_dialogs_muted', String(nextMuted)); } catch {}
      if (nextMuted) this.hideDialog();
      this.onToggleDialogsMuted?.(nextMuted);
    });
    this.bmTestBtnEl?.addEventListener('click', () => {
      this.onTestKnock?.();
    });
    this.forceUpdateBtnEl?.addEventListener('click', () => {
      this.forceUpdateBtnEl.textContent = 'Atualizando...';
      this.onForceUpdate?.();
    });

    // Discreet Stage Mode toggle (Dark Black Mirror <-> Provador Neutro)
    this.stageMode = 'dark';
    try {
      const savedMode = localStorage.getItem('darkavatar_stage_mode');
      if (savedMode === 'fitting' || savedMode === 'dark') this.stageMode = savedMode;
    } catch {}
    this.setStageModeLabel(this.stageMode);
    this.stageModeBtnEl?.addEventListener('click', () => {
      this.stageMode = this.stageMode === 'fitting' ? 'dark' : 'fitting';
      this.setStageModeLabel(this.stageMode);
      try { localStorage.setItem('darkavatar_stage_mode', this.stageMode); } catch {}
      this.onToggleStageMode?.(this.stageMode);
    });

    // Bedroom Time-of-Day toggle (Entardecer <-> Noite)
    this.timeOfDay = 'dusk';
    try {
      const savedTime = localStorage.getItem('darkavatar_room_time');
      if (savedTime === 'night' || savedTime === 'dusk' || savedTime === 'day') this.timeOfDay = savedTime;
    } catch {}
    this.setTimeOfDayState(this.timeOfDay);
    this.timeModeBtnEl?.addEventListener('click', () => {
      // Ciclo: auto (relógio real) → dia → entardecer → noite → auto
      const isAutoNow = this.timeModeBtnEl.textContent.startsWith('●');
      const order = ['day', 'dusk', 'night'];
      let next;
      if (isAutoNow) next = 'day';
      else if (this.timeOfDay === 'night') next = 'auto';
      else next = order[(order.indexOf(this.timeOfDay) + 1) % 3];
      if (next !== 'auto') {
        this.timeOfDay = next;
        this.setTimeOfDayState(next);
        try { localStorage.setItem('darkavatar_room_time', next); } catch {}
      }
      this.onToggleTimeOfDay?.(next);
    });

    // Bedroom Rain toggle (default ON)
    this.rainEnabled = true;
    try {
      const savedRain = localStorage.getItem('darkavatar_room_rain');
      if (savedRain !== null) this.rainEnabled = savedRain === 'true';
    } catch {}
    this.setRainState(this.rainEnabled);
    this.rainToggleBtnEl?.addEventListener('click', () => {
      this.rainEnabled = !this.rainEnabled;
      this.setRainState(this.rainEnabled);
      try { localStorage.setItem('darkavatar_room_rain', String(this.rainEnabled)); } catch {}
      this.onToggleRain?.(this.rainEnabled);
    });

    // Beard toggle
    this.beardBtnEl.addEventListener('click', () => {
      const isOn = !this.beardBtnEl.classList.contains('is-on');
      this.setBeardState(isOn);
      this.onToggleBeard(isOn);
    });

    // Reset body morphs / bipolar sliders back to center (Normal)
    this.resetBodyBtnEl.addEventListener('click', () => {
      this.onResetMorphs();
      for (const { input, valEl, isBipolar, midLabel } of this.sliderInputs.values()) {
        input.value = '0';
        if (isBipolar) {
          this._updateBipolarTrack(input, 0);
          valEl.textContent = midLabel || 'Normal';
        } else {
          valEl.textContent = '0%';
        }
      }
    });

    // Manual Idle / Walk toggle button in footer
    this.animToggleBtnEl?.addEventListener('click', () => {
      this.onToggleWalk?.();
    });

    // Recenter button when avatar walks away from stage origin
    this.recenterBtnEl?.addEventListener('click', () => {
      this.onRecenter?.();
    });

    // Closet filter pills (Todos / No Guarda-Roupa / Favoritos)
    document.querySelectorAll('[data-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeFilter = btn.dataset.filter;
        document.querySelectorAll('[data-filter]').forEach((b) => {
          b.classList.toggle('is-active', b.dataset.filter === this.activeFilter);
        });
        this._renderClosetCards(this.activeCategoryId);
      });
    });

    // Save current outfit (Fits-style)
    this.saveOutfitBtnEl?.addEventListener('click', () => {
      const state = this.onSaveOutfit?.();
      if (!state) return;
      const rawName = (this.outfitNameInputEl?.value || '').trim();
      const name = rawName || `Look #${this.savedOutfits.length + 1}`;
      this.savedOutfits.unshift({
        id: `outfit_${Date.now()}`,
        name,
        favorite: false,
        itemCount: (state.equippedIds || []).length,
        state,
      });
      if (this.outfitNameInputEl) this.outfitNameInputEl.value = '';
      this._persistSavedOutfits();
      this._renderOutfitsList();
    });

    // Environment switcher (Dark | Quarto | Escritório | Acervo)
    this.envBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const env = ['bedroom', 'acervo', 'office'].includes(btn.dataset.env) ? btn.dataset.env : 'closet';
        this.sceneMenuEl && (this.sceneMenuEl.hidden = true);
        this.sceneChipBtnEl?.setAttribute('aria-expanded', 'false');
        this.setActiveEnvironment(env);
        this.onSelectEnvironment?.(env);
      });
    });

    // Collapsible Life HUD toggle (works on mobile & desktop!)
    let lifeCollapsed = false;
    try {
      lifeCollapsed = localStorage.getItem('darkavatar_life_hud_collapsed') === 'true';
    } catch {}
    this.setLifeHudCollapsed(lifeCollapsed);
    this.lifeHudToggleEl?.addEventListener('click', () => {
      this.setLifeHudCollapsed(!this._isLifeHudCollapsed);
    });

    // Office actions & contextual desk prompt
    this.lifeWorkBtnEl?.addEventListener('click', () => this.onToggleWork?.());
    this.lifeCurtainBtnEl?.addEventListener('click', () => this.onToggleCurtain?.());
    this.lifeAcBtnEl?.addEventListener('click', () => this.onToggleAc?.());
    this.deskPromptWorkBtnEl?.addEventListener('click', () => {
      this.hideOfficeDeskPrompt();
      this.onToggleWork?.();
    });
    this.deskPromptCurtainBtnEl?.addEventListener('click', () => {
      this.onToggleCurtain?.();
    });
    this.deskPromptCloseBtnEl?.addEventListener('click', () => {
      this.hideOfficeDeskPrompt();
    });

    // Life HUD actions
    this.lifeFeedBtnEl?.addEventListener('click', () => {
      if (!this.lifeFoodPopoverEl) return;
      if (this.lifeDrinkPopoverEl) this.lifeDrinkPopoverEl.hidden = true;
      this.lifeFoodPopoverEl.hidden = !this.lifeFoodPopoverEl.hidden;
    });
    this.lifeDrinkBtnEl?.addEventListener('click', () => {
      if (!this.lifeDrinkPopoverEl) return;
      if (this.lifeFoodPopoverEl) this.lifeFoodPopoverEl.hidden = true;
      this.lifeDrinkPopoverEl.hidden = !this.lifeDrinkPopoverEl.hidden;
    });
    document.querySelectorAll('[data-drink]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.lifeDrinkPopoverEl) this.lifeDrinkPopoverEl.hidden = true;
        this.onDrink?.(btn.dataset.drink);
      });
    });
    this.lifeClimateBtnEl?.addEventListener('click', () => this.onSyncClimate?.());
    document.querySelectorAll('[data-meal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.lifeFoodPopoverEl) this.lifeFoodPopoverEl.hidden = true;
        this.onFeed?.(btn.dataset.meal);
      });
    });
    this.lifeSleepBtnEl?.addEventListener('click', () => {
      this.onToggleSleep?.();
    });
    this.lifeTalkBtnEl?.addEventListener('click', () => {
      this.onTalk?.();
    });
    this.lifeNightBtnEl?.addEventListener('click', () => {
      this.onSimulateNight?.(8);
    });
    this.applyOutfitBtnEl?.addEventListener('click', () => {
      this.onPersistActiveOutfit?.();
      if (this._saveBtnTimer) clearTimeout(this._saveBtnTimer);
      this.applyOutfitBtnEl.textContent = 'Salvo ✓';
      this.applyOutfitBtnEl.classList.add('is-saved');
      this._saveBtnTimer = setTimeout(() => {
        if (!this.applyOutfitBtnEl) return;
        this.applyOutfitBtnEl.textContent = 'Salvar visual';
        this.applyOutfitBtnEl.classList.remove('is-saved');
      }, 1800);
    });
    this.npcAutonomyToggleEl?.addEventListener('click', () => {
      const nextOn = !this.npcAutonomyToggleEl.classList.contains('is-on');
      this.setNpcAutonomyState(nextOn);
      this.onToggleNpcAutonomy?.(nextOn);
    });
    this.gfxQualityRowEl?.querySelectorAll('[data-gfx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.gfx;
        this.setGfxQualityState(mode);
        this.onChangeGfxQuality?.(mode);
      });
    });
    this.hairPresoVariantsEl?.querySelectorAll('[data-hair-variant]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const vid = btn.dataset.hairVariant;
        if (!vid || this.activeHairId === vid) return;
        this.lastPresoVariant = vid;
        this.setActiveHair(vid);
        await this.onSelectHair(vid);
      });
    });
    this.dialogCloseBtnEl?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.hideDialog();
    });
    this.dialogEl?.addEventListener('click', () => {
      this.hideDialog();
    });
  }

  _renderAccessorySubfilters() {
    if (!this.accSubfiltersEl) return;
    this.accSubfiltersEl.innerHTML = '';
    for (const sf of this.config.accessorySubfilters || []) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `filter-pill${sf.id === this.activeAccSubfilter ? ' is-active' : ''}`;
      btn.dataset.accSub = sf.id;
      btn.textContent = sf.label;
      btn.addEventListener('click', () => {
        this.activeAccSubfilter = sf.id;
        this.accSubfiltersEl.querySelectorAll('[data-acc-sub]').forEach((b) => {
          b.classList.toggle('is-active', b.dataset.accSub === sf.id);
        });
        this._renderClosetCards(this.activeCategoryId);
      });
      this.accSubfiltersEl.appendChild(btn);
    }
  }

  _renderOutfitsList() {
    if (!this.outfitsListEl) return;
    this.outfitsListEl.innerHTML = '';
    if (!this.savedOutfits.length) {
      const empty = document.createElement('div');
      empty.className = 'card-sub';
      empty.textContent = 'Nenhum look salvo ainda. Monte seu visual no Closet e clique em "Salvar Look".';
      this.outfitsListEl.appendChild(empty);
      return;
    }
    const sorted = [...this.savedOutfits].sort((a, b) => Number(Boolean(b.favorite)) - Number(Boolean(a.favorite)));
    for (const outfit of sorted) {
      const card = document.createElement('div');
      card.className = 'outfit-card';

      const info = document.createElement('div');
      info.className = 'outfit-card-info';
      const nm = document.createElement('span');
      nm.className = 'outfit-card-name';
      nm.textContent = outfit.name;
      const meta = document.createElement('span');
      meta.className = 'outfit-card-meta';
      meta.textContent = `${outfit.itemCount || outfit.state?.equippedIds?.length || 0} peças`;
      info.append(nm, meta);

      const acts = document.createElement('div');
      acts.className = 'outfit-card-actions';

      const wearBtn = document.createElement('button');
      wearBtn.type = 'button';
      wearBtn.className = 'outfit-act-btn is-primary';
      wearBtn.textContent = 'Vestir';
      wearBtn.addEventListener('click', async () => {
        wearBtn.textContent = '...';
        try {
          await this.onApplyOutfit?.(outfit.state);
        } finally {
          wearBtn.textContent = 'Vestir';
        }
      });

      const favBtn = document.createElement('button');
      favBtn.type = 'button';
      favBtn.className = `outfit-act-btn${outfit.favorite ? ' is-fav' : ''}`;
      favBtn.textContent = outfit.favorite ? '★' : '☆';
      favBtn.title = 'Favoritar outfit';
      favBtn.addEventListener('click', () => {
        outfit.favorite = !outfit.favorite;
        this._persistSavedOutfits();
        this._renderOutfitsList();
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'outfit-act-btn';
      delBtn.textContent = '×';
      delBtn.title = 'Excluir outfit';
      delBtn.addEventListener('click', () => {
        this.savedOutfits = this.savedOutfits.filter((o) => o.id !== outfit.id);
        this._persistSavedOutfits();
        this._renderOutfitsList();
      });

      acts.append(wearBtn, favBtn, delBtn);
      card.append(info, acts);
      this.outfitsListEl.appendChild(card);
    }
  }

  _expandMobileDrawer() {
    if (this.panelEl.classList.contains('is-collapsed')) {
      this.panelEl.classList.remove('is-collapsed');
      document.body.classList.remove('is-drawer-collapsed');
      this.drawerHandleEl.setAttribute('aria-expanded', 'true');
      const hint = this.drawerHandleEl.querySelector('.handle-hint');
      if (hint) hint.textContent = 'recolher ▾';
      this.onMobileDrawerToggle?.(false);
    }
  }

  _renderSubtabs() {
    this.subtabsEl.innerHTML = '';
    for (const cat of this.closetCategories) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tab-btn';
      btn.role = 'tab';
      btn.dataset.category = cat.id;
      btn.textContent = cat.label;
      btn.addEventListener('click', () => {
        this._expandMobileDrawer();
        this.setActiveCategory(cat.id);
      });
      this.subtabsEl.appendChild(btn);
    }
  }

  _isPresoId(hairId) {
    return hairId === 'preso_coque' || hairId === 'preso_rabo';
  }

  _presoSubtitle(variantId) {
    return variantId === 'preso_rabo' ? 'Rabo · Xuxinha Cetim' : 'Coque · Xuxinha Cetim';
  }

  _renderHairCards() {
    this.hairGridEl.innerHTML = '';
    this.hairCardEls.clear();

    const entries = [];
    let presoAdded = false;
    for (const opt of this.config.hairOptions) {
      if (opt.group === 'preso') {
        if (!presoAdded) {
          presoAdded = true;
          entries.push({
            id: 'preso',
            label: 'Cabelo Preso',
            subtitle: this._presoSubtitle(this.lastPresoVariant),
            isPresoGroup: true,
          });
        }
        continue;
      }
      entries.push(opt);
    }

    for (const opt of entries) {
      const isSelected = opt.isPresoGroup
        ? this._isPresoId(this.activeHairId)
        : opt.id === this.activeHairId;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `garment-card${isSelected ? ' is-equipped' : ''}`;
      card.dataset.hairId = opt.id;
      card.setAttribute('role', 'radio');
      card.setAttribute('aria-checked', String(isSelected));

      const wrap = document.createElement('div');
      wrap.className = 'card-thumb-wrap';
      const thumbKey = opt.isPresoGroup ? this.lastPresoVariant : opt.id;
      const url = this.hairThumbUrls.get(thumbKey) || (opt.isPresoGroup ? this.hairThumbUrls.get('preso_coque') : null);
      if (url) {
        const img = document.createElement('img');
        img.src = url;
        img.alt = opt.label;
        wrap.appendChild(img);
      } else {
        const skel = document.createElement('div');
        skel.className = 'thumb-skeleton';
        wrap.appendChild(skel);
      }

      const badge = document.createElement('span');
      badge.className = 'equipped-badge';
      badge.setAttribute('aria-hidden', 'true');
      wrap.appendChild(badge);

      const meta = document.createElement('div');
      meta.className = 'card-meta';
      const nm = document.createElement('span');
      nm.className = 'card-name';
      nm.textContent = opt.label;
      meta.appendChild(nm);
      if (opt.subtitle) {
        const sub = document.createElement('span');
        sub.className = 'card-sub';
        sub.textContent = opt.subtitle;
        meta.appendChild(sub);
      }

      card.append(wrap, meta);
      card.addEventListener('click', async () => {
        const targetId = opt.isPresoGroup ? this.lastPresoVariant : opt.id;
        if (this.activeHairId === targetId) {
          if (opt.isPresoGroup && this.hairPresoVariantsEl) this.hairPresoVariantsEl.hidden = false;
          return;
        }
        this.setActiveHair(targetId);
        card.classList.add('is-loading');
        try {
          await this.onSelectHair(targetId);
        } finally {
          card.classList.remove('is-loading');
        }
      });

      this.hairGridEl.appendChild(card);
      this.hairCardEls.set(opt.id, card);
    }
    this._syncPresoVariantUI();
  }

  _syncPresoVariantUI() {
    const isPreso = this._isPresoId(this.activeHairId);
    if (isPreso) this.lastPresoVariant = this.activeHairId;
    if (this.hairPresoVariantsEl) {
      this.hairPresoVariantsEl.hidden = !isPreso;
      this.hairPresoVariantsEl.querySelectorAll('[data-hair-variant]').forEach((b) => {
        b.classList.toggle('is-active', b.dataset.hairVariant === this.lastPresoVariant);
      });
    }
    const presoCard = this.hairCardEls.get('preso');
    if (presoCard) {
      const sub = presoCard.querySelector('.card-sub');
      if (sub) sub.textContent = this._presoSubtitle(this.lastPresoVariant);
      const url = this.hairThumbUrls.get(this.lastPresoVariant);
      if (url) {
        const wrap = presoCard.querySelector('.card-thumb-wrap');
        if (wrap) {
          wrap.querySelector('.thumb-skeleton')?.remove();
          let img = wrap.querySelector('img');
          if (!img) {
            img = document.createElement('img');
            img.alt = 'Cabelo Preso';
            wrap.insertBefore(img, wrap.firstChild);
          }
          img.src = url;
        }
      }
    }
  }

  setActiveHair(hairId) {
    this.activeHairId = hairId;
    const isPreso = this._isPresoId(hairId);
    if (isPreso) this.lastPresoVariant = hairId;
    for (const [id, card] of this.hairCardEls.entries()) {
      const active = id === 'preso' ? isPreso : id === hairId;
      card.classList.toggle('is-equipped', active);
      card.setAttribute('aria-checked', String(active));
    }
    this._syncPresoVariantUI();
  }

  setHairThumbnail(hairId, dataUrl) {
    this.hairThumbUrls.set(hairId, dataUrl);
    if (this._isPresoId(hairId)) {
      if (hairId === this.lastPresoVariant || !this.hairCardEls.get('preso')?.querySelector('img')) {
        this._syncPresoVariantUI();
      }
      return;
    }
    const card = this.hairCardEls.get(hairId);
    if (!card) return;
    const wrap = card.querySelector('.card-thumb-wrap');
    if (!wrap) return;
    wrap.querySelector('.thumb-skeleton')?.remove();
    let img = wrap.querySelector('img');
    if (!img) {
      img = document.createElement('img');
      img.alt = this.config.hairOptions.find((h) => h.id === hairId)?.label || hairId;
      wrap.insertBefore(img, wrap.firstChild);
    }
    img.src = dataUrl;
  }

  syncBodySliders(values = {}) {
    for (const [k, v] of Object.entries(values || {})) {
      const entry = this.sliderInputs.get(k);
      if (!entry) continue;
      entry.input.value = String(v);
      if (entry.isBipolar) {
        this._updateBipolarTrack(entry.input, Number(v) || 0);
        entry.valEl.textContent = this._formatBipolarLabel(Number(v) || 0, entry.midLabel);
      } else {
        entry.valEl.textContent = `${Math.round((Number(v) || 0) * 100)}%`;
      }
    }
  }

  setNpcAutonomyState(enabled) {
    if (!this.npcAutonomyToggleEl) return;
    const on = Boolean(enabled);
    this.npcAutonomyToggleEl.classList.toggle('is-on', on);
    this.npcAutonomyToggleEl.setAttribute('aria-pressed', String(on));
    const txt = this.npcAutonomyToggleEl.querySelector('.switch-text');
    if (txt) txt.textContent = on ? 'Ativa' : 'Inativa';
  }

  setGfxQualityState(mode) {
    if (!this.gfxQualityRowEl) return;
    const mapped = mode === 'balanced' ? 'high' : mode === 'off' ? 'low' : mode;
    const m = mapped === 'max' || mapped === 'high' || mapped === 'low' ? mapped : 'auto';
    this.gfxQualityRowEl.querySelectorAll('[data-gfx]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.gfx === m);
    });
  }

  _updateBipolarTrack(input, value) {
    const pct = (value + 1) * 50;
    const start = Math.min(50, pct);
    const end = Math.max(50, pct);
    input.style.setProperty('--fill-start', `${start.toFixed(1)}%`);
    input.style.setProperty('--fill-end', `${end.toFixed(1)}%`);
  }

  _formatBipolarLabel(value, midLabel = 'Normal') {
    const pct = Math.round(value * 100);
    if (Math.abs(pct) < 2) return midLabel;
    return pct > 0 ? `+${pct}%` : `${pct}%`;
  }

  renderBodyMorphSliders(slidersOrMorphs) {
    this.slidersEl.innerHTML = '';
    this.sliderInputs.clear();
    if (!slidersOrMorphs.length) {
      const empty = document.createElement('div');
      empty.className = 'card-sub';
      empty.textContent = 'Nenhum Shape Key corporal encontrado.';
      this.slidersEl.appendChild(empty);
      return;
    }

    for (const item of slidersOrMorphs) {
      const isBipolar = Boolean(item.negKey && item.posKey);
      const keyId = isBipolar ? item.id : item.key;
      const row = document.createElement('div');
      row.className = 'slider-row';

      const head = document.createElement('div');
      head.className = 'slider-head';
      const lab = document.createElement('label');
      lab.htmlFor = `morph-${keyId}`;
      lab.textContent = item.label;
      const valEl = document.createElement('span');
      valEl.className = 'slider-val';
      valEl.textContent = isBipolar ? (item.midLabel || 'Normal') : '0%';
      head.append(lab, valEl);

      const input = document.createElement('input');
      input.type = 'range';
      input.id = `morph-${keyId}`;
      input.className = 'slider-input';
      input.dataset.morphKey = keyId;
      input.min = isBipolar ? '-1' : '0';
      input.max = '1';
      input.step = isBipolar ? '0.02' : '0.01';
      input.value = '0';

      if (isBipolar) {
        const wrap = document.createElement('div');
        wrap.className = 'slider-track-wrap';
        const tick = document.createElement('span');
        tick.className = 'slider-center-tick';
        tick.setAttribute('aria-hidden', 'true');
        this._updateBipolarTrack(input, 0);
        wrap.append(tick, input);

        const ends = document.createElement('div');
        ends.className = 'slider-ends';
        const eNeg = document.createElement('span');
        eNeg.textContent = item.negLabel || 'Menor';
        const eMid = document.createElement('span');
        eMid.className = 'is-mid';
        eMid.textContent = item.midLabel || 'Normal';
        const ePos = document.createElement('span');
        ePos.textContent = item.posLabel || 'Maior';
        ends.append(eNeg, eMid, ePos);

        input.addEventListener('input', () => {
          const v = Number(input.value);
          valEl.textContent = this._formatBipolarLabel(v, item.midLabel || 'Normal');
          this._updateBipolarTrack(input, v);
          this.onChangeSlider?.(item.id, v);
        });

        row.append(head, wrap, ends);
      } else {
        input.addEventListener('input', () => {
          const v = Number(input.value);
          valEl.textContent = `${Math.round(v * 100)}%`;
          this.onChangeMorph?.(item.key, v);
        });
        row.append(head, input);
      }

      this.slidersEl.appendChild(row);
      this.sliderInputs.set(keyId, { input, valEl, isBipolar, midLabel: item.midLabel || 'Normal' });
    }
  }

  setWalkUIState(isWalking, isAwayFromOrigin = false) {
    if (this.animToggleBtnEl) {
      this.animToggleBtnEl.classList.toggle('is-active', isWalking);
    }
    if (this.animToggleLabelEl) {
      this.animToggleLabelEl.textContent = isWalking ? 'Parar' : 'Andar';
    } else if (this.animToggleBtnEl) {
      this.animToggleBtnEl.textContent = isWalking ? 'Parar' : 'Andar';
    }
    if (this.recenterBtnEl) {
      this.recenterBtnEl.hidden = !isAwayFromOrigin;
    }
  }

  fadeWalkHint() {
    this.walkHintEl?.classList.add('is-faded');
  }

  setJoystickVisible(visible) {
    if (!this.walkJoystickEl) return;
    const show = Boolean(visible);
    this.walkJoystickEl.hidden = !show;
    if (!show && this.walkJoystickKnobEl) {
      this.walkJoystickKnobEl.style.transform = 'translate3d(0px, 0px, 0px)';
    }
  }

  setActiveCameraPill(id) {
    const normalized = id === 'office' ? 'room' : id;
    document.querySelectorAll('[data-camera]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.camera === normalized);
    });
    if (this.camChipLabelEl) {
      const labels = {
        full: 'Corpo',
        upper: 'Rosto',
        feet: 'Pés',
        room: 'Sala',
      };
      if (labels[normalized]) this.camChipLabelEl.textContent = labels[normalized];
    }
  }

  setMode(mode) {
    this.activeMode = mode === 'character' ? 'character' : mode === 'outfits' ? 'outfits' : 'closet';
    document.body.classList.toggle('is-drawer-tall', this.activeMode !== 'closet');

    this.modeBtns.forEach((btn) => {
      const active = btn.dataset.mode === this.activeMode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });

    const showCloset = this.activeMode === 'closet';
    const showOutfits = this.activeMode === 'outfits';
    const showBody = this.activeMode === 'character';

    this.subtabsEl.hidden = !showCloset;
    this.subtabsEl.classList.toggle('is-panel-hidden', !showCloset);
    if (this.closetFiltersEl) {
      this.closetFiltersEl.hidden = !showCloset;
      this.closetFiltersEl.classList.toggle('is-panel-hidden', !showCloset);
    }
    this.closetGridEl.hidden = !showCloset;
    this.closetGridEl.classList.toggle('is-panel-hidden', !showCloset);

    if (this.outfitsPanelEl) {
      this.outfitsPanelEl.hidden = !showOutfits;
      this.outfitsPanelEl.classList.toggle('is-panel-hidden', !showOutfits);
    }
    this.bodyPanelEl.hidden = !showBody;
    this.bodyPanelEl.classList.toggle('is-panel-hidden', !showBody);

    if (showBody) {
      if (this.drawerLabelEl) this.drawerLabelEl.textContent = 'Corpo & Rosto';
    } else if (showOutfits) {
      if (this.drawerLabelEl) this.drawerLabelEl.textContent = 'Outfits Salvos';
      this._renderOutfitsList();
    } else {
      this.setActiveCategory(this.activeCategoryId);
    }
  }

  setActiveCategory(catId) {
    if (catId === 'corpo') {
      this.setMode('character');
      return;
    }
    if (catId === 'outfits') {
      this.setMode('outfits');
      return;
    }
    this.activeCategoryId = catId;
    const cat = this.closetCategories.find((c) => c.id === catId);
    if (this.drawerLabelEl && cat) this.drawerLabelEl.textContent = `Closet · ${cat.label}`;
    if (this.accSubfiltersEl) {
      this.accSubfiltersEl.hidden = catId !== 'acessorios';
    }

    this.subtabsEl.querySelectorAll('.tab-btn').forEach((b) => {
      const active = b.dataset.category === catId;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-selected', String(active));
    });

    if (this.activeMode === 'closet') {
      this._renderClosetCards(catId);
    }
  }

  _renderClosetCards(catId) {
    this.closetGridEl.innerHTML = '';
    this.cardEls.clear();
    let items = this.config.items.filter((it) => it.category === catId);
    if (catId === 'acessorios' && this.activeAccSubfilter !== 'all') {
      items = items.filter((it) => it.subCategory === this.activeAccSubfilter);
    }
    if (this.activeFilter === 'owned') {
      items = items.filter((it) => it.owned !== false);
    } else if (this.activeFilter === 'favorites') {
      items = items.filter((it) => this.favoriteItemIds.has(it.id));
    }

    if (!items.length) {
      const empty = document.createElement('div');
      empty.className = 'card-sub';
      empty.textContent = 'Nenhuma peça neste filtro.';
      this.closetGridEl.appendChild(empty);
      return;
    }

    for (const item of items) {
      const cardWrap = document.createElement('div');
      cardWrap.className = 'garment-card-wrap';

      const card = document.createElement('button');
      card.type = 'button';
      card.className = `garment-card${this.equippedIds.has(item.id) ? ' is-equipped' : ''}`;
      card.dataset.itemId = item.id;

      // Favorite star button
      const favBtn = document.createElement('span');
      const isFav = this.favoriteItemIds.has(item.id);
      favBtn.className = `fav-star-btn${isFav ? ' is-fav' : ''}`;
      favBtn.textContent = isFav ? '★' : '☆';
      favBtn.title = 'Favoritar peça';
      favBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.favoriteItemIds.has(item.id)) {
          this.favoriteItemIds.delete(item.id);
        } else {
          this.favoriteItemIds.add(item.id);
        }
        this._saveFavoriteItems();
        this._renderClosetCards(this.activeCategoryId);
      });
      card.appendChild(favBtn);

      const wrap = document.createElement('div');
      wrap.className = 'card-thumb-wrap';
      const thumbUrl = this.thumbUrls.get(item.id);
      if (thumbUrl) {
        const img = document.createElement('img');
        img.src = thumbUrl;
        img.alt = item.name;
        wrap.appendChild(img);
      } else {
        const skel = document.createElement('div');
        skel.className = 'thumb-skeleton';
        wrap.appendChild(skel);
      }

      const badge = document.createElement('span');
      badge.className = 'equipped-badge';
      badge.setAttribute('aria-hidden', 'true');
      wrap.appendChild(badge);

      const meta = document.createElement('div');
      meta.className = 'card-meta';
      const nm = document.createElement('span');
      nm.className = 'card-name';
      nm.textContent = item.name;
      meta.appendChild(nm);

      const subText = [item.brand, item.itemType].filter(Boolean).join(' · ') || item.subtitle;
      if (subText) {
        const sub = document.createElement('span');
        sub.className = 'card-sub';
        sub.textContent = subText;
        meta.appendChild(sub);
      }

      // Classification tags: metal, fabric, owned
      const tags = document.createElement('div');
      tags.className = 'card-tags';
      if (item.metal) {
        const t = document.createElement('span');
        t.className = 'card-tag is-metal';
        t.textContent = item.metal;
        tags.appendChild(t);
      } else if (item.fabric) {
        const t = document.createElement('span');
        t.className = 'card-tag';
        t.textContent = item.fabric;
        tags.appendChild(t);
      }
      if (item.owned) {
        const t = document.createElement('span');
        t.className = 'card-tag is-owned';
        t.textContent = '✓ Meu';
        tags.appendChild(t);
      }
      meta.appendChild(tags);

      card.append(wrap, meta);
      card.addEventListener('click', async () => {
        card.classList.add('is-loading');
        try {
          await this.onToggleItem(item.id);
          this._renderClosetCards(this.activeCategoryId);
        } finally {
          card.classList.remove('is-loading');
        }
      });

      cardWrap.appendChild(card);

      // Inline wrist / finger placement selector for modular hand accessories!
      if (item.attachMode === 'wrist' || item.attachMode === 'finger') {
        const att = this.getAttachment?.(item.id) || item.defaultAttach || { side: 'left', finger: 'index' };
        const ctrl = document.createElement('div');
        ctrl.className = 'attach-controls';

        const sideRow = document.createElement('div');
        sideRow.className = 'attach-row';
        for (const [sKey, sLabel] of [['left', 'Esq'], ['right', 'Dir']]) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = `attach-btn${att.side === sKey ? ' is-active' : ''}`;
          b.textContent = item.attachMode === 'wrist' ? `Pulso ${sLabel}` : `Mão ${sLabel}`;
          b.addEventListener('click', async () => {
            await this.onSetAttachment?.(item.id, { side: sKey });
            this._renderClosetCards(this.activeCategoryId);
          });
          sideRow.appendChild(b);
        }
        ctrl.appendChild(sideRow);

        if (item.attachMode === 'finger') {
          const fRow = document.createElement('div');
          fRow.className = 'attach-row';
          for (const [fKey, fLabel] of [['thumb', 'Pol'], ['index', 'Ind'], ['middle', 'Méd'], ['ring', 'Ane'], ['pinky', 'Min']]) {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = `attach-btn${att.finger === fKey ? ' is-active' : ''}`;
            b.textContent = fLabel;
            b.addEventListener('click', async () => {
              await this.onSetAttachment?.(item.id, { finger: fKey });
              this._renderClosetCards(this.activeCategoryId);
            });
            fRow.appendChild(b);
          }
          ctrl.appendChild(fRow);
        }

        cardWrap.appendChild(ctrl);
      }

      this.closetGridEl.appendChild(cardWrap);
      this.cardEls.set(item.id, card);
    }
  }

  setItemThumbnail(id, dataUrl) {
    this.thumbUrls.set(id, dataUrl);
    const card = this.cardEls.get(id);
    if (!card) return;
    const wrap = card.querySelector('.card-thumb-wrap');
    if (!wrap) return;
    wrap.querySelector('.thumb-skeleton')?.remove();
    let img = wrap.querySelector('img');
    if (!img) {
      img = document.createElement('img');
      img.alt = this.config.items.find((i) => i.id === id)?.name || id;
      wrap.insertBefore(img, wrap.firstChild);
    }
    img.src = dataUrl;
  }

  syncEquipped(equippedIdsSet) {
    this.equippedIds = new Set(equippedIdsSet);
    for (const [id, card] of this.cardEls.entries()) {
      card.classList.toggle('is-equipped', this.equippedIds.has(id));
    }
  }

  setBeardState(isOn) {
    this.beardBtnEl.classList.toggle('is-on', isOn);
    this.beardBtnEl.setAttribute('aria-pressed', String(isOn));
    const txt = this.beardBtnEl.querySelector('.switch-text');
    if (txt) txt.textContent = isOn ? 'Ativa' : 'Limpo';
  }

  setBlackMirrorState(isOn) {
    if (!this.bmIdleToggleEl) return;
    this.bmIdleToggleEl.classList.toggle('is-on', isOn);
    this.bmIdleToggleEl.setAttribute('aria-pressed', String(isOn));
    const txt = this.bmIdleToggleEl.querySelector('.switch-text');
    if (txt) txt.textContent = isOn ? 'Ativa' : 'Pausada';
  }

  setDialogsMutedState(muted) {
    if (!this.dialogsToggleEl) return;
    const isOn = !muted;
    this.dialogsToggleEl.classList.toggle('is-on', isOn);
    this.dialogsToggleEl.setAttribute('aria-pressed', String(isOn));
    const txt = this.dialogsToggleEl.querySelector('.switch-text');
    if (txt) txt.textContent = isOn ? 'Ativas' : 'Silenciadas';
  }

  triggerGlassRipple() {
    if (!this.glassRippleEl) return;
    this.glassRippleEl.classList.remove('is-pulsing');
    void this.glassRippleEl.offsetWidth;
    this.glassRippleEl.classList.add('is-pulsing');
  }

  setStageModeLabel(mode) {
    if (!this.stageModeBtnEl) return;
    this.stageModeBtnEl.textContent = mode === 'fitting' ? 'Dark' : 'Provador';
  }

  setTimeOfDayState(mode, isAuto = false) {
    if (!this.timeModeBtnEl) return;
    const isNight = mode === 'night';
    const label = mode === 'day' ? 'Dia' : isNight ? 'Noite' : 'Entardecer';
    this.timeModeBtnEl.textContent = isAuto ? `● ${label}` : label;
    this.timeModeBtnEl.classList.toggle('is-active', isNight || isAuto);
  }

  setRainState(enabled) {
    if (!this.rainToggleBtnEl) return;
    const on = Boolean(enabled);
    this.rainToggleBtnEl.textContent = on ? 'Chuva' : 'Sem chuva';
    this.rainToggleBtnEl.classList.toggle('is-active', on);
  }

  setUpdateLog(entries, currentVersion) {
    if (!this.updateLogBoxEl) return;
    const header = `Versão atual: ${currentVersion || '?'}`;
    if (!entries || !entries.length) {
      this.updateLogBoxEl.textContent = header;
      return;
    }
    const lines = entries.map((e) => `[${e.time}] ${e.version} · ${e.event}`);
    this.updateLogBoxEl.textContent = `${header}\n${lines.join('\n')}`;
  }

  updateBeltStatus(beltMorph) {
    if (this.beltStatusEl) {
      this.beltStatusEl.textContent = `Cinto_Ativo · ${beltMorph.toFixed(1)}`;
    }
  }

  setAnimStatus(text) {
    if (this.animStatusEl) this.animStatusEl.textContent = text;
  }

  setProgress(pct, text) {
    if (this.loadingFillEl) this.loadingFillEl.style.width = `${Math.max(4, Math.min(100, pct))}%`;
    if (this.loadingTextEl && text) this.loadingTextEl.textContent = text;
  }

  hideLoading() {
    this.loadingOverlayEl?.classList.add('is-done');
  }

  setActiveAcervoShortcut(id) {
    this.acervoNavEl?.querySelectorAll('[data-acervo]').forEach((b) => b.classList.toggle('is-active', b.dataset.acervo === id));
    const rack = id === 'arara';
    if (this.rackPrevEl) this.rackPrevEl.hidden = !rack;
    if (this.rackNextEl) this.rackNextEl.hidden = !rack;
  }

  setActiveEnvironment(env) {
    const inAcervo = env === 'acervo';
    const inRoom = env === 'bedroom';
    const inOffice = env === 'office';
    const inHouse = inRoom || inOffice;
    document.body.classList.toggle('is-bedroom', inRoom);
    document.body.classList.toggle('is-office', inOffice);
    document.body.classList.toggle('is-acervo', inAcervo);
    if (this.acervoNavEl) this.acervoNavEl.hidden = !inAcervo;
    if (!inAcervo) this.setActiveAcervoShortcut(null);
    const key = inAcervo ? 'acervo' : inOffice ? 'office' : inRoom ? 'bedroom' : 'closet';
    if (this.sceneChipLabelEl) {
      this.sceneChipLabelEl.textContent = { acervo: 'Acervo', bedroom: 'Quarto', office: 'Escritório', closet: 'Dark' }[key];
    }
    this.envBtns.forEach((b) => {
      b.classList.toggle('is-active', b.dataset.env === key);
    });
    if (this.stageModeBtnEl) this.stageModeBtnEl.hidden = inHouse || inAcervo;
    if (this.timeModeBtnEl) this.timeModeBtnEl.hidden = !inHouse;
    if (this.rainToggleBtnEl) this.rainToggleBtnEl.hidden = !inHouse;
    if (this.roomCamBtnEl) {
      this.roomCamBtnEl.hidden = !inHouse;
      const label = inOffice ? 'Escritório' : 'Quarto';
      const span = this.roomCamBtnEl.querySelector('span');
      if (span) span.textContent = label;
      else this.roomCamBtnEl.textContent = label;
    }
    this.setJoystickVisible(false);
    if (this.camMenuEl) {
      this.camMenuEl.hidden = true;
      this.camChipBtnEl?.setAttribute('aria-expanded', 'false');
    }
    if (inAcervo) {
      this.setActiveCameraPill('full');
    } else if (inOffice || inRoom) {
      this.setActiveCameraPill('room');
    }
    if (this.lifeHudEl) this.lifeHudEl.hidden = !inHouse;
    if (this.lifeSleepBtnEl) this.lifeSleepBtnEl.hidden = inOffice;
    if (this.lifeWorkBtnEl) this.lifeWorkBtnEl.hidden = !inOffice;
    if (this.lifeCurtainBtnEl) this.lifeCurtainBtnEl.hidden = !inOffice;
    if (this.lifeAcBtnEl) this.lifeAcBtnEl.hidden = !inOffice;
    if (this.lifeMotivationStatEl) this.lifeMotivationStatEl.hidden = !inOffice;
    if (!inHouse && this.lifeFoodPopoverEl) this.lifeFoodPopoverEl.hidden = true;
    if (!inHouse && this.lifeDrinkPopoverEl) this.lifeDrinkPopoverEl.hidden = true;
    if (!inOffice) this.hideOfficeDeskPrompt();
  }

  setLifeHudCollapsed(collapsed) {
    const val = Boolean(collapsed);
    this._isLifeHudCollapsed = val;
    if (this.lifeHudEl) this.lifeHudEl.classList.toggle('is-collapsed', val);
    if (this.lifeHudToggleEl) {
      this.lifeHudToggleEl.setAttribute('aria-expanded', String(!val));
      this.lifeHudToggleEl.textContent = val ? 'Ações ▾' : 'Ações ▴';
    }
    if (val) {
      if (this.lifeFoodPopoverEl) this.lifeFoodPopoverEl.hidden = true;
      if (this.lifeDrinkPopoverEl) this.lifeDrinkPopoverEl.hidden = true;
    }
    try {
      localStorage.setItem('darkavatar_life_hud_collapsed', String(val));
    } catch {}
  }

  setOfficeDeviceState({ curtainClosed = false, acEnabled = true } = {}) {
    if (this.lifeCurtainBtnEl) {
      this.lifeCurtainBtnEl.classList.toggle('is-active', Boolean(curtainClosed));
      this.lifeCurtainBtnEl.textContent = curtainClosed ? 'Blackout' : 'Cortina';
    }
    if (this.deskPromptCurtainBtnEl) {
      this.deskPromptCurtainBtnEl.textContent = curtainClosed ? 'Abrir Cortina' : 'Fechar Cortina';
    }
    if (this.lifeAcBtnEl) {
      this.lifeAcBtnEl.classList.toggle('is-active', Boolean(acEnabled));
      this.lifeAcBtnEl.textContent = acEnabled ? 'Ar 20°' : 'Ar off';
    }
  }

  showOfficeDeskPrompt(isWorking = false) {
    if (!this.deskPromptEl) return;
    if (this.deskPromptWorkBtnEl) {
      this.deskPromptWorkBtnEl.textContent = isWorking ? 'Parar de trabalhar' : 'Trabalhar no Estúdio';
    }
    this.deskPromptEl.hidden = false;
  }

  hideOfficeDeskPrompt() {
    if (this.deskPromptEl) this.deskPromptEl.hidden = true;
  }

  showWorkRewardToast({ type, amount = 0, big = false, gig = '' } = {}) {
    if (!this.workRewardToastEl) return;
    if (this._rewardToastTimer) clearTimeout(this._rewardToastTimer);
    this.workRewardToastEl.classList.remove('is-payout', 'is-big', 'is-miss');
    if (type === 'payout') {
      this.workRewardToastEl.textContent = `${big ? '★ ' : ''}+R$ ${amount} · ${gig}`;
      this.workRewardToastEl.classList.add('is-payout');
      if (big) this.workRewardToastEl.classList.add('is-big');
    } else {
      this.workRewardToastEl.textContent = `R$ 0 · ${gig}`;
      this.workRewardToastEl.classList.add('is-miss');
    }
    this.workRewardToastEl.hidden = false;
    this._rewardToastTimer = setTimeout(() => {
      if (this.workRewardToastEl) this.workRewardToastEl.hidden = true;
    }, 3200);
  }

  openDrinkPopover() {
    if (this.lifeFoodPopoverEl) this.lifeFoodPopoverEl.hidden = true;
    if (this.lifeDrinkPopoverEl) this.lifeDrinkPopoverEl.hidden = false;
  }

  setClimateInfo(snapshot) {
    if (!snapshot) return;
    const auto = snapshot.mode === 'auto';
    if (this.lifeClimateTextEl) this.lifeClimateTextEl.textContent = auto ? (snapshot.summaryText || 'Clima real') : 'Clima manual · toque p/ sincronizar';
    this.lifeClimateBtnEl?.classList.toggle('is-auto', auto);
  }

  _setStatBar(valEl, barEl, pct) {
    const safe = Math.max(0, Math.min(100, Math.round(pct)));
    if (valEl) valEl.textContent = `${safe}%`;
    if (barEl) {
      barEl.style.width = `${safe}%`;
      barEl.classList.toggle('is-low', safe <= 30);
      barEl.classList.toggle('is-warn', safe > 30 && safe <= 55);
    }
  }

  updateLifeStats(snapshot) {
    if (!snapshot) return;
    this._setStatBar(this.lifeHungerValEl, this.lifeHungerBarEl, snapshot.hunger);
    this._setStatBar(this.lifeHydrationValEl, this.lifeHydrationBarEl, snapshot.hydration ?? 70);
    this._setStatBar(this.lifeEnergyValEl, this.lifeEnergyBarEl, snapshot.energy);
    this._setStatBar(this.lifeMoodValEl, this.lifeMoodBarEl, snapshot.mood);
    this._setStatBar(this.lifeMotivationValEl, this.lifeMotivationBarEl, snapshot.motivation ?? 68);
    if (this.lifeMoneyPillEl) {
      this.lifeMoneyPillEl.textContent = `R$ ${snapshot.money ?? 0}`;
    }
    if (this.lifeMiniStatusEl) {
      this.lifeMiniStatusEl.textContent = snapshot.isWorking
        ? 'Trabalhando'
        : snapshot.isSleeping
          ? 'Dormindo'
          : `Energia ${Math.round(snapshot.energy)}%`;
    }
    if (this.lifeWorkBtnEl) {
      this.lifeWorkBtnEl.classList.toggle('is-active', Boolean(snapshot.isWorking));
      this.lifeWorkBtnEl.textContent = snapshot.isWorking ? 'Parar' : 'Trabalhar';
    }
    if (this.deskPromptEl && !this.deskPromptEl.hidden && this.deskPromptWorkBtnEl) {
      this.deskPromptWorkBtnEl.textContent = snapshot.isWorking ? 'Parar de trabalhar' : 'Trabalhar no Estúdio';
    }
    if (this.lifeSleepBtnEl) {
      this.lifeSleepBtnEl.classList.toggle('is-active', Boolean(snapshot.isSleeping));
      this.lifeSleepBtnEl.textContent = snapshot.isSleeping ? 'Acordar' : 'Dormir';
    }
  }

  showDialog(text, moodTag = 'De boa', ttlMs = 9500) {
    if (!this.dialogEl || !text) return;
    if (this._dialogFadeTimer) clearTimeout(this._dialogFadeTimer);
    if (this._dialogHideTimer) clearTimeout(this._dialogHideTimer);
    if (this.dialogMoodEl) this.dialogMoodEl.textContent = moodTag;
    if (this.dialogTextEl) this.dialogTextEl.textContent = text;
    this.dialogEl.classList.remove('is-fading');
    this.dialogEl.hidden = false;

    if (ttlMs > 0) {
      this._dialogFadeTimer = setTimeout(() => {
        this.dialogEl?.classList.add('is-fading');
        this._dialogHideTimer = setTimeout(() => {
          if (this.dialogEl) this.dialogEl.hidden = true;
        }, 320);
      }, ttlMs);
    }
  }

  hideDialog() {
    if (this._dialogFadeTimer) clearTimeout(this._dialogFadeTimer);
    if (this._dialogHideTimer) clearTimeout(this._dialogHideTimer);
    if (this.dialogEl) {
      this.dialogEl.classList.remove('is-fading');
      this.dialogEl.hidden = true;
    }
  }

  showError(message) {
    if (!this.errorToastEl) return;
    this.errorToastEl.textContent = message;
    this.errorToastEl.hidden = false;
  }
}
