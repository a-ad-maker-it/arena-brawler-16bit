import { WORLD, EVENTS, MODES } from '../shared/protocol.js';
import {
  clamp,
  isInQuicksand,
  moveWithObstacles,
  findSafeSpawn,
  findFreeItemSpot,
  rectsOverlap
} from '../shared/physics.js';
import { CHARACTERS, ITEMS, getCharacterById, getArenaById, getItemById } from './dataLoader.js';

const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function makeRoomCode(existing) {
  for (let i = 0; i < 100; i++) {
    let code = '';
    for (let j = 0; j < 4; j++) {
      code += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)];
    }
    if (!existing.has(code)) return code;
  }
  return String(Date.now()).slice(-4);
}

export function cleanName(raw) {
  return String(raw || 'Amico').replace(/[<>]/g, '').trim().slice(0, 14) || 'Amico';
}

export class RoomManager {
  constructor(io) {
    this.io = io;
    this.rooms = new Map();
    this.socketRoom = new Map();
    this.nextEntityId = 1;
  }

  getRoom(code) {
    return this.rooms.get(String(code || '').toUpperCase().trim());
  }

  createRoom(socket, { nickname, characterId, mode, arenaId, timerSec }) {
    this.leaveRoom(socket);
    const code = makeRoomCode(this.rooms);
    const room = {
      code,
      hostId: socket.id,
      status: 'lobby',
      mode: mode === MODES.DUEL ? MODES.DUEL : MODES.FFA,
      maxPlayers: mode === MODES.DUEL ? 2 : 7,
      arenaId: getArenaById(arenaId).id,
      timerSec: [0, 60, 90, 120].includes(Number(timerSec)) ? Number(timerSec) : 90,
      fillWithBots: false,
      players: new Map(),
      groundItems: [],
      projectiles: [],
      timeLeftMs: 0,
      lastItemSpawnAt: 0,
      lastTickAt: Date.now(),
      loop: null
    };
    this.rooms.set(code, room);
    this._addPlayer(room, socket, nickname, characterId);
    this.emitRoomState(room);
    return room;
  }

  joinRoom(socket, { code, nickname, characterId }) {
    const room = this.getRoom(code);
    if (!room) {
      socket.emit(EVENTS.ERROR_MSG, 'Stanza non trovata. Controlla il codice.');
      return null;
    }
    const humanCount = [...room.players.values()].filter((player) => !player.isBot).length;
    if (humanCount >= room.maxPlayers) {
      socket.emit(EVENTS.ERROR_MSG, `Stanza piena (max ${room.maxPlayers} giocatori).`);
      return null;
    }
    if (room.status === 'playing') {
      socket.emit(EVENTS.ERROR_MSG, 'Partita già in corso. Attendi la fine.');
      return null;
    }
    this.leaveRoom(socket);
    this._addPlayer(room, socket, nickname, characterId);
    this.emitRoomState(room);
    return room;
  }

  _pickDefaultCharacter(room, requestedId) {
    if (requestedId && CHARACTERS.some((c) => c.id === requestedId)) {
      return requestedId;
    }
    const used = new Set([...room.players.values()].map((p) => p.characterId));
    const free = CHARACTERS.find((c) => !used.has(c.id));
    return free ? free.id : CHARACTERS[0].id;
  }

  _addPlayer(room, socket, nickname, characterId) {
    const charId = this._pickDefaultCharacter(room, characterId);
    const player = this._makePlayer(socket.id, nickname, charId);
    room.players.set(socket.id, player);
    this.socketRoom.set(socket.id, room.code);
    socket.join(room.code);
  }

  _makePlayer(id, nickname, characterId, isBot = false) {
    const ch = getCharacterById(characterId);
    return {
      id,
      name: isBot ? nickname : cleanName(nickname || ch.name),
      characterId: ch.id,
      isBot,
      x: 400,
      y: 225,
      facing: 1,
      moveX: 0,
      moveY: 0,
      blocking: false,
      blockStartedAt: 0,
      blockLockUntil: 0,
      hp: ch.maxHp,
      maxHp: ch.maxHp,
      alive: true,
      heldItemId: null,
      specialCharge: 0,
      autoGuardUntil: 0,
      ghostUntil: 0,
      reflectUntil: 0,
      stunUntil: 0,
      attackAnimUntil: 0,
      hitFlashUntil: 0,
      lastAttackAt: 0,
      actionState: 'idle',
      aiNextDecision: 0
    };
  }

