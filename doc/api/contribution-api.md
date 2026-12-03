---
title: Contribuições — Pré-lançamento
tags: [cidoe, api, beta]
---

# Contribuições no pré-lançamento

`beta`: simulação local. API de cobrança Pix removida do frontend; sem `createPixCharge`, `getChargeStatus`, `getPendingCharge`, `PixCharge` ou `ChargeStatus`.

## Contratos

`Contribution`: novo `{ donationId: null, ongId, cityId, value }`; aumento `{ donationId, ongId, value }`. Valor em reais com duas casas. `BuildingProfile`: `{ name, owner, description, image, website }`, todos `string | null`. `owner` = "Quem ergueu" (texto livre do dono, ≤ 40 — nome da conta nunca vai pro edifício). `website` = URL http(s) com domínio, ≤ 200. Perfil gravado antes desses campos volta com `null` neles (`fetchBuildingProfile` completa). `normalizeWebsite(texto)`: sem esquema vira `https://`; só http(s) com domínio; `null` = vazio, `undefined` = inválido. `websiteLabel(url)`: sem esquema nem barra final (texto do link no card).

| Função | Destino | Uso |
|---|---|---|
| `simulateContribution(userId, contribution, city?)` | localStorage da conta | Confirmação explícita; retorna ID negativo. Mínimo R$ 5, máximo 3 edifícios locais. Aumento exige edifício da própria simulação; acumula beneficiárias e valor em centavos, e a divisão por ONG em `shares` (`[ongId, valor][]`, maior primeiro — como `donation_beneficiary`). Simulação antiga com várias ONGs e sem `shares` segue sem divisão. |
| `fetchBuildingProfile(id, signal?, userId?)` | Perfil local primeiro (navegador, depois conta antiga); `GET /donation/:id/profile` para ID público sem edição local | Card e formulário. ID negativo nunca consulta backend. |
| `saveBuildingProfile(id, profile)` | localStorage do navegador (`guest`), sem conta | Salva o perfil inteiro (nome, quem ergueu, descrição, imagem, site) somente no navegador. Nenhum PUT. |

## Interface

`ContributeDialog`: ONG → Valor → Confirmação → Pagamento de teste → Concluído ([[html-components#ContributeDialog.tsx]]). Login exigido na Confirmação. ONG do catálogo + perfil público (`fetchOngs`; sem API, só nome e logo → [[html-components#Dados da ONG]]), cidade do catálogo (`CityCombobox`); aumentar mantém cidade. QR e recebedor só de exemplo (`SimQr`, nome da ONG em maiúsculas); sem Copia e Cola, consulta periódica ou cobrança no backend.

`Draft` em memória (`useState`), marcado com `owner` = conta: outra conta ou logout zera; visitante que entra no meio segue. Fechar guarda o fluxo; fechar no Concluído zera. Reload preserva edifícios pagos, não fluxo em andamento. **Simular pagamento** chama `simulateContribution` uma vez; falha de armazenamento mantém etapa de pagamento e exibe erro no rodapé; não confirma criação.

`BuildingProfileForm` conserva limites de nome/descrição, validação e redimensionamento de imagem. Erro local exibido no formulário; dados de perfil da conta continuam usando API real de usuário.

## Verificação

`node scripts/check-contribution.mjs`: máscara/colagem/mínimo do valor + `useContribution` (pagamento único, falha local, fechar/zerar, troca de conta, 1/3 edifícios). `node scripts/check-contribute-ui.mjs`: modal no Chrome headless, desktop e celular (dev server + API). `node scripts/check-prelaunch.mjs`: criação/aumento, isolamento, reload, perfil/aparência e nenhuma mutação HTTP.

Relacionado: [[index#Pré-lançamento]], [[donation-api]], [[html-components]].
