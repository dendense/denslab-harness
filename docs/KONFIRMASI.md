# Konfirmasi sebelum agent menulis (rancangan)

Ditulis 18 Des 2026. Menerapkan prinsip **P4** di CONCEPT.md: aksi berisiko diminta persetujuan Deny di
chat, agent menunggu. Status: **selesai 18 Des 2026** (commit `c3118cb`, `a872c8b`, `74cdea4`), aktif di layanan 4900. Kode dan Rin: *Selalu tanya*.

## Masalah sekarang

Agent berakses *Baca-tulis* langsung mengubah file:

- Claude: `--permission-mode acceptEdits` + `--permission-prompts none` → Write/Edit di folder kerja
  langsung jalan; semua yang perlu izin lain (di luar folder, file rahasia) otomatis ditolak.
- Codex: `approval_policy=never` + sandbox `workspace-write` → `apply_patch` dan perintah shell di
  folder kerja langsung jalan.

## Yang dikonfirmasi (lingkup)

| Aksi | Claude | Codex |
|---|---|---|
| Buat/ubah file (Write, Edit / `apply_patch`) | ✅ | ✅ (lihat uji coba) |
| Perintah shell yang mengubah/menghapus (`rm`, `mv`, `git commit`, …) | — (Claude tanpa shell) | ✅ pola sederhana |
| Baca file, cari web | tidak ditanya | tidak ditanya |
| Tool aplikasi (Rin, Desk) | tidak ditanya: sudah dibatasi `mcp-guard` (order/transaksi diblokir) | sama |

Di luar lingkup: akses di luar folder dan file rahasia **tetap ditolak otomatis**, tidak pernah
ditanyakan. Konfirmasi hanya untuk hal yang sekarang sudah boleh.

## Alur

```
agent mau Edit src/a.ts ─▶ CLI memanggil tool izin ─▶ confirm-mcp.mjs ─▶ POST loopback harness
                                                                          │ simpan approval (pending)
                                                                          │ SSE: kartu di chat + notifikasi
Deny klik Izinkan / Tolak ◀───────────────────────────────────────────────┘
        │
        └▶ harness menjawab long-poll ─▶ tool izin mengembalikan allow/deny ─▶ CLI lanjut
```

Ditolak = agent mendapat pesan "Pengguna menolak perubahan ini: <alasan opsional>" dan bisa menyesuaikan
diri (mis. menuliskan saran saja).

## Claude (jalur resmi)

- Argumen saat agent `write` dengan konfirmasi aktif:
  `--permission-mode default --permission-prompts host --permission-prompt-tool mcp__harness__approve`,
  plus server MCP kedua `harness` (stdio, `scripts/confirm-mcp.mjs`) di `--mcp-config`.
- Aturan statis tetap menang dan tidak pernah sampai ke tool izin: `--disallowedTools` file rahasia,
  `--allowedTools` web + tool aplikasi.
- **Pengaman penting:** dalam mode `default`, permintaan lain (mis. Read di luar folder) juga akan sampai
  ke tool izin. `confirm-mcp.mjs` hanya meneruskan **Write/Edit/MultiEdit/NotebookEdit dengan path di
  dalam folder kerja** ke Deny; selain itu langsung `deny` dengan pesan yang sama seperti sekarang.
  Jadi batas akses tidak melemah.
- Jawaban tool: teks JSON `{"behavior":"allow","updatedInput":<input asli>}` atau
  `{"behavior":"deny","message":"…"}`.
- Perlu dicek di uji coba (CLI 2.1.332): nama flag `--permission-prompt-tool` (tidak tampil di `--help`),
  format jawaban, dan batas waktu panggilan tool MCP (`MCP_TOOL_TIMEOUT`) agar tidak gagal sebelum Deny
  sempat menjawab.

## Codex (perlu uji coba dulu)

Codex `exec` tidak punya jalur "tanya host". Kandidat: hook `PreToolUse` (stabil di codex-cli 0.174)
yang **sinkron**: perintah hook (`scripts/confirm-hook.mjs`) menunggu jawaban harness, lalu mengembalikan
`{}` (izinkan) atau keputusan *deny*. File diubah lewat `apply_patch`, jadi matcher memakai nama itu dan path
dibaca dari header patch.

Risiko yang harus dibuktikan di uji coba sebelum dipakai:

1. Hook bisa dipasang lewat `-c` walau `--ignore-user-config` aktif, tanpa langkah "trust" manual.
2. Batas waktu hook cukup panjang (atau bisa diatur) untuk menunggu manusia.
3. `apply_patch` dan perintah shell benar-benar lewat `PreToolUse`.

