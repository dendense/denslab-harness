<div align="center">

# 🏢 Denslab Harness

**Kantor pixel untuk tim agent AI-mu.**
Orchestrator membagi tugas, agent Claude Code / Codex mengerjakannya di Mac-mu sendiri, dan kamu melihat semuanya dari satu dashboard.

[![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)](https://nextjs.org)
[![React](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Node](https://img.shields.io/badge/Node-24-5fa04e?logo=nodedotjs&logoColor=white)](https://nodejs.org)
[![SQLite](https://img.shields.io/badge/node%3Asqlite-local-003b57?logo=sqlite&logoColor=white)](https://nodejs.org/api/sqlite.html)
[![macOS](https://img.shields.io/badge/macOS-launchd-111111?logo=apple&logoColor=white)](#-layanan-latar-mac)
[![Tests](https://img.shields.io/badge/tests-55%20passing-2ea44f)](#-perintah)

**🇮🇩 Bahasa Indonesia** · [🇬🇧 English](README.en.md)

<img src="docs/screenshots/dashboard-id.png" alt="Dashboard Denslab Harness: kantor pixel, daftar agent, dan chat tim" width="100%">

</div>

---

## Daftar isi

- [✨ Fitur](#-fitur)
- [📸 Tangkapan layar](#-tangkapan-layar)
- [🧭 Cara kerja](#-cara-kerja)
- [🚀 Mulai cepat](#-mulai-cepat)
- [🍎 Layanan latar (Mac)](#-layanan-latar-mac)
- [🔐 Keamanan & batas akses](#-keamanan--batas-akses)
- [🛠 Perintah](#-perintah)
- [⌨️ Pintasan](#️-pintasan)
- [🗺 Status & rencana](#-status--rencana)

## ✨ Fitur

| | |
| --- | --- |
| 🧑‍💼 **Orchestrator + tim** | Chat ke orchestrator (Dens) atau `@nama` langsung ke agent. Dens menjawab sendiri pertanyaan ringan, atau membagi pekerjaan ke tim (maks 4 tugas), lalu merangkum hasilnya. |
| 🤖 **Claude Code & Codex** | Agent berjalan lewat CLI dengan akun AI-mu sendiri, tanpa API key. Jawaban mengalir lewat SSE. |
| 🧠 **Model per agent** | Setiap agent bisa punya model sendiri, mis. orchestrator Opus untuk menyusun konsep dan membagi tugas, Kode Sonnet, sisanya ikut model bawaan. Atur di **Settings → Agents**. |
| 📝 **Memory per agent** | Agent mengingat fakta, preferensimu, dan pelajaran antartugas tanpa panggilan AI tambahan (maks 6 baris per tugas). Lihat, pin, hapus, atau tambah lewat tombol **Memory** di **Settings → Agents**. |
| 📓 **Progres ke Obsidian** | Harness menulis catatan proyek dan log harian ke vault Obsidian dari data tugas, tanpa token. Teksmu di luar penanda harness tidak diubah. Atur di **Settings → Server**. |
| ✋ **Tanya dulu sebelum menulis** | Agent Baca-tulis meminta izin sebelum mengubah file: kartu di chat menampilkan perubahannya dengan tombol **Izinkan**, **Tolak** (plus alasan), atau **Izinkan semua di tugas ini**. Atur per agent di **Settings → Agents → Akses & folder**. |
| 📝 **Instruksi tambahan per agent** | Teks bebas (maks 1000 karakter) yang masuk ke system prompt satu agent, mis. "jawab ringkas, hasilnya saja" untuk menghemat token. Atur di **Settings → Agents → Akses & folder**. |
| 🌐 **Panel Browser** | Hasil kerja agent dibuka langsung di panel tengah: klik alamat `localhost` di chat, atau ikon mata pada file HTML/gambar/PDF yang dibuat agent untuk pratinjau. Agent tidak lagi menulis ulang isi file di chat, cukup path atau URL-nya. |
| 🕹 **Kantor pixel** | Setiap agent punya meja; status, gelembung kerja, dan antrean tampil langsung di kanvas. |
| 🌐 **EN / ID** | Satu saklar di **Settings** mengganti bahasa panel, pesan server, dan bahasa jawaban agent. Langsung berlaku. |
| 📊 **Limit akun** | Sisa limit 5 jam & mingguan dari laporan CLI. Saat habis, tugas tetap antre dan jalan otomatis setelah reset. |
| 🧩 **Pustaka skill** | Tulis skill sendiri atau impor `SKILL.md` dari `~/.claude/skills`, `~/.agents/skills`, `~/.codex/skills`, dan plugin Claude Code. |
| 🪨 **Laporan tim ringkas** | Laporan antar-agent ditulis gaya Caveman untuk menghemat token; rangkuman untukmu tetap bahasa biasa. |
| ⌨️ **CLI bergaya CLI-Anything** | Aplikasi tanpa MCP bisa diberi CLI (`--json`, `describe`, `SKILL.md`) yang dijembatani `scripts/cli-bridge.mjs`: agent tetap tanpa shell, tool berbayar dibatasi 1 panggilan per tugas. Contoh: [`clis/cli-anything-rin`](clis/cli-anything-rin/SKILL.md) untuk Rin Studio. |
| 🔌 **Tool aplikasi (MCP)** | Aplikasi bisa membuka server MCP; agent hanya memakai tool yang dicentang, selalu lewat `scripts/mcp-guard.mjs`. |
| 🧾 **Runs & logs** | Setiap run menyimpan prompt, tool, file yang diubah, dan log mentah. |
| 🔔 **Notifikasi** | Toast saat chat dilipat, notifikasi browser saat tab tidak aktif, jumlah tugas di judul tab. |
| ▶️ **Jalankan server aplikasi** | Aplikasi yang mati (mis. Rin Studio, Trading Desk) bisa dinyalakan dari tab-nya, tanpa shell. |
| ♻️ **Pulih sendiri** | Antrean bertahan saat restart, tugas yang terputus diulang (maks 2×), Mac ditahan bangun selama ada tugas. |

## 📸 Tangkapan layar

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/settings-id.png" alt="Panel Settings dengan saklar bahasa ID/EN"></td>
    <td width="50%"><img src="docs/screenshots/login-id.png" alt="Halaman masuk"></td>
  </tr>
  <tr>
    <td align="center"><sub><b>Settings</b>: saklar bahasa, provider & model, laporan tim</sub></td>
    <td align="center"><sub><b>Masuk</b>: panel terkunci dengan password lokal</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/dashboard-en.png" alt="Dashboard dalam bahasa Inggris"></td>
    <td width="50%"><img src="docs/screenshots/settings-en.png" alt="Settings dalam bahasa Inggris"></td>
  </tr>
  <tr>
    <td align="center" colspan="2"><sub>Mode <b>EN</b>: UI, pesan sistem, dan jawaban agent ikut berganti</sub></td>
  </tr>
</table>

## 🧭 Cara kerja

```mermaid
flowchart LR
  U["🧑 Kamu<br/>browser"] -- "chat · SSE" --> H["Next.js<br/>127.0.0.1:4900"]
  H <--> DB[("SQLite<br/>data/harness.db")]
  H --> R["Antrean & runner<br/>maks N paralel"]
  R -- "claude -p" --> C["Claude Code CLI"]
  R -- "codex exec" --> X["Codex CLI"]
  C & X --> ACC[("Akun AI-mu")]
  C & X -. "MCP via mcp-guard" .-> APP["Aplikasimu<br/>Trading Desk · Rin Studio"]
  C & X -. "baca / tulis" .-> P["Folder proyek<br/>per agent"]
```

1. Kamu menulis perintah ke **Dens** (orchestrator).
2. Dens menjawab sendiri, atau memecahnya jadi tugas untuk agent lain dan menaruhnya di antrean.
3. Runner menjalankan CLI per agent dengan batas akses masing-masing, lalu mengalirkan progres ke kantor pixel dan chat.
4. Setelah semua anggota selesai, Dens merangkum hasilnya untukmu.

Konsep lengkap: [docs/CONCEPT.md](docs/CONCEPT.md) · Konfirmasi tulis: [docs/KONFIRMASI.md](docs/KONFIRMASI.md) · Mode VPS (ditunda): [docs/VPS.md](docs/VPS.md)

## 🚀 Mulai cepat

Butuh **Node 24+** dan minimal satu CLI yang sudah login: [Claude Code](https://docs.anthropic.com/en/docs/claude-code) atau [Codex](https://github.com/openai/codex).

```bash
npm install
npm run dev        # http://127.0.0.1:4900
```

Buka `http://127.0.0.1:4900`, ikuti wizard (pilih bahasa di pojok kanan atas), lalu masuk.

Produksi lokal:

```bash
npm run build && npm start
```

Server hanya mendengarkan `127.0.0.1`. Untuk VPS, akses lewat `tailscale serve` (lihat konsep §6).

## 🍎 Layanan latar (Mac)

```bash
npm run build && scripts/service.sh install
```

Memasang LaunchAgent `id.denslab.harness`: jalan saat login, hidup lagi bila crash, log di `data/logs/server.log`.

| Perintah | Fungsi |
| --- | --- |
| `scripts/service.sh status` | Cek apakah layanan jalan |
| `scripts/service.sh logs` | Ikuti log server |
| `scripts/service.sh restart` | Muat ulang setelah `npm run build` |
| `scripts/service.sh uninstall` | Lepas layanan (mis. untuk `npm run dev`, port sama 4900) |
| `scripts/service.sh plist` | Lihat isi plist tanpa memasang |

Selama ada tugas berjalan, harness menyalakan `caffeinate -i -s -w <pid>` sehingga Mac tidak tidur; setelah antrean kosong Mac boleh tidur lagi (bisa dimatikan di Settings → Server). Menutup lid tetap membuat Mac tidur, kecuali mode clamshell.

## 🔐 Keamanan & batas akses

Akses diatur per agent di **Settings → Agents**: *Web saja*, *Baca file*, atau *Baca-tulis* pada satu folder proyek.

- 🚫 Tidak bisa keluar dari folder itu. File rahasia (`.env*`, `*.pem`, `*.key`, `cookies*.json`, `credentials*.json`, dll.) selalu ditolak.
- 🐚 Claude tidak diberi shell. Codex diberi shell di sandbox OS: tanpa internet, tanpa `/tmp`.
- 🏠 Folder harness sendiri tidak bisa dipilih, dan dua agent tidak menulis ke folder yang sama bersamaan.
- 🛡 Tool MCP berbau order, eksekusi, atau transfer selalu diblokir; `guards` bisa memaksa atau membatasi argumen. Contoh: Trader memakai 13 tool analisa Trading Desk, `propose_order` diblokir, dan plan selalu `auto: false`.
- 🔑 Panel dikunci password lokal dengan kunci otomatis; sesi disimpan sebagai hash.
- 🧪 Batas akses diuji dengan file penanda (lihat `src/lib/server/cli-args.ts`).

> [!NOTE]
> File yang diubah agent tampil di bawah jawabannya. Harness belum punya pemeriksaan diff atau undo, jadi pakai git di folder proyek.

## 🛠 Perintah

| Perintah | Fungsi |
| --- | --- |
| `npm run dev` | Server pengembangan di port 4900 |
| `npm run build` / `npm start` | Build & jalankan produksi lokal |
| `npm test` | Tes unit (`node:test`, termasuk cek kelengkapan terjemahan EN) |
| `npm run lint` / `npm run typecheck` | Pemeriksaan kode |
| `npm run reset-password` | Ganti password panel dari terminal; semua sesi dikeluarkan |

**Data:** database ada di `data/harness.db` (folder 0700, file 0600) dan tidak masuk git. Pindahkan dengan `HARNESS_DATA_DIR`. Log run ada di `data/runs/<id>.log` (maks ~200 KB, dihapus setelah 30 hari).

**Bahasa:** teks sumber berbahasa Indonesia sekaligus menjadi kunci terjemahan; padanan Inggris ada di [`src/lib/i18n-en.ts`](src/lib/i18n-en.ts). Tes `test/i18n.test.ts` gagal bila ada teks baru tanpa terjemahan. Mengganti bahasa memulai percakapan baru untuk setiap agent, supaya jawaban berikutnya ikut bahasa yang dipilih.

## ⌨️ Pintasan

| Tombol | Aksi |
| --- | --- |
| <kbd>⌘</kbd> <kbd>K</kbd> | Palet perintah |
| <kbd>T</kbd> | Todo |
| <kbd>⌘</kbd> <kbd>B</kbd> / <kbd>⌘</kbd> <kbd>J</kbd> | Sidebar kiri / kanan |
| <kbd>⌘</kbd> <kbd>.</kbd> | Mode fokus |
| <kbd>/</kbd> | Tulis perintah |
| <kbd>?</kbd> | Daftar pintasan |

## 🗺 Status & rencana

**Versi 1.0** (19 Des 2026): semua fitur di bawah yang dicentang.

- [x] Tahap 1–6: dashboard, kantor pixel, delegasi, akses per agent, limit, runs & logs, skill, MCP
- [x] Tahap 7: hidup terus di Mac (LaunchAgent, tahan tidur, pulih otomatis)
- [x] Bahasa EN / ID
- [x] Tahap 8a: memory per agent
- [x] Tahap 8b: progres ke Obsidian
- [x] Konfirmasi sebelum agent menulis (Claude; Codex turun ke akses baca)
- [ ] Tahap 8–9: mode VPS lewat Tailscale

<div align="center"><sub>Dibuat untuk dipakai sendiri, di Mac sendiri, dengan akun AI sendiri.</sub></div>
