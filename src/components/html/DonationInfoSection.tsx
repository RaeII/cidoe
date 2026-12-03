import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { MapPinIcon } from "lucide-react";
import { animate, inView, stagger } from "motion/react";
import type { DonationRecord, Ong } from "@/api/donationApi";
import { fetchOngs, type PublicOng } from "@/api/ongApi";
import type { DonationFilter, DonationsLoadState } from "@/components/hooks/useDonations";
import { OngCard } from "@/components/html/OngCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BlockLoader, ErrorMark, PixelBuilding, PixelDog, PixelPaw } from "@/components/ui/pixel-icon";
import { Photo } from "@/components/ui/photo";
import { PublicPageNav } from "@/components/PublicPageNav";
import { ongProfile } from "@/lib/ongProfile";
import { PRIVACY_PATH, TERMS_PATH } from "@/lib/legal";
import { ABOUT_PATH, VIDEO_PATH } from "@/lib/seo";
import { formatBRL } from "@/lib/unlock";

type DonationInfoSectionProps = {
  donations: readonly DonationRecord[];
  ongs: readonly Ong[];
  filter: DonationFilter;
  loadState: DonationsLoadState;
  onFilterChange: (filter: DonationFilter) => void;
  /** Card da ONG: abre o perfil. */
  onViewOng: (id: number) => void;
  onRetry: () => void;
};

const ONG_LIMIT = 6;

/** Ancestral que rola: a home rola num `div`, não na janela; sem ele como `root`, a margem do `inView` não vale. */
function scrollRoot(el: Element) {
  let node = el.parentElement;
  while (node && getComputedStyle(node).overflowY === "visible") node = node.parentElement;
  return node ?? undefined;
}

/** Cabeçalho de seção do DS: pata + número em mono verde, título grande. */
function SectionHead({ index, id, children }: { index: string; id?: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-[18px] gap-y-2">
      <span className="inline-flex items-center gap-2 font-mono text-[13px] text-primary"><PixelPaw />{index}</span>
      <h2 id={id} className="text-3xl font-semibold leading-[1.05] tracking-[-0.02em] sm:text-[44px]">{children}</h2>
    </div>
  );
}

