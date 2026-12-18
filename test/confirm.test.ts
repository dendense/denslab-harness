import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import readline from "node:readline"
import { test } from "node:test"

import { OUTSIDE, answer, classify, preview } from "../scripts/confirm-core.mjs"
import { askHarness } from "../scripts/confirm-mcp.mjs"

const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "harness-confirm-")))
process.env.HARNESS_DATA_DIR = path.join(dir, "data")
const ap = await import("../src/lib/server/approvals.ts")
const work = path.join(dir, "proyek")
fs.mkdirSync(path.join(work, "src"), { recursive: true })
fs.writeFileSync(path.join(work, "src", "a.ts"), "lama\n")
fs.writeFileSync(path.join(dir, "luar.txt"), "rahasia")
fs.symlinkSync(dir, path.join(work, "tautan"))

test("classify: hanya Write/Edit di dalam folder kerja yang ditanyakan", () => {
  const w = classify({ tool_name: "Write", input: { file_path: path.join(work, "src", "baru.ts"), content: "x\ny" } }, work)
  assert.deepEqual(w, { ask: { tool: "Write", path: "src/baru.ts", preview: "(file baru)\nx\ny" } })
  const e = classify({ tool_name: "Edit", input: { file_path: path.join(work, "src", "a.ts"), old_string: "lama", new_string: "baru" } }, work)
  assert.equal("ask" in e && e.ask.preview, "- lama\n+ baru")
  assert.equal("ask" in classify({ tool_name: "Write", input: { file_path: path.join(work, "dalam", "folder", "baru", "f.md"), content: "" } }, work), true, "folder baru di dalam")

  const deny = [
    { tool_name: "Read", input: { file_path: path.join(dir, "luar.txt") } },
    { tool_name: "Read", input: { file_path: path.join(work, "src", "a.ts") } },
    { tool_name: "Bash", input: { command: "rm -rf /" } },
    { tool_name: "Write", input: { file_path: path.join(dir, "luar.txt"), content: "" } },
    { tool_name: "Write", input: { file_path: path.join(work, "..", "luar.txt"), content: "" } },
    { tool_name: "Write", input: { file_path: path.join(work, "tautan", "luar.txt"), content: "" } },
    { tool_name: "Write", input: { file_path: "src/a.ts", content: "" } },
    { tool_name: "Write", input: { file_path: work, content: "" } },
    { tool_name: "mcp__app__propose_order", input: {} },
    null,
  ]
  for (const d of deny) assert.deepEqual(classify(d, work), { deny: OUTSIDE }, JSON.stringify(d))
})

test("preview dan jawaban untuk CLI", () => {
  const long = Array.from({ length: 30 }, (_, i) => `baris ${i}`).join("\n")
  assert.match(preview("Write", { content: long }, true), /^\(menimpa file\)\nbaris 0[\s\S]*baris 19\n… \(\+10 baris\)$/)
  assert.ok(preview("Write", { content: "x".repeat(9000) }, false).length <= 4002)
  assert.equal(preview("MultiEdit", { edits: [{ old_string: "a", new_string: "b" }, { old_string: "c", new_string: "d" }] }, true), "- a\n+ b\n\n- c\n+ d")
  assert.deepEqual(JSON.parse(answer("allow", { file_path: "/x" })), { behavior: "allow", updatedInput: { file_path: "/x" } })
  assert.equal(JSON.parse(answer("deny", null, "tidak")).message, "tidak")
  assert.match(JSON.parse(answer("deny", null)).message, /menolak/)
})

const sock = path.join(dir, "c.sock")
const events: { id: number; status: string }[] = []
ap.onApprovalChange((a) => events.push({ id: a.id, status: a.status }))
ap.startApprovalServer(sock)
await new Promise((r) => setTimeout(r, 50))

const req = (token: string, p = "src/a.ts") => ({ token, tool: "Edit", path: p, preview: "- a\n+ b" })

