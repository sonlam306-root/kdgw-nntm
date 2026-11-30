// ===== KD-GW-HW-v1.2 · profile NNTM (Nông nghiệp thông minh vì tương lai xanh) =====
// Phần cứng đã đóng băng: chân dưới đây lấy đúng HARDWARE.md, KHÔNG sửa trừ khi đổi bản phần cứng.
#pragma once

#define FW_VERSION        "nntm-1.0.1"

// ---- định danh (phải khớp server: MQTT_PREFIX, GW_USER) ----
#define TOPIC_PREFIX_DEF  "nntm"
#define ID_PREFIX         "nntm-"
#define MQTT_USER_DEF     "nntm"
#define MQTT_PORT_DEF     1883
#define AP_PREFIX         "KD-GW-"          // Wi-Fi cấu hình: KD-GW-xxxx
#define AP_PASSWORD       "kimdong1"
#define PORTAL_TITLE      "KD-GW · Nông nghiệp thông minh"
#define PREFS_NS          "kdgwnntm"

// ---- chân (KD-GW-HW-v1.2) ----
#define PIN_SDA 21
#define PIN_SCL 22
#define W_SCK 18
#define W_MISO 19
#define W_MOSI 23
#define W_CS 5
#define W_INT 13
#define PIN_AI_DO   35      // AI4 · OXY
#define PIN_OW      4       // 1-Wire (tuỳ chọn: DS18B20 trong bể cá → bù nhiệt cho DO)
#define PIN_PWR1    2       // QUẠT chuồng gà (12V PWM)
#define PIN_PWR2    15      // LED trồng cây (12V PWM)
#define PIN_SERVO   14      // MÁNG ĂN
#define PIN_BUZ     12      // còi báo trên mạch

// ---- MCP23017 0x20: GPA0..7 = RLY1..8, GPB0..7 = DI1..8 (0 = đang nối GND) ----
#define RLY_BOM     1       // máy bơm tưới 7V (qua LM2596)
#define RLY_HUT     2       // quạt hút khí chuồng gà
#define RLY_SUC     3       // máy sục khí bể cá
#define RLY_DENBAO  7       // đèn xoay cảnh báo
#define RLY_COI     8       // còi hú
#define DI_BTN_TT   1       // nút TRỒNG TRỌT: tưới 1 lượt
#define DI_BTN_CN   2       // nút CHĂN NUÔI: cho ăn ngay
#define DI_BTN_TS   3       // nút THỦY SẢN: sục khí 15 phút
#define DI_BTN_TONG 4       // nút TẮT/BẬT TỔNG (giữ 8 s: mở Wi-Fi cấu hình)
#define DI_IR_A     5       // tia IR NGOÀI cửa chuồng
#define DI_IR_B     6       // tia IR TRONG cửa chuồng
#define DI_PHAO_TT  7       // phao bể tưới – THẤP
#define DI_PHAO_TS  8       // phao bể cá – THẤP

// Mặc định cực tính (đổi được qua Serial: "set ir_inv 0/1", "set phao_inv 0/1", lưu NVS)
//  IR break-beam / E18-D80NK ngõ NPN: tia bị che → kéo xuống GND → đọc 0.  IR_BLOCKED_LOW = 1
//  Phao từ tiếp điểm khô lắp sao cho NƯỚC THẤP → tiếp điểm ĐÓNG → đọc 0.  PHAO_LOW_CLOSED = 1
#define IR_BLOCKED_LOW_DEF   1
#define PHAO_LOW_CLOSED_DEF  1

// ---- cảm biến I2C ----
#define ADDR_BH1750  0x23
#define ADDR_SHT31   0x45   // chân ADDR nối VCC
#define ADDR_INA_BAT 0x40   // INA226 phía ắc quy
#define ADDR_INA_PV  0x41   // INA226 phía pin mặt trời (tuỳ chọn, A0 nối VCC). Không có → không báo pv_w
// Pin mặt trời: mô hình không nối tấm pin thật → gateway tự tạo số công suất theo giờ trong ngày (6h–18h, có mây ngẫu nhiên)
#define PV_SIM        1      // 1 = số mô phỏng; 0 = đo bằng INA226 0x41
#define PV_SIM_MAX_W  30.0f  // công suất đỉnh lúc 12h (tấm 30 W)
#define INA_SHUNT_OHM 0.01f // module R010 (8 A). Module R100 thì 0.1 và tối đa 0.8 A
#define INA_MAX_A     8.0f

// ---- oxy hòa tan DFRobot Gravity (SEN0237), hiệu chuẩn 1 điểm ----
#define DO_CAL_MV_DEF   1600   // điện áp trong không khí bão hòa (mặc định của DFRobot) – nên hiệu chuẩn lại
#define DO_CAL_T_DEF    25.0f
#define WATER_T_DEF     28.0f  // nhiệt độ nước khi không có DS18B20
#define DO_MIN_MV       20     // dưới mức này coi như chưa cắm đầu dò

// ---- máng ăn ----
#define SERVO_CLOSE_DEG 0
#define SERVO_OPEN_DEG  90

// ---- an toàn ----
#define PUMP_MANUAL_MAX_S  600   // bơm bật tay tự tắt sau 10 phút (chống tràn)
#define SUC_BOOST_S        900   // nút THỦY SẢN: sục 15 phút
#define LED_LUX_GAIN       0     // lx mà LED đóng góp vào BH1750 ở 100% (0 = cảm biến đặt ngoài vùng LED)
#define GA_MAX             500

// ---- chu kỳ ----
#define TELE_MS     5000
#define SENSOR_MS   1000
#define DI_POLL_MS  5          // đọc DI 200 lần/giây (đếm gà)
#define DI_DEBOUNCE_MS 30
#define CONFIG_PORTAL_S 300
