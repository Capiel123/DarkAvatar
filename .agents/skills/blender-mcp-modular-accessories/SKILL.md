---
name: blender-mcp-modular-accessories
description: Cria, ajusta e vincula acessórios modulares 3D (correntes, colares, cintos, pulseiras, relógios, anéis e brincos) no Blender 5.x via MCP/headless, rentes ao corpo e prontos para app mobile/glTF e rig Mixamo, com solvers de caimento, interpolação cônica, ilhas rígidas, Shape Keys sincronizados e auditoria numérica. Use ao modelar, adaptar ou revisar acessórios no avatar.
example-prompt: Modele uma pulseira prata de elos ajustada ao punho do avatar no Blender, pronta para mobile/glTF e rig Mixamo, sem folga nem clipping.
---

# Acessórios Modulares 3D no Blender 5.x (Mobile / glTF / Rig Mixamo)

## Objetivo e resultado esperado
Use este fluxo ao criar, ajustar ou refazer acessórios modulares rígidos ou semi-flexíveis (correntes, colares, cintos, faixas, pulseiras, relógios, anéis, brincos e pingentes) em um avatar humano 3D no Blender 5.x com destino a **app web/mobile (glTF/Draco/Three.js)** e **rig Mixamo**.

Resultado esperado: **1 objeto único na origem `(0,0,0)` e escala `(1,1,1)`**, em sua própria subcoleção toggleável (`03_Roupas_Blockout/03X_Nome`), com `0` modificadores de modelagem, `1` modificador `Armature` (índice `0`, `use_deform_preserve_volume = False`), `0` N-gons, `1` `UVMap`, texturas compactas empacotadas com nós PBR nativos de glTF, ilhas metálicas rígidas, Shape Keys bidirecionais sincronizados e auditoria numérica aprovada (`min_clearance > 0` **e** `max_gap` dentro da faixa).

---

## 1. Orçamento Mobile e Regras de Material (glTF-Safe)

| Categoria | Triângulos | Segmentação sugerida | Materiais | Texturas |
|---|---|---|---|---|
| Corrente / colar | `<= 2.500` tris | `N = 160–192` anéis no loop | `1` slot PBR metálico | `1024×256` tileável (Color, Roughness, Normal) |
| Cinto / faixa com ferragens | `<= 2.500` tris | `N = 48–64` anéis (malha única) | `1–2` slots (couro/tachas + fivela) | `512×512` a `1024×512` |
| Pulseira / relógio | `<= 1.800` tris | `N = 40–64` + caixa chanfrada | `1–2` slots | `512×512` |
| Anel / brinco / piercing | `<= 600` tris | `N = 20–32` | `1` slot | cor/metal procedural direto no BSDF ou `256×256` |

- **Proibido para detalhes repetitivos:** não crie dezenas de pirâmides, tachas ou rebites como sub-malhas separadas. Use **malha contínua única** e represente facetas, costuras e relevo com **Normal Map OpenGL + Metallic + Roughness**.
- **Nós permitidos em glTF:** `UVMap` → `TexImage` → `Principled BSDF` (`NormalMap` opcional). Evite `Noise`, `Wave`, `Voronoi`, `Bump`, `ColorRamp`, `Mix`, `Math`, `MapRange` e `Attribute`.
- **Blender 5.x:** envolva `mat.use_nodes = True` em `try/except`, marque mapas de `Normal`/`Roughness`/`Metallic` como `'Non-Color'`, aplique `img.pack()` e use `mesh.polygons.foreach_set("use_smooth", ...)`.

---

## 2. Solvers Geométricos Rentes ao Corpo (Zero "Bambolê" / Zero Flutuação)

### A. Correntes e colares (`find_nearest` + comprimento real travado)
Nunca use raycast cilíndrico horizontal com eixo fixo: raios rasantes na clavícula/trapézio geram quinas e folgas aéreas.
1. Construa `BVHTree` do corpo (filtrado para região de pescoço/ombros/peito) e da camada superior ativa (ex.: gola/alça da camiseta ou regata).
2. Gere uma **curva U arredondada analítica** (`front_w = 0.5 * (1 + cos(phi))`, `z = z_back - drop * front_w ** 1.18`), projetando cada ponto via `bvh_body.find_nearest(p)` para `surface + half_thick + 0.5–0.8 mm`.
3. Rode **30–40 iterações** de: simetrização `L/R` → reamostragem uniforme de comprimento de arco → suavização Laplaciana (`0.25/0.50/0.25`) → reprojeção parcial (`lerp(..., 0.72)`) contra `bvh_body.find_nearest`.
4. Aplique `surface_normal_push` com espalhamento Gaussiano (`sig ≈ 3.0–3.8` vizinhos) primeiro contra o corpo (`pad = half_thick + 0.5–0.6 mm`) e depois contra a roupa de contato (somente pontos a `< 6 mm` da alça/gola para evitar afastar a corrente no peito nu).
5. Use **busca binária** variando `drop` até travar o comprimento real exato (`arc_length`, ex.: `50.00 cm`, erro `< 0.5 mm`).
6. Calcule normais da fita com suavização circular (`12` passadas) e sinal travado para fora (zero torção). Audite `max_bend < 22°` entre segmentos vizinhos.
7. Se o fecho ficar na nuca (`i = N // 2`), modele um fecho chanfrado compacto e marque todos os seus vértices como **ilha rígida**.

