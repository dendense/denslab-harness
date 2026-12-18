"use client"

import { CheckIcon, LoaderCircleIcon, TriangleAlertIcon, XIcon } from "lucide-react"
import { useRouter } from "next/navigation"
import * as React from "react"

import { Brand } from "@/components/brand"
import { Stepper, StepperNav, StepperPanel, useStepper, type StepDef } from "@/components/dens-pro/stepper/stepper"
import { useToast } from "@/components/dens-pro/toast/toast"
import { ThemeToggle } from "@/components/theme-toggle"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { DEFAULT_CONFIG, MODES, PASSWORD_MIN, PROVIDERS, type HarnessConfig, type ModeId, type ProviderId } from "@/lib/config"
import { cn } from "@/lib/utils"

interface Check {
  id: string
  label: string
  detail: string
  ok: boolean
}

function strength(p: string) {
  if (!p) return 0
  let s = 0
  if (p.length >= PASSWORD_MIN) s++
  if (/[A-Z]/.test(p) && /[a-z]/.test(p)) s++
  if (/\d/.test(p)) s++
  if (/[^A-Za-z0-9]/.test(p) || p.length >= 16) s++
  return Math.max(1, s)
}
const STRENGTH_COLOR = ["", "bg-destructive", "bg-highlight", "bg-brand", "bg-success"]

export function Choice({ on, onClick, children, className }: { on: boolean; onClick: () => void; children: React.ReactNode; className?: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onClick}
      className={cn(
        "grid gap-2 rounded-2xl border-[1.5px] bg-surface p-4 text-left transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40",
        on ? "border-primary bg-primary/[0.06]" : "border-border hover:border-input",
        className
      )}
    >
      {children}
    </button>
  )
}

export function ProviderLogo({ id, className }: { id: ProviderId; className?: string }) {
  const p = PROVIDERS[id]
  return (
    <span className={cn("grid size-9 place-items-center rounded-xl font-mono text-sm font-bold text-white", className)} style={{ background: p.color }}>
      {p.letter}
    </span>
  )
}

