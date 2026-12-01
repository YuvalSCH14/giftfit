/* Run with: node --test   (from the poker-night folder) */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Core = require('../core.js');

let seq = 0;
function setup() {
  const store = new Core.MemoryStore();
  const core = Core.createCore({ store, now: () => 1000 + seq++, rid: (n) => ('x' + (seq++).toString(36)).padEnd(n, '0').slice(0, n) });
  const addUser = async (id, username, name) => {
    await store.pipeline([
      ['SET', Core.K.user(id), JSON.stringify({ id, username, name, code: 'code' + id })],
      ['SET', Core.K.uname(username), id],
      ['SET', Core.K.code('code' + id), id],
    ]);
  };
  const call = async (uid, method, path, body) => {
    const r = await core.handle(uid, method, path, body);
    return r.status === 200 ? r.body : Object.assign(new Error(r.body.error.message), { status: r.status, code: r.body.error.code });
  };
  return { store, core, addUser, call };
}

// A $20 buy-in: 10 × $0.10, 12 × $0.25, 6 × $1, 5 × $2.
const LINES = [
  { name: 'White', color: '#f1efe6', value: 10, perPlayer: 10 },
  { name: 'Red', color: '#c8372d', value: 25, perPlayer: 12 },
  { name: 'Blue', color: '#2f5fb3', value: 100, perPlayer: 6 },
  { name: 'Green', color: '#2e8b57', value: 200, perPlayer: 5 },
];
const newGame = (extra) => Object.assign({ name: 'Friday', currency: '$', buyIn: 2000, lines: LINES }, extra);

async function threeFriends() {
  const t = setup();
  await t.addUser('a', 'dana', 'Dana');
  await t.addUser('b', 'omer', 'Omer');
  await t.addUser('c', 'noa', 'Noa');
  await t.call('a', 'POST', 'friends/add', { username: 'omer' });
  await t.call('b', 'POST', 'friends/accept', { id: 'a' });
  await t.call('c', 'POST', 'friends/link', { code: 'codea' });
  return t;
}

test('the memory store answers like Redis', async () => {
  const s = new Core.MemoryStore();
  assert.equal(await s.cmd('SET', 'k', 'v', 'NX'), 'OK');
  assert.equal(await s.cmd('SET', 'k', 'w', 'NX'), null);
  assert.equal(await s.cmd('GET', 'k'), 'v');
  assert.equal(await s.cmd('SADD', 's', 'a', 'b', 'a'), 2);
  assert.deepEqual((await s.cmd('SMEMBERS', 's')).sort(), ['a', 'b']);
  assert.equal(await s.cmd('HSET', 'h', 'f', '1', 'g', '2'), 2);
  assert.deepEqual(await s.cmd('HGETALL', 'h'), ['f', '1', 'g', '2']);
  assert.equal(await s.cmd('HGET', 'h', 'toString'), null);
  assert.equal(await s.cmd('INCR', 'n'), 1);
  assert.equal(await s.cmd('DEL', 'k', 's', 'nope'), 2);
  // It survives being saved as JSON, which is how the phone keeps it.
  const copy = new Core.MemoryStore(JSON.parse(JSON.stringify(s.data)));
  assert.equal(await copy.cmd('HGET', 'h', 'g'), '2');
});

