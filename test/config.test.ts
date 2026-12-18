import assert from "node:assert/strict"
import { test } from "node:test"

import { DEFAULT_CONFIG, appId, appSchema, configSchema } from "../src/lib/config.ts"

test("konfigurasi bawaan valid", () => {
  assert.equal(configSchema.safeParse(DEFAULT_CONFIG).success, true)
})

test("model harus cocok dengan provider", () => {
  const r = configSchema.safeParse({ ...DEFAULT_CONFIG, provider: "codex", model: "opus" })
  assert.equal(r.success, false)
})

test("URL aplikasi hanya http/https", () => {
  for (const url of ["javascript:alert(1)", "file:///etc/passwd", "bukan url"]) {
    assert.equal(appSchema.safeParse({ id: "x", name: "X", url }).success, false, url)
  }
  assert.equal(appSchema.safeParse({ id: "x", name: "X", url: "http://127.0.0.1:3000" }).success, true)
})

test("id aplikasi unik dan aman", () => {
  assert.equal(appId("Rin Studio", []), "rin-studio")
  assert.equal(appId("Rin Studio", ["rin-studio"]), "rin-studio-2")
  assert.equal(appId("!!!", []), "app")
})

test("agent paralel dan kunci otomatis dibatasi", () => {
  assert.equal(configSchema.safeParse({ ...DEFAULT_CONFIG, parallel: 9 }).success, false)
  assert.equal(configSchema.safeParse({ ...DEFAULT_CONFIG, autolock: 7 }).success, false)
})
