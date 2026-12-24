import assert from 'node:assert/strict';
import test from 'node:test';
import {PATCH, POST} from '../api/ask.mjs';

const request = (body, method = 'POST', headers = {}) => new Request('https://portfolio.example/api/ask', {
  method, headers: {'Content-Type': 'application/json', ...headers}, body: JSON.stringify(body),
});

const read = async response => (await response.text()).trim().split('\n').map(line => JSON.parse(line));

function setup(t, {allowed = true, upstreamError = false, longAnswer = false} = {}) {
  const calls = [];
  const keys = {OPENROUTER_API_KEY: 'test-only', FAQ_EXPERIENCE_CONTEXT: 'Example portfolio fact for a streaming test.', SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_test', SUPABASE_URL: 'https://database.example'};
  const previous = Object.fromEntries(Object.keys(keys).map(key => [key, process.env[key]]));
  Object.assign(process.env, keys);
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const body = JSON.parse(options.body);
    calls.push({url, body, method: options.method});
    if (url.includes('/rpc/')) return Response.json(allowed);
    if (url.startsWith(keys.SUPABASE_URL)) return new Response(null, {status: 204});
    assert.equal(url, 'https://openrouter.ai/api/v1/chat/completions');
    assert.equal(body.stream, true);
    assert.match(body.messages[0].content, /Example portfolio fact for a streaming test\./);
    const chunk = (content, finish_reason = null) => ({choices: [{delta: {content}, finish_reason}]});
    const lines = longAnswer ? [chunk('word '.repeat(99) + 'hun'), chunk('dred another word')] : [chunk('Read the '), upstreamError ? chunk('', 'error') : chunk('[Rae case study](/projects/rae/).'),
      {choices: [], usage: {prompt_tokens: 1400, completion_tokens: 12, cost: 0}}];
    const payload = ': processing\r\n\r\n' + lines.map(value => 'data: ' + JSON.stringify(value) + '\r\n\r\n').join('') + 'data: [DONE]\r\n\r\n';
    const bytes = new TextEncoder().encode(payload);
    return new Response(new ReadableStream({start(controller) {
      for (let i = 0; i < bytes.length; i += 13) controller.enqueue(bytes.slice(i, i + 13));
      controller.close();
    }}), {headers: {'Content-Type': 'text/event-stream'}});
  });
  return calls;
}

test('streams real deltas, logs the answer and usage, and accepts feedback for the resulting ID', async t => {
  const calls = setup(t);
  const response = await POST(request({question: 'What did Anshul do on Rae?', previous: ['What is Rae?']}));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const [first, second, complete] = await read(response);
  assert.deepEqual(first, {type: 'delta', text: 'Read the '});
  assert.equal(second.type, 'delta');
  assert.equal(complete.type, 'complete');
  assert.equal(complete.sources.length, 1);
  assert.equal(complete.sources[0].url, '/projects/rae/');
  assert.equal(calls[2].body.question, 'What did Anshul do on Rae?');
  assert.equal(calls[2].body.id, complete.id);
  assert.equal(calls[2].body.model, 'prime-intellect/intellect-4:free');
  assert.equal(calls[3].body.model, calls[2].body.model);
  assert.deepEqual(calls[3].body.provider.max_price, {prompt: 0, completion: 0, request: 0});
  assert.equal(calls[3].body.models, undefined);
  assert.deepEqual(JSON.parse(calls[3].body.messages[1].content).previousQuestions, ['What is Rae?']);
  assert.deepEqual(calls[4].body, {answer: first.text + second.text, status: 'complete', input_tokens: 1400, output_tokens: 12, cost_usd: 0});
  assert.equal((await PATCH(request({id: complete.id, feedback: 'up'}, 'PATCH'))).status, 204);
  assert.deepEqual(calls[5].body, {feedback: 'up'});
});

test('rejects invalid, oversized and cross-site submissions without starting inference', async t => {
  const calls = setup(t);
  assert.equal((await POST(request({question: '   '}))).status, 400);
  assert.equal((await POST(request({question: 'x'.repeat(601)}))).status, 400);
  assert.equal((await POST(request({question: 'What is Rae?' + 'x'.repeat(12000)}))).status, 400);
  assert.equal((await POST(request({question: 'What is Rae?'}, 'POST', {Origin: 'https://other.example'}))).status, 400);
  assert.equal((await PATCH(request({id: 'invalid', feedback: 'up'}, 'PATCH'))).status, 400);
  assert.equal(calls.length, 0);
});

test('applies the shared Supabase quota before logging or calling OpenRouter', async t => {
  const calls = setup(t, {allowed: false});
  const response = await POST(request({question: 'What is Rae?'}));
  assert.equal(response.status, 429);
  assert.equal(calls.length, 1);
  assert.match(calls[0].body.p_key, /^faq:visitor:[a-f0-9]{64}$/);
});

test('records a partial answer and failure without sending upstream error details', async t => {
  const calls = setup(t, {upstreamError: true});
  t.mock.method(console, 'error', () => {});
  const response = await POST(request({question: 'What is Rae?'}));
  const events = await read(response);
  assert.equal(events.at(-1).type, 'error');
  assert.equal(calls.at(-1).body.status, 'failed');
  assert.equal(calls.at(-1).body.answer, 'Read the ');
});

test('keeps the streamed and saved answer at 100 words across split tokens', async t => {
  const calls = setup(t, {longAnswer: true});
  const events = await read(await POST(request({question: 'Tell me about your work.'})));
  const answer = events.filter(event => event.type === 'delta').map(event => event.text).join('');
  assert.equal(answer, 'word '.repeat(99) + 'hundred');
  assert.equal(calls.at(-1).body.answer, answer);
  assert.equal(events.at(-1).type, 'complete');
  assert.match(calls[3].body.messages[0].content, /never exceed 100 words/);
});