  _addBots(room) {
    const usedCharacters = new Set(
      [...room.players.values()].filter((player) => !player.isBot).map((player) => player.characterId)
    );
    let botNumber = 1;
    while (room.players.size < room.maxPlayers) {
      const available = CHARACTERS.filter((character) => !usedCharacters.has(character.id));
      const characterPool = available.length > 0 ? available : CHARACTERS;
      const character = characterPool[Math.floor(Math.random() * characterPool.length)];
      const id = `bot_${room.code}_${botNumber}`;
      room.players.set(id, this._makePlayer(id, `${character.name} (BOT)`, character.id, true));
      usedCharacters.add(character.id);
      botNumber += 1;
    }
  }

  _removeBots(room) {
    for (const [id, player] of room.players) {
      if (player.isBot) room.players.delete(id);
    }
  }

  leaveRoom(socket) {
    const code = this.socketRoom.get(socket.id);
    if (!code) return;
    this.socketRoom.delete(socket.id);
    socket.leave(code);

    const room = this.rooms.get(code);
    if (!room) return;
    room.players.delete(socket.id);

    const humans = [...room.players.values()].filter((player) => !player.isBot);
    if (humans.length === 0) {
      this._stopLoop(room);
      this._removeBots(room);
      this.rooms.delete(code);
      return;
    }

    if (room.hostId === socket.id) {
      room.hostId = humans[0].id;
    }

    if (room.status === 'playing') {
      this._checkVictory(room);
    }
    this.emitRoomState(room);
  }

  selectCharacter(socket, characterId) {
    const room = this._getRoomBySocket(socket);
    if (!room || room.status !== 'lobby') return;
    const player = room.players.get(socket.id);
    if (!player) return;
    const ch = getCharacterById(characterId);
    player.characterId = ch.id;
    player.maxHp = ch.maxHp;
    player.hp = ch.maxHp;
    this.emitRoomState(room);
  }

  updateSettings(socket, { mode, arenaId, timerSec, fillWithBots }) {
    const room = this._getRoomBySocket(socket);
    if (!room || room.status !== 'lobby' || room.hostId !== socket.id) return;
    if (mode === MODES.DUEL || mode === MODES.FFA) {
      if (mode === MODES.DUEL && room.players.size > 2) {
        socket.emit(EVENTS.ERROR_MSG, "Ci sono già più di 2 giocatori per l'1v1.");
      } else {
        room.mode = mode;
        room.maxPlayers = mode === MODES.DUEL ? 2 : 7;
      }
    }
    if (arenaId) room.arenaId = getArenaById(arenaId).id;
    if ([0, 60, 90, 120].includes(Number(timerSec))) {
      room.timerSec = Number(timerSec);
    }
    room.fillWithBots = Boolean(fillWithBots);
    this.emitRoomState(room);
  }

  startMatch(socket) {
    const room = this._getRoomBySocket(socket);
    if (!room || room.hostId !== socket.id) return;
    const humanPlayers = [...room.players.values()].filter((player) => !player.isBot);
    if (humanPlayers.length < 2) {
      socket.emit(EVENTS.ERROR_MSG, 'Servono almeno 2 giocatori in stanza per iniziare!');
      return;
    }

    this._removeBots(room);
    if (room.fillWithBots) this._addBots(room);

    const arena = getArenaById(room.arenaId);
    const now = Date.now();
    room.status = 'playing';
    room.groundItems = [];
    room.projectiles = [];
    room.timeLeftMs = room.timerSec > 0 ? room.timerSec * 1000 : -1;
    room.lastItemSpawnAt = now - WORLD.ITEM_SPAWN_MS + 2000;
    room.lastTickAt = now;

    const list = [...room.players.values()];
    list.forEach((p, idx) => {
      const ch = getCharacterById(p.characterId);
      const pos = findSafeSpawn(idx, list.length, arena);
      p.x = pos.x;
      p.y = pos.y;
      p.facing = pos.x > WORLD.WIDTH / 2 ? -1 : 1;
      p.moveX = 0;
      p.moveY = 0;
      p.blocking = false;
      p.blockStartedAt = 0;
      p.blockLockUntil = 0;
      p.maxHp = ch.maxHp;
      p.hp = ch.maxHp;
      p.alive = true;
      p.heldItemId = null;
      p.specialCharge = 30;
      p.autoGuardUntil = 0;
      p.ghostUntil = 0;
      p.reflectUntil = 0;
      p.stunUntil = 0;
      p.attackAnimUntil = 0;
      p.hitFlashUntil = 0;
      p.lastAttackAt = 0;
      p.actionState = 'idle';
      p.aiNextDecision = now;
    });

    this.emitRoomState(room);
    this._startLoop(room);
  }

