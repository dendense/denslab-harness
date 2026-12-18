// Keputusan pengguna atas permintaan agent mengubah file (docs/KONFIRMASI.md).
import { NextResponse } from "next/server"
import { z } from "zod"

import { decide, getApproval } from "@/lib/server/approvals"
import { hasSession } from "@/lib/server/auth"
import { fail, sameOrigin } from "@/lib/server/http"

type Ctx = { params: Promise<{ id: string }> }

export async function POST(req: Request, ctx: Ctx) {
  if (!sameOrigin(req)) return fail(403, "Origin tidak diizinkan")
  if (!(await hasSession())) return fail(401, "Sesi berakhir")
  const id = Number((await ctx.params).id)
  const parsed = z.object({ decision: z.enum(["allow", "deny", "allow_all"]), note: z.string().max(300).optional() }).safeParse(await req.json().catch(() => null))
  if (!parsed.success) return fail(400, "Data tidak valid")
  if (!Number.isInteger(id) || !getApproval(id)) return fail(404, "Permintaan izin tidak ada")
  const a = decide(id, parsed.data.decision, parsed.data.note)
  if (!a) return fail(409, "Permintaan izin sudah diputuskan")
  return NextResponse.json({ ok: true, approval: a })
}
