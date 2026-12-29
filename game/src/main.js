// Stillwater Sheet — boot, input and the match state machine.
// Aim (line / weight / turn, with a true-physics ghost) → deliver → sweep →
// settle → next stone, eight a side, hammer and score carried across six ends.
// ?shot=cover|takeout|score|planner stages a screenshot scene (see shots.js).
import { SHEET, STONE_R, STONES_PER_END, MATCH_ENDS, TEAMS, WEIGHT, ICE_READS, AI_LEVELS, SAVE_KEY, SHOT_CALLS, STEP } from './config.js';
import { makeStone, makeIce, stepStones, anyMoving, settleStones, scoreEnd, simulateShot, distToTee, inHouse } from './physics.js';
import { chooseAiShot, gradeShot } from './ai.js';
import { createRenderer, layoutButtons } from './render.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
let seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);
function rng() {
  seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const renderer = createRenderer(canvas);
const audio = createAudio();

const saved = (() => {
  try { return JSON.parse(window.localStorage.getItem(SAVE_KEY) || '{}'); } catch { return {}; }
})();
function persist() {
  try {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify({
      best: state.best, difficulty: state.difficulty, muted: state.muted,
    }));
  } catch { /* storage may be off; the match still plays */ }
}

const state = {
  screen: 'title', phase: 'aim', time: 0,
  mode: 'ai', modeLabel: 'Match vs AI skip', difficulty: saved.difficulty ?? 1,
  difficultyName: AI_LEVELS[saved.difficulty ?? 1].name,
  stones: [], ice: makeIce(ICE_READS[1], rng),
  end: 1, endsTotal: MATCH_ENDS, extraEnd: false, endHistory: [],
  score: [0, 0], hammer: 0, thrown: [0, 0], turnTeam: 1, humanTurn: true,
  aim: { angle: 0, weight: WEIGHT.draw, turn: 1, callId: 'draw', targetX: SHEET.teeX, targetY: SHEET.centreY, ghostPath: [], ghostRest: null, contact: null, weightLabel: 'Draw weight' },
  sweep: { trail: [], stamina: 100, active: false, power: 0 },
  deliveredId: -1, deliveryT: 0, aiTimer: 0, aiPlan: null,
  message: 'Welcome to the Stillwater Sheet.', subMessage: '',
  particles: [], floaters: [],
  muted: !!saved.muted, fast: false, zoomHouse: false, paused: false, help: false,
  best: saved.best || 0, practice: null, matchDecided: false, matchNote: '',
  stats: freshStats(), beforeShot: null, shotKind: 'draw',
};
if (state.muted) audio.toggleMute();

function freshStats() {
  return { draws: 0, drawsIn: 0, takeouts: 0, takeoutsLanded: 0, countingStones: 0, closest: 999, sweepCarry: 0 };
}

function announce(msg) { statusEl.textContent = msg; }

function weightLabel(w) {
  if (w < WEIGHT.guard - 12) return 'Guard weight — short of the house';
  if (w < WEIGHT.draw + 14) return 'Draw weight — into the house';
  if (w < WEIGHT.takeout - 36) return 'Hack weight — firm, through the house';
  if (w < WEIGHT.takeout + 30) return 'Take-out weight';
  return 'Peel weight — clear everything';
}

/** Recompute the planner ghost with the same physics the delivery will use. */
let ghostKey = '';
function refreshGhost(force = false) {
  const key = [state.aim.angle.toFixed(4), state.aim.weight, state.aim.turn, state.stones.length, state.turnTeam].join('|');
  if (!force && key === ghostKey) return;
  ghostKey = key;
  const sim = simulateShot(state.stones, state.ice, state.turnTeam, state.aim.angle, state.aim.weight, state.aim.turn);
  state.aim.ghostPath = sim.path;
  state.aim.ghostRest = sim.stone ? { x: sim.stone.x, y: sim.stone.y } : null;
  state.aim.contact = sim.firstContact;
  state.aim.weightLabel = weightLabel(state.aim.weight);
}

