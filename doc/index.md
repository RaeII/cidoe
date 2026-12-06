---
title: Cidoe — Visão Geral
tags:
  - cidoe
  - arquitetura
  - overview
aliases:
  - Documentação Principal
  - Home
---

# Cidoe — Documentação

Cidoe é uma cena 3D de cidade procedural feita com `React 19`, `Three.js`, `TypeScript` e `Vite`. Gera prédios baseados em doações, com texturas PBR, iluminação configurável e sistema de sombras — tudo controlável via painel em tempo real.

> [!abstract] Para quem é essa documentação?
> O objetivo é ajudar um dev júnior a entender por onde a aplicação começa, onde cada responsabilidade fica, em qual arquivo mexer e como os dados saem do React e chegam na cena 3D.

> [!important] Estilo de escrita
> Toda escrita aqui = modo homem das cavernas. Corta artigo, enchimento, hedge. Fragmento OK. Termo técnico exato. Code block, wikilink, Mermaid ficam intactos.

## Pré-lançamento

Cadastro, login, perfil da conta e indicações continuam reais, conectados ao backend. Cidade funciona como simulação individual no navegador. Nenhuma configuração de ambiente habilita pagamentos reais nesta branch.

Recompensa por indicação também real: etapas contam cadastros indicados, sem contribuição; usuário escolhe item no `RewardDialog` → [[primeiros-inscritos]]. Indicação no passe exige contribuição real — aqui não avança.

[[evento-times|Evento dos times]] também real: link `/?time=<slug>` → time gravado no back (`/club/me`, 1ª escolha + 1 troca) → imagens do time (catálogo da API, admin em `/dale/times` → [[evento-times-admin]]) na aba Telão, com faixa opcional de nome ou apelido do time. Telão montado segue local, como o resto da aparência.

### Dados da cidade

