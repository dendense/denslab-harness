#!/usr/bin/env node
// cli-anything-rin: CLI agent-native untuk Rin Studio, mengikuti konsep CLI-Anything
// (https://github.com/HKUDS/CLI-Anything): grup perintah, --help, keluaran --json, SKILL.md.
// Semua perintah lewat API HTTP Rin Studio (127.0.0.1), jadi aturan konten Rin tetap dipaksa server.
// Sengaja TIDAK ada: posting/test-posting Instagram, hapus, unggah, ubah antrean.
// `describe --json` memberi katalog perintah (skema argumen + biaya) untuk scripts/cli-bridge.mjs.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import crypto from "node:crypto"
import { fileURLToPath } from "node:url"

const BASE = (process.env.RIN_URL || "http://127.0.0.1:3000").replace(/\/+$/, "")
const RULES = process.env.RIN_RULES || path.join(process.env.ITSRIN_ROOT || path.join(os.homedir(), "Documents/AI/itsrin"), "_studio/rules.json")
const TIMEOUT_MS = Number(process.env.RIN_TIMEOUT_MS || 120_000)

const RATINGS = ["sfw", "ig-risk", "premium"]
const ROLES = ["outfit", "pose", "background", "style"]
const REF = { type: "array", items: { type: "string", pattern: "^[^:]+(:(outfit|pose|background|style))?$" }, maxItems: 12, description: "Reference image paths from `refs list`, optionally with a role: <path>:<outfit|pose|background|style>" }

/**
 * Katalog perintah. cost: free = hanya baca; ai = memakai Claude lewat Rin Studio (limit akun);
 * paid = memanggil provider berbayar (Siray, ±$0.09/gambar).
 */
export const COMMANDS = [
  { name: "health", cost: "free", summary: "Check that Rin Studio is running.", params: {}, run: () => get("/api/health") },
  { name: "rules", cost: "free", summary: "Generation rules: models, sizes, Instagram formats, ratings, categories, reference roles and dirs, set_slug pattern, cost per image.", params: {}, run: () => rules() },
  { name: "refs dirs", cost: "free", summary: "List reference/archive folders.", params: {}, run: () => get("/api/studio/references") },
  {
    name: "refs list",
    cost: "free",
    summary: "List images in one reference/archive folder (paths can be used as references or for captions).",
    params: { dir: { type: "string", required: true, maxLength: 400, description: "Folder from `refs dirs`" } },
    run: (a) => get("/api/studio/references?dir=" + encodeURIComponent(a.dir)),
  },
  {
    name: "history list",
    cost: "free",
    summary: "Recent Playground generations (newest first).",
    params: { limit: { type: "integer", minimum: 1, maximum: 50, default: 10 }, status: { type: "string", enum: ["pending", "succeeded", "failed"] } },
    run: (a) => get(`/api/generations?limit=${a.limit ?? 10}${a.status ? "&status=" + a.status : ""}`),
  },
  {
    name: "generation status",
    cost: "free",
    summary: "Status and result paths of one Studio generation started with `generate`.",
    params: { id: { type: "string", required: true, pattern: "^[0-9a-f-]{36}$" } },
    run: (a) => get("/api/studio/generations/" + a.id),
  },
  { name: "queue list", cost: "free", summary: "Instagram posting queue (read only).", params: {}, run: () => get("/api/studio/queue") },
  {
    name: "prompt refine",
    cost: "ai",
    summary: "Turn a short request into a full Studio prompt that follows Rin's rules (AI Refine).",
    params: {
      request: { type: "string", required: true, maxLength: 4000, description: "What the photo should show" },
      rating: { type: "string", required: true, enum: RATINGS },
      ig_format: { type: "string", default: "feed-4x5", maxLength: 20, description: "Instagram format from `rules`" },
      refs: REF,
    },
    run: (a) => post("/api/studio/refine", { request: a.request, rating: a.rating, igFormat: a.ig_format ?? "feed-4x5", references: refsOf(a.refs, true) }),
  },
  {
    name: "caption write",
    cost: "ai",
    summary: "Write an Instagram caption from archive photos in Rin's caption style.",
    params: {
      paths: { type: "array", required: true, items: { type: "string", maxLength: 400 }, minItems: 1, maxItems: 10, description: "Archive photo paths from `refs list`" },
      brief: { type: "string", maxLength: 1000, description: "Optional mood or context" },
    },
    run: (a) => post("/api/studio/caption", { paths: a.paths, brief: a.brief ?? "" }),
  },
  {
    name: "generate",
    cost: "paid",
    summary: "Start ONE Studio image generation through Siray (costs real money, about $0.09 per image). Returns an id; poll `generation status`.",
    params: {
      rating: { type: "string", required: true, enum: RATINGS },
      set_slug: { type: "string", required: true, pattern: "^[a-z0-9]+(?:-[a-z0-9]+)*$", maxLength: 80, description: "Photo set name, kebab-case" },
      prompt: { type: "string", required: true, maxLength: 16000 },
      category: { type: "string", maxLength: 40, description: "Category from `rules`" },
      model: { type: "string", maxLength: 100, description: "Model id from `rules` (default: rules default)" },
      ig_format: { type: "string", maxLength: 20 },
      size: { type: "string", maxLength: 20 },
      refs: REF,
      use_base_sheet: { type: "boolean", description: "Send Rin's character sheet as Image 1 (i2i models)" },
      idempotency_key: { type: "string", minLength: 8, maxLength: 100, description: "Same key = same generation (no double charge). Generated when omitted." },
    },
    run: (a) =>
      post("/api/studio/generate", {
        idempotencyKey: a.idempotency_key || "cli-" + crypto.randomUUID(),
        provider: "siray",
        input: {
          rating: a.rating,
          set_slug: a.set_slug,
          prompt: a.prompt,
          ...(a.category && { category: a.category }),
          ...(a.model && { model: a.model }),
          ...(a.ig_format && { ig_format: a.ig_format }),
          ...(a.size && { size: a.size }),
          ...(a.refs?.length && { references: refsOf(a.refs, false) }),
          ...(a.use_base_sheet !== undefined && { use_base_sheet: a.use_base_sheet }),
        },
      }),
  },
]

