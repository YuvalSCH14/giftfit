/* Poker Night — counting chips from photos with Claude.
 *
 * The phone takes a few photos of chip stacks from the side. For each photo it asks here where
 * the stacks are (find), cuts each stack out and enlarges it, and asks here how many chips of
 * each colour that one stack holds (count). Counting one enlarged stack at a time is what makes
 * it accurate; a whole photo in one go was right two times in three. Photos are not stored.
 *
 * Who may use it. It costs money per photo, so it is not open to everyone:
 *   - an account that has entered the scan code (PHOTO_AI_CODE), and
 *   - anyone playing in a game hosted by such an account, for that game.
 * Accounts named in PHOTO_AI_USERS are also let in (used for testing). Daily caps apply on top.
 * Needs ANTHROPIC_API_KEY.
 */
'use strict';
const crypto = require('node:crypto');

const MODEL = 'claude-opus-5-5';
const PER_USER = 500;   // requests a day, one account
const GLOBAL = 3000;    // requests a day, everyone together
const MAX_IMAGE = 4.5 * 1024 * 1024; // base64 characters

const COUNT_SYSTEM = [
  'You count poker chips in photos for a home poker app. People rely on your numbers to settle',
  'real money, so a wrong number that looks sure is the worst outcome; saying you are not sure',
  'is fine and expected when the photo does not show every chip clearly.',
  '',
  'The photo shows stacks of chips standing on a table, usually taken from the side.',
  'For each stack, from left to right, read it from the top chip down to the bottom chip and',
  'write it as runs: consecutive chips of the same colour form one run. Count every chip edge',
  'one by one; do not estimate from the height of the stack. The flat top face of the top chip',
  'is part of that one chip, not an extra chip. Ignore anything that is not a stack of chips:',
  'cards, glasses, phones, the edge of the table.',
  '',
  'Mark a stack "sure": false if any chip in it is hidden, blurred, too dark to tell apart,',
  'cut off by the edge of the photo, or if you counted it twice and got different numbers.',
].join('\n');

const FIND_SYSTEM = [
  'You locate stacks of poker chips in a photo for a home poker app. Another step will cut each',
  'stack out and count it, so each box must hold one whole stack: from the far edge of the top',
  'chip\'s face down to where the bottom chip meets the table, and its full width.',
  'A single chip lying flat on the table is a stack of one. Ignore everything that is not a',
  'chip: cards, glasses, phones, hands, the edge of the table.',
  'Give each box in pixels of the image as sent, origin at the top left. List the stacks from',
  'left to right.',
].join('\n');

function countSchema(ids) {
  return {
    type: 'object', additionalProperties: false, required: ['stacks', 'photo_ok', 'advice'],
    properties: {
      photo_ok: { type: 'boolean', description: 'false if the photo is too steep, dark or blurry to count from' },
      advice: { type: 'string', description: 'One short sentence for the player if photo_ok is false, else empty' },
      stacks: {
        type: 'array',
        items: {
          type: 'object', additionalProperties: false, required: ['runs', 'total', 'sure'],
          properties: {
            runs: {
              type: 'array', description: 'From the top chip down',
              items: { type: 'object', additionalProperties: false, required: ['colour', 'count'], properties: { colour: { type: 'string', enum: ids }, count: { type: 'integer' } } },
            },
            total: { type: 'integer' },
            sure: { type: 'boolean' },
          },
        },
      },
    },
  };
}
const FIND_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['stacks', 'photo_ok', 'advice'],
  properties: {
    photo_ok: { type: 'boolean', description: 'false if no chip stacks can be made out: too dark, too blurry, or seen from straight above' },
    advice: { type: 'string', description: 'One short sentence for the player if photo_ok is false, else empty' },
    stacks: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false, required: ['left', 'top', 'right', 'bottom'],
        properties: { left: { type: 'integer' }, top: { type: 'integer' }, right: { type: 'integer' }, bottom: { type: 'integer' } },
      },
    },
  },
};

