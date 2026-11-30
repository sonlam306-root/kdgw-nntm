// Gateway KD-GW giả cho NNTM: chạy đúng luật trong public/sim.js và nói chuyện qua MQTT y như firmware thật.
//   node tools/fake-gateway.js --url mqtt://127.0.0.1:1883 --user nntm --pass <GW_PASS> [--id nntm-fake01]
import mqtt from 'mqtt';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const P = (process.env.MQTT_PREFIX || 'nntm').replace(/[^A-Za-z0-9_-]/g, '');
const ID = arg('id', 'nntm-fake01'), T = `${P}/dev/${ID}`;
const ctx = {}; vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'sim.js'), 'utf8'), ctx);
const c = mqtt.connect(arg('url', 'mqtt://127.0.0.1:1883'), { clientId: ID, username: arg('user', process.env.GW_USER || 'nntm'), password: arg('pass', process.env.GW_PASS || ''),
  will: { topic: T + '/status', payload: 'offline', retain: true, qos: 1 }, reconnectPeriod: 3000 });
const pub = (k, o, retain = false) => { if (process.env.DEBUG) console.log('pub', k, c.connected); return c.connected && c.publish(`${T}/${k}`, typeof o === 'string' ? o : JSON.stringify(o), { retain, qos: k === 'status' || k === 'state' || k === 'ack' || k === 'evt' ? 1 : 0 }); };
const sim = ctx.NNTMSim.createSim({ emit: (type, p) => pub(type, p, type === 'state') });
c.on('connect', () => {
  console.log('[fake]', ID, 'connected');
  pub('status', 'online', true); pub('info', { fw: 'fake-1.0', ip: '127.0.0.1', mac: '00:00:00:00:00:01', profile: 'nntm' }, true);
  pub('state', sim.state(), true); c.subscribe(T + '/cmd');
});
c.on('error', e => console.error('[fake]', e.message));
c.on('message', (t, b) => { let j; try { j = JSON.parse(b); } catch { return; } const r = sim.cmd(j); pub('ack', { id: j.id, ...r, state: sim.state() }); });
let n = 0; setInterval(() => { sim.tick(1); if (++n % 5 === 0) pub('tele', sim.tele()); }, 1000);
