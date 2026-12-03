// node scripts/check-contribute-ui.mjs — modal de contribuição (design DoacaoSimulacao) no app de verdade
// (Chrome headless + CDP), desktop 1280×800 e celular 390×844 com toque na mesma execução.
//
// Objetivo: o fluxo inteiro só com teclado e toque, conferindo o que a tela mostra e o leitor de tela recebe.
// 1. Sem edifício: abre com foco no título e tamanho fixo; celular sem ONG → erro no rodapé (aria-describedby);
//    Tab → busca → lista; setas escolhem a ONG (painel à direita no desktop, cartão abre no celular); Tab passa
//    por Ver perfil, Tab + Enter seguem.
// 2. Valor: Enter vazio → erro com aria-invalid, aria-describedby, aria-live e foco no campo; "300" = R$ 3,00 →
//    mínimo R$ 5; "25,00" digitado = R$ 25,00; colar "R$ 1.234,56"; sugestão; cidade do perfil → limpar →
//    erro no campo; busca de cidade aberta (listbox) e escolha por Enter.
// 3. Confirmação: R$ 25,00, edifício novo e Pix; links = TERMS_PATH/PRIVACY_PATH; Alterar valor volta e guarda.
// 4. Pagamento: Esc → "Sair da contribuição?" com foco em Continuar contribuindo, fundo inert e Tab preso;
//    Esc volta ao título; X → Sair mesmo assim fecha e reabrir guarda a etapa; Simular pagamento → aria-busy,
//    Esc ignorado → Concluído com foco no título, sem progresso, resumo e edifício no localStorage; X fecha
//    sem perguntar e reabrir zera.
// 5. 1 edifício: erros de valor e de tipo juntos; Aumentar o meu → o mesmo edifício cresce.
// 6. 3 edifícios (semeados no localStorage), ONG escolhida pelo perfil (Ver perfil → contribuir no perfil → Valor):
//    Novo edifício desabilitado, Aumentar marcado, aviso do limite e
//    "Qual edifício?" obrigatório (foco + aria-invalid), escolhido pelo teclado.
// 7. Trocar de conta: sair pelo menu descarta o fluxo guardado; visitante chega à confirmação com "Entrar para
//    continuar" → login por código (simulado) por cima do modal → volta na confirmação, sem pergunta de saída,
//    com "Ir para o pagamento".
// Console sem erro. REDUCE=1: movimento reduzido (troca de etapa sem animação, conferida).
// Sessão, login e rotas "me" simulados por interceptação (Fetch do CDP): não cria conta nem manda e-mail;
// ONGs vêm do snapshot da API real; perfil público (`GET /api/ong`) real, com bio, cidade, número e 3/2/1 fotos
// injetados nas 3 primeiras (banco local costuma vir sem); contribuição = simulação local do pré-lançamento.
//
// Precisa: dev server (http://localhost:5173) + API e Google Chrome. Variáveis: URL, CHROME, REDUCE=1 e
// SHOTS=pasta pra salvar telas (conferência visual — apagar depois).
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const URL = process.env.URL ?? "http://localhost:5173/";
const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const SHOTS = process.env.SHOTS;
const REDUCE = process.env.REDUCE === "1";
const legal = readFileSync(new globalThis.URL("../src/lib/legal.ts", import.meta.url), "utf8");
const TERMS_PATH = legal.match(/TERMS_PATH = "([^"]+)"/)[1];
const PRIVACY_PATH = legal.match(/PRIVACY_PATH = "([^"]+)"/)[1];

const port = 9400 + Math.floor(Math.random() * 400);
const profileDir = mkdtempSync(join(tmpdir(), "cidoe-contribute-"));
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

