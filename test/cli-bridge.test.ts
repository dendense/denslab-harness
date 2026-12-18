import assert from "node:assert/strict"
import test from "node:test"

import { createBridge as createBridgeRaw, toArgv } from "../scripts/cli-bridge.mjs"
import { describe as rinDescribe, parse as rinParse } from "../clis/cli-anything-rin/rin.mjs"

const catalog = rinDescribe()
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const createBridge = createBridgeRaw as unknown as (o: { catalog: unknown; run: (argv: string[]) => Promise<string>; paidLimit?: number }) => (m: unknown) => Promise<any>
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const cmd = (tool: string): any => catalog.commands.find((c: { tool: string }) => c.tool === tool)

test("katalog Rin: tool berawalan rin_, tanpa aksi posting/hapus", () => {
  const tools = catalog.commands.map((c: { tool: string }) => c.tool)
  assert.ok(tools.includes("rin_generate") && tools.includes("rin_refs_list"))
  assert.equal(tools.filter((t: string) => /publish|post|delete|upload|cancel/.test(t)).length, 0)
  assert.equal(cmd("rin_generate").cost, "paid")
})

test("toArgv menyusun flag tanpa shell dan menolak argumen asing", () => {
  assert.deepEqual(toArgv(cmd("rin_refs_list"), { dir: "a b; rm -rf ~" }), ["--json", "refs", "list", "--dir", "a b; rm -rf ~"])
  assert.deepEqual(toArgv(cmd("rin_generate"), { rating: "sfw", set_slug: "x", prompt: "--help", refs: ["a.jpg", "b.jpg:pose"], use_base_sheet: false }), [
    "--json", "generate", "--rating", "sfw", "--set-slug", "x", "--prompt", "--help", "--refs", "a.jpg", "--refs", "b.jpg:pose", "--no-use-base-sheet",
  ])
  assert.throws(() => toArgv(cmd("rin_refs_list"), { dir: "x", evil: 1 }), /Unknown argument/)
  assert.throws(() => toArgv(cmd("rin_refs_list"), {}), /Missing "dir"/)
  assert.throws(() => toArgv(cmd("rin_history_list"), { limit: "5" }), /number/)
})

test("argv dari jembatan dipahami parser CLI (nilai berawalan - tetap nilai)", () => {
  const argv = toArgv(cmd("rin_generate"), { rating: "ig-risk", set_slug: "beach-day", prompt: "-- odd", refs: ["x.jpg:outfit"] }).filter((a) => a !== "--json")
  const { cmd: c, args } = rinParse(argv)
  assert.equal(c.name, "generate")
  assert.deepEqual(args, { rating: "ig-risk", set_slug: "beach-day", prompt: "-- odd", refs: ["x.jpg:outfit"] })
  assert.throws(() => rinParse(["generate", "--rating", "nsfw", "--set-slug", "a", "--prompt", "p"]), /must be one of/)
  assert.throws(() => rinParse(["generate", "--rating", "sfw", "--set-slug", "Bad Slug", "--prompt", "p"]), /invalid format/)
})

test("jatah panggilan berbayar per tugas; penolakan 4xx dikembalikan", async () => {
  const calls: string[][] = []
  const replies = [{ ok: false, error: "400 invalid_rules: nope" }, { ok: true, result: { id: "1" } }, { ok: true, result: { id: "2" } }]
  const handle = createBridge({ catalog, paidLimit: 1, run: async (argv: string[]) => (calls.push(argv), JSON.stringify(replies.shift())) })
  const gen = (id: number) => handle({ jsonrpc: "2.0", id, method: "tools/call", params: { name: "rin_generate", arguments: { rating: "sfw", set_slug: "a", prompt: "p" } } })
  const r1 = await gen(1)
  assert.equal(r1.result.isError, true) // ditolak aplikasi, tidak ditagih
  const r2 = await gen(2)
  assert.equal(r2.result.isError, undefined)
  const r3 = await gen(3)
  assert.match(r3.result.content[0].text, /paid call limit/)
  assert.equal(calls.length, 2) // panggilan ketiga tidak pernah sampai ke CLI
  const free = await handle({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "rin_health", arguments: {} } })
  assert.ok(free) // tool gratis tidak dibatasi
})

test("protokol: initialize, tools/list bertanda biaya, metode tak dikenal", async () => {
  const handle = createBridge({ catalog, run: async () => "{}" })
  const init = await handle({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26" } })
  assert.equal(init.result.protocolVersion, "2025-03-26")
  assert.equal(await handle({ jsonrpc: "2.0", method: "notifications/initialized" }), null)
  const list = await handle({ jsonrpc: "2.0", id: 2, method: "tools/list" })
  assert.match(list.result.tools.find((t: { name: string }) => t.name === "rin_generate").description, /^\[PAID/)
  const bad = await handle({ jsonrpc: "2.0", id: 3, method: "resources/list" })
  assert.equal(bad.error.code, -32601)
})
