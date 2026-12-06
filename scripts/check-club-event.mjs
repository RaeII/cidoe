// node scripts/check-club-event.mjs — evento dos times, sem servidor/navegador.
// Confere: contrato com o back (formato do slug e da key do telão, teto de imagens, se ../cidoa-back
// existir); key do telão → URL da API; catálogo (lib/clubs.ts): busca sem acento só com ativos, time
// do link, troca por posição; escolha guardada do visitante (lib/clubPending: validade, valor
// corrompido, storage bloqueado); e o modal real (ClubEventDialog) em todos os estados: catálogo
// carregando/erro, evento desligado, visitante escolhe → login com a recompensa (desktop ao lado,
// mobile antes) → resgate sozinho ao entrar, resgate depois do login fora do modal (pede o Sim de novo:
// computador compartilhado) com conta sem time, com outro time, troca usada, falha passageira (escolha
// fica), definitiva (sai), evento encerrado (403: tela própria, relê o catálogo) e time que saiu (400:
// relê o catálogo), Trocar time (lista) sem mexer na escolha guardada, carregando, erro, oferta, lista,
// meu time, conquista, troca usada, time inativo, 409 e fechar durante o salvamento; useMyClub relê ao
// abrir o modal (time escolhido em outro aparelho) sem apagar o telão; e a
// recompensa (conquista e "já é seu time"): exemplo no telão (BuildingPreview lazy, parado, primeiras
// imagens do time sobre o visual do edifício alvo, grade sem WebGL) e o destino (Montar telão, Erguer
// edifício, Voltar ao telão) que consome a escolha guardada.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import * as React from "react";
import { build } from "esbuild";
import ts from "typescript";

const nativeRequire = createRequire(import.meta.url);
async function bundle(path) {
  const { outputFiles } = await build({ entryPoints: [path], bundle: true, format: "cjs", platform: "node", write: false });
  const module = { exports: {} };
  new Function("module", "exports", outputFiles[0].text)(module, module.exports);
  return module.exports;
}
// localStorage em memória (Node não tem): `blocked` simula navegador que recusa o storage.
const store = new Map();
const storage = { blocked: false };
for (const [name, fn] of Object.entries({
  getItem: (key) => store.has(key) ? store.get(key) : null,
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
})) storage[name] = (...args) => { if (storage.blocked) throw new Error("SecurityError"); return fn(...args); };
globalThis.localStorage = storage;
const clubs = await bundle("src/lib/clubs.ts");
const pending = await bundle("src/lib/clubPending.ts");
const manifest = await bundle("src/scene/textures/screenImageManifest.ts");
const SCREEN_MAX_IMAGES = Number(readFileSync("src/scene/types.ts", "utf8").match(/SCREEN_MAX_IMAGES = (\d+);/)[1]);

// --- Contrato com o back: mesmo formato de slug, de key do telão e mesmo teto de imagens ---
const regexIn = (file, name) => {
  const found = readFileSync(file, "utf8").match(new RegExp(`${name} = (/.+/);`))?.[1];
  assert.ok(found, `${name} não encontrado em ${file}`);
  return found;
};
const frontSlug = regexIn("src/pages/admin/Clubs.tsx", "SLUG");
const frontKey = regexIn("src/scene/textures/screenImageManifest.ts", "KEY");
const back = "../cidoa-back";
if (existsSync(back)) {
  assert.equal(regexIn(`${back}/src/modules/club/schema/club.schema.ts`, "CLUB_SLUG"), frontSlug, "Formato do slug: painel ≠ back");
  assert.ok(readFileSync(`${back}/migrations/0033_club_catalog.sql`, "utf8").includes(`slug ~ '${frontSlug.slice(1, -1)}'`), "Formato do slug: painel ≠ CHECK do banco");
  assert.equal(regexIn(`${back}/src/modules/donation/schema/donation.schema.ts`, "SCREEN_IMAGE_KEY"), frontKey, "Key do telão: cena ≠ back");
  const max = (file, name) => {
    const found = readFileSync(file, "utf8").match(new RegExp(`${name} = (\\d+)`))?.[1];
    assert.ok(found, `${name} não encontrado em ${file}`);
    return found;
  };
  assert.equal(max("src/pages/admin/Clubs.tsx", "MAX_IMAGES"), max(`${back}/src/modules/admin/club-event/schema/admin-club-event.schema.ts`, "CLUB_MAX_IMAGES"), "Teto de imagens: painel ≠ back");
  console.log("Contrato com o back: slug, key do telão e teto de imagens OK.");
} else console.log("(back ausente: contrato com o back pulado)");

// --- Key do telão: formato fechado, nada de caminho; URL da API sem versão ---
assert.equal(manifest.getScreenImageUrl("gremio/1"), "/api/club/images/gremio/1");
assert.equal(manifest.getScreenImageUrl("sao-paulo/12"), "/api/club/images/sao-paulo/12");
for (const bad of ["gremio/0", "gremio/01", "gremio/1000", "../gremio/1", "gremio/1/../../x", "GREMIO/1", "escudo-pixelado-do-gremio", "", "gremio/1.webp", "/gremio/1", "gremio/1?v=2"]) {
  assert.equal(manifest.getScreenImageUrl(bad), null, `Key aceita: ${bad}`);
}
console.log("Key do telão: formato e URL da API OK.");

