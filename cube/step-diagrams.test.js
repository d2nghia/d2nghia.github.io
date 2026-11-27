const { test } = require('node:test');
const assert = require('node:assert/strict');
const L = require('./solver.js');
const G = require('./step-diagrams.js');

test('every manual example has legal, consecutive quarter-turn pictures and reaches its goal', () => {
  assert.equal(G.STAGES.length, 8);
  for (const stage of G.STAGES) for (const recipe of stage.recipes) {
    const frames = G.lesson(recipe), moves = G.quarterTurns(recipe.alg);
    assert.equal(frames.length, moves.length + 1);
    // A normal recipe ends on the finished cube; a forward one starts from a
    // cube that may have been turned first, and lifts a piece out of it.
    const opening = recipe.forward ? L.parse(recipe.from || '') : L.inverse(L.parse(recipe.alg));
    assert.deepEqual(frames[0].state, L.applyMoves(L.solvedState(), opening));
    for (let i = 0; i < moves.length; i++) {
      assert.match(frames[i].move, /^[URFDLB]'?$/);
      assert.equal(L.validate(frames[i].state).ok, true);
      assert.deepEqual(L.applyMoves(frames[i].state, [frames[i].move]), frames[i + 1].state);
      assert.notEqual(frames[i].state, frames[i + 1].state, 'Frames must own separate states');
    }
    assert.equal(frames.at(-1).move, null);
    assert.equal(L.isSolved(frames.at(-1).state), !recipe.forward);
  }
  const double = G.lesson(G.STAGES[0].recipes[0]);
  assert.deepEqual(double.map(f => f.move), ['F', 'F', null]);
  assert.equal(L.isSolved(double[1].state), false, 'The halfway point of a double turn must be visible');
});

test('the starting colour is the child’s to choose, and only turns the cube they entered', () => {
  // Their own cube, not a factory one: red opposite blue, green opposite white,
  // yellow opposite orange. Choosing a starting colour may not invent a cube.
  const centres = { U: 'blue', D: 'red', F: 'green', B: 'white', R: 'yellow', L: 'orange' };
  const pairsOf = names => new Set([['U', 'D'], ['F', 'B'], ['L', 'R']]
    .map(([a, b]) => [names[L.FACE_INDEX[a]], names[L.FACE_INDEX[b]]].sort().join('|')));
  const entered = pairsOf(G.schemeForCentres(centres).names);
  for (const base of G.NAMES) {
    const scheme = G.schemeWithBase(centres, base);
    assert.ok(scheme, 'every colour on the cube can be the one to start with: ' + base);
    assert.equal(scheme.base, base, 'the chosen colour goes underneath');
    assert.equal(scheme.names[L.FACE_INDEX.D], base);
    assert.equal(new Set(scheme.names).size, 6, 'still six different colours');
    assert.deepEqual(pairsOf(scheme.names), entered,
      'colours that were opposite on their cube stay opposite: ' + base);
  }
  // Turning to a new bottom colour leaves the side they were looking at alone.
  assert.equal(G.schemeWithBase(centres, 'white', 'yellow').front, 'yellow');
  assert.equal(G.schemeWithBase({ ...centres, R: null }, 'red'), null, 'an unfinished cube has no scheme');
  assert.equal(G.schemeWithBase(centres, 'purple'), null, 'nor has a colour that is not on it');
});

test('the guide packs its whole state into a handful of characters, and rejects a damaged one', () => {
  const centres = { U: 'blue', D: 'red', F: 'green', B: 'white', R: 'yellow', L: 'orange' };
  const full = { centres, base: 'white', open: [1, 3, 7], step: 7 };
  const code = G.encodeGuide(full);
  assert.ok(code.length <= 7, 'a cube, its starting colour, the open steps and the step on screen fit in seven characters: ' + code);
  assert.deepEqual(G.decodeGuide(code), full);
  // Every state a child can be in survives the trip there and back.
  for (const base of [null, ...G.NAMES]) {
    for (let step = 0; step <= 10; step++) {
      const state = { centres, base, open: step ? [step] : [], step };
      assert.deepEqual(G.decodeGuide(G.encodeGuide(state)) || { centres: {}, base: null, open: [], step: 0 }, state);
    }
  }
  const everyStepOpen = { centres, base: 'red', open: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], step: 10 };
  assert.deepEqual(G.decodeGuide(G.encodeGuide(everyStepOpen)), everyStepOpen, 'all ten open is still a link');
  const half = { centres: { U: 'blue', F: 'green' }, base: null, open: [1], step: 1 };
  assert.deepEqual(G.decodeGuide(G.encodeGuide(half)), half, 'a half-painted cube travels too');
  assert.equal(G.encodeGuide({ centres: {}, base: null, open: [], step: 0 }), '', 'an untouched page needs no link');
  // Nonsense in the address bar leaves the page at step 1 rather than part-built.
  assert.equal(G.decodeGuide('!!'), null);
  assert.equal(G.decodeGuide('zzzzzzzz'), null);
  assert.equal(G.decodeGuide(''), null);
  assert.equal(G.decodeGuide(G.encodeGuide({ centres: { U: 'red', D: 'red' }, base: null, open: [], step: 0 })), null,
    'one colour on two sides is not a cube');
  assert.equal(G.decodeGuide(G.encodeGuide({ centres: { U: 'blue' }, base: 'red', open: [], step: 0 })), null,
    'nor is a starting colour that is nowhere on it');
});

