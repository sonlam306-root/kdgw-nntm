#!/usr/bin/env python3
"""NNTM · đếm gà ra/vào chuồng bằng ESP32-CAM, chạy trên Pi 5.

Đọc luồng MJPEG của ESP32-CAM gắn trên cửa chuồng (nhìn từ trên xuống lối đi), tách vật chuyển động khỏi nền,
theo dõi từng con và xét 2 vạch ảo giống 2 tia IR: vạch A (phía NGOÀI) và vạch B (phía TRONG).
  đi từ ngoài vạch A tới trong vạch B = VÀO,  ngược lại = RA,  quay đầu giữa 2 vạch = không đếm.
Mỗi lần đếm gửi lệnh MQTT {"cmd":"ga","dir":"vao"|"ra"} xuống gateway (gateway giữ số gà, lưu NVS, báo dashboard).

Không cần AI nhận dạng: OpenCV MOG2 (nhẹ, ~15 hình/giây trên Pi 5).
Cấu hình: DATA_DIR/vision.json (tạo sẵn lần đầu). Xem hình có vạch kẻ để căn chỉnh: http://<pi>/cam/stream (qua dashboard).

Cần: python3-opencv, python3-paho-mqtt, python3-numpy (apt trên Raspberry Pi OS).
Biến môi trường (đọc từ .env của dashboard): MQTT_URL, MQTT_USER, MQTT_PASS, MQTT_PREFIX, GW_ID (tuỳ chọn), DATA_DIR, VISION_PORT.
"""
import json, os, sys, time, threading, math, secrets, signal
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

import cv2
import numpy as np
import paho.mqtt.client as mqtt

HERE = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.abspath(os.path.join(HERE, '..', os.environ.get('DATA_DIR', './data')))
CFG_PATH = os.path.join(DATA_DIR, 'vision.json')
PREFIX = ''.join(c for c in os.environ.get('MQTT_PREFIX', 'nntm') if c.isalnum() or c in '_-')
PORT = int(os.environ.get('VISION_PORT', '8091'))

DEFAULT = {
    "url": "http://nntm-cam.local/stream",  # hoặc http://<IP camera>/stream
    "huong_vao": "len",       # gà đi VÀO chuồng theo chiều nào trong hình: "len" (lên), "xuong", "trai", "phai"
    "vach_a": 0.65,           # vạch NGOÀI, tính theo tỉ lệ chiều cao (hoặc chiều rộng nếu đi trái/phải) của khung hình
    "vach_b": 0.35,           # vạch TRONG
    "vung": [0.15, 0.0, 0.85, 1.0],   # vùng xét (x0, y0, x1, y1 theo tỉ lệ): chỉ lối cửa, bỏ phần sân xung quanh
    "dien_tich_min": 0.008,   # vật nhỏ hơn tỉ lệ này của khung hình thì bỏ (bóng, côn trùng)
    "bat_dau_sau_giay": 3,    # chờ nền ổn định sau khi bật
    "xoay": 0                 # xoay hình 0/90/180/270 nếu camera gắn lệch
}


def load_cfg():
    os.makedirs(DATA_DIR, exist_ok=True)
    cfg = dict(DEFAULT)
    try:
        with open(CFG_PATH, encoding='utf-8') as f:
            cfg.update(json.load(f))
    except FileNotFoundError:
        with open(CFG_PATH, 'w', encoding='utf-8') as f:
            json.dump(DEFAULT, f, ensure_ascii=False, indent=2)
    except Exception as e:
        print('[vision] vision.json lỗi, dùng mặc định:', e, flush=True)
    return cfg


