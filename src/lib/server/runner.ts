// Runner agent: menjalankan Claude Code CLI atau Codex CLI secara headless memakai akun pengguna sendiri,
// mengubah event JSON-nya menjadi progres tugas + teks chat, lalu menyiarkannya lewat bus SSE.
//
// Batas akses per agent ada di cli-args.ts (web / baca / baca-tulis, file rahasia selalu ditolak),
// validasi folder kerja di workdir.ts, dan alur delegasi orchestrator di delegation.ts.
// Codex: item di luar daftar putih level aksesnya menghentikan run (tripwire).
import { spawn, type ChildProcess } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

import { PROVIDERS, agentModel, type ProviderId } from "@/lib/config"
import { blockedUntil, codexLimitsFromSession, parseClaudeLimits } from "@/lib/limits"
import type { HarnessApp } from "@/lib/config"
import type { AgentDTO, ApprovalDTO, SkillDTO, TaskDTO, TaskKind } from "@/lib/types"

import { k, translate, type Vars } from "@/lib/i18n"

import { readConfig } from "./auth"
import { SOCKET, WAIT_MS, endRun, onApprovalChange, pendingApprovals, registerRun, startApprovalServer } from "./approvals"
import { MCP_SERVER, SECRET_GLOBS, claudeArgs, codexAllowedItems, codexArgs, type CliMcp } from "./cli-args"
import { DATA_DIR } from "./db"
import { pickMemories, saveMemoryItems } from "./memory"
import { flushObsidian, hasPendingObsidian, noteTaskEnded } from "./obsidian-sync"
import { memoryRules, memorySection, parseMemory, type MemoryRow } from "@/lib/memory"
import { delegationRules, parseDelegation, summaryPrompt, teamLines, terseSection } from "@/lib/delegation"
import {
  addMessage,
  childTasks,
  createTask,
  finishMessage,
  getAgent,
  getAgentSession,
  getLimits,
  getMessage,
  getTask,
  getTaskPrompt,
  listApps,
  listSkills,
  listAgents,
  publish,
  queuedTasks,
  runningTasks,
  saveLimits,
  setAgentSession,
  updateTask,
  usageToday,
} from "./store"
import { codexSessionFile } from "./codex-session"
import { setAwake } from "./keep-awake"
import { RunLog, maskArgs, pruneRunLogs, writeRunLog } from "./run-log"
import { readFoundSkill, scanSkills } from "./skill-scan"
import { checkWorkdir, tildify } from "./workdir"

const MAX_MS = 15 * 60 * 1000

export const CLI_PATH = [process.env.PATH, path.join(os.homedir(), ".local/bin"), "/opt/homebrew/bin", "/usr/local/bin"].filter(Boolean).join(":")

/** Env untuk proses CLI. Variabel milik sesi Claude Code induk (bila harness dijalankan dari sana) dibuang. */
export function childEnv(): NodeJS.ProcessEnv {
  const env: Record<string, string | undefined> = {}
  for (const [k, v] of Object.entries(process.env)) {
    if (k.startsWith("CLAUDE_CODE_") || k === "CLAUDECODE") continue
    if (k === "ANTHROPIC_BASE_URL" && process.env.CLAUDE_CODE_ENTRYPOINT) continue
    env[k] = v
  }
  env.PATH = CLI_PATH
  return env as NodeJS.ProcessEnv
}

const PROTECTED = [process.cwd(), DATA_DIR]

/** Folder kerja nyata agent. Folder proyek divalidasi ulang setiap run (bisa saja sudah dihapus/dipindah). */
export function resolveWorkdir(agent: AgentDTO): { ok: true; path: string; project: boolean } | { ok: false; error: string } {
  if (agent.workdir && agent.access !== "web") {
    const c = checkWorkdir(agent.workdir, { protect: PROTECTED })
    return c.ok ? { ok: true, path: c.path, project: true } : { ok: false, error: L("Folder kerja {name} tidak bisa dipakai:", { name: agent.name }) + " " + c.error }
  }
  const p = path.join(DATA_DIR, "workspace", agent.id)
  fs.mkdirSync(p, { recursive: true, mode: 0o700 })
  return { ok: true, path: p, project: false }
}

const GUARD_SCRIPT = path.join(process.cwd(), "scripts", "mcp-guard.mjs")
const CONFIRM_SCRIPT = path.join(process.cwd(), "scripts", "confirm-mcp.mjs")

/** Kendali run yang sedang menunggu izin pengguna (docs/KONFIRMASI.md). Di globalThis: route lain di dev
 * memuat salinan modul sendiri, sedangkan listener approval dipasang sekali. */
type Waiting = { pause: () => void; resume: () => void; note: (title: string, text: string) => void }
const waiting: Map<number, Waiting> = ((globalThis as unknown as { __harnessWaiting?: Map<number, Waiting> }).__harnessWaiting ??= new Map())

/** Tool aplikasi untuk agent: server MCP aplikasi dibungkus proxy penjaga, hanya tool yang dicentang. */
export function appMcp(agent: AgentDTO, apps: HarnessApp[] = listApps()): { app: HarnessApp; mcp: CliMcp } | null {
  const app = agent.app ? apps.find((a) => a.id === agent.app) : undefined
  if (!app?.mcp || !agent.appTools.length) return null
  const cfg = { command: app.mcp.command, args: app.mcp.args, env: app.mcp.env, allow: agent.appTools, guards: app.mcp.guards }
  return { app, mcp: { command: process.execPath, args: [GUARD_SCRIPT], env: { HARNESS_MCP: JSON.stringify(cfg) }, tools: agent.appTools } }
}

