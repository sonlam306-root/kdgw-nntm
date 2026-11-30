// NNTM Dashboard — dữ liệu, giao diện, điều khiển. Chạy LIVE (Socket.io tới server) hoặc DEMO (mô phỏng ngay trong trình duyệt).
(function () {
  'use strict';
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const Z = {
    tong: { n: 'Tổng quan', c: '#47d6a0' },
    tt: { n: 'Trồng trọt', c: '#3cc46a' }, cn: { n: 'Chăn nuôi', c: '#f08a32' }, ts: { n: 'Thủy sản', c: '#3d9bf0' },
    nl: { n: 'Năng lượng', c: '#f2c14e' }, dk: { n: 'Trạm điều khiển', c: '#a888f5' },
    chart: { n: 'Biểu đồ', c: '#8fd3ff' }, log: { n: 'Nhật ký', c: '#8ba5b7' }
  };
  const METRICS = {
    anh_sang: { n: 'Ánh sáng khu trồng', u: '%', z: 'tt', d: 0, line: c => c.as_muc, lineN: 'ngưỡng bật LED' },
    muc_tt: { n: 'Mực nước bể tưới', u: '%', z: 'tt', d: 0, line: c => c.muc_thap, lineN: 'thấp – khoá bơm' },
    muc_ts: { n: 'Mực nước bể cá', u: '%', z: 'ts', d: 0, line: c => c.muc_thap, lineN: 'thấp – báo động' },
    t_cn: { n: 'Nhiệt độ chuồng gà', u: '°C', z: 'cn', d: 1, line: c => c.quat_t0, lineN: 'quạt bắt đầu chạy' },
    h_cn: { n: 'Độ ẩm chuồng gà', u: '%', z: 'cn', d: 0 },
    ga_trong: { n: 'Gà trong chuồng', u: 'con', z: 'cn', d: 0, line: c => c.ga_tong, lineN: 'tổng đàn' },
    do: { n: 'Oxy hòa tan bể cá', u: 'mg/L', z: 'ts', d: 2, line: c => c.do_bat, lineN: 'ngưỡng bật sục khí' },
    pv_w: { n: 'Công suất pin mặt trời', u: 'W', z: 'nl', d: 1 },
    bat_v: { n: 'Điện áp ắc quy', u: 'V', z: 'nl', d: 2 }
  };
  const KPI = ['anh_sang', 't_cn', 'ga_trong', 'do', 'pv_w', 'bat_v'];
  const D = { tele: {}, state: { auto: {} }, cfg: {}, gw: {}, hist: [], log: [], alerts: [], today: { vao: 0, ra: 0 }, live: false, pinNeeded: false };
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const num = (v, d = 1) => (typeof v === 'number' && isFinite(v)) ? v.toFixed(d).replace('.', ',') : '–';
  const hhmm = ts => new Date(ts).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  const onoff = v => v ? '<span class="ok">BẬT</span>' : '<span style="color:var(--mut)">TẮT</span>';

  // ================================================================ 3D
  let twin = null;
  try { twin = window.createTwin($('#scene'), { onPick: z => select(z) }); }
  catch (e) { console.error(e); $('#scene').innerHTML = '<div style="padding:40px;color:var(--mut)">Trình duyệt không bật được WebGL – vẫn xem số liệu ở bên phải.</div>'; }

  // ================================================================ giao diện tĩnh
  const VIEW_LIST = ['tong', 'tt', 'cn', 'ts', 'nl', 'dk'];
  $('#views').innerHTML = VIEW_LIST.map(v => `<button data-v="${v}" class="${v === 'tong' ? 'on' : ''}"><span class="sw" style="background:${Z[v].c}"></span>${Z[v].n}</button>`).join('');
  $('#views').addEventListener('click', e => { const b = e.target.closest('button'); if (b) select(b.dataset.v); });
  const TABS = ['tong', 'tt', 'cn', 'ts', 'nl', 'chart', 'log'];
  const TAB_N = { tong: 'Tổng quan', tt: 'Trồng trọt', cn: 'Chăn nuôi', ts: 'Thủy sản', nl: 'Năng lượng', chart: 'Biểu đồ', log: 'Nhật ký' };
  $('#tabs').innerHTML = TABS.map(t => `<button class="tab" data-t="${t}" style="--c:${Z[t].c}"><span class="sw"></span>${TAB_N[t]}</button>`).join('');
  $('#tabs').addEventListener('click', e => { const b = e.target.closest('.tab'); if (!b) return; if (VIEW_LIST.includes(b.dataset.t)) select(b.dataset.t); else showTab(b.dataset.t); });
  let tab = 'tong';
  function showTab(t) {
    tab = t; $$('.tab').forEach(b => b.classList.toggle('on', b.dataset.t === t)); $$('.pane').forEach(p => p.classList.toggle('on', p.id === 'p-' + t));
    if (t === 'chart') drawChart(); if (t === 'log') renderLog();
  }
  function select(z) {
    if (z === 'dk') z = 'nl';  // trạm điều khiển nằm chung tab Năng lượng & Trạm
    if (twin && VIEW_LIST.includes(z)) twin.fly(z);
    $$('#views button').forEach(b => b.classList.toggle('on', b.dataset.v === z));
    if (TABS.includes(z)) showTab(z);
  }

  const sw = (attr, c) => `<label class="sw2" style="--c:${c}"><input type="checkbox" ${attr}><i></i></label>`;
  const autoSw = z => `<span class="auto">Tự động ${sw(`data-auto="${z}"`, Z[z].c)}</span>`;
  $('#p-tong').innerHTML = `
    <div class="zsum">
      ${['tt', 'cn', 'ts', 'nl'].map(z => `<button class="zs" data-go="${z}" style="--c:${Z[z].c}"><span class="t">${Z[z].n}</span><span data-b="mode_${z}"></span><span class="m" data-b="sum_${z}"></span></button>`).join('')}
    </div>
    <div class="card" style="margin-top:10px"><h3>Cảnh báo đang có <span data-b="al_n"></span></h3><div data-b="alerts"></div></div>
    <div class="card"><h3>Gateway</h3><div data-b="gwinfo" style="font-size:12.5px;line-height:1.7"></div></div>`;
  $('#p-tt').innerHTML = `
    <div class="zh" style="--c:${Z.tt.c}"><h2>Trồng trọt</h2><span class="sp"></span>${autoSw('tt')}</div>
    <div class="mets">
      <div class="met"><div class="l">Ánh sáng (quang trở)</div><div class="v" data-b="lux"></div><div class="s" data-b="lux_s"></div></div>
      <div class="met"><div class="l">Bể tưới (tấm mực nước)</div><div class="v" data-b="lv_tt"></div><div class="s" data-b="lv_tt_s"></div></div>
    </div>
    <div class="card" style="margin-top:10px;--c:${Z.tt.c}"><h3>Điều khiển</h3>
      <div class="row"><div class="nm">Máy bơm tưới 7V<small data-b="bom_s">RLY1</small></div><span class="val" data-b="bom"></span>${sw('data-dev="bom"', Z.tt.c)}</div>
      <div class="row"><div class="nm">Đèn LED trồng cây<small>PWR2 · độ sáng</small></div><input type="range" min="0" max="100" step="5" data-dev="led"><span class="val" data-b="led"></span></div>
    </div>
    <div class="card"><h3>Lịch tự động <button class="btn" data-open-cfg style="padding:2px 8px;font-size:11.5px">Sửa</button></h3><div class="sched" data-b="sch_tt"></div></div>`;
  $('#p-cn').innerHTML = `
    <div class="zh" style="--c:${Z.cn.c}"><h2>Chăn nuôi</h2><span class="sp"></span>${autoSw('cn')}</div>
    <div class="mets">
      <div class="met wide"><div class="l">Gà trong chuồng</div><div class="v" style="font-size:30px" data-b="ga"></div>
        <div class="s" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap" data-b="ga_s"></div></div>
      <div class="met"><div class="l">Nhiệt độ chuồng</div><div class="v" data-b="t_cn"></div></div>
      <div class="met"><div class="l">Độ ẩm chuồng</div><div class="v" data-b="h_cn"></div></div>
    </div>
    <div class="card" style="margin-top:10px;--c:${Z.cn.c}"><h3>Điều khiển</h3>
      <div class="row"><div class="nm">Quạt thông gió<small>PWR1 · tốc độ</small></div><input type="range" min="0" max="100" step="5" data-dev="quat"><span class="val" data-b="quat"></span></div>
      <div class="row"><div class="nm">Quạt hút khí<small>RLY2</small></div><span class="val" data-b="hut"></span>${sw('data-dev="hut"', Z.cn.c)}</div>
      <div class="row"><div class="nm">Máng ăn tự động<small data-b="an_s">Servo MG90S</small></div><button class="btn pri" data-cmd="cho_an" style="--c:${Z.cn.c}">Cho ăn ngay</button></div>
      <div class="row"><div class="nm">Số gà<small>Khi đếm lệch: nhập lại số gà thực tế</small></div><button class="btn" data-cmd="dat_ga">Đặt lại số gà</button></div>
    </div>
    <div class="card" id="camCard"><h3>Camera cửa chuồng <span data-b="cam_s"></span></h3><div id="camBox" class="empty">Camera đếm gà chỉ có khi chạy trên Pi 5 cùng ESP32-CAM.</div></div>
    <div class="card"><h3>Lịch tự động <button class="btn" data-open-cfg style="padding:2px 8px;font-size:11.5px">Sửa</button></h3><div class="sched" data-b="sch_cn"></div></div>`;
  $('#p-ts').innerHTML = `
    <div class="zh" style="--c:${Z.ts.c}"><h2>Thủy sản</h2><span class="sp"></span>${autoSw('ts')}</div>
    <div class="mets">
      <div class="met wide"><div class="l">Oxy hòa tan · <span style="color:var(--warn)">số mô phỏng</span></div><div class="v" data-b="do"></div><div data-b="do_bar"></div></div>
      <div class="met wide"><div class="l">Mực nước bể cá (tấm mực nước)</div><div class="v" data-b="lv_ts"></div></div>
    </div>
    <div class="card" style="margin-top:10px;--c:${Z.ts.c}"><h3>Điều khiển</h3>
      <div class="row"><div class="nm">Máy sục khí<small>RLY3</small></div><span class="val" data-b="suc"></span>${sw('data-dev="suc"', Z.ts.c)}</div>
    </div>
    <div class="card"><h3>Lịch tự động <button class="btn" data-open-cfg style="padding:2px 8px;font-size:11.5px">Sửa</button></h3><div class="sched" data-b="sch_ts"></div></div>`;
  $('#p-nl').innerHTML = `
    <div class="zh" style="--c:${Z.nl.c}"><h2>Năng lượng</h2></div>
    <div class="mets">
      <div class="met"><div class="l">Pin mặt trời</div><div class="v" data-b="pv_w"></div><div class="s" data-b="pv_s"></div></div>
      <div class="met"><div class="l">Ắc quy 12V · <span style="color:var(--warn)">mô phỏng</span></div><div class="v" data-b="bat_v"></div><div class="s" data-b="bat_a"></div></div>
    </div>
    <div class="zh" style="--c:${Z.dk.c};margin-top:16px"><h2>Trạm điều khiển</h2></div>
    <div class="card" style="--c:${Z.dk.c}">
      <div class="row"><div class="nm">Đèn xoay cảnh báo<small data-b="den_s">RLY7 · tự bật khi có sự cố</small></div><span class="val" data-b="den_bao"></span></div>
      <div class="row"><div class="nm">Còi hú<small>RLY8 · chỉ bật tay khi khẩn cấp</small></div><span class="val" data-b="coi"></span>${sw('data-dev="coi"', Z.dk.c)}</div>
      <div class="row"><div class="nm">Tắt toàn bộ tải<small>Giống nút TẮT/BẬT TỔNG trên bàn điều khiển</small></div><button class="btn danger" data-cmd="tat_tong">TẮT TỔNG</button></div>
    </div>
    <div class="card"><h3>Kết nối</h3><div data-b="net" style="font-size:12.5px;line-height:1.7"></div></div>`;
  $('#p-chart').innerHTML = `<div class="mtabs" id="mtabs">${Object.entries(METRICS).map(([k, m]) => `<button data-m="${k}" style="--c:${Z[m.z].c}">${m.n}</button>`).join('')}</div>
    <div class="card"><h3><span id="chT"></span><span id="chV" style="color:var(--fg)"></span></h3><div class="chartbox"><canvas id="chart"></canvas></div>
    <div style="display:flex;justify-content:space-between;margin-top:8px;font-size:12px;color:var(--mut)"><span>24 giờ qua · trung bình mỗi phút</span><a id="csv" href="/api/history.csv" style="color:var(--accent)">Tải CSV</a></div></div>`;
  $('#p-log').innerHTML = `<div class="log" id="logList"></div>`;
  $('#kpis').innerHTML = KPI.map(k => `<button class="kpi" data-m="${k}" style="--c:${Z[METRICS[k].z].c}"><span class="l">${METRICS[k].n}</span><span class="v" data-b="k_${k}"></span><canvas width="140" height="52"></canvas></button>`).join('');
  $('#kpis').addEventListener('click', e => { const b = e.target.closest('.kpi'); if (b) { metric = b.dataset.m; showTab('chart'); } });
  $('#p-tong').addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) select(b.dataset.go); });
  let metric = 'anh_sang';
  $('#mtabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { metric = b.dataset.m; drawChart(); } });
  $('#bAlerts').onclick = () => { select('tong'); };

  // ================================================================ bindings
  const st = () => D.state || {}, te = () => D.tele || {}, cf = () => D.cfg || {};
  const zoneMode = z => st().auto && st().auto[z] === false ? '<span class="chip m">CHỈNH TAY</span>' : '<span class="chip a">TỰ ĐỘNG</span>';
  const B = {
    mode_tt: () => zoneMode('tt'), mode_cn: () => zoneMode('cn'), mode_ts: () => zoneMode('ts'), mode_nl: () => '',
    sum_tt: () => `<span>Ánh sáng</span>${num(te().anh_sang, 0)}% <span>LED</span>${st().led ?? 0}% <span>Bơm</span>${onoff(st().bom)} <span>Bể</span>${te().lv_tt === 0 ? '<b class="warn">CẠN</b>' : 'đủ'}`,
    sum_cn: () => `<span>Gà</span>${te().ga_trong ?? '–'}/${cf().ga_tong ?? '–'} <span>Nhiệt</span>${num(te().t_cn)} °C <span>Quạt</span>${st().quat ?? 0}% <span>Hút</span>${onoff(st().hut)}`,
    sum_ts: () => `<span>Oxy</span>${num(te().do, 2)} mg/L <span>Sục</span>${onoff(st().suc)} <span>Mực nước</span>${te().lv_ts === 0 ? '<b class="crit">THẤP</b>' : 'đủ'}`,
    sum_nl: () => `<span>Pin MT</span>${num(te().pv_w)} W <span>Ắc quy</span>${num(te().bat_v, 2)} V <span>Đèn báo</span>${onoff(st().den_bao)}`,
    al_n: () => D.alerts.length ? `<span class="crit">${D.alerts.length}</span>` : '',
    alerts: () => D.alerts.length ? D.alerts.map(a => `<div class="al ${a.lvl}"><i></i><div>${esc(a.msg)}<div style="font-size:11.5px;color:var(--dim)">từ ${hhmm(a.since)}</div></div></div>`).join('') : '<div class="empty">Không có cảnh báo – mọi khu hoạt động bình thường.</div>',
    gwinfo: () => { const g = D.gw || {}; return `${g.online ? '<span class="ok">● Trực tuyến</span>' : '<span class="crit">● Mất kết nối</span>'} · <span style="font-family:var(--f-mono)">${esc(g.id || '–')}</span><br>Firmware: ${esc(g.info?.fw || '–')} · IP: ${esc(g.info?.ip || '–')}<br>Chạy liên tục: ${up(te().up)} · Wi-Fi: ${te().rssi ?? '–'} dBm${D.live ? '' : '<br><span class="warn">Đang chạy DEMO: dữ liệu mô phỏng theo đúng luật của gateway.</span>'}`; },
    lux: () => `${num(te().anh_sang, 0)}<small>%</small>`,
    lux_s: () => `LED bù khi < ${cf().as_muc ?? '–'}% (${cf().led_tu}–${cf().led_den})`,
    lv_tt: () => `<span class="${te().lv_tt === 0 ? 'warn' : 'ok'}">${num(te().muc_tt, 0)}</span><small>%</small>`,
    lv_tt_s: () => te().lv_tt === 0 ? '<span class="warn">CẠN – bơm bị khoá</span>' : `Thấp khi < ${cf().muc_thap ?? 20}%`,
    bom: () => onoff(st().bom), bom_s: () => st().khoa_bom ? '<span class="warn">RLY1 · KHOÁ – bể cạn</span>' : 'RLY1 · nguồn 7V qua LM2596',
    led: () => `${st().led ?? 0}%`,
    ga: () => `${te().ga_trong ?? '–'}<small>/ ${cf().ga_tong ?? '–'} con</small>`,
    ga_s: () => `<span>Hôm nay: vào <b class="ok">${D.today.vao ?? te().ga_vao ?? 0}</b> · ra <b style="color:var(--cn)">${D.today.ra ?? te().ga_ra ?? 0}</b></span>${camMode() ? '<span>đếm bằng camera (2 vạch ảo A ngoài · B trong)</span>' : `<span class="beam ${te().ir_a ? 'cut' : ''}"><i></i>A ngoài</span><span class="beam ${te().ir_b ? 'cut' : ''}"><i></i>B trong</span>`}`,
    t_cn: () => `<span class="${te().t_cn >= 35 ? 'crit' : te().t_cn >= (cf().hut_t || 32) ? 'warn' : ''}">${num(te().t_cn)}</span><small>°C</small>`,
    h_cn: () => `${num(te().h_cn, 0)}<small>%</small>`,
    quat: () => `${st().quat ?? 0}%`, hut: () => onoff(st().hut),
    an_s: () => st().an ? '<span class="ok">ĐANG MỞ CỬA MÁNG</span>' : `Servo MG90S · ${(cf().an_gio || []).join(' · ')}`,
    do: () => { const v = te().do; return `<span class="${v < 3 ? 'crit' : v < (cf().do_bat || 4) ? 'warn' : 'ok'}">${num(v, 2)}</span><small>mg/L</small>`; },
    do_bar: () => { const v = te().do || 0, mx = 10; return `<div class="bar" style="--c:${v < 3 ? 'var(--crit)' : v < (cf().do_bat || 4) ? 'var(--warn)' : 'var(--ts)'}"><i style="width:${Math.min(100, v / mx * 100)}%"></i><span class="mk" style="left:${(cf().do_bat || 4) / mx * 100}%"></span><span class="mk" style="left:${(cf().do_tat || 6) / mx * 100}%"></span></div><div class="s" style="margin-top:4px">Bật sục &lt; ${cf().do_bat} mg/L · tắt &gt; ${cf().do_tat} mg/L · cá cần ≥ 5 mg/L · số mô phỏng theo máy sục khí (không gắn đầu đo)</div>`; },
    lv_ts: () => te().lv_ts === 0 ? `<span class="crit">${num(te().muc_ts, 0)}% – cần châm nước</span>` : `<span class="ok">${num(te().muc_ts, 0)}</span><small>%</small>`,
    suc: () => onoff(st().suc),
    pv_w: () => `${num(te().pv_w)}<small>W</small>`,
    pv_s: () => 'Số mô phỏng theo giờ (chưa nối tấm pin)',
    bat_v: () => `${num(te().bat_v, 2)}<small>V</small>`,
    bat_s: () => 'Số mô phỏng',
    bat_a: () => { const a = te().bat_a; return typeof a === 'number' ? (a >= 0 ? `<span class="ok">Đang sạc ${num(a, 2)} A</span>` : `Đang xả ${num(-a, 2)} A`) : ''; },
    den_bao: () => noHw('den_bao') ? (st().den_bao ? '<span class="crit">CÓ SỰ CỐ</span>' : 'bình thường') : st().den_bao ? '<span class="crit">ĐANG XOAY</span>' : onoff(false),
    coi: () => noHw('coi') ? '<span style="color:var(--dim)">không lắp</span>' : onoff(st().coi),
    den_s: () => noHw('den_bao') ? 'Mạch băng truyền: không lắp đèn, chỉ báo trên dashboard' : 'RLY7 · tự bật khi có sự cố',
    cam_s: () => camInfo ? (camInfo.cam ? `<span class="ok">${camInfo.fps} hình/s</span>` : '<span class="warn">mất hình</span>') : '',
    net: () => `Gateway → ${D.live ? 'Pi 5 / server' : 'mô phỏng'} · ${D.gw.online ? '<span class="ok">trực tuyến</span>' : '<span class="crit">mất kết nối</span>'}<br>Cập nhật cảm biến mỗi 5 giây · luật tự động chạy ngay trên gateway (kể cả khi mất mạng)`,
    sch_tt: () => `<div>Tưới: <b>${(cf().tuoi_gio || []).join(' · ')}</b> mỗi lần <b>${cf().tuoi_giay}s</b> · khoá khi bể &lt; ${cf().muc_thap}%</div><div>LED: <b>${cf().led_tu}–${cf().led_den}</b> khi ánh sáng &lt; <b>${cf().as_muc}%</b> (tối thiểu ${cf().led_min}%)</div>`,
    sch_cn: () => `<div>Quạt: <b>${cf().quat_t0}→${cf().quat_t1} °C</b> = 40→100%</div><div>Hút khí: ≥ <b>${cf().hut_t} °C</b> hoặc <b>${cf().hut_phut} phút</b> đầu mỗi giờ</div><div>Cho ăn: <b>${(cf().an_gio || []).join(' · ')}</b> (mở ${cf().an_giay}s)</div><div>Kiểm đàn: <b>${cf().ga_kiem}</b> phải đủ <b>${cf().ga_tong}</b> con</div>`,
    sch_ts: () => `<div>Sục khí: oxy &lt; <b>${cf().do_bat}</b> bật, &gt; <b>${cf().do_tat} mg/L</b> tắt</div><div>Chạy nền: <b>${cf().suc_phut} phút</b> đầu mỗi giờ</div>`
  };
  for (const k of KPI) B['k_' + k] = () => { const m = METRICS[k], v = te()[k]; return k === 'ga_trong' ? `${v ?? '–'}<small>/${cf().ga_tong ?? '–'}</small>` : `${num(v, m.d === 2 ? 2 : m.d)}<small>${m.u}</small>`; };
  const noHw = k => D.gw && D.gw.info && D.gw.info.co && D.gw.info.co[k] === false;
  const camMode = () => !!(D.gw && D.gw.info && D.gw.info.co && D.gw.info.co.dem_ga === 'camera');
  let camInfo = null;
  const up = s => { if (typeof s !== 'number') return '–'; const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h ? `${h} giờ ${m} phút` : `${m} phút`; };

  let dragging = null;
  document.addEventListener('pointerdown', e => { if (e.target.matches('input[type=range]')) dragging = e.target; });
  document.addEventListener('pointerup', () => { dragging = null; });
  function render() {
    $$('[data-b]').forEach(el => { const f = B[el.dataset.b]; if (!f) return; const h = f(); if (el._h !== h) { el._h = h; el.innerHTML = h; } });
    $$('input[data-dev]').forEach(el => {
      if (el.disabled && el._busy) return;
      if (el.type === 'checkbox') { el.checked = !!st()[el.dataset.dev]; if (el.dataset.dev === 'bom') el.disabled = !!st().khoa_bom && !st().bom; }
      else if (el !== dragging && document.activeElement !== el) el.value = st()[el.dataset.dev] ?? 0;
    });
    $$('input[data-auto]').forEach(el => { if (!el._busy) el.checked = !(st().auto && st().auto[el.dataset.auto] === false); });
    // thanh trên
    const g = D.gw || {};
    $('#gwdot').className = 'dot ' + (g.online ? 'on' : 'off');
    $('#gwtxt').textContent = g.online ? 'Gateway trực tuyến' : (D.live ? 'Gateway mất kết nối' : 'Đang kết nối…');
    $('#gwid').textContent = g.id || '';
    const real = D.live && D.gw.source !== 'demo';
    $('#mode').className = 'mode ' + (real ? 'live' : 'demo'); $('#mode').textContent = real ? 'LIVE' : 'DEMO';
    $('#mode').title = real ? 'Dữ liệu thật từ gateway' : 'Dữ liệu mô phỏng (chưa nối gateway thật)';
    $('#nAlerts').textContent = D.alerts.length || '';
    $('#csv').style.display = D.live ? '' : 'none';
    // thẻ 3D
    if (twin) {
      twin.update(D);
      const al = new Set(D.alerts.map(a => a.code));
      const tg = {
        tt: [`☀ ${num(te().anh_sang, 0)}% · LED ${st().led ?? 0}%`, `Bơm ${st().bom ? 'BẬT' : 'tắt'} · bể ${te().lv_tt === 0 ? 'CẠN' : 'đủ'}`, al.has('lv_tt')],
        cn: [`Gà ${te().ga_trong ?? '–'}/${cf().ga_tong ?? '–'} trong chuồng`, `${num(te().t_cn)} °C · quạt ${st().quat ?? 0}%`, al.has('ga') || al.has('t_cn')],
        ts: [`O₂ ${num(te().do, 2)} mg/L`, `Sục khí ${st().suc ? 'BẬT' : 'tắt'} · nước ${te().lv_ts === 0 ? 'THẤP' : 'đủ'}`, al.has('do') || al.has('lv_ts')],
        nl: [`☀ ${num(te().pv_w)} W`, `Ắc quy ${num(te().bat_v, 2)} V`, al.has('bat')],
        dk: [D.alerts.length ? `${D.alerts.length} cảnh báo` : 'Bình thường', `Gateway ${g.online ? 'trực tuyến' : 'MẤT KẾT NỐI'}`, D.alerts.length > 0 || !g.online]
      };
      twin.tags.forEach(t => { const [a, b, bad] = tg[t.zone]; const h = `<b>${Z[t.zone].n.toUpperCase()}</b><span class="v">${esc(a)}</span><br><span class="v" style="color:var(--mut)">${esc(b)}</span>`; if (t.el._h !== h) { t.el._h = h; t.el.innerHTML = h; } t.el.classList.toggle('alert', !!bad); });
    }
    sparks();
    if (tab === 'chart') drawChart();
  }
  let rq = 0; const schedule = () => { if (!rq) rq = requestAnimationFrame(() => { rq = 0; render(); }); };

  // ================================================================ biểu đồ
  function series(k, mins) { const since = Date.now() - mins * 60000; return D.hist.filter(r => r.ts >= since && typeof r[k] === 'number').map(r => [r.ts, r[k]]); }
  function sparks() {
    $$('.kpi').forEach(b => {
      const cv = b.querySelector('canvas'); if (!cv || !cv.offsetParent) return;
      const s = series(b.dataset.m, 120), g = cv.getContext('2d'), w = cv.width, h = cv.height;
      g.clearRect(0, 0, w, h); if (s.length < 2) return;
      let lo = Math.min(...s.map(p => p[1])), hi = Math.max(...s.map(p => p[1])); if (hi - lo < 1e-6) { hi += 1; lo -= 1; }
      g.beginPath(); s.forEach(([t, v], i) => { const x = i / (s.length - 1) * (w - 4) + 2, y = h - 4 - (v - lo) / (hi - lo) * (h - 8); i ? g.lineTo(x, y) : g.moveTo(x, y); });
      g.strokeStyle = getComputedStyle(b).getPropertyValue('--c'); g.lineWidth = 2.5; g.stroke();
    });
  }
  function drawChart() {
    const cv = $('#chart'); if (!cv || !cv.offsetParent) return;
    const m = METRICS[metric], c = Z[m.z].c;
    $$('#mtabs button').forEach(b => b.classList.toggle('on', b.dataset.m === metric));
    $('#chT').textContent = m.n; $('#chV').textContent = (te()[metric] !== undefined ? num(te()[metric], m.d) + ' ' + m.u : '');
    const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
    cv.width = W * dpr; cv.height = H * dpr; const g = cv.getContext('2d'); g.scale(dpr, dpr); g.clearRect(0, 0, W, H);
    const s = series(metric, 1440); const L = 40, R = 8, T = 8, Bm = 22;
    g.font = '11px "JetBrains Mono",monospace'; g.fillStyle = '#5d7788';
    if (s.length < 2) { g.fillText('Đang thu dữ liệu…', L, H / 2); return; }
    const t0 = Date.now() - 864e5, t1 = Date.now();
    let lo = Math.min(...s.map(p => p[1])), hi = Math.max(...s.map(p => p[1]));
    const ln = m.line ? m.line(cf()) : null; if (typeof ln === 'number') { lo = Math.min(lo, ln); hi = Math.max(hi, ln); }
    const pad = (hi - lo) * 0.1 || 1; lo -= pad; hi += pad; if (metric !== 't_cn' && metric !== 'bat_v') lo = Math.max(0, lo);
    const X = t => L + (t - t0) / (t1 - t0) * (W - L - R), Y = v => T + (1 - (v - lo) / (hi - lo)) * (H - T - Bm);
    g.strokeStyle = '#18303f'; g.lineWidth = 1;
    for (let i = 0; i <= 4; i++) { const v = lo + (hi - lo) * i / 4, y = Y(v); g.beginPath(); g.moveTo(L, y); g.lineTo(W - R, y); g.stroke(); g.fillText(v.toFixed(m.d === 2 ? 1 : 0), 2, y + 4); }
    for (let hh = 0; hh <= 24; hh += 6) { const t = t0 + hh * 3600e3, x = X(t); g.fillText(hhmm(t), Math.min(W - 40, Math.max(L - 10, x - 16)), H - 6); }
    if (typeof ln === 'number') { g.setLineDash([5, 4]); g.strokeStyle = '#f5a33b'; g.beginPath(); g.moveTo(L, Y(ln)); g.lineTo(W - R, Y(ln)); g.stroke(); g.setLineDash([]); g.fillStyle = '#f5a33b'; g.fillText(m.lineN, L + 4, Y(ln) - 4); }
    const grad = g.createLinearGradient(0, T, 0, H - Bm); grad.addColorStop(0, c + '55'); grad.addColorStop(1, c + '00');
    g.beginPath(); s.forEach(([t, v], i) => { i ? g.lineTo(X(t), Y(v)) : g.moveTo(X(t), Y(v)); }); g.lineTo(X(s[s.length - 1][0]), H - Bm); g.lineTo(X(s[0][0]), H - Bm); g.closePath(); g.fillStyle = grad; g.fill();
    g.beginPath(); s.forEach(([t, v], i) => { i ? g.lineTo(X(t), Y(v)) : g.moveTo(X(t), Y(v)); }); g.strokeStyle = c; g.lineWidth = 2; g.stroke();
  }
  window.addEventListener('resize', () => { if (tab === 'chart') drawChart(); });
  function renderLog() {
    $('#logList').innerHTML = D.log.length ? D.log.slice().reverse().map(e => `<div><time>${hhmm(e.ts)}</time><span class="${e.lvl}">${esc(e.msg)}</span></div>`).join('') : '<div class="empty">Chưa có sự kiện.</div>';
  }
  function addLog(e) { D.log.push(e); if (D.log.length > 300) D.log.shift(); if (tab === 'log') renderLog(); }

  // ================================================================ thông báo nhanh
  function toast(msg, cls) { const d = document.createElement('div'); d.className = cls || ''; d.textContent = msg; $('#toast').prepend(d); setTimeout(() => d.remove(), 4200); while ($('#toast').children.length > 4) $('#toast').lastChild.remove(); }

  // ================================================================ điều khiển
  let send = async () => ({ ok: false, err: 'Chưa sẵn sàng' });
  let pin = sessionStorage.getItem('nntm-pin') || '';
  async function cmd(c) {
    let r = await send(c, pin);
    if (r && r.pin) { pin = await askPin(); if (pin == null) return { ok: false, err: 'Đã huỷ' }; r = await send(c, pin); if (r.ok) sessionStorage.setItem('nntm-pin', pin); }
    if (!r.ok) toast('✗ ' + (r.err || 'Lỗi'), 'err');
    return r;
  }
  function ask(title, body, okText) {
    return new Promise(res => {
      const d = $('#dAsk'); $('#askT').textContent = title; $('#askB').innerHTML = body; $('#askOk').textContent = okText || 'Đồng ý';
      $('#askOk').classList.toggle('danger', okText === 'TẮT TỔNG'); d.showModal();
      d.onclose = () => { if (d.returnValue !== 'ok') return res(null); const o = {}; $$('#askB input').forEach(i => { o[i.name] = i.value.trim(); }); res(o); };
    });
  }
  function askPin() {
    return new Promise(res => { const d = $('#dPin'); $('#pinIn').value = ''; $('#pinErr').textContent = pin ? 'Mã PIN chưa đúng' : ''; d.showModal(); $('#pinIn').focus(); d.onclose = () => res(d.returnValue === 'ok' ? $('#pinIn').value.trim() : null); });
  }
  document.addEventListener('change', async e => {
    const el = e.target;
    if (el.matches('input[data-dev]')) {
      const dev = el.dataset.dev, c = el.type === 'checkbox' ? { dev, on: el.checked } : { dev, val: +el.value };
      el._busy = true; const r = await cmd(c); el._busy = false; if (!r.ok) schedule();
    } else if (el.matches('input[data-auto]')) {
      el._busy = true; await cmd({ cmd: 'auto', zone: el.dataset.auto, on: el.checked }); el._busy = false; schedule();
    }
  });
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-cmd]'); if (b) {
      const k = b.dataset.cmd;
      if (k === 'tat_tong' && !(await ask('Tắt toàn bộ tải?', '<p class="full" style="color:var(--mut)">Tắt bơm, đèn LED, quạt, hút khí, sục khí, còi và chuyển cả 3 khu sang chỉnh tay. Bật lại tự động bằng công tắc của từng khu.</p>', 'TẮT TỔNG'))) return;
      if (k === 'cal_do' && !(await ask('Hiệu chuẩn đầu đo oxy', '<p class="full" style="color:var(--mut)">Nhấc đầu dò DO lên khỏi nước, lau khô màng, để trong không khí 1–2 phút cho số ổn định rồi bấm Hiệu chuẩn. Gateway lưu điện áp lúc này làm mốc bão hòa oxy.</p>', 'Hiệu chuẩn'))) return;
      if (k === 'dat_ga') {
        const f = await ask('Đặt lại số gà', `<label>Số gà đang TRONG chuồng<input name="trong" inputmode="numeric" value="${esc(te().ga_trong ?? '')}"></label><label>Tổng đàn<input name="tong" inputmode="numeric" value="${esc(cf().ga_tong ?? '')}"></label>`, 'Lưu');
        if (!f) return;
        const n = parseInt(f.trong, 10), tn = parseInt(f.tong, 10);
        if (!(n >= 0 && n <= 500) || !(tn >= 1 && tn <= 500)) return toast('✗ Số gà không hợp lệ', 'err');
        return cmd({ cmd: 'dat_ga', trong: n, tong: tn });
      }
      b.disabled = true; await cmd({ cmd: k }); setTimeout(() => { b.disabled = false; }, 800); return;
    }
    if (e.target.closest('[data-open-cfg]')) openCfg();
  });
  $('#bCfg').onclick = openCfg;

  // ---- hộp thoại ngưỡng & lịch
  const CFG_FIELDS = [
    ['Trồng trọt', [['tuoi_gio', 'Giờ tưới (cách nhau dấu phẩy)', 'times', 'full'], ['tuoi_giay', 'Mỗi lần tưới (giây)', 'n'], ['as_muc', 'Bật LED khi ánh sáng dưới (%)', 'n'], ['muc_thap', 'Mực nước thấp khi dưới (%)', 'n'], ['led_tu', 'LED được bật từ', 't'], ['led_den', 'đến', 't'], ['led_min', 'Độ sáng LED tối thiểu (%)', 'n']]],
    ['Chăn nuôi', [['quat_t0', 'Quạt bắt đầu chạy (°C)', 'n'], ['quat_t1', 'Quạt chạy 100% (°C)', 'n'], ['hut_t', 'Bật hút khí từ (°C)', 'n'], ['hut_phut', 'Hút khí đầu mỗi giờ (phút)', 'n'], ['an_gio', 'Giờ cho ăn', 'times', 'full'], ['an_giay', 'Mở máng mỗi lần (giây)', 'n'], ['ga_tong', 'Tổng đàn (con)', 'n'], ['ga_kiem', 'Giờ kiểm đủ gà trong chuồng', 't']]],
    ['Thủy sản', [['do_bat', 'Bật sục khí khi oxy dưới (mg/L)', 'n'], ['do_tat', 'Tắt sục khí khi oxy trên (mg/L)', 'n'], ['suc_phut', 'Sục khí đầu mỗi giờ (phút)', 'n']]]
  ];
  function openCfg() {
    $('#cfgForm').innerHTML = CFG_FIELDS.map(([h, fs]) => `<h4>${h}</h4>` + fs.map(([k, l, t, cls]) => `<label class="${cls || ''}">${l}<input name="${k}" data-t="${t}" value="${esc(t === 'times' ? (cf()[k] || []).join(', ') : cf()[k])}" ${t === 'n' ? 'inputmode="decimal"' : ''}></label>`).join('')).join('');
    $('#cfgErr').textContent = ''; $('#dCfg').showModal();
  }
  $('#cfgSave').addEventListener('click', async e => {
    e.preventDefault(); const out = {}, tm = /^([01]\d|2[0-3]):[0-5]\d$/;
    for (const inp of $$('#cfgForm input')) {
      const k = inp.name, t = inp.dataset.t, v = inp.value.trim();
      if (t === 'n') { const n = parseFloat(v.replace(',', '.')); if (!isFinite(n) || n < 0) return ($('#cfgErr').textContent = 'Giá trị không hợp lệ: ' + inp.parentElement.firstChild.textContent); out[k] = n; }
      else if (t === 't') { const s = v.padStart(5, '0'); if (!tm.test(s)) return ($('#cfgErr').textContent = 'Giờ phải dạng HH:MM'); out[k] = s; }
      else { const a = v.split(/[,; ]+/).filter(Boolean).map(s => s.padStart(5, '0')); if (!a.every(s => tm.test(s)) || a.length > 6) return ($('#cfgErr').textContent = 'Danh sách giờ dạng 06:00, 11:00 (tối đa 6)'); out[k] = a; }
    }
    if (out.quat_t1 <= out.quat_t0) return ($('#cfgErr').textContent = 'Nhiệt độ quạt 100% phải lớn hơn nhiệt độ bắt đầu');
    if (out.do_tat <= out.do_bat) return ($('#cfgErr').textContent = 'Ngưỡng tắt sục khí phải lớn hơn ngưỡng bật');
    const r = await cmd({ cmd: 'cfg', cfg: out });
    if (r.ok) { $('#dCfg').close(); toast('✓ Đã lưu và gửi xuống gateway', 'vao'); }
    else $('#cfgErr').textContent = r.err || 'Lỗi';
  });

  // ================================================================ sự kiện gateway
  function onEvt(e) {
    if (twin) twin.evt(e);
    if (e.type === 'ga') toast(`🐔 Gà ${e.dir === 'vao' ? 'vào' : 'ra'} chuồng · trong chuồng ${e.trong}`, e.dir);
  }

  // ================================================================ đồng hồ
  function tickClock() { const d = new Date(); $('#clock').innerHTML = `${d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}<small>${d.toLocaleDateString('vi-VN', { weekday: 'short', day: '2-digit', month: '2-digit' })}</small>`; }
  tickClock(); setInterval(tickClock, 10000);

  // ================================================================ kết nối: LIVE hoặc DEMO
  const CFG = window.NNTM_CFG;
  if (CFG && CFG.live && window.io) startLive(); else startDemo();

  function startLive() {
    D.live = true;
    if (CFG.brand) $('#brand').textContent = CFG.brand;
    const sock = window.io();
    sock.on('snap', s => { Object.assign(D, { gw: s.gw, tele: s.tele || {}, state: s.state || { auto: {} }, cfg: s.cfg, hist: s.hist || [], log: s.log || [], alerts: s.alerts || [], today: s.today || D.today, pinNeeded: s.pinNeeded }); if (tab === 'log') renderLog(); schedule(); });
    sock.on('tele', t => { D.tele = t; schedule(); });
    sock.on('state', s => { D.state = s; schedule(); });
    sock.on('gw', g => { D.gw = g; schedule(); });
    sock.on('cfg', c => { D.cfg = c; schedule(); });
    sock.on('hist', r => { D.hist.push(r); if (D.hist.length > 1500) D.hist.shift(); });
    sock.on('alerts', a => { D.alerts = a; schedule(); });
    sock.on('log', e => addLog(e));
    sock.on('today', t => { D.today = t; schedule(); });
    sock.on('evt', onEvt);
    sock.on('disconnect', () => { D.gw = Object.assign({}, D.gw, { online: false }); schedule(); });
    const camPoll = async () => {
      try {
        const r = await fetch('/api/cam', { cache: 'no-store' }); camInfo = r.ok ? await r.json() : null;
        if (camInfo && !$('#camBox img')) $('#camBox').outerHTML = '<img id="camBox" src="/cam/stream" alt="Camera cửa chuồng" style="width:100%;border-radius:6px;display:block">';
      } catch { camInfo = null; }
      schedule();
    };
    camPoll(); setInterval(camPoll, 10000);
    send = (c, p) => new Promise(res => { if (!sock.connected) return res({ ok: false, err: 'Mất kết nối server' }); const to = setTimeout(() => res({ ok: false, err: 'Hết thời gian chờ' }), 8000); sock.emit('cmd', { c, pin: p }, r => { clearTimeout(to); res(r || { ok: false }); }); });
  }

  function startDemo() {
    const S = window.NNTMSim;
    D.live = false; D.cfg = JSON.parse(JSON.stringify(S.DEFAULT_CFG));
    D.gw = { id: 'nntm-demo', online: true, info: { fw: 'mô phỏng', ip: '–' } };
    // 24 h lịch sử giả lập bằng chính bộ mô phỏng (bước 10 s, đồng hồ giả)
    const HK = ['anh_sang', 'muc_tt', 'muc_ts', 't_cn', 'h_cn', 'do', 'bat_v', 'pv_w', 'ga_trong'];
    let fake = Date.now() - 864e5; const pre = S.createSim({ cfg: D.cfg, now: () => new Date(fake), random: Math.random });
    let acc = null;
    for (let i = 0; i < 8640; i++) {
      pre.tick(10); fake += 10000; const m = Math.floor(fake / 60000) * 60000, t = pre.tele();
      if (!acc || acc.ts !== m) { if (acc) { const r = { ts: acc.ts }; HK.forEach(k => { r[k] = +(acc[k] / acc.n).toFixed(2); }); D.hist.push(r); } acc = { ts: m, n: 0 }; HK.forEach(k => { acc[k] = 0; }); }
      acc.n++; HK.forEach(k => { acc[k] += t[k]; });
    }
    const pt = pre.tele();
    const sim = S.createSim({ cfg: D.cfg, emit: (type, p) => { if (type === 'state') { D.state = p; schedule(); } else if (type === 'evt') { onEvt(p); if (p.type === 'ga') { if (p.dir === 'vao') D.today.vao++; else D.today.ra++; addLog({ ts: Date.now(), lvl: 'info', msg: `Gà ${p.dir === 'vao' ? 'vào' : 'ra'} chuồng – trong chuồng: ${p.trong}` }); } } } });
    sim.cmd({ cmd: 'dat_ga', trong: pt.ga_trong });
    D.state = sim.state(); D.tele = sim.tele();
    addLog({ ts: Date.now(), lvl: 'info', msg: 'Chế độ DEMO: mô phỏng gateway KD-GW theo đúng luật của profile NNTM' });
    let n = 0, acc2 = null;
    setInterval(() => {
      sim.tick(1);
      if (++n % 2) return;
      D.tele = sim.tele();
      const m = Math.floor(Date.now() / 60000) * 60000;
      if (!acc2 || acc2.ts !== m) { if (acc2 && acc2.n) { const r = { ts: acc2.ts }; HK.forEach(k => { r[k] = +(acc2[k] / acc2.n).toFixed(2); }); D.hist.push(r); D.hist = D.hist.filter(x => x.ts > Date.now() - 864e5); } acc2 = { ts: m, n: 0 }; HK.forEach(k => { acc2[k] = 0; }); }
      acc2.n++; HK.forEach(k => { acc2[k] += D.tele[k]; });
      demoAlerts(); schedule();
    }, 1000);
    send = async c => {
      const r = sim.cmd(c);
      if (r.ok) {
        if (c.cmd === 'cfg') Object.assign(D.cfg, c.cfg);
        if (c.cmd === 'dat_ga' && c.tong) D.cfg.ga_tong = c.tong;
        D.state = sim.state(); D.tele = sim.tele();
        addLog({ ts: Date.now(), lvl: 'info', msg: 'Điều khiển: ' + JSON.stringify(c).replace(/[{}"]/g, '') });
        schedule();
      }
      return r;
    };
    const active = new Map();
    function demoAlerts() {
      const t = D.tele, c = D.cfg, want = new Map(), d = new Date(), nowMin = d.getHours() * 60 + d.getMinutes(), hm = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
      if (t.lv_tt === 0) want.set('lv_tt', ['warn', 'Bể tưới cạn – bơm tưới bị khoá']);
      if (t.lv_ts === 0) want.set('lv_ts', ['crit', 'Mực nước bể cá thấp']);
      if (t.do < 3) want.set('do', ['crit', `Oxy hòa tan rất thấp: ${t.do} mg/L`]); else if (t.do < c.do_bat) want.set('do', ['warn', `Oxy hòa tan thấp: ${t.do} mg/L – đang sục khí`]);
      if (t.t_cn >= 35) want.set('t_cn', ['warn', `Chuồng gà nóng: ${t.t_cn} °C`]);
      if (t.bat_v < 11.8) want.set('bat', ['warn', `Ắc quy yếu: ${t.bat_v} V`]);
      if (nowMin >= hm(c.ga_kiem) && t.ga_trong < c.ga_tong) want.set('ga', ['warn', `Sau ${c.ga_kiem} còn thiếu ${c.ga_tong - t.ga_trong} con gà ngoài chuồng`]);
      for (const [k, [lvl, msg]] of want) { if (!active.has(k)) { active.set(k, { lvl, msg, since: Date.now() }); addLog({ ts: Date.now(), lvl, msg }); } else Object.assign(active.get(k), { lvl, msg }); }
      for (const k of [...active.keys()]) if (!want.has(k)) { active.delete(k); addLog({ ts: Date.now(), lvl: 'ok', msg: 'Đã hết cảnh báo: ' + k }); }
      D.alerts = [...active].map(([code, a]) => ({ code, ...a }));
    }
    demoAlerts();
  }

  showTab('tong');
  schedule();
})();
