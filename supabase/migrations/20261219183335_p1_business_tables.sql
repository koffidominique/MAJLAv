-- LavePro CI · P1 — tables métier complémentaires, sans duplication.
-- Exécuter après les migrations historiques P1/P2 et P0.
--
-- Les tables historiques restent canoniques pour le frontend existant :
--   cash_sessions      -> vue cash_closures
--   payroll_entries    -> vue washer_payouts
--   manager_invites    -> vue manager_invitations
--   fleet_accounts     -> vue fleet_companies
--   audit_entries      -> vue audit_logs
--   payment_intents    -> vue payment_transactions
--   stations.pricing   -> vue service_formulas
-- expenses et fleet_invoices sont enrichies sur place. Seules notifications et
-- push_subscriptions sont de nouvelles tables physiques. Les vues sont en
-- lecture seule ; les écritures utilisent les tables et RPC existants.

-- ---------------------------------------------------------------------------
-- Helpers locales à cette migration
-- ---------------------------------------------------------------------------

create or replace function public.p1_business_touch_updated_at()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Additionne les valeurs numériques d'un objet JSON sans faire échouer la
-- lecture d'une ancienne donnée non numérique.
create or replace function public.p1_json_amounts_sum(p_amounts jsonb)
returns integer language plpgsql immutable set search_path = public, pg_temp as $$
declare
  v_value jsonb;
  v_text text;
  v_total integer := 0;
begin
  if p_amounts is null or jsonb_typeof(p_amounts) <> 'object' then
    return 0;
  end if;
  for v_value in select value from jsonb_each(p_amounts) loop
    v_text := v_value #>> '{}';
    if v_text ~ '^-?[0-9]+$' then
      v_total := v_total + v_text::integer;
    end if;
  end loop;
  return v_total;
end;
$$;

-- ---------------------------------------------------------------------------
-- Dépenses : justificatif et auteur, sur la table existante
-- ---------------------------------------------------------------------------

alter table public.expenses add column if not exists receipt_url text;
alter table public.expenses add column if not exists author_id uuid references public.profiles(id) on delete set null;
create index if not exists idx_expenses_station_category on public.expenses(station_id, category);

create or replace function public.p1_prepare_expense_author()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is not null and not public.is_super_admin() then
    if tg_op = 'INSERT' then
      if new.author_id is not null and new.author_id <> auth.uid() then
        raise exception 'L’auteur d’une dépense doit être l’utilisateur connecté.';
      end if;
      new.author_id := coalesce(new.author_id, auth.uid());
    elsif tg_op = 'UPDATE' and new.author_id is distinct from old.author_id then
      raise exception 'L’auteur d’une dépense est immuable.';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_p1_expense_author on public.expenses;
create trigger trg_p1_expense_author before insert or update on public.expenses
  for each row execute function public.p1_prepare_expense_author();

-- ---------------------------------------------------------------------------
-- Clôtures Z : enrichir cash_sessions, sans créer une seconde caisse
-- ---------------------------------------------------------------------------

alter table public.cash_sessions add column if not exists theoretical_by_method jsonb not null default '{}'::jsonb;
alter table public.cash_sessions add column if not exists expected_by_method jsonb not null default '{}'::jsonb;
alter table public.cash_sessions add column if not exists theoretical_total integer not null default 0;
alter table public.cash_sessions add column if not exists expected_total integer not null default 0;
alter table public.cash_sessions add column if not exists counted_total integer not null default 0;
alter table public.cash_sessions add column if not exists difference integer not null default 0;
alter table public.cash_sessions add column if not exists locked boolean not null default false;
alter table public.cash_sessions add column if not exists locked_by uuid references public.profiles(id) on delete set null;
alter table public.cash_sessions add column if not exists locked_at timestamptz;
alter table public.cash_sessions add column if not exists closure_date date;
update public.cash_sessions
set closure_date = coalesce(closure_date, coalesce(closed_at, opened_at)::date),
    locked = (status = 'closed' or locked),
    locked_at = coalesce(locked_at, case when status = 'closed' then closed_at end);
