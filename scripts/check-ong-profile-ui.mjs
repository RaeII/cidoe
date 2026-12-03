// node scripts/check-ong-profile-ui.mjs — perfil público da ONG (design PerfilONG) no app de verdade
// (Chrome headless + CDP), desktop 1280×800 e celular 360×760 com toque na mesma execução.
//
// Objetivo: o modal fiel ao design e o fluxo ponta a ponta, conferindo o que a tela mostra e o leitor de tela recebe.
// 1. Card do edifício → linha da ONG → perfil completo: foco no modal, aria-labelledby = nome, medidas do design
//    (capa 3:1 com régua 3px, logo subindo 24/28px, identidade em 2 linhas no celular e 1 no desktop, X, fontes),
//    meta mono "Cidade/UF · desde AAAA", 2 números em grade de 3, fotos (faixa que rola no celular, grade 3 no
//    desktop, só a faixa do celular focável), redes em nova aba com noopener noreferrer; sem rounded-/shadow-.
//    Tab preso; Esc fecha só o perfil e o foco volta à linha.
// 2. Estados: sem fotos (sem capa, X tinta), sem logo (iniciais), só nome (sem bio, números, fotos, redes, meta),
//    carregando (esqueleto, aria-busy, "Carregando o perfil") → perfil, erro 500 (role=alert) → Tentar de novo →
//    perfil, 404 → "Perfil indisponível.". Cada reabertura busca de novo (estado não fica preso).
// 3. Doar no perfil do card → Contribuir na etapa Valor com a ONG, foco no título.
// 4. Contribuir → Ver perfil: mostra o perfil da lista na hora (sem GET /ong/:id); Esc fecha só o perfil (sem
//    pergunta de saída) e devolve o foco ao Ver perfil; Doar → etapa Valor.
// 5. Corrida: Ver perfil antes da lista chegar → perfil busca sozinho; a lista chega no meio da troca de estado
//    → perfil continua visível (nada preso em opacidade 0).
// Console sem erro. REDUCE=1: movimento reduzido (abre e troca de estado sem animação, conferido).
// API simulada por interceptação (Fetch do CDP): sessão e rotas "me" (não cria conta nem manda e-mail), GET /ong
// e GET /ong/:id com perfil de fixture sobre o catálogo real (nome), fotos em /ong/:id/images/:n.
//
// Precisa: dev server (http://localhost:5173) + API e Google Chrome. Variáveis: URL, CHROME, ID (edifício), REDUCE=1,
// SHOTS=pasta pra salvar telas (fora do repo) e PHOTOS=pasta com as fotos de fixture (jpg/png/svg, em ordem de
// nome; um *logo*.svg vira a logo). Sem PHOTOS: public/cat_dog.jpeg nas 7 fotos.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";

const URL = process.env.URL ?? "http://localhost:5173/";
const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const SHOTS = process.env.SHOTS;
const REDUCE = process.env.REDUCE === "1";
// Edifício da cidade inicial do pré-lançamento (`createSeedBuildings`: -1_000_000 − índice, uma ONG cada).
const ID = Number(process.env.ID ?? -1_000_000);
const TYPES = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".svg": "image/svg+xml", ".webp": "image/webp" };

// --- Fixture: 7 fotos (capa + 6) e logo ---
const files = process.env.PHOTOS ? readdirSync(process.env.PHOTOS).filter((f) => TYPES[extname(f)]).sort().map((f) => join(process.env.PHOTOS, f)) : [];
const logoFile = files.find((f) => /logo/i.test(f));
const photoFiles = files.filter((f) => f !== logoFile);
const PHOTOS = Array.from({ length: 7 }, (_, i) => {
  const path = photoFiles[i % photoFiles.length] ?? new globalThis.URL("../public/cat_dog.jpeg", import.meta.url).pathname;
  return { body: readFileSync(path), type: TYPES[extname(path)] };
});
const dataUri = (type, body) => `data:${type};base64,${Buffer.from(body).toString("base64")}`;
const LOGO = logoFile ? dataUri("image/svg+xml", readFileSync(logoFile))
  : dataUri("image/svg+xml", `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8" shape-rendering="crispEdges"><path fill="#3A5134" d="M3 0h2v1h1v1h1v1h1v5h-8v-5h1v-1h1v-1h1z"/><path fill="#F2EEE3" d="M2 4h1v1h-1zM5 4h1v1h-1zM3 5h2v2h-2z"/></svg>`);
