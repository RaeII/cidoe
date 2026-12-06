// node scripts/check-led-screen-ui.mjs — evento dos times + telão de LED no app de verdade
// (Chrome headless + CDP).
//
// Objetivo:
// 1. Evento: abre `?time=gremio` como visitante → "Grêmio é seu time?" → lista e volta → "Sim" guarda
//    a escolha (localStorage) → login com a recompensa (desktop ao lado; mobile antes, com Entrar) →
//    entra por código dentro do modal → termos desatualizados viram etapa dentro do evento → grava
//    sozinho → conquista (conta sem edifício: exemplo no telão, "Erguer edifício" + texto de erguer,
//    "Agora não") → Agora não tira `?time` da URL. Nenhum outro modal abre por cima (reaceite e
//    onboarding do 1º login esperam).
// 1b. Escolhe, fecha o modal (escolha fica) e entra depois pelo "Entrar" do topo: reaceite dentro do
//    evento → resgate pede o Sim de novo (computador compartilhado) → conquista → Erguer edifício abre a
//    contribuição → Pix simulado → passo final "Montar telão" → editor na aba Telão do edifício novo
//    (escolhe uma imagem, PUT nele) → Concluir volta ao card do edifício → fecha o card → onboarding
//    só agora, sem piscar antes.
// 2. Telão: seleciona o edifício novo, abre Administrar → Aparência → Telão só com as 3 imagens do
//    Grêmio, junta a 2ª, o lado Direita e o apelido na faixa do nome. Confere o PUT (ordem, lado e
//    faixa), uma troca do ciclo e console sem erro.
// 3. Trocar time pelo telão: modal por cima do editor → Flamengo → "Deseja trocar seu time?" (Grêmio →
//    Flamengo) → conquista com "Voltar ao telão" e sem "Agora não" → fecha e o editor segue no Telão →
//    telão montado vira as mesmas posições do Flamengo, aba mostra Flamengo e a troca some.
// 4. Link do próprio time: "Flamengo já é seu time" com o exemplo e "Montar telão" (tem edifício) →
//    editor na aba Telão do edifício próprio (telão dele migrado pro Flamengo) → Concluir → card.
// 4b. Menu da conta, aba Personalizações: "Seu time: Flamengo" com as imagens e "Montar telão" → menu
//    fecha e o editor abre no Telão do edifício próprio → Concluir → card.
// 5. Admin em edifício alheio: recarrega como admin → aba Telão com as imagens do time do dono
//    (`/club/donation/:id`), sem Trocar time e sem ler `/club/me`; PUT leva a imagem do dono.
// 6. Evento desligado pelo admin: `?time=` não abre nada e sai da URL.
// Sessão, login, termos, posse (`/donation/me`), Pix (cobrança e status), personalizações (PUT e a
// releitura), `/club/me`, time do dono, catálogo do evento e imagens dos times
// (scripts/fixtures/telao.webp) simulados por interceptação (Fetch do CDP): não cria conta, não gera
// Pix, não grava no banco nem manda e-mail; snapshot, ONGs e catálogo de personalização vêm da API
// real. Edifício novo = id acima do maior do snapshot, só no navegador. Câmera e confete: conferir nas
// telas (SHOTS).
//
// Precisa: dev server (http://localhost:5173) + API e Google Chrome. Variáveis: URL, CHROME, ID
// (edifício alheio da fase 5; padrão = maior do snapshot), MOBILE=1 (390×844 com toque: Trocar time
// abre modal sobre modal) e SHOTS=pasta pra salvar telas (conferência visual — apagar depois).
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const URL = process.env.URL ?? "http://localhost:5173/";
const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const snapshot = await (await fetch(new globalThis.URL("api/donation/snapshot", URL))).json();
const [topDonation] = [...snapshot.data].sort((a, b) => b[1] - a[1]);
const ID = Number(process.env.ID ?? topDonation[0]); // edifício alheio (fase 5)
// Edifício novo do Pix simulado: id que o snapshot não tem.
const NEW_ID = Math.max(...snapshot.data.map((row) => row[0])) + 1;
// Releitura das personalizações: as reais + o que o teste gravou (PUT simulado).
const customizations = await (await fetch(new globalThis.URL("api/donation/customizations", URL))).json();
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


