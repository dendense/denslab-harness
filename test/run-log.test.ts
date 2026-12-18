import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { test } from "node:test"

import { LOG_MAX, RunLog, maskArgs, pruneRunLogs, readRunLog, runsDir, writeRunLog } from "../src/lib/server/run-log.ts"

test("maskArgs menyembunyikan nilai panjang (system prompt, konfigurasi MCP berisi env)", () => {
  const mcp = JSON.stringify({ mcpServers: { app: { env: { HARNESS_MCP: "x".repeat(300) } } } })
  const out = maskArgs(["-p", "--model", "haiku", "--append-system-prompt", "a".repeat(500), "--mcp-config", mcp, "dua kata", "--setting-sources", ""])
  assert.equal(out, `-p --model haiku --append-system-prompt <500 karakter> --mcp-config <${mcp.length} karakter> "dua kata" --setting-sources ""`)
  assert.ok(!out.includes("HARNESS_MCP"))
})

test("RunLog: waktu relatif, baris lanjutan diindentasi, dipotong di batas", () => {
  const l = new RunLog(1000)
  l.head({ Tugas: "#1 uji", Kosong: null, Sesi: "baru" })
  l.add("langkah", "Membaca: a.ts", 3500)
  l.add("stderr", "baris 1\nbaris 2\n", 4000)
  const s = l.toString()
  assert.match(s, /^Tugas {5}#1 uji\nSesi {6}baru\n\n/)
  assert.ok(!s.includes("Kosong"))
  assert.match(s, /\[ {3}2\.5s\] langkah {2}Membaca: a\.ts\n/)
  assert.match(s, /\[ {3}3\.0s\] stderr {2}baris 1\n {18}baris 2\n/)
  const big = new RunLog(0)
  for (let i = 0; i < 300; i++) big.add("stdout", "x".repeat(1000), 0)
  const b = big.toString()
  assert.ok(b.length <= LOG_MAX + 100, `panjang ${b.length}`)
  assert.match(b, /log dipotong pada 200 KB\n$/)
})

test("tulis, baca, dan pangkas log (izin 0600, id aneh ditolak)", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "harness-runs-"))
  writeRunLog(dir, 7, "isi")
  assert.equal(readRunLog(dir, 7), "isi")
  assert.equal(fs.statSync(path.join(runsDir(dir), "7.log")).mode & 0o777, 0o600)
  assert.equal(readRunLog(dir, 8), null)
  assert.equal(readRunLog(dir, -1), null)
  assert.equal(readRunLog(dir, 1.5), null)
  writeRunLog(dir, 9, "lama")
  const old = (Date.now() - 40 * 86400_000) / 1000
  fs.utimesSync(path.join(runsDir(dir), "9.log"), old, old)
  fs.writeFileSync(path.join(runsDir(dir), "catatan.txt"), "bukan log")
  fs.utimesSync(path.join(runsDir(dir), "catatan.txt"), old, old)
  assert.equal(pruneRunLogs(dir), 1)
  assert.equal(readRunLog(dir, 9), null)
  assert.equal(readRunLog(dir, 7), "isi")
  assert.ok(fs.existsSync(path.join(runsDir(dir), "catatan.txt")), "file lain tidak disentuh")
  assert.equal(pruneRunLogs(path.join(dir, "tidak-ada")), 0)
  fs.rmSync(dir, { recursive: true, force: true })
})