**Cadangan bila gagal:** Codex + konfirmasi = agent berjalan dengan akses *Baca* saja dan menulis usulan
perubahan; panel menampilkan pesan jelas. (Opsi lebih berat untuk nanti: kerja di salinan folder, lalu
diff disetujui dan diterapkan harness.)

## Data dan API

```sql
CREATE TABLE approvals (
  id INTEGER PRIMARY KEY,
  task_id INTEGER NOT NULL,
  agent_id TEXT NOT NULL,
  tool TEXT NOT NULL,            -- Write | Edit | apply_patch | shell
  path TEXT,                     -- relatif ke folder kerja
  preview TEXT NOT NULL,         -- ringkasan diff, dipotong maks 4 KB
  status TEXT NOT NULL,          -- pending | allowed | denied | expired
  note TEXT,                     -- alasan tolak (opsional)
  created_at INTEGER NOT NULL,
  decided_at INTEGER
);
```

- **Dikerjakan berbeda (langkah 3):** bukan endpoint HTTP, melainkan socket Unix `data/confirm.sock` (izin 0600), supaya tidak bergantung port 4900/4901 dan tidak pernah terbuka ke jaringan. Token acak per run tetap wajib.
- ~~`POST /api/approvals/request` (internal):~~ hanya dari 127.0.0.1 dengan **token acak per run** yang
  diberikan lewat env ke `confirm-mcp.mjs`/hook. Menahan koneksi (long-poll) sampai diputuskan.
- `POST /api/approvals/[id]` (panel, sesi login + same-origin): `{decision: "allow"|"deny", note?}`.
- Event SSE baru `approval` (dibuat/diputuskan); snapshot memuat yang masih pending.
- Restart server: approval pending → `expired`; tugasnya sudah diulang otomatis oleh `recoverTasks`.

## Runner

- Batas waktu run 15 menit **dihentikan sementara** selama menunggu izin (dihitung ulang setelah dijawab).
- Batas tunggu izin: **30 menit**, lalu otomatis *deny* dengan pesan "tidak dijawab" (agent biasanya menutup
  tugas dengan menuliskan saran).
- Status agent "menunggu izin": sprite angkat tangan di kantor pixel, label di chat, badge di sidebar.
- Log run mencatat setiap permintaan dan keputusannya.

## UI

- **Kartu di chat** (di bawah pesan agent yang sedang berjalan): "Kode mau mengubah `src/a.ts`", pratinjau
  diff (Edit: baris lama/baru; Write: file baru atau menimpa + 20 baris pertama), tombol **Izinkan**,
  **Tolak** (dengan alasan opsional), dan **Izinkan semua untuk tugas ini**.
- Notifikasi browser + toast bila panel tidak sedang dilihat (pakai `notify.ts` yang sudah ada).
- Settings → Agents → Akses: pilihan **Konfirmasi tulis**: *Selalu tanya* / *Jangan tanya*.
- Semua teks baru masuk `i18n-en.ts`.

## Tes

- `confirm-mcp`: Write di dalam folder → diteruskan; di luar folder / file rahasia / tool lain → deny tanpa
  bertanya; jawaban allow/deny sesuai format; token salah ditolak.
- Endpoint: long-poll selesai saat diputuskan, kedaluwarsa setelah 30 menit, restart → expired.
- `claudeArgs`: mode konfirmasi memakai `default` + tool izin; tanpa konfirmasi tetap seperti sekarang.
- Uji nyata: Haiku di server uji 4901, agent write di folder sementara, sekali izinkan dan sekali tolak.

## Urutan kerja

1. ~~Spike Claude~~ dan 2. ~~spike Codex~~: selesai, lihat "Hasil spike".
3. ~~Tabel + socket + `confirm-mcp.mjs` + endpoint keputusan + tes~~ → `c3118cb`.
4. ~~Runner (jeda timeout, status menunggu) + argumen CLI + tes~~ → selesai; diuji nyata dengan Haiku di server uji (izinkan, tolak dengan alasan, izinkan semua). **Jangan build/restart layanan 4900 sebelum langkah 5**: agent Baca-tulis bawaannya *Selalu tanya*, dan tanpa kartu di panel permintaannya hanya bisa kedaluwarsa (tulis gagal).
5. ~~UI kartu, notifikasi, pengaturan per agent, i18n~~ → `74cdea4`; diuji di browser (kartu, tolak dengan alasan, saklar per agent).
6. ~~Build, restart layanan, README~~ → selesai.

