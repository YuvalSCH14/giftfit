'use strict';
// The photo API with Claude and Gemini stubbed out: the requests it sends and how it reads the answers.
const test = require('node:test');
const assert = require('node:assert');
const Photo = require('../api/photo.js');

const IMAGE = 'A'.repeat(200);
const COLOURS = [{ id: 'c0', name: 'Black' }, { id: 'c1', name: 'Green' }, { id: 'c2', name: 'Red' }];
class Failure extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }
const ctx = (body, env) => ({
  userId: 'u1', body, env: Object.assign({ ANTHROPIC_API_KEY: 'a', GEMINI_API_KEY: 'g' }, env),
  fail: (status, code, message) => { throw new Failure(status, code, message); },
  limit: async () => {},
});
const geminiReply = (json, extra) => Object.assign({
  candidates: [{ finishReason: 'STOP', content: { parts: [{ thought: true, text: 'thinking…' }, { text: '```json\n' + JSON.stringify(json) + '\n```' }] } }],
  usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 50, thoughtsTokenCount: 200 },
  modelVersion: 'gemini-4-argon',
}, extra);

function stubFetch(answer, status) {
  const calls = [];
  global.fetch = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    return { ok: (status || 200) < 300, status: status || 200, json: async () => answer };
  };
  return calls;
}

test('Gemini schema: upper-case types, enums marked, no additionalProperties', () => {
  const s = Photo._test.geminiSchema({ type: 'object', additionalProperties: false, required: ['a'], properties: { a: { type: 'string', enum: ['x', 'y'] }, b: { type: 'array', items: { type: 'integer' } } } });
  assert.deepStrictEqual(s, {
    type: 'OBJECT', required: ['a'], propertyOrdering: ['a', 'b'],
    properties: { a: { type: 'STRING', format: 'enum', enum: ['x', 'y'] }, b: { type: 'ARRAY', items: { type: 'INTEGER' } } },
  });
});

test('find with Gemini asks for 0–1000 boxes and turns them into pixels, left to right', async () => {
  const calls = stubFetch(geminiReply({ photo_ok: true, advice: '', stacks: [{ box_2d: [300, 600, 500, 800] }, { box_2d: [250, 100, 520, 400] }] }));
  const r = await Photo.find(ctx({ provider: 'gemini', image: IMAGE, type: 'image/jpeg', width: 1000, height: 2000 }));
  assert.match(calls[0].url, /\/v1beta\/models\/gemini-4-argon:generateContent$/);
  assert.strictEqual(calls[0].init.headers['x-goog-api-key'], 'g');
  const req = calls[0].body;
  assert.strictEqual(req.contents[0].parts[0].inlineData.mimeType, 'image/jpeg');
  assert.strictEqual(req.contents[0].parts[0].inlineData.data, IMAGE);
  assert.strictEqual(req.generationConfig.responseMimeType, 'application/json');
  assert.strictEqual(req.generationConfig.thinkingConfig.thinkingLevel, 'LOW');
  assert.match(req.systemInstruction.parts[0].text, /box_2d/);
  assert.deepStrictEqual(r.body.stacks, [{ left: 100, top: 500, right: 400, bottom: 1040 }, { left: 600, top: 600, right: 800, bottom: 1000 }]);
  assert.strictEqual(r.body.usage.provider, 'gemini');
  assert.strictEqual(r.body.usage.output_tokens, 250);
});

test('GEMINI_MODEL picks the model', async () => {
  const calls = stubFetch(geminiReply({ photo_ok: true, advice: '', stacks: [] }));
  await Photo.find(ctx({ provider: 'gemini', image: IMAGE, width: 10, height: 10 }, { GEMINI_MODEL: 'gemini-4-hydrogen' }));
  assert.match(calls[0].url, /gemini-4-hydrogen:generateContent$/);
});

