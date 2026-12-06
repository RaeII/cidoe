// node scripts/check-led-screen-ui.mjs — evento dos times + telão de LED no app de verdade
// (Chrome headless + CDP).
//
// Objetivo:
// 1. Evento: abre `?time=gremio` como visitante → "Grêmio é seu time?" → lista e volta → "Sim" guarda
//    a escolha (localStorage) → login com a recompensa (desktop ao lado; mobile antes, com Entrar) →
//    entra por código dentro do modal → grava sozinho → conquista (conta sem edifício: exemplo no telão,
//    "Erguer edifício" + texto de erguer, "Agora não") → Agora não tira `?time` da URL. Nenhum outro
//    modal abre por cima (onboarding do 1º login espera).
// 1b. Escolhe, fecha o modal (escolha fica) e entra depois pelo "Entrar" do topo: resgate abre sozinho
//    e pede o Sim de novo (computador compartilhado) → conquista → Erguer edifício abre a contribuição → simula → passo final "Montar telão" → editor
//    na aba Telão do edifício novo (escolhe uma imagem, grava na key dele) → Concluir volta ao card do
//    edifício → fecha o card → onboarding só agora, sem piscar antes.
// 2. Telão: seleciona um edifício (fibra do React: clique na cena não funciona headless), abre
//    "Editar edifício", aba Telão só com as 3 imagens do Grêmio, escolhe 2, o lado Direita e o apelido
//    na faixa do nome. Confere gravação (ordem, lado e faixa), uma troca do ciclo e console sem erro.
// 3. Trocar time pelo telão: modal por cima do editor → Flamengo → "Deseja trocar seu time?" (Grêmio →
//    Flamengo) → conquista com "Voltar ao telão" e sem "Agora não" → fecha e o editor segue no Telão →
//    telões montados viram as mesmas posições do Flamengo, aba mostra Flamengo e a troca some.
// 4. Link do próprio time: "Flamengo já é seu time" com o exemplo e "Montar telão" (tem edifício) →
//    editor na aba Telão do edifício próprio (telão dele migrado pro Flamengo) → Concluir → card.
// 4b. Menu da conta, aba Personalizações: "Seu time: Flamengo" com as imagens e "Montar telão" → menu
//    fecha e o editor abre no Telão do edifício próprio → Concluir → card.
// 5. Evento desligado pelo admin: `?time=` não abre nada e sai da URL.
// Sessão, login, `/club/me`, catálogo do evento e imagens dos times simulados por interceptação
// (Fetch do CDP; imagem = scripts/fixtures/telao.webp): não cria conta nem manda e-mail; snapshot e
// catálogo de personalização vêm da API real; contribuição é a simulação local do pré-lançamento
// (conta com cidade no perfil; ONG do snapshot). Câmera e confete: conferir nas telas (SHOTS).
//
// Precisa: dev server (http://localhost:5173) + API e Google Chrome. Variáveis: URL, CHROME, ID
// (edifício; padrão = maior seed do pré-lançamento), MOBILE=1 (390×844 com toque: editor vira modal
// e Trocar time abre modal sobre modal) e SHOTS=pasta pra salvar telas (conferência visual — apagar
// depois).
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const URL = process.env.URL ?? "http://localhost:5173/";
const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const ID = Number(process.env.ID ?? -1_000_000);
const SHOTS = process.env.SHOTS;
const MOBILE = process.env.MOBILE === "1";

const port = 9400 + Math.floor(Math.random() * 400);
const profileDir = mkdtempSync(join(tmpdir(), "cidoe-screen-"));
// Metal: SwiftShader deixava a cena em branco. Janela grande = painel lateral sobre a cena.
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
ws.onmessage = (message) => {
  const data = JSON.parse(message.data);
  if (data.id && waiting.has(data.id)) { waiting.get(data.id)(data); waiting.delete(data.id); }
  if (data.method === "Runtime.exceptionThrown") problems.push(`exceção: ${data.params.exceptionDetails.exception?.description ?? data.params.exceptionDetails.text}`);
  if (data.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(data.params.type)) {
    const text = data.params.args.map((arg) => arg.value ?? arg.description ?? "").join(" ");
    if (data.params.type === "error" || /Telão/.test(text)) problems.push(`${data.params.type}: ${text}`);
  }
};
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
const waitFor = async (expression, label, timeout = 30_000) => {
  for (const start = Date.now(); Date.now() - start < timeout; await sleep(250)) {
    if (await evaluate(expression)) return;
  }
  const dialogs = await evaluate(`[...document.querySelectorAll('[role="dialog"][data-state="open"]')].map((d) => d.innerText.slice(0, 400))`).catch(() => []);
  throw new Error(`tempo esgotado: ${label} (diálogos abertos: ${JSON.stringify(dialogs)})`);
};
const shot = async (name) => {
  if (!SHOTS) return;
  const { data } = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(SHOTS, `${name}.png`), Buffer.from(data, "base64"));
};

