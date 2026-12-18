import { NextResponse } from "next/server"

import { startApp } from "@/lib/server/app-start"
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

/** Nyalakan server aplikasi dengan perintah `start` yang terdaftar. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return fail(403, "Origin tidak diizinkan")
  if (!(await hasSession())) return fail(401, "Sesi berakhir")
  const { id } = await ctx.params
  const app = listApps().find((a) => a.id === id)
  if (!app) return fail(404, "Aplikasi tidak ditemukan")
  if (!app.start) return fail(400, "Aplikasi ini belum punya perintah start. Atur di Settings → Aplikasi.")
  if (await up(app.url)) return fail(409, "{app} sudah berjalan", { app: app.name })
  const r = startApp(app.id, app.start, { dataDir: DATA_DIR, protect: [process.cwd(), DATA_DIR] })
  if (!r.ok) return fail(400, r.error)
  return NextResponse.json({ ok: true, pid: r.pid, log: r.log.replace(process.cwd() + "/", "") })
}