// --- API simulada: sessão, login por código e rotas "me" da conta ---
const now = new Date().toISOString();
const SP = { id: 3550308, name: "São Paulo", uf: "SP" };
const api = { user: null, next: null };
// Conta logada no início tem cidade no perfil; a que entra pelo modal, não.
const user = (id) => ({
  id, username: `teste${id}`, name: `Teste ${id}`, profile_image: null, email: `t${id}@cidoe.test`, is_active: true, is_admin: false,
  city: id % 2 ? null : SP, discovery_source: null, discovery_source_other: null, onboarding_completed_at: now,
  terms_version: "2026-10-25-beta", terms_accepted_at: now, last_login_at: now, created_at: now, updated_at: now,
});
// Perfil público: catálogo real; 3 primeiras com perfil completo (fotos = cat_dog.jpeg). Sem a rota → passa direto.
const PHOTO = readFileSync(new globalThis.URL("../public/cat_dog.jpeg", import.meta.url));
const catalog = await fetch(new globalThis.URL("api/ong", URL)).then((r) => (r.ok ? r.json() : null), () => null).then((body) => body?.data.map((ong, i) => i > 2 ? ong : {
  ...ong, bio: "Resgata animais de rua, trata e encontra um lar para cada um.", city: { id: 1, name: "Curitiba", uf: "PR" }, rescued_animals: 120,
  images: Array.from({ length: 3 - i }, (_, n) => ({ number: n + 1, url: `/api/ong/${ong.id}/foto/${n + 1}` })),
}));
function mockApi(method, path) {
  if (path === "/api/ong" && catalog) return { data: catalog };
  if (/^\/api\/ong\/\d+\/foto\/\d+$/.test(path)) return PHOTO;
  if (path === "/api/user/me" && method === "GET") return { data: api.user ? user(api.user) : null, expiresIn: 3600 };
  if (path === "/api/auth/logout") { api.user = null; return {}; }
  if (path === "/api/auth/login/request-code") return { challengeId: "c1", expiresAt: now, resendAvailableAt: now, debugCode: "123456" };
  if (path === "/api/auth/login/verify-code") { api.user = api.next; return { status: "authenticated", data: user(api.user), expiresIn: 3600 }; }
  if (path === "/api/referral/me") return { data: { code: "AAAAAAAA", link: `${URL}?ref=AAAAAAAA`, referral_count: 0, can_apply_referral: false, apply_deadline: now, referrer: null } };
  if (path === "/api/customization/me") return { data: { progress: { donated: 0, referrals: 0 }, unlockedOptionIds: [], unlockedCategoryKeys: [], pendingRewards: [], signupRewards: null } };
  if (path === "/api/club/me") return { data: { club: null, canChange: true } };
  return null;
}
ws.onmessage = (message) => {
  const data = JSON.parse(message.data);
  if (data.id && waiting.has(data.id)) { waiting.get(data.id)(data); waiting.delete(data.id); }
  if (data.method === "Runtime.exceptionThrown") problems.push(`exceção: ${data.params.exceptionDetails.exception?.description ?? data.params.exceptionDetails.text}`);
  if (data.method === "Runtime.consoleAPICalled" && data.params.type === "error") {
    problems.push(`error: ${data.params.args.map((arg) => arg.value ?? arg.description ?? "").join(" ")}`);
  }
  if (data.method !== "Fetch.requestPaused") return;
  const { requestId, request } = data.params;
  const reply = mockApi(request.method, new globalThis.URL(request.url).pathname);
  if (!reply) return void send("Fetch.continueRequest", { requestId }).catch(() => {});
  const image = Buffer.isBuffer(reply);
  send("Fetch.fulfillRequest", {
    requestId, responseCode: 200,
    responseHeaders: [{ name: "Content-Type", value: image ? "image/jpeg" : "application/json" }],
    body: (image ? reply : Buffer.from(JSON.stringify(reply))).toString("base64"),
  }).catch(() => {});
};

await send("Runtime.enable");
await send("Page.enable");
await send("Fetch.enable", { patterns: [{ urlPattern: "*/api/*", requestStage: "Request" }] });
// Aviso de pré-lançamento (20 s) fora deste teste: tem check próprio.
await send("Page.addScriptToEvaluateOnNewDocument", { source: `try { localStorage.setItem("cidoe:prelaunch:status-seen", "1"); } catch {}` });
if (REDUCE) await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });

// --- Helpers: modal, toque/clique de verdade, teclado ---
let mobile = false;
const dlg = `[...document.querySelectorAll('[role="dialog"][data-state="open"]')].find((d) => /contribuição/i.test(d.querySelector("h2")?.textContent ?? ""))`;
// Fechado de vez: saída animada terminou (overlay some e o gatilho volta a receber o toque).
const closed = `![...document.querySelectorAll('[role="dialog"]')].some((d) => /contribuição/i.test(d.querySelector("h2")?.textContent ?? ""))`;
const head = `${dlg}?.querySelector("h3")`;
const title = `${head}?.textContent.replace(/\\s+/g, " ").trim()`;
const onTitle = (text) => `${title} === ${JSON.stringify(text)} && document.activeElement === ${head}`;
const active = `document.activeElement?.textContent.replace(/\\s+/g, " ").trim()`;
const ask = `${dlg}?.querySelector('[role="alertdialog"]')`;
const radios = `[...${dlg}.querySelectorAll('[role="radiogroup"][aria-label="ONGs"] [role="radio"]')]`;
const amount = `${dlg}.querySelector('input[inputmode="numeric"]')`;
const city = `${dlg}.querySelector('input[role="combobox"]')`;
const seg = `${dlg}.querySelector('[role="radiogroup"][aria-label="Seu edifício"]')`;
const trigger = `[...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Simular contribuição")`;
const button = (label, scope = dlg) => `[...${scope}.querySelectorAll("button, a")].find((b) => b.offsetParent !== null
  && (b.textContent.replace(/\\s+/g, " ").trim() === ${JSON.stringify(label)} || b.getAttribute("aria-label") === ${JSON.stringify(label)}))`;
