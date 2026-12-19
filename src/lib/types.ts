// Bentuk data yang dikirim server ke browser (lewat SSE dan API). Dipakai di kedua sisi.

export interface Sprite {
  hair: string
  shirt: string
  skin: string
  desk: string
}

/** Skill di pustaka harness: instruksi markdown yang disuntik ke system prompt agent yang memakainya. */
export interface SkillDTO {
  id: string
  name: string
  description: string
  content: string
  /** custom | claude-code | agents | codex | plugin */
  source: string
  /** Lokasi SKILL.md asal (untuk skill impor). */
  path: string | null
  truncated: boolean
  updatedAt: number
}

export interface AgentDTO {
  id: string
  name: string
  role: string
  kind: "orchestrator" | "worker"
  skills: string[]
  model: string | null
  sprite: Sprite
  app: string | null
  paused: boolean
  /** web = hanya internet; read = + baca file folder kerja; write = + ubah file. */
  access: "web" | "read" | "write"
  /** Konfirmasi sebelum menulis (docs/KONFIRMASI.md): true = setiap perubahan file ditanyakan dulu. */
  confirm: boolean
  /** Instruksi tambahan dari pengguna untuk agent ini (maks 1000 karakter), masuk ke system prompt. */
  instructions: string
  /** Folder proyek (path lengkap). null = folder kosong milik agent di data/workspace. */
  workdir: string | null
  /** Tool MCP aplikasi terhubung (agent.app) yang boleh dipakai. Kosong = tidak ada. */
  appTools: string[]
  /** Ada percakapan CLI yang bisa dilanjutkan. */
  hasSession: boolean
  /** Id skill dari pustaka skill harness. */
  skillIds: string[]
}

export type TaskStatus = "queued" | "running" | "done" | "failed"

export type TaskKind = "user" | "delegated" | "summary"

export interface TaskDTO {
  id: number
  agentId: string
  title: string
  /** user = dari chat; delegated = dibagikan orchestrator; summary = orchestrator merangkum hasil tim. */
  kind: TaskKind
  /** Tugas orchestrator yang membagi tugas ini. */
  parentId: number | null
  /** File yang dibuat/diubah agent, relatif ke folder kerja. */
  files: string[]
  status: TaskStatus
  progress: number
  steps: number
  tools: string[]
  provider: string | null
  model: string | null
  tokensIn: number
  tokensOut: number
  costUsd: number | null
  error: string | null
  messageId: number | null
  createdAt: number
  startedAt: number | null
  endedAt: number | null
}

export interface MessageDTO {
  id: number
  role: "user" | "agent" | "sys"
  agentId: string | null
  taskId: number | null
  text: string
  status: "streaming" | "done" | "error"
  createdAt: number
}

export interface LimitWindow {
  id: string
  label: string
  /** 0–100; null bila CLI hanya memberi status. */
  usedPct: number | null
  /** ms epoch */
  resetsAt: number | null
  status: "allowed" | "warning" | "rejected" | null
}

/** Limit langganan terakhir yang dilaporkan CLI (bukan hitungan harness). */
export interface LimitsDTO {
  provider: string
  windows: LimitWindow[]
  /** ms epoch saat dilaporkan */
  at: number
}

export interface UsageDTO {
  /** Sejak 00:00 waktu lokal server. */
  runsToday: number
  tokensToday: number
  costToday: number
  /** Per provider (claude/codex). */
  limits: Record<string, LimitsDTO>
}

export interface Snapshot {
  agents: AgentDTO[]
  tasks: TaskDTO[]
  messages: MessageDTO[]
  usage: UsageDTO
  /** Permintaan izin yang masih menunggu keputusan. */
  approvals: ApprovalDTO[]
}

export type HarnessEvent =
  | { type: "agent"; agent: AgentDTO }
  | { type: "agent.removed"; id: string }
  | { type: "task"; task: TaskDTO }
  | { type: "message"; message: MessageDTO }
  | { type: "delta"; id: number; text: string }
  | { type: "activity"; taskId: number; label: string }
  | { type: "usage"; usage: UsageDTO }
  | { type: "approval"; approval: ApprovalDTO }

/** Konfirmasi sebelum agent menulis (docs/KONFIRMASI.md). */
export type ApprovalStatus = "pending" | "allowed" | "denied" | "expired"
export interface ApprovalDTO {
  id: number
  taskId: number
  agentId: string
  tool: string
  path: string | null
  preview: string
  status: ApprovalStatus
  note: string | null
  createdAt: number
  decidedAt: number | null
}
