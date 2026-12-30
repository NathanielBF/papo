const express = require('express');
const app = express();
const http = require('http').createServer(app);
const io = require('socket.io')(http);
app.use(express.static(__dirname + '/public'));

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
