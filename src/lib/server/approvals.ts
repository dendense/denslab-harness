// Konfirmasi sebelum agent menulis (docs/KONFIRMASI.md). scripts/confirm-mcp.mjs (dijalankan Claude CLI)
// menghubungi harness lewat socket Unix di DATA_DIR (bukan HTTP: tidak bergantung port, tidak terbuka ke
// jaringan), mengirim token acak milik run-nya, lalu menunggu sampai pengguna memutuskan di panel.
import crypto from "node:crypto"
import fs from "node:fs"
import net from "node:net"
import path from "node:path"

import type { ApprovalDTO, ApprovalStatus } from "../types.ts"
import { DATA_DIR, getDb } from "./db.ts"

export const WAIT_MS = 30 * 60_000 // lalu otomatis ditolak
export const SOCKET = () => path.join(DATA_DIR, "confirm.sock")
export const UNANSWERED = "Tidak dijawab pengguna dalam 30 menit, jadi ditolak. Jangan mencoba lagi; tuliskan saranmu saja."
export const STOPPED = "Tugas dihentikan."

interface Raw {
  id: number
  task_id: number
  agent_id: string
  tool: string
  path: string | null
  preview: string
  status: ApprovalStatus
  note: string | null
  created_at: number
  decided_at: number | null
}
const toDTO = (r: Raw): ApprovalDTO => ({ id: r.id, taskId: r.task_id, agentId: r.agent_id, tool: r.tool, path: r.path, preview: r.preview, status: r.status, note: r.note, createdAt: r.created_at, decidedAt: r.decided_at })

type Waiter = (a: ApprovalDTO) => void
const g = globalThis as unknown as {
  __harnessApprovals?: { runs: Map<string, { taskId: number; agentId: string }>; allowAll: Set<number>; waiters: Map<number, Waiter>; listener: ((a: ApprovalDTO) => void) | null; server: net.Server | null }
}
const st = (g.__harnessApprovals ??= { runs: new Map(), allowAll: new Set(), waiters: new Map(), listener: null, server: null })

/** Dipanggil setiap approval dibuat atau diputuskan (store menyiarkannya lewat SSE). */
export function onApprovalChange(fn: (a: ApprovalDTO) => void) {
  st.listener = fn
}

export function getApproval(id: number): ApprovalDTO | null {
  const r = getDb().prepare("SELECT * FROM approvals WHERE id = ?").get(id) as Raw | undefined
  return r ? toDTO(r) : null
}

export function pendingApprovals(): ApprovalDTO[] {
  return (getDb().prepare("SELECT * FROM approvals WHERE status = 'pending' ORDER BY id").all() as unknown as Raw[]).map(toDTO)
}

/** Token untuk satu run; diberikan ke confirm-mcp lewat env. */
export function registerRun(taskId: number, agentId: string): string {
  const token = crypto.randomBytes(24).toString("hex")
  st.runs.set(token, { taskId, agentId })
  return token
}

/** Run selesai: token tidak berlaku lagi, approval yang masih menunggu kedaluwarsa. */
export function endRun(token: string) {
  const run = st.runs.get(token)
  st.runs.delete(token)
  if (!run) return
  st.allowAll.delete(run.taskId)
  for (const a of pendingApprovals().filter((x) => x.taskId === run.taskId)) settle(a.id, "expired", STOPPED)
}

function settle(id: number, status: Exclude<ApprovalStatus, "pending">, note: string | null, now = Date.now()): ApprovalDTO | null {
  const res = getDb().prepare("UPDATE approvals SET status = ?, note = ?, decided_at = ? WHERE id = ? AND status = 'pending'").run(status, note, now, id)
  const a = getApproval(id)
  if (!a || res.changes === 0) return a
  st.listener?.(a)
  const w = st.waiters.get(id)
  st.waiters.delete(id)
  w?.(a)
  return a
}

/**
 * Keputusan pengguna dari panel. allow_all = izinkan ini dan semua permintaan berikutnya di tugas yang sama.
 * Null bila approval tidak ada atau sudah diputuskan.
 */
export function decide(id: number, decision: "allow" | "deny" | "allow_all", note?: string | null): ApprovalDTO | null {
  const a = getApproval(id)
  if (!a || a.status !== "pending") return null
  if (decision === "allow_all") st.allowAll.add(a.taskId)
  const n = note?.trim().slice(0, 300) || null
  return settle(id, decision === "deny" ? "denied" : "allowed", decision === "deny" && n ? `Pengguna menolak: ${n}` : decision === "allow_all" ? "semua di tugas ini" : n)
}

export interface AskRequest {
  token: string
  tool: string
  path: string
  preview: string
}

/** Buat approval dan tunggu keputusan. Token tak dikenal = ditolak. */
export function ask(req: AskRequest, waitMs = WAIT_MS): Promise<{ decision: "allow" | "deny"; note: string | null; id: number | null }> {
  const run = st.runs.get(req.token)
  if (!run) return Promise.resolve({ decision: "deny", note: "Token konfirmasi tidak dikenal.", id: null })
  const now = Date.now()
  const auto = st.allowAll.has(run.taskId)
  const id = Number(
    getDb()
      .prepare("INSERT INTO approvals (task_id, agent_id, tool, path, preview, status, note, created_at, decided_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(run.taskId, run.agentId, String(req.tool).slice(0, 40), String(req.path ?? "").slice(0, 400) || null, String(req.preview ?? "").slice(0, 4100), auto ? "allowed" : "pending", auto ? "semua di tugas ini" : null, now, auto ? now : null).lastInsertRowid,
  )
  const created = getApproval(id)!
  st.listener?.(created)
  if (auto) return Promise.resolve({ decision: "allow", note: null, id })
  return new Promise((resolve) => {
    const timer = setTimeout(() => settle(id, "expired", UNANSWERED), waitMs)
    st.waiters.set(id, (a) => {
      clearTimeout(timer)
      resolve({ decision: a.status === "allowed" ? "allow" : "deny", note: a.status === "allowed" ? null : a.note, id })
    })
  })
}

/** Server restart: yang masih menunggu tidak akan pernah dijawab (proses CLI-nya ikut mati). */
export function expireStale(now = Date.now()) {
  getDb().prepare("UPDATE approvals SET status = 'expired', note = ?, decided_at = ? WHERE status = 'pending'").run("Terputus karena server dimulai ulang.", now)
}

/** Socket Unix untuk confirm-mcp: satu baris JSON masuk, satu baris JSON keluar. */
export function startApprovalServer(file = SOCKET()): net.Server {
  if (st.server) return st.server
  expireStale()
  try {
    fs.unlinkSync(file)
  } catch {}
  const server = net.createServer((sock) => {
    let buf = ""
    let handled = false
    sock.setEncoding("utf8")
    sock.on("data", (d) => {
      buf += d
      const nl = buf.indexOf("\n")
      if (nl < 0 || handled) return
      handled = true
      let req: AskRequest
      try {
        req = JSON.parse(buf.slice(0, nl))
      } catch {
        sock.end(JSON.stringify({ decision: "deny", note: "Permintaan tidak valid." }) + "\n")
        return
      }
      void ask(req).then((r) => {
        if (!sock.destroyed) sock.end(JSON.stringify({ decision: r.decision, note: r.note }) + "\n")
      })
    })
    sock.on("error", () => {})
  })
  server.listen(file, () => {
    try {
      fs.chmodSync(file, 0o600)
    } catch {}
  })
  server.unref()
  st.server = server
  return server
}

export function stopApprovalServer() {
  st.server?.close()
  st.server = null
}
