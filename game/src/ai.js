// The opposing skip. It reads the end the way a skip does — who is counting, who
// holds hammer, how many stones are left, what the match score demands — then
// simulates a spread of candidate deliveries on the real physics and plays the
// one whose resting position it likes best. Difficulty is execution error and
// how wide a spread it searches, never a different set of rules.
import { SHEET, WEIGHT } from './config.js';
import { simulateShot, evaluatePosition, scoreEnd, distToTee, inHouse } from './physics.js';

function angleTo(x, y) {
  return Math.atan2(y - SHEET.centreY, x - SHEET.hackX);
}

/** Candidate targets: button draws, guards, freezes, take-outs, peels and raises. */
function candidateShots(state, team) {
  const shots = [];
  const theirs = state.stones.filter((s) => s.team !== team && !s.out);
  const mine = state.stones.filter((s) => s.team === team && !s.out);
  const result = scoreEnd(state.stones);
  const lastStone = state.thrown[team] === 7;
  // Draws to the button and to either side of it (the wide line the curl brings back).
  for (const dy of [-46, -24, 0, 24, 46]) {
    for (const turn of [-1, 1]) {
      shots.push({ kind: 'draw', angle: angleTo(SHEET.teeX, SHEET.centreY + dy - turn * 56), weight: WEIGHT.draw + (Math.abs(dy) > 30 ? 4 : 0), turn });
    }
  }
  // Guards: centre and corner, protecting whatever is counting.
  for (const gy of [-58, -30, 0, 30, 58]) {
    for (const turn of [-1, 1]) {
      shots.push({ kind: 'guard', angle: angleTo(905, SHEET.centreY + gy - turn * 42), weight: WEIGHT.guard, turn });
    }
  }
  // Against every opponent stone that matters: hit it, freeze to it, or raise ours onto it.
  const threats = theirs.filter((s) => inHouse(s) || (s.x > SHEET.farHogX - 60 && Math.abs(s.y - SHEET.centreY) < 110))
    .sort((a, b) => distToTee(a) - distToTee(b)).slice(0, 5);
  for (const t of threats) {
    for (const turn of [-1, 1]) {
      shots.push({ kind: 'takeout', angle: angleTo(t.x, t.y - turn * 46), weight: WEIGHT.takeout, turn });
      shots.push({ kind: 'hit-and-roll', angle: angleTo(t.x + 6, t.y + (t.y > SHEET.centreY ? -13 : 13) - turn * 30), weight: WEIGHT.takeout - 34, turn });
      shots.push({ kind: 'freeze', angle: angleTo(t.x - 34, t.y - turn * 46), weight: WEIGHT.freeze, turn });
      shots.push({ kind: 'peel', angle: angleTo(t.x, t.y - turn * 38), weight: WEIGHT.takeout + 42, turn });
    }
  }
  // Raise one of ours that sits in front of the house into it.
  for (const m of mine.filter((s) => s.x > SHEET.farHogX - 90 && s.x < SHEET.teeX - 50)) {
    for (const turn of [-1, 1]) {
      shots.push({ kind: 'raise', angle: angleTo(m.x, m.y - turn * 40), weight: WEIGHT.takeout - 58, turn });
    }
  }
  // Blank-the-end peel when holding hammer late and nothing is counting for us.
  if (state.hammer === team && result.team !== team && !lastStone) {
    shots.push({ kind: 'blank', angle: angleTo(SHEET.teeX, SHEET.centreY), weight: WEIGHT.takeout + 55, turn: 1 });
  }
  return shots;
}

/**
 * Choose a delivery for `team`. Returns {angle, weight, turn, kind, call} where
 * call is the skip's shout shown on screen ("Take-out! Nose hit, stay in play.").
 */
export function chooseAiShot(state, team, level, rng) {
  const candidates = candidateShots(state, team);
  const stonesLeft = 8 - state.thrown[team];
  const scoreDiff = state.score[team] - state.score[1 - team];
  const lateMatch = state.end >= state.endsTotal - 1;
  let best = null;
  let bestValue = -Infinity;
  // Search the spread, jittering each candidate a little so the same position
  // does not always produce the identical stone.
  const tries = Math.min(level.candidates, candidates.length * 6);
  for (let i = 0; i < tries; i++) {
    const base = candidates[i % candidates.length];
    const angle = base.angle + (rng() - 0.5) * 0.006;
    const weight = base.weight * Math.sqrt(state.ice.friction / 47) + (rng() - 0.5) * 14;
    const sim = simulateShot(state.stones, state.ice, team, angle, weight, base.turn);
    let value = evaluatePosition(sim.stones, team, { hammer: state.hammer, stonesLeft });
    // Match context: chasing a game late, value a big end; protecting a lead, value safety.
    const result = scoreEnd(sim.stones);
    if (lateMatch && scoreDiff < 0 && result.team === team) value += result.points * 0.5;
    if (lateMatch && scoreDiff > 0 && result.team !== -1 && result.team !== team) value -= result.points * 0.4;
    if (base.kind === 'guard' && stonesLeft > 4) value += 0.25; // early guards build the end
    if (base.kind === 'takeout' && sim.removedOpponent) value += 0.4;
    if (!sim.stone) value -= 1.6; // hogged or through the back: a wasted stone
    value += rng() * 0.12;
    if (value > bestValue) { bestValue = value; best = { ...base, angle, weight }; }
  }
  // Execution: even a world skip misses sometimes.
  const blunder = rng() < level.blunder;
  const angle = best.angle + gauss(rng) * level.aimError * (blunder ? 3.2 : 1);
  const weight = best.weight + gauss(rng) * level.weightError * (blunder ? 2.6 : 1);
  return { angle, weight, turn: best.turn, kind: best.kind, call: callFor(best.kind, state, team) };
}

function gauss(rng) {
  return (rng() + rng() + rng() - 1.5) / 1.5;
}

function callFor(kind, state, team) {
  const result = scoreEnd(state.stones);
  switch (kind) {
    case 'draw': return result.team === team ? 'Draw behind the guard — bury it.' : 'Draw to the button. Full weight.';
    case 'guard': return 'Guard up. Protect the house.';
    case 'freeze': return 'Freeze to their stone. Dead weight.';
    case 'takeout': return 'Take-out! Nose hit, stay in play.';
    case 'hit-and-roll': return 'Hit and roll behind cover.';
    case 'peel': return 'Peel the guard. Clear the front.';
    case 'raise': return 'Raise ours into the house.';
    case 'blank': return 'Blank it — keep the hammer.';
    default: return 'Play the called shot.';
  }
}

/** Grade a delivered stone for the match stats and the skip's running commentary. */
export function gradeShot(before, after, team, kind) {
  const gain = evaluatePosition(after, team, {}) - evaluatePosition(before, team, {});
  if (gain > 2.2) return { label: 'Perfect stone!', gain };
  if (gain > 1.1) return { label: 'Lovely weight.', gain };
  if (gain > 0.25) return { label: 'Useful stone.', gain };
  if (gain > -0.4) return { label: 'It counts for something.', gain };
  if (gain > -1.4) return { label: 'Heavy… that one got away.', gain };
  return { label: 'That helps them more than us.', gain };
}
