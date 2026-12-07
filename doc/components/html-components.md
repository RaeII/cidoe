---
title: HTML Components
tags:
  - cidoe
  - react
  - ui
  - componentes
aliases:
  - Painel Lateral
  - Componentes React
---

# HTML Components

Componentes React DOM do painel lateral do Cidoe.

> [!info] O que é "HTML" aqui
> Componentes que renderizam tags como `div`, `section`, `input`, `select` e `label`. Não são arquivos HTML estáticos — são componentes React puros de interface.

## Objetivo da Camada

A pasta `src/components/html` organiza todo o painel lateral sem misturar interface com lógica Three.js.

Esses componentes:
- mostram controles para o usuário
- recebem dados via `props`
- chamam callbacks quando o usuário altera valores
- **não** criam objetos Three.js
- **não** conhecem `scene`, `camera` ou `renderer`

## Carregamento inicial (casca)

Meta: 1º paint útil antes do bundle; Three.js não atrasa FCP/LCP. Lighthouse mobile local: FCP 3,0–3,4 s → 1,5 s; LCP 4,1–4,4 s → 2,0 s.

Primeira viewport = loading da cena; sai com **tudo** carregado. Menu público, apresentação e imagens informativas disponíveis na seção HTML abaixo da cena, sem esperar API/WebGL; imagens usam lazy loading nativo. A primeira renderização do React hidrata o HTML do build; [[seo]]. Sem pôster da cidade.

