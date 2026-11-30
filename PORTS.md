# Nông nghiệp thông minh vì tương lai xanh — bảng cổng KD-GW

Phần cứng: **KD-GW-HW-v1.2** (không sửa). Dự án: `nntm`. Trạng thái profile: **đã duyệt (bản giá rẻ cho học sinh 30/11/2026)**.

| Cổng | Loại | Nhãn trên vỏ | Khu | Thiết bị | Nguồn | Ghi chú |
|---|---|---|---|---|---|---|
| AI1 | analog | SÁNG | Trồng trọt | Quang trở (LDR) – AO | 3V3 | Giá rẻ ~8k; 0 % = tối, 100 % = sáng; đặt trên nóc nhà kính, tránh ánh LED |
| AI2 | analog | BỂ TT | Trồng trọt | Tấm mực nước – bể tưới | 3V3 | Giá rẻ ~8k; dựng đứng trong bể, < 20 % = cạn → khoá bơm |
| AI3 | analog | BỂ CÁ | Thủy sản | Tấm mực nước – bể cá | 3V3 | < 20 % = thấp → đèn báo |
| AI4 | analog | DP | — | Trống (dự phòng) | — |  |
| AI5 | analog | DP | — | Trống (dự phòng) | — |  |
| AI6 | analog | DP | — | Trống (dự phòng) | — |  |
| OW | 1wire | NHIỆT ẨM | Chăn nuôi | DHT11 nhiệt + ẩm chuồng gà | 3V3 | Giá rẻ ~25k; DATA vào DQ (đã có điện trở kéo lên 4.7k trên mạch) |
| LOAD | hx711 | DP | — | Trống (dự phòng) | — |  |
| DI1 | digital_in | 1 | Trạm điều khiển | Nút TRỒNG TRỌT | — | Nút nhấn tiếp điểm khô |
| DI2 | digital_in | 2 | Trạm điều khiển | Nút CHĂN NUÔI | — |  |
| DI3 | digital_in | 3 | Trạm điều khiển | Nút THỦY SẢN | — |  |
| DI4 | digital_in | 4 | Trạm điều khiển | Nút TẮT/BẬT TỔNG | — | Nút nấm có khoá |
| DI5 | digital_in | 5 | Chăn nuôi | Module hồng ngoại vật cản FC-51 A – phía NGOÀI cửa chuồng | 3V3 | Giá rẻ ~8k; vặn biến trở để chỉ bắt vật trong lối cửa (~5 cm); có vật = 0 |
| DI6 | digital_in | 6 | Chăn nuôi | Module hồng ngoại vật cản FC-51 B – phía TRONG cửa chuồng | 3V3 | A rồi B = gà vào, B rồi A = gà ra; không dùng camera |
| DI7 | digital_in | DP | — | Trống (dự phòng) | — |  |
| DI8 | digital_in | DP | — | Trống (dự phòng) | — |  |
| DI-F | pulse_in | DP | — | Trống (dự phòng) | — |  |
| RS485 | modbus_rtu | DP | — | Trống (dự phòng) | — |  |
| PWR1 | pwm_12v | QUẠT | Chăn nuôi | Quạt thông gió chuồng gà 12V (tốc độ theo nhiệt độ) | 12V PWM |  |
| PWR2 | pwm_12v | LED | Trồng trọt | LED dây trồng cây 12V (độ sáng bù theo ánh sáng) | 12V PWM |  |
| SERVO | servo | MÁNG ĂN | Chăn nuôi | Servo SG90 mở cửa máng ăn tự động | 5V | Mở theo giờ cho ăn |
| I2C | i2c | DP | — | Trống (dự phòng) | — |  |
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
- **power:** Adapter 12V 5A → jack 12V gateway (cầu chì) + nguồn 12V cho tải qua relay; nhánh 7V cho bơm tưới qua module hạ áp LM2596. Pin mặt trời và ắc quy chỉ có trên mô hình, số liệu là mô phỏng
