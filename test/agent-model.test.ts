import assert from "node:assert/strict"
import test from "node:test"

import { agentModel } from "../src/lib/config.ts"

test("agent memakai model sendiri bila cocok dengan provider aktif", () => {
  const claude = { provider: "claude" as const, model: "haiku" }
  assert.deepEqual(agentModel("opus", claude), { id: "opus", own: true })
  assert.deepEqual(agentModel(null, claude), { id: "haiku", own: false })
  // Model Codex tersimpan tapi provider sekarang Claude: jatuh ke model bawaan.
  assert.deepEqual(agentModel("gpt-6.2-sol", claude), { id: "haiku", own: false })
  assert.deepEqual(agentModel("sonnet", { provider: "codex", model: "gpt-6-luna" }), { id: "gpt-6-luna", own: false })
})
