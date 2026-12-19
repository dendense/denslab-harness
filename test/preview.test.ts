import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { test } from "node:test"

import { PREVIEW_TTL_MS, contentType, isSecretName, issuePreview, relInside, resolvePreview } from "../src/lib/server/preview.ts"

const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "harness-preview-")))
const root = path.join(dir, "proyek")
fs.mkdirSync(path.join(root, "site", "css"), { recursive: true })
fs.mkdirSync(path.join(root, ".git"))
fs.writeFileSync(path.join(root, "site", "index.html"), "<h1>hai</h1>")
fs.writeFileSync(path.join(root, "site", "css", "a.css"), "h1{}")
fs.writeFileSync(path.join(root, ".env"), "SECRET=1")
fs.writeFileSync(path.join(root, "kunci.pem"), "x")
fs.writeFileSync(path.join(root, ".git", "config"), "x")
fs.writeFileSync(path.join(dir, "luar.html"), "luar")
fs.symlinkSync(path.join(dir, "luar.html"), path.join(root, "tautan.html"))

test("token: dipakai ulang, kedaluwarsa, salah = ditolak", () => {
  const tok = issuePreview(root, 1000)
  assert.equal(issuePreview(root, 2000), tok)
  assert.equal(resolvePreview(tok, ["site", "index.html"], 2000).ok, true)
  assert.equal(resolvePreview(tok, ["site", "index.html"], 1000 + PREVIEW_TTL_MS + 1).ok, false)
  assert.equal(resolvePreview("salah", ["site", "index.html"]).ok, false)
})

test("file: folder = index.html, tipe konten, dan yang ditolak", () => {
  const tok = issuePreview(root)
  const idx = resolvePreview(tok, ["site"])
  assert.ok(idx.ok && idx.file.endsWith("site/index.html") && idx.type.startsWith("text/html"))
  const css = resolvePreview(tok, ["site", "css", "a.css"])
  assert.ok(css.ok && css.type.startsWith("text/css"))
  for (const bad of [[".env"], ["kunci.pem"], [".git", "config"], ["..", "luar.html"], ["tautan.html"], ["site", "tidak-ada.html"], ["a/b"], [""]])
    assert.equal(resolvePreview(tok, bad).ok, false, bad.join("/"))
  assert.equal(contentType("x.unknown"), "application/octet-stream")
  assert.ok(isSecretName(".env.local") && isSecretName("id_rsa") && !isSecretName("index.html"))
})

test("relInside: absolut atau relatif, di luar ditolak", () => {
  assert.equal(relInside(root, path.join(root, "site", "index.html")), "site/index.html")
  assert.equal(relInside(root, "site/index.html"), "site/index.html")
  assert.equal(relInside(root, path.join(dir, "luar.html")), null)
  assert.equal(relInside(root, "../luar.html"), null)
  assert.equal(relInside(root, root), null)
})