const BIO = "Resgata cães abandonados em Curitiba, cuida da saúde de cada um e procura uma nova família para eles. Tem atendimento veterinário próprio.";
const NULLS = { profile_image: null, bio: null, city: null, rescued_animals: null, founded_year: null, instagram_url: null, facebook_url: null, tiktok_url: null, images: [], received: 0 };
const full = (ong) => ({
  ...ong, profile_image: LOGO, bio: BIO, city: { id: 4106902, name: "Curitiba", uf: "PR" }, founded_year: 2011, rescued_animals: 340, received: 12480,
  instagram_url: "https://instagram.com/abrigo", facebook_url: "https://facebook.com/abrigo", tiktok_url: "https://www.tiktok.com/@abrigo",
  images: PHOTOS.map((_, i) => ({ number: i + 1, url: `/api/ong/${ong.id}/images/${i + 1}` })),
});
const PROFILES = {
  full,
  "sem-fotos": (ong) => ({ ...full(ong), images: [], profile_image: dataUri(PHOTOS[0].type, PHOTOS[0].body) }),
  "sem-logo": (ong) => ({ ...full(ong), profile_image: null }),
  "so-nome": (ong) => ({ ...ong, ...NULLS }),
};

const port = 9400 + Math.floor(Math.random() * 400);
const profileDir = mkdtempSync(join(tmpdir(), "cidoe-ong-profile-"));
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

// --- API simulada ---
const now = new Date().toISOString();
const USER = {
  id: 4242, username: "teste4242", name: "Teste 4242", profile_image: null, email: "t4242@cidoe.test", is_active: true, is_admin: false,
  city: { id: 3550308, name: "São Paulo", uf: "SP" }, discovery_source: null, discovery_source_other: null, onboarding_completed_at: now,
  terms_version: "2026-10-25-beta", terms_accepted_at: now, last_login_at: now, created_at: now, updated_at: now,
};
const catalog = await fetch(new globalThis.URL("api/ong", URL)).then((r) => r.json()).then((body) => body.data);
const byId = (id) => catalog.find((ong) => ong.id === id) ?? { id, name: `ONG ${id}`, ...NULLS };
/** Modo do GET /ong/:id (full, sem-fotos, sem-logo, so-nome, 500, 404, hold) e do GET /ong (pass, hold). */
const api = { ong: "full", list: "pass", singles: 0 };
const held = [];
function json(status, body) {
  return { responseCode: status, responseHeaders: [{ name: "Content-Type", value: "application/json" }], body: Buffer.from(JSON.stringify(body)).toString("base64") };
}
function reply(kind, id) {
  if (kind === "list") return json(200, { data: catalog.map(full) });
  if (api.ong === "500") return json(500, { message: "Erro interno" });
  if (api.ong === "404") return json(404, { message: "ONG não encontrada" });
  return json(200, { data: PROFILES[api.ong](byId(id)) });
}
/** Solta as respostas seguradas de um tipo com o modo atual. */
function release(kind) {
  for (const item of held.filter((h) => h.kind === kind)) {
    held.splice(held.indexOf(item), 1);
    send("Fetch.fulfillRequest", { requestId: item.requestId, ...reply(kind, item.id) }).catch(() => {});
  }
}
function route(requestId, method, path) {
  const fulfill = (data) => send("Fetch.fulfillRequest", { requestId, ...data }).catch(() => {});
  const photo = path.match(/^\/api\/ong\/\d+\/images\/(\d+)$/);
  if (photo) {
    const { body, type } = PHOTOS[(Number(photo[1]) - 1) % PHOTOS.length];
    return fulfill({ responseCode: 200, responseHeaders: [{ name: "Content-Type", value: type }], body: body.toString("base64") });
  }
  const single = path.match(/^\/api\/ong\/(\d+)$/);
  if (single || path === "/api/ong") {
    const kind = single ? "single" : "list";
    if (single) api.singles++;
    if ((single ? api.ong : api.list) === "hold") return void held.push({ requestId, kind, id: Number(single?.[1]) });
    return fulfill(reply(kind, Number(single?.[1])));
  }
  const me = {
    "/api/user/me": { data: USER, expiresIn: 3600 },
    "/api/referral/me": { data: { code: "AAAAAAAA", link: `${URL}?ref=AAAAAAAA`, referral_count: 0, can_apply_referral: false, apply_deadline: now, referrer: null } },
    "/api/customization/me": { data: { progress: { donated: 0, referrals: 0 }, unlockedOptionIds: [], unlockedCategoryKeys: [], pendingRewards: [], signupRewards: null } },
    "/api/club/me": { data: { club: null, canChange: true } },
  }[method === "GET" ? path : ""];
  if (me) return fulfill(json(200, me));
  send("Fetch.continueRequest", { requestId }).catch(() => {});
}
ws.onmessage = (message) => {
  const data = JSON.parse(message.data);
  if (data.id && waiting.has(data.id)) { waiting.get(data.id)(data); waiting.delete(data.id); }
  if (data.method === "Runtime.exceptionThrown") problems.push(`exceção: ${data.params.exceptionDetails.exception?.description ?? data.params.exceptionDetails.text}`);
  if (data.method === "Runtime.consoleAPICalled" && data.params.type === "error") {
    problems.push(`error: ${data.params.args.map((arg) => arg.value ?? arg.description ?? "").join(" ")}`);
  }
  if (data.method === "Fetch.requestPaused") {
    const { requestId, request } = data.params;
    route(requestId, request.method, new globalThis.URL(request.url).pathname);
  }
};

