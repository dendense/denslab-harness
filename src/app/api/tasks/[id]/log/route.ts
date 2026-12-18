import { NextResponse } from "next/server"

import { hasSession } from "@/lib/server/auth"
import { DATA_DIR } from "@/lib/server/db"
import { fail } from "@/lib/server/http"
import { readRunLog } from "@/lib/server/run-log"
import { getTask, getTaskPrompt } from "@/lib/server/store"

export const dynamic = "force-dynamic"

/** Prompt dan log mentah satu run. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await hasSession())) return fail(401, "Sesi berakhir")
  const id = Number((await ctx.params).id)
  if (!Number.isInteger(id) || id < 1) return fail(400, "Id tidak valid")
  if (!getTask(id)) return fail(404, "Tugas tidak ditemukan")
  return NextResponse.json({ ok: true, prompt: getTaskPrompt(id), log: readRunLog(DATA_DIR, id) }, { headers: { "cache-control": "no-store" } })
}
