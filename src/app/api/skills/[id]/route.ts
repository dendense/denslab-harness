import { NextResponse } from "next/server"
import { z } from "zod"

import { hasSession } from "@/lib/server/auth"
import { fail, sameOrigin } from "@/lib/server/http"
import { SKILL_MAX } from "@/lib/server/skill-scan"
import { listSkills, removeSkill, saveSkills } from "@/lib/server/store"

export const dynamic = "force-dynamic"

type Ctx = { params: Promise<{ id: string }> }

export async function GET(_req: Request, ctx: Ctx) {
  if (!(await hasSession())) return fail(401, "Sesi berakhir")
  const { id } = await ctx.params
  const sk = listSkills().find((s) => s.id === id)
  return sk ? NextResponse.json({ ok: true, skill: sk }, { headers: { "cache-control": "no-store" } }) : fail(404, "Skill tidak ditemukan")
}

const patch = z.object({ name: z.string().trim().min(1).max(60).optional(), description: z.string().trim().max(400).optional(), content: z.string().trim().min(1).max(SKILL_MAX).optional() })

export async function PATCH(req: Request, ctx: Ctx) {
  if (!sameOrigin(req)) return fail(403, "Origin tidak diizinkan")
  if (!(await hasSession())) return fail(401, "Sesi berakhir")
  const { id } = await ctx.params
  const d = patch.safeParse(await req.json().catch(() => null))
  if (!d.success) return fail(400, d.error.issues[0]?.message ?? "Data tidak valid")
  const lib = listSkills()
  const i = lib.findIndex((s) => s.id === id)
  if (i < 0) return fail(404, "Skill tidak ditemukan")
  lib[i] = { ...lib[i], ...d.data, truncated: d.data.content !== undefined ? false : lib[i].truncated, updatedAt: Date.now() }
  saveSkills(lib)
  return NextResponse.json({ ok: true })
}

export async function DELETE(req: Request, ctx: Ctx) {
  if (!sameOrigin(req)) return fail(403, "Origin tidak diizinkan")
  if (!(await hasSession())) return fail(401, "Sesi berakhir")
  const { id } = await ctx.params
  if (!listSkills().some((s) => s.id === id)) return fail(404, "Skill tidak ditemukan")
  removeSkill(id)
  return NextResponse.json({ ok: true })
}
