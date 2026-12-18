// Password panel (scrypt + salt), sesi cookie httpOnly, dan rate limit login.
import crypto from "node:crypto"
import { cookies } from "next/headers"

import { DEFAULT_CONFIG, configSchema, type HarnessConfig } from "@/lib/config"
import { getDb, getSetting, setSetting } from "./db"

export const SESSION_COOKIE = "dh_session"
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 }

/* ---------- password ---------- */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16)
  const hash = crypto.scryptSync(password.normalize("NFKC"), salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p, maxmem: 64 * 1024 * 1024 })
  return ["scrypt", SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString("base64"), hash.toString("base64")].join("$")
}

export function verifyPassword(password: string, stored: string): boolean {
  const [alg, n, r, p, saltB64, hashB64] = stored.split("$")
  if (alg !== "scrypt" || !saltB64 || !hashB64) return false
  const expected = Buffer.from(hashB64, "base64")
  const got = crypto.scryptSync(password.normalize("NFKC"), Buffer.from(saltB64, "base64"), expected.length, { N: Number(n), r: Number(r), p: Number(p), maxmem: 64 * 1024 * 1024 })
  return got.length === expected.length && crypto.timingSafeEqual(got, expected)
}

/* ---------- konfigurasi ---------- */
export function isConfigured(): boolean {
  return Boolean(getSetting<string>("password_hash"))
}

export function readConfig(): HarnessConfig {
  const raw = getSetting<unknown>("config")
  const parsed = configSchema.safeParse({ ...DEFAULT_CONFIG, ...(raw as object) })
  return parsed.success ? parsed.data : DEFAULT_CONFIG
}

export function writeConfig(cfg: HarnessConfig) {
  setSetting("config", cfg)
}

export function setPassword(password: string) {
  setSetting("password_hash", hashPassword(password))
  // Ganti password = semua sesi lama keluar.
  getDb().exec("DELETE FROM sessions")
}

export function checkPassword(password: string): boolean {
  const stored = getSetting<string>("password_hash")
  return Boolean(stored) && verifyPassword(password, stored!)
}

/* ---------- sesi ---------- */
const sha = (s: string) => crypto.createHash("sha256").update(s).digest("hex")

export function createSession(userAgent: string | null): string {
  const token = crypto.randomBytes(32).toString("base64url")
  const now = Date.now()
  getDb().prepare("INSERT INTO sessions (id, created_at, last_seen, user_agent) VALUES (?, ?, ?, ?)").run(sha(token), now, now, (userAgent || "").slice(0, 200))
  return token
}

export function deleteSession(token: string | undefined) {
  if (token) getDb().prepare("DELETE FROM sessions WHERE id = ?").run(sha(token))
}

/** Sesi valid bila ada dan belum melewati batas idle (Settings → Kunci otomatis). Memperbarui last_seen. */
export function touchSession(token: string | undefined): boolean {
  if (!token) return false
  const db = getDb()
  const row = db.prepare("SELECT last_seen FROM sessions WHERE id = ?").get(sha(token)) as { last_seen: number } | undefined
  if (!row) return false
  const { autolock } = readConfig()
  const now = Date.now()
  if (autolock > 0 && now - row.last_seen > autolock * 60_000) {
    db.prepare("DELETE FROM sessions WHERE id = ?").run(sha(token))
    return false
  }
  if (now - row.last_seen > 15_000) db.prepare("UPDATE sessions SET last_seen = ? WHERE id = ?").run(now, sha(token))
  return true
}

/** Seperti touchSession tetapi tanpa memperbarui last_seen: untuk koneksi SSE yang terbuka lama. */
export function sessionAlive(token: string | undefined): boolean {
  if (!token) return false
  const row = getDb().prepare("SELECT last_seen FROM sessions WHERE id = ?").get(sha(token)) as { last_seen: number } | undefined
  if (!row) return false
  const { autolock } = readConfig()
  return !(autolock > 0 && Date.now() - row.last_seen > autolock * 60_000)
}

export async function sessionToken(): Promise<string | undefined> {
  return (await cookies()).get(SESSION_COOKIE)?.value
}

export async function hasSession(): Promise<boolean> {
  const jar = await cookies()
  return touchSession(jar.get(SESSION_COOKIE)?.value)
}

export function sessionCookie(token: string, secure: boolean) {
  return { name: SESSION_COOKIE, value: token, httpOnly: true, sameSite: "strict" as const, secure, path: "/" }
}

/* ---------- rate limit login: 5 gagal → kunci 30 detik ---------- */
const g = globalThis as unknown as { __loginFails?: Map<string, { fails: number; until: number }> }
const fails = (g.__loginFails ??= new Map())

export function loginBlockedFor(key: string): number {
  const e = fails.get(key)
  return e && e.until > Date.now() ? Math.ceil((e.until - Date.now()) / 1000) : 0
}

export function recordLoginFailure(key: string): { left: number; lockedFor: number } {
  const e = fails.get(key) ?? { fails: 0, until: 0 }
  e.fails += 1
  if (e.fails >= 5) {
    e.fails = 0
    e.until = Date.now() + 30_000
  }
  fails.set(key, e)
  return { left: e.until > Date.now() ? 0 : 5 - e.fails, lockedFor: loginBlockedFor(key) }
}

export function clearLoginFailures(key: string) {
  fails.delete(key)
}
