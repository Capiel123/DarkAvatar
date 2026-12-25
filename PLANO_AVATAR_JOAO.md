# Plano Final: Avatar 3D Pessoal (João Camargo) — v19 + App DarkAvatar V1.9 PWA

**Status:** Versão **v19** e **App Web/Mobile `DarkAvatar V1.9` (PWA instalável)** concluídos, validados visualmente em renders leves Blender + servidor local (`127.0.0.1:4173`) e publicados no GitHub Pages (25/12/2026).

---

## 1. Correções & Novidades v19 (`avatar_joao_final_v19.blend`)

- **Calça Jeans Reta:** UV cilíndrico costurado por perna (zero esticamento lateral e bolsos preservados).
- **Meias Nike e Calabasas:** espessura física real no cano (dobra interna `13 mm` sem `Solidify`), Normal Map canelado vertical e Swoosh/logo externo alinhado (`u=0.50`).
- **Nike Air Force 1 '07 Tamanho 42 BR:** reconstruído com solado reto alto (`3,4 cm`), biqueira U larga (`28,8 cm` comprimento), borda acolchoada, 6 cadarços, dubrae prateado `AF1` e Swoosh em relevo (`1.016 tris`, `min_z = 0.0000`).
- **Xiaomi Redmi Watch (`relogio_redmi_watch.glb`):** caixa quadrada arredondada preto fosco, tela de vidro curvado brilhante, botão lateral, fivela e pulseira de couro preto crocodilo com Normal Map (`464 tris`).
- **Pulseiras & Anéis:** elipse real do punho (`32.5×29.5 mm`) + rotações Euler exatas dos 5 dedos medidas do rig e validadas em close-up.

## 2. DarkAvatar V1.9 (PWA)

- **Modo Provador:** botão discreto `Provador / Dark` no topo alternando fundo cinza neutro (`#2c3038`) e iluminação uniforme para visualizar peças escuras com clareza.
- **PC Desktop fix:** todas as 8 abas do Closet visíveis em `flex-wrap: wrap` no desktop e `[hidden] !important` no final de `css/styles.css`.
- **Auto-update:** `sw.js` (`darkavatar-v8`) + `?v=V1.9` em todos os GLBs.
- **Repositório:** https://github.com/Capiel123/DarkAvatar
- **App ao vivo:** https://capiel123.github.io/DarkAvatar/
