import { useLayoutEffect, useRef, type ReactNode } from "react";
import { animate, steps, type AnimationPlaybackControls } from "motion/react";
import { cn } from "@/lib/utils";

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Moldura do QR (papel-claro, borda pixel) que revela o filho em blocos 6×6 sumindo na diagonal. Anima no mount;
 *  movimento reduzido mostra direto. QR raster de fundo branco: `mix-blend-multiply` na `<img>` iguala ao papel. */
export function QrReveal({ children, className }: { children: ReactNode; className?: string }) {
  const mask = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (reduced()) return;
    const runs = Array.from(mask.current!.children as HTMLCollectionOf<HTMLElement>, (cell, i) => {
      cell.style.opacity = "1";
      const delay = 0.18 + (Math.floor(i / 6) + (i % 6)) * 0.04 + Math.random() * 0.05;
      return animate(cell, { opacity: [1, 0] }, { duration: 0.01, delay });
    });
    return () => runs.forEach((run) => run.stop());
  }, []);
  return (
    <div className={cn("relative m-[3px] w-fit bg-papel-claro p-[9px] pixel", className)}>
      {children}
      <span ref={mask} aria-hidden="true" className="pointer-events-none absolute inset-[9px] grid grid-cols-6 grid-rows-6">
        {Array.from({ length: 36 }, (_, i) => (
          <span key={i} className="bg-papel-claro opacity-0" />
        ))}
      </span>
    </div>
  );
}

/** QR de teste 37×37 ×4 (etapa "Pagamento de teste") com selo âmbar por cima. */
export function SimQr({ className }: { className?: string }) {
  return (
    <QrReveal className={className}>
      <svg viewBox="0 0 37 37" width={148} height={148} shapeRendering="crispEdges" role="img" aria-label="QR code de teste" className="block">
        <path fill="var(--color-tinta)" d={SIM_QR} />
      </svg>
      <span
        aria-hidden="true"
        className="absolute top-1/2 left-1/2 z-1 -translate-x-1/2 -translate-y-1/2 bg-ambar px-[9px] pt-1.5 pb-[7px] font-mono text-xs font-semibold whitespace-nowrap text-tinta pixel pixel-thin pixel-ink-tinta"
      >
        QR de teste
      </span>
    </QrReveal>
  );
}

// Fachada da cena 3D (mesmo hex da arte do aviso de pré-lançamento): sem token, exceção do DS.
const WALL = "#4C5358";
const FACADE = "#EFEAE0";
const SHADE = "#C9C9CB";
const GLASS = "#A2A9B2";
const FLOORS = [0, 1, 2, 3, 4];
const SPARKS = FLOORS.flatMap(() => ["var(--color-ambar)", "var(--color-verde)"]);

/** Arte do "Concluído": andares sobem um a um, telhado acompanha, faíscas no fim. Novo: base entra em degraus e
 *  5 andares âmbar; `grew`: 3 andares cinza já de pé + 2 âmbar. Sprite ×2 (×6 a partir de `md`), chão e placa `sign`.
 *  Renderiza o estado final; o efeito esconde e anima (movimento reduzido fica parado). */
