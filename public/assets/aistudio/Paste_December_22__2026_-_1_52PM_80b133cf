# PROMPT MASTER — MAJLAv
## Refonte et évolution du moteur de services, prestations, forfaits et tarification personnalisée

**Projet cible :** https://github.com/koffidominique/MAJLAv.git

**Mission :** concevoir et implémenter un système professionnel, évolutif et entièrement personnalisable de gestion des prestations de lavage automobile pour les stations de lavage en Côte d'Ivoire.

**Environnement technique existant :**
- React 19
- TypeScript
- Tailwind CSS 4
- Supabase / PostgreSQL
- Supabase Auth
- Framer Motion
- React Hook Form
- Zod
- Architecture PWA avec prise en charge du fonctionnement hors ligne et de la synchronisation.

**Devise :** XOF / FCFA  
**Marché initial :** Abidjan, Côte d'Ivoire.  
**Langue principale :** français.

---

# 1. OBJECTIF GÉNÉRAL

Tu es un architecte logiciel senior, expert en React, TypeScript, PostgreSQL, Supabase, ERP et conception de solutions SaaS multi-tenant.

Tu dois intervenir directement dans le dépôt MAJLAv.

L'objectif est de transformer le système actuel de gestion des formules et des tarifs en un véritable moteur métier de gestion des prestations automobiles.

Le système doit permettre :

1. Au SuperAdmin de gérer un catalogue global de prestations de référence.
2. À chaque propriétaire de station (Owner) de personnaliser entièrement son propre catalogue.
3. À chaque station de créer ses propres prestations.
4. À chaque station de créer ses forfaits Standard, Premium et Prestige.
5. De définir des tarifs différents en fonction des catégories de véhicules.
6. De gérer les prestations supplémentaires indépendamment des forfaits.
7. De déterminer automatiquement les prestations accessibles en fonction du véhicule sélectionné.
8. De gérer les équipements disponibles dans chaque station.
9. De générer des tickets et reçus détaillés avec un historique financier fiable.
10. De conserver intégralement les fonctionnalités existantes de MAJLAv.

**Il ne s'agit pas de créer une application indépendante. Il faut faire évoluer intelligemment l'application existante.**

---

# 2. RÈGLES ABSOLUES AVANT TOUTE MODIFICATION

Avant de commencer le développement :

- Analyser intégralement l'architecture actuelle.
- Examiner les types TypeScript, les composants, les hooks, les services, les fonctions utilitaires et les migrations Supabase.
- Comprendre le fonctionnement des tickets, des reçus, de la caisse, des commissions, des statistiques, des comptes clients, des flottes et des abonnements.
- Examiner la gestion des permissions Owner, Manager, Cashier et SuperAdmin.
- Analyser les mécanismes de synchronisation hors ligne et les conflits de données.
- Identifier les dépendances entre les formules tarifaires existantes et les tickets historiques.
- Examiner le catalogue actuel et ses données enregistrées dans `stations.pricing`.

Fichiers particulièrement importants :

- `src/types.ts`
- `src/constants.ts`
- `src/utils/p1.ts`
- `src/lib/validation/schemas.ts`
- `src/components/PricingCatalogView.tsx`
- `src/components/NewTicketModal.tsx`
- `src/components/TicketsView.tsx`
- `src/components/TicketReceipt.tsx`
- `src/components/SuperAdminView.tsx`
- `src/components/OwnerPageRenderer.tsx`
- `src/store/`
- `supabase/schema.sql`
- `supabase/p1_schema.sql`
- `supabase/migrations/`
- `docs/MIGRATIONS.md`

Ne modifie aucun fichier avant d'avoir compris son rôle et ses dépendances.

## Contraintes de compatibilité

- Ne pas casser les anciens tickets.
- Ne pas supprimer les cinq catégories de véhicules actuellement reconnues.
- Ne pas modifier rétroactivement les anciens tarifs.
- Ne pas supprimer les anciennes formules.
- Ne pas contourner les permissions existantes.
- Ne pas désactiver la synchronisation.
- Ne pas contourner les règles RLS.
- Ne pas créer de second système concurrent de tarification.
- Ne pas introduire de dépendances inutiles.
- Ne jamais exposer la clé `service_role` dans le frontend.

Conserver les identifiants historiques des véhicules :

`moto`, `berline`, `suv`, `pickup`, `minibus`.

Ajouter `truck` sans renommer les anciens identifiants.

Les migrations doivent être additives, idempotentes et respecter les conventions du dépôt.

---

# 3. NOUVEAU SYSTÈME DE CATÉGORIES DE VÉHICULES

Implémenter les six catégories suivantes :

