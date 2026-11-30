/* Poker Night — chip split solver.
 * No page code in here: it runs in the browser (window.PokerSolver) and in Node (require).
 * All money is whole cents.
 */
(function (root) {
  'use strict';

  var MANTISSAS = [1, 2, 5, 10, 20, 25, 50]; // repeats every two decades: 0.01 … 0.50, 1 … 50, 100 …
  var TARGET_DEPTH = { deep: 200, classic: 100, fast: 50 };
  var MAX_COLOURS = 6; // more denominations than this on the table is a chore
  var MAX_PER_COLOUR = 40; // per player
  var KEEP = 14; // candidates worth a full solve

  function gcd(a, b) {
    while (b) {
      var t = a % b;
      a = b;
      b = t;
    }
    return a;
  }

  function ladder(lo, hi) {
    var out = [];
    for (var base = 1; base <= hi; base *= 100) {
      for (var i = 0; i < MANTISSAS.length; i++) {
        var v = MANTISSAS[i] * base;
        if (v >= lo && v <= hi) out.push(v);
      }
    }
    return out;
  }

  /* Score for holding c chips of the colour at position j of m (0 = smallest value). */
  function shapeTable(j, m, ratioUp, maxc) {
    var low, high, wLow;
    if (m === 1) {
      low = 20; high = 40; wLow = 20;
    } else if (j === 0) {
      low = Math.max(8, Math.min(12, 2 * ratioUp)); high = 20; wLow = 30;
    } else if (j === m - 1) {
      low = 2; high = 10; wLow = 14; // a single chip of a colour is not worth putting out
    } else {
      low = Math.max(5, Math.min(10, 1.5 * ratioUp)); high = 16; wLow = 18;
    }
    var table = new Float64Array(maxc + 1);
    for (var c = 0; c <= maxc; c++) {
      var s = 0.25 * Math.min(c, high); // a fuller hand feels better, up to a point
      if (c < low) s -= wLow * Math.pow((low - c) / low, 2);
      if (c > high) s -= 12 * Math.pow((c - high) / high, 2);
      table[c] = s;
    }
    return table;
  }

  /* Exact bounded knapsack: counts[j] in 1..caps[j], sum(counts*values) === target, best shape. */
  function bestCounts(values, caps, target) {
    var m = values.length;
    var g = 0, j, minSum = 0, maxSum = 0;
    for (j = 0; j < m; j++) {
      g = gcd(g, values[j]);
      minSum += values[j];
      maxSum += values[j] * caps[j];
    }
    if (target % g !== 0 || minSum > target || maxSum < target) return null;
    var S = target / g;
    var dp = new Float64Array(S + 1).fill(-Infinity);
    dp[0] = 0;
    var picks = [];
    for (j = 0; j < m; j++) {
      var w = values[j] / g;
      var maxc = Math.min(caps[j], MAX_PER_COLOUR, Math.floor(S / w));
      if (maxc < 1) return null;
      var ratioUp = j < m - 1 ? values[j + 1] / values[j] : 0;
      var table = shapeTable(j, m, ratioUp, maxc);
      var next = new Float64Array(S + 1).fill(-Infinity);
      var pick = new Int16Array(S + 1);
      for (var s = w; s <= S; s++) {
        var best = -Infinity, bestC = 0;
        var top = Math.min(maxc, Math.floor(s / w));
        for (var c = 1; c <= top; c++) {
          var prev = dp[s - c * w];
          if (prev === -Infinity) continue;
          var val = prev + table[c];
          if (val > best) {
            best = val;
            bestC = c;
          }
        }
        next[s] = best;
        pick[s] = bestC;
      }
      dp = next;
      picks.push(pick);
    }
    if (dp[S] === -Infinity) return null;
    var counts = new Array(m);
    var at = S;
    for (j = m - 1; j >= 0; j--) {
      counts[j] = picks[j][at];
      at -= counts[j] * (values[j] / g);
    }
    return { counts: counts, shape: dp[S] };
  }

  /* What we can know about a set of values before working out the counts. */
  function levelPenalty(values, target, wantDepth) {
    var m = values.length;
    var depth = target / (2 * values[0]);
    var pen = 14 * Math.abs(Math.log2(depth / wantDepth));
    for (var j = 1; j < m; j++) {
      var r = values[j] / values[j - 1];
      if (r > 5) pen += 5 * Math.min(3, Math.log(r / 5) / Math.log(2));
      if (r < 2) pen += 6;
      else if (r < 2.5) pen += 1.2; // neighbours only 2x apart blur together on the felt
    }
    pen += [0, 25, 8, 0, 0, 1.5, 4][Math.min(m, 6)];
    var lead = values[0];
    while (lead % 10 === 0) lead /= 10;
    if (lead === 2) pen += 7; // 2/4 or 0.20/0.40 blinds are a little odd
    var has20 = false, has25 = false;
    for (j = 0; j < m; j++) {
      var x = values[j];
      while (x % 100 === 0) x /= 100;
      if (x === 20) has20 = true;
      if (x === 25) has25 = true;
    }
    if (has20 && has25) pen += 6;
    return pen;
  }

  function subsets(pool, size, mustHave, minRatio, maxRatio, visit) {
    var chosen = [];
    (function walk(start) {
      if (chosen.length === size) {
        for (var k = 0; k < mustHave.length; k++) if (chosen.indexOf(mustHave[k]) < 0) return;
        visit(chosen.slice());
        return;
      }
      for (var i = start; i < pool.length; i++) {
        if (chosen.length) {
          var r = pool[i] / chosen[chosen.length - 1];
          if (r < minRatio) continue;
          if (r > maxRatio) break;
        }
        chosen.push(pool[i]);
        walk(i + 1);
        chosen.pop();
      }
    })(0);
  }

  /* One pass over every sensible value assignment. Returns scored results, best first. */
  function search(chips, players, buyIn, reserve, style, relaxed) {
    var stacks = players + reserve;
    var wantDepth = TARGET_DEPTH[style] || TARGET_DEPTH.classic;
    var locked = [], free = [];
    chips.forEach(function (c, i) {
      var item = { id: c.id, count: c.count, cap: Math.floor(c.count / stacks), order: i, lock: c.lock || 0 };
      (item.lock ? locked : free).push(item);
    });
    for (var i = 0; i < locked.length; i++) if (locked[i].cap < 1) return [];
    free = free.filter(function (c) { return c.cap >= 1; });
    free.sort(function (a, b) { return b.count - a.count || a.order - b.order; });

    var lockValues = locked.map(function (c) { return c.lock; }).sort(function (a, b) { return a - b; });
    var lo = relaxed ? buyIn / 4000 : buyIn / 800;
    var hi = relaxed ? buyIn : buyIn / 2;
    var startHi = relaxed ? buyIn / 4 : buyIn / 20;
    var pool = ladder(Math.max(1, Math.ceil(lo)), Math.floor(hi));
    lockValues.forEach(function (v) { if (pool.indexOf(v) < 0) pool.push(v); });
    pool.sort(function (a, b) { return a - b; });
    var minRatio = relaxed ? 1.01 : 2;
    var maxRatio = relaxed ? 100 : 10;

    var candidates = [];
    var maxSize = Math.max(locked.length, Math.min(locked.length + free.length, MAX_COLOURS));
    for (var size = Math.max(1, locked.length); size <= maxSize; size++) {
      subsets(pool, size, lockValues, minRatio, maxRatio, function (values) {
        if (!locked.length && values[0] > startHi) return;
        candidates.push({ values: values, pen: levelPenalty(values, buyIn, wantDepth) });
      });
    }
    candidates.sort(function (a, b) { return a.pen - b.pen; });

    var results = [];
    var floor = -Infinity; // score of the KEEP-th best so far
    for (var k = 0; k < candidates.length; k++) {
      var cand = candidates[k];
      if (100 - cand.pen + 3 < floor) break; // cannot beat what we already have
      var values = cand.values;
      var owners = new Array(values.length);
      var nextFree = 0;
      for (var j = 0; j < values.length; j++) {
        var lockedOwner = null;
        for (var q = 0; q < locked.length; q++) if (locked[q].lock === values[j]) lockedOwner = locked[q];
        owners[j] = lockedOwner || free[nextFree++];
      }
      var caps = owners.map(function (o) { return o.cap; });
      var fit = bestCounts(values, caps, buyIn);
      if (!fit) continue;
      var n = fit.counts.reduce(function (a, b) { return a + b; }, 0);
      var countPen = n < 25 ? (25 - n) * 0.8 : n > 60 ? (n - 60) * 0.4 : 0;
      var score = 100 - cand.pen - countPen + fit.shape - 0.25 * Math.min(n, 30);
      results.push({ values: values, owners: owners, counts: fit.counts, chips: n, score: score });
      if (results.length >= KEEP) {
        results.sort(function (a, b) { return b.score - a.score; });
        results.length = KEEP;
        floor = results[KEEP - 1].score;
      }
    }
    results.sort(function (a, b) { return b.score - a.score; });
    return results;
  }

  function toOption(r, chips, players, buyIn) {
    var used = {};
    var rebuys = Infinity;
    var lines = r.values.map(function (v, j) {
      var owner = r.owners[j];
      used[owner.id] = true;
      var leftover = owner.count - r.counts[j] * players;
      rebuys = Math.min(rebuys, Math.floor(leftover / r.counts[j]));
      return { id: owner.id, value: v, perPlayer: r.counts[j], leftover: leftover };
    });
    return {
      lines: lines,
      unused: chips.filter(function (c) { return !used[c.id]; }).map(function (c) { return c.id; }),
      smallBlind: r.values[0],
      bigBlind: r.values[0] * 2,
      depth: buyIn / (r.values[0] * 2),
      chipsPerPlayer: r.chips,
      rebuysCovered: rebuys,
      score: Math.max(0, Math.min(100, Math.round(r.score))),
      tag: 'best',
    };
  }

  function sameValues(a, b) {
    return a.values.length === b.values.length && a.values.every(function (v, i) {
      return v === b.values[i] && a.owners[i].id === b.owners[i].id;
    });
  }

  /* Best first, then alternatives that actually play differently. */
  function pickOptions(results) {
    if (!results.length) return [];
    var best = results[0];
    var picked = [best];
    var tags = ['best'];
    var wants = [
      function (r) { return r.values[0] !== best.values[0]; },
      function (r) {
        return picked.every(function (p) { return p.values[0] !== r.values[0] || p.values.length !== r.values.length; });
      },
      function () { return true; },
    ];
    wants.forEach(function (want) {
      if (picked.length >= 3) return;
      for (var i = 1; i < results.length; i++) {
        var r = results[i];
        if (r.score < best.score - 45) break;
        if (picked.some(function (p) { return sameValues(p, r); })) continue;
        if (!want(r)) continue;
        picked.push(r);
        var tag = 'alternative';
        if (r.values[0] < best.values[0]) tag = 'deeper';
        else if (r.values[0] > best.values[0]) tag = 'faster';
        else if (r.values.length < best.values.length) tag = 'simpler';
        else if (r.values.length > best.values.length) tag = 'more-colours';
        else if (r.chips > best.chips) tag = 'more-chips';
        else if (r.chips < best.chips) tag = 'fewer-chips';
        tags.push(tag);
        return;
      }
    });
    return picked.map(function (r, i) { return { result: r, tag: tags[i] }; });
  }

  function attempt(chips, players, buyIn, reserve, style) {
    var results = search(chips, players, buyIn, reserve, style, false);
    if (!results.length) results = search(chips, players, buyIn, reserve, style, true);
    return results;
  }

  function solve(input) {
    input = input || {};
    var chips = (Array.isArray(input.chips) ? input.chips : [])
      .map(function (c) {
        var lock = Math.round(Number(c.lock));
        return {
          id: c.id,
          count: Math.floor(Number(c.count)) || 0,
          lock: lock > 0 ? lock : 0,
        };
      })
      .filter(function (c) { return c.count > 0; });
    var players = Math.floor(Number(input.players));
    var buyIn = Math.round(Number(input.buyIn));
    var reserve = Math.max(0, Math.floor(Number(input.reserve)) || 0);
    var style = TARGET_DEPTH[input.style] ? input.style : 'classic';

    function fail(code, extra) {
      return { options: [], problem: Object.assign({ code: code }, extra || {}) };
    }
    if (!chips.length) return fail('no-chips');
    if (!(players >= 2)) return fail('few-players');
    if (!(buyIn > 0)) return fail('buy-in');

    var seen = {};
    for (var i = 0; i < chips.length; i++) {
      if (!chips[i].lock) continue;
      if (seen[chips[i].lock]) return fail('duplicate-lock');
      seen[chips[i].lock] = true;
    }

    var results = attempt(chips, players, buyIn, reserve, style);
    if (results.length) {
      var options = pickOptions(results).map(function (p) {
        var o = toOption(p.result, chips, players, buyIn);
        o.tag = p.tag;
        return o;
      });
      return { options: options, problem: null };
    }

    // Nothing fits. Work out the most useful thing to say.
    var hasLock = chips.some(function (c) { return c.lock; });
    if (hasLock) {
      var unlocked = chips.map(function (c) { return { id: c.id, count: c.count, lock: 0 }; });
      if (attempt(unlocked, players, buyIn, reserve, style).length) return fail('lock');
    }
    if (reserve > 0 && attempt(chips, players, buyIn, 0, style).length) {
      var fits = 0;
      for (var r = reserve - 1; r >= 1; r--) {
        if (attempt(chips, players, buyIn, r, style).length) {
          fits = r;
          break;
        }
      }
      return fail('reserve', { maxReserve: fits });
    }
    for (var n = Math.min(players - 1, 60); n >= 2; n--) {
      if (attempt(chips, n, buyIn, 0, style).length) return fail('players', { maxPlayers: n });
    }
    return fail('no-fit');
  }

  /* Fewest-ish payments: biggest debtor pays biggest winner until one side runs out. */
  function settle(nets) {
    var owed = [], owing = [];
    (nets || []).forEach(function (n) {
      var v = Math.round(Number(n.net)) || 0;
      if (v > 0) owed.push({ id: n.id, left: v });
      else if (v < 0) owing.push({ id: n.id, left: -v });
    });
    var byLeft = function (a, b) { return b.left - a.left; };
    var pays = [];
    while (owed.length && owing.length) {
      owed.sort(byLeft);
      owing.sort(byLeft);
      var amount = Math.min(owed[0].left, owing[0].left);
      pays.push({ from: owing[0].id, to: owed[0].id, amount: amount });
      owed[0].left -= amount;
      owing[0].left -= amount;
      if (!owed[0].left) owed.shift();
      if (!owing[0].left) owing.shift();
    }
    return pays;
  }

  /* Points per unit of money needed to show these cent values without decimals. */
  function pointsRatio(values) {
    if (values.every(function (v) { return v % 100 === 0; })) return 1;
    if (values.every(function (v) { return v % 10 === 0; })) return 10;
    return 100;
  }

  /* ── Chips with numbers printed on them ──────
   * The numbers are points, and they are what they are. What's open is the rate: how many points a
   * unit of money buys. Try every round rate at which each chip comes to a whole number of cents,
   * work out the best stack at that rate, and offer the rates that play best.
   */
  var RATES = [1, 2, 4, 5, 10, 20, 25, 40, 50, 100, 200, 250, 400, 500, 1000, 2000, 2500, 4000, 5000, 10000];

  /* chips: [{id, count, face}] where face is the printed number times 100. Best stack at one rate, or null. */
  function numberedAt(chips, rate, players, buyIn, reserve, style) {
    var stacks = players + reserve;
    var wantDepth = TARGET_DEPTH[style] || TARGET_DEPTH.classic;
    var items = [], most = 0, i, j;
    for (i = 0; i < chips.length; i++) {
      if (chips[i].face % rate !== 0) return null; // this chip would be a fraction of a cent
      var value = chips[i].face / rate;
      var cap = Math.floor(chips[i].count / stacks);
      if (cap < 1 || value > buyIn) continue; // too few to go round, or one chip is worth more than a whole stack
      items.push({ id: chips[i].id, count: chips[i].count, cap: cap, value: value });
      most += value * Math.min(cap, MAX_PER_COLOUR);
    }
    if (!items.length || most < buyIn) return null; // every chip on the table still isn't a buy-in
    items.sort(function (a, b) { return a.value - b.value; });
    var awkward = /^4/.test(String(rate)) ? 3 : 0; // 4 points to the unit is harder to do in your head than 5
    var best = null;
    for (var mask = 1; mask < (1 << items.length); mask++) {
      var picked = [];
      for (j = 0; j < items.length; j++) if (mask & (1 << j)) picked.push(items[j]);
      if (picked.length > MAX_COLOURS) continue;
      var values = picked.map(function (x) { return x.value; });
      var fit = bestCounts(values, picked.map(function (x) { return x.cap; }), buyIn);
      if (!fit) continue;
      var n = fit.counts.reduce(function (a, b) { return a + b; }, 0);
      var countPen = n < 25 ? (25 - n) * 0.8 : n > 60 ? (n - 60) * 0.4 : 0;
      var score = 100 - levelPenalty(values, buyIn, wantDepth) - countPen + fit.shape - 0.25 * Math.min(n, 30) - awkward;
      if (!best || score > best.score) best = { values: values, owners: picked, counts: fit.counts, chips: n, score: score, rate: rate };
    }
    return best;
  }

  function solveNumbers(input) {
    input = input || {};
    var all = (Array.isArray(input.chips) ? input.chips : []).map(function (c) {
      return { id: c.id, count: Math.floor(Number(c.count)) || 0, face: Math.round(Number(c.face)) || 0 };
    }).filter(function (c) { return c.count > 0; });
    var players = Math.floor(Number(input.players));
    var buyIn = Math.round(Number(input.buyIn));
    var reserve = Math.max(0, Math.floor(Number(input.reserve)) || 0);
    var style = TARGET_DEPTH[input.style] ? input.style : 'classic';
    var fail = function (code, extra) { return { options: [], problem: Object.assign({ code: code }, extra || {}) }; };
    if (!all.length) return fail('no-chips');
    if (!(players >= 2)) return fail('few-players');
    if (!(buyIn > 0)) return fail('buy-in');
    var seen = {};
    for (var i = 0; i < all.length; i++) {
      if (!(all[i].face > 0)) return fail('missing-number');
      if (seen[all[i].face]) return fail('duplicate-number');
      seen[all[i].face] = true;
    }
    var run = function (n, held) {
      var found = [];
      RATES.forEach(function (rate) {
        var r = numberedAt(all, rate, n, buyIn, held, style);
        if (r) found.push(r);
      });
      return found.sort(function (a, b) { return b.score - a.score; });
    };
    var results = run(players, reserve);
    if (results.length) {
      return {
        problem: null,
        options: results.slice(0, 3).map(function (r, k) {
          var o = toOption(r, all, players, buyIn);
          o.rate = r.rate; // points per unit of money
          o.points = (buyIn * r.rate) / 100; // points in one stack
          o.tag = k ? 'rate' : 'best';
          return o;
        }),
      };
    }
    if (reserve > 0 && run(players, 0).length) {
      var fits = 0;
      for (var held = reserve - 1; held >= 1; held--) if (run(players, held).length) { fits = held; break; }
      return fail('reserve', { maxReserve: fits });
    }
    for (var n = Math.min(players - 1, 60); n >= 2; n--) if (run(n, 0).length) return fail('players', { maxPlayers: n });
    return fail('numbers-no-fit');
  }

  /* ── The host's own split ──────────────────
   * The host says how many chips of each colour a player gets; this finds what each colour is
   * worth so that one stack is exactly the buy-in. Plain chips get round values (1, 2, 5, 10, 20,
   * 25, 50 …), the colour handed out least being worth most. Chips with numbers keep their numbers
   * and only the points per unit of money is worked out. */
  var MAX_MANUAL = 200; // chips of one colour per player, the same cap the server has

  /* Every way to give the counts (lowest value first) rising round values; visit(values, sum). */
  function valueSets(counts, top, visit) {
    var pool = ladder(1, top), m = counts.length, pick = [];
    (function walk(from, j, sum) {
      if (j === m) return visit(pick.slice(), sum);
      for (var i = from; i <= pool.length - (m - j); i++) {
        pick.push(pool[i]);
        walk(i + 1, j + 1, sum + counts[j] * pool[i]);
        pick.pop();
      }
    })(0, 0, 0);
  }

  /* How natural a set of values feels: blinds near the depth the game length asks for, and each
   * colour 2 to 5 times the one below it. Higher is better. */
  function valueScore(values, buyIn, style) {
    var want = TARGET_DEPTH[style] || 100, depth = buyIn / (values[0] * 2);
    var s = -Math.abs(Math.log(depth / want));
    for (var j = 1; j < values.length; j++) {
      var r = values[j] / values[j - 1];
      if (r > 5) s -= 0.6 * Math.log(r / 5);
    }
    return s;
  }

  function solveCounts(input) {
    input = input || {};
    var chips = (Array.isArray(input.chips) ? input.chips : []).map(function (c, i) {
      var rank = Number(c.rank);
      return { id: c.id, count: Math.floor(Number(c.count)) || 0, per: Math.floor(Number(c.per)) || 0, face: Math.round(Number(c.face)) || 0, at: i, rank: isFinite(rank) && c.rank != null ? rank : null };
    });
    var players = Math.floor(Number(input.players));
    var buyIn = Math.round(Number(input.buyIn));
    var reserve = Math.max(0, Math.floor(Number(input.reserve)) || 0);
    var style = TARGET_DEPTH[input.style] ? input.style : 'classic';
    var fail = function (code, extra) { return { options: [], problem: Object.assign({ code: code }, extra || {}) }; };
    if (!(players >= 2)) return fail('few-players');
    if (!(buyIn > 0)) return fail('buy-in');
    var used = chips.filter(function (c) { return c.per > 0; });
    if (!used.length) return fail('manual-empty');
    var stacks = players + reserve;
    for (var i = 0; i < used.length; i++) {
      var c = used[i], most = Math.min(MAX_MANUAL, Math.floor(c.count / stacks));
      if (c.per > most) return fail('manual-short', { id: c.id, max: most, per: c.per });
    }
    var values, extra = {};
    if (input.numbers) {
      var seen = {};
      for (i = 0; i < used.length; i++) {
        if (!(used[i].face > 0)) return fail('missing-number');
        if (seen[used[i].face]) return fail('duplicate-number');
        seen[used[i].face] = true;
      }
      used.sort(function (a, b) { return a.face - b.face; });
      // A stack holds sum(per × number) points; it must cost exactly the buy-in at a whole rate.
      var faces = used.reduce(function (a, x) { return a + x.per * x.face; }, 0);
      var rate = faces / buyIn;
      if (!(rate >= 1 && rate === Math.floor(rate) && used.every(function (x) { return x.face % rate === 0; }))) {
        // The buy-ins this split does make: one per whole rate that every number divides by.
        var g = used.reduce(function (a, x) { return gcd(a, x.face); }, 0), closest = 0;
        for (var k = 1; k <= g; k++) {
          if (g % k || faces % k) continue;
          var amount = faces / k;
          if (!closest || Math.abs(amount - buyIn) < Math.abs(closest - buyIn)) closest = amount;
        }
        return fail('manual-numbers', { points: faces / 100, near: closest });
      }
      values = used.map(function (x) { return x.face / rate; });
      extra = { rate: rate, points: (buyIn * rate) / 100 };
    } else {
      // Which colour is worth more than which: the ranking given (the automatic split's), else the
      // colour handed out least is worth most. Equal counts keep the chip set's order.
      var byPer = used.slice().sort(function (a, b) { return b.per - a.per || a.at - b.at; });
      var ranked = used.every(function (x) { return x.rank != null; })
        ? used.slice().sort(function (a, b) { return a.rank - b.rank || a.at - b.at; }) : null;
      var orders = ranked ? [ranked, byPer] : [byPer];
      var best = null, near = null, round = buyIn % 100 === 0 ? 100 : buyIn % 25 === 0 ? 25 : 1;
      // Values that step up 2 to 5 times are what a person would pick; only those are suggested.
      var sensible = function (v) { for (var j = 1; j < v.length; j++) { var r = v[j] / v[j - 1]; if (r < 2 || r > 5) return false; } return true; };
      for (var o = 0; o < orders.length && !best; o++) {
        valueSets(orders[o].map(function (x) { return x.per; }), buyIn * 2, function (v, sum) {
          if (sum === buyIn) {
            var sc = valueScore(v, buyIn, style);
            if (!best || sc > best.score) best = { values: v, score: sc, order: orders[o] };
          } else if (o === 0 && sum % round === 0 && sum <= buyIn * 2 && sensible(v)) {
            var gap = Math.abs(sum - buyIn);
            if (!near || gap < near.gap || (gap === near.gap && sum < near.sum)) near = { gap: gap, sum: sum };
          }
        });
      }
      if (!best) {
        // The one-tap fixes: the nearest buy-in this split makes, and the smallest change to one
        // colour (not the one the host just set) that makes this buy-in.
        var tweak = null;
        if (!input.noTweak) {
          for (var step = 1; step <= 5 && !tweak; step++) {
            for (var t = 0; t < used.length && !tweak; t++) {
              if (used[t].id === input.keep) continue;
              [-step, step].forEach(function (d) {
                if (tweak) return;
                var per = used[t].per + d;
                if (per < 0 || per > Math.min(MAX_MANUAL, Math.floor(used[t].count / stacks))) return;
                var trial = chips.map(function (x) { return x.id === used[t].id ? Object.assign({}, x, { per: per }) : x; });
                var r = solveCounts(Object.assign({}, input, { chips: trial, noTweak: true }));
                if (!r.problem) tweak = { id: used[t].id, per: per };
              });
            }
          }
        }
        return fail('manual-no-values', { near: near ? near.sum : 0, tweak: tweak });
      }
      used = best.order;
      values = best.values;
    }
    var rebuys = Infinity;
    var lines = used.map(function (x, j) {
      var leftover = x.count - x.per * players;
      rebuys = Math.min(rebuys, Math.floor(leftover / x.per));
      return { id: x.id, value: values[j], perPlayer: x.per, leftover: leftover };
    });
    var option = Object.assign({
      lines: lines,
      unused: chips.filter(function (x) { return !(x.per > 0); }).map(function (x) { return x.id; }),
      smallBlind: values[0], bigBlind: values[0] * 2, depth: buyIn / (values[0] * 2),
      chipsPerPlayer: used.reduce(function (a, x) { return a + x.per; }, 0),
      rebuysCovered: rebuys, score: 100, tag: 'manual',
    }, extra);
    return { options: [option], problem: null };
  }

  var api = { solve: solve, solveNumbers: solveNumbers, solveCounts: solveCounts, settle: settle, pointsRatio: pointsRatio };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PokerSolver = api;
})(typeof window !== 'undefined' ? window : globalThis);