// --- API simulada: sessão, login por código, catálogo e time do evento e rotas "me" da conta ---
const now = new Date().toISOString();
const api = { loggedIn: false, onboarded: false, club: null, changes: 0, eventActive: true };
const team = (slug, name, isActive = true, nickname = null) => ({ slug, name, nickname, isActive, thumbUrl: `/api/club/images/${slug}/1/thumb?v=1`,
  images: [1, 2, 3].map((n) => ({ key: `${slug}/${n}`, url: `/api/club/images/${slug}/${n}?v=1` })) });
const CLUBS = [team("flamengo", "Flamengo"), team("gremio", "Grêmio", true, "Tricolor"), team("palmeiras", "Palmeiras"), team("santos", "Santos", false), team("vasco", "Vasco")];
const ACTIVE_CLUBS = CLUBS.filter((club) => club.isActive).length;
const IMAGE = readFileSync(new globalThis.URL("./fixtures/telao.webp", import.meta.url));
const user = () => ({
  id: 4242, username: "torcedor", name: "Torcedor Teste", profile_image: null, email: "torcedor@cidoe.test",
  is_active: true, is_admin: false, city: { id: 3550308, name: "São Paulo", uf: "SP" }, discovery_source: null, discovery_source_other: null,
  onboarding_completed_at: api.onboarded ? now : null, terms_version: "2026-10-25", terms_accepted_at: now,
  last_login_at: now, created_at: now, updated_at: now,
});
const clubState = () => ({ data: { club: api.club, canChange: api.club === null || api.changes < 1 } });
function mockApi(method, path, body) {
  if (path === "/api/user/me" && method === "GET") return { data: api.loggedIn ? user() : null, expiresIn: 3600 };
  if (path === "/api/auth/login/request-code") return { challengeId: "c1", expiresAt: now, resendAvailableAt: now, debugCode: "123456" };
  if (path === "/api/auth/login/verify-code") { api.loggedIn = true; return { status: "authenticated", data: user(), expiresIn: 3600 }; }
  if (path === "/api/user/me/onboarding") { api.onboarded = true; return { data: user() }; }
  if (path === "/api/club/catalog") return { data: { isActive: api.eventActive, clubs: CLUBS } };
  if (path === "/api/club/me" && method === "GET") return clubState();
  if (path === "/api/club/me" && method === "PUT") {
    const { club } = JSON.parse(body);
    if (api.club !== null && club !== api.club) api.changes += 1;
    api.club = club;
    return clubState();
  }
  if (path === "/api/referral/me") return { data: { code: "AAAAAAAA", link: `${URL}?ref=AAAAAAAA`, referral_count: 0, can_apply_referral: false, apply_deadline: now, referrer: null } };
  if (path === "/api/customization/me") return { data: { progress: { donated: 0, referrals: 0 }, unlockedOptionIds: [], unlockedCategoryKeys: [], pendingRewards: [], signupRewards: null } };
  return null;
}
const apiCalls = [];
ws.addEventListener("message", (message) => {
  const data = JSON.parse(message.data);
  if (data.method !== "Fetch.requestPaused") return;
  const { requestId, request } = data.params;
  const path = new globalThis.URL(request.url).pathname;
  if (path.startsWith("/api/club/images/")) {
    apiCalls.push(`${request.method} ${path}`);
    return void send("Fetch.fulfillRequest", {
      requestId, responseCode: 200, responseHeaders: [{ name: "Content-Type", value: "image/webp" }], body: IMAGE.toString("base64"),
    }).catch(() => {});
  }
  const reply = mockApi(request.method, path, request.postData);
  if (!reply) return void send("Fetch.continueRequest", { requestId }).catch(() => {});
  apiCalls.push(`${request.method} ${path}`);
  send("Fetch.fulfillRequest", {
    requestId, responseCode: 200,
    responseHeaders: [{ name: "Content-Type", value: "application/json" }],
    body: Buffer.from(JSON.stringify(reply)).toString("base64"),
  }).catch(() => {});
});

