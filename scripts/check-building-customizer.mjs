// node scripts/check-building-customizer.mjs — render React e regras, sem servidor/navegador.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import vm from "node:vm";
import { build } from "esbuild";
import ts from "typescript";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

const bundle = await build({
  stdin: { contents: `import { createElement } from 'react';
    import { renderToStaticMarkup } from 'react-dom/server';
    import { BuildingCustomizer } from './src/components/customization/BuildingCustomizer';
    export { BuildingCustomizer };
    export const render = (props) => renderToStaticMarkup(createElement(BuildingCustomizer, props));`, resolveDir: process.cwd() },
  bundle: true, format: "cjs", platform: "node", packages: "external", jsx: "automatic", write: false,
  plugins: [{ name: "skip-webgl-and-images", setup(api) {
    api.onResolve({ filter: /(?:CustomizationImage|BuildingPreview)$/ }, (args) => ({ path: args.path, namespace: "preview-stub" }));
    api.onLoad({ filter: /.*/, namespace: "preview-stub" }, () => ({ contents: "export const CustomizationImage = () => null; export const BuildingPreview = () => null;" }));
    // Catálogo do evento vem da API: aqui, do globalThis (null = carregando).
    api.onResolve({ filter: /useClubCatalog$/ }, (args) => ({ path: args.path, namespace: "club-catalog-stub" }));
    api.onLoad({ filter: /.*/, namespace: "club-catalog-stub" }, () => ({ contents: "export const useClubCatalog = (enabled) => ({ catalog: enabled ? globalThis.clubCatalog : null, error: null, retry() {} });" }));
  } }],
});
const module = { exports: {} };
new Function("require", "module", "exports", bundle.outputFiles[0].text)(createRequire(import.meta.url), module, module.exports);
const { render } = module.exports;
const option = (id, key, label, isUnlocked, unlock = null) => ({ id, key, label, isUnlocked, unlock, value: null, sortOrder: id });
const catalog = {
  shapes: [option(1, "default", "Formato livre", true), option(2, "twisted", "Formato bloqueado", false, { donationMin: 50, referralMin: 3 })],
  colors: [{ ...option(3, "red", "Vermelho", true), value: "#ff0000" }],
  textures: [], rooftops: [], edgeLights: [], features: { sign: null, hologram: null },
};
const customization = { color: "#d4d4d4", buildingShape: "default", rooftopType: "none", edgeLightType: "none", textureKey: null, signText: "", signSides: 1, hologramImage: null, hologramColor: "#73f2ff", hologramOpacity: 0.78, screenSide: "front", screenImages: [], screenLabel: "none" };
const props = { catalog, customization, textureSettings: {}, onChange: () => {} };
const html = render(props);
assert.match(html, /Formato livre/);
assert.match(html, /Formato bloqueado/);
assert.match(html, /Bloqueado/);
assert.match(html, /Doe.*50.*e faça 3 indicações para liberar/);
assert.match(html, /disabled=""[^>]*>.*?Formato bloqueado/s, "Item bloqueado deve ficar desabilitado");
assert.match(html, /data-state="inactive"[^>]*inert=""[^>]*>.*Vermelho/s, "Categoria vizinha monta inerte para o deslize no celular");
assert.match(html, /role="tab"/, "Categorias devem permitir navegação por teclado");
for (const feature of ["sign", "hologram"]) {
  const featureHtml = render({ ...props, catalog: { ...catalog, shapes: [], colors: [], features: { sign: null, hologram: null, [feature]: { isUnlocked: false, unlock: { donationMin: 100, referralMin: null } } } } });
  assert.match(featureHtml, /fieldset disabled=""/);
  assert.match(featureHtml, /Doe.*100.*para liberar/);
  const unlockedHtml = render({ ...props, catalog: { ...catalog, shapes: [], colors: [], features: { sign: null, hologram: null, [feature]: { isUnlocked: true, unlock: null } } } });
  assert.doesNotMatch(unlockedHtml, /fieldset disabled=""/, "Recurso liberado mantém os campos disponíveis");
  assert.match(unlockedHtml, feature === "sign" ? /Texto do letreiro/ : /Imagem ou GIF/);
}

