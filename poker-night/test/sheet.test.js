/* Run with: node --test   (from the poker-night folder) */
'use strict';
// The count sheet behind a counting link, through the API's own router, with storage kept in memory.
const test = require('node:test');
const assert = require('node:assert/strict');
const api = require('../api/index.js');
const Core = require('../core.js');
const Photo = require('../api/photo.js');

function setup() {
  const store = new Core.MemoryStore();
  const req = async (method, path, body, extra) => {
    const r = await api.handle(Object.assign({
      method, path, body, cookies: {}, ip: '10.0.0.1', origin: 'https://pn.example', host: 'pn.example', contentType: 'application/json', secure: true,
    }, extra), store);
    return r.status === 200 ? Object.assign({ cookies: r.cookies }, r.body) : { status: r.status, code: r.body.error.code };
  };
  return { store, req };
}

// A $20 buy-in handed out as 10 × $0.10, 12 × $0.25, 6 × $1, 5 × $2; the host (not listed) and three friends.
const SHEET = {
  name: 'Friday Night', currency: '₪', buyIn: 2000, rate: null, display: 'cash',
  lines: [
    { id: 'c0', name: 'White', color: '#f1efe6', value: 10, perPlayer: 10 }, { id: 'c1', name: 'Red', color: '#c8372d', value: 25, perPlayer: 12 },
    { id: 'c2', name: 'Blue', color: '#2f5fb3', value: 100, perPlayer: 6 }, { id: 'c3', name: 'Green', color: '#2e8b57', value: 200, perPlayer: 5 },
  ],
  players: [{ pid: 'gomer00001', name: 'Omer', filled: false }, { pid: 'gdana00002', name: 'Dana', filled: true }, { pid: 'gnoa000003', name: 'Noa', filled: false }],
};
const sheet = (extra) => Object.assign({}, SHEET, extra);

test('a host with no account gets a count sheet under an id that can’t be guessed, good for 24 hours', async () => {
  const t = setup();
  const made = await t.req('POST', 'sheets', { sheet: SHEET });
  assert.match(made.id, /^[a-z0-9]{22}$/);
  assert.match(made.key, /^[a-z0-9]{24}$/);
  assert.notEqual(made.id, (await t.req('POST', 'sheets', { sheet: SHEET })).id);
  assert.deepEqual(made.counts, {});
  // Every key it keeps starts with pn:, and each one runs out a day later.
  const keys = Object.keys(t.store.data).filter((k) => k.indexOf(made.id) >= 0);
  assert.ok(keys.length > 0 && keys.every((k) => k.indexOf('pn:') === 0));
  keys.forEach((k) => {
    const left = t.store.data[k].x - Date.now();
    assert.ok(left > 86390 * 1000 && left <= 86400 * 1000, k + ' runs out in ' + left);
  });
  t.store.data[keys[0]].x = Date.now() - 1;
  assert.equal((await t.req('GET', 'sheets/' + made.id)).code, 'no_sheet');
});

test('the link shows the form what it needs to count, and nothing that belongs to the host', async () => {
  const t = setup();
  const made = await t.req('POST', 'sheets', { sheet: SHEET });
  const form = await t.req('GET', 'sheets/' + made.id);
  assert.deepEqual([form.name, form.currency, form.buyIn, form.rate, form.display], ['Friday Night', '₪', 2000, null, 'cash']);
  assert.deepEqual(form.lines, SHEET.lines);
  // Dana was counted by the host already; the others have not sent anything.
  assert.deepEqual(form.players, [{ pid: 'gomer00001', name: 'Omer', done: false }, { pid: 'gdana00002', name: 'Dana', done: true }, { pid: 'gnoa000003', name: 'Noa', done: false }]);
  assert.equal(form.scan, false);
  assert.equal(JSON.stringify(form).indexOf(made.key), -1);
  assert.equal((await t.req('GET', 'sheets/' + 'x'.repeat(22))).code, 'no_sheet');
});