await send("Runtime.enable");
await send("Page.enable");
await send("Fetch.enable", { patterns: [{ urlPattern: "*/api/*", requestStage: "Request" }] });
// Aviso de pré-lançamento (20 s) fora deste teste: tem check próprio.
await send("Page.addScriptToEvaluateOnNewDocument", { source: `try { localStorage.setItem("cidoe:prelaunch:status-seen", "1"); } catch {}` });
await send("Page.navigate", { url: `${URL}?time=gremio` });
await waitFor(`!!document.querySelector("canvas")`, "canvas da cena");
// Emular só depois do canvas: antes da navegação segurava a cena lazy.
await send("Emulation.setDeviceMetricsOverride", MOBILE
  ? { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }
  : { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
if (MOBILE) await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
await waitFor(`!document.querySelector(".ld")`, "loading inicial", 60_000);

// --- 1. Evento dos times ---
const openDialogs = `[...document.querySelectorAll('[role="dialog"][data-state="open"]')]`;
const top = `${openDialogs}.at(-1)`;
const title = `${top}?.querySelector("h2")?.textContent`;
const clickText = (label, scope = top) => evaluate(`(() => {
  const button = [...${scope}.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(${JSON.stringify(label)}));
  if (!button) throw new Error("botão ausente: " + ${JSON.stringify(label)});
  button.click();
})()`);
const typeInto = (selector, value) => evaluate(`(() => {
  const input = document.querySelector(${JSON.stringify(selector)});
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, ${JSON.stringify(value)});
  input.dispatchEvent(new Event("input", { bubbles: true }));
})()`);
const clubTiles = `[...${top}.querySelectorAll('img[src^="/api/club/images/"]')].map((img) => img.getAttribute("src"))`;
const assertAlone = async (step) => assert.equal(await evaluate(`${openDialogs}.length`), 1, `outro modal aberto junto (${step})`);

const pendingClub = `(() => { try { return JSON.parse(localStorage.getItem("cidoe:club-pending"))?.club ?? null; } catch { return "erro"; } })()`;
const gremioTiles = [1, 2, 3].map((n) => `/api/club/images/gremio/${n}?v=1`);
/** Visitante: oferta → Sim → login com a recompensa (mobile: recompensa → Entrar). */
async function chooseAsGuest(step) {
  await waitFor(`${title} === "Grêmio é seu time?"`, `oferta do visitante (${step})`);
  assert.deepEqual(await evaluate(clubTiles), gremioTiles, "imagens do time do link na oferta");
  await assertAlone(`oferta do visitante (${step})`);
  await clickText("Sim, é meu time");
  await waitFor(`${title} === "Grêmio"`, "recompensa esperando o login");
  assert.equal(await evaluate(pendingClub), "gremio", "escolha do visitante não ficou guardada");
  assert.deepEqual(await evaluate(clubTiles), gremioTiles, "recompensa sem as imagens do time");
  if (MOBILE) {
    assert.equal(await evaluate(`!!${top}.querySelector("#auth-email")`), false, "mobile: login junto da recompensa");
    await shot(`${step}-recompensa`);
    await clickText("Entrar");
  }
  await waitFor(`!!${top}.querySelector("#auth-email")`, "login do evento");
  await assertAlone(`login do evento (${step})`);
  await shot(`${step}-login`);
}
async function loginByCode() {
  await typeInto("#auth-email", "torcedor@cidoe.test");
  await clickText("Continuar com E-mail");
  await waitFor(`document.querySelector("#auth-code")?.value === "123456"`, "código (dev) preenchido");
  await clickText("Continuar");
}
const REWARD_BUILD = "Erga um edifício para exibir o time no telão.";
const REWARD_SCREEN = "Imagens do time para o telão do seu edifício.";
const buttonTexts = (scope = top) => evaluate(`[...${scope}.querySelectorAll("button")].map((b) => b.textContent.trim()).filter(Boolean)`);
const examples = [];
/** Conquista / já é seu time: texto, destino, "Agora não" só fora do editor, exemplo no telão (prévia 3D ou grade). */
async function checkReward(label, description, later, step) {
  await waitFor(`[...${top}.querySelectorAll("button")].some((b) => b.textContent.trim() === ${JSON.stringify(label)})`, `${label} (${step})`);
  assert.ok(await evaluate(`${top}.innerText.includes(${JSON.stringify(description)})`), `${step}: sem "${description}"`);
  const buttons = await buttonTexts();
  assert.equal(buttons.includes("Agora não"), later, `${step}: Agora não ${later ? "ausente" : "presente"}`);
  assert.equal(buttons.includes("Ver personalizações") || buttons.includes("Continuar"), false, `${step}: atalho antigo`);
  await waitFor(`!!${top}.querySelector("canvas") || !!${top}.querySelector('ul[aria-label^="Imagens do telão"]')`, `exemplo no telão (${step})`);
  examples.push(await evaluate(`${top}.querySelector("canvas") ? "prévia 3D" : "grade"`));
}
const editor = `document.querySelector('section[aria-label="Personalizar edifício"]')`;
const editorTab = `${editor}?.querySelector('[role="tab"][data-state="active"]')?.textContent`;
const screenPanel = `${editor}.querySelector('[role="tabpanel"][data-state="active"]')`;
const pressedImages = () => evaluate(`[...${screenPanel}.querySelectorAll('[role="group"] button[aria-pressed="true"]')].map((b) => b.getAttribute("aria-label"))`);
const card = `document.querySelector('section[aria-label="Informações do edifício"]')`;
const OWN_KEY = "cidoe:prelaunch:v1:4242:buildings";
const savedLook = (id) => evaluate(`JSON.parse(localStorage.getItem("cidoe:prelaunch:v1:guest:customizations") ?? "{}")[${JSON.stringify(String(id))}] ?? null`);
/** Editor aberto pela recompensa: Concluir volta ao card do edifício (não a Meus edifícios); fecha o card. */
async function concludeToCard(step) {
  await clickText("Concluir");
  await waitFor(`!${editor} && !!${card}`, `card do edifício depois do Concluir (${step})`);
  await evaluate(`${card}.querySelector('button[aria-label="Fechar"]').click()`);
  await waitFor(`!${card}`, `card fechado (${step})`);
}

await waitFor(`${title} === "Grêmio é seu time?"`, "oferta do visitante");
await shot("0-evento-oferta");
await clickText("Escolher outro time");
await waitFor(`${title} === "Escolha seu time"`, "lista de times");
assert.equal(await evaluate(`${top}.querySelectorAll("ul[aria-label='Times'] button").length`), ACTIVE_CLUBS, "lista só com os times ativos");
await waitFor(`${top}.querySelector("ul[aria-label='Times'] img")?.complete`, "miniatura da lista");
await shot("1-evento-lista");
await clickText("Voltar");
await chooseAsGuest("2-evento");
await loginByCode();
// Já disse sim antes de entrar: grava sozinho, sem perguntar de novo.
await waitFor(`${title} === "Você ganhou!"`, "conquista direto depois do login");
await assertAlone("conquista");
assert.equal(api.club, "gremio");
assert.equal(await evaluate(pendingClub), null, "escolha resgatada ficou guardada");
await checkReward("Erguer edifício", REWARD_BUILD, true, "conquista sem edifício");
await sleep(500);
await shot("3-evento-conquista");
await clickText("Agora não");
await waitFor(`${openDialogs}.every((dialog) => dialog.querySelector("h2")?.textContent !== "Você ganhou!")`, "modal fechado");
assert.equal(await evaluate(`${openDialogs}.some((dialog) => dialog.querySelector("h2")?.textContent?.includes("Fazer uma contribuição"))`), false, "Agora não abriu a contribuição");
assert.equal(new globalThis.URL(await evaluate("location.href")).searchParams.has("time"), false, "?time continua na URL");
// Onboarding do 1º login esperou o evento; agora aparece e é pulado.
await waitFor(`${title} === "Complete seu perfil"`, "onboarding depois do evento");
await clickText("Pular");
await waitFor(`${openDialogs}.length === 0`, "onboarding fechado");
console.log("Evento: oferta, lista, escolha guardada, login com a recompensa, resgate sozinho, conquista com Erguer edifício, Agora não, URL limpa e onboarding depois OK.");

// --- 1b. Escolhe, fecha e entra depois pelo topo: resgate abre sozinho, onboarding não pisca antes ---
Object.assign(api, { loggedIn: false, onboarded: false, club: null, changes: 0 });
await send("Page.navigate", { url: `${URL}?time=gremio` });
await waitFor(`!document.querySelector(".ld") && !!document.querySelector("canvas")`, "cidade de novo", 60_000);
await chooseAsGuest("4-fecha");
await evaluate(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))`);
await waitFor(`${openDialogs}.length === 0`, "modal do evento fechado");
assert.equal(await evaluate(pendingClub), "gremio", "fechar o modal perdeu a escolha do visitante");
assert.equal(new globalThis.URL(await evaluate("location.href")).searchParams.has("time"), false, "?time continua na URL");
assert.equal(api.club, null, "visitante gravou no servidor");
await evaluate(`(() => {
  window.__dialogs = [];
  const seen = () => { for (const d of document.querySelectorAll('[role="dialog"][data-state="open"]')) {
    const t = d.querySelector("h2")?.textContent; if (t && !window.__dialogs.includes(t)) window.__dialogs.push(t); } };
  new MutationObserver(seen).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-state"] });
})()`);
await clickText("Entrar", "document");
await waitFor(`!!document.querySelector("#auth-email")`, "login do topo");
await loginByCode();
await waitFor(`${title} === "Grêmio é seu time?"`, "resgate depois do login pelo topo");
assert.equal(api.club, null, "resgate gravou sem o Sim");
await clickText("Sim, é meu time");
await waitFor(`${title} === "Você ganhou!"`, "conquista do resgate");
await assertAlone("resgate depois do login pelo topo");
assert.equal(api.club, "gremio", "resgate não gravou");
assert.equal(await evaluate(pendingClub), null, "escolha resgatada ficou guardada");
await checkReward("Erguer edifício", REWARD_BUILD, true, "resgate pelo topo");
await shot("5-resgate-topo");
// Sem edifício: Erguer edifício → contribuição → simula → Montar telão → editor no Telão do edifício novo.
assert.equal(await evaluate(`localStorage.getItem(${JSON.stringify(OWN_KEY)})`), null, "conta já tinha edifício simulado");
await clickText("Erguer edifício");
await waitFor(`${title}?.includes("Fazer uma contribuição")`, "contribuição pelo Erguer edifício");
await assertAlone("contribuição pela recompensa");
assert.equal(new globalThis.URL(await evaluate("location.href")).searchParams.has("time"), false, "?time continua na URL");
const ongRadio = `${top}.querySelector('[aria-label="ONGs"] [role="radio"]')`;
assert.ok(await evaluate(`!!${ongRadio}`), "contribuição sem ONG (snapshot da API)");
await evaluate(`${ongRadio}.click()`);
// ONG → valor → confirmação (cidade do perfil, edifício novo) → pagamento simulado. Desktop: painel da ONG tem o próprio botão.
await clickText(MOBILE ? "Continuar" : "Escolher esta ONG");
const hasButton = (label) => `[...${top}.querySelectorAll("button")].some((b) => b.textContent.trim() === ${JSON.stringify(label)})`;
await waitFor(`!!${top}.querySelector('[aria-label="Sugestões de valor"] button')`, "passo do valor");
await evaluate(`${top}.querySelector('[aria-label="Sugestões de valor"] button').click()`);
await clickText("Continuar");
await waitFor(hasButton("Ir para o pagamento"), "confirmação");
await clickText("Ir para o pagamento");
await waitFor(hasButton("Simular pagamento"), "passo do pagamento simulado");
await clickText("Simular pagamento");
await waitFor(`${title}?.includes("Contribuição concluída")`, "contribuição concluída");
const ownIds = await evaluate(`JSON.parse(localStorage.getItem(${JSON.stringify(OWN_KEY)}) ?? "[]").map((building) => building.id)`);
assert.equal(ownIds.length, 1, "simulação não criou o edifício");
const newId = ownIds[0];
const doneButtons = await buttonTexts();
assert.ok(doneButtons.includes("Montar telão") && !doneButtons.includes("Ver meu edifício"), `passo final sem Montar telão: ${doneButtons.join(", ")}`);
await shot("5b-contribuicao-montar-telao");
await clickText("Montar telão");
await waitFor(`${editorTab} === "Telão"`, "editor aberto no Telão do edifício novo");
await assertAlone("editor no Telão do edifício novo");
await sleep(600);
await evaluate(`${screenPanel}.querySelector('[role="group"] button').click()`);
await sleep(1200); // debounce de 500 ms da gravação
assert.deepEqual((await savedLook(newId))?.screenImages, ["gremio/1"], "editor do Montar telão não está no edifício novo");
await shot("5c-telao-edificio-novo");
assert.equal(await evaluate(`${openDialogs}.some((dialog) => dialog.querySelector("h2")?.textContent === "Complete seu perfil")`), false, "onboarding por cima do editor");
await concludeToCard("edifício novo");
await waitFor(`${title} === "Complete seu perfil"`, "onboarding depois do resgate");
const seenDialogs = await evaluate("window.__dialogs");
assert.ok(seenDialogs.indexOf("Você ganhou!") < seenDialogs.indexOf("Complete seu perfil"), `onboarding piscou antes do resgate: ${seenDialogs.join(" → ")}`);
await clickText("Pular");
await waitFor(`${openDialogs}.length === 0`, "onboarding fechado");
console.log("Resgate: fecha como visitante (escolha fica), entra pelo topo, resgate pede o Sim, Erguer edifício → contribuição → Montar telão → Telão do edifício novo → card, onboarding depois sem piscar OK.");

// Seleciona pelo handler da cena e abre o editor (botão funciona mesmo escondido).
await evaluate(`(() => {
  const host = document.querySelector("canvas").parentElement;
  let fiber = host[Object.keys(host).find((key) => key.startsWith("__reactFiber"))];
  while (fiber && !fiber.memoizedProps?.onBuildingClick) fiber = fiber.return;
  if (!fiber) throw new Error("onBuildingClick não encontrado");
  fiber.memoizedProps.onBuildingClick(${ID});
})()`);
await waitFor(`!!document.querySelector('[aria-label="Editar edifício"]')`, "botão Editar edifício");
await evaluate(`document.querySelector('[aria-label="Editar edifício"]').click()`);
await waitFor(`!!${editor}?.querySelector('[role="tab"]')`, "editor de aparência");
await evaluate(`[...${editor}.querySelectorAll('[role="tab"]')].find((tab) => tab.textContent === "Telão").click()`);
await waitFor(`${editor}.querySelector('[role="tab"][data-state="active"]')?.textContent === "Telão"`, "aba Telão");
await sleep(600);

const images = await evaluate(`[...${editor}.querySelectorAll('[role="tabpanel"][data-state="active"] [role="group"] button')].map((b) => b.getAttribute("aria-label"))`);
assert.deepEqual(images, ["Grêmio, imagem 1", "Grêmio, imagem 2", "Grêmio, imagem 3"], "aba Telão com as imagens do time");
// Um clique por render, como na mão.
for (const index of [0, 1]) {
  await evaluate(`${editor}.querySelectorAll('[role="tabpanel"][data-state="active"] [role="group"] button')[${index}].click()`);
  await sleep(250);
}
await sleep(300);
await evaluate(`[...${editor}.querySelectorAll('input[type="radio"]')].find((input) => input.value === "right").click()`);
await sleep(300);
assert.deepEqual(await evaluate(`[...${editor}.querySelectorAll('input[name$="-label"]')].map((input) => input.parentElement.innerText.trim())`),
  ["Nenhum", "Grêmio", "Tricolor"], "faixa do nome: nenhum, nome e apelido");
await evaluate(`[...${editor}.querySelectorAll('input[type="radio"]')].find((input) => input.value === "nickname").click()`);
// Câmera gira (0,8 s) e o salvamento tem debounce de 500 ms.
await sleep(1600);
await shot("4-telao-direita");

const pressed = await evaluate(`[...${editor}.querySelectorAll('[role="tabpanel"][data-state="active"] [role="group"] button[aria-pressed="true"]')].map((b) => b.getAttribute("aria-label"))`);
assert.deepEqual(pressed, [`${images[0]}, 1ª no telão`, `${images[1]}, 2ª no telão`]);
const saved = await savedLook(ID);
assert.ok(saved, "personalização não foi gravada no navegador");
assert.equal(saved.screenSide, "right");
assert.deepEqual(saved.screenImages, ["gremio/1", "gremio/2"]);
assert.equal(saved.screenLabel, "nickname");

// Uma troca do ciclo (7 s por imagem): a tela muda sozinha, com a cena parada.
await sleep(7600);
await shot("5-telao-troca");
console.log(`Telão no app: aba do time, ${images.length} imagens, ordem, lado Direita, apelido na faixa, gravação e ciclo OK.`);

// --- 3. Trocar time pelo telão: modal por cima do editor (último aberto), troca única ---
await clickText("Trocar time", screenPanel);
await waitFor(`${title} === "Escolha seu time"`, "lista por cima do editor");
await typeInto(`[role="dialog"] input[type="search"]`, "flamengo");
await waitFor(`${top}.querySelectorAll("ul[aria-label='Times'] button").length === 1`, "busca");
await evaluate(`${top}.querySelector("ul[aria-label='Times'] button").click()`);
await waitFor(`${title} === "Deseja trocar seu time?"`, "confirmação da troca");
assert.deepEqual(await evaluate(`[...${top}.querySelectorAll("figcaption")].map((caption) => caption.innerText.replace(/\\s+/g, " ").trim())`),
  ["Seu time Grêmio", "Novo time Flamengo"], "troca sem atual → novo");
assert.ok(await evaluate(`${top}.scrollWidth <= ${top}.clientWidth`), "confirmação da troca com rolagem lateral");
await waitFor(`[...${top}.querySelectorAll("figure img")].every((img) => img.complete)`, "escudos da troca");
await sleep(400); // entrada do modal
await shot("6-troca-confirmar");
await clickText("Trocar para Flamengo");
await waitFor(`${title} === "Você ganhou!"`, "conquista da troca");
// Editor já no Telão: Voltar ao telão, sem Agora não; fecha e o editor continua no Telão.
await checkReward("Voltar ao telão", REWARD_SCREEN, false, "troca pelo telão");
await shot("6b-troca-voltar-ao-telao");
await clickText("Voltar ao telão");
await waitFor(`!${openDialogs}.some((dialog) => dialog.querySelector("h2")?.textContent === "Você ganhou!")`, "modal da troca fechado");
assert.equal(await evaluate(editorTab), "Telão", "Voltar ao telão tirou o editor do Telão");
await waitFor(`${screenPanel}?.querySelector('[role="group"] button')?.getAttribute("aria-label")?.startsWith("Flamengo, imagem 1")`, "telão com o time novo");
await sleep(1200); // debounce de 500 ms da gravação
await shot("7-telao-flamengo");
const remapped = await pressedImages();
assert.deepEqual(remapped, ["Flamengo, imagem 1, 1ª no telão", "Flamengo, imagem 2, 2ª no telão"], "telão não migrou para o time novo");
const resaved = await savedLook(ID);
assert.deepEqual(resaved.screenImages, ["flamengo/1", "flamengo/2"]);
assert.deepEqual((await savedLook(newId))?.screenImages, ["flamengo/1"], "telão do edifício novo não migrou para o time novo");
// Flamengo sem apelido: escolha gravada fica, painel e cena mostram o nome.
assert.equal(resaved.screenLabel, "nickname");
assert.equal(await evaluate(`${screenPanel}.querySelector('input[name$="-label"]:checked')?.value`), "name", "time sem apelido não mostrou o nome");
assert.equal(await evaluate(`[...${screenPanel}.querySelectorAll("button")].some((b) => b.textContent.trim() === "Trocar time")`), false, "troca usada ainda aparece");
assert.equal(api.club, "flamengo");
assert.equal(api.changes, 1);
assert.ok(apiCalls.some((call) => /^GET \/api\/club\/images\/flamengo\/1$/.test(call)), "cena não pediu a imagem do telão pela key");
assert.deepEqual(problems, [], `console com problema:\n${problems.join("\n")}`);
console.log("Trocar time: modal sobre o editor, troca única, Voltar ao telão sem Agora não, telões migrados e console sem erro OK.");

// --- 4. Link do próprio time: já é dele; Montar telão abre o editor no Telão do edifício próprio ---
await send("Page.navigate", { url: `${URL}?time=flamengo` });
await waitFor(`!!document.querySelector("canvas")`, "canvas da cena (próprio time)");
await waitFor(`!document.querySelector(".ld")`, "loading inicial (próprio time)", 60_000);
await waitFor(`${title} === "Flamengo já é seu time"`, "modal do próprio time");
await assertAlone("próprio time");
await checkReward("Montar telão", REWARD_SCREEN, false, "próprio time");
assert.equal((await buttonTexts()).includes("Trocar time"), false, "troca usada ainda aparece no modal");
await sleep(800);
await shot("8-proprio-time");
await clickText("Montar telão");
await waitFor(`${editorTab} === "Telão"`, "editor no Telão do edifício próprio");
assert.equal(new globalThis.URL(await evaluate("location.href")).searchParams.has("time"), false, "?time continua na URL");
await sleep(600);
assert.deepEqual(await pressedImages(), ["Flamengo, imagem 1, 1ª no telão"], "Montar telão não abriu no edifício próprio");
await shot("8b-telao-edificio-proprio");
await concludeToCard("próprio time");
console.log("Próprio time: já é seu, exemplo, Montar telão → Telão do edifício próprio → Concluir → card OK.");

// --- 4b. Menu da conta, aba Personalizações: time + Montar telão ---
await evaluate(`document.querySelector('button[title="Torcedor"]').click()`);
await waitFor(`!!document.querySelector('[role="tab"][title="Personalizações"]')`, "menu da conta");
// Radix ativa a aba no mousedown, não no click.
await evaluate(`document.querySelector('[role="tab"][title="Personalizações"]').dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }))`);
await waitFor(`${openDialogs}.length === 1 && !!document.querySelector('[role="tab"][title="Personalizações"][data-state="active"]')`, "menu na aba Personalizações");
const mySection = `[...document.querySelectorAll('[role="tabpanel"][data-state="active"] section')].find((section) => section.querySelector("h3")?.textContent === "Seu time: Flamengo")`;
await waitFor(`!!${mySection}`, "time nas personalizações");
assert.deepEqual(await evaluate(`[...${mySection}.querySelectorAll("img")].map((img) => img.getAttribute("src"))`),
  [1, 2, 3].map((n) => `/api/club/images/flamengo/${n}?v=1`), "imagens do time nas personalizações");
await waitFor(`[...${mySection}.querySelectorAll("img")].every((img) => img.complete)`, "imagens nas personalizações");
await shot("9-menu-personalizacoes");
await clickText("Montar telão", mySection);
await waitFor(`!document.querySelector('[role="tab"][title="Personalizações"]') && ${editorTab} === "Telão"`, "menu fechado e editor no Telão");
await sleep(600);
assert.deepEqual(await pressedImages(), ["Flamengo, imagem 1, 1ª no telão"], "Montar telão do menu não abriu no edifício próprio");
await concludeToCard("menu da conta");
assert.deepEqual(problems, [], `console com problema:\n${problems.join("\n")}`);
console.log("Menu da conta: Personalizações com o time e Montar telão → Telão do edifício próprio → card OK.");

// --- 5. Evento desligado pelo admin: link não abre nada e sai da URL ---
api.eventActive = false;
await send("Page.navigate", { url: `${URL}?time=palmeiras` });
await waitFor(`!!document.querySelector("canvas")`, "canvas da cena (evento desligado)");
await waitFor(`!document.querySelector(".ld")`, "loading inicial (evento desligado)", 60_000);
await waitFor(`!new URL(location.href).searchParams.has("time")`, "?time saiu da URL");
await sleep(1500);
assert.deepEqual(await evaluate(`${openDialogs}.map((dialog) => dialog.querySelector("h2")?.textContent)`), [], "modal abriu com o evento desligado");
assert.equal(api.club, "flamengo", "evento desligado mexeu no time");
assert.deepEqual(problems, [], `console com problema:\n${problems.join("\n")}`);
console.log("Evento desligado: link não abre e sai da URL OK.");
console.log(`Exemplo no telão: ${[...new Set(examples)].join(" / ")}.`);
process.exit(0);
