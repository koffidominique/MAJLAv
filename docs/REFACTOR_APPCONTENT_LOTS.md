# Refactor d'AppContent par lots — état de référence et suivi

> Document de référence (Lot 1). Toute évolution de refactor s'appuie sur l'état décrit ici
> et sur la procédure de vérification ci-dessous. Ce document est mis à jour à chaque lot.

## 1. Objectif

Alléger `src/App.tsx` (1 619 lignes au démarrage) par extractions successives, **sans aucune
modification fonctionnelle**, dans l'ordre des lots défini par le mainteneur :

| Lot | Contenu | Statut |
|-----|---------|--------|
| 1 | Préparation et référence fonctionnelle (ce document, baseline, cartographie) | ✅ fait |
| 2 | Extraction de l'interface : `OwnerLayout`, `WebmasterLayout`, `OwnerNavigation`, `OwnerPageRenderer`, `AppModals` (pages et props inchangées) | ✅ fait |
| 3 | Extraction des hooks techniques (horloge, toast, session/storage, requêtes d'abonnement, pagination serveur des tickets, notifications) | ✅ fait |
| 4 | Extraction des actions métier par domaine (authentification, tickets, caisse, finances, stations, équipe, flotte, abonnements, administration) — déjà largement réalisée en Phase 1 | ✅ fait |
| 5 | `AppContent` devient un coordinateur léger (hooks, gardes, layouts) | ✅ fait |
| 6 | Vérification et stabilisation finale (TypeScript, build, routage, paiements, caisse, permissions, synchronisation hors ligne, parcours utilisateurs) | ✅ fait |

## 2. Règles en vigueur (non négociables)

1. **Aucune modification fonctionnelle** : règles métier, validations, permissions, calculs,
   messages et parcours utilisateurs restent strictement identiques. Les blocs extraits doivent
   être des recopies textuelles des JSX/logique existants.
2. **Transactions financières préservées** : appels RPC, clés d'idempotence, contrôles de
   doublons, écritures d'audit, ordre des opérations intacts.
3. **Mode hors ligne préservé** : IndexedDB, file de synchronisation, fusion de données,
   canaux Realtime non modifiés.
4. **Store existant conservé** : `useAppStore`, `useAppActions`, sélecteurs, mises à jour
   par domaine.
5. **Chargement paresseux conservé** : `React.lazy`, `Suspense`, chunks à la demande.
6. **Règles React respectées** : hooks uniquement au niveau supérieur, jamais dans des
   conditions ni dans des fonctions de rendu ordinaires (`renderOwnerShell` et
   `renderWebmasterShell` sont des fonctions de rendu appelées conditionnellement — elles ne
   doivent contenir **aucun hook**).
7. **Pas de nouvel « usine » central** : pas de `AppRuntime.tsx` géant, pas d'objet de
   dépendances « toute l'application » passé aux hooks extraits. Les composants extraits
   reçoivent des props **explicites et typées**, limitées à ce qu'ils rendent.
8. **Ordre strict des lots** : chaque lot est compilé et vérifié (`lint` + 14 suites de tests +
   `build`) avant de passer au suivant, puis committé sur la branche de session
   `arena/94398dd7-majlav` (jamais une autre branche).

## 3. État de référence (baseline Lot 1)

Mesuré le 2026-12-20 sur `arena/94398dd7-majlav` (base `098ba09`, merge de la PR #1) :

- `npm run lint` (`tsc --noEmit`) : **0 erreur**
- `npm run test:*` (14 suites) : **77 tests, 0 échec** (la mention « 79 » initiale était une
  erreur d'addition : la somme des décomptes par suite du baseline vaut 77, revérifiée par
  `git stash` + rejeu sur le commit de référence)
- `npm run build` : **OK**
- `src/App.tsx` : **1 619 lignes**
- Arbre de travail propre.

### 3.1 Structure de `src/App.tsx` au démarrage (bornes 1-based)

| Section | Lignes |
|---------|--------|
| Imports (lazys + librairies + composants) | 1–62 |
| Module scope (lazy views/modals, constantes, utilitaires `saveSessionToIDB`/`loadSessionUserId`/`SESSION_KEY`/`isUuid`/`generateId`/`buildNotifications`/`fetchSupabaseTicketPage`/`signOutFromSupabase`/`cacheCashSubscriptionFetch`) | 64–168 |
| `AppContent` : débuts, sélecteurs store, bridge `useDatabaseSyncBridge` | 170–261 |
| Effets & sélecteurs de requête : horloge, toast auto-dismiss, listener storage/session, requêtes d'abonnement (+ invalidation), effet `selectedOffer`, pagination serveur des tickets | 263–384 |
| `usePermissions` | 386–397 |
| `notifications` (dérivé `buildNotifications`) | 395 |
| Actions métier (hooks de domaine Phase 1) : auth 410 · onboarding 425 · caisse 436 · settings 451 · équipe 477 · abonnement 494 · ticket 519 · bay 547 · fidélité 561 · tâche 573 · inventaire 586 · flotte 598 · support 612 · admin webmaster 627 · invitations 637 | 399–643 |
| Réf. `inFlightFinanceRef` (caisse + ticket) | 645–649 |
| Early returns (non connecté, vérification e-mail, reset mot de passe, invitations, mentions) | 661–743 |
| `renderAuthFallback` / `renderWebmasterFallback` / gardes webmaster | 745–785 |
| `renderWebmasterShell` (chrome + `SuperAdminWorkspace` + toast) | 787–875 |
| `renderOwnerShell` : état d'écran + retry | 877–899 |
| `navItems` | 901–917 |
| Shell owner JSX : racine MotionConfig, sidebar desktop, drawer mobile, header, barres offline/essai, `<main>` + vues, `UrgentTasksStack`, `MobileBottomNav`, `Suspense` + 4 modales, `PowerUpToast` | 919–1557 |
| `renderOnboardingFallback` | 1559–1574 |
| Gardes finaux (webmaster, onboarding) | 1576–1617 |

### 3.2 Hooks de domaine extraits en Phase 1 (inchangés par les lots 2–5)

`src/hooks/` : `useAuthActions`, `useOnboardingAction`, `useCashActions`, `useSettingsActions`,
`useTeamActions`, `useSubscriptionActions`, `useTicketActions`, `useBayActions`,
`useLoyaltyActions`, `useTaskActions`, `useInventoryActions`, `useFleetActions`,
`useSupportActions`, `useWebmasterAdminActions`, `useInvitesActions`, `useDatabaseSyncBridge`
(+ `appDeps.ts`, `useOfflineSync`, `useIdbHydration`, `useServerQuery`, `useNotifications` —
ce dernier est la synchronisation des **notifications push**, à ne pas confondre avec la valeur
dérivée `notifications` de l'écran owner).

### 3.3 Ordre d'appel des hooks dans `AppContent` (à préserver)

`useAppStore` ×6 → `useAppActions` → `useOfflineSync` → `useIdbHydration` →
`useDatabaseSyncBridge` → **Lot 3** : `useLiveClock` → `useAutoDismissToast` →
`useSessionStorageListener` → `useSubscriptionWorkflowQueries` → `useTicketServerPaging` →
sélecteurs (`plan`, stations…) → `usePermissions` → `useOwnerNotifications` → 16 hooks
d'actions (auth 410 · onboarding · caisse · settings · équipe · invitations · abonnement ·
ticket · bay · fidélité · tâche · inventaire · flotte · support · webmaster-admin). Aucun
hook n'est ajouté/supprimé conditionnellement. `AppContent` ne contient plus aucun
`useEffect` : ils vivent dans les hooks techniques ci-dessus.

## 4. Procédure de vérification (chaque lot)

```bash
npm run lint                      # tsc --noEmit, 0 erreur
for t in p1 edge cash financial:rpc financial:calc reports validation exports \
         fleet mapper routing offline cash:postgres financial:postgres; do
  npm run test:$t || echo "ECHEC $t"
done                              # 79 tests, 0 échec
npm run build                     # OK
git diff --stat                   # périmètre attendu seulement
git commit -m "refactor(app): <lot> ..."
```

Points de vigilance :
- Un échec d'installation (`node_modules` absent) fausse les comptes : vérifier que `tsc`
  s'exécute réellement avant de conclure « 0 erreur ».
- Après chaque extraction, comparer le JSX déplacé au JSX d'origine (recopie textuelle,
  seuls les identifiants deviennent des props).
- `renderOwnerShell` / `renderWebmasterShell` restent des fonctions de rendu sans hooks.

## 5. Journal d'avancement

- **Lot 1** (2026-12-20) : baseline verte (tsc 0, 77/77, build OK, App.tsx 1 619 lignes),
  cartographie des sections et des dépendances, présent document.
- **Lot 2** (2026-12-20) : ✅ extraction de l'interface.
  - Nouveaux fichiers : `src/components/OwnerNavigation.tsx` (242 l., exporte
    `OWNER_NAV_ITEMS` + variante desktop/mobile), `OwnerLayout.tsx` (232 l., chrome owner
    complet avec slots `children` et `overlays`), `OwnerPageRenderer.tsx` (551 l., 18 vues
    lazy + `QueryBoundary`/`PageStage`, props typées par domaine via
    `ReturnType<typeof useXActions>`), `WebmasterLayout.tsx` (90 l.), `AppModals.tsx`
    (124 l., 4 modales lazy + `PowerUpToast`), `AppChunkFallback.tsx` (7 l., partagé).
  - `src/App.tsx` : **1 619 → 1 009 lignes** ; gardes et early returns inchangés ;
    `renderOwnerShell`/`renderWebmasterShell` restent des fonctions de rendu sans hooks.
  - Vérifications : tsc 0 erreur ; 77/77 tests ; build OK ; **16/16 blocs JSX comparés
    textuellement à l'original (`git show HEAD:src/App.tsx`) — recopies identiques** ;
    imports inutilisés purgés ; `package-lock.json` inchangé.
  - Les lazy des vues/modales se déplacent dans les composants qui les rendent (chunks
    identiques, `React.lazy` conservé).
- **Lot 6** (2026-12-20) : ✅ vérification et stabilisation finale.
  - `npx tsc --noEmit` : 0 erreur ; 14 suites : **77 pass / 0 fail** ; `npm run build` : OK
    (63 chunks — chargement paresseux intact).
  - Aucun hook dans `renderOwnerShell` / `renderWebmasterShell` / les fonctions de repli ;
    aucun hook conditionnel dans `AppContent` (vérification scriptée).
  - Périmètre global (baseline `098ba09` → `HEAD`) : **exactement 15 fichiers** — 1 doc,
    `App.tsx`, 7 composants créés, 6 hooks techniques créés. `src/store/`, `src/router/`,
    `usePermissions`, `useDatabaseSyncBridge` et les 16 hooks métier : **aucune
    modification** (règles 2, 3, 4 respectées par construction).
  - Recettes de paiement/caisse/permissions/hors ligne : couvertes par les suites
    `cash`, `financial:rpc`, `financial:calc`, `financial:postgres`, `cash:postgres`,
    `validation`, `offline`, `routing` (77/77).
  - Bilan : `src/App.tsx` **1 619 → 893 lignes (−45 %)**, sans changement fonctionnel.

- **Lot 5** (2026-12-20) : ✅ `AppContent` est un coordinateur léger.
  - Nouveau fichier `src/components/PublicFallbacks.tsx` (230 l.) : `FallbackFrame`
    (MotionConfig + Suspense + PowerUpToast, chrome commun) + 8 écrans de repli :
    `ResetPasswordFallback`, `EmailVerificationFallback`, `ManagerInviteFallback`,
    `LegalFallback`, `LandingFallback`, `AuthFallback`, `WebmasterFallback`,
    `OnboardingFallback`. Les 8 lazy associés (AuthScreen, ResetPasswordView,
    EmailVerificationView, ManagerInviteView, LegalView, LandingPage, WebmasterGate,
    OnboardingWizard) y déménagent ; App ne garde que le lazy `SuperAdminWorkspace`.
  - Renommages de props documentés (JSX identique sinon) : `inviteToken` → `token`,
    `legalSection` → `initialSection`, et les fermetures `initialMode` / `onBack` /
    `onBackToClient` calculées au point d'appel.
  - Imports purgés (10) : `Suspense`, `MotionConfig`, `PowerUpToast`,
    `AppChunkFallback`, `saveSessionToIDB`, `isUuid`, `signOutFromSupabase`,
    `useServerQuery`, `erpQueryKeys`, `buildNotifications`.
  - `App.tsx` : 931 → **893 lignes** (−45 % face au baseline 1 619). Structure finale :
    état/sélecteurs → bridge → 6 hooks techniques → permissions → notifications →
    16 hooks de domaine → replis publics → shells webmaster/owner → gardes.
  - Vérifications : tsc 0 ; 77/77 tests ; build OK ; 7/7 JSX de repli comparés
    identiques (normalisés).

- **Lot 4** (2026-12-20) : ✅ audit de couverture des actions métier — aucune extraction
  supplémentaire nécessaire. `grep "const handle"` dans `App.tsx` : **0 handler défini localement** ;
  aucun appel `.rpc(` / `supabase.*` ni `appActions.update*()` exécuté dans le composant (les
  `update*` ne sont que des alias passés en dépendances aux hooks). Couverture par domaine :
  | Domaine | Hook | Handlers |
  |---|---|---|
  | Authentification | `useAuthActions` | 10 |
  | Onboarding | `useOnboardingAction` | 1 |
  | Caisse journalière | `useCashRegisterActions` | 4 |
  | Stations / tarifs / profil | `useStationSettingsActions` | 7 |
  | Équipe & gérant | `useTeamActions` | 6 |
  | Invitations gérant | `useManagerInviteActions` | 5 |
  | Abonnements & Wave/cash | `useSubscriptionWorkflowActions` | 11 |
  | Tickets | `useTicketActions` | 11 |
  | Baies | `useBayActions` | 3 |
  | Fidélité | `useLoyaltyActions` | 4 |
  | Tâches | `useTaskActions` | 4 |
  | Inventaire / stocks | `useInventoryActions` | 3 |
  | Flotte & facturation | `useFleetActions` | 3 |
  | Support | `useSupportActions` | 6 (dont réponses webmaster) |
  | Administration webmaster | `useWebmasterAdminActions` | 2 (+ mdp webmaster via settings) |
  | Synchronisation | `useDatabaseSyncBridge` | 5 |
  Restent dans `AppContent` uniquement : sélecteurs du store, alias d'actions
  (`updateFinance = appActions.updateFinance`, …), dérivés d'affichage (`auditTicket`,
  `receiptTicket`, `plan`, `canCollectPayment`), `fireToast` (UI), `setActiveTab`
  (navigation) et `retryScreen` (retry de requête écran) — ni règle métier, ni transaction.

