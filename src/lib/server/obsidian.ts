// Progres ke vault Obsidian (Tahap 8b), ditulis harness sendiri dari data tugas: 0 token.
// Murni + fs saja (tanpa DB) supaya bisa dites langsung; pengumpul data & jadwal ada di obsidian-sync.ts.
//   <vault>/<folder>/denslab-harness.md              catatan proyek; hanya bagian di antara penanda yang diubah
//   <vault>/<folder>/denslab-harness/log/YYYY-MM-DD.md  log harian; hanya ditambah di akhir
import fs from "node:fs"
import path from "node:path"

import { checkWorkdir } from "./workdir.ts"

export const NOTE_SLUG = "denslab-harness"
export const START = "<!-- harness:start -->"
export const END = "<!-- harness:end -->"
export const SUMMARY_MAX = 160

type Lang = "id" | "en"
const TX = {
  id: {
    head: "Bagian ini ditulis Denslab Harness; teks di luar penanda tidak diubah.",
    updated: "Diperbarui",
    agents: "Agent",
    runs: "Run",
    today: "Hari ini",
    week: "Minggu ini",
    runsLine: "{runs} run · {done} selesai · {failed} gagal · {tokens} token",
    limits: "Sisa limit",
    noLimits: "belum dilaporkan CLI",
    resets: "reset",
    recent: "10 tugas terakhir",
    none: "Belum ada tugas.",
    defaultModel: "bawaan",
    done: "selesai",
    failed: "gagal",
    logTitle: "Log harness",
    noteTitle: "dashboard multi-agent pribadi (sebagian ditulis harness)",
    files: "file",
  },
  en: {
    head: "This section is written by Denslab Harness; text outside the markers is never changed.",
    updated: "Updated",
    agents: "Agents",
    runs: "Runs",
    today: "Today",
    week: "This week",
    runsLine: "{runs} runs · {done} done · {failed} failed · {tokens} tokens",
    limits: "Limits left",
    noLimits: "not reported by the CLI yet",
    resets: "resets",
    recent: "Last 10 tasks",
    none: "No tasks yet.",
    defaultModel: "default",
    done: "done",
    failed: "failed",
    logTitle: "Harness log",
    noteTitle: "personal multi-agent dashboard (partly written by the harness)",
    files: "files",
  },
} as const
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""))

export const ymd = (ms: number) => {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}
export const hhmm = (ms: number) => {
  const d = new Date(ms)
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`
}
export const fmtTokens = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n))
/** Satu baris aman untuk markdown: tanpa baris baru, pipa, atau penanda HTML. */
export const oneLine = (s: string, max = SUMMARY_MAX) => {
  const t = s.replace(/<!--|-->/g, "").replace(/[\r\n]+/g, " ").replace(/\|/g, "/").replace(/\s+/g, " ").trim()
  return t.length > max ? t.slice(0, max - 1).trimEnd() + "…" : t
}

export type VaultCheck = { ok: true; vault: string; dir: string } | { ok: false; error: string }

/** Folder vault harus lolos checkWorkdir dan punya `.obsidian/`; `folder` relatif di dalam vault. */
export function checkVault(vault: string, folder: string, o: { home?: string; protect?: string[] } = {}): VaultCheck {
  const c = checkWorkdir(vault, o)
  if (!c.ok) return c
  if (!fs.existsSync(path.join(c.path, ".obsidian"))) return { ok: false, error: "Itu bukan vault Obsidian (tidak ada folder .obsidian)." }
  const rel = folder.trim().replace(/^\/+|\/+$/g, "")
  if (rel.split("/").some((s) => s === ".." || s.startsWith("."))) return { ok: false, error: "Folder catatan harus di dalam vault." }
  const dir = path.resolve(c.path, rel)
  if (dir !== c.path && !dir.startsWith(c.path + path.sep)) return { ok: false, error: "Folder catatan harus di dalam vault." }
  return { ok: true, vault: c.path, dir }
}

export const notePath = (dir: string) => path.join(dir, `${NOTE_SLUG}.md`)
export const logPath = (dir: string, day: string) => path.join(dir, NOTE_SLUG, "log", `${day}.md`)

/** Tulis atomik: file sementara di folder yang sama lalu rename. */
export function atomicWrite(file: string, content: string) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.tmp`)
  fs.writeFileSync(tmp, content)
  fs.renameSync(tmp, file)
}

/**
 * Ganti isi di antara penanda. Teks di luar penanda tidak diubah. File baru = `header` + blok;
 * file lama tanpa penanda = blok ditambahkan di akhir.
 */
