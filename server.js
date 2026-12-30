const express = require('express');
const app = express();
const http = require('http').createServer(app);
const io = require('socket.io')(http);
// Senha de acesso, definida na variável de ambiente SENHA
function auth(req, res, next) {
  const senha = process.env.SENHA;
  if (!senha) return next();
  const basic = (req.headers.authorization || '').split(' ')[1] || '';
  const texto = Buffer.from(basic, 'base64').toString();
  if (texto.slice(texto.indexOf(':') + 1) === senha) return next();
  res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="Papo", charset="UTF-8"' });
  res.end('Senha necessaria');
}
app.use(auth);
io.engine.use(auth);
app.use(express.static(__dirname + '/public'));

// Gera credenciais TURN temporárias da Cloudflare (as chaves ficam só no servidor)
app.get('/ice', async (req, res) => {
  const { TURN_KEY_ID: id, TURN_KEY_API_TOKEN: token } = process.env;
  const fallback = { iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] };
  if (!id || !token) return res.json(fallback);
  try {
    const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${id}/credentials/generate-ice-servers`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ttl: 86400 })
    });
    if (!r.ok) throw new Error('Cloudflare respondeu ' + r.status);
    res.json(await r.json());
  } catch (e) {
    console.error(e.message);
    res.json(fallback);
  }
});

io.on('connection', s => {
  const peer = id => io.sockets.sockets.get(id);
  const leave = () => {
    const room = s.data.room;
    if (!room) return;
    s.leave(room);
    s.to(room).emit('left', s.id);
    s.data.room = null;
  };
  s.on('join', ({ room, name, mic, cam } = {}) => {
    leave();
    room = String(room).slice(0, 30);
    Object.assign(s.data, { room, name: String(name).slice(0, 24), mic: !!mic, cam: !!cam });
    const others = [...(io.sockets.adapter.rooms.get(room) || [])]
      .map(id => ({ id, ...peer(id).data }));
    s.join(room);
    s.emit('peers', others);
  });
  s.on('signal', ({ to, data } = {}) => {
    if (s.data.room && peer(to)?.data.room === s.data.room)
      io.to(to).emit('signal', { from: s.id, name: s.data.name, data });
  });
  s.on('state', ({ mic, cam } = {}) => {
    Object.assign(s.data, { mic: !!mic, cam: !!cam });
    if (s.data.room) s.to(s.data.room).emit('state', { id: s.id, mic: !!mic, cam: !!cam });
  });
  s.on('chat', text => {
    if (s.data.room) io.to(s.data.room).emit('chat', { name: s.data.name, text: String(text).slice(0, 500) });
  });
  s.on('leave', leave);
  s.on('disconnecting', leave);
});

const port = process.env.PORT || 3000;
http.listen(port, () => console.log(`Aberto em http://localhost:${port}`));
