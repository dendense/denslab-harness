// Konfigurasi harness yang boleh dibaca klien. Password TIDAK pernah ada di sini.
import { z } from "zod"

export const PROVIDERS = {
  claude: {
    label: "Claude",
    cli: "Claude Code CLI",
    bin: "claude",
    color: "#d97757",
    letter: "C",
    models: [
      { id: "opus", name: "Opus", note: "Paling kuat untuk orchestrator dan kode" },
      { id: "sonnet", name: "Sonnet", note: "Seimbang, hemat limit" },
      { id: "haiku", name: "Haiku", note: "Cepat untuk tugas ringan" },
    ],
  },
  codex: {
    label: "ChatGPT",
    cli: "Codex CLI",
    bin: "codex",
    color: "#10a37f",
    letter: "G",
    models: [
      { id: "gpt-6.2-sol", name: "GPT-6.2 Sol", note: "Paling kuat" },
      { id: "gpt-6.2-astra", name: "GPT-6.2 Astra", note: "Seimbang" },
      { id: "gpt-6-luna", name: "GPT-6 Luna", note: "Cepat dan hemat" },
    ],
  },
} as const

export type ProviderId = keyof typeof PROVIDERS

/** Model yang dipakai agent: model miliknya bila cocok dengan provider aktif, selain itu model bawaan. */
export function agentModel(own: string | null | undefined, cfg: { provider: ProviderId; model: string }): { id: string; own: boolean } {
  const ok = Boolean(own) && PROVIDERS[cfg.provider].models.some((m) => m.id === own)
  return ok ? { id: own as string, own: true } : { id: cfg.model, own: false }
}
export const modelName = (provider: ProviderId, id: string) => PROVIDERS[provider].models.find((m) => m.id === id)?.name ?? id

export const MODES = {
  mac: { label: "Mac", sub: "launchd", note: "LaunchAgent: jalan saat login, hidup lagi bila crash, menahan Mac tetap bangun selama ada tugas.", unit: "id.denslab.harness", cmd: "scripts/service.sh install" },
  vps: { label: "VPS", sub: "systemd", note: "Jalan 24 jam di server. Aplikasi yang ada di Mac tetap di Mac, dijangkau lewat harness-node.", unit: "denslab-harness.service", cmd: "sudo scripts/service.sh install" },
  manual: { label: "Manual", sub: "npm start", note: "Untuk coba-coba. Mati saat terminal ditutup atau Mac tidur.", unit: "npm start", cmd: "npm start" },
} as const

export type ModeId = keyof typeof MODES

const httpUrl = z
  .string()
  .trim()
  .url()
  // zod 4 tetap menjalankan refine walau .url() gagal, jadi URL rusak harus ditangkap di sini.
  .refine((u) => {
    try {
      return /^https?:$/.test(new URL(u).protocol)
    } catch {
      return false
    }
  }, "Hanya http atau https")

export const configSchema = z
  .object({
    provider: z.enum(["claude", "codex"]),
    model: z.string().min(1).max(40),
    orch: z.string().trim().min(1).max(24),
    parallel: z.number().int().min(1).max(5),
    autolock: z.number().int().refine((m) => [0, 5, 15, 30, 60].includes(m)),
    mode: z.enum(["mac", "vps", "manual"]),
    keepAwake: z.boolean(),
    /** Tugas dari orchestrator dijawab ringkas gaya Caveman (hemat token); rangkuman untuk pengguna tetap biasa. */
    terseReports: z.boolean(),
    /** Memory per agent (Tahap 8a): agent mengingat fakta/preferensi/pelajaran antartugas. */
    memory: z.boolean().default(true),
    /** Progres ke vault Obsidian (Tahap 8b): catatan proyek + log harian, ditulis harness tanpa token. */
    obsidian: z
      .object({
        enabled: z.boolean(),
        vault: z.string().trim().max(400),
        folder: z.string().trim().max(120).regex(/^(?!\.)/, "Folder catatan harus di dalam vault."),
      })
      .default({ enabled: false, vault: "", folder: "10-Proyek" }),
    /** Bahasa panel dan jawaban agent. */
    lang: z.enum(["id", "en"]),
    tailnet: z.string().trim().max(120),
    role: z.enum(["primary", "standby"]),
  })
  .refine((c) => PROVIDERS[c.provider].models.some((m) => m.id === c.model), { message: "Model tidak cocok dengan provider", path: ["model"] })

