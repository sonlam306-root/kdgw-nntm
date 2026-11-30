/*
  NNTM · ESP32-CAM (AI-Thinker) quay lối cửa chuồng gà, phát hình MJPEG cho Pi 5 đếm gà (dashboard/vision).
  Board: "AI Thinker ESP32-CAM" (Arduino-ESP32 core 3.x). Thư viện: WiFiManager (tzapu).

  Wi-Fi không gán sẵn: cấu hình bằng điện thoại qua Wi-Fi "NNTM-CAM-xxxx" (mk kimdong1) → http://192.168.4.1
   - lần đầu, hoặc không vào được Wi-Fi đã lưu sau 60 s → tự mở trang cấu hình (vẫn thử nối lại);
   - muốn đổi Wi-Fi: rút/cắm nguồn 3 lần liên tiếp (mỗi lần cách nhau < 5 s) → trang cấu hình mở.
  Địa chỉ: http://nntm-cam.local/  (ảnh: /jpg, luồng: /stream)
*/
#include <Arduino.h>
#include <WiFi.h>
#include <WiFiManager.h>
#include <ESPmDNS.h>
#include <Preferences.h>
#include "esp_camera.h"
#include "esp_http_server.h"

#define FW_VERSION "nntm-cam-1.0.0"
#define AP_PREFIX "NNTM-CAM-"
#define AP_PASSWORD "kimdong1"
#define MDNS_NAME "nntm-cam"
#define LOST_PORTAL_S 60

// AI-Thinker
#define PWDN_GPIO_NUM 32
#define RESET_GPIO_NUM -1
#define XCLK_GPIO_NUM 0
#define SIOD_GPIO_NUM 26
#define SIOC_GPIO_NUM 27
#define Y9_GPIO_NUM 35
#define Y8_GPIO_NUM 34
#define Y7_GPIO_NUM 39
#define Y6_GPIO_NUM 36
#define Y5_GPIO_NUM 21
#define Y4_GPIO_NUM 19
#define Y3_GPIO_NUM 18
#define Y2_GPIO_NUM 5
#define VSYNC_GPIO_NUM 25
#define HREF_GPIO_NUM 23
#define PCLK_GPIO_NUM 22
#define FLASH_LED 4

WiFiManager wm; bool portalOn = false, camOk = false;
Preferences prefs;
httpd_handle_t httpd = nullptr;
char apName[24];

static esp_err_t jpgHandler(httpd_req_t *req) {
  camera_fb_t *fb = esp_camera_fb_get();
  if (!fb) { httpd_resp_send_500(req); return ESP_FAIL; }
  httpd_resp_set_type(req, "image/jpeg"); httpd_resp_set_hdr(req, "Access-Control-Allow-Origin", "*");
  esp_err_t r = httpd_resp_send(req, (const char *)fb->buf, fb->len);
  esp_camera_fb_return(fb); return r;
}
#define BOUNDARY "nntmframe"
static esp_err_t streamHandler(httpd_req_t *req) {
  httpd_resp_set_type(req, "multipart/x-mixed-replace;boundary=" BOUNDARY);
  httpd_resp_set_hdr(req, "Access-Control-Allow-Origin", "*");
  char part[80];
  while (true) {
    camera_fb_t *fb = esp_camera_fb_get();
    if (!fb) { delay(20); continue; }
    int n = snprintf(part, sizeof part, "\r\n--" BOUNDARY "\r\nContent-Type: image/jpeg\r\nContent-Length: %u\r\n\r\n", (unsigned)fb->len);
    esp_err_t r = httpd_resp_send_chunk(req, part, n);
    if (r == ESP_OK) r = httpd_resp_send_chunk(req, (const char *)fb->buf, fb->len);
    esp_camera_fb_return(fb);
    if (r != ESP_OK) break;
  }
  return ESP_OK;
}
static esp_err_t rootHandler(httpd_req_t *req) {
  char html[700];
  snprintf(html, sizeof html,
    "<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width'><title>NNTM camera</title>"
    "<body style='font-family:sans-serif;background:#06101a;color:#e3eef5;margin:12px'><h3>NNTM · camera cửa chuồng gà</h3>"
    "<p>%s · Wi-Fi %s · IP %s · RSSI %d dBm</p><img src='/stream' style='max-width:100%%;border-radius:8px'>"
    "<p>Luồng cho Pi 5: http://%s.local/stream</p>",
    FW_VERSION, WiFi.SSID().c_str(), WiFi.localIP().toString().c_str(), WiFi.RSSI(), MDNS_NAME);
  httpd_resp_set_type(req, "text/html; charset=utf-8");
  return httpd_resp_send(req, html, HTTPD_RESP_USE_STRLEN);
}
void startHttp() {
  if (httpd) return;
  httpd_config_t c = HTTPD_DEFAULT_CONFIG(); c.server_port = 80; c.max_open_sockets = 4; c.lru_purge_enable = true;
  if (httpd_start(&httpd, &c) != ESP_OK) { httpd = nullptr; return; }
  const char *paths[3] = { "/", "/jpg", "/stream" };
  esp_err_t (*fns[3])(httpd_req_t *) = { rootHandler, jpgHandler, streamHandler };
  for (int i = 0; i < 3; i++) { httpd_uri_t u; memset(&u, 0, sizeof u); u.uri = paths[i]; u.method = HTTP_GET; u.handler = fns[i]; httpd_register_uri_handler(httpd, &u); }
}