// --- Catálogo: time do link, imagens, busca (só ativos), troca por posição ---
const team = (slug, name, numbers = [1, 2, 3], isActive = true) => ({
  slug, name, isActive, thumbUrl: `/api/club/images/${slug}/${numbers[0]}/thumb?v=1`,
  images: numbers.map((n) => ({ key: `${slug}/${n}`, url: `/api/club/images/${slug}/${n}?v=1` })),
});
const fixture = [
  team("chapecoense", "Chapecoense"), team("flamengo", "Flamengo"), team("gremio", "Grêmio"),
  team("ponte-preta", "Ponte Preta"), team("santos", "Santos", [1, 2, 3], false), team("sao-bernardo", "São Bernardo"),
  team("sao-caetano", "São Caetano"), team("sao-jose-rs", "São José-RS"), team("sao-luiz-ijui", "São Luiz"),
  team("sao-paulo", "São Paulo", [2, 5, 9]), team("vasco", "Vasco", [1, 2]),
  { ...team("athletico-pr", "Athletico Paranaense"), nickname: "Furacão" }, team("atletico-mg", "Atlético Mineiro"),
];
const activeCount = fixture.filter((club) => club.isActive).length;
assert.equal(clubs.findClub(fixture, " Gremio "), fixture[2], "Slug do link normaliza caixa/espaço");
assert.equal(clubs.findClub(fixture, "santos")?.isActive, false, "Inativo segue achável (quem torce mantém)");
assert.equal(clubs.findClub(fixture, "time-inexistente"), null);
assert.equal(clubs.findClub(fixture, null), null);
assert.deepEqual(clubs.clubImages(clubs.findClub(fixture, "sao-paulo")).map((image) => [image.key, image.label]),
  [["sao-paulo/2", "São Paulo, imagem 1"], ["sao-paulo/5", "São Paulo, imagem 2"], ["sao-paulo/9", "São Paulo, imagem 3"]], "Rótulo pela posição, não pelo número");
const names = (query) => clubs.searchClubs(fixture, query).map((club) => club.name);
assert.equal(names("").length, activeCount);
assert.ok(!names("").includes("Santos") && !names("santos").length, "Time inativo na lista");
assert.deepEqual(names("sao").slice(0, 5), ["São Bernardo", "São Caetano", "São José-RS", "São Luiz", "São Paulo"], "Sem acento e prefixo primeiro");
assert.ok(names("preta").includes("Ponte Preta"), "Prefixo de palavra do meio");
assert.equal(names("GRÊMIO")[0], "Grêmio");
assert.deepEqual(names("zzz"), []);
assert.ok(names("ense").includes("Chapecoense"), "Trecho no meio entra depois");
assert.deepEqual(names("atletico"), ["Athletico Paranaense", "Atlético Mineiro"], "\"atletico\" acha Athletico (th = t)");
assert.deepEqual(names("furacao"), ["Athletico Paranaense"], "Busca pelo apelido");
const remap = (keys, slug) => clubs.remapScreenImages(fixture, keys, slug);
assert.deepEqual(remap(["gremio/3", "gremio/1"], "flamengo"), ["flamengo/3", "flamengo/1"], "Mesma posição, ordem mantida");
assert.deepEqual(remap(["gremio/3", "gremio/2"], "sao-paulo"), ["sao-paulo/9", "sao-paulo/5"], "Posição, não número (buracos)");
assert.deepEqual(remap(["sao-paulo/9", "sao-paulo/2"], "gremio"), ["gremio/3", "gremio/1"]);
assert.deepEqual(remap(["gremio/3", "gremio/1"], "vasco"), ["vasco/1"], "Time novo com menos imagens perde a posição");
assert.deepEqual(remap(["gremio/7", "time-inexistente/1", "gremio/2"], "flamengo"), ["flamengo/2"], "Imagem fora do catálogo sai");
assert.deepEqual(remap(["flamengo/2", "flamengo/1"], "flamengo"), ["flamengo/2", "flamengo/1"], "Idempotente");
assert.deepEqual(remap([], "flamengo"), []);
console.log("Catálogo: link, rótulos, busca só com ativos, troca por posição OK.");

// --- Escolha guardada do visitante: validade, valor estranho, storage bloqueado ---
const PENDING_KEY = "cidoe:club-pending";
store.clear();
assert.equal(pending.readPendingClub(), null);
pending.savePendingClub("gremio", 1_000);
assert.equal(pending.readPendingClub(1_000 + pending.PENDING_CLUB_TTL_MS - 1), "gremio", "Escolha sumiu antes da validade");
assert.equal(pending.readPendingClub(1_000 + pending.PENDING_CLUB_TTL_MS), null, "Escolha vencida voltou");
assert.equal(store.has(PENDING_KEY), false, "Escolha vencida ficou no storage");
for (const bad of ['{"club":1,"at":1}', '"gremio"', "[]", '{"club":"gremio"}']) {
  store.set(PENDING_KEY, bad);
  assert.equal(pending.readPendingClub(), null, `Valor estranho aceito: ${bad}`);
}
store.set(PENDING_KEY, "{corrompido");
assert.equal(pending.readPendingClub(), null, "JSON corrompido quebrou a leitura");
pending.savePendingClub("gremio");
pending.clearPendingClub();
assert.equal(pending.readPendingClub(), null);
storage.blocked = true;
assert.doesNotThrow(() => { pending.savePendingClub("gremio"); pending.clearPendingClub(); }, "Storage bloqueado quebrou");
assert.equal(pending.readPendingClub(), null);
storage.blocked = false;
store.clear();
console.log("Escolha guardada: validade, valor estranho/corrompido, storage bloqueado OK.");