test('a friend request needs a yes; an invite link does not', async () => {
  const t = setup();
  await t.addUser('a', 'dana', 'Dana');
  await t.addUser('b', 'omer', 'Omer');
  await t.addUser('c', 'noa', 'Noa');

  assert.equal((await t.call('a', 'POST', 'friends/add', { username: '@Omer' })).status, 'asked');
  assert.deepEqual((await t.call('b', 'GET', 'state')).requests.map((u) => u.name), ['Dana']);
  assert.deepEqual((await t.call('a', 'GET', 'state')).sent.map((u) => u.name), ['Omer']);
  assert.deepEqual((await t.call('a', 'GET', 'state')).friends, []);

  await t.call('b', 'POST', 'friends/accept', { id: 'a' });
  assert.deepEqual((await t.call('a', 'GET', 'state')).friends.map((u) => u.username), ['omer']);
  assert.deepEqual((await t.call('b', 'GET', 'state')).requests, []);

  assert.equal((await t.call('c', 'POST', 'friends/link', { code: 'codea' })).status, 'friends');
  assert.deepEqual((await t.call('a', 'GET', 'state')).friends.map((u) => u.name), ['Noa', 'Omer']);

  assert.equal((await t.call('a', 'POST', 'friends/add', { username: 'nobody' })).code, 'no_user');
  assert.equal((await t.call('a', 'POST', 'friends/add', { username: 'dana' })).code, 'self');
  assert.equal((await t.call('c', 'POST', 'friends/accept', { id: 'b' })).code, 'no_request');

  await t.call('a', 'POST', 'friends/remove', { id: 'b' });
  assert.deepEqual((await t.call('b', 'GET', 'state')).friends, []);
});

test('asking someone who already asked you makes you friends', async () => {
  const t = setup();
  await t.addUser('a', 'dana', 'Dana');
  await t.addUser('b', 'omer', 'Omer');
  await t.call('a', 'POST', 'friends/add', { username: 'omer' });
  assert.equal((await t.call('b', 'POST', 'friends/add', { username: 'dana' })).status, 'friends');
});

test('a shared game shows up for the friends in it, and only for them', async () => {
  const t = await threeFriends();
  const game = await t.call('a', 'POST', 'games', newGame({ friendIds: ['b', 'zzz'], guests: ['Yoni'] }));
  assert.deepEqual(game.players.map((p) => p.name), ['Dana', 'Omer', 'Yoni']);
  assert.equal(game.hostId, 'a');
  assert.equal(game.bigBlind, 20);

  assert.equal((await t.call('b', 'GET', 'state')).games.length, 1);
  assert.equal((await t.call('c', 'GET', 'state')).games.length, 0);
  assert.equal((await t.call('c', 'GET', 'games/' + game.id)).code, 'not_in_game');
  assert.equal((await t.call('b', 'GET', 'games/' + game.id)).name, 'Friday');
});

test('a game is refused when the chips do not add up to the buy-in, or the table is the wrong size', async () => {
  const t = await threeFriends();
  assert.equal((await t.call('a', 'POST', 'games', newGame({ buyIn: 2500, guests: ['Yoni'] }))).code, 'bad_chips');
  assert.equal((await t.call('a', 'POST', 'games', newGame())).code, 'too_few');
  const crowd = Array.from({ length: 14 }, (_, i) => 'Guest ' + i);
  assert.equal((await t.call('a', 'POST', 'games', newGame({ guests: crowd }))).code, 'too_many');
});

test('each player enters their own chips; the host can enter for anyone', async () => {
  const t = await threeFriends();
  const game = await t.call('a', 'POST', 'games', newGame({ friendIds: ['b'], guests: ['Yoni'] }));
  const act = (uid, body) => t.call(uid, 'POST', 'games/' + game.id + '/act', body);
  const guest = game.players[2].pid;

  // Omer rebuys for himself, but cannot touch Dana.
  assert.equal((await act('b', { type: 'rebuy', pid: 'b' })).players[1].rebuys, 1);
  assert.equal((await act('b', { type: 'rebuy', pid: 'a' })).code, 'not_yours');
  assert.equal((await act('b', { type: 'count', pid: guest, amount: 0 })).code, 'not_yours');
  assert.equal((await act('b', { type: 'close' })).code, 'host_only');

  // 4 stacks are out: $80. Dana ends with $50, Omer with $10, Yoni with $20.
  await act('a', { type: 'count', pid: 'a', counts: { c0: 20, c1: 24, c2: 12, c3: 15 } });
  assert.equal((await act('a', { type: 'close' })).code, 'not_counted');
  await act('b', { type: 'count', pid: 'b', counts: { c0: 10, c1: 12, c2: 6, c3: 0, junk: 5 } });
  const full = await act('a', { type: 'count', pid: guest, counts: { c0: 10, c1: 12, c2: 6, c3: 5 } });

  const r = Core.results(full);
  assert.equal(r.pot, 8000);
  assert.equal(r.diff, 0);
  assert.deepEqual(r.rows.map((x) => x.net), [3000, -3000, 0]);
  assert.deepEqual(r.payments, [{ from: 'b', to: 'a', amount: 3000 }]);
  assert.deepEqual(r.offs, []);

  const closed = await act('a', { type: 'close' });
  assert.equal(closed.status, 'done');
  assert.equal((await act('b', { type: 'rebuy', pid: 'b' })).code, 'closed');
  assert.equal((await act('a', { type: 'reopen' })).status, 'play');
});

