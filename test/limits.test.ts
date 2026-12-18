import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { test } from "node:test"

import { codexSessionFile } from "../src/lib/server/codex-session.ts"
import { blockedUntil, codexLimitsFromSession, parseClaudeLimits, parseCodexLimits, limitLabel, shownPct, untilText } from "../src/lib/limits.ts"

// Bentuk asli dari Claude Code 2.1.332 (stream-json), 2026-12-18.
const CLAUDE = {
  status: "allowed",
  resetsAt: 1797607200,
  rateLimitType: "five_hour",
  overageStatus: "rejected",
  isUsingOverage: false,
  unifiedWindows: {
    five_hour: { utilization: 0.02, resetsAt: 1797607200, status: "allowed" },
    seven_day: { utilization: 0.16, resetsAt: 1797836400, status: "allowed" },
  },
}

test("Claude: persen per jendela, detik → ms", () => {
  const l = parseClaudeLimits(CLAUDE, 1)!
  assert.equal(l.provider, "claude")
  assert.deepEqual(
    l.windows.map((w) => [w.id, w.label, w.usedPct, w.resetsAt, w.status]),
    [
      ["five_hour", "5 jam", 2, 1797607200000, "allowed"],
      ["seven_day", "Mingguan", 16, 1797836400000, "allowed"],
    ],
  )
})

test("Claude tanpa unifiedWindows: status saja, tanpa angka karangan", () => {
  const l = parseClaudeLimits({ status: "rejected", resetsAt: 1797607200, rateLimitType: "five_hour" })!
  assert.equal(l.windows.length, 1)
  assert.equal(l.windows[0].usedPct, null)
  assert.equal(l.windows[0].status, "rejected")
  assert.equal(parseClaudeLimits(null), null)
  assert.equal(parseClaudeLimits({}), null)
})

test("Codex: primary/secondary dan label jendela", () => {
  const l = parseCodexLimits({ primary: { used_percent: 12.5, window_minutes: 300, resets_at: 1800000000 }, secondary: { used_percent: 100, window_minutes: 10080, resets_at: 1800100000 } })!
  assert.deepEqual(
    l.windows.map((w) => [w.label, w.usedPct, w.status]),
    [
      ["5 jam", 12.5, null],
      ["Mingguan", 100, "rejected"],
    ],
  )
  assert.equal(parseCodexLimits({ primary: { used_percent: 1, window_minutes: 43200 } })!.windows[0].label, "30 hari")
})

test("Codex: baca baris rate_limits terakhir dari file sesi", () => {
  const line = (p: number) => JSON.stringify({ type: "event_msg", payload: { type: "token_count", rate_limits: { primary: { used_percent: p, window_minutes: 43200, resets_at: 1800158905 }, secondary: null } } })
  const text = [line(1), "rusak {", line(3), JSON.stringify({ type: "x" }), ""].join("\n")
  assert.equal(codexLimitsFromSession(text)!.windows[0].usedPct, 3)
  assert.equal(codexLimitsFromSession("tidak ada"), null)
})

test("blockedUntil: hanya jendela habis yang belum reset", () => {
  const now = 1_000_000
  const w = (usedPct: number | null, resetsAt: number | null, status: "allowed" | "rejected" | null = null) => ({ id: "x", label: "x", usedPct, resetsAt, status })
  assert.equal(blockedUntil({ provider: "claude", at: 0, windows: [w(50, now + 10)] }, now), null)
  assert.equal(blockedUntil({ provider: "claude", at: 0, windows: [w(100, now + 10), w(null, now + 99, "rejected")] }, now), now + 99)
  assert.equal(blockedUntil({ provider: "claude", at: 0, windows: [w(100, now - 1)] }, now), null, "sudah reset")
  assert.equal(blockedUntil({ provider: "claude", at: 0, windows: [w(null, null, "rejected")] }, now), null, "tanpa waktu reset tidak menahan selamanya")
  assert.equal(shownPct(w(80, now - 1), now), 0)
  assert.equal(shownPct(w(80, now + 1), now), 80)
})

test("untilText", () => {
  assert.equal(untilText(205 * 60000, 0), "3j 25m")
  assert.equal(untilText(12 * 60000, 0), "12m")
  assert.equal(untilText((2 * 1440 + 4 * 60) * 60000, 0), "2h 4j")
})

test("codexSessionFile mencari file sesi berdasarkan thread id", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "codex-home-"))
  const id = "01a2876a-a435-7a41-97f5-6d6d1a65df9c"
  const old = path.join(home, "sessions", "2026", "11", "02")
  const dir = path.join(home, "sessions", "2026", "12", "18")
  fs.mkdirSync(old, { recursive: true })
  fs.mkdirSync(dir, { recursive: true })
  const f = path.join(dir, `rollout-2026-12-18T11-30-42-${id}.jsonl`)
  fs.writeFileSync(f, JSON.stringify({ payload: { rate_limits: { primary: { used_percent: 7, window_minutes: 300, resets_at: 1 } } } }) + "\n")
  fs.writeFileSync(path.join(old, "rollout-x-lain.jsonl"), "")
  assert.equal(codexSessionFile(id, home), f)
  assert.equal(codexLimitsFromSession(fs.readFileSync(f, "utf8"))!.windows[0].usedPct, 7)
  assert.equal(codexSessionFile("tidak-ada", home), null)
  assert.equal(codexSessionFile("../etc", home), null, "id aneh ditolak")
  assert.equal(codexSessionFile(id, path.join(home, "kosong")), null)
  fs.rmSync(home, { recursive: true, force: true })
})

test("untilText dan limitLabel dalam bahasa Inggris", () => {
  assert.equal(untilText(205 * 60000, 0, "en"), "3h 25m")
  assert.equal(untilText((2 * 1440 + 4 * 60) * 60000, 0, "en"), "2d 4h")
  assert.equal(limitLabel("Mingguan", "en"), "Weekly")
  assert.equal(limitLabel("30 hari", "en"), "30 days")
  assert.equal(limitLabel("30 hari", "id"), "30 hari")
})
