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

// Fachada da cena 3D: sem token, exceção do DS.
const WALL = "#4C5358";
const FACADE = "#EFEAE0";
const SHADE = "#C9C9CB";
const GLASS = "#A2A9B2";
const FLOORS = [0, 1, 2, 3, 4];
const SPARKS = FLOORS.flatMap(() => ["var(--color-ambar)", "var(--color-verde)"]);

/** Arte do "Concluído": andares sobem um a um, telhado acompanha, faíscas no fim. Novo: base entra em degraus e
 *  5 andares âmbar; `grew`: 3 andares cinza já de pé + 2 âmbar. Sprite ×2 (×6 a partir de `sm`), chão e placa `sign`.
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
