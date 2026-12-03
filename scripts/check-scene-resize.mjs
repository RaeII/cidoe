// node scripts/check-scene-resize.mjs — canvas da cidade acompanha o tamanho da janela.
//
// Objetivo: janela cresce/encolhe (arrastar borda, maximizar, sair de tela cheia, voltar de outra aba)
// e o canvas tem que continuar do tamanho de #city-scene. Bug antigo: canvas lia o tamanho no
// `window.resize`, antes do `visualViewport.resize` atualizar `--viewport-height` → ao crescer, ficava
// com a altura anterior e sobrava faixa de papel embaixo.
//
// Precisa: dev server (http://localhost:5173) + API (:3000) no ar e Google Chrome instalado.
// Variáveis: URL e CHROME trocam endereço/binário.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const URL = process.env.URL ?? "http://localhost:5173/";
const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const port = 9400 + Math.floor(Math.random() * 400);
const profileDir = mkdtempSync(join(tmpdir(), "cidoe-resize-"));
const chrome = spawn(CHROME, [
  "--headless=new", "--use-angle=metal", "--enable-gpu", `--remote-debugging-port=${port}`,
  `--user-data-dir=${profileDir}`, "--window-size=1440,700", "--no-first-run", "about:blank",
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
ws.onmessage = (message) => {
  const data = JSON.parse(message.data);
  if (data.id && waiting.has(data.id)) { waiting.get(data.id)(data); waiting.delete(data.id); }
};
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++seq;
  waiting.set(id, (data) => (data.error ? reject(new Error(`${method}: ${data.error.message}`)) : resolve(data.result)));
  ws.send(JSON.stringify({ id, method, params }));
});
const evaluate = async (expression) => (await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })).result.value;

await send("Page.navigate", { url: URL });
for (let i = 0; i < 150 && !(await evaluate(`!!document.querySelector("#city-scene canvas")`)); i++) await sleep(200);
assert.ok(await evaluate(`!!document.querySelector("#city-scene canvas")`), "canvas da cidade não montou");
await sleep(1000);

const { windowId } = await send("Browser.getWindowForTarget");
const sizes = { scene: `document.querySelector("#city-scene").getBoundingClientRect()`, canvas: `document.querySelector("#city-scene canvas").getBoundingClientRect()` };
for (const [width, height] of [[1440, 1000], [1440, 600], [1600, 1050], [1200, 800]]) {
  await send("Browser.setWindowBounds", { windowId, bounds: { width, height } });
  await sleep(600);
  const [scene, canvas, inner] = await evaluate(`[${sizes.scene}, ${sizes.canvas}, innerHeight].map((r) => typeof r === "number" ? r : [r.width, r.height])`);
  console.log(`janela ${width}×${height}: innerHeight ${inner}, cena ${scene.join("×")}, canvas ${canvas.join("×")}`);
  assert.equal(scene[1], inner, "cena não ocupa a altura da janela");
  assert.deepEqual(canvas, scene, "canvas diferente da cena: sobra faixa de papel");
}
console.log("ok: canvas acompanha a janela");
process.exit(0);
