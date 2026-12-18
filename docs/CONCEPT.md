# Denslab Harness — Konsep v0.1

Dashboard lokal untuk menjalankan tim agent AI (Claude **atau** ChatGPT, dipilih saat
instalasi) dengan satu **Orchestrator** default. Kantor pixel 2D di tengah layar
memperlihatkan siapa sedang mengerjakan apa. Rin Studio dan Trading Desk bisa dibuka
di panel tengah tanpa pindah tab browser.

Tanggal: 18 Des 2026 (rev. 2: mode jalan Mac/VPS) · Status: **Tahap 0–7 terlaksana**; prototype klik Tahap 0 sudah dihapus (ada di riwayat git)

---

## 1. Prinsip

| # | Prinsip | Akibatnya |
|---|---|---|
| P1 | Loopback dulu | Server hanya listen `127.0.0.1` (sama seperti Rin Studio D-77 dan Desk). Di VPS diakses lewat jaringan privat (Tailscale), bukan port terbuka (§6) |
| P2 | Pakai akun user, bukan API key wajib | Agent jalan lewat **Claude Code CLI** atau **Codex CLI**, pola yang sama dengan `Denslab - Trading/lib/agent.js` |
| P3 | Satu provider per instalasi | Dipilih di wizard, bisa diganti nanti di Settings (bukan per agent, agar usage limit mudah dibaca) |
| P4 | Manusia tetap memegang tombol | Aksi berisiko (order real, hapus file, push, kirim pesan) selalu minta **Konfirmasi** di chat |
| P5 | Dens-UI apa adanya | Tema Mars Green + satu aksen oranye; komponen Free + Pro, tidak membuat sistem desain baru |

---

## 2. Alur pengguna

```
npx denslab-harness setup        (wizard terminal ATAU wizard web pertama kali)
  1. Cek Node 20+, Claude Code CLI / Codex CLI terpasang
  2. Pilih provider  →  Claude  |  ChatGPT
  3. Pilih model default (Opus/Sonnet/Haiku  |  GPT-6.2 Sol/Astra, GPT-6 Luna)
  4. Buat password panel (min 10 karakter, dikonfirmasi)
  5. Hubungkan panel: Rin Studio (http://127.0.0.1:3000), Trading Desk (http://127.0.0.1:4818/desk via LaunchAgent, 4817 bila manual)
  6. Mode jalan: Mac (launchd) | VPS (systemd) | Manual  →  pasang layanan (§6)
  7. Selesai → buka http://127.0.0.1:4900 (VPS: alamat Tailscale)
        ↓
Halaman Login (password) ─→ Dashboard
```

---

## 3. Layout dashboard

```
┌ Navbar: logo · [Office] [Rin Studio] [Trading Desk] · ⌘K · provider badge · ◐ · 🔒 ┐
├──────────────┬───────────────────────────────────────────┬───────────────────────┤
│ SIDEBAR KIRI │ PANEL TENGAH                              │ SIDEBAR KANAN         │
│ (collapse →  │                                           │ (collapse → rail)     │
│  icon rail)  │  Office:  kantor pixel 2D top-down        │                       │
│              │           agent jalan, duduk, mengetik,   │ ▸ Todo list           │
│ ▸ Panel      │           bubble tugas + progress bar     │   per agent, status   │
│   Settings   │                                           │   antri/jalan/selesai │
│   Agents     │  Rin Studio:   iframe 127.0.0.1:3000      │                       │
│   Skills/MCP │  Trading Desk: iframe 127.0.0.1:4818/desk │ ▸ Chat Orchestrator   │
│   Logs/Runs  │                                           │   perintah → dipecah  │
│ ▸ Agent list │  Footer: run aktif · token · durasi       │   jadi todo → agent   │
│ ▸ Usage      │                                           │                       │
│   5 jam  %   │                                           │                       │
│   mingguan % │                                           │                       │
└──────────────┴───────────────────────────────────────────┴───────────────────────┘
```

Kedua sidebar bisa di-collapse (`⌘B` kiri, `⌘J` kanan, `⌘.` fokus mode = keduanya
tertutup). Lebar disimpan per perangkat.

### Pemetaan ke komponen Dens-UI