| Identifiant | Libellé | Description |
|---|---|---|
| moto | Moto / Tricycle | Deux-roues, motos de livraison et tricycles |
| berline | Berline / Citadine | Citadines, berlines classiques et véhicules compacts |
| suv | SUV / 4x4 | SUV, 4x4 urbains et tout-terrain |
| pickup | Pick-up | Véhicules utilitaires à cabine et benne |
| minibus | Mini-car / Minibus / Gbaka | Minicars, minibus et véhicules de transport collectif |
| truck | Camion / Poids lourd | Camions et véhicules lourds |

Prévoir une architecture extensible afin que de nouvelles catégories puissent être ajoutées ultérieurement sans réécriture du moteur métier.

Le propriétaire doit pouvoir renseigner des caractéristiques supplémentaires :

- Marque.
- Modèle.
- Immatriculation.
- Type de carrosserie.
- Taille ou gabarit.
- Nombre de places, lorsque pertinent.
- Particularités du véhicule.
- Niveau de salissure.

Les catégories servent à filtrer le catalogue et à déterminer les prix.

Ne pas utiliser de simples multiplicateurs tarifaires comme unique mécanisme de tarification.

Chaque prestation doit pouvoir disposer de son propre prix selon le véhicule.

---

# 4. CRÉATION DU CATALOGUE GLOBAL DE RÉFÉRENCE

Créer un catalogue professionnel initial adapté aux stations de lavage modernes d'Abidjan.

Le catalogue doit être organisé en catégories :

1. Lavage extérieur.
2. Nettoyage intérieur.
3. Jantes et pneumatiques.
4. Nettoyage moteur.
5. Nettoyage châssis.
6. Detailing automobile.
7. Rénovation esthétique.
8. Traitement et protection.
9. Services motos.
10. Services véhicules utilitaires.
11. Services poids lourds.
12. Services professionnels et flottes.

## Catalogue initial de prestations

Créer au minimum les prestations suivantes.

### A. Lavage extérieur

- Lavage extérieur simple.
- Prélavage carrosserie.
- Lavage haute pression.
- Lavage manuel.
- Nettoyage des jantes.
- Nettoyage des pneus.
- Nettoyage des passages de roues.
- Nettoyage des bas de caisse.
- Nettoyage des vitres.
- Nettoyage des rétroviseurs.
- Lavage des marchepieds.
- Nettoyage extérieur du coffre.
- Rinçage et séchage.
- Application d'un produit de finition.

### B. Nettoyage intérieur

- Aspiration des sièges.
- Aspiration du plancher.
- Aspiration du coffre.
- Nettoyage du tableau de bord.
- Nettoyage de la console centrale.
- Nettoyage des panneaux de portes.
- Nettoyage des aérateurs.
- Nettoyage des vitres intérieures.
- Lavage des tapis.
- Nettoyage des moquettes.
- Nettoyage approfondi des sièges.
- Pressing des sièges.
- Nettoyage du plafonnier.
- Nettoyage des dessous de sièges.
- Désodorisation de l'habitacle.
- Traitement antibactérien des surfaces adaptées.

### C. Moteur et châssis

- Nettoyage extérieur du compartiment moteur.
- Nettoyage moteur à faible humidité.
- Nettoyage moteur vapeur.
- Nettoyage du châssis accessible.
- Dégraissage du châssis.
- Nettoyage des passages de roues.
- Nettoyage des dessous accessibles.

### D. Detailing et rénovation

- Décontamination de la carrosserie.
- Polissage de carrosserie.
- Correction des micro-rayures.
- Lustrage.
- Cirage carrosserie.
- Protection peinture.
- Traitement céramique.
- Rénovation des phares.
- Rénovation des plastiques.
- Nettoyage et traitement du cuir.
- Protection hydrophobe des vitres.
- Finition esthétique avancée.

### E. Prestations motos et tricycles

- Lavage complet moto.
- Nettoyage des carénages.
- Nettoyage du réservoir.
- Nettoyage des jantes.
- Nettoyage des garde-boue.
- Nettoyage de chaîne.
- Dégraissage de chaîne.
- Lubrification de chaîne.
- Protection des plastiques et surfaces compatibles.

### F. Prestations minicars et poids lourds

- Nettoyage cabine conducteur.
- Nettoyage des rangées de sièges.
- Nettoyage des poignées.
- Nettoyage des marches.
- Nettoyage approfondi du plancher.
- Pressing collectif des sièges.
- Nettoyage des vitres.
- Nettoyage extérieur de la caisse.
- Nettoyage de bâche.
- Nettoyage extérieur de remorque.
- Nettoyage de cabine de camion.
- Nettoyage châssis poids lourd.

Chaque prestation doit avoir :

