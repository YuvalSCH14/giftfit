/* Poker Night — counting chips from photos with Claude.
 *
 * The phone takes one photo of chip stacks from the side. It asks here where the stacks are
 * (find, twice), cuts each stack out three ways and enlarges it, and asks here how many chips of
 * each colour that one cut-out holds (count). Counting one enlarged stack at a time is what makes
 * it accurate; a whole photo in one go was right two times in three. Photos are not stored.
 *
 * Who may use it: anyone signed in, in any game. It costs money per photo, so daily caps apply,
 * per account and for everyone together. Needs ANTHROPIC_API_KEY.
 *
 * Test version: a request with provider "gemini" goes to Google's Gemini instead (GEMINI_API_KEY,
 * model GEMINI_MODEL or gemini-4-argon), with the same prompts, so the two can be compared.
 */
'use strict';

const MODEL = 'claude-opus-5-5';
const PER_USER = 500;   // requests a day, one account
const GLOBAL = 3000;    // requests a day, everyone together
const MAX_IMAGE = 4.5 * 1024 * 1024; // base64 characters
const GEMINI_MODEL = 'gemini-4-argon';
const FAILED = 'Couldn’t count that photo right now. Type the numbers in instead.';
const DECLINED = 'Couldn’t count that photo. Type the numbers in instead.';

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
  'Only the stacks the photo is about, in the foreground. Leave out chips further back that belong',
  'to other players, and stacks cut off by the edge of the photo.',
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

// Gemini is trained to give boxes as [ymin, xmin, ymax, xmax] on a 0–1000 scale, so it is asked
// for that rather than pixels; find() turns them into pixels.
const FIND_SYSTEM_GEMINI = FIND_SYSTEM.replace(
  'Give each box in pixels of the image as sent, origin at the top left.',
  'Give each box as box_2d: [ymin, xmin, ymax, xmax], each from 0 to 1000 across the image, origin at the top left.');
const FIND_SCHEMA_GEMINI = {
  type: 'object', additionalProperties: false, required: ['stacks', 'photo_ok', 'advice'],
  properties: {
    photo_ok: FIND_SCHEMA.properties.photo_ok,
    advice: FIND_SCHEMA.properties.advice,
    stacks: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false, required: ['box_2d'],
        properties: { box_2d: { type: 'array', description: '[ymin, xmin, ymax, xmax], 0 to 1000', items: { type: 'integer' } } },
      },
    },
  },
};

/* Gemini reads a select subset of OpenAPI 3.0: upper-case types and no additionalProperties. */
function geminiSchema(s) {
  if (!s || typeof s !== 'object') return s;
  const out = {};
  if (s.type) out.type = String(s.type).toUpperCase();
  if (s.description) out.description = s.description;
  if (s.enum) { out.type = 'STRING'; out.format = 'enum'; out.enum = s.enum.slice(); }
  if (s.items) out.items = geminiSchema(s.items);
  if (s.properties) {
    out.properties = {};
    Object.keys(s.properties).forEach((k) => { out.properties[k] = geminiSchema(s.properties[k]); });
    out.propertyOrdering = Object.keys(s.properties);
  }
  if (s.required) out.required = s.required.slice();
  return out;
}

/* The JSON in a Gemini reply: its text parts that are not thinking, without a ``` fence if any. */
function geminiJson(reply) {
  const c = reply && reply.candidates && reply.candidates[0];
  const text = ((c && c.content && c.content.parts) || []).filter((p) => !p.thought && typeof p.text === 'string')
    .map((p) => p.text).join('').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  return JSON.parse(text);
}

let client = null;
function claude() {
  if (!client) {
    const sdk = require('@anthropic-ai/sdk'); // loaded only here, so the rest of the API runs without it
    const Anthropic = sdk.default || sdk.Anthropic || sdk;
    client = new Anthropic({ timeout: 90 * 1000, maxRetries: 2 });
  }
  return client;
}


function imageOf(body, fail) {
  const data = typeof body.image === 'string' ? body.image.replace(/^data:[^,]*,/, '') : '';
  const type = ['image/jpeg', 'image/png', 'image/webp'].indexOf(body.type) >= 0 ? body.type : 'image/jpeg';
  if (!data || data.length > MAX_IMAGE || !/^[A-Za-z0-9+/=]+$/.test(data)) fail(400, 'bad_image', 'That photo couldn’t be read.');
  return { type, data };
}

