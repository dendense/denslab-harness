// Membaca daftar tool dari server MCP aplikasi (untuk Settings → Agents). Satu proses singkat: initialize → tools/list.
import { spawn } from "node:child_process"
import readline from "node:readline"

import type { AppMcp } from "@/lib/config"

import { childEnv } from "./runner"

export interface McpToolInfo {
  name: string
  description: string
}

export function listMcpTools(mcp: AppMcp, timeoutMs = 15000): Promise<McpToolInfo[]> {
  return new Promise((resolve, reject) => {
    const child = spawn(mcp.command === "node" ? process.execPath : mcp.command, mcp.args, { env: { ...childEnv(), ...mcp.env }, stdio: ["pipe", "pipe", "ignore"] })
    const done = (fn: () => void) => {
      clearTimeout(timer)
      child.kill()
      fn()
    }
    const timer = setTimeout(() => done(() => reject(new Error("Server MCP aplikasi tidak menjawab"))), timeoutMs)
    child.on("error", (e) => done(() => reject(e)))
    const send = (m: object) => child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...m }) + "\n")
    readline.createInterface({ input: child.stdout }).on("line", (line) => {
      let m: { id?: number; result?: { tools?: { name?: string; description?: string }[] }; error?: { message?: string } }
      try {
        m = JSON.parse(line)
      } catch {
        return
      }
      if (m.id === 1) {
        send({ method: "notifications/initialized" })
        send({ id: 2, method: "tools/list" })
      } else if (m.id === 2) {
        if (m.error) done(() => reject(new Error(m.error?.message ?? "tools/list gagal")))
        else done(() => resolve((m.result?.tools ?? []).filter((t) => t.name).map((t) => ({ name: String(t.name), description: String(t.description ?? "").slice(0, 300) }))))
      }
    })
    send({ id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "denslab-harness", version: "0.3.0" } } })
  })
}
