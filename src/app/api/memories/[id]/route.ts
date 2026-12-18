import { NextResponse } from "next/server"
import { z } from "zod"

import { MEMORY_KINDS, MEMORY_TEXT_MAX } from "@/lib/memory"
import { hasSession } from "@/lib/server/auth"
import { fail, sameOrigin } from "@/lib/server/http"
import { deleteMemory, getMemory, updateMemory } from "@/lib/server/memory"

type Ctx = { params: Promise<{ id: string }> }

async function target(req: Request, ctx: Ctx) {
  if (!sameOrigin(req)) return fail(403, "Origin tidak diizinkan")
  if (!(await hasSession())) return fail(401, "Sesi berakhir")
  const id = Number((await ctx.params).id)
  if (!Number.isInteger(id) || !getMemory(id)) return fail(404, "Memory tidak ada")
  return id
}

export async function PATCH(req: Request, ctx: Ctx) {
  const id = await target(req, ctx)
  if (typeof id !== "number") return id
  const parsed = z
    .object({ pinned: z.boolean().optional(), kind: z.enum(MEMORY_KINDS).optional(), text: z.string().trim().min(1).max(MEMORY_TEXT_MAX).optional() })
    .safeParse(await req.json().catch(() => null))
  if (!parsed.success) return fail(400, "Data tidak valid")
  const memory = updateMemory(id, parsed.data)
  if (!memory) return fail(400, "Memory tampak berisi rahasia, tidak disimpan")
  return NextResponse.json({ ok: true, memory })
}

export async function DELETE(req: Request, ctx: Ctx) {
  const id = await target(req, ctx)
  if (typeof id !== "number") return id
  deleteMemory(id)
  return NextResponse.json({ ok: true })
}
