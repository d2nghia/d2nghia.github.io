/**
 * What must stay true of every lesson, whatever changes inside the solver.
 * Results are judged by an independent cube (test-support/reference-cube.js).
 *
 * Run everything with: node --test
 * After an intended change to the taught turns, review and accept them with:
 *   node cube/solver.regression.test.js --update
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const C = require('./solver.js');
const P = require('./progress.js');
const R = require('./test-support/reference-cube.js');

const STAGES = ['cross', 'corners', 'belt', 'yellowCross', 'yellowFace', 'cornerPlace', 'lastEdges'];
const COLOURS = ['white', 'red', 'green', 'yellow', 'orange', 'blue'];
const GOLDEN = path.join(__dirname, 'test-support', 'lessons.golden.json');

/** Every short scramble, then long ones from a fixed seed. */
const scrambles = [[], ...R.MOVES.map(m => [m]), ...R.MOVES.flatMap(a => R.MOVES.map(b => [a, b]))];
const pick = R.random(20261228);
for (let i = 0; i < 1500; i++) scrambles.push(R.scramble(pick, 3 + pick(28)));
const lessons = scrambles.map(scramble => {
  const start = R.turn(R.solved(), scramble);
  // The solver gets a copy: if it altered its input, the checks must still see the real cube.
  return { name: scramble.join(' ') || '(solved)', start, result: C.solve(Int8Array.from(start)) };
});

function quarterLesson({ start, result }) {
  const moves = [], targets = [];
  for (const stage of result.stages) for (const move of stage.moves) {
    for (let n = move[1] === '2' ? 2 : 1; n > 0; n--) { moves.push(move.replace('2', '')); targets.push(stage.key); }
  }
  return { start: Int8Array.from(start), faceColour: COLOURS, moves, targets };
}
function reopen(session, cursor) {
  const opened = P.decode(P.encode(P.fromSession(session, cursor)));
  assert.ok(opened, 'The link must open');
  return opened.session;
}

test('each turn moves the stickers a real cube moves', () => {
  const numbered = Array.from({ length: 54 }, (_, i) => i);
  assert.deepEqual(C.ALL_MOVES.slice().sort(), R.MOVES.slice().sort());
  for (const move of R.MOVES) assert.deepEqual(Array.from(C.applyMoves(numbered, [move])), R.turn(numbered, [move]), move);
});

test('every lesson solves its cube', () => {
  for (const { name, start, result } of lessons) {
    assert.equal(result.ok, true, name);
    assert.deepEqual(R.turn(start, result.moves), R.solved(), name);
  }
});

test('no step undoes or repeats the one before it', () => {
  for (const { name, result } of lessons) {
    const at = R.redundantAt(result.moves);
    assert.equal(at, -1, name + ' at turn ' + (at + 1) + ': ' + result.moves.join(' '));
  }
});

test('the stages are complete, in order, and add up to the whole lesson', () => {
  for (const { name, result } of lessons) {
    assert.deepEqual(result.stages.map(s => s.key), STAGES, name);
    assert.deepEqual(result.stages.flatMap(s => s.moves), result.moves, name);
    assert.ok(result.moves.every(m => R.MOVES.includes(m)), name);
  }
});

test('each stage ends at its goal, or next to it where turns were merged', () => {
  let exact = 0, total = 0;
  for (const { name, start, result } of lessons.slice(-300)) {
    let state = start;
    for (const stage of result.stages) {
      state = R.turn(state, stage.moves);
      total++;
      if (R.reached(state, stage.key)) exact++;
      else assert.ok(R.within(state, stage.key, 3), name + ' ends ' + stage.key + ' too far from its goal');
    }
  }
  assert.ok(exact / total > 0.7, 'Most stages end exactly at their goal, got ' + exact + ' of ' + total);
});

test('lessons do not grow longer', () => {
  const lengths = lessons.slice(-1500).map(l => l.result.moves.length);
  const mean = lengths.reduce((a, b) => a + b, 0) / lengths.length;
  assert.ok(mean < 108, 'mean ' + mean);
  assert.ok(Math.max(...lengths) <= 180, 'longest ' + Math.max(...lengths));
});

test('solving is repeatable and leaves the scanned cube alone', () => {
  for (const { name, start, result } of lessons.slice(-200)) {
    const input = Int8Array.from(start);
    assert.deepEqual(C.solve(input), result, name);
    assert.deepEqual(Array.from(input), start, name);
  }
});

