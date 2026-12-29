// Stillwater Sheet — every tuning number, colour and sheet measurement in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to the window,
// so no rule below depends on the screen size. Sheet coordinates are logical pixels:
// the hack sits at the left, the house at the right, stones travel left to right.

export const FIELD = { width: 1280, height: 720 };
export const STEP = 1 / 120; // physics sub-step: collisions stay honest at take-out weight

export const SHEET = {
  left: 56, right: 1224, top: 150, bottom: 578, // the ice itself
  centreY: 364,
  hackX: 128, // delivery point
  nearHogX: 356, farHogX: 856, // hog lines
  teeX: 1012, // centre of the house
  backX: 1104, // back line: past it a stone is out of play
  houseR: 92, // 12-foot ring; 8-foot and 4-foot inside it
  ring8: 62, ring4: 32, buttonR: 11,
  guardZoneRight: 920, // free-guard zone ends at the tee line's near edge of the house
};

export const STONE_R = 15;
export const STONES_PER_END = 8; // per team, as in a championship end
export const MATCH_ENDS = 6;

export const TEAMS = [
  { id: 0, name: 'AMBER', short: 'AMB', handle: '#f5a623', handleDark: '#b97a10', glow: 'rgba(245,166,35,0.55)' },
  { id: 1, name: 'CRIMSON', short: 'CRI', handle: '#e23b4e', handleDark: '#9c1f30', glow: 'rgba(226,59,78,0.55)' },
];

// Weight is release speed in px/s. Draw weight stops in the house; take-out weight
// arrives still travelling. The meter the player sets maps onto this range.
export const WEIGHT = { min: 185, max: 470, draw: 290, guard: 268, freeze: 302, takeout: 398 };

// Ice: friction deceleration (px/s^2) and how hard a turning stone curls sideways.
// Each end the ice-maker re-pebbles: one of these reads is dealt, and three lanes
// across the sheet run a touch keener or heavier than the middle.
export const ICE_READS = [
  { name: 'Keen ice', friction: 43, curl: 6.2, note: 'stones run long and curl late' },
  { name: 'Championship ice', friction: 47, curl: 7.4, note: 'true line, honest weight' },
  { name: 'Heavy ice', friction: 52, curl: 8.6, note: 'weight dies early, curl comes sooner' },
  { name: 'Swingy ice', friction: 46, curl: 10.4, note: 'the handle really bites — play the wide line' },
];

export const SWEEP = {
  frictionCut: 0.3, // full sweeping removes this share of friction
  curlCut: 0.5, // ...and straightens the curl by this share
  stamina: 100, drain: 26, recover: 15,
};

export const AI_LEVELS = [
  { name: 'Club', aimError: 0.011, weightError: 9, candidates: 90, blunder: 0.16 },
  { name: 'Provincial', aimError: 0.006, weightError: 5.5, candidates: 190, blunder: 0.07 },
  { name: 'World', aimError: 0.0032, weightError: 3.2, candidates: 340, blunder: 0.02 },
];

export const PALETTE = {
  night: '#0a1626', night2: '#10233c', board: '#173354', boardEdge: '#2b5a8f',
  ice: '#dceef7', iceShade: '#c3dcee', iceLine: '#7fa8c9',
  ringOuter: '#1d4e89', ringMid: '#f4f8fb', ringInner: '#c62f45', button: '#f4f8fb',
  ink: '#eef4fa', muted: '#9db8d2', faint: '#5f7f9f',
  panel: 'rgba(10,24,42,0.92)', panelEdge: '#2b5a8f',
  gold: '#f5c04e', good: '#53d08a', bad: '#ff7a6b',
  granite: '#8d99a6', graniteDark: '#5d6a78',
};

export const FONT = '"Avenir Next", "Segoe UI", system-ui, sans-serif';
export const DISPLAY_FONT = '"Avenir Next Condensed", "Arial Narrow", "Segoe UI", system-ui, sans-serif';

export const SAVE_KEY = 'stillwater-sheet.save.v1';

// Shot calls the skip can shout: a preset line/weight/turn the player then fine-tunes.
export const SHOT_CALLS = [
  { id: 'draw', label: 'DRAW', hint: 'into the house', weight: WEIGHT.draw, aimY: SHEET.centreY },
  { id: 'guard', label: 'GUARD', hint: 'front of the house', weight: WEIGHT.guard, aimY: SHEET.centreY },
  { id: 'freeze', label: 'FREEZE', hint: 'touch their stone', weight: WEIGHT.freeze, aimY: SHEET.centreY },
  { id: 'takeout', label: 'TAKE-OUT', hint: 'remove theirs, stay', weight: WEIGHT.takeout, aimY: SHEET.centreY },
];
