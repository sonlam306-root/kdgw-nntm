// NNTM Dashboard server — Nông nghiệp thông minh (KD-GW, profile NNTM)
//   gateway ESP32 KD-GW  <-MQTT->  broker (nhúng hoặc Mosquitto)  <->  server này  <-Socket.io->  dashboard 3D
//   Pi 5 (tại mô hình) có thể đẩy toàn bộ dữ liệu lên VPS (UPLINK_URL) và nhận lệnh ngược lại.
//
// MQTT ({p} = MQTT_PREFIX, mặc định "nntm"; id gateway = client id, ví dụ nntm-A1B2C3D4E5F6):
//   {p}/dev/{id}/status  "online" | "offline"             retained, LWT
//   {p}/dev/{id}/info    {fw, ip, mac, profile}            retained
//   {p}/dev/{id}/tele    {anh_sang%,t_cn,h_cn,do*,muc_tt%,muc_ts%,lv_tt,lv_ts,ir_a,ir_b,ga_trong,ga_vao,ga_ra,bat_v*,bat_a*,pv_w*,rssi,up}   mỗi 5 s  (* = số mô phỏng ở bản giá rẻ)
//   {p}/dev/{id}/state   {bom,led,quat,hut,an,suc,den_bao,coi,khoa_bom,auto:{tt,cn,ts}}   retained, QoS 1, khi đổi
//   {p}/dev/{id}/evt     {type:"ga", dir:"vao"|"ra", trong} | {type:"ir", dir}   tức thời, QoS 1 (đếm gà)
//   {p}/dev/{id}/ack     {id, ok, err?, state}       state = trạng thái sau lệnh (dashboard cập nhật ngay)
//   {p}/dev/{id}/cmd     server -> gateway:
//        {id, dev:"bom"|"hut"|"suc"|"coi", on} | {id, dev:"led"|"quat", val:0..100}
//        {id, cmd:"auto", zone:"tt"|"cn"|"ts", on} | {id, cmd:"cho_an"} | {id, cmd:"tat_tong"}
//        {id, cmd:"dat_ga", trong?, tong?} | {id, cmd:"cfg", cfg:{...}}   (cfg gửi lại mỗi khi gateway online)
//        {id, cmd:"time", ts, tz} (đặt giờ khi online + mỗi giờ) | {id, cmd:"cal_do"} (hiệu chuẩn DO trong không khí)
import express from 'express';
import http from 'node:http';
import { Server as IOServer } from 'socket.io';
import mqtt from 'mqtt';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const env = process.env;
const PORT = Number(env.PORT || 4100);
const HOST = env.HOST || '127.0.0.1';
const PIN = String(env.CTRL_PIN || '');
const BRAND = env.BRAND_NAME || 'Nông nghiệp thông minh – THCS Kim Đồng';
const DATA_DIR = path.resolve(__dirname, env.DATA_DIR || './data');
const PREFIX = (env.MQTT_PREFIX || 'nntm').replace(/[^A-Za-z0-9_-]/g, '');
const STALE_MS = Number(env.STALE_SEC || 30) * 1000;
const DEMO = env.DEMO === '1';
const TZ_MIN = -new Date().getTimezoneOffset();               // gateway không có Internet (Wi-Fi Pi) vẫn có giờ đúng
const HIST_KEYS = ['anh_sang', 'muc_tt', 'muc_ts', 't_cn', 'h_cn', 'do', 'bat_v', 'pv_w', 'ga_trong'];
const ID_RE = /^[A-Za-z0-9_-]{3,40}$/;
await fs.mkdir(DATA_DIR, { recursive: true });

// luật + cấu hình mặc định lấy từ public/sim.js (cùng một nguồn với chế độ DEMO và firmware tham chiếu)
const simCtx = {}; vm.createContext(simCtx);
vm.runInContext(readFileSync(path.join(__dirname, 'public', 'sim.js'), 'utf8'), simCtx);
const { createSim, DEFAULT_CFG } = simCtx.NNTMSim;