// --- Modal real ---
const jsx = nativeRequire("react/jsx-runtime");
const source = readFileSync("src/components/club/ClubEventDialog.tsx", "utf8");
const js = ts.transpileModule(source, { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const settle = () => new Promise(setImmediate);
const text = (node) => {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(text).join("");
  return React.isValidElement(node) ? text(node.props.children) : "";
};
const find = (node, predicate) => {
  if (Array.isArray(node)) return node.flatMap((child) => find(child, predicate));
  if (!React.isValidElement(node)) return [];
  return [...(predicate(node) ? [node] : []), ...find(node.props.children, predicate)];
};

// Recompensa que o editor passa: visual do edifício alvo e destino (rótulos do CitySceneEditor).
const LOOK = Object.freeze({ color: "#123456", buildingShape: "twisted", screenSide: "left", screenImages: Object.freeze(["flamengo/1"]), screenLabel: "nickname" });
const TEXTURES = { facade: "tijolo" };
const REWARD_LABEL = { back: "Voltar ao telão", screen: "Montar telão", build: "Erguer edifício" };
const REWARD_TEXT = { back: "Imagens do time para o telão do seu edifício.", screen: "Imagens do time para o telão do seu edifício.", build: "Erga um edifício para exibir o time no telão." };

function mount({ user = { id: 7 }, authLoading = false, mine: mineInit = {}, initialClub = null, startPicking, gate, choose,
  mobile = false, catalog = { isActive: true, clubs: fixture }, catalogError = null, reward: action = "screen" } = {}) {
  const auth = { user, isLoading: authLoading };
  const props = { gate };
  const slots = [];
  let cursor = 0;
  const calls = { choose: [], chosen: [], retry: 0, close: 0, catalogRetry: 0, catalogRefresh: 0, use: 0, preview: [] };
  const reward = { action, label: REWARD_LABEL[action], look: LOOK, textureSettings: TEXTURES, onUse: () => { calls.use += 1; } };
  const mine = { club: null, canChange: true, ready: true, error: null, ...mineInit,
    retry: () => { calls.retry += 1; },
    async choose(slug) {
      calls.choose.push(slug);
      if (choose) await choose(slug);
      Object.assign(mine, { club: slug, canChange: mine.club === null ? true : false });
    },
  };
  const context = { exports: {}, require: (name) => {
    const modules = {
      react: { ...React, useState(initial) {
        const index = cursor++;
        if (!(index in slots)) slots[index] = typeof initial === "function" ? initial() : initial;
        return [slots[index], (value) => { slots[index] = typeof value === "function" ? value(slots[index]) : value; }];
      }, useEffect: (effect) => { effect(); }, useEffectEvent: (fn) => fn, useMemo: (fn) => fn(),
      // Chunk lazy: `load` fica no componente; ui.preview() carrega e renderiza como o Suspense faria.
      lazy: (load) => Object.assign(() => assert.fail("Prévia renderizada sem carregar o chunk"), { load }) },
      "react/jsx-runtime": jsx,
      "@/scene/types": { SCREEN_MAX_IMAGES },
      "@/components/three/BuildingPreview": { BuildingPreview: (props) => { calls.preview.push(props); return null; } },
      "@/api/http": { ApiError },
      "@/hooks/useAuth": { useAuth: () => auth },
      "@/hooks/use-mobile": { useIsMobile: () => mobile },
      "@/lib/clubPending": pending,
      "@/components/IntroVideoDialog": { SplitDialogContent: "SplitDialogContent" },
      "@/components/hooks/useMyClub": { useMyClub: () => mine },
      "@/components/hooks/useClubCatalog": { useClubCatalog: () => ({ catalog, error: catalogError, retry: () => { calls.catalogRetry += 1; },
        refresh: () => { calls.catalogRefresh += 1; } }) },
      "@/lib/clubs": clubs,
      "@/lib/utils": { cn: (...classes) => classes.filter(Boolean).join(" ") },
      "@/components/pass/RewardConfetti": { RewardConfetti: "RewardConfetti" },
      "@/components/ui/button": { Button: "Button" },
      "@/components/ui/input": { Input: "Input" },
      "@/components/ui/pixel-icon": { BlockLoader: "BlockLoader", ErrorMark: "ErrorMark", PixelArrow: "PixelArrow", PixelCheck: "PixelCheck" },
      "@/components/ui/dialog": Object.fromEntries(["Dialog", "DialogContent", "DialogDescription", "DialogTitle"].map((name) => [name, name])),
    };
    assert.ok(name in modules, `Import não previsto: ${name}`);
    return modules[name];
  } };
  vm.runInNewContext(js, context);
  const Dialog = context.exports.default;
  const render = () => {
    cursor = 0;
    return Dialog({ initialClub, startPicking, gate: props.gate, loginPanel: React.createElement("AuthPanel"), onChosen: (remap) => calls.chosen.push(remap), reward, onClose: () => { calls.close += 1; } });
  };
  const ui = {
    tree: render(), calls, mine, auth, props,
    render() { ui.tree = render(); return ui; },
    title: () => text(find(ui.tree, (node) => node.type === "DialogTitle")),
    buttons: () => find(ui.tree, (node) => node.type === "Button"),
    button: (label) => {
      const found = ui.buttons().find((node) => text(node.props.children).includes(label));
      assert.ok(found, `Botão "${label}" ausente em "${ui.title()}"`);
      return found;
    },
    has: (label) => ui.buttons().some((node) => text(node.props.children).includes(label)),
    images: () => find(ui.tree, (node) => node.type?.name === "ClubImages").map((node) => node.props.club.slug),
    /** Exemplo da recompensa (conquista, já é seu time): time mostrado no telão. */
    example: () => find(ui.tree, (node) => node.type?.name === "ClubExample").map((node) => node.props.club.slug),
    /** Renderiza o exemplo: Suspense → chunk do BuildingPreview → props que a prévia recebeu. */
    async preview() {
      const [example] = find(ui.tree, (node) => node.type?.name === "ClubExample");
      assert.ok(example, `Sem exemplo em "${ui.title()}"`);
      const [suspense] = find(example.type(example.props), (node) => node.type === React.Suspense);
      assert.ok(suspense, "Prévia fora do Suspense (chunk lazy)");
      const [element] = find(suspense.props.children, (node) => typeof node.type?.load === "function");
      const { default: Preview } = await element.type.load();
      Preview(element.props);
      return calls.preview.at(-1);
    },
    confetti: () => find(ui.tree, (node) => node.type === "RewardConfetti").length > 0,
    content: () => find(ui.tree, (node) => node.type === "DialogContent")[0],
    clubButtons: () => find(ui.tree, (node) => node.type === "button"),
    reward,
    /** Moldura do login no desktop: recompensa (`media`) ao lado do login (`panel`). */
    split: () => find(ui.tree, (node) => node.type === "SplitDialogContent")[0],
    rewards: (tree = ui.tree) => find(tree, (node) => node.type?.name === "ClubReward").map((node) => [node.props.club.slug, node.props.dialog]),
    authPanels: () => find(ui.tree, (node) => node.type === "AuthPanel").length,
    close: () => find(ui.tree, (node) => node.type === "Dialog")[0].props.onOpenChange(false),
  };
  return ui;
}

// Catálogo carregando: nada na tela (sem piscar). Erro: tentar de novo. Evento desligado: fecha sozinho.
let ui = mount({ catalog: null, initialClub: "gremio" });
assert.equal(ui.tree, null, "Modal antes do catálogo");
assert.equal(ui.calls.close, 0);
ui = mount({ catalog: null, catalogError: "Sem rede", initialClub: "gremio" });
assert.match(text(ui.tree), /Sem rede/);
ui.button("Tentar de novo").props.onClick();
assert.equal(ui.calls.catalogRetry, 1, "Tentar de novo não releu o catálogo");
for (const user of [null, { id: 7 }]) {
  ui = mount({ user, catalog: { isActive: false, clubs: fixture }, initialClub: "gremio" });
  assert.equal(ui.tree, null, "Evento desligado mostrou o modal");
  assert.equal(ui.calls.close, 1, "Evento desligado não fechou (limpa ?time)");
}
console.log("Catálogo: carregando sem modal, erro com tentar de novo, evento desligado fecha OK.");

// Visitante escolhe igual a quem não tem time; "Sim" guarda a escolha e pede login com a recompensa.
const saved = () => pending.readPendingClub();
store.clear();
ui = mount({ user: null, initialClub: "gremio" });
assert.equal(ui.title(), "Grêmio é seu time?", "Visitante não viu a oferta");
assert.equal(ui.authPanels(), 0, "Login antes da escolha");
ui.button("Sim, é meu time").props.onClick();
ui.render();
assert.deepEqual(ui.calls.choose, [], "Visitante gravou no servidor");
assert.equal(saved(), "gremio", "Escolha do visitante não ficou guardada");
assert.equal(find(ui.split().props.panel, (node) => node.type === "AuthPanel").length, 1, "Desktop: login fora da moldura");
assert.deepEqual(ui.rewards(ui.split().props.media), [["gremio", false]], "Desktop: recompensa não está ao lado do login (h2, título é o do login)");
ui.close();
assert.deepEqual([ui.calls.close, saved()], [1, "gremio"], "Visitante fechou e perdeu a escolha");
assert.equal(find(ui.split().props.media, (node) => node.type === "Button").length, 0, "Login com a recompensa voltou a oferecer outro time");
// Outro time antes do Sim: lista, nova oferta, nova escolha substitui a guardada.
ui = mount({ user: null, initialClub: "gremio" });
ui.button("Escolher outro time").props.onClick();
assert.equal(ui.render().title(), "Escolha seu time");
ui.clubButtons().find((node) => text(node.props.children) === "Flamengo").props.onClick();
assert.equal(ui.render().title(), "Flamengo é seu time?", "Escolha da lista pulou a oferta");
ui.button("Sim, é meu time").props.onClick();
assert.deepEqual(ui.render().rewards(ui.split().props.media), [["flamengo", false]]);
assert.equal(saved(), "flamengo", "Nova escolha não substituiu a guardada");
// Mobile: recompensa + Entrar; login toma o modal.
store.clear();
ui = mount({ user: null, initialClub: "gremio", mobile: true });
ui.button("Sim, é meu time").props.onClick();
ui.render();
assert.equal(ui.split(), undefined, "Mobile com moldura do desktop");
assert.deepEqual(ui.rewards(), [["gremio", true]], "Mobile: recompensa não é o título do modal");
assert.equal(ui.authPanels(), 0, "Mobile: login junto da recompensa");
assert.equal(ui.has("Escolher outro time"), false, "Mobile: login com a recompensa voltou a oferecer outro time");
ui.button("Entrar").props.onClick();
ui.render();
assert.deepEqual([ui.authPanels(), ui.rewards().length], [1, 0], "Mobile: Entrar não abriu o login");
// Link sem time válido, time inativo, sessão carregando.
ui = mount({ user: null, initialClub: "nao-existe" });
assert.equal(ui.title(), "Escolha seu time", "Visitante com link inválido sem lista");
ui = mount({ user: null, authLoading: true, initialClub: "gremio" });
assert.equal(find(ui.tree, (node) => node.type === "BlockLoader").length, 1, "Oferta antes de saber a sessão");
store.clear();
console.log("Visitante: oferta, escolha guardada, login com recompensa (desktop ao lado, mobile antes), outro time antes do Sim OK.");

// Entrou dentro do modal: sem time grava sozinho → conquista. Outro time: pergunta. Troca usada: mostra o time.
const enter = (mineInit, extra = {}) => {
  store.clear();
  const ui = mount({ user: null, initialClub: "gremio", ...extra });
  ui.button("Sim, é meu time").props.onClick();
  ui.render();
  // useMyClub só tem o time da conta depois do login.
  ui.auth.user = { id: 7 };
  Object.assign(ui.mine, mineInit);
  return ui.render();
};
ui = enter({});
assert.deepEqual(ui.calls.choose, ["gremio"], "Login não resgatou a escolha");
assert.equal(find(ui.tree, (node) => node.type === "BlockLoader").length, 1, "Resgate mostrou a oferta de novo");
await settle();
ui.render();
assert.equal(ui.title(), "Você ganhou!");
assert.ok(ui.confetti());
assert.equal(ui.calls.chosen.length, 1, "Editor não soube do resgate");
assert.equal(saved(), null, "Escolha resgatada ficou guardada");
ui.render();
assert.equal(ui.calls.choose.length, 1, "Resgate gravou duas vezes");
ui = enter({ club: "flamengo", canChange: true });
assert.equal(ui.title(), "Deseja trocar seu time?", "Login trocou o time sem perguntar (gasta a única troca)");
assert.deepEqual(ui.calls.choose, []);
ui.button("Manter Flamengo").props.onClick();
assert.equal(saved(), null, "Manter deixou a escolha guardada");
ui = enter({ club: "flamengo", canChange: false });
assert.equal(ui.title(), "Flamengo já é seu time", "Troca usada: conta não mostrou o time");
ui.button("Montar telão").props.onClick();
assert.deepEqual([ui.calls.use, ui.calls.close, saved()], [1, 0, null], "Montar telão deixou a escolha guardada (ou fechou por conta própria)");
assert.equal(enter({ club: "gremio", canChange: true }).title(), "Grêmio já é seu time");
// Conta com etapa obrigatória (main: termos): etapa antes, resgate depois.
ui = enter({}, { gate: React.createElement("TermsPanel") });
assert.deepEqual([find(ui.tree, (node) => node.type === "TermsPanel").length, ui.calls.choose.length], [1, 0], "Resgate antes da etapa obrigatória");
ui.close();
assert.equal(saved(), "gremio", "Fechar na etapa obrigatória perdeu a escolha");
ui = enter({}, { gate: React.createElement("TermsPanel") });
ui.props.gate = null;
ui.render();
assert.deepEqual(ui.calls.choose, ["gremio"], "Etapa concluída sem resgate");
console.log("Login no modal: resgate sozinho, troca pergunta, troca usada mostra o time, etapa obrigatória antes OK.");

// Resgate depois de login fora do modal: AuthMenu abre como um link e pede o Sim de novo (computador
// compartilhado: escolha de outra pessoa não grava sozinha na conta que entrou).
const claimed = (extra = {}) => {
  store.clear();
  pending.savePendingClub("gremio");
  return mount({ initialClub: "gremio", ...extra });
};
ui = claimed();
assert.deepEqual([ui.title(), ui.calls.choose], ["Grêmio é seu time?", []], "Resgate gravou sem o Sim");
ui.close();
assert.equal(saved(), null, "Conta que entrou recusou e a escolha ficou guardada");
ui = claimed();
ui.button("Sim, é meu time").props.onClick();
await settle();
assert.deepEqual([ui.render().title(), saved()], ["Você ganhou!", null]);
assert.equal(claimed({ mine: { club: "flamengo", canChange: true } }).title(), "Deseja trocar seu time?");
// Falha passageira: erro na tela, sem repetir sozinho, escolha fica para o próximo login.
ui = claimed({ choose: async () => { throw new Error("rede"); } });
ui.button("Sim, é meu time").props.onClick();
await settle();
ui.render();
assert.equal(ui.title(), "Grêmio é seu time?", "Falha não voltou para a oferta");
assert.match(text(ui.tree), /Não foi possível salvar/);
ui.render();
assert.equal(ui.calls.choose.length, 1, "Falha virou laço de gravação");
ui.close();
assert.equal(saved(), "gremio", "Falha passageira perdeu a escolha");
for (const status of [401, 403, 500]) {
  ui = claimed({ choose: async () => { throw new ApiError(status, "Falhou"); } });
  ui.button("Sim, é meu time").props.onClick();
  await settle();
  ui.render().close();
  assert.equal(saved(), "gremio", `${status} perdeu a escolha`);
}
// Evento encerrado com catálogo em cache dizendo ligado (403): tela própria, relê o catálogo e não
// fecha sozinha quando a releitura chega desligada.
const stale = { isActive: true, clubs: fixture };
ui = claimed({ catalog: stale, choose: async () => { throw new ApiError(403, "O evento dos times está encerrado."); } });
ui.button("Sim, é meu time").props.onClick();
await settle();
stale.isActive = false;
ui.render();
assert.deepEqual([ui.title(), ui.calls.catalogRefresh, ui.calls.close], ["Evento dos times encerrado", 1, 0], "403 sem tela de encerrado (ou fechou sozinho)");
assert.equal(ui.has("Sim, é meu time"), false, "Encerrado ainda oferece o time");
ui.button("Fechar").props.onClick();
assert.deepEqual([ui.calls.close, saved()], [1, "gremio"], "Fechar o encerrado perdeu a escolha");
// Falha passageira na troca e depois Manter: decidiu, escolha sai (não pergunta de novo no próximo login).
ui = claimed({ mine: { club: "flamengo", canChange: true }, choose: async () => { throw new ApiError(500, "Falhou"); } });
ui.button("Trocar para Grêmio").props.onClick();
await settle();
ui.render().button("Manter Flamengo").props.onClick();
assert.equal(saved(), null, "Manter depois de falha passageira deixou a escolha guardada");
// Definitiva (time indisponível): sai, e o catálogo relido tira o time da tela (lista com o erro).
const left = { isActive: true, clubs: fixture.map((club) => ({ ...club })) };
ui = claimed({ catalog: left, choose: async () => { throw new ApiError(400, "Time indisponível."); } });
ui.button("Sim, é meu time").props.onClick();
await settle();
assert.equal(ui.calls.catalogRefresh, 1, "400 não releu o catálogo");
left.clubs.find((club) => club.slug === "gremio").isActive = false;
ui.render();
assert.equal(ui.title(), "Escolha seu time", "Time que saiu seguiu oferecido");
assert.match(text(ui.tree), /Time indisponível/, "Lista sem o erro do time que saiu");
ui.close();
assert.equal(saved(), null, "400 deixou a escolha guardada");
// Sem resposta: evento desligado, catálogo com erro, time carregando ou com erro → fica.
ui = claimed({ catalog: { isActive: false, clubs: fixture } });
assert.deepEqual([ui.tree, ui.calls.close, saved()], [null, 1, "gremio"], "Evento desligado perdeu a escolha");
claimed({ catalog: null, catalogError: "Sem rede" }).close();
assert.equal(saved(), "gremio", "Erro do catálogo perdeu a escolha");
claimed({ mine: { ready: false } }).close();
assert.equal(saved(), "gremio", "Time carregando perdeu a escolha");
claimed({ mine: { ready: false, error: "Falhou" } }).close();
assert.equal(saved(), "gremio", "Erro do time perdeu a escolha");
// Trocar time (lista) com escolha guardada esperando: quem abriu nem a viu. Fechar ou Manter não mexe;
// gravar outro time vence (decisão mais recente).
ui = claimed({ initialClub: null, startPicking: true, mine: { club: "flamengo", canChange: true } });
ui.close();
assert.equal(saved(), "gremio", "Trocar time fechado perdeu a escolha guardada");
ui = claimed({ initialClub: null, startPicking: true, mine: { club: "flamengo", canChange: true } });
ui.clubButtons().find((node) => text(node.props.children) === "Vasco").props.onClick();
ui.render().button("Manter Flamengo").props.onClick();
assert.equal(saved(), "gremio", "Manter no Trocar time perdeu a escolha guardada");
ui = claimed({ initialClub: null, startPicking: true, mine: { club: "flamengo", canChange: true } });
ui.clubButtons().find((node) => text(node.props.children) === "Vasco").props.onClick();
ui.render().button("Trocar para Vasco").props.onClick();
await settle();
assert.deepEqual([ui.render().title(), saved()], ["Você ganhou!", null], "Troca gravada deixou a escolha antiga guardada");
// Time desativado depois da escolha: lista, e a escolha da lista pede confirmação (não grava sozinha).
store.clear();
pending.savePendingClub("santos");
ui = mount({ initialClub: "santos" });
assert.equal(ui.title(), "Escolha seu time");
ui.clubButtons().find((node) => text(node.props.children) === "Flamengo").props.onClick();
assert.equal(ui.render().title(), "Flamengo é seu time?");
assert.deepEqual(ui.calls.choose, [], "Escolha da lista gravou sem o Sim");
ui.close();
assert.equal(saved(), null, "Lista vista e fechada deixou a escolha guardada");
// Link aceito por quem já está logado: decisão mais recente vence a escolha guardada.
store.clear();
pending.savePendingClub("flamengo");
ui = mount({ initialClub: "gremio" });
ui.button("Sim, é meu time").props.onClick();
await settle();
assert.equal(saved(), null, "Escolha antiga sobreviveu a uma escolha nova");
store.clear();
console.log("Resgate: pede o Sim de novo, falha passageira fica, encerrado (403) e time que saiu (400) releem o catálogo, Trocar time não mexe na escolha, time desativado pede confirmação OK.");

// Etapa obrigatória da conta (reaceite dos termos) vem antes de tudo, inclusive do time carregando.
ui = mount({ initialClub: "gremio", gate: React.createElement("TermsPanel"), mine: { ready: false } });
assert.equal(find(ui.tree, (node) => node.type === "TermsPanel").length, 1, "Etapa obrigatória ausente");
assert.equal(ui.has("Sim"), false, "Escolha antes da etapa obrigatória");
assert.equal(find(mount({ user: null, gate: React.createElement("TermsPanel") }).tree, (node) => node.type === "TermsPanel").length, 0, "Etapa da conta para visitante");
console.log("Etapa obrigatória (termos) antes da escolha OK.");

// Carregando e erro do time.
ui = mount({ mine: { ready: false }, initialClub: "gremio" });
assert.equal(find(ui.tree, (node) => node.type === "BlockLoader").length, 1);
assert.equal(ui.has("Sim"), false);
ui = mount({ mine: { ready: false, error: "Falhou" }, initialClub: "gremio" });
assert.match(text(ui.tree), /Falhou/);
ui.button("Tentar de novo").props.onClick();
assert.equal(ui.calls.retry, 1);
console.log("Carregando/erro: sem ação até saber o time, tentar de novo OK.");

// Sem time + link: oferta → aceitar → conquista com confete → Continuar fecha.
ui = mount({ initialClub: "gremio" });
assert.equal(ui.title(), "Grêmio é seu time?");
assert.deepEqual(ui.images(), ["gremio"]);
assert.ok(ui.has("Escolher outro time"));
ui.button("Sim, é meu time").props.onClick();
await settle();
ui.render();
assert.deepEqual(ui.calls.choose, ["gremio"]);
assert.equal(ui.calls.chosen.length, 1, "Editor não soube da escolha");
assert.deepEqual(ui.calls.chosen[0](["flamengo/3", "flamengo/1"]), ["gremio/3", "gremio/1"], "Editor recebeu a troca por posição do time escolhido");
assert.doesNotMatch(text(ui.tree), /Seu time:/, "Kicker sem time anterior");
assert.equal(ui.title(), "Você ganhou!");
assert.ok(ui.confetti(), "Conquista sem confete");
assert.deepEqual([ui.example(), ui.images()], [["gremio"], []], "Conquista sem o exemplo no telão");
// Movimento reduzido: o modal sempre monta o confete; o próprio confete não dispara.
assert.match(readFileSync("src/components/pass/RewardConfetti.tsx", "utf8"), /prefers-reduced-motion: reduce/, "Confete sem respeitar movimento reduzido");
console.log("Oferta: aceitar, conquista com confete (movimento reduzido no próprio confete) e exemplo no telão OK.");

// Escolher outro: lista com busca, sem Voltar quando não há para onde voltar.
ui = mount({ initialClub: "gremio" });
ui.button("Escolher outro time").props.onClick();
ui.render();
assert.equal(ui.title(), "Escolha seu time");
assert.equal(ui.clubButtons().length, activeCount, "Lista só com times ativos");
assert.ok(ui.has("Voltar"));
const search = find(ui.tree, (node) => node.type === "Input")[0];
search.props.onChange({ target: { value: "flam" } });
ui.render();
assert.deepEqual(ui.clubButtons().map((node) => text(node.props.children)), ["Flamengo"]);
ui.clubButtons()[0].props.onClick();
ui.render();
assert.equal(ui.title(), "Flamengo é seu time?", "Escolha da lista vira oferta");
find(ui.tree, (node) => node.type === "Button").find((node) => text(node.props.children).includes("Escolher outro")).props.onClick();
ui.render();
find(ui.tree, (node) => node.type === "Input")[0].props.onChange({ target: { value: "zzz" } });
assert.match(text(ui.render().tree), /Nenhum time encontrado/);
ui = mount({ initialClub: "nao-existe" });
assert.equal(ui.title(), "Escolha seu time", "Link sem time válido abre a lista");
assert.equal(ui.has("Voltar"), false);
assert.equal(mount({ mine: { club: "gremio", canChange: true }, initialClub: "nao-existe" }).title(), "Grêmio já é seu time", "Com time, link inválido mostra o time");
assert.equal(mount({ mine: { club: "gremio", canChange: true }, startPicking: true }).title(), "Escolha seu time", "Trocar time abre na lista");
ui = mount({ initialClub: "santos" });
assert.equal(ui.title(), "Escolha seu time", "Link de time inativo ofereceu o time");
assert.equal(mount({ user: null, initialClub: "santos" }).images().length, 0, "Visitante viu imagens de time inativo");
ui = mount({ mine: { club: "santos", canChange: true }, initialClub: "santos" });
assert.equal(ui.title(), "Santos já é seu time", "Quem torce por time inativo perdeu o time");
assert.deepEqual(ui.example(), ["santos"]);
console.log("Lista: busca, vazio, escolha vira oferta, voltar só com destino OK.");

// Já tem time: mesmo link mostra que já é dele + exemplo e destino da recompensa; troca disponível = Trocar time; usada = sem opção.
ui = mount({ mine: { club: "gremio", canChange: true }, initialClub: "gremio" });
assert.equal(ui.title(), "Grêmio já é seu time");
assert.match(text(ui.tree), /Imagens do time para o telão do seu edifício\./);
assert.deepEqual(ui.example(), ["gremio"]);
assert.equal(ui.confetti(), false);
assert.equal(ui.buttons()[0], ui.button("Montar telão"), "Destino não é a ação principal");
ui.button("Montar telão").props.onClick();
assert.deepEqual([ui.calls.use, ui.calls.close], [1, 0], "Montar telão não levou ao telão");
ui.button("Trocar time").props.onClick();
ui.render();
const current = ui.clubButtons().find((node) => node.props["aria-current"]);
assert.equal(text(current.props.children), "Grêmio", "Time atual marcado na lista");
ui.clubButtons().find((node) => text(node.props.children) === "Grêmio").props.onClick();
assert.equal(ui.render().title(), "Grêmio já é seu time", "Escolher o próprio time não oferece troca");
console.log("Meu time: já é seu time, exemplo e destino, Trocar time OK.");

// Link de outro time com troca livre: confirmação com atual → novo, manter fecha, trocar grava.
ui = mount({ mine: { club: "gremio", canChange: true }, initialClub: "flamengo" });
assert.equal(ui.title(), "Deseja trocar seu time?", "Link de outro time não pediu confirmação da troca");
assert.match(text(ui.tree), /Esta é sua única troca\./);
const cards = find(ui.tree, (node) => node.type?.name === "ClubCard").map((node) => [node.props.label, node.props.club.slug, !!node.props.next]);
assert.deepEqual(cards, [["Seu time", "gremio", false], ["Novo time", "flamengo", true]], "Troca sem atual → novo");
assert.equal(ui.has("Sim"), false, "Troca com cara de primeira escolha");
assert.ok(ui.has("Escolher outro time"));
ui.button("Manter Grêmio").props.onClick();
assert.deepEqual([ui.calls.close, ui.calls.choose.length], [1, 0], "Manter não fechou ou gravou");
ui = mount({ mine: { club: "gremio", canChange: true }, initialClub: "flamengo" });
ui.button("Trocar para Flamengo").props.onClick();
await settle();
ui.render();
assert.deepEqual(ui.calls.choose, ["flamengo"]);
assert.deepEqual(ui.calls.chosen[0](["gremio/2"]), ["flamengo/2"], "Editor recebeu a troca por posição");
assert.equal(ui.title(), "Você ganhou!");
ui = mount({ mine: { club: "gremio", canChange: true }, startPicking: true });
ui.clubButtons().find((node) => text(node.props.children) === "Flamengo").props.onClick();
assert.equal(ui.render().title(), "Deseja trocar seu time?", "Escolha na lista (Trocar time) sem confirmação");
ui = mount({ mine: { club: "time-que-o-front-nao-conhece", canChange: false }, initialClub: "flamengo" });
assert.notEqual(ui.title(), "Deseja trocar seu time?", "Slug desconhecido destravou a troca");
for (const link of ["flamengo", null, "gremio"]) {
  ui = mount({ mine: { club: "gremio", canChange: false }, initialClub: link });
  assert.equal(ui.title(), "Grêmio já é seu time", `Troca usada mostra o time (link ${link})`);
  assert.ok(ui.has("Montar telão"));
  assert.equal(ui.has("Trocar") || ui.has("Escolher outro time") || ui.has("Sim"), false, "Troca usada ainda oferece troca");
  // Link de outro time: diz por que mostra o time atual.
  assert.equal(/Você já usou sua troca de time/.test(text(ui.tree)), link === "flamengo", `Aviso da troca usada (link ${link})`);
}
console.log("Troca: confirmação atual → novo, manter, trocar, escolha da lista, troca usada sem opção OK.");

// Recompensa: conquista e "já é seu time" com o destino que o editor escolheu. screen = edifício próprio,
// build = sem edifício (contribuição antes), back = editor já no Telão (Trocar time): sem "Agora não".
for (const action of ["screen", "build", "back"]) {
  const label = REWARD_LABEL[action];
  ui = mount({ initialClub: "gremio", reward: action });
  ui.button("Sim, é meu time").props.onClick();
  await settle();
  ui.render();
  assert.equal(ui.title(), "Você ganhou!");
  assert.ok(text(ui.tree).includes(REWARD_TEXT[action]), `Conquista (${action}) sem "${REWARD_TEXT[action]}"`);
  assert.equal(ui.buttons()[0], ui.button(label), `Conquista (${action}): ${label} não é a ação principal`);
  assert.equal(ui.button(label).props.variant, "reward");
  assert.equal(ui.has("Agora não"), action !== "back", `Conquista (${action}): Agora não ${action === "back" ? "com o editor aberto" : "ausente"}`);
  assert.equal(ui.has("Ver personalizações") || ui.has("Continuar"), false, "Atalho antigo na conquista");
  ui.button(label).props.onClick();
  assert.deepEqual([ui.calls.use, ui.calls.close], [1, 0], `Conquista (${action}): ${label} não chamou o destino uma vez`);
  if (action !== "back") {
    ui.button("Agora não").props.onClick();
    assert.deepEqual([ui.calls.use, ui.calls.close], [1, 1], "Agora não foi ao destino ou não fechou");
  }
  ui = mount({ mine: { club: "gremio", canChange: true }, initialClub: "gremio", reward: action });
  assert.equal(ui.title(), "Grêmio já é seu time");
  assert.ok(text(ui.tree).includes(REWARD_TEXT[action]), `Meu time (${action}) sem "${REWARD_TEXT[action]}"`);
  assert.equal(ui.buttons()[0], ui.button(label), `Meu time (${action}): ${label} não é a ação principal`);
  assert.equal(ui.has("Agora não") || ui.has("Ver personalizações"), false, `Meu time (${action}): botão fora do lugar`);
  assert.ok(ui.has("Trocar time"));
  ui.button(label).props.onClick();
  assert.deepEqual([ui.calls.use, ui.calls.close], [1, 0], `Meu time (${action}): ${label} não chamou o destino uma vez`);
}
// Logado com escolha guardada de antes: ir ao destino consome (como fechar).
store.clear();
pending.savePendingClub("flamengo");
ui = mount({ mine: { club: "gremio", canChange: false }, initialClub: "gremio", reward: "build" });
ui.button("Erguer edifício").props.onClick();
assert.deepEqual([ui.calls.use, saved()], [1, null], "Erguer edifício deixou a escolha guardada");
// Exemplo: prévia lazy com o visual do edifício alvo + as primeiras 4 imagens do time (ordem do catálogo),
// faixa com o nome, parada; sem WebGL, a grade do time.
const many = team("internacional", "Internacional", [1, 2, 4, 5, 7, 9]);
ui = mount({ mine: { club: "internacional", canChange: false }, catalog: { isActive: true, clubs: [...fixture, many] } });
assert.equal(ui.title(), "Internacional já é seu time");
let shown = await ui.preview();
// Spread: objeto e array nascem no contexto do vm (outro protótipo).
assert.deepEqual({ ...shown.customization, screenImages: [...shown.customization.screenImages] }, { ...LOOK, screenImages: ["internacional/1", "internacional/2", "internacional/4", "internacional/5"], screenLabel: "name" }, "Exemplo sem o visual do edifício ou sem as primeiras imagens do time");
assert.equal(SCREEN_MAX_IMAGES, 4);
assert.equal(shown.textureSettings, TEXTURES);
assert.equal(shown.still, true, "Exemplo girando (telão sai de frente)");
assert.deepEqual([shown.fallback?.type?.name, shown.fallback?.props.club.slug], ["ClubImages", "internacional"], "Sem WebGL, exemplo não cai na grade do time");
ui = mount({ initialClub: "gremio", reward: "build" });
ui.button("Sim, é meu time").props.onClick();
await settle();
shown = await ui.render().preview();
assert.deepEqual([...shown.customization.screenImages], ["gremio/1", "gremio/2", "gremio/3"], "Conquista: exemplo sem as imagens do time");
console.log("Recompensa: Montar telão / Erguer edifício / Voltar ao telão (texto, Agora não, destino 1×, escolha consumida), exemplo no telão (visual do edifício, 4 primeiras imagens, nome, parado, grade sem WebGL) OK.");

// 409 (troca usada em outra aba): erro na tela, sem conquista. Fechar durante o salvamento não fecha.
ui = mount({ mine: { club: "gremio", canChange: true }, initialClub: "flamengo", choose: async () => { throw new ApiError(409, "Você já trocou de time."); } });
ui.button("Trocar para Flamengo").props.onClick();
ui.render();
assert.equal(ui.button("Salvando").props.disabled, true, "Botão livre durante o salvamento");
ui.content().props.onEscapeKeyDown({ preventDefault: () => { ui.blockedEscape = true; } });
assert.equal(ui.blockedEscape, true, "Esc fecha durante o salvamento");
find(ui.tree, (node) => node.type === "Dialog")[0].props.onOpenChange(false);
assert.equal(ui.calls.close, 0, "Fechou durante o salvamento");
await settle();
ui.render();
assert.match(text(ui.tree), /Você já trocou de time\./);
assert.deepEqual(ui.calls.chosen, [], "409 avisou o editor");
assert.equal(ui.title(), "Deseja trocar seu time?");
find(ui.tree, (node) => node.type === "Dialog")[0].props.onOpenChange(false);
assert.equal(ui.calls.close, 1);
console.log("409 e fechar durante o salvamento OK.");

// useMyClub: telão lê o que tem; modal do evento (`since` = hora que abriu) relê do servidor — time
// escolhido em outro aparelho não pode virar oferta que gasta a troca sem perguntar.
{
  let server = { club: null, canChange: true };
  let gets = 0;
  const hookJs = ts.transpileModule(readFileSync("src/components/hooks/useMyClub.ts", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const hook = { exports: {} };
  vm.runInNewContext(hookJs, { exports: hook.exports, Date, require: (name) => ({
    react: { useEffect: (effect) => { effect(); }, useSyncExternalStore: (_subscribe, get) => get() },
    "@/api/http": { ApiError },
    "@/api/club/club.routes": { getMyClub: async () => { gets += 1; return { ...server }; }, chooseClub: async () => server },
  })[name] });
  const { useMyClub } = hook.exports;
  assert.equal(useMyClub(7).ready, false);
  await settle();
  assert.deepEqual([useMyClub(7).ready, useMyClub(7).club, gets], [true, null, 1], "Primeira leitura");
  server = { club: "flamengo", canChange: true }; // outro aparelho
  assert.deepEqual([useMyClub(7).club, gets], [null, 1], "Telão releu sem o modal pedir");
  await new Promise((resolve) => setTimeout(resolve, 2));
  const opened = Date.now();
  const stale = useMyClub(7, opened);
  assert.deepEqual([stale.ready, stale.club, gets], [false, null, 2], "Modal usou o time em cache (ou não releu)");
  assert.equal(useMyClub(7).ready, true, "Telão piscou carregando enquanto o modal relia");
  await settle();
  const fresh = useMyClub(7, opened);
  assert.deepEqual([fresh.ready, fresh.club, gets], [true, "flamengo", 2], "Modal não viu o time do outro aparelho (ou releu de novo)");
}
console.log("useMyClub: modal relê ao abrir (outro aparelho), telão segue com o que tem OK.");
