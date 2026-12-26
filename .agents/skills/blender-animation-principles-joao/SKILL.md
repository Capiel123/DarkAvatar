---
name: blender-animation-principles-joao
description: Aplica os 10 princípios de animação 3D e direção de acting em clipes Mixamo e poses do DarkAvatar no Blender 5.x (headless ou MCP) e no Three.js, calibrados para a biomecânica, peso e linguagem corporal real do João (1,75 m, 73–75 kg, shape em V, postura reservada/noir). Use ao polir animações como Mixamo_Walk, Mixamo_Idle, Mixamo_Knock, criar poses de lookbook ou configurar física secundária de cabelo e acessórios.
---

# Princípios de Animação & Acting do DarkAvatar (Perfil João)

## Quando usar e resultado esperado
Use esta skill sempre que for:
1. Polir ou retargetar clipes do **Mixamo** (`Mixamo_Walk`, `Mixamo_Idle`, `Mixamo_Knock`, ou novos clipes `.fbx`/`.glb`) no esqueleto de 32 ossos (`22 mixamorig:*` + `10 Hair_*`).
2. Criar poses estáticas ou ciclos de lookbook no Blender (headless via `bpy` ou MCP).
3. Ajustar curvas, velocidade, *Head Look-At* ou dinâmica de mola (`updateHairDynamics`) no Three.js (`AnimationManager.js`).

**Resultado esperado:** animações com peso real, zero aspecto "Saltitão" ou robótico, silhueta limpa em V, respeito às proporções de 1,75 m / 73–75 kg e atuação fiel ao temperamento reservado, observador e contido do João.

---

## 1. Bíblia de Acting & Biomecânica (Referência Física e Psicológica)

Antes de mexer em qualquer curva, respeite a identidade física e comportamental do personagem:
* **Medidas e Massa:** 1,75 m, 73–75 kg, físico atlético enxuto com **ombros/dorsais largos e cintura fina (shape em V/X)**. O centro de gravidade é firme e estável, sem leveza cartunesca.
* **Arquétipo de Movimento (Leopardo-das-neves + Corvo):**
  * **Economia de energia:** movimentos curtos, precisos e sem alarde. Nada de gestos largos, abertos ou espalhafatosos.
  * **Postura:** coluna neutra e alinhada (sem corcunda e sem peito estufado exagerado), ombros baixos e relaxados, queixo paralelo ao chão ou levemente recolhido (olhar atento/observador).
  * **Ritmo interno:** calma controlada. Em vez de reagir no automático ou de forma afobada, há uma micro-pausa de leitura antes de uma mudança de direção ou olhar.
  * **Expressão corporal:** presença séria e silenciosa. Os braços ficam mais próximos ao tronco em repouso e na caminhada, valorizando a linha vertical das roupas e dos acessórios prateados.

---

## 2. Os 10 Princípios Adaptados para o DarkAvatar

### 1. Peso e Massa (Weight & Timing / Spacing)
* **Erro comum no Mixamo:** caminhada apressada, salto vertical alto no `Hips` (efeito "Saltitão") e curvas quase lineares.
* **Regra técnica (Blender `bpy`):**
  * Escale a oscilação vertical (eixo Z no Blender / Y no glTF) do osso `mixamorig:Hips` para **50%–65%** da amplitude original.
  * Use interpolação `BEZIER` com `AUTO_CLAMPED` e suavize o topo da passada (levíssimo *hang time* no *passing position*) e firme o contato do calcanhar no chão.
  * **Timing base:** `Mixamo_Walk` com velocidade reproduzida em **`0.80` a `0.85`** (passada cadenciada, pesada e natural). Em `Mixamo_Idle`, ciclos de respiração lentos (3,5 a 4,5 segundos por ciclo).

### 2. Antecipação (Anticipation)
* **Regra de atuação:** antes de ações intencionais (como virar para a câmera, iniciar a caminhada ou o `Mixamo_Knock` de bater na tela), nunca dispare o braço ou o tronco no frame 1.
* **Regra técnica:**
  * Insira 4 a 6 frames de preparação sutil: os olhos/cabeça (`Head` + `Neck`) começam a virar primeiro (2 frames antes do tronco), seguidos de um leve deslocamento de peso no `Hips` para a perna de apoio antes de o pé avançar.

### 3. Encenação e Silhueta (Staging)
* **Objetivo:** deixar o shape em V, o cabelo longo 2A/2B, a corrente grumet e a fivela do cinto legíveis de qualquer ângulo.
* **Regra técnica:**
  * **Espaçamento de braços (*Arm Space*):** evite que os braços fiquem colados na costela (esmagando a dorsal/regata) ou abertos demais feito gorila. Mantenha um vão limpo de **3 a 6 cm** entre o antebraço/mão e o quadril em pose neutra e na caminhada.
  * Evite sobrepor os braços na frente do rosto ou do peito nas poses de lookbook, exceto se a pose for especificamente de braços cruzados.

### 4. Pose a Pose com Contraposto (Pose to Pose & Contrapposto)
* **Regra de atuação:** o personagem nunca fica simétrico igual soldado de chumbo no `Idle`.
* **Regra técnica:**
  * No `Mixamo_Idle`, mantenha o peso apoiado em **~70% em uma perna** (quadril levemente inclinado em `Hips` roll `2°–4°`) e **compense o ombro oposto** (`Spine1`/`Spine2` em rotação inversa sutil de `2°–3°`).
  * Nas poses de parada, deixe um pé ligeiramente à frente (10 a 15 cm) com rotação externa natural (`8°–15°`).

