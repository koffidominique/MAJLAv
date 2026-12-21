-- =========================================================================
-- LavePro CI — Phase 1, lot 1 : intégrité des encaissements
--
-- Un ticket ne peut basculer en "encaissé" que par la RPC atomique
-- pay_wash_ticket (paiements + mouvements de caisse + audit + idempotence).
-- Toute écriture directe (CRUD REST, file de synchronisation hors ligne,
-- service role sans contexte RPC) est refusée : elle produirait un ticket
-- payé sans entrée au ledger financier.
--
-- Migration strictement additive et idempotente (CREATE OR REPLACE).
-- Le contournement autorisé reste le drapeau transactionnel
-- lavepro.financial_rpc = 'on', posé uniquement par les RPC financières.
-- =========================================================================

create or replace function public.protect_paid_wash_ticket()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if current_setting('lavepro.financial_rpc', true) = 'on' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  -- Aucun ticket ne naît encaissé : la création reste une opération de
  -- saisie, l'encaissement passe obligatoirement par pay_wash_ticket.
  if tg_op = 'INSERT' then
    if new.paid then
      raise exception 'Encaissement refusé : un ticket ne peut pas être créé déjà encaissé. Utilisez la RPC pay_wash_ticket.'
        using errcode = '42501';
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if old.paid or old.status = 'completed' then
      raise exception 'Impossible de supprimer un ticket déjà encaissé ou terminé.'
        using errcode = '42501';
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' then
    -- Interdiction absolue du basculement paid : false -> true en dehors
    -- d'une RPC financière (c'est l'encaissement par CRUD direct).
    if new.paid and not old.paid then
      raise exception 'Encaissement refusé : utilisez la RPC pay_wash_ticket pour encaisser un ticket.'
        using errcode = '42501';
    end if;
    if old.status = 'cancelled' and new.status is distinct from old.status then
      raise exception 'Un ticket annulé ne peut pas être réactivé.';
    end if;
    if old.paid and (
      new.price is distinct from old.price
      or new.discount_amount is distinct from old.discount_amount
      or new.paid is distinct from old.paid
      or new.payment_method is distinct from old.payment_method
      or new.station_id is distinct from old.station_id
    ) then
      raise exception 'Un ticket déjà encaissé est protégé : utilisez une opération de remboursement ou d’ajustement autorisée.'
        using errcode = '42501';
    end if;
    if old.status = 'completed' and (
      new.price is distinct from old.price
      or new.discount_amount is distinct from old.discount_amount
      or new.status is distinct from old.status
    ) then
      raise exception 'Un ticket terminé ne peut pas être modifié directement.';
    end if;
    if new.paid and not old.paid and auth.uid() is not null then
      new.paid_at := coalesce(new.paid_at, now());
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_paid_ticket on public.wash_tickets;
create trigger trg_protect_paid_ticket
  before insert or update or delete on public.wash_tickets
  for each row execute function public.protect_paid_wash_ticket();

-- =========================================================================
-- Phase 1, lot 3 : le mode espèces est imposé côté SQL
--
-- L'encaissement d'un ticket de lavage se fait uniquement en espèces à la
-- station : c'est le seul mode que l'application enregistre et le seul que
-- la caisse physique peut compter. Les moyens mobile money restent gérés
-- par leurs parcours dédiés (payment_intents / webhooks), jamais par cette
-- RPC. Toute autre valeur de p_payment_method est refusée avant toute
-- écriture au ledger.
-- =========================================================================