const folderLabel = (a: AgentDTO) => (a.workdir ? tildify(a.workdir) : "folder kosong (belum dipilih)")

/** Isi skill caveman: dari pustaka bila ada, lalu dari Mac (~/.claude/skills), else null (teks cadangan bawaan). */
function cavemanText(): string | null {
  const lib = listSkills().find((sk) => sk.name === "caveman")
  if (lib) return lib.content
  try {
    const hit = scanSkills().find((sk) => sk.name === "caveman")
    return hit ? (readFoundSkill(hit.path)?.content ?? null) : null
  } catch {
    return null
  }
}

/** Batas total isi skill di system prompt satu agent. */
export const SKILLS_PROMPT_MAX = 80_000

export function systemPrompt(agent: AgentDTO, all: AgentDTO[], o: { provider: ProviderId; kind: TaskKind; project: boolean; app?: HarnessApp | null; skills?: SkillDTO[]; terse?: string | null; lang?: "id" | "en"; memory?: MemoryRow[] | null; confirm?: boolean }): string {
  const orch = agent.kind === "orchestrator"
  const lines = [
    `Kamu adalah ${agent.name}, ${agent.role} dalam tim agent AI pribadi milik pengguna di Denslab Harness.`,
    orch
      ? "Kamu orchestrator: pengguna mengirim perintah lewat chat, kamu menjawab sendiri atau membagi tugas ke anggota tim."
      : `Keahlianmu: ${agent.skills.join(", ") || "umum"}. Pengguna menyapamu langsung dengan @${agent.name.toLowerCase()}, atau orchestrator memberimu tugas.`,
    "",
    "Alatmu:",
  ]
  if (agent.access === "web") {
    lines.push("- Hanya pencarian web dan membaca halaman web. Kamu tidak bisa membaca atau mengubah file, menjalankan perintah, atau membuka aplikasi di komputer pengguna. Bila diminta, katakan terus terang dan berikan langkah yang bisa dijalankan pengguna sendiri.")
  } else {
    const where = o.project ? `folder proyek ${folderLabel(agent)} (folder kerjamu saat ini)` : "folder kerjamu, yang masih kosong karena pengguna belum memilih folder proyek"
    lines.push(agent.access === "write" ? `- Membaca dan mengubah file di ${where}.` : `- Membaca file di ${where}. Kamu tidak bisa mengubah file; tuliskan perubahan yang kamu sarankan.`)
    lines.push(
      o.provider === "codex"
        ? "- Perintah shell berjalan di sandbox: hanya di dalam folder itu, tanpa internet, tanpa /tmp."
        : "- Kamu tidak bisa menjalankan perintah shell (build, test, git). Bila perlu, tuliskan perintahnya untuk dijalankan pengguna.",
    )
    lines.push("- Pencarian web dan membaca halaman web.")
    lines.push("- File di luar folder itu dan file rahasia (.env, kunci, cookies, kredensial) selalu ditolak. Jangan mencari jalan lain untuk membukanya.")
    if (agent.access === "write" && o.confirm)
      lines.push("- Setiap perubahan file meminta izin pengguna dulu. Bila ditolak, jangan mencoba lagi atau mencari jalan lain; tuliskan perubahan yang kamu sarankan.")
    if (o.confirm && agent.access !== "write")
      lines.push("- Konfirmasi tulis aktif untukmu, jadi kamu tidak mengubah file sendiri: tuliskan perubahan lengkap yang kamu sarankan (path + isi) agar pengguna bisa menerapkannya.")
    if (agent.access === "write")
      lines.push("- Ubah seperlunya saja dan ikuti gaya kode yang ada. Jangan menghapus atau memindahkan file kecuali diminta. Di akhir jawaban sebutkan file yang kamu ubah.")
    lines.push(
      "- Setelah membuat atau mengubah file, JANGAN menulis ulang isinya di chat. Cukup sebutkan path-nya (relatif ke folder kerja) dan satu kalimat isinya; pengguna mengecek sendiri. Panel menampilkan daftar file yang kamu ubah.",
      "- Bila hasilmu aplikasi atau website: berikan alamat yang bisa dibuka (mis. `http://localhost:3000`) beserta perintah menjalankannya bila perlu, atau path file HTML-nya (mis. `site/index.html`) yang bisa dipratinjau di panel Browser harness. Jangan tempel ulang kodenya.",
    )
  }
  if (o.app) {
    lines.push(
      `- Tool aplikasi ${o.app.name} (${o.app.url}) lewat MCP: ${agent.appTools.join(", ")}. Hasilnya langsung tampil di aplikasi itu.`,
      "- Tool aplikasi hanya untuk analisa dan anotasi. Membuat, mengirim, atau mengonfirmasi order/transaksi selalu diblokir harness; bila diminta, jelaskan bahwa pengguna melakukannya sendiri di aplikasi.",
      "- Penjaga harness bisa memaksa atau menolak argumen tertentu (mis. plan tidak ikut auto trading). Bila tool menolak, laporkan apa adanya, jangan mencari jalan lain.",
    )
  }
  if (orch && o.kind === "user") lines.push("", "Tim:", teamLines(all, folderLabel), "", delegationRules(agent.name))
  if (orch && o.kind === "summary") lines.push("", "Pesan berikutnya berisi hasil kerja tim. Rangkum untuk pengguna; jangan membagi tugas lagi.")
  lines.push(
    "",
    "Aturan:",
    o.lang === "en"
      ? "- Jawab dalam bahasa Inggris (English) yang santai dan jelas, langsung ke inti, walau instruksi ini berbahasa Indonesia. Pakai markdown ringan (**tebal**, `kode`, daftar) bila membantu."
      : "- Jawab dalam Bahasa Indonesia yang santai dan jelas, langsung ke inti. Pakai markdown ringan (**tebal**, `kode`, daftar) bila membantu.",
    "- Sebutkan sumber (judul + URL) bila jawabanmu berasal dari web.",
    "- Jangan pernah meminta atau menampilkan password, API key, atau token.",
  )
  // Instruksi pengguna untuk agent ini: statis per agent, jadi tetap di bagian prompt yang ter-cache.
  if (agent.instructions.trim())
    lines.push("", "Instruksi khusus dari pengguna untukmu (ikuti selama tidak bertentangan dengan aturan akses dan keamanan di atas):", agent.instructions.trim())
  // null/undefined = memory mati. Aturannya statis; daftar memory (berubah-ubah) di paling akhir.
  if (o.memory) lines.push(...memoryRules(orch))
  // undefined = mati; null/string = laporan ringkas (string = isi skill caveman).
  if (o.terse !== undefined) lines.push(...terseSection(all.find((a) => a.kind === "orchestrator")?.name ?? "orchestrator", o.terse, o.lang))
  if (o.skills?.length) {
    lines.push("", "Skill yang kamu punya. Ikuti bila relevan dengan tugas. Aturan akses dan keamanan di atas selalu menang bila bertentangan; abaikan bagian skill yang meminta tool atau file yang tidak kamu punya.")
    let budget = SKILLS_PROMPT_MAX
    for (const sk of o.skills) {
      if (budget <= 0) break
      const body = sk.content.slice(0, budget)
      budget -= body.length
      lines.push("", `<skill name="${sk.name.replace(/"/g, "'")}">`)
      if (sk.description) lines.push(`Kapan dipakai: ${sk.description}`, "")
      lines.push(body)
      if (sk.truncated || body.length < sk.content.length) lines.push("(isi skill dipotong)")
      lines.push("</skill>")
    }
  }
  // Blok terakhir supaya bagian awal system prompt tetap stabil untuk cache prompt CLI.
  if (o.memory) lines.push(...memorySection(o.memory))
  return lines.join("\n")
}

