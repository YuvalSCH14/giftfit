/* Run with: node --test   (from the poker-night folder) */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Solver = require('../solver.js');
const Core = require('../core.js');

// face is the number printed on the chip, times 100.
const numbered = (rows) => rows.map(([id, count, number]) => ({ id, count, face: Math.round(number * 100) }));
const stackValue = (o) => o.lines.reduce((a, l) => a + l.value * l.perPlayer, 0);
const stackPoints = (o, chips) => o.lines.reduce((a, l) => a + (chips.find((c) => c.id === l.id).face / 100) * l.perPlayer, 0);

test('numbered chips keep their numbers; the app finds the rate', () => {
  const chips = numbered([['red', 100, 5], ['blue', 25, 10], ['green', 50, 25], ['black', 25, 100]]);
  const r = Solver.solveNumbers({ chips, players: 6, buyIn: 2000, reserve: 2, style: 'classic' });
  assert.equal(r.problem, null);
  const best = r.options[0];
  assert.equal(stackValue(best), 2000); // a stack is worth exactly the buy-in
  assert.equal(stackPoints(best, chips), best.points); // and exactly the points the rate says
  assert.equal(best.points, 20 * best.rate);
  for (const line of best.lines) {
    const chip = chips.find((c) => c.id === line.id);
    assert.equal(line.value * best.rate, chip.face); // each chip is worth its number at that rate
    assert.ok(line.perPlayer * 8 <= chip.count); // enough for six players plus two rebuys
  }
  assert.equal(best.smallBlind * best.rate, 500); // the small blind is the smallest chip: 5
  // every offer is a different rate
  assert.equal(new Set(r.options.map((o) => o.rate)).size, r.options.length);
});

test('tournament-style numbers work too', () => {
  const chips = numbered([['a', 100, 25], ['b', 100, 100], ['c', 50, 500], ['d', 50, 1000]]);
  const r = Solver.solveNumbers({ chips, players: 8, buyIn: 5000, reserve: 0, style: 'classic' });
  assert.equal(r.problem, null);
  for (const o of r.options) {
    assert.equal(stackValue(o), 5000);
    assert.equal(stackPoints(o, chips), o.points);
  }
});

test('numbers that are really money come out at one point to the unit', () => {
  const chips = numbered([['w', 100, 0.25], ['r', 100, 1], ['b', 50, 5]]);
  const r = Solver.solveNumbers({ chips, players: 5, buyIn: 2000, reserve: 1, style: 'classic' });
  assert.equal(r.problem, null);
  assert.ok(r.options.some((o) => o.rate === 1));
});

test('numbered chips say what is wrong', () => {
  const base = { players: 6, buyIn: 2000, reserve: 2, style: 'classic' };
  assert.equal(Solver.solveNumbers({ ...base, chips: numbered([['a', 100, 5], ['b', 100, 0]]) }).problem.code, 'missing-number');
  assert.equal(Solver.solveNumbers({ ...base, chips: numbered([['a', 100, 5], ['b', 100, 5]]) }).problem.code, 'duplicate-number');
  assert.equal(Solver.solveNumbers({ ...base, chips: [] }).problem.code, 'no-chips');
  // 20 chips cannot seat 6 with 2 stacks aside, but can with none
  const tight = Solver.solveNumbers({ ...base, chips: numbered([['a', 30, 1], ['b', 20, 5]]) });
  assert.equal(tight.problem.code, 'reserve');
  // one chip each for 30 players is never going to work
  const crowd = Solver.solveNumbers({ ...base, players: 30, reserve: 0, chips: numbered([['a', 40, 1], ['b', 40, 5]]) });
  assert.equal(crowd.problem.code, 'players');
  assert.ok(crowd.problem.maxPlayers >= 2 && crowd.problem.maxPlayers < 30);
});

test('a numbered split is fast enough to redo on every screen', () => {
  const chips = numbered([['a', 200, 1], ['b', 200, 5], ['c', 100, 10], ['d', 100, 25], ['e', 50, 100], ['f', 50, 500], ['g', 25, 1000]]);
  const start = Date.now();
  Solver.solveNumbers({ chips, players: 8, buyIn: 10000, reserve: 2, style: 'deep' });
  assert.ok(Date.now() - start < 1500, 'took ' + (Date.now() - start) + 'ms');
});

test('the solver without numbers is unchanged', () => {
  const r = Solver.solve({ chips: [{ id: 'w', count: 100 }, { id: 'r', count: 100 }, { id: 'b', count: 50 }, { id: 'g', count: 50 }], players: 6, buyIn: 2000, reserve: 2, style: 'classic' });
  assert.deepEqual(r.options[0].lines.map((l) => [l.value, l.perPlayer]), [[10, 10], [25, 12], [100, 6], [200, 5]]);
});

test('a game remembers the rate only when every chip is a whole number at it', async () => {
  const store = new Core.MemoryStore();
  let n = 0;
  const core = Core.createCore({ store, rid: (len) => ('g' + (n++).toString(36)).padEnd(len, '0').slice(0, len) });
  await store.cmd('SET', Core.K.user('me'), JSON.stringify({ id: 'me', username: '', name: 'You' }));
  const lines = [{ name: 'Red', color: '#c8372d', value: 20, perPlayer: 10 }, { name: 'Black', color: '#23272c', value: 400, perPlayer: 4 }, { name: 'Green', color: '#2e8b57', value: 100, perPlayer: 2 }];
  const make = async (rate) => (await core.handle('me', 'POST', 'games', { buyIn: 2000, lines, guests: ['B'], rate })).body;
  assert.equal((await make(25)).rate, 25); // 20c is 5 points, $4 is 100
  assert.equal((await make(7)).rate, null); // 20c would be 1.4 points
  assert.equal((await make(undefined)).rate, null);
  assert.equal((await make(1)).rate, null); // one point to the unit is just money
});

