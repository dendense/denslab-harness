import assert from "node:assert/strict"
import { test } from "node:test"

import { CODEX_DISABLED_FEATURES, CONFIRM_SERVER, CONFIRM_TOOL, SECRET_GLOBS, claudeArgs, codexAllowedItems, codexArgs, type Access } from "../src/lib/server/cli-args.ts"

const after = (args: string[], flag: string) => args[args.indexOf(flag) + 1]
const run = (access: Access, sessionId: string | null = null) => ({ prompt: "-rm -rf", model: "m", sys: "sys", sessionId, access, cwd: "/w" })

test("Claude: tool per level akses, tanpa Bash", () => {
  assert.equal(after(claudeArgs(run("web")), "--tools"), "WebSearch,WebFetch")
  assert.equal(after(claudeArgs(run("read")), "--tools"), "Read,Glob,Grep,WebSearch,WebFetch")
  assert.equal(after(claudeArgs(run("write")), "--tools"), "Read,Glob,Grep,Write,Edit,WebSearch,WebFetch")
  for (const a of ["web", "read", "write"] as const) assert.ok(!after(claudeArgs(run(a)), "--tools").includes("Bash"))
})

test("Claude: izin di luar folder ditolak otomatis, hanya web yang di-allow", () => {
  for (const a of ["web", "read", "write"] as const) {
    const args = claudeArgs(run(a))
    assert.equal(after(args, "--permission-prompts"), "none")
    assert.ok(args.includes("--strict-mcp-config"))
    assert.equal(after(args, "--setting-sources"), "")
    assert.ok(!args.some((x) => /dangerously|bypassPermissions/.test(x)))
    // --allowedTools tanpa pola path berlaku untuk seluruh disk: hanya tool web yang boleh ada di sini.
    const i = args.indexOf("--allowedTools")
    assert.deepEqual(args.slice(i + 1, i + 3), ["WebSearch", "WebFetch"])
    assert.ok(args[i + 3].startsWith("--"))
  }
  assert.equal(after(claudeArgs(run("write")), "--permission-mode"), "acceptEdits")
  assert.equal(after(claudeArgs(run("read")), "--permission-mode"), "default")
})

test("Claude: file rahasia diblokir untuk baca & ubah", () => {
  const args = claudeArgs(run("write"))
  for (const g of SECRET_GLOBS) {
    assert.ok(args.includes(`Read(**/${g})`), g)
    assert.ok(args.includes(`Edit(**/${g})`), g)
  }
  assert.equal(after(claudeArgs(run("web", "abc")), "--resume"), "abc")
})

test("Codex web: read-only, shell mati, prompt setelah --", () => {
  const a = codexArgs(run("web"))
  assert.equal(after(a, "--sandbox"), "read-only")
  assert.ok(a.includes("--ignore-user-config"))
  for (const f of CODEX_DISABLED_FEATURES) assert.ok(a.includes(`features.${f}=false`), f)
  assert.ok(!a.some((x) => x.startsWith("default_permissions")))
  assert.deepEqual(a.slice(-2), ["--", "-rm -rf"])
})

test("Codex baca/tulis: profil izin OS, /tmp tertutup, rahasia ditolak", () => {
  for (const acc of ["read", "write"] as const) {
    const a = codexArgs(run(acc))
    assert.ok(!a.includes("--sandbox"))
    assert.ok(!a.includes("features.shell_tool=false"))
    for (const f of ["unified_exec", "computer_use", "browser_use", "apps", "plugins"]) assert.ok(a.includes(`features.${f}=false`), f)
    assert.ok(a.includes('default_permissions="harness"'))
    const fs = a.find((x) => x.startsWith("permissions.harness.filesystem="))!
    assert.ok(fs.includes(`":project_roots"={"."="${acc}"`))
    assert.ok(fs.includes('":slash_tmp"="none"') && fs.includes('":tmpdir"="none"'))
    assert.ok(fs.includes('"**/.env*"="none"'))
    assert.ok(!a.some((x) => /dangerously/.test(x)))
  }
})

