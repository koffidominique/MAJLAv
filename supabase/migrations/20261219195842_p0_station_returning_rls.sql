-- Permet à Supabase de lire la ligne renvoyée par INSERT ... RETURNING.
-- Pendant RETURNING, le helper can_access_station ne voit pas toujours la
-- nouvelle ligne dans le même snapshot. Le propriétaire est déjà autorisé à
-- insérer sa station ; cette condition ne donne aucun accès supplémentaire
-- aux autres utilisateurs et conserve l'accès des équipes via le helper.

drop policy if exists "stations_select_team" on public.stations;
create policy "stations_select_team" on public.stations
  for select using (
    owner_id = auth.uid()
    or public.can_access_station(id)
  );