- Un identifiant unique.
- Un nom.
- Une catégorie.
- Une description.
- Des catégories de véhicules compatibles.
- Un niveau de prestation conseillé.
- Une durée estimée.
- Un prix configurable.
- Un mode de tarification.
- Un équipement nécessaire éventuel.
- Des consignes particulières.
- Un statut actif ou inactif.

Ne pas imposer qu'une station possède toutes ces prestations.

Certaines opérations doivent être réservées aux équipements et aux personnels appropriés.

---

# 5. ARCHITECTURE MULTI-TENANT DU CATALOGUE

C'est l'une des parties les plus importantes.

Distinguer clairement :

## A. Catalogue global SuperAdmin

Le SuperAdmin possède un catalogue de référence.

Il peut :

- Ajouter une prestation globale.
- Modifier une prestation globale.
- Supprimer ou archiver une prestation globale.
- Définir les catégories.
- Définir les descriptions.
- Définir les compatibilités véhicules.
- Définir les équipements nécessaires.
- Créer des modèles de forfaits.
- Publier des mises à jour du catalogue.
- Consulter les prestations personnalisées par les stations, dans le cadre de ses droits d'administration.

Le catalogue global doit servir de bibliothèque de modèles.

## B. Catalogue individuel Owner

Chaque Owner possède son propre catalogue de station.

Lorsqu'il importe une prestation du catalogue global, il doit pouvoir :

- Personnaliser le nom commercial.
- Modifier la description.
- Modifier les tarifs.
- Modifier les durées.
- Choisir les catégories de véhicules.
- Activer ou désactiver le service.
- Ajouter une prestation supplémentaire.
- Dupliquer une prestation.
- Créer une catégorie personnelle.
- Configurer les équipements nécessaires.
- Créer ses propres forfaits.

Les modifications locales ne doivent jamais affecter le catalogue global ni les autres stations.

**Règle fondamentale : les stations ne doivent jamais partager une même configuration commerciale mutable.**

Lorsqu'une station importe une prestation globale, elle en récupère une copie personnalisable.

Les mises à jour du catalogue global ne doivent pas écraser les modifications locales.

Prévoir une indication des mises à jour disponibles, avec possibilité pour l'Owner de les examiner et de les appliquer volontairement.

---

# 6. SYSTÈME DES TROIS NIVEAUX COMMERCIAUX

Créer trois niveaux principaux :

- STANDARD
- PREMIUM
- PRESTIGE

Ils doivent être entièrement configurables.

Le niveau de gamme n'est pas une prestation : c'est une formule commerciale regroupant plusieurs prestations individuelles.

## A. Standard

Objectif : lavage courant, entretien régulier, rapidité et prix accessible.

Contenu de référence :

- Lavage extérieur.
- Rinçage.
- Séchage.
- Nettoyage des jantes.
- Nettoyage des vitres.
- Aspiration rapide.
- Nettoyage du tableau de bord.
- Nettoyage des tapis amovibles.
- Finition simple.

## B. Premium

Objectif : nettoyage complet et approfondi.

Contenu de référence :

- Tout le contenu Standard.
- Aspiration approfondie.
- Nettoyage détaillé des surfaces intérieures.
- Nettoyage des portes.
- Nettoyage des moquettes.
- Nettoyage approfondi des sièges selon leur matériau.
- Nettoyage des passages de roues.
- Nettoyage du coffre.
- Désodorisation.
- Finition protectrice adaptée.

## C. Prestige

Objectif : detailing et remise en valeur esthétique.

Contenu de référence :

- Tout le contenu Premium.
- Décontamination de carrosserie selon besoin.
- Polissage selon état et compatibilité de la peinture.
- Lustrage.
- Traitement protecteur.
- Soins du cuir.
- Rénovation des plastiques.
- Traitement des optiques.
- Traitement spécialisé selon les équipements disponibles.

Ces compositions sont des modèles initiaux, pas des forfaits obligatoires.

L'Owner doit pouvoir retirer ou ajouter des prestations à chaque forfait.

Il doit aussi pouvoir créer de nouveaux forfaits :

- Express.
- Économique.
- Famille.
- VIP.
- Entreprise.
- Flotte automobile.
- Lavage de nuit.
- Lavage urgent.
- Personnalisé.

Chaque forfait doit être configurable indépendamment.

---

# 7. MATRICE DE COMPATIBILITÉ VÉHICULES / PRESTATIONS

Créer une matrice de compatibilité.

Exemple :

