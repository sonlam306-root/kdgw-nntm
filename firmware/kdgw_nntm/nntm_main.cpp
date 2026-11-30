// Toàn bộ firmware nằm ở file .cpp (không qua bước tự sinh prototype của Arduino IDE).
#include <Arduino.h>
#include "config.h"
#include <Wire.h>
#include <SPI.h>
#include <ETH.h>
#include <WiFi.h>
#include <WiFiManager.h>
#include <Preferences.h>
#include <ArduinoJson.h>
#include <Adafruit_MCP23X17.h>
#include <DHT.h>
#include <ESP32Servo.h>
#include <sys/time.h>
#include <math.h>
#include "mqtt_client.h"

// ============================================================ cấu hình (lưu NVS)
struct Cfg {
  uint16_t tuoi[6]; uint8_t nTuoi; uint16_t tuoi_giay;
  uint16_t led_tu, led_den; float as_muc; uint8_t led_min; float muc_thap;
  float quat_t0, quat_t1, hut_t; uint8_t hut_phut;
  uint16_t an[6]; uint8_t nAn; uint8_t an_giay;
  uint16_t ga_tong; uint16_t ga_kiem;
  float do_bat, do_tat; uint8_t suc_phut;
} cfg;

Preferences prefs;
char mqHost[64] = "", mqUser[33] = MQTT_USER_DEF, mqPass[65] = "", mqPrefix[17] = TOPIC_PREFIX_DEF;
uint16_t mqPort = MQTT_PORT_DEF;
bool irBlockedLow = IR_BLOCKED_LOW_DEF, ldrDarkHigh = LDR_DARK_HIGH_DEF;
float mucFullMv[2] = { MUC_FULL_MV_DEF, MUC_FULL_MV_DEF };
char devId[24], tBase[64];

// ============================================================ phần cứng
Adafruit_MCP23X17 mcp; bool mcpOk = false;
DHT dht(PIN_DHT, DHT11); bool dhtOk = false;
Servo feeder;

// ============================================================ trạng thái
struct State {
  bool bom = false, hut = false, an = false, suc = false, den_bao = false, coi = false, khoa_bom = false;
  uint8_t led = 0, quat = 0;
  bool autoTT = true, autoCN = true, autoTS = true;
} st;
static bool stEq(const State &a, const State &b) {
  return a.bom == b.bom && a.hut == b.hut && a.an == b.an && a.suc == b.suc && a.den_bao == b.den_bao && a.coi == b.coi && a.khoa_bom == b.khoa_bom &&
         a.led == b.led && a.quat == b.quat && a.autoTT == b.autoTT && a.autoCN == b.autoCN && a.autoTS == b.autoTS;
}
float anhSang = NAN, tCn = NAN, hCn = NAN, mucTT = NAN, mucTS = NAN;
float doMg = 6.5f, batV = 12.8f, batA = 0, pvW = NAN;   // số mô phỏng
bool lvTT = true, lvTS = true;            // true = đủ nước (mực >= muc_thap)
bool irA = false, irB = false;
int gaTrong = 0; uint32_t gaVao = 0, gaRa = 0;
bool manualBom = false; uint32_t manualBomAt = 0, bomBoostUntil = 0, sucBoostUntil = 0, feedUntil = 0;
bool doLow = false;                       // trễ ngưỡng sục khí
bool timeValid = false;
int lastMinute = -1, lastDay = -1;
bool stateDirty = true, teleNow = false, gaDirty = false; uint32_t gaDirtyAt = 0;

// ============================================================ mạng + MQTT
esp_mqtt_client_handle_t mq = nullptr;
volatile bool mqUp = false, ethUp = false, wifiUp = false;
bool mqStarted = false;
QueueHandle_t cmdQ;
struct CmdMsg { char buf[600]; };
WiFiManager wm; bool portalOn = false;
WiFiManagerParameter *pHost, *pPort, *pUser, *pPass, *pPrefix;

// ------------------------------------------------------------ tiện ích
static uint32_t ms() { return millis(); }
static bool after(uint32_t until) { return until && (int32_t)(ms() - until) >= 0; }
static uint16_t hmToMin(const char *s) { int h = 0, m = 0; sscanf(s, "%d:%d", &h, &m); return (uint16_t)(constrain(h, 0, 23) * 60 + constrain(m, 0, 59)); }
static void minToHm(uint16_t v, char *out) { v = v % 1440; snprintf(out, 8, "%02u:%02u", (unsigned)(v / 60), (unsigned)(v % 60)); }
static void beep(int msDur) { ledcWriteTone(PIN_BUZ, 2700); delay(msDur); ledcWriteTone(PIN_BUZ, 0); }

