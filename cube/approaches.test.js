/** Every way of solving, judged by the independent cube in test-support/. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const C = require('./solver.js');
const A = require('./approaches.js');
const R = require('./test-support/reference-cube.js');

const pick = R.random(20261229);
const scrambles = [[], ...R.MOVES.map(m => [m]), ...Array.from({ length: 60 }, () => R.scramble(pick, 3 + pick(28)))];

function solveAll(id, list) {
  return list.map(scramble => {
    const start = R.turn(R.solved(), scramble), input = Int8Array.from(start), result = A.solve(id, input);
    const name = id + ': ' + (scramble.join(' ') || '(solved)');
    assert.equal(result.ok, true, name);
    assert.deepEqual(R.turn(start, result.moves), R.solved(), name);
    assert.equal(R.redundantAt(result.moves), -1, name + ' wastes a turn: ' + result.moves.join(' '));
    assert.deepEqual(result.stages.flatMap(s => s.moves), result.moves, name);
    assert.deepEqual(Array.from(input), start, name + ' must leave the scanned cube alone');
    return { start, result, name };
  });
}
function mean(lessons) { return lessons.reduce((sum, l) => sum + l.result.moves.length, 0) / lessons.length; }

test('layer by layer is the lesson solver.js already teaches', () => {
  const state = Int8Array.from(R.turn(R.solved(), scrambles.at(-1)));
  assert.deepEqual(A.solve('layers', state), C.solve(state));
});

test('CFOP solves every cube through cross, pairs, top face and last layer', () => {
  const order = ['cross', 'pairs', 'yellowFace', 'lastLayer'], goals = ['cross', 'belt', 'yellowFace', 'lastEdges'];
  const lessons = solveAll('cfop', scrambles);
  for (const { start, result, name } of lessons) {
    const keys = result.stages.map(s => s.key);
    assert.deepEqual(keys, order.filter(k => keys.includes(k)), name);
    let state = start;
    for (const stage of result.stages) {
      state = R.turn(state, stage.moves);
      assert.ok(R.within(state, goals[order.indexOf(stage.key)], 3), name + ' misses the goal of ' + stage.key);
    }
  }
  const long = lessons.slice(-60);
  assert.ok(mean(long) < 62, 'mean ' + mean(long));
});

test('the last-layer algorithms cover all 57 top-face and 21 final cases, each only once', () => {
  const tops = [[], ['U'], ['U2'], ["U'"]];
  const isTop = i => C.FACELETS[i].pos[1] === 1;
  const topColour = state => state.map((c, i) => isTop(i) ? Number(c === 0) : '').join('');
  function cases(algs, look) {
    return new Set(algs.map(alg => {
      const state = R.turn(R.solved(), C.inverse(A.plainTurns(alg)));
      assert.ok(state.every((c, i) => isTop(i) || c === Math.floor(i / 9)), alg + ' must keep the first two layers');
      return look(state);
    }));
  }
  assert.equal(cases(A.OLL, s => tops.map(t => topColour(R.turn(s, t))).sort()[0]).size, 57);
  assert.equal(cases(A.PLL, s => {
    assert.equal(topColour(s), topColour(R.solved()), 'A final algorithm keeps the top face');
    // Turning the top before or after, or recolouring by it, is the same case.
    return tops.flatMap(a => tops.map(b => {
      const at = tops.indexOf(a), ring = [1, 2, 4, 5];
      const recolour = c => ring.includes(c) ? ring[(ring.indexOf(c) + at) % 4] : c;
      return R.turn(R.turn(s, a).map(recolour), b).join('');
    })).sort()[0];
  }).size, 21);
});

test('the shortcut stays short and never beats around the bush on an easy cube', () => {
  const lessons = solveAll('short', scrambles);
  for (const { result, name } of lessons) {
    assert.ok(result.moves.length <= 24, name + ' takes ' + result.moves.length);
    assert.ok(result.stages.every(s => s.key === 'short'), name);
  }
  assert.ok(mean(lessons.slice(-60)) < 21.5, 'mean ' + mean(lessons.slice(-60)));
  for (const easy of [[], ['R'], ['U2'], ['R', 'U', "R'", "U'"]]) {
    assert.equal(A.solve('short', Int8Array.from(R.turn(R.solved(), easy))).moves.length, easy.length);
  }
});

test('the same cube always gets the same turns, and an unknown approach gets none', () => {
  const state = Int8Array.from(R.turn(R.solved(), scrambles.at(-1)));
  for (const id of A.IDS) assert.deepEqual(A.solve(id, state), A.solve(id, state), id);
  assert.equal(A.solve('unknown', state).ok, false);
});
