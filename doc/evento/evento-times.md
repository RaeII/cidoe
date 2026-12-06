---
title: Evento dos times
tags:
  - evento
  - telao
  - personalizacao
aliases:
  - evento-times
  - torcida
---

# Evento dos times

Usuário abre link do time, confirma que torce (ou escolhe outro) e ganha **as imagens do time** pro telão de LED dos edifícios dele. Telão só usa imagens do evento: sem time, sem aba Telão. Telão gravado no banco com o resto da aparência e validado pelo servidor ([[#Servidor]]).

> [!info] Regra e catálogo moram no backend
> Times, imagens e liga/desliga no banco, administrados em `/dale/times` ([[evento-times-admin]]). Time e troca única em `user_club` (back, `doc/modulos/club/club.md`). Front só mostra; `canChange` e `isActive` vêm da API.

## Fluxo

```mermaid
flowchart TD
    L["Link /?time=gremio"] --> E[CitySceneEditor: clubEvent]
    T["Telão: Trocar time"] --> E
    E --> A[AuthMenu monta ClubEventDialog lazy]
    A -->|visitante| VO["Grêmio é seu time? (visitante)"]
    VO -->|Sim, é meu time| G["Escolha guardada (localStorage) + login com a recompensa"]
    G -->|login ou cadastro no modal| TG{"Termos em dia?"}
    G -->|fecha| K["Escolha fica; login depois (Entrar, contribuição, boot com sessão)"]
    K --> C["AuthMenu reabre com a escolha (como link: pede Sim de novo)"] --> A
    TG -->|não| TP["TermsPanel embutido (gate)"] -->|Aceitar| R{"Conta tem time?"}
    TG -->|sim| R
    R -->|não| W
    R -->|outro, troca livre| S
    R -->|mesmo ou troca usada| M
    A -->|logado, sem time| O["Grêmio é seu time?"]
    O -->|Escolher outro time| LS[Lista + busca]
    LS --> O
    O -->|Sim, é meu time| W["Você ganhou! + confete"]
    A -->|tem outro time, troca livre| S["Deseja trocar seu time? (atual → novo)"]
    LS -->|com time| S
    S -->|Trocar para X| W
    S -->|Manter Y| F
    A -->|mesmo time ou troca usada| M["X já é seu time"]
    M -->|Trocar time, se troca livre| LS
    W --> U{"Exemplo no telão + destino"}
    M --> U
    U -->|tem edifício: Montar telão| TE["Editor do edifício, Aparência → Telão"]
    U -->|sem edifício: Erguer edifício| CT["Contribuição → Montar telão"] --> TE
    U -->|veio do Trocar time: Voltar ao telão| F
    W -->|Agora não| F["Fecha, tira ?time da URL"]
```

- **Link**: `https://cidoe.com.br/?time=<slug>` (slug do catálogo; painel copia). Slug inválido, time inativo ou `?time` vazio → lista (sem time) ou time atual (com time). Modal abre com cidade pronta (AuthMenu monta no boot), por cima de tudo.
- **Catálogo** (`GET /club/catalog`, `useClubCatalog`): carregando → modal não aparece (sem piscar; editor segue segurando os outros modais). Erro → tela de erro + Tentar de novo. **Evento desligado** → `onClose` sem aparecer (limpa `?time`).
- **Catálogo atrasado** (cache HTTP até 3 min + 1 leitura por carregamento): servidor manda. **403** ao gravar → tela `Evento dos times encerrado` ("Não dá mais para escolher ou trocar de time." + Fechar), escolha guardada fica; catálogo relido chega desligado e não fecha a tela. **400** (time saiu) → `refresh` relê sem cache (`?at=` fura) → time some, lista com o erro.
- **Time da conta relido ao abrir** (`useMyClub(id, openedAt)`): loader até chegar. Time escolhido em outro aparelho não vira oferta (gastaria a troca sem perguntar). Telão aberto segue com o que tem enquanto isso.
- **Visitante**: escolhe igual a quem não tem time (oferta, lista). **Sim, é meu time** guarda a escolha no navegador (`cidoe:club-pending`, [[#Recompensa do visitante]]) e mostra o login com a recompensa: desktop = moldura do vídeo de apresentação (`SplitDialogContent`), recompensa (Seu time + nome + imagens + "Entre para ganhar…") no lugar do vídeo, `AuthPanel` à direita; mobile = recompensa + **Entrar** → `AuthPanel` toma o modal (teclado). Google ou e-mail, indicação do `?ref=` preservada. Login/cadastro dentro dele → grava sozinho (já disse sim) → conquista, sem trocar de modal. AuthMenu passa o modal com a mesma `key` nos dois ramos (logado/visitante): login não remonta.
- **Oferta** (sem time, `"<Time> é seu time?"` + "Ganhe imagens do time para o telão do seu edifício."): `Sim, é meu time` (âmbar = conquista) grava; `Escolher outro time` abre lista. Escolha da lista volta pra oferta do time escolhido. Lista de quem não tem time mostra a mesma frase (link sem time = 1º contato); na troca fica só pro leitor de tela.
- **Troca** (tem time, troca livre, link ou lista com outro time): `Deseja trocar seu time?` + "O telão passa a mostrar o novo time. Esta é sua única troca." Lado a lado: **Seu time** (escudo apagado, `opacity-60`; sem filtro, DS proíbe `grayscale`) → **Novo time** (moldura verde). `Trocar para <novo>` (verde, não âmbar: é troca) grava → conquista; `Manter <atual>` fecha; `Escolher outro time` abre lista.
- **Conquista**: confete (`RewardConfetti`, some com movimento reduzido), `Você ganhou!` + [[#Exemplo e destino da recompensa|exemplo no telão]]. Principal âmbar = destino; **Agora não** fecha (some em **Voltar ao telão**, que já fecha).
- **Já tem time** (mesmo link, link sem time/inválido ou troca usada): `<Time> já é seu time` + mesmo exemplo e mesmo destino (botão verde: não é conquista). Troca livre → `Trocar time`. Troca usada → link de outro time também cai aqui, sem opção de troca (botão some), com "Você já usou sua troca de time." no lugar do texto da recompensa. `canChange` do servidor decide sozinho (slug desconhecido no front não destrava). Time desativado pelo admin segue aparecendo pra quem torce (só não é oferecido).
- **Fechar** (X, Esc, fora): fecha e tira `?time` da URL (recarregar não reabre). Durante gravação não fecha.
- **409** (troca usada em outra aba): mensagem da API na tela, estado relido.

### Exemplo e destino da recompensa

Ganhou (ou já tem) time → usuário vê **onde** usa e vai direto pra lá.

- **Exemplo** (`ClubExample`): [[three-components#BuildingPreview.tsx|BuildingPreview]] com aparência do edifício alvo (padrão sem edifício) + telão passando as 4 primeiras imagens do time, faixa com o nome, `still` (sem giro: fica na diagonal virada pro telão). Sem WebGL → grade das imagens (`has-[ul]:h-auto` solta a altura).
- **Texto**: "Imagens do time para o telão do seu edifício." / sem edifício "Erga um edifício para exibir o time no telão."
- **Alvo** (editor): edifício em edição → próprio em foco → maior próprio.

| Caso | Botão | Destino |
|---|---|---|
| Editor aberto (veio do **Trocar time** no Telão) | **Voltar ao telão** | só fecha; editor segue no Telão |
| Tem edifício | **Montar telão** | fecha → `openBuildingScreen`: revela fora do filtro/teto, Aparência com `initialCategory="screen"`, câmera de frente pra face do telão (fora da cena: rebuild foca igual). Concluir volta ao card do edifício |
| Sem edifício | **Erguer edifício** | fecha → contribuição Pix com `contributeForScreen` (abre onde o fluxo guardado parou); Pix pago → botão do Concluído vira **Montar telão** (`viewLabel`, no lugar de **Ver meu edifício**) → Telão do edifício novo. Fechar a contribuição desliga |

Telão chega vazio: usuário toca nas imagens (exemplo já mostrou o resultado). Mesmo botão na aba **Personalizações** do menu da conta (`MyClubImages`). Troca de conta zera `contributeForScreen`.

Nada por cima no caminho: onboarding, conquistas e indicação esperam editor e contribuição (`onboardingBlocked`).

### Recompensa do visitante

Escolha do visitante nunca se perde por fechar, recarregar ou entrar por outro caminho. Guarda em `src/lib/clubPending.ts` (`localStorage` `cidoe:club-pending` = `{ club, at }`, validade 30 dias, valor estranho/corrompido = nada, storage bloqueado = vale só com o modal aberto). Política de Privacidade lista a chave.

| Cenário | O que acontece |
|---|---|
| Visitante confirma time | Guarda; login com a recompensa. Nada no servidor |
| Confirma outro (Escolher outro time → lista → oferta → Sim) | Substitui a guardada |
| Fecha antes de entrar (X, Esc, fora) | Escolha fica; `?time` sai da URL. Sem lembrete automático (nada empilha) |
| Entra dentro do modal, conta sem time | Grava sozinho (`PUT /club/me`) → conquista. Loader no lugar da oferta: não pergunta de novo |
| Entra depois por outro caminho (Entrar, contribuição, indicação, saída) ou volta com sessão | `AuthMenu` lê a escolha 1× por login e abre o modal com ela (como link) quando a tela está livre (login fechado, `onboardingBlocked` falso: contribuição, editor, card…). Termos desatualizados: reaceite (`gate`) primeiro. **Pede o Sim de novo**: computador compartilhado, escolha de outra pessoa não grava sozinha; fechar consome (conta recusou). Até abrir segura indicação, conquistas, onboarding e reaceite como se o evento já estivesse aberto: onboarding da conta nova não pisca antes |
| **Trocar time** (lista) com escolha esperando | Não mexe: quem abriu nem viu. Fechar e Manter deixam; gravar outro time vence. Resgate abre depois, com a tela livre, relendo: escolha que saiu não abre |
| Conta já tem outro time, troca livre | **Deseja trocar seu time?** (atual → escolhido): troca gasta a única troca, então pergunta. **Manter** consome a escolha (mesmo depois de falha passageira; abrir a lista ou escolher outro time também desfaz o "fica pro próximo login") |
| Conta com troca usada | **"<Time atual> já é seu time"** + exemplo e destino (Montar telão / Erguer edifício) |
| Conta já tem o mesmo time | **"<Time> já é seu time"** |
| Termos desatualizados | Reaceite (`gate`) antes; grava depois. Fechar na etapa mantém a escolha |
| Falha passageira ao gravar (rede, 401, 5xx) | Erro na oferta, **Sim** tenta de novo, sem laço. Fechar mantém → próximo login/boot tenta |
| Evento encerrado ao gravar (403, catálogo em cache dizia ligado) | Tela **Evento dos times encerrado** + Fechar. Escolha fica (admin pode religar) |
| Recusa definitiva (400 time indisponível, 409 troca usada) | Mostra o estado (400: catálogo relido, lista com o erro); fechar consome |
| Evento desligado ao resgatar | Modal não aparece; escolha fica (admin pode religar) até vencer |
| Catálogo/time com erro ou carregando | Fechar mantém |
| Time desativado depois da escolha | Lista; escolha da lista pede **Sim** (não grava sozinha). Fechar consome |
| Logado aceita outro time por link | Escolha mais recente vence: guardada sai |
| Logout → escolhe como visitante → entra de novo | Relida no novo login |

Regra de consumo: logado fechando em oferta, lista, troca, meu time ou conquista (ou botão de destino) apaga, menos no **Trocar time**; gravação bem-sucedida apaga. Fora isso, fica. Limite: só no navegador da escolha (visitante não tem identidade pra ligar a outro aparelho).

### Nada por cima

Enquanto aberto (`clubEvent !== null`):

| Modal automático | Como espera |
|---|---|
| Indicação (`ReferralDialog`), conquistas (`RewardDialog`), onboarding do 1º login | condição `!clubEventOpen` no `AuthMenu` (`clubEventOpen` inclui resgate esperando a tela livre) + `!onboardingBlocked` (editor ou contribuição abertos pelo destino da recompensa) |
| Reaceite dos termos (`TermsDialog`) | `blocked={clubEvent !== null \|\| (claimWaiting !== null && !onboardingBlocked)}`: o mesmo `TermsPanel` vira etapa obrigatória dentro do evento (prop `gate`), antes de escolher ou gravar o resgate. Resgate esperando editor/contribuição: `TermsDialog` volta (não trava a conta). **Sair** desloga; modal volta ao visitante |
| Demais (menu, contribuição, login, vídeo) | só abrem por clique: overlay bloqueia |

Cadastro dentro do modal → onboarding aparece **depois** que o evento fecha. `Trocar time` no telão abre o modal por cima do editor (último aberto = topo).

## Telão

Aba **Telão** do [[html-components#BuildingCustomizer.tsx|BuildingCustomizer]] só existe com time no catálogo: todas as imagens dele (até 12), rótulo = nome do time, `N/máx` (máx = `min(4, imagens)`). **Nome**: faixa embaixo da imagem com nome ou apelido (`screenLabel`; apelido só aparece se o time tem — admin cadastra quando quiser). Grava só a escolha: texto vem do catálogo, então troca de time e apelido novo chegam sozinhos. Nada escolhido: "Escolha as imagens do telão."; **Nome** e **Lado** só aparecem com imagem. `Trocar time` ao lado de `Remover telão` enquanto troca livre **e** evento ligado. Troca gravada → modal passa `remap` (`remapScreenImages`) e `handleClubChosen` (editor) leva o telão dos edifícios da conta (`ownedDonationIds`) para a **mesma posição** do time novo (2ª imagem → 2ª imagem, ordem mantida; sem par no time novo → sai) e salva. Mesma regra do servidor. Telão nunca mistura times. Próprio edifício (`ownBuilding`) = time da conta. Admin editando edifício alheio = time do **dono** (`GET /club/donation/:id`; servidor valida por ele), sem `Trocar time`; dono sem time = sem aba.

Key gravada = `"<slug>/<n>"`, `n` = número estável da imagem (não a posição: admin remove imagem e os números ficam com buraco). Imagem removida pelo admin some dos telões do banco. Imagem que não carrega (404: time ou imagem excluídos antes da releitura) sai do ciclo; nenhuma de pé → telão some (sem quadro escuro). **Remover telão** limpa a key.

Troca: servidor já reescreve os telões de todos os edifícios da conta na mesma transação do `PUT /club/me`, com a mesma regra de posição; `handleClubChosen` só acompanha no estado local (edifícios próprios) e regrava o mesmo valor.

`BuildingManageDialog` busca o time ao montar (junto com o chunk do personalizador): `useMyClub` no próprio edifício, `getDonationClub` para admin em edifício alheio. Passa `club` + `onChangeClub` + `initialCategory` (Telão pela recompensa). Personalizador lê o catálogo (`useClubCatalog`, só com time).

## Servidor

- `PUT /donation/:id/customization` aceita `screenSide`, `screenImages` e `screenLabel` (`none`/`name`/`nickname`) (opcionais; até 4 keys `"<time>/<n>"`, sem repetir). Key de outro time que não o do dono, imagem que não existe mais no catálogo, ou dono sem time → `400 "Imagem do telão indisponível."`. Lê o time do dono com `FOR SHARE`: troca concorrente espera a gravação.
- `PUT /club/me` (escolha ou troca) leva `customization->'screenImages'` dos edifícios do usuário para a mesma posição do time novo, na mesma transação. Evento desligado `403`; time inativo/sem imagem `400`.
- Admin remove imagem ou exclui time (`/admin/club-event`) → chave sai de todo telão na mesma transação.
- `GET /donation/customizations` devolve os campos como gravados. Dado antigo sem os campos = sem telão, sem faixa.
- `GET /club/donation/:id` → `{ data: { club } }`: time do dono (dono ou admin; resto `404`).
- Detalhe no vault do back: `doc/modulos/club/club.md` e `doc/modulos/personalizacoes/personalizacoes.md`.

## Peças

| Arquivo | Papel |
|---|---|
| API `GET /club/catalog` | evento ligado + times com imagem (`slug`, `name`, `nickname`, `isActive`, `thumbUrl`, `images: { key, url }`). Cache 60 s |
| API `GET /club/images/:slug/:n[/thumb]` | 256 px / 96 px; cache 5 min + ETag. Antes: `public/clubes` do front (saiu; 66 × 3 viraram seed `0034` no back) |
| `src/lib/clubs.ts` | `Club` = item do catálogo; `findClub`, `clubImages`, `searchClubs` (só ativos, nome ou apelido, sem acento e `th` = `t`: "atletico" acha Athletico; prefixo de palavra antes de trecho), `remapScreenImages` (troca por posição). Só nos chunks lazy |
| `src/components/hooks/useClubCatalog.ts` | catálogo 1× por carregamento, compartilhado (modal + telão), só quando um deles monta; ordena pt-BR; falha → próxima montagem tenta de novo; `enabled` false não busca; `refresh` relê sem cache HTTP (servidor recusou) |
| `src/scene/textures/screenImageManifest.ts` | key `"<slug>/<n>"` → `/api/club/images/<slug>/<n>`; formato fechado, sem catálogo. Ver [[scene-textures#Imagens do telão]] |
| `src/api/club/club.routes.ts` | `getClubCatalog` (`fresh` fura o cache com `?at=`), `getMyClub` (`GET /club/me`), `chooseClub` (`PUT /club/me`), `getDonationClub` (`GET /club/donation/:id`, admin em edifício alheio) |
| `src/components/hooks/useMyClub.ts` | estado compartilhado por conta: 1 pedido por carregamento, só quando modal ou editor monta. Escolha atualiza telão aberto. `since`: só vale dado que chegou depois (modal relê ao abrir) |
| `src/components/club/ClubEventDialog.tsx` | modal (lazy): login com a recompensa, carregando, erro, encerrado (403), lista, oferta, troca, já é seu time, conquista. `startPicking` (Trocar time) não mexe na escolha guardada. Prop `gate` (etapa obrigatória da conta antes de escolher) = reaceite dos termos. `reward` (`ClubReward`, tipo em `lib/clubs.ts`) = exemplo + destino da conquista e do "já é seu time", decididos pelo editor |
| `src/lib/clubPending.ts` | escolha do visitante: `readPendingClub` / `savePendingClub` / `clearPendingClub`, validade `PENDING_CLUB_TTL_MS`. Fora dos chunks lazy (AuthMenu lê) |
| `SplitDialogContent` (`IntroVideoDialog.tsx`) | moldura em duas metades do vídeo de apresentação, reaproveitada no login do evento (recompensa à esquerda) |
| `src/components/club/MyClubImages.tsx` | seção **Seu time: X** na aba Personalizações do `GameMenu` (lazy; `useMyClub` + catálogo só com time) + botão de destino (fecha o menu → `clubReward.onUse`) |
| `CitySceneEditor` | `clubEvent` (lê `?time`; `pick` = abrir na lista), `closeClubEvent` (limpa URL), `openClubList` (Trocar time), `claimClub` (resgate = abre como link), `handleClubChosen` (migra telões), `clubReward` (alvo + rótulo + `onUse`), `openBuildingScreen` (editor no Telão), `contributeForScreen` (contribuição vinda da recompensa) |
| `AuthMenu` | monta o modal com `AuthPanel` da indicação e o `TermsPanel` como `gate`; segura indicação/conquistas/onboarding/reaceite; repassa `clubReward` ao modal e ao `GameMenu`; lê a escolha guardada 1× por login (na renderização; Trocar time aberto não conta, escolha que sumiu zera) e chama `onClubClaim` com a tela livre; `TermsDialog` espera o resgate |

## Desempenho

- Boot da cidade: zero bytes e zero pedido do evento. Sem `?time` nem escolha guardada com sessão, modal nem baixa. Escolha guardada: 1 leitura de `localStorage` por login (relida a cada render só enquanto o resgate espera a tela livre).
- Modal: chunk próprio + catálogo (~23 KB JSON, cache 60 s) + `GET /club/me` a cada abertura + imagens do time (~35 KB). Lista: miniaturas `loading="lazy"` (~3 KB cada). Conquista/já é seu time: chunk do `BuildingPreview` (mesmo do personalizador) + texturas da fachada; 2º contexto WebGL só enquanto a tela está aberta (dispose + `forceContextLoss` ao sair).
- Telão: `GET /club/me` + catálogo só ao abrir o editor. Cena resolve URL pela key (sem catálogo no chunk da cena).
- Menu da conta: aba Personalizações baixa `MyClubImages` (chunk próprio) + `GET /club/me`; catálogo só se tiver time.
- Imagens pela API (rate limit global por IP, como o holograma): cena sem `?v=` (≤5 min pra ver troca), modais/painel com `?v=` (na hora). 304 por ETag.

## Time novo

Painel `/dale/times` → **Adicionar time** (nome + link) → **Adicionar imagem** (1ª = capa). Sem deploy. Ver [[evento-times-admin]].

## Verificação

- `node scripts/check-club-event.mjs` — contrato com o back (slug, key do telão, teto de imagens), key → URL, catálogo (busca só ativos, troca por posição), escolha guardada (validade, corrompida, storage bloqueado) e todos os estados do modal real (catálogo carregando/erro, evento desligado, encerrado 403, time que saiu 400, time inativo, visitante desktop/mobile, login no modal, resgate com Sim, Trocar time sem mexer na escolha, todos os cenários de [[#Recompensa do visitante]]), `useMyClub` relendo ao abrir o modal sem apagar o telão, conquista e já é seu time com cada destino (rótulo, texto, Agora não, `onUse` 1×, props do exemplo, grade sem WebGL); sem servidor/navegador.
- `node scripts/check-building-customizer.mjs` — aba Telão pelo catálogo (antes do catálogo, time com 6 imagens, time inativo, evento desligado sem Trocar time); `initialCategory` abre no Telão sem deslizar (catálogos em qualquer ordem, uma vez só); prévia parada (`still`).
- `node scripts/check-building-management.mjs` — `openBuildingScreen` (Telão, sem Meus edifícios, câmera no lado do telão, rebuild com `facing`), Concluir volta ao card, contribuição da recompensa → **Montar telão** (`viewLabel`) → Telão, fechar desliga, troca de conta zera.
- `node scripts/check-led-screen-ui.mjs` (dev server + API + Chrome; `MOBILE=1`, `SHOTS=pasta`) — evento inteiro no app: oferta do visitante, lista, escolha guardada, login com a recompensa, termos dentro do evento, resgate sozinho, conquista sem edifício (exemplo, **Erguer edifício**, **Agora não**), onboarding depois; fecha como visitante e entra pelo topo (reaceite no evento, resgate pede o Sim) → Erguer edifício → Pix simulado → **Montar telão** → editor no Telão do edifício novo → Concluir volta ao card → onboarding só então; telão (ordem, lado, apelido na faixa, PUT), Trocar time por cima do editor (atual → novo) → **Voltar ao telão**; link do próprio time → já é seu time → Montar telão no edifício próprio; aba Personalizações do menu → Montar telão; admin em edifício alheio com o time do dono (sem troca, sem `/club/me`); evento desligado. Conta, termos, posse, Pix, PUT/releitura da aparência, catálogo e imagens simulados por interceptação (`scripts/fixtures/telao.webp`; edifício novo só no navegador): não cria conta, não gera Pix, não grava no banco nem manda e-mail.
- `node scripts/check-admin-clubs-ui.mjs` — painel ([[evento-times-admin#Verificação]]).

## Antes de divulgar

> [!warning] Licença
> Imagens são escudos, mascotes e estádios de clubes reais, servidos pelo Cidoe. Risco de marca/direito autoral alto sem licença (Lei Geral do Esporte arts. 168–170, LPI, LDA). Termos sem cláusula de marcas de terceiros. Decisão do dono antes de publicar.
