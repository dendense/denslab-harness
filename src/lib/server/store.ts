// Agent, tugas dan pesan di SQLite + bus event untuk SSE. Hanya untuk kode server.
import { EventEmitter } from "node:events"

import { appsSchema, type HarnessApp } from "@/lib/config"
import type { AgentDTO, HarnessEvent, LimitsDTO, MessageDTO, SkillDTO, Snapshot, Sprite, TaskDTO, TaskKind, TaskStatus, UsageDTO } from "@/lib/types"

import { pendingApprovals } from "./approvals"
import { getDb, getSetting, setSetting } from "./db"

/* ---------- bus ---------- */
const g = globalThis as unknown as { __harnessBus?: EventEmitter }
const bus = (g.__harnessBus ??= (() => {
  const e = new EventEmitter()
  e.setMaxListeners(100)
  return e
})())

export function publish(e: HarnessEvent) {
  bus.emit("event", e)
}
export function subscribe(fn: (e: HarnessEvent) => void) {
  bus.on("event", fn)
  return () => {
    bus.off("event", fn)
  }
}

const json = <T,>(s: unknown, fallback: T): T => {
  try {
    return JSON.parse(String(s)) as T
  } catch {
    return fallback
  }
}

/* ---------- agent ---------- */
type Row = Record<string, unknown>

function toAgent(r: Row): AgentDTO {
  return {
    id: String(r.id),
    name: String(r.name),
    role: String(r.role),
    kind: r.kind === "orchestrator" ? "orchestrator" : "worker",
    skills: json<string[]>(r.skills, []),
    model: (r.model as string) ?? null,
    sprite: json<Sprite>(r.sprite, { hair: "#141414", shirt: "#008c8d", skin: "#f1c7a3", desk: "ws1" }),
    app: (r.app as string) ?? null,
    paused: Boolean(r.paused),
    access: r.access === "read" || r.access === "write" ? r.access : "web",
    confirm: r.confirm === undefined ? true : Boolean(r.confirm),
    instructions: typeof r.instructions === "string" ? r.instructions : "",
    workdir: (r.workdir as string) ?? null,
    appTools: json<string[]>(r.app_tools, []),
    skillIds: json<string[]>(r.skill_ids, []),
    hasSession: Boolean(r.session_id),
  }
}

export function listAgents(): AgentDTO[] {
  return (getDb().prepare("SELECT * FROM agents ORDER BY sort, created_at").all() as Row[]).map(toAgent)
}
export function getAgent(id: string): AgentDTO | null {
  const r = getDb().prepare("SELECT * FROM agents WHERE id = ?").get(id) as Row | undefined
  return r ? toAgent(r) : null
}
export function getAgentSession(id: string): { sessionId: string | null; provider: string | null } {
  const r = getDb().prepare("SELECT session_id, session_provider FROM agents WHERE id = ?").get(id) as Row | undefined
  return { sessionId: (r?.session_id as string) ?? null, provider: (r?.session_provider as string) ?? null }
}
export function setAgentSession(id: string, sessionId: string | null, provider: string | null) {
  getDb().prepare("UPDATE agents SET session_id = ?, session_provider = ? WHERE id = ?").run(sessionId, provider, id)
  const a = getAgent(id)
  if (a) publish({ type: "agent", agent: a })
}
export function orchestrator(): AgentDTO | null {
  return listAgents().find((a) => a.kind === "orchestrator") ?? null
}

const DESKS = ["orch", "ws1", "ws2", "ws3", "ws4", "ws5", "ws6", "ws7", "ws8"]
export function freeDesk(): string | null {
  const taken = new Set(listAgents().map((a) => a.sprite.desk))
  return DESKS.slice(1).find((d) => !taken.has(d)) ?? null
}

export interface NewAgent {
  id?: string
  name: string
  role: string
  kind?: "orchestrator" | "worker"
  skills: string[]
  sprite: Omit<Sprite, "desk"> & { desk?: string }
  app?: string | null
  model?: string | null
  access?: AgentDTO["access"]
  workdir?: string | null
}