test('the version on the home screen and the offline cache agree', () => {
  const fs = require('node:fs'), path = require('node:path');
  const shown = /POKER_VERSION = '([^']+)'/.exec(fs.readFileSync(path.join(__dirname, '..', 'version.js'), 'utf8'))[1];
  const cache = /VERSION = 'poker-night-v([^']+)'/.exec(fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8'))[1];
  assert.equal(shown, cache);
});

// ── The host's own split ──
const plain = (rows) => rows.map(([id, count, per]) => ({ id, count, per }));

test('own split: round values that make the buy-in, fewest chips worth most', () => {
  const r = Solver.solveCounts({ chips: plain([['red', 300, 20], ['green', 100, 8], ['black', 50, 3]]), players: 6, buyIn: 2000, reserve: 0 });
  assert.equal(r.problem, null);
  const o = r.options[0];
  assert.equal(stackValue(o), 2000);
  assert.deepEqual(o.lines.map((l) => [l.id, l.perPlayer]), [['red', 20], ['green', 8], ['black', 3]]);
  assert.ok(o.lines[0].value < o.lines[1].value && o.lines[1].value < o.lines[2].value);
  assert.equal(o.smallBlind, o.lines[0].value);
  assert.equal(o.chipsPerPlayer, 31);
  assert.equal(o.tag, 'manual');
});

test('own split: a colour left at 0 is not used', () => {
  const r = Solver.solveCounts({ chips: plain([['white', 300, 0], ['red', 300, 20], ['blue', 100, 10]]), players: 4, buyIn: 1000 });
  assert.equal(r.problem, null);
  assert.deepEqual(r.options[0].lines.map((l) => l.id), ['red', 'blue']);
  assert.deepEqual(r.options[0].unused, ['white']);
  assert.equal(stackValue(r.options[0]), 1000);
});

test('own split: too many of a colour for the players and stacks kept aside', () => {
  const r = Solver.solveCounts({ chips: plain([['red', 100, 13], ['blue', 100, 5]]), players: 6, buyIn: 2000, reserve: 2 });
  assert.equal(r.problem.code, 'manual-short');
  assert.equal(r.problem.id, 'red');
  assert.equal(r.problem.max, 12); // 100 chips / 8 stacks
});

test('own split: no round values fit, so the nearest buy-in that does is offered', () => {
  const r = Solver.solveCounts({ chips: plain([['red', 300, 7], ['green', 100, 3]]), players: 6, buyIn: 2000 });
  assert.equal(r.problem.code, 'manual-no-values');
  const again = Solver.solveCounts({ chips: plain([['red', 300, 7], ['green', 100, 3]]), players: 6, buyIn: r.problem.near });
  assert.equal(again.problem, null); // and the offered buy-in really works
  assert.equal(stackValue(again.options[0]), r.problem.near);
});

test('own split: nothing chosen is a problem, not an empty game', () => {
  assert.equal(Solver.solveCounts({ chips: plain([['red', 300, 0]]), players: 6, buyIn: 2000 }).problem.code, 'manual-empty');
});

test('own split with numbered chips keeps the numbers and finds the rate', () => {
  const chips = [{ id: 'r', count: 100, per: 10, face: 500 }, { id: 'b', count: 100, per: 6, face: 2500 }];
  const r = Solver.solveCounts({ chips, players: 6, buyIn: 2000, numbers: true });
  assert.equal(r.problem, null);
  const o = r.options[0];
  assert.equal(stackValue(o), 2000);
  for (const l of o.lines) assert.equal(l.value * o.rate, chips.find((c) => c.id === l.id).face);
  assert.equal(o.points, 200);
  const off = Solver.solveCounts({ chips: [{ id: 'r', count: 100, per: 10, face: 500 }, { id: 'b', count: 100, per: 5, face: 2500 }], players: 6, buyIn: 2000, numbers: true });
  assert.equal(off.problem.code, 'manual-numbers'); // 175 points can't cost exactly 20 at a whole rate
  assert.ok(off.problem.near > 0);
});

test('own split: what the solver returns is a game the server accepts', async () => {
  const r = Solver.solveCounts({ chips: plain([['red', 300, 20], ['green', 100, 8], ['black', 50, 3]]), players: 2, buyIn: 2000 });
  const store = new Core.MemoryStore();
  const core = Core.createCore({ store, rid: (n) => 'x'.repeat(n) });
  await store.cmd('SET', Core.K.user('u1'), JSON.stringify({ id: 'u1', username: 'host', name: 'Host' }));
  const res = await core.handle('u1', 'POST', 'games', { buyIn: 2000, guests: ['Dana'], lines: r.options[0].lines.map((l) => ({ name: l.id, color: '#888888', value: l.value, perPlayer: l.perPlayer })) });
  assert.equal(res.status, 200);
  const g = res.body;
  assert.deepEqual(g.lines.map((l) => l.perPlayer), [20, 8, 3]);
  assert.equal(g.smallBlind, r.options[0].smallBlind);
});

test('own split keeps the given ranking even when counts do not follow value', () => {
  // The automatic $20 split: 10 White at 10c, 12 Red at 25c, 6 Blue at $1, 5 Green at $2.
  const chips = [['white', 300, 10, 0], ['red', 300, 12, 1], ['blue', 100, 6, 2], ['green', 100, 5, 3]].map(([id, count, per, rank]) => ({ id, count, per, rank }));
  const r = Solver.solveCounts({ chips, players: 6, buyIn: 2000 });
  assert.equal(r.problem, null);
  assert.deepEqual(r.options[0].lines.map((l) => [l.id, l.value]), [['white', 10], ['red', 25], ['blue', 100], ['green', 200]]);
});