test('strip arrows agree with actual sticker motion on all six faces and reverse for inverse turns', () => {
  const labels = Int8Array.from({ length: 54 }, (_, i) => i);
  for (const face of L.FACE_ORDER) for (const suffix of ['', "'"]) {
    const move = face + suffix, state = L.applyMoves(labels, [move]), cues = G.cues(move);
    assert.ok(cues.filter(c => c.type === 'strip').length >= 2);
    for (const cue of cues.filter(c => c.type === 'strip')) {
      assert.equal(cue.cells.length, 3);
      const source = cue.cells[1], sourceIndex = L.FACELETS.indexOf(source), dest = L.FACELETS[state.indexOf(sourceIndex)];
      const from = G.project(source.pos), to = G.project(dest.pos);
      const arrow = [cue.points[1][0] - cue.points[0][0], cue.points[1][1] - cue.points[0][1]];
      assert.ok(arrow[0] * (to[0] - from[0]) + arrow[1] * (to[1] - from[1]) > 0, move + ' on ' + cue.face);
      const inverse = G.cues(L.inverse([move])[0]).find(c => c.face === cue.face && c.type === 'strip');
      cue.points.forEach((point, n) => point.forEach((value, axis) => assert.ok(Math.abs(value - inverse.points[1 - n][axis]) < 1e-8)));
    }
    for (const cue of cues) for (const point of cue.points) assert.ok(point.every(Number.isFinite));
  }
});

test('face rings follow the real clockwise and anticlockwise permutations', () => {
  const labels = Int8Array.from({ length: 54 }, (_, i) => i);
  const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
  const subtract = (a, b) => a.map((n, i) => n - b[i]);
  for (const face of ['F', 'R', 'U']) for (const suffix of ['', "'"]) {
    const move = face + suffix, base = L.FACE_INDEX[face] * 9, state = L.applyMoves(labels, [move]);
    const centre = G.project(L.FACELETS[base + 4].pos), from = G.project(L.FACELETS[base + 5].pos);
    const to = G.project(L.FACELETS[state.indexOf(base + 5)].pos);
    const actual = cross(subtract(from, centre), subtract(to, centre));
    const ring = G.cues(move).find(c => c.type === 'ring');
    const ringCentre = G.project(L.FACELETS[base + 4].pos.map(n => n * 1.5));
    const drawn = cross(subtract(ring.points[0], ringCentre), subtract(ring.points[1], ringCentre));
    assert.ok(actual * drawn > 0, move);
  }
});

test('the manual colour orientation and compact SVGs match the instructions', () => {
  assert.equal(G.COLOURS[L.FACE_INDEX.U], '#ffd400');
  assert.equal(G.COLOURS[L.FACE_INDEX.D], '#fafafa');
  assert.equal(G.COLOURS[L.FACE_INDEX.F], '#00a550');
  const standard = ['#fafafa', '#e1372b', '#00a550', '#ffd400', '#ff8400', '#1769d6'];
  assert.ok(L.ORIENTATIONS.some(seq => {
    let colours = standard;
    for (const rotation of seq) colours = L.rotateFaces(colours, rotation);
    return colours.every((colour, i) => colour === G.COLOURS[i]);
  }), 'The manual colour scheme must be a rotation of the real cube, never a mirror');
  const svg = G.cubeSVG(L.solvedState(), 'R');
  assert.equal([...svg.matchAll(/data-facelet=/g)].length, 27);
  assert.equal(svg.includes('diagram-arrowhead'), true);
  assert.equal(/cubie|translate3d|rotate[XYZ]|<div/.test(svg), false);
  assert.equal([...G.goalSVG('cross').matchAll(/fill="#fafafa"/g)].length, 5);
  assert.equal([...G.goalSVG('corners').matchAll(/fill="#fafafa"/g)].length, 9);
  assert.equal([...G.goalSVG('yellowCross').matchAll(/fill="#ffd400"/g)].length, 5);
});

