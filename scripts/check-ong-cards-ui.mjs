// node scripts/check-ong-cards-ui.mjs — cards de ONG da home (design CardOng) no app de verdade
// (Chrome headless + CDP), desktop 1280×800 e celular 360×760 com toque na mesma execução.
//
// Objetivo: o card fiel ao design e o fluxo da lista "02 Explore as ONGs da cidade".
// 1. Medidas e cores computadas (card, foto, nome, cidade, frase, seta), 3 colunas 16×18 px no desktop e 1 coluna
//    com 10 px no celular, reticências no nome e na frase, foto só quando há imagem, sem tap highlight, nome acessível
//    "…, ver perfil".
// 2. Desktop: hover (fundo, bisel, seta anda 3 px), Tab → contorno âmbar 3 px a 6 px, pressionado (padding 16/16,
//    bisel 2 px; soltar fora não abre nada). Transições do design (fundo/sombra 160 ms, seta 220 ms).
// 3. Clique (desktop), toque (celular) e Tab + Enter abrem o perfil daquela ONG (título = nome, conteúdo do
//    GET /api/ong/:id); a cena não filtra e a home não rola. Esc fecha e o foco volta ao card.
// 4. GET /api/ong só sai quando a lista chega perto da tela (não na abertura), e uma vez só.
// 5. Entrada em sequência termina com todos os li em opacidade 1. REDUCE=1: sem animação, sem transição, seta parada.
// Console sem erro. GET /api/ong e /api/ong/:id simulados (Fetch do CDP) sobre o catálogo real: as 6 ONGs da lista
// viram 4 com logo, cidade e frase (2 longas, para as reticências), 1 sem foto e 1 só com nome. O miolo do perfil
// (fotos, estados, Doar) é do check-ong-profile-ui.mjs.
//
// Precisa: dev server (http://localhost:5173) + API e Google Chrome. Variáveis: URL, CHROME, REDUCE=1,
// SHOTS=pasta pra salvar telas (fora do repo).
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const URL = process.env.URL ?? "http://localhost:5173/";
const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const SHOTS = process.env.SHOTS;
const REDUCE = process.env.REDUCE === "1";

// --- Fixture: perfis das 6 ONGs mostradas, na ordem da lista ---
const LOGO = "data:image/svg+xml;base64," + Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8" shape-rendering="crispEdges"><path fill="#3A5134" d="M3 0h2v1h1v1h1v1h1v5h-8v-5h1v-1h1v-1h1z"/><path fill="#F2EEE3" d="M2 4h1v1h-1zM5 4h1v1h-1zM3 5h2v2h-2z"/></svg>`).toString("base64");
const LONG = "Resgata cães abandonados em Curitiba, cuida da saúde de cada um e procura uma nova família para eles.";
const city = { id: 4106902, name: "Curitiba", uf: "PR" };
const FIXTURE = [
  { profile_image: LOGO, city, bio: LONG },
  { profile_image: LOGO, city, bio: "Lares temporários para gatos." },
  { profile_image: LOGO, city, bio: LONG },
  { profile_image: LOGO, city, bio: "Castração gratuita no litoral." },
  { city, bio: "Cuida de cães e gatos idosos." }, // sem foto
  {}, // só nome
];
const catalog = await fetch(new globalThis.URL("api/ong", URL)).then((r) => r.json()).then((body) => body.data);
const profile = (ong) => ({ ...ong, ...FIXTURE[api.shown.indexOf(ong.id)] });
/** Ids das ONGs na lista (lidos antes da busca), GET /api/ong e GET /api/ong/:id pedidos pelo app. */
const api = { shown: [], lists: 0, singles: 0 };