test('a player can buy back in for an amount that is not the buy-in', async () => {
  const t = await threeFriends();
  const game = await t.call('a', 'POST', 'games', newGame({ friendIds: ['b'] }));
  const act = (uid, body) => t.call(uid, 'POST', 'games/' + game.id + '/act', body);

  // Omer puts in another $10 on top of his $20; it is not counted as a rebuy.
  const more = await act('b', { type: 'rebuy', pid: 'b', amount: 1000 });
  assert.deepEqual(more.players[1].adds, [1000]);
  assert.equal(more.players[1].rebuys, 0);
  assert.equal(Core.paidIn(more, more.players[1]), 3000);
  assert.equal(Core.paidIn(more, more.players[0]), 2000);

  // Only an amount above zero, in whole cents; and only for yourself unless you host.
  for (const amount of [0, -500, 12.5, 'ten', 1e7 + 1]) assert.equal((await act('b', { type: 'rebuy', pid: 'b', amount })).code, 'bad_amount');
  assert.equal((await act('b', { type: 'rebuy', pid: 'a', amount: 500 })).code, 'not_yours');
  // Exactly the buy-in is simply a rebuy.
  const same = await act('a', { type: 'rebuy', pid: 'b', amount: 2000 });
  assert.equal(same.players[1].rebuys, 1);
  assert.deepEqual(same.players[1].adds, [1000]);
  await act('a', { type: 'rebuy', pid: 'b', by: -1 });

  // A second one, then the first is taken back.
  await act('b', { type: 'rebuy', pid: 'b', amount: 700 });
  const dropped = await act('b', { type: 'rebuy', pid: 'b', drop: 1 });
  assert.deepEqual(dropped.players[1].adds, [1000]);
  assert.deepEqual((await act('b', { type: 'rebuy', pid: 'b', drop: 7 })).players[1].adds, [1000]);

  // $50 in the pot. Dana ends with $30 (5 extra Greens), Omer with $20.
  await act('a', { type: 'count', pid: 'a', counts: { c0: 10, c1: 12, c2: 6, c3: 10 } });
  const full = await act('b', { type: 'count', pid: 'b', counts: { c0: 10, c1: 12, c2: 6, c3: 5 } });
  const r = Core.results(full);
  assert.equal(r.pot, 5000);
  assert.equal(r.diff, 0);
  assert.deepEqual(r.rows.map((x) => x.paid), [2000, 3000]);
  assert.deepEqual(r.rows.map((x) => x.net), [1000, -1000]);
  assert.deepEqual(r.rows.map((x) => x.buys), [0, 1]);
  assert.deepEqual(r.rows.map((x) => x.extra), [0, 1000]);
  // Which chips the extra $10 was handed out in is not known, so no colour is called off.
  assert.deepEqual(r.offs, []);
  assert.deepEqual(r.payments, [{ from: 'b', to: 'a', amount: 1000 }]);
});

