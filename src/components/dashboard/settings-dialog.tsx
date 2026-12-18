"use client"

import { FolderCogIcon, LoaderCircleIcon, PauseIcon, PlayIcon, PlusIcon, Trash2Icon } from "lucide-react"
import { useRouter } from "next/navigation"
import * as React from "react"

import { useToast } from "@/components/dens-pro/toast/toast"
import { Portrait } from "@/components/office/office-canvas"
import { Choice, ProviderLogo } from "@/components/setup/setup-wizard"
import { Badge } from "@/components/ui/badge"
import { Checkbox } from "@/components/ui/checkbox"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useStore, type HarnessStore } from "@/lib/client/harness-store"
import { askNotify, notifyPermission, type NotifyPermission } from "@/lib/client/notify"
import { MODES, PASSWORD_MIN, PROVIDERS, START_COMMANDS, appId, joinCommand, splitCommand, type HarnessApp, type HarnessConfig, type ModeId, type ProviderId } from "@/lib/config"
import type { AgentDTO, TaskDTO } from "@/lib/types"
import { cn } from "@/lib/utils"

import { STATUS_TXT, StatusDot, agentStatus, fmtTok } from "./left-sidebar"
import { SkillsTab } from "./skills-tab"

export type DialogTab = "settings" | "agents" | "apps" | "skills" | "runs" | "server"

const AUTOLOCK = [0, 5, 15, 30, 60]
const SHIRTS = ["#008c8d", "#ff8a00", "#53589a", "#f74835", "#0b3289", "#2fbf71"]
const HAIRS = ["#141414", "#6b3e1f", "#c98d63", "#e8d5b0", "#e489b4"]
const SKINS = ["#f1c7a3", "#e0ac85", "#c98d63", "#f5d2b8"]
const SKILLS = [
  { name: "Pencarian & baca web", kind: "bawaan", note: "WebSearch + WebFetch untuk semua agent", on: true },
  { name: "Baca/ubah file di folder proyek", kind: "per agent", note: "Atur level akses & folder di tab Agents. File rahasia (.env, kunci, cookies) selalu ditolak.", on: true },
  { name: "Membagi tugas (orchestrator)", kind: "bawaan", note: "Orchestrator bisa membagikan perintah ke anggota tim lalu merangkum hasilnya", on: true },
  { name: "Menjalankan perintah shell", kind: "Codex saja", note: "Hanya di sandbox folder kerja, tanpa internet. Claude tidak diberi shell.", on: false },
  { name: "Tool aplikasi (MCP)", kind: "per agent", note: "Centang tool aplikasi di tab Agents. Tool order/transaksi selalu diblokir; penjaga bisa memaksa argumen.", on: true },
]

function Field({ label, htmlFor, hint, children }: { label: string; htmlFor?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </div>
  )
}

export function SettingsDialog({
  open,
  onOpenChange,
  tab,
  onTabChange,
  config,
  onConfigSaved,
  apps,
  onAppsSaved,
  store,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  tab: DialogTab
  onTabChange: (t: DialogTab) => void
  config: HarnessConfig
  onConfigSaved: (c: HarnessConfig) => void
  apps: HarnessApp[]
  onAppsSaved: (a: HarnessApp[]) => void
  store: HarnessStore
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[min(720px,calc(100dvh-2rem))] w-[min(860px,calc(100vw-2rem))] max-w-none flex-col gap-0 overflow-hidden p-0 sm:max-w-none">
        <DialogHeader className="px-6 pt-6 pb-3">
          <DialogTitle>Panel harness</DialogTitle>
          <DialogDescription>Pengaturan, agent, aplikasi, skill, riwayat dan server.</DialogDescription>
        </DialogHeader>
        <Tabs value={tab} onValueChange={(v) => onTabChange(v as DialogTab)} className="flex min-h-0 flex-1 flex-col">
          <div className="overflow-x-auto px-6">
            <TabsList variant="line">
              <TabsTrigger value="settings">Settings</TabsTrigger>
              <TabsTrigger value="agents">Agents</TabsTrigger>
              <TabsTrigger value="apps">Aplikasi</TabsTrigger>
              <TabsTrigger value="skills">Skills & MCP</TabsTrigger>
              <TabsTrigger value="runs">Runs & logs</TabsTrigger>
              <TabsTrigger value="server">Server</TabsTrigger>
            </TabsList>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-6 pt-5 pb-6">
            <TabsContent value="settings">
              <SettingsTab config={config} onSaved={onConfigSaved} />
            </TabsContent>
            <TabsContent value="agents">
              <AgentsTab store={store} apps={apps} />
            </TabsContent>
            <TabsContent value="apps">
              <AppsTab apps={apps} onSaved={onAppsSaved} />
            </TabsContent>
            <TabsContent value="skills">
              <SkillsTab
                store={store}
                builtin={
              <ul className="divide-y divide-border">
                {SKILLS.map((s) => (
                  <li key={s.name} className="flex items-center gap-3 py-3">
                    <span className="min-w-0 flex-1">
                      <b className="text-sm">{s.name}</b> <Badge variant="secondary" className="ml-1 font-mono">{s.kind}</Badge>
                      <span className="block text-sm text-muted-foreground">{s.note}</span>
                    </span>
                    <Switch checked={s.on} disabled aria-label={s.name} />
                  </li>
                ))}
              </ul>
                }
              />
            </TabsContent>
            <TabsContent value="runs">
              <RunsTab store={store} />
            </TabsContent>
            <TabsContent value="server">
              <ServerTab config={config} onSaved={onConfigSaved} />
            </TabsContent>
          </div>
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}

async function saveConfig(config: HarnessConfig, password?: { current: string; next: string }) {
  const res = await fetch("/api/config", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ config, password }) })
  const d = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(d.error ?? `HTTP ${res.status}`)
  return d as { config: HarnessConfig; relogin: boolean }
}