const port = 9400 + Math.floor(Math.random() * 400);
const profileDir = mkdtempSync(join(tmpdir(), "cidoe-ong-cards-"));
// Metal: SwiftShader deixava a cena em branco.
const chrome = spawn(CHROME, [
  "--headless=new", "--use-angle=metal", "--enable-gpu", `--remote-debugging-port=${port}`,
  `--user-data-dir=${profileDir}`, "--window-size=1440,900", "--no-first-run", "about:blank",
], { stdio: "ignore" });
// Chrome órfão segura a porta de debug; perfil temporário não fica pra trás.
process.on("exit", () => {
  try { chrome.kill("SIGKILL"); } catch { /* já saiu */ }
  rmSync(profileDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let target;
for (let i = 0; i < 50 && !target; i++) {
  await sleep(200);
  try {
    target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page");
  } catch { /* Chrome ainda subindo */ }
}
if (!target) throw new Error("Chrome não abriu a porta de debug");
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve) => { ws.onopen = resolve; });
let seq = 0;
const waiting = new Map();
const problems = [];
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++seq;
  waiting.set(id, (data) => (data.error ? reject(new Error(`${method}: ${data.error.message}`)) : resolve(data.result)));
  ws.send(JSON.stringify({ id, method, params }));
});
const evaluate = async (expression) => {
  const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
};
function route(requestId, path) {
  const single = path.match(/^\/api\/ong\/(\d+)$/);
  if (!single && path !== "/api/ong") return send("Fetch.continueRequest", { requestId }).catch(() => {});
  const ong = single && catalog.find((o) => o.id === Number(single[1]));
  if (single) api.singles++; else api.lists++;
  const [status, body] = single ? (ong ? [200, { data: profile(ong) }] : [404, { message: "ONG não encontrada" }]) : [200, { data: catalog.map(profile) }];
  send("Fetch.fulfillRequest", { requestId, responseCode: status, responseHeaders: [{ name: "Content-Type", value: "application/json" }],
    body: Buffer.from(JSON.stringify(body)).toString("base64") }).catch(() => {});
}
ws.onmessage = (message) => {
  const data = JSON.parse(message.data);
  if (data.id && waiting.has(data.id)) { waiting.get(data.id)(data); waiting.delete(data.id); }
  if (data.method === "Runtime.exceptionThrown") problems.push(`exceção: ${data.params.exceptionDetails.exception?.description ?? data.params.exceptionDetails.text}`);
  if (data.method === "Runtime.consoleAPICalled" && data.params.type === "error") {
    problems.push(`error: ${data.params.args.map((arg) => arg.value ?? arg.description ?? "").join(" ")}`);
  }
  if (data.method === "Fetch.requestPaused") route(data.params.requestId, new globalThis.URL(data.params.request.url).pathname);
  // Aviso de saída (beforeunload) depois de interagir: sem aceitar, a navegação do celular trava.
  if (data.method === "Page.javascriptDialogOpening") send("Page.handleJavaScriptDialog", { accept: true }).catch(() => {});
};

await send("Runtime.enable");
await send("Page.enable");
await send("Fetch.enable", { patterns: [{ urlPattern: "*/api/ong*", requestStage: "Request" }] });
// Filtro da cena fica no localStorage: cada abertura começa limpa. Aviso de pré-lançamento (20 s) fora deste teste.
await send("Page.addScriptToEvaluateOnNewDocument", { source: `try { localStorage.clear(); localStorage.setItem("cidoe:prelaunch:status-seen", "1"); } catch {}` });
if (REDUCE) await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });

// --- Helpers ---
let mobile = false;
const where = () => (mobile ? "celular" : "desktop");
const scroller = `document.getElementById("city-scene").parentElement`;
const list = `document.querySelector("#donation-info ul:has(> li > button)")`;
const cards = `[...document.querySelectorAll("#donation-info li > button")]`;
const fiberProps = (el, key) => `(() => { const el = ${el}; let f = el[Object.keys(el).find((k) => k.startsWith("__reactFiber"))];
  while (f && !f.memoizedProps?.${key}) f = f.return; return f.memoizedProps; })()`;
const section = fiberProps(`document.getElementById("donation-info")`, "onViewOng");
const settled = `${list}.children.length > 0 && [...${list}.children].every((li) => { const s = getComputedStyle(li);
  return s.opacity === "1" && (s.transform === "none" || s.transform === "matrix(1, 0, 0, 1, 0, 0)"); })`;
const prof = `[...document.querySelectorAll('[role="dialog"][aria-busy]')].find((d) => d.dataset.state === "open")`;
// Fechado de vez: conteúdo e véu saíram.
const profGone = `!document.querySelector('[role="dialog"][aria-busy], [data-slot="dialog-overlay"][data-state="closed"]')`;
// Título do perfil: texto do aria-labelledby.
const title = `document.getElementById(${prof}?.getAttribute("aria-labelledby"))?.textContent.trim()`;