class Counter:
    """Theo dõi vật chuyển động và đếm khi đi qua 2 vạch theo đúng thứ tự."""

    def __init__(self, cfg, on_count):
        self.cfg = cfg
        self.on_count = on_count
        self.bg = cv2.createBackgroundSubtractorMOG2(history=400, varThreshold=40, detectShadows=False)
        self.kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
        self.tracks = {}
        self.next_id = 1
        self.vao = 0
        self.ra = 0
        self.t0 = time.time()

    def _coord(self, cx, cy, w, h):
        """Toạ độ 0..1 dọc hướng đi VÀO: 0 = phía ngoài cùng, 1 = phía trong cùng."""
        d = self.cfg['huong_vao']
        if d == 'len':
            return 1 - cy / h
        if d == 'xuong':
            return cy / h
        if d == 'trai':
            return 1 - cx / w
        return cx / w

    def _zone(self, p):
        # vach_a / vach_b là vị trí trên khung hình; đổi về trục "đi vào"
        d = self.cfg['huong_vao']
        a, b = self.cfg['vach_a'], self.cfg['vach_b']
        if d in ('len', 'trai'):
            a, b = 1 - a, 1 - b
        if p < a:
            return 'ngoai'
        if p > b:
            return 'trong'
        return 'giua'

    def step(self, frame):
        h, w = frame.shape[:2]
        x0, y0, x1, y1 = self.cfg['vung']
        rx0, ry0, rx1, ry1 = int(x0 * w), int(y0 * h), int(x1 * w), int(y1 * h)
        roi = frame[ry0:ry1, rx0:rx1]
        mask = self.bg.apply(roi)
        if time.time() - self.t0 < self.cfg['bat_dau_sau_giay']:
            return []
        mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, self.kernel)
        mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, self.kernel, iterations=2)
        cnts, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        min_a = self.cfg['dien_tich_min'] * w * h
        dets = []
        for c in cnts:
            if cv2.contourArea(c) < min_a:
                continue
            bx, by, bw, bh = cv2.boundingRect(c)
            dets.append((bx + rx0, by + ry0, bw, bh))
        # ghép với vết cũ theo tâm gần nhất
        now = time.time()
        maxd = 0.25 * math.hypot(w, h)
        used = set()
        for tid, t in sorted(self.tracks.items()):
            best, bd = None, maxd
            for i, (bx, by, bw, bh) in enumerate(dets):
                if i in used:
                    continue
                d = math.hypot(bx + bw / 2 - t['cx'], by + bh / 2 - t['cy'])
                if d < bd:
                    best, bd = i, d
            if best is not None:
                used.add(best)
                bx, by, bw, bh = dets[best]
                self._update(t, bx, by, bw, bh, w, h, now)
        for i, (bx, by, bw, bh) in enumerate(dets):
            if i in used:
                continue
            t = {'id': self.next_id, 'cx': 0, 'cy': 0, 'box': None, 'start': None, 'zone': None, 'seen': now}
            self.next_id += 1
            self._update(t, bx, by, bw, bh, w, h, now)
            self.tracks[t['id']] = t
        for tid in [k for k, t in self.tracks.items() if now - t['seen'] > 1.5]:
            del self.tracks[tid]
        return [t for t in self.tracks.values() if now - t['seen'] < 0.2]

    def _update(self, t, bx, by, bw, bh, w, h, now):
        t['cx'], t['cy'], t['box'], t['seen'] = bx + bw / 2, by + bh / 2, (bx, by, bw, bh), now
        z = self._zone(self._coord(t['cx'], t['cy'], w, h))
        if t['zone'] is None:
            t['start'] = z if z != 'giua' else None
        elif z != t['zone']:
            if t['start'] is None and z != 'giua':
                t['start'] = z
            elif t['start'] == 'ngoai' and z == 'trong':
                self.vao += 1
                self.on_count('vao')
                t['start'] = 'trong'
            elif t['start'] == 'trong' and z == 'ngoai':
                self.ra += 1
                self.on_count('ra')
                t['start'] = 'ngoai'
        t['zone'] = z

    def draw(self, frame, live):
        h, w = frame.shape[:2]
        x0, y0, x1, y1 = self.cfg['vung']
        cv2.rectangle(frame, (int(x0 * w), int(y0 * h)), (int(x1 * w), int(y1 * h)), (120, 120, 120), 1)
        d = self.cfg['huong_vao']
        for key, col, lab in (('vach_a', (40, 140, 255), 'A ngoai'), ('vach_b', (80, 220, 120), 'B trong')):
            v = self.cfg[key]
            if d in ('len', 'xuong'):
                y = int(v * h)
                cv2.line(frame, (0, y), (w, y), col, 2)
                cv2.putText(frame, lab, (6, y - 6), cv2.FONT_HERSHEY_SIMPLEX, 0.55, col, 2)
            else:
                x = int(v * w)
                cv2.line(frame, (x, 0), (x, h), col, 2)
                cv2.putText(frame, lab, (x + 4, 18), cv2.FONT_HERSHEY_SIMPLEX, 0.55, col, 2)
        for t in live:
            bx, by, bw, bh = t['box']
            cv2.rectangle(frame, (bx, by), (bx + bw, by + bh), (0, 210, 255), 2)
            cv2.putText(frame, f"#{t['id']}", (bx, by - 4), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 210, 255), 1)
        cv2.rectangle(frame, (0, h - 26), (w, h), (10, 20, 30), -1)
        cv2.putText(frame, f"VAO {self.vao}   RA {self.ra}", (8, h - 8), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 2)
        return frame


