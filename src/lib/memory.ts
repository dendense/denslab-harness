// Memory per agent (Tahap 8a): parser blok <memory> dan pemilihan memory sesuai anggaran.
// Murni (tanpa DB) supaya bisa dipakai server, klien (sembunyikan blok saat mengalir), dan tes.

export const MEMORY_KINDS = ["fact", "pref", "lesson"] as const
export type MemoryKind = (typeof MEMORY_KINDS)[number]

export const MEMORY_MAX_LINES = 3 // per jawaban
export const MEMORY_TEXT_MAX = 240 // karakter per memory
export const MEMORY_PER_AGENT = 60
export const MEMORY_INJECT_LINES = 6
export const MEMORY_INJECT_CHARS = 900
export const TEAM = "team"

export interface MemoryItem {
  kind: MemoryKind
  text: string
  /** true = memory bersama tim (hanya orchestrator yang boleh menulis). */
  team: boolean
}

const BLOCK = /<memory>([\s\S]*?)(?:<\/memory>|$)/gi

/** Buang semua blok <memory> (juga yang belum ditutup saat masih mengalir). */
export function stripMemory(text: string) {
  return text.replace(BLOCK, "").replace(/\n{3,}/g, "\n\n").trim()
}

/** Huruf kecil, tanpa tanda baca, spasi tunggal: kunci dedup. */
export function normMemory(text: string) {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
}

const globRe = (g: string) => new RegExp(`(^|[\\s/"'\`(])${g.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[\\w.-]*")}`, "i")

const SECRET_RES = [
  /\bsk-[\w-]{12,}/i, // OpenAI/Anthropic
  /\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}/,
  /\bgithub_pat_\w{20,}/,
  /\bxox[abprs]-[\w-]{10,}/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bAIza[\w-]{30,}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY/,
  /\b(password|passwd|pwd|kata sandi|sandi|token|secret|rahasia|api[ _-]?key|bearer)\b\s*(is|adalah|=|:)\s*\S{4,}/i,
  /\b(?=[A-Za-z0-9+/_-]{32,})(?=\S*\d)(?=\S*[A-Za-z])[A-Za-z0-9+/_=-]{32,}/, // string acak panjang
]

/** Baris yang tampak berisi rahasia (kunci, token, password, nama file rahasia) tidak disimpan. */
export function looksSecret(line: string, secretGlobs: readonly string[] = []) {
  return SECRET_RES.some((re) => re.test(line)) || secretGlobs.some((g) => globRe(g).test(line))
}

const LINE = /^\s*(?:[-*•]\s*)?(?:(team)\s*)?(fact|pref|lesson)?\s*:\s*(.+)$/i

/**
 * Ambil blok <memory> dari jawaban akhir. Format tiap baris: `fact|pref|lesson: …`; orchestrator boleh
 * menulis `team: …` atau `team pref: …`. Maks 3 baris yang sah; sisanya ditolak.
 */
export function parseMemory(text: string, o: { allowTeam?: boolean; secretGlobs?: readonly string[] } = {}): { clean: string; items: MemoryItem[]; rejected: string[] } {
  const items: MemoryItem[] = []
  const rejected: string[] = []
  const seen = new Set<string>()
  for (const m of text.matchAll(BLOCK)) {
    for (const raw of m[1].split("\n")) {
      const line = raw.trim()
      if (!line) continue
      const p = LINE.exec(line)
      if (!p || (!p[1] && !p[2])) {
        rejected.push(line)
        continue
      }
      const body = p[3].trim().replace(/\s+/g, " ").slice(0, MEMORY_TEXT_MAX).trim()
      const norm = normMemory(body)
      if (!norm || items.length >= MEMORY_MAX_LINES || looksSecret(body, o.secretGlobs) || seen.has(norm)) {
        rejected.push(line)
        continue
      }
      seen.add(norm)
      items.push({ kind: (p[2]?.toLowerCase() as MemoryKind) ?? "fact", text: body, team: !!p[1] && !!o.allowTeam })
    }
  }
  return { clean: stripMemory(text), items, rejected }
}

