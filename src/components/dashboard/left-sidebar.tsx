"use client"

import { useEffect, useState } from "react"

import { AppWindowIcon, ListIcon, PanelLeftCloseIcon, PanelLeftOpenIcon, PlusIcon, PuzzleIcon, ServerIcon, SettingsIcon, UsersIcon } from "lucide-react"

import { Portrait } from "@/components/office/office-canvas"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useStore, type HarnessStore } from "@/lib/client/harness-store"
import { useLang, useT } from "@/lib/client/i18n"
import { PROVIDERS, agentModel, type HarnessConfig } from "@/lib/config"
import { k, localeOf } from "@/lib/i18n"
import { blockedUntil, limitLabel, shownPct, untilText } from "@/lib/limits"
import type { AgentDTO, LimitsDTO } from "@/lib/types"
import { cn } from "@/lib/utils"

import type { DialogTab } from "./settings-dialog"

export type UiStatus = "working" | "queued" | "idle" | "paused"
export const STATUS_TXT: Record<UiStatus, string> = { working: k("bekerja"), queued: k("antre"), idle: k("siap"), paused: k("dijeda") }
const DOT: Record<UiStatus, string> = { working: "bg-brand", queued: "bg-highlight", idle: "bg-muted-foreground/50", paused: "bg-muted-foreground/25" }

export function agentStatus(store: HarnessStore, a: AgentDTO): UiStatus {
  if (store.tasks.some((t) => t.agentId === a.id && t.status === "running")) return "working"
  if (a.paused) return "paused"
  if (store.tasks.some((t) => t.agentId === a.id && t.status === "queued")) return "queued"
  return "idle"
}

export function StatusDot({ status, className }: { status: UiStatus; className?: string }) {
  return <span className={cn("inline-block size-2 shrink-0 rounded-full", DOT[status], className)} />
}

const NAV: { id: DialogTab; label: string; icon: React.ReactNode }[] = [
  { id: "settings", label: "Settings", icon: <SettingsIcon /> },
  { id: "agents", label: k("Kelola agent"), icon: <UsersIcon /> },
  { id: "apps", label: k("Aplikasi"), icon: <AppWindowIcon /> },
  { id: "skills", label: "Skills & MCP", icon: <PuzzleIcon /> },
  { id: "runs", label: "Runs & logs", icon: <ListIcon /> },
  { id: "server", label: "Server", icon: <ServerIcon /> },
]

function RailTip({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  )
}

/** Waktu sekarang yang diperbarui tiap menit (untuk hitung mundur reset). */
function useMinute() {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const iv = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(iv)
  }, [])
  return now
}

const clock = (ms: number, locale: string) => new Date(ms).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" })
const tone = (p: number | null) => (p === null ? "" : p >= 90 ? "[&_[data-slot=progress-indicator]]:bg-destructive" : p >= 75 ? "[&_[data-slot=progress-indicator]]:bg-warning" : "")

/** Sisa limit langganan dari laporan CLI terakhir. */
function LimitBars({ limits, now }: { limits: LimitsDTO | undefined; now: number }) {
  const t = useT()
  const { lang } = useLang()
  if (!limits) return <span className="text-[11px] text-muted-foreground">{t("Sisa limit muncul setelah run pertama.")}</span>
  const until = blockedUntil(limits, now)
  return (
    <div className="grid gap-2" aria-label={t("Limit akun")}>
      {limits.windows.map((w) => {
        const p = shownPct(w, now)
        const reset = w.resetsAt && w.resetsAt > now ? `reset ${untilText(w.resetsAt, now, lang)}` : null
        const label = limitLabel(w.label, lang)
        return (
          <div key={w.id} className="grid gap-1">
            <div className="flex items-baseline justify-between gap-2 text-[11px]">
              <span className="text-muted-foreground">
                {label}
                {reset && <span className="text-muted-foreground/70"> · {reset}</span>}
              </span>
              <b className="font-mono">{p === null ? (w.status === "rejected" ? t("habis") : w.status === "warning" ? t("hampir") : "ok") : `${Math.round(p)}%`}</b>
            </div>
            {p !== null && <Progress value={p} className={cn("h-1.5", tone(p))} aria-label={t("Limit {label} terpakai {p}%", { label, p: Math.round(p) })} />}
          </div>
        )
      })}
      {until && <span className="text-[11px] font-medium text-destructive">{t("Limit habis. Antrean ditahan sampai {time}.", { time: clock(until, localeOf(lang)) })}</span>}
      <span className="text-[10px] text-muted-foreground/70">{untilText(now, limits.at) === "0m" ? t("Dilaporkan CLI baru saja.") : t("Dilaporkan CLI {ago} lalu.", { ago: untilText(now, limits.at, lang) })}</span>
    </div>
  )
}

export const fmtTok = (n: number) => (n >= 1_000_000 ? (n / 1_000_000).toFixed(1) + "M" : n >= 1000 ? (n / 1000).toFixed(1) + "k" : String(n))