alter table public.cash_sessions alter column closure_date set default current_date;
alter table public.cash_sessions alter column closure_date set not null;
alter table public.cash_sessions drop constraint if exists cash_sessions_theoretical_total_check;
alter table public.cash_sessions add constraint cash_sessions_theoretical_total_check check (theoretical_total >= 0);
alter table public.cash_sessions drop constraint if exists cash_sessions_expected_total_check;
alter table public.cash_sessions add constraint cash_sessions_expected_total_check check (expected_total >= 0);
alter table public.cash_sessions drop constraint if exists cash_sessions_counted_total_check;
alter table public.cash_sessions add constraint cash_sessions_counted_total_check check (counted_total >= 0);

create or replace function public.p1_cash_closure_guard()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'UPDATE' and (old.status = 'closed' or old.locked) then
    raise exception 'Une clôture Z verrouillée est immuable.';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_protect_closed_cash on public.cash_sessions;
drop trigger if exists trg_p1_cash_closure_guard on public.cash_sessions;
create trigger trg_p1_cash_closure_guard before update on public.cash_sessions
  for each row execute function public.p1_cash_closure_guard();

create or replace function public.p1_prepare_cash_closure()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_theoretical jsonb;
  v_expected jsonb;
begin
  -- Le théorique est recalculé depuis les tickets payés de la session. Le fond
  -- de caisse est ajouté uniquement au moyen espèces pour l'attendu.
  select coalesce(jsonb_object_agg(payment_method, total), '{}'::jsonb)
  into v_theoretical
  from (
    select payment_method, sum(price)::integer as total
    from public.wash_tickets
    where station_id = new.station_id
      and paid
      and status <> 'cancelled'
      and created_at >= new.opened_at
      and created_at <= coalesce(new.closed_at, now())
    group by payment_method
  ) amounts;

  v_theoretical := jsonb_build_object(
    'cash', coalesce((v_theoretical->>'cash')::integer, 0),
    'wave', coalesce((v_theoretical->>'wave')::integer, 0),
    'orange_money', coalesce((v_theoretical->>'orange_money')::integer, 0),
    'mtn_momo', coalesce((v_theoretical->>'mtn_momo')::integer, 0),
    'moov_money', coalesce((v_theoretical->>'moov_money')::integer, 0)
  );
  v_expected := jsonb_set(
    v_theoretical, '{cash}',
    to_jsonb(coalesce((v_theoretical->>'cash')::integer, 0) + new.opening_float), true
  );

  new.theoretical_by_method := v_theoretical;
  new.expected_by_method := v_expected;
  new.theoretical_total := public.p1_json_amounts_sum(v_theoretical);
  new.expected_total := public.p1_json_amounts_sum(v_expected);
  new.counted_total := public.p1_json_amounts_sum(new.actual_by_method);
  new.difference := new.counted_total - new.expected_total;

  if new.status = 'closed' then
    new.closed_at := coalesce(new.closed_at, now());
    new.locked := true;
    new.locked_at := coalesce(new.locked_at, new.closed_at);
    new.locked_by := coalesce(new.locked_by, auth.uid());
  else
    new.locked := false;
    new.locked_at := null;
    new.locked_by := null;
  end if;
  new.closure_date := coalesce(new.closure_date, new.closed_at::date, current_date);
  return new;
end;
$$;
drop trigger if exists trg_p1_prepare_cash_closure on public.cash_sessions;
create trigger trg_p1_prepare_cash_closure before insert or update on public.cash_sessions
  for each row execute function public.p1_prepare_cash_closure();

-- ---------------------------------------------------------------------------
-- Versements de laveurs : payroll_entries conserve commissions et avances
-- ---------------------------------------------------------------------------

alter table public.payroll_entries drop constraint if exists payroll_entries_period_check;
alter table public.payroll_entries add constraint payroll_entries_period_check
  check (period_end >= period_start);

