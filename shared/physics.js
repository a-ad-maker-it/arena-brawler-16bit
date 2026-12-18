import { WORLD } from './protocol.js';

export function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function rectsOverlap(ax, ay, aw, ah, bx, by, bw, bh) {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

export function isPointInRect(px, py, r) {
  return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
}

export function isInQuicksand(x, y, arena) {
  if (!arena?.quicksand) return false;
  return arena.quicksand.some((q) => isPointInRect(x, y, q));
}

export function moveWithObstacles(x, y, dx, dy, arena, marginTop = 28) {
  const half = WORLD.PLAYER_HALF;
  const minX = 24 + half;
  const maxX = WORLD.WIDTH - 24 - half;
  const minY = marginTop + (arena?.waterBandTop || 0) * 0.65 + half;
  const maxY = WORLD.HEIGHT - 24 - half;

  const obstacles = arena?.obstacles || [];

  // Move X then resolve
  let nx = clamp(x + dx, minX, maxX);
  for (const obs of obstacles) {
    if (rectsOverlap(nx - half, y - half, WORLD.PLAYER_SIZE, WORLD.PLAYER_SIZE, obs.x, obs.y, obs.w, obs.h)) {
      if (dx > 0) nx = obs.x - half;
      else if (dx < 0) nx = obs.x + obs.w + half;
    }
  }

  // Move Y then resolve
  let ny = clamp(y + dy, minY, maxY);
  for (const obs of obstacles) {
    if (rectsOverlap(nx - half, ny - half, WORLD.PLAYER_SIZE, WORLD.PLAYER_SIZE, obs.x, obs.y, obs.w, obs.h)) {
      if (dy > 0) ny = obs.y - half;
      else if (dy < 0) ny = obs.y + obs.h + half;
    }
  }

  return { x: nx, y: ny };
}

export function findSafeSpawn(index, total, arena) {
  const slots = [
    { x: 115, y: 225 },
    { x: 685, y: 225 },
    { x: 400, y: 95 },
    { x: 400, y: 375 },
    { x: 165, y: 360 },
    { x: 635, y: 360 },
    { x: 295, y: 155 }
  ];
  const slot = slots[index % slots.length];
  if (total === 2 && index === 1) {
    return { x: 685, y: 225 };
  }
  // nudge if overlapping obstacle
  return moveWithObstacles(slot.x, slot.y, 0, 0, arena);
}

export function findFreeItemSpot(arena) {
  for (let i = 0; i < 30; i++) {
    const x = 90 + Math.random() * (WORLD.WIDTH - 180);
    const y = 95 + Math.random() * (WORLD.HEIGHT - 165);
    const blocked = (arena?.obstacles || []).some((o) =>
      rectsOverlap(x - 18, y - 18, 36, 36, o.x, o.y, o.w, o.h)
    );
    if (!blocked) return { x: Math.round(x), y: Math.round(y) };
  }
  return { x: WORLD.WIDTH / 2, y: 100 };
}
