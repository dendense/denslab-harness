"use client"

import { LanguagesIcon } from "lucide-react"

import { useLang, useT } from "@/lib/client/i18n"
import { LANGS, type Lang } from "@/lib/i18n"
import { cn } from "@/lib/utils"

/** Saklar ID / EN. `onChange` dipanggil setelah bahasa tampilan diganti (mis. untuk menyimpan ke config). */
export function LangSwitch({ onChange, disabled, className }: { onChange?: (l: Lang) => void; disabled?: boolean; className?: string }) {
  const { lang, setLang } = useLang()
  const t = useT()
  return (
    <div role="radiogroup" aria-label={t("Bahasa")} className={cn("inline-flex items-center gap-0.5 rounded-full bg-muted p-0.5", className)}>
      <LanguagesIcon className="mx-1.5 size-3.5 text-muted-foreground" aria-hidden />
      {LANGS.map((l) => (
        <button
          key={l.id}
          type="button"
          role="radio"
          aria-checked={lang === l.id}
          title={l.name}
          disabled={disabled}
          onClick={() => {
            if (l.id === lang) return
            setLang(l.id)
            onChange?.(l.id)
          }}
          className={cn(
            "rounded-full px-2.5 py-0.5 font-mono text-xs font-semibold transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 disabled:opacity-60",
            lang === l.id ? "bg-card text-foreground shadow-sm ring-1 ring-border/70" : "text-muted-foreground hover:text-foreground"
          )}
        >
          {l.label}
        </button>
      ))}
    </div>
  )
}