let client = null;
function claude() {
  if (!client) {
    const sdk = require('@anthropic-ai/sdk'); // loaded only here, so the rest of the API runs without it
    const Anthropic = sdk.default || sdk.Anthropic || sdk;
    client = new Anthropic({ timeout: 90 * 1000, maxRetries: 2 });
  }
  return client;
}

const okKey = (userId) => 'pn:photo:ok:' + userId;
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

/* May this account use the photo count, in this game? */
async function allowed(ctx, gameId) {
  const { store, userId, env } = ctx;
  if (await store.cmd('GET', okKey(userId))) return true;
  const names = String(env.PHOTO_AI_USERS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (names.length) {
    let me = null;
    try { me = JSON.parse(await store.cmd('GET', 'pn:user:' + userId)); } catch (e) { me = null; }
    if (me && names.indexOf(String(me.username || '').toLowerCase()) >= 0) return true;
  }
  const id = String(gameId || '').replace(/[^a-z0-9]/g, '').slice(0, 40);
  if (!id) return false;
  const hash = await store.cmd('HGETALL', 'pn:game:' + id);
  const fields = {};
  if (Array.isArray(hash)) for (let i = 0; i + 1 < hash.length; i += 2) fields[hash[i]] = hash[i + 1]; else if (hash && typeof hash === 'object') Object.assign(fields, hash);
  let meta = null;
  try { meta = JSON.parse(fields.meta); } catch (e) { meta = null; }
  if (!meta || !meta.hostId) return false;
  const playing = Object.keys(fields).some((k) => { if (k.indexOf('p:') !== 0) return false; try { return JSON.parse(fields[k]).userId === userId; } catch (e) { return false; } });
  return playing && !!(await store.cmd('GET', okKey(meta.hostId)));
}

function imageOf(body, fail) {
  const data = typeof body.image === 'string' ? body.image.replace(/^data:[^,]*,/, '') : '';
  const type = ['image/jpeg', 'image/png', 'image/webp'].indexOf(body.type) >= 0 ? body.type : 'image/jpeg';
  if (!data || data.length > MAX_IMAGE || !/^[A-Za-z0-9+/=]+$/.test(data)) fail(400, 'bad_image', 'That photo couldn’t be read.');
  return { type: 'image', source: { type: 'base64', media_type: type, data } };
}

async function ask(ctx, what, request) {
  const { userId, fail, limit } = ctx;
  if (!ctx.env.ANTHROPIC_API_KEY) fail(503, 'photo_off', 'Counting from a photo isn’t set up on this server.');
  const day = new Date().toISOString().slice(0, 10);
  await limit('photo:' + userId + ':' + day, PER_USER, 86400);
  await limit('photo:all:' + day, GLOBAL, 86400);
  const started = Date.now();
  let response;
  try {
    response = await claude().beta.messages.create(Object.assign({ model: MODEL, max_tokens: 16000, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }, request));
  } catch (error) {
    console.error('Photo ' + what + ': Claude request failed', error && error.status, error && error.message);
    fail(error && error.status === 429 ? 429 : 502, 'photo_failed', 'Couldn’t count that photo right now. Type the numbers in instead.');
  }
  if (response.stop_reason === 'refusal') fail(422, 'photo_declined', 'Couldn’t count that photo. Type the numbers in instead.');
  let result;
  try { result = JSON.parse((response.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('')); } catch (e) { fail(502, 'photo_failed', 'Couldn’t count that photo right now. Type the numbers in instead.'); }
  const u = response.usage || {};
  const usage = { model: response.model, input_tokens: u.input_tokens || 0, output_tokens: u.output_tokens || 0, ms: Date.now() - started };
  console.log('Photo ' + what, JSON.stringify(usage));
  return { result, usage };
}

/* body: { code } — the owner's scan code switches the photo count on for this account. */
async function unlock(ctx) {
  const { store, userId, body, env, fail, limit } = ctx;
  if (!env.PHOTO_AI_CODE) fail(503, 'photo_off', 'Counting from a photo isn’t set up on this server.');
  await limit('photo-code:' + userId, 8, 3600);
  const code = String(body.code || '').trim().toLowerCase();
  if (!code || !same(code, String(env.PHOTO_AI_CODE).trim().toLowerCase())) fail(403, 'bad_code', 'That code isn’t right.');
  await store.cmd('SET', okKey(userId), '1');
  return { status: 200, body: { ok: true } };
}

/* body: { gameId } — can this account scan in this game? */
async function status(ctx) {
  return { status: 200, body: { allowed: !!ctx.env.ANTHROPIC_API_KEY && await allowed(ctx, ctx.body.gameId) } };
}

/* body: { image, type, width, height, gameId } — where the stacks are, in pixels of the image. */
async function find(ctx) {
  const { body, fail } = ctx;
  if (!(await allowed(ctx, body.gameId))) fail(403, 'photo_locked', 'Scanning isn’t switched on for this game.');
  const image = imageOf(body, fail), w = Math.round(Number(body.width)) || 0, h = Math.round(Number(body.height)) || 0;
  if (!(w > 0 && h > 0 && w <= 8000 && h <= 8000)) fail(400, 'bad_image', 'That photo couldn’t be read.');
  const { result, usage } = await ask(ctx, 'find', {
    output_config: { effort: 'low', format: { type: 'json_schema', schema: FIND_SCHEMA } },
    system: FIND_SYSTEM,
    messages: [{ role: 'user', content: [image, { type: 'text', text: 'The image is ' + w + ' pixels wide and ' + h + ' pixels high. Give a box for every stack of chips in it.' }] }],
  });
  const clamp = (v, max) => Math.max(0, Math.min(max, Math.round(Number(v)) || 0));
  const stacks = (result.stacks || []).slice(0, 24).map((s) => ({ left: clamp(s.left, w), top: clamp(s.top, h), right: clamp(s.right, w), bottom: clamp(s.bottom, h) }))
    .filter((s) => s.right - s.left > 4 && s.bottom - s.top > 2).sort((a, b) => (a.left + a.right) - (b.left + b.right));
  return { status: 200, body: { photo_ok: !!result.photo_ok, advice: String(result.advice || ''), stacks, usage } };
}

/* body: { image, type, colours: [{ id, name }], single, gameId } — the chips in each stack.
 * single: the picture was cut out around one stack. */
async function count(ctx) {
  const { body, fail } = ctx;
  if (!(await allowed(ctx, body.gameId))) fail(403, 'photo_locked', 'Scanning isn’t switched on for this game.');
  const image = imageOf(body, fail);
  const colours = Array.isArray(body.colours) ? body.colours.slice(0, 12).map((c) => ({
    id: String(c && c.id || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 24),
    name: String(c && c.name || '').replace(/[\u0000-\u001f]/g, '').slice(0, 24),
  })).filter((c) => c.id) : [];
  if (!colours.length) fail(400, 'bad_colours', 'Which chips are in this game?');
  const list = colours.map((c) => '- id "' + c.id + '": ' + (c.name || c.id)).join('\n') + '\n- id "other": a chip that is none of these colours';
  const task = body.single
    ? 'This picture was cut out around ONE stack and enlarged. Count the chips in that stack only: it is the one in the middle that runs the height of the picture. Parts of other stacks may show at the left or right edge; leave them out. Return exactly one stack.'
    : 'Count the chips in every stack in the photo.';
  const { result, usage } = await ask(ctx, 'count', {
    output_config: { effort: 'high', format: { type: 'json_schema', schema: countSchema(colours.map((c) => c.id).concat('other')) } },
    system: COUNT_SYSTEM,
    messages: [{ role: 'user', content: [image, { type: 'text', text: 'The chips in this game, by colour:\n' + list + '\n\n' + task }] }],
  });
  return {
    status: 200,
    body: {
      photo_ok: !!result.photo_ok, advice: String(result.advice || ''), usage,
      // a chip that is not in this game cannot be counted for it: never sure
      stacks: (result.stacks || []).map((s) => ({ runs: (s.runs || []).filter((r) => r.count > 0), total: s.total | 0, sure: !!s.sure && !(s.runs || []).some((r) => r.colour === 'other' && r.count > 0) })),
    },
  };
}

module.exports = { find, count, unlock, status, MODEL };