- Cenário inicial: leitura pública de `/donation/snapshot` (ONGs + cidades com edifício, <1 KB em produção), disparada no `main.tsx` junto do chunk da cena. `/donation/customizations` não é pedida (aparência é local). Ver [[donation-api#Contrato do snapshot]].
- Pré-lançamento (`IS_PRELAUNCH`) → `createSeedBuildings(ongs)` (`src/lib/prelaunchCity.ts`) põe 480 edifícios fixos, só no front, pra cidade abrir cheia (grade 3×3 de quadras). Valor em cauda longa `5 + 595·(1 − i/480)³`: poucas torres, muita base. IDs `-1_000_000 - i` (longe dos locais `-1…-3`), 8 capitais, ONGs do catálogo em rodízio. Sem dono, sem perfil, nada no backend. Mesmo cenário em local e produção: doações e personalizações de teste do banco ficam fora da cena, sem apagar registros. Fora do pré-lançamento, seeds só com snapshot vazio.
- Aparência dos seeds: `createSeedCustomizations(seeds)` entra em `savedCustomizations`. Determinística por índice. 40 maiores giram pelos 15 formatos, índice 0 (central, mais alto) = Residencial (sacadas) (`residential`); resto 1 a cada 4 entre 6 formatos de base, com prioridade pros novos residenciais. Residencial com janelas (`apartment`): 30 unidades; Varanda Gourmet (`gourmet`): 30; Loftifício (`loft`): 31 — 91 edifícios dos modelos antes ausentes, nas torres centrais e quadras de base. 147 edifícios com formato próprio, demais com caixa padrão e instancing quando sem acessórios. Cor só em 20 (1 a cada 24): 10 tons escuros e dessaturados (grafite, ardósia, café, bronze, musgo; canal ≤ `0x50`). Seed sem nada especial fica fora do mapa → cor global da cena; com acessório mas sem cor → `#d4d4d4` (= `DEFAULT_BUILDING_SETTINGS.color`). Acessório raro: heliponto/helicóptero/holofotes só nas 40 maiores, jardim a cada 13, nada em pináculo; LED só em 4 torres das 40 maiores, nunca em prédio baixo; letreiro "Cidoe" no central + nome da capital em ~12. Textura `null` → sorteio por edifício da cena. `seeded` (de `useDonations`) usa só `SEED_FACADE_TEXTURES` (6 fachadas do repo, na ordem usada em produção), na mesma ordem em local e produção; catálogo não altera o sorteio. Facade007, Facade014, Facade016 e Facade019A ficam fora. Admin edita cópia local por cima.
- Criar/aumentar: `simulateContribution(userId, contribution, city)` em `src/lib/prelaunchCity.ts`. Sem Pix, cobrança, polling ou gravação no banco.
- Máximo 3 edifícios por conta/navegador; mínimo R$ 5; valores somados em centavos.
- IDs negativos dos seeds e da simulação; IDs públicos positivos preservados no dataset, fora da cena no pré-lançamento. Edifício simulado novo pula id negativo já usado no navegador (edifícios da conta + `customizations`/`profiles` do `guest`): conta B não herda aparência/telão do edifício `-1` da conta A.
- Chaves: `cidoe:prelaunch:v1:<userId>:<area>`. Áreas `buildings`, `customizations`, `profiles` e `scene:<setting>`. Visitante usa `guest` para preferências. `customizations` e `profiles` sempre gravam em `guest` (balde do navegador), com ou sem conta; balde antigo da conta segue lido por baixo.
- `LocalBuilding` inclui cidade (`id`, nome, UF) para restaurar filtros e localização mesmo se ausente do snapshot.
- `useLocalCityValue` usa `useSyncExternalStore`, eventos locais e `storage`: atualiza componentes e outras abas da mesma conta/navegador. Logout/troca de conta remove edifícios da conta anterior do render; aparência e perfil do navegador ficam. `useLocalCityValue(area, fallback, true)` lê o balde `guest` independente da sessão.
- `useLocalSceneState`: iluminação, terreno, texturas, ambiente/noite, reflexos, horizonte, layout, visibilidade, granulado, limite de renderização e filtros. Restaura valores por conta; não publica alterações.
- Personalização: debounce 500 ms por edifício, sem conta. Flush no unmount e `pagehide`. Nome/descrição/imagem salvam pelo formulário, sem conta.
- Armazenamento bloqueado/cheio: erro visível, sem confirmar pagamento nem apagar valores anteriores. JSON inválido preservado, erro exibido.

### Interface

**Pré-lançamento** no HUD público: linha no rodapé da cena, abaixo dos botões ("Pré-lançamento: ONGs e contribuições são de teste"), placa **Período de teste** no hero da home e "ONGs de teste: nenhuma delas existe" na seção de ONGs ([[html-components#Aviso de pré-lançamento (CitySceneEditor.tsx)]]). Modal **Cidoe em pré-lançamento** (design `ModalPreLancamento`: cidade em pixel animada, "Ainda não há pagamento real", **Criar conta** / **Explorar a cidade**) 20 s após a cidade pronta, uma vez por navegador, nunca sobre outro diálogo ([[html-components#ProjectStatusDialog.tsx]]). Metadados usam apresentação permanente da marca, igual à `main`. **Simular contribuição** → ONG → Valor → Confirmação → Pagamento de teste (**Simular pagamento**) → Concluído → **Ver meu edifício** ([[html-components#ContributeDialog.tsx]]). Valores apresentados como simulados; nenhum dinheiro enviado à ONG.

Botão, painel e atalho `Ctrl+M` das configurações da cena exclusivos de `isAdmin` da sessão da cena. Card de layout e log de câmera também exclusivos de admin. Geradores manuais temporários do canvas deixam de ser montados; criação pública passa pelo fluxo local persistido. **Beta aberto**: qualquer visitante, logado ou não, administra e personaliza qualquer edifício (seed, próprio ou alheio) com todo o catálogo liberado (`editorCatalog`, sem passe). Alteração vale só no navegador. Passe/recompensas seguem com progresso real.

### Limites

Limpar dados do site remove a cidade simulada; outro navegador/dispositivo não recebe esses dados. Não existe migração automática para edifícios reais. Backend e suas rotas administrativas continuam existentes; este frontend remove o caminho público de pagamento e escrita da cidade, sem mudar administração do backend.

### Verificação

`npm run build`, `npm run lint`, `node scripts/check-prelaunch.mjs`, `node scripts/check-project-status.mjs`, `node scripts/check-contribution.mjs`, `node scripts/check-building-management.mjs`, `node scripts/check-donation-info.mjs`, `node scripts/check-club-event.mjs`. Sem servidor ou navegador.

## Como a Documentação Está Organizada

Produção: [Docker e GHCR](../prod/README.md) — build local com Bun, imagens por branch, Compose sem build e proxy `/api`.

E-mail transacional: backend usa **Zoho CPaaS / ZeptoMail** (`AUTH_EMAIL_PROVIDER=zoho`); Resend preservado, inativo. Token puro em `ZOHO_API_KEY`; prefixo `Zoho-enczapikey` adicionado no backend. Política identifica Zoho como operador; versão `2026-10-25`. Configuração e webhook: [módulo E-mail do backend](../../cidoa-back/doc/modulos/email/email.md).

Domínio oficial: `https://cidoe.com.br`, marca **Cidoe** (requisitos do Google em [[termos-e-privacidade#Página inicial — requisitos do Google]]). Pacote frontend `cidoe`, imagens `cidoe-front` / `cidoe-back`, rede Docker `cidoe`, eventos e chaves atuais `cidoe:*`, cache `cidoe-env-v2`.

### Marca, SEO e migração de nomes

- Auditoria completa, fontes oficiais, estratégia de palavras e publicação: [[seo]]. HTML público, autoria, bots de IA, IndexNow, medição e pendências de Search Console/CDN.
- `src/lib/seo.ts`: fonte única de título, descrição, canonical, Open Graph/Twitter e grafo JSON-LD. Home mantém **Cidoe | Doação para ONGs de proteção animal em uma cidade 3D** e descrição permanente, iguais em `beta` e `main`. Sem fase nos metadados; avisos de simulação preservados no corpo público.
- `npm run build`: TypeScript + Vite + `scripts/prerender.mjs`. `AppContent` compartilhado gera HTML com `renderToString`; `main.tsx` hidrata a mesma primeira renderização. Home e documentos preservam texto, links e imagens enquanto a cena lazy carrega; logo/foto usam lazy loading nativo. `RouteMetadata` sincroniza navegação SPA e volta à home. Sem conteúdo específico por bot.
- `PublicPageNav`: **Sobre**, **Termos** e **Privacidade** como links de texto, alinhados à direita no início da seção HTML abaixo da cena. Sem fundo, borda ou formato de botão; hover/clique/toque com resposta visual e alvo mínimo 44px. Fora do canvas, loading e cabeçalho das outras páginas; HTML estático preservado. [[html-components#Menu público (PublicPageNav.tsx)]].
- `/sobre`: projeto de apoio a ONGs de animais, autoria de **Israel Zeferino**, contato, LinkedIn e Instagram fornecidos pelo criador. Mesmo `About.tsx` nas duas branches. Na `main`, explica Pix pela Woovi direto à ONG, passos de **Contribuir**, consulta aos canais oficiais e diferença entre pagamento e impacto; link `/termos#contribuicoes`. Ícones compartilhados; URLs em `CREATOR_SOCIAL_PROFILES` e `Person.sameAs`. Sem credenciais inventadas; `Organization` identifica projeto sem afirmar que Cidoe é ONG. [[seo#Conteúdo da página Sobre]]. `beta` mantém simulação local e personalização sem conta.
- Apresentação em vídeo sob demanda: **Conheça o Cidoe** ou login solicitado no desktop. Visita inicial e `?ref=` não abrem modal; indicação permanece preenchida no próximo login. Sem uso de `cidoe:intro-video-seen`. Favicon declarado: `favicon-96.png`, derivado do logo verde existente.
- Página pública `/video`: player como conteúdo principal no HTML inicial, controles e miniatura; link **Assistir à apresentação do Cidoe** na home. Extensão de vídeo no sitemap; rota exata e redirects Nginx. Modal de login preservado. [[seo#Vídeo de apresentação e miniatura]].
- Vocabulário: **doação para ONGs de proteção animal**, **cidade 3D**, **ajudar animais**, **cães e gatos**, **personalizar meu prédio** e perguntas de funcionamento. Metadados das páginas públicas, H1/H2, apresentação, Sobre e `noscript` usam palavras simples. Sobre mantém **Israel Zeferino**; títulos legais, cláusulas e comandos da interface preservados. Sem `meta keywords`, repetição artificial ou métricas de volume inventadas. H1 descritivo da home; subtítulos H2. [[seo#Palavras e intenção]].
- `public/robots.txt`: Google, Gemini, Bing, ChatGPT, Claude e Perplexity permitidos num único grupo; API/healthz restritos. Admin rastreável para receber `noindex` no HTML e cabeçalho. Fallback SPA só em `/dale`; demais URLs inexistentes recebem 404. Sitemap: cinco páginas públicas, com `/video` e metadados do vídeo; sem datas falsas de atualização.
- IndexNow: chave pública em `public/{chave}.txt` (raiz); `npm run seo:submit -- --dry-run` valida sem rede. Envio real roda no `deploy.sh` do back ou manual: `npm run seo:submit`. Bing: `public/BingSiteAuth.xml`. Google Search Console e WAF exigem configuração externa; [[seo#Publicação e contas externas]].
- `src/lib/projectStorage.ts`: `readProjectStorage(storage, key)` lê a chave atual; se ausente, copia a chave legada `cidoa:*`, removendo-a apenas depois de salvar. Quota cheia mantém o original legível. Preserva JSON, isolamento por conta, preferências e aceite/recusa do Analytics; valores atuais prevalecem.
- A limpeza de `cidoa.admin.session`, o suporte a consentimento de abas antigas e a remoção de caches legados mantêm nomes antigos apenas para compatibilidade. `cidoe-env-v2` baixa novamente os arquivos de ambiente; cidades não ficam nesse cache.
- GitHub renomeado para [RaeII/cidoe](https://github.com/RaeII/cidoe) (front) e [RaeII/cidoe-back](https://github.com/RaeII/cidoe-back) (API), com remotes e labels atualizados. Caminhos físicos dos repositórios e nome do banco existente permanecem os atuais. Deploy e transição coordenada de imagens/rede: [produção](../prod/README.md#transição-para-os-nomes-cidoe).
- Verificação: `npm run build`, `npm run lint`, `npm run check:seo`, `node scripts/check-branding.mjs`, `node scripts/check-donation-info.mjs`, checks de consentimento/Analytics e IndexNow em `--dry-run`. HTML real emitido, autoria, metadados por rota, noindex, sitemap e bots. Sem servidor ou navegador; HTTP de produção pendente.

As páginas ficam em pastas que **espelham as pastas do código** — assim você acha o doc pelo mesmo caminho do arquivo.

| Pasta da doc       | Espelha          | O que documenta                                            |
| ------------------ | ---------------- | ---------------------------------------------------------- |
| `components/`      | `src/components` | Interface React: painel de controle e canvas               |
| `scene/engine/`    | `src/scene`      | Maquinaria que monta e roda a cena (runtime, hooks, managers, builders) |
| `scene/foundation/`| `src/scene`      | Base que o engine consome: config, tipos e utils           |
| `admin/`           | `src/components` · `src/pages/admin` | Área admin (fora da cena): UI HTML/shadcn, roteamento, login e dashboard |
| `passe/`           | transversal      | Gamificação: liberação de personalização por doação + indicação |
| `desingn-system/`  | `src/index.css` · `src/components/ui` | Sistema de design: cor, tipo, borda em pixel, componentes, HUD |
| `legal/`           | `src/pages/legal` · `src/lib/legal.ts` | Termos de Uso, Política de Privacidade, aceite no cadastro e aviso de cookies |
| `evento/`          | transversal      | Evento dos times: link, modal, troca única, imagens do telão |

> [!tip] Adicionando uma página nova
> 1. Crie o `.md` dentro da pasta cujo **tema** combina (componente novo → `components/`; peça nova da cena → `scene/engine/`; tipo/config novo → `scene/foundation/`).
> 2. Linke com wikilink pelo **nome do arquivo**, ex.: `[[scene-runtime]]` — funciona de qualquer pasta, não use o caminho.
> 3. Registre a página aqui no `index.md` (árvore de arquivos + tabela "Onde Mexer?").

## Visão Geral Rápida

O projeto é dividido em 3 grandes partes:

| Pasta            | Responsabilidade                                                       |
| ---------------- | ---------------------------------------------------------------------- |
| `src/components` | Interface React — editor, painel lateral e canvas                      |
| `src/scene`      | Lógica 3D — tipos, configs, utils, builders, managers, hooks e runtime |
| `doc`    | Documentação da estrutura                                              |

## Estrutura de Arquivos

> [!important] Script de teste importante mora em `scripts/`
> Todo script de teste, checagem ou medição que valha repetir fica em `scripts/`, na raiz do projeto, versionado. Nunca em pasta temporária nem solto fora do repo. Motivo: reaproveitar na próxima mudança, comparar antes/depois.
>
> - Cabeçalho do arquivo: comando de uso + objetivo + o que precisa (servidor, navegador, GPU ou nada).
> - Linha própria na árvore abaixo, com o objetivo.
> - Prefixo: `check-*` afirma (falha com `assert`); `measure-*` mede e imprime, sem afirmar.
> - Faltou opção num script existente → estender, não criar outro.
> - Fora da regra: rascunho descartável de uma sessão. Some ao fim.

```text
scripts/
  ui-add.sh                    ← adiciona primitivo shadcn corrigindo o CLI (`bun run ui:add <nome>`)
  encode-webp.mjs              ← texturas PBR + HDRI → `.webp` (1K), `.low.webp` (512, mobile), `.pmrem.webp` (`npm run textures:webp`)
  encode-ktx2.mjs              ← converte texturas PBR pra KTX2 (`npm run textures:ktx2`); superado pelo WebP
  check-club-event.mjs         ← evento dos times: contrato com o back (slug, key do telão, teto de imagens), key → URL, catálogo (busca, troca por posição), escolha guardada do visitante e todos os estados do modal (resgate com Sim, falhas, encerrado 403, time que saiu 400, Trocar time), useMyClub relendo ao abrir; sem servidor/navegador
  check-admin-clubs-ui.mjs     ← painel /dale/times no app (Chrome + CDP, dev server): evento, times, apelido, imagens (recorte/miniatura), copiar link, excluir, aba Torcedores (busca, remover); API do painel simulada; MOBILE=1, SHOTS=pasta → [[evento-times-admin]]
  fixtures/telao.webp          ← escudo 256 px de teste: imagem do telão simulada (check-led-screen-ui, check-admin-clubs-ui) e padrão do `render-building --screen`
  check-pass.mjs               ← ordenação do passe sem servidor/navegador
  check-reward-notifications.mjs ← requests, sessão, respostas atrasadas e confirmação dos avisos; sem servidor/navegador
  check-reward-examples.mjs    ← exemplos admin: conquista, escolha de dois itens e confirmação local; sem API/navegador
  check-signup-reward-dialog.mjs ← escolha/conquista, confete, prévia 3D, teclado e descarte; sem navegador/GPU
  check-admin-ongs.mjs         ← cadastro/edição de ONG, foto, status e erros, sem servidor/navegador
  check-consent.mjs            ← aceite no cadastro + aviso de cookies, sem servidor/navegador
  check-exit-intent.mjs        ← saída de visitante sem conta: topo, aba, beforeunload, link interno, diálogo aberto; sem servidor/navegador
  check-project-status.mjs     ← aviso de pré-lançamento: 20 s, adia com diálogo aberto, 1× por navegador, storage bloqueado; relógio falso, sem servidor/navegador
  check-branding.mjs           ← migração de chaves legadas, quota e check-seo; executar após build
  check-seo.mjs                ← HTML público, autoria, metadados, navegação, sitemap e bots; sem servidor/navegador
  check-public-startup.mjs     ← hidratação, vídeo/login, visibilidade independente, preferências antigas e fotos em cache
  check-scene-resize.mjs       ← canvas da cidade = tamanho de #city-scene após crescer/encolher a janela (Chrome headless, dev server + API) → [[scene-runtime]]
  check-initial-loading.mjs    ← loading inicial no Chrome headless: entrada não recomeça nas 3 montagens, barra só avança até 100%, sai e desmonta, console limpo; precisa `vite preview` + API (MOBILE/REDUCE/SHOTS)
  prerender.mjs                ← gera HTML estático dos componentes públicos depois do Vite
  submit-indexnow.mjs          ← notifica buscadores após publicar; --dry-run sem rede
  check-analytics.mjs          ← Consent Mode, aceite/recusa, revogação e tag única; sem servidor/navegador
  check-city-search.mjs        ← busca de cidade (acento, prefixo antes de substring, UF, limite) sem navegador
  check-mobile-keyboard.mjs    ← viewport, teclado, foco, modal da contribuição na altura visível com palco rolável, sugestões de cidade, zoom e cleanup sem servidor/navegador
  check-contribution.mjs       ← máscara/colagem/mínimo do valor + useContribution numa vm: pagamento único, falha local, fechar/zerar, troca de conta, 1/3 edifícios, copy e links legais; sem servidor/navegador
  check-contribute-ui.mjs      ← modal de contribuição no Chrome headless, desktop e celular: teclado, foco, erros aria, valor, cidade, pergunta de saída, pagamento, 0/1/3 edifícios, Ver perfil (perfil por cima → Valor), fotos/cidade do perfil público (3 primeiras ONGs enriquecidas), troca de conta, entrar no meio; dev server + API, sessão mocada (URL/REDUCE/SHOTS)
  check-ong-profile-ui.mjs     ← perfil público da ONG no Chrome headless, desktop 1280×800 e celular 360×760: medidas do design PerfilONG, estados (sem fotos/logo/conteúdo, carregando, erro, 404), Tab, Esc, foco de volta, Doar pelo card e pelo Contribuir, corrida da lista; fixture interceptada, sessão mocada (URL/REDUCE/SHOTS/PHOTOS) → [[html-components#OngProfileDialog.tsx]]
  check-ong-cards-ui.mjs       ← cards de ONG da home no Chrome headless, desktop 3 colunas e celular 1 coluna: medidas/cores do design CardOng, hover, foco, clique/toque/Enter → perfil da ONG sem filtro nem rolagem, Esc → foco volta ao card, busca do perfil só perto da tela, entrada animada, movimento reduzido; dev server + API, `GET /api/ong` e `/api/ong/:id` simulados (URL/CHROME/REDUCE/SHOTS) → [[html-components#OngCard.tsx]]
  check-building-management.mjs ← administração, posse, descarte e foco após filtro/pagamento; sem servidor/navegador
  check-donation-info.mjs      ← foto, totais, até 6 cards de ONG clicáveis (abrem perfil, sem filtro nem rolagem, ", ver perfil", logo lazy, sem logo sem quadrado), filtros e transição cena/seção; sem servidor/navegador
  check-scene-stats.mjs        ← feedback público, loading síncrono, diagnóstico admin e controles de distância frente/trás; sem navegador
  check-building-shapes.mjs    ← checa os 15 formatos + o preview do admin sem navegador (`node scripts/check-building-shapes.mjs`)
  check-building-draw-calls.mjs ← grupos por material, triângulos, picking, cache, transparência e dispose; sem navegador/GPU → [[scene-builders#Agrupamento por material (mobile)]]
  render-building.mjs          ← PNG headless de um formato com a luz da cidade: 4 vistas + referência (`node scripts/render-building.mjs <formato>`; `--screen <lado>` = telão + close, `--screen-label` = faixa do nome) → [[novo-edificio]]
  check-building-textures.mjs  ← troca de textura no destaque padrão; reuso de meshes/cache, sem navegador
  check-horizon.mjs            ← horizonte, montanhas e culling no runtime sem servidor/navegador/GPU
  check-building-customizer.mjs ← customizador: render React, categorias, requisitos, bloqueios, selo EM USO, lados do letreiro, passo da roda/trackpad (gesto na inércia, ruído, 16/50 ms), aba Telão (faixa do nome inclusa) e ciclo do canvas com GPU simulada; sem servidor/navegador
  check-led-screen.mjs         ← telão: raycast na geometria real (15 formatos × 4 lados × 6 lotes, com e sem faixa do nome), ciclo, faixa e nome/apelido, foco, noite, descarte e manager; sem navegador/GPU → [[scene-builders#createLedScreenMesh.ts]]
  check-led-screen-ui.mjs      ← evento + telão no app (Chrome + CDP, dev server + API): oferta do visitante, escolha guardada, login com a recompensa, resgate (sozinho no modal; pelo Entrar do topo pede o Sim), lista, conquista, nada por cima, aba do time, ordem, lado, faixa do nome (apelido; time sem apelido = nome), ciclo, Trocar time, evento desligado; conta, catálogo e imagens simulados; MOBILE=1, SHOTS=pasta
  check-customization-access.mjs ← presente permanente, requisitos e sessão ausente; sem servidor/navegador
  check-helicopter.mjs         ← helicóptero do topo: triângulos, vidros por raycast, pás e folgas dos rotores; sem servidor/navegador
  check-local-email.mjs        ← card de envio local de e-mail: carregar, ativar/desativar, erro, retry e gravação pendente; sem servidor/navegador
  check-mobile-performance.mjs ← buffers, GIFs, preparo de shaders e cache incremental; sem navegador/GPU
  measure-building-geometry.mjs ← custo por formato: draws, materiais, triângulos e MB do cache por andar; sem servidor/navegador/GPU → [[relatorio-desempenho-edificios]]
  measure-city-load.mjs        ← abertura da cidade: FCP/LCP, dados, 1º desenho, cidade pronta, loading sai, bytes por tipo, tarefas longas (desktop frio/quente, mobile CPU 4× + 9 Mbps); pede `vite preview` + API ou `URL=` de produção
  measure-scene-performance.mjs ← cena real em órbita: fps, JS, draws e triângulos (tela × captura do cube), perfil de CPU; pede dev server + API + Chrome (`node scripts/measure-scene-performance.mjs 10000 all`) → [[relatorio-desempenho-edificios]]
public/
  basis/                       ← transcoder basis do KTX2Loader (js + wasm)
  cachorro_triste_cidoe.gif    ← GIF do modal de saída (3,1 MB; baixa só ao abrir) → [[html-components#ExitIntentDialog.tsx]]
  fonts/                       ← Manrope + JetBrains Mono self-hosted (woff2 latin/latin-ext) → [[desingn-system-index]]
  favicon-32.png               ← logo oficial verde-oliva 32px (aba do navegador)
  favicon-96.png               ← logo oficial verde-oliva 96px, favicon declarado no HTML
  logo.webp                    ← logo oficial verde-oliva 192px: placa da marca + hero da home → [[html-components]]
  logo-branca.webp             ← logo oficial branca 192px: `CidoeLogo` no tema escuro (admin)
  og-image.jpg                 ← `Cidoe.png` em 1200×630; prévia de link (`og:image` absoluto em `index.html`)
  logo-{branca,preta,verde-oliva}.png, Cidoe.png ← originais da marca (1254px / 1733×908), fonte dos derivados
  robots.txt                   ← bots de busca/IA permitidos; API/healthz restritos; admin recebe noindex
  sitemap.xml                  ← cinco URLs canônicas; `/video` com título, descrição, miniatura e MP4
  acbc00eed07ed2d01d8f60b670973076.txt ← chave IndexNow (nome = conteúdo); não é segredo
  BingSiteAuth.xml              ← verificação Bing Webmaster; não remover
  video-cidoe.mp4              ← vídeo de apresentação 1080×1920, 15,1 s; página pública `/video` e modal → [[html-components#IntroVideoDialog.tsx]]
  video-cidoe-poster.jpg       ← miniatura pública 720×1280 do vídeo, usada em poster → [[seo#Vídeo de apresentação e miniatura]]
src/
  App.tsx                       ← rotas + `useVisualViewport`: formulários acima do teclado → [[html-components#Teclado no mobile]]
  main.tsx                      ← entry; restaura consentimento do Analytics; reload em `vite:preloadError` (chunk de deploy antigo)
  index.css                     ← tokens do DS + utilitários (`pixel`, `bevel-*`, `field`, `menu-cursor`…) + controles nativos → [[desingn-system-index]]
  hooks/
    useVisualViewport.ts        ← altura/deslocamento visíveis + foco acima do teclado (só toque + campo de texto); montado pelo App
  api/
    http.ts
    admin/
      admin.routes.ts             ← sessão do painel (login senha/me/logout) + usuários + rotas /admin (inclui `/admin/club-event`)
    auth/
      auth.routes.ts              ← sessão da cena: login e cadastro passwordless/Google
      auth.types.ts               ← contratos do perfil + desafio por código
    referral/
      referral.routes.ts          ← preview, resumo e confirmação de indicação
      referral.types.ts           ← contratos do sistema de indicação
      referral.logic.ts           ← normalização e decisão do modal
    user/
      user.routes.ts              ← perfil próprio + `completeOnboarding` (sessão da cena)
      user.types.ts               ← usuário público (imagem base64, cidade, origem, onboarding)
    club/
      club.routes.ts              ← evento dos times: `getClubCatalog` (`/club/catalog`), `getMyClub` / `chooseClub` (`/club/me`) → [[evento-times]]
    location/
      location.routes.ts          ← `getCities()`: catálogo IBGE, 1 requisição memoizada por carga
      location.types.ts           ← `City { id, name, uf }`
    customizationApi.ts             ← catálogo de personalizações + conquistas do usuário
    donationApi.ts                  ← snapshot + personalizações atuais + edifícios próprios completos + PUT da personalização
    contributionApi.ts              ← leitura de perfil público + edição local no pré-lançamento
    regions.ts
  lib/seo.ts                    ← metadados e schema compartilhados → [[seo]]
  seo/render.tsx                ← entrada estática exclusiva do build
  pages/About.tsx               ← /sobre: funcionamento, autoria e contato
  pages/Video.tsx               ← /video: página de exibição pública, player no HTML inicial
  pages/NotFound.tsx            ← página de erro 404
  components/RouteMetadata.tsx  ← head por rota, inclusive admin/erro
  components/PublicPageNav.tsx  ← links de texto no início da seção HTML abaixo da cena
  pages/legal/
    LegalPage.tsx               ← layout público dos documentos; SEO centralizado em RouteMetadata
    Terms.tsx                   ← /termos
    Privacy.tsx                 ← /privacidade
  pages/admin/
    Ongs.tsx                    ← /dale/ongs: criar, editar nome/foto, ativar/desativar, excluir
    Clubs.tsx                   ← /dale/times: evento liga/desliga + números, times (criar, editar, ativar, excluir, copiar link), imagens; aba Torcedores (lista, remover time com confirmação) → [[evento-times-admin]]
    Pass.tsx                    ← página dedicada /dale/passe
    Users.tsx                   ← /dale/usuarios: busca conta, menu ⋮ (admin/remover doações/excluir), paginação
  components/
    club/
      ClubEventDialog.tsx       ← evento dos times (lazy): visitante escolhe → login com a recompensa (moldura do vídeo no desktop) → resgate (sozinho no modal; login fora pede o Sim); encerrado (403), oferta, troca (atual → novo), lista, já é seu time e conquista com exemplo no telão + destino (Montar telão / Erguer edifício / Voltar ao telão) → [[evento-times]]
      MyClubImages.tsx          ← aba Personalizações do GameMenu: "Seu time: X" + imagens do telão + Montar telão / Erguer edifício (lazy, só com time) → [[evento-times]]
    pass/
      PassTrack.tsx             ← trilha/grade reutilizável, um cartão por recompensa
      RewardDialog.tsx          ← conquista em cartões, confete e prévia 3D; delega escolha por indicação → [[passe-front]]
      SignupRewardDialog.tsx    ← escolha por indicação: revelação dos itens + prévia 3D interativa sob demanda
      RewardConfetti.tsx        ← celebração Canvas por abertura, carregamento lazy, paleta do DS e limpeza
    customization/
      CustomizationImage.tsx    ← miniatura compartilhada com catálogo
      BuildingCustomizer.tsx   ← menu reutilizável (design PersonalizarPredio): páginas deslizantes, base escura com barra em anel e janela âmbar, grade de 3 e prévia 3D; lazy na administração do edifício
    admin/
      UnlockDialog.tsx          ← editor de requisitos compartilhado
      RewardExamples.tsx        ← exemplos locais dos dois modais reais, no Passe e nas recompensas por indicação
    ui/
      pixel-icon.tsx                ← ícones em pixel do DS, logo (+ `LOGO_PATHS` em partes p/ animar), gato/cachorro, `BlockLoader`, `PixelPhoto`
      social-icons.tsx              ← LinkedIn compartilhado com indicações; Instagram do criador
      photo.tsx                     ← `<Photo ratio>`: foto na moldura do DS, espera em blocos, "Foto indisponível"
      avatar.tsx                    ← avatar quadrado do DS: 32/48/72, iniciais mono
      block-bar.tsx                 ← barra de progresso em blocos (DS)
      badge.tsx                     ← Badge shadcn; requisito de liberação no admin
      switch.tsx                    ← Switch shadcn usado nas ativações do admin
      pagination.tsx                ← Pagination shadcn; botão no lugar de <a> (página é estado, não URL)
      select.tsx                    ← Select shadcn; filtro de personalização no admin
      toast.tsx                     ← notificações: toast.* + <Toaster /> (Radix Toast), cena e admin
    AuthMenu.tsx                  ← Entrar, Meus edifícios e menu do usuário na cena; fluxo de indicação; monta o onboarding
    OnboardingDialog.tsx          ← 1º login: cidade + como conheceu, opcional, uma vez por conta, "Pular"
    ProfileDetailsFields.tsx      ← campos compartilhados onboarding/Perfil: busca de cidade + chips de origem
    GameMenu.tsx                  ← menu estilo GTA: abas perfil/edifícios/personalizações (+ seu time)/indicações, dia/noite, sair
    AuthDialog.tsx                ← login por e-mail ou Google; cadastro confirma nome + username + aceite dos termos. `AuthPanel` = corpo reusável
    IntroVideoDialog.tsx          ← vídeo sob demanda (mudo, loop, sem controles); mobile + "Acessar Cidoe", desktop + login à direita. Exporta `SplitDialogContent` (moldura reaproveitada no login do evento)
    TermsConsent.tsx              ← caixa de aceite somente no cadastro, sem declaração de idade
    CookieNotice.tsx              ← aviso de cookies: Recusar / Aceitar (GA só após aceite)
    AuthProvider.tsx              ← sessão da cena (cookie token_access), só na rota /
    AdminAuthProvider.tsx         ← sessão do painel (cookie token_admin), só em /dale/*
    RequireAdmin.tsx              ← guarda de /dale: exige sessão do painel
    ProfilePanel.tsx              ← aba Perfil do GameMenu: nome, username, imagem, cidade e como conheceu
    referral/
      ReferralDialog.tsx          ← confirmação e avisos da indicação
      ReferralPerson.tsx          ← nome e imagem do indicador
      ShareDialog.tsx             ← `SharePanel` (redes + copiar link, inline no menu) + `ShareDialog` (modal da home)
      ReferralHud.tsx             ← placa da cena: logo + "Faltam apenas N indicações" + `ReferralBar` (≤3 blocos, 1 aceso de incentivo, também no menu); sem próxima faixa, só logo; deslogado: "Faltam apenas 2 indicações" fixo, presente abre e solta "Surpresa! clique aqui" a cada 6s (motion), clique abre login
    CitySceneEditor.tsx
    html/
      CityControlPanel.tsx
      BuildingHeightInput.tsx
      BuildingLayoutCard.tsx       ← card flutuante: modo de layout + teto de edifícios na tela
      InitialLoading.tsx           ← página de loading da cena (design LoadingInicial): entrada em CSS, barra ligada ao boot, sai em blocos → [[html-components#InitialLoading.tsx]]
      DonationLoadOverlay.tsx      ← card de carregamento dos rebuilds por filtro → [[html-components#DonationLoadOverlay.tsx]]
      DonationFilterBar.tsx
      DonationInfoSection.tsx     ← home: hero, 01 Doações na cidade, 02 até 6 `OngCard` (perfil público buscado perto da tela, entrada em sequência), rodapé; fundo `pattern-paws` (DS)
      OngCard.tsx                 ← card de ONG da home (design CardOng): botão inteiro, foto 48px se houver, nome, cidade, bio, seta; clique → perfil da ONG (`OngProfileDialog`) → [[html-components#OngCard.tsx]]
      BuildingInfoModal.tsx          ← card só-leitura do prédio clicado (ModalPredioA: folha na base / placa ao lado do edifício); Administrar/nome e imagem só p/ dono; linha da ONG abre o perfil
      OngProfileDialog.tsx           ← perfil público da ONG (design PerfilONG): capa, logo, bio, números, fotos, redes; **Doar** → Contribuir com a ONG → [[html-components#OngProfileDialog.tsx]]
      MyBuildingsNavigation.tsx     ← modo dedicado: dados no topo, setas laterais, personalizar/detalhes no rodapé e X
      donate/
        ContributeDialog.tsx         ← modal de contribuição (design DoacaoSimulacao): ONG → Valor → Confirmação → Pagamento de teste → Concluído; `useContribution` + uma função por etapa → [[html-components#ContributeDialog.tsx]]
        DonationArt.tsx              ← arte do modal: `QrReveal`, `SimQr` (QR de teste), `BuildingRise` (edifício subindo no Concluído) → [[desingn-system-index#5 · Ícones em pixel]]
        BuildingProfileForm.tsx      ← imagem/nome/descrição do edifício + dialog de edição
        SimulationNotice.tsx         ← faixa âmbar fixa "contribuições de teste" no rodapé dos modais
      BuildingManageDialog.tsx   ← administração independente: coluna de 416 px, modo Aparência/Informações + Concluir na base escura
      BuildingControls.tsx
      TextureControls.tsx
      ReflectionControls.tsx         ← aba reflexo: probe do envMap dos prédios
      GroundControls.tsx
      HorizonControls.tsx          ← modos do final do chão, distâncias e névoa
      TerrainControls.tsx
      SceneLightControls.tsx
      EnvironmentControls.tsx
      PointLightControls.tsx
  lib/
    analytics.ts                   ← GA4 G-GEHP0ENSCR: produção, Consent Mode básico v2, tag após aceite, revogação
    rewardNotifications.ts         ← motivo histórico + próxima conquista na ordem do passe
    legal.ts                       ← versão dos termos, controlador, e-mail de contato, rotas legais
    googleIdentity.ts              ← `loadGoogleIdentity()`: GSI sob demanda (abre login), promise única
    image.ts                       ← valida e reduz imagens proporcionalmente para até 400 px; `encodeClubImage` = recorte quadrado 256 + 96 px WebP (telão)
    clipboard.ts                   ← `copyText`: Clipboard API + fallback textarea (HTTP na rede local); SharePanel e painel
    citySearch.ts                  ← busca de cidade pura: sem acento, prefixo antes de substring
    clubs.ts                       ← helpers do catálogo do evento (time do link, imagens, busca só ativos, troca por posição); só nos chunks lazy → [[evento-times]]
    clubPending.ts                 ← time escolhido pelo visitante antes de entrar (`cidoe:club-pending`, 30 dias) até um login resgatar → [[evento-times#Recompensa do visitante]]
    moneyInput.ts                  ← máscara monetária da contribuição: vírgula/2 casas sempre, milhar e colagem em reais
    ongProfile.ts                  ← perfil da ONG no modal de contribuição e nos cards da home: snapshot `Ong` + `PublicOng` da API (cidade, bio, miniatura, até 3 fotos, números); sem API → só nome e logo → [[html-components#Dados da ONG]]
    pass.ts                        ← contrato visual e ordenação por esforço estimado
    adminUnlock.ts                 ← alvos de edição por opção/feature
    unlock.ts                      ← fonte única: requisito do passe → texto (badge, frase, o que falta)
    pagination.ts                  ← janela de páginas da barra de paginação (1, atual ± 1, última)
      PanelIntro.tsx
      KeyboardShortcutsHelp.tsx
      controls/
        PanelSection.tsx
        ColorField.tsx
        RangeField.tsx
        NumberField.tsx
        CheckboxField.tsx
        PointLightCard.tsx
    hooks/
      useKeyboardShortcuts.ts
      useDonations.ts
      useCustomizationCatalog.ts   ← catálogo 1×, conquistas atualizadas após pagamento
      useOwnedDonationIds.ts       ← edifícios locais da conta (posse e lista sem API de doações próprias)
      useMyClub.ts                 ← time do evento da conta, 1 pedido compartilhado (modal + telão), só sob demanda; modal relê ao abrir (`since`)
      useClubCatalog.ts            ← catálogo do evento (times, imagens, liga/desliga), 1 pedido compartilhado, só sob demanda; `refresh` fura o cache
    three/
      CitySceneCanvas.tsx
      CustomizationPreview.tsx     ← miniatura + preview 3D de formato/topo/LED (admin)
      BuildingPreview.tsx          ← edifício completo no modal, renderer só enquanto aberto
  scene/
    types.ts
    config/
      citySceneConfig.ts
      buildingConfig.ts
      textureConfig.ts
      groundConfig.ts
      horizonConfig.ts             ← linha reta por padrão
      terrainConfig.ts
      lightConfig.ts
      environmentConfig.ts
      reflectionConfig.ts
      blockLayoutConfig.ts
      uiVisibilityConfig.ts
    builders/
      createLightingRig.ts
      createGroundPlane.ts
      createTerrain.ts
      createRooftopMesh.ts
      createParapetMesh.ts         ← platibandas automáticas, 3 modelos instanciados
      createSignMesh.ts
      createEdgeLightMesh.ts
      createBuildingShapeMesh.ts   ← registro formato → builder + agrupamento por material (cena + admin; ordem original no foco transparente)
      createPreviewScene.ts        ← cena isolada de personalização/admin ou edifício completo/modal
      createTwistedBuildingMesh.ts
      createOctagonalBuildingMesh.ts
      createSetbackBuildingMesh.ts
      createTaperedBuildingMesh.ts
      createHearstBuildingMesh.ts
      createEmpireBuildingMesh.ts
      createTaipeiBuildingMesh.ts
      createOneTradeBuildingMesh.ts
      createYachthouseBuildingMesh.ts ← Yatchcasa: torres gêmeas de vidro azul-escuro, linhas douradas, embasamento bege
      createResidentialBuildingMesh.ts ← torre residencial com sacadas, vidro refletindo a cena
      createApartmentBuildingMesh.ts ← torre de reboco branco, janelas em grade, rasgo de sacadas
      createGourmetBuildingMesh.ts ← Varanda Gourmet: torre bege e creme, sacadas curvas, pilastras com rasgo
      createLoftBuildingMesh.ts    ← Loftifício: torre bege, faixas de pastilha verde, pilotis, portões
      createHologramMesh.ts
      createLedScreenMesh.ts       ← telão de LED numa fachada: posição sem cortar o prédio, shader de LED, ciclo de imagens
      loadEnvironment.ts
    managers/
      createDonationManager.ts
      createChunkManager.ts   ← referência arquitetural
    textures/
      facadeTextureManifest.ts  ← descobre pastas de textura (glob, sem THREE). `.low.webp` (mobile) > `.webp` > PNG/JPG > KTX2
      facadeTextureLoader.ts    ← carrega set PBR (lazy + async + cache)
      loadImageTexture.ts       ← ImageBitmap (decode fora da main thread) com fallback TextureLoader
      screenImageManifest.ts    ← key do telão `"<time>/<n>"` → `/api/club/images/<time>/<n>` (sem THREE, sem catálogo) → [[scene-textures#Imagens do telão]]
    hooks/
      useCityScene.ts
    runtime/
      createScenePreparer.ts      ← cache de variantes e uploads incrementais
      createFocusRenderer.ts      ← contexto HDR a 15% + selecionado em passe próprio → [[scene-runtime#createFocusRenderer.ts]]
      createCitySceneRuntime.ts
    utils/
      math.ts
      materials.ts
      lighting.ts
      random.ts
      instanceCulling.ts
      devAssertions.ts
      deviceTier.ts              ← `IS_LOW_TIER`: toque ou ≤4 núcleos/GB → cena leve, texturas 512
doc/
  seo.md                         ← auditoria, descoberta por IA e publicação
  index.md                       ← você está aqui (mapa da documentação)
  api/                           ← espelha src/api (camada de dados / doações)
    donation-api.md
    referral.md                  ← links, código, confirmação e compartilhamento
    customization-api.md         ← catálogo, conquistas do usuário, formatação do requisito
    contribution-api.md          ← simulação local + leitura/edição de perfil do edifício
  components/                    ← espelha src/components (interface React)
    html-components.md
    three-components.md
  scene/                         ← espelha src/scene (lógica 3D)
    engine/                      ← maquinaria que monta e roda a cena
      scene-runtime.md
      scene-hooks.md
      scene-managers.md
      scene-builders.md
      novo-edificio.md           ← guia: criar/editar modelo de edifício, render de avaliação, limpeza
      relatorio-desempenho-edificios.md ← relatório: lote de 10 mil edifícios de formato, causas medidas, recomendações
      scene-textures.md          ← texturas: manifesto, loader lazy/async/cache, pipeline WebP/KTX2, por-edifício
    foundation/                  ← base de dados consumida pelo engine
      scene-config.md
      scene-types.md
      scene-utils.md
  desingn-system/                ← regra visual de toda UI HTML (cena + /dale)
    desingn-system-index.md      ← cor, tipografia, assinatura de jogo, imagem, componentes, HUD, composição de página, desvios, proibido
    Cidoe Design System.html     ← fonte original do DS (bundle; abre no navegador)
  evento/                        ← evento dos times (transversal: api + lib + modal + telão)
    evento-times.md              ← link, fluxo, nada por cima, troca única, imagens, desempenho, time novo
  passe/                         ← gamificação (transversal: api + lib + admin + cena)
    passe-front.md               ← índice do módulo: contrato, estado, mapa
    passe-formatacao.md          ← src/lib/unlock.ts — requisito vira texto (fonte única)
    passe-admin-ui.md            ← tela onde admin define quanto custa cada personalização
    passe-cena.md                ← cadeado no painel do usuário (fase seguinte)
  admin/                         ← área admin do front (fora da cena 3D)
    componentes-html.md          ← base de UI: shadcn, tema, roteamento, componentes
    area-admin.md                ← login, dashboard, auth e API admin
    edificios-teste.md           ← gerar/excluir edifícios fictícios em massa
    personalizacoes.md           ← CRUD do catálogo de personalizações
    ibge.md                      ← vincular catálogo geográfico do IBGE
    usuarios.md                  ← listar contas, dar/tirar admin, excluir usuário; o que admin ganha
    ongs.md                      ← cadastro, foto, ativação e exclusão de ONGs
    evento-times-admin.md        ← painel /dale/times: evento liga/desliga, times e imagens do telão
```

## Fluxo da Aplicação

### 1. Entrada

- `src/main.tsx` → hidrata HTML público em produção; `createRoot` só para dev e casca vazia do admin.
- `src/App.tsx` → `BrowserRouter` + `AppContent` compartilhado com o build. Páginas públicas diretas; cena e rotas do admin lazy. Sessão da cena, cookies e toaster só após a hidratação; `SceneFallback` preserva apresentação pública durante o download. Cada área monta só a própria sessão ([[area-admin#Duas sessões (cena × painel)]]). Ver [[seo]].
- `/termos` e `/privacidade` → documentos legais públicos, fora de qualquer provider de sessão ([[termos-e-privacidade]]).
- Acesso público na cena → `AuthDialog`: e-mail → código, ou Google. Conta existente entra; conta nova confirma `name` + `username` (Google já sugere ambos) com o e-mail bloqueado na tela e marca a caixa de aceite dos termos. Login de conta existente não solicita novo aceite. O aviso de cookies é independente do cadastro e não bloqueia a navegação. Campo de indicação fica no rodapé do modal, escondido atrás de link sublinhado; `?ref=` já abre preenchido com preview. Ver [[area-admin#Login público na cena (passwordless)]] e [[referral]].

### 2. Container Principal

`src/components/CitySceneEditor.tsx` é o componente mais importante do lado React.

Ele guarda todos os estados:

- `buildingSettings`, `textureSettings`, `groundSettings`
- `lightSettings`
- `environmentSettings`, `reflectionSettings`, `horizonSettings`, `blockLayoutSettings`, `terrainSettings`
- `sceneStats`, `hoverInfo`
- `showControlPanel` — toggle do painel de configuração (escondido por padrão)
- `infoBuildingId` — edifício clicado; abre [[html-components#BuildingInfoModal.tsx|BuildingInfoModal]]
- `profileOngId` / `contributeOngId` — linha da ONG no card abre [[html-components#OngProfileDialog.tsx|OngProfileDialog]] (card fica por baixo); **Doar** fecha perfil e abre Contribuir com `initialOngId`
- `clubEvent` — modal do [[evento-times|evento dos times]] aberto (`?time=` do link, **Trocar time** = `pick`, ou resgate da escolha do visitante via `claimClub`, aberto como link); `closeClubEvent` tira `?time` da URL; `handleClubChosen` migra telões montados para o time novo. Enquanto aberto, saída e aviso de pré-lançamento esperam
- `infoIsOwn` / `viewingOthers` — edifício em foco é do usuário? Alheio → só visualização: card sem Administrar e nome/imagem, sem **Simular contribuição**
- `selectedBuildingId` — edifício em administração; beta: qualquer edifício, qualquer visitante (ver [[donation-api#Quem pode editar]])
- `buildingCustomizations` — `Map<donationId, BuildingCustomization>` com cor, formato (default/twisted/octagonal/setback/tapered/chrysler/hearst/empire/taipei/one-trade/yachthouse/residential/apartment/gourmet/loft), acessório de topo (holofotes, heliponto, jardim suspenso ou helicóptero com casco único, vidros integrados e rotores proporcionais), letreiro, LED de arestas e holograma cyberpunk. **Persistido**: nasce do snapshot, cada mudança grava em `donation.customization` no banco — ver [[donation-api#Personalização persistida]]
- Falha da gravação (armazenamento cheio/bloqueado) → toast por edifício, ver [[donation-api#Personalização persistida]]

E entrega para:

- [[three-components|CitySceneCanvas]] — monta a cena 3D
- [[html-components|CityControlPanel]] — mostra os controles (abre pelo ícone de engrenagem, que some quando o painel está aberto; fecha pelo "X" na barra de abas)
- [[html-components#BuildingManageDialog.tsx|BuildingManageDialog]] — informações e aparência do edifício selecionado, independente do pagamento. Abre pelo card → Administrar (só dono) ou pelo lápis flutuante.
- [[html-components#BuildingCustomizer.tsx|BuildingCustomizer]] — prévia 3D e barra de categorias permanecem visíveis enquanto apenas as opções rolam. Base escura com barra em anel infinito (janela âmbar no centro acompanha o nome ativo, vizinhas menores com seta, pontos embaixo); arrastar itens ou barra, rolar, clicar ou setas trocam categoria, com loop nos dois sentidos. Coluna única em qualquer tela. Aparência salva automaticamente; **Concluir** na base, ao lado de Aparência/Informações. `selectedCustomization` memoizado; `updateCustomization` compartilha estado e salvamento com a cidade. Menu/canvas montam somente na aba ativa.
- [[html-components#BuildingHeightInput.tsx|BuildingHeightInput]] — input de doação e layout
- [[html-components#BuildingLayoutCard.tsx|BuildingLayoutCard]] — card flutuante: modo de layout + quantos edifícios entram na cena

Também gerencia:

- Doações do backend via `useDonations` (snapshot cacheado + personalizações `no-store`) → `canvasRef.setDonations(donations)` quando `loadState.status === "ready"`. Ver [[donation-api]]
- Meus edifícios: modo dedicado (`myBuildingsOpen`) oculta interface geral e bloqueia rolagem. Card compacto no topo esquerdo (menor e com margem no mobile), setas só com ícones nas laterais, Personalizar/Ver como visitante com fundo no rodapé e X para restaurar interface/câmera. Ver como visitante troca rodapé por Voltar (seta), que fecha card e volta à navegação. Clique na cena também encerra o modo e restaura os componentes; chão limpa foco, outro edifício abre informações. Personalizar abre direto na Aparência. Revela fora de filtro/teto e aguarda rebuild com saída disponível. Conta/Pix permanecem montados. Lista completa continua no menu do avatar. Trocar conta/sair cancela foco; fechar detalhes/personalização mantém modo dedicado. Rebuild mantém administração se edifício continua visível.
- Contribuição no pré-lançamento: máximo 3 edifícios locais por conta/navegador, mínimo R$ 5; aumento mantém cidade e acumula ONGs. Confirmação grava somente localStorage; nunca cria cobrança ou edifício no banco. Ver [[contribution-api]].
- Teto de edifícios na cena (`visibleLimit`, padrão `null` = todos): ordena por valor desc e corta antes do `setDonations`, então o corte fica com as maiores doações. Controlado pelo [[html-components#BuildingLayoutCard.tsx|BuildingLayoutCard]]
- Doações manuais via `canvasRef.addDonation(value)` e `canvasRef.addDonations(entries)` (lote com formato sorteado)
- Foco em edifício via `canvasRef.focusOnDonation(id)` e `canvasRef.clearFocus()`
- Botão de editar flutuante (lápis, "Editar edifício"): só com edifício clicado em foco (`infoBuildingId`), fora de Meus edifícios/contribuição. Fica na lateral direita do edifício na tela; runtime manda posição a cada frame (`onFocusScreenPosition`) e editor grava `--focus-x`/`--focus-y`/`--focus-left` no `#city-scene` (sempre montado, guarda última posição), sem re-render — lápis e placa do [[html-components#BuildingInfoModal.tsx|BuildingInfoModal]] herdam. `clamp` no CSS mantém na tela, abaixo do HUD e acima do rodapé; < 900px, acima da folha do card (metade de baixo). Clique → `BuildingManageDialog` na aba Aparência (`manageTab`). Cálculo: [[scene-runtime#Sistema de foco]]
- Edição em tela ≥ 1024 px: `BuildingManageDialog` vira painel lateral logo à direita do centro, sem overlay, prévia nem aviso âmbar; barra de categorias em anel na base escura, opções em 3 colunas; alterações aparecem no edifício da cena. `onViewShiftChange` → `canvasRef.setViewShift(px)` desliza edifício para o lado do painel. Durante edição (`selectedBuildingId`): HUD do topo, gatilho de contribuição, seta da seção, engrenagem admin e etiqueta de hover somem; clique na cena não troca nem fecha edifício (órbita/zoom seguem). Abaixo de 1024 px: modal com prévia, como antes. [[html-components#BuildingManageDialog.tsx]]
- Personalização via `canvasRef.updateDonationCustomization(id, customization)`

### 3. Canvas 3D

[[three-components|CitySceneCanvas.tsx]] cria um `div` com `ref` e chama o hook [[scene-hooks|useCityScene]], que monta o renderer Three.js dentro do div.

### 4. Painel Lateral

[[html-components|CityControlPanel.tsx]] organiza os componentes do painel em abas. Não conhece Three.js — só atualiza estado React.

### 5. Hook da Cena

[[scene-hooks|useCityScene.ts]] conecta React com Three.js. Cria o runtime uma vez, depois sincroniza mudanças de estado chamando métodos do runtime.

### 6. Runtime da Cena

[[scene-runtime|createCitySceneRuntime.ts]] é o cérebro do Three.js. Orquestra scene, camera, renderer, controls, builders e managers.

Aba **Horizonte** → **Final do chão**: **Linha reta** (padrão), **Circular** ou **Quadrado (original)**. `groundEdgeMode` escolhe formato; `groundDistance` (20–2200, padrão 660) define distância à frente, raio ou meio lado. Reta acompanha direção da câmera e dimensiona laterais pelo frustum completo, evitando quinas mesmo em ultrawide ou distância curta. Névoa suaviza transição. `renderDistance` continua controlando câmera/céu; edifícios preservam controle próprio. Montanhas e chão da cidade (lotes, calçadas, postes, asfalto) seguem o horizonte (1.8·`far`), não o slider dos edifícios: raio menor desenha arco dentro da imagem e o chão parece encolher quando a câmera mexe. Pesquisa e limites em [[scene-builders#createGroundPlane.ts]]; integração em [[scene-runtime#Alcance visual e distância dos edifícios]].

## Diagrama de Fluxo

```mermaid
flowchart TD
    A[main.tsx] --> B[App.tsx]
    B --> C[CitySceneEditor]
    C --> D[CitySceneCanvas]
    C --> E[CityControlPanel]
    C --> F[BuildingHeightInput]
    C --> BI[BuildingInfoModal]
    C --> P[BuildingManageDialog]
    C --> BL[BuildingLayoutCard]
    D --> G[useCityScene]
    G --> H[createCitySceneRuntime]
    H --> I[createLightingRig]
    H --> J[createGroundPlane]
    H --> TR[createTerrain]
    H --> L[loadEnvironment]
    H --> M[createDonationManager]
    M --> N[createRooftopMesh]
    M --> O[createSignMesh]
    M --> Q[createEdgeLightMesh]
    M --> BS[createBuildingShapeMesh]
    BS --> T[createTwistedBuildingMesh]
    BS --> U[createOctagonalBuildingMesh]
    BS --> V[createSetbackBuildingMesh]
    BS --> W[createTaperedBuildingMesh]
    BS --> X[createHearstBuildingMesh]
    BS --> Y[createEmpireBuildingMesh]
    BS --> Z[createTaipeiBuildingMesh]
    BS --> OT[createOneTradeBuildingMesh]
    BS --> YC[createYachthouseBuildingMesh]
    BS --> RS[createResidentialBuildingMesh]
    BS --> AP[createApartmentBuildingMesh]
    BS --> GM[createGourmetBuildingMesh]
    BS --> LF[createLoftBuildingMesh]
    M --> HG[createHologramMesh]
    E --> C
    P --> C
```

## Fluxo de Personalização de Edifícios

```mermaid
flowchart LR
    Menu[Meus edifícios] --> Nav[Anterior/próximo na cidade, sem modal]
    Nav --> Focus[focusOnDonation, revela fora do filtro/teto]
    Nav --> |Ver como visitante| Info[BuildingInfoModal]
    Nav --> |Personalizar, aba Aparência| Panel[BuildingManageDialog]
    Click[Clique no edifício] --> Focus
    Click --> Info
    Focus --> |botão de editar na lateral, aba Aparência| Panel
    Info --> |Administrar, só dono| Panel[BuildingManageDialog]
    Panel --> |cor| UC[updateCustomization]
    Panel --> |formato| UC
    Panel --> |letreiro| UC
    Panel --> |topo| UC
    Panel --> |holograma| UC
    UC --> Runtime[runtime.updateDonationCustomization]
    Runtime --> DM[donationManager]
    DM --> |cor| IC[instanceColor]
    DM --> |formato| BS[createBuildingShapeMesh]
    BS --> SH["builder do formato<br/>twisted · octagonal · setback · tapered · chrysler<br/>hearst · empire · taipei · one-trade · yachthouse · residential · apartment · gourmet · loft"]
    DM --> |topo| RM[createRooftopMesh]
    DM --> |sign| SM[createSignMesh]
    DM --> |LED| EL[createEdgeLightMesh]
    DM --> |holograma| HM[createHologramMesh]
    Admin[Admin · Personalizações] --> CP[CustomizationPreview]
    CP --> PS[createPreviewScene]
    PS --> BS
    PS --> RM
    PS --> EL
```

## Onde Mexer?

| Objetivo                                         | Arquivo                                           |
| ------------------------------------------------ | ------------------------------------------------- |
| Alterar valor padrão dos prédios                 | [[scene-config]]                                  |
| Cor, fonte, borda em pixel, bisel, estilo de botão/campo | [[desingn-system-index]] · tokens em `src/index.css` · primitivos em `src/components/ui/` |
| Página fora da cena (fundo de pegadas, cabeçalho numerado, ritmo) | [[desingn-system-index#Composição de página]] |
| Foto, avatar, logo (proporção, moldura, carregando/erro, direção de foto) | [[desingn-system-index#Imagem]] · `src/components/ui/photo.tsx` · `src/components/ui/avatar.tsx` |
| App diverge do arquivo do DS (tamanho, mascote, dado faltando) | [[desingn-system-index#Desvios conscientes]] |
| Alterar a UI do painel de configuração           | [[html-components#CityControlPanel.tsx]]          |
| O que some com edifício de outra pessoa em foco  | `infoIsOwn` / `viewingOthers` em [[index#2. Container Principal]] · [[html-components#BuildingInfoModal.tsx]] |
| Botão de editar preso ao edifício em foco        | [[index#2. Container Principal]] (`CitySceneEditor`) · posição em [[scene-runtime#Sistema de foco]] |
| Campo encoberto pelo teclado no mobile           | [[html-components#Teclado no mobile]] · `src/hooks/useVisualViewport.ts` |
| Modal "Tem certeza que vai sair?" (visitante sem conta) | [[html-components#ExitIntentDialog.tsx]] · `src/lib/exitIntent.ts` |
| Aviso "Cidoe em pré-lançamento" (20 s após carregar, 1× por navegador) | [[html-components#ProjectStatusDialog.tsx]] · `src/lib/projectStatus.ts` |
| Granulado de render sob carga (padrão `0`)       | aba **tela** em [[html-components#CityControlPanel.tsx]] · `setGrain` em [[scene-runtime#Granulado (setGrain)]] |
| Menu do usuário (abas, perfil, edifícios, sair)    | [[html-components#GameMenu.tsx]]                  |
| Vídeo público / descoberta pelo Google | [[html-components#Página de vídeo (Video.tsx)]] · [[seo#Vídeo de apresentação e miniatura]] |
| Vídeo de apresentação sob demanda               | [[html-components#IntroVideoDialog.tsx]]          |
| Modo noite: toggle no menu do usuário            | [[area-admin#Modo noite (menu do usuário)]]       |
| Modo noite: céu escuro e estrelas                | [[scene-builders#loadEnvironment.ts]]             |
| Modo noite: luz, IBL e névoa                     | [[scene-runtime#Modo noite]] · `NIGHT_PRESET` em [[scene-config#environmentConfig.ts]] |
| Modo noite: janelas acesas na fachada            | [[scene-managers#Janelas acesas de noite]]        |
| Modo noite: brilho das janelas (slider)          | seção **Ambiente** → [[html-components#EnvironmentControls.tsx]] |
| Postes de luz nas ruas (quantidade, altura, luz) | [[scene-managers#Postes de Luz (rebuildStreetLamps)]] |
| Adicionar/alterar atalho de teclado              | [[html-components#Atalhos de teclado]]            |
| Mostrar/esconder componentes HTML, Contribuir, indicação, Meus edifícios e menu | aba **Tela** → [[scene-config#uiVisibilityConfig.ts]] |
| Ajustar distância dos edifícios à frente/atrás sem abrir painel | dois controles sem fundo no canto inferior esquerdo (admin) → [[html-components#HorizonControls.tsx]] |
| Trocar modo de layout (quadra × centro)          | [[html-components#BuildingLayoutCard.tsx]]        |
| Limitar quantos edifícios aparecem na tela       | [[html-components#BuildingLayoutCard.tsx]] · `visibleLimit` no `CitySceneEditor` |
| Visualizar/administrar edifícios próprios       | [[html-components#BuildingManageDialog.tsx]]    |
| Botão Contribuir / fluxo de contribuição         | [[html-components#ContributeDialog.tsx]]          |
| Busca de ONG / campo de valor / resumo da simulação     | [[html-components#ContributeDialog.tsx]] · `src/lib/moneyInput.ts` · `scripts/check-contribution.mjs` |
| Modal de contribuição: etapas, validação, pergunta de saída, animação, visual | [[html-components#ContributeDialog.tsx]] · [[desingn-system-index#Modal de contribuição (6.7)]] · `src/components/html/donate/ContributeDialog.tsx` · `DonationArt.tsx` |
| Dados da ONG no modal (cidade, bio, fotos, números) / Ver perfil / `initialOngId` | [[html-components#Dados da ONG]] · `src/lib/ongProfile.ts` · `src/api/ongApi.ts` |
| Pagamento simulado / persistência local | [[contribution-api]]                            |
| Edifício do usuário aparecer no login            | [[donation-api#Edifícios do usuário no login]]    |
| Imagem, nome e descrição do edifício             | [[html-components#BuildingProfileForm.tsx]]       |
| Card de info do prédio / quem pode editar        | [[html-components#BuildingInfoModal.tsx]] · [[donation-api#Quem pode editar]] |
| Perfil público da ONG (modal, estados, Doar)     | [[html-components#OngProfileDialog.tsx]] · `src/components/html/OngProfileDialog.tsx` · `src/api/ongApi.ts` |
| Personalização salvar/carregar do banco          | [[donation-api#Personalização persistida]]        |
| Entender de onde vêm as opções de personalização | [[customization-api]]                             |
| Cadastrar/ativar cores e opções (admin)          | [[personalizacoes]]                               |
| Entender a gamificação inteira                   | [[passe-front]]                                   |
| Definir quanto doar/indicar pra liberar (admin)  | [[passe-admin-ui#Dialog de liberação]]            |
| Ver a curva inteira de conquistas (admin)        | [[passe-admin-ui#Visão Passe]]                    |
| Abrir exemplos dos modais de conquista e escolha (admin) | [[passe-admin-ui#Exemplos de notificações]] · [[primeiros-inscritos]] |
| Reutilizar a trilha visual para usuários         | [[html-components#PassTrack.tsx]]                |
| Mudar o texto do requisito ("R$ 50 + 3 indicações") | [[passe-formatacao]]                           |
| Colocar cadeado na cena / painel do usuário      | [[passe-cena]]                                    |
| Trocar textura da fachada (UI) / entender loading | [[scene-textures]] · aba **texturas** → [[html-components#TextureControls.tsx]] |
| Cadastrar textura nova (dropar pasta + `npm run textures:webp` + admin) | [[scene-textures#Pipeline WebP]] · [[personalizacoes]] |
| Textura por edifício (usuário escolhe a dele)    | [[scene-textures#Por edifício]] · [[html-components#BuildingManageDialog.tsx]] |
| Textura sorteada por edifício (cidade variada)   | [[scene-textures#Sorteio por edifício]] · [[scene-managers#Grupos de fachada]] |
| Mexer no pipeline WebP (qualidade, variante 512 mobile, HDRI) | [[scene-textures#Pipeline WebP]] · `scripts/encode-webp.mjs` |
| Mexer no pipeline KTX2 (codec, tamanho, qualidade) | [[scene-textures#Pipeline KTX2 (fallback, fora do caminho padrão)]] · `scripts/encode-ktx2.mjs` |
| Página de loading / velocidade da home (PageSpeed): loading no HTML, fontes, GSI sob demanda, cache nginx | [[html-components#Carregamento inicial (casca)]] · `index.html` · `docker/nginx.conf` |
| Medir tempo até a cidade abrir (antes/depois) | `scripts/measure-city-load.mjs` · marcas `cidoe:dados`, `cidoe:doacoes-aplicadas`, `cidoe:cidade-pronta` · [[html-components#InitialLoading.tsx]] |
| Modo leve mobile (`IS_LOW_TIER`: texturas 512, céu 2K, DPR/FPS) | `src/scene/utils/deviceTier.ts` · [[scene-textures]] · [[scene-runtime]] |
| Alterar o canvas ou a ligação com o hook         | [[three-components]]                              |
| Alterar fórmulas de luz, clamp ou material       | [[scene-utils]]                                   |
| Mexer no cull de distância do chão (quadra, calçada, poste, asfalto) | [[scene-utils#`instanceCulling.ts`]] · [[scene-managers#Cull do chão da cidade]] |
| Mexer no cull de distância das montanhas         | [[scene-builders#createTerrain.ts]]               |
| Alterar criação do chão, grid, luzes ou ambiente | [[scene-builders]]                                |
| Alterar o relevo procedural (terreno verde)      | [[scene-builders#createTerrain.ts]]               |
| Alterar valores padrão do relevo                 | [[scene-config#terrainConfig.ts]]                 |
| Alterar a UI dos controles de relevo (aba **terreno**) | [[html-components#TerrainControls.tsx]]     |
| Alterar acessórios de topo                       | [[scene-builders#createRooftopMesh.ts]]           |
| Alterar platibandas automáticas                  | [[scene-builders#createParapetMesh.ts]]           |
| Alterar letreiros de fachada (signs)             | [[scene-builders#createSignMesh.ts]]              |
| Alterar LED de arestas                           | [[scene-builders#createEdgeLightMesh.ts]]         |
| Ajustar luz do LED nos vizinhos (intensidade, alcance, nº de luzes) | [[scene-managers#Fora do reflexo, dentro da luz]] |
| Alterar holograma cyberpunk                      | [[scene-builders#createHologramMesh.ts]]          |
| Adicionar formato de edifício novo               | [[scene-builders#createBuildingShapeMesh.ts]] + [[scene-types#BuildingShape]] |
| Ver formato/topo/LED em 3D no admin              | [[personalizacoes#Preview 3D: Formato, Topo e LED]] · [[three-components#CustomizationPreview.tsx]] |
| Dar preview 3D a outra categoria do catálogo     | `PREVIEW_KIND` em `src/lib/pass.ts` + [[scene-builders#createPreviewScene.ts]] |
| Alterar torre torcida (twisted)                  | [[scene-builders#createTwistedBuildingMesh.ts]]   |
| Alterar torre octogonal (octagonal)              | [[scene-builders#createOctagonalBuildingMesh.ts]] |
| Alterar torre setback (setback)                  | [[scene-builders#createSetbackBuildingMesh.ts]]   |
| Alterar torre afunilada (tapered)                | [[scene-builders#createTaperedBuildingMesh.ts]]   |
| Alterar torre Hearst (hearst)                    | [[scene-builders#createHearstBuildingMesh.ts]]    |
| Alterar torre Empire State (empire)              | [[scene-builders#createEmpireBuildingMesh.ts]]    |
| Alterar torre Taipei 101 (taipei)                | [[scene-builders#createTaipeiBuildingMesh.ts]]    |
| Alterar torres Yatchcasa (yachthouse)            | [[scene-builders#createYachthouseBuildingMesh.ts]] |
| Criar/editar modelo de edifício, avaliar visual, limpar ao fim | [[novo-edificio]] · `scripts/render-building.mjs` |
| Telão de LED (posição, shader, ciclo, imagens do evento, faixa do nome) | [[scene-builders#createLedScreenMesh.ts]] · [[scene-managers#Telões de LED]] · [[scene-textures#Imagens do telão]] |
| Evento dos times: link `?time=`, modal, troca única, nada por cima | [[evento-times]] · [[html-components#ClubEventDialog.tsx]] · `src/lib/clubs.ts` |
| Recompensa do visitante (escolha antes do login, resgate depois) | [[evento-times#Recompensa do visitante]] · `src/lib/clubPending.ts` · `AuthMenu` (`onClubClaim`) |
| Adicionar time, imagens, ligar/desligar o evento, copiar link | [[evento-times-admin]] · `src/pages/admin/Clubs.tsx` (painel `/dale/times`) |
| Ver quem tem time / tirar o time do coração de um usuário (teste: refazer a 1ª escolha) | [[evento-times-admin#Aba Torcedores]] · `src/pages/admin/Clubs.tsx` |
| Medir desempenho da cena / custo de um formato (antes e depois de mexer) | [[relatorio-desempenho-edificios]] · `scripts/measure-scene-performance.mjs` · `scripts/measure-building-geometry.mjs` |
| Alterar torre residencial com sacadas (residential) | [[scene-builders#createResidentialBuildingMesh.ts]] |
| Alterar torre de reboco com janelas (apartment)  | [[scene-builders#createApartmentBuildingMesh.ts]] |
| Alterar torre Varanda Gourmet (gourmet)          | [[scene-builders#createGourmetBuildingMesh.ts]] |
| Alterar torre Loftifício (loft)                  | [[scene-builders#createLoftBuildingMesh.ts]]    |
| Alterar torre One Trade (one-trade)              | [[scene-builders#createOneTradeBuildingMesh.ts]]  |

| Alterar torre Chrysler (chrysler) | [[scene-builders#createChryslerBuildingMesh.ts]] |
| Carregar/buscar doações do backend | [[donation-api]] |
| Filtrar doações por região/UF/cidade/ONG | [[donation-api]] |
| Overlay de carregamento / barra de filtros | [[html-components]] |
| ONGs e contribuições abaixo da cena | [[html-components#DonationInfoSection.tsx]] |
| Card de ONG da home (visual, hover, clique → perfil) | [[html-components#OngCard.tsx]] · [[desingn-system-index#Card da home (CardOng)]] |
| SEO, bots de IA, sitemap, autoria e IndexNow | [[seo]] · `src/lib/seo.ts` · `scripts/prerender.mjs` |
| Menu público e redes sociais do criador | [[html-components#Menu público (PublicPageNav.tsx)]] · `src/pages/About.tsx` · `CREATOR_SOCIAL_PROFILES` em `src/lib/seo.ts` |
| Alterar geração dos prédios de doação | [[scene-managers]] |
| Alterar loteamento / lotes vazios / asfalto | [[scene-managers#Loteamento e Lotes Vazios]] |
| Ajustar destaque da quadra central (escala/altura das torres, prédio do centro) | [[scene-managers#Destaque da Quadra Central]] |
| Alterar calçada / faixa central / cruzamentos | [[scene-managers#Rede de Estradas (Asfalto)]] |
| Alterar postes de luz das ruas | [[scene-managers#Postes de Luz (rebuildStreetLamps)]] |
| Trocar a cor das quadras (UI) | aba **geral** → seção Quadras → [[html-components#CityControlPanel.tsx]] |
| Trocar cor/altura da calçada (UI) | aba **geral** → seção Calçada → [[html-components#CityControlPanel.tsx]] |
| Alterar o ciclo completo da cena | [[scene-runtime]] |
| Ajustar reflexo dos prédios (probe do envMap) | [[scene-runtime#Probe de reflexo (envMap dos prédios)]] |
| Controlar reflexo pela UI (posição, qualidade, cadência) | aba **reflexo** → [[html-components#ReflectionControls.tsx]] |
| Mudar a direção do reflexo (reflexo só nas laterais) | aba **reflexo** → seção Direção do reflexo → [[scene-runtime#Probe de reflexo (envMap dos prédios)]] |
| Entender o contrato dos dados | [[scene-types]] |
| Entender como React sincroniza com Three.js | [[scene-hooks]] |
| Mexer na UI/tema/componentes do admin | [[componentes-html]] |
| Mexer no login, dashboard ou auth do admin | [[area-admin]] |
| Mexer no login do painel / sessão admin (`token_admin`) | [[area-admin#AdminAuthProvider]] · guarda em [[area-admin#RequireAdmin]] |
| Sessão da cena vs painel (cookies, providers, 401) | [[area-admin#Duas sessões (cena × painel)]] |
| Botão de login + modal passwordless na cena | [[area-admin#Login público na cena (passwordless)]] |
| Texto dos Termos de Uso / Política de Privacidade | `src/pages/legal/Terms.tsx` · `Privacy.tsx` → [[termos-e-privacidade]] |
| Mudar versão dos termos registrada no cadastro, controlador, e-mail de contato | `src/lib/legal.ts` → [[termos-e-privacidade#Mudar os termos]] |
| Caixa de aceite no cadastro / aviso de cookies | [[html-components#TermsConsent.tsx]] · [[html-components#CookieNotice.tsx]] · [[termos-e-privacidade#Aceite no cadastro]] |
| Google Analytics / consentimento / medição das rotas SPA | `src/lib/analytics.ts` · `src/main.tsx` → [[termos-e-privacidade#Google Analytics]] |
| Onboarding do 1º login (cidade, como conheceu, pular) | [[html-components#OnboardingDialog.tsx]] · [[area-admin#Perfil progressivo (onboarding)]] |
| Campo Cidade (busca) / chips "Como conheceu?" | [[html-components#ProfileDetailsFields.tsx]] · busca em `src/lib/citySearch.ts` |
| Rótulos das origens ("Instagram", "Uma ONG"…) | `DISCOVERY_LABELS` em [[html-components#ProfileDetailsFields.tsx]] |
| Gerenciar ONGs: nome, foto, status e exclusão | [[ongs]] |
| Gerenciar evento dos times: ligar/desligar, times, imagens, link | [[evento-times-admin]] |
| Gerar/excluir edifícios fictícios em massa (admin) | [[edificios-teste]] |
| Vincular catálogo do IBGE (regiões/estados/municípios) | [[ibge]] |
| Colocar um usuário como admin | [[usuarios]] |
| Excluir um usuário e todos os dados dele | [[usuarios#Excluir usuário]] |
| Entender o que admin libera (personalização sem cadeado) | [[usuarios#O que admin ganha]] · [[passe-cena]] |
| Adicionar rota ou página no admin | [[componentes-html#Roteamento]] |
| Adicionar primitivo shadcn (`bun run ui:add <nome>`) | [[componentes-html#Adicionar primitivo shadcn]] |
| Mostrar aviso/erro temporário (toast) | [[componentes-html#Notificações (toast)]] |

## Ordem de Leitura Recomendada

1. `src/App.tsx`
2. `src/components/CitySceneEditor.tsx`
3. [[html-components]]
4. [[three-components]]
5. [[scene-hooks]]
6. [[scene-runtime]]
7. [[scene-managers]]
8. [[scene-builders]]
9. [[scene-config]]
10. [[scene-utils]]

Visual (antes de mexer em qualquer UI): [[desingn-system-index]]

Gamificação (transversal, ler à parte): [[passe-front]] → [[passe-formatacao]] → [[passe-admin-ui]] → [[passe-cena]]

## Ideia Central da Arquitetura

```
React  → estado e interface
Three.js → renderização 3D
config   → valores padrão
types    → contratos
utils    → funções puras
builders → peças isoladas da cena
managers → partes complexas com estado interno
runtime  → orquestra tudo
hooks    → ponte React ↔ runtime
```

> [!tip] Padrões do projeto
>
> - **Factory functions** em vez de classes (`create*()`)
> - **Dispose explícito** — todo recurso Three.js tem cleanup
> - **InstancedMesh** para performance nos prédios
> - **Seeded random** para geração determinística por posição
> - **Texto de interface enxuto** — label diz o que é; descrição só quando label não basta,
>   uma frase curta e direta. Sem descrição decorativa nem explicação longa.

## Recompensas por indicação (primeiros inscritos)

- [[primeiros-inscritos]] — página `/dale/primeiros-inscritos`; etapas por meta de cadastros indicados, uma escolha por etapa, sem contribuição do indicado; limite de inscritos opcional.
- `src/pages/admin/EarlySignups.tsx` — gestão; `src/api/admin/admin.routes.ts` + `admin.types.ts` — contrato.
- Cena: `RewardDialog` (escolha) + aba Indicações do `GameMenu`; `chooseSignupReward` em `customizationApi.ts` → [[customization-api#Escolha por indicação]]. Backend valida tudo.
- `scripts/check-customization-access.mjs` — verifica presente permanente, requisitos e sessão ausente.

## Passe: doação ou indicação

Quatro modalidades: doação, indicação, doação + indicação (`all`) e doação ou indicação (`any`). Editor compartilhado, cartões e textos seguem o modo. Ver [[passe-admin-ui]] e [[passe-formatacao]].

## Balanceamento inicial do Passe

[[passe-balanceamento]] — regras aplicadas, faixas editoriais e ordenação por esforço: doação, indicação, AND e OR.

## Verificação de desempenho mobile

`node scripts/check-mobile-performance.mjs` verifica buffers, GIFs, preparo de shaders e cache incremental sem GPU/servidor. `check-building-textures.mjs` cobre frustum/picking lógico, reflexos e LEDs; `check-horizon.mjs` cobre horizonte, FPS real e suspensão por visibilidade. Implementação: [[scene-runtime#Visibilidade e preparo incremental (mobile)]], [[scene-managers#Culling espacial e atualizações incrementais]], [[scene-textures]]. `check-scene-stats.mjs` cobre o feedback React público/admin. Medição USB do foco e limites observados no Android: [[scene-runtime#Validação do foco no Android]].

## Teste local de envio de e-mail

Admin → Dashboard → **Testes locais → Enviar e-mails pela Zoho**. Novo `src/components/admin/LocalEmailSettings.tsx`: switch do design system, leitura inicial, gravação sem otimismo, erro/retry e bloqueio enquanto salva. `Dashboard.tsx` monta só com `import.meta.env.DEV`: produção não mostra nem consulta configuração.

API: `getLocalEmailSettings()` / `saveLocalEmailSettings(enabled)` em `src/api/admin/admin.routes.ts`; `GET`/`PUT /admin/dashboard/local-email`, sessão admin, flag persistida no backend (migration 0029). Desligada por padrão; produção recusa alterações e ignora flag. Local envia pela Zoho quando ligada, mantendo código no card (`AUTH_DEBUG_CODE=1`).

Verificação sem servidor/navegador: `node scripts/check-local-email.mjs` — carregamento, ativar/desativar, erro, retry e gravação pendente.
