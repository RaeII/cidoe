// node scripts/check-contribution.mjs — campo monetário + fluxo do Pix (onPaid uma vez, polling fora do modal,
// formatos pay/done, troca de conta antes do pagamento, `initialOngId` abre no Valor, `ongProfile` só com dado
// do snapshot + perfil público, sem razão social/CNPJ/selo); sem servidor ou navegador.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { build } from "esbuild";
import ts from "typescript";

async function load(path) {
  const source = await readFile(new URL(path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);
}

const { formatMoneyInput, normalizeMoneyInput } = await load("../src/lib/moneyInput.ts");
const { parseMoney } = await load("../src/lib/unlock.ts");
for (const [input, expected] of [
  ["", "0,00"], ["25", "25,00"], ["25,", "25,00"], ["25.", "25,00"],
  ["25,90", "25,90"], ["25.90", "25,90"], [",50", "0,50"],
  ["1.000", "1.000,00"], ["1.234,56", "1.234,56"],
  [" R$\u00a01.234,56 ", "1.234,56"], ["1.234.567,89", "1.234.567,89"],
]) assert.equal(normalizeMoneyInput(input), expected, input);

// Cada tecla mantém a vírgula e exatamente duas casas, sem esperar pelo blur.
let amount = "0,00";
for (const [digit, expected] of [["1", "0,01"], ["2", "0,12"], ["3", "1,23"], ["4", "12,34"], ["5", "123,45"], ["6", "1.234,56"]]) {
  amount = formatMoneyInput(amount + digit);
  assert.equal(amount, expected);
  assert.match(amount, /^\d{1,3}(?:\.\d{3})*,\d{2}$/);
}
for (const expected of ["123,45", "12,34", "1,23", "0,12", "0,01", "0,00", "0,00"]) {
  amount = formatMoneyInput(amount.slice(0, -1));
  assert.equal(amount, expected, "Backspace deve preservar a máscara");
}
assert.equal(formatMoneyInput(""), "0,00", "Apagar tudo mantém a vírgula");
assert.equal(formatMoneyInput("12,34"), "12,34", "Reformatar preserva valor");
for (const input of ["abc", "-25", "+25", "1e3", "0x10", "Infinity", "9007199254740992"]) {
  assert.equal(formatMoneyInput(input), null, `Máscara: entrada inválida ${input}`);
}

for (const input of ["abc", "-25", "+25", "1e3", "0x10", "Infinity", "25,999", "25.9999", "1,2,3", "12.34,56", "12 34", "9007199254740992"]) {
  assert.equal(normalizeMoneyInput(input), null, `Entrada inválida: ${input}`);
}

// O valor enviado ao pagamento deve preservar os centavos, inclusive após o blur.
for (const [input, expected] of [["25", 25], ["R$ 1.234,56", 1234.56], ["25.90", 25.9], [",50", 0.5], ["1000000,01", 1000000.01]]) {
  const normalized = normalizeMoneyInput(input);
  assert.equal(parseMoney(normalized), expected);
  const formatted = expected.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  assert.equal(parseMoney(normalizeMoneyInput(formatted)), expected, `Formatação alterou ${input}`);
}
assert.equal(parseMoney(normalizeMoneyInput("0,00")), null);
assert.equal(parseMoney(normalizeMoneyInput("")), null);

// ── Fluxo do Pix: funções reais de `useContribution`, rodadas com estado falso.
const source = await readFile(new URL("../src/components/html/donate/ContributeDialog.tsx", import.meta.url), "utf8");
const ast = ts.createSourceFile("ContributeDialog.tsx", source, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
const fn = (name, root = ast) => root.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === name);
const hook = fn("useContribution");
const constIn = (name, root) => root.statements.find((node) =>
  ts.isVariableStatement(node) && node.declarationList.declarations.some((d) => d.name.getText(ast) === name));
const inHook = (name) => fn(name, hook.body) ?? constIn(name, hook.body);
const run = (names) => ts.transpileModule(names.map(inHook).map((node) => node.getText(ast)).join("\n"), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;

// Polling e retomada vivem no hook, que roda no componente raiz (fora do `DialogContent`): fechar não para o Pix.
const callers = (call) => ast.statements.filter((node) => ts.isFunctionDeclaration(node) && node.getText(ast).includes(`${call}(`)).map((node) => node.name.text);
assert.deepEqual(callers("getChargeStatus"), ["useContribution"], "Polling só no hook do fluxo");
assert.deepEqual(callers("getPendingCharge"), ["useContribution"], "Retomada só no hook do fluxo");
assert.ok(fn("ContributeDialog").body.statements.some((node) => ts.isVariableStatement(node) && node.getText(ast).includes("useContribution(props)")),
  "Hook chamado no topo do ContributeDialog, não dentro do conteúdo do modal");

// Formatos: Done guarda a cobrança (ID da transação); Draft guarda Pix, expirado, recebido e concluído.
const members = (name) => ast.statements.find((node) => ts.isTypeAliasDeclaration(node) && node.name.text === name).type.members.map((m) => m.name.getText(ast));
for (const key of ["donationId", "charge", "ongName", "at", "grew", "sign"]) assert.ok(members("Done").includes(key), `Done.${key}`);
for (const key of ["charge", "expired", "received", "done", "owner"]) assert.ok(members("Draft").includes(key), `Draft.${key}`);

const script = [constIn("brl", ast), ...["paidClosed", "close", "requestClose"].map(inHook)].map((node) => node.getText(ast)).join("\n")
  + `\n${inHook("handleStatus").getText(ast)}\nglobalThis.handleStatus = handleStatus;`;
const FRESH = { step: "ong" };
const charge = { id: "pix-1", contribution: { donationId: null, ongId: 2, cityId: 3, value: 25 }, copyPaste: "000201", qrCodeImage: "data:image/png;base64,", expiresAt: new Date(Date.now() + 30 * 60_000).toISOString(), receiverName: "Cidoe" };
const state = vm.createContext({
  FRESH, useEffectEvent: (handler) => handler, nowLabel: () => "02/12/2026 às 10:00", formatCity: (c) => `${c.name}, ${c.uf}`,
  city: { id: 3, name: "Sombrio", uf: "SC" }, buildings: [], payOng: { name: "ONG A" },
  asking: null, step: "pay", paid: [], toasts: [], viewed: null,
  patch(p) { state.draft = { ...state.draft, ...p }; },
  setSaved(d) { state.draft = d; },
  setAsking(text) { state.asking = text; },
  stay() { state.asking = null; },
  onPaid(c, id) { state.paid.push([c, id]); },
  onViewBuilding(id) { state.viewed = id; },
  onOpenChange(next) { state.open = next; },
  toast: { success(message, options) { state.toasts.push({ message, ...options }); } },
});
vm.runInContext(ts.transpileModule(script, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, state);
const pending = (open) => Object.assign(state, { open, draft: { step: "pay", charge, owner: 1 }, charge, paid: [], toasts: [], asking: null });

pending(false);
state.handleStatus("outra-cobranca", { status: "paid", donationId: 99 });
assert.equal(state.paid.length, 0, "Ignora confirmação de outra cobrança/sessão");
state.handleStatus("pix-1", { status: "pending" });
assert.equal(state.draft.charge, charge, "Pendente mantém o Pix");
state.handleStatus("pix-1", { status: "expired" });
assert.equal(state.draft.expired, true, "Expirado vem do servidor");

// Fechado: onPaid uma vez, Contribuir pronto de novo, toast leva ao edifício.
pending(false);
state.handleStatus("pix-1", { status: "paid", donationId: 42 });
assert.equal(state.paid.length, 1);
assert.equal(state.draft, FRESH, "Pago com modal fechado zera o fluxo");
assert.equal(state.toasts[0].message, "Pagamento confirmado.");
state.toasts[0].action.onClick();
assert.equal(state.viewed, 42, "Toast abre o edifício");

// Aberto: "Pagamento recebido" com o comprovante pronto; respostas seguintes não pagam de novo.
pending(true);
state.handleStatus("pix-1", { status: "paid", donationId: 42 });
state.handleStatus("pix-1", { status: "paid", donationId: 42 });
assert.equal(state.paid.length, 1, "onPaid uma vez só");
const done = state.draft.received;
assert.equal(done.donationId, 42);
assert.equal(done.charge.id, "pix-1", "Comprovante guarda o ID da transação");
assert.equal(done.sign, "Sombrio, SC");
assert.equal(done.grew, false);
// Fechar durante "Pagamento recebido": cai no toast, sem pergunta e sem pagar de novo.
state.requestClose();
assert.equal(state.asking, null);
assert.equal(state.open, false);
assert.equal(state.draft, FRESH);
assert.equal(state.toasts.length, 1);
assert.equal(state.paid.length, 1);

// Sair no Pix: o código continua valendo; fechar não descarta a cobrança.
pending(true);
state.requestClose();
assert.match(state.asking, /^O Pix de R\$\s25,00 para ONG A continua valendo por mais (29|30) min\. Se você pagar depois, a contribuição é confirmada do mesmo jeito\.$/);
state.close();
assert.equal(state.open, false);
assert.equal(state.draft.charge, charge, "Fechar mantém o Pix e o acompanhamento");

// Troca de conta antes do pagamento: escolhas e Pix são da conta que os fez. Cada `render` = um render do hook.
const render = (userId, saved) => {
  const hookState = vm.createContext({ FRESH, userId, saved, setSaved(update) { hookState.saved = update(hookState.saved); } });
  vm.runInContext(`${run(["stale", "draft", "patch"])}\nglobalThis.draft = draft; globalThis.patch = patch;`, hookState);
  return hookState;
};
let view = render(undefined, FRESH);
view.patch({ ongId: 2, amount: "25,00" });
view = render(7, view.saved);
assert.equal(view.draft.ongId, 2, "Visitante que entra segue com as escolhas");
view.patch({ step: "conf" });
assert.equal(view.saved.owner, 7, "Cada escolha grava a conta");
assert.equal(render(8, view.saved).draft, FRESH, "Outra conta, antes do Pix, recomeça do zero");
assert.equal(render(undefined, view.saved).draft, FRESH, "Sair descarta as escolhas da tela");
view = render(8, view.saved);
view.patch({ ongId: 3 });
assert.deepEqual({ ...view.saved }, { ...FRESH, owner: 8, ongId: 3 }, "Nova conta não herda valor nem etapa");
view = render(7, { step: "pay", charge, owner: 7 });
assert.equal(render(8, view.saved).draft.charge, undefined, "Pix pendente de outra conta some da tela (polling para)");

// Aberto pelo perfil da ONG (`initialOngId`): só na abertura escolhe a ONG e pula para o Valor; fora da lista ignora.
const openIf = hook.body.statements.find((node) => ts.isIfStatement(node) && node.getText(ast).includes("initialOngId"));
const opening = (initialOngId, saved) => {
  const ctx = vm.createContext({ open: true, wasOpen: false, initialOngId, ongs: [{ id: 7 }, { id: 8 }], saved,
    setWasOpen(value) { ctx.wasOpen = value; }, patch(p) { ctx.saved = { ...ctx.saved, ...p }; } });
  const code = ts.transpileModule(openIf.getText(ast), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInContext(code, ctx);
  vm.runInContext(code, ctx); // 2º render, ainda aberto: não repete
  return ctx;
};
assert.deepEqual({ ...opening(8, { step: "ong", ongId: null, amount: "25,00" }).saved }, { step: "valor", ongId: 8, amount: "25,00" }, "initialOngId: ONG escolhida, direto no Valor, resto fica");
assert.deepEqual({ ...opening(99, { step: "ong", ongId: null }).saved }, { step: "ong", ongId: null }, "initialOngId fora da lista: abre normal");
assert.deepEqual({ ...opening(null, { step: "conf", ongId: 7 }).saved }, { step: "conf", ongId: 7 }, "Sem initialOngId: retoma onde parou");

// Dados da ONG: snapshot + perfil público (`GET /ong`); nada inventado, sem razão social, CNPJ nem selo.
const profile = await build({
  stdin: { contents: "export { ongProfile } from './src/lib/ongProfile';", resolveDir: process.cwd(), loader: "ts" },
  bundle: true, format: "cjs", platform: "node", write: false, tsconfig: "tsconfig.app.json",
});
const ongModule = { exports: {} };
new Function("module", "exports", profile.outputFiles[0].text)(ongModule, ongModule.exports);
const { ongProfile } = ongModule.exports;
const bare = ongProfile({ id: 1, name: "Abrigo Quatro Patas", profile_image: null });
assert.deepEqual([bare.city, bare.bio, bare.thumb, bare.photos, bare.stats], ["", "", null, [], []], "Sem perfil público: só nome, nada inventado");
for (const key of ["legal", "cnpj", "verified"]) assert.equal(key in bare, false, `ongProfile sem ${key}`);
const api = { id: 1, name: "Abrigo Quatro Patas", profile_image: null, bio: "Resgata cães.", city: { id: 1, name: "Curitiba", uf: "PR" },
  rescued_animals: 1200, founded_year: 2011, instagram_url: null, facebook_url: null, tiktok_url: null, received: 0,
  images: [1, 2, 3, 4].map((number) => ({ number, url: `/ong/1/foto/${number}` })) };
const full = ongProfile({ id: 1, name: "Abrigo Quatro Patas", profile_image: null }, api);
assert.equal(full.city, "Curitiba, PR");
assert.equal(full.bio, "Resgata cães.");
assert.equal(full.thumb, "/ong/1/foto/1", "Sem logo: 1ª foto");
assert.deepEqual(full.photos.map((p) => p.alt), ["Foto 1 de Abrigo Quatro Patas", "Foto 2 de Abrigo Quatro Patas", "Foto 3 de Abrigo Quatro Patas"], "Até 3 fotos");
assert.deepEqual(full.stats.map(([, label]) => label), ["animais resgatados"], "Recebidos 0 some");
assert.deepEqual(ongProfile({ id: 1, name: "A", profile_image: null }, { ...api, rescued_animals: null, received: 50 }).stats.map(([, label]) => label), ["recebidos pelo Cidoe"], "Resgatados nulo some");

// Copy: sem teste/simulação, sem "Doar/doação/Construir/prédio", sem e-mail de comprovante que o back não manda.
const copy = [];
(function walk(node) {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateLiteralToken(node) || ts.isJsxText(node)) copy.push(node.text);
  ts.forEachChild(node, walk);
})(ast);
for (const text of copy) assert.doesNotMatch(text, /\b(doar|doaç|constru|prédio|simula|teste|enviamos)/i, `Copy: ${text}`);
assert.doesNotMatch(source, /BuildingProfileForm|BuildingCustomizer|Voltar à edição|\.bank\b/);
console.log("Contribuição: centavos/máscara OK; Pix acompanhado fora do modal, onPaid uma vez (aberto, fechado e fechando no recebido), troca de conta antes do Pix, formatos, initialOngId e dados da ONG (snapshot + perfil público, nada inventado).");