function setAimFromTarget() {
  const dx = state.aim.targetX - SHEET.hackX;
  const dy = state.aim.targetY - SHEET.centreY;
  state.aim.angle = Math.atan2(dy, Math.max(dx, 60));
  refreshGhost();
}

function applyCall(callId) {
  const call = SHOT_CALLS.find((c) => c.id === callId);
  if (!call) return;
  state.aim.callId = callId;
  state.shotKind = callId;
  // Aim the preset at the most relevant stone for freeze / take-out calls.
  const opponents = state.stones.filter((s) => s.team !== state.turnTeam && !s.out)
    .sort((a, b) => distToTee(a) - distToTee(b));
  if ((callId === 'takeout' || callId === 'freeze') && opponents.length) {
    const t = opponents[0];
    state.aim.targetX = callId === 'freeze' ? t.x - 36 : t.x;
    state.aim.targetY = t.y - state.aim.turn * 46;
    state.aim.weight = callId === 'freeze'
      ? Math.min(WEIGHT.max, (WEIGHT.freeze + Math.max(0, (t.x - SHEET.teeX)) * 0.12) * Math.sqrt(state.ice.friction / 47))
      : Math.round(WEIGHT.takeout * Math.sqrt(state.ice.friction / 47));
  } else {
    state.aim.targetX = callId === 'guard' ? 905 : SHEET.teeX;
    state.aim.targetY = SHEET.centreY - state.aim.turn * (callId === 'guard' ? 42 : 56);
    state.aim.weight = Math.round(call.weight * Math.sqrt(state.ice.friction / 47));
  }
  setAimFromTarget();
  state.message = `${call.label} called — ${call.hint}. Fine-tune line and weight, then deliver.`;
}

function firstThrower() { return 1 - state.hammer; }

function setupTurn() {
  const total = state.thrown[0] + state.thrown[1];
  state.turnTeam = state.practice ? 0 : (total % 2 === 0 ? firstThrower() : state.hammer);
  state.humanTurn = state.mode === '2p' || state.practice || state.turnTeam === 0;
  state.sweep.trail = [];
  state.sweep.stamina = 100;
  state.deliveredId = -1;
  ghostKey = '';
  if (state.humanTurn) {
    state.phase = 'aim';
    applyCall(state.aim.callId || 'draw');
    const who = state.mode === '2p' ? TEAMS[state.turnTeam].name : 'Your stone';
    state.message = state.practice
      ? `Practice shot ${state.practice.shots + 1} of 10 — draw it to the button.`
      : `${who} — stone ${state.thrown[state.turnTeam] + 1} of 8. ${state.turnTeam === state.hammer && state.thrown[state.turnTeam] === 7 ? 'Hammer stone!' : ''}`;
  } else {
    state.phase = 'ai-aim';
    state.aiTimer = 1.15;
    state.aiPlan = chooseAiShot(state, state.turnTeam, AI_LEVELS[state.difficulty], rng);
    state.aim.angle = state.aiPlan.angle;
    state.aim.weight = state.aiPlan.weight;
    state.aim.turn = state.aiPlan.turn;
    state.aim.targetX = SHEET.hackX + Math.cos(state.aiPlan.angle) * 880;
    state.aim.targetY = SHEET.centreY + Math.sin(state.aiPlan.angle) * 880;
    state.shotKind = state.aiPlan.kind;
    refreshGhost(true);
    state.message = `${TEAMS[state.turnTeam].name} skip calls: “${state.aiPlan.call}”`;
    state.subMessage = 'Watch the line they play — the ghost is their intended path.';
  }
  announce(state.message);
}