/** Texto que o leitor de tela lê no erro ligado ao campo por aria-describedby (slot aria-live). */
const describedError = (field) => `(() => { const el = document.getElementById(${field}?.getAttribute("aria-describedby") ?? "");
  if (el?.getAttribute("aria-live") !== "polite") return null;
  const copy = el.cloneNode(true); copy.querySelectorAll('[aria-hidden="true"]').forEach((node) => node.remove()); return copy.textContent.trim(); })()`;

const waitFor = async (expression, label, timeout = 15_000) => {
  for (const start = Date.now(); Date.now() - start < timeout; await sleep(100)) {
    if (await evaluate(expression)) return;
  }
  const state = await evaluate(`({ title: ${title}, active: document.activeElement?.outerHTML.slice(0, 160), text: ${dlg}?.innerText.slice(0, 300) })`).catch(() => null);
  throw new Error(`tempo esgotado (${mobile ? "celular" : "desktop"}): ${label} — ${JSON.stringify(state)}`);
};
const shot = async (name) => {
  if (!SHOTS) return;
  await sleep(700); // entrada da etapa e cascata terminam
  const box = await evaluate(`(() => { const r = ${dlg}?.getBoundingClientRect(); return r && [r.x, r.y, r.width, r.height]; })()`);
  const clip = box && { x: Math.max(0, box[0] - 12), y: Math.max(0, box[1] - 12), width: box[2] + 24, height: box[3] + 24, scale: 1 };
  const { data } = await send("Page.captureScreenshot", { format: "png", ...(clip && { clip }) });
  writeFileSync(join(SHOTS, `${mobile ? "m" : "d"}-${name}.png`), Buffer.from(data, "base64"));
};
/** Toque (celular) ou clique (desktop) no centro do elemento: eventos de ponteiro reais, não `.click()`. */
async function tap(expression, label) {
  // Espera o alvo parar entre dois quadros: slot de erro e entrada de etapa ainda empurram o layout.
  const point = await evaluate(`(async () => { const el = ${expression}; if (!el) return null;
    el.scrollIntoView({ block: "nearest" });
    const frame = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 20)));
    for (let last = "", still = 0, i = 0; ; i++, await frame()) {
      const r = el.getBoundingClientRect(); const point = [r.x + r.width / 2, r.y + r.height / 2];
      still = point.join() === last ? still + 1 : 0;
      if (still === 2 || i === 50) return point;
      last = point.join();
    } })()`);
  assert.ok(point, `ausente (${mobile ? "celular" : "desktop"}): ${label}`);
  const [x, y] = point;
  if (mobile) {
    await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } else {
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
  }
}
const KEYS = { Tab: 9, Enter: 13, Escape: 27, ArrowUp: 38, ArrowDown: 40, Backspace: 8 };
async function press(key, modifiers = 0) {
  const base = { key, code: key, windowsVirtualKeyCode: KEYS[key], modifiers };
  await send("Input.dispatchKeyEvent", { type: "keyDown", ...base, ...(key === "Enter" && { text: "\r" }) });
  // Tecla segurada como gente: o Radix move o foco das setas num setTimeout e só marca se a seta ainda está descida.
  await sleep(50);
  await send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
}
/** Tecla a tecla, como o teclado: a máscara reage a cada caractere. */
async function typeText(text) {
  for (const char of text) await send("Input.insertText", { text: char });
}
const value = (field) => evaluate(`${field}.value`);
const rows = () => evaluate(`Object.fromEntries([...${dlg}.querySelectorAll("section li")].map((li) => [li.children[0].textContent, li.children[1].textContent.replace(/\\s+/g, " ")]))`);
const localBuildings = (id) => evaluate(`JSON.parse(localStorage.getItem("cidoe:prelaunch:v1:${id}:buildings") ?? "[]")`);
const reduceCheck = async (label) => {
  if (REDUCE) assert.equal(await evaluate(`getComputedStyle(${head}.closest("[id$='-view'], [id$='-stage']")).opacity`), "1", `movimento reduzido: ${label} sem fade`);
};

