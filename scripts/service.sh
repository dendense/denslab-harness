#!/bin/bash
# Denslab Harness sebagai layanan latar.
#   Mac   → LaunchAgent ~/Library/LaunchAgents/id.denslab.harness.plist (jalan saat login, hidup lagi bila mati)
#   Linux → systemd (Tahap 8)
#
#   scripts/service.sh install | uninstall | restart | status | logs | plist
#
# Butuh build produksi dulu: npm run build
set -euo pipefail

LABEL="id.denslab.harness"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PORT=4900
DATA="${HARNESS_DATA_DIR:-$ROOT/data}"
LOG="$DATA/logs/server.log"
NODE="$(command -v node || true)"
DOMAIN="gui/$(id -u)"
LOG_MAX=$((5 * 1024 * 1024))

die() { echo "gagal: $*" >&2; exit 1; }

need_mac() {
  [ "$(uname -s)" = "Darwin" ] || die "mode VPS (systemd) hadir di Tahap 8. Untuk sekarang pakai: npm start"
}

loaded() { launchctl print "$DOMAIN/$LABEL" >/dev/null 2>&1; }

rotate_log() {
  if [ -f "$LOG" ] && [ "$(stat -f %z "$LOG")" -gt "$LOG_MAX" ]; then
    mv -f "$LOG" "$LOG.1"
  fi
}

plist() {
  [ -n "$NODE" ] || die "node tidak ditemukan di PATH"
  # PATH launchd minim: sertakan node dan lokasi CLI claude/codex.
  local path
  path="$(dirname "$NODE"):$HOME/.local/bin:/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"
  local data_env=""
  if [ -n "${HARNESS_DATA_DIR:-}" ]; then
    data_env="        <key>HARNESS_DATA_DIR</key>
        <string>$HARNESS_DATA_DIR</string>
"
  fi
  cat <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>$LABEL</string>
    <key>ProgramArguments</key>
    <array>
        <string>$NODE</string>
        <string>$ROOT/node_modules/next/dist/bin/next</string>
        <string>start</string>
        <string>-H</string>
        <string>127.0.0.1</string>
        <string>-p</string>
        <string>$PORT</string>
    </array>
    <key>WorkingDirectory</key>
    <string>$ROOT</string>
    <key>EnvironmentVariables</key>
    <dict>
        <key>NODE_ENV</key>
        <string>production</string>
        <key>HARNESS_SERVICE</key>
        <string>$LABEL</string>
        <key>PATH</key>
        <string>$path</string>
        <key>HOME</key>
        <string>$HOME</string>
$data_env    </dict>
    <key>RunAtLoad</key>
    <true/>
    <key>KeepAlive</key>
    <true/>
    <key>ThrottleInterval</key>
    <integer>10</integer>
    <key>ProcessType</key>
    <string>Interactive</string>
    <key>StandardOutPath</key>
    <string>$LOG</string>
    <key>StandardErrorPath</key>
    <string>$LOG</string>
</dict>
</plist>
EOF
}

install() {
  need_mac
  [ -f "$ROOT/.next/BUILD_ID" ] || die "belum ada build produksi. Jalankan dulu: npm run build"
  if ! loaded && lsof -nP -iTCP:$PORT -sTCP:LISTEN >/dev/null 2>&1; then
    die "port $PORT sedang dipakai proses lain (mungkin npm run dev). Hentikan dulu."
  fi
  mkdir -p "$DATA/logs" "$HOME/Library/LaunchAgents"
  chmod 700 "$DATA" "$DATA/logs" 2>/dev/null || true
  rotate_log
  local tmp
  tmp="$(mktemp)"
  plist > "$tmp"
  plutil -lint "$tmp" >/dev/null || { rm -f "$tmp"; die "plist tidak valid"; }
  mv "$tmp" "$PLIST"
  chmod 644 "$PLIST"
  unload
  launchctl bootstrap "$DOMAIN" "$PLIST"
  echo "terpasang: $LABEL → http://127.0.0.1:$PORT (log: $LOG)"
}

# bootout berjalan asinkron: tunggu sampai layanan lama benar-benar lepas (maks ~30 detik).
unload() {
  launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
  local i=0
  while loaded && [ $i -lt 60 ]; do
    sleep 0.5
    i=$((i + 1))
  done
  loaded && die "layanan lama belum lepas; coba lagi sebentar"
  return 0
}

uninstall() {
  need_mac
  unload
  rm -f "$PLIST"
  echo "dilepas: $LABEL"
}

restart() {
  need_mac
  loaded || die "belum terpasang. Jalankan: scripts/service.sh install"
  rotate_log
  launchctl kickstart -k "$DOMAIN/$LABEL"
  echo "restart: $LABEL"
}

status() {
  need_mac
  if loaded; then
    launchctl print "$DOMAIN/$LABEL" | grep -E '^\s*(state|pid|last exit code|runs) =' | sed 's/^[[:space:]]*//' | awk '!seen[$1]++'
  elif [ -f "$PLIST" ]; then
    echo "plist ada tapi tidak dimuat. Jalankan: scripts/service.sh install"
  else
    echo "belum terpasang"
  fi
}

case "${1:-status}" in
  install) install ;;
  uninstall) uninstall ;;
  restart) restart ;;
  status) status ;;
  logs) tail -n "${2:-40}" "$LOG" 2>/dev/null || echo "belum ada log di $LOG" ;;
  plist) plist ;;
  *) echo "pakai: $0 install|uninstall|restart|status|logs [baris]|plist"; exit 1 ;;
esac
