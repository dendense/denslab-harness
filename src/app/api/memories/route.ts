// Memory agent (Tahap 8a): daftar dan tambah manual dari Settings → Agents.
import { NextResponse } from "next/server"
import { z } from "zod"

import { MEMORY_KINDS, MEMORY_TEXT_MAX, TEAM } from "@/lib/memory"
import { hasSession } from "@/lib/server/auth"
import { fail, sameOrigin } from "@/lib/server/http"
import { listMemories, saveMemory } from "@/lib/server/memory"
import { getAgent } from "@/lib/server/store"

const known = (id: string) => id === TEAM || !!getAgent(id)

export async function GET(req: Request) {
  if (!(await hasSession())) return fail(401, "Sesi berakhir")
  const agent = new URL(req.url).searchParams.get("agent") ?? ""
  if (!known(agent)) return fail(404, "Agent tidak ada")
  return NextResponse.json({ memories: listMemories(agent) })
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail(403, "Origin tidak diizinkan")
  if (!(await hasSession())) return fail(401, "Sesi berakhir")
  const parsed = z
    .object({ agent: z.string().max(64), kind: z.enum(MEMORY_KINDS), text: z.string().trim().min(1).max(MEMORY_TEXT_MAX), pinned: z.boolean().optional() })
    .safeParse(await req.json().catch(() => null))
  if (!parsed.success) return fail(400, "Data tidak valid")
  const d = parsed.data
  if (!known(d.agent)) return fail(404, "Agent tidak ada")
  const memory = saveMemory(d.agent, { kind: d.kind, text: d.text, pinned: d.pinned })
  if (!memory) return fail(400, "Memory tampak berisi rahasia, tidak disimpan")
  return NextResponse.json({ ok: true, memory })
}
