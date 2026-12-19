import { NextResponse } from "next/server"
import { z } from "zod"

import { PROVIDERS } from "@/lib/config"
import { hasSession, readConfig } from "@/lib/server/auth"
import { DATA_DIR } from "@/lib/server/db"
import { fail, sameOrigin } from "@/lib/server/http"
import { isRunning, onTaskEnded, pump } from "@/lib/server/runner"
import { checkWorkdir } from "@/lib/server/workdir"
import { HARD_BLOCK } from "../../../../../scripts/mcp-guard-core.mjs"
import { listApps, deleteAgent, getAgent, listSkills, queuedTasks, updateAgent, updateTask } from "@/lib/server/store"

type Ctx = { params: Promise<{ id: string }> }

export async function PATCH(req: Request, ctx: Ctx) {
  if (!sameOrigin(req)) return fail(403, "Origin tidak diizinkan")
  if (!(await hasSession())) return fail(401, "Sesi berakhir")
  const { id } = await ctx.params
  const a = getAgent(id)
  if (!a) return fail(404, "Agent tidak ada")
  const parsed = z
    .object({ paused: z.boolean().optional(), access: z.enum(["web", "read", "write"]).optional(), workdir: z.string().max(400).nullable().optional(),
      app: z.string().regex(/^[a-z0-9-]{1,32}$/).nullable().optional(),
      appTools: z.array(z.string().regex(/^[A-Za-z0-9_-]{1,64}$/)).max(40).optional(),
      skillIds: z.array(z.string().regex(/^[a-z0-9-]{1,48}$/)).max(30).optional(),
      model: z.string().max(40).nullable().optional(),
      confirm: z.boolean().optional(),
      instructions: z.string().max(1000).optional(),
    })
    .safeParse(await req.json().catch(() => null))
  if (!parsed.success) return fail(400, "Data tidak valid")
  const d = parsed.data
  if (d.paused !== undefined && a.kind === "orchestrator") return fail(400, "Orchestrator tidak bisa dijeda")
  if ((d.confirm !== undefined || d.access !== undefined || d.workdir !== undefined || d.appTools !== undefined || d.app !== undefined) && isRunning(id)) return fail(409, "Tunggu tugasnya selesai dulu")
  if (d.app && !listApps().some((x) => x.id === d.app)) return fail(400, "Aplikasi tidak ada")
  const appAfter = d.app !== undefined ? d.app : a.app
  if (d.appTools?.length && !appAfter) return fail(400, "Agent ini tidak terhubung ke aplikasi")
  if (d.appTools?.some((t) => HARD_BLOCK.test(t))) return fail(400, "Tool order/transaksi tidak bisa diberikan ke agent")
  let workdir: string | null | undefined = d.workdir
  if (workdir) {
    const c = checkWorkdir(workdir, { protect: [process.cwd(), DATA_DIR] })
    if (!c.ok) return fail(400, c.error)
    workdir = c.path
  } else if (workdir === "") workdir = null
  if (d.model && !PROVIDERS[readConfig().provider].models.some((m) => m.id === d.model)) return fail(400, "Model tidak cocok dengan provider")
  if (d.skillIds?.some((sid) => !listSkills().some((sk) => sk.id === sid))) return fail(400, "Skill tidak ada di pustaka")
  const agent = updateAgent(id, { instructions: d.instructions?.trim(), confirm: d.confirm, model: d.model, skillIds: d.skillIds ? [...new Set(d.skillIds)] : undefined, paused: d.paused, access: d.access, workdir, app: d.app, appTools: d.appTools ? [...new Set(d.appTools)] : d.app !== undefined && d.app !== a.app ? [] : undefined })
  pump()
  return NextResponse.json({ ok: true, agent })
}

export async function DELETE(req: Request, ctx: Ctx) {
  if (!sameOrigin(req)) return fail(403, "Origin tidak diizinkan")
  if (!(await hasSession())) return fail(401, "Sesi berakhir")
  const { id } = await ctx.params
  const a = getAgent(id)
  if (!a) return fail(404, "Agent tidak ada")
  if (a.kind === "orchestrator") return fail(400, "Orchestrator tidak bisa dihapus")
  if (isRunning(id)) return fail(409, "Agent masih mengerjakan tugas")
  const dropped = queuedTasks().filter((t) => t.agentId === id)
  for (const t of dropped) updateTask(t.id, { status: "failed", error: "Agent dihapus", endedAt: Date.now() })
  deleteAgent(id)
  for (const t of dropped) onTaskEnded(t.id)
  pump()
  return NextResponse.json({ ok: true })
}
