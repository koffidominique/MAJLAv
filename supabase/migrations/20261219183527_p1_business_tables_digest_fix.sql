-- Correctif P1 : pgcrypto est installé dans le schéma extensions.
-- Les fonctions d'invitation utilisent ce search_path et les anciennes lignes
-- sont complétées avec une empreinte SHA-256 qualifiée.
alter function public.p1_prepare_manager_invite() set search_path = public, pg_temp, extensions;
alter function public.accept_manager_invite(text) set search_path = public, pg_temp, extensions;
update public.manager_invites
set token_hash = coalesce(token_hash, encode(extensions.digest(invite_token, 'sha256'), 'hex'))
where token_hash is null;
