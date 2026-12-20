import Phaser from 'phaser';
import { WORLD, EVENTS } from '../../shared/protocol.js';
import characters from '../../shared/characters.json';
import arenas from '../../shared/arenas.json';
import { renderCharacterThumbnail } from './sprites.js';
import { ArenaScene } from './scenes/ArenaScene.js';
import { net } from './net.js';
import { sfx } from './audio.js';
import { bgm } from './bgm.js';

let selectedCharId = 'alessandro';
let currentRoom = null;
let lastLaunchMode = 'offline';

const $ = (id) => document.getElementById(id);
const uiOverlay = $('ui-overlay');
const screenHome = $('screen-home');
const screenLobby = $('screen-lobby');
const errorBanner = $('error-banner');
const gameoverOverlay = $('gameover-overlay');
const nickInput = $('nickname-input');
const roomCodeInput = $('room-code-input');

const bgmBtn = $('btn-toggle-bgm');
const syncBgmBtn = () => {
  if (!bgmBtn) return;
  const muted = bgm.isMuted();
  bgmBtn.textContent = muted ? '🔇 Musica: OFF' : '🎵 Musica: ON';
  bgmBtn.setAttribute('aria-pressed', String(muted));
};
syncBgmBtn();

bgmBtn?.addEventListener('click', () => {
  bgm.toggleMute();
  syncBgmBtn();
});

window.addEventListener('splash:interact', () => bgm.unlockAndPlayPending(), { once: true });
window.addEventListener('pointerdown', () => bgm.unlockAndPlayPending(), { once: true });
window.addEventListener('keydown', () => bgm.unlockAndPlayPending(), { once: true });

if ($('splash-cover')) {
  bgm.playIntro();
  const splashAudioBtn = $('splash-audio-btn');
  if (splashAudioBtn) {
    splashAudioBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
    splashAudioBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      bgm.setMuted(false);
      syncBgmBtn();
      bgm.tracks.intro.currentTime = 0;
      bgm.tracks.intro.play().catch((err) => console.error('Errore audio intro:', err));
      splashAudioBtn.textContent = '🔊 AUDIO ATTIVO';
    });
  }

  window.addEventListener('splash:dismissed', () => {
    bgm.unlockAndPlayPending();
    bgm.playMenu();
  }, { once: true });
} else {
  bgm.playMenu();
}

for (const selId of ['offline-arena', 'lobby-arena']) {
  const sel = $(selId);
  arenas.forEach((a) => {
    const opt = document.createElement('option');
    opt.value = a.id;
    opt.textContent = a.name;
    sel.appendChild(opt);
  });
}

function showError(msg) {
  errorBanner.textContent = msg;
  errorBanner.classList.remove('hidden');
  setTimeout(() => errorBanner.classList.add('hidden'), 3800);
}

function sendPresence() {
  net.emit(EVENTS.PRESENCE_UPDATE, {
    nickname: nickInput.value.trim() || 'Giocatore',
    characterId: selectedCharId
  });
}

// Invia presenza all'avvio e quando l'utente cambia nome
setTimeout(sendPresence, 400);
nickInput.addEventListener('change', sendPresence);

net.on(EVENTS.ONLINE_USERS, (users) => {
  if (!Array.isArray(users)) return;
  const list = $('online-users-list');
  const countEl = $('online-count');
  if (!list || !countEl) return;

  const others = users.filter((user) => user.id !== net.id);
  countEl.textContent = String(users.length);
  list.innerHTML = '';

  if (others.length === 0) {
    list.innerHTML = '<li style="opacity:0.65;">Sei l\'unico in piazza. Invita gli amici!</li>';
    return;
  }

  others.forEach((user) => {
    const character = characters.find((item) => item.id === user.characterId) || characters[0];
    const li = document.createElement('li');
    li.style.display = 'flex';
    li.style.alignItems = 'center';
    li.style.justifyContent = 'space-between';
    li.style.gap = '8px';

    const statusBadge = user.status === 'playing' ? '⚔️ In partita'
      : user.status === 'in_lobby' ? '🕒 In lobby' : '🟢 Libero';
    const info = document.createElement('span');
    const name = document.createElement('b');
    name.textContent = user.name;
    const characterLabel = document.createElement('small');
    characterLabel.textContent = ` (${character.name})`;
    characterLabel.style.color = character.color;
    const status = document.createElement('small');
    status.textContent = ` ${statusBadge}`;
    status.style.opacity = '0.8';
    info.append(name, characterLabel, status);

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-accent';
    button.style.padding = '4px 10px';
    button.style.fontSize = '12px';

    if (user.status === 'playing') {
      button.textContent = 'Occupato';
      button.disabled = true;
    } else if (user.status === 'in_lobby' && user.roomCode && !currentRoom) {
      button.textContent = 'Entra';
      button.addEventListener('click', () => {
        net.emit(EVENTS.JOIN_ROOM, {
          code: user.roomCode,
          nickname: nickInput.value.trim(),
          characterId: selectedCharId
        });
      });
    } else {
      button.textContent = '⚡ Invita';
      button.addEventListener('click', () => {
        net.emit(EVENTS.SEND_INVITE, {
          targetId: user.id,
          nickname: nickInput.value.trim(),
          characterId: selectedCharId,
          arenaId: $('offline-arena').value,
          timerSec: Number($('offline-timer').value)
        });
        button.textContent = 'Inviato ✓';
        button.disabled = true;
        setTimeout(() => {
          button.textContent = '⚡ Invita';
          button.disabled = false;
        }, 4000);
      });
    }

    li.append(info, button);
    list.appendChild(li);
  });
});

