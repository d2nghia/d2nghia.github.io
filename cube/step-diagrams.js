/** Small SVG diagrams for the manual guide: no 3D DOM or animation loop. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./solver.js'));
  else root.CubeStepDiagrams = factory(root.CubeLib);
})(typeof self !== 'undefined' ? self : this, function (L) {
  'use strict';
  var HEX = { white: '#fafafa', yellow: '#ffd400', green: '#00a550', blue: '#1769d6', red: '#e1372b', orange: '#ff8400' };
  var NAMES = ['white', 'yellow', 'green', 'blue', 'red', 'orange'];
  // The renderer's default is retained for standalone figures. The manual UI
  // asks the child to choose, then supplies a physically rotated colour scheme.
  var COLOURS = ['#ffd400', '#ff8400', '#00a550', '#fafafa', '#e1372b', '#1769d6'];
  function centreNames(centres) {
    if (!centres || typeof centres !== 'object') throw new Error('Invalid centre colours');
    var names = L.FACE_ORDER.map(function (face) {
      var name = centres[face] == null ? null : centres[face];
      if (name !== null && NAMES.indexOf(name) < 0) throw new Error('Unknown centre colour');
      return name;
    });
    var filled = names.filter(function (name) { return name !== null; });
    if (new Set(filled).size !== filled.length) throw new Error('Repeated centre colour');
    return names;
  }
  function schemeForCentres(centres) {
    var names = centreNames(centres);
    if (names.indexOf(null) >= 0) return null;
    // Centre colours define the child's own cube. Do not infer opposites or
    // handedness from a standard factory colour scheme.
    return { base: centres.D, top: centres.U, front: centres.F, names: names, colours: names.map(function (name) { return HEX[name]; }) };
  }
  /**
   * The child's own cube held a different way up: the colour they want to start
   * with goes underneath and the other five follow it round. Their centres are
   * untouched — this is which way the cube is held, not a different cube.
   *
   * @param {object} centres face -> colour name, all six filled in
   * @param {string} base the colour to start with, on the bottom
   * @param {string} [keepFront] a colour to leave facing the child if it can be
   * @returns {object} the same shape as schemeForCentres, or null if it cannot
   */
  function schemeWithBase(centres, base, keepFront) {
    var names = centreNames(centres);
    if (names.indexOf(null) >= 0 || names.indexOf(base) < 0) return null;
    var fallback = null;
    for (var i = 0; i < L.ORIENTATIONS.length; i++) {
      var turned = names;
      L.ORIENTATIONS[i].forEach(function (rotation) { turned = L.rotateFaces(turned, rotation); });
      if (turned[L.FACE_INDEX.D] !== base) continue;
      var scheme = { base: base, top: turned[L.FACE_INDEX.U], front: turned[L.FACE_INDEX.F],
        names: turned, colours: turned.map(function (name) { return HEX[name]; }) };
      if (keepFront && scheme.front === keepFront) return scheme;
      if (!fallback) fallback = scheme;
    }
    return fallback;
  }
  /* The guide's whole state in a handful of characters, so a link can drop a
   * child, or whoever is working on the page, straight back where they were.
   *
   * Everything worth keeping is small: six faces each hold one of six colours
   * or none (7 values), the colour being solved first is one of the six or
   * none, which steps are open is ten bits, and the step on screen is one of
   * ten or none. That is one number, 7^6 * 7 * 1024 * 11 at the very most,
   * which is seven characters of base 36. No version marker and no checksum: a
   * link that does not decode cleanly is simply ignored, and the page opens at
   * step 1.
   */
  var STEPS = 10;
  function encodeGuide(state) {
    var digits = L.FACE_ORDER.map(function (face) {
      var at = NAMES.indexOf((state.centres || {})[face]);
      return at < 0 ? 0 : at + 1;
    });
    var code = digits.reduceRight(function (total, digit) { return total * 7 + digit; }, 0);
    var base = NAMES.indexOf(state.base) + 1;
    var open = (state.open || []).reduce(function (bits, step) {
      return step > 0 && step <= STEPS ? bits | (1 << (step - 1)) : bits;
    }, 0);
    var step = state.step > 0 && state.step <= STEPS ? state.step : 0;
    var number = ((code * 7 + base) * 1024 + open) * 11 + step;
    return number ? number.toString(36) : '';
  }
  function decodeGuide(text) {
    if (!/^[0-9a-z]{1,8}$/.test(text || '')) return null;
    var number = parseInt(text, 36);
    if (!(number >= 0) || number >= Math.pow(7, 6) * 7 * 1024 * 11) return null;
    var step = number % 11;
    var bits = Math.floor(number / 11) % 1024;
    var base = Math.floor(number / 11264) % 7;
    var code = Math.floor(number / 78848), centres = {}, seen = [], open = [];
    for (var bit = 0; bit < STEPS; bit++) if (bits & (1 << bit)) open.push(bit + 1);
    for (var i = 0; i < 6; i++) {
      var digit = code % 7;
      code = Math.floor(code / 7);
      if (!digit) continue;
      if (seen.indexOf(digit) >= 0) return null;   // one colour cannot be on two sides
      seen.push(digit);
      centres[L.FACE_ORDER[i]] = NAMES[digit - 1];
    }
    if (code) return null;
    var baseColour = base ? NAMES[base - 1] : null;
    if (baseColour && seen.indexOf(base) < 0) return null;  // a colour that is not on the cube
    return { centres: centres, base: baseColour, open: open, step: step };
  }
  function assignCentre(centres, face, colour) {
    if (L.FACE_ORDER.indexOf(face) < 0 || NAMES.indexOf(colour) < 0) throw new Error('Invalid centre choice');
    var names = centreNames(centres), next = {}, owner = null;
    L.FACE_ORDER.forEach(function (key, i) { next[key] = names[i]; if (key !== face && names[i] === colour) owner = key; });
    if (owner) next[owner] = next[face];
    next[face] = colour;
    return { centres: next, swappedFace: owner };
  }
  function orientation(base) {
    if (NAMES.indexOf(base) < 0) throw new Error('Unknown starting colour');
    var front = base === 'green' || base === 'blue' ? 'white' : 'green';
    var standard = ['white', 'red', 'green', 'yellow', 'orange', 'blue'];
    for (var i = 0; i < L.ORIENTATIONS.length; i++) {
      var names = standard.slice();
      L.ORIENTATIONS[i].forEach(function (rotation) { names = L.rotateFaces(names, rotation); });
      if (names[L.FACE_INDEX.D] === base && names[L.FACE_INDEX.F] === front) {
        return { base: base, top: names[L.FACE_INDEX.U], front: front, names: names, colours: names.map(function (name) { return HEX[name]; }) };
      }
    }
    throw new Error('No matching cube orientation');
  }
  var GEO = { U: ['y', 1, 1], D: ['y', -1, -1], R: ['x', 1, 1], L: ['x', -1, -1], F: ['z', 1, 1], B: ['z', -1, -1] };
  var AXIS = { x: 0, y: 1, z: 2 }, VISIBLE = ['F', 'R', 'U'];
  var STAGES = [
    // Two cards, because making the cross is two different jobs: gather the
    // edges on top where they can be seen, then drop them in one at a time.
    // The daisy starts from a cube that has been turned underneath, so the edge
    // coming up carries a side colour that does not match the face it lands on.
    // Lining that up is step 4's job, and the picture must not do it for free.
    { key: 'daisy', focus: 'cross', repeat: 4, recipes: [{ id: 'lift', alg: 'F2', forward: true, from: 'D' }] },
    { key: 'cross', focus: 'cross', repeat: 4, recipes: [{ id: 'petal', alg: 'F2' }] },
    { key: 'corners', recipes: [{ id: 'right', alg: "R U R'" }, { id: 'front', alg: "F' U' F" }, { id: 'top', alg: "R U2 R' U' R U R'" }] },
    { key: 'belt', recipes: [{ id: 'right', alg: "U R U' R' U' F' U F" }, { id: 'left', alg: "U' L' U L U F U' F'" }] },
    { key: 'yellowCross', recipes: [{ id: 'cross', alg: "F R U R' U' F'" }] },
    { key: 'yellowFace', recipes: [{ id: 'fish', alg: "R U R' U R U2 R'" }, { id: 'back', alg: "R U2 R' U' R U' R'" }] },
    { key: 'cornerPlace', recipes: [{ id: 'circle', alg: "R' F R' B2 R F' R' B2 R2" }, { id: 'back', alg: "R B' R F2 R' B R F2 R2" }] },
    { key: 'lastEdges', recipes: [{ id: 'circle', alg: "R U' R U R U R U' R' U' R2" }, { id: 'back', alg: "R2 U R U R' U' R' U' R' U R'" }] }
  ];
  function quarterTurns(alg) {
    return L.parse(alg).reduce(function (out, move) { return out.concat(move.endsWith('2') ? [move[0], move[0]] : [move]); }, []);
  }
  /* Which cubie a step is about, by where it belongs in model space. Every
   * frame is cut from a solved cube, so any sticker left showing that is not
   * part of this piece is the solved cube underneath coming through, and reads
   * as a face the child has somehow already finished. Only the watched piece,
   * wherever the turns have carried it to, and the centres it has to match. */
  var WATCH = { cross: [[0, -1, 1]] };
  function watched(focus) {
    var spots = WATCH[focus] || [];
    return L.FACELETS.reduce(function (out, f, i) {
      if (spots.some(function (spot) { return String(spot) === String(f.pos); })) out.push(i);
      return out;
    }, []);
  }
  /* Frames for one recipe. The cube is normally turned backwards through the
   * moves first, so the last frame is the piece arriving where it belongs. A
   * forward recipe starts from the finished cube and lifts a piece out of it,
   * which is what gathering the daisy looks like. Each frame carries the mask
   * that keeps it honest, following the watched piece as it travels. */
  function lesson(recipe, focus) {
    var moves = quarterTurns(recipe.alg), frames = [], spots = watched(focus);
    var opening = recipe.forward ? (recipe.from ? L.parse(recipe.from) : []) : L.inverse(moves);
    var state = L.applyMoves(L.solvedState(), opening);
    var labels = L.applyMoves(Int8Array.from({ length: 54 }, function (_, i) { return i; }), opening);
    // Backwards, the piece is the one that will be home at the end; forwards,
    // it is whichever piece is sitting in that place to begin with.
    var follow = recipe.forward ? spots.map(function (at) { return labels[at]; }) : spots;
    function mask() {
      if (!follow.length) return null;
      var here = {};
      labels.forEach(function (label, at) { if (follow.indexOf(label) >= 0) here[at] = true; });
      return function (f, i) { return !!here[i] || (f.col === 1 && f.row === 1); };
    }
    moves.forEach(function (move) {
      frames.push({ state: state, move: move, focus: mask() });
      state = L.applyMoves(state, [move]);
      labels = L.applyMoves(labels, [move]);
    });
    frames.push({ state: state, move: null, focus: mask() });
    return frames;
  }
  /* The diagrams are drawn by hand rather than by the browser's 3D, so turning
   * the cube happens here: spin about the upright axis, then tip towards the
   * viewer. The two angles mean the same as they do on the live cube, and the
   * default is the view the page has always used. */
  var VIEW = { rx: -24, ry: -32 }, SCALE = 33;
  var FACE_AXIS = { U: [1, 1], D: [1, -1], R: [0, 1], L: [0, -1], F: [2, 1], B: [2, -1] };
  function turn(p, view) {
    var rx = (view ? view.rx : VIEW.rx) * Math.PI / 180, ry = (view ? view.ry : VIEW.ry) * Math.PI / 180;
    var cy = Math.cos(ry), sy = Math.sin(ry), cx = Math.cos(rx), sx = Math.sin(rx);
    var x = p[0] * cy + p[2] * sy, z = p[2] * cy - p[0] * sy;
    return [x, p[1] * cx + z * sx, z * cx - p[1] * sx];
  }
  function project(p, view) {
    var t = turn(p, view);
    return [100 + t[0] * SCALE, 91 - t[1] * SCALE];
  }
  function normal(face) { var a = FACE_AXIS[face], out = [0, 0, 0]; out[a[0]] = a[1]; return out; }
  /** Sides whose outward face is turned towards the viewer, so worth drawing. */
  function facing(view) {
    return ['U', 'D', 'F', 'B', 'R', 'L'].filter(function (face) { return turn(normal(face), view)[2] > 0.03; });
  }
  /** Where a sticker sits in space: its cubie, pushed out onto the face. */
  function stickerAt(f) { var a = FACE_AXIS[f.face], p = f.pos.slice(); p[a[0]] = a[1] * 1.5; return p; }
  function pair(p) { return p.map(function (v) { return Number(v.toFixed(2)); }).join(','); }
  function inPlane(axis) { return [0, 1, 2].filter(function (a) { return a !== axis; }); }
  function square(centre, axis, radius, view) {
    var other = inPlane(axis);
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(function (d) {
      var p = centre.slice();
      p[other[0]] += d[0] * radius; p[other[1]] += d[1] * radius;
      return pair(project(p, view));
    }).join(' ');
  }
  // Project the same model-space rotation tangents used by the live cube.
  function velocity(pos, axis, d) {
    return axis === 'x' ? [0, d * pos[2], -d * pos[1]] : axis === 'y' ? [-d * pos[2], 0, d * pos[0]] : [d * pos[1], -d * pos[0], 0];
  }
  function cues(move, view) {
    var geo = GEO[move[0]], d = geo[2] * (move.endsWith("'") ? -1 : 1), out = [];
    facing(view).forEach(function (face) {
      var cells = L.FACELETS.filter(function (f) { return f.face === face && f.pos[AXIS[geo[0]]] === geo[1]; });
      if (cells.length === 3) {
        var mid = cells[1], v = velocity(mid.pos, geo[0], d), a = project(mid.pos, view), b = project(mid.pos.map(function (n, i) { return n + v[i]; }), view);
        var direction = [b[0] - a[0], b[1] - a[1]], length = Math.hypot(direction[0], direction[1]);
        var centre = project(stickerAt(mid), view), unit = direction.map(function (n) { return n / length; });
        var start = centre.map(function (n, i) { return n - unit[i] * 20; }), end = centre.map(function (n, i) { return n + unit[i] * 20; });
        out.push({ face: face, type: 'strip', cells: cells, tangent: direction, points: [start, end], path: 'M' + pair(start) + ' L' + pair(end) });
      } else if (face === move[0]) {
        // Round the face itself. Which way round is read off the real motion
        // rather than assumed, so it holds for every side and every view.
        var axis = FACE_AXIS[face][0], flat = inPlane(axis), hub = normal(face).map(function (n) { return n * 1.5; });
        function ring(angle) {
          var p = hub.slice();
          p[flat[0]] += Math.cos(angle) * .95; p[flat[1]] += Math.sin(angle) * .95;
          return p;
        }
        var at = ring(0), step = velocity(at, geo[0], d), ahead = ring(.1);
        var sign = (ahead[flat[0]] - at[flat[0]]) * step[flat[0]] + (ahead[flat[1]] - at[flat[1]]) * step[flat[1]] >= 0 ? 1 : -1;
        var points = [];
        for (var i = 0; i <= 16; i++) points.push(project(ring((-150 + sign * i * 260 / 16) * Math.PI / 180), view));
        out.push({ face: face, type: 'ring', points: points, path: points.map(function (p, n) { return (n ? ' L' : 'M') + pair(p); }).join('') });
      }
    }); return out;
  }
  function arrow(path, points) {
    var end = points[points.length - 1], before = points[points.length - 2], dx = end[0] - before[0], dy = end[1] - before[1];
    var length = Math.hypot(dx, dy), ux = dx / length, uy = dy / length;
    var head = [end, [end[0] - ux * 9 - uy * 6, end[1] - uy * 9 + ux * 6], [end[0] - ux * 9 + uy * 6, end[1] - uy * 9 - ux * 6]];
    return '<path d="' + path + '" class="diagram-arrow-shadow"/><path d="' + path + '" class="diagram-arrow"/>' + '<polygon points="' + head.map(pair).join(' ') + '" class="diagram-arrowhead"/>';
  }
  function cubeSVG(state, move, mask, colours, view) {
    colours = colours || COLOURS;
    var geo = move && GEO[move[0]], shown = facing(view);
    var html = '<svg class="step-diagram" viewBox="0 0 200 186" aria-hidden="true" focusable="false">';
    shown.forEach(function (face) {
      var axis = FACE_AXIS[face][0];
      html += '<polygon points="' + square(normal(face).map(function (n) { return n * 1.5; }), axis, 1.5, view) + '" fill="#182231"/>';
      L.FACELETS.forEach(function (f, i) {
        if (f.face !== face) return;
        var moving = geo && f.pos[AXIS[geo[0]]] === geo[1], fill = !mask || mask(f, i) ? colours[state[i]] : '#aab2bf';
        html += '<polygon data-facelet="' + i + '" points="' + square(stickerAt(f), axis, .455, view) + '" fill="' + fill + '"' + (moving ? ' stroke="#9bfff0" stroke-width="2.3"' : '') + (geo && !moving ? ' opacity=".4"' : '') + '/>';
      });
    });
    if (move) cues(move, view).forEach(function (cue) { html += arrow(cue.path, cue.points); });
    return html + '</svg>';
  }
  function faceSVG(cells, colour) {
    var out = '<svg class="face-diagram" viewBox="0 0 66 66" aria-hidden="true" focusable="false">';
    // A cell is true for the step's own colour, false for grey, or a colour of
    // its own where one face shows two - a daisy is petals round a centre.
    cells.forEach(function (on, i) { out += '<rect x="' + (i % 3 * 22 + 1) + '" y="' + (Math.floor(i / 3) * 22 + 1) + '" width="20" height="20" rx="3" fill="' + (typeof on === 'string' ? on : on ? colour : '#aab2bf') + '" stroke="#586273" stroke-width=".6"/>'; });
    return out + '</svg>';
  }
  function goalSVG(key, colours) {
    colours = colours || COLOURS;
    if (key === 'daisy') {
      return faceSVG([false, colours[3], false, colours[3], colours[0], colours[3], false, colours[3], false]);
    }
    if (key === 'cross' || key === 'corners' || key === 'yellowCross' || key === 'yellowFace') {
      var cross = key === 'cross' || key === 'yellowCross';
      return faceSVG(Array.from({ length: 9 }, function (_, i) { return !cross || [1, 3, 4, 5, 7].indexOf(i) >= 0; }), key === 'cross' || key === 'corners' ? colours[3] : colours[0]);
    }
    return cubeSVG(L.solvedState(), null, key === 'belt' ? function (f) { return f.face !== 'U' && f.row >= 1; } : key === 'cornerPlace' ? function (f) { return f.face === 'U' || f.row === 0; } : null, colours);
  }
  return { STAGES: STAGES, COLOURS: COLOURS, NAMES: NAMES, HEX: HEX, schemeForCentres: schemeForCentres, schemeWithBase: schemeWithBase, encodeGuide: encodeGuide, decodeGuide: decodeGuide, assignCentre: assignCentre, orientation: orientation, quarterTurns: quarterTurns, lesson: lesson, cues: cues, project: project, cubeSVG: cubeSVG, faceSVG: faceSVG, goalSVG: goalSVG, watched: watched, facing: facing };
});
