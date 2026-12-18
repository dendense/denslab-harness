---
name: cli-anything-rin
description: Control Rin Studio (local AI image studio for the character Rin) through the cli-anything-rin commands, available to harness agents as rin_* tools. Use to look up generation rules, browse reference and archive images, refine prompts, write Instagram captions, start a paid generation and check its status.
---

# cli-anything-rin

Agent-native CLI for Rin Studio, in the style of [CLI-Anything](https://github.com/HKUDS/CLI-Anything).
Every command goes through Rin Studio's own HTTP API on `127.0.0.1`, so Rin's content rules
(allowed models, sizes, banned terms, reference roles) are enforced by the app, not by you.

In the harness each command is a tool named `rin_<command>` (spaces become `_`), e.g. `rin_refs_list`.
Only the tools ticked in Settings → Agents are available.

## Commands

| Tool | Cost | What it does |
| --- | --- | --- |
| `rin_health` | free | Is Rin Studio running? |
| `rin_rules` | free | Models, sizes, Instagram formats, ratings, categories, reference roles and dirs, `set_slug` pattern, cost per image |
| `rin_refs_dirs` | free | Reference and archive folders |
| `rin_refs_list` `{dir}` | free | Image paths in one folder |
| `rin_history_list` `{limit?, status?}` | free | Recent Playground generations |
| `rin_generation_status` `{id}` | free | Status and result paths of a Studio generation |
| `rin_queue_list` | free | Instagram posting queue (read only) |
| `rin_prompt_refine` `{request, rating, ig_format?, refs?}` | AI | Full Studio prompt from a short request |
| `rin_caption_write` `{paths, brief?}` | AI | Instagram caption in Rin's style |
| `rin_generate` `{rating, set_slug, prompt, …}` | **paid** | Start ONE Siray generation (about $0.09 per image) |

`refs` entries are paths from `rin_refs_list`, with a role for `rin_prompt_refine`:
`04_References/outfit/x.jpg:outfit` (roles: outfit, pose, background, style).

## Working rules

1. Start with `rin_rules` before writing a prompt; use only the listed models, formats, ratings and categories.
2. Draft with `rin_prompt_refine` first. Generate only when the user asked for an image.
3. `rin_generate` spends real money. One call = one image. The harness allows at most one paid
   call per task unless the owner raised the limit. Reuse the same `idempotency_key` when
   retrying the same request so it is not charged twice.
4. After `rin_generate`, poll `rin_generation_status` with the returned id until it is done,
   then report the result paths. Generation can take several minutes.
5. Posting to Instagram, deleting, uploading and editing the queue are not available. Tell the
   user to do those in Rin Studio itself.

## From a terminal

```bash
node clis/cli-anything-rin/rin.mjs --help
node clis/cli-anything-rin/rin.mjs --json refs list --dir 04_References/outfit
node clis/cli-anything-rin/rin.mjs describe --json   # catalog used by scripts/cli-bridge.mjs
```

Environment: `RIN_URL` (default `http://127.0.0.1:3000`), `ITSRIN_ROOT` or `RIN_RULES` for the rules file.
