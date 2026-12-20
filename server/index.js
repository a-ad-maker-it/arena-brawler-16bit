import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server } from 'socket.io';
import { EVENTS } from '../shared/protocol.js';
import { getArenaById, getCharacterById } from './dataLoader.js';
import { cleanName, RoomManager } from './roomManager.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3001);

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: { origin: true, methods: ['GET', 'POST'] },
  pingTimeout: 45000,
  pingInterval: 15000
});

const rooms = new RoomManager(io);
const onlineUsers = new Map();
const pendingInvites = new Map();

function broadcastOnlineUsers() {
  for (const [socketId, user] of onlineUsers) {
    const roomCode = rooms.socketRoom.get(socketId);
    const room = roomCode ? rooms.getRoom(roomCode) : null;
    const player = room?.players.get(socketId);
    user.status = room?.status === 'playing' ? 'playing' : room ? 'in_lobby' : 'idle';
    user.roomCode = room ? room.code : null;
    if (player) {
      user.name = player.name;
      user.characterId = player.characterId;
    }
  }
  io.emit(EVENTS.ONLINE_USERS, Array.from(onlineUsers.values()));
}
rooms.onRoomStateChange = broadcastOnlineUsers;

app.get('/api/health', (req, res) => {
  res.json({ ok: true, activeRooms: rooms.rooms.size });
});

// In produzione serve la build di Vite (compatibile sia con Express 4 che 5)
const distDir = path.resolve(__dirname, '../dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.use((req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

io.on('connection', (socket) => {
  onlineUsers.set(socket.id, {
    id: socket.id,
    name: 'Giocatore',
    characterId: 'alessandro',
    status: 'idle',
    roomCode: null
  });
  broadcastOnlineUsers();

  socket.on(EVENTS.PRESENCE_UPDATE, (rawPayload) => {
    const payload = rawPayload || {};
    const user = onlineUsers.get(socket.id);
    if (!user) return;
    if (payload.nickname) user.name = cleanName(payload.nickname);
    if (payload.characterId) user.characterId = getCharacterById(payload.characterId).id;
    broadcastOnlineUsers();
  });
  socket.on(EVENTS.CREATE_ROOM, (payload) => {
    rooms.createRoom(socket, payload || {});
    broadcastOnlineUsers();
  });
  socket.on(EVENTS.JOIN_ROOM, (payload) => {
    rooms.joinRoom(socket, payload || {});
    broadcastOnlineUsers();
  });
  socket.on(EVENTS.LEAVE_ROOM, () => {
    rooms.leaveRoom(socket);
    broadcastOnlineUsers();
  });
  socket.on(EVENTS.SELECT_CHARACTER, (payload) => rooms.selectCharacter(socket, payload?.characterId));
  socket.on(EVENTS.UPDATE_SETTINGS, (payload) => rooms.updateSettings(socket, payload || {}));
  socket.on(EVENTS.START_MATCH, () => {
    rooms.startMatch(socket);
    broadcastOnlineUsers();
  });
  socket.on(EVENTS.RETURN_LOBBY, () => {
    rooms.returnLobby(socket);
    broadcastOnlineUsers();
  });
  socket.on(EVENTS.PLAYER_INPUT, (payload) => rooms.handleInput(socket, payload || {}));
  socket.on(EVENTS.PLAYER_ATTACK, () => rooms.handleAttack(socket));
  socket.on(EVENTS.PLAYER_SPECIAL_OR_ITEM, (payload) => rooms.handleSpecialOrItem(socket, payload || {}));
  socket.on(EVENTS.SEND_INVITE, (rawPayload) => {
    const payload = rawPayload || {};
    const target = io.sockets.sockets.get(String(payload.targetId || ''));
    if (!target || target.id === socket.id) {
      socket.emit(EVENTS.INVITE_FEEDBACK, 'Giocatore non disponibile per l’invito.');
      return;
    }

    const currentCode = rooms.socketRoom.get(socket.id);
    let room = currentCode ? rooms.getRoom(currentCode) : null;
    if (room && room.status !== 'lobby') {
      socket.emit(EVENTS.INVITE_FEEDBACK, 'Non puoi invitare giocatori mentre sei in partita.');
      return;
    }
    if (!room) {
      room = rooms.createRoom(socket, payload);
    }
    const maxPlayers = room.mode === '1v1' ? 2 : 7;
    if (room.players.has(target.id) || room.players.size >= maxPlayers) {
      socket.emit(EVENTS.INVITE_FEEDBACK, 'La lobby non può accettare altri giocatori.');
      return;
    }

    const sender = onlineUsers.get(socket.id);
    pendingInvites.set(target.id, { fromId: socket.id, roomCode: room.code });
    target.emit(EVENTS.RECEIVE_INVITE, {
      fromId: socket.id,
      fromName: sender?.name || payload.nickname || 'Un amico',
      roomCode: room.code,
      arenaName: getArenaById(room.arenaId).name
    });
    broadcastOnlineUsers();
  });
  socket.on(EVENTS.RESPOND_INVITE, (rawPayload) => {
    const payload = rawPayload || {};
    const invite = pendingInvites.get(socket.id);
    if (!invite || invite.fromId !== payload.fromId || invite.roomCode !== payload.roomCode) return;
    pendingInvites.delete(socket.id);
    const inviter = io.sockets.sockets.get(invite.fromId);
    if (inviter) {
      const decliner = onlineUsers.get(socket.id);
      const message = payload.accepted === true
        ? `${decliner?.name || 'Il giocatore'} ha accettato l’invito.`
        : `${decliner?.name || 'Il giocatore'} ha rifiutato l’invito.`;
      inviter.emit(EVENTS.INVITE_FEEDBACK, message);
    }
  });
  socket.on('disconnect', () => {
    onlineUsers.delete(socket.id);
    pendingInvites.delete(socket.id);
    for (const [targetId, invite] of pendingInvites) {
      if (invite.fromId === socket.id) pendingInvites.delete(targetId);
    }
    rooms.leaveRoom(socket);
    broadcastOnlineUsers();
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Server Arena Brawler attivo su http://0.0.0.0:${PORT}`);
});
