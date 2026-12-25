# Plano Final: Avatar 3D Pessoal (João Camargo) — v16 + App DarkAvatar V1.6 PWA

**Status:** Versão **v16** e **App Web/Mobile `DarkAvatar V1.6` (PWA instalável)** concluídos, validados em renders Blender e servidor local (`127.0.0.1:4173`), prontos para publicação no GitHub Pages (25/12/2026).

---

## 1. Refinamentos v16 (Blender 5.1 — Rosto v13/v14, Corpo e Cotovelo v15 preservados)

| Área | Correção v16 | Verificação |
|---|---|---|
| **Mão e Punho (`Mixamo_Idle` & `Mixamo_Walk`)** | Remoção do ângulo/torcimento de "punho quebrado" mantendo o eixo anatômico alinhado ao antebraço (`~2°/-2°/6°` em Idle e `~2°/-2°/5°` em Walk), sem alterar cotovelo ou malha base | Validado em vista lateral, 3/4 e costas; punho natural e simétrico |
| **Cueca Base & Cueca CH Verde** | Correção do furo embaixo da coxa/glúteo (`81` vértices em `Cueca_Base`, `143` em `Cueca_CH_Verde`) com folga `>= 3,2 mm` sobre o corpo + recuo sob a calça (`135` e `37` vértices) preservando os bolsos cargo intactos | Zero furo embaixo da coxa e zero vazamento por cima da calça |
| **Calça Carpenter & Cintos** | Ajuste no cós/cintura traseira (`66` vértices em `Basis` e `Cinto_Ativo`, `z >= 0,90`) para eliminar recorte no glúteo/lombar + refit de `Cinto_Base_Preto` (`196` vértices) e `Cinto_Piramides_Preto` (`251` vértices) | Cós limpo e cintos assentados sem penetração |
| **Shape Keys sincronizados** | Reconstrução dos `8` Shape Keys bidirecionais (`Massa_Muscular_*`, `Largura_Ombros_*`, `Cintura_*`, `Peitoral_*`) por interpolação baricêntrica em cuecas, calça e cintos | `head_delta = 0,000000 mm` (`z > 1,525 m`) |
| **Caminhada (`Mixamo_Walk` + `StageManager.js`)** | Redução do bob vertical de quadril (`0,55x`, `57,8 -> 31,8 mm`), `walkSpeed` calibrado em `1,127 m/s` e grade deslizante no chão (`updateTreadmill`) durante o modo andar no lugar | Passada mais leve e chão com feedback físico contínuo |

---

## 2. DarkAvatar V1.6 (PWA)

- **Pasta consolidada:** `C:\Users\joao Gabriel\Documents\DarkAvatar` (`v11`, `v13`, `v14`, `v15` e `v16` `.blend` preservados localmente fora do Git).
- **Novidades V1.6:** `config/avatar-config.json` (`V1.6`, `walkSpeed: 1.127`), `StageManager.js` (treadmill grid no chão durante `walkInPlace`), `sw.js` (`darkavatar-v4`).
- **Repositório:** https://github.com/Capiel123/DarkAvatar
- **App ao vivo (HTTPS / PWA):** https://capiel123.github.io/DarkAvatar/