create or replace function public.pay_wash_ticket(
  p_ticket_id uuid,
  p_payment_method text default 'cash',
  p_amount integer default null,
  p_external_reference text default null,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_ticket public.wash_tickets%rowtype;
  v_existing_payment public.payments%rowtype;
  v_payment public.payments%rowtype;
  v_open_session_id uuid;
  v_actor_name text;
  v_due_amount integer;
  v_pay_amount integer;
begin
  if auth.uid() is null then
    raise exception 'Authentification requise.' using errcode = '42501';
  end if;

  if p_payment_method not in ('cash', 'wave', 'orange_money', 'mtn_momo', 'moov_money') then
    raise exception 'Moyen de paiement invalide.';
  end if;

  -- Mode espèces imposé : voir l'en-tête de ce lot.
  if p_payment_method is distinct from 'cash' then
    raise exception 'Seul le paiement en espèces est autorisé pour un encaissement de ticket.';
  end if;

  -- Idempotence : si la clé a déjà produit un paiement confirmé, retourner ce résultat.
  if p_idempotency_key is not null and trim(p_idempotency_key) <> '' then
    select * into v_existing_payment
    from public.payments
    where idempotency_key = p_idempotency_key;
    if found then
      select * into v_ticket from public.wash_tickets where id = v_existing_payment.ticket_id;
      return jsonb_build_object(
        'payment', to_jsonb(v_existing_payment),
        'ticket', to_jsonb(v_ticket),
        'duplicate', true
      );
    end if;
  end if;

  select * into v_ticket
  from public.wash_tickets
  where id = p_ticket_id
  for update;
  if not found then
    raise exception 'Ticket introuvable.' using errcode = 'P0002';
  end if;

  if not public.can_access_station(v_ticket.station_id) then
    raise exception 'Accès refusé à cette station.' using errcode = '42501';
  end if;

  if not (
    public.is_station_owner(v_ticket.station_id)
    or public.station_permission(v_ticket.station_id, 'canCloseCash')
    or exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role in ('manager', 'cashier')
    )
  ) then
    raise exception 'Permission insuffisante pour encaisser un ticket.' using errcode = '42501';
  end if;

  perform public.assert_station_writable(v_ticket.station_id);

  if v_ticket.status = 'cancelled' then
    raise exception 'Un ticket annulé ne peut pas être encaissé.';
  end if;

  if v_ticket.paid then
    select * into v_existing_payment
    from public.payments
    where ticket_id = v_ticket.id and status = 'confirmed'
    order by created_at desc
    limit 1;
    return jsonb_build_object(
      'payment', to_jsonb(v_existing_payment),
      'ticket', to_jsonb(v_ticket),
      'duplicate', true
    );
  end if;

  v_due_amount := greatest(0, v_ticket.price - coalesce(v_ticket.discount_amount, 0));
  v_pay_amount := coalesce(p_amount, v_due_amount);

  if v_pay_amount <= 0 then
    raise exception 'Le montant encaissé doit être strictement positif.';
  end if;
  if v_pay_amount > v_due_amount then
    raise exception 'Le montant encaissé (%) dépasse le montant dû (%).', v_pay_amount, v_due_amount;
  end if;
  if v_pay_amount <> v_due_amount then
    raise exception 'Paiement partiel non autorisé : montant dû = % FCFA.', v_due_amount;
  end if;

  select full_name into v_actor_name from public.profiles where id = auth.uid();

  insert into public.payments (
    ticket_id, station_id, amount, payment_method, status,
    external_reference, idempotency_key, recorded_by, confirmed_at
  ) values (
    v_ticket.id, v_ticket.station_id, v_pay_amount, p_payment_method, 'confirmed',
    nullif(trim(coalesce(p_external_reference, '')), ''),
    nullif(trim(coalesce(p_idempotency_key, '')), ''),
    auth.uid(), now()
  )
  returning * into v_payment;

  perform set_config('lavepro.financial_rpc', 'on', true);
  update public.wash_tickets
  set paid = true,
      paid_at = now(),
      payment_method = p_payment_method,
      updated_at = now()
  where id = v_ticket.id
  returning * into v_ticket;
  perform set_config('lavepro.financial_rpc', 'off', true);

  select id into v_open_session_id
  from public.cash_sessions
  where station_id = v_ticket.station_id and status = 'open'
  order by opened_at desc
  limit 1;

  insert into public.cash_movements (
    station_id, cash_session_id, movement_type, amount, payment_method,
    reference_type, reference_id, actor_id, note, idempotency_key
  ) values (
    v_ticket.station_id, v_open_session_id, 'ticket_payment', v_pay_amount, p_payment_method,
    'payment', v_payment.id::text, auth.uid(),
    'Encaissement ticket ' || v_ticket.ticket_number,
    'cm:pay:' || v_payment.id::text
  ) on conflict (idempotency_key) do nothing;

  insert into public.audit_entries (
    station_id, ticket_id, actor_id, actor_name, action, label,
    old_value, new_value, amount, entity_type, entity_id, metadata
  ) values (
    v_ticket.station_id, v_ticket.id, auth.uid(), coalesce(v_actor_name, 'Utilisateur'),
    'ticket_paid', 'Encaissement ' || v_ticket.ticket_number,
    to_jsonb(false), to_jsonb(true), v_pay_amount,
    'payment', v_payment.id::text,
    jsonb_build_object('payment_method', p_payment_method, 'idempotency_key', p_idempotency_key)
  );

  return jsonb_build_object(
    'payment', to_jsonb(v_payment),
    'ticket', to_jsonb(v_ticket),
    'duplicate', false
  );
