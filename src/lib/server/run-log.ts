// Log mentah per run di <DATA_DIR>/runs/<id>.log. Hanya modul node (tanpa DB) agar bisa dites langsung.
import fs from "node:fs"
import path from "node:path"

export const LOG_MAX = 200_000
export const LOG_KEEP_MS = 30 * 24 * 60 * 60 * 1000

/** Nilai argumen panjang (system prompt, prompt, konfigurasi MCP berisi env) tidak ditulis ke log. */
export function maskArgs(args: string[], max = 160): string {
  return args.map((a) => (a.length > max ? `<${a.length} karakter>` : a === "" || /\s/.test(a) ? JSON.stringify(a) : a)).join(" ")
}

export class RunLog {
  private parts: string[] = []
  private size = 0
  private cut = false
  private t0: number
  constructor(t0 = Date.now()) {
    this.t0 = t0
  }

  add(kind: string, text: string, now = Date.now()) {
    if (this.cut) return
    const t = ((now - this.t0) / 1000).toFixed(1).padStart(6)
    const body = text.replace(/\s+$/, "").replace(/\n/g, `\n${" ".repeat(10 + kind.length + 2)}`)
    const line = `[${t}s] ${kind}  ${body}\n`
    if (this.size + line.length > LOG_MAX) {
      this.parts.push(`… log dipotong pada ${Math.round(LOG_MAX / 1000)} KB\n`)
      this.cut = true
      return
    }
    this.parts.push(line)
    this.size += line.length
  }

  head(lines: Record<string, string | number | null | undefined>) {
    for (const [k, v] of Object.entries(lines)) if (v !== null && v !== undefined && v !== "") this.parts.push(`${k.padEnd(9)} ${v}\n`)
    this.parts.push("\n")
  }

  toString() {
    return this.parts.join("")
  }
}

export const runsDir = (dataDir: string) => path.join(dataDir, "runs")
const fileOf = (dataDir: string, id: number) => path.join(runsDir(dataDir), `${Math.trunc(id)}.log`)

export function writeRunLog(dataDir: string, id: number, text: string) {
  const dir = runsDir(dataDir)
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  fs.writeFileSync(fileOf(dataDir, id), text, { mode: 0o600 })
}

export function readRunLog(dataDir: string, id: number): string | null {
  if (!Number.isInteger(id) || id < 1) return null
  try {
    return fs.readFileSync(fileOf(dataDir, id), "utf8")
  } catch {
    return null
  }
}

/** Hapus log lebih tua dari `keepMs`. Mengembalikan jumlah file yang dihapus. */
export function pruneRunLogs(dataDir: string, keepMs = LOG_KEEP_MS, now = Date.now()): number {
  const dir = runsDir(dataDir)
  let n = 0
  let names: string[] = []
  try {
    names = fs.readdirSync(dir)
  } catch {
    return 0
  }
  for (const name of names) {
    if (!/^\d+\.log$/.test(name)) continue
    const f = path.join(dir, name)
    try {
      if (now - fs.statSync(f).mtimeMs > keepMs) {
        fs.unlinkSync(f)
        n++
      }
    } catch {
      // file hilang di tengah jalan: abaikan
    }
  }
  return n
}
