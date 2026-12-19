// Menyalakan dan mematikan aplikasi terdaftar (Rin Studio, Trading Desk, …).
// Tanpa shell, proses terlepas (detached) agar tetap hidup walau harness dimulai ulang.
// Hanya modul node (tanpa DB) agar bisa dites langsung.
import { execFile, spawn } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

import { checkWorkdir } from "./workdir.ts"

export interface StartSpec {
  command: string
  args: string[]
  cwd: string
}

const COMMANDS = ["bash", "sh", "node", "npm", "npx", "pnpm", "bun"]

/** Env bersih untuk aplikasi: tanpa variabel harness/Next/launchd yang bisa mengubah perilakunya (mis. NODE_ENV=production). */
export function startEnv(env: NodeJS.ProcessEnv = process.env, home = os.homedir()): NodeJS.ProcessEnv {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(env)) {
    if (v === undefined) continue
    if (/^(HARNESS_|NEXT_|__NEXT|XPC_|CLAUDE_CODE_|npm_)/.test(k)) continue
    if (["NODE_ENV", "PORT", "HOSTNAME", "CLAUDECODE", "NODE_OPTIONS", "TURBOPACK"].includes(k)) continue
    out[k] = v
  }
  const extra = [path.dirname(process.execPath), path.join(home, ".local/bin"), "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin", "/usr/sbin", "/sbin"]
  const parts = (out.PATH ?? "").split(":").filter(Boolean)
  for (const p of extra) if (!parts.includes(p)) parts.push(p)
  out.PATH = parts.join(":")
  out.HOME = home
  return out as NodeJS.ProcessEnv
}

export type StartResult = { ok: true; pid: number; log: string } | { ok: false; error: string }

const g = globalThis as unknown as { __harnessAppStarts?: Map<string, { pid: number; at: number }> }
const starts = (g.__harnessAppStarts ??= new Map())

const alive = (pid: number) => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

/** Validasi perintah dan folder. Folder harus lolos aturan folder proyek (di dalam home, bukan folder harness). */
export function checkStart(spec: StartSpec, o: { home?: string; protect?: string[] } = {}): { ok: true; cwd: string } | { ok: false; error: string } {
  if (!COMMANDS.includes(spec.command) && !path.isAbsolute(spec.command)) return { ok: false, error: `Perintah harus salah satu dari ${COMMANDS.join(", ")} atau path lengkap.` }
  if (path.isAbsolute(spec.command) && !fs.existsSync(spec.command)) return { ok: false, error: `Program ${spec.command} tidak ditemukan.` }
  const wd = checkWorkdir(spec.cwd, o)
  if (!wd.ok) return { ok: false, error: `Folder aplikasi: ${wd.error}` }
  return { ok: true, cwd: wd.path }
}

export function startApp(id: string, spec: StartSpec, o: { dataDir: string; protect?: string[]; home?: string; now?: number }): StartResult {
  if (!/^[a-z0-9-]{1,32}$/.test(id)) return { ok: false, error: "Id aplikasi tidak valid." }
  const now = o.now ?? Date.now()
  const prev = starts.get(id)
  if (prev && now - prev.at < 90_000 && alive(prev.pid)) return { ok: false, error: "Sedang dinyalakan. Tunggu sebentar lalu cek lagi." }
  const c = checkStart(spec, { home: o.home, protect: o.protect })
  if (!c.ok) return c
  const dir = path.join(o.dataDir, "logs")
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  const log = path.join(dir, `app-${id}.log`)
  const fd = fs.openSync(log, "a", 0o600)
  try {
    fs.writeSync(fd, `\n--- ${new Date(now).toISOString()} harness menjalankan: ${spec.command} ${spec.args.join(" ")} (di ${c.cwd})\n`)
    const child = spawn(spec.command, spec.args, { cwd: c.cwd, env: startEnv(process.env, o.home), detached: true, stdio: ["ignore", fd, fd] })
    if (!child.pid) return { ok: false, error: `Gagal menjalankan ${spec.command}.` }
    child.on("error", () => starts.delete(id))
    child.unref()
    starts.set(id, { pid: child.pid, at: now })
    return { ok: true, pid: child.pid, log }
  } catch (e) {
    return { ok: false, error: (e as Error).message }
  } finally {
    fs.closeSync(fd)
  }
}

/* ---------- mematikan aplikasi ---------- */

const run = (cmd: string, args: string[], o: { cwd?: string; env?: NodeJS.ProcessEnv; timeout?: number } = {}) =>
  new Promise<{ code: number; out: string }>((resolve) => {
    execFile(cmd, args, { cwd: o.cwd, env: o.env, timeout: o.timeout ?? 20_000, maxBuffer: 1 << 20 }, (err, stdout, stderr) => {
      const code = err ? (typeof (err as NodeJS.ErrnoException & { code?: unknown }).code === "number" ? Number((err as { code: number }).code) : 1) : 0
      resolve({ code, out: `${stdout}${stderr}`.trim() })
    })
  })

