# Plano Final: Avatar 3D Pessoal (João Camargo) — v18 + App DarkAvatar V1.8 PWA

**Status:** Versão **v18** e **App Web/Mobile `DarkAvatar V1.8` (PWA instalável)** concluídos, validados em renders leves Blender + servidor local (`127.0.0.1:4173`) e publicados no GitHub Pages (25/12/2026).

---

## 1. Correções & Novidades v18 (`avatar_joao_final_v18.blend`)

- **Calça Jeans Reta:** textura denim escura limpa (zero azulejo branco e zero faixa lateral).
- **Shorts Nike Mesh:** bainha horizontal reta via `bisect_plane` + textura mesh furadinha com **Normal Map `1024×1024`**.
- **Meias Nike e Calabasas:** cano reto via `bisect_plane` + folga `+3,8 mm` na panturrilha (zero pele vazando).
- **Pulseiras e Anéis:** eixo corrigido (`+90° X` no Blender -> `+Y` no Three.js) + coordenadas exatas medidas nos ossos `LeftForeArm` e `LeftHand` para encaixe real nos 5 dedos e punhos.
- **Cabelo:** `Cabelo_Longo_2B` mais rente ao rosto/orelhas + nova opção **`Careca (Zero)`** (`type: "none"`).
- **Nike Air Force 1 '07 Branco:** `828 tris`, `min_z = 0.0000`, dubrae prateado, cadarços, furos da biqueira e Swoosh em relevo.
- **Animação Black Mirror (`Mixamo_Knock`):** avatar levanta o braço direito à frente e bate 3x na tela após **10s parado**, com toggle on/off e botão de teste em `Corpo -> Configurações`.

## 2. DarkAvatar V1.8 (PWA)

- **Menus corrigidos:** regra `[hidden], .is-panel-hidden { display: none !important; }` + aba dedicada **`Cintos`** + alça mobile **arrastável**.
- **Cache SW:** `darkavatar-v6`.
- **Repositório:** https://github.com/Capiel123/DarkAvatar
- **App ao vivo:** https://capiel123.github.io/DarkAvatar/
