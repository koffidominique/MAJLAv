# Procédures de migration — Supabase

Procédure canonique pour créer, appliquer et vérifier les migrations de la base
`erplavauto` (ref `znmhpeejclxutbicndgo`). Elle couvre les deux systèmes
présents dans le dépôt et fixe la checklist de vérification post-application,
devenue obligatoire après l'incident « migration enregistrée mais absente »
(`p2_storage_rls`, voir §5).

## 1. Les deux systèmes du dépôt

| Système | Emplacement | Rôle |
|---|---|---|
| **Legacy (racine)** | `supabase/schema.sql`, `p1_schema.sql`, `p2_schema.sql`, `p1_advanced_schema.sql` | Scripts idempotents complets/incrémentaux, nés avant le système horodaté. Ils correspondent aux 10 premières migrations du live (`initial_lavepro_schema`, `p1_station_operations_wave`, …). **Ne plus les étendre** : ils restent pour la restauration de référence. |
| **Horodaté (canonique)** | `supabase/migrations/ YYYYMMDDHHMMSS_slug.sql` | Toute évolution de schéma à partir de maintenant. Appliqué via l'outil `create_migration` du connecteur Supabase ou l'éditeur SQL du dashboard. |

## 2. Convention de nommage (fichiers horodatés)

```
YYYYMMDDHHMMSS_pX_slug.sql
```

- **14 chiffres horodatés** (UTC) : date+heure de création, prefixe de tri.
- **`pX_` facultatif** : `p0` = sécurité/intégrité, `p1` = métier, `p2` = infrastructure — comme l'existant.
- **`slug`** : minuscules, chiffres, underscores uniquement.
- Exemple : `20261221000000_p0_add_receipt_index.sql`.

Règles absolues :
- **Jamais renommer** un fichier déjà appliqué (son nom est la clé d'application).
- **Jamais réordonner ni supprimer** un fichier appliqué.
- **Jamais modifier** un fichier appliqué ; on n'écrit que de nouveaux fichiers.
- L'ordre d'application = **ordre chronologique strict du nom de fichier**.

## 3. Créer et appliquer une migration

1. Écrire le SQL dans un **nouveau** fichier `supabase/migrations/<stamp>_<slug>.sql`
   — contenu **idempotent** (`create or replace`, `drop … if exists`,
   `add column if not exists`) pour tolérer les rejeux.
2. L'appliquer sur le live via le connecteur Supabase :
   `create_migration(project_ref, name = <nom de fichier sans .sql>, query = <contenu>)`.
   - `create_migration` exécute et enregistre la version ; **un échec est
     censé être annulé** — mais l'enregistrement peut exister malgré tout :
     c'est exactement ce qui est arrivé à `p2_storage_rls` (§5).
   - **Fichier > ~50 Ko** : découper en N `create_migration` successifs dans
     l'ordre (précedent : `p0_financial_integrity_and_rls.sql` → versions live
     `p0_financial_integrity_part1` … `_part4`).
3. **Exécuter la checklist §4. C'est obligatoire.**
4. Comitter le fichier avec le code qu'il accompagne.

## 4. Checklist post-application (obligatoire)

Toutes les requêtes passent par `execute_query` sur `znmhpeejclxutbicndgo`.

```sql
-- (a) La version est enregistrée :
--     list_migrations → la nouvelle version y figure.

-- (b) Le contenu EST dans la base (leçon §5) :
SELECT count(*) AS nb_tables_sans_rls
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind = 'r'
  AND NOT c.relrowsecurity AND c.relname NOT LIKE 'pg_%';   -- attendu : 0

SELECT count(*) AS nb_policies_public
FROM pg_policies WHERE schemaname = 'public';               -- attendu : ≥ 88

SELECT count(*) AS nb_policies_storage
FROM pg_policies WHERE schemaname = 'storage';              -- attendu : ≥ 8 après p2_storage_rls

SELECT count(*) AS nb_vues_invoker
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind = 'v'
  AND coalesce(c.reloptions::text,'') LIKE '%security_invoker=true%';  -- attendu : = nb de vues
```

- (c) Si la migration crée des objets précis (fonctions, policies, index) :
  vérifier leur existence **par nom**.
- (d) `get_project_health(services: ['db','rest','auth','storage'])` → `ok`.

