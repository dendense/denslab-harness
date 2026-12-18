"use client"

import { LoaderCircleIcon } from "lucide-react"
import { useRouter } from "next/navigation"
import * as React from "react"

import { OfficeCanvas, useSimLoop } from "@/components/office/office-canvas"
import { ThemeToggle } from "@/components/theme-toggle"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { OfficeWorld } from "@/lib/office/world"
import { cn } from "@/lib/utils"

export function LoginForm({ provider, model, reason }: { provider: string; model: string; reason?: string }) {
  const router = useRouter()
  const [sim] = React.useState(() => new OfficeWorld({ demo: true }))
  useSimLoop(sim)
  const [pw, setPw] = React.useState("")
  const [err, setErr] = React.useState<string | null>(reason === "idle" ? "Panel dikunci otomatis karena tidak aktif." : null)
  const [busy, setBusy] = React.useState(false)
  const [lockedFor, setLockedFor] = React.useState(0)
  const [shake, setShake] = React.useState(0)

  React.useEffect(() => {
    if (lockedFor <= 0) return
    const t = setTimeout(() => {
      if (lockedFor === 1) setErr("Silakan coba lagi.")
      setLockedFor(lockedFor - 1)
    }, 1000)
    return () => clearTimeout(t)
  }, [lockedFor])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!pw || busy || lockedFor > 0) return
    setBusy(true)
    const res = await fetch("/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: pw }) }).catch(() => null)
    const d = res ? await res.json().catch(() => ({})) : { error: "Server tidak bisa dihubungi." }
    setBusy(false)
    if (res?.ok) {
      router.replace("/")
      router.refresh()
      return
    }
    setPw("")
    setShake((n) => n + 1)
    if (d.lockedFor) setLockedFor(d.lockedFor)
    else setErr(d.error ?? "Gagal masuk.")
  }

  return (
    <div className="grid min-h-dvh place-items-center p-4 sm:p-6">
      <div className="grid w-full max-w-[1000px] overflow-hidden rounded-[28px] bg-card shadow-panel ring-1 ring-border/60 md:min-h-[560px] md:grid-cols-[1.15fr_1fr]">
        <div className="relative hidden bg-[#1b1f1e] md:block">
          <OfficeCanvas sim={sim} fit="cover" labels={false} className="absolute inset-0 opacity-85" />
          <div className="absolute inset-x-7 bottom-6 text-[#ecf2f0]">
            <div className="font-mono text-[11px] tracking-[0.06em] text-[#9aa8a5] uppercase">Denslab Harness</div>
            <h2 className="mt-1.5 text-[30px] leading-[1.1] font-bold tracking-[-0.035em] [text-shadow:0_2px_12px_rgb(0_0_0/0.5)]">
              Tim agent kamu
              <br />
              sudah di kantor.
            </h2>
          </div>
        </div>
        <form
          key={shake}
          onSubmit={submit}
          className={cn("flex flex-col justify-center gap-5 px-8 py-12 sm:px-11", shake > 0 && "animate-[dh-shake_.4s]")}
          style={{ ["--tw" as string]: 0 }}
        >
          <div className="flex items-start justify-between">
            <div>
              <div className="font-mono text-[11px] tracking-[0.06em] text-muted-foreground uppercase">Panel terkunci</div>
              <h1 className="mt-1 text-[26px] font-bold tracking-[-0.03em]">Masuk ke harness</h1>
            </div>
            <ThemeToggle />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="pw">Password panel</Label>
            <Input id="pw" type="password" autoComplete="current-password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Password dari instalasi" aria-invalid={Boolean(err) && reason !== "idle"} aria-describedby="pw-err" />
            <p id="pw-err" role="alert" className={cn("min-h-5 text-sm", reason === "idle" && err?.startsWith("Panel") ? "text-muted-foreground" : "text-destructive")}>
              {lockedFor > 0 ? `Terlalu banyak percobaan. Tunggu ${lockedFor} detik.` : err}
            </p>
          </div>
          <Button type="submit" disabled={busy || lockedFor > 0 || !pw}>
            {busy && <LoaderCircleIcon className="animate-spin" />}
            Masuk
          </Button>
          <p className="text-sm text-muted-foreground">
            Lupa password? Jalankan <span className="font-mono text-[13px]">npm run reset-password</span> di folder harness.
          </p>
          <p className="text-sm text-muted-foreground">
            Provider: <b className="text-foreground">{provider}</b> · model <span className="font-mono">{model}</span>
          </p>
        </form>
      </div>
      <style>{`@keyframes dh-shake{20%,60%{transform:translateX(-6px)}40%,80%{transform:translateX(6px)}}`}</style>
    </div>
  )
}
