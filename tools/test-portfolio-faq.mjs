import assert from 'node:assert/strict';
import test from 'node:test';
import {createRouteCatalog, selectRoutes, maxPromptBytes} from '../lib/portfolio-faq/routes.mjs';

const free = 'prime-intellect/intellect-4:free';
const nano = 'openai/gpt-4.1-nano';
const gemini = 'google/gemini-2.5-flash';
const nanoVersion = 'openai/gpt-4.1-nano-2025-04-14';
// Synthetic fixtures: only Nano was actually listed in strict ZDR at review.
function endpoint(model_id, tag, prompt, completion, overrides = {}) {
  return {model_id, tag, name: `Provider | ${model_id === nano ? nanoVersion : model_id}`,
    status: 0, safety_retention: false, pricing: {prompt, completion}, max_completion_tokens: 4096,
    supported_parameters: ['temperature', model_id === nano ? 'max_completion_tokens' : 'max_tokens', ...(model_id === nano ? [] : ['reasoning'])], ...overrides};
}
const endpoints = [endpoint(free, 'primeintellect/mxfp8', '0', '0'), endpoint(nano, 'azure', '0.0000001', '0.0000004'),
  endpoint(gemini, 'google-vertex/global', '0.0000003', '0.0000025')];
const apiUrl = 'https://openrouter.ai/api/v1/chat/completions';
const catalogUrl = 'https://openrouter.ai/api/v1/endpoints/zdr';
const request = (body, method = 'POST', headers = {}, signal) => new Request('https://portfolio.example/api/ask', {
  method, headers: {'Content-Type': 'application/json', ...headers}, body: JSON.stringify(body), signal,
});
const read = async response => (await response.text()).trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
const callsTo = (calls, url) => calls.filter(c => c.url === url);
const models = calls => callsTo(calls, apiUrl).map(c => c.body.model);
const quota = calls => calls.filter(c => c.url.includes('/rpc/')).map(c => c.body);
const paidQuota = calls => quota(calls).filter(c => c.p_key.startsWith('faq:paid:'));
const saved = calls => calls.filter(c => c.method === 'PATCH').at(-1)?.body;
const errorMessage = 'The FAQ couldn’t generate an answer right now. Please retry.';
const chunk = (content, finish_reason = null) => ({choices: [{delta: {content}, finish_reason}]});
let scenarioId = 0;

async function setup(t, {allowed = true, catalog = endpoints, catalogStatus = 200, responses = [], longAnswer = false, empty = false, env = {}, onAttempt} = {}) {
  const calls = [];
  let attempts = 0;
  const keys = {OPENROUTER_API_KEY: 'test-only', FAQ_EXPERIENCE_CONTEXT: 'Example portfolio fact for a streaming test.',
    SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_test', SUPABASE_URL: 'https://database.example', FAQ_DAILY_LIMIT: '100',
    FAQ_VISITOR_DAILY_LIMIT: '12', FAQ_PAID_DAILY_ATTEMPT_LIMIT: '30', FAQ_PAID_VISITOR_ATTEMPT_LIMIT: '6', ...env};
  const previous = Object.fromEntries(Object.keys(keys).map(key => [key, process.env[key]]));
  Object.assign(process.env, keys);
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const errors = t.mock.method(console, 'error', () => {});
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const body = options.body ? JSON.parse(options.body) : null;
    calls.push({url, body, method: options.method, headers: options.headers});
    if (url === catalogUrl) {
      assert.equal(options.method, 'GET');
      assert.equal(body, null);
      assert.deepEqual(options.headers, {Accept: 'application/json'});
      return Response.json({data: catalog}, {status: catalogStatus});
    }
    if (url.includes('/rpc/')) return Response.json(typeof allowed === 'function' ? allowed(body.p_key) : allowed);
    if (url.startsWith(keys.SUPABASE_URL)) return new Response(null, {status: 204});
    assert.equal(url, apiUrl);
    assert.equal(body.stream, true);
    assert.equal(body.models, undefined);
    assert.equal(body.provider.allow_fallbacks, false);
    assert.equal(body.provider.require_parameters, true);
    assert.equal(body.provider.zdr, true);
    assert.equal(body.provider.data_collection, 'deny');
    assert.equal(body.provider.max_price.request, 0);
    assert.equal(body.max_tokens ?? body.max_completion_tokens, 256);
    assert.match(body.messages[0].content, /Example portfolio fact for a streaming test\./);
    const route = responses[attempts++] ?? {};
    if (onAttempt) await onAttempt({body, options, attempt: attempts});
    if (route.status) return new Response('Untrusted upstream private error body', {status: route.status, headers: route.headers});
    if (route.network) throw new Error('Untrusted private network failure');
    const actual = body.model === nano ? nanoVersion : body.model;
    const lines = route.lines ?? (empty ? [] : longAnswer ? [chunk('word '.repeat(99) + 'hun'), chunk('dred another word')] : [
      {model: actual, ...chunk('Read the ')}, chunk('[Rae case study](/projects/rae/).'),
      {model: actual, choices: [], usage: {prompt_tokens: 1400, completion_tokens: 12, cost: body.model === free ? 0 : 0.0001448}},
    ]);
    const payload = ': processing\r\n\r\n' + lines.map(value => 'data: ' + JSON.stringify(value) + '\r\n\r\n').join('') + 'data: [DONE]\r\n\r\n';
    const bytes = new TextEncoder().encode(payload);
    return new Response(new ReadableStream({start(controller) {
      for (let i = 0; i < bytes.length; i += 13) controller.enqueue(bytes.slice(i, i + 13));
      controller.close();
    }}), {headers: {'Content-Type': 'text/event-stream'}});
  });
  // Each scenario has its own real handler and isolate-local catalog cache.
  const api = await import(`../api/ask.mjs?scenario=${++scenarioId}`);
  return {calls, errors, ...api};
}