bool initCamera() {
  camera_config_t c = {};
  c.ledc_channel = LEDC_CHANNEL_0; c.ledc_timer = LEDC_TIMER_0;
  c.pin_d0 = Y2_GPIO_NUM; c.pin_d1 = Y3_GPIO_NUM; c.pin_d2 = Y4_GPIO_NUM; c.pin_d3 = Y5_GPIO_NUM;
  c.pin_d4 = Y6_GPIO_NUM; c.pin_d5 = Y7_GPIO_NUM; c.pin_d6 = Y8_GPIO_NUM; c.pin_d7 = Y9_GPIO_NUM;
  c.pin_xclk = XCLK_GPIO_NUM; c.pin_pclk = PCLK_GPIO_NUM; c.pin_vsync = VSYNC_GPIO_NUM; c.pin_href = HREF_GPIO_NUM;
  c.pin_sccb_sda = SIOD_GPIO_NUM; c.pin_sccb_scl = SIOC_GPIO_NUM; c.pin_pwdn = PWDN_GPIO_NUM; c.pin_reset = RESET_GPIO_NUM;
  c.xclk_freq_hz = 20000000; c.pixel_format = PIXFORMAT_JPEG;
  c.frame_size = FRAMESIZE_VGA; c.jpeg_quality = 12; c.fb_count = psramFound() ? 2 : 1;
  c.fb_location = psramFound() ? CAMERA_FB_IN_PSRAM : CAMERA_FB_IN_DRAM; c.grab_mode = CAMERA_GRAB_LATEST;
  if (esp_camera_init(&c) != ESP_OK) return false;
  sensor_t *s = esp_camera_sensor_get(); if (s) { s->set_vflip(s, 0); s->set_hmirror(s, 0); }
  return true;
}

void openPortal(bool reset) {
  if (portalOn) return;
  if (reset) wm.setConfigPortalTimeout(0);
  wm.startConfigPortal(apName, AP_PASSWORD); portalOn = true;
  Serial.printf("[CFG] Wi-Fi cau hinh %s / %s -> http://192.168.4.1\n", apName, AP_PASSWORD);
}

void setup() {
  Serial.begin(115200); delay(100);
  pinMode(FLASH_LED, OUTPUT); digitalWrite(FLASH_LED, LOW);
  uint8_t mac[6]; WiFi.macAddress(mac);
  snprintf(apName, sizeof apName, "%s%02X%02X", AP_PREFIX, mac[4], mac[5]);
  // rút/cắm nguồn 3 lần liên tiếp → mở trang cấu hình
  prefs.begin("nntmcam", false);
  int boots = prefs.getInt("boots", 0) + 1; prefs.putInt("boots", boots);
  camOk = initCamera();
  Serial.printf("\n=== %s  camera %s ===\n", FW_VERSION, camOk ? "OK" : "LOI");
  WiFi.mode(WIFI_STA); WiFi.setSleep(false); WiFi.setAutoReconnect(true);
  wm.setConfigPortalBlocking(false); wm.setConfigPortalTimeout(0); wm.setConnectTimeout(20);
  wm.setTitle("NNTM · camera chuồng gà"); wm.setShowInfoUpdate(false);
  wm.setSaveConfigCallback([]() { Serial.println("[CFG] da luu Wi-Fi -> khoi dong lai"); delay(800); ESP.restart(); });
  if (boots >= 3 || !wm.getWiFiIsSaved()) { prefs.putInt("boots", 0); openPortal(true); }
  else WiFi.begin();
}

void loop() {
  static uint32_t lostAt = 0, bootClear = 0; static bool mdnsOn = false;
  uint32_t now = millis();
  if (!bootClear && now > 5000) { bootClear = 1; prefs.putInt("boots", 0); }
  if (portalOn) { wm.process(); if (!wm.getConfigPortalActive()) portalOn = false; else if (WiFi.status() == WL_CONNECTED) { wm.stopConfigPortal(); portalOn = false; } }
  if (WiFi.status() == WL_CONNECTED) {
    lostAt = 0;
    if (!mdnsOn) { mdnsOn = MDNS.begin(MDNS_NAME); if (mdnsOn) MDNS.addService("http", "tcp", 80); Serial.printf("[WIFI] %s IP %s -> http://%s.local/stream\n", WiFi.SSID().c_str(), WiFi.localIP().toString().c_str(), MDNS_NAME); }
    if (camOk) startHttp();
  } else {
    if (!lostAt) lostAt = now ? now : 1;
    else if (!portalOn && now - lostAt > LOST_PORTAL_S * 1000UL) openPortal(true);
  }
  delay(10);
}
