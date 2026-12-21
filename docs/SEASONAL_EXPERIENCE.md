# Seasonal Experience Engine

## Portée actuelle

Le moteur se monte dans `OwnerLayout`, uniquement pour l'application authentifiée des espaces Client/Professionnel. Il n'est pas monté sur l'accueil public, la connexion, les formulaires d'authentification ni le layout Webmaster/SuperAdmin. Dans le routeur MAJLAv actuel, ces surfaces utilisateur partagent le même shell ERP; les campagnes conservent néanmoins leurs cibles `client` et `professional` afin de les filtrer et d'étendre le routage plus tard sans refaire le moteur.

Le moteur utilise les presets locaux `christmas-premium`, `new-year-2027-premium` et `generic-premium`. Aucune donnée issue de Supabase n'est interprétée comme du code. Les effets sont une couche `pointer-events: none`; seuls les contrôles d'accessibilité et le panneau d'accueil reçoivent les interactions.

## Campagnes installées par la migration

`supabase/migrations/20261221180000_seasonal_experience.sql` installe :

- **Noël 2026** : `2026-12-21T00:00:00Z` inclus à `2026-12-28T00:00:00Z` exclu, fuseau `Africa/Abidjan`.
- **Nouvel An 2027** : débute exactement à `2026-12-28T00:00:00Z`, sans échéance automatique. Il reste actif jusqu'à sa suspension ou désactivation par le SuperAdmin.
- Séquence spéciale de Nouvel An programmée à `2027-01-01T00:00:00Z`, durée de 18 secondes, une fois par session.

Les valeurs par défaut sont insérées avec `ON CONFLICT DO NOTHING` : le rejeu ne remplace donc pas une programmation ensuite modifiée par le SuperAdmin. Les temps sont stockés en `timestamptz`; Abidjan étant UTC, les instants seedés correspondent aux heures locales indiquées.

## Architecture

- `types.ts`, `presets.ts`, `validation.ts` : contrat strict des campagnes, presets embarqués et plafonds sûrs (72 particules, bienvenue 30 s, séquence 30 s).
- `date-helpers.ts` : conversion des champs `datetime-local` vers UTC pour le fuseau choisi, contrôle des périodes semi-ouvertes et arbitrage déterministe (priorité, début récent, identifiant).
- `hooks/useSeasonalCampaign.ts` : TanStack Query + RPC Supabase, revalidation une minute et aux frontières de programmation, repli local de quatre heures au maximum, revalidation des dates même hors ligne.
- `components/SeasonalExperience.tsx` : neige, halo de lumière, confettis, feux d'artifice ponctuels, message de bienvenue, sequence 2027, pause quand la page est masquée et contrôle local « Effets ».
- `SeasonalCampaignManager.tsx` : interface d'administration intégrée à la route existante `/webmaster/seasonal`.

Aucune dépendance d'animation n'a été ajoutée : le projet réutilise Framer Motion pour la préférence de mouvement, CSS transform/opacity pour les effets, et TanStack Query déjà installé.

## Accès et sécurité Supabase

- Les tables `seasonal_campaigns` et `seasonal_experience_settings` activent RLS et ne sont lisibles/modifiables directement que par un SuperAdmin actif, via `public.is_super_admin()` et son profil actif.
- `get_seasonal_campaign()` est le seul accès runtime accordé aux utilisateurs authentifiés. Il renvoie uniquement les champs d'animation d'une campagne active (ou la prochaine campagne publiée) et n'expose pas les champs d'audit/administration.
- La fonction applique elle-même `global_enabled`, la pause globale, les statuts publiés et l'intervalle `start_at <= now() < end_at`. Le client ne fournit pas son horloge au RPC.
- Sans Supabase, sans campagne publique ou après expiration, le moteur reste caché et l'ERP continue de fonctionner.

## Administrer

1. Appliquer d'abord la migration horodatée, puis vérifier tables, RLS, policies et fonction RPC avec la checklist de `docs/MIGRATIONS.md`.
2. Ouvrir `/#/webmaster/seasonal` avec un compte dont le profil est SuperAdmin actif.
3. Utiliser **Désactiver tout** pour le kill switch, ou **Pause 1 h** pour une suspension temporaire. La pause prend fin sans tâche planifiée.
4. Créer Noël, Nouvel An ou une campagne personnalisée; renseigner dates/heures et fuseau, surfaces, priorité et preset. Le brouillon est privé.
5. Choisir **Prévisualiser sans publier** pour l'aperçu isolé; **Enregistrer le brouillon** ne publie pas.
6. Utiliser **Publier**, puis **Suspendre** ou **Archiver** selon le besoin. Les actions de publication/désactivation/suppression demandent une confirmation.
7. Les campagnes qui se chevauchent sont arbitrées en une seule campagne à la fois; l'ordre est priorité décroissante, puis début le plus récent, puis identifiant stable.

Le contrôle utilisateur « Effets » mémorise sa préférence localement. `prefers-reduced-motion` ou un appareil estimé peu puissant désactive les particules animées; les feux d'artifice sont limités à la séquence de Nouvel An et aucune animation n'ajoute de son.

## Vérification du frontend

Validation locale exécutée après l'intégration : `npm run test:seasonal` (15/15),
`npm run test:migrations` (8/8), `npm run lint`, `npm run build` et
`npm run test:e2e` (7/7, dont accès SuperAdmin simulé, chargement du tableau de
bord des campagnes et aperçu sans publication). Les tests E2E interceptent
Supabase et ne remplacent donc pas une connexion manuelle avec un compte réel.

## État d'application

La migration `20261221180000_seasonal_experience` a été appliquée à `erplavauto` (ref `znmhpeejclxutbicndgo`), version distante `20261221184149`, puis vérifiée : tables et RLS présentes, policies SuperAdmin-only en place, RPC accessible à `authenticated` mais pas à `anon`, campagnes seedées et services DB/REST/Auth/Storage sains. Le code source ne l'applique pas automatiquement; cette exécution a été manuelle via la procédure canonique. Le frontend a ensuite été déployé en production sur Vercel (commit `fd5980d5696cacc6d7efab681e35ffe8248d2cf2`), état `READY / PROMOTED`.
