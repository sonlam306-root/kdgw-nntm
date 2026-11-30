# Firmware KD-GW · profile NNTM

`kdgw_nntm/` — firmware cho mạch **KD-GW-HW-v1.2** chạy mô hình Nông nghiệp thông minh. Đã biên dịch sạch (Arduino-ESP32 3.0.7, không cảnh báo ở mã dự án), chưa chạy trên mạch thật.

| | |
|---|---|
| Mạng | LAN W5500 trước; 10 s không có LAN thì dùng Wi-Fi đã lưu. MQTT bằng esp-mqtt (QoS 1, LWT, tự kết nối lại) |
| Luật | chạy **trên gateway**, mất mạng vẫn chạy; giống hệt `dashboard/public/sim.js` |
| Giờ | NTP nếu có Internet; không có (Wi-Fi phát của Pi) thì server gửi giờ khi gateway online và mỗi giờ. Chưa có giờ: chỉ chạy luật theo ngưỡng (quạt, hút khí, sục khí, khoá bơm), tạm dừng luật theo lịch |
| Lưu NVS | ngưỡng/lịch, chế độ tự động từng khu, số gà trong chuồng, điểm hiệu chuẩn DO, thông số MQTT, cực tính IR/phao |

## Nạp firmware

**Nhanh nhất – file có sẵn:** `kdgw_nntm/build/kdgw_nntm-1.0.1-merged.bin` nạp ở địa chỉ `0x0`
(trình nạp web ESP như https://espressif.github.io/esptool-js/, hoặc `esptool.py --chip esp32 write_flash 0x0 kdgw_nntm-1.0.1-merged.bin`).

**Arduino IDE:** Board *ESP32 Dev Module*, **Partition Scheme: Minimal SPIFFS (1.9MB APP with OTA)** (bản mặc định 1.2 MB không đủ chỗ).
Thư viện: ArduinoJson 7, Adafruit MCP23017, Adafruit SHT31, BH1750 (Christopher Laws), INA226 (Rob Tillaart), ESP32Servo, WiFiManager (tzapu), OneWire + DallasTemperature.

**PlatformIO:** `cd kdgw_nntm && pio run -t upload` (đã có `platformio.ini`).

## Cấu hình lần đầu

1. Bật nguồn. Chưa có MQTT server → gateway phát Wi-Fi **KD-GW-xxxx**, mật khẩu `kimdong1`.
2. Vào http://192.168.4.1: chọn Wi-Fi (nếu không cắm LAN) và nhập MQTT theo `sudo nntm-dashboard info` trên Pi
   (server `10.42.0.1` khi dùng Wi-Fi phát của Pi, user `nntm`, mật khẩu GW_PASS, prefix `nntm`). Lưu → gateway khởi động lại.
3. Muốn sửa lại sau này: **giữ nút TẮT/BẬT TỔNG 8 giây** (còi kêu dài) hoặc gõ `portal` ở Serial.

Serial 115200 (`help`): `info`, `set host|port|user|pass|prefix <giá trị>`, `set ir_inv 0/1`, `set phao_inv 0/1`, `di`, `relay <n> <0/1>`, `reboot`.

## Cổng → chức năng

| Cổng | Thiết bị | Ghi chú |
|---|---|---|
| DI1 / DI2 / DI3 | nút Trồng trọt / Chăn nuôi / Thủy sản | tưới 1 lượt / cho ăn ngay / sục khí 15 phút (không đổi chế độ tự động) |
| DI4 | nút TẮT/BẬT TỔNG | bấm: tắt mọi tải + 3 khu sang tay; bấm lần nữa khi đang tắt: bật lại tự động. Giữ 8 s: Wi-Fi cấu hình |
| DI5 / DI6 | tia IR A (ngoài) / B (trong) cửa chuồng | A che trước, B nhả sau cùng = vào; ngược lại = ra; quay đầu giữa chừng = không đếm. Đọc 200 lần/giây |
| DI7 / DI8 | phao bể tưới / bể cá – THẤP | bể tưới thấp: khoá bơm (cả khi bật tay) |
| AI4 | DFRobot Gravity DO | hiệu chuẩn bằng nút **Hiệu chuẩn** trên dashboard (đầu dò để ngoài không khí) |
| PWR1 / PWR2 | quạt chuồng / LED trồng cây | PWM 20 kHz |
| SERVO | máng ăn | đóng 0°, mở 90° (`config.h`) |
| RLY1 / 2 / 3 | bơm tưới 7V / hút khí / sục khí | bơm bật tay tự tắt sau 10 phút |
| RLY7 / 8 | đèn xoay / còi hú | đèn xoay tự bật khi: bể cá thấp, oxy < 3 mg/L, bể tưới cạn, sau giờ kiểm đàn còn thiếu gà |
| Pin mặt trời | **số mô phỏng** (`PV_SIM 1`): sin 6h–18h × mây ngẫu nhiên, đỉnh 30 W | mô hình không nối tấm pin; muốn đo thật: `PV_SIM 0` + INA226 0x41 |
| I2C | BH1750 0x23, SHT31 0x45, INA226 0x40 (ắc quy) | thiếu cảm biến nào thì không gửi số đó, luật liên quan tự bỏ qua |
| OW | DS18B20 trong bể cá (tuỳ chọn) | có thì bù nhiệt cho DO, không có thì lấy 28 °C |

Cực tính mặc định: IR **che tia = nối GND** (break-beam / E18-D80NK ngõ NPN), phao **nước thấp = tiếp điểm đóng**.
Lắp xong mà dashboard báo ngược (ví dụ "bể cạn" khi đầy nước) thì gõ `set phao_inv 1` (IR: `set ir_inv 1`).

## Kiểm thử trên mô hình

1. `info` ở Serial: MCP/BH1750/SHT31/INA = 1, có IP, `mqtt OK`, `time=1`.
2. Dashboard chuyển từ DEMO sang **LIVE**, thẻ Gateway hiện `nntm-xxxxxxxxxxxx`, firmware `nntm-1.0.1`.
3. Từng khu: bật/tắt trên dashboard → relay kêu đúng kênh; kéo LED/quạt → độ sáng/tốc độ đổi.
4. Nhấc phao bể tưới → dashboard "CẠN", bơm không bật được, đèn xoay sáng.
5. Cho vật đi qua cửa chuồng A→B → số gà +1, có thông báo và gà 3D đi vào; B→A → −1; đưa vào rồi rút ra → không đổi.
6. Rút cáp mạng: luật vẫn chạy (quạt theo nhiệt), cắm lại tự kết nối.
