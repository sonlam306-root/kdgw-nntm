// ===== KD-GW-HW-v1.2 · profile NNTM (Nông nghiệp thông minh vì tương lai xanh) =====
// Phần cứng đã đóng băng: chân dưới đây lấy đúng HARDWARE.md, KHÔNG sửa trừ khi đổi bản phần cứng.
#pragma once

#define FW_VERSION        "nntm-1.2.0"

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
#define PIN_AI_LDR  32      // AI1 · quang trở (module LDR, chân AO)
#define PIN_AI_MTT  33      // AI2 · tấm mực nước bể tưới
#define PIN_AI_MTS  34      // AI3 · tấm mực nước bể cá
#define PIN_DHT     4       // cổng OW (DQ) · DHT11 (mạch đã có điện trở kéo lên 4.7k)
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

// Cực tính IR (đổi qua Serial "set ir_inv 0/1"): module FC-51 có vật → OUT xuống 0 → IR_BLOCKED_LOW = 1
#define IR_BLOCKED_LOW_DEF   1
// Module quang trở thường: càng TỐI điện áp AO càng CAO → LDR_DARK_HIGH = 1 (đảo: "set ldr_inv 1")
#define LDR_DARK_HIGH_DEF    1
// Tấm mực nước: điện áp khi ngập hết phần vạch (đo thật rồi "cal muc_tt" / "cal muc_ts" lúc bể đầy)
#define MUC_FULL_MV_DEF      1400

// ---- số mô phỏng (bản giá rẻ: không mua đầu đo oxy, không dùng INA226) ----
// Oxy: có sục khí → tăng dần về ~7,8 mg/L; không sục → giảm dần về ~2,5 mg/L (tăng tốc cho dễ quan sát)
#define DO_SIM_UP     0.03f
#define DO_SIM_DOWN   0.004f
// Pin mặt trời: sin 6h–18h × mây ngẫu nhiên; ắc quy: sạc/xả theo pin MT trừ tải đang bật
#define PV_SIM_MAX_W  30.0f

// ---- máng ăn ----
#define SERVO_CLOSE_DEG 0
#define SERVO_OPEN_DEG  90

// ---- an toàn ----
#define PUMP_MANUAL_MAX_S  600   // bơm bật tay tự tắt sau 10 phút (chống tràn)
#define SUC_BOOST_S        900   // nút THỦY SẢN: sục 15 phút
#define GA_MAX             500

// ---- chu kỳ ----
#define TELE_MS     5000
#define SENSOR_MS   1000
#define DI_POLL_MS  5          // đọc DI 200 lần/giây (đếm gà)
#define DI_DEBOUNCE_MS 30
#define CONFIG_PORTAL_S 300
