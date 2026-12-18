import { NextResponse } from "next/server"
import { z } from "zod"

import { hasSession } from "@/lib/server/auth"
import { fail, sameOrigin } from "@/lib/server/http"
import { SKILL_MAX, readFoundSkill, scanSkills } from "@/lib/server/skill-scan"
import { SKILLS_MAX, listAgents, listSkills, saveSkills } from "@/lib/server/store"
import type { SkillDTO } from "@/lib/types"

export const dynamic = "force-dynamic"

function skillSlug(name: string, taken: Set<string>) {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "skill"
  let id = base
  for (let i = 2; taken.has(id); i++) id = `${base}-${i}`
  return id
}

/** Pustaka skill (tanpa isi) + skill yang terpasang di Mac untuk diimpor. */
export async function GET() {
  if (!(await hasSession())) return fail(401, "Sesi berakhir")
  const lib = listSkills()
  const agents = listAgents()
  const paths = new Set(lib.map((s) => s.path).filter(Boolean))
  return NextResponse.json(
    {
      ok: true,
      skills: lib.map(({ content, ...s }) => ({ ...s, size: content.length, agents: agents.filter((a) => a.skillIds.includes(s.id)).map((a) => a.id) })),
      available: scanSkills().map((s) => ({ ...s, imported: paths.has(s.path) })),
    },
    { headers: { "cache-control": "no-store" } },
  )
}

const body = z.union([
  z.object({ import: z.array(z.string().min(1).max(1000)).min(1).max(60) }),
  z.object({ create: z.object({ name: z.string().trim().min(1).max(60), description: z.string().trim().max(400).default(""), content: z.string().trim().min(1).max(SKILL_MAX) }) }),
])

export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail(403, "Origin tidak diizinkan")
  if (!(await hasSession())) return fail(401, "Sesi berakhir")
  const parsed = body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return fail(400, parsed.error.issues[0]?.message ?? "Data tidak valid")
  const lib = listSkills()
  const taken = new Set(lib.map((s) => s.id))
  const added: SkillDTO[] = []
  const now = Date.now()
  if ("create" in parsed.data) {
    const c = parsed.data.create
    added.push({ id: skillSlug(c.name, taken), name: c.name, description: c.description, content: c.content, source: "custom", path: null, truncated: false, updatedAt: now })
  } else {
    const found = new Map(scanSkills().map((s) => [s.path, s]))
    for (const p of new Set(parsed.data.import)) {
      const hit = found.get(p)
      if (!hit) return fail(400, `Skill tidak ditemukan: ${p}`)
      const r = readFoundSkill(p)
      if (!r) return fail(400, `Skill tidak bisa dibaca: ${p}`)
      // Impor ulang memperbarui isi skill yang sama.
      const old = lib.find((s) => s.path === p)
      const sk: SkillDTO = { id: old?.id ?? skillSlug(r.name, taken), name: r.name, description: r.description, content: r.content, source: hit.source, path: p, truncated: r.truncated, updatedAt: now }
      taken.add(sk.id)
      added.push(sk)
    }
  }
  const next = [...lib.filter((s) => !added.some((a) => a.id === s.id)), ...added]
  if (next.length > SKILLS_MAX) return fail(400, "Pustaka penuh (maks {max} skill)", { max: SKILLS_MAX })
  saveSkills(next)
  return NextResponse.json({ ok: true, added: added.map((s) => ({ id: s.id, name: s.name, truncated: s.truncated })) })
}
