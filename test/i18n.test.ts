import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { test } from "node:test"

import { MODES, PROVIDERS } from "../src/lib/config.ts"
import { EN } from "../src/lib/i18n-en.ts"
import { translate } from "../src/lib/i18n.ts"

function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) return e.name === "ui" ? [] : files(p) // ui/ = komponen shadcn tanpa teks
    return /\.(ts|tsx)$/.test(e.name) && !e.name.startsWith("i18n") ? [p] : []
  })
}

/** Semua kunci terjemahan literal: t/tt/tr/L/k("…"), fail(400, "…"), translate(lang, "…"). */
function keysInSource() {
  const keys = new Map<string, string>()
  const re = /(?:\b(?:t|tt|tr|L|k)\(|\bfail\(\d+, |\btranslate\([^,()]+, )"((?:[^"\\]|\\.)*)"/g
  for (const f of files("src")) {
    const src = fs.readFileSync(f, "utf8")
    for (const m of src.matchAll(re)) {
      let key = JSON.parse(`"${m[1]}"`) as string
      if (key.endsWith(": ")) key = key.slice(0, -2) // "Pesan: " + detail → diterjemahkan sebagai awalan
      keys.set(key, path.relative(".", f))
    }
  }
  return keys
}

test("setiap teks UI dan pesan server punya terjemahan Inggris", () => {
  const keys = keysInSource()
  assert.ok(keys.size > 300, `kunci terbaca: ${keys.size}`)
  const missing = [...keys].filter(([key]) => EN[key] === undefined).map(([key, f]) => `${f}: ${key}`)
  assert.deepEqual(missing, [])
})

test("catatan provider dan mode jalan ikut diterjemahkan", () => {
  const notes = [...Object.values(PROVIDERS).flatMap((p) => p.models.map((m) => m.note)), ...Object.values(MODES).map((m) => m.note)]
  assert.deepEqual(notes.filter((n) => EN[n] === undefined), [])
})

test("terjemahan memakai placeholder yang sama dengan kuncinya", () => {
  const ph = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",")
  const bad = Object.entries(EN).filter(([key, en]) => ph(key) !== ph(en))
  assert.deepEqual(bad, [])
})

test("translate: id apa adanya, en dari kamus, isi {var}, awalan pesan server", () => {
  assert.equal(translate("id", "Tutup"), "Tutup")
  assert.equal(translate("en", "Tutup"), "Close")
  assert.equal(translate("en", "Hapus {name}", { name: "Riset" }), "Delete Riset")
  assert.equal(translate("id", "Hapus {name}", { name: "Riset" }), "Hapus Riset")
  assert.equal(translate("en", "Skill tidak ditemukan: /a/b"), "Skill not found: /a/b")
  assert.equal(translate("en", "teks tanpa terjemahan"), "teks tanpa terjemahan")
})

test("pesan validasi zod punya terjemahan", async () => {
  const { appSchema, configSchema } = await import("../src/lib/config.ts")
  const bad = [
    appSchema.safeParse({ id: "x", name: "X", url: "http://a.b", start: { command: "rm", args: [], cwd: "~" } }),
    appSchema.safeParse({ id: "x", name: "X", url: "ftp://a.b" }),
    configSchema.safeParse({ provider: "claude", model: "gpt-6-luna", orch: "D", parallel: 1, autolock: 0, mode: "mac", keepAwake: true, terseReports: true, lang: "id", tailnet: "", role: "primary" }),
  ].map((r) => (r.success ? "LOLOS" : r.error.issues[0].message))
  assert.deepEqual(bad.filter((m) => EN[m] === undefined), [])
})
