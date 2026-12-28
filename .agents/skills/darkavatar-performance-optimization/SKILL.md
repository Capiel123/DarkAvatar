---
name: darkavatar-performance-optimization
description: Define e audita os padrões obrigatórios de otimização de performance 3D (60 FPS no mobile Galaxy A34 e desktop), compressão de texturas/GLBs, PBR compartilhado, pós-processamento inteligente e verificação via Playwright no repositório DarkAvatar. Use sempre ao adicionar roupas, cabelos, cenários, materiais, luzes, shaders ou pós-processamento no DarkAvatar.
---

# Otimização de Performance 3D — DarkAvatar

## Quando usar
Sempre que modificar ou adicionar:
- Novos `.glb` (roupas, cabelos, acessórios, calçados ou animações).
- Novos cenários, móveis, luzes ou shaders (`StageManager.js`, `AcervoScene.js`, `BedroomScene.js`).
- Novos materiais/texturas PBR (`PBRMaterialLibrary.js`).
- Qualquer etapa de pós-processamento (`PostProcessPipeline.js`).

## 1. Orçamentos Obrigatórios (Galaxy A34 / 60 FPS)
| Métrica | Meta Mobile | Limite Desktop |
| :--- | :---: | :---: |
| **Draw calls (`renderer.info.render.calls`)** | `<= 75` | `<= 110` |
| **Triângulos em cena** | `<= 160.000` | `<= 220.000` |
| **Luzes com sombra (`castShadow = true`)** | **EXATAMENTE 1** | **EXATAMENTE 1** |
| **Resolução do Shadow Map** | `1024×1024` (`PCFSoftShadowMap`) | `1024×1024` (`PCFSoftShadowMap`) |
| **`pixelRatio` efetivo** | `<= 1.5` (com pós-processamento) | `<= 2.0` |
| **Tamanho de novos `.glb` modulares** | `< 400 KB` (sem texturas gigantes) | `< 400 KB` |

## 2. Regras de Texturas e Materiais PBR
- **Reuso obrigatório via `PBRMaterialLibrary.js`:** nunca recrie `CanvasTexture` ou `MeshStandardMaterial` idênticos por peça ou por frame. Use `getCottonMaps()`, `getSatinMaps()`, `getLeatherMaps()`, `getMetalMaps()`, `getConcreteMaps()` e `getCornerAOMap()`.
- **Resolução máxima procedural/PBR:** `256×256` para tecidos, couro, cetim e metal; `512×512` apenas para concreto/arquitetura e paisagens de janela.
- **Anisotropia e Mipmaps:** mantenha `tex.anisotropy <= 4` e `generateMipmaps = true` (use `pbrLib.optimizeTextureCaps(mat)`).
- **Reuso de texturas de `corpo.glb`:** novos penteados baseados no cabelo longo (ex.: `cabelo_preso_*`) devem reutilizar `this.longHairMaterial` em vez de embutir PNGs duplicados.
- **Zero SSR em tempo real:** pisos e vidros usam apenas `PMREMGenerator` estático (`buildStudioBrightEnv`) com baixa resolução baked na inicialização.
- **Ambient Occlusion econômico:** prefira `aoMap` baked em cantos/dobras (`getCornerAOMap()` e `getCottonMaps().aoMap`, reutilizando o atributo `uv` como `uv1` sem clonar buffers).
- **Materiais de destaque:**
  - Cetim (xuxinha): `MeshPhysicalMaterial`, `sheen: 1.0`, `roughnessMap` `0.18–0.34`, `normalMap` twill.
  - Prata/aço: `metalness >= 0.92`, `roughnessMap` `0.12–0.28`, `envMapIntensity ~ 1.75`.
  - Algodão/malha: `roughness >= 0.86`, `envMapIntensity ~ 0.48`.

## 3. Regras de Pós-Processamento Inteligente (`PostProcessPipeline.js`)
- **Single HDR Pass (`HalfFloatType` + `DepthTexture`):** nunca misture `samples > 0` (MSAA) com `depthTexture` em WebGL2 — use FXAA leve no shader de composição.
- **Bloom em 1/4 de resolução:** extração suave (`threshold ~ 1.06`) + blur separável de 5 taps (`bloomA`/`bloomB`) + força sutil (`0.18`).
- **ACES Filmic sem double-tonemapping:** desligue `renderer.toneMapping = THREE.NoToneMapping` durante o render para `_hdrRT` e aplique ACES + sRGB **uma única vez** no composite pass. Ao ativar WebGL post, reduza `.vignette` CSS (`body.has-webgl-post`).
- **Depth-of-Field (Bokeh) estritamente condicional:** `uDofAmount = 0.0` no modo `Corpo` (0 taps GPU, roupas 100% nítidas). Ative suavemente apenas no zoom de `Rosto` (`preset === 'upper'` ou distância `< 1.48m`).
- **Mini-SSAO:** ativo apenas no perfil `high` / desktop-auto (`uSsaoStrength = 0.22`, 6 taps bilaterais). Desligado no mobile/balanced por padrão.
- **Watchdog automático de FPS:** no modo `auto`, se o FPS médio (acima de software headless) cair abaixo de `38 FPS` por `> 3s`, degrade automaticamente (1º desliga SSAO e limita DPR; 2º desliga bloom/DoF).

## 4. Regras de Runtime JavaScript e Arquitetura
- **Zero alocações em loops `requestAnimationFrame`:** nunca chame `new THREE.Vector3()`, `new THREE.Quaternion()`, `new THREE.Euler()` ou `new THREE.Matrix4()` dentro de `update()`, `updateHairDynamics()`, `updateHeadLookAt()`, `applyDrinkPose()` ou `applySleepPose()`. Pré-aloque scratch objects no construtor (`this._hc*`, `this._dk*`).
- **Ordem obrigatória do loop:** `animMgr.update` → `applyDrinkPose` → `updateHeadLookAt` → `root.updateMatrixWorld(true)` (se cabelo dinâmico ativo) → `updateHairDynamics` → `applySleepPose` → `avatar.update` → `camCtrl.update` → `stage.post.updateDofState` → `stage.render`.
- **Paredes internas de salas 3D:** prefira `THREE.FrontSide` voltado para dentro + `camCtrl.setRoomClamp(...)` em vez de cutaway complexo com `DoubleSide`.
- **Limpeza de memória:** implemente e chame `dispose()` em geometrias, materiais, texturas e `WebGLRenderTarget`s.
- **PWA / Cache:** sempre que alterar qualquer arquivo JS/CSS/GLB/JSON, incremente `config.version` em `config/avatar-config.json`, atualize `CACHE_NAME` em `sw.js` e inclua novos módulos JS no `APP_SHELL`.

## 5. Auditoria Obrigatória Antes do Push
1. Sintaxe: `for f in js/*.js js/*/*.js sw.js; do node --check "$f"; done`
2. JSON válido: `python3 -c "import json; json.load(open('config/avatar-config.json'))"`
3. Playwright WebGL (desktop `1280×800` e mobile `390×844`):
   - `0` erros de console / `pageerror`.
   - Checar `window.__DARKAVATAR_APP__.getState().renderInfo` e `.graphics` contra os orçamentos acima.
   - Confirmar visualmente via screenshots (`view_file`) antes de commitar.
