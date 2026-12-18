# Tahap 6: usage limit, runs/logs, notifikasi

Status: **selesai 2026-12-18** (potongan 1–4).
Kerjakan potongan berurutan; setiap potongan berdiri sendiri (tes + lint + build), jadi aman berhenti di antaranya.
Tahap 4 (kantor dari event nyata) dan 5 (Rin/Desk iframe + tool MCP Trader) sudah tercakup di Tahap 2–3.

## Temuan (sudah dicek, belum dipakai)

- **Claude Code CLI** mengirim `rate_limit_event` di stream-json (string di binary 2.1.332: `rateLimitType`
  `five_hour` / `seven_day` / `seven_day_opus`, `resetsAt`, `overageStatus`). Bentuk persis event belum dilihat:
  jalankan satu run haiku kecil dan cetak baris yang `type === "rate_limit_event"` sebelum menulis parser.
- **Codex CLI** menulis `rate_limits` di `~/.codex/sessions/**/*.jsonl`:
  `{"primary":{"used_percent":0.0,"window_minutes":43200,"resets_at":<unix>},"secondary":null,...}`.
  Cek juga apakah `codex exec --json` ikut mengirimnya (mis. di `turn.completed`); bila tidak, baca file sesi terbaru.

## Potongan

1. ✅ **Limit akun** (selesai: `src/lib/limits.ts`, `src/lib/server/codex-session.ts`, `test/limits.test.ts`, kartu di `left-sidebar.tsx`; `pump()` menahan antrean sampai reset)
   - `runner.ts`: tangkap `rate_limit_event` (Claude) dan `rate_limits` (Codex) → `setSetting("limits", {provider, windows:[{type, usedPct|null, resetsAt}], at})`.
   - `types.ts`: `LimitsDTO`; ikut di `Snapshot` dan event SSE `limits`.
   - `left-sidebar.tsx` kartu usage: bar per jendela (5 jam, mingguan), teks "reset 3j 25m", warna kuning ≥75%, merah ≥90%.
     Bila CLI hanya memberi status (allowed/warning/rejected) tanpa persen, tampilkan statusnya saja, jangan mengarang angka.
   - Antrean: bila status `rejected`/limit habis, `pump()` menahan tugas baru dan menampilkan "menunggu reset HH:MM".
   - Tes: parser event (fixture JSON) di `test/limits.test.ts`.
2. ✅ **Runs & logs** (selesai: `src/lib/server/run-log.ts`, `GET /api/tasks/[id]/log`, panel detail + filter di tab Runs; `test/run-log.test.ts`)
   - Simpan log mentah per run (stderr + event ringkas, maks ~200 KB) di `data/runs/<taskId>.log` (0600).
   - Tab Runs: klik baris → panel detail (prompt, aktivitas/tool, file yang diubah, token, error, log). Filter agent/status.
   - Hapus log > 30 hari saat boot.
3. ✅ **Notifikasi** (selesai: `src/lib/client/notify.ts`, `onTaskEnd` di harness-store, toast saat chat dilipat, notifikasi browser saat tab tidak aktif, `(N)` di judul tab, tombol izin di Settings)
   - Toast saat tugas selesai/gagal bila sidebar kanan dilipat atau tab panel tengah bukan Kantor.
   - Notifikasi browser (Notification API, izin diminta lewat tombol, bukan otomatis) saat tab tidak fokus.
   - Badge jumlah tugas aktif di judul tab (`(2) Denslab Harness`).
4. ✅ **Tutup tahap**: README status, CONCEPT §8 tandai 1–6 selesai, memori proyek.

## Setelah Tahap 6

Tahap 7 (LaunchAgent + tahan tidur) lalu 8–9 (VPS). Pertanyaan terbuka #6–#8 di CONCEPT.md perlu dijawab dulu.