const waitFor = async (expression, label, timeout = 15_000) => {
  for (const start = Date.now(); Date.now() - start < timeout; await sleep(100)) {
    if (await evaluate(expression)) return;
  }
  if (SHOTS) await send("Page.captureScreenshot", { format: "png" }).then(({ data }) => writeFileSync(join(SHOTS, "falha.png"), Buffer.from(data, "base64")), () => {});
  throw new Error(`tempo esgotado (${where()}): ${label}`);
};
const shot = async (name) => {
  if (!SHOTS) return;
  await sleep(300);
  const { data } = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(SHOTS, `cards-${mobile ? "m" : "d"}-${name}.png`), Buffer.from(data, "base64"));
};
/** Centro do elemento, já visível e parado. */
const center = (expression) => evaluate(`(async () => { const el = ${expression}; el.scrollIntoView({ block: "nearest" });
  for (let last = "", still = 0, i = 0; ; i++, await new Promise(requestAnimationFrame)) {
    const r = el.getBoundingClientRect(), point = [r.x + r.width / 2, r.y + r.height / 2];
    still = point.join() === last ? still + 1 : 0;
    if (still === 2 || i === 60) return point;
    last = point.join();
  } })()`);
const mouse = (type, [x, y], extra = {}) => send("Input.dispatchMouseEvent", { type, x, y, ...extra });
/** Toque (celular) ou clique (desktop): eventos de ponteiro reais, não `.click()`. */
async function tap(expression) {
  const [x, y] = await center(expression);
  if (mobile) {
    await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } else {
    await mouse("mouseMoved", [x, y]);
    for (const type of ["mousePressed", "mouseReleased"]) await mouse(type, [x, y], { button: "left", clickCount: 1 });
  }
}
const KEYS = { Tab: 9, Enter: 13, Escape: 27 };
async function press(key) {
  const base = { key, code: key, windowsVirtualKeyCode: KEYS[key] };
  await send("Input.dispatchKeyEvent", { type: "keyDown", ...base, ...(key === "Enter" && { text: "\r" }) });
  await sleep(50);
  await send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
}
async function axName(expression) {
  const { result } = await send("Runtime.evaluate", { expression });
  const { nodes } = await send("Accessibility.getPartialAXTree", { objectId: result.objectId, fetchRelatives: false });
  return nodes[0].name.value;
}
/** Estilo do card i (e da seta) como o design descreve. */
const look = (i) => evaluate(`(() => { const b = ${cards}[${i}], s = getComputedStyle(b), a = b.querySelector("svg"), sa = getComputedStyle(a);
  return { bg: s.backgroundColor, shadow: s.boxShadow, pad: [s.paddingTop, s.paddingBottom].join(" "), outline: s.outline, offset: s.outlineOffset,
    arrow: sa.color, arrowX: a.getBoundingClientRect().x - b.getBoundingClientRect().x, focus: b.matches(":focus-visible"), active: b.matches(":active"),
    transition: [s.transitionProperty, s.transitionDuration, s.transitionTimingFunction], arrowTransition: [sa.transitionProperty, sa.transitionDuration, sa.transitionTimingFunction] }; })()`);
const INK = ["0px -3px", "0px 3px", "-3px 0px", "3px 0px"];
const ring = (shadow, color) => INK.every((offset) => shadow.includes(`${color} ${offset} 0px 0px`));
const bevel = (shadow, color, width) => shadow.includes(`${color} 0px -${width}px 0px 0px inset`);
const C = { ink: "rgb(30, 42, 27)", card: "rgb(251, 249, 243)", edge: "rgb(217, 211, 194)", hover: "rgb(220, 228, 213)", bevelHover: "rgb(201, 213, 192)",
  muted: "rgb(74, 84, 70)", arrowOn: "rgb(58, 81, 52)" };
const noTransition = ([property, duration]) => property === "none" || duration.split(", ").every((d) => d === "0s");