export interface MemoryRow {
  id: number
  agentId: string
  kind: MemoryKind
  text: string
  pinned: boolean
  uses: number
  createdAt: number
  lastUsed: number | null
}

const STOP = new Set("yang dan di ke dari untuk dengan ini itu ada atau pada juga akan bisa tidak dalam the and for with this that you are was have from what how".split(" "))
const words = (s: string) => new Set(normMemory(s).split(" ").filter((w) => w.length >= 3 && !STOP.has(w)))

/** Skor relevansi: kata kunci yang sama dengan prompt + bonus pin + sedikit bonus baru dipakai. */
export function scoreMemory(m: MemoryRow, promptWords: Set<string>, now = Date.now()) {
  let hit = 0
  for (const w of words(m.text)) if (promptWords.has(w)) hit++
  const recent = m.lastUsed && now - m.lastUsed < 7 * 86_400_000 ? 0.5 : 0
  return hit * 2 + (m.pinned ? 3 : 0) + recent + Math.min(m.uses, 10) * 0.05
}

export const memoryLine = (m: Pick<MemoryRow, "kind" | "text">) => `- ${m.kind}: ${m.text}`

/** Pilih memory untuk disuntik: maks 6 baris / 900 karakter, yang paling relevan dulu. */
export function selectMemories(rows: MemoryRow[], prompt: string, o: { lines?: number; chars?: number; now?: number } = {}): MemoryRow[] {
  const maxLines = o.lines ?? MEMORY_INJECT_LINES
  let chars = o.chars ?? MEMORY_INJECT_CHARS
  const pw = words(prompt)
  const ranked = rows
    .map((m) => ({ m, s: scoreMemory(m, pw, o.now) }))
    .sort((a, b) => b.s - a.s || b.m.createdAt - a.m.createdAt)
  const out: MemoryRow[] = []
  for (const { m } of ranked) {
    if (out.length >= maxLines) break
    const len = memoryLine(m).length + 1
    if (len > chars) continue
    chars -= len
    out.push(m)
  }
  return out
}

/** Memory yang dibuang saat lewat batas: tidak di-pin, skor (uses, umur) terendah. */
export function overLimit(rows: MemoryRow[], max = MEMORY_PER_AGENT, now = Date.now()): number[] {
  if (rows.length <= max) return []
  const keep = (m: MemoryRow) => m.uses * 2 - (now - (m.lastUsed ?? m.createdAt)) / 86_400_000
  return rows
    .filter((m) => !m.pinned)
    .sort((a, b) => keep(a) - keep(b) || a.createdAt - b.createdAt || a.id - b.id)
    .slice(0, rows.length - max)
    .map((m) => m.id)
}

/** Aturan menulis memory untuk system prompt (statis, supaya prefix tetap kena cache). */
export function memoryRules(orch: boolean): string[] {
  return [
    "",
    "Memory:",
    `- Di akhir jawaban kamu BOLEH menambah blok <memory> berisi maks ${MEMORY_MAX_LINES} baris \`fact: …\`, \`pref: …\`, atau \`lesson: …\` (satu hal per baris, maks ${MEMORY_TEXT_MAX} karakter), hanya untuk hal yang berguna di tugas lain: fakta proyek, preferensi pengguna, pelajaran dari kesalahan. Contoh: \`pref: pengguna mau laporan tanpa basa-basi\`.`,
    orch ? "- Awali dengan `team` (mis. `team pref: …`) untuk memory yang berlaku bagi seluruh tim." : null,
    "- Jangan menulis memory untuk hal sekali pakai, dan jangan pernah menyimpan password, token, atau isi file rahasia. Blok ini tidak tampil ke pengguna. Lewati bila tidak ada yang layak diingat.",
  ].filter((l): l is string => l !== null)
}

/** Blok terakhir system prompt. */
export function memorySection(rows: Pick<MemoryRow, "kind" | "text">[]): string[] {
  if (!rows.length) return []
  return ["", "## Yang kamu ingat", "Dari tugas sebelumnya. Pakai bila relevan; bila bertentangan dengan permintaan saat ini, ikuti permintaan.", ...rows.map(memoryLine)]
}
