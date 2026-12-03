// node scripts/check-contribution.mjs — campo monetário + fluxo do `useContribution` (ContributeDialog.tsx)
// rodando de verdade numa vm com hooks simulados; sem servidor ou navegador.
// Confere: máscara/colagem/mínimo, simulateContribution → onPaid uma vez (clique duplo e Esc no pagamento
// não repetem), falha local não conclui, fechar no meio guarda, fechar no Concluído zera, outra conta (ou
// sair) descarta o fluxo e visitante que entra segue, 1 e 3 edifícios, `initialOngId` (abre no Valor; fora da
// lista ignora), copy sem "Doar/doação/Construir/prédio" e links TERMS_PATH/PRIVACY_PATH.
// Tela real (teclado, foco, viewports): check-contribute-ui.mjs.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import vm from "node:vm";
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


// --- Fluxo real do modal: `useContribution` numa vm, hooks e módulos de tela simulados ---
const source = await readFile(new URL("../src/components/html/donate/ContributeDialog.tsx", import.meta.url), "utf8");
const { formatCity } = await load("../src/lib/citySearch.ts");
const legal = await load("../src/lib/legal.ts");
const jsx = createRequire(import.meta.url)("react/jsx-runtime");
const slots = [];
let cursor = 0;
const timers = [];
const log = [];
let auth = { user: null, isLoading: false };
let buildings = [];
let simulate = () => -1;
const name = (key) => key;
const modules = {
  react: {
    useState(initial) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = initial;
      return [slots[index], (value) => { slots[index] = typeof value === "function" ? value(slots[index]) : value; }];
    },
    useRef(initial) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = { current: initial };
      return slots[index];
    },
    useMemo: (fn) => fn(),
    useCallback: (fn) => fn,
    useEffect: () => {},
    useLayoutEffect: () => {},
    useId: () => "u",
  },
  "react/jsx-runtime": jsx,
  "react-dom": { flushSync: (fn) => fn() },
  "motion/react": { animate: () => Promise.resolve(), motion: { div: "motion.div", span: "motion.span" }, stagger: () => 0, steps: () => "linear", useReducedMotion: () => true },
  "radix-ui": { RadioGroup: { Root: "RadioGroup.Root", Item: "RadioGroup.Item" } },
  "@/api/ongApi": { fetchOngs: async () => [] },
  "@/components/html/OngProfileDialog": { OngProfileDialog: "OngProfileDialog" },
  "@/components/ProfileDetailsFields": { CityCombobox: "CityCombobox" },
  "@/components/ui/avatar": { Avatar: "Avatar", AvatarFallback: "AvatarFallback", AvatarImage: "AvatarImage" },
  "@/components/ui/block-bar": { BlockBar: "BlockBar" },
  "@/components/ui/button": { Button: "Button" },
  "@/components/ui/dialog": Object.fromEntries(["Dialog", "DialogContent", "DialogTitle", "DialogTrigger"].map((key) => [key, name(key)])),
  "@/components/ui/input": { Input: "Input" },
  "@/components/ui/pixel-icon": Object.fromEntries(["ErrorMark", "PixelBuilding", "PixelCheck", "PixelClose"].map((key) => [key, key])),
  "@/components/ui/select": Object.fromEntries(["Select", "SelectContent", "SelectItem", "SelectTrigger", "SelectValue"].map((key) => [key, key])),
  "@/hooks/useAuth": { useAuth: () => auth },
  "@/lib/citySearch": { formatCity, normalizeSearch: (text) => text.toLowerCase() },
  "@/lib/legal": legal,
  "@/lib/ongProfile": { ongProfile: (ong) => ({ ...ong, city: "Curitiba, PR", bio: "", thumb: null, photos: [], stats: [], bank: ong.name.toUpperCase() }) },
  "@/lib/prelaunchCity": { simulateContribution: (...args) => { log.push("simulate"); return simulate(...args); } },
  "@/lib/moneyInput": { formatMoneyInput, normalizeMoneyInput },
  "@/lib/unlock": { formatBRL: (value) => `R$ ${value}`, parseMoney },
  "@/lib/utils": { cn: (...names) => names.filter(Boolean).join(" "), initials: (name) => name.slice(0, 2) },
  "./DonationArt": { BuildingRise: "BuildingRise", SimQr: "SimQr" },
};
const dialog = { exports: {}, Error, matchMedia: () => ({ matches: true }), document: { getElementById: () => null },
  window: { setTimeout: (fn) => timers.push(fn) },
  require: (key) => { assert.ok(key in modules, `Import não previsto: ${key}`); return modules[key]; } };
