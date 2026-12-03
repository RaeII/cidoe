import { Avatar, AvatarImage } from "@/components/ui/avatar";
import { PixelArrowRight } from "@/components/ui/pixel-icon";
import type { OngProfile } from "@/lib/ongProfile";
import { cn } from "@/lib/utils";

/** Card de ONG da home (design CardOng): o card todo abre o perfil da ONG; seta e hover dizem que dá para clicar. */
export function OngCard({ ong, onView }: { ong: OngProfile; onView: () => void }) {
  return (
    <button
      type="button"
      onClick={onView}
      className={cn(
        "group pixel bevel-edge m-[3px] flex min-h-24 min-w-0 flex-1 items-center gap-3 px-4 pt-3.5 pb-[18px] text-left [--focus-offset:6px] [-webkit-tap-highlight-color:transparent]",
        "transition-[background-color,box-shadow] duration-160 ease-[ease-out] motion-reduce:transition-none",
        "bg-card hover:bg-secondary hover:bevel-verde-150 active:bg-secondary active:bevel-verde-150 active:bevel-w-2 active:py-4",
      )}
    >
      {ong.thumb && (
        <Avatar className="m-0.5 self-start">
          <AvatarImage src={ong.thumb} alt="" loading="lazy" draggable={false} />
        </Avatar>
      )}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-base leading-[1.3] font-extrabold tracking-[-0.01em]">{ong.name}</span>
        {ong.city && <span className="font-mono text-xs leading-normal text-muted-foreground">{ong.city}</span>}
        {ong.bio && <span className="mt-0.5 truncate text-[13px] leading-[1.4] text-muted-foreground">{ong.bio}</span>}
      </span>
      <span className="sr-only">, ver perfil</span>
      <PixelArrowRight className="text-muted-foreground group-hover:text-secondary-foreground group-focus-visible:text-secondary-foreground motion-safe:[transition:translate_220ms_cubic-bezier(0.22,1,0.36,1),color_160ms_ease-out] motion-safe:group-hover:translate-x-[3px] motion-safe:group-focus-visible:translate-x-[3px]" />
    </button>
  );
}
