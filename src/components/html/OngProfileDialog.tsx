/**
 * Perfil público da ONG (design PerfilONG). Modal de tamanho fixo: só o corpo rola; carregando, erro e
 * indisponível trocam com fade no mesmo espaço. Quem abre decide o que "Doar" faz.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { animate, stagger } from "motion/react";
import { ApiError } from "@/api/http";
import { fetchOng, type PublicOng } from "@/api/ongApi";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Photo } from "@/components/ui/photo";
import { ErrorMark } from "@/components/ui/pixel-icon";
import { Skeleton } from "@/components/ui/skeleton";
import { useIsMobile } from "@/hooks/use-mobile";
import { formatBRL } from "@/lib/unlock";
import { cn, initials } from "@/lib/utils";

type Props = {
  /** null = fechado. */
  ongId: number | null;
  /** Já carregado (lista do Contribuir): mostra na hora, sem buscar. */
  initial?: PublicOng;
  onClose: () => void;
  onDonate: (ongId: number) => void;
};

type Result = { id: number; ong?: PublicOng; failed?: "off" | "error" };
type View = "profile" | "loading" | "error" | "off";

const OUT = [0.22, 1, 0.36, 1] as const;
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const SOCIAL = [["Instagram", "instagram_url"], ["Facebook", "facebook_url"], ["TikTok", "tiktok_url"]] as const;
const msgClass = "flex flex-1 flex-col items-center justify-center gap-1 px-5 py-6 text-center";
// No DialogTitle, não no filho do asChild: o Slot só concatena classes e o text-[26px] do DS vencia.
const msgTitleClass = "inline-flex items-center gap-2 text-[15px] leading-[1.4] font-bold tracking-normal";

/** Itens `[data-in]` visíveis entram em cascata. */
function staggerIn(root: Element, startDelay: number) {
  const items = Array.from(root.querySelectorAll<HTMLElement>("[data-in]")).filter((el) => el.offsetParent !== null);
  if (!items.length) return;
  items.forEach((el) => (el.style.opacity = "0"));
  animate(items, { opacity: [0, 1], y: [8, 0] }, { duration: 0.32, ease: OUT, delay: stagger(0.06, { startDelay }) });
}

/** Troca de estado: o atual some em fade antes do novo entrar. */
function fadeOut(el: HTMLElement | null, then: () => void) {
  if (!el || reduced()) return then();
  animate(el, { opacity: 0 }, { duration: 0.14, ease: [0.4, 0, 1, 1] }).then(then, then);
}

