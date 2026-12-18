# Tahap 8 — Memory agent, progres ke Obsidian, lalu VPS

Ditulis 18 Des 2026 saat limit 5 jam tinggal 5% (reset 22.20 WIB). Dokumen ini cukup untuk
mulai coding tanpa riset ulang. Urutan: **8a → 8b → 8c**. 8c (VPS) menunggu jawaban Deny.

Prinsip hemat token untuk semua bagian:

- **Tanpa panggilan AI tambahan.** Memory ditulis dari jawaban yang memang sudah dibuat agent,
  progres Obsidian disusun harness dari data tugas.
- **Anggaran tetap.** Memory yang disuntik ke prompt dibatasi jumlah dan karakternya.
- **Prefix stabil.** Blok yang berubah-ubah (memory) ditaruh di akhir system prompt supaya
  bagian awal tetap kena cache prompt CLI.

## 8a. Memory per agent

**Status: selesai 18 Des 2026** (commit `1f6e11f`, `e9dae5c`, `1b364ff`). Catatan pelaksanaan:
FTS5 tersedia di Node 24, tetapi pencarian memakai skor kata kunci di JS (`src/lib/memory.ts`) karena
maks 60 baris per agent; tidak perlu tabel FTS beserta trigger sinkronnya. Uji nyata satu tugas Haiku
di server uji 4901 **belum** dilakukan (server uji tidak diizinkan dijalankan saat run terjadwal); coba
manual: kirim tugas kecil ke agent ber-model Haiku, lalu cek tombol Memory dan log run (`Memory: n baris`).

**Tujuan:** agent mengingat fakta, preferensi Deny, dan pelajaran dari tugas sebelumnya, tanpa
membaca ulang seluruh riwayat.

### Data (`src/lib/server/db.ts`, migrasi baru)

```sql
CREATE TABLE IF NOT EXISTS memories (
  id INTEGER PRIMARY KEY,
  agent_id TEXT NOT NULL,          -- 'team' = dibagi ke semua agent
  kind TEXT NOT NULL,              -- fact | pref | lesson
  text TEXT NOT NULL,              -- ≤ 240 karakter, satu hal saja
  norm TEXT NOT NULL,              -- huruf kecil, tanpa tanda baca: untuk dedup
  pinned INTEGER NOT NULL DEFAULT 0,
  uses INTEGER NOT NULL DEFAULT 0, -- berapa kali disuntik
  task_id INTEGER,                 -- asal
  created_at INTEGER NOT NULL,
  last_used INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS memories_dedup ON memories(agent_id, norm);
CREATE VIRTUAL TABLE IF NOT EXISTS memories_fts USING fts5(text, content='memories', content_rowid='id');
```

Cek dulu bahwa `node:sqlite` di Node 24 punya FTS5. Kalau tidak, pakai skor kata kunci di JS
(maks 60 baris per agent, murah).

### Menulis (gratis, tanpa panggilan AI)

- System prompt agent mendapat aturan pendek: di akhir jawaban **boleh** menambah blok
  `<memory>` berisi maks 3 baris `fact|pref|lesson: …`, hanya untuk hal yang akan berguna di
  tugas lain. Contoh: `pref: Deny mau laporan bahasa Indonesia tanpa basa-basi`.
- `runner.ts` mengambil blok itu dari jawaban akhir, **membuangnya dari teks yang tampil**,
  memotong tiap baris ke 240 karakter, lalu `INSERT … ON CONFLICT(agent_id, norm) DO UPDATE`.
- Orchestrator boleh menulis `team:` untuk memory bersama.
- Batas 60 memory per agent: bila lewat, hapus yang tidak di-pin dengan skor terendah
  (`uses`, umur).
- Jangan simpan rahasia: tolak baris yang cocok pola kunci/token/password (pakai pola
  `SECRET_GLOBS` dan regex sederhana untuk `sk-…`, `ghp_…`, dll.).

### Membaca (anggaran tetap)

- Sebelum run: ambil memory agent + `team`, beri skor = cocok kata kunci dengan prompt tugas
  (FTS5 `bm25`) + bonus pin + sedikit bonus baru dipakai. Ambil **maks 6 baris / 900 karakter**.
- Suntik sebagai blok terakhir system prompt: `## Yang kamu ingat` + daftar. Naikkan `uses` dan
  `last_used`.
- Tugas yang dibagikan orchestrator (laporan Caveman) tetap dapat memory, dengan anggaran sama.

### UI

- Settings → Agents: tombol **Memory** per agent membuka daftar (teks, jenis, pin, hapus,
  tambah manual). Saklar global **Memory agent** di tab Settings (bawaan: aktif).
