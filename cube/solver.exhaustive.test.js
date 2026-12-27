/**
 * Every last-layer position there is, not a sample: a rare case that the
 * stages cannot finish would otherwise leave one unlucky child stuck.
 * The positions are shared out between worker threads to keep this quick.
 * Run everything with: node --test
 */
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');
const C = require('./solver.js');
const R = require('./test-support/reference-cube.js');

/** What is wrong with the lesson for this position, or null. */
function problem(key) {
  const state = Array.from(key, Number), result = C.solve(state.slice());
  if (!result.ok || !R.reached(R.turn(state, result.moves), 'lastEdges')) return 'Not solved: ' + key;
  if (R.redundantAt(result.moves) >= 0) return 'Wasted turn: ' + key + ' ' + result.moves.join(' ');
  if (result.stages.slice(0, 3).some(s => s.moves.length)) return 'Finished layers were taught again: ' + key;
  return null;
}

function allPositions() {
  const generators = ['U', "F R U R' U' F'", "R U R' U R U2 R'", "R' F R' B2 R F' R' B2 R2", "R U' R U R U R U' R' U' R2"]
    .map(text => {
      const moved = R.turn(Array.from({ length: 54 }, (_, i) => i), text.split(' '));
      return state => moved.map(from => state[from]);
    });
  const seen = new Set([R.solved().join('')]);
  for (const key of seen) for (const go of generators) seen.add(go(Array.from(key, Number)).join(''));
  return [...seen];
}

function check(keys) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(__filename, { workerData: keys });
    worker.once('message', resolve);
    worker.once('error', reject);
    worker.once('exit', code => reject(new Error('Worker stopped early, code ' + code)));
  });
}

if (!isMainThread) {
  parentPort.postMessage({ checked: workerData.length, problems: workerData.map(problem).filter(Boolean) });
} else {
  const { test } = require('node:test');
  const assert = require('node:assert/strict');
  const os = require('node:os');

  test('all 62,208 last-layer positions are solved, with no wasted turns', async () => {
    const keys = allPositions();
    assert.equal(keys.length, 62208);
    const count = Math.max(1, Math.min(4, os.availableParallelism() - 1));
    const results = await Promise.all(Array.from({ length: count }, (_, n) => check(keys.filter((_, i) => i % count === n))));
    assert.equal(results.reduce((sum, r) => sum + r.checked, 0), 62208);
    const problems = results.flatMap(r => r.problems);
    assert.equal(problems.length, 0, problems.length + ' positions fail, such as:\n' + problems.slice(0, 5).join('\n'));
  });
}
