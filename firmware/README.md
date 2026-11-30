# Firmware NNTM

| Thư mục | Chạy trên | Dùng cho |
|---|---|---|
| `nntm_bangtruyen/` | **mạch băng truyền v1** (xỏ lỗ) | **bộ học sinh** — đấu nối, cấu hình: `docs/NNTM_mach_bang_truyen.md` |
| `nntm_cam/` | ESP32-CAM (AI-Thinker) | camera cửa chuồng, Pi 5 đếm gà (`dashboard/vision`) |
| `kdgw_nntm/` | mạch KD-GW v1.2 | bản trưng bày đầy đủ (mô tả bên dưới) |

File nạp sẵn ở `build/` của từng thư mục, nạp ở địa chỉ `0x0`:
`nntm_bangtruyen-1.0.0-merged.bin`, `nntm_cam-1.0.0-merged.bin`, `kdgw_nntm-1.2.0-merged.bin`.
Tất cả biên dịch sạch với Arduino-ESP32 3.0.7, chưa chạy trên mạch thật.

**Wi-Fi không gán sẵn trong firmware nào:** cấu hình bằng điện thoại qua Wi-Fi `NNTM-GW-xxxx` / `NNTM-CAM-xxxx` / `KD-GW-xxxx` (mật khẩu `kimdong1`).
Đổi chỗ đặt mô hình, không vào được Wi-Fi cũ khoảng 1 phút thì thiết bị tự phát lại Wi-Fi cấu hình; luật tự động vẫn chạy trong lúc đó.
Arduino IDE: gateway chọn *ESP32 Dev Module* + **Partition Scheme: Minimal SPIFFS**; camera chọn *AI Thinker ESP32-CAM*.

Đếm gà bằng camera: Pi 5 gửi lệnh `{"cmd":"ga","dir":"vao"|"ra"}` xuống gateway (cả 2 bản firmware gateway đều nhận lệnh này).

---

## Bản KD-GW (`kdgw_nntm/`)
`kdgw_nntm/` — firmware cho mạch **KD-GW-HW-v1.2** chạy mô hình Nông nghiệp thông minh, **bản cảm biến giá rẻ cho học sinh** (từ 1.1.0). Đã biên dịch sạch (Arduino-ESP32 3.0.7, không cảnh báo ở mã dự án), chưa chạy trên mạch thật.

| | |
|---|---|
| Mạng | LAN W5500 trước; 10 s không có LAN thì dùng Wi-Fi đã lưu. MQTT bằng esp-mqtt (QoS 1, LWT, tự kết nối lại) |
| Luật | chạy **trên gateway**, mất mạng vẫn chạy; giống hệt `dashboard/public/sim.js` |
| Giờ | NTP nếu có Internet; không có (Wi-Fi phát của Pi) thì server gửi giờ khi gateway online và mỗi giờ. Chưa có giờ: chỉ chạy luật theo ngưỡng (quạt, hút khí, sục khí, khoá bơm), tạm dừng luật theo lịch |
| Lưu NVS | ngưỡng/lịch, chế độ tự động từng khu, số gà trong chuồng, điểm đầy của 2 tấm mực nước, thông số MQTT, cực tính IR/quang trở |

## Nạp firmware