test('all-time standings add up every finished night for each player', async () => {
  const t = await threeFriends();
  const play = async (extra, amounts) => {
    const g = await t.call('a', 'POST', 'games', newGame(extra));
    const act = (body) => t.call('a', 'POST', 'games/' + g.id + '/act', body);
    for (let i = 0; i < g.players.length && amounts; i++) await act({ type: 'count', pid: g.players[i].pid, amount: amounts[i] });
    return amounts ? act({ type: 'close' }) : g;
  };
  // Night 1: Dana +$20, Omer -$20, Yoni even. Night 2: Dana -$10, Omer +$10. Night 3 is still being played.
  await play({ name: 'One', friendIds: ['b'], guests: ['Yoni'] }, [4000, 0, 2000]);
  await play({ name: 'Two', friendIds: ['b'] }, [1000, 3000]);
  await play({ name: 'Three', friendIds: ['b'] });

  const games = (await t.call('a', 'GET', 'state')).games;
  const list = Core.standings(games);
  assert.deepEqual(list.map((x) => x.name), ['Dana', 'Yoni', 'Omer']); // best first
  const [dana, yoni, omer] = list;
  assert.deepEqual([dana.key, dana.nights, dana.wins, dana.net, dana.won, dana.lost], ['a', 2, 1, { $: 1000 }, { $: 2000 }, { $: 1000 }]);
  assert.deepEqual([omer.key, omer.nights, omer.wins, omer.net, omer.won, omer.lost], ['b', 2, 1, { $: -1000 }, { $: 1000 }, { $: 2000 }]);
  assert.deepEqual([yoni.key, yoni.nights, yoni.wins, yoni.net, yoni.won, yoni.lost], ['guest:yoni', 1, 0, { $: 0 }, {}, {}]);
  // Each night a player was in, with what they made of it.
  assert.deepEqual(dana.games.map((x) => [x.name, x.net, x.currency, x.won]).sort(), [['One', 2000, '$', true], ['Two', -1000, '$', false]]);
  assert.deepEqual(yoni.games.map((x) => x.name), ['One']);
  assert.ok(dana.games.every((x) => x.id && x.createdAt));
  // Nothing finished, nothing to show.
  assert.deepEqual(Core.standings(games.filter((g) => g.status !== 'done')), []);
});

test('the people from past nights are remembered by name, most nights first; a seat nobody named is nobody', () => {
  const night = (createdAt, names) => ({
    id: 'n' + createdAt, createdAt, status: 'done',
    players: [{ pid: 'me', userId: 'me', name: 'You' }].concat(names.map((n, i) => (typeof n === 'string' ? { pid: 'g' + i, userId: null, name: n } : n))),
  });
  const noa = { pid: 'u1', userId: 'u1', name: 'Noa' };
  const r = Core.regulars([
    night(2, ['omer ', 'Gil', 'Guest', 'Player']),
    night(3, ['Omer', 'Dana', 'Player 4', noa]),
    night(1, ['OMER', 'Dana', 'Itay', 'player 12', noa]),
  ]);
  // One Omer however he was typed, spelled as on the latest night; Gil and Itay tie and go by name.
  assert.deepEqual(r.names, [
    { key: 'omer', name: 'Omer', nights: 3 }, { key: 'dana', name: 'Dana', nights: 2 },
    { key: 'gil', name: 'Gil', nights: 1 }, { key: 'itay', name: 'Itay', nights: 1 },
  ]);
  // Someone with an account is counted by the account, not by the name.
  assert.deepEqual(r.users, { me: 3, u1: 2 });
  assert.deepEqual(Core.regulars([]), { names: [], users: {} });
});

