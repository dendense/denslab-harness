// Simpan & baca memory agent (Tahap 8a). Tanpa panggilan AI: memory ditulis dari blok <memory> di jawaban
// agent sendiri atau ditambah manual dari Settings → Agents.
import { MEMORY_PER_AGENT, MEMORY_TEXT_MAX, TEAM, looksSecret, normMemory, overLimit, selectMemories, type MemoryItem, type MemoryKind, type MemoryRow } from "../memory.ts"

import { SECRET_GLOBS } from "./cli-args.ts"
import { getDb } from "./db.ts"

interface Raw {
  id: number
  agent_id: string
  kind: string
  text: string
  pinned: number
  uses: number
  created_at: number
  last_used: number | null
}

const toRow = (r: Raw): MemoryRow => ({ id: r.id, agentId: r.agent_id, kind: r.kind as MemoryKind, text: r.text, pinned: !!r.pinned, uses: r.uses, createdAt: r.created_at, lastUsed: r.last_used })

export function listMemories(agentId: string): MemoryRow[] {
  return (getDb().prepare("SELECT * FROM memories WHERE agent_id = ? ORDER BY pinned DESC, created_at DESC, id DESC").all(agentId) as unknown as Raw[]).map(toRow)
}

export function getMemory(id: number): MemoryRow | null {
  const r = getDb().prepare("SELECT * FROM memories WHERE id = ?").get(id) as Raw | undefined
  return r ? toRow(r) : null
}

/** Buang yang tidak di-pin dengan skor terendah bila lewat batas 60. */
function prune(agentId: string, now: number) {
  const ids = overLimit(listMemories(agentId), MEMORY_PER_AGENT, now)
  const del = getDb().prepare("DELETE FROM memories WHERE id = ?")
  for (const id of ids) del.run(id)
}

/** Simpan satu memory. Sama (setelah dinormalisasi) = diperbarui, bukan diduplikasi. Null bila ditolak. */
export function saveMemory(agentId: string, m: { kind: MemoryKind; text: string; pinned?: boolean }, taskId: number | null = null, now = Date.now()): MemoryRow | null {
  const text = m.text.trim().replace(/\s+/g, " ").slice(0, MEMORY_TEXT_MAX).trim()
  const norm = normMemory(text)
  if (!norm || looksSecret(text, SECRET_GLOBS)) return null
  getDb()
    .prepare(
      `INSERT INTO memories (agent_id, kind, text, norm, pinned, task_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(agent_id, norm) DO UPDATE SET kind = excluded.kind, text = excluded.text, task_id = COALESCE(excluded.task_id, task_id), pinned = MAX(pinned, excluded.pinned), created_at = excluded.created_at`,
    )
    .run(agentId, m.kind, text, norm, m.pinned ? 1 : 0, taskId, now)
  prune(agentId, now)
  const r = getDb().prepare("SELECT * FROM memories WHERE agent_id = ? AND norm = ?").get(agentId, norm) as Raw | undefined
  return r ? toRow(r) : null
}

/** Memory dari jawaban agent. `team` hanya dihormati bila parser mengizinkannya (orchestrator). */
export function saveMemoryItems(agentId: string, items: MemoryItem[], taskId: number | null, now = Date.now()): number {
  let n = 0
  for (const it of items) if (saveMemory(it.team ? TEAM : agentId, it, taskId, now)) n++
  return n
}

export function updateMemory(id: number, patch: { pinned?: boolean; text?: string; kind?: MemoryKind }): MemoryRow | null {
  const cur = getMemory(id)
  if (!cur) return null
  if (patch.pinned !== undefined) getDb().prepare("UPDATE memories SET pinned = ? WHERE id = ?").run(patch.pinned ? 1 : 0, id)
  if (patch.kind) getDb().prepare("UPDATE memories SET kind = ? WHERE id = ?").run(patch.kind, id)
  if (patch.text !== undefined) {
    const text = patch.text.trim().replace(/\s+/g, " ").slice(0, MEMORY_TEXT_MAX).trim()
    const norm = normMemory(text)
    if (!norm || looksSecret(text, SECRET_GLOBS)) return null
    getDb().prepare("UPDATE OR IGNORE memories SET text = ?, norm = ? WHERE id = ?").run(text, norm, id)
  }
  return getMemory(id)
}

export function deleteMemory(id: number) {
  getDb().prepare("DELETE FROM memories WHERE id = ?").run(id)
}

/** Memory untuk satu run: milik agent + tim, sesuai anggaran. Menaikkan uses/last_used yang terpilih. */
export function pickMemories(agentId: string, prompt: string, now = Date.now()): MemoryRow[] {
  const rows = agentId === TEAM ? listMemories(TEAM) : [...listMemories(agentId), ...listMemories(TEAM)]
  const picked = selectMemories(rows, prompt, { now })
  const mark = getDb().prepare("UPDATE memories SET uses = uses + 1, last_used = ? WHERE id = ?")
  for (const m of picked) mark.run(now, m.id)
  return picked
}
