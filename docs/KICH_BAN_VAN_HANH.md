# NNTM — Kịch bản vận hành (luật chạy tại gateway)

Sinh từ `profile.json` → `rules`. Gateway chạy các luật này cả khi mất mạng; dashboard chỉ chỉnh ngưỡng/giờ.

| Mã | Khu | Khi | Làm | Chặn |
|---|---|---|---|---|
| TT-bom | Trồng trọt | giờ tưới 06:00, 11:00, 16:00 (mỗi lần 60 s) hoặc nút DI1 | RLY1 BẬT | DI7 phao THẤP → không bật / tắt ngay + cảnh báo |
| TT-led | Trồng trọt | 06:00–18:00 và lux < 2000 | PWR2 = (2000−lux)/2000 × 100 %, tối thiểu 20 %; ngoài giờ tắt |  |
| CN-quat | Chăn nuôi | nhiệt độ chuồng | PWR1 0 % < 28 °C, tăng tuyến tính 40→100 % từ 28→34 °C |  |
| CN-hut | Chăn nuôi | nhiệt độ ≥ 32 °C hoặc 5 phút đầu mỗi giờ | RLY2 BẬT |  |
| CN-an | Chăn nuôi | 07:00, 11:00, 17:00 hoặc nút DI2 | SERVO mở 90° trong 3 s rồi đóng |  |
| CN-dem | Chăn nuôi | chuỗi tia A→B / B→A trong ≤ 1.5 s | số gà trong chuồng +1 / −1 (không âm); 19:00 nếu số gà < tổng đàn → cảnh báo |  |
| TS-suc | Thủy sản | DO < 4 mg/L (tắt khi > 6) hoặc 15 phút mỗi giờ, nút DI3 | RLY3 BẬT |  |
| TS-muc | Thủy sản | DI8 phao THẤP | cảnh báo RLY7 đèn báo + dashboard |  |
| DK-tong | Trạm điều khiển | DI4 nút tổng | tắt toàn bộ tải; RLY8 còi chỉ dùng cho cảnh báo khẩn |  |

## Đếm gà bằng IR (không camera)

- Lối cửa chuồng làm hẹp vừa 1 con (rộng ~ thân gà mô hình); 2 cặp tia cách nhau 4–5 cm, cao ngang thân gà.
- Máy trạng thái: A che → B che → A hở → B hở = **vào**; ngược lại = **ra**. Quá 1.5 s không hoàn tất chuỗi = bỏ qua (gà đứng ở cửa).
- Firmware đọc MCP23017 cổng B 200 lần/giây (chân INT của MCP không nối ra ESP32 trên v1.2 — đủ nhanh cho gà đi qua ≥ 0.2 s).
- Tổng đàn nhập trên dashboard; số trong chuồng không bao giờ âm; nút "đặt lại số gà" trên dashboard.