let pendingInvite = null;
const inviteToast = $('invite-toast');
const inviteText = $('invite-text');

net.on(EVENTS.RECEIVE_INVITE, (invite) => {
  pendingInvite = invite;
  if (inviteText) {
    inviteText.textContent = `🔥 ${invite.fromName} ti invita a una partita (Arena: ${invite.arenaName})!`;
  }
  inviteToast?.classList.remove('hidden');
  if (!sfx.muted) {
    sfx.unlock();
    sfx.pickup();
  }
});

$('btn-invite-accept')?.addEventListener('click', () => {
  if (!pendingInvite) return;
  const { roomCode, fromId } = pendingInvite;
  pendingInvite = null;
  inviteToast?.classList.add('hidden');
  net.emit(EVENTS.RESPOND_INVITE, { fromId, roomCode, accepted: true });
  net.emit(EVENTS.JOIN_ROOM, {
    code: roomCode,
    nickname: nickInput.value.trim(),
    characterId: selectedCharId
  });
});

$('btn-invite-decline')?.addEventListener('click', () => {
  if (!pendingInvite) return;
  const { roomCode, fromId } = pendingInvite;
  pendingInvite = null;
  inviteToast?.classList.add('hidden');
  net.emit(EVENTS.RESPOND_INVITE, { fromId, roomCode, accepted: false });
});

net.on(EVENTS.INVITE_FEEDBACK, (message) => showError(message));

function buildCharGrid(containerId, infoId, onPick) {
  const container = $(containerId);
  const info = $(infoId);
  container.innerHTML = '';

  const updateInfo = () => {
    const ch = characters.find((c) => c.id === selectedCharId) || characters[0];
    info.style.borderLeftColor = ch.color;
    info.innerHTML = `<b>${ch.name}</b> (${ch.maxHp} HP) — ${ch.trait}<br><b>Speciale:</b> ${ch.special.name} (${ch.special.chargeSec}s) — ${ch.special.description}`;
  };

  for (const ch of characters) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `char-card${ch.id === selectedCharId ? ' selected' : ''}`;
    const thumb = document.createElement('canvas');
    renderCharacterThumbnail(thumb, ch.id, 3);
    const label = document.createElement('span');
    label.textContent = ch.name;
    btn.appendChild(thumb);
    btn.appendChild(label);
    btn.addEventListener('click', () => {
      selectedCharId = ch.id;
      refreshAllCharGrids();
      onPick?.(ch.id);
    });
    container.appendChild(btn);
  }
  updateInfo();
}

function refreshAllCharGrids() {
  buildCharGrid('char-grid-home', 'char-info-home', () => {
    const ch = characters.find((c) => c.id === selectedCharId);
    if (!nickInput.value.trim() && ch) nickInput.placeholder = `Es. ${ch.name}`;
    sendPresence();
  });
  buildCharGrid('char-grid-lobby', 'char-info-lobby', (id) => {
    if (currentRoom) net.emit(EVENTS.SELECT_CHARACTER, { characterId: id });
  });
}
refreshAllCharGrids();

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game-root',
  width: WORLD.WIDTH,
  height: WORLD.HEIGHT,
  backgroundColor: '#14161f',
  pixelArt: true,
  antialias: false,
  roundPixels: true,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH
  },
  scene: [ArenaScene]
});

const gameRoot = $('game-root');

