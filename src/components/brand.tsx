import { cn } from "@/lib/utils"

/** Harness: satu simpul pusat mengikat tiga agent; simpul oranye = orchestrator. Sama dengan src/app/icon.svg. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span className={cn("grid size-8 place-items-center rounded-[9px] bg-brand", className)} aria-hidden>
      <svg viewBox="0 0 24 24" className="size-6">
        <path d="M12 4.5 L4.5 18 L19.5 18 Z" fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth="1.4" strokeLinejoin="round" />
        <path d="M12 12 L12 4.5 M12 12 L4.5 18 M12 12 L19.5 18" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="12" cy="12" r="3.2" fill="#fff" />
        <circle cx="12" cy="12" r="1.2" fill="var(--color-brand, #008c8d)" />
        <circle cx="12" cy="4.5" r="2.4" fill="#ff8a00" />
        <circle cx="4.5" cy="18" r="2.4" fill="#fff" />
        <circle cx="19.5" cy="18" r="2.4" fill="#fff" />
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