1. **`index.html`** — `#root` traz só `#scene-loading` vazio (papel `pattern-paws`): casca do dev até o React montar. Build troca o miolo pelo HTML pré-renderizado ([[#InitialLoading.tsx|InitialLoading]] + apresentação), então produção pinta a entrada já no 1º paint. Script inline remove fora de `/`.
2. **`AppContent` (`App.tsx`)** — compartilhado com o build (`renderToString` + `StaticRouter`), incluindo limites de `Suspense` e IDs. `SceneFallback` mantém loading + `DonationInfoSection` completos durante o download do editor. Documentos públicos usam imports diretos para corresponder ao HTML inicial. `main.tsx` usa `hydrateRoot` em produção com HTML; dev e casca vazia do admin usam `createRoot`.
3. **`afterPaint()`** (`App.tsx`) — duplo rAF (aba oculta resolve na hora). Após a hidratação, `clientReady` monta sessão da cena, `CookieNotice` e `Toaster`; só então o editor lazy começa a baixar. Store do toast preserva notificações anteriores ao mount.
4. **`CitySceneEditor`** — `<InitialLoading progress error onRetry />` logo após o canvas. `booted` liga **uma vez** (marca `cidoe:cidade-pronta`): `loadState` pronto + `donationsApplied` + catálogo resolvido (pool de texturas; `setDonations` também espera o catálogo — pool definido antes, sem 2º rebuild) + `sceneReady` ([[scene-runtime#Desempenho (TBT e celular)]]: HDRI, shaders, fila de customização e nenhuma textura baixando). Lê `sceneReadyRef` (atualizado síncrono no `onStatsChange`), não o state: catálogo que chega troca o pool no effect do canvas, que roda antes e já derruba `sceneReady` — state ainda teria o `true` velho. `progress`: download do snapshot 0–70% (20% sem total), aplicando 75%, esperando catálogo/cena 90%, `booted` 100% → fim (0,45 s) → papel em blocos (~0,8 s, já sem bloquear clique) → desmonta.
5. **Até `booted`** não montam: placa da marca, `AuthMenu`, `ContributeDialog` e seta/engrenagem. `DonationInfoSection` mantém texto, links, logo e foto desde o início; sem prop `mediaReady`. Fotos e avatares usam `loading="lazy"`. Sem onboarding sobre o loading.

> [!note] Custo
> Medição anterior, com 6 fachadas adicionais (~11 MB; headless, ~5 Mbps sem cache): última textura 11,24 s → loading sai 11,28 s. A política atual usa lazy loading nativo nas imagens públicas; tempo de download e métricas de campo precisam de nova medição. Sem WebGL: hook marca `sceneReady`, loading sai normal.

> [!warning] LCP
> LCP mobile = nome/frase do loading (já no HTML; nome entra em 0,42 s por CSS, sem esperar JS). Logo: `index.js` enxuto, nada pesado antes do paint, preload só da Manrope latin.

- **Fontes** self-hosted — [[desingn-system-index#Tipografia]].
- **GIS** sob demanda — [[area-admin]] (`AuthDialog`).
- **nginx** (`docker/nginx.conf`) — `^~ /assets/`: `Cache-Control: public, max-age=31536000, immutable` (sem `always`: 404 de chunk não fica em cache). Arquivos de `public/` (webp/jpg/png/svg/woff2/ico): `expires 30d`. HTML: `no-cache`. gzip nível 6, ≥ 1 KB, + `text/plain`, `text/javascript`, `application/manifest+json`. `/healthz` intacto. Cabeçalhos de segurança: [[seo#Borda HTTP (nginx)]].

## Componentes Principais

### `CookieNotice.tsx`

Mesmo aviso da `beta`, montado globalmente após hidratação. Sem modal nem bloqueio de navegação. **Recusar** salva `denied`; **Aceitar** salva `granted` em `cidoe:analytics-consent`. Escolha válida fecha aviso e persiste; storage bloqueado mantém escolha só na visita. `/privacidade#cookies` permite reabrir preferências e desativar análise. Aceite independente dos termos de cadastro.

`src/lib/analytics.ts`: tag `G-GEHP0ENSCR` só em produção e após aceite; inicialização em `src/main.tsx`. Revogação na mesma aba ou via evento `storage` desativa coleta. Sem duplicar script; `?ref=` removido da URL enviada. `/dale` (painel) nunca carrega nem envia GA: `applyAnalyticsConsent` sai cedo pelo `pathname`. Checks: `node scripts/check-consent.mjs` e `node scripts/check-analytics.mjs`, sem servidor/navegador/rede. [[seo#Paridade entre beta e main]].

### Página Sobre (`About.tsx`)

`/sobre`: H1 **Sobre o Cidoe: apoio a ONGs de animais**. Apresentação explica projeto independente, autoria e representação visual das doações. Texto distingue plataforma das ONGs, responsáveis pelos próprios projetos e uso dos valores.

Edição `launch`: Pix pela Woovi direto à ONG, passos do botão **Contribuir**, conferência de valor/recebedor, comprovante bancário e link `/termos#contribuicoes`. Orienta conhecer canais oficiais da ONG; valores/prédios registrados não comprovam resgate, tratamento ou adoção. Sem prometer parceria, certificação ou resultado de impacto. Mesmo `About.tsx` nas duas branches. `IS_PRELAUNCH` preserva na `beta` os avisos de simulação local, personalização de qualquer edifício sem conta e catálogo liberado; passos de Pix aparecem só na `main`. Layout, autoria, contato e redes preservados. [[seo#Conteúdo da página Sobre]].

Mesmo componente no HTML pré-renderizado e no cliente. `npm run check:seo` valida paridade e destino do link de condições. Sem servidor/navegador.

### Menu público (`PublicPageNav.tsx`)

**Sobre**, **Termos**, **Privacidade**: palavras com links reais, alinhadas à direita no início da `DonationInfoSection`, abaixo da cena. `<a href>` simples; sem fundo, borda, sombra ou formato de botão. Só a seção HTML da home monta esse menu, inclusive no HTML pré-renderizado; canvas, loading e cabeçalhos de Sobre/Termos/Privacidade não montam. Sem dependência de Router, API ou WebGL.

- Alvo mínimo 44px, `touch-manipulation`, quebra de linha e espaçamento horizontal 24px. Primeiro toque já navega.
- Hover altera cor, sublinha e eleva 2px; clique/toque desloca 1px. Transição 150ms; movimento reduzido desativa animação. Foco visível global preservado.
- Menu segue fluxo normal do HTML, dentro do limite de 1240px. Marca e conta continuam no topo da cena (`top-4`). **Meus edifícios** oculta seção HTML junto das demais informações públicas.
- Links de retorno, rodapés e navegação lateral dos documentos preservados.
- Criador em `/sobre#israel-zeferino`: botões **LinkedIn** e **Instagram** com ícone e texto, nova aba anunciada no nome acessível, `rel="me noopener noreferrer"`. URLs em `CREATOR_SOCIAL_PROFILES` (`src/lib/seo.ts`), mesmas do `Person.sameAs`. LinkedIn extraído do compartilhamento para `ui/social-icons.tsx`; Instagram usa glifo Feather, sem dependência nova.
- Verificação: `npm run build && npm run check:seo`; menu emitido só na seção HTML da home, links sem formato de botão, destinos sociais e paridade com JSON-LD. Sem servidor/navegador.

### Teclado no mobile

`App.tsx` monta `useVisualViewport` uma vez. `visualViewport.resize`/`scroll` atualizam `--viewport-height`, `--viewport-top` e `--viewport-bottom` no `<html>`; cleanup remove listeners, frame pendente e variáveis. Sem API: fallback CSS. Zoom manual preserva layout.

`DialogContent`, `GameMenu` e `SheetContent` usam área visível para posição/altura; modais de contribuição, perfil e administração mantêm seus limites específicos e rolagem interna. `h-svh`/`min-h-svh` limitadas à altura visível; painel da cena usa altura do pai. Login admin ocupa essa altura com rolagem e alinhamento seguro quando conteúdo não cabe. `index.html`: `interactive-widget=resizes-content` nos navegadores compatíveis.

Contribuição: modal inteiro rola, incluindo cabeçalho, etapas e rodapé. Corpo sem `overflow-y-auto`/`overscroll-contain`: contêiner interno sem espaço de rolagem bloquearia gestos antes do modal. Sem corpo comprimido entre áreas fixas quando teclado abre. Sugestões de ONG/cidade limitadas à altura visível menos `6rem`, reservando espaço para input e margens. Navegação automática da ONG altera apenas `scrollTop` da lista, nunca dos ancestrais; filtro novo revela opção ativa mesmo quando índice continua em zero.

Só em toque (`pointer: coarse`) e só campo de digitação (`TEXT_ENTRY`: input de texto/número, `textarea`, `contenteditable`). Mouse, checkbox, radio, range, cor, file e botões nunca rolam — senão clique no painel da cena puxava `scrollRef` e painel até o campo. Foco ou clique no campo agenda `scrollIntoView` suave nativo (`behavior: smooth`) com alinhamento vertical `start`; preferência por movimento reduzido usa `instant`, sem animação. Alinhamento aplicado, mesmo quando campo já está visível ou focado. `scroll-margin-block: 12px` deixa pequena margem no topo do contêiner e espaço para sugestões abaixo. Resize reaplica alinhamento após abertura/fechamento do teclado, inclusive quando rolagem anterior ficou limitada pela altura do contêiner; rolagem manual e clique fora do campo não reposicionam o input. Check: `node scripts/check-mobile-keyboard.mjs`, sem servidor/navegador. Modal antigo validado via depuração USB no Android M2101K6G/Chrome 156. Modal novo (altura fixa, só palco rola) ainda sem validação em aparelho: check cobre altura presa a `--viewport-height` e palco `min-h-0 flex-1 overflow-y-auto`. Suavização coberta pelo check automatizado, sem nova depuração. iOS não validado.

### Placa da marca (`CitySceneEditor.tsx`)

Placa compacta `pixel pixel-thin bg-background`, sem bisel, canto superior esquerdo. `aside aria-label="Cidoe"`; logo oficial `public/logo.webp` 32px (`alt=""`) + conteúdo vêm de `referral/ReferralHud.tsx`. Logo + nome visíveis na 1ª tela pro visitante deslogado, sem rolar nem entrar = requisito da página inicial do login com Google ([[termos-e-privacidade]]).

- **Logado com próxima faixa** — `referral/ReferralHud.tsx`. Linha 1: ícone `Gift` verde + **Falta(m) apenas N indicação(ões)** (12px 600, `truncate` só como último recurso). Linha 2: `ReferralBar size="sm"` + `PixelGift` âmbar no fim (= presente a chegar). Largura segue o texto.
  - `ReferralBar` (exportada de `ReferralHud.tsx`, mesma no menu): incentivo, não contagem real. Até 3 blocos (`min(3, meta + 1)`), sempre 1+ aceso. Vazios = indicações que faltam, até 2. Meta 2 sem indicação → ■□□; meta 3 faltando 1 → ■■□; meta 4 faltando 2 → ■□□. Vazios sem cor (`bg-muted`, `highlightNext={false}`). Meta = próxima faixa da campanha (`nextChoice.referralMin`).
  - Admin: backend o exclui da campanha → prévia da 1ª faixa de `/admin/early-signups` (só se ativa) com 0 indicações.
- **Deslogado** — logo + **Cidoe** 14px 600.
- **Logado fora da campanha ou faixas esgotadas** — só logo, sem texto (contador some).

Placa e `AuthMenu` na mesma linha (`inset-x-4 top-4 z-30`, `justify-between`, gap 8px). Linha `pointer-events-none`: espaços vazios deixam passar gestos pra cena e pros filtros no centro.

Aba **Tela → Componente de indicação** controla `uiVisibility.referralHud`: oculta placa inteira, inclusive logo. Preferência local; padrão visível.

> [!note] Mobile (< `sm`)
> Altura 40px = botões. Com contador ou **Cidoe**, logo some; placa só com logo mantém logo. Cabeçalho `flex-wrap-reverse` + menu `ml-auto`: placa que não cabe ao lado dos botões desce para a linha de baixo, à esquerda. Menu logado: avatar sem nome (`sr-only`), gap 8px.

### `DonationInfoSection.tsx`

H1: **Cidoe: doação para ONGs em uma cidade 3D.** Subtítulos H2. Apresentação usa doação, ONG, cães e gatos e prédio em frases naturais; loading/erro usam doações. Sobre usa perguntas diretas sobre doação para ONG e personalização do prédio; nomes de comandos e avisos de simulação preservados. Corpo, links e imagens independem de `booted`; logo e foto já têm URL, dimensões e lazy loading no HTML inicial. Rodapé inclui `/sobre`; mesma apresentação renderizada no HTML estático, sem API ou valores de contas. `Photo` verifica imagens já carregadas ao montar, evitando espera permanente quando o evento de load ocorreu antes da hidratação. [[seo]].

Seção abaixo da cena pública = home do projeto. Composição do [[desingn-system-index|DS]]: menu de palavras à direita → hero display → `01 Doações na cidade` → `02 ONGs que recebem as doações` → rodapé. Fundo `bg-background pattern-paws` (pegadas do DS, 420px). Container `max-w-[1240px]`, `pt-8 pb-[120px]` (mobile `pt-6 pb-24`). Hero 48px abaixo do menu (mobile 32px). Cabeçalho de seção = `PixelPaw` + número mono verde + título 44px, gap 18px, conteúdo a 36px (`mt-9`). Espaço entre blocos: 128px (hero → 01), 112px (01 → 02), 120px (rodapé); mobile 80px em todos. Sem hairline: só espaço. Dados reais do mesmo `useDonations`; nenhum fetch extra ou ONG ilustrativa.

- Hero: kicker mono 13px com logo oficial `public/logo.webp` 48px antes (`loading="lazy"`, abaixo da dobra); título display (até 72px, `leading-[0.98]`, `max-w-[14ch]`); texto 22px `leading-normal` `muted-foreground`; gap 32px.
- Doações na cidade: placa `pixel bevel-edge bg-card` com total em display verde (Manrope); três placas contador (ícone pixel + número + `mono-label`). Soma em centavos, quantidade de edifícios, ONGs beneficiárias e cidades. Valores acompanham filtros da cena; teto de renderização vale só no canvas.
- Foto: `<Photo ratio="1/1">` ([[desingn-system-index#Moldura (5.3)|moldura do DS]], 3px, sem bisel) com `public/cat_dog.webp` e `public/cat_dog.jpeg` de reserva — JPG cópia idêntica da `video-2` (1024 × 947); 1:1 recorta só as laterais. `PixelDog` espia por cima (DS 6.6). Foto de banco: trocar por foto de ONG quando houver ([[desingn-system-index#Desvios conscientes]]).
- ONGs: no máximo **6 cards** [[#OngCard.tsx]] (design CardOng), por quantidade de edifícios apoiando; ONG do filtro (`filter.ongId`) primeiro, desempate pelo nome. Grade 1 coluna gap 10px; `md`+ 3 colunas, gap 16px linha × 18px coluna. `summary.ongStats` = `Map<id, contagem>`: só ordena, contagem não aparece. Sem barra de meta: API não expõe meta da ONG. Sem lista individual de edifícios.
- Perfil dos cards: cidade, bio, foto de `fetchOngs()` (`GET /ong`) + `ongProfile` — mesmo par do [[#Dados da ONG]]. Busca uma vez, só quando lista chega a ~1 tela de distância (`inView` do `motion`, `margin: "100% 0px"`); `root` = ancestral que rola (`scrollRoot`: home rola num `div`, não na janela; sem `root`, margem não vale). Falhou → só nome e logo do snapshot.
- Entrada dos cards: em sequência, fade + sobe 8px, 320ms, stagger 60ms, atraso 100ms, quando lista aparece (uma vez). Pré-renderizada: nada escondido antes do JS. Movimento reduzido → sem animação.
- Rodapé (DS): frase 28px `max-w-[24ch]` à esquerda; à direita, mono 12px `muted-foreground`: links **Termos de Uso** e **Política de Privacidade** + rótulo. Link da política na home = exigência do Google para o login ([[termos-e-privacidade]]). `<a href>` simples (não `Link`): seção renderiza sem Router no `check-donation-info`.
- Clique/toque/Enter no card → `onViewOng(id)` = `setProfileOngId` do editor: abre [[#OngProfileDialog.tsx]] daquela ONG (sem `initial`: busca `GET /ong/:id`). Não filtra, não rola. Esc → foco volta ao card; **Doar** → Contribuir. **Limpar filtros** reseta tudo.
- Loading = `BlockLoader`; erro + retry; estados vazios explícitos. Sem estimar percentual/repasse por ONG: snapshot só informa beneficiárias, não divisão dos valores.
- `CitySceneEditor`: mesma navegação da `video-2`. Setas usam `scrollTo` suave; botão **Voltar para a cena** fixo aparece após metade da viewport. Roda para baixo não tira usuário da cena; roda para cima no topo da seção retorna automaticamente. Painéis com scroll mantêm seu gesto; listeners removidos no unmount. Scrollbar oculta; runtime, API e autenticação preservados.
- Check: `node scripts/check-donation-info.mjs`; composição, foto, limite e cards de ONG (card abre perfil, não filtra nem rola; nome acessível termina em ", ver perfil"), totais, filtros e eventos reais de navegação, sem servidor/navegador. Cards no app de verdade: `node scripts/check-ong-cards-ui.mjs` ([[#OngCard.tsx]]).

### `OngCard.tsx`

Card de ONG da home (design **CardOng**, projeto "Cidoe Design System"). Props: `ong` (`OngProfile`, [[#Dados da ONG]]), `onView` (abre perfil da ONG). Só na [[#DonationInfoSection.tsx]]. Visual em [[desingn-system-index#Card da home (CardOng)]].

- `<button type="button">` inteiro = alvo, sem botão interno. Hover só com ponteiro (`hover:` do Tailwind v4); transição fundo/sombra 160ms; foco âmbar com offset 6px (`[--focus-offset:6px]`).
- Foto 48px (`Avatar` default, `loading="lazy"`) só com `thumb`; sem foto → sem quadrado, sem iniciais (≠ modal de contribuição). `AvatarImage` (Radix) só mostra imagem carregada; antes/falha: quadrado `muted`.
- Cidade e bio só se existirem; nome e bio cortam em 1 linha com reticências.
- Seta `PixelArrowRight`: hover/foco → `secondary-foreground` + anda 3px (`translate`). `prefers-reduced-motion` → parada.
- Sempre `bg-card`: sem marcação de ONG filtrada.
- Nome acessível = conteúdo + sr-only ", ver perfil".
- Check: `node scripts/check-ong-cards-ui.mjs` (Chrome headless, dev server + API, `GET /api/ong` simulado): desktop 3 colunas e celular 1 coluna, medidas/cores do design, hover, foco, clique/toque/Enter → perfil daquela ONG sem filtro nem rolagem, Esc → foco de volta ao card, busca só perto da tela, entrada animada, movimento reduzido.

---

### `BuildingHeightInput.tsx`

Overlay fixo no centro superior da página — é o input de doação de depuração, só admin (`isAdmin`); público não vê. Monta 3 sub-painéis empilhados, cada um liga/desliga independente via `visibility` (ver aba **tela** em [[#CityControlPanel.tsx]]):

1. **Doação individual** — `visibility.donationInput`
2. **Geração em lote** (mín/máx/qtd) — `visibility.bulkInput`
3. **Configuração de quadras** (bloco/rua/t·quadra/torres%/base%) — `visibility.blockLayoutInput`

**Responsabilidades:**
- Exibir input numérico para o valor da doação
- Ao clicar em "Doar" (ou pressionar Enter), chamar `onSubmit(value)`
- Suporte a `onBulkSubmit(values[])` para envio de múltiplas doações em lote. Editor sorteia formato uniforme entre `catalog.shapes` ativos por edifício (sem catálogo → `default`)
- Exibir inputs de layout de quadra: `bloco` (blockSize) e `rua` (streetWidth)
- Limpar o campo após cada envio bem-sucedido
- Esconder cada sub-painel conforme `visibility`
- Não conhece Three.js nem estado global

**Props:**
| Prop | Tipo | Descrição |
|---|---|---|
| `onSubmit` | `(value: number) => void` | Doação individual |
| `onBulkSubmit` | `(values: number[]) => void` | Lote de doações |
| `blockLayoutSettings` | `BlockLayoutSettings` | Tamanho de quadra e largura de rua |
| `onBlockLayoutChange` | `(s: BlockLayoutSettings) => void` | Atualiza layout em tempo real |
| `visibility` | `UIVisibilitySettings` | Quais sub-painéis mostrar (ver [[scene-types#UIVisibilitySettings]]) |

> [!note] Fluxo de doação
> Cada envio chama `canvasRef.addDonation(value)` em `CitySceneEditor`. O prédio de maior valor sempre ocupa o centro da quadra central.

---

### `BuildingLayoutCard.tsx`

Card flutuante no canto inferior esquerdo, só admin (`isAdmin`): público não vê, e o texto dele chegando tarde virava LCP de ~7 s no mobile. `CitySceneEditor` empilha card acima do log da câmera e dos controles de distância, sem sobreposição; card/log rolam em telas baixas, controles de distância ficam fixos no rodapé da coluna. Tira do painel os dois controles que mais se mexe ao compor a cidade: **modo de layout** e **quantos edifícios entram na cena**. Botão `×` no cabeçalho remove o card da tela (escreve `buildingLayoutCard: false`); aba **Tela** do painel devolve.

**Responsabilidades:**
- Par de botões que alterna `centerTallest` — **Por quadra** (`false`, padrão) = torres agrupadas nos slots centrais de cada quadra, menores embaralhados no meio; **Mais alto no centro** (`true`) = gradiente global, maior doação no centro exato e altura caindo pra borda. Quadras/ruas idênticas nos dois — ver [[scene-managers#Layout dos Prédios — 2 Modos]]
- Teto de edifícios na cena: input numérico + **aplicar** (ou Enter) + **tudo** (volta a `null` = sem teto)
- Rodapé conta `N de TOTAL doações` — total já é o pós-filtro do [[#DonationFilterBar.tsx]]
- Commit só no aplicar/Enter, nunca por tecla: cada mudança dispara replace-all na cena (`rebuildInstances` trava o frame ~0,5s com 100k)
- Sem estado global nem Three.js

**Props:**
| Prop | Tipo | Descrição |
|---|---|---|
| `settings` | `BlockLayoutSettings` | Só lê/escreve `centerTallest` |
| `onChange` | `(s: BlockLayoutSettings) => void` | Troca de modo |
| `visibleLimit` | `number \| null` | Teto atual, `null` = todos |
| `onVisibleLimitChange` | `(limit: number \| null) => void` | Novo teto |
| `total` | `number` | Doações disponíveis após o filtro |
| `onClose` | `() => void` | Remove o card da tela |

> [!note] Corte é por valor, não por ordem do dataset
> `CitySceneEditor` ordena por valor desc antes de cortar (`visibleDonations`), então o teto mantém as **maiores** doações. Lista completa passa direto, sem cópia nem sort.

---

### `InitialLoading.tsx`

Página de loading da cena, design `LoadingInicial` (canvas "Sistema de design para doação"). Cobre `#scene-loading`/`#city-scene` (`absolute inset-0 z-40`, papel `pattern-paws`); seção HTML abaixo segue rolável.

- **Entrada (CSS, `ld-*` em `src/index.css`)** — metades da logo sobem do chão (clip), cachorro encaixa com mola, gato chega por baixo e pula pro telhado (agacha/amortece), nome letra a letra, frase, barra; 3 edifícios do centro sobem em 8 degraus, janelas acendem e piscam. CSS e não `motion`: roda no HTML pré-renderizado antes do JS, sobrevive à hidratação e não põe `motion` no bundle inicial. Estilo base = estado final; keyframe só diz de onde parte.
- **3 montagens, uma entrada** — HTML → `SceneFallback` (casca) → editor. 1ª marca `introStart` (relógio do documento); seguintes alinham `startTime` de todas as animações CSS (`getAnimations({ subtree: true })`) — entrada continua de onde estava.
- **Barra** — 10 blocos (`pixel`, 14px): verde cheio, próximo âmbar piscando (0,9 s), resto `muted`; `%` mono conta. Aparece com a entrada (0,9 s) e segue o progresso real (≤ 250 %/s, só suaviza saltos), nunca volta. Antes: ≤ 40 %/s após 1,1 s + 1 s parado no fim = piso de ~4,6 s com a cidade pronta em ~1 s. Cada bloco cheio sobe 2 edifícios do skyline. Mensagem troca em 3/6/8/10 blocos ("Erguendo os edifícios…", "Acendendo as janelas…", "Chamando os bichos…", "Tudo pronto!").
- **Fim (100%)** — onda âmbar na barra, faíscas no telhado, gato comemora; 1 s depois conteúdo some e papel se desfaz em blocos (56–96px) a partir da logo, revelando a cena; `animationend` do último bloco desmonta.
- **Erro** — no lugar da mensagem: `ErrorMark` + "Falha ao carregar as doações" + motivo + **Tentar novamente** (`onRetry`).
- **Movimento reduzido** — sem entrada nem piscar (tudo no lugar), barra direta, fim 0,5 s, saída por fade 300 ms.
- Skyline gerado de tabela (`SKYLINE`: x, largura, topo, caixa/antena, janelas acesas) — mesmo desenho do design, verificado path a path. Logo de `LOGO_PATHS` (`ui/pixel-icon.tsx`). Hex só nos tons do skyline (`#C9D5C0`/`#BBC8B2`, sem token — arte de cena, como pelagem). Nome em `<p>`, não `h1` (h1 da home é da [[#DonationInfoSection.tsx|apresentação]]).
- Verificação: `node scripts/check-initial-loading.mjs` (Chrome headless + `vite preview`).

| Prop | Tipo | Descrição |
|---|---|---|
| `progress` | `number` | 0–100; 100 → fim e saída. Casca passa 0 |
| `error` | `string?` | Motivo; mostra erro + retry no lugar da mensagem |
| `onRetry` | `() => void`? | Refaz o fetch |

---

### `DonationLoadOverlay.tsx`

Card de carregamento dos **rebuilds por filtro**, depois do boot (loading inicial = [[#InitialLoading.tsx]]). Card sobre a cena visível ([[donation-api]]).

**Responsabilidades:**
- Placa central: `BlockLoader` (ou `BlockBar` quando há total) + progresso por bytes (`X-Snapshot-Bytes`) ou só MB carregados quando o header não vem (gzip zera `total` — ver [[donation-api#Gotcha: barra de progresso com gzip]])
- Estado de erro: mensagem + botão **"Tentar novamente"** (chama `retry` do `useDonations`)
- Fundo `pointer-events-none` — não bloqueia interação com a cena embaixo
- Mascara o **freeze do rebuild**: só some depois de `setDonations` aplicar (o `rebuildInstances` trava o frame; overlay cobre o congelamento). Na troca de filtro o editor derruba `donationsApplied`, espera duplo `requestAnimationFrame` (garante 1 paint do overlay; rAF simples dispara antes do paint) e só então chama `setDonations`

**Props:**
| Prop | Tipo | Descrição |
|---|---|---|
| `state` | `DonationsLoadState` | `loading` (bytes) / `ready` (count) / `error` (message) — ver [[donation-api#Estados de carga]] |
| `onRetry` | `() => void` | Refaz o fetch (estado de erro) |

---

### `DonationFilterBar.tsx`

Barra de filtros das doações. Presentacional — recebe listas e filtro, emite mudança. Filtragem real acontece no `useDonations` ([[donation-api#Filtro client-side]]).

Barra temporariamente oculta na tela principal: `SHOW_DONATION_FILTERS = false` em `CitySceneEditor.tsx`, inclusive com preferência antiga ligada. Componente, lógica e preferências preservados; reativar com `true`.

**Responsabilidades:**
- Selects em **cascata**: Região → UF → Cidade (região deriva da UF via `UF_REGION`, não vem do backend)
- Select de **ONG**
- Botão **Limpar** — reseta o filtro
- Sem estado próprio nem Three.js — só dispara `onChange`
- Quando reativada, montada após loading inicial **e** `uiVisibility.donationFilter` ligado (aba **Tela**)

**Props:**
| Prop | Tipo | Descrição |
|---|---|---|
| `cities` | `City[]` | Cidades presentes no dataset (para o select) |
| `ongs` | `Ong[]` | ONGs presentes no dataset |
| `filter` | `DonationFilter` | Filtro atual (`region`/`uf`/`cityId`/`ongId`) |
| `onChange` | `(filter: DonationFilter) => void` | `setFilter` do `useDonations` |

---

### `ContributeDialog.tsx`

`html/donate/`. Design **DoacaoReal**: ONG → Valor → Confirmação → Pix → Concluído. Mesma estrutura da beta (DoacaoSimulacao), para comparar arquivos: hook `useContribution` (estado, validação, navegação, cobrança, polling, retomada) + `OngStep`, `ValueStep`, `ConfirmStep`, `PayStep`, `DoneStep`. Main difere em `PayStep` (Pix real), CTA da confirmação, `DoneStep` (comprovante) e nota do recebedor. Arte em `DonationArt.tsx` (`QrReveal`, `BuildingRise` — [[desingn-system-index#5 · Ícones em pixel]]); dados da ONG: snapshot `ongs` + `fetchOngs()` via `ongProfile` ([[#Dados da ONG]]). Administração do edifício independente: [[#BuildingManageDialog.tsx]].

Gatilho **Contribuir** (`Button size="lg"`, `PixelBuilding`; `PixelTimer` com Pix pendente), centro do rodapé a 24px; mobile `left-4 right-20 bottom-4`, texto 14px — livra seta/engrenagem. `showTrigger` (padrão `true`) recebe `uiVisibility.contributeButton`: some só botão; modal e Pix seguem montados.

**Shell** — tamanho fixo (mobile até 420×760, desktop 920×640, limitado à tela); barra verde **Fazer uma contribuição** / **Contribuição concluída** + X, sem tag de teste; progresso de 4 etapas (desktop: nomes, concluídas clicáveis; mobile: blocos + "Etapa N de 4"); rodapé **Voltar** · erro · CTA. Troca de etapa com `motion` (sai ±16px, entra em cascata), foco no título; movimento reduzido = sem animação. X/Esc/clique fora no meio do fluxo → **Sair da contribuição?** (**Continuar contribuindo** / **Sair mesmo assim**); escolhas ficam guardadas.

```mermaid
flowchart LR
  P[Contribuir] --> O[1 ONG] --> V[2 Valor] --> C[3 Confirmação]
  C -- deslogado --> L[AuthDialog] --> C
  C -- createPixCharge --> Pay[4 Pix]
  Pay -- poll 3 s + visibilitychange --> S{status}
  S -- expired --> X[Gerar novo código] --> Pay
  S -- paid, aberto --> R[Pagamento recebido] --> D[5 Concluído]
  S -- paid, fechado --> T[toast Ver edifício]
  D -- Ver meu edifício --> Nav[Navegação na cidade]
  T --> Nav
```

**1 · ONG** — busca nome/cidade (`normalizeSearch`), cartões rádio (setas ↑↓). Cartão: logo (ou 1ª foto; sem imagem, iniciais), nome, cidade, bio em 2 linhas. Celular: cartão escolhido cresce (bio inteira, até 3 fotos, números, **Ver perfil**). Desktop: painel lateral (mosaico de 1–3 fotos, nome, bio, números) + **Ver perfil** + **Escolher esta ONG**. **Ver perfil** abre [[#OngProfileDialog.tsx]] ([[#Dados da ONG]]). Campo vazio some; sem selo.

**2 · Valor** — campo R$ com máscara de centavos (`formatMoneyInput`/`normalizeMoneyInput`, teto 99.999,99); sugestões R$ 10/25/50/100 só preenchem. Mínimo R$ 5. Com edifício próprio: **Novo edifício · Aumentar o meu**; **3 por conta** desabilita Novo (back valida, banco impede quarto). Novo → `CityCombobox` (não tocado = `user.city`); aumentar com 2+ → select. Erros juntos, foco + tremida no primeiro.

**3 · Confirmação** — ONG (logo ou iniciais, cidade), valor, edifício, Pix, links Termos/Privacidade. **Sem nota do recebedor**: `receiverName` só existe depois da cobrança, e recebedor real = "Cidoe", não a ONG. CTA **Gerar Pix de R$ N** → `createPixCharge`; deslogado **Entrar para continuar** → `onRequestLogin`. Erro no rodapé: 401 → "Sua sessão expirou. Entre de novo." + login; 400/503 → `message` do back (produção sem PSP: "Pagamento por Pix indisponível no momento."); resto → "Não foi possível gerar o Pix. Tente de novo.". Navegar limpa erro.

**4 · Pague com Pix** (`PayStep`)
- Título + cronômetro **Expira em m:ss** de `expiresAt`, a cada 1 s; `ambar-100` abaixo de 5 min. Em 0:00 espera servidor — relógio do cliente nunca marca expirado.
- Desktop: QR real (`<img>` data URL em `QrReveal`, `mix-blend-multiply`) + 3 passos (app → **Ler QR code** → confere recebedor `receiverName` e valor). Celular: passos de copia e cola; QR atrás de **Mostrar o QR code** / **Esconder o QR code** (remonta, revela de novo).
- **Pix Copia e Cola** só leitura (foco seleciona tudo) + **Copiar código** (`PixelCopy`) → **Copiado** (`PixelCheck`) por 2,6 s. Clipboard falhou → seleciona + "Selecione o código e copie.".
- Rodapé: `role="status"` **Aguardando pagamento** (5 blocos piscam âmbar) → **Pagamento recebido** (blocos verdes) ~1,1 s (reduzido 0,3 s) → Concluído. 3 falhas seguidas → "Sem conexão. Tentando novamente…" no lugar do status.
- Expirado (servidor): cronômetro **Expirado**, QR coberto "Código expirado", passos/código apagados e desabilitados, rodapé "O código expirou." + **Gerar novo código** (mesma contribuição, troca no lugar).
- **Voltar** (alterar contribuição) não descarta Pix nem para polling: etapas 1–3 mostram **Você tem um Pix pendente.** + **Voltar ao Pix** + "Ao gerar outro Pix, o código anterior será substituído." (back cancela a anterior).
- Sair no Pix: "O Pix de R$ N para {ONG} continua valendo por mais M min. Se você pagar depois, a contribuição é confirmada do mesmo jeito." (M de `expiresAt`). Fechar mantém Pix e polling.

**5 · Concluído** (`DoneStep`) — `BuildingRise` (placa = cidade) + **Obrigado, {primeiro nome}!** (sem nome: **Obrigado pela contribuição!**). Texto: contribuição de R$ N para {ONG} confirmada + "Seu edifício já está de pé em {cidade}." ou "O edifício cresceu.". **Comprovante da contribuição**: Para, Valor, Data e hora (quando a tela soube do pagamento — back só devolve `donationId`), Forma de pagamento Pix, ID da transação (`charge.id`). Sem "enviamos cópia por e-mail": back não envia. **Baixar comprovante** = `.txt` gerado no navegador (Blob) com as mesmas linhas → **Comprovante baixado**. **Fazer outra contribuição** zera. **Ver meu edifício** (rótulo = `viewLabel`) fecha sem pergunta e chama `onViewBuilding`. Fechar no Concluído zera (depois da saída).

**Estado** — `Draft` (`step`, escolhas, `owner`, `charge`, `expired`, `received`, `done`) vive em `useContribution`, chamado no topo do `ContributeDialog` — montado mesmo fechado, fora do `DialogContent`. `owner` = conta de cada escolha (`patch`); ≠ conta atual (outra conta ou sair) → recomeça, escolhas e Pix somem da tela; visitante que entra segue. Cobrança de outra sessão nunca reaproveitada.
- Polling 3 s só com Pix pendente; aba oculta não consulta; `visibilitychange` consulta ao voltar; 1 requisição por vez. `handleStatus` ignora outra cobrança e tudo depois do pago → `onPaid` **uma vez**.
- Pago com modal aberto → `received` → Concluído. Fechado, ou fechado durante "Pagamento recebido" → zera + toast **Pagamento confirmado.** com **Ver edifício**.
- Retomada: `userId` muda → `getPendingCharge`. Fluxo intocado abre no Pix (preenche ONG/valor/edifício); fluxo começado (ex.: login na confirmação) só ganha o aviso. Nunca abre o modal sozinho.
- Pago: `CitySceneEditor` acrescenta `ongId` a `DonationRecord.ongIds` sem duplicar; filtro/card/menu reconhecem todas as ONGs do edifício. Com contribuição aberta, card e barra da seleção anterior ficam ocultos.

**Verificação** — `node scripts/check-contribution.mjs`: máscara/centavos; roda `handleStatus`/`close`/`requestClose` reais (outra cobrança ignorada, `expired`, `onPaid` uma vez aberto/fechado/fechando no recebido, toast, texto de saída); `patch`/`stale` reais na troca de conta antes do Pix; polling e retomada só no hook; formatos `Draft`/`Done`; `initialOngId` real (abre no Valor, só na abertura; fora da lista ignora); `ongProfile` só snapshot + perfil público (sem API: só nome; sem razão social/CNPJ/selo); copy sem teste/"Doar"/e-mail. Sem servidor/navegador.

| Prop | Tipo | Descrição |
|---|---|---|
| `open` / `onOpenChange` | `boolean` / `(open) => void` | Controlado pelo editor |
| `showTrigger` | `boolean?` | Botão **Contribuir**; padrão `true` |
| `ongs` | `readonly Ong[]` | Quais ONGs aparecem (snapshot); perfil vem de `fetchOngs()` ([[#Dados da ONG]]) |
| `buildings` | `readonly MyDonation[]` | Edifícios próprios: destinos para aumentar |
| `onRequestLogin` | `() => void` | Abre `AuthDialog` |
| `onPaid` | `(c, donationId) => void` | Uma vez por cobrança. Relê `/donation/me`, mescla edifício novo/maior ([[donation-api#Edifícios do usuário no login]]) |
| `onViewBuilding` | `(donationId) => void` | `handleOpenDonation(id, false)`: foca o prédio na navegação de Meus edifícios, sem abrir card |
| `viewLabel` | `string?` | Rótulo desse botão. Padrão **Ver meu edifício**; **Montar telão** na recompensa do time (editor troca `onViewBuilding` por `openBuildingScreen`: Telão do edifício novo) |
| `initialOngId` | `number \| null?` | Abrir já com essa ONG, direto no Valor; fora de `ongs` → ignora |

Copy sem "Doar"/"Construir"/"prédio": "contribuição/contribuir". Grafia **Pix**, nunca "PIX". Decisões de pagamento (login, validade, Pix pendente) — ver [[contribution-api]].

#### Dados da ONG

`ongs` (snapshot da cena: `id`, `name`, `profile_image`) decide quais ONGs existem; lista aparece na hora. Modal aberto → `useContribution` chama `fetchOngs()` (`src/api/ongApi.ts`, `GET /ong`) uma vez; sucesso guarda `PublicOng` por `id` e enriquece cada cartão via `ongProfile(ong, publicOng)` (`src/lib/ongProfile.ts`, idêntico ao da beta). Carregando, falha ou rota ausente (404) → cartão só com nome e logo, nada inventado; falha tenta de novo ao reabrir.

| Campo | Onde aparece | Origem | Sem dado |
|---|---|---|---|
| `name` | tudo | snapshot `ong.name` | — |
| `city` | lista, busca, Valor, Confirmação, card da home | `city` → "Cidade, UF" | linha some |
| `bio` | lista e Valor (2 linhas), cartão aberto (inteira), painel, card da home (1 linha) | `bio` (≤ 200) | linha some |
| `thumb` | lista, Valor, Confirmação, card da home | `profile_image` ?? `images[0].url`; antes da API, logo do snapshot | iniciais (`Avatar`; também se imagem falha); card da home: sem quadrado |
| `photos` | cartão aberto (grade de 3), mosaico do painel | `images`, até 3; `alt` "Foto N de {nome}" | grade some |
| `stats` | cartão aberto, painel | `rescued_animals` → "N animais resgatados"; `received` → "R$ N recebidos pelo Cidoe" | resgatados nulo some; recebidos 0 some (igual ao `OngProfileDialog`) |
| `bank` | não usado na main | — | recebedor = `PixCharge.receiverName` real ("Cidoe"), só no Pix |

Mosaico do painel: 1 foto ocupa tudo, 2 lado a lado, 3 = grande + duas. Sem razão social, CNPJ nem selo "ONG verificada" (nem no comprovante): cadastro não tem, decisão do dono.

**Ver perfil** (link) — painel (desktop, pé ao lado de **Escolher esta ONG**) e cartão aberto (celular, fim do `Slot`) abrem `OngProfileDialog` por cima, `initial` = `PublicOng` já carregado (sem ele, perfil busca sozinho). Contribuir pelo perfil → escolhe ONG, fecha perfil, segue para Valor. Cartão inteiro é rádio e `Slot` é `pointer-events-none`: só botão tem `pointer-events-auto`. Tab: rádio → **Ver perfil** → CTA.

**`initialOngId`** — abrir com id da lista (contribuir pelo perfil aberto do card do edifício) → ONG escolhida, direto no Valor (resto do `Draft` fica, inclusive Pix pendente: aviso **Voltar ao Pix** aparece). Fora da lista → ignora, abre normal. Detecta só a abertura (`open` false → true).

---

### `BuildingProfileForm.tsx`

`html/donate/`. **Imagem** (3:2, `resizeImage(file, 800)` → JPEG, descarta EXIF), **Nome do edifício** (≤ 40), **Descrição** (textarea ≤ 160 + contador). Tudo opcional, público para quem clicar no edifício.

- Imagem compacta no celular (112 px, moldura 2px), até 256 px no desktop (moldura 3px); botão = [[desingn-system-index#Estados (5.7)|imagem clicável]] (`raised press`, borda verde no hover); formatos/limite de 10 MB visíveis. Campos 48 px, textarea 3 linhas. Administração usa duas colunas no desktop: imagem + textos
- Carrega perfil atual antes de liberar campos — save substitui tudo, começar vazio apagaria o existente. Falha → "Não foi possível carregar." + Tentar de novo
- Só salva se mudou; trim, `""` → `null`
- `onSkip` opcional mostra **Agora não**; `onEditStateChange({ dirty, busy, ready, error })` informa diálogo sobre alterações, processamento e resultado. Loading/salvamento têm feedback; Enter não envia durante carregamento/processamento
- `BuildingProfileDialog` (mesmo arquivo): "Editar nome e imagem" aberto do [[#BuildingInfoModal.tsx]]; `donationId` null = fechado. `CitySceneEditor` só passa id com `canEdit(profileEditId)` (dono ou admin): sessão que cai fecha o diálogo
- `id` associa formulário ao botão externo; `showActions={false}` deixa rodapé com o chamador. Campos sempre abertos. `disabled` bloqueia campos/conclusão enquanto holograma está sendo lido. `BuildingProfileDialog` também separa conteúdo rolável e botão Salvar fixo no rodapé

---

### `BuildingCustomizer.tsx`

`components/customization/`. Menu reutilizável de aparência: recebe `catalog`, `customization`, `textureSettings`, `onChange(patch)` e `onBusyChange` opcional. Não cria cobranças nem consulta/persiste dados por conta própria; o chamador mantém o estado.

- Área limitada à altura da aba: no celular, prévia [[three-components#BuildingPreview.tsx|BuildingPreview]] fixa acima do inventário (`clamp(96px, 28cqh, 208px)`). A partir de `md`, duas colunas: prévia ocupa toda a coluna esquerda e inventário fica à direita. Apenas as opções rolam; edifício e categorias permanecem visíveis. Placeholder ocupa o mesmo espaço da prévia, sem salto de layout.
- Abas Radix com teclado e rolagem horizontal independente: **Formato, Cor, Fachada, Topo, LED, Letreiro, Holograma**. Categorias inativas/vazias somem. Título repetido da categoria fica apenas para leitores de tela.
- Celular (< `md`): painéis lado a lado em `scroll-snap` (`snap-mandatory` + `snap-always`) — deslizar troca uma categoria por vez; `onScroll` sincroniza aba ativa, toque na aba rola até o painel (`scroll-smooth` só com `motion-safe`) e aba ativa entra na vista da lista. Painéis com `forceMount` + `inert` fora da tela; só atual e vizinhas montam itens (miniaturas 3D não renderizam todas de uma vez). Painel usa `overscroll-y-contain`: `overscroll-contain` nos dois eixos bloqueia o deslize horizontal. Desktop esconde inativos (`md:data-[state=inactive]:hidden`).
- Cartões compactos em grade de 2–4 colunas, com `CustomizationImage` usado pelo [[passe-admin-ui|Passe do admin]] e nome. Miniaturas de 80/96 px com recorte no contêiner evitam sobreposição ao texto. Seleção = fundo verde + check e `aria-pressed`; sem repetir Disponível/Em uso em cada item. Bloqueados ficam desabilitados e mostram cadeado, **Bloqueado** e `formatUnlockCta` inteiro, inclusive regras AND/OR.
- Fachada oferece **Padrão** para herdar a global. Letreiro mantém texto de até 30 caracteres e 1–4 lados. Holograma mantém upload PNG/JPG/WebP/GIF de até 700 KB (prévia como logo do DS: moldura 3px, `p-2`, `object-contain`), remover, cor e opacidade; valida tipo/tamanho e cancela a leitura no unmount.
- **Telão** (fora do catálogo do backend; só com time do [[evento-times|evento dos times]] — props `club` + `onChangeClub` do `BuildingManageDialog`: time da conta no próprio edifício, time do dono quando admin edita edifício alheio; imagens do catálogo via `useClubCatalog`, só com time): imagens do time em grade de 3 (`aspect-square`, `bg-tinta`, `pixel-thin`) com toggle; selo verde = ordem de exibição; rótulo = nome do time + `N/máx` (máx = `min(4, imagens)`). Nada escolhido: "Escolha as imagens do telão."; com imagem: "Com mais de uma, o telão alterna nessa ordem.". **Nome** e **Lado** só com imagem escolhida. **Nome**: rádios Nenhum / nome do time / apelido (só se o time tem), mesmo estilo do Lado, texto longo trunca; `screenLabel` = `nickname` em time sem apelido aparece marcado como nome. Lado: 4 rádios nativos (Frente, Direita, Fundos, Esquerda) com cara de botão, foco por dentro. **Remover telão** com imagem salva; **Trocar time** (ghost) só enquanto troca livre e evento ligado — abre o modal do evento na lista. Troca migra os telões para a mesma posição do time novo (`handleClubChosen` + `remap` do modal). Escolher lado ou ligar o telão gira a câmera até ele (`focusOnDonation(id, lado)` no frame seguinte). `initialCategory` abre direto numa categoria (carrossel posicionado com `scrollTo` instantâneo, sem deslizar, uma vez, assim que ela existe: catálogos chegam depois). Servidor valida as keys pelo time do dono e pelo catálogo ([[evento-times#Servidor]]).
- Letreiro/holograma liberados abrem diretamente nos campos, sem cartão de introdução repetindo a categoria. Quando bloqueados, aviso compacto mantém cadeado, requisito completo e campos desabilitados. Teclado reduz a viewport do modal sem esconder prévia, categorias e conclusão.
- A aparência usa `CitySceneEditor.updateCustomization`: mesma atualização ao vivo e debounce de 500 ms do painel da cidade. Fechar/reabrir preserva as escolhas.
- `node scripts/check-building-customizer.mjs` verifica render React, categorias, requisitos, bloqueios, seleção e ciclo do canvas com GPU simulada; sem servidor/navegador.

---

### `ClubEventDialog.tsx`

Modal do [[evento-times|evento dos times]] (`src/components/club/`), lazy, montado pelo `AuthMenu` quando `clubEvent` existe (link `?time=`, **Trocar time** ou resgate da escolha do visitante, aberto como link: pede o Sim de novo). Estilo de conquista igual ao `RewardDialog`: faixa âmbar no topo, título centrado, imagens do time em grade de 3 colunas (`pixel-thin bg-tinta`), botão `reward`. Catálogo (`useClubCatalog`): carregando = nada na tela; evento desligado = fecha sem aparecer; erro = tentar de novo.

- Estados: carregando (`BlockLoader`; também durante a gravação sozinha do login no modal e enquanto relê o time da conta ao abrir), erro + **Tentar de novo**, encerrado (`403` com catálogo em cache: **Evento dos times encerrado** + **Fechar**), login com a recompensa (só visitante que já disse sim: desktop = `SplitDialogContent` do [[#IntroVideoDialog.tsx]] com `ClubReward` à esquerda em `bg-secondary` + faixa âmbar, `AuthPanel` à direita; mobile = `ClubReward` como título/descrição + **Entrar**, depois `AuthPanel` sozinho), reaceite dos termos (`gate` = `TermsPanel` do [[#TermsDialog.tsx]], antes de escolher ou gravar; **Sair** desloga), oferta sem time (visitante também; **Sim** do visitante guarda em `cidoe:club-pending` → [[evento-times#Recompensa do visitante]]) (**"<Time> é seu time?"** → **Sim, é meu time** / **Escolher outro time**), troca com time e troca livre (**Deseja trocar seu time?** + "Esta é sua única troca."; `ClubCard` **Seu time** apagado → seta → **Novo time** moldura verde; **Trocar para X** (principal) / **Manter Y** (fecha) / **Escolher outro time**), lista (busca sem acento, nome ou apelido, `th` = `t` + grade 2 colunas com escudo 40 px, atual marcado, **Voltar** só com destino), já tem time (**"<Time> já é seu time"** + exemplo + botão de destino verde; **Trocar time** se troca livre; fechar no X), conquista (**Você ganhou!**, confete, exemplo + botão de destino âmbar + **Agora não**). Exemplo e destino: prop `reward` → [[evento-times#Exemplo e destino da recompensa]].
- Foco inicial no próprio modal: busca da lista não abre teclado do celular sozinha. Lista rola dentro do modal (`--viewport-height` desconta teclado).
- Não fecha durante gravação (X, Esc, fora). Copy enxuta: regra da troca única só na confirmação da troca.
- Check: `scripts/check-club-event.mjs` (todos os estados) e `scripts/check-led-screen-ui.mjs` (app real).

### `BuildingInfoModal.tsx`

Card só-leitura do edifício clicado. Canto superior direito, sem dim: cena segue interativa. Visual herdado da branch `video-2`.

Na visualização dedicada de **Meus edifícios**, fechar o card (ou Esc) só esconde os detalhes e mantém a navegação/foco, com a interface geral oculta. O card começa fechado; **Ver como visitante** no rodapé o abre. Fora desse modo, clique em edifício abre informações e fechar limpa o foco.

Mostra valor (BRL), `Cidade · UF`, ONGs do edifício (`donation.ongIds`) — do snapshot público. Cada ONG = linha `<button>` (nome acessível "Ver perfil de {nome}", hover `bg-accent`, `focus-inset`): iniciais mono 10px (`initials` de `src/lib/utils.ts`, "Lar dos Bigodes" → LB) em placa `pixel-thin` com bisel `verde-700`, nome, seta ▸ → [[#OngProfileDialog.tsx]]. Card da main não tem barra de divisão nem valor por ONG (beta tem). Imagem (`<Photo ratio="3/2">`), nome e descrição vêm do perfil ([[contribution-api]], `fetchBuildingProfile` no clique; aparece quando chega). Rótulo **Seu edifício** quando dono; senão **Edifício**. Quem pode editar vê link **Adicionar/Editar nome e imagem** → [[#BuildingProfileForm.tsx|BuildingProfileDialog]]. Dono do prédio (e admin) vê **Administrar** → [[#BuildingManageDialog.tsx|BuildingManageDialog]]. Edifício alheio ou sem login: sem administração. Regra em [[donation-api#Quem pode editar]].

| Prop | Tipo | Descrição |
|---|---|---|
| `value` | `number` | Valor da doação |
| `ongs` | `{ id, name }[]` | ONGs do edifício (snapshot); vazio = sem linha |
| `onViewOng` | `(ongId) => void` | Linha da ONG: abre [[#OngProfileDialog.tsx]] |
| `place` | `string?` | `"Cidade · UF"` |
| `isOwn` | `boolean` | Doação da sessão atual |
| `onManage` | `() => void` opcional | Abre administração; ausente = só leitura |
| `profile` | `BuildingProfile \| null` opcional | Imagem, nome, descrição |
| `onEditProfile` | `() => void` opcional | Ausente = sem link de edição |
| `onClose` | `() => void` | Fecha e limpa o foco |

---

### `OngProfileDialog.tsx`

Perfil público da ONG. Design `PerfilONG` (só modal; moldura de apresentação fora). Arquivo idêntico ao da beta. Abre pela linha da ONG no [[#BuildingInfoModal.tsx]], pelo card de ONG da home ([[#OngCard.tsx]]) e pelo **Ver perfil** do [[#ContributeDialog.tsx]]. **Doar** = decisão do dono (exceção à [[desingn-system-index#Copy]]); quem abre decide o que faz.

- **Dados** — `fetchOng(id, signal)` (`src/api/ongApi.ts`, `GET /ong/:id`, tipo `PublicOng`). `initial` com mesmo `id` mostra na hora, sem buscar. Fechar/desmontar aborta. 404 → **Perfil indisponível.**; outro erro → `ErrorMark` + **Não deu para carregar o perfil.** + **Tentar de novo** (`Button` `link`, `role="alert"`). Estado zera em `onCloseAutoFocus` (depois da saída): cada abertura busca de novo. Busca abortada no meio do fade de saída do estado (lista do Contribuir chegou com `initial`, ou fechou) → miolo volta à opacidade pelo `animate` do motion (estilo direto era reescrito pelo valor do motion → perfil invisível). Conteúdo segue na tela durante saída (última ONG guardada).
- **Moldura** — `DialogContent` do DS (`pixel bevel-edge bevel-w-6`, overlay `bg-tinta/72`), `p-0 pb-1.5`, `overflow-hidden`, só corpo rola (`overscroll-contain`). Celular `w-[calc(100%-24px)] max-w-[400px]` × `min(640px, viewport − 48px)`; `md` 480px (até tela − 80px) × `min(640px, viewport − 80px)`. Viewport = `--viewport-height` ([[#Teclado no mobile]]). Tamanho fixo entre estados.
- **Fechar** — só X pixel 10×9 ×2, sem caixa (`DialogClose` `size-11`, canto, `focus-inset`, `aria-label="Fechar"`). Sobre capa ou esqueleto: contorno tinta + miolo papel (hover `verde-100`); sem capa: tinta (hover `primary`).

Ordem (campo vazio some):

1. Capa = `images[0]`, faixa 3:1, `object-[center_35%]`, régua tinta 3px embaixo, espera `bg-muted`. Sem fotos: sem capa, conteúdo começa com respiro.
2. Identidade — celular: logo sozinha na 1ª linha (sobe 24px na capa), [nome + meta | **Doar**] embaixo; `md`: [logo | nome + meta | **Doar**] numa linha (logo 72px sobe 28px). Logo = `profile_image` em placa `bg-card pixel pixel-thin` 64px, `p-1.5`, `object-contain`; sem logo → iniciais (`initials` de `src/lib/utils.ts`, mono 18px 600 `verde-700`, bisel 6px `verde-700`). Nome `h2` 18px 800 (`md` 20px). Meta mono 12px `muted-foreground`: `Curitiba/PR · desde 2011` (parte faltando sai; sem as duas, linha some).
3. **Doar** — `Button` default (40px), `aria-label="Doar para {nome}"` → `onDonate(id)`.
4. Bio 14px (`md` 15px) `muted-foreground`.
5. Números — grade de 3 colunas iguais; `strong` 18px 800 (`md` 20px) + rótulo 12px (`md` 13px). `{rescued_animals} animais resgatados` (some se nulo) · `R$ {received} recebidos pelo Cidoe` (`formatBRL`: centavos só quando há; some se 0). 3º número do design (**já resgatados**) removido pelo dono. Lista vazia some.
6. Fotos = `images.slice(1)`, `Photo` 1:1 `pixel-thin`, `loading="lazy"`, `alt="Foto N de {nome}"` (capa = Foto 1). Celular: faixa de 104px rolando para o lado (`snap-x snap-mandatory`), sangra até a borda, região `aria-label="Fotos de {nome}"` focável (rola pelo teclado); `md`: grade de 3, fora do Tab (não rola; `useIsMobile`).
7. Redes — Instagram, Facebook, TikTok (só preenchidas): texto 14px 700 `verde-700` sublinhado + seta pixel ↗, hover tinta; nova aba (`noopener noreferrer`), `aria-label="{Rede} de {nome}, abre em nova aba"`.

- **Carregando** — `Skeleton` (pulso; parado com movimento reduzido) no lugar de capa, logo, nome, meta, botão, 3 linhas e 3 números; `aria-busy`; leitor ouve "Carregando o perfil" (`role="status"`, `sr-only`).
- **Acessibilidade** — título de cada estado é `DialogTitle` (nome; `asChild` em "Carregando o perfil", frase de erro, indisponível): `aria-labelledby` segue estado atual. Classe do título de erro/indisponível (15px 700) vai no `DialogTitle`, não no filho: `Slot` só concatena e o `text-[26px]` do DS vencia. Abrir foca o próprio modal, não o X, sem contorno (`outline-none!`: `:focus-visible` global contornava o modal inteiro ao abrir pelo teclado). Esc e Tab preso: Radix. Foco de volta para quem abriu: componente guarda o elemento focado em `onOpenAutoFocus` e devolve em `onCloseAutoFocus` (Radix só devolve ao `DialogTrigger`, que não existe aqui); só se ele ainda existe e ninguém pegou o foco (**Doar** abre o Contribuir, que foca o título).
- **Animação** (`motion/react`) — modal sobe 16px em mola (0,4 s), véu em fade, itens `[data-in]` em cascata (60 ms). Troca de estado: atual some em 140 ms, novo entra em cascata, corpo volta ao topo. Opacidade do miolo volta a 1 pelo `animate` do motion, não por `style`: valor 0 do fade seria repintado no frame seguinte → perfil em branco quando a resposta chega rápido. Movimento reduzido: nada anima no modal (`motion-reduce:animate-none!`); só véu mantém fade curto do `DialogOverlay`.

| Prop | Tipo | Descrição |
|---|---|---|
| `ongId` | `number \| null` | ONG aberta; `null` = fechado |
| `initial` | `PublicOng?` | Já carregado (lista do Contribuir): mostra na hora, sem buscar |
| `onClose` | `() => void` | X, Esc, clique fora |
| `onDonate` | `(ongId) => void` | **Doar** |

Editor (`CitySceneEditor`): `profileOngId` abre pela linha do card do edifício e pelo card de ONG da home (sem `initial`). Card do edifício fica aberto por baixo do véu: fechar perfil devolve foco à linha da ONG, câmera segue no edifício. Home: fechar devolve foco ao card de ONG. **Doar** → fecha perfil, `contributeOngId` + `contributeOpen` (`initialOngId` → ONG escolhida, direto no Valor); card some com Contribuir aberto (regra já existente) e volta ao fechar. `contributeOngId` zera ao fechar Contribuir (`onOpenChange(false)`).

Fora do design: bisel 6px + overlay `bg-tinta/72` do DS (design: só borda + véu em `rgba`; mesmo desvio do modal de contribuição), breakpoint `md` 768px (design: 700px), **Doar** com sombra dura do `Button` (design: sem sombra), fotos com espera/falha do `Photo`, esqueleto com pulso do `Skeleton`. Desvios em [[desingn-system-index#Desvios conscientes]].

---

### `MyBuildingsNavigation.tsx`

Visualização dedicada sobre a cidade, sem painel/modal de navegação. **Meus edifícios** no `AuthMenu` foca diretamente o primeiro edifício (maior valor), ou refoca o próprio já selecionado. Conta sem edifícios recebe aviso para contribuir.

- **Topo esquerdo** — card compacto com cantos de 14 px, contorno fino e `bg-background`, sem borda pixel/bisel. Número/total e valor na mesma linha; localização logo abaixo. No mobile: margem de 16 px, valor de 14 px, demais textos de 11 px e padding de 12 × 8 px. Largura ajustada ao conteúdo e limitada para livrar o X; valores longos podem passar para outra linha. Desktop mantém alinhamento com a seta (`md:left-1/4`) e valor de 16 px. Altura limitada acima das setas, com rolagem interna se necessário. Exceção visual solicitada para aliviar o HUD, registrada em [[desingn-system-index#Desvios conscientes]].
- **Laterais** — botões de anterior/próximo flutuam na meia altura da cena, só com ícones e nomes acessíveis. Ciclo entre os próprios, independente de filtro/teto; com um só, setas desabilitadas.
- **Rodapé** — **Personalizar** (primário) e **Ver como visitante** (`outline`, ícone olho, "visitante" em segunda linha menor), botões com fundo do DS, sem painel ao redor. Personalizar abre [[#BuildingManageDialog.tsx]] direto na aba Aparência. Ver como visitante abre [[#BuildingInfoModal.tsx]] e troca o rodapé por **Voltar** (seta), que fecha o card; fechar qualquer um retorna à navegação. Apenas um desses contextos aparece por vez.
- **Interface geral** — `myBuildingsOpen` no `CitySceneEditor` oculta marca, menu da conta, indicação, contribuição, filtros, hover, controles/admin e seção abaixo da cidade; rolagem fica bloqueada. `AuthMenu` e `ContributeDialog` permanecem montados em wrappers `hidden` para preservar sessão e acompanhamento de Pix. Atalhos de ferramentas/ajuda não abrem painéis nesse modo.
- **X**, clique no chão ou Esc com os detalhes fechados limpa foco e restaura câmera e componentes da cidade. Clicar em outro edifício também encerra o modo dedicado e abre as informações dele com a interface geral visível. Trocar conta/logout encerra seleção e foco pendente. Arrastar continua controlando a câmera sem fechar o modo.
- `infoBuildingId` mantém o alvo e `showBuildingInfo` controla detalhes. `handleOpenDonation(id, false)` ativa o modo dedicado e revela/foca após rebuild. Durante a espera, **Localizando edifício…**, controles desabilitados e X disponível. Perfil só é buscado com detalhes abertos.
- `nav` sem Three.js, contador `aria-live="polite"`, áreas livres com `pointer-events-none` e botões de 48 px. `node scripts/check-building-management.mjs` verifica acesso direto, ciclo, estados vazio/único/pendente, ocultar/restaurar UI, personalização, rebuild, sessão e detalhes sem servidor/navegador.

---

### `GameMenu.tsx`

Menu do usuário logado, estilo menu de pausa do GTA V. Abre pelo botão avatar + nome do `AuthMenu` (canto superior direito). **Meus edifícios** na cena leva direto à [[#MyBuildingsNavigation.tsx|navegação na cidade]]. Deslogado não existe — `AuthMenu` mostra "Entrar". Substituiu dropdown antigo + `ProfileDialog`.

`AuthMenu.showMyBuildingsButton` e `showMenuButton` (opcionais, padrão `true`) recebem preferências independentes da aba **Tela**: **Botão Meus edifícios** e **Menu da conta**. Menu controla avatar + compartilhar; deslogado, controla grupo noite/apresentação/Entrar. Diálogos de conta, login, indicação e onboarding continuam montados; contribuição ainda pode solicitar login com menu oculto. Engrenagem admin continua acessível para restaurar opções.

- **Fundo** — `DialogOverlay` padrão (`bg-tinta/72`, sem blur), fade 500 ms: cena escurece ao abrir.
- **Visual** — placas de papel do HUD ([[desingn-system-index#Interface sobre a cidade]]): `pixel bevel-edge bg-background`, edifício em quadrado verde com `PixelBuilding`, progresso em `BlockBar`, âmbar só na recompensa de indicação.
- **Topo** — sem título visível (`DialogTitle` só `sr-only`); à direita switch sol/lua dia/noite (`NightToggle`, `onNightChange`) e, ao lado dele, placa com nome, `@username` mono (some no celular) e avatar 48 px ([[desingn-system-index#Avatares e logos (5.6)|DS]]).
- **Abas** — Radix `Tabs` (setas ←/→ navegam), abas do DS (utilitário `tab` + `menu-cursor`) com ícone. Primeiro acesso na aba Meus edifícios; avatar preserva aba escolhida. Perfil por último. Ativa = régua verde 4px + ▸. Celular: inativa mostra só ícone.
- **Conteúdo** — coluna centralizada com largura máxima (perfil `max-w-xl`, doações `max-w-2xl`, indicações `max-w-md`). Perfil e indicações centralizam também na vertical.
- **Rodapé** — só **Esc Voltar** à direita.
- **Tema** — Content leva classe `dark`: tokens shadcn escuros só dentro do menu.

| Aba | Conteúdo |
|---|---|
| Meus edifícios | Total doado + edifícios próprios numerados, maior valor 1º. **Ver na cidade** sempre disponível: fecha menu e chama `handleOpenDonation` (foco + [[#BuildingInfoModal.tsx\|card]]). Oculto por filtro/teto → limpa ambos e aguarda rebuild. Não cria cobrança. |
| Personalizações | Com time do evento: **Seu time: X** logo abaixo da barra (`club/MyClubImages.tsx`, lazy; imagens do telão em cartões `bg-tinta` + **Liberado**; fora da contagem "N de M"; sem time/carregando/erro = nada). Depois catálogo agrupado (formato, topo, LED, cor, textura, letreiro/holograma) com `isUnlocked`. Travado mostra requisito via `formatUnlockRequirement` ([[passe-formatacao]]). Seção do time tem botão de destino (**Montar telão** / **Erguer edifício**, `clubReward` do editor): fecha o menu e vai pro Telão. |
| Indicações | Topo: total indicado ("N pessoas indicadas", `referral_count`, número 3xl igual aba Meus edifícios); zero → some. Depois: "Faltam apenas N indicações para escolher sua recompensa" + `ReferralBar` (até 3 blocos, 1+ aceso de incentivo, ver placa acima). Meta = etapa disponível ou próxima de `rewards` ([[primeiros-inscritos]]); N = meta − `signupReferrals` (cadastros). Etapa alcançada → botão `reward` **Escolher minha recompensa** (fecha menu; `RewardDialog` abre). Depois: código (lg/sm:2xl, quebra linha se não cabe) + `SharePanel` inline (ícones 44px) (redes + copiar link, sem modal), quem indicou ([[referral]]). Some p/ admin. |
| Perfil | `ProfilePanel.tsx`: avatar 72 px (`size="lg"`) + nome + e-mail no topo; nome e username lado a lado (sm+); abaixo [[#ProfileDetailsFields.tsx\|Cidade + Como conheceu]], mesmo formulário e mesmo Salvar (`PUT /user/me`). `hasChanges` conta cidade, origem e texto de "Outro" (só com "Outro" escolhido). Salvar → toast. Canto inferior direito: **Sair** discreto (texto cinza, hover vermelho; fecha + `logout()`). |

| Prop | Tipo | Descrição |
|---|---|---|
| `open` / `onOpenChange` | `boolean` / `(open) => void` | Controlado pelo `AuthMenu` |
| `tab` / `onTabChange` | `string` / `(tab) => void` | Aba controlada pelo `AuthMenu`; inicial `donations` |
| `night` / `onNightChange` | `boolean` / `(night) => void` | Toggle dia/noite do topo |
| `donations` | `MyDonation[]` | `{ id, value, ongName?, place? }` |
| `catalog` | `CustomizationCatalog \| null` | Mesmo do `useCustomizationCatalog`; `null` = carregando |
| `onOpenDonation` | `(id) => void` | Foca edifício + abre card |
| `referralSummary` / `referralError` | | Vêm do `AuthMenu` |

`myDonations` montado no `CitySceneEditor`: `allDonations` (dataset sem filtro, do `useDonations`) ∩ `ownedDonationIds`. Lista não depende do filtro/teto da cena. `handleOpenDonation` mantém `pendingFocusRef` até edifício existir no rebuild; chegada atrasada após pagamento não perde seleção. Sair da navegação/fechar card alheio/trocar conta cancela foco pendente. Trocar conta (`user?.id` muda: logout, login, outra aba) também zera `profileEditId` e `infoProfile` e descarta edição de aparência ainda no debounce (`discardUnsavedEdits`): timer cancelado, nada sai com o cookie novo; mapa local e cena voltam ao que veio do banco (`savedCustomizations`, ou padrão sem registro). `AuthMenu.onBrowseMyBuildings` e a confirmação/toast de pagamento usam acesso direto; `onOpenDonation` mantém o card para seleção pela lista do menu.

---

### `IntroVideoDialog.tsx`

Vídeo de apresentação (`public/video-cidoe.mp4`, retrato 9:16) sob demanda em **Conheça o Cidoe** e, no desktop, junto ao login solicitado. Visitar a home ou entrar por indicação não abre vídeo/login automaticamente. `autoPlay muted loop playsInline`, sem `controls`, `aria-hidden`. Montado no `AuthMenu` (ramo deslogado), depois de `booted`.

- **Miniatura** — `poster="/video-cidoe-poster.jpg"`: JPEG público 720×1280, quadro real aos 14 s, copiado pelo Vite para `dist/`. URL estável e rastreável, aceita pelo Google como miniatura do vídeo. Ver [[seo#Vídeo de apresentação e miniatura]].
- **Mobile (< 768, `useIsMobile`)** — quase tela cheia (`100dvh − 1rem`), vídeo `object-cover`, botão **Acessar Cidoe** largura total embaixo. Clique fecha vídeo e retorna à cidade. Login (Entrar/contribuição) = `AuthDialog` sem vídeo. **Conheça o Cidoe** usa ícone Play com nome acessível no celular. Título `sr-only` "Cidoe".
- **Desktop** — vídeo à esquerda (altura `min(40rem, 100dvh − 4rem)`, 9:16), login à direita (`w-96`): `AuthPanel` do [[area-admin#Login público na cena (passwordless)|AuthDialog]], mesmo fluxo e mesma indicação. **Entrar**, contribuição e **Conheça o Cidoe** abrem este layout (`videoOpen = showIntro || (!isMobile && authOpen)`). Login concluído ou fechar → fecha vídeo e login.
- **X** próprio (`DialogClose` com `bg-background`: legível sobre o vídeo). Esc e clique fora também fecham. Fechar mantém código de indicação ([[referral#Captura e validação]]).
- **Quando abre** (`AuthMenu`) — `introOpen` começa em `false`; só o botão de apresentação altera para `true`. Código `?ref=` é preservado para quando o visitante abrir o login.
- **Armazenamento** — não lê nem grava `cidoe:intro-video-seen`; preferência obsoleta retirada da tabela da Política de Privacidade, sem apagar dados existentes do navegador.
- `AuthDialog` só no mobile, nunca junto do vídeo: `open={isMobile && authOpen && !showIntro}`.
- **Moldura** — `SplitDialogContent` (exportado daqui): `media` à esquerda + `panel` à direita no desktop; mobile `media` + `footer`. Reaproveitado no login do [[#ClubEventDialog.tsx|evento dos times]] (recompensa no lugar do vídeo). Altura de tela cheia no mobile é só do vídeo (`className`).

---

### `OnboardingDialog.tsx`

Perfil progressivo do 1º login: **Cidade** + **Como conheceu o Cidoe?**. Tudo opcional. Montado no `AuthMenu` (ramo logado).

- **Quando abre** — `user.onboarding_completed_at === null` e `blocked` falso. `AuthMenu` passa `blocked` = aceite dos termos pendente ([[#TermsDialog.tsx]]) || indicação pendente (`?ref=`) || `GameMenu` aberto || `ShareDialog` aberto || evento dos times aberto ou resgate esperando (`clubEventOpen`) || `onboardingBlocked` do editor (contribuição, card do edifício, administração ou edição de perfil abertos). `AuthDialog` nem existe no ramo logado. Não empilha modal.
- **Uma vez por conta** — estado do servidor (`onboarding_completed_at`), não `localStorage`. Conta antiga também vê uma vez (sem backfill no back).
- **Copy** — título "Complete seu perfil"; frase de valor "Com sua cidade, sugerimos ONGs perto de você."; botões **Pular** (ghost) e **Salvar**.
- **Salvar** — desabilitado até ter cidade ou origem. `completeOnboarding({ city_id, discovery_source, discovery_source_other })` → `POST /user/me/onboarding`. Sucesso preenche `onboarding_completed_at` → fecha sozinho. Erro → `role="alert"`, continua aberto.
- **Pular** — botão, Esc, X ou clique fora. Fecha na hora (estado local `skipped`) e manda `completeOnboarding({})` sem esperar. Falha de rede: fica fechado nesta sessão; servidor pergunta de novo no próximo login. Durante o Salvar, dismiss ignorado.
- **Tema** — `Dialog` padrão (tema do `<html>`: claro creme ou escuro). `text-foreground` no Content: body da cena pinta texto branco, sumiria no claro.
- **Foco inicial** — 1º campo (busca de cidade), padrão Radix.
- **Botões** — `size="lg"` (40 px). Celular: `DialogFooter` empilha Salvar em cima, largura cheia.

| Prop | Tipo | Descrição |
|---|---|---|
| `blocked` | `boolean` | Outro diálogo da cena aberto → espera |

`AuthProvider.completeOnboarding` segue padrão `sessionVersion` do `updateProfile`: resposta de sessão antiga (logout no meio) não sobrescreve usuário.

---

### `TermsDialog.tsx`

Aceite dos Termos de Uso + Política de Privacidade. Dois exports; fluxo completo em [[termos-e-privacidade#Aceite no login]].

- **`TermsConsent`** — caixa nativa (DS) + frase "Tenho 18 anos ou mais, aceito os Termos de Uso e li a Política de Privacidade." (aceite do contrato × ciência da política: política não é consentimento) Links abrem em nova aba (cadastro em andamento vive só no estado do `AuthDialog`). Nunca pré-marcada. Usada no passo perfil do `AuthDialog` (botão **Criar conta** desabilitado até marcar; envia `termsVersion: LEGAL_VERSION`) e no `TermsDialog`.
- **`TermsDialog`** — reaceite. Abre com sessão e `user.terms_version !== LEGAL_VERSION` (`null` = conta anterior aos termos → título "Termos de Uso"; versão antiga → "Termos atualizados"). Sem X, Esc ou clique fora. **Sair** (ghost, logout) · **Aceitar** (desabilitado até marcar) → `acceptTerms(LEGAL_VERSION)` → `POST /user/me/terms`. Sucesso atualiza `user` → fecha sozinho. Erro → `role="alert"`.
- Montado no `AuthMenu` (ramo logado). `needsTerms` segura `ReferralDialog` e `OnboardingDialog` — aceite vem primeiro.

---

### `ProfileDetailsFields.tsx`

Campos compartilhados entre [[#OnboardingDialog.tsx|OnboardingDialog]] e aba Perfil ([[#GameMenu.tsx|ProfilePanel]]). Valor = `ProfileDetails` (`Pick<User, "city" | "discovery_source" | "discovery_source_other">`); conversão p/ API (`city_id`) fica em quem salva.

- **Cidade** — combobox de busca único ("Campinas, SP"): estado + cidade numa interação, sem cascata UF → cidade.
  - Lista: `getCities()` (`src/api/location/location.routes.ts`) — `GET /location/cities`, promise memoizada no módulo; onboarding e Perfil dividem a mesma requisição. Falha limpa cache → "Tentar de novo".
  - Busca: `src/lib/citySearch.ts` (pura) — sem acento, sem maiúsculas, pontuação vira espaço, prefixo antes de substring, máx 6. Check: `node scripts/check-city-search.mjs`.
  - Teclado: ↑ ↓ navegam (abrem a lista fechada), Enter escolhe, Esc fecha só a lista. Esc via captura na `window`: roda antes do Esc do Dialog Radix (captura no `document`, respeita `defaultPrevented`) — senão Esc fecharia o modal junto (no onboarding = pular).
  - ARIA: `role="combobox"`, `aria-expanded`, `aria-controls`, `aria-autocomplete="list"`, `aria-activedescendant`; lista `role="listbox"` / `role="option"` + `aria-selected`. Foco nunca sai do input (`mousedown` com `preventDefault` em opção e no X).
  - Blur sem clicar: texto que aponta pra 1 cidade só (resultado único ou nome exato único, `pickTypedCity`) escolhe; ambíguo ("Bom Jesus") volta pra cidade atual; texto apagado = sem cidade. Botão X (44 px) limpa.
  - Lista inline (`absolute`, sem portal): herda tema do contexto; altura até `min(15rem, viewport visível - 6rem)` com rolagem própria. Na aba Perfil, `scrollIntoView({ block: "nearest" })` mostra lista limitada junto do input; setas mantêm opção ativa visível dentro da lista. Hover ativa por `mousemove` (rolar sob mouse parado não troca opção).
- **Como conheceu o Cidoe?** — chips Radix `RadioGroup` (`role="radiogroup"`/`radio`, setas navegam e marcam). Rótulos em `DISCOVERY_LABELS` (lugar único): Instagram, TikTok, YouTube, Facebook, WhatsApp, Google, Amigo ou familiar, Uma ONG, Outro. "Outro" revela input (máx 100). Marcado = `bg-primary` verde (chip de seleção do DS). Chip `h-10`.
- **Tema** — só tokens (`foreground`, `popover`, `muted`, `primary`); mesmo visual no diálogo e no GameMenu. Campos `field`, chips de seleção do DS, opção destacada com `menu-cursor`.

| Prop | Tipo | Descrição |
|---|---|---|
| `value` / `onChange` | `ProfileDetails` / `(value) => void` | Controlado |

---

### `BuildingManageDialog.tsx`

Administração do edifício selecionado, independente de contribuição/Pix. Abre por **Meus edifícios → Personalizar** na aba Aparência, ou pelo card → **Administrar** na aba Informações. `canEdit` limita dono/admin; gate no render remove diálogo quando sessão perde permissão. Substitui painel lateral antigo.

- **Informações** abre por padrão (`initialTab="information"`): [[#BuildingProfileForm.tsx]] com imagem, nome e descrição. Acesso direto de Personalizar usa `initialTab="appearance"`. `forceMount` preserva campos ao trocar aba.
- **Aparência**: [[#BuildingCustomizer.tsx]] com inventário por categoria, requisitos e prévia 3D. Fachada inclui **Padrão** para herdar textura global. Mudanças atualizam cidade e salvam automaticamente (debounce 500 ms).
- **Time do evento**: edifício da conta (`ownBuilding`) → `useMyClub` → `club` e `onChangeClub` (só com troca livre; = `openClubList` do editor). Admin em edifício alheio → `getDonationClub(id)` (`GET /club/donation/:id`) → `club` = time do **dono** (é o que o servidor aceita), sem `onChangeClub`; falha ou dono sem time = sem aba Telão ([[evento-times]]).
- **Layout**: até **1152 px**, altura estável até **800 px**, limitada pela viewport visual (inclusive teclado). Barra superior única de 48 px no celular/56 px a partir de `sm`, com abas Aparência/Informações e X de 44 px. Título **Seu edifício** fica só para leitor de tela no mobile e aparece ao lado das abas no desktop. Informações tem rolagem própria; Aparência usa `container-type: size` e mantém prévia/categorias fora da rolagem das opções.
- **Rodapé compacto**: Aparência mostra **Salvamento automático** + **Concluir**, que retorna ao contexto de origem. **Salvar** só aparece em Informações ou quando o perfil tem alterações pendentes; envia `form={profileFormId}` mesmo após mudar para Aparência. Pendência e erro continuam visíveis. Nome/imagem/descrição pendentes → **Sair sem salvar?**; clique fora bloqueado. Salvar/processar imagem ou ler holograma bloqueia abas, X/Esc e saída. Botões 44 px no celular/40 px no desktop.
- **Carregamento**: aparência `lazy`/`Suspense`, só monta na aba ativa. Fechar/trocar para Informações desmonta prévia. `selectedCustomization` memoizado evita reconstrução nas atualizações das estatísticas.
- **Rebuild**: atualização do dataset mantém card/foco e administração aberta enquanto edifício continua visível; evita descartar campos durante confirmação de Pix em segundo plano.
- **Verificação**: `node scripts/check-building-management.mjs` — render React, abas, campos preservados, envio externo, falha/bloqueios/descarte, posse e foco após filtro/teto ou pagamento atrasado. Sem servidor/navegador.

| Prop | Tipo | Descrição |
|---|---|---|
| `donationId` | `number` | Edifício selecionado; `key` reseta estado ao trocar |
| `initialTab` | `"information" \| "appearance"` opcional | Aba inicial; padrão Informações |
| `initialCategory` | `string` opcional | Categoria da Aparência ao abrir (`screen` = Telão, vindo da recompensa do time; editor também abre na Aparência); repassada ao [[#BuildingCustomizer.tsx]] |
| `catalog` | `CustomizationCatalog \| null` | Inventário e `isUnlocked` da sessão |
| `customization` | `BuildingCustomization` | Aparência completa atual, memoizada no editor |
| `textureSettings` | `TextureSettings` | Textura global herdada na prévia |
| `onCustomizationChange` | `(id, patch) => void` | `updateCustomization`: cena, estado e persistência |
| `onSaved` | `(id, profile) => void` | Atualiza informações exibidas no card |
| `onClose` | `() => void` | Fecha administração e retorna à navegação/card do edifício focado |

> [!note] Fluxo de administração
> Visualização dedicada → **Personalizar** → `BuildingManageDialog` na Aparência; card → **Administrar** → Informações (só dono/admin). Perfil salvo via [[contribution-api]]; aparência via `updateCustomization` e `canvasRef.updateDonationCustomization`. Nenhuma cobrança criada.

> [!important] Personalização é permanente
> O painel não mexe só no state: `updateCustomization` grava em `donation.customization` via `PUT /donation/:id/customization`. Recarregou a página, o prédio volta personalizado — o snapshot traz as personalizações salvas e o editor as reaplica na cena. Debounce, flush no unmount, toast de erro e limites de autorização em [[donation-api#Personalização persistida]].
>
> Valores iniciais do painel vêm do state do editor, que nasce do banco. Salvar exige login **e** ser dono do edifício; opção travada é recusada pelo servidor, não só escondida pelo botão desabilitado.

> [!tip] Onde cada personalização é aplicada
> - **Cor** → `InstancedBufferAttribute` (instanceColor) quando o prédio fica no `InstancedMesh`; clone de material quando o prédio vira mesh próprio
> - **Formato** → `Mesh` próprio via builders dedicados em [[scene-builders]] (pula alocação no `InstancedMesh`)
> - **Texturas (Tiling)** → uniform `uTilingMultiplier` por material clonado; valores ≠ 1.0 movem o prédio para `customShapeMeshes` (ver [[scene-managers#Customizações que exigem Mesh próprio (`needsCustomMesh`)|needsCustomMesh]])
> - **Letreiro** → `CanvasTexture` + `PlaneGeometry` via [[scene-builders#createSignMesh.ts|createSignMesh]]
> - **Topo** → `THREE.Group` via [[scene-builders#createRooftopMesh.ts|createRooftopMesh]]
> - **LED de arestas** → `THREE.Group` (core emissivo + halo aditivo) via [[scene-builders#createEdgeLightMesh.ts|createEdgeLightMesh]]

> [!warning] Limitação: acessórios em formatos customizados
> Letreiros e LEDs possuem tratamento específico para formatos customizados, mas acessórios de topo como holofotes, heliponto, jardim e helicóptero ainda usam a **caixa lógica** (`width/depth/height` da bounding box). Em formatos com topo não retangular, acessórios de topo podem ocupar a área da bounding box, não exatamente a silhueta da cobertura.

---

### `CityControlPanel.tsx`

Componente que monta o painel completo de configuração da cena. Só admin (`isAdmin`): engrenagem, painel e atalhos `Ctrl+M`/`Ctrl+B`/`Ctrl+J` (log da câmera também). Público vê só a seta para a seção de ONGs, em `bottom-4`; admin a sobe para `bottom-[4.75rem]`, acima da engrenagem. **Escondido por padrão** — aberto via ícone de engrenagem no canto inferior direito. O ícone **desaparece** enquanto o painel está aberto; o fechamento é feito pelo **"X"** na barra de abas, que chama `onClose`.

**Responsabilidades:**
- Receber todos os estados do editor
- Organizar as seções em abas
- Repassar callbacks para cada seção
- Fechar o painel via `onClose` (botão "X" na barra de abas)

**Abas:**

| Aba | Seções |
|---|---|
| **Geral** | Intro, prédios, **organização dos edifícios** (por quadra ↔ mais alto no centro), **quadras** (cor dos lotes vazios → [[scene-types#BlockLayoutSettings]]), calçada, ambiente |
| **Texturas** | Configurações PBR das fachadas |
| **Reflexo** | Probe do envMap: on/off, intensidade, resolução, posição, céu na captura, o que entra na captura, cadência — ver [[#ReflectionControls.tsx]] |
| **Luz** | Ambient, hemisphere, directional |
| **Horizonte** | Modo do final do chão (reta/circular/quadrado), alcance do horizonte/chão/edifícios, névoa e material do chão ([[#GroundControls.tsx]]). Ver [[#HorizonControls.tsx]]. |
| **Terreno** | Relevo procedural ao redor da cidade — ver [[#TerrainControls.tsx]] |
| **Tela** | Checkbox por componente HTML sobreposto: Contribuir, indicação, Meus edifícios, menu da conta, log de câmera, 3 inputs de geração/posição, filtros e card de organização. Preferências independentes em `localStorage` via [[scene-config#uiVisibilityConfig.ts]] |

Tipo da aba ativa: `"geral" | "texturas" | "reflexo" | "luz" | "horizonte" | "terreno" | "tela"`. Sete abas → rótulo em `text-xs` pra caber nos 360px do painel.

Props extras da aba **Tela**: `uiVisibility: UIVisibilitySettings` + `onUIVisibilityChange` (ver [[scene-types#UIVisibilitySettings]]) e `grain: number` + `onGrainChange`.

Aba **Tela** tem duas seções inline (não componentizadas):

| Seção | Controla |
|---|---|
| Componentes da tela | Checkboxes de `uiVisibility`, persistidos em localStorage |
| Granulado | `RangeField` 0–1 (passo 0.05) do granulado de renderização. **Padrão `0`** = resolução nativa travada, rótulo "desligado". Acima disso o runtime troca nitidez por FPS sob carga — ver `setGrain` em [[scene-runtime]] |

`CitySceneEditor` só encaminha `onCameraDebugChange` ao canvas quando `cameraLog` está visível. Com o log desligado, as amostras de câmera a cada 200ms não atualizam estado React. Estatísticas iguais também são ignoradas pelo runtime. Para visitantes e usuários sem privilégio admin, `handleStatsChange` só troca o estado quando muda `sceneReady`: FPS/culling não redesenham toda a interface durante a órbita. `sceneReadyRef` continua síncrono para liberar o loading corretamente; administradores continuam recebendo todas as métricas. `node scripts/check-scene-stats.mjs` cobre os dois perfis e a retomada após carregar assets.

Props extras da aba **Geral** (`blockLayoutSettings: BlockLayoutSettings` + `onBlockLayoutSettingsChange`):
- seção **Quadras**: `ColorField` edita `lotColor` (cor dos lotes vazios).
- `centerTallest` **não** fica mais aqui: migrou pro card flutuante [[#BuildingLayoutCard.tsx]].
- seção **Calçada**: `ColorField` edita `sidewalkColor` (topo) + `ColorField` edita `sidewalkSideColor` (laterais, sombra) + `RangeField` edita `sidewalkHeight` (0.02–0.4) — altura do meio-fio.

Ver [[scene-types#BlockLayoutSettings]].

> [!tip] Atalho
> `Ctrl + M` abre/fecha painel. Ver [[#Atalhos de teclado]].

---

### Atalhos de teclado

Dois arquivos. Hook `useKeyboardShortcuts` escuta teclado global; `KeyboardShortcutsHelp.tsx` mostra overlay com lista. Ambos registrados em `CitySceneEditor`.

#### `hooks/useKeyboardShortcuts.ts`

Hook genérico. Recebe array `KeyboardShortcut[]`, liga 1 listener `keydown` em `window`, dispara primeiro atalho que casa.

- Match modificador **exato** — `{ key: "m", ctrl: true }` dispara em Ctrl+M, não Ctrl+Shift+M.
- Ignora digitação em `input`/`textarea`/`select`/`contentEditable`, exceto se `allowInInput: true`.
- `preventDefault` padrão `true`.
- Evento já com `defaultPrevented` → ignorado. Esc que fecha Dialog Radix (ex.: [[#GameMenu.tsx|GameMenu]]) não fecha card/painel da cena junto.
- Lê array via `ref` atualizado por efeito → caller passa array inline novo a cada render sem re-ligar listener.
- Export `formatShortcut(s)` → string legível (`"Ctrl + M"`, `"?"`). Tecla símbolo já implica Shift, omite rótulo.

Tipo `KeyboardShortcut`: `key`, `ctrl?`, `shift?`, `alt?`, `meta?`, `description`, `handler`, `allowInInput?`, `preventDefault?`.

#### `KeyboardShortcutsHelp.tsx`

Overlay modal central. Renderiza lista a partir do **mesmo** array de atalhos (fonte única). Cada linha: `description` + `<kbd>` via `formatShortcut`. Fecha por clique no fundo, "X", ou Esc.

**Props:** `shortcuts: KeyboardShortcut[]`, `onClose: () => void`.

#### Atalhos registrados (em `CitySceneEditor`)

| Combo | Ação |
|---|---|
| `Ctrl + M` | Abrir/fechar painel de controle |
| `Ctrl + B` | Mostrar/esconder input de doação |
| `Ctrl + J` | Mostrar/esconder log da câmera |
| `?` | Mostrar/esconder ajuda de atalhos |
| `Esc` | Fechar painel aberto (ajuda → customizar → controle) |

> [!note] Adicionar atalho novo
> Acrescentar entrada no array `shortcuts` em `CitySceneEditor`. Overlay de ajuda atualiza sozinho.

---

### `PanelIntro.tsx`

Cabeçalho do painel com métricas em tempo real:

- Título do projeto
- Quantidade de prédios ativos
- Intensidade solar atual

---

### `BuildingControls.tsx`

Configurações visuais dos prédios:

- Cor
- Roughness
- Metalness

> [!tip] Ponto de entrada
> Se quiser alterar a interface de personalização dos prédios, comece aqui.

---

### `TextureControls.tsx`

Configurações de textura PBR das fachadas:

| Controle | Descrição |
|---|---|
| `enabled` | Ativa/desativa texturas |
| `randomPerBuilding` | Sorteia a textura de cada prédio entre as ativas do catálogo (padrão ligado). Desligado = cidade inteira com a textura selecionada. Ver [[scene-textures#Sorteio por edifício]] |
| `clayRender` | Espelhamento nas superfícies (roughness baixo + metalness alto) |
| `normalScale` | Intensidade do mapa de normais |
| `displacementScale` | Relevo visual via displacement map (0–5) |
| `tilingScale` | Repetição da textura (UV repeat) |
| `roughnessIntensity` | Multiplicador do mapa de roughness (0–2) |
| `metalnessIntensity` | Multiplicador do mapa de metalness (0–3, padrão 2) |
| `emissiveIntensity` | Brilho/glow nas fachadas usando o colorMap como emissiveMap |

**Seletor "Textura da fachada"** (topo da seção): prop `facadeTextures` = `catalog.textures` ativas do backend. Clicar seta `textureSettings.textureKey` = `value` da opção → troca a fachada de **toda a cena**. Por edifício: aba **Aparência → Fachada** do [[html-components#BuildingManageDialog.tsx|BuildingManageDialog]]. Só aparece se houver textura ativa no catálogo.

Assets no front (`src/assets/texture/`), servidos em **WebP** (512 px no celular), carregados **lazy + assíncrono + cache** pelo loader — ver [[scene-textures]]. Cadastro/controle das texturas em [[personalizacoes]]. Mapas por pasta: color, normal, roughness, metalness, displacement.

---

### `ReflectionControls.tsx`

Aba **reflexo**: tudo do probe de envMap dos prédios. Props: `value: ReflectionSettings` + `onChange`, mais `textureSettings: TextureSettings` + `onTextureSettingsChange` (seção Intensidade).

| Seção | Controles |
|---|---|
| **Reflexo** | `enabled` |
| **Intensidade** | `envMapIntensity` (fachada e topo), `roughnessIntensity` (nitidez), `metalnessIntensity` (espelhamento) — campos de `TextureSettings` |
| **Qualidade** | `resolution` (slider anda no **expoente**: 6–10 → 64–1024px, rótulo em px) |
| **Posição do probe** | `followCamera`, `probeY` (0–120), `probeX`/`probeZ` (−200–200) |
| **Céu no reflexo** | `skyDrop` (−0.5–0.5) |
| **Direção do reflexo** | `envHorizon` (0–0.95, puxa o reflexo pro horizonte), `envRotY` (−180–180°) — corrige a amostragem no material, sem recaptura |
| **Suavização por altura** | `heightFadeStart`, `heightFadeEnd` (altura sobre o chão), `heightBlur` (0–1) |
| **Reflexo por proximidade** | `reflectionDistanceStart` (reflexo completo), `reflectionDistanceEnd` (sem reflexo) |
| **Conteúdo da captura** | `includeGround`, `includeCityFloor` |
| **Atualização** | `updateInterval` (1–60 frames), `continuous` |

> [!warning] Intensidade é do material, não do probe
> Os sliders da seção Intensidade escrevem em `TextureSettings` — mesmos campos da aba **texturas**, sem estado duplicado. Ranges idênticos aos de lá (envMap 0–5, roughness 0–100, metalness 0–10) pra não clampar valor existente.

> [!note] Resolução em potência de 2
> Mipmap do cube exige potência de 2. O `RangeField` guarda `log2(resolution)` e devolve `2 ** exp` — evita criar um componente de select só pra isso.

Ver [[scene-types#ReflectionSettings]], [[scene-config#reflectionConfig.ts]] e [[scene-runtime#Probe de reflexo (envMap dos prédios)]].

---

### `GroundControls.tsx`

Configurações do chão. Fica na aba **Horizonte** (logo depois de [[#HorizonControls.tsx]]) — saiu da **Geral** porque o alcance do horizonte decide se a borda do plano aparece:

- **alcance não fica aqui**: slider "Distância do chão" vive em [[#HorizonControls.tsx]] (`HorizonSettings.groundDistance`), acima nesta mesma aba
- Cor
- Tipo de material (`standard`, `matte`, `soft-metal`, `polished`)

---

### `TerrainControls.tsx`

Controles do relevo procedural ao redor da cidade na aba **terreno** (ver [[scene-types#TerrainSettings]]). Dois `PanelSection`: **"Relevo"** (forma) e **"Aparência do relevo"** (seed + cores + wireframe).

**Relevo (forma):**

| Controle | Tipo | Descrição |
|---|---|---|
| `enabled` | `CheckboxField` | "Mostrar relevo" — liga/desliga |
| `segments` | `select` | Resolução da malha (opções `TERRAIN_SEGMENT_OPTIONS`) |
| `size` | `RangeField` | Tamanho (largura do plano) |
| `height` | `RangeField` | Altura (amplitude do relevo) |
| `frequency` | `RangeField` | Frequência (escala do ruído) |
| `octaves` | `RangeField` | Octaves (camadas do fbm) |
| `persistence` | `RangeField` | Persistência (queda de amplitude por oitava) |
| `lacunarity` | `RangeField` | Lacunarity (ganho de frequência por oitava) |
| `ridge` | `RangeField` | Ridge (peso das cristas) |
| `faults` | `RangeField` | Falhas (quantidade de falhas tectônicas) |
| `faultStrength` | `RangeField` | Força da falha |
| `smooth` | `RangeField` | Suavização (iterações) |
| `terrace` | `RangeField` | Terraços (patamares) |
| `edge` | `RangeField` | Borda baixa (rebaixamento da borda externa) |

**Aparência do relevo:**

| Controle | Tipo | Descrição |
|---|---|---|
| `seed` | `RangeField` + botão | Semente do ruído + **"Nova seed"** (gera seed aleatória) |
| `lowColor` | `ColorField` | Cor baixa (vales) |
| `highColor` | `ColorField` | Cor alta (picos) |
| `wireframe` | `CheckboxField` | Malha em arame |

> [!note] Aba própria
> Antes ficava na aba **geral** (logo após [[#GroundControls.tsx]]). Agora tem aba **terreno** dedicada — ver [[#CityControlPanel.tsx]].

---

### `SceneLightControls.tsx`

Luzes gerais da cena:

- Ambient light
- Directional light (posição por ângulos esféricos, alvo)
- Métricas derivadas como intensidade solar

---

### `EnvironmentControls.tsx`

Configurações do ambiente HDRI:

- `offsetX` — rotação horizontal do skybox
- `offsetY` — deslocamento vertical do horizonte (UV offset)
- `offsetZ` — roll (inclinação diagonal)
- `windowIntensity` — "Brilho das janelas (noite)", 0–6 · padrão `NIGHT_PRESET.windowIntensity` (1.7). 0 apaga todas. Só surte efeito com `night` ligado — o toggle dia/noite fica no [[area-admin#Modo noite (menu do usuário)|menu do usuário]], não aqui. Ver [[scene-managers#Janelas acesas de noite]]

---

### `HorizonControls.tsx`

Controles da aba **Horizonte**. Três seções:

**Renderização do horizonte:**
- `renderDistance` — limite do horizonte (60–2000, passo 5, padrão 600). Escreve `camera.far` e o raio da esfera do céu; não mexe no cull dos edifícios nem no alcance do chão. Baixar aproxima o céu → some o vazio entre a cidade e o horizonte
- `groundEdgeMode` — seletor **Final do chão**: Linha reta (padrão), Circular, Quadrado (original). Descrição contextual explica curva/quinas. Controles renderizados pelo `CityControlPanel.tsx` na aba Horizonte.
- `groundDistance` — 20–2200, passo 5, padrão 660. Distância à frente no reto; raio no disco; meio lado no quadrado. Reduzir ajuda a comparar modos. Só chão muda; montanhas podem cobrir sua borda. Névoa existente suaviza transição.

**Renderização dos edifícios:**
- `distance` — alcance dos edifícios à frente (100–600)
- `backDistance` — alcance dos edifícios atrás da câmera (10–600)
- prop `culledCount` (de `sceneStats.culled`) — mostra readout embaixo do slider

`CitySceneEditor` também expõe **Edifícios à frente** e **Edifícios atrás** no canto inferior esquerdo, após loading e só admin. Apenas dois `RangeField`, rótulos e valores brancos, sem fundo, moldura, título de seção ou descrição; mesmos limites e passo `0.1` do painel. Cor branca restrita aos dois controles sobre a cena. Alteram `horizonSettings` compartilhado: tela e aba Horizonte sincronizadas. Ficam abaixo do log da câmera e do card de organização; no mobile, sobem acima de Contribuir enquanto botão estiver visível. Navegação dedicada dos próprios edifícios oculta controles.

> [!note] Distância só dos edifícios
> Sliders usam cull do manager: compactam buffer, reduzem `mesh.count` e ocultam formatos customizados/acessórios. Não alteram `camera.far`, chão ou montanhas. Probe fixo recompõe cidade durante captura; culling da câmera principal não muda conteúdo compartilhado do reflexo.

**Névoa:**
- `fogDensity` — densidade da névoa exponencial (`FogExp2`). Controla quão rápido os objetos distantes somem (0–0.05, padrão 0.01)
- `fogColor` — cor da névoa. Deve combinar com o céu para o efeito de fusão

> [!note]
> A névoa é global — afeta toda a cena, não só o horizonte. Aumentar `fogDensity` também dissolve os prédios da cidade em distâncias maiores.

---

## Componentes Reutilizáveis (`controls/`)

Componentes pequenos e reaproveitáveis de formulário.

### `PanelSection.tsx`

Bloco visual padrão de cada seção. Use ao criar novas seções para manter o visual consistente.

### `ColorField.tsx`

Campo de cor com `input type="color"` + `input type="text"`. Bom quando o usuário quer seletor visual ou digitar hex manualmente.

### `RangeField.tsx`

Slider numérico. Use quando o valor fizer sentido arrastar.

### `NumberField.tsx`

Input numérico direto. Use quando o valor precisa ser digitado.

### `CheckboxField.tsx`

Campo booleano simples.

### `PointLightCard.tsx`

Card para configuração de point lights individuais.

## Fluxo de Comunicação

```mermaid
flowchart LR
    U[Usuário] --> H[HTML Component]
    H --> |callback| E[CitySceneEditor]
    E --> |estado| C[CitySceneCanvas]
    C --> |props| K[useCityScene]
    K --> |update method| R[Runtime Three.js]
```

1. Usuário mexe em um input
2. Componente HTML chama callback
3. `CitySceneEditor` atualiza estado React
4. `CitySceneCanvas` recebe novo estado
5. [[scene-hooks|useCityScene]] sincroniza com o runtime Three.js

## Regra Prática

- Problema **visual ou de formulário** → procure em `src/components/html`
- Cena **não reagiu ao novo valor** → veja [[scene-hooks|useCityScene.ts]] ou [[scene-runtime|createCitySceneRuntime.ts]]


## PassTrack.tsx

`src/components/pass/PassTrack.tsx`: visualização de passe reutilizável, sem API/admin/auth. Recebe `rewards: readonly PassReward[]`, `layout` (`track` ou `grid`) e `onConfigure` opcional; ausência do callback deixa somente leitura. Renderiza tudo que chega — filtro de ativo/inativo é do consumidor.

Uma personalização por cartão: posição, miniatura, categoria, nome, doação acumulada e indicações exigidas. Itens grátis mostram somente um indicador verde de desbloqueado; nenhum cartão usa badge no topo. Grátis primeiro; depois esforço estimado dos requisitos (AND soma, OR usa alternativa mais fácil). Ver [[passe-balanceamento]]. Mesma exigência não agrupa cartões. `track` usa scroll nativo + botões + teclado e respeita movimento reduzido; `grid` organiza quatro cartões por linha no desktop e reduz colunas responsivamente.

Cada cartão abre, por clique, Enter ou Espaço, um `Dialog` amplo com preview completo ampliado (`object-contain` para texturas). Metas aparecem em linhas verticais sem fundo ou borda, com `HandCoins` para doação, `Users` para indicação e divisor **e/ou** quando necessário. A ação **Configurar** fica fora da área interativa dos detalhes e mantém o fluxo próprio do admin.

`src/components/customization/CustomizationImage.tsx`: imagem compartilhada com catálogo admin. Formato/topo/LED via PNG do preview 3D lazy; cor como amostra; textura usa preview da pasta; features usam ícones.

Consumidor atual: `/dale/passe` ([[passe-admin-ui]]), com configuração e prévia do usuário. `UnlockDialog` compartilhado entre Passe e Personalizações; detalhes em [[passe-admin-ui#Dialog de liberação]].

## Benefícios de cadastro e cadeados

`EarlySignups.tsx` administra etapas de recompensa por indicação e limite opcional; detalhes em [[primeiros-inscritos]]. `BuildingManageDialog` passa catálogo ao `BuildingCustomizer`: opções bloqueadas continuam visíveis, botões desabilitados, cadeado e requisito (`formatUnlockCta`). Letreiro/holograma usam `fieldset disabled`. Grátis disponível sem login; conquistas permanentes dispensam requisitos. Ver [[passe-cena]].

Passe: `UnlockDialog` permite doação, indicação, doação + indicação e doação ou indicação. Com ambos os eixos ligados, radios selecionam `all`/`any`; cartão mostra `+`/`ou`. Ver [[passe-admin-ui]].

## `RewardDialog.tsx`

Admin: `RewardExamples` em `/dale/passe` e `/dale/primeiros-inscritos` monta mesmo modal com dados locais. Dois exemplos: conquista por contribuição e escolha entre dois itens por cadastro indicado; confirmar escolha abre animação do item. Sem mutações/requests da API. Ver [[passe-admin-ui#Exemplos de notificações]].

`src/components/pass/RewardDialog.tsx`: modal de conquistas, carregado sob demanda pelo `AuthMenu`. `CitySceneEditor` passa `rewards` do mesmo `useCustomizationCatalog` que resolve permissões. Pagamento confirmado e abertura do menu incrementam `customizationRevision`; sem polling adicional.

Mesmo layout da escolha: modal amplo com faixa âmbar, título curto, sem kicker/troféu/tipo do item. Uma recompensa = cartão ampliado central; lote = cartões em duas colunas, cada um com nome e motivo compacto. `RewardReason` usa ícones `PixelCoin`/`Users`/`Gift`, `formatUnlockRequirement` e `formatReferrals`; preserva snapshot histórico, presente e combinação AND/OR. Motion revela cartões, `RewardConfetti` celebra abertura com Realistic Look (300 partículas). Sem faixa sob miniaturas. **Ver em 3D** em formatos/topos/LEDs abre mesmo visualizador da escolha, com câmera limitada e um contexto por vez; voltar não confirma aviso nem reinicia confete. **Continuar** âmbar, próxima meta e indicações restantes em texto sem fundo/borda. Movimento reduzido respeitado. Dialog/fechar/foco/teclado pelo Radix existente. Aguarda termos/onboarding e demais modais; nunca fecha fluxo de pagamento para anunciar recompensa.

Dispensar fecha imediatamente e confirma lote no backend. Falha conserva aviso para próxima visita, com toast. Regras/testes: [[passe-front#Notificação de recompensa]]; contrato: [[customization-api#Avisos de conquistas]].

**Escolha por indicação** — sem aviso pendente e com `rewards.choice`: delega a `SignupRewardDialog`, reiniciado por meta. Modal amplo, faixa âmbar e título curto; contador **N indicações** com ícone `Users`. Sem kicker, troféu, tipo do item ou descrição de regras. Cards-radio grandes, nome e miniatura em destaque; seleção âmbar, sem faixa sob os edifícios. Motion revela cards em sequência; movimento reduzido usa só fade. `RewardConfetti` celebra abertura com canvas próprio, sem reiniciar ao voltar da prévia 3D.

**Confete** — `RewardConfetti.tsx`, [canvas-confetti](https://github.com/catdad/canvas-confetti#readme) carregado via import dinâmico após 180 ms da abertura. Preset [Realistic Look](https://www.kirilv.com/canvas-confetti/#realistic): explosão central em cinco camadas, 300 quadrados no total (antes 100), mantendo proporções do exemplo. Dispersões 26/60/100/120°, velocidades e tamanhos variados; gravidade/desaceleração/oscilação da biblioteca. 200 ticks (cerca de 3,3 s), sem loop. Cores lidas dos tokens `--color-ambar`, `--color-verde`, `--color-papel`. Canvas no body, fixo acima do modal (`z-index: 60`), `aria-hidden`, sem capturar cliques; não sofre clipping do Dialog. Worker quando suportado, fallback da biblioteca. Movimento reduzido desliga efeito; aba oculta não dispara. Fechar cancela timer, import atrasado e animação; canvas removido ao terminar ou desmontar. Canvas novo por efeito evita transferência duplicada no StrictMode. Sem requests ao backend. Testes no `check-signup-reward-dialog.mjs`.

**Ver em 3D** em formatos, topos e LEDs abre visualizador ampliado no mesmo modal; import lazy, um canvas por vez. Arrastar/zoom, Shift + setas e +/−; voltar desmonta contexto e preserva seleção anterior. Na escolha, **Desbloquear recompensa** confirma item exibido; na conquista já recebida, **Continuar** confirma apenas avisos do lote inteiro. Outras categorias mantêm miniatura, sem prometer geometria inexistente.

Botão `reward` **Desbloquear recompensa** (`BlockLoader` enquanto salva), **Escolher depois** `ghost`; próxima meta em texto centralizado, sem fundo ou borda; apenas número e indicações em negrito verde: Faltam apenas **N indicações** para a próxima recompensa (singular: Falta apenas **1 indicação**). Erro do backend em linha `ErrorMark`. Salvar bloqueia seleção, voltar, fechar, Escape e clique fora. Fechar/adiar esconde até próximo refresh (abrir menu). Sucesso devolve `/me` com grant pendente → modal de conquista existente celebra item. Várias etapas alcançadas: uma por vez, menor meta primeiro. `node scripts/check-signup-reward-dialog.mjs` verifica fluxo e ciclo do 3D sem navegador/GPU.

### `LocalEmailSettings.tsx`

Controle de envio real só no Dashboard local; mantém código visível no login, flag persistida pela API admin e ignorada em produção. Ver [[area-admin#Teste local de envio de e-mail]].

### SEO dos documentos legais

`src/lib/seo.ts` centraliza título, descrição, canonical, previews e schema; `RouteMetadata` sincroniza navegação. `LegalPage` só monta layout. Textos completos dos documentos no HTML inicial de `/termos` e `/privacidade`; títulos permanentes iguais entre branches. Sobre e páginas inexistentes com metadados próprios. `npm run check:seo` verifica HTML real e efeito de navegação; `check-branding` inclui esse check. Cláusulas, versão e reaceite da main preservados. [[seo]].
