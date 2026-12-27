/**
 * A second, independent cube for the tests: sticker cycles written out by hand,
 * sharing no code with solver.js. If the solver's own turns were wrong, a test
 * that replayed lessons with them would agree with the mistake.
 *
 * Stickers are numbered 0-53 in U R F D L B order, row by row.
 */
const FACES = 'URFDLB';
const CYCLES = {
  U: [[0, 2, 8, 6], [1, 5, 7, 3], [18, 36, 45, 9], [19, 37, 46, 10], [20, 38, 47, 11]],
  R: [[9, 11, 17, 15], [10, 14, 16, 12], [20, 2, 51, 29], [23, 5, 48, 32], [26, 8, 45, 35]],
  F: [[18, 20, 26, 24], [19, 23, 25, 21], [6, 9, 29, 44], [7, 12, 28, 41], [8, 15, 27, 38]],
  D: [[27, 29, 35, 33], [28, 32, 34, 30], [24, 15, 51, 42], [25, 16, 52, 43], [26, 17, 53, 44]],
  L: [[36, 38, 44, 42], [37, 41, 43, 39], [0, 18, 27, 53], [3, 21, 30, 50], [6, 24, 33, 47]],
  B: [[45, 47, 53, 51], [46, 50, 52, 48], [2, 36, 33, 17], [1, 39, 34, 14], [0, 42, 35, 11]]
};
const MOVES = [...FACES].flatMap(f => [f, f + '2', f + "'"]);

function solved() { return Array.from({ length: 54 }, (_, i) => Math.floor(i / 9)); }

function quarters(move) { return move[1] === '2' ? 2 : move[1] === "'" ? 3 : 1; }

function turn(state, moves) {
  const out = Array.from(state);
  for (const move of moves) for (let n = quarters(move); n > 0; n--) {
    for (const [a, b, c, d] of CYCLES[move[0]]) {
      const last = out[d];
      out[d] = out[c]; out[c] = out[b]; out[b] = out[a]; out[a] = last;
    }
  }
  return out;
}

/** The stickers that must be home for each stage to count as finished. */
const sides = [9, 18, 36, 45];
const row = r => sides.flatMap(s => [0, 1, 2].map(c => s + r * 3 + c));
const cross = [28, 30, 32, 34, ...sides.map(s => s + 7)];
const corners = [...cross, 27, 29, 33, 35, ...row(2)];
const belt = [...corners, ...row(1)];
const yellowCross = [...belt, 1, 3, 5, 7];
const yellowFace = [...yellowCross, 0, 2, 6, 8];
const cornerPlace = [...yellowFace, ...sides.flatMap(s => [s, s + 2])];
const lastEdges = [...cornerPlace, ...row(0)];
const GOALS = { cross, corners, belt, yellowCross, yellowFace, cornerPlace, lastEdges };

function reached(state, stage) { return GOALS[stage].every(i => state[i] === Math.floor(i / 9)); }

/** Whether some sequence of at most `depth` turns finishes the stage. */
function within(state, stage, depth, previous) {
  if (reached(state, stage)) return true;
  return depth > 0 && MOVES.some(m => m[0] !== previous && within(turn(state, [m]), stage, depth - 1, m[0]));
}

/** A turn of a face already turned, with at most its opposite face between. */
function redundantAt(moves) {
  const axis = m => FACES.indexOf(m[0]) % 3;
  return moves.findIndex((m, i) => {
    for (let j = i - 1; j >= 0 && axis(moves[j]) === axis(m); j--) if (moves[j][0] === m[0]) return true;
    return false;
  });
}

/** Repeatable random numbers, so a failure can be run again. */
function random(seed) {
  return function (n) {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % n;
  };
}
function scramble(pick, length) { return Array.from({ length }, () => MOVES[pick(18)]); }

module.exports = { FACES, MOVES, GOALS, solved, turn, reached, within, redundantAt, random, scramble };
