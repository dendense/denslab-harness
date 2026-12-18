// Validasi folder kerja agent. Tanpa impor modul server lain agar bisa dites langsung.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

export type WorkdirCheck = { ok: true; path: string } | { ok: false; error: string }

const inside = (child: string, parent: string) => {
  const rel = path.relative(parent, child)
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel))
}

/**
 * Folder harus ada, berada di dalam home minimal dua tingkat (mis. ~/Documents/proyek), tidak melewati folder
 * tersembunyi (~/.ssh, ~/.config) atau ~/Library, dan tidak bersinggungan dengan folder harness sendiri:
 * agent yang bisa mengubah kode harness bisa melonggarkan batas keamanannya sendiri.
 */
export function checkWorkdir(input: string, opts: { home?: string; protect?: string[] } = {}): WorkdirCheck {
  const home = fs.realpathSync(opts.home ?? os.homedir())
  let p = input.trim()
  if (!p) return { ok: false, error: "Folder kosong." }
  if (p === "~" || p.startsWith("~/")) p = path.join(home, p.slice(1))
  if (!path.isAbsolute(p)) return { ok: false, error: "Pakai path lengkap, mis. ~/Documents/proyek." }
  let real: string
  try {
    real = fs.realpathSync(p)
  } catch {
    return { ok: false, error: "Folder tidak ditemukan." }
  }
  if (!fs.statSync(real).isDirectory()) return { ok: false, error: "Itu file, bukan folder." }
  if (!inside(real, home)) return { ok: false, error: "Folder harus berada di dalam folder home." }
  const parts = path.relative(home, real).split(path.sep).filter(Boolean)
  if (parts.length < 2) return { ok: false, error: "Terlalu luas. Pilih folder proyek, bukan home atau Documents." }
  if (parts.some((s) => s.startsWith("."))) return { ok: false, error: "Folder tersembunyi (diawali titik) tidak diizinkan." }
  if (parts[0] === "Library") return { ok: false, error: "~/Library tidak diizinkan." }
  for (const raw of opts.protect ?? []) {
    let prot: string
    try {
      prot = fs.realpathSync(raw)
    } catch {
      continue
    }
    if (inside(real, prot) || inside(prot, real)) return { ok: false, error: "Folder harness sendiri tidak boleh dipakai agent." }
  }
  return { ok: true, path: real }
}

/** Tampilan pendek: ~/Documents/AI/rin-studio */
export function tildify(p: string, home = os.homedir()) {
  return inside(p, home) ? "~" + p.slice(home.length) : p
}