end;
$$;

-- =========================================================================
-- Phase 1, lot 4 : alignement du contrat de get_station_dashboard_metrics
--
-- Le client (StationDashboardMetrics) consomme station_id, from, to,
-- gross_revenue, net_revenue, refunds_total, expenses_total,
-- commissions_total et net_profit_estimate : la version précédente ne
-- renvoyait qu'un sous-ensemble, ce qui laissait des champs `undefined`
-- côté UI (revenu du jour NaN). Les clés historiques (revenue_net,
-- tickets_completed, revenue_unpaid, by_method) sont conservées pour les
-- consommateurs existants.
-- =========================================================================

create or replace function public.get_station_dashboard_metrics(
  p_station_id uuid,
  p_from timestamptz default date_trunc('day', now()),
  p_to timestamptz default now()
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_result jsonb;
  v_gross integer;
  v_net integer;
  v_refunds integer;
  v_expenses integer;
  v_commissions integer;
begin
  if auth.uid() is null or not public.can_access_station(p_station_id) then
    raise exception 'Accès refusé à cette station.' using errcode = '42501';
  end if;

  -- Recettes tickets sur la fenêtre (mêmes règles que les clés historiques).
  select
    coalesce(sum(price) filter (where paid and status <> 'cancelled'), 0)::integer,
    coalesce(sum(greatest(0, price - coalesce(discount_amount, 0))) filter (where paid and status <> 'cancelled'), 0)::integer
  into v_gross, v_net
  from public.wash_tickets
  where station_id = p_station_id
    and created_at >= p_from
    and created_at <= p_to;

  -- Remboursements : ledger paiements, fenêtre sur refunded_at.
  select coalesce(sum(amount), 0)::integer
  into v_refunds
  from public.payments
  where station_id = p_station_id
    and status = 'refunded'
    and refunded_at is not null
    and refunded_at >= p_from
    and refunded_at <= p_to;

  -- Dépenses : fenêtre sur expense_date.
  select coalesce(sum(amount), 0)::integer
  into v_expenses
  from public.expenses
  where station_id = p_station_id
    and expense_date >= p_from
    and expense_date <= p_to;

  -- Commissions : accruals + reversals (les reversals sont négatifs).
  select coalesce(sum(amount), 0)::integer
  into v_commissions
  from public.commission_entries
  where station_id = p_station_id
    and created_at >= p_from
    and created_at <= p_to;

  select jsonb_build_object(
    'station_id', p_station_id,
    'from', p_from,
    'to', p_to,
    'tickets_total', count(*)::integer,
    'tickets_completed', count(*) filter (where status = 'completed')::integer,
    'tickets_cancelled', count(*) filter (where status = 'cancelled')::integer,
    'tickets_paid', count(*) filter (where paid and status <> 'cancelled')::integer,
    'gross_revenue', v_gross,
    'discounts_total', coalesce(sum(coalesce(discount_amount, 0)) filter (where status <> 'cancelled'), 0)::integer,
    'net_revenue', v_net,
    'revenue_net', v_net,
    'revenue_unpaid', coalesce(sum(greatest(0, price - coalesce(discount_amount, 0))) filter (where not paid and status <> 'cancelled'), 0)::integer,
    'refunds_total', v_refunds,
    'expenses_total', v_expenses,
    'commissions_total', v_commissions,
    'net_profit_estimate', (v_net - v_expenses - v_commissions)::integer,
    'by_method', coalesce((
      select jsonb_object_agg(payment_method, total)
      from (
        select payment_method, sum(greatest(0, price - coalesce(discount_amount, 0)))::integer as total
        from public.wash_tickets
        where station_id = p_station_id
          and paid and status <> 'cancelled'
          and coalesce(paid_at, completed_at, created_at) >= p_from
          and coalesce(paid_at, completed_at, created_at) <= p_to
        group by payment_method
      ) m
    ), '{}'::jsonb)
  ) into v_result
  from public.wash_tickets
  where station_id = p_station_id
    and created_at >= p_from
    and created_at <= p_to;

  return coalesce(v_result, '{}'::jsonb);
end;
$$;
