---
name: blender-mcp-modular-clothing
description: Cria, ajusta e vincula roupas, acessórios e calçados modulares para avatares 3D no Blender 5.x via MCP, prontos para app mobile e rig Mixamo (malha única low-poly, 0 N-gons, texturas compactas empacotadas, bainhas sem Solidify, Shape Keys sincronizados, transferência de pesos e auditoria anti-clipping). Use ao modelar ou ajustar novas peças de vestuário, cintos ou calçados no avatar.
example-prompt: Modele uma jaqueta cropped preta modular leve para app mobile no meu avatar do Blender, pronta para o rig Mixamo e sem clipping.
---

# Roupas, Acessórios e Calçados Modulares no Blender 5.x via MCP

## Quando usar e resultado esperado
Use este fluxo ao criar, ajustar ou vincular peças modulares de vestuário, cintos, bolsas ou calçados em um avatar humano 3D no Blender 5.x via MCP, com destino a **app mobile / web (glTF/Three.js/Unity)** e **rig humanoide padrão Mixamo**.

Resultado esperado: cada peça como **1 objeto único na origem `(0,0,0)` e escala `(1,1,1)`**, dentro de sua própria subcoleção toggleável em `03_Roupas_Blockout`, com **0 modificadores de modelagem**, **1 modificador `Armature`**, `0` N-gons, `1` `UVMap`, texturas compactas empacotadas, pesos limpos (`<= 4` influências/vértice), zero clipping em pose neutra e na pose de teste.

## 1. Orçamento Mobile & Rig-Ready
| Categoria | Orçamento de Triângulos | Materiais | Texturas | Modificadores |
|---|---|---|---|---|
| Roupa principal (calça, blusa, jaqueta) | `<= 4.500` tris | `1–2` slots | `1024×1024` tecido + `256–512` metal/logo | `0` modelagem + `1` `Armature` |
| Cinto / acessório rígido | `<= 2.500` tris | `1–2` slots | `512×512` couro/detalhe | `0` modelagem + `1` `Armature` |
| Par de calçados (esquerdo + direito) | `<= 3.800` tris | `1–2` slots | `1024×1024` cabedal + `512×512` sola | `0` modelagem + `1` `Armature` |

- **Topologia:** `0` N-gons (apenas quads e poucos tris em remates). Adicione anéis extras nas articulações (joelhos, cotovelos, cintura, tornozelo, ombros) para dobrar limpo sem depender de `Subsurf`.
- **UV única:** apenas `UVMap` (`len(mesh.uv_layers) == 1`). Empacote todas as imagens com `img.pack()` ou `bpy.ops.file.pack_all()` antes de salvar.
- **Bainhas, viés e bolsos sem `Solidify`:** dobre bordas para dentro em lábio curto e modele sobreposições (bolsos, passantes, viés) com **vértices duplicados separados** nas dobras de `90°` para que o *smooth shading* não gere gradientes escuros indesejados.
- **Armature mobile:** mantenha `use_deform_preserve_volume = False` no modificador `Armature` (paridade 1:1 com skinning linear em glTF/Three.js/Unity) e `<= 4` influências de osso por vértice.

## 2. Organização Modular (Toggle 1-Clique no Outliner)
- Estruture cada peça em `03_Roupas_Blockout/03X_Nome_Da_Peca` contendo seu objeto único.
- Controle a visibilidade padrão **exclusivamente** via `layer_collection.exclude` (`True` = desligada `[ ]`, `False` = ligada `[x]`).
- Mantenha sempre `col.hide_viewport = False`, `col.hide_render = False`, `obj.hide_viewport = False` e `obj.hide_render = False` para que o toggle de 1 clique no Outliner funcione sem travas ocultas.
- Execute um autoteste automático no script: ligar → verificar `obj.visible_get() == True`, desligar → verificar `False`, restaurar estado desejado.

