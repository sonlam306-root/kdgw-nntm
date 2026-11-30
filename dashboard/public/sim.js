// NNTM — mô phỏng gateway KD-GW chạy profile NNTM (cảm biến giả + đúng các luật trong profile.json → rules).
// Dùng chung cho: dashboard chế độ DEMO (trình duyệt) và tools/fake-gateway.js (Node, qua MQTT).
// Luật ở đây là bản tham chiếu cho firmware thật: firmware phải cho cùng kết quả.
(function (root) {
  'use strict';
  const DEFAULT_CFG = {
    tuoi_gio: ['06:00', '11:00', '16:00'], tuoi_giay: 60,      // TT-bom
    led_tu: '06:00', led_den: '18:00', as_muc: 40, led_min: 20,     // TT-led (ánh sáng %, quang trở)
    muc_thap: 20,                                                // bể tưới / bể cá dưới 20 % = thấp
    quat_t0: 28, quat_t1: 34,                                    // CN-quat
    hut_t: 32, hut_phut: 5,                                      // CN-hut
    an_gio: ['07:00', '11:00', '17:00'], an_giay: 3,             // CN-an
    ga_tong: 10, ga_kiem: '19:00',                               // CN-dem
    do_bat: 4, do_tat: 6, suc_phut: 15                           // TS-suc
  };
  const hm = s => { const [h, m] = String(s).split(':').map(Number); return (h || 0) * 60 + (m || 0); };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100;

  function createSim(opts = {}) {
    const now = opts.now || (() => new Date());
    const emit = opts.emit || (() => {});
    const rnd = opts.random || Math.random;
    const cfg = Object.assign({}, DEFAULT_CFG, opts.cfg || {});
    const st = { bom: false, led: 0, quat: 0, hut: false, an: false, suc: false, den_bao: false, coi: false, khoa_bom: false,
      auto: { tt: true, cn: true, ts: true } };
    const S = { anh_sang: 0, t_cn: 29, h_cn: 70, do: 6.2, muc_tt: 90, muc_ts: 85, lv_tt: 1, lv_ts: 1, ir_a: 0, ir_b: 0,
      ga_trong: Math.round(cfg.ga_tong * 0.6), ga_vao: 0, ga_ra: 0, bat_v: 12.8, bat_a: 0, pv_w: 0, rssi: -58, up: 0 };
    let cloud = 0.8, tankLowFor = 0, fishLowFor = 0, nextGa = 8, feedLeft = 0, manualBom = false;
    let lastMin = -1, dayKey = '', pending = [];
    const stKey = () => JSON.stringify(st);
    let lastSt = stKey();

    function inWindowList(list, nowMin, durMin) { return list.some(t => { const d = nowMin - hm(t); return d >= 0 && d < durMin; }); }

    function sensors(dt, d) {
      const h = d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
      cloud = clamp(cloud + (rnd() - 0.5) * 0.02 * dt, 0.35, 1);
      const sun = h > 6 && h < 18 ? Math.sin(Math.PI * (h - 6) / 12) : 0;
      S.anh_sang = Math.round(Math.min(100, sun * 95 * cloud + rnd() * 2));   // quang trở đặt ngoài vùng LED
      const tAmb = 26.5 + 6.5 * Math.max(0, Math.sin(Math.PI * (h - 8) / 12));
      const cool = st.quat / 100 * 2.2 + (st.hut ? 0.8 : 0);
      S.t_cn = r1(S.t_cn + ((tAmb - cool) - S.t_cn) * 0.02 * dt + (rnd() - 0.5) * 0.05);
      S.h_cn = Math.round(clamp(S.h_cn + ((85 - (S.t_cn - 24) * 3) - S.h_cn) * 0.01 * dt + (rnd() - 0.5) * 0.4, 40, 95));
      // oxy hòa tan: sục khí đẩy về ~7.8, không sục giảm dần về ~2.5 (tăng tốc cho trưng bày)
      S.do = r2(clamp(S.do + (st.suc ? (7.8 - S.do) * 0.03 : (2.5 - S.do) * 0.004) * dt + (rnd() - 0.5) * 0.02, 0, 12));
      // bể tưới (tấm mực nước, %): mỗi giây bơm hạ ~0,33 %, cạn thì "người chăm" đổ đầy sau 60 s
      if (st.bom) S.muc_tt = Math.max(5, S.muc_tt - 0.33 * dt);
      if (S.muc_tt < cfg.muc_thap) { tankLowFor += dt; if (tankLowFor > 60) { S.muc_tt = 95; tankLowFor = 0; } }
      S.muc_tt = Math.round(S.muc_tt * 10) / 10;
      // bể cá: thỉnh thoảng tụt (rò / bay hơi), châm lại sau 45 s
      if (S.muc_ts >= cfg.muc_thap && rnd() < 0.0004 * dt) S.muc_ts = 15;
      if (S.muc_ts < cfg.muc_thap) { fishLowFor += dt; if (fishLowFor > 45) { S.muc_ts = 85; fishLowFor = 0; } }
      S.muc_ts = Math.round(clamp(S.muc_ts + (rnd() - 0.5) * 0.4, 0, 100) * 10) / 10;
      S.lv_tt = S.muc_tt >= cfg.muc_thap ? 1 : 0; S.lv_ts = S.muc_ts >= cfg.muc_thap ? 1 : 0;
      // năng lượng: pin mặt trời 30 W
      S.pv_w = r1(sun * 30 * cloud);
      const load = (st.bom ? 4.2 : 0) + st.led * 0.12 + st.quat * 0.03 + (st.hut ? 2.4 : 0) + (st.suc ? 3 : 0) + (st.den_bao ? 3 : 0) + 2.5;
      S.bat_a = r2((S.pv_w - load) / 12.8);
      S.bat_v = r2(clamp(S.bat_v + S.bat_a * 0.00012 * dt + (12.85 - S.bat_v) * 0.0004 * dt, 11.6, 13.9));
      S.rssi = Math.round(clamp(S.rssi + (rnd() - 0.5) * 2, -75, -48));
    }

    function chickens(dt, d) {
      nextGa -= dt; if (nextGa > 0) return;
      const h = d.getHours() + d.getMinutes() / 60;
      const day = h >= 6 && h < 18;
      nextGa = day ? 10 + rnd() * 25 : 40 + rnd() * 60;
      // ban ngày gà ra sân nhiều hơn, chiều tối về chuồng
      let pIn = day ? 0.45 : 0.85;
      if (S.ga_trong >= cfg.ga_tong) pIn = 0; if (S.ga_trong <= 0) pIn = 1;
      const vao = rnd() < pIn;
      if (!vao && !day && rnd() < 0.85) return; // đêm hiếm khi ra
      passDoor(vao);
    }
    // chuỗi 2 tia giống phần cứng: vào = A→B, ra = B→A (mỗi bước 0,25 s)
    function passDoor(vao) {
      const seq = vao ? [['ir_a', 1], ['ir_b', 1], ['ir_a', 0], ['ir_b', 0]] : [['ir_b', 1], ['ir_a', 1], ['ir_b', 0], ['ir_a', 0]];
      seq.forEach(([k, v], i) => pending.push({ at: i * 0.25, k, v }));
      pending.push({ at: 1.0, done: vao ? 'vao' : 'ra' });
      emit('evt', { type: 'ir', dir: vao ? 'vao' : 'ra' });
    }
    function runPending(dt) {
      if (!pending.length) return;
      pending.forEach(p => { p.at -= dt; });
      while (pending.length && pending[0].at <= 0) {
        const p = pending.shift();
        if (p.k) S[p.k] = p.v;
        if (p.done) {
          if (p.done === 'vao') { S.ga_trong = Math.min(cfg.ga_tong + 5, S.ga_trong + 1); S.ga_vao++; }
          else { S.ga_trong = Math.max(0, S.ga_trong - 1); S.ga_ra++; }
          emit('evt', { type: 'ga', dir: p.done, trong: S.ga_trong });
        }
      }
    }

    function rules(dt, d) {
      const nowMin = d.getHours() * 60 + d.getMinutes();
      const sec = d.getSeconds();
      // ---- Trồng trọt
      if (st.auto.tt) {
        st.bom = inWindowList(cfg.tuoi_gio, nowMin + sec / 60, cfg.tuoi_giay / 60);
        const on = nowMin >= hm(cfg.led_tu) && nowMin < hm(cfg.led_den);
        st.led = on && S.anh_sang < cfg.as_muc ? Math.max(cfg.led_min, Math.round((cfg.as_muc - S.anh_sang) / cfg.as_muc * 100)) : 0;
      } else st.bom = manualBom;
      st.khoa_bom = !S.lv_tt;
      if (st.khoa_bom) st.bom = false;                 // luôn chặn, cả khi chỉnh tay
      // ---- Chăn nuôi
      if (st.auto.cn) {
        st.quat = S.t_cn < cfg.quat_t0 ? 0 : Math.round(clamp(40 + (S.t_cn - cfg.quat_t0) / (cfg.quat_t1 - cfg.quat_t0) * 60, 40, 100));
        st.hut = S.t_cn >= cfg.hut_t || d.getMinutes() < cfg.hut_phut;
        if (nowMin !== lastMin && cfg.an_gio.some(t => hm(t) === nowMin)) feedLeft = cfg.an_giay;
      }
      if (feedLeft > 0) { feedLeft -= dt; st.an = feedLeft > 0; } else st.an = false;
      // ---- Thủy sản
      if (st.auto.ts) {
        const base = d.getMinutes() < cfg.suc_phut;
        if (S.do < cfg.do_bat) st._doLow = true; else if (S.do > cfg.do_tat) st._doLow = false;
        st.suc = base || !!st._doLow;
      }
      // ---- cảnh báo (đèn báo)
      const missing = nowMin >= hm(cfg.ga_kiem) && S.ga_trong < cfg.ga_tong;
      st.den_bao = !S.lv_ts || S.do < 3 || missing || st.khoa_bom;
      // ---- qua ngày: reset đếm vào/ra
      const dk = d.toDateString(); if (dk !== dayKey) { if (dayKey) { S.ga_vao = 0; S.ga_ra = 0; } dayKey = dk; }
      lastMin = nowMin;
    }

    function state() { const o = Object.assign({}, st); delete o._doLow; o.auto = Object.assign({}, st.auto); return o; }
    function tele() { return Object.assign({}, S); }

    function tick(dt) {
      const d = now();
      S.up += dt;
      sensors(dt, d); chickens(dt, d); runPending(dt); rules(dt, d);
      const k = stKey(); if (k !== lastSt) { lastSt = k; emit('state', state()); }
    }

    // lệnh từ dashboard; trả {ok, err?}
    function cmd(c) {
      if (!c || typeof c !== 'object') return { ok: false, err: 'lệnh lạ' };
      const zoneOf = { bom: 'tt', led: 'tt', quat: 'cn', hut: 'cn', suc: 'ts' };
      if (c.cmd === 'auto') { if (!['tt', 'cn', 'ts'].includes(c.zone)) return { ok: false, err: 'khu' }; st.auto[c.zone] = !!c.on; if (c.zone === 'tt') manualBom = st.bom; }
      else if (c.cmd === 'cho_an') { feedLeft = cfg.an_giay; }
      else if (c.cmd === 'dat_ga') {
        if (Number.isInteger(c.trong) && c.trong >= 0 && c.trong <= 500) S.ga_trong = c.trong;
        if (Number.isInteger(c.tong) && c.tong >= 1 && c.tong <= 500) cfg.ga_tong = c.tong;
      }
      else if (c.cmd === 'cfg') { Object.assign(cfg, c.cfg || {}); }
      else if (c.cmd === 'ga') { if (c.dir !== 'vao' && c.dir !== 'ra') return { ok: false, err: 'dir' }; passDoor(c.dir === 'vao'); }
      else if (c.cmd === 'time' || c.cmd === 'cal_do') { /* gateway thật: đặt giờ / lưu điểm hiệu chuẩn DO */ }
      else if (c.cmd === 'tat_tong') { Object.assign(st.auto, { tt: false, cn: false, ts: false }); manualBom = false; Object.assign(st, { bom: false, led: 0, quat: 0, hut: false, suc: false, coi: false }); }
      else if (c.dev) {
        const z = zoneOf[c.dev];
        if (z) st.auto[z] = false;                     // chỉnh tay → khu đó chuyển sang tay
        if (c.dev === 'led' || c.dev === 'quat') st[c.dev] = clamp(Math.round(Number(c.val) || 0), 0, 100);
        else if (c.dev === 'bom') { manualBom = !!c.on; if (manualBom && !S.lv_tt) return { ok: false, err: 'Bể tưới cạn – bơm bị khoá' }; }
        else if (['hut', 'suc', 'coi'].includes(c.dev)) st[c.dev] = !!c.on;
        else return { ok: false, err: 'thiết bị lạ' };
      } else return { ok: false, err: 'lệnh lạ' };
      tick(0);
      return { ok: true };
    }
    return { tick, cmd, tele, state, cfg, passDoor };
  }
  const api = { createSim, DEFAULT_CFG };
  root.NNTMSim = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