/** ONG da lista → etapa Valor (toque). */
async function pickFirstOng() {
  await tap(`${radios}[0]`, "1ª ONG");
  await waitFor(`${radios}[0].getAttribute("aria-checked") === "true"`, "ONG escolhida");
  // Desktop: o painel abre da direita; botão só para no lugar quando ele chega a 340px.
  if (!mobile) await waitFor(`${dlg}.querySelector('aside[aria-label="ONG escolhida"]')?.getBoundingClientRect().width === 340`, "painel aberto");
  await tap(button(mobile ? "Continuar" : "Escolher esta ONG"), "seguir com a ONG");
  await waitFor(onTitle("Quanto você quer contribuir?"), "etapa Valor");
}
/** ONG pelo perfil: Ver perfil → contribuir no perfil → perfil fecha e o modal segue no Valor com essa ONG. */
async function pickViaProfile() {
  await tap(`${radios}[0]`, "1ª ONG");
  await waitFor(`${radios}[0].getAttribute("aria-checked") === "true"`, "ONG escolhida");
  // Celular: toque só com o cartão aberto de vez (Slot ganha overflow visível no fim da animação).
  if (mobile) await waitFor(`${radios}[0].parentElement.lastElementChild.style.overflow === "visible"`, "cartão aberto");
  else await waitFor(`${dlg}.querySelector('aside[aria-label="ONG escolhida"]')?.getBoundingClientRect().width === 340`, "painel aberto");
  const name = await evaluate(`${radios}[0].getAttribute("aria-label").split(". ")[0]`);
  await tap(button("Ver perfil"), "Ver perfil");
  const profile = `[...document.querySelectorAll('[role="dialog"][data-state="open"]')].find((d) => !/contribuição/i.test(d.querySelector("h2")?.textContent ?? ""))`;
  const give = `[...(${profile}?.querySelectorAll("button") ?? [])].find((b) => b.getAttribute("aria-label")?.endsWith(${JSON.stringify(name)}))`;
  await waitFor(`${profile}?.getAnimations().length === 0 && !!${give}`, "perfil aberto por cima");
  await shot("11a-perfil");
  await tap(give, "contribuir pelo perfil");
  await waitFor(`${onTitle("Quanto você quer contribuir?")} && !${profile}`, "perfil fecha e segue para Valor");
  assert.ok(await evaluate(`${dlg}.innerText.includes(${JSON.stringify(name)})`), "Valor com a ONG do perfil");
}
async function payAndFinish(label) {
  await tap(button("Ir para o pagamento"), "Ir para o pagamento");
  await waitFor(onTitle("Pagamento de teste"), `pagamento (${label})`);
  await tap(button("Simular pagamento"), "Simular pagamento");
  await waitFor(`${title}?.startsWith("Obrigado pela") && document.activeElement === ${head}`, `concluído (${label})`);
}