/* spec: { system, image: { type, data }, text, schema, effort: 'low' | 'high' } */
async function askClaude(ctx, what, spec) {
  const { fail } = ctx;
  let response;
  try {
    response = await claude().beta.messages.create({
      model: MODEL, max_tokens: 16000, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
      output_config: { effort: spec.effort, format: { type: 'json_schema', schema: spec.schema } },
      system: spec.system,
      messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: spec.image.type, data: spec.image.data } }, { type: 'text', text: spec.text }] }],
    });
  } catch (error) {
    console.error('Photo ' + what + ': Claude request failed', error && error.status, error && error.message);
    fail(error && error.status === 429 ? 429 : 502, 'photo_failed', FAILED);
  }
  if (response.stop_reason === 'refusal') fail(422, 'photo_declined', DECLINED);
  let result;
  try { result = JSON.parse((response.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('')); } catch (e) { fail(502, 'photo_failed', FAILED); }
  const u = response.usage || {};
  return { result, usage: { model: response.model, input_tokens: u.input_tokens || 0, output_tokens: u.output_tokens || 0 } };
}

async function askGemini(ctx, what, spec) {
  const { env, fail } = ctx;
  const model = String(env.GEMINI_MODEL || GEMINI_MODEL).replace(/[^A-Za-z0-9._-]/g, '');
  let res, reply;
  try {
    res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: spec.system }] },
        contents: [{ role: 'user', parts: [{ inlineData: { mimeType: spec.image.type, data: spec.image.data } }, { text: spec.text }] }],
        generationConfig: { responseMimeType: 'application/json', responseSchema: geminiSchema(spec.schema), thinkingConfig: { thinkingLevel: spec.effort.toUpperCase() } },
      }),
      signal: AbortSignal.timeout(90 * 1000),
    });
    reply = await res.json().catch(() => null);
  } catch (error) {
    console.error('Photo ' + what + ': Gemini request failed', error && error.name, error && error.message);
    fail(502, 'photo_failed', FAILED);
  }
  if (!res.ok) {
    const detail = JSON.stringify((reply && reply.error) || reply);
    console.error('Photo ' + what + ': Gemini answered ' + res.status, detail.slice(0, 600));
    // A key without billing is on Google's free tier, which does not include every model.
    if (res.status === 429 && /free_tier/i.test(detail)) fail(503, 'gemini_billing', 'Gemini needs billing turned on for its API key: Google’s free tier doesn’t include this model.');
    fail(res.status === 429 ? 429 : 502, 'photo_failed', FAILED);
  }
  const c = reply && reply.candidates && reply.candidates[0];
  const blocked = reply && reply.promptFeedback && reply.promptFeedback.blockReason;
  if (blocked || !c || (c.finishReason && c.finishReason !== 'STOP')) {
    console.error('Photo ' + what + ': Gemini stopped', blocked || (c && c.finishReason) || 'no answer');
    fail(blocked || /SAFETY|BLOCKLIST|PROHIBITED|SPII/.test((c && c.finishReason) || '') ? 422 : 502, blocked ? 'photo_declined' : 'photo_failed', blocked ? DECLINED : FAILED);
  }
  let result;
  try { result = geminiJson(reply); } catch (e) {
    console.error('Photo ' + what + ': Gemini reply was not JSON', JSON.stringify(c.content).slice(0, 600));
    fail(502, 'photo_failed', FAILED);
  }
  const u = reply.usageMetadata || {};
  return { result, usage: { model: reply.modelVersion || model, input_tokens: u.promptTokenCount || 0, output_tokens: (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0) } };
}

const providerOf = (body) => (body && body.provider === 'gemini' ? 'gemini' : 'claude');

