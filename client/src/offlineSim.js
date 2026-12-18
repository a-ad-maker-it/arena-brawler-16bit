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
    this.lastItemSpawnAt = performance.now() - WORLD.ITEM_SPAWN_MS + 2200;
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
        hp: ch.maxHp,
        maxHp: ch.maxHp,
        alive: true,
        heldItemId: null,
        specialCharge: 30,
        invulnUntil: 0,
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

  setInput(mx, my, blocking) {
    const p = this.getLocal();
    if (!p || !p.alive) return;
    const m = Math.hypot(mx, my);
    p.moveX = m > 1 ? mx / m : mx;
    p.moveY = m > 1 ? my / m : my;
    p.blocking = Boolean(blocking);
    if (Math.abs(p.moveX) > 0.15) p.facing = p.moveX > 0 ? 1 : -1;
  }

  attack(actor = this.getLocal(), now = performance.now()) {
    if (!actor || !actor.alive || this.over) return;
    if (now - actor.lastAttackAt < WORLD.ATTACK_COOLDOWN_MS) return;
    actor.lastAttackAt = now;
    actor.blocking = false;
    actor.attackAnimUntil = now + 180;

    let dx = actor.facing;
    let dy = 0;
    let nearest = null;
    let bestD = 92;
    for (const o of this.players) {
      if (o.id === actor.id || !o.alive) continue;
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

    for (const t of this.players) {
      if (t.id === actor.id || !t.alive) continue;
      const d = Math.hypot(t.x - actor.x, t.y - actor.y);
      if (d <= WORLD.ATTACK_RANGE) {
        if (now < t.invulnUntil) {
          this.onCombatEvent({ type: 'text', x: t.x, y: t.y - 34, text: 'SCUDO!', color: '#4dabf7' });
        } else if (t.blocking) {
          this.onCombatEvent({ type: 'text', x: t.x, y: t.y - 34, text: 'PARATA', color: '#ffd43b' });
        } else {
          this._deltaHp(t, -WORLD.ATTACK_DAMAGE, now, 'hit');
          const px = d > 1 ? ((t.x - actor.x) / d) * 14 : actor.facing * 14;
          const py = d > 1 ? ((t.y - actor.y) / d) * 14 : 0;
          const pushed = moveWithObstacles(t.x, t.y, px, py, this.arena);
          t.x = pushed.x;
          t.y = pushed.y;
        }
      }
    }
    this._checkVictory();
  }

  specialOrItem(actor = this.getLocal(), charged = false, now = performance.now()) {
    if (!actor || !actor.alive || this.over) return;
    if (actor.heldItemId) {
      const itemId = actor.heldItemId;
      actor.heldItemId = null;
      const dir = this._aimDir(actor);
      const speed = charged ? WORLD.ITEM_CHARGED_SPEED : WORLD.ITEM_THROW_SPEED;
      this.projectiles.push({
        id: `prj_${this.nextId++}`,
        ownerId: actor.id,
        itemId,
        x: actor.x + dir.x * 26,
        y: actor.y + dir.y * 26,
        vx: dir.x * speed,
        vy: dir.y * speed,
        charged,
        expiresAt: now + 2600
      });
      this.onCombatEvent({ type: 'text', x: actor.x, y: actor.y - 38, text: charged ? 'LANCIO FORTE!' : 'LANCIO!', color: '#ffa94d' });
      return;
    }

    if (actor.specialCharge < 100) {
      if (!actor.isBot) {
        this.onCombatEvent({ type: 'text', x: actor.x, y: actor.y - 36, text: `${Math.floor(actor.specialCharge)}%`, color: '#ced4da' });
      }
      return;
    }

    actor.specialCharge = 0;
    actor.blocking = false;
    actor.attackAnimUntil = now + 320;
    const ch = getChar(actor.characterId);
    const sp = ch.special;
    this.onCombatEvent({ type: 'special', x: actor.x, y: actor.y, color: ch.color, name: sp.name, range: sp.range || 70, specialType: sp.type });

    if (sp.type === 'invulnerable') {
      actor.invulnUntil = now + (sp.durationMs || WORLD.INVULN_DEFAULT_MS);
      this.onCombatEvent({ type: 'text', x: actor.x, y: actor.y - 40, text: 'INVULNERABILE!', color: '#74c0fc' });
    } else if (sp.type === 'dash_slam') {
      const dir = this._aimDir(actor);
      const sx = actor.x, sy = actor.y;
      const end = moveWithObstacles(actor.x, actor.y, dir.x * sp.range, dir.y * sp.range, this.arena);
      actor.x = end.x; actor.y = end.y;
      for (const t of this.players) {
        if (t.id === actor.id || !t.alive || now < t.invulnUntil) continue;
        if (Math.min(Math.hypot(t.x - (sx + actor.x) / 2, t.y - (sy + actor.y) / 2), Math.hypot(t.x - actor.x, t.y - actor.y)) <= 58) {
          this._deltaHp(t, -(sp.damage + (charged ? 1 : 0)), now, 'special');
        }
      }
    } else {
      for (const t of this.players) {
        if (t.id === actor.id || !t.alive || now < t.invulnUntil) continue;
        if (Math.hypot(t.x - actor.x, t.y - actor.y) <= sp.range) {
          this._deltaHp(t, -(sp.damage + (charged ? 1 : 0)), now, 'special');
        }
      }
    }
    this._checkVictory();
  }

  _aimDir(actor) {
    let best = null, bestD = 360;
    for (const o of this.players) {
      if (o.id === actor.id || !o.alive) continue;
      const d = Math.hypot(o.x - actor.x, o.y - actor.y);
      if (d < bestD) { bestD = d; best = o; }
    }
    if (best && bestD > 1) return { x: (best.x - actor.x) / bestD, y: (best.y - actor.y) / bestD };
    return { x: actor.facing, y: 0 };
  }

  _deltaHp(t, delta, now, src) {
    if (!t.alive) return;
    t.hp = clamp(t.hp + delta, 0, t.maxHp);
    if (delta < 0) {
      t.hitFlashUntil = now + 180;
      this.onCombatEvent({ type: 'text', x: t.x, y: t.y - 34, text: `${delta}`, color: src === 'special' ? '#ff6b6b' : '#fff4e6' });
    } else if (delta > 0) {
      this.onCombatEvent({ type: 'text', x: t.x, y: t.y - 34, text: `+${delta} CURA!`, color: '#51cf66' });
    }
    if (t.hp <= 0) {
      t.alive = false;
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

      const ch = getChar(p.characterId);
      const inSand = isInQuicksand(p.x, p.y, this.arena);
      const speed = WORLD.BASE_SPEED * ch.speedMult * (inSand ? WORLD.QUICKSAND_MULT : 1) * (p.blocking ? 0.35 : 1);
      const moved = moveWithObstacles(p.x, p.y, p.moveX * speed * dt, p.moveY * speed * dt, this.arena);
      p.x = moved.x; p.y = moved.y;
      if (p.specialCharge < 100) {
        p.specialCharge = clamp(p.specialCharge + (100 / ch.special.chargeSec) * dt, 0, 100);
      }
      if (now < p.attackAnimUntil) p.actionState = 'attack';
      else if (p.blocking) p.actionState = 'block';
      else if (Math.hypot(p.moveX, p.moveY) > 0.15) p.actionState = 'walk';
      else p.actionState = 'idle';

      if (!p.heldItemId) {
        const idx = this.groundItems.findIndex((g) => Math.hypot(g.x - p.x, g.y - p.y) < 34);
        if (idx >= 0) {
          const picked = this.groundItems.splice(idx, 1)[0];
          p.heldItemId = picked.itemId;
          this.onCombatEvent({ type: 'text', x: p.x, y: p.y - 36, text: getItem(picked.itemId).name, color: '#ffe066' });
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

      const hit = this.players.find((t) => t.id !== prj.ownerId && t.alive && Math.hypot(t.x - prj.x, t.y - prj.y) <= 28);
      if (hit) {
        if (now < hit.invulnUntil) {
          this.onCombatEvent({ type: 'text', x: hit.x, y: hit.y - 34, text: 'SCUDO!', color: '#4dabf7' });
        } else {
          const def = getItem(prj.itemId);
          let delta = def.effectsByCharacter[hit.characterId] ?? -3;
          if (prj.charged && delta < 0) delta -= 1;
          this._deltaHp(hit, delta, now, 'item');
          this.onCombatEvent({ type: 'text', x: hit.x, y: hit.y - 52, text: def.name, color: delta >= 0 ? '#8ce99a' : '#ffc078' });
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
    bot.aiNextDecision = now + 260 + Math.random() * 240;

    let target = null, bestD = 9999;
    for (const o of this.players) {
      if (o.id === bot.id || !o.alive) continue;
      const d = Math.hypot(o.x - bot.x, o.y - bot.y);
      if (d < bestD) { bestD = d; target = o; }
    }
    if (!target) return;

    if (bot.heldItemId && bestD < 260 && Math.random() < 0.45) {
      this.specialOrItem(bot, Math.random() < 0.3, now);
      return;
    }
    if (!bot.heldItemId && bot.specialCharge >= 100 && bestD < 130 && Math.random() < 0.5) {
      this.specialOrItem(bot, false, now);
      return;
    }

    if (bestD < 60) {
      bot.moveX = 0; bot.moveY = 0;
      if (Math.random() < 0.32) {
        bot.blocking = true;
      } else {
        bot.blocking = false;
        this.attack(bot, now);
      }
    } else {
      bot.blocking = false;
      const d = Math.max(1, bestD);
      bot.moveX = (target.x - bot.x) / d + (Math.random() - 0.5) * 0.35;
      bot.moveY = (target.y - bot.y) / d + (Math.random() - 0.5) * 0.35;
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
        invuln: now < p.invulnUntil,
        hitFlash: now < p.hitFlashUntil,
        actionState: p.actionState
      }))
    };
  }
}