  returnLobby(socket) {
    const room = this._getRoomBySocket(socket);
    if (!room || room.hostId !== socket.id) return;
    this._stopLoop(room);
    this._removeBots(room);
    room.status = 'lobby';
    room.groundItems = [];
    room.projectiles = [];
    this.emitRoomState(room);
  }

  _addCharge(p, amount) {
    if (!p || !p.alive) return;
    p.specialCharge = clamp(p.specialCharge + amount, 0, 100);
  }

  _push(target, dirX, dirY, dist, arena) {
    const pushed = moveWithObstacles(target.x, target.y, dirX * dist, dirY * dist, arena);
    target.x = pushed.x;
    target.y = pushed.y;
  }

  handleInput(socket, { mx = 0, my = 0, blocking = false }) {
    const room = this._getRoomBySocket(socket);
    if (!room || room.status !== 'playing') return;
    const p = room.players.get(socket.id);
    if (!p || !p.alive) return;

    const now = Date.now();
    const mag = Math.hypot(mx, my);
    if (mag > 1) {
      p.moveX = mx / mag;
      p.moveY = my / mag;
    } else {
      p.moveX = clamp(Number(mx) || 0, -1, 1);
      p.moveY = clamp(Number(my) || 0, -1, 1);
    }

    if (now < p.stunUntil || now < p.ghostUntil) {
      p.blocking = false;
      p.blockStartedAt = 0;
    } else if (blocking && now >= p.blockLockUntil) {
      if (!p.blocking) p.blockStartedAt = now;
      p.blocking = true;
    } else {
      p.blocking = false;
      p.blockStartedAt = 0;
    }

    if (Math.abs(p.moveX) > 0.15) {
      p.facing = p.moveX > 0 ? 1 : -1;
    }
  }

  handleAttack(socket) {
    const room = this._getRoomBySocket(socket);
    if (!room || room.status !== 'playing') return;
    const attacker = room.players.get(socket.id);
    if (!attacker || !attacker.alive) return;
    this._attack(room, attacker);
  }

  _attack(room, attacker) {
    if (room.status !== 'playing' || !attacker.alive) return;
    const now = Date.now();
    if (now < attacker.stunUntil || now < attacker.ghostUntil) return;
    if (now - attacker.lastAttackAt < WORLD.ATTACK_COOLDOWN_MS) return;

    attacker.lastAttackAt = now;
    attacker.blocking = false;
    attacker.blockStartedAt = 0;
    attacker.attackAnimUntil = now + 260;

    const arena = getArenaById(room.arenaId);
    let targetDirX = attacker.facing;
    let targetDirY = 0;
    let nearest = null;
    let bestDist = 76;
    for (const other of room.players.values()) {
      if (other.id === attacker.id || !other.alive || now < other.ghostUntil) continue;
      const d = Math.hypot(other.x - attacker.x, other.y - attacker.y);
      if (d < bestDist) {
        bestDist = d;
        nearest = other;
      }
    }
    if (nearest && bestDist > 26) {
      targetDirX = (nearest.x - attacker.x) / bestDist;
      targetDirY = (nearest.y - attacker.y) / bestDist;
      attacker.facing = targetDirX >= 0 ? 1 : -1;
    }
    const stepped = moveWithObstacles(
      attacker.x,
      attacker.y,
      targetDirX * WORLD.ATTACK_LUNGE,
      targetDirY * WORLD.ATTACK_LUNGE,
      arena
    );
    attacker.x = stepped.x;
    attacker.y = stepped.y;

    let landedHit = false;
    for (const target of room.players.values()) {
      if (target.id === attacker.id || !target.alive || now < target.ghostUntil) continue;
      const d = Math.hypot(target.x - attacker.x, target.y - attacker.y);
      if (d <= WORLD.ATTACK_RANGE) {
        const nx = d > 1 ? (target.x - attacker.x) / d : attacker.facing;
        const ny = d > 1 ? (target.y - attacker.y) / d : 0;

        if (now < target.reflectUntil) {
          this._emitCombat(room, { type: 'text', x: target.x, y: target.y - 42, text: 'RIFLESSO!', color: '#ff922b' });
          this._applyDeltaHp(room, attacker, -WORLD.ATTACK_DAMAGE, now, 'special');
          this._push(attacker, -nx, -ny, 24, arena);
          attacker.stunUntil = now + 450;
          continue;
        }

        const isGuarding = target.blocking || now < target.autoGuardUntil;
        if (isGuarding) {
          this._emitCombat(room, { type: 'text', x: target.x, y: target.y - 34, text: 'PARATA!', color: '#ffd43b' });
          this._addCharge(target, WORLD.PARRY_CHARGE_BONUS);
          attacker.stunUntil = now + WORLD.PARRY_STUN_MS;
          attacker.blocking = false;
          this._push(attacker, -nx, -ny, 22, arena);
          this._emitCombat(room, { type: 'text', x: attacker.x, y: attacker.y - 46, text: 'SBILANCIATO', color: '#ced4da' });
        } else {
          this._applyDeltaHp(room, target, -WORLD.ATTACK_DAMAGE, now, 'hit');
          this._push(target, nx, ny, 16, arena);
          landedHit = true;
        }
      }
    }
    if (landedHit) this._addCharge(attacker, WORLD.HIT_CHARGE_BONUS);
    this._checkVictory(room);
  }