// Telão: só com time do evento e só as imagens dele (catálogo da API); ordem nos selos; key de
// outro time (troca) não conta mas ainda deixa remover; Trocar time só com troca e evento ligado.
const team = (slug, name, count, isActive = true, nickname = null) => ({ slug, name, nickname, isActive, thumbUrl: `/api/club/images/${slug}/1/thumb?v=1`,
  images: Array.from({ length: count }, (_, i) => ({ key: `${slug}/${i + 1}`, url: `/api/club/images/${slug}/${i + 1}?v=1` })) });
const clubCatalog = { isActive: true, clubs: [team("gremio", "Grêmio", 3, true, "Tricolor"), team("flamengo", "Flamengo", 3), team("bahia", "Bahia", 6), team("santos", "Santos", 2, false)] };
globalThis.clubCatalog = clubCatalog;
const screenCatalog = { ...catalog, shapes: [], colors: [] };
for (const club of [undefined, null, "time-inexistente"]) {
  assert.doesNotMatch(render({ ...props, catalog: screenCatalog, club }), />Telão</, `Aba do telão sem time (${club})`);
}
globalThis.clubCatalog = null;
assert.doesNotMatch(render({ ...props, catalog: screenCatalog, club: "gremio" }), />Telão</, "Aba do telão antes do catálogo");
globalThis.clubCatalog = clubCatalog;
const emptyScreen = render({ ...props, catalog: screenCatalog, club: "gremio" });
assert.match(emptyScreen, /role="tab"[^>]*>Telão</, "Aba do telão ausente");
assert.match(emptyScreen, />Grêmio</, "Nome do time no rótulo");
assert.match(emptyScreen, /0\/3/);
assert.equal(emptyScreen.match(/src="\/api\/club\/images\/gremio\/[1-3]\?v=1"/g)?.length, 3, "Três imagens do time");
assert.doesNotMatch(emptyScreen, /club\/images\/(?!gremio)/, "Imagem de outro time");
assert.doesNotMatch(emptyScreen, /Remover telão|Trocar time/, "Remover/Trocar sem telão nem troca");
assert.doesNotMatch(emptyScreen, /<legend[^>]*>Nome</, "Escolha do nome sem imagem no telão");
assert.doesNotMatch(emptyScreen, /<legend[^>]*>Lado</, "Lado sem imagem no telão");
assert.match(emptyScreen, /Escolha as imagens do telão\./, "Telão vazio sem convite para escolher");
assert.match(render({ ...props, catalog: screenCatalog, club: "gremio", customization: { ...customization, screenImages: ["gremio/1"] } }), /checked="" value="front"/, "Lado padrão não é a frente");
assert.match(render({ ...props, catalog: screenCatalog, club: "gremio", onChangeClub: () => {} }), /Trocar time/);
const many = render({ ...props, catalog: screenCatalog, club: "bahia" });
assert.equal(many.match(/aria-label="Bahia, imagem \d"/g)?.length, 6, "Time com mais imagens mostra todas");
assert.match(many, /0\/4/, "Teto do telão (4) com time de 6 imagens");
assert.match(render({ ...props, catalog: screenCatalog, club: "santos" }), />Telão</, "Time desativado: quem torce mantém as imagens");
globalThis.clubCatalog = { ...clubCatalog, isActive: false };
assert.doesNotMatch(render({ ...props, catalog: screenCatalog, club: "gremio", onChangeClub: () => {} }), /Trocar time/, "Trocar time com evento desligado");
globalThis.clubCatalog = clubCatalog;
const fullScreen = render({ ...props, catalog: screenCatalog, club: "gremio", customization: { ...customization, screenSide: "back", screenImages: ["gremio/3", "flamengo/1", "gremio/1"] } });
assert.match(fullScreen, /2\/3/, "Key de outro time contou");
assert.match(fullScreen, /aria-label="Grêmio, imagem 3, 1ª no telão"/, "Ordem de escolha não vira ordem de exibição");
assert.match(fullScreen, /aria-label="Grêmio, imagem 1, 2ª no telão"/);
assert.match(fullScreen, /aria-pressed="false"[^>]*aria-label="Grêmio, imagem 2"/);
assert.match(fullScreen, /checked="" value="back"/);
assert.match(fullScreen, /Remover telão/);
assert.match(render({ ...props, catalog: screenCatalog, club: "gremio", customization: { ...customization, screenImages: ["flamengo/1"] } }), /Remover telão/, "Telão só com imagem de outro time precisa poder sair");
// Faixa do nome: Nenhum / nome / apelido (só se o time tem); apelido que sumiu aparece como nome.
assert.match(fullScreen, /<legend[^>]*>Nome</);
assert.match(fullScreen, /checked="" value="none"/, "Faixa do nome ligada por padrão");
assert.match(fullScreen, /value="name"[^>]*\/><span[^>]*>Grêmio</);
assert.match(fullScreen, /value="nickname"[^>]*\/><span[^>]*>Tricolor</);
const noNickname = render({ ...props, catalog: screenCatalog, club: "flamengo", customization: { ...customization, screenImages: ["flamengo/1"], screenLabel: "nickname" } });
assert.doesNotMatch(noNickname, /value="nickname"/, "Apelido oferecido para time sem apelido");
assert.match(noNickname, /checked="" value="name"/, "Apelido que o time não tem não caiu no nome");
console.log("Telão: aba por time do catálogo, imagens, teto, ordem, troca de time, lado, faixa do nome, remover, trocar e evento desligado OK.");