test('count with Gemini skips thinking parts and reads the runs', async () => {
  const calls = stubFetch(geminiReply({ photo_ok: true, advice: '', stacks: [{ runs: [{ colour: 'c0', count: 3 }, { colour: 'c1', count: 8 }], total: 11, sure: true }] }));
  const r = await Photo.count(ctx({ provider: 'gemini', image: IMAGE, colours: COLOURS, single: true }));
  assert.strictEqual(calls[0].body.generationConfig.thinkingConfig.thinkingLevel, 'HIGH');
  assert.deepStrictEqual(calls[0].body.generationConfig.responseSchema.properties.stacks.items.properties.runs.items.properties.colour.enum, ['c0', 'c1', 'c2', 'other']);
  assert.deepStrictEqual(r.body.stacks, [{ runs: [{ colour: 'c0', count: 3 }, { colour: 'c1', count: 8 }], total: 11, sure: true }]);
});

test('a Gemini safety block is reported as declined, an HTTP error as failed', async () => {
  stubFetch({ promptFeedback: { blockReason: 'SAFETY' } });
  await assert.rejects(Photo.count(ctx({ provider: 'gemini', image: IMAGE, colours: COLOURS })), { status: 422, code: 'photo_declined' });
  stubFetch({ error: { message: 'bad' } }, 400);
  await assert.rejects(Photo.count(ctx({ provider: 'gemini', image: IMAGE, colours: COLOURS })), { status: 502, code: 'photo_failed' });
  stubFetch({ error: { message: 'slow down' } }, 429);
  await assert.rejects(Photo.count(ctx({ provider: 'gemini', image: IMAGE, colours: COLOURS })), { status: 429 });
});

test('without a Gemini key, Gemini is off but Claude still works', async () => {
  await assert.rejects(Photo.find(ctx({ provider: 'gemini', image: IMAGE, width: 10, height: 10 }, { GEMINI_API_KEY: '' })), { status: 503, code: 'photo_off' });
  const s = await Photo.status(ctx({}, { GEMINI_API_KEY: '' }));
  assert.deepStrictEqual([s.body.claude, s.body.gemini], [true, false]);
});

test('Claude is still the default, with the same request as before', async () => {
  const sent = [];
  Photo._test.setClient({ beta: { messages: { create: async (req) => { sent.push(req); return { stop_reason: 'end_turn', model: 'claude-opus-5-5', usage: { input_tokens: 9, output_tokens: 4 }, content: [{ type: 'text', text: JSON.stringify({ photo_ok: true, advice: '', stacks: [{ left: 1, top: 2, right: 30, bottom: 40 }] }) }] }; } } } });
  const r = await Photo.find(ctx({ image: IMAGE, type: 'image/png', width: 100, height: 100 }));
  assert.strictEqual(sent[0].model, 'claude-opus-5-5');
  assert.strictEqual(sent[0].output_config.effort, 'low');
  assert.strictEqual(sent[0].output_config.format.type, 'json_schema');
  assert.deepStrictEqual(sent[0].messages[0].content[0], { type: 'image', source: { type: 'base64', media_type: 'image/png', data: IMAGE } });
  assert.deepStrictEqual(sent[0].fallbacks, 'default');
  assert.deepStrictEqual(r.body.stacks, [{ left: 1, top: 2, right: 30, bottom: 40 }]);
  assert.strictEqual(r.body.usage.provider, 'claude');
});

test('slivers at the edge and chips far back are left out, real stacks kept', () => {
  const box = (left, right, top = 400, bottom = 800) => ({ left, right, top, bottom });
  // The boxes Claude gave for a real photo: three stacks, then two slivers of someone else's chips at the edge.
  const real = [box(174, 508), box(454, 731), box(706, 996), box(1143, 1176, 463, 540), box(1151, 1176, 470, 592)];
  assert.deepStrictEqual(Photo._test.foreground(real), real.slice(0, 3));
  // A short stack is still a stack: only width matters.
  const short = [box(100, 400), box(450, 740, 760, 800)];
  assert.deepStrictEqual(Photo._test.foreground(short), short);
  // One box, or all of them small: nothing to compare against, keep them.
  assert.deepStrictEqual(Photo._test.foreground([box(0, 20)]), [box(0, 20)]);
});

test('a Gemini key on the free tier says billing is needed', async () => {
  stubFetch({ error: { code: 429, message: 'Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_input_token_count, limit: 0' } }, 429);
  await assert.rejects(Photo.find(ctx({ provider: 'gemini', image: IMAGE, width: 10, height: 10 })), { status: 503, code: 'gemini_billing', message: /billing/ });
});
