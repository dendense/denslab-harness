// Baca dan ubah konfigurasi dari Settings. Ganti password wajib menyertakan password lama.
import { NextResponse } from "next/server"
import { z } from "zod"

import { PASSWORD_MIN, configSchema } from "@/lib/config"
import { checkPassword, hasSession, readConfig, setPassword, writeConfig } from "@/lib/server/auth"
import { fail, sameOrigin } from "@/lib/server/http"
import { orchestrator, updateAgent } from "@/lib/server/store"
import { pump, syncAwake } from "@/lib/server/runner"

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
  if (parsed.data.password) {
    if (!checkPassword(parsed.data.password.current)) return fail(401, "Password lama salah")
    setPassword(parsed.data.password.next)
  }
  writeConfig(parsed.data.config)
  syncAwake()
  const orch = orchestrator()
  if (orch && orch.name !== parsed.data.config.orch) updateAgent(orch.id, { name: parsed.data.config.orch })
  pump() // batas paralel bisa naik
  return NextResponse.json({ ok: true, config: parsed.data.config, relogin: Boolean(parsed.data.password) })
}