create or replace function public.p1_payroll_payout_guard()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'UPDATE' and old.status = 'paid' then
    raise exception 'Un versement de laveur déjà soldé est immuable.';
  end if;
  if new.status = 'paid' then
    if new.payment_method is null then
      raise exception 'Un moyen de paiement est requis pour un versement soldé.';
    end if;
    new.paid_at := coalesce(new.paid_at, now());
  else
    new.paid_at := null;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_p1_payroll_payout_guard on public.payroll_entries;
create trigger trg_p1_payroll_payout_guard before insert or update on public.payroll_entries
  for each row execute function public.p1_payroll_payout_guard();

-- ---------------------------------------------------------------------------
-- Invitations : expiration, empreinte et acceptation atomique
-- ---------------------------------------------------------------------------
-- invite_token est conservé pour les liens et la file offline historiques.
-- token_hash permet la vérification par empreinte ; les nouveaux RPC refusent
-- tout jeton expiré. Aucun renommage de table n'est nécessaire.

alter table public.manager_invites add column if not exists expires_at timestamptz;
alter table public.manager_invites add column if not exists token_hash text;
alter table public.manager_invites add column if not exists accepted_at timestamptz;
alter table public.manager_invites add column if not exists accepted_by uuid references public.profiles(id) on delete set null;
update public.manager_invites
set expires_at = coalesce(expires_at, created_at + interval '7 days'),
    token_hash = coalesce(token_hash, encode(extensions.digest(invite_token, 'sha256'), 'hex')),
    accepted_at = coalesce(accepted_at, case when status = 'accepted' then updated_at end);
alter table public.manager_invites alter column expires_at set default (now() + interval '7 days');
alter table public.manager_invites alter column expires_at set not null;
create unique index if not exists idx_manager_invites_token_hash
  on public.manager_invites(token_hash) where token_hash is not null;

create or replace function public.p1_prepare_manager_invite()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.token_hash is null and new.invite_token is not null then
    new.token_hash := encode(extensions.digest(new.invite_token, 'sha256'), 'hex');
  end if;
  new.expires_at := coalesce(new.expires_at, now() + interval '7 days');
  if tg_op = 'UPDATE' then
    if old.status = 'accepted' then
      raise exception 'Une invitation acceptée est immuable.';
    end if;
    if auth.uid() is not null and not public.is_super_admin()
      and (new.invite_token is distinct from old.invite_token
        or new.token_hash is distinct from old.token_hash
        or new.station_id is distinct from old.station_id
        or new.owner_id is distinct from old.owner_id
        or new.created_at is distinct from old.created_at) then
      raise exception 'Les champs sécurisés d’une invitation sont immuables.';
    end if;
  end if;
  if new.status = 'accepted' then
    new.accepted_at := coalesce(new.accepted_at, now());
    new.accepted_by := coalesce(new.accepted_by, auth.uid());
  else
    new.accepted_at := null;
    new.accepted_by := null;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_p1_manager_invite on public.manager_invites;
create trigger trg_p1_manager_invite before insert or update on public.manager_invites
  for each row execute function public.p1_prepare_manager_invite();

create or replace function public.accept_manager_invite(p_token text)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare
  invitation public.manager_invites%rowtype;
  recipient_email text;
