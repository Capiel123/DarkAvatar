# DarkAvatar

Visualizador e editor 3D modular de avatar pessoal em estética dark gótica minimalista (Three.js + Draco + WebP + PWA instalável).

- **App ao vivo (GitHub Pages):** https://capiel123.github.io/DarkAvatar/
- **Versão atual:** **V1.5** (avatar **v15 Final** — `74.556` triângulos totais somando todas as camadas, `32` ossos incluindo `10` ossos dinâmicos `Hair_*`, Service Worker `darkavatar-v3`)

## Recursos V1.5
- **Caminhada real corrigida (`Mixamo_Walk`):** cada arquivo de animação (`idle_mixamo.glb` e `walk_mixamo.glb`) agora exporta exatamente `1` clipe isolado (`38,0°` de amplitude nas pernas), com `AnimationManager` priorizando `clipName` explícito.
- **Toque no chão para andar:** mira pulsante no piso, rotação suave, câmera e luz acompanhando, botão `Andar`/`Parar` no rodapé e `Centro` para retornar.
- **Anatomia e rig refinados (v15):** calombo lateral das costas eliminado (malha + remoção de vazamento de peso de `Arm`/`Shoulder` no tronco), cotovelo/antebraço/punho realinhados (`17,38 cm` de punho simétrico com eixos centrados), glúteos atléticos naturais e face/cabeça (`z > 1,525 m`) 100% travados (`0,000000 mm`).
- **Roupas e acessórios sem clipping:** cava traseira da `Regata Ribana` corrigida por vértice e centro de face, cintos reajustados fora do cós atualizado com passantes salientes, `Cueca CH Verde` ajustada sob a calça e `Cueca Base` automática de fallback.
- **Shape Keys bidirecionais (`Normal` no centro):** `8` chaves positivas (`*_Mais` / `*_Menos`) sincronizadas em `8` camadas com sliders centralizados para `Massa Muscular`, `Largura de Ombros`, `Cintura` e `Peitoral`.
- **Física secundária de cabelo:** `10` ossos `Hair_*` com mola amortecida anti-colisão e caimento traseiro mais natural durante a caminhada.
- **PWA instalável:** manifesto válido, `5` ícones (incluindo macro do olho `512×512` e maskable) e cache `darkavatar-v3`.

## Estrutura publicada
- `index.html`, `manifest.webmanifest`, `sw.js`, `css/`, `js/`, `config/avatar-config.json`, `vendor/`
- `assets/icons/` e `assets/models/` (`.glb` modulares Draco + WebP + `animations/idle_mixamo.glb` e `animations/walk_mixamo.glb`)

Arquivos `.blend` de origem (`v11`, `v13`, `v14`, `v15`) ficam preservados apenas localmente fora do repositório via `.gitignore`.