- Teks baru masuk `i18n-en.ts` (tes i18n akan menagih).

### Tes

Parser blok `<memory>` (format salah, lebih dari 3 baris, rahasia ditolak), dedup, batas 60,
pemilihan sesuai anggaran, blok tidak tampil di chat.

## 8b. Progres ke Obsidian

**Status: selesai 18 Des 2026** (commit `1890e8d`, `980a9d9`). Diuji ujung-ke-ujung di server uji 4901
dengan vault sementara dan dua tugas Haiku: log harian ditambah setelah debounce 30 detik, catatan proyek
hanya berubah di antara penanda, teks manual di bawah penanda utuh. Uji yang sama juga membuktikan 8a:
blok `<memory>` hilang dari chat, memory tersimpan, lalu disuntik di tugas berikutnya (`Memory 1 baris`).
Vault asli belum diaktifkan: Deny menyalakannya sendiri di Settings → Server (vault `~/Documents/AI/vault`,
folder `10-Proyek`), lalu klik **Tulis sekarang**. Nama repo di frontmatter diambil dari `git remote`.

**Vault:** `~/Documents/AI/vault`. Struktur PARA: `00-Inbox`, `10-Proyek`, `20-Pengetahuan`,
`30-Referensi`, `90-Arsip`. Catatan proyek memakai frontmatter `tags`, `status`, `repo`,
`diperbarui` (contoh: `10-Proyek/denslab-trading.md`).

Ditulis harness sendiri dari data tugas (**0 token**):

1. **Catatan proyek** `10-Proyek/denslab-harness.md`: frontmatter dengan gaya yang sama, lalu
   bagian yang dikelola harness di antara `<!-- harness:start -->` dan `<!-- harness:end -->`.
   Isinya: agent dan modelnya, run hari ini/minggu ini, sisa limit, 10 tugas terakhir. Teks di
   luar penanda tidak pernah diubah.
2. **Log harian** `10-Proyek/denslab-harness/log/YYYY-MM-DD.md`: satu baris per tugas selesai
   atau gagal, berisi jam, agent, judul, status, token, file yang diubah, dan baris pertama
   jawaban (≤ 160 karakter). Hanya ditambah di akhir file.

Aturan aman:

- Tulis hanya di dalam folder vault yang dipilih (`checkWorkdir` + harus ada `.obsidian/`).
  Tulis atomik (file sementara lalu `rename`).
- Ditunda dan dikumpulkan (debounce 30 detik), supaya Obsidian Sync/iCloud tidak ribut.
- Konfigurasi `obsidian: { enabled, vault, folder }` di `config.ts`. Settings → Server
  mendapat path vault, saklar, dan tombol **Tulis sekarang**.
- Tes: penanda dipertahankan, teks Deny di luar penanda utuh, path di luar vault ditolak.

Opsional nanti (butuh token, jadi mati bawaan): agent menulis ringkasan pelajaran mingguan ke
`20-Pengetahuan/`.

## 8c. VPS (Tahap 8 lama di CONCEPT.md §6.2–6.3)

**Keputusan Deny 18 Des 2026: tetap di Mac dulu (LaunchAgent), 8c ditunda.** Rekomendasi bila nanti
dibuka lagi: Vultr Singapura 2 vCPU / 4 GB, Ubuntu 24.04, akses hanya lewat Tailscale; Rin Studio &
Trading Desk tetap di Mac lewat `harness-node`; login Claude di VPS pakai `claude setup-token`
(cek dulu di dokumentasi resmi apakah mode `-p` tetap memakai kuota langganan). Cek harga ulang saat itu.

Catatan awal: menunggu **pertanyaan terbuka #6**: VPS mana, sudah ada Tailscale atau belum, dan apakah
Rin Studio/Trading Desk tetap di Mac (lewat harness-node) atau ikut pindah. Jangan mulai
sebelum Deny menjawab.

## Urutan kerja setelah limit reset

Tiap langkah kecil dan bisa di-commit sendiri, supaya aman bila limit habis di tengah:

1. 8a data + parser + tes (tanpa UI) → commit.
2. 8a suntik ke prompt + buang blok dari chat; uji satu tugas Haiku di server uji → commit.
3. 8a UI Memory + i18n → commit.
4. 8b penulis Obsidian + tes → commit.
5. 8b UI Settings → Server, uji ke folder vault sementara dulu, baru vault asli → commit.
6. Build, `scripts/service.sh restart`, perbarui README dan memory proyek.

Uji nyata selalu dengan Haiku dan prompt kecil, pakai server uji di port 4901 dengan
`HARNESS_DATA_DIR` sementara.