test('free success streams once, ignores reasoning, records usage and accepts feedback', async t => {
  const {calls, POST, PATCH} = await setup(t, {responses: [{lines: [
    {choices: [{delta: {reasoning: 'Internal reasoning must not reach the visitor.'}}]},
    {model: free, ...chunk('Read the ')}, chunk('[Rae case study](/projects/rae/).'),
    {choices: [], usage: {prompt_tokens: 1400, completion_tokens: 12, cost: 0}},
  ]}]});
  const response = await POST(request({question: 'What did Anshul do on Rae?', previous: ['What is Rae?']}));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const [first, second, complete] = await read(response);
  assert.deepEqual(first, {type: 'delta', text: 'Read the '});
  assert.equal(second.type, 'delta');
  assert.equal(complete.type, 'complete');
  assert.equal(complete.sources[0].url, '/projects/rae/');
  assert.deepEqual(models(calls), [free]);
  assert.equal(paidQuota(calls).length, 0);
  const logged = calls.find(c => c.url.endsWith('/portfolio_faq_questions'));
  assert.equal(logged.body.question, 'What did Anshul do on Rae?');
  assert.equal(logged.body.id, complete.id);
  assert.equal(logged.body.model, 'pending');
  const inference = callsTo(calls, apiUrl)[0].body;
  assert.deepEqual(inference.provider.only, ['primeintellect/mxfp8']);
  assert.deepEqual(inference.provider.max_price, {prompt: 0, completion: 0, request: 0});
  assert.deepEqual(inference.reasoning, {enabled: false, exclude: true});
  assert.deepEqual(JSON.parse(inference.messages[1].content).previousQuestions, ['What is Rae?']);
  assert.deepEqual(saved(calls), {model: free, answer: first.text + second.text, status: 'complete', input_tokens: 1400, output_tokens: 12, cost_usd: 0});
  assert.equal((await PATCH(request({id: complete.id, feedback: 'up'}, 'PATCH'))).status, 204);
  assert.deepEqual(saved(calls), {feedback: 'up'});
});