export function BuildingRise({ grew, sign }: { grew: boolean; sign: string }) {
  const svg = useRef<SVGSVGElement>(null);
  const ex = grew ? 3 : 0;

  useLayoutEffect(() => {
    if (reduced()) return;
    const el = svg.current!;
    const floors = Array.from(el.querySelectorAll<SVGGElement>("[data-fl]"));
    const roof = el.querySelector("[data-roof]")!;
    const base = el.querySelector<SVGGElement>("[data-base]")!;
    const lift = (n: number) => roof.setAttribute("transform", `translate(0 ${-7 * n})`);
    const runs: AnimationPlaybackControls[] = [];
    floors.slice(ex).forEach((g) => (g.style.opacity = "0"));
    lift(ex);
    if (!ex) {
      base.style.opacity = "0";
      runs.push(animate(base, { opacity: [0, 1], y: [9, 0] }, { duration: 0.3, ease: steps(3), delay: 0.15 }));
    }
    let shown = ex;
    const burst = () =>
      el.querySelectorAll("[data-sp]").forEach((p, i, all) => {
        const ang = (i / all.length) * Math.PI * 2 - Math.PI / 2;
        const r = 9 + Math.random() * 4;
        runs.push(animate(p, { x: [0, Math.cos(ang) * r], y: [0, Math.sin(ang) * r * 0.8], scale: [0.3, 1.2, 0], opacity: [0, 1, 0] }, { duration: 0.85, ease: "easeOut" }));
      });
    runs.push(
      animate(ex, floors.length, {
        duration: (floors.length - ex) * 0.13,
        delay: 0.45,
        ease: "linear",
        onUpdate: (v) => {
          while (shown < Math.floor(v + 1e-4)) {
            const g = floors[shown++];
            g.style.opacity = "1";
            runs.push(animate(g, { y: [5, 0] }, { duration: 0.12, ease: "easeOut" }));
            lift(shown);
          }
        },
        onComplete: burst,
      }),
    );
    return () => runs.forEach((run) => run.stop());
  }, [ex]);

  return (
    <div aria-hidden="true" className="relative h-44 shrink-0 overflow-hidden bg-verde-100 md:h-auto md:w-80">
      <svg
        ref={svg}
        viewBox="-8 48 48 64"
        shapeRendering="crispEdges"
        overflow="visible"
        className="absolute inset-x-0 bottom-[22px] mx-auto h-32 w-24 md:bottom-[34px] md:h-96 md:w-72"
      >
        <g data-base>
          <rect x="4" y="101" width="24" height="9" fill={WALL} />
          <rect x="5" y="101" width="22" height="9" fill={FACADE} />
          <rect x="5" y="101" width="2" height="9" fill={SHADE} />
          <rect x="13" y="103" width="6" height="7" fill={WALL} />
          <rect x="14" y="104" width="4" height="6" fill="#B5A893" />
          <rect x="8" y="103" width="3" height="3" fill={GLASS} />
          <rect x="22" y="103" width="3" height="3" fill={GLASS} />
          <rect x="1" y="110" width="30" height="2" fill={WALL} />
        </g>
        {FLOORS.map((i) => {
          const y = 94 - 7 * i;
          const glass = i < ex ? GLASS : "var(--color-ambar)";
          return (
            <g key={i} data-fl>
              <rect x="4" y={y} width="24" height="7" fill={WALL} />
              <rect x="5" y={y} width="22" height="7" fill={FACADE} />
              <rect x="5" y={y} width="2" height="7" fill={SHADE} />
              <rect x="5" y={y + 6} width="22" height="1" fill="var(--color-papel-300)" />
              {[8, 14, 20].map((x) => (
                <rect key={x} x={x} y={y + 1} width="4" height="4" fill={glass} />
              ))}
            </g>
          );
        })}
        <g data-roof transform={`translate(0 ${-7 * FLOORS.length})`}>
          <rect x="11" y="94" width="10" height="4" fill={WALL} />
          <rect x="12" y="95" width="8" height="2" fill="#93979A" />
          <rect x="3" y="98" width="26" height="3" fill={WALL} />
          <rect x="4" y="99" width="24" height="1" fill="#757C7E" />
          {SPARKS.map((fill, i) => (
            <g key={i} transform="translate(16 92)">
              <path data-sp fill={fill} d="M0 -2.4L0.6 -0.6L2.4 0L0.6 0.6L0 2.4L-0.6 0.6L-2.4 0L-0.6 -0.6Z" style={{ opacity: 0 }} />
            </g>
          ))}
        </g>
      </svg>
      <span className="absolute inset-x-0 bottom-0 z-2 h-[25px] border-t-3 border-tinta bg-verde-200 md:h-[37px]" />
      <span className="absolute bottom-1 left-3 z-3 font-mono text-[11px] text-verde-700 md:bottom-[9px] md:left-[18px]">{sign}</span>
    </div>
  );
}