test('a friend sends a count, may send it again, and the host’s phone gets the last one', async () => {
  const t = setup();
  const made = await t.req('POST', 'sheets', { sheet: SHEET });
  const send = (body) => t.req('POST', 'sheets/' + made.id + '/count', body);
  assert.deepEqual((await send({ pid: 'gomer00001', counts: { c0: 4, c1: 6, c2: 0, c3: 0 } })).ok, true);
  assert.deepEqual((await send({ pid: 'gomer00001', counts: { c0: 4, c1: 7, c3: '2', nope: 9 } })).ok, true);
  assert.deepEqual((await send({ pid: 'gnoa000003', amount: 3550 })).ok, true);
  // The form marks who has sent; the numbers themselves go to the host only.
  const form = await t.req('GET', 'sheets/' + made.id);
  assert.deepEqual(form.players.map((p) => p.done), [true, true, true]);
  assert.equal(JSON.stringify(form).indexOf('3550'), -1);
  const host = await t.req('POST', 'sheets', { id: made.id, key: made.key, sheet: SHEET });
  assert.deepEqual(host.counts.gomer00001.counts, { c0: 4, c1: 7, c2: 0, c3: 0 }); // the last one, cleaned up
  assert.equal(host.counts.gnoa000003.amount, 3550);
  assert.ok(host.counts.gomer00001.at > 0 && host.now >= host.counts.gomer00001.at);
  assert.equal(host.counts.gdana00002, undefined);
  // Not a player on the sheet, or nothing to count: refused.
  assert.equal((await send({ pid: 'gstranger1', counts: { c0: 1 } })).code, 'no_player');
  assert.equal((await send({ pid: 'gomer00001' })).code, 'bad_count');
  assert.equal((await send({ pid: 'gomer00001', amount: -5 })).code, 'bad_count');
});

test('only the phone that made a sheet can read its counts, change it or end it', async () => {
  const t = setup();
  const made = await t.req('POST', 'sheets', { sheet: SHEET });
  await t.req('POST', 'sheets/' + made.id + '/count', { pid: 'gomer00001', amount: 100 });
  assert.equal((await t.req('POST', 'sheets', { id: made.id, key: 'k'.repeat(24), sheet: SHEET })).code, 'not_yours');
  assert.equal((await t.req('POST', 'sheets', { id: made.id, sheet: SHEET })).code, 'not_yours');
  // The host renamed a player and counted Omer: the form follows, and the sheet keeps its day.
  const players = [{ pid: 'gomer00001', name: 'Omer', filled: true }, { pid: 'gdana00002', name: 'Dana K', filled: true }, { pid: 'gnoa000003', name: 'Noa', filled: false }];
  const again = await t.req('POST', 'sheets', { id: made.id, key: made.key, sheet: sheet({ players }) });
  assert.deepEqual([again.id, again.key], [made.id, made.key]);
  assert.deepEqual((await t.req('GET', 'sheets/' + made.id)).players.map((p) => [p.name, p.done]), [['Omer', true], ['Dana K', true], ['Noa', false]]);
  // The night is finished: the link ends with it.
  assert.equal((await t.req('POST', 'sheets', { id: made.id, key: made.key, closed: true })).closed, true);
  assert.equal((await t.req('GET', 'sheets/' + made.id)).code, 'no_sheet');
  assert.equal((await t.req('POST', 'sheets/' + made.id + '/count', { pid: 'gnoa000003', amount: 1 })).code, 'no_sheet');
  assert.equal((await t.req('POST', 'sheets', { id: made.id, key: made.key, sheet: SHEET })).code, 'no_sheet');
});

