"use client"

import { BrainIcon, FolderCogIcon, LoaderCircleIcon, PauseIcon, PinIcon, PinOffIcon, PlayIcon, PlusIcon, PowerIcon, Trash2Icon } from "lucide-react"
import { useRouter } from "next/navigation"
import * as React from "react"

import { useToast } from "@/components/dens-pro/toast/toast"
import { Portrait } from "@/components/office/office-canvas"
import { LangSwitch } from "@/components/lang-switch"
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
import { Textarea } from "@/components/ui/textarea"
import { useStore, type HarnessStore } from "@/lib/client/harness-store"
import { useLang, useLocale, useT } from "@/lib/client/i18n"
import { askNotify, notifyPermission, type NotifyPermission } from "@/lib/client/notify"
import { MODES, PASSWORD_MIN, PROVIDERS, agentModel, modelName, START_COMMANDS, appId, joinCommand, splitCommand, type HarnessApp, type HarnessConfig, type ModeId, type ProviderId } from "@/lib/config"
import { k, type Lang } from "@/lib/i18n"
import { MEMORY_KINDS, MEMORY_PER_AGENT, MEMORY_TEXT_MAX, TEAM, type MemoryKind, type MemoryRow } from "@/lib/memory"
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
  { name: k("Pencarian & baca web"), kind: k("bawaan"), note: k("WebSearch + WebFetch untuk semua agent"), on: true },
  { name: k("Baca/ubah file di folder proyek"), kind: k("per agent"), note: k("Atur level akses & folder di tab Agents. File rahasia (.env, kunci, cookies) selalu ditolak."), on: true },
  { name: k("Membagi tugas (orchestrator)"), kind: k("bawaan"), note: k("Orchestrator bisa membagikan perintah ke anggota tim lalu merangkum hasilnya"), on: true },
  { name: k("Menjalankan perintah shell"), kind: k("Codex saja"), note: k("Hanya di sandbox folder kerja, tanpa internet. Claude tidak diberi shell."), on: false },
  { name: k("Tool aplikasi (MCP)"), kind: k("per agent"), note: k("Centang tool aplikasi di tab Agents. Tool order/transaksi selalu diblokir; penjaga bisa memaksa argumen."), on: true },
]

function Field({ label, htmlFor, hint, children }: { label: string; htmlFor?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="grid content-start gap-1.5">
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
  const t = useT()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[min(720px,calc(100dvh-2rem))] w-[min(860px,calc(100vw-2rem))] max-w-none flex-col gap-0 overflow-hidden p-0 sm:max-w-none">
        <DialogHeader className="px-6 pt-6 pb-3">
          <DialogTitle>{t("Panel harness")}</DialogTitle>
          <DialogDescription>{t("Pengaturan, agent, aplikasi, skill, riwayat dan server.")}</DialogDescription>
        </DialogHeader>
        <Tabs value={tab} onValueChange={(v) => onTabChange(v as DialogTab)} className="flex min-h-0 flex-1 flex-col">
          <div className="shrink-0 overflow-x-auto overflow-y-hidden px-6">
            <TabsList variant="line">
              <TabsTrigger value="settings">Settings</TabsTrigger>
              <TabsTrigger value="agents">Agents</TabsTrigger>
              <TabsTrigger value="apps">{t("Aplikasi")}</TabsTrigger>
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
              <AgentsTab store={store} apps={apps} config={config} />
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
                      <b className="text-sm">{t(s.name)}</b> <Badge variant="secondary" className="ml-1 font-mono">{t(s.kind)}</Badge>
                      <span className="block text-sm text-muted-foreground">{t(s.note)}</span>
                    </span>
                    <Switch checked={s.on} disabled aria-label={t(s.name)} />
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
  const t = useT()
  const [perm, setPerm] = React.useState<NotifyPermission | null>(null)
  React.useEffect(() => {
    const tm = setTimeout(() => setPerm(notifyPermission()), 0)
    return () => clearTimeout(tm)
  }, [])
  const text: Record<NotifyPermission, string> = {
    granted: t("Aktif. Notifikasi muncul saat tab harness tidak sedang dibuka."),
    denied: t("Diblokir browser. Izinkan lewat ikon gembok di bilah alamat."),
    default: t("Belum diizinkan. Tanpa izin, kabar tugas hanya muncul sebagai toast."),
    unsupported: t("Tidak tersedia di sini (butuh localhost atau https)."),
  }
  return (
    <section className="grid gap-2">
      <h3 className="text-sm font-bold">{t("Notifikasi")}</h3>
      <div className="flex flex-wrap items-center gap-3">
        {perm === "default" && (
          <Button size="sm" variant="outline" onClick={() => askNotify().then(setPerm)}>
            {t("Izinkan notifikasi browser")}
          </Button>
        )}
        <span className="text-xs text-muted-foreground">{perm ? text[perm] : t("Memeriksa…")}</span>
      </div>
      <span className="text-xs text-muted-foreground">{t("Tugas yang selesai atau gagal dikabarkan saat chat dilipat atau tab tidak aktif. Jumlah tugas aktif tampil di judul tab.")}</span>
    </section>
  )
}

function SettingsTab({ config, onSaved }: { config: HarnessConfig; onSaved: (c: HarnessConfig) => void }) {
  const toast = useToast()
  const router = useRouter()
  const t = useT()
  const { setLang } = useLang()
  const [c, setC] = React.useState(config)
  const [pw, setPw] = React.useState({ current: "", next: "", again: "" })
  const [busy, setBusy] = React.useState(false)
  const set = <K extends keyof HarnessConfig>(key: K, v: HarnessConfig[K]) => setC((x) => ({ ...x, [key]: v }))
  const wantPw = pw.current || pw.next || pw.again
  const pwErr = wantPw ? (pw.next.length < PASSWORD_MIN ? t("Password baru minimal {n} karakter.", { n: PASSWORD_MIN }) : pw.next !== pw.again ? t("Password baru belum sama.") : !pw.current ? t("Isi password lama.") : null) : null
  const dirty = JSON.stringify(c) !== JSON.stringify(config) || Boolean(wantPw)

  // Bahasa langsung berlaku dan tersimpan sendiri, tanpa ikut menyimpan perubahan lain di form.
  async function changeLang(lang: Lang) {
    try {
      const d = await saveConfig({ ...config, lang })
      onSaved(d.config)
      setC((x) => ({ ...x, lang }))
    } catch (e) {
      setLang(config.lang)
      toast({ title: t("Gagal menyimpan"), description: (e as Error).message, tone: "error" })
    }
  }

  async function save() {
    if (pwErr) return
    setBusy(true)
    try {
      const d = await saveConfig(c, wantPw ? { current: pw.current, next: pw.next } : undefined)
      onSaved(d.config)
      setPw({ current: "", next: "", again: "" })
      if (d.relogin) {
        toast({ title: t("Password diganti"), description: t("Masuk lagi dengan password baru."), tone: "success" })
        router.replace("/login")
        router.refresh()
      } else toast({ title: t("Pengaturan disimpan"), tone: "success" })
    } catch (e) {
      toast({ title: t("Gagal menyimpan"), description: (e as Error).message, tone: "error" })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid gap-6">
      <section className="grid gap-2">
        <h3 className="text-sm font-bold">{t("Bahasa")}</h3>
        <div className="flex flex-wrap items-center gap-3">
          <LangSwitch onChange={changeLang} />
          <span className="text-xs text-muted-foreground">{t("Bahasa panel, pesan sistem, dan jawaban agent. Langsung berlaku.")}</span>
        </div>
      </section>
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
        <p className="text-xs text-muted-foreground">{t("Model bawaan untuk agent yang tidak punya model sendiri. Model per agent diatur di tab Agents.")}</p>
      </section>
      <section className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Nama orchestrator")} htmlFor="s-orch">
          <Input id="s-orch" value={c.orch} maxLength={24} onChange={(e) => set("orch", e.target.value)} />
        </Field>
        <Field label={t("Agent paralel maks: {n}", { n: c.parallel })} htmlFor="s-par">
          <input id="s-par" type="range" min={1} max={5} value={c.parallel} onChange={(e) => set("parallel", Number(e.target.value))} className="mt-3 accent-[var(--primary)]" />
        </Field>
      </section>
      <section className="grid gap-2">
        <h3 className="text-sm font-bold">{t("Kunci otomatis")}</h3>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t("Kunci otomatis")}>
          {AUTOLOCK.map((m) => (
            <Button key={m} size="sm" variant={c.autolock === m ? "default" : "outline"} role="radio" aria-checked={c.autolock === m} onClick={() => set("autolock", m)}>
              {m === 0 ? t("Mati") : t("{n} menit", { n: m })}
            </Button>
          ))}
        </div>
        <span className="text-xs text-muted-foreground">{t("Panel terkunci setelah tidak ada aktivitas. Dicek juga di server.")}</span>
      </section>
      <section className="grid gap-2">
        <h3 className="text-sm font-bold">{t("Laporan tim")}</h3>
        <label className="flex items-center gap-3">
          <Switch checked={c.terseReports} onCheckedChange={(v) => set("terseReports", v)} />
          <span className="text-sm">{t("Laporan tugas dari {name} ditulis ringkas (gaya Caveman)", { name: c.orch })}</span>
        </label>
        <span className="text-xs text-muted-foreground">
          {t("Hasil kerja anggota tim dibaca {name}, bukan kamu, jadi ditulis tanpa basa-basi untuk menghemat token. Rangkuman akhir {name} untukmu tetap bahasa biasa. Isi gayanya dari skill caveman (pustaka atau ~/.claude/skills), atau teks bawaan bila tidak ada.", { name: c.orch })}
        </span>
      </section>
      <section className="grid gap-2">
        <h3 className="text-sm font-bold">{t("Memory agent")}</h3>
        <label className="flex items-center gap-3">
          <Switch checked={c.memory} onCheckedChange={(v) => set("memory", v)} />
          <span className="text-sm">{t("Agent mengingat fakta, preferensimu, dan pelajaran antartugas")}</span>
        </label>
        <span className="text-xs text-muted-foreground">{t("Tanpa panggilan AI tambahan: agent menulis memory di akhir jawabannya, dan tiap tugas hanya membawa maks 6 baris (900 karakter). Lihat dan ubah per agent lewat tombol Memory di tab Agents.")}</span>
      </section>
      <NotifySection />
      <section className="grid gap-3">
        <h3 className="text-sm font-bold">{t("Ganti password")}</h3>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={t("Password lama")} htmlFor="s-pw0">
            <Input id="s-pw0" type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} />
          </Field>
          <Field label={t("Password baru")} htmlFor="s-pw1">
            <Input id="s-pw1" type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
          </Field>
          <Field label={t("Ulangi password baru")} htmlFor="s-pw2">
            <Input id="s-pw2" type="password" autoComplete="new-password" value={pw.again} onChange={(e) => setPw({ ...pw, again: e.target.value })} />
          </Field>
        </div>
        {pwErr && <p className="text-sm text-destructive">{pwErr}</p>}
        <span className="text-xs text-muted-foreground">{t("Semua sesi lain ikut keluar setelah password diganti.")}</span>
      </section>
      <div className="flex justify-end gap-2 border-t border-border pt-4">
        <Button variant="ghost" disabled={!dirty || busy} onClick={() => (setC(config), setPw({ current: "", next: "", again: "" }))}>
          {t("Batalkan")}
        </Button>
        <Button disabled={!dirty || busy || Boolean(pwErr)} onClick={save}>
          {busy && <LoaderCircleIcon className="animate-spin" />}
          {t("Simpan")}
        </Button>
      </div>
    </div>
  )
}

