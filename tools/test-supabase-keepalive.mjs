import test from 'node:test';
import assert from 'node:assert/strict';
import {ping} from './supabase-keepalive.mjs';

const project = {url: 'https://abcdefgh.supabase.co', key: 'sb_publishable_test'};
const answers = status => ({fetcher: async () => ({status, json: async () => true})});

test('requires a successful database response', async () => {
  assert.equal(await ping({...project, ...answers(200)}), 200);
  for (const status of [401, 403, 404]) await assert.rejects(ping({...project, ...answers(status)}), new RegExp(String(status)));
  await assert.rejects(ping({...project, fetcher: async () => ({status: 200, json: async () => false})}), /did not confirm/);
});
test('a 5xx or a network failure fails the run', async () => {
  await assert.rejects(ping({...project, ...answers(503)}), /503/);
  await assert.rejects(ping({...project, fetcher: async () => { throw Error('fetch failed'); }}), /fetch failed/);
});
test('it invokes the read-only keepalive with the public key', async () => {
  let seen;
  await ping({...project, fetcher: async (url, options) => { seen = {url, options}; return {status: 200, json: async () => true}; }});
  assert.match(seen.url, /\/rest\/v1\/rpc\/portfolio_keepalive$/);
  assert.equal(seen.options.method, undefined, 'a GET');
  assert.deepEqual(seen.options.headers, {apikey: project.key});
});
test('it refuses a config that is not a Supabase project', async () => {
  await assert.rejects(ping({url: 'https://example.com', key: 'k', ...answers(200)}), /no Supabase project/);
});