class Gateway:
    """MQTT: tìm gateway NNTM đang online và gửi lệnh ga."""

    def __init__(self):
        u = urlparse(os.environ.get('MQTT_URL', 'mqtt://127.0.0.1:1883'))
        self.host, self.port = u.hostname or '127.0.0.1', u.port or 1883
        self.gw = os.environ.get('GW_ID', '')
        self.online = {}
        try:
            self.c = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id='nntm-vision-' + secrets.token_hex(3))
        except AttributeError:
            self.c = mqtt.Client(client_id='nntm-vision-' + secrets.token_hex(3))
        self.c.username_pw_set(os.environ.get('MQTT_USER', 'nntm-server'), os.environ.get('MQTT_PASS', ''))
        self.c.on_connect = self._on_connect
        self.c.on_message = self._on_message
        self.c.reconnect_delay_set(1, 10)
        self.c.connect_async(self.host, self.port, keepalive=30)
        self.c.loop_start()

    def _on_connect(self, c, *a):
        print(f'[vision] MQTT {self.host}:{self.port} ok', flush=True)
        c.subscribe(f'{PREFIX}/dev/+/status')

    def _on_message(self, c, ud, msg):
        parts = msg.topic.split('/')
        if len(parts) == 4:
            self.online[parts[2]] = msg.payload.decode(errors='ignore') == 'online'

    def target(self):
        if self.gw:
            return self.gw
        on = [k for k, v in self.online.items() if v]
        return on[-1] if on else None

    def send(self, d):
        gw = self.target()
        if not gw:
            print('[vision] chưa thấy gateway online, bỏ qua', d, flush=True)
            return
        payload = json.dumps({'id': 'cam-' + secrets.token_hex(3), 'cmd': 'ga', 'dir': d})
        self.c.publish(f'{PREFIX}/dev/{gw}/cmd', payload, qos=1)
        print(f'[vision] gà {d} -> {gw}', flush=True)


class Shared:
    lock = threading.Lock()
    jpg = None
    status = {'cam': False, 'fps': 0, 'vao': 0, 'ra': 0, 'url': ''}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        if self.path.startswith('/status'):
            body = json.dumps(Shared.status).encode()
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        elif self.path.startswith('/jpg'):
            with Shared.lock:
                j = Shared.jpg
            if not j:
                self.send_error(503)
                return
            self.send_response(200)
            self.send_header('Content-Type', 'image/jpeg')
            self.send_header('Content-Length', str(len(j)))
            self.end_headers()
            self.wfile.write(j)
        elif self.path.startswith('/stream'):
            self.send_response(200)
            self.send_header('Content-Type', 'multipart/x-mixed-replace; boundary=f')
            self.end_headers()
            last = None
            try:
                while True:
                    with Shared.lock:
                        j = Shared.jpg
                    if j is not None and j is not last:
                        self.wfile.write(b'--f\r\nContent-Type: image/jpeg\r\nContent-Length: ' + str(len(j)).encode() + b'\r\n\r\n' + j + b'\r\n')
                        last = j
                    time.sleep(0.07)
            except (BrokenPipeError, ConnectionResetError):
                pass
        else:
            self.send_error(404)


def main():
    cfg = load_cfg()
    gw = Gateway()
    counter = Counter(cfg, gw.send)
    srv = ThreadingHTTPServer(('127.0.0.1', PORT), Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    signal.signal(signal.SIGTERM, lambda *a: sys.exit(0))
    print(f'[vision] camera {cfg["url"]}  ·  hình có vạch: http://127.0.0.1:{PORT}/stream', flush=True)
    rot = {90: cv2.ROTATE_90_CLOCKWISE, 180: cv2.ROTATE_180, 270: cv2.ROTATE_90_COUNTERCLOCKWISE}.get(int(cfg.get('xoay', 0)))
    while True:
        cap = cv2.VideoCapture(cfg['url'])
        if not cap.isOpened():
            Shared.status.update(cam=False, url=cfg['url'])
            print('[vision] chưa mở được camera, thử lại sau 5 s', flush=True)
            time.sleep(5)
            continue
        Shared.status.update(cam=True, url=cfg['url'])
        n, t0 = 0, time.time()
        while True:
            ok, frame = cap.read()
            if not ok:
                break
            if rot is not None:
                frame = cv2.rotate(frame, rot)
            if frame.shape[1] > 640:
                frame = cv2.resize(frame, (640, int(frame.shape[0] * 640 / frame.shape[1])))
            live = counter.step(frame)
            out = counter.draw(frame, live)
            ok2, buf = cv2.imencode('.jpg', out, [cv2.IMWRITE_JPEG_QUALITY, 70])
            if ok2:
                with Shared.lock:
                    Shared.jpg = buf.tobytes()
            n += 1
            if time.time() - t0 >= 2:
                Shared.status.update(fps=round(n / (time.time() - t0), 1), vao=counter.vao, ra=counter.ra)
                n, t0 = 0, time.time()
        cap.release()
        Shared.status.update(cam=False)
        print('[vision] mất hình camera, nối lại', flush=True)
        time.sleep(2)


if __name__ == '__main__':
    main()