// ============================================================ cấu hình: mặc định / JSON / NVS
void cfgDefaults() {
  const char *tg[] = {"06:00", "11:00", "16:00"}; cfg.nTuoi = 3; for (int i = 0; i < 3; i++) cfg.tuoi[i] = hmToMin(tg[i]);
  cfg.tuoi_giay = 60; cfg.led_tu = hmToMin("06:00"); cfg.led_den = hmToMin("18:00"); cfg.as_muc = 40; cfg.led_min = 20; cfg.muc_thap = 20;
  cfg.quat_t0 = 28; cfg.quat_t1 = 34; cfg.hut_t = 32; cfg.hut_phut = 5;
  const char *ag[] = {"07:00", "11:00", "17:00"}; cfg.nAn = 3; for (int i = 0; i < 3; i++) cfg.an[i] = hmToMin(ag[i]);
  cfg.an_giay = 3; cfg.ga_tong = 10; cfg.ga_kiem = hmToMin("19:00");
  cfg.do_bat = 4; cfg.do_tat = 6; cfg.suc_phut = 15;
}
static uint8_t timesFrom(JsonVariantConst v, uint16_t *arr) {
  uint8_t n = 0; for (JsonVariantConst x : v.as<JsonArrayConst>()) { if (n >= 6) break; const char *s = x.as<const char *>(); if (s) arr[n++] = hmToMin(s); } return n;
}
// áp dụng một phần cấu hình (giống Object.assign trong sim.js)
void cfgApply(JsonObjectConst c) {
  if (c["tuoi_gio"].is<JsonArrayConst>()) cfg.nTuoi = timesFrom(c["tuoi_gio"], cfg.tuoi);
  if (c["an_gio"].is<JsonArrayConst>()) cfg.nAn = timesFrom(c["an_gio"], cfg.an);
  if (c["led_tu"].is<const char *>()) cfg.led_tu = hmToMin(c["led_tu"]);
  if (c["led_den"].is<const char *>()) cfg.led_den = hmToMin(c["led_den"]);
  if (c["ga_kiem"].is<const char *>()) cfg.ga_kiem = hmToMin(c["ga_kiem"]);
#define NUM(k, lo, hi) if (c[#k].is<float>()) cfg.k = constrain(c[#k].as<float>(), lo, hi);
  NUM(tuoi_giay, 5, 1800) NUM(as_muc, 0, 100) NUM(muc_thap, 0, 100) NUM(led_min, 0, 100) NUM(quat_t0, 10, 45) NUM(quat_t1, 11, 50)
  NUM(hut_t, 10, 50) NUM(hut_phut, 0, 59) NUM(an_giay, 1, 30) NUM(ga_tong, 1, GA_MAX) NUM(do_bat, 0, 15) NUM(do_tat, 0, 20) NUM(suc_phut, 0, 59)
#undef NUM
  if (cfg.quat_t1 <= cfg.quat_t0) cfg.quat_t1 = cfg.quat_t0 + 1;
  if (cfg.do_tat <= cfg.do_bat) cfg.do_tat = cfg.do_bat + 0.5f;
}
void cfgToJson(JsonObject o) {
  char b[8];
  JsonArray a = o["tuoi_gio"].to<JsonArray>(); for (int i = 0; i < cfg.nTuoi; i++) { minToHm(cfg.tuoi[i], b); a.add(b); }
  o["tuoi_giay"] = cfg.tuoi_giay; minToHm(cfg.led_tu, b); o["led_tu"] = b; minToHm(cfg.led_den, b); o["led_den"] = b;
  o["as_muc"] = cfg.as_muc; o["muc_thap"] = cfg.muc_thap; o["led_min"] = cfg.led_min; o["quat_t0"] = cfg.quat_t0; o["quat_t1"] = cfg.quat_t1;
  o["hut_t"] = cfg.hut_t; o["hut_phut"] = cfg.hut_phut;
  JsonArray g = o["an_gio"].to<JsonArray>(); for (int i = 0; i < cfg.nAn; i++) { minToHm(cfg.an[i], b); g.add(b); }
  o["an_giay"] = cfg.an_giay; o["ga_tong"] = cfg.ga_tong; minToHm(cfg.ga_kiem, b); o["ga_kiem"] = b;
  o["do_bat"] = cfg.do_bat; o["do_tat"] = cfg.do_tat; o["suc_phut"] = cfg.suc_phut;
}
void saveCfg() { JsonDocument d; cfgToJson(d.to<JsonObject>()); String s; serializeJson(d, s); prefs.putString("cfg", s); }
void saveModes() { uint8_t m = (st.autoTT ? 1 : 0) | (st.autoCN ? 2 : 0) | (st.autoTS ? 4 : 0); prefs.putUChar("auto", m); }
void loadAll() {
  prefs.begin(PREFS_NS, false);
  cfgDefaults();
  String s = prefs.getString("cfg", "");
  if (s.length()) { JsonDocument d; if (!deserializeJson(d, s)) cfgApply(d.as<JsonObjectConst>()); }
  prefs.getString("host", mqHost, sizeof mqHost); prefs.getString("user", mqUser, sizeof mqUser);
  prefs.getString("pass", mqPass, sizeof mqPass); prefs.getString("prefix", mqPrefix, sizeof mqPrefix);
  if (!mqUser[0]) strcpy(mqUser, MQTT_USER_DEF);
  if (!mqPrefix[0]) strcpy(mqPrefix, TOPIC_PREFIX_DEF);
  mqPort = prefs.getUShort("port", MQTT_PORT_DEF);
  irBlockedLow = prefs.getBool("irlow", IR_BLOCKED_LOW_DEF); ldrDarkHigh = prefs.getBool("ldrdark", LDR_DARK_HIGH_DEF);
  mucFullMv[0] = prefs.getFloat("mucfull0", MUC_FULL_MV_DEF); mucFullMv[1] = prefs.getFloat("mucfull1", MUC_FULL_MV_DEF);
  gaTrong = prefs.getInt("gatrong", cfg.ga_tong);
  uint8_t m = prefs.getUChar("auto", 7); st.autoTT = m & 1; st.autoCN = m & 2; st.autoTS = m & 4;
}

// ============================================================ ngõ ra
void applyOutputs() {
  uint8_t r = 0;
  auto set = [&](int n, bool on) { if (on) r |= (1 << (n - 1)); };
  set(RLY_BOM, st.bom); set(RLY_HUT, st.hut); set(RLY_SUC, st.suc); set(RLY_DENBAO, st.den_bao); set(RLY_COI, st.coi);
  static int16_t lastR = -1;
  if (mcpOk && r != lastR) { mcp.writeGPIOA(r); lastR = r; }
  ledcWrite(PIN_PWR1, st.quat * 255 / 100);
  ledcWrite(PIN_PWR2, st.led * 255 / 100);
  // servo: chỉ cấp xung khi đang đóng/mở, sau đó nhả để không rung
  static bool servoOpen = false; static uint32_t servoIdleAt = 0;
  if (st.an != servoOpen) {
    servoOpen = st.an;
    if (!feeder.attached()) feeder.attach(PIN_SERVO, 500, 2400);
    feeder.write(servoOpen ? SERVO_OPEN_DEG : SERVO_CLOSE_DEG); servoIdleAt = ms() + 800;
  } else if (feeder.attached() && after(servoIdleAt)) { feeder.detach(); servoIdleAt = 0; }
}