- **Lot 3** (2026-12-20) : ✅ extraction des hooks techniques.
  - Nouveaux hooks : `useLiveClock`, `useAutoDismissToast`, `useSessionStorageListener`,
    `useSubscriptionWorkflowQueries` (messages + références, invalidation Realtime, offre
    par défaut selon le plan), `useTicketServerPaging` (mode serveur + requête de page +
    fusion sans file), `useOwnerNotifications` (dérivé `buildNotifications` — distinct du
    hook push existant `useNotifications.ts`).
  - Seuls renommages de paramètres par rapport aux corps d'origine (vérifiés
    textuellement) : `offlineSync.isOnline` → `isOnline` (2 hooks) et
    `db.subscriptionRequests` → `subscriptionRequests` (dans la liste de dépendances de
    l'effet d'invalidation). Ordre des effets d'origine préservé.
  - `App.tsx` : 1 009 → **931 lignes**, plus aucun `useEffect` dans `AppContent`.
  - Vérifications : tsc 0 ; 77/77 tests ; build OK ; corps extraits comparés
    identiques (avec les 3 renommages documentés) ; imports purgés.
- **Lot 3** : _(à faire)_
- **Lot 4** : _(à faire)_
- **Lot 5** : _(à faire)_
- **Lot 6** : _(à faire)_