| Prestation | Moto | Berline | SUV | Pick-up | Minicar | Camion |
|---|---|---|---|---|---|---|
| Lavage extérieur | Oui | Oui | Oui | Oui | Oui | Oui |
| Aspiration habitacle | Non | Oui | Oui | Oui | Oui | Oui |
| Pressing sièges | Non | Oui | Oui | Oui | Oui | Oui |
| Nettoyage moteur | Oui* | Oui | Oui | Oui | Oui | Oui* |
| Nettoyage châssis | Oui* | Oui | Oui | Oui | Oui | Oui |
| Polissage | Oui* | Oui | Oui | Oui | Selon surface | Sur devis |
| Traitement céramique | Selon surface | Oui | Oui | Oui | Sur devis | Sur devis |
| Nettoyage de bâche | Non | Non | Non | Selon véhicule | Non | Oui |
| Nettoyage remorque | Non | Non | Non | Non | Non | Oui |

*Selon les équipements, les surfaces et les procédures de sécurité.

Cette matrice est une proposition initiale.

La compatibilité doit être administrable par l'Owner.

Une prestation incompatible ne doit pas apparaître dans les options disponibles lors de la création d'un ticket.

Ne jamais se fier uniquement à la catégorie d'un véhicule : certains services peuvent nécessiter une vérification de son état ou de ses caractéristiques.

---

# 8. SYSTÈME DE TARIFICATION INTELLIGENT

Mettre en place quatre modes de tarification :

1. Prix fixe : le même prix pour toutes les catégories compatibles.
2. Prix par véhicule : un montant indépendant pour chaque catégorie.
3. Prix par quantité : facturation selon le nombre d'unités ou la quantité traitée.
4. Sur devis : tarif déterminé après inspection.

Exemple de configuration :

| Prestation | Moto | Berline | SUV / 4x4 | Minicar | Camion |
|---|---:|---:|---:|---:|---:|
| Lavage extérieur | Configurable | Configurable | Configurable | Configurable | Configurable |
| Aspiration | Configurable | Configurable | Configurable | Configurable | Configurable |
| Pressing sièges | Configurable | Configurable | Configurable | Configurable | Configurable |
| Nettoyage moteur | Configurable | Configurable | Configurable | Configurable | Sur devis |
| Polissage | Configurable | Configurable | Configurable | Sur devis | Sur devis |

Les valeurs ne doivent pas être imposées.

Utiliser les références tarifaires locales comme informations indicatives, sans les considérer comme des prix moyens certifiés ni comme des tarifs obligatoires.

## Règles financières

- Tous les montants sont enregistrés en entiers FCFA.
- Éviter les calculs monétaires en virgule flottante.
- Le prix final doit être calculé et vérifié avant validation.
- Les prestations incluses dans un forfait ne doivent pas être facturées une seconde fois.
- Une prestation offerte doit être identifiée comme telle.
- Une remise doit être explicitement enregistrée.
- Les suppléments doivent être visibles.
- Les prestations sur devis doivent nécessiter un montant validé avant la facturation définitive.
- Aucun service indisponible ne doit être automatiquement facturé.
- Les changements de tarifs ne s'appliquent qu'aux nouveaux tickets.

Prévoir des suppléments configurables :

- Véhicule très sale.
- Boue importante.
- Présence de poils d'animaux.
- Taches difficiles.
- Véhicule de dimensions exceptionnelles.
- Intervention urgente.
- Déplacement à domicile.
- Nettoyage spécialisé.

Le supplément doit toujours être visible et accepté par le client avant validation.

---

# 9. GESTION DES ÉQUIPEMENTS DE LA STATION

Créer une gestion des équipements rattachée à chaque station.

Catalogue initial :

- Nettoyeur haute pression.
- Aspirateur professionnel.
- Nettoyeur vapeur.
- Injecteur-extracteur.
- Polisseuse professionnelle.
- Matériel de detailing.
- Matériel de nettoyage moteur.
- Aire de lavage poids lourds.
- Matériel de traitement des surfaces.
- Espace de séchage.

Chaque équipement doit posséder :

- Identifiant.
- Nom.
- Description.
- Quantité disponible.
- Statut : opérationnel, indisponible ou maintenance.
- Prestations dépendantes.

L'Owner peut ajouter des équipements personnalisés.

Lorsqu'un équipement indispensable est indisponible, les services qui en dépendent doivent être temporairement désactivés ou signalés comme indisponibles.

Ne pas rendre invisible une prestation simplement parce qu'un équipement non indispensable est indisponible.

---

# 10. INTERFACE OWNER : CATALOGUE ET PERSONNALISATION

Créer ou faire évoluer le module :

**Services & Prestations**

L'interface doit être moderne, simple et professionnelle.

Elle doit comporter les espaces suivants :

### A. Vue d'ensemble

Afficher :

- Nombre total de prestations.
- Prestations actives.
- Prestations désactivées.
- Nombre de forfaits.
- Nombre de véhicules compatibles.
- Prestations sur devis.
- Dernière modification du catalogue.

