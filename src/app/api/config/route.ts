// Baca dan ubah konfigurasi dari Settings. Ganti password wajib menyertakan password lama.
import { NextResponse } from "next/server"
import { z } from "zod"

import { PASSWORD_MIN, configSchema } from "@/lib/config"
import { checkPassword, hasSession, readConfig, setPassword, writeConfig } from "@/lib/server/auth"
import { DATA_DIR } from "@/lib/server/db"
import { fail, sameOrigin } from "@/lib/server/http"
import { checkVault } from "@/lib/server/obsidian"
import { listAgents, orchestrator, setAgentSession, updateAgent } from "@/lib/server/store"
import { isRunning, pump, syncAwake } from "@/lib/server/runner"

export const dynamic = "force-dynamic"

export async function GET() {
  if (!(await hasSession())) return fail(401, "Sesi berakhir")
  return NextResponse.json({ ok: true, config: readConfig() })
}

const body = z.object({
  config: configSchema,
  password: z.object({ current: z.string().min(1).max(200), next: z.string().min(PASSWORD_MIN).max(200) }).optional(),
})

export async function PUT(req: Request) {
  if (!sameOrigin(req)) return fail(403, "Origin tidak diizinkan")
  if (!(await hasSession())) return fail(401, "Sesi berakhir")
  const parsed = body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return fail(400, parsed.error.issues[0]?.message ?? "Data tidak valid")
  const obs = parsed.data.config.obsidian
  if (obs.enabled) {
    const v = checkVault(obs.vault, obs.folder, { protect: [process.cwd(), DATA_DIR] })
    if (!v.ok) return fail(400, v.error)
  }
  if (parsed.data.password) {
    if (!checkPassword(parsed.data.password.current)) return fail(401, "Password lama salah")
    setPassword(parsed.data.password.next)
  }
  const prevLang = readConfig().lang
  writeConfig(parsed.data.config)
  // Sesi CLI yang dilanjutkan cenderung tetap memakai bahasa lama, jadi ganti bahasa = percakapan baru.
  if (prevLang !== parsed.data.config.lang) for (const a of listAgents()) if (a.hasSession && !isRunning(a.id)) setAgentSession(a.id, null, null)
  syncAwake()
  const orch = orchestrator()
  if (orch && orch.name !== parsed.data.config.orch) updateAgent(orch.id, { name: parsed.data.config.orch })
  pump() // batas paralel bisa naik
  return NextResponse.json({ ok: true, config: parsed.data.config, relogin: Boolean(parsed.data.password) })
}