vm.runInNewContext(ts.transpileModule(source, {
  compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, dialog);

const SP = { id: 3550308, name: "São Paulo", uf: "SP" };
const ONGS = [{ id: 7, name: "Abrigo", profile_image: null }, { id: 8, name: "Gatil", profile_image: null }];
let extra = {};
const props = () => ({
  open: true, ongs: ONGS, buildings,
  onOpenChange: (open) => log.push(`open:${open}`),
  onRequestLogin: () => log.push("login"),
  onPaid: (contribution, donationId) => log.push(["paid", contribution, donationId]),
  onViewBuilding: () => {},
  ...extra,
});
/** Uma "renderização": hooks na mesma ordem, closures novas. */
const render = () => { cursor = 0; return dialog.useContribution(props()); };
const act = (fn) => { fn(render()); return render(); };
/** Digita tecla a tecla como o input: valor atual + caractere. */
const typeAmount = (text) => { for (const char of text) act((f) => f.setAmount(f.draft.amount + char)); return render(); };
const flush = () => { while (timers.length) timers.shift()(); return render(); };
const paid = () => log.filter((entry) => entry[0] === "paid");
function find(node, test) {
  if (Array.isArray(node)) return node.flatMap((child) => find(child, test));
  if (!node || typeof node !== "object" || !("props" in node)) return [];
  return [...(test(node) ? [node] : []), ...find(node.props.children, test)];
}
/** Do zero até a etapa pedida, com ONG 7, R$ 25 e cidade do perfil. */
function reach(step) {
  act((f) => f.reset());
  act((f) => f.pickOng(7));
  let f = act((f) => f.next());
  if (step === "valor") return f;
  f = typeAmount("2500");
  if (f.kind === null) f = act((f) => f.setKind("new"));
  if (!f.city) f = act((f) => f.patch({ city: SP }));
  f = act((f) => f.next());
  if (step === "conf") return f;
  return act((f) => f.next());
}

// Conta logada, sem edifício: só "Novo edifício", cidade do perfil.
auth = { user: { id: 1, city: SP }, isLoading: false };
let f = act((f) => f.next());
assert.equal(f.step, "ong");
assert.equal(f.errors.ong, true, "Continuar sem ONG marca o erro");
f = reach("valor");
assert.equal(f.step, "valor");
assert.equal(f.kind, "new", "Sem edifício: novo, sem escolha");
assert.equal(f.city, SP, "Cidade do perfil vem marcada");
f = act((f) => f.next());
assert.equal(f.errors.amount, "Digite o valor da contribuição.");
f = typeAmount("25,00");
assert.equal(f.draft.amount, "25,00", "Digitar 25,00 dá R$ 25,00, nunca R$ 2.500");
assert.equal(f.value, 25);
assert.equal(f.errors.amount, undefined, "Digitar limpa o erro");
f = act((f) => f.setAmount("R$ 1.234,56", true));
assert.equal(f.draft.amount, "1.234,56", "Colar R$ 1.234,56");
assert.equal(f.value, 1234.56);
f = act((f) => f.setAmount("99.999,99", true));
f = act((f) => f.setAmount(`${f.draft.amount}9`));
assert.equal(f.draft.amount, "99.999,99", "Teto de 7 dígitos");
f = act((f) => f.setAmount("abc"));
assert.equal(f.draft.amount, "99.999,99", "Letra não entra");
f = act((f) => f.setAmount(""));
f = typeAmount("499");
f = act((f) => f.next());
assert.equal(f.errors.amount, "Mínimo de R$ 5,00.");
assert.equal(f.step, "valor");
f = act((f) => f.setPreset(25));
assert.equal(f.draft.amount, "25,00", "Sugestão preenche o campo");
f = act((f) => f.patch({ city: null }));
f = act((f) => f.next());
assert.equal(f.errors.city, true, "Edifício novo sem cidade");
f = act((f) => f.patch({ city: SP }));
f = act((f) => f.next());
assert.equal(f.step, "conf");
assert.equal(f.buildingLine, "Novo edifício em São Paulo, SP");

// Fechar no meio pergunta e guarda; Concluído fecha direto e zera.
f = act((f) => f.requestClose());
assert.equal(f.asking, true, "Fechar no meio pergunta antes");
assert.equal(log.includes("open:false"), false);
f = act((f) => f.requestClose());
assert.equal(f.asking, false, "Esc na pergunta volta ao fluxo");
f = act((f) => f.requestClose());
f = act((f) => f.close());
assert.equal(log.pop(), "open:false");
assert.equal(f.step, "conf", "Fechar no meio guarda as escolhas");

// Pagamento: simulateContribution e depois onPaid, uma vez só.
f = act((f) => f.next());
assert.equal(f.step, "pay");
log.length = 0;
simulate = (userId, contribution, city) => {
  assert.equal(userId, 1);
  assert.deepEqual({ ...contribution }, { donationId: null, ongId: 7, cityId: SP.id, value: 25 });
  assert.equal(city, SP);
  return -1;
};
f = act((f) => f.next());
assert.equal(f.paying, true);
f = act((f) => f.next());
f = act((f) => f.requestClose());
assert.equal(f.asking, false, "Pagando: Esc/X não perguntam nem fecham");
assert.equal(timers.length, 1, "Clique duplo não paga duas vezes");
f = flush();
assert.deepEqual(log.map((entry) => (Array.isArray(entry) ? entry[0] : entry)), ["simulate", "paid"], "simulateContribution antes de onPaid, uma vez");
assert.equal(paid()[0][2], -1);
assert.equal(f.step, "ok");
assert.equal(f.draft.done.value, 25);
assert.equal(f.draft.done.grew, false);
f = act((f) => f.requestClose());
assert.equal(f.asking, false, "Concluído fecha sem perguntar");
assert.equal(log.pop(), "open:false");
cursor = 0;
const content = find(dialog.ContributeDialog(props()), (node) => node.type === "DialogContent")[0];
content.props.onCloseAutoFocus();
f = render();
assert.equal(f.step, "ong", "Fechar no Concluído zera");
assert.equal(f.draft.ongId, null);

// Falha ao salvar no navegador não conclui.
log.length = 0;
f = reach("pay");
simulate = () => { throw new Error("Armazenamento cheio"); };
f = act((f) => f.next());
f = flush();
assert.equal(f.step, "pay", "Falha local não conclui");
assert.equal(f.errors.pay, "Armazenamento cheio");
assert.equal(f.paying, false);
assert.equal(paid().length, 0, "Falha não chama onPaid");

// Outra conta ou sair descarta o fluxo; visitante que entra segue.
f = reach("conf");
auth = { user: { id: 2, city: null }, isLoading: false };
f = render();
assert.equal(f.step, "ong", "Outra conta recomeça");
assert.equal(f.draft.ongId, null);
assert.equal(f.draft.amount, "");
auth = { user: { id: 1, city: SP }, isLoading: false };
f = reach("valor");
auth = { user: null, isLoading: false };
f = render();
assert.equal(f.draft.ongId, null, "Sair da conta descarta o fluxo");
f = reach("conf");
assert.equal(f.step, "conf");
log.length = 0;
f = act((f) => f.next());
assert.deepEqual(log, ["login"], "Visitante na confirmação: Entrar para continuar");
auth = { user: { id: 3, city: null }, isLoading: false };
f = render();
assert.equal(f.step, "conf", "Visitante que entra segue o fluxo");
f = act((f) => f.next());
assert.equal(f.step, "pay");

// 1 edifício: escolha novo/aumentar obrigatória; aumentar não pede qual.
auth = { user: { id: 1, city: SP }, isLoading: false };
buildings = [{ id: -1, value: 25, ongName: "Abrigo", place: "São Paulo · SP" }];
f = reach("valor");
assert.equal(f.kind, null);
f = act((f) => f.next());
assert.equal(f.errors.amount, "Digite o valor da contribuição.");
assert.equal(f.errors.kind, true, "Marca todos os erros de uma vez");
f = typeAmount("1000");
f = act((f) => f.setKind("grow"));
f = act((f) => f.next());
assert.equal(f.step, "conf");
assert.equal(f.buildingLine, "Aumentar edifício em São Paulo · SP");

// 3 edifícios: Novo fica de fora, aumentar exige qual.
buildings = [-1, -2, -3].map((id) => ({ id, value: 10, ongName: "Abrigo", place: "São Paulo · SP" }));
f = reach("valor");
assert.equal(f.atLimit, true);
assert.equal(f.kind, "grow", "No limite só aumentar");
f = typeAmount("1000");
f = act((f) => f.next());
assert.equal(f.errors.building, true, "Qual edifício?");
f = act((f) => f.patch({ buildingId: "-2" }));
f = act((f) => f.next());
assert.equal(f.step, "conf");
f = act((f) => f.next());
log.length = 0;
simulate = (_userId, contribution) => { assert.equal(contribution.donationId, -2); return -2; };
f = act((f) => f.next());
f = flush();
assert.equal(paid().length, 1);
assert.equal(f.draft.done.grew, true);

// Aberto pelo perfil com `initialOngId`: ONG escolhida, direto no Valor; ONG fora da lista começa normal.
for (const [initialOngId, step] of [[8, "valor"], [99, "ong"]]) {
  act((f) => f.reset());
  extra = { open: false };
  render();
  extra = { open: true, initialOngId };
  render();
  f = render();
  assert.equal(f.step, step, `initialOngId ${initialOngId}`);
  assert.equal(f.draft.ongId, step === "valor" ? initialOngId : null);
}
extra = {};

// Copy e links: nenhuma palavra proibida no texto da tela (literais e JSX, sem comentários).
const uiText = [];
for (const path of ["../src/components/html/donate/ContributeDialog.tsx", "../src/components/html/donate/DonationArt.tsx", "../src/lib/ongProfile.ts"]) {
  const text = await readFile(new URL(path, import.meta.url), "utf8");
  const visit = (node) => {
    if (ts.isJsxText(node) || ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateLiteralToken(node) || ts.isTemplateHead(node)) uiText.push(node.text);
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(path, text, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX));
}
const banned = uiText.filter((text) => /\b(doar|doaç|doador|constru[iíçc]|pr[ée]dio)/iu.test(text));
assert.deepEqual(banned, [], "Copy: usar contribuir/erguer/edifício");
assert.match(source, /href=\{TERMS_PATH\}/, "Link dos Termos usa TERMS_PATH");
assert.match(source, /href=\{PRIVACY_PATH\}/, "Link da Política usa PRIVACY_PATH");
assert.match(source, /import \{ PRIVACY_PATH, TERMS_PATH \} from "@\/lib\/legal"/);
assert.doesNotMatch(source, /createPixCharge|getChargeStatus|getPendingCharge|PixPayment/, "Beta: sem Pix real");
assert.doesNotMatch(source, /BuildingProfileForm|BuildingCustomizer/);
console.log("Contribuição: máscara/colagem/mínimo, pagamento único, falha local, fechar/zerar, troca de conta, 1 e 3 edifícios, initialOngId, copy e links OK.");
