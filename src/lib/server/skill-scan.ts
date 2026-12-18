// Mencari skill yang terpasang di Mac (Claude Code, Codex, plugin) dan membaca SKILL.md-nya.
// Hanya modul node (tanpa DB) agar bisa dites langsung.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

export interface FoundSkill {
  name: string
  description: string
  source: "claude-code" | "agents" | "codex" | "plugin"
  path: string
  size: number
}

export const SKILL_MAX = 40_000

/** Frontmatter sederhana (name, description) + isi tanpa frontmatter. */
export function parseSkill(text: string): { name: string; description: string; body: string } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text)
  const meta: Record<string, string> = {}
  if (m) {
    const lines = m[1].split(/\r?\n/)
    for (let i = 0; i < lines.length; i++) {
      const kv = /^([A-Za-z_-]+):\s*(.*)$/.exec(lines[i])
      if (!kv) continue
      let v = kv[2].trim()
      // Nilai multi-baris (>- atau |) atau baris lanjutan yang diindentasi.
      if (/^[>|][-+]?$/.test(v)) v = ""
      while (i + 1 < lines.length && /^\s+\S/.test(lines[i + 1])) v += (v ? " " : "") + lines[++i].trim()
      meta[kv[1].toLowerCase()] = v.replace(/^["']|["']$/g, "")
    }
  }
  return { name: meta.name ?? "", description: meta.description ?? "", body: (m ? text.slice(m[0].length) : text).trim() }
}

function roots(home: string): { dir: string; source: FoundSkill["source"]; depth: number }[] {
  return [
    { dir: path.join(home, ".claude", "skills"), source: "claude-code", depth: 1 },
    { dir: path.join(home, ".agents", "skills"), source: "agents", depth: 1 },
    { dir: path.join(home, ".codex", "skills"), source: "codex", depth: 1 },
    { dir: path.join(home, ".claude", "plugins", "marketplaces"), source: "plugin", depth: 4 },
  ]
}

/** Semua SKILL.md yang ditemukan, satu per nama (Claude Code diutamakan), tanpa folder sampah/sinkron. */
export function scanSkills(home = os.homedir()): FoundSkill[] {
  const out = new Map<string, FoundSkill>()
  const seen = new Set<string>()
  const visit = (dir: string, source: FoundSkill["source"], depth: number) => {
    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of entries) {
      if (e.name.startsWith(".") || e.name === "synced" || e.name === "node_modules") continue
      const p = path.join(dir, e.name)
      let isDir = e.isDirectory()
      if (e.isSymbolicLink()) {
        try {
          isDir = fs.statSync(p).isDirectory()
        } catch {
          continue
        }
      }
      if (!isDir) continue
      const file = path.join(p, "SKILL.md")
      if (fs.existsSync(file)) {
        let real: string
        try {
          real = fs.realpathSync(file)
        } catch {
          continue
        }
        if (seen.has(real)) continue
        seen.add(real)
        try {
          const st = fs.statSync(real)
          const { name, description } = parseSkill(fs.readFileSync(real, "utf8").slice(0, 8000))
          const key = (name || e.name).toLowerCase()
          if (!out.has(key)) out.set(key, { name: name || e.name, description: description.slice(0, 400), source, path: file, size: st.size })
        } catch {
          // file tak terbaca: lewati
        }
      } else if (depth > 1) visit(p, source, depth - 1)
    }
  }
  for (const r of roots(home)) visit(r.dir, r.source, r.depth)
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name))
}

/** Isi skill untuk diimpor. Hanya path yang ada di hasil scan yang boleh dibaca. */
export function readFoundSkill(p: string, home = os.homedir()): { name: string; description: string; content: string; truncated: boolean } | null {
  const hit = scanSkills(home).find((s) => s.path === p)
  if (!hit) return null
  const { name, description, body } = parseSkill(fs.readFileSync(hit.path, "utf8"))
  const truncated = body.length > SKILL_MAX
  return { name: name || hit.name, description, content: truncated ? body.slice(0, SKILL_MAX) : body, truncated }
}