begin
  if auth.uid() is null then
    raise exception 'Connexion requise.' using errcode = '42501';
  end if;
  if p_token is null or trim(p_token) = '' then
    raise exception 'Jeton requis.';
  end if;

  select * into invitation
  from public.manager_invites
  where status = 'pending'
    and (invite_token = p_token
      or token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex'))
  order by created_at desc
  limit 1
  for update;
  if not found then
    raise exception 'Invitation invalide ou déjà utilisée.';
  end if;
  if invitation.expires_at <= now() then
    raise exception 'Cette invitation a expiré.';
  end if;

  select email into recipient_email from public.profiles where id = auth.uid();
  if recipient_email is null or lower(recipient_email) <> lower(invitation.email) then
    raise exception 'Cette invitation est réservée à une autre adresse email.';
  end if;

  perform set_config('lavepro.accept_invite', 'on', true);
  update public.profiles
  set role = invitation.role, owner_id = invitation.owner_id,
      permissions = invitation.permissions, status = 'active', onboarding_completed = true
  where id = auth.uid();
  perform set_config('lavepro.accept_invite', 'off', true);

  update public.manager_invites
  set status = 'accepted', accepted_at = now(), accepted_by = auth.uid(), updated_at = now()
  where id = invitation.id;
  return true;
end;
$$;
revoke all on function public.accept_manager_invite(text) from public, anon;
grant execute on function public.accept_manager_invite(text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Flottes VTC : fleet_accounts reste la table des entreprises
-- ---------------------------------------------------------------------------

create or replace function public.p1_validate_fleet_invoice()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if not exists (
    select 1 from public.fleet_accounts fa
    where fa.id = new.fleet_account_id and fa.station_id = new.station_id
  ) then
    raise exception 'L’entreprise et la station de la facture doivent correspondre.';
  end if;
  if new.period_end < new.period_start then
    raise exception 'La période de la facture est invalide.';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_p1_fleet_invoice on public.fleet_invoices;
create trigger trg_p1_fleet_invoice before insert or update on public.fleet_invoices
  for each row execute function public.p1_validate_fleet_invoice();
create index if not exists idx_fleet_invoices_company_period
  on public.fleet_invoices(fleet_account_id, period_start);

-- ---------------------------------------------------------------------------
-- Audit append-only : audit_entries reste la source unique
-- ---------------------------------------------------------------------------

alter table public.audit_entries add column if not exists entity_type text;
alter table public.audit_entries add column if not exists entity_id text;
alter table public.audit_entries add column if not exists metadata jsonb not null default '{}'::jsonb;
update public.audit_entries
set entity_type = coalesce(entity_type, case when ticket_id is not null then 'wash_ticket' else 'station' end),
    entity_id = coalesce(entity_id, coalesce(ticket_id::text, station_id::text, id::text));

-- Conserver l'historique même si une station est supprimée.
alter table public.audit_entries drop constraint if exists audit_entries_station_id_fkey;
alter table public.audit_entries alter column station_id drop not null;
alter table public.audit_entries add constraint audit_entries_station_id_fkey
  foreign key (station_id) references public.stations(id) on delete set null;

-- Autoriser les actions de plan/paiement en plus des actions historiques.
alter table public.audit_entries drop constraint if exists audit_entries_action_check;
alter table public.audit_entries add constraint audit_entries_action_check check (
  action = any(array[
    'ticket_created', 'ticket_cancelled', 'ticket_status_changed', 'ticket_paid',
    'ticket_price_changed', 'ticket_discount', 'pricing_changed',
    'fleet_invoice_issued', 'fleet_invoice_paid', 'plan_changed',
    'subscription_approved', 'subscription_rejected', 'payment_verified', 'payment_failed'
  ]::text[])
);

create or replace function public.p1_prepare_audit_entry()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if new.entity_type is null then
    new.entity_type := case when new.ticket_id is not null then 'wash_ticket' else 'station' end;
  end if;
  new.entity_id := coalesce(new.entity_id, new.ticket_id::text, new.station_id::text, new.id::text);
  new.metadata := coalesce(new.metadata, '{}'::jsonb);
  return new;
end;
$$;
drop trigger if exists trg_p1_prepare_audit on public.audit_entries;
create trigger trg_p1_prepare_audit before insert on public.audit_entries
  for each row execute function public.p1_prepare_audit_entry();

create or replace function public.p1_audit_immutable()
returns trigger language plpgsql as $$
begin
  -- ON DELETE SET NULL sur stations est une transition technique de
  -- référentialité, pas une réécriture du contenu de l'audit.
  if tg_op = 'UPDATE'
    and old.station_id is not null and new.station_id is null
    and (to_jsonb(new) - 'station_id') = (to_jsonb(old) - 'station_id') then
    return new;
  end if;
  raise exception 'Le journal d’audit est immuable.';
  return null;
end;
$$;
drop trigger if exists trg_p2_touch on public.audit_entries;
drop trigger if exists trg_audit_entries_immutable on public.audit_entries;
drop trigger if exists trg_p1_audit_immutable on public.audit_entries;
create trigger trg_p1_audit_immutable before update or delete on public.audit_entries
  for each row execute function public.p1_audit_immutable();

-- Seuls la lecture et l'ajout sont possibles pour les rôles API.
drop policy if exists "audit_entries_update_owner" on public.audit_entries;
drop policy if exists "audit_entries_delete_owner" on public.audit_entries;
drop policy if exists "audit_entries_select_owner_webmaster" on public.audit_entries;
create policy "audit_entries_select_owner_webmaster" on public.audit_entries for select using (
  public.is_super_admin() or public.is_station_owner(station_id)
  or (station_id is null and actor_id = auth.uid())
);
drop policy if exists "audit_entries_insert_station_actor" on public.audit_entries;
create policy "audit_entries_insert_station_actor" on public.audit_entries for insert with check (
  public.can_access_station(station_id) and actor_id = auth.uid()
);
revoke update, delete on public.audit_entries from authenticated;
grant select, insert on public.audit_entries to authenticated;
grant all on public.audit_entries to service_role;

-- ---------------------------------------------------------------------------
-- Paiements Mobile Money : payment_intents + wave_webhook_events
-- ---------------------------------------------------------------------------

alter table public.payment_intents add column if not exists provider text not null default 'wave';
alter table public.payment_intents add column if not exists payment_method text;
alter table public.payment_intents add column if not exists webhook_payload jsonb not null default '{}'::jsonb;
alter table public.payment_intents add column if not exists verified_at timestamptz;
alter table public.payment_intents add column if not exists ticket_id uuid references public.wash_tickets(id) on delete set null;
alter table public.payment_intents add column if not exists subscription_request_id uuid references public.subscription_requests(id) on delete set null;
update public.payment_intents
set verified_at = coalesce(verified_at, case when status = 'succeeded' then updated_at end),
    payment_method = coalesce(payment_method, 'wave');
alter table public.payment_intents alter column payment_method set default 'wave';
alter table public.payment_intents drop constraint if exists payment_intents_provider_check;
alter table public.payment_intents add constraint payment_intents_provider_check
  check (provider = any(array['wave', 'orange_money', 'mtn_momo', 'moov_money']::text[]));
alter table public.payment_intents drop constraint if exists payment_intents_payment_method_check;
alter table public.payment_intents add constraint payment_intents_payment_method_check
  check (payment_method = any(array['cash', 'wave', 'orange_money', 'mtn_momo', 'moov_money']::text[]));
create unique index if not exists idx_payment_intents_transaction_id
  on public.payment_intents(transaction_id) where transaction_id is not null;

create or replace function public.p1_prepare_payment_transaction()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'UPDATE' and old.status = 'succeeded' and new.status is distinct from old.status then
    raise exception 'Un paiement déjà vérifié ne peut pas changer de statut.';
  end if;
  new.provider := coalesce(new.provider, 'wave');
  new.payment_method := coalesce(new.payment_method, 'wave');
  new.webhook_payload := coalesce(new.webhook_payload, '{}'::jsonb);
  if new.status = 'succeeded' then
    new.verified_at := coalesce(new.verified_at, now());
  elsif tg_op = 'INSERT' then
    new.verified_at := null;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_p1_prepare_payment on public.payment_intents;
create trigger trg_p1_prepare_payment before insert or update on public.payment_intents
  for each row execute function public.p1_prepare_payment_transaction();

-- ---------------------------------------------------------------------------
-- Centre de notifications (nouvelle table physique)
-- ---------------------------------------------------------------------------

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  station_id uuid references public.stations(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  title text not null,
  body text not null,
  kind text not null default 'info',
  data jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  constraint notifications_recipient_check check (station_id is not null or user_id is not null)
);
create index if not exists idx_notifications_user_created on public.notifications(user_id, created_at desc);
create index if not exists idx_notifications_station_created on public.notifications(station_id, created_at desc);
create index if not exists idx_notifications_unread on public.notifications(user_id, created_at desc) where read_at is null;

create or replace function public.p1_protect_notification_content()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if new.station_id is distinct from old.station_id or new.user_id is distinct from old.user_id
    or new.title is distinct from old.title or new.body is distinct from old.body
    or new.kind is distinct from old.kind or new.data is distinct from old.data
    or new.created_at is distinct from old.created_at then
    raise exception 'Seul le statut de lecture d’une notification peut être modifié.';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_p1_notification_content on public.notifications;
create trigger trg_p1_notification_content before update on public.notifications
  for each row execute function public.p1_protect_notification_content();

alter table public.notifications enable row level security;
drop policy if exists "notifications_select_recipient_station" on public.notifications;
create policy "notifications_select_recipient_station" on public.notifications for select using (
  public.is_super_admin() or user_id = auth.uid()
  or (station_id is not null and public.can_access_station(station_id))
);
drop policy if exists "notifications_insert_station" on public.notifications;
create policy "notifications_insert_station" on public.notifications for insert with check (
  public.is_super_admin() or (
    station_id is not null and public.can_access_station(station_id)
    and (user_id is null or user_id = auth.uid())
  )
);
drop policy if exists "notifications_update_recipient" on public.notifications;
create policy "notifications_update_recipient" on public.notifications for update using (
  user_id = auth.uid() or public.is_super_admin()
) with check (user_id = auth.uid() or public.is_super_admin());
drop policy if exists "notifications_delete_recipient" on public.notifications;
create policy "notifications_delete_recipient" on public.notifications for delete using (
  user_id = auth.uid() or public.is_station_owner(station_id) or public.is_super_admin()
);
revoke all on public.notifications from anon;
grant select, insert, update, delete on public.notifications to authenticated;
grant all on public.notifications to service_role;

-- ---------------------------------------------------------------------------
-- Abonnements Web Push PWA (nouvelle table physique)
-- ---------------------------------------------------------------------------

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  station_id uuid references public.stations(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  last_used_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_push_subscriptions_user on public.push_subscriptions(user_id, created_at desc);
drop trigger if exists trg_p1_push_touch on public.push_subscriptions;
create trigger trg_p1_push_touch before update on public.push_subscriptions
  for each row execute function public.p1_business_touch_updated_at();

alter table public.push_subscriptions enable row level security;
drop policy if exists "push_subscriptions_owner_all" on public.push_subscriptions;
create policy "push_subscriptions_owner_all" on public.push_subscriptions for all using (
  user_id = auth.uid()
) with check (
  user_id = auth.uid()
  and (station_id is null or public.can_access_station(station_id))
);
revoke all on public.push_subscriptions from anon;
grant select, insert, update, delete on public.push_subscriptions to authenticated;
grant all on public.push_subscriptions to service_role;

-- ---------------------------------------------------------------------------
-- Vues de compatibilité P1 : aucune copie des lignes sources
-- ---------------------------------------------------------------------------

-- Formules normalisées à partir du catalogue JSON existant de la station.
drop view if exists public.service_formulas;
create view public.service_formulas with (security_invoker = true) as
select
  s.id as station_id,
  f.value->>'formulaId' as formula_id,
  f.value->>'formulaId' as code,
  f.value->>'name' as name,
  coalesce(f.value->>'description', '') as description,
  v.vehicle_type,
  coalesce(
    (f.value->'vehiclePrices'->>v.vehicle_type)::integer,
    (f.value->>'basePrice')::integer,
    0
  ) as price,
  coalesce((f.value->>'basePrice')::integer, 0) as base_price,
  coalesce((f.value->>'estimatedMinutes')::integer, 30) as estimated_minutes,
  coalesce((f.value->>'enabled')::boolean, true) as is_active,
  s.created_at,
  s.updated_at
from public.stations s
cross join lateral jsonb_array_elements(coalesce(s.pricing->'formulas', '[]'::jsonb)) as f(value)
cross join lateral unnest(array['berline', 'suv', 'pickup', 'moto', 'minibus']::text[]) as v(vehicle_type);

-- Clôture Z lue depuis la session de caisse historique.
drop view if exists public.cash_closures;
create view public.cash_closures with (security_invoker = true) as
select
  id, id as cash_session_id, local_id, station_id, closure_date,
  opened_at, closed_at, theoretical_by_method, expected_by_method,
  actual_by_method as counted_by_method, theoretical_total, expected_total,
  counted_total, difference, locked, locked_by, locked_at, status,
  closed_by, notes, created_at, updated_at
from public.cash_sessions;

-- Avance et commission restent dans une même ligne de paie historique.
drop view if exists public.washer_payouts;
create view public.washer_payouts with (security_invoker = true) as
select
  id, local_id, station_id, washer_id, period_start, period_end,
  gross_commission, advance_amount, net_pay as amount,
  case
    when advance_amount > 0 and gross_commission > 0 then 'advance_and_commission'
    when advance_amount > 0 then 'advance'
    else 'commission'
  end as kind,
  status, coalesce(paid_at, created_at)::date as payout_date,
  paid_at, payment_method, receipt_number, created_at, updated_at
from public.payroll_entries;

-- Les jetons en clair ne sont pas exposés par cette vue de compatibilité.
drop view if exists public.manager_invitations;
create view public.manager_invitations with (security_invoker = true) as
select
  id, local_id, station_id, owner_id, email, role, permissions, status,
  expires_at, accepted_at, accepted_by, created_at, updated_at
from public.manager_invites;

-- Nom métier pour les entreprises/flottes, sans recopier fleet_accounts.
drop view if exists public.fleet_companies;
create view public.fleet_companies with (security_invoker = true) as
select * from public.fleet_accounts;

-- Journal append-only, avec les identifiants d'entité normalisés.
drop view if exists public.audit_logs;
create view public.audit_logs with (security_invoker = true) as
select
  id, local_id, station_id, actor_id, actor_name, action, label, field,
  old_value, new_value, reason, amount, entity_type, entity_id, metadata,
  ticket_id, created_at, updated_at
from public.audit_entries;

-- Journal de paiement vérifié ; le statut historique succeeded devient verified.
drop view if exists public.payment_transactions;
create view public.payment_transactions with (security_invoker = true) as
select
  id, id as payment_intent_id, station_id, user_id, ticket_id,
  subscription_request_id, provider, reference as provider_reference,
  transaction_id as provider_transaction_id, amount, currency, payment_method,
  case status when 'succeeded' then 'verified' when 'expired' then 'failed' else status end as status,
  status as intent_status, verified_at, webhook_payload, started_at as created_at, updated_at
from public.payment_intents;

-- Les vues sont en lecture seule. Les droits de base restent ceux des tables
-- historiques et leurs policies RLS ; security_invoker évite de contourner RLS.
revoke all on public.service_formulas, public.cash_closures, public.washer_payouts,
  public.manager_invitations, public.fleet_companies, public.audit_logs,
  public.payment_transactions from public, anon, authenticated;
grant select on public.service_formulas, public.cash_closures, public.washer_payouts,
  public.manager_invitations, public.fleet_companies, public.audit_logs,
  public.payment_transactions to authenticated;
grant select on public.service_formulas, public.cash_closures, public.washer_payouts,
  public.manager_invitations, public.fleet_companies, public.audit_logs,
  public.payment_transactions to service_role;

-- Realtime reste opt-in pour les seules tables physiques nouvelles.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications') then
      alter publication supabase_realtime add table public.notifications;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'push_subscriptions') then
      alter publication supabase_realtime add table public.push_subscriptions;
    end if;
  end if;
end;
$$;