  handleSpecialOrItem(socket, { charged = false } = {}) {
    const room = this._getRoomBySocket(socket);
    if (!room || room.status !== 'playing') return;
    const p = room.players.get(socket.id);
    if (!p || !p.alive) return;

    const now = Date.now();
    if (now < p.stunUntil || now < p.ghostUntil) return;

    // 1) Oggetto in mano (Hamburger o Ciabatta)
    if (p.heldItemId) {
      const itemId = p.heldItemId;
      p.heldItemId = null;
      const speed = charged ? WORLD.ITEM_CHARGED_SPEED : WORLD.ITEM_THROW_SPEED;
      const dir = this._aimDirection(room, p, now);
      p.facing = dir.x >= 0 ? 1 : -1;

      room.projectiles.push({
        id: `prj_${this.nextEntityId++}`,
        ownerId: p.id,
        itemId,
        isSpecial: false,
        x: p.x + dir.x * 26,
        y: p.y + dir.y * 26,
        vx: dir.x * speed,
        vy: dir.y * speed,
        charged: Boolean(charged),
        expiresAt: now + 2600
      });
      this._emitCombat(room, {
        type: 'text',
        x: p.x,
        y: p.y - 38,
        text: charged ? 'LANCIO VELOCE!' : 'LANCIO!',
        color: '#ffa94d'
      });
      return;
    }

    // 2) Mossa Speciale
    if (p.specialCharge < 100) {
      socket.emit(EVENTS.COMBAT_EVENT, {
        type: 'text',
        x: p.x,
        y: p.y - 36,
        text: `${Math.floor(p.specialCharge)}%`,
        color: '#ced4da'
      });
      return;
    }

    p.specialCharge = 0;
    p.blocking = false;
    p.blockStartedAt = 0;
    p.attackAnimUntil = now + 320;
    const ch = getCharacterById(p.characterId);
    const sp = ch.special;
    const arena = getArenaById(room.arenaId);

    this._emitCombat(room, {
      type: 'special',
      x: p.x,
      y: p.y,
      color: ch.color,
      name: sp.name,
      range: sp.range || 80,
      specialType: sp.type
    });

    if (sp.type === 'auto_guard') {
      p.autoGuardUntil = now + (sp.durationMs || 3000);
      this._emitCombat(room, { type: 'text', x: p.x, y: p.y - 42, text: 'DIFESA AUTO 5S!', color: '#74c0fc' });
    } else if (sp.type === 'ghost_phase') {
      p.ghostUntil = now + (sp.durationMs || 3000);
      this._emitCombat(room, { type: 'text', x: p.x, y: p.y - 42, text: 'TRASPARENTE 5S!', color: '#a5d8ff' });
    } else if (sp.type === 'reflect_counter') {
      p.reflectUntil = now + (sp.durationMs || 3000);
      this._emitCombat(room, { type: 'text', x: p.x, y: p.y - 42, text: 'CONTRACCOLPO 5S!', color: '#ff922b' });
    } else if (sp.type === 'heal') {
      this._applyDeltaHp(room, p, sp.heal || 5, now, 'heal');
    } else if (sp.type === 'ranged_pierce') {
      const dir = this._aimDirection(room, p, now);
      p.facing = dir.x >= 0 ? 1 : -1;
      const speed = 640;
      const lifeMs = Math.round(((sp.range || 380) / speed) * 1000);
      room.projectiles.push({
        id: `prj_${this.nextEntityId++}`,
        ownerId: p.id,
        itemId: 'tappo',
        isSpecial: true,
        damage: sp.damage || 5,
        breaksBlock: true,
        x: p.x + dir.x * 26,
        y: p.y + dir.y * 26,
        vx: dir.x * speed,
        vy: dir.y * speed,
        charged: true,
        expiresAt: now + lifeMs
      });
    } else if (sp.type === 'dash_slam') {
      const dir = this._aimDirection(room, p, now);
      p.facing = dir.x >= 0 ? 1 : -1;
      const startX = p.x;
      const startY = p.y;
      const end = moveWithObstacles(p.x, p.y, dir.x * sp.range, dir.y * sp.range, arena);
      p.x = end.x;
      p.y = end.y;
      for (const t of room.players.values()) {
        if (t.id === p.id || !t.alive || now < t.ghostUntil) continue;
        const dMid = Math.hypot(t.x - (startX + p.x) / 2, t.y - (startY + p.y) / 2);
        const dEnd = Math.hypot(t.x - p.x, t.y - p.y);
        if (Math.min(dMid, dEnd) <= 54) {
          this._resolveSpecialHit(room, p, t, sp.damage || 5, dir.x, dir.y, now, arena);
        }
      }
    } else if (sp.type === 'melee_heavy') {
      for (const t of room.players.values()) {
        if (t.id === p.id || !t.alive || now < t.ghostUntil) continue;
        const d = Math.hypot(t.x - p.x, t.y - p.y);
        if (d <= (sp.range || 68)) {
          const nx = d > 1 ? (t.x - p.x) / d : p.facing;
          const ny = d > 1 ? (t.y - p.y) / d : 0;
          this._resolveSpecialHit(room, p, t, sp.damage || 5, nx, ny, now, arena);
        }
      }
    }

    this._checkVictory(room);
  }

