#!/usr/bin/env node
// Server MCP stdio "harness" dengan satu tool: approve. Dijalankan Claude CLI lewat
// --permission-prompt-tool mcp__harness__approve (docs/KONFIRMASI.md).
// Env: HARNESS_CONFIRM_SOCKET (socket Unix harness), HARNESS_CONFIRM_TOKEN (token run), HARNESS_CWD.
// Gagal-tertutup: socket tidak ada, token salah, balasan rusak, atau error apa pun = tolak.
import net from "node:net"
import readline from "node:readline"

import { answer, classify } from "./confirm-core.mjs"

const SOCKET = process.env.HARNESS_CONFIRM_SOCKET ?? ""
const TOKEN = process.env.HARNESS_CONFIRM_TOKEN ?? ""
const CWD = process.env.HARNESS_CWD ?? ""
const out = (m) => process.stdout.write(JSON.stringify(m) + "\n")
const text = (id, t) => out({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: t }] } })

/** Tanya harness lewat socket; resolve {decision, note}. Tidak pernah reject. */
export function askHarness(req, socket = SOCKET) {
  return new Promise((resolve) => {
    let buf = ""
    let done = false
    const finish = (r) => {
      if (done) return
      done = true
      resolve(r)
    }
    const s = net.createConnection(socket)
    s.setEncoding("utf8")
    s.on("connect", () => s.write(JSON.stringify(req) + "\n"))
    s.on("data", (d) => {
      buf += d
      const nl = buf.indexOf("\n")
      if (nl < 0) return
      try {
        const r = JSON.parse(buf.slice(0, nl))
        finish(r?.decision === "allow" ? { decision: "allow", note: null } : { decision: "deny", note: typeof r?.note === "string" ? r.note : null })
      } catch {
        finish({ decision: "deny", note: "Balasan harness rusak." })
      }
      s.end()
    })
    s.on("error", () => finish({ decision: "deny", note: "Harness tidak bisa dihubungi, jadi perubahan ditolak." }))
    s.on("close", () => finish({ decision: "deny", note: "Koneksi ke harness terputus, jadi perubahan ditolak." }))
  })
}

const TOOL = {
  name: "approve",
  description: "Izin harness untuk mengubah file (dijawab pengguna).",
  inputSchema: { type: "object", properties: { tool_name: { type: "string" }, input: { type: "object" }, tool_use_id: { type: "string" } }, required: ["tool_name", "input"] },
}

async function call(id, args) {
  const c = classify(args, CWD)
  if ("deny" in c) return text(id, answer("deny", null, c.deny))
  const r = await askHarness({ token: TOKEN, ...c.ask })
  text(id, answer(r.decision, args.input, r.note))
}

if (import.meta.url === `file://${process.argv[1]}`) {
  readline.createInterface({ input: process.stdin }).on("line", (line) => {
    let m
    try {
      m = JSON.parse(line)
    } catch {
      return
    }
    if (m.method === "initialize") return out({ jsonrpc: "2.0", id: m.id, result: { protocolVersion: m.params?.protocolVersion ?? "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "harness", version: "1" } } })
    if (m.method === "tools/list") return out({ jsonrpc: "2.0", id: m.id, result: { tools: [TOOL] } })
    if (m.method === "tools/call") {
      if (m.params?.name !== "approve") return text(m.id, answer("deny", null, "Tool tidak dikenal."))
      return void call(m.id, m.params.arguments ?? {}).catch(() => text(m.id, answer("deny", null, "Error di penjaga konfirmasi, jadi perubahan ditolak.")))
    }
    if (m.id != null) out({ jsonrpc: "2.0", id: m.id, result: {} })
  })
}
