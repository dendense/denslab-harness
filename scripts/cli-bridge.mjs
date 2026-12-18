#!/usr/bin/env node
// Jembatan CLI → MCP (stdio) untuk CLI bergaya CLI-Anything.
// Pakai: node scripts/cli-bridge.mjs <perintah CLI> [argumen CLI...]
//   mis. node scripts/cli-bridge.mjs node clis/cli-anything-rin/rin.mjs
// CLI wajib punya `describe --json` → { commands: [{ name, tool, summary, cost, inputSchema }] }
// dan `--json <perintah> [--flag nilai]` → { ok, result | error }.
// Agent tetap tanpa shell: setiap tools/call menjadi satu execFile (tanpa shell) dengan argumen
// yang disusun dari skema. Harness membungkus jembatan ini dengan scripts/mcp-guard.mjs seperti
// server MCP lain (allowlist tool per agent, blokir order/transfer, penjaga argumen).
// Env: CLI_BRIDGE_PAID_LIMIT (bawaan 1) = maks panggilan berbiaya per proses (satu tugas agent),
//      CLI_BRIDGE_TIMEOUT_MS (bawaan 180000).
import { execFile } from "node:child_process"
import fs from "node:fs"
import readline from "node:readline"
import { fileURLToPath } from "node:url"

/** Susun argv CLI dari argumen tool. Kunci di luar skema ditolak, bukan diam-diam dibuang. */
export function toArgv(cmd, args = {}) {
  const props = cmd.inputSchema?.properties ?? {}
  const argv = ["--json", ...cmd.name.split(" ")]
  for (const k of cmd.inputSchema?.required ?? []) if (args?.[k] === undefined || args?.[k] === null) throw new Error(`Missing "${k}"`)
  for (const [k, v] of Object.entries(args ?? {})) {
    const s = props[k]
    if (!s) throw new Error(`Unknown argument "${k}"`)
    if (v === undefined || v === null) continue
    const f = "--" + k.replaceAll("_", "-")
    if (s.type === "boolean") {
      if (typeof v !== "boolean") throw new Error(`"${k}" must be true or false`)
      argv.push(v ? f : "--no-" + k.replaceAll("_", "-"))
    } else if (s.type === "array") {
      if (!Array.isArray(v) || v.some((x) => typeof x !== "string")) throw new Error(`"${k}" must be a list of strings`)
      for (const x of v) argv.push(f, x)
    } else if (s.type === "integer" || s.type === "number") {
      if (typeof v !== "number" || !Number.isFinite(v)) throw new Error(`"${k}" must be a number`)
      argv.push(f, String(v))
    } else {
      if (typeof v !== "string") throw new Error(`"${k}" must be text`)
      argv.push(f, v)
    }
  }
  return argv
}

const COST_TAG = { free: "", ai: "[Uses the AI account limit] ", paid: "[PAID: costs real money] " }

export function toTools(catalog) {
  return catalog.commands.map((c) => ({ name: c.tool, description: COST_TAG[c.cost] + c.summary, inputSchema: c.inputSchema }))
}

/** Handler JSON-RPC murni, supaya bisa dites tanpa proses. run(argv) → Promise<stdout>. */
export function createBridge({ catalog, run, paidLimit = 1 }) {
  let paid = 0
  const text = (t, isError = false) => ({ content: [{ type: "text", text: t }], ...(isError && { isError: true }) })
  return async function handle(m) {
    if (m.id == null) return null // notifikasi
    const ok = (result) => ({ jsonrpc: "2.0", id: m.id, result })
    switch (m.method) {
      case "initialize":
        return ok({ protocolVersion: m.params?.protocolVersion ?? "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: catalog.cli ?? "cli-bridge", version: String(catalog.version ?? 1) } })
      case "ping":
        return ok({})
      case "tools/list":
        return ok({ tools: toTools(catalog) })
      case "tools/call": {
        const cmd = catalog.commands.find((c) => c.tool === m.params?.name)
        if (!cmd) return ok(text(`Error: unknown tool ${m.params?.name}`, true))
        let argv
        try {
          argv = toArgv(cmd, m.params?.arguments)
        } catch (e) {
          return ok(text("Error: " + e.message, true))
        }
        if (cmd.cost === "paid") {
          if (paid >= paidLimit) return ok(text(`Error: paid call limit reached (${paidLimit} per task). Ask the user before spending more.`, true))
          paid++
        }
        let out
        try {
          out = JSON.parse(await run(argv))
        } catch (e) {
          return ok(text("Error: " + (e?.message ?? "CLI failed"), true))
        }
        // Ditolak aplikasi dengan 4xx = tidak ada yang ditagih, jadi jatah berbayar dikembalikan.
        if (cmd.cost === "paid" && out?.ok === false && /^4\d\d\b/.test(String(out.error))) paid--
        return out?.ok ? ok(text(JSON.stringify(out.result))) : ok(text("Error: " + (out?.error ?? "CLI failed"), true))
      }
      default:
        return { jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "Method not found" } }
    }
  }
}

function exec(bin, args, timeout) {
  return new Promise((resolve, reject) =>
    execFile(bin, args, { timeout, maxBuffer: 4 * 1024 * 1024, env: process.env }, (err, stdout) => {
      // CLI menulis { ok:false, error } ke stdout dan keluar dengan kode ≠ 0: itu jawaban, bukan crash.
      if (stdout?.trim()) return resolve(stdout)
      reject(new Error(err?.killed ? `CLI timed out after ${timeout / 1000}s` : (err?.message ?? "CLI gave no output")))
    }),
  )
}

async function main() {
  const [command, ...base] = process.argv.slice(2)
  if (!command) {
    process.stderr.write("cli-bridge: usage: cli-bridge.mjs <cli command> [cli args...]\n")
    process.exit(2)
  }
  const bin = command === "node" ? process.execPath : command
  const timeout = Number(process.env.CLI_BRIDGE_TIMEOUT_MS || 180_000)
  let catalog
  try {
    catalog = JSON.parse(await exec(bin, [...base, "describe", "--json"], 15_000))
  } catch (e) {
    process.stderr.write(`cli-bridge: describe failed: ${e.message}\n`)
    process.exit(1)
  }
  const handle = createBridge({ catalog, run: (argv) => exec(bin, [...base, ...argv], timeout), paidLimit: Number(process.env.CLI_BRIDGE_PAID_LIMIT ?? 1) })
  const write = (r) => r && process.stdout.write(JSON.stringify(r) + "\n")
  // Jawaban boleh keluar tidak berurutan (JSON-RPC memakai id), jadi panggilan panjang tidak menahan ping.
  readline.createInterface({ input: process.stdin }).on("line", (line) => {
    let m
    try {
      m = JSON.parse(line)
    } catch {
      return
    }
    handle(m).then(write, (e) => write({ jsonrpc: "2.0", id: m.id, error: { code: -32603, message: String(e?.message ?? e) } }))
  })
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) await main()
