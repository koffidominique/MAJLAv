// Alias de compatibilité Wave : la logique multi-provider est mobile-money-webhook.
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, wave-signature',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const base = Deno.env.get('SUPABASE_URL');
  if (!base) return json({ error: 'SUPABASE_URL manquant.' }, 503);
  const headers = new Headers(request.headers);
  for (const name of ['host', 'content-length', 'connection']) headers.delete(name);
  try {
    const body = request.method === 'GET' || request.method === 'HEAD' ? undefined : await request.text();
    const response = await fetch(`${base}/functions/v1/mobile-money-webhook`, {
      method: request.method,
      headers,
      body,
      redirect: 'manual',
    });
    const responseHeaders = new Headers(response.headers);
    for (const [name, value] of Object.entries(cors)) responseHeaders.set(name, value);
    return new Response(response.body, { status: response.status, headers: responseHeaders });
  } catch {
    return json({ error: 'Alias mobile-money-webhook indisponible.' }, 502);
  }
});
