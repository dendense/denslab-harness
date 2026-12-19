// Minta URL pratinjau untuk file di folder kerja agent (tombol "Pratinjau" di chat).
import fs from "node:fs"

import { NextResponse } from "next/server"
import { z } from "zod"

import { hasSession } from "@/lib/server/auth"
import { fail, sameOrigin } from "@/lib/server/http"
import { issuePreview, relInside } from "@/lib/server/preview"
import { resolveWorkdir } from "@/lib/server/runner"
import { getAgent } from "@/lib/server/store"

export const dynamic = "force-dynamic"

export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail(403, "Origin tidak diizinkan")
  if (!(await hasSession())) return fail(401, "Sesi berakhir")
  const parsed = z.object({ agentId: z.string().max(64), path: z.string().min(1).max(600) }).safeParse(await req.json().catch(() => null))
  if (!parsed.success) return fail(400, "Data tidak valid")
  const agent = getAgent(parsed.data.agentId)
  if (!agent) return fail(404, "Agent tidak ada")
  const wd = resolveWorkdir(agent)
  if (!wd.ok) return fail(400, wd.error)
  const rel = relInside(wd.path, parsed.data.path)
  if (!rel || !fs.existsSync(`${wd.path}/${rel}`)) return fail(404, "File tidak ada di folder kerja agent")
  const url = `/api/preview/${issuePreview(wd.path)}/${rel.split("/").map(encodeURIComponent).join("/")}`
  return NextResponse.json({ ok: true, url })
}
