import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { test } from "node:test"

import { checkWorkdir } from "../src/lib/server/workdir.ts"

const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "wd-")))
for (const d of ["Documents/proj/sub", "Documents/harness/data", ".ssh/x", "Library/Thing"]) fs.mkdirSync(path.join(home, d), { recursive: true })
fs.writeFileSync(path.join(home, "Documents/file.txt"), "x")
fs.symlinkSync(path.join(home, ".ssh"), path.join(home, "Documents/link"))
const opts = { home, protect: [path.join(home, "Documents/harness")] }

test("folder proyek valid", () => {
  const r = checkWorkdir(path.join(home, "Documents/proj"), opts)
  assert.deepEqual(r, { ok: true, path: path.join(home, "Documents/proj") })
})

test("folder ditolak", () => {
  const bad = (p: string) => assert.equal(checkWorkdir(p, opts).ok, false, p)
  bad("")
  bad("Documents/proj") // relatif
  bad(home)
  bad(path.join(home, "Documents"))
  bad(path.join(home, "Documents/file.txt"))
  bad(path.join(home, "Documents/nope"))
  bad(path.join(home, ".ssh/x"))
  bad(path.join(home, "Documents/link")) // symlink ke folder tersembunyi
  bad(path.join(home, "Library/Thing"))
  bad(path.join(home, "Documents/harness"))
  bad(path.join(home, "Documents/harness/data"))
  bad(os.tmpdir()) // di luar home
})

test("folder induk harness juga ditolak", () => {
  assert.equal(checkWorkdir(path.join(home, "Documents/proj"), { home, protect: [path.join(home, "Documents/proj/sub")] }).ok, false)
})
