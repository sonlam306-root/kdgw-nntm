#!/usr/bin/env bash
# Mở dashboard toàn màn hình (Chromium kiosk) khi vào desktop; tự mở lại nếu trình duyệt bị tắt/treo.
APP=/opt/nntm-dashboard
[ -f "$HOME/.config/nntm-kiosk.off" ] && exit 0
PORT=$(grep -E '^PORT=' "$APP/.env" 2>/dev/null | cut -d= -f2); PORT=${PORT:-80}
URL="http://localhost$([ "$PORT" = 80 ] || echo ":$PORT")/"
BROWSER=$(command -v chromium || command -v chromium-browser) || { echo "Không có Chromium"; exit 1; }
PROFILE="$HOME/.config/nntm-kiosk-profile"

# chờ server sẵn sàng (tối đa 90 s) để không hiện trang lỗi
for i in $(seq 1 90); do curl -fs -o /dev/null "http://127.0.0.1:$PORT/api/health" && break; sleep 1; done
# tắt chuột sau 3 s không dùng nếu có công cụ (labwc/wayfire bỏ qua nếu không có)
command -v unclutter >/dev/null && { pgrep -x unclutter >/dev/null || unclutter -idle 3 & }

while [ ! -f "$HOME/.config/nntm-kiosk.off" ]; do
  # xoá cờ "trình duyệt bị tắt bất thường" để không hiện hộp khôi phục
  sed -i 's/"exited_cleanly":false/"exited_cleanly":true/; s/"exit_type":"[^"]*"/"exit_type":"Normal"/' "$PROFILE/Default/Preferences" 2>/dev/null
  "$BROWSER" --kiosk --start-fullscreen --user-data-dir="$PROFILE" --class=nntm-kiosk-profile \
    --noerrdialogs --disable-infobars --no-first-run --disable-session-crashed-bubble --disable-features=Translate,TranslateUI \
    --password-store=basic --check-for-update-interval=31536000 --autoplay-policy=no-user-gesture-required \
    --ozone-platform-hint=auto --enable-gpu-rasterization --ignore-gpu-blocklist --overscroll-history-navigation=0 \
    "$URL" >/dev/null 2>&1
  sleep 3
done
