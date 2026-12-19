-- LavePro CI · P2 global audit log — owner and webmaster only.
-- New migration: 20261219180000_p2_audit_log_owner_webmaster.
-- Do not confuse this with the historical p2_notifications_fleets_audit /
-- 20261219164017 migration. This file is reviewed and applied separately.

alter table public.audit_entries enable row level security;

-- Station teams can append their own audit events, but only the station owner
-- or the webmaster can read them. is_station_owner also includes super_admin.
drop policy if exists "audit_entries_select_station" on public.audit_entries;
drop policy if exists "audit_entries_select_owner_webmaster" on public.audit_entries;
create policy "audit_entries_select_owner_webmaster" on public.audit_entries
  for select using (public.is_station_owner(station_id));

drop policy if exists "audit_entries_insert_station" on public.audit_entries;
drop policy if exists "audit_entries_insert_station_actor" on public.audit_entries;
create policy "audit_entries_insert_station_actor" on public.audit_entries
  for insert with check (
    public.can_access_station(station_id) and actor_id = auth.uid()
  );

-- An audit trail is append-only. Remove the historical owner update/delete
-- policies and prevent mutation even if a broader table grant is later added.
drop policy if exists "audit_entries_update_owner" on public.audit_entries;
drop policy if exists "audit_entries_delete_owner" on public.audit_entries;

create or replace function public.prevent_audit_log_mutation()
returns trigger language plpgsql as $$
begin
  raise exception 'Les entrées du journal d’audit sont immuables.';
  return null;
end;
$$;

drop trigger if exists trg_audit_entries_immutable on public.audit_entries;
create trigger trg_audit_entries_immutable
  before update or delete on public.audit_entries
  for each row execute function public.prevent_audit_log_mutation();

revoke all on public.audit_entries from anon;
revoke all on public.audit_entries from authenticated;
grant select, insert on public.audit_entries to authenticated;
