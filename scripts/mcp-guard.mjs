#!/usr/bin/env node
// Proxy MCP stdio antara CLI agent dan server MCP aplikasi (mis. Trading Desk: bot/desk-mcp.js).
// Konfigurasi lewat env HARNESS_MCP (JSON): { command, args, env, allow: [tool], guards: { tool: { force, only } } }.
// Pesan JSON-RPC diteruskan baris per baris; tools/list disaring dan tools/call diperiksa (mcp-guard-core.mjs).
import { spawn } from "node:child_process"
import readline from "node:readline"

import { checkCall, filterTools } from "./mcp-guard-core.mjs"

const cfg = JSON.parse(process.env.HARNESS_MCP || "{}")
cfg.allow = Array.isArray(cfg.allow) ? cfg.allow : []

const env = { ...process.env, ...(cfg.env || {}) }
delete env.HARNESS_MCP
const child = spawn(cfg.command === "node" ? process.execPath : cfg.command, cfg.args || [], { env, stdio: ["pipe", "pipe", "inherit"] })
child.on("exit", (code) => process.exit(code ?? 0))
child.on("error", (e) => {
  process.stderr.write(`mcp-guard: server aplikasi gagal dijalankan: ${e.message}\n`)
  process.exit(1)
})

const out = (m) => process.stdout.write(JSON.stringify(m) + "\n")
const listIds = new Set()

readline.createInterface({ input: process.stdin }).on("line", (line) => {
  let m
  try {
    m = JSON.parse(line)
  } catch {
    return child.stdin.write(line + "\n")
  }
  if (m.method === "tools/list" && m.id != null) listIds.add(m.id)
  if (m.method === "tools/call" && m.id != null) {
    const p = m.params || {}
    const r = checkCall(p.name, p.arguments, cfg)
    if ("error" in r) return out({ jsonrpc: "2.0", id: m.id, result: { content: [{ type: "text", text: "Error: " + r.error }], isError: true } })
    m = { ...m, params: { ...p, arguments: r.args } }
  }
  child.stdin.write(JSON.stringify(m) + "\n")
})
process.stdin.on("end", () => child.stdin.end())

readline.createInterface({ input: child.stdout }).on("line", (line) => {
  let m
  try {
    m = JSON.parse(line)
  } catch {
    return process.stdout.write(line + "\n")
  }
  if (m.id != null && listIds.has(m.id)) {
    listIds.delete(m.id)
    if (m.result) m = { ...m, result: { ...m.result, tools: filterTools(m.result.tools, cfg) } }
  }
  out(m)
})
