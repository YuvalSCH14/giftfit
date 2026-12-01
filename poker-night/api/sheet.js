/* Poker Night — the count sheet behind a counting link.
 *
 * The host's friends don't install the app. At the end of a night the host sends the group a link;
 * each friend opens it, taps their name and counts their own chips. What the server keeps for that
 * is a count sheet, not the game: the game's name, the players' names, the colours and what they
 * are worth, what the total line needs, and the counts people send. The host's phone fetches those
 * counts and puts them in the game itself, so all of this works for a host with no account.
 *
 * A sheet lives for 24 hours under an id that can't be guessed. Whoever holds the link can see the
 * names and send a count; only the phone that made the sheet (it holds a second secret, the key)
 * can read the counts, change the sheet or end it. Every key starts with pn:.
 */
'use strict';
const Core = require('../core.js');

const LIFE = 24 * 60 * 60; // seconds
const NEW_PER_HOUR = 30;   // sheets one address may make
const NEW_PER_DAY = 2000;  // sheets made in a day by everyone together, so a flood can't fill the storage
const LOOKS_PER_HOUR = 2000; // times one address may open or refresh a form (a whole table can share one Wi-Fi)
const SENDS = 60;          // counts one address may send in ten minutes
const SENDS_PER_SHEET = 400; // counts one sheet takes in its day
const GONE = 'That counting link has ended. Ask the host for a new one.';

const sheetKey = (id) => 'pn:sheet:' + id;
const countsKey = (id) => 'pn:sheetc:' + id; // a hash, one field per player, so two friends sending at once never overwrite each other
const int = (v) => (typeof v === 'number' && Number.isInteger(v) ? v : NaN); // a number, as the rules in core.js take them
const parse = (json) => { try { return typeof json === 'string' ? JSON.parse(json) : null; } catch (e) { return null; } };

