import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { test } from "node:test"

import { END, START, appendLog, atomicWrite, checkVault, logLine, logPath, mergeManaged, noteHeader, notePath, oneLine, renderBlock, type NoteData } from "../src/lib/server/obsidian.ts"

const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "harness-obs-")))
const vault = path.join(home, "Documents", "vault")
fs.mkdirSync(path.join(vault, ".obsidian"), { recursive: true })
fs.mkdirSync(path.join(home, "Documents", "bukan-vault"), { recursive: true })

test("vault: harus ada .obsidian, folder catatan tidak boleh keluar vault", () => {
  const ok = checkVault(vault, "10-Proyek", { home })
  assert.ok(ok.ok)
  assert.equal(ok.ok && ok.dir, path.join(vault, "10-Proyek"))
  assert.equal(checkVault(vault, "", { home }).ok, true)
  assert.match(String((checkVault(path.join(home, "Documents", "bukan-vault"), "x", { home }) as { error: string }).error), /\.obsidian/)
  for (const bad of ["../luar", "a/../../luar", ".obsidian", "a/.git"]) assert.equal(checkVault(vault, bad, { home }).ok, false, bad)
  assert.equal(checkVault("/etc", "x", { home }).ok, false, "di luar home ditolak")
  assert.equal(checkVault(vault, "x", { home, protect: [vault] }).ok, false, "folder harness ditolak")
})

test("mergeManaged: teks di luar penanda utuh, penanda dipertahankan", () => {
  const fresh = mergeManaged(null, "isi 1", noteHeader("2026-12-18", "id", "github.com/a/b"))
  assert.match(fresh, /^---\ntags: \[proyek, harness\]\nstatus: aktif\nrepo: github.com\/a\/b\ndiperbarui: 2026-12-18\n---/)
  assert.ok(fresh.includes(`${START}\nisi 1\n${END}`))

  const mine = fresh.replace("# denslab-harness", "Catatan Deny di atas.\n\n# denslab-harness") + "\nCatatan Deny di bawah.\n"
  const next = mergeManaged(mine, "isi 2", "HEADER TIDAK DIPAKAI")
  assert.ok(next.includes("Catatan Deny di atas.") && next.includes("Catatan Deny di bawah."))
  assert.ok(next.includes(`${START}\nisi 2\n${END}`) && !next.includes("isi 1"))
  assert.equal(next.split(START).length, 2, "satu blok saja")
  assert.equal(next.replace(/<!-- harness:start -->[\s\S]*<!-- harness:end -->/, ""), mine.replace(/<!-- harness:start -->[\s\S]*<!-- harness:end -->/, ""))

  const noMarker = "# Punya Deny\n\nteks\n"
  assert.equal(mergeManaged(noMarker, "isi", "x"), `# Punya Deny\n\nteks\n\n${START}\nisi\n${END}\n`)
})

test("renderBlock dan logLine", () => {
  const d: NoteData = {
    now: new Date(2026, 11, 18, 14, 5).getTime(),
    lang: "id",
    agents: [{ name: "Dens", role: "Orchestrator", model: "opus", orchestrator: true }],
    today: { runs: 3, done: 2, failed: 1, tokens: 12_345 },
    week: { runs: 10, done: 9, failed: 1, tokens: 2_000_000 },
    limits: [{ provider: "claude", windows: [{ label: "5 jam", usedPct: 40, resetsAt: null }] }],
    recent: [{ id: 7, title: "Riset | <!-- x -->\nbaris", agent: "Riset", status: "done", endedAt: new Date(2026, 11, 18, 13, 0).getTime(), createdAt: 0, tokens: 1500 }],
  }
  const b = renderBlock(d)
  assert.ok(b.includes("- **Dens** (orchestrator) — Orchestrator · `opus`"))
  assert.ok(b.includes("3 run · 2 selesai · 1 gagal · 12.3k token"))
  assert.ok(b.includes("claude · 5 jam: 60%"))
  assert.ok(b.includes("2026-12-18 13:00 · Riset · #7 Riset / x baris · selesai · 1.5k"))
  assert.ok(!b.includes("-->"), "tidak bisa merusak penanda")

  const line = logLine({ at: d.now, agent: "Kode", title: "Ubah util", ok: true, tokens: 900, files: ["a.ts", "b.ts"], text: "## Selesai\n\nDetail" })
  assert.equal(line, "- 14:05 · Kode · Ubah util · selesai · 900 token · file: a.ts, b.ts · Selesai")
  assert.equal(oneLine("x".repeat(200)).length, 160)
})

test("log harian hanya ditambah; tulis atomik tanpa sisa file sementara", () => {
  const dir = path.join(vault, "10-Proyek")
  const f = logPath(dir, "2026-12-18")
  appendLog(f, "2026-12-18", ["- satu"])
  appendLog(f, "2026-12-18", ["- dua", "- tiga"])
  appendLog(f, "2026-12-18", [])
  assert.equal(fs.readFileSync(f, "utf8"), "# Log harness 2026-12-18\n\n- satu\n- dua\n- tiga\n")
  atomicWrite(notePath(dir), "a")
  atomicWrite(notePath(dir), "b")
  assert.equal(fs.readFileSync(notePath(dir), "utf8"), "b")
  assert.deepEqual(fs.readdirSync(dir).filter((n) => n.endsWith(".tmp")), [])
})