test('a sheet that is too big or makes no sense is refused, and so is making them too fast', async () => {
  const t = setup();
  const many = Array.from({ length: 15 }, (x, i) => ({ pid: 'g' + i, name: 'P' + i }));
  assert.equal((await t.req('POST', 'sheets', { sheet: sheet({ players: many }) })).code, 'bad_sheet');
  assert.equal((await t.req('POST', 'sheets', { sheet: sheet({ players: [] }) })).code, 'bad_sheet');
  assert.equal((await t.req('POST', 'sheets', { sheet: sheet({ players: [SHEET.players[0], SHEET.players[0]] }) })).code, 'bad_sheet');
  assert.equal((await t.req('POST', 'sheets', { sheet: sheet({ lines: Array.from({ length: 13 }, (x, i) => ({ id: 'c' + i, name: 'C', color: '#000000', value: 1, perPlayer: 1 })) }) })).code, 'bad_sheet');
  assert.equal((await t.req('POST', 'sheets', { sheet: sheet({ buyIn: 0 }) })).code, 'bad_sheet');
  assert.equal((await t.req('POST', 'sheets', {})).code, 'bad_sheet');
  // Text is trimmed to size rather than trusted.
  const long = await t.req('POST', 'sheets', { sheet: sheet({ name: 'N'.repeat(500), players: [{ pid: 'g1', name: 'x'.repeat(500) }] }) }, { ip: '10.0.0.2' });
  const form = await t.req('GET', 'sheets/' + long.id);
  assert.deepEqual([form.name.length, form.players[0].name.length], [40, 20]);
  // One address can make 30 sheets an hour; the 31st waits. Another address is not held up by it.
  const t2 = setup();
  for (let i = 0; i < 30; i++) assert.match((await t2.req('POST', 'sheets', { sheet: SHEET })).id, /^[a-z0-9]{22}$/);
  assert.equal((await t2.req('POST', 'sheets', { sheet: SHEET })).status, 429);
  assert.match((await t2.req('POST', 'sheets', { sheet: SHEET }, { ip: '10.0.0.9' })).id, /^[a-z0-9]{22}$/);
});

test('however many addresses ask, only so many sheets are made in a day', async () => {
  const t = setup();
  let last;
  for (let i = 0; i <= 2000; i++) last = await t.req('POST', 'sheets', { sheet: SHEET }, { ip: '10.1.' + (i >> 8) + '.' + (i & 255) });
  assert.equal(last.status, 429);
  assert.equal(Object.keys(t.store.data).filter((k) => k.indexOf('pn:sheet:') === 0).length, 2000);
});

test('a friend can scan from the link only when the host has an account, and it counts against the host', async () => {
  const t = setup();
  const before = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY = 'test-key';
  Photo._test.setClient({ beta: { messages: { create: async () => ({ stop_reason: 'end_turn', model: 'claude-opus-5-5', usage: {}, content: [{ type: 'text', text: JSON.stringify({ photo_ok: true, advice: '', stacks: [] }) }] }) } } });
  try {
    const photo = { image: 'A'.repeat(200), type: 'image/jpeg', width: 100, height: 100 };
    // No account behind the sheet: friends type.
    const plain = await t.req('POST', 'sheets', { sheet: SHEET });
    assert.equal((await t.req('GET', 'sheets/' + plain.id)).scan, false);
    assert.equal((await t.req('POST', 'photo/find', Object.assign({ sheet: plain.id }, photo))).code, 'no_scan');
    assert.equal((await t.req('POST', 'photo/find', photo)).code, 'signed_out');
    // The host signs up and sends a link: the same request from a friend with no account goes through.
    const signup = await t.req('POST', 'signup', { name: 'Dana', username: 'dana_host', password: 'correct horse' });
    const session = /pn_session=([^;]+)/.exec(signup.cookies[0])[1];
    const made = await t.req('POST', 'sheets', { sheet: SHEET }, { cookies: { pn_session: session } });
    assert.equal((await t.req('GET', 'sheets/' + made.id)).scan, true);
    assert.deepEqual((await t.req('POST', 'photo/find', Object.assign({ sheet: made.id }, photo))).stacks, []);
    // It is the host's daily allowance that was used.
    const hostId = await t.store.cmd('GET', Core.K.uname('dana_host'));
    const day = new Date().toISOString().slice(0, 10);
    assert.equal(await t.store.cmd('GET', 'pn:rl:photo:' + hostId + ':' + day), '1');
    // A link that has ended scans nothing.
    assert.equal((await t.req('POST', 'photo/find', Object.assign({ sheet: 'z'.repeat(22) }, photo))).code, 'no_sheet');
  } finally {
    Photo._test.setClient(null);
    if (before === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = before;
  }
});
