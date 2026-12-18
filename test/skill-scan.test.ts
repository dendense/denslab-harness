import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { test } from "node:test"

import { SKILL_MAX, parseSkill, readFoundSkill, scanSkills } from "../src/lib/server/skill-scan.ts"

test("parseSkill: frontmatter satu baris, multi-baris, dan tanpa frontmatter", () => {
  const a = parseSkill('---\nname: caveman\ndescription: "Terse voice"\n---\n# Isi\nbody')
  assert.deepEqual(a, { name: "caveman", description: "Terse voice", body: "# Isi\nbody" })
  const b = parseSkill("---\nname: x\ndescription: >-\n  baris satu\n  baris dua\nlicense: MIT\n---\nisi")
  assert.equal(b.description, "baris satu baris dua")
  assert.equal(parseSkill("# tanpa meta").body, "# tanpa meta")
})

test("scanSkills: semua sumber, symlink tidak dobel, folder synced/.trash dilewati", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "skills-home-"))
  const mk = (dir: string, name: string, extra = "") => {
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, "SKILL.md"), `---\nname: ${name}\ndescription: d-${name}\n---\nisi ${name}${extra}`)
  }
  mk(path.join(home, ".agents/skills/caveman"), "caveman")
  fs.mkdirSync(path.join(home, ".claude/skills"), { recursive: true })
  fs.symlinkSync(path.join(home, ".agents/skills/caveman"), path.join(home, ".claude/skills/caveman"))
  mk(path.join(home, ".claude/skills/humanizer"), "humanizer", "x".repeat(SKILL_MAX + 10))
  mk(path.join(home, ".codex/skills/no-ai-slop"), "no-ai-slop")
  mk(path.join(home, ".claude/plugins/marketplaces/m/skills/unslop"), "unslop")
  mk(path.join(home, ".claude/skills/synced/a/b"), "rahasia")
  mk(path.join(home, ".claude/plugins/marketplaces/.trash/skills/lama"), "lama")
  const s = scanSkills(home)
  assert.deepEqual(s.map((x) => `${x.source}:${x.name}`), ["claude-code:caveman", "claude-code:humanizer", "codex:no-ai-slop", "plugin:unslop"])
  const h = readFoundSkill(s[1].path, home)!
  assert.equal(h.truncated, true)
  assert.equal(h.content.length, SKILL_MAX)
  assert.equal(readFoundSkill(path.join(home, ".claude/skills/synced/a/b/SKILL.md"), home), null, "path di luar hasil scan ditolak")
  assert.equal(readFoundSkill("/etc/passwd", home), null)
  fs.rmSync(home, { recursive: true, force: true })
})
