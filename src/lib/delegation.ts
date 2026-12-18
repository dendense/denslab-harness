// Delegasi orchestrator: format blok, parser, dan prompt rangkuman. Murni (tanpa node:*), dipakai server dan browser.
import type { AgentDTO, TaskDTO } from "@/lib/types"

export const MAX_DELEGATIONS = 4
const BLOCK = /<delegasi>\s*([\s\S]*?)\s*<\/delegasi>/i

export interface Delegation {
  agent: AgentDTO
  task: string
}

/** Buang blok delegasi (juga yang belum tertutup saat streaming) dari teks yang ditampilkan. */
export function stripDelegation(text: string) {
  return text.replace(/<delegasi>[\s\S]*?(<\/delegasi>|$)/gi, "").trim()
}

export function parseDelegation(text: string, agents: AgentDTO[]): { clean: string; items: Delegation[]; unknown: string[] } {
  const m = BLOCK.exec(text)
  if (!m) return { clean: text.trim(), items: [], unknown: [] }
  const clean = stripDelegation(text)
  let raw: unknown
  try {
    raw = JSON.parse(m[1].replace(/^```(?:json)?\s*|\s*```$/g, ""))
  } catch {
    return { clean, items: [], unknown: ["(blok delegasi bukan JSON yang valid)"] }
  }
  const list = Array.isArray(raw) ? raw : []
  const items: Delegation[] = []
  const unknown: string[] = []
  for (const it of list) {
    if (!it || typeof it !== "object") continue
    const o = it as Record<string, unknown>
    const name = String(o.agent ?? "").replace(/^@/, "").trim().toLowerCase()
    const task = String(o.tugas ?? o.task ?? "").trim()
    if (!name || !task) continue
    const agent = agents.find((a) => a.kind !== "orchestrator" && (a.name.toLowerCase() === name || a.id === name))
    if (!agent) {
      unknown.push(String(o.agent))
      continue
    }
    if (items.some((x) => x.agent.id === agent.id)) continue
    items.push({ agent, task: task.slice(0, 6000) })
    if (items.length >= MAX_DELEGATIONS) break
  }
  return { clean, items, unknown }
}

const ACCESS_TXT: Record<AgentDTO["access"], string> = { web: "hanya web", read: "baca file", write: "baca-tulis file" }

export function teamLines(agents: AgentDTO[], folder: (a: AgentDTO) => string) {
  return agents
    .filter((a) => a.kind !== "orchestrator")
    .map((a) => `- ${a.name} (${a.role}${a.paused ? ", sedang dijeda" : ""}) — keahlian: ${a.skills.join(", ") || "umum"}; akses: ${ACCESS_TXT[a.access]}${a.access !== "web" ? `; folder: ${folder(a)}` : ""}${a.app && a.appTools.length ? `; tool aplikasi ${a.app}: ${a.appTools.join(", ")}` : ""}`)
    .join("\n")
}

export function delegationRules(orchName: string) {
  return [
    "Membagi tugas:",
    "- Untuk pertanyaan ringan atau yang bisa kamu jawab sendiri dengan web, jawab langsung.",
    "- Bila pekerjaan butuh file proyek (hanya agent dengan akses folder itu yang bisa membuka/mengubahnya), keahlian khusus, atau bisa dikerjakan paralel, bagikan ke tim.",
    "- Caranya: tulis 1–2 kalimat rencana untuk pengguna, lalu akhiri jawabanmu dengan blok persis seperti ini:",
    "<delegasi>",
    '[{"agent": "Kode", "tugas": "…"}, {"agent": "Riset", "tugas": "…"}]',
    "</delegasi>",
    `- Maksimal ${MAX_DELEGATIONS} tugas, satu per agent, nama agent persis seperti daftar tim. Jangan menugaskan dirimu (${orchName}).`,
    "- Agent tidak melihat percakapan ini. Tulis setiap tugas lengkap dan berdiri sendiri: konteks, file/folder yang relevan, batasan, dan hasil yang diharapkan.",
    "- Setelah semua selesai kamu akan menerima hasil mereka untuk dirangkum ke pengguna.",
  ].join("\n")
}

export function summaryPrompt(kids: { task: TaskDTO; agentName: string; text: string }[], lang: "id" | "en" = "id") {
  const parts = kids.map(({ task, agentName, text }) => {
    const head = task.status === "done" ? "selesai" : `gagal: ${task.error ?? "tidak diketahui"}`
    const files = task.files.length ? `\nFile yang diubah: ${task.files.join(", ")}` : ""
    return `### ${agentName} — ${head}\nTugas: ${task.title}\n\n${text.slice(0, 6000) || "(tidak ada jawaban)"}${files}`
  })
  return [
    "Hasil kerja tim untuk permintaan pengguna tadi:",
    "",
    parts.join("\n\n"),
    "",
    "Rangkum untuk pengguna: apa yang sudah dikerjakan, file yang berubah, apa yang gagal, dan langkah berikutnya bila ada. Jangan membagi tugas lagi.",
    lang === "en"
      ? "Team reports may be very terse; your summary must still be in plain, complete English that is easy for the user to read."
      : "Laporan tim bisa ditulis sangat ringkas; rangkumanmu tetap dalam Bahasa Indonesia biasa yang utuh dan mudah dibaca pengguna.",
  ].join("\n")
}

/** Pengganti bila skill caveman tidak ada di pustaka maupun di Mac (mis. harness di VPS). */
export const TERSE_FALLBACK = [
  "Jawab dulu, alasan kemudian, lalu langkah berikutnya. Pola: [hal] [tindakan] [alasan]. [langkah].",
  "Buang basa-basi: tanpa salam, pembuka, rekap, penutup, atau kata pengisi.",
  "Semua fakta teknis tetap utuh: kode, perintah, path, angka, pesan error, nama file. Satu karakter salah bisa merusaknya.",
  "Jangan buang negasi atau syarat. Jelas lebih penting daripada pendek.",
  "Daftar pendek boleh; paragraf panjang tidak.",
].join("\n")

/**
 * Bagian system prompt untuk tugas dari orchestrator: laporannya dibaca orchestrator, bukan pengguna,
 * jadi ditulis ringkas gaya Caveman untuk menghemat token. `skill` = isi SKILL.md caveman bila tersedia.
 */
export function terseSection(orchName: string, skill?: string | null, lang: "id" | "en" = "id"): string[] {
  return [
    "",
    `Gaya laporan: tugas ini dari ${orchName}. Laporanmu dibaca ${orchName} untuk dirangkum, bukan langsung oleh pengguna.`,
    `Tulis laporan sangat ringkas memakai gaya Caveman di bawah, tetap dalam ${lang === "en" ? "bahasa Inggris" : "Bahasa Indonesia"}. Abaikan bagian skill tentang perintah /caveman, mode, atau persistensi: gaya ini hanya untuk laporan tugas ini.`,
    '<skill name="caveman">',
    (skill?.trim() || TERSE_FALLBACK).slice(0, 12_000),
    "</skill>",
  ]
}
