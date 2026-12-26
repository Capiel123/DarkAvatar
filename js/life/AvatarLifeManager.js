/**
 * Persistent Pou-style avatar life & contextual dialogue system.
 * Tracks hunger, energy, mood, sleep state, hair reactions, underwear exposure duration,
 * and time elapsed across sessions (plus instant +8h simulation for testing).
 */

const STORAGE_KEY = 'darkavatar_life_v1';

export const MEALS = [
  { id: 'ramen', label: 'Ramen', fullLabel: 'Ramen Quente', hunger: 42, energy: 4, mood: 12 },
  { id: 'lanche', label: 'Lanche', fullLabel: 'Sanduíche Artesanal', hunger: 28, energy: 2, mood: 7 },
  { id: 'cafe', label: 'Café', fullLabel: 'Café Preto', hunger: 12, energy: 20, mood: 8 },
];

const DIALOGS = {
  hungryAndUnderwearNight: [
    'Sério que você me deixou a noite toda só de cueca E sem comida nessa caverna? Tô congelando e morrendo de fome aqui!',
    'Duas coisas: primeiro, passei a noite inteira sem comer nada. Segundo, só de cueca?! Me dá uma roupa e um ramen, por favor.',
  ],
  hungryNight: [
    'Você passou a noite toda sem me dar comida... meu estômago tá roncando alto aqui.',
    'Ei, dormi mal de tanta fome. Bora descolar alguma coisa pra comer?',
  ],
  underwearNight: [
    'Me deixou de cueca a noite inteira... tá achando que pedra de caverna esquenta sozinha?',
    'Passei a noite inteira só de cueca aqui! Coloca pelo menos uma camisa ou calça em mim.',
  ],
  underwearNow: [
    'Vai me deixar andando por aí só de cueca mesmo? Bota pelo menos uma camisa aí!',
    'Opa, tá ficando meio frio aqui só de cueca... abre o Closet aí, vai.',
  ],
  hairCareca: [
    'Ei!! Meu cabelo não! Eu gosto dele grande, devolve aí!',
    'Careca?! Você acabou com o meu estilo, na moral... volta meu cabelo!',
  ],
  hairZero: [
    'Raspou quase tudo... pelo menos ainda sobrou o degradê, mas eu prefiro o cabelão.',
    'Olha, até ficou daora raspadinho, mas ainda tenho saudade do cabelo longo.',
  ],
  hairLongo: [
    'Aí sim! Meu cabelo longo de volta, agora tô me reconhecendo.',
    'Muito melhor assim! Nem me deixa careca de novo, por favor.',
  ],
  shirtReserva: [
    'Essa camiseta chumbo da Reserva ficou absurda! Presente de Natal da mãe nunca erra.',
    'Curti demais essa básica cinza chumbo da Reserva. Caimento limpo demais!',
  ],
  sleepStart: [
    'Essa cama minimalista tá chamando... boa noite.',
    'Hora de desligar um pouco perto desse fogo. Me acorda quando precisar.',
  ],
  wakeTired: [
    'Só mais cinco minutinhos... ainda tô meio sem bateria.',
    'Acordei, mas confesso que voltaria pra cama fácil.',
  ],
  wakeRested: [
    'Dormi demais. Totalmente recarregado pra outro round.',
    'Nossa, essa cama de caverna nórdica é outro nível. Bom dia!',
  ],
  feedRamen: [
    'Ramen quentinho perto da lareira... agora sim você falou minha língua!',
    'Salvou demais com esse ramen. Tava precisando mesmo.',
  ],
  feedLanche: [
    'Valeu pelo lanche! Simples, direto e matou a fome.',
    'Boa! Nada como um sanduíche depois de ficar esperando aqui.',
  ],
  feedCafe: [
    'Café preto forte... já senti a energia subindo na hora.',
    'Aí sim, cafeína pra segurar a noite inteira nessa caverna.',
  ],
  casualRoom: [
    'O som dessa lareira nessa caverna ficou muito bom, né?',
    'Fica à vontade por aqui. Depois a gente expande o resto da casa.',
    'Curti demais esse visual nórdico com pedra natural. Bem nossa cara.',
  ],
  casualCloset: [
    'Bora testar um look novo no provador hoje?',
    'Se quiser trocar de vibe, é só jogar a gente lá pro Quarto.',
  ],
};