function startEnd() {
  state.stones = [];
  state.thrown = [0, 0];
  state.ice = makeIce(ICE_READS[Math.floor(rng() * ICE_READS.length)], rng);
  state.phase = 'aim';
  setupTurn();
  state.subMessage = `End ${state.end}: ${state.ice.name.toLowerCase()} — ${state.ice.note}. ${TEAMS[state.hammer].name} has hammer.`;
}

function startMatch(mode) {
  state.mode = mode;
  state.practice = mode === 'practice' ? { shots: 0, points: 0, best: 999, inHouse: 0 } : null;
  state.modeLabel = mode === 'ai' ? `Match vs AI skip (${state.difficultyName})`
    : mode === '2p' ? 'Two players, one sheet' : 'Practice sheet — 10 shots';
  state.screen = 'play';
  state.score = [0, 0];
  state.end = 1;
  state.extraEnd = false;
  state.endHistory = [];
  state.hammer = rng() < 0.5 ? 0 : 1;
  state.stats = freshStats();
  state.matchDecided = false;
  state.paused = false;
  state.help = false;
  startEnd();
  audio.unlock(); audio.ui();
}

function deliver() {
  const stone = makeStone(state.turnTeam, SHEET.hackX, SHEET.centreY);
  stone.vx = Math.cos(state.aim.angle) * state.aim.weight;
  stone.vy = Math.sin(state.aim.angle) * state.aim.weight;
  stone.turn = state.aim.turn;
  stone.spin = state.aim.turn * 1.5;
  stone.moving = true;
  stone.delivered = true;
  state.beforeShot = state.stones.map((s) => ({ ...s }));
  state.stones.push(stone);
  state.deliveredId = stone.id;
  state.thrown[state.turnTeam] += 1;
  state.phase = 'sliding';
  state.deliveryT = 0;
  state.sweep.trail = [{ x: stone.x, y: stone.y, a: 0.4 }];
  if (state.humanTurn && state.turnTeam === 0) {
    if (state.shotKind === 'draw' || state.shotKind === 'freeze') state.stats.draws += 1;
    if (state.shotKind === 'takeout') state.stats.takeouts += 1;
  }
  state.message = state.humanTurn
    ? 'Away she goes — sweep to carry it, hold off to let it curl.'
    : `${TEAMS[state.turnTeam].name} delivers…`;
  audio.release();
  announce(state.message);
}

function burst(x, y, color, n, speed) {
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2;
    const v = speed * (0.3 + rng() * 0.9);
    state.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 24, r: 1.6 + rng() * 2.6, life: 0.55 + rng() * 0.5, color });
  }
}

function floater(text, x, y, color, size = 21) {
  state.floaters.push({ text, x, y, color, size, life: 1.5 });
}

