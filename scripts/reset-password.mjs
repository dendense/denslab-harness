#!/usr/bin/env node
// Ganti password panel dari terminal (bila lupa). Menghapus semua sesi aktif.
// Pakai: npm run reset-password
import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { DatabaseSync } from "node:sqlite"

const MIN = 10
const DATA_DIR = process.env.HARNESS_DATA_DIR || path.join(process.cwd(), "data")
const file = path.join(DATA_DIR, "harness.db")

if (!fs.existsSync(file)) {
  console.error(`Database tidak ditemukan di ${file}. Jalankan dari folder harness, atau selesaikan wizard instalasi dulu.`)
  process.exit(1)
}
if (!process.stdin.isTTY) {
  console.error("Jalankan di terminal interaktif.")
  process.exit(1)
}

function ask(prompt) {
  return new Promise((resolve) => {
    process.stdout.write(prompt)
    const stdin = process.stdin
    stdin.setRawMode(true)
    stdin.resume()
    stdin.setEncoding("utf8")
    let value = ""
    // Satu potongan bisa berisi banyak karakter (paste), jadi proses satu per satu.
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n" || ch === "\u0004") {
          stdin.setRawMode(false)
          stdin.pause()
          stdin.off("data", onData)
          process.stdout.write("\n")
          resolve(value)
          return
        } else if (ch === "\u0003") {
          process.stdout.write("\n")
          process.exit(130)
        } else if (ch === "\u007f" || ch === "\b") {
          value = value.slice(0, -1)
        } else {
          value += ch
        }
      }
    }
    stdin.on("data", onData)
  })
}

const a = await ask("Password baru: ")
if (a.length < MIN) {
  console.error(`Minimal ${MIN} karakter.`)
  process.exit(1)
}
const b = await ask("Ulangi password: ")
if (a !== b) {
  console.error("Kedua password tidak sama.")
  process.exit(1)
}

const N = 16384, r = 8, p = 1, keylen = 64
const salt = crypto.randomBytes(16)
const hash = crypto.scryptSync(a.normalize("NFKC"), salt, keylen, { N, r, p, maxmem: 64 * 1024 * 1024 })
const stored = ["scrypt", N, r, p, salt.toString("base64"), hash.toString("base64")].join("$")

const db = new DatabaseSync(file)
db.prepare("INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at").run("password_hash", JSON.stringify(stored), Date.now())
const { changes } = db.prepare("DELETE FROM sessions").run()
db.close()
console.log(`Password diganti. ${changes} sesi dikeluarkan.`)
