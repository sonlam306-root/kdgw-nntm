#!/usr/bin/env bash
# NNTM Dashboard – cài lên Raspberry Pi 5 (Raspberry Pi OS 64-bit Bookworm, bản Desktop) đặt tại mô hình Nông nghiệp thông minh.
# Được gọi từ file nntm-dashboard-pi5-*.run (đã giải nén sẵn), không cần Internet:
#   Node.js 20 (arm64) + server + dashboard 3D Digital Twin + MQTT broker nhúng + font, tất cả nằm trong gói.
#
#   sudo ./nntm-dashboard-pi5-<ver>.run [tuỳ chọn]
#     --hotspot [TÊN]       Pi phát Wi-Fi riêng (mặc định NNTM-KimDong) cho gateway KD-GW + máy tính bảng xem dashboard
#     --hotspot-pass P      mật khẩu Wi-Fi phát (mặc định tự sinh, 8+ ký tự)
#     --gw-pass P           mật khẩu MQTT của gateway (đặt giống VPS thì gateway chỉ cần đổi địa chỉ server)
#     --pin NNNN            mã PIN điều khiển cho máy khác trong mạng (mặc định tự sinh 4 số; màn hình trên Pi không cần PIN)
#     --vps URL             đẩy dữ liệu lên VPS và nhận lệnh từ VPS, ví dụ mqtt://nntm.ecosmartkd.click:1883
#     --vps-user U --vps-pass P   tài khoản MQTT "server" của VPS
#     --no-kiosk            không tự mở dashboard toàn màn hình khi khởi động
#     --port N              cổng web (mặc định 80)
#     --demo                chạy gateway mô phỏng (khi chưa có phần cứng); tắt bằng: sudo nntm-dashboard demo off
set -euo pipefail

SRC="$(cd "$(dirname "$0")/.." && pwd)"
APP=/opt/nntm-dashboard
SVC_USER=nntm
HOTSPOT=""; HS_PASS=""; GW_PASS_IN=""; PIN_IN=""; VPS=""; VPS_USER=""; VPS_PASS=""; KIOSK=1; PORT_IN=""; DEMO=""
while [ $# -gt 0 ]; do
  case "$1" in
    --hotspot) HOTSPOT="NNTM-KimDong"; if [ $# -gt 1 ] && [[ "$2" != --* ]]; then HOTSPOT="$2"; shift; fi ;;
    --hotspot-pass) HS_PASS="$2"; shift ;;
    --gw-pass) GW_PASS_IN="$2"; shift ;;
    --pin) PIN_IN="$2"; shift ;;
    --vps) VPS="$2"; shift ;;
    --vps-user) VPS_USER="$2"; shift ;;
    --vps-pass) VPS_PASS="$2"; shift ;;
    --no-kiosk) KIOSK=0 ;;
    --port) PORT_IN="$2"; shift ;;
    --demo) DEMO=1 ;;
    -h|--help) sed -n '2,17p' "$0"; exit 0 ;;
    *) echo "Tuỳ chọn lạ: $1 (xem --help)"; exit 2 ;;
  esac; shift
done

say() { printf '\n\033[1;33m▶ %s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31m✗ %s\033[0m\n' "$*"; exit 1; }
[ "$(id -u)" = 0 ] || die "Chạy bằng sudo:  sudo ./$(basename "${NNTM_RUN_NAME:-nntm-dashboard-pi5.run}")"
[ "$(uname -m)" = aarch64 ] || die "Gói này cho Raspberry Pi OS 64-bit (aarch64). Máy này: $(uname -m)"
[ -x "$SRC/node/bin/node" ] || die "Thiếu Node.js trong gói"
"$SRC/node/bin/node" -e 'process.exit(0)' || die "Node.js trong gói không chạy được trên máy này"
[[ -z "$PIN_IN" || "$PIN_IN" =~ ^[0-9]{4,8}$ ]] || die "PIN phải là 4–8 chữ số"

DESK_USER="${SUDO_USER:-}"
if [ -z "$DESK_USER" ] || [ "$DESK_USER" = root ]; then DESK_USER="$(getent passwd 1000 | cut -d: -f1 || true)"; fi
DESK_HOME=""; if [ -n "$DESK_USER" ]; then DESK_HOME="$(getent passwd "$DESK_USER" | cut -d: -f6)"; fi

say "Cài vào $APP"
systemctl stop nntm-dashboard 2>/dev/null || true
mkdir -p "$APP"
for d in node node_modules public tools pi5 vision; do rm -rf "${APP:?}/$d"; cp -a "$SRC/$d" "$APP/"; done
cp -a "$SRC"/server.js "$SRC"/broker.js "$SRC"/package.json "$SRC"/VERSION "$APP/"
id "$SVC_USER" >/dev/null 2>&1 || useradd --system --home "$APP" --shell /usr/sbin/nologin "$SVC_USER"
mkdir -p "$APP/data"