test('case labels match the white corner direction and the middle edge destination in their first picture', () => {
  for (const recipe of G.STAGES.find(s => s.key === 'corners').recipes) {
    const start = G.lesson(recipe)[0].state;
    const sticker = L.FACELETS.findIndex((f, i) => f.pos.every(n => n === 1) && start[i] === L.FACE_INDEX.D);
    assert.equal(L.FACELETS[sticker].face, { right: 'R', front: 'F', top: 'U' }[recipe.id]);
  }
  for (const recipe of G.STAGES.find(s => s.key === 'belt').recipes) {
    const start = G.lesson(recipe)[0].state;
    const front = L.FACELETS.findIndex(f => f.face === 'F' && f.row === 0 && f.col === 1);
    const top = L.FACELETS.findIndex(f => f.face === 'U' && f.row === 2 && f.col === 1);
    assert.equal(start[front], L.FACE_INDEX.F, 'The edge must line up with the front centre');
    assert.equal(start[top], L.FACE_INDEX[recipe.id === 'right' ? 'R' : 'L']);
  }
});

test('all six starting colours produce real cube rotations with the correct opposite colour', () => {
  const opposite = { white: 'yellow', yellow: 'white', green: 'blue', blue: 'green', red: 'orange', orange: 'red' };
  const standard = ['white', 'red', 'green', 'yellow', 'orange', 'blue'];
  for (const base of G.NAMES) {
    const scheme = G.orientation(base);
    assert.equal(scheme.base, base);
    assert.equal(scheme.names[L.FACE_INDEX.D], base);
    assert.equal(scheme.top, opposite[base]);
    assert.equal(scheme.names[L.FACE_INDEX.U], opposite[base]);
    assert.equal(scheme.names[L.FACE_INDEX.F], scheme.front);
    assert.equal(new Set(scheme.names).size, 6);
    assert.ok(L.ORIENTATIONS.some(seq => {
      let names = standard;
      for (const rotation of seq) names = L.rotateFaces(names, rotation);
      return names.every((name, i) => name === scheme.names[i]);
    }), base + ' must rotate the whole cube without mirroring or swapping individual stickers');
    assert.equal([...G.goalSVG('cross', scheme.colours).matchAll(new RegExp('fill="' + G.HEX[base] + '"', 'g'))].length, 5);
    assert.equal([...G.goalSVG('yellowCross', scheme.colours).matchAll(new RegExp('fill="' + G.HEX[scheme.top] + '"', 'g'))].length, 5);
    const svg = G.cubeSVG(L.solvedState(), null, null, scheme.colours);
    for (const face of ['U', 'F', 'R']) {
      const index = L.FACE_INDEX[face] * 9 + 4;
      const fill = svg.match(new RegExp('data-facelet="' + index + '"[^>]*fill="([^"]+)"'))[1];
      assert.equal(fill, G.HEX[scheme.names[L.FACE_INDEX[face]]]);
    }
  }
  for (const invalid of [null, '', 'purple', 'WHITE']) assert.throws(() => G.orientation(invalid));
});

test('colour choices recolour the diagrams without changing their moves or arrow geometry', () => {
  const original = G.COLOURS.slice();
  for (const stage of G.STAGES) for (const recipe of stage.recipes) {
    const frames = G.lesson(recipe);
    for (const base of G.NAMES) for (const frame of frames) {
      const standard = G.cubeSVG(frame.state, frame.move);
      const custom = G.cubeSVG(frame.state, frame.move, null, G.orientation(base).colours);
      const geometry = svg => svg.replace(/fill="#[a-fA-F0-9]+"/g, 'fill="colour"');
      assert.equal(geometry(custom), geometry(standard));
    }
  }
  assert.deepEqual(G.COLOURS, original);
});