export type HarnessConfig = z.infer<typeof configSchema>

export const DEFAULT_CONFIG: HarnessConfig = {
  provider: "claude",
  model: "opus",
  orch: "Dens",
  parallel: 3,
  autolock: 30,
  mode: "mac",
  keepAwake: true,
  terseReports: true,
  memory: true,
  obsidian: { enabled: false, vault: "", folder: "10-Proyek" },
  lang: "id",
  tailnet: "",
  role: "primary",
}

export const PASSWORD_MIN = 10

/* ---------- aplikasi web yang dibuka di panel tengah ----------
 * Opsional dan tidak ditanyakan saat instalasi: setiap pengguna menambahkan aplikasi web miliknya sendiri
 * (di Mac atau di VPS) lewat Settings → Aplikasi. */
const scalar = z.union([z.string().max(200), z.number(), z.boolean()])
export const mcpSchema = z.object({
  /** "node" atau path lengkap ke file yang bisa dijalankan. */
  command: z.string().min(1).max(400).refine((c) => c === "node" || c.startsWith("/"), "Perintah MCP harus \"node\" atau path lengkap"),
  args: z.array(z.string().max(400)).max(10).default([]),
  env: z.record(z.string().regex(/^[A-Z_][A-Z0-9_]*$/), z.string().max(400)).default({}),
  /** Penjaga per tool: force = argumen dipaksa; only = nilai yang diizinkan. */
  guards: z
    .record(
      z.string().max(64),
      z.object({ force: z.record(z.string().max(64), scalar).optional(), only: z.record(z.string().max(64), z.array(scalar).max(20)).optional() }),
    )
    .default({}),
})
export type AppMcp = z.infer<typeof mcpSchema>

/** Perintah yang diizinkan untuk menyalakan aplikasi (tanpa shell: argumen dikirim apa adanya). */
export const START_COMMANDS = ["bash", "sh", "node", "npm", "npx", "pnpm", "bun"]

export const startSchema = z.object({
  command: z
    .string()
    .trim()
    .min(1)
    .max(300)
    .refine((c) => START_COMMANDS.includes(c) || c.startsWith("/"), `Perintah harus salah satu dari ${START_COMMANDS.join(", ")} atau path lengkap`),
  args: z.array(z.string().max(300)).max(12).default([]),
  /** Folder aplikasi, boleh diawali ~ */
  cwd: z.string().trim().min(1).max(400),
})
export type AppStart = z.infer<typeof startSchema>

/** "bash scripts/dev-local.sh 3000" → ["bash","scripts/dev-local.sh","3000"]; tanda kutip ' dan " didukung. */
export function splitCommand(input: string): string[] | null {
  const out: string[] = []
  let cur = ""
  let quote: string | null = null
  let has = false
  for (const ch of input.trim()) {
    if (quote) {
      if (ch === quote) quote = null
      else cur += ch
    } else if (ch === "'" || ch === '"') {
      quote = ch
      has = true
    } else if (/\s/.test(ch)) {
      if (has || cur) out.push(cur)
      cur = ""
      has = false
    } else {
      cur += ch
      has = true
    }
  }
  if (quote) return null
  if (has || cur) out.push(cur)
  return out
}

export const joinCommand = (parts: string[]) => parts.map((p) => (p === "" || /[\s'"]/.test(p) ? JSON.stringify(p) : p)).join(" ")

export const appSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,32}$/),
  name: z.string().trim().min(1).max(32),
  url: httpUrl,
  /** Perintah untuk menyalakannya, ditampilkan saat aplikasi mati. */
  hint: z.string().max(400).default(""),
  /** Server MCP aplikasi (opsional): tool yang bisa dipakai agent, selalu lewat scripts/mcp-guard.mjs. */
  mcp: mcpSchema.optional(),
  /** Cara harness menyalakan aplikasi saat mati (tombol "Jalankan server"). */
  start: startSchema.optional(),
  /** Cara mematikan (tombol "Matikan server"), mis. `bash scripts/launchagent.sh uninstall` untuk layanan launchd.
   * Kosong = harness menghentikan proses yang mendengarkan di port loopback aplikasi. */
  stop: startSchema.optional(),
})
export type HarnessApp = z.infer<typeof appSchema>
export const appsSchema = z.array(appSchema).max(12)

export function appId(name: string, taken: string[]) {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "app"
  let id = base
  for (let i = 2; taken.includes(id); i++) id = `${base}-${i}`
  return id
}
