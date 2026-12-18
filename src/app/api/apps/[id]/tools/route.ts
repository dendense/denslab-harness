// Daftar tool MCP aplikasi, untuk memilih tool yang boleh dipakai agent.
import { NextResponse } from "next/server"

import { hasSession } from "@/lib/server/auth"
import { fail } from "@/lib/server/http"
import { listMcpTools } from "@/lib/server/mcp-client"
import { listApps } from "@/lib/server/store"

import { HARD_BLOCK } from "../../../../../../scripts/mcp-guard-core.mjs"

export const dynamic = "force-dynamic"

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await hasSession())) return fail(401, "Sesi berakhir")
  const { id } = await ctx.params
  const app = listApps().find((a) => a.id === id)
  if (!app) return fail(404, "Aplikasi tidak ada")
  if (!app.mcp) return NextResponse.json({ ok: true, tools: [], guards: {} })
  try {
    const tools = await listMcpTools(app.mcp)
    return NextResponse.json({ ok: true, tools: tools.map((t) => ({ ...t, blocked: HARD_BLOCK.test(t.name) })), guards: app.mcp.guards })
  } catch (e) {
    return fail(502, "Tool {app} tidak bisa dibaca: " + (e as Error).message, { app: app.name })
  }
}
