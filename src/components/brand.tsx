import { cn } from "@/lib/utils"

/** Wajah pixel 12×12 di kotak Mars Green. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span className={cn("grid size-8 place-items-center rounded-[9px] bg-brand", className)} aria-hidden>
      <svg viewBox="0 0 12 12" className="pixel size-5" shapeRendering="crispEdges">
        <rect x="3" y="3" width="1" height="2" fill="#fff" />
        <rect x="8" y="3" width="1" height="2" fill="#fff" />
        <g fill="#ff8a00">
          <rect x="3" y="7" width="1" height="1" />
          <rect x="4" y="8" width="4" height="1" />
          <rect x="8" y="7" width="1" height="1" />
        </g>
      </svg>
    </span>
  )
}

export function Brand() {
  return (
    <span className="flex items-center gap-2.5 text-base font-bold tracking-tight">
      <BrandMark />
      Denslab Harness
    </span>
  )
}