test("socket: izinkan, tolak dengan alasan, token salah, izinkan semua", async () => {
  const tok = ap.registerRun(7, "kode")
  const p1 = askHarness(req(tok), sock)
  await new Promise((r) => setTimeout(r, 50))
  const [pending] = ap.pendingApprovals()
  assert.deepEqual([pending.taskId, pending.agentId, pending.path, pending.status], [7, "kode", "src/a.ts", "pending"])
  assert.equal(ap.decide(pending.id, "allow")!.status, "allowed")
  assert.equal(ap.decide(pending.id, "deny"), null, "tidak bisa diputuskan dua kali")
  assert.deepEqual(await p1, { decision: "allow", note: null })

  const p2 = askHarness(req(tok), sock)
  await new Promise((r) => setTimeout(r, 50))
  ap.decide(ap.pendingApprovals()[0].id, "deny", "pakai nama lain")
  assert.deepEqual(await p2, { decision: "deny", note: "Pengguna menolak: pakai nama lain" })

  assert.deepEqual(await askHarness(req("salah"), sock), { decision: "deny", note: "Token konfirmasi tidak dikenal." })

  const p3 = askHarness(req(tok), sock)
  await new Promise((r) => setTimeout(r, 50))
  ap.decide(ap.pendingApprovals()[0].id, "allow_all")
  assert.equal((await p3).decision, "allow")
  assert.equal((await askHarness(req(tok, "src/b.ts"), sock)).decision, "allow", "berikutnya otomatis")
  assert.equal(ap.pendingApprovals().length, 0)
  assert.ok(events.some((e) => e.status === "pending") && events.some((e) => e.status === "denied"))
})

test("selesai run dan batas tunggu: yang menunggu kedaluwarsa = tolak", async () => {
  const tok = ap.registerRun(8, "kode")
  const p = askHarness(req(tok), sock)
  await new Promise((r) => setTimeout(r, 50))
  ap.endRun(tok)
  assert.deepEqual(await p, { decision: "deny", note: ap.STOPPED })
  assert.equal((await askHarness(req(tok), sock)).decision, "deny", "token sudah tidak berlaku")

  const tok2 = ap.registerRun(9, "kode")
  const r = await ap.ask(req(tok2), 30)
  assert.deepEqual([r.decision, r.note], ["deny", ap.UNANSWERED])
  assert.equal(ap.getApproval(r.id!)!.status, "expired")

  const tok3 = ap.registerRun(10, "kode")
  void ap.ask(req(tok3), 60_000)
  ap.expireStale()
  assert.equal(ap.pendingApprovals().length, 0, "restart: tidak ada yang menggantung")
  ap.endRun(tok3)
})

test("gagal-tertutup: socket tidak ada", async () => {
  assert.equal((await askHarness(req("x"), path.join(dir, "tidak-ada.sock"))).decision, "deny")
})

test("confirm-mcp sebagai proses: tools/list, tolak di luar folder, tanya di dalam folder", async () => {
  const tok = ap.registerRun(11, "kode")
  const child = spawn(process.execPath, [path.resolve("scripts/confirm-mcp.mjs")], { env: { ...process.env, HARNESS_CONFIRM_SOCKET: sock, HARNESS_CONFIRM_TOKEN: tok, HARNESS_CWD: work } })
  const lines = readline.createInterface({ input: child.stdout })
  const replies = new Map<number, (v: unknown) => void>()
  lines.on("line", (l) => {
    const m = JSON.parse(l)
    replies.get(m.id)?.(m.result)
  })
  const rpc = (id: number, method: string, params: unknown) =>
    new Promise<{ tools?: { name: string }[]; content?: { text: string }[] }>((resolve) => {
      replies.set(id, resolve as (v: unknown) => void)
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n")
    })
  await rpc(1, "initialize", { protocolVersion: "2025-06-18" })
  assert.deepEqual((await rpc(2, "tools/list", {})).tools!.map((t) => t.name), ["approve"])
  const out = await rpc(3, "tools/call", { name: "approve", arguments: { tool_name: "Read", input: { file_path: path.join(dir, "luar.txt") } } })
  assert.equal(JSON.parse(out.content![0].text).behavior, "deny")

  const input = { file_path: path.join(work, "src", "a.ts"), old_string: "lama", new_string: "baru" }
  const pending = rpc(4, "tools/call", { name: "approve", arguments: { tool_name: "Edit", input } })
  for (let i = 0; i < 40 && !ap.pendingApprovals().length; i++) await new Promise((r) => setTimeout(r, 25))
  ap.decide(ap.pendingApprovals()[0].id, "allow")
  assert.deepEqual(JSON.parse((await pending).content![0].text), { behavior: "allow", updatedInput: input })
  child.kill()
  ap.endRun(tok)
  ap.stopApprovalServer()
})