/** Abre o perfil do card i (já aberto pelo chamador), confere e fecha com Esc: foco volta ao card, cena e rolagem intactas. */
async function checkProfile(i, opened, label) {
  const before = await evaluate(`({ top: ${scroller}.scrollTop, buildings: ${section}.donations.length })`);
  const singles = api.singles;
  await opened();
  await waitFor(`${prof}?.getAttribute("aria-busy") === "false"`, `perfil abre (${label})`);
  const ong = profile(catalog.find((o) => o.id === api.shown[i]));
  assert.equal(await evaluate(title), ong.name, `${where()}: perfil da ONG do card (${label})`);
  assert.ok(api.singles > singles, `${where()}: perfil busca GET /api/ong/:id (${label})`);
  if (ong.bio) assert.ok(await evaluate(`${prof}.innerText.includes(${JSON.stringify(ong.bio)}) && ${prof}.innerText.includes("Curitiba/PR")`), `${where()}: perfil com bio e cidade do fixture (${label})`);
  // Parado: modal e itens em cascata com opacidade 1 (nada preso no fade da troca carregando → perfil).
  await waitFor(`[${prof}, ${prof}.querySelector('[data-slot="dialog-close"]').nextElementSibling.firstElementChild, ...${prof}.querySelectorAll("[data-in]")].every((e) => getComputedStyle(e).opacity === "1")`, `perfil visível (${label})`);
  await shot(`perfil-${label}`);
  const after = await evaluate(`({ top: ${scroller}.scrollTop, buildings: ${section}.donations.length, ongId: ${section}.filter.ongId ?? null })`);
  assert.deepEqual(after, { ...before, ongId: null }, `${where()}: cena sem filtro e home sem rolar (${label})`);
  await press("Escape");
  await waitFor(`${profGone} && document.activeElement === ${cards}[${i}]`, `Esc fecha e o foco volta ao card (${label})`);
  assert.equal(await evaluate(`${scroller}.scrollTop`), before.top, `${where()}: fechar não rola a home (${label})`);
}