test('free route 404/429/503 falls back once to Nano with actual model, usage, cap and per-attempt quotas', async t => {
  for (const status of [404, 429, 503]) await t.test(String(status), async s => {
    const {calls, POST} = await setup(s, {responses: [{status, headers: {'Retry-After': '30'}}]});
    const events = await read(await POST(request({question: 'What is Rae?'})));
    assert.equal(events.at(-1).type, 'complete');
    assert.deepEqual(models(calls), [free, nano]);
    assert.equal(calls.filter(c => c.url.endsWith('/portfolio_faq_questions')).length, 1);
    const paid = paidQuota(calls);
    assert.equal(paid.length, 2);
    assert.match(paid[0].p_key, /^faq:paid:visitor:[a-f0-9]{64}$/);
    assert.equal(paid[0].p_limit, 6);
    assert.deepEqual(paid[1], {p_key: 'faq:paid:global', p_limit: 30, p_seconds: 86400});
    const body = callsTo(calls, apiUrl)[1].body;
    assert.deepEqual(body.provider.only, ['azure']);
    assert.deepEqual(body.provider.max_price, {prompt: 0.1, completion: 0.4, request: 0});
    assert.equal(body.reasoning, undefined);
    assert.equal(body.max_completion_tokens, 256);
    assert.equal(saved(calls).model, nanoVersion);
    assert.equal(saved(calls).cost_usd, 0.0001448);
  });
});

test('eligible Nano rejection advances to Gemini, one paid reservation per actual attempted model', async t => {
  const {calls, POST} = await setup(t, {responses: [{status: 404}, {status: 502}]});
  const events = await read(await POST(request({question: 'What is Rae?'})));
  assert.equal(events.at(-1).type, 'complete');
  assert.deepEqual(models(calls), [free, nano, gemini]);
  assert.equal(paidQuota(calls).length, 4);
  const fallback = callsTo(calls, apiUrl)[2].body;
  assert.deepEqual(fallback.provider.only, ['google-vertex/global']);
  assert.deepEqual(fallback.provider.max_price, {prompt: 0.3, completion: 2.5, request: 0});
  assert.deepEqual(fallback.reasoning, {enabled: false, exclude: true});
  assert.equal(saved(calls).model, gemini);
});

test('live catalog shape: absent free and Gemini or safety-retention routes are skipped before prompts', async t => {
  const {calls, POST} = await setup(t, {catalog: [endpoints[1], {...endpoints[0], safety_retention: true}, {...endpoints[2], safety_retention: true}]});
  const events = await read(await POST(request({question: 'What is Rae?'})));
  assert.equal(events.at(-1).type, 'complete');
  assert.deepEqual(models(calls), [nano]);
  assert.equal(saved(calls).model, nanoVersion);
  assert.equal(callsTo(calls, catalogUrl).length, 1);
});

test('strict catalog rejects missing retention, raised fees, cache charges, cap support, and unsafe provider descendants', () => {
  const unsafe = [
    {...endpoints[0], safety_retention: undefined},
    {...endpoints[1], pricing: {...endpoints[1].pricing, completion: '0.00000041'}},
    {...endpoints[1], pricing: {...endpoints[1].pricing, request: '0.01'}},
    {...endpoints[1], pricing: {...endpoints[1].pricing, input_cache_write: '0.0000002'}},
    {...endpoints[1], supported_parameters: ['temperature']},
    {...endpoints[1], max_completion_tokens: 128},
    {...endpoints[2], tag: 'unknown-provider'},
    {...endpoints[2], safety_retention: true},
  ];
  for (const e of unsafe) assert.deepEqual(selectRoutes([e]), []);
  assert.deepEqual(selectRoutes([endpoints[1], {...endpoints[1], tag: 'azure/priority', safety_retention: true}]), []);
  assert.deepEqual(selectRoutes(endpoints).map(r => r.model), [free, nano, gemini]);
});

test('fresh catalog is coalesced, temporary outage uses only recently verified Azure, expired or empty metadata fails closed', async () => {
  let now = 0, calls = 0, unavailable = false, current = endpoints;
  const get = createRouteCatalog(async (url, options) => {
    calls++;
    assert.equal(url, catalogUrl);
    assert.equal(options.headers.Authorization, undefined);
    return Response.json({data: current}, {status: unavailable ? 503 : 200});
  }, () => now);
  const values = await Promise.all([get(), get()]);
  assert.equal(calls, 1);
  assert.equal(values[0].length, 3);
  now = 60_000; assert.equal((await get()).length, 3); assert.equal(calls, 1);
  now = 360_000; unavailable = true; assert.deepEqual((await get()).map(r => r.model), [nano]);
  now = 610_000; await assert.rejects(get(), /catalog unavailable/i);
  unavailable = false; current = []; assert.deepEqual(await get(), []);
  now += 360_000; unavailable = true; await assert.rejects(get(), /catalog unavailable/i);
});