// ---------- lưu trữ JSON nhỏ (ghi nguyên tử) ----------
async function load(name, def) { const f = path.join(DATA_DIR, name); if (!existsSync(f)) return def; try { return JSON.parse(await fs.readFile(f, 'utf8')); } catch { return def; } }
const writing = {};
function store(name, obj) {
  const f = path.join(DATA_DIR, name);
  writing[name] = (writing[name] || Promise.resolve()).then(async () => { await fs.writeFile(f + '.tmp', JSON.stringify(obj)); await fs.rename(f + '.tmp', f); }).catch(e => console.error('save', name, e.message));
}
let cfg = Object.assign(JSON.parse(JSON.stringify(DEFAULT_CFG)), await load('config.json', {}));
let hist = await load('history.json', { min: [] });       // [{ts, anh_sang, t_cn, ...}] trung bình mỗi phút, 24 h
let log = await load('events.json', []);                  // [{ts, lvl, code, msg}] 300 mục gần nhất
let today = await load('today.json', { day: '', vao: 0, ra: 0 });
setInterval(() => { store('history.json', hist); store('events.json', log); store('today.json', today); }, 120000).unref();

// ---------- web + socket (tạo sớm: mọi phần dưới đều phát sự kiện qua io) ----------
const app = express();
app.disable('x-powered-by');
const server = http.createServer(app);
const io = new IOServer(server, { serveClient: true });

// ---------- trạng thái gateway ----------
const gw = { id: env.GW_ID || '', online: false, info: null, tele: null, state: null, ts: 0, source: DEMO ? 'demo' : 'mqtt' };
let acc = null;                                           // cộng dồn trong phút hiện tại
function addHist(t) {
  const m = Math.floor(Date.now() / 60000) * 60000;
  if (!acc || acc.ts !== m) {
    if (acc) { const row = { ts: acc.ts }; let any = false; for (const k of HIST_KEYS) if (acc.n[k]) { row[k] = +(acc.s[k] / acc.n[k]).toFixed(2); any = true; } if (any) { hist.min.push(row); hist.min = hist.min.filter(r => r.ts > Date.now() - 864e5); io.emit('hist', row); } }
    acc = { ts: m, s: {}, n: {} };
  }
  for (const k of HIST_KEYS) if (typeof t[k] === 'number' && isFinite(t[k])) { acc.s[k] = (acc.s[k] || 0) + t[k]; acc.n[k] = (acc.n[k] || 0) + 1; }
}

// ---------- cảnh báo ----------
const active = new Map();                                 // code -> {lvl, msg, since}
const hmOf = s => { const [h, m] = String(s).split(':').map(Number); return h * 60 + m; };
function evalAlerts() {
  const want = new Map(), t = gw.tele;
  if (!gw.online) want.set('offline', ['crit', 'Mất kết nối gateway']);
  if (t && gw.online) {
    if (t.lv_tt === 0) want.set('lv_tt', ['warn', 'Bể tưới cạn – bơm tưới bị khoá']);
    if (t.lv_ts === 0) want.set('lv_ts', ['crit', 'Mực nước bể cá thấp']);
    if (t.do < 3) want.set('do', ['crit', `Oxy hòa tan rất thấp: ${t.do} mg/L`]);
    else if (t.do < cfg.do_bat) want.set('do', ['warn', `Oxy hòa tan thấp: ${t.do} mg/L – đang sục khí`]);
    if (t.t_cn >= 35) want.set('t_cn', ['warn', `Chuồng gà nóng: ${t.t_cn} °C`]);
    if (t.bat_v < 11.8) want.set('bat', ['warn', `Ắc quy yếu: ${t.bat_v} V`]);
    const d = new Date(), nowMin = d.getHours() * 60 + d.getMinutes();
    if (nowMin >= hmOf(cfg.ga_kiem) && t.ga_trong < cfg.ga_tong) want.set('ga', ['warn', `Sau ${cfg.ga_kiem} còn thiếu ${cfg.ga_tong - t.ga_trong} con gà ngoài chuồng`]);
  }
  let changed = false;
  for (const [code, [lvl, msg]] of want) {
    const a = active.get(code);
    if (!a || a.lvl !== lvl) { active.set(code, { lvl, msg, since: a?.since || Date.now() }); changed = true; if (!a) addLog(lvl, code, msg); }
    else if (a.msg !== msg) { a.msg = msg; changed = true; }
  }
  for (const code of [...active.keys()]) if (!want.has(code)) { active.delete(code); changed = true; addLog('ok', code, 'Đã hết: ' + codeName(code)); }
  if (changed) io.emit('alerts', alerts());
}
const codeName = c => ({ offline: 'mất kết nối gateway', lv_tt: 'bể tưới cạn', lv_ts: 'mực nước bể cá thấp', do: 'oxy thấp', t_cn: 'chuồng nóng', bat: 'ắc quy yếu', ga: 'thiếu gà trong chuồng' }[c] || c);
const alerts = () => [...active].map(([code, a]) => ({ code, ...a }));
function addLog(lvl, code, msg) { const e = { ts: Date.now(), lvl, code, msg }; log.push(e); if (log.length > 300) log = log.slice(-300); io.emit('log', e); }