test("Codex tripwire per level akses", () => {
  assert.ok(!codexAllowedItems("web").has("command_execution"))
  assert.ok(codexAllowedItems("read").has("command_execution"))
  assert.ok(!codexAllowedItems("read").has("file_change"))
  assert.ok(codexAllowedItems("write").has("file_change"))
  for (const a of ["web", "read", "write"] as const) assert.ok(!codexAllowedItems(a).has("mcp_tool_call"))
})

test("Tool aplikasi: hanya tool yang dicentang di-allow, server MCP lain tidak ikut", () => {
  const mcp = { command: "/usr/bin/node", args: ["/h/scripts/mcp-guard.mjs"], env: { HARNESS_MCP: "{}" }, tools: ["draw", "create_plan"] }
  const a = claudeArgs({ ...run("read"), mcp })
  const cfg = JSON.parse(after(a, "--mcp-config"))
  assert.deepEqual(Object.keys(cfg.mcpServers), ["app"])
  assert.equal(cfg.mcpServers.app.args[0], "/h/scripts/mcp-guard.mjs")
  assert.ok(a.includes("--strict-mcp-config"))
  assert.ok(a.includes("mcp__app__draw") && a.includes("mcp__app__create_plan"))
  assert.ok(!a.includes("mcp__app")) // tidak ada izin untuk seluruh server
  assert.ok(!claudeArgs(run("read")).includes("--mcp-config"))
  const c = codexArgs({ ...run("read"), mcp })
  assert.ok(c.includes('mcp_servers.app.command="/usr/bin/node"'))
  assert.ok(c.includes('mcp_servers.app.required=true'))
  assert.ok(c.includes('mcp_servers.app.enabled_tools=["draw","create_plan"]'))
  assert.ok(codexAllowedItems("read", true).has("mcp_tool_call"))
  assert.ok(!codexAllowedItems("read").has("mcp_tool_call"))
})

test("Claude: konfirmasi tulis memakai mode default + penanya izin harness", () => {
  const confirm = { command: "/usr/bin/node", args: ["/h/scripts/confirm-mcp.mjs"], env: { HARNESS_CONFIRM_TOKEN: "t" } }
  const ask = claudeArgs({ ...run("write"), confirm })
  assert.equal(after(ask, "--permission-mode"), "default")
  assert.equal(after(ask, "--permission-prompts"), "host")
  assert.equal(after(ask, "--permission-prompt-tool"), CONFIRM_TOOL)
  const cfg = JSON.parse(after(ask, "--mcp-config")) as { mcpServers: Record<string, { command: string; args: string[] }> }
  assert.deepEqual(Object.keys(cfg.mcpServers), [CONFIRM_SERVER])
  assert.deepEqual(cfg.mcpServers[CONFIRM_SERVER].args, confirm.args)
  assert.ok(!after(ask, "--allowedTools").includes(CONFIRM_TOOL), "tool izin tidak disetujui untuk model")
  assert.ok(ask.includes("--strict-mcp-config"))

  // Bersama tool aplikasi: dua server.
  const both = claudeArgs({ ...run("write"), confirm, mcp: { command: "node", args: ["g"], env: {}, tools: ["a"] } })
  assert.deepEqual(Object.keys(JSON.parse(after(both, "--mcp-config")).mcpServers).sort(), [CONFIRM_SERVER, "app"].sort())

  // Akses baca/web tidak pernah memakai penanya izin; tanpa konfirmasi tetap seperti dulu.
  for (const a of ["web", "read"] as const) {
    const args = claudeArgs({ ...run(a), confirm })
    assert.equal(after(args, "--permission-prompts"), "none")
    assert.ok(!args.includes("--permission-prompt-tool"))
    assert.ok(!args.includes("--mcp-config"))
  }
  assert.equal(after(claudeArgs({ ...run("write"), confirm: null }), "--permission-mode"), "acceptEdits")
})