// ============================================================ cảm biến (bản giá rẻ) + số mô phỏng
float readMv(int pin) { uint32_t sum = 0; for (int i = 0; i < 16; i++) sum += analogReadMilliVolts(pin); return sum / 16.0f; }
float mucPct(int pin, int k) { float mv = readMv(pin); return constrain(mv / mucFullMv[k] * 100.0f, 0.0f, 100.0f); }

void readSensors() {
  static uint32_t lastDht = 0;
  // ánh sáng: % từ module quang trở (lọc nhẹ cho LED khỏi nháy)
  float mv = readMv(PIN_AI_LDR), pct = constrain(mv / 3300.0f * 100.0f, 0.0f, 100.0f);
  if (ldrDarkHigh) pct = 100 - pct;
  anhSang = isnan(anhSang) ? pct : anhSang + (pct - anhSang) * 0.2f;
  // mực nước: tấm cảm biến, % theo điện áp lúc ngập đầy (trễ 3 % để không bật/tắt liên tục quanh ngưỡng)
  float m1 = mucPct(PIN_AI_MTT, 0), m2 = mucPct(PIN_AI_MTS, 1);
  mucTT = isnan(mucTT) ? m1 : mucTT + (m1 - mucTT) * 0.3f; mucTS = isnan(mucTS) ? m2 : mucTS + (m2 - mucTS) * 0.3f;
  bool tt = lvTT ? mucTT >= cfg.muc_thap : mucTT >= cfg.muc_thap + 3, ts = lvTS ? mucTS >= cfg.muc_thap : mucTS >= cfg.muc_thap + 3;
  if (tt != lvTT || ts != lvTS) { lvTT = tt; lvTS = ts; teleNow = true; stateDirty = true; }
  // DHT11: tối đa 1 lần / 2 s
  if (ms() - lastDht >= 2000) { lastDht = ms(); float t = dht.readTemperature(), h = dht.readHumidity(); if (!isnan(t)) { tCn = t; dhtOk = true; } if (!isnan(h)) hCn = h; }
  // ---- số mô phỏng: oxy, pin mặt trời, ắc quy (dt = 1 s)
  doMg += st.suc ? (7.8f - doMg) * DO_SIM_UP : (2.5f - doMg) * DO_SIM_DOWN;
  doMg = constrain(doMg + random(-10, 11) / 1000.0f, 0.0f, 12.0f);
  static float cloud = 0.8f;
  cloud = constrain(cloud + (random(-100, 101) / 100.0f) * 0.02f, 0.35f, 1.0f);
  struct tm t; time_t now = time(nullptr); localtime_r(&now, &t);
  if (t.tm_year + 1900 >= 2025) {
    float h = t.tm_hour + t.tm_min / 60.0f + t.tm_sec / 3600.0f;
    float sun = (h > 6 && h < 18) ? sinf(PI * (h - 6) / 12) : 0;
    pvW = sun * PV_SIM_MAX_W * cloud;
  } else pvW = NAN;
  float load = (st.bom ? 4.2f : 0) + st.led * 0.12f + st.quat * 0.03f + (st.hut ? 2.4f : 0) + (st.suc ? 3 : 0) + (st.den_bao ? 3 : 0) + 2.5f;
  batA = ((isnan(pvW) ? 0 : pvW) - load) / 12.8f;
  batV = constrain(batV + batA * 0.00012f + (12.85f - batV) * 0.0004f, 11.6f, 13.9f);
}

// ============================================================ DI: nút, phao, đếm gà
uint8_t diStable = 0xFF, diRaw = 0xFF; uint32_t diChangedAt[8];
static bool diLow(uint8_t n) { return !(diStable & (1 << (n - 1))); }   // 1-based: đang nối GND

enum { GA_IDLE, GA_ACTIVE } gaSt = GA_IDLE;
char gaFirst = 0, gaLastClr = 0; bool gaSeenOther = false;

void publishEvt(const char *json);
void onGaEdge(char beam, bool blocked) {
  if (blocked) {
    if (gaSt == GA_IDLE) {
      gaSt = GA_ACTIVE; gaFirst = beam; gaSeenOther = false; gaLastClr = 0;
      char b[48]; snprintf(b, sizeof b, "{\"type\":\"ir\",\"dir\":\"%s\"}", beam == 'A' ? "vao" : "ra"); publishEvt(b);
    } else if (beam != gaFirst) gaSeenOther = true;
  } else gaLastClr = beam;
  if (gaSt == GA_ACTIVE && !irA && !irB) {
    // A che trước, B nhả sau cùng = vào; B che trước, A nhả sau cùng = ra; khác (quay đầu) = bỏ qua
    if (gaSeenOther && gaFirst == 'A' && gaLastClr == 'B') { gaTrong = min(gaTrong + 1, (int)GA_MAX); gaVao++; }
    else if (gaSeenOther && gaFirst == 'B' && gaLastClr == 'A') { gaTrong = max(gaTrong - 1, 0); gaRa++; }
    else { gaSt = GA_IDLE; return; }
    bool vao = gaFirst == 'A';
    char b[64]; snprintf(b, sizeof b, "{\"type\":\"ga\",\"dir\":\"%s\",\"trong\":%d}", vao ? "vao" : "ra", gaTrong); publishEvt(b);
    Serial.printf("[GA] %s chuong -> trong chuong %d\n", vao ? "VAO" : "RA", gaTrong);
    gaDirty = true; gaDirtyAt = ms(); teleNow = true; gaSt = GA_IDLE;
  }
}

