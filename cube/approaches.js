/**
 * The different ways this site can solve a cube. Each one takes the same
 * scrambled cube and returns its turns grouped into stages, like
 * CubeLib.solve, so the lesson can show any of them the same way.
 *
 *   layers  the beginner's method, one layer at a time (in solver.js)
 *   cfop    cross, first-two-layer pairs, then one algorithm to finish the
 *           top face (OLL) and one to put its pieces in place (PLL)
 *   short   a short computer solution, found with Kociemba's two-phase search
 *
 * Works in the browser (window.CubeApproaches) and in Node (module.exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./solver.js'));
  else root.CubeApproaches = factory(root.CubeLib);
})(typeof self !== 'undefined' ? self : this, function (L) {
  'use strict';
  var IDS = ['layers', 'cfop', 'short'];
  var U = L.FACE_INDEX.U, D = L.FACE_INDEX.D, F = L.FACE_INDEX.F, B = L.FACE_INDEX.B;
  var FACES = ['U', 'R', 'F', 'D', 'L', 'B'];
  // Three turns per face, so a turn's face is its index divided by three.
  var TURNS = [];
  FACES.forEach(function (f) { TURNS.push(f, f + '2', f + "'"); });
  function faceOfTurn(m) { return (m / 3) | 0; }
  /** Same face twice is one turn, and opposite faces only count in one order. */
  function redundant(m, prev) {
    if (prev < 0) return false;
    var f = faceOfTurn(m), p = faceOfTurn(prev);
    return f === p || (f % 3 === p % 3 && f < p);
  }

  /* ---------------- pieces ----------------
   * Every piece lists its reference sticker first: the one on the top or
   * bottom, or on the front or back for the middle layer. How far that sticker
   * is from the reference spot is the piece's twist or flip.
   */
  function faceOf(i) { return (i / 9) | 0; }
  function refFirst(piece) {
    function rank(i) { var f = faceOf(i); return f === U || f === D ? 0 : f === F || f === B ? 1 : 2; }
    var at = 0;
    piece.forEach(function (i, n) { if (rank(i) < rank(piece[at])) at = n; });
    return piece.slice(at).concat(piece.slice(0, at));
  }
  function has(face) { return function (piece) { return piece.some(function (i) { return faceOf(i) === face; }); }; }
  function belt(piece) { return !has(U)(piece) && !has(D)(piece); }
  function topFirst(pieces) {
    return pieces.filter(has(U)).concat(pieces.filter(has(D)), pieces.filter(belt)).map(refFirst);
  }
  // Corners: 0-3 top, 4-7 bottom. Edges: 0-3 top, 4-7 bottom, 8-11 middle.
  var CORNERS = topFirst(L.CORNERS), EDGES = topFirst(L.EDGES);
  var AT = new Array(54);
  [CORNERS, EDGES].forEach(function (pieces) {
    pieces.forEach(function (piece, p) { piece.forEach(function (i, k) { AT[i] = { p: p, k: k }; }); });
  });

  /** For each place after the turn: which place its piece came from, and the twist to take off. */
  function pieceMoves(pieces) {
    return TURNS.map(function (name) {
      var perm = L.MOVES[name];
      return pieces.map(function (piece) { return AT[perm[piece[0]]]; });
    });
  }
  var CORNER_MOVES = pieceMoves(CORNERS), EDGE_MOVES = pieceMoves(EDGES);

  /** Where every piece is and how it is turned: cp/ep hold the piece in each place. */
  function toPieces(state) {
    function read(pieces) {
      var homes = pieces.map(function (piece) { return piece.map(faceOf); });
      var at = [], turn = [];
      pieces.forEach(function (piece) {
        var colours = piece.map(function (i) { return state[i]; });
        var home = homes.findIndex(function (h) { return h.every(function (c) { return colours.indexOf(c) >= 0; }); });
        at.push(home);
        turn.push(colours.indexOf(homes[home][0]));
      });
      return { at: at, turn: turn };
    }
    var c = read(CORNERS), e = read(EDGES);
    return { cp: c.at, co: c.turn, ep: e.at, eo: e.turn };
  }

  /** How one piece travels: place * turns + twist, for each of the 18 turns. */
  function travel(moves, count, turns) {
    return moves.map(function (from) {
      var out = new Uint8Array(count * turns);
      from.forEach(function (src, to) {
        for (var k = 0; k < turns; k++) out[src.p * turns + k] = to * turns + (k - src.k + turns) % turns;
      });
      return out;
    });
  }
  var CORNER_TRAVEL = travel(CORNER_MOVES, 8, 3), EDGE_TRAVEL = travel(EDGE_MOVES, 12, 2);
  function whereIs(at, turn, turns, piece) { var p = at.indexOf(piece); return p * turns + turn[p]; }

  /* ================= CFOP ================= */

  /* ---- cross: the shortest way to all four bottom edges at once ---- */
  var crossDistance = null;
  function crossKey(e) { return ((e[0] * 24 + e[1]) * 24 + e[2]) * 24 + e[3]; }
  function crossTable() {
    if (crossDistance) return crossDistance;
    var table = new Uint8Array(24 * 24 * 24 * 24).fill(255);
    var queue = [crossKey([8, 10, 12, 14])];
    table[queue[0]] = 0;
    for (var head = 0; head < queue.length; head++) {
      var key = queue[head];
      var d = key % 24, c = ((key / 24) | 0) % 24, b = ((key / 576) | 0) % 24, a = (key / 13824) | 0;
      for (var m = 0; m < 18; m++) {
        var t = EDGE_TRAVEL[m], next = ((t[a] * 24 + t[b]) * 24 + t[c]) * 24 + t[d];
        if (table[next] !== 255) continue;
        table[next] = table[key] + 1;
        queue.push(next);
      }
    }
    crossDistance = table;
    return table;
  }
  function solveCross(state) {
    var table = crossTable(), cube = toPieces(state), out = [];
    var e = [4, 5, 6, 7].map(function (piece) { return whereIs(cube.ep, cube.eo, 2, piece); });
    while (table[crossKey(e)] > 0) {
      for (var m = 0; m < 18; m++) {
        var next = e.map(function (at) { return EDGE_TRAVEL[m][at]; });
        if (table[crossKey(next)] < table[crossKey(e)]) break;
      }
      out.push(TURNS[m]);
      e = next;
    }
    return out;
  }

  /* ---- pairs: a corner and its edge go in together ----
   * Built only from turns of the top and "open a side, turn the top, close the
   * side again", which is how the pairs are taught and never harms the cross.
   */
  var PAIRS = null;
  function pairTools() {
    if (PAIRS) return PAIRS;
    function step(names) {
      var ids = names.map(function (n) { return TURNS.indexOf(n); });
      function chain(tables) {
        return Uint8Array.from({ length: 24 }, function (_, at) {
          ids.forEach(function (m) { at = tables[m][at]; });
          return at;
        });
      }
      return { moves: names, cost: names.length, corner: chain(CORNER_TRAVEL), edge: chain(EDGE_TRAVEL) };
    }
    var tops = ['U', "U'", 'U2'], steps = tops.map(function (u) { return step([u]); });
    ['R', 'F', 'L', 'B'].forEach(function (f) {
      [[f, f + "'"], [f + "'", f]].forEach(function (door) {
        tops.forEach(function (u) { steps.push(step([door[0], u, door[1]])); });
      });
    });
    var slots = [4, 5, 6, 7].map(function (corner) {
      var sides = CORNERS[corner].map(faceOf);
      var edge = EDGES.findIndex(function (piece) {
        return belt(piece) && piece.every(function (i) { return sides.indexOf(faceOf(i)) >= 0; });
      });
      // Turns needed to put this pair home if no other pair mattered.
      var far = new Uint8Array(576).fill(255), rings = [[corner * 3 * 24 + edge * 2]];
      far[rings[0][0]] = 0;
      for (var cost = 0; cost < rings.length; cost++) (rings[cost] || []).forEach(function (key) {
        if (far[key] !== cost) return;
        steps.forEach(function (s) {
          var next = s.corner[(key / 24) | 0] * 24 + s.edge[key % 24];
          if (far[next] <= cost + s.cost) return;
          far[next] = cost + s.cost;
          (rings[far[next]] = rings[far[next]] || []).push(next);
        });
      });
      return { corner: corner, edge: edge, far: far };
    });
    PAIRS = { steps: steps, slots: slots };
    return PAIRS;
  }

  /** The fewest turns that put one more pair home and keep the finished ones. */
  function solvePair(state) {
    var tools = pairTools(), cube = toPieces(state), keep = [], open = [];
    tools.slots.forEach(function (slot) {
      var key = whereIs(cube.cp, cube.co, 3, slot.corner) * 24 + whereIs(cube.ep, cube.eo, 2, slot.edge);
      (slot.far[key] === 0 ? keep : open).push({ far: slot.far, key: key });
    });
    if (!open.length) return null;
    for (var limit = 1; limit <= 24; limit++) {
      for (var i = 0; i < open.length; i++) {
        var pairs = [open[i]].concat(keep), path = [];
        if (search(pairs.map(function (p) { return p.key; }), limit, false)) {
          return path.reduce(function (all, s) { return all.concat(s.moves); }, []);
        }
      }
    }
    return [];
    function search(keys, left, afterTop) {
      var far = 0;
      for (var n = 0; n < keys.length; n++) far = Math.max(far, pairs[n].far[keys[n]]);
      if (far > left) return false;
      if (far === 0) return true;
      for (var k = 0; k < tools.steps.length; k++) {
        var s = tools.steps[k], top = s.cost === 1;
        if (s.cost > left || (top && afterTop)) continue;
        path.push(s);
        if (search(keys.map(function (key) {
          return s.corner[(key / 24) | 0] * 24 + s.edge[key % 24];
        }), left - s.cost, top)) return true;
        path.pop();
      }
      return false;
    }
  }

  /* ---- the last layer: the standard 57 + 21 algorithms ---- */
  var OLL = [
    "R U2 R2 F R F' U2 R' F R F'", "F R U R' U' F' f R U R' U' f'",
    "f R U R' U' f' U' F R U R' U' F'", "f R U R' U' f' U F R U R' U' F'",
    "r' U2 R U R' U r", "r U2 R' U' R U' r'", "r U R' U R U2 r'", "r' U' R U' R' U2 r",
    "R U R' U' R' F R2 U R' U' F'", "R U R' U R' F R F' R U2 R'",
    "r U R' U R' F R F' R U2 r'", "F R U R' U' F' U F R U R' U' F'",
    "F U R U' R2 F' R U R U' R'", "R' F R U R' F' R F U' F'",
    "r' U' r R' U' R U r' U r", "r U r' R U R' U' r U' r'",
    "R U R' U R' F R F' U2 R' F R F'", "r U R' U R U2 r2 U' R U' R' U2 r",
    "M U R U R' U' M' R' F R F'", "r U R' U' M2 U R U' R' U' M'",
    "R U2 R' U' R U R' U' R U' R'", "R U2 R2 U' R2 U' R2 U2 R",
    "R2 D' R U2 R' D R U2 R", "r U R' U' r' F R F'", "F' r U R' U' r' F R",
    "R U2 R' U' R U' R'", "R U R' U R U2 R'", "r U R' U' M U R U' R'",
    "R U R' U' R U' R' F' U' F R U R'", "F R' F R2 U' R' U' R U R' F2",
    "R' U' F U R U' R' F' R", "L U F' U' L' U L F L'", "R U R' U' R' F R F'",
    "R U R2 U' R' F R U R U' F'", "R U2 R2 F R F' R U2 R'",
    "L' U' L U' L' U L U L F' L' F", "F R' F' R U R U' R'",
    "R U R' U R U' R' U' R' F R F'", "L F' L' U' L U F U' L'", "R' F R U R' U' F' U R",
    "R U R' U R U2 R' F R U R' U' F'", "R' U' R U' R' U2 R F R U R' U' F'",
    "f' L' U' L U f", "f R U R' U' f'", "F R U R' U' F'", "R' U' R' F R F' U R",
    "F' L' U' L U L' U' L U F", "F R U R' U' R U R' U' F'",
    "r U' r2 U r2 U r2 U' r", "r' U r2 U' r2 U' r2 U r'", "f R U R' U' R U R' U' f'",
    "R U R' U R U' B U' B' R'", "r' U' R U' R' U R U' R' U2 r", "r U R' U R U' R' U R U2 r'",
    "R U2 R2 U' R U' R' U2 F R F'", "r U r' U R U' R' U R U' R' r U' r'", "R U R' U' M' U R U' r'"
  ];
  var PLL = [
    "x R' U R' D2 R U' R' D2 R2 x'", "x R2 D2 R U R' D2 R U' R x'",
    "x' R U' R' D R U R' D' R U R' D R U' R' D' x", "R' U' F' R U R' U' R' F R2 U' R' U' R U R' U R",
    "R2 U R' U R' U' R U' R2 D U' R' U R D'", "R' U' R U D' R2 U R' U R U' R U' R2 D",
    "R2 U' R U' R U R' U R2 D' U R U' R' D", "R U R' U' D R2 U' R U' R' U R' U R2 D'",
    "M2 U M2 U2 M2 U M2", "R' U L' U2 R U' R' U2 R L", "R U R' F' R U R' U' R' F R2 U' R'",
    "R U R' U R U R' F' R U R' U' R' F R2 U' R' U2 R U' R'", "R' U R U' R' F' U' F R U R' F R' F' R U' R",
    "R U' R' U' R U R D R' U' R D' R' U2 R'", "R2 F R U R U' R' F' R U2 R' U2 R",
    "R U R' U' R' F R2 U' R' U' R U R' F'", "R U' R U R U R U' R' U' R2", "R2 U R U R' U' R' U' R' U R'",
    "R' U R' U' y R' F' R2 U' R' U R' F R F", "F R U' R' U' R U R' F' R U R' U' R' F R F'",
    "M' U M2 U M2 U M' U2 M2"
  ];

  function tidy(moves) {
    return L.tidyTurns(moves.map(function (m) { return { move: m, stage: '' }; })).map(function (t) { return t.move; });
  }
  // Turning two layers is turning the opposite one the other way and then the
  // whole cube, so every algorithm can be shown without turning the cube.
  var WHOLE = {
    r: ['L', 'x'], l: ['R', "x'"], f: ['B', 'z'], b: ['F', "z'"], u: ['D', 'y'], d: ['U', "y'"],
    M: ["L'", 'R', "x'"], E: ["D'", 'U', "y'"], S: ["F'", 'B', 'z'], x: ['x'], y: ['y'], z: ['z']
  };
  /** Rewrite an algorithm as plain face turns of a cube that is held still. */
  function plainTurns(text) {
    var frame = FACES.slice(), out = [];
    L.parse(text).forEach(function (token) {
      for (var n = token[1] === '2' ? 2 : token[1] === "'" ? 3 : 1; n > 0; n--) {
        (WHOLE[token[0]] || [token[0]]).forEach(function (part) {
          if (L.FACE_INDEX[part[0]] == null) frame = L.rotateFaces(frame, part);
          else out.push(frame[L.FACE_INDEX[part[0]]] + part.slice(1));
        });
      }
    });
    return tidy(out);
  }
  var lastLayer = null;
  function lastLayerAlgs() {
    return lastLayer || (lastLayer = { oll: OLL.map(plainTurns), pll: PLL.map(plainTurns) });
  }

  function topDone(state) {
    for (var i = 0; i < 9; i++) if (state[U * 9 + i] !== U) return false;
    return true;
  }
  /** The algorithm for this case, with the turns of the top that line it up. */
  function finish(state, algs, done, after) {
    var best = null, tops = [[], ['U'], ["U'"], ['U2']], ends = after ? tops : [[]];
    [[]].concat(algs).forEach(function (alg) {
      tops.forEach(function (before) {
        if (!alg.length && before.length) return;
        var reached = L.applyMoves(state, before.concat(alg));
        ends.forEach(function (end) {
          if (!done(L.applyMoves(reached, end))) return;
          var moves = tidy(before.concat(alg, end));
          if (!best || moves.length < best.length) best = moves;
        });
      });
    });
    return best;
  }

  function solveCfop(state) {
    var turns = [], now = new Int8Array(state);
    function add(stage, moves) {
      if (!moves) return false;
      moves.forEach(function (m) { turns.push({ move: m, stage: stage }); });
      now = L.applyMoves(now, moves);
      return true;
    }
    add('cross', solveCross(now));
    for (var pair = 0; pair < 4 && add('pairs', solvePair(now)); pair++);
    if (!add('yellowFace', finish(now, lastLayerAlgs().oll, topDone, false))) return null;
    if (!add('lastLayer', finish(now, lastLayerAlgs().pll, L.isSolved, true))) return null;
    return L.tidyTurns(turns);
  }

  /* ================= short computer solution =================
   * Phase one brings the cube to where only half turns of the sides are still
   * needed; phase two finishes from there. The tables take a moment to build,
   * so that waits until a child asks for this approach.
   */
  var PHASE_TWO = TURNS.map(function (_, m) { return m; }).filter(function (m) {
    return faceOfTurn(m) % 3 === 0 || m % 3 === 1;
  });
  var IN_PHASE_TWO = TURNS.map(function (_, m) { return PHASE_TWO.indexOf(m) >= 0; });
  var ALL_TURNS = TURNS.map(function (_, m) { return m; });
  var SLICES = 495;

  function rankPerm(list) {
    var rank = 0, n = list.length;
    for (var i = 0; i < n; i++) {
      var smaller = 0;
      for (var j = i + 1; j < n; j++) if (list[j] < list[i]) smaller++;
      rank = rank * (n - i) + smaller;
    }
    return rank;
  }
  function unrankPerm(rank, n) {
    var digits = [], rest = [], i;
    for (i = 1; i <= n; i++) { digits.unshift(rank % i); rank = (rank / i) | 0; rest.push(i - 1); }
    return digits.map(function (d) { return rest.splice(d, 1)[0]; });
  }
  // Twist and flip leave out the last piece: the others decide it.
  function rankTurns(turn, base) {
    var rank = 0;
    for (var i = 0; i < turn.length - 1; i++) rank = rank * base + turn[i];
    return rank;
  }
  function unrankTurns(rank, base, n) {
    var out = new Array(n), sum = 0;
    for (var i = n - 2; i >= 0; i--) { out[i] = rank % base; sum += out[i]; rank = (rank / base) | 0; }
    out[n - 1] = (base - sum % base) % base;
    return out;
  }

  var tables = null;
  function shortTables() {
    if (tables) return tables;
    var sliceOf = {}, masks = [];
    for (var mask = 0; mask < 4096; mask++) {
      var bits = 0;
      for (var b = 0; b < 12; b++) bits += (mask >> b) & 1;
      if (bits === 4) { sliceOf[mask] = masks.length; masks.push(mask); }
    }
    function moveTable(size, turns, unrank, move, rank) {
      var out = new Uint16Array(size * 18);
      for (var i = 0; i < size; i++) {
        var item = unrank(i);
        for (var n = 0; n < turns.length; n++) out[i * 18 + turns[n]] = rank(move(item, turns[n]));
      }
      return out;
    }
    function turned(moves, base) {
      return function (list, m) {
        return list.map(function (_, to) { var src = moves[m][to]; return (list[src.p] - src.k + base) % base; });
      };
    }
    function shifted(moves, offset) {
      return function (list, m) { return list.map(function (_, to) { return list[moves[m][to + offset].p - offset]; }); };
    }
    function perms(n) { return function (i) { return unrankPerm(i, n); }; }
    var t = {
      twist: moveTable(2187, ALL_TURNS, function (i) { return unrankTurns(i, 3, 8); }, turned(CORNER_MOVES, 3),
        function (l) { return rankTurns(l, 3); }),
      flip: moveTable(2048, ALL_TURNS, function (i) { return unrankTurns(i, 2, 12); }, turned(EDGE_MOVES, 2),
        function (l) { return rankTurns(l, 2); }),
      slice: moveTable(SLICES, ALL_TURNS, function (i) { return masks[i]; }, function (mask, m) {
        var out = 0;
        for (var to = 0; to < 12; to++) out |= ((mask >> EDGE_MOVES[m][to].p) & 1) << to;
        return out;
      }, function (mask) { return sliceOf[mask]; }),
      corners: moveTable(40320, PHASE_TWO, perms(8), shifted(CORNER_MOVES, 0), rankPerm),
      edges: moveTable(40320, PHASE_TWO, perms(8), shifted(EDGE_MOVES, 0), rankPerm),
      middle: moveTable(24, PHASE_TWO, perms(4), shifted(EDGE_MOVES, 8), rankPerm),
      sliceOf: sliceOf, sliceHome: sliceOf[0xf00]
    };
    /** Turns still needed for two of the numbers together, a lower bound for all. */
    function distances(big, small, smallSize, home, turns) {
      var out = new Uint8Array(big.length / 18 * smallSize).fill(255);
      var queue = new Uint32Array(out.length), tail = 1;
      queue[0] = home; out[home] = 0;
      for (var head = 0; head < tail; head++) {
        var key = queue[head], a = ((key / smallSize) | 0) * 18, b = (key % smallSize) * 18, cost = out[key] + 1;
        for (var n = 0; n < turns.length; n++) {
          var next = big[a + turns[n]] * smallSize + small[b + turns[n]];
          if (out[next] !== 255) continue;
          out[next] = cost;
          queue[tail++] = next;
        }
      }
      return out;
    }
    t.twistFar = distances(t.twist, t.slice, SLICES, t.sliceHome, ALL_TURNS);
    t.flipFar = distances(t.flip, t.slice, SLICES, t.sliceHome, ALL_TURNS);
    t.cornersFar = distances(t.corners, t.middle, 24, 0, PHASE_TWO);
    t.edgesFar = distances(t.edges, t.middle, 24, 0, PHASE_TWO);
    tables = t;
    return t;
  }

  // Counted in positions, not time, so the same cube always gets the same turns.
  // A long phase two costs more to rule out than trying another phase one.
  var PHASE_TWO_MOST = 10, GOOD_ENOUGH = 20, LOOK_AT_LEAST = 30000, LOOK_AT_MOST = 400000;

  function solveShort(state) {
    var t = shortTables(), cube = toPieces(state), path = [], best = null, looked = 0;
    var mask = 0;
    cube.ep.forEach(function (piece, at) { if (piece >= 8) mask |= 1 << at; });
    var twist = rankTurns(cube.co, 3), flip = rankTurns(cube.eo, 2), slice = t.sliceOf[mask];

    function enough() { return best && looked > (best.length <= GOOD_ENOUGH ? LOOK_AT_LEAST : LOOK_AT_MOST); }
    function phaseTwo(corners, edges, middle, left, depth) {
      var far = Math.max(t.cornersFar[corners * 24 + middle], t.edgesFar[edges * 24 + middle]);
      if (far > left) return false;
      if (far === 0) { best = path.slice(0, depth); return true; }
      looked++;
      for (var n = 0; n < PHASE_TWO.length; n++) {
        var m = PHASE_TWO[n];
        if (redundant(m, depth ? path[depth - 1] : -1)) continue;
        path[depth] = m;
        if (phaseTwo(t.corners[corners * 18 + m], t.edges[edges * 18 + m], t.middle[middle * 18 + m], left - 1, depth + 1)) return true;
      }
      return false;
    }
    function startPhaseTwo(depth) {
      var cp = cube.cp, ep = cube.ep;
      for (var i = 0; i < depth; i++) {
        cp = CORNER_MOVES[path[i]].map(function (src) { return cp[src.p]; });
        ep = EDGE_MOVES[path[i]].map(function (src) { return ep[src.p]; });
      }
      var corners = rankPerm(cp), edges = rankPerm(ep.slice(0, 8));
      var middle = rankPerm(ep.slice(8).map(function (piece) { return piece - 8; }));
      var most = best ? Math.min(best.length - 1 - depth, PHASE_TWO_MOST) : PHASE_TWO_MOST;
      for (var left = 0; left <= most; left++) if (phaseTwo(corners, edges, middle, left, depth)) return;
    }
    function phaseOne(twist, flip, slice, left, depth) {
      var far = Math.max(t.twistFar[twist * SLICES + slice], t.flipFar[flip * SLICES + slice]);
      if (far > left) return;
      looked++;
      if (left === 0) {
        // Ending on a phase two turn was already covered by a shorter phase one.
        if (!depth || !IN_PHASE_TWO[path[depth - 1]]) startPhaseTwo(depth);
        return;
      }
      for (var m = 0; m < 18 && !enough(); m++) {
        if (redundant(m, depth ? path[depth - 1] : -1)) continue;
        path[depth] = m;
        phaseOne(t.twist[twist * 18 + m], t.flip[flip * 18 + m], t.slice[slice * 18 + m], left - 1, depth + 1);
      }
    }
    for (var limit = 0; limit <= 20 && !enough() && !(best && limit >= best.length); limit++) {
      phaseOne(twist, flip, slice, limit, 0);
    }
    return best && L.tidyTurns(best.map(function (m) { return { move: TURNS[m], stage: 'short' }; }));
  }

  /**
   * Solve a legal cube with one of the approaches.
   * @param {string} id one of IDS
   * @param {Int8Array} state 54 face indices in URFDLB order
   * @returns {{ok:boolean, stages:{key:string, moves:string[]}[], moves:string[]}}
   */
  function solve(id, state) {
    if (id === 'layers') return L.solve(state);
    var turns = id === 'cfop' ? solveCfop(state) : id === 'short' ? solveShort(state) : null;
    if (!turns) return { ok: false, stages: [], moves: [] };
    var stages = [], moves = turns.map(function (turn) {
      var last = stages[stages.length - 1];
      if (!last || last.key !== turn.stage) stages.push(last = { key: turn.stage, moves: [] });
      last.moves.push(turn.move);
      return turn.move;
    });
    return { ok: L.isSolved(L.applyMoves(state, moves)), stages: stages, moves: moves };
  }

  return { IDS: IDS, solve: solve, OLL: OLL, PLL: PLL, plainTurns: plainTurns };
});