function clamp(v, lo = 0, hi = 100) {
  return Math.max(lo, Math.min(hi, v));
}

function pick(list, seed) {
  if (!list?.length) return '';
  return list[Math.abs(seed) % list.length];
}

export class AvatarLifeManager {
  constructor({ onChange = () => {}, onDialog = () => {} } = {}) {
    this.onChange = onChange;
    this.onDialog = onDialog;
    this.state = this._load();
    this.lastDialog = null;
    this._tickCount = 0;
  }

  _defaultState() {
    const now = Date.now();
    return {
      hunger: 76,
      energy: 82,
      mood: 80,
      isSleeping: false,
      lastUpdatedAt: now,
      lastFedAt: now,
      underwearSinceAt: null,
      hairId: 'longo',
      lastEquippedCount: 0,
      onlyUnderwear: false,
    };
  }

  _load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return this._defaultState();
      const parsed = JSON.parse(raw);
      return { ...this._defaultState(), ...parsed };
    } catch {
      return this._defaultState();
    }
  }

  _save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {}
  }

  _emitChange() {
    this.onChange(this.getSnapshot());
  }

  _say(text, moodTag = null, ttlMs = 9500) {
    if (!text) return;
    const tag = moodTag || this.getMoodLabel();
    this.lastDialog = { text, moodTag: tag, at: Date.now() };
    this.onDialog(text, tag, ttlMs);
  }

  getMoodLabel() {
    const m = this.state.mood;
    if (this.state.isSleeping) return 'Dormindo';
    if (this.state.hunger <= 30) return 'Faminto';
    if (this.state.energy <= 25) return 'Com sono';
    if (m >= 75) return 'De boa';
    if (m >= 48) return 'Tranquilo';
    return 'Incomodado';
  }

  getSnapshot() {
    return {
      hunger: Math.round(this.state.hunger),
      energy: Math.round(this.state.energy),
      mood: Math.round(this.state.mood),
      isSleeping: Boolean(this.state.isSleeping),
      moodLabel: this.getMoodLabel(),
      onlyUnderwear: Boolean(this.state.onlyUnderwear),
      hairId: this.state.hairId,
      hoursSinceFed: Number(((Date.now() - (this.state.lastFedAt || Date.now())) / 3600000).toFixed(1)),
      underwearHours: this.state.underwearSinceAt
        ? Number(((Date.now() - this.state.underwearSinceAt) / 3600000).toFixed(1))
        : 0,
    };
  }

  _recomputeMood() {
    let base = this.state.hunger * 0.45 + this.state.energy * 0.4 + 15;
    if (this.state.onlyUnderwear) base -= 14;
    if (this.state.hairId === 'careca') base -= 10;
    this.state.mood = clamp(base);
  }

  _advanceTimeByMs(deltaMs) {
    if (deltaMs <= 0) return;
    const hours = deltaMs / 3600000;
    this.state.hunger = clamp(this.state.hunger - hours * 6.0);
    if (this.state.isSleeping) {
      this.state.energy = clamp(this.state.energy + hours * 14.5);
    } else {
      this.state.energy = clamp(this.state.energy - hours * 4.2);
    }
    this.state.lastUpdatedAt = Date.now();
    this._recomputeMood();
    this._save();
  }

  /**
   * Call once after avatar base and default items are loaded.
   * Evaluates offline elapsed time and triggers initial contextual greeting.
   */
  boot(avatarState, environment = 'closet') {
    const now = Date.now();
    const elapsedMs = Math.max(0, now - (this.state.lastUpdatedAt || now));
    this.syncOutfitState(avatarState, true);
    this.state.hairId = avatarState.hairId || 'longo';

    // Apply real offline decay/recharge (capped at 72h so a long break stays recoverable)
    this._advanceTimeByMs(Math.min(elapsedMs, 72 * 3600000));
    this._emitChange();

    const hoursSinceFed = (now - (this.state.lastFedAt || now)) / 3600000;
    const underwearHours = this.state.underwearSinceAt
      ? (now - this.state.underwearSinceAt) / 3600000
      : 0;

    if (hoursSinceFed >= 6 && underwearHours >= 5) {
      this._say(pick(DIALOGS.hungryAndUnderwearNight, now), 'Reclamando');
    } else if (this.state.hunger <= 48 || hoursSinceFed >= 6) {
      this._say(pick(DIALOGS.hungryNight, now), 'Faminto');
    } else if (underwearHours >= 4) {
      this._say(pick(DIALOGS.underwearNight, now), 'Com frio');
    } else if (this.state.hairId === 'careca') {
      this._say(pick(DIALOGS.hairCareca, now), 'Incomodado');
    } else if (this.state.isSleeping) {
      this._say('Ainda tô aqui descansando na cama... se quiser, clica em Acordar.', 'Dormindo');
    } else {
      const pool = environment === 'bedroom' ? DIALOGS.casualRoom : DIALOGS.casualCloset;
      this._say(pick(pool, Math.floor(now / 1000)), this.getMoodLabel(), 6800);
    }
  }

  /**
   * Periodic lightweight real-time tick (called every ~1s).
   * Recharges energy visibly while sleeping in-app and drifts stats slowly while awake.
   */
  tick(dtSeconds) {
    this._tickCount += 1;
    const safeDt = Math.max(0, Math.min(dtSeconds, 5));
    if (this.state.isSleeping) {
      this.state.energy = clamp(this.state.energy + safeDt * 2.5);
      this.state.hunger = clamp(this.state.hunger - safeDt * 0.04);
    } else {
      this.state.hunger = clamp(this.state.hunger - safeDt * 0.03);
      this.state.energy = clamp(this.state.energy - safeDt * 0.02);
    }
    this.state.lastUpdatedAt = Date.now();
    this._recomputeMood();
    if (this._tickCount % 5 === 0) this._save();
    this._emitChange();
  }

  syncOutfitState({ equippedIds = [], itemsConfig = [] }, silent = false) {
    const equipped = new Set(equippedIds);
    const hasTop = itemsConfig.some((it) => it.slot === 'tronco' && equipped.has(it.id));
    const hasBottom = itemsConfig.some((it) => it.slot === 'pernas' && equipped.has(it.id));
    const isNowOnlyUnderwear = !hasTop && !hasBottom;

    const wasOnlyUnderwear = Boolean(this.state.onlyUnderwear);
    this.state.onlyUnderwear = isNowOnlyUnderwear;
    if (isNowOnlyUnderwear) {
      if (!this.state.underwearSinceAt) {
        this.state.underwearSinceAt = Date.now();
      }
      if (!silent && !wasOnlyUnderwear) {
        this._say(pick(DIALOGS.underwearNow, Date.now()), 'Com frio');
      }
    } else {
      this.state.underwearSinceAt = null;
    }
    this._recomputeMood();
    this._save();
    this._emitChange();
  }

  onItemToggled(itemId, equippedNow, outfitState) {
    this.syncOutfitState(outfitState, false);
    if (equippedNow && itemId === 'camiseta_reserva_chumbo') {
      this._say(pick(DIALOGS.shirtReserva, Date.now()), 'Curtiu o look');
    }
  }

  onHairChanged(hairId) {
    const prev = this.state.hairId;
    this.state.hairId = hairId;
    this._recomputeMood();
    this._save();
    this._emitChange();
    if (prev === hairId) return;

    if (hairId === 'careca') {
      this._say(pick(DIALOGS.hairCareca, Date.now()), 'Incomodado');
    } else if (hairId === 'zero') {
      this._say(pick(DIALOGS.hairZero, Date.now()), 'Estranhando');
    } else if (hairId === 'longo') {
      this._say(pick(DIALOGS.hairLongo, Date.now()), 'Aliviado');
    }
  }

  feed(mealId = 'ramen') {
    const meal = MEALS.find((m) => m.id === mealId) || MEALS[0];
    this.state.hunger = clamp(this.state.hunger + meal.hunger);
    this.state.energy = clamp(this.state.energy + meal.energy);
    this.state.mood = clamp(this.state.mood + meal.mood);
    this.state.lastFedAt = Date.now();
    this.state.lastUpdatedAt = Date.now();
    this._save();
    this._emitChange();

    const pool = meal.id === 'cafe' ? DIALOGS.feedCafe : meal.id === 'lanche' ? DIALOGS.feedLanche : DIALOGS.feedRamen;
    this._say(pick(pool, Date.now()), 'Satisfeito');
    return meal;
  }

  setSleeping(sleeping) {
    const next = Boolean(sleeping);
    if (this.state.isSleeping === next) return next;
    this.state.isSleeping = next;
    this.state.lastUpdatedAt = Date.now();
    this._recomputeMood();
    this._save();
    this._emitChange();

    if (next) {
      this._say(pick(DIALOGS.sleepStart, Date.now()), 'Dormindo');
    } else {
      const pool = this.state.energy < 60 ? DIALOGS.wakeTired : DIALOGS.wakeRested;
      this._say(pick(pool, Date.now()), this.getMoodLabel());
    }
    return next;
  }

  toggleSleep() {
    return this.setSleeping(!this.state.isSleeping);
  }

  talk(environment = 'bedroom') {
    const now = Date.now();
    const hoursSinceFed = (now - (this.state.lastFedAt || now)) / 3600000;
    const underwearHours = this.state.underwearSinceAt
      ? (now - this.state.underwearSinceAt) / 3600000
      : 0;

    if (this.state.isSleeping) {
      this._say('Zzz... só mais uns minutos nessa cama.', 'Dormindo');
    } else if (hoursSinceFed >= 6 && underwearHours >= 5) {
      this._say(pick(DIALOGS.hungryAndUnderwearNight, now), 'Reclamando');
    } else if (this.state.hunger <= 42) {
      this._say(pick(DIALOGS.hungryNight, now), 'Faminto');
    } else if (this.state.onlyUnderwear) {
      this._say(pick(underwearHours >= 4 ? DIALOGS.underwearNight : DIALOGS.underwearNow, now), 'Com frio');
    } else if (this.state.hairId === 'careca') {
      this._say(pick(DIALOGS.hairCareca, now), 'Incomodado');
    } else {
      const pool = environment === 'bedroom' ? DIALOGS.casualRoom : DIALOGS.casualCloset;
      this._say(pick(pool, this._tickCount + Math.floor(now / 500)), this.getMoodLabel());
    }
  }

  /**
   * Advances internal timestamps by +hours so the user can test overnight reactions immediately.
   */
  simulateNight(hours = 8) {
    const deltaMs = hours * 3600000;
    this.state.lastFedAt = (this.state.lastFedAt || Date.now()) - deltaMs;
    if (this.state.onlyUnderwear && this.state.underwearSinceAt) {
      this.state.underwearSinceAt -= deltaMs;
    } else if (this.state.onlyUnderwear) {
      this.state.underwearSinceAt = Date.now() - deltaMs;
    }
    this._advanceTimeByMs(deltaMs);
    this._emitChange();

    const underwearHours = this.state.underwearSinceAt
      ? (Date.now() - this.state.underwearSinceAt) / 3600000
      : 0;
    if (underwearHours >= 5 && this.state.hunger <= 55) {
      this._say(pick(DIALOGS.hungryAndUnderwearNight, Date.now()), 'Reclamando');
    } else if (this.state.hunger <= 55) {
      this._say(pick(DIALOGS.hungryNight, Date.now()), 'Faminto');
    } else if (underwearHours >= 4) {
      this._say(pick(DIALOGS.underwearNight, Date.now()), 'Com frio');
    } else if (this.state.isSleeping) {
      this._say('Dormi a noite inteira... mas agora tô batendo aquela fome.', 'Acordado');
    } else {
      this._say(`Passaram ${hours} horas... tá tudo bem por aqui, mas eu aceitaria um café.`, 'Tranquilo');
    }
    return this.getSnapshot();
  }
}
