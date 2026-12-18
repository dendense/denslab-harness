// Simpan hasil wizard instalasi. Hanya bisa sekali: setelah ada password, route ini menolak.
import { NextResponse } from "next/server"
import { z } from "zod"

import { PASSWORD_MIN, configSchema } from "@/lib/config"
import { isConfigured, setPassword, writeConfig } from "@/lib/server/auth"
import { fail, sameOrigin } from "@/lib/server/http"
import { seedDefaultAgents } from "@/lib/server/store"

const body = z.object({ config: configSchema, password: z.string().min(PASSWORD_MIN).max(200) })

export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail(403, "Origin tidak diizinkan")
  if (isConfigured()) return fail(409, "Harness sudah dikonfigurasi. Pakai Settings atau npm run reset-password.")
  const parsed = body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return fail(400, parsed.error.issues[0]?.message ?? "Data tidak valid")
  writeConfig(parsed.data.config)
  seedDefaultAgents(parsed.data.config.orch)
  setPassword(parsed.data.password)
  return NextResponse.json({ ok: true })
}
