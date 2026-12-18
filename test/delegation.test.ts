import assert from "node:assert/strict"
import { test } from "node:test"

import { parseDelegation, stripDelegation } from "../src/lib/delegation.ts"
import type { AgentDTO } from "../src/lib/types.ts"

const ag = (id: string, name: string, kind: AgentDTO["kind"] = "worker"): AgentDTO => ({
  id, name, role: "r", kind, skills: [], model: null, sprite: { hair: "", shirt: "", skin: "", desk: "" }, app: null, paused: false, access: "web", workdir: null, appTools: [], skillIds: [], hasSession: false,
})
const team = [ag("orch", "Dens", "orchestrator"), ag("kode", "Kode"), ag("riset", "Riset"), ag("rin", "Rin")]

test("blok delegasi diurai dan dibuang dari teks", () => {
  const text = 'Aku bagi dua.\n\n<delegasi>\n[{"agent":"Kode","tugas":"perbaiki tombol"},{"agent":"@riset","tugas":"cari library"}]\n</delegasi>'
  const r = parseDelegation(text, team)
  assert.equal(r.clean, "Aku bagi dua.")
  assert.deepEqual(r.items.map((i) => [i.agent.id, i.task]), [["kode", "perbaiki tombol"], ["riset", "cari library"]])
})

test("orchestrator, nama asing dan duplikat tidak ikut", () => {
  const text = '<delegasi>```json\n[{"agent":"Dens","tugas":"x"},{"agent":"Budi","tugas":"y"},{"agent":"kode","tugas":"a"},{"agent":"Kode","tugas":"b"},{"agent":"Rin","tugas":""}]\n```</delegasi>'
  const r = parseDelegation(text, team)
  assert.deepEqual(r.items.map((i) => i.task), ["a"])
  assert.deepEqual(r.unknown, ["Dens", "Budi"])
})

test("tanpa blok atau JSON rusak", () => {
  assert.deepEqual(parseDelegation("halo", team).items, [])
  const r = parseDelegation("ok <delegasi>[{oops</delegasi>", team)
  assert.equal(r.items.length, 0)
  assert.equal(r.unknown.length, 1)
})

test("blok yang masih streaming disembunyikan", () => {
  assert.equal(stripDelegation('Rencana.\n<delegasi>\n[{"agent":"Ko'), "Rencana.")
})
