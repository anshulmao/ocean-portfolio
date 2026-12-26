// These are the only models the owner requested, in order. Price limits are
// USD per million text tokens, except the separate per-request fee (USD).
export const requestedRoutes = [
  {model: 'prime-intellect/intellect-4:free', tags: ['primeintellect/mxfp8'], prompt: 0, completion: 0, reasoning: true, paid: false},
  {model: 'openai/gpt-4.1-nano', tags: ['azure'], prompt: 0.10, completion: 0.40, reasoning: false, paid: true},
  {model: 'google/gemini-2.5-flash', tags: ['google-vertex/global', 'google-ai-studio'], prompt: 0.30, completion: 2.50, reasoning: true, paid: true},
];
export const maxCompletionTokens = 256;
export const maxPromptBytes = 24000;
export const paidDailyMaximum = 30;
export const paidVisitorMaximum = 6;
const catalogUrl = 'https://openrouter.ai/api/v1/endpoints/zdr';
const freshMs = 5 * 60 * 1000;
const recentMs = 10 * 60 * 1000;

const price = value => typeof value === 'string' && value.trim() !== '' || typeof value === 'number' ? Number(value) : NaN;
const atMost = (value, maximum) => Number.isFinite(price(value)) && price(value) >= 0 && price(value) <= maximum;
const optionalAtMost = (value, maximum) => value === undefined || atMost(value, maximum);

function eligible(endpoint, route) {
  const p = endpoint.pricing;
  // The ZDR catalog also contains endpoints that can retain prompts for safety.
  // Missing or ambiguous retention metadata does not establish strict ZDR.
  return endpoint.safety_retention === false && endpoint.status === 0 && p &&
    atMost(p.prompt, route.prompt / 1e6) && atMost(p.completion, route.completion / 1e6) &&
    optionalAtMost(p.request, 0) &&
    optionalAtMost(p.input_cache_read, route.prompt / 1e6) && optionalAtMost(p.input_cache_write, route.prompt / 1e6) &&
    optionalAtMost(p.internal_reasoning, route.completion / 1e6) &&
    Array.isArray(endpoint.supported_parameters) && endpoint.max_completion_tokens >= maxCompletionTokens;
}

export function selectRoutes(entries) {
  if (!Array.isArray(entries)) throw new Error('Invalid endpoint catalog');
  const routes = [];
  for (const route of requestedRoutes) {
    const candidates = entries.filter(e => e?.model_id === route.model && typeof e.tag === 'string');
    for (const tag of route.tags) {
      // A provider slug may match descendants (service tiers, regions, etc.).
      // Any matching ZDR-listed variant must also meet the strict policy.
      const matching = candidates.filter(e => e.tag === tag || e.tag.startsWith(tag + '/'));
      if (!matching.some(e => e.tag === tag) || !matching.every(e => eligible(e, route))) continue;
      const supports = parameter => matching.every(e => e.supported_parameters.includes(parameter));
      const tokenParameter = supports('max_completion_tokens') ? 'max_completion_tokens' : supports('max_tokens') ? 'max_tokens' : null;
      if (!tokenParameter || route.reasoning && !supports('reasoning')) continue;
      const modelIds = new Set([route.model]);
      // The response may return the exact dated model variant named in the catalog.
      for (const e of matching) {
        const id = typeof e.name === 'string' ? e.name.split(' | ').at(-1) : '';
        if (/^[\w.-]+\/[\w.:-]+$/.test(id)) modelIds.add(id);
      }
      routes.push({...route, tag, tokenParameter, temperature: supports('temperature'), modelIds});
      break; // One endpoint selector per model; never delegate automatic retries.
    }
  }
  return routes;
}

// No authorization header, visitor text, experience notes, or key is sent to
// this public registry. The short-lived cache is shared only inside an isolate.
export function createRouteCatalog(fetcher = globalThis.fetch, now = Date.now) {
  let cached, refreshing;
  async function refresh() {
    const response = await fetcher(catalogUrl, {
      method: 'GET', headers: {Accept: 'application/json'}, cache: 'no-store', redirect: 'error',
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) throw new Error('Endpoint catalog unavailable');
    const data = await response.json();
    const routes = selectRoutes(data?.data);
    cached = {routes, at: now()};
    return routes;
  }
  return async function getRoutes() {
    if (cached && now() - cached.at < freshMs) return cached.routes;
    if (!refreshing) refreshing = refresh().finally(() => { refreshing = undefined; });
    try { return await refreshing; }
    catch {
      // A short outage cannot invalidate a recently checked, pinned Nano route;
      // OpenRouter still enforces ZDR, deny-collection and price filters. Never
      // use a stale candidate for a previously unavailable or unverified model.
      if (cached && now() - cached.at < recentMs) {
        const nano = cached.routes.filter(r => r.model === 'openai/gpt-4.1-nano' && r.tag === 'azure');
        if (nano.length) return nano;
      }
      throw new Error('Endpoint catalog unavailable');
    }
  };
}

export function completionBody(route, messages) {
  return {
    model: route.model, stream: true, [route.tokenParameter]: maxCompletionTokens,
    ...(route.temperature ? {temperature: 0.2} : {}),
    ...(route.reasoning ? {reasoning: {enabled: false, exclude: true}} : {}),
    stream_options: {include_usage: true},
    provider: {only: [route.tag], allow_fallbacks: false, require_parameters: true, data_collection: 'deny', zdr: true,
      max_price: {prompt: route.prompt, completion: route.completion, request: 0}},
    messages,
  };
}
