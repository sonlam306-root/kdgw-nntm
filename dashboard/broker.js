// Embedded MQTT broker (aedes) for a stand-alone box (Raspberry Pi 5 at the NNTM model):
// replaces Mosquitto, same users and same ACL as deploy/setup-mosquitto.sh.
//   - server account  MQTT_USER / MQTT_PASS : read/write {prefix}/#
//   - gateway account GW_USER   / GW_PASS   : client id = device id, may only write
//       {prefix}/dev/{own id}/(status|info|tele|state|evt|ack) and read {prefix}/dev/{own id}/cmd
// Enabled with EMBEDDED_BROKER=1 (needs Node >= 20 and the optional dependency "aedes").
import net from 'node:net';
import crypto from 'node:crypto';

const same = (a, b) => {
  const x = Buffer.from(String(a ?? '')), y = Buffer.from(String(b ?? ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

export async function startBroker({ log = console } = {}) {
  const { Aedes } = await import('aedes');
  const PREFIX = (process.env.MQTT_PREFIX || 'nntm').replace(/[^A-Za-z0-9_-]/g, '');
  const port = Number(process.env.BROKER_PORT || 1883);
  const host = process.env.BROKER_HOST || '0.0.0.0';
  const srv = { user: process.env.MQTT_USER || 'nntm-server', pass: process.env.MQTT_PASS || '' };
  const gw = { user: process.env.GW_USER || PREFIX, pass: process.env.GW_PASS || '' };
  if (!srv.pass || !gw.pass) throw new Error('EMBEDDED_BROKER needs MQTT_PASS and GW_PASS in .env');

  const aedes = await Aedes.createBroker({ heartbeatInterval: 30000, connectTimeout: 15000 });
  const own = /^[A-Za-z0-9_-]{3,40}$/;
  const GW_WRITE = new Set(['status', 'info', 'tele', 'state', 'evt', 'ack']);

  aedes.authenticate = (client, username, password, cb) => {
    if (same(username, srv.user) && same(password, srv.pass)) { client.kdRole = 'server'; return cb(null, true); }
    if (same(username, gw.user) && same(password, gw.pass) && own.test(client.id)) { client.kdRole = 'gateway'; return cb(null, true); }
    log.warn?.(`[broker] login refused: user=${username} id=${client?.id}`);
    const e = new Error('bad credentials'); e.returnCode = 4; cb(e, false);
  };
  aedes.authorizePublish = (client, packet, cb) => {
    if (!client) return cb(null);
    if (packet.topic.startsWith('$SYS')) return cb(new Error('no $SYS'));
    if (client.kdRole === 'server') return cb(packet.topic.startsWith(PREFIX + '/') ? null : new Error('topic'));
    const p = packet.topic.split('/');
    const ok = p.length === 4 && p[0] === PREFIX && p[1] === 'dev' && p[2] === client.id && GW_WRITE.has(p[3]);
    cb(ok ? null : new Error('topic'));
  };
  aedes.authorizeSubscribe = (client, sub, cb) => {
    if (client.kdRole === 'server') return cb(null, sub.topic.startsWith(PREFIX + '/') ? sub : null);
    cb(null, sub.topic === `${PREFIX}/dev/${client.id}/cmd` ? sub : null);
  };
  aedes.on('client', c => c.kdRole === 'gateway' && log.log(`[broker] gateway ${c.id} connected`));
  aedes.on('clientDisconnect', c => c.kdRole === 'gateway' && log.log(`[broker] gateway ${c.id} disconnected`));

  const server = net.createServer(aedes.handle);
  await new Promise((res, rej) => { server.once('error', rej); server.listen(port, host, res); });
  log.log(`[broker] embedded MQTT on ${host}:${port} (prefix ${PREFIX}, gateway user ${gw.user})`);
  return { aedes, server, clients: () => aedes.connectedClients };
}
