import Phaser from 'phaser';
import { WORLD, EVENTS } from '../../../shared/protocol.js';
import { registerAllTextures } from '../sprites.js';
import { net } from '../net.js';
import { OfflineSim } from '../offlineSim.js';
import arenas from '../../../shared/arenas.json';
import items from '../../../shared/items.json';
import characters from '../../../shared/characters.json';

const getArena = (id) => arenas.find((a) => a.id === id) || arenas[0];
const getItem = (id) => items.find((i) => i.id === id) || items[0];
const getChar = (id) => characters.find((c) => c.id === id) || characters[0];

export class ArenaScene extends Phaser.Scene {
  constructor() {
    super({ key: 'ArenaScene' });
    this.configData = null;
    this.offlineSim = null;
    this.playerViews = new Map();
    this.itemViews = new Map();
    this.projViews = new Map();
    this.unsubs = [];
    this.lastSentInput = { mx: 0, my: 0, blocking: false, t: 0 };

    this.joyPointerId = null;
    this.joyVec = { x: 0, y: 0 };
    this.joyCenter = { x: 94, y: WORLD.HEIGHT - 86 };

    this.attPointerId = null;
    this.attDownAt = 0;
    this.attBlocking = false;

    this.specPointerId = null;
    this.specDownAt = 0;
  }

  init(data) {
    this.configData = data && data.mode ? data : null;
    this.idleStandby = !this.configData;
  }

  create() {
    this.unsubs.forEach((fn) => fn());
    this.unsubs = [];
    this.playerViews.clear();
    this.itemViews.clear();
    this.projViews.clear();
    this.offlineSim = null;
    this.latestSnapshot = null;
    this.joyPointerId = null;
    this.attPointerId = null;
    this.specPointerId = null;
    this.joyVec = { x: 0, y: 0 };
    this.attBlocking = false;

    if (this.idleStandby) {
      if (this.input.keyboard) this.input.keyboard.enabled = false;
      this.cameras.main.setBackgroundColor('#14161f');
      return;
    }

    if (this.input.keyboard) this.input.keyboard.enabled = true;
    this.input.addPointer(3);
    registerAllTextures(this);

    this.arena = getArena(this.configData.arenaId);
    this._drawArena(this.arena);
    this._createHud();
    this._createTouchControls();
    this._setupKeyboard();

    this.latestSnapshot = null;

    if (this.configData.mode === 'offline') {
      this.offlineSim = new OfflineSim({
        playerCharId: this.configData.charId,
        playerName: this.configData.nickname,
        arenaId: this.configData.arenaId,
        count: this.configData.count,
        timerSec: this.configData.timerSec,
        onCombatEvent: (ev) => this._handleCombatEvent(ev),
        onMatchOver: (res) => this.configData.onMatchOver?.(res)
      });
      this.localId = 'local';
      this.latestSnapshot = this.offlineSim.getSnapshot();
    } else {
      this.offlineSim = null;
      this.localId = net.id;
      this.unsubs.push(
        net.on(EVENTS.GAME_SNAPSHOT, (snap) => { this.latestSnapshot = snap; }),
        net.on(EVENTS.COMBAT_EVENT, (ev) => this._handleCombatEvent(ev))
      );
    }

    this.events.once('shutdown', () => {
      this.unsubs.forEach((fn) => fn());
      this.unsubs = [];
      if (this.input.keyboard) this.input.keyboard.enabled = false;
    });
  }