async function run(isMobile) {
  mobile = isMobile;
  const A = mobile ? 5252 : 4242;
  const B = A + 1;
  api.user = A;
  await send("Emulation.clearDeviceMetricsOverride");
  await send("Emulation.setTouchEmulationEnabled", { enabled: false });
  await send("Page.navigate", { url: URL });
  await waitFor(`!!document.querySelector("canvas")`, "canvas da cena", 60_000);
  // Emular só depois do canvas: antes da navegação segurava a cena lazy.
  await send("Emulation.setDeviceMetricsOverride", mobile
    ? { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }
    : { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  if (mobile) await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await waitFor(`!document.querySelector(".ld")`, "loading inicial", 60_000);
  await waitFor(`!!${trigger}`, "botão Simular contribuição", 30_000);

  // 1 · ONG
  await tap(trigger, "Simular contribuição");
  await waitFor(onTitle("Escolha a ONG"), "abre com foco no título");
  const size = await evaluate(`[${dlg}.offsetWidth, ${dlg}.offsetHeight]`);
  assert.deepEqual(size, mobile ? [366, 760] : [920, 640], "modal de tamanho fixo");
  const progress = `(${mobile} ? [...${dlg}.querySelectorAll("nav p")].find((p) => p.offsetParent)?.textContent
    : ${dlg}.querySelector('nav li[aria-current="step"]')?.firstElementChild.lastElementChild.textContent)`;
  assert.equal(await evaluate(progress), mobile ? "Etapa 1 de 4 · ONG" : "ONG", "progresso na etapa 1");
  assert.ok(await evaluate(`${radios}.length >= 3`), "lista de ONGs");
  assert.equal(await evaluate(`${radios}.filter((r) => r.getAttribute("aria-checked") === "true").length`), 0, "nenhuma ONG marcada");
  await shot("1-ong");
  if (mobile) {
    await tap(button("Continuar"), "Continuar sem ONG");
    await waitFor(`${dlg}.querySelector('[role="alert"]')?.textContent.includes("Escolha uma ONG para continuar.")`, "erro sem ONG");
    assert.equal(await evaluate(`document.getElementById(${dlg}.querySelector('[aria-label="ONGs"]').getAttribute("aria-describedby"))?.getAttribute("role")`), "alert", "lista descrita pelo erro");
    await shot("1b-ong-erro");
    await evaluate(`${head}.focus()`);
  }
  // Teclado: título → busca → lista; setas escolhem.
  await press("Tab");
  assert.equal(await evaluate(`document.activeElement?.getAttribute("placeholder")`), "Buscar por nome ou cidade", "Tab do título vai à busca");
  await press("Tab");
  assert.ok(await evaluate(`document.activeElement === ${radios}[0]`), "Tab entra na lista pela 1ª ONG");
  await press("ArrowDown");
  await waitFor(`document.activeElement === ${radios}[1] && ${radios}[1].getAttribute("aria-checked") === "true"`, "seta ↓ escolhe a 2ª");
  if (catalog && !mobile) {
    await waitFor(`${dlg}.querySelectorAll('aside img[alt^="Foto "]').length === 2`, "painel com as 2 fotos da 2ª ONG");
    await shot("2a-duas-fotos");
  }
  await press("ArrowUp");
  await waitFor(`${radios}[0].getAttribute("aria-checked") === "true" && ${radios}.filter((r) => r.getAttribute("aria-checked") === "true").length === 1`, "seta ↑ volta à 1ª");
  if (mobile) {
    await waitFor(`!${dlg}.querySelector('[role="alert"]')`, "erro some ao escolher");
    await waitFor(`!${radios}[0].parentElement.querySelector("[inert]")`, "cartão escolhido abre os detalhes");
  } else {
    await waitFor(`!!${dlg}.querySelector('aside[aria-label="ONG escolhida"]')?.offsetWidth && !!${button("Escolher esta ONG")}`, "painel da ONG à direita");
  }
  if (catalog) {
    const chosen = mobile ? `${radios}[0].parentElement` : `${dlg}.querySelector("aside")`;
    assert.equal(await evaluate(`${chosen}.querySelectorAll('img[alt^="Foto "]').length`), 3, "fotos da ONG escolhida (até 3)");
    assert.match(await evaluate(`${radios}[0].getAttribute("aria-label")`), /Curitiba, PR/, "cidade do perfil público");
  }
  await shot("2-ong-escolhida");
  await press("Tab");
  assert.equal(await evaluate(active), "Ver perfil", "Tab da lista vai a Ver perfil");
  await press("Tab");
  assert.equal(await evaluate(active), mobile ? "Continuar" : "Escolher esta ONG", "depois ao botão de seguir");
  await press("Enter");
  if (REDUCE) assert.equal(await evaluate(title), "Quanto você quer contribuir?", "movimento reduzido: troca de etapa imediata");
  await waitFor(onTitle("Quanto você quer contribuir?"), "Enter segue para Valor com foco no título");
  await reduceCheck("Valor");

  // 2 · Valor (sem edifício: sem escolha novo/aumentar, cidade do perfil)
  assert.equal(await evaluate(`!!${seg}`), false, "sem edifício não há escolha novo/aumentar");
  assert.equal(await value(city), "São Paulo, SP", "cidade do perfil já marcada");
  await press("Tab");
  assert.ok(await evaluate(`document.activeElement === ${amount}`), "Tab do título vai ao valor");
  await press("Enter");
  await waitFor(`${amount}.getAttribute("aria-invalid") === "true"`, "valor vazio marca erro");
  assert.equal(await evaluate(describedError(amount)), "Digite o valor da contribuição.");
  assert.ok(await evaluate(`document.activeElement === ${amount}`), "foco no campo com erro");
  await shot("3-valor-erro");
  await typeText("300");
  assert.equal(await value(amount), "3,00", "máscara de centavos");
  assert.equal(await evaluate(`${amount}.getAttribute("aria-invalid")`), null, "digitar limpa o erro");
  await press("Enter");
  await waitFor(`${describedError(amount)} === "Mínimo de R$ 5,00."`, "mínimo de R$ 5");
  await evaluate(`${amount}.select()`);
  await press("Backspace");
  assert.equal(await value(amount), "", "apagar tudo esvazia");
  await typeText("25,00");
  assert.equal(await value(amount), "25,00", "digitar 25,00 dá R$ 25,00");
  await evaluate(`(() => { const data = new DataTransfer(); data.setData("text/plain", "R$ 1.234,56");
    ${amount}.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true })); })()`);
  await waitFor(`${amount}.value === "1.234,56"`, "colar R$ 1.234,56");
  await tap(button("R$ 25"), "sugestão R$ 25");
  await waitFor(`${amount}.value === "25,00"`, "sugestão preenche o campo");
  await tap(button("Limpar cidade"), "Limpar cidade");
  await waitFor(`${city}.value === ""`, "cidade limpa");
  await tap(button("Continuar"), "Continuar sem cidade");
  await waitFor(`${city}.getAttribute("aria-invalid") === "true"`, "cidade vazia marca erro no campo");
  assert.equal(await evaluate(describedError(city)), "Diga em que cidade o edifício vai ficar.");
  assert.ok(await evaluate(`document.activeElement === ${city}`), "foco na cidade com erro");
  await typeText("Curitiba");
  await waitFor(`${city}.getAttribute("aria-expanded") === "true" && !!${dlg}.querySelector('[role="listbox"][aria-label="Cidades"] [role="option"]')`, "busca de cidade aberta");
  await shot("4-cidade-aberta");
  await press("Enter");
  await waitFor(`${city}.value === "Curitiba, PR" && ${city}.getAttribute("aria-expanded") === "false"`, "Enter escolhe a cidade");
  await waitFor(`${city}.getAttribute("aria-invalid") === null`, "erro da cidade some");
  await tap(button("Continuar"), "Continuar");
  await waitFor(onTitle("Confirme sua contribuição"), "confirmação com foco no título");

  // 3 · Confirmação
  assert.deepEqual(await rows(), { Valor: "R$ 25,00", Edifício: "Novo edifício em Curitiba, PR", Pagamento: "Pix" }, "resumo da confirmação");
  assert.deepEqual(await evaluate(`[...${dlg}.querySelectorAll('a[target="_blank"]')].map((a) => a.getAttribute("href"))`), [TERMS_PATH, PRIVACY_PATH], "links legais");
  if (!mobile) assert.ok(await evaluate(`!!${button("Voltar para a etapa 2, Valor")}`), "etapas concluídas clicáveis");
  await shot("5-confirmacao");
  await tap(button("Alterar valor"), "Alterar valor");
  await waitFor(onTitle("Quanto você quer contribuir?"), "Alterar volta ao valor");
  assert.equal(await value(amount), "25,00", "valor guardado");
  await tap(button("Continuar"), "Continuar");
  await waitFor(onTitle("Confirme sua contribuição"), "de volta à confirmação");

  // 4 · Pagamento, pergunta de saída, concluído
  await tap(button("Ir para o pagamento"), "Ir para o pagamento");
  await waitFor(onTitle("Pagamento de teste"), "pagamento com foco no título");
  assert.ok(await evaluate(`!!${dlg}.querySelector('svg[role="img"][aria-label="QR code de teste"]') && ${dlg}.innerText.replace(/\\s+/g, " ").includes("R$ 25,00")`), "QR de teste e valor");
  await shot("6-pagamento");
  // Trap do modal: Tab no último botão volta ao X; Shift+Tab desfaz.
  await evaluate(`${button("Simular pagamento")}.focus()`);
  await press("Tab");
  assert.equal(await evaluate(`document.activeElement?.getAttribute("aria-label")`), "Fechar", "Tab dá a volta dentro do modal");
  await press("Tab", 8);
  assert.equal(await evaluate(active), "Simular pagamento", "Shift+Tab volta ao último");
  await evaluate(`${head}.focus()`);
  await press("Escape");
  await waitFor(`!!${ask} && ${active} === "Continuar contribuindo"`, "Esc pergunta antes de sair");
  assert.ok(await evaluate(`!!${head}.closest("[inert]")`), "fundo inerte com a pergunta aberta");
  await press("Tab");
  assert.equal(await evaluate(active), "Sair mesmo assim");
  await press("Tab");
  assert.equal(await evaluate(active), "Continuar contribuindo", "Tab preso na pergunta");
  await shot("7-sair");
  await press("Escape");
  await waitFor(`!${ask} && ${onTitle("Pagamento de teste")}`, "Esc volta ao fluxo com foco no título");
  await tap(button("Fechar"), "Fechar");
  await waitFor(`!!${ask}`, "X pergunta antes de sair");
  await tap(button("Sair mesmo assim", ask), "Sair mesmo assim");
  await waitFor(closed, "modal fechado");
  await tap(trigger, "Simular contribuição");
  await waitFor(onTitle("Pagamento de teste"), "reabre na etapa guardada");
  await tap(button("Simular pagamento"), "Simular pagamento");
  const busy = `${dlg}.querySelector('button[aria-busy="true"]')`;
  assert.ok(await evaluate(`${busy}?.disabled && ${busy}.textContent.includes("Confirmando o pagamento…")`), "CTA ocupado: aria-busy, desabilitado e texto para leitor");
  await press("Escape");
  assert.ok(await evaluate(`!!${dlg} && !${ask}`), "Esc ignorado enquanto paga");
  await shot("8-pagando");
  await waitFor(`${title} === "Obrigado pela contribuição!" && document.activeElement === ${head}`, "concluído com foco no título");
  assert.equal(await evaluate(`${dlg}.querySelector("h2").textContent`), "Contribuição concluída");
  assert.equal(await evaluate(`!!${dlg}.querySelector("nav")`), false, "concluído sem progresso");
  const done = await evaluate(`${dlg}.innerText.replace(/\\s+/g, " ")`);
  for (const text of ["R$ 25,00 (teste)", "Novo edifício em Curitiba, PR", "Seu edifício já está de pé em Curitiba, PR."]) assert.ok(done.includes(text), `concluído: ${text}`);
  const [created] = await localBuildings(A);
  assert.equal(created?.value, 25, "edifício salvo no navegador");
  assert.equal(created.city.name, "Curitiba");
  if (SHOTS) await sleep(1300); // andares sobem e faíscas
  await shot("9-concluido");
  await tap(button("Fechar"), "Fechar");
  await waitFor(closed, "Concluído fecha sem perguntar");
  await tap(trigger, "Simular contribuição");
  await waitFor(`${onTitle("Escolha a ONG")} && ${radios}.every((r) => r.getAttribute("aria-checked") === "false")`, "reabrir depois do Concluído zera");

  // 5 · 1 edifício: escolher novo/aumentar
  await pickFirstOng();
  assert.ok(await evaluate(`!!${seg} && ${seg}.querySelector('[value="grow"]').textContent.replace(/\\s+/g, " ").includes("R$ 25")`), "Aumentar o meu com o edifício");
  assert.equal(await evaluate(`${seg}.querySelectorAll('[aria-checked="true"]').length`), 0, "tipo sem escolha");
  await tap(button("Continuar"), "Continuar vazio");
  await waitFor(`${describedError(amount)} === "Digite o valor da contribuição." && ${describedError(seg)} === "Escolha uma das opções."`, "erros de valor e de tipo juntos");
  assert.ok(await evaluate(`document.activeElement === ${amount}`), "foco no 1º erro");
  await shot("10-valor-dois-erros");
  await tap(button("R$ 50"), "R$ 50");
  await tap(`${seg}.querySelector('[value="grow"]')`, "Aumentar o meu");
  await waitFor(`${seg}.querySelector('[value="grow"]').getAttribute("aria-checked") === "true" && !${describedError(seg)}`, "tipo escolhido");
  assert.equal(await evaluate(`!!${dlg}.querySelector('[aria-label="Qual edifício"]')?.offsetParent && !${dlg}.querySelector('[aria-label="Qual edifício"]').closest("[inert]")`), false, "1 edifício: sem 'Qual edifício?'");
  await tap(button("Continuar"), "Continuar");
  await waitFor(onTitle("Confirme sua contribuição"), "confirmação (aumentar)");
  assert.equal((await rows()).Edifício, "Aumentar edifício em Curitiba · PR");
  await payAndFinish("aumentar");
  assert.ok((await evaluate(`${dlg}.innerText`)).includes("Seu edifício cresceu."), "texto de aumentar");
  const grown = await localBuildings(A);
  assert.deepEqual(grown.map((b) => b.value), [75], "o mesmo edifício cresce");
  await tap(button("Fechar"), "Fechar");
  await waitFor(closed, "fechado");

  // 6 · 3 edifícios: limite
  await evaluate(`(() => { const key = "cidoe:prelaunch:v1:${A}:buildings"; const list = JSON.parse(localStorage.getItem(key));
    for (const id of [-2, -3]) list.push({ ...list[0], id, value: 10, ongIds: [list[0].ongId], shares: [[list[0].ongId, 10]] });
    localStorage.setItem(key, JSON.stringify(list)); window.dispatchEvent(new CustomEvent("cidoe:prelaunch-city", { detail: key })); })()`);
  await tap(trigger, "Simular contribuição");
  await waitFor(onTitle("Escolha a ONG"), "aberto");
  await pickViaProfile();
  await waitFor(`${seg}?.querySelector('[value="new"]').disabled && ${seg}.querySelector('[value="grow"]').getAttribute("aria-checked") === "true"`, "limite: Novo desabilitado e Aumentar marcado");
  assert.ok(await evaluate(`${dlg}.innerText.includes("Limite de 3 edifícios por conta.")`), "aviso do limite");
  await tap(button("R$ 10"), "R$ 10");
  await tap(button("Continuar"), "Continuar sem edifício");
  const which = `${dlg}.querySelector('[aria-label="Qual edifício"]')`;
  await waitFor(`${which}.getAttribute("aria-invalid") === "true" && document.activeElement === ${which}`, "Qual edifício? com erro e foco");
  assert.equal(await evaluate(describedError(which)), "Escolha o edifício.");
  await shot("11-limite");
  await press("Enter");
  await waitFor(`!!document.querySelector('[role="listbox"] [role="option"]')`, "lista de edifícios aberta pelo teclado");
  await press("Enter");
  await waitFor(`${which}.getAttribute("aria-invalid") === null && !${which}.textContent.includes("Qual edifício?")`, "edifício escolhido pelo teclado");
  // Enquanto a lista do select sai (animação), o Radix bloqueia o ponteiro no resto do modal.
  await waitFor(`!document.querySelector('[data-slot="select-content"]')`, "lista do select fechada");
  await tap(button("Fechar"), "Fechar");
  await waitFor(`!!${ask}`, "pergunta de saída");
  await tap(button("Sair mesmo assim", ask), "Sair mesmo assim");
  await waitFor(closed, "fechado no meio");

  // 7 · Trocar de conta: sair descarta o fluxo guardado; visitante entra pelo modal e segue
  await tap(`document.querySelector('button[aria-haspopup="dialog"][title="Teste"]')`, "menu da conta");
  const menu = `[...document.querySelectorAll('[role="dialog"][data-state="open"]')].at(-1)`;
  await waitFor(`!!${button("Sair", menu)}`, "menu da conta aberto");
  await tap(button("Sair", menu), "Sair");
  await waitFor(`!document.querySelector('[role="dialog"][data-state="open"]') && [...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "Entrar")`, "saiu da conta");
  await tap(trigger, "Simular contribuição");
  await waitFor(`${onTitle("Escolha a ONG")} && ${radios}.every((r) => r.getAttribute("aria-checked") === "false")`, "outra sessão não reaproveita o fluxo");
  await pickFirstOng();
  assert.equal(await evaluate(`!!${seg}`), false, "visitante sem edifício");
  assert.equal(await value(city), "", "visitante sem cidade de perfil");
  await tap(button("R$ 10"), "R$ 10");
  await tap(city, "cidade");
  await typeText("Curitiba");
  await waitFor(`${city}.getAttribute("aria-expanded") === "true"`, "busca de cidade (visitante)");
  await press("Enter");
  await tap(button("Continuar"), "Continuar");
  await waitFor(onTitle("Confirme sua contribuição"), "confirmação do visitante");
  await shot("12-visitante");
  await tap(button("Entrar para continuar"), "Entrar para continuar");
  const auth = `document.querySelector("#auth-email, #auth-code")?.closest('[role="dialog"]')`;
  // Toque só com o login parado (entrada animada): antes disso o Radix ainda não reempilhou as camadas.
  await waitFor(`${auth}?.getAnimations().length === 0`, "login por cima do modal");
  api.next = B;
  await tap(`document.querySelector("#auth-email")`, "e-mail");
  await typeText(`t${B}@cidoe.test`);
  await tap(button("Continuar com E-mail", auth), "Continuar com E-mail");
  await waitFor(`document.querySelector("#auth-code")?.value === "123456"`, "código (dev) preenchido");
  await tap(button("Continuar", auth), "Continuar (código)");
  await waitFor(`!document.querySelector("#auth-code") && !!${button("Ir para o pagamento")}`, "volta na confirmação já logado");
  assert.equal(await evaluate(title), "Confirme sua contribuição", "fluxo do visitante segue");
  assert.equal(await evaluate(`!!${ask}`), false, "login por cima não abre a pergunta de saída");
  await shot("13-depois-do-login");
  await tap(button("Fechar"), "Fechar");
  await waitFor(`!!${ask}`, "pergunta de saída");
  await tap(button("Sair mesmo assim", ask), "Sair mesmo assim");
  await waitFor(closed, "fechado");
}

await run(false);
await run(true);
assert.deepEqual(problems, [], "console sem erro");
console.log(`Contribuição na tela${REDUCE ? " (movimento reduzido)" : ""}: desktop e celular — teclado, foco, erros, valor, cidade, pergunta de saída, pagamento, 0/1/3 edifícios, Ver perfil e troca de conta OK.`);
process.exit(0);
