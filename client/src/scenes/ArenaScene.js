import Phaser from 'phaser';
import { WORLD, EVENTS } from '../../../shared/protocol.js';
import {
  registerAllTextures,
  preload16BitSprites,
  register16BitAnimations,
  has16BitSprite
} from '../sprites.js';
import { net } from '../net.js';
import { OfflineSim } from '../offlineSim.js';
import { sfx } from '../audio.js';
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

  preload() {
    preload16BitSprites(this, characters.map((c) => c.id));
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
    register16BitAnimations(this, characters.map((c) => c.id));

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

    // Texture a piastrelle leggermente più marcata
    const tileColor = arena.theme === 'lake' ? 0x466d37 : 0xdcb260;
    for (let x = 0; x < WORLD.WIDTH; x += 32) {
      for (let y = 0; y < WORLD.HEIGHT; y += 32) {
        if ((x / 32 + y / 32) % 2 === 0) {
          g.fillStyle(tileColor, 0.22);
          g.fillRect(x, y, 32, 32);
        }
      }
    }

    // Onde animate per Tarifa
    if (arena.waterBandTop) {
      g.fillStyle(0x1971c2, 1);
      g.fillRect(0, 0, WORLD.WIDTH, arena.waterBandTop);
      g.fillStyle(0x74c0fc, 0.75);
      g.fillRect(0, arena.waterBandTop - 8, WORLD.WIDTH, 8);
      for (let wx = 20; wx < WORLD.WIDTH; wx += 90) {
        const wave = this.add.rectangle(wx, arena.waterBandTop - 26, 46, 5, 0xd0ebff, 0.55).setDepth(5);
        this.tweens.add({ targets: wave, x: wx + 22, alpha: 0.25, duration: 1500, yoyo: true, repeat: -1 });
      }
    }

    // Lago di Viverone o sabbie mobili con increspature animate
    for (const q of arena.quicksand || []) {
      const isLake = q.kind === 'lake';
      g.fillStyle(isLake ? 0x1c7ed6 : 0xa67c37, 0.72);
      g.fillRoundedRect(q.x, q.y, q.w, q.h, isLake ? 38 : 16);
      g.lineStyle(4, isLake ? 0x74c0fc : 0x7c5821, 0.9);
      g.strokeRoundedRect(q.x + 4, q.y + 4, q.w - 8, q.h - 8, isLake ? 34 : 12);

      if (isLake) {
        for (let i = 0; i < 4; i++) {
          const rx = q.x + 55 + i * 62;
          const ry = q.y + 45 + (i % 2) * 85;
          const ripple = this.add.ellipse(rx, ry, 42, 14, 0x000000, 0)
            .setStrokeStyle(2, 0xd0ebff, 0.55).setDepth(4);
          this.tweens.add({ targets: ripple, scaleX: 1.45, scaleY: 1.35, alpha: 0.05, duration: 2200 + i * 350, repeat: -1 });
        }
      }

      this.add.text(q.x + q.w / 2, q.y + q.h / 2, q.label || 'SABBIE MOBILI', {
        fontSize: '12px', fontStyle: 'bold', color: isLake ? '#e7f5ff' : '#fff3bf', stroke: '#111118', strokeThickness: 3
      }).setOrigin(0.5).setAlpha(0.8);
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
      sfx.unlock();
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
    sfx.unlock();
    if (this.offlineSim) this.offlineSim.attack();
    else net.emit(EVENTS.PLAYER_ATTACK);
  }

  _triggerSpecialOrItem(charged) {
    sfx.unlock();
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
      this.offlineSim.setInput(mx, my, blocking, now);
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

    const barW = 46;
    const barH = 6;
    const nameOffset = 13;
    const minTopY = 30;
    const seen = new Set();

    for (const p of snap.players) {
      seen.add(p.id);
      let v = this.playerViews.get(p.id);
      if (!v) {
        const is16Bit = has16BitSprite(this, p.characterId);
        const frameH = is16Bit
          ? (this.textures.get(p.characterId).get(`${p.characterId}_idle_0`)?.height || 48)
          : 16;
        const baseScale = is16Bit ? (60 / frameH) : 3;
        const baseY = is16Bit ? -2 : 0;

        const container = this.add.container(p.x, p.y);
        const shadow = this.add.ellipse(0, is16Bit ? 24 : 22, 34, 12, 0x111118, 0.28);
        const aura = this.add.circle(0, 0, 30, 0x74c0fc, 0).setStrokeStyle(3, 0x74c0fc, 0);
        const sprite = is16Bit
          ? this.add.sprite(0, baseY, p.characterId, `${p.characterId}_idle_0`).setScale(baseScale)
          : this.add.sprite(0, baseY, `${p.characterId}_idle`).setScale(baseScale);
        if (is16Bit && this.anims.exists(`${p.characterId}_idle`)) {
          sprite.play(`${p.characterId}_idle`);
        }

        const hudY = Math.max(minTopY, p.y - 62);
        const nameText = this.add.text(p.x, hudY - nameOffset, p.name, {
          fontSize: '10px', fontStyle: 'bold',
          color: p.id === this.localId ? '#ffd43b' : '#ffffff',
          stroke: '#111118', strokeThickness: 3
        }).setOrigin(0.5, 0.5).setDepth(p.y + 12);

        const hpBg = this.add.rectangle(p.x, hudY, barW + 2, barH + 2, 0x111118, 0.92)
          .setOrigin(0.5, 0.5)
          .setStrokeStyle(1, 0x000000, 0.85)
          .setDepth(p.y + 10);

        const hpFill = this.add.rectangle(p.x - barW / 2, hudY, barW, barH, 0x40c057, 1)
          .setOrigin(0, 0.5)
          .setDepth(p.y + 11);

        const heldIcon = this.add.image(18, -10, 'item_hamburger').setScale(1.15).setVisible(false);

        container.add([shadow, aura, sprite, heldIcon]);
        v = {
          container,
          aura,
          sprite,
          nameText,
          hpBg,
          hpFill,
          heldIcon,
          slashArc: null,
          is16Bit,
          baseScale,
          baseY,
          lastState: 'idle',
          wasAlive: p.alive,
          prevHitFlash: false
        };
        this.playerViews.set(p.id, v);
      }

      // Effetto silhouette scura K.O. quando un personaggio viene eliminato
      if (v.wasAlive && !p.alive && v.is16Bit) {
        this._spawnSilhouetteEffect(
          p.x,
          p.y + v.baseY,
          p.characterId,
          v.sprite.frame?.name || `${p.characterId}_idle_0`,
          p.facing < 0,
          v.baseScale,
          true
        );
      }
      v.wasAlive = p.alive;

      const hudY = Math.max(minTopY, p.y - 62);
      v.container.setPosition(p.x, p.y).setDepth(p.y).setVisible(p.alive);
      v.nameText
        .setPosition(p.x, hudY - nameOffset)
        .setText(p.name)
        .setDepth(p.y + 12)
        .setVisible(p.alive);
      v.hpBg
        .setPosition(p.x, hudY)
        .setSize(barW + 2, barH + 2)
        .setDepth(p.y + 10)
        .setVisible(p.alive);
      v.hpFill
        .setPosition(p.x - barW / 2, hudY)
        .setDepth(p.y + 11)
        .setVisible(p.alive);
      if (!p.alive) continue;

      // Trasparenza di Giovi ("Sempre Presente")
      const hudAlpha = p.ghost ? 0.55 : 1;
      v.container.setAlpha(p.ghost ? 0.35 : 1);
      v.nameText.setAlpha(hudAlpha);
      v.hpBg.setAlpha(hudAlpha * 0.92);
      v.hpFill.setAlpha(hudAlpha);

      const isAttack = p.actionState === 'attack';
      const state = isAttack ? 'attack'
        : p.actionState === 'block' ? 'block'
        : p.actionState === 'walk' ? 'walk'
        : 'idle';

      if (v.is16Bit) {
        const animKey = `${p.characterId}_${state}`;
        if (v.lastState !== state && this.anims.exists(animKey)) {
          v.sprite.play(animKey, true);
        }
        v.lastState = state;
      } else {
        const anim8 = isAttack ? 'attack'
          : p.actionState === 'block' ? 'block'
          : (p.actionState === 'walk' && Math.floor(time / 160) % 2 === 1) ? 'walk'
          : 'idle';
        v.sprite.setTexture(`${p.characterId}_${anim8}`);
      }
      v.sprite.setFlipX(p.facing < 0);

      // Effetto silhouette scura sull'impatto (hit-stop / afterimage)
      if (p.hitFlash && !v.prevHitFlash && v.is16Bit) {
        this._spawnSilhouetteEffect(
          p.x,
          p.y + v.baseY,
          p.characterId,
          v.sprite.frame?.name || `${p.characterId}_idle_0`,
          p.facing < 0,
          v.baseScale,
          false
        );
      }
      v.prevHitFlash = Boolean(p.hitFlash);

      if (p.hitFlash) v.sprite.setTint(0xff8787);
      else if (p.reflect) {
        const pulseTint = Math.sin(time / 85) > 0 ? 0xff2a2a : 0xff6b6b;
        v.sprite.setTint(pulseTint);
      } else if (p.stunned) v.sprite.setTint(0xadb5bd);
      else v.sprite.setTint(0xffffff);

      if (isAttack) {
        const dir = p.facing < 0 ? -1 : 1;
        if (v.is16Bit) {
          v.sprite.setPosition(dir * 6, v.baseY).setScale(v.baseScale, v.baseScale);
        } else {
          v.sprite.setPosition(dir * 10, -1).setScale(3.55, 2.82);
        }
        if (!v.slashArc) {
          v.slashArc = this.add.arc(dir * 26, 2, 22, -55, 55, false, 0xfff3bf, 0.85)
            .setStrokeStyle(4, 0xffd43b, 1);
          v.container.add(v.slashArc);
        }
        v.slashArc
          .setPosition(dir * 28, 0)
          .setRotation(dir < 0 ? Math.PI : 0)
          .setVisible(true);
      } else {
        v.sprite.setPosition(0, v.baseY).setScale(v.baseScale, v.baseScale);
        if (v.slashArc) v.slashArc.setVisible(false);
      }

      const ratio = Math.max(0, Math.min(1, p.hp / (p.maxHp || 50)));
      v.hpFill.setDisplaySize(barW * ratio, barH);
      v.hpFill.setFillStyle(ratio > 0.5 ? 0x40c057 : ratio > 0.25 ? 0xfab005 : 0xfa5252);

      // Aure visive per le speciali attive e parata
      if (p.reflect) {
        const pulse = 0.34 + Math.sin(time / 85) * 0.14;
        v.aura.setFillStyle(0xff2a2a, pulse).setStrokeStyle(5, 0xff0000, 1);
      } else if (p.autoGuard) {
        v.aura.setFillStyle(0x4dabf7, 0.22).setStrokeStyle(4, 0xffe066, 0.95);
      } else if (p.ghost) {
        v.aura.setFillStyle(0xa5d8ff, 0.18).setStrokeStyle(2, 0xd0ebff, 0.8);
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
      if (!seen.has(id)) {
        v.container.destroy();
        v.nameText.destroy();
        v.hpBg.destroy();
        v.hpFill.destroy();
        this.playerViews.delete(id);
      }
    }

    const seenItems = new Set();
    for (const it of snap.groundItems || []) {
      seenItems.add(it.id);
      let view = this.itemViews.get(it.id);
      if (!view) {
        const def = getItem(it.itemId);
        const cont = this.add.container(it.x, it.y).setDepth(it.y);
        const ringColor = def.mode === 'instant'
          ? (def.instantDelta > 0 ? 0x40c057 : 0xe03131)
          : 0xffd43b;
        const ring = this.add.circle(0, 8, 17, ringColor, 0.22).setStrokeStyle(2, ringColor, 0.85);
        const sp = this.add.image(0, -56, `item_${it.itemId}`).setScale(2.1);
        cont.add([ring, sp]);
        // Animazione di caduta dall'alto quando spawna l'oggetto
        this.tweens.add({ targets: sp, y: 0, duration: 360, ease: 'Bounce.easeOut' });
        view = { cont, sp, dropped: false };
        this.time.delayedCall(380, () => { view.dropped = true; });
        this.itemViews.set(it.id, view);
      }
      if (view.dropped) {
        view.sp.y = Math.sin(time / 220 + it.x) * 3;
      }
      view.cont.setPosition(it.x, it.y).setDepth(it.y);
    }
    for (const [id, view] of this.itemViews.entries()) {
      if (!seenItems.has(id)) { view.cont.destroy(); this.itemViews.delete(id); }
    }

    const seenPrj = new Set();
    for (const prj of snap.projectiles || []) {
      seenPrj.add(prj.id);
      let sp = this.projViews.get(prj.id);
      if (!sp) {
        if (prj.isSpecial) {
          sp = this.add.circle(prj.x, prj.y, 9, 0xfff3bf, 1)
            .setStrokeStyle(3, 0x0b7285, 1)
            .setDepth(420);
        } else {
          sp = this.add.image(prj.x, prj.y, `item_${prj.itemId}`)
            .setScale(prj.charged ? 2.3 : 1.9)
            .setDepth(420);
        }
        this.projViews.set(prj.id, sp);
      }
      sp.setPosition(prj.x, prj.y);
      if (!prj.isSpecial) sp.setRotation(time / 90);
    }
    for (const [id, sp] of this.projViews.entries()) {
      if (!seenPrj.has(id)) { sp.destroy(); this.projViews.delete(id); }
    }
  }

  _spawnSilhouetteEffect(x, y, charId, frameName, flipX, scale, isKO) {
    const silKey = `${charId}_silhouette`;
    if (!this.textures.exists(silKey)) return;
    const silFrame = frameName.startsWith(`${charId}_`)
      ? frameName.replace(`${charId}_`, `${silKey}_`)
      : `${silKey}_idle_0`;
    if (!this.textures.get(silKey).has(silFrame)) return;

    const dir = flipX ? 1 : -1;
    const ghost = this.add
      .image(x, y, silKey, silFrame)
      .setScale(scale)
      .setFlipX(flipX)
      .setDepth(isKO ? 580 : y - 1)
      .setAlpha(isKO ? 0.95 : 0.78);

    this.tweens.add({
      targets: ghost,
      x: x + dir * (isKO ? 34 : 14),
      y: y - (isKO ? 18 : 2),
      angle: isKO ? dir * 24 : 0,
      alpha: 0,
      duration: isKO ? 480 : 180,
      ease: 'Quad.easeOut',
      onComplete: () => ghost.destroy()
    });
  }

  _handleCombatEvent(ev) {
    if (ev.type === 'text') {
      const raw = String(ev.text || '');
      const txt = raw.toUpperCase();
      const isBlock = txt.includes('PARATA') || txt.includes('DIFESA');
      const isReflect = txt.includes('RIFLESSO') || txt.includes('CONTRACCOLPO');
      const isClash = txt.includes('STALLO') || txt.includes('CLASH') || txt.includes('SBILANCIATO');
      const isHeal = txt.includes('CURA') || txt.includes('BIRRA') || txt.includes('+');
      const isKo = txt.includes('K.O');
      const isPickup = txt.includes('OGG') || txt.includes('HAMBURGER') || txt.includes('CIABATTA') || txt.includes('TARIFA');

      if (isReflect) {
        sfx.clash();
        const burst = this.add.circle(ev.x, ev.y, 16, 0xff922b, 0.35)
          .setStrokeStyle(4, 0xff6b6b, 0.95).setDepth(595);
        this.tweens.add({ targets: burst, scale: 2.2, alpha: 0, duration: 260, onComplete: () => burst.destroy() });
      } else if (isBlock) {
        sfx.block();
        const shield = this.add.circle(ev.x, ev.y, 16, 0x74c0fc, 0.25)
          .setStrokeStyle(4, 0xffe066, 0.95).setDepth(590);
        this.tweens.add({ targets: shield, scale: 1.9, alpha: 0, duration: 240, onComplete: () => shield.destroy() });
      } else if (isClash) {
        sfx.clash();
        const spark = this.add.star(ev.x, ev.y, 6, 10, 24, 0xfff3bf, 0.95).setDepth(595);
        this.tweens.add({ targets: spark, angle: 90, scale: 1.5, alpha: 0, duration: 240, onComplete: () => spark.destroy() });
      } else if (isHeal) {
        sfx.heal();
        const ring = this.add.circle(ev.x, ev.y, 14, 0x40c057, 0.25)
          .setStrokeStyle(3, 0x69db7c, 0.9).setDepth(590);
        this.tweens.add({ targets: ring, scale: 2.1, alpha: 0, duration: 360, onComplete: () => ring.destroy() });
      } else if (isKo) {
        sfx.ko();
        const blast = this.add.circle(ev.x, ev.y, 18, 0xff6b6b, 0.45).setDepth(595);
        this.tweens.add({ targets: blast, scale: 2.8, alpha: 0, duration: 420, onComplete: () => blast.destroy() });
      } else if (isPickup) {
        sfx.pickup();
      } else {
        sfx.hit();
        const flash = this.add.circle(ev.x, ev.y, 12, 0xff8787, 0.55)
          .setStrokeStyle(3, 0xffffff, 0.9).setDepth(590);
        this.tweens.add({ targets: flash, scale: 2.2, alpha: 0, duration: 190, onComplete: () => flash.destroy() });
      }

      const t = this.add.text(ev.x, ev.y, raw, {
        fontSize: isKo ? '16px' : '13px',
        fontStyle: 'bold',
        color: isBlock ? '#ffe066' : (ev.color || '#ffffff'),
        stroke: '#111118',
        strokeThickness: 3
      }).setOrigin(0.5).setDepth(600);
      this.tweens.add({ targets: t, y: ev.y - 30, alpha: 0, duration: 750, onComplete: () => t.destroy() });
    } else if (ev.type === 'special') {
      sfx.special();
      const ring = this.add.circle(ev.x, ev.y, 18, Phaser.Display.Color.HexStringToColor(ev.color || '#ffd43b').color, 0.35).setDepth(410);
      this.tweens.add({ targets: ring, radius: ev.range || 90, alpha: 0, duration: 380, onComplete: () => ring.destroy() });
      const label = this.add.text(ev.x, ev.y - 54, ev.name.toUpperCase(), {
        fontSize: '12px', fontStyle: 'bold', color: '#ffd43b', stroke: '#111118', strokeThickness: 4
      }).setOrigin(0.5).setDepth(605);
      this.tweens.add({ targets: label, y: ev.y - 78, alpha: 0, duration: 900, onComplete: () => label.destroy() });
    }
  }
}