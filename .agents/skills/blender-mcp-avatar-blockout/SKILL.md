---
name: blender-mcp-avatar-blockout
description: Cria blockout anatômico de avatares humanos no Blender 5.x via Blender_MCP usando base CC0 MakeHuman, morph targets, cabelo NURBS e roupas modulares, com regras anti-queda do socket, correção EXIF e protocolo anti-loop. Use ao iniciar, retomar ou corrigir modelagem básica de personagem humano a partir de fotos no Blender.
example-prompt: Faça o blockout básico de um avatar 3D humano no Blender usando minhas fotos de referência e uma base anatômica gratuita.
---

# Blockout de Avatar Humano no Blender 5.x via MCP

## Quando usar e resultado esperado
Use este fluxo ao criar ou retomar a modelagem básica (blockout) de um personagem humano em escala real dentro do Blender ao vivo via `Blender_MCP`, especialmente quando não há geradores externos (`generate_3d`) configurados.

Resultado esperado: cena organizada em coleções (`00_Referencias`, `01_Corpo_Base`, `02_Cabelo_Blockout`, `03_Roupas_Blockout`, `04_Estudio_Luz_Camera`), corpo e rosto anatomicamente corretos em escala real apoiados em `Z = 0.000`, olhos e sobrancelhas encaixados sem clipping, cabelo em curvas NURBS, roupas em coleção toggleável, arquivo `.blend` salvo e previews renderizados.

## 1. Conexão e API do Blender 5.x
- **Uma chamada por vez:** o socket do addon `blender_mcp` é single-thread. Nunca dispare duas ferramentas do `Blender_MCP` em paralelo (pode gerar timeout longo).
- **Nunca reinicie a sessão por script:** jamais chame `bpy.ops.wm.read_factory_settings`, `read_homefile` ou `open_mainfile` dentro de `execute_blender_code`, pois isso descarrega o addon e fecha a porta `9876`. Limpe cenas removendo itens diretamente em `bpy.data.objects`, `bpy.data.collections`, `bpy.data.meshes`, `bpy.data.materials`, etc.
- **Instância única:** antes de concluir que perdeu conexão, verifique se existe apenas um processo do Blender aberto e qual PID escuta na porta `9876`. Não feche nem reinicie a janela do usuário sem necessidade explícita.
- **Scripts modulares no workspace:** salve cada etapa em `scripts/*.py` e execute no Blender com `exec(open(r"...", encoding="utf-8").read(), {})` para facilitar ajustes rápidos.
- **Regras de API Blender 5.x:**
  - Mantenha `BLENDER_EEVEE` (não use `BLENDER_EEVEE_NEXT`).
  - Busque nós de shader por `n.type` (ex.: `BSDF_PRINCIPLED`, `BACKGROUND`), nunca por nome localizado.
  - Envolva `mat.use_nodes = True` e `world.use_nodes = True` em `try/except`.
  - Use `mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))` em vez de `use_auto_smooth`.
  - Recalcule normais com `bmesh.ops.recalc_face_normals(bm, faces=bm.faces)`.
  - Defina `mat.diffuse_color` além do `Base Color` do shader para manter o modo Solid consistente.
- **Repasse do prompt:** inclua sempre o `user_prompt` literal do pedido em toda chamada do `Blender_MCP`.
- **Checar créditos antes:** valide se os provedores de `generate_3d` estão ativos antes de propor geração externa. Quando estiverem desligados, siga fluxo 100% local e gratuito.

## 2. Base anatômica CC0 em vez de deformação procedural em esfera
Evite esculpir rosto humano empilhando Gaussianas em uma única quad-sphere: a curvatura lateral em `Y` facilmente deixa olhos saltados fora das órbitas, crânio ovalado demais, nariz em cunha e mandíbula comprimida.

Prefira a base oficial CC0 do MakeHuman hospedada em raw no GitHub (evite páginas com desafio JavaScript do Cloudflare, como `www.blender.org/download/demo-files/`):
- Raiz: `https://raw.githubusercontent.com/makehumancommunity/makehuman/master/makehuman/data/`
- Corpo: `3dobjs/base.obj` (19.158 vértices)
- Olhos: `eyes/high-poly/high-poly.obj` (1.064 vértices)
- Morphs: `targets/` (`macrodetails/`, `head/`, `chin/`, `cheek/`, `nose/`, `mouth/`, `eyes/`, `torso/`, `armslegs/`)