test('the counting round takes the host and the players without an account, in table order from where it is', async () => {
  const t = await threeFriends();
  // Seats: Dana (host), Omer (his own phone), then Yoni, Gil and Tal, who have no account.
  const game = await t.call('a', 'POST', 'games', newGame({ friendIds: ['b'], guests: ['Yoni', 'Gil', 'Tal'] }));
  const pid = (name) => game.players.find((p) => p.name === name).pid;
  const names = (g, from) => Core.toCount(g, from).map((p) => p.name);
  assert.deepEqual(names(game, null), ['Dana', 'Yoni', 'Gil', 'Tal']); // Omer counts for himself
  assert.deepEqual(names(game, pid('Gil')), ['Tal', 'Dana', 'Yoni']); // on round the table, then back to the top
  const act = (uid, body) => t.call(uid, 'POST', 'games/' + game.id + '/act', body);
  await act('a', { type: 'count', pid: pid('Tal'), amount: 0 });
  const later = await act('a', { type: 'count', pid: 'a', counts: {} });
  assert.deepEqual(names(later, pid('Gil')), ['Yoni']); // whoever is counted is passed over, however they were counted
  assert.deepEqual(names(later, pid('Yoni')), ['Gil']);
  const last = await act('a', { type: 'count', pid: pid('Yoni'), amount: 4000 });
  assert.deepEqual(names(last, pid('Yoni')), ['Gil']);
  assert.deepEqual(names(await act('a', { type: 'count', pid: pid('Gil'), amount: 0 }), pid('Gil')), []); // only Omer is left, and he is not the host's to count
});

test('a miscount says which colours are off', async () => {
  const t = await threeFriends();
  const game = await t.call('a', 'POST', 'games', newGame({ friendIds: ['b'] }));
  const act = (uid, body) => t.call(uid, 'POST', 'games/' + game.id + '/act', body);
  await act('a', { type: 'count', pid: 'a', counts: { c0: 20, c1: 24, c2: 12, c3: 9 } });
  const full = await act('b', { type: 'count', pid: 'b', counts: {} });
  const r = Core.results(full);
  assert.equal(r.diff, -200);
  assert.deepEqual(r.offs, [{ id: 'c3', name: 'Green', off: -1 }]);
  // Typing an amount instead replaces the chip count.
  const typed = await act('b', { type: 'count', pid: 'b', amount: 200 });
  assert.equal(Core.results(typed).diff, 0);
  assert.equal(typed.players[1].counts, null);
});

test('the host runs the table: add, rename, seats, dealer, remove, delete', async () => {
  const t = await threeFriends();
  const game = await t.call('a', 'POST', 'games', newGame({ friendIds: ['b'], guests: ['Yoni'] }));
  const act = (uid, body) => t.call(uid, 'POST', 'games/' + game.id + '/act', body);
  const guest = game.players[2].pid;

  let g = await act('a', { type: 'add', friendId: 'c' });
  assert.deepEqual(g.players.map((p) => p.name), ['Dana', 'Omer', 'Yoni', 'Noa']);
  assert.equal((await t.call('c', 'GET', 'state')).games.length, 1);
  assert.equal((await act('b', { type: 'add', guest: 'Sneaky' })).code, 'host_only');

  g = await act('a', { type: 'rename', pid: guest, name: '  Yonatan  ' });
  assert.equal(g.players[2].name, 'Yonatan');
  assert.equal((await act('a', { type: 'rename', pid: 'b', name: 'Loser' })).code, 'not_yours');

  g = await act('a', { type: 'seats', order: ['c', guest, 'b', 'a'] });
  assert.deepEqual(g.players.map((p) => p.pid), ['c', guest, 'b', 'a']);
  assert.equal((await act('a', { type: 'seats', order: ['c', 'c', 'b', 'a'] })).code, 'bad_seats');

  g = await act('a', { type: 'dealer', pid: 'c' });
  assert.equal(g.dealer, 'c');
  assert.deepEqual(await act('c', { type: 'remove', pid: 'c' }), { left: true }); // Noa leaves
  g = await t.call('a', 'GET', 'games/' + game.id);
  assert.equal(g.dealer, null);
  assert.equal(g.players.length, 3);
  assert.equal((await t.call('c', 'GET', 'state')).games.length, 0);
  assert.equal((await act('a', { type: 'remove', pid: 'a' })).code, 'host_stays');

  assert.deepEqual(await act('a', { type: 'delete' }), { deleted: true });
  assert.equal((await t.call('b', 'GET', 'state')).games.length, 0);
});

