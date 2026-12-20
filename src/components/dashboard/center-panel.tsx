"use client"

import { ExternalLinkIcon, Grid3x3Icon, ImageIcon, LoaderCircleIcon, MoonIcon, PlayIcon, RefreshCwIcon, SunIcon, SunMoonIcon, XIcon } from "lucide-react"
import * as React from "react"

import { OfficeCanvas, Portrait } from "@/components/office/office-canvas"
import { Button } from "@/components/ui/button"
import { useStore, type HarnessStore } from "@/lib/client/harness-store"
import { useT } from "@/lib/client/i18n"
import { joinCommand, type HarnessApp } from "@/lib/config"
import { k } from "@/lib/i18n"
import type { NightMode, OfficeBg } from "@/lib/office/draw"
import type { Agent } from "@/lib/office/world"

import { STATUS_TXT, StatusDot, agentStatus } from "./left-sidebar"

const NIGHT_NEXT: Record<NightMode, NightMode> = { auto: "day", day: "night", night: "auto" }
const NIGHT_LABEL: Record<NightMode, string> = { auto: k("Ikut jam"), day: k("Siang"), night: k("Malam") }

const BG_KEY = "dh.officeBg"
const onBgChange = (cb: () => void) => {
  window.addEventListener("storage", cb)
  return () => window.removeEventListener("storage", cb)
}

export function OfficeView({ store, selected, onSelect }: { store: HarnessStore; selected: string | null; onSelect: (id: string | null) => void }) {
  useStore(store)
  const t = useT()
  const [night, setNight] = React.useState<NightMode>("auto")
  // Latar kantor diingat per browser; bawaan foto referensi dengan efek cahaya.
  const bg: OfficeBg = React.useSyncExternalStore(onBgChange, () => (localStorage.getItem(BG_KEY) === "pixel" ? "pixel" : "photo"), () => "photo")
  const toggleBg = () => {
    localStorage.setItem(BG_KEY, bg === "photo" ? "pixel" : "photo")
    window.dispatchEvent(new StorageEvent("storage", { key: BG_KEY }))
  }
  const working = store.tasks.filter((t) => t.status === "running").length
  const queued = store.tasks.filter((t) => t.status === "queued").length
  const sprite = selected ? (store.world.agent(selected) ?? null) : null
  const agent = store.agent(selected)
  const task = agent ? store.tasks.findLast((t) => t.agentId === agent.id && (t.status === "running" || t.status === "queued")) : null

  return (
    <div className="office-dots relative size-full">
      <OfficeCanvas sim={store.world} night={night} bg={bg} selected={sprite} onSelect={(a: Agent | null) => onSelect(a?.id ?? null)} />
      <div className="absolute top-3 left-3 flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-card/90 px-3 py-1.5 text-xs font-semibold shadow-panel ring-1 ring-border/60 backdrop-blur">
          <span className="text-primary">{working}</span> {t("bekerja")} · {queued} {t("antre")}
        </span>
      </div>
      <div className="absolute top-3 right-3 flex gap-2">
        <Button variant="secondary" size="sm" onClick={toggleBg} title={t("Ganti latar kantor")} className="shadow-panel">
          {bg === "photo" ? <ImageIcon /> : <Grid3x3Icon />}
          {bg === "photo" ? t("Foto") : t("Pixel")}
        </Button>
        <Button variant="secondary" size="sm" onClick={() => setNight(NIGHT_NEXT[night])} title={t("Ganti suasana")} className="shadow-panel">
          {night === "auto" ? <SunMoonIcon /> : night === "day" ? <SunIcon /> : <MoonIcon />}
          {t(NIGHT_LABEL[night])}
        </Button>
      </div>
      {agent && (
        <div className="absolute inset-x-3 bottom-3 mx-auto flex max-w-[560px] items-center gap-3 rounded-[18px] bg-card/95 p-3 shadow-panel ring-1 ring-border/60 backdrop-blur" role="status">
          <Portrait agent={agent} className="size-11" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-sm font-bold">
              {agent.name}
              <StatusDot status={agentStatus(store, agent)} />
              <span className="text-xs font-normal text-muted-foreground">
                {agent.role} · {t(STATUS_TXT[agentStatus(store, agent)])}
              </span>
            </div>
            <div className="truncate text-sm text-muted-foreground">{task ? (store.activity.get(task.id) ?? task.title) : sprite?.note || t("Tidak ada tugas")}</div>
            {task?.status === "running" && (
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                <i className="block h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${task.progress}%` }} />
              </div>
            )}
          </div>
          <Button variant="ghost" size="icon-sm" onClick={() => onSelect(null)} aria-label={t("Tutup detail agent")}>
            <XIcon />
          </Button>
        </div>
      )}
    </div>
  )
}