void tatTong();
void openPortal();
void onButton(uint8_t n) {
  beep(60);
  if (n == DI_BTN_TT) { if (lvTT) { bomBoostUntil = ms() + cfg.tuoi_giay * 1000UL; Serial.println("[NUT] tuoi 1 luot"); } else beep(400); }
  else if (n == DI_BTN_CN) { feedUntil = ms() + cfg.an_giay * 1000UL; Serial.println("[NUT] cho an"); }
  else if (n == DI_BTN_TS) { sucBoostUntil = ms() + SUC_BOOST_S * 1000UL; Serial.println("[NUT] suc khi 15 phut"); }
  else if (n == DI_BTN_TONG) {
    if (!st.autoTT && !st.autoCN && !st.autoTS && !st.bom && !st.suc && !st.hut && st.quat == 0 && st.led == 0) {
      st.autoTT = st.autoCN = st.autoTS = true; saveModes(); Serial.println("[NUT] bat lai tu dong 3 khu");
    } else tatTong();
  }
  stateDirty = true;
}

void pollDI() {
  if (!mcpOk) return;
  uint8_t raw = mcp.readGPIOB();
  uint32_t now = ms();
  for (int i = 0; i < 8; i++) {
    uint8_t m = 1 << i;
    if ((raw ^ diRaw) & m) diChangedAt[i] = now;
    if (((raw ^ diStable) & m) && now - diChangedAt[i] >= DI_DEBOUNCE_MS) {
      diStable = (diStable & ~m) | (raw & m);
      int n = i + 1; bool low = !(raw & m);
      if (n == DI_IR_A) { irA = irBlockedLow ? low : !low; onGaEdge('A', irA); }
      else if (n == DI_IR_B) { irB = irBlockedLow ? low : !low; onGaEdge('B', irB); }
      else if (low && n >= DI_BTN_TT && n <= DI_BTN_TONG) onButton(n);
    }
  }
  diRaw = raw;
  // giữ nút TỔNG 8 s → mở Wi-Fi cấu hình
  static uint32_t holdAt = 0;
  if (diLow(DI_BTN_TONG)) { if (!holdAt) holdAt = now ? now : 1; else if (now - holdAt > 8000 && !portalOn) { beep(600); openPortal(); } }
  else holdAt = 0;
}

// ============================================================ luật tự động (khớp public/sim.js)
static bool inWindow(const uint16_t *list, uint8_t n, float nowMin, float durMin) {
  for (int i = 0; i < n; i++) { float d = nowMin - list[i]; if (d >= 0 && d < durMin) return true; } return false;
}
void tatTong() {
  st.autoTT = st.autoCN = st.autoTS = false; manualBom = false; bomBoostUntil = sucBoostUntil = 0;
  st.bom = st.hut = st.suc = st.coi = false; st.led = st.quat = 0; saveModes(); stateDirty = true;
  Serial.println("[TONG] tat toan bo tai");
}
void rules() {
  struct tm t; time_t now = time(nullptr); localtime_r(&now, &t);
  timeValid = t.tm_year + 1900 >= 2025;
  float nowMin = t.tm_hour * 60 + t.tm_min + t.tm_sec / 60.0f;
  State old = st;
  // ---- Trồng trọt
  if (st.autoTT) {
    st.bom = timeValid && inWindow(cfg.tuoi, cfg.nTuoi, nowMin, cfg.tuoi_giay / 60.0f);
    bool on = timeValid && nowMin >= cfg.led_tu && nowMin < cfg.led_den;
    st.led = (on && !isnan(anhSang) && anhSang < cfg.as_muc && cfg.as_muc > 0) ? max((int)cfg.led_min, (int)lroundf((cfg.as_muc - anhSang) / cfg.as_muc * 100)) : 0;
  } else {
    if (manualBom && ms() - manualBomAt > PUMP_MANUAL_MAX_S * 1000UL) { manualBom = false; Serial.println("[BOM] bat tay qua 10 phut -> tat"); }
    st.bom = manualBom;
  }
  if (bomBoostUntil) { if (after(bomBoostUntil)) bomBoostUntil = 0; else st.bom = true; }
  st.khoa_bom = !lvTT;
  if (st.khoa_bom) { st.bom = false; bomBoostUntil = 0; }      // luôn chặn, kể cả chỉnh tay
  // ---- Chăn nuôi
  if (st.autoCN) {
    if (isnan(tCn)) st.quat = 0;
    else st.quat = tCn < cfg.quat_t0 ? 0 : (uint8_t)constrain(lroundf(40 + (tCn - cfg.quat_t0) / (cfg.quat_t1 - cfg.quat_t0) * 60), 40, 100);
    st.hut = (!isnan(tCn) && tCn >= cfg.hut_t) || (timeValid && t.tm_min < cfg.hut_phut);
    int nm = t.tm_hour * 60 + t.tm_min;
    if (timeValid && nm != lastMinute) for (int i = 0; i < cfg.nAn; i++) if (cfg.an[i] == nm) { feedUntil = ms() + cfg.an_giay * 1000UL; Serial.println("[AN] den gio cho an"); }
  }
  st.an = feedUntil && !after(feedUntil); if (feedUntil && after(feedUntil)) feedUntil = 0;
  // ---- Thủy sản
  if (st.autoTS) {
    if (doMg < cfg.do_bat) doLow = true; else if (doMg > cfg.do_tat) doLow = false;
    st.suc = doLow || (timeValid && t.tm_min < cfg.suc_phut);
  }
  if (sucBoostUntil) { if (after(sucBoostUntil)) sucBoostUntil = 0; else st.suc = true; }
  // ---- đèn báo
  bool missing = timeValid && (t.tm_hour * 60 + t.tm_min) >= cfg.ga_kiem && gaTrong < cfg.ga_tong;
  st.den_bao = !lvTS || doMg < 3 || missing || st.khoa_bom;
  // ---- qua ngày
  if (timeValid && t.tm_yday != lastDay) { if (lastDay >= 0) { gaVao = gaRa = 0; } lastDay = t.tm_yday; }
  lastMinute = t.tm_hour * 60 + t.tm_min;
  if (!stEq(old, st)) stateDirty = true;
}