function NotifySection() {
  const [perm, setPerm] = React.useState<NotifyPermission | null>(null)
  React.useEffect(() => {
    const t = setTimeout(() => setPerm(notifyPermission()), 0)
    return () => clearTimeout(t)
  }, [])
  const text: Record<NotifyPermission, string> = {
    granted: "Aktif. Notifikasi muncul saat tab harness tidak sedang dibuka.",
    denied: "Diblokir browser. Izinkan lewat ikon gembok di bilah alamat.",
    default: "Belum diizinkan. Tanpa izin, kabar tugas hanya muncul sebagai toast.",
    unsupported: "Tidak tersedia di sini (butuh localhost atau https).",
  }
  return (
    <section className="grid gap-2">
      <h3 className="text-sm font-bold">Notifikasi</h3>
      <div className="flex flex-wrap items-center gap-3">
        {perm === "default" && (
          <Button size="sm" variant="outline" onClick={() => askNotify().then(setPerm)}>
            Izinkan notifikasi browser
          </Button>
        )}
        <span className="text-xs text-muted-foreground">{perm ? text[perm] : "Memeriksa…"}</span>
      </div>
      <span className="text-xs text-muted-foreground">Tugas yang selesai atau gagal dikabarkan saat chat dilipat atau tab tidak aktif. Jumlah tugas aktif tampil di judul tab.</span>
    </section>
  )
}

function SettingsTab({ config, onSaved }: { config: HarnessConfig; onSaved: (c: HarnessConfig) => void }) {
  const toast = useToast()
  const router = useRouter()
  const [c, setC] = React.useState(config)
  const [pw, setPw] = React.useState({ current: "", next: "", again: "" })
  const [busy, setBusy] = React.useState(false)
  const set = <K extends keyof HarnessConfig>(k: K, v: HarnessConfig[K]) => setC((x) => ({ ...x, [k]: v }))
  const wantPw = pw.current || pw.next || pw.again
  const pwErr = wantPw ? (pw.next.length < PASSWORD_MIN ? `Password baru minimal ${PASSWORD_MIN} karakter.` : pw.next !== pw.again ? "Password baru belum sama." : !pw.current ? "Isi password lama." : null) : null
  const dirty = JSON.stringify(c) !== JSON.stringify(config) || Boolean(wantPw)

  async function save() {
    if (pwErr) return
    setBusy(true)
    try {
      const d = await saveConfig(c, wantPw ? { current: pw.current, next: pw.next } : undefined)
      onSaved(d.config)
      setPw({ current: "", next: "", again: "" })
      if (d.relogin) {
        toast({ title: "Password diganti", description: "Masuk lagi dengan password baru.", tone: "success" })
        router.replace("/login")
        router.refresh()
      } else toast({ title: "Pengaturan disimpan", tone: "success" })
    } catch (e) {
      toast({ title: "Gagal menyimpan", description: (e as Error).message, tone: "error" })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid gap-6">
      <section className="grid gap-3">
        <h3 className="text-sm font-bold">Provider & model</h3>
        <div role="radiogroup" aria-label="Provider" className="grid gap-3 sm:grid-cols-2">
          {(Object.keys(PROVIDERS) as ProviderId[]).map((id) => (
            <Choice key={id} on={c.provider === id} onClick={() => setC((x) => ({ ...x, provider: id, model: id === x.provider ? x.model : PROVIDERS[id].models[0].id }))} className="flex items-center gap-3 p-3">
              <ProviderLogo id={id} className="size-8" />
              <span>
                <b>{PROVIDERS[id].label}</b>
                <span className="block text-xs text-muted-foreground">{PROVIDERS[id].cli}</span>
              </span>
            </Choice>
          ))}
        </div>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Model">
          {PROVIDERS[c.provider].models.map((m) => (
            <Button key={m.id} size="sm" variant={c.model === m.id ? "default" : "outline"} role="radio" aria-checked={c.model === m.id} onClick={() => set("model", m.id)}>
              {m.name}
            </Button>
          ))}
        </div>
      </section>
      <section className="grid gap-4 sm:grid-cols-2">
        <Field label="Nama orchestrator" htmlFor="s-orch">
          <Input id="s-orch" value={c.orch} maxLength={24} onChange={(e) => set("orch", e.target.value)} />
        </Field>
        <Field label={`Agent paralel maks: ${c.parallel}`} htmlFor="s-par">
          <input id="s-par" type="range" min={1} max={5} value={c.parallel} onChange={(e) => set("parallel", Number(e.target.value))} className="mt-3 accent-[var(--primary)]" />
        </Field>
      </section>
      <section className="grid gap-2">
        <h3 className="text-sm font-bold">Kunci otomatis</h3>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Kunci otomatis">
          {AUTOLOCK.map((m) => (
            <Button key={m} size="sm" variant={c.autolock === m ? "default" : "outline"} role="radio" aria-checked={c.autolock === m} onClick={() => set("autolock", m)}>
              {m === 0 ? "Mati" : `${m} menit`}
            </Button>
          ))}
        </div>
        <span className="text-xs text-muted-foreground">Panel terkunci setelah tidak ada aktivitas. Dicek juga di server.</span>
      </section>
      <section className="grid gap-2">
        <h3 className="text-sm font-bold">Laporan tim</h3>
        <label className="flex items-center gap-3">
          <Switch checked={c.terseReports} onCheckedChange={(v) => set("terseReports", v)} />
          <span className="text-sm">Laporan tugas dari {c.orch} ditulis ringkas (gaya Caveman)</span>
        </label>
        <span className="text-xs text-muted-foreground">
          Hasil kerja anggota tim dibaca {c.orch}, bukan kamu, jadi ditulis tanpa basa-basi untuk menghemat token. Rangkuman akhir {c.orch} untukmu tetap bahasa biasa. Isi gayanya dari skill caveman (pustaka atau ~/.claude/skills), atau teks bawaan bila tidak ada.
        </span>
      </section>
      <NotifySection />
      <section className="grid gap-3">
        <h3 className="text-sm font-bold">Ganti password</h3>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Password lama" htmlFor="s-pw0">
            <Input id="s-pw0" type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} />
          </Field>
          <Field label="Password baru" htmlFor="s-pw1">
            <Input id="s-pw1" type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
          </Field>
          <Field label="Ulangi password baru" htmlFor="s-pw2">
            <Input id="s-pw2" type="password" autoComplete="new-password" value={pw.again} onChange={(e) => setPw({ ...pw, again: e.target.value })} />
          </Field>
        </div>
        {pwErr && <p className="text-sm text-destructive">{pwErr}</p>}
        <span className="text-xs text-muted-foreground">Semua sesi lain ikut keluar setelah password diganti.</span>
      </section>
      <div className="flex justify-end gap-2 border-t border-border pt-4">
        <Button variant="ghost" disabled={!dirty || busy} onClick={() => (setC(config), setPw({ current: "", next: "", again: "" }))}>
          Batalkan
        </Button>
        <Button disabled={!dirty || busy || Boolean(pwErr)} onClick={save}>
          {busy && <LoaderCircleIcon className="animate-spin" />}
          Simpan
        </Button>
      </div>
    </div>
  )
}

