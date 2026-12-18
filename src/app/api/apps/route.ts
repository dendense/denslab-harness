// Daftar aplikasi web yang dibuka di panel tengah (Settings → Aplikasi).
import { NextResponse } from "next/server"
import { z } from "zod"

import { appsSchema } from "@/lib/config"
import { hasSession } from "@/lib/server/auth"
import { fail, sameOrigin } from "@/lib/server/http"
import { listApps, saveApps } from "@/lib/server/store"

export const dynamic = "force-dynamic"

export async function GET() {
  if (!(await hasSession())) return fail(401, "Sesi berakhir")
  return NextResponse.json({ ok: true, apps: listApps() })
}

export async function PUT(req: Request) {
  if (!sameOrigin(req)) return fail(403, "Origin tidak diizinkan")
  if (!(await hasSession())) return fail(401, "Sesi berakhir")
  const parsed = z.object({ apps: appsSchema }).safeParse(await req.json().catch(() => null))
  if (!parsed.success) return fail(400, parsed.error.issues[0]?.message ?? "Data tidak valid")
  const ids = parsed.data.apps.map((a) => a.id)
  if (new Set(ids).size !== ids.length) return fail(400, "Id aplikasi kembar")
  saveApps(parsed.data.apps)
  return NextResponse.json({ ok: true, apps: parsed.data.apps })
}
