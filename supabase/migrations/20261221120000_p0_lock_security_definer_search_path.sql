-- P0 · Durcissement du search_path des fonctions SECURITY DEFINER.
--
-- Corrige l'ordre de search_path sur public.process_mobile_money_webhook
-- (pg_temp était placé avant extensions/pg_catalog) et verrouille pg_temp
-- en dernière position sur les 5 fonctions legacy SECURITY DEFINER issues
-- de supabase/schema.sql (docs/AUDIT_ET_EXPLOITATION.md §9).
--
-- Migration additive et intégralement idempotente : aucune migration existante
-- n'est modifiée ; chaque ALTER est protégé par to_regprocedure(...) afin de
-- tolérer les rejeux sur une base partielle.

do $$
declare
  v_item record;
begin
  for v_item in
    select *
    from (
      values
        (
          'public.process_mobile_money_webhook(text, text, text, jsonb)',
          'public, extensions, pg_catalog, pg_temp'
        ),
        (
          'public.handle_new_auth_user()',
          'public, pg_temp'
        ),
        (
          'public.can_access_support_ticket(uuid)',
          'public, pg_temp'
        ),
        (
          'public.protect_payment_intent()',
          'public, pg_temp'
        ),
        (
          'public.claim_wave_webhook_event(text, text)',
          'public, pg_temp'
        ),
        (
          'public.protect_station_security_fields()',
          'public, pg_temp'
        )
    ) as t(signature, target_search_path)
  loop
    if to_regprocedure(v_item.signature) is not null then
      execute format(
        'alter function %s set search_path = %s',
        v_item.signature,
        v_item.target_search_path
      );
    end if;
  end loop;
end
$$;