rnd() { "$APP/node/bin/node" -e "console.log(require('crypto').randomBytes($1).toString('hex'))"; }
pin4() { "$APP/node/bin/node" -e "console.log(String(require('crypto').randomInt(0,10000)).padStart(4,'0'))"; }
if [ ! -f "$APP/.env" ]; then
  say "Tạo cấu hình $APP/.env (PIN và mật khẩu MQTT ngẫu nhiên)"
  cat > "$APP/.env" <<ENV
# NNTM Dashboard trên Raspberry Pi 5. Sửa xong: sudo systemctl restart nntm-dashboard
BRAND_NAME="Nông nghiệp thông minh vì tương lai xanh"
PORT=${PORT_IN:-80}
HOST=0.0.0.0
# PIN điều khiển cho máy khác trong mạng (máy tính bảng, điện thoại). Màn hình gắn trên Pi không cần PIN.
CTRL_PIN=${PIN_IN:-$(pin4)}
DATA_DIR=./data
TZ=Asia/Ho_Chi_Minh
# 1 = gateway mô phỏng (chưa có phần cứng)
DEMO=${DEMO:-0}
# MQTT broker nằm ngay trong server. Gateway KD-GW nối vào IP của Pi, cổng 1883.
EMBEDDED_BROKER=1
BROKER_PORT=1883
MQTT_URL=mqtt://127.0.0.1:1883
MQTT_PREFIX=nntm
MQTT_USER=nntm-server
MQTT_PASS=$(rnd 16)
GW_USER=nntm
GW_PASS=${GW_PASS_IN:-$(rnd 6)}
STALE_SEC=30
# Đẩy lên VPS (để trống = chỉ chạy tại chỗ)
UPLINK_URL=$VPS
UPLINK_USER=$VPS_USER
UPLINK_PASS=$VPS_PASS
ENV
else
  say "Giữ cấu hình cũ $APP/.env"
  setv() { if grep -q "^$1=" "$APP/.env"; then sed -i "s|^$1=.*|$1=$2|" "$APP/.env"; else echo "$1=$2" >> "$APP/.env"; fi; }
  [ -n "$PORT_IN" ] && setv PORT "$PORT_IN"
  [ -n "$GW_PASS_IN" ] && setv GW_PASS "$GW_PASS_IN"
  [ -n "$PIN_IN" ] && setv CTRL_PIN "$PIN_IN"
  [ -n "$VPS" ] && { setv UPLINK_URL "$VPS"; setv UPLINK_USER "$VPS_USER"; setv UPLINK_PASS "$VPS_PASS"; }
  [ -n "$DEMO" ] && setv DEMO 1
fi
chown -R "$SVC_USER:$SVC_USER" "$APP/data" "$APP/.env"; chmod 600 "$APP/.env"

if systemctl is-active --quiet kimdong-ioc 2>/dev/null; then
  systemctl start nntm-dashboard 2>/dev/null || true
  die "Pi này đang chạy KimDong IOC (dùng cổng 80 và 1883). Cài NNTM trên Pi khác, hoặc gỡ KimDong IOC trước: sudo kimdong-ioc uninstall"
fi
if systemctl is-active --quiet mosquitto 2>/dev/null; then
  say "Tắt Mosquitto (server đã có broker riêng trên cổng 1883)"; systemctl disable --now mosquitto || true
fi

say "Dịch vụ systemd: tự chạy khi bật nguồn, tự khởi động lại khi lỗi"
cat > /etc/systemd/system/nntm-dashboard.service <<UNIT
[Unit]
Description=NNTM Dashboard (Nông nghiệp thông minh – dashboard 3D + MQTT broker)
After=network.target
StartLimitIntervalSec=0

[Service]
Type=simple
User=$SVC_USER
WorkingDirectory=$APP
EnvironmentFile=$APP/.env
ExecStart=$APP/node/bin/node --max-old-space-size=512 server.js
Restart=always
RestartSec=2
AmbientCapabilities=CAP_NET_BIND_SERVICE
NoNewPrivileges=yes
ProtectSystem=full
ProtectHome=yes
ReadWritePaths=$APP/data
Nice=-5

[Install]
WantedBy=multi-user.target
UNIT
install -m 755 "$APP/pi5/nntm-dashboard" /usr/local/bin/nntm-dashboard

say "Dịch vụ camera đếm gà (ESP32-CAM → Pi 5, OpenCV)"
if ! python3 -c 'import cv2, paho.mqtt.client, numpy' 2>/dev/null; then
  echo "  Cài python3-opencv, python3-paho-mqtt (cần Internet)…"
  apt-get install -y -q python3-opencv python3-paho-mqtt python3-numpy >/dev/null 2>&1 || true
