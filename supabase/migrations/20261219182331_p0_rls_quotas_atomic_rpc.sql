-- LavePro CI · P0 — RLS station, intégrité, quotas et RPC atomiques.
-- Migration incrémentale à exécuter après les migrations historiques P1/P2.
-- Elle ne rejoue aucune migration historique et ne duplique pas les objets
-- déjà présents. Chaque RPC est une fonction PostgreSQL atomique.

-- ---------------------------------------------------------------------------
-- 1. updated_at et triggers de synchronisation
-- ---------------------------------------------------------------------------

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'stations', 'bays', 'washers', 'wash_tickets', 'fleet_clients', 'daily_tasks'
  ] loop
    execute format('alter table public.%I add column if not exists updated_at timestamptz', table_name);
    execute format('update public.%I set updated_at = now() where updated_at is null', table_name);
    execute format('alter table public.%I alter column updated_at set default now()', table_name);
    execute format('alter table public.%I alter column updated_at set not null', table_name);

    execute format('drop trigger if exists trg_touch_updated_at on public.%I', table_name);
    execute format(
      'create trigger trg_touch_updated_at before update on public.%I for each row execute function public.touch_updated_at()',
      table_name
    );
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Index complémentaires
-- ---------------------------------------------------------------------------
-- Les vérifications par définition évitent notamment de créer un second index
-- client alors que la contrainte unique (station_id, plate_number) existe déjà.

do $$
begin
  if not exists (
    select 1 from pg_indexes
    where schemaname = 'public' and tablename = 'wash_tickets'
      and indexdef ~ '\(station_id,[[:space:]]+created_at[[:space:]]+DESC\)'
  ) then
    create index idx_tickets_station_created
      on public.wash_tickets(station_id, created_at desc);
  end if;

  if not exists (
    select 1 from pg_indexes
    where schemaname = 'public' and tablename = 'wash_tickets'
      and indexdef ~ '\(station_id,[[:space:]]+plate_number\)'
  ) then
    create index idx_tickets_station_plate
      on public.wash_tickets(station_id, plate_number);
  end if;

  if not exists (
    select 1 from pg_indexes
    where schemaname = 'public' and tablename = 'fleet_clients'
      and indexdef ~ '\(station_id,[[:space:]]+plate_number\)'
  ) then
    create index idx_fleet_clients_station_plate
      on public.fleet_clients(station_id, plate_number);
  end if;

  if not exists (
    select 1 from pg_indexes
    where schemaname = 'public' and tablename = 'daily_tasks'
      and indexdef ~ '\(station_id,[[:space:]]+completed\)'
  ) then
    create index idx_daily_tasks_station_completed
      on public.daily_tasks(station_id, completed);
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. bays.current_ticket_id → wash_tickets.id, ON DELETE SET NULL
-- ---------------------------------------------------------------------------
-- La validation est deliberate : une installation avec des références
-- orphelines doit être corrigée avant d'être migrée, pas silencieusement
-- laissée avec une contrainte invalide.

do $$
declare
  fk_name name;
  fk_delete_rule text;
  fk_validated boolean;
begin
  select conname, confdeltype, convalidated
  into fk_name, fk_delete_rule, fk_validated
  from pg_constraint
  where conrelid = 'public.bays'::regclass
    and contype = 'f'
    and confrelid = 'public.wash_tickets'::regclass
    and pg_get_constraintdef(oid) like 'FOREIGN KEY (current_ticket_id)%';

  if fk_name is not null then
    if fk_delete_rule <> 'n' then
      execute format('alter table public.bays drop constraint %I', fk_name);
      fk_name := null;
    elsif not fk_validated then
      execute format('alter table public.bays validate constraint %I', fk_name);
      return;
    else
      return;
    end if;
  end if;

  if exists (
    select 1
    from public.bays b
    left join public.wash_tickets t on t.id = b.current_ticket_id
    where b.current_ticket_id is not null and t.id is null
  ) then
    raise exception 'Des baies référencent des tickets inexistants ; corrigez-les avant cette migration.';
  end if;

  alter table public.bays
    add constraint bays_current_ticket_id_fkey
    foreign key (current_ticket_id) references public.wash_tickets(id)
    on delete set null;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Helpers de station (security definer pour éviter la récursion RLS)
-- ---------------------------------------------------------------------------

