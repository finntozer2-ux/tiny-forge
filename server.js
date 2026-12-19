'use strict';
// Tiny Forge relay server.
// A room has one host and one guest. The server only forwards messages between them,
// so the game logic stays in the browsers. Rooms survive short disconnects (GRACE_MS).
const http = require('http');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 8787;
// Optional: comma-separated list of page origins allowed to connect, e.g. "https://me.github.io".
// Leave empty to allow any origin (also needed if you open the game from a local file).
const ALLOWED = (process.env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
const GRACE_MS = 90 * 1000;      // how long a room waits for its host to come back
const MAX_ROOMS = 500;
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no I, O, 0, 1

const rooms = new Map();         // code -> { code, token, host, guest, timer }

const newCode = () => {
  for (;;) {
    let c = 'TF-';
    for (let i = 0; i < 6; i++) c += ALPHA[crypto.randomInt(ALPHA.length)];
    if (!rooms.has(c)) return c;
  }
};
const send = (ws, o) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };
const closeLater = ws => setTimeout(() => { try { ws.close(); } catch (e) {} }, 200);
const reject = (ws, why) => { send(ws, { t: 'error', why }); closeLater(ws); };

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/plain' });
  res.end('Tiny Forge relay is running. Open rooms: ' + rooms.size + '\n');
});

const wss = new WebSocketServer({
  server,
  maxPayload: 5 * 1024 * 1024,
  verifyClient: info => !ALLOWED.length || ALLOWED.includes(info.origin)
});

function handshake(ws, m) {
  if (m.t === 'host') {
    // Resume an existing room (after a dropped connection) when the secret token matches.
    if (typeof m.code === 'string' && m.code) {
      const room = rooms.get(m.code);
      if (!room || room.token !== m.token) return reject(ws, 'notfound');
      clearTimeout(room.timer); room.timer = null;
      if (room.host && room.host !== ws) { const old = room.host; old.room = null; try { old.terminate(); } catch (e) {} }
      room.host = ws; ws.room = room; ws.role = 'host';
      send(ws, { t: 'hosted', code: room.code, resumed: true, guest: !!room.guest });
      send(room.guest, { t: 'peer_back' });
      return;
    }
    if (rooms.size >= MAX_ROOMS) return reject(ws, 'busy');
    const room = { code: newCode(), token: crypto.randomBytes(12).toString('hex'), host: ws, guest: null, timer: null };
    rooms.set(room.code, room);
    ws.room = room; ws.role = 'host';
    send(ws, { t: 'hosted', code: room.code, token: room.token });
    return;
  }
  if (m.t === 'join') {
    const code = String(m.code || '').trim().toUpperCase();
    const room = rooms.get(code);
    if (!room || (!room.host && !m.resume)) return reject(ws, 'notfound');
    // Newest guest wins, so a refreshed or retrying guest can always get back in.
    if (room.guest && room.guest !== ws) {
      const old = room.guest; old.room = null;
      send(old, { t: 'kicked' }); closeLater(old);
    }
    room.guest = ws; ws.room = room; ws.role = 'guest';
    send(ws, { t: 'joined', resumed: !!m.resume, hostAway: !room.host });
    send(room.host, { t: m.resume ? 'peer_back' : 'peer_joined' });
    return;
  }
  reject(ws, 'bad');
}

function leave(ws) {
  const room = ws.room;
  if (!room) return;
  ws.room = null;
  if (ws.role === 'host' && room.host === ws) {
    room.host = null;
    send(room.guest, { t: 'peer_left' });
    clearTimeout(room.timer);
    room.timer = setTimeout(() => {
      if (room.host) return;
      send(room.guest, { t: 'room_closed' });
      if (room.guest) closeLater(room.guest);
      rooms.delete(room.code);
    }, GRACE_MS);
  } else if (ws.role === 'guest' && room.guest === ws) {
    room.guest = null;
    send(room.host, { t: 'peer_left' });
  }
}

wss.on('connection', ws => {
  ws.isAlive = true;
  ws.tokens = 40; ws.last = Date.now();
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('message', raw => {
    // Simple rate limit: about 20 messages per second with a burst of 40.
    const now = Date.now();
    ws.tokens = Math.min(40, ws.tokens + (now - ws.last) / 1000 * 20); ws.last = now;
    if (ws.tokens < 1) return;
    ws.tokens -= 1;
    let m;
    try { m = JSON.parse(raw.toString()); } catch (e) { return; }
    if (!m || typeof m.t !== 'string') return;
    if (!ws.room) return handshake(ws, m);
    if (m.t === 'msg') send(ws.role === 'host' ? ws.room.guest : ws.room.host, { t: 'msg', d: m.d });
  });
  ws.on('close', () => leave(ws));
  ws.on('error', () => {});
});

// Drop dead connections (phones that lost signal, closed laptops) so rooms don't linger.
setInterval(() => {
  wss.clients.forEach(ws => {
    if (!ws.isAlive) { ws.terminate(); return; }
    ws.isAlive = false;
    try { ws.ping(); } catch (e) {}
  });
}, 25000);

server.listen(PORT, () => console.log('Tiny Forge relay listening on port ' + PORT));