/* What the host's phone says about the game, cut down to what a sheet may hold. */
function clean(raw, fail) {
  const bad = () => fail(400, 'bad_sheet', 'That game can’t be shared right now.');
  if (!raw || typeof raw !== 'object') bad();
  const buyIn = int(raw.buyIn), rate = int(raw.rate);
  if (!(buyIn > 0 && buyIn <= 1e7)) bad();
  if (!Array.isArray(raw.lines) || raw.lines.length < 1 || raw.lines.length > 12) bad();
  if (!Array.isArray(raw.players) || raw.players.length < 1 || raw.players.length > Core.MAX_PLAYERS) bad();
  const lines = raw.lines.map((l) => {
    const id = String((l && l.id) || ''), value = int(l && l.value), perPlayer = int(l && l.perPlayer);
    if (!/^[a-z0-9]{1,8}$/.test(id) || !(value > 0 && value <= 1e7) || !(perPlayer >= 0 && perPlayer <= 200)) bad();
    return { id, name: Core.str(l.name, 18) || 'Chip', color: /^#[0-9a-f]{6}$/i.test(l.color) ? l.color : '#888888', value, perPlayer };
  });
  const players = raw.players.map((p) => {
    const pid = String((p && p.pid) || '');
    if (!/^[a-z0-9]{1,32}$/.test(pid)) bad();
    return { pid, name: Core.str(p.name, 20) || 'Player', filled: !!p.filled };
  });
  const once = (list) => new Set(list).size === list.length;
  if (!once(lines.map((l) => l.id)) || !once(players.map((p) => p.pid))) bad();
  return {
    name: Core.str(raw.name, 40) || 'Poker Night', currency: Core.CURRENCIES.indexOf(raw.currency) >= 0 ? raw.currency : '$',
    buyIn, rate: rate > 1 && rate <= 1e6 ? rate : null, display: raw.display === 'points' ? 'points' : 'cash', lines, players,
  };
}

async function load(store, id) {
  return /^[a-z0-9]{16,40}$/.test(String(id)) ? parse(await store.cmd('GET', sheetKey(id))) : null;
}
/* Everything sent so far: { pid: { counts | amount, at } }. */
async function sent(store, id) {
  const flat = await store.cmd('HGETALL', countsKey(id)), out = {};
  for (let i = 0; i < flat.length; i += 2) {
    const c = parse(flat[i + 1]);
    if (c) out[flat[i]] = c;
  }
  return out;
}

/* The host's phone: makes a sheet (no id), or with its id and key brings it up to date and takes
 * what has been sent. body: { id, key, sheet: { name, currency, buyIn, rate, display, lines,
 * players: [{ pid, name, filled }] }, closed }. userId is the host's account, if they have one. */
async function put(ctx) {
  const { store, body, fail, limit, userId, ip, rid } = ctx, now = ctx.now || Date.now();
  if (body.id == null && body.key == null) {
    const facts = clean(body.sheet, fail);
    await limit('sheet:new:' + ip, NEW_PER_HOUR, 3600);
    await limit('sheet:new:all:' + new Date(now).toISOString().slice(0, 10), NEW_PER_DAY, 86400);
    const id = rid(22), key = rid(24);
    const made = Object.assign({ v: 1, key, hostId: userId || null, at: now, until: now + LIFE * 1000 }, facts);
    await store.cmd('SET', sheetKey(id), JSON.stringify(made), 'EX', LIFE);
    return { status: 200, body: { id, key, until: made.until, counts: {}, now } };
  }
  const old = await load(store, body.id);
  if (!old) fail(404, 'no_sheet', GONE);
  if (typeof body.key !== 'string' || body.key !== old.key) fail(403, 'not_yours', 'That counting link belongs to another phone.');
  if (body.closed) {
    await store.cmd('DEL', sheetKey(body.id), countsKey(body.id));
    return { status: 200, body: { closed: true } };
  }
  const next = Object.assign({}, old, clean(body.sheet, fail));
  const text = JSON.stringify(next);
  // Written only when something changed: the host's phone asks every few seconds. The day it was given stays as it was.
  if (text !== JSON.stringify(old)) await store.cmd('SET', sheetKey(body.id), text, 'EX', Math.max(1, Math.ceil((old.until - now) / 1000)));
  return { status: 200, body: { id: body.id, key: old.key, until: old.until, counts: await sent(store, body.id), now } };
}

/* The form a friend opens: what it needs to show the names and count chips. Never the key, the
 * host, or anyone's numbers. done: counted already, by the host or by a count sent from the link. */
async function get(ctx, id) {
  const { store, fail, limit, ip, env } = ctx;
  await limit('sheet:look:' + ip, LOOKS_PER_HOUR, 3600);
  const s = await load(store, id);
  if (!s) fail(404, 'no_sheet', GONE);
  const counts = await sent(store, id);
  return {
    status: 200,
    body: {
      name: s.name, currency: s.currency, buyIn: s.buyIn, rate: s.rate, display: s.display, lines: s.lines, until: s.until,
      players: s.players.map((p) => ({ pid: p.pid, name: p.name, done: !!p.filled || !!counts[p.pid] })),
      scan: !!s.hostId && !!(env && env.ANTHROPIC_API_KEY), // scanning runs on the host's account, so only when there is one
    },
  };
}

/* A friend sends their count: chips per colour, or one amount. body: { pid, counts | amount }.
 * Sending again replaces what was sent before. */
async function count(ctx, id) {
  const { store, body, fail, limit, ip } = ctx, now = ctx.now || Date.now();
  await limit('sheet:send:' + ip, SENDS, 600);
  const s = await load(store, id);
  if (!s) fail(404, 'no_sheet', GONE);
  const pid = String(body.pid == null ? '' : body.pid);
  if (!s.players.some((p) => p.pid === pid)) fail(404, 'no_player', 'That player isn’t in this game any more.');
  const bad = () => fail(400, 'bad_count', 'That count doesn’t look right. Try again.');
  let entry;
  if (body.counts && typeof body.counts === 'object') {
    const counts = {};
    s.lines.forEach((l) => {
      const n = int(body.counts[l.id]);
      counts[l.id] = n >= 0 && n <= 9999 ? n : 0;
    });
    entry = { counts, at: now };
  } else {
    const amount = int(body.amount);
    if (!(amount >= 0 && amount <= 1e9)) bad();
    entry = { amount, at: now };
  }
  await limit('sheet:sends:' + id, SENDS_PER_SHEET, 86400);
  await store.pipeline([
    ['HSET', countsKey(id), pid, JSON.stringify(entry)],
    ['EXPIRE', countsKey(id), Math.max(1, Math.ceil((s.until - now) / 1000))],
  ]);
  return { status: 200, body: { ok: true } };
}

/* For a scan asked for from a form: whose account it runs on. null when the link has ended;
 * hostId is null when the host has no account. */
async function hostOf(store, id) {
  const s = await load(store, id);
  return s ? { hostId: s.hostId || null } : null;
}

module.exports = { put, get, count, hostOf, GONE };