### Ordem obrigatória de importação e deformação
1. Faça cache local dos arquivos baixados em uma subpasta do workspace para evitar downloads repetidos.
2. Leia `base.obj` preservando os índices originais (`0..19157`) nas coordenadas nativas do MakeHuman (`+Y` cima, `+Z` frente, escala em decímetros).
3. Aplique os deltas de cada `.target` escolhido (com pesos suaves entre `0.15` e `0.75`) diretamente nos índices brutos **antes** de filtrar grupos ou deletar vértices.
4. Ainda antes de remover auxiliares, calcule os centróides dos grupos `joint-l-eye` e `joint-r-eye` já deformados para posicionar os olhos (`high-poly.obj`) exatamente dentro das órbitas.
5. Filtre apenas as faces do grupo `g body`, descartando `helper-*` e `joint-*`.
6. Converta eixos e escala MakeHuman para o padrão do Blender (frente `-Y`, cima `+Z`, metros): `(x, y, z) -> (x * 0.1, -z * 0.1, y * 0.1)`.
7. Normalizar altura total para a medida real do personagem e transladar para `min(Z) = 0.000`.
8. Crie sobrancelhas com raycast (`obj.ray_cast`) sobre a arcada supraciliar final, nunca em coordenadas fixas chutadas.

## 3. Referências e correção de EXIF
- Selecione poucas fotos claras e complementares (frente rosto, frente corpo, perfil 90°, 3/4 e registro de altura/proporções).
- O Blender não aplica rotação EXIF automaticamente em Image Empties. Para fotos verticais salvas como paisagem (`EXIF_Orientation=8`), cheque `img.size[0] > img.size[1]` após carregar a imagem e aplique rotação local de `±90°` no Empty para que fiquem em pé na vista ortográfica.
- Mantenha Empties de referência em `00_Referencias` com `hide_render = True` e visíveis apenas em vista ortográfica (`show_empty_image_orthographic = True`, `show_empty_image_perspective = False`).

## 4. Cabelo, roupas e estúdio clay
- **Cabelo:** use uma calota base justa ao crânio mais curvas NURBS com `bevel_object` (perfil em fita suave), taper por `point.radius`, ondas 3D e folga/offset sobre cabeça, orelhas e ombros para evitar clipping.
- **Roupas:** crie cada peça em malha separada dentro de `03_Roupas_Blockout` com folga leve sobre o corpo e `Subdivision` + `Solidify`, permitindo ligar/desligar facilmente.
- **Iluminação e material clay:** use estúdio dark com 3 pontos moderados (ex.: Key ~85 a 100 W, Fill ~20 a 30 W, Rim ~120 a 140 W) para não estourar planos faciais no AgX. Mantenha `Subsurface Weight <= 0.04` no EEVEE rápido para evitar ruído granulado em sombras de rosto.

## 5. Protocolo anti-loop e verificação visual
- **Mostre progresso cedo na viewport:** assim que o setup e a base forem carregados, enquadre a câmera da viewport 3D (`space.region_3d`) no modelo e ative sombreamento `MATERIAL` ou `SOLID` para o usuário acompanhar ao vivo. Atenção ao vetor de câmera: `view_rotation = forward_dir.normalized().to_track_quat('-Z', 'Y')` aponta **do olho para o alvo**.
- **Inspeção visual obrigatória:** use `Blender_MCP.look(mode="angles", views=["front", "three_quarter", "right", "left"])` após cada marco (cabeça/rosto, corpo completo, cabelo e roupas). Leia sempre as imagens salvas antes de decidir o próximo ajuste.
- **Limite anti-loop:** no máximo **2 tentativas** corrigindo um problema na mesma abordagem. Se ainda houver defeito anatômico grave ou falha técnica após 2 rodadas, pare imediatamente, troque de estratégia (ex.: adotar base CC0 em vez de deformação procedural) ou registre o status e gargalos em um `.md` e consulte o usuário.
- **Entrega:** valide dimensões com `get_scene_info(fields=["location", "size", "ground"])`, salve o `.blend`, renderize previews locais limpos (retrato e corpo inteiro) e anexe os arquivos gerados.
