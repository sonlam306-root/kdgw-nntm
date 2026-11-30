# NNTM Dashboard – giám sát, điều khiển và 3D Digital Twin

Dashboard của mô hình **Nông nghiệp thông minh vì tương lai xanh** (THCS Kim Đồng), chạy trên gateway **KD-GW** với profile NNTM.
Kiến trúc giống KimDong IOC: gateway ESP32 ⇄ MQTT ⇄ server Node ⇄ Socket.io ⇄ trình duyệt. Chạy tại chỗ trên **Pi 5**; có thể đẩy dữ liệu lên **VPS**.

| Khu | Hiển thị trong 3D | Điều khiển |
|---|---|---|
| Trồng trọt | nhà kính, 3 luống cây, LED trồng cây sáng theo %, bể tưới có mực nước + phao, bơm 7V, giọt nước khi tưới | bơm tưới (khoá khi bể cạn), độ sáng LED, tự động/tay |
| Chăn nuôi | chuồng gà, cửa có **2 tia IR** (đổi màu khi bị che), gà đi vào/ra đúng chiều theo sự kiện, quạt quay theo %, tua bin hút khí, máng ăn mở cửa khi cho ăn | quạt, hút khí, cho ăn ngay, đặt lại số gà, tự động/tay |
| Thủy sản | bể kính, cá bơi (chậm lại khi thiếu oxy), màu nước theo oxy (mô phỏng), bọt khí khi sục, mực nước theo % | máy sục khí, tự động/tay |
| Năng lượng · Trạm | pin mặt trời sáng theo công suất, ắc quy có vạch dung lượng, màn hình trạm hiện số liệu thật, đèn xoay khi có sự cố | còi hú, **TẮT TỔNG** |

Thêm: 6 ô số liệu nhanh, biểu đồ 24 giờ (tải CSV), nhật ký, cảnh báo, hộp **Ngưỡng & lịch** (gửi thẳng xuống gateway), PIN cho máy khác trong mạng.
Giao diện co giãn: màn hình lớn, màn 7" 1024×600 ở trạm điều khiển, máy tính bảng, điện thoại.

## Chạy thử nhanh

```bash
cd dashboard && npm install
npm run demo                                  # gateway mô phỏng bên trong server → http://127.0.0.1:4100
node tools/build-preview.js                   # 1 file HTML chạy DEMO không cần server → dist/nntm-dashboard-demo.html
```

Thử đủ đường MQTT (broker nhúng + gateway giả nói chuyện như firmware thật):

```bash
EMBEDDED_BROKER=1 MQTT_PASS=sv GW_PASS=gw CTRL_PIN=1234 node server.js
node tools/fake-gateway.js --url mqtt://127.0.0.1:1883 --user nntm --pass gw
```

## Đếm gà bằng camera (Pi 5)

`vision/ga_counter.py`: đọc luồng ESP32-CAM, tách vật chuyển động (OpenCV), 2 vạch ảo A ngoài / B trong, gửi `{"cmd":"ga","dir"}` xuống gateway qua MQTT.
Hình có vạch kẻ hiện trong tab Chăn nuôi (server chuyển tiếp `/cam/stream`, `/api/cam`). Bộ cài Pi 5 tự tạo dịch vụ `nntm-vision`; cấu hình `data/vision.json`.
Chi tiết: `docs/NNTM_mach_bang_truyen.md`.

## Raspberry Pi 5 (tại mô hình)

```bash
bash pi5/build.sh                             # → dist/nntm-dashboard-pi5-<ver>.run (Node arm64 + mọi thứ, không cần Internet)
sudo ./nntm-dashboard-pi5-*.run --hotspot     # Pi phát Wi-Fi "NNTM-KimDong" cho gateway; tự mở dashboard toàn màn hình
sudo ./nntm-dashboard-pi5-*.run --demo        # chưa có phần cứng: chạy gateway mô phỏng
sudo nntm-dashboard info                      # địa chỉ, PIN, thông số MQTT để nhập vào gateway
```

Tuỳ chọn: `--pin`, `--gw-pass`, `--vps mqtt://host:1883 --vps-user U --vps-pass P`, `--port`, `--no-kiosk`.
Không cài chung Pi với KimDong IOC (cùng dùng cổng 80/1883).

## VPS

Chạy cùng `server.js` trên VPS (có broker nhúng `EMBEDDED_BROKER=1` hoặc Mosquitto sẵn có, `CTRL_PIN` bắt buộc vì truy cập từ Internet).
Pi 5 bật `UPLINK_URL` → mọi tin của gateway được chép lên broker VPS, lệnh từ dashboard VPS đi ngược về Pi rồi xuống gateway.
Gateway không cần biết VPS; mất Internet thì Pi và gateway vẫn chạy bình thường.

## Hợp đồng MQTT (firmware KD-GW profile NNTM phải theo)

`{p}` = `nntm`, client id = id gateway (`nntm-<MAC>`), tài khoản gateway chỉ được ghi chủ đề của chính nó.

| Chủ đề | Hướng | Nội dung | QoS / retain |
|---|---|---|---|
| `{p}/dev/{id}/status` | gw → | `online` / `offline` (LWT) | 1 / retain |
| `{p}/dev/{id}/info` | gw → | `{fw, ip, mac, profile:"nntm"}` | 0 / retain |
| `{p}/dev/{id}/tele` | gw → | `{anh_sang (%), t_cn, h_cn, do*, muc_tt (%), muc_ts (%), lv_tt, lv_ts, ir_a, ir_b, ga_trong, ga_vao, ga_ra, bat_v*, bat_a*, pv_w*, rssi, up}` mỗi 5 s (* = số mô phỏng) | 0 |
| `{p}/dev/{id}/state` | gw → | `{bom, led, quat, hut, an, suc, den_bao, coi, khoa_bom, auto:{tt,cn,ts}}` khi đổi | **1** / retain |
| `{p}/dev/{id}/evt` | gw → | `{type:"ir", dir}` khi chuỗi tia bắt đầu, `{type:"ga", dir:"vao"/"ra", trong}` khi đếm xong | 1 |
| `{p}/dev/{id}/ack` | gw → | `{id, ok, err?, state}` – **kèm state sau lệnh** | 1 |
| `{p}/dev/{id}/cmd` | → gw | `{id, dev, on}` / `{id, dev:"led"\|"quat", val}` / `{id, cmd:"auto", zone, on}` / `cho_an` / `tat_tong` / `{cmd:"dat_ga", trong, tong}` / `{cmd:"cfg", cfg}` | 1 |

`lv_tt`, `lv_ts`: 1 = đủ nước, 0 = phao báo thấp. `ir_a`, `ir_b`: 1 = tia đang bị che.
Server gửi lại `cfg` mỗi khi gateway online. Luật tự động tham chiếu: `public/sim.js` (DEMO và gateway giả chạy đúng các luật này; firmware phải cho cùng kết quả).

> State dùng QoS 1 và ack kèm state: thử nghiệm với broker aedes cho thấy tin `state` retain QoS 0 gửi ngay sau một lệnh có lúc không tới server.
