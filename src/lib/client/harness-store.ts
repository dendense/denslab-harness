"use client"

// State dashboard di browser: snapshot + event SSE dari /api/events, plus aksi ke API.
import * as React from "react"

import type { MemoryKind, MemoryRow } from "@/lib/memory"
import { OfficeWorld } from "@/lib/office/world"
import type { AgentDTO, ApprovalDTO, HarnessEvent, MessageDTO, Snapshot, TaskDTO, UsageDTO } from "@/lib/types"

export type Conn = "connecting" | "live" | "offline"

async function call(url: string, method: string, body?: unknown): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  try {
    const res = await fetch(url, { method, headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined })
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>
    return { ok: res.ok, status: res.status, data }
  } catch {
    return { ok: false, status: 0, data: { error: "Server tidak bisa dihubungi." } }
  }
}

export class HarnessStore {
  agents: AgentDTO[] = []
  tasks: TaskDTO[] = []
  messages: MessageDTO[] = []
  usage: UsageDTO = { runsToday: 0, tokensToday: 0, costToday: 0, limits: {} }
  activity = new Map<number, string>()
  /** Permintaan izin menulis yang masih menunggu (docs/KONFIRMASI.md). */
  approvals: ApprovalDTO[] = []
  conn: Conn = "connecting"
  ready = false
  world = new OfficeWorld()
  private onLocked: (() => void) | null = null
  private onError: ((text: string) => void) | null = null
  private onTaskEnd: ((t: TaskDTO) => void) | null = null
  private onApproval: ((a: ApprovalDTO) => void) | null = null
  private onOpenBrowser: ((url: string) => void) | null = null
  setHandlers(h: { onLocked: () => void; onError: (text: string) => void; onTaskEnd?: (t: TaskDTO) => void; onApproval?: (a: ApprovalDTO) => void; onOpenBrowser?: (url: string) => void }) {
    this.onOpenBrowser = h.onOpenBrowser ?? null
    this.onLocked = h.onLocked
    this.onError = h.onError
    this.onTaskEnd = h.onTaskEnd ?? null
    this.onApproval = h.onApproval ?? null
  }