### B. Mes prestations

Tableau avec :

- Nom.
- Catégorie.
- Véhicules compatibles.
- Mode de tarification.
- Prix.
- Durée.
- Équipement requis.
- Statut.

Actions :

- Créer.
- Modifier.
- Dupliquer.
- Activer.
- Désactiver.
- Archiver.
- Supprimer si non référencée.

### C. Mes forfaits

Afficher les cartes :

- Standard.
- Premium.
- Prestige.

Pour chaque forfait :

- Description.
- Prestations incluses.
- Véhicules compatibles.
- Prix par véhicule.
- Durée estimée.
- Statut.
- Nombre de prestations incluses.

L'Owner peut personnaliser entièrement le contenu.

### D. Configuration des tarifs

Créer une grille tarifaire interactive avec les véhicules en colonnes et les prestations en lignes.

L'Owner peut :

- Modifier un prix.
- Appliquer un prix à plusieurs véhicules.
- Dupliquer les tarifs d'une catégorie vers une autre.
- Réinitialiser un prix.
- Définir un service sur devis.
- Configurer les durées.

Attention : aucune duplication tarifaire ne doit modifier les tarifs d'autres stations.

### E. Équipements et capacités

Permettre de gérer les équipements et de visualiser les prestations qui en dépendent.

---

# 11. INTERFACE SUPERADMIN

Intégrer le catalogue global dans l'espace SuperAdmin existant.

Créer une section :

**Bibliothèque globale des prestations**

Fonctionnalités :

- Gestion du catalogue de référence.
- Gestion des catégories.
- Gestion des niveaux commerciaux.
- Gestion des compatibilités.
- Publication de modèles de forfaits.
- Historique des mises à jour.
- Archivage des prestations.
- Gestion des recommandations tarifaires, si nécessaire.

Ne pas mélanger les tarifs locaux des stations et les modèles de prix globaux.

Le SuperAdmin ne doit pas modifier accidentellement les configurations commerciales des propriétaires.

Toute modification du catalogue de référence doit avoir une version et une date de publication.

Les stations conservent leur propre version importée.

---

# 12. NOUVEAU FORMULAIRE DE CRÉATION DES TICKETS

Faire évoluer `NewTicketModal.tsx`.

Le parcours doit être intuitif.

### Étape 1 : véhicule

Sélection de la catégorie :

- Moto / Tricycle.
- Berline.
- SUV / 4x4.
- Pick-up.
- Minicar / Gbaka.
- Camion.

Renseigner l'immatriculation et le client.

### Étape 2 : choix du forfait

Afficher les forfaits disponibles pour le véhicule sélectionné.

Pour chacun :

- Nom.
- Niveau.
- Description.
- Prestations incluses.
- Durée estimée.
- Prix.

Les forfaits indisponibles ne doivent pas être sélectionnables.

### Étape 3 : options supplémentaires

Afficher uniquement les prestations :

- Compatibles avec le véhicule.
- Activées par l'Owner.
- Disponibles dans la station.
- Réalisables avec les équipements disponibles.
- Non déjà comprises dans le forfait.

Permettre la sélection multiple.

### Étape 4 : récapitulatif

Exemple :

Forfait Premium : 8 000 FCFA

Options :
- Pressing sièges : 3 000 FCFA.
- Nettoyage moteur : 5 000 FCFA.

Total : 16 000 FCFA.

Présenter clairement les lignes tarifaires.

### Étape 5 : affectation

Conserver les fonctionnalités actuelles :

- Attribution des laveurs.
- Attribution d'une baie.
- Informations client.
- Mode de paiement.
- Statut de paiement.
- Notes.

### Étape 6 : validation

Créer le ticket avec tous les détails.

La validation doit empêcher :

- Un montant invalide.
- Un prix non configuré.
- Une prestation indisponible.
- Un doublon de prestation.
- Une prestation non compatible.
- Une prestation sur devis sans montant approuvé.

---

# 13. HISTORISATION ET FIABILITÉ DES TICKETS

C'est une exigence financière non négociable.

Un ticket doit conserver un instantané complet des prestations facturées au moment de sa création.

Ne jamais recalculer un ancien ticket à partir du catalogue actuel.

Prévoir les informations suivantes :

- Identifiant du service.
- Nom historique.
- Catégorie.
- Description historique.
- Forfait associé.
- Niveau commercial.
- Prix unitaire.
- Quantité.
- Montant total.
- Remise éventuelle.
- Durée estimée.
- Catégorie du véhicule.
- Date de facturation.

Conserver la compatibilité avec `formulaId`, `formulaName` et `price` existants.

Proposer une évolution additive du modèle des tickets, par exemple au moyen d'un champ JSONB `service_items` accompagné des métadonnées nécessaires.