test('both languages describe the chosen base and opposite colour throughout every manual case', () => {
  const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
  const context = { module: { exports: {} }, document: { querySelectorAll: () => [], documentElement: {} }, localStorage: { getItem: () => null, setItem() {} } };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'lang.js'), 'utf8'), context);
  const lang = context.module.exports;
  const keys = G.STAGES.flatMap(stage => [
    'guide.' + stage.key + '.title', 'guide.' + stage.key + '.setup', 'steps.' + stage.key + '.note',
    ...stage.recipes.flatMap(recipe => ['steps.' + stage.key + '.' + recipe.id, 'steps.' + stage.key + '.' + recipe.id + '.note'])
  ]);
  for (const locale of ['vi', 'en']) {
    lang.set(locale);
    const custom = G.schemeForCentres({ D: 'blue', U: 'red', F: 'yellow', R: 'green', B: 'white', L: 'orange' });
    for (const scheme of G.NAMES.map(base => G.orientation(base)).concat(custom)) {
      const base = scheme.base, vars = {};
      for (const role of ['base', 'top', 'front']) {
        vars[role] = lang.colour(scheme[role]);
        vars[role + 'Title'] = vars[role][0].toUpperCase() + vars[role].slice(1);
      }
      for (const key of keys) {
        const text = lang.t(key, vars);
        assert.notEqual(text, key);
        assert.doesNotMatch(text, /\{\w+\}/, locale + ': ' + key);
        if (base === 'green') assert.doesNotMatch(text, locale === 'vi' ? /trắng|vàng/i : /white|yellow/i, key);
      }
      assert.ok(lang.t('guide.cross.title', vars).toLowerCase().includes(vars.base));
      assert.ok(lang.t('guide.yellowCross.title', vars).toLowerCase().includes(vars.top));
    }
  }
});

test('explicit face centres accept all unique colour layouts without inferring opposite or front colours', () => {
  function permutations(values) {
    if (!values.length) return [[]];
    return values.flatMap((value, i) => permutations(values.filter((_, n) => i !== n)).map(rest => [value, ...rest]));
  }
  let count = 0;
  for (const names of permutations(G.NAMES)) {
    const centres = Object.fromEntries(L.FACE_ORDER.map((face, i) => [face, names[i]]));
    const scheme = G.schemeForCentres(centres);
    assert.deepEqual(scheme.names, names);
    assert.equal(scheme.base, centres.D);
    assert.equal(scheme.top, centres.U);
    assert.equal(scheme.front, centres.F);
    assert.deepEqual(scheme.colours, names.map(name => G.HEX[name]));
    count++;
  }
  assert.equal(count, 720);
  assert.equal(G.schemeForCentres({}), null);
  assert.equal(G.schemeForCentres({ D: 'blue', U: 'red', F: 'yellow' }), null);
  assert.throws(() => G.schemeForCentres({ D: 'blue', U: 'blue' }));
  assert.throws(() => G.schemeForCentres({ D: 'purple' }));
});

test('centre assignment leaves other faces empty until selected and swaps used colours when editing', () => {
  const first = G.assignCentre({}, 'D', 'blue');
  assert.equal(first.centres.D, 'blue');
  assert.ok(L.FACE_ORDER.filter(f => f !== 'D').every(f => first.centres[f] === null));
  assert.equal(first.swappedFace, null);
  assert.equal(G.schemeForCentres(first.centres), null);
  const partial = G.assignCentre(first.centres, 'F', 'blue');
  assert.equal(partial.centres.F, 'blue');
  assert.equal(partial.centres.D, null);
  assert.equal(partial.swappedFace, 'D');
  assert.equal(first.centres.D, 'blue', 'Do not mutate an earlier selection');
  const custom = Object.freeze({ D: 'blue', U: 'red', F: 'yellow', R: 'green', B: 'white', L: 'orange' });
  const edited = G.assignCentre(custom, 'F', 'red');
  assert.equal(edited.centres.F, 'red');
  assert.equal(edited.centres.U, 'yellow');
  assert.equal(edited.centres.D, 'blue');
  assert.equal(edited.swappedFace, 'U');
  assert.equal(new Set(Object.values(edited.centres)).size, 6);
  assert.equal(G.schemeForCentres(edited.centres).top, 'yellow');
  assert.equal(G.assignCentre(custom, 'D', 'blue').swappedFace, null);
  assert.throws(() => G.assignCentre(custom, 'X', 'red'));
  assert.throws(() => G.assignCentre(custom, 'F', 'purple'));
});