**Nhanh nhất – file có sẵn:** `kdgw_nntm/build/kdgw_nntm-1.2.0-merged.bin` nạp ở địa chỉ `0x0`
(trình nạp web ESP như https://espressif.github.io/esptool-js/, hoặc `esptool.py --chip esp32 write_flash 0x0 kdgw_nntm-1.2.0-merged.bin`).

**Arduino IDE:** Board *ESP32 Dev Module*, **Partition Scheme: Minimal SPIFFS (1.9MB APP with OTA)** (bản mặc định 1.2 MB không đủ chỗ).
Thư viện: ArduinoJson 7, Adafruit MCP23017 (+ BusIO), DHT sensor library (Adafruit, + Adafruit Unified Sensor), ESP32Servo, WiFiManager (tzapu).

**PlatformIO:** `cd kdgw_nntm && pio run -t upload` (đã có `platformio.ini`).

## Cấu hình lần đầu

1. Bật nguồn. Chưa có MQTT server → gateway phát Wi-Fi **KD-GW-xxxx**, mật khẩu `kimdong1`.
2. Vào http://192.168.4.1: chọn Wi-Fi (nếu không cắm LAN) và nhập MQTT theo `sudo nntm-dashboard info` trên Pi
   (server `10.42.0.1` khi dùng Wi-Fi phát của Pi, user `nntm`, mật khẩu GW_PASS, prefix `nntm`). Lưu → gateway khởi động lại.
3. Muốn sửa lại sau này: **giữ nút TẮT/BẬT TỔNG 8 giây** (còi kêu dài) hoặc gõ `portal` ở Serial.

Serial 115200 (`help`): `info`, `set host|port|user|pass|prefix <giá trị>`, `set ir_inv 0/1`, `set ldr_inv 0/1`, `cal muc_tt`, `cal muc_ts`, `di`, `relay <n> <0/1>`, `reboot`.

## Cổng → chức năng

| Cổng | Thiết bị | Ghi chú |
|---|---|---|
| DI1 / DI2 / DI3 | nút Trồng trọt / Chăn nuôi / Thủy sản | tưới 1 lượt / cho ăn ngay / sục khí 15 phút (không đổi chế độ tự động) |
| DI4 | nút TẮT/BẬT TỔNG | bấm: tắt mọi tải + 3 khu sang tay; bấm lần nữa khi đang tắt: bật lại tự động. Giữ 8 s: Wi-Fi cấu hình |
| DI5 / DI6 | 2 module FC-51 A (ngoài) / B (trong) ở lối cửa chuồng | A có vật trước, B hết vật sau cùng = vào; ngược lại = ra; quay đầu = không đếm. Đọc 200 lần/giây |
| AI1 | module quang trở (AO) | ánh sáng 0–100 % |
| AI2 / AI3 | tấm mực nước bể tưới / bể cá | 0–100 %; dưới 20 % = thấp (bể tưới thấp: khoá bơm, cả khi bật tay) |
| OW (DQ) | DHT11 | nhiệt độ + độ ẩm chuồng gà |
| PWR1 / PWR2 | quạt chuồng / LED trồng cây | PWM 20 kHz |
| SERVO | SG90 máng ăn | đóng 0°, mở 90° (`config.h`) |
| RLY1 / 2 / 3 | bơm tưới 7V / hút khí / sục khí | bơm bật tay tự tắt sau 10 phút |
| RLY7 / 8 | đèn xoay / còi hú | đèn xoay tự bật khi: bể cá thấp, oxy < 3 mg/L, bể tưới cạn, sau giờ kiểm đàn còn thiếu gà |
| — | **số mô phỏng** | oxy hòa tan (theo máy sục khí), pin mặt trời (theo giờ), ắc quy (theo pin MT − tải) |

Chỉnh khi lắp (Serial):
- FC-51: vặn biến trở xanh để đèn trên module chỉ sáng khi có vật trong lối cửa (~5 cm). Đếm ngược chiều thì đổi dây DI5/DI6; module loại có vật = mức 1 thì `set ir_inv 1`.
- Quang trở: che tay mà % ánh sáng **tăng** thì `set ldr_inv 1`.
- Tấm mực nước: đổ đầy bể đến vạch trên cùng của tấm rồi gõ `cal muc_tt` (bể tưới) / `cal muc_ts` (bể cá). Phần mạch in phía trên phải khô; tấm bị ăn mòn sau vài tháng, thay mới (~8k).

## Kiểm thử trên mô hình

1. `info` ở Serial: có IP, `mqtt OK`, `time=1`, ánh sáng/nhiệt/mực nước ra số hợp lý.
2. Dashboard chuyển từ DEMO sang **LIVE**, thẻ Gateway hiện `nntm-xxxxxxxxxxxx`, firmware `nntm-1.2.0`.
3. Từng khu: bật/tắt trên dashboard → relay kêu đúng kênh; kéo LED/quạt → độ sáng/tốc độ đổi.
4. Rút tấm mực nước bể tưới khỏi nước → dưới 20 % → dashboard "CẠN", bơm không bật được, đèn xoay sáng.
5. Cho vật đi qua cửa chuồng A→B → số gà +1, có thông báo và gà 3D đi vào; B→A → −1; đưa vào rồi rút ra → không đổi.
6. Rút cáp mạng: luật vẫn chạy (quạt theo nhiệt), cắm lại tự kết nối.
