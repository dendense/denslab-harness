import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import path from "node:path"
import readline from "node:readline"
import { test } from "node:test"

import { HARD_BLOCK, checkCall, filterTools } from "../scripts/mcp-guard-core.mjs"

const cfg = {
  allow: ["get_chart", "draw", "create_plan", "update_plan", "propose_order"],
  guards: { create_plan: { force: { auto: false } }, update_plan: { only: { status: ["invalid", "done", "cancelled"] } } },
}

test("nama tool order/transaksi selalu diblokir", () => {
  for (const n of ["propose_order", "send_order", "confirm_proposal", "execute_trade", "transfer", "place_orders"]) assert.ok(HARD_BLOCK.test(n), n)
  for (const n of ["draw", "create_plan", "get_chart", "update_plan", "clear_drawings", "get_desk"]) assert.ok(!HARD_BLOCK.test(n), n)
})

test("checkCall: paksa, batasi, tolak", () => {
  assert.deepEqual(checkCall("create_plan", { side: "buy", auto: true }, cfg), { args: { side: "buy", auto: false } })
  assert.ok("error" in checkCall("update_plan", { id: 1, status: "active" }, cfg))
  assert.deepEqual(checkCall("update_plan", { id: 1, status: "cancelled" }, cfg), { args: { id: 1, status: "cancelled" } })
  assert.ok("error" in checkCall("propose_order", { side: "buy" }, cfg)) // walau ada di allow
  assert.ok("error" in checkCall("clear_drawings", {}, cfg)) // tidak dicentang
})

test("filterTools: sembunyikan argumen paksa, persempit enum", () => {
  const tools = filterTools(
    [
      { name: "create_plan", inputSchema: { type: "object", properties: { side: {}, auto: {} }, required: ["side", "auto"] } },
      { name: "update_plan", inputSchema: { type: "object", properties: { status: { type: "string", enum: ["active", "invalid", "done"] } } } },
      { name: "propose_order", inputSchema: { type: "object", properties: {} } },
      { name: "get_account", inputSchema: { type: "object", properties: {} } },
    ],
    cfg,
  )
  assert.deepEqual(tools.map((t) => t.name), ["create_plan", "update_plan"])
  assert.ok(!("auto" in tools[0].inputSchema.properties))
  assert.deepEqual(tools[0].inputSchema.required, ["side"])
  assert.deepEqual(tools[1].inputSchema.properties.status.enum, ["invalid", "done"])
})

test("proxy sungguhan: server tidak pernah menerima panggilan yang ditolak", async () => {
  const env = { ...process.env, HARNESS_MCP: JSON.stringify({ command: "node", args: [path.join(import.meta.dirname, "fixtures/fake-mcp.mjs")], allow: ["draw", "create_plan", "update_plan", "propose_order"], guards: cfg.guards }) }
  const p = spawn(process.execPath, [path.join(import.meta.dirname, "../scripts/mcp-guard.mjs")], { env, stdio: ["pipe", "pipe", "inherit"] })
  const replies = new Map<number, { result?: { tools?: { name: string }[]; content?: { text: string }[]; isError?: boolean } }>()
  const waiters = new Map<number, () => void>()
  readline.createInterface({ input: p.stdout }).on("line", (l) => {
    const m = JSON.parse(l)
    replies.set(m.id, m)
    waiters.get(m.id)?.()
  })
  const ask = (id: number, method: string, params?: object) =>
    new Promise<NonNullable<ReturnType<typeof replies.get>>>((res) => {
      waiters.set(id, () => res(replies.get(id)!))
      p.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n")
    })
  try {
    await ask(1, "initialize", {})
    const list = await ask(2, "tools/list")
    assert.deepEqual(list.result!.tools!.map((t) => t.name), ["draw", "create_plan", "update_plan"])
    const plan = await ask(3, "tools/call", { name: "create_plan", arguments: { side: "buy", auto: true } })
    assert.equal(plan.result!.content![0].text, 'SERVER:create_plan:{"side":"buy","auto":false}')
    const order = await ask(4, "tools/call", { name: "propose_order", arguments: { side: "buy" } })
    assert.equal(order.result!.isError, true)
    assert.ok(!order.result!.content![0].text.startsWith("SERVER:"))
    const act = await ask(5, "tools/call", { name: "update_plan", arguments: { id: 3, status: "active" } })
    assert.equal(act.result!.isError, true)
    const chart = await ask(6, "tools/call", { name: "get_chart", arguments: {} })
    assert.equal(chart.result!.isError, true)
  } finally {
    p.kill()
  }
})