const SIM_QR = "M0 0h7v1h-7zM10 0h2v1h-2zM13 0h1v1h-1zM21 0h1v1h-1zM26 0h2v1h-2zM30 0h7v1h-7zM0 1h1v1h-1zM6 1h1v1h-1zM12 1h1v1h-1zM16 1h1v1h-1zM20 1h2v1h-2zM23 1h2v1h-2zM26 1h3v1h-3zM30 1h1v1h-1zM36 1h1v1h-1zM0 2h1v1h-1zM2 2h3v1h-3zM6 2h1v1h-1zM8 2h1v1h-1zM10 2h3v1h-3zM14 2h1v1h-1zM18 2h1v1h-1zM21 2h3v1h-3zM26 2h2v1h-2zM30 2h1v1h-1zM32 2h3v1h-3zM36 2h1v1h-1zM0 3h1v1h-1zM2 3h3v1h-3zM6 3h1v1h-1zM8 3h1v1h-1zM10 3h1v1h-1zM12 3h1v1h-1zM16 3h2v1h-2zM23 3h5v1h-5zM30 3h1v1h-1zM32 3h3v1h-3zM36 3h1v1h-1zM0 4h1v1h-1zM2 4h3v1h-3zM6 4h1v1h-1zM8 4h1v1h-1zM10 4h2v1h-2zM14 4h1v1h-1zM17 4h5v1h-5zM23 4h1v1h-1zM25 4h2v1h-2zM28 4h1v1h-1zM30 4h1v1h-1zM32 4h3v1h-3zM36 4h1v1h-1zM0 5h1v1h-1zM6 5h1v1h-1zM8 5h1v1h-1zM13 5h2v1h-2zM16 5h2v1h-2zM20 5h2v1h-2zM24 5h4v1h-4zM30 5h1v1h-1zM36 5h1v1h-1zM0 6h7v1h-7zM8 6h1v1h-1zM10 6h1v1h-1zM12 6h1v1h-1zM14 6h1v1h-1zM16 6h1v1h-1zM18 6h1v1h-1zM20 6h1v1h-1zM22 6h1v1h-1zM24 6h1v1h-1zM26 6h1v1h-1zM28 6h1v1h-1zM30 6h7v1h-7zM8 7h2v1h-2zM13 7h6v1h-6zM21 7h2v1h-2zM25 7h1v1h-1zM27 7h2v1h-2zM0 8h1v1h-1zM2 8h5v1h-5zM10 8h4v1h-4zM16 8h1v1h-1zM21 8h1v1h-1zM26 8h2v1h-2zM30 8h5v1h-5zM3 9h3v1h-3zM10 9h1v1h-1zM13 9h3v1h-3zM17 9h2v1h-2zM20 9h3v1h-3zM24 9h1v1h-1zM27 9h2v1h-2zM30 9h3v1h-3zM34 9h1v1h-1zM2 10h1v1h-1zM4 10h3v1h-3zM8 10h3v1h-3zM12 10h6v1h-6zM19 10h1v1h-1zM21 10h1v1h-1zM25 10h1v1h-1zM30 10h1v1h-1zM32 10h5v1h-5zM0 11h1v1h-1zM3 11h2v1h-2zM7 11h2v1h-2zM10 11h2v1h-2zM13 11h1v1h-1zM15 11h1v1h-1zM19 11h3v1h-3zM24 11h1v1h-1zM26 11h1v1h-1zM28 11h5v1h-5zM34 11h3v1h-3zM3 12h1v1h-1zM5 12h2v1h-2zM9 12h2v1h-2zM12 12h1v1h-1zM14 12h2v1h-2zM17 12h3v1h-3zM22 12h1v1h-1zM24 12h3v1h-3zM28 12h4v1h-4zM33 12h1v1h-1zM3 13h1v1h-1zM5 13h1v1h-1zM12 13h5v1h-5zM18 13h3v1h-3zM23 13h1v1h-1zM26 13h1v1h-1zM28 13h4v1h-4zM35 13h2v1h-2zM0 14h1v1h-1zM2 14h6v1h-6zM9 14h2v1h-2zM12 14h1v1h-1zM18 14h1v1h-1zM22 14h1v1h-1zM27 14h1v1h-1zM30 14h1v1h-1zM33 14h1v1h-1zM36 14h1v1h-1zM0 15h1v1h-1zM4 15h2v1h-2zM12 15h2v1h-2zM16 15h1v1h-1zM19 15h1v1h-1zM24 15h1v1h-1zM26 15h2v1h-2zM29 15h2v1h-2zM35 15h2v1h-2zM0 16h1v1h-1zM2 16h1v1h-1zM5 16h4v1h-4zM11 16h1v1h-1zM13 16h1v1h-1zM18 16h1v1h-1zM20 16h3v1h-3zM24 16h1v1h-1zM27 16h2v1h-2zM30 16h2v1h-2zM33 16h2v1h-2zM36 16h1v1h-1zM0 17h2v1h-2zM3 17h2v1h-2zM7 17h3v1h-3zM11 17h1v1h-1zM15 17h3v1h-3zM21 17h1v1h-1zM26 17h2v1h-2zM29 17h2v1h-2zM33 17h1v1h-1zM1 18h3v1h-3zM6 18h1v1h-1zM8 18h3v1h-3zM17 18h1v1h-1zM20 18h5v1h-5zM26 18h3v1h-3zM30 18h2v1h-2zM35 18h2v1h-2zM0 19h1v1h-1zM2 19h4v1h-4zM7 19h1v1h-1zM9 19h1v1h-1zM13 19h2v1h-2zM16 19h1v1h-1zM18 19h1v1h-1zM21 19h3v1h-3zM27 19h1v1h-1zM33 19h1v1h-1zM35 19h1v1h-1zM0 20h2v1h-2zM6 20h2v1h-2zM10 20h1v1h-1zM12 20h1v1h-1zM14 20h1v1h-1zM16 20h1v1h-1zM18 20h1v1h-1zM20 20h1v1h-1zM23 20h5v1h-5zM30 20h1v1h-1zM32 20h1v1h-1zM36 20h1v1h-1zM0 21h2v1h-2zM5 21h1v1h-1zM7 21h1v1h-1zM15 21h1v1h-1zM17 21h5v1h-5zM23 21h1v1h-1zM25 21h1v1h-1zM34 21h1v1h-1zM36 21h1v1h-1zM2 22h1v1h-1zM6 22h1v1h-1zM8 22h1v1h-1zM10 22h4v1h-4zM15 22h3v1h-3zM21 22h1v1h-1zM24 22h6v1h-6zM31 22h1v1h-1zM34 22h2v1h-2zM3 23h1v1h-1zM5 23h1v1h-1zM10 23h2v1h-2zM15 23h1v1h-1zM17 23h3v1h-3zM21 23h3v1h-3zM25 23h1v1h-1zM27 23h2v1h-2zM31 23h2v1h-2zM0 24h3v1h-3zM4 24h5v1h-5zM10 24h1v1h-1zM12 24h2v1h-2zM15 24h2v1h-2zM21 24h1v1h-1zM23 24h1v1h-1zM26 24h2v1h-2zM29 24h1v1h-1zM33 24h3v1h-3zM0 25h1v1h-1zM2 25h3v1h-3zM12 25h1v1h-1zM15 25h1v1h-1zM17 25h2v1h-2zM20 25h3v1h-3zM24 25h1v1h-1zM27 25h2v1h-2zM30 25h3v1h-3zM34 25h1v1h-1zM36 25h1v1h-1zM0 26h1v1h-1zM2 26h1v1h-1zM4 26h3v1h-3zM10 26h1v1h-1zM15 26h3v1h-3zM19 26h1v1h-1zM21 26h1v1h-1zM26 26h1v1h-1zM30 26h1v1h-1zM32 26h5v1h-5zM0 27h1v1h-1zM2 27h1v1h-1zM8 27h1v1h-1zM14 27h2v1h-2zM17 27h5v1h-5zM24 27h1v1h-1zM26 27h1v1h-1zM28 27h1v1h-1zM30 27h3v1h-3zM34 27h1v1h-1zM36 27h1v1h-1zM0 28h1v1h-1zM3 28h1v1h-1zM6 28h2v1h-2zM15 28h1v1h-1zM19 28h1v1h-1zM22 28h1v1h-1zM24 28h2v1h-2zM28 28h6v1h-6zM35 28h2v1h-2zM8 29h1v1h-1zM10 29h2v1h-2zM14 29h3v1h-3zM18 29h3v1h-3zM27 29h2v1h-2zM32 29h1v1h-1zM35 29h2v1h-2zM0 30h7v1h-7zM9 30h2v1h-2zM12 30h1v1h-1zM18 30h1v1h-1zM20 30h1v1h-1zM22 30h1v1h-1zM24 30h1v1h-1zM28 30h1v1h-1zM30 30h1v1h-1zM32 30h1v1h-1zM36 30h1v1h-1zM0 31h1v1h-1zM6 31h1v1h-1zM8 31h7v1h-7zM16 31h1v1h-1zM19 31h2v1h-2zM24 31h1v1h-1zM26 31h1v1h-1zM28 31h1v1h-1zM32 31h2v1h-2zM35 31h2v1h-2zM0 32h1v1h-1zM2 32h3v1h-3zM6 32h1v1h-1zM8 32h3v1h-3zM12 32h1v1h-1zM18 32h5v1h-5zM24 32h1v1h-1zM27 32h8v1h-8zM36 32h1v1h-1zM0 33h1v1h-1zM2 33h3v1h-3zM6 33h1v1h-1zM8 33h1v1h-1zM10 33h1v1h-1zM14 33h3v1h-3zM21 33h1v1h-1zM25 33h3v1h-3zM29 33h2v1h-2zM32 33h2v1h-2zM0 34h1v1h-1zM2 34h3v1h-3zM6 34h1v1h-1zM8 34h1v1h-1zM13 34h1v1h-1zM18 34h1v1h-1zM20 34h1v1h-1zM23 34h4v1h-4zM36 34h1v1h-1zM0 35h1v1h-1zM6 35h1v1h-1zM9 35h1v1h-1zM12 35h3v1h-3zM16 35h1v1h-1zM21 35h3v1h-3zM30 35h1v1h-1zM33 35h1v1h-1zM36 35h1v1h-1zM0 36h7v1h-7zM8 36h1v1h-1zM16 36h1v1h-1zM18 36h1v1h-1zM22 36h4v1h-4zM27 36h1v1h-1zM29 36h2v1h-2zM35 36h2v1h-2z";