test('cold catalog error or malformed catalog fails closed without any inference', async t => {
  for (const options of [{catalogStatus: 503}, {catalog: null}, {catalog: []}]) await t.test(JSON.stringify(options), async s => {
    const {calls, POST} = await setup(s, options);
    const events = await read(await POST(request({question: 'What is Rae?'})));
    assert.deepEqual(events, [{type: 'error', message: errorMessage}]);
    assert.deepEqual(models(calls), []);
    assert.equal(saved(calls).model, 'none');
    assert.equal(paidQuota(calls).length, 0);
  });
});

test('rejects invalid, oversized and cross-site input before quota or inference', async t => {
  const {calls, POST, PATCH} = await setup(t);
  assert.equal((await POST(request({question: '   '}))).status, 400);
  assert.equal((await POST(request({question: 'x'.repeat(601)}))).status, 400);
  assert.equal((await POST(request({question: 'What is Rae?' + 'x'.repeat(12000)}))).status, 400);
  assert.equal((await POST(request({question: 'What is Rae?'}, 'POST', {Origin: 'https://other.example'}))).status, 400);
  assert.equal((await PATCH(request({id: 'invalid', feedback: 'up'}, 'PATCH'))).status, 400);
  assert.equal(calls.length, 0);
});

test('oversized approved context closes the request instead of truncating evidence or incurring unbounded cost', async t => {
  const {calls, POST} = await setup(t, {env: {FAQ_EXPERIENCE_CONTEXT: '🙂'.repeat(maxPromptBytes / 4)}});
  assert.equal((await POST(request({question: 'What is Rae?'}))).status, 503);
  assert.equal(calls.length, 0);
});

test('shared visitor quota before logging or the catalog', async t => {
  const {calls, POST} = await setup(t, {allowed: false});
  assert.equal((await POST(request({question: 'What is Rae?'}))).status, 429);
  assert.equal(calls.length, 1);
  assert.match(calls[0].body.p_key, /^faq:visitor:[a-f0-9]{64}$/);
});

test('paid quota exhaustion and disabled paid routing never send paid prompts', async t => {
  for (const options of [
    {allowed: key => key !== 'faq:paid:global'},
    {allowed: key => !key.startsWith('faq:paid:visitor:')},
    {env: {FAQ_PAID_DAILY_ATTEMPT_LIMIT: '0'}},
  ]) await t.test('paid budget', async s => {
    const {calls, POST} = await setup(s, {...options, responses: [{status: 429}]});
    const events = await read(await POST(request({question: 'What is Rae?'})));
    assert.equal(events.at(-1).type, 'error');
    assert.match(events.at(-1).message, /daily answer limit/);
    assert.deepEqual(models(calls), [free]);
    assert.equal(saved(calls).status, 'failed');
  });
});

test('paid attempt cap cannot be raised by configuration; can be lowered', async t => {
  for (const [env, expected] of [[{FAQ_PAID_DAILY_ATTEMPT_LIMIT: '5000', FAQ_PAID_VISITOR_ATTEMPT_LIMIT: '50'}, [6,30]],
    [{FAQ_PAID_DAILY_ATTEMPT_LIMIT: '4', FAQ_PAID_VISITOR_ATTEMPT_LIMIT: '2'}, [2,4]]]) await t.test(JSON.stringify(env), async s => {
    const {calls, POST} = await setup(s, {catalog: [endpoints[1]], env});
    assert.equal((await read(await POST(request({question: 'What is Rae?'})))).at(-1).type, 'complete');
    assert.deepEqual(paidQuota(calls).map(c => c.p_limit), expected);
  });
});

test('all rejected attempts stop; no costly same-model retries or raw upstream error text', async t => {
  const {calls, errors, POST} = await setup(t, {responses: [{status: 404}, {status: 429}, {status: 503}]});
  const events = await read(await POST(request({question: 'A private visitor question'})));
  assert.deepEqual(events, [{type: 'error', message: errorMessage}]);
  assert.deepEqual(models(calls), [free, nano, gemini]);
  assert.equal(saved(calls).model, gemini);
  assert.deepEqual(errors.mock.calls.map(c => c.arguments), [['FAQ generation failed', {category: 'upstream_unavailable', httpStatus: 503, model: gemini}]]);
});