## 3. Fluxo de Modelagem Conforme ao Corpo
1. **Amostragem radial com `BVHTree`:** construa árvores BVH do corpo (e das camadas inferiores ativas). No tronco, **filtre faces dos braços e cabeça** antes do raycast para que os raios laterais não pulem para os braços.
2. **Ponte cartesiana em concavidades:** em vales anatômicos (esterno, lombar, fenda glútea, virilha entre coxas), faça interseção de corda cartesiana entre pontos vizinhos antes da suavização circular Gaussiana, evitando que a roupa afunde como uma segunda pele plástica.
3. **Folgas mínimas recomendadas:**
   - Camada justa sobre a pele (cueca/regata): `3,5–5,0 mm`.
   - Calça/sobrecamada sobre roupa interna: `>= 3,5 mm` da camada inferior e `>= 6,0 mm` do corpo.
   - Calça sobre bota (pose neutra): `>= 6,0 mm` (mais respiro frontal no peito do pé para evitar clipping em caminhada).
4. **Cálculo de normais e anti-clipping duplo:** após suavizar, verifique a folga **tanto por vértice quanto por centro de face** contra o corpo e as camadas inferiores. Use raycast de fora para dentro ao testar sobreposições (bolsos, botões, placas) para nunca acertar lábios internos.
5. **Calçados:** modele o pé esquerdo (`X > 0`) com `min(Z) == 0.000` rigoroso no chão, espelhe `X -> -X` invertendo o winding das faces para o pé direito e valide que nenhum vértice do pé nu ultrapassa o cabedal.
6. **Conicidade de cós e cintos (evitar folga/"bambolê"):** nunca use um único raio vertical `max(r_lo, r_hi)` para cintos ou cós onde a cintura afunila acima do quadril. Amostre raios independentes por altura (`r_bot`, `r_mid`, `r_top`) diretamente sobre a calça já em `Cinto_Ativo = 1.0`, ajuste o cós rente à pele/camada interna (sem ponte exagerada na lombar), encoste a face interna do cinto quase tangente ao cós (`0,3–0,6 mm`) e molde os passantes rentes ao cinto (`+1,4–2,2 mm`).
7. **Caimento gravitacional em correntes/colares:** nunca resolva trajetória de corrente com raycast cilíndrico horizontal a partir de eixo fixo (raios rasantes no trapézio/clavícula disparam para fora gerando quinas e folgas aéreas). Resolva como curva U/catenária suave com relaxamento tangencial iterativo e projeção ao ponto mais próximo da superfície (`find_nearest`, `surface + meia_espessura + 0,5–0,8 mm`), mantendo a corrente rente ao pescoço, clavículas e peito sem folgas aéreas e com curvatura contínua (`C2`).

## 4. Shape Keys Sincronizados entre Camadas
Quando uma peça precisa mudar de estado por causa de outra (ex.: blusa solta vs. *tucked* para dentro da calça com cinto, calça com cós ajustado sob o cinto e passantes abraçando o couro):
- Crie o mesmo nome exato de Shape Key nas peças envolvidas (ex.: `"Cinto_Ativo"`, faixa `0.0` a `1.0`), partindo de `"Basis"`.
- **Prefira Shape Keys livres a Drivers travados** quando o destino for mobile/glTF, garantindo exportação direta como *morph targets* e ajuste manual simples no Blender.
- Modele o ajuste e as dobras sutis de tensão usando envelopes suaves (`smoothstep` / Gaussiana) e **reaplique o clamping anti-clipping** nos vértices deformados em `1.0` contra o corpo e as camadas inferiores.
- Para peças externas que dependem do estado `1.0` (ex.: cinto), avalie a calça já em `Cinto_Ativo = 1.0` antes de amostrar o contorno da tira e dos passantes.
- Audite folgas em **ambos os extremos** (`0.0` e `1.0`).

