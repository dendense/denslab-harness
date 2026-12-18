import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { test } from "node:test"

import { MEMORY_INJECT_CHARS, looksSecret, memoryLine, memoryRules, memorySection, normMemory, parseMemory, selectMemories, stripMemory, type MemoryRow } from "../src/lib/memory.ts"
import { SECRET_GLOBS } from "../src/lib/server/cli-args.ts"

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "harness-memory-"))
process.env.HARNESS_DATA_DIR = dir
const mem = await import("../src/lib/server/memory.ts")

test("parser: format sah, team hanya untuk orchestrator, blok dibuang dari teks", () => {
  const ans = "Selesai.\n\n<memory>\npref: Deny mau laporan tanpa basa-basi\n- lesson: tes jalan lewat npm test\nteam fact: repo pakai node:sqlite\n</memory>"
  const r = parseMemory(ans, { allowTeam: true })
  assert.equal(r.clean, "Selesai.")
  assert.deepEqual(r.items, [
    { kind: "pref", text: "Deny mau laporan tanpa basa-basi", team: false },
    { kind: "lesson", text: "tes jalan lewat npm test", team: false },
    { kind: "fact", text: "repo pakai node:sqlite", team: true },
  ])
  assert.equal(parseMemory(ans).items[2].team, false, "worker tidak boleh menulis memory tim")
  assert.deepEqual(parseMemory("<memory>team: semua pakai Haiku</memory>", { allowTeam: true }).items, [{ kind: "fact", text: "semua pakai Haiku", team: true }])
})

test("parser: format salah, lebih dari 3 baris, duplikat, dan teks kepanjangan", () => {
  const r = parseMemory("<memory>\nini bukan format\nnote: jenis salah\nfact: satu\nfact: Satu!\nfact: dua\npref: tiga\nlesson: empat\n</memory>")
  assert.deepEqual(r.items.map((i) => i.text), ["satu", "dua", "tiga"])
  assert.deepEqual(r.rejected, ["ini bukan format", "note: jenis salah", "fact: Satu!", "lesson: empat"])
  assert.equal(parseMemory(`<memory>fact: ${"a".repeat(500)}</memory>`).items[0].text.length, 240)
  assert.deepEqual(parseMemory("tanpa blok").items, [])
})

test("rahasia ditolak", () => {
  const bad = ["fact: kuncinya sk-ant-api03-abcdefghijklmnop", "fact: token ghp_abcdefghijklmnopqrstuvwx123", "pref: password: hunter22", "fact: isi .env ada di root", "fact: kunci di id_rsa", "fact: AKIAABCDEFGHIJKLMNOP", "fact: x=Zm9vYmFyYmF6cXV4MTIzNDU2Nzg5MGFiY2RlZg"]
  for (const b of bad) assert.equal(parseMemory(`<memory>${b}</memory>`, { secretGlobs: SECRET_GLOBS }).items.length, 0, b)
  assert.equal(looksSecret("pref: pengguna suka password manager", SECRET_GLOBS), false)
  assert.equal(looksSecret("lesson: environment variabel dibaca saat start", SECRET_GLOBS), false)
})

test("blok tidak tampil di chat, juga saat masih mengalir", () => {
  assert.equal(stripMemory("Halo\n<memory>\nfact: x"), "Halo")
  assert.equal(stripMemory("A\n\n<memory>fact: x</memory>\n\nB"), "A\n\nB")
  assert.equal(normMemory("  Deny, MAU: laporan!! "), "deny mau laporan")
})

const row = (id: number, text: string, extra: Partial<MemoryRow> = {}): MemoryRow => ({ id, agentId: "a", kind: "fact", text, pinned: false, uses: 0, createdAt: id, lastUsed: null, ...extra })

test("pemilihan: relevan dulu, pin menang, maks 6 baris / 900 karakter", () => {
  const rows = [row(1, "proyek trading pakai python"), row(2, "laporan harus pendek", { pinned: true }), row(3, "build next pakai npm run build"), ...Array.from({ length: 8 }, (_, i) => row(10 + i, `catatan acak nomor ${i}`))]
  const pick = selectMemories(rows, "tolong build ulang proyek next ini")
  assert.equal(pick.length, 6)
  assert.deepEqual(pick.slice(0, 3).map((m) => m.id), [3, 2, 1])
  const long = Array.from({ length: 6 }, (_, i) => row(i + 1, `${i} ${"x".repeat(230)}`))
  const p2 = selectMemories(long, "apa saja")
  assert.ok(p2.map(memoryLine).join("\n").length <= MEMORY_INJECT_CHARS)
  assert.equal(p2.length, 3)
})

test("rules dan section prompt", () => {
  assert.ok(memoryRules(true).some((l) => l.includes("team")))
  assert.ok(!memoryRules(false).some((l) => l.includes("`team")))
  assert.deepEqual(memorySection([]), [])
  assert.equal(memorySection([{ kind: "pref", text: "x" }]).at(-1), "- pref: x")
})

test("DB: dedup, team, rahasia, batas 60, uses naik saat dipilih", () => {
  const a = mem.saveMemory("riset", { kind: "fact", text: "Repo pakai Next 16" }, 1, 1000)
  const b = mem.saveMemory("riset", { kind: "lesson", text: "repo pakai next 16!" }, 2, 2000)
  assert.equal(a!.id, b!.id, "teks sama setelah dinormalisasi = diperbarui")
  assert.equal(mem.listMemories("riset").length, 1)
  assert.equal(mem.listMemories("riset")[0].kind, "lesson")
  assert.equal(mem.saveMemory("riset", { kind: "fact", text: "token: abcdef123456" }), null)

  assert.equal(mem.saveMemoryItems("orch", parseMemory("<memory>team pref: jawab singkat\nfact: orch saja</memory>", { allowTeam: true }).items, 3, 3000), 2)
  assert.deepEqual(mem.listMemories("team").map((m) => m.text), ["jawab singkat"])
  assert.deepEqual(mem.pickMemories("riset", "next").map((m) => m.text).sort(), ["jawab singkat", "repo pakai next 16!"])
  assert.equal(mem.listMemories("riset")[0].uses, 1)

  const pin = mem.saveMemory("kode", { kind: "pref", text: "selalu dipin", pinned: true }, null, 1)!
  for (let i = 0; i < 65; i++) mem.saveMemory("kode", { kind: "fact", text: `catatan ${i}` }, null, 10 + i)
  const list = mem.listMemories("kode")
  assert.equal(list.length, 60)
  assert.ok(list.some((m) => m.id === pin.id), "yang dipin tidak dibuang")
  assert.ok(!list.some((m) => m.text === "catatan 0"), "yang paling lama dibuang dulu")

  assert.equal(mem.updateMemory(pin.id, { pinned: false })!.pinned, false)
  mem.deleteMemory(pin.id)
  assert.equal(mem.getMemory(pin.id), null)
})
