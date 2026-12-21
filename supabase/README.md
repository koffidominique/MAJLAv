# Activation de la base de données Supabase (LavePro CI)

Le SDK `@supabase/supabase-js` est déjà installé et le client (`src/lib/supabase.ts`) est prêt.

## 1. Créer les tables et la sécurité RLS
1. Ouvrez votre projet dans [Supabase](https://supabase.com/dashboard).
2. Allez dans **SQL Editor** → **New query**.
3. Copiez-collez tout le contenu de `supabase/schema.sql` et cliquez sur **Run**.

## 2. Connecter vos clés d’environnement
Dans **Project Settings → API**, récupérez :
- **Project URL** (`VITE_SUPABASE_URL`)
- **anon public key** (`VITE_SUPABASE_ANON_KEY`)

Ajoutez ces deux variables dans vos secrets / fichier `.env` :
```env
VITE_SUPABASE_URL="https://VOTRE_PROJET.supabase.co"
VITE_SUPABASE_ANON_KEY="VOTRE_CLE_ANON_PUBLIQUE"
```

## 3. Promouvoir votre compte Webmaster (accès privé `#/webmaster`)
1. Créez votre compte dans **Authentication → Users** (ex. `koffimarvyn4@gmail.com`).
2. Exécutez cette requête dans le **SQL Editor** pour vous donner l’accès exclusif d’administration :
```sql
update public.profiles
set role = 'super_admin', status = 'active', plan = 'pro'
where email = 'koffimarvyn4@gmail.com';
```

Aucun bouton d’administration n’est affiché aux clients : l’espace webmaster s’ouvre uniquement via l’URL privée `/#/webmaster`.

## 4. Migration production (CRUD offline, LWW et Realtime)

Si le schéma initial a déjà été exécuté, réexécutez le bloc **MIGRATION PRODUCTION**
en bas de `schema.sql` (ou tout le script, qui est idempotent). Il ajoute :

- `local_id` pour rejouer les créations sans doublon et remplacer les IDs temporaires par les UUID Supabase ;
- `updated_at` avec un trigger PostgreSQL pour le last-write-wins ;
- les index de pagination/filtrage des tickets ;
- les abonnements Realtime `bays`, `wash_tickets`, `daily_tasks` et `support_messages` ;
- les accès des gérants et caissiers rattachés à un propriétaire.

La file IndexedDB journalise les créations, modifications et suppressions avec des
payloads complets. Les erreurs restent dans la file et peuvent être rejouées depuis
le panneau de synchronisation. En production, l'authentification utilise
uniquement Supabase Auth ; les données de démonstration ne sont pas incluses dans
le bundle de production.

Les tickets de l'écran **Tickets** utilisent `fetchSupabaseTicketPage` pour la
pagination et les filtres serveur (date, plaque, statut, moyen de paiement et
recherche), avec repli sur le cache local hors ligne.

## P1 — caisse, paie, gérants et Wave Business

La migration `supabase/p1_schema.sql` est aussi incluse à la fin de `schema.sql`.
Elle ajoute les sessions de caisse/Z, dépenses, paie, invitations, intentions de
paiement et les permissions RLS. Les clés de permission sont `canDeleteTickets`,
`canViewProfit`, `canManagePricing`, `canCloseCash` et `canManageTeam`.

Pour une installation déjà migrée qui utilise le catalogue **Formules & Tarifs**,
exécutez séparément `supabase/p1_advanced_schema.sql` après P1/P2. Cette migration
idempotente autorise les identifiants de formules personnalisés tout en conservant
les cinq formules historiques. Le schéma neuf inclut déjà ce format. Cette passe
de code ne l'exécute pas automatiquement sur Supabase.

### Mode espèces temporaire

`CASH_ONLY_PAYMENTS` est activé dans `src/constants.ts`. Les nouveaux tickets,
dépenses et versements de paie utilisent `cash`, et le Checkout Wave est masqué
dans l’interface. Les anciennes données et les adaptateurs Wave sont conservés
pour une réactivation ultérieure.

### Workflow d’abonnement espèces — provider uniquement

Les migrations `20261219210000_cash_subscription_workflow.sql`,
`20261219210100_cash_webhook_guard.sql`,
`20261219230000_cash_reference_security.sql` et
`20261219235900_owner_superadmin_cash_chat.sql` forment la chaîne à appliquer dans
cet ordre après relecture. **Ne jamais exécuter la première migration seule** :
elle conserve volontairement le schéma plaintext legacy nécessaire à la
conversion. La migration de sécurité a été appliquée à `erplavauto`
(`znmhpeejclxutbicndgo`) après relecture ; ne pas la rejouer. La migration du
chat Owner ↔ Super admin `20261219235900_owner_superadmin_cash_chat` a également
été appliquée à `erplavauto` (`znmhpeejclxutbicndgo`, version distante
`20261220071124`) ; ne pas la rejouer. Le cycle suivant est alors :

1. le owner crée une demande `pending` via `request_cash_subscription` ;
2. la même transaction crée un chat privé Owner ↔ Super admin dans Support et
   un message technique sans code pour le webmaster ;
3. le webmaster confirme l’encaissement et appelle l’opération `issue` de
   `cash-reference-transmission` : la référence protégée est émise, mais aucun
   code clair n’est renvoyé à React ;
4. une transmission distincte `transmit` envoie le code uniquement via un provider
   configuré (`sms`, `whatsapp` ou `email`) et enregistre sa confirmation ;
5. le owner saisit le code dans Abonnement pour activer le plan via
   `redeem_cash_subscription_reference` ;
6. le webmaster peut révoquer une référence non consommée ou refuser la demande.

Il n’existe plus de remise au comptoir ni de RPC de révélation du code. PostgreSQL
ne conserve que des empreintes et des chiffrements ; le code clair est manipulé
uniquement par la fonction Edge serveur pour le provider. Il n’est jamais stocké
dans les messages, notifications ou entrées d’audit. La clé
`cash_subscription_reference_server` doit être configurée dans Supabase Vault ;
la migration lit la vue `vault.decrypted_secrets` et refuse de fonctionner sans
clé valide. Les messages sont lisibles par leur owner ou par un webmaster actif,
et les tables de références sont réservées à `service_role`.

Le chat cash réutilise `support_tickets`/`support_messages`, avec une colonne
`subscription_request_id` et un index unique : il y a un seul fil par demande.
Le message initial ne contient ni code, ni référence de paiement, ni coordonnées.
Le trigger `trg_support_message_cash_guard` refuse aussi tout code de validation
dans un message support et lie l’expéditeur au compte authentifié. Les policies
RLS réservent ces fils cash à l’owner concerné et au super admin : les gérants et
cashiers ne héritent pas de l’accès au support d’équipe. L’owner peut répondre,
mais ne peut ni modifier ni supprimer le fil ; seul le super admin peut changer
son statut. La migration backfill les demandes cash existantes sans rejouer les
migrations historiques.

Les adaptateurs provider utilisent les secrets serveur `SMS_WEBHOOK_URL`,
`SMS_API_KEY`, `SMS_FROM`, `WHATSAPP_WEBHOOK_URL`/`WHATSAPP_API_KEY` (ou les
paramètres Meta), et `CASH_EMAIL_WEBHOOK_URL`/`CASH_EMAIL_API_KEY`. Ils ne doivent
jamais être exposés dans des variables `VITE_*`. Les webhooks Wave/Mobile Money
signés restent réservés à `service_role` et ignorent les demandes cash. Les
demandes non-cash conservent leur revue admin historique ; les écritures owner
restent limitées par les policies RLS.

Une version locale de `supabase/functions/wave-checkout/index.ts` est fournie
avec une garde cash-only fail-closed. Elle refuse l’appel avant toute
authentification, écriture REST ou appel Wave. **Cette version n’a pas été
déployée.** Sur `erplavauto`, la fonction distante `wave-checkout` a été
supprimée le 2026-12-19 après confirmation explicite pour la désactiver ; elle
n’apparaît plus dans la liste des Edge Functions. Les webhooks distants doivent
aussi être relus avant application de la garde cash.

Ne pas utiliser `supabase db push`. Toute application distante exige une
relecture des migrations, la confirmation explicite de la cible et d’un compte
admin réel, puis des tests dans une transaction annulable.

### Edge Functions déployées

- `wave-webhook` (JWT non requis, signature HMAC obligatoire) déduplique les
  événements et active Starter/Pro uniquement après un paiement confirmé.
- `manager-invite` accepte un JWT manuel pour le propriétaire et un mode public
  validé par jeton/email pour le magic link du destinataire, sans mot de passe local.
- `cash-reference-transmission` (JWT requis) : émission et transmission provider-only.
  Sur `erplavauto`, la clé Vault `cash_subscription_reference_server` est configurée,
  mais les providers SMS/WhatsApp/email ne sont pas encore configurés.

Dans **Edge Functions → Secrets**, configurez côté serveur :
`WAVE_API_KEY`, `WAVE_WEBHOOK_SECRET` et `APP_URL` (URL HTTPS publique de
l'application, sans slash final). Les valeurs `SUPABASE_URL`,
`SUPABASE_ANON_KEY` et `SUPABASE_SERVICE_ROLE_KEY` sont fournies par Supabase.
Configurez facultativement `WAVE_SIGNING_SECRET` si la signature des requêtes
Wave est activée. Sans `APP_URL`, les liens de Checkout et d’invitation sont
refusés plutôt que d’envoyer une redirection vers Supabase. Pour la version
locale de `wave-checkout`, `CASH_ONLY_PAYMENTS` absent ou différent de `false`
laisse Wave désactivé ; ne définir `false` que lors d’une réactivation explicite
coordonnée avec `CASH_ONLY_PAYMENTS` dans `src/constants.ts`.
Ne mettez jamais ces secrets dans `VITE_*` : ils ne doivent jamais être livrés au
navigateur.

Enregistrez dans le Wave Business Portal l'URL HTTPS :
`https://VOTRE_PROJET.supabase.co/functions/v1/wave-webhook`
et abonnez-vous à `checkout.session.completed` et
`checkout.session.payment_failed`. Le RPC `claim_wave_webhook_event` est réservé
au rôle `service_role` et empêche le double traitement des retries. Testez la signature, les doublons, les montants
et les retries avant la mise en production. Le lien WhatsApp du reçu est ouvert
par l'utilisateur ; aucune API d'envoi automatique WhatsApp/SMS n'est utilisée.

### Activation des abonnements

Le Checkout Wave exige une connexion. Les intentions et demandes Wave sont
gérées par le serveur ; elles ne sont pas rejouées comme de simples mutations
ERP locales. Les autres opérations P1 restent disponibles hors ligne et rejouées.

Les anciens formulaires de référence manuelle ont été retirés. Un client ne peut
pas passer de `free_trial` à `starter`/`pro` sans une demande validée. Le profil
est mis à jour par le webhook signé (montant, devise, session et référence
vérifiés), par la référence espèces à usage unique émise par le webmaster, ou par
la revue admin non-cash dont le comportement historique est conservé.


## P2 — notifications, flottes, exports et audit

Exécutez `supabase/p2_schema.sql` après `schema.sql` et `p1_schema.sql`. La
migration est idempotente et ajoute les tables `fleet_accounts`,
`fleet_invoices`, `audit_entries`, les colonnes de remise/retard des tickets,
les politiques RLS et leur publication Realtime. Les lectures P2 sont
optionnelles pendant la migration : une copie IndexedDB existante n'est pas
remplacée par une table distante absente.

Les exports CSV, Excel (classeur `.xls` compatible Excel/LibreOffice) et PDF
sont générés dans le navigateur. Les relevés flottes et les encaissements
manuels restent en espèces (`cash`).

### Journal global propriétaire / Webmaster

La vue `AuditLogView` est accessible depuis la navigation propriétaire et depuis
l’onglet **Journal d’audit** de la console Webmaster. Elle propose des filtres
par texte, action, station et période. Les gérants et caissiers conservent leur
audit stationnel existant.

Pour durcir la persistance, exécutez séparément et après relecture :
`supabase/migrations/20261219180000_p2_audit_log_owner_webmaster.sql`.
Cette nouvelle migration limite la lecture aux propriétaires de stations et au
webmaster, conserve l’ajout des événements par les équipes autorisées et retire
les droits de modification/suppression. Elle ne fait pas partie de la migration
historique `p2_notifications_fleets_audit` / `20261219164017` et n’est pas
exécutée automatiquement par cette passe de code.

### Notifications Web/PWA

Le centre de notifications surveille le stock, la fin d'essai J-2/J-0, les
tickets prêts depuis plus de 30 minutes, les réponses support et les factures
flottes en retard. Le service worker affiche les notifications locales et gère
les événements `push`/`notificationclick`.

Pour le push distant, configurez la clé publique VAPID dans
`VITE_VAPID_PUBLIC_KEY` et les secrets VAPID/gateway côté `send-notification`.
L'activation de Push conserve l'abonnement dans `localStorage` puis le synchronise
dans `push_subscriptions` pour l'utilisateur/station authentifiés. Les alertes
essaient le canal serveur `push` et retombent sur la notification PWA locale si
Supabase, le gateway ou un abonnement est indisponible ; le mode hors ligne et
l'historique local restent donc fonctionnels.

Les appels SMS/WhatsApp ne sont pas déclenchés automatiquement par cette interface.
Un propriétaire/webmaster peut les appeler avec `send-notification`, par exemple
pour un reçu (`kind=receipt`) ou une fin d'essai (`kind=trial_ending`), en fournir
le téléphone E.164 dans `to`. Les adaptateurs génériques restent configurables
sans Twilio ou Meta obligatoire.

## P0 — RLS station, intégrité et opérations atomiques

La migration incrémentale
`supabase/migrations/20261219182331_p0_rls_quotas_atomic_rpc.sql` se place après
les migrations historiques P1/P2. Elle ne les rejoue pas. Elle utilise
`public.can_access_station(station_id)` dans les policies des baies, laveurs,
tickets, stocks, clients flottes et tâches, tout en conservant les permissions
P1 de gestion d'équipe, de tarification et de suppression des tickets.

Elle garantit aussi les triggers `updated_at`, les index de station/plaque et
de tâches, ainsi que la FK `bays.current_ticket_id → wash_tickets.id` avec
`ON DELETE SET NULL`. Les quotas PostgreSQL sont alignés sur les formules :

| Formule | Baies | Gérants/caissiers |
| --- | ---: | ---: |
| Essai | 2 | 1 |
| Starter | 4 | 1 |
| Professionnel | illimité | 5 |

Les insertions de baies et de membres d'équipe sont sérialisées par verrous de
lignes pour éviter les dépassements sous concurrence.

### RPC disponibles

Les fonctions sont `security definer`, avec `search_path` figé, et sont exposées
uniquement au rôle `authenticated`. Elles vérifient l'identité et les droits dans
PostgreSQL ; le rôle `anon` ne peut pas les exécuter.

- `complete_wash_ticket(ticket_id uuid)` termine le ticket, libère la baie,
  met à jour les compteurs/commissions des laveurs et la fidélité par plaque.
  Un retry sur un ticket déjà terminé ne double pas ces effets. Elle renvoie un
  `jsonb` contenant `ticket`, `client_id` et `already_completed`.
- `redeem_free_wash(client_id uuid)` consomme un cycle de `free_wash_threshold`
  lavages et incrémente `free_washes_redeemed`. Elle renvoie la ligne client en
  `jsonb` et refuse un seuil non atteint.
- `review_subscription_request(request_id uuid, decision text, note text)` est
  réservée à `super_admin`. `decision` accepte `approved`/`rejected` (ainsi que
  `approve`/`reject`). Les demandes cash sont routées vers l’émission ou le refus
  de référence. Pour une demande non-cash, l’approbation et le refus conservent
  le comportement historique de la revue admin.
- `complete_onboarding(p_payload jsonb)` crée la station, les baies, les laveurs,
  les tâches, la demande d'abonnement facultative et le flag
  `profiles.onboarding_completed` dans une seule transaction. Le payload contient
  `user_id`, `station`, `bays`, `washers`, `tasks` et éventuellement `profile` et
  `subscription_request`. Les clés camelCase et snake_case sont acceptées. Une
  signature structurée est également disponible :
  `complete_onboarding(p_user_id uuid, p_station jsonb, p_bays jsonb, p_washers jsonb, p_tasks jsonb, p_subscription_request jsonb default null)`.
  Un retry retourne les identifiants existants sans dupliquer les enregistrements.

La migration `20261219182331` a été appliquée à `erplavauto`. Les tests P0 ont
été exécutés avec des utilisateurs temporaires dans des transactions annulées :
onboarding et retry, quotas, completion/retry de ticket, commissions, fidélité,
revue admin, FK et policies RLS. Aucun enregistrement de test n'a été conservé.

## P2 infrastructure — lot du 19 décembre 2026

### Migrations versionnées

Les migrations suivantes ont été appliquées au projet `erplavauto`
(`znmhpeejclxutbicndgo`) après relecture ; ne pas les rejouer :

| Version | Fichier | Contenu |
| --- | --- | --- |
| `20261219184539` | `migrations/20261219184539_p2_infrastructure.sql` | archive laveurs, livraisons, fonctions P2 et Realtime |
| `20261219184543` | `migrations/20261219184543_p2_pg_cron_extension.sql` | extension `pg_cron` |
| `20261219184555` | `migrations/20261219184555_p2_pg_cron_jobs.sql` | trois jobs planifiés |
| `20261219184559` | `migrations/20261219184559_p2_storage_buckets.sql` | quatre buckets privés |
| `20261219184856` | `migrations/20261219184856_p2_mobile_money_rpc.sql` | RPC transactionnelle de paiement |
| `20261219184951` | `migrations/20261219184951_p2_washer_archive_guard.sql` | protection des retries d'archive |

Le rejeu `20261220100000_p0_storage_rls_reapply.sql` est appliqué et vérifié
sur `erplavauto` (version distante `20261221161002`) : 8 policies `p2_*` et
2 fonctions helpers. Les buckets restent privés. Le rôle `postgres` ne peut
pas révoquer les anciens privilèges de table `anon` accordés par le propriétaire
Storage ; la RLS et l'absence de policy `anon` bloquent néanmoins l'accès.
Ne pas contourner ce droit avec `service_role`.

Le fichier historique `20261219180000_p2_audit_log_owner_webmaster.sql` n'a pas
été appliqué dans ce lot et ne doit pas être rejoué automatiquement sur
`erplavauto`. La migration distante `20261219175507` et les correctifs P1 sont
déjà la source de vérité. **Ne pas utiliser `supabase db push` sur ce projet
existant** : le dossier contient aussi des migrations historiques et locales non
appliquées. Appliquer uniquement une migration relue, par version, après avoir
vérifié `list_migrations`.

### Edge Functions et alias

État des fonctions sur `erplavauto` :

- `invite-manager` : logique canonical d'invitation avec `service_role` côté
  serveur ; `manager-invite` est l'alias utilisé par le frontend.
- `mobile-money-webhook` : HMAC Wave/Orange/MTN/Moov et appel de la RPC
  transactionnelle ; `wave-webhook` conserve l'alias Wave.
- `send-notification` : SMS, WhatsApp et Web Push avec adaptateurs configurables
  et journal `notification_deliveries`.
- `wave-checkout` : la version locale versionnée contient la garde cash-only,
  mais n’a pas été déployée. La fonction distante a été supprimée sur
  `erplavauto` le 2026-12-19 ; elle ne doit être réactivée qu’après une nouvelle
  confirmation explicite et une revue du workflow cash-only.

Les alias sont des proxies HTTP vers les fonctions canonical. Les webhooks ont
`verify_jwt=false` car ils sont authentifiés par HMAC ; `send-notification`
conserve `verify_jwt=true` et refait aussi la vérification utilisateur.

La RPC `public.process_mobile_money_webhook(text,text,text,jsonb)` est réservée
à `service_role`. Elle verrouille l'événement, vérifie la référence, le
provider, le montant, la devise, la session et la demande d'abonnement, puis
met à jour `payment_intents`, `subscription_requests` et `profiles` dans une
seule transaction. Un paiement déjà `succeeded` ne peut pas être rétrogradé.
Les références inconnues renvoient `retry` pour permettre un nouveau envoi du
même événement.

### Jobs planifiés

`pg_cron` utilise UTC, identique à l'heure d'Abidjan :

| Job | Plan | Action |
| --- | --- | --- |
| `p2_expire_free_trials` | `0 * * * *` | expiration horaire des essais terminés |
| `p2_archive_washer_counters` | `30 0 * * *` | archive puis reset des compteurs |
| `p2_daily_opening_tasks` | `0 6 * * *` | tâches d'ouverture quotidiennes |

L'archive utilise `current_date - 1`. Un retry ne réinitialise que les laveurs
dont l'archive a été réellement insérée dans la transaction ; une nouvelle
activité ne peut donc pas être effacée par une archive existante.

### Storage privé

Les buckets `station-logos`, `subscription-proofs`, `expense-receipts` et
`exports` sont privés, avec limites de taille et types MIME. Les clés doivent
commencer par l'UUID de station ou d'utilisateur attendu par les policies :

- `station-logos/{stationId}/...`
- `expense-receipts/{stationId}/...`
- `exports/{stationId}/...`
- `subscription-proofs/{userId}/...`

Les policies de lecture/écriture ont été réappliquées via
`20261220100000_p0_storage_rls_reapply.sql` et vérifiées (8 policies `p2_*`).
Le `REVOKE` des privilèges `anon` accordés par le propriétaire reste à effectuer
avec ce rôle si la suppression explicite des ACL est requise ; sans policy
`anon` ou `PUBLIC`, la RLS refuse déjà la lecture anonyme. Les exports PDF
restent privés ; ne pas les publier dans un bucket public.

### Notifications configurables

Aucun provider n'est imposé. Les adaptateurs génériques attendent un endpoint
HTTPS et une clé Bearer :

- SMS : `SMS_WEBHOOK_URL`, `SMS_API_KEY`, `SMS_FROM` ; payload
  `{to, from, message}`.
- WhatsApp générique : `WHATSAPP_WEBHOOK_URL`, `WHATSAPP_API_KEY`,
  `WHATSAPP_FROM` ; même contrat.
- WhatsApp Meta optionnel : `WHATSAPP_PROVIDER=meta`,
  `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN` et éventuellement
  `WHATSAPP_GRAPH_API_VERSION`.
- Web Push : `WEB_PUSH_API_URL`, `WEB_PUSH_API_KEY`, `VAPID_PUBLIC_KEY`,
  `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`. Le gateway doit être un service de
  confiance : il reçoit les clés VAPID nécessaire à la signature.

Seuls le propriétaire de station ou le webmaster peuvent demander SMS/WhatsApp
depuis une session utilisateur. Les clés privées et les secrets ne doivent
jamais être préfixés `VITE_`.

### Variables staging/production

Le projet Vercel utilise `production` pour la production et `preview` pour le
staging. Configurer séparément `VITE_SUPABASE_URL`,
`VITE_SUPABASE_ANON_KEY`, `VITE_VAPID_PUBLIC_KEY` et `VITE_APP_ENV` dans ces
deux cibles. Ne jamais mettre `SUPABASE_SERVICE_ROLE_KEY`, les secrets de
webhook ou les clés VAPID privées dans le frontend.

Comme `erplavauto` sert à la fois de staging et de production, les secrets Edge
de ce projet Supabase sont **project-wide** : ils ne peuvent pas être séparés
par les environnements Vercel. Les variables frontend sont séparées, mais les
identifiants providers Edge partagés doivent être choisis consciemment. Une
séparation stricte des credentials providers exige des fonctions/slugs ou des
projets Supabase distincts ; ne pas contourner cette limite avec une variable
choisie par l'appelant.

`vercel.json` est prêt pour Vite (`npm ci`, `npm run build`, sortie `dist`).
Le projet Vercel `service-auto` a été créé dans l'équipe existante et lié à
`koffidominique/service_Auto` (ID `prj_g3vE1VUneh28IgIYiw77tBAYDiBL`). Aucun
déploiement ni variable d'environnement n'a été créé automatiquement : le
connecteur Vercel indique `createDeployments=disabled`. `VITE_APP_ENV=staging`
est configuré pour `preview` et `VITE_APP_ENV=production` pour `production`.
Configurer les autres valeurs (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` et
`VITE_VAPID_PUBLIC_KEY`) directement dans Vercel pour ces deux cibles, puis faire
un déploiement staging avant production. Ne pas copier les secrets dans le chat.

### CI, tests et sauvegardes

La CI GitHub Actions exécute `npm ci`, lint, tests P1/Edge, bundles Edge, build
et `git diff --check`. Elle ne déploie pas les migrations.

Commandes locales :

```bash
npm run lint
npm run test:p1
npm run test:edge
bash scripts/check-edge-functions.sh
npm run build
git diff --check
```

Les scénarios SQL `tests/p2-infrastructure-runtime.sql`,
`tests/p2-mobile-money-runtime.sql` et `tests/p2-rls-runtime.sql` sont
transactionnels et font un `rollback`. Ils couvrent expiration, archive/retry,
tâches, jobs, buckets, Realtime, isolation RLS des archives/livraisons,
activation, doublons, montants incorrects et références tardives.

La sauvegarde quotidienne est dans `.github/workflows/backup.yml`. Elle est
désactivée tant que `vars.BACKUP_ENABLED` n'est pas `true`. Configurer dans les
secrets GitHub `SUPABASE_DB_URL` et `BACKUP_PASSPHRASE`, puis activer la
variable. Le dump est chiffré AES-256-CBC/PBKDF2 avant l'artifact GitHub ;
aucun dump SQL n'est commité. Les artifacts sont conservés 30 jours et doivent
être copiés vers un stockage externe chiffré pour une sauvegarde durable.
Tester la restauration sur staging avant toute restauration production.

L'intégration GitHub actuelle ne peut pas lire ou gérer les secrets/variables
Actions (`403 Resource not accessible by integration`). La variable et les deux
secrets doivent donc être configurés dans **GitHub → Settings → Secrets and
variables → Actions**, ou après reconnexion de GitHub avec la permission Actions.
La sauvegarde n'est pas activée tant que ces étapes ne sont pas terminées.

### Points à vérifier avant mise en production

- Les secrets `APP_URL`, `WAVE_WEBHOOK_SECRET`, les secrets Orange/MTN/Moov,
  SMS/WhatsApp et VAPID ne sont pas configurés par cette passe ; les définir
  uniquement dans les secrets Edge.
- L'endpoint de santé Realtime a répondu `db_connected: false` lors du contrôle,
  malgré un statut global healthy. Vérifier la connexion Realtime dans le
  dashboard avant de considérer les abonnements temps réel validés.
- Appliquer les policies Storage avec le rôle propriétaire et tester les four
  buckets avec deux utilisateurs/stations.
- Configurer le projet Vercel et ses variables `production`/`preview`, puis
  vérifier un déploiement staging avant production.
- Ne pas toucher au projet Supabase `ivoirepro-services`.