### B. Cintos e faixas (interpolação cônica em 3 alturas)
Nunca use um único raio `max(r_lo, r_hi)` em cinturas afuniladas: isso cria efeito bambolê na borda superior ou inferior.
1. Avalie a calça já em **`Cinto_Ativo = 1.0`** e isole o **maior componente conectado de tecido** (`material_index == 0`), descartando passantes e ferragens antes do raycast.
2. Amostre **3 raios independentes por altura** (`r_lo` em `-HALF_H`, `r_mid` em `0`, `r_hi` em `+HALF_H`), simetrize `L/R` e suavize circularmente com janela Gaussiana estreita (`k in -2..+2`).
3. Use interpolação quadrática de Lagrange entre `(r_lo, r_mid, r_hi)` para gerar a moldura cônica contínua `belt_frame(phi, dz)`.
4. Ajuste a face interna rente ao cós: `0.4–0.6 mm` na modelagem direta, ou `>= 2.2 mm` após *refit* quando houver quantização Draco (`14-bit`) e deformação em animação.
5. Audite todos os passantes da calça (`loop_out_r - belt_out_r`): se algum passante ficar `< +1.2 mm` acima da tira (ou das tachas), reduza a espessura das tachas ou empurre os vértices do passante para fora em `Cinto_Ativo`.
6. Marque **fivela, pino e passante metálico** como ilhas rígidas.

### C. Pulseiras, relógios, anéis e brincos
- **Pulseiras e relógios:** derive um frame local ortonormal `(e_p, u_axis, u_ant, u_rad)` direto do osso (`LeftForeArm`/`RightForeArm`). Amostre a seção do punho via `BVHTree` no plano perpendicular ao osso (ex.: `s = L_fa - 0.015`), mantenha folga `0.5–1.2 mm` do osso/pele e modele a caixa do relógio como **ilha rígida** achatada contra o dorso do punho.
- **Anéis:** amostre o raio perpendicular ao eixo do dedo (`0.2–0.4 mm` de folga) e atribua `100%` ao osso da falange correspondente (`island` rígida única para nunca ovalizar).
- **Brincos e piercings:** posicione via `bvh_body.find_nearest` sobre o ponto anatômico (lóbulo, hélice, septo, sobrancelha) com pequena penetração controlada apenas para argolas fechadas atravessando o furo, e atribua `100% mixamorig:Head` (ilha rígida).

---

## 3. Vinculação ao Rig Mixamo, Ilhas Rígidas e Shape Keys
1. **Nunca use `ARMATURE_AUTO`** em acessórios finos ou abertos.
2. Transfira pesos baricentricamente via `BVHTree` a partir da malha doadora correta:
   - Colares/correntes → `Avatar_Corpo_Base` com `bone_filter` restrito a `Spine1`, `Spine2`, `Neck`, `LeftShoulder`, `RightShoulder`.
   - Cintos → `Calca_Carpenter_Preta` (já vinculada ao rig).
   - Pulseiras/relógios → `Avatar_Corpo_Base` restrito ao lado correto (`ForeArm` / `Hand`).
3. **Ilhas rígidas:** para cada ilha (fecho, fivela, pino, passante metálico, caixa de relógio, pingente, argola), calcule a **média dos pesos** da ilha e aplique o mesmo vetor a todos os seus vértices (evita metal torto/amassado).
4. Finalize com `limit_total(4)` e `normalize_all()`, mantendo `parent = rig`, `matrix_parent_inverse = Identity` e modificador `Armature` no índice `0`.
5. **Shape Keys bidirecionais (`*_Mais / *_Menos`):** transfira via KDTree IDW (`8` vizinhos) a partir de `Basis` do corpo. Calcule um **delta médio único** para cada ilha rígida e aplique clamping anti-clipping contra o BVH deformado em `1.0` de cada chave (exceto quando o cinto é deslocado uniformemente a partir do cós).

---

