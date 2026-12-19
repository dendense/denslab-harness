import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { test } from "node:test"

import { checkStart, startApp, startEnv } from "../src/lib/server/app-start.ts"
import { appSchema, joinCommand, splitCommand } from "../src/lib/config.ts"

test("splitCommand / joinCommand", () => {
  assert.deepEqual(splitCommand("bash scripts/dev-local.sh 3000"), ["bash", "scripts/dev-local.sh", "3000"])
  assert.deepEqual(splitCommand(`  node "my app/server.js"  --x '' `), ["node", "my app/server.js", "--x", ""])
  assert.equal(splitCommand('bash "tidak ditutup'), null)
  assert.deepEqual(splitCommand(""), [])
  assert.equal(joinCommand(["node", "my app/server.js", ""]), 'node "my app/server.js" ""')
})

test("skema start: hanya perintah tertentu atau path lengkap", () => {
  const base = { id: "rin", name: "Rin", url: "http://127.0.0.1:3000", hint: "" }
  assert.ok(appSchema.safeParse({ ...base, start: { command: "bash", args: ["x.sh"], cwd: "~/a/b" } }).success)
  assert.ok(appSchema.safeParse({ ...base, start: { command: "/usr/bin/env", args: [], cwd: "~/a/b" } }).success)
  assert.ok(!appSchema.safeParse({ ...base, start: { command: "rm", args: ["-rf", "/"], cwd: "~/a/b" } }).success)
  assert.ok(!appSchema.safeParse({ ...base, start: { command: "bash -c", args: [], cwd: "~/a/b" } }).success)
})

test("startEnv membuang env harness/Next agar next dev aplikasi tidak rusak", () => {
  const env = startEnv({ PATH: "/x", NODE_ENV: "production", PORT: "4900", HARNESS_SERVICE: "id", HARNESS_DATA_DIR: "/d", NEXT_RUNTIME: "nodejs", __NEXT_PRIVATE: "1", XPC_SERVICE_NAME: "id", CLAUDE_CODE_ENTRYPOINT: "x", LANG: "id_ID.UTF-8" }, "/Users/u")
  assert.equal(env.NODE_ENV, undefined)
  assert.equal(env.PORT, undefined)
  for (const k of Object.keys(env)) assert.ok(!/^(HARNESS_|NEXT_|__NEXT|XPC_|CLAUDE_CODE_)/.test(k), k)
  assert.equal(env.LANG, "id_ID.UTF-8")
  assert.ok(env.PATH!.startsWith("/x:"))
  assert.ok(env.PATH!.includes("/opt/homebrew/bin"))
  assert.equal(env.HOME, "/Users/u")
})

test("startApp: validasi folder dan perintah, jalan terlepas, log ditulis, tidak dobel", async () => {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "harness-home-")))
  const app = path.join(home, "proyek", "app")
  fs.mkdirSync(app, { recursive: true })
  const data = path.join(home, "data")
  fs.writeFileSync(path.join(app, "run.sh"), 'echo "nyala $(pwd) NODE_ENV=${NODE_ENV:-kosong}"\nsleep 2\n')
  assert.equal(checkStart({ command: "rm", args: [], cwd: app }, { home }).ok, false)
  assert.equal(checkStart({ command: "bash", args: [], cwd: home }, { home }).ok, false, "home terlalu luas")
  assert.equal(checkStart({ command: "bash", args: [], cwd: path.join(home, "proyek") }, { home, protect: [path.join(home, "proyek")] }).ok, false, "folder dilindungi")
  const r = startApp("uji", { command: "bash", args: ["run.sh"], cwd: app }, { dataDir: data, home })
  assert.ok(r.ok, JSON.stringify(r))
  const again = startApp("uji", { command: "bash", args: ["run.sh"], cwd: app }, { dataDir: data, home })
  assert.equal(again.ok, false, "start kedua ditolak selama yang pertama masih hidup")
  await new Promise((res) => setTimeout(res, 600))
  const log = fs.readFileSync(path.join(data, "logs", "app-uji.log"), "utf8")
  assert.match(log, /harness menjalankan: bash run\.sh/)
  assert.match(log, new RegExp(`nyala ${app.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} NODE_ENV=kosong`))
  assert.equal(fs.statSync(path.join(data, "logs", "app-uji.log")).mode & 0o777, 0o600)
  assert.equal(startApp("../x", { command: "bash", args: [], cwd: app }, { dataDir: data, home }).ok, false)
  if (r.ok) process.kill(r.pid, "SIGTERM")
  fs.rmSync(home, { recursive: true, force: true })
})

test("stopApp: matikan pendengar port lokal beserta induk runtime-nya, tolak port harness", async () => {
  const { stopApp, loopbackPort, listeners } = await import("../src/lib/server/app-start.ts")
  const { spawn } = await import("node:child_process")
  const net = await import("node:net")
  assert.equal(loopbackPort("http://127.0.0.1:3000/x"), 3000)
  assert.equal(loopbackPort("https://contoh.com"), null)
  const port = await new Promise<number>((res) => {
    const s = net.createServer().listen(0, "127.0.0.1", () => {
      const p = (s.address() as { port: number }).port
      s.close(() => res(p))
    })
  })
  // Induk node yang menjalankan anak node pendengar (mirip `next dev` → next-server).
  const child = `require("node:http").createServer((q,r)=>r.end("ok")).listen(${port},"127.0.0.1")`
  const parent = spawn(process.execPath, ["-e", `require("node:child_process").spawn(process.execPath,["-e",${JSON.stringify(child)}],{stdio:"ignore"});setInterval(()=>{},1000)`], { stdio: "ignore" })
  for (let i = 0; i < 50 && !(await listeners(port)).length; i++) await new Promise((r) => setTimeout(r, 100))
  assert.equal((await listeners(port)).length, 1)

  assert.equal((await stopApp({ id: "uji", url: `http://127.0.0.1:${port}` }, { selfPort: port })).ok, false, "port harness ditolak")
  const r = await stopApp({ id: "uji", url: `http://127.0.0.1:${port}` }, { selfPort: 1 })
  assert.equal(r.ok, true)
  assert.equal((await listeners(port)).length, 0)
  await new Promise((res) => setTimeout(res, 300))
  assert.notEqual(parent.exitCode ?? parent.signalCode, null, "induk runtime ikut dimatikan")

  const none = await stopApp({ id: "uji", url: `http://127.0.0.1:${port}` }, { selfPort: 1 })
  assert.equal(none.ok, false)
  assert.equal((await stopApp({ id: "uji", url: "https://contoh.com" })).ok, false)
})

test("stopApp: perintah stop terdaftar dijalankan di folder aplikasi", async () => {
  const { stopApp } = await import("../src/lib/server/app-start.ts")
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "harness-stop-")))
  const app = path.join(home, "Documents", "app")
  fs.mkdirSync(app, { recursive: true })
  const ok = await stopApp({ id: "uji", url: "http://127.0.0.1:1", stop: { command: "bash", args: ["-c", "echo mati > stopped.txt"], cwd: app } }, { home })
  assert.equal(ok.ok, true)
  assert.equal(fs.readFileSync(path.join(app, "stopped.txt"), "utf8"), "mati\n")
  assert.equal((await stopApp({ id: "uji", url: "http://127.0.0.1:1", stop: { command: "bash", args: ["-c", "exit 3"], cwd: app } }, { home })).ok, false)
  assert.equal((await stopApp({ id: "uji", url: "http://127.0.0.1:1", stop: { command: "python3", args: ["-V"], cwd: app } }, { home })).ok, false, "perintah di luar daftar ditolak")
})