export function mergeManaged(existing: string | null, block: string, header: string): string {
  const wrapped = `${START}\n${block.trim()}\n${END}`
  if (existing === null) return `${header.trimEnd()}\n\n${wrapped}\n`
  const a = existing.indexOf(START)
  const b = a >= 0 ? existing.indexOf(END, a) : -1
  if (a >= 0 && b > a) return existing.slice(0, a) + wrapped + existing.slice(b + END.length)
  return `${existing.replace(/\s*$/, "")}\n\n${wrapped}\n`
}

export function noteHeader(day: string, lang: Lang, repo: string | null) {
  return ["---", "tags: [proyek, harness]", "status: aktif", repo ? `repo: ${repo}` : null, `diperbarui: ${day}`, "---", "", `# ${NOTE_SLUG} — ${TX[lang].noteTitle}`]
    .filter((l) => l !== null)
    .join("\n")
}

export interface RunStats {
  runs: number
  done: number
  failed: number
  tokens: number
}
export interface NoteTask {
  id: number
  title: string
  agent: string
  status: string
  endedAt: number | null
  createdAt: number
  tokens: number
}
export interface NoteData {
  now: number
  lang: Lang
  agents: { name: string; role: string; model: string | null; orchestrator: boolean }[]
  today: RunStats
  week: RunStats
  limits: { provider: string; windows: { label: string; usedPct: number | null; resetsAt: number | null }[] }[]
  recent: NoteTask[]
}

export function renderBlock(d: NoteData): string {
  const x = TX[d.lang]
  const runs = (s: RunStats) => fill(x.runsLine, { ...s, tokens: fmtTokens(s.tokens) })
  const out = [`> ${x.head} ${x.updated}: ${ymd(d.now)} ${hhmm(d.now)}.`, "", `## ${x.agents}`, ""]
  for (const a of d.agents) out.push(`- **${oneLine(a.name, 40)}**${a.orchestrator ? " (orchestrator)" : ""} — ${oneLine(a.role, 60)} · \`${a.model ?? x.defaultModel}\``)
  out.push("", `## ${x.runs}`, "", `- ${x.today}: ${runs(d.today)}`, `- ${x.week}: ${runs(d.week)}`, "", `## ${x.limits}`, "")
  const wins = d.limits.flatMap((l) => l.windows.map((w) => ({ ...w, provider: l.provider })))
  if (!wins.length) out.push(`- ${x.noLimits}`)
  for (const w of wins) {
    const left = w.usedPct === null ? "?" : `${Math.max(0, 100 - Math.round(w.usedPct))}%`
    out.push(`- ${w.provider} · ${oneLine(w.label, 40)}: ${left}${w.resetsAt ? ` (${x.resets} ${ymd(w.resetsAt)} ${hhmm(w.resetsAt)})` : ""}`)
  }
  out.push("", `## ${x.recent}`, "")
  if (!d.recent.length) out.push(x.none)
  for (const t of d.recent.slice(0, 10)) {
    const when = t.endedAt ?? t.createdAt
    out.push(`- ${ymd(when)} ${hhmm(when)} · ${oneLine(t.agent, 40)} · #${t.id} ${oneLine(t.title, 80)} · ${t.status === "done" ? x.done : t.status === "failed" ? x.failed : t.status}${t.tokens ? ` · ${fmtTokens(t.tokens)}` : ""}`)
  }
  return out.join("\n")
}

/** Satu baris log harian untuk tugas yang selesai atau gagal. */
export function logLine(t: { at: number; agent: string; title: string; ok: boolean; tokens: number; files: string[]; text: string }, lang: Lang = "id"): string {
  const x = TX[lang]
  const first = t.text.split("\n").map((l) => l.replace(/^[#>*\-\s]+/, "").trim()).find(Boolean) ?? ""
  const parts = [hhmm(t.at), oneLine(t.agent, 40), oneLine(t.title, 80), t.ok ? x.done : x.failed, `${fmtTokens(t.tokens)} token`]
  if (t.files.length) parts.push(`${x.files}: ${oneLine(t.files.slice(0, 6).join(", "), 120)}${t.files.length > 6 ? " …" : ""}`)
  if (first) parts.push(oneLine(first))
  return `- ${parts.join(" · ")}`
}

/** Tambah baris di akhir log harian; file baru diberi judul. */
export function appendLog(file: string, day: string, lines: string[], lang: Lang = "id") {
  if (!lines.length) return
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const head = fs.existsSync(file) ? "" : `# ${TX[lang].logTitle} ${day}\n\n`
  fs.appendFileSync(file, head + lines.join("\n") + "\n")
}
