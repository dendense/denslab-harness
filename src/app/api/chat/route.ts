// Perintah dari chat → satu tugas untuk orchestrator, atau untuk agent yang disebut dengan @nama.
import { NextResponse } from "next/server"
import { z } from "zod"

import { hasSession } from "@/lib/server/auth"
import { fail, sameOrigin } from "@/lib/server/http"
import { pump } from "@/lib/server/runner"
import { addMessage, createTask, listAgents, orchestrator } from "@/lib/server/store"

const body = z.object({ text: z.string().trim().min(1).max(8000) })

function titleOf(text: string) {
  const s = text.replace(/\s+/g, " ").trim()
  return s.length > 64 ? s.slice(0, 62) + "…" : s
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail(403, "Origin tidak diizinkan")
  if (!(await hasSession())) return fail(401, "Sesi berakhir")
  const parsed = body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return fail(400, "Pesan kosong atau terlalu panjang")
  const text = parsed.data.text
  const m = text.match(/^@([\p{L}\d_-]+)\s*/u)
  let agent = orchestrator()
  let prompt = text
  if (m) {
    const found = listAgents().find((a) => a.name.toLowerCase() === m[1].toLowerCase())
    if (!found) return fail(400, "Tidak ada agent bernama @{name}", { name: m[1] })
    agent = found
    prompt = text.slice(m[0].length).trim()
    if (!prompt) return fail(400, "Tulis perintah untuk @{name}", { name: found.name })
  }
  if (!agent) return fail(409, "Orchestrator belum ada. Selesaikan instalasi dulu.")
  addMessage({ role: "user", text, agentId: agent.id })
  const task = createTask({ agentId: agent.id, title: titleOf(prompt), prompt })
  pump()
  return NextResponse.json({ ok: true, taskId: task.id, agentId: agent.id })
}
