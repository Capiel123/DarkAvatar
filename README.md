# DarkAvatar

Visualizador e editor 3D modular de avatar pessoal em estética **dark gótica minimalista** (Three.js + Draco + WebP + PWA).

## Acesso online (PWA)
- **App ao vivo:** https://capiel123.github.io/DarkAvatar/
- **Repositório:** https://github.com/Capiel123/DarkAvatar

## Recursos
- **Closet modular:** troca dinâmica de peças por categoria (Tronco, Pernas, Calçados, Acessórios) com miniaturas 3D estilo Fits.
- **Estado acoplado do cinto:** ativa e desativa suavemente o Shape Key `Cinto_Ativo` na regata e na calça.
- **Corpo & Rosto:** previews 3D de cortes de cabelo (Cabelo Longo 2B / Corte Zero), marca de barba e sliders automáticos de Shape Keys corporais (`Massa_Muscular`, `Largura_Ombros`, `Cintura`, `Peitoral`).
- **Animação Idle:** clipe `Mixamo_Idle` contínuo em loop com pose natural e pés firmes no chão.
- **Iluminação otimizada:** HDRI procedural de estúdio dark + 1 luz direcional com sombras `1024x1024`.
- **PWA instalável:** suporte offline básico via Service Worker, manifest e ícones próprios.

## Como instalar no celular
Abra a URL HTTPS do GitHub Pages no navegador do celular:
- **Android (Chrome):** toque no botão **Instalar** no app ou no menu `⋮ -> Instalar app`.
- **iPhone (Safari):** toque em **Compartilhar -> Adicionar à Tela de Início**.

## Como rodar localmente
```powershell
node server.mjs
```
Abra `http://127.0.0.1:4173`.
