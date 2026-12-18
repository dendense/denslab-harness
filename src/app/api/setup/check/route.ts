// Cek sistem untuk langkah pertama wizard. Hanya tersedia sebelum harness dikonfigurasi.
import { execFile } from "node:child_process"
import os from "node:os"
import path from "node:path"
import { NextResponse } from "next/server"

import { isConfigured } from "@/lib/server/auth"
import { DATA_DIR, getDb } from "@/lib/server/db"

export const dynamic = "force-dynamic"

// PATH bawaan server bisa minim (launchd); sertakan lokasi umum CLI.
const PATH = [process.env.PATH, path.join(os.homedir(), ".local/bin"), "/opt/homebrew/bin", "/usr/local/bin"].filter(Boolean).join(":")

function version(bin: string): Promise<string | null> {
  return new Promise((resolve) => {
    execFile(bin, ["--version"], { timeout: 5000, env: { ...process.env, PATH } }, (err, stdout) => {
      resolve(err ? null : stdout.trim().split("\n")[0].slice(0, 80))
    })
  })
}

export async function GET() {
  if (isConfigured()) return NextResponse.json({ ok: false, error: "Harness sudah dikonfigurasi" }, { status: 403 })
  const [claude, codex] = await Promise.all([version("claude"), version("codex")])
  let sqlite = false
  try {
    getDb()
    sqlite = true
  } catch {}
  const major = Number(process.versions.node.split(".")[0])
  return NextResponse.json({
    ok: true,
    checks: [
      { id: "node", label: `Node.js ${process.versions.node}`, detail: "node --version", ok: major >= 22 },
      { id: "claude", label: "Claude Code CLI", detail: claude ?? "tidak ditemukan", ok: Boolean(claude) },
      { id: "codex", label: "Codex CLI", detail: codex ?? "tidak ditemukan", ok: Boolean(codex) },
      { id: "sqlite", label: "SQLite (node:sqlite)", detail: path.relative(process.cwd(), DATA_DIR) + "/harness.db", ok: sqlite },
    ],
    platform: process.platform,
  })
}
