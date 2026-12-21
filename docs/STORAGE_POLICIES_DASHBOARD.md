# Storage privé — policies à créer dans le dashboard Supabase

Projet : `erplavauto` (`znmhpeejclxutbicndgo`).

État vérifié le 2026-12-21 : les 8 policies `p2_*` et les 2 helpers sont présents ;
les quatre buckets sont privés et la RLS est active. Ce guide sert de référence
ou de rejeu si les policies disparaissent. Ne pas recréer une policy existante
sans la supprimer au préalable.

Si le SQL Editor renvoie `must be owner of table objects`, ouvrez
[Storage → Policies](https://supabase.com/dashboard/project/znmhpeejclxutbicndgo/storage/policies),
choisissez la table `storage.objects`, puis **New policy** → **For full customization**.
Le bucket est filtré par l'expression `bucket_id` ci-dessous.
Pour chaque entrée ci-dessous, utilisez le nom exact, la commande et le rôle
`authenticated` ; copiez les expressions sans les mots `USING` / `WITH CHECK`
dans les champs correspondants. Pour les commandes `ALL`, renseignez les deux
champs avec la même expression. Pour `SELECT`, laissez `WITH CHECK` vide.

## `station-logos`

### `p2_station_logos_read` — `SELECT`

```sql
bucket_id = 'station-logos'
and (public.is_super_admin() or public.can_access_station(public.p2_object_uuid_prefix(name)))
```

### `p2_station_logos_owner_write` — `ALL`

`USING` et `WITH CHECK` :

```sql
bucket_id = 'station-logos'
and (public.is_super_admin() or public.is_station_owner(public.p2_object_uuid_prefix(name)))
```

## `expense-receipts`

### `p2_expense_receipts_read` — `SELECT`

```sql
bucket_id = 'expense-receipts'
and (public.is_super_admin() or public.can_access_station(public.p2_object_uuid_prefix(name)))
```

### `p2_expense_receipts_owner_write` — `ALL`

`USING` et `WITH CHECK` :

```sql
bucket_id = 'expense-receipts'
and (public.is_super_admin() or public.is_station_owner(public.p2_object_uuid_prefix(name)))
```

## `exports`

### `p2_exports_read` — `SELECT`

```sql
bucket_id = 'exports'
and (public.is_super_admin() or public.can_access_station(public.p2_object_uuid_prefix(name)))
```

### `p2_exports_owner_write` — `ALL`

`USING` et `WITH CHECK` :

```sql
bucket_id = 'exports'
and (public.is_super_admin() or public.is_station_owner(public.p2_object_uuid_prefix(name)))
```

## `subscription-proofs`

### `p2_subscription_proofs_read` — `SELECT`

```sql
bucket_id = 'subscription-proofs' and public.p2_can_access_subscription_proof(name)
```

### `p2_subscription_proofs_owner_write` — `ALL`

`USING` et `WITH CHECK` :

```sql
bucket_id = 'subscription-proofs'
and (public.is_super_admin() or public.p2_object_uuid_prefix(name) = auth.uid())
```

## Privilèges du rôle `anon`

La création des policies dans l’interface ne modifie pas les privilèges de table.
Sur `erplavauto`, les anciens privilèges `anon` accordés par
`supabase_storage_admin` sont encore présents ; le connecteur `postgres` ne peut
pas les révoquer au nom du propriétaire (`grantor must be current user`). Pour
supprimer explicitement ces ACL, exécuter la commande suivante avec le rôle
propriétaire :

```sql
revoke all on storage.objects from anon;
```

La RLS de `storage.objects` reste active ; les policies ci-dessus ne ciblent que
`authenticated`. Le rôle `service_role` conserve son accès existant.

## Vérification dans le SQL Editor

Exécuter les deux requêtes séparément ; le résultat attendu est de huit
fonctions avec `pg_temp` en dernière position et huit policies (quatre `SELECT`,
quatre `ALL`).

```sql
select proname, proconfig
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'process_mobile_money_webhook', 'handle_new_auth_user',
    'can_access_support_ticket', 'protect_payment_intent',
    'claim_wave_webhook_event', 'protect_station_security_fields',
    'p2_object_uuid_prefix', 'p2_can_access_subscription_proof'
  )
order by proname;
```

```sql
select policyname, cmd
from pg_policies
where schemaname = 'storage' and tablename = 'objects' and policyname like 'p2_%'
order by policyname;
```

Pour distinguer les privilèges de table des accès effectifs :

```sql
select
  c.relrowsecurity as rls_active,
  has_table_privilege('anon', 'storage.objects', 'SELECT') as anon_table_grant,
  (select count(*) from pg_policies p
   where p.schemaname = 'storage' and p.tablename = 'objects'
     and p.roles && array['anon', 'public']::name[]) as anon_public_policies
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'storage' and c.relname = 'objects';
```

Sur `erplavauto`, l'état vérifié est `true`, `true`, `0` : le privilège de table
historique est présent, mais la RLS refuse la lecture anonyme. Après le `REVOKE`
propriétaire, le résultat attendu est `true`, `false`, `0`.