test('custom opposite colours appear in the goal images and every visible centre', () => {
  const centres = { D: 'blue', U: 'red', F: 'yellow', R: 'green', B: 'white', L: 'orange' };
  const scheme = G.schemeForCentres(centres);
  const svg = G.cubeSVG(L.solvedState(), null, null, scheme.colours);
  for (const face of ['U', 'F', 'R']) {
    const index = L.FACE_INDEX[face] * 9 + 4;
    assert.equal(svg.match(new RegExp('data-facelet="' + index + '"[^>]*fill="([^"]+)"'))[1], G.HEX[centres[face]]);
  }
  assert.equal([...G.goalSVG('cross', scheme.colours).matchAll(/fill="#1769d6"/g)].length, 5);
  assert.equal([...G.goalSVG('yellowCross', scheme.colours).matchAll(/fill="#e1372b"/g)].length, 5);
});

test("the cross is taught as two jobs, and a step's last picture is not a solved cube", () => {
  const keys = G.STAGES.map(stage => stage.key);
  assert.deepEqual(keys.slice(0, 2), ['daisy', 'cross'], 'gathering the petals comes before dropping them');
  const cross = G.STAGES[1];
  assert.equal(cross.recipes.length, 1, 'one move to remember, not a list of cases');
  assert.equal(cross.repeat, 4, 'and it is done once per edge');
  assert.ok(!G.STAGES.some(stage => stage.recipes.some(recipe => recipe.alg === 'D')),
    'turning the bottom layer slides finished arms off their centres');

  // The daisy lifts a piece out of a finished cube; the cross puts one back.
  const daisy = G.lesson(G.STAGES[0].recipes[0], G.STAGES[0].focus), petal = G.lesson(cross.recipes[0], cross.focus);
  assert.deepEqual(Array.from(petal[petal.length - 1].state), Array.from(L.solvedState()));
  for (const frames of [daisy, petal]) for (const frame of frames) {
    assert.equal(L.validate(frame.state).ok, true, 'a picture must be of a cube that can exist');
  }
  // Gathering a petal says nothing about which way its side colour points, and
  // the picture must not quietly line it up: that is the next step's whole job.
  const side = (frames) => {
    const last = frames.at(-1), front = L.FACELETS.findIndex(f => f.face === 'F' && f.col === 1 && f.row === 1);
    const piece = L.FACELETS.findIndex((f, i) => f.face === 'F' && !(f.col === 1 && f.row === 1) && last.focus(f, i));
    return piece < 0 ? null : { on: last.state[piece], centre: last.state[front] };
  };
  const gathered = side(daisy), dropped = side(petal);
  assert.ok(gathered && gathered.on !== gathered.centre, 'a gathered petal points any old way');
  assert.ok(dropped && dropped.on === dropped.centre, 'a dropped one has been lined up with its centre');

  // Every frame shows the watched piece and the centres, and nothing else: any
  // other sticker left in colour is the solved cube underneath showing through.
  const follow = G.watched('cross');
  assert.equal(follow.length, 2, 'the cross follows one edge, which has two stickers');
  for (const frames of [daisy, petal]) for (const frame of frames) {
    const lit = L.FACELETS.filter((f, i) => frame.focus(f, i));
    const centres = lit.filter(f => f.col === 1 && f.row === 1);
    assert.equal(centres.length, 6, 'the centres are always there to match against');
    assert.equal(lit.length - centres.length, 2, 'and the two stickers of the piece being moved');
  }
  const first = L.FACELETS.filter((f, i) => petal[0].focus(f, i) && f.face === 'F' && f.col === 1 && f.row === 2);
  assert.equal(first.length, 0, 'the slot it is about to drop into is empty until it lands');
  const last = L.FACELETS.filter((f, i) => petal.at(-1).focus(f, i) && f.face === 'U');
  assert.deepEqual(last.map(f => f.col + ',' + f.row), ['1,1'], 'and the top is bare once it has gone');
  assert.equal(G.lesson(G.STAGES[2].recipes[0], G.STAGES[2].focus)[0].focus, null,
    'a step with no watched piece yet is drawn whole');
});

