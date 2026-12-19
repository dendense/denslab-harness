"use client"

import { AppWindowIcon, BotIcon, Building2Icon, CommandIcon, ListTodoIcon, LockIcon, MoonIcon, PanelLeftIcon, PanelRightIcon, ServerIcon, SettingsIcon, SquareIcon, UsersIcon } from "lucide-react"
import { useRouter } from "next/navigation"
import * as React from "react"

import { Brand } from "@/components/brand"
import { ResizeHandle, useResizablePanel } from "@/components/dens-pro/app-shell/app-shell"
import { CommandPalette, useCommandPalette } from "@/components/dens-pro/command-palette/command-palette"
import type { Command } from "@/components/dens-pro/command-palette/palette"
import { useHotkeys } from "@/components/dens-pro/hotkeys/hotkeys"
import { useToast } from "@/components/dens-pro/toast/toast"
import { useSimLoop } from "@/components/office/office-canvas"
import { ThemeToggle, toggleTheme } from "@/components/theme-toggle"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Kbd } from "@/components/ui/kbd"
import { HarnessStore, useStore } from "@/lib/client/harness-store"
import { useT } from "@/lib/client/i18n"
import { browserNotify } from "@/lib/client/notify"
import { MODES, PROVIDERS, type HarnessApp, type HarnessConfig } from "@/lib/config"
import type { ApprovalDTO, TaskDTO } from "@/lib/types"
import { cn } from "@/lib/utils"

import { AppFrame, BrowserView, OfficeView } from "./center-panel"
import { LeftSidebar } from "./left-sidebar"
import { RightSidebar } from "./right-sidebar"
import { SettingsDialog, type DialogTab } from "./settings-dialog"

/** "office" atau id aplikasi. */
type View = string

function useIdleLock(minutes: number, lock: () => void) {
  React.useEffect(() => {
    let last = Date.now()
    let lastBeat = 0
    const onActivity = () => {
      last = Date.now()
      if (last - lastBeat > 60_000) {
        lastBeat = last
        fetch("/api/session", { method: "POST" })
          .then((r) => {
            if (r.status === 401) lock()
          })
          .catch(() => null)
      }
    }
    const events = ["pointerdown", "keydown", "wheel", "pointermove"] as const
    events.forEach((e) => window.addEventListener(e, onActivity, { passive: true }))
    const iv = setInterval(() => {
      if (minutes > 0 && Date.now() - last > minutes * 60_000) lock()
    }, 15_000)
    return () => {
      events.forEach((e) => window.removeEventListener(e, onActivity))
      clearInterval(iv)
    }
  }, [minutes, lock])
}

/** "(2) Denslab Harness" saat ada tugas berjalan/antre. */
function TitleCount({ store }: { store: HarnessStore }) {
  useStore(store)
  const n = store.tasks.filter((x) => x.status === "running" || x.status === "queued").length
  React.useEffect(() => {
    const base = document.title.replace(/^\(\d+\) /, "")
    document.title = n ? `(${n}) ${base}` : base
  }, [n])
  return null
}