| Bagian | Free | Pro |
|---|---|---|
| Frame, sidebar resize/rail, hotkey collapse | Sidebar, Navbar | `app-shell`, `hotkeys` |
| Login | blok split login, Input, Button | `otp-input` (opsional 2FA nanti) |
| Wizard instalasi web | Card, Radio Group, Input | `stepper` |
| Agent list, status | Avatar, Badge, Tooltip | `context-menu` (rename, pause, hapus) |
| Usage limit | Progress, Chart (donut) | `number-flow` |
| Todo list | Checkbox, Badge | `animated-tabs` (Semua/Jalan/Selesai) |
| Chat agent | — | `ai-chat` (streaming Markdown, Stop/Retry, lampiran) |
| ⌘K | Kbd | `command-palette` |
| Notifikasi (agent butuh konfirmasi) | Alert | `toast`, `notification-center` |
| Settings (+ tab **Server**: mode jalan, status layanan, tahan-tidur, pairing `harness-node`) | Tabs, Switch, Select | `settings` |
| Logs / Runs | Table | `data-table` |
| Kantor pixel | — (custom `<canvas>`) | `motion-kit` untuk transisi panel |

---

## 4. Model agent

```ts
type Provider = 'claude' | 'codex'

interface Agent {
  id: string
  name: string              // "Dens" (orchestrator), "Kode", "Riset", ...
  role: 'orchestrator' | 'worker'
  skills: string[]          // prompt sistem + tool/MCP yang diizinkan
  model: string             // default dari wizard, boleh diganti per agent
  workdir?: string          // folder kerja (mis. ~/Documents/AI/rin-studio)
  sprite: { hair: string; shirt: string; desk: [x: number, y: number] }
  state: 'idle' | 'walking' | 'working' | 'waiting' | 'done' | 'error'
}

interface Task {
  id: string
  title: string
  agentId: string
  parentId?: string         // todo hasil pecahan orchestrator
  status: 'queued' | 'running' | 'needs_confirm' | 'done' | 'failed'
  progress: number          // 0–100, dari event CLI (tool call / turn)
}
```

**Orchestrator default** (tidak bisa dihapus): menerima perintah dari chat, memecahnya
menjadi todo, memilih agent berdasarkan skill, memantau hasil, dan merangkum balik.
Worker bawaan saat instalasi: **Kode** dan **Riset**. User bisa menambah agent dari panel Agents.

**Aplikasi (rev. 3):** Rin Studio dan Trading Desk bukan bagian instalasi. Setiap pengguna bisa
mendaftarkan aplikasi web miliknya sendiri (di Mac atau VPS) lewat Settings → Aplikasi; aplikasi
muncul sebagai tab di panel tengah dan boleh punya agent pendamping. Instalasi Deny memakai dua
aplikasi itu beserta agent Rin dan Trader.

---

## 5. Arsitektur

```
Browser (Next.js 16 + Dens-UI)
   │  HTTP + SSE (event agent, progress, todo)
   ▼
Harness server  127.0.0.1:4900  (Next route handlers / Node)
   ├─ auth        password hash scrypt di data/harness.db, cookie httpOnly SameSite=Strict
   ├─ orchestrator  queue task (SQLite), maks N agent paralel
   ├─ runner      spawn `claude -p --output-format stream-json` | `codex exec --json`
   │              → parsing event jadi state sprite + progress todo
   ├─ usage       baca sisa limit 5 jam / mingguan dari CLI (Claude `/usage`, Codex rate-limit header)
   └─ panels      proxy cek kesehatan Rin Studio :3000 & Desk :4818 (status titik hijau/merah)
        │
        ├─ Rin Studio  127.0.0.1:3000   (iframe + agent Rin memanggil /api/generate)
        └─ Trading Desk 127.0.0.1:4818   (iframe + agent Trader memakai desk-mcp.js)
```

Data: SQLite lokal (`node:sqlite`, sama seperti Rin Studio): `agents`, `tasks`,
`messages`, `runs`, `settings`. Tidak ada cloud.

### Progress dari mana?
CLI mengirim event JSON per langkah. Harness menghitung `progress` dari jumlah
langkah plan yang dicentang agent (todo internal CLI) — kalau tidak ada plan, pakai
estimasi turn. Sprite memakai event ini: `tool_use` = mengetik, `waiting` = tanda ❗
di kepala, `done` = berdiri lalu kembali ke pantry.

---

## 6. Mode jalan: Mac (launchd) dan VPS (systemd)

Harness harus tetap hidup walau app Claude ditutup, Mac tidur lalu bangun, atau dipasang
di VPS. Wizard menambah satu langkah **Mode jalan**:

```
Mode jalan?  ▸ Mac – layanan latar (launchd)   ▸ VPS – layanan systemd   ▸ Manual (npm start)
```

Satu skrip untuk dua platform, meniru `Denslab - Trading/scripts/launchagent.sh`:

```bash
scripts/service.sh install | uninstall | restart | status | logs
#  darwin → ~/Library/LaunchAgents/id.denslab.harness.plist
#  linux  → /etc/systemd/system/denslab-harness.service
```

### 6.1 Mac: LaunchAgent