// Categoria inicial (Telão da recompensa do time). SSR não roda layout effect: o personalizador roda como
// função, com hooks mínimos (estado, refs, layout effect depois do render). Aba ativa = valor do Tabs.Root;
// painéis = elemento falso no ref do carrossel (scrollTo anotado: deslize = sem `behavior: "instant"`).
const nativeRequire = createRequire(import.meta.url);
const React = nativeRequire("react");
const { Tabs } = nativeRequire("radix-ui");
let hooks;
const live = (names) => Object.fromEntries(names.map((name) => [name, (...args) => hooks[name](...args)]));
const stubbed = { exports: {} };
new Function("require", "module", "exports", bundle.outputFiles[0].text)((name) => {
  if (name === "react") return { ...React, ...live(["useState", "useRef", "useEffect", "useLayoutEffect", "useId"]) };
  return nativeRequire(name);
}, stubbed, stubbed.exports);
const findAll = (node, predicate) => {
  if (Array.isArray(node)) return node.flatMap((child) => findAll(child, predicate));
  if (!React.isValidElement(node)) return [];
  return [...(predicate(node) ? [node] : []), ...findAll(node.props.children, predicate)];
};
const SLIDE = 300;
function mountCustomizer(props) {
  const slots = [];
  const effects = [];
  const scrolls = [];
  let cursor = 0;
  let dirty = false;
  const slot = (create) => { const index = cursor++; if (!(index in slots)) slots[index] = create(); return slots[index]; };
  hooks = {
    useState(initial) {
      const state = slot(() => ({ value: typeof initial === "function" ? initial() : initial }));
      return [state.value, (next) => {
        const value = typeof next === "function" ? next(state.value) : next;
        if (!Object.is(value, state.value)) { state.value = value; dirty = true; }
      }];
    },
    useRef: (initial) => slot(() => ({ current: initial })),
    useEffect() {},
    useLayoutEffect(effect, deps) {
      const state = slot(() => ({ deps: null, cleanup: null }));
      if (state.deps && deps.every((dep, index) => Object.is(dep, state.deps[index]))) return;
      effects.push(() => { state.cleanup?.(); state.deps = deps; state.cleanup = effect(); });
    },
    useId: () => "id",
  };
  const ui = {
    scrolls,
    render(next = {}) {
      Object.assign(props, next);
      for (let pass = 0; pass < 5; pass++) {
        cursor = 0;
        dirty = false;
        ui.tree = stubbed.exports.BuildingCustomizer(props);
        // Carrossel de painéis montado: o ref recebe o elemento (como o React faria no commit).
        for (const node of findAll(ui.tree, (node) => node.props.onScroll && node.props.ref)) {
          node.props.ref.current ??= { clientWidth: SLIDE, scrollTo: (options) => scrolls.push(options) };
        }
        effects.splice(0).forEach((run) => run());
        if (!dirty) return ui;
      }
      assert.fail("Personalizador não estabilizou");
    },
    root: () => findAll(ui.tree, (node) => node.type === Tabs.Root)[0],
    active: () => ui.root().props.value,
    tabs: () => findAll(ui.tree, (node) => node.type === Tabs.Trigger).map((node) => node.props.value),
  };
  return ui.render();
}
// Painel do Telão na tela sem deslizar: um scrollTo instantâneo até ele, nenhum suave.
const openedOnScreen = (ui) => {
  assert.deepEqual(ui.scrolls, [{ left: ui.tabs().indexOf("screen") * SLIDE, behavior: "instant" }], "Abriu no Telão deslizando pelas categorias");
};
const opening = (extra) => mountCustomizer({ ...props, club: "gremio", initialCategory: "screen", ...extra });
let ui = opening();
assert.equal(ui.active(), "screen", "Recompensa do time não abriu no Telão");
openedOnScreen(ui);
assert.equal(mountCustomizer({ ...props, club: "gremio" }).active(), "shape", "Sem pedido, abre em Formato");
assert.equal(opening({ club: null }).active(), "shape", "Sem time, pedido do Telão tirou de Formato");
assert.equal(opening({ initialCategory: "nao-existe" }).active(), "shape", "Categoria inexistente mudou a aba");
// Catálogo do time chega depois: abre no Telão quando ele aparece; uma vez só (escolha do usuário fica).
globalThis.clubCatalog = null;
ui = opening();
assert.equal(ui.active(), "shape", "Telão antes do catálogo do time");
globalThis.clubCatalog = clubCatalog;
assert.equal(ui.render().active(), "screen", "Catálogo do time chegou depois e não abriu no Telão");
openedOnScreen(ui);
ui.root().props.onValueChange("color");
assert.equal(ui.render().active(), "color");
globalThis.clubCatalog = { ...clubCatalog };
assert.equal(ui.render().active(), "color", "Catálogo relido voltou ao Telão (pedido vale uma vez)");
globalThis.clubCatalog = clubCatalog;
// Time da conta chega depois (useMyClub carregando).
ui = opening({ club: null });
assert.equal(ui.render({ club: "gremio" }).active(), "screen", "Time chegou depois e não abriu no Telão");
openedOnScreen(ui);
// Catálogo de personalização chega depois do time: antes dele não há abas (nem índice para o Telão).
ui = opening({ catalog: null });
assert.equal(ui.root(), undefined, "Abas antes do catálogo de personalização");
assert.equal(ui.render({ catalog }).active(), "screen", "Catálogo de personalização chegou depois e não abriu no Telão");
openedOnScreen(ui);
console.log("Categoria inicial: Telão direto (sem deslize), catálogos/time chegando depois, uma vez só, sem time e inexistente ficam em Formato OK.");

