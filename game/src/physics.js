// Stone physics: sliding friction, the curl a turning stone takes as it slows,
// elastic stone-on-stone collisions, sweeping, and the scoring of a finished end.
// The same step function drives the live game, the aim planner's ghost line and
// the AI's candidate search, so what the planner promises is what the ice does.
import { SHEET, STONE_R } from './config.js';

let nextStoneId = 1;

export function makeStone(team, x, y) {
  return {
    id: nextStoneId++, team, x, y, vx: 0, vy: 0,
    turn: 0, // -1 in-turn, +1 out-turn, magnitude is handle strength
    angle: Math.random() * Math.PI * 2, spin: 0,
    moving: false, out: false, delivered: false, touched: false,
  };
}

export function cloneStones(stones) {
  return stones.map((s) => ({ ...s }));
}

/** Lane factor: the top and bottom thirds of the sheet run keener/heavier than centre. */
export function laneFactor(ice, y) {
  const third = (SHEET.bottom - SHEET.top) / 3;
  if (y < SHEET.top + third) return ice.lanes[0];
  if (y > SHEET.bottom - third) return ice.lanes[2];
  return ice.lanes[1];
}

export function makeIce(read, rng) {
  // Three lanes, each within ±5% of the read, dealt fresh every end.
  const lane = () => 0.95 + rng() * 0.1;
  return { ...read, lanes: [lane(), 1, lane()] };
}

/**
 * Advance every moving stone by dt. `sweep` is 0..1 for the delivered stone only.
 * Returns collision events [{a, b, speed}] so the game can clack and spark.
 */