| Keputusan | Pilihan | Alasan |
|---|---|---|
| Jenis | **LaunchAgent** (`gui/<uid>`), bukan LaunchDaemon | Claude Code dan Codex menyimpan login di Keychain user; daemon sebelum login tidak bisa membacanya |
| Hidup terus | `RunAtLoad` + `KeepAlive` + `ThrottleInterval 10` | Jalan saat login, otomatis hidup lagi bila crash |
| PATH | node, `~/.local/bin`, `/opt/homebrew/bin` | PATH launchd minim, CLI `claude`/`codex` harus ketemu |
| Log | `data/logs/server.log` | `service.sh logs` = 40 baris terakhir |
| Port | 4900, loopback | Sama seperti Rin Studio dan Desk |

**Soal "jalan saat Mac sleep".** Saat Mac benar-benar tidur, CPU berhenti, jadi **tidak ada
proses yang bisa jalan**, termasuk launchd. Yang bisa dilakukan:

| Cara | Efek | Siapa yang mengatur |
|---|---|---|
| **Tahan tidur hanya saat ada tugas** (usulan utama) | Runner menyalakan `caffeinate -i -s -w <pid>` selama antrian berisi tugas `running`; setelah antrian kosong, Mac boleh tidur seperti biasa. Layar tetap boleh mati | Harness, otomatis. Toggle di Settings → Server |
| Selalu terjaga saat dicolok listrik | `sudo pmset -c sleep 0` (layar tetap boleh mati: `displaysleep 10`) | Deny sendiri (butuh sudo), harness hanya menampilkan perintahnya |
| Tugas terjadwal | `sudo pmset repeat wakeorpoweron …` membangunkan Mac sebelum jadwal | Deny, opsional |
| Tutup lid | Tetap tidur, **kecuali** mode clamshell (listrik + layar eksternal) | Dicatat di UI sebagai batasan |

**Saat Mac bangun lagi**, harness mendeteksi lompatan waktu (> 60 detik antar tick):
1. Tandai run yang sedang jalan sebagai `interrupted`, cek apakah proses CLI masih hidup.
2. Proses hidup → lanjut; mati → ulangi dari langkah terakhir yang tercatat (maks 2 kali), lalu `failed` + notifikasi.
3. Cek ulang usage limit, kesehatan Rin Studio dan Desk, lalu kirim ringkasan "selama tidur" ke chat.

Kalau Mac lebih sering tertutup daripada terbuka, itu tanda harness lebih cocok di VPS.

### 6.2 VPS: systemd

Target: Ubuntu 24.04 LTS, 2 vCPU / 4 GB RAM cukup (agent jalan di cloud provider, bukan di VPS).

```ini
# /etc/systemd/system/denslab-harness.service
[Service]
User=harness                        # user khusus, bukan root
WorkingDirectory=/opt/denslab-harness
ExecStart=/usr/bin/node server.js
Environment=HOST=127.0.0.1 PORT=4900
Restart=always
RestartSec=5
NoNewPrivileges=true
ProtectSystem=strict
ReadWritePaths=/opt/denslab-harness/data /home/harness
```

| Bagian | Rencana |
|---|---|
| Install | `curl … \| bash` **tidak**; cukup `git clone` + `npm ci` + `npm run setup -- --mode vps` (wizard terminal, tanpa GUI) |
| Login CLI | Sekali lewat SSH: `claude` (login akun / `ANTHROPIC_API_KEY`) atau `codex login` (akun / API key). Disimpan di home user `harness` |
| Akses dari browser | **Tailscale** (usulan): harness tetap `127.0.0.1`, diakses lewat `tailscale serve` → hanya perangkat Deny. Alternatif publik: Caddy + domain + HTTPS, dengan syarat keamanan §7 |
| Data | SQLite di `/opt/denslab-harness/data`, backup harian (pola `backup-rin-studio.sh`), `npm run export` / `import` untuk pindah Mac ↔ VPS |
| Update | `scripts/update.sh`: `git pull` → `npm ci` → build → `systemctl restart`, rollback ke commit sebelumnya bila `/healthz` gagal |
| Pantau | `GET /healthz`, `journalctl -u denslab-harness`, status tampil di statusbar dashboard |

### 6.3 Rin Studio dan Trading Desk saat harness di VPS

Masalahnya: Rin Studio (SQLite + gambar di disk, **tanpa login**, D-77) dan Desk (butuh MT5
lokal) **tetap di Mac**. Keduanya tidak boleh dibuka ke internet.

```
VPS: harness :4900 ◀──── WebSocket keluar (TLS / tailnet) ──── Mac: harness-node
                                                               ├─ 127.0.0.1:3000 Rin Studio
                                                               └─ 127.0.0.1:4818 Trading Desk
```

