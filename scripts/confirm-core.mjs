// Inti konfirmasi tulis (tanpa I/O jaringan) — dipakai scripts/confirm-mcp.mjs dan test/confirm.test.ts.
//
// Claude CLI (mode default + --permission-prompts host) mengirim SEMUA permintaan izin ke tool ini,
// termasuk yang dulu ditolak otomatis (mis. Read di luar folder kerja). Supaya batas akses tidak melemah:
//   - Hanya Write/Edit/MultiEdit/NotebookEdit dengan path DI DALAM folder kerja yang ditanyakan ke pengguna.
//   - Selain itu langsung ditolak dengan pesan yang sama seperti sebelum fitur ini ada.
//   - Error apa pun = tolak (gagal-tertutup).
import fs from "node:fs"
import path from "node:path"

export const ASK_TOOLS = new Set(["Write", "Edit", "MultiEdit", "NotebookEdit"])
export const PREVIEW_MAX = 4000
export const PREVIEW_LINES = 20
export const OUTSIDE = "Ditolak harness: hanya file di dalam folder kerja yang boleh diubah, dan aksi selain mengubah file tidak boleh di sini."

/** Path asli (symlink diikuti) bila ada; untuk file baru, folder induk terdekat yang ada + sisa path. */
export function realish(p) {
  let cur = path.resolve(p)
  const rest = []
  for (;;) {
    try {
      return path.join(fs.realpathSync(cur), ...rest.reverse())
    } catch {
      const parent = path.dirname(cur)
      if (parent === cur) return path.resolve(p)
      rest.push(path.basename(cur))
      cur = parent
    }
  }
}

export function inside(file, root) {
  const r = realish(root)
  const f = realish(file)
  return f === r ? false : f.startsWith(r + path.sep)
}

const clip = (s, n = PREVIEW_MAX) => (s.length > n ? s.slice(0, n) + "\n…" : s)
const head = (s) => {
  const lines = String(s ?? "").split("\n")
  return lines.slice(0, PREVIEW_LINES).join("\n") + (lines.length > PREVIEW_LINES ? `\n… (+${lines.length - PREVIEW_LINES} baris)` : "")
}
const diff = (a, b) =>
  [...String(a ?? "").split("\n").map((l) => `- ${l}`), ...String(b ?? "").split("\n").map((l) => `+ ${l}`)].join("\n")

/** Ringkasan perubahan untuk kartu di chat (maks 4 KB). */
export function preview(tool, input, exists) {
  if (tool === "Write") return clip(`${exists ? "(menimpa file)" : "(file baru)"}\n${head(input.content)}`)
  if (tool === "Edit") return clip(diff(input.old_string, input.new_string))
  if (tool === "MultiEdit") return clip((input.edits ?? []).map((e) => diff(e.old_string, e.new_string)).join("\n\n"))
  if (tool === "NotebookEdit") return clip(`(${input.edit_mode ?? "replace"} sel)\n${head(input.new_source)}`)
  return ""
}

/**
 * Putuskan permintaan izin dari CLI.
 * @returns {{ ask: { tool: string, path: string, preview: string } } | { deny: string }}
 */
export function classify(payload, cwd) {
  try {
    const tool = payload?.tool_name
    const input = payload?.input ?? {}
    if (!ASK_TOOLS.has(tool)) return { deny: OUTSIDE }
    const file = input.file_path ?? input.notebook_path
    if (typeof file !== "string" || !path.isAbsolute(file) || !inside(file, cwd)) return { deny: OUTSIDE }
    const rel = path.relative(realish(cwd), realish(file))
    return { ask: { tool, path: rel, preview: preview(tool, input, fs.existsSync(file)) } }
  } catch {
    return { deny: OUTSIDE }
  }
}

/** Teks jawaban tool izin untuk Claude CLI. */
export function answer(decision, input, note) {
  if (decision === "allow") return JSON.stringify({ behavior: "allow", updatedInput: input ?? {} })
  return JSON.stringify({ behavior: "deny", message: note || "Pengguna menolak perubahan ini. Jangan mencoba lagi; tuliskan saranmu saja." })
}
