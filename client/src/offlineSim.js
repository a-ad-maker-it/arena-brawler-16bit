import { WORLD } from '../../shared/protocol.js';
import { clamp, isInQuicksand, moveWithObstacles, findSafeSpawn, findFreeItemSpot, rectsOverlap } from '../../shared/physics.js';
import characters from '../../shared/characters.json';
import items from '../../shared/items.json';
import arenas from '../../shared/arenas.json';

function getChar(id) {
  return characters.find((c) => c.id === id) || characters[0];
}
function getItem(id) {
  return items.find((i) => i.id === id) || items[0];
}
function getArena(id) {
  return arenas.find((a) => a.id === id) || arenas[0];
}

export class OfflineSim {
  constructor({ playerCharId, playerName, arenaId, count, timerSec, onCombatEvent, onMatchOver }) {
    this.arena = getArena(arenaId);
    this.onCombatEvent = onCombatEvent;
    this.onMatchOver = onMatchOver;
    this.timeLeftMs = timerSec > 0 ? timerSec * 1000 : -1;
    this.groundItems = [];
    this.projectiles = [];
    this.lastItemSpawnAt = performance.now() - WORLD.ITEM_SPAWN_MS + 2000;
    this.nextId = 1;
    this.over = false;

    const total = count === 2 ? 2 : 7;
    const pool = characters.filter((c) => c.id !== playerCharId);
    const chosen = [getChar(playerCharId), ...pool.slice(0, total - 1)];

    this.players = chosen.map((ch, idx) => {
      const pos = findSafeSpawn(idx, total, this.arena);
      return {
        id: idx === 0 ? 'local' : `bot_${idx}`,
        isBot: idx !== 0,
        name: idx === 0 ? (playerName || ch.name) : `${ch.name} (BOT)`,
        characterId: ch.id,
        x: pos.x,
        y: pos.y,
        facing: pos.x > WORLD.WIDTH / 2 ? -1 : 1,
        moveX: 0,
        moveY: 0,
        blocking: false,
        blockStartedAt: 0,
        blockLockUntil: 0,
        hp: ch.maxHp,
        maxHp: ch.maxHp,
        alive: true,
        heldItemId: null,
        specialCharge: 30,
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
    });
  }

  getLocal() {
    return this.players[0];
  }

  _addCharge(p, amount) {
    if (!p || !p.alive) return;
    p.specialCharge = clamp(p.specialCharge + amount, 0, 100);
  }

  _push(target, dirX, dirY, dist) {
    const pushed = moveWithObstacles(target.x, target.y, dirX * dist, dirY * dist, this.arena);
    target.x = pushed.x;
    target.y = pushed.y;
  }

  setInput(mx, my, blocking, now = performance.now()) {
    const p = this.getLocal();
    if (!p || !p.alive) return;
    const m = Math.hypot(mx, my);
    p.moveX = m > 1 ? mx / m : mx;
    p.moveY = m > 1 ? my / m : my;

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

    if (Math.abs(p.moveX) > 0.15) p.facing = p.moveX > 0 ? 1 : -1;
  }

  attack(actor = this.getLocal(), now = performance.now()) {
    if (!actor || !actor.alive || this.over) return;
    if (now < actor.stunUntil || now < actor.ghostUntil) return;
    if (now - actor.lastAttackAt < WORLD.ATTACK_COOLDOWN_MS) return;

    actor.lastAttackAt = now;
    actor.blocking = false;
    actor.blockStartedAt = 0;
    actor.attackAnimUntil = now + 260;

    let dx = actor.facing;
    let dy = 0;
    let nearest = null;
    let bestD = 76;
    for (const o of this.players) {
      if (o.id === actor.id || !o.alive || now < o.ghostUntil) continue;
      const d = Math.hypot(o.x - actor.x, o.y - actor.y);
      if (d < bestD) { bestD = d; nearest = o; }
    }
    if (nearest && bestD > 26) {
      dx = (nearest.x - actor.x) / bestD;
      dy = (nearest.y - actor.y) / bestD;
      actor.facing = dx >= 0 ? 1 : -1;
    }
    const stepped = moveWithObstacles(actor.x, actor.y, dx * WORLD.ATTACK_LUNGE, dy * WORLD.ATTACK_LUNGE, this.arena);
    actor.x = stepped.x;
    actor.y = stepped.y;

    let landedHit = false;
    for (const t of this.players) {
      if (t.id === actor.id || !t.alive || now < t.ghostUntil) continue;
      const d = Math.hypot(t.x - actor.x, t.y - actor.y);
      if (d <= WORLD.ATTACK_RANGE) {
        const nx = d > 1 ? (t.x - actor.x) / d : actor.facing;
        const ny = d > 1 ? (t.y - actor.y) / d : 0;

        if (now < t.reflectUntil) {
          this.onCombatEvent({ type: 'text', x: t.x, y: t.y - 42, text: 'RIFLESSO!', color: '#ff922b' });
          this._deltaHp(actor, -WORLD.ATTACK_DAMAGE, now, 'special');
          this._push(actor, -nx, -ny, 24);
          actor.stunUntil = now + 450;
          continue;
        }

        const isGuarding = t.blocking || now < t.autoGuardUntil;
        if (isGuarding) {
          this.onCombatEvent({ type: 'text', x: t.x, y: t.y - 34, text: 'PARATA!', color: '#ffd43b' });
          this._addCharge(t, WORLD.PARRY_CHARGE_BONUS);
          actor.stunUntil = now + WORLD.PARRY_STUN_MS;
          actor.blocking = false;
          this._push(actor, -nx, -ny, 22);
          this.onCombatEvent({ type: 'text', x: actor.x, y: actor.y - 46, text: 'SBILANCIATO', color: '#ced4da' });
        } else {
          this._deltaHp(t, -WORLD.ATTACK_DAMAGE, now, 'hit');
          this._push(t, nx, ny, 16);
          landedHit = true;
        }
      }
    }
    if (landedHit) this._addCharge(actor, WORLD.HIT_CHARGE_BONUS);
    this._checkVictory();
  }

  specialOrItem(actor = this.getLocal(), charged = false, now = performance.now()) {
    if (!actor || !actor.alive || this.over) return;
    if (now < actor.stunUntil || now < actor.ghostUntil) return;

    // 1) Oggetto in mano (Hamburger o Ciabatta)
    if (actor.heldItemId) {
      const itemId = actor.heldItemId;
      actor.heldItemId = null;
      const dir = this._aimDir(actor, now);
      actor.facing = dir.x >= 0 ? 1 : -1;
      const speed = charged ? WORLD.ITEM_CHARGED_SPEED : WORLD.ITEM_THROW_SPEED;
      this.projectiles.push({
        id: `prj_${this.nextId++}`,
        ownerId: actor.id,
        itemId,
        isSpecial: false,
        x: actor.x + dir.x * 26,
        y: actor.y + dir.y * 26,
        vx: dir.x * speed,
        vy: dir.y * speed,
        charged: Boolean(charged),
        expiresAt: now + 2600
      });
      this.onCombatEvent({ type: 'text', x: actor.x, y: actor.y - 38, text: charged ? 'LANCIO VELOCE!' : 'LANCIO!', color: '#ffa94d' });
      return;
    }

    // 2) Mossa Speciale
    if (actor.specialCharge < 100) {
      if (!actor.isBot) {
        this.onCombatEvent({ type: 'text', x: actor.x, y: actor.y - 36, text: `${Math.floor(actor.specialCharge)}%`, color: '#ced4da' });
      }
      return;
    }

    actor.specialCharge = 0;
    actor.blocking = false;
    actor.blockStartedAt = 0;
    actor.attackAnimUntil = now + 320;

    const ch = getChar(actor.characterId);
    const sp = ch.special;
    this.onCombatEvent({
      type: 'special',
      x: actor.x,
      y: actor.y,
      color: ch.color,
      name: sp.name,
      range: sp.range || 80,
      specialType: sp.type
    });

    if (sp.type === 'auto_guard') {
      actor.autoGuardUntil = now + (sp.durationMs || 5000);
      this.onCombatEvent({ type: 'text', x: actor.x, y: actor.y - 42, text: 'DIFESA AUTO 5S!', color: '#74c0fc' });
    } else if (sp.type === 'ghost_phase') {
      actor.ghostUntil = now + (sp.durationMs || 5000);
      this.onCombatEvent({ type: 'text', x: actor.x, y: actor.y - 42, text: 'TRASPARENTE 5S!', color: '#a5d8ff' });
    } else if (sp.type === 'reflect_counter') {
      actor.reflectUntil = now + (sp.durationMs || 5000);
      this.onCombatEvent({ type: 'text', x: actor.x, y: actor.y - 42, text: 'CONTRACCOLPO 5S!', color: '#ff922b' });
    } else if (sp.type === 'heal') {
      this._deltaHp(actor, sp.heal || 5, now, 'heal');
    } else if (sp.type === 'ranged_pierce') {
      const dir = this._aimDir(actor, now);
      actor.facing = dir.x >= 0 ? 1 : -1;
      const speed = 640;
      const lifeMs = Math.round(((sp.range || 380) / speed) * 1000);
      this.projectiles.push({
        id: `prj_${this.nextId++}`,
        ownerId: actor.id,
        itemId: 'tappo',
        isSpecial: true,
        damage: sp.damage || 5,
        breaksBlock: true,
        x: actor.x + dir.x * 26,
        y: actor.y + dir.y * 26,
        vx: dir.x * speed,
        vy: dir.y * speed,
        charged: true,
        expiresAt: now + lifeMs
      });
    } else if (sp.type === 'dash_slam') {
      const dir = this._aimDir(actor, now);
      actor.facing = dir.x >= 0 ? 1 : -1;
      const sx = actor.x, sy = actor.y;
      const end = moveWithObstacles(actor.x, actor.y, dir.x * sp.range, dir.y * sp.range, this.arena);
      actor.x = end.x; actor.y = end.y;
      for (const t of this.players) {
        if (t.id === actor.id || !t.alive || now < t.ghostUntil) continue;
        const dMid = Math.hypot(t.x - (sx + actor.x) / 2, t.y - (sy + actor.y) / 2);
        const dEnd = Math.hypot(t.x - actor.x, t.y - actor.y);
        if (Math.min(dMid, dEnd) <= 54) {
          this._resolveSpecialHit(actor, t, sp.damage || 5, dir.x, dir.y, now);
        }
      }
    } else if (sp.type === 'melee_heavy') {
      for (const t of this.players) {
        if (t.id === actor.id || !t.alive || now < t.ghostUntil) continue;
        const d = Math.hypot(t.x - actor.x, t.y - actor.y);
        if (d <= (sp.range || 68)) {
          const nx = d > 1 ? (t.x - actor.x) / d : actor.facing;
          const ny = d > 1 ? (t.y - actor.y) / d : 0;
          this._resolveSpecialHit(actor, t, sp.damage || 5, nx, ny, now);
        }
      }
    }
    this._checkVictory();
  }

  _resolveSpecialHit(actor, target, damage, nx, ny, now) {
    if (now < target.reflectUntil) {
      this.onCombatEvent({ type: 'text', x: target.x, y: target.y - 42, text: 'RIFLESSO!', color: '#ff922b' });
      this._deltaHp(actor, -damage, now, 'special');
      this._push(actor, -nx, -ny, 28);
      return;
    }
    if (target.blocking || now < target.autoGuardUntil) {
      target.blocking = false;
      this.onCombatEvent({ type: 'text', x: target.x, y: target.y - 50, text: 'GUARDIA ROTTA!', color: '#ff8787' });
    }
    this._deltaHp(target, -damage, now, 'special');
    this._push(target, nx, ny, 30);
  }

  _aimDir(actor, now) {
    let best = null, bestD = 380;
    for (const o of this.players) {
      if (o.id === actor.id || !o.alive || now < o.ghostUntil) continue;
      const d = Math.hypot(o.x - actor.x, o.y - actor.y);
      if (d < bestD) { bestD = d; best = o; }
    }
    if (best && bestD > 1) return { x: (best.x - actor.x) / bestD, y: (best.y - actor.y) / bestD };
    if (Math.hypot(actor.moveX, actor.moveY) > 0.2) {
      const m = Math.hypot(actor.moveX, actor.moveY);
      return { x: actor.moveX / m, y: actor.moveY / m };
    }
    return { x: actor.facing, y: 0 };
  }

  _deltaHp(t, delta, now, src) {
    if (!t.alive) return;
    t.hp = clamp(t.hp + delta, 0, t.maxHp);
    if (delta < 0) {
      t.hitFlashUntil = now + 200;
      this.onCombatEvent({ type: 'text', x: t.x, y: t.y - 34, text: `${delta}`, color: src === 'special' ? '#ff6b6b' : '#fff4e6' });
    } else if (delta > 0) {
      this.onCombatEvent({ type: 'text', x: t.x, y: t.y - 34, text: `+${delta} CURA!`, color: '#51cf66' });
    }
    if (t.hp <= 0) {
      t.alive = false;
      t.blocking = false;
      this.onCombatEvent({ type: 'text', x: t.x, y: t.y - 46, text: 'K.O.!', color: '#ffd43b' });
    }
  }

  step(dtSec, now = performance.now()) {
    if (this.over) return this.getSnapshot(now);
    const dt = Math.min(0.05, dtSec);

    if (this.timeLeftMs > 0) {
      this.timeLeftMs = Math.max(0, this.timeLeftMs - dt * 1000);
      if (this.timeLeftMs === 0) {
        const alive = this.players.filter((p) => p.alive);
        const maxHp = Math.max(...alive.map((p) => p.hp), 0);
        this.over = true;
        this.onMatchOver({ reason: 'timer', winners: alive.filter((p) => p.hp === maxHp) });
        return this.getSnapshot(now);
      }
    }

    if (this.groundItems.length < WORLD.MAX_GROUND_ITEMS && now - this.lastItemSpawnAt >= WORLD.ITEM_SPAWN_MS) {
      this.lastItemSpawnAt = now;
      const itemDef = items[Math.floor(Math.random() * items.length)];
      const spot = findFreeItemSpot(this.arena);
      this.groundItems.push({ id: `itm_${this.nextId++}`, itemId: itemDef.id, x: spot.x, y: spot.y });
    }

    for (const p of this.players) {
      if (!p.alive) continue;
      if (p.isBot) this._runBot(p, now);

      // Limite durata parata manuale (anti-camper)
      if (p.blocking && p.blockStartedAt > 0 && now - p.blockStartedAt >= WORLD.BLOCK_MAX_MS) {
        p.blocking = false;
        p.blockStartedAt = 0;
        p.blockLockUntil = now + WORLD.BLOCK_COOLDOWN_MS;
        this.onCombatEvent({ type: 'text', x: p.x, y: p.y - 38, text: 'GUARDIA STANCHA', color: '#ced4da' });
      }

      const ch = getChar(p.characterId);
      const inSand = isInQuicksand(p.x, p.y, this.arena);
      const stunMult = now < p.stunUntil ? 0.25 : 1;
      const blockMult = p.blocking ? 0.35 : 1;
      const speed = WORLD.BASE_SPEED * (ch.speedMult || 1) * (inSand ? WORLD.QUICKSAND_MULT : 1) * blockMult * stunMult;
      const moved = moveWithObstacles(p.x, p.y, p.moveX * speed * dt, p.moveY * speed * dt, this.arena);
      p.x = moved.x; p.y = moved.y;

      if (p.specialCharge < 100) {
        p.specialCharge = clamp(p.specialCharge + (100 / ch.special.chargeSec) * dt, 0, 100);
      }

      if (now < p.stunUntil) p.actionState = 'stun';
      else if (now < p.attackAnimUntil) p.actionState = 'attack';
      else if (p.blocking) p.actionState = 'block';
      else if (Math.hypot(p.moveX, p.moveY) > 0.15) p.actionState = 'walk';
      else p.actionState = 'idle';

      // Raccolta oggetti (istantanei o da lanciare)
      for (let i = this.groundItems.length - 1; i >= 0; i--) {
        const g = this.groundItems[i];
        if (Math.hypot(g.x - p.x, g.y - p.y) >= 34) continue;
        const def = getItem(g.itemId);
        if (def.mode === 'instant') {
          if (now < p.ghostUntil && def.instantDelta < 0) continue;
          this.groundItems.splice(i, 1);
          this._deltaHp(p, def.instantDelta, now, def.instantDelta > 0 ? 'heal' : 'item');
          this.onCombatEvent({
            type: 'text',
            x: p.x,
            y: p.y - 52,
            text: def.instantDelta > 0 ? `+${def.instantDelta} BIRRA!` : `${def.instantDelta} PICCANTE!`,
            color: def.instantDelta > 0 ? '#69db7c' : '#ff6b6b'
          });
          break;
        } else if (!p.heldItemId && now >= p.ghostUntil) {
          this.groundItems.splice(i, 1);
          p.heldItemId = g.itemId;
          this.onCombatEvent({ type: 'text', x: p.x, y: p.y - 36, text: def.name, color: '#ffe066' });
          break;
        }
      }
    }

    const rem = [];
    for (const prj of this.projectiles) {
      if (now > prj.expiresAt) continue;
      prj.x += prj.vx * dt;
      prj.y += prj.vy * dt;
      const out = prj.x < 18 || prj.x > WORLD.WIDTH - 18 || prj.y < 18 || prj.y > WORLD.HEIGHT - 18;
      const hitObs = (this.arena.obstacles || []).some((o) => rectsOverlap(prj.x - 10, prj.y - 10, 20, 20, o.x, o.y, o.w, o.h));
      if (out || hitObs) continue;

      const hit = this.players.find((t) =>
        t.id !== prj.ownerId && t.alive && now >= t.ghostUntil && Math.hypot(t.x - prj.x, t.y - prj.y) <= 28
      );
      if (hit) {
        const owner = this.players.find((o) => o.id === prj.ownerId);
        if (prj.isSpecial) {
          const mag = Math.hypot(prj.vx, prj.vy) || 1;
          this._resolveSpecialHit(owner || hit, hit, prj.damage || 5, prj.vx / mag, prj.vy / mag, now);
        } else {
          const def = getItem(prj.itemId);
          const delta = def.effectsByCharacter?.[hit.characterId] ?? -3;
          if (delta < 0 && now < hit.reflectUntil && owner && owner.alive && now >= owner.ghostUntil) {
            this.onCombatEvent({ type: 'text', x: hit.x, y: hit.y - 42, text: 'RIFLESSO!', color: '#ff922b' });
            this._deltaHp(owner, delta, now, 'item');
          } else {
            this._deltaHp(hit, delta, now, 'item');
            this.onCombatEvent({ type: 'text', x: hit.x, y: hit.y - 52, text: def.name, color: delta >= 0 ? '#8ce99a' : '#ffc078' });
          }
        }
        continue;
      }
      rem.push(prj);
    }
    this.projectiles = rem;
    this._checkVictory();
    return this.getSnapshot(now);
  }

  _runBot(bot, now) {
    if (now < bot.aiNextDecision) return;
    bot.aiNextDecision = now + 380 + Math.random() * 280;

    if (now < bot.stunUntil) {
      bot.moveX = 0; bot.moveY = 0; bot.blocking = false;
      return;
    }

    // Cerca una birra vicina se ha perso vita
    if (bot.hp < bot.maxHp - 8) {
      const beer = this.groundItems.find((g) => g.itemId === 'birra');
      if (beer) {
        const bd = Math.hypot(beer.x - bot.x, beer.y - bot.y);
        if (bd < 220 && bd > 1) {
          bot.blocking = false;
          bot.moveX = (beer.x - bot.x) / bd;
          bot.moveY = (beer.y - bot.y) / bd;
          bot.facing = bot.moveX >= 0 ? 1 : -1;
          return;
        }
      }
    }

    let target = null, bestD = 9999;
    for (const o of this.players) {
      if (o.id === bot.id || !o.alive || now < o.ghostUntil) continue;
      const d = Math.hypot(o.x - bot.x, o.y - bot.y);
      if (d < bestD) { bestD = d; target = o; }
    }
    if (!target) {
      bot.moveX = 0; bot.moveY = 0; bot.blocking = false;
      return;
    }

    if (now < bot.ghostUntil) {
      // Giovi trasparente si riposiziona lontano dalla mischia
      const d = Math.max(1, bestD);
      bot.moveX = -(target.x - bot.x) / d;
      bot.moveY = -(target.y - bot.y) / d;
      bot.blocking = false;
      return;
    }

    // Se il bersaglio è Fede in contraccolpo, evita di attaccarlo spesso
    if (now < target.reflectUntil && bestD < 85 && Math.random() < 0.75) {
      const d = Math.max(1, bestD);
      bot.blocking = false;
      bot.moveX = -(target.x - bot.x) / d;
      bot.moveY = -(target.y - bot.y) / d;
      return;
    }

    if (bot.heldItemId && bestD < 260 && Math.random() < 0.45) {
      this.specialOrItem(bot, Math.random() < 0.35, now);
      return;
    }
    if (!bot.heldItemId && bot.specialCharge >= 100 && bestD < 180 && Math.random() < 0.45) {
      this.specialOrItem(bot, false, now);
      return;
    }

    if (bestD < 64) {
      bot.moveX = 0; bot.moveY = 0;
      if (Math.random() < 0.38 && now >= bot.blockLockUntil) {
        if (!bot.blocking) bot.blockStartedAt = now;
        bot.blocking = true;
      } else {
        bot.blocking = false;
        bot.blockStartedAt = 0;
        this.attack(bot, now);
      }
    } else {
      bot.blocking = false;
      bot.blockStartedAt = 0;
      const d = Math.max(1, bestD);
      bot.moveX = (target.x - bot.x) / d + (Math.random() - 0.5) * 0.3;
      bot.moveY = (target.y - bot.y) / d + (Math.random() - 0.5) * 0.3;
      const m = Math.hypot(bot.moveX, bot.moveY);
      bot.moveX /= m; bot.moveY /= m;
      bot.facing = bot.moveX >= 0 ? 1 : -1;
    }
  }

  _checkVictory() {
    const alive = this.players.filter((p) => p.alive);
    if (alive.length <= 1 && !this.over) {
      this.over = true;
      this.onMatchOver({ reason: alive.length === 1 ? 'ko' : 'draw', winners: alive });
    }
  }

  getSnapshot(now = performance.now()) {
    return {
      timeLeftMs: this.timeLeftMs,
      groundItems: this.groundItems,
      projectiles: this.projectiles,
      players: this.players.map((p) => ({
        id: p.id,
        name: p.name,
        characterId: p.characterId,
        x: p.x,
        y: p.y,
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
    };
  }
}