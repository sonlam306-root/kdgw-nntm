#!/usr/bin/env bash
# NNTM Dashboard @VERSION@ – bộ cài 1 file cho Raspberry Pi 5 (Raspberry Pi OS 64-bit Bookworm).
# Chép file này vào Pi (USB / scp), rồi:
#     chmod +x nntm-dashboard-pi5-*.run
#     sudo ./nntm-dashboard-pi5-*.run --hotspot          # Pi phát Wi-Fi riêng cho gateway (nên dùng tại mô hình)
#     sudo ./nntm-dashboard-pi5-*.run --help             # các tuỳ chọn khác
# Không cần Internet: Node.js, server, dashboard 3D, broker MQTT, font đều nằm trong file.
set -euo pipefail
SUM=@SHA256@
LINE=$(awk '/^__NNTM_PAYLOAD__$/ { print NR + 1; exit }' "$0")
case "${1:-}" in --extract) DEST="${2:-./nntm-dashboard-pi5}"; mkdir -p "$DEST"; tail -n +"$LINE" "$0" | tar -xJ -C "$DEST"; echo "Đã giải nén vào $DEST"; exit 0 ;; esac
echo "NNTM Dashboard @VERSION@ – kiểm tra gói..."
GOT=$(tail -n +"$LINE" "$0" | sha256sum | cut -d' ' -f1)
[ "$GOT" = "$SUM" ] || { echo "✗ File bị hỏng khi chép (sha256 không khớp). Chép lại file .run."; exit 1; }
TMP=$(mktemp -d /tmp/nntm-dashboard.XXXXXX); trap 'rm -rf "$TMP"' EXIT
tail -n +"$LINE" "$0" | tar -xJ -C "$TMP"
NNTM_RUN_NAME="$(basename "$0")" bash "$TMP/nntm-dashboard/pi5/install.sh" "$@"
exit $?
__NNTM_PAYLOAD__
