# Mode VPS (ditunda)

Rancangan teknisnya ada di [CONCEPT.md §6.2–6.4](CONCEPT.md) (systemd, Tailscale, `harness-node`, peran
primary/standby).

**Keputusan Deny 18 Des 2026: tetap di Mac dulu (LaunchAgent).** Jangan mulai tanpa Deny memintanya.

Rekomendasi bila nanti dibuka lagi (cek harga ulang saat itu):

- **Server:** Vultr Singapura, 2 vCPU / 4 GB, Ubuntu 24.04 (±$20–24/bulan per Des 2026). Agent berpikir di
  server Anthropic, jadi VPS hanya menjalankan Next.js, SQLite, dan proses CLI.
- **Akses:** hanya lewat Tailscale; harness tetap `127.0.0.1`, tanpa domain publik.
- **Rin Studio & Trading Desk:** tetap di Mac, dijangkau lewat `harness-node` (koneksi keluar dari Mac).
- **Login Claude:** `claude setup-token` di Mac, token dipasang di VPS. Cek dulu di dokumentasi resmi apakah
  mode `-p` tetap memakai kuota langganan.
- **Konfirmasi tulis** ([KONFIRMASI.md](KONFIRMASI.md)) memakai socket di `data/`, jadi ikut jalan di VPS
  tanpa perubahan.
