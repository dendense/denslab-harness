// Jadwal tulis ke vault Obsidian (Tahap 8b): dikumpulkan dan ditunda 30 detik supaya Obsidian Sync/iCloud
// tidak ribut, lalu catatan proyek ditulis ulang (hanya bagian harness) dan log harian ditambah.
import { execFileSync } from "node:child_process"
import fs from "node:fs"

import { agentModel } from "@/lib/config"

import { readConfig } from "./auth"
import { DATA_DIR, getDb } from "./db"
import { appendLog, atomicWrite, checkVault, logLine, logPath, mergeManaged, noteHeader, notePath, renderBlock, ymd, type RunStats } from "./obsidian"
import { getLimits, listAgents } from "./store"

export const DEBOUNCE_MS = 30_000

const g = globalThis as unknown as { __harnessObsidian?: { timer: ReturnType<typeof setTimeout> | null; lines: Map<string, string[]> } }
const state = (g.__harnessObsidian ??= { timer: null, lines: new Map() })

let repoCache: string | null | undefined
function repo(): string | null {
  if (repoCache !== undefined) return repoCache
  try {
    const url = execFileSync("git", ["remote", "get-url", "origin"], { cwd: process.cwd(), encoding: "utf8", timeout: 3000 }).trim()
    repoCache = url.replace(/^git@([^:]+):/, "$1/").replace(/^https?:\/\//, "").replace(/\.git$/, "") || null
  } catch {
    repoCache = null
  }
  return repoCache
}

function stats(since: number): RunStats {
  const r = getDb()
    .prepare("SELECT COUNT(*) AS runs, SUM(status = 'done') AS done, SUM(status = 'failed') AS failed, COALESCE(SUM(tokens_in + tokens_out), 0) AS tokens FROM tasks WHERE ended_at >= ?")
    .get(since) as { runs: number; done: number | null; failed: number | null; tokens: number }
  return { runs: r.runs, done: r.done ?? 0, failed: r.failed ?? 0, tokens: r.tokens }
}

/** Dipanggil runner saat tugas selesai/gagal. Tidak melakukan apa pun bila sinkron Obsidian mati. */
export function noteTaskEnded(t: { at: number; agent: string; title: string; ok: boolean; tokens: number; files: string[]; text: string }) {
  const cfg = readConfig()
  if (!cfg.obsidian.enabled) return
  const day = ymd(t.at)
  state.lines.set(day, [...(state.lines.get(day) ?? []), logLine(t, cfg.lang)])
  if (!state.timer) state.timer = setTimeout(() => void flushObsidian().catch(() => {}), DEBOUNCE_MS)
}

export const hasPendingObsidian = () => state.lines.size > 0

/** Tulis sekarang. Mengembalikan file yang ditulis, atau error bila vault tidak sah. */
export async function flushObsidian(now = Date.now()): Promise<{ ok: true; files: string[] } | { ok: false; error: string }> {
  if (state.timer) clearTimeout(state.timer)
  state.timer = null
  const cfg = readConfig()
  const v = checkVault(cfg.obsidian.vault, cfg.obsidian.folder, { protect: [process.cwd(), DATA_DIR] })
  if (!v.ok) return v
  const files: string[] = []
  for (const [day, lines] of state.lines) {
    const f = logPath(v.dir, day)
    appendLog(f, day, lines, cfg.lang)
    files.push(f)
  }
  state.lines.clear()

  const d = new Date(now)
  const today = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const week = today - ((d.getDay() + 6) % 7) * 86_400_000 // Senin
  const agents = listAgents()
  const name = new Map(agents.map((a) => [a.id, a.name]))
  const recent = (
    getDb().prepare("SELECT id, title, agent_id, status, ended_at, created_at, tokens_in + tokens_out AS tokens FROM tasks WHERE status IN ('done', 'failed') ORDER BY COALESCE(ended_at, created_at) DESC LIMIT 10").all() as {
      id: number
      title: string
      agent_id: string
      status: string
      ended_at: number | null
      created_at: number
      tokens: number
    }[]
  ).map((t) => ({ id: t.id, title: t.title, agent: name.get(t.agent_id) ?? t.agent_id, status: t.status, endedAt: t.ended_at, createdAt: t.created_at, tokens: t.tokens }))
  const block = renderBlock({
    now,
    lang: cfg.lang,
    agents: agents.map((a) => ({ name: a.name, role: a.role, model: agentModel(a.model, cfg).id, orchestrator: a.kind === "orchestrator" })),
    today: stats(today),
    week: stats(week),
    limits: Object.values(getLimits()),
    recent,
  })
  const note = notePath(v.dir)
  const existing = fs.existsSync(note) ? fs.readFileSync(note, "utf8") : null
  atomicWrite(note, mergeManaged(existing, block, noteHeader(ymd(now), cfg.lang, repo())))
  files.push(note)
  return { ok: true, files }
}