export function Dashboard({ initialConfig, initialApps }: { initialConfig: HarnessConfig; initialApps: HarnessApp[] }) {
  const router = useRouter()
  const toast = useToast()
  const t = useT()
  const [config, setConfig] = React.useState(initialConfig)
  const [apps, setApps] = React.useState(initialApps)
  const [store] = React.useState(() => new HarnessStore())
  useSimLoop(store.world)

  const lockIdle = React.useCallback(() => {
    store.disconnect()
    fetch("/api/logout", { method: "POST" })
      .catch(() => null)
      .finally(() => {
        router.replace("/login?reason=idle")
        router.refresh()
      })
  }, [router, store])
  useIdleLock(config.autolock, lockIdle)

  // Kabari tugas yang selesai bila hasilnya tidak terlihat: tab tidak aktif → notifikasi browser; chat dilipat → toast.
  const chatHidden = React.useRef(false)
  const onTaskEnd = React.useCallback(
    (task: TaskDTO) => {
      const failed = task.status === "failed"
      if (task.kind === "delegated" && !failed) return // rangkuman orchestrator yang dikabarkan
      if (failed && task.error === "Dihentikan") return
      const who = store.agent(task.agentId)?.name ?? "Agent"
      const title = failed ? t("{who} gagal", { who }) : t("{who} selesai", { who })
      const body = failed ? `${task.title}: ${task.error ? t(task.error) : t("gagal")}` : task.title
      if (document.visibilityState === "hidden" && browserNotify(title, body, `task-${task.id}`)) return
      if (document.visibilityState === "hidden" || chatHidden.current) toast({ title, description: body, tone: failed ? "error" : "success" })
    },
    [store, toast, t],
  )
  // Agent menunggu izin mengubah file: kabari bila panel tidak sedang dilihat atau chat tertutup.
  const onApproval = React.useCallback(
    (a: ApprovalDTO) => {
      const title = t("{who} minta izin", { who: store.agent(a.agentId)?.name ?? "Agent" })
      const body = t("Mau mengubah {path}. Buka chat untuk mengizinkan atau menolak.", { path: a.path ?? a.tool })
      if (document.visibilityState === "hidden" && browserNotify(title, body, `approval-${a.id}`)) return
      toast({ title, description: body })
    },
    [store, toast, t],
  )
  // Dibuka dari chat (alamat localhost, tombol Pratinjau). Lewat ref karena go() dibuat ulang tiap render.
  const openBrowserRef = React.useRef<(url: string) => void>(() => {})
  React.useEffect(() => {
    store.setHandlers({ onLocked: lockIdle, onError: (text) => toast({ title: t(text), tone: "error" }), onTaskEnd, onApproval, onOpenBrowser: (url) => openBrowserRef.current(url) })
    return store.connect()
  }, [store, lockIdle, toast, onTaskEnd, onApproval, t])

  const [view, setView] = React.useState<View>("office")
  const [browserUrl, setBrowserUrl] = React.useState("")
  const [visited, setVisited] = React.useState<Set<View>>(() => new Set(["office"]))
  const [selected, setSelected] = React.useState<string | null>(null)
  const [dialog, setDialog] = React.useState<{ open: boolean; tab: DialogTab }>({ open: false, tab: "settings" })
  const [health, setHealth] = React.useState<Record<string, boolean>>({})
  const [todoOpen, setTodoOpen] = React.useState(false)
  const palette = useCommandPalette()
  const chatInput = React.useRef<HTMLTextAreaElement>(null)

  const left = useResizablePanel({ defaultSize: 288, min: 240, max: 400, collapsible: true, collapsedSize: 68, storageKey: "dh.left", edge: "end" })
  const right = useResizablePanel({ defaultSize: 380, min: 320, max: 560, collapsible: true, collapsedSize: 60, storageKey: "dh.right", edge: "start" })
  const leftRail = left.state.collapsed
  const rightRail = right.state.collapsed
  React.useEffect(() => {
    chatHidden.current = rightRail
  }, [rightRail])

  const probe = React.useCallback(() => {
    if (!apps.length) return
    fetch("/api/apps/health")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setHealth(d.health))
      .catch(() => null)
  }, [apps])
  React.useEffect(() => {
    probe()
    const iv = setInterval(probe, 20_000)
    return () => clearInterval(iv)
  }, [probe])

  const appIds = apps.map((a) => a.id)
  const current = view === "office" || view === "browser" || appIds.includes(view) ? view : "office"
  const go = (v: View) => {
    setView(v)
    setVisited((s) => (s.has(v) ? s : new Set(s).add(v)))
    if (v !== "office" && v !== "browser") probe()
  }
  React.useEffect(() => {
    openBrowserRef.current = (url: string) => {
      setBrowserUrl(url)
      go("browser")
    }
  })
  const openDialog = (tab: DialogTab) => setDialog({ open: true, tab })
  const focusMode = () => {
    const both = leftRail && rightRail
    left.setCollapsed(!both)
    right.setCollapsed(!both)
  }
  const selectAgent = (id: string | null) => {
    setSelected(id)
    if (id) go("office")
  }
  const openTodo = () => {
    right.setCollapsed(false)
    requestAnimationFrame(() => setTodoOpen(true))
  }
  const lock = async () => {
    store.disconnect()
    await fetch("/api/logout", { method: "POST" }).catch(() => null)
    router.replace("/login")
    router.refresh()
  }
  const onConfigSaved = (c: HarnessConfig) => setConfig(c)

  useHotkeys([
    { keys: "mod+b", description: t("Lipat sidebar kiri"), group: t("Tata letak"), handler: () => left.toggle(), allowInInputs: true },
    { keys: "mod+j", description: t("Lipat sidebar kanan"), group: t("Tata letak"), handler: () => right.toggle(), allowInInputs: true },
    { keys: "mod+.", description: t("Mode fokus (lipat kedua sidebar)"), group: t("Tata letak"), handler: focusMode, allowInInputs: true },
    { keys: "t", description: t("Buka todo"), group: t("Umum"), handler: openTodo },
    {
      keys: "/",
      description: t("Tulis perintah"),
      group: t("Umum"),
      handler: () => {
        right.setCollapsed(false)
        requestAnimationFrame(() => chatInput.current?.focus())
      },
    },
  ])

  const commands: Command[] = [
    { id: "v-office", label: t("Buka kantor agent"), group: t("Panel tengah"), icon: <Building2Icon />, run: () => go("office") },
    ...apps.map((a) => ({ id: "v-" + a.id, label: t("Buka {app}", { app: a.name }), group: t("Panel tengah"), icon: <AppWindowIcon />, run: () => go(a.id) })),
    { id: "todo", label: t("Lihat todo"), group: "Panel", icon: <ListTodoIcon />, shortcut: "t", run: openTodo },
    { id: "d-settings", label: "Settings", group: "Panel", icon: <SettingsIcon />, run: () => openDialog("settings") },
    { id: "d-agents", label: t("Kelola agent"), group: "Panel", icon: <UsersIcon />, keywords: ["tambah", "agent baru", "add", "new agent"], run: () => openDialog("agents") },
    { id: "d-apps", label: t("Tambah aplikasi ke panel"), group: "Panel", icon: <AppWindowIcon />, keywords: ["aplikasi", "web", "iframe", "app"], run: () => openDialog("apps") },
    { id: "d-server", label: t("Server & mode jalan"), group: "Panel", icon: <ServerIcon />, keywords: ["launchd", "vps", "sleep"], run: () => openDialog("server") },
    {
      id: "agent",
      label: t("Lihat agent…"),
      group: "Agent",
      icon: <BotIcon />,
      children: store.agents.map((a) => ({ id: "a-" + a.id, label: a.name, hint: a.role, run: () => selectAgent(a.id) })),
    },
    { id: "l-left", label: t("Lipat / buka sidebar kiri"), group: t("Tata letak"), icon: <PanelLeftIcon />, shortcut: "mod+b", run: () => left.toggle() },
    { id: "l-right", label: t("Lipat / buka sidebar kanan"), group: t("Tata letak"), icon: <PanelRightIcon />, shortcut: "mod+j", run: () => right.toggle() },
    { id: "l-focus", label: t("Mode fokus"), group: t("Tata letak"), icon: <SquareIcon />, shortcut: "mod+.", run: focusMode },
    { id: "theme", label: t("Ganti tema terang / gelap"), group: t("Tampilan"), icon: <MoonIcon />, run: toggleTheme },
    { id: "lock", label: t("Kunci panel"), group: t("Akun"), icon: <LockIcon />, run: lock },
  ]

  const P = PROVIDERS[config.provider]

  return (
    <div className="flex h-dvh flex-col gap-3 overflow-hidden p-3">
      <header className="flex h-14 shrink-0 items-center gap-3 rounded-[22px] bg-card px-4 shadow-panel ring-1 ring-border/60">
        <Brand />
        <nav aria-label={t("Panel tengah")} className="ml-3 flex min-w-0 overflow-x-auto rounded-full bg-muted p-1">
          {[{ id: "office", name: t("Kantor") } as { id: string; name: string }, ...apps, { id: "browser", name: t("Browser") }].map((tab) => (
            <button
              key={tab.id}
              onClick={() => go(tab.id)}
              aria-current={current === tab.id ? "page" : undefined}
              className={cn("flex h-8 shrink-0 items-center gap-2 rounded-full px-3.5 text-sm font-semibold whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground", current === tab.id && "bg-card text-foreground shadow-sm")}
            >
              {tab.name}
              {tab.id !== "office" && tab.id !== "browser" && (
                <span className={cn("size-1.5 rounded-full", health[tab.id] === undefined ? "bg-muted-foreground/40" : health[tab.id] ? "bg-success" : "bg-destructive")} aria-label={health[tab.id] ? t("berjalan") : health[tab.id] === false ? t("mati") : t("memeriksa")} />
              )}
            </button>
          ))}
        </nav>
        <button onClick={palette.toggle} className="ml-auto hidden h-9 w-[240px] shrink-0 items-center gap-2 rounded-full bg-muted px-3.5 text-sm text-muted-foreground transition-colors hover:text-foreground lg:flex">
          <CommandIcon className="size-4" />
          {t("Cari perintah…")}
          <Kbd className="ml-auto">⌘K</Kbd>
        </button>
        <Badge variant="secondary" className="hidden font-mono md:inline-flex" title={t(MODES[config.mode].note)}>
          {MODES[config.mode].label} · {MODES[config.mode].sub}
        </Badge>
        <Badge variant="outline" className="hidden gap-1.5 md:inline-flex">
          <span className="size-2 rounded-full" style={{ background: P.color }} />
          {P.label} · {config.model}
        </Badge>
        <Button variant="ghost" size="icon-sm" className="ml-auto lg:hidden" onClick={palette.toggle} aria-label={t("Cari perintah")}>
          <CommandIcon />
        </Button>
        <ThemeToggle />
        <Button variant="ghost" size="icon-sm" onClick={lock} aria-label={t("Kunci panel")} title={t("Kunci panel")}>
          <LockIcon />
        </Button>
      </header>

      <div className="flex min-h-0 flex-1">
        <div style={{ width: left.size }} className={cn("shrink-0", !left.dragging && "transition-[width] duration-300 ease-out motion-reduce:transition-none")}>
          <LeftSidebar store={store} config={config} rail={leftRail} onToggle={() => left.toggle()} selected={selected} onSelect={selectAgent} onOpenDialog={openDialog} />
        </div>
        <ResizeHandle panel={left} label={t("sidebar kiri")} controls="left-sidebar" className="mx-0.5 before:bg-transparent" />
        <main className="relative min-w-0 flex-1 overflow-hidden rounded-[22px] bg-card shadow-panel ring-1 ring-border/60">
          <div className="size-full" hidden={current !== "office"}>
            <OfficeView store={store} selected={selected} onSelect={setSelected} />
          </div>
          {visited.has("browser") && <BrowserView url={browserUrl} active={current === "browser"} onNavigate={setBrowserUrl} />}
          {apps.map((a) => visited.has(a.id) && <AppFrame key={a.id} app={a} online={health[a.id] ?? null} active={current === a.id} onRetry={probe} />)}
        </main>
        <ResizeHandle panel={right} label={t("sidebar kanan")} controls="right-sidebar" className="mx-0.5 before:bg-transparent" />
        <div style={{ width: right.size }} className={cn("shrink-0", !right.dragging && "transition-[width] duration-300 ease-out motion-reduce:transition-none")}>
          <TitleCount store={store} />
          <RightSidebar store={store} rail={rightRail} onToggle={() => right.toggle()} onJump={(id) => selectAgent(id)} inputRef={chatInput} todoOpen={todoOpen} onTodoOpenChange={setTodoOpen} />
        </div>
      </div>

      <CommandPalette open={palette.open} onOpenChange={palette.setOpen} commands={commands} recentKey="dh.recent" />
      <SettingsDialog
        open={dialog.open}
        onOpenChange={(o) => setDialog((d) => ({ ...d, open: o }))}
        tab={dialog.tab}
        onTabChange={(tab) => setDialog((d) => ({ ...d, tab }))}
        config={config}
        onConfigSaved={onConfigSaved}
        apps={apps}
        onAppsSaved={setApps}
        store={store}
      />
    </div>
  )
}