await send("Runtime.enable");
await send("Page.enable");
await send("Fetch.enable", { patterns: [{ urlPattern: "*/api/*", requestStage: "Request" }] });
// Aviso de pré-lançamento (20 s) fora deste teste: tem check próprio.
await send("Page.addScriptToEvaluateOnNewDocument", { source: `try { localStorage.setItem("cidoe:prelaunch:status-seen", "1"); } catch {}` });
if (REDUCE) await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });

// --- Helpers ---
let mobile = false;
const where = () => (mobile ? "celular" : "desktop");
const prof = `[...document.querySelectorAll('[role="dialog"][aria-busy]')].find((d) => d.dataset.state === "open")`;
// Fechado de vez: conteúdo e véu saíram (movimento reduzido: conteúdo some na hora, véu ainda faz fade curto).
const profGone = `!document.querySelector('[role="dialog"][aria-busy], [data-slot="dialog-overlay"][data-state="closed"]')`;
const view = `${prof}?.querySelector('[data-slot="dialog-close"]').nextElementSibling.firstElementChild`;
// Nome acessível do modal: texto do aria-labelledby sem o que é aria-hidden (marca "!" do erro).
const title = `(() => { const el = document.getElementById(${prof}?.getAttribute("aria-labelledby")); if (!el) return null;
  const copy = el.cloneNode(true); copy.querySelectorAll('[aria-hidden="true"]').forEach((node) => node.remove()); return copy.textContent.trim(); })()`;
const titleFont = `(() => { const s = getComputedStyle(document.getElementById(${prof}.getAttribute("aria-labelledby"))); return [s.fontSize, s.fontWeight, s.lineHeight].join(" "); })()`;
const cdlg = `[...document.querySelectorAll('[role="dialog"][data-state="open"]')].find((d) => /contribuição/i.test(d.querySelector("h2")?.textContent ?? ""))`;
const chead = `${cdlg}?.querySelector("h3")`;
const onValue = `${chead}?.textContent.trim() === "Quanto você quer contribuir?" && document.activeElement === ${chead}`;
const radios = `[...${cdlg}.querySelectorAll('[role="radiogroup"][aria-label="ONGs"] [role="radio"]')]`;
const row = `document.querySelector('button[aria-label^="Ver perfil de "]')`;
const trigger = `[...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Simular contribuição")`;
const button = (label, scope = "document") => `[...${scope}.querySelectorAll("button, a")].find((b) => b.offsetParent !== null
  && (b.textContent.replace(/\\s+/g, " ").trim() === ${JSON.stringify(label)} || b.getAttribute("aria-label") === ${JSON.stringify(label)}))`;
// Parado: modal, miolo e itens em cascata com opacidade 1 e sem deslocamento.
const settled = `(() => { const d = ${prof}; if (!d) return false;
  return [d, ${view}, ...d.querySelectorAll("[data-in]")].every((e) => { const s = getComputedStyle(e);
    return s.opacity === "1" && (s.transform === "none" || s.transform === "matrix(1, 0, 0, 1, 0, 0)"); }); })()`;

