/*
  KD-GW-HW-v1.2 · Firmware profile NNTM — Nông nghiệp thông minh vì tương lai xanh (THCS Kim Đồng)
  Board: ESP32 Dev Module (Arduino-ESP32 core 3.x). Thư viện: ArduinoJson 7, Adafruit MCP23017 + BusIO,
         Adafruit SHT31, BH1750 (claws), INA226 (RobTillaart), ESP32Servo, WiFiManager (tzapu), OneWire + DallasTemperature (tuỳ chọn).

  Mạng: LAN W5500 trước, không có cáp LAN thì Wi-Fi (cấu hình qua Wi-Fi KD-GW-xxxx). MQTT dùng esp-mqtt của ESP-IDF
  (QoS 1, LWT, tự kết nối lại, chạy task riêng). Luật tự động chạy NGAY TRÊN GATEWAY, mất mạng vẫn chạy.
  Hợp đồng MQTT + luật: dashboard/README.md và dashboard/public/sim.js (bản tham chiếu, phải cho cùng kết quả).

  Serial 115200: "help" để xem lệnh (đặt MQTT, đảo cực tính IR/phao, thử relay, xem DI…).
*/
// Mã nguồn: nntm_main.cpp (setup/loop), cấu hình chân + mặc định: config.h
