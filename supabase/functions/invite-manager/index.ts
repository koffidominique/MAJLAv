const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

function applicationUrl(): string | null {
  const value = Deno.env.get('APP_URL');
  if (!value) return null;
  try {
    const url = new URL(value);
    const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) return null;
    return value.replace(/\/$/, '');
  } catch {
    return null;
  }
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (request.method !== 'POST') return json({ error: 'Méthode non autorisée.' }, 405);
  const url = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_PUBLISHABLE_KEY') ?? Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const appUrl = applicationUrl();
  if (!url || !anonKey || !serviceKey || !appUrl) {
    return json({ error: 'Configuration Supabase ou APP_URL incomplète.' }, 503);
  }

  // Toutes les lectures/écritures métier et l'invitation Auth restent côté serveur.
  const rest = async (path: string, init: RequestInit = {}) => {
    const result = await fetch(`${url}/rest/v1${path}`, {
      ...init,
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
        ...init.headers,
      },
    });
    const text = await result.text();
    if (!result.ok) throw new Error(`Supabase ${result.status}: ${text.slice(0, 300)}`);
    return text ? JSON.parse(text) : null;
  };

  try {
    const body = await request.json();
    const email = String(body.email ?? '').trim().toLowerCase();
    const inviteToken = String(body.inviteToken ?? '');
    if (!/^\S+@\S+\.\S+$/.test(email) || !inviteToken || inviteToken.length > 120) {
      return json({ error: 'Email ou jeton invalide.' }, 400);
    }
    const inviteLink = `${appUrl}/#/invite/${encodeURIComponent(inviteToken)}`;
    const sendMagicLink = async () => {
      const otpResponse = await fetch(`${url}/auth/v1/otp?redirect_to=${encodeURIComponent(inviteLink)}`, {
        method: 'POST',
        headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, create_user: true, data: { invite_token: inviteToken } }),
      });
      if (!otpResponse.ok) throw new Error(`Supabase Auth ${otpResponse.status}`);
    };

    if (body.mode === 'request') {
      // Demande publique : le jeton, l'email et l'expiration sont vérifiés avant OTP.
      const invites = await rest(`/manager_invites?invite_token=eq.${encodeURIComponent(inviteToken)}&status=eq.pending&select=id,email,expires_at`);
      const invitation = invites?.[0];
      if (!invitation || String(invitation.email).toLowerCase() !== email) {
        return json({ error: 'Invitation introuvable ou adresse incorrecte.' }, 404);
      }
      const expiresAt = Date.parse(invitation.expires_at ?? '');
      if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
        return json({ error: 'Cette invitation a expiré.' }, 410);
      }
      await sendMagicLink();
      return json({ sent: true });
    }

    // La création par le propriétaire exige un JWT utilisateur valide.
    const authorization = request.headers.get('Authorization');
    if (!authorization) return json({ error: 'Authentification requise.' }, 401);
    const userResponse = await fetch(`${url}/auth/v1/user`, {
      headers: { apikey: anonKey, Authorization: authorization },
    });
    if (!userResponse.ok) return json({ error: 'Session invalide.' }, 401);
    const user = await userResponse.json();
    const stationId = String(body.stationId ?? '');
    const role = body.role === 'cashier' ? 'cashier' : body.role === 'manager' ? 'manager' : null;
    if (!stationId || !role) return json({ error: 'Station ou rôle invalide.' }, 400);

    const stations = await rest(`/stations?id=eq.${encodeURIComponent(stationId)}&owner_id=eq.${encodeURIComponent(user.id)}&select=id`);
    if (!stations?.length) return json({ error: 'Station introuvable ou non autorisée.' }, 403);
    const localId = String(body.localId ?? crypto.randomUUID());
    if (!/^[A-Za-z0-9_-]{1,120}$/.test(localId)) return json({ error: 'Identifiant local invalide.' }, 400);

    const existing = await rest(`/manager_invites?local_id=eq.${encodeURIComponent(localId)}&select=local_id,station_id,owner_id,email,status`);
    if (existing?.length) {
      const row = existing[0];
      if (row.owner_id !== user.id || row.station_id !== stationId || String(row.email).toLowerCase() !== email) {
        return json({ error: 'Cet identifiant local appartient à une autre invitation.' }, 409);
      }
      if (row.status !== 'pending') return json({ error: 'Cette invitation n’est plus pending.' }, 409);
    }
    const tokenOwner = await rest(`/manager_invites?invite_token=eq.${encodeURIComponent(inviteToken)}&select=local_id,owner_id,status`);
    if (tokenOwner?.some((row: any) => row.local_id !== localId || row.owner_id !== user.id || row.status !== 'pending')) {
      return json({ error: 'Ce jeton est déjà utilisé.' }, 409);
    }

    await rest('/manager_invites?on_conflict=local_id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify({
        local_id: localId,
        station_id: stationId,
        owner_id: user.id,
        email,
        role,
        permissions: body.permissions ?? {},
        status: 'pending',
        invite_token: inviteToken,
        expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      }),
    });
    await sendMagicLink();
    return json({ inviteLink });
  } catch (error) {
    console.error('invite-manager', error instanceof Error ? error.message : 'unknown');
    return json({ error: 'Impossible de créer ou envoyer l’invitation.' }, 500);
  }
});