/** Port dari URL aplikasi, hanya untuk alamat loopback. */
export function loopbackPort(url: string): number | null {
  try {
    const u = new URL(url)
    if (!["127.0.0.1", "localhost", "[::1]"].includes(u.hostname)) return null
    return Number(u.port || (u.protocol === "https:" ? 443 : 80))
  } catch {
    return null
  }
}

/** PID yang mendengarkan di port loopback, milik pengguna ini saja. */
export async function listeners(port: number): Promise<number[]> {
  const r = await run("lsof", ["-nP", "-t", "-a", `-u${process.getuid?.() ?? os.userInfo().uid}`, `-iTCP:${port}`, "-sTCP:LISTEN"], { timeout: 5000 })
  return [...new Set(r.out.split(/\s+/).map(Number).filter((n) => Number.isInteger(n) && n > 1))]
}

const RUNTIME = /^(node|npm|npx|pnpm|bun|next|next-server|deno)$/i

/** Naik dari proses pendengar ke induk yang masih runtime aplikasi (mis. `next dev` di atas next-server). Berhenti di shell/launchd. */
export async function appProcessTree(pid: number, self = process.pid): Promise<number[]> {
  const chain = [pid]
  let cur = pid
  for (let i = 0; i < 6; i++) {
    const r = await run("ps", ["-o", "ppid=,comm=", "-p", String(cur)], { timeout: 3000 })
    const m = /^\s*(\d+)\s+(.+)$/.exec(r.out)
    if (!m) break
    const ppid = Number(m[1])
    if (ppid <= 1 || ppid === self) break
    const p = await run("ps", ["-o", "comm=", "-p", String(ppid)], { timeout: 3000 })
    const name = path.basename(p.out.trim())
    if (!RUNTIME.test(name)) break
    chain.push(ppid)
    cur = ppid
  }
  return chain
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export type StopResult = { ok: true; how: "command" | "signal"; detail: string } | { ok: false; error: string }

/**
 * Matikan aplikasi. Dengan `stop` terdaftar (mis. `bash scripts/launchagent.sh uninstall` untuk layanan launchd):
 * jalankan perintah itu. Tanpa itu: kirim SIGTERM ke proses yang mendengarkan di port loopback aplikasi
 * (beserta induk runtime-nya), lalu SIGKILL bila setelah 6 detik masih hidup. Harness sendiri tidak pernah disentuh.
 */
export async function stopApp(app: { id: string; url: string; stop?: StartSpec }, o: { home?: string; protect?: string[]; selfPort?: number; dataDir?: string } = {}): Promise<StopResult> {
  if (app.stop) {
    const c = checkStart(app.stop, { home: o.home, protect: o.protect })
    if (!c.ok) return c
    const r = await run(app.stop.command, app.stop.args, { cwd: c.cwd, env: startEnv(process.env, o.home) })
    if (o.dataDir) {
      try {
        fs.mkdirSync(path.join(o.dataDir, "logs"), { recursive: true, mode: 0o700 })
        fs.appendFileSync(path.join(o.dataDir, "logs", `app-${app.id}.log`), `\n--- ${new Date().toISOString()} harness mematikan: ${app.stop.command} ${app.stop.args.join(" ")} (kode ${r.code})\n${r.out}\n`)
      } catch {}
    }
    return r.code === 0 ? { ok: true, how: "command", detail: r.out.slice(0, 300) } : { ok: false, error: `Perintah matikan gagal (kode ${r.code}): ${r.out.slice(0, 200)}` }
  }
  const port = loopbackPort(app.url)
  if (!port) return { ok: false, error: "Hanya aplikasi di alamat lokal (127.0.0.1/localhost) yang bisa dimatikan tanpa perintah matikan." }
  if (port === o.selfPort) return { ok: false, error: "Port itu milik harness sendiri." }
  const pids = await listeners(port)
  if (!pids.length) return { ok: false, error: "Tidak ada proses yang mendengarkan di port itu." }
  const all = new Set<number>()
  for (const pid of pids) for (const p of await appProcessTree(pid)) if (p !== process.pid) all.add(p)
  const kill = (sig: NodeJS.Signals) => {
    for (const p of all)
      try {
        process.kill(p, sig)
      } catch {}
  }
  kill("SIGTERM")
  for (let i = 0; i < 12; i++) {
    await sleep(500)
    if (!(await listeners(port)).length) break
  }
  if ((await listeners(port)).length) kill("SIGKILL")
  starts.delete(app.id)
  return { ok: true, how: "signal", detail: `SIGTERM ke ${[...all].join(", ")}` }
}