// ---------- nhận dữ liệu (từ MQTT hoặc DEMO) ----------
function onTele(t) {
  gw.tele = t; gw.ts = Date.now();
  if (!gw.online) { gw.online = true; io.emit('gw', gwPub()); }
  const day = new Date().toDateString();
  if (today.day !== day) today = { day, vao: 0, ra: 0 };
  addHist(t); io.emit('tele', t); evalAlerts();
}
function onState(s) { gw.state = s; io.emit('state', s); }
function onEvt(e) {
  io.emit('evt', e);
  if (e.type === 'ga') { if (e.dir === 'vao') today.vao++; else today.ra++; addLog('info', 'ga', `Gà ${e.dir === 'vao' ? 'vào' : 'ra'} chuồng – trong chuồng: ${e.trong}`); io.emit('today', today); }
}
const gwPub = () => ({ id: gw.id, online: gw.online, info: gw.info, source: gw.source, ts: gw.ts });

// ---------- MQTT ----------
let client = null, sendCmd;
const waiting = new Map();                                // cmd id -> resolve
if (DEMO) {
  gw.id = 'nntm-demo'; gw.info = { fw: 'mô phỏng', ip: '-', mac: '-', profile: 'nntm' };
  if (!hist.min.length) {                                  // DEMO: 24 h lịch sử giả để biểu đồ có dữ liệu ngay
    let fake = Date.now() - 864e5; const pre = createSim({ cfg: { ...cfg }, now: () => new Date(fake) }); let a = null;
    for (let i = 0; i < 8640; i++) {
      pre.tick(10); fake += 10000; const m = Math.floor(fake / 60000) * 60000, t = pre.tele();
      if (!a || a.ts !== m) { if (a) { const r = { ts: a.ts }; for (const k of HIST_KEYS) r[k] = +(a[k] / a.n).toFixed(2); hist.min.push(r); } a = { ts: m, n: 0 }; for (const k of HIST_KEYS) a[k] = 0; }
      a.n++; for (const k of HIST_KEYS) a[k] += t[k];
    }
  }
  const sim = createSim({ cfg, emit: (type, p) => (type === 'state' ? onState(p) : type === 'evt' ? onEvt(p) : null) });
  let n = 0;
  setInterval(() => { sim.tick(1); if (++n % 2 === 0) onTele(sim.tele()); }, 1000);
  onState(sim.state());
  sendCmd = async c => sim.cmd(c);
  console.log('[demo] gateway mô phỏng nntm-demo (DEMO=1)');
} else {
  if (env.EMBEDDED_BROKER === '1') { const { startBroker } = await import('./broker.js'); await startBroker(); }
  client = mqtt.connect(env.MQTT_URL || 'mqtt://127.0.0.1:1883', {
    username: env.MQTT_USER || 'nntm-server', password: env.MQTT_PASS || '',
    clientId: 'nntm-server-' + crypto.randomBytes(3).toString('hex'), reconnectPeriod: 3000
  });
  client.on('connect', () => { console.log('[mqtt] connected'); client.subscribe(`${PREFIX}/dev/+/+`); });
  client.on('error', e => console.error('[mqtt]', e.message));
  client.on('message', (topic, buf) => {
    const [p, dev, id, kind] = topic.split('/');
    if (p !== PREFIX || dev !== 'dev' || !ID_RE.test(id) || kind === 'cmd') return;
    if (gw.id && id !== gw.id) return;                    // GW_ID cố định hoặc gateway đầu tiên
    if (!gw.id) { gw.id = id; console.log('[mqtt] gateway', id); }
    const s = buf.toString();
    if (kind === 'status') {
      const on = s === 'online'; if (on === gw.online) return;
      gw.online = on; io.emit('gw', gwPub()); evalAlerts();
      if (on) { sendCmd({ cmd: 'time', ts: Math.floor(Date.now() / 1000), tz: TZ_MIN }).catch(() => {}); sendCmd({ cmd: 'cfg', cfg }).catch(() => {}); }
      return;
    }
    let j; try { j = JSON.parse(s); } catch { return; }
    if (kind === 'info') { gw.info = j; io.emit('gw', gwPub()); }
    else if (kind === 'tele') onTele(j);
    else if (kind === 'state') onState(j);
    else if (kind === 'evt') onEvt(j);
    else if (kind === 'ack') { if (j.state && typeof j.state === 'object') onState(j.state); if (waiting.has(j.id)) { waiting.get(j.id)(j); waiting.delete(j.id); } }
  });
  sendCmd = c => new Promise(res => {
    if (!gw.id || !gw.online || !client.connected) return res({ ok: false, err: 'Gateway chưa kết nối' });
    const id = crypto.randomBytes(4).toString('hex');
    waiting.set(id, res);
    client.publish(`${PREFIX}/dev/${gw.id}/cmd`, JSON.stringify({ id, ...c }), { qos: 1 });
    setTimeout(() => { if (waiting.delete(id)) res({ ok: false, err: 'Gateway không phản hồi' }); }, 5000);
  });
  setInterval(() => { if (gw.online) sendCmd({ cmd: 'time', ts: Math.floor(Date.now() / 1000), tz: TZ_MIN }).catch(() => {}); }, 3600e3).unref();
  setInterval(() => { if (gw.online && Date.now() - gw.ts > STALE_MS) { gw.online = false; io.emit('gw', gwPub()); evalAlerts(); } }, 5000).unref();

  // ---- đẩy lên VPS: chuyển tiếp mọi tin của gateway, nhận lệnh từ VPS
  if (env.UPLINK_URL) {
    const up = mqtt.connect(env.UPLINK_URL, { username: env.UPLINK_USER, password: env.UPLINK_PASS,
      clientId: 'nntm-uplink-' + crypto.randomBytes(3).toString('hex'), reconnectPeriod: 5000 });
    up.on('connect', () => { console.log('[uplink] connected', env.UPLINK_URL); up.subscribe(`${PREFIX}/dev/+/cmd`); });
    up.on('error', e => console.error('[uplink]', e.message));
    client.on('message', (topic, buf, pk) => { if (!topic.endsWith('/cmd') && up.connected) up.publish(topic, buf, { retain: pk.retain, qos: 0 }); });
    up.on('message', (topic, buf) => client.publish(topic, buf, { qos: 1 }));
  }
}
setInterval(evalAlerts, 30000).unref();