Chaque ligne doit être un instantané autonome.

Les anciens tickets sans `service_items` doivent continuer à fonctionner grâce à un adaptateur de compatibilité.

---

# 14. REÇUS ET FACTURATION

Faire évoluer les reçus afin de présenter clairement :

- Station.
- Informations client.
- Immatriculation.
- Type de véhicule.
- Forfait choisi.
- Niveau commercial.
- Liste des prestations.
- Options supplémentaires.
- Quantités.
- Prix unitaires.
- Remises.
- Total à payer.
- Montant réglé.
- Solde restant, si applicable.
- Moyen de paiement.
- Date.
- Numéro du ticket.

Ne jamais faire apparaître une prestation incluse dans un forfait comme un supplément payant.

Préserver les fonctionnalités actuelles d'impression, de génération PDF et de consultation des anciens reçus.

---

# 15. ÉVOLUTION DE LA BASE DE DONNÉES SUPABASE

Analyser le modèle actuel avant de choisir l'architecture définitive.

La configuration propre à chaque station doit rester isolée.

Le système existant utilise déjà `stations.pricing` en JSONB.

Évaluer la meilleure évolution possible en conservant la compatibilité historique.

Architecture recommandée :

- Un catalogue global de modèles administré par le SuperAdmin.
- Des configurations propres aux stations.
- Des prestations locales personnalisées.
- Des forfaits personnalisés.
- Des tarifs par véhicule.
- Des informations d'équipement.
- Des instantanés des lignes facturées dans les tickets.

Privilégier une évolution additive plutôt qu'une réécriture générale.

Si des tables relationnelles supplémentaires sont nécessaires, leur attribuer :

- Identifiants.
- `station_id` lorsque les données sont propres à une station.
- `created_at`.
- `updated_at`.
- Contraintes métier.
- Index utiles.
- Relations avec suppression contrôlée.
- Policies RLS adaptées.

Si les données restent dans JSONB, fournir des schémas Zod rigoureux et une version de schéma permettant les migrations de données.

### Sécurité Supabase

Mettre en place :

- RLS sur chaque nouvelle table.
- Isolation stricte par station.
- Contrôle des accès Owner.
- Permissions Manager adaptées.
- Restrictions Cashier en lecture ou opération selon ses permissions.
- Accès SuperAdmin limité à l'administration globale.
- Validation des modifications côté serveur lorsque nécessaire.

Ne jamais faire confiance aux prix ou aux identifiants transmis uniquement par le navigateur.

Le montant d'un ticket doit être calculé ou vérifié par une logique métier fiable avant l'enregistrement définitif.

### Migrations

Respecter obligatoirement `docs/MIGRATIONS.md`.

Utiliser de nouvelles migrations horodatées dans `supabase/migrations/`.

Ne jamais modifier une migration déjà appliquée.

Après chaque migration, vérifier :

- Existence des tables et colonnes.
- Contraintes.
- Index.
- Policies RLS.
- Fonctions.
- Compatibilité des anciennes données.
- Résultat des contrôles de sécurité.

Ne pas déclarer une migration distante appliquée sans l'avoir réellement exécutée et vérifiée.

---

# 16. GESTION DES PERMISSIONS

Réutiliser le système de permissions existant.

L'Owner doit conserver le contrôle intégral de son catalogue commercial.

La permission existante `canManagePricing` doit être prise en compte.

Prévoir les possibilités suivantes :

| Action | SuperAdmin | Owner | Manager autorisé | Cashier |
|---|---|---|---|---|
| Catalogue global | Oui | Lecture / import | Non | Non |
| Prestations locales | Administration | Oui | Selon permissions | Non |
| Forfaits | Administration | Oui | Selon permissions | Non |
| Tarifs | Administration globale | Oui | Selon permissions | Non |
| Équipements | Administration globale | Oui | Selon permissions | Non |
| Consultation tarifs | Oui | Oui | Oui | Oui |
| Création de tickets | Selon droits | Oui | Oui | Selon droits |

L'accès aux tarifs ne doit pas entraîner automatiquement le droit de modifier les prestations.

Ne pas inventer une nouvelle hiérarchie de permissions sans examiner l'existant.

---

# 17. SYNCHRONISATION ET MODE HORS LIGNE

MAJLAv dispose déjà d'une logique de fonctionnement hors ligne.

La nouvelle fonctionnalité doit être compatible avec cette architecture.

Garantir :

- Lecture du catalogue en mode hors ligne.
- Création de tickets hors ligne selon les règles actuelles.
- Conservation des instantanés tarifaires.
- Synchronisation des nouveaux tickets.
- Résolution des conflits de configuration.
- Gestion des changements de prix pendant une session hors ligne.
- Absence de duplication de facturation.

