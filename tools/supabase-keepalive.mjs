import {fileURLToPath} from 'node:url';

export async function ping({url, key, fetcher = fetch}) {
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url) || !key) throw Error('services-config.js has no Supabase project');
  const response = await fetcher(`${url}/rest/v1/rpc/portfolio_keepalive`, {
    headers: {apikey: key, Authorization: `Bearer ${key}`}, signal: AbortSignal.timeout(20000),
  });
  if (response.status !== 200) throw Error(`Supabase keepalive returned HTTP ${response.status}`);
  if (await response.json() !== true) throw Error('Supabase keepalive did not confirm a database response');
  return response.status;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const {services} = await import('../ocean-refined/services-config.js');
  try { await ping({url: services.supabaseURL, key: services.supabaseKey}); console.log('Supabase confirmed the database read.'); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