test('a game link lets someone sit down and makes them the host’s friend', async () => {
  const t = setup();
  await t.addUser('a', 'dana', 'Dana');
  await t.addUser('d', 'maya', 'Maya');
  const game = await t.call('a', 'POST', 'games', newGame({ guests: ['Yoni'] }));
  assert.equal((await t.call('d', 'POST', 'games/' + game.id + '/join', { code: 'wrong' })).code, 'no_game');
  const joined = await t.call('d', 'POST', 'games/' + game.id + '/join', { code: game.code });
  assert.deepEqual(joined.players.map((p) => p.name), ['Dana', 'Yoni', 'Maya']);
  assert.deepEqual((await t.call('a', 'GET', 'state')).friends.map((u) => u.name), ['Maya']);
});

test('the results count the chips handed out against the chips that came back, when both can be known', async () => {
  const t = await threeFriends();
  const game = await t.call('a', 'POST', 'games', newGame({ friendIds: ['b'], guests: ['Yoni'] }));
  const act = (uid, body) => t.call(uid, 'POST', 'games/' + game.id + '/act', body);
  const guest = game.players.find((p) => !p.userId).pid;
  // Nothing to say until everyone is counted.
  assert.equal(Core.results(game).chips, null);
  // Four stacks of 33 chips went out: three players and one rebuy.
  await act('a', { type: 'rebuy', pid: 'a', by: 1 });
  await act('a', { type: 'count', pid: 'a', counts: { c0: 20, c1: 24, c2: 12, c3: 10 } });
  await act('b', { type: 'count', pid: 'b', counts: { c0: 15, c1: 12, c2: 6, c3: 0 } });
  const all = await act('a', { type: 'count', pid: guest, counts: { c0: 5, c1: 12, c2: 6, c3: 10 } });
  const r = Core.results(all);
  assert.deepEqual(r.offs, []);
  assert.deepEqual(r.chips, { out: 132, counted: 132 });
  // One Green short: the totals show it too.
  const short = await act('a', { type: 'count', pid: guest, counts: { c0: 5, c1: 12, c2: 6, c3: 9 } });
  assert.deepEqual(Core.results(short).chips, { out: 132, counted: 131 });
  // A typed amount hides which chips someone held, so there is no chip total to give.
  const typed = await act('b', { type: 'count', pid: 'b', amount: 1050 });
  assert.equal(Core.results(typed).chips, null);
  // Back to chips, then someone comes back in for another amount: the chips handed over for it aren't known.
  await act('b', { type: 'count', pid: 'b', counts: { c0: 15, c1: 12, c2: 6, c3: 0 } });
  const extra = await act('a', { type: 'rebuy', pid: guest, amount: 500 });
  assert.equal(Core.results(extra).chips, null);
});

test('without an account the same rules run for one phone, minus friends', async () => {
  const t = setup();
  await t.store.cmd('SET', Core.K.user('me'), JSON.stringify({ id: 'me', username: '', name: 'You' }));
  assert.equal((await t.call('me', 'POST', 'friends/add', { username: 'dana' })).code, 'signed_out');
  const game = await t.call('me', 'POST', 'games', newGame({ guests: ['Player 2'] }));
  const act = (body) => t.call('me', 'POST', 'games/' + game.id + '/act', body);
  assert.equal((await act({ type: 'rename', pid: 'me', name: 'Yuval' })).players[0].name, 'Yuval');
  await act({ type: 'count', pid: 'me', amount: 4000 });
  await act({ type: 'count', pid: game.players[1].pid, amount: 0 });
  assert.equal((await act({ type: 'close' })).status, 'done');
  assert.equal((await t.call('me', 'GET', 'state')).games[0].status, 'done');
  assert.equal((await t.call('stranger', 'GET', 'state')).code, 'signed_out');
});