export class CliError extends Error {
  constructor(message, code = 1) {
    super(message)
    this.code = code
  }
}

function refsOf(list = [], needRole) {
  return list.map((r) => {
    const i = r.lastIndexOf(":")
    const role = i > 0 ? r.slice(i + 1) : ""
    if (ROLES.includes(role)) return { path: r.slice(0, i), role }
    if (needRole) throw new CliError(`Reference "${r}" needs a role: <path>:<${ROLES.join("|")}>`)
    return r
  })
}

async function call(method, p, body) {
  let res
  try {
    res = await fetch(BASE + p, { method, headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(TIMEOUT_MS) })
  } catch (e) {
    throw new CliError(e?.name === "TimeoutError" ? `Rin Studio did not answer within ${TIMEOUT_MS / 1000}s.` : `Rin Studio is not running at ${BASE}. Start it from its tab in the harness.`)
  }
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new CliError(`${res.status} ${data?.error ?? "error"}: ${data?.message ?? res.statusText}`)
  return data
}
const get = (p) => call("GET", p)
const post = (p, body) => call("POST", p, body)

function rules() {
  let r
  try {
    r = JSON.parse(fs.readFileSync(RULES, "utf8"))
  } catch {
    throw new CliError(`Rules file not readable: ${RULES}`)
  }
  // Hanya yang dibutuhkan untuk menyusun perintah; path internal tidak dibuka.
  const pick = (o, keys) => Object.fromEntries(Object.entries(o ?? {}).map(([k, v]) => [k, Object.fromEntries(keys.filter((x) => x in v).map((x) => [x, v[x]]))]))
  return {
    models: pick(r.models, ["label", "mode", "max_images"]),
    default_model: r.default_model,
    cost_usd_per_image: r.measured_cost_usd,
    sizes: r.sizes,
    default_size: r.default_size,
    ig_formats: pick(r.ig_formats, ["label", "size", "use", "api_ok"]),
    default_ig_format: r.default_ig_format,
    ratings: pick(r.ratings, ["label", "tier", "postable"]),
    categories: r.categories,
    reference_roles: Object.keys(r.reference_roles ?? {}),
    reference_dirs: r.reference_dirs,
    set_slug_pattern: r.set_slug_pattern,
  }
}

const flag = (k) => "--" + k.replaceAll("_", "-")

