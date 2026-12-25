# Plano Final: Avatar 3D Pessoal (João Camargo) — v17 + App DarkAvatar V1.7 PWA

**Status:** Versão **v17** e **App Web/Mobile `DarkAvatar V1.7` (PWA instalável)** concluídos, validados localmente (`127.0.0.1:4173`) e publicados no GitHub Pages (25/12/2026).

---

## 1. Skills Instaladas & Refinamentos v17 (Blender 5.1)

- **Skills instaladas no repositório (`.agents/skills/`):** `blender-mcp-avatar-blockout`, `blender-mcp-modular-clothing`, `blender-mcp-modular-accessories`.
- **Cueca Base & Cintos (método das skills, sem gambiarra):** `Cueca_Base` suavizada em 4 anéis (`min_v = +2,32 mm`, `min_f = +2,21 mm`, zero calombo) e `Cinto_Base_Preto` / `Cinto_Piramides_Preto` refitados com amostragem cônica em 3 alturas + raycast de fora para dentro (sem acertar lábio interno do cós) + translação rígida das ilhas de fivela (`min_clear = +0,59/+1,97 mm`, frente intacta).
- **Novas Roupas:** `Calca_Jeans_Reta` (textura real frente/costas das fotos), `Shorts_Nike_Preto` (mesh furadinho + swoosh + etiqueta + cordão), `Meia_Nike_Branca` (cano alto canelada) e `Meia_Calabasas` (cano alto).
- **Novos Acessórios:** `Colar_Perolas_VW` (choker Vivienne Westwood com Orb via solver `find_nearest`), `Pulseira_Hematita`, `Munhequeira_Punk` (couro + 3 fileiras de rebites), `Anel_Prego_CH` (Chrome Hearts) e `Anel_Quadrado_Prata`.

---

## 2. DarkAvatar V1.7 (PWA)

- **Organização do Guarda-Roupa:** abas `Tronco`, `Calças`, `Shorts`, `Cuecas`, `Meias`, `Calçados`, `Acessórios` (sub-filtros: `Pescoço`, `Pulsos`, `Anéis`, `Cintos`), `Outfits` (estilo **Fits**: salvar, vestir em 1 clique, favoritar e deletar em `localStorage`) e `Corpo`.
- **Classificação & Favoritos:** badges de marca, tipo, tecido, metal, `✓ Meu` (possui no guarda-roupa) e botão `★` de favoritos com filtro rápido.
- **Multi-acessório:** até 2 colares simultâneos (`Corrente Grumet` + `Colar Pérolas VW`), múltiplas pulseiras empilháveis no mesmo pulso (E/D) e escolha de mão (E/D) + dedo (`Pol`, `Ind`, `Méd`, `Ane`, `Min`) para cada anel.
- **Cenário & Sombra leve (60 FPS mobile):** piso estúdio escuro recalibrado com `ShadowMaterial` dedicado para sombra direcional real + contact AO blob sob os pés + grade treadmill no andar no lugar (`sw.js` -> `darkavatar-v5`).
- **Repositório:** https://github.com/Capiel123/DarkAvatar
- **App ao vivo:** https://capiel123.github.io/DarkAvatar/
