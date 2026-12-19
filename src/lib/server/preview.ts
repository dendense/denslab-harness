// Pratinjau file buatan agent di panel Browser harness (mis. website statis index.html).
//
// Keamanan:
//   - Akses lewat token acak per folder kerja (bukan cookie sesi: cookie SameSite=Strict tidak ikut ke halaman
//     yang di-sandbox, dan memang tidak boleh). Token kedaluwarsa, hanya memberi hak BACA file di folder itu.
//   - Halaman dilayani dengan CSP `sandbox` (origin opaque): skripnya tidak bisa memakai sesi panel atau
//     memanggil API harness (Origin null ditolak sameOrigin, cookie Strict tidak terkirim).
//   - Path di luar folder, symlink keluar, segmen tersembunyi (.git, .env) dan file rahasia ditolak.
import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"

import { SECRET_GLOBS } from "./cli-args.ts"

export const PREVIEW_TTL_MS = 2 * 60 * 60_000
export const PREVIEW_MAX_BYTES = 20 * 1024 * 1024
export const PREVIEW_CSP = "sandbox allow-scripts allow-forms allow-popups allow-modals"

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".pdf": "application/pdf",
}
export const contentType = (file: string) => TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream"

const globRe = (g: string) => new RegExp(`^${g.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`, "i")
const SECRET_RES = SECRET_GLOBS.map(globRe)
export const isSecretName = (name: string) => SECRET_RES.some((re) => re.test(name))

const g = globalThis as unknown as { __harnessPreview?: Map<string, { root: string; exp: number }> }
const tokens = (g.__harnessPreview ??= new Map())

/** Token baca untuk satu folder kerja; dipakai ulang selama masih berlaku lama. */
export function issuePreview(root: string, now = Date.now(), ttl = PREVIEW_TTL_MS): string {
  const real = fs.realpathSync(root)
  for (const [tok, v] of tokens) {
    if (v.exp <= now) tokens.delete(tok)
    else if (v.root === real && v.exp - now > ttl / 2) return tok
  }
  const tok = crypto.randomBytes(18).toString("base64url")
  tokens.set(tok, { root: real, exp: now + ttl })
  return tok
}

/** Path relatif yang aman di dalam root, atau null. `file` boleh absolut (dari chat) atau relatif. */
export function relInside(root: string, file: string): string | null {
  const real = fs.realpathSync(root)
  const abs = path.isAbsolute(file) ? path.resolve(file) : path.resolve(real, file)
  const rel = path.relative(real, abs)
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) return null
  return rel.split(path.sep).join("/")
}

export type PreviewHit = { ok: true; file: string; size: number; type: string } | { ok: false; status: number; error: string }

/** Cari file untuk token + path dari URL. Folder = index.html di dalamnya. */
export function resolvePreview(token: string, parts: string[], now = Date.now()): PreviewHit {
  const t = tokens.get(token)
  if (!t || t.exp <= now) return { ok: false, status: 404, error: "Pratinjau kedaluwarsa. Buka lagi dari chat." }
  if (parts.some((p) => !p || p === "." || p === ".." || p.startsWith(".") || p.includes("\0") || p.includes("/") || p.includes("\\")))
    return { ok: false, status: 403, error: "Path tidak diizinkan." }
  let file = path.join(t.root, ...parts)
  let real: string
  try {
    real = fs.realpathSync(file)
    if (fs.statSync(real).isDirectory()) {
      file = path.join(real, "index.html")
      real = fs.realpathSync(file)
    }
  } catch {
    return { ok: false, status: 404, error: "File tidak ditemukan." }
  }
  if (!real.startsWith(t.root + path.sep)) return { ok: false, status: 403, error: "Path tidak diizinkan." }
  if (path.relative(t.root, real).split(path.sep).some((s) => s.startsWith(".")) || isSecretName(path.basename(real))) return { ok: false, status: 403, error: "File rahasia atau tersembunyi tidak ditampilkan." }
  const st = fs.statSync(real)
  if (!st.isFile()) return { ok: false, status: 404, error: "File tidak ditemukan." }
  if (st.size > PREVIEW_MAX_BYTES) return { ok: false, status: 413, error: "File terlalu besar untuk dipratinjau." }
  return { ok: true, file: real, size: st.size, type: contentType(real) }
}