function syncViewport() {
  const vv = window.visualViewport;
  const w = Math.floor(vv ? vv.width : window.innerWidth);
  const h = Math.floor(vv ? vv.height : window.innerHeight);
  gameRoot.style.width = `${w}px`;
  gameRoot.style.height = `${h}px`;
  if (game && game.scale) {
    game.scale.refresh();
  }
}

syncViewport();
window.addEventListener('resize', syncViewport);
window.addEventListener('orientationchange', () => {
  syncViewport();
  setTimeout(syncViewport, 200);
});
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', syncViewport);
}

const fsBtn = document.createElement('button');
fsBtn.type = 'button';
fsBtn.className = 'fs-btn';
fsBtn.title = 'Schermo intero';
fsBtn.textContent = '⛶';
fsBtn.addEventListener('click', async () => {
  try {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen();
      if (screen.orientation?.lock) {
        await screen.orientation.lock('landscape').catch(() => {});
      }
    } else {
      await document.exitFullscreen();
    }
  } catch (_) {}
  setTimeout(syncViewport, 150);
});
document.body.appendChild(fsBtn);

const muteBtn = document.createElement('button');
muteBtn.type = 'button';
muteBtn.className = 'fs-btn';
muteBtn.style.right = '52px';
muteBtn.title = 'Audio on/off';
muteBtn.textContent = '🔊';
muteBtn.addEventListener('click', () => {
  sfx.muted = !sfx.muted;
  if (!sfx.muted) sfx.unlock();
  muteBtn.textContent = sfx.muted ? '🔇' : '🔊';
});
document.body.appendChild(muteBtn);

function showGameOver(result) {
  bgm.playMenu();
  const winners = result?.winners || [];
  const title = $('gameover-title');
  const sub = $('gameover-subtitle');
  const box = $('gameover-winners');
  if (winners.length === 0) {
    title.textContent = 'PAREGGIO!';
    sub.textContent = 'Nessuno è rimasto in piedi.';
    box.textContent = 'Doppio K.O.!';
  } else if (winners.length > 1) {
    title.textContent = 'PAREGGIO A TEMPO!';
    sub.textContent = 'Stessa vita allo scadere del timer.';
    box.textContent = winners.map((w) => `${w.name} (${w.hp} HP)`).join(' • ');
  } else {
    title.textContent = 'ABBIAMO UN VINCITORE!';
    sub.textContent = result.reason === 'timer' ? 'Vittoria ai punti allo scadere del timer.' : 'Ultimo sopravvissuto nell\'arena!';
    box.textContent = `🏆 ${winners[0].name} (${winners[0].hp} HP rimasti)`;
  }

  const ranking = result?.ranking || [];
  if (ranking.length > 0) {
    box.innerHTML = ranking.map((p, idx) => {
      const badge = idx === 0 ? '👑 RE' : `${idx + 1}°`;
      const hpTxt = p.hp > 0 ? `${p.hp} HP` : 'K.O.';
      return `<div style="padding:3px 0;${idx === 0 ? 'color:#ffd43b;font-weight:800;' : ''}">${badge} — ${p.name} (${hpTxt})</div>`;
    }).join('');
  }

  const rematchBtn = $('btn-rematch');
  if (lastLaunchMode === 'online' && currentRoom && currentRoom.hostId !== net.id) {
    rematchBtn.classList.add('hidden');
  } else {
    rematchBtn.classList.remove('hidden');
  }
  gameoverOverlay.classList.remove('hidden');
}

function launchOffline() {
  lastLaunchMode = 'offline';
  currentRoom = null;
  bgm.stopAll();
  uiOverlay.classList.add('hidden');
  gameoverOverlay.classList.add('hidden');
  game.scene.start('ArenaScene', {
    mode: 'offline',
    charId: selectedCharId,
    nickname: nickInput.value.trim(),
    arenaId: $('offline-arena').value,
    count: Number($('offline-count').value),
    timerSec: Number($('offline-timer').value),
    onMatchOver: showGameOver
  });
}

$('btn-offline').addEventListener('click', launchOffline);
net.on(EVENTS.ERROR_MSG, (msg) => showError(msg));