  _resolveSpecialHit(room, actor, target, damage, nx, ny, now, arena) {
    if (now < target.reflectUntil) {
      this._emitCombat(room, { type: 'text', x: target.x, y: target.y - 42, text: 'RIFLESSO!', color: '#ff922b' });
      this._applyDeltaHp(room, actor, -damage, now, 'special');
      this._push(actor, -nx, -ny, 28, arena);
      return;
    }
    if (target.blocking || now < target.autoGuardUntil) {
      target.blocking = false;
      this._emitCombat(room, { type: 'text', x: target.x, y: target.y - 50, text: 'GUARDIA ROTTA!', color: '#ff8787' });
    }
    this._applyDeltaHp(room, target, -damage, now, 'special');
    this._push(target, nx, ny, 30, arena);
  }

  _aimDirection(room, p, now) {
    let best = null;
    let bestDist = 380;
    for (const o of room.players.values()) {
      if (o.id === p.id || !o.alive || now < o.ghostUntil) continue;
      const d = Math.hypot(o.x - p.x, o.y - p.y);
      if (d < bestDist) {
        bestDist = d;
        best = o;
      }
    }
    if (best && bestDist > 1) {
      return { x: (best.x - p.x) / bestDist, y: (best.y - p.y) / bestDist };
    }
    if (Math.hypot(p.moveX, p.moveY) > 0.2) {
      const m = Math.hypot(p.moveX, p.moveY);
      return { x: p.moveX / m, y: p.moveY / m };
    }
    return { x: p.facing, y: 0 };
  }

  _applyDeltaHp(room, target, delta, now, source) {
    if (!target.alive) return;
    target.hp = clamp(target.hp + delta, 0, target.maxHp);
    if (delta < 0) {
      target.hitFlashUntil = now + 200;
      this._emitCombat(room, {
        type: 'text',
        x: target.x,
        y: target.y - 34,
        text: `${delta}`,
        color: source === 'special' ? '#ff6b6b' : '#fff4e6'
      });
    } else if (delta > 0) {
      this._emitCombat(room, {
        type: 'text',
        x: target.x,
        y: target.y - 34,
        text: `+${delta} CURA!`,
        color: '#51cf66'
      });
    }
    if (target.hp <= 0) {
      target.alive = false;
      target.blocking = false;
      this._emitCombat(room, {
        type: 'text',
        x: target.x,
        y: target.y - 46,
        text: 'K.O.!',
        color: '#ffd43b'
      });
    }
  }