// ============================================================ MQTT
void topic(char *out, size_t n, const char *kind) { snprintf(out, n, "%s/%s", tBase, kind); }
void pub(const char *kind, const char *payload, int qos, bool retain) {
  if (!mq || !mqUp) return;
  char tp[96]; topic(tp, sizeof tp, kind);
  if (qos) esp_mqtt_client_enqueue(mq, tp, payload, 0, qos, retain, true);
  else esp_mqtt_client_publish(mq, tp, payload, 0, 0, retain);
}
void publishEvt(const char *json) { pub("evt", json, 1, false); }
void stateJson(JsonObject o) {
  o["bom"] = st.bom; o["led"] = st.led; o["quat"] = st.quat; o["hut"] = st.hut; o["an"] = st.an; o["suc"] = st.suc;
  o["den_bao"] = st.den_bao; o["coi"] = st.coi; o["khoa_bom"] = st.khoa_bom;
  JsonObject a = o["auto"].to<JsonObject>(); a["tt"] = st.autoTT; a["cn"] = st.autoCN; a["ts"] = st.autoTS;
}
void publishState() { JsonDocument d; stateJson(d.to<JsonObject>()); char b[320]; serializeJson(d, b, sizeof b); pub("state", b, 1, true); }
static void putNum(JsonObject o, const char *k, float v, int dec) { if (!isnan(v)) o[k] = roundf(v * powf(10, dec)) / powf(10, dec); }
void publishTele() {
  JsonDocument d; JsonObject o = d.to<JsonObject>();
  putNum(o, "anh_sang", anhSang, 0); putNum(o, "t_cn", tCn, 1); putNum(o, "h_cn", hCn, 0); putNum(o, "do", doMg, 2);
  putNum(o, "muc_tt", mucTT, 0); putNum(o, "muc_ts", mucTS, 0);
  o["lv_tt"] = lvTT ? 1 : 0; o["lv_ts"] = lvTS ? 1 : 0; o["ir_a"] = irA ? 1 : 0; o["ir_b"] = irB ? 1 : 0;
  o["ga_trong"] = gaTrong; o["ga_vao"] = gaVao; o["ga_ra"] = gaRa;
  putNum(o, "bat_v", batV, 2); putNum(o, "bat_a", batA, 2); putNum(o, "pv_w", pvW, 1);
  if (wifiUp && !ethUp) o["rssi"] = WiFi.RSSI(); o["up"] = ms() / 1000; o["heap"] = ESP.getFreeHeap();
  char b[512]; serializeJson(d, b, sizeof b); pub("tele", b, 0, false);
}
void publishInfo() {
  JsonDocument d; d["fw"] = FW_VERSION; d["profile"] = "nntm"; d["mac"] = ETH.macAddress();
  d["ip"] = ethUp ? ETH.localIP().toString() : WiFi.localIP().toString(); d["net"] = ethUp ? "lan" : "wifi";
  JsonObject s = d["sensors"].to<JsonObject>(); s["mcp"] = mcpOk; s["dht11"] = dhtOk; s["mo_phong"] = "do,pv_w,bat_v,bat_a";
  char b[400]; serializeJson(d, b, sizeof b); pub("info", b, 0, true);
}

static void mqEvent(void *, esp_event_base_t, int32_t id, void *data) {
  esp_mqtt_event_handle_t e = (esp_mqtt_event_handle_t)data;
  if (id == MQTT_EVENT_CONNECTED) {
    mqUp = true;
    char tp[96]; topic(tp, sizeof tp, "cmd"); esp_mqtt_client_subscribe(mq, tp, 1);
    topic(tp, sizeof tp, "status"); esp_mqtt_client_enqueue(mq, tp, "online", 0, 1, 1, true);
    CmdMsg m; strcpy(m.buf, "{\"cmd\":\"_hello\"}"); xQueueSend(cmdQ, &m, 0);   // info + state gửi từ loop
  } else if (id == MQTT_EVENT_DISCONNECTED) mqUp = false;
  else if (id == MQTT_EVENT_DATA && e->current_data_offset == 0 && e->data_len == e->total_data_len && e->data_len < (int)sizeof(CmdMsg::buf)) {
    CmdMsg m; memcpy(m.buf, e->data, e->data_len); m.buf[e->data_len] = 0; xQueueSend(cmdQ, &m, 0);
  }
}
void startMqtt() {
  if (mqStarted || !mqHost[0]) return;
  static char uri[96], willTopic[96];
  snprintf(uri, sizeof uri, "mqtt://%s:%u", mqHost, mqPort); topic(willTopic, sizeof willTopic, "status");
  esp_mqtt_client_config_t c = {};
  c.broker.address.uri = uri;
  c.credentials.client_id = devId; c.credentials.username = mqUser; c.credentials.authentication.password = mqPass;
  c.session.last_will.topic = willTopic; c.session.last_will.msg = "offline"; c.session.last_will.qos = 1; c.session.last_will.retain = 1;
  c.session.keepalive = 30; c.network.reconnect_timeout_ms = 3000; c.buffer.size = 1024; c.task.stack_size = 6144;
  mq = esp_mqtt_client_init(&c);
  esp_mqtt_client_register_event(mq, MQTT_EVENT_ANY, mqEvent, nullptr);
  esp_mqtt_client_start(mq); mqStarted = true;
  Serial.printf("[MQTT] %s  id=%s  user=%s  prefix=%s\n", uri, devId, mqUser, mqPrefix);
}