const waitFor = async (expression, label, timeout = 15_000) => {
  for (const start = Date.now(); Date.now() - start < timeout; await sleep(100)) {
    if (await evaluate(expression)) return;
  }
  const state = await evaluate(`({ title: ${title}, active: document.activeElement?.outerHTML.slice(0, 160), text: ${prof}?.innerText.slice(0, 200) })`).catch(() => null);
  if (SHOTS) await send("Page.captureScreenshot", { format: "png" }).then(({ data }) => writeFileSync(join(SHOTS, "falha.png"), Buffer.from(data, "base64")), () => {});
  throw new Error(`tempo esgotado (${where()}): ${label} — ${JSON.stringify(state)}`);
};
const shot = async (name) => {
  if (!SHOTS) return;
  await sleep(400); // fotos lazy terminam de pintar
  const { data } = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(SHOTS, `app-${mobile ? "m" : "d"}-${name}.png`), Buffer.from(data, "base64"));
};
/** Toque (celular) ou clique (desktop) no centro do elemento: eventos de ponteiro reais, não `.click()`. */
async function tap(expression, label) {
  const point = await evaluate(`(async () => { const el = ${expression}; if (!el) return null;
    el.scrollIntoView({ block: "nearest" });
    const frame = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 20)));
    for (let last = "", still = 0, i = 0; ; i++, await frame()) {
      const r = el.getBoundingClientRect(); const point = [r.x + r.width / 2, r.y + r.height / 2];
      still = point.join() === last ? still + 1 : 0;
      if (still === 2 || i === 50) return point;
      last = point.join();
    } })()`);
  assert.ok(point, `ausente (${where()}): ${label}`);
  const [x, y] = point;
  if (mobile) {
    await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } else {
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
  }
}
const KEYS = { Tab: 9, Enter: 13, Escape: 27 };
async function press(key, modifiers = 0) {
  const base = { key, code: key, windowsVirtualKeyCode: KEYS[key], modifiers };
  await send("Input.dispatchKeyEvent", { type: "keyDown", ...base, ...(key === "Enter" && { text: "\r" }) });
  await sleep(50);
  await send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
}