export function DonationInfoSection({
  donations,
  ongs,
  filter,
  loadState,
  onFilterChange,
  onViewOng,
  onRetry,
}: DonationInfoSectionProps) {
  const summary = useMemo(() => {
    let totalCents = 0;
    const cityIds = new Set<number>();
    const ongStats = new Map<number, number>();
    for (const donation of donations) {
      totalCents += Math.round(donation.value * 100);
      cityIds.add(donation.cityId);
      for (const ongId of new Set(donation.ongIds)) ongStats.set(ongId, (ongStats.get(ongId) ?? 0) + 1);
    }
    return { totalRaised: totalCents / 100, cityCount: cityIds.size, ongStats };
  }, [donations]);
  const shownOngs = useMemo(() => [...ongs].sort((a, b) =>
    Number(b.id === filter.ongId) - Number(a.id === filter.ongId)
    || (summary.ongStats.get(b.id) ?? 0) - (summary.ongStats.get(a.id) ?? 0)
    || a.name.localeCompare(b.name, "pt-BR"),
  ).slice(0, ONG_LIMIT), [ongs, summary, filter.ongId]);
  const hasFilter = Object.values(filter).some((value) => value !== undefined);

  const listRef = useRef<HTMLUListElement>(null);
  const listed = loadState.status === "ready" && shownOngs.length > 0;
  // Cidade e frase vêm do perfil público: busca uma vez, quando a lista chega perto da tela. Falhou → só nome e logo.
  const [details, setDetails] = useState<ReadonlyMap<number, PublicOng>>();
  useEffect(() => {
    const list = listRef.current;
    if (!listed || !list || details) return;
    const controller = new AbortController();
    const stop = inView(list, () => {
      fetchOngs(controller.signal).then((all) => setDetails(new Map(all.map((o) => [o.id, o]))), () => {});
    }, { root: scrollRoot(list), margin: "100% 0px" });
    return () => {
      stop();
      controller.abort();
    };
  }, [listed, details]);
  // Entrada em sequência quando a lista aparece, uma vez. Pré-renderizada: nada fica escondido antes do JS.
  useEffect(() => {
    const list = listRef.current;
    if (!listed || !list || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    return inView(list, () => {
      animate([...list.children], { opacity: [0, 1], y: [8, 0] }, { duration: 0.32, ease: [0.22, 1, 0.36, 1], delay: stagger(0.06, { startDelay: 0.1 }) });
    }, { root: scrollRoot(list) });
  }, [listed]);

  return (
    <section id="donation-info" aria-labelledby="donation-info-title" className="min-h-screen w-full bg-background pattern-paws text-foreground">
      <div className="mx-auto w-full max-w-[1240px] px-6 pt-6 pb-24 sm:px-10 sm:pt-8 sm:pb-[120px]">
        <PublicPageNav />
        <header className="mt-8 grid items-center gap-10 sm:mt-12 lg:gap-16 lg:grid-cols-[1.1fr_1fr]">
          <div>
            <p className="flex items-center gap-3 font-mono text-[13px] tracking-[0.06em] text-primary">
              <img src="/logo.webp" alt="Cidoe" width={48} height={48} loading="lazy" className="size-12" />
              Pré-lançamento
            </p>
            <h1 id="donation-info-title" className="mt-6 sm:mt-8 max-w-[14ch] text-[2.75rem] font-semibold leading-[0.98] tracking-[-0.025em] text-balance sm:text-6xl lg:text-7xl">
              Cidoe: doação para ONGs em uma cidade 3D.
            </h1>
            <p className="mt-6 sm:mt-8 max-w-[46ch] text-lg leading-normal text-pretty text-muted-foreground sm:text-[22px]">
              Cada doação para uma ONG de proteção animal vira um prédio na cidade; o valor define a altura.
              Cadastre-se, simule doações, personalize seus prédios e indique amigos. Nesta versão, os
              edifícios que você cria ficam apenas neste navegador.
            </p>
            <a href={VIDEO_PATH} className="mt-4 inline-flex min-h-11 items-center font-semibold text-primary underline decoration-2 underline-offset-3 hover:bg-accent">
              Assistir à apresentação do Cidoe
            </a>
            {/* max-lg:mb-3: PixelDog espia 47px acima da foto, gap do grid é 40px. */}
            <p role="note" className="pixel bevel-edge mt-8 flex max-lg:mb-3 max-w-[46ch] flex-wrap items-center gap-x-3 gap-y-2 bg-card px-4 pt-3 pb-4 text-[15px] leading-snug">
              <Badge variant="reward">Período de teste</Badge>
              <span>ONGs, edifícios e contribuições são fictícios. Nada é cobrado.</span>
            </p>
          </div>
          <div className="relative">
            <PixelDog className="absolute -top-[47px] right-8 z-10" />
            <Photo
              ratio="1/1"
              src="/cat_dog.jpeg"
              webp="/cat_dog.webp"
              alt="Um cachorro e um gato lado a lado"
              width={1024}
              height={947}
              loading="lazy"
            />
          </div>
        </header>

        {loadState.status === "loading" ? (
          <div role="status" className="mt-20 sm:mt-32 flex items-center gap-3 text-muted-foreground">
            <BlockLoader /><span>Carregando ONGs e doações…</span>
          </div>
        ) : loadState.status === "error" ? (
          <div className="mt-20 sm:mt-32 space-y-4">
            <p role="alert" className="flex items-center gap-2 text-sm text-destructive">
              <ErrorMark />Não foi possível carregar as doações.
            </p>
            <Button variant="outline" onClick={onRetry}>Tentar novamente</Button>
          </div>
        ) : (
          <>
            <div className="mt-20 sm:mt-32">
              <SectionHead index="01">Doações na cidade</SectionHead>
              <div className="mt-9 grid gap-5 sm:grid-cols-3">
                <div className="pixel bevel-edge bg-card px-6 pt-5 pb-7 sm:col-span-3">
                  <p className="mono-label text-muted-foreground">{hasFilter ? "Valor simulado neste recorte" : "Valor simulado"}</p>
                  <p className="mt-2 break-words text-[2.5rem] leading-tight font-semibold tracking-[-0.02em] text-primary sm:text-5xl">
                    {formatBRL(summary.totalRaised)}
                  </p>
                </div>
                {([
                  ["Edifícios", donations.length, PixelBuilding],
                  ["ONGs na cidade", summary.ongStats.size, PixelPaw],
                  ["Cidades", summary.cityCount, MapPinIcon],
                ] as const).map(([label, count, Icon]) => (
                  <div key={label} className="pixel bevel-edge flex items-center gap-4 bg-card px-5 pt-4 pb-5">
                    <Icon className="size-4 text-primary" />
                    <div>
                      <p className="text-2xl font-semibold">{count.toLocaleString("pt-BR")}</p>
                      <p className="mono-label text-muted-foreground">{label}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-20 sm:mt-28">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <SectionHead index="02">Explore as ONGs da cidade</SectionHead>
                {hasFilter && <Button variant="ghost" onClick={() => onFilterChange({})}>Limpar filtros</Button>}
              </div>
              <p className="mt-4 max-w-[60ch] text-[19px] leading-[1.55] text-muted-foreground">
                <strong className="font-semibold text-foreground">ONGs de teste:</strong> nenhuma delas existe.
              </p>
              {hasFilter && <p className="mt-4 text-sm text-muted-foreground">Valores e edifícios seguem os filtros da cidade.</p>}

              {shownOngs.length === 0 ? (
                <p className="mt-9 text-muted-foreground">Nenhuma ONG disponível.</p>
              ) : (
                <ul ref={listRef} className="mt-9 grid grid-cols-1 gap-2.5 md:grid-cols-3 md:gap-x-[18px] md:gap-y-4">
                  {shownOngs.map((ong) => (
                    <li key={ong.id} className="flex">
                      <OngCard ong={ongProfile(ong, details?.get(ong.id))} onView={() => onViewOng(ong.id)} />
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-8 text-sm leading-relaxed text-muted-foreground">
                {ongs.length > ONG_LIMIT && <>{shownOngs.length} de {ongs.length.toLocaleString("pt-BR")} ONGs. </>}
                {donations.length === 0 ? "Nenhum edifício encontrado neste recorte." : "Um edifício pode apoiar mais de uma ONG."}
              </p>
            </div>
          </>
        )}

        <footer className="mt-20 sm:mt-[120px] flex flex-wrap items-baseline justify-between gap-6">
          <p className="max-w-[24ch] text-[28px] font-semibold leading-[1.2]">Uma cidade feita de cuidado, um edifício de cada vez.</p>
          <nav aria-label="Informações do Cidoe" className="flex flex-wrap items-baseline gap-x-5 gap-y-2 font-mono text-xs text-muted-foreground">
            <a href={ABOUT_PATH} className="underline decoration-2 underline-offset-3 hover:bg-accent hover:text-primary">Sobre o Cidoe</a>
            <a href={TERMS_PATH} className="underline decoration-2 underline-offset-3 hover:bg-accent hover:text-primary">Termos de Uso</a>
            <a href={PRIVACY_PATH} className="underline decoration-2 underline-offset-3 hover:bg-accent hover:text-primary">Política de Privacidade</a>
            <span>Cidoe · Proteção animal</span>
          </nav>
        </footer>
      </div>
    </section>
  );
}