function settleDelivery() {
  const delivered = state.stones.find((s) => s.id === state.deliveredId);
  const wasHogged = delivered && !delivered.touched && delivered.x + STONE_R < SHEET.farHogX && !delivered.out;
  const beforeIds = new Set(state.stones.map((s) => s.id));
  state.stones = settleStones(state.stones, delivered);
  const removed = [...beforeIds].filter((id) => !state.stones.some((s) => s.id === id));
  const deliveredKept = delivered && state.stones.some((s) => s.id === delivered.id);
  const result = scoreEnd(state.stones);
  // Commentary and stats.
  if (state.practice) {
    state.practice.shots += 1;
    const d = deliveredKept ? distToTee(delivered) : 999;
    const points = deliveredKept ? Math.max(0, Math.min(12, Math.round((SHEET.houseR + STONE_R - d) / 8))) : 0;
    state.practice.points += points;
    state.practice.best = Math.min(state.practice.best, Math.round(d));
    if (deliveredKept && inHouse(delivered)) state.practice.inHouse += 1;
    floater(points ? `+${points}` : 'no score', SHEET.teeX, SHEET.centreY - 130, points ? '#8a5d00' : '#9c1f30', 30);
    state.message = points >= 10 ? 'On the button! That is championship weight.'
      : points >= 6 ? 'Lovely draw — well inside the four-foot.'
        : points > 0 ? 'In the house. Chase the button next.'
          : wasHogged ? 'Hogged — it never crossed the far hog line.' : 'Through the house. Ease the weight off.';
    if (state.practice.shots >= 10) return finishMatch();
    state.thrown[0] = state.practice.shots;
    return setupTurn();
  }
  if (state.humanTurn && state.turnTeam === 0 && deliveredKept) {
    if ((state.shotKind === 'draw' || state.shotKind === 'freeze') && inHouse(delivered)) state.stats.drawsIn += 1;
    if (state.shotKind === 'takeout' && removed.length > 0) state.stats.takeoutsLanded += 1;
    state.stats.closest = Math.min(state.stats.closest, distToTee(delivered));
  }
  const grade = gradeShot(state.beforeShot || [], state.stones, state.turnTeam, state.shotKind);
  const countingText = result.team === -1 ? 'Nobody is counting.'
    : `${TEAMS[result.team].name} is counting ${result.points}.`;
  state.message = wasHogged
    ? `Hogged stone — removed. ${countingText}`
    : `${TEAMS[state.turnTeam].name}: ${grade.label} ${countingText}`;
  floater(grade.label, SHEET.teeX - 60, SHEET.top + 44, grade.gain > 0.25 ? '#1d7a4a' : '#9c1f30', 22);
  announce(state.message);
  const endDone = state.thrown[0] >= STONES_PER_END && state.thrown[1] >= STONES_PER_END;
  if (endDone) return finishEnd(result);
  setupTurn();
}

function finishEnd(result) {
  state.phase = 'end-score';
  state.endHistory.push({ team: result.team, points: result.points });
  if (result.team !== -1) {
    state.score[result.team] += result.points;
    if (result.team === 0) state.stats.countingStones += result.points;
    state.hammer = 1 - result.team; // scoring team gives up hammer
    state.message = `${TEAMS[result.team].name} scores ${result.points} in end ${state.end}!`;
    floater(`+${result.points}`, SHEET.teeX, SHEET.centreY - 140, TEAMS[result.team].handleDark, 40);
    audio.score(result.points);
  } else {
    state.message = `Blank end — nobody counts, ${TEAMS[state.hammer].name} keeps the hammer.`;
    audio.concede();
  }
  const tied = state.score[0] === state.score[1];
  state.matchDecided = state.end >= state.endsTotal && !tied;
  state.subMessage = state.matchDecided
    ? `Match decided ${state.score[0]} — ${state.score[1]}.`
    : state.end >= state.endsTotal && tied
      ? 'All square — an extra end decides it. Hammer stays where it lies.'
      : `Score ${state.score[0]} — ${state.score[1]}. ${TEAMS[state.hammer].name} takes hammer into end ${state.end + 1}.`;
  announce(`${state.message} ${state.subMessage}`);
}

function nextEnd() {
  if (state.matchDecided) return finishMatch();
  if (state.end >= state.endsTotal) state.extraEnd = true;
  state.end += 1;
  startEnd();
}

function finishMatch() {
  state.screen = 'match-over';
  state.phase = 'over';
  if (state.practice) {
    if (state.practice.points > state.best) { state.best = state.practice.points; persist(); }
    state.matchNote = state.practice.points >= 70 ? 'That sheet would trouble a world skip.'
      : state.practice.points >= 45 ? 'Club-championship weight. The button is getting closer.'
        : 'Every skip started somewhere. Read the curl, trust the ghost.';
  } else {
    const winner = state.score[0] > state.score[1] ? 0 : 1;
    state.matchNote = state.mode === '2p'
      ? `${TEAMS[winner].name} takes the sheet — rematch for the argument.`
      : winner === 0 ? 'You out-skipped them. The Stillwater trophy is yours.'
        : 'Their skip read the ice better today. Run it back.';
    if (winner === 0) audio.score(3); else audio.concede();
  }
  announce(state.matchNote);
}