// ---------- web ----------
const threeDir = path.dirname(fileURLToPath(import.meta.resolve('three/package.json')));
app.use('/vendor/three', express.static(path.join(threeDir, 'build'), { maxAge: '30d' }));
app.use('/vendor/three-controls', express.static(path.join(threeDir, 'examples', 'js', 'controls'), { maxAge: '30d' }));
app.get('/config.js', (req, res) => res.type('js').send(`window.NNTM_CFG=${JSON.stringify({ brand: BRAND, pin: !!PIN, live: true })};`));
app.get('/api/health', (req, res) => res.json({ ok: true, mqtt: DEMO ? 'demo' : !!client?.connected, gateway: gwPub(), alerts: active.size }));
// ---- camera đếm gà (dashboard/vision/ga_counter.py trên Pi 5): chuyển tiếp hình có vạch kẻ và trạng thái
const VISION = env.VISION_URL || 'http://127.0.0.1:8091';
function proxyVision(path, res, timeout) {
  const r = http.get(VISION + path, up => { res.status(up.statusCode || 502); for (const h of ['content-type', 'content-length']) if (up.headers[h]) res.setHeader(h, up.headers[h]); res.setHeader('cache-control', 'no-store'); up.pipe(res); });
  r.on('error', () => { if (!res.headersSent) res.status(503).json({ ok: false, err: 'Chưa chạy dịch vụ camera đếm gà' }); });
  if (timeout) r.setTimeout(timeout, () => r.destroy());
  res.on('close', () => r.destroy());
}
app.get('/api/cam', (req, res) => proxyVision('/status', res, 3000));
app.get('/cam/jpg', (req, res) => proxyVision('/jpg', res, 5000));
app.get('/cam/stream', (req, res) => proxyVision('/stream', res, 0));
app.get('/api/history.csv', (req, res) => {
  res.type('text/csv').attachment('nntm-lich-su.csv');
  res.send('﻿thoi_gian,' + HIST_KEYS.join(',') + '\n' + hist.min.map(r => [new Date(r.ts).toLocaleString('vi-VN'), ...HIST_KEYS.map(k => r[k])].join(',')).join('\n'));
});
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));

