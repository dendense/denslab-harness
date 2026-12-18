# Denslab Harness

Dashboard tim agent AI lokal: orchestrator + agent (Claude Code CLI atau Codex CLI), kantor pixel yang menampilkan progres, todo, chat perintah, dan aplikasi web milikmu (opsional) di panel tengah.

Konsep lengkap: [docs/CONCEPT.md](docs/CONCEPT.md). Prototype awal: [prototype/index.html](prototype/index.html).

## Status: Tahap 7 (hidup terus di Mac)

- Chat ke orchestrator (Dens) atau `@nama` ke agent tertentu. Agent berjalan lewat Claude Code CLI / Codex CLI dengan akunmu sendiri; jawaban mengalir lewat SSE (`/api/events`).
- **Delegasi:** Dens menjawab sendiri pertanyaan ringan, atau membagikan pekerjaan ke anggota tim (maks 4 tugas), lalu merangkum hasil mereka.
- **Akses per agent** (Settings → Agents): *Web saja*, *Baca file*, atau *Baca-tulis* pada satu folder proyek. Batasnya:
  - Tidak bisa keluar dari folder itu. File rahasia (`.env*`, `*.pem`, `*.key`, `cookies*.json`, `credentials*.json`, dll.) selalu ditolak.
  - Claude tidak diberi shell. Codex diberi shell, tetapi di sandbox OS: tanpa internet, tanpa `/tmp`.
  - Folder harness sendiri tidak bisa dipilih.
  - Dua agent tidak menulis ke folder yang sama bersamaan.
  - Diuji dengan file penanda (lihat `src/lib/server/cli-args.ts`).
- **Limit akun:** sidebar kiri menampilkan sisa limit 5 jam & mingguan dari laporan CLI (Claude: `rate_limit_event`; Codex: file sesi `~/.codex/sessions`). Saat limit habis, tugas tetap antre dan otomatis jalan setelah reset.
- **Runs & logs:** setiap run menyimpan log mentah di `data/runs/<id>.log` (0600, maks ~200 KB, dihapus setelah 30 hari). Argumen panjang seperti system prompt dan konfigurasi MCP tidak ditulis. Klik baris di Settings → Runs & logs untuk melihat prompt, tool, file, dan log.
- **Notifikasi:** tugas yang selesai atau gagal dikabarkan lewat toast saat chat dilipat, atau notifikasi browser saat tab tidak aktif (izinkan di Settings). Jumlah tugas aktif tampil di judul tab.
- **Jalankan server aplikasi:** bila Rin Studio, Trading Desk, atau aplikasi lain mati, tab-nya menampilkan tombol **Jalankan server**. Perintahnya diatur di Settings → Aplikasi (folder + perintah, tanpa shell; hanya `bash`, `sh`, `node`, `npm`, `npx`, `pnpm`, `bun` atau path lengkap). Proses berjalan terlepas dari harness, log di `data/logs/app-<id>.log`.
- **Pustaka skill:** Settings → Skills & MCP. Tambah skill sendiri (markdown) atau impor `SKILL.md` dari `~/.claude/skills`, `~/.agents/skills`, `~/.codex/skills`, dan plugin Claude Code. Isinya disisipkan ke system prompt agent yang dicentang (Claude maupun Codex), maks 40 ribu karakter per skill dan 80 ribu per agent.
- **Laporan tim ringkas:** tugas yang dibagikan orchestrator dijawab gaya Caveman (isi skill `caveman` dari pustaka atau `~/.claude/skills`, atau teks bawaan) karena laporannya dibaca orchestrator, bukan pengguna. Rangkuman akhir tetap bahasa biasa. Saklar di Settings → Settings → Laporan tim.
- **Tool aplikasi (MCP):** aplikasi bisa punya server MCP (`mcp` di pengaturan aplikasi). Agent yang terhubung hanya memakai tool yang dicentang di Settings → Agents, selalu lewat `scripts/mcp-guard.mjs`:
  - Tool berbau order, eksekusi, atau transfer selalu diblokir.
  - `guards` bisa memaksa atau membatasi argumen.
  - Contoh: Trader memakai 13 tool analisa Trading Desk (chart, OB/FVG lewat `draw`, plan SL/TP). `propose_order` diblokir, plan selalu `auto: false`, dan `update_plan` tidak bisa mengaktifkan ulang plan.
- File yang diubah agent tampil di bawah jawabannya. Belum ada pemeriksaan diff atau undo dari harness, jadi pakai git di folder proyek.
- Todo ada di popup (tombol Todo, atau tekan `t`). Aplikasi web bersifat opsional (Settings → Aplikasi).
- **Layanan latar (Mac):** `npm run build` lalu `scripts/service.sh install` memasang LaunchAgent `id.denslab.harness` (jalan saat login, hidup lagi bila crash, log di `data/logs/server.log`). Perintah lain: `status`, `logs`, `restart`, `uninstall`, `plist` (lihat isi tanpa memasang). Hentikan `npm run dev` dulu karena portnya sama (4900). Untuk mengembangkan harness: `scripts/service.sh uninstall`, kerjakan dengan `npm run dev`, lalu `npm run build && scripts/service.sh install` lagi. Saat berhenti, server memaksa keluar setelah 5 detik (koneksi SSE dashboard tidak pernah tutup sendiri), lalu launchd menyalakannya lagi.
- **Tahan tidur saat ada tugas:** selama ada tugas berjalan, harness menyalakan `caffeinate -i -s -w <pid>`; setelah antrean kosong Mac boleh tidur lagi. Bisa dimatikan di Settings → Server. Menutup lid tetap membuat Mac tidur (kecuali mode clamshell).
- **Pulih:** tugas antre tetap antre saat server dimulai ulang; tugas yang sedang berjalan diulang otomatis (maks 2 kali) dengan catatan agar agent memeriksa pekerjaan setengah jadi. Setelah Mac bangun, antrean dan penunggu limit dicek lagi dan chat mendapat kabar bila ada tugas.
- Belum ada: konfirmasi sebelum agent menulis; mode VPS (Tahap 8–9).

## Menjalankan

```bash
npm install
npm run dev        # http://127.0.0.1:4900
```

Buka `http://127.0.0.1:4900`, ikuti wizard, lalu masuk.

Produksi lokal:

```bash
npm run build && npm start
```

Server hanya mendengarkan 127.0.0.1. Untuk VPS, akses lewat `tailscale serve` (lihat konsep §6).

## Perintah lain

| Perintah | Fungsi |
| --- | --- |
| `npm run reset-password` | Ganti password panel dari terminal, semua sesi dikeluarkan |
| `npm test` | Tes unit (node:test) |
| `npm run lint` / `npm run typecheck` | Pemeriksaan kode |

## Data

Database ada di `data/harness.db` (folder 0700, file 0600) dan tidak masuk git. Pindahkan dengan `HARNESS_DATA_DIR`.

## Pintasan

`⌘K` palet perintah · `t` todo · `⌘B` sidebar kiri · `⌘J` sidebar kanan · `⌘.` mode fokus · `/` tulis perintah · `?` daftar pintasan