/** Iframe aplikasi. Tetap terpasang setelah dibuka agar state di dalamnya tidak hilang saat pindah tab. */
export function AppFrame({ app, online, active, onRetry }: { app: HarnessApp; online: boolean | null; active: boolean; onRetry: () => void }) {
  const t = useT()
  const [key, setKey] = React.useState(0)
  const [starting, setStarting] = React.useState(false)
  const [startErr, setStartErr] = React.useState<string | null>(null)
  const [log, setLog] = React.useState<string | null>(null)
  const mounted = React.useRef(true)
  React.useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  async function start() {
    setStartErr(null)
    setStarting(true)
    try {
      const res = await fetch(`/api/apps/${app.id}/start`, { method: "POST" })
      const d = await res.json().catch(() => ({}))
      if (!res.ok && res.status !== 409) throw new Error(d.error ?? `HTTP ${res.status}`)
      if (d.log) setLog(d.log)
      // Cek kesehatan tiap 2 detik sampai hidup (maks ~90 detik; next dev pertama bisa lama).
      for (let i = 0; i < 45 && mounted.current; i++) {
        onRetry()
        await new Promise((r) => setTimeout(r, 2000))
        const h = await fetch("/api/apps/health", { cache: "no-store" })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null)
        if (h?.health?.[app.id]) {
          onRetry()
          return
        }
      }
      if (mounted.current) setStartErr(t("Belum menjawab setelah 90 detik. Lihat log-nya."))
    } catch (e) {
      if (mounted.current) setStartErr((e as Error).message)
    } finally {
      if (mounted.current) setStarting(false)
    }
  }
  return (
    <div className="relative size-full" hidden={!active}>
      {online === false ? (
        <div className="grid size-full place-items-center p-6">
          <div className="w-full max-w-[460px] text-center">
            <div className="text-lg font-bold">{t("{app} belum berjalan", { app: app.name })}</div>
            <p className="mt-1 text-sm text-muted-foreground">
              {t("Harness tidak bisa menjangkau")} <span className="font-mono">{app.url}</span>. {app.start ? t("Harness bisa menyalakannya:") : app.hint ? t("Jalankan dulu:") : t("Nyalakan aplikasinya, lalu cek lagi.")}
            </p>
            {app.hint && !app.start && <pre className="mt-4 overflow-x-auto rounded-xl bg-[#0f1716] p-4 text-left font-mono text-[12.5px] leading-relaxed whitespace-pre-wrap text-[#c0ebd7]">{app.hint}</pre>}
            {app.start && (
              <p className="mt-3 font-mono text-xs text-muted-foreground">
                {app.start.cwd} $ {joinCommand([app.start.command, ...app.start.args])}
              </p>
            )}
            {startErr && <p className="mt-3 text-sm text-destructive">{startErr}</p>}
            {log && (starting || startErr) && <p className="mt-1 font-mono text-[11px] text-muted-foreground">log: {log}</p>}
            <div className="mt-4 flex justify-center gap-2">
              {app.start && (
                <Button onClick={start} disabled={starting}>
                  {starting ? <LoaderCircleIcon className="animate-spin" /> : <PlayIcon />}
                  {starting ? t("Menyalakan…") : t("Jalankan server")}
                </Button>
              )}
              <Button variant="outline" onClick={onRetry} disabled={starting}>
                <RefreshCwIcon />
                {t("Cek lagi")}
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <>
          <iframe key={key} src={app.url} title={app.name} className="size-full border-0 bg-background" />
          <div className="absolute top-2 right-2 flex gap-1.5">
            <Button variant="secondary" size="icon-sm" onClick={() => setKey((k) => k + 1)} aria-label={t("Muat ulang {app}", { app: app.name })} title={t("Muat ulang")}>
              <RefreshCwIcon />
            </Button>
            <Button variant="secondary" size="icon-sm" asChild>
              <a href={app.url} target="_blank" rel="noopener noreferrer" aria-label={t("Buka {app} di tab baru", { app: app.name })} title={t("Buka di tab baru")}>
                <ExternalLinkIcon />
              </a>
            </Button>
          </div>
        </>
      )}
    </div>
  )
}