// ---- Input -----------------------------------------------------------------
const pointer = { x: 640, y: 364, down: false, wiggle: 0, lastX: 640, lastY: 364 };
let spaceHeld = false;

function buttonAt(x, y) {
  return layoutButtons(state).find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
}

function handleButton(id) {
  audio.unlock();
  if (id === 'match-ai') startMatch('ai');
  else if (id === 'match-2p') startMatch('2p');
  else if (id === 'practice') startMatch('practice');
  else if (id === 'difficulty') {
    state.difficulty = (state.difficulty + 1) % AI_LEVELS.length;
    state.difficultyName = AI_LEVELS[state.difficulty].name;
    persist(); audio.ui();
  } else if (id === 'help') { state.help = true; audio.ui(); }
  else if (id === 'help-close') { state.help = false; audio.ui(); }
  else if (id === 'rematch') startMatch(state.mode);
  else if (id === 'to-title') { state.screen = 'title'; setupDemo(); audio.ui(); }
  else if (id === 'mute') { state.muted = audio.toggleMute(); persist(); }
  else if (id === 'pause') { state.paused = !state.paused; audio.ui(); }
  else if (id === 'fast') { state.fast = !state.fast; audio.ui(); }
  else if (id === 'zoom') { state.zoomHouse = !state.zoomHouse; audio.ui(); }
  else if (id === 'turn') { state.aim.turn *= -1; applyCall(state.aim.callId); audio.ui(); }
  else if (id === 'deliver') { if (state.phase === 'aim' && state.humanTurn) deliver(); }
  else if (id === 'next-end') nextEnd();
  else if (id.startsWith('call-')) { applyCall(id.slice(5)); audio.ui(); }
}

canvas.addEventListener('pointermove', (event) => {
  const p = renderer.toLogical(event.clientX, event.clientY);
  pointer.wiggle += Math.hypot(p.x - pointer.lastX, p.y - pointer.lastY);
  pointer.lastX = p.x; pointer.lastY = p.y;
  pointer.x = p.x; pointer.y = p.y;
  if (state.screen === 'play' && state.phase === 'aim' && state.humanTurn && !state.paused) {
    if (p.x > SHEET.left && p.x < SHEET.right && p.y > SHEET.top - 30 && p.y < SHEET.bottom + 30) {
      state.aim.targetX = Math.max(SHEET.hackX + 120, Math.min(SHEET.right - 30, p.x));
      state.aim.targetY = Math.max(SHEET.top + 24, Math.min(SHEET.bottom - 24, p.y));
      setAimFromTarget();
    }
  }
});
canvas.addEventListener('pointerdown', (event) => {
  audio.unlock();
  const p = renderer.toLogical(event.clientX, event.clientY);
  pointer.down = true;
  const button = buttonAt(p.x, p.y);
  if (button) { handleButton(button.id); return; }
  if (state.screen === 'play' && state.phase === 'aim' && state.humanTurn && p.y > SHEET.top - 40 && p.y < SHEET.bottom + 40) {
    // Clicking the ice sets the broom and delivers on release of a short press is
    // too easy to do by accident; a click on the sheet only re-aims.
    state.aim.targetX = Math.max(SHEET.hackX + 120, Math.min(SHEET.right - 30, p.x));
    state.aim.targetY = Math.max(SHEET.top + 24, Math.min(SHEET.bottom - 24, p.y));
    setAimFromTarget();
  }
});
window.addEventListener('pointerup', () => { pointer.down = false; });
canvas.addEventListener('wheel', (event) => {
  event.preventDefault();
  if (state.phase !== 'aim' || !state.humanTurn) return;
  state.aim.weight = Math.max(WEIGHT.min, Math.min(WEIGHT.max, state.aim.weight - Math.sign(event.deltaY) * 3));
  refreshGhost();
}, { passive: false });

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (key === ' ') { spaceHeld = true; event.preventDefault(); }
  if (state.screen === 'title') {
    if (key === 'enter' || key === ' ') startMatch('ai');
    return;
  }
  if (state.screen === 'match-over') {
    if (key === 'enter') startMatch(state.mode);
    return;
  }
  if (key === 'p' || key === 'escape') { state.paused = !state.paused; return; }
  if (key === 'm') { state.muted = audio.toggleMute(); persist(); return; }
  if (key === 'f') { state.fast = !state.fast; return; }
  if (key === 'z') { state.zoomHouse = !state.zoomHouse; return; }
  if (state.paused || state.help) return;
  if (state.phase === 'end-score' && (key === 'enter' || key === ' ')) { nextEnd(); return; }
  if (state.phase !== 'aim' || !state.humanTurn) return;
  if (key === 'enter') deliver();
  else if (key === 'a' || key === 'arrowleft') { state.aim.turn = -1; applyCall(state.aim.callId); }
  else if (key === 'd' || key === 'arrowright') { state.aim.turn = 1; applyCall(state.aim.callId); }
  else if (key === 'w' || key === 'arrowup') { state.aim.weight = Math.min(WEIGHT.max, state.aim.weight + 3); refreshGhost(); }
  else if (key === 's' || key === 'arrowdown') { state.aim.weight = Math.max(WEIGHT.min, state.aim.weight - 3); refreshGhost(); }
  else if (['1', '2', '3', '4'].includes(key)) applyCall(SHOT_CALLS[Number(key) - 1].id);
});
window.addEventListener('keyup', (event) => {
  if (event.key === ' ') {
    // Space delivers from the aim, then becomes the sweep hold while sliding.
    if (state.screen === 'play' && state.phase === 'aim' && state.humanTurn && !state.paused) deliver();
    spaceHeld = false;
  }
});

