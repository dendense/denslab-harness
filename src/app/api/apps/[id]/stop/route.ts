import { NextResponse } from "next/server"

import { stopApp } from "@/lib/server/app-start"
import { hasSession } from "@/lib/server/auth"
import { DATA_DIR } from "@/lib/server/db"
import { fail, sameOrigin } from "@/lib/server/http"
import { listApps } from "@/lib/server/store"

export const dynamic = "force-dynamic"

async function up(url: string) {
  try {
    const res = await fetch(url, { redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(2000) })
    await res.body?.cancel()
    return res.status < 500
  } catch {
    return false
  }
}

/** Matikan server aplikasi (perintah `stop` bila terdaftar, selain itu proses di port loopback-nya). */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return fail(403, "Origin tidak diizinkan")
  if (!(await hasSession())) return fail(401, "Sesi berakhir")
  const { id } = await ctx.params
  const app = listApps().find((a) => a.id === id)
  if (!app) return fail(404, "Aplikasi tidak ditemukan")
  if (!app.stop && !(await up(app.url))) return fail(409, "{app} sudah mati", { app: app.name })
  const selfPort = Number(new URL(req.url).port || 80)
  const r = await stopApp(app, { protect: [process.cwd(), DATA_DIR], selfPort, dataDir: DATA_DIR })
  if (!r.ok) return fail(400, r.error)
  // Beri waktu layanan launchd/next untuk benar-benar turun sebelum panel mengecek kesehatan lagi.
  for (let i = 0; i < 10 && (await up(app.url)); i++) await new Promise((res) => setTimeout(res, 500))
  return NextResponse.json({ ok: true, how: r.how, down: !(await up(app.url)) })
}