/** Alamat lokal (localhost, 127.0.0.1, *.localhost) dan pratinjau harness dibuka di panel Browser. */
export const isLocalUrl = (u: string) => u.startsWith("/api/preview/") || /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|[\w-]+\.localhost)(:\d+)?(\/|$)/i.test(u)

/** Panel Browser: membuka hasil kerja agent (dev server lokal atau pratinjau file HTML) tanpa keluar dari harness. */
export function BrowserView({ url, active, onNavigate }: { url: string; active: boolean; onNavigate: (u: string) => void }) {
  const t = useT()
  const [draft, setDraft] = React.useState(url)
  const [key, setKey] = React.useState(0)
  const [prev, setPrev] = React.useState(url)
  if (prev !== url) {
    setPrev(url)
    setDraft(url)
  }
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const v = draft.trim()
    if (!v) return
    onNavigate(/^(https?:)?\/\//i.test(v) || v.startsWith("/") ? v : /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?/i.test(v) ? `http://${v}` : `https://${v}`)
    setKey((k) => k + 1)
  }
  return (
    <div className="flex size-full flex-col" hidden={!active}>
      <form onSubmit={submit} className="flex shrink-0 items-center gap-1.5 border-b border-border/70 p-2">
        <Button type="button" variant="ghost" size="icon-sm" disabled={!url} onClick={() => setKey((k) => k + 1)} aria-label={t("Muat ulang")} title={t("Muat ulang")}>
          <RefreshCwIcon />
        </Button>
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="http://localhost:3000"
          aria-label={t("Alamat")}
          spellCheck={false}
          className="h-8 min-w-0 flex-1 rounded-full bg-muted px-3.5 font-mono text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <Button type="button" variant="ghost" size="icon-sm" disabled={!url} asChild={!!url}>
          {url ? (
            <a href={url} target="_blank" rel="noopener noreferrer" aria-label={t("Buka di tab baru")} title={t("Buka di tab baru")}>
              <ExternalLinkIcon />
            </a>
          ) : (
            <ExternalLinkIcon />
          )}
        </Button>
      </form>
      {url ? (
        <iframe
          key={`${url}#${key}`}
          src={url}
          title={t("Browser")}
          className="min-h-0 w-full flex-1 border-0 bg-white"
          // Pratinjau file buatan agent diisolasi oleh header CSP `sandbox` dari server (origin opaque), bukan atribut
          // sandbox di sini: sebagian browser tertanam memblokir iframe yang memakai atribut itu.
        />
      ) : (
        <div className="grid flex-1 place-items-center p-6 text-center">
          <div className="max-w-[420px] text-sm text-muted-foreground">
            <div className="mb-1 text-base font-bold text-foreground">{t("Browser harness")}</div>
            {t("Buka hasil kerja agent di sini: klik alamat localhost di chat, tombol Pratinjau pada file HTML yang diubah agent, atau ketik alamat di atas. Situs luar sering menolak dibuka di dalam panel; pakai tombol tab baru.")}
          </div>
        </div>
      )}
    </div>
  )
}