export function stepStones(stones, ice, dt, sweep = 0, deliveredId = -1) {
  const events = [];
  for (const s of stones) {
    if (!s.moving || s.out) continue;
    const speed = Math.hypot(s.vx, s.vy);
    if (speed < 0.6) { s.vx = 0; s.vy = 0; s.moving = false; continue; }
    const swept = s.id === deliveredId ? sweep : 0;
    const friction = ice.friction * laneFactor(ice, s.y) * (1 - 0.3 * swept);
    // Curl: sideways acceleration from the handle, growing as the stone slows —
    // the late break that makes a draw bend around a guard in the last metres.
    const curlAccel = ice.curl * s.turn * (1 - 0.5 * swept)
      * Math.min(1, 190 / Math.max(speed, 60));
    const px = -s.vy / speed, py = s.vx / speed; // left-hand perpendicular
    s.vx += px * curlAccel * dt;
    s.vy += py * curlAccel * dt;
    const drag = Math.max(0, speed - friction * dt) / speed;
    s.vx *= drag; s.vy *= drag;
    s.x += s.vx * dt; s.y += s.vy * dt;
    s.angle += s.spin * dt;
    s.spin *= Math.max(0, 1 - 0.12 * dt);
    // Side boards: a stone that leaves the sheet sideways is out of play.
    if (s.y < SHEET.top - STONE_R * 0.4 || s.y > SHEET.bottom + STONE_R * 0.4) {
      s.out = true; s.moving = false;
    }
    if (s.x > SHEET.right + 30 || s.x < SHEET.left - 30) { s.out = true; s.moving = false; }
  }
  // Stone-on-stone: equal masses, near-elastic, a whisper of tangential loss.
  for (let i = 0; i < stones.length; i++) {
    const a = stones[i];
    if (a.out) continue;
    for (let j = i + 1; j < stones.length; j++) {
      const b = stones[j];
      if (b.out) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const minDist = STONE_R * 2;
      if (dist === 0 || dist >= minDist) continue;
      const nx = dx / dist, ny = dy / dist;
      const overlap = (minDist - dist) / 2 + 0.01;
      a.x -= nx * overlap; a.y -= ny * overlap;
      b.x += nx * overlap; b.y += ny * overlap;
      const rvx = b.vx - a.vx, rvy = b.vy - a.vy;
      const along = rvx * nx + rvy * ny;
      if (along < 0) {
        const restitution = 0.94;
        const impulse = -(1 + restitution) * along / 2;
        a.vx -= impulse * nx; a.vy -= impulse * ny;
        b.vx += impulse * nx; b.vy += impulse * ny;
        // A struck stone picks up a little of the striker's handle.
        b.turn = b.turn * 0.4 + a.turn * 0.35;
        b.spin = a.spin * 0.5;
        a.spin *= 0.55;
        a.touched = true; b.touched = true;
        if (Math.hypot(a.vx, a.vy) > 0.6) a.moving = true;
        if (Math.hypot(b.vx, b.vy) > 0.6) b.moving = true;
        events.push({ a, b, speed: -along, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      }
    }
  }
  return events;
}

export function anyMoving(stones) {
  return stones.some((s) => s.moving && !s.out);
}

/** A stone counts only if it lies in the house (touching the 12-foot ring counts). */
export function inHouse(s) {
  return !s.out && Math.hypot(s.x - SHEET.teeX, s.y - SHEET.centreY) <= SHEET.houseR + STONE_R;
}

export function distToTee(s) {
  return Math.hypot(s.x - SHEET.teeX, s.y - SHEET.centreY);
}

/**
 * Score a finished end: the team with the closest stone counts one for every
 * stone of theirs nearer than the opponent's best. Returns {team, points, counting}.
 */
export function scoreEnd(stones) {
  const live = stones.filter(inHouse).sort((a, b) => distToTee(a) - distToTee(b));
  if (!live.length) return { team: -1, points: 0, counting: [] };
  const winner = live[0].team;
  const counting = [];
  for (const s of live) {
    if (s.team !== winner) break;
    counting.push(s);
  }
  return { team: winner, points: counting.length, counting };
}

/** Remove stones that finished out of play: past the back line, short of the far hog
 *  line without touching another stone (hogged), or off the sheet. */
export function settleStones(stones, delivered) {
  const kept = [];
  for (const s of stones) {
    if (s.out) continue;
    if (s.x - STONE_R > SHEET.backX) continue; // through the house and out the back
    if (delivered && s.id === delivered.id && !s.touched && s.x + STONE_R < SHEET.farHogX) continue; // hogged
    if (s.y < SHEET.top + 2 || s.y > SHEET.bottom - 2) continue;
    kept.push(s);
  }
  return kept;
}

/**
 * Simulate a delivery on a clone of the sheet. Returns the resting stones, the
 * delivered stone's path (for the planner ghost), first contact, and whether the
 * shot removed an opponent stone / stayed in the house — the AI's raw material.
 */
export function simulateShot(stones, ice, team, angle, weight, turn, sweepPlan = 0) {
  const sim = cloneStones(stones);
  const stone = makeStone(team, SHEET.hackX, SHEET.centreY);
  stone.vx = Math.cos(angle) * weight;
  stone.vy = Math.sin(angle) * weight;
  stone.turn = turn;
  stone.spin = turn * 1.6;
  stone.moving = true;
  stone.delivered = true;
  sim.push(stone);
  const before = new Map(sim.map((s) => [s.id, { x: s.x, y: s.y, team: s.team }]));
  const path = [{ x: stone.x, y: stone.y }];
  let firstContact = null;
  let guard = 0;
  while (anyMoving(sim) && guard++ < 120 * 30) {
    const events = stepStones(sim, ice, 1 / 120, sweepPlan, stone.id);
    if (!firstContact && events.length) {
      const other = events[0].a.id === stone.id ? events[0].b : events[0].a;
      firstContact = { id: other.id, team: other.team, x: events[0].x, y: events[0].y };
    }
    if (guard % 9 === 0) path.push({ x: stone.x, y: stone.y });
  }
  path.push({ x: stone.x, y: stone.y });
  const settled = settleStones(sim, stone);
  const removedOpponent = [...before.values()].some((b) =>
    b.team !== team && !settled.some((s) => s.id === [...before.keys()].find((k) => before.get(k) === b)));
  return { stones: settled, stone: settled.find((s) => s.id === stone.id) || null, path, firstContact, removedOpponent, rawStone: stone };
}

/** Heuristic value of a sheet position for `team` — used by the AI and shot grading. */
export function evaluatePosition(stones, team, context = {}) {
  const mine = stones.filter((s) => s.team === team);
  const theirs = stones.filter((s) => s.team !== team);
  const result = scoreEnd(stones);
  let value = 0;
  if (result.team === team) value += 3.2 + result.points * 1.55;
  else if (result.team !== -1) value -= 3.2 + result.points * 1.55;
  // Closest-stone pressure even when nobody is counting yet.
  const myBest = Math.min(...mine.map(distToTee), 999);
  const theirBest = Math.min(...theirs.map(distToTee), 999);
  value += (theirBest - myBest) / 90;
  // Guards in front of the house protect a count; buried stones are gold.
  for (const s of stones) {
    const sign = s.team === team ? 1 : -1;
    const d = distToTee(s);
    if (inHouse(s)) {
      value += sign * Math.max(0, 1.1 - d / 130);
      const guarded = stones.some((g) => g.team === s.team && g.id !== s.id
        && g.x < s.x - 26 && Math.abs(g.y - s.y) < 34 && g.x > SHEET.farHogX - 40);
      if (guarded) value += sign * 0.85;
    } else if (s.x > SHEET.farHogX - 130 && s.x < SHEET.teeX - 40 && Math.abs(s.y - SHEET.centreY) < 95) {
      value += sign * 0.5; // a useful guard
    }
  }
  // With hammer and stones to come, blanking is fine; without, a steal is precious.
  if (context.hammer === team && context.stonesLeft > 2) value += 0.15;
  return value;
}