async function ask(ctx, what, spec) {
  const { userId, fail, limit, env } = ctx;
  const provider = providerOf(ctx.body);
  if (provider === 'gemini' && !env.GEMINI_API_KEY) fail(503, 'photo_off', 'Gemini isn’t set up on this server yet.');
  if (provider === 'claude' && !env.ANTHROPIC_API_KEY) fail(503, 'photo_off', 'Counting from a photo isn’t set up on this server.');
  const day = new Date().toISOString().slice(0, 10);
  await limit('photo:' + userId + ':' + day, PER_USER, 86400);
  await limit('photo:all:' + day, GLOBAL, 86400);
  const started = Date.now();
  const out = await (provider === 'gemini' ? askGemini : askClaude)(ctx, what, spec);
  out.usage.provider = provider;
  out.usage.ms = Date.now() - started;
  console.log('Photo ' + what, JSON.stringify(out.usage));
  return out;
}

/* Can this server scan at all, and with which models? */
async function status(ctx) {
  const env = ctx.env;
  return { status: 200, body: { allowed: !!env.ANTHROPIC_API_KEY, claude: !!env.ANTHROPIC_API_KEY, gemini: !!env.GEMINI_API_KEY, geminiModel: String(env.GEMINI_MODEL || GEMINI_MODEL) } };
}

/* Chips on the table in front of the camera are all about as wide as each other. A box much
 * narrower than the typical one is chips further back or a stack cut off by the edge of the photo
 * (a real photo had two 30-pixel slivers of someone else's stacks next to 300-pixel stacks), and
 * counting it would add chips that are not the player's. */
function foreground(boxes) {
  if (boxes.length < 2) return boxes;
  const widths = boxes.map((b) => b.right - b.left).sort((a, b) => a - b);
  const typical = widths[Math.floor((widths.length - 1) / 2)];
  const widest = widths[widths.length - 1];
  const keep = boxes.filter((b) => b.right - b.left >= 0.45 * Math.max(typical, widest * 0.6));
  return keep.length ? keep : boxes;
}

/* body: { image, type, width, height, gameId } — where the stacks are, in pixels of the image. */
async function find(ctx) {
  const { body, fail } = ctx;
  const image = imageOf(body, fail), w = Math.round(Number(body.width)) || 0, h = Math.round(Number(body.height)) || 0;
  if (!(w > 0 && h > 0 && w <= 8000 && h <= 8000)) fail(400, 'bad_image', 'That photo couldn’t be read.');
  const gemini = providerOf(body) === 'gemini';
  const { result, usage } = await ask(ctx, 'find', gemini
    ? { system: FIND_SYSTEM_GEMINI, image, schema: FIND_SCHEMA_GEMINI, effort: 'low', text: 'Give a box for every stack of chips in this photo.' }
    : { system: FIND_SYSTEM, image, schema: FIND_SCHEMA, effort: 'low', text: 'The image is ' + w + ' pixels wide and ' + h + ' pixels high. Give a box for every stack of chips in it.' });
  const clamp = (v, max) => Math.max(0, Math.min(max, Math.round(Number(v)) || 0));
  const boxes = (result.stacks || []).map((s) => {
    if (!gemini) return s;
    const b = Array.isArray(s && s.box_2d) ? s.box_2d.map(Number) : [];
    return { top: b[0] * h / 1000, left: b[1] * w / 1000, bottom: b[2] * h / 1000, right: b[3] * w / 1000 };
  });
  const stacks = foreground(boxes.slice(0, 24).map((s) => ({ left: clamp(s.left, w), top: clamp(s.top, h), right: clamp(s.right, w), bottom: clamp(s.bottom, h) }))
    .filter((s) => s.right - s.left > 4 && s.bottom - s.top > 2)).sort((a, b) => (a.left + a.right) - (b.left + b.right));
  return { status: 200, body: { photo_ok: !!result.photo_ok, advice: String(result.advice || ''), stacks, usage } };
}

/* body: { image, type, colours: [{ id, name }], single, gameId } — the chips in each stack.
 * single: the picture was cut out around one stack. */
async function count(ctx) {
  const { body, fail } = ctx;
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
    system: COUNT_SYSTEM, image, effort: 'high',
    schema: countSchema(colours.map((c) => c.id).concat('other')),
    text: 'The chips in this game, by colour:\n' + list + '\n\n' + task,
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

module.exports = { find, count, status, MODEL, _test: { geminiSchema, geminiJson, foreground, setClient: (c) => { client = c; } } };
