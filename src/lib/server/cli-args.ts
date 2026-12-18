// Argumen CLI agent. Dipisah tanpa impor lain agar batas keamanannya bisa dites langsung (test/cli-args.test.ts).
//
// Level akses per agent (diuji manual 2026-12-18 dengan file penanda, Claude Code 2.1.332 dan codex-cli 0.174):
//   web   : hanya pencarian & baca web. cwd = folder kosong milik agent.
//   read  : + baca file di folder kerja.        write : + ubah/buat file di folder kerja.
// Claude: tanpa Bash. Izin yang perlu persetujuan (file di luar folder, file rahasia) otomatis ditolak
//         karena --permission-prompts none; aturan Read(...) juga menyembunyikan file rahasia dari Grep/Glob.
// Codex : shell aktif hanya untuk read/write, di dalam profil izin OS: baca sistem minimal + folder kerja,
//         /tmp tertutup, jaringan shell mati, file rahasia ditolak sandbox. Pencarian web lewat model tetap jalan.

export type Access = "web" | "read" | "write"

/** Pola file rahasia yang tidak boleh dibaca/diubah agent, di level akses mana pun. */
export const SECRET_GLOBS = [
  ".env*",
  "*.pem",
  "*.key",
  "*.p12",
  "*.pfx",
  "id_rsa*",
  "id_ed25519*",
  "cookies*.json",
  "credentials*.json",
  "service-account*.json",
  ".npmrc",
  ".netrc",
  ".pgpass",
]

/** Server MCP aplikasi, sudah dibungkus proxy penjaga. Nama server di CLI selalu "app". */
export interface CliMcp {
  command: string
  args: string[]
  env: Record<string, string>
  tools: string[]
}
export const MCP_SERVER = "app"
/** Server MCP konfirmasi tulis (scripts/confirm-mcp.mjs). Tool-nya dipanggil CLI, bukan model. */
export const CONFIRM_SERVER = "harness"
export const CONFIRM_TOOL = `mcp__${CONFIRM_SERVER}__approve`

export interface CliRun {
  mcp?: CliMcp | null
  prompt: string
  model: string
  sys: string
  sessionId: string | null
  access: Access
  cwd: string
  /** Konfirmasi tulis (hanya Claude, hanya akses write): server MCP penanya izin. */
  confirm?: Omit<CliMcp, "tools"> | null
}

const WEB_TOOLS = ["WebSearch", "WebFetch"]
const CLAUDE_TOOLS: Record<Access, string[]> = {
  web: WEB_TOOLS,
  read: ["Read", "Glob", "Grep", ...WEB_TOOLS],
  write: ["Read", "Glob", "Grep", "Write", "Edit", ...WEB_TOOLS],
}

const asksToWrite = (r: CliRun) => r.access === "write" && !!r.confirm

function mcpConfig(r: CliRun): string[] {
  const servers: Record<string, unknown> = {}
  if (r.mcp) servers[MCP_SERVER] = { type: "stdio", command: r.mcp.command, args: r.mcp.args, env: r.mcp.env }
  if (asksToWrite(r)) servers[CONFIRM_SERVER] = { type: "stdio", command: r.confirm!.command, args: r.confirm!.args, env: r.confirm!.env }
  return Object.keys(servers).length ? ["--mcp-config", JSON.stringify({ mcpServers: servers })] : []
}

export function claudeArgs(r: CliRun) {
  const args = [
    "-p", r.prompt,
    "--output-format", "stream-json", "--verbose", "--include-partial-messages",
    "--model", r.model,
    ...mcpConfig(r),
    "--strict-mcp-config",
    "--tools", CLAUDE_TOOLS[r.access].join(","),
    // Hanya tool web (dan tool aplikasi yang dicentang) yang disetujui tanpa syarat. Read/Edit TIDAK boleh
    // masuk sini: tanpa pola path, izin itu berlaku untuk seluruh disk.
    "--allowedTools", ...WEB_TOOLS, ...(r.mcp?.tools ?? []).map((t) => `mcp__${MCP_SERVER}__${t}`),
    "--disallowedTools", ...SECRET_GLOBS.flatMap((p) => [`Read(**/${p})`, `Edit(**/${p})`]),
    // Konfirmasi tulis: mode default + penanya izin harness. Semua yang perlu izin dikirim ke CONFIRM_TOOL;
    // scripts/confirm-core.mjs hanya meneruskan Write/Edit di dalam folder kerja ke pengguna, sisanya ditolak.
    "--permission-mode", r.access === "write" && !asksToWrite(r) ? "acceptEdits" : "default",
    ...(asksToWrite(r) ? ["--permission-prompts", "host", "--permission-prompt-tool", CONFIRM_TOOL] : ["--permission-prompts", "none"]),
    "--system-prompt", r.sys,
    "--setting-sources", "",
  ]
  if (r.sessionId) args.push("--resume", r.sessionId)
  return args
}

