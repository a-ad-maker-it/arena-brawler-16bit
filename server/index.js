import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server } from 'socket.io';
import { EVENTS } from '../shared/protocol.js';
import { RoomManager } from './roomManager.js';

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
  socket.on(EVENTS.CREATE_ROOM, (payload) => rooms.createRoom(socket, payload || {}));
  socket.on(EVENTS.JOIN_ROOM, (payload) => rooms.joinRoom(socket, payload || {}));
  socket.on(EVENTS.LEAVE_ROOM, () => rooms.leaveRoom(socket));
  socket.on(EVENTS.SELECT_CHARACTER, (payload) => rooms.selectCharacter(socket, payload?.characterId));
  socket.on(EVENTS.UPDATE_SETTINGS, (payload) => rooms.updateSettings(socket, payload || {}));
  socket.on(EVENTS.START_MATCH, () => rooms.startMatch(socket));
  socket.on(EVENTS.RETURN_LOBBY, () => rooms.returnLobby(socket));
  socket.on(EVENTS.PLAYER_INPUT, (payload) => rooms.handleInput(socket, payload || {}));
  socket.on(EVENTS.PLAYER_ATTACK, () => rooms.handleAttack(socket));
  socket.on(EVENTS.PLAYER_SPECIAL_OR_ITEM, (payload) => rooms.handleSpecialOrItem(socket, payload || {}));
  socket.on('disconnect', () => rooms.leaveRoom(socket));
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Server Arena Brawler attivo su http://0.0.0.0:${PORT}`);
});