test('auth, credits, bad requests and ambiguous network errors never trigger paid fallback', async t => {
  for (const [rejection, category] of [[{status: 401}, 'upstream_auth'], [{status: 402}, 'upstream_credits'],
    [{status: 403}, 'upstream_auth'], [{status: 400}, 'upstream_http'], [{network: true}, 'upstream_network']]) await t.test(category, async s => {
    const {calls, errors, POST} = await setup(s, {responses: [rejection]});
    assert.deepEqual(await read(await POST(request({question: 'A private visitor question'}))), [{type: 'error', message: errorMessage}]);
    assert.deepEqual(models(calls), [free]);
    assert.equal(paidQuota(calls).length, 0);
    assert.equal(errors.mock.calls.at(-1).arguments[1].category, category);
  });
});

test('explicit pre-generation stream rejection may fall back, but never after answer, reasoning, usage, or filtering', async t => {
  for (const {lines, expected, category} of [
    {lines: [{error: {code: 429, message: 'Private upstream detail'}}], expected: [free, nano]},
    {lines: [chunk('Read the '), {error: {code: 503, message: 'Private upstream detail'}}], expected: [free], category: 'upstream_stream_error'},
    {lines: [{choices: [{delta: {reasoning: 'Already started'}}]}, {error: {code: 503}}], expected: [free], category: 'upstream_stream_error'},
    {lines: [{usage: {prompt_tokens: 12}}, {error: {code: 503}}], expected: [free], category: 'upstream_stream_error'},
    {lines: [{error: {code: 429}, choices: [{finish_reason: 'content_filter'}]}], expected: [free], category: 'upstream_filtered'},
  ]) await t.test(category ?? 'early rejection', async s => {
    const {calls, errors, POST} = await setup(s, {responses: [{lines}]});
    const events = await read(await POST(request({question: 'What is Rae?'})));
    assert.deepEqual(models(calls), expected);
    assert.equal(events.at(-1).type, category ? 'error' : 'complete');
    if (category) assert.equal(errors.mock.calls.at(-1).arguments[1].category, category);
    if (lines[0].choices?.[0]?.delta?.content) assert.equal(saved(calls).answer, 'Read the ');
  });
});

test('cancellation prevents fallback and records cancelled status', async t => {
  const stop = new AbortController();
  const {calls, POST} = await setup(t, {onAttempt: ({options}) => { stop.abort(); options.signal.throwIfAborted(); }});
  await read(await POST(request({question: 'What is Rae?'}, 'POST', {}, stop.signal)));
  assert.deepEqual(models(calls), [free]);
  assert.equal(paidQuota(calls).length, 0);
  assert.equal(saved(calls).status, 'cancelled');
});

test('100 word cap, empty stream and unexpected model are handled without extra attempts', async t => {
  await t.test('word cap', async s => {
    const {calls, POST} = await setup(s, {longAnswer: true});
    const events = await read(await POST(request({question: 'Tell me about your work.'})));
    const answer = events.filter(event => event.type === 'delta').map(event => event.text).join('');
    assert.equal(answer, 'word '.repeat(99) + 'hundred');
    assert.equal(saved(calls).answer, answer);
    assert.equal(events.at(-1).type, 'complete');
    assert.match(callsTo(calls, apiUrl)[0].body.messages[0].content, /never exceed 100 words/);
  });
  await t.test('empty', async s => {
    const {calls, errors, POST} = await setup(s, {empty: true});
    assert.deepEqual(await read(await POST(request({question: 'What is Rae?'}))), [{type: 'error', message: errorMessage}]);
    assert.deepEqual(models(calls), [free]);
    assert.equal(saved(calls).answer, null);
    assert.equal(errors.mock.calls.at(-1).arguments[1].category, 'upstream_empty_stream');
  });
  await t.test('wrong model', async s => {
    const {calls, POST} = await setup(s, {responses: [{lines: [{model: 'unauthorized/model', ...chunk('text')}]}]});
    assert.deepEqual(await read(await POST(request({question: 'What is Rae?'}))), [{type: 'error', message: errorMessage}]);
    assert.deepEqual(models(calls), [free]);
    assert.equal(saved(calls).answer, null);
  });
});