test('a chip set is saved with the account and only its owner sees it', async () => {
  const t = setup();
  await t.addUser('a', 'dana', 'Dana');
  await t.addUser('b', 'omer', 'Omer');
  assert.equal((await t.call('a', 'GET', 'state')).box, null);
  const saved = await t.call('a', 'POST', 'box', {
    numbers: true, custom: true,
    chips: [{ name: ' Red ', color: '#c8372d', count: '100', number: '5' }, { name: 'Black', color: 'not-a-colour', count: 25, number: '1,000x' }],
  });
  assert.deepEqual(saved.box.chips, [
    { name: 'Red', color: '#c8372d', count: '100', number: '5' },
    { name: 'Black', color: '#888888', count: '25', number: '1,000' },
  ]);
  assert.equal(saved.box.numbers, true);
  const mine = (await t.call('a', 'GET', 'state')).box;
  assert.deepEqual(mine, saved.box);
  assert.equal((await t.call('b', 'GET', 'state')).box, null);
  // saving again replaces it, with a later time
  const again = await t.call('a', 'POST', 'box', { chips: [{ name: 'White', color: '#f1efe6', count: '300' }] });
  assert.ok(again.box.at > saved.box.at);
  assert.equal((await t.call('a', 'GET', 'state')).box.chips.length, 1);
  assert.equal((await t.call('a', 'POST', 'box', { chips: [] })).code, 'bad_box');
  assert.equal((await t.call('a', 'POST', 'box', { chips: new Array(13).fill({ name: 'x' }) })).code, 'bad_box');
});

// LINES is a $20 stack: 10 × 10c, 12 × 25c, 6 × $1, 5 × $2.
test('the host can change the chips per player; the buy-in stays and chips are worth their share', async () => {
  const t = await threeFriends();
  const game = await t.call('a', 'POST', 'games', newGame({ friendIds: ['b'], guests: ['Yoni'] }));
  const act = (uid, body) => t.call(uid, 'POST', 'games/' + game.id + '/act', body);
  assert.equal((await act('b', { type: 'split', per: { c0: 12 } })).code, 'host_only');
  assert.equal((await act('a', { type: 'split', per: { c0: 0, c1: 0, c2: 0, c3: 0 } })).code, 'bad_split');
  // Two more White (10c each): a stack is now 2020c of face value, still bought for 2000c.
  const g = await act('a', { type: 'split', per: { c0: 12 } });
  assert.deepEqual(g.lines.map((l) => l.perPlayer), [12, 12, 6, 5]);
  assert.equal(g.buyIn, 2000);
  assert.equal(Core.stackWorth(g), 2020);
  assert.equal(Core.chipsWorth(g, { c0: 12, c1: 12, c2: 6, c3: 5 }), 2000); // a full stack is the buy-in

  // Everyone cashes out; the chips on the table are three full stacks, moved around.
  const guest = g.players.find((p) => !p.userId).pid;
  await act('a', { type: 'count', pid: 'a', counts: { c0: 20, c1: 13, c2: 9, c3: 6 } });
  await act('a', { type: 'count', pid: 'b', counts: { c0: 9, c1: 12, c2: 5, c3: 5 } });
  const done = await act('a', { type: 'count', pid: guest, counts: { c0: 7, c1: 11, c2: 4, c3: 4 } });
  const r = Core.results(done);
  assert.equal(r.done, true);
  assert.equal(r.diff, 0); // still adds up to the pot to the cent
  assert.equal(r.rows.reduce((a, x) => a + x.net, 0), 0);
  assert.deepEqual(r.offs, []);
});

test('an unchanged split works exactly as before', async () => {
  const t = await threeFriends();
  const game = await t.call('a', 'POST', 'games', newGame({ guests: ['Yoni'] }));
  assert.equal(Core.stackWorth(game), 2000);
  assert.equal(Core.chipsWorth(game, { c0: 3, c1: 1, c3: 2 }), 30 + 25 + 400);
});