export function LeftSidebar({
  store,
  config,
  rail,
  onToggle,
  selected,
  onSelect,
  onOpenDialog,
}: {
  store: HarnessStore
  config: HarnessConfig
  rail: boolean
  onToggle: () => void
  selected: string | null
  onSelect: (id: string) => void
  onOpenDialog: (tab: DialogTab) => void
}) {
  useStore(store)
  const t = useT()
  const { lang } = useLang()
  const P = PROVIDERS[config.provider]
  const { runsToday, tokensToday, costToday } = store.usage
  const now = useMinute()
  const limits = store.usage.limits[config.provider]
  const first = limits?.windows.find((w) => shownPct(w, now) !== null)

  return (
    <aside id="left-sidebar" aria-label={t("Panel dan agent")} className="flex h-full min-h-0 flex-col overflow-hidden rounded-[22px] bg-card shadow-panel ring-1 ring-border/60">
      <div className={cn("flex items-center px-3 pt-3 pb-1", rail ? "justify-center" : "justify-between pl-5")}>
        {!rail && <span className="font-mono text-[11px] font-medium tracking-[0.06em] text-muted-foreground uppercase">Panel</span>}
        <Button variant="ghost" size="icon-sm" onClick={onToggle} title={rail ? t("Buka sidebar (⌘B)") : t("Lipat sidebar (⌘B)")} aria-label={rail ? t("Buka sidebar kiri") : t("Lipat sidebar kiri")} aria-controls="left-sidebar">
          {rail ? <PanelLeftOpenIcon /> : <PanelLeftCloseIcon />}
        </Button>
      </div>
      <nav className="grid gap-0.5 px-3" aria-label="Panel">
        {NAV.map((n) => {
          const btn = (
            <button
              key={n.id}
              onClick={() => onOpenDialog(n.id)}
              className={cn(
                "flex h-10 items-center gap-3 rounded-xl text-sm font-semibold whitespace-nowrap text-muted-foreground transition-colors hover:bg-accent hover:text-foreground [&_svg]:size-[18px] [&_svg]:shrink-0",
                rail ? "justify-center" : "px-2.5"
              )}
              aria-label={t(n.label)}
            >
              {n.icon}
              {!rail && t(n.label)}
            </button>
          )
          return rail ? (
            <RailTip key={n.id} label={t(n.label)}>
              {btn}
            </RailTip>
          ) : (
            btn
          )
        })}
      </nav>

      <div className={cn("mt-4 flex items-center px-3 pb-1", rail ? "justify-center" : "justify-between pl-5")}>
        {!rail && <span className="font-mono text-[11px] font-medium tracking-[0.06em] text-muted-foreground uppercase">Agents · {store.agents.length}</span>}
        <Button variant="ghost" size="icon-sm" onClick={() => onOpenDialog("agents")} aria-label={t("Agent baru")} title={t("Agent baru")}>
          <PlusIcon />
        </Button>
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto px-3" aria-label={t("Daftar agent")}>
        {store.agents.map((a) => {
          const status = agentStatus(store, a)
          const task = store.tasks.findLast((t) => t.agentId === a.id && (t.status === "running" || t.status === "queued"))
          const row = (
            <button
              onClick={() => onSelect(a.id)}
              aria-current={a.id === selected || undefined}
              className={cn("flex w-full items-center gap-2.5 rounded-2xl p-2 text-left transition-colors hover:bg-accent", a.id === selected && "bg-accent", rail && "justify-center")}
            >
              <span className="relative">
                <Portrait agent={a} className="size-8" />
                {rail && <StatusDot status={status} className="absolute -right-0.5 -bottom-0.5 ring-2 ring-card" />}
              </span>
              {!rail && (
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 text-sm font-semibold">
                    {a.name}
                    <StatusDot status={status} />
                    {a.kind === "orchestrator" && (
                      <Badge variant="secondary" className="h-[18px] px-1.5 font-mono text-[10px]">
                        default
                      </Badge>
                    )}
                    {agentModel(a.model, config).own && (
                      <Badge variant="outline" className="h-[18px] px-1.5 font-mono text-[10px]" title={t("Model sendiri")}>
                        {a.model}
                      </Badge>
                    )}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {task ? `${task.status === "running" ? Math.floor(task.progress) + "% · " : t("antre") + " · "}${task.title}` : `${a.role} · ${t(STATUS_TXT[status])}`}
                  </span>
                </span>
              )}
            </button>
          )
          return <li key={a.id}>{rail ? <RailTip label={`${a.name} · ${task ? task.title : t(STATUS_TXT[status])}`}>{row}</RailTip> : row}</li>
        })}
      </ul>

      <section aria-label={t("Pemakaian")} className={cn("m-3 grid gap-2.5 rounded-[18px] bg-surface ring-1 ring-border/70", rail ? "p-2" : "p-3.5")}>
        {rail ? (
          <RailTip label={`${t("Hari ini")}: ${runsToday} run · ${fmtTok(tokensToday)} token${first ? ` · limit ${limitLabel(first.label, lang)} ${Math.round(shownPct(first, now)!)}%` : ""}`}>
            <div className="grid justify-items-center gap-0.5 py-1 font-mono text-[11px]">
              <b>{runsToday}</b>
              <span className="text-muted-foreground">run</span>
            </div>
          </RailTip>
        ) : (
          <>
            <div className="flex items-center gap-2">
              <span className="grid size-[22px] place-items-center rounded-[7px] font-mono text-[11px] font-bold text-white" style={{ background: P.color }}>
                {P.letter}
              </span>
              <b className="text-[13px]">
                {P.label} · {config.model}
              </b>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <div className="font-mono text-lg leading-none font-semibold">{runsToday}</div>
                <div className="mt-1 text-[11px] text-muted-foreground">{t("run hari ini")}</div>
              </div>
              <div>
                <div className="font-mono text-lg leading-none font-semibold">{fmtTok(tokensToday)}</div>
                <div className="mt-1 text-[11px] text-muted-foreground">{t("token hari ini")}</div>
              </div>
            </div>
            {costToday >= 0.01 && <span className="text-[11px] text-muted-foreground">{t("Setara harga API ≈ ${cost}; langganan tidak ditagih per token.", { cost: costToday.toFixed(2) })}</span>}
            <LimitBars limits={limits} now={now} />
          </>
        )}
      </section>
    </aside>
  )
}
