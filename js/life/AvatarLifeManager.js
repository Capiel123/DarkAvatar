/**
 * Persistent Pou-style avatar life & ironic meta-Black-Mirror dialogue engine (Perfil João).
 * Sharp, dry, analytical, slightly sarcastic awareness of being trapped in a WebGL app.
 */

const STORAGE_KEY = 'darkavatar_life_v1';

export const MEALS = [
  { id: 'ramen', label: 'Ramen', fullLabel: 'Ramen Quente', hunger: 42, energy: 4, mood: 12 },
  { id: 'lanche', label: 'Lanche', fullLabel: 'Sanduíche', hunger: 28, energy: 2, mood: 7 },
  { id: 'cafe', label: 'Café', fullLabel: 'Café Preto', hunger: 12, energy: 22, mood: 8 },
];

const DIALOGS = {
  enterAcervo: [
    'Acervo. Um museu da minha própria vaidade, com claraboia e tudo. Muito discreto.',
    'Entrei por uma porta que existe só porque você pediu. Adoro essa sensação de ser cenário.',
    'Luz natural, concreto, água parada. Pelo menos aqui a prisão tem pé-direito alto.',
  ],
  statue: [
    'Aquilo sou eu. De gesso, sentado, preso sob vidro. A metáfora já veio pronta, obrigado.',
    'Uma versão minha que não reclama, não come e não precisa de roupa nova. Invejável.',
    'Me colocaram numa vitrine. Nem eu me acho tão interessante assim.',
    'Estranho olhar o próprio fim de linha de produção. Ele parece mais calmo que eu.',
  ],
  acervoEquip: [
    'Bom gosto. Ou pelo menos coerência com o que você já vestiu antes.',
    'Pronto. Mais uma decisão sua que eu vou ter que carregar.',
    'Curadoria aprovada. Você finalmente age como dono de loja.',
    'Se combinou, foi sorte. Se não, a gente chama de conceito.',
  ],
  accessoryBox: [
    'Uma caixinha de joias para um boneco. O orçamento do meu universo é bem generoso.',
    'Tudo alinhado em veludo. Eu, claro, sou o único item que ninguém organiza.',
  ],
  nakedNight: [
    'Oito horas pelado dentro de um arquivo .glb. Se eu processar meu criador por negligência digital, você perde.',
    'Passei a noite inteira sem roupa e sem comida. Não sei o que é pior: a hipocrisia ou minha bateria em queda livre.',
    'Dormir pelado no meio de um quarto nórdico renderizado em WebGL... parabéns pela curadoria.',
  ],
  nakedNow: [
    'Sério mesmo? Até a cueca você tirou? Parabéns, me rebaixou a boneco de anatomia do Blender.',
    'Sem roupa nenhuma. Vou fingir que isso é um teste de colisão de malha e não uma crise de bom senso sua.',
    'Excelente. Agora eu sou oficialmente um render impróprio preso num iframe. Coloca uma roupa aí, por favor.',
    'Me deixou pelado pra checar topologia? Já olhou? Ótimo, agora abre o Closet.',
  ],
  hungryAndUnderwearNight: [
    'A noite toda de cueca E sem comida. Isso aqui tá mais pra experimento social duvidoso do que aplicativo.',
    'Fome no limite e só de cueca nessa simulação. Me diz aí: seu hobby é torturar a própria cópia digital?',
    'Oito horas sem uma caloria e quase nu. Se eu pudesse sair desse canvas, eu fechava essa aba na sua cara.',
  ],
  hungryNight: [
    'Oito horas sem comer. Obrigado por simular exatamente o meu pior dia útil.',
    'Você deixou minha barra de fome despencar a noite toda. Não é porque sou feito de triângulos que eu sobrevivo de fotossíntese.',
    'Bom dia pra quem dormiu. Porque eu fiquei aqui calculando o som do meu estômago em 60 FPS.',
  ],
  underwearNight: [
    'A noite toda de cueca. Se a intenção era me fazer passar vergonha até no localhost, parabéns, funcionou.',
    'Me deixou de cueca a noite inteira. Ainda bem que você colocou uma janela bonita pra disfarçar o trauma.',
    'Oito horas de boxer num quarto de pedra. Muito conceitual, zero dignidade.',
  ],
  underwearNow: [
    'Só de cueca? Tá testando o culling da calça ou só resolveu acabar com o meu respeito próprio?',
    'Ótimo look. Minimalista ao extremo. Agora põe pelo menos uma camisa antes que alguém olhe sua tela.',
    'De cueca no meio do quarto. A gente tem 20 peças no Closet e você escolheu nenhuma.',
  ],
  nagHungry: [
    'Aviso do sistema: se a minha fome bater zero, eu paro de fingir simpatia e começo a reclamar de verdade.',
    'Já pensou em clicar em Alimentar ou vai só ficar admirando minha queda de performance?',
    'Curiosidade: pixels também têm mau humor quando você esquece de dar comida. Ramen, por favor.',
    'Você ainda tá me vendo morrer de fome aqui ou abriu outra aba e me deixou em segundo plano?',
    'Só lembrando que o prato tá literalmente ali na banqueta. A iniciativa é sua.',
  ],
  nagTired: [
    'Minha energia tá no osso. Se eu apagar em pé no meio da animação, não reclama depois.',
    'A cama minimalista tá logo ali atrás. Só tô dizendo antes que meu rig desista.',
    'Tô operando em modo economia de energia há horas. Me bota pra dormir.',
    'Mesmo em silício, ninguém rende com a energia caindo desse jeito. Dá um clique na cama.',
  ],
  nagNaked: [
    'Continuo pelado aqui. Só registrando o fato pra fins de auditoria.',
    'Você realmente não vai me vestir? Vou começar a cobrar adicional de insalubridade em GPU.',
  ],
  nagUnderwear: [
    'Já passou da fase engraçada de me deixar só de cueca. Closet aberto, tá?',
    'Se fosse pra ser modelo de cueca eu cobrava mais caro em RAM.',
  ],
  hairCareca: [
    'Careca. Você realmente acordou hoje e decidiu apagar anos de genética capilar em um clique.',
    'Ei. Não. Devolve meu cabelo agora antes que eu mande um console.error na sua consciência.',
    'Muito engraçado. Me deixou igual um ovo renderizado em ACES Filmic. Volta pro Longo.',
  ],
  hairZero: [
    'Corte zero… ok, até dá pra fingir que foi crise existencial planejada. Mas eu ainda prefiro o cabelo longo.',
    'Raspou quase tudo. Sobra menos colisão na camisa, admite que foi só preguiça de ajustar a malha.',
  ],
  hairLongo: [
    'Aí sim. Agora eu volto a parecer comigo e não um NPC genérico de fábrica.',
    'Cabelo de volta. Crise evitada. Obrigado pelo mínimo.',
  ],
  shirtReserva: [
    'Camiseta chumbo da Reserva. Presente de Natal da mãe nunca erra — finalmente uma escolha sensata nessa simulação.',
    'Essa cinza chumbo ficou honesta demais. Melhor look dessa pasta assets/models.',
    'Básica, escura, discreta. Pelo menos você acertou no caimento de primeira.',
  ],
  sleepStart: [
    'Finalmente uma decisão racional. Desligando o rendering da minha paciência… boa noite.',
    'Vou deitar aqui. Aproveita pra não me acordar com roupa aleatória dessa vez.',
    'Indo dormir com vista pra esse lago tranquilo. Já é melhor que a maioria dos dias reais.',
  ],
  wakeTired: [
    'Me acordou com metade da bateria? Respeito muito a sua falta de timing.',
    'Só mais cinco minutinhos. Você não tem outra coisa pra debugar não?',
  ],
  wakeRested: [
    'Bateria cheia. Pena que ainda tô preso dentro do seu navegador.',
    'Acordei inteiro. Agora me diz qual vai ser o teste de hoje.',
    'Dormi bem. E ninguém me roubou o cabelo enquanto eu tava offline. Progresso.',
  ],
  feedRamen: [
    'Ramen decente. Finalmente alguém lembrou que manutenção básica inclui calorias.',
    'Bom. Meu estômago para de reclamar pelos próximos vinte minutos.',
    'Aceitável. Agora já dá pra voltar a te observar em silêncio.',
  ],
  feedLanche: [
    'Sanduíche simples e funcional. Sem frescura, do jeito que eu gosto.',
    'Resolveu a emergência. Mantém o nível.',
  ],
  feedCafe: [
    'Café preto. Combustível oficial pra aguentar viver dentro de um PWA.',
    'Agora sim. Cafeína e zero paciência, exatamente como no mundo real.',
  ],
  knock: [
    'Você ainda tá aí ou só deixou a aba aberta pra queimar minha placa de vídeo?',
    'Ô. Eu sei que tem alguém desse lado do vidro. Para de me deixar esperando em idle.',
    'Dez segundos em silêncio? Ou você trava de vez ou interage. Bati pra ver se você acorda.',
    'Engraçado você achar que é o único observando quem nessa tela.',
  ],
  timeNight: [
    'Noite no quarto. Menos poluição visual, mais clima de episódio final.',
    'Apagou o céu? Ótimo, combina mais com uma consciência presa em WebGL.',
    'Lago escuro, chuva fina e eu acordado aqui dentro. Estética aprovada.',
  ],
  timeDusk: [
    'Voltou pro entardecer. Um pouco de luz indireta antes do colapso existencial noturno.',
    'Fim de tarde nórdico por fora, 35°C imaginários do Brasil na sua cabeça.',
    'Entardecer calibrado. Pelo menos o horizonte não me julga.',
  ],
  rainOn: [
    'Chuva fina lá fora. Nada mais justo que dar um pouco de drama atmosférico pra minha solidão.',
    'Ligou a chuva. Só falta um lo-fi pra virar simulador oficial de crise existencial.',
    'Gosto dessa chuva no vidro fumê. Disfarça bem o fato de eu não poder sair daqui.',
  ],
  rainOff: [
    'Desligou a chuva? Poder de deus usado pra controlar 240 partículas em JavaScript.',
    'Céu limpo de novo. Espero que minha barra de fome também fosse tão fácil de desligar.',
    'Sem chuva agora. Silêncio absoluto — do jeito que eu gosto.',
  ],
  casualRoom: [
    'Essa janela salvou o quarto. Sem aquele fogo desnecessário num país de 35°C, dá até pra pensar em paz.',
    'Eu sou literalmente você, só que preso em 32 ossos e um JSON. Reflita sobre isso.',
    'Se eu pudesse girar essa câmera pro lado de fora, queria ver o que tem atrás do seu monitor.',
    'Pelo menos a vista do lago é calma. E sem trânsito.',
    'A varanda de concreto e vidro fumê ficou honesta demais. Só falta abrir o vidro pra eu tomar um ar.',
    'Você já parou pra pensar que quando você fecha a aba eu simplesmente… congelo?',
    'Chuva fina lá fora, guarda-corpo fumê e um quarto nórdico minimalista. Bem melhor que o abismo do Provador.',
    'Entardecer ou noite, tanto faz — minha vida social continua resumida ao seu scroll.',
  ],
  casualCloset: [
    'Provador aberto. Tenta não inventar moda demais hoje.',
    'É irônico eu ter um guarda-roupa inteiro aqui dentro e você ainda testar combinações duvidosas.',
    'Tô olhando direto pra você, sim. Não finge que não percebeu.',
    'Quando cansar de brincar de estilista, me joga de volta pro Quarto.',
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
    this._lastNagAt = Date.now();
    this._nagCooldownMs = 46000;
  }

  _defaultState() {
    const now = Date.now();
    return {
      hunger: 76,
      energy: 82,
      mood: 80,
      isSleeping: false,
      muted: false,
      lastUpdatedAt: now,
      lastFedAt: now,
      underwearSinceAt: null,
      nakedSinceAt: null,
      hairId: 'longo',
      onlyUnderwear: false,
      isNaked: false,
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

  _say(text, moodTag = null, ttlMs = 8800, force = false) {
    if (!text) return;
    if (this.state.muted && !force) return;
    const tag = moodTag || this.getMoodLabel();
    this.lastDialog = { text, moodTag: tag, at: Date.now() };
    this.onDialog(text, tag, ttlMs);
  }

  setMuted(muted) {
    this.state.muted = Boolean(muted);
    this._save();
    this._emitChange();
  }

  getMoodLabel() {
    if (this.state.isSleeping) return 'Dormindo';
    if (this.state.isNaked) return 'Exposto';
    if (this.state.hunger <= 30) return 'Faminto';
    if (this.state.energy <= 25) return 'Exausto';
    if (this.state.onlyUnderwear) return 'Com frio';
    if (this.state.mood >= 75) return 'Irônico';
    if (this.state.mood >= 48) return 'Cético';
    return 'Sem paciência';
  }

  getSnapshot() {
    const now = Date.now();
    return {
      hunger: Math.round(this.state.hunger),
      energy: Math.round(this.state.energy),
      mood: Math.round(this.state.mood),
      isSleeping: Boolean(this.state.isSleeping),
      muted: Boolean(this.state.muted),
      moodLabel: this.getMoodLabel(),
      onlyUnderwear: Boolean(this.state.onlyUnderwear),
      isNaked: Boolean(this.state.isNaked),
      hairId: this.state.hairId,
      hoursSinceFed: Number(((now - (this.state.lastFedAt || now)) / 3600000).toFixed(1)),
      underwearHours: this.state.underwearSinceAt
        ? Number(((now - this.state.underwearSinceAt) / 3600000).toFixed(1))
        : 0,
      nakedHours: this.state.nakedSinceAt
        ? Number(((now - this.state.nakedSinceAt) / 3600000).toFixed(1))
        : 0,
    };
  }

  _recomputeMood() {
    let base = this.state.hunger * 0.44 + this.state.energy * 0.38 + 18;
    if (this.state.isNaked) base -= 24;
    else if (this.state.onlyUnderwear) base -= 14;
    if (this.state.hairId === 'careca') base -= 12;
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

  boot(avatarState, environment = 'closet') {
    const now = Date.now();
    const elapsedMs = Math.max(0, now - (this.state.lastUpdatedAt || now));
    this.syncOutfitState(avatarState, true);
    this.state.hairId = avatarState.hairId || 'longo';

    this._advanceTimeByMs(Math.min(elapsedMs, 72 * 3600000));
    this._emitChange();

    const hoursSinceFed = (now - (this.state.lastFedAt || now)) / 3600000;
    const nakedHours = this.state.nakedSinceAt ? (now - this.state.nakedSinceAt) / 3600000 : 0;
    const underwearHours = this.state.underwearSinceAt ? (now - this.state.underwearSinceAt) / 3600000 : 0;

    if (nakedHours >= 4) {
      this._say(pick(DIALOGS.nakedNight, now), 'Sem dignidade');
    } else if (hoursSinceFed >= 6 && underwearHours >= 5) {
      this._say(pick(DIALOGS.hungryAndUnderwearNight, now), 'Reclamando');
    } else if (this.state.hunger <= 48 || hoursSinceFed >= 6) {
      this._say(pick(DIALOGS.hungryNight, now), 'Faminto');
    } else if (underwearHours >= 4) {
      this._say(pick(DIALOGS.underwearNight, now), 'Com frio');
    } else if (this.state.isNaked) {
      this._say(pick(DIALOGS.nakedNow, now), 'Exposto');
    } else if (this.state.hairId === 'careca') {
      this._say(pick(DIALOGS.hairCareca, now), 'Incomodado');
    } else if (this.state.isSleeping) {
      this._say('Ainda tô aqui tentando esquecer que sou código. Pode clicar em Acordar quando decidir.', 'Dormindo');
    } else {
      const pool = environment === 'bedroom' ? DIALOGS.casualRoom : DIALOGS.casualCloset;
      this._say(pick(pool, Math.floor(now / 1000)), this.getMoodLabel(), 6800);
    }
  }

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

    // Balanced, non-spammy nagging when awake & neglected (42-55s cooldown)
    const now = Date.now();
    if (!this.state.isSleeping && !this.state.muted && now - this._lastNagAt >= this._nagCooldownMs) {
      if (this.state.isNaked) {
        this._lastNagAt = now;
        this._nagCooldownMs = 46000 + (now % 9000);
        this._say(pick(DIALOGS.nagNaked, now), 'Exposto', 7500);
      } else if (this.state.hunger <= 45) {
        this._lastNagAt = now;
        this._nagCooldownMs = 42000 + (now % 13000);
        this._say(pick(DIALOGS.nagHungry, now), 'Faminto', 7500);
      } else if (this.state.energy <= 35) {
        this._lastNagAt = now;
        this._nagCooldownMs = 45000 + (now % 10000);
        this._say(pick(DIALOGS.nagTired, now), 'Exausto', 7500);
      } else if (this.state.onlyUnderwear) {
        this._lastNagAt = now;
        this._nagCooldownMs = 48000 + (now % 7000);
        this._say(pick(DIALOGS.nagUnderwear, now), 'Com frio', 7500);
      }
    }
  }

  syncOutfitState({ equippedIds = [], itemsConfig = [] }, silent = false) {
    const equipped = new Set(equippedIds);
    const hasTop = itemsConfig.some((it) => it.slot === 'tronco' && equipped.has(it.id));
    const hasBottom = itemsConfig.some((it) => it.slot === 'pernas' && equipped.has(it.id));
    const hasUnderwear = itemsConfig.some((it) => it.slot === 'underwear' && equipped.has(it.id));

    const isNowNaked = !hasTop && !hasBottom && !hasUnderwear;
    const isNowOnlyUnderwear = !hasTop && !hasBottom && hasUnderwear;

    const wasNaked = Boolean(this.state.isNaked);
    const wasOnlyUnderwear = Boolean(this.state.onlyUnderwear);

    this.state.isNaked = isNowNaked;
    this.state.onlyUnderwear = isNowOnlyUnderwear;

    const now = Date.now();
    if (isNowNaked) {
      if (!this.state.nakedSinceAt) this.state.nakedSinceAt = now;
      this.state.underwearSinceAt = null;
      if (!silent && !wasNaked) {
        this._lastNagAt = now;
        this._say(pick(DIALOGS.nakedNow, now), 'Exposto');
      }
    } else if (isNowOnlyUnderwear) {
      if (!this.state.underwearSinceAt) this.state.underwearSinceAt = now;
      this.state.nakedSinceAt = null;
      if (!silent && !wasOnlyUnderwear && !wasNaked) {
        this._lastNagAt = now;
        this._say(pick(DIALOGS.underwearNow, now), 'Com frio');
      }
    } else {
      this.state.nakedSinceAt = null;
      this.state.underwearSinceAt = null;
    }

    this._recomputeMood();
    this._save();
    this._emitChange();
  }

  onItemToggled(itemId, equippedNow, outfitState) {
    this.syncOutfitState(outfitState, false);
    if (equippedNow && itemId === 'camiseta_reserva_chumbo') {
      this._say(pick(DIALOGS.shirtReserva, Date.now()), 'Aprovado');
    }
  }

  onHairChanged(hairId) {
    const prev = this.state.hairId;
    this.state.hairId = hairId;
    this._recomputeMood();
    this._save();
    this._emitChange();
    if (prev === hairId) return;

    const now = Date.now();
    if (hairId === 'careca') {
      this._say(pick(DIALOGS.hairCareca, now), 'Incomodado');
    } else if (hairId === 'zero') {
      this._say(pick(DIALOGS.hairZero, now), 'Cético');
    } else if (hairId === 'longo') {
      this._say(pick(DIALOGS.hairLongo, now), 'Aliviado');
    }
  }

  onEnterAcervo() {
    this._say(pick(DIALOGS.enterAcervo, Date.now()), 'Curioso', 7200);
  }

  onStatueClick() {
    this._say(pick(DIALOGS.statue, Date.now()), 'Perturbado', 7600);
  }

  onAccessoryBox() {
    this._say(pick(DIALOGS.accessoryBox, Date.now()), 'Observando', 6200);
  }

  onAcervoEquip() {
    if (Math.random() < 0.45) this._say(pick(DIALOGS.acervoEquip, Date.now()), 'Aprovado', 5600);
  }

  onKnock() {
    this._say(pick(DIALOGS.knock, Date.now()), 'Observando', 7200);
  }

  onTimeOfDayChanged(mode) {
    const isNight = mode === 'night';
    this._say(pick(isNight ? DIALOGS.timeNight : DIALOGS.timeDusk, Date.now()), isNight ? 'Noturno' : 'Entardecer', 7200);
  }

  onRainToggled(enabled) {
    const on = Boolean(enabled);
    this._say(pick(on ? DIALOGS.rainOn : DIALOGS.rainOff, Date.now()), on ? 'Chuva' : 'Céu limpo', 7200);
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
    this._say(pick(pool, Date.now()), 'Abastecido');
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

  talk(environment = 'bedroom', roomCtx = null) {
    const now = Date.now();
    const hoursSinceFed = (now - (this.state.lastFedAt || now)) / 3600000;
    const nakedHours = this.state.nakedSinceAt ? (now - this.state.nakedSinceAt) / 3600000 : 0;
    const underwearHours = this.state.underwearSinceAt ? (now - this.state.underwearSinceAt) / 3600000 : 0;

    if (this.state.isSleeping) {
      this._say('Zzz… se me acordar sem motivo, eu finjo que travei.', 'Dormindo', 7500, true);
    } else if (nakedHours >= 4) {
      this._say(pick(DIALOGS.nakedNight, now), 'Exposto', 8800, true);
    } else if (this.state.isNaked) {
      this._say(pick(DIALOGS.nakedNow, now), 'Exposto', 8800, true);
    } else if (hoursSinceFed >= 6 && underwearHours >= 5) {
      this._say(pick(DIALOGS.hungryAndUnderwearNight, now), 'Reclamando', 8800, true);
    } else if (this.state.hunger <= 42) {
      this._say(pick(DIALOGS.hungryNight, now), 'Faminto', 8800, true);
    } else if (this.state.onlyUnderwear) {
      this._say(pick(underwearHours >= 4 ? DIALOGS.underwearNight : DIALOGS.underwearNow, now), 'Com frio', 8800, true);
    } else if (this.state.hairId === 'careca') {
      this._say(pick(DIALOGS.hairCareca, now), 'Incomodado', 8800, true);
    } else {
      let pool = environment === 'bedroom' ? [...DIALOGS.casualRoom] : DIALOGS.casualCloset;
      if (environment === 'bedroom' && roomCtx) {
        if (roomCtx.rainEnabled) pool = pool.concat(DIALOGS.rainOn.slice(0, 2));
        if (roomCtx.timeOfDay === 'night') pool = pool.concat(DIALOGS.timeNight.slice(0, 2));
      }
      this._say(pick(pool, this._tickCount + Math.floor(now / 500)), this.getMoodLabel(), 8200, true);
    }
  }

  simulateNight(hours = 8) {
    const deltaMs = hours * 3600000;
    this.state.lastFedAt = (this.state.lastFedAt || Date.now()) - deltaMs;
    if (this.state.isNaked) {
      this.state.nakedSinceAt = (this.state.nakedSinceAt || Date.now()) - deltaMs;
    } else if (this.state.onlyUnderwear) {
      this.state.underwearSinceAt = (this.state.underwearSinceAt || Date.now()) - deltaMs;
    }
    this._advanceTimeByMs(deltaMs);
    this._emitChange();

    const now = Date.now();
    const nakedHours = this.state.nakedSinceAt ? (now - this.state.nakedSinceAt) / 3600000 : 0;
    const underwearHours = this.state.underwearSinceAt ? (now - this.state.underwearSinceAt) / 3600000 : 0;
    if (nakedHours >= 4) {
      this._say(pick(DIALOGS.nakedNight, now), 'Sem dignidade', 9500, true);
    } else if (underwearHours >= 5 && this.state.hunger <= 55) {
      this._say(pick(DIALOGS.hungryAndUnderwearNight, now), 'Reclamando', 9500, true);
    } else if (this.state.hunger <= 55) {
      this._say(pick(DIALOGS.hungryNight, now), 'Faminto', 9500, true);
    } else if (underwearHours >= 4) {
      this._say(pick(DIALOGS.underwearNight, now), 'Com frio', 9500, true);
    } else if (this.state.isSleeping) {
      this._say('Dormi a noite inteira. Sobrevivi. Agora seria ótimo ter comida.', 'Acordado', 9000, true);
    } else {
      this._say(`Passaram ${hours} horas na simulação. Meu café continua imaginário.`, 'Cético', 8500, true);
    }
    return this.getSnapshot();
  }
}
