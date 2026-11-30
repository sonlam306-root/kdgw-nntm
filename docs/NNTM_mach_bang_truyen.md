# NNTM trên mạch băng truyền v1 — bộ học sinh

Dùng lại **mạch băng truyền v1 (bản xỏ lỗ)** làm gateway NNTM: rẻ, học sinh tự hàn được. Đếm gà bằng **ESP32-CAM + Pi 5**.
Firmware: `firmware/nntm_bangtruyen/` (gateway), `firmware/nntm_cam/` (camera). Dịch vụ đếm gà: `dashboard/vision/ga_counter.py`.
Dashboard 3D dùng chung với bản KD-GW, không cần sửa.

## Đấu nối

| Cổng trên mạch | Chân ESP32 | Thiết bị NNTM | Ghi chú |
|---|---|---|---|
| J6 (TB6612 kênh A) | 25 / 26 / 27 | Bơm tưới 7V | Băm xung 12V × 7/12 ≈ 7V, **không cần module hạ áp 7V**. Bơm quay ngược thì đảo 2 dây |
| J7 (TB6612 kênh B) | 4 / 16 / 17 | Quạt chuồng + quạt hút 12V, **mắc song song** | Chạy theo nhiệt độ; quạt hút bật thì 2 quạt chạy ≥ 70 % |
| Servo S1 | 18 | Servo SG90 máng ăn | Cắm thẳng (cam = tín hiệu) |
| Servo S2 | 19 | Module MOSFET **D4184** → LED dây 12V | S2 tín hiệu → SIG, S2 GND → GND module. LED (+) nối 12V, LED (−) nối OUT− module. Chỉnh sáng 0–100 % |
| Servo S3 | 23 | Module relay 1 kênh 5V → máy sục khí | S3: 5V → VCC, GND → GND, tín hiệu → IN. Relay COM–NO cắt dây (+) 12V của máy sục |
| Đế HX711 (không cắm HX711) | SCK = 21 | DHT11 DATA | VCC ← chân VCC (3V3) của đế, GND ← GND |
| Đế HX711 | DT = 34 | Quang trở: chân AO | Dùng chung 3V3/GND của đế (dây dupont chia đôi) |
| IR1 (J9) | 36 | Tấm mực nước **bể tưới** (S, +, −) | **Không hàn R1, R3** (điện trở kéo lên làm sai số mực nước). R2 1k giữ nguyên |
| IR2 (J10) | 39 | Tấm mực nước **bể cá** | **Không hàn R4, R6**. R5 1k giữ nguyên |
| J14 (dừng khẩn) | 32 | Nút nhấn thường mở → TẮT/BẬT TỔNG | Bấm: tắt mọi tải, 3 khu sang tay. Bấm lần nữa: bật lại tự động. Giữ 8 s: mở Wi-Fi cấu hình |
| J2 (nút dừng khẩn motor) | — | Nối tắt bằng 1 sợi dây | Không nối thì TB6612 không có nguồn 12V |
| J15 encoder | 35 | Dự phòng | |

**Nguồn:** adapter 12V → J1. Chỉ cần **1 module LM2596** chỉnh 5,1V cấp **cả J5 (5V logic) và J4 (5V servo)** — SG90, D4184 và relay 1 kênh ăn ít dòng, bỏ được XL4015.
LED dây 5050: chỉ dùng 1–1,5 m (khoảng 1,5 A).

## Cấu hình Wi-Fi bằng điện thoại (không gán trong firmware)

**Gateway** — Wi-Fi `NNTM-GW-xxxx`, mật khẩu `kimdong1`:
1. Lần đầu bật (chưa có Wi-Fi) gateway tự phát Wi-Fi này. Điện thoại vào Wi-Fi đó → trang cấu hình tự hiện (hoặc mở `http://192.168.4.1`).
2. **Configure WiFi**: chọn Wi-Fi tại nơi đặt mô hình (Wi-Fi phát của Pi 5 hoặc Wi-Fi trường), nhập mật khẩu.
   Ô **MQTT server**: IP Pi 5 (Wi-Fi phát của Pi: `10.42.0.1`), user `nntm`, mật khẩu GW_PASS — xem `sudo nntm-dashboard info` trên Pi. **Save** → gateway khởi động lại và nối mạng.
3. **Đổi chỗ đặt mô hình:** gateway không vào được Wi-Fi cũ quá 60 giây thì **tự phát lại** `NNTM-GW-xxxx`, làm lại bước 2. Trong lúc đó luật tự động vẫn chạy (tưới, quạt, sục khí…).
4. Mở trang cấu hình bất cứ lúc nào: giữ nút **BOOT** trên ESP32 5 giây, hoặc giữ nút J14 8 giây.

**Camera** — Wi-Fi `NNTM-CAM-xxxx`, mật khẩu `kimdong1`: cấu hình giống trên (chỉ có Wi-Fi). Đổi Wi-Fi: **rút–cắm nguồn camera 3 lần liên tiếp** (mỗi lần dưới 5 giây), hoặc để nó tự mở sau 60 giây không vào được Wi-Fi cũ.
Camera phải vào **cùng mạng với Pi 5**. Kiểm tra: mở `http://nntm-cam.local/` trên điện thoại cùng mạng.

## Đếm gà bằng camera

- ESP32-CAM gắn **phía trên lối cửa chuồng, nhìn thẳng xuống** (cao 15–25 cm trên mô hình), nguồn 5V riêng ≥ 1 A.
- Pi 5 chạy `nntm-vision`: tách vật chuyển động, kẻ **2 vạch ảo** A (ngoài) và B (trong). Đi A → B = vào, B → A = ra, quay đầu giữa 2 vạch = không đếm. Mỗi lần đếm gửi lệnh `{"cmd":"ga","dir":"vao"|"ra"}` xuống gateway; gateway giữ số gà (lưu khi mất điện).
- Căn chỉnh: tab **Chăn nuôi** trên dashboard có khung **Camera cửa chuồng** vẽ sẵn 2 vạch. Sửa `/opt/nntm-dashboard/data/vision.json` trên Pi rồi `sudo systemctl restart nntm-vision`:
  - `url`: `http://nntm-cam.local/stream` (hoặc IP camera)
  - `huong_vao`: gà đi vào chuồng theo chiều nào trong hình: `len`, `xuong`, `trai`, `phai`
  - `vach_a` / `vach_b`: vị trí 2 vạch theo tỉ lệ khung hình (mặc định 0,65 / 0,35 khi `huong_vao` = `len`)
  - `vung`: chỉ xét phần lối cửa (x0, y0, x1, y1 theo tỉ lệ)
- Đếm lệch thì bấm **Đặt lại số gà** trên dashboard.
- Pi cần `python3-opencv` (bộ cài tự cài nếu Pi có Internet lúc cài).

## Khác bản KD-GW

| | KD-GW (bản trưng bày) | Mạch băng truyền (bộ học sinh) |
|---|---|---|
| Đèn xoay, còi hú | có | không — cảnh báo chỉ trên dashboard |
| Nút bấm trạm | 4 nút | 1 nút TẮT/BẬT TỔNG (J14) |
| Quạt chuồng / quạt hút | riêng | chung 1 kênh |
| Bơm 7V | relay + module hạ áp 7V | TB6612 băm xung từ 12V |
| Đếm gà | 2 tia IR (hoặc camera) | camera + Pi 5 |
| Mạng | LAN W5500 hoặc Wi-Fi | Wi-Fi |