test('a cube scanned any way up is solved from the way the lesson holds it', () => {
  for (const { name, start } of lessons.slice(-60)) for (const scan of C.ORIENTATIONS) {
    let state = Int8Array.from(start);
    scan.forEach(rot => { state = C.rotateState(state, rot); });
    C.orientationForProgress(state).forEach(rot => { state = C.rotateState(state, rot); });
    const result = C.solve(state);
    assert.equal(result.ok, true, name);
    assert.deepEqual(R.turn(state, result.moves), R.solved(), name + ' / ' + scan.join(' '));
  }
});

test('an impossible cube is refused, not solved wrongly', () => {
  const swap = (state, pairs) => { pairs.forEach(([a, b]) => { [state[a], state[b]] = [state[b], state[a]]; }); return state; };
  const impossible = {
    'flipped edge': s => swap(s, [[7, 19]]),
    'twisted corner': s => { [s[8], s[9], s[20]] = [s[9], s[20], s[8]]; return s; },
    'two swapped edges': s => swap(s, [[7, 5], [19, 10]])
  };
  for (const [name, spoil] of Object.entries(impossible)) for (const scramble of [[], ...scrambles.slice(-15)]) {
    const state = R.turn(spoil(R.solved()), scramble);
    assert.equal(C.validate(state).ok, false, name);
    assert.equal(C.solve(state).ok, false, name);
  }
});

test('tidying never changes what the turns do to the cube', () => {
  const random = R.random(7);
  for (let i = 0; i < 4000; i++) {
    // Few faces, so that repeats, undos and opposite faces are common.
    const faces = [['U', 'D'], ['U', 'D', 'R'], ['R', 'L', 'F', 'B'], [...R.FACES]][i % 4];
    const moves = Array.from({ length: random(14) }, () => faces[random(faces.length)] + ['', '2', "'"][random(3)]);
    const cut = random(moves.length + 1);
    const turns = moves.map((move, n) => ({ move, stage: n < cut ? 'a' : 'b' })), before = structuredClone(turns);
    const tidied = C.tidyTurns(turns), out = tidied.map(t => t.move), name = moves.join(' ');
    assert.deepEqual(R.turn(R.solved(), out), R.turn(R.solved(), moves), name);
    assert.equal(R.redundantAt(out), -1, name);
    assert.match(tidied.map(t => t.stage).join(''), /^a*b*$/, name + ': stages must stay in order');
    assert.deepEqual(C.tidyTurns(tidied), tidied, name);
    assert.deepEqual(turns, before, name);
  }
});

test('a turn merged across two stages stays with the earlier one', () => {
  assert.deepEqual(C.tidyTurns([{ move: 'U', stage: 'corners' }, { move: 'U', stage: 'belt' }]), [{ move: 'U2', stage: 'corners' }]);
});

test('a lesson reopened at any step is the same lesson at the same step', () => {
  for (const lesson of lessons.slice(-25)) {
    const session = quarterLesson(lesson);
    for (let cursor = 0; cursor <= session.moves.length; cursor++) {
      const opened = reopen(session, cursor);
      assert.equal(opened.cursor, cursor, lesson.name);
      assert.deepEqual(opened.moves, session.moves, lesson.name);
      assert.deepEqual(opened.targets, session.targets, lesson.name);
    }
  }
});

test('an old link with wasted turns always opens at the cube the child is holding', () => {
  const random = R.random(11);
  for (const lesson of lessons.slice(-25)) {
    const session = quarterLesson(lesson);
    for (let n = 0; n < 6; n++) {
      const at = random(session.moves.length), face = R.FACES[random(6)];
      const pair = random(2) ? [face, face + "'"] : [face + "'", face];
      session.moves.splice(at, 0, ...pair);
      session.targets.splice(at, 0, session.targets[at], session.targets[at]);
    }
    for (let cursor = 0; cursor <= session.moves.length; cursor++) {
      const opened = reopen(session, cursor), name = lesson.name + ' at ' + cursor;
      const holding = R.turn(session.start, session.moves.slice(0, cursor));
      assert.deepEqual(R.turn(opened.start, opened.moves.slice(0, opened.cursor)), holding, name);
      assert.deepEqual(R.turn(holding, opened.moves.slice(opened.cursor)), R.solved(), name);
      assert.equal(opened.targets.length, opened.moves.length, name);
      assert.ok(opened.moves.length < session.moves.length, name);
    }
  }
});

test('the taught turns only change on purpose', () => {
  const now = Object.fromEntries(lessons.slice(-40).map(({ name, result }) =>
    [name, Object.fromEntries(result.stages.map(s => [s.key, s.moves.join(' ')]))]));
  if (process.argv.includes('--update')) fs.writeFileSync(GOLDEN, JSON.stringify(now, null, 2) + '\n');
  assert.deepEqual(now, JSON.parse(fs.readFileSync(GOLDEN, 'utf8')),
    'Lessons changed. If that was intended, accept them with: node cube/solver.regression.test.js --update');
});