### 5. Ação Secundária e Sobreposição (Follow Through & Overlapping Action)
* **Erro comum no Mixamo:** quadril, peito, pescoço e cabeça giram no mesmo frame, parecendo um bloco de madeira.
* **Regra técnica (Offset de frames no Blender):**
  * `mixamorig:Hips` lidera o movimento (offset `0`).
  * `mixamorig:Spine` / `Spine1` / `Spine2`: atraso de **+1 a +2 frames**.
  * `mixamorig:Neck` / `Head`: atraso de **+2 a +3 frames** (com contra-estabilização para o olhar não ficar balançando junto com o quadril).
  * **Cabelo (`Hair_*`, 10 ossos) e Acessórios:** no Three.js (`updateHairDynamics`), configure amortecimento médio-alto (*damping* alto, rigidez média) para que o cabelo longo 2A/2B tenha caimento pesado e fluido, sem ficar voando feito plástico leve.

### 6. Aceleração e Desaceleração (Slow In & Slow Out)
* **Regra técnica (Three.js + Blender):**
  * Nunca faça corte seco entre `Idle` e `Walk`. Use crossfade suave (`fadeIn` / `fadeOut` de **0.25s a 0.35s**).
  * Sincronize `action.timeScale` com a velocidade real de deslocamento no palco (`StageManager`) usando rampa de aceleração/frenagem suave, impedindo que os pés patinem no chão ao sair ou parar.

### 7. Arcos Naturais (Arcs)
* **Regra técnica:**
  * Mãos, cotovelos, joelhos e topo da cabeça devem desenhar arcos contínuos.
  * No `Walk`, elimine movimentos laterais travados nos punhos e garanta uma leve rotação natural de pulso (antebraço apontando para dentro/frente no balanço, sem palma aberta para trás).
  * Use o eixo local de `Head` para estabilizar o horizonte: enquanto o quadril faz um leve movimento em "8", a cabeça desenha um arco vertical bem mais suave.

### 8. Ação Secundária Sutil (Secondary Action)
* **Objetivo:** dar vida sem roubar a cena nem quebrar a postura reservada.
* **Regra técnica:**
  * Respiração visível, porém discreta (`Spine1` e `Spine2` expandindo de `0.8°` a `1.4°` no eixo de inclinação e ombros subindo `2–4 mm`).
  * Micro-movimentos de cabeça e olhar (*Head Look-At* no Three.js) acompanhando suavemente a câmera ou o toque com velocidade limitada (máx. `25°–35°` horizontal, `15°` vertical) para manter a vibe *Black Mirror* / observadora.
  * Em idles longos, prefira ajustes sutis (micro-transferência de peso de uma perna para a outra, leve ajuste no punho/relógio) em vez de bocejos ou espreguiçadas exageradas.

### 9. Sem Squash & Stretch Cartunesco (Solid Drawing & Volume Preservation)
* **Regra estrita:** este é um avatar **semi-realista** com skinning linear (`use_deform_preserve_volume = False`). **Nunca aplique escala não-uniforme (squash & stretch) nos ossos.**
* O equivalente realista do princípio aqui é **preservação de silhueta e volume nas dobras**:
  * Evite que joelhos ou cotovelos travem em 180° exatos (mantenha micro-flexão de `2°–4°` no `Idle`).
  * Ao usar Shape Keys de corpo (`Massa Muscular`, `Ombros`, `Cintura`, `Peitoral`), valide que as peças internas (Regata Ribana, Cueca) acompanham o mesmo valor de Morph Target sem atravessar a pele em pose de caminhada.

### 10. Apelo & Assinatura Pessoal (Appeal)
* **O que torna o avatar inconfundível como o João:**
  * **Olhar estável e direto:** o personagem não foge da câmera com timidez e nem faz careta forçada. A presença é firme, calma e segura.
  * **Economia de braços no `Walk`:** balanço de braço contido (cerca de `15°–22°` de amplitude total para frente/trás, em vez dos `35°+` exagerados do Mixamo), com dedos levemente relaxados em curva natural.
  * **Reação `Mixamo_Knock` (bater na tela):** antes de bater, o avatar vira de frente para a câmera atual, olha por cerca de meio segundo com calma e dá as batidas secas e precisas (não em pânico ou desespero).

---

## 3. Presets de Referência para Scripts (`bpy` / Three.js)

| Clipe / Modo | `timeScale` | `Hips` Z-Scale | Offset Spine / Head | Amplitude Braço | Notas de Acting |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **`Mixamo_Walk`** | `0.82` | `0.55` | `+1f` / `+2f` | `18°` (contido) | Passada firme, queixo neutro, zero pulo vertical excessivo. |
| **`Mixamo_Idle`** | `0.90` | `0.70` | `+1f` / `+3f` | Relaxado (vão 4 cm) | Contraposto leve (`70/30`), respiração lenta, *Head Look-At* ativo. |
| **`Mixamo_Knock`** | `0.95` | `0.80` | `+1f` / `0f` | Direto e preciso | Virar para a câmera antes da ação + micro-pausa de leitura. |

---

## 4. Auditoria Obrigatória Antes de Exportar `.glb`

1. **Paridade de Rig e Escala:** garantir `loc = (0,0,0)`, `rot = (0,0,0)`, `scale = (1,1,1)` e **zero keys de escala** nos ossos `mixamorig:*`.
2. **Checagem de Pé no Chão (No Sliding / Floating):** validar nos frames de contato (`Contact Pose`) que `min(Z)` do solado da Dr. Martens / AF1 encosta exatamente em `0.000` (ajustando pelo `heightBoost` no Three.js quando necessário).
3. **Checagem de Shape Keys:** auditar `Mixamo_Walk` com `Massa Muscular` em `0.0` e `1.0` garantindo que a regata e a cueca não rasgam no movimento.
4. **Loop Limpo:** para `Walk` e `Idle`, verificar que a distância angular entre o primeiro e o último frame é `< 0.5°` (zero tranco no reinício do ciclo).
