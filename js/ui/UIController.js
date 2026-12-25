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
    onSelectHair,
    onToggleBeard,
    onChangeMorph,
    onChangeSlider,
    onResetMorphs,
    onToggleWalk,
    onRecenter,
  }) {
    this.config = config;
    this.onSelectCamera = onSelectCamera;
    this.onToggleItem = onToggleItem;
    this.onSelectHair = onSelectHair;
    this.onToggleBeard = onToggleBeard;
    this.onChangeMorph = onChangeMorph;
    this.onChangeSlider = onChangeSlider;
    this.onResetMorphs = onResetMorphs;
    this.onToggleWalk = onToggleWalk;
    this.onRecenter = onRecenter;

    this.panelEl = document.getElementById('editor-panel');
    this.modeBtns = Array.from(document.querySelectorAll('.mode-btn'));
    this.subtabsEl = document.getElementById('closet-subtabs');
    this.closetGridEl = document.getElementById('closet-grid');
    this.bodyPanelEl = document.getElementById('body-panel');
    this.hairGridEl = document.getElementById('hair-grid');
    this.beardBtnEl = document.getElementById('beard-toggle');
    this.slidersEl = document.getElementById('morph-sliders');
    this.resetBodyBtnEl = document.getElementById('reset-body-btn');
    this.drawerHandleEl = document.getElementById('mobile-drawer-handle');
    this.drawerLabelEl = document.getElementById('drawer-active-label');
    this.desktopToggleEl = document.getElementById('desktop-panel-toggle');
    this.animStatusEl = document.getElementById('anim-status');
    this.animToggleBtnEl = document.getElementById('anim-toggle-btn');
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
    this.activeHairId = config.hairOptions.find((h) => h.default)?.id || config.hairOptions[0]?.id;
    this.equippedIds = new Set(config.items.filter((i) => i.defaultEquipped).map((i) => i.id));
    this.thumbUrls = new Map();
    this.hairThumbUrls = new Map();
    this.sliderInputs = new Map();
    this.cardEls = new Map();
    this.hairCardEls = new Map();

    this._bindStaticControls();
    this._renderSubtabs();
    this._renderHairCards();
    this.setMode('closet');
  }

  _bindStaticControls() {
    // Camera pills
    document.querySelectorAll('[data-camera]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.camera;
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
      this.panelEl.classList.toggle('is-hidden-desktop');
    });

    // Mobile drawer collapse/expand handle
    this.drawerHandleEl.addEventListener('click', () => {
      const collapsed = this.panelEl.classList.toggle('is-collapsed');
      this.drawerHandleEl.setAttribute('aria-expanded', String(!collapsed));
      const hint = this.drawerHandleEl.querySelector('.handle-hint');
      if (hint) hint.textContent = collapsed ? 'expandir' : 'recolher';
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
  }

  _expandMobileDrawer() {
    if (this.panelEl.classList.contains('is-collapsed')) {
      this.panelEl.classList.remove('is-collapsed');
      this.drawerHandleEl.setAttribute('aria-expanded', 'true');
      const hint = this.drawerHandleEl.querySelector('.handle-hint');
      if (hint) hint.textContent = 'recolher';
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

  _renderHairCards() {
    this.hairGridEl.innerHTML = '';
    this.hairCardEls.clear();

    for (const opt of this.config.hairOptions) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `garment-card${opt.id === this.activeHairId ? ' is-equipped' : ''}`;
      card.dataset.hairId = opt.id;
      card.setAttribute('role', 'radio');
      card.setAttribute('aria-checked', String(opt.id === this.activeHairId));

      const wrap = document.createElement('div');
      wrap.className = 'card-thumb-wrap';
      const url = this.hairThumbUrls.get(opt.id);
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
        if (this.activeHairId === opt.id) return;
        this.setActiveHair(opt.id);
        card.classList.add('is-loading');
        try {
          await this.onSelectHair(opt.id);
        } finally {
          card.classList.remove('is-loading');
        }
      });

      this.hairGridEl.appendChild(card);
      this.hairCardEls.set(opt.id, card);
    }
  }

  setActiveHair(hairId) {
    this.activeHairId = hairId;
    for (const [id, card] of this.hairCardEls.entries()) {
      const active = id === hairId;
      card.classList.toggle('is-equipped', active);
      card.setAttribute('aria-checked', String(active));
    }
  }

  setHairThumbnail(hairId, dataUrl) {
    this.hairThumbUrls.set(hairId, dataUrl);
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
      this.animToggleBtnEl.textContent = isWalking ? 'Parar' : 'Andar';
    }
    if (this.recenterBtnEl) {
      this.recenterBtnEl.hidden = !isAwayFromOrigin;
    }
  }

  fadeWalkHint() {
    this.walkHintEl?.classList.add('is-faded');
  }

  setActiveCameraPill(id) {
    document.querySelectorAll('[data-camera]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.camera === id);
    });
  }

  setMode(mode) {
    this.activeMode = mode === 'character' ? 'character' : 'closet';

    this.modeBtns.forEach((btn) => {
      const active = btn.dataset.mode === this.activeMode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });

    if (this.activeMode === 'character') {
      this.subtabsEl.hidden = true;
      this.subtabsEl.classList.add('is-panel-hidden');
      this.closetGridEl.hidden = true;
      this.closetGridEl.classList.add('is-panel-hidden');
      this.bodyPanelEl.hidden = false;
      this.bodyPanelEl.classList.remove('is-panel-hidden');
      if (this.drawerLabelEl) this.drawerLabelEl.textContent = 'Corpo & Rosto';
      return;
    }

    this.bodyPanelEl.hidden = true;
    this.bodyPanelEl.classList.add('is-panel-hidden');
    this.subtabsEl.hidden = false;
    this.subtabsEl.classList.remove('is-panel-hidden');
    this.closetGridEl.hidden = false;
    this.closetGridEl.classList.remove('is-panel-hidden');
    this.setActiveCategory(this.activeCategoryId);
  }

  setActiveCategory(catId) {
    if (catId === 'corpo') {
      this.setMode('character');
      return;
    }
    this.activeCategoryId = catId;
    const cat = this.closetCategories.find((c) => c.id === catId);
    if (this.drawerLabelEl && cat) this.drawerLabelEl.textContent = `Closet · ${cat.label}`;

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
    const items = this.config.items.filter((it) => it.category === catId);

    for (const item of items) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `garment-card${this.equippedIds.has(item.id) ? ' is-equipped' : ''}`;
      card.dataset.itemId = item.id;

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
      if (item.subtitle) {
        const sub = document.createElement('span');
        sub.className = 'card-sub';
        sub.textContent = item.subtitle;
        meta.appendChild(sub);
      }

      card.append(wrap, meta);
      card.addEventListener('click', async () => {
        card.classList.add('is-loading');
        try {
          await this.onToggleItem(item.id);
        } finally {
          card.classList.remove('is-loading');
        }
      });

      this.closetGridEl.appendChild(card);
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

  showError(message) {
    if (!this.errorToastEl) return;
    this.errorToastEl.textContent = message;
    this.errorToastEl.hidden = false;
  }
}