async function flow() {
  await send("Emulation.clearDeviceMetricsOverride");
  await send("Emulation.setTouchEmulationEnabled", { enabled: false });
  await send("Page.navigate", { url: URL });
  await waitFor(`!!document.querySelector("canvas")`, "canvas da cena", 60_000);
  // Emular só depois do canvas: antes da navegação segurava a cena lazy.
  await send("Emulation.setDeviceMetricsOverride", mobile
    ? { width: 360, height: 760, deviceScaleFactor: 2, mobile: true }
    : { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  if (mobile) await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await waitFor(`!document.querySelector(".ld") && ${cards}.length === 6`, "lista com 6 ONGs", 60_000);

  // 4 · Abertura: lista longe da tela, nada de GET /api/ong.
  api.lists = 0;
  api.shown = await evaluate(`${cards}.map((b) => ${fiberProps("b", "onView")}.ong.id)`);
  await sleep(1500);
  assert.equal(api.lists, 0, `${where()}: GET /api/ong não sai na abertura`);

  // 5 · Lista entra na tela: anima em sequência (REDUCE: nada se mexe) e para com tudo em opacidade 1.
  const moved = await evaluate(`(async () => { const list = ${list}; list.scrollIntoView({ block: "center" }); let moved = false;
    for (const t0 = performance.now(); performance.now() - t0 < 1500; await new Promise(requestAnimationFrame))
      moved ||= [...list.children].some((li) => getComputedStyle(li).opacity !== "1" || li.getAnimations().length > 0);
    return moved; })()`);
  assert.equal(moved, !REDUCE, `${where()}: entrada ${REDUCE ? "sem animação (movimento reduzido)" : "em sequência"}`);
  await waitFor(settled, "entrada termina com todos os li em opacidade 1", 5_000);
  await waitFor(`${cards}.slice(0, 4).every((b) => b.querySelector('[data-slot="avatar"] img'))`, "perfis chegam (logo nas 4 primeiras)");
  assert.equal(api.lists, 1, `${where()}: GET /api/ong ao chegar perto da lista`);
  await shot("lista");

  // 1 · Medidas e cores do design.
  const facts = await evaluate(`(() => { const s = (e) => getComputedStyle(e), ul = ${list}, cs = ${cards};
    const parts = (b) => { const photo = b.querySelector('[data-slot="avatar"]'); return { photo, text: [...(photo ? photo.nextElementSibling : b.firstElementChild).children] }; };
    const b = cs[0], { photo, text: [name, city, bio] } = parts(b), img = photo.querySelector("img"), arrow = b.querySelector("svg");
    const card = s(b), p = s(photo), n = s(name), c = s(city), d = s(bio), a = s(arrow);
    return {
      grid: [s(ul).gridTemplateColumns.split(" ").length, s(ul).rowGap, s(ul).columnGap, new Set(cs.map((e) => Math.round(e.getBoundingClientRect().x))).size],
      card: [card.marginTop, card.marginLeft, card.display, card.alignItems, card.columnGap, card.minHeight, card.paddingTop, card.paddingRight, card.paddingBottom, card.paddingLeft, card.backgroundColor, card.webkitTapHighlightColor],
      cardShadow: card.boxShadow,
      photo: [photo.getBoundingClientRect().width, photo.getBoundingClientRect().height, p.marginTop, p.backgroundColor, p.alignSelf, s(img).objectFit],
      photoShadow: p.boxShadow,
      name: [n.fontSize, n.fontWeight, n.lineHeight, n.letterSpacing, n.whiteSpace, n.overflow, n.textOverflow, n.color],
      city: [c.fontFamily.split(",")[0].replace(/"/g, ""), c.fontSize, c.lineHeight, c.color, city.textContent],
      bio: [d.fontSize, d.lineHeight, d.color, d.marginTop, d.whiteSpace, d.overflow, d.textOverflow, bio.scrollWidth > bio.clientWidth],
      arrow: [arrow.getBoundingClientRect().width, arrow.getBoundingClientRect().height, a.color],
      photos: cs.map((e) => !!parts(e).photo), lines: cs.map((e) => parts(e).text.length),
      noPhotoX: Math.round(parts(cs[4]).text[0].getBoundingClientRect().x - cs[4].getBoundingClientRect().x),
    }; })()`);
  assert.deepEqual(facts.grid, mobile ? [1, "10px", "10px", 1] : [3, "16px", "18px", 3], `${where()}: colunas e gaps`);
  assert.deepEqual(facts.card, ["3px", "3px", "flex", "center", "12px", "96px", "14px", "16px", "18px", "16px", C.card, "rgba(0, 0, 0, 0)"], `${where()}: card`);
  assert.ok(ring(facts.cardShadow, C.ink) && bevel(facts.cardShadow, C.edge, 4), `${where()}: contorno 3px tinta + bisel 4px — ${facts.cardShadow}`);
  assert.deepEqual(facts.photo, [48, 48, "2px", C.edge, "flex-start", "cover"], `${where()}: foto 48×48`);
  assert.ok(["0px -2px", "0px 2px", "-2px 0px", "2px 0px"].every((o) => facts.photoShadow.includes(`${C.ink} ${o} 0px 0px`)), `${where()}: foto com contorno 2px`);
  assert.deepEqual(facts.name, ["16px", "800", "20.8px", "-0.16px", "nowrap", "hidden", "ellipsis", C.ink], `${where()}: nome`);
  assert.deepEqual(facts.city, ["JetBrains Mono", "12px", "18px", C.muted, "Curitiba, PR"], `${where()}: cidade`);
  assert.deepEqual(facts.bio, ["13px", "18.2px", C.muted, "2px", "nowrap", "hidden", "ellipsis", true], `${where()}: frase em 1 linha com reticências`);
  assert.deepEqual(facts.arrow, [16, 14, C.muted], `${where()}: seta`);
  assert.deepEqual(facts.photos, [true, true, true, true, false, false], `${where()}: foto só quando há imagem`);
  assert.deepEqual(facts.lines, [3, 3, 3, 3, 3, 1], `${where()}: só nome → só a linha do nome`);
  assert.equal(facts.noPhotoX, 16, `${where()}: sem foto, texto encosta no padding`);
  const names = await evaluate(`${cards}.map((b) => ${fiberProps("b", "onView")}.ong.name)`);
  // Chrome põe espaço entre blocos ("Nome , ver perfil"), como no design.
  assert.match(await axName(`${cards}[5]`), new RegExp(`^${names[5]} ?, ver perfil$`), `${where()}: nome acessível = conteúdo + ", ver perfil"`);
  assert.match(await axName(`${cards}[0]`), new RegExp(`^${names[0]} Curitiba, PR ${LONG} ?, ver perfil$`), `${where()}: nome acessível com cidade e frase`);

  const rest = await look(1);
  if (REDUCE) {
    assert.ok(noTransition(rest.transition) && noTransition(rest.arrowTransition), `${where()}: movimento reduzido sem transição`);
  } else {
    assert.deepEqual(rest.transition, ["background-color, box-shadow", "0.16s", "ease-out"], `${where()}: transição do card`);
    assert.deepEqual(rest.arrowTransition, ["translate, color", "0.22s, 0.16s", "cubic-bezier(0.22, 1, 0.36, 1), ease-out"], `${where()}: transição da seta`);
  }

  // 2 · Hover, pressionado e foco (desktop: mouse e teclado); Tab + Enter abre o perfil.
  if (!mobile) {
    await mouse("mouseMoved", await center(`${cards}[1]`));
    await sleep(300);
    const hover = await look(1);
    assert.equal(hover.bg, C.hover, "hover: fundo verde-100");
    assert.ok(ring(hover.shadow, C.ink) && bevel(hover.shadow, C.bevelHover, 4), `hover: bisel verde-150 — ${hover.shadow}`);
    assert.equal(hover.arrow, C.arrowOn, "hover: seta verde-700");
    assert.equal(Math.round(hover.arrowX - rest.arrowX) || 0, REDUCE ? 0 : 3, "hover: seta anda 3px (parada com movimento reduzido)");
    await shot("hover");

    await mouse("mousePressed", await center(`${cards}[1]`), { button: "left", clickCount: 1 });
    await sleep(250);
    const pressed = await look(1);
    assert.ok(pressed.active, "pressionado: :active");
    assert.equal(pressed.pad, "16px 16px", "pressionado: padding 16/16");
    assert.ok(pressed.bg === C.hover && bevel(pressed.shadow, C.bevelHover, 2), `pressionado: bisel 2px — ${pressed.shadow}`);
    await mouse("mouseMoved", [2, 2]);
    await mouse("mouseReleased", [2, 2], { button: "left", clickCount: 1 });
    await sleep(300);
    assert.ok(await evaluate(profGone), "soltar fora do card não abre o perfil");

    // Clique no texto logo antes da lista: o Tab seguinte cai no 1º card, pelo teclado (:focus-visible).
    const [x, y] = await center(`${list}.previousElementSibling`);
    await mouse("mouseMoved", [x, y]);
    for (const type of ["mousePressed", "mouseReleased"]) await mouse(type, [x, y], { button: "left", clickCount: 1 });
    await mouse("mouseMoved", [2, 2]);
    await press("Tab");
    await sleep(300);
    const focus = await look(0);
    assert.ok(await evaluate(`document.activeElement === ${cards}[0]`) && focus.focus, "Tab foca o 1º card (:focus-visible)");
    assert.deepEqual([focus.outline, focus.offset], ["rgb(227, 163, 59) solid 3px", "6px"], "foco: contorno âmbar 3px a 6px");
    assert.equal(focus.arrow, C.arrowOn, "foco: seta verde-700");
    assert.equal(Math.round(focus.arrowX - rest.arrowX) || 0, REDUCE ? 0 : 3, "foco: seta anda 3px (parada com movimento reduzido)");
    await shot("foco");
    await checkProfile(0, () => press("Enter"), "Enter");
  }

  // 3 · Clique/toque no 3º card abre o perfil dele.
  await checkProfile(2, () => tap(`${cards}[2]`), mobile ? "toque" : "clique");
  assert.equal(api.lists, 1, `${where()}: GET /api/ong uma vez só`);
}

for (const isMobile of [false, true]) {
  mobile = isMobile;
  await flow();
}
assert.deepEqual(problems, [], "console sem erro");
console.log(`Cards de ONG na tela${REDUCE ? " (movimento reduzido)" : ""}: desktop e celular — medidas e cores do design, colunas, reticências, foto só com imagem, nome acessível, hover/foco/pressionado, perfil pelo clique, toque e Enter (Esc devolve o foco), GET /api/ong preguiçoso e entrada OK.`);
process.exit(0);