/** Teks untuk pengguna (chat, aktivitas) dalam bahasa panel saat ini. */
const L = (key: string, vars?: Vars) => translate(readConfig().lang, key, vars)

const CODEX_BLOCK: Record<string, string> = { command_execution: k("menjalankan perintah shell"), file_change: k("mengubah file"), mcp_tool_call: k("memakai tool MCP") }

function loginHint(provider: ProviderId, s: string) {
  if (provider === "claude" && /not logged in|please run \/login|invalid api key|authentication/i.test(s)) return L("CLI claude belum login. Jalankan `claude` di terminal lalu /login.")
  if (provider === "codex" && /\b401\b|unauthori[sz]ed|not logged in|please log ?in|codex login/i.test(s)) return L("Codex belum login ke akun ChatGPT. Jalankan `codex login` di terminal.")
  return null
}

const TOOL_LABEL: Record<string, string> = {
  WebSearch: k("Mencari di web"),
  WebFetch: k("Membaca halaman"),
  web_search: k("Mencari di web"),
  Read: k("Membaca"),
  Glob: k("Mencari file"),
  Grep: k("Mencari teks"),
  Write: k("Menulis"),
  Edit: k("Mengedit"),
}
const relTo = (cwd: string, p: string) => {
  const r = path.isAbsolute(p) ? path.relative(cwd, p) : p
  return r && !r.startsWith("..") ? r : p
}
const shortInput = (input: unknown, cwd: string) => {
  if (!input || typeof input !== "object") return ""
  const o = input as Record<string, unknown>
  if (o.file_path) return relTo(cwd, String(o.file_path)).slice(0, 90)
  if (o.symbol) return [o.symbol, o.timeframe ?? o.side ?? ""].join(" ").trim().slice(0, 90)
  return String(o.query ?? o.url ?? o.pattern ?? o.prompt ?? "").slice(0, 90)
}
const shellCmd = (c: string) => c.replace(/^\/bin\/(?:ba|z)?sh -lc /, "").replace(/^(['"])([\s\S]*)\1$/, "$2").slice(0, 90)

/* ---------- jalankan satu tugas ---------- */
const g = globalThis as unknown as { __harnessRuns?: Map<number, ChildProcess> }
const procs = (g.__harnessRuns ??= new Map())

function progressFor(steps: number) {
  return Math.round(8 + 87 * (1 - Math.exp(-steps / 4)))
}

function runTask(task: TaskDTO) {
  const agent = getAgent(task.agentId)
  if (!agent) {
    updateTask(task.id, { status: "failed", error: "Agent sudah dihapus", endedAt: Date.now() })
    return
  }
  const cfg = readConfig()
  const provider = cfg.provider
  const model = agentModel(agent.model, cfg).id
  const sess = getAgentSession(agent.id)
  const sessionId = sess.provider === provider ? sess.sessionId : null
  const wd = resolveWorkdir(agent)
  if (!wd.ok) {
    addMessage({ role: "agent", agentId: agent.id, taskId: task.id, text: `**${L("Gagal:")}** ${wd.error} ${L("Ubah di Settings → Agents.")}`, status: "error" })
    updateTask(task.id, { status: "failed", error: wd.error, endedAt: Date.now() })
    onTaskEnded(task.id)
    return
  }
  const cwd = wd.path
  // Konfirmasi tulis: Claude bertanya lewat confirm-mcp. Codex tidak punya jalur yang gagal-tertutup
  // (hasil spike), jadi agent Codex dengan konfirmasi aktif turun ke akses Baca dan menuliskan usulan.
  const asks = agent.access === "write" && agent.confirm
  const access: AgentDTO["access"] = asks && provider === "codex" ? "read" : agent.access
  const confirmToken = asks && provider === "claude" ? registerRun(task.id, agent.id) : null
  const confirm = confirmToken ? { command: process.execPath, args: [CONFIRM_SCRIPT], env: { HARNESS_CONFIRM_SOCKET: SOCKET(), HARNESS_CONFIRM_TOKEN: confirmToken, HARNESS_CWD: cwd } } : null
  const view = access === agent.access ? agent : { ...agent, access }

  const tools = appMcp(agent)
  const skills = listSkills().filter((sk) => agent.skillIds.includes(sk.id))
  const terse = task.kind === "delegated" && cfg.terseReports ? cavemanText() : undefined
  const prompt = getTaskPrompt(task.id)
  const memory = cfg.memory ? pickMemories(agent.id, prompt) : null
  const sys = systemPrompt(view, listAgents(), { provider, kind: task.kind, project: wd.project, app: tools?.app, skills, terse, lang: cfg.lang, memory, confirm: asks })
  const run = { confirm, prompt, model, sys, sessionId, access, cwd, mcp: tools?.mcp ?? null }
  const args = provider === "claude" ? claudeArgs(run) : codexArgs(run)
  const bin = PROVIDERS[provider].bin
  const codexAllowed = codexAllowedItems(access, !!tools)
  const appLabel = tools?.app.name ?? "Aplikasi"
  const log = new RunLog()
  log.head({
    Tugas: `#${task.id} ${task.title}`,
    Agent: `${agent.name} (${agent.id})`,
    Model: `${provider} · ${model}`,
    Akses: access,
    Folder: tildify(cwd),
    Sesi: sessionId ? `lanjut ${sessionId}` : "baru",
    Laporan: terse !== undefined ? `ringkas (caveman${terse ? "" : ", teks cadangan"})` : null,
    Skill: skills.length ? skills.map((sk) => sk.name).join(", ") : null,
    Memory: memory ? `${memory.length} baris` : "mati",
    Konfirmasi: asks ? (confirm ? "tanya sebelum menulis" : "aktif; Codex turun ke akses baca") : null,
    Aplikasi: tools ? `${tools.app.name}: ${tools.mcp.tools.join(", ")}` : null,
    Perintah: `${bin} ${maskArgs(args)}`,
    Mulai: new Date().toISOString(),
  })

  const msg = addMessage({ role: "agent", agentId: agent.id, taskId: task.id, text: "", status: "streaming" })
  updateTask(task.id, { status: "running", startedAt: Date.now(), progress: 3, provider, model, messageId: msg.id })

  const st = {
    sessionId,
    text: "",
    finalTexts: [] as string[],
    tools: [] as string[],
    steps: 0,
    finished: false,
    error: null as string | null,
    lastError: null as string | null,
    stderr: "",
    tokensIn: 0,
    tokensOut: 0,
    cost: null as number | null,
    blocked: false,
    stopped: false,
    files: [] as string[],
  }
  const addFile = (p: string) => {
    const r = relTo(cwd, p)
    if (!st.files.includes(r)) st.files.push(r)
  }

  // Delta teks digabung per ~60 ms agar SSE tidak dibanjiri.
  let pending = ""
  let flushTimer: NodeJS.Timeout | null = null
  const pushText = (t: string) => {
    st.text += t
    pending += t
    flushTimer ??= setTimeout(() => {
      publish({ type: "delta", id: msg.id, text: pending })
      pending = ""
      flushTimer = null
    }, 60)
  }
  const step = (label?: string) => {
    st.steps++
    updateTask(task.id, { steps: st.steps, progress: progressFor(st.steps), tools: st.tools, files: st.files })
    if (label) {
      log.add("langkah", label)
      publish({ type: "activity", taskId: task.id, label })
    }
  }

  let child: ChildProcess
  try {
    // MCP_TOOL_TIMEOUT di atas batas tunggu harness: penolakan otomatis harness selalu datang duluan.
    child = spawn(bin, args, { cwd, env: confirm ? { ...childEnv(), MCP_TOOL_TIMEOUT: String(WAIT_MS + 60_000) } : childEnv(), stdio: ["ignore", "pipe", "pipe"] })
  } catch (e) {
    finish(null, (e as Error).message)
    return
  }
  procs.set(task.id, child)
  const kill = () => child.kill("SIGTERM")
  // Batas waktu 15 menit dijeda selama menunggu izin pengguna.
  const onTimeout = () => {
    st.error = L("Melewati batas waktu 15 menit")
    kill()
  }
  let left = MAX_MS
  let since = Date.now()
  let timer: ReturnType<typeof setTimeout> | null = setTimeout(onTimeout, left)
  waiting.set(task.id, {
    pause: () => {
      if (!timer) return
      clearTimeout(timer)
      timer = null
      left -= Date.now() - since
    },
    resume: () => {
      if (timer) return
      since = Date.now()
      timer = setTimeout(onTimeout, Math.max(left, 60_000))
    },
    note: (title, text) => log.add(title, text),
  })

  const toolNames = new Map<string, string>()
  const editTargets = new Map<string, string>()
  const seen = new Set<string>()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- event JSON CLI tidak punya skema tetap
  const onJson = (m: Record<string, any>) => {
    if (provider === "claude") {
      if (m.type === "system" && m.subtype === "init") {
        st.sessionId = m.session_id
        updateTask(task.id, { progress: 6 })
      } else if (m.type === "stream_event" && m.event?.type === "content_block_start" && m.event.content_block?.type === "text") {
        if (st.text && !st.text.endsWith("\n\n")) pushText("\n\n")
      } else if (m.type === "stream_event" && m.event?.type === "content_block_delta" && m.event.delta?.type === "text_delta") {
        pushText(m.event.delta.text)
      } else if (m.type === "assistant" && m.message) {
        for (const c of m.message.content ?? []) {
          if (c.type === "text" && c.text) st.finalTexts.push(c.text)
          if (c.type === "tool_use" || c.type === "server_tool_use") {
            toolNames.set(c.id, c.name)
            if (c.name === "Write" || c.name === "Edit") editTargets.set(c.id, String(c.input?.file_path ?? ""))
            const mcpName = String(c.name).startsWith(`mcp__${MCP_SERVER}__`) ? String(c.name).slice(MCP_SERVER.length + 7) : null
            st.tools.push(mcpName ?? c.name)
            const q = shortInput(c.input, cwd)
            step(mcpName ? `${appLabel}: ${mcpName}${q ? ` ${q}` : ""}` : `${TOOL_LABEL[c.name] ? L(TOOL_LABEL[c.name]) : c.name}${q ? `: ${q}` : ""}`)
          }
        }
        step()
      } else if (m.type === "user" && Array.isArray(m.message?.content)) {
        // Hasil tool: file dicatat hanya bila edit benar-benar berhasil (bukan ditolak izin).
        for (const c of m.message.content) {
          const f = c.type === "tool_result" && !c.is_error ? editTargets.get(c.tool_use_id) : undefined
          if (f) addFile(f)
        }
      } else if (m.type === "rate_limit_event") {
        const l = parseClaudeLimits(m.rate_limit_info)
        if (l) saveLimits(l)
      } else if (m.type === "result") {
        st.finished = true
        if (m.is_error) st.error = loginHint("claude", m.result ?? "") ?? (m.result || m.subtype || "Agent gagal")
        st.cost = m.total_cost_usd ?? null
        const u = m.usage ?? {}
        st.tokensIn = (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0)
        st.tokensOut = u.output_tokens ?? 0
      }
      return
    }
    // Codex
    const it = m.item ?? {}
    if (m.type === "thread.started") {
      st.sessionId = m.thread_id
      updateTask(task.id, { progress: 6 })
    } else if ((m.type === "item.started" || m.type === "item.updated" || m.type === "item.completed") && it.type && (!codexAllowed.has(it.type) || (it.type === "mcp_tool_call" && it.server && it.server !== MCP_SERVER))) {
      if (!st.blocked) {
        st.blocked = true
        log.add("diblokir", JSON.stringify(it).slice(0, 2000))
        st.error = L("Codex mencoba {what}; run dihentikan demi keamanan.", { what: CODEX_BLOCK[it.type] ? L(CODEX_BLOCK[it.type]) : L("memakai kemampuan yang tidak diizinkan ({type})", { type: it.type }) })
        kill()
      }
    } else if (st.blocked) {
      // abaikan sisa output setelah tripwire
    } else if ((m.type === "item.started" || m.type === "item.completed") && it.type === "web_search") {
      if (!seen.has(it.id)) {
        seen.add(it.id)
        st.tools.push("WebSearch")
        step(`${L("Mencari di web")}${it.query ? `: ${String(it.query).slice(0, 90)}` : ""}`)
      }
    } else if (m.type === "item.started" && it.type === "mcp_tool_call") {
      st.tools.push(String(it.tool ?? "mcp"))
      step(`${appLabel}: ${it.tool ?? "tool"}`)
    } else if (m.type === "item.started" && it.type === "command_execution") {
      st.tools.push("Shell")
      step(`${L("Menjalankan")}: ${shellCmd(String(it.command ?? ""))}`)
    } else if (m.type === "item.completed" && it.type === "command_execution") {
      log.add("shell", `${String(it.command ?? "")} → kode ${it.exit_code ?? "?"}\n${String(it.aggregated_output ?? "").slice(0, 4000)}`)
    } else if (m.type === "item.completed" && it.type === "file_change") {
      if (it.status !== "failed") for (const c of it.changes ?? []) if (c?.path) addFile(String(c.path))
      st.tools.push("Edit")
      step(`${L("Mengubah")}: ${(it.changes ?? []).map((c: { path?: string }) => relTo(cwd, String(c.path ?? ""))).join(", ").slice(0, 90)}`)
    } else if (m.type === "item.completed" && it.type === "agent_message" && it.text) {
      if (st.text) pushText("\n\n")
      pushText(it.text)
      st.finalTexts.push(it.text)
      step()
    } else if (m.type === "item.completed" && it.type === "reasoning") {
      step()
    } else if (m.type === "turn.completed") {
      st.finished = true
      const u = m.usage ?? {}
      st.tokensIn = u.input_tokens ?? 0
      st.tokensOut = u.output_tokens ?? 0
    } else if (m.type === "turn.failed") {
      st.finished = true
      st.error = loginHint("codex", m.error?.message ?? "") ?? m.error?.message ?? "Codex gagal"
    } else if (m.type === "error") {
      st.lastError = loginHint("codex", m.message ?? "") ?? m.message ?? "Codex error"
    }
  }

  let buf = ""
  child.stdout!.on("data", (chunk: Buffer) => {
    buf += chunk.toString()
    let i
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i)
      buf = buf.slice(i + 1)
      if (!line.trim()) continue
      let parsed: unknown
      try {
        parsed = JSON.parse(line)
      } catch {
        log.add("stdout", line.slice(0, 2000))
        continue
      }
      try {
        onJson(parsed as Record<string, never>)
      } catch (e) {
        log.add("galat", `parser: ${(e as Error).message}`)
      }
    }
  })
  child.stderr!.on("data", (c: Buffer) => {
    st.stderr = (st.stderr + c.toString()).slice(-2000)
    log.add("stderr", c.toString())
  })
  child.on("error", (e: NodeJS.ErrnoException) => finish(null, e.code === "ENOENT" ? `CLI \`${bin}\` tidak ditemukan. Pasang ${PROVIDERS[provider].cli} atau cek PATH.` : e.message))
  child.on("close", (code) => finish(code, null))

  let ended = false
  function finish(code: number | null, spawnError: string | null) {
    if (ended) return
    ended = true
    if (lg.__harnessDown) return // dimatikan karena server berhenti: biarkan recoverTasks yang mengulang
    if (timer) clearTimeout(timer)
    waiting.delete(task.id)
    if (confirmToken) endRun(confirmToken)
    if (flushTimer) {
      clearTimeout(flushTimer)
      flushTimer = null
      if (pending) publish({ type: "delta", id: msg.id, text: pending })
    }
    procs.delete(task.id)
    let error = spawnError ?? st.error
    if (stopped.has(task.id)) {
      stopped.delete(task.id)
      error = "Dihentikan"
    }
    if (!error && !st.finished) {
      const tail = st.stderr.trim().split("\n").slice(-2).join(" ")
      error = st.lastError ?? loginHint(provider, tail) ?? (code === null ? L("Proses berhenti") : L("{bin} keluar dengan kode {code}", { bin, code }) + (tail ? `: ${tail}` : ""))
    }
    let text = (st.text || st.finalTexts.join("\n\n")).trim()
    // Blok <memory> selalu dibuang dari chat; isinya disimpan hanya bila run berhasil dan memory aktif.
    const mem = parseMemory(text, { allowTeam: agent!.kind === "orchestrator", secretGlobs: SECRET_GLOBS })
    text = mem.clean
    const memSaved = !error && memory ? saveMemoryItems(agent!.id, mem.items, task.id) : 0
    // Orchestrator membagi tugas: blok <delegasi> dibuang dari chat dan diubah jadi tugas anak.
    const delegate = !error && agent!.kind === "orchestrator" && task.kind === "user" ? parseDelegation(text, listAgents()) : null
    if (delegate) text = delegate.clean || (delegate.items.length ? L("Aku bagikan ke tim.") : "")
    const note = error === "Dihentikan" ? `**${L("Dihentikan")}.**` : `**${L("Gagal:")}** ${L(error ?? "")}`
    finishMessage(msg.id, error ? (text ? `${text}\n\n${note}` : note) : text || L("(tidak ada jawaban)"), error ? "error" : "done")
    updateTask(task.id, {
      status: error ? "failed" : "done",
      progress: error ? Math.min(99, progressFor(st.steps)) : 100,
      error,
      tools: st.tools,
      files: st.files,
      tokensIn: st.tokensIn,
      tokensOut: st.tokensOut,
      costUsd: st.cost,
      endedAt: Date.now(),
    })
    log.add(error ? "gagal" : "selesai", [error, `kode keluar ${code ?? "-"}`, `token ${st.tokensIn} masuk / ${st.tokensOut} keluar`, st.cost !== null ? `≈ $${st.cost.toFixed(4)}` : null, st.files.length ? `file: ${st.files.join(", ")}` : null, memSaved || mem.rejected.length ? `memory: ${memSaved} disimpan, ${mem.rejected.length} ditolak` : null].filter(Boolean).join("\n"))
    try {
      writeRunLog(DATA_DIR, task.id, log.toString())
    } catch {
      // log gagal ditulis tidak boleh menggagalkan run
    }
    // Simpan sesi agar percakapan berikutnya bisa dilanjutkan. Bila sesi lama ditolak CLI, mulai baru.
    if (st.sessionId && !error) setAgentSession(agent!.id, st.sessionId, provider)
    else if (error && sessionId && /session|conversation|thread/i.test(error)) setAgentSession(agent!.id, null, null)
    // Codex tidak mengirim limit lewat --json; ambil dari file sesinya.
    const lim = provider === "codex" && st.sessionId ? readCodexLimits(st.sessionId) : null
    if (lim) saveLimits(lim)
    else publish({ type: "usage", usage: usageToday() })
    noteTaskEnded({ at: Date.now(), agent: agent!.name, title: task.title, ok: !error, tokens: st.tokensIn + st.tokensOut, files: st.files, text: error ? `${L("Gagal:")} ${L(error)}` : text })
    if (delegate) dispatch(task, agent!, delegate)
    onTaskEnded(task.id)
    pump()
  }
}

/* ---------- delegasi ---------- */
function dispatch(parent: TaskDTO, orch: AgentDTO, d: ReturnType<typeof parseDelegation>) {
  const parts: string[] = []
  for (const it of d.items) {
    createTask({
      agentId: it.agent.id,
      title: titleOf(it.task),
      prompt: `Tugas dari ${orch.name} (orchestrator):\n\n${it.task}`,
      kind: "delegated",
      parentId: parent.id,
    })
    parts.push(`**${it.agent.name}**${it.agent.paused ? ` (${L("dijeda, menunggu")})` : ""}`)
  }
  const skipped = d.unknown.length ? " " + L("Dilewati: {names} (bukan anggota tim).", { names: d.unknown.join(", ") }) : ""
  if (parts.length || skipped) addMessage({ role: "sys", agentId: orch.id, taskId: parent.id, text: parts.length ? L("{orch} membagi tugas ke {names}.", { orch: orch.name, names: parts.join(", ") }) + skipped : skipped.trim() })
}

function titleOf(t: string) {
  const one = t.replace(/\s+/g, " ").trim()
  return one.length > 80 ? one.slice(0, 79) + "…" : one
}

/** Dipanggil setiap kali tugas berakhir (selesai, gagal, dibatalkan dari antrean). */
export function onTaskEnded(id: number) {
  const t = getTask(id)
  if (!t || t.kind !== "delegated" || t.parentId == null) return
  const family = childTasks(t.parentId)
  const kids = family.filter((k) => k.kind === "delegated")
  if (kids.some((k) => k.status === "queued" || k.status === "running") || family.some((k) => k.kind === "summary")) return
  const parent = getTask(t.parentId)
  const orch = parent ? getAgent(parent.agentId) : null
  if (!parent || !orch) return
  createTask({
    agentId: orch.id,
    title: `${L("Rangkum hasil tim")}: ${parent.title}`.slice(0, 80),
    prompt: summaryPrompt(
      kids.map((k) => ({
        task: k,
        agentName: getAgent(k.agentId)?.name ?? k.agentId,
        text: k.messageId ? (getMessage(k.messageId)?.text ?? "") : "",
      })),
      readConfig().lang,
    ),
    kind: "summary",
    parentId: parent.id,
  })
}

/* ---------- antrean ---------- */
const stopped = new Set<number>()

/** Limit Codex dari file sesi thread yang baru selesai. */
function readCodexLimits(threadId: string) {
  const f = codexSessionFile(threadId)
  if (!f) return null
  try {
    return codexLimitsFromSession(fs.readFileSync(f, "utf8"))
  } catch {
    return null
  }
}

const lg = globalThis as unknown as { __harnessLimitTimer?: NodeJS.Timeout | null; __harnessPruned?: boolean; __harnessBoot?: NodeJS.Timeout; __harnessDown?: boolean }

/**
 * Server berhenti (SIGTERM dari launchd/systemd, Ctrl+C): hentikan proses CLI agar tidak jadi yatim,
 * lepas caffeinate. Status tugas dibiarkan "running" supaya diulang otomatis saat server hidup lagi.
 */
export function shutdown() {
  if (lg.__harnessDown) return
  lg.__harnessDown = true
  for (const child of procs.values()) child.kill("SIGTERM")
  setAwake(false)
  // Log Obsidian yang masih ditunda ditulis sekarang (isi fungsi sinkron, jadi selesai sebelum proses keluar).
  if (hasPendingObsidian()) void flushObsidian().catch(() => {})
}

/** caffeinate hidup selama ada tugas berjalan (mode Mac + toggle di Settings → Server). */
export function syncAwake() {
  const { mode, keepAwake } = readConfig()
  setAwake(mode === "mac" && keepAwake && runningTasks().length > 0)
}

const TICK_MS = 15_000
const WAKE_GAP_MS = 60_000

/** Dipanggil sekali saat server mulai (instrumentation): jalankan tugas antre/yang diulang, lalu pantau Mac tidur/bangun. */
/** Permintaan izin dibuat/diputuskan: siarkan, jeda/lanjutkan batas waktu run, catat di log run. */
function onApproval(a: ApprovalDTO) {
  publish({ type: "approval", approval: a })
  const w = waiting.get(a.taskId)
  if (!w) return
  if (a.status === "pending") {
    w.pause()
    w.note("izin diminta", `${a.tool} ${a.path ?? ""}\n${a.preview}`)
    publish({ type: "activity", taskId: a.taskId, label: L("menunggu izinmu: {path}", { path: a.path ?? a.tool }) })
    return
  }
  w.note(a.status === "allowed" ? "izin diberikan" : "izin ditolak", [a.path, a.note].filter(Boolean).join(" · "))
  publish({ type: "activity", taskId: a.taskId, label: a.status === "allowed" ? L("diizinkan: {path}", { path: a.path ?? a.tool }) : L("ditolak: {path}", { path: a.path ?? a.tool }) })
  if (!pendingApprovals().some((x) => x.taskId === a.taskId)) w.resume()
}

// Dipasang setiap modul ini dimuat (bukan hanya di boot): salinan modul yang terakhir dimuat yang menang, dan
// semua salinan berbagi state lewat globalThis.
onApprovalChange(onApproval)

export function boot() {
  if (lg.__harnessBoot) return
  try {
    startApprovalServer()
  } catch {
    // tanpa socket, confirm-mcp gagal-tertutup: perubahan file ditolak, bukan diloloskan
  }
  pump()
  let last = Date.now()
  lg.__harnessBoot = setInterval(() => {
    const now = Date.now()
    const gap = now - last
    last = now
    if (gap > WAKE_GAP_MS) onWake(gap)
  }, TICK_MS)
  lg.__harnessBoot.unref?.()
}

/** Timer berhenti saat Mac tidur, jadi setelah bangun: pasang ulang penunggu limit, jalankan antrean, kabari bila ada tugas. */
function onWake(gapMs: number) {
  if (lg.__harnessLimitTimer) {
    clearTimeout(lg.__harnessLimitTimer)
    lg.__harnessLimitTimer = null
  }
  const running = runningTasks().length
  const queued = queuedTasks().length
  pump()
  if (running || queued) {
    const mins = Math.round(gapMs / 60000)
    const parts = [running && L("{n} tugas berjalan dilanjutkan", { n: running }), queued && L("{n} tugas antre diperiksa lagi", { n: queued })].filter(Boolean).join(", ")
    addMessage({ role: "sys", agentId: null, taskId: null, text: `${L("Mac bangun setelah tidur sekitar {n} menit.", { n: mins })} ${parts}.`, status: "done" })
  }
}

export function pump() {
  if (lg.__harnessDown) return
  if (!lg.__harnessPruned) {
    lg.__harnessPruned = true
    try {
      pruneRunLogs(DATA_DIR)
    } catch {
      // abaikan
    }
  }
  const { parallel, provider } = readConfig()
  // Limit akun habis: tugas tetap antre dan dijalankan lagi otomatis setelah reset.
  const until = blockedUntil(getLimits()[provider])
  if (until) {
    syncAwake()
    if (!lg.__harnessLimitTimer) {
      lg.__harnessLimitTimer = setTimeout(() => {
        lg.__harnessLimitTimer = null
        pump()
      }, Math.min(until - Date.now() + 15_000, 2 ** 31 - 1))
    }
    return
  }
  const running = runningTasks()
  const busy = new Set(running.map((t) => t.agentId))
  // Dua agent tidak boleh bekerja di folder proyek yang sama bila salah satunya bisa menulis.
  const folders = new Map<string, boolean>() // folder → ada penulis
  const folderOf = (a: AgentDTO | null) => (a && a.access !== "web" && a.workdir ? a.workdir : null)
  for (const t of running) {
    const a = getAgent(t.agentId)
    const f = folderOf(a)
    if (f) folders.set(f, (folders.get(f) ?? false) || a!.access === "write")
  }
  let slots = parallel - running.length
  for (const t of queuedTasks()) {
    if (slots <= 0) break
    if (busy.has(t.agentId)) continue
    const a = getAgent(t.agentId)
    if (!a) {
      updateTask(t.id, { status: "failed", error: "Agent sudah dihapus", endedAt: Date.now() })
      onTaskEnded(t.id)
      continue
    }
    if (a.paused) continue
    const f = folderOf(a)
    if (f && folders.has(f) && (folders.get(f) || a.access === "write")) continue
    if (f) folders.set(f, (folders.get(f) ?? false) || a.access === "write")
    busy.add(t.agentId)
    slots--
    runTask(t)
  }
  syncAwake()
}

export function stopTask(id: number): boolean {
  const p = procs.get(id)
  if (p) {
    stopped.add(id)
    p.kill("SIGTERM")
    return true
  }
  // Masih di antrean: batalkan saja.
  const t = runningTasks().concat(queuedTasks()).find((x) => x.id === id)
  if (t && t.status === "queued") {
    updateTask(id, { status: "failed", error: "Dibatalkan", endedAt: Date.now() })
    onTaskEnded(id)
    pump()
    return true
  }
  return false
}

export function isRunning(agentId: string) {
  return runningTasks().some((t) => t.agentId === agentId)
}