export function OngProfileDialog({ ongId, initial, onClose, onDonate }: Props) {
  // Última ONG aberta: o conteúdo segue na tela durante a animação de saída.
  const [last, setLast] = useState(ongId);
  if (ongId !== null && ongId !== last) setLast(ongId);
  const id = ongId ?? last;
  const [result, setResult] = useState<Result>();
  const [attempt, setAttempt] = useState(0);
  const viewRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const entering = useRef(false);
  const opener = useRef<HTMLElement | null>(null);
  const hasInitial = initial?.id === ongId;

  const mine = result?.id === id ? result : undefined;
  const ong = mine?.ong ?? (initial?.id === id ? initial : undefined);
  const view: View = mine?.failed === "off" ? "off" : ong ? "profile" : mine?.failed ? "error" : "loading";
  const onCover = !!ong?.images.length || view === "loading";

  useEffect(() => {
    if (ongId === null || hasInitial) return;
    const controller = new AbortController();
    const settle = (next: Result) => {
      if (controller.signal.aborted) return;
      const el = viewRef.current;
      fadeOut(el, () => {
        // Abortou no meio do fade (lista do Contribuir chegou com `initial`, ou fechou): o perfil já está na tela,
        // só volta a opacidade — senão o miolo ficava invisível. Pelo motion: o valor dele reescreve o estilo.
        if (controller.signal.aborted) {
          if (el) animate(el, { opacity: 1 }, { duration: 0.14, ease: OUT });
          return;
        }
        entering.current = true;
        setResult(next);
      });
    };
    fetchOng(ongId, controller.signal).then(
      (data) => settle({ id: ongId, ong: data }),
      (error) => settle({ id: ongId, failed: error instanceof ApiError && error.status === 404 ? "off" : "error" }),
    );
    return () => controller.abort();
  }, [ongId, hasInitial, attempt]);

  // Estado novo: corpo volta ao topo, itens em cascata.
  useLayoutEffect(() => {
    if (!entering.current) return;
    entering.current = false;
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
    const el = viewRef.current;
    if (!el) return;
    // Pelo motion, não pelo style: o valor do fadeOut (0) ainda seria pintado no frame seguinte e o miolo sumia.
    animate(el, { opacity: 1 }, { duration: 0 });
    if (!reduced()) staggerIn(el, 0);
  }, [view]);

  // Entrada: sobe em mola; conteúdo em cascata.
  const intro = useCallback((el: HTMLDivElement | null) => {
    if (!el || reduced()) return;
    el.style.opacity = "0";
    animate(el, { opacity: [0, 1], y: [16, 0] }, { type: "spring", visualDuration: 0.4, bounce: 0 });
    staggerIn(el, 0.12);
  }, []);

  const retry = () =>
    fadeOut(viewRef.current, () => {
      entering.current = true;
      setResult(undefined);
      setAttempt((n) => n + 1);
    });

  return (
    <Dialog open={ongId !== null} onOpenChange={(open) => !open && onClose()}>
      {/* text-foreground: o body da cena pinta texto branco. Tamanho fixo: troca de estado não mexe no modal.
          Entrada é do `intro` (motion); movimento reduzido abre e fecha sem animação. outline-none!: o modal recebe o
          foco ao abrir e o :focus-visible global (fora de layer) contornava o modal inteiro ao abrir pelo teclado. */}
      <DialogContent
        ref={intro}
        aria-describedby={undefined}
        aria-busy={view === "loading"}
        showCloseButton={false}
        className="flex h-[min(640px,calc(var(--viewport-height,100dvh)-48px))] w-[calc(100%-24px)] max-w-[400px] flex-col gap-0 overflow-hidden p-0 pb-1.5 text-foreground outline-none! motion-safe:data-[state=open]:animate-none! motion-reduce:animate-none! sm:max-w-[400px] md:h-[min(640px,calc(var(--viewport-height,100dvh)-80px))] md:w-[480px] md:max-w-[calc(100%-80px)]"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          (event.currentTarget as HTMLElement).focus({ preventScroll: true });
        }}
        onCloseAutoFocus={(event) => {
          // Radix só devolve o foco ao DialogTrigger, que este modal não tem: volta para quem abriu, se ainda
          // existe e ninguém pegou o foco (Doar abre o Contribuir, que foca o próprio título).
          event.preventDefault();
          const el = opener.current;
          if (el?.isConnected && document.activeElement === document.body) el.focus({ preventScroll: true });
          setResult(undefined);
        }}
      >
        {/* Só o ícone; sobre a capa ganha contorno tinta e miolo papel. */}
        <DialogClose aria-label="Fechar" className="group absolute top-1 right-1 z-10 grid size-11 place-items-center focus-inset md:top-1.5 md:right-1.5">
          <svg width="20" height="18" viewBox="0 0 10 9" shapeRendering="crispEdges" aria-hidden="true">
            {onCover && <path className="fill-tinta" d="M0 0h4v1h-4zM6 0h4v1h-4zM0 1h1v1h-1zM3 1h4v1h-4zM9 1h1v1h-1zM0 2h2v1h-2zM4 2h2v1h-2zM8 2h2v1h-2zM1 3h2v1h-2zM7 3h2v1h-2zM2 4h2v1h-2zM6 4h2v1h-2zM1 5h2v1h-2zM7 5h2v1h-2zM0 6h2v1h-2zM4 6h2v1h-2zM8 6h2v1h-2zM0 7h1v1h-1zM3 7h4v1h-4zM9 7h1v1h-1zM0 8h4v1h-4zM6 8h4v1h-4z" />}
            <path
              className={cn("transition-colors duration-140 motion-reduce:transition-none", onCover ? "fill-papel group-hover:fill-verde-100" : "fill-tinta group-hover:fill-primary")}
              d="M1 1h2v1h-2zM7 1h2v1h-2zM2 2h2v1h-2zM6 2h2v1h-2zM3 3h4v1h-4zM4 4h2v1h-2zM3 5h4v1h-4zM2 6h2v1h-2zM6 6h2v1h-2zM1 7h2v1h-2zM7 7h2v1h-2z"
            />
          </svg>
        </DialogClose>

        <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin]">
          <div ref={viewRef} className="flex min-h-full flex-col">
            {view === "profile" && ong ? (
              <Profile ong={ong} onDonate={() => onDonate(ong.id)} />
            ) : view === "loading" ? (
              <>
                <div data-in aria-hidden="true">
                  <Skeleton className="aspect-[3/1] border-b-3 border-tinta motion-reduce:animate-none" />
                  <div className="flex flex-col gap-[18px] px-4 pb-6 md:gap-5 md:px-6 md:pb-7">
                    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2.5 md:grid-cols-[auto_minmax(0,1fr)_auto] md:items-start md:gap-x-3.5">
                      <Skeleton className="relative z-[1] col-span-2 m-0.5 -mt-6 size-16 pixel pixel-thin motion-reduce:animate-none md:col-span-1 md:-mt-7 md:size-[72px]" />
                      <div className="flex min-w-0 flex-col gap-2 md:pt-2.5">
                        <Skeleton className="h-[18px] w-[70%] motion-reduce:animate-none" />
                        <Skeleton className="h-3 w-[45%] motion-reduce:animate-none" />
                      </div>
                      <Skeleton className="m-[3px] h-10 w-[72px] motion-reduce:animate-none md:mt-3" />
                    </div>
                    <div className="flex flex-col gap-2">
                      {["w-full", "w-[92%]", "w-[64%]"].map((w) => <Skeleton key={w} className={cn("h-3 motion-reduce:animate-none", w)} />)}
                    </div>
                    <div className="grid grid-cols-3 gap-3 md:gap-4">
                      {[0, 1, 2].map((n) => <Skeleton key={n} className="h-10 motion-reduce:animate-none" />)}
                    </div>
                  </div>
                </div>
                <DialogTitle asChild>
                  <p role="status" className="sr-only">Carregando o perfil</p>
                </DialogTitle>
              </>
            ) : view === "error" ? (
              <div data-in role="alert" className={msgClass}>
                <DialogTitle asChild className={msgTitleClass}>
                  <p><ErrorMark className="mt-0" />Não deu para carregar o perfil.</p>
                </DialogTitle>
                <Button type="button" variant="link" className="h-11 px-1" onClick={retry}>Tentar de novo</Button>
              </div>
            ) : (
              <div data-in className={msgClass}>
                <DialogTitle asChild className={msgTitleClass}>
                  <p>Perfil indisponível.</p>
                </DialogTitle>
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Profile({ ong, onDonate }: { ong: PublicOng; onDonate: () => void }) {
  const { name, images } = ong;
  const cover = images[0];
  const meta = [ong.city && `${ong.city.name}/${ong.city.uf}`, ong.founded_year && `desde ${ong.founded_year}`].filter(Boolean).join(" · ");
  const stats: [string, string][] = [];
  if (ong.rescued_animals !== null) stats.push([ong.rescued_animals.toLocaleString("pt-BR"), "animais resgatados"]);
  if (ong.received > 0) stats.push([formatBRL(ong.received), "recebidos pelo Cidoe"]);
  const photos = images.slice(1);
  const social = SOCIAL.filter(([, key]) => ong[key]);
  // Só a faixa do celular rola: no desktop a grade fica fora do Tab (design).
  const mobile = useIsMobile();

  return (
    <>
      {cover && (
        <div data-in className="relative aspect-[3/1] shrink-0 overflow-hidden border-b-3 border-tinta bg-muted">
          <img src={cover.url} alt={`Foto 1 de ${name}`} draggable={false} className="size-full object-cover object-[center_35%]" />
        </div>
      )}
      <div className={cn("flex flex-col gap-[18px] px-4 pt-5 pb-6 md:gap-5 md:px-6 md:pt-14 md:pb-7", cover && "pt-0 md:pt-0")}>
        {/* Celular: logo sozinha (sobe na capa), nome e Doar embaixo. Desktop: tudo numa linha. */}
        <div data-in className={cn("grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2.5 md:grid-cols-[auto_minmax(0,1fr)_auto] md:gap-x-3.5", cover && "md:items-start")}>
          <span
            aria-hidden="true"
            className={cn(
              "relative z-[1] col-span-2 m-0.5 flex size-16 items-center justify-center justify-self-start pixel pixel-thin bg-card md:col-span-1 md:size-[72px]",
              ong.profile_image ? "p-1.5" : "bevel-verde-700 bevel-w-6 pb-1.5 font-mono text-lg font-semibold text-verde-700",
              cover && "-mt-6 md:-mt-7",
            )}
          >
            {ong.profile_image ? <img src={ong.profile_image} alt="" draggable={false} className="size-full object-contain" /> : initials(name)}
          </span>
          <div className={cn("flex min-w-0 flex-col gap-0.5", cover && "md:pt-2.5")}>
            <DialogTitle className="text-lg leading-[1.25] font-extrabold tracking-[-0.01em] text-balance [overflow-wrap:anywhere] md:text-xl">{name}</DialogTitle>
            {meta && <p className="font-mono text-xs leading-normal text-muted-foreground">{meta}</p>}
          </div>
          <Button type="button" className={cn("m-[3px]", cover && "md:mt-3")} aria-label={`Doar para ${name}`} onClick={onDonate}>
            Doar
          </Button>
        </div>

        {ong.bio && <p data-in className="text-sm leading-normal text-pretty [overflow-wrap:anywhere] text-muted-foreground md:text-[15px]">{ong.bio}</p>}

        {stats.length > 0 && (
          <ul data-in className="grid grid-cols-3 gap-3 md:gap-4">
            {stats.map(([value, label]) => (
              <li key={label} className="flex min-w-0 flex-col gap-0.5">
                <strong className="text-lg leading-[1.2] font-extrabold tracking-[-0.01em] whitespace-nowrap md:text-xl">{value}</strong>{" "}
                <span className="text-xs leading-[1.35] text-muted-foreground md:text-[13px]">{label}</span>
              </li>
            ))}
          </ul>
        )}

        {/* Celular: faixa que rola para o lado, sangrando até a borda. Desktop: grade de 3. */}
        {photos.length > 0 && (
          <div
            data-in
            role="region"
            aria-label={`Fotos de ${name}`}
            tabIndex={mobile ? 0 : undefined}
            className="-mx-4 snap-x snap-mandatory scroll-px-4 overflow-x-auto overscroll-x-contain [scrollbar-width:thin] focus-inset md:mx-0 md:snap-none md:overflow-visible"
          >
            <ul className="flex w-max gap-1.5 px-4 pt-0.5 pb-2 md:grid md:w-auto md:grid-cols-3 md:gap-2 md:p-0.5">
              {photos.map((image, index) => (
                <li key={image.number} className="w-[104px] shrink-0 snap-start p-0.5 md:w-auto">
                  <Photo ratio="1/1" src={image.url} alt={`Foto ${index + 2} de ${name}`} loading="lazy" draggable={false} className="pixel-thin" />
                </li>
              ))}
            </ul>
          </div>
        )}

        {social.length > 0 && (
          <ul data-in aria-label="Redes sociais" className="-my-3 flex flex-wrap gap-x-5">
            {social.map(([label, key]) => (
              <li key={key}>
                <a
                  href={ong[key]!}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${label} de ${name}, abre em nova aba`}
                  className="inline-flex min-h-11 items-center gap-1.5 text-sm font-bold text-verde-700 underline decoration-[1.5px] underline-offset-4 transition-colors duration-140 hover:text-foreground motion-reduce:transition-none"
                >
                  {label}
                  <svg width="9" height="9" viewBox="0 0 7 7" shapeRendering="crispEdges" aria-hidden="true" className="shrink-0">
                    <path fill="currentColor" d="M2 0h5v5h-1v-4h-4zM5 1h1v1h-1zM4 2h1v1h-1zM3 3h1v1h-1zM2 4h1v1h-1zM1 5h1v1h-1zM0 6h1v1h-1z" />
                  </svg>
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
