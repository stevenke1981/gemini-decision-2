import test from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../src/core.js';
import { failure } from '../src/errors.js';
import { decode, endpoint, model } from '../src/google.js';
import { validate } from '../src/schema.js';
import ticket from '../examples/support.json' with { type: 'json' };
import ui from '../examples/locate.json' with { type: 'json' };

const env = { GEMINI_API_KEY: 'mock-primary', GOOGLE_API_KEY: 'mock-secondary' };
const mock = data => ({ env, send: async () => Response.json(data) });
const response = () => ({
  answers: {
    paid: { type: 'noul', noul: 1, confidence: 1 },
    queue: { type: 'choice', choice: 'delivery', confidence: 0.9,
      probabilities: { billing: 0.1, delivery: 0.9, other: 0 } },
    impact: { type: 'score', score: 1.12, confidence: 0.73,
      probabilities: { 0: 0.03, 1: 0.83, 2: 0.15 }, legend: { ...ticket.questions.impact.criteria } },
  },
  usage: { total_input_tokens: 30, total_output_tokens: 0, extra: 'ignored' },
});

test('one live request by default, Google contract and key precedence', async () => {
  let calls = 0;
  const data = await run('decide', ticket, { env, send: async (url, init) => {
    calls++;
    assert.equal(url, endpoint);
    assert.equal(init.method, 'POST');
    assert.equal(init.redirect, 'error');
    assert.equal(init.headers['x-goog-api-key'], env.GEMINI_API_KEY);
    assert.deepEqual(JSON.parse(init.body), { model, ...ticket });
    return Response.json(response());
  } });
  assert.equal(calls, 1);
  assert.equal(data.source, 'google');
  assert.deepEqual(data.answers, response().answers);
  assert.deepEqual(data.usage, { total_input_tokens: 30, total_output_tokens: 0 });
});

test('preview, doctor and help are offline and never expose the key', async () => {
  const deps = { env, send: () => assert.fail('unexpected network') };
  const data = await run('decide', { ...ticket, live: false }, deps);
  assert.deepEqual(data.request, { model, ...ticket });
  assert.equal((await run('doctor', {}, deps)).liveTested, false);
  assert.equal((await run('doctor', {}, { env: {} })).keySource, null);
  assert.equal((await run('help', {}, deps)).tools.length, 9);
  assert(!JSON.stringify(await run('doctor', {}, deps)).includes('mock-'));
  await assert.rejects(run('decide', ticket, { env: {} }), { code: 'NO_KEY' });
});

test('input boundary sizes, unknown fields and media', () => {
  const many = n => Object.fromEntries(Array.from({ length: n }, (_, i) => ['q' + i, ticket.questions.paid]));
  const levels = n => ({ input: 'a', instructions: 'b', criteria: Array(n).fill('desc') });
  validate('decide', { input: 'x', questions: many(1000) });
  validate('score', levels(255));
  for (const [name, args] of [
    ['score', levels(256)], ['score', levels(1)], ['score', { ...levels(2), live: 'false' }],
    ['decide', { input: 'x', questions: many(1001) }], ['decide', { ...ticket, questions: {} }],
    ['decide', { ...ticket, model: 'other' }], ['decide', { ...ticket, input: '  ' }],
    ['choice', { ...levels(2), criteria: { ' a': '1', b: '2' } }],
    ['noul', { ...levels(2), criteria: { yes: 'wrong' } }],
    ['decide', { ...ticket, input: [{ type: 'image', data: '12345', mime_type: 'image/png' }] }],
    ['decide', { ...ticket, input: [{ type: 'document', uri: 'file:///secret' }] }],
    ['locate', { ...ui, candidates: { a: '1', b: '2' }, path: 'test' }],
  ]) assert.throws(() => validate(name, args), { code: 'INVALID_INPUT' });
});

test('reject partial, malformed, blocked or unrecognized answers', () => {
  for (const change of [
    a => delete a.paid, a => a.paid.noul = -0.01, a => a.queue.choice = 'fake',
    a => a.queue.choice = 'billing', a => a.queue.confidence = 2,
    a => delete a.queue.probabilities.billing, a => a.impact.score = 3,
    a => a.impact.legend[0] = 'wrong', a => a.impact.probabilities[0] = 0.9,
    a => a.paid.noul = 0.5, a => a.impact.score = 0,
  ]) {
    const data = response();
    change(data.answers);
    assert.throws(() => decode(data, ticket.questions), { code: 'BAD_RESPONSE' });
  }
  assert.throws(() => decode({ prompt_feedback: { block_reason: 'test' } }, ticket.questions), { code: 'BLOCKED' });
});

for (const [code, status] of Object.entries({ AUTH: 401, PERMISSION: 403, QUOTA: 429, HTTP: 500,
  BAD_REQUEST: 400, UNAVAILABLE: 404, TIMEOUT: 0, NETWORK: -1, BAD_RESPONSE: 200 })) {
  test('no retries or secret echoes on ' + code, async () => {
    let calls = 0;
    await assert.rejects(run('decide', ticket, { env, send: async () => {
      calls++;
      if (status <= 0) throw new DOMException(env.GEMINI_API_KEY, status ? 'NetworkError' : 'TimeoutError');
      return new Response(env.GEMINI_API_KEY, { status });
    } }), err => err.code === code && !JSON.stringify(failure(err)).includes('mock-'));
    assert.equal(calls, 1);
  });
}

test('locate always calls provider, then abstains on weak, absent or duplicated candidates', async () => {
  const candidates = { a: 'Save', b: 'Cancel' };
  const pick = (choice, probabilities, labels = candidates) => run('locate', {
    target: 'Save', candidates: labels,
  }, mock({ answers: { pick: { type: 'choice', probabilities, choice, confidence: probabilities[choice] } } }));
  const good = { a: 0.9, b: 0.1, none: 0 };
  assert.equal((await pick('a', good)).selected, 'a');
  assert.equal((await pick('a', good, { a: 'Save', b: 'SAVE' })).selected, null);
  assert.equal((await pick('a', { a: 0.51, b: 0.49, none: 0 })).status, 'ambiguous');
  assert.equal((await pick('none', { a: 0, b: 0.1, none: 0.9 })).status, 'no_match');
  await assert.rejects(run('locate', { ...ui, candidates: { a: 'Save', none: 'Cancel' } }, { env: {} }),
    { code: 'INVALID_INPUT' });
});