void ack(const char *id, bool ok, const char *err) {
  JsonDocument d; if (id && id[0]) d["id"] = id; d["ok"] = ok; if (err) d["err"] = err; stateJson(d["state"].to<JsonObject>());
  char b[400]; serializeJson(d, b, sizeof b); pub("ack", b, 1, false);
}
void handleCmd(const char *raw) {
  JsonDocument d; if (deserializeJson(d, raw)) return;
  const char *id = d["id"] | ""; const char *cmd = d["cmd"] | ""; const char *dev = d["dev"] | "";
  if (!strcmp(cmd, "_hello")) { publishInfo(); publishState(); publishTele(); return; }
  const char *err = nullptr;
  if (dev[0]) {
    bool on = d["on"] | false; int val = constrain((int)(d["val"] | 0), 0, 100);
    if (!strcmp(dev, "bom")) { st.autoTT = false; manualBom = on; manualBomAt = ms(); if (on && !lvTT) err = "Bể tưới cạn – bơm bị khoá"; }
    else if (!strcmp(dev, "led")) { if (st.autoTT) { manualBom = st.bom && !bomBoostUntil; manualBomAt = ms(); } st.autoTT = false; st.led = val; }
    else if (!strcmp(dev, "quat")) { st.autoCN = false; st.quat = val; }
    else if (!strcmp(dev, "hut")) { st.autoCN = false; st.hut = on; }
    else if (!strcmp(dev, "suc")) { st.autoTS = false; st.suc = on; }
    else if (!strcmp(dev, "coi")) st.coi = on;
    else err = "thiết bị lạ";
    saveModes();
  } else if (!strcmp(cmd, "auto")) {
    const char *z = d["zone"] | ""; bool on = d["on"] | true;
    if (!strcmp(z, "tt")) { st.autoTT = on; manualBom = st.bom; manualBomAt = ms(); }
    else if (!strcmp(z, "cn")) st.autoCN = on; else if (!strcmp(z, "ts")) st.autoTS = on; else err = "khu";
    saveModes();
  } else if (!strcmp(cmd, "cho_an")) feedUntil = ms() + cfg.an_giay * 1000UL;
  else if (!strcmp(cmd, "tat_tong")) tatTong();
  else if (!strcmp(cmd, "ga")) {                   // đếm gà bằng camera (Pi 5) thay cho 2 tia IR
    const char *dir = d["dir"] | ""; bool vao = !strcmp(dir, "vao");
    if (!vao && strcmp(dir, "ra")) err = "dir";
    else {
      char b[64]; snprintf(b, sizeof b, "{\"type\":\"ir\",\"dir\":\"%s\"}", vao ? "vao" : "ra"); publishEvt(b);
      if (vao) { gaTrong = min(gaTrong + 1, (int)GA_MAX); gaVao++; } else { gaTrong = max(gaTrong - 1, 0); gaRa++; }
      snprintf(b, sizeof b, "{\"type\":\"ga\",\"dir\":\"%s\",\"trong\":%d}", vao ? "vao" : "ra", gaTrong); publishEvt(b);
      gaDirty = true; gaDirtyAt = ms(); teleNow = true;
    }
  }
  else if (!strcmp(cmd, "dat_ga")) {
    if (d["trong"].is<int>()) gaTrong = constrain(d["trong"].as<int>(), 0, GA_MAX);
    if (d["tong"].is<int>()) { cfg.ga_tong = constrain(d["tong"].as<int>(), 1, GA_MAX); saveCfg(); }
    prefs.putInt("gatrong", gaTrong); teleNow = true;
  } else if (!strcmp(cmd, "cfg")) { cfgApply(d["cfg"].as<JsonObjectConst>()); saveCfg(); }
  else if (!strcmp(cmd, "time")) {
    long ts = d["ts"] | 0L; int tz = d["tz"] | 420;
    if (ts > 1700000000L) {
      struct timeval tv = { (time_t)ts, 0 }; settimeofday(&tv, nullptr);
      char tzs[16]; snprintf(tzs, sizeof tzs, "UTC%+d:%02d", -tz / 60, abs(tz) % 60); setenv("TZ", tzs, 1); tzset();
    } else err = "ts";
  } else if (!strcmp(cmd, "cal_do")) { err = "Bản giá rẻ: oxy là số mô phỏng, không có đầu đo";
  } else if (!strcmp(cmd, "identify")) { beep(150); delay(100); beep(150); }
  else if (!strcmp(cmd, "reboot")) { ack(id, true, nullptr); delay(300); ESP.restart(); }
  else err = "lệnh lạ";
  rules(); applyOutputs(); stateDirty = true;
  ack(id, err == nullptr, err);
}