## 4. Protocolo de Refit Após Alterações no Corpo ou Roupas
Sempre que o corpo (glúteo, cintura, pescoço, clavícula, punho) ou a calça mudar:
1. Reavalie `Calca_Carpenter_Preta` em `Cinto_Ativo = 1.0`.
2. Reajuste o acessório em `Basis` **e em todos os Shape Keys** preservando deslocamento uniforme por ilha rígida (`req >= +2.2 mm` em cintos, `>= +0.5 mm` em correntes).
3. Reaudite os passantes da calça (`loop_proud >= +1.2 mm`) e a folga da corrente contra a gola/alça da peça de cima.
4. Só então reexporte os `.glb` modulares.

---

## 5. Auditoria Numérica e Visual Obrigatória
Antes de aprovar e exportar, imprima no console e confira:
- `tris` dentro do orçamento, `ngons == 0`, `uvs == 1`, `mods == [('Armature', 'ARMATURE')]`, `unweighted == 0`, `max_influences <= 4`, `0` nós proibidos de glTF.
- **Anti-clipping + anti-folga:**
  - Corrente/colar: `min_clearance > 0.0 mm`, `max_gap_surface <= 2.5 mm` (exceto sobreposição suave na alça), `arc_length` dentro de `±0.3 cm` do alvo, `max_bend < 22°`.
  - Cinto: `min_clearance_pants > 0.0 mm` (`>= 2.0 mm` se usar Draco), `max_gap <= 5.0 mm`, todos os passantes `loop_proud >= +1.2 mm`.
- **Pose dinâmica:** teste em `Mixamo_Idle` e `Mixamo_Walk` (pelo menos 4 frames) e volte o rig para rest pose antes de exportar GLBs de malha.
- **Toggle 1-clique:** teste `exclude = False -> visible_get() == True`, `exclude = True -> False`, restaurando o estado padrão desejado.
- **Renders:** close da ferragem/fecho, frente, costas e pose de caminhada; inspecione todas as imagens geradas.

---

## 6. Integração no App Web/PWA (`DarkAvatar`)
1. Exporte apenas o objeto do acessório + `Avatar_Rig_Mixamo` em rest pose com Draco + WebP para `app/assets/models/<id>.glb`.
2. Adicione entrada em `app/config/avatar-config.json` (categoria `"acessorios"`, `slot` único para exclusão mútua como `"cinto"` ou `"colar"`, `"activatesBeltMorph": true` somente em cintos, e `thumbCamera` aproximada para miniatura 3D).
3. Incremente `CACHE_NAME` em `app/sw.js` se substituir um `.glb` já existente em cache.

---

## 7. Padrão Validado para Pulsos, Relógios, Anéis e Cintos (glTF / Three.js + Mixamo)

1. **Conversão de eixos Blender → glTF (`export_yup=True`):** `(X, Y, Z)` no Blender vira `(X, Z, -Y)` no Three.js.
   - Modele o **furo** de anéis, pulseiras e relógios em **`+Z` no Blender** para encaixar no eixo **`+Y`** do osso no Three.js.
   - Modele o **mostrador/vidro** de relógios em **`-Y` no Blender** para apontar para **`+Z`** (face externa/dorsal nos dois pulsos `mixamorig:LeftForeArm` e `mixamorig:RightForeArm`).
2. **Vidro plano e caixa chanfrada de relógio:** aplique **`use_smooth = False`** nas faces da tela OLED e da caixa metálica e separe o vidro **`+2,5 mm`** para fora da caixa para evitar z-fighting e reflexos triangulares deformados.
3. **Anéis em rigs sem ossos individuais de dedo (`LeftHand` / `RightHand`):**
   - Use **clustering topológico por arestas** diretamente na malha da mão para medir centro, raio e vetor de direção exatos dos 5 dedos (`thumb`, `index`, `middle`, `ring`, `pinky`).
   - Calcule a rotação Euler no espaço local do osso via `Vector((0, 1, 0)).rotation_difference(dir).to_euler('XYZ')`.
   - Espelhe `RightHand` invertendo `pos.x`, `rot.y` e `rot.z`.
   - Valide os **5 dedos simultaneamente** em um único render close-up antes de exportar.
4. **Cintos com tachas / pirâmides:**
   - Resolva o contorno via **interpolação cônica em 3 alturas** sobre o envelope combinado de todas as calças em `Cinto_Ativo = 1.0`.
   - Represente fileiras de pirâmides/tachas em **textura PBR compacta (`1024×128`)** para evitar sub-malhas irregulares e peso excessivo.
   - Audite numericamente a frente da tira vs. a fivela metálica e garanta a fivela **`+4–5 mm` à frente** da face frontal do couro em `Basis` e em todos os Shape Keys.