// ---- Demo sheet behind the title -------------------------------------------
function setupDemo() {
  state.screen = 'title';
  state.phase = 'aim';
  state.end = 4; state.score = [4, 3]; state.hammer = 0;
  state.thrown = [5, 5]; state.turnTeam = 0; state.humanTurn = true;
  state.endHistory = [{ team: 0, points: 2 }, { team: 1, points: 3 }, { team: 0, points: 2 }];
  state.ice = makeIce(ICE_READS[1], rng);
  state.stones = [
    stoneAt(0, SHEET.teeX - 18, SHEET.centreY - 14), stoneAt(1, SHEET.teeX + 34, SHEET.centreY + 26),
    stoneAt(0, SHEET.teeX - 58, SHEET.centreY + 44), stoneAt(1, 905, SHEET.centreY - 30),
    stoneAt(0, 880, SHEET.centreY + 52), stoneAt(1, SHEET.teeX - 96, SHEET.centreY - 58),
  ];
  state.sweep.trail = trailPoints(560, SHEET.centreY + 66, 880, SHEET.centreY + 52);
  state.message = 'Welcome to the Stillwater Sheet.';
}
function stoneAt(team, x, y) {
  const s = makeStone(team, x, y);
  s.delivered = true;
  return s;
}
function trailPoints(x0, y0, x1, y1) {
  const pts = [];
  for (let i = 0; i <= 26; i++) {
    const t = i / 26;
    pts.push({ x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t + Math.sin(t * 9) * 7, a: 0.25 + t * 0.75 });
  }
  return pts;
}

// ---- Main loop ---------------------------------------------------------------
let last = performance.now();
let accumulator = 0;
let sweepStrokeTimer = 0;