// ============================================================ mạng
void onNet(arduino_event_id_t ev) {
  switch (ev) {
    case ARDUINO_EVENT_ETH_GOT_IP: ethUp = true; Serial.printf("[LAN] IP %s\n", ETH.localIP().toString().c_str()); break;
    case ARDUINO_EVENT_ETH_DISCONNECTED: ethUp = false; Serial.println("[LAN] mat cap"); break;
    case ARDUINO_EVENT_WIFI_STA_GOT_IP: wifiUp = true; Serial.printf("[WIFI] IP %s\n", WiFi.localIP().toString().c_str()); break;
    case ARDUINO_EVENT_WIFI_STA_DISCONNECTED: wifiUp = false; break;
    default: break;
  }
}
void saveParams() {
  strlcpy(mqHost, pHost->getValue(), sizeof mqHost); mqPort = atoi(pPort->getValue()) ?: MQTT_PORT_DEF;
  strlcpy(mqUser, pUser->getValue(), sizeof mqUser); if (strlen(pPass->getValue())) strlcpy(mqPass, pPass->getValue(), sizeof mqPass);
  strlcpy(mqPrefix, pPrefix->getValue(), sizeof mqPrefix);
  prefs.putString("host", mqHost); prefs.putUShort("port", mqPort); prefs.putString("user", mqUser); prefs.putString("pass", mqPass); prefs.putString("prefix", mqPrefix);
  Serial.println("[CFG] da luu MQTT -> khoi dong lai"); delay(500); ESP.restart();
}
void openPortal() {
  if (portalOn) return;
  static char portBuf[6]; snprintf(portBuf, sizeof portBuf, "%u", mqPort);
  static bool made = false;
  if (!made) {
    made = true;
    pHost = new WiFiManagerParameter("host", "MQTT server (IP Pi 5, Wi-Fi Pi: 10.42.0.1)", mqHost, 63);
    pPort = new WiFiManagerParameter("port", "MQTT port", portBuf, 5);
    pUser = new WiFiManagerParameter("user", "MQTT user", mqUser, 32);
    pPass = new WiFiManagerParameter("pass", "MQTT password (để trống = giữ cũ)", "", 64, "type='password'");
    pPrefix = new WiFiManagerParameter("prefix", "MQTT prefix", mqPrefix, 16);
    wm.addParameter(pHost); wm.addParameter(pPort); wm.addParameter(pUser); wm.addParameter(pPass); wm.addParameter(pPrefix);
    wm.setSaveParamsCallback(saveParams); wm.setSaveConfigCallback(saveParams);
    wm.setTitle(PORTAL_TITLE); wm.setConfigPortalBlocking(false); wm.setConfigPortalTimeout(CONFIG_PORTAL_S);
    wm.setBreakAfterConfig(true);
  }
  char ap[24]; snprintf(ap, sizeof ap, "%s%s", AP_PREFIX, devId + strlen(devId) - 4);
  wm.startConfigPortal(ap, AP_PASSWORD); portalOn = true;
  Serial.printf("[CFG] Wi-Fi cau hinh %s / %s -> http://192.168.4.1\n", ap, AP_PASSWORD);
}

// ============================================================ Serial
void serialCli() {
  static String line;
  while (Serial.available()) {
    char c = Serial.read();
    if (c != '\n' && c != '\r') { if (line.length() < 120) line += c; continue; }
    line.trim(); if (!line.length()) continue;
    String a = line; line = "";
    if (a == "help") Serial.println("info | set host/port/user/pass/prefix <v> | set ir_inv 0/1 | set ldr_inv 0/1 | cal muc_tt | cal muc_ts (luc be DAY) | portal | di | relay <1-8> <0/1> | reboot");
    else if (a == "info") Serial.printf("%s id=%s mqtt=%s:%u %s lan=%d wifi=%d time=%d | sang=%.0f%% (%.0fmV) t=%.1f h=%.0f mucTT=%.0f%% (%.0fmV) mucTS=%.0f%% (%.0fmV) do*=%.2f ga=%d/%d irA=%d irB=%d\n",
      FW_VERSION, devId, mqHost, mqPort, mqUp ? "OK" : "--", ethUp, wifiUp, timeValid, anhSang, readMv(PIN_AI_LDR), tCn, hCn, mucTT, readMv(PIN_AI_MTT), mucTS, readMv(PIN_AI_MTS), doMg, gaTrong, cfg.ga_tong, irA, irB);
    else if (a == "portal") openPortal();
    else if (a == "cal muc_tt" || a == "cal muc_ts") { int k = a.endsWith("tt") ? 0 : 1; float mv = readMv(k ? PIN_AI_MTS : PIN_AI_MTT); if (mv < 100) { Serial.println("tam chua ngap nuoc?"); continue; } mucFullMv[k] = mv; prefs.putFloat(k ? "mucfull1" : "mucfull0", mv); Serial.printf("da luu: day = %.0f mV\n", mv); }
    else if (a == "reboot") ESP.restart();
    else if (a == "di") Serial.printf("DI1..8 (0=noi GND): %d %d %d %d %d %d %d %d\n", diStable & 1, (diStable >> 1) & 1, (diStable >> 2) & 1, (diStable >> 3) & 1, (diStable >> 4) & 1, (diStable >> 5) & 1, (diStable >> 6) & 1, (diStable >> 7) & 1);
    else if (a.startsWith("relay ")) { int n = a.substring(6).toInt(), v = a.substring(a.lastIndexOf(' ') + 1).toInt(); if (mcpOk && n >= 1 && n <= 8) { mcp.digitalWrite(n - 1, v); Serial.printf("RLY%d=%d (luat se ghi de sau 1 s)\n", n, v); } }
    else if (a.startsWith("set ")) {
      int sp = a.indexOf(' ', 4); String k = a.substring(4, sp < 0 ? a.length() : sp), v = sp < 0 ? "" : a.substring(sp + 1);
      if (k == "host") { strlcpy(mqHost, v.c_str(), sizeof mqHost); prefs.putString("host", mqHost); }
      else if (k == "port") { mqPort = v.toInt(); prefs.putUShort("port", mqPort); }
      else if (k == "user") { strlcpy(mqUser, v.c_str(), sizeof mqUser); prefs.putString("user", mqUser); }
      else if (k == "pass") { strlcpy(mqPass, v.c_str(), sizeof mqPass); prefs.putString("pass", mqPass); }
      else if (k == "prefix") { strlcpy(mqPrefix, v.c_str(), sizeof mqPrefix); prefs.putString("prefix", mqPrefix); }
      else if (k == "ir_inv") { irBlockedLow = v.toInt() == 0; prefs.putBool("irlow", irBlockedLow); }
      else if (k == "ldr_inv") { ldrDarkHigh = v.toInt() == 0; prefs.putBool("ldrdark", ldrDarkHigh); }
      else { Serial.println("khoa la"); continue; }
      Serial.println("da luu (MQTT: reboot de ap dung)");
    } else Serial.println("? (go help)");
  }
}