  _startLoop(room) {
    this._stopLoop(room);
    room.loop = setInterval(() => this._tick(room), WORLD.TICK_MS);
  }

  _stopLoop(room) {
    if (room.loop) {
      clearInterval(room.loop);
      room.loop = null;
    }
  }

  _runBot(room, bot, now) {
    if (now < bot.aiNextDecision) return;
    bot.aiNextDecision = now + 380 + Math.random() * 280;

    if (now < bot.stunUntil) {
      bot.moveX = 0;
      bot.moveY = 0;
      bot.blocking = false;
      bot.blockStartedAt = 0;
      return;
    }

    if (bot.hp < bot.maxHp - 8) {
      const beer = room.groundItems.find((item) => item.itemId === 'birra');
      if (beer) {
        const distance = Math.hypot(beer.x - bot.x, beer.y - bot.y);
        if (distance < 220 && distance > 1) {
          bot.blocking = false;
          bot.blockStartedAt = 0;
          bot.moveX = (beer.x - bot.x) / distance;
          bot.moveY = (beer.y - bot.y) / distance;
          bot.facing = bot.moveX >= 0 ? 1 : -1;
          return;
        }
      }
    }

    let target = null;
    let bestDistance = Infinity;
    for (const opponent of room.players.values()) {
      if (opponent.id === bot.id || !opponent.alive || now < opponent.ghostUntil) continue;
      const distance = Math.hypot(opponent.x - bot.x, opponent.y - bot.y);
      if (distance < bestDistance) {
        bestDistance = distance;
        target = opponent;
      }
    }
    if (!target) {
      bot.moveX = 0;
      bot.moveY = 0;
      bot.blocking = false;
      bot.blockStartedAt = 0;
      return;
    }

    const targetX = target.x - bot.x;
    const targetY = target.y - bot.y;
    const distance = Math.max(1, bestDistance);
    if (now < bot.ghostUntil || (now < target.reflectUntil && bestDistance < 85 && Math.random() < 0.75)) {
      bot.moveX = -targetX / distance;
      bot.moveY = -targetY / distance;
      bot.blocking = false;
      bot.blockStartedAt = 0;
      return;
    }

    const nearbyItem = room.groundItems
      .map((item) => ({ item, definition: getItemById(item.itemId) }))
      .filter(({ item, definition }) => {
        if (Math.hypot(item.x - bot.x, item.y - bot.y) >= 180) return false;
        if (definition.mode === 'instant') {
          return definition.instantDelta > 0 && bot.hp < bot.maxHp;
        }
        return !bot.heldItemId && (definition.effectsByCharacter?.[bot.characterId] || -3) > 0;
      })
      .sort((a, b) => Math.hypot(a.item.x - bot.x, a.item.y - bot.y) - Math.hypot(b.item.x - bot.x, b.item.y - bot.y))[0];
    if (nearbyItem) {
      const itemX = nearbyItem.item.x - bot.x;
      const itemY = nearbyItem.item.y - bot.y;
      const itemDistance = Math.max(1, Math.hypot(itemX, itemY));
      bot.moveX = itemX / itemDistance;
      bot.moveY = itemY / itemDistance;
      bot.facing = bot.moveX >= 0 ? 1 : -1;
      bot.blocking = false;
      bot.blockStartedAt = 0;
      return;
    }

    if (bestDistance < 64) {
      bot.moveX = 0;
      bot.moveY = 0;
      if (Math.random() < 0.38 && now >= bot.blockLockUntil) {
        if (!bot.blocking) bot.blockStartedAt = now;
        bot.blocking = true;
      } else {
        bot.blocking = false;
        bot.blockStartedAt = 0;
        this._attack(room, bot);
      }
      return;
    }

    bot.blocking = false;
    bot.blockStartedAt = 0;
    bot.moveX = targetX / distance + (Math.random() - 0.5) * 0.3;
    bot.moveY = targetY / distance + (Math.random() - 0.5) * 0.3;
    const movementLength = Math.hypot(bot.moveX, bot.moveY) || 1;
    bot.moveX /= movementLength;
    bot.moveY /= movementLength;
    bot.facing = bot.moveX >= 0 ? 1 : -1;
  }

