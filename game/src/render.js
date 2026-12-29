// Drawing only: match state in, pixels out. A night rink seen from above —
// pebbled ice, painted house, granite stones with coloured handles, the glossy
// trail a sweeping brush leaves, and a scoreboard that always shows the end,
// the hammer and the score. The 1280x720 field scales to the window.
import { FIELD, SHEET, STONE_R, TEAMS, PALETTE, FONT, DISPLAY_FONT, SHOT_CALLS, WEIGHT } from './config.js';
import { scoreEnd, distToTee, inHouse } from './physics.js';

function hash(n) { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); }

/** Clickable regions for the current state; main.js hit-tests mouse against these. */
export function layoutButtons(state) {
  const buttons = [];
  if (state.screen === 'title') {
    const items = ['match-ai', 'match-2p', 'practice', 'difficulty', 'help'];
    items.forEach((id, i) => buttons.push({ id, x: 470, y: 356 + i * 56, w: 340, h: 46 }));
    return buttons;
  }
  if (state.screen === 'match-over') {
    buttons.push({ id: 'rematch', x: 470, y: 566, w: 340, h: 50 });
    buttons.push({ id: 'to-title', x: 470, y: 626, w: 340, h: 42 });
    return buttons;
  }
  if (state.help) {
    buttons.push({ id: 'help-close', x: 540, y: 612, w: 200, h: 44 });
    return buttons;
  }
  if (state.phase === 'aim' && state.humanTurn) {
    SHOT_CALLS.forEach((call, i) => buttons.push({ id: `call-${call.id}`, x: 56 + i * 132, y: 640, w: 122, h: 52 }));
    buttons.push({ id: 'turn', x: 590, y: 640, w: 118, h: 52 });
    buttons.push({ id: 'deliver', x: 1010, y: 632, w: 214, h: 60 });
  }
  buttons.push({ id: 'zoom', x: 1096, y: 588, w: 128, h: 34 });
  buttons.push({ id: 'fast', x: 952, y: 588, w: 128, h: 34 });
  buttons.push({ id: 'mute', x: 56, y: 588, w: 104, h: 34 });
  buttons.push({ id: 'pause', x: 172, y: 588, w: 104, h: 34 });
  if (state.phase === 'end-score') buttons.push({ id: 'next-end', x: 1010, y: 632, w: 214, h: 60 });
  return buttons;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  let iceCanvas = null;

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(window.innerWidth * ratio);
    canvas.height = Math.round(window.innerHeight * ratio);
    view.scale = Math.min(canvas.width / FIELD.width, canvas.height / FIELD.height);
    view.x = (canvas.width - FIELD.width * view.scale) / 2;
    view.y = (canvas.height - FIELD.height * view.scale) / 2;
  }
  resize();
  window.addEventListener('resize', resize);

  function toLogical(clientX, clientY) {
    const ratio = window.devicePixelRatio || 1;
    return {
      x: (clientX * ratio - view.x) / view.scale,
      y: (clientY * ratio - view.y) / view.scale,
    };
  }

  function text(value, x, y, size, color, align = 'left', font = FONT, weight = 600) {
    ctx.font = `${weight} ${size}px ${font}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(value, x, y);
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // Pre-rendered pebbled ice with lane shading; rebuilt only when the ice read changes.
  function buildIce(state) {
    iceCanvas = document.createElement('canvas');
    iceCanvas.width = FIELD.width; iceCanvas.height = FIELD.height;
    const c = iceCanvas.getContext('2d');
    const grad = c.createLinearGradient(SHEET.left, SHEET.top, SHEET.right, SHEET.bottom);
    grad.addColorStop(0, '#e8f3fa'); grad.addColorStop(0.55, PALETTE.ice); grad.addColorStop(1, '#cfe4f2');
    c.fillStyle = grad;
    c.fillRect(SHEET.left, SHEET.top, SHEET.right - SHEET.left, SHEET.bottom - SHEET.top);
    // Keener / heavier lanes, a whisper of tint so a skip can read them.
    const third = (SHEET.bottom - SHEET.top) / 3;
    state.ice.lanes.forEach((lane, i) => {
      if (Math.abs(lane - 1) < 0.015) return;
      c.fillStyle = lane < 1 ? 'rgba(90,160,220,0.10)' : 'rgba(240,190,90,0.10)';
      c.fillRect(SHEET.left, SHEET.top + i * third, SHEET.right - SHEET.left, third);
    });
    // Pebble: thousands of frozen droplets catching the light.
    for (let i = 0; i < 5200; i++) {
      const x = SHEET.left + hash(i * 3 + 1) * (SHEET.right - SHEET.left);
      const y = SHEET.top + hash(i * 3 + 2) * (SHEET.bottom - SHEET.top);
      c.fillStyle = hash(i) > 0.5 ? 'rgba(255,255,255,0.5)' : 'rgba(140,175,205,0.35)';
      c.fillRect(x, y, 1.6, 1.6);
    }
    // Skate scratches along the sheet.
    c.strokeStyle = 'rgba(255,255,255,0.35)';
    c.lineWidth = 1;
    for (let i = 0; i < 130; i++) {
      const y = SHEET.top + hash(i * 7 + 4) * (SHEET.bottom - SHEET.top);
      const x = SHEET.left + hash(i * 7 + 5) * 900;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + 40 + hash(i) * 130, y + (hash(i * 3) - 0.5) * 7); c.stroke();
    }
    iceCanvas.iceName = state.ice.name + state.ice.lanes.join(',');
  }

  function drawSheet(state) {
    if (!iceCanvas || iceCanvas.iceName !== state.ice.name + state.ice.lanes.join(',')) buildIce(state);
    // Rink boards and the dark beyond them.
    const bg = ctx.createLinearGradient(0, 0, 0, FIELD.height);
    bg.addColorStop(0, PALETTE.night2); bg.addColorStop(1, PALETTE.night);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.fillStyle = PALETTE.board;
    roundRect(SHEET.left - 16, SHEET.top - 16, SHEET.right - SHEET.left + 32, SHEET.bottom - SHEET.top + 32, 18);
    ctx.fill();
    ctx.strokeStyle = PALETTE.boardEdge; ctx.lineWidth = 2; ctx.stroke();
    ctx.drawImage(iceCanvas, 0, 0);
    // Board advertisements, the rink's own character.
    text('S T I L L W A T E R', 300, SHEET.top - 8, 13, 'rgba(190,220,245,0.75)', 'center', DISPLAY_FONT, 700);
    text('SECOND WINTER CHAMPIONSHIP', 900, SHEET.top - 8, 13, 'rgba(190,220,245,0.75)', 'center', DISPLAY_FONT, 700);
    text('SWEEP HARD · PLAY THE WIDE LINE', 640, SHEET.bottom + 9, 12, 'rgba(190,220,245,0.6)', 'center', DISPLAY_FONT, 700);
    // Free-guard zone shading between far hog line and house.
    ctx.fillStyle = 'rgba(245,192,78,0.07)';
    ctx.fillRect(SHEET.farHogX, SHEET.top, SHEET.teeX - SHEET.houseR - SHEET.farHogX, SHEET.bottom - SHEET.top);
    // Lines.
    const line = (x, color, width, dash = []) => {
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash);
      ctx.beginPath(); ctx.moveTo(x, SHEET.top + 4); ctx.lineTo(x, SHEET.bottom - 4); ctx.stroke();
      ctx.setLineDash([]);
    };
    ctx.strokeStyle = 'rgba(90,130,170,0.55)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(SHEET.left + 6, SHEET.centreY); ctx.lineTo(SHEET.right - 6, SHEET.centreY); ctx.stroke();
    line(SHEET.nearHogX, 'rgba(198,47,69,0.75)', 7);
    line(SHEET.farHogX, 'rgba(198,47,69,0.75)', 7);
    line(SHEET.teeX, 'rgba(90,130,170,0.7)', 2);
    line(SHEET.backX, 'rgba(90,130,170,0.7)', 3);
    text('HOG', SHEET.farHogX, SHEET.top + 18, 13, 'rgba(160,40,60,0.85)', 'center', DISPLAY_FONT, 800);
    text('TEE', SHEET.teeX, SHEET.top + 18, 13, 'rgba(60,100,140,0.9)', 'center', DISPLAY_FONT, 800);
    text('BACK LINE', SHEET.backX, SHEET.bottom - 16, 11, 'rgba(60,100,140,0.8)', 'center', DISPLAY_FONT, 700);
    text('FREE-GUARD ZONE', (SHEET.farHogX + SHEET.teeX - SHEET.houseR) / 2, SHEET.bottom - 16, 11, 'rgba(150,110,30,0.85)', 'center', DISPLAY_FONT, 700);
    // The house: 12, 8, 4 foot rings and the button.
    const ring = (r, color) => {
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(SHEET.teeX, SHEET.centreY, r, 0, Math.PI * 2); ctx.fill();
    };
    ring(SHEET.houseR, PALETTE.ringOuter);
    ring(SHEET.ring8, PALETTE.ringMid);
    ring(SHEET.ring4, PALETTE.ringInner);
    ring(SHEET.buttonR, PALETTE.button);
    ctx.strokeStyle = 'rgba(20,50,90,0.5)'; ctx.lineWidth = 1.5;
    [SHEET.houseR, SHEET.ring8, SHEET.ring4].forEach((r) => {
      ctx.beginPath(); ctx.arc(SHEET.teeX, SHEET.centreY, r, 0, Math.PI * 2); ctx.stroke();
    });
    // The hack.
    ctx.fillStyle = '#33506e';
    roundRect(SHEET.hackX - 26, SHEET.centreY - 22, 12, 44, 4); ctx.fill();
    ctx.fillStyle = '#22394f';
    roundRect(SHEET.hackX - 26, SHEET.centreY - 22, 12, 13, 4); ctx.fill();
    roundRect(SHEET.hackX - 26, SHEET.centreY + 9, 12, 13, 4); ctx.fill();
    text('HACK', SHEET.hackX - 20, SHEET.top + 18, 12, 'rgba(60,100,140,0.85)', 'center', DISPLAY_FONT, 700);
    // Lantern glow at the corners of the rink.
    for (const [x, y] of [[70, 138], [1210, 138], [70, 590], [1210, 590]]) {
      const glow = ctx.createRadialGradient(x, y, 2, x, y, 90);
      glow.addColorStop(0, 'rgba(255,196,96,0.5)'); glow.addColorStop(1, 'rgba(255,196,96,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(x, y, 90, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffd98a';
      ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawBrushTrail(state) {
    const trail = state.sweep.trail;
    if (trail.length < 2) return;
    for (let i = 1; i < trail.length; i++) {
      const a = trail[i - 1], b = trail[i];
      ctx.strokeStyle = `rgba(255,255,255,${0.62 * b.a})`;
      ctx.lineWidth = 21 * b.a + 4;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      ctx.strokeStyle = `rgba(110,180,240,${0.5 * b.a})`;
      ctx.lineWidth = 9 * b.a + 1;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    // Brush strokes across the trail: the bristle marks.
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = 1.4;
    for (let i = 2; i < trail.length; i += 2) {
      const p = trail[i];
      ctx.beginPath();
      ctx.moveTo(p.x - 8, p.y - 9 * p.a); ctx.lineTo(p.x + 8, p.y + 9 * p.a);
      ctx.stroke();
    }
  }

  function drawStone(s, state, scale = 1, ox = 0, oy = 0) {
    const team = TEAMS[s.team];
    const x = ox + s.x * scale, y = oy + s.y * scale, r = STONE_R * scale;
    ctx.fillStyle = 'rgba(20,45,75,0.35)';
    ctx.beginPath(); ctx.ellipse(x + 3 * scale, y + 5 * scale, r * 1.02, r * 0.9, 0, 0, Math.PI * 2); ctx.fill();
    const body = ctx.createRadialGradient(x - r * 0.4, y - r * 0.45, r * 0.15, x, y, r);
    body.addColorStop(0, '#c3cedb'); body.addColorStop(0.55, PALETTE.granite); body.addColorStop(1, PALETTE.graniteDark);
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(30,45,65,0.65)'; ctx.lineWidth = 1.4 * scale; ctx.stroke();
    // Running band and granite speckle.
    ctx.strokeStyle = 'rgba(240,248,255,0.75)'; ctx.lineWidth = 2.2 * scale;
    ctx.beginPath(); ctx.arc(x, y, r * 0.86, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(40,55,75,0.5)';
    for (let i = 0; i < 7; i++) {
      const a = hash(s.id * 13 + i) * Math.PI * 2;
      const d = r * (0.35 + hash(s.id * 29 + i) * 0.5);
      ctx.fillRect(x + Math.cos(a) * d, y + Math.sin(a) * d, 1.6 * scale, 1.6 * scale);
    }
    // Coloured handle: a strap across the top with a grip, turning with the stone.
    ctx.save();
    ctx.translate(x, y); ctx.rotate(s.angle);
    ctx.fillStyle = team.handleDark;
    roundRect(-r * 0.78, -r * 0.3, r * 1.56, r * 0.6, r * 0.3); ctx.fill();
    ctx.fillStyle = team.handle;
    roundRect(-r * 0.78, -r * 0.3, r * 1.56, r * 0.42, r * 0.21); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath(); ctx.arc(r * 0.55, 0, r * 0.17, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = team.handleDark;
    ctx.beginPath(); ctx.arc(0, 0, r * 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    if (state && s.id === state.deliveredId && (state.phase === 'sliding' || state.phase === 'delivering')) {
      ctx.strokeStyle = team.glow; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x, y, r + 5 + Math.sin(state.time * 7) * 1.6, 0, Math.PI * 2); ctx.stroke();
    }
  }

  function drawSweepers(state) {
    const stone = state.stones.find((s) => s.id === state.deliveredId);
    if (!stone || state.phase !== 'sliding') return;
    const speed = Math.hypot(stone.vx, stone.vy);
    if (speed < 8) return;
    const ux = stone.vx / speed, uy = stone.vy / speed;
    const wiggle = Math.sin(state.time * 26) * (state.sweep.active ? 13 : 4);
    for (const side of [-1, 1]) {
      const bx = stone.x + ux * 27 - uy * (side * 15 + wiggle * side);
      const by = stone.y + uy * 27 + ux * (side * 15 + wiggle * side);
      // Brush head scrubbing the ice just ahead of the stone.
      ctx.save();
      ctx.translate(bx, by); ctx.rotate(Math.atan2(uy, ux) + Math.PI / 2);
      ctx.fillStyle = '#2b5a8f';
      roundRect(-17, -5, 34, 10, 3); ctx.fill();
      ctx.fillStyle = '#e8f2fa';
      for (let i = -14; i <= 14; i += 4) ctx.fillRect(i, 5, 2, 6);
      ctx.restore();
      // Sweeper: cap, shoulders, arms to the brush, sliding feet.
      const px = bx - ux * 24 - uy * side * 10, py = by - uy * 24 + ux * side * 10;
      ctx.strokeStyle = 'rgba(25,45,70,0.9)'; ctx.lineWidth = 5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(bx, by); ctx.stroke();
      ctx.fillStyle = TEAMS[stone.team].handleDark;
      ctx.beginPath(); ctx.arc(px, py, 11, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f2c9a0';
      ctx.beginPath(); ctx.arc(px + ux * 4, py + uy * 4, 6.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = TEAMS[stone.team].handle;
      ctx.beginPath(); ctx.arc(px + ux * 4, py + uy * 4, 6.5, Math.atan2(uy, ux) - 1.5, Math.atan2(uy, ux) + 1.5); ctx.fill();
    }
  }

  function drawDeliverer(state) {
    if (state.phase !== 'aim' && state.phase !== 'delivering' && state.phase !== 'ai-aim') return;
    const team = TEAMS[state.turnTeam];
    // The stone waiting in the hack, handle set for the called turn.
    if (state.phase === 'aim' || state.phase === 'ai-aim') {
      drawStone({ id: 9999, team: state.turnTeam, x: SHEET.hackX, y: SHEET.centreY, angle: state.aim.turn * 0.7 }, null);
    }
    const slide = state.phase === 'delivering' ? state.deliveryT * 46 : 0;
    const x = SHEET.hackX - 30 + slide, y = SHEET.centreY + 24;
    ctx.strokeStyle = 'rgba(25,45,70,0.95)'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 30, y - 13); ctx.stroke(); // arm to the stone
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 30, y + 17); ctx.stroke(); // trailing leg
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 12, y + 19); ctx.stroke(); // sliding foot
    ctx.fillStyle = team.handleDark;
    ctx.beginPath(); ctx.arc(x, y, 13, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f2c9a0';
    ctx.beginPath(); ctx.arc(x + 7, y - 6, 7.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = team.handle;
    ctx.beginPath(); ctx.arc(x + 7, y - 6, 7.5, -2.4, 0.4); ctx.fill();
    // The skip at the far end, broom on the ice marking the line.
    const skipX = SHEET.teeX + 152, skipY = SHEET.centreY - 132;
    ctx.strokeStyle = 'rgba(25,45,70,0.55)'; ctx.lineWidth = 3; ctx.setLineDash([8, 7]);
    ctx.beginPath(); ctx.moveTo(skipX, skipY); ctx.lineTo(state.aim.targetX, state.aim.targetY); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = team.handleDark;
    ctx.beginPath(); ctx.arc(skipX, skipY, 12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f2c9a0';
    ctx.beginPath(); ctx.arc(skipX - 4, skipY + 5, 7, 0, Math.PI * 2); ctx.fill();
  }

  function drawAim(state) {
    if (state.phase !== 'aim' && state.phase !== 'ai-aim') return;
    const { ghostPath, ghostRest, contact } = state.aim;
    // Skip's broom target.
    ctx.strokeStyle = PALETTE.gold; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(state.aim.targetX, state.aim.targetY, 13, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(state.aim.targetX - 19, state.aim.targetY); ctx.lineTo(state.aim.targetX + 19, state.aim.targetY);
    ctx.moveTo(state.aim.targetX, state.aim.targetY - 19); ctx.lineTo(state.aim.targetX, state.aim.targetY + 19);
    ctx.stroke();
    if (ghostPath && ghostPath.length > 1) {
      ctx.fillStyle = 'rgba(20,70,130,0.75)';
      ghostPath.forEach((p, i) => {
        if (i % 2) return;
        ctx.beginPath(); ctx.arc(p.x, p.y, 3.2, 0, Math.PI * 2); ctx.fill();
      });
    }
    if (contact) {
      ctx.strokeStyle = PALETTE.bad; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(contact.x, contact.y, 22 + Math.sin(state.time * 6) * 2, 0, Math.PI * 2); ctx.stroke();
      text('CONTACT', contact.x, contact.y - 36, 13, PALETTE.bad, 'center', DISPLAY_FONT, 800);
    }
    if (ghostRest) {
      ctx.strokeStyle = 'rgba(20,90,160,0.9)'; ctx.lineWidth = 2.5; ctx.setLineDash([6, 5]);
      ctx.beginPath(); ctx.arc(ghostRest.x, ghostRest.y, STONE_R + 3, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      text('RESTS HERE', ghostRest.x, ghostRest.y - STONE_R - 16, 12, '#14509a', 'center', DISPLAY_FONT, 800);
    }
  }

  function drawCountingRings(state) {
    const result = scoreEnd(state.stones);
    result.counting.forEach((s, i) => {
      ctx.strokeStyle = PALETTE.gold; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(s.x, s.y, STONE_R + 6 + Math.sin(state.time * 4 + i) * 1.4, 0, Math.PI * 2); ctx.stroke();
      text(String(i + 1), s.x, s.y - STONE_R - 13, 14, '#8a5d00', 'center', DISPLAY_FONT, 800);
    });
    if (state.phase === 'end-score' && result.counting.length) {
      // The measuring line from tee to the closest stone.
      const closest = result.counting[0];
      ctx.strokeStyle = 'rgba(180,120,0,0.85)'; ctx.lineWidth = 2; ctx.setLineDash([7, 6]);
      ctx.beginPath(); ctx.moveTo(SHEET.teeX, SHEET.centreY); ctx.lineTo(closest.x, closest.y); ctx.stroke();
      ctx.setLineDash([]);
      text(`closest stone: ${Math.round(distToTee(closest))} px from the button`, SHEET.teeX, SHEET.centreY - SHEET.houseR - 24, 14, '#8a5d00', 'center', DISPLAY_FONT, 800);
    }
  }

  function stonePips(state, team, x, y, alignRight) {
    for (let i = 0; i < 8; i++) {
      const px = alignRight ? x - i * 21 : x + i * 21;
      const thrown = i < state.thrown[team];
      ctx.fillStyle = thrown ? 'rgba(120,150,180,0.35)' : TEAMS[team].handle;
      ctx.beginPath(); ctx.arc(px, y, 7.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      if (!thrown) { ctx.beginPath(); ctx.arc(px + 2.5, y - 2, 2, 0, Math.PI * 2); ctx.fill(); }
    }
  }

  function drawScoreboard(state) {
    // Top bar: end, score, hammer — always on screen, whatever the phase.
    ctx.fillStyle = PALETTE.panel;
    roundRect(40, 14, 1200, 118, 16); ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge; ctx.lineWidth = 1.5; ctx.stroke();
    text('STILLWATER SHEET', 64, 42, 25, PALETTE.ink, 'left', DISPLAY_FONT, 800);
    text(state.modeLabel, 64, 70, 14, PALETTE.muted, 'left');
    text(`${state.ice.name} — ${state.ice.note}`, 64, 106, 14, PALETTE.faint, 'left');
    // Centre score block.
    const endLabel = state.practice ? 'PRACTICE' : `END ${Math.min(state.end, state.endsTotal)} OF ${state.endsTotal}${state.extraEnd ? ' · EXTRA END' : ''}`;
    text(endLabel, 640, 38, 19, PALETTE.gold, 'center', DISPLAY_FONT, 800);
    text(TEAMS[0].name, 470, 76, 24, TEAMS[0].handle, 'right', DISPLAY_FONT, 800);
    text(state.practice ? String(state.practice.points) : `${state.score[0]} — ${state.score[1]}`, 640, 78, 44, PALETTE.ink, 'center', DISPLAY_FONT, 800);
    text(TEAMS[1].name, 810, 76, 24, TEAMS[1].handle, 'left', DISPLAY_FONT, 800);
    if (!state.practice) {
      const hammerTeam = TEAMS[state.hammer];
      text(`🔨 HAMMER: ${hammerTeam.name}`, 640, 114, 16, hammerTeam.handle, 'center', DISPLAY_FONT, 800);
    } else {
      text(`SHOT ${state.practice.shots + 1} OF 10 · POINTS`, 640, 114, 15, PALETTE.muted, 'center', DISPLAY_FONT, 700);
    }
    stonePips(state, 0, 384, 108, false);
    stonePips(state, 1, 918, 108, true);
    // House zoom inset: the counting battle at a glance.
    const zx = 1146, zy = 73, zr = 52;
    ctx.fillStyle = '#dceef7';
    ctx.beginPath(); ctx.arc(zx, zy, zr, 0, Math.PI * 2); ctx.fill();
    const zScale = zr / (SHEET.houseR + 26);
    const ringZ = (r, color) => {
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(zx, zy, r * zScale, 0, Math.PI * 2); ctx.fill();
    };
    ringZ(SHEET.houseR, PALETTE.ringOuter); ringZ(SHEET.ring8, PALETTE.ringMid);
    ringZ(SHEET.ring4, PALETTE.ringInner); ringZ(SHEET.buttonR, PALETTE.button);
    for (const s of state.stones) {
      if (s.out || distToTee(s) > SHEET.houseR + 30) continue;
      drawStone({ ...s, x: s.x - SHEET.teeX, y: s.y - SHEET.centreY }, null, zScale, zx, zy);
    }
    ctx.strokeStyle = PALETTE.panelEdge; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(zx, zy, zr, 0, Math.PI * 2); ctx.stroke();
    text('HOUSE', zx, zy + zr - 9, 10, '#33506e', 'center', DISPLAY_FONT, 800);
    // End-by-end mini table, clear of the pips and the inset.
    if (state.endHistory.length && !state.practice) {
      const label = state.endHistory.map((h, i) => `${i + 1}:${h.team === -1 ? '0' : `${TEAMS[h.team].short}+${h.points}`}`).join('  ');
      text(label, 1078, 40, 13, PALETTE.muted, 'right');
    }
  }

  function drawButton(b, label, sub, active, primary) {
    ctx.fillStyle = primary ? '#c47f12' : active ? '#24507f' : 'rgba(16,36,60,0.92)';
    roundRect(b.x, b.y, b.w, b.h, 11); ctx.fill();
    ctx.strokeStyle = active || primary ? PALETTE.gold : PALETTE.panelEdge;
    ctx.lineWidth = active || primary ? 2.4 : 1.4; ctx.stroke();
    text(label, b.x + b.w / 2, b.y + (sub ? b.h / 2 - 9 : b.h / 2), primary ? 21 : 16, PALETTE.ink, 'center', DISPLAY_FONT, 800);
    if (sub) text(sub, b.x + b.w / 2, b.y + b.h / 2 + 14, 11.5, primary ? '#ffe6b0' : PALETTE.muted, 'center');
  }

  function drawBottomBar(state) {
    ctx.fillStyle = PALETTE.panel;
    roundRect(40, 586, 1200, 122, 16); ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge; ctx.lineWidth = 1.5; ctx.stroke();
    const buttons = layoutButtons(state);
    const byId = Object.fromEntries(buttons.map((b) => [b.id, b]));
    if (byId.mute) drawButton(byId.mute, state.muted ? '🔇 MUTED' : '🔊 SOUND', null, false, false);
    if (byId.pause) drawButton(byId.pause, state.paused ? '▶ RESUME' : '⏸ PAUSE', null, state.paused, false);
    if (byId.fast) drawButton(byId.fast, state.fast ? '⏩ FAST ×2' : '⏩ SPEED', null, state.fast, false);
    if (byId.zoom) drawButton(byId.zoom, '🔍 HOUSE', null, state.zoomHouse, false);
    // The skip's call / running commentary.
    text(state.message, 640, 606, 19, PALETTE.ink, 'center', FONT, 700);
    if (state.phase === 'aim' && state.humanTurn) {
      SHOT_CALLS.forEach((call) => {
        drawButton(byId[`call-${call.id}`], call.label, call.hint, state.aim.callId === call.id, false);
      });
      drawButton(byId.turn, state.aim.turn > 0 ? '↻ OUT-TURN' : '↺ IN-TURN', 'A / D or click — handle', false, false);
      drawButton(byId.deliver, 'DELIVER ▶', 'Enter / Space / click', false, true);
      // Weight meter with guard / draw / take-out landmarks, clear of the buttons.
      const mx = 724, my = 664, mw = 268;
      text('WEIGHT', mx, 648, 12, PALETTE.muted, 'left', DISPLAY_FONT, 800);
      text(state.aim.weightLabel, mx + mw, 648, 12.5, PALETTE.gold, 'right', DISPLAY_FONT, 800);
      ctx.fillStyle = 'rgba(90,130,175,0.35)';
      roundRect(mx, my, mw, 12, 6); ctx.fill();
      const frac = (state.aim.weight - WEIGHT.min) / (WEIGHT.max - WEIGHT.min);
      const grad = ctx.createLinearGradient(mx, 0, mx + mw, 0);
      grad.addColorStop(0, '#53d08a'); grad.addColorStop(0.55, PALETTE.gold); grad.addColorStop(1, '#ff7a6b');
      ctx.fillStyle = grad;
      roundRect(mx, my, Math.max(12, mw * frac), 12, 6); ctx.fill();
      for (const [w, label] of [[WEIGHT.guard, 'guard'], [WEIGHT.draw, 'draw'], [WEIGHT.takeout, 'take-out']]) {
        const x = mx + mw * (w - WEIGHT.min) / (WEIGHT.max - WEIGHT.min);
        ctx.strokeStyle = 'rgba(238,244,250,0.8)'; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(x, my - 3); ctx.lineTo(x, my + 15); ctx.stroke();
        text(label, x + (label === 'guard' ? -16 : label === 'draw' ? 17 : 0), my + 25, 10.5, PALETTE.muted, 'center');
      }
      text('mouse: line · wheel / W S: weight · 1-4: shot call', 320, 702, 12, PALETTE.faint, 'center');
    } else if (state.phase === 'sliding') {
      const human = state.humanTurn;
      text(human ? 'SWEEP! Hold mouse / SPACE and wiggle — brushing straightens and carries the stone'
        : 'Their sweepers are on it…', 640, 650, 17, human ? PALETTE.gold : PALETTE.muted, 'center', FONT, 700);
      const mx = 440, mw = 400;
      ctx.fillStyle = 'rgba(90,130,175,0.35)';
      roundRect(mx, 668, mw, 13, 6); ctx.fill();
      ctx.fillStyle = state.sweep.active ? PALETTE.good : '#7fa8c9';
      roundRect(mx, 668, mw * state.sweep.stamina / 100, 13, 6); ctx.fill();
      text('SWEEP STAMINA', 640, 696, 11.5, PALETTE.muted, 'center', DISPLAY_FONT, 700);
    } else if (state.phase === 'end-score') {
      text(state.subMessage, 470, 656, 17, PALETTE.muted, 'center');
      drawButton(byId['next-end'], state.matchDecided ? 'FINAL RESULT ▶' : 'NEXT END ▶', 'Enter', false, true);
    } else {
      text(state.subMessage, 640, 656, 16, PALETTE.muted, 'center');
    }
  }

  function drawParticles(state) {
    for (const p of state.particles) {
      ctx.fillStyle = p.color;
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const f of state.floaters) {
      ctx.globalAlpha = Math.max(0, Math.min(1, f.life));
      ctx.font = `800 ${f.size}px ${DISPLAY_FONT}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 4;
      ctx.strokeText(f.text, f.x, f.y);
      text(f.text, f.x, f.y, f.size, f.color, 'center', DISPLAY_FONT, 800);
    }
    ctx.globalAlpha = 1;
  }

  function panel(x, y, w, h) {
    ctx.fillStyle = 'rgba(8,20,38,0.94)';
    roundRect(x, y, w, h, 20); ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge; ctx.lineWidth = 2; ctx.stroke();
  }

  function drawTitle(state) {
    ctx.fillStyle = 'rgba(6,14,28,0.55)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    panel(360, 92, 560, 560);
    text('STILLWATER SHEET', 640, 152, 52, PALETTE.ink, 'center', DISPLAY_FONT, 800);
    text('C H A M P I O N S H I P   C U R L I N G', 640, 192, 16, PALETTE.gold, 'center', DISPLAY_FONT, 700);
    text('Six ends. Eight stones a side. Hammer matters.', 640, 228, 17, PALETTE.muted, 'center');
    text('Call the shot, play the wide line, sweep it home —', 640, 254, 16, PALETTE.muted, 'center');
    text('draws, guards, freezes and take-outs on living ice.', 640, 278, 16, PALETTE.muted, 'center');
    const buttons = layoutButtons(state);
    const labels = {
      'match-ai': ['▶  MATCH vs AI SKIP', `${state.difficultyName} difficulty — Amber is yours`],
      'match-2p': ['👥  TWO PLAYERS', 'same keyboard, bragging rights'],
      practice: ['◎  PRACTICE SHEET', '10 shots at the button, points for closeness'],
      difficulty: [`AI SKIP: ${state.difficultyName.toUpperCase()}`, 'click to change — Club / Provincial / World'],
      help: ['?  HOW TO PLAY', 'line, weight, turn and sweeping'],
    };
    for (const b of buttons) drawButton(b, labels[b.id][0], labels[b.id][1], b.id === 'match-ai', b.id === 'match-ai');
    if (state.best) text(`Best practice sheet: ${state.best} points`, 640, 688 - 60, 13, PALETTE.faint, 'center');
  }

  function drawHelp(state) {
    ctx.fillStyle = 'rgba(6,14,28,0.72)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    panel(290, 70, 700, 580);
    text('HOW TO PLAY', 640, 116, 36, PALETTE.ink, 'center', DISPLAY_FONT, 800);
    const lines = [
      ['The end', 'Teams alternate stones, 8 each. Closest to the button counts;'],
      ['', 'every stone of theirs nearer than your best adds a point.'],
      ['Hammer', 'Last stone of the end. Score and you give it up; blank the'],
      ['', 'end (nobody counts) and you keep it.'],
      ['Line', 'Move the mouse — the dotted ghost is the true path your'],
      ['', 'stone will curl along. Play wide of the target; it bends in.'],
      ['Weight', 'Wheel or W/S. Guard weight parks in front, draw weight'],
      ['', 'reaches the house, take-out weight arrives with pace.'],
      ['Turn', 'A / D flips the handle. In-turn curls one way, out-turn'],
      ['', 'the other — stronger late, as the stone slows.'],
      ['Sweeping', 'Hold mouse or SPACE and wiggle while it slides. Brushing'],
      ['', 'carries the stone farther and holds it straighter.'],
      ['Ice', 'Each end is re-pebbled: keen, heavy or swingy, with lanes'],
      ['', 'that run a touch faster or slower. Read it before you throw.'],
      ['Keys', 'Enter deliver · Z house zoom · F fast · M mute · P pause'],
    ];
    lines.forEach(([head, body], i) => {
      const y = 162 + i * 27;
      if (head) text(head, 350, y, 16, PALETTE.gold, 'left', DISPLAY_FONT, 800);
      text(body, 470, y, 16, PALETTE.ink, 'left', FONT, 500);
    });
    const b = layoutButtons(state)[0];
    drawButton(b, 'BACK TO THE ICE', null, false, true);
  }

  function drawMatchOver(state) {
    ctx.fillStyle = 'rgba(6,14,28,0.62)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    panel(350, 84, 580, 600);
    const winner = state.score[0] === state.score[1] ? -1 : state.score[0] > state.score[1] ? 0 : 1;
    text(state.practice ? 'PRACTICE COMPLETE' : winner === -1 ? 'A DRAWN MATCH' : `${TEAMS[winner].name} WINS`, 640, 140, 44,
      winner === -1 ? PALETTE.ink : TEAMS[winner].handle, 'center', DISPLAY_FONT, 800);
    text(state.practice ? `${state.practice.points} points from 10 shots` : `Final score  ${state.score[0]} — ${state.score[1]}`, 640, 186, 24, PALETTE.ink, 'center', DISPLAY_FONT, 700);
    // End-by-end table.
    if (!state.practice) {
      const cols = state.endHistory.length;
      const cw = Math.min(64, 480 / Math.max(cols, 1));
      const x0 = 640 - (cw * (cols + 1)) / 2;
      text('END', x0 + cw / 2, 232, 14, PALETTE.muted, 'center', DISPLAY_FONT, 800);
      state.endHistory.forEach((h, i) => text(String(i + 1), x0 + cw * (i + 1) + cw / 2, 232, 14, PALETTE.muted, 'center', DISPLAY_FONT, 800));
      [0, 1].forEach((team) => {
        const y = 268 + team * 36;
        text(TEAMS[team].short, x0 + cw / 2, y, 16, TEAMS[team].handle, 'center', DISPLAY_FONT, 800);
        let running = 0;
        state.endHistory.forEach((h, i) => {
          if (h.team === team) running += h.points;
          text(h.team === team ? String(h.points) : '·', x0 + cw * (i + 1) + cw / 2, y, 17,
            h.team === team ? PALETTE.ink : PALETTE.faint, 'center', DISPLAY_FONT, 700);
        });
        text(`= ${running}`, x0 + cw * (cols + 1) + 30, y, 16, PALETTE.gold, 'left', DISPLAY_FONT, 800);
      });
    }
    const s = state.stats;
    const statLines = state.practice
      ? [`Best stone: ${state.practice.best} px from the button`, `Stones in the house: ${state.practice.inHouse} of 10`]
      : [
        `Draws finished in the house: ${s.drawsIn}/${s.draws}   ·   Take-outs landed: ${s.takeoutsLanded}/${s.takeouts}`,
        `Stones counting at end's end: ${s.countingStones}   ·   Closest stone: ${s.closest === 999 ? '—' : `${Math.round(s.closest)} px`}`,
        `Sweeping carried your stones an extra ${Math.round(s.sweepCarry)} px of ice`,
      ];
    statLines.forEach((line, i) => text(line, 640, 392 + i * 30, 16, PALETTE.muted, 'center'));
    text(state.matchNote, 640, 508, 17, PALETTE.gold, 'center', FONT, 700);
    const buttons = layoutButtons(state);
    drawButton(buttons[0], '↻  REMATCH', 'same ice, new argument', false, true);
    drawButton(buttons[1], 'TITLE SCREEN', null, false, false);
  }

  function drawZoom(state) {
    if (!state.zoomHouse) return;
    // Magnified house over the left of the sheet: every counting stone, big.
    const zx = 330, zy = 364, zr = 196;
    ctx.fillStyle = 'rgba(8,20,38,0.88)';
    ctx.beginPath(); ctx.arc(zx, zy, zr + 14, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#dceef7';
    ctx.beginPath(); ctx.arc(zx, zy, zr, 0, Math.PI * 2); ctx.fill();
    ctx.save();
    ctx.beginPath(); ctx.arc(zx, zy, zr, 0, Math.PI * 2); ctx.clip();
    const scale = zr / (SHEET.houseR + 34);
    const ringZ = (r, color) => {
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(zx, zy, r * scale, 0, Math.PI * 2); ctx.fill();
    };
    ringZ(SHEET.houseR, PALETTE.ringOuter); ringZ(SHEET.ring8, PALETTE.ringMid);
    ringZ(SHEET.ring4, PALETTE.ringInner); ringZ(SHEET.buttonR, PALETTE.button);
    for (const s of state.stones) {
      if (s.out) continue;
      drawStone({ ...s, x: s.x - SHEET.teeX, y: s.y - SHEET.centreY }, null, scale, zx, zy);
    }
    ctx.restore();
    ctx.strokeStyle = PALETTE.gold; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(zx, zy, zr, 0, Math.PI * 2); ctx.stroke();
    text('HOUSE — Z TO CLOSE', zx, zy + zr + 2, 13, PALETTE.gold, 'center', DISPLAY_FONT, 800);
  }

  function draw(state) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = PALETTE.night;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawSheet(state);
    drawBrushTrail(state);
    drawAim(state);
    // Stones sorted so nearer (lower) stones overlap naturally.
    [...state.stones].filter((s) => !s.out).sort((a, b) => a.y - b.y)
      .forEach((s) => drawStone(s, state));
    drawCountingRings(state);
    drawSweepers(state);
    drawDeliverer(state);
    drawParticles(state);
    drawScoreboard(state);
    if (state.screen === 'play') drawBottomBar(state);
    drawZoom(state);
    if (state.screen === 'title') drawTitle(state);
    if (state.screen === 'match-over') drawMatchOver(state);
    if (state.help) drawHelp(state);
    if (state.paused && state.screen === 'play') {
      ctx.fillStyle = 'rgba(6,14,28,0.55)';
      ctx.fillRect(0, 0, FIELD.width, FIELD.height);
      text('⏸ PAUSED', 640, 340, 46, PALETTE.ink, 'center', DISPLAY_FONT, 800);
      text('P or the button to resume', 640, 388, 17, PALETTE.muted, 'center');
    }
  }

  return { draw, toLogical };
}
