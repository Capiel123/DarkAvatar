# DarkAvatar

Visualizador e editor 3D modular de avatar pessoal em estética **dark gótica minimalista** (Three.js + Draco + WebP + PWA).

## Acesso online (PWA)
- **App ao vivo:** https://capiel123.github.io/DarkAvatar/
- **Repositório:** https://github.com/Capiel123/DarkAvatar

## Recursos (V1.4)
- **Closet modular:** troca dinâmica de peças por categoria (Tronco, Pernas, Calçados, Acessórios) com miniaturas 3D estilo Fits, incluindo **Cueca Base** automática ao remover a Cueca CH Verde (com opção de tirar também).
- **Estado acoplado do cinto:** ativa e desativa suavemente o Shape Key `Cinto_Ativo` na regata e na calça.
- **Corpo & Rosto:** previews 3D balanceados de cortes de cabelo (Cabelo Longo 2B / Corte Zero), marca de barba e **4 sliders bipolares centralizados no Normal** (`Massa Muscular`, `Largura de Ombros`, `Cintura`, `Peitoral`).
- **Locomoção & cabelo dinâmico:** animações `Mixamo_Idle` e `Mixamo_Walk`, **toque/clique no chão para andar** (com câmera e sombra acompanhando), botão `Andar/Parar` e `10` ossos de cabelo (`Hair_*`) com física secundária anti-colisão.
- **Anatomia v14:** rosto aprovado travado, cotovelos naturais, corte zero sem costura traseira, corrente cubana 50 cm arredondada, calça sem buracos, peitoral/mamilos/clavícula refinados, costas suavizadas e trapézio sutil.
- **PWA instalável:** suporte offline via Service Worker (`darkavatar-v2`), manifest e ícones próprios.

## Como instalar no celular
Abra a URL HTTPS do GitHub Pages no navegador do celular:
- **Android (Chrome):** toque no botão **Instalar** no app ou no menu `⋮ -> Instalar app`.
- **iPhone (Safari):** toque em **Compartilhar -> Adicionar à Tela de Início`.

## Como rodar localmente
```powershell
node server.mjs
```
Abra `http://127.0.0.1:4173`.
