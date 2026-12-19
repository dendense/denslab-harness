<div align="center">

# 🏢 Denslab Harness

**A pixel office for your team of AI agents.**
An orchestrator splits the work, Claude Code / Codex agents do it on your own Mac, and you watch it all from one dashboard.

[![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)](https://nextjs.org)
[![React](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Node](https://img.shields.io/badge/Node-24-5fa04e?logo=nodedotjs&logoColor=white)](https://nodejs.org)
[![SQLite](https://img.shields.io/badge/node%3Asqlite-local-003b57?logo=sqlite&logoColor=white)](https://nodejs.org/api/sqlite.html)
[![macOS](https://img.shields.io/badge/macOS-launchd-111111?logo=apple&logoColor=white)](#-background-service-mac)
[![Tests](https://img.shields.io/badge/tests-55%20passing-2ea44f)](#-commands)

[🇮🇩 Bahasa Indonesia](README.md) · **🇬🇧 English**

<img src="docs/screenshots/dashboard-en.png" alt="Denslab Harness dashboard: pixel office, agent list and team chat" width="100%">

</div>

---

## Contents

- [✨ Features](#-features)
- [📸 Screenshots](#-screenshots)
- [🧭 How it works](#-how-it-works)
- [🚀 Quick start](#-quick-start)
- [🍎 Background service (Mac)](#-background-service-mac)
- [🔐 Security & access limits](#-security--access-limits)
- [🛠 Commands](#-commands)
- [⌨️ Shortcuts](#️-shortcuts)
- [🗺 Status & roadmap](#-status--roadmap)

## ✨ Features

| | |
| --- | --- |
| 🧑‍💼 **Orchestrator + team** | Chat with the orchestrator (Dens) or `@name` an agent directly. Dens answers light questions itself, or splits the work across the team (up to 4 tasks) and then summarizes the results. |
| 🤖 **Claude Code & Codex** | Agents run through the CLIs on your own AI account, no API key needed. Answers stream over SSE. |
| 🧠 **Model per agent** | Each agent can have its own model, e.g. Opus for the orchestrator that plans and hands out work, Sonnet for Kode, and the default model for the rest. Set it in **Settings → Agents**. |
| 📝 **Memory per agent** | Agents remember facts, your preferences and lessons across tasks with no extra AI calls (max 6 lines per task). View, pin, delete or add them with the **Memory** button in **Settings → Agents**. |
| 📓 **Progress to Obsidian** | The harness writes a project note and a daily log to your Obsidian vault from task data, with no tokens. Your text outside the harness markers is never changed. Set it in **Settings → Server**. |
| ✋ **Ask before writing** | Read-write agents ask before changing a file: a card in the chat shows the change with **Allow**, **Deny** (with a reason) or **Allow all in this task**. Set it per agent in **Settings → Agents → Access & folder**. |
| 📝 **Per-agent extra instructions** | Free text (max 1000 characters) added to one agent's system prompt, e.g. "be brief, result only" to save tokens. Set it in **Settings → Agents → Access & folder**. |
| 🌐 **Browser panel** | Open the agents' work right in the center panel: click a `localhost` address in the chat, or the eye icon on an HTML/image/PDF file the agent made to preview it. Agents no longer paste file contents into the chat, only the path or URL. |
| 🕹 **Pixel office** | Every agent has a desk; status, work bubbles and the queue show live on the canvas. |
| 🌐 **EN / ID** | One switch in **Settings** changes the panel language, server messages and the language agents answer in. Applies immediately. |
| 📊 **Account limits** | Remaining 5-hour and weekly limits, as reported by the CLI. When a limit runs out, tasks stay queued and start on their own after the reset. |
| 🧩 **Skill library** | Write your own skills or import `SKILL.md` from `~/.claude/skills`, `~/.agents/skills`, `~/.codex/skills` and Claude Code plugins. |
| 🪨 **Terse team reports** | Agent-to-agent reports are written Caveman-style to save tokens; the summary for you stays in plain language. |
| ⌨️ **CLI-Anything-style CLIs** | Apps without MCP can get a CLI (`--json`, `describe`, `SKILL.md`) bridged by `scripts/cli-bridge.mjs`: agents still get no shell, paid tools are capped at 1 call per task. Example: [`clis/cli-anything-rin`](clis/cli-anything-rin/SKILL.md) for Rin Studio. |
| 🔌 **App tools (MCP)** | Apps can expose an MCP server; agents only use the tools you tick, always through `scripts/mcp-guard.mjs`. |
| 🧾 **Runs & logs** | Every run keeps its prompt, tools, changed files and raw log. |
| 🔔 **Notifications** | A toast when chat is collapsed, a browser notification when the tab is in the background, the task count in the tab title. |
| ▶️ **Start app servers** | Apps that are down (e.g. Rin Studio, Trading Desk) can be started from their tab, without a shell. |
| ♻️ **Self-recovery** | The queue survives restarts, interrupted tasks are retried (up to 2×), and the Mac stays awake while tasks run. |

## 📸 Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/settings-en.png" alt="Settings panel with the EN/ID language switch"></td>
    <td width="50%"><img src="docs/screenshots/login-en.png" alt="Sign-in page"></td>
  </tr>
  <tr>
    <td align="center"><sub><b>Settings</b>: language switch, provider & model, team reports</sub></td>
    <td align="center"><sub><b>Sign in</b>: the panel is locked with a local password</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/dashboard-id.png" alt="Dashboard in Indonesian"></td>
    <td width="50%"><img src="docs/screenshots/settings-id.png" alt="Settings in Indonesian"></td>
  </tr>
  <tr>
    <td align="center" colspan="2"><sub><b>ID</b> mode: UI, system messages and agent answers all switch</sub></td>
  </tr>
</table>

## 🧭 How it works

```mermaid
flowchart LR
  U["🧑 You<br/>browser"] -- "chat · SSE" --> H["Next.js<br/>127.0.0.1:4900"]
  H <--> DB[("SQLite<br/>data/harness.db")]
  H --> R["Queue & runner<br/>up to N in parallel"]
  R -- "claude -p" --> C["Claude Code CLI"]
  R -- "codex exec" --> X["Codex CLI"]
  C & X --> ACC[("Your AI account")]
  C & X -. "MCP via mcp-guard" .-> APP["Your apps<br/>Trading Desk · Rin Studio"]
  C & X -. "read / write" .-> P["Project folder<br/>per agent"]
```

1. You write an instruction to **Dens** (the orchestrator).
2. Dens answers itself, or breaks it into tasks for other agents and puts them in the queue.
3. The runner starts each agent's CLI with that agent's access limits and streams progress to the pixel office and the chat.
4. Once every member is done, Dens summarizes the results for you.

Full concept (Indonesian): [docs/CONCEPT.md](docs/CONCEPT.md) · Write confirmation: [docs/KONFIRMASI.md](docs/KONFIRMASI.md) · VPS mode (deferred): [docs/VPS.md](docs/VPS.md)

## 🚀 Quick start

You need **Node 24+** and at least one signed-in CLI: [Claude Code](https://docs.anthropic.com/en/docs/claude-code) or [Codex](https://github.com/openai/codex).

```bash
npm install
npm run dev        # http://127.0.0.1:4900
```

Open `http://127.0.0.1:4900`, go through the wizard (pick the language in the top-right corner), then sign in.

Local production:

```bash
npm run build && npm start
```

The server only listens on `127.0.0.1`. On a VPS, reach it through `tailscale serve` (see concept §6).

## 🍎 Background service (Mac)

```bash
npm run build && scripts/service.sh install
```

Installs the LaunchAgent `id.denslab.harness`: starts at login, restarts after a crash, logs to `data/logs/server.log`.

| Command | What it does |
| --- | --- |
| `scripts/service.sh status` | Check whether the service is running |
| `scripts/service.sh logs` | Follow the server log |
| `scripts/service.sh restart` | Reload after `npm run build` |
| `scripts/service.sh uninstall` | Remove the service (e.g. for `npm run dev`, same port 4900) |
| `scripts/service.sh plist` | Show the plist without installing |

While tasks run, the harness starts `caffeinate -i -s -w <pid>` so the Mac doesn't sleep; once the queue is empty the Mac may sleep again (can be turned off in Settings → Server). Closing the lid still puts the Mac to sleep, unless it's in clamshell mode.

## 🔐 Security & access limits

Access is set per agent in **Settings → Agents**: *Web only*, *Read files* or *Read-write* on one project folder.

- 🚫 Agents can't leave that folder. Secret files (`.env*`, `*.pem`, `*.key`, `cookies*.json`, `credentials*.json`, etc.) are always refused.
- 🐚 Claude gets no shell. Codex gets a shell inside an OS sandbox: no network, no `/tmp`.
- 🏠 The harness folder itself can't be picked, and two agents never write to the same folder at once.
- 🛡 MCP tools that look like orders, execution or transfers are always blocked; `guards` can force or limit arguments. Example: Trader uses 13 Trading Desk analysis tools, `propose_order` is blocked, and plans are always `auto: false`.
- 🔑 The panel is locked with a local password and auto-lock; sessions are stored as hashes.
- 🧪 Access limits are tested with marker files (see `src/lib/server/cli-args.ts`).

> [!NOTE]
> Files an agent changed are listed under its answer. The harness has no diff review or undo yet, so use git in the project folder.

## 🛠 Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server on port 4900 |
| `npm run build` / `npm start` | Build & run local production |
| `npm test` | Unit tests (`node:test`, including an EN translation coverage check) |
| `npm run lint` / `npm run typecheck` | Code checks |
| `npm run reset-password` | Change the panel password from the terminal; signs out every session |

**Data:** the database lives in `data/harness.db` (folder 0700, file 0600) and stays out of git. Move it with `HARNESS_DATA_DIR`. Run logs go to `data/runs/<id>.log` (up to ~200 KB, deleted after 30 days).

**Language:** the Indonesian source strings double as translation keys; their English versions live in [`src/lib/i18n-en.ts`](src/lib/i18n-en.ts). `test/i18n.test.ts` fails when new text has no translation. Switching language starts a fresh conversation for every agent, so their next answers follow the chosen language.

## ⌨️ Shortcuts

| Key | Action |
| --- | --- |
| <kbd>⌘</kbd> <kbd>K</kbd> | Command palette |
| <kbd>T</kbd> | Todo |
| <kbd>⌘</kbd> <kbd>B</kbd> / <kbd>⌘</kbd> <kbd>J</kbd> | Left / right sidebar |
| <kbd>⌘</kbd> <kbd>.</kbd> | Focus mode |
| <kbd>/</kbd> | Write an instruction |
| <kbd>?</kbd> | Shortcut list |

## 🗺 Status & roadmap

**Version 1.0** (19 Dec 2026): every checked item below.

- [x] Stages 1–6: dashboard, pixel office, delegation, per-agent access, limits, runs & logs, skills, MCP
- [x] Stage 7: always on on the Mac (LaunchAgent, stay awake, auto-recovery)
- [x] EN / ID language
- [x] Stage 8a: per-agent memory
- [x] Stage 8b: progress to Obsidian
- [x] Confirmation before an agent writes (Claude; Codex falls back to read access)
- [ ] Stages 8–9: VPS mode over Tailscale

<div align="center"><sub>Built to run on your own Mac, with your own AI account.</sub></div>
