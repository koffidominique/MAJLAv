-- P2 Storage privé. Les policies storage.objects nécessitent le rôle propriétaire Storage.

-- ---------------------------------------------------------------------------
-- Storage privé : les quatre buckets sont fermés par défaut.
-- Clés recommandées : station-logos/{stationId}/..., expense-receipts/{stationId}/...,
-- exports/{stationId}/... et subscription-proofs/{userId}/...
-- ---------------------------------------------------------------------------
create or replace function public.p2_object_uuid_prefix(object_name text)
returns uuid language sql immutable set search_path = public, pg_temp as $$
  select case
    when object_name ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}/'
      then split_part(object_name, '/', 1)::uuid
    else null
  end;
$$;

create or replace function public.p2_can_access_subscription_proof(object_name text)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user_id uuid := public.p2_object_uuid_prefix(object_name);
begin
  if auth.uid() is null or v_user_id is null then
    return false;
  end if;
  return public.is_super_admin() or v_user_id = auth.uid() or exists (
    select 1 from public.profiles recipient
    where recipient.id = v_user_id
      and (
        recipient.owner_id = auth.uid()
        or exists (
          select 1 from public.stations s
          where s.owner_id = recipient.owner_id
            and public.can_access_station(s.id)
        )
      )
  );
end;
$$;

alter table storage.objects enable row level security;
revoke all on storage.objects from anon;
grant select, insert, update, delete on storage.objects to authenticated;
grant all on storage.objects to service_role;

-- Les membres d'une station lisent ses fichiers ; seuls le propriétaire ou le
-- webmaster peuvent modifier/supprimer les logos, reçus et exports de station.
drop policy if exists p2_station_logos_read on storage.objects;
create policy p2_station_logos_read on storage.objects for select to authenticated using (
  bucket_id = 'station-logos'
  and (public.is_super_admin() or public.can_access_station(public.p2_object_uuid_prefix(name)))
);
drop policy if exists p2_station_logos_owner_write on storage.objects;
create policy p2_station_logos_owner_write on storage.objects for all to authenticated using (
  bucket_id = 'station-logos'
  and (public.is_super_admin() or public.is_station_owner(public.p2_object_uuid_prefix(name)))
) with check (
  bucket_id = 'station-logos'
  and (public.is_super_admin() or public.is_station_owner(public.p2_object_uuid_prefix(name)))
);

drop policy if exists p2_expense_receipts_read on storage.objects;
create policy p2_expense_receipts_read on storage.objects for select to authenticated using (
  bucket_id = 'expense-receipts'
  and (public.is_super_admin() or public.can_access_station(public.p2_object_uuid_prefix(name)))
);
drop policy if exists p2_expense_receipts_owner_write on storage.objects;
create policy p2_expense_receipts_owner_write on storage.objects for all to authenticated using (
  bucket_id = 'expense-receipts'
  and (public.is_super_admin() or public.is_station_owner(public.p2_object_uuid_prefix(name)))
) with check (
  bucket_id = 'expense-receipts'
  and (public.is_super_admin() or public.is_station_owner(public.p2_object_uuid_prefix(name)))
);

drop policy if exists p2_exports_read on storage.objects;
create policy p2_exports_read on storage.objects for select to authenticated using (
  bucket_id = 'exports'
  and (public.is_super_admin() or public.can_access_station(public.p2_object_uuid_prefix(name)))
);
drop policy if exists p2_exports_owner_write on storage.objects;
create policy p2_exports_owner_write on storage.objects for all to authenticated using (
  bucket_id = 'exports'
  and (public.is_super_admin() or public.is_station_owner(public.p2_object_uuid_prefix(name)))
) with check (
  bucket_id = 'exports'
  and (public.is_super_admin() or public.is_station_owner(public.p2_object_uuid_prefix(name)))
);

-- Les preuves d'abonnement sont lisibles par le client, son propriétaire de
-- station et le webmaster ; seules le client et le webmaster peuvent les écrire.
drop policy if exists p2_subscription_proofs_read on storage.objects;
create policy p2_subscription_proofs_read on storage.objects for select to authenticated using (
  bucket_id = 'subscription-proofs' and public.p2_can_access_subscription_proof(name)
);
drop policy if exists p2_subscription_proofs_owner_write on storage.objects;
create policy p2_subscription_proofs_owner_write on storage.objects for all to authenticated using (
  bucket_id = 'subscription-proofs'
  and (public.is_super_admin() or public.p2_object_uuid_prefix(name) = auth.uid())
) with check (
  bucket_id = 'subscription-proofs'
  and (public.is_super_admin() or public.p2_object_uuid_prefix(name) = auth.uid())
);