  _tick(room) {
    if (room.status !== 'playing') return;
    const now = Date.now();
    const dt = Math.min(0.1, (now - room.lastTickAt) / 1000);
    room.lastTickAt = now;
    const arena = getArenaById(room.arenaId);

    if (room.timeLeftMs > 0) {
      room.timeLeftMs = Math.max(0, room.timeLeftMs - dt * 1000);
      if (room.timeLeftMs === 0) {
        this._finishByTimer(room);
        return;
      }
    }

    if (room.groundItems.length < WORLD.MAX_GROUND_ITEMS && now - room.lastItemSpawnAt >= WORLD.ITEM_SPAWN_MS) {
      room.lastItemSpawnAt = now;
      const itemDef = ITEMS[Math.floor(Math.random() * ITEMS.length)];
      const spot = findFreeItemSpot(arena);
      room.groundItems.push({
        id: `itm_${this.nextEntityId++}`,
        itemId: itemDef.id,
        x: spot.x,
        y: spot.y
      });
    }

    for (const p of room.players.values()) {
      if (!p.alive) continue;
      if (p.isBot) this._runBot(room, p, now);
      if (room.status !== 'playing') return;

      if (p.blocking && p.blockStartedAt > 0 && now - p.blockStartedAt >= WORLD.BLOCK_MAX_MS) {
        p.blocking = false;
        p.blockStartedAt = 0;
        p.blockLockUntil = now + WORLD.BLOCK_COOLDOWN_MS;
        this._emitCombat(room, { type: 'text', x: p.x, y: p.y - 38, text: 'GUARDIA STANCHA', color: '#ced4da' });
      }

      const ch = getCharacterById(p.characterId);
      const inSand = isInQuicksand(p.x, p.y, arena);
      const stunMult = now < p.stunUntil ? 0.25 : 1.0;
      const blockMult = p.blocking ? 0.35 : 1.0;
      const speed = WORLD.BASE_SPEED * (ch.speedMult || 1.0) * (inSand ? WORLD.QUICKSAND_MULT : 1.0) * blockMult * stunMult;

      const moved = moveWithObstacles(p.x, p.y, p.moveX * speed * dt, p.moveY * speed * dt, arena);
      p.x = moved.x;
      p.y = moved.y;

      if (p.specialCharge < 100) {
        p.specialCharge = clamp(p.specialCharge + (100 / ch.special.chargeSec) * dt, 0, 100);
      }

      if (now < p.stunUntil) p.actionState = 'stun';
      else if (now < p.attackAnimUntil) p.actionState = 'attack';
      else if (p.blocking) p.actionState = 'block';
      else if (Math.hypot(p.moveX, p.moveY) > 0.15) p.actionState = 'walk';
      else p.actionState = 'idle';

      for (let i = room.groundItems.length - 1; i >= 0; i--) {
        const g = room.groundItems[i];
        if (Math.hypot(g.x - p.x, g.y - p.y) >= 34) continue;
        const itemDef = getItemById(g.itemId);
        if (itemDef.mode === 'instant') {
          if (now < p.ghostUntil && itemDef.instantDelta < 0) continue;
          room.groundItems.splice(i, 1);
          this._applyDeltaHp(room, p, itemDef.instantDelta, now, itemDef.instantDelta > 0 ? 'heal' : 'item');
          this._emitCombat(room, {
            type: 'text',
            x: p.x,
            y: p.y - 52,
            text: itemDef.instantDelta > 0 ? `+${itemDef.instantDelta} BIRRA!` : `${itemDef.instantDelta} PICCANTE!`,
            color: itemDef.instantDelta > 0 ? '#69db7c' : '#ff6b6b'
          });
          break;
        } else if (!p.heldItemId && now >= p.ghostUntil) {
          room.groundItems.splice(i, 1);
          p.heldItemId = g.itemId;
          this._emitCombat(room, {
            type: 'text',
            x: p.x,
            y: p.y - 36,
            text: itemDef.name,
            color: '#ffe066'
          });
          break;
        }
      }
    }

    const remaining = [];
    for (const prj of room.projectiles) {
      if (now > prj.expiresAt) continue;
      prj.x += prj.vx * dt;
      prj.y += prj.vy * dt;

      const out = prj.x < 18 || prj.x > WORLD.WIDTH - 18 || prj.y < 18 || prj.y > WORLD.HEIGHT - 18;
      const hitObs = (arena.obstacles || []).some((o) => rectsOverlap(prj.x - 10, prj.y - 10, 20, 20, o.x, o.y, o.w, o.h));
      if (out || hitObs) continue;

      let hitTarget = null;
      for (const t of room.players.values()) {
        if (t.id === prj.ownerId || !t.alive || now < t.ghostUntil) continue;
        if (Math.hypot(t.x - prj.x, t.y - prj.y) <= 28) {
          hitTarget = t;
          break;
        }
      }
      if (hitTarget) {
        const owner = room.players.get(prj.ownerId);
        if (prj.isSpecial) {
          const mag = Math.hypot(prj.vx, prj.vy) || 1;
          this._resolveSpecialHit(room, owner || hitTarget, hitTarget, prj.damage || 5, prj.vx / mag, prj.vy / mag, now, arena);
        } else {
          const itemDef = getItemById(prj.itemId);
          const delta = itemDef.effectsByCharacter?.[hitTarget.characterId] ?? -3;
          if (delta < 0 && now < hitTarget.reflectUntil && owner && owner.alive && now >= owner.ghostUntil) {
            this._emitCombat(room, { type: 'text', x: hitTarget.x, y: hitTarget.y - 42, text: 'RIFLESSO!', color: '#ff922b' });
            this._applyDeltaHp(room, owner, delta, now, 'item');
          } else {
            this._applyDeltaHp(room, hitTarget, delta, now, 'item');
            this._emitCombat(room, {
              type: 'text',
              x: hitTarget.x,
              y: hitTarget.y - 52,
              text: itemDef.name,
              color: delta >= 0 ? '#8ce99a' : '#ffc078'
            });
          }
        }
        continue;
      }
      remaining.push(prj);
    }
    room.projectiles = remaining;

    if (this._checkVictory(room)) return;

    this.io.to(room.code).emit(EVENTS.GAME_SNAPSHOT, {
      timeLeftMs: room.timeLeftMs,
      groundItems: room.groundItems,
      projectiles: room.projectiles,
      players: [...room.players.values()].map((p) => ({
        id: p.id,
        name: p.name,
        characterId: p.characterId,
        isBot: p.isBot,
        x: Math.round(p.x),
        y: Math.round(p.y),
        facing: p.facing,
        hp: p.hp,
        maxHp: p.maxHp,
        alive: p.alive,
        heldItemId: p.heldItemId,
        specialCharge: Math.floor(p.specialCharge),
        autoGuard: now < p.autoGuardUntil,
        ghost: now < p.ghostUntil,
        reflect: now < p.reflectUntil,
        stunned: now < p.stunUntil,
        hitFlash: now < p.hitFlashUntil,
        actionState: p.actionState
      }))
    });
  }

