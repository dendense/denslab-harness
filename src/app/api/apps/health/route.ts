// Cek apakah tiap aplikasi hidup. Dicek dari server agar tidak terganjal CORS.
import { NextResponse } from "next/server"

import { hasSession } from "@/lib/server/auth"
import { fail } from "@/lib/server/http"
import { listApps } from "@/lib/server/store"

export const dynamic = "force-dynamic"

async function up(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { method: "GET", redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(2000) })
    await res.body?.cancel()
    return res.status < 500
  } catch {
    return false
  }
}

export async function GET() {
  if (!(await hasSession())) return fail(401, "Sesi berakhir")
  const apps = listApps()
  const results = await Promise.all(apps.map((a) => up(a.url)))
  return NextResponse.json({ ok: true, health: Object.fromEntries(apps.map((a, i) => [a.id, results[i]])) })
}
