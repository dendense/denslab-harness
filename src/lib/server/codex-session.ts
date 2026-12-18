// Lokasi file sesi Codex CLI. Hanya modul node (tanpa DB) agar bisa dites langsung.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

/** `$CODEX_HOME/sessions/YYYY/MM/DD/rollout-…-<thread>.jsonl`, dicari di 3 folder hari terbaru. */
export function codexSessionFile(threadId: string, home = process.env.CODEX_HOME || path.join(os.homedir(), ".codex")): string | null {
  if (!/^[\w-]+$/.test(threadId)) return null
  const root = path.join(home, "sessions")
  const subdirs = (dir: string) => {
    try {
      return fs.readdirSync(dir).filter((n) => /^\d+$/.test(n)).sort().reverse()
    } catch {
      return []
    }
  }
  const days: string[] = []
  for (const y of subdirs(root)) for (const mo of subdirs(path.join(root, y))) for (const d of subdirs(path.join(root, y, mo))) if (days.length < 3) days.push(path.join(root, y, mo, d))
  for (const dir of days) {
    const f = fs.readdirSync(dir).find((n) => n.endsWith(`-${threadId}.jsonl`))
    if (f) return path.join(dir, f)
  }
  return null
}
