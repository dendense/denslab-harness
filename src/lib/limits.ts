// Limit akun langganan dari event CLI. Murni (tanpa I/O): dipakai server dan klien.
import type { LimitWindow, LimitsDTO } from "./types"

const CLAUDE_LABEL: Record<string, string> = {
  five_hour: "5 jam",
  seven_day: "Mingguan",
  seven_day_opus: "Mingguan Opus",
  seven_day_sonnet: "Mingguan Sonnet",
}
const STATUS = new Set(["allowed", "allowed_warning", "warning", "rejected"])

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null)
const secToMs = (v: unknown) => {
  const n = num(v)
  return n === null ? null : n < 1e12 ? n * 1000 : n
}
const pct = (v: number) => Math.max(0, Math.min(100, Math.round(v * 10) / 10))

function status(v: unknown): LimitWindow["status"] {
  if (typeof v !== "string" || !STATUS.has(v)) return null
  return v === "rejected" ? "rejected" : v === "allowed" ? "allowed" : "warning"
}

function finalize(provider: string, windows: LimitWindow[], at: number): LimitsDTO {
  return { provider, windows, at }
}

/** `rate_limit_info` dari event stream-json Claude Code `{"type":"rate_limit_event"}`. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- bentuk event CLI tidak punya skema tetap
export function parseClaudeLimits(info: Record<string, any> | null | undefined, at = Date.now()): LimitsDTO | null {
  if (!info || typeof info !== "object") return null
  const windows: LimitWindow[] = []
  const uw = info.unifiedWindows
  if (uw && typeof uw === "object") {
    for (const [id, w] of Object.entries(uw as Record<string, Record<string, unknown>>)) {
      if (!w || typeof w !== "object") continue
      const u = num(w.utilization)
      windows.push({ id, label: CLAUDE_LABEL[id] ?? id.replace(/_/g, " "), usedPct: u === null ? null : pct(u <= 1 ? u * 100 : u), resetsAt: secToMs(w.resetsAt), status: status(w.status) })
    }
  }
  // Versi CLI tanpa unifiedWindows: hanya status satu jendela, tanpa persen. Jangan mengarang angka.
  if (!windows.length && typeof info.rateLimitType === "string") {
    const u = num(info.utilization)
    windows.push({ id: info.rateLimitType, label: CLAUDE_LABEL[info.rateLimitType] ?? info.rateLimitType, usedPct: u === null ? null : pct(u <= 1 ? u * 100 : u), resetsAt: secToMs(info.resetsAt), status: status(info.status) })
  }
  return windows.length ? finalize("claude", windows, at) : null
}

function codexLabel(min: number | null): string {
  if (min === null) return "Limit"
  if (min === 300) return "5 jam"
  if (min === 10080) return "Mingguan"
  if (min % 1440 === 0) return `${min / 1440} hari`
  if (min % 60 === 0) return `${min / 60} jam`
  return `${min} menit`
}

/** `rate_limits` dari file sesi Codex (`~/.codex/sessions/**​/rollout-*-<thread>.jsonl`). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- bentuk event CLI tidak punya skema tetap
export function parseCodexLimits(rl: Record<string, any> | null | undefined, at = Date.now()): LimitsDTO | null {
  if (!rl || typeof rl !== "object") return null
  const windows: LimitWindow[] = []
  for (const key of ["primary", "secondary"]) {
    const w = rl[key]
    if (!w || typeof w !== "object") continue
    const u = num(w.used_percent)
    const min = num(w.window_minutes)
    windows.push({ id: key, label: codexLabel(min), usedPct: u === null ? null : pct(u), resetsAt: secToMs(w.resets_at), status: u !== null && u >= 100 ? "rejected" : null })
  }
  return windows.length ? finalize("codex", windows, at) : null
}

/** Baris JSONL terakhir yang memuat `rate_limits` di isi file sesi Codex. */
export function codexLimitsFromSession(text: string, at = Date.now()): LimitsDTO | null {
  const lines = text.split("\n")
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!lines[i].includes('"rate_limits"')) continue
    try {
      const o = JSON.parse(lines[i])
      const rl = o?.payload?.rate_limits ?? o?.rate_limits ?? o?.payload?.info?.rate_limits
      const r = parseCodexLimits(rl, at)
      if (r) return r
    } catch {
      // baris rusak: coba baris sebelumnya
    }
  }
  return null
}

/** Jendela yang sedang habis (ditolak atau ≥100%) dan belum reset. */
export function blockedUntil(l: LimitsDTO | null | undefined, now = Date.now()): number | null {
  if (!l) return null
  let until: number | null = null
  for (const w of l.windows) {
    const full = w.status === "rejected" || (w.usedPct !== null && w.usedPct >= 100)
    if (full && w.resetsAt && w.resetsAt > now) until = Math.max(until ?? 0, w.resetsAt)
  }
  return until
}

/** Persen yang dipakai untuk tampilan: setelah waktu reset lewat, angka lama tidak berlaku lagi. */
export function shownPct(w: LimitWindow, now = Date.now()): number | null {
  if (w.resetsAt && w.resetsAt <= now) return 0
  return w.usedPct
}

/** "3j 25m", "2h 4j", "12m" (en: "3h 25m", "2d 4h"). */
export function untilText(ms: number, now = Date.now(), lang: "id" | "en" = "id"): string {
  const m = Math.max(0, Math.round((ms - now) / 60000))
  const [d, h] = lang === "en" ? ["d", "h"] : ["h", "j"]
  if (m >= 1440) return `${Math.floor(m / 1440)}${d} ${Math.floor((m % 1440) / 60)}${h}`
  if (m >= 60) return `${Math.floor(m / 60)}${h} ${m % 60}m`
  return `${m}m`
}

const LABEL_EN: Record<string, string> = { "5 jam": "5-hour", Mingguan: "Weekly", "Mingguan Opus": "Weekly Opus", "Mingguan Sonnet": "Weekly Sonnet" }

/** Label jendela limit (tersimpan dalam bahasa Indonesia) untuk ditampilkan. */
export function limitLabel(label: string, lang: "id" | "en"): string {
  if (lang === "id") return label
  return LABEL_EN[label] ?? label.replace(/^(\d+) hari$/, "$1 days").replace(/^(\d+) jam$/, "$1 h").replace(/^(\d+) menit$/, "$1 min")
}