Lorsqu'un ticket est créé hors ligne, il conserve les prix et les prestations qui étaient disponibles au moment de sa création.

Ne jamais remplacer silencieusement ses tarifs lors de la synchronisation.

Les modifications tarifaires concurrentes doivent faire l'objet d'une règle explicite de résolution des conflits.

---

# 18. EXPÉRIENCE UTILISATEUR ET DESIGN

Le module doit respecter l'identité graphique existante de MAJLAv.

Créer une interface :

- Moderne.
- Professionnelle.
- Sobre.
- Fluide.
- Responsive.
- Facile à comprendre.
- Adaptée aux ordinateurs, tablettes et téléphones.

Utiliser les composants existants et Framer Motion lorsque cela améliore réellement l'expérience.

Prévoir :

- Transitions douces.
- Cartes de prestations.
- Icônes distinctives.
- Indicateurs de disponibilité.
- Badges de gamme.
- Tableaux tarifaires lisibles.
- Modales de création intuitives.
- États de chargement.
- Messages de confirmation.
- Messages d'erreur compréhensibles.
- États vides utiles.

Ne pas surcharger l'interface.

L'Owner doit pouvoir configurer une prestation sans avoir besoin de connaissances techniques.

Les actions sensibles comme la suppression doivent nécessiter une confirmation.

Adopter les principes d'accessibilité : navigation clavier, contrastes, libellés explicites et prise en compte de `prefers-reduced-motion`.

---

# 19. TESTS OBLIGATOIRES

Créer des tests unitaires, d'intégration et end-to-end.

### Tests du catalogue

- Création d'une prestation.
- Modification.
- Duplication.
- Activation.
- Désactivation.
- Archivage.
- Suppression sécurisée.
- Gestion des catégories.
- Gestion des compatibilités.

### Tests des forfaits

- Création Standard.
- Création Premium.
- Création Prestige.
- Ajout et retrait de prestations.
- Détection des doublons.
- Calcul des prestations incluses.
- Calcul des suppléments.

### Tests des tarifs

- Prix fixe.
- Prix par véhicule.
- Prix sur devis.
- Prix manquant.
- Remise.
- Supplément.
- Arrondis en FCFA.
- Absence de double facturation.

### Tests des véhicules

Tester les six catégories, notamment le nouveau camion.

Vérifier les services disponibles et indisponibles pour chaque catégorie.

### Tests financiers

- Ticket complet.
- Ticket avec supplément.
- Ticket avec remise.
- Ticket sur devis.
- Ticket non payé.
- Ticket partiellement payé si le fonctionnement existant le permet.
- Reçu historique.
- Modification d'un tarif après création du ticket.
- Vérification que l'ancien ticket ne change pas.

### Tests multi-stations

Créer au minimum deux stations de test.

Vérifier que :

- Les prestations de la station A ne modifient pas la station B.
- Les tarifs de A restent indépendants.
- Les personnalisations locales ne modifient pas le catalogue global.
- Les permissions empêchent les modifications non autorisées.
- Les policies RLS bloquent les accès croisés.

### Tests de non-régression

Exécuter également les suites existantes relatives :

- Aux tickets.
- Aux reçus.
- Aux migrations.
- Aux permissions.
- Aux finances.
- Aux flottes.
- À la synchronisation.
- Au mode hors ligne.
- À l'accessibilité.

---

# 20. PLAN DE DÉVELOPPEMENT IMPOSÉ

Procéder par phases cohérentes.

### PHASE 0 — Audit technique

Cartographier l'existant, identifier les dépendances et établir le plan d'évolution.

Résultat : diagnostic technique et liste des fichiers concernés.

Ne pas se contenter d'un rapport : poursuivre l'implémentation.

### PHASE 1 — Modèle métier

Créer les nouveaux types, schémas Zod, constantes et fonctions de compatibilité.

Introduire le camion sans casser les anciennes données.

### PHASE 2 — Catalogue global

Créer la bibliothèque de référence SuperAdmin et le catalogue initial.

Gérer les versions et les imports.

### PHASE 3 — Personnalisation Owner

Créer le module Services & Prestations.

Permettre la personnalisation complète des prestations, des tarifs, des compatibilités et des forfaits.

### PHASE 4 — Équipements

Créer le système des équipements et les règles de disponibilité.

### PHASE 5 — Création des tickets

Faire évoluer `NewTicketModal.tsx` et toute la chaîne de création et de persistance des tickets.

### PHASE 6 — Facturation et reçus

Intégrer les lignes détaillées et l'historique des prix.

### PHASE 7 — SuperAdmin et permissions

Finaliser la gestion du catalogue global et les contrôles d'accès.