const isLocal = a => /^(::1|127\.|::ffff:127\.)/.test(a || '');
const okPin = p => !PIN || (typeof p === 'string' && p.length === PIN.length && crypto.timingSafeEqual(Buffer.from(p), Buffer.from(PIN)));
const DEVS = new Set(['bom', 'hut', 'suc', 'coi', 'led', 'quat']);
function cleanCmd(c) {
  if (!c || typeof c !== 'object') return null;
  if (c.dev && DEVS.has(c.dev)) return c.dev === 'led' || c.dev === 'quat' ? { dev: c.dev, val: Math.max(0, Math.min(100, Math.round(+c.val || 0))) } : { dev: c.dev, on: !!c.on };
  if (c.cmd === 'auto' && ['tt', 'cn', 'ts'].includes(c.zone)) return { cmd: 'auto', zone: c.zone, on: !!c.on };
  if (c.cmd === 'cho_an' || c.cmd === 'tat_tong' || c.cmd === 'cal_do') return { cmd: c.cmd };
  if (c.cmd === 'dat_ga') { const o = { cmd: 'dat_ga' }; if (Number.isInteger(c.trong) && c.trong >= 0 && c.trong <= 500) o.trong = c.trong; if (Number.isInteger(c.tong) && c.tong >= 1 && c.tong <= 500) o.tong = c.tong; return o; }
  if (c.cmd === 'cfg' && c.cfg && typeof c.cfg === 'object') {
    const out = {}, times = v => Array.isArray(v) && v.length <= 6 && v.every(s => /^([01]\d|2[0-3]):[0-5]\d$/.test(s));
    for (const [k, def] of Object.entries(DEFAULT_CFG)) {
      const v = c.cfg[k]; if (v === undefined) continue;
      if (Array.isArray(def)) { if (times(v)) out[k] = v; }
      else if (typeof def === 'string') { if (/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) out[k] = v; }
      else if (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100000) out[k] = v;
    }
    return { cmd: 'cfg', cfg: out };
  }
  return null;
}
io.on('connection', sock => {
  const local = isLocal(sock.handshake.address);
  sock.emit('snap', { brand: BRAND, gw: gwPub(), tele: gw.tele, state: gw.state, cfg, hist: hist.min, log: log.slice(-60), alerts: alerts(), today, pinNeeded: !!PIN && !local });
  sock.on('cmd', async (msg, cb) => {
    cb = typeof cb === 'function' ? cb : () => {};
    if (!local && !okPin(msg?.pin)) return cb({ ok: false, err: 'Sai mã PIN', pin: true });
    const c = cleanCmd(msg?.c); if (!c) return cb({ ok: false, err: 'Lệnh không hợp lệ' });
    const r = await sendCmd(c);
    if (r.ok) {
      if (c.cmd === 'cfg') { Object.assign(cfg, c.cfg); store('config.json', cfg); io.emit('cfg', cfg); }
      if (c.cmd === 'dat_ga' && c.tong) { cfg.ga_tong = c.tong; store('config.json', cfg); io.emit('cfg', cfg); }
      addLog('info', 'cmd', 'Điều khiển: ' + describe(c));
    }
    cb(r);
  });
});
function describe(c) {
  const n = { bom: 'bơm tưới', hut: 'quạt hút', suc: 'máy sục khí', coi: 'còi hú', led: 'đèn LED', quat: 'quạt chuồng' };
  if (c.dev) return c.val !== undefined ? `${n[c.dev]} ${c.val}%` : `${c.on ? 'bật' : 'tắt'} ${n[c.dev]}`;
  return { auto: `${c.on ? 'tự động' : 'chỉnh tay'} khu ${({ tt: 'trồng trọt', cn: 'chăn nuôi', ts: 'thủy sản' })[c.zone]}`, cho_an: 'cho gà ăn', tat_tong: 'TẮT TỔNG', cal_do: 'hiệu chuẩn đầu đo oxy', dat_ga: 'đặt lại số gà', cfg: 'đổi ngưỡng / lịch' }[c.cmd];
}

server.listen(PORT, HOST, () => console.log(`NNTM Dashboard http://${HOST}:${PORT}  (${DEMO ? 'DEMO' : 'MQTT ' + (env.MQTT_URL || 'mqtt://127.0.0.1:1883')})`));
