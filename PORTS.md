# Nông nghiệp thông minh vì tương lai xanh — bảng cổng KD-GW

Phần cứng: **KD-GW-HW-v1.2** (không sửa). Dự án: `nntm`. Trạng thái profile: **đã duyệt (cập nhật danh sách thiết bị 30/11/2026)**.

| Cổng | Loại | Nhãn trên vỏ | Khu | Thiết bị | Nguồn | Ghi chú |
|---|---|---|---|---|---|---|
| AI1 | analog | DP | — | Trống (dự phòng) | — |  |
| AI2 | analog | DP | — | Trống (dự phòng) | — |  |
| AI3 | analog | DP | — | Trống (dự phòng) | — |  |
| AI4 | analog | OXY | Thủy sản | DFRobot Gravity DO – oxy hòa tan (analog) | 3V3 | Đầu dò màng; hiệu chuẩn 1 điểm trong không khí bão hòa; bù nhiệt bằng nhiệt độ nước mặc định 28 °C |
| AI5 | analog | DP | — | Trống (dự phòng) | — |  |
| AI6 | analog | DP | — | Trống (dự phòng) | — |  |
| OW | 1wire | DP | — | Trống (dự phòng) | — |  |
| LOAD | hx711 | DP | — | Trống (dự phòng) | — |  |
| DI1 | digital_in | 1 | Trạm điều khiển | Nút TRỒNG TRỌT | — | Nút nhấn tiếp điểm khô |
| DI2 | digital_in | 2 | Trạm điều khiển | Nút CHĂN NUÔI | — |  |
| DI3 | digital_in | 3 | Trạm điều khiển | Nút THỦY SẢN | — |  |
| DI4 | digital_in | 4 | Trạm điều khiển | Nút TẮT/BẬT TỔNG | — | Nút nấm có khoá |
| DI5 | digital_in | 5 | Chăn nuôi | Cảm biến IR thu-phát (break-beam) A – phía NGOÀI cửa chuồng | 5V (rail) | Ngõ ra NPN cực thu hở; tia cách tia B 4–5 cm |
| DI6 | digital_in | 6 | Chăn nuôi | Cảm biến IR thu-phát (break-beam) B – phía TRONG cửa chuồng | 5V (rail) | A→B = gà vào, B→A = gà ra; không dùng camera |
| DI7 | digital_in | 7 | Trồng trọt | Phao mực nước bể tưới – THẤP | — | Phao từ tiếp điểm khô; THẤP = khóa bơm (chống chạy khô) |
| DI8 | digital_in | 8 | Thủy sản | Phao mực nước bể cá – THẤP | — | Phao từ tiếp điểm khô; THẤP = báo động |
| DI-F | pulse_in | DP | — | Trống (dự phòng) | — |  |
| RS485 | modbus_rtu | DP | — | Trống (dự phòng) | — |  |
| PWR1 | pwm_12v | QUẠT | Chăn nuôi | Quạt thông gió chuồng gà 12V (tốc độ theo nhiệt độ) | 12V PWM |  |
| PWR2 | pwm_12v | LED | Trồng trọt | LED dây trồng cây 12V (độ sáng bù theo ánh sáng) | 12V PWM |  |
| SERVO | servo | MÁNG ĂN | Chăn nuôi | Servo MG90S mở cửa máng ăn tự động | 5V | Mở theo giờ cho ăn |
| I2C | i2c | I2C | — | Hub I2C: BH1750 ánh sáng khu trồng trọt (0x23), SHT31 nhiệt độ/độ ẩm chuồng gà (0x45), INA226 trạm năng lượng (0x40) | 3V3 | Dây I2C ≤ 1.5 m |
| RLY1 | relay | BƠM TƯỚI | Trồng trọt | Máy bơm tưới 7V DC | 7V (buck từ 12V) | Module hạ áp LM2596 chỉnh 7.0 V → COM relay; NO → bơm |
| RLY2 | relay | HÚT KHÍ | Chăn nuôi | Quạt hút khí chuồng gà 12V | 12V |  |
| RLY3 | relay | SỤC KHÍ | Thủy sản | Máy sục khí bể cá | 12V | Bật theo oxy hòa tan + chu kỳ nền |
| RLY4 | relay | DP | — | Trống (dự phòng) | — |  |
| RLY5 | relay | DP | — | Trống (dự phòng) | — |  |
| RLY6 | relay | DP | — | Trống (dự phòng) | — |  |
| RLY7 | relay | ĐÈN BÁO | Trạm điều khiển | Đèn xoay cảnh báo 12V | 12V |  |
| RLY8 | relay | CÒI HÚ | Trạm điều khiển | Còi hú 12V | 12V |  |

Cổng chưa dùng: không có

## Mạng, camera, nguồn

- **LAN:** Switch/router → Raspberry Pi 5 (edge, chạy dashboard + màn hình 7" ở trạm điều khiển) → VPS
- **camera:** Không dùng camera đếm gà (đếm bằng 2 tia IR). Cổng camera của nền tảng vẫn để trống cho mục đích khác
- **power:** Pin mặt trời 12V 30W → bộ sạc 10A → ắc quy 12V 7Ah → cầu chì → jack 12V gateway + nguồn 12V cho tải qua relay; nhánh 7V cho bơm tưới qua module hạ áp LM2596