**`harness-node`**: proses kecil di Mac (LaunchAgent juga) yang **menghubungi** VPS, bukan
sebaliknya. Tool call agent Rin/Trader dikirim lewat koneksi itu dan dieksekusi ke loopback
Mac. Port Rin Studio dan Desk tetap tidak terbuka.

| Keadaan | Perilaku |
|---|---|
| Mac online | Agent Rin & Trader normal |
| Mac tidur / offline | Agent Rin & Trader berstatus **offline** (sprite tidur di sofa), tugasnya antri, agent lain tetap jalan |
| Iframe panel | Dibuka dari browser. Di Mac: langsung ke loopback. Di HP/laptop lain: tahap awal tampil "hanya tersedia di Mac", tahap berikutnya diproksikan lewat `harness-node` |

### 6.4 Satu akun, dua tempat
Limit Claude/ChatGPT dihitung per akun. Bila harness dipasang di Mac **dan** VPS, hanya
satu yang boleh menjalankan agent (`AGENT_ROLE=primary|standby`); yang standby hanya
menampilkan status, agar limit tidak terpakai dua kali.

---

## 7. Keamanan

- Password panel: scrypt + salt, rate limit 5 percobaan/menit, auto-lock setelah 30 menit idle.
- Server **hanya** `127.0.0.1`; iframe Rin/Desk juga loopback.
- **Mode VPS** menambah: user sistem khusus tanpa sudo, akses lewat Tailscale (default).
  Bila dibuka ke publik lewat Caddy/HTTPS, wajib: TOTP 2FA (`otp-input` Dens-UI Pro),
  rate limit per IP, cookie `Secure` + `SameSite=Strict`, CSRF token, header HSTS, dan
  fail2ban di SSH. Tanpa itu, wizard menolak mode publik.
- `harness-node` memakai token pairing sekali pakai (QR/kode di Settings → Server),
  bisa dicabut kapan saja; hanya meneruskan ke daftar endpoint Rin/Desk yang diizinkan.
- `caffeinate` hanya menahan tidur, tidak pernah mengubah `pmset`; perintah `sudo` selalu dijalankan Deny sendiri.
- Agent tidak pernah menerima password panel. Token MT5 tetap di `.env` Desk, tidak disalin.
- Aksi `needs_confirm` muncul sebagai kartu di chat + toast; agent berhenti sampai dikonfirmasi.
- Order real di Desk tetap mengikuti D-12–D-16 Desk (konfirmasi manual, auto trading hanya demo).

---

## 8. Tahapan

| Tahap | Isi | Keluaran |
|---|---|---|
| 0 | **Konsep + prototype klik** (dokumen ini) ✅ | Review tampilan & alur |
| 1 | Shell Next.js + Dens-UI, login, wizard ✅ | Bisa login, layout final |
| 2 | Runner CLI (Claude/Codex) + SSE, satu agent ✅ | Chat → hasil nyata |
| 3 | Orchestrator + multi agent + todo ✅ | Perintah dipecah & dibagi |
| 4 | Kantor pixel terhubung event nyata ✅ | Sprite mengikuti state |
| 5 | Integrasi Rin Studio & Desk (iframe + tool) ✅ | Agent Rin & Trader |
| 6 | Usage limit, logs/runs, notifikasi ✅ | Siap dipakai harian |
| 7 | `service.sh` + LaunchAgent, tahan-tidur saat ada tugas, pulih setelah wake ✅ | Harness hidup terus di Mac |
| 8 | Mode VPS: systemd, Tailscale, backup/export, update + rollback | Harness di server |
| 9 | `harness-node` di Mac + pairing, agent Rin/Trader lewat bridge | Rin & Desk tetap lokal, harness di VPS |

## 9. Pertanyaan terbuka

1. Port harness: **4900** oke?
2. Wizard instalasi: terminal (`npm run setup` seperti Desk), web, atau keduanya?
3. Batas agent paralel default (usul: 3, karena limit akun).
4. Nama orchestrator: "Dens"?
5. Apakah agent boleh menulis ke repo Rin Studio/Trading, atau hanya memanggil API-nya?
6. ~~VPS: sudah punya (provider/OS apa) atau perlu rekomendasi? Akses lewat Tailscale saja, atau perlu domain publik?~~ **Dijawab 2026-12-18: tetap di Mac dulu; VPS ditunda (lihat docs/VPS.md).**
7. ~~Mac: cukup "tahan tidur saat ada tugas", atau mau selalu terjaga saat dicolok listrik?~~ **Dijawab 2026-12-18: tahan tidur saat ada tugas.**
8. Tahap 7–9 dikerjakan setelah tahap 6, atau LaunchAgent (tahap 7) ditarik lebih awal agar harness sudah awet sejak tahap 2?
