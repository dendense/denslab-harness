// Tambah agent pekerja baru.
import { NextResponse } from "next/server"
import { z } from "zod"

import { PROVIDERS } from "@/lib/config"
import { hasSession, readConfig } from "@/lib/server/auth"
import { DATA_DIR } from "@/lib/server/db"
import { fail, sameOrigin } from "@/lib/server/http"
import { createAgent, listAgents, listApps } from "@/lib/server/store"
import { checkWorkdir } from "@/lib/server/workdir"

const color = z.string().regex(/^#[0-9a-f]{6}$/i)
const body = z.object({
  name: z.string().trim().min(1).max(16).regex(/^[\p{L}\d_-]+$/u, "Nama hanya huruf, angka, - atau _ (dipakai untuk @nama)"),
  role: z.string().trim().max(24).default("Agent"),
  skills: z.array(z.string().trim().toLowerCase().min(1).max(24)).max(20).default([]),
  shirt: color,
  hair: color,
  skin: color,
  access: z.enum(["web", "read", "write"]).default("web"),
  workdir: z.string().max(400).nullable().default(null),
  app: z.string().regex(/^[a-z0-9-]{1,32}$/).nullable().default(null),
  model: z.string().max(40).nullable().default(null),
})

export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail(403, "Origin tidak diizinkan")
  if (!(await hasSession())) return fail(401, "Sesi berakhir")
  const parsed = body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return fail(400, parsed.error.issues[0]?.message ?? "Data tidak valid")
  const d = parsed.data
  if (listAgents().some((a) => a.name.toLowerCase() === d.name.toLowerCase())) return fail(409, "Nama itu sudah dipakai")
  if (d.model && !PROVIDERS[readConfig().provider].models.some((m) => m.id === d.model)) return fail(400, "Model tidak cocok dengan provider")
  if (d.app && !listApps().some((x) => x.id === d.app)) return fail(400, "Aplikasi tidak ada")
  let workdir: string | null = null
  if (d.workdir?.trim()) {
    const c = checkWorkdir(d.workdir, { protect: [process.cwd(), DATA_DIR] })
    if (!c.ok) return fail(400, c.error)
    workdir = c.path
  }
  try {
    const agent = createAgent({ name: d.name, role: d.role || "Agent", skills: d.skills, sprite: { shirt: d.shirt, hair: d.hair, skin: d.skin }, access: d.access, workdir, app: d.app, model: d.model })
    return NextResponse.json({ ok: true, agent })
  } catch (e) {
    return fail(409, (e as Error).message)
  }
}
