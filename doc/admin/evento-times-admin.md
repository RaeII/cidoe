---
title: Administração do evento dos times
tags:
  - admin
  - evento
  - telao
aliases:
  - evento-times-admin
  - Admin times
---

# Administração do evento dos times

Menu **Evento dos times** → `/dale/times`. Página `src/pages/admin/Clubs.tsx`; sessão do painel, `RequireAdmin`. Shell igual [[ongs]]: `SidebarProvider`, `AppSidebar`, cabeçalho, cards, `MobileNav`. Entrada única em `src/lib/nav.ts` (celular: drawer "Menu"). Evento em si: [[evento-times]]. Back: `admin/club-event` (`cidoa-back/doc/modulos/club/club.md#Painel (admin)`).

## Card Evento

- Switch **Ligado/Desligado** → `PUT /admin/club-event`. Desligado: link `?time=` não abre (modal fecha sem aparecer e limpa a URL), ninguém escolhe/troca (`403` no back), **Trocar time** some do telão. Quem já tem time mantém as imagens.
- Números: **Participantes** (com time), **Trocas usadas**, **Na lista** (ativo **e** com imagem = o que o público vê). Celular: uma linha por número.
- **Copiar link da lista**: `<origem>/?time=` (sem time → lista). Origem = `window.location.origin` da aba: local copia link local, produção copia `https://cidoe.com.br`.
- Resultado dos interruptores, exclusão e edição (sucesso e erro) em toast: lista rolada não esconde. Erro deixa o interruptor como estava.
- Público vê a mudança em até 3 min (cache do catálogo); quem grava antes recebe a resposta do servidor ([[evento-times#Fluxo|tela de encerrado / catálogo relido]]).

## Card Times

- Todos os times (inativos e sem imagem inclusive), ordem alfabética pt-BR. Busca instantânea por nome ou slug (sem acento).
- Linha: miniatura da 1ª imagem, nome, `slug · N torcedores · N imagens`, badges **Ativo/Inativo** + **Sem imagem** (fora do público). Switch ativa/desativa na hora. Ícones: copiar link (`<origem>/?time=<slug>`, origem da aba; só time ativo com imagem — link de outro cai na lista), editar, excluir.
- **Excluir**: confirmação com nome e torcedores ("N torcedores ficam sem time"). Back limpa telões na transação; torcedor volta a escolher com troca zerada. Recarrega números.
- Desativar × excluir: desativar só tira da lista/link (quem torce mantém, imagens seguem públicas no telão). Tirar imagem do ar = remover imagem ou excluir time.

## Abas Times | Torcedores

Abaixo do card Evento, Radix `Tabs` com utilitário `tab` (`TAB` no arquivo). **Times** = card Times abaixo. **Torcedores** = componente `Fans` (mesmo arquivo); monta ao abrir a aba, então sempre busca fresco.

## Aba Torcedores

- Lista quem tem time → `GET /admin/club-event/fans` (`listClubFans`), escolha/troca mais recente primeiro, 30 por página (Anterior/Próxima + `página/total`). Busca (Enter ou **Buscar**) casa nome, username, e-mail ou time.
- Linha: nome (sem nome → `@username`), `@username · e-mail` em mono, badge do time + **Trocou** (troca usada).
- Lixeira → confirmação "Tirar o time de <pessoa> (<time>)?" → **Remover time** → `DELETE /admin/club-event/fans/:id` (`removeUserClub`). Feito para teste: refazer a 1ª escolha.
- Back, em transação: apaga a linha de `user_club` (troca zerada, volta a escolher do zero) e esvazia `screenImages` de todos os edifícios da pessoa (sem time nenhuma chave vale). Já sem time → `404`.
- Sucesso: "<pessoa> está sem time.", lista e números do evento recarregam (último da página recua uma). Usuário logado vê o efeito ao recarregar o app.

## Editor de time (dialog)

- **Adicionar time**: nome + apelido (opcional, até 30; vazio = sem) + link (`?time=` + slug, sugerido do nome sem acento até editar; formato `^[a-z0-9]+(-[a-z0-9]+)*$`; **não muda depois**) + ativo. Salvar cria e o dialog vira edição (imagens só com time criado).
- **Editar**: nome, apelido (apagar = remove; telões com apelido passam a mostrar o nome) e ativo (Salvar fecha). Link na descrição + **Copiar link** (só ativo com imagem).
- **Imagens** (`N/12`): grade 3 colunas, 1ª com selo **Capa** (miniatura da lista do modal). Cada ação grava na hora:
  - **Adicionar imagem**: aceita várias, enviadas uma por vez na ordem; para no primeiro erro. Desabilita em 12.
  - **Trocar**: mesmo número → telões que usam a imagem mostram a nova (cena em ≤5 min, cache da API; painel/modais na hora pelo `?v=`).
  - **Remover**: lixeira → confirmação inline (**Remover**/**Cancelar**). Sai de todos os telões. Números não renumeram: capa passa para a primeira que sobrou. Última imagem de time com torcedor: API recusa (`409`, mensagem na tela) — time sem imagem sai do catálogo e torcedor pareceria sem time. Trocar a imagem ou excluir o time.
- Arquivo: JPG, PNG ou WebP até 10 MB, até 5000 px. `encodeClubImage` (`src/lib/image.ts`): recorte central quadrado (telão estica em 128×128 LEDs) → 256 px + miniatura 96 px, WebP pelo canvas (navegador sem encoder WebP manda PNG). Sem dependência de imagem no back; back confere assinatura × tipo e teto (300 KB / 60 KB).
- Busy: fieldset desabilitado, sem fechar durante gravação.

## API

`src/api/admin/admin.routes.ts`: `getClubEvent`, `setClubEventActive`, `createClub`, `updateClub`, `deleteClub`, `listClubFans`, `removeUserClub`, `addClubImage`, `replaceClubImage`, `deleteClubImage` → `/admin/club-event`. Tipos `AdminClub`, `AdminClubImage`, `AdminClubFan`, `ClubFanPage`, `ClubEventOverview`, `CreateClubInput`, `ClubImageInput` em `admin.types.ts`. Mutação devolve o time atualizado → lista atualiza sem recarregar.

Cópia: `copyText` (`src/lib/clipboard.ts`, também no `SharePanel`): Clipboard API, fallback textarea (HTTP em IP da rede local).

> [!important] Migrations antes do backend
> `0033_club_catalog.sql` + `0034_club_images.sql` no `cidoa-back` antes de subir backend e front. Front novo não tem mais `public/clubes`: imagens vêm da API.

## Verificação

`node scripts/check-admin-clubs-ui.mjs` (dev server + Chrome; API do painel simulada com as regras do back; `MOBILE=1`, `SHOTS=pasta`): números, menu, liga/desliga, erro do interruptor em toast, busca, copiar link (área de transferência real; some em time inativo), ativar/desativar, criar com slug sugerido e slug inválido, várias imagens (PNG 600×300 sai 256×256 + 96×96 WebP), trocar, remover com confirmação, arquivo falso barrado no navegador, apelido (aparado, editado, removido), renomear, excluir com aviso de torcedores, aba Torcedores (lista, selo Trocou, busca, cancelar, remover, números recarregados), sem rolagem lateral, console limpo. `node scripts/check-club-event.mjs` confere slug, key do telão e teto de imagens iguais ao back.
