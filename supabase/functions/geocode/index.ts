// Wandering place search proxy (Phase 2b, ADR 0004).
//
// The app never calls the geocoding provider itself. This function:
//   1. requires a signed-in user (the platform verifies the JWT; see config.toml),
//   2. checks that user's allowance (public.geocode_allowance, using their own session),
//   3. sends only the query text and a coarse position to the provider: Geoapify when the
//      GEOAPIFY_KEY secret is set (ADR 0022), otherwise Photon (fine locally, but the public Photon
//      server refuses Supabase's shared cloud addresses),
//   4. returns results in Wandering's own format.
// Nothing is logged or stored about what was searched.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { geoapifyUrl, parseGeoapify } from '../_shared/geoapify.ts';
import {
  GeocodeInputError,
  parseGeocodeRequest,
  parsePhoton,
  photonUrl,
} from '../_shared/photon.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

// Identifies the app to the provider, as its usage policy asks. Contains nothing about the user.
const USER_AGENT = 'Wandering/0.1 (place search proxy)';
const PROVIDER_TIMEOUT_MS = 6000;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'Use POST.' });

  const authorization = req.headers.get('Authorization');
  if (!authorization) return json(401, { error: 'Sign in to search.' });

  let request;
  try {
    request = parseGeocodeRequest(await req.json());
  } catch (e) {
    return json(400, { error: e instanceof GeocodeInputError ? e.message : 'Send a JSON object.' });
  }

  // The allowance runs as the caller, so it counts against their account only.
  const supabase = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_ANON_KEY') ?? '',
    { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } },
  );
  const { data: allowed, error } = await supabase.rpc('geocode_allowance');
  if (error) return json(401, { error: 'Sign in to search.' });
  if (!allowed) return json(429, { error: 'Too many searches. Wait a minute and try again.' });

  const geoapifyKey = Deno.env.get('GEOAPIFY_KEY');
  const provider = geoapifyKey
    ? { url: geoapifyUrl(request, geoapifyKey), parse: parseGeoapify }
    : { url: photonUrl(request), parse: parsePhoton };

  // One retry: a provider sometimes refuses or stalls a single request. A bad key (401) or a used-up
  // quota (429) will not change a moment later, so those are not retried.
  let status = 0;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(provider.url, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      });
      if (res.ok) return json(200, { results: provider.parse(await res.json()) });
      status = res.status;
      await res.body?.cancel();
      if (status === 401 || status === 429) break;
    } catch {
      status = 0;
    }
  }
  // The provider's status (never the search itself, nor the URL, which holds it and the key) goes to the function log and the message, so a
  // block or rate limit can be told apart from a slow provider.
  console.error(`geocode provider failed: ${status || 'timeout'}`);
  return status
    ? json(502, { error: `Place search is unavailable right now (provider ${status}).` })
    : json(504, { error: 'Place search took too long. Try again.' });
});
