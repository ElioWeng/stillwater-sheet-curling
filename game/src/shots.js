// Screenshot scenes behind ?shot=cover|takeout|score|planner. Each stages a real
// match position through the game's own state — sheet from above, house, stones
// of both teams, a brush trail, and end / hammer / score on the scoreboard —
// then main.js paints it twice and sets window.__shotReady.
import { SHEET, WEIGHT } from './config.js';

function base(api, { end, score, hammer, thrown, history }) {
  const { state } = api;
  state.screen = 'play';
  state.mode = 'ai';
  state.modeLabel = 'Match vs AI skip (Provincial)';
  state.end = end;
  state.score = score;
  state.hammer = hammer;
  state.thrown = thrown;
  state.endHistory = history;
  state.practice = null;
  state.paused = false;
  state.help = false;
  state.zoomHouse = false;
  state.time = 12.4;
  return state;
}

export function stageShot(name, api) {
  const { stoneAt, trailPoints, refreshGhost } = api;
  if (name === 'takeout') {
    const state = base(api, {
      end: 5, score: [4, 5], hammer: 1, thrown: [7, 6],
      history: [{ team: 0, points: 2 }, { team: 1, points: 3 }, { team: 0, points: 2 }, { team: 1, points: 2 }],
    });
    state.phase = 'sliding';
    state.turnTeam = 0; state.humanTurn = true;
    const striker = stoneAt(0, SHEET.teeX - 44, SHEET.centreY - 20);
    striker.vx = 210; striker.vy = 26; striker.moving = true; striker.turn = 1;
    state.stones = [
      stoneAt(1, SHEET.teeX - 12, SHEET.centreY - 16), // the stone being removed
      stoneAt(1, SHEET.teeX + 38, SHEET.centreY + 34),
      stoneAt(0, SHEET.teeX + 6, SHEET.centreY + 58),
      stoneAt(0, 892, SHEET.centreY - 64),
      stoneAt(1, SHEET.teeX - 78, SHEET.centreY + 52),
      striker,
    ];
    state.deliveredId = striker.id;
    state.sweep.trail = trailPoints(430, SHEET.centreY - 96, SHEET.teeX - 80, SHEET.centreY - 26);
    state.sweep.active = true; state.sweep.stamina = 62;
    state.message = 'Take-out weight — nose hit, stay in play!';
    state.floaters = [{ text: 'CLACK!', x: SHEET.teeX - 40, y: SHEET.centreY - 128, color: '#14509a', size: 30, life: 1.4 }];
    state.particles = Array.from({ length: 18 }, (_, i) => ({
      x: SHEET.teeX - 28 + Math.cos(i * 2.4) * (12 + i * 1.7),
      y: SHEET.centreY - 18 + Math.sin(i * 2.4) * (9 + i * 1.2),
      vx: 0, vy: 0, r: 2.4, life: 0.9, color: '#ffffff',
    }));
    return;
  }
  if (name === 'score') {
    const state = base(api, {
      end: 4, score: [6, 3], hammer: 1, thrown: [8, 8],
      history: [{ team: 0, points: 2 }, { team: 1, points: 3 }, { team: 0, points: 2 }, { team: 0, points: 2 }],
    });
    state.phase = 'end-score';
    state.turnTeam = 0; state.humanTurn = true;
    state.stones = [
      stoneAt(0, SHEET.teeX - 14, SHEET.centreY - 10),
      stoneAt(0, SHEET.teeX + 30, SHEET.centreY + 30),
      stoneAt(1, SHEET.teeX + 52, SHEET.centreY - 40),
      stoneAt(1, SHEET.teeX - 64, SHEET.centreY + 48),
      stoneAt(0, 898, SHEET.centreY - 38),
      stoneAt(1, 872, SHEET.centreY + 66),
      stoneAt(0, SHEET.teeX - 88, SHEET.centreY - 66),
      stoneAt(1, SHEET.teeX + 84, SHEET.centreY + 18),
    ];
    state.deliveredId = -1;
    state.sweep.trail = trailPoints(520, SHEET.centreY - 84, 930, SHEET.centreY - 30);
    state.message = 'AMBER scores 2 in end 4!';
    state.subMessage = 'Score 6 — 3. CRIMSON takes hammer into end 5.';
    state.matchDecided = false;
    state.floaters = [{ text: '+2', x: SHEET.teeX, y: SHEET.centreY - 140, color: '#b97a10', size: 42, life: 1.5 }];
    return;
  }
  if (name === 'planner') {
    const state = base(api, {
      end: 6, score: [5, 5], hammer: 0, thrown: [7, 8],
      history: [{ team: 0, points: 2 }, { team: 1, points: 3 }, { team: 0, points: 2 }, { team: 1, points: 2 }, { team: 0, points: 1 }],
    });
    state.phase = 'aim';
    state.turnTeam = 0; state.humanTurn = true;
    state.stones = [
      stoneAt(1, SHEET.teeX - 8, SHEET.centreY + 18),
      stoneAt(1, 902, SHEET.centreY - 6), // centre guard to curl around
      stoneAt(0, SHEET.teeX + 44, SHEET.centreY - 36),
      stoneAt(0, 876, SHEET.centreY + 74),
      stoneAt(1, SHEET.teeX - 70, SHEET.centreY + 62),
    ];
    state.deliveredId = -1;
    state.sweep.trail = trailPoints(500, SHEET.centreY + 92, 860, SHEET.centreY + 70);
    state.aim.callId = 'draw';
    state.aim.turn = 1;
    state.aim.weight = WEIGHT.draw - 2;
    state.aim.targetX = SHEET.teeX - 20;
    state.aim.targetY = SHEET.centreY - 84;
    state.aim.angle = Math.atan2(state.aim.targetY - SHEET.centreY, state.aim.targetX - SHEET.hackX);
    refreshGhost(true);
    state.message = 'Hammer stone, match tied — draw around the guard to the button.';
    return;
  }
  // Cover: mid-delivery, sweepers on it, the end taking shape in the house.
  const state = base(api, {
    end: 4, score: [4, 3], hammer: 0, thrown: [6, 6],
    history: [{ team: 0, points: 2 }, { team: 1, points: 3 }, { team: 0, points: 2 }],
  });
  state.phase = 'sliding';
  state.turnTeam = 0; state.humanTurn = true;
  const delivered = stoneAt(0, 736, SHEET.centreY - 52);
  delivered.vx = 168; delivered.vy = 14; delivered.moving = true; delivered.turn = 1;
  state.stones = [
    stoneAt(1, SHEET.teeX - 16, SHEET.centreY + 12),
    stoneAt(0, SHEET.teeX + 36, SHEET.centreY - 34),
    stoneAt(0, 902, SHEET.centreY - 40),
    stoneAt(1, 878, SHEET.centreY + 58),
    stoneAt(1, SHEET.teeX - 72, SHEET.centreY - 62),
    stoneAt(0, SHEET.teeX - 52, SHEET.centreY + 66),
    delivered,
  ];
  state.deliveredId = delivered.id;
  state.sweep.trail = trailPoints(280, SHEET.centreY - 112, 764, SHEET.centreY - 50);
  state.sweep.active = true; state.sweep.stamina = 74;
  state.message = 'Amber draws around the guard — sweepers on it, bending to the button.';
}
