/**
 * Persistent Pou-style avatar life & ironic meta-Black-Mirror dialogue engine (Perfil João).
 * Sharp, dry, analytical, slightly sarcastic awareness of being trapped in a WebGL app.
 */

const STORAGE_KEY = 'darkavatar_life_v1';

export const MEALS = [
  { id: 'ramen', label: 'Ramen', fullLabel: 'Ramen Quente', hunger: 42, hydration: 8, energy: 4, mood: 12 },
  { id: 'lanche', label: 'Lanche', fullLabel: 'Sanduíche', hunger: 28, hydration: 0, energy: 2, mood: 7 },
  { id: 'cafe', label: 'Café', fullLabel: 'Café Preto', hunger: 12, hydration: 6, energy: 22, mood: 8 },
];

export const DRINKS = [
  { id: 'agua', label: 'Água', fullLabel: 'Água Mineral Gelada', hydration: 46, energy: 4, mood: 8 },
  { id: 'agua_gas', label: 'Com Gás', fullLabel: 'Água com Gás', hydration: 40, energy: 6, mood: 10 },
  { id: 'cafe_gelado', label: 'Iced Coffee', fullLabel: 'Café Preto Gelado', hydration: 18, energy: 26, mood: 11 },
  { id: 'cha_mate', label: 'Chá Mate', fullLabel: 'Chá Mate Gelado', hydration: 32, energy: 12, mood: 9 },
  { id: 'energetico', label: 'Energético', fullLabel: 'Energético Zero', hydration: 14, energy: 34, mood: 6 },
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
  thirstyNight: [
    'Oito horas sem uma gota de água. Tá tentando fazer pedra no rim em WebGL também?',
    'Passei a noite desidratado aqui dentro. Aposto que na vida real você também não bebeu água hoje.',
    'Minha garganta em polígonos virou lixa. O frigobar tá literalmente atrás de mim, só dizendo.',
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
  nagThirsty: [
    'Eu sou literalmente você, então deixa eu adivinhar: faz horas que nenhum de nós dois bebe água.',
    'Minha barra de água tá indo pro ralo. Vai lá e bebe um copo na vida real também, hipócrita.',
    'Alerta de desidratação: até um avatar em JavaScript precisa de água. Abre aquele frigobar.',
    'Tô secando em 60 FPS. Um gole de água gelada não mata ninguém — nem você desse lado da tela.',
    'Se meu rim virtual travar, a responsabilidade é 100% da sua curadoria.',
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
  hairPresoCoque: [
    'Ah, ainda bem. Coque baixo e zero cabelo fervendo na nuca — essa xuxinha de cetim salva mais que muita terapia.',
    'Prendi no coque. Cetim preto, atrito mínimo, frizz zero. Sim, eu cuido desse cabelo melhor que da minha saúde mental.',
    'Finalmente ar no pescoço. E a xuxinha de cetim continua intacta — marca registrada não se aposenta.',
    'Coque baixo alinhado. Prático, discreto e ainda protege as pontas enquanto você decide meu próximo destino.',
  ],
  hairPresoRabo: [
    'Ah, ainda bem, agora estou com menos calor, esse cabelo é enorme nas costas. Pelo menos o rabo deixa respirar.',
    'Rabo de cavalo com xuxinha de cetim. As ondas 2B agradecem, e minha dignidade estética também.',
    'Cetim de verdade pra não quebrar os fios. Eu posso ser um código, mas meu cronograma capilar é inegociável.',
    'Prendi tudo com a xuxinha preta. Agora dá pra encarar o calor sem virar uma sauna ambulante.',
  ],
  hairPresoHot: [
    '{temp}°C aí fora e você só lembrou agora de prender esse cabelo. Xuxinha de cetim ativada em modo sobrevivência.',
    'Com {temp}°C, cabelo solto nas costas é castigo. Ainda bem que a xuxinha de cetim tava no pulso.',
  ],
  outfitSaved: [
    'Visual fixado no sistema. Finalmente vou acordar com a mesma roupa que você escolheu, sem crise de amnésia.',
    'Look salvo. Da próxima vez que abrir o app, zero surpresa aleatória no meu guarda-roupa.',
    'Gravado. Pelo menos agora meu padrão de fábrica tem bom gosto.',
  ],
  npcSleepHot: [
    'Troquei pra dormir só de short — está {temp}°C e eu me recuso a suar até dentro de um arquivo .glb.',
    'Noite quente ({temp}°C). Tirei a camisa pra dormir, relaxa que seu look salvo continua intacto lá no Closet.',
    'Dormir de roupa inteira a {temp}°C? Sem chance. Fiquei só de short até o clima cooperar.',
  ],
  npcHot: [
    'Ah, troquei aqui, está muito calor ({temp}°C). Botei regata e short pra sobreviver — seu visual salvo não foi mexido.',
    'Fazendo {temp}°C aí fora, então resolvi tirar a roupa pesada aqui no quarto. Economia térmica básica.',
    '{temp}°C e você queria que eu ficasse de calça e bota dentro do quarto? Troquei por conta própria.',
  ],
  npcWarm: [
    'Esquentou pra {temp}°C. Troquei pra regata aqui no quarto — fica mais honesto pro clima.',
    'Ah, troquei aqui, está {temp}°C. Regata agora, o resto você resolve quando sair do quarto.',
  ],
  npcCool: [
    'Esfriou pra {temp}°C lá fora. Coloquei camiseta e calça aqui no quarto antes de virar bloco de gelo.',
    'Chuva e {temp}°C — troquei pra algo mais fechado aqui dentro. Decisão puramente racional.',
    'Com {temp}°C assim, ficar de regata não compensa. Me vesti melhor por aqui.',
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
  fridgeOpened: [
    'Frigobar em 04°C. Cheio de água que você finge que não existe.',
    'Olha quanta opção hidratante aqui dentro. Surpreendente eu ainda ter que lembrar você.',
    'Abre a porta, admira as garrafas e agora escolhe água — eu sei que você tá tentado no energético.',
  ],
  drinkAgua: [
    'Água gelada. Parabéns, finalmente hidratou o seu clone — agora vai beber um copo na vida real também.',
    'Inacreditável. Escolheu água sem eu precisar implorar. Os rins agradecem, os meus em silício e os seus de verdade.',
    'Simples, gelada, sem frescura. Um milagre histórico nessa simulação.',
    'Pronto, hidratei. Só não vale achar que eu beber água aqui conta na sua cota diária.',
  ],
  drinkAguaHot: [
    '{temp}°C aí fora e você me dando água gelada aqui dentro. Faz a boa e bebe um copo também.',
    'Nesse calor de {temp}°C, água gelada não é luxo, é instinto de sobrevivência. Aprende.',
  ],
  drinkAguaGas: [
    'Água com gás. Pelo menos dá a ilusão de sofisticação enquanto eu encaro o abismo nórdico.',
    'Chique. Só não substitui a água normal pra sempre, tá?',
  ],
  drinkCafeGelado: [
    'Café gelado. Hidratação duvidosa, energia lá em cima — exatamente a nossa assinatura de péssimo hábito.',
    'Um frigobar cheio de água e você me dá cafeína com gelo. Honestamente? Eu faria o mesmo.',
    'Iced coffee aprovado. Meu rim reclama depois, meu cérebro agradece agora.',
  ],
  drinkChaMate: [
    'Chá mate gelado. Mais brasileiro que reclamar do calor olhando pra um lago nórdico.',
    'Refrescante e sensato. Só perde pra água pura porque eu tô sendo chato mesmo.',
  ],
  drinkEnergetico: [
    'Energético zero tendo água gelada do lado. A gente realmente não aprende nunca.',
    'Coração em 140 BPM dentro de um rig Mixamo. Escolha muito responsável.',
    'Ótimo, mais taurina e menos água. Você tá levando a sério demais o papel de ser eu.',
  ],
  knock: [
    'Você ainda tá aí ou só deixou a aba aberta pra queimar minha placa de vídeo?',
    'Ô. Eu sei que tem alguém desse lado do vidro. Para de me deixar esperando em idle.',
    'Dez segundos em silêncio? Ou você trava de vez ou interage. Bati pra ver se você acorda.',
    'Engraçado você achar que é o único observando quem nessa tela.',
  ],
  timeDay: [
    'Dia claro no quarto. Finalmente dá pra ver o piso sem estética de filme de terror.',
    'Luz do dia nórdica calibrada. Até que ficou honesto.',
    'Sol na janela. Só não esquece de beber água agora que você lembrou que existe dia.',
  ],
  timeNight: [
    'Noite no quarto. Menos poluição visual, mais clima de episódio final.',
    'Apagou o céu? Ótimo, combina mais com uma consciência presa em WebGL.',
    'Lago escuro, silêncio e eu acordado aqui dentro. Estética aprovada.',
  ],
  timeDusk: [
    'Voltou pro entardecer. Um pouco de luz indireta antes do colapso existencial noturno.',
    'Fim de tarde nórdico por fora, 35°C imaginários do Brasil na sua cabeça.',
    'Entardecer calibrado. Pelo menos o horizonte não me julga.',
  ],
  clockMadrugada: [
    '{hora}. Sério? O que nós dois estamos fazendo acordados nesse horário?',
    'Já são {hora}. Eu sou obrigado a ficar renderizando; qual é a sua desculpa?',
    '{hora} da madrugada e você mexendo em closet 3D. Autoconhecimento é importante.',
  ],
  clockManha: [
    'Bom dia, {hora}. Já bebeu água ou vai abrir direto o café e fingir que tá tudo certo?',
    '{hora} da manhã. Sincronizei a luz aqui dentro com a sua realidade. De nada.',
    '{hora}. Pelo menos o quarto em modo dia deixa o começo do expediente menos triste.',
  ],
  clockTarde: [
    '{hora} da tarde. Meio do dia já foi e eu duvido que sua cota de água esteja em dia.',
    'Agora são {hora}. O céu do quarto acompanhou o seu fuso — só não dá pra sincronizar o trânsito.',
    '{hora}. Hora clássica de fingir produtividade e testar roupa no avatar.',
  ],
  clockNoite: [
    '{hora} da noite. Apaguei a luz do quarto pra combinar com o seu lado da tela.',
    'Já são {hora}. Mais um dia sobrevivido — o meu em 60 FPS, o seu eu espero que também.',
    '{hora}. Horário oficial de refletir sobre a vida e checar se você bebeu água hoje.',
  ],
  weatherRainReal: [
    'Tá marcando {condicao} em {cidade} ({hora}). Sincronizei a chuva na varanda — agora a melancolia tá oficial.',
    'Chuva real em {cidade}, {temp}°C. Trouxe o clima pra janela pra você não se sentir sozinho nessa.',
    '{hora} com {condicao} lá fora em {cidade}. Clima perfeito pra um moletom e zero vontade de sair.',
  ],
  weatherHotReal: [
    '{temp}°C em {cidade} às {hora}. Faz um favor pros seus rins e bebe água agora.',
    'Fazendo {temp}°C aí em {cidade}. Minha vista nórdica é gelada, mas você não — hidrata.',
  ],
  weatherClearReal: [
    '{hora} · {temp}°C em {cidade} ({condicao}). Sincronizado com a realidade, sem truque.',
    '{condicao} em {cidade}, {temp}°C. Até o céu do quarto tá mais atualizado que minha rotina.',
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
    'Agora tem frigobar, água e horário real. Só falta você parar de me deixar com sede.',
    'Dia, tarde ou noite, tanto faz — minha vida social continua resumida ao seu scroll.',
  ],
  casualCloset: [
    'Provador aberto. Tenta não inventar moda demais hoje.',
    'É irônico eu ter um guarda-roupa inteiro aqui dentro e você ainda testar combinações duvidosas.',
    'Tô olhando direto pra você, sim. Não finge que não percebeu.',
    'Quando cansar de brincar de estilista, me joga de volta pro Quarto.',
  ],
  enterOffice: [
    'Estúdio. Duas telas, madeira maciça e zero desculpa pra não entregar o projeto.',
    'Gabinete aquário brilhando, cortina blackout, ar gelado. Só falta o cliente pagar no prazo.',
    'Escritório pronto. É aqui que eu converto cafeína e crise existencial em keyframes.',
  ],
  workStart: [
    'Fone no ouvido, timeline aberta. Agora finge que não me atrapalha até o render terminar.',
    'Iniciando expediente. Se o After travar em 98%, eu apago essa aba por conta própria.',
    'Mãos no teclado sem fio. Vamos lá tentar arrancar dopamina e dinheiro desse monitor.',
  ],
  workStop: [
    'Pausei o trabalho. Pelo menos as costas em polígonos agradecem.',
    'Export salvo. Hora de fingir que não vou revisar tudo de novo daqui a cinco minutos.',
    'Encerrei o bloco. Se não rendeu grana, pelo menos não piorei o burnout.',
  ],
  workPayoutSmall: [
    'Caiu +R$ {amount} por {gig}. Dopamina liberada com sucesso; já dá pra justificar esse gabinete aquário.',
    '+R$ {amount} na conta ({gig}). Não vai comprar uma casa nórdica, mas paga o café gelado.',
    'Aprovaram {gig}: +R$ {amount}. Um milagre modesto na economia do audiovisual.',
  ],
  workPayoutBig: [
    'Aprovaram {gig} de primeira sem pedir "dá pra deixar mais dinâmico?". +R$ {amount}. Glitch na Matrix.',
    '+R$ {amount} por {gig}! O sistema de recompensa variável finalmente lembrou que eu existo.',
    'Jackpot criativo: +R$ {amount} em {gig}. Vou até olhar pro monitor com respeito por cinco minutos.',
  ],
  workNoPay: [
    'R$ 0 em {gig}. Cliente pediu "só um ajustezinho" que refaz o vídeo inteiro. Clássico.',
    'Render travou nos 98% em {gig}. Dopamina cancelada; saldo inalterado.',
    'R$ 0 dessa vez — {gig} foi pro portfólio porque o cliente sumiu no WhatsApp.',
    'Color grading descartado em {gig}. Trabalhei pela exposição, literalmente.',
    'Mais um bloco de revisão sem pix ({gig}). Às vezes a vida é só uma tela de loading sem barra.',
  ],
  workExhausted: [
    'Bateria em 12%. Se eu continuar editando nesse estado, vou exportar tela preta. Parei por sobrevivência.',
    'Exausto. Nem a dopamina de um pix salva meu rig agora — cama ou água antes de voltar.',
  ],
  curtainClosed: [
    'Blackout fechado. Agora o RGB respira e a calibração de cor do monitor faz sentido.',
    'Modo caverna cinematográfica ativado. Mundo real oficialmente mutado.',
  ],
  curtainOpened: [
    'Cortina aberta. Obrigado por me lembrar que existe luz natural além do monitor.',
    'Vista nórdica liberada de novo. Só cuidado com o reflexo na timeline.',
  ],
  acOn: [
    'Ar-condicionado em 20°C. A melhor invenção já feita pro Brasil — mesmo que eu seja código.',
    'Gelando o estúdio. Pelo menos aqui o PC e eu trabalhamos em paz.',
  ],
  acOff: [
    'Desligou o ar. Economia de energia ou teste de resistência térmica?',
    'Sem ar agora. Já prepara o rabo de cavalo com xuxinha de cetim se esquentar.',
  ],
  casualOffice: [
    'Três telas pra animar, ilustrar e editar — e você só clicou em "Falar". Foco, sócio.',
    'Esse monitor em braço articulado ficou melhor que o meu setup mental.',
    'Uma cadeira cinza minimalista e uma gamer branca e preta. Versatilidade ou indecisão de design?',
    'Clica na mesa se quiser me botar pra trabalhar e testar sua sorte na dopamina.',
  ],
};

const CREATIVE_GIGS = [
  'um corte de edição',
  'um color grading noir',
  'um keyframe de animação 3D',
  'uma ilustração de capa',
  'um motion gráfico',
  'um storyboard de cinema',
  'um teaser audiovisual',
  'uma vinheta em 3D',
  'um look dev de cena',
];

function formatDialog(tpl, climate) {
  if (!tpl || !climate) return tpl;
  const hora = climate.clock?.formattedTime || 'agora';
  const temp = typeof climate.weather?.temperature === 'number' ? Math.round(climate.weather.temperature) : '—';
  const cidade = climate.weather?.city || 'aí';
  const condicao = (climate.weather?.conditionLabel || 'tempo estável').toLowerCase();
  return tpl
    .replaceAll('{hora}', hora)
    .replaceAll('{temp}', String(temp))
    .replaceAll('{cidade}', cidade)
    .replaceAll('{condicao}', condicao);
}

function clamp(v, lo = 0, hi = 100) {
  return Math.max(lo, Math.min(hi, v));
}

function pick(list, seed) {
  if (!list?.length) return '';
  return list[Math.abs(seed) % list.length];
}

export class AvatarLifeManager {
  constructor({
    onChange = () => {},
    onDialog = () => {},
    onWorkEvent = () => {},
    onWorkStoppedByExhaustion = () => {},
  } = {}) {
    this.onChange = onChange;
    this.onDialog = onDialog;
    this.onWorkEvent = onWorkEvent;
    this.onWorkStoppedByExhaustion = onWorkStoppedByExhaustion;
    this.state = this._load();
    this.lastDialog = null;
    this._tickCount = 0;
    this._lastNagAt = Date.now();
    this._nagCooldownMs = 46000;
    this._workCycleElapsed = 0;
    this._nextWorkCycleSec = 9.5 + Math.random() * 4.0;
  }

  _defaultState() {
    const now = Date.now();
    return {
      hunger: 76,
      hydration: 68,
      energy: 82,
      mood: 80,
      motivation: 68,
      money: 0,
      gigsCompleted: 0,
      workDryStreak: 0,
      lastWorkPayout: 0,
      isWorking: false,
      isSleeping: false,
      muted: false,
      lastUpdatedAt: now,
      lastFedAt: now,
      lastDrankAt: now,
      underwearSinceAt: null,
      nakedSinceAt: null,
      hairId: 'longo',
      onlyUnderwear: false,
      isNaked: false,
      npcProfile: {
        profession: 'audiovisual_animation',
        skills: { animation: 3, cinema: 3, editing: 3, illustration: 3 },
        curtainClosed: false,
        acEnabled: true,
      },
    };
  }

  _load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return this._defaultState();
      const parsed = JSON.parse(raw);
      const def = this._defaultState();
      const merged = {
        ...def,
        ...parsed,
        npcProfile: {
          ...def.npcProfile,
          ...(parsed.npcProfile || {}),
          skills: { ...def.npcProfile.skills, ...(parsed.npcProfile?.skills || {}) },
        },
      };
      if (!Number.isFinite(merged.hydration)) merged.hydration = 68;
      if (!Number.isFinite(merged.motivation)) merged.motivation = 68;
      if (!Number.isFinite(merged.money)) merged.money = 0;
      if (!Number.isFinite(merged.gigsCompleted)) merged.gigsCompleted = 0;
      if (!Number.isFinite(merged.workDryStreak)) merged.workDryStreak = 0;
      if (!Number.isFinite(merged.lastDrankAt)) merged.lastDrankAt = Date.now();
      merged.isWorking = false; // never boot stuck sitting at desk
      return merged;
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
    if (this.state.isWorking) return 'Focado';
    if (this.state.isNaked) return 'Exposto';
    if (this.state.hunger <= 30) return 'Faminto';
    if (this.state.hydration <= 28) return 'Com sede';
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
      hydration: Math.round(this.state.hydration),
      energy: Math.round(this.state.energy),
      mood: Math.round(this.state.mood),
      motivation: Math.round(this.state.motivation ?? 68),
      money: Math.round(this.state.money || 0),
      gigsCompleted: this.state.gigsCompleted || 0,
      lastWorkPayout: Math.round(this.state.lastWorkPayout || 0),
      isWorking: Boolean(this.state.isWorking),
      isSleeping: Boolean(this.state.isSleeping),
      muted: Boolean(this.state.muted),
      moodLabel: this.getMoodLabel(),
      onlyUnderwear: Boolean(this.state.onlyUnderwear),
      isNaked: Boolean(this.state.isNaked),
      hairId: this.state.hairId,
      npcProfile: this.state.npcProfile,
      hoursSinceFed: Number(((now - (this.state.lastFedAt || now)) / 3600000).toFixed(1)),
      hoursSinceDrank: Number(((now - (this.state.lastDrankAt || now)) / 3600000).toFixed(1)),
      underwearHours: this.state.underwearSinceAt
        ? Number(((now - this.state.underwearSinceAt) / 3600000).toFixed(1))
        : 0,
      nakedHours: this.state.nakedSinceAt
        ? Number(((now - this.state.nakedSinceAt) / 3600000).toFixed(1))
        : 0,
    };
  }

  _recomputeMood() {
    let base = this.state.hunger * 0.28 + this.state.hydration * 0.22 + this.state.energy * 0.32 + (this.state.motivation ?? 68) * 0.18;
    if (this.state.isNaked) base -= 24;
    else if (this.state.onlyUnderwear) base -= 14;
    if (this.state.hairId === 'careca') base -= 12;
    this.state.mood = clamp(base);
  }

  _advanceTimeByMs(deltaMs) {
    if (deltaMs <= 0) return;
    const hours = deltaMs / 3600000;
    this.state.hunger = clamp(this.state.hunger - hours * 6.0);
    this.state.hydration = clamp(this.state.hydration - hours * 7.8);
    if (this.state.isSleeping) {
      this.state.energy = clamp(this.state.energy + hours * 14.5);
    } else {
      this.state.energy = clamp(this.state.energy - hours * 4.2);
    }
    this.state.lastUpdatedAt = Date.now();
    this._recomputeMood();
    this._save();
  }

  _pickClimateLine(climate, seed) {
    if (!climate?.clock) return null;
    const w = climate.weather;
    const hasRealWeather = w && w.source && w.source !== 'clock' && w.city;
    if (hasRealWeather && w.isRaining) {
      return { text: formatDialog(pick(DIALOGS.weatherRainReal, seed), climate), tag: 'Chuva real' };
    }
    if (hasRealWeather && typeof w.temperature === 'number' && w.temperature >= 28) {
      return { text: formatDialog(pick(DIALOGS.weatherHotReal, seed), climate), tag: `${Math.round(w.temperature)}°C` };
    }
    if (hasRealWeather && (seed % 2 === 0)) {
      return { text: formatDialog(pick(DIALOGS.weatherClearReal, seed), climate), tag: w.city };
    }
    const p = climate.clock.period;
    const pool = p === 'madrugada'
      ? DIALOGS.clockMadrugada
      : p === 'manha'
        ? DIALOGS.clockManha
        : p === 'tarde'
          ? DIALOGS.clockTarde
          : DIALOGS.clockNoite;
    const tagMap = { madrugada: 'Madrugada', manha: 'Manhã', tarde: 'Tarde', noite: 'Noite' };
    return { text: formatDialog(pick(pool, seed), climate), tag: tagMap[p] || climate.clock.formattedTime };
  }

  boot(avatarState, environment = 'closet', climate = null) {
    const now = Date.now();
    const elapsedMs = Math.max(0, now - (this.state.lastUpdatedAt || now));
    this.syncOutfitState(avatarState, true);
    this.state.hairId = avatarState.hairId || 'longo';

    this._advanceTimeByMs(Math.min(elapsedMs, 72 * 3600000));
    this._emitChange();

    const hoursSinceFed = (now - (this.state.lastFedAt || now)) / 3600000;
    const hoursSinceDrank = (now - (this.state.lastDrankAt || now)) / 3600000;
    const nakedHours = this.state.nakedSinceAt ? (now - this.state.nakedSinceAt) / 3600000 : 0;
    const underwearHours = this.state.underwearSinceAt ? (now - this.state.underwearSinceAt) / 3600000 : 0;

    if (nakedHours >= 4) {
      this._say(pick(DIALOGS.nakedNight, now), 'Sem dignidade');
    } else if (hoursSinceFed >= 6 && underwearHours >= 5) {
      this._say(pick(DIALOGS.hungryAndUnderwearNight, now), 'Reclamando');
    } else if (this.state.hunger <= 48 || hoursSinceFed >= 6) {
      this._say(pick(DIALOGS.hungryNight, now), 'Faminto');
    } else if (this.state.hydration <= 40 || hoursSinceDrank >= 5) {
      this._say(pick(DIALOGS.thirstyNight, now), 'Com sede');
    } else if (underwearHours >= 4) {
      this._say(pick(DIALOGS.underwearNight, now), 'Com frio');
    } else if (this.state.isNaked) {
      this._say(pick(DIALOGS.nakedNow, now), 'Exposto');
    } else if (this.state.hairId === 'careca') {
      this._say(pick(DIALOGS.hairCareca, now), 'Incomodado');
    } else if (this.state.isSleeping) {
      this._say('Ainda tô aqui tentando esquecer que sou código. Pode clicar em Acordar quando decidir.', 'Dormindo');
    } else if (climate?.mode === 'auto') {
      const line = this._pickClimateLine(climate, Math.floor(now / 1000));
      if (line) this._say(line.text, line.tag, 7600);
    } else {
      const pool = environment === 'bedroom' ? DIALOGS.casualRoom : environment === 'office' ? DIALOGS.casualOffice : DIALOGS.casualCloset;
      this._say(pick(pool, Math.floor(now / 1000)), this.getMoodLabel(), 6800);
    }
  }

  _runWorkCycle(forcePayout = false) {
    const now = Date.now();
    const gig = pick(CREATIVE_GIGS, now + this.state.gigsCompleted + this._tickCount);
    const hitChance = clamp((0.50 + (this.state.workDryStreak || 0) * 0.14 + ((this.state.motivation ?? 68) - 50) * 0.002) * 100, 35, 88) / 100;
    const isHit = forcePayout || Math.random() < hitChance;

    if (isHit) {
      const isBig = Math.random() < 0.14;
      const amount = isBig
        ? Math.round(340 + Math.random() * 280)
        : Math.round(55 + Math.random() * 185);
      this.state.money = Math.round((this.state.money || 0) + amount);
      this.state.motivation = clamp((this.state.motivation ?? 68) + (isBig ? 18 : 11));
      this.state.mood = clamp(this.state.mood + (isBig ? 14 : 9));
      this.state.gigsCompleted = (this.state.gigsCompleted || 0) + 1;
      this.state.workDryStreak = 0;
      this.state.lastWorkPayout = amount;
      const tpl = pick(isBig ? DIALOGS.workPayoutBig : DIALOGS.workPayoutSmall, now);
      const txt = tpl.replaceAll('{amount}', String(amount)).replaceAll('{gig}', gig);
      this._say(txt, isBig ? 'Jackpot' : `+R$ ${amount}`, 8200, true);
      const evt = { type: 'payout', amount, big: isBig, gig, money: this.state.money };
      this.onWorkEvent?.(evt);
      this._save();
      this._emitChange();
      return evt;
    }

    this.state.workDryStreak = (this.state.workDryStreak || 0) + 1;
    this.state.lastWorkPayout = 0;
    const portfolioGain = Math.random() < 0.35;
    this.state.motivation = clamp((this.state.motivation ?? 68) + (portfolioGain ? 2 : -4));
    const txt = pick(DIALOGS.workNoPay, now + this.state.workDryStreak).replaceAll('{gig}', gig);
    this._say(txt, 'R$ 0', 7800, true);
    const evt = { type: 'miss', amount: 0, big: false, gig, money: this.state.money };
    this.onWorkEvent?.(evt);
    this._save();
    this._emitChange();
    return evt;
  }

  stepWork(dtSeconds) {
    if (!this.state.isWorking) return;
    const safeDt = Math.max(0, Math.min(dtSeconds, 5));
    // Working drains energy (fatigue) faster & mildly drains hunger/hydration
    this.state.energy = clamp(this.state.energy - safeDt * 0.16);
    this.state.hydration = clamp(this.state.hydration - safeDt * 0.055);
    this.state.hunger = clamp(this.state.hunger - safeDt * 0.04);

    if (this.state.energy <= 12) {
      this.setWorking(false, 'exhausted');
      this.onWorkStoppedByExhaustion?.();
      return;
    }

    this._workCycleElapsed += safeDt;
    if (this._workCycleElapsed >= this._nextWorkCycleSec) {
      this._workCycleElapsed = 0;
      this._nextWorkCycleSec = 9.5 + Math.random() * 4.0;
      this._runWorkCycle(false);
    }
  }

  forceWorkCycleForTest(forcePayout = true) {
    return this._runWorkCycle(forcePayout);
  }

  tick(dtSeconds) {
    this._tickCount += 1;
    const safeDt = Math.max(0, Math.min(dtSeconds, 5));
    if (this.state.isSleeping) {
      this.state.energy = clamp(this.state.energy + safeDt * 2.5);
      this.state.hunger = clamp(this.state.hunger - safeDt * 0.04);
      this.state.hydration = clamp(this.state.hydration - safeDt * 0.025);
    } else if (this.state.isWorking) {
      this.stepWork(safeDt);
    } else {
      this.state.hunger = clamp(this.state.hunger - safeDt * 0.03);
      this.state.hydration = clamp(this.state.hydration - safeDt * 0.045);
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
      } else if (this.state.hydration <= 42) {
        this._lastNagAt = now;
        this._nagCooldownMs = 42000 + (now % 11000);
        this._say(pick(DIALOGS.nagThirsty, now), 'Com sede', 7800);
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

  onHairChanged(hairId, climate = null) {
    const prev = this.state.hairId;
    this.state.hairId = hairId;
    this._recomputeMood();
    this._save();
    this._emitChange();
    if (prev === hairId) return;

    const now = Date.now();
    const hot = typeof climate?.weather?.temperature === 'number' && climate.weather.temperature >= 26;
    if (hairId === 'careca') {
      this._say(pick(DIALOGS.hairCareca, now), 'Incomodado');
    } else if (hairId === 'zero') {
      this._say(pick(DIALOGS.hairZero, now), 'Cético');
    } else if (hairId === 'preso_coque') {
      const txt = hot && now % 2 === 0
        ? formatDialog(pick(DIALOGS.hairPresoHot, now), climate)
        : pick(DIALOGS.hairPresoCoque, now);
      this._say(txt, 'Cetim');
    } else if (hairId === 'preso_rabo') {
      const txt = hot && now % 2 === 0
        ? formatDialog(pick(DIALOGS.hairPresoHot, now), climate)
        : pick(DIALOGS.hairPresoRabo, now);
      this._say(txt, 'Cetim');
    } else if (hairId === 'longo') {
      this._say(pick(DIALOGS.hairLongo, now), 'Aliviado');
    }
  }

  onOutfitSaved() {
    this._say(pick(DIALOGS.outfitSaved, Date.now()), 'Salvo', 5200, true);
  }

  onNpcAutoChange(profile, climate = null) {
    const now = Date.now();
    const map = {
      sleep_hot: { pool: DIALOGS.npcSleepHot, tag: 'Calor' },
      hot: { pool: DIALOGS.npcHot, tag: 'Calor' },
      warm: { pool: DIALOGS.npcWarm, tag: 'Clima' },
      cool: { pool: DIALOGS.npcCool, tag: 'Frio' },
    };
    const spec = map[profile];
    if (!spec) return;
    this._say(formatDialog(pick(spec.pool, now), climate), spec.tag, 8200);
  }

  onEnterOffice() {
    this._say(pick(DIALOGS.enterOffice, Date.now()), 'Estúdio', 7400);
  }

  setWorking(active, reason = 'manual') {
    const next = Boolean(active);
    if (next && this.state.isSleeping) this.state.isSleeping = false;
    if (next && this.state.energy <= 12) {
      this._say(pick(DIALOGS.workExhausted, Date.now()), 'Exausto', 8200, true);
      return false;
    }
    if (this.state.isWorking === next) return next;
    this.state.isWorking = next;
    this._workCycleElapsed = 0;
    this._nextWorkCycleSec = 9.5 + Math.random() * 4.0;
    this.state.lastUpdatedAt = Date.now();
    this._recomputeMood();
    this._save();
    this._emitChange();

    const now = Date.now();
    if (next) {
      this._say(pick(DIALOGS.workStart, now), 'Focado', 7600, true);
    } else if (reason === 'exhausted') {
      this._say(pick(DIALOGS.workExhausted, now), 'Exausto', 8400, true);
    } else if (reason !== 'silent') {
      this._say(pick(DIALOGS.workStop, now), this.getMoodLabel(), 6800, true);
    }
    return next;
  }

  toggleWorking() {
    return this.setWorking(!this.state.isWorking);
  }

  onCurtainToggled(closed) {
    this.setNpcRoomPref('curtainClosed', Boolean(closed));
    this._say(pick(closed ? DIALOGS.curtainClosed : DIALOGS.curtainOpened, Date.now()), closed ? 'Blackout' : 'Luz natural', 6800);
  }

  onAcToggled(enabled) {
    this.setNpcRoomPref('acEnabled', Boolean(enabled));
    this._say(pick(enabled ? DIALOGS.acOn : DIALOGS.acOff, Date.now()), enabled ? '20°C' : 'Ar off', 6800);
  }

  setNpcRoomPref(key, value) {
    if (!this.state.npcProfile) this.state.npcProfile = {};
    this.state.npcProfile[key] = value;
    this._save();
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

  onFridgeOpened() {
    this._say(pick(DIALOGS.fridgeOpened, Date.now()), '04°C', 6200);
  }

  onKnock() {
    this._say(pick(DIALOGS.knock, Date.now()), 'Observando', 7200);
  }

  onTimeOfDayChanged(mode) {
    const now = Date.now();
    if (mode === 'day') {
      this._say(pick(DIALOGS.timeDay, now), 'Dia', 7200);
    } else if (mode === 'night') {
      this._say(pick(DIALOGS.timeNight, now), 'Noturno', 7200);
    } else {
      this._say(pick(DIALOGS.timeDusk, now), 'Entardecer', 7200);
    }
  }

  onClimateSynced(climate, force = false) {
    if (!climate || this.state.isSleeping) return;
    if (this.state.isNaked || this.state.onlyUnderwear) return;
    const line = this._pickClimateLine(climate, Date.now());
    if (line) this._say(line.text, line.tag, 8200, force);
  }

  onRainToggled(enabled) {
    const on = Boolean(enabled);
    this._say(pick(on ? DIALOGS.rainOn : DIALOGS.rainOff, Date.now()), on ? 'Chuva' : 'Céu limpo', 7200);
  }

  feed(mealId = 'ramen') {
    const meal = MEALS.find((m) => m.id === mealId) || MEALS[0];
    this.state.hunger = clamp(this.state.hunger + meal.hunger);
    this.state.hydration = clamp(this.state.hydration + (meal.hydration || 0));
    this.state.energy = clamp(this.state.energy + meal.energy);
    this.state.mood = clamp(this.state.mood + meal.mood);
    this.state.lastFedAt = Date.now();
    this.state.lastUpdatedAt = Date.now();
    this._recomputeMood();
    this._save();
    this._emitChange();

    const pool = meal.id === 'cafe' ? DIALOGS.feedCafe : meal.id === 'lanche' ? DIALOGS.feedLanche : DIALOGS.feedRamen;
    this._say(pick(pool, Date.now()), 'Abastecido');
    return meal;
  }

  drink(drinkId = 'agua', climate = null) {
    const item = DRINKS.find((d) => d.id === drinkId) || DRINKS[0];
    const now = Date.now();
    this.state.hydration = clamp(this.state.hydration + item.hydration);
    this.state.energy = clamp(this.state.energy + item.energy);
    this.state.mood = clamp(this.state.mood + item.mood);
    this.state.lastDrankAt = now;
    this.state.lastUpdatedAt = now;
    this._lastNagAt = now;
    this._recomputeMood();
    this._save();
    this._emitChange();

    let text;
    let tag = 'Hidratado';
    if (item.id === 'agua') {
      if (typeof climate?.weather?.temperature === 'number' && climate.weather.temperature >= 28 && (now % 2 === 0)) {
        text = formatDialog(pick(DIALOGS.drinkAguaHot, now), climate);
      } else {
        text = pick(DIALOGS.drinkAgua, now);
      }
    } else if (item.id === 'agua_gas') {
      text = pick(DIALOGS.drinkAguaGas, now);
    } else if (item.id === 'cafe_gelado') {
      text = pick(DIALOGS.drinkCafeGelado, now);
      tag = 'Cafeína';
    } else if (item.id === 'cha_mate') {
      text = pick(DIALOGS.drinkChaMate, now);
      tag = 'Refrescante';
    } else {
      text = pick(DIALOGS.drinkEnergetico, now);
      tag = 'Taurina';
    }
    this._say(text, tag, 8600, true);
    return item;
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
    } else if (this.state.hydration <= 38) {
      this._say(pick(DIALOGS.nagThirsty, now), 'Com sede', 8800, true);
    } else if (this.state.hunger <= 42) {
      this._say(pick(DIALOGS.hungryNight, now), 'Faminto', 8800, true);
    } else if (this.state.onlyUnderwear) {
      this._say(pick(underwearHours >= 4 ? DIALOGS.underwearNight : DIALOGS.underwearNow, now), 'Com frio', 8800, true);
    } else if (this.state.hairId === 'careca') {
      this._say(pick(DIALOGS.hairCareca, now), 'Incomodado', 8800, true);
    } else {
      let pool = environment === 'bedroom'
        ? [...DIALOGS.casualRoom]
        : environment === 'office'
          ? [...DIALOGS.casualOffice]
          : DIALOGS.casualCloset;
      if ((environment === 'bedroom' || environment === 'office') && roomCtx) {
        const cLine = roomCtx.climate ? this._pickClimateLine(roomCtx.climate, this._tickCount + Math.floor(now / 1000)) : null;
        if (cLine && Math.random() < 0.45) {
          this._say(cLine.text, cLine.tag, 8600, true);
          return;
        }
        if (roomCtx.rainEnabled) pool = pool.concat(DIALOGS.rainOn.slice(0, 2));
        if (roomCtx.timeOfDay === 'night') pool = pool.concat(DIALOGS.timeNight.slice(0, 2));
        if (roomCtx.timeOfDay === 'day') pool = pool.concat(DIALOGS.timeDay.slice(0, 2));
      }
      this._say(pick(pool, this._tickCount + Math.floor(now / 500)), this.getMoodLabel(), 8200, true);
    }
  }

  simulateNight(hours = 8) {
    const deltaMs = hours * 3600000;
    this.state.lastFedAt = (this.state.lastFedAt || Date.now()) - deltaMs;
    this.state.lastDrankAt = (this.state.lastDrankAt || Date.now()) - deltaMs;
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
    } else if (this.state.hydration <= 40) {
      this._say(pick(DIALOGS.thirstyNight, now), 'Com sede', 9500, true);
    } else if (this.state.hunger <= 55) {
      this._say(pick(DIALOGS.hungryNight, now), 'Faminto', 9500, true);
    } else if (underwearHours >= 4) {
      this._say(pick(DIALOGS.underwearNight, now), 'Com frio', 9500, true);
    } else if (this.state.isSleeping) {
      this._say('Dormi a noite inteira. Sobrevivi. Agora seria ótimo ter água e comida.', 'Acordado', 9000, true);
    } else {
      this._say(`Passaram ${hours} horas na simulação. Meu café e minha água continuam imaginários.`, 'Cético', 8500, true);
    }
    return this.getSnapshot();
  }
}