async function boot() {
  await send("Emulation.clearDeviceMetricsOverride");
  await send("Emulation.setTouchEmulationEnabled", { enabled: false });
  await send("Page.navigate", { url: URL });
  await waitFor(`!!document.querySelector("canvas")`, "canvas da cena", 60_000);
  // Emular só depois do canvas: antes da navegação segurava a cena lazy.
  await send("Emulation.setDeviceMetricsOverride", mobile
    ? { width: 360, height: 760, deviceScaleFactor: 2, mobile: true }
    : { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  if (mobile) await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await waitFor(`!document.querySelector(".ld")`, "loading inicial", 60_000);
  await waitFor(`!!${trigger}`, "botão Simular contribuição", 30_000);
}

/** Abre o perfil e espera parar. REDUCE: já abre parado, sem animação no modal. */
async function open(opener, label) {
  await tap(opener, label);
  await waitFor(`!!${prof}`, `perfil abre (${label})`);
  if (REDUCE) {
    assert.ok(await evaluate(`${prof}.getAnimations().length === 0 && ![...${prof}.querySelectorAll("[data-in]")].some((e) => e.style.opacity === "0")`), "movimento reduzido: abre sem animação");
  }
  await waitFor(settled, `perfil parado (${label})`);
  assert.ok(await evaluate(`document.activeElement === ${prof}`), "abrir foca o próprio modal");
}
async function close(how = "x") {
  if (how === "esc") await press("Escape");
  else await tap(`${prof}.querySelector('[data-slot="dialog-close"]')`, "X do perfil");
  await waitFor(profGone, "perfil fecha");
}
const xPaths = () => evaluate(`${prof}.querySelectorAll('[data-slot="dialog-close"] path').length`);

/** Medidas do design PerfilONG (x, y, largura, altura relativos ao modal; null = não confere). */
const DESIGN = {
  desktop: { modal: [480, 640], cover: [0, 0, 480, 160], logo: [26, 132, 72, 72], name: [114, 170, null, 25], meta: [114, 197, null, 18], doarRight: 453, doar: [null, 172, null, 40],
    bio: [24, 235, 432, null], stats: [24, 323, 432, 44], photo: [26, 388, 137, 137], social: [24, 681, null, 44], x: [430, 6, 44, 44],
    font: { name: "20px 800", meta: "12px 400", bio: "15px 400", stat: "20px 800", statLabel: "13px 400" } },
  celular: { modal: [336, 640], cover: [0, 0, 336, 112], logo: [18, 88, 64, 64], name: [16, 166, null, 23], meta: [16, 190, null, 18], doarRight: 317, doar: [null, 167, null, 40],
    bio: [16, 228, 304, null], stats: [16, 330, 304, 56], photo: [16, 406, 104, 104], social: [16, 524, null, 44], x: [288, 4, 44, 44],
    font: { name: "18px 800", meta: "12px 400", bio: "14px 400", stat: "18px 800", statLabel: "12px 400" } },
};
// Peças do perfil, achadas pela estrutura (o componente não tem classes próprias).
const PARTS = `const d = ${prof}, h2 = d.querySelector("h2"), id = h2?.parentElement.parentElement;
  const parts = { cover: d.querySelector('img[alt^="Foto 1 de"]')?.parentElement, logo: id?.firstElementChild, name: h2, meta: h2?.nextElementSibling,
    doar: d.querySelector('button[aria-label^="Doar para"]'), bio: id?.nextElementSibling?.tagName === "P" ? id.nextElementSibling : null,
    stats: [...d.querySelectorAll("ul")].find((u) => u.querySelector("strong")), photo: d.querySelector('[role="region"] li'),
    social: d.querySelector('ul[aria-label="Redes sociais"]'), x: d.querySelector('[data-slot="dialog-close"]') };`;
const measure = () => evaluate(`(() => { ${PARTS}
  const o = d.getBoundingClientRect(), r = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return [b.x - o.x, b.y - o.y, b.width, b.height].map(Math.round); };
  const f = (e) => e && getComputedStyle(e).fontSize + " " + getComputedStyle(e).fontWeight;
  return { modal: [d.offsetWidth, d.offsetHeight], ...Object.fromEntries(Object.entries(parts).map(([k, e]) => [k, r(e)])),
    font: { name: f(parts.name), meta: f(parts.meta), bio: f(parts.bio), stat: f(parts.stats?.querySelector("strong")), statLabel: f(parts.stats?.querySelector("span")) } }; })()`);
/** Compara com o design (±2 px): lista as diferenças em vez de parar na primeira. */
function diffDesign(got, want, keys) {
  const out = [];
  for (const key of keys) {
    const g = got[key], w = want[key];
    if (!g) { out.push(`${key}: ausente`); continue; }
    w.forEach((value, i) => { if (value !== null && Math.abs(g[i] - value) > 2) out.push(`${key}[${"xywh"[i]}]: ${g[i]} ≠ ${value}`); });
  }
  return out;
}

async function cardFlow() {
  await boot();
  const want = DESIGN[where()];
  await evaluate(`(() => { const host = document.querySelector("canvas").parentElement;
    let fiber = host[Object.keys(host).find((key) => key.startsWith("__reactFiber"))];
    while (fiber && !fiber.memoizedProps?.onBuildingClick) fiber = fiber.return;
    if (!fiber) throw new Error("onBuildingClick não encontrado");
    fiber.memoizedProps.onBuildingClick(${ID}); })()`);
  const toggle = `[...document.querySelectorAll("button[aria-expanded][aria-controls]")].find((b) => /^\\d+ ONGs?$/.test(b.textContent.trim()))`;
  await waitFor(`!!${toggle}`, "card do edifício com o botão das ONGs", 20_000);
  // Placa segue o edifício enquanto a câmera voa: toca só com ela parada (meio segundo no mesmo lugar).
  for (let last = "", still = 0; still < 5; await sleep(100)) {
    const now = await evaluate(`JSON.stringify(${toggle}.getBoundingClientRect())`);
    still = now === last ? still + 1 : 0;
    last = now;
  }
  await tap(toggle, "N ONGs");
  // Lista abre em mola e a linha entra subindo: toca só com ela parada.
  await waitFor(`(() => { const li = ${row}?.closest("li"), list = li?.closest("[id]"); if (!li) return false; const s = getComputedStyle(li);
    return s.opacity === "1" && (s.transform === "none" || s.transform === "matrix(1, 0, 0, 1, 0, 0)") && list.getAnimations({ subtree: true }).length === 0; })()`, "linha da ONG parada");
  const name = (await evaluate(`${row}.getAttribute("aria-label")`)).replace("Ver perfil de ", "");

  // 1 · Perfil completo
  api.ong = "full";
  await open(row, "linha da ONG");
  assert.equal(await evaluate(title), name, "aria-labelledby = nome da ONG");
  assert.equal(await evaluate(`document.getElementById(${prof}.getAttribute("aria-labelledby")).tagName`), "H2", "nome é o h2");
  assert.equal(await evaluate(`${prof}.getAttribute("aria-busy")`), "false", "aria-busy falso com o perfil");
  const got = await measure();
  const diffs = diffDesign(got, want, ["modal", "cover", "logo", "name", "meta", "doar", "bio", "stats", "photo", "social", "x"]);
  if (Math.abs(got.doar[0] + got.doar[2] - want.doarRight) > 2) diffs.push(`doar direita: ${got.doar[0] + got.doar[2]} ≠ ${want.doarRight}`);
  for (const [key, value] of Object.entries(want.font)) if (got.font[key] !== value) diffs.push(`fonte ${key}: ${got.font[key]} ≠ ${value}`);
  assert.deepEqual(diffs, [], `medidas do design (${where()})`);
  const facts = await evaluate(`(() => { ${PARTS}
    const region = d.querySelector('[role="region"]');
    return { coverRule: getComputedStyle(parts.cover).borderBottomWidth, coverRatio: Math.round(parts.cover.offsetWidth / parts.cover.offsetHeight * 100) / 100,
      meta: parts.meta.textContent, metaFont: getComputedStyle(parts.meta).fontFamily.split(",")[0].replace(/"/g, ""),
      bio: parts.bio?.textContent, stats: [...parts.stats.children].map((li) => li.innerText.replace(/\\s+/g, " ")), statCols: getComputedStyle(parts.stats).gridTemplateColumns.split(" ").length,
      photos: [...region.querySelectorAll("img")].map((img) => img.alt), regionLabel: region.getAttribute("aria-label"), regionTab: region.getAttribute("tabindex"),
      scrolls: region.scrollWidth > region.clientWidth, photoCols: getComputedStyle(region.firstElementChild).gridTemplateColumns.split(" ").length,
      logo: parts.logo.querySelector("img")?.getAttribute("src").slice(0, 10), logoHidden: parts.logo.getAttribute("aria-hidden"),
      links: [...parts.social.querySelectorAll("a")].map((a) => [a.textContent.trim(), a.getAttribute("href"), a.target, a.rel, a.getAttribute("aria-label")]),
      forbidden: [d, ...d.querySelectorAll("*")].flatMap((e) => (e.getAttribute("class") ?? "").split(/\\s+/)).filter((c) => /^(?:[\\w-]+:)*(?:rounded|shadow)-/.test(c)) }; })()`);
  assert.equal(facts.coverRule, "3px", "régua tinta de 3px sob a capa");
  assert.equal(facts.coverRatio, 3, "capa 3:1");
  assert.equal(facts.meta, "Curitiba/PR · desde 2011", "meta Cidade/UF · desde AAAA");
  assert.equal(facts.metaFont, "JetBrains Mono", "meta em mono");
  assert.equal(facts.bio, BIO, "bio");
  assert.deepEqual(facts.stats, ["340 animais resgatados", "R$ 12.480 recebidos pelo Cidoe"], "números: resgatados e recebidos (3º removido)");
  assert.equal(facts.statCols, 3, "números em grade de 3 colunas");
  assert.deepEqual(facts.photos, [2, 3, 4, 5, 6, 7].map((n) => `Foto ${n} de ${name}`), "faixa = fotos 2..7 com alt");
  assert.equal(facts.regionLabel, `Fotos de ${name}`);
  if (mobile) {
    assert.ok(facts.scrolls, "celular: faixa de fotos rola para o lado");
    assert.equal(facts.regionTab, "0", "celular: faixa focável (rola pelo teclado)");
  } else {
    assert.ok(!facts.scrolls && facts.photoCols === 3, "desktop: fotos em grade de 3, sem rolagem");
    assert.equal(facts.regionTab, null, "desktop: grade não rola, fora da ordem do Tab");
  }
  assert.equal(facts.logo, "data:image", "logo da ONG");
  assert.equal(facts.logoHidden, "true", "logo decorativa (nome já é o título)");
  assert.deepEqual(facts.links, [["Instagram", "https://instagram.com/abrigo"], ["Facebook", "https://facebook.com/abrigo"], ["TikTok", "https://www.tiktok.com/@abrigo"]]
    .map(([label, href]) => [label, href, "_blank", "noopener noreferrer", `${label} de ${name}, abre em nova aba`]), "redes em nova aba, noopener noreferrer");
  assert.deepEqual(facts.forbidden, [], "sem rounded-/shadow- no perfil");
  assert.equal(await xPaths(), 2, "X sobre a capa: contorno tinta + miolo papel");
  await shot("perfil");

  // Tab preso: dá a volta sem sair do modal; Shift+Tab do X vai ao último.
  const stops = await evaluate(`[...${prof}.querySelectorAll('a[href], button, [tabindex="0"]')].filter((e) => e.offsetParent !== null).length`);
  for (let i = 0; i <= stops; i++) {
    await press("Tab");
    assert.ok(await evaluate(`${prof}.contains(document.activeElement) && document.activeElement !== ${prof}`), `Tab ${i + 1} fica no perfil`);
  }
  await evaluate(`${prof}.querySelector('[data-slot="dialog-close"]').focus()`);
  await press("Tab", 8);
  assert.equal(await evaluate(`document.activeElement.textContent.trim()`), "TikTok", "Shift+Tab do X vai à última rede");
  // Esc fecha só o perfil; card segue aberto e o foco volta à linha.
  await close("esc");
  await waitFor(`document.activeElement === ${row}`, "foco volta à linha da ONG");
  // Pelo teclado: Enter na linha abre com foco no modal, sem contorno no modal inteiro (design: só nos controles).
  await press("Enter");
  await waitFor(`!!${prof} && document.activeElement === ${prof}`, "Enter na linha abre o perfil");
  assert.equal(await evaluate(`${prof}.matches(":focus-visible") && getComputedStyle(${prof}).outlineStyle`), "none", "modal focado pelo teclado sem contorno");
  await close("esc");
  await waitFor(`document.activeElement === ${row}`, "foco volta à linha (teclado)");

  // 2 · Estados
  api.ong = "sem-fotos";
  await open(row, "sem fotos");
  const bare = await measure();
  assert.equal(bare.cover, null, "sem fotos: sem capa");
  assert.equal(await xPaths(), 1, "sem capa: X tinta");
  assert.deepEqual(diffDesign(bare, { logo: mobile ? [18, 22, 64, 64] : [26, 58, 72, 72], doar: [null, mobile ? 101 : 74, null, 40] }, ["logo", "doar"]), [], "sem capa: respiro no topo");
  assert.equal(await evaluate(`${prof}.querySelector('[role="region"]')`), null, "sem fotos: sem faixa");
  await shot("sem-fotos");
  await close();

  api.ong = "sem-logo";
  await open(row, "sem logo");
  const mark = await evaluate(`(() => { const s = ${prof}.querySelector("h2").parentElement.previousElementSibling, c = getComputedStyle(s);
    return [s.textContent, c.fontFamily.split(",")[0].replace(/"/g, ""), c.fontSize, s.getAttribute("aria-hidden")]; })()`);
  assert.match(mark[0], /^\p{Lu}{2}$/u, "sem logo: iniciais");
  assert.deepEqual(mark.slice(1), ["JetBrains Mono", "18px", "true"], "iniciais mono 18px, decorativas");
  await shot("sem-logo");
  await close();

  api.ong = "so-nome";
  await open(row, "só nome");
  const only = await evaluate(`(() => { ${PARTS} return [!!parts.bio, !!parts.stats, !!d.querySelector('[role="region"]'), !!parts.social, parts.meta?.tagName ?? null]; })()`);
  assert.deepEqual(only, [false, false, false, false, null], "só nome: sem bio, números, fotos, redes e meta");
  await shot("so-nome");
  await close();

  api.ong = "hold";
  await tap(row, "carregando");
  await waitFor(`${prof}?.getAttribute("aria-busy") === "true"`, "carregando: aria-busy");
  assert.equal(await evaluate(title), "Carregando o perfil", "carregando: título para o leitor");
  assert.equal(await evaluate(`document.getElementById(${prof}.getAttribute("aria-labelledby")).getAttribute("role")`), "status");
  assert.ok(await evaluate(`${prof}.querySelectorAll('[data-slot="skeleton"]').length >= 10`), "esqueleto no lugar da capa, logo, textos e números");
  assert.equal(await xPaths(), 2, "carregando: X na variante sobre a capa");
  await waitFor(settled, "esqueleto parado e visível");
  await shot("carregando");
  api.ong = "full";
  release("single");
  await waitFor(`${title} === ${JSON.stringify(name)} && ${prof}.getAttribute("aria-busy") === "false"`, "carregou → perfil");
  await waitFor(settled, "perfil parado depois de carregar");
  assert.ok(await evaluate(`${prof}.contains(document.activeElement)`), "foco segue no modal ao trocar de estado");
  await close();

  api.ong = "500";
  await open(row, "erro");
  assert.equal(await evaluate(title), "Não deu para carregar o perfil.", "erro: título");
  assert.equal(await evaluate(titleFont), "15px 700 21px", "erro: título 15px 700 (design), não o 26px do DialogTitle");
  assert.ok(await evaluate(`!!${prof}.querySelector('[role="alert"]')`), "erro: role=alert");
  assert.equal(await xPaths(), 1, "erro: X tinta");
  await shot("erro");
  api.ong = "full";
  await tap(button("Tentar de novo", prof), "Tentar de novo");
  await waitFor(`${title} === ${JSON.stringify(name)}`, "Tentar de novo → perfil");
  await waitFor(settled, "perfil parado depois de tentar de novo");
  assert.ok(await evaluate(`${prof}.contains(document.activeElement)`), "Tentar de novo some, foco fica no modal");
  await close();

  api.ong = "404";
  await open(row, "indisponível");
  assert.equal(await evaluate(title), "Perfil indisponível.", "404: Perfil indisponível.");
  assert.equal(await evaluate(titleFont), "15px 700 21px", "indisponível: título 15px 700 (design)");
  assert.equal(await evaluate(`!!${prof}.querySelector('[role="alert"]')`), false, "indisponível não é alerta");
  await shot("off");
  await close();

  // Reabrir depois de um 404 busca de novo (estado não fica preso).
  api.ong = "full";
  await open(row, "reabrir");
  assert.equal(await evaluate(title), name, "reabrir depois do 404 mostra o perfil");

  // 3 · Doar → Contribuir na etapa Valor com a ONG
  await tap(`${prof}.querySelector('button[aria-label^="Doar para"]')`, "Doar");
  await waitFor(`${profGone} && ${onValue}`, "Doar abre o Contribuir no Valor com foco no título");
  assert.ok(await evaluate(`${cdlg}.innerText.includes(${JSON.stringify(name)})`), "Valor com a ONG do perfil");
}

async function contributeFlow() {
  await boot();
  // 4 · Ver perfil com a lista já carregada: perfil na hora, sem buscar.
  api.list = "pass";
  await tap(trigger, "Simular contribuição");
  await waitFor(`!!${cdlg} && ${radios}.length > 0`, "Contribuir aberto");
  await tap(`${radios}[0]`, "1ª ONG");
  if (mobile) await waitFor(`${radios}[0].parentElement.lastElementChild.style.overflow === "visible"`, "cartão aberto");
  else await waitFor(`${cdlg}.querySelector('aside[aria-label="ONG escolhida"]')?.getBoundingClientRect().width === 340`, "painel aberto");
  const name = await evaluate(`${radios}[0].getAttribute("aria-label").split(". ")[0]`);
  const verPerfil = button("Ver perfil", cdlg);
  await waitFor(`${cdlg}.querySelectorAll('img[alt^="Foto "]').length > 0`, "lista com o perfil público");
  const before = api.singles;
  await open(verPerfil, "Ver perfil");
  assert.equal(await evaluate(title), name, "perfil da ONG escolhida");
  assert.equal(api.singles, before, "perfil da lista: sem GET /ong/:id");
  assert.ok(await evaluate(`!!${prof}.querySelector('img[alt^="Foto 1 de"]') && !!${prof}.querySelector('ul[aria-label="Redes sociais"]')`), "perfil completo vindo da lista");
  await shot("contribuir-perfil");
  await close("esc");
  assert.ok(await evaluate(`!!${cdlg} && !${cdlg}.querySelector('[role="alertdialog"]')`), "Esc fecha só o perfil, sem pergunta de saída");
  await waitFor(`document.activeElement === ${verPerfil}`, "foco volta ao Ver perfil");
  await open(verPerfil, "Ver perfil de novo");
  await tap(`${prof}.querySelector('button[aria-label^="Doar para"]')`, "Doar");
  await waitFor(`${profGone} && ${onValue}`, "Doar no perfil → etapa Valor com foco no título");
  assert.ok(await evaluate(`${cdlg}.innerText.includes(${JSON.stringify(name)})`), "Valor com a ONG do perfil");

  // 5 · Corrida: Ver perfil antes da lista; a lista chega no meio da troca carregando → perfil.
  await boot();
  api.list = "hold";
  api.ong = "hold";
  await tap(trigger, "Simular contribuição");
  await waitFor(`!!${cdlg} && ${radios}.length > 0`, "Contribuir aberto (lista segurada)");
  await tap(`${radios}[0]`, "1ª ONG");
  if (mobile) await waitFor(`${radios}[0].parentElement.lastElementChild.style.overflow === "visible"`, "cartão aberto");
  else await waitFor(`${cdlg}.querySelector('aside[aria-label="ONG escolhida"]')?.getBoundingClientRect().width === 340`, "painel aberto");
  await tap(verPerfil, "Ver perfil sem lista");
  await waitFor(`${prof}?.getAttribute("aria-busy") === "true"`, "sem lista: perfil busca sozinho (carregando)");
  await sleep(600);
  api.ong = "full";
  api.list = "pass";
  release("single");
  await sleep(60); // dentro dos 140 ms do fade de saída do esqueleto
  release("list");
  await sleep(1000);
  assert.equal(await evaluate(title), name, "perfil depois da corrida");
  await shot("corrida");
  const stuck = await evaluate(`[${prof}, ${view}, ...${prof}.querySelectorAll("[data-in]")].map((e) => [e.tagName, getComputedStyle(e).opacity, e.style.opacity, e.className.slice(0, 60)])
    .filter(([, opacity]) => opacity !== "1")`);
  assert.deepEqual(stuck, [], "lista no meio da troca: perfil visível, nada preso em opacidade 0");
  await close();
}

for (const isMobile of [false, true]) {
  mobile = isMobile;
  await cardFlow();
  await contributeFlow();
}
assert.equal(held.length, 0, "nenhuma resposta segurada sobrou");
assert.deepEqual(problems, [], "console sem erro");
console.log(`Perfil da ONG na tela${REDUCE ? " (movimento reduzido)" : ""}: desktop e celular — medidas do design, estados (sem fotos/logo/conteúdo, carregando, erro, 404), Tab, Esc, foco, Doar pelos dois caminhos e corrida da lista OK.`);
process.exit(0);
