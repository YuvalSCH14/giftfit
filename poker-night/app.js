/* Poker Night — the page.
 * One screen at a time, each sized to the phone so nothing scrolls: a short set-up (which chips,
 * who, how much), the brief on what to hand out, then the game itself (table, count, settle).
 *
 * Signed in, every call goes to /api and friends see the same game on their own phones.
 * Signed out, the same calls run right here against core.js and the phone's storage.
 */
(function () {
  'use strict';

  var Solver = window.PokerSolver;
  var Core = window.PokerCore;
  var PREFS_KEY = 'pokernight.v2'; // this phone's set-up: chip box, usual buy-in, who usually plays
  var LOCAL_KEY = 'pokernight.local'; // games played without an account
  var CACHE_KEY = 'pokernight.cache'; // last answer from the server, shown while the next one loads
  var MAX_PLAYERS = Core.MAX_PLAYERS;
  var SHEET_MS = 24 * 60 * 60 * 1000; // how long a counting link works
  var VERSION = window.POKER_VERSION || '?'; // from version.js; shown on the home screen

  var PALETTE = [
    ['White', '#f1efe6'], ['Red', '#c8372d'], ['Blue', '#2f5fb3'], ['Green', '#2e8b57'], ['Black', '#23272c'],
    ['Purple', '#7a4fb5'], ['Yellow', '#e3b93c'], ['Orange', '#e07b2f'], ['Pink', '#e37fa6'], ['Grey', '#8b9299'],
    ['Sky', '#58b0e0'], ['Brown', '#7b4a2a'],
  ];
  var PRESETS = {
    300: [['White', 100], ['Red', 100], ['Blue', 50], ['Green', 50]],
    500: [['White', 150], ['Red', 150], ['Blue', 100], ['Green', 50], ['Black', 50]],
  };
  var TAGS = {
    best: 'Best fit', deeper: 'Deeper stacks', faster: 'Faster game', simpler: 'Fewer colours',
    'more-colours': 'More colours', 'more-chips': 'More chips each', 'fewer-chips': 'Fewer chips each', alternative: 'Another way',
  };
  var NAME_ENDS = [
    'Bluff', 'Showdown', 'Shuffle', 'Felt Club', 'Flop House', 'River Rats', 'All-In', 'Bad Beat Society', 'Pocket Rockets',
    'Card Room', 'High Rollers', 'Full House', 'Chip Stack Social', 'Royal Flush Club', 'Rounders',
  ];
  var ICON = {
    spade: '<svg class="brand-mark" viewBox="0 0 20 22" aria-hidden="true"><path d="M10 0C7 4.600 1 7.400 1 12.600c0 2.900 2.200 5 4.900 5 1.300 0 2.400-.500 3.100-1.200-.300 2-1.100 3.700-2.400 5h6.800c-1.300-1.300-2.100-3-2.400-5 .700.700 1.800 1.200 3.100 1.200 2.700 0 4.900-2.100 4.900-5C19 7.400 13 4.600 10 0z"/></svg>',
    back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
    camera: '<svg class="btn-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l1.500-2h7L17 8h3v11H4z"/><circle cx="12" cy="13.200" r="3.400"/></svg>',
    photos: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.500" y="5" width="17" height="14" rx="2.500"/><circle cx="9" cy="10" r="1.700"/><path d="M4 17.500l5-4.500 3.500 3 3-2.500 4.500 4"/></svg>',
    more: '<svg class="solid" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.800"/><circle cx="12" cy="12" r="1.800"/><circle cx="19" cy="12" r="1.800"/></svg>',
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.500"/><circle cx="12" cy="12" r="4"/><path d="M12 3.500v3M12 17.500v3M3.500 12h3M17.500 12h3"/></svg>',
    friends: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8.500" r="3.200"/><path d="M3 19.500c.500-3.300 2.900-5 6-5s5.500 1.700 6 5"/><circle cx="17" cy="9.500" r="2.500"/><path d="M17.500 14.500c2 .300 3.200 1.700 3.500 4"/></svg>',
    history: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 5.500H4.500V7A3 3 0 0 0 7 10M17 5.500h2.500V7A3 3 0 0 1 17 10M12 14v3.500M8.500 20h7M9.500 17.500h5"/></svg>',
    share: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3.500M8 7l4-4 4 4M6.500 11H5.500a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>',
    dice: '<svg class="solid" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.500" y="3.500" width="17" height="17" rx="3.500" fill="none" stroke="currentColor" stroke-width="1.600"/><circle cx="8.500" cy="8.500" r="1.400"/><circle cx="15.500" cy="15.500" r="1.400"/><circle cx="12" cy="12" r="1.400"/><circle cx="15.500" cy="8.500" r="1.400"/><circle cx="8.500" cy="15.500" r="1.400"/></svg>',
  };

  /* ── Small helpers ───────────────────────── */
  function $(sel, el) { return (el || document).querySelector(sel); }
  function $$(sel, el) { return Array.prototype.slice.call((el || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }
  function rid(n) {
    var letters = 'abcdefghijklmnopqrstuvwxyz0123456789', out = '';
    var bytes = new Uint8Array(n);
    window.crypto.getRandomValues(bytes);
    for (var i = 0; i < n; i++) out += letters[bytes[i] % letters.length];
    return out;
  }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many || one + 's'); }
  function parseMoney(raw) {
    var s = String(raw == null ? '' : raw).trim().replace(',', '.');
    if (!/^\d*\.?\d+$/.test(s) && !/^\d+\.$/.test(s)) return NaN;
    return Math.round(parseFloat(s) * 100);
  }
  function fmtNumber(n, decimals) {
    return n.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  }
  function money(cents, cur, signed) {
    var abs = Math.abs(cents);
    var text = cur + fmtNumber(abs / 100, abs % 100 === 0 ? 0 : 2);
    if (cents < 0) return '−' + text;
    return (signed && cents > 0 ? '+' : '') + text;
  }
  function netText(net, cur) { return net === 0 ? 'even' : money(net, cur, true); }
  function netClass(net) { return net > 0 ? 'up' : net < 0 ? 'down' : ''; }
  function rollName(avoid) {
    var day = new Date().toLocaleDateString('en-US', { weekday: 'long' });
    var name;
    do { name = day + ' Night ' + NAME_ENDS[Math.floor(Math.random() * NAME_ENDS.length)]; } while (name === avoid);
    return name;
  }
  function validHex(c) { return /^#[0-9a-f]{6}$/i.test(c) ? c : '#888888'; }
  function chipStyle(color) {
    var c = validHex(color);
    var r = parseInt(c.slice(1, 3), 16), g = parseInt(c.slice(3, 5), 16), b = parseInt(c.slice(5, 7), 16);
    var light = (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.62;
    return '--c:' + c + ';--edge:' + (light ? '#2b3a5c' : '#f4f1e8') + ';--ink-c:' + (light ? '#1b1e24' : '#ffffff');
  }
  function initials(name) {
    var parts = String(name).trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    var first = Array.from(parts[0])[0], last = parts.length > 1 ? parts[parts.length - 1] : '';
    // "Player 12" and "Player 13" are told apart by their number, not both shown as "P1"
    if (/^\d{1,2}$/.test(last)) return (first + last).toUpperCase();
    return (first + (last ? Array.from(last)[0] : '')).toUpperCase();
  }
  /* inside: anything that sits on the avatar, such as a seat's badges */
  function avatar(name, cls, inside) {
    var text = initials(name);
    return '<span class="avatar' + (cls ? ' ' + cls : '') + (text.length > 2 ? ' long' : '') + '">' + esc(text) + (inside || '') + '</span>';
  }
  /* A name inside a sentence. A Hebrew or Arabic name next to a number or a dot would otherwise
   * pull them to its own side ("Next: 2 · Noa" for "Next: Noa · 2"). */
  function nm(name) { return '<bdi>' + esc(name) + '</bdi>'; }
  function toast(msg) {
    var el = $('#toast');
    el.textContent = msg;
    // Just above the bottom buttons of whatever is on screen: the sheet's if one is open.
    var foot = $('.sheet-wrap:not(.out) .sheet > :last-child') || $('#app > .screen:not(.peek) > .dock') || $('#app > .screen:not(.peek) > .tabs');
    var high = window.innerHeight || document.documentElement.clientHeight;
    document.documentElement.style.setProperty('--toast-at', Math.round(foot ? Math.max(0, high - foot.getBoundingClientRect().top) : 96) + 'px');
    el.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(function () { el.classList.remove('show'); }, 2400);
  }
  function oops(error) { toast((error && error.message) || 'Something went wrong.'); }
  function copyText(text) {
    var done = function () { toast('Copied — paste it in the group chat'); };
    var fallback = function () {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      ta.remove();
      if (ok) done(); else toast('Could not copy on this browser');
    };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, fallback);
    else fallback();
  }
  /* On a phone, hand the text to the share sheet. Anywhere else, copy it. */
  function shareText(text) {
    if (!text) return;
    var touch = window.matchMedia('(pointer: coarse)').matches;
    if (!touch || !navigator.share) return copyText(text);
    navigator.share({ text: text }).catch(function (err) {
      if (!err || err.name !== 'AbortError') copyText(text);
    });
  }
  function appUrl() { return location.origin + location.pathname; }

  /* ── This phone's set-up ─────────────────── */
  function presetChips(key) {
    return PRESETS[key].map(function (row) {
      var colour = PALETTE.filter(function (p) { return p[0] === row[0]; })[0][1];
      return { id: rid(7), name: row[0], color: colour, count: String(row[1]), lock: '' };
    });
  }
  /* A first guess from the phone's region. One tap changes it. */
  function localCurrency() {
    var parts = String(navigator.language || '').toLowerCase().split('-');
    var region = parts[parts.length - 1];
    if (parts[0] === 'he' || region === 'il') return '₪';
    if (region === 'gb') return '£';
    if (['de', 'fr', 'es', 'it', 'nl', 'be', 'at', 'ie', 'pt', 'fi', 'gr'].indexOf(region) >= 0) return '€';
    return '$';
  }
  function defaults() {
    return {
      v: 2, signedIn: false, currency: localCurrency(), chips: presetChips(300), buyIn: '20', reserve: 2, style: 'classic',
      display: 'cash', pick: 0, showWorth: false, boxOk: false, mine: null, set: '', boxAt: 0, boxDirty: false, tipDismissed: false, friendIds: [], count: 6,
      // People without an account, by the key of their name (Core.nameKey). names: ticked for the next game.
      // added: typed with "+" and not in a game yet, as typed. hidden: not to be offered. lastTable: the game the ticks were last copied from.
      names: [], added: [], hidden: [], lastTable: '',
      sheets: {}, // counting links sent from this phone, by game id: { id, key, at, seen: { pid: when their count was taken in }, via: { pid: true } }
      name: rollName(), pending: null,
      manual: { on: false, per: {}, order: [] }, // the host's own split: chips per player by chip id; order = cheapest colour first
    };
  }
  function loadPrefs() {
    var base = defaults();
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem(PREFS_KEY)); } catch (e) { saved = null; }
    if (!saved || typeof saved !== 'object' || saved.v !== 2) {
      // Carry the chip box over from the first version of the app.
      try { saved = JSON.parse(localStorage.getItem('pokernight.v1')); } catch (e) { saved = null; }
      if (!saved || typeof saved !== 'object') return base;
      saved = { chips: saved.chips, currency: saved.currency, buyIn: saved.buyIn, reserve: saved.reserve, style: saved.style, boxOk: true };
    }
    var s = Object.assign(base, saved, { v: 2 });
    s.chips = (Array.isArray(saved.chips) ? saved.chips : []).filter(function (c) { return c && typeof c === 'object'; }).map(function (c) {
      return { id: String(c.id || rid(7)), name: String(c.name || ''), color: validHex(c.color), count: String(c.count == null ? '' : c.count), lock: String(c.lock || '') };
    });
    if (!s.chips.length) s.chips = defaults().chips;
    s.reserve = Math.max(0, Math.min(20, parseInt(s.reserve, 10) || 0));
    s.pick = parseInt(s.pick, 10) || 0;
    if (['deep', 'classic', 'fast'].indexOf(s.style) < 0) s.style = 'classic';
    if (['cash', 'points'].indexOf(s.display) < 0) s.display = 'cash';
    if (Core.CURRENCIES.indexOf(s.currency) < 0) s.currency = '$';
    s.buyIn = String(s.buyIn == null ? '' : s.buyIn);
    s.name = String(s.name || '') || rollName();
    ['friendIds', 'names', 'added', 'hidden'].forEach(function (k) {
      s[k] = Array.isArray(s[k]) ? s[k].filter(function (x) { return typeof x === 'string' && x; }).slice(0, 400) : [];
    });
    s.lastTable = typeof s.lastTable === 'string' ? s.lastTable : '';
    var sheets = {}; // a counting link is good for a day; older ones are forgotten
    Object.keys(saved.sheets && typeof saved.sheets === 'object' ? saved.sheets : {}).forEach(function (gid) {
      var x = saved.sheets[gid];
      if (!x || typeof x.id !== 'string' || typeof x.key !== 'string' || !(Date.now() - x.at < SHEET_MS)) return;
      sheets[gid] = { id: x.id, key: x.key, at: Number(x.at), seen: x.seen && typeof x.seen === 'object' ? x.seen : {}, via: x.via && typeof x.via === 'object' ? x.via : {} };
    });
    s.sheets = sheets;
    s.count = Math.max(2, Math.min(MAX_PLAYERS, parseInt(s.count, 10) || 6));
    delete s.guests; // from before the player count became one number
    s.signedIn = !!s.signedIn; s.showWorth = !!s.showWorth; s.tipDismissed = !!s.tipDismissed;
    if (typeof saved.set !== 'string') { // from before the chip set was picked for every game
      var standard = Object.keys(PRESETS).filter(function (key) {
        return PRESETS[key].length === s.chips.length && PRESETS[key].every(function (row, i) { return s.chips[i].name === row[0] && s.chips[i].count === String(row[1]) && !s.chips[i].lock; });
      })[0] || '';
      s.set = s.boxOk ? standard || 'mine' : '';
      if (s.set === 'mine') { // anything that isn't a standard case was their own
        s.mine = { numbers: s.showWorth || s.chips.some(function (c) { return c.lock.trim(); }), chips: s.chips.map(function (c) { return { name: c.name, color: c.color, count: c.count, lock: c.lock }; }) };
        s.boxDirty = true;
      }
    }
    if (!s.mine || typeof s.mine !== 'object' || !Array.isArray(s.mine.chips) || !s.mine.chips.length) s.mine = null;
    if (['mine', '300', '500'].indexOf(s.set) < 0 || (s.set === 'mine' && !s.mine)) s.set = '';
    s.boxDirty = !!s.boxDirty; s.boxAt = Number(s.boxAt) || 0;
    delete s.custom; delete s.boxOk;
    if (!s.pending || typeof s.pending !== 'object') s.pending = null;
    var manual = saved.manual && typeof saved.manual === 'object' ? saved.manual : {}, per = {};
    Object.keys(manual.per && typeof manual.per === 'object' ? manual.per : {}).forEach(function (id) {
      var n = parseInt(manual.per[id], 10);
      if (n > 0) per[id] = Math.min(200, n);
    });
    s.manual = { on: !!manual.on, per: per, order: Array.isArray(manual.order) ? manual.order.filter(function (x) { return typeof x === 'string'; }) : [] };
    return s;
  }
  function savePrefs() {
    clearTimeout(savePrefs.timer);
    savePrefs.timer = setTimeout(function () {
      try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (e) { /* private mode or full: carry on unsaved */ }
    }, 150);
  }

  function empty() { return { me: { id: '', username: '', name: '', code: '' }, friends: [], requests: [], sent: [], games: [] }; }
  try { localStorage.removeItem('pokernight.lab'); } catch (e) { /* the scan test (v20 to v31) kept its results here */ }
  var prefs = loadPrefs();
  var data = empty(); // what the backend last said: me, friends, games
  var solved = { options: [], problem: null };
  // Set when the page was opened from a counting link (?s=<id>): { id, sheet: what the server said,
  // game: that sheet as a game the count screen can draw, pid: who is counting, sent: { pid: what
  // this phone sent for them }, error }. Then the page is a form and nothing else.
  var form = null;
  var FORM_ME = { id: '#form', username: '', name: '', code: '' };
  var ui = {
    screen: 'home', from: null, anim: '', gameId: null, sheet: null, sheetIn: false, count: null, cameFrom: '', boxEdit: false, boxCustom: false,
    boxCheck: false, dealing: false, dragging: false, stale: false, pop: false,
    seg: { history: 'board', account: 'signup' }, error: '', busy: false,
  };

  /* ── Talking to the backend ──────────────── */
  var localCore = null;
  function localBackend() {
    if (localCore) return localCore;
    var saved = {};
    try { saved = JSON.parse(localStorage.getItem(LOCAL_KEY)) || {}; } catch (e) { saved = {}; }
    var store = new Core.MemoryStore(saved, function (d) {
      try { localStorage.setItem(LOCAL_KEY, JSON.stringify(d)); } catch (e) { /* carry on unsaved */ }
    });
    if (!store.run(['GET', Core.K.user('me')])) store.run(['SET', Core.K.user('me'), JSON.stringify({ id: 'me', username: '', name: 'You' })]);
    localCore = Core.createCore({ store: store, rid: rid });
    return localCore;
  }
  function remote(method, path, body) {
    return fetch('api/' + path, {
      method: method, credentials: 'same-origin', cache: 'no-store',
      headers: body ? { 'content-type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    }).then(function (r) {
      return r.json().then(function (j) { return { status: r.status, body: j }; }, function () { return { status: r.status === 200 ? 502 : r.status, body: {} }; });
    }, function () {
      return { status: 0, body: { error: { code: 'offline', message: 'Can’t reach the server. Check your connection.' } } };
    });
  }
  function unwrap(r) {
    if (r.status === 200) return r.body;
    var info = (r.body && r.body.error) || {};
    var error = new Error(info.message || (r.status === 404 || r.status === 405 ? 'Accounts aren’t available here yet.' : 'Something went wrong. Try again.'));
    error.status = r.status;
    error.code = info.code || '';
    throw error;
  }
  function call(method, path, body) {
    if (!prefs.signedIn) return localBackend().handle('me', method, path, body).then(unwrap);
    return remote(method, path, body).then(function (r) {
      if (r.status === 401) { // the session ran out: fall back to this phone's own games
        setSignedIn(false);
        refresh().catch(function () { /* nothing more to do */ });
      }
      return unwrap(r);
    });
  }
  function setSignedIn(on) {
    prefs.signedIn = on;
    data = empty();
    if (!on) { try { localStorage.removeItem(CACHE_KEY); } catch (e) { /* nothing to clear */ } }
    savePrefs();
  }
  /* ── Your own chip set ───────────────────────
   * prefs.chips is the set in play. prefs.mine is the set this person owns and saved, which
   * stays put when a standard case is picked for one night. Signed in, it is also kept with the
   * account, so a new or reinstalled phone gets it back; whichever side changed last wins.
   */
  function useMine() {
    prefs.chips = prefs.mine.chips.map(function (c) {
      return { id: rid(7), name: String(c.name || ''), color: validHex(c.color), count: String(c.count == null ? '' : c.count), lock: String(c.lock || '') };
    });
    prefs.showWorth = !!prefs.mine.numbers;
    prefs.set = 'mine';
    prefs.pick = 0;
  }
  var boxBefore = null;
  /* The editor works on the set in play, so remember what that was in case they back out. */
  function openEditor() {
    boxBefore = JSON.stringify({ chips: prefs.chips, showWorth: prefs.showWorth, set: prefs.set });
    if (prefs.mine) useMine(); // changing your set starts from your set
    ui.boxCustom = true;
  }
  function leaveEditor(keep) {
    if (!keep && boxBefore) {
      var was = JSON.parse(boxBefore);
      prefs.chips = was.chips;
      prefs.showWorth = was.showWorth;
      prefs.set = was.set;
      prefs.pick = 0;
      savePrefs();
    }
    boxBefore = null;
    ui.boxCustom = false;
    ui.boxCheck = false;
  }
  function pushBox() {
    if (!prefs.signedIn || !prefs.mine) return;
    call('POST', 'box', {
      numbers: !!prefs.mine.numbers, custom: true,
      chips: prefs.mine.chips.map(function (c) { return { name: c.name, color: c.color, count: c.count, number: c.lock }; }),
    }).then(function (r) {
      prefs.boxAt = r.box.at;
      prefs.boxDirty = false;
      data.box = r.box;
      savePrefs();
    }, function () { /* still on this phone; sent again on the next refresh */ });
  }
  /* Save: the set in play becomes this person's own. */
  function saveBox() {
    prefs.mine = { numbers: numbersOn(), chips: prefs.chips.map(function (c) { return { name: c.name, color: c.color, count: c.count, lock: c.lock }; }) };
    prefs.set = 'mine';
    prefs.boxDirty = true; // not on the account yet
    savePrefs();
    pushBox();
  }
  function syncBox() {
    if (!prefs.signedIn || ui.boxCustom) return; // never swap the set under someone editing it
    var theirs = data.box && data.box.custom !== false && Array.isArray(data.box.chips) && data.box.chips.length ? data.box : null;
    if (prefs.boxDirty && prefs.mine) return pushBox();
    if (!theirs) { if (prefs.mine) pushBox(); return; }
    if (theirs.at <= (prefs.boxAt || 0)) return;
    var inPlay = prefs.set === 'mine' || !prefs.set;
    prefs.mine = { numbers: !!theirs.numbers, chips: theirs.chips.map(function (c) { return { name: String(c.name || ''), color: validHex(c.color), count: String(c.count || ''), lock: String(c.number || '') }; }) };
    prefs.boxAt = theirs.at;
    if (inPlay) useMine();
    savePrefs();
  }
  function refresh() {
    return call('GET', 'state').then(function (d) {
      var changed = JSON.stringify(d) !== JSON.stringify(data);
      data = d;
      syncBox();
      if (prefs.signedIn) { try { localStorage.setItem(CACHE_KEY, JSON.stringify(d)); } catch (e) { /* fine */ } }
      if (changed) softRender();
      return d;
    });
  }
  function putGame(g) {
    var found = false;
    data.games = data.games.map(function (x) {
      if (x.id !== g.id) return x;
      found = true;
      return g;
    });
    if (!found) data.games.unshift(g);
  }
  function dropGame(id) { data.games = data.games.filter(function (g) { return g.id !== id; }); }
  /* One change to the game on screen. Resolves with the new game, or nothing if it failed. */
  function act(body) {
    return call('POST', 'games/' + ui.gameId + '/act', body).then(function (g) {
      if (g.deleted || g.left) dropGame(ui.gameId); else putGame(g);
      return g;
    }, function (error) {
      oops(error);
      return null;
    });
  }

  /* ── Who and what is on screen ───────────── */
  function game() { return form ? form.game : data.games.filter(function (g) { return g.id === ui.gameId; })[0] || null; }
  function me() { return form ? FORM_ME : data.me; }
  function isHost(g) { return g.hostId === me().id; }
  function myPlayer(g) { return g.players.filter(function (p) { return p.userId === me().id; })[0] || null; }
  function playerOf(g, pid) { return g.players.filter(function (p) { return p.pid === pid; })[0] || null; }
  function isMine(g, p) { return (myPlayer(g) || {}).pid === p.pid; }
  function canEdit(g, p) { return g.status === 'play' && (isHost(g) || isMine(g, p)); }
  function nameOf(g, p) { return isMine(g, p) && me().username ? 'You' : p.name || 'Player'; }
  function ratio(values) { return Solver.pointsRatio(values); }
  /* Chip values as cash, or as points at a round rate when that reads better. */
  function fmtPoints(n) { return fmtNumber(n, n % 1 ? 2 : 0); }
  /* What a chip is worth, as people at this table say it. With numbers printed on the chips
   * (rate = points per unit of money) that is the number itself; otherwise cash, or points at a
   * round rate when someone prefers that. */
  function chipText(value, values, cur, rate) {
    if (rate > 1) return fmtPoints((value * rate) / 100);
    var r = ratio(values);
    return shownAs() === 'points' && r > 1 ? fmtNumber((value * r) / 100, 0) : money(value, cur);
  }
  /* Cash or points: this phone's choice, or the host's when the page was opened from their link. */
  function shownAs() { return form && form.sheet ? form.sheet.display : prefs.display; }
  function chipLabel(value, values, cur, rate) { return chipText(value, values, cur, rate) + (rate > 1 ? ' pts' : ''); }
  function gameValues(g) { return g.lines.map(function (l) { return l.value; }); }
  /* Colours handed out (a host can set one to 0 after the game is made). */
  function inPlay(g) { return g.lines.filter(function (l) { return l.perPlayer > 0; }); }
  /* What a stack says it is: "400 points for ₪20", or "Worth $20 each". Points follow the chips,
   * so after the host changes the split it may be, say, 410 points for the same ₪20. */
  function stackWorthText(g, lines) {
    var cur = g.currency;
    if (!g.rate) return 'Worth ' + esc(money(g.buyIn, cur)) + ' each';
    var face = (lines || g.lines).reduce(function (a, l) { return a + l.perPlayer * l.value; }, 0);
    return fmtPoints((face * g.rate) / 100) + ' points for ' + esc(money(g.buyIn, cur));
  }

  /* ── Setting up a new game ───────────────── */
  function selFriends() {
    return prefs.friendIds.map(function (id) { return data.friends.filter(function (f) { return f.id === id; })[0]; }).filter(Boolean);
  }
  /* The people this phone can offer for a game without anyone typing them again: everyone who has
   * played in its nights without an account (Core.regulars: most nights first, and that order
   * never jumps), minus those the host asked not to be offered, then any name typed with "+" that
   * has not been in a game yet. */
  function knownNames() {
    var out = Core.regulars(data.games).names.filter(function (p) { return prefs.hidden.indexOf(p.key) < 0; });
    prefs.added.forEach(function (name) {
      var key = Core.nameKey(name);
      if (key && !out.some(function (p) { return p.key === key; })) out.push({ key: key, name: name, nights: 0 });
    });
    return out;
  }
  /* Friends with accounts, in the same fixed order: whoever played the most nights first. */
  function knownFriends() {
    var nights = Core.regulars(data.games).users;
    return (prefs.signedIn ? data.friends.slice() : []).sort(function (a, b) { return (nights[b.id] || 0) - (nights[a.id] || 0) || a.name.localeCompare(b.name); });
  }
  function selNames() { return knownNames().filter(function (p) { return prefs.names.indexOf(p.key) >= 0; }); }
  function namedCount() { return 1 + selFriends().length + selNames().length; }
  /* One number to think about: how many are playing. People are ticked from the tiles; a seat
   * left over is a player nobody has named ("Player 6"), named at the table if anyone cares to. */
  function playerCount() { return Math.max(2, Math.min(MAX_PLAYERS, Math.max(prefs.count, namedCount()))); }
  /* Everyone without an account, as the game is told: the ticked names first, then "Player N". */
  function guestNames() {
    var out = selNames().map(function (p) { return p.name; }), taken = namedCount(), n = playerCount() - taken;
    for (var i = 0; i < n; i++) out.push('Player ' + (taken + 1 + i));
    return out;
  }
  /* Ticks or unticks a person for the next game. Ticking seats them in a seat nobody has a name
   * for, if there is one; otherwise the table grows by one. Unticking takes their seat with them. */
  function tick(list, id) {
    var at = prefs[list].indexOf(id), was = playerCount();
    if (at >= 0) {
      prefs[list].splice(at, 1);
      prefs.count = Math.max(2, was - 1);
    } else {
      if (namedCount() >= MAX_PLAYERS) { toast('That’s a full table: ' + MAX_PLAYERS + ' players is the limit'); return false; }
      prefs[list].push(id);
      prefs.count = playerCount();
    }
    ui.pop = playerCount() !== was;
    changed();
    return true;
  }
  /* The first time set-up opens after a game, the table starts as that game ended: the same people
   * ticked, the same number of seats. After that the ticks are the host's own until the next game. */
  function recallTable() {
    var mine = data.games.filter(function (g) { return g.hostId === me().id; }).sort(function (a, b) { return b.createdAt - a.createdAt; })[0];
    if (!mine || prefs.lastTable === mine.id) return;
    prefs.lastTable = mine.id;
    var friends = data.friends.map(function (f) { return f.id; });
    prefs.friendIds = mine.players.filter(function (p) { return p.userId && p.userId !== me().id && friends.indexOf(p.userId) >= 0; }).map(function (p) { return p.userId; });
    var named = mine.players.filter(function (p) { return !p.userId && !Core.unnamed(p.name); }).map(function (p) { return Core.nameKey(p.name); });
    var gone = named.filter(function (key) { return prefs.hidden.indexOf(key) >= 0; }).length; // someone no longer offered takes their seat with them
    prefs.names = named.filter(function (key, i, all) { return all.indexOf(key) === i && prefs.hidden.indexOf(key) < 0; });
    prefs.count = Math.max(2, Math.min(MAX_PLAYERS, mine.players.length - gone));
    savePrefs();
  }
  /* A name typed with "+": ticked, and offered from now on. Typing someone who is already a tile
   * ticks that tile; typing someone who was hidden brings them back. */
  function addName(raw) {
    var name = Core.str(raw, 20), key = Core.nameKey(name);
    if (!key) return false;
    var hid = prefs.hidden.indexOf(key);
    if (hid >= 0) prefs.hidden.splice(hid, 1);
    if (!knownNames().some(function (p) { return p.key === key; })) prefs.added.push(name);
    if (prefs.names.indexOf(key) >= 0 || !tick('names', key)) changed(); // drawn once either way
    return true;
  }
  function tileHtml(act, attr, name, on) {
    return '<button class="tile' + (on ? ' on' : '') + '" data-act="' + act + '" ' + attr + (on == null ? '' : ' aria-pressed="' + !!on + '"') + '>' + avatar(name) + '<small>' + esc(name) + '</small></button>';
  }
  function chipById(id) { return prefs.chips.filter(function (c) { return c.id === id; })[0]; }
  function chipName(id) { var c = chipById(id); return (c && c.name.trim()) || 'Chip'; }
  function chipCount(c) { return c && /^\d+$/.test(c.count.trim()) ? parseInt(c.count, 10) : 0; }
  /* Two kinds of chip set. Plain chips: the app decides what each colour is worth. Chips with
   * numbers printed on them: the numbers stay, and the app decides how many points a buy-in gets. */
  function compute() {
    var ask = { players: playerCount(), buyIn: parseMoney(prefs.buyIn), reserve: prefs.reserve, style: prefs.style };
    if (prefs.manual.on) { // the host's own split: the app only works out what each colour is worth
      ask.numbers = numbersOn();
      var order = prefs.manual.order || [];
      ask.keep = ui.manualKeep;
      ask.chips = prefs.chips.map(function (c, i) {
        var at = order.indexOf(c.id);
        return { id: c.id, count: chipCount(c), per: prefs.manual.per[c.id] || 0, face: ask.numbers ? parseMoney(c.lock) || 0 : 0, rank: at >= 0 ? at : order.length + i };
      });
      solved = Solver.solveCounts(ask);
    } else if (numbersOn()) {
      ask.chips = prefs.chips.map(function (c) { return { id: c.id, count: chipCount(c), face: parseMoney(c.lock) || 0 }; });
      solved = Solver.solveNumbers(ask);
    } else {
      ask.chips = prefs.chips.map(function (c) { return { id: c.id, count: chipCount(c) }; });
      solved = Solver.solve(ask);
    }
    if (prefs.pick >= solved.options.length) prefs.pick = 0;
  }
  function option() { return solved.options[prefs.pick] || solved.options[0] || null; }
  /* Most chips of a colour each player can have in the host's own split: every stack, including
   * the ones kept aside, has to come out of the box. */
  function manualMax(c) { return Math.min(200, Math.floor(chipCount(c) / (playerCount() + prefs.reserve))); }
  function amountText(cents) { return (cents / 100).toFixed(cents % 100 ? 2 : 0); }
  /* Setting up a game is three questions: which chips, how many people, how much. The game is
   * created on the last one, and only then does the app say what to do with the chips (brief). */
  function steps() { return ['box', 'players', 'buyin']; }
  /* Colours in play that still need the number printed on them. */
  function needNumber(chips, numbers) {
    return numbers ? chips.filter(function (c) { return /^\d+$/.test(String(c.count).trim()) && parseInt(c.count, 10) > 0 && !(parseMoney(c.lock) > 0); }) : [];
  }
  function namesOf(chips) {
    var names = chips.map(function (c) { return String(c.name).trim() || 'A colour'; });
    return names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
  }
  function dots() {
    var list = steps(), at = list.indexOf(ui.screen);
    return '<div class="dots" role="img" aria-label="Step ' + (at + 1) + ' of ' + list.length + '">' +
      list.map(function (s, i) { return '<i class="' + (i === at ? 'on' : i < at ? 'done' : '') + '"></i>'; }).join('') + '</div>';
  }
  /* c.lock holds the number printed on that colour, as typed. */
  function numbersOn() { return prefs.showWorth || prefs.chips.some(function (c) { return c.lock.trim(); }); }

  /* ── Screen furniture ────────────────────── */
  var TABS = ['home', 'friends', 'history'];
  /* The glass lens under the current tab. The tab bar is never redrawn while you stay on the
   * tabs (see paint), so the lens simply glides from where it is to where it should be. */
  function lens(list) {
    return '<i class="lens" style="--n:' + list.length + ';--i:' + list.indexOf(ui.screen) + '"></i>';
  }
  function tabbar() {
    var tab = function (id, label, icon, badge) {
      return '<button role="tab" data-act="tab" data-tab="' + id + '" aria-selected="' + (ui.screen === id) + '">' + icon +
        '<span>' + label + '</span>' + (badge ? '<i class="badge">' + badge + '</i>' : '') + '</button>';
    };
    return '<nav class="tabs glass" role="tablist" aria-label="Sections">' + lens(TABS) + tab('home', 'Play', ICON.play) +
      tab('friends', 'Friends', ICON.friends, data.requests.length) + tab('history', 'Stats', ICON.history) + '</nav>';
  }
  function accountButton() {
    return prefs.signedIn
      ? '<button class="who-btn glass" data-act="go" data-to="account" aria-label="Your account">' + avatar(me().name, 'sm') + '</button>'
      : '<button class="pill-btn glass" data-act="go" data-to="account">Sign in</button>';
  }
  function frame(o) {
    var left = o.back ? '<button class="icon-btn glass" data-act="back" aria-label="Back">' + ICON.back + '</button>'
      : o.bare ? '<span class="bar-pad"></span>'
      : '<span class="brand">' + ICON.spade + 'Poker Night</span>' +
        (ui.screen === 'home' ? '<button class="ver" data-act="check-update" aria-label="Version ' + esc(VERSION) + '. Tap to check for an update.">v' + esc(VERSION) + '</button>' : '');
    var mid = o.title != null ? '<div class="bar-title"><b>' + o.title + '</b>' + (o.sub ? '<small>' + o.sub + '</small>' : '') + '</div>'
      : o.dots || '<span class="grow"></span>';
    return '<div class="screen ' + ui.anim + '" data-screen="' + ui.screen + '"' + (ui.anim === 'swipe' ? ' style="--enter:' + ui.enter + 'px"' : '') + '>' +
      '<header class="bar">' + left + mid + (o.right || '<span class="bar-pad"></span>') + '</header>' +
      '<main class="body ' + (o.cls || '') + '">' + o.body + '</main>' +
      (o.dock ? '<footer class="dock">' + o.dock + '</footer>' : '') + (o.tabs ? tabbar() : '') + '</div>';
  }
  /* A row of choices with one of them on. A thumb lies under the chosen one; when the choice has
   * just been changed (ui.segFrom, noted by the click) it glides there from the one before.
   * items: [[attributes, label]], at: which one is on, id: what tells this control from another. */
  function segHtml(id, items, at, cls) {
    var from = ui.segFrom && ui.segFrom.id === id ? ui.segFrom.at : at;
    return '<div class="segmented' + (cls ? ' ' + cls : '') + '" role="radiogroup" data-seg="' + id + '" style="--n:' + items.length + ';--i:' + at + ';--from:' + from + '">' +
      '<i class="seg-thumb' + (from !== at ? ' moved' : '') + '"></i>' + items.map(function (it, i) {
        return '<button role="radio" ' + it[0] + ' aria-checked="' + (i === at) + '">' + it[1] + '</button>';
      }).join('') + '</div>';
  }
  function segmented(key, items) {
    var at = Math.max(0, items.map(function (it) { return it[0]; }).indexOf(ui.seg[key]));
    return segHtml(key, items.map(function (it) { return ['data-act="seg" data-key="' + key + '" data-value="' + it[0] + '"', it[1]]; }), at);
  }
  function stacksHtml(color, perPlayer, startIndex) {
    var style = chipStyle(color), out = '', left = perPlayer, i = startIndex;
    while (left > 0) {
      var n = Math.min(20, left);
      out += '<div class="stack" style="' + style + '">';
      for (var k = 0; k < n; k++) out += '<i style="--i:' + i++ + '"></i>';
      out += '</div>';
      left -= n;
    }
    return out;
  }
  /* The stacks to hand out, standing on the felt. lines: [{name, color, value, perPlayer}] */
  function pilesHtml(lines, cur, rate) {
    var values = lines.map(function (l) { return l.value; });
    var index = 0;
    return '<div class="felt-strip' + (lines.length > 4 ? ' tight' : '') + '">' + lines.map(function (l) {
      var pile = '<div class="pile"><div class="stacks">' + stacksHtml(l.color, l.perPlayer, index) + '</div>' +
        '<div class="pile-label"><b><span>&times;</span>' + l.perPlayer + '</b><small>' + esc(l.name) + '</small><span class="worth">' + esc(chipLabel(l.value, values, cur, rate)) + '</span></div></div>';
      index += l.perPlayer;
      return pile;
    }).join('') + '</div>';
  }
  function optionLines(opt) {
    return opt.lines.map(function (l) {
      return { name: chipName(l.id), color: (chipById(l.id) || {}).color, value: l.value, perPlayer: l.perPlayer };
    });
  }
  function presetColour(name) { return PALETTE.filter(function (p) { return p[0] === name; })[0][1]; }

  function problemInfo(p) {
    var title = 'No split yet', body = '', action = null;
    switch (p.code) {
      case 'no-chips':
        title = 'The chip set is empty';
        body = 'Tell the app which chips you have.';
        action = { act: 'edit-box', label: 'Pick a chip set' };
        break;
      case 'few-players':
        title = 'Poker needs company';
        body = 'Go back and add at least two players.';
        break;
      case 'buy-in':
        title = 'What’s the buy-in?';
        body = 'Type an amount above zero.';
        break;
      case 'missing-number':
        title = 'A colour has no number';
        body = namesOf(needNumber(prefs.chips, true)) + (needNumber(prefs.chips, true).length === 1 ? ' still needs' : ' still need') + ' the number printed on the chip.';
        action = { act: 'edit-box', label: 'Choose the chips' };
        break;
      case 'duplicate-number':
        title = 'Two colours, one number';
        body = 'Two colours have the same number on them. Each colour needs its own.';
        action = { act: 'edit-box', label: 'Choose the chips' };
        break;
      case 'numbers-no-fit':
        title = 'Those chips can’t make this buy-in';
        body = 'With these numbers there’s no equal stack for ' + playerCount() + ' players that comes to a round rate. Try fewer players or a different buy-in.';
        break;
      case 'reserve':
        title = 'Not enough chips to keep that many aside';
        body = p.maxReserve
          ? 'This set can keep ' + plural(p.maxReserve, 'rebuy') + ' aside with ' + playerCount() + ' players.'
          : 'With ' + playerCount() + ' players, every chip is needed on the table.';
        action = { act: 'set-reserve', label: 'Keep ' + (p.maxReserve || 0) + ' aside instead', value: p.maxReserve || 0 };
        break;
      case 'players':
        title = 'Too many players for this chip set';
        body = 'There aren’t enough chips for ' + playerCount() + ' players at this buy-in. The most this set can do is ' + p.maxPlayers + '.';
        action = { act: 'edit-box', label: 'Change the chip set' };
        break;
      case 'manual-empty':
        title = 'Your split is empty';
        body = 'Your own split gives each player no chips.';
        action = { act: 'sheet', sheet: 'options', label: 'Choose the chips' };
        break;
      case 'manual-short':
        title = 'Not enough ' + chipName(p.id);
        body = 'There are only enough ' + chipName(p.id) + ' for ' + p.max + ' each with ' + playerCount() + ' players' + (prefs.reserve ? ' and ' + plural(prefs.reserve, 'stack') + ' aside' : '') + '.';
        action = p.max > 0 ? { act: 'manual-set', id: p.id, value: p.max, label: 'Give ' + p.max + ' each' } : { act: 'manual-set', id: p.id, value: 0, label: 'Leave ' + chipName(p.id) + ' out' };
        break;
      case 'manual-no-values':
        title = 'Your split can’t make this buy-in';
        body = 'No round chip values add up to exactly ' + money(parseMoney(prefs.buyIn), prefs.currency) + ' with your split.';
        // Keeping the buy-in matters more to the table than one colour's count.
        action = p.tweak ? { act: 'manual-set', id: p.tweak.id, value: p.tweak.per, label: 'Give ' + p.tweak.per + ' ' + chipName(p.tweak.id) + ' each' }
          : p.near ? { act: 'manual-buyin', value: p.near, label: 'Make it ' + money(p.near, prefs.currency) } : { act: 'sheet', sheet: 'options', label: 'Change the split' };
        break;
      case 'manual-numbers':
        title = 'Your split can’t make this buy-in';
        body = 'Your split is ' + fmtNumber(p.points, 0) + ' points a stack, which isn’t a whole number of points per ' + prefs.currency + '1 at this buy-in.';
        action = p.near ? { act: 'manual-buyin', value: p.near, label: 'Make it ' + money(p.near, prefs.currency) } : { act: 'sheet', sheet: 'options', label: 'Change the split' };
        break;
      default:
        title = 'That buy-in is awkward';
        body = 'No sensible chip values add up to that exactly. Try a rounder amount.';
        action = { act: 'edit-box', label: 'Or change the chip set' };
    }
    return { title: title, body: body, action: action };
  }

  /* The one tap that fixes a problem, as a button. */
  function actionButton(a, cls) {
    if (!a) return '';
    return '<button class="' + cls + '" data-act="' + a.act + '"' + (a.value != null ? ' data-value="' + a.value + '"' : '') +
      (a.id ? ' data-id="' + esc(a.id) + '"' : '') + (a.sheet ? ' data-sheet="' + a.sheet + '"' : '') + '>' + esc(a.label) + '</button>';
  }
  /* Under the buy-in: what each player will get, or why these chips, players and amount don't
   * work together, with the one tap that fixes it. Nothing is said until an amount is typed. */
  function fitHtml() {
    if (!(parseMoney(prefs.buyIn) > 0)) return '';
    compute();
    if (solved.problem) {
      var p = problemInfo(solved.problem), a = p.action;
      return '<span class="warn">' + esc(p.body) + '</span>' + actionButton(a, 'felt-link');
    }
    var opt = option(), cur = prefs.currency, values = opt.lines.map(function (l) { return l.value; });
    return (prefs.manual.on ? 'Your split: ' : 'Each player gets ') + '<b>' + opt.chipsPerPlayer + ' chips</b> · blinds <b>' + esc(chipText(opt.smallBlind, values, cur, opt.rate)) + '</b> and <b>' + esc(chipText(opt.bigBlind, values, cur, opt.rate)) + '</b>';
  }
  /* The host's own split, in the Options sheet: a stepper per colour, what each colour comes out
   * worth, and whether it works. */
  function manualHtml(opt) {
    var cur = prefs.currency, values = opt ? opt.lines.map(function (l) { return l.value; }) : [];
    var rows = prefs.chips.filter(function (c) { return chipCount(c) > 0; }).map(function (c) {
      var n = prefs.manual.per[c.id] || 0, max = manualMax(c), line = opt && opt.lines.filter(function (l) { return l.id === c.id; })[0];
      var name = chipName(c.id);
      return '<div class="split-row"><span class="chip sm" style="' + chipStyle(c.color) + '"></span><span class="row-name"><b>' + esc(name) + '</b>' +
        '<small>' + (line ? esc(chipLabel(line.value, values, cur, opt.rate)) + ' each' : n ? '' : 'Not used') + '</small></span>' +
        '<div class="stepper"><button data-act="manual-step" data-id="' + esc(c.id) + '" data-by="-1" aria-label="One fewer ' + esc(name) + '"' + (n > 0 ? '' : ' disabled') + '>&minus;</button>' +
        '<output aria-label="' + esc(name) + ' per player">' + n + '</output>' +
        '<button data-act="manual-step" data-id="' + esc(c.id) + '" data-by="1" aria-label="One more ' + esc(name) + '"' + (n < max ? '' : ' disabled') + '>+</button></div></div>';
    }).join('');
    var status;
    if (!(parseMoney(prefs.buyIn) > 0)) status = '<p class="sheet-note">Type a buy-in to see what each colour is worth.</p>';
    else if (solved.problem) {
      var p = problemInfo(solved.problem);
      status = '<p class="sheet-note warn">' + esc(p.body) + '</p>' + (p.action && p.action.act !== 'sheet' ? actionButton(p.action, 'btn small') : '');
    } else {
      status = '<p class="sheet-note">' + opt.chipsPerPlayer + ' chips each, worth ' + esc(money(parseMoney(prefs.buyIn), cur)) +
        ' · blinds ' + esc(chipText(opt.smallBlind, values, cur, opt.rate) + ' / ' + chipText(opt.bigBlind, values, cur, opt.rate)) + '</p>';
    }
    return '<div class="split-list">' + rows + '</div>' + status;
  }
  function canCreate() { return parseMoney(prefs.buyIn) > 0 && !solved.problem && !!option(); }
  function updateFit() {
    var line = $('#fitLine');
    if (!line) return;
    line.innerHTML = fitHtml();
    var ok = canCreate();
    $$('#buyNext').forEach(function (b) { b.disabled = !ok; });
    $$('#buyOptions').forEach(function (b) { b.disabled = !(parseMoney(prefs.buyIn) > 0 && (ok || prefs.manual.on)); });
  }
  function gameCard(g) {
    var r = Core.results(g);
    var counted = g.players.length - r.waiting;
    return '<button class="game-card" data-act="open-game" data-id="' + esc(g.id) + '">' +
      '<span class="gc-kicker"><i></i>In play' + (isHost(g) ? '' : ' · hosted by ' + esc(g.hostName)) + '</span>' +
      '<b>' + esc(g.name) + '</b><span class="gc-sub">' + g.players.length + ' players · ' + esc(money(r.pot, g.currency)) + ' in the pot' +
      (counted ? ' · ' + counted + ' counted' : '') + '</span></button>';
  }
  function gameFrame(o) {
    var g = game();
    if (form) return frame(Object.assign({ back: true, title: esc(g.name) }, o)); // opened from a counting link: nothing but the count
    return frame(Object.assign({
      back: true, title: esc(g.name), sub: isHost(g) ? '' : 'hosted by ' + esc(g.hostName),
      right: '<button class="icon-btn glass" data-act="sheet" data-sheet="menu" aria-label="More">' + ICON.more + '</button>',
    }, o));
  }
  /* Every colour came back exactly as it was handed out. Only known when everyone was counted in
   * chips and nobody came back in for another amount (Core.results gives chips then). */
  function allThere(r) { return !!r.chips && !r.offs.length && r.chips.out === r.chips.counted; }
  /* A line across a screen that says how something stands: kind is 'good', 'bad' or 'note'. The
   * mark says which it is as well as the colour does. title and text are HTML. */
  function bannerHtml(kind, title, text) {
    return '<div class="banner ' + kind + '" role="status"><i class="banner-mark" aria-hidden="true">' + (kind === 'good' ? '&#10003;' : '!') + '</i>' +
      '<p><b>' + title + '</b>' + (text ? '<span>' + text + '</span>' : '') + '</p></div>';
  }
  /* A list with nothing in it yet: said on the felt itself, not in an empty card. */
  function emptyHtml(icon, title, text) {
    return '<div class="center vacant"><span class="vacant-icon">' + icon + '</span><h2>' + title + '</h2><p class="lede">' + text + '</p></div>';
  }
  function goneFrame() {
    return frame({
      back: true, body: '<div class="center"><h1>That game is gone</h1><p class="lede">The host may have deleted it.</p></div>',
      dock: '<button class="btn primary big" data-act="tab" data-tab="home">Back to the start</button>',
    });
  }
  function myRow(g, r) {
    var mine = myPlayer(g);
    return mine ? r.rows.filter(function (x) { return x.pid === mine.pid; })[0] : null;
  }

  /* ── The screens ─────────────────────────── */
  var screens = {
    home: function () {
      var live = data.games.filter(function (g) { return g.status === 'play'; });
      var body = '';
      if (installTipShown()) {
        body += '<div class="tip"><p>Keep it one tap away: tap <span class="tip-icon">' + ICON.share + '</span> then <b>Add to Home Screen</b>.</p>' +
          '<button class="x-btn" data-act="dismiss-tip" aria-label="Hide this tip">&times;</button></div>';
      }
      if (live.length) {
        body += '<div class="center top"><h1>' + (live.length === 1 ? 'Game on' : 'Games on') + '</h1>' +
          '<div class="cards">' + live.slice(0, 2).map(gameCard).join('') + '</div>' +
          (live.length > 2 ? '<button class="felt-link" data-act="tab" data-tab="history" data-seg="nights">+' + (live.length - 2) + ' more in Stats</button>' : '') + '</div>';
      } else {
        var art = [['#f1efe6', 9], ['#c8372d', 14], ['#2f5fb3', 7]].map(function (s, i) { return stacksHtml(s[0], s[1], i * 9); }).join('');
        body += '<div class="center"><div class="art">' + art + '</div><h1>Poker night, sorted</h1>' +
          '<p class="lede">Hand out the chips, then see who pays whom.</p></div>';
      }
      var dock = '<button class="btn primary big" data-act="new-game">' + (live.length ? 'Start another game' : 'New game') + '</button>';
      if (!prefs.signedIn) dock += '<button class="felt-link" data-act="go" data-to="account">Playing with friends’ phones? Create an account</button>';
      return frame({ right: accountButton(), body: body, dock: dock, tabs: true, cls: 'home' });
    },

    /* Who is playing: the people from earlier nights as tiles, the ones from the last game ticked
     * already, and one number that follows the ticks. The big − and + are for seats nobody has a
     * name for. A host with no nights yet sees the number alone, and a tile to add a name. */
    players: function () {
      var n = playerCount(), picked = selFriends().map(function (f) { return f.name; }).concat(selNames().map(function (p) { return p.name; }));
      var others = n - 1 - picked.length;
      var caption = picked.length ? 'You, ' + picked.map(nm).join(', ') + (others ? ' + ' + plural(others, 'other') : '') : 'You and ' + plural(n - 1, 'other');
      var tiles = knownFriends().map(function (f) {
        return tileHtml('toggle-friend', 'data-id="' + esc(f.id) + '"', f.name, prefs.friendIds.indexOf(f.id) >= 0);
      }).join('') + knownNames().map(function (p) {
        return tileHtml('toggle-name', 'data-key="' + esc(p.key) + '"', p.name, prefs.names.indexOf(p.key) >= 0);
      }).join('');
      var add = function (label) { return '<button class="tile add" data-act="new-name" aria-label="Add a name"><span class="avatar">+</span><small>' + label + '</small></button>'; };
      var stepper = '<div class="big-stepper"><button data-act="players-step" data-by="-1" aria-label="One player fewer"' + (n <= 2 ? ' disabled' : '') + '>&minus;</button>' +
        '<output class="' + (ui.pop ? 'pop' : '') + '" aria-live="polite">' + n + '</output>' +
        '<button data-act="players-step" data-by="1" aria-label="One player more"' + (n >= MAX_PLAYERS ? ' disabled' : '') + '>+</button></div>' +
        '<p class="caption">' + caption + '</p>';
      return frame({
        back: true, dots: dots(),
        body: tiles ? '<h1>Who’s playing?</h1><p class="lede">Count yourself too.</p>' + stepper + '<div class="tiles scroll">' + tiles + add('New') + '</div>'
          : '<h1>How many players?</h1><p class="lede">Count yourself too.</p><div class="grow"></div>' + stepper + '<div class="tiles lone">' + add('Add a name') + '</div><div class="grow"></div>',
        dock: '<button class="btn primary big" data-act="next">Next</button>',
      });
    },

    buyin: function () {
      var cents = parseMoney(prefs.buyIn), fit = fitHtml(), ok = canCreate() && !ui.busy, tune = cents > 0 && (ok || prefs.manual.on);
      var quick = [5, 10, 20, 50, 100].map(function (v) {
        return '<button data-act="quick-buy" data-buy="' + v + '" class="' + (cents === v * 100 ? 'on' : '') + '">' + esc(prefs.currency) + v + '</button>';
      }).join('');
      return frame({
        back: true, dots: dots(),
        body: '<h1>How much to buy in?</h1><p class="lede">What each player pays for their chips.</p><div class="grow"></div>' +
          '<div class="amount"><select id="currency" aria-label="Currency">' + Core.CURRENCIES.map(function (c) {
            return '<option' + (c === prefs.currency ? ' selected' : '') + '>' + c + '</option>';
          }).join('') + '</select><input id="buyIn" type="text" inputmode="decimal" autocomplete="off" value="' + esc(prefs.buyIn) + '" aria-label="Buy-in"></div>' +
          '<div class="quick" id="quickBuy" role="group" aria-label="Common buy-ins">' + quick + '</div>' +
          '<p class="fit-line" id="fitLine" aria-live="polite">' + fit + '</p><div class="grow two"></div>',
        dock: '<div class="dock-row"><button class="btn" data-act="sheet" data-sheet="options" id="buyOptions"' + (tune ? '' : ' disabled') + '>Options</button>' +
          '<button class="btn primary big" data-act="start-game"' + (ok ? '' : ' disabled') + ' id="buyNext">Create game</button></div>',
      });
    },

    box: function () {
      if (!ui.boxCustom) {
        var last = function (key) { return prefs.set === key ? '<span class="choice-kicker"><i></i>Last used</span>' : ''; };
        var set = function (key, title, sub) {
          var chips = PRESETS[key].map(function (row) { return '<span class="chip sm" style="' + chipStyle(presetColour(row[0])) + '"></span>'; }).join('');
          return '<button class="choice' + (prefs.set === key ? ' current' : '') + '" data-act="pick-set" data-set="' + key + '"><span class="choice-text">' + last(key) + '<b>' + title + '</b><small>' + sub + '</small></span><span class="choice-chips">' + chips + '</span></button>';
        };
        var mine = '';
        if (prefs.mine) {
          var total = prefs.mine.chips.reduce(function (a, c) { return a + (/^\d+$/.test(String(c.count).trim()) ? parseInt(c.count, 10) : 0); }, 0);
          var gaps = needNumber(prefs.mine.chips, prefs.mine.numbers);
          mine = '<button class="choice' + (prefs.set === 'mine' ? ' current' : '') + '" data-act="use-saved"><span class="choice-text">' + last('mine') + '<b>Your chip set</b><small>' +
            (gaps.length ? '<span class="warn">' + esc(namesOf(gaps)) + (gaps.length === 1 ? ' needs its number' : ' need their numbers') + '</span>'
              : fmtNumber(total, 0) + ' chips' + (prefs.mine.numbers ? ' · with numbers' : '')) + '</small></span>' +
            '<span class="choice-chips">' + prefs.mine.chips.slice(0, 6).map(function (c) { return '<span class="chip sm" style="' + chipStyle(c.color) + '"></span>'; }).join('') + '</span></button>';
        }
        return frame({
          back: true, dots: dots(),
          body: '<h1>Which chip set do you have?</h1><p class="lede">' + (prefs.set ? 'Tap the set on the table tonight.' : 'Tap the set you’re playing with.') + '</p><div class="grow"></div><div class="choices">' + mine +
            set('300', '300 chips', 'The usual case') + set('500', '500 chips', 'The big case') +
            '<button class="choice quiet" data-act="custom-set"><span class="choice-text"><b>' + (mine ? 'Change your set' : 'Something else') + '</b><small>' + (mine ? 'Colours, counts or numbers' : 'Tell the app what’s in it') + '</small></span><span class="choice-go">' + ICON.back + '</span></button>' +
            '</div><div class="grow two"></div>',
        });
      }
      var worth = numbersOn(), only = prefs.chips.length <= 1;
      var rows = prefs.chips.map(function (c) {
        var n = esc(c.name || 'chip');
        return '<div class="chip-row" data-id="' + esc(c.id) + '">' +
          '<label class="chip" style="' + chipStyle(c.color) + '" title="Change colour"><input type="color" data-field="chip-color" value="' + validHex(c.color) + '" aria-label="Colour of ' + n + ' chips"></label>' +
          '<input type="text" data-field="chip-name" value="' + esc(c.name) + '" maxlength="18" autocomplete="off" autocapitalize="words" enterkeyhint="done" aria-label="Chip name">' +
          '<input type="text" class="num" inputmode="numeric" data-field="chip-count" value="' + esc(c.count) + '" maxlength="5" autocomplete="off" aria-label="How many ' + n + ' chips">' +
          (worth ? '<input type="text" class="num" inputmode="decimal" data-field="chip-lock" value="' + esc(c.lock) + '" placeholder="?" maxlength="8" autocomplete="off" aria-label="The number printed on ' + n + ' chips">' : '') +
          '<button class="x-btn" data-act="remove-chip" aria-label="Remove ' + n + ' chips"' + (only ? ' disabled' : '') + '>&times;</button></div>';
      }).join('');
      return frame({
        back: true, dots: dots(),
        body: '<h1>What’s in your set?</h1><p class="lede"><b id="chipTotal"></b> · one row per colour.</p>' +
          '<div class="panel box scroll' + (worth ? ' with-worth' : '') + '">' +
          '<div class="chip-rows-head" aria-hidden="true"><span></span><span>Colour</span><span>Count</span>' + (worth ? '<span>Number</span>' : '') + '<span></span></div>' +
          '<div class="chip-rows">' + rows + '</div>' +
          '<div class="row-actions"><button class="link" data-act="add-chip">+ Add a colour</button>' +
          '<button class="link quiet" data-act="toggle-worth">' + (worth ? 'My chips have no numbers' : 'My chips have numbers on them') + '</button></div>' +
          (worth ? '<p class="hint">Type the number printed on each chip. The app works out what a buy-in gets.</p>' : '') +
          '<p class="need-msg" id="needMsg" role="alert"></p></div>',
        dock: '<div class="dock-row"><button class="btn" data-act="reset-box">Reset</button><button class="btn primary big" data-act="next">Save</button></div>',
      });
    },

    /* Shown once, straight after the game is created: what to do with the chips before the first
     * hand. It reads from the game itself, so it is exactly what every phone will show. */
    brief: function () {
      var g = game();
      if (!g) return goneFrame();
      var cur = g.currency, values = gameValues(g), info = ui.brief && ui.brief.id === g.id ? ui.brief : {};
      var total = g.lines.reduce(function (a, l) { return a + l.perPlayer; }, 0), n = 0;
      var step = function (title, sub) {
        return '<div class="todo-step" style="--n:' + n + '"><i>' + (++n) + '</i><span><b>' + title + '</b><small>' + sub + '</small></span></div>';
      };
      var worth = stackWorthText(g);
      var change = isHost(g) && g.status === 'play' ? '<button class="felt-link" data-act="edit-split">Change the chips</button>' : '';
      var body = '<h1>Get the table ready</h1><div class="grow center deal">' + step('Give each player ' + total + ' chips', worth) +
        pilesHtml(inPlay(g), cur, g.rate) + change + '</div><div class="todo">' +
        (info.reserve ? step('Keep ' + plural(info.reserve, 'spare stack') + ' ready', 'For anyone who buys back in')
          : step('Put the other chips away', 'Bring them out if someone buys back in')) +
        step('Blinds start at ' + esc(chipText(g.smallBlind, values, cur, g.rate)) + ' and ' + esc(chipText(g.bigBlind, values, cur, g.rate)), 'Small blind, then big blind') +
        (info.invited ? step('Your friends can open the game now', 'It’s on their Play tab') : '') + '</div>';
      return frame({ back: true, title: esc(g.name), body: body, dock: '<button class="btn primary big" data-act="start-playing">Start playing</button>' });
    },

    table: function () {
      var g = game();
      if (!g) return goneFrame();
      var r = Core.results(g), cur = g.currency, n = g.players.length, mine = myRow(g, r);
      var html = '<div class="felt-center">' + potChips(g, r) + '<div class="fc-pot" id="pot">' + esc(money(r.pot, cur)) + '</div><div class="fc-sub">in the pot</div></div>';
      // Where each seat goes is worked out from the table's real size once it is on the page
      // (placeSeats); until then everyone waits in the middle, out of sight.
      g.players.forEach(function (p, i) {
        html += '<button class="seat' + (isMine(g, p) ? ' me' : '') + (r.rows[i].filled ? ' counted' : '') + '" data-act="seat" data-pid="' + esc(p.pid) + '" style="--n:' + i + '">' +
          avatar(p.name, '', (r.rows[i].buys ? '<span class="rebuy-badge">+' + r.rows[i].buys + '</span>' : '') + (r.rows[i].filled ? '<span class="done-badge">&#10003;</span>' : '')) +
          '<span class="seat-name">' + esc(nameOf(g, p)) + '</span></button>';
        if (p.pid === g.dealer) html += '<div class="dealer" title="Dealer" data-seat="' + i + '">D</div>';
      });
      var open = g.status === 'play';
      var hint = !open ? 'This night is finished.'
        : mine && !mine.filled ? 'You’re in for ' + money(mine.paid, cur) + '.' + (isHost(g) ? ' Tap a player to change them.' : '')
          : isHost(g) ? 'Tap a player to change them.' : '';
      var dock;
      if (!open) dock = '<button class="btn primary big" data-act="go" data-to="settle">See the results</button>';
      else {
        // A player's Cash out is their own count. The host's opens the list of everyone first: that is
        // where a counting link is sent from and where the counts come in, with "Count my chips" as
        // its main button, so the host's own count is one tap further and the link can go out before it.
        dock = '<div class="dock-row"><button class="btn" data-act="rebuy-start">Rebuy</button>' +
          (mine && !mine.filled && !isHost(g) ? '<button class="btn primary big" data-act="count-for" data-pid="' + esc(mine.pid) + '">Cash out</button>'
            : '<button class="btn primary big" data-act="go" data-to="settle">' + (r.done ? 'See who pays whom' : mine && !mine.filled ? 'Cash out' : 'See who’s left') + '</button>') + '</div>';
      }
      return gameFrame({
        body: '<div class="felt-wrap' + (n > 10 ? ' full' : '') + '"><div class="felt" id="felt" data-seats="' + n + '">' + html + '</div></div><p class="felt-hint">' + esc(hint) + '</p>',
        dock: dock,
      });
    },

    count: function () {
      var g = game();
      if (!g) return goneFrame();
      var c = ui.count, p = c && playerOf(g, c.pid);
      if (!p) {
        p = myPlayer(g);
        if (!p) return goneFrame();
        startCount(g, p.pid);
        c = ui.count;
      }
      var cur = g.currency, values = gameValues(g);
      var open = canEdit(g, p), own = isMine(g, p);
      var off = open ? '' : ' disabled';
      var busy = !!ui.scanJob && ui.scanJob.pid === c.pid && ui.scanJob.gameId === g.id; // photo taken, being counted
      var entry;
      if (c.mode === 'chips') {
        entry = '<div class="panel count-rows scroll">' + g.lines.map(function (l) {
          return '<div class="count-row"><span class="chip" style="' + chipStyle(l.color) + '"></span>' +
            '<div class="count-name"><b>' + esc(l.name) + '</b><small>' + esc(chipLabel(l.value, values, cur, g.rate)) + ' each</small></div>' +
            '<div class="stepper"><button data-act="count-step" data-cid="' + l.id + '" data-by="-1" aria-label="One ' + esc(l.name) + ' chip fewer"' + off + '>&minus;</button>' +
            '<input type="text" inputmode="numeric" maxlength="4" autocomplete="off" data-field="count-chip" data-cid="' + l.id + '" value="' + esc(c.counts[l.id]) + '" placeholder="0" aria-label="' + esc(l.name) + ' chips"' + off + '>' +
            '<button data-act="count-step" data-cid="' + l.id + '" data-by="1" aria-label="One ' + esc(l.name) + ' chip more"' + off + '>+</button></div></div>';
        }).join('') + '</div>';
      } else {
        entry = '<div class="amount"><span class="amount-cur">' + esc(cur) + '</span><input type="text" inputmode="decimal" maxlength="9" autocomplete="off" data-field="count-amount" value="' + esc(c.amount) + '" placeholder="0" aria-label="Amount at the end of the night"' + off + '></div>';
      }
      // The host going round the table: Done leads straight to the next player, and says who that is.
      var after = open ? roundAfter(g, c.pid) : [];
      var next = after.length ? '<p class="dock-line">Next: <b>' + nm(nameOf(g, after[0])) + '</b> · ' + after.length + ' left</p>' : '';
      return gameFrame({
        body: '<h1>' + (own ? 'Count your chips' : 'Count ' + nm(p.name) + '’s chips') + '</h1>' +
          (busy ? '<p class="lede scan-busy" role="status"><i class="spin"></i>Counting ' + (own ? 'your' : nm(p.name) + '’s') + ' chips. You can put the phone down.</p>'
            : '<p class="lede">' + (c.mode === 'chips' ? 'How many of each colour ' + (own ? 'do you' : 'do they') + ' have left?' : 'What are ' + (own ? 'your' : 'their') + ' chips worth in total?') + '</p>') + entry +
          '<div class="count-total" id="countTotal"></div>' +
          (open ? '<button class="felt-link" data-act="count-mode">' + (c.mode === 'chips' ? 'Type the total instead' : 'Count chips instead') + '</button>' : ''),
        dock: !open ? '<button class="btn primary big" data-act="go" data-to="settle">See the results</button>'
          // One button besides Done (owner, 30 Nov 2026): Scan opens the camera, which has Photos beside the shutter.
          : next + (c.mode === 'chips' && canScan(g) ? '<div class="dock-row"><button class="btn" data-act="count-photo"' + (busy ? ' disabled' : '') + '>' + ICON.camera + 'Scan</button><button class="btn primary big" data-act="save-count">Done</button></div>'
            : '<button class="btn primary big" data-act="save-count">Done</button>'),
      });
    },

    /* Waiting for counts, then who pays whom. */
    settle: function () {
      var g = game();
      if (!g) return goneFrame();
      var r = Core.results(g), cur = g.currency, host = isHost(g), open = g.status === 'play';
      var byPid = {};
      g.players.forEach(function (p) { byPid[p.pid] = p; });
      var mine = myRow(g, r);

      if (!r.done) {
        var via = (prefs.sheets[g.id] || {}).via || {};
        var waitingFor = r.rows.filter(function (x) { return !x.filled; });
        var title = waitingFor.length === 1 ? 'Waiting for ' + (isMine(g, byPid[waitingFor[0].pid]) && me().username ? 'you' : esc(waitingFor[0].name)) : 'Waiting for ' + waitingFor.length + ' players';
        var rows = r.rows.map(function (x, i) {
          var p = byPid[x.pid], editable = canEdit(g, p);
          var right = x.filled ? '<span class="tick">&#10003;</span>' : editable ? '<span class="tag">Count</span>' : '<span class="waiting">waiting</span>';
          return '<' + (editable ? 'button data-act="count-for" data-pid="' + esc(x.pid) + '"' : 'div') + ' class="row" style="--n:' + i + '">' + avatar(p.name, 'sm') +
            '<span class="row-name"><b>' + esc(nameOf(g, p)) + '</b><small>' + (x.filled ? (via[x.pid] ? 'sent their count' : 'counted') : 'in for ' + esc(money(x.paid, cur))) + '</small></span>' + right + '</' + (editable ? 'button' : 'div') + '>';
        }).join('');
        // Friends who don't have the app count from a link the host sends to the group. Beside the main
        // button, host only; on a narrow phone the words shrink to "Send a link" so both stay on one line.
        var send = host && open ? '<button class="btn link-btn" data-act="send-link"' + (ui.linking ? ' disabled' : '') + '><span class="long">Send a counting link</span><span class="short">Send a link</span></button>' : '';
        var main = mine && !mine.filled && open ? '<button class="btn primary big" data-act="count-for" data-pid="' + esc(mine.pid) + '">Count my chips</button>'
          : '<button class="btn primary big" data-act="back">Back to the table</button>';
        return gameFrame({
          body: '<h1>' + title + '</h1><p class="lede">' + (!host ? 'Everyone counts their own chips.' : linkOut(g) ? 'Counts sent from your link land here. Tap a player to count for them.' : 'Tap a player to count their chips for them.') + '</p><div class="panel list scroll">' + rows + '</div>',
          dock: send ? '<div class="dock-row">' + send + main + '</div>' : main,
        });
      }

      var body = '<h1>' + (open ? 'Who pays whom' : 'Final results') + '</h1>';
      var offs = r.offs.map(function (o) { return esc(o.name) + ': ' + Math.abs(o.off) + (o.off > 0 ? ' too many' : ' missing'); }).join(' · ');
      if (r.diff !== 0) {
        body += bannerHtml('bad', 'The chips are ' + esc(money(Math.abs(r.diff), cur)) + (r.diff > 0 ? ' over' : ' short'), offs || 'Worth a recount before anyone pays.');
      } else if (allThere(r)) {
        // The app used to speak up only when something was missing. When every colour comes back
        // exactly as it went out, it says so: that is what vouches for the counts, scanned or not.
        body += bannerHtml('good', 'Every chip is accounted for', fmtNumber(r.chips.counted, 0) + ' of ' + fmtNumber(r.chips.out, 0));
      } else if (offs) {
        body += bannerHtml('note', 'The money adds up, the colours don’t', offs); // two slips that happen to cancel out
      }
      if (mine && me().username) {
        body += '<div class="hero-result ' + netClass(mine.net) + '"><small>' + (mine.net > 0 ? 'You won' : mine.net < 0 ? 'You lost' : 'You broke') + '</small>' +
          '<b id="heroNet" data-net="' + mine.net + '">' + (mine.net === 0 ? 'even' : esc(money(Math.abs(mine.net), cur))) + '</b></div>';
      } else {
        // On a phone the whole table is looking at, lead with whoever took the most off it.
        var top = r.rows.reduce(function (a, x) { return Math.max(a, x.net); }, 0);
        var winners = r.rows.filter(function (x) { return top > 0 && x.net === top; }).map(function (x) { return nameOf(g, byPid[x.pid]); });
        if (winners.length) {
          body += '<div class="hero-result up"><small>' + (winners.length > 2 ? winners.length + ' players' : winners.map(nm).join(' and ')) + ' won the most</small>' +
            '<b id="heroNet" data-net="' + top + '">' + esc(money(top, cur)) + '</b></div>';
        }
      }
      var pays = r.payments.length ? r.payments.map(function (x, i) {
        var from = nameOf(g, byPid[x.from]), to = nameOf(g, byPid[x.to]);
        var yours = mine && me().username && (x.from === mine.pid || x.to === mine.pid);
        return '<div class="row pay' + (yours ? ' mine' : '') + '" style="--n:' + i + '">' + avatar(byPid[x.from].name, 'sm') +
          '<span class="row-name"><span><b>' + nm(from) + '</b> ' + (from === 'You' ? 'pay' : 'pays') + ' <b>' + nm(to === 'You' ? 'you' : to) + '</b></span></span>' +
          '<span class="amt">' + esc(money(x.amount, cur)) + '</span></div>';
      }).join('') : '<div class="empty">Everyone broke even. Nobody owes anybody.</div>';
      body += '<div class="panel list scroll">' + pays + '</div><button class="felt-link" data-act="sheet" data-sheet="results">Everyone’s results</button>';
      return gameFrame({
        body: body,
        dock: '<div class="dock-row"><button class="btn" data-act="share-results">Share</button>' +
          (open && host ? '<button class="btn primary big" data-act="close-game">Finish the night</button>'
            : '<button class="btn primary big" data-act="tab" data-tab="home">Done</button>') + '</div>',
      });
    },

    friends: function () {
      if (!prefs.signedIn) {
        return frame({
          right: accountButton(), tabs: true,
          body: '<div class="center"><div class="art people">' + avatar('Dana') + avatar('You', 'big') + avatar('Omer') + '</div>' +
            '<h1>Play on your own phones</h1><p class="lede">With an account, your friends see the game on their phones and count their own chips.</p></div>',
          dock: '<button class="btn primary big" data-act="go" data-to="account">Create an account</button>' +
            '<button class="felt-link" data-act="login-instead">I already have one</button>',
        });
      }
      var i = 0;
      var rows = data.requests.map(function (u) {
        return '<div class="row" style="--n:' + i++ + '">' + avatar(u.name, 'sm') + '<span class="row-name"><b>' + esc(u.name) + '</b><small>wants to be friends</small></span>' +
          '<button class="tag solid" data-act="accept-friend" data-id="' + esc(u.id) + '">Accept</button>' +
          '<button class="x-btn" data-act="remove-friend" data-id="' + esc(u.id) + '" data-quiet="1" aria-label="Decline ' + esc(u.name) + '">&times;</button></div>';
      }).join('');
      rows += data.friends.map(function (u) {
        return '<div class="row" style="--n:' + i++ + '">' + avatar(u.name, 'sm') + '<span class="row-name"><b>' + esc(u.name) + '</b><small>@' + esc(u.username) + '</small></span>' +
          '<button class="x-btn" data-act="remove-friend" data-id="' + esc(u.id) + '" data-name="' + esc(u.name) + '" aria-label="Remove ' + esc(u.name) + '">&times;</button></div>';
      }).join('');
      rows += data.sent.map(function (u) {
        return '<div class="row" style="--n:' + i++ + '">' + avatar(u.name, 'sm') + '<span class="row-name"><b>' + esc(u.name) + '</b><small>@' + esc(u.username) + '</small></span>' +
          '<span class="waiting">asked</span><button class="x-btn" data-act="remove-friend" data-id="' + esc(u.id) + '" data-quiet="1" aria-label="Take back the request to ' + esc(u.name) + '">&times;</button></div>';
      }).join('');
      return frame({
        right: accountButton(), tabs: true,
        body: '<h1>Friends</h1><form class="add-row" data-form="add-friend"><input type="text" id="friendName" placeholder="Add by username" maxlength="21" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="send" aria-label="A friend’s username">' +
          '<button class="btn primary" type="submit">Add</button></form>' +
          (rows ? '<div class="panel list scroll">' + rows + '</div>' : emptyHtml(ICON.friends, 'No friends yet', 'Invite someone, or add them by username.')),
        dock: '<button class="btn primary big" data-act="share-invite">Invite a friend</button>',
      });
    },

    history: function () {
      var done = data.games.filter(function (g) { return g.status === 'done'; });
      var inner, vacant = '';
      if (ui.seg.history !== 'nights') {
        // All time, per player: what they are up or down (Profit), or the nights they took the most (Wins).
        var wins = ui.seg.history === 'wins', list = Core.standings(done);
        if (wins) list.sort(function (a, b) { return b.wins - a.wins || b.wins / b.nights - a.wins / a.nights || allNet(b) - allNet(a); });
        var most = list.reduce(function (a, b) { return Math.max(a, wins ? b.wins : Math.abs(allNet(b))); }, 0) || 1;
        // One row per player: the name and the number on top, and under them a bar the full width
        // of the row. Profit grows right of a middle line and a loss left of it; wins grow from the left.
        inner = list.map(function (b, i) {
          var net = allNet(b), size = Math.round(((wins ? b.wins : Math.abs(net)) / most) * 100);
          var fill = wins ? b.wins : net; // nothing to draw for no wins, or for someone who is even
          var bar = wins ? '<span class="stand-bar one">' + (fill ? '<i style="width:' + size + '%"></i>' : '') + '</span>'
            : '<span class="stand-bar">' + (fill ? '<i class="' + (net < 0 ? 'down' : 'up') + '" style="width:' + size / 2 + '%"></i>' : '') + '</span>';
          var right = wins ? '<span class="net wins">' + b.wins + '</span>' : netsHtml(b.net);
          return '<button class="row stand" style="--n:' + i + '" data-act="standing" data-key="' + esc(b.key) + '"><span class="rank">' + (i + 1) + '</span>' +
            '<span class="stand-main"><span class="stand-top"><span class="stand-who"><b>' + esc(standName(b)) + '</b><small>' + (wins ? 'won ' + b.wins + ' of ' + b.nights : plural(b.nights, 'night')) + '</small></span>' +
            '<span class="stand-val">' + right + '</span></span>' + bar + '</span></button>';
        }).join('');
        if (!list.length) vacant = emptyHtml(ICON.history, 'No finished nights yet', 'Finish a game and everyone’s all-time total starts here.');
      } else {
        inner = data.games.length ? data.games.map(function (g, i) {
          var r = Core.results(g), when = new Date(g.createdAt), mine = myRow(g, r);
          var date = isNaN(when) ? '' : when.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' });
          var right = g.status === 'play' ? '<span class="tag">In play</span>'
            : mine && mine.filled ? '<span class="net ' + netClass(mine.net) + '">' + esc(netText(mine.net, g.currency)) + '</span>' : '';
          return '<button class="row" style="--n:' + i + '" data-act="open-game" data-id="' + esc(g.id) + '"><span class="row-name"><b>' + esc(g.name) + '</b><small>' + esc(date) + ' · ' + g.players.length + ' players · ' + esc(money(g.buyIn, g.currency)) + ' buy-in</small></span>' + right + '</button>';
        }).join('') : '';
        if (!data.games.length) vacant = emptyHtml(ICON.play, 'No games yet', 'Games you play will be listed here.');
      }
      return frame({
        right: accountButton(), tabs: true,
        body: '<h1>Stats</h1>' + segmented('history', [['board', 'Profit'], ['wins', 'Wins'], ['nights', 'Games']]) + (vacant || '<div class="panel list scroll">' + inner + '</div>'),
      });
    },

    /* A page opened from a counting link. First: who are you? Everyone at the table except the
     * host, whoever is counted already marked so nobody taps another person's name by mistake. */
    formwho: function () {
      var s = form.sheet;
      if (!s) {
        return frame({
          bare: true, title: '',
          body: form.error === 'gone' ? '<div class="center"><h1>This link has ended</h1><p class="lede">A counting link works for a day, or until the night is finished. Ask the host for a new one.</p></div>'
            : form.error ? '<div class="center"><h1>Can’t open the game</h1><p class="lede">' + esc(form.error) + '</p></div>'
              : '<div class="center"><p class="lede scan-busy" role="status"><i class="spin"></i>Opening the game…</p></div>',
          dock: form.error && form.error !== 'gone' ? '<button class="btn primary big" data-act="form-retry">Try again</button>' : '',
        });
      }
      var tiles = s.players.map(function (p) {
        return '<button class="tile' + (p.done ? ' done' : '') + '" data-act="form-pick" data-pid="' + esc(p.pid) + '"' + (p.done ? ' aria-label="' + esc(p.name) + ', already counted"' : '') + '>' +
          avatar(p.name, '', p.done ? '<span class="done-badge">&#10003;</span>' : '') + '<small>' + esc(p.name) + '</small></button>';
      }).join('');
      return frame({
        bare: true, title: esc(s.name),
        body: '<h1>Who are you?</h1><p class="lede">Tap your name to count your chips.</p><div class="tiles who scroll">' + tiles + '</div>',
      });
    },
    /* After Done: it was sent, what was sent, and how to put it right. */
    formsent: function () {
      var g = form.game, p = g && playerOf(g, form.pid), sent = p && form.sent[p.pid];
      if (!sent) return screens.formwho();
      return frame({
        bare: true, title: esc(g.name),
        body: '<div class="center"><span class="sent-mark" aria-hidden="true">&#10003;</span><h1>Sent</h1>' +
          '<p class="lede"><b>' + nm(p.name) + '</b>, your count is with the host:<br>' + sent.html + '</p>' +
          '<p class="fine">Wrong number? Count again. The last one you send is the one that counts.</p></div>',
        dock: '<button class="btn big" data-act="form-again">Count again</button><button class="felt-link" data-act="form-who">Not ' + nm(p.name) + '? Pick another name</button>',
      });
    },

    account: function () {
      if (prefs.signedIn) {
        return frame({
          back: true,
          body: '<div class="center">' + avatar(me().name, 'big') + '<h1>' + esc(me().name) + '</h1><p class="lede">@' + esc(me().username) + '</p></div>',
          dock: '<button class="btn primary big" data-act="share-invite">Invite a friend</button><button class="btn" data-act="logout">Log out</button>',
        });
      }
      var signup = ui.seg.account === 'signup';
      var why = prefs.pending ? (prefs.pending.g ? 'Sign in to join the game you were invited to.' : 'Sign in to add the friend who invited you.')
        : signup ? 'So friends can find you and see your games.' : 'Log in to see your friends and games.';
      return frame({
        back: true,
        body: '<h1>' + (signup ? 'Create your account' : 'Welcome back') + '</h1><p class="lede">' + why + '</p>' +
          segmented('account', [['signup', 'New here'], ['login', 'Log in']]) +
          '<form class="panel form" data-form="auth">' +
          (signup ? '<label>Your name<input type="text" id="accName" maxlength="24" autocomplete="name" autocapitalize="words" placeholder="What friends call you"></label>' : '') +
          '<label>Username<input type="text" id="accUser" maxlength="21" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="letters, numbers, _"></label>' +
          '<label>Password<input type="password" id="accPass" maxlength="200" autocomplete="' + (signup ? 'new-password' : 'current-password') + '" placeholder="' + (signup ? 'At least 8 characters' : '') + '"></label>' +
          '<p class="form-error" id="accError" role="alert">' + esc(ui.error) + '</p>' +
          '<button class="btn primary big" type="submit">' + (signup ? 'Create account' : 'Log in') + '</button></form>' +
          (signup ? '<p class="fine">There’s no email on the account, so a forgotten password can’t be reset.</p>' : ''),
      });
    },
  };

  /* All-time standings (Core.standings): a player's total across currencies (for ranking and the
   * bars), their name as this phone says it, and their totals as text, one per currency. */
  function allNet(b) { return Object.keys(b.net).reduce(function (a, c) { return a + b.net[c]; }, 0); }
  function standName(b) { return b.userId && b.userId === me().id && me().username ? 'You' : b.name || 'Player'; }
  function netsHtml(net) {
    return Object.keys(net).map(function (c) { return '<span class="net ' + netClass(net[c]) + '">' + esc(netText(net[c], c)) + '</span>'; }).join(' ');
  }
  function sumsText(sums) {
    var keys = Object.keys(sums);
    return keys.length ? keys.map(function (c) { return money(sums[c], c); }).join(' · ') : '–';
  }

  /* The four suits, drawn here so they are the same size on every phone (some draw a heart as an emoji). */
  var SUIT = {
    spade: '<svg viewBox="0 0 20 22" aria-hidden="true"><path d="M10 0C7 4.6 1 7.4 1 12.6c0 2.900 2.200 5 4.900 5 1.300 0 2.400-.5 3.100-1.200-.3 2-1.100 3.700-2.400 5h6.800c-1.300-1.300-2.100-3-2.400-5 .7.700 1.800 1.200 3.100 1.200 2.700 0 4.900-2.100 4.900-5C19 7.400 13 4.600 10 0z"/></svg>',
    heart: '<svg viewBox="0 0 20 22" aria-hidden="true"><path d="M10 20.500C3.800 15 1 11.800 1 7.600 1 4.600 3.200 2.500 5.900 2.500c1.700 0 3.200.9 4.100 2.400.9-1.500 2.400-2.400 4.100-2.400 2.700 0 4.900 2.100 4.900 5.100 0 4.200-2.800 7.400-9 12.900z"/></svg>',
    diamond: '<svg viewBox="0 0 20 22" aria-hidden="true"><path d="M10 .800l8 10.200-8 10.200L2 11z"/></svg>',
    club: '<svg viewBox="0 0 20 22" aria-hidden="true"><circle cx="10" cy="5.600" r="4.300"/><circle cx="5.200" cy="12.400" r="4.300"/><circle cx="14.800" cy="12.400" r="4.300"/><path d="M10 11c-.3 4.400-1.200 7.900-2.700 10.400h5.400C11.200 18.900 10.300 15.400 10 11z"/></svg>',
  };
  function awardsHtml(g, r) {
    var rows = r.rows.slice();
    var cards = [];
    var cur = g.currency;
    var add = function (suit, red, title, x, line) {
      cards.push('<div class="award"><div class="a-suit' + (red ? ' red' : '') + '">' + SUIT[suit] + '</div><small>' + title + '</small><b>' + esc(x.name || 'Player') + '</b><span>' + esc(line) + '</span></div>');
    };
    var top = rows.slice().sort(function (a, b) { return b.net - a.net; })[0];
    var bottom = rows.slice().sort(function (a, b) { return a.net - b.net; })[0];
    if (top.net > 0) add('spade', false, 'The shark', top, 'up ' + money(top.net, cur));
    if (bottom.net < 0) add('heart', true, 'Tonight’s sponsor', bottom, 'down ' + money(-bottom.net, cur));
    var rebuyer = rows.slice().sort(function (a, b) { return b.buys - a.buys; })[0];
    if (rebuyer.buys > 0) add('diamond', true, 'Never say die', rebuyer, plural(rebuyer.buys, 'rebuy'));
    var steady = rows.filter(function (x) { return x !== top && x !== bottom; }).sort(function (a, b) { return Math.abs(a.net) - Math.abs(b.net); })[0];
    if (steady) add('club', false, 'The rock', steady, steady.net === 0 ? 'broke exactly even' : (steady.net > 0 ? 'up ' : 'down ') + money(Math.abs(steady.net), cur));
    return cards.length ? '<div class="awards">' + cards.join('') + '</div>' : '';
  }

  /* ── Sheets: small panels that slide up over a screen ── */
  var sheets = {
    confirm: function (s) {
      return '<h2>' + esc(s.title) + '</h2>' + (s.detail ? '<p class="sheet-note">' + esc(s.detail) + '</p>' : '') +
        '<div class="sheet-actions even"><button class="btn" data-act="close-sheet">Cancel</button><button class="btn ' + (s.plain ? 'primary' : 'danger solid') + '" data-act="confirm-yes">' + esc(s.yes) + '</button></div>';
    },
    /* Everything that tunes the split, kept out of the way. */
    options: function () {
      var opt = solved.problem ? null : option(), cur = prefs.currency, manual = prefs.manual.on;
      if (!opt && !manual) return '';
      var styles = ['deep', 'classic', 'fast'];
      var pace = segHtml('pace', ['Long', 'Normal', 'Quick'].map(function (label, i) { return ['data-act="pace" data-style="' + styles[i] + '"', label]; }), Math.max(0, styles.indexOf(prefs.style)), 'small');
      var html = '<h2>Options</h2><div class="sheet-line"><span>Game length</span>' + pace + '</div>' +
        '<div class="sheet-line"><span>Spare stacks for rebuys</span><div class="stepper"><button data-act="reserve" data-by="-1" aria-label="Keep one fewer aside">&minus;</button><output>' + prefs.reserve + '</output><button data-act="reserve" data-by="1" aria-label="Keep one more aside">+</button></div></div>';
      html += '<div class="sheet-line"><span>Chips per player</span>' + segHtml('split-mode', [['data-act="split-mode" data-value="auto"', 'Automatic'], ['data-act="split-mode" data-value="manual"', 'My own']], manual ? 1 : 0, 'small') + '</div>';
      if (manual) html += manualHtml(opt);
      if (opt && !opt.rate && ratio(opt.lines.map(function (l) { return l.value; })) > 1) {
        html += '<div class="sheet-line"><span>Show chip values as</span>' + segHtml('display', [['data-act="display" data-display="cash"', 'Cash'], ['data-act="display" data-display="points"', 'Points']], prefs.display === 'points' ? 1 : 0, 'small') + '</div>';
      }
      if (!manual && solved.options.length > 1) {
        html += '<p class="sheet-label">' + (opt.rate ? 'How many points a buy-in gets' : 'Other ways to split the chips') + '</p><div class="options">' + solved.options.map(function (o, i) {
          var v = o.lines.map(function (l) { return l.value; });
          var title = o.rate ? fmtPoints(o.points) + (o.rate > 1 ? ' points' : ' ' + esc(cur)) : TAGS[o.tag];
          return '<button class="option" data-act="pick" data-pick="' + i + '" aria-pressed="' + (o === opt) + '"><b>' + title + '</b><small>' +
            o.chipsPerPlayer + ' chips · blinds ' + esc(chipText(o.smallBlind, v, cur, o.rate) + ' / ' + chipText(o.bigBlind, v, cur, o.rate)) + '</small></button>';
        }).join('') + '</div>';
      }
      return html + '<div class="sheet-actions"><button class="btn" data-act="edit-box">Change chip set</button><button class="btn primary" data-act="close-sheet">Done</button></div>';
    },
    /* Stacks the photo could not settle: the picture and the best reading, for a person to check. */
    scancheck: function (sheet) {
      var one = sheet.items.length === 1;
      return '<h2>Check ' + (one ? 'this stack' : 'these stacks') + '</h2><p class="sheet-note warn">The photo wasn’t clear enough to be sure of ' + (one ? 'it' : 'them') + '. What you see here is already in your numbers; change them if it’s wrong.</p>' +
        '<div class="check-stacks">' + sheet.items.map(function (it) {
          return '<div class="check-stack">' + (it.pic ? '<img src="' + it.pic + '" alt="">' : '') + '<span>' + esc(it.text) + '</span></div>';
        }).join('') + '</div><div class="sheet-actions"><button class="btn primary" data-act="close-sheet">OK</button></div>';
    },
    stacks: function () {
      var g = game();
      if (!g) return '';
      var cur = g.currency, values = gameValues(g);
      var total = g.lines.reduce(function (a, l) { return a + l.perPlayer; }, 0);
      return '<h2>Each player gets ' + total + ' chips</h2><p class="sheet-note">' + (g.rate ? stackWorthText(g) : esc(money(g.buyIn, cur)) + ' buy-in') +
        ' · blinds start at ' + esc(chipText(g.smallBlind, values, cur, g.rate)) + ' and ' + esc(chipText(g.bigBlind, values, cur, g.rate)) + '</p>' +
        '<div class="list">' + inPlay(g).map(function (l) {
          return '<div class="row"><span class="chip sm" style="' + chipStyle(l.color) + '"></span><span class="row-name"><b>' + l.perPlayer + ' × ' + esc(l.name) + '</b></span><span class="amt">' + esc(chipLabel(l.value, values, cur, g.rate)) + '</span></div>';
        }).join('') + '</div><div class="sheet-actions"><button class="btn" data-act="share-setup">Share</button>' +
        (isHost(g) && g.status === 'play' ? '<button class="btn" data-act="edit-split">Change</button>' : '') +
        '<button class="btn primary" data-act="close-sheet">Done</button></div>';
    },
    /* The host changes how many chips of each colour a player gets. Values and the buy-in stay;
     * the points in a stack follow the chips. */
    split: function () {
      var g = game(), d = ui.split;
      if (!g || !d || d.id !== g.id) return '';
      var cur = g.currency, values = gameValues(g);
      var draft = g.lines.map(function (l) { return Object.assign({}, l, { perPlayer: d.per[l.id] || 0 }); });
      var total = draft.reduce(function (a, l) { return a + l.perPlayer; }, 0);
      var rows = draft.map(function (l) {
        return '<div class="split-row"><span class="chip sm" style="' + chipStyle(l.color) + '"></span><span class="row-name"><b>' + esc(l.name) + '</b><small>' + esc(chipLabel(l.value, values, cur, g.rate)) + ' each</small></span>' +
          '<div class="stepper"><button data-act="split-step" data-id="' + esc(l.id) + '" data-by="-1" aria-label="One fewer ' + esc(l.name) + '"' + (l.perPlayer > 0 ? '' : ' disabled') + '>&minus;</button>' +
          '<output aria-label="' + esc(l.name) + ' per player">' + l.perPlayer + '</output>' +
          '<button data-act="split-step" data-id="' + esc(l.id) + '" data-by="1" aria-label="One more ' + esc(l.name) + '"' + (l.perPlayer < 200 ? '' : ' disabled') + '>+</button></div></div>';
      }).join('');
      var note = !total ? '<p class="sheet-note warn">Give each player at least one chip.</p>'
        : '<p class="sheet-note">' + plural(total, 'chip') + ' each · ' + stackWorthText(g, draft) + (g.rate ? '' : '. Chips are worth their share of the buy-in at cash-out.') + '</p>';
      return '<h2>Chips for each player</h2>' + '<div class="split-list">' + rows + '</div>' + note +
        '<div class="sheet-actions"><button class="btn" data-act="close-sheet">Cancel</button><button class="btn primary" data-act="split-save"' + (total ? '' : ' disabled') + '>Save</button></div>';
    },
    /* Buying back in. The host says who (s.pid unset); anyone else can only mean themselves.
     * One tap adds the buy-in. "A different amount" (s.custom) is for someone who comes back in
     * with, say, 20 at a table that bought in for 30: type it, then the same tap. */
    rebuy: function (s) {
      var g = game(), self = g && s.pid ? playerOf(g, s.pid) : null;
      if (!g || (s.pid && !self)) return '';
      var cur = g.currency;
      var field = !s.custom ? '' : '<label class="sheet-field">How much, in ' + esc(cur) + '?<input type="text" id="rebuyAmount" data-field="rebuy-amount" inputmode="decimal" maxlength="9" autocomplete="off" enterkeyhint="done" value="' + esc(s.amount || '') + '" placeholder="' + esc(fmtNumber(g.buyIn / 100, g.buyIn % 100 ? 2 : 0)) + '"' + (s.bad ? ' class="need"' : '') + '></label>' +
        '<p class="need-msg" id="rebuyNeed">' + (s.bad ? 'Type an amount above zero.' : '') + '</p>';
      var other = s.custom ? '' : '<button class="link quiet sheet-more" data-act="rebuy-custom">A different amount</button>';
      if (self) {
        return (s.custom ? '<h2>Buy back in</h2>' + field
          : '<h2>Buy back in for ' + esc(money(g.buyIn, cur)) + '?</h2><p class="sheet-note">This adds another buy-in to what you’re in for.</p>' + other) +
          '<div class="sheet-actions even"><button class="btn" data-act="close-sheet">Cancel</button><button class="btn primary" data-act="rebuy-pick" data-pid="' + esc(self.pid) + '">Rebuy</button></div>';
      }
      return '<h2>Who’s buying back in?</h2>' + (s.custom ? field : '<p class="sheet-note">Adds another ' + esc(money(g.buyIn, cur)) + ' for them.</p>') + '<div class="tiles">' + g.players.map(function (p) {
        return '<button class="tile" data-act="rebuy-pick" data-pid="' + esc(p.pid) + '">' + avatar(p.name) + '<small>' + esc(nameOf(g, p)) + '</small></button>';
      }).join('') + '</div>' + other + '<div class="sheet-actions"><button class="btn" data-act="close-sheet">Cancel</button></div>';
    },
    /* One player, all time: what they won and lost in total, their best and worst night, and
     * every night they played. */
    standing: function (s) {
      var b = Core.standings(data.games).filter(function (x) { return x.key === s.key; })[0];
      if (!b) return '';
      var best = b.games.reduce(function (a, x) { return x.net > a.net ? x : a; }), worst = b.games.reduce(function (a, x) { return x.net < a.net ? x : a; });
      var stat = function (label, value, cls) { return '<div class="stat"><small>' + label + '</small><b' + (cls ? ' class="' + cls + '"' : '') + '>' + esc(value) + '</b></div>'; };
      var nights = b.games.map(function (x) {
        var when = new Date(x.createdAt), date = isNaN(when) ? '' : when.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
        return '<button class="row" data-act="open-game" data-id="' + esc(x.id) + '"><span class="row-name"><b>' + esc(x.name) + '</b><small>' + esc(date) + (x.won ? ' · won the night' : '') + '</small></span>' +
          '<span class="net ' + netClass(x.net) + '">' + esc(netText(x.net, x.currency)) + '</span></button>';
      }).join('');
      // Someone without an account is offered as a tile for new games; this is where to stop that.
      var key = b.userId ? '' : Core.nameKey(b.name), offer = '';
      if (key && !Core.unnamed(b.name)) {
        offer = '<button class="link quiet sheet-more" data-act="suggest" data-key="' + esc(key) + '" data-name="' + esc(b.name) + '">' +
          (prefs.hidden.indexOf(key) >= 0 ? 'Suggest for new games again' : 'Don’t suggest for new games') + '</button>';
      }
      return '<div class="sheet-head">' + avatar(b.name) + '<div><h2>' + esc(standName(b)) + '</h2><p class="sheet-note">' + plural(b.nights, 'night') + ' · won ' + b.wins + '</p></div>' +
        '<span class="stand-net">' + netsHtml(b.net) + '</span></div>' +
        '<div class="stats">' + stat('Won in total', sumsText(b.won)) + stat('Lost in total', sumsText(b.lost)) +
        stat('Best night', netText(best.net, best.currency), netClass(best.net)) + stat('Worst night', netText(worst.net, worst.currency), netClass(worst.net)) + '</div>' +
        '<div class="list nights">' + nights + '</div>' + offer +
        '<div class="sheet-actions"><button class="btn primary" data-act="close-sheet">Done</button></div>';
    },
    player: function (s) {
      var g = game(), p = g && playerOf(g, s.pid);
      if (!p) return '';
      var cur = g.currency, edit = canEdit(g, p), host = isHost(g), own = isMine(g, p);
      var renamable = g.status === 'play' && ((host && !p.userId) || (own && !me().username));
      var html = '<div class="sheet-head">' + avatar(p.name) + '<div><h2>' + esc(nameOf(g, p)) + '</h2><p class="sheet-note">In for ' + esc(money(Core.paidIn(g, p), cur)) +
        (p.userId && !own ? ' · on their own phone' : '') + '</p></div></div>';
      if (renamable) html += '<label class="sheet-field">Name<input type="text" data-field="player-name" data-pid="' + esc(p.pid) + '" value="' + esc(p.name) + '" maxlength="20" autocomplete="off" autocapitalize="words" enterkeyhint="done"></label>';
      if (edit) {
        html += '<div class="sheet-line"><span>Rebuys</span><div class="stepper"><button data-act="rebuy" data-pid="' + esc(p.pid) + '" data-by="-1" aria-label="Remove a rebuy"' + (p.rebuys ? '' : ' disabled') + '>&minus;</button><output>' + (p.rebuys || 0) + '</output>' +
          '<button data-act="rebuy" data-pid="' + esc(p.pid) + '" data-by="1" aria-label="Add a rebuy">+</button></div></div>';
        // Each time they came back in for another amount, with a way to take it back.
        (p.adds || []).forEach(function (a, i) {
          html += '<div class="sheet-line"><span>Plus ' + esc(money(a, cur)) + '</span><button class="link quiet" data-act="rebuy-drop" data-pid="' + esc(p.pid) + '" data-at="' + i + '">Take back</button></div>';
        });
      } else if (g.status === 'play') html += '<p class="sheet-note">Only ' + esc(p.name) + ' or the host can change this.</p>';
      // Taking someone out of the game is rare and can't be undone by a slip: a quiet link, not a third button.
      if (g.status === 'play' && host && !own) html += '<button class="link quiet danger sheet-more" data-act="remove-player" data-pid="' + esc(p.pid) + '">Remove from this game</button>';
      var actions = '';
      if (edit) actions += '<button class="btn" data-act="count-for" data-pid="' + esc(p.pid) + '">Count chips</button>';
      return html + '<div class="sheet-actions">' + actions + '<button class="btn primary" data-act="close-sheet">Done</button></div>';
    },
    /* The counting link took a moment to make, and by then the phone no longer lets the page open
     * its share sheet unasked: one more tap does it. */
    linkready: function () {
      return '<h2>The link is ready</h2><p class="sheet-note">Send it to the group. Everyone taps their name and counts their own chips. It works for 24 hours.</p>' +
        '<div class="sheet-actions"><button class="btn" data-act="close-sheet">Cancel</button><button class="btn primary" data-act="share-ready">Send it</button></div>';
    },
    /* The "+" tile in the players step: one field. */
    newname: function () {
      return '<h2>Who’s new?</h2><form class="sheet-form" data-form="new-name"><input type="text" id="newName" placeholder="Their name" maxlength="20" autocomplete="off" autocapitalize="words" enterkeyhint="done" aria-label="Their name">' +
        '<div class="sheet-actions"><button class="btn" type="button" data-act="close-sheet">Cancel</button><button class="btn primary" type="submit">Add</button></div></form>';
    },
    /* A late arrival: the same tiles as in set-up, minus everyone already at the table, then a
     * field for someone new. */
    add: function () {
      var g = game();
      if (!g) return '';
      var here = g.players.map(function (p) { return p.userId; });
      var seated = g.players.filter(function (p) { return !p.userId; }).map(function (p) { return Core.nameKey(p.name); });
      var tiles = knownFriends().filter(function (f) { return here.indexOf(f.id) < 0; }).map(function (f) {
        return tileHtml('add-friend-to-game', 'data-id="' + esc(f.id) + '"', f.name);
      }).join('') + knownNames().filter(function (p) { return seated.indexOf(p.key) < 0; }).map(function (p) {
        return tileHtml('add-name-to-game', 'data-name="' + esc(p.name) + '"', p.name);
      }).join('');
      var html = '<h2>Add a player</h2>';
      if (tiles) html += '<div class="tiles">' + tiles + '</div>';
      html += '<form class="add-row" data-form="add-guest"><input type="text" id="guestName" placeholder="Their name" maxlength="20" autocomplete="off" autocapitalize="words" enterkeyhint="done" aria-label="Player name"><button class="btn" type="submit">Add</button></form>';
      return html + '<div class="sheet-actions">' + (prefs.signedIn ? '<button class="btn" data-act="share-game">Send a join link</button>' : '') + '<button class="btn primary" data-act="close-sheet">Done</button></div>';
    },
    /* Everyone's result, then the awards. */
    results: function () {
      var g = game();
      if (!g) return '';
      var r = Core.results(g), cur = g.currency, byPid = {};
      g.players.forEach(function (p) { byPid[p.pid] = p; });
      return '<h2>Everyone’s results</h2><div class="list">' + r.rows.slice().sort(function (a, b) { return b.net - a.net; }).map(function (x) {
        var p = byPid[x.pid], editable = canEdit(g, p);
        return '<' + (editable ? 'button data-act="count-for" data-pid="' + esc(x.pid) + '"' : 'div') + ' class="row">' + avatar(p.name, 'sm') +
          '<span class="row-name"><b>' + esc(nameOf(g, p)) + '</b><small>in for ' + esc(money(x.paid, cur)) + ' · ends with ' + esc(money(x.out, cur)) + '</small></span>' +
          '<span class="net ' + netClass(x.net) + '">' + esc(netText(x.net, cur)) + '</span></' + (editable ? 'button' : 'div') + '>';
      }).join('') + '</div>' + awardsHtml(g, r) + '<div class="sheet-actions"><button class="btn primary" data-act="close-sheet">Done</button></div>';
    },
    /* The rarely needed things, one list. */
    menu: function () {
      var g = game();
      if (!g) return '';
      var host = isHost(g), open = g.status === 'play';
      var item = function (act, label, extra) { return '<button class="menu-item' + (extra || '') + '" data-act="' + act + '">' + label + '</button>'; };
      var html = '<h2>' + esc(g.name) + '</h2><div class="menu">' + item('menu-stacks', 'Show what each player gets');
      if (host && open) html += item('menu-add', 'Add a player') + item('deal-button', 'Pick who deals first') + item('shuffle-seats', 'Shuffle the seats');
      if (prefs.signedIn && open) html += item('share-game', 'Send a join link');
      if (host) html += item('menu-rename', 'Rename this game');
      if (host && !open) html += item('reopen-game', 'Reopen this game');
      if (host) html += item('delete-game', 'Delete this game', ' danger');
      else if (open) html += item('leave-game', 'Leave this game', ' danger');
      return html + '</div><div class="sheet-actions"><button class="btn primary" data-act="close-sheet">Done</button></div>';
    },
    rename: function () {
      var g = game();
      if (!g) return '';
      // The name gets the whole width; dealing a new one is said in words under it.
      return '<h2>Rename this game</h2><form class="sheet-form" data-form="rename-game"><input type="text" id="gameName" value="' + esc(g.name) + '" maxlength="40" autocomplete="off" autocapitalize="words" enterkeyhint="done" aria-label="Name of this game">' +
        '<button class="link quiet sheet-more" type="button" data-act="roll-name">' + ICON.dice + 'Deal a new name</button>' +
        '<div class="sheet-actions"><button class="btn" type="button" data-act="close-sheet">Cancel</button><button class="btn primary" type="submit">Save</button></div></form>';
    },
  };

  /* ── Drawing ─────────────────────────────── */
  var calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  /* Counts a number up or down to its new value, quickly, so a change is seen rather than missed. */
  function tween(el, from, to, format) {
    if (!el || from === to || calm.matches) return;
    var start = performance.now(), ms = 320;
    (function step(now) {
      if (!el.isConnected) return;
      var k = Math.min(1, (now - start) / ms);
      k = 1 - Math.pow(1 - k, 3);
      el.textContent = format(k < 1 ? Math.round((from + (to - from) * k) / 100) * 100 : to);
      if (k < 1) requestAnimationFrame(step);
    })(start);
  }
  /* The table is a rounded rectangle whose ends are half circles, like a real poker table seen
   * from above. onRail gives the point d of the way round its edge (0 to 1, clockwise from the top
   * centre) and which way is outwards there, so seats can be spaced evenly whatever the screen. */
  function onRail(w, h, d) {
    var r = Math.min(w, h) / 2, a = w / 2 - r, b = h - 2 * r, q = (Math.PI * r) / 2;
    var parts = [a, q, b, q, 2 * a, q, b, q, a], s = ((d % 1) + 1) % 1 * (4 * q + 4 * a + 2 * b), i = 0;
    while (i < parts.length - 1 && s > parts[i]) s -= parts[i++];
    var t = parts[i] ? s / parts[i] : 0, quarter = Math.PI / 2;
    var arc = function (cx, cy, from) {
      var ang = from + t * quarter;
      return { x: cx + r * Math.cos(ang), y: cy + r * Math.sin(ang), nx: Math.cos(ang), ny: Math.sin(ang) };
    };
    switch (i) {
      case 0: return { x: w / 2 + s, y: 0, nx: 0, ny: -1 };
      case 1: return arc(w - r, r, -quarter);
      case 2: return { x: w, y: r + s, nx: 1, ny: 0 };
      case 3: return arc(w - r, h - r, 0);
      case 4: return { x: w - r - s, y: h, nx: 0, ny: 1 };
      case 5: return arc(r, h - r, quarter);
      case 6: return { x: 0, y: h - r - s, nx: -1, ny: 0 };
      case 7: return arc(r, r, 2 * quarter);
      default: return { x: r + s, y: 0, nx: 0, ny: -1 };
    }
  }
  /* Seats everyone round the table as it is on screen right now. Runs straight after the table is
   * drawn (before the browser shows it) and again whenever the screen changes size. */
  function placeSeats() {
    var felt = $('#felt');
    if (!felt) return;
    var w = felt.clientWidth, h = felt.clientHeight, seats = $$('.seat', felt), n = seats.length;
    if (!w || !h || !n) return;
    var put = function (el, p, by) {
      el.style.left = (p.x + p.nx * by).toFixed(1) + 'px';
      el.style.top = (p.y + p.ny * by).toFixed(1) + 'px';
    };
    var r = Math.min(w, h) / 2, round = 2 * Math.PI * r + 2 * (w - 2 * r) + 2 * (h - 2 * r);
    seats.forEach(function (el, i) { put(el, onRail(w, h, i / n), 7); }); // on the rail, half off the cloth
    // the dealer button lies on the cloth, just clockwise of its player
    $$('.dealer', felt).forEach(function (el) { put(el, onRail(w, h, Number(el.dataset.seat) / n + 40 / round), -34); });
    felt.classList.add('seated');
  }
  /* A few chips in the middle of the table that grow with the pot: one small stack per colour in
   * play, a chip or two more for every buy-in. Only there to make the table look played on. */
  function potChips(g, r) {
    var lines = inPlay(g).slice(0, 4), buys = Math.max(1, Math.round(r.pot / Math.max(1, g.buyIn)));
    if (!lines.length) return '';
    var total = Math.min(8 + buys * 2, 14 + lines.length * 6), share = [0.34, 0.28, 0.22, 0.16], index = 0;
    return '<div class="pot-chips" aria-hidden="true">' + lines.map(function (l, i) {
      var k = Math.max(2, Math.min(12, Math.round(total * share[i] * (4 / (lines.length + 1)))));
      var html = stacksHtml(l.color, k, index);
      index += k;
      return html;
    }).join('') + '</div>';
  }
  var seen = { id: null, pot: 0, rebuys: {} }; // the table as it was last drawn, to show what changed
  function afterTable() {
    var g = game();
    placeSeats();
    if (!g) return;
    var r = Core.results(g), same = seen.id === g.id, rebuys = {};
    if (same && seen.pot !== r.pot) tween($('#pot'), seen.pot, r.pot, function (v) { return money(v, g.currency); });
    g.players.forEach(function (p) {
      rebuys[p.pid] = (p.rebuys || 0) + (p.adds || []).length;
      if (same && rebuys[p.pid] > (seen.rebuys[p.pid] || 0)) {
        var seat = $('.seat[data-pid="' + p.pid + '"]');
        if (seat) seat.classList.add('bump');
      }
    });
    seen = { id: g.id, pot: r.pot, rebuys: rebuys };
  }
  /* Puts a screen on the page. Going from one tab to another, the tab bar itself is left alone
   * and only what is above it is swapped: a bar that is thrown away and rebuilt cannot glide,
   * and its glass flickers. Anything marked "ghost" is an old page on its way out. */
  function paint(html) {
    var app = $('#app'), nav = app.querySelector('.screen:not(.peek) > .tabs'), next = null, tmp;
    if (nav) {
      tmp = document.createElement('div');
      tmp.innerHTML = html;
      next = tmp.querySelector('.screen > .tabs');
    }
    if (!nav || !next) { app.innerHTML = html; return; }
    var scr = nav.parentNode, fresh = next.parentNode;
    scr.className = fresh.className;
    scr.setAttribute('data-screen', fresh.getAttribute('data-screen'));
    scr.style.cssText = fresh.style.cssText;
    while (scr.firstChild !== nav) scr.removeChild(scr.firstChild);
    while (fresh.firstChild !== next) scr.insertBefore(fresh.firstChild, nav);
    Array.prototype.slice.call(app.children).forEach(function (el) { if (el !== scr && !el.classList.contains('ghost')) el.remove(); });
    while (fresh.nextSibling) app.insertBefore(fresh.nextSibling, scr.nextSibling);
    // the tab bar: move the lens, light the right label, keep the friend-request badge current
    var glass = nav.querySelector('.lens'), was = nav.querySelectorAll('button'), now = next.querySelectorAll('button');
    glass.classList.remove('held');
    glass.style.setProperty('--i', next.querySelector('.lens').style.getPropertyValue('--i'));
    for (var i = 0; i < was.length; i++) {
      was[i].setAttribute('aria-selected', now[i].getAttribute('aria-selected'));
      if (was[i].innerHTML !== now[i].innerHTML) was[i].innerHTML = now[i].innerHTML;
    }
  }
  function render() {
    var entering = !!ui.anim;
    var html = screens[ui.screen]();
    if (ui.sheet && sheets[ui.sheet.type]) {
      var inner = sheets[ui.sheet.type](ui.sheet);
      if (inner) html += '<div class="sheet-wrap' + (ui.sheetIn ? ' in' : '') + '"><div class="sheet" role="dialog" aria-modal="true"><i class="grab"></i>' + inner + '</div></div>';
      else ui.sheet = null;
    }
    paint(html);
    ui.anim = '';
    if (updateReady) setTimeout(takeUpdate, 400); // a newer version is waiting for a quiet moment
    ui.sheetIn = false;
    ui.stale = false;
    ui.pop = false;
    if (ui.screen === 'box') { updateChipTotal(); showMissing(); }
    if (ui.screen === 'count') updateCountTotal();
    if (ui.screen === 'table') afterTable();
    if (ui.screen === 'settle' && entering) {
      var hero = $('#heroNet'), g = game();
      var net = hero ? Math.abs(Number(hero.dataset.net)) : 0;
      if (g && net) tween(hero, 0, net, function (v) { return money(v, g.currency); });
    }
  }
  /* Something changed behind the scenes (a friend counted their chips). Don't yank a field out
   * from under someone who is typing, a table mid-animation, or a screen with a finger on it:
   * redrawing between a press and its release would swallow the tap. */
  var pressedAt = 0;
  function pressing() { return Date.now() - pressedAt < 4000; }
  function softRender() {
    var el = document.activeElement;
    if (ui.dealing || ui.dragging || turning() || pressing() || (el && /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName))) { ui.stale = true; return; }
    render();
  }
  function go(screen, dir) {
    ui.screen = screen;
    ui.anim = dir || 'fwd';
    ui.sheet = null;
    ui.error = '';
    render();
    if (screen === 'settle') watchSheet();
  }
  /* Moving between the three tabs slides the way the tabs are laid out: the old page leaves as
   * the new one arrives. "swipe" is where a finger let go: { dx: how far it had dragged, w: the
   * page width }, so the pages carry on from under the finger instead of starting over. */
  var turnedAt = 0;
  function turning() { return Date.now() - turnedAt < 300; } // background redraws wait for the pages to land
  function goTab(tab, swipe) {
    var from = TABS.indexOf(ui.screen), to = TABS.indexOf(tab);
    var dir = to > from ? 1 : -1, moving = from >= 0 && to >= 0 && from !== to && !calm.matches;
    var old = moving ? leaving() : null;
    ui.boxEdit = false;
    leaveEditor(false);
    if (moving && swipe) ui.enter = Math.round(swipe.dx + dir * swipe.w);
    go(tab, !moving ? 'fade' : swipe ? 'swipe' : dir > 0 ? 'fwd' : 'back');
    if (old) {
      turnedAt = Date.now();
      $('#app').appendChild(old.el);
      old.restore();
      var w = swipe ? swipe.w : 0;
      old.el.getBoundingClientRect(); // start from where it is, then let it go
      pageParts(old.el).forEach(function (el) {
        el.style.transition = swipe ? SLIDE : 'transform 0.16s ease-in, opacity 0.16s ease-in';
        el.style.transform = 'translate3d(' + (swipe ? -dir * w : -dir * 28) + 'px, 0, 0)';
        el.style.opacity = swipe ? String(1 - fadeBy()) : '0';
      });
      setTimeout(function () { old.el.remove(); if (ui.stale) softRender(); }, 320);
    }
    if (prefs.signedIn) refresh().catch(function () { /* keep what we have */ });
  }
  /* Lifts the page on screen out of its frame so it can slide away over the new one. It keeps
   * its exact layout by sitting in a copy of the frame, and its lists stay scrolled where they were. */
  function leaving() {
    var scr = liveScreen(), nav = scr && scr.querySelector(':scope > .tabs'), bar = scr && scr.querySelector(':scope > .bar');
    if (!nav || !bar) return null;
    var el = scr.cloneNode(false), parts = pageParts(scr);
    var scrolled = [];
    parts.forEach(function (part) {
      [part].concat($$('.scroll', part)).forEach(function (x) { if (x.scrollTop) scrolled.push([x, x.scrollTop]); });
    });
    el.className = 'screen peek ghost';
    el.removeAttribute('style');
    el.setAttribute('aria-hidden', 'true');
    el.inert = true;
    el.appendChild(bar.cloneNode(false)); // empty stand-ins: they only hold the page's place
    parts.forEach(function (part) { el.appendChild(part); });
    var foot = nav.cloneNode(false);
    foot.style.height = nav.offsetHeight + 'px';
    el.appendChild(foot);
    return { el: el, restore: function () { scrolled.forEach(function (x) { x[0].scrollTop = x[1]; }); } };
  }
  function openSheet(sheet) { ui.sheet = sheet; ui.sheetIn = true; render(); }
  /* The sheet slides away over the screen it came from, which has already been redrawn. */
  function closeSheet() {
    var old = $('.sheet-wrap');
    ui.sheet = null;
    render();
    if (!old || calm.matches) return;
    old.classList.remove('in');
    old.classList.add('out');
    $('#app').appendChild(old);
    setTimeout(function () { old.remove(); }, 170);
  }
  /* A yes/no question, asked in a sheet of our own rather than a system dialog. */
  var onYes = null;
  function ask(title, detail, yes, fn, plain) {
    onYes = fn;
    openSheet({ type: 'confirm', title: title, detail: detail, yes: yes, plain: !!plain });
  }

  /* Marks the colours that still need a number, and names them. Only once someone has tried to
   * save or came here to fix it: nobody wants to be told off while they are still typing. */
  function showMissing() {
    var msg = $('#needMsg');
    if (!msg) return;
    var gaps = ui.boxCheck ? needNumber(prefs.chips, numbersOn()) : [];
    $$('.chip-row').forEach(function (row) {
      var input = $('[data-field="chip-lock"]', row);
      if (input) input.classList.toggle('need', gaps.indexOf(chipById(row.dataset.id)) >= 0);
    });
    msg.textContent = gaps.length ? namesOf(gaps) + (gaps.length === 1 ? ' has' : ' have') + ' no number yet.' : '';
  }
  function updateChipTotal() {
    var total = prefs.chips.reduce(function (a, c) { return a + chipCount(c); }, 0);
    var el = $('#chipTotal');
    if (el) el.textContent = total ? fmtNumber(total, 0) + ' chips' : 'No chips yet';
  }
  /* The chips typed in so far on the count screen, per colour; null when there are none yet. */
  function countChips() {
    var g = game(), c = ui.count, any = false, counts = {};
    if (!g || !c || c.mode !== 'chips') return null;
    g.lines.forEach(function (l) {
      var raw = String(c.counts[l.id] || '').trim();
      if (/^\d+$/.test(raw)) { any = true; counts[l.id] = parseInt(raw, 10); }
    });
    return any ? counts : null;
  }
  function countValue() {
    var g = game(), c = ui.count;
    if (!g || !c) return NaN;
    if (c.mode === 'amount') return parseMoney(c.amount);
    var counts = countChips();
    return counts ? Core.chipsWorth(g, counts) : NaN;
  }
  /* Under the count: what the chips add up to and what that makes the night. At a table that reads
   * its chips in points, the points come first: that is the number people check against the chips
   * in front of them before they tap Done. */
  function updateCountTotal() {
    var g = game(), el = $('#countTotal');
    if (!g || !el || !ui.count) return;
    var p = playerOf(g, ui.count.pid), out = countValue();
    if (!p || isNaN(out)) { el.innerHTML = '<span>Worth</span><b>&ndash;</b>'; return; }
    var net = out - Core.paidIn(g, p);
    el.innerHTML = '<span>' + worthHtml(g, countChips(), out) + '</span>' + (form ? '' : '<b class="' + netClass(net) + '">' + esc(netText(net, g.currency)) + '</b>');
  }
  /* "1,845 points · worth ₪92.25" at a table that reads its chips in points, else "Worth ₪92.25". */
  function worthHtml(g, counts, out) {
    var values = gameValues(g);
    var points = counts && (g.rate > 1 || (shownAs() === 'points' && ratio(values) > 1))
      ? '<b>' + esc(chipText(Core.faceTotal(g, counts), values, g.currency, g.rate)) + '</b> points · worth ' : 'Worth ';
    return points + '<b>' + esc(money(out, g.currency)) + '</b>';
  }
  /* ── Scanning chips ─────────────────────────
   * One photo, then the phone can go down. The server says where the stacks are (Claude), this
   * page cuts each stack out three times, framed a little differently, and enlarges it, and the
   * server counts each cut-out. A stack is believed when two of its three counts agree. What
   * comes back fills in the same boxes a person would type into, so the player still looks
   * before saving.
   *
   * Everyone signed in can scan, in every game. The server only says no when it has no Claude
   * API key, or an account has used up the day's scans. */
  var scan = null, scanInfo, photoTarget = null;
  /* Whether the server can scan: { allowed }, or null until it answers. */
  function scanStatus() {
    if (!prefs.signedIn) return null;
    if (scanInfo === undefined) { // ask the server once
      scanInfo = null;
      remote('POST', 'photo/status', {}).then(unwrap).then(function (d) { scanInfo = d; softRender(); }, function () { scanInfo = undefined; });
    }
    return scanInfo;
  }
  function canScan(g) {
    if (form) return !!(form.sheet && form.sheet.scan); // from a counting link: only when the host has an account to scan on
    var info = g && scanStatus();
    return !!(info && info.allowed);
  }
  /* The camera with a shutter, and Photos beside it. onShot gets the photo as a canvas. It always
   * opens; when the page can't use the camera it says so and offers the phone's own camera. */
  function openScanner(onShot) {
    if (scan) return;
    var el = document.createElement('div');
    el.className = 'scan';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Photograph your chips');
    el.innerHTML = '<video playsinline muted autoplay></video><div class="scan-shade"></div><div class="scan-flash"></div>' +
      '<button class="icon-btn glass scan-close" data-act="scan-close" aria-label="Close the camera">&times;</button>' +
      '<div class="scan-top" aria-live="polite"><b id="scanTitle">Take a photo of your chips</b><small id="scanHint">From the side, level with the table, with every stack in the picture.</small></div>' +
      '<div class="scan-controls">' +
      // A photo already taken: the gallery, next to the shutter as in the phone's own camera.
      '<div class="scan-row"><button class="scan-gallery" data-act="scan-gallery" aria-label="Choose a photo you already took"><span class="icon-btn glass">' + ICON.photos + '</span><small>Photos</small></button>' +
      '<button class="scan-shutter" data-act="scan-shoot" aria-label="Take a photo" disabled></button></div>' +
      '<button class="felt-link" data-act="scan-photo" hidden>Use the phone’s camera instead</button></div>';
    document.body.appendChild(el);
    scan = { el: el, video: $('video', el), shot: null, onShot: onShot };
    var noCamera = function () {
      if (!scan || scan.el !== el) return;
      $('#scanTitle', el).textContent = 'The camera isn’t available';
      $('#scanHint', el).textContent = 'Allow the camera for this site, or use the phone’s own camera.';
      $('[data-act="scan-photo"]', el).hidden = false;
    };
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return noCamera();
    navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } } }).then(function (stream) {
      if (!scan || scan.el !== el) return stream.getTracks().forEach(function (t) { t.stop(); }); // closed while the phone was asking
      scan.stream = stream;
      scan.video.srcObject = stream;
      var play = scan.video.play();
      if (play && play.catch) play.catch(function () { /* silent autoplay is allowed; nothing to do */ });
      scan.video.addEventListener('loadeddata', function () { if (scan && scan.el === el) $('.scan-shutter', el).disabled = false; });
    }, noCamera);
  }
  function closeScanner() {
    if (!scan) return;
    if (scan.stream) scan.stream.getTracks().forEach(function (t) { t.stop(); });
    scan.el.remove();
    scan = null;
  }
  /* One tap: the picture on screen right now, at the camera's full size. Then the camera closes. */
  function scanShoot() {
    if (!scan || scan.shot) return;
    var v = scan.video;
    if (v.readyState < 2 || !v.videoWidth) return;
    var k = Math.min(1, 2560 / Math.max(v.videoWidth, v.videoHeight)), c = document.createElement('canvas');
    c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k);
    c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
    scan.shot = c;
    var el = scan.el;
    $('#scanTitle', el).textContent = 'Got it';
    $('#scanHint', el).textContent = '';
    $('.scan-shutter', el).disabled = true;
    replay($('.scan-flash', el), 'go');
    var done = scan.onShot;
    setTimeout(function () { closeScanner(); done(c); }, calm.matches ? 60 : 260);
  }
  /* The phone's own camera, for when this page is not allowed to use it; or, with gallery, a photo
   * already taken. Either way the photo is counted just like one from the shutter. */
  function pickPhoto(onShot, gallery) {
    var input = $(gallery ? '#galleryPhoto' : '#chipPhoto');
    if (!input) return;
    photoTarget = onShot;
    input.value = '';
    input.click();
  }
  function photoFromFile(file) {
    var onShot = photoTarget;
    photoTarget = null;
    if (!file || !onShot) return;
    var url = URL.createObjectURL(file), img = new Image();
    img.onerror = function () { URL.revokeObjectURL(url); toast('That photo couldn’t be read.'); };
    img.onload = function () {
      var k = Math.min(1, 2560 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      onShot(c);
    };
    img.src = url;
  }
  function shrunk(canvas, most) {
    var k = Math.min(1, most / Math.max(canvas.width, canvas.height));
    if (k === 1) return canvas;
    var c = document.createElement('canvas');
    c.width = Math.round(canvas.width * k); c.height = Math.round(canvas.height * k);
    var ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas, 0, 0, c.width, c.height);
    return c;
  }
  /* One stack cut out of a photo with some room around it, enlarged so each chip is easy to see.
   * Each stack is cut out three ways, so its three counts are three slightly different looks. */
  var FRAMES = [{ x: 0.1, y: 0.08, size: 1500 }, { x: 0.2, y: 0.14, size: 1300 }, { x: 0.15, y: 0.11, size: 1700 }];
  function cutOut(canvas, box, frame) {
    var mx = (box.r - box.l) * frame.x, my = (box.b - box.t) * frame.y + 6;
    var x0 = Math.max(0, box.l - mx), y0 = Math.max(0, box.t - my), x1 = Math.min(canvas.width, box.r + mx), y1 = Math.min(canvas.height, box.b + my);
    var k = Math.min(4, frame.size / Math.max(x1 - x0, y1 - y0)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round((x1 - x0) * k)); c.height = Math.max(1, Math.round((y1 - y0) * k));
    var ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas, x0, y0, x1 - x0, y1 - y0, 0, 0, c.width, c.height);
    return c;
  }
  /* Counts the chips in one photo: finds the stacks (twice), cuts each one out three ways and has
   * each cut-out counted. Resolves with { totals: chips per colour id, doubt: stacks for a person
   * to check, stacks: each stack's best reading or null, missed }.
   * colours: [{ id, name }]. opts: { limit: ms per count, gameId }. */
  function scanPhoto(photo, colours, opts) {
    var data = function (canvas, quality) { return canvas.toDataURL('image/jpeg', quality).split(',')[1]; };
    var post = function (path, body) {
      body.gameId = opts.gameId || null; body.type = 'image/jpeg';
      if (form) body.sheet = form.id; // nobody is signed in on a friend's phone: the host's link vouches for the scan
      return remote('POST', path, body).then(unwrap);
    };
    var stop = function (error) { return error && (error.status === 0 || error.status === 401 || error.status === 403 || error.status === 503); };
    var find = function (canvas) {
      var small = shrunk(canvas, 1568), k = canvas.width / small.width;
      return post('photo/find', { image: data(small, 0.85), width: small.width, height: small.height }).then(function (d) {
        return d.stacks.map(function (b) { return { l: b.left * k, t: b.top * k, r: b.right * k, b: b.bottom * k }; });
      });
    };
    var count = function (box, frame) {
      var pic = cutOut(photo, box, frame);
      return post('photo/count', { image: data(pic, 0.9), single: true, colours: colours }).then(function (d) {
        var st = d.stacks.slice().sort(function (a, b) { return b.total - a.total; })[0];
        if (!st) return null;
        var counts = {};
        st.runs.forEach(function (r) { counts[r.colour] = (counts[r.colour] || 0) + r.count; });
        return { counts: counts, sure: st.sure, other: counts.other || 0, pic: pic, key: colours.map(function (l) { return counts[l.id] || 0; }).join(',') + '+' + (counts.other || 0) };
      }, function (error) { if (stop(error)) throw error; return null; });
    };
    // A stack the API is still puzzling over after this long is one for a person to check.
    var within = function (promise, ms) {
      return new Promise(function (resolve, reject) {
        var timer = setTimeout(function () { resolve(null); }, ms);
        promise.then(function (v) { clearTimeout(timer); resolve(v); }, function (e) { clearTimeout(timer); reject(e); });
      });
    };
    // Two looks for the stacks: if they disagree on how many there are, one may have been missed.
    var missed = false;
    return Promise.all([find(photo), find(photo)].map(function (p) { return p.then(null, function (error) { if (stop(error)) throw error; return null; }); })).then(function (found) {
      var looks = found.filter(Boolean);
      if (!looks.length) { var failed = new Error('Couldn’t count that photo right now. Type the numbers in instead.'); failed.plain = true; throw failed; }
      missed = looks.length === 2 && looks[0].length !== looks[1].length;
      return looks.reduce(function (a, b) { return b.length > a.length ? b : a; });
    }).then(function (boxes) {
      if (!boxes.length) { var none = new Error('Couldn’t see any stacks in that photo. Stand the chips in stacks and take it from the side.'); none.plain = true; throw none; }
      // Every stack, three looks at each, all at once.
      return Promise.all(boxes.map(function (box) {
        return Promise.all(FRAMES.map(function (frame) { return within(count(box, frame), opts.limit || 16000); }));
      })).then(function (all) {
        var reads = all.map(function (list) { return list.filter(Boolean); });
        if (!reads.some(function (list) { return list.length; })) { var none = new Error('Couldn’t count that photo right now. Type the numbers in instead.'); none.plain = true; throw none; }
        return reads;
      });
    }).then(function (reads) {
      var totals = {}, doubt = [], stacks = [];
      reads.forEach(function (list) {
        var votes = {}, best = null;
        list.forEach(function (r) { votes[r.key] = (votes[r.key] || 0) + 1; if (!best || votes[r.key] > votes[best.key]) best = r; });
        if (!best) { stacks.push(null); return doubt.push({ pic: null, text: 'This stack couldn’t be read' }); }
        colours.forEach(function (l) { totals[l.id] = (totals[l.id] || 0) + (best.counts[l.id] || 0); });
        var unsure = !!best.other || !(votes[best.key] >= 2 || (list.length === 1 && best.sure));
        stacks.push({ counts: best.counts, other: best.other, agreed: votes[best.key], looks: list.length, unsure: unsure });
        if (unsure) {
          doubt.push({
            pic: shrunk(best.pic, 420).toDataURL('image/jpeg', 0.8),
            text: colours.filter(function (l) { return best.counts[l.id]; }).map(function (l) { return best.counts[l.id] + ' ' + l.name; }).join(', ') +
              (best.other ? ' and ' + plural(best.other, 'chip') + ' that ' + (best.other === 1 ? 'isn’t' : 'aren’t') + ' in this game' : ''),
          });
        }
      });
      if (missed) doubt.push({ pic: shrunk(photo, 420).toDataURL('image/jpeg', 0.8), text: 'Some chips may not have been counted. Check the total against the photo.' });
      return { totals: totals, doubt: doubt, stacks: stacks, missed: missed };
    });
  }
  function countFromPhoto(photo) {
    var g = game(), c = ui.count;
    if (!g || !c || ui.scanJob) return;
    var job = ui.scanJob = { pid: c.pid, gameId: g.id };
    render();
    var colours = g.lines.map(function (l) { return { id: l.id, name: l.name }; });
    scanPhoto(photo, colours, { limit: 16000, gameId: form ? null : g.id }).then(function (r) {
      if (ui.scanJob !== job) return;
      ui.scanJob = null;
      var counts = {};
      g.lines.forEach(function (l) { counts[l.id] = String(r.totals[l.id] || 0); });
      var here = ui.count && ui.count.pid === job.pid && ui.gameId === job.gameId && ui.screen === 'count';
      if (!here) { // they wandered off: keep it for when they come back to cash out
        ui.scanned = { gameId: job.gameId, pid: job.pid, counts: counts };
        softRender();
        return toast('Your chips are counted. Tap Cash out to check them.');
      }
      ui.count.counts = counts;
      ui.count.mode = 'chips';
      if (r.doubt.length) return openSheet({ type: 'scancheck', items: r.doubt });
      render();
      toast('Counted. Check the numbers, then tap Done.');
    }).catch(function (error) {
      if (ui.scanJob !== job) return;
      ui.scanJob = null;
      render();
      toast(error && (error.plain || error.status === 0 || error.code === 'too_many') ? error.message : 'Couldn’t count that photo. Type the numbers in instead.');
    });
  }

  function startCount(g, pid) {
    var p = playerOf(g, pid);
    var c = { pid: pid, mode: p.amount != null ? 'amount' : 'chips', counts: {}, amount: p.amount != null ? String(p.amount / 100) : '' };
    g.lines.forEach(function (l) { c.counts[l.id] = p.counts ? String(p.counts[l.id] || 0) : ''; });
    if (ui.scanned && ui.scanned.gameId === g.id && ui.scanned.pid === pid) { c.counts = ui.scanned.counts; c.mode = 'chips'; ui.scanned = null; }
    ui.count = c;
  }

  /* ── Words for the group chat ────────────── */
  function setupText(g) {
    var cur = g.currency, values = gameValues(g);
    var total = g.lines.reduce(function (a, l) { return a + l.perPlayer; }, 0);
    var lines = ['♠ ' + g.name, g.players.length + ' players · ' + money(g.buyIn, cur) + ' buy-in · blinds ' + chipText(g.smallBlind, values, cur, g.rate) + '/' + chipText(g.bigBlind, values, cur, g.rate), '',
      'Each player gets ' + total + ' chips' + (g.rate ? ' (' + fmtPoints((g.buyIn * g.rate) / 100) + ' points, ' + cur + '1 = ' + fmtPoints(g.rate) + ')' : '') + ':'];
    g.lines.forEach(function (l) { lines.push('  ' + l.perPlayer + ' × ' + l.name + ' (' + chipLabel(l.value, values, cur, g.rate) + ')'); });
    return lines.join('\n');
  }
  /* A night's summary, for the group chat: when, the stakes, how everyone did, who pays whom. */
  function nightFacts(g) {
    var r = Core.results(g), cur = g.currency, when = new Date(g.createdAt);
    var date = isNaN(when) ? '' : when.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
    return {
      r: r, cur: cur,
      sub: (date ? date + ' · ' : '') + plural(g.players.length, 'player') + ' · ' + money(g.buyIn, cur) + ' buy-in · ' + money(r.pot, cur) + ' pot',
      rows: r.rows.slice().sort(function (a, b) { return b.net - a.net; }),
    };
  }
  function resultsText(g) {
    var f = nightFacts(g), r = f.r, cur = f.cur, name = {};
    g.players.forEach(function (p) { name[p.pid] = p.name || 'Player'; });
    var lines = ['♠ ' + g.name, f.sub, ''];
    if (allThere(r)) lines.splice(2, 0, '✓ Every chip is accounted for: ' + fmtNumber(r.chips.counted, 0) + ' of ' + fmtNumber(r.chips.out, 0));
    f.rows.forEach(function (x, i) {
      lines.push((i + 1) + '. ' + (x.name || 'Player') + ': ' + (x.filled ? netText(x.net, cur) : 'not counted yet') + (x.buys ? ' (' + plural(x.buys, 'rebuy') + ')' : ''));
    });
    if (r.payments.length) {
      lines.push('', 'Who pays whom:');
      // The marks around the arrow keep "A → B" in that order when both names are written right to left.
      r.payments.forEach(function (x) { lines.push(name[x.from] + ' \u200e→\u200e ' + name[x.to] + ': ' + money(x.amount, cur)); });
    }
    return lines.join('\n');
  }
  /* The same summary as a picture, drawn the way the results screen looks: the felt under a lamp,
   * who won the most, everyone best first on an ivory card, and who pays whom on another.
   * Resolves with a PNG blob, or null if this browser can't draw it. */
  function resultsPicture(g) {
    var f = nightFacts(g), r = f.r, cur = f.cur, name = {};
    g.players.forEach(function (p) { name[p.pid] = p.name || 'Player'; });
    var css = getComputedStyle(document.documentElement);
    var display = css.getPropertyValue('--display').trim() || 'Georgia, serif', bodyFont = css.getPropertyValue('--body').trim() || 'sans-serif';
    var W = 1080, PAD = 64, IN = 44, ROW = 124, PAY = 100, HEAD = 100, AV = 72;
    var top = f.rows.reduce(function (a, x) { return Math.max(a, x.filled ? x.net : 0); }, 0);
    var winners = f.rows.filter(function (x) { return top > 0 && x.filled && x.net === top; });
    var hero = winners.length ? 214 : 0;
    // The same line the results screen shows when every colour came back as it went out: the
    // people this picture is sent to are the ones who want to know the counts can be trusted.
    var proof = allThere(r) ? 'Every chip is accounted for · ' + fmtNumber(r.chips.counted, 0) + ' of ' + fmtNumber(r.chips.out, 0) : '';
    var note = proof ? 96 : 0;
    var cardA = IN + f.rows.length * ROW + IN - 28;
    var cardB = r.payments.length ? HEAD + r.payments.length * PAY + IN - 22 : 0;
    var start = 356 + note + hero, H = start + cardA + (cardB ? 36 + cardB : 0) + PAD + 8;
    var c = document.createElement('canvas');
    c.width = W; c.height = H;
    var x = c.getContext('2d');
    if (!x) return Promise.resolve(null);
    var text = function (t, px, y, font, color, align) { x.font = font; x.fillStyle = color; x.textAlign = align || 'left'; x.fillText(t, px, y); };
    /* Text that has to fit in max pixels: cut short with an ellipsis. */
    var fit = function (t, font, max) {
      x.font = font;
      if (x.measureText(t).width <= max) return t;
      while (t.length > 1 && x.measureText(t + '…').width > max) t = t.slice(0, -1);
      return t.trim() + '…';
    };
    var card = function (y, h) {
      x.save();
      x.shadowColor = 'rgba(0, 0, 0, 0.45)'; x.shadowBlur = 50; x.shadowOffsetY = 24;
      x.fillStyle = '#f8f4ea';
      x.beginPath();
      if (x.roundRect) x.roundRect(PAD, y, W - 2 * PAD, h, 40); else x.rect(PAD, y, W - 2 * PAD, h);
      x.fill();
      x.restore();
    };
    var rule = function (y, from) { x.fillStyle = '#ddd5c3'; x.fillRect(from, y, W - PAD - IN - from, 2); };
    /* A player's initials in a round token, as on every list in the app. */
    var token = function (who, cx, cy, size) {
      x.fillStyle = '#efe9da';
      x.beginPath(); x.arc(cx, cy, size / 2, 0, 2 * Math.PI); x.fill();
      x.lineWidth = 2; x.strokeStyle = '#c4bba5'; x.stroke();
      var t = initials(who);
      x.textBaseline = 'middle';
      text(t, cx, cy + 2, '700 ' + Math.round(size * (t.length > 2 ? 0.3 : 0.36)) + 'px ' + display, '#1c1a16', 'center');
      x.textBaseline = 'alphabetic';
    };
    // the felt, lit from above
    var lamp = x.createRadialGradient(W / 2, -H * 0.05, 0, W / 2, -H * 0.05, H * 1.02);
    lamp.addColorStop(0, '#2a6549'); lamp.addColorStop(0.42, '#18402f'); lamp.addColorStop(1, '#0c2219');
    x.fillStyle = lamp;
    x.fillRect(0, 0, W, H);
    x.textBaseline = 'alphabetic';
    text('♠  P O K E R   N I G H T', PAD, 112, '700 28px ' + bodyFont, 'rgba(244, 239, 226, 0.76)');
    var size = 84, title = g.name || 'Poker night';
    for (x.font = '700 ' + size + 'px ' + display; size > 52 && x.measureText(title).width > W - 2 * PAD; x.font = '700 ' + size + 'px ' + display) size -= 4;
    text(fit(title, '700 ' + size + 'px ' + display, W - 2 * PAD), PAD, 228, '700 ' + size + 'px ' + display, '#f4efe2');
    text(fit(f.sub, '500 35px ' + bodyFont, W - 2 * PAD), PAD, 296, '500 35px ' + bodyFont, 'rgba(244, 239, 226, 0.76)');
    if (proof) { // a green band with a tick, like the banner on the screen
      var font = '600 34px ' + bodyFont, label = fit(proof, font, W - 2 * PAD - 104);
      x.fillStyle = 'rgba(127, 214, 166, 0.14)'; x.strokeStyle = 'rgba(127, 214, 166, 0.55)'; x.lineWidth = 2;
      x.beginPath();
      if (x.roundRect) x.roundRect(PAD, 336, W - 2 * PAD, 76, 24); else x.rect(PAD, 336, W - 2 * PAD, 76);
      x.fill(); x.stroke();
      x.fillStyle = '#8fe0b3';
      x.beginPath(); x.arc(PAD + 44, 374, 20, 0, 2 * Math.PI); x.fill();
      x.textBaseline = 'middle';
      text('✓', PAD + 44, 376, '800 24px ' + bodyFont, '#0e3323', 'center');
      text(label, PAD + 80, 376, font, '#f4efe2');
      x.textBaseline = 'alphabetic';
    }
    if (hero) { // who took the most off the table, as the results screen leads with it
      var who = winners.length > 2 ? winners.length + ' players' : winners.map(function (w) { return w.name || 'Player'; }).join(' and ');
      text(fit(who + ' won the most', '600 38px ' + bodyFont, W - 2 * PAD), PAD, 392 + note, '600 38px ' + bodyFont, 'rgba(244, 239, 226, 0.82)');
      text(money(top, cur), PAD - 4, 510 + note, '700 124px ' + display, '#8fe0b3');
    }
    // Everyone, best first: what they put in and ended with, and what that made their night.
    card(start, cardA);
    var right = W - PAD - IN, left = PAD + IN + AV + 28, y = start + IN - 14;
    f.rows.forEach(function (row, i) {
      if (i) rule(y, left);
      var net = !row.filled ? 'not counted' : netText(row.net, cur), netFont = (row.filled && row.net ? '700 46px ' + display : '600 34px ' + bodyFont);
      text(net, right, y + 78, netFont, !row.filled || !row.net ? '#5d5749' : row.net > 0 ? '#1c6e47' : '#b3302a', 'right');
      var room = right - x.measureText(net).width - 36 - left;
      token(row.name || 'Player', PAD + IN + AV / 2, y + ROW / 2, AV);
      text(fit(row.name || 'Player', '600 40px ' + bodyFont, room), left, y + 58, '600 40px ' + bodyFont, '#1c1a16');
      text(fit('in ' + money(row.paid, cur) + (row.filled ? ' · out ' + money(row.out, cur) : '') + (row.buys ? ' · ' + plural(row.buys, 'rebuy') : ''), '500 29px ' + bodyFont, room),
        left, y + 99, '500 29px ' + bodyFont, '#5d5749');
      y += ROW;
    });
    if (cardB) {
      var by = start + cardA + 36, small = 60, from0 = PAD + IN + small + 24;
      card(by, cardB);
      text('Who pays whom', PAD + IN, by + 70, '700 42px ' + display, '#1c1a16');
      y = by + HEAD;
      r.payments.forEach(function (p) {
        rule(y, PAD + IN);
        var amount = money(p.amount, cur);
        text(amount, right, y + 64, '700 42px ' + display, '#1c1a16', 'right');
        // The two names are drawn apart, so the arrow keeps pointing at who is paid whatever
        // direction their names are written in.
        var font = '600 38px ' + bodyFont, room = right - x.measureText(amount).width - 36 - from0, gap = 74;
        token(name[p.from], PAD + IN + small / 2, y + PAY / 2 + 1, small);
        var from = fit(name[p.from], font, (room - gap) / 2), fromW = x.measureText(from).width;
        text(from, from0, y + 63, font, '#1c1a16');
        text('→', from0 + fromW + gap / 2, y + 62, '500 38px ' + bodyFont, '#6a6353', 'center');
        text(fit(name[p.to], font, room - gap - fromW), from0 + fromW + gap, y + 63, font, '#1c1a16');
        y += PAY;
      });
    }
    return new Promise(function (resolve) {
      try { c.toBlob(function (blob) { resolve(blob); }, 'image/png'); } catch (e) { resolve(null); }
    });
  }
  /* Share on the results screen: the picture with the text on a phone that can send both, the
   * text alone on one that can't. On a computer the picture is saved as a file and the text copied. */
  function shareResults(g) {
    if (!g) return;
    var words = resultsText(g), touch = window.matchMedia('(pointer: coarse)').matches;
    var fonts = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
    fonts.then(function () { return resultsPicture(g); }).then(null, function () { return null; }).then(function (blob) {
      if (!blob) return shareText(words);
      var file = null, fileName = (g.name || 'poker-night').replace(/[^\w֐-׿-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() + '.png';
      try { file = new File([blob], fileName || 'poker-night.png', { type: 'image/png' }); } catch (e) { file = null; }
      if (touch) {
        if (!file || !navigator.share || !navigator.canShare || !navigator.canShare({ files: [file] })) return shareText(words);
        return navigator.share({ files: [file], text: words }).catch(function (err) {
          if (!err || err.name !== 'AbortError') shareText(words);
        });
      }
      var url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = fileName || 'poker-night.png';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      copyText(words);
    });
  }

  /* ── Things people can do ────────────────── */
  function changed() { prefs.pick = 0; savePrefs(); render(); }
  /* With the chips chosen: on to the players, or back to the buy-in if that is where the change
   * of chips was asked for. */
  function afterBox() {
    var back = ui.boxEdit;
    ui.boxEdit = false;
    ui.boxCheck = false;
    go(back ? 'buyin' : 'players', back ? 'back' : 'fwd');
  }
  /* Back at the table with no sheet in the way, for the things that happen on the felt. */
  function showTable() {
    ui.sheet = null;
    if (ui.screen !== 'table') go('table', 'back'); else render();
  }
  function dealForButton() {
    var g = game();
    if (ui.dealing || !g) return;
    showTable();
    var seats = $$('#felt .seat'), n = seats.length;
    var winner = Math.floor(Math.random() * n);
    var finish = function () {
      ui.dealing = false;
      act({ type: 'dealer', pid: g.players[winner].pid }).then(function (done) {
        softRender();
        var who = nameOf(g, g.players[winner]);
        if (done) toast(who + (who === 'You' ? ' deal first' : ' deals first'));
      });
    };
    if (calm.matches || !n) return finish();
    ui.dealing = true;
    $$('#felt .dealer').forEach(function (d) { d.remove(); });
    var total = n * 2 + winner + 1, at = -1, delay = 45;
    (function tick() {
      if (ui.screen !== 'table' || !seats[0].isConnected) { ui.dealing = false; return; } // they left the table mid-spin
      if (at >= 0) seats[at % n].classList.remove('is-lit');
      at++;
      seats[at % n].classList.add('is-lit');
      if (at + 1 >= total) return setTimeout(finish, 420);
      delay *= 1.1;
      setTimeout(tick, delay);
    })();
  }
  /* What an amount of money is in chips, the way this table reads them: points when the chips
   * carry numbers, and at the stack's own rate when the host changed the split. */
  function chipsFor(g, amount) {
    var sw = Core.stackWorth(g), face = sw > 0 && sw !== g.buyIn ? Math.round((amount * sw) / g.buyIn) : amount;
    return chipLabel(face, gameValues(g), g.currency, g.rate);
  }
  /* amount: cents, when it is not the buy-in. */
  function addRebuy(pid, amount) {
    var g = game();
    act(amount ? { type: 'rebuy', pid: pid, amount: amount } : { type: 'rebuy', pid: pid, by: 1 }).then(function (now) {
      if (!now) return; // refused: the sheet stays, with what was typed
      ui.sheet = null;
      render();
      var p = now.players && playerOf(now, pid);
      if (!p || !g) return;
      var chips = amount ? chipsFor(now, amount) : '';
      toast(nameOf(now, p) + (nameOf(now, p) === 'You' ? '’re' : ' is') + ' in for ' + money(Core.paidIn(now, p), now.currency) +
        (chips && chips !== money(amount, now.currency) ? '. That’s ' + chips + ' in chips.' : ''));
    });
  }
  function startGame() {
    var opt = option(), buyIn = parseMoney(prefs.buyIn);
    if (!opt || ui.busy) return;
    ui.busy = true;
    var invited = selFriends().length;
    call('POST', 'games', {
      name: prefs.name, currency: prefs.currency, buyIn: buyIn,
      lines: optionLines(opt), rate: opt.rate || null, friendIds: selFriends().map(function (f) { return f.id; }), guests: guestNames(),
    }).then(function (g) {
      ui.busy = false;
      putGame(g);
      ui.gameId = g.id;
      ui.count = null;
      ui.boxEdit = false;
      prefs.name = rollName(prefs.name);
      prefs.added = []; // whoever was typed and ticked is in this game now, and remembered from it
      savePrefs();
      ui.brief = { id: g.id, reserve: prefs.reserve, invited: invited };
      go('brief');
    }, function (error) {
      ui.busy = false;
      render();
      oops(error);
    });
  }
  function openGame(id) {
    ui.gameId = id;
    ui.count = null;
    var g = game();
    go(g && g.status === 'done' ? 'settle' : 'table');
    if (prefs.signedIn) pollGame();
  }
  function saveCount() {
    var g = game(), c = ui.count;
    if (!g || !c) return;
    if (isNaN(countValue())) return toast(c.mode === 'amount' ? 'Type the total first. 0 if it’s all gone.' : 'Fill in the chips first. 0 if they’re all gone.');
    var body = { type: 'count', pid: c.pid };
    if (c.mode === 'amount') body.amount = parseMoney(c.amount);
    else {
      body.counts = {};
      g.lines.forEach(function (l) { body.counts[l.id] = parseInt(c.counts[l.id], 10) || 0; });
    }
    if (form) return sendCount(body);
    act(body).then(function (done) {
      if (!done) return;
      ui.count = null;
      hostCounted(done, c.pid);
      // The counting round: on to the next player the host has to count, without going back to
      // the list in between. The list (or the results, once everyone is counted) comes at the end.
      var next = done.players ? roundAfter(done, c.pid)[0] : null;
      if (!next) return go('settle');
      ui.cameFrom = 'settle'; // the back arrow leaves the round for the list
      startCount(done, next.pid);
      go('count');
    });
  }
  /* ── A counting link for friends who don't have the app ──
   * The host sends the group a link. Behind it the server keeps a count sheet (api/sheet.js): names,
   * colours and values, never the game. Friends tap their name and count; this phone, while it is
   * on the waiting list or counting someone, asks the sheet every few seconds what has been sent and
   * saves each count as that player's own (the same 'count' the host could have typed), so it works
   * with no account. prefs.sheets remembers the sheet of each game: its id, the key that proves this
   * phone made it, and for each player the time of the last count taken in (seen), whether their
   * count came from the link (via) and when the host last counted them here (own).
   */
  function sheetFacts(g) {
    var filled = {}, mine = myPlayer(g);
    Core.results(g).rows.forEach(function (x) { filled[x.pid] = x.filled; });
    return {
      name: g.name, currency: g.currency, buyIn: g.buyIn, rate: g.rate || null, display: prefs.display,
      lines: g.lines.map(function (l) { return { id: l.id, name: l.name, color: l.color, value: l.value, perPlayer: l.perPlayer }; }),
      // everyone but the host, who counts here
      players: g.players.filter(function (p) { return !mine || p.pid !== mine.pid; }).map(function (p) { return { pid: p.pid, name: p.name, filled: !!filled[p.pid] }; }),
    };
  }
  var sheetAsk = {}; // one request at a time for each game
  /* Brings a game's count sheet up to date and takes in what has been sent. make: create the sheet
   * if there is none yet. Resolves with this phone's record of the sheet, or null. */
  function syncSheet(g, make) {
    var gid = g.id, rec = prefs.sheets[gid];
    if (rec && !linkOut(g)) { delete prefs.sheets[gid]; rec = null; savePrefs(); } // its day is over
    if (!rec && !make) return Promise.resolve(null);
    if (sheetAsk[gid]) return sheetAsk[gid];
    var body = { sheet: sheetFacts(g) };
    if (rec) { body.id = rec.id; body.key = rec.key; }
    var done = function () { delete sheetAsk[gid]; };
    sheetAsk[gid] = remote('POST', 'sheets', body).then(unwrap).then(function (d) {
      rec = prefs.sheets[gid] || (prefs.sheets[gid] = { id: d.id, key: d.key, at: Date.now(), seen: {}, via: {}, own: {} });
      rec.skew = d.now - Date.now(); // the server's clock against this phone's, to tell older from later
      savePrefs();
      return takeCounts(gid, d.counts || {}).then(function () { return rec; });
    }, function (error) {
      if (error.status === 404 || error.status === 403) { delete prefs.sheets[gid]; savePrefs(); } // ended: the next tap makes a new one
      throw error;
    });
    sheetAsk[gid].then(done, done);
    return sheetAsk[gid];
  }
  /* Saves each newly sent count as that player's. A count sent before the host last counted that
   * player here is older than the host's correction and is left alone; one sent after it wins. */
  function takeCounts(gid, counts) {
    var rec = prefs.sheets[gid], chain = Promise.resolve(), took = false;
    Object.keys(counts).forEach(function (pid) {
      var c = counts[pid];
      if (!rec || !c || !(c.at > (rec.seen[pid] || 0))) return;
      rec.seen[pid] = c.at;
      if (c.at <= ((rec.own || {})[pid] || 0)) return;
      chain = chain.then(function () {
        return call('POST', 'games/' + gid + '/act', c.counts ? { type: 'count', pid: pid, counts: c.counts } : { type: 'count', pid: pid, amount: c.amount });
      }).then(function (g) {
        putGame(g);
        rec.via[pid] = true;
        took = true;
      }, function () { /* that player has left, or the night is finished: nothing to save it to */ });
    });
    return chain.then(function () {
      savePrefs();
      if (took) softRender();
    });
  }
  /* While the host is on the waiting list or counting someone, with a link out: look at the sheet. */
  function watchSheet() {
    var g = !form && game();
    if (g && isHost(g) && g.status === 'play' && linkOut(g) && ['settle', 'count'].indexOf(ui.screen) >= 0) syncSheet(g).catch(function () { /* next time */ });
  }
  /* The host counted this player here: later than anything sent from the link so far. */
  function hostCounted(g, pid) {
    var rec = g && prefs.sheets[g.id];
    if (!rec) return;
    rec.own = rec.own || {};
    rec.own[pid] = Date.now() + (rec.skew || 0);
    delete rec.via[pid];
    savePrefs();
  }
  /* The night is finished or the game deleted: the link ends with it. */
  function endSheet(gid) {
    var rec = prefs.sheets[gid];
    if (!rec) return;
    delete prefs.sheets[gid];
    savePrefs();
    remote('POST', 'sheets', { id: rec.id, key: rec.key, closed: true }); // if this doesn't arrive, the sheet runs out by itself
  }
  function shareLink(g) {
    var rec = prefs.sheets[g.id];
    if (!rec) return;
    var text = 'Count your chips for “' + g.name + '”: ' + appUrl() + '?s=' + rec.id;
    if (!window.matchMedia('(pointer: coarse)').matches || !navigator.share) return copyText(text);
    navigator.share({ text: text }).catch(function (err) {
      if (err && err.name === 'AbortError') return; // they closed the share sheet themselves
      openSheet({ type: 'linkready', text: text });
    });
  }

  /* ── The other end of the link: a friend's phone ── */
  function loadForm() {
    return remote('GET', 'sheets/' + form.id).then(unwrap).then(function (d) {
      var was = JSON.stringify(form.sheet);
      form.sheet = d;
      form.error = '';
      form.game = formGame();
      if (was !== JSON.stringify(d) && ui.screen === 'formwho') softRender();
    }, function (error) {
      if (error.status === 404) { form.sheet = null; form.error = 'gone'; } else if (!form.sheet) form.error = error.message || 'Check your connection and try again.';
      if (ui.screen === 'formwho' || error.status === 404) { if (error.status === 404 && ui.screen !== 'formwho') go('formwho', 'fade'); else softRender(); }
    });
  }
  /* The sheet as a game, so the count screen draws it with the code it draws every count with. */
  function formGame() {
    var s = form.sheet;
    return {
      id: 'sheet', name: s.name, hostId: null, hostName: '', currency: s.currency, buyIn: s.buyIn, rate: s.rate, lines: s.lines, status: 'play', dealer: null,
      players: s.players.map(function (p) { return { pid: p.pid, userId: p.pid === form.pid ? FORM_ME.id : null, name: p.name, rebuys: 0, counts: null, amount: null }; }),
    };
  }
  function startFormCount(pid) {
    form.pid = pid;
    form.game = formGame();
    var was = form.sent[pid], c = { pid: pid, mode: was ? was.mode : 'chips', counts: {}, amount: was ? was.amount : '' };
    form.game.lines.forEach(function (l) { c.counts[l.id] = was && was.counts ? was.counts[l.id] : ''; });
    ui.count = c;
    ui.cameFrom = 'formwho';
    go('count');
  }
  function sendCount(body) {
    var g = form.game, c = ui.count;
    if (ui.busy) return;
    ui.busy = true;
    remote('POST', 'sheets/' + form.id + '/count', body.counts ? { pid: c.pid, counts: body.counts } : { pid: c.pid, amount: body.amount }).then(unwrap).then(function () {
      ui.busy = false;
      var counts = c.mode === 'chips' ? countChips() : null;
      form.sent[c.pid] = { mode: c.mode, counts: Object.assign({}, c.counts), amount: c.amount, html: worthHtml(g, counts, countValue()) };
      ui.count = null;
      go('formsent');
      loadForm();
    }, function (error) {
      ui.busy = false;
      if (error.status === 404) return loadForm(); // the link ended while they were counting
      oops(error);
    });
  }

  /* Who the host counts after the player with this pid, in order (Core.toCount); nobody for anyone
   * who is not the host. With a counting link out, the host's own count leads back to the list
   * instead: that is where the friends' counts are coming in, and the round starts from there. */
  function roundAfter(g, pid) {
    if (!isHost(g) || g.status !== 'play') return [];
    if (linkOut(g) && (myPlayer(g) || {}).pid === pid) return [];
    return Core.toCount(g, pid);
  }
  /* Has a counting link been sent for this game, and is it still good? (v32: prefs.sheets) */
  function linkOut(g) {
    var s = prefs.sheets[g.id];
    return !!s && Date.now() - s.at < SHEET_MS;
  }
  function submitAuth() {
    if (ui.busy) return;
    var signup = ui.seg.account === 'signup';
    var body = { username: ($('#accUser') || {}).value || '', password: ($('#accPass') || {}).value || '' };
    if (signup) body.name = ($('#accName') || {}).value || '';
    var buttons = $$('[data-form="auth"] button[type="submit"]');
    var showError = function (message) {
      ui.busy = false;
      ui.error = message;
      var el = $('#accError');
      if (el) el.textContent = message;
      buttons.forEach(function (b) { b.disabled = false; });
    };
    if (signup && !body.name.trim()) return showError('What should your friends call you?');
    ui.busy = true;
    buttons.forEach(function (b) { b.disabled = true; });
    remote('POST', signup ? 'signup' : 'login', body).then(unwrap).then(function () {
      setSignedIn(true);
      prefs.friendIds = [];
      return refresh();
    }).then(function () {
      ui.busy = false;
      toast(signup ? 'Welcome, ' + me().name : 'Welcome back, ' + me().name);
      if (!followLink()) go(signup ? 'friends' : 'home');
    }, function (error) {
      if (prefs.signedIn && !me().id) setSignedIn(false);
      showError(error.message);
    });
  }
  /* An invite link someone opened: ?f=<code> adds a friend, ?g=<id>&c=<code> joins a game. */
  function followLink() {
    var p = prefs.pending;
    if (!p || !prefs.signedIn) return false;
    prefs.pending = null;
    savePrefs();
    if (p.g) {
      call('POST', 'games/' + p.g + '/join', { code: p.c }).then(function (g) {
        putGame(g);
        refresh().catch(function () { /* the game is on screen already */ });
        openGame(g.id);
        toast('You’re in: ' + g.name);
      }, function (error) { go('home'); oops(error); });
    } else {
      call('POST', 'friends/link', { code: p.f }).then(function (r) {
        refresh().catch(function () { /* shown on the next refresh */ });
        go('friends');
        if (r.status === 'friends') toast('You and ' + r.friend.name + ' are friends now');
      }, function (error) { go('friends'); oops(error); });
    }
    return true;
  }

  var actions = {
    tab: function (el) {
      if (el.dataset.seg) ui.seg.history = el.dataset.seg; // "more in Stats" means the list of games
      goTab(el.dataset.tab);
    },
    go: function (el) {
      if (el.dataset.to === 'count') ui.count = null;
      go(el.dataset.to, TABS.indexOf(el.dataset.to) >= 0 ? 'fade' : 'fwd');
    },
    back: function () {
      if (form) return go('formwho', 'back');
      var s = ui.screen, list = steps(), at = list.indexOf(s);
      if (s === 'box' && ui.boxCustom) { leaveEditor(false); ui.anim = 'back'; return render(); } // back without saving: as it was
      if (s === 'box' && ui.boxEdit) { ui.boxEdit = false; return go('buyin', 'back'); } // came from the buy-in's options
      if (at > 0) return go(list[at - 1], 'back');
      if (at === 0) { ui.boxEdit = false; leaveEditor(false); }
      if (s === 'count') return go(ui.cameFrom === 'settle' ? 'settle' : 'table', 'back');
      if (s === 'settle') return go('table', 'back');
      if (s === 'account' && prefs.pending) { prefs.pending = null; savePrefs(); }
      go('home', 'back');
    },
    next: function () {
      if (ui.screen === 'box') { // the editor's Done
        if (needNumber(prefs.chips, numbersOn()).length) { // say which, on the chip itself
          ui.boxCheck = true;
          showMissing();
          var blank = $('.chip-row .need');
          if (blank) blank.focus();
          return;
        }
        leaveEditor(true);
        saveBox();
        afterBox();
        return toast(prefs.signedIn ? 'Chip set saved to your account' : 'Chip set saved on this phone');
      }
      var list = steps(), at = list.indexOf(ui.screen);
      go(list[Math.min(list.length - 1, at + 1)]);
    },
    seg: function (el) { ui.seg[el.dataset.key] = el.dataset.value; ui.error = ''; render(); },
    sheet: function (el) { openSheet({ type: el.dataset.sheet }); },
    'close-sheet': closeSheet,
    'confirm-yes': function () {
      var fn = onYes;
      onYes = null;
      closeSheet();
      if (fn) fn();
    },
    'dismiss-tip': function () { prefs.tipDismissed = true; savePrefs(); render(); },
    /* Tapping the version asks the server whether there is a newer one, and switches to it. */
    'check-update': function () {
      if (!('serviceWorker' in navigator)) return toast('Version ' + VERSION);
      toast('Checking for an update…');
      navigator.serviceWorker.getRegistration().then(function (reg) {
        if (!reg) return location.reload();
        return reg.update().then(function () {
          if (reg.installing || reg.waiting) { wantReload = true; toast('Updating…'); }
          else toast('Version ' + VERSION + ' is the latest');
        });
      }).catch(function () { toast('Can’t check right now. Version ' + VERSION); });
    },
    'login-instead': function () { ui.seg.account = 'login'; go('account'); },

    'new-game': function () { ui.boxEdit = false; leaveEditor(false); recallTable(); go('box'); },
    /* The big − and +: seats nobody has a name for. A seat with a name on it goes by unticking the name. */
    'players-step': function (el) {
      var named = namedCount(), n = playerCount(), by = Number(el.dataset.by);
      if (by < 0 && n <= named) return toast('Untick whoever isn’t playing');
      prefs.count = Math.max(2, named, Math.min(MAX_PLAYERS, n + by));
      ui.pop = true;
      changed();
    },
    'toggle-friend': function (el) { tick('friendIds', el.dataset.id); },
    'toggle-name': function (el) { tick('names', el.dataset.key); },
    'new-name': function () {
      openSheet({ type: 'newname' });
      var field = $('#newName');
      if (field) field.focus();
    },
    /* In a player's sheet in Stats: stop offering this name for new games, or offer it again. */
    suggest: function (el) {
      var key = el.dataset.key, at = prefs.hidden.indexOf(key);
      if (at >= 0) prefs.hidden.splice(at, 1);
      else {
        if (prefs.names.indexOf(key) >= 0) prefs.count = Math.max(2, playerCount() - 1); // ticked for the next game: their seat goes with them
        prefs.hidden.push(key);
        prefs.names = prefs.names.filter(function (k) { return k !== key; });
        prefs.added = prefs.added.filter(function (n) { return Core.nameKey(n) !== key; });
      }
      savePrefs();
      render(); // the link now says the opposite, which is the answer
    },
    'add-name-to-game': function (el) { act({ type: 'add', guest: el.dataset.name }).then(render); },
    'quick-buy': function (el) { prefs.buyIn = el.dataset.buy; changed(); },
    pace: function (el) { prefs.style = el.dataset.style; changed(); },
    /* Automatic split or the host's own. The own split starts from the automatic one. */
    'split-mode': function (el) {
      var manual = el.dataset.value === 'manual';
      if (manual && !prefs.manual.on) {
        prefs.manual.on = false;
        compute();
        var opt = solved.problem ? null : option();
        if (opt) { // start from the automatic split, and keep its idea of which colour is worth more
          prefs.manual.per = {};
          opt.lines.forEach(function (l) { prefs.manual.per[l.id] = l.perPlayer; });
          prefs.manual.order = opt.lines.slice().sort(function (a, b) { return a.value - b.value; }).map(function (l) { return l.id; });
        }
      }
      prefs.manual.on = manual;
      changed();
    },
    'manual-step': function (el) {
      var c = chipById(el.dataset.id);
      if (!c) return;
      prefs.manual.per[c.id] = Math.max(0, Math.min(manualMax(c), (prefs.manual.per[c.id] || 0) + Number(el.dataset.by)));
      ui.manualKeep = c.id; // a fix should not undo the colour just changed
      changed();
    },
    'edit-split': function () {
      var g = game();
      if (!g) return;
      ui.split = { id: g.id, per: {} };
      g.lines.forEach(function (l) { ui.split.per[l.id] = l.perPlayer; });
      openSheet({ type: 'split' });
    },
    'split-step': function (el) {
      if (!ui.split) return;
      var n = (ui.split.per[el.dataset.id] || 0) + Number(el.dataset.by);
      ui.split.per[el.dataset.id] = Math.max(0, Math.min(200, n));
      render();
    },
    'split-save': function () {
      var d = ui.split;
      if (!d || ui.busy) return;
      ui.busy = true;
      act({ type: 'split', per: d.per }).then(function (g) {
        ui.busy = false;
        if (!g) return render();
        ui.split = null;
        closeSheet();
        render();
        toast('Each player now gets ' + plural(g.lines.reduce(function (a, l) { return a + l.perPlayer; }, 0), 'chip'));
      });
    },
    'manual-set': function (el) { prefs.manual.per[el.dataset.id] = Math.max(0, parseInt(el.dataset.value, 10) || 0); changed(); },
    'manual-buyin': function (el) { prefs.buyIn = amountText(parseInt(el.dataset.value, 10) || 0); changed(); },
    'pick-set': function (el) {
      prefs.chips = presetChips(el.dataset.set); // plain chips, no numbers; your own set stays saved
      prefs.showWorth = false;
      prefs.set = el.dataset.set;
      prefs.pick = 0;
      savePrefs();
      afterBox();
    },
    'use-saved': function () {
      if (needNumber(prefs.mine.chips, prefs.mine.numbers).length) { // not usable yet: open it on what is missing
        openEditor();
        ui.boxCheck = true;
        ui.anim = 'fwd';
        return render();
      }
      useMine();
      savePrefs();
      afterBox();
    },
    /* Start the editor again from a clean, plain set. Nothing saved changes until Save is pressed. */
    'reset-box': function () {
      ask('Start this chip set again?', 'Colours, counts and numbers go back to a plain 300-chip set. Your saved set only changes when you tap Save.', 'Reset', function () {
        prefs.chips = presetChips('300');
        prefs.showWorth = false;
        prefs.pick = 0;
        savePrefs();
        ui.anim = 'fade';
        render();
        toast('Back to a plain set');
      });
    },
    'custom-set': function () { openEditor(); ui.boxCheck = !!prefs.mine && needNumber(prefs.mine.chips, prefs.mine.numbers).length > 0; ui.anim = 'fwd'; render(); },
    'add-chip': function () {
      var used = prefs.chips.map(function (c) { return c.color.toLowerCase(); });
      var next = PALETTE.filter(function (p) { return used.indexOf(p[1]) < 0; })[0] || PALETTE[prefs.chips.length % PALETTE.length];
      prefs.chips.push({ id: rid(7), name: next[0], color: next[1], count: '50', lock: '' });
      changed();
      var rows = $$('.chip-row');
      var input = $('[data-field="chip-count"]', rows[rows.length - 1]);
      if (input) { input.focus(); input.select(); }
    },
    'remove-chip': function (el) {
      if (prefs.chips.length <= 1) return;
      var id = el.closest('.chip-row').dataset.id;
      prefs.chips = prefs.chips.filter(function (c) { return c.id !== id; });
      changed();
    },
    'toggle-worth': function () {
      var on = numbersOn();
      if (on) prefs.chips.forEach(function (c) { c.lock = ''; });
      prefs.showWorth = !on;
      changed();
    },
    'clear-locks': function () { prefs.chips.forEach(function (c) { c.lock = ''; }); prefs.showWorth = false; changed(); },
    'set-reserve': function (el) { prefs.reserve = parseInt(el.dataset.value, 10) || 0; changed(); },
    reserve: function (el) { prefs.reserve = Math.max(0, Math.min(20, prefs.reserve + Number(el.dataset.by))); changed(); },
    pick: function (el) { prefs.pick = parseInt(el.dataset.pick, 10) || 0; savePrefs(); render(); },
    display: function (el) { prefs.display = el.dataset.display; savePrefs(); render(); },
    'edit-box': function () { ui.boxEdit = true; leaveEditor(false); go('box', 'fwd'); }, // always the list first
    'start-game': startGame,
    'start-playing': function () { go('table'); toast('Game on'); },

    'open-game': function (el) { openGame(el.dataset.id); },
    standing: function (el) { openSheet({ type: 'standing', key: el.dataset.key }); },
    seat: function (el) { if (!ui.dealing) openSheet({ type: 'player', pid: el.dataset.pid }); },
    /* The Rebuy button: the host says who; anyone else can only mean themselves. */
    'rebuy-start': function () {
      var g = game(), mine = g && myPlayer(g);
      if (!g || ui.dealing) return;
      if (isHost(g)) return openSheet({ type: 'rebuy' });
      if (mine) openSheet({ type: 'rebuy', pid: mine.pid });
    },
    'rebuy-custom': function () {
      if (!ui.sheet || ui.sheet.type !== 'rebuy') return;
      ui.sheet.custom = true;
      ui.sheet.amount = '';
      render();
      var field = $('#rebuyAmount');
      if (field) field.focus();
    },
    'rebuy-pick': function (el) {
      var s = ui.sheet;
      if (!s || s.type !== 'rebuy' || !s.custom) return addRebuy(el.dataset.pid);
      var amount = parseMoney(s.amount);
      if (amount > 0 && amount <= 1e7) return addRebuy(el.dataset.pid, amount);
      s.bad = true; // say so at the field, and put them back in it
      render();
      var field = $('#rebuyAmount');
      if (field) field.focus();
    },
    rebuy: function (el) { act({ type: 'rebuy', pid: el.dataset.pid, by: Number(el.dataset.by) }).then(render); },
    'rebuy-drop': function (el) { act({ type: 'rebuy', pid: el.dataset.pid, drop: Number(el.dataset.at) }).then(render); },
    'remove-player': function (el) {
      var g = game(), p = g && playerOf(g, el.dataset.pid);
      if (!p) return;
      ask('Remove ' + p.name + '?', 'Their rebuys and chip count go with them.', 'Remove', function () {
        act({ type: 'remove', pid: p.pid }).then(render);
      });
    },
    'add-friend-to-game': function (el) { act({ type: 'add', friendId: el.dataset.id }).then(render); },
    'menu-stacks': function () { openSheet({ type: 'stacks' }); },
    'menu-add': function () { openSheet({ type: 'add' }); },
    'menu-rename': function () { openSheet({ type: 'rename' }); },
    'shuffle-seats': function () {
      var g = game();
      if (!g || ui.dealing) return;
      showTable();
      var order = g.players.map(function (p) { return p.pid; });
      for (var i = order.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1)), t = order[i];
        order[i] = order[j];
        order[j] = t;
      }
      act({ type: 'seats', order: order }).then(function () { ui.anim = 'fade'; render(); });
    },
    'deal-button': dealForButton,
    'count-for': function (el) {
      var g = game();
      if (!g || !playerOf(g, el.dataset.pid)) return;
      ui.cameFrom = ui.screen;
      startCount(g, el.dataset.pid);
      go('count');
    },
    'count-step': function (el) {
      var c = ui.count, id = el.dataset.cid;
      var n = Math.max(0, Math.min(9999, (parseInt(c.counts[id], 10) || 0) + Number(el.dataset.by)));
      c.counts[id] = String(n);
      var input = $('[data-field="count-chip"][data-cid="' + id + '"]');
      if (input) { input.value = c.counts[id]; replay(input, 'pop'); }
      updateCountTotal();
    },
    'count-photo': function () {
      var g = game();
      if (!g || !ui.count || ui.scanJob) return;
      openScanner(countFromPhoto);
    },
    'scan-shoot': scanShoot,
    'scan-close': closeScanner,
    'scan-photo': function () { var onShot = scan && scan.onShot; closeScanner(); pickPhoto(onShot); },
    'scan-gallery': function () { var onShot = scan && scan.onShot; closeScanner(); pickPhoto(onShot, true); },
    'count-mode': function () { ui.count.mode = ui.count.mode === 'chips' ? 'amount' : 'chips'; ui.anim = 'fade'; render(); },
    'save-count': saveCount,
    'close-game': function () {
      var g = game(), r = Core.results(g);
      var finish = function () {
        act({ type: 'close' }).then(function (done) {
          render();
          if (done) { endSheet(g.id); toast('Saved to Stats'); }
        });
      };
      if (r.diff === 0) return finish();
      ask('Finish with the chips ' + money(Math.abs(r.diff), g.currency) + (r.diff > 0 ? ' over?' : ' short?'), 'The payments won’t square up exactly. You can reopen the game later to fix it.', 'Finish anyway', finish);
    },
    'reopen-game': function () { ui.sheet = null; act({ type: 'reopen' }).then(function () { go('table', 'fade'); }); },
    /* The waiting list's second button. The first time it makes the count sheet, then hands the
     * link to the phone's share sheet; after that it is the same link, straight away. */
    'send-link': function () {
      var g = game();
      if (!g || ui.linking) return;
      if (linkOut(g)) { shareLink(g); return void syncSheet(g).catch(function () { /* the next look will do */ }); }
      ui.linking = true;
      render();
      syncSheet(g, true).then(function () {
        ui.linking = false;
        render();
        shareLink(g);
      }, function (error) {
        ui.linking = false;
        render();
        oops(error);
      });
    },
    'share-ready': function () { var text = ui.sheet && ui.sheet.text; closeSheet(); shareText(text); },
    /* On a page opened from a counting link. */
    'form-pick': function (el) {
      var p = form.sheet && form.sheet.players.filter(function (x) { return x.pid === el.dataset.pid; })[0];
      if (!p) return;
      var start = function () { startFormCount(p.pid); };
      // Someone already counted: fine if it is this person correcting themself, a slip if it is someone else's name.
      if (p.done && !form.sent[p.pid]) return ask(p.name + ' is already counted', 'Count again only if you are ' + p.name + ' and the number is wrong.', 'Count again', start, true);
      start();
    },
    'form-again': function () { if (form.pid) startFormCount(form.pid); },
    'form-who': function () { go('formwho', 'back'); loadForm(); },
    'form-retry': function () { form.error = ''; render(); loadForm(); },
    'delete-game': function () {
      var g = game();
      ask('Delete this game?', '“' + g.name + '” disappears for everyone in it. This can’t be undone.', 'Delete', function () {
        act({ type: 'delete' }).then(function (done) { if (done) { endSheet(g.id); go('home', 'back'); toast('Game deleted'); } });
      });
    },
    'leave-game': function () {
      var g = game(), mine = myPlayer(g);
      if (!mine) return;
      ask('Leave this game?', 'Your rebuys and chip count are removed from “' + g.name + '”.', 'Leave', function () {
        act({ type: 'remove', pid: mine.pid }).then(function (done) { if (done) go('home', 'back'); });
      });
    },
    'roll-name': function () { var input = $('#gameName'); if (input) input.value = rollName(input.value); },
    'share-setup': function () { shareText(setupText(game())); },
    'share-results': function () { shareResults(game()); },
    'share-game': function () {
      var g = game();
      shareText('Join “' + g.name + '” on Poker Night: ' + appUrl() + '?g=' + g.id + '&c=' + g.code);
    },
    'share-invite': function () { shareText('Add me on Poker Night (I’m @' + me().username + '): ' + appUrl() + '?f=' + me().code); },

    'accept-friend': function (el) {
      call('POST', 'friends/accept', { id: el.dataset.id }).then(refresh).then(render, oops);
    },
    'remove-friend': function (el) {
      var id = el.dataset.id;
      var remove = function () { call('POST', 'friends/remove', { id: id }).then(refresh).then(render, oops); };
      if (el.dataset.quiet) return remove();
      ask('Remove ' + el.dataset.name + '?', 'You won’t be able to add each other to games until you’re friends again.', 'Remove', remove);
    },
    logout: function () {
      remote('POST', 'logout', {}).then(function () {
        setSignedIn(false);
        prefs.friendIds = [];
        return refresh();
      }).then(function () { go('home', 'back'); toast('Logged out'); });
    },
  };

  var forms = {
    auth: submitAuth,
    'add-friend': function () {
      var input = $('#friendName'), username = input.value.trim();
      if (!username) return input.focus();
      call('POST', 'friends/add', { username: username }).then(function (r) {
        input.blur();
        return refresh().then(function () {
          render();
          toast(r.status === 'friends' ? 'You and ' + r.friend.name + ' are friends now' : 'Asked ' + r.friend.name + ' to be friends');
        });
      }).catch(oops);
    },
    'new-name': function () {
      var input = $('#newName');
      if (!Core.nameKey(input.value)) return input.focus();
      input.blur();
      ui.sheet = null;
      addName(input.value);
    },
    'add-guest': function () {
      var input = $('#guestName'), name = input.value.trim();
      if (!name) return input.focus();
      input.blur();
      act({ type: 'add', guest: name }).then(render);
    },
    'rename-game': function () {
      var input = $('#gameName');
      input.blur();
      ui.sheet = null;
      act({ type: 'name', name: input.value }).then(render);
    },
  };

  /* Plays a one-shot CSS animation again on an element that is staying on screen. */
  function replay(el, cls) {
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  }

  /* ── Wiring ──────────────────────────────── */
  var wantReload = false; // someone asked for the update, so take it the moment it is ready
  var updateReady = false, takeUpdate = function () { /* set up with the service worker, below */ };
  var TAB_KEY = 'pokernight.tab';
  var lastSwipe = 0;
  document.addEventListener('click', function (e) {
    if (Date.now() - lastSwipe < 300) return; // the finger that swiped is not also pressing a button
    if (e.target.classList && e.target.classList.contains('sheet-wrap')) return closeSheet();
    var el = e.target.closest('[data-act]');
    if (!el || el.disabled) return;
    // A choice in a row of choices: note which one was on, so its thumb can glide to the new one.
    var seg = el.closest('.segmented');
    if (seg) ui.segFrom = { id: seg.dataset.seg, at: $$('button', seg).map(function (b) { return b.getAttribute('aria-checked'); }).indexOf('true') };
    var fn = actions[el.dataset.act];
    if (fn) fn(el);
    ui.segFrom = null;
  });
  document.addEventListener('submit', function (e) {
    var form = e.target.closest('[data-form]');
    if (!form) return;
    e.preventDefault();
    forms[form.dataset.form]();
  });
  document.addEventListener('input', function (e) {
    var el = e.target, field = el.dataset.field;
    if (el.id === 'buyIn') {
      prefs.buyIn = el.value;
      var cents = parseMoney(prefs.buyIn);
      $$('#quickBuy button').forEach(function (b) { b.classList.toggle('on', cents === Number(b.dataset.buy) * 100); });
      prefs.pick = 0;
      updateFit();
      return savePrefs();
    }
    if (el.id === 'currency') { prefs.currency = el.value; return changed(); }
    if (!field) return;
    if (field.indexOf('chip-') === 0) {
      var chip = chipById(el.closest('.chip-row').dataset.id);
      if (!chip) return;
      if (field === 'chip-color') {
        chip.color = validHex(el.value);
        el.parentNode.setAttribute('style', chipStyle(chip.color));
      } else if (field === 'chip-name') chip.name = el.value;
      else if (field === 'chip-count') { chip.count = el.value; updateChipTotal(); }
      else if (field === 'chip-lock') chip.lock = el.value;
      showMissing();
      prefs.pick = 0;
      savePrefs();
    } else if (field === 'count-chip') {
      ui.count.counts[el.dataset.cid] = el.value;
      updateCountTotal();
    } else if (field === 'count-amount') {
      ui.count.amount = el.value;
      updateCountTotal();
    } else if (field === 'rebuy-amount' && ui.sheet) {
      ui.sheet.amount = el.value;
      if (ui.sheet.bad) { // they are fixing it: stop telling them off
        ui.sheet.bad = false;
        el.classList.remove('need');
        var need = $('#rebuyNeed');
        if (need) need.textContent = '';
      }
    }
  });
  /* A name typed in a sheet is sent when the field is left, not on every key. */
  document.addEventListener('change', function (e) {
    var el = e.target;
    if (el.id === 'chipPhoto' || el.id === 'galleryPhoto') return photoFromFile(el.files && el.files[0]);
    if (el.dataset.field === 'player-name' && el.value.trim()) act({ type: 'rename', pid: el.dataset.pid, name: el.value }).then(softRender);
  });
  document.addEventListener('focusout', function () {
    setTimeout(function () { if (ui.stale) softRender(); }, 50);
  });
  /* While a finger or the mouse is down, background updates wait; they land just after the tap. */
  function released() {
    pressedAt = 0;
    setTimeout(function () { if (ui.stale) softRender(); }, 80);
  }
  document.addEventListener('pointerdown', function () { pressedAt = Date.now(); }, true);
  document.addEventListener('pointerup', released, true);
  document.addEventListener('pointercancel', released, true);
  /* Tapping a number field selects what's in it, so typing replaces it. */
  document.addEventListener('focusin', function (e) {
    var el = e.target;
    if (el.tagName !== 'INPUT' || !el.inputMode || !el.value) return;
    setTimeout(function () {
      try { el.setSelectionRange(0, el.value.length); } catch (err) { /* not a text field */ }
    }, 0);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && scan) return closeScanner();
    if (e.key === 'Escape' && ui.sheet) return closeSheet();
    if (e.key === 'Enter' && e.target.tagName === 'INPUT' && !e.target.closest('form')) e.target.blur(); // puts the phone keyboard away
  });

  /* ── Swiping between the three tabs ────────
   * The content follows the finger. Let go past a third of the way, or with a quick flick, and
   * the next tab slides in; otherwise it settles back. Only sideways drags count: a drag that
   * starts out vertical is left to the list underneath, for the whole of that touch.
   */
  var drag = null, settle = 0, peeks = {};
  var SLIDE = 'transform 0.24s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.24s';
  function liveScreen() { return $('#app > .screen:not(.peek)'); }
  function pageParts(scr) {
    return scr ? Array.prototype.filter.call(scr.children, function (el) { return el.classList.contains('body') || el.classList.contains('dock'); }) : [];
  }
  function pageWidth() { var scr = liveScreen(); return (scr && scr.offsetWidth) || window.innerWidth; }
  /* On a phone the pages fill the screen and stay solid. On a wide screen the column sits in the
   * middle of the table, so a page fades out as it leaves the column instead of sliding across it. */
  function fadeBy() { return $('#app').offsetWidth > pageWidth() + 60 ? 1 : 0.25; }
  function place(scr, x, w, animate) {
    var fade = fadeBy();
    pageParts(scr).forEach(function (el) {
      el.style.transition = animate ? SLIDE : 'none';
      el.style.transform = x ? 'translate3d(' + x.toFixed(1) + 'px, 0, 0)' : '';
      el.style.opacity = x ? String(Math.max(0, 1 - fade * Math.min(1, Math.abs(x) / w))) : '';
    });
  }
  /* The tab next door, drawn off to one side so it can be pulled into view. */
  function peek(dir) {
    var tab = TABS[TABS.indexOf(ui.screen) + dir];
    if (!tab) return null;
    if (peeks[dir] && peeks[dir].isConnected) return peeks[dir];
    var here = ui.screen, anim = ui.anim, tmp = document.createElement('div');
    ui.screen = tab;
    ui.anim = '';
    try { tmp.innerHTML = screens[tab](); } finally { ui.screen = here; ui.anim = anim; }
    var el = tmp.firstElementChild;
    el.classList.add('peek');
    el.setAttribute('aria-hidden', 'true');
    el.inert = true;
    $$('[id]', el).forEach(function (x) { x.removeAttribute('id'); }); // the real page owns the ids
    $('#app').appendChild(el);
    return (peeks[dir] = el);
  }
  function dropPeeks() {
    [1, -1].forEach(function (dir) { if (peeks[dir]) peeks[dir].remove(); });
    peeks = {};
  }
  function holdLens(at) {
    var glass = $('#app > .screen:not(.peek) > .tabs .lens');
    if (!glass) return;
    if (at == null) { glass.classList.remove('held'); glass.style.setProperty('--i', TABS.indexOf(ui.screen)); return; }
    glass.classList.add('held');
    glass.style.setProperty('--i', Math.max(0, Math.min(TABS.length - 1, at)).toFixed(3));
  }
  function setDrag(dx, animate) {
    var w = (drag && drag.w) || pageWidth(), scr = liveScreen();
    place(scr, dx, w, animate);
    [1, -1].forEach(function (dir) {
      var el = (dx * dir < 0 || peeks[dir]) && peek(dir); // only draw a neighbour once it is being pulled in
      if (el) place(el, dx + dir * w, w, animate);
    });
    if (animate) holdLens(null); else holdLens(TABS.indexOf(ui.screen) - dx / w);
  }
  function clearDrag() {
    clearTimeout(settle);
    pageParts(liveScreen()).forEach(function (el) { el.style.transition = el.style.transform = el.style.opacity = ''; });
    dropPeeks();
    holdLens(null);
    ui.dragging = false;
  }
  function endDrag(commit) {
    var d = drag;
    drag = null;
    if (!d || d.lock !== 'x') return;
    var at = TABS.indexOf(ui.screen), to = at + (d.dx < 0 ? 1 : -1);
    var fast = Math.abs(d.dx) > 36 && Math.abs(d.dx) / Math.max(1, Date.now() - d.t) > 0.45;
    if (commit && at >= 0 && to >= 0 && to < TABS.length && (Math.abs(d.dx) > d.w * 0.3 || fast)) {
      lastSwipe = Date.now();
      clearTimeout(settle);
      dropPeeks(); // the real page takes over from exactly where its preview was
      ui.dragging = false;
      return goTab(TABS[to], { dx: d.dx, w: d.w });
    }
    if (Math.abs(d.dx) > 6) lastSwipe = Date.now();
    setDrag(0, true); // settle back where it was
    clearTimeout(settle);
    settle = setTimeout(function () {
      clearDrag();
      if (ui.stale) softRender();
    }, 260);
  }
  document.addEventListener('touchstart', function (e) {
    if (drag) { drag = null; clearDrag(); } // a second finger: forget the whole thing
    if (e.touches.length !== 1 || TABS.indexOf(ui.screen) < 0 || ui.sheet || ui.busy) return;
    var t = e.touches[0], el = e.target, focused = document.activeElement;
    if (el.closest && el.closest('input, select, textarea, .sheet-wrap')) return;
    if (focused && /^(INPUT|TEXTAREA|SELECT)$/.test(focused.tagName)) return; // the keyboard is up
    if (t.clientX < 22 || t.clientX > window.innerWidth - 22) return; // the screen's edges belong to the phone's own gestures
    clearDrag();
    drag = { id: t.identifier, x: t.clientX, y: t.clientY, t: Date.now(), dx: 0, lock: null, w: pageWidth() };
  }, { passive: true });
  document.addEventListener('touchmove', function (e) {
    if (!drag) return;
    var t = null;
    for (var i = 0; i < e.touches.length; i++) if (e.touches[i].identifier === drag.id) t = e.touches[i];
    if (!t || e.touches.length !== 1) { endDrag(false); return; }
    var dx = t.clientX - drag.x, dy = t.clientY - drag.y;
    if (!drag.lock) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      if (Math.abs(dx) < Math.abs(dy) * 1.3) { drag = null; return; } // up and down: not ours
      drag.lock = 'x';
      ui.dragging = true;
      var screen = liveScreen();
      if (screen) screen.classList.remove('fwd', 'back', 'fade', 'swipe'); // stop any entrance animation fighting the finger
      $$('#app > .ghost').forEach(function (el) { el.remove(); }); // and any page still on its way out
    }
    var at = TABS.indexOf(ui.screen);
    var wall = (dx > 0 && at === 0) || (dx < 0 && at === TABS.length - 1);
    drag.dx = dx;
    setDrag(wall ? dx * 0.18 : dx, false); // nothing beyond the first and last tab: it resists
    if (wall) drag.dx = 0;
  }, { passive: true });
  document.addEventListener('touchend', function () { endDrag(true); }, { passive: true });
  document.addEventListener('touchcancel', function () { endDrag(false); }, { passive: true });

  /* iPhones have no install prompt, so say how once, in Safari only. */
  function installTipShown() {
    var ios = /iphone|ipad|ipod/i.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var installed = navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
    var framed = window.top !== window.self; // shown inside another page: there is nothing to install from here
    return ios && !installed && !framed && !prefs.tipDismissed;
  }

  /* Installed on an iPhone, the page is laid out one status bar short of the screen (a long-standing
   * iOS quirk when the status bar is see-through), which leaves an empty strip under the tab bar.
   * An installed app always fills the screen, so measure the shortfall against the real screen.
   * Anything bigger than a status bar is something else (an iPad sharing its screen) and is left alone. */
  function iosShortfall() {
    if (navigator.standalone !== true) return 0;
    var portrait = window.matchMedia('(orientation: portrait)').matches;
    var long = Math.max(screen.width, screen.height), short = Math.min(screen.width, screen.height);
    if (Math.abs(window.innerWidth - (portrait ? short : long)) > 1) return 0;
    var gap = (portrait ? long : short) - window.innerHeight;
    return gap > 0 && gap <= 80 ? gap : 0;
  }
  /* The screen is exactly as tall as what's visible, so when the keyboard slides up the
   * buttons ride above it instead of hiding behind it. */
  function fitViewport() {
    var vv = window.visualViewport;
    document.documentElement.style.setProperty('--vh', (vv ? vv.height : window.innerHeight) + iosShortfall() + 'px');
    if (vv && vv.offsetTop) window.scrollTo(0, 0);
    placeSeats(); // the table is as big as the screen lets it be
  }
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', fitViewport);
    window.visualViewport.addEventListener('scroll', fitViewport);
  }
  window.addEventListener('resize', fitViewport);
  window.addEventListener('orientationchange', function () { setTimeout(fitViewport, 300); });
  window.addEventListener('pageshow', fitViewport);
  fitViewport();

  /* ── Keeping up with friends' phones ─────── */
  var ticks = 0;
  function pollGame() {
    var id = ui.gameId;
    return call('GET', 'games/' + id).then(function (g) {
      var old = data.games.filter(function (x) { return x.id === id; })[0];
      if (JSON.stringify(old) === JSON.stringify(g)) return;
      putGame(g);
      softRender();
    }, function (error) {
      if (error.status === 404 || error.status === 403) { dropGame(id); softRender(); }
    });
  }
  setInterval(function () {
    if (document.hidden) return;
    ticks++;
    if (form) { if (ui.screen === 'formwho' && !ui.sheet && ticks % 4 === 0) loadForm(); return; }
    watchSheet();
    if (!prefs.signedIn) return;
    if (['table', 'count', 'settle'].indexOf(ui.screen) >= 0 && game()) pollGame();
    else if (['home', 'friends', 'history', 'players'].indexOf(ui.screen) >= 0 && ticks % 3 === 0) refresh().catch(function () { /* try again next time */ });
  }, 4000);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) closeScanner(); // the phone stops the camera anyway
    if (!document.hidden && form) return void (ui.screen === 'formwho' && loadForm());
    if (!document.hidden) watchSheet();
    if (!document.hidden && prefs.signedIn) refresh().catch(function () { /* try again next time */ });
  });

  /* ── Go ──────────────────────────────────── */
  (function readLink() {
    var q = new URLSearchParams(location.search);
    var ok = function (v) { return /^[a-z0-9]{6,40}$/.test(v || ''); };
    if (ok(q.get('g')) && ok(q.get('c'))) prefs.pending = { g: q.get('g'), c: q.get('c') };
    else if (ok(q.get('f'))) prefs.pending = { f: q.get('f') };
    if (q.has('g') || q.has('f')) {
      savePrefs();
      try { history.replaceState(null, '', location.pathname); } catch (e) { /* the link just stays in the bar */ }
    }
    // A counting link: this page is a form for one game's chips, whoever's phone it is. It stays in
    // the address so that reloading comes back to the form, and nothing of this phone's own games is touched.
    if (/^[a-z0-9]{16,40}$/.test(q.get('s') || '')) form = { id: q.get('s'), sheet: null, game: null, pid: null, sent: {}, error: '' };
  })();

  if (prefs.signedIn) {
    try { data = Object.assign(empty(), JSON.parse(localStorage.getItem(CACHE_KEY))); } catch (e) { data = empty(); }
  }
  if (form) { // opened from a counting link: the form, and nothing of this phone's own games
    ui.screen = 'formwho';
    render();
    loadForm();
  } else {
    if (prefs.pending && !prefs.signedIn) ui.screen = 'account';
    else {
      try { // an update just reloaded the page: come back to the tab that was open
        var tabWas = sessionStorage.getItem(TAB_KEY);
        sessionStorage.removeItem(TAB_KEY);
        if (TABS.indexOf(tabWas) >= 0) ui.screen = tabWas;
      } catch (e) { /* start on Play */ }
    }
    render();
    refresh().then(function () {
      if (!followLink()) softRender();
    }, function (error) {
      if (error.status !== 401) toast(error.message);
    });
  }

  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    /* A new version is shown as soon as it is safe to: on one of the three tabs, with nothing
     * open and nobody typing. In the middle of a game or a form it waits, and is taken the next
     * time one of the tabs is on screen. An app left open in the background never reloads by
     * itself, so every time it comes back to the front it asks whether there is a newer one. */
    var hadWorker = !!navigator.serviceWorker.controller, reloaded = false, askedAt = Date.now();
    takeUpdate = function () {
      var el = document.activeElement;
      if (reloaded || !(updateReady || wantReload)) return;
      if (!wantReload && (TABS.indexOf(ui.screen) < 0 || ui.sheet || ui.dragging || ui.busy || (el && /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)))) return;
      reloaded = true;
      try { if (TABS.indexOf(ui.screen) >= 0) sessionStorage.setItem(TAB_KEY, ui.screen); } catch (e) { /* it opens on Play */ }
      location.reload();
    };
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (!hadWorker) { hadWorker = true; return; } // the very first install: this page is already the newest
      updateReady = true;
      takeUpdate();
    });
    var askForUpdate = function () {
      if (document.hidden || Date.now() - askedAt < 60000) return;
      askedAt = Date.now();
      navigator.serviceWorker.getRegistration().then(function (reg) { if (reg) return reg.update(); }).catch(function () { /* offline: next time */ });
    };
    document.addEventListener('visibilitychange', askForUpdate);
    window.addEventListener('pageshow', askForUpdate);
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () { /* offline use is a bonus, not a requirement */ });
    });
  }
})();