const tomlStr = (s: string) => JSON.stringify(String(s)).replace(/\u007f/g, "\\u007F")
// Fitur Codex yang aktif bawaan (dicek di codex-cli 0.174) dan tidak ikut mati oleh --ignore-user-config.
export const CODEX_DISABLED_FEATURES = [
  "shell_tool", "unified_exec", "computer_use", "browser_use", "browser_use_external", "browser_use_full_cdp_access",
  "in_app_browser", "apps", "plugins", "remote_plugin", "tool_suggest", "skill_mcp_dependency_install", "memories",
]

/** Profil izin Codex untuk akses file. Kunci `:project_roots` = folder -C. */
export function codexFilesystem(access: "read" | "write") {
  const deny = SECRET_GLOBS.map((p) => `${tomlStr(`**/${p}`)}="none"`).join(",")
  return `{":minimal"="read",":slash_tmp"="none",":tmpdir"="none",":project_roots"={"."="${access}",${deny}}}`
}

export function codexArgs(r: CliRun) {
  const files = r.access !== "web"
  const disabled = files ? CODEX_DISABLED_FEATURES.filter((f) => f !== "shell_tool") : CODEX_DISABLED_FEATURES
  const cfg: Record<string, string> = {
    approval_policy: tomlStr("never"),
    ...Object.fromEntries(disabled.map((f) => [`features.${f}`, "false"])),
    web_search: tomlStr("live"),
    project_doc_max_bytes: "0",
    developer_instructions: tomlStr(r.sys),
  }
  if (r.mcp) {
    cfg[`mcp_servers.${MCP_SERVER}.command`] = tomlStr(r.mcp.command)
    cfg[`mcp_servers.${MCP_SERVER}.args`] = `[${r.mcp.args.map(tomlStr).join(",")}]`
    cfg[`mcp_servers.${MCP_SERVER}.env`] = `{${Object.entries(r.mcp.env).map(([k, v]) => `${k}=${tomlStr(v)}`).join(",")}}`
    cfg[`mcp_servers.${MCP_SERVER}.required`] = "true"
    // Tanpa ini Codex meminta persetujuan untuk tiap tool MCP (dan approval_policy never menolaknya).
    // Aman karena hanya tool yang dicentang yang aktif, dan proxy penjaga tetap memeriksa setiap panggilan.
    cfg[`mcp_servers.${MCP_SERVER}.default_tools_approval_mode`] = tomlStr("approve")
    cfg[`mcp_servers.${MCP_SERVER}.enabled_tools`] = `[${r.mcp.tools.map(tomlStr).join(",")}]`
    cfg[`mcp_servers.${MCP_SERVER}.startup_timeout_sec`] = "20"
    cfg[`mcp_servers.${MCP_SERVER}.tool_timeout_sec`] = "90"
  }
  if (r.access === "read" || r.access === "write") {
    cfg.default_permissions = tomlStr("harness")
    cfg["permissions.harness.filesystem"] = codexFilesystem(r.access)
  }
  const args = ["exec", "--json", "--color", "never", "--skip-git-repo-check", "--ignore-user-config", "--ignore-rules"]
  if (!files) args.push("--sandbox", "read-only")
  args.push("-C", r.cwd, "--model", r.model)
  for (const [k, v] of Object.entries(cfg)) args.push("-c", `${k}=${v}`)
  if (r.sessionId) args.push("resume", r.sessionId)
  args.push("--", r.prompt)
  return args
}

/** Jenis item Codex yang boleh muncul per level akses. Selain ini run dihentikan (tripwire). */
export function codexAllowedItems(access: Access, mcp = false): Set<string> {
  const s = new Set(["agent_message", "reasoning", "web_search", "todo_list", "error"])
  if (mcp) s.add("mcp_tool_call")
  if (access !== "web") s.add("command_execution")
  if (access === "write") s.add("file_change")
  return s
}
