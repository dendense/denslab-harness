// Menyalakan aplikasi terdaftar (Rin Studio, Trading Desk, …) saat servernya mati.
// Tanpa shell, proses terlepas (detached) agar tetap hidup walau harness dimulai ulang.
// Hanya modul node (tanpa DB) agar bisa dites langsung.
import { spawn } from "node:child_process"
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