// ============================================================ setup / loop
void setup() {
  Serial.begin(115200); delay(200);
  // ngõ ra công suất an toàn trước tiên
  pinMode(PIN_PWR1, OUTPUT); digitalWrite(PIN_PWR1, LOW); pinMode(PIN_PWR2, OUTPUT); digitalWrite(PIN_PWR2, LOW);
  pinMode(PIN_BUZ, OUTPUT); digitalWrite(PIN_BUZ, LOW);
  ledcAttach(PIN_PWR1, 20000, 8); ledcAttach(PIN_PWR2, 20000, 8); ledcWrite(PIN_PWR1, 0); ledcWrite(PIN_PWR2, 0);
  ledcAttach(PIN_BUZ, 2700, 8);

  uint64_t mac = ESP.getEfuseMac();
  snprintf(devId, sizeof devId, "%s%02X%02X%02X%02X%02X%02X", ID_PREFIX, (uint8_t)mac, (uint8_t)(mac >> 8), (uint8_t)(mac >> 16), (uint8_t)(mac >> 24), (uint8_t)(mac >> 32), (uint8_t)(mac >> 40));
  loadAll();
  snprintf(tBase, sizeof tBase, "%s/dev/%s", mqPrefix, devId);
  Serial.printf("\n=== KD-GW NNTM %s  id %s ===\n", FW_VERSION, devId);

  Wire.begin(PIN_SDA, PIN_SCL, 400000);
  mcpOk = mcp.begin_I2C(0x20, &Wire);
  if (mcpOk) { mcp.writeGPIOA(0); for (int i = 0; i < 8; i++) { mcp.pinMode(i, OUTPUT); mcp.pinMode(8 + i, INPUT_PULLUP); } diRaw = diStable = mcp.readGPIOB(); }
  Adafruit_MCP23X17 mcpB; if (mcpB.begin_I2C(0x21, &Wire)) { mcpB.writeGPIOA(0); for (int i = 0; i < 8; i++) mcpB.pinMode(i, OUTPUT); }  // module relay B: giữ tắt
  dht.begin();
  analogReadResolution(12);
  for (int p : { PIN_AI_LDR, PIN_AI_MTT, PIN_AI_MTS }) analogSetPinAttenuation(p, ADC_11db);
  if (mcpOk) { irA = irBlockedLow ? !(diStable & (1 << (DI_IR_A - 1))) : !!(diStable & (1 << (DI_IR_A - 1))); irB = irBlockedLow ? !(diStable & (1 << (DI_IR_B - 1))) : !!(diStable & (1 << (DI_IR_B - 1))); }
  readSensors();
  Serial.printf("MCP %d  sang %.0f%%  mucTT %.0f%%  mucTS %.0f%%\n", mcpOk, anhSang, mucTT, mucTS);
  if (!mcpOk) Serial.println("!! Khong thay MCP23017 0x20: relay + DI khong chay");
  setenv("TZ", "UTC-7:00", 1); tzset();
  configTzTime("UTC-7:00", "pool.ntp.org", "time.google.com");     // có Internet thì lấy giờ NTP; không có thì server gửi giờ

  cmdQ = xQueueCreate(6, sizeof(CmdMsg));
  Network.onEvent(onNet);
  SPI.begin(W_SCK, W_MISO, W_MOSI);
  ETH.begin(ETH_PHY_W5500, 1, W_CS, W_INT, -1, SPI);
  WiFi.mode(WIFI_STA);
  if (!mqHost[0]) { Serial.println("[CFG] chua co MQTT server -> mo Wi-Fi cau hinh"); openPortal(); }
}

void loop() {
  uint32_t now = ms();
  static uint32_t tDI = 0, tSens = 0, tTele = 0, tRule = 0, netAt = 0; static bool wifiTried = false;
  if (now - tDI >= DI_POLL_MS) { tDI = now; pollDI(); }
  if (portalOn) { wm.process(); if (!wm.getConfigPortalActive()) portalOn = false; }
  // mạng: chờ LAN 10 s, không có thì Wi-Fi đã lưu
  if (!netAt) netAt = now ? now : 1;
  if (!ethUp && !wifiUp && !wifiTried && now - netAt > 10000 && !portalOn) { wifiTried = true; WiFi.begin(); Serial.println("[WIFI] khong co LAN -> thu Wi-Fi da luu"); }
  if ((ethUp || wifiUp) && !mqStarted) startMqtt();
  // không LAN, mất Wi-Fi quá 60 s (đổi chỗ đặt) → tự mở Wi-Fi cấu hình cho điện thoại, vẫn thử nối lại
  static uint32_t lostAt = 0;
  if (ethUp || wifiUp) lostAt = 0; else if (!lostAt) lostAt = now ? now : 1;
  else if (wifiTried && !portalOn && now - lostAt > 70000) { Serial.println("[WIFI] mat mang -> mo Wi-Fi cau hinh"); openPortal(); }
  // lệnh từ MQTT (xử lý trong loop → không tranh I2C với task MQTT)
  CmdMsg m; while (xQueueReceive(cmdQ, &m, 0) == pdTRUE) handleCmd(m.buf);
  if (now - tSens >= SENSOR_MS) { tSens = now; readSensors(); }
  if (now - tRule >= 250) { tRule = now; rules(); applyOutputs(); }
  if (stateDirty && mqUp) { stateDirty = false; publishState(); }
  if ((now - tTele >= TELE_MS || teleNow) && mqUp) { tTele = now; teleNow = false; publishTele(); }
  if (gaDirty && now - gaDirtyAt > 10000) { gaDirty = false; prefs.putInt("gatrong", gaTrong); }
  serialCli();
}