function step(dt) {
  state.time += dt;
  // Particles and floaters.
  for (const p of state.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 130 * dt; p.life -= dt * 1.6; }
  state.particles = state.particles.filter((p) => p.life > 0);
  for (const f of state.floaters) { f.y -= 26 * dt; f.life -= dt * 0.75; }
  state.floaters = state.floaters.filter((f) => f.life > 0);
  if (state.screen !== 'play' || state.paused || state.help) return;

  if (state.phase === 'ai-aim') {
    state.aiTimer -= dt;
    if (state.aiTimer <= 0) deliver();
    return;
  }
  if (state.phase !== 'sliding') { audio.setSlide(0, false); return; }

  state.deliveryT = Math.min(1, state.deliveryT + dt * 2.4);
  const delivered = state.stones.find((s) => s.id === state.deliveredId);
  // Sweeping: a human holds and wiggles; the AI sweeps its draws home.
  let sweepPower = 0;
  if (delivered && delivered.moving) {
    if (state.humanTurn) {
      const holding = pointer.down || spaceHeld;
      const wiggleRate = Math.min(1, pointer.wiggle / 260);
      if (holding && state.sweep.stamina > 0) {
        sweepPower = Math.min(1, 0.45 + wiggleRate * 0.75);
        state.sweep.stamina = Math.max(0, state.sweep.stamina - 24 * dt * sweepPower);
        state.stats.sweepCarry += sweepPower * dt * 9;
      } else {
        state.sweep.stamina = Math.min(100, state.sweep.stamina + 13 * dt);
      }
    } else if (delivered.x < SHEET.teeX - 30 && ['draw', 'guard', 'freeze'].includes(state.shotKind)) {
      sweepPower = 0.55 + Math.sin(state.time * 9) * 0.2;
    }
  }
  pointer.wiggle *= Math.pow(0.02, dt);
  state.sweep.active = sweepPower > 0.05;
  state.sweep.power = sweepPower;
  if (state.sweep.active && delivered) {
    const speed = Math.hypot(delivered.vx, delivered.vy);
    if (speed > 20) {
      const ux = delivered.vx / speed, uy = delivered.vy / speed;
      state.sweep.trail.push({ x: delivered.x + ux * 30, y: delivered.y + uy * 30, a: 0.35 + sweepPower * 0.65 });
      if (state.sweep.trail.length > 90) state.sweep.trail.shift();
    }
    sweepStrokeTimer -= dt;
    if (sweepStrokeTimer <= 0) { audio.sweepStroke(); sweepStrokeTimer = 0.22; }
  }
  for (const p of state.sweep.trail) p.a = Math.max(0.12, p.a - dt * 0.05);

  const events = stepStones(state.stones, state.ice, dt, sweepPower, state.deliveredId);
  for (const e of events) {
    audio.clack(e.speed);
    burst(e.x, e.y, '#ffffff', Math.min(16, 4 + e.speed / 22), 60 + e.speed * 0.35);
    if (e.speed > 190) floater('CLACK!', e.x, e.y - 34, '#14509a', 20);
  }
  const fastest = Math.max(0, ...state.stones.map((s) => Math.hypot(s.vx, s.vy)));
  audio.setSlide(fastest, state.sweep.active);
  if (!anyMoving(state.stones)) {
    audio.setSlide(0, false);
    settleDelivery();
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  const elapsed = Math.min((now - last) / 1000, 0.1) * (state.fast ? 2 : 1);
  last = now;
  accumulator += elapsed;
  while (accumulator >= STEP) {
    step(STEP);
    accumulator -= STEP;
  }
  renderer.draw(state);
}

// Test / screenshot hooks: the real state and entry points, nothing staged.
window.__stillwater = { state, startMatch, deliver, applyCall, setupDemo, nextEnd };

const shot = params.get('shot');
if (shot) {
  stageShot(shot, { state, stoneAt, trailPoints, refreshGhost, rng });
  let painted = 0;
  const paint = () => {
    renderer.draw(state);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  };
  requestAnimationFrame(paint);
} else {
  setupDemo();
  announce('Stillwater Sheet. Press Enter or click Match vs AI skip to play.');
  requestAnimationFrame(frame);
}