// Executa a seleção real: bloqueado não emite patch; disponível atualiza só o campo escolhido.
const source = await readFile(new URL("../src/components/customization/BuildingCustomizer.tsx", import.meta.url), "utf8");
const ast = ts.createSourceFile("BuildingCustomizer.tsx", source, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
const component = ast.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === "BuildingCustomizer");
const selection = component.body.statements.find((node) => ts.isVariableStatement(node) && node.declarationList.declarations.some((declaration) => declaration.name.getText(ast) === "select"));
let patch = null;
const state = { onChange: (next) => { patch = next; } };
vm.runInNewContext(ts.transpileModule(`${selection.getText(ast)}\nglobalThis.select = select;`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, state);
state.select("shape", catalog.shapes[1]);
assert.equal(patch, null, "Não permite equipar item bloqueado");
state.select("shape", catalog.shapes[0]);
assert.equal(patch.buildingShape, "default");
state.select("color", catalog.colors[0]);
assert.equal(patch.color, "#ff0000");
console.log("Personalização: categorias, grade, requisitos de bloqueio, features e seleção disponíveis OK.");

// Exercita o ciclo real do canvas com GPU simulada: render pausa e recursos fecham.
const previewSource = await readFile(new URL("../src/components/three/BuildingPreview.tsx", import.meta.url), "utf8");
const previewAst = ts.createSourceFile("BuildingPreview.tsx", previewSource, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
const preview = previewAst.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === "BuildingPreview");
const effect = preview.body.statements.find((node) => ts.isExpressionStatement(node) && ts.isCallExpression(node.expression) && node.expression.expression.getText(previewAst) === "useEffect");
const counts = { render: 0, renderer: 0, context: 0, controls: 0, observers: 0, view: 0, canceled: 0 };
let frame;
let visibility;
let cleanup;
const runtimeRef = { current: null };
const mocks = {
  THREE: { ...THREE, WebGLRenderer: class {
    domElement = { style: {}, remove() {} };
    setPixelRatio() {} setSize() {}
    render() { counts.render += 1; }
    dispose() { counts.renderer += 1; }
    forceContextLoss() { counts.context += 1; }
  } },
  OrbitControls: class extends THREE.EventDispatcher { target = new THREE.Vector3(); update() {} dispose() { counts.controls += 1; } },
  ResizeObserver: class { observe() {} disconnect() { counts.observers += 1; } },
  IntersectionObserver: class { constructor(callback) { visibility = callback; } observe() {} disconnect() { counts.observers += 1; } },
  window: { devicePixelRatio: 2, matchMedia: () => ({ matches: true }) },
  document: { hidden: false },
  containerRef: { current: { appendChild() {}, clientWidth: 400, clientHeight: 400 } },
  runtimeRef, stillRef: { current: false }, initFacadeTextureLoader() {}, setError() { assert.fail("Contexto simulado deveria abrir"); },
  requestAnimationFrame(callback) { frame = callback; return 1; },
  cancelAnimationFrame() { counts.canceled += 1; },
  useEffect(callback) { cleanup = callback(); },
};
vm.runInNewContext(ts.transpileModule(effect.getText(previewAst), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, mocks);
// Sem DOM/GPU: o OrbitControls real deve impedir a vista por baixo, preservando a distância.
assert.equal(runtimeRef.current.controls.enablePan, false);
const camera = new THREE.PerspectiveCamera();
const orbit = new OrbitControls(camera);
orbit.maxPolarAngle = runtimeRef.current.controls.maxPolarAngle;
orbit.target.set(0, 1, 0);
camera.position.set(4, -4, 4);
const distance = camera.position.distanceTo(orbit.target);
orbit.update();
assert.equal(orbit.getPolarAngle(), Math.PI / 2, "Câmera deve parar no horizonte");
assert.ok(camera.position.y >= orbit.target.y, "Não permite olhar o edifício por baixo");
assert.ok(Math.abs(camera.position.distanceTo(orbit.target) - distance) < 1e-10, "Limite vertical preserva o zoom");
runtimeRef.current.view = { scene: {}, camera: {}, tick: () => false, dispose() { counts.view += 1; } };
frame(40);
assert.equal(counts.render, 1);
mocks.document.hidden = true;
frame(80);
assert.equal(counts.render, 1, "Aba escondida não renderiza");
mocks.document.hidden = false;
visibility([{ isIntersecting: false }]);
frame(120);
assert.equal(counts.render, 1, "Prévia fora da tela não renderiza");
visibility([{ isIntersecting: true }]);
frame(160);
assert.equal(counts.render, 2);
frame(200);
assert.equal(counts.render, 2, "Prévia estática repetiu render");
runtimeRef.current.controls.dispatchEvent({ type: "change" });
frame(240);
assert.equal(counts.render, 3, "Controle não pediu render");
runtimeRef.current.view.tick = () => true;
frame(280);
frame(320);
assert.equal(counts.render, 5, "Holograma/troca do telão deixou de animar");
cleanup();
assert.equal(runtimeRef.current, null);
assert.deepEqual(counts, { render: 5, renderer: 1, context: 1, controls: 1, observers: 2, view: 1, canceled: 1 });
// `still` (exemplo da recompensa do time, lido na montagem): sem giro e arrasto vertical rola o modal.
for (const still of [false, true]) {
  vm.runInNewContext(ts.transpileModule(effect.getText(previewAst), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText,
    { ...mocks, stillRef: { current: still }, window: { ...mocks.window, matchMedia: () => ({ matches: false }) } });
  assert.equal(runtimeRef.current.controls.autoRotate, !still, still ? "Exemplo do telão girando" : "Prévia parou de girar");
  assert.match(runtimeRef.current.renderer.domElement.style.cssText, still ? /touch-action:pan-y/ : /touch-action:none/, "Toque da prévia");
  cleanup();
}
console.log("Prévia: câmera limitada ao horizonte, zoom preservado, pausa, liberação de recursos e prévia parada (still) OK.");
