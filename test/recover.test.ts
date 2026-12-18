import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { test } from "node:test"

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "harness-recover-"))
process.env.HARNESS_DATA_DIR = dir
const { getDb, recoverTasks, RESUME_NOTE, MAX_ATTEMPTS } = await import("../src/lib/server/db.ts")

test("restart server: antre tetap antre, berjalan diulang (maks 2x) dengan catatan sekali saja", () => {
  const db = getDb()
  const add = (status: string, attempts = 0) =>
    Number(db.prepare("INSERT INTO tasks (agent_id, title, prompt, status, progress, steps, attempts, started_at, created_at) VALUES ('kode', 't', 'ubah util.js', ?, 40, 3, ?, 1, 1)").run(status, attempts).lastInsertRowid)
  const q = add("queued")
  const r = add("running")
  const last = add("running", MAX_ATTEMPTS)
  const done = add("done")
  db.prepare("INSERT INTO messages (role, agent_id, task_id, text, status, created_at) VALUES ('agent', 'kode', ?, 'separuh', 'streaming', 1)").run(r)

  recoverTasks(db, 99)
  const row = (id: number) => db.prepare("SELECT status, attempts, prompt, progress, started_at, error, ended_at FROM tasks WHERE id = ?").get(id) as Record<string, unknown>
  assert.equal(row(q).status, "queued")
  assert.equal(row(q).prompt, "ubah util.js", "tugas antre tidak diberi catatan")
  assert.deepEqual([row(r).status, row(r).attempts, row(r).progress, row(r).started_at], ["queued", 1, 0, null])
  assert.equal(row(r).prompt, RESUME_NOTE + "ubah util.js")
  assert.deepEqual([row(last).status, row(last).ended_at], ["failed", 99])
  assert.match(String(row(last).error), /sudah diulang 2 kali/)
  assert.equal(row(done).status, "done")
  const m = db.prepare("SELECT status, text FROM messages").get() as { status: string; text: string }
  assert.equal(m.status, "error")
  assert.match(m.text, /^separuh\n\n\*\*Terputus\*\*/)

  // Terputus lagi: catatan tidak ditumpuk, percobaan naik.
  db.prepare("UPDATE tasks SET status = 'running' WHERE id = ?").run(r)
  recoverTasks(db, 100)
  assert.deepEqual([row(r).status, row(r).attempts, row(r).prompt], ["queued", 2, RESUME_NOTE + "ubah util.js"])
  db.prepare("UPDATE tasks SET status = 'running' WHERE id = ?").run(r)
  recoverTasks(db, 101)
  assert.equal(row(r).status, "failed")
})

test("caffeinate hidup saat diminta dan berhenti saat dimatikan", { skip: process.platform !== "darwin" }, async () => {
  const { setAwake, awakeState } = await import("../src/lib/server/keep-awake.ts")
  setAwake(true)
  const s = awakeState()
  assert.equal(s.active, true)
  setAwake(true)
  assert.equal(awakeState().pid, s.pid, "tidak membuat proses kedua")
  const args = execFileSync("ps", ["-o", "args=", "-p", String(s.pid)]).toString().trim()
  assert.equal(args, `/usr/bin/caffeinate -i -s -w ${process.pid}`)
  setAwake(false)
  assert.equal(awakeState().active, false)
  await new Promise((r) => setTimeout(r, 200))
  assert.throws(() => execFileSync("ps", ["-p", String(s.pid)]), "proses caffeinate sudah berhenti")
})

test.after(() => fs.rmSync(dir, { recursive: true, force: true }))