Kantor pixel (19 Des 2026): agent yang menunggu izin mengangkat tangan kanan sambil melambai, layar monitornya oranye berkedip, dan tanda "!" muncul di atas kepalanya.

## Hasil spike (18 Des 2026, Claude Code 2.1.332, codex-cli 0.174, model Haiku / gpt-6-luna)

Skrip uji di scratchpad (tidak masuk repo): server MCP stdio 30 baris dengan satu tool `approve`, dan hook
Codex `PreToolUse` yang mencatat stdin lalu menjawab.

**Claude: lolos, dipakai penuh.**

| Uji | Hasil |
|---|---|
| `--permission-prompts host --permission-prompt-tool mcp__harness__approve` + mode `default` | Jalan. Flag tersembunyi di `--help` tapi berfungsi. |
| Input ke tool | `{tool_name, input, tool_use_id}`, mis. `Write` dengan `input.file_path` absolut dan `content` |
| Jawab `{"behavior":"allow","updatedInput":input}` sebagai teks | File dibuat |
| Jawab `{"behavior":"deny","message":…}` | File tidak dibuat; agent melapor ditolak dan tidak mencoba lagi; tercatat di `permission_denials` |
| Tool menunggu 150 detik sebelum menjawab | Agent tetap menunggu, lalu lanjut |
| `MCP_TOOL_TIMEOUT=20000`, jawaban 40 detik | Batas waktu dihormati; tool dianggap error, **file tidak dibuat (gagal-tertutup)**, agent mencoba memanggil lagi |
| Read file di luar folder kerja | **Ikut sampai ke tool izin**; jadi tool wajib menolak otomatis semua selain Write/Edit di dalam folder |

Konsekuensi: `MCP_TOOL_TIMEOUT` di env CLI diset 31 menit (di atas batas tunggu harness 30 menit), supaya
penolakan otomatis harness selalu datang lebih dulu dan tidak ada percobaan ulang.

**Codex: tidak dipakai; memakai cadangan (keputusan Deny no. 3).**

| Uji | Hasil |
|---|---|
| Hook lewat `-c hooks.PreToolUse=[…]` dengan `--ignore-user-config` | **Tidak jalan** tanpa trust (dilewati diam-diam) |
| Sama + `--dangerously-bypass-hook-trust` | Jalan; stdin berisi `tool_name` (`Bash`, `apply_patch`) dan `tool_input.command` |
| Tolak setelah menunggu 120 detik | Dihormati, file tidak dibuat |
| Hook `timeout=20`, jawaban 40 detik | **Gagal-terbuka: perintah tetap dijalankan dan file dibuat** |
| Cara Codex menulis file | Lewat shell (`printf … > halo.txt`), bukan `apply_patch` |

Alasan tidak dipakai: (1) gagal-terbuka saat hook kehabisan waktu atau error, (2) butuh flag
`--dangerously-bypass-hook-trust`, (3) Codex menulis lewat shell, jadi harness harus menebak perintah mana
yang menulis (`>`, `tee`, `python -c …`), dan tebakan itu bisa diakali. Jadi agent Codex dengan konfirmasi
aktif berjalan dengan akses **Baca** dan menuliskan usulan perubahan; panel menjelaskannya. Bisa ditinjau
lagi bila Codex menambah jalur persetujuan untuk `exec` yang gagal-tertutup.

## Keputusan Deny (18 Des 2026)

Semua usulan disetujui: (1) agent Baca-tulis yang sudah ada langsung *Selalu tanya*; (2) batas tunggu 30
menit lalu otomatis tolak; (3) Codex memakai cadangan "akses Baca saja" bila hook tidak andal; (4) tugas
dari orchestrator juga ditanya, dengan tombol "Izinkan semua untuk tugas ini".

## Pertanyaan yang dulu diajukan

1. **Bawaan untuk agent Baca-tulis yang sudah ada** (Kode, Rin): langsung *Selalu tanya*, atau tetap
   *Jangan tanya* dan dinyalakan sendiri per agent?
2. **Batas tunggu** 30 menit lalu otomatis tolak: oke, atau mau lebih lama/tanpa batas (tugas tertahan)?
3. **Codex**: bila hook tidak bisa diandalkan, terima cadangan "Codex + konfirmasi = akses Baca saja"?
4. **Tugas dari orchestrator** juga ditanya (bisa banyak kartu sekaligus), atau cukup tugas yang kamu
   kirim langsung?
