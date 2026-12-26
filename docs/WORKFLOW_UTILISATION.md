# LavePro CI — Workflow simplifié et guide d’utilisation

## Objectif

L’interface doit aider l’équipe d’une station à exécuter les opérations quotidiennes sans devoir comprendre toute la profondeur de l’ERP. La navigation est donc regroupée par intention, tandis que les fonctions avancées restent accessibles sans être mises au même niveau que les actions courantes.

Cette évolution est une consolidation de l’interface : elle ne supprime aucune donnée métier, aucun rôle, aucune règle de plan et aucun mécanisme de sécurité.

## Parcours recommandé d’une station

### 1. Configuration initiale

1. Créer la station et renseigner ses coordonnées, sa ville, sa commune et ses horaires.
2. Créer uniquement les baies réellement disponibles.
3. Ajouter les laveurs et renseigner les informations utiles.
4. Définir les prestations, forfaits et prix par catégorie de véhicule.
5. Inviter le gérant et attribuer les permissions strictement nécessaires.

Les réglages de marque, messages clients, rapports avancés et options secondaires peuvent être complétés après le démarrage.

### 2. Journée opérationnelle

1. Ouvrir le tableau de bord pour consulter les alertes et l’activité.
2. Créer un ticket rapide ou scanner une plaque / un QR code.
3. Vérifier le véhicule, la prestation, le tarif et le montant net.
4. Affecter le ticket à une baie et à un laveur disponible.
5. Suivre l’avancement jusqu’au contrôle final.
6. Enregistrer l’encaissement après réception effective du paiement et remettre le reçu.
7. À la fin de la période, rapprocher les espèces et autres moyens de paiement, saisir les dépenses réelles puis clôturer la caisse.

### 3. Gestion et pilotage

- **Équipe** : laveurs, gérant, pointages, commissions et paie.
- **Clients** : fidélité et comptes professionnels / flottes.
- **Gestion** : catalogue de prestations, caisse journalière, finances et stocks.
- **Suivi & compte** : rapports, abonnement, support, audit et paramètres.

## Simplification de la navigation

Les rubriques Owner sont regroupées en cinq familles :

| Famille | Rubriques |
|---|---|
| Au quotidien | Tableau de bord, Tickets, Baies |
| Équipe | Équipe & Gérant, Présences, Commissions & Paie, Performance |
| Clients | Fidélité, Flottes |
| Gestion | Services & Prestations, Caisse journalière, Finances & stocks |
| Suivi & compte | Rapports, Abonnement, Support, Journal d’audit, Paramètres |

Sur mobile, les raccourcis principaux restent visibles en bas de l’écran et les autres rubriques sont accessibles dans le menu « Plus ».

## Chemins d’accès consolidés

- **Caisse** : la gestion de session, les dépenses et le rapprochement sont centralisés dans **Caisse journalière**. La page **Finances & stocks** reste destinée à l’analyse financière et au suivi des fournitures.
- **Prestations** : les services, forfaits, compatibilités, équipements, suppléments et grilles tarifaires sont gérés depuis **Services & Prestations**. Le sous-onglet redondant dans les paramètres est retiré.
- **Paramètres** : identité de marque, expérience client, stations, profil, sécurité et permissions restent dans cette zone.
- **Webmaster** : pilotage, clients/stations, paiements, support, catalogue, campagnes saisonnières et sécurité restent séparés de l’espace de la station.

La consolidation retire des chemins d’accès en double, pas les possibilités métier. Les onglets et contrôles financiers existants restent soumis aux permissions et plans configurés.

## Guide pratique contextuel

Un bouton **Guide** est disponible dans l’espace Owner et dans la console Webmaster. Il ouvre une boîte de dialogue accessible avec :

- une explication courte du module courant ;
- des étapes numérotées ;
- un conseil opérationnel ;
- une barre de progression ;
- les boutons **Précédent**, **Suivant** et **Terminer**.

Le guide de configuration initiale est également disponible dans l’assistant Onboarding. Le contenu est spécifique aux 17 rubriques Owner, aux 9 rubriques Webmaster et au parcours d’onboarding.

## Principes de sécurité et de fiabilité préservés

- Ne pas contourner les permissions Owner, gérant, caissier ou Webmaster.
- Ne pas marquer un ticket payé avant encaissement réel.
- Ne pas effacer ou réécrire l’historique pour corriger une anomalie ; utiliser les actions prévues.
- Conserver les reçus, les snapshots tarifaires, les données d’audit, les états de synchronisation et les traces de caisse.
- Garder le fonctionnement hors ligne et les règles de synchronisation.
- Ne pas remplacer les tarifs des stations par le catalogue global sans action explicite.

## Vérifications

Le test `tests/practical-guide.test.ts` contrôle que chaque route Owner et Webmaster dispose d’un guide et que chaque guide comporte des étapes non vides. Il est appelé par `npm run test:guide` et par la CI.

## Anomalies CI de référence constatées avant cette branche

Sur le commit `d2986d43eb103133b4b7086536770c08a8725359` de `main`, le 26 décembre 2026 :

- la vérification TypeScript, les tests métier exécutés par le job `verify` et le build passaient ;
- un test E2E de sauvegarde de la couleur d’accentuation échouait : le test attendait `#12ab34`, mais lisait `rose` ;
- le workflow de sauvegarde échouait lors de la conversion de la clé GPG en mode non interactif (`gpg: cannot open '/dev/tty'`).

Ces deux anomalies sont indépendantes de la refonte UX et doivent être corrigées et validées séparément.