Toute divergence entre « enregistré » et « présent » = **drift** : corriger par
une nouvelle migration idempotente (ne jamais réécrire l'histoire), puis
rejouer la checklist.

## 5. Incident de référence — `p2_storage_rls` (2026-12-20)

Le fichier `20261219190060_p2_storage_rls.sql` figure dans `list_migrations`
(version `20261219190060`) alors que **son contenu est absent de la base** :
les fonctions `p2_object_uuid_prefix` / `p2_can_access_subscription_proof`
et les 8 policies `storage.objects` n'existaient pas. Cause probable :
échec de `create policy` sur `storage.objects` (propriétaire
`supabase_storage_admin`) avec enregistrement de la version malgré
l'annulation. Conséquence : buckets privés en deny-all total (aucun accès
client possible), sans erreur visible. **La checklist §4 aurait détecté le
drift le jour de l'application.**

**Statut de la correction (2026-12-21)** : le rejeu
`20261220100000_p0_storage_rls_reapply.sql` est enregistré sur `erplavauto`
(version distante `20261221161002`). Les 8 policies `p2_*` (4 `SELECT`, 4
`ALL`) et les 2 fonctions helpers sont vérifiées dans la base. La RLS était
déjà active : l'instruction inconditionnelle `alter table … enable row level
security` a renvoyé `must be owner of table objects` sous `postgres`, mais les
`create policy` et `drop policy` ont réussi séparément. Le rejeu distant a donc
conservé la RLS existante sans réexécuter cet `ALTER`.

Le `REVOKE` des privilèges de table `anon` accordés par
`supabase_storage_admin` reste réservé au propriétaire : le connecteur ne peut
pas révoquer au nom de ce rôle (`grantor must be current user`). Les quatre
buckets restent privés ; aucune policy ne cible `anon` ou `PUBLIC`, et une
sonde `set role anon` a confirmé qu'aucun objet n'est lisible. Voir
`docs/STORAGE_POLICIES_DASHBOARD.md` pour le `REVOKE` et les vérifications.

## 6. Carte fichier ↔ historique live (2026-12-20)

Versions live créées **sans fichier** dans le dépôt (système legacy) :

| Version live | Nom live | Source dépôt |
|---|---|---|
| 20261219160054 | `initial_lavepro_schema` | `supabase/schema.sql` |
| 20261219160059 | `enforce_local_id_uniqueness` | legacy (dans `p2_schema.sql`) |
| 20261219160319 | `share_support_with_team` | legacy (dans `schema.sql`) |
| 20261219162344 | `p1_station_operations_wave` | `supabase/p1_schema.sql` |
| 20261219162657 | `p1_wave_webhook_idempotency` | legacy |
| 20261219162705 | `p1_wave_webhook_processed_at_nullable` | legacy |
| 20261219162808 | `p1_security_field_guards` | legacy |
| 20261219164017 | `p2_notifications_fleets_audit` | `supabase/p2_schema.sql` |
| 20261219175450 | `p1_advanced_pricing_catalog` | `supabase/p1_advanced_schema.sql` |
| 20261219175507 | `p2_audit_log_owner_webmaster` | (refait par fichier `180000`) |

Fichiers `supabase/migrations/` appliqués avec un ** nom de version différent
du nom de fichier** (délai ou découpage) :

| Fichier | Version(s) live |
|---|---|
| `20261219180000_p2_audit_log_owner_webmaster` | 20261219220737 (nom complet du fichier) |
| `20261219210000_cash_subscription_workflow` | 20261219220953 |
| `20261219210100_cash_webhook_guard` | 20261219221009 |
| `20261219230000_cash_reference_security` | 20261220062425 |
| `20261219235900_owner_superadmin_cash_chat` | 20261220071124 |
| `20261220000100_p0_financial_integrity_and_rls` | 20261221024415 → 024740 (`_part1`…`_part4`, découpage 4×) |
| `20261220000200_p1_phase1_block_direct_payment` | 20261221024831 (nom sans horodatage) |
| `20261220100000_p0_storage_rls_reapply` | 20261221161002 (nom complet du fichier) |
| `20261221130000_team_granular_permissions` | 20261221170816 (nom complet du fichier) |

Les autres fichiers : version live = horodatage du fichier, nom = slug. La migration de permissions équipe a été appliquée et vérifiée sur `erplavauto` le 2026-12-21 : fonctions/RPC et triggers présents, 0 tables publiques sans RLS, 88 policies publiques, 8 policies Storage, 7/7 vues `security_invoker`; services DB, REST, Auth et Storage sains.

## 7. Seasonal Experience Engine (migration ajoutée au dépôt)

`supabase/migrations/20261221180000_seasonal_experience.sql` ajoute les tables
`seasonal_campaigns` / `seasonal_experience_settings`, leurs policies RLS
SuperAdmin-only, le RPC runtime `get_seasonal_campaign()` et les seeds Noël 2026
et Nouvel An 2027. La migration est versionnée dans le checkout; **ne pas
considérer qu'elle est appliquée au projet distant tant que `create_migration`
n'a pas été exécuté et que la checklist ci-dessous n'a pas été vérifiée**.

Après application, vérifier les deux tables, `relrowsecurity`, les policies
`seasonal_*`, les privilèges accordés à `authenticated`, l'exécution autorisée du
RPC pour `authenticated` et l'absence d'accès direct aux tables pour un rôle non
SuperAdmin. Le RPC ne doit renvoyer qu'une campagne publiée dans la fenêtre
semi-ouverte, ou la prochaine campagne programmée; ses champs ne contiennent pas
les colonnes d'audit internes. Voir `docs/SEASONAL_EXPERIENCE.md` pour la
configuration et l'administration.

**Application et vérification (2026-12-21)** : appliquée sur `erplavauto`
(ref `znmhpeejclxutbicndgo`), version distante `20261221184149`, nom
`20261221180000_seasonal_experience`. La version est visible dans
`list_migrations`; les deux tables existent avec RLS activée, les deux policies
SuperAdmin-only sont présentes, le RPC est exécutable par `authenticated` et
refusé à `anon`, les deux campagnes seeds et le réglage global sont présents,
et les services DB/REST/Auth/Storage sont sains. Le frontend a ensuite été
publié sur Vercel en production depuis le commit `fd5980d` (déploiement READY /
PROMOTED).

## 8. Restauration (voir aussi Phase 4)

- **Drill de restauration de schéma** : reproduire la chaîne complète sur un
  projet jetable (`schema.sql` → `p1_schema` → `p2_schema` →
  `p1_advanced_schema` → tous les fichiers horodatés dans l'ordre) puis
  comparer (tables, policies, fonctions) au live. Procédure exécutée le
  2026-12-20 — voir `docs/AUDIT_ET_EXPLOITATION.md` §Phase 4.
- **Sauvegardes** : daily backups (plan Pro) et PITR (add-on payant) se
  gèrent dans le dashboard Supabase → Settings → Backups. Aucune API
  connecteur ne permet de les activer ni de les lister.

## 9. Catalogue de services, forfaits, équipements et snapshots tickets (versionné localement)

`supabase/migrations/20261222150000_p1_service_catalog_and_ticket_snapshots.sql`
ajoute de manière **additive et idempotente** :
- Les colonnes optionnelles de snapshot sur `public.wash_tickets` (`vehicle_meta`,
  `package_id`, `package_tier`, `package_name`, `amount_paid`, `service_items`,
  `supplements`, `pricing_catalog_version`) sans altérer les prix historiques.
- La catégorie véhicule `truck` dans la contrainte `wash_tickets_vehicle_type_check`
  et dans la vue de compatibilité `public.service_formulas` (`security_invoker = true`) ;
  les 5 catégories historiques sont conservées.
- La table `public.global_service_catalog` (RLS activée : lecture `authenticated`,
  écriture SuperAdmin actif uniquement, `service_role` autorisé).
- La table `public.station_equipments` (RLS activée : lecture membres de station
  via `can_access_station`, écriture propriétaire via `is_station_owner`, permission
  `canManagePricing` ou SuperAdmin, `service_role` autorisé).
- Le gel des colonnes de snapshot (`amount_paid`, `package_id`, `package_tier`,
  `package_name`, `service_items`, `supplements`, `pricing_catalog_version`) dans
  `public.protect_paid_wash_ticket()` pour tout ticket déjà payé hors RPC financière.
- La mise à jour atomique de `amount_paid = v_pay_amount` dans
  `public.pay_wash_ticket(...)` (toujours espèces uniquement, idempotente, `search_path = public, pg_temp`).

Compatibilité de déploiement progressif (rolling migration) : tant que cette
migration n'est pas appliquée sur le projet Supabase distant, `supabaseSyncRepository`
retire automatiquement les 8 colonnes optionnelles de snapshot en cas d'erreur
`PGRST204` / `42703` et réessaie la synchronisation du ticket sans bloquer la file
hors ligne.

**Statut : versionnée localement, NON encore appliquée sur le projet Supabase
distant.** Avant toute mise en production, exécuter `create_migration` puis la
checklist §4 et vérifier :
- La présence des 8 colonnes sur `public.wash_tickets` et de `'truck'` dans
  `wash_tickets_vehicle_type_check` et `public.service_formulas`.
- `relrowsecurity = true` sur `global_service_catalog` et `station_equipments` et
  les policies `global_service_catalog_*` / `station_equipments_*`.
- `security_invoker=true` sur `public.service_formulas`.
- L'absence de `anon` sur `pay_wash_ticket` et l'écriture de `amount_paid` lors d'un
  encaissement de test.
- La santé des services DB, REST, Auth et Storage.

