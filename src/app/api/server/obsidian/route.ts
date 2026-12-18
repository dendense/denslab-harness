// "Tulis sekarang" untuk progres Obsidian (Tahap 8b).
import { NextResponse } from "next/server"

import { hasSession, readConfig } from "@/lib/server/auth"
import { fail, sameOrigin } from "@/lib/server/http"
import { flushObsidian } from "@/lib/server/obsidian-sync"
import { tildify } from "@/lib/server/workdir"

export const dynamic = "force-dynamic"

export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail(403, "Origin tidak diizinkan")
  if (!(await hasSession())) return fail(401, "Sesi berakhir")
  if (!readConfig().obsidian.enabled) return fail(400, "Sinkron Obsidian belum aktif")
  const r = await flushObsidian()
  if (!r.ok) return fail(400, r.error)
  return NextResponse.json({ ok: true, files: r.files.map((f) => tildify(f)) })
}