  _checkVictory(room) {
    const alive = [...room.players.values()].filter((p) => p.alive);
    if (alive.length <= 1) {
      this._stopLoop(room);
      room.status = 'over';
      const winners = alive.map((p) => ({
        id: p.id,
        name: p.name,
        characterId: p.characterId,
        hp: p.hp,
        isBot: p.isBot
      }));
      this.io.to(room.code).emit(EVENTS.MATCH_OVER, {
        reason: alive.length === 1 ? 'ko' : 'draw',
        winners
      });
      this._removeBots(room);
      this.emitRoomState(room);
      return true;
    }
    return false;
  }

  _finishByTimer(room) {
    this._stopLoop(room);
    room.status = 'over';
    const alive = [...room.players.values()].filter((p) => p.alive);
    const maxHp = Math.max(...alive.map((p) => p.hp), 0);
    const winners = alive
      .filter((p) => p.hp === maxHp)
      .map((p) => ({ id: p.id, name: p.name, characterId: p.characterId, hp: p.hp, isBot: p.isBot }));
    this.io.to(room.code).emit(EVENTS.MATCH_OVER, {
      reason: 'timer',
      winners
    });
    this._removeBots(room);
    this.emitRoomState(room);
  }

  _emitCombat(room, payload) {
    this.io.to(room.code).emit(EVENTS.COMBAT_EVENT, payload);
  }

  _getRoomBySocket(socket) {
    const code = this.socketRoom.get(socket.id);
    return code ? this.rooms.get(code) : null;
  }

  emitRoomState(room) {
    this.io.to(room.code).emit(EVENTS.ROOM_STATE, {
      code: room.code,
      hostId: room.hostId,
      status: room.status,
      mode: room.mode,
      arenaId: room.arenaId,
      timerSec: room.timerSec,
      fillWithBots: room.fillWithBots,
      maxPlayers: room.maxPlayers,
      players: [...room.players.values()].map((p) => ({
        id: p.id,
        name: p.name,
        characterId: p.characterId,
        isBot: p.isBot
      }))
    });
    this.onRoomStateChange?.();
  }
}