## 5. Vinculação ao Rig Mixamo (`mixamorig:*`)
- **Nunca use `ARMATURE_AUTO` (bone heat) solto em roupas finas abertas** — gera falhas em dobras, bainhas e partes finas.
- Use **transferência baricêntrica de pesos** a partir da malha base já rigada (`donor_obj` via `BVHTree`):
  - **Tronco/regata/jaqueta:** em peças folgadas, filtre faces doadoras do tronco para impedir contaminação dos braços nas axilas; em **regatas/blusas justas** que rasgam na caminhada (`Mixamo_Walk`), transfira pesos baricêntricos exatos do **corpo completo** (incluindo `LeftArm`/`RightArm` nas axilas) para que pele e cava deformem em bloco.
  - **Calça/cueca:** use BVHs separados para perna esquerda (`c.x > 0`) e perna direita (`c.x < 0`) abaixo da virilha, eliminando vazamento de peso entre coxas internas.
  - **Calçados:** use pesos analíticos isolados por lado (`Leg` no cano, transição suave `Foot -> Leg` no tornozelo, `100% Foot` no bloco do salto/mediopé e transição `Foot -> ToeBase` na bola do pé).
  - **Ferragens e detalhes rígidos** (botões, rebites, fivelas, placas, passante metálico): agrupe cada ilha de vértices, calcule a média dos pesos da ilha (ou de seu ponto âncora) e aplique o mesmo vetor a **todos** os vértices da ilha para que o metal não entorte.
- Finalize sempre com suavização controlada (`1–2` passadas, exceto ilhas rígidas), **`limit_total(4)`** e **`normalize_all()`**.
- Garanta `obj.parent = rig`, `obj.matrix_parent_inverse = Identity`, `loc = (0,0,0)`, `rot = (0,0,0)`, `scale = (1,1,1)` e o modificador `Armature` no índice `0`.

## 6. Regras Blender 5.x, Verificação Visual e Anti-Loop
- **Socket single-thread:** nunca dispare duas chamadas `Blender_MCP` em paralelo.
- **Nunca reinicie a sessão por script:** evite `read_factory_settings`, `read_homefile` e `open_mainfile` dentro de `execute_blender_code`.
- **API 5.x:** use `BLENDER_EEVEE`, localize nós de shader por `n.type`, envolva `mat.use_nodes = True` em `try/except`, use `mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))`, marque Roughness/Bump/Máscaras como `'Non-Color'` e defina `mat.diffuse_color` coerente.
- **Verificação obrigatória antes de concluir:**
  1. Auditoria numérica no console: triângulos, quads/tris/`0` N-gons, modificadores, materiais, `UVMap`, Shape Keys, folga mínima por camada e `max_influences <= 4`. Além de checar `min_clearance > 0` anti-clipping, audite a **folga máxima (`max_gap`)** em cintos/cós (`<= 3–5 mm` sobre cós/blusa) e colares/correntes (`<= 1,5–2,5 mm` sobre pele/gola) para eliminar peças frouxas ou flutuantes antes do render.
  2. Teste de **pose dinâmica** (ex.: pose de caminhada com pernas/braços/coluna em rotação) medindo clipping entre as malhas avaliadas (barra x bota, cinto x passantes, regata x calça), seguido de **reset completo dos pose bones para rest pose**.
  3. Renders dedicados (`BLENDER_EEVEE`) cobrindo estado `0.0`, estado `1.0`, frente, costas, close de ferragem/calçado isolado e pose de caminhada. Leia cada imagem antes de aprovar.
- **Protocolo anti-loop:** no máximo **2 rodadas** corrigindo o mesmo defeito na mesma abordagem. Se persistir, troque de estratégia (ex.: ajustar folga/envelope ou recalcular pesos isolados) ou reporte o diagnóstico ao usuário.

## 7. Abordagem Paramétrica Quad-Loop (Padrão Obrigatório para Bordas Visíveis)
Recortar a malha do corpo com `bisect_plane` e empurrar vértices soltos gera dentes na gola, abas onduladas no cós, manchas pretas nas dobras de meia e rasgos laterais. Adote estas regras em peças novas ou refeitas:

1. **Zero `bisect_plane` em bordas visíveis:** toda gola, cava, cós elástico e punho/bainha de meia deve nascer como **tubo ou grade paramétrica 100% quads**, com lábio concêntrico dobrado para dentro (`2,5–4,0 mm`).
2. **Centerline linear robusto em tubos de membro:** em meias, mangas e pernas, nunca calcule o centro radial usando médias esparsas por fatia Z (pode pular faixas e rasgar triângulos). Calcule `ankle_c` e `calf_c` uma única vez com faixas largas e interpole linearmente `lerp(ankle_c, calf_c, t)` com rejeição de *outliers* de raycast.
3. **Meias contínuas sem dedos nus:** para meias realistas quando o avatar fica descalço (sem tênis), modele o pé da meia como **envoltório contínuo liso fechando a biqueira arredondada** — nunca clone os dedos individuais da malha do corpo pintados de cinza.
4. **Alças sobre trapézio/ombro:** projete todos os anéis intermediários da alça diretamente em `bvh_torso.find_nearest(p) + norm * folga` para evitar pontes arqueadas flutuando sobre o ombro quando vistas de cima.
5. **Elevação dinâmica de calçados:** modele o solado plano abaixo de `z = 0` (`z = -altura_solado`) para que o pé nu permaneça na origem; no app (`AvatarManager.js`), eleve `root.position.y` suavemente pela propriedade `heightBoost` do calçado equipado.
6. **Ocultação de malha interna em 4 zonas (*Body Culling*) + `cullGarmentParts`:** separe regiões ocultáveis da malha base em sub-malhas `SkinnedMesh` irmãs no mesmo rig — `Avatar_Corpo_Base` (`z >= 0.84`), `Avatar_Corpo_Pernas` (`0.145 <= z < 0.84`), `Avatar_Corpo_Tornozelo` (`0.048 <= z < 0.145`) e `Avatar_Corpo_Pes` (`z < 0.048`). Assim, calças e botas ocultam tornozelo e pé, enquanto tênis *low* (ex.: Air Force 1) ocultam apenas `Avatar_Corpo_Pes`, eliminando o buraco fantasma acima da língua quando descalço. Já `cullGarmentParts` (`Meia_*_Pe`) deve ser aplicado **exclusivamente em calçados de cano alto** cuja borda supere o corte frontal da meia (ex.: bota Dr. Martens) — **nunca** em tênis *low* (onde ocultar `Meia_*_Pe` abre um vão vazio acima da língua). Da mesma forma, toda calça e shorts com cós acima da cueca deve declarar `"cullGarmentParts": ["Cueca_CH_Verde", "Cueca_Base"]` (*Garment Culling* de roupa íntima sob calças/shorts), zerando qualquer clipping em pose neutra, caminhada ou sliders.
7. **Validação obrigatória por cenário e reajuste em cadeia:**
   - **Cós de calças/shorts e cuecas:** sempre inspecionar **sem camisa**, tanto **de frente quanto de costas** (verificar lombar sem clipping, forro interno abaixo da borda externa do elástico e `max_z <= 0.964`, bem abaixo do cós de `0.985` das calças/shorts).
   - **Cintos após qualquer mudança de cós:** sempre reajustar cintos via solver cônico de 3 alturas diretamente sobre a ilha principal das calças em `Cinto_Ativo = 1.0` (excluindo passantes/ferragens), embutir botões/spokes frontais no `Cinto_Ativo = 1.0` (intactos no `Basis = 0.0`) para não atravessarem a fivela e auditar `max_gap <= 3.5 mm` em **ângulo superior lateral 3/4**.
   - **Meias:** sempre inspecionar **descalço**, **com tênis *low*** (zero buraco acima da língua), **com bota** (zero vazamento no cabedal) e nos **dois lados externos** (verificar estampas/textos como `CALABASAS` não espelhados).
   - **Regata/blusas:** sempre inspecionar também em **ângulo superior 3/4** (assentamento das alças no trapézio) e em **pose de caminhada** (`Mixamo_Walk`).
   - **Solado de calçado:** nunca aplicar clamping por vértice na parede externa da sola (preservar cupsole reto e liso).
8. **Higiene de backups `.blend`:** mantenha no máximo **2 arquivos `.blend`** na raiz do projeto (a versão atual e a anterior imediata).
