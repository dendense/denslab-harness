import { NextResponse } from "next/server"

import { hasSession } from "@/lib/server/auth"
import { fail, sameOrigin } from "@/lib/server/http"
import { stopTask } from "@/lib/server/runner"

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return fail(403, "Origin tidak diizinkan")
  if (!(await hasSession())) return fail(401, "Sesi berakhir")
  const id = Number((await ctx.params).id)
  if (!Number.isInteger(id)) return fail(400, "Id tidak valid")
  return stopTask(id) ? NextResponse.json({ ok: true }) : fail(409, "Tugas sudah selesai")
}