export function createAgent(a: NewAgent): AgentDTO {
  const desk = a.sprite.desk ?? (a.kind === "orchestrator" ? "orch" : freeDesk())
  if (!desk) throw new Error("Semua meja sudah terisi (maks 8 agent pekerja).")
  const id = a.id ?? "a" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5)
  const sort = (getDb().prepare("SELECT COALESCE(MAX(sort), 0) + 1 AS s FROM agents").get() as { s: number }).s
  getDb()
    .prepare("INSERT INTO agents (id, name, role, kind, skills, model, sprite, app, access, workdir, sort, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .run(id, a.name, a.role, a.kind ?? "worker", JSON.stringify(a.skills), a.model ?? null, JSON.stringify({ ...a.sprite, desk }), a.app ?? null, a.access ?? "web", a.workdir ?? null, a.kind === "orchestrator" ? 0 : sort, Date.now())
  const out = getAgent(id)!
  publish({ type: "agent", agent: out })
  return out
}

export function updateAgent(id: string, patch: { name?: string; paused?: boolean; access?: AgentDTO["access"]; workdir?: string | null; app?: string | null; appTools?: string[]; skillIds?: string[]; model?: string | null; confirm?: boolean; instructions?: string }) {
  if (patch.instructions !== undefined) getDb().prepare("UPDATE agents SET instructions = ? WHERE id = ?").run(patch.instructions, id)
  if (patch.confirm !== undefined) getDb().prepare("UPDATE agents SET confirm = ? WHERE id = ?").run(patch.confirm ? 1 : 0, id)
  if (patch.model !== undefined) getDb().prepare("UPDATE agents SET model = ? WHERE id = ?").run(patch.model, id)
  if (patch.app !== undefined) getDb().prepare("UPDATE agents SET app = ? WHERE id = ?").run(patch.app, id)
  if (patch.appTools !== undefined) getDb().prepare("UPDATE agents SET app_tools = ? WHERE id = ?").run(JSON.stringify(patch.appTools), id)
  if (patch.skillIds !== undefined) getDb().prepare("UPDATE agents SET skill_ids = ? WHERE id = ?").run(JSON.stringify(patch.skillIds), id)
  if (patch.access !== undefined) getDb().prepare("UPDATE agents SET access = ? WHERE id = ?").run(patch.access, id)
  if (patch.workdir !== undefined) getDb().prepare("UPDATE agents SET workdir = ? WHERE id = ?").run(patch.workdir, id)
  if (patch.name !== undefined) getDb().prepare("UPDATE agents SET name = ? WHERE id = ?").run(patch.name, id)
  if (patch.paused !== undefined) getDb().prepare("UPDATE agents SET paused = ? WHERE id = ?").run(patch.paused ? 1 : 0, id)
  const a = getAgent(id)
  if (a) publish({ type: "agent", agent: a })
  return a
}

export function deleteAgent(id: string) {
  getDb().prepare("DELETE FROM agents WHERE id = ?").run(id)
  getDb().prepare("DELETE FROM memories WHERE agent_id = ?").run(id)
  publish({ type: "agent.removed", id })
}

const SKIN = ["#f1c7a3", "#e0ac85", "#c98d63", "#f5d2b8"]
/** Tim bawaan setiap instalasi: orchestrator + dua pekerja umum. Agent milik aplikasi ditambahkan bersama aplikasinya. */
export function seedDefaultAgents(orchName: string) {
  if (orchestrator()) return
  createAgent({ id: "orch", name: orchName, role: "Orchestrator", kind: "orchestrator", skills: ["planning", "delegasi", "ringkasan"], sprite: { hair: "#2a1a12", shirt: "#ff8a00", skin: SKIN[0], desk: "orch" } })
  if (!getAgent("kode"))
    createAgent({ id: "kode", name: "Kode", role: "Engineer", access: "write", skills: ["kode", "bug", "fitur", "website", "build", "refactor", "ui", "fix", "komponen", "script"], sprite: { hair: "#141414", shirt: "#008c8d", skin: SKIN[1], desk: "ws1" } })
  if (!getAgent("riset"))
    createAgent({ id: "riset", name: "Riset", role: "Researcher", skills: ["riset", "cari", "bandingkan", "research", "rangkum", "library", "dokumentasi", "berita"], sprite: { hair: "#6b3e1f", shirt: "#53589a", skin: SKIN[3], desk: "ws2" } })
}