### PHASE 8 — Synchronisation

Garantir la cohérence du mode hors ligne et des synchronisations.

### PHASE 9 — Tests et déploiement

Exécuter les tests, corriger les erreurs et préparer une livraison stable.

Toutes les phases doivent être réellement implémentées dans le dépôt. Ne pas s'arrêter à la production d'un plan ou de maquettes.

---

# 21. CRITÈRES D'ACCEPTATION FINAUX

Le travail sera considéré comme terminé uniquement lorsque les scénarios suivants fonctionnent.

**Scénario 1 : création d'une station**

Un Owner crée sa station et retrouve une bibliothèque initiale de prestations qu'il peut importer et personnaliser.

**Scénario 2 : personnalisation commerciale**

L'Owner renomme le forfait Standard, modifie son contenu, définit les tarifs de la berline et du 4x4, puis enregistre.

Les données restent indépendantes des autres stations.

**Scénario 3 : création d'un service personnel**

L'Owner ajoute une prestation « Nettoyage approfondi intérieur VIP », définit les véhicules compatibles, son prix et sa durée.

La nouvelle prestation devient disponible dans son catalogue et n'apparaît pas dans les autres stations.

**Scénario 4 : création de forfaits**

L'Owner construit trois forfaits Standard, Premium et Prestige à partir de ses prestations.

Il peut les modifier sans affecter les tickets précédents.

**Scénario 5 : création d'un ticket**

Un agent sélectionne un véhicule, choisit son forfait, ajoute le pressing des sièges et valide.

Le prix final correspond exactement à la somme des prestations facturables.

**Scénario 6 : indisponibilité d'un équipement**

Un équipement nécessaire au pressing est mis en maintenance.

La prestation correspondante devient indisponible pour les nouveaux tickets, sans modifier les tickets en cours ou historiques.

**Scénario 7 : changement de prix**

L'Owner augmente le tarif du lavage Premium.

Les nouveaux tickets utilisent le nouveau tarif. Les anciens tickets gardent leur prix initial.

**Scénario 8 : isolation des stations**

Deux Owners personnalisent leurs catalogues simultanément.

Aucune modification ne traverse leurs espaces respectifs.

**Scénario 9 : fonctionnement hors ligne**

Un ticket est créé hors ligne.

Après reconnexion, il est synchronisé sans perte de ses prestations ni modification de son prix historique.

**Scénario 10 : reçus**

Le reçu affiche toutes les prestations, leurs montants et le total exact, sans double facturation.

---

# 22. LIVRABLES ATTENDUS

À la fin de l'intervention, fournir :

1. Le catalogue initial des prestations.
2. Le nouveau modèle TypeScript.
3. Les schémas de validation Zod.
4. Le moteur de tarification.
5. Le système de forfaits.
6. L'interface de personnalisation Owner.
7. L'interface de gestion globale SuperAdmin.
8. La gestion des équipements.
9. Le formulaire de création de tickets amélioré.
10. Les modifications des reçus.
11. Les nouvelles migrations Supabase.
12. Les policies RLS nécessaires.
13. La compatibilité des anciens tickets.
14. Les tests automatisés.
15. Une documentation technique et fonctionnelle.

Documenter les nouveaux fichiers et les migrations.

Fournir également un rapport final comprenant :

- Fonctionnalités implémentées.
- Fichiers créés.
- Fichiers modifiés.
- Migrations ajoutées.
- Tests exécutés et résultats.
- Problèmes identifiés et corrigés.
- Éléments restant éventuellement à configurer.
- Instructions de déploiement.

Ne jamais déclarer un test réussi sans l'avoir exécuté.

Ne jamais déclarer une migration appliquée sans l'avoir vérifiée sur la base distante.

---

# INSTRUCTION FINALE

La priorité absolue est la fiabilité du système, l'isolation des données, la cohérence financière et la simplicité d'utilisation.

Je ne veux pas d'une simple refonte visuelle du catalogue actuel.

Je veux un véritable moteur de gestion des services automobiles, capable de s'adapter à une petite station de lavage comme à un grand centre de detailing disposant de plusieurs équipements, de plusieurs catégories de véhicules et de nombreuses prestations.

L'Owner doit être autonome dans la construction de son offre commerciale.

Le SuperAdmin doit contrôler les modèles globaux sans intervenir dans les tarifs personnalisés des stations.

Le système doit rester évolutif, maintenable, sécurisé et compatible avec l'architecture actuelle de MAJLAv.

**Travaille directement dans le dépôt existant. Implémente les fonctionnalités, exécute les tests, corrige les régressions et livre un résultat réellement opérationnel. Ne remplace jamais une fonctionnalité existante sans justification technique et sans garantir sa compatibilité.**