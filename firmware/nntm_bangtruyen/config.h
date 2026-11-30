// ===== NNTM chạy trên MẠCH BĂNG TRUYỀN v1 (bản xỏ lỗ) — bộ học sinh =====
// Chân lấy đúng theo mạch băng truyền v1 (ESP32 DevKit, TB6612, đế HX711, 3 cổng servo, 2 cổng IR, encoder, J14).
#pragma once

#define FW_VERSION        "nntm-bt-1.0.0"
#define HW_NAME           "bangtruyen-v1"

// ---- định danh (phải khớp server: MQTT_PREFIX, GW_USER) ----
#define TOPIC_PREFIX_DEF  "nntm"
#define ID_PREFIX         "nntm-"
#define MQTT_USER_DEF     "nntm"
#define MQTT_PORT_DEF     1883
#define MQTT_HOST_HINT    "10.42.0.1"       // gợi ý trong trang cấu hình (Wi-Fi phát của Pi 5)
#define AP_PREFIX         "NNTM-GW-"        // Wi-Fi cấu hình: NNTM-GW-xxxx
#define AP_PASSWORD       "kimdong1"
#define PORTAL_TITLE      "NNTM · Gateway (mạch băng truyền)"
#define PREFS_NS          "nntmbt"

// ---- TB6612 ----
#define PIN_STBY    13
#define PIN_PWMA    25      // kênh A → J6: BƠM TƯỚI
#define PIN_AIN1    26
#define PIN_AIN2    27
#define PIN_PWMB    4       // kênh B → J7: QUẠT CHUỒNG + QUẠT HÚT (mắc song song)
#define PIN_BIN1    16
#define PIN_BIN2    17
// ---- cổng servo S1–S3 (hàng tín hiệu) ----
#define PIN_SERVO   18      // S1: servo SG90 máng ăn
#define PIN_LED     19      // S2: chân SIG module MOSFET D4184 → LED dây trồng cây (PWM)
#define PIN_RELAY   23      // S3: chân IN module relay 1 kênh → máy sục khí
// ---- cảm biến ----
#define PIN_DHT     21      // đế HX711 chân SCK → DATA của DHT11 (module có sẵn điện trở kéo lên)
#define PIN_AI_LDR  34      // đế HX711 chân DT  → AO module quang trở
#define PIN_AI_MTT  36      // cổng IR1 (J9) OUT → S tấm mực nước bể tưới
#define PIN_AI_MTS  39      // cổng IR2 (J10) OUT → S tấm mực nước bể cá
#define PIN_BTN     32      // J14 (cổng dừng khẩn) → nút nhấn TẮT/BẬT TỔNG (nút thường mở, nối GND)
#define PIN_BOOT    0       // nút BOOT trên ESP32: giữ 5 s → mở Wi-Fi cấu hình
// encoder (J15, chân 35): dự phòng

// ---- ngõ ra ----
#define PWM_FREQ_TB   20000     // TB6612: 20 kHz (không nghe tiếng rít)
#define PWM_FREQ_LED  5000
#define PUMP_V        7.0f      // bơm 7V chạy từ 12V bằng băm xung: duty = 7/12
#define SUPPLY_V      12.0f
#define HUT_DUTY      70        // quạt hút bật → 2 quạt chạy ít nhất 70 %
#define RELAY_ACTIVE_LOW_DEF 1  // module relay kích mức THẤP (loại phổ biến). Đổi: "set relay_low 0"

// ---- cảm biến ----
#define LDR_DARK_HIGH_DEF  1     // module quang trở: càng tối AO càng cao (đảo: "set ldr_inv 1")
#define MUC_FULL_MV_DEF    1400  // điện áp tấm mực nước khi ngập đầy ("cal muc_tt" / "cal muc_ts" lúc bể đầy)

// ---- số mô phỏng (không mua đầu đo oxy, không INA226) ----
#define DO_SIM_UP     0.03f
#define DO_SIM_DOWN   0.004f
#define PV_SIM_MAX_W  30.0f

// ---- máng ăn / an toàn ----
#define SERVO_CLOSE_DEG 0
#define SERVO_OPEN_DEG  90
#define PUMP_MANUAL_MAX_S  600
#define GA_MAX             500

// ---- chu kỳ / Wi-Fi ----
#define TELE_MS     5000
#define SENSOR_MS   1000
#define WIFI_LOST_PORTAL_S 60    // mất Wi-Fi quá 60 s → tự mở Wi-Fi cấu hình (luật vẫn chạy, vẫn thử nối lại)
#define CONFIG_PORTAL_S    300