/** argv → { cmd, args }. Nilai setelah flag yang butuh nilai selalu dianggap nilai (aman untuk teks berawalan "-"). */
export function parse(argv) {
  const words = []
  let i = 0
  while (i < argv.length && !argv[i].startsWith("-")) words.push(argv[i++])
  const cmd = COMMANDS.find((c) => c.name === words.join(" "))
  if (!cmd) throw new CliError(words.length ? `Unknown command "${words.join(" ")}". Run with --help.` : "No command. Run with --help.", 2)
  const args = {}
  for (; i < argv.length; i++) {
    const a = argv[i]
    const neg = a.startsWith("--no-")
    const key = (neg ? a.slice(5) : a.slice(2)).replaceAll("-", "_")
    const spec = cmd.params[key]
    if (!a.startsWith("--") || !spec) throw new CliError(`Unknown option ${a} for "${cmd.name}".`, 2)
    if (spec.type === "boolean") {
      args[key] = !neg
      continue
    }
    if (neg || i + 1 >= argv.length) throw new CliError(`${a} needs a value.`, 2)
    const v = argv[++i]
    if (spec.type === "array") (args[key] ??= []).push(v)
    else if (spec.type === "integer") {
      const n = Number(v)
      if (!Number.isInteger(n) || n < (spec.minimum ?? -Infinity) || n > (spec.maximum ?? Infinity)) throw new CliError(`${a} must be a whole number${spec.maximum ? ` from ${spec.minimum} to ${spec.maximum}` : ""}.`, 2)
      args[key] = n
    } else args[key] = v
  }
  for (const [k, s] of Object.entries(cmd.params)) {
    if (s.required && args[k] === undefined) throw new CliError(`Missing ${flag(k)} for "${cmd.name}".`, 2)
    if (s.enum && args[k] !== undefined && !s.enum.includes(args[k])) throw new CliError(`${flag(k)} must be one of: ${s.enum.join(", ")}.`, 2)
    if (s.pattern && typeof args[k] === "string" && !new RegExp(s.pattern).test(args[k])) throw new CliError(`${flag(k)} has an invalid format.`, 2)
  }
  return { cmd, args }
}

/** Katalog mesin untuk jembatan MCP: nama tool, ringkasan, biaya, dan JSON Schema argumen. */
export function describe() {
  return {
    cli: "cli-anything-rin",
    version: 1,
    commands: COMMANDS.map((c) => ({
      name: c.name,
      tool: "rin_" + c.name.replaceAll(" ", "_"),
      summary: c.summary,
      cost: c.cost,
      inputSchema: {
        type: "object",
        properties: Object.fromEntries(Object.entries(c.params).map(([k, s]) => [k, Object.fromEntries(Object.entries(s).filter(([x]) => x !== "required"))])),
        required: Object.entries(c.params).filter(([, s]) => s.required).map(([k]) => k),
        additionalProperties: false,
      },
    })),
  }
}

function help() {
  const cost = { free: "", ai: "  [AI: uses Claude limit]", paid: "  [PAID: real money]" }
  const lines = COMMANDS.map((c) => {
    const opts = Object.entries(c.params).map(([k, s]) => (s.required ? "" : "[") + (s.type === "boolean" ? `${flag(k)}|--no-${k.replaceAll("_", "-")}` : `${flag(k)} <${s.enum ? s.enum.join("|") : s.type === "array" ? "string" : s.type}>${s.type === "array" ? "..." : ""}`) + (s.required ? "" : "]"))
    return `  ${c.name.padEnd(18)} ${c.summary}${cost[c.cost]}\n${opts.length ? "  " + " ".repeat(19) + opts.join(" ") + "\n" : ""}`
  })
  return `cli-anything-rin: control Rin Studio (${BASE}) from the command line.

Usage: rin.mjs [--json] <command> [options]
       rin.mjs describe --json     machine-readable command catalog

Commands:
${lines.join("")}
Not available on purpose: Instagram posting, deleting, uploading, editing the queue.
`
}

async function main(argv) {
  const json = argv.includes("--json")
  const rest = argv.filter((a) => a !== "--json")
  if (!rest.length || rest.includes("--help") || rest.includes("-h")) return void process.stdout.write(help())
  if (rest[0] === "describe") return void process.stdout.write(JSON.stringify(describe(), null, json ? 0 : 2) + "\n")
  try {
    const { cmd, args } = parse(rest)
    const result = await cmd.run(args)
    process.stdout.write((json ? JSON.stringify({ ok: true, command: cmd.name, result }) : JSON.stringify(result, null, 2)) + "\n")
  } catch (e) {
    const msg = e instanceof CliError ? e.message : String(e?.message ?? e)
    if (json) process.stdout.write(JSON.stringify({ ok: false, error: msg }) + "\n")
    else process.stderr.write("Error: " + msg + "\n")
    process.exitCode = e instanceof CliError ? e.code : 1
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) await main(process.argv.slice(2))