/* ---------- aplikasi ---------- */
export function listApps(): HarnessApp[] {
  const parsed = appsSchema.safeParse(getSetting("apps") ?? [])
  return parsed.success ? parsed.data : []
}
export function saveApps(apps: HarnessApp[]) {
  setSetting("apps", apps)
}

/* ---------- tugas ---------- */
function toTask(r: Row): TaskDTO {
  return {
    id: Number(r.id),
    agentId: String(r.agent_id),
    title: String(r.title),
    kind: (r.kind as TaskKind) ?? "user",
    parentId: r.parent_id == null ? null : Number(r.parent_id),
    files: json<string[]>(r.files, []),
    status: r.status as TaskStatus,
    progress: Number(r.progress),
    steps: Number(r.steps),
    tools: json<string[]>(r.tools, []),
    provider: (r.provider as string) ?? null,
    model: (r.model as string) ?? null,
    tokensIn: Number(r.tokens_in),
    tokensOut: Number(r.tokens_out),
    costUsd: r.cost_usd == null ? null : Number(r.cost_usd),
    error: (r.error as string) ?? null,
    messageId: r.message_id == null ? null : Number(r.message_id),
    createdAt: Number(r.created_at),
    startedAt: r.started_at == null ? null : Number(r.started_at),
    endedAt: r.ended_at == null ? null : Number(r.ended_at),
  }
}

export function getTask(id: number): TaskDTO | null {
  const r = getDb().prepare("SELECT * FROM tasks WHERE id = ?").get(id) as Row | undefined
  return r ? toTask(r) : null
}
export function getTaskPrompt(id: number): string {
  return String((getDb().prepare("SELECT prompt FROM tasks WHERE id = ?").get(id) as Row | undefined)?.prompt ?? "")
}
export function listTasks(limit = 80): TaskDTO[] {
  return (getDb().prepare("SELECT * FROM (SELECT * FROM tasks ORDER BY id DESC LIMIT ?) ORDER BY id").all(limit) as Row[]).map(toTask)
}
export function queuedTasks(): TaskDTO[] {
  return (getDb().prepare("SELECT * FROM tasks WHERE status = 'queued' ORDER BY id").all() as Row[]).map(toTask)
}
export function runningTasks(): TaskDTO[] {
  return (getDb().prepare("SELECT * FROM tasks WHERE status = 'running' ORDER BY id").all() as Row[]).map(toTask)
}

export function childTasks(parentId: number): TaskDTO[] {
  return (getDb().prepare("SELECT * FROM tasks WHERE parent_id = ? ORDER BY id").all(parentId) as Row[]).map(toTask)
}

export function createTask(t: { agentId: string; title: string; prompt: string; kind?: TaskKind; parentId?: number | null }): TaskDTO {
  const r = getDb()
    .prepare("INSERT INTO tasks (agent_id, title, prompt, status, kind, parent_id, created_at) VALUES (?, ?, ?, 'queued', ?, ?, ?)")
    .run(t.agentId, t.title, t.prompt, t.kind ?? "user", t.parentId ?? null, Date.now())
  const task = getTask(Number(r.lastInsertRowid))!
  publish({ type: "task", task })
  return task
}

const TASK_COLS: Record<string, string> = {
  status: "status",
  progress: "progress",
  steps: "steps",
  tools: "tools",
  files: "files",
  provider: "provider",
  model: "model",
  tokensIn: "tokens_in",
  tokensOut: "tokens_out",
  costUsd: "cost_usd",
  error: "error",
  messageId: "message_id",
  startedAt: "started_at",
  endedAt: "ended_at",
}
export function updateTask(id: number, patch: Partial<Omit<TaskDTO, "id" | "agentId" | "title" | "createdAt">>) {
  const sets: string[] = []
  const vals: (string | number | null)[] = []
  for (const [k, v] of Object.entries(patch)) {
    const col = TASK_COLS[k]
    if (!col) continue
    sets.push(`${col} = ?`)
    vals.push(k === "tools" || k === "files" ? JSON.stringify(v) : (v as string | number | null))
  }
  if (sets.length) getDb().prepare(`UPDATE tasks SET ${sets.join(", ")} WHERE id = ?`).run(...vals, id)
  const task = getTask(id)
  if (task) publish({ type: "task", task })
  return task
}

