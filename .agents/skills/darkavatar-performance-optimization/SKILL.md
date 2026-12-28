---
name: darkavatar-performance-optimization
description: Define e audita os padrões obrigatórios de otimização de performance 3D (60 FPS no mobile Galaxy A34 e desktop), compressão de texturas/GLBs, PBR compartilhado, pós-processamento inteligente e verificação via Playwright no repositório DarkAvatar. Use sempre ao adicionar roupas, cabelos, cenários, materiais, luzes, shaders ou pós-processamento no DarkAvatar.
---
# Otimização de Performance 3D — DarkAvatar (V5.0)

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
| **Triângulos em cena** | `<= 175.000` | `<= 240.000` |
| **Luzes com sombra (`castShadow = true`)** | **EXATAMENTE 1** | **EXATAMENTE 1** |
| **Rim Light de contorno (`castShadow = false`)** | `1` (sem sombra) | `1` (sem sombra) |
| **Resolução do Shadow Map** | `512` (Baixo) / `1024` (Alto/Máx) | `1024×1024` (`PCFSoftShadowMap`) |
| **`pixelRatio` efetivo** | `<= 1.25` (Baixo) / `<= 1.5` (Alto) | `<= 2.0` (Máx) |
| **Tamanho de `corpo.glb` (WebP embutido)** | `<= 3.5 MB` | `<= 3.5 MB` |
| **Tamanho de roupas/calças modulares (WebP)** | `<= 600 KB` | `<= 600 KB` |

## 2. Divisão de Qualidade (`Auto | Baixo | Alto | Máximo`)
| Tier | Pós-Processamento | Shadow Map | DPR Máx | Detail Normal (`uDetailStrength`) | Uso |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **`low` (Baixo)** | Render direto + ACES Filmic (sem HDR RT/FXAA/Bloom/SSAO/DoF) | `512×512` | `1.25` | `0.0` (desligado) | Celulares mais simples / bateria |
| **`high` (Alto)** | HDR RT + FXAA + Bloom 1/4 res (`0.11`) + Vignette + DoF apenas no Rosto (SSAO OFF) | `1024×1024` | `1.5` | `0.78` | Padrão mobile em `Auto` (60 FPS Galaxy A34) |
| **`max` (Máximo)** | Tudo do `Alto` + Mini-SSAO bilateral leve (`0.22`) | `1024×1024` | `2.0` | `1.0` | Padrão desktop em `Auto` |

No modo `auto`, o watchdog degrada automaticamente `max → high → low` se o FPS real (acima de software headless) ficar `< 38 FPS` por `> 3s`.

## 3. Padrões V5.0 de Malha, Texturas e Shaders PBR
- **Compressão WebP obrigatória nos `.glb` (`EXT_texture_webp`):** nunca deixe PNGs `2048×2048` ou `4096×384` embutidos no GLB final. Use Blender export `AUTO` + empacotamento WebP (`quality=82–84`, `+6` para normal maps).
- **Padrão de Dobras Baked (Calças e Peças Principais):** toda nova calça ou peça de tronco principal deve esculpir dobras realistas em alta resolução (Subsurf) no Blender e fazer bake de:
  - **Normal Map** (`1024×1024` WebP) mesclado com a trama/costura base (`blend_reoriented_normals`).
  - **Ambient Occlusion (`occlusionTexture`)** (`512×512` WebP) conectado ao node `glTF Material Output → Occlusion`, mantendo a malha em runtime low-poly leve.
  - Em Three.js, reutilize `uv` como `uv1` sem clonar buffers e use `aoMapIntensity ~ 0.78`.
- **Detail Normal Maps em Tiling (`256×256`):** injetados via `onBeforeCompile` (`_injectDetailNormalHook`) com fade por distância (`smoothstep`), multiplicando micro-relevo (poros da pele, trama do algodão, granulado do couro, micro-riscos da prata) **mesmo quando já existe um `normalMap` base**. Controlados em runtime pelo uniform compartilhado `uDetailStrength` (zero recompilação de shader!).
- **Pele Arcane (Wrap Diffuse + Fake SSS) em 1 pass:** `enhanceSkinMaterial` usa `assets/textures/avatar_skin_thickness.webp` (`512×512`, poucos KB) + `Custom Split Normals` (Data Transfer de elipsoide no Blender) + tom oliva neutro e camada sutil de *blood flow* baked no albedo. Zero passes extras de render.
- **Cabelo Anisotrópico + Flow Map em 1 pass:** `enhanceHairMaterial` usa `assets/textures/hair_flow_map.webp` (`512×512` WebP) + Kajiya-Kay dual-lobe em `lights_fragment_end` (compartilhado entre cabelo longo e preso!). Raiz frontal (`Base_Raiz`) com `depthWrite: false` + `polygonOffset`.
- **Olhos vivos leves:** `Avatar_Cornea` com `MeshPhysicalMaterial` (`clearcoat: 1.0`, `roughness: 0.025`, `ior: 1.38`, `depthWrite: false`, fora do shadow map) + sombra superior baked no albedo da esclera/íris.
- **Sheen em tecidos escuros e cetim:** `MeshPhysicalMaterial` com `sheen ~ 0.48` em algodão/jeans/lona escuros e `sheen: 1.0` na xuxinha de cetim.
- **Reuso obrigatório via `PBRMaterialLibrary.js`:** `anisotropy <= 4`, `generateMipmaps = true`, zero SSR em tempo real (apenas `PMREMGenerator` estático).

## 4. Regras de Runtime JavaScript e Arquitetura
- **Zero alocações em loops `requestAnimationFrame`:** pré-aloque scratch objects no construtor (`this._hc*`, `this._dk*`, `this._look*`).
- **Ordem obrigatória do loop:** `animMgr.update` → `applyDrinkPose` → `updateHeadLookAt` (inclui `Eye_L/R`, `Brow_L/R`, `Jaw`) → `root.updateMatrixWorld(true)` (se cabelo dinâmico ativo) → `updateHairDynamics` (cadeias de 3 segmentos `_01/_02/_03`) → `applySleepPose` → `avatar.update` → `camCtrl.update` → `stage.post.updateDofState` → `stage.render`.
- **Paredes internas de salas 3D:** prefira `THREE.FrontSide` voltado para dentro + `camCtrl.setRoomClamp(...)`.
- **Limpeza e PWA:** implemente `dispose()` em recursos WebGL; incremente `config.version` em `config/avatar-config.json`, `CACHE_NAME` em `sw.js` e inclua novas texturas/módulos no `APP_SHELL`.

## 5. Auditoria Obrigatória Antes do Push
1. Sintaxe: `for f in js/*.js js/*/*.js sw.js; do node --check "$f"; done`
2. JSON válido: `python3 -c "import json; json.load(open('config/avatar-config.json'))"`
3. Playwright WebGL (desktop e mobile `390×844`, mantendo QC rápido e enxuto):
   - `0` erros de console / `pageerror` / warnings GLSL.
   - Checar `window.__DARKAVATAR_APP__.getState().renderInfo`, `.graphics` e `facialRigBones` / `hairBoneCount`.
   - Conferir visualmente via `view_file` antes de commitar.