export function SetupWizard() {
  const router = useRouter()
  const toast = useToast()
  const [cfg, setCfg] = React.useState<HarnessConfig>(DEFAULT_CONFIG)
  const [pw, setPw] = React.useState({ a: "", b: "" })
  const [checks, setChecks] = React.useState<Check[] | null>(null)
  const [platform, setPlatform] = React.useState<string>("")
  const set = <K extends keyof HarnessConfig>(k: K, v: HarnessConfig[K]) => setCfg((c) => ({ ...c, [k]: v }))

  React.useEffect(() => {
    fetch("/api/setup/check")
      .then((r) => r.json())
      .then((d) => {
        if (d.ok) {
          setChecks(d.checks)
          setPlatform(d.platform)
          if (d.platform === "linux") setCfg((c) => ({ ...c, mode: "vps" }))
          const has = (id: string) => d.checks.find((c: Check) => c.id === id)?.ok
          if (!has("claude") && has("codex")) setCfg((c) => ({ ...c, provider: "codex", model: PROVIDERS.codex.models[0].id }))
        } else router.replace("/login")
      })
      .catch(() => setChecks([]))
  }, [router])

  const cliOk = (id: ProviderId) => checks?.find((c) => c.id === id)?.ok ?? false
  const pwOk = pw.a.length >= PASSWORD_MIN && pw.a === pw.b

  const steps: StepDef[] = [
    {
      id: "check",
      title: "Cek sistem",
      validate: () => {
        if (!checks) return "Tunggu pemeriksaan selesai."
        const bad = checks.filter((c) => (c.id === "node" || c.id === "sqlite") && !c.ok)
        if (bad.length) return `${bad.map((b) => b.label).join(", ")} belum siap.`
      },
    },
    { id: "provider", title: "Provider" },
    { id: "model", title: "Model" },
    {
      id: "password",
      title: "Password",
      validate: () => (pwOk ? undefined : pw.a.length < PASSWORD_MIN ? `Password minimal ${PASSWORD_MIN} karakter.` : "Kedua password belum sama."),
    },
    {
      id: "team",
      title: "Tim",
      validate: () => (!cfg.orch.trim() ? "Nama orchestrator wajib diisi." : !/^[\p{L}\d_-]+$/u.test(cfg.orch.trim()) ? "Nama orchestrator tanpa spasi (huruf, angka, - atau _)." : undefined),
    },
    { id: "mode", title: "Mode jalan", validate: () => (cfg.mode === "vps" && !cfg.tailnet.trim() ? "Isi alamat Tailscale untuk mode VPS." : undefined) },
    { id: "summary", title: "Ringkasan" },
  ]

  async function finish() {
    const res = await fetch("/api/setup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ config: cfg, password: pw.a }) })
    const d = await res.json().catch(() => ({}))
    if (!res.ok) {
      toast({ title: "Instalasi gagal", description: d.error ?? `HTTP ${res.status}`, tone: "error" })
      return
    }
    setPw({ a: "", b: "" })
    toast({ title: "Instalasi selesai", description: "Masuk dengan password yang baru dibuat.", tone: "success" })
    router.replace("/login")
  }

  const P = PROVIDERS[cfg.provider]
  const M = MODES[cfg.mode]
  const s = strength(pw.a)

  return (
    <div className="grid min-h-dvh place-items-center p-4 sm:p-6">
      <div className="w-full max-w-[820px] overflow-hidden rounded-[28px] bg-card shadow-panel ring-1 ring-border/60">
        <Stepper steps={steps} onComplete={finish}>
          <header className="border-b border-border/70 px-6 pt-6 pb-5 sm:px-8">
            <div className="flex items-center justify-between">
              <Brand />
              <ThemeToggle />
            </div>
            <h1 className="mt-5 text-[28px] leading-tight font-bold tracking-[-0.03em]">Siapkan harness kamu</h1>
            <p className="mt-1 text-sm text-muted-foreground">Sekali saja. Semua pilihan bisa diubah nanti di Settings.</p>
            <StepperNav className="mt-5" />
          </header>
          <div className="min-h-[340px] px-6 py-6 sm:px-8">
            <StepperPanel id="check">
              <p className="mb-3 text-sm text-muted-foreground">Harness berjalan di {platform === "linux" ? "server ini" : "Mac kamu"}, hanya di 127.0.0.1:4900.</p>
              {!checks ? (
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  <LoaderCircleIcon className="size-4 animate-spin" /> Memeriksa…
                </p>
              ) : (
                <ul className="divide-y divide-dashed divide-border font-mono text-[13px]">
                  {checks.map((c) => (
                    <li key={c.id} className="flex items-center gap-3 py-2.5">
                      {c.ok ? <CheckIcon className="size-4 text-success" /> : c.id === "claude" || c.id === "codex" ? <TriangleAlertIcon className="size-4 text-highlight" /> : <XIcon className="size-4 text-destructive" />}
                      <span className="font-sans font-semibold">{c.label}</span>
                      <span className="truncate text-muted-foreground">{c.detail}</span>
                    </li>
                  ))}
                </ul>
              )}
              {checks && !cliOk("claude") && !cliOk("codex") && <p className="mt-3 text-sm text-highlight">Belum ada CLI agent. Harness tetap bisa dipasang; agent baru bisa bekerja setelah Claude Code atau Codex CLI terpasang.</p>}
            </StepperPanel>

            <StepperPanel id="provider">
              <p className="mb-4 text-sm text-muted-foreground">Satu provider untuk semua agent, agar sisa limit mudah dibaca.</p>
              <div role="radiogroup" aria-label="Provider" className="grid gap-3 sm:grid-cols-2">
                {(Object.keys(PROVIDERS) as ProviderId[]).map((id) => {
                  const p = PROVIDERS[id]
                  return (
                    <Choice key={id} on={cfg.provider === id} onClick={() => setCfg((c) => ({ ...c, provider: id, model: p.models[0].id }))}>
                      <div className="flex items-center gap-3">
                        <ProviderLogo id={id} />
                        <b className="text-base">{p.label}</b>
                        {checks && <Badge variant={cliOk(id) ? "soft" : "secondary"} className="ml-auto">{cliOk(id) ? "terpasang" : "belum terpasang"}</Badge>}
                      </div>
                      <span className="text-sm text-muted-foreground">
                        Lewat <b className="text-foreground">{p.cli}</b> memakai akun {p.label} kamu atau API key. Harness tidak menyimpan key.
                      </span>
                      <span className="font-mono text-xs text-muted-foreground">{p.models.map((m) => m.name).join(" · ")}</span>
                    </Choice>
                  )
                })}
              </div>
            </StepperPanel>

            <StepperPanel id="model">
              <p className="mb-4 text-sm text-muted-foreground">Dipakai orchestrator dan agent baru. Tiap agent bisa punya model sendiri.</p>
              <div role="radiogroup" aria-label="Model" className="grid gap-2.5">
                {P.models.map((m) => (
                  <Choice key={m.id} on={cfg.model === m.id} onClick={() => set("model", m.id)} className="flex items-center gap-3 py-3">
                    <span className={cn("size-[18px] shrink-0 rounded-full border-2", cfg.model === m.id ? "border-[5px] border-primary" : "border-input")} />
                    <span>
                      <b>{m.name}</b>
                      <span className="block text-sm text-muted-foreground">{m.note}</span>
                    </span>
                    <Badge variant="secondary" className="ml-auto font-mono">
                      {m.id}
                    </Badge>
                  </Choice>
                ))}
              </div>
            </StepperPanel>

            <StepperPanel id="password">
              <p className="mb-4 text-sm text-muted-foreground">Diminta setiap membuka dashboard. Disimpan sebagai hash scrypt, tidak pernah dikirim ke agent.</p>
              <div className="grid max-w-[420px] gap-4">
                <div className="grid gap-1.5">
                  <Label htmlFor="pw-a">Password</Label>
                  <Input id="pw-a" type="password" autoComplete="new-password" value={pw.a} onChange={(e) => setPw({ ...pw, a: e.target.value })} placeholder={`Minimal ${PASSWORD_MIN} karakter`} aria-invalid={pw.a.length > 0 && pw.a.length < PASSWORD_MIN} />
                  <div className="mt-1 flex gap-1" aria-hidden>
                    {[0, 1, 2, 3].map((i) => (
                      <i key={i} className={cn("h-1 flex-1 rounded-full bg-muted", i < s && STRENGTH_COLOR[s])} />
                    ))}
                  </div>
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="pw-b">Ulangi password</Label>
                  <Input id="pw-b" type="password" autoComplete="new-password" value={pw.b} onChange={(e) => setPw({ ...pw, b: e.target.value })} aria-invalid={pw.b.length > 0 && pw.a !== pw.b} />
                </div>
                <p className={cn("text-sm", pwOk ? "text-muted-foreground" : "text-destructive")} aria-live="polite">
                  {pw.a.length < PASSWORD_MIN ? `Minimal ${PASSWORD_MIN} karakter (${pw.a.length}/${PASSWORD_MIN}).` : pw.a !== pw.b ? "Kedua password belum sama." : "Password cocok."}
                </p>
              </div>
            </StepperPanel>

            <StepperPanel id="team">
              <p className="mb-4 text-sm text-muted-foreground">Orchestrator menerima perintahmu dari chat. Nanti kamu bisa menambah agent dan aplikasi web sendiri dari Settings.</p>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="orch">Nama orchestrator</Label>
                  <Input id="orch" value={cfg.orch} maxLength={24} onChange={(e) => set("orch", e.target.value)} />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="par">Agent paralel maks: {cfg.parallel}</Label>
                  <input id="par" type="range" min={1} max={5} value={cfg.parallel} onChange={(e) => set("parallel", Number(e.target.value))} className="mt-3 accent-[var(--primary)]" />
                  <span className="text-xs text-muted-foreground">Semua agent memakai limit akun yang sama.</span>
                </div>
              </div>
              <p className="mt-4 text-sm text-muted-foreground">
                Agent bawaan: <b className="text-foreground">{cfg.orch || "Dens"}</b> (orchestrator), Kode, dan Riset.
              </p>
            </StepperPanel>

            <StepperPanel id="mode">
              <p className="mb-4 text-sm text-muted-foreground">Di mana harness hidup. Bisa dipindah lewat Settings → Server.</p>
              <div role="radiogroup" aria-label="Mode jalan" className="grid gap-3 sm:grid-cols-3">
                {(Object.keys(MODES) as ModeId[]).map((id) => (
                  <Choice key={id} on={cfg.mode === id} onClick={() => set("mode", id)}>
                    <b>{MODES[id].label}</b>
                    <Badge variant="secondary" className="font-mono">
                      {MODES[id].sub}
                    </Badge>
                    <span className="text-sm text-muted-foreground">{MODES[id].note}</span>
                  </Choice>
                ))}
              </div>
              <div className="mt-5">
                {cfg.mode === "mac" && (
                  <label className="flex items-center gap-3">
                    <Switch checked={cfg.keepAwake} onCheckedChange={(v) => set("keepAwake", v)} />
                    <span>
                      <b className="text-sm">Tahan Mac tetap bangun selama ada tugas</b>
                      <span className="block text-sm text-muted-foreground">caffeinate aktif hanya saat agent bekerja. Layar tetap boleh mati; lid ditutup tetap tidur.</span>
                    </span>
                  </label>
                )}
                {cfg.mode === "vps" && (
                  <div className="grid gap-1.5 sm:max-w-sm">
                    <Label htmlFor="tail">Alamat Tailscale</Label>
                    <Input id="tail" className="font-mono" placeholder="harness.nama-tailnet.ts.net" value={cfg.tailnet} onChange={(e) => set("tailnet", e.target.value)} />
                    <span className="text-xs text-muted-foreground">Harness tetap 127.0.0.1, dibuka lewat tailscale serve.</span>
                  </div>
                )}
                {cfg.mode === "manual" && <p className="text-sm text-highlight">Mode manual tidak dijaga launchd/systemd: server berhenti saat terminal ditutup atau Mac tidur.</p>}
              </div>
            </StepperPanel>

            <StepperPanel id="summary">
              <dl className="grid grid-cols-[150px_1fr] gap-x-4 gap-y-2.5 text-sm">
                <dt className="text-muted-foreground">Provider</dt>
                <dd className="font-semibold">
                  {P.label} lewat {P.cli}
                </dd>
                <dt className="text-muted-foreground">Model default</dt>
                <dd className="font-mono">{cfg.model}</dd>
                <dt className="text-muted-foreground">Password</dt>
                <dd>{"•".repeat(Math.min(pw.a.length, 14))}</dd>
                <dt className="text-muted-foreground">Orchestrator</dt>
                <dd className="font-semibold">
                  {cfg.orch} · maks {cfg.parallel} agent paralel
                </dd>
                <dt className="text-muted-foreground">Mode jalan</dt>
                <dd className="font-semibold">
                  {M.label} · {M.sub}
                  {cfg.mode === "mac" && cfg.keepAwake ? " · tahan tidur saat ada tugas" : cfg.mode === "vps" ? ` · ${cfg.tailnet}` : ""}
                </dd>
              </dl>
              {cfg.mode !== "manual" && (
                <div className="mt-5 rounded-xl bg-[#0f1716] p-4 font-mono text-[12.5px] leading-relaxed text-[#c0ebd7]">
                  <span className="text-[#9aa8a5]"># Setelah ini, agar harness jalan terus (Tahap 7):</span>
                  <br />
                  <span className="text-[#ff9a1f]">$</span> {M.cmd}
                </div>
              )}
            </StepperPanel>
            <WizardFooter />
          </div>
        </Stepper>
      </div>
    </div>
  )
}

function WizardFooter() {
  const { steps, index, checking, next, back } = useStepper()
  const last = index === steps.length - 1
  return (
    <div className="mt-6 flex items-center gap-2 border-t border-border/70 pt-4">
      <span className="font-mono text-xs text-muted-foreground">
        Langkah {index + 1} dari {steps.length}
      </span>
      <div className="ml-auto flex gap-2">
        {index > 0 && (
          <Button variant="ghost" onClick={back} disabled={checking}>
            Kembali
          </Button>
        )}
        <Button onClick={() => void next()} disabled={checking}>
          {checking && <LoaderCircleIcon className="animate-spin" />}
          {last ? "Selesai & buka panel" : "Lanjut"}
        </Button>
      </div>
    </div>
  )
}
