// NNTM — 3D Digital Twin của mô hình (three.js r128). 1 đơn vị = 1 cm của mô hình thật.
//   const tw = createTwin(hostEl, { onPick(zone) })
//   tw.update(D)        D = {tele, state, cfg, gw}  – đồng bộ thiết bị trong cảnh với dữ liệu thật
//   tw.evt(e)           sự kiện gateway (gà đi qua 2 tia IR)
//   tw.fly(view)        'tong' | 'tt' | 'cn' | 'ts' | 'nl' | 'dk'
//   tw.tags             [{zone, el, pos}] – thẻ HTML gắn theo vị trí 3D (app.js điền nội dung)
(function () {
  'use strict';
  const T = window.THREE;
  const ZC = { tt: 0x3cc46a, cn: 0xf08a32, ts: 0x3d9bf0, nl: 0xf2c14e, dk: 0xa888f5 };
  const VIEWS = {
    tong: { t: [0, 4, 2], c: [10, 120, 150] },
    tt: { t: [-56, 8, -14], c: [-40, 62, 52] },
    cn: { t: [14, 6, -16], c: [44, 52, 46] },
    ts: { t: [64, 8, -24], c: [42, 46, 30] },
    nl: { t: [-58, 6, 36], c: [-26, 44, 96] },
    dk: { t: [62, 6, 34], c: [30, 42, 96] }
  };

  window.createTwin = function (host, opts) {
    opts = opts || {};
    const W = () => host.clientWidth || 800, H = () => host.clientHeight || 500;
    const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(W(), H());
    renderer.outputEncoding = T.sRGBEncoding;
    renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
    host.appendChild(renderer.domElement);

    const scene = new T.Scene();
    scene.fog = new T.Fog(0x07131d, 260, 520);
    const camera = new T.PerspectiveCamera(38, W() / H(), 1, 2000);
    camera.position.set(...VIEWS.tong.c);
    const controls = new T.OrbitControls(camera, renderer.domElement);
    controls.target.set(...VIEWS.tong.t);
    controls.enableDamping = true; controls.dampingFactor = 0.08;
    controls.minDistance = 30; controls.maxDistance = 320; controls.maxPolarAngle = Math.PI * 0.47;
    controls.autoRotateSpeed = 0.35;

    // ---------- ánh sáng
    const hemi = new T.HemisphereLight(0xbfe3ff, 0x1a2a1c, 0.55); scene.add(hemi);
    const sun = new T.DirectionalLight(0xfff2dc, 1.1);
    sun.position.set(-80, 160, 90); sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -120, right: 120, top: 90, bottom: -90, near: 20, far: 400 });
    sun.shadow.bias = -0.0008; scene.add(sun);
    const fill = new T.DirectionalLight(0x6fa8ff, 0.25); fill.position.set(120, 60, -100); scene.add(fill);

    // ---------- tiện ích
    const mat = (c, o) => new T.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.8, metalness: 0.02 }, o || {}));
    const glass = (c, op) => new T.MeshStandardMaterial({ color: c, roughness: 0.1, metalness: 0, transparent: true, opacity: op, depthWrite: false });
    const UB = new T.BoxGeometry(1, 1, 1), UC = new T.CylinderGeometry(1, 1, 1, 20), US = new T.SphereGeometry(1, 16, 12);
    function box(parent, m, w, h, d, x, y, z, sh) {
      const o = new T.Mesh(UB, m); o.scale.set(w, h, d); o.position.set(x, y, z);
      if (sh !== false) { o.castShadow = true; o.receiveShadow = true; } parent.add(o); return o;
    }
    function cyl(parent, m, r, h, x, y, z, sh) {
      const o = new T.Mesh(UC, m); o.scale.set(r, h, r); o.position.set(x, y, z);
      if (sh !== false) { o.castShadow = true; o.receiveShadow = true; } parent.add(o); return o;
    }
    function sph(parent, m, rx, ry, rz, x, y, z) { const o = new T.Mesh(US, m); o.scale.set(rx, ry, rz); o.position.set(x, y, z); o.castShadow = true; parent.add(o); return o; }
    function rod(parent, m, a, b, r) {   // ống/thanh nối 2 điểm
      const A = new T.Vector3(...a), B = new T.Vector3(...b), L = A.distanceTo(B);
      const o = new T.Mesh(UC, m); o.scale.set(r, L, r); o.position.copy(A).add(B).multiplyScalar(0.5);
      o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), B.clone().sub(A).normalize()); parent.add(o); return o;
    }
    function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; t.anisotropy = 4; return { tex: t, ctx: c.getContext('2d'), c }; }
    const zones = {};
    function zone(id) { const g = new T.Group(); g.userData.zone = id; scene.add(g); zones[id] = g; return g; }

    // ---------- bàn mô hình + nền
    const ground = new T.Mesh(new T.PlaneGeometry(900, 900), mat(0x0a1720, { roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -6; ground.receiveShadow = true; scene.add(ground);
    const grid = new T.GridHelper(900, 90, 0x163246, 0x0f2433); grid.position.y = -5.9; grid.material.transparent = true; grid.material.opacity = 0.45; scene.add(grid);
    box(scene, mat(0x6b4a2f, { roughness: 0.7 }), 188, 5, 118, 0, -3, 0);            // mặt bàn gỗ
    const grassTex = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#3f7a3a'; g.fillRect(0, 0, w, h); for (let i = 0; i < 2600; i++) { g.fillStyle = `hsl(${100 + Math.random() * 30},${35 + Math.random() * 20}%,${22 + Math.random() * 16}%)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); } });
    grassTex.tex.wrapS = grassTex.tex.wrapT = T.RepeatWrapping; grassTex.tex.repeat.set(6, 4);
    const grass = new T.Mesh(new T.PlaneGeometry(182, 112), mat(0xffffff, { map: grassTex.tex, roughness: 1 }));
    grass.rotation.x = -Math.PI / 2; grass.position.y = -0.45; grass.receiveShadow = true; scene.add(grass);
    const pathM = mat(0xb9a789, { roughness: 1 });
    box(scene, pathM, 182, 0.4, 7, 0, -0.3, 22, false);                                // lối đi giữa
    box(scene, pathM, 7, 0.4, 70, 41, -0.3, -12, false);

    // ===================================================== TRỒNG TRỌT
    const TT = zone('tt'); const TX = -58, TZ = -16;
    const frameM = mat(0xe8eef2, { roughness: 0.4, metalness: 0.3 });
    const GW = 56, GD = 42, GH = 22;
    for (const sx of [-1, 1]) for (const sz of [-1, 0, 1]) box(TT, frameM, 1, GH, 1, TX + sx * GW / 2, GH / 2, TZ + sz * GD / 2);
    for (const sz of [-1, 1]) box(TT, frameM, GW, 1, 1, TX, GH, TZ + sz * GD / 2);
    for (const sx of [-1, 1]) box(TT, frameM, 1, 1, GD, TX + sx * GW / 2, GH, TZ);
    // mái kính 2 mái + xà nóc
    { const rh = 9, hl = GD / 2, sl = Math.hypot(hl, rh), an = Math.atan2(rh, hl);
      for (const s of [-1, 1]) {
        const r = new T.Mesh(UB, glass(0xc8ecff, 0.2)); r.scale.set(GW, 0.3, sl); r.position.set(TX, GH + rh / 2, TZ + s * hl / 2); r.rotation.x = s * an; TT.add(r);
        for (const sx of [-1, -0.5, 0, 0.5, 1]) rod(TT, frameM, [TX + sx * GW / 2, GH, TZ + s * hl], [TX + sx * GW / 2, GH + rh, TZ], 0.35);
      }
      rod(TT, frameM, [TX - GW / 2, GH + rh, TZ], [TX + GW / 2, GH + rh, TZ], 0.5); }
    for (const sz of [-1, 1]) { const w = new T.Mesh(new T.PlaneGeometry(GW, GH), glass(0xc8ecff, 0.08)); w.position.set(TX, GH / 2, TZ + sz * GD / 2); TT.add(w); }
    // luống + cây
    const soilM = mat(0x5a3a22), bedM = mat(0x8a6a48), leafM = mat(0x46b04f, { roughness: 0.6 }), leaf2 = mat(0x2f8f3e, { roughness: 0.6 }), stemM = mat(0x3b7a2a);
    const ledBars = [];
    const ledOnM = new T.MeshStandardMaterial({ color: 0x40263f, emissive: 0xff38d8, emissiveIntensity: 0, roughness: 0.4 });
    [-12, 0, 12].forEach((dz, bi) => {
      const z = TZ + dz;
      box(TT, bedM, 46, 4, 8, TX, 2, z); box(TT, soilM, 44, 0.6, 6.6, TX, 4.2, z, false);
      for (let i = 0; i < 7; i++) {
        const x = TX - 19 + i * 6.3, s = 0.8 + ((i * 7 + bi * 3) % 5) / 10;
        cyl(TT, stemM, 0.35, 4 * s, x, 4.5 + 2 * s, z, false);
        sph(TT, (i + bi) % 2 ? leafM : leaf2, 2.6 * s, 2 * s, 2.6 * s, x, 6.6 + 3.6 * s, z);
      }
      ledBars.push(box(TT, ledOnM, 44, 0.8, 1.6, TX, 19.5, z, false));
      box(TT, frameM, 0.4, 2, 0.4, TX - 20, 20.5, z, false); box(TT, frameM, 0.4, 2, 0.4, TX + 20, 20.5, z, false);
    });
    const ledLight = new T.PointLight(0xff4fe0, 0, 70, 1.8); ledLight.position.set(TX, 17, TZ); TT.add(ledLight);
    // cảm biến ánh sáng (quang trở) trên cột
    cyl(TT, frameM, 0.4, 12, TX + 24, 6, TZ + 18); box(TT, mat(0x2b5fb8), 3, 1.2, 2.4, TX + 24, 12.6, TZ + 18);
    // bể tưới + phao + bơm 7V + ống tưới
    const tankX = -22, tankZ = 12;
    cyl(TT, mat(0x2d3e4a), 7.6, 1, tankX, 0.5, tankZ);
    const tankShell = cyl(TT, glass(0xa8d8ff, 0.22), 7, 16, tankX, 9, tankZ, false);
    const waterM = glass(0x2f8fe0, 0.75); waterM.depthWrite = true;
    const tankWater = cyl(TT, waterM, 6.6, 1, tankX, 1.5, tankZ, false);
    const tankFloat = sph(TT, mat(0xffd23a), 1.3, 1.3, 1.3, tankX + 3.5, 10, tankZ);
    const pump = box(TT, mat(0x1f6fd6, { metalness: 0.3, roughness: 0.4 }), 6, 5, 5, tankX, 2.5, tankZ + 12);
    cyl(TT, mat(0x93a3ad, { metalness: 0.6, roughness: 0.3 }), 1.6, 4, tankX - 3.2, 2.5, tankZ + 12).rotation.z = Math.PI / 2;
    const pipeM = mat(0x1d1d1d, { roughness: 0.5 });
    rod(TT, pipeM, [tankX, 5, tankZ + 12], [tankX, 21, tankZ + 12], 0.6);
    rod(TT, pipeM, [tankX, 21, tankZ + 12], [tankX, 21, TZ], 0.6);
    rod(TT, pipeM, [tankX, 21, TZ], [TX - 24, 21, TZ], 0.6);
    // giọt nước tưới
    const DROPS = 160, dropPos = new Float32Array(DROPS * 3), dropSpeed = new Float32Array(DROPS);
    for (let i = 0; i < DROPS; i++) { dropPos[i * 3] = TX - 21 + Math.random() * 42; dropPos[i * 3 + 1] = 4 + Math.random() * 16; dropPos[i * 3 + 2] = TZ + [-12, 0, 12][i % 3] + (Math.random() - 0.5) * 5; dropSpeed[i] = 18 + Math.random() * 14; }
    const dropGeo = new T.BufferGeometry(); dropGeo.setAttribute('position', new T.BufferAttribute(dropPos, 3));
    const drops = new T.Points(dropGeo, new T.PointsMaterial({ color: 0x8fd3ff, size: 0.9, transparent: true, opacity: 0.85, depthWrite: false })); drops.visible = false; TT.add(drops);

    // ===================================================== CHĂN NUÔI
    const CN = zone('cn'); const CX = 14, CZ = -36, CW = 34, CD = 22, CH = 16;
    const wallM = mat(0xd9b98a, { roughness: 0.9 }), roofM = mat(0x8f3424, { roughness: 0.7 }), woodM = mat(0x7a5233);
    const front = CZ + CD / 2;
    box(CN, wallM, CW, CH, 1.2, CX, CH / 2, CZ - CD / 2);                             // vách sau
    box(CN, wallM, 1.2, CH, CD, CX - CW / 2, CH / 2, CZ); box(CN, wallM, 1.2, CH, CD, CX + CW / 2, CH / 2, CZ);
    const DW = 7, DH = 9;                                                              // cửa chuồng
    box(CN, wallM, (CW - DW) / 2, CH, 1.2, CX - (CW + DW) / 4, CH / 2, front);
    box(CN, wallM, (CW - DW) / 2, CH, 1.2, CX + (CW + DW) / 4, CH / 2, front);
    box(CN, wallM, DW, CH - DH, 1.2, CX, DH + (CH - DH) / 2, front);
    box(CN, mat(0x2a1a10), DW, DH, 0.4, CX, DH / 2, front - 1.5, false);               // bóng tối trong cửa
    // mái 2 mái
    const rH = 9, half = CD / 2 + 2, slope = Math.hypot(half, rH), ang = Math.atan2(rH, half);
    for (const s of [-1, 1]) { const r = box(CN, roofM, CW + 4, 0.9, slope, CX, CH + rH / 2, CZ + s * half / 2); r.rotation.x = s * ang; }
    const gable = new T.Shape([new T.Vector2(-CD / 2, 0), new T.Vector2(CD / 2, 0), new T.Vector2(0, rH)].map(v => v));
    for (const s of [-1, 1]) { const gm = new T.Mesh(new T.ShapeGeometry(gable), new T.MeshStandardMaterial({ color: 0xd9b98a, side: T.DoubleSide })); gm.rotation.y = Math.PI / 2; gm.position.set(CX + s * CW / 2, CH, CZ); CN.add(gm); }
    // quạt thông gió trên vách phải (PWR1)
    const fanX = CX + CW / 2 + 0.8;
    const fanRing = new T.Mesh(new T.TorusGeometry(4.2, 0.6, 8, 28), mat(0x34414b, { metalness: 0.5, roughness: 0.4 })); fanRing.rotation.y = Math.PI / 2; fanRing.position.set(fanX, 9, CZ); CN.add(fanRing);
    const fan = new T.Group(); fan.position.set(fanX + 0.3, 9, CZ); CN.add(fan);
    const bladeM = mat(0xcfd8de, { metalness: 0.4, roughness: 0.3 });
    for (let i = 0; i < 4; i++) { const b = box(fan, bladeM, 0.3, 3.6, 1.6, 0, 0, 0, false); b.geometry = UB; const p = new T.Group(); p.rotation.x = i * Math.PI / 2; b.position.set(0, 2, 0); b.rotation.y = 0.5; p.add(b); fan.add(p); }
    sph(fan, mat(0x222a30), 0.6, 0.9, 0.9, 0.2, 0, 0);
    // quạt hút khí trên nóc (RLY2) – tua bin xoay
    const ventBase = cyl(CN, mat(0x8b9aa3, { metalness: 0.6, roughness: 0.3 }), 2.2, 3, CX - 8, CH + rH - 1.5, CZ);
    const turbine = new T.Group(); turbine.position.set(CX - 8, CH + rH + 2.2, CZ); CN.add(turbine);
    const turbM = mat(0xc4ced4, { metalness: 0.7, roughness: 0.25 });
    for (let i = 0; i < 10; i++) { const b = box(turbine, turbM, 0.25, 3.2, 1.4, Math.cos(i / 10 * Math.PI * 2) * 2.4, 0, Math.sin(i / 10 * Math.PI * 2) * 2.4, false); b.rotation.y = -i / 10 * Math.PI * 2 + 0.6; }
    cyl(turbine, turbM, 2.8, 0.4, 0, 1.8, 0, false);
    // cảm biến nhiệt SHT31 trong chuồng (hộp nhỏ trên vách)
    box(CN, mat(0xf2f2f2), 2.4, 3, 1, CX - CW / 2 + 1.4, 11, CZ + 4);
    // hành lang cửa + 2 tia IR (A ngoài, B trong)
    const runL = 9, runZ0 = front + 0.6;
    box(CN, woodM, 0.8, 5, runL, CX - DW / 2 - 0.4, 2.5, runZ0 + runL / 2); box(CN, woodM, 0.8, 5, runL, CX + DW / 2 + 0.4, 2.5, runZ0 + runL / 2);
    const IRZ = { b: runZ0 + 2.5, a: runZ0 + 6.5 };
    const beams = {};
    for (const k of ['a', 'b']) {
      const z = IRZ[k];
      box(CN, mat(0x222a33), 1.2, 6.4, 1.2, CX - DW / 2 - 0.4, 3.2, z); box(CN, mat(0x222a33), 1.2, 6.4, 1.2, CX + DW / 2 + 0.4, 3.2, z);
      const ledM = new T.MeshBasicMaterial({ color: 0xff2a3a });
      sph(CN, ledM, 0.45, 0.45, 0.45, CX - DW / 2 + 0.3, 5.4, z); sph(CN, ledM, 0.45, 0.45, 0.45, CX + DW / 2 - 0.3, 5.4, z);
      const bm = new T.MeshBasicMaterial({ color: 0xff2a3a, transparent: true, opacity: 0.75, depthWrite: false });
      const beam = rod(CN, bm, [CX - DW / 2, 3.2, z], [CX + DW / 2, 3.2, z], 0.18);
      beams[k] = { beam, bm, ledM, cut: false };
    }
    // ESP32-CAM trên cửa chuồng (đếm gà bằng camera + Pi 5): cột, tay đỡ, thân camera nhìn xuống lối đi
    const camM = mat(0x1d2730, { roughness: 0.5 });
    rod(CN, mat(0x7c8790, { metalness: 0.5 }), [CX + DW / 2 + 2.5, 0, runZ0 + 4.5], [CX + DW / 2 + 2.5, 15, runZ0 + 4.5], 0.4);
    rod(CN, mat(0x7c8790, { metalness: 0.5 }), [CX + DW / 2 + 2.5, 15, runZ0 + 4.5], [CX, 15, runZ0 + 4.5], 0.3);
    box(CN, camM, 3.2, 1.6, 3.2, CX, 14, runZ0 + 4.5);
    const lens = cyl(CN, mat(0x0a0f14, { metalness: 0.6, roughness: 0.2 }), 0.7, 0.6, CX, 13, runZ0 + 4.5, false);
    sph(CN, new T.MeshBasicMaterial({ color: 0x3ccf8e }), 0.25, 0.25, 0.25, CX + 1.2, 14.9, runZ0 + 4.5);
    // hàng rào sân
    const YX0 = -12, YX1 = 38, YZ0 = front, YZ1 = 17;
    const fenceM = mat(0xe9dcc4, { roughness: 0.8 });
    const fence = (a, b) => { const n = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 5)); for (let i = 0; i <= n; i++) { const t = i / n; box(CN, fenceM, 0.7, 5, 0.7, a[0] + (b[0] - a[0]) * t, 2.5, a[1] + (b[1] - a[1]) * t); } rod(CN, fenceM, [a[0], 4.2, a[1]], [b[0], 4.2, b[1]], 0.28); rod(CN, fenceM, [a[0], 2, a[1]], [b[0], 2, b[1]], 0.28); };
    fence([YX0, YZ0], [YX0, YZ1]); fence([YX0, YZ1], [YX1, YZ1]); fence([YX1, YZ1], [YX1, YZ0]);
    fence([YX0, YZ0], [CX - CW / 2, YZ0]); fence([CX + CW / 2, YZ0], [YX1, YZ0]);
    const sand = new T.Mesh(new T.PlaneGeometry(YX1 - YX0, YZ1 - YZ0), mat(0xc9ae7f, { roughness: 1 })); sand.rotation.x = -Math.PI / 2; sand.position.set((YX0 + YX1) / 2, -0.2, (YZ0 + YZ1) / 2); sand.receiveShadow = true; CN.add(sand);
    // máng ăn tự động (servo mở cửa phễu) + loadcell cũ bỏ
    const FX = 29, FZ = 6;
    box(CN, mat(0x9aa5ad, { metalness: 0.5, roughness: 0.4 }), 14, 2.4, 4, FX, 1.2, FZ);
    box(CN, mat(0xd4b25a), 13, 0.6, 3, FX, 2.2, FZ, false);
    const hopperM = glass(0xd8f0ff, 0.35);
    box(CN, hopperM, 6, 10, 6, FX, 11, FZ - 1, false); box(CN, mat(0xd4b25a), 5.4, 6, 5.4, FX, 9, FZ - 1, false);
    cyl(CN, mat(0x6e7a82), 0.4, 6, FX - 3.4, 3, FZ - 4, false); cyl(CN, mat(0x6e7a82), 0.4, 6, FX + 3.4, 3, FZ - 4, false);
    const flap = new T.Group(); flap.position.set(FX, 5.9, FZ - 1 + 3); CN.add(flap);
    box(flap, mat(0x2b6fd0), 5.6, 0.4, 3, 0, 0, -1.5, false);
    box(CN, mat(0x1d4f9a), 2.2, 2, 1.2, FX + 4.2, 6.5, FZ + 2);                         // servo MG90S
    const FEED = 40, feedPos = new Float32Array(FEED * 3);
    for (let i = 0; i < FEED; i++) { feedPos[i * 3] = FX + (Math.random() - 0.5) * 3; feedPos[i * 3 + 1] = 2.5 + Math.random() * 3; feedPos[i * 3 + 2] = FZ + 0.5 + (Math.random() - 0.5) * 1.5; }
    const feedGeo = new T.BufferGeometry(); feedGeo.setAttribute('position', new T.BufferAttribute(feedPos, 3));
    const feed = new T.Points(feedGeo, new T.PointsMaterial({ color: 0xf0cf6a, size: 0.8 })); feed.visible = false; CN.add(feed);
    // gà
    const chickM = [mat(0xf6f1e7), mat(0xc9762e), mat(0x8a4b22), mat(0xf6f1e7)], combM = mat(0xd8262e), beakM = mat(0xf2b02a);
    function makeChick(i) {
      const g = new T.Group(); const bm = chickM[i % chickM.length];
      sph(g, bm, 2.1, 1.7, 1.5, 0, 2.6, 0); sph(g, bm, 1.0, 1.0, 1.0, 1.9, 4.1, 0);
      const tail = sph(g, bm, 0.9, 1.3, 0.6, -2, 3.6, 0); tail.rotation.z = 0.5;
      sph(g, combM, 0.5, 0.55, 0.25, 1.9, 5.1, 0);
      const beak = new T.Mesh(new T.ConeGeometry(0.35, 0.9, 6), beakM); beak.rotation.z = -Math.PI / 2; beak.position.set(2.9, 4, 0); g.add(beak);
      cyl(g, beakM, 0.15, 1.3, 0.3, 0.65, 0.5, false); cyl(g, beakM, 0.15, 1.3, 0.3, 0.65, -0.5, false);
      g.scale.setScalar(1.05); CN.add(g);
      return { g, state: 'out', tgt: null, wait: Math.random() * 3, path: null, t: 0 };
    }
    const chicks = [];
    const inYard = () => { for (;;) { const x = YX0 + 4 + Math.random() * (YX1 - YX0 - 8), z = YZ0 + 4 + Math.random() * (YZ1 - YZ0 - 6); if (!(Math.abs(x - CX) < 7 && z < runZ0 + runL + 2) && !(Math.abs(x - FX) < 9 && Math.abs(z - FZ) < 4)) return [x, z]; } };
    function ensureChicks(n) { while (chicks.length < n) { const c = makeChick(chicks.length); const [x, z] = inYard(); c.g.position.set(x, 0, z); chicks.push(c); } }

    // ===================================================== THỦY SẢN
    const TS = zone('ts'); const AX = 64, AZ = -26, AW = 36, AD = 20, AH = 20;
    box(TS, mat(0x3b4a55, { metalness: 0.3 }), AW + 4, 4, AD + 4, AX, 2, AZ);            // chân bể
    const glassM = glass(0xbfe8ff, 0.18);
    const tank = new T.Mesh(UB, glassM); tank.scale.set(AW, AH, AD); tank.position.set(AX, 4 + AH / 2, AZ); TS.add(tank);
    const edges = new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(AW, AH, AD)), new T.LineBasicMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.5 })); edges.position.copy(tank.position); TS.add(edges);
    const pondM = new T.MeshStandardMaterial({ color: 0x2aa7d8, roughness: 0.15, transparent: true, opacity: 0.55, depthWrite: false });
    const pond = new T.Mesh(UB, pondM); pond.scale.set(AW - 1, 1, AD - 1); TS.add(pond);
    box(TS, mat(0xcbb48a, { roughness: 1 }), AW - 1, 1.6, AD - 1, AX, 4.8, AZ, false);   // sỏi đáy
    for (let i = 0; i < 6; i++) { const p = cyl(TS, mat(0x2e8a3c), 0.5, 5 + (i % 3) * 3, AX - 14 + i * 5.5, 7 + (i % 3) * 1.5, AZ - 6 + (i % 2) * 4, false); p.rotation.z = (i % 2 - 0.5) * 0.3; }
    const fishM = [mat(0xff7a2a, { roughness: 0.4 }), mat(0xffc23a, { roughness: 0.4 }), mat(0xf2f2f2, { roughness: 0.4 })];
    const fishes = [];
    for (let i = 0; i < 7; i++) {
      const g = new T.Group(); sph(g, fishM[i % 3], 1.7, 0.9, 0.6, 0, 0, 0);
      const tail = new T.Mesh(new T.ConeGeometry(0.8, 1.4, 4), fishM[i % 3]); tail.rotation.z = Math.PI / 2; tail.position.x = -2; g.add(tail);
      TS.add(g); fishes.push({ g, tail, r: 5 + (i % 4) * 2.2, sp: 0.25 + Math.random() * 0.25, ph: Math.random() * 6, y: 0.25 + (i % 5) * 0.13 });
    }
    // máy sục khí + ống + đá sủi + đầu đo oxy
    const aer = box(TS, mat(0x30a46a, { roughness: 0.4 }), 7, 5, 5, AX - AW / 2 - 7, 2.5, AZ + 10);
    const tubeM = mat(0xd6f0ff, { transparent: true, opacity: 0.7 });
    rod(TS, tubeM, [AX - AW / 2 - 7, 5, AZ + 10], [AX - AW / 2 - 7, AH + 6, AZ + 6], 0.35);
    rod(TS, tubeM, [AX - AW / 2 - 7, AH + 6, AZ + 6], [AX - 8, AH + 6, AZ + 6], 0.35);
    rod(TS, tubeM, [AX - 8, AH + 6, AZ + 6], [AX - 8, 6.4, AZ + 6], 0.35);
    cyl(TS, mat(0x6d7b85), 1.2, 1.2, AX - 8, 6.2, AZ + 6, false);
    const doProbe = cyl(TS, mat(0x1a1a1a), 0.7, 14, AX + 12, 4 + AH - 5, AZ - 5, false);
    rod(TS, mat(0x111111), [AX + 12, AH + 9, AZ - 5], [AX + 22, AH + 9, AZ + 4], 0.25);
    const fishFloat = sph(TS, mat(0xffd23a), 1.2, 1.2, 1.2, AX + 14, 10, AZ + 6);
    const BUB = 90, bubPos = new Float32Array(BUB * 3);
    for (let i = 0; i < BUB; i++) { bubPos[i * 3] = AX - 8 + (Math.random() - 0.5) * 2; bubPos[i * 3 + 1] = 6.5 + Math.random() * 14; bubPos[i * 3 + 2] = AZ + 6 + (Math.random() - 0.5) * 2; }
    const bubGeo = new T.BufferGeometry(); bubGeo.setAttribute('position', new T.BufferAttribute(bubPos, 3));
    const bubbles = new T.Points(bubGeo, new T.PointsMaterial({ color: 0xffffff, size: 0.9, transparent: true, opacity: 0.8, depthWrite: false })); bubbles.visible = false; TS.add(bubbles);

    // ===================================================== NĂNG LƯỢNG
    const NL = zone('nl'); const NX = -62, NZ = 38;
    const cells = canvasTex(256, 160, (g, w, h) => { g.fillStyle = '#0d2a5c'; g.fillRect(0, 0, w, h); g.strokeStyle = '#8fb3e8'; g.lineWidth = 2; for (let x = 0; x <= w; x += w / 8) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } for (let y = 0; y <= h; y += h / 5) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); } });
    const panel = new T.Group(); panel.position.set(NX, 13, NZ); panel.rotation.x = -0.55; NL.add(panel);
    box(panel, mat(0xb8c2c8, { metalness: 0.6, roughness: 0.3 }), 33, 1, 21, 0, -0.6, 0);
    const pv = new T.Mesh(new T.PlaneGeometry(32, 20), new T.MeshStandardMaterial({ map: cells.tex, roughness: 0.25, metalness: 0.4, emissive: 0x1b4fb0, emissiveIntensity: 0 })); pv.rotation.x = -Math.PI / 2; panel.add(pv);
    for (const sx of [-1, 1]) { box(NL, mat(0x9aa4aa, { metalness: 0.5 }), 1, 16, 1, NX + sx * 13, 8, NZ - 6); box(NL, mat(0x9aa4aa, { metalness: 0.5 }), 1, 8, 1, NX + sx * 13, 4, NZ + 7); }
    const batt = box(NL, mat(0x26323a, { roughness: 0.5 }), 14, 9, 8, NX + 30, 4.5, NZ + 4);
    box(NL, mat(0xd8262e), 1.6, 1, 1.6, NX + 26, 9.5, NZ + 4); box(NL, mat(0x222222), 1.6, 1, 1.6, NX + 34, 9.5, NZ + 4);
    const battLvl = box(NL, new T.MeshBasicMaterial({ color: 0x3ccf8e }), 10, 2, 0.3, NX + 30, 4.5, NZ + 8.2, false);
    box(NL, mat(0x34414b), 8, 6, 4, NX + 30, 3, NZ - 6);                                  // bộ sạc
    rod(NL, mat(0x111111), [NX, 6, NZ], [NX + 30, 3, NZ - 6], 0.3);

    // ===================================================== TRẠM ĐIỀU KHIỂN
    const DK = zone('dk'); const KX = 62, KZ = 36;
    box(DK, mat(0x3a4651, { roughness: 0.6 }), 32, 12, 12, KX, 6, KZ);
    const screenC = canvasTex(512, 300, () => {});
    const screen = new T.Mesh(new T.PlaneGeometry(20, 11.7), new T.MeshBasicMaterial({ map: screenC.tex, toneMapped: false }));
    const scrHold = new T.Group(); scrHold.position.set(KX - 2, 18, KZ - 3); scrHold.rotation.x = -0.25; DK.add(scrHold);
    box(scrHold, mat(0x111418), 21.5, 13.2, 1, 0, 0, -0.6); screen.position.z = 0.02; scrHold.add(screen);
    box(DK, mat(0x111418), 2, 6, 2, KX - 2, 12.5, KZ - 4);
    // hộp gateway KD-GW + module relay
    box(DK, mat(0xf0f2f2, { roughness: 0.5 }), 12, 4, 10, KX + 10, 14, KZ + 1);
    box(DK, mat(0xe8ecee, { roughness: 0.5 }), 9, 3.6, 7, KX + 10, 12.4 + 4.4, KZ + 1);
    const gwLed = sph(DK, new T.MeshBasicMaterial({ color: 0x3ccf8e }), 0.45, 0.45, 0.45, KX + 15.9, 14.6, KZ + 4);
    // 4 nút bấm
    [0xe23b3b, 0x3cc46a, 0xf08a32, 0x3d9bf0].forEach((c, i) => { cyl(DK, mat(c, { roughness: 0.35 }), 1.1, 0.9, KX - 12 + i * 3.4, 12.4, KZ + 4, false); });
    // đèn xoay cảnh báo + còi
    cyl(DK, mat(0x7c8790, { metalness: 0.5 }), 0.6, 22, KX + 19, 11, KZ - 4);
    const beaconM = new T.MeshStandardMaterial({ color: 0xff8a1a, emissive: 0xff6a00, emissiveIntensity: 0.05, transparent: true, opacity: 0.85 });
    const beacon = sph(DK, beaconM, 2.2, 2.6, 2.2, KX + 19, 24, KZ - 4);
    const beaconLight = new T.SpotLight(0xff7a10, 0, 90, 0.5, 0.6, 1.5); beaconLight.position.set(KX + 19, 24, KZ - 4); DK.add(beaconLight); DK.add(beaconLight.target);
    const horn = new T.Mesh(new T.ConeGeometry(1.8, 3.2, 16, 1, true), mat(0xdfe4e8, { side: T.DoubleSide })); horn.rotation.z = Math.PI / 2; horn.position.set(KX + 21.5, 19, KZ - 4); DK.add(horn);

    // ---------- thẻ thông tin HTML gắn theo vị trí 3D
    const TAG_POS = { tt: [TX, 40, TZ], cn: [CX, 34, CZ], ts: [AX, 30, AZ], nl: [NX, 30, NZ], dk: [KX, 32, KZ] };
    const tags = Object.entries(TAG_POS).map(([z, p]) => {
      const el = document.createElement('div'); el.className = 'tag'; el.style.setProperty('--c', '#' + ZC[z].toString(16).padStart(6, '0'));
      el.addEventListener('click', e => { e.stopPropagation(); opts.onPick && opts.onPick(z); });
      host.parentElement.appendChild(el); return { zone: z, el, pos: new T.Vector3(...p) };
    });

    // ---------- chọn khu bằng chuột/chạm
    const ray = new T.Raycaster(), ndc = new T.Vector2(); let down = null;
    renderer.domElement.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; idle = 0; controls.autoRotate = false; });
    renderer.domElement.addEventListener('pointerup', e => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
      const r = renderer.domElement.getBoundingClientRect();
      ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const hit = ray.intersectObjects(Object.values(zones), true)[0];
      if (hit) { let o = hit.object; while (o && !o.userData.zone) o = o.parent; if (o) opts.onPick && opts.onPick(o.userData.zone); }
    });
    renderer.domElement.addEventListener('wheel', () => { idle = 0; controls.autoRotate = false; }, { passive: true });

    // ---------- bay camera
    let fly = null, idle = 0, view = 'tong';
    function flyTo(v) {
      const V = VIEWS[v]; if (!V) return; view = v; controls.autoRotate = false; idle = 0;
      fly = { t: 0, p0: camera.position.clone(), t0: controls.target.clone(), p1: new T.Vector3(...V.c), t1: new T.Vector3(...V.t) };
    }

    // ---------- dữ liệu → cảnh
    let D = { tele: {}, state: {}, cfg: {} };
    const target = { tank: 0.75, pond: 0.85 };
    let screenDirty = true;
    function update(d) {
      D = d || D; const t = D.tele || {}, s = D.state || {};
      target.tank = typeof t.muc_tt === 'number' ? Math.max(0.05, t.muc_tt / 100 * 0.85) : (t.lv_tt === 0 ? 0.12 : 0.72);
      target.pond = typeof t.muc_ts === 'number' ? Math.max(0.3, 0.3 + t.muc_ts / 100 * 0.6) : (t.lv_ts === 0 ? 0.5 : 0.85);
      ledBars.forEach(b => { b.material.emissiveIntensity = (s.led || 0) / 100 * 2.2; });
      ledLight.intensity = (s.led || 0) / 100 * 2.4;
      drops.visible = !!s.bom; pump.material.emissive = new T.Color(s.bom ? 0x0b3a88 : 0x000000);
      bubbles.visible = !!s.suc; aer.material.emissive = new T.Color(s.suc ? 0x0e4a2a : 0x000000);
      feed.visible = !!s.an;
      beams.a.cut = !!t.ir_a; beams.b.cut = !!t.ir_b;
      for (const k of ['a', 'b']) { const b = beams[k]; b.bm.color.set(b.cut ? 0xffd23a : 0xff2a3a); b.bm.opacity = b.cut ? 0.25 : 0.75; b.ledM.color.set(b.cut ? 0xffd23a : 0xff2a3a); }
      // màu nước theo oxy: xanh trong (tốt) → xanh rêu đục (thiếu oxy)
      const q = Math.max(0, Math.min(1, ((t.do ?? 6) - 2.5) / 4.5));
      pondM.color.setRGB(0.42 - 0.26 * q, 0.5 + 0.15 * q, 0.22 + 0.63 * q);
      pv.material.emissiveIntensity = Math.min(1, (t.pv_w || 0) / 30) * 0.35;
      const lvl = Math.max(0, Math.min(1, ((t.bat_v || 12.4) - 11.6) / 2.2));
      battLvl.scale.x = Math.max(0.3, 10 * lvl); battLvl.position.x = NX + 30 - 5 + battLvl.scale.x / 2;
      battLvl.material.color.set(lvl > 0.5 ? 0x3ccf8e : lvl > 0.25 ? 0xf5a33b : 0xf2546a);
      gwLed.material.color.set(D.gw && D.gw.online ? 0x3ccf8e : 0xf2546a);
      // ánh sáng ban ngày theo quang trở (%)
      const day = Math.max(0, Math.min(1, (t.anh_sang || 0) / 60));
      sun.intensity = 0.25 + day * 1.0; hemi.intensity = 0.38 + day * 0.3;
      sun.color.setHSL(0.1, 0.5, 0.65 + day * 0.25);
      // số gà ngoài sân
      const total = Math.max(1, (D.cfg && D.cfg.ga_tong) || 10);
      ensureChicks(Math.min(40, total + 5));
      syncChicks(Math.max(0, total - (t.ga_trong ?? total)));
      screenDirty = true;
    }
    function syncChicks(wantOut) {
      const free = chicks.filter(c => !c.path);
      let out = free.filter(c => c.state === 'out');
      const inn = free.filter(c => c.state === 'in');
      while (out.length > wantOut && out.length) { const c = out.pop(); c.state = 'in'; c.g.visible = false; }
      while (out.length < wantOut && inn.length) { const c = inn.pop(); c.state = 'out'; const [x, z] = inYard(); c.g.position.set(x, 0, z); c.g.visible = true; out.push(c); }
    }
    // gà đi qua cửa khi có sự kiện IR (đúng chiều A→B vào / B→A ra)
    function evt(e) {
      if (!e || e.type !== 'ir') return;
      const zOut = runZ0 + runL + 3, zIn = front - 5;
      if (e.dir === 'vao') {
        const c = chicks.filter(c => c.state === 'out' && !c.path).sort((a, b) => a.g.position.distanceTo(new T.Vector3(CX, 0, zOut)) - b.g.position.distanceTo(new T.Vector3(CX, 0, zOut)))[0];
        if (!c) return;
        c.path = [[CX, zOut], [CX, zIn]]; c.g.position.set(CX + (Math.random() - 0.5), 0, zOut + 1); c.speed = 11; c.after = 'in';
      } else {
        const c = chicks.find(c => c.state === 'in' && !c.path); if (!c) return;
        c.g.visible = true; c.g.position.set(CX, 0, zIn); c.path = [[CX, zOut + 2], inYard()]; c.speed = 11; c.after = 'out';
      }
    }

    function drawScreen() {
      const g = screenC.ctx, w = 512, h = 300, t = D.tele || {}, s = D.state || {};
      g.fillStyle = '#06131d'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#47d6a0'; g.font = '600 26px sans-serif'; g.fillText('NNTM · KIM ĐỒNG', 20, 40);
      g.fillStyle = '#8ba5b7'; g.font = '20px sans-serif'; g.fillText(new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }), 400, 40);
      const rows = [['Ánh sáng', (t.anh_sang ?? '–') + ' %', '#3cc46a'], ['Chuồng gà', (t.t_cn ?? '–') + ' °C', '#f08a32'], ['Gà trong chuồng', `${t.ga_trong ?? '–'}/${(D.cfg || {}).ga_tong ?? '–'}`, '#f08a32'], ['Oxy hòa tan', (t.do ?? '–') + ' mg/L', '#3d9bf0'], ['Ắc quy', (t.bat_v ?? '–') + ' V', '#f2c14e']];
      rows.forEach(([a, b, c], i) => { const y = 88 + i * 42; g.fillStyle = c; g.fillRect(20, y - 20, 6, 26); g.fillStyle = '#c9d8e2'; g.font = '22px sans-serif'; g.fillText(a, 38, y); g.fillStyle = '#ffffff'; g.font = '600 24px monospace'; g.textAlign = 'right'; g.fillText(b, 490, y); g.textAlign = 'left'; });
      if (s.den_bao) { g.fillStyle = '#f2546a'; g.fillRect(0, h - 10, w, 10); }
      screenC.tex.needsUpdate = true;
    }

    // ---------- vòng lặp vẽ
    const clock = new T.Clock(); let screenT = 0, running = true;
    const tmpV = new T.Vector3();
    function frame() {
      if (!running) return; requestAnimationFrame(frame);
      const dt = Math.min(clock.getDelta(), 0.1), now = clock.elapsedTime, s = D.state || {}, t = D.tele || {};
      idle += dt; if (idle > 45 && view === 'tong' && !fly) controls.autoRotate = true;
      if (fly) {
        fly.t = Math.min(1, fly.t + dt / 1.1); const k = fly.t < 0.5 ? 2 * fly.t * fly.t : 1 - Math.pow(-2 * fly.t + 2, 2) / 2;
        camera.position.lerpVectors(fly.p0, fly.p1, k); controls.target.lerpVectors(fly.t0, fly.t1, k); if (fly.t >= 1) fly = null;
      }
      controls.update();
      // bể tưới / bể cá
      const tw = tankWater.scale.y + ((target.tank * 15) - tankWater.scale.y) * Math.min(1, dt * 1.5);
      tankWater.scale.y = tw; tankWater.position.y = 1.2 + tw / 2; tankFloat.position.y = 1.4 + tw;
      const ph = pond.scale.y + ((target.pond * (AH - 1)) - pond.scale.y) * Math.min(1, dt * 1.5);
      pond.scale.y = ph; pond.position.set(AX, 4.4 + ph / 2, AZ); fishFloat.position.y = 4.6 + ph + Math.sin(now * 2) * 0.15;
      // tưới
      if (drops.visible) { for (let i = 0; i < DROPS; i++) { dropPos[i * 3 + 1] -= dropSpeed[i] * dt; if (dropPos[i * 3 + 1] < 4.5) dropPos[i * 3 + 1] = 19; } dropGeo.attributes.position.needsUpdate = true; }
      // quạt + tua bin
      fan.rotation.x += dt * (s.quat || 0) / 100 * 22;
      turbine.rotation.y += dt * (s.hut ? 9 : 0.4);
      // cửa phễu máng ăn
      flap.rotation.x += ((s.an ? -1.2 : 0) - flap.rotation.x) * Math.min(1, dt * 8);
      if (feed.visible) { for (let i = 0; i < FEED; i++) { feedPos[i * 3 + 1] -= dt * 9; if (feedPos[i * 3 + 1] < 2.3) feedPos[i * 3 + 1] = 5.6; } feedGeo.attributes.position.needsUpdate = true; }
      // sục khí
      if (bubbles.visible) { const top = 4.4 + pond.scale.y; for (let i = 0; i < BUB; i++) { bubPos[i * 3 + 1] += dt * (7 + (i % 5)); bubPos[i * 3] += Math.sin(now * 3 + i) * dt * 0.8; if (bubPos[i * 3 + 1] > top) { bubPos[i * 3 + 1] = 6.5; bubPos[i * 3] = AX - 8 + (Math.random() - 0.5) * 2; } } bubGeo.attributes.position.needsUpdate = true; }
      // cá bơi: chậm & lờ đờ khi thiếu oxy
      const lively = Math.max(0.25, Math.min(1, ((t.do ?? 6) - 2) / 4));
      fishes.forEach((f, i) => {
        f.ph += dt * f.sp * lively; const a = f.ph;
        const x = AX + Math.cos(a) * (AW / 2 - 4) * (0.5 + 0.45 * Math.sin(a * 0.7 + i));
        const z = AZ + Math.sin(a) * (AD / 2 - 3) * 0.8;
        const y = 4.4 + Math.max(2, pond.scale.y * f.y + Math.sin(now + i) * 0.6);
        tmpV.set(x, y, z); const dir = tmpV.clone().sub(f.g.position);
        if (dir.lengthSq() > 1e-4) f.g.rotation.y = Math.atan2(-dir.z, dir.x);
        f.g.position.copy(tmpV); f.tail.rotation.y = Math.sin(now * 10 * lively + i) * 0.5;
      });
      // gà
      chicks.forEach(c => {
        if (c.state !== 'out' && !c.path) return;
        const p = c.g.position;
        let goal = null, sp = 3.5;
        if (c.path) { goal = c.path[0]; sp = c.speed; }
        else { c.wait -= dt; if (c.wait > 0) { c.g.children[1].position.y = 4.1 - Math.max(0, Math.sin(now * 6 + p.x)) * 0.9; return; } if (!c.tgt) c.tgt = inYard(); goal = c.tgt; }
        const dx = goal[0] - p.x, dz = goal[1] - p.z, L = Math.hypot(dx, dz);
        if (L < 0.5) {
          if (c.path) { c.path.shift(); if (!c.path.length) { c.path = null; c.state = c.after; if (c.state === 'in') c.g.visible = false; c.wait = 1 + Math.random() * 3; } }
          else { c.tgt = null; c.wait = 1 + Math.random() * 4; }
          return;
        }
        const st = Math.min(L, sp * dt); p.x += dx / L * st; p.z += dz / L * st;
        c.g.rotation.y = Math.atan2(-dz, dx); p.y = Math.abs(Math.sin(now * 14 + p.x)) * 0.35;
      });
      // đèn báo xoay
      if (s.den_bao) { beaconM.emissiveIntensity = 1.6 + Math.sin(now * 8) * 0.6; beaconLight.intensity = 3; beaconLight.target.position.set(KX + 19 + Math.cos(now * 5) * 40, 0, KZ - 4 + Math.sin(now * 5) * 40); }
      else { beaconM.emissiveIntensity = 0.05; beaconLight.intensity = 0; }
      horn.material.emissive = new T.Color(s.coi && Math.sin(now * 12) > 0 ? 0x661111 : 0x000000);
      screenT -= dt; if (screenT <= 0 && screenDirty) { drawScreen(); screenT = 1; screenDirty = false; }
      renderer.render(scene, camera);
      // thẻ HTML
      const w = renderer.domElement.clientWidth, h = renderer.domElement.clientHeight;
      tags.forEach(tg => {
        tmpV.copy(tg.pos).project(camera);
        const hide = tmpV.z > 1 || Math.abs(tmpV.x) > 1.05 || Math.abs(tmpV.y) > 1.05;
        tg.el.classList.toggle('hide', hide);
        if (!hide) tg.el.style.transform = `translate(${(tmpV.x * 0.5 + 0.5) * w}px,${(-tmpV.y * 0.5 + 0.5) * h}px) translate(-50%,-100%)`;
      });
    }
    frame();
    function resize() { camera.aspect = W() / H(); camera.updateProjectionMatrix(); renderer.setSize(W(), H()); }
    new ResizeObserver(resize).observe(host);
    document.addEventListener('visibilitychange', () => { if (document.hidden) running = false; else if (!running) { running = true; clock.getDelta(); frame(); } });
    return { update, evt, fly: flyTo, tags, resize, get view() { return view; } };
  };
})();