fi
if python3 -c 'import cv2, paho.mqtt.client, numpy' 2>/dev/null; then
  cat > /etc/systemd/system/nntm-vision.service <<UNIT
[Unit]
Description=NNTM – dem ga bang camera (ESP32-CAM)
After=network.target nntm-dashboard.service

[Service]
Type=simple
User=$SVC_USER
WorkingDirectory=$APP/vision
EnvironmentFile=$APP/.env
ExecStart=/usr/bin/python3 $APP/vision/ga_counter.py
Restart=always
RestartSec=5
NoNewPrivileges=yes
ProtectSystem=full
ProtectHome=yes
ReadWritePaths=$APP/data

[Install]
WantedBy=multi-user.target
UNIT
  systemctl daemon-reload; systemctl enable --now nntm-vision >/dev/null 2>&1 || true
  echo "  Đã bật. Sửa địa chỉ camera / vạch đếm: $APP/data/vision.json rồi: sudo systemctl restart nntm-vision"
else
  echo "  ! Chưa cài được OpenCV (Pi chưa có Internet). Nối mạng rồi chạy lại file .run để bật đếm gà bằng camera."
fi
systemctl daemon-reload
systemctl enable --now nntm-dashboard >/dev/null

if [ -n "$HOTSPOT" ]; then
  say "Phát Wi-Fi \"$HOTSPOT\" (2,4 GHz cho ESP32) – Pi là 10.42.0.1"
  command -v nmcli >/dev/null || die "Không có NetworkManager (nmcli). Dùng Raspberry Pi OS Bookworm."
  [ -n "$HS_PASS" ] || HS_PASS="nntm$(rnd 3)"
  [ ${#HS_PASS} -ge 8 ] || die "Mật khẩu Wi-Fi phát phải từ 8 ký tự"
  nmcli connection delete NNTM-AP >/dev/null 2>&1 || true
  nmcli connection add type wifi ifname wlan0 con-name NNTM-AP autoconnect yes ssid "$HOTSPOT" \
    802-11-wireless.mode ap 802-11-wireless.band bg 802-11-wireless.channel 6 \
    ipv4.method shared ipv4.addresses 10.42.0.1/24 ipv6.method disabled \
    wifi-sec.key-mgmt wpa-psk wifi-sec.proto rsn wifi-sec.pairwise ccmp wifi-sec.psk "$HS_PASS" \
    connection.autoconnect-priority 100 >/dev/null
  nmcli connection up NNTM-AP >/dev/null || echo "  (chưa bật được ngay – sẽ bật sau khi khởi động lại)"
  printf 'HOTSPOT_SSID=%s\nHOTSPOT_PASS=%s\n' "$HOTSPOT" "$HS_PASS" > "$APP/data/hotspot.env"; chmod 600 "$APP/data/hotspot.env"
fi

if [ "$KIOSK" = 1 ] && [ -n "$DESK_HOME" ]; then
  say "Kiosk: dashboard toàn màn hình cho tài khoản $DESK_USER"
  install -d -o "$DESK_USER" -g "$DESK_USER" "$DESK_HOME/.config/autostart"
  rm -f "$DESK_HOME/.config/autostart/kimdong-kiosk.desktop"
  cat > "$DESK_HOME/.config/autostart/nntm-kiosk.desktop" <<DESK
[Desktop Entry]
Type=Application
Name=NNTM kiosk
Exec=$APP/pi5/kiosk.sh
X-GNOME-Autostart-enabled=true
DESK
  chown "$DESK_USER:$DESK_USER" "$DESK_HOME/.config/autostart/nntm-kiosk.desktop"
  if command -v raspi-config >/dev/null; then
    raspi-config nonint do_boot_behaviour B4 >/dev/null 2>&1 || true
    raspi-config nonint do_blanking 1 >/dev/null 2>&1 || true
  fi
fi

say "Kiểm tra"
PORT=$(grep -E '^PORT=' "$APP/.env" | cut -d= -f2)
ok=0; for i in $(seq 1 30); do
  if "$APP/node/bin/node" -e "fetch('http://127.0.0.1:${PORT}/api/health').then(r=>r.json()).then(j=>process.exit(j.ok&&j.mqtt?0:1)).catch(()=>process.exit(1))"; then ok=1; break; fi
  sleep 1; done
[ $ok = 1 ] || { journalctl -u nntm-dashboard -n 30 --no-pager; die "Server chưa chạy được, xem log ở trên"; }

nntm-dashboard info
echo
echo "Xong. Khởi động lại Pi để vào chế độ màn hình trạm điều khiển:  sudo reboot"