net.on(EVENTS.ROOM_STATE, (room) => {
  currentRoom = room;
  const isHost = room.hostId === net.id;

  if (room.status === 'lobby') {
    bgm.playMenu();
    game.scene.start('ArenaScene', { standby: true });
    screenHome.classList.add('hidden');
    screenLobby.classList.remove('hidden');
    uiOverlay.classList.remove('hidden');
    gameoverOverlay.classList.add('hidden');

    $('lobby-code').textContent = room.code;
    $('lobby-count').textContent = room.players.length;
    $('lobby-max').textContent = room.maxPlayers;

    const list = $('lobby-players');
    list.innerHTML = '';
    room.players.forEach((p) => {
      const ch = characters.find((c) => c.id === p.characterId) || characters[0];
      const li = document.createElement('li');
      const left = document.createElement('span');
      left.textContent = `${p.name} ${p.id === room.hostId ? '👑' : ''}`;
      left.style.fontWeight = '700';
      const right = document.createElement('span');
      right.textContent = ch.name;
      right.style.color = ch.color;
      right.style.fontWeight = '700';
      li.appendChild(left);
      li.appendChild(right);
      list.appendChild(li);
    });

    $('lobby-mode').value = room.mode;
    $('lobby-arena').value = room.arenaId;
    $('lobby-timer').value = String(room.timerSec);
    $('lobby-mode').disabled = !isHost;
    $('lobby-arena').disabled = !isHost;
    $('lobby-timer').disabled = !isHost;
    const botsCheck = $('lobby-bots');
    if (botsCheck) {
      botsCheck.checked = Boolean(room.fillWithBots);
      botsCheck.disabled = !isHost;
    }
    $('btn-start-match').disabled = !isHost || room.players.length < 2;
    $('btn-start-match').textContent = isHost
      ? (room.players.length < 2 ? 'Attendi almeno 2 giocatori' : 'Avvia Partita')
      : 'In attesa dell\'host...';
  } else if (room.status === 'playing') {
    lastLaunchMode = 'online';
    bgm.stopAll();
    uiOverlay.classList.add('hidden');
    gameoverOverlay.classList.add('hidden');
    game.scene.start('ArenaScene', { mode: 'online', arenaId: room.arenaId });
  }
});

net.on(EVENTS.MATCH_OVER, (res) => showGameOver(res));

$('btn-create-room').addEventListener('click', () => {
  net.emit(EVENTS.CREATE_ROOM, {
    nickname: nickInput.value.trim(),
    characterId: selectedCharId,
    mode: 'ffa7',
    arenaId: $('offline-arena').value,
    timerSec: Number($('offline-timer').value)
  });
});

$('btn-join-room').addEventListener('click', () => {
  const code = roomCodeInput.value.trim().toUpperCase();
  if (code.length < 4) {
    showError('Inserisci un codice stanza di 4 caratteri.');
    return;
  }
  net.emit(EVENTS.JOIN_ROOM, {
    code,
    nickname: nickInput.value.trim(),
    characterId: selectedCharId
  });
});

for (const selId of ['lobby-mode', 'lobby-arena', 'lobby-timer', 'lobby-bots']) {
  $(selId)?.addEventListener('change', () => {
    if (!currentRoom || currentRoom.hostId !== net.id) return;
    net.emit(EVENTS.UPDATE_SETTINGS, {
      mode: $('lobby-mode').value,
      arenaId: $('lobby-arena').value,
      timerSec: Number($('lobby-timer').value),
      fillWithBots: Boolean($('lobby-bots')?.checked)
    });
  });
}

$('btn-start-match').addEventListener('click', () => net.emit(EVENTS.START_MATCH));
$('btn-leave-room').addEventListener('click', () => {
  net.emit(EVENTS.LEAVE_ROOM);
  currentRoom = null;
  screenLobby.classList.add('hidden');
  screenHome.classList.remove('hidden');
});

$('btn-back-lobby').addEventListener('click', () => {
  gameoverOverlay.classList.add('hidden');
  game.scene.start('ArenaScene', { standby: true });
  if (lastLaunchMode === 'online' && currentRoom) {
    if (currentRoom.hostId === net.id) net.emit(EVENTS.RETURN_LOBBY);
    else {
      net.emit(EVENTS.LEAVE_ROOM);
      currentRoom = null;
      screenLobby.classList.add('hidden');
      screenHome.classList.remove('hidden');
      uiOverlay.classList.remove('hidden');
      bgm.playMenu();
    }
  } else {
    screenLobby.classList.add('hidden');
    screenHome.classList.remove('hidden');
    uiOverlay.classList.remove('hidden');
    bgm.playMenu();
  }
});

$('btn-rematch').addEventListener('click', () => {
  if (lastLaunchMode === 'online') net.emit(EVENTS.START_MATCH);
  else launchOffline();
});