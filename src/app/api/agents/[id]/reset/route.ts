// Mulai percakapan baru dengan agent (sesi CLI lama tidak dilanjutkan).
import { NextResponse } from "next/server"

import { translate } from "@/lib/i18n"
import { hasSession, readConfig } from "@/lib/server/auth"
import { fail, sameOrigin } from "@/lib/server/http"
import { isRunning } from "@/lib/server/runner"
import { addMessage, getAgent, setAgentSession } from "@/lib/server/store"

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return fail(403, "Origin tidak diizinkan")
  if (!(await hasSession())) return fail(401, "Sesi berakhir")
  const { id } = await ctx.params
  const a = getAgent(id)
  if (!a) return fail(404, "Agent tidak ada")
  if (isRunning(id)) return fail(409, "Tunggu tugasnya selesai dulu")
  setAgentSession(id, null, null)
  addMessage({ role: "sys", text: translate(readConfig().lang, "Percakapan baru dengan {name}", { name: a.name }), agentId: id })
  return NextResponse.json({ ok: true })
}
