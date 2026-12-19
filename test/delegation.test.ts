import assert from "node:assert/strict"
import { test } from "node:test"

import { TERSE_FALLBACK, parseDelegation, stripDelegation, summaryPrompt, terseSection } from "../src/lib/delegation.ts"
import type { AgentDTO } from "../src/lib/types.ts"

const ag = (id: string, name: string, kind: AgentDTO["kind"] = "worker"): AgentDTO => ({
  id, name, role: "r", kind, skills: [], model: null, sprite: { hair: "", shirt: "", skin: "", desk: "" }, app: null, paused: false, access: "web", confirm: true, instructions: "", workdir: null, appTools: [], skillIds: [], hasSession: false,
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

test("terseSection: gaya caveman untuk laporan ke orchestrator, isi skill atau teks cadangan", () => {
  const withSkill = terseSection("Sakura", "# caveman\nRespond terse.").join("\n")
  assert.match(withSkill, /tugas ini dari Sakura/)
  assert.match(withSkill, /<skill name="caveman">\n# caveman\nRespond terse\.\n<\/skill>/)
  assert.match(withSkill, /Bahasa Indonesia/)
  const fallback = terseSection("Sakura", null).join("\n")
  assert.ok(fallback.includes(TERSE_FALLBACK))
  assert.ok(terseSection("Sakura", "x".repeat(20_000)).join("\n").length < 13_000, "isi dibatasi")
})

test("summaryPrompt meminta rangkuman bahasa biasa walau laporan ringkas", () => {
  assert.match(summaryPrompt([]), /tetap dalam Bahasa Indonesia biasa/)
})