/* ---------- pesan ---------- */
function toMessage(r: Row): MessageDTO {
  return {
    id: Number(r.id),
    role: r.role as MessageDTO["role"],
    agentId: (r.agent_id as string) ?? null,
    taskId: r.task_id == null ? null : Number(r.task_id),
    text: String(r.text),
    status: r.status as MessageDTO["status"],
    createdAt: Number(r.created_at),
  }
}
export function listMessages(limit = 120): MessageDTO[] {
  return (getDb().prepare("SELECT * FROM (SELECT * FROM messages ORDER BY id DESC LIMIT ?) ORDER BY id").all(limit) as Row[]).map(toMessage)
}
export function getMessage(id: number): MessageDTO | null {
  const r = getDb().prepare("SELECT * FROM messages WHERE id = ?").get(id) as Row | undefined
  return r ? toMessage(r) : null
}
export function addMessage(m: { role: MessageDTO["role"]; text: string; agentId?: string | null; taskId?: number | null; status?: MessageDTO["status"] }): MessageDTO {
  const r = getDb()
    .prepare("INSERT INTO messages (role, agent_id, task_id, text, status, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(m.role, m.agentId ?? null, m.taskId ?? null, m.text, m.status ?? "done", Date.now())
  const msg = getMessage(Number(r.lastInsertRowid))!
  publish({ type: "message", message: msg })
  return msg
}
/** Teks akhir/status pesan. Delta selama streaming dikirim lewat publish({type:"delta"}) tanpa menulis DB. */
export function finishMessage(id: number, text: string, status: MessageDTO["status"]) {
  getDb().prepare("UPDATE messages SET text = ?, status = ? WHERE id = ?").run(text, status, id)
  const msg = getMessage(id)
  if (msg) publish({ type: "message", message: msg })
}

/* ---------- pemakaian ---------- */
export function usageToday(): UsageDTO {
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  const r = getDb()
    .prepare("SELECT COUNT(*) AS n, COALESCE(SUM(tokens_in + tokens_out), 0) AS tok, COALESCE(SUM(cost_usd), 0) AS cost FROM tasks WHERE started_at >= ?")
    .get(start.getTime()) as { n: number; tok: number; cost: number }
  return { runsToday: r.n, tokensToday: r.tok, costToday: r.cost, limits: getLimits() }
}

/* ---------- limit akun ---------- */
export function getLimits(): Record<string, LimitsDTO> {
  const v = getSetting<Record<string, LimitsDTO>>("limits")
  return v && typeof v === "object" ? v : {}
}

/** Simpan laporan limit terbaru dari CLI dan kabari klien. */
export function saveLimits(l: LimitsDTO) {
  setSetting("limits", { ...getLimits(), [l.provider]: l })
  publish({ type: "usage", usage: usageToday() })
}

export function snapshot(): Snapshot {
  return { agents: listAgents(), tasks: listTasks(), messages: listMessages(), usage: usageToday(), approvals: pendingApprovals() }
}

/* ---------- pustaka skill ---------- */
export const SKILLS_MAX = 100

export function listSkills(): SkillDTO[] {
  const v = getSetting<SkillDTO[]>("skills")
  return Array.isArray(v) ? v : []
}

export function saveSkills(skills: SkillDTO[]) {
  setSetting("skills", skills.slice(0, SKILLS_MAX))
}

/** Hapus skill dari pustaka dan dari semua agent yang memakainya. */
export function removeSkill(id: string) {
  saveSkills(listSkills().filter((s) => s.id !== id))
  for (const a of listAgents()) if (a.skillIds.includes(id)) {
    const agent = updateAgent(a.id, { skillIds: a.skillIds.filter((x) => x !== id) })
    if (agent) publish({ type: "agent", agent })
  }
}