const ACCESS: Record<AgentDTO["access"], { label: string; note: string }> = {
  web: { label: k("Web saja"), note: k("Cari & baca web. Tidak menyentuh file.") },
  read: { label: k("Baca file"), note: k("Baca file di folder proyek, tidak bisa mengubah.") },
  write: { label: k("Baca-tulis"), note: k("Baca dan ubah file di folder proyek.") },
}
const tilde = (p: string | null) => (p ? p.replace(/^\/Users\/[^/]+/, "~") : "")

function AccessSelect({ value, onChange, id }: { value: AgentDTO["access"]; onChange: (v: AgentDTO["access"]) => void; id?: string }) {
  const t = useT()
  return (
    <Select value={value} onValueChange={(v) => onChange(v as AgentDTO["access"])}>
      <SelectTrigger id={id} className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {(Object.keys(ACCESS) as AgentDTO["access"][]).map((lvl) => (
          <SelectItem key={lvl} value={lvl}>
            {t(ACCESS[lvl].label)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

type AppTool = { name: string; description: string; blocked: boolean }
type Guards = NonNullable<HarnessApp["mcp"]>["guards"]

function guardText(g: Guards[string] | undefined, t: (key: string, vars?: Record<string, string | number>) => string) {
  if (!g) return ""
  const parts = [
    ...Object.entries(g.force ?? {}).map(([key, v]) => t("{key} selalu {v}", { key, v: String(v) })),
    ...Object.entries(g.only ?? {}).map(([key, v]) => t("{key} hanya {v}", { key, v: v.join("/") })),
  ]
  return parts.join(" · ")
}

/** Tool MCP aplikasi yang boleh dipakai agent. Tool order/transaksi selalu terkunci. */
function AppToolsPicker({ app, value, onChange }: { app: HarnessApp; value: string[]; onChange: (v: string[]) => void }) {
  const tr = useT()
  const [state, setState] = React.useState<{ tools: AppTool[]; guards: Guards } | { error: string } | null>(null)
  React.useEffect(() => {
    let live = true
    fetch(`/api/apps/${app.id}/tools`)
      .then((r) => r.json())
      .then((d) => live && setState(d.ok ? { tools: d.tools, guards: d.guards ?? {} } : { error: d.error ?? tr("Gagal membaca tool") }))
      .catch(() => live && setState({ error: tr("Gagal membaca tool") }))
    return () => {
      live = false
    }
  }, [app.id, tr])
  if (!state) return <p className="text-xs text-muted-foreground sm:col-span-2">{tr("Membaca tool {app}…", { app: app.name })}</p>
  if ("error" in state) return <p className="text-xs text-destructive sm:col-span-2">{state.error}</p>
  return (
    <fieldset className="grid gap-2 sm:col-span-2">
      <legend className="mb-1 text-sm font-medium">{tr("Tool {app}", { app: app.name })}</legend>
      <div className="grid gap-x-4 gap-y-1.5 sm:grid-cols-2">
        {state.tools.map((t) => {
          const g = guardText(state.guards[t.name], tr)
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
                {t.blocked && <span className="ml-1 text-destructive">{tr("diblokir")}</span>}
                {/* Tanda biaya dari jembatan CLI (scripts/cli-bridge.mjs). */}
                {t.description.startsWith("[PAID") && <span className="ml-1 text-destructive">{tr("berbayar")}</span>}
                {t.description.startsWith("[Uses the AI") && <span className="ml-1 text-muted-foreground">{tr("pakai limit AI")}</span>}
                {g && <span className="block text-muted-foreground">{tr("penjaga")}: {g}</span>}
              </span>
            </label>
          )
        })}
      </div>
      <p className="text-xs text-muted-foreground">{tr("Tool yang berbau order, eksekusi, atau transfer selalu diblokir harness, walau ada di aplikasi.")}</p>
    </fieldset>
  )
}

function AccessEditor({ agent, apps, store, config, onDone }: { agent: AgentDTO; apps: HarnessApp[]; store: HarnessStore; config: HarnessConfig; onDone: () => void }) {
  const toast = useToast()
  const t = useT()
  const [access, setAccess] = React.useState(agent.access)
  const [folder, setFolder] = React.useState(tilde(agent.workdir))
  const [tools, setTools] = React.useState(agent.appTools)
  const [appId, setAppId] = React.useState(agent.app ?? "")
  const [confirm, setConfirm] = React.useState(agent.confirm)
  const [instructions, setInstructions] = React.useState(agent.instructions)
  const [busy, setBusy] = React.useState(false)
  const app = appId ? apps.find((a) => a.id === appId) : undefined
  async function save(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    const ok = (await store.setAccess(agent.id, { access, workdir: folder.trim() || null, app: appId || null, appTools: app?.mcp ? tools : [], instructions })) && (confirm === agent.confirm || (await store.setConfirm(agent.id, confirm)))
    setBusy(false)
    if (ok) {
      toast({ title: t("Akses {name} disimpan", { name: agent.name }), description: `${t(ACCESS[access].label)}${access !== "web" && folder.trim() ? ` · ${folder.trim()}` : ""}`, tone: "success" })
      onDone()
    }
  }
  return (
    <form onSubmit={save} className="grid gap-3 border-t border-border/70 pt-3 sm:grid-cols-[180px_1fr] sm:items-end">
      <Field label={t("Akses")} htmlFor={`acc-${agent.id}`}>
        <AccessSelect id={`acc-${agent.id}`} value={access} onChange={setAccess} />
      </Field>
      <Field label={t("Folder proyek")} htmlFor={`wd-${agent.id}`}>
        <Input id={`wd-${agent.id}`} className="font-mono text-xs" value={folder} disabled={access === "web"} onChange={(e) => setFolder(e.target.value)} placeholder="~/Documents/proyek" />
      </Field>
      <p className="text-xs text-muted-foreground sm:col-span-2">
        {t(ACCESS[access].note)}
        {access !== "web" && !folder.trim() && " " + t("Tanpa folder, agent bekerja di folder kosong miliknya sendiri.")}
        {access === "write" && " " + t("Dua agent tidak akan menulis ke folder yang sama bersamaan.")}
      </p>
      {access === "write" && (
        <label className="flex items-start gap-3 sm:col-span-2">
          <Switch checked={confirm} onCheckedChange={setConfirm} className="mt-0.5" />
          <span className="grid gap-0.5">
            <span className="text-sm">{t("Tanya dulu sebelum mengubah file")}</span>
            <span className="text-xs text-muted-foreground">
              {config.provider === "codex"
                ? t("Dengan ChatGPT (Codex), agent yang wajib bertanya hanya diberi akses baca dan menuliskan usulan perubahan, karena Codex belum punya cara bertanya yang aman.")
                : t("Setiap perubahan muncul sebagai kartu di chat dengan tombol Izinkan / Tolak. Tidak dijawab 30 menit = ditolak.")}
            </span>
          </span>
        </label>
      )}
      {apps.length > 0 && (
        <div className="grid gap-1.5 sm:col-span-2 sm:grid-cols-[180px_1fr] sm:items-center sm:gap-3">
          <Label htmlFor={`app-${agent.id}`}>{t("Aplikasi terhubung")}</Label>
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
              <SelectItem value="none">{t("Tidak ada")}</SelectItem>
              {apps.map((x) => (
                <SelectItem key={x.id} value={x.id}>
                  {x.name}
                  {x.mcp ? ` · ${t("punya tool")}` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      {app?.mcp && <AppToolsPicker key={app.id} app={app} value={tools} onChange={setTools} />}
      <div className="grid gap-1.5 sm:col-span-2">
        <Label htmlFor={`ins-${agent.id}`}>{t("Instruksi tambahan")}</Label>
        <Textarea
          id={`ins-${agent.id}`}
          value={instructions}
          maxLength={1000}
          rows={3}
          className="text-xs"
          onChange={(e) => setInstructions(e.target.value)}
          placeholder={t("mis. Jawab ringkas: berikan hasilnya saja tanpa penjelasan panjang.")}
        />
        <span className="text-xs text-muted-foreground">{t("Masuk ke system prompt agent ini di setiap tugas. Singkat lebih hemat token. {n}/1000", { n: instructions.length })}</span>
      </div>
      {app && !app.mcp && <p className="text-xs text-muted-foreground sm:col-span-2">{t("{app} belum punya server MCP, jadi belum ada tool yang bisa dipakai agent.", { app: app.name })}</p>}
      <div className="flex justify-end sm:col-span-2">
        <Button type="submit" disabled={busy}>
          {busy && <LoaderCircleIcon className="animate-spin" />}
          {t("Simpan")}
        </Button>
      </div>
    </form>
  )
}

/** Pilih model agent; "default" = ikut model bawaan di tab Settings. */
function ModelSelect({ id, config, value, onChange, size = "default", className, label }: { id: string; config: HarnessConfig; value: string | null; onChange: (m: string | null) => void; size?: "sm" | "default"; className?: string; label?: string }) {
  const t = useT()
  const models = PROVIDERS[config.provider].models
  const cur = value && models.some((m) => m.id === value) ? value : "default"
  return (
    <Select value={cur} onValueChange={(v) => onChange(v === "default" ? null : v)}>
      <SelectTrigger id={id} size={size} className={className} aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="default">{t("Bawaan ({model})", { model: modelName(config.provider, config.model) })}</SelectItem>
        {models.map((m) => (
          <SelectItem key={m.id} value={m.id} hint={t(m.note)}>
            {m.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/* ---------- memory per agent (Tahap 8a) ---------- */
const KIND_LABEL: Record<MemoryKind, string> = { fact: k("fakta"), pref: k("preferensi"), lesson: k("pelajaran") }

function MemoryList({ owner, title, store }: { owner: string; title: string; store: HarnessStore }) {
  const t = useT()
  const [rows, setRows] = React.useState<MemoryRow[] | null>(null)
  const [kind, setKind] = React.useState<MemoryKind>("pref")
  const [text, setText] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const load = React.useCallback(async () => setRows((await store.memories(owner)) ?? []), [store, owner])
  React.useEffect(() => {
    let live = true
    store.memories(owner).then((r) => live && setRows(r ?? []))
    return () => {
      live = false
    }
  }, [store, owner])

  async function add(e: React.FormEvent) {
    e.preventDefault()
    if (!text.trim()) return
    setBusy(true)
    if (await store.addMemory(owner, { kind, text: text.trim() })) setText("")
    setBusy(false)
    void load()
  }

  return (
    <div className="grid gap-2">
      <h4 className="text-xs font-bold text-muted-foreground">
        {title} {rows && <span className="font-normal">· {rows.length}/{MEMORY_PER_AGENT}</span>}
      </h4>
      {rows === null ? (
        <LoaderCircleIcon className="size-4 animate-spin text-muted-foreground" />
      ) : rows.length === 0 ? (
        <p className="text-xs text-muted-foreground">{t("Belum ada memory.")}</p>
      ) : (
        <ul className="grid gap-1">
          {rows.map((m) => (
            <li key={m.id} className="flex items-start gap-2 rounded-lg bg-background/60 px-2 py-1.5 text-xs">
              <Badge variant={m.kind === "pref" ? "soft" : m.kind === "lesson" ? "highlight" : "secondary"} className="shrink-0">
                {t(KIND_LABEL[m.kind])}
              </Badge>
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{m.text}</span>
              <span className="shrink-0 text-muted-foreground" title={t("Berapa kali dipakai")}>
                ×{m.uses}
              </span>
              <Button
                variant="ghost"
                size="icon-sm" className="size-6"
                aria-pressed={m.pinned}
                aria-label={m.pinned ? t("Lepas pin") : t("Pin (selalu diingat)")}
                title={m.pinned ? t("Lepas pin") : t("Pin (selalu diingat)")}
                onClick={async () => (await store.patchMemory(m.id, { pinned: !m.pinned })) && load()}
              >
                {m.pinned ? <PinOffIcon /> : <PinIcon />}
              </Button>
              <Button variant="ghost" size="icon-sm" className="size-6" aria-label={t("Hapus memory")} title={t("Hapus memory")} onClick={async () => (await store.deleteMemory(m.id)) && load()}>
                <Trash2Icon />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="flex flex-wrap items-center gap-2">
        <Select value={kind} onValueChange={(v) => setKind(v as MemoryKind)}>
          <SelectTrigger size="sm" className="w-[8.5rem]" aria-label={t("Jenis memory")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {MEMORY_KINDS.map((x) => (
              <SelectItem key={x} value={x}>
                {t(KIND_LABEL[x])}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input className="h-8 min-w-[12rem] flex-1 text-xs" value={text} maxLength={MEMORY_TEXT_MAX} onChange={(e) => setText(e.target.value)} placeholder={t("mis. pengguna mau laporan tanpa basa-basi")} aria-label={t("Teks memory")} />
        <Button type="submit" size="sm" variant="outline" disabled={!text.trim() || busy}>
          {busy ? <LoaderCircleIcon className="animate-spin" /> : <PlusIcon />}
          {t("Tambah")}
        </Button>
      </form>
    </div>
  )
}

function MemoryEditor({ agent, store, enabled }: { agent: AgentDTO; store: HarnessStore; enabled: boolean }) {
  const t = useT()
  return (
    <div className="grid gap-4 border-t border-border/70 pt-3">
      <p className="text-xs text-muted-foreground">
        {t("Agent menulis memory sendiri di akhir jawaban (maks 3 per tugas) dan membaca maks 6 yang paling relevan di tiap tugas. Yang dipin selalu didahulukan.")}
        {!enabled && " " + t("Memory agent sedang mati di tab Settings.")}
      </p>
      <MemoryList owner={agent.id} title={t("Memory {name}", { name: agent.name })} store={store} />
      {agent.kind === "orchestrator" && <MemoryList owner={TEAM} title={t("Memory tim (dibaca semua agent)")} store={store} />}
    </div>
  )
}

function AgentsTab({ store, apps, config }: { store: HarnessStore; apps: HarnessApp[]; config: HarnessConfig }) {
  useStore(store)
  const toast = useToast()
  const t = useT()
  const [f, setF] = React.useState({ name: "", role: "", skills: "", shirt: SHIRTS[0], access: "web" as AgentDTO["access"], workdir: "", model: null as string | null })
  const [busy, setBusy] = React.useState(false)
  const [editing, setEditing] = React.useState<string | null>(null)
  const [memFor, setMemFor] = React.useState<string | null>(null)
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
      model: f.model,
    })
    setBusy(false)
    if (ok) {
      toast({ title: t("{name} bergabung", { name: f.name.trim() }), description: t("Agent baru berjalan dari pintu ke kantor."), tone: "success" })
      setF({ name: "", role: "", skills: "", shirt: SHIRTS[(SHIRTS.indexOf(f.shirt) + 1) % SHIRTS.length], access: "web", workdir: "", model: null })
    }
  }

  return (
    <div className="grid gap-6">
      <ul className="grid grid-cols-1 gap-2">
        {store.agents.map((a) => {
          const status = agentStatus(store, a)
          return (
            <li key={a.id} className="grid min-w-0 grid-cols-1 gap-3 rounded-2xl bg-surface p-3 ring-1 ring-border/70">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <Portrait agent={a} className="size-10 shrink-0" />
                <span className="min-w-[11rem] flex-1 basis-0">
                  <span className="flex flex-wrap items-center gap-2">
                    <b className="text-sm">{a.name}</b>
                    <StatusDot status={status} />
                    <span className="text-xs text-muted-foreground">{t(STATUS_TXT[status])}</span>
                    {a.kind === "orchestrator" && <Badge variant="secondary">orchestrator</Badge>}
                    {a.app && <Badge variant="soft">{a.app}</Badge>}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {a.role} · @{a.name.toLowerCase()} · {a.skills.slice(0, 6).join(", ") || t("umum")}
                  </span>
                  <span className="mt-1 flex min-w-0 items-center gap-1.5 text-xs">
                    <Badge variant={a.access === "write" ? "highlight" : a.access === "read" ? "soft" : "secondary"}>{t(ACCESS[a.access].label)}</Badge>
                    {a.access === "write" && a.confirm && (
                      <Badge variant="outline" className="shrink-0" title={t("Tanya dulu sebelum mengubah file")}>
                        {t("tanya dulu")}
                      </Badge>
                    )}
                    {a.access !== "web" && <span className="truncate font-mono text-muted-foreground">{a.workdir ? tilde(a.workdir) : t("folder kosong")}</span>}
                    {a.appTools.length > 0 && <Badge variant="outline" className="shrink-0">{a.appTools.length} tool {apps.find((x) => x.id === a.app)?.name ?? a.app}</Badge>}
                  </span>
                </span>
                <div className="ml-auto flex shrink-0 items-center gap-1">
                  <ModelSelect
                    id={`model-${a.id}`}
                    size="sm"
                    className="mr-1 w-[8.5rem]"
                    label={t("Model {name}", { name: a.name })}
                    config={config}
                    value={a.model}
                    onChange={async (m) => {
                      if (await store.setModel(a.id, m)) toast({ title: t("Model {name}: {model}", { name: a.name, model: modelName(config.provider, agentModel(m, config).id) }), description: m ? undefined : t("Ikut model bawaan."), tone: "success" })
                    }}
                  />
                  <Button variant="ghost" size="icon-sm" aria-expanded={editing === a.id} onClick={() => setEditing(editing === a.id ? null : a.id)} aria-label={t("Akses & folder {name}", { name: a.name })} title={t("Akses & folder")}>
                    <FolderCogIcon />
                  </Button>
                  <Button variant="ghost" size="icon-sm" aria-expanded={memFor === a.id} onClick={() => setMemFor(memFor === a.id ? null : a.id)} aria-label={t("Memory {name}", { name: a.name })} title={t("Memory")}>
                    <BrainIcon />
                  </Button>
                  {/* Orchestrator tak bisa dijeda/dihapus: ruang kosong agar pilihan model tetap sejajar. */}
                  {a.kind === "orchestrator" && <span aria-hidden className="w-[4.25rem]" />}
                  {a.kind !== "orchestrator" && (
                    <Button variant="ghost" size="icon-sm" onClick={() => store.setPaused(a.id, !a.paused)} aria-label={a.paused ? t("Lanjutkan {name}", { name: a.name }) : t("Jeda {name}", { name: a.name })} title={a.paused ? t("Lanjutkan") : t("Jeda (tugas baru menunggu)")}>
                      {a.paused ? <PlayIcon /> : <PauseIcon />}
                    </Button>
                  )}
                  {a.kind !== "orchestrator" && (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      disabled={status === "working"}
                      onClick={async () => (await store.removeAgent(a.id)) && toast({ title: t("{name} dihapus", { name: a.name }) })}
                      aria-label={t("Hapus {name}", { name: a.name })}
                      title={status === "working" ? t("Masih bekerja") : t("Hapus")}
                    >
                      <Trash2Icon />
                    </Button>
                  )}
                </div>
              </div>
              {memFor === a.id && <MemoryEditor agent={a} store={store} enabled={config.memory} />}
              {editing === a.id && <AccessEditor key={`${a.access}:${a.workdir}:${a.appTools.join()}:${a.confirm}:${a.instructions}`} agent={a} apps={apps} store={store} config={config} onDone={() => setEditing(null)} />}
            </li>
          )
        })}
      </ul>
      <form onSubmit={add} className="grid gap-4 rounded-2xl border border-dashed border-border p-4">
        <h3 className="text-sm font-bold">{t("Agent baru")} {free > 0 ? <span className="font-normal text-muted-foreground">· {t("{n} meja kosong", { n: free })}</span> : <span className="font-normal text-destructive">· {t("semua meja terisi")}</span>}</h3>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={t("Nama")} htmlFor="n-name" hint={t("Dipakai untuk @nama di chat.")}>
            <Input id="n-name" value={f.name} maxLength={16} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Desain" aria-invalid={nameTaken || nameBad} />
          </Field>
          <Field label={t("Peran")} htmlFor="n-role">
            <Input id="n-role" value={f.role} maxLength={24} onChange={(e) => setF({ ...f, role: e.target.value })} placeholder="UI Designer" />
          </Field>
          <Field label={t("Keahlian")} htmlFor="n-skills" hint={t("Dipisah koma. Masuk ke prompt agent.")}>
            <Input id="n-skills" value={f.skills} onChange={(e) => setF({ ...f, skills: e.target.value })} placeholder="desain, figma, warna" />
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-[180px_180px_1fr]">
          <Field label="Model" htmlFor="n-model" hint={t("Bisa diganti kapan saja.")}>
            <ModelSelect id="n-model" config={config} value={f.model} onChange={(model) => setF({ ...f, model })} />
          </Field>
          <Field label={t("Akses")} htmlFor="n-access" hint={t(ACCESS[f.access].note)}>
            <AccessSelect id="n-access" value={f.access} onChange={(access) => setF({ ...f, access })} />
          </Field>
          <Field label={t("Folder proyek")} htmlFor="n-wd" hint={t("Path lengkap di Mac ini. Kosongkan untuk folder kosong milik agent.")}>
            <Input id="n-wd" className="font-mono text-xs" value={f.workdir} disabled={f.access === "web"} onChange={(e) => setF({ ...f, workdir: e.target.value })} placeholder="~/Documents/proyek" />
          </Field>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-muted-foreground">{t("Warna baju")}</span>
          {SHIRTS.map((s) => (
            <button key={s} type="button" onClick={() => setF({ ...f, shirt: s })} aria-label={t("Warna {c}", { c: s })} aria-pressed={f.shirt === s} className={cn("size-6 rounded-full ring-offset-2 ring-offset-background", f.shirt === s && "ring-2 ring-ring")} style={{ background: s }} />
          ))}
          <Button type="submit" className="ml-auto" disabled={!f.name.trim() || nameTaken || nameBad || free <= 0 || busy}>
            {busy && <LoaderCircleIcon className="animate-spin" />}
            {t("Tambah agent")}
          </Button>
        </div>
        {nameTaken && <p className="text-sm text-destructive">{t("Nama itu sudah dipakai.")}</p>}
        {nameBad && <p className="text-sm text-destructive">{t("Nama hanya huruf, angka, - atau _ tanpa spasi.")}</p>}
      </form>
    </div>
  )
}

function StartEditor({ app, busy, parse, onSave }: { app: HarnessApp; busy: boolean; parse: (cwd: string, cmd: string) => HarnessApp["start"] | null | false; onSave: (s: HarnessApp["start"] | null, stop: HarnessApp["stop"] | null) => void }) {
  const t = useT()
  const [cwd, setCwd] = React.useState(app.start?.cwd ?? app.stop?.cwd ?? "")
  const [cmd, setCmd] = React.useState(app.start ? joinCommand([app.start.command, ...app.start.args]) : "")
  const [stopCmd, setStopCmd] = React.useState(app.stop ? joinCommand([app.stop.command, ...app.stop.args]) : "")
  const st = parse(cwd, cmd)
  const stop = stopCmd.trim() ? parse(cwd, stopCmd) : null
  return (
    <div className="mt-3 grid gap-3 border-t border-border/70 pt-3 sm:grid-cols-2">
      <Field label={t("Folder")} htmlFor={`st-cwd-${app.id}`}>
        <Input id={`st-cwd-${app.id}`} className="font-mono" value={cwd} onChange={(e) => setCwd(e.target.value)} placeholder="~/Documents/proyek" />
      </Field>
      <Field label={t("Perintah")} htmlFor={`st-cmd-${app.id}`} hint={t("Diawali {cmds} atau path lengkap. Tanpa shell.", { cmds: START_COMMANDS.join(", ") })}>
        <Input id={`st-cmd-${app.id}`} className="font-mono" value={cmd} onChange={(e) => setCmd(e.target.value)} placeholder="bash scripts/dev.sh" />
      </Field>
      <Field label={t("Perintah matikan (opsional)")} htmlFor={`sp-cmd-${app.id}`} hint={t("Untuk layanan latar (launchd). Kosong = harness menghentikan proses di port aplikasi.")}>
        <Input id={`sp-cmd-${app.id}`} className="font-mono" value={stopCmd} onChange={(e) => setStopCmd(e.target.value)} placeholder="bash scripts/launchagent.sh uninstall" />
      </Field>
      <div className="flex justify-end gap-2 sm:col-span-2">
        {app.start && (
          <Button variant="ghost" disabled={busy} onClick={() => onSave(null, null)}>
            {t("Hapus start")}
          </Button>
        )}
        <Button disabled={busy || !st || stop === false} onClick={() => st && stop !== false && onSave(st, stop)}>
          {t("Simpan")}
        </Button>
      </div>
    </div>
  )
}

function AppsTab({ apps, onSaved }: { apps: HarnessApp[]; onSaved: (a: HarnessApp[]) => void }) {
  const toast = useToast()
  const t = useT()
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
  const [stopping, setStopping] = React.useState<string | null>(null)

  async function stopServer(a: HarnessApp) {
    setStopping(a.id)
    const res = await fetch(`/api/apps/${a.id}/stop`, { method: "POST" })
    const d = await res.json().catch(() => ({}))
    setStopping(null)
    if (!res.ok) return toast({ title: t("Gagal mematikan {app}", { app: a.name }), description: d.error ?? `HTTP ${res.status}`, tone: "error" })
    toast({ title: d.down ? t("{app} dimatikan", { app: a.name }) : t("Perintah matikan {app} dijalankan", { app: a.name }), description: d.down ? t("Nyalakan lagi dengan tombol Jalankan server di tab aplikasinya.") : t("Belum turun; cek lagi sebentar lagi."), tone: "success" })
  }

  async function save(next: HarnessApp[], done: string) {
    setBusy(true)
    const res = await fetch("/api/apps", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ apps: next }) })
    const d = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) {
      toast({ title: t("Gagal menyimpan"), description: d.error ?? `HTTP ${res.status}`, tone: "error" })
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
    if (await save([...apps, app], t("{app} ditambahkan ke panel tengah", { app: app.name }))) setF({ name: "", url: "http://127.0.0.1:", cwd: "", cmd: "" })
  }

  return (
    <div className="grid gap-6">
      <p className="text-sm text-muted-foreground">
        {t("Aplikasi web milikmu yang berjalan di Mac ini atau di server, dibuka sebagai tab di panel tengah. Tidak wajib: harness bisa dipakai tanpa aplikasi apa pun.")}
      </p>
      {apps.length > 0 ? (
        <ul className="grid gap-2">
          {apps.map((a, i) => (
            <li key={a.id} className="rounded-2xl bg-surface p-3 ring-1 ring-border/70">
              <div className="flex items-center gap-3">
              <span className="min-w-0 flex-1">
                <b className="text-sm">{a.name}</b>
                <span className="block truncate font-mono text-xs text-muted-foreground">{a.url}</span>
                <span className="block truncate font-mono text-[11px] text-muted-foreground/80">{a.start ? `start: ${joinCommand([a.start.command, ...a.start.args])}` : `start: ${t("belum diatur")}`}</span>
              </span>
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => setEditing(editing === a.id ? null : a.id)} aria-expanded={editing === a.id}>
                <PlayIcon />
                Start
              </Button>
              <Button variant="ghost" size="sm" disabled={busy || stopping !== null} onClick={() => stopServer(a)} title={a.stop ? `stop: ${joinCommand([a.stop.command, ...a.stop.args])}` : t("Hentikan proses di port aplikasi")}>
                {stopping === a.id ? <LoaderCircleIcon className="animate-spin" /> : <PowerIcon />}
                {t("Matikan")}
              </Button>
              <Button variant="ghost" size="icon-sm" disabled={busy} onClick={() => save(apps.filter((_, j) => j !== i), t("{app} dihapus dari panel", { app: a.name }))} aria-label={t("Hapus {name}", { name: a.name })} title={t("Hapus")}>
                <Trash2Icon />
              </Button>
              </div>
              {editing === a.id && (
                <StartEditor
                  app={a}
                  busy={busy}
                  parse={startOf}
                  onSave={async (st, stop) => {
                    const next = apps.map((x) => (x.id === a.id ? { ...x, start: st ?? undefined, stop: stop ?? undefined, hint: st ? hintOf(st) : x.hint } : x))
                    if (await save(next, st ? t("Perintah start {app} disimpan", { app: a.name }) : t("Perintah start {app} dihapus", { app: a.name }))) setEditing(null)
                  }}
                />
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-2xl bg-surface p-4 text-center text-sm text-muted-foreground ring-1 ring-border/70">{t("Belum ada aplikasi.")}</p>
      )}
      <form onSubmit={add} className="grid gap-4 rounded-2xl border border-dashed border-border p-4">
        <h3 className="text-sm font-bold">{t("Tambah aplikasi")}</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("Nama")} htmlFor="ap-name">
            <Input id="ap-name" value={f.name} maxLength={32} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Studio Foto" />
          </Field>
          <Field label="URL" htmlFor="ap-url" hint={t("Sebaiknya alamat 127.0.0.1 atau Tailscale, bukan publik.")}>
            <Input id="ap-url" className="font-mono" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} />
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("Folder aplikasi (opsional)")} htmlFor="ap-cwd">
            <Input id="ap-cwd" className="font-mono" value={f.cwd} onChange={(e) => setF({ ...f, cwd: e.target.value })} placeholder="~/Documents/proyek" />
          </Field>
          <Field label={t("Perintah start (opsional)")} htmlFor="ap-cmd" hint={newStart === false ? t("Isi folder dan perintahnya.") : t("Untuk tombol Jalankan server. Tanpa shell: && dan | tidak bisa.")}>
            <Input id="ap-cmd" className="font-mono" value={f.cmd} onChange={(e) => setF({ ...f, cmd: e.target.value })} placeholder="npm run dev" />
          </Field>
        </div>
        <div className="flex justify-end">
          <Button type="submit" disabled={busy || !f.name.trim() || !/^https?:\/\/.+/.test(f.url.trim()) || apps.length >= 12 || newStart === false}>
            <PlusIcon />
            {t("Tambah")}
          </Button>
        </div>
      </form>
    </div>
  )
}

const RUN_STATUS: Record<TaskDTO["status"], string> = { queued: k("antre"), running: k("berjalan"), done: k("selesai"), failed: k("gagal") }
const KIND_TXT: Record<TaskDTO["kind"], string | null> = { user: null, delegated: k("delegasi"), summary: k("rangkuman") }
const hhmm = (ms: number | null, locale: string) => (ms ? new Date(ms).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" }) : "—")
const dur = (a: number | null, b: number | null, lang: Lang) => {
  if (!a || !b) return "—"
  const s = Math.max(1, Math.round((b - a) / 1000))
  const u = lang === "en" ? "s" : "d"
  return s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}${u}` : `${s}${u}`
}

function RunsTab({ store }: { store: HarnessStore }) {
  useStore(store)
  const t = useT()
  const { lang } = useLang()
  const locale = useLocale()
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
          <SelectTrigger className="w-40" aria-label={t("Filter agent")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("Semua agent")}</SelectItem>
            {store.agents.map((a) => (
              <SelectItem key={a.id} value={a.id}>
                {a.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={statusF} onValueChange={setStatusF}>
          <SelectTrigger className="w-36" aria-label={t("Filter status")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("Semua status")}</SelectItem>
            {(Object.keys(RUN_STATUS) as TaskDTO["status"][]).map((st) => (
              <SelectItem key={st} value={st}>
                {t(RUN_STATUS[st])}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="ml-auto text-xs text-muted-foreground">
          {t("{n} dari {total} run", { n: rows.length, total: all.length })}
        </span>
      </div>

      {sel && <RunDetail key={sel.id} task={sel} store={store} onClose={() => setOpen(null)} />}

      <div className="overflow-x-auto">
        {rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">{all.length ? t("Tidak ada run yang cocok dengan filter.") : t("Belum ada run.")}</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr className="border-b border-border">
                <th className="py-2 pr-3 font-medium">#</th>
                <th className="py-2 pr-3 font-medium">{t("Tugas")}</th>
                <th className="py-2 pr-3 font-medium">Agent</th>
                <th className="py-2 pr-3 font-medium">Status</th>
                <th className="py-2 pr-3 font-medium">{t("Mulai")}</th>
                <th className="py-2 pr-3 font-medium">{t("Durasi")}</th>
                <th className="py-2 text-right font-medium">Token</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr
                  key={r.id}
                  tabIndex={0}
                  aria-selected={open === r.id}
                  onClick={() => setOpen(open === r.id ? null : r.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault()
                      setOpen(open === r.id ? null : r.id)
                    }
                  }}
                  className={cn("cursor-pointer border-b border-border/60 outline-none hover:bg-muted/50 focus-visible:bg-muted/60", open === r.id && "bg-muted/60")}
                >
                  <td className="py-2 pr-3 font-mono text-xs text-muted-foreground">{r.id}</td>
                  <td className="max-w-[260px] truncate py-2 pr-3">
                    {KIND_TXT[r.kind] && <span className="mr-1.5 font-mono text-[10px] text-muted-foreground">{t(KIND_TXT[r.kind]!)}</span>}
                    {r.title}
                  </td>
                  <td className="py-2 pr-3">{store.agent(r.agentId)?.name ?? "—"}</td>
                  <td className={cn("py-2 pr-3 font-mono text-xs", r.status === "failed" && "text-destructive")}>{r.status === "running" ? `${Math.floor(r.progress)}%` : t(RUN_STATUS[r.status])}</td>
                  <td className="py-2 pr-3 font-mono text-xs">{hhmm(r.startedAt, locale)}</td>
                  <td className="py-2 pr-3 font-mono text-xs">{dur(r.startedAt, r.endedAt, lang)}</td>
                  <td className="py-2 text-right font-mono text-xs">{r.tokensIn + r.tokensOut ? fmtTok(r.tokensIn + r.tokensOut) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <p className="text-xs text-muted-foreground">{t("Klik baris untuk melihat prompt, tool, file, dan log mentah. Log disimpan 30 hari.")}</p>
    </div>
  )
}

function RunDetail({ task: t, store, onClose }: { task: TaskDTO; store: HarnessStore; onClose: () => void }) {
  const toast = useToast()
  const tr = useT()
  const { lang } = useLang()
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
      toast({ title: tr("Log disalin"), tone: "success" })
    } catch {
      toast({ title: tr("Gagal menyalin"), tone: "error" })
    }
  }
  return (
    <section aria-label={tr("Detail run {id}", { id: t.id })} className="grid gap-3 rounded-2xl bg-surface p-4 ring-1 ring-border/70">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h4 className="truncate text-sm font-bold">
            <span className="mr-2 font-mono text-xs text-muted-foreground">#{t.id}</span>
            {t.title}
          </h4>
          <p className="mt-1 text-xs text-muted-foreground">
            {[agent?.name ?? t.agentId, tr(RUN_STATUS[t.status]), KIND_TXT[t.kind] && tr(KIND_TXT[t.kind]!), t.model && `${t.provider} · ${t.model}`, dur(t.startedAt, t.endedAt, lang) !== "—" && dur(t.startedAt, t.endedAt, lang), t.tokensIn + t.tokensOut ? tr("{a} masuk / {b} keluar", { a: fmtTok(t.tokensIn), b: fmtTok(t.tokensOut) }) : null, t.costUsd ? (t.costUsd < 0.001 ? "< $0.001" : `≈ $${t.costUsd.toFixed(3)}`) : null, t.parentId && tr("dari run #{id}", { id: t.parentId })]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <Button size="sm" variant="ghost" onClick={onClose}>
          {tr("Tutup")}
        </Button>
      </div>
      {t.error && <p className="text-sm text-destructive">{tr(t.error)}</p>}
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
              {tr("File diubah:")} <span className="font-mono text-foreground">{t.files.join(", ")}</span>
            </p>
          )}
        </div>
      )}
      {err ? (
        <p className="text-sm text-destructive">{tr("Gagal memuat log")}: {err}</p>
      ) : !data ? (
        <p className="text-sm text-muted-foreground">{tr("Memuat…")}</p>
      ) : (
        <>
          <details>
            <summary className="cursor-pointer text-xs font-medium text-muted-foreground">Prompt</summary>
            <pre className="mt-1.5 max-h-40 overflow-auto rounded-lg bg-background p-2.5 font-mono text-[11px] whitespace-pre-wrap">{data.prompt || tr("(kosong)")}</pre>
          </details>
          <div className="grid gap-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">{tr("Log mentah")}</span>
              {data.log && (
                <Button size="sm" variant="ghost" onClick={copy}>
                  {tr("Salin")}
                </Button>
              )}
            </div>
            {data.log ? (
              <pre className="max-h-72 overflow-auto rounded-lg bg-background p-2.5 font-mono text-[11px] leading-relaxed">{data.log}</pre>
            ) : (
              <p className="text-xs text-muted-foreground">{live ? tr("Log ditulis saat run selesai. Aktivitas langsung ada di chat.") : tr("Tidak ada log untuk run ini (run lama, sebelum log disimpan, atau lebih dari 30 hari).")}</p>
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

/* ---------- progres ke Obsidian (Tahap 8b) ---------- */
function ObsidianSection({ config, value, onChange, onSaved }: { config: HarnessConfig; value: HarnessConfig["obsidian"]; onChange: (v: HarnessConfig["obsidian"]) => void; onSaved: (c: HarnessConfig) => void }) {
  const toast = useToast()
  const t = useT()
  const [busy, setBusy] = React.useState<"save" | "flush" | null>(null)
  const dirty = JSON.stringify(value) !== JSON.stringify(config.obsidian)

  async function save() {
    setBusy("save")
    try {
      const d = await saveConfig({ ...config, obsidian: value })
      onSaved(d.config)
      toast({ title: t("Pengaturan Obsidian disimpan"), description: value.enabled ? t("Catatan ditulis 30 detik setelah tugas selesai.") : undefined, tone: "success" })
    } catch (e) {
      toast({ title: t("Gagal menyimpan"), description: (e as Error).message, tone: "error" })
    } finally {
      setBusy(null)
    }
  }

  async function flush() {
    setBusy("flush")
    try {
      const res = await fetch("/api/server/obsidian", { method: "POST" })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error ?? `HTTP ${res.status}`)
      toast({ title: t("Ditulis ke vault"), description: (d.files as string[]).join("\n"), tone: "success" })
    } catch (e) {
      toast({ title: t("Gagal menulis ke vault"), description: (e as Error).message, tone: "error" })
    } finally {
      setBusy(null)
    }
  }

  return (
    <section className="grid gap-3">
      <h3 className="text-sm font-bold">{t("Progres ke Obsidian")}</h3>
      <label className="flex items-center gap-3">
        <Switch checked={value.enabled} onCheckedChange={(v) => onChange({ ...value, enabled: v })} />
        <span className="text-sm">{t("Tulis catatan proyek dan log harian ke vault Obsidian")}</span>
      </label>
      <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
        <Field label={t("Folder vault")} htmlFor="ob-vault" hint={t("Folder yang berisi .obsidian/.")}>
          <Input id="ob-vault" className="font-mono text-xs" value={value.vault} placeholder="~/Documents/vault" onChange={(e) => onChange({ ...value, vault: e.target.value })} />
        </Field>
        <Field label={t("Folder catatan")} htmlFor="ob-folder" hint={t("Relatif di dalam vault.")}>
          <Input id="ob-folder" className="font-mono text-xs" value={value.folder} placeholder="10-Proyek" onChange={(e) => onChange({ ...value, folder: e.target.value })} />
        </Field>
      </div>
      <p className="text-xs text-muted-foreground">
        {t("Tanpa token: harness menulis sendiri dari data tugas. Catatan proyek {note} hanya diubah di antara penanda harness, jadi teksmu di luar penanda aman. Log harian {log} hanya ditambah di akhir.", { note: `${value.folder || "."}/denslab-harness.md`, log: `${value.folder || "."}/denslab-harness/log/` })}
      </p>
      <div className="flex justify-end gap-2">
        <Button variant="outline" disabled={busy !== null || dirty || !config.obsidian.enabled} onClick={flush} title={dirty ? t("Simpan dulu") : undefined}>
          {busy === "flush" && <LoaderCircleIcon className="animate-spin" />}
          {t("Tulis sekarang")}
        </Button>
        <Button disabled={!dirty || busy !== null || (value.enabled && !value.vault.trim())} onClick={save}>
          {busy === "save" && <LoaderCircleIcon className="animate-spin" />}
          {t("Simpan Obsidian")}
        </Button>
      </div>
    </section>
  )
}

function ServerTab({ config, onSaved }: { config: HarnessConfig; onSaved: (c: HarnessConfig) => void }) {
  const toast = useToast()
  const t = useT()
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
  // Obsidian punya tombol simpan sendiri; tombol mode hanya menyimpan sisanya.
  const dirty = JSON.stringify({ ...c, obsidian: config.obsidian }) !== JSON.stringify(config)
  const up = st ? t("{h}j {m}m", { h: Math.floor(st.uptime / 3600), m: Math.floor((st.uptime % 3600) / 60) }) : "…"
  const svc = !st ? "…" : st.service.managed ? "launchd" : st.service.installed ? t("terpasang, tidak dipakai") : st.platform === "darwin" ? t("belum dipasang") : "—"
  const awake = !st ? "…" : !st.awake.supported ? t("tidak tersedia") : !st.awake.enabled ? t("mati") : st.awake.active ? t("aktif · {n} tugas", { n: st.awake.running }) : t("siaga")

  async function save() {
    setBusy(true)
    try {
      const d = await saveConfig({ ...c, obsidian: config.obsidian })
      onSaved(d.config)
      toast({ title: t("Mode jalan disimpan"), description: c.mode === config.mode ? undefined : t("Pasang servicenya: {cmd}", { cmd: MODES[c.mode].cmd }), tone: "success" })
    } catch (e) {
      toast({ title: t("Gagal menyimpan"), description: (e as Error).message, tone: "error" })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid gap-6">
      <div className="grid gap-3 sm:grid-cols-4">
        {[
          ["Status", st === null ? "…" : st ? (st.prod ? t("berjalan") : t("berjalan (dev)")) : t("bermasalah")],
          [t("Uptime proses"), up],
          [t("Layanan latar"), svc],
          [t("Tahan tidur"), awake],
        ].map(([label, v]) => (
          <div key={label} className="rounded-2xl bg-surface p-3.5 ring-1 ring-border/70">
            <div className="text-xs text-muted-foreground">{label}</div>
            <div className="mt-1 font-mono text-sm font-semibold">{v}</div>
          </div>
        ))}
      </div>
      <section className="grid gap-3">
        <h3 className="text-sm font-bold">{t("Mode jalan")}</h3>
        <div role="radiogroup" aria-label={t("Mode jalan")} className="grid gap-3 sm:grid-cols-3">
          {(Object.keys(MODES) as ModeId[]).map((id) => (
            <Choice key={id} on={c.mode === id} onClick={() => setC({ ...c, mode: id })} className="p-3.5">
              <b>{MODES[id].label}</b>
              <span className="font-mono text-xs text-muted-foreground">{MODES[id].unit}</span>
              <span className="text-xs text-muted-foreground">{t(MODES[id].note)}</span>
            </Choice>
          ))}
        </div>
        {c.mode === "mac" && (
          <label className="flex items-center gap-3">
            <Switch checked={c.keepAwake} onCheckedChange={(v) => setC({ ...c, keepAwake: v })} />
            <span className="text-sm">{t("Tahan Mac tetap bangun selama ada tugas (caffeinate)")}</span>
          </label>
        )}
        {c.mode === "mac" && (
          <p className="text-xs text-muted-foreground">
            {t("Layar tetap boleh mati dan Mac tidur lagi setelah antrean kosong. Menutup lid tetap membuat Mac tidur, kecuali dicolok listrik dengan layar eksternal. Setelah bangun, harness melanjutkan antrean dan mengabari di chat. Bila server mati di tengah tugas, tugas itu diulang otomatis (maks 2 kali) dengan catatan agar agent memeriksa pekerjaan setengah jadi.")}
          </p>
        )}
        {c.mode === "vps" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("Alamat Tailscale")} htmlFor="sv-tail">
              <Input id="sv-tail" className="font-mono" value={c.tailnet} placeholder="harness.nama-tailnet.ts.net" onChange={(e) => setC({ ...c, tailnet: e.target.value })} />
            </Field>
            <Field label={t("Peran")} htmlFor="sv-role" hint={t("Standby mengambil alih bila primary mati (Tahap 8).")}>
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
        <span className="text-[#9aa8a5]"># {t("Pasang service {mode}", { mode: M.label })}{c.mode === "vps" ? ` (${t("Tahap 8")})` : ""}</span>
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
            <span className="text-[#9aa8a5]"># {t("lalu:")} scripts/service.sh status | logs | restart | uninstall</span>
          </>
        )}
        {c.mode === "vps" && (
          <>
            <br />
            <span className="text-[#ff9a1f]">$</span> tailscale serve --bg 4900
          </>
        )}
      </section>
      <ObsidianSection config={config} value={c.obsidian} onChange={(obsidian) => setC({ ...c, obsidian })} onSaved={onSaved} />
      {st && !st.prod && st.service.installed && (
        <p className="text-sm text-warning">{t("Layanan terpasang, tapi halaman ini dilayani server dev. Hentikan `npm run dev` lalu `scripts/service.sh restart` agar memakai layanan.")}</p>
      )}
      <div className="flex justify-end gap-2 border-t border-border pt-4">
        <Button disabled={!dirty || busy || (c.mode === "vps" && !c.tailnet.trim())} onClick={save}>
          {busy && <LoaderCircleIcon className="animate-spin" />}
          {t("Simpan mode")}
        </Button>
      </div>
    </div>
  )
}