  _drawArena(arena) {
    const g = this.add.graphics();
    g.fillStyle(Phaser.Display.Color.HexStringToColor(arena.bgColor).color, 1);
    g.fillRect(0, 0, WORLD.WIDTH, WORLD.HEIGHT);

    g.lineStyle(1, Phaser.Display.Color.HexStringToColor(arena.gridColor).color, 0.55);
    for (let x = 0; x < WORLD.WIDTH; x += 32) g.lineBetween(x, 0, x, WORLD.HEIGHT);
    for (let y = 0; y < WORLD.HEIGHT; y += 32) g.lineBetween(0, y, WORLD.WIDTH, y);

    if (arena.waterBandTop) {
      g.fillStyle(0x1c7ed6, 1);
      g.fillRect(0, 0, WORLD.WIDTH, arena.waterBandTop);
      g.fillStyle(0x74c0fc, 0.75);
      g.fillRect(0, arena.waterBandTop - 8, WORLD.WIDTH, 8);
    }

    for (const q of arena.quicksand || []) {
      g.fillStyle(0xa67c37, 0.72);
      g.fillRoundedRect(q.x, q.y, q.w, q.h, 16);
      g.lineStyle(3, 0x7c5821, 0.8);
      g.strokeRoundedRect(q.x + 6, q.y + 6, q.w - 12, q.h - 12, 12);
      this.add.text(q.x + q.w / 2, q.y + q.h / 2, 'SABBIE MOBILI', {
        fontSize: '11px', fontStyle: 'bold', color: '#fff3bf'
      }).setOrigin(0.5).setAlpha(0.7);
    }

    for (const o of arena.obstacles || []) {
      g.fillStyle(0x18141c, 0.25);
      g.fillRect(o.x + 4, o.y + 6, o.w, o.h);
      g.fillStyle(Phaser.Display.Color.HexStringToColor(o.color).color, 1);
      g.fillRect(o.x, o.y, o.w, o.h);
      g.lineStyle(3, 0x18141c, 0.9);
      g.strokeRect(o.x, o.y, o.w, o.h);
    }

    g.lineStyle(8, Phaser.Display.Color.HexStringToColor(arena.borderColor).color, 1);
    g.strokeRect(16, 20, WORLD.WIDTH - 32, WORLD.HEIGHT - 36);
  }

  _createHud() {
    this.arenaLabel = this.add.text(28, 8, this.arena.name.toUpperCase(), {
      fontSize: '12px', fontStyle: 'bold', color: '#ffffff', stroke: '#111118', strokeThickness: 3
    }).setDepth(500);

    this.timerText = this.add.text(WORLD.WIDTH / 2, 16, '', {
      fontSize: '18px', fontStyle: 'bold', color: '#ffd43b', stroke: '#111118', strokeThickness: 4
    }).setOrigin(0.5).setDepth(500);

    this.aliveText = this.add.text(WORLD.WIDTH - 28, 8, '', {
      fontSize: '12px', fontStyle: 'bold', color: '#ffffff', stroke: '#111118', strokeThickness: 3
    }).setOrigin(1, 0).setDepth(500);

    this.specHud = this.add.text(WORLD.WIDTH - 102, WORLD.HEIGHT - 178, 'SPEC: 0%', {
      fontSize: '11px', fontStyle: 'bold', color: '#ffe066', stroke: '#111118', strokeThickness: 3, align: 'center'
    }).setOrigin(0.5).setDepth(500);
  }

  _createTouchControls() {
    const cx = this.joyCenter.x;
    const cy = this.joyCenter.y;
    const joyBase = this.add.circle(cx, cy, 52, 0x141724, 0.45).setStrokeStyle(3, 0xffffff, 0.45).setDepth(450);
    this.joyThumb = this.add.circle(cx, cy, 24, 0xffd43b, 0.72).setStrokeStyle(2, 0x111118, 0.9).setDepth(451);
    joyBase.setScrollFactor(0);

    const ax = WORLD.WIDTH - 146;
    const ay = WORLD.HEIGHT - 66;
    this.attBtn = this.add.circle(ax, ay, 40, 0xe03131, 0.68).setStrokeStyle(3, 0xffffff, 0.65).setDepth(450);
    this.add.text(ax, ay, 'ATT\nPAR', {
      fontSize: '12px', fontStyle: 'bold', color: '#ffffff', align: 'center'
    }).setOrigin(0.5).setDepth(451);

    const sx = WORLD.WIDTH - 62;
    const sy = WORLD.HEIGHT - 112;
    this.specBtn = this.add.circle(sx, sy, 38, 0x1971c2, 0.68).setStrokeStyle(3, 0xffffff, 0.65).setDepth(450);
    this.specBtnLabel = this.add.text(sx, sy, 'SPEC\nOGG', {
      fontSize: '11px', fontStyle: 'bold', color: '#ffffff', align: 'center'
    }).setOrigin(0.5).setDepth(451);

    this.input.on('pointerdown', (pointer) => {
      const px = pointer.x;
      const py = pointer.y;
      if (Phaser.Math.Distance.Between(px, py, ax, ay) <= 50 && this.attPointerId === null) {
        this.attPointerId = pointer.id;
        this.attDownAt = performance.now();
        this.attBlocking = false;
        this.attBtn.setScale(0.92);
        return;
      }
      if (Phaser.Math.Distance.Between(px, py, sx, sy) <= 48 && this.specPointerId === null) {
        this.specPointerId = pointer.id;
        this.specDownAt = performance.now();
        this.specBtn.setScale(0.92);
        return;
      }
      if (px < WORLD.WIDTH * 0.48 && this.joyPointerId === null) {
        this.joyPointerId = pointer.id;
        this._updateJoyFromPointer(pointer);
      }
    });

    this.input.on('pointermove', (pointer) => {
      if (pointer.id === this.joyPointerId) this._updateJoyFromPointer(pointer);
    });

    const onUp = (pointer) => {
      if (pointer.id === this.joyPointerId) {
        this.joyPointerId = null;
        this.joyVec.x = 0; this.joyVec.y = 0;
        this.joyThumb.setPosition(cx, cy);
      }
      if (pointer.id === this.attPointerId) {
        const heldMs = performance.now() - this.attDownAt;
        this.attPointerId = null;
        this.attBlocking = false;
        this.attBtn.setScale(1);
        if (heldMs < WORLD.BLOCK_HOLD_MS) this._triggerAttack();
      }
      if (pointer.id === this.specPointerId) {
        const heldMs = performance.now() - this.specDownAt;
        this.specPointerId = null;
        this.specBtn.setScale(1);
        this._triggerSpecialOrItem(heldMs >= WORLD.SPECIAL_HOLD_MS);
      }
    };
    this.input.on('pointerup', onUp);
    this.input.on('pointerupoutside', onUp);
  }