// --- API simulada: sessão, login por código, termos, posse, Pix, personalizações e o time do evento ---
const now = new Date().toISOString();
const api = { loggedIn: false, onboarded: false, termsOk: false, club: null, changes: 0, saved: {}, owned: [], charge: null, admin: false, eventActive: true };
const OWNER_CLUB = "palmeiras"; // time do dono do edifício alheio (fase 5)
const SAO_PAULO = { id: 3550308, name: "São Paulo", uf: "SP" };
const team = (slug, name, isActive = true, nickname = null) => ({ slug, name, nickname, isActive, thumbUrl: `/api/club/images/${slug}/1/thumb?v=1`,
  images: [1, 2, 3].map((n) => ({ key: `${slug}/${n}`, url: `/api/club/images/${slug}/${n}?v=1` })) });
const CLUBS = [team("flamengo", "Flamengo"), team("gremio", "Grêmio", true, "Tricolor"), team("palmeiras", "Palmeiras"), team("santos", "Santos", false), team("vasco", "Vasco")];
const ACTIVE_CLUBS = CLUBS.filter((club) => club.isActive).length;
const IMAGE = readFileSync(new globalThis.URL("./fixtures/telao.webp", import.meta.url));
const PIXEL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const user = () => ({
  id: 4242, username: "torcedor", name: "Torcedor Teste", profile_image: null, email: "torcedor@cidoe.test",
  is_active: true, is_admin: api.admin, city: SAO_PAULO, discovery_source: null, discovery_source_other: null,
  onboarding_completed_at: api.onboarded ? now : null, terms_version: api.termsOk ? "2026-10-25" : "2025-01-01", terms_accepted_at: now,
  last_login_at: now, created_at: now, updated_at: now,
});
const clubState = () => ({ data: { club: api.club, canChange: api.club === null || api.changes < 1 } });
function mockApi(method, path, body) {
  if (path === "/api/user/me" && method === "GET") return { data: api.loggedIn ? user() : null, expiresIn: 3600 };
  if (path === "/api/auth/login/request-code") return { challengeId: "c1", expiresAt: now, resendAvailableAt: now, debugCode: "123456" };
  if (path === "/api/auth/login/verify-code") { api.loggedIn = true; return { status: "authenticated", data: user(), expiresIn: 3600 }; }
  if (path === "/api/user/me/onboarding") { api.onboarded = true; return { data: user() }; }
  if (path === "/api/user/me/terms") { api.termsOk = true; return { data: user() }; }
  if (path === "/api/donation/me") return { data: api.loggedIn ? api.owned : [] };
  if (path === "/api/donation/customizations") {
    return [...customizations.filter(([id]) => !(id in api.saved)), ...Object.entries(api.saved).map(([id, look]) => [Number(id), look])];
  }
  if (path === "/api/donation/charges/pending") return { data: null };
  if (path === "/api/donation/charges" && method === "POST") {
    api.charge = JSON.parse(body);
    return { id: "pix-1", contribution: api.charge, copyPaste: "00020126pix-simulado", qrCodeImage: PIXEL,
      expiresAt: new Date(Date.now() + 30 * 60_000).toISOString(), receiverName: "Cidoe" };
  }
  if (path === "/api/donation/charges/pix-1") {
    const { value, ongId } = api.charge;
    api.owned = [{ id: NEW_ID, value, cityId: SAO_PAULO.id, ongId, ongIds: [ongId], city: SAO_PAULO }];
    return { status: "paid", donationId: NEW_ID };
  }
  if (path === `/api/donation/${NEW_ID}/profile`) return { data: null };
  const put = method === "PUT" && path.match(/^\/api\/donation\/(\d+)\/customization$/);
  if (put) { api.saved[put[1]] = JSON.parse(body); return { data: null }; }
  if (path === "/api/club/catalog") return { data: { isActive: api.eventActive, clubs: CLUBS } };
  if (path === "/api/club/me" && method === "GET") return clubState();
  if (/^\/api\/club\/donation\/\d+$/.test(path)) return { data: { club: OWNER_CLUB } };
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
const hasTime = async () => new globalThis.URL(await evaluate("location.href")).searchParams.has("time");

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
/** Termos desatualizados: mesma etapa do reaceite, dentro do evento (TermsDialog não abre por cima). */
async function acceptTermsInEvent(step) {
  await waitFor(`${title} === "Termos atualizados"`, `reaceite dentro do evento (${step})`);
  await assertAlone(`reaceite (${step})`);
  await evaluate(`document.querySelector("#terms-accept").click()`);
  await clickText("Aceitar");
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
const editor = `document.querySelector('section[aria-label="Personalizar seu edifício"]')`;
const editorTab = `${editor}?.querySelector('[role="tab"][data-state="active"]')?.textContent`;
const screenPanel = `${editor}.querySelector('[role="tabpanel"][data-state="active"]')`;
const pressedImages = () => evaluate(`[...${screenPanel}.querySelectorAll('[role="group"] button[aria-pressed="true"]')].map((b) => b.getAttribute("aria-label"))`);
const card = `document.querySelector('[role="dialog"][aria-label="Informações do edifício"]')`;
/** Editor aberto pela recompensa: Concluir volta ao card do edifício (não a Meus edifícios); fecha o card. */
async function concludeToCard(step) {
  await clickText("Concluir");
  await waitFor(`!${editor} && !!${card}`, `card do edifício depois do Concluir (${step})`);
  await evaluate(`${card}.querySelector('button[aria-label="Fechar informações do edifício"]').click()`);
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
await acceptTermsInEvent("login no evento");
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
assert.equal(await hasTime(), false, "?time continua na URL");
// Onboarding do 1º login esperou o evento; agora aparece e é pulado.
await waitFor(`${title} === "Complete seu perfil"`, "onboarding depois do evento");
await clickText("Pular");
await waitFor(`${openDialogs}.length === 0`, "onboarding fechado");
console.log("Evento: oferta, lista, escolha guardada, login com a recompensa, reaceite dentro do evento, resgate sozinho, conquista com Erguer edifício, Agora não, URL limpa e onboarding depois OK.");

// --- 1b. Escolhe, fecha e entra depois pelo topo: resgate abre sozinho, onboarding não pisca antes ---
Object.assign(api, { loggedIn: false, onboarded: false, termsOk: false, club: null, changes: 0 });
await send("Page.navigate", { url: `${URL}?time=gremio` });
await waitFor(`!document.querySelector(".ld") && !!document.querySelector("canvas")`, "cidade de novo", 60_000);
await chooseAsGuest("4-fecha");
await evaluate(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))`);
await waitFor(`${openDialogs}.length === 0`, "modal do evento fechado");
assert.equal(await evaluate(pendingClub), "gremio", "fechar o modal perdeu a escolha do visitante");
assert.equal(await hasTime(), false, "?time continua na URL");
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
// Escolha esperando: reaceite vira etapa do evento, sem TermsDialog piscando antes.
await acceptTermsInEvent("login pelo topo");
await waitFor(`${title} === "Grêmio é seu time?"`, "resgate depois do login pelo topo");
await assertAlone("resgate depois do login pelo topo");
assert.equal(api.club, null, "resgate gravou sem o Sim");
await clickText("Sim, é meu time");
await waitFor(`${title} === "Você ganhou!"`, "conquista do resgate");
assert.equal(api.club, "gremio", "resgate não gravou");
assert.equal(await evaluate(pendingClub), null, "escolha resgatada ficou guardada");
await checkReward("Erguer edifício", REWARD_BUILD, true, "resgate pelo topo");
await shot("5-resgate-topo");
// Sem edifício: Erguer edifício → contribuição → Pix simulado → Montar telão → editor no Telão do edifício novo.
await clickText("Erguer edifício");
await waitFor(`${title}?.includes("Fazer uma contribuição")`, "contribuição pelo Erguer edifício");
await assertAlone("contribuição pela recompensa");
assert.equal(await hasTime(), false, "?time continua na URL");
const ongRadio = `${top}.querySelector('[aria-label="ONGs"] [role="radio"]')`;
await waitFor(`!!${ongRadio}`, "ONGs da contribuição (snapshot da API)");
await evaluate(`${ongRadio}.click()`);
// ONG → valor → confirmação (cidade do perfil, edifício novo) → Pix. Desktop: painel da ONG tem o próprio botão.
await clickText(MOBILE ? "Continuar" : "Escolher esta ONG");
const hasButton = (label) => `[...${top}.querySelectorAll("button")].some((b) => b.textContent.trim().startsWith(${JSON.stringify(label)}))`;
await waitFor(`!!${top}.querySelector('[aria-label="Sugestões de valor"] button')`, "passo do valor");
await evaluate(`${top}.querySelector('[aria-label="Sugestões de valor"] button').click()`);
await clickText("Continuar");
await waitFor(hasButton("Gerar Pix"), "confirmação");
await clickText("Gerar Pix");
// Status consultado a cada 3 s; "Pagamento recebido" fica um instante antes do Concluído.
await waitFor(`${title}?.includes("Contribuição concluída")`, "contribuição concluída");
assert.equal(api.charge.donationId, null, "Erguer edifício não pediu edifício novo");
assert.equal(api.charge.cityId, SAO_PAULO.id, "edifício novo fora da cidade do perfil");
const doneButtons = await buttonTexts();
assert.ok(doneButtons.includes("Montar telão") && !doneButtons.includes("Ver meu edifício"), `passo final sem Montar telão: ${doneButtons.join(", ")}`);
await shot("5b-contribuicao-montar-telao");
await clickText("Montar telão");
await waitFor(`${editorTab} === "Telão"`, "editor aberto no Telão do edifício novo");
await assertAlone("editor no Telão do edifício novo");
await sleep(600);
await evaluate(`${screenPanel}.querySelector('[role="group"] button').click()`);
await sleep(1200); // debounce de 500 ms da gravação
assert.deepEqual(api.saved[NEW_ID]?.screenImages, ["gremio/1"], "editor do Montar telão não está no edifício novo");
await shot("5c-telao-edificio-novo");
assert.equal(await evaluate(`${openDialogs}.some((dialog) => dialog.querySelector("h2")?.textContent === "Complete seu perfil")`), false, "onboarding por cima do editor");
await concludeToCard("edifício novo");
await waitFor(`${title} === "Complete seu perfil"`, "onboarding depois do resgate");
const seenDialogs = await evaluate("window.__dialogs");
assert.ok(seenDialogs.indexOf("Você ganhou!") < seenDialogs.indexOf("Complete seu perfil"), `onboarding piscou antes do resgate: ${seenDialogs.join(" → ")}`);
await clickText("Pular");
await waitFor(`${openDialogs}.length === 0`, "onboarding fechado");
console.log("Resgate: fecha como visitante (escolha fica), entra pelo topo, reaceite no evento, resgate pede o Sim, Erguer edifício → Pix → Montar telão → Telão do edifício novo → card, onboarding depois sem piscar OK.");

// --- 2. Telão no edifício próprio (o novo) ---
// Abas Radix da main ativam no mousedown.
const pressTab = (scope, label) => evaluate(`(() => {
  const tab = [...${scope}.querySelectorAll('[role="tab"]')].find((item) => item.textContent === ${JSON.stringify(label)});
  if (!tab) throw new Error("aba ausente: " + ${JSON.stringify(label)});
  tab.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
  tab.click();
})()`);
// Seleciona pelo handler da cena e abre Administrar → Aparência → Telão (botão funciona mesmo escondido).
async function openScreenTab(id) {
  await evaluate(`(() => {
    const host = document.querySelector("canvas").parentElement;
    let fiber = host[Object.keys(host).find((key) => key.startsWith("__reactFiber"))];
    while (fiber && !fiber.memoizedProps?.onBuildingClick) fiber = fiber.return;
    if (!fiber) throw new Error("onBuildingClick não encontrado");
    fiber.memoizedProps.onBuildingClick(${id});
  })()`);
  await waitFor(`!!document.querySelector('[aria-label="Administrar edifício"]')`, "botão Administrar");
  await evaluate(`document.querySelector('[aria-label="Administrar edifício"]').click()`);
  await waitFor(`!!${top}?.querySelector('[role="tab"]')`, "administração do edifício");
  await pressTab(top, "Aparência");
  await waitFor(`!!${editor}?.querySelector('[role="tab"]')`, "editor de aparência");
  await pressTab(editor, "Telão");
  await waitFor(`${editorTab} === "Telão"`, "aba Telão");
  await sleep(600);
}
await openScreenTab(NEW_ID);
const images = await evaluate(`[...${screenPanel}.querySelectorAll('[role="group"] button')].map((b) => b.getAttribute("aria-label"))`);
assert.deepEqual(images, ["Grêmio, imagem 1, 1ª no telão", "Grêmio, imagem 2", "Grêmio, imagem 3"], "aba Telão com as imagens do time e a escolhida no Montar telão");
await evaluate(`${screenPanel}.querySelectorAll('[role="group"] button')[1].click()`);
await sleep(300);
await evaluate(`[...${screenPanel}.querySelectorAll('input[type="radio"]')].find((input) => input.value === "right").click()`);
await sleep(300);
assert.deepEqual(await evaluate(`[...${screenPanel}.querySelectorAll('input[name$="-label"]')].map((input) => input.parentElement.innerText.trim())`),
  ["Nenhum", "Grêmio", "Tricolor"], "faixa do nome: nenhum, nome e apelido");
await evaluate(`[...${screenPanel}.querySelectorAll('input[type="radio"]')].find((input) => input.value === "nickname").click()`);
// Câmera gira (0,8 s) e o salvamento tem debounce de 500 ms.
await sleep(1600);
await shot("6-telao-direita");

assert.deepEqual(await pressedImages(), ["Grêmio, imagem 1, 1ª no telão", "Grêmio, imagem 2, 2ª no telão"]);
const saved = api.saved[NEW_ID];
assert.equal(saved.screenSide, "right");
assert.deepEqual(saved.screenImages, ["gremio/1", "gremio/2"]);
assert.equal(saved.screenLabel, "nickname");

// Uma troca do ciclo (7 s por imagem): a tela muda sozinha, com a cena parada.
await sleep(7600);
await shot("7-telao-troca");
console.log(`Telão no app: aba do time, ${images.length} imagens, ordem, lado Direita, apelido na faixa, PUT e ciclo OK.`);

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
await shot("8-troca-confirmar");
await clickText("Trocar para Flamengo");
await waitFor(`${title} === "Você ganhou!"`, "conquista da troca");
// Editor já no Telão: Voltar ao telão, sem Agora não; fecha e o editor continua no Telão.
await checkReward("Voltar ao telão", REWARD_SCREEN, false, "troca pelo telão");
await shot("8b-troca-voltar-ao-telao");
await clickText("Voltar ao telão");
await waitFor(`!${openDialogs}.some((dialog) => dialog.querySelector("h2")?.textContent === "Você ganhou!")`, "modal da troca fechado");
assert.equal(await evaluate(editorTab), "Telão", "Voltar ao telão tirou o editor do Telão");
await waitFor(`${screenPanel}?.querySelector('[role="group"] button')?.getAttribute("aria-label")?.startsWith("Flamengo, imagem 1")`, "telão com o time novo");
await sleep(1200); // debounce de 500 ms da gravação
await shot("9-telao-flamengo");
assert.deepEqual(await pressedImages(), ["Flamengo, imagem 1, 1ª no telão", "Flamengo, imagem 2, 2ª no telão"], "telão não migrou para o time novo");
assert.deepEqual(api.saved[NEW_ID].screenImages, ["flamengo/1", "flamengo/2"], "PUT não levou o telão para o time novo");
// Flamengo sem apelido: escolha gravada fica, painel e cena mostram o nome.
assert.equal(api.saved[NEW_ID].screenLabel, "nickname");
assert.equal(await evaluate(`${screenPanel}.querySelector('input[name$="-label"]:checked')?.value`), "name", "time sem apelido não mostrou o nome");
assert.equal(await evaluate(`[...${screenPanel}.querySelectorAll("button")].some((b) => b.textContent.trim() === "Trocar time")`), false, "troca usada ainda aparece");
assert.equal(api.club, "flamengo");
assert.equal(api.changes, 1);
assert.ok(apiCalls.some((call) => /^GET \/api\/club\/images\/flamengo\/1$/.test(call)), "cena não pediu a imagem do telão pela key");
assert.deepEqual(problems, [], `console com problema:\n${problems.join("\n")}`);
await concludeToCard("troca pelo telão");
console.log("Trocar time: modal sobre o editor, troca única, Voltar ao telão sem Agora não, telão migrado e console sem erro OK.");

// --- 4. Link do próprio time: já é dele; Montar telão abre o editor no Telão do edifício próprio ---
await send("Page.navigate", { url: `${URL}?time=flamengo` });
await waitFor(`!!document.querySelector("canvas")`, "canvas da cena (próprio time)");
await waitFor(`!document.querySelector(".ld")`, "loading inicial (próprio time)", 60_000);
await waitFor(`${title} === "Flamengo já é seu time"`, "modal do próprio time");
await assertAlone("próprio time");
await checkReward("Montar telão", REWARD_SCREEN, false, "próprio time");
assert.equal((await buttonTexts()).includes("Trocar time"), false, "troca usada ainda aparece no modal");
await sleep(800);
await shot("10-proprio-time");
await clickText("Montar telão");
await waitFor(`${editorTab} === "Telão"`, "editor no Telão do edifício próprio");
assert.equal(await hasTime(), false, "?time continua na URL");
await sleep(600);
// Releitura do servidor (`/donation/customizations`): telão migrado do edifício próprio.
assert.deepEqual(await pressedImages(), ["Flamengo, imagem 1, 1ª no telão", "Flamengo, imagem 2, 2ª no telão"], "Montar telão não abriu no edifício próprio");
await shot("10b-telao-edificio-proprio");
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
await shot("11-menu-personalizacoes");
await clickText("Montar telão", mySection);
await waitFor(`!document.querySelector('[role="tab"][title="Personalizações"]') && ${editorTab} === "Telão"`, "menu fechado e editor no Telão");
await sleep(600);
assert.deepEqual(await pressedImages(), ["Flamengo, imagem 1, 1ª no telão", "Flamengo, imagem 2, 2ª no telão"], "Montar telão do menu não abriu no edifício próprio");
await concludeToCard("menu da conta");
assert.deepEqual(problems, [], `console com problema:\n${problems.join("\n")}`);
console.log("Menu da conta: Personalizações com o time e Montar telão → Telão do edifício próprio → card OK.");

// --- 5. Admin em edifício alheio: telão com o time do dono, sem troca ---
Object.assign(api, { admin: true, onboarded: true });
apiCalls.length = 0;
await send("Page.navigate", { url: URL });
await waitFor(`!!document.querySelector("canvas")`, "canvas da cena (admin)");
await waitFor(`!document.querySelector(".ld")`, "loading (admin)", 60_000);
await openScreenTab(ID);
await waitFor(`${screenPanel}?.querySelector('[role="group"] button')?.getAttribute("aria-label")?.startsWith("Palmeiras, imagem 1")`, "telão com o time do dono");
assert.equal(await evaluate(`[...${screenPanel}.querySelectorAll("button")].some((b) => b.textContent.trim() === "Trocar time")`), false, "admin vê Trocar time em edifício alheio");
await evaluate(`${screenPanel}.querySelector('[role="group"] button').click()`);
await sleep(1200); // debounce de 500 ms da gravação
await shot("12-admin-telao-dono");
assert.deepEqual(api.saved[ID]?.screenImages, [`${OWNER_CLUB}/1`], "PUT do admin sem a imagem do time do dono");
assert.ok(apiCalls.includes(`GET /api/club/donation/${ID}`), "time do dono não foi pedido");
assert.ok(!apiCalls.includes("GET /api/club/me"), "admin leu o próprio time em edifício alheio");
assert.deepEqual(problems, [], `console com problema:\n${problems.join("\n")}`);
console.log("Admin em edifício alheio: telão com o time do dono, sem troca, PUT e console sem erro OK.");

// --- 6. Evento desligado pelo admin: link não abre nada e sai da URL ---
api.eventActive = false;
await send("Page.navigate", { url: `${URL}?time=vasco` });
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
