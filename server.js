const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' },
  pingInterval: 20000,
  pingTimeout: 60000
});

app.use(express.static(path.join(__dirname, 'public')));

// Route controller page
app.get('/controller', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'controller.html'));
});

// ── Room state ──
// rooms[code] = { hostSocketId, players: {A: socketId, B: socketId}, ready: {A,B}, state: 'waiting'|'ready'|'playing' }
const rooms = {};

function makeCode() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

function getRoomBySocket(socketId) {
  for (const [code, room] of Object.entries(rooms)) {
    if (room.hostSocketId === socketId) return { code, room };
    if (room.players.A === socketId || room.players.B === socketId) return { code, room };
  }
  return null;
}

io.on('connection', (socket) => {

  // ── HOST creates a game ──
  socket.on('create_game', () => {
    let code = makeCode();
    while (rooms[code]) code = makeCode();
    rooms[code] = {
      hostSocketId: socket.id,
      players: { A: null, B: null },
      ready: { A: false, B: false },
      state: 'waiting'
    };
    socket.join(code);
    socket.emit('game_created', { code });
    console.log(`[${code}] Game created by host ${socket.id}`);
  });

  // ── PLAYER joins a game ──
  socket.on('join_game', ({ code }) => {
    const room = rooms[code];
    if (!room) { socket.emit('join_error', 'Room not found'); return; }
    if (room.state === 'playing') { socket.emit('join_error', 'Game already in progress'); return; }

    let slot = null;
    if (!room.players.A) slot = 'A';
    else if (!room.players.B) slot = 'B';
    else { socket.emit('join_error', 'Room is full'); return; }

    room.players[slot] = socket.id;
    socket.join(code);
    socket.emit('joined', { slot, code });
    io.to(code).emit('player_joined', { slot, players: room.players });
    console.log(`[${code}] Player ${slot} joined (${socket.id})`);

    // Tell host who has joined
    io.to(room.hostSocketId).emit('lobby_update', {
      A: !!room.players.A,
      B: !!room.players.B,
      readyA: room.ready.A,
      readyB: room.ready.B
    });
  });

  // ── PLAYER reclaims their slot after a reconnect ──
  socket.on('rejoin_game', ({ code, slot }) => {
    const room = rooms[code];
    if (!room) { socket.emit('join_error', 'Room not found'); return; }
    if (slot !== 'A' && slot !== 'B') return;

    // Cancel any pending eviction for this slot, then re-bind it to the new socket id
    if (room.pendingLeave && room.pendingLeave[slot]) {
      clearTimeout(room.pendingLeave[slot]);
      delete room.pendingLeave[slot];
    }
    room.players[slot] = socket.id;
    socket.join(code);
    socket.emit('joined', { slot, code });
    io.to(code).emit('player_joined', { slot, players: room.players });
    console.log(`[${code}] Player ${slot} reconnected (${socket.id})`);

    io.to(room.hostSocketId).emit('lobby_update', {
      A: !!room.players.A,
      B: !!room.players.B,
      readyA: room.ready.A,
      readyB: room.ready.B
    });
  });

  // ── PLAYER signals ready ──
  socket.on('player_ready', ({ code }) => {
    const room = rooms[code];
    if (!room) return;
    const slot = room.players.A === socket.id ? 'A' : room.players.B === socket.id ? 'B' : null;
    if (!slot) return;
    room.ready[slot] = true;
    socket.emit('you_are_ready', { slot });

    io.to(room.hostSocketId).emit('lobby_update', {
      A: !!room.players.A,
      B: !!room.players.B,
      readyA: room.ready.A,
      readyB: room.ready.B
    });

    console.log(`[${code}] Player ${slot} is ready`);

    // Both ready → start
    if (room.ready.A && room.ready.B && room.players.A && room.players.B) {
      room.state = 'playing';
      io.to(code).emit('game_start');
      console.log(`[${code}] Game started!`);
    }
  });

  // ── Diagnostic round-trip ping (no-op, just acks immediately) ──
  socket.on('ping_check', (ack) => { if (typeof ack === 'function') ack(); });

  // ── CONTROLLER input → relay to host ──
  socket.on('ctrl_input', ({ code, slot, dir, pressed }) => {
    const room = rooms[code];
    if (!room) return;
    io.to(room.hostSocketId).emit('player_input', { slot, dir, pressed });
  });

  // ── HOST broadcasts game state to players (optional, for future) ──
  socket.on('game_event', ({ code, event, data }) => {
    const room = rooms[code];
    if (!room) return;
    socket.to(code).emit('game_event', { event, data });
  });

  // ── Disconnect cleanup ──
  socket.on('disconnect', () => {
    const found = getRoomBySocket(socket.id);
    if (!found) return;
    const { code, room } = found;

    if (room.hostSocketId === socket.id) {
      // Host left — notify players and destroy room
      if (room.pendingLeave) Object.values(room.pendingLeave).forEach(clearTimeout);
      io.to(code).emit('host_disconnected');
      delete rooms[code];
      console.log(`[${code}] Host disconnected, room closed`);
    } else {
      // Player dropped — give them a grace window to reconnect before freeing their slot
      const slot = room.players.A === socket.id ? 'A' : 'B';
      room.pendingLeave = room.pendingLeave || {};
      room.pendingLeave[slot] = setTimeout(() => {
        // Only evict if this same disconnect is still the latest event for the slot
        // (a successful rejoin_game already cleared this timer and reassigned the slot)
        if (room.players[slot] !== socket.id) return;
        room.players[slot] = null;
        room.ready[slot] = false;
        delete room.pendingLeave[slot];
        io.to(code).emit('player_left', { slot });
        io.to(room.hostSocketId).emit('lobby_update', {
          A: !!room.players.A, B: !!room.players.B,
          readyA: room.ready.A, readyB: room.ready.B
        });
        console.log(`[${code}] Player ${slot} disconnected (grace period expired)`);
      }, 8000);
      console.log(`[${code}] Player ${slot} dropped — waiting 8s for reconnect`);
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n  GRID WAR server running`);
  console.log(`  Host:       http://localhost:${PORT}`);
  console.log(`  Controller: <host-url>/controller (same URL the host page is on)\n`);
});