test('a repeated step shows the face filling up, not one lucky picture', () => {
  const daisyGoal = G.goalSVG('daisy', G.COLOURS);
  assert.ok(daisyGoal.includes(G.COLOURS[0]), 'the top colour sits in the middle of the daisy');
  assert.ok(daisyGoal.includes(G.COLOURS[3]), 'with four petals of the starting colour');
  // A cell may now carry its own colour, so one face can show two.
  const twoColours = G.faceSVG([false, '#ff0000', false, '#ff0000', '#00ff00', '#ff0000', false, '#ff0000', false]);
  assert.equal((twoColours.match(/#ff0000/g) || []).length, 4);
  assert.equal((twoColours.match(/#00ff00/g) || []).length, 1);
  assert.equal((twoColours.match(/#aab2bf/g) || []).length, 4, 'the corners stay grey');
});

test('the pictures turn: which sides are drawn follows the angle, and the arrows follow with them', () => {
  assert.deepEqual(G.facing().sort(), ['F', 'R', 'U'], 'the view the page opens on');
  assert.deepEqual(G.facing({ rx: 24, ry: -32 }).sort(), ['D', 'F', 'R'], 'tipped up, the bottom comes into view');
  assert.deepEqual(G.facing({ rx: -24, ry: 148 }).sort(), ['B', 'L', 'U'], 'turned right round, the far side');
  for (const view of [undefined, { rx: 24, ry: -32 }, { rx: -70, ry: 115 }]) {
    assert.ok(G.facing(view).length >= 2 && G.facing(view).length <= 3, 'never more than three sides at once');
  }
  // The cross is built underneath, so the bottom has to be reachable at all.
  const under = G.cubeSVG(L.solvedState(), null, null, G.COLOURS, { rx: 24, ry: -32 });
  const bottom = L.FACELETS.map((f, i) => f.face === 'D' ? i : -1).filter(i => i >= 0);
  assert.ok(bottom.every(i => under.includes('data-facelet="' + i + '"')), 'every square of the bottom is drawn');

  // Arrows are rebuilt for the view, and still run the way the stickers do.
  for (const view of [undefined, { rx: 24, ry: -32 }, { rx: -40, ry: 70 }]) {
    for (const face of L.FACE_ORDER) for (const suffix of ['', "'"]) {
      const move = face + suffix, labels = Int8Array.from({ length: 54 }, (_, i) => i);
      const after = L.applyMoves(labels, [move]);
      for (const cue of G.cues(move, view)) {
        assert.ok(G.facing(view).includes(cue.face), 'no arrow on a side that is not drawn');
        assert.ok(cue.points.every(point => point.every(Number.isFinite)));
        if (cue.type !== 'strip') continue;
        const source = cue.cells[1], at = L.FACELETS.indexOf(source), dest = L.FACELETS[after.indexOf(at)];
        const from = G.project(source.pos, view), to = G.project(dest.pos, view);
        const run = [cue.points[1][0] - cue.points[0][0], cue.points[1][1] - cue.points[0][1]];
        assert.ok(run[0] * (to[0] - from[0]) + run[1] * (to[1] - from[1]) > 0, move + ' on ' + cue.face);
      }
    }
  }
});

test('the arrow round a turning face goes the way the face goes, on every side', () => {
  // Compare which way round each runs about the middle of the face, rather than
  // one local tangent: a 260 degree arc and a quarter turn are different lengths.
  const sense = (centre, a, b) => Math.sign((a[0] - centre[0]) * (b[1] - centre[1]) - (a[1] - centre[1]) * (b[0] - centre[0]));
  let seen = 0;
  for (const view of [undefined, { rx: 24, ry: -32 }, { rx: -40, ry: 70 }]) {
    for (const face of L.FACE_ORDER) for (const suffix of ['', "'"]) {
      const move = face + suffix;
      const ring = G.cues(move, view).find(cue => cue.type === 'ring');
      if (!ring) continue;
      seen++;
      const middle = L.FACELETS.find(f => f.face === face && f.col === 1 && f.row === 1);
      const hub = G.project(middle.pos, view);
      const labels = Int8Array.from({ length: 54 }, (_, i) => i), after = L.applyMoves(labels, [move]);
      const corner = L.FACELETS.findIndex(f => f.face === face && f.col === 0 && f.row === 0);
      const turned = sense(hub, G.project(L.FACELETS[corner].pos, view), G.project(L.FACELETS[after.indexOf(corner)].pos, view));
      // One short hop along the arc: a 260 degree sweep read as one angle flips sign.
      const drawn = sense(hub, ring.points[0], ring.points[1]);
      assert.notEqual(turned, 0, move + ': the corner has to visibly move');
      assert.equal(drawn, turned, move + ' arrow runs backwards');
    }
  }
  assert.ok(seen >= 6, 'several faces were actually checked, not none');
});
