/**
 * Modal de contribuição (design DoacaoReal): ONG → Valor → Confirmação → Pix → Concluído.
 *
 * Mesma estrutura da beta (DoacaoSimulacao), para comparar os dois arquivos:
 * - `useContribution`: estado do fluxo, validação e navegação; aqui também a cobrança (`startCharge`), o polling
 *   do status e a retomada do Pix pendente. Roda no `ContributeDialog`, fora do `DialogContent`: fechar o modal
 *   não perde o Pix nem para o acompanhamento.
 * - Etapas: `OngStep`, `ValueStep`, `ConfirmStep`, `PayStep`, `DoneStep`. Diferem da beta: `PayStep` (Pix real),
 *   CTA da confirmação ("Gerar Pix"), `DoneStep` (comprovante) e nota do recebedor (só no Pix, `receiverName`).
 */
import { useCallback, useEffect, useEffectEvent, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { animate, motion, stagger, steps, useReducedMotion } from "motion/react";
import { RadioGroup } from "radix-ui";
import {
  createPixCharge,
  getChargeStatus,
  getPendingCharge,
  type ChargeStatus,
  type Contribution,
  type PixCharge,
} from "@/api/contributionApi";
import type { Ong } from "@/api/donationApi";
import { ApiError } from "@/api/http";
import type { City } from "@/api/location/location.types";
import { fetchOngs, type PublicOng } from "@/api/ongApi";
import type { MyDonation } from "@/components/GameMenu";
import { OngProfileDialog } from "@/components/html/OngProfileDialog";
import { CityCombobox } from "@/components/ProfileDetailsFields";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { BlockBar } from "@/components/ui/block-bar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { BlockLoader, ErrorMark, PixelBuilding, PixelCheck, PixelClose, PixelCopy, PixelTimer } from "@/components/ui/pixel-icon";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import { useAuth } from "@/hooks/useAuth";
import { formatCity, normalizeSearch } from "@/lib/citySearch";
import { copyText } from "@/lib/clipboard";
import { PRIVACY_PATH, TERMS_PATH } from "@/lib/legal";
import { ongProfile, type OngProfile } from "@/lib/ongProfile";
import { formatMoneyInput, normalizeMoneyInput } from "@/lib/moneyInput";
import { formatBRL, parseMoney } from "@/lib/unlock";
import { cn, initials } from "@/lib/utils";
import { BuildingRise, QrReveal } from "./DonationArt";

type Props = {
  open: boolean;
  /** Botão Contribuir (Tela → Botão Contribuir). Desligado, o modal e o Pix seguem montados. */
  showTrigger?: boolean;
  onOpenChange: (open: boolean) => void;
  ongs: readonly Ong[];
  /** Edifícios do usuário; sem nenhum, a escolha novo/aumentar some. */
  buildings: readonly MyDonation[];
  onRequestLogin: () => void;
  /** Pagamento confirmado pelo servidor: o edifício entra ou cresce na cidade. Chamado uma vez por cobrança. */
  onPaid: (contribution: Contribution, donationId: number) => void;
  onViewBuilding: (donationId: number) => void;
  /** Botão do fim que chama `onViewBuilding` ("Montar telão" quando veio da recompensa do time). */
  viewLabel?: string;
  /** Abrir já com esta ONG, direto no Valor (contribuir pelo perfil da ONG). Fora de `ongs` → ignora. */
  initialOngId?: number | null;
};

type Step = "ong" | "valor" | "conf" | "pay" | "ok";
type Kind = "new" | "grow";
/** Comprovante. `at` = hora em que a tela soube do pagamento (o back só devolve `donationId`). */
type Done = { donationId: number; charge: PixCharge; ongName: string; at: string; grew: boolean; sign: string };
type Draft = {
  step: Step;
  ongId: number | null;
  q: string;
  /** Máscara de centavos ("25,00"). */
  amount: string;
  kind: Kind | null;
  buildingId: string;
  /** undefined = não tocado: cidade do perfil. */
  city: City | null | undefined;
  /** Conta que fez as escolhas: outra conta (ou sair) recomeça do zero e o Pix dela some da tela; visitante que entra segue. */
  owner?: number;
  /** Pix atual: segue acompanhado com o modal fechado e nas etapas 1–3 ("Voltar ao Pix"). */
  charge?: PixCharge;
  /** O servidor disse `expired`; o relógio do cliente nunca decide. */
  expired?: boolean;
  /** Pago, mostrando "Pagamento recebido" antes do Concluído. */
  received?: Done;
  done?: Done;
};
type Errors = { ong?: boolean; amount?: string; kind?: boolean; city?: boolean; building?: boolean; pay?: string };

const FRESH: Draft = {
  step: "ong", ongId: null, q: "", amount: "", kind: null, buildingId: "", city: undefined,
  owner: undefined, charge: undefined, expired: undefined, received: undefined, done: undefined,
};
const STEPS = ["ong", "valor", "conf", "pay"] as const;
const LABELS = ["ONG", "Valor", "Confirmação", "Pagamento"];
const PRESETS = [10, 25, 50, 100];
// Só UI: o backend tem a palavra final (400 com `message` aparece no rodapé).
const MIN_VALUE = 5;
const MAX_BUILDINGS = 3;
const POLL_MS = 3_000;

const OUT = [0.22, 1, 0.36, 1] as const;
const spring = (visualDuration: number) => ({ type: "spring" as const, visualDuration, bounce: 0 });
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const headClass = "text-xl leading-[1.2] font-extrabold tracking-[-0.015em] text-balance outline-none md:text-[22px]";
const boxClass = "flex flex-col gap-3 bg-card p-3.5 md:px-[18px] md:py-4";
const scrollClass = "flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-4 pt-2 pb-5 [scrollbar-width:thin] md:gap-[18px] md:px-7 md:pt-2.5 md:pb-6";
const segClass =
  "mx-0.5 my-[3px] flex h-16 min-w-0 flex-col items-center justify-center gap-[3px] px-2.5 text-center pixel pixel-thin bg-card transition-colors enabled:hover:bg-background data-[state=checked]:bg-secondary data-[state=checked]:pixel-ink-verde data-[state=checked]:[--pixel-w:3px] disabled:cursor-not-allowed disabled:opacity-45";
const linkClass = "font-bold text-secondary-foreground underline underline-offset-2";

const describe = (b: MyDonation) => [b.place, formatBRL(b.value)].filter(Boolean).join(" · ");
/** Valor da contribuição com centavos (R$ 25,00), como no campo. */
const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function nowLabel() {
  const d = new Date();
  return `${d.toLocaleDateString("pt-BR")} às ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
}

function shake(el: Element | null | undefined) {
  if (el && !reduced()) animate(el, { x: [0, -7, 7, -5, 5, -2, 0] }, { duration: 0.38, ease: "linear" });
}

/** Itens `[data-in]` visíveis entram em cascata. */
function staggerIn(root: Element, startDelay: number) {
  const items = Array.from(root.querySelectorAll<HTMLElement>("[data-in]")).filter((el) => el.offsetParent !== null);
  if (!items.length) return;
  items.forEach((el) => (el.style.opacity = "0"));
  animate(items, { opacity: [0, 1], y: [8, 0] }, { duration: 0.32, ease: OUT, delay: stagger(0.055, { startDelay }) });
}

/** Mantém o cartão aberto inteiro à vista, rolando só a lista. */
function keepVisible(card: HTMLElement | null) {
  const box = card?.closest<HTMLElement>("[data-listbox]");
  if (!card || !box) return;
  const top = card.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
  const bottom = top + card.offsetHeight;
  if (bottom + 6 > box.scrollTop + box.clientHeight) box.scrollTop = Math.min(top - 6, bottom + 6 - box.clientHeight);
  else if (top - 6 < box.scrollTop) box.scrollTop = top - 6;
}

// ── Estado do fluxo ─────────────────────────────────────────────────────────

function useContribution({ open, ongs, buildings, onOpenChange, onRequestLogin, onPaid, onViewBuilding, initialOngId }: Props) {
  const { user, isLoading } = useAuth();
  const userId = user?.id;
  const uid = useId();
  const [saved, setSaved] = useState<Draft>(FRESH);
  const [errors, setErrors] = useState<Errors>({});
  const [paying, setPaying] = useState(false);
  /** Texto da pergunta de saída; null = fechada. */
  const [asking, setAsking] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  // Peças do palco por id (`${uid}-head` etc.): refs dentro de `f` travariam a regra de refs no render.
  const byId = (name: string) => document.getElementById(`${uid}-${name}`);
  const focusHead = () => byId("head")?.focus({ preventScroll: true });
  const moving = useRef(false);
  const entering = useRef<{ dir: number; whole: boolean } | null>(null);

  const stale = (d: Draft) => d.owner !== undefined && d.owner !== userId;
  const draft = stale(saved) ? FRESH : saved;
  const patch = (p: Partial<Draft>) => setSaved((d) => ({ ...(stale(d) ? FRESH : d), owner: userId, ...p }));
  const fix = (p: Errors) => setErrors((e) => ({ ...e, ...p }));

  // Abriu com `initialOngId` da lista: ONG escolhida, direto no Valor.
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open && initialOngId != null && ongs.some((o) => o.id === initialOngId)) patch({ ongId: initialOngId, step: "valor" });
  }

  // Perfil público (cidade, bio, fotos, números): busca ao abrir; falhou → só nome e logo, tenta de novo ao reabrir.
  const [details, setDetails] = useState<ReadonlyMap<number, PublicOng>>();
  useEffect(() => {
    if (!open || details) return;
    const controller = new AbortController();
    fetchOngs(controller.signal).then((list) => setDetails(new Map(list.map((o) => [o.id, o]))), () => {});
    return () => controller.abort();
  }, [open, details]);

  const profiles = useMemo(() => ongs.map((o) => ongProfile(o, details?.get(o.id))), [ongs, details]);
  const ong = profiles.find((o) => o.id === draft.ongId);
  // Pix e Concluído vêm da cobrança: não dependem da ONG estar no catálogo.
  const step: Step = ong || draft.step === "ok" || draft.step === "pay" ? draft.step : "ong";
  const charge = draft.charge;
  const payOng = charge && profiles.find((o) => o.id === charge.contribution.ongId);
  /** Pix no prazo e sem pagamento: polling ligado, relógio no gatilho, aviso nas etapas 1–3. */
  const pendingId = charge && !draft.expired && !draft.received ? charge.id : null;
  const value = parseMoney(draft.amount) ?? 0;
  const atLimit = buildings.length >= MAX_BUILDINGS;
  const kind: Kind | null = !buildings.length ? "new" : atLimit ? "grow" : draft.kind;
  const building = kind !== "grow" ? undefined
    : buildings.length === 1 ? buildings[0] : buildings.find((b) => String(b.id) === draft.buildingId);
  const city = draft.city === undefined ? (user?.city ?? null) : draft.city;
  const buildingLine = kind === "grow"
    ? `Aumentar edifício${building?.place ? ` em ${building.place}` : ""}`
    : `Novo edifício em ${city ? formatCity(city) : "…"}`;
  let contribution: Contribution | null = null;
  if (ong && value >= MIN_VALUE) {
    if (kind === "grow" && building) contribution = { donationId: building.id, ongId: ong.id, value };
    if (kind === "new" && city) contribution = { donationId: null, ongId: ong.id, cityId: city.id, value };
  }

  /** Troca de etapa: a tela atual sai (±16px), a nova entra; Concluído troca o palco inteiro. */
  function go(to: Step, dir: 1 | -1, p?: Partial<Draft>) {
    if (moving.current) return;
    const whole = to === "ok" || step === "ok";
    const el = byId(whole ? "stage" : "view");
    const apply = () => {
      moving.current = false;
      entering.current = { dir, whole };
      setErrors({});
      setPaying(false);
      setAsking(null);
      patch({ ...p, step: to });
    };
    if (!el || reduced()) return apply();
    moving.current = true;
    animate(el, whole ? { opacity: 0 } : { opacity: 0, x: -16 * dir }, { duration: 0.14, ease: [0.4, 0, 1, 1] }).then(apply, apply);
  }

  // Etapa nova: foco no título, entrada com deslize e cascata.
  useLayoutEffect(() => {
    const e = entering.current;
    entering.current = null;
    if (!e) return;
    document.getElementById(`${uid}-head`)?.focus({ preventScroll: true });
    const el = document.getElementById(`${uid}-${e.whole ? "stage" : "view"}`);
    if (!el || reduced()) return;
    animate(el, e.whole ? { opacity: [0, 1] } : { opacity: [0, 1], x: [16 * e.dir, 0] }, spring(0.34));
    staggerIn(el, 0.03);
    const mark = el.querySelector<HTMLElement>("[data-mark]");
    if (mark) {
      mark.style.transform = "scaleX(0)";
      animate(mark, { scaleX: [0, 1] }, { duration: 0.32, ease: steps(7), delay: 0.4 });
    }
  }, [step, uid]);

  /** Valor e edifício: marca todos os erros, foca e sacode o primeiro. */
  function checkValue() {
    const e: Errors = {
      amount: !draft.amount ? "Digite o valor da contribuição." : value < MIN_VALUE ? `Mínimo de R$ ${MIN_VALUE},00.` : undefined,
      kind: !kind || undefined,
      city: (kind === "new" && !city) || undefined,
      building: (kind === "grow" && !building) || undefined,
    };
    const bad = (["amount", "kind", "city", "building"] as const).find((key) => e[key]);
    if (!bad) return true;
    setErrors(e);
    const target = byId(bad);
    target?.focus();
    shake(target?.closest("[data-shake]") ?? target);
    return false;
  }

  // ── Pagamento: cobrança Pix (beta: simulação local).
  async function startCharge(input: Contribution) {
    if (paying || !user) return;
    const owner = user.id;
    setErrors({});
    setPaying(true);
    try {
      const next = await createPixCharge(input);
      setOffline(false);
      if (step !== "pay") return go("pay", 1, { charge: next, expired: false, owner });
      // "Gerar novo código": troca no lugar, mesma contribuição.
      flushSync(() => {
        setPaying(false);
        patch({ charge: next, expired: false, owner });
      });
      focusHead();
    } catch (error) {
      setPaying(false);
      const status = error instanceof ApiError ? error.status : 0;
      if (status === 401) onRequestLogin();
      setErrors({
        pay: status === 401 ? "Sua sessão expirou. Entre de novo."
          : (status === 400 || status === 503) && error instanceof ApiError ? error.message
          : "Não foi possível gerar o Pix. Tente de novo.",
      });
    }
  }

  /** Pago com o modal fechado (ou fechado durante "Pagamento recebido"): toast e Contribuir pronto de novo. */
  function paidClosed(d: Done) {
    setSaved(FRESH);
    toast.success("Pagamento confirmado.", {
      description: d.grew ? "Seu edifício cresceu." : "Seu edifício já está na cidade.",
      duration: 10_000,
      action: { label: "Ver edifício", onClick: () => onViewBuilding(d.donationId) },
    });
  }

  // Ignora resposta de outra cobrança e qualquer uma depois do pagamento: `onPaid` uma vez só.
  const handleStatus = useEffectEvent((chargeId: string, result: ChargeStatus) => {
    if (charge?.id !== chargeId || draft.received) return;
    if (result.status === "expired") patch({ expired: true });
    if (result.status !== "paid") return;
    const c = charge.contribution;
    const done: Done = {
      donationId: result.donationId,
      charge,
      ongName: payOng?.name ?? "a ONG",
      at: nowLabel(),
      grew: c.donationId !== null,
      sign: c.donationId === null
        ? (city?.id === c.cityId ? formatCity(city) : "")
        : (buildings.find((b) => b.id === c.donationId)?.place ?? ""),
    };
    onPaid(c, result.donationId);
    if (open) patch({ received: done });
    else paidClosed(done);
  });

  // Status ao vivo, com o modal aberto ou fechado. Aba escondida não consulta;
  // voltar do app do banco (visibilitychange) consulta na hora.
  useEffect(() => {
    if (!pendingId) return;
    const chargeId = pendingId;
    const controller = new AbortController();
    let failures = 0;
    let busy = false;
    async function check() {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const result = await getChargeStatus(chargeId, controller.signal);
        failures = 0;
        if (!controller.signal.aborted) handleStatus(chargeId, result);
      } catch {
        failures += 1;
      } finally {
        busy = false;
      }
      if (!controller.signal.aborted) setOffline(failures >= 3);
    }
    const timer = setInterval(check, POLL_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [pendingId]);

  // "Pagamento recebido" por um instante, depois o Concluído. Fechar antes cai no `paidClosed` (via `close`).
  const received = draft.received;
  const showDone = useEffectEvent((d: Done) => go("ok", 1, { done: d, received: undefined, charge: undefined, expired: undefined }));
  useEffect(() => {
    if (!received) return;
    const timer = setTimeout(() => showDone(received), reduced() ? 300 : 1100);
    return () => clearTimeout(timer);
  }, [received]);

  // Retoma o Pix pendente da conta (login, recarregar). Não abre o modal; fluxo já começado só ganha o aviso.
  const resume = useEffectEvent((pending: PixCharge) => {
    if (!userId || draft.charge || draft.done) return;
    const c = pending.contribution;
    const started = draft.ongId !== null || draft.step !== "ong";
    patch(started ? { charge: pending, expired: false, owner: userId } : {
      step: "pay", charge: pending, expired: false, owner: userId, ongId: c.ongId,
      amount: normalizeMoneyInput(String(c.value)) ?? "",
      kind: c.donationId === null ? "new" : "grow",
      buildingId: c.donationId === null ? "" : String(c.donationId),
    });
  });
  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    getPendingCharge(controller.signal).then((pending) => {
      if (pending && !controller.signal.aborted) resume(pending);
    }, () => {});
    return () => controller.abort();
  }, [userId]);

  function next() {
    if (step === "ong") {
      if (ong) go("valor", 1);
      else {
        setErrors({ ong: true });
        shake(byId("list"));
      }
    } else if (step === "valor") {
      if (checkValue()) go("conf", 1);
    } else if (step === "conf") {
      if (!user) onRequestLogin();
      // Conta trocada no meio (ex.: limite de edifícios): volta ao valor.
      else if (!contribution) go("valor", -1);
      else void startCharge(contribution);
    } else if (charge) void startCharge(charge.contribution);
  }

  function close() {
    setAsking(null);
    if (draft.received) paidClosed(draft.received);
    onOpenChange(false);
  }

  function stay() {
    const done = () => {
      flushSync(() => setAsking(null));
      focusHead();
    };
    const el = byId("ask");
    if (!el || reduced()) return done();
    animate(el, { opacity: 0 }, { duration: 0.16, ease: "easeIn" }).then(done, done);
  }

  /** X, Esc e clique fora: no meio do fluxo pergunta antes; as escolhas (e o Pix) ficam guardadas. */
  function requestClose() {
    if (draft.received) return close();
    if (asking) return stay();
    if (step === "ok" || (draft.ongId === null && step === "ong")) return close();
    const left = step === "pay" && charge && !draft.expired
      ? Math.max(1, Math.ceil((Date.parse(charge.expiresAt) - Date.now()) / 60_000))
      : 0;
    setAsking(charge && left
      ? `O Pix de ${brl(charge.contribution.value)} para ${payOng?.name ?? "a ONG"} continua valendo por mais ${left} min. Se você pagar depois, a contribuição é confirmada do mesmo jeito.`
      : "Sua contribuição ainda não foi concluída. Se sair agora, suas escolhas ficam guardadas para quando você voltar.");
  }

  return {
    open, uid, user, isLoading, draft, patch, errors, fix, paying, asking, offline, step, details, profiles, ong, value,
    buildings, atLimit, kind, city, buildingLine, pendingId, payOng, focusHead, go, next, stay, close, requestClose,
    back: () => go(step === "pay" ? "conf" : step === "conf" ? "valor" : "ong", -1),
    reset: () => setSaved(FRESH),
    again: () => go("ong", -1, FRESH),
    pickOng: (id: number) => {
      patch({ ongId: id });
      fix({ ong: undefined });
    },
    // Máscara de centavos do repo: "25,00" digitado vira R$ 25,00, nunca R$ 2.500. Teto 99.999,99.
    setAmount: (raw: string, paste = false) => {
      const next = paste ? normalizeMoneyInput(raw) : formatMoneyInput(raw);
      if (next === null || next.replace(/\D/g, "").length > 7) return;
      patch({ amount: parseMoney(next) ? next : "" });
      fix({ amount: undefined });
    },
    // Sugestão só preenche o campo; o valor pisca para mostrar a troca.
    setPreset: (preset: number) => {
      patch({ amount: `${preset},00` });
      fix({ amount: undefined });
      const input = byId("amount");
      if (input && !reduced()) animate(input, { opacity: [0.2, 1], y: [5, 0] }, { duration: 0.26, ease: OUT });
    },
    setKind: (next: Kind) => {
      patch({ kind: next });
      fix({ kind: undefined, city: undefined, building: undefined });
    },
  };
}

type F = ReturnType<typeof useContribution>;

// ── Modal ───────────────────────────────────────────────────────────────────

export function ContributeDialog(props: Props) {
  const { showTrigger = true, viewLabel = "Ver meu edifício", onViewBuilding } = props;
  const f = useContribution(props);
  const { step, uid } = f;
  const [profileId, setProfileId] = useState<number | null>(null);

  // Entrada do modal: sobe e cresce um pouco; conteúdo em cascata.
  const intro = useCallback((el: HTMLDivElement | null) => {
    if (!el || reduced()) return;
    el.style.opacity = "0";
    animate(el, { opacity: [0, 1], y: [18, 0], scale: [0.98, 1] }, spring(0.42));
    staggerIn(el, 0.16);
  }, []);

  // Pergunta de saída: véu aparece, cartão sobe.
  const askIn = useCallback((el: HTMLDivElement | null) => {
    if (!el || reduced()) return;
    animate(el, { opacity: [0, 1] }, { duration: 0.2, ease: "easeOut" });
    animate(el.firstElementChild!, { opacity: [0, 1], y: [10, 0], scale: [0.97, 1] }, spring(0.32));
  }, []);

  const { expired, received } = f.draft;
  const footError = step === "ong" ? f.errors.ong && "Escolha uma ONG para continuar."
    : step === "conf" ? f.errors.pay
    : step === "pay" ? f.errors.pay || (f.offline ? "Sem conexão. Tentando novamente…" : expired && "O código expirou.")
    : undefined;
  // No Pix, o CTA só aparece com o código expirado; antes disso o rodapé mostra o status.
  const showCta = step !== "pay" || expired;
  const cta = step === "conf" ? (f.user ? `Gerar Pix de ${brl(f.value)}` : "Entrar para continuar") : step === "pay" ? "Gerar novo código" : "Continuar";

  return (
    <Dialog open={f.open} onOpenChange={(next) => (next ? props.onOpenChange(true) : f.requestClose())}>
      {showTrigger && <DialogTrigger asChild>
        {/* Centrado sem translate: o `press` do botão usa a propriedade translate. Mobile: à esquerda, livra o chevron (right-20). */}
        <Button type="button" size="lg" className="absolute bottom-4 left-4 right-20 z-30 max-sm:text-sm max-sm:has-[>svg]:px-3 sm:inset-x-0 sm:bottom-6 sm:mx-auto sm:w-fit">
          {f.pendingId ? <PixelTimer /> : <PixelBuilding />}
          Contribuir
        </Button>
      </DialogTrigger>}
      {/* text-foreground: o body da cena pinta texto branco. Tamanho fixo: troca de etapa não mexe no modal.
          animate-none: entrada é do `intro` (motion); movimento reduzido mantém o fade padrão. */}
      <DialogContent
        ref={intro}
        aria-describedby={undefined}
        showCloseButton={false}
        className="flex h-[min(760px,calc(var(--viewport-height,100dvh)-56px))] w-[calc(100%-24px)] max-w-[420px] flex-col gap-0 overflow-hidden p-0 pb-1.5 text-foreground motion-safe:data-[state=open]:animate-none! sm:max-w-[420px] md:h-[min(640px,calc(var(--viewport-height,100dvh)-80px))] md:w-[920px] md:max-w-[calc(100%-80px)]"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          f.focusHead();
        }}
        // Fechar no Concluído zera o fluxo (depois da animação de saída, sem piscar a 1ª etapa).
        onCloseAutoFocus={() => {
          if (f.draft.step === "ok") f.reset();
        }}
      >
        <div inert={!!f.asking} className="flex min-h-0 flex-1 flex-col">
          <div className="flex h-[52px] shrink-0 items-center gap-2.5 bg-primary pr-1 pl-4 text-primary-foreground md:h-14 md:pr-2 md:pl-6">
            <DialogTitle className="min-w-0 flex-1 truncate text-base leading-normal font-extrabold tracking-[-0.01em] md:text-lg">
              {step === "ok" ? "Contribuição concluída" : "Fazer uma contribuição"}
            </DialogTitle>
            <button type="button" aria-label="Fechar" onClick={f.requestClose} className="grid size-11 shrink-0 place-items-center transition-colors hover:bg-verde-700">
              <PixelClose />
            </button>
          </div>

          {/* Concluído ocupa o palco inteiro, sem progresso. */}
          {step !== "ok" && <Progress step={step} onGo={f.paying || received ? undefined : (to) => f.go(to, -1)} />}

          {/* "Alterar contribuição" com Pix pendente: o polling continua; gerar outro substitui o código. */}
          {f.pendingId && step !== "pay" && step !== "ok" && (
            <div className="mx-4 mt-2 flex shrink-0 flex-wrap items-center gap-x-3 gap-y-0.5 bg-secondary px-3 py-2 md:mx-7">
              <p className="flex flex-1 items-center gap-2 text-[13px] font-bold"><PixelTimer className="text-primary" />Você tem um Pix pendente.</p>
              <Button type="button" variant="link" size="xs" className="h-7 px-0.5 text-[13px]" disabled={f.paying} onClick={() => f.go("pay", 1)}>
                Voltar ao Pix
              </Button>
              <p className="w-full text-xs text-muted-foreground">Ao gerar outro Pix, o código anterior será substituído.</p>
            </div>
          )}

          <div id={`${uid}-stage`} className="flex min-h-0 flex-1 flex-col">
            {step === "ok" ? (
              <DoneStep f={f} viewLabel={viewLabel} onView={(donationId) => {
                f.close();
                onViewBuilding(donationId);
              }} />
            ) : (
              <div id={`${uid}-view`} className="flex min-h-0 flex-1 flex-col">
                {step === "ong" ? <OngStep key="ong" f={f} onProfile={setProfileId} /> : (
                  <div key={step} className={scrollClass}>
                    {step === "valor" ? <ValueStep f={f} /> : step === "conf" ? <ConfirmStep f={f} /> : <PayStep key={f.draft.charge?.id} f={f} />}
                  </div>
                )}
                {/* Lista de ONGs no desktop: o painel lateral tem o próprio botão. */}
                <div className={cn("flex min-h-[68px] shrink-0 items-center gap-3 px-4 pt-2 pb-3 md:gap-4 md:px-7 md:pt-2.5 md:pb-4", step === "ong" && "md:hidden")}>
                  {step !== "ong" && (
                    <Button type="button" variant="link" className="h-11 px-0.5 text-foreground" disabled={f.paying || !!received} onClick={f.back}>
                      Voltar
                    </Button>
                  )}
                  {footError && (
                    <p id={`${uid}-foot`} role="alert" className="flex min-w-0 flex-1 items-center gap-2 text-xs leading-snug text-destructive md:justify-end md:text-right md:text-[13px]">
                      <ErrorMark className="mt-0" />
                      {footError}
                    </p>
                  )}
                  {step === "pay" && !footError && (
                    <p role="status" className={cn("ml-auto flex items-center gap-2.5 font-mono text-xs", received && "font-semibold text-secondary-foreground")}>
                      <WaitBlocks ok={!!received} />
                      {received ? "Pagamento recebido" : "Aguardando pagamento"}
                    </p>
                  )}
                  {showCta && (
                    <Button
                      type="button"
                      className={cn("ml-auto h-11 px-[22px]", f.paying && "disabled:opacity-100")}
                      disabled={f.paying || (step === "conf" && f.isLoading)}
                      aria-busy={f.paying || undefined}
                      onClick={f.next}
                    >
                      {f.paying ? <><BlockLoader />Gerando Pix…</> : cta}
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {f.asking && (
          <div id={`${uid}-ask`} ref={askIn} className="absolute inset-0 z-10 flex items-center justify-center bg-background/85 p-4">
            <div
              role="alertdialog"
              aria-modal="true"
              aria-labelledby={`${uid}-ask-h`}
              aria-describedby={`${uid}-ask-p`}
              className="flex w-full max-w-[380px] flex-col gap-2.5 pixel bevel-edge bg-card px-5 pt-5 pb-5"
              // O trap do Radix não enxerga o fundo `inert` e mira o X: Tab parava no último botão. Tab alterna os dois.
              onKeyDown={(event) => {
                if (event.key !== "Tab") return;
                event.preventDefault();
                event.stopPropagation();
                const [stayButton, leaveButton] = event.currentTarget.querySelectorAll("button");
                (document.activeElement === stayButton ? leaveButton : stayButton).focus();
              }}
            >
              <h3 id={`${uid}-ask-h`} className={headClass}>Sair da contribuição?</h3>
              <p id={`${uid}-ask-p`} className="text-[15px] leading-normal text-pretty text-muted-foreground">{f.asking}</p>
              <div className="mt-1.5 flex flex-col items-center gap-1.5">
                <Button type="button" autoFocus className="h-11 w-full" onClick={f.stay}>Continuar contribuindo</Button>
                <Button type="button" variant="link" className="h-8 px-0.5" onClick={f.close}>Sair mesmo assim</Button>
              </div>
            </div>
          </div>
        )}

        {/* "Ver perfil" da etapa ONG; contribuir pelo perfil escolhe a ONG e segue para o Valor. */}
        <OngProfileDialog
          ongId={profileId}
          initial={profileId === null ? undefined : f.details?.get(profileId)}
          onClose={() => setProfileId(null)}
          onDonate={(id) => {
            setProfileId(null);
            f.go("valor", 1, { ongId: id });
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

/** Desktop: 4 etapas com nome, concluídas clicáveis para voltar. Celular: blocos + "Etapa N de 4". */
function Progress({ step, onGo }: { step: (typeof STEPS)[number]; onGo?: (to: Step) => void }) {
  const at = STEPS.indexOf(step) + 1;
  const itemClass = "flex min-w-0 items-center gap-2.5 py-1 pr-1.5 text-left";
  return (
    <nav aria-label="Etapas da contribuição" className="shrink-0">
      <ol className="hidden grid-cols-4 px-7 pt-3.5 pb-1.5 md:grid">
        {STEPS.map((s, i) => {
          const done = at > i + 1;
          const cur = at === i + 1;
          const body = (
            <>
              <span className={cn(
                "grid size-6 shrink-0 place-items-center font-mono text-[13px] font-semibold transition-colors duration-[260ms] ease-[steps(3,end)] motion-reduce:transition-none",
                done ? "bg-verde-700 text-primary-foreground" : cur ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
              )}>
                {done ? <PixelCheck className="w-3.5" /> : i + 1}
              </span>
              <span className={cn("text-[13px] leading-tight font-bold whitespace-nowrap underline-offset-3 group-hover:underline", done || cur ? "text-foreground" : "text-muted-foreground")}>
                {LABELS[i]}
              </span>
            </>
          );
          return (
            <li key={s} aria-current={cur ? "step" : undefined} className="flex min-w-0 items-center">
              {done && onGo ? (
                <button type="button" aria-label={`Voltar para a etapa ${i + 1}, ${LABELS[i]}`} onClick={() => onGo(s)} className={cn(itemClass, "group")}>
                  {body}
                </button>
              ) : <span className={itemClass}>{body}</span>}
              {i < STEPS.length - 1 && (
                <span aria-hidden="true" className="relative mr-3 ml-1 h-[3px] flex-[1_0_16px] overflow-hidden bg-muted">
                  <span className={cn(
                    "absolute inset-0 origin-left bg-primary transition-transform delay-80 duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
                    done ? "scale-x-100" : "scale-x-0",
                  )} />
                </span>
              )}
            </li>
          );
        })}
      </ol>
      <div className="flex flex-col gap-2 px-4 pt-3 pb-1.5 md:hidden">
        <BlockBar size="sm" value={at - 1} max={STEPS.length} blocks={STEPS.length} label="Progresso da contribuição" className="gap-1 *:h-1.5" />
        <p className="text-[13px] font-extrabold">Etapa {at} de 4 · {LABELS[at - 1]}</p>
      </div>
    </nav>
  );
}

/** Espaço que abre e fecha com altura + fade; fechado não ocupa nada. Aberto, não corta (lista da cidade). */
function Slot({ open, className, children, onUpdate }: { open: boolean; className?: string; children: ReactNode; onUpdate?: () => void }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={false}
      inert={!open}
      animate={open ? { height: "auto", opacity: 1, transitionEnd: { overflow: "visible" } } : { height: 0, opacity: 0, overflow: "hidden" }}
      transition={reduce ? { duration: 0 } : spring(open ? 0.32 : 0.26)}
      onUpdate={onUpdate}
      className={cn("-mx-1 px-1", className)}
    >
      {children}
    </motion.div>
  );
}

/** Erro de campo num `Slot`: o texto fica até a saída terminar. */
function ErrorSlot({ id, text }: { id?: string; text?: string | false }) {
  const [shown, setShown] = useState(text || "");
  if (text && text !== shown) setShown(text);
  return (
    <Slot open={!!text}>
      <p id={id} aria-live="polite" className="flex items-start gap-2 pt-2 text-sm font-bold text-destructive">
        <ErrorMark />
        {shown}
      </p>
    </Slot>
  );
}

/** Logo da ONG (ou 1ª foto); sem imagem ou com falha, iniciais. Nome sempre ao lado: alt vazio. */
function Thumb({ o, className }: { o: OngProfile; className: string }) {
  return (
    <Avatar className={cn("m-0.5", className)}>
      {o.thumb && <AvatarImage src={o.thumb} alt="" draggable={false} />}
      <AvatarFallback>{initials(o.name)}</AvatarFallback>
    </Avatar>
  );
}

function Stats({ stats }: { stats: OngProfile["stats"] }) {
  if (!stats.length) return null;
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground">
      {stats.map(([n, label]) => (
        <li key={label} className="flex flex-col">
          <strong className="font-extrabold">{n}</strong>
          <span>{label}</span>
        </li>
      ))}
    </ul>
  );
}

// ── 1 · ONG ─────────────────────────────────────────────────────────────────

/** Título e busca parados; só a lista rola. Desktop: painel da ONG escolhida entra à direita. */
function OngStep({ f, onProfile }: { f: F; onProfile: (ongId: number) => void }) {
  const paneRef = useRef<HTMLElement>(null);
  const paneFx = useRef<"first" | "swap" | null>(null);
  const { ong, uid } = f;
  const ongId = f.draft.ongId;
  const q = normalizeSearch(f.draft.q);
  const list = f.profiles.filter((o) => normalizeSearch(`${o.name} ${o.city}`).includes(q));

  // 1ª escolha: painel abre da direita (a lista estreita junto); depois só troca o conteúdo.
  useLayoutEffect(() => {
    const fx = paneFx.current;
    paneFx.current = null;
    const pane = paneRef.current;
    const inner = pane?.firstElementChild as HTMLElement | null | undefined;
    if (!fx || !pane || !inner || pane.offsetParent === null || reduced()) return;
    inner.style.opacity = "0";
    if (fx === "first") {
      animate(pane, { width: [0, 340] }, spring(0.4));
      animate(inner, { opacity: [0, 1], x: [24, 0] }, { duration: 0.34, ease: OUT, delay: 0.08 });
    } else animate(inner, { opacity: [0, 1], y: [6, 0] }, { duration: 0.3, ease: OUT });
  }, [ongId]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 px-4 pt-2 md:grid md:grid-cols-[minmax(0,1fr)_auto] md:grid-rows-[auto_minmax(0,1fr)] md:gap-x-0 md:gap-y-[18px] md:pt-2.5 md:pr-0 md:pl-7">
      <div className="flex shrink-0 flex-col gap-3 md:col-start-1 md:row-start-1 md:mr-7">
        <h3 data-in id={`${f.uid}-head`} tabIndex={-1} className={headClass}>Escolha a ONG</h3>
        <Input
          data-in
          type="text"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          placeholder="Buscar por nome ou cidade"
          aria-label="Buscar ONG por nome ou cidade"
          value={f.draft.q}
          onChange={(event) => f.patch({ q: event.target.value })}
        />
      </div>
      <div data-listbox className="-mx-2 -mt-1 min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pt-1 pb-4 [scrollbar-width:thin] md:col-start-1 md:row-start-2 md:mr-5 md:-ml-2">
        {/* Grupo de rádio: setas ↑↓ andam e escolhem. */}
        <RadioGroup.Root
          id={`${uid}-list`}
          aria-label="ONGs"
          aria-describedby={f.errors.ong ? `${uid}-foot` : undefined}
          orientation="vertical"
          value={ongId === null ? "" : String(ongId)}
          onValueChange={(next) => {
            paneFx.current = ongId === null ? "first" : "swap";
            f.pickOng(Number(next));
          }}
          className="flex flex-col gap-2.5"
        >
          {list.map((o) => <OngCard key={o.id} o={o} on={o.id === ongId} err={!!f.errors.ong} onProfile={() => onProfile(o.id)} />)}
        </RadioGroup.Root>
        {!list.length && (
          <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-muted-foreground">
            {f.profiles.length ? (
              <>
                Nenhuma ONG encontrada.
                <Button type="button" variant="link" className="h-8 px-0.5" onClick={() => f.patch({ q: "" })}>Limpar busca</Button>
              </>
            ) : "Nenhuma ONG disponível."}
          </p>
        )}
      </div>
      {ong && (
        <aside ref={paneRef} aria-label="ONG escolhida" className="-mt-2.5 hidden min-h-0 w-[340px] overflow-hidden bg-card md:col-start-2 md:row-span-2 md:row-start-1 md:block">
          <div key={ong.id} className="flex h-full w-[340px] flex-col">
            <div data-in className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-7 pt-[22px] pb-2 [scrollbar-width:thin]">
              {/* 1 foto ocupa tudo; 2 lado a lado; 3 = grande + duas. */}
              {ong.photos.length > 0 && (
                <div className="m-[3px] grid aspect-[20/9] shrink-0 grid-cols-[2fr_1fr] grid-rows-2 gap-[3px] pixel bg-tinta">
                  {ong.photos.map(({ src, alt }, i) => (
                    <img key={src} src={src} alt={alt} draggable={false} className={cn("size-full min-h-0 bg-muted object-cover", (i === 0 || ong.photos.length === 2) && "row-span-2", ong.photos.length === 1 && "col-span-2")} />
                  ))}
                </div>
              )}
              <h4 className="pt-1 text-lg leading-tight font-extrabold">{ong.name}</h4>
              {ong.bio && <p className="text-[13px] leading-normal text-pretty text-muted-foreground">{ong.bio}</p>}
              <Stats stats={ong.stats} />
            </div>
            <div data-in className="flex min-h-[68px] shrink-0 items-center justify-between gap-3 px-7 pt-2.5 pb-4">
              <Button type="button" variant="link" className="h-11 px-0.5" onClick={() => onProfile(ong.id)}>Ver perfil</Button>
              <Button type="button" className="h-11 px-[22px]" onClick={f.next}>Escolher esta ONG</Button>
            </div>
          </div>
        </aside>
      )}
    </div>
  );
}

/** ONG da lista: o cartão inteiro é o rádio. Escolhida, cresce no lugar com bio inteira, fotos e números (celular). */
function OngCard({ o, on, err, onProfile }: { o: OngProfile; on: boolean; err: boolean; onProfile: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={ref}
      data-in
      className={cn(
        "relative m-0.5 flex flex-col py-2 pr-3 pl-2 pixel transition-colors",
        on ? "bg-secondary pixel-ink-verde" : "pixel-thin bg-card hover:bg-background",
        err && "[--pixel-drop:0_0_0_4px_var(--color-ambar-100)]",
      )}
    >
      <RadioGroup.Item value={String(o.id)} aria-label={[o.name, o.city, o.bio].filter(Boolean).join(". ")} className="absolute inset-0 size-full [--focus-offset:2px]" />
      <div className="pointer-events-none relative flex items-center gap-3">
        <Thumb o={o} className="size-16" />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-[15px] leading-[1.3] font-extrabold">{o.name}</span>
          {o.city && <span className="font-mono text-[11px] text-muted-foreground">{o.city}</span>}
          {o.bio && <span className={cn("line-clamp-2 text-[13px] leading-[1.4] text-muted-foreground", on && "max-md:line-clamp-none")}>{o.bio}</span>}
        </div>
        <span aria-hidden="true" className="m-0.5 grid size-5 shrink-0 place-items-center pixel pixel-thin bg-card">
          <span className={cn("size-2.5 bg-primary transition-transform duration-150 ease-[steps(2,end)] motion-reduce:transition-none", on ? "scale-100" : "scale-0")} />
        </span>
      </div>
      <Slot open={on} className="pointer-events-none relative md:hidden" onUpdate={on ? () => keepVisible(ref.current) : undefined}>
        <div className="flex flex-col gap-3 px-0.5 pt-3 pb-1">
          {o.photos.length > 0 && (
            <div className="grid grid-cols-3 gap-1">
              {o.photos.map(({ src, alt }) => (
                <img key={src} src={src} alt={alt} loading="lazy" draggable={false} className="aspect-[3/2] w-full bg-muted object-cover" />
              ))}
            </div>
          )}
          <Stats stats={o.stats} />
          {/* Slot ignora o toque (vai ao rádio); só este botão recebe. */}
          <Button type="button" variant="link" className="pointer-events-auto h-8 self-start px-0.5" onClick={onProfile}>Ver perfil</Button>
        </div>
      </Slot>
    </div>
  );
}

// ── 2 · Valor e edifício ────────────────────────────────────────────────────

function ValueStep({ f }: { f: F }) {
  const { ong, uid, errors, buildings, kind } = f;
  if (!ong) return null;
  const err = (key: keyof Errors) => (errors[key] ? `${uid}-${key}-err` : undefined);
  return (
    <>
      <h3 data-in id={`${f.uid}-head`} tabIndex={-1} className={headClass}>Quanto você quer contribuir?</h3>
      {/* A ONG escolhida, com a mesma foto da lista, para não haver dúvida. */}
      <div data-in className="flex items-center gap-3.5">
        <Thumb o={ong} className="size-16" />
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="text-sm leading-snug text-muted-foreground">
            Para <strong className="text-[15px] font-extrabold text-foreground">{ong.name}</strong>
          </p>
          {ong.city && <span className="font-mono text-xs text-muted-foreground">{ong.city}</span>}
          {ong.bio && <span className="line-clamp-2 text-[13px] leading-[1.4] text-muted-foreground">{ong.bio}</span>}
        </div>
      </div>
      <div className="flex flex-col gap-5 md:grid md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] md:items-start md:gap-9">
        <div data-in className="flex flex-col">
          <label data-shake className="field m-[3px] flex h-16 cursor-text items-center gap-2.5 px-4">
            <span aria-hidden="true" className="shrink-0 text-lg font-extrabold text-primary">R$</span>
            <input
              id={`${uid}-amount`}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              placeholder="0,00"
              aria-label="Valor da contribuição, em reais"
              aria-invalid={errors.amount ? true : undefined}
              aria-describedby={err("amount")}
              className="h-full min-w-0 flex-1 bg-transparent text-[30px] font-extrabold tracking-[-0.01em] outline-none placeholder:text-placeholder"
              value={f.draft.amount}
              onChange={(event) => f.setAmount(event.target.value)}
              onPaste={(event) => {
                event.preventDefault();
                f.setAmount(event.clipboardData.getData("text"), true);
              }}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                f.next();
              }}
            />
          </label>
          <ErrorSlot id={`${uid}-amount-err`} text={errors.amount} />
          <div role="group" aria-label="Sugestões de valor" className="flex flex-wrap gap-x-5 gap-y-1 px-0.5 pt-2.5">
            {PRESETS.map((preset) => (
              <Button key={preset} type="button" variant="link" className="h-7 px-0 text-sm" onClick={() => f.setPreset(preset)}>
                {formatBRL(preset)}
              </Button>
            ))}
          </div>
        </div>

        <section data-in aria-label="Seu edifício" className="flex flex-col">
          {buildings.length > 0 && (
            <>
              <RadioGroup.Root
                data-shake
                aria-label="Seu edifício"
                aria-describedby={err("kind")}
                value={kind ?? ""}
                onValueChange={(next) => f.setKind(next as Kind)}
                className="grid grid-cols-2 gap-2"
              >
                <RadioGroup.Item id={`${uid}-kind`} value="new" disabled={f.atLimit} className={segClass}>
                  <span className="text-sm leading-tight font-bold">Novo edifício</span>
                </RadioGroup.Item>
                <RadioGroup.Item value="grow" className={segClass}>
                  <span className="text-sm leading-tight font-bold">Aumentar o meu</span>
                  <span className="max-w-full truncate text-xs leading-tight text-muted-foreground">
                    {buildings.length === 1 ? describe(buildings[0]) : `${buildings.length} edifícios`}
                  </span>
                </RadioGroup.Item>
              </RadioGroup.Root>
              {f.atLimit && <p className="pt-2 text-[13px] text-muted-foreground">Limite de 3 edifícios por conta.</p>}
              <ErrorSlot id={`${uid}-kind-err`} text={errors.kind && "Escolha uma das opções."} />
            </>
          )}
          {/* Cidade só para edifício novo; escolha do edifício só com mais de um. */}
          <Slot open={kind === "new"}>
            <div data-shake className="pt-3 pb-1">
              <label htmlFor={`${uid}-city`} className="mb-2 block mono-label">Cidade do edifício</label>
              <CityCombobox
                id={`${uid}-city`}
                value={f.city}
                onChange={(city) => {
                  f.patch({ city });
                  f.fix({ city: undefined });
                }}
                aria-invalid={errors.city}
                aria-describedby={err("city")}
              />
              <ErrorSlot id={`${uid}-city-err`} text={errors.city && "Diga em que cidade o edifício vai ficar."} />
            </div>
          </Slot>
          <Slot open={kind === "grow" && buildings.length > 1}>
            <div data-shake className="pt-3 pb-1">
              <Select
                value={f.draft.buildingId}
                onValueChange={(buildingId) => {
                  f.patch({ buildingId });
                  f.fix({ building: undefined });
                }}
              >
                <SelectTrigger id={`${uid}-building`} aria-label="Qual edifício" aria-invalid={errors.building || undefined} aria-describedby={err("building")} className="w-full data-[size=default]:h-11">
                  <SelectValue placeholder="Qual edifício?" />
                </SelectTrigger>
                <SelectContent>
                  {buildings.map((b, index) => (
                    <SelectItem key={b.id} value={String(b.id)}>
                      Edifício {index + 1} · {formatBRL(b.value)}
                      {b.ongName && ` · ${b.ongName}`}
                      {b.place && ` · ${b.place}`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <ErrorSlot id={`${uid}-building-err`} text={errors.building && "Escolha o edifício."} />
            </div>
          </Slot>
        </section>
      </div>
    </>
  );
}

// ── 3 · Confirmação ─────────────────────────────────────────────────────────

function Change({ what, onClick, className }: { what: string; onClick: () => void; className?: string }) {
  return (
    <Button type="button" variant="link" size="xs" aria-label={`Alterar ${what}`} className={cn("h-7 shrink-0 px-0.5 text-[13px]", className)} onClick={onClick}>
      Alterar
    </Button>
  );
}

function Row({ label, value, what, onChange }: { label: string; value: string; what?: string; onChange?: () => void }) {
  return (
    <li className="flex items-start gap-3">
      <span className="w-[92px] shrink-0 pt-px text-[13px] text-muted-foreground md:w-[120px]">{label}</span>
      <strong className="min-w-0 flex-1 text-sm font-bold break-words">{value}</strong>
      {what && onChange && <Change what={what} onClick={onChange} className="-mt-1.5" />}
    </li>
  );
}

function ConfirmStep({ f }: { f: F }) {
  const { ong, uid } = f;
  if (!ong) return null;
  const toValue = () => f.go("valor", -1);
  return (
    <>
      <h3 data-in id={`${f.uid}-head`} tabIndex={-1} className={headClass}>Confirme sua contribuição</h3>
      <div className="flex flex-col gap-3.5 md:grid md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] md:items-start md:gap-[18px]">
        <section data-in aria-labelledby={`${uid}-rv-ong`} className={boxClass}>
          <div className="flex items-center justify-between gap-3">
            <h4 id={`${uid}-rv-ong`} className="text-[13px] font-extrabold">ONG que vai receber</h4>
            <Change what="ONG" onClick={() => f.go("ong", -1)} />
          </div>
          <div className="flex items-center gap-3.5">
            <Thumb o={ong} className="size-[72px] md:size-[88px]" />
            <div className="flex min-w-0 flex-col items-start gap-[5px]">
              <strong className="text-[17px] leading-tight font-extrabold">{ong.name}</strong>
              {ong.city && <span className="font-mono text-xs text-muted-foreground">{ong.city}</span>}
            </div>
          </div>
          {/* Sem nota do recebedor aqui: o nome do banco (`receiverName`) só existe depois da cobrança; aparece no Pix. */}
        </section>
        <section data-in aria-labelledby={`${uid}-rv-you`} className={boxClass}>
          <h4 id={`${uid}-rv-you`} className="text-[13px] font-extrabold">Sua contribuição</h4>
          <ul className="flex flex-col gap-3">
            <Row label="Valor" value={brl(f.value)} what="valor" onChange={toValue} />
            <Row label="Edifício" value={f.buildingLine} what="edifício" onChange={toValue} />
            <Row label="Pagamento" value="Pix" />
          </ul>
        </section>
      </div>
      <p data-in className="text-xs leading-normal text-muted-foreground">
        Ao confirmar, você concorda com os{" "}
        <a href={TERMS_PATH} target="_blank" rel="noopener" className={linkClass}>Termos de uso</a> e a{" "}
        <a href={PRIVACY_PATH} target="_blank" rel="noopener" className={linkClass}>Política de privacidade</a>.
      </p>
    </>
  );
}

// ── 4 · Pix (beta: pagamento de teste) ──────────────────────────────────────

/** Celular: copia e cola primeiro, QR atrás de um link. Desktop: QR ao lado dos passos. */
function PayStep({ f }: { f: F }) {
  const codeId = useId();
  const qrId = useId();
  const codeRef = useRef<HTMLInputElement>(null);
  const [now, setNow] = useState(Date.now);
  const [qrOpen, setQrOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2600);
    return () => clearTimeout(timer);
  }, [copied]);

  const charge = f.draft.charge;
  if (!charge) return null;
  const expired = !!f.draft.expired;
  // Em 0:00 fica 0:00 até o servidor dizer `expired`.
  const left = Math.max(0, Math.ceil((Date.parse(charge.expiresAt) - now) / 1000));
  const mm = Math.floor(left / 60);
  const ss = left % 60;
  const value = brl(charge.contribution.value);

  // Host do fallback dentro do modal (trava de foco do Radix). Falhou tudo: sobra selecionar à mão.
  const copy = async () => {
    const ok = await copyText(charge.copyPaste, codeRef.current?.parentElement ?? undefined);
    if (!ok) codeRef.current?.select();
    setCopyFailed(!ok);
    setCopied(ok);
  };

  const qr = (
    <QrReveal>
      <img src={charge.qrCodeImage} alt="QR code Pix da contribuição" className="block size-[148px] mix-blend-multiply" />
      {expired && <span className="absolute inset-0 grid place-items-center bg-background/90 font-mono text-xs font-semibold">Código expirado</span>}
    </QrReveal>
  );
  const strong = "font-bold text-foreground";
  // [desktop, celular]; sem a 2ª, vale para os dois.
  const how: [ReactNode, ReactNode?][] = [
    ["Abra o app do seu banco e entre na área Pix.", "Copie o código abaixo."],
    [
      <>Escolha <strong className={strong}>Ler QR code</strong> e aponte a câmera para o código.</>,
      <>No app do seu banco, escolha <strong className={strong}>Pix Copia e Cola</strong>.</>,
    ],
    [<>Confira o recebedor <strong className={strong}>{charge.receiverName}</strong> e o valor <strong className={strong}>{value}</strong>, e confirme.</>],
  ];

  return (
    <>
      <div data-in className="flex items-center justify-between gap-3">
        <h3 id={`${f.uid}-head`} tabIndex={-1} className={headClass}>Pague com Pix</h3>
        <span
          role="timer"
          aria-label={expired ? "Código expirado" : `O código expira em ${mm} minutos e ${ss} segundos`}
          className={cn(
            "inline-flex shrink-0 items-center gap-[7px] px-[9px] pt-1.5 pb-[7px] font-mono text-xs font-semibold whitespace-nowrap",
            expired ? "bg-tinta text-ambar" : left < 300 ? "bg-ambar-100 text-tinta" : "bg-secondary text-secondary-foreground",
          )}
        >
          <PixelTimer className="size-3.5" />
          {expired ? "Expirado" : `Expira em ${mm}:${String(ss).padStart(2, "0")}`}
        </span>
      </div>
      <div data-in className="m-[3px] flex flex-col gap-3.5 pixel bg-card p-3.5 pb-4 md:p-[18px]">
        <div className="flex flex-col gap-3.5 md:flex-row md:items-center md:gap-[22px]">
          <div className="hidden shrink-0 md:block">{qr}</div>
          <div className={cn("flex min-w-0 flex-1 flex-col gap-3.5", expired && "opacity-45")}>
            <ol className="flex flex-col gap-2.5">
              {how.map(([desktop, mobile], i) => (
                <li key={i} className="flex items-start gap-2.5 text-[13px] leading-[1.45] text-muted-foreground">
                  <span aria-hidden="true" className="grid size-[22px] shrink-0 place-items-center bg-primary font-mono text-[11px] font-semibold text-primary-foreground">{i + 1}</span>
                  {mobile ? (
                    <>
                      <span className="hidden md:inline">{desktop}</span>
                      <span className="md:hidden">{mobile}</span>
                    </>
                  ) : <span>{desktop}</span>}
                </li>
              ))}
            </ol>
            <div>
              <label htmlFor={codeId} className="mb-2 block mono-label">Pix Copia e Cola</label>
              <div className="flex flex-col gap-2.5 md:flex-row md:items-center">
                <Input
                  ref={codeRef}
                  id={codeId}
                  readOnly
                  disabled={expired}
                  value={charge.copyPaste}
                  className="m-[3px] w-auto flex-1 font-mono text-xs text-muted-foreground disabled:opacity-100 md:text-xs"
                  onFocus={(event) => event.target.select()}
                />
                <Button type="button" className="h-[46px] shrink-0 px-4 disabled:opacity-100" disabled={expired} onClick={copy}>
                  {copied ? <PixelCheck /> : <PixelCopy />}
                  {copied ? "Copiado" : "Copiar código"}
                </Button>
              </div>
              {copyFailed && <p className="pt-2 text-sm text-muted-foreground">Selecione o código e copie.</p>}
              <span role="status" className="sr-only">{copied ? "Código copiado." : ""}</span>
            </div>
          </div>
        </div>
        <div className="flex flex-col items-start gap-2 md:hidden">
          <Button type="button" variant="link" size="xs" className="h-7 px-0.5 text-[13px]" aria-expanded={qrOpen} aria-controls={qrId} onClick={() => setQrOpen(!qrOpen)}>
            {qrOpen ? "Esconder o QR code" : "Mostrar o QR code"}
          </Button>
          {/* Abrir de novo remonta o QrReveal: o QR revela outra vez. */}
          {qrOpen && <div id={qrId} className="flex w-full justify-center pt-1">{qr}</div>}
        </div>
      </div>
    </>
  );
}

/** Status do Pix no rodapé: blocos piscam em âmbar esperando; pago, enchem de verde. */
function WaitBlocks({ ok }: { ok: boolean }) {
  const reduce = useReducedMotion();
  return (
    <span aria-hidden="true" className="inline-flex gap-[3px]">
      {Array.from({ length: 5 }, (_, i) => (
        <span key={i} className="relative size-2.5 bg-papel-300">
          {ok ? (
            <motion.span className="absolute inset-0 bg-verde" initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.01, delay: i * 0.07 }} />
          ) : !reduce && (
            <motion.span
              className="absolute inset-0 bg-ambar"
              initial={{ opacity: 0 }}
              animate={{ opacity: [0, 1, 1, 0] }}
              transition={{ duration: 1.5, times: [0, 0.02, 0.42, 0.44], ease: "linear", repeat: Infinity, delay: 0.6 + i * 0.15 }}
            />
          )}
        </span>
      ))}
    </span>
  );
}

// ── 5 · Concluído ───────────────────────────────────────────────────────────

function DoneStep({ f, viewLabel, onView }: { f: F; viewLabel: string; onView: (donationId: number) => void }) {
  const [downloaded, setDownloaded] = useState(false);
  const d = f.draft.done;
  if (!d) return null;
  const value = brl(d.charge.contribution.value);
  const name = f.user?.name?.trim().split(/\s+/)[0];
  const rows: [string, string][] = [
    ["Para", d.ongName],
    ["Valor", value],
    ["Data e hora", d.at],
    ["Forma de pagamento", "Pix"],
    ["ID da transação", d.charge.id],
  ];

  // ponytail: .txt gerado no navegador; PDF/e-mail quando o back emitir comprovante.
  const download = () => {
    const text = ["Comprovante da contribuição · Cidoe", "", ...rows.map(([label, v]) => `${label}: ${v}`)].join("\n");
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `comprovante-cidoe-${d.charge.id}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url));
    setDownloaded(true);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col md:flex-row">
      <BuildingRise grew={d.grew} sign={d.sign} />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto overscroll-contain p-4 [scrollbar-width:thin] md:gap-4 md:px-8 md:pt-[26px] md:pb-5">
          <h3 id={`${f.uid}-head`} tabIndex={-1} className="text-2xl leading-[1.15] font-extrabold tracking-[-0.02em] text-balance outline-none md:text-[28px]">
            {name ? "Obrigado," : "Obrigado pela"}{" "}
            <span className="relative -mx-0.5 inline-block px-1.5 whitespace-nowrap">
              <span data-mark aria-hidden="true" className="absolute inset-x-0 top-1 bottom-0 origin-left bg-ambar" />
              <span className="relative">{name ?? "contribuição"}</span>
            </span>
            !
          </h3>
          <p data-in className="text-[15px] leading-normal text-pretty text-muted-foreground">
            Sua contribuição de {value} para {d.ongName} foi confirmada.{" "}
            {d.grew ? "O edifício cresceu." : d.sign ? `Seu edifício já está de pé em ${d.sign}.` : "Seu edifício já está de pé."}
          </p>
          <section data-in aria-labelledby={`${f.uid}-rcpt`} className={boxClass}>
            <div className="flex items-center gap-2.5">
              <span aria-hidden="true" className="grid size-[26px] shrink-0 place-items-center bg-primary text-primary-foreground"><PixelCheck className="w-3.5" /></span>
              <h4 id={`${f.uid}-rcpt`} className="text-[13px] font-extrabold">Comprovante da contribuição</h4>
            </div>
            <ul className="flex flex-col gap-[7px]">
              {rows.map(([label, v]) => (
                <li key={label} className="flex items-baseline justify-between gap-3 text-[13px] text-muted-foreground">
                  <span className="shrink-0">{label}</span>
                  <strong className="min-w-0 text-right font-bold wrap-anywhere text-foreground">{v}</strong>
                </li>
              ))}
            </ul>
          </section>
        </div>
        <div className="flex shrink-0 flex-col-reverse gap-1.5 px-4 pt-2 pb-3 md:flex-row md:items-center md:px-8 md:pt-2.5 md:pb-4">
          <div className="flex flex-wrap justify-center gap-x-4 md:flex-1 md:justify-start">
            <Button type="button" variant="link" className="h-8 px-0.5" onClick={download}>{downloaded ? "Comprovante baixado" : "Baixar comprovante"}</Button>
            <Button type="button" variant="link" className="h-8 px-0.5" onClick={f.again}>Fazer outra contribuição</Button>
          </div>
          <Button type="button" className="h-11 w-full px-[22px] md:w-auto" onClick={() => onView(d.donationId)}>{viewLabel}</Button>
        </div>
      </div>
    </div>
  );
}
