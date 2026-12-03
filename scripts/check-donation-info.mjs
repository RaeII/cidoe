// node scripts/check-donation-info.mjs — seção e navegação, sem servidor/navegador.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import vm from "node:vm";
import { build } from "esbuild";
import ts from "typescript";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const bundle = await build({
  stdin: {
    contents: 'export * from "./src/components/html/DonationInfoSection"; export * from "./src/components/html/OngCard";',
    resolveDir: process.cwd(), loader: "ts",
  },
  bundle: true, format: "cjs", platform: "node", packages: "external", jsx: "automatic", write: false,
  define: { "import.meta.env": "{}" },
});
const require = createRequire(import.meta.url);
const module = { exports: {} };
new Function("require", "module", "exports", bundle.outputFiles[0].text)(
  // Hooks simulados: chamada direta, sem efeitos (busca de perfis e animação ficam fora).
  (name) => name === "react" ? {
    ...React,
    useMemo: (calculate) => calculate(),
    useState: (value) => [typeof value === "function" ? value() : value, () => {}],
    useEffect: () => {},
    useRef: (value) => ({ current: value }),
  } : require(name),
  module, module.exports,
);
const { DonationInfoSection, OngCard } = module.exports;
function find(node, predicate) {
  if (Array.isArray(node)) return node.flatMap((child) => find(child, predicate));
  if (!React.isValidElement(node)) return [];
  return [...(predicate(node.props) ? [node.props] : []), ...find(node.props.children, predicate)];
}
const cards = (tree) => find(tree, (item) => "onView" in item);
/** HTML de cada card (botão inteiro), na ordem da lista. */
const cardHtml = (tree) => renderToStaticMarkup(tree).split("<button").filter((part) => part.includes("ver perfil"));
const donations = [
  { id: 1, value: 0.1, cityId: 10, ongId: 20, ongIds: [20, 20] },
  { id: 2, value: 0.2, cityId: 10, ongId: 20, ongIds: [20, 30] },
];
let viewed, filter, retried = false;
const props = {
  donations, ongs: [{ id: 20, name: "Patas" }, { id: 30, name: "Abrigo" }],
  filter: {}, loadState: { status: "ready", count: 2 },
  onFilterChange: (next) => { filter = next; },
  onViewOng: (id) => { viewed = id; },
  onRetry: () => { retried = true; },
};
const tree = DonationInfoSection(props);
const profileImage = "data:image/jpeg;base64,aW1hZ2Vt";
const withImage = DonationInfoSection({ ...props, ongs: [{ id: 20, name: "Patas", profile_image: profileImage }] });
const imageCard = OngCard(cards(withImage)[0]);
assert.equal(find(imageCard, (item) => item.src === profileImage).length, 1, "Card usa a imagem cadastrada da ONG");
assert.match(renderToStaticMarkup(imageCard), /data-slot="avatar"/);
assert.doesNotMatch(renderToStaticMarkup(OngCard(cards(tree)[0])), /data-slot="avatar"/, "Sem imagem, sem quadrado");
const beforeScene = DonationInfoSection({ ...props, loadState: { status: "loading" } });
const beforeSceneHtml = renderToStaticMarkup(beforeScene);
assert.match(beforeSceneHtml, /<h1[^>]*>Cidoe: doação para ONGs em uma cidade 3D/);
assert.match(beforeSceneHtml, /href="\/sobre"/);
assert.match(beforeSceneHtml, /<img[^>]*src="\/cat_dog.jpeg"[^>]*loading="lazy"/, "Foto disponível antes do WebGL, com lazy loading nativo");
assert.equal(find(imageCard, (item) => item.src === profileImage)[0].loading, "lazy", "Avatar não espera a cena");
const html = renderToStaticMarkup(tree);
assert.match(html, /src="\/cat_dog.jpeg"[^>]*width="1024" height="947"/);
assert.match(html, /<div class="pixel [^"]*aspect-square bg-muted"><picture><source srcSet="\/cat_dog.webp" type="image\/webp"\/>/, "Foto 1:1 na moldura do DS (5.3), WebP com JPG de reserva");
assert.match(html, /animate-fill/, "Espera em blocos enchendo (DS 5.7)");
assert.match(html, /bg-background pattern-paws/, "Fundo de patas do DS");
assert.match(html, /max-w-\[1240px\]/);
assert.match(html, /01<\/span><h2[^>]*>Doações na cidade/, "Cabeçalho numerado do DS, abaixo do H1");
assert.ok(html.indexOf("<header") < html.indexOf("Valor simulado"));
assert.ok(html.indexOf("Valor simulado") < html.indexOf("<ul"));
assert.match(html, /<li class="flex"><button type="button" class="[^"]*pixel bevel-edge/, "ONG em card clicável (design CardOng)");
assert.doesNotMatch(html, /border-t|border-b|h-px|Páginas de contribuições|Edifício #/, "Sem hairline nem lista individual");
assert.match(html, /R\$.*0,30/, "Total em centavos, sem duplicar edifício multiongs");
assert.match(html, />2<\/p><p[^>]*>ONGs na cidade</);
assert.doesNotMatch(html, /aria-label="Ver edifícios|No filtro|ver na cidade/, "Nome acessível = conteúdo do card; card abre o perfil");
assert.equal(cardHtml(tree).length, 2);
assert.ok(cardHtml(tree).every((part) => part.includes('<span class="sr-only">, ver perfil</span>')));
const actions = cards(tree);
assert.equal(actions.length, 2);
actions[0].onView();
assert.equal(viewed, 20, "ONG com mais edifícios primeiro; callback usa id real");
const repeated = DonationInfoSection({ ...props, donations: [
  { id: 1, value: 1, cityId: 10, ongIds: [30, 30, 30] },
  { id: 2, value: 1, cityId: 10, ongIds: [20] },
  { id: 3, value: 1, cityId: 10, ongIds: [20] },
] });
assert.equal(cards(repeated)[0].ong.id, 20, "ONG repetida no registro não duplica contagem");

const manyOngs = Array.from({ length: 12 }, (_, index) => ({ id: index + 20, name: "ONG " + index }));
const limited = DonationInfoSection({ ...props, ongs: manyOngs });
assert.equal(cards(limited).length, 6);
assert.match(renderToStaticMarkup(limited), /6 de 12 ONGs/);
assert.deepEqual(manyOngs.map((ong) => ong.id), Array.from({ length: 12 }, (_, index) => index + 20), "Ordenação não altera snapshot");
const selected = DonationInfoSection({ ...props, ongs: manyOngs, filter: { cityId: 10, ongId: 31 } });
const selectedActions = cards(selected);
assert.equal(selectedActions.length, 6);
assert.equal(selectedActions[0].ong.name, "ONG 11", "ONG selecionada fora das primeiras seis permanece acessível");
selectedActions[0].onView();
assert.equal(viewed, 31);
assert.match(renderToStaticMarkup(selected), /Valor simulado neste recorte/);
find(selected, (item) => item.children === "Limpar filtros")[0].onClick();
assert.deepEqual(filter, {});
assert.match(renderToStaticMarkup(DonationInfoSection({ ...props, ongs: [], donations: [] })), /Nenhuma ONG disponível/);
assert.match(renderToStaticMarkup(DonationInfoSection({ ...props, donations: [] })), /Nenhum edifício encontrado/);
assert.match(renderToStaticMarkup(DonationInfoSection({ ...props, loadState: { status: "loading" } })), /role="status"/);
const failed = DonationInfoSection({ ...props, loadState: { status: "error", message: "Falha" } });
assert.match(renderToStaticMarkup(failed), /role="alert"/);
find(failed, (item) => item.onClick === props.onRetry)[0].onClick();
assert.equal(retried, true);
const photo = await readFile(new URL("../public/cat_dog.jpeg", import.meta.url));
const photoBlob = createHash("sha1").update("blob " + photo.length + "\0").update(photo).digest("hex");
assert.equal(photoBlob, "5209301eacc8a04d45c3ff6d8346d278d51acca7", "Foto idêntica à video-2");

// Executa as funções e listeners reais, com scroll/DOM simulados.
const source = await readFile(new URL("../src/components/CitySceneEditor.tsx", import.meta.url), "utf8");
const ast = ts.createSourceFile("CitySceneEditor.tsx", source, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
const editor = ast.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === "CitySceneEditor");
const scrollFunctions = editor.body.statements.filter((node) => ts.isVariableStatement(node)
  && node.declarationList.declarations.some((item) => ["scrollToInfo", "scrollToScene"].includes(item.name.getText(ast))));
const effect = editor.body.statements.find((node) => ts.isExpressionStatement(node)
  && node.getText(ast).includes('el.addEventListener("wheel"'));
class Element {
  parentElement = null;
  overflowY = "visible";
  scrollHeight = 0;
  clientHeight = 0;
}
const el = Object.assign(new Element(), { clientHeight: 800, scrollTop: 0 });
const listeners = new Map();
const scrolls = [];
el.scrollTo = (options) => scrolls.push(options);
el.addEventListener = (name, callback, options) => listeners.set(name, { callback, options });
el.removeEventListener = (name, callback) => {
  assert.equal(callback, listeners.get(name).callback);
  listeners.delete(name);
};
let inInfo = false, cleanup;
const context = {
  scrollRef: { current: el }, HTMLElement: Element,
  getComputedStyle: (node) => ({ overflowY: node.overflowY }),
  useCallback: (callback) => callback,
  useEffect: (callback) => { cleanup = callback(); },
  setInInfo: (value) => { inInfo = value; },
};
const run = (code) => vm.runInNewContext(ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, context);
run(scrollFunctions.map((node) => node.getText(ast)).join("\n") + "\nObject.assign(globalThis, { scrollToInfo, scrollToScene });");
run(effect.getText(ast));
context.scrollToInfo();
assert.equal(scrolls.at(-1).top, 800);
assert.equal(scrolls.at(-1).behavior, "smooth");
context.scrollToScene();
assert.equal(scrolls.at(-1).top, 0);
assert.equal(scrolls.at(-1).behavior, "smooth");
assert.equal(listeners.get("wheel").options.passive, false);
function wheel(deltaY, target = el) {
  let prevented = false;
  const before = scrolls.length;
  listeners.get("wheel").callback({ deltaY, target, preventDefault() { prevented = true; } });
  return { prevented, scrolled: scrolls.length > before };
}
assert.deepEqual(wheel(100), { prevented: true, scrolled: false }, "Roda para baixo não sai da cena");
assert.deepEqual(wheel(-100), { prevented: false, scrolled: false });
el.scrollTop = 800;
assert.deepEqual(wheel(-100), { prevented: true, scrolled: true }, "Roda para cima no topo da seção retorna suavemente");
assert.equal(scrolls.at(-1).behavior, "smooth");
el.scrollTop = 1000;
assert.deepEqual(wheel(-100), { prevented: false, scrolled: false }, "Conteúdo da seção rola normalmente");
const panel = Object.assign(new Element(), { parentElement: el, overflowY: "auto", scrollHeight: 900, clientHeight: 300 });
const panelChild = Object.assign(new Element(), { parentElement: panel });
el.scrollTop = 800;
assert.deepEqual(wheel(-100, panelChild), { prevented: false, scrolled: false }, "Painéis internos não perdem sua rolagem");
el.scrollTop = 401;
listeners.get("scroll").callback();
assert.equal(inInfo, true, "Retorno aparece após metade da viewport");
el.scrollTop = 400;
listeners.get("scroll").callback();
assert.equal(inInfo, false);

let section;
function findSection(node) {
  if (ts.isJsxSelfClosingElement(node) && node.tagName.getText(ast) === "DonationInfoSection") section = node;
  ts.forEachChild(node, findSection);
}
findSection(editor);
const attributes = section.attributes.properties;
const viewOng = attributes.find((item) => item.name?.getText(ast) === "onViewOng").initializer.expression;
let profileOngId = null;
filter = undefined;
const scrollCount = scrolls.length;
context.setProfileOngId = (id) => { profileOngId = id; };
run("(" + viewOng.getText(ast) + ")(30)");
assert.equal(profileOngId, 30, "Card da ONG abre o perfil");
assert.equal(filter, undefined, "Card não filtra a cidade");
assert.equal(scrolls.length, scrollCount, "Card não volta à cena");
cleanup();
assert.equal(listeners.size, 0, "Unmount remove listeners");
console.log("Seção: composição do DS, foto original, 6 ONGs em cards clicáveis, totais, filtros e navegação suave OK.");
