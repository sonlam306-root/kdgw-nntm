// Đóng gói dashboard thành 1 file HTML chạy độc lập ở chế độ DEMO (không cần server):
//   node tools/build-preview.js  ->  dist/nntm-dashboard-demo.html
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const R = path.dirname(path.dirname(fileURLToPath(import.meta.url))), P = path.join(R, 'public');
const three = path.dirname(fileURLToPath(import.meta.resolve('three/package.json')));
const rd = f => fs.readFileSync(f, 'utf8');
let html = rd(path.join(P, 'index.html'));
const fontsCss = rd(path.join(P, 'fonts', 'fonts.css')).replace(/url\(\.\/([^)]+)\)/g, (_, f) => `url(data:font/woff2;base64,${fs.readFileSync(path.join(P, 'fonts', f)).toString('base64')})`);
html = html.replace('<link rel="stylesheet" href="/fonts/fonts.css">', `<style>${fontsCss}</style>`);
html = html.replace('<script src="/config.js"></script>\n', '').replace('<script src="/socket.io/socket.io.min.js"></script>\n', '');
const inl = (src, file) => { const tag = `<script src="${src}"></script>`; if (!html.includes(tag)) throw new Error('thiếu ' + src); html = html.replace(tag, () => `<script>${rd(file).replace(/<\/script/gi, '<\\/script')}</script>`); };
inl('/vendor/three/three.min.js', path.join(three, 'build', 'three.min.js'));
inl('/vendor/three-controls/OrbitControls.js', path.join(three, 'examples', 'js', 'controls', 'OrbitControls.js'));
for (const f of ['sim.js', 'twin.js', 'app.js']) inl('/' + f, path.join(P, f));
fs.mkdirSync(path.join(R, 'dist'), { recursive: true });
const out = path.join(R, 'dist', 'nntm-dashboard-demo.html'); fs.writeFileSync(out, html);
console.log(out, (fs.statSync(out).size / 1024 / 1024).toFixed(2) + ' MB');