  _updateJoyFromPointer(pointer) {
    const cx = this.joyCenter.x;
    const cy = this.joyCenter.y;
    const dx = pointer.x - cx;
    const dy = pointer.y - cy;
    const maxR = 42;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxR);
    const angle = Math.atan2(dy, dx);
    this.joyThumb.setPosition(cx + Math.cos(angle) * clamped, cy + Math.sin(angle) * clamped);
    if (dist < 8) {
      this.joyVec.x = 0; this.joyVec.y = 0;
    } else {
      this.joyVec.x = Math.cos(angle) * (clamped / maxR);
      this.joyVec.y = Math.sin(angle) * (clamped / maxR);
    }
  }

  _setupKeyboard() {
    this.keys = this.input.keyboard.addKeys({
      up: 'W', down: 'S', left: 'A', right: 'D',
      up2: 'UP', down2: 'DOWN', left2: 'LEFT', right2: 'RIGHT',
      att: 'J', space: 'SPACE', spec: 'K', e: 'E'
    }, false);
    this.kbAttDownAt = 0;
    this.kbAttHeld = false;
    this.kbSpecDownAt = 0;
    this.kbSpecHeld = false;
  }

  _triggerAttack() {
    if (this.offlineSim) this.offlineSim.attack();
    else net.emit(EVENTS.PLAYER_ATTACK);
  }

  _triggerSpecialOrItem(charged) {
    if (this.offlineSim) this.offlineSim.specialOrItem(this.offlineSim.getLocal(), charged);
    else net.emit(EVENTS.PLAYER_SPECIAL_OR_ITEM, { charged });
  }

  update(time, delta) {
    if (this.idleStandby) return;
    const now = performance.now();

    let mx = this.joyVec.x;
    let my = this.joyVec.y;
    if (this.keys.left.isDown || this.keys.left2.isDown) mx -= 1;
    if (this.keys.right.isDown || this.keys.right2.isDown) mx += 1;
    if (this.keys.up.isDown || this.keys.up2.isDown) my -= 1;
    if (this.keys.down.isDown || this.keys.down2.isDown) my += 1;

    const kbAttDown = this.keys.att.isDown || this.keys.space.isDown;
    let kbBlocking = false;
    if (kbAttDown && !this.kbAttHeld) {
      this.kbAttHeld = true;
      this.kbAttDownAt = now;
    } else if (kbAttDown && this.kbAttHeld) {
      if (now - this.kbAttDownAt >= WORLD.BLOCK_HOLD_MS) kbBlocking = true;
    } else if (!kbAttDown && this.kbAttHeld) {
      const held = now - this.kbAttDownAt;
      this.kbAttHeld = false;
      if (held < WORLD.BLOCK_HOLD_MS) this._triggerAttack();
    }

    if (this.attPointerId !== null && now - this.attDownAt >= WORLD.BLOCK_HOLD_MS) {
      this.attBlocking = true;
    }

    const kbSpecDown = this.keys.spec.isDown || this.keys.e.isDown;
    if (kbSpecDown && !this.kbSpecHeld) {
      this.kbSpecHeld = true;
      this.kbSpecDownAt = now;
    } else if (!kbSpecDown && this.kbSpecHeld) {
      const held = now - this.kbSpecDownAt;
      this.kbSpecHeld = false;
      this._triggerSpecialOrItem(held >= WORLD.SPECIAL_HOLD_MS);
    }

    const isSpecCharging = (this.specPointerId !== null && now - this.specDownAt >= WORLD.SPECIAL_HOLD_MS) ||
                           (this.kbSpecHeld && now - this.kbSpecDownAt >= WORLD.SPECIAL_HOLD_MS);
    this.specBtn.setStrokeStyle(isSpecCharging ? 6 : 3, isSpecCharging ? 0xffd43b : 0xffffff, 0.9);

    const blocking = this.attBlocking || kbBlocking;

    if (this.offlineSim) {
      this.offlineSim.setInput(mx, my, blocking);
      this.latestSnapshot = this.offlineSim.step(delta / 1000, now);
    } else {
      const changed = Math.abs(mx - this.lastSentInput.mx) > 0.05 ||
                      Math.abs(my - this.lastSentInput.my) > 0.05 ||
                      blocking !== this.lastSentInput.blocking;
      if (changed || now - this.lastSentInput.t > 90) {
        this.lastSentInput = { mx, my, blocking, t: now };
        net.emit(EVENTS.PLAYER_INPUT, { mx, my, blocking });
      }
    }

    if (this.latestSnapshot) this._renderSnapshot(this.latestSnapshot, time);
  }

  _renderSnapshot(snap, time) {
    if (snap.timeLeftMs >= 0) {
      const s = Math.ceil(snap.timeLeftMs / 1000);
      this.timerText.setText(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
    } else {
      this.timerText.setText('∞');
    }
    const aliveCount = snap.players.filter((p) => p.alive).length;
    this.aliveText.setText(`VIVI: ${aliveCount}/${snap.players.length}`);

    const seen = new Set();
    for (const p of snap.players) {
      seen.add(p.id);
      let v = this.playerViews.get(p.id);
      if (!v) {
        const container = this.add.container(p.x, p.y);
        const shadow = this.add.ellipse(0, 22, 34, 12, 0x111118, 0.28);
        const aura = this.add.circle(0, 0, 28, 0x74c0fc, 0).setStrokeStyle(3, 0x74c0fc, 0);
        const sprite = this.add.image(0, 0, `${p.characterId}_idle`).setScale(3);
        const nameTxt = this.add.text(0, -39, p.name, {
          fontSize: '10px', fontStyle: 'bold',
          color: p.id === this.localId ? '#ffd43b' : '#ffffff',
          stroke: '#111118', strokeThickness: 3
        }).setOrigin(0.5);
        const hpBg = this.add.rectangle(0, -29, 40, 6, 0x111118, 0.9);
        const hpFill = this.add.rectangle(-20, -29, 40, 4, 0x40c057, 1).setOrigin(0, 0.5);
        const heldIcon = this.add.image(18, -10, 'item_hamburger').setScale(1.15).setVisible(false);

        container.add([shadow, aura, sprite, heldIcon, hpBg, hpFill, nameTxt]);
        v = { container, aura, sprite, nameTxt, hpFill, heldIcon };
        this.playerViews.set(p.id, v);
      }

      v.container.setPosition(p.x, p.y).setDepth(p.y).setVisible(p.alive);
      if (!p.alive) continue;

      const anim = p.actionState === 'attack' ? 'attack'
        : p.actionState === 'block' ? 'block'
        : (p.actionState === 'walk' && Math.floor(time / 140) % 2 === 1) ? 'walk'
        : 'idle';

      v.sprite.setTexture(`${p.characterId}_${anim}`);
      v.sprite.setFlipX(p.facing < 0);
      v.sprite.setTint(p.hitFlash ? 0xff8787 : 0xffffff);

      const ratio = Math.max(0, p.hp / p.maxHp);
      v.hpFill.width = 40 * ratio;
      v.hpFill.setFillStyle(ratio > 0.5 ? 0x40c057 : ratio > 0.25 ? 0xfab005 : 0xfa5252);

      if (p.invuln) {
        v.aura.setFillStyle(0x4dabf7, 0.22).setStrokeStyle(3, 0xa5d8ff, 0.95);
      } else if (p.actionState === 'block') {
        v.aura.setFillStyle(0xffd43b, 0.14).setStrokeStyle(2, 0xffd43b, 0.75);
      } else {
        v.aura.setFillStyle(0x000000, 0).setStrokeStyle(0, 0x000000, 0);
      }

      if (p.heldItemId) v.heldIcon.setTexture(`item_${p.heldItemId}`).setVisible(true);
      else v.heldIcon.setVisible(false);

      if (p.id === this.localId) {
        const ch = getChar(p.characterId);
        if (p.heldItemId) {
          this.specHud.setText(`IN MANO: ${getItem(p.heldItemId).name.toUpperCase()}`);
          this.specBtnLabel.setText('LANCIA\nOGG');
          this.specBtn.setFillStyle(0xe67700, 0.85);
        } else {
          this.specHud.setText(p.specialCharge >= 100 ? `PRONTA!\n${ch.special.name}` : `SPEC: ${p.specialCharge}%`);
          this.specBtnLabel.setText(p.specialCharge >= 100 ? 'USA\nSPEC!' : `${p.specialCharge}%`);
          this.specBtn.setFillStyle(p.specialCharge >= 100 ? 0x7048e8 : 0x1971c2, p.specialCharge >= 100 ? 0.92 : 0.62);
        }
      }
    }

    for (const [id, v] of this.playerViews.entries()) {
      if (!seen.has(id)) { v.container.destroy(); this.playerViews.delete(id); }
    }

    const seenItems = new Set();
    for (const it of snap.groundItems || []) {
      seenItems.add(it.id);
      let sp = this.itemViews.get(it.id);
      if (!sp) {
        sp = this.add.image(it.x, it.y, `item_${it.itemId}`).setScale(2.1).setDepth(it.y);
        this.itemViews.set(it.id, sp);
      }
      sp.setPosition(it.x, it.y + Math.sin(time / 220 + it.x) * 3);
    }
    for (const [id, sp] of this.itemViews.entries()) {
      if (!seenItems.has(id)) { sp.destroy(); this.itemViews.delete(id); }
    }

    const seenPrj = new Set();
    for (const prj of snap.projectiles || []) {
      seenPrj.add(prj.id);
      let sp = this.projViews.get(prj.id);
      if (!sp) {
        sp = this.add.image(prj.x, prj.y, `item_${prj.itemId}`).setScale(prj.charged ? 2.4 : 1.9).setDepth(420);
        this.projViews.set(prj.id, sp);
      }
      sp.setPosition(prj.x, prj.y).setRotation(time / 90);
    }
    for (const [id, sp] of this.projViews.entries()) {
      if (!seenPrj.has(id)) { sp.destroy(); this.projViews.delete(id); }
    }
  }

  _handleCombatEvent(ev) {
    if (ev.type === 'text') {
      const t = this.add.text(ev.x, ev.y, ev.text, {
        fontSize: '13px', fontStyle: 'bold', color: ev.color || '#ffffff', stroke: '#111118', strokeThickness: 3
      }).setOrigin(0.5).setDepth(600);
      this.tweens.add({ targets: t, y: ev.y - 28, alpha: 0, duration: 750, onComplete: () => t.destroy() });
    } else if (ev.type === 'special') {
      const ring = this.add.circle(ev.x, ev.y, 18, Phaser.Display.Color.HexStringToColor(ev.color || '#ffd43b').color, 0.35).setDepth(410);
      this.tweens.add({ targets: ring, radius: ev.range || 90, alpha: 0, duration: 380, onComplete: () => ring.destroy() });
      const label = this.add.text(ev.x, ev.y - 54, ev.name.toUpperCase(), {
        fontSize: '12px', fontStyle: 'bold', color: '#ffd43b', stroke: '#111118', strokeThickness: 4
      }).setOrigin(0.5).setDepth(605);
      this.tweens.add({ targets: label, y: ev.y - 78, alpha: 0, duration: 900, onComplete: () => label.destroy() });
    }
  }
}