const ACCESS: Record<AgentDTO["access"], { label: string; note: string }> = {
  web: { label: "Web saja", note: "Cari & baca web. Tidak menyentuh file." },
  read: { label: "Baca file", note: "Baca file di folder proyek, tidak bisa mengubah." },
  write: { label: "Baca-tulis", note: "Baca dan ubah file di folder proyek." },
}
const tilde = (p: string | null) => (p ? p.replace(/^\/Users\/[^/]+/, "~") : "")

function AccessSelect({ value, onChange, id }: { value: AgentDTO["access"]; onChange: (v: AgentDTO["access"]) => void; id?: string }) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as AgentDTO["access"])}>
      <SelectTrigger id={id} className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {(Object.keys(ACCESS) as AgentDTO["access"][]).map((k) => (
          <SelectItem key={k} value={k}>
            {ACCESS[k].label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

type AppTool = { name: string; description: string; blocked: boolean }
type Guards = NonNullable<HarnessApp["mcp"]>["guards"]

function guardText(g: Guards[string] | undefined) {
  if (!g) return ""
  const parts = [
    ...Object.entries(g.force ?? {}).map(([k, v]) => `${k} selalu ${String(v)}`),
    ...Object.entries(g.only ?? {}).map(([k, v]) => `${k} hanya ${v.join("/")}`),
  ]
  return parts.join(" · ")
}

/** Tool MCP aplikasi yang boleh dipakai agent. Tool order/transaksi selalu terkunci. */
function AppToolsPicker({ app, value, onChange }: { app: HarnessApp; value: string[]; onChange: (v: string[]) => void }) {
  const [state, setState] = React.useState<{ tools: AppTool[]; guards: Guards } | { error: string } | null>(null)
  React.useEffect(() => {
    let live = true
    fetch(`/api/apps/${app.id}/tools`)
      .then((r) => r.json())
      .then((d) => live && setState(d.ok ? { tools: d.tools, guards: d.guards ?? {} } : { error: d.error ?? "Gagal membaca tool" }))
      .catch(() => live && setState({ error: "Gagal membaca tool" }))
    return () => {
      live = false
    }
  }, [app.id])
  if (!state) return <p className="text-xs text-muted-foreground sm:col-span-2">Membaca tool {app.name}…</p>
  if ("error" in state) return <p className="text-xs text-destructive sm:col-span-2">{state.error}</p>
  return (
    <fieldset className="grid gap-2 sm:col-span-2">
      <legend className="mb-1 text-sm font-medium">Tool {app.name}</legend>
      <div className="grid gap-x-4 gap-y-1.5 sm:grid-cols-2">
        {state.tools.map((t) => {
          const g = guardText(state.guards[t.name])
          return (
            <label key={t.name} className={cn("flex items-start gap-2 text-xs", t.blocked && "opacity-50")} title={t.description}>
              <Checkbox
                className="mt-0.5"
                disabled={t.blocked}
                checked={!t.blocked && value.includes(t.name)}
                onCheckedChange={(c) => onChange(c ? [...value, t.name] : value.filter((x) => x !== t.name))}
              />
              <span className="min-w-0">
                <span className="font-mono">{t.name}</span>
                {t.blocked && <span className="ml-1 text-destructive">diblokir</span>}
                {g && <span className="block text-muted-foreground">penjaga: {g}</span>}
              </span>
            </label>
          )
        })}
      </div>
      <p className="text-xs text-muted-foreground">Tool yang berbau order, eksekusi, atau transfer selalu diblokir harness, walau ada di aplikasi.</p>
    </fieldset>
  )
}

function AccessEditor({ agent, apps, store, onDone }: { agent: AgentDTO; apps: HarnessApp[]; store: HarnessStore; onDone: () => void }) {
  const toast = useToast()
  const [access, setAccess] = React.useState(agent.access)
  const [folder, setFolder] = React.useState(tilde(agent.workdir))
  const [tools, setTools] = React.useState(agent.appTools)
  const [appId, setAppId] = React.useState(agent.app ?? "")
  const [busy, setBusy] = React.useState(false)
  const app = appId ? apps.find((a) => a.id === appId) : undefined
  async function save(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    const ok = await store.setAccess(agent.id, { access, workdir: folder.trim() || null, app: appId || null, appTools: app?.mcp ? tools : [] })
    setBusy(false)
    if (ok) {
      toast({ title: `Akses ${agent.name} disimpan`, description: `${ACCESS[access].label}${access !== "web" && folder.trim() ? ` · ${folder.trim()}` : ""}`, tone: "success" })
      onDone()
    }
  }
  return (
    <form onSubmit={save} className="grid gap-3 border-t border-border/70 pt-3 sm:grid-cols-[180px_1fr] sm:items-end">
      <Field label="Akses" htmlFor={`acc-${agent.id}`}>
        <AccessSelect id={`acc-${agent.id}`} value={access} onChange={setAccess} />
      </Field>
      <Field label="Folder proyek" htmlFor={`wd-${agent.id}`}>
        <Input id={`wd-${agent.id}`} className="font-mono text-xs" value={folder} disabled={access === "web"} onChange={(e) => setFolder(e.target.value)} placeholder="~/Documents/proyek" />
      </Field>
      <p className="text-xs text-muted-foreground sm:col-span-2">
        {ACCESS[access].note}
        {access !== "web" && !folder.trim() && " Tanpa folder, agent bekerja di folder kosong miliknya sendiri."}
        {access === "write" && " Dua agent tidak akan menulis ke folder yang sama bersamaan."}
      </p>
      {apps.length > 0 && (
        <div className="grid gap-1.5 sm:col-span-2 sm:grid-cols-[180px_1fr] sm:items-center sm:gap-3">
          <Label htmlFor={`app-${agent.id}`}>Aplikasi terhubung</Label>
          <Select
            value={appId || "none"}
            onValueChange={(v) => {
              setAppId(v === "none" ? "" : v)
              setTools([])
            }}
          >
            <SelectTrigger id={`app-${agent.id}`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Tidak ada</SelectItem>
              {apps.map((x) => (
                <SelectItem key={x.id} value={x.id}>
                  {x.name}
                  {x.mcp ? " · punya tool" : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      {app?.mcp && <AppToolsPicker key={app.id} app={app} value={tools} onChange={setTools} />}
      {app && !app.mcp && <p className="text-xs text-muted-foreground sm:col-span-2">{app.name} belum punya server MCP, jadi belum ada tool yang bisa dipakai agent.</p>}
      <div className="flex justify-end sm:col-span-2">
        <Button type="submit" disabled={busy}>
          {busy && <LoaderCircleIcon className="animate-spin" />}
          Simpan
        </Button>
      </div>
    </form>
  )
}

function AgentsTab({ store, apps }: { store: HarnessStore; apps: HarnessApp[] }) {
  useStore(store)
  const toast = useToast()
  const [f, setF] = React.useState({ name: "", role: "", skills: "", shirt: SHIRTS[0], access: "web" as AgentDTO["access"], workdir: "" })
  const [busy, setBusy] = React.useState(false)
  const [editing, setEditing] = React.useState<string | null>(null)
  const taken = new Set(store.agents.map((a) => a.sprite.desk))
  const free = 8 - [...taken].filter((d) => d !== "orch").length
  const nameTaken = store.agents.some((a) => a.name.toLowerCase() === f.name.trim().toLowerCase())
  const nameBad = f.name.trim() !== "" && !/^[\p{L}\d_-]+$/u.test(f.name.trim())

  async function add(e: React.FormEvent) {
    e.preventDefault()
    if (!f.name.trim() || nameTaken || nameBad || !free) return
    setBusy(true)
    const ok = await store.addAgent({
      name: f.name.trim(),
      role: f.role.trim() || "Agent",
      skills: f.skills.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean),
      shirt: f.shirt,
      hair: HAIRS[store.agents.length % HAIRS.length],
      skin: SKINS[store.agents.length % SKINS.length],
      access: f.access,
      workdir: f.access === "web" ? null : f.workdir.trim() || null,
    })
    setBusy(false)
    if (ok) {
      toast({ title: `${f.name.trim()} bergabung`, description: "Agent baru berjalan dari pintu ke kantor.", tone: "success" })
      setF({ name: "", role: "", skills: "", shirt: SHIRTS[(SHIRTS.indexOf(f.shirt) + 1) % SHIRTS.length], access: "web", workdir: "" })
    }
  }

  return (
    <div className="grid gap-6">
      <ul className="grid gap-2">
        {store.agents.map((a) => {
          const status = agentStatus(store, a)
          return (
            <li key={a.id} className="grid gap-3 rounded-2xl bg-surface p-3 ring-1 ring-border/70">
              <div className="flex items-center gap-3">
                <Portrait agent={a} className="size-10" />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <b className="text-sm">{a.name}</b>
                    <StatusDot status={status} />
                    <span className="text-xs text-muted-foreground">{STATUS_TXT[status]}</span>
                    {a.kind === "orchestrator" && <Badge variant="secondary">orchestrator</Badge>}
                    {a.app && <Badge variant="soft">{a.app}</Badge>}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {a.role} · @{a.name.toLowerCase()} · {a.skills.slice(0, 6).join(", ") || "umum"}
                  </span>
                  <span className="mt-1 flex min-w-0 items-center gap-1.5 text-xs">
                    <Badge variant={a.access === "write" ? "highlight" : a.access === "read" ? "soft" : "secondary"}>{ACCESS[a.access].label}</Badge>
                    {a.access !== "web" && <span className="truncate font-mono text-muted-foreground">{a.workdir ? tilde(a.workdir) : "folder kosong"}</span>}
                  {a.appTools.length > 0 && <Badge variant="outline" className="shrink-0">{a.appTools.length} tool {apps.find((x) => x.id === a.app)?.name ?? a.app}</Badge>}
                  </span>
                </span>
                <Button variant="ghost" size="icon-sm" aria-expanded={editing === a.id} onClick={() => setEditing(editing === a.id ? null : a.id)} aria-label={`Akses & folder ${a.name}`} title="Akses & folder">
                  <FolderCogIcon />
                </Button>
                {a.kind !== "orchestrator" && (
                  <Button variant="ghost" size="icon-sm" onClick={() => store.setPaused(a.id, !a.paused)} aria-label={a.paused ? `Lanjutkan ${a.name}` : `Jeda ${a.name}`} title={a.paused ? "Lanjutkan" : "Jeda (tugas baru menunggu)"}>
                    {a.paused ? <PlayIcon /> : <PauseIcon />}
                  </Button>
                )}
                {a.kind !== "orchestrator" && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    disabled={status === "working"}
                    onClick={async () => (await store.removeAgent(a.id)) && toast({ title: `${a.name} dihapus` })}
                    aria-label={`Hapus ${a.name}`}
                    title={status === "working" ? "Masih bekerja" : "Hapus"}
                  >
                    <Trash2Icon />
                  </Button>
                )}
              </div>
              {editing === a.id && <AccessEditor key={`${a.access}:${a.workdir}:${a.appTools.join()}`} agent={a} apps={apps} store={store} onDone={() => setEditing(null)} />}
            </li>
          )
        })}
      </ul>
      <form onSubmit={add} className="grid gap-4 rounded-2xl border border-dashed border-border p-4">
        <h3 className="text-sm font-bold">Agent baru {free > 0 ? <span className="font-normal text-muted-foreground">· {free} meja kosong</span> : <span className="font-normal text-destructive">· semua meja terisi</span>}</h3>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Nama" htmlFor="n-name" hint="Dipakai untuk @nama di chat.">
            <Input id="n-name" value={f.name} maxLength={16} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Desain" aria-invalid={nameTaken || nameBad} />
          </Field>
          <Field label="Peran" htmlFor="n-role">
            <Input id="n-role" value={f.role} maxLength={24} onChange={(e) => setF({ ...f, role: e.target.value })} placeholder="UI Designer" />
          </Field>
          <Field label="Keahlian" htmlFor="n-skills" hint="Dipisah koma. Masuk ke prompt agent.">
            <Input id="n-skills" value={f.skills} onChange={(e) => setF({ ...f, skills: e.target.value })} placeholder="desain, figma, warna" />
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
          <Field label="Akses" htmlFor="n-access" hint={ACCESS[f.access].note}>
            <AccessSelect id="n-access" value={f.access} onChange={(access) => setF({ ...f, access })} />
          </Field>
          <Field label="Folder proyek" htmlFor="n-wd" hint="Path lengkap di Mac ini. Kosongkan untuk folder kosong milik agent.">
            <Input id="n-wd" className="font-mono text-xs" value={f.workdir} disabled={f.access === "web"} onChange={(e) => setF({ ...f, workdir: e.target.value })} placeholder="~/Documents/proyek" />
          </Field>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-muted-foreground">Warna baju</span>
          {SHIRTS.map((s) => (
            <button key={s} type="button" onClick={() => setF({ ...f, shirt: s })} aria-label={`Warna ${s}`} aria-pressed={f.shirt === s} className={cn("size-6 rounded-full ring-offset-2 ring-offset-background", f.shirt === s && "ring-2 ring-ring")} style={{ background: s }} />
          ))}
          <Button type="submit" className="ml-auto" disabled={!f.name.trim() || nameTaken || nameBad || free <= 0 || busy}>
            {busy && <LoaderCircleIcon className="animate-spin" />}
            Tambah agent
          </Button>
        </div>
        {nameTaken && <p className="text-sm text-destructive">Nama itu sudah dipakai.</p>}
        {nameBad && <p className="text-sm text-destructive">Nama hanya huruf, angka, - atau _ tanpa spasi.</p>}
      </form>
    </div>
  )
}

function StartEditor({ app, busy, parse, onSave }: { app: HarnessApp; busy: boolean; parse: (cwd: string, cmd: string) => HarnessApp["start"] | null | false; onSave: (s: HarnessApp["start"] | null) => void }) {
  const [cwd, setCwd] = React.useState(app.start?.cwd ?? "")
  const [cmd, setCmd] = React.useState(app.start ? joinCommand([app.start.command, ...app.start.args]) : "")
  const st = parse(cwd, cmd)
  return (
    <div className="mt-3 grid gap-3 border-t border-border/70 pt-3 sm:grid-cols-2">
      <Field label="Folder" htmlFor={`st-cwd-${app.id}`}>
        <Input id={`st-cwd-${app.id}`} className="font-mono" value={cwd} onChange={(e) => setCwd(e.target.value)} placeholder="~/Documents/proyek" />
      </Field>
      <Field label="Perintah" htmlFor={`st-cmd-${app.id}`} hint={`Diawali ${START_COMMANDS.join(", ")} atau path lengkap. Tanpa shell.`}>
        <Input id={`st-cmd-${app.id}`} className="font-mono" value={cmd} onChange={(e) => setCmd(e.target.value)} placeholder="bash scripts/dev.sh" />
      </Field>
      <div className="flex justify-end gap-2 sm:col-span-2">
        {app.start && (
          <Button variant="ghost" disabled={busy} onClick={() => onSave(null)}>
            Hapus start
          </Button>
        )}
        <Button disabled={busy || !st} onClick={() => st && onSave(st)}>
          Simpan
        </Button>
      </div>
    </div>
  )
}

function AppsTab({ apps, onSaved }: { apps: HarnessApp[]; onSaved: (a: HarnessApp[]) => void }) {
  const toast = useToast()
  const [f, setF] = React.useState({ name: "", url: "http://127.0.0.1:", cwd: "", cmd: "" })
  const [editing, setEditing] = React.useState<string | null>(null)
  const startOf = (cwd: string, cmd: string): HarnessApp["start"] | null | false => {
    if (!cwd.trim() && !cmd.trim()) return null
    const parts = splitCommand(cmd)
    if (!cwd.trim() || !parts || !parts.length) return false
    return { command: parts[0], args: parts.slice(1), cwd: cwd.trim() }
  }
  const hintOf = (st: HarnessApp["start"] | null) => (st ? `cd ${st.cwd}\n${joinCommand([st.command, ...st.args])}` : "")
  const newStart = startOf(f.cwd, f.cmd)
  const [busy, setBusy] = React.useState(false)

  async function save(next: HarnessApp[], done: string) {
    setBusy(true)
    const res = await fetch("/api/apps", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ apps: next }) })
    const d = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) {
      toast({ title: "Gagal menyimpan", description: d.error ?? `HTTP ${res.status}`, tone: "error" })
      return false
    }
    onSaved(d.apps)
    toast({ title: done, tone: "success" })
    return true
  }

  async function add(e: React.FormEvent) {
    e.preventDefault()
    if (newStart === false) return
    const app: HarnessApp = { id: appId(f.name, apps.map((a) => a.id)), name: f.name.trim(), url: f.url.trim(), hint: hintOf(newStart), ...(newStart ? { start: newStart } : {}) }
    if (await save([...apps, app], `${app.name} ditambahkan ke panel tengah`)) setF({ name: "", url: "http://127.0.0.1:", cwd: "", cmd: "" })
  }

  return (
    <div className="grid gap-6">
      <p className="text-sm text-muted-foreground">
        Aplikasi web milikmu yang berjalan di Mac ini atau di server, dibuka sebagai tab di panel tengah. Tidak wajib: harness bisa dipakai tanpa aplikasi apa pun.
      </p>
      {apps.length > 0 ? (
        <ul className="grid gap-2">
          {apps.map((a, i) => (
            <li key={a.id} className="rounded-2xl bg-surface p-3 ring-1 ring-border/70">
              <div className="flex items-center gap-3">
              <span className="min-w-0 flex-1">
                <b className="text-sm">{a.name}</b>
                <span className="block truncate font-mono text-xs text-muted-foreground">{a.url}</span>
                <span className="block truncate font-mono text-[11px] text-muted-foreground/80">{a.start ? `start: ${joinCommand([a.start.command, ...a.start.args])}` : "start: belum diatur"}</span>
              </span>
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => setEditing(editing === a.id ? null : a.id)} aria-expanded={editing === a.id}>
                <PlayIcon />
                Start
              </Button>
              <Button variant="ghost" size="icon-sm" disabled={busy} onClick={() => save(apps.filter((_, j) => j !== i), `${a.name} dihapus dari panel`)} aria-label={`Hapus ${a.name}`} title="Hapus">
                <Trash2Icon />
              </Button>
              </div>
              {editing === a.id && (
                <StartEditor
                  app={a}
                  busy={busy}
                  parse={startOf}
                  onSave={async (st) => {
                    const next = apps.map((x) => (x.id === a.id ? { ...x, start: st ?? undefined, hint: st ? hintOf(st) : x.hint } : x))
                    if (await save(next, st ? `Perintah start ${a.name} disimpan` : `Perintah start ${a.name} dihapus`)) setEditing(null)
                  }}
                />
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-2xl bg-surface p-4 text-center text-sm text-muted-foreground ring-1 ring-border/70">Belum ada aplikasi.</p>
      )}
      <form onSubmit={add} className="grid gap-4 rounded-2xl border border-dashed border-border p-4">
        <h3 className="text-sm font-bold">Tambah aplikasi</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nama" htmlFor="ap-name">
            <Input id="ap-name" value={f.name} maxLength={32} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Studio Foto" />
          </Field>
          <Field label="URL" htmlFor="ap-url" hint="Sebaiknya alamat 127.0.0.1 atau Tailscale, bukan publik.">
            <Input id="ap-url" className="font-mono" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} />
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Folder aplikasi (opsional)" htmlFor="ap-cwd">
            <Input id="ap-cwd" className="font-mono" value={f.cwd} onChange={(e) => setF({ ...f, cwd: e.target.value })} placeholder="~/Documents/proyek" />
          </Field>
          <Field label="Perintah start (opsional)" htmlFor="ap-cmd" hint={newStart === false ? "Isi folder dan perintahnya." : "Untuk tombol Jalankan server. Tanpa shell: && dan | tidak bisa."}>
            <Input id="ap-cmd" className="font-mono" value={f.cmd} onChange={(e) => setF({ ...f, cmd: e.target.value })} placeholder="npm run dev" />
          </Field>
        </div>
        <div className="flex justify-end">
          <Button type="submit" disabled={busy || !f.name.trim() || !/^https?:\/\/.+/.test(f.url.trim()) || apps.length >= 12 || newStart === false}>
            <PlusIcon />
            Tambah
          </Button>
        </div>
      </form>
    </div>
  )
}

const RUN_STATUS: Record<TaskDTO["status"], string> = { queued: "antre", running: "berjalan", needs_confirm: "menunggu", done: "selesai", failed: "gagal" }
const KIND_TXT: Record<TaskDTO["kind"], string | null> = { user: null, delegated: "delegasi", summary: "rangkuman" }
const hhmm = (ms: number | null) => (ms ? new Date(ms).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }) : "—")
const dur = (a: number | null, b: number | null) => {
  if (!a || !b) return "—"
  const s = Math.max(1, Math.round((b - a) / 1000))
  return s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}d` : `${s}d`
}

function RunsTab({ store }: { store: HarnessStore }) {
  useStore(store)
  const [agentF, setAgentF] = React.useState("all")
  const [statusF, setStatusF] = React.useState("all")
  const [open, setOpen] = React.useState<number | null>(null)
  const all = store.tasks.slice().reverse()
  const rows = all.filter((t) => (agentF === "all" || t.agentId === agentF) && (statusF === "all" || t.status === statusF))
  const sel = open === null ? null : (store.tasks.find((t) => t.id === open) ?? null)
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Select value={agentF} onValueChange={setAgentF}>
          <SelectTrigger className="w-40" aria-label="Filter agent">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Semua agent</SelectItem>
            {store.agents.map((a) => (
              <SelectItem key={a.id} value={a.id}>
                {a.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={statusF} onValueChange={setStatusF}>
          <SelectTrigger className="w-36" aria-label="Filter status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Semua status</SelectItem>
            {(Object.keys(RUN_STATUS) as TaskDTO["status"][])
              .filter((k) => k !== "needs_confirm")
              .map((k) => (
                <SelectItem key={k} value={k}>
                  {RUN_STATUS[k]}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
        <span className="ml-auto text-xs text-muted-foreground">
          {rows.length} dari {all.length} run
        </span>
      </div>

      {sel && <RunDetail key={sel.id} task={sel} store={store} onClose={() => setOpen(null)} />}

      <div className="overflow-x-auto">
        {rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">{all.length ? "Tidak ada run yang cocok dengan filter." : "Belum ada run."}</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr className="border-b border-border">
                <th className="py-2 pr-3 font-medium">#</th>
                <th className="py-2 pr-3 font-medium">Tugas</th>
                <th className="py-2 pr-3 font-medium">Agent</th>
                <th className="py-2 pr-3 font-medium">Status</th>
                <th className="py-2 pr-3 font-medium">Mulai</th>
                <th className="py-2 pr-3 font-medium">Durasi</th>
                <th className="py-2 text-right font-medium">Token</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((t) => (
                <tr
                  key={t.id}
                  tabIndex={0}
                  aria-selected={open === t.id}
                  onClick={() => setOpen(open === t.id ? null : t.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault()
                      setOpen(open === t.id ? null : t.id)
                    }
                  }}
                  className={cn("cursor-pointer border-b border-border/60 outline-none hover:bg-muted/50 focus-visible:bg-muted/60", open === t.id && "bg-muted/60")}
                >
                  <td className="py-2 pr-3 font-mono text-xs text-muted-foreground">{t.id}</td>
                  <td className="max-w-[260px] truncate py-2 pr-3">
                    {KIND_TXT[t.kind] && <span className="mr-1.5 font-mono text-[10px] text-muted-foreground">{KIND_TXT[t.kind]}</span>}
                    {t.title}
                  </td>
                  <td className="py-2 pr-3">{store.agent(t.agentId)?.name ?? "—"}</td>
                  <td className={cn("py-2 pr-3 font-mono text-xs", t.status === "failed" && "text-destructive")}>{t.status === "running" ? `${Math.floor(t.progress)}%` : RUN_STATUS[t.status]}</td>
                  <td className="py-2 pr-3 font-mono text-xs">{hhmm(t.startedAt)}</td>
                  <td className="py-2 pr-3 font-mono text-xs">{dur(t.startedAt, t.endedAt)}</td>
                  <td className="py-2 text-right font-mono text-xs">{t.tokensIn + t.tokensOut ? fmtTok(t.tokensIn + t.tokensOut) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <p className="text-xs text-muted-foreground">Klik baris untuk melihat prompt, tool, file, dan log mentah. Log disimpan 30 hari.</p>
    </div>
  )
}

function RunDetail({ task: t, store, onClose }: { task: TaskDTO; store: HarnessStore; onClose: () => void }) {
  const toast = useToast()
  const [data, setData] = React.useState<{ prompt: string; log: string | null } | null>(null)
  const [err, setErr] = React.useState<string | null>(null)
  const live = t.status === "running" || t.status === "queued"
  React.useEffect(() => {
    let off = false
    fetch(`/api/tasks/${t.id}/log`, { cache: "no-store" })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(d.error ?? `HTTP ${r.status}`)
        if (off) return
        setErr(null)
        setData({ prompt: d.prompt ?? "", log: d.log ?? null })
      })
      .catch((e) => !off && setErr((e as Error).message))
    return () => {
      off = true
    }
  }, [t.id, live])
  const tools = Object.entries(t.tools.reduce<Record<string, number>>((m, x) => ((m[x] = (m[x] ?? 0) + 1), m), {}))
  const agent = store.agent(t.agentId)
  async function copy() {
    try {
      await navigator.clipboard.writeText(data?.log ?? "")
      toast({ title: "Log disalin", tone: "success" })
    } catch {
      toast({ title: "Gagal menyalin", tone: "error" })
    }
  }
  return (
    <section aria-label={`Detail run ${t.id}`} className="grid gap-3 rounded-2xl bg-surface p-4 ring-1 ring-border/70">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h4 className="truncate text-sm font-bold">
            <span className="mr-2 font-mono text-xs text-muted-foreground">#{t.id}</span>
            {t.title}
          </h4>
          <p className="mt-1 text-xs text-muted-foreground">
            {[agent?.name ?? t.agentId, RUN_STATUS[t.status], KIND_TXT[t.kind], t.model && `${t.provider} · ${t.model}`, dur(t.startedAt, t.endedAt) !== "—" && dur(t.startedAt, t.endedAt), t.tokensIn + t.tokensOut ? `${fmtTok(t.tokensIn)} masuk / ${fmtTok(t.tokensOut)} keluar` : null, t.costUsd ? (t.costUsd < 0.001 ? "< $0.001" : `≈ $${t.costUsd.toFixed(3)}`) : null, t.parentId && `dari run #${t.parentId}`]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <Button size="sm" variant="ghost" onClick={onClose}>
          Tutup
        </Button>
      </div>
      {t.error && <p className="text-sm text-destructive">{t.error}</p>}
      {(tools.length > 0 || t.files.length > 0) && (
        <div className="grid gap-1.5 text-xs">
          {tools.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {tools.map(([n, c]) => (
                <Badge key={n} variant="secondary" className="font-mono">
                  {n}
                  {c > 1 ? ` ×${c}` : ""}
                </Badge>
              ))}
            </div>
          )}
          {t.files.length > 0 && (
            <p className="text-muted-foreground">
              File diubah: <span className="font-mono text-foreground">{t.files.join(", ")}</span>
            </p>
          )}
        </div>
      )}
      {err ? (
        <p className="text-sm text-destructive">Gagal memuat log: {err}</p>
      ) : !data ? (
        <p className="text-sm text-muted-foreground">Memuat…</p>
      ) : (
        <>
          <details>
            <summary className="cursor-pointer text-xs font-medium text-muted-foreground">Prompt</summary>
            <pre className="mt-1.5 max-h-40 overflow-auto rounded-lg bg-background p-2.5 font-mono text-[11px] whitespace-pre-wrap">{data.prompt || "(kosong)"}</pre>
          </details>
          <div className="grid gap-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">Log mentah</span>
              {data.log && (
                <Button size="sm" variant="ghost" onClick={copy}>
                  Salin
                </Button>
              )}
            </div>
            {data.log ? (
              <pre className="max-h-72 overflow-auto rounded-lg bg-background p-2.5 font-mono text-[11px] leading-relaxed">{data.log}</pre>
            ) : (
              <p className="text-xs text-muted-foreground">{live ? "Log ditulis saat run selesai. Aktivitas langsung ada di chat." : "Tidak ada log untuk run ini (run lama, sebelum log disimpan, atau lebih dari 30 hari)."}</p>
            )}
          </div>
        </>
      )}
    </section>
  )
}

interface ServerStatus {
  pid: number
  uptime: number
  platform: string
  prod: boolean
  service: { label: string; installed: boolean; managed: boolean }
  awake: { supported: boolean; enabled: boolean; active: boolean; since: number | null; running: number }
}

function ServerTab({ config, onSaved }: { config: HarnessConfig; onSaved: (c: HarnessConfig) => void }) {
  const toast = useToast()
  const [st, setSt] = React.useState<ServerStatus | null | false>(null)
  const [c, setC] = React.useState(config)
  const [busy, setBusy] = React.useState(false)
  React.useEffect(() => {
    let off = false
    const load = () =>
      fetch("/api/server/status", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((d) => !off && setSt(d))
        .catch(() => !off && setSt(false))
    load()
    const iv = setInterval(load, 10_000)
    return () => {
      off = true
      clearInterval(iv)
    }
  }, [config])
  const M = MODES[c.mode]
  const dirty = JSON.stringify(c) !== JSON.stringify(config)
  const up = st ? `${Math.floor(st.uptime / 3600)}j ${Math.floor((st.uptime % 3600) / 60)}m` : "…"
  const svc = !st ? "…" : st.service.managed ? "launchd" : st.service.installed ? "terpasang, tidak dipakai" : st.platform === "darwin" ? "belum dipasang" : "—"
  const awake = !st ? "…" : !st.awake.supported ? "tidak tersedia" : !st.awake.enabled ? "mati" : st.awake.active ? `aktif · ${st.awake.running} tugas` : "siaga"

  async function save() {
    setBusy(true)
    try {
      const d = await saveConfig(c)
      onSaved(d.config)
      toast({ title: "Mode jalan disimpan", description: c.mode === config.mode ? undefined : `Pasang servicenya: ${MODES[c.mode].cmd}`, tone: "success" })
    } catch (e) {
      toast({ title: "Gagal menyimpan", description: (e as Error).message, tone: "error" })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid gap-6">
      <div className="grid gap-3 sm:grid-cols-4">
        {[
          ["Status", st === null ? "…" : st ? (st.prod ? "berjalan" : "berjalan (dev)") : "bermasalah"],
          ["Uptime proses", up],
          ["Layanan latar", svc],
          ["Tahan tidur", awake],
        ].map(([k, v]) => (
          <div key={k} className="rounded-2xl bg-surface p-3.5 ring-1 ring-border/70">
            <div className="text-xs text-muted-foreground">{k}</div>
            <div className="mt-1 font-mono text-sm font-semibold">{v}</div>
          </div>
        ))}
      </div>
      <section className="grid gap-3">
        <h3 className="text-sm font-bold">Mode jalan</h3>
        <div role="radiogroup" aria-label="Mode jalan" className="grid gap-3 sm:grid-cols-3">
          {(Object.keys(MODES) as ModeId[]).map((id) => (
            <Choice key={id} on={c.mode === id} onClick={() => setC({ ...c, mode: id })} className="p-3.5">
              <b>{MODES[id].label}</b>
              <span className="font-mono text-xs text-muted-foreground">{MODES[id].unit}</span>
              <span className="text-xs text-muted-foreground">{MODES[id].note}</span>
            </Choice>
          ))}
        </div>
        {c.mode === "mac" && (
          <label className="flex items-center gap-3">
            <Switch checked={c.keepAwake} onCheckedChange={(v) => setC({ ...c, keepAwake: v })} />
            <span className="text-sm">Tahan Mac tetap bangun selama ada tugas (caffeinate)</span>
          </label>
        )}
        {c.mode === "mac" && (
          <p className="text-xs text-muted-foreground">
            Layar tetap boleh mati dan Mac tidur lagi setelah antrean kosong. Menutup lid tetap membuat Mac tidur, kecuali dicolok listrik dengan layar eksternal. Setelah bangun, harness melanjutkan antrean dan
            mengabari di chat. Bila server mati di tengah tugas, tugas itu diulang otomatis (maks 2 kali) dengan catatan agar agent memeriksa pekerjaan setengah jadi.
          </p>
        )}
        {c.mode === "vps" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Alamat Tailscale" htmlFor="sv-tail">
              <Input id="sv-tail" className="font-mono" value={c.tailnet} placeholder="harness.nama-tailnet.ts.net" onChange={(e) => setC({ ...c, tailnet: e.target.value })} />
            </Field>
            <Field label="Peran" htmlFor="sv-role" hint="Standby mengambil alih bila primary mati (Tahap 8).">
              <div className="flex gap-2" id="sv-role">
                {(["primary", "standby"] as const).map((r) => (
                  <Button key={r} size="sm" variant={c.role === r ? "default" : "outline"} onClick={() => setC({ ...c, role: r })}>
                    {r}
                  </Button>
                ))}
              </div>
            </Field>
          </div>
        )}
      </section>
      <section className="rounded-xl bg-[#0f1716] p-4 font-mono text-[12.5px] leading-relaxed text-[#c0ebd7]">
        <span className="text-[#9aa8a5]"># Pasang service {M.label}{c.mode === "vps" ? " (Tahap 8)" : ""}</span>
        {c.mode === "mac" && (
          <>
            <br />
            <span className="text-[#ff9a1f]">$</span> npm run build
          </>
        )}
        <br />
        <span className="text-[#ff9a1f]">$</span> {M.cmd}
        {c.mode === "mac" && (
          <>
            <br />
            <span className="text-[#9aa8a5]"># lalu: scripts/service.sh status | logs | restart | uninstall</span>
          </>
        )}
        {c.mode === "vps" && (
          <>
            <br />
            <span className="text-[#ff9a1f]">$</span> tailscale serve --bg 4900
          </>
        )}
      </section>
      {st && !st.prod && st.service.installed && (
        <p className="text-sm text-warning">Layanan terpasang, tapi halaman ini dilayani server dev. Hentikan `npm run dev` lalu `scripts/service.sh restart` agar memakai layanan.</p>
      )}
      <div className="flex justify-end gap-2 border-t border-border pt-4">
        <Button disabled={!dirty || busy || (c.mode === "vps" && !c.tailnet.trim())} onClick={save}>
          {busy && <LoaderCircleIcon className="animate-spin" />}
          Simpan mode
        </Button>
      </div>
    </div>
  )
}