create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select auth.uid() is not null and exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'super_admin'
  );
$$;

create or replace function public.can_access_station(p_station_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p_station_id is not null and auth.uid() is not null and exists (
    select 1
    from public.stations s
    where s.id = p_station_id
      and (
        s.owner_id = auth.uid()
        or public.is_super_admin()
        or exists (
          select 1
          from public.profiles p
          where p.id = auth.uid() and p.owner_id = s.owner_id
        )
      )
  );
$$;

create or replace function public.is_station_owner(p_station_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p_station_id is not null and auth.uid() is not null and exists (
    select 1
    from public.stations s
    where s.id = p_station_id
      and (s.owner_id = auth.uid() or public.is_super_admin())
  );
$$;

create or replace function public.station_permission(p_station_id uuid, p_permission text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce((
    select (p.permissions ->> p_permission)::boolean
    from public.profiles p
    join public.stations s on s.owner_id = p.owner_id
    where p.id = auth.uid() and s.id = p_station_id
  ), false) or public.is_station_owner(p_station_id);
$$;

-- ---------------------------------------------------------------------------
-- 5. Policies RLS : le helper est utilisé sur les six tables demandées.
-- Les restrictions P1 (gestion d'équipe, suppression de tickets) sont conservées.
-- ---------------------------------------------------------------------------

alter table public.bays enable row level security;
alter table public.washers enable row level security;
alter table public.wash_tickets enable row level security;
alter table public.inventory_items enable row level security;
alter table public.fleet_clients enable row level security;
alter table public.daily_tasks enable row level security;

-- Ces quatre tables avaient une policy FOR ALL inline équivalente au helper.
drop policy if exists "bays_access_station" on public.bays;
create policy "bays_access_station" on public.bays
  for all
  using (public.can_access_station(station_id))
  with check (public.can_access_station(station_id));

drop policy if exists "inventory_access_station" on public.inventory_items;
create policy "inventory_access_station" on public.inventory_items
  for all
  using (public.can_access_station(station_id))
  with check (public.can_access_station(station_id));

drop policy if exists "fleet_clients_access_station" on public.fleet_clients;
create policy "fleet_clients_access_station" on public.fleet_clients
  for all
  using (public.can_access_station(station_id))
  with check (public.can_access_station(station_id));

drop policy if exists "daily_tasks_access_station" on public.daily_tasks;
create policy "daily_tasks_access_station" on public.daily_tasks
  for all
  using (public.can_access_station(station_id))
  with check (public.can_access_station(station_id));

-- Retirer l'ancienne policy FOR ALL historique si elle existe encore. Les
-- policies P1 ci-dessous restent permissives seulement pour leurs opérations.
drop policy if exists "washers_access_station" on public.washers;
drop policy if exists "washers_select_team" on public.washers;
drop policy if exists "washers_insert_team" on public.washers;
drop policy if exists "washers_update_team" on public.washers;
drop policy if exists "washers_delete_team" on public.washers;
create policy "washers_select_team" on public.washers
  for select using (public.can_access_station(station_id));
create policy "washers_insert_team" on public.washers
  for insert with check (
    public.can_access_station(station_id)
    and (public.is_station_owner(station_id) or public.station_permission(station_id, 'canManageTeam'))
  );
create policy "washers_update_team" on public.washers
  for update
  using (
    public.can_access_station(station_id)
    and (public.is_station_owner(station_id) or public.station_permission(station_id, 'canManageTeam'))
  )
  with check (
    public.can_access_station(station_id)
    and (public.is_station_owner(station_id) or public.station_permission(station_id, 'canManageTeam'))
  );
create policy "washers_delete_team" on public.washers
  for delete using (
    public.can_access_station(station_id)
    and (public.is_station_owner(station_id) or public.station_permission(station_id, 'canManageTeam'))
  );

drop policy if exists "tickets_access_station" on public.wash_tickets;
drop policy if exists "tickets_select_station" on public.wash_tickets;
drop policy if exists "tickets_insert_station" on public.wash_tickets;
drop policy if exists "tickets_update_station" on public.wash_tickets;
drop policy if exists "tickets_delete_station" on public.wash_tickets;
create policy "tickets_select_station" on public.wash_tickets
  for select using (public.can_access_station(station_id));
create policy "tickets_insert_station" on public.wash_tickets
  for insert with check (public.can_access_station(station_id));
create policy "tickets_update_station" on public.wash_tickets
  for update
  using (public.can_access_station(station_id))
  with check (public.can_access_station(station_id));
create policy "tickets_delete_station" on public.wash_tickets
  for delete using (
    public.can_access_station(station_id)
    and (public.is_station_owner(station_id) or public.station_permission(station_id, 'canDeleteTickets'))
  );

-- ---------------------------------------------------------------------------
-- 6. Quotas max_bays et max_managers
-- ---------------------------------------------------------------------------
-- Le verrou de la station sérialise les insertions de baies. Le verrou du
-- profil propriétaire fait de même pour les gérants/caissiers.

create or replace function public.enforce_bay_quota()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  owner_plan text;
  bay_count integer;
  bay_limit integer;
  excluded_id uuid;
begin
  -- Un simple changement de statut ou de ticket ne compte pas comme une baie.
  if tg_op = 'UPDATE' then
    if new.station_id is not distinct from old.station_id then
      return new;
    end if;
    excluded_id := new.id;
  end if;

  select p.plan into owner_plan
  from public.stations s
  join public.profiles p on p.id = s.owner_id
  where s.id = new.station_id
  for update of s, p;
  if not found then
    raise exception 'Station ou propriétaire introuvable.';
  end if;

  select count(*) into bay_count
  from public.bays b
  where b.station_id = new.station_id
    and (excluded_id is null or b.id <> excluded_id);

  bay_limit := case coalesce(owner_plan, 'free_trial')
    when 'free_trial' then 2
    when 'starter' then 4
    else -1
  end;
  if bay_limit >= 0 and bay_count >= bay_limit then
    raise exception 'Limite atteinte : le plan % autorise % baies maximum.', owner_plan, bay_limit;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enforce_bay_quota on public.bays;
create trigger trg_enforce_bay_quota
  before insert or update on public.bays
  for each row execute function public.enforce_bay_quota();

create or replace function public.enforce_manager_quota()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  owner_plan text;
  manager_count integer;
  manager_limit integer;
  excluded_id uuid;
begin
  if new.role is null or new.role not in ('manager', 'cashier') or new.owner_id is null then
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if new.role is not distinct from old.role
      and new.owner_id is not distinct from old.owner_id then
      return new;
    end if;
    excluded_id := new.id;
  end if;

  select p.plan into owner_plan
  from public.profiles p
  where p.id = new.owner_id
  for update;
  if not found then
    raise exception 'Propriétaire introuvable.';
  end if;

  select count(*) into manager_count
  from public.profiles p
  where p.owner_id = new.owner_id
    and p.role in ('manager', 'cashier')
    and (excluded_id is null or p.id <> excluded_id);

  manager_limit := case coalesce(owner_plan, 'free_trial') when 'pro' then 5 else 1 end;
  if manager_count >= manager_limit then
    raise exception 'Limite atteinte : le plan % autorise % gérants/caissiers maximum.', owner_plan, manager_limit;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enforce_manager_quota on public.profiles;
create trigger trg_enforce_manager_quota
  before insert or update on public.profiles
  for each row execute function public.enforce_manager_quota();

-- ---------------------------------------------------------------------------
-- 7. complete_wash_ticket(ticket_id)
-- ---------------------------------------------------------------------------
-- Verrouille le ticket puis les lignes dependantes. Une nouvelle exécution sur
-- un ticket déjà terminé ne double ni les commissions ni la fidélité.

create or replace function public.complete_wash_ticket(ticket_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_ticket public.wash_tickets%rowtype;
  v_bay public.bays%rowtype;
  v_client public.fleet_clients%rowtype;
  v_washer public.washers%rowtype;
  v_washer_id uuid;
  v_washer_ids uuid[];
  v_assigned_washer_ids uuid[] := '{}'::uuid[];
  v_share_count integer;
  v_commission integer;
  v_client_id uuid;
begin
  select * into v_ticket
  from public.wash_tickets wt
  where wt.id = ticket_id
  for update;
  if not found then
    raise exception 'Ticket introuvable.';
  end if;

  if auth.uid() is null or not public.can_access_station(v_ticket.station_id) then
    raise exception 'Accès refusé à cette station.' using errcode = '42501';
  end if;

  if v_ticket.status = 'completed' then
    update public.bays
    set status = 'available', current_ticket_id = null,
        assigned_washer_ids = '{}', started_at = null, updated_at = now()
    where current_ticket_id = ticket_id;
    return jsonb_build_object(
      'ticket', to_jsonb(v_ticket), 'client_id', null, 'already_completed', true
    );
  end if;
  if v_ticket.status = 'cancelled' then
    raise exception 'Un ticket annulé ne peut pas être terminé.';
  end if;

  v_assigned_washer_ids := '{}'::uuid[];
  if v_ticket.bay_id is not null then
    select * into v_bay
    from public.bays b
    where b.id = v_ticket.bay_id
    for update;
    if not found then
      raise exception 'Baie du ticket introuvable.';
    end if;
    if v_bay.station_id <> v_ticket.station_id then
      raise exception 'La baie appartient à une autre station.';
    end if;
    v_assigned_washer_ids := coalesce(v_bay.assigned_washer_ids, '{}'::uuid[]);
  else
    select * into v_bay
    from public.bays b
    where b.current_ticket_id = ticket_id
    order by b.id
    limit 1
    for update;
    if found then
      if v_bay.station_id <> v_ticket.station_id then
        raise exception 'La baie appartient à une autre station.';
      end if;
      v_assigned_washer_ids := coalesce(v_bay.assigned_washer_ids, '{}'::uuid[]);
    end if;
  end if;

  -- Libère toutes les références au ticket, sans toucher à une baie déjà
  -- réattribuée à un autre ticket.
  update public.bays
  set status = 'available', current_ticket_id = null,
      assigned_washer_ids = '{}', started_at = null, updated_at = now()
  where current_ticket_id = ticket_id;

  -- Dans les anciennes données, bay_id peut être présent sans back-reference.
  if v_ticket.bay_id is not null then
    update public.bays
    set status = 'available', current_ticket_id = null,
        assigned_washer_ids = '{}', started_at = null, updated_at = now()
    where id = v_ticket.bay_id and current_ticket_id is null;
  end if;

  update public.wash_tickets
  set status = 'completed', completed_at = coalesce(completed_at, now()), updated_at = now()
  where id = ticket_id
  returning * into v_ticket;

  v_washer_ids := coalesce(
    nullif(v_ticket.washer_ids, '{}'::uuid[]),
    nullif(v_assigned_washer_ids, '{}'::uuid[]),
    '{}'::uuid[]
  );
  v_share_count := greatest(1, coalesce(array_length(v_washer_ids, 1), 0));

  foreach v_washer_id in array v_washer_ids loop
    select * into v_washer
    from public.washers w
    where w.id = v_washer_id and w.station_id = v_ticket.station_id
    for update;
    if not found then
      raise exception 'Laveur invalide pour cette station.';
    end if;

    v_commission := round(
      (v_ticket.price * v_washer.commission_percent / 100.0) / v_share_count
    )::integer;
    update public.washers
    set status = 'disponible',
        washes_today = washes_today + 1,
        earned_today = earned_today + v_commission,
        updated_at = now()
    where id = v_washer_id;
  end loop;

  -- La fidélité suit la plaque normalisée dans la station du ticket.
  select * into v_client
  from public.fleet_clients fc
  where fc.station_id = v_ticket.station_id
    and upper(regexp_replace(upper(fc.plate_number), '[^A-Z0-9]', '', 'g')) =
        upper(regexp_replace(upper(v_ticket.plate_number), '[^A-Z0-9]', '', 'g'))
  order by fc.id
  limit 1
  for update;
  if found then
    update public.fleet_clients
    set washes_count = washes_count + 1,
        total_spent = total_spent + v_ticket.price,
        last_visit = now(),
        updated_at = now()
    where id = v_client.id
    returning id into v_client_id;
  end if;

  return jsonb_build_object(
    'ticket', to_jsonb(v_ticket),
    'client_id', v_client_id,
    'already_completed', false
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. redeem_free_wash(client_id)
-- ---------------------------------------------------------------------------

create or replace function public.redeem_free_wash(client_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_client public.fleet_clients%rowtype;
begin
  select * into v_client
  from public.fleet_clients fc
  where fc.id = client_id
  for update;
  if not found then
    raise exception 'Client fidélité introuvable.';
  end if;

  if auth.uid() is null or not public.can_access_station(v_client.station_id) then
    raise exception 'Accès refusé à cette station.' using errcode = '42501';
  end if;
  if v_client.washes_count < v_client.free_wash_threshold then
    raise exception 'Le seuil de lavage gratuit n’est pas encore atteint.';
  end if;

  update public.fleet_clients
  set washes_count = washes_count - free_wash_threshold,
      free_washes_redeemed = free_washes_redeemed + 1,
      last_visit = now(),
      updated_at = now()
  where id = client_id
  returning * into v_client;

  return to_jsonb(v_client);
end;
$$;

-- ---------------------------------------------------------------------------
-- 9. review_subscription_request(request_id, decision, note)
-- ---------------------------------------------------------------------------
-- decision accepte approved/rejected (et les alias approve/reject). Seule une
-- identité super_admin peut appeler cette fonction.

create or replace function public.review_subscription_request(
  request_id uuid,
  decision text,
  note text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_request public.subscription_requests%rowtype;
  v_profile public.profiles%rowtype;
  v_decision text;
begin
  if auth.uid() is null or not public.is_super_admin() then
    raise exception 'Réservé au webmaster.' using errcode = '42501';
  end if;

  v_decision := lower(trim(coalesce(decision, '')));
  v_decision := case v_decision
    when 'approve' then 'approved'
    when 'reject' then 'rejected'
    else v_decision
  end;
  if v_decision not in ('approved', 'rejected') then
    raise exception 'Décision invalide : approved ou rejected.';
  end if;

  select * into v_request
  from public.subscription_requests sr
  where sr.id = request_id
  for update;
  if not found then
    raise exception 'Demande d’abonnement introuvable.';
  end if;

  if v_request.status <> 'pending' then
    if v_request.status = v_decision then
      return jsonb_build_object('request', to_jsonb(v_request), 'profile', null);
    end if;
    raise exception 'Cette demande a déjà été traitée.';
  end if;

  select * into v_profile
  from public.profiles p
  where p.id = v_request.user_id
  for update;
  if not found then
    raise exception 'Profil introuvable.';
  end if;

  update public.subscription_requests
  set status = v_decision,
      admin_note = note,
      reviewed_at = now(),
      updated_at = now()
  where id = request_id
  returning * into v_request;

  if v_decision = 'approved' then
    -- Comme le webhook Wave signé, une approbation active le plan demandé.
    -- Les dates d'essai ne sont pas réécrites : elles ne pilotent que free_trial.
    update public.profiles
    set plan = v_request.requested_plan,
        status = 'active'
    where id = v_request.user_id
    returning * into v_profile;
  end if;

  return jsonb_build_object('request', to_jsonb(v_request), 'profile', to_jsonb(v_profile));
end;
$$;

-- ---------------------------------------------------------------------------
-- 10. complete_onboarding — payload JSON (API utilisée par le client)
-- ---------------------------------------------------------------------------
-- Payload attendue :
-- { user_id, station, bays, washers, tasks, profile?, subscription_request? }
-- Les clés camelCase et snake_case sont acceptées pour les objets station,
-- baie, laveur et demande d'abonnement. Tout est validé/créé dans cette fonction.

create or replace function public.complete_onboarding(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid;
  v_station jsonb;
  v_bays jsonb;
  v_washers jsonb;
  v_tasks jsonb;
  v_subscription jsonb;
  v_profile_input jsonb;
  v_profile public.profiles%rowtype;
  v_station_id uuid;
  v_subscription_request_id uuid;
  v_bay record;
  v_washer record;
  v_task record;
  v_bay_ids jsonb := '[]'::jsonb;
  v_washer_ids jsonb := '[]'::jsonb;
  v_task_ids jsonb := '[]'::jsonb;
begin
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'Payload onboarding invalide.';
  end if;

  v_user_id := (p_payload->>'user_id')::uuid;
  v_station := coalesce(p_payload->'station', '{}'::jsonb);
  v_bays := coalesce(p_payload->'bays', '[]'::jsonb);
  v_washers := coalesce(p_payload->'washers', '[]'::jsonb);
  v_tasks := coalesce(p_payload->'tasks', '[]'::jsonb);
  v_subscription := coalesce(
    p_payload->'subscription_request', p_payload->'subscriptionRequest'
  );
  v_profile_input := coalesce(p_payload->'profile', '{}'::jsonb);

  if v_user_id is null or auth.uid() is null or auth.uid() <> v_user_id then
    raise exception 'Onboarding réservé au propriétaire du profil.' using errcode = '42501';
  end if;
  if jsonb_typeof(v_station) <> 'object' then
    raise exception 'Station onboarding invalide.';
  end if;
  if jsonb_typeof(v_bays) <> 'array' or jsonb_typeof(v_washers) <> 'array' or jsonb_typeof(v_tasks) <> 'array' then
    raise exception 'Baies, laveurs et tâches doivent être des tableaux.';
  end if;
  if v_subscription is not null and jsonb_typeof(v_subscription) <> 'null'
    and jsonb_typeof(v_subscription) <> 'object' then
    raise exception 'Demande d’abonnement invalide.';
  end if;
  if v_subscription is not null and jsonb_typeof(v_subscription) = 'null' then
    v_subscription := null;
  end if;

  -- Le verrou du profil rend un retry après réponse perdue idempotent.
  select * into v_profile
  from public.profiles p
  where p.id = v_user_id
  for update;
  if not found then
    raise exception 'Profil introuvable.';
  end if;

  if v_profile.onboarding_completed then
    select s.id into v_station_id
    from public.stations s
    where s.owner_id = v_user_id
    order by s.created_at, s.id
    limit 1;
    if v_station_id is null then
      raise exception 'Onboarding déjà terminé mais station introuvable.';
    end if;
  else
    insert into public.stations (
      owner_id, name, city, commune, phone, opening_hours,
      manager_name, manager_phone, commission_rate, local_id
    ) values (
      v_user_id,
      v_station->>'name',
      coalesce(v_station->>'city', v_profile_input->>'city', v_profile.city, 'Abidjan'),
      coalesce(v_station->>'commune', ''),
      coalesce(v_station->>'phone', ''),
      coalesce(v_station->>'opening_hours', v_station->>'openingHours', '07:00 - 20:00'),
      coalesce(v_station->>'manager_name', v_station->>'managerName', v_profile.full_name, ''),
      coalesce(v_station->>'manager_phone', v_station->>'managerPhone', v_station->>'phone', ''),
      coalesce(
        (v_station->>'commission_rate')::integer,
        (v_station->>'commissionRate')::integer,
        20
      ),
      v_station->>'local_id'
    ) returning id into v_station_id;

    for v_bay in
      select item.value from jsonb_array_elements(v_bays) as item(value)
    loop
      insert into public.bays (
        station_id, number, name, type, status, estimated_minutes, local_id
      ) values (
        v_station_id,
        (v_bay.value->>'number')::integer,
        coalesce(v_bay.value->>'name', 'Baie ' || (v_bay.value->>'number')),
        coalesce(v_bay.value->>'type', 'standard'),
        'available',
        coalesce(
          (v_bay.value->>'estimated_minutes')::integer,
          (v_bay.value->>'estimatedMinutes')::integer,
          30
        ),
        v_bay.value->>'local_id'
      );
    end loop;

    for v_washer in
      select item.value from jsonb_array_elements(v_washers) as item(value)
    loop
      insert into public.washers (
        station_id, full_name, phone, specialty, status, commission_percent, local_id
      ) values (
        v_station_id,
        coalesce(v_washer.value->>'full_name', v_washer.value->>'fullName'),
        coalesce(v_washer.value->>'phone', ''),
        coalesce(v_washer.value->>'specialty', 'Lavage complet'),
        'disponible',
        coalesce(
          (v_washer.value->>'commission_percent')::integer,
          (v_washer.value->>'commissionPercent')::integer,
          20
        ),
        v_washer.value->>'local_id'
      );
    end loop;

    for v_task in
      select item.value from jsonb_array_elements(v_tasks) as item(value)
    loop
      insert into public.daily_tasks (
        station_id, title, description, kind, completed, icon, local_id
      ) values (
        v_station_id,
        v_task.value->>'title',
        coalesce(v_task.value->>'description', ''),
        coalesce(v_task.value->>'kind', 'routine'),
        false,
        coalesce(v_task.value->>'icon', 'sparkles'),
        v_task.value->>'local_id'
      );
    end loop;

    if v_subscription is not null then
      insert into public.subscription_requests (
        user_id, current_plan, requested_plan, amount, payment_method,
        payment_reference, status, local_id, provider
      ) values (
        v_user_id,
        coalesce(v_subscription->>'current_plan', v_profile.plan),
        v_subscription->>'requested_plan',
        (v_subscription->>'amount')::integer,
        coalesce(v_subscription->>'payment_method', 'cash'),
        v_subscription->>'payment_reference',
        'pending',
        v_subscription->>'local_id',
        coalesce(v_subscription->>'provider', 'manual')
      ) returning id into v_subscription_request_id;
    end if;
  end if;

  update public.profiles
  set full_name = coalesce(
        nullif(v_profile_input->>'full_name', ''),
        nullif(v_profile_input->>'fullName', ''),
        nullif(p_payload->>'full_name', ''),
        nullif(p_payload->>'fullName', ''),
        v_profile.full_name
      ),
      phone = coalesce(v_profile_input->>'phone', p_payload->>'phone', v_profile.phone),
      city = coalesce(v_profile_input->>'city', p_payload->>'city', v_station->>'city', v_profile.city),
      onboarding_completed = true
  where id = v_user_id;

  select coalesce(jsonb_agg(b.id order by b.number, b.id), '[]'::jsonb)
  into v_bay_ids
  from public.bays b
  where b.station_id = v_station_id;

  select coalesce(jsonb_agg(w.id order by w.hired_at, w.id), '[]'::jsonb)
  into v_washer_ids
  from public.washers w
  where w.station_id = v_station_id;

  select coalesce(jsonb_agg(t.id order by t.created_at, t.id), '[]'::jsonb)
  into v_task_ids
  from public.daily_tasks t
  where t.station_id = v_station_id;

  -- Sur un retry, retrouver la demande si sa référence est fournie.
  if v_subscription_request_id is null and v_subscription is not null
    and v_subscription->>'payment_reference' is not null then
    select sr.id into v_subscription_request_id
    from public.subscription_requests sr
    where sr.user_id = v_user_id
      and sr.payment_reference = v_subscription->>'payment_reference'
    order by sr.created_at desc, sr.id desc
    limit 1;
  end if;

  return jsonb_build_object(
    'stationId', v_station_id,
    'bayIds', v_bay_ids,
    'washerIds', v_washer_ids,
    'taskIds', v_task_ids,
    'subscriptionRequestId', v_subscription_request_id
  );
end;
$$;

-- Signature structurée pratique pour les appels SQL directs. Elle construit le
-- même payload et délègue donc à l'unique transaction ci-dessus.
create or replace function public.complete_onboarding(
  p_user_id uuid,
  p_station jsonb,
  p_bays jsonb,
  p_washers jsonb,
  p_tasks jsonb,
  p_subscription_request jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  return public.complete_onboarding(jsonb_build_object(
    'user_id', p_user_id,
    'station', p_station,
    'bays', coalesce(p_bays, '[]'::jsonb),
    'washers', coalesce(p_washers, '[]'::jsonb),
    'tasks', coalesce(p_tasks, '[]'::jsonb),
    'subscription_request', p_subscription_request,
    'profile', p_station
  ));
end;
$$;

-- ---------------------------------------------------------------------------
-- 11. Privilèges des RPC : authentifiés uniquement, admin vérifié en SQL.
-- ---------------------------------------------------------------------------

revoke all on function public.complete_wash_ticket(uuid) from public, anon;
revoke all on function public.redeem_free_wash(uuid) from public, anon;
revoke all on function public.review_subscription_request(uuid, text, text) from public, anon;
revoke all on function public.complete_onboarding(jsonb) from public, anon;
revoke all on function public.complete_onboarding(uuid, jsonb, jsonb, jsonb, jsonb, jsonb) from public, anon;

grant execute on function public.complete_wash_ticket(uuid) to authenticated;
grant execute on function public.redeem_free_wash(uuid) to authenticated;
grant execute on function public.review_subscription_request(uuid, text, text) to authenticated;
grant execute on function public.complete_onboarding(jsonb) to authenticated;
grant execute on function public.complete_onboarding(uuid, jsonb, jsonb, jsonb, jsonb, jsonb) to authenticated;