  private version = 0
  private listeners = new Set<() => void>()
  private es: EventSource | null = null

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => {
      this.listeners.delete(fn)
    }
  }
  getVersion = () => this.version
  private emit() {
    this.world.sync(this.agents, this.tasks, this.activity, new Set(this.approvals.map((a) => a.taskId)))
    this.version++
    this.listeners.forEach((f) => f())
  }

  connect() {
    if (this.es) return () => this.disconnect()
    const es = new EventSource("/api/events")
    this.es = es
    es.addEventListener("snapshot", (ev) => {
      const s = JSON.parse((ev as MessageEvent).data) as Snapshot
      this.agents = s.agents
      this.tasks = s.tasks
      this.messages = s.messages
      this.usage = s.usage
      this.approvals = s.approvals ?? []
      this.conn = "live"
      this.ready = true
      this.emit()
    })
    es.addEventListener("e", (ev) => this.apply(JSON.parse((ev as MessageEvent).data) as HarnessEvent))
    es.addEventListener("locked", () => {
      this.disconnect()
      this.onLocked?.()
    })
    es.onerror = () => {
      this.conn = "offline"
      this.emit()
      // EventSource mencoba lagi sendiri; bila penyebabnya sesi habis, arahkan ke login.
      call("/api/session", "POST").then((r) => {
        if (r.status === 401) {
          this.disconnect()
          this.onLocked?.()
        }
      })
    }
    return () => this.disconnect()
  }

  disconnect() {
    this.es?.close()
    this.es = null
  }

  private apply(e: HarnessEvent) {
    switch (e.type) {
      case "agent": {
        const i = this.agents.findIndex((a) => a.id === e.agent.id)
        if (i >= 0) this.agents[i] = e.agent
        else this.agents = [...this.agents, e.agent]
        this.agents = [...this.agents]
        break
      }
      case "agent.removed":
        this.agents = this.agents.filter((a) => a.id !== e.id)
        break
      case "task": {
        const i = this.tasks.findIndex((t) => t.id === e.task.id)
        const was = i >= 0 ? this.tasks[i].status : null
        const ended = e.task.status === "done" || e.task.status === "failed"
        if (ended && (was === "running" || was === "queued")) queueMicrotask(() => this.onTaskEnd?.(e.task))
        if (i >= 0) {
          this.tasks = [...this.tasks]
          this.tasks[i] = e.task
        } else this.tasks = [...this.tasks, e.task].slice(-150)
        if (e.task.status === "done" || e.task.status === "failed") this.activity.delete(e.task.id)
        break
      }
      case "message": {
        const i = this.messages.findIndex((m) => m.id === e.message.id)
        if (i >= 0) {
          this.messages = [...this.messages]
          this.messages[i] = e.message
        } else this.messages = [...this.messages, e.message].slice(-200)
        break
      }
      case "delta": {
        const i = this.messages.findIndex((m) => m.id === e.id)
        if (i >= 0) {
          this.messages = [...this.messages]
          this.messages[i] = { ...this.messages[i], text: this.messages[i].text + e.text }
        }
        break
      }
      case "activity":
        this.activity.set(e.taskId, e.label)
        break
      case "usage":
        this.usage = e.usage
        break
      case "approval": {
        const rest = this.approvals.filter((a) => a.id !== e.approval.id)
        this.approvals = e.approval.status === "pending" ? [...rest, e.approval] : rest
        if (e.approval.status === "pending") queueMicrotask(() => this.onApproval?.(e.approval))
        break
      }
    }
    this.conn = "live"
    this.emit()
  }

  agent(id: string | null | undefined) {
    return this.agents.find((a) => a.id === id) ?? null
  }
  orchestrator() {
    return this.agents.find((a) => a.kind === "orchestrator") ?? null
  }

  /* ---------- aksi ---------- */
  private async act(url: string, method: string, body?: unknown) {
    const r = await call(url, method, body)
    if (r.status === 401) this.onLocked?.()
    else if (!r.ok) this.onError?.(String(r.data.error ?? `HTTP ${r.status}`))
    return r.ok ? r.data : null
  }
  send(text: string) {
    return this.act("/api/chat", "POST", { text })
  }
  stop(taskId: number) {
    return this.act(`/api/tasks/${taskId}/stop`, "POST")
  }
  resetSession(agentId: string) {
    return this.act(`/api/agents/${agentId}/reset`, "POST")
  }
  setPaused(agentId: string, paused: boolean) {
    return this.act(`/api/agents/${agentId}`, "PATCH", { paused })
  }
  removeAgent(agentId: string) {
    return this.act(`/api/agents/${agentId}`, "DELETE")
  }
  /* Memory agent (Tahap 8a). agentId "team" = memory bersama tim. */
  async memories(agentId: string): Promise<MemoryRow[] | null> {
    const d = await this.act(`/api/memories?agent=${encodeURIComponent(agentId)}`, "GET")
    return d ? (d.memories as MemoryRow[]) : null
  }
  addMemory(agentId: string, m: { kind: MemoryKind; text: string }) {
    return this.act("/api/memories", "POST", { agent: agentId, ...m })
  }
  patchMemory(id: number, patch: { pinned?: boolean }) {
    return this.act(`/api/memories/${id}`, "PATCH", patch)
  }
  deleteMemory(id: number) {
    return this.act(`/api/memories/${id}`, "DELETE")
  }
  /** Buka alamat di panel Browser (panel tengah). */
  openBrowser(url: string) {
    this.onOpenBrowser?.(url)
  }
  /** Pratinjau file di folder kerja agent lewat panel Browser. */
  async preview(agentId: string, file: string) {
    const d = await this.act("/api/preview", "POST", { agentId, path: file })
    if (d && typeof d.url === "string") this.openBrowser(d.url)
  }
  approvalsFor(taskId: number) {
    return this.approvals.filter((a) => a.taskId === taskId)
  }
  /** allow_all = izinkan ini dan semua permintaan berikutnya di tugas yang sama. */
  decideApproval(id: number, decision: "allow" | "deny" | "allow_all", note?: string) {
    return this.act(`/api/approvals/${id}`, "POST", { decision, note })
  }
  setConfirm(agentId: string, confirm: boolean) {
    return this.act(`/api/agents/${agentId}`, "PATCH", { confirm })
  }
  setModel(agentId: string, model: string | null) {
    return this.act(`/api/agents/${agentId}`, "PATCH", { model })
  }
  setAccess(agentId: string, patch: { access?: AgentDTO["access"]; workdir?: string | null; app?: string | null; appTools?: string[]; instructions?: string }) {
    return this.act(`/api/agents/${agentId}`, "PATCH", patch)
  }
  addAgent(a: { name: string; role: string; skills: string[]; shirt: string; hair: string; skin: string; access?: AgentDTO["access"]; workdir?: string | null; app?: string | null; model?: string | null }) {
    return this.act("/api/agents", "POST", a)
  }
}

/** Re-render saat store berubah. */
export function useStore(store: HarnessStore) {
  React.useSyncExternalStore(store.subscribe, store.getVersion, store.getVersion)
  return store
}
