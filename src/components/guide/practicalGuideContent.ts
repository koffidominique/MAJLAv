import type { OwnerTab } from '../../router/types';

export type WebmasterGuideTab =
  | 'dashboard'
  | 'clients'
  | 'payments'
  | 'support'
  | 'audit'
  | 'access'
  | 'password'
  | 'seasonal'
  | 'catalog';

export type GuideId = OwnerTab | 'onboarding' | `webmaster-${WebmasterGuideTab}`;

export interface PracticalGuideStep {
  title: string;
  description: string;
  tip?: string;
}

export interface PracticalGuide {
  title: string;
  introduction: string;
  steps: readonly PracticalGuideStep[];
}

const guide = (
  title: string,
  introduction: string,
  steps: PracticalGuideStep[],
): PracticalGuide => ({ title, introduction, steps });

/**
 * Guides courts et orientés action. Chaque page métier a son aide contextuelle ;
 * les parcours sensibles expliquent quoi vérifier avant de valider une opération.
 */
export const PRACTICAL_GUIDES: Record<GuideId, PracticalGuide> = {
  onboarding: guide('Configurer ma station', 'Une configuration minimale suffit pour commencer. Vous pourrez compléter les détails plus tard.', [
    { title: 'Renseigner la station', description: 'Indiquez le nom, la ville, la commune, le téléphone et les horaires. Utilisez un numéro joignable par vos clients.', tip: 'Le nom et les coordonnées apparaîtront sur les documents remis aux clients.' },
    { title: 'Définir les baies', description: 'Créez uniquement les postes réellement disponibles. Choisissez leur type pour faciliter l’affectation des véhicules.', tip: 'Vous pourrez ajouter ou modifier des baies depuis le menu Baies.' },
    { title: 'Ajouter l’équipe', description: 'Enregistrez les laveurs utiles au démarrage. Ajoutez leurs coordonnées et spécialités ; ne créez pas de faux employés pour remplir la liste.', tip: 'Les accès du gérant et des employés se règlent ensuite dans Équipe.' },
    { title: 'Lancer l’activité', description: 'Vérifiez le récapitulatif et terminez la configuration. Définissez ensuite vos prestations et leurs tarifs avant le premier ticket.', tip: 'Vous pouvez compléter les paramètres non essentiels après le lancement.' },
  ]),
  dashboard: guide('Tableau de bord', 'Le tableau de bord donne une vue rapide de la journée et permet d’ouvrir les actions fréquentes.', [
    { title: 'Lire les indicateurs', description: 'Consultez les tickets, les recettes, les opérations en cours et les informations liées à la station sélectionnée.', tip: 'Les montants visibles dépendent de vos permissions et de la période affichée.' },
    { title: 'Traiter les tâches urgentes', description: 'Utilisez les tâches et alertes pour repérer ce qui doit être fait : baie à libérer, ticket à suivre ou action de gestion en attente.', tip: 'Traitez d’abord les alertes qui bloquent le service client.' },
    { title: 'Démarrer un lavage', description: 'Cliquez sur Ticket rapide pour enregistrer un véhicule. Vous pouvez également ouvrir Tickets ou scanner une plaque/QR.', tip: 'Le ticket reste le point de départ du suivi d’un lavage.' },
    { title: 'Suivre la journée', description: 'Ouvrez Baies pour suivre l’occupation et Tickets pour vérifier les statuts, paiements et reçus.', tip: 'Terminez la journée en rapprochant la caisse.' },
  ]),
  tickets: guide('Tickets de lavage', 'Un ticket relie le client, le véhicule, la prestation, l’équipe et le paiement.', [
    { title: 'Créer un ticket', description: 'Utilisez Ticket rapide, renseignez le véhicule et sélectionnez les prestations réellement demandées. Vérifiez le prix avant validation.', tip: 'Le scan de plaque ou le QR est un raccourci : les informations doivent toujours être confirmées.' },
    { title: 'Affecter le travail', description: 'Associez le ticket à une baie et à un laveur disponible. Évitez les affectations sur des baies en maintenance.', tip: 'La disponibilité se contrôle dans Baies et Équipe.' },
    { title: 'Suivre le statut', description: 'Mettez à jour le ticket au fil du lavage. N’indiquez « terminé » qu’après le contrôle du véhicule.', tip: 'Les transitions disponibles dépendent du statut courant.' },
    { title: 'Encaisser et remettre le reçu', description: 'Vérifiez le montant net, les éventuelles remises et le moyen de paiement. Marquez le ticket payé après encaissement puis ouvrez son reçu.', tip: 'Ne supprimez pas un ticket pour corriger une erreur financière : utilisez les actions d’annulation ou de correction autorisées.' },
  ]),
  bays: guide('Gestion des baies', 'Les baies représentent les postes de lavage et leur disponibilité opérationnelle.', [
    { title: 'Voir la disponibilité', description: 'Repérez les baies libres, occupées ou en maintenance. La vue permet d’identifier rapidement où orienter le prochain véhicule.', tip: 'Une baie indisponible ne doit pas recevoir de nouveau ticket.' },
    { title: 'Affecter un ticket', description: 'Choisissez un ticket en attente et affectez-le à une baie adaptée. Vérifiez que la prestation peut être réalisée sur ce poste.', tip: 'L’affectation peut aussi être lancée depuis le ticket.' },
    { title: 'Mettre à jour l’avancement', description: 'Faites progresser le travail selon les étapes proposées par l’application, puis libérez la baie une fois le véhicule sorti.', tip: 'Évitez de marquer une baie libre tant que le véhicule y est encore.' },
    { title: 'Gérer l’entretien', description: 'Activez le mode maintenance lorsqu’un poste est indisponible. Réactivez-le seulement après vérification.', tip: 'Supprimez une baie uniquement si elle n’est plus utilisée et après vérification des opérations liées.' },
  ]),
  fleets: guide('Clients professionnels et flottes', 'Ce module sert à suivre les comptes d’entreprises et leurs factures.', [
    { title: 'Créer un compte flotte', description: 'Renseignez les coordonnées de l’entreprise et les informations nécessaires à sa facturation.', tip: 'Vérifiez le contact facturation avant la première intervention.' },
    { title: 'Émettre une facture', description: 'Associez les tickets éligibles au compte, vérifiez le total et générez la facture.', tip: 'Une facture doit refléter les prestations réellement effectuées.' },
    { title: 'Suivre le règlement', description: 'Enregistrez le paiement et vérifiez le solde restant dû. Consultez l’historique pour éviter un double encaissement.', tip: 'Les permissions financières peuvent limiter les actions disponibles.' },
  ]),
  loyalty: guide('Fidélité clients', 'La fidélité permet de retrouver les clients réguliers et de suivre leurs lavages.', [
    { title: 'Enregistrer un client', description: 'Ajoutez son nom et un numéro de téléphone fiable pour retrouver sa fiche lors de sa prochaine visite.', tip: 'Évitez de créer plusieurs fiches pour le même numéro.' },
    { title: 'Enregistrer une visite', description: 'Associez le lavage au client concerné afin de mettre à jour son historique et son compteur de fidélité.', tip: 'Vérifiez la fiche client avant d’ajouter la visite.' },
    { title: 'Utiliser une récompense', description: 'Vérifiez que la récompense est disponible avant de l’appliquer. L’application conserve la trace de son utilisation.', tip: 'N’accordez pas manuellement une récompense déjà consommée.' },
  ]),
  team: guide('Équipe et gérant', 'Centralisez les personnes qui interviennent dans la station et leurs droits.', [
    { title: 'Ajouter un laveur', description: 'Saisissez son nom, son téléphone, sa spécialité et, si le plan le permet, son taux de commission.', tip: 'Commencez par les personnes effectivement présentes dans la station.' },
    { title: 'Gérer la disponibilité', description: 'Mettez à jour le statut d’un laveur selon sa présence et son activité pour fiabiliser les affectations.', tip: 'Un laveur en repos ne doit pas recevoir de nouveau ticket.' },
    { title: 'Configurer le gérant', description: 'Renseignez les coordonnées du gérant et invitez-le via le parcours d’invitation prévu.', tip: 'Ne partagez jamais un mot de passe propriétaire.' },
    { title: 'Contrôler les permissions', description: 'Attribuez uniquement les droits nécessaires à chaque employé. Les actions financières et de suppression doivent rester limitées.', tip: 'Révisez les accès lorsqu’un employé quitte la station.' },
  ]),
  payroll: guide('Commissions et paie', 'Ce module suit les montants dus à l’équipe et les opérations de paie.', [
    { title: 'Vérifier les données', description: 'Contrôlez les tickets terminés, les montants nets et les taux de commission avant de générer une paie.', tip: 'Une remise ou une annulation peut modifier la base de calcul.' },
    { title: 'Générer la paie', description: 'Choisissez la période et vérifiez le détail par laveur avant de créer les éléments de paie.', tip: 'Ne validez pas un calcul si les tickets de la période sont incomplets.' },
    { title: 'Enregistrer le règlement', description: 'Marquez une paie comme réglée uniquement après décaissement réel, puis vérifiez son historique.', tip: 'La clôture de paie doit rester cohérente avec la caisse.' },
  ]),
  attendance: guide('Présences', 'Le suivi de présence aide à savoir qui est disponible pour les opérations.', [
    { title: 'Pointer une arrivée', description: 'Enregistrez l’arrivée du laveur au début de son service.', tip: 'Ne pointez pas à la place d’une personne absente.' },
    { title: 'Pointer un départ', description: 'Enregistrez le départ à la fin de la présence et vérifiez que le pointage est bien fermé.', tip: 'Un pointage ouvert fausse les récapitulatifs.' },
    { title: 'Signaler une absence', description: 'Utilisez l’action absence lorsqu’un employé ne travaille pas sur la journée concernée.', tip: 'Les présences doivent être saisies le jour même autant que possible.' },
  ]),
  performance: guide('Performance de l’équipe', 'Les indicateurs servent à suivre l’activité, pas à remplacer la vérification des opérations.', [
    { title: 'Choisir la période', description: 'Sélectionnez la période à analyser et vérifiez que les tickets concernés sont synchronisés.', tip: 'Les données hors ligne en attente peuvent retarder les indicateurs consolidés.' },
    { title: 'Générer les résultats', description: 'Lancez le calcul de performance puis comparez les volumes et commissions par laveur.', tip: 'Comparez des périodes de durée équivalente.' },
    { title: 'Agir sur les écarts', description: 'Utilisez les résultats pour organiser les horaires, répartir le travail ou accompagner l’équipe.', tip: 'Ne tirez pas de conclusion sur une journée exceptionnellement chargée ou calme.' },
  ]),
  pricing: guide('Services et prestations', 'Définissez ici le catalogue de la station, les forfaits et les prix par véhicule.', [
    { title: 'Choisir le catalogue', description: 'Commencez par la vue d’ensemble, puis ouvrez Mes prestations pour activer les services réellement proposés.', tip: 'Désactivez un service au lieu de le supprimer s’il a déjà été utilisé.' },
    { title: 'Créer les forfaits', description: 'Organisez les prestations en forfaits simples à comprendre : Standard, Premium, Prestige ou vos propres formules.', tip: 'Les noms doivent être explicites pour le client et le laveur.' },
    { title: 'Régler les tarifs', description: 'Renseignez le prix par catégorie de véhicule et la durée estimée. Vérifiez les prix moto, berline, 4x4, mini-car et camion selon vos offres.', tip: 'Contrôlez chaque prix avant d’enregistrer.' },
    { title: 'Vérifier la compatibilité', description: 'Associez les équipements et prestations compatibles, puis vérifiez les suppléments disponibles avant de publier le catalogue.', tip: 'Le catalogue global est une base ; les tarifs de la station restent à valider localement.' },
  ]),
  finance: guide('Finances et stocks', 'Utilisez ce module pour consulter les indicateurs financiers et contrôler les fournitures.', [
    { title: 'Suivre les recettes', description: 'Consultez les montants encaissés et les répartitions disponibles selon vos permissions.', tip: 'Pour ouvrir ou fermer une session de caisse, utilisez Caisse journalière.' },
    { title: 'Contrôler les produits', description: 'Vérifiez les quantités disponibles et les seuils de réapprovisionnement.', tip: 'Enregistrez les unités de stock de façon cohérente.' },
    { title: 'Mettre à jour le stock', description: 'Ajoutez un article ou ajustez sa quantité après réception ou consommation réelle.', tip: 'Ne modifiez pas une quantité pour compenser une vente non enregistrée.' },
    { title: 'Préparer une commande', description: 'Utilisez le fournisseur renseigné sur la fiche, vérifiez la quantité à commander et marquez la commande seulement lorsqu’elle a été passée.', tip: 'Le statut commandé ne remplace pas la réception effective.' },
  ]),
  cash: guide('Caisse journalière', 'Une seule session de caisse doit être suivie pour chaque période d’encaissement.', [
    { title: 'Ouvrir la caisse', description: 'Saisissez le fond initial réellement présent et ajoutez une note si nécessaire. Vérifiez qu’aucune autre session n’est déjà ouverte.', tip: 'Le fond initial ne correspond pas au chiffre d’affaires de la journée.' },
    { title: 'Enregistrer les dépenses', description: 'Saisissez le libellé, la catégorie, le montant et le moyen de paiement. Ajoutez un justificatif lorsque disponible.', tip: 'Une dépense doit être réelle et ne doit pas être enregistrée deux fois.' },
    { title: 'Faire le rapprochement', description: 'Avant la fermeture, comparez les montants attendus et les montants réellement comptés pour chaque moyen de paiement.', tip: 'Notez et expliquez tout écart au lieu de le masquer.' },
    { title: 'Clôturer la session', description: 'Renseignez les montants comptés, ajoutez les observations puis validez la fermeture. Vérifiez ensuite le récapitulatif.', tip: 'Une session fermée ne doit pas être recréée pour corriger artificiellement un écart.' },
  ]),
  reports: guide('Rapports', 'Les rapports synthétisent l’activité de la station sur une période choisie.', [
    { title: 'Définir la période', description: 'Choisissez des dates cohérentes avec votre besoin : journée, semaine ou mois.', tip: 'Vérifiez que la période n’exclut pas les premières ou dernières heures de service.' },
    { title: 'Lire les résultats', description: 'Comparez les tickets, les recettes, les dépenses et les indicateurs disponibles selon votre plan et vos droits.', tip: 'Le chiffre encaissé n’est pas toujours égal au chiffre facturé.' },
    { title: 'Exporter', description: 'Vérifiez le filtre, puis exportez uniquement les données utiles à votre suivi ou à votre comptabilité.', tip: 'Conservez les exports dans un emplacement sécurisé.' },
  ]),
  subscription: guide('Abonnement', 'Le propriétaire peut consulter son offre et suivre les demandes de souscription.', [
    { title: 'Comparer les offres', description: 'Vérifiez le prix, les limites et les fonctionnalités du plan avant de le sélectionner.', tip: 'Tenez compte du nombre de stations et de laveurs réellement nécessaires.' },
    { title: 'Envoyer une demande', description: 'Choisissez le plan puis confirmez la demande selon le moyen de paiement disponible. Une demande envoyée n’est pas encore une activation.', tip: 'Conservez la référence communiquée par l’application.' },
    { title: 'Valider l’activation', description: 'Suivez le statut de la demande. Saisissez la référence ou le code uniquement dans le parcours prévu après validation par l’administration.', tip: 'Ne transmettez pas un code de validation à une autre personne.' },
  ]),
  support: guide('Support', 'Le support permet de transmettre une difficulté et de suivre sa résolution.', [
    { title: 'Créer une demande', description: 'Décrivez le problème, la rubrique concernée et ce que vous faisiez au moment où il est apparu.', tip: 'N’envoyez aucun mot de passe ni code secret dans le message.' },
    { title: 'Suivre la réponse', description: 'Ouvrez la conversation pour lire la réponse de l’équipe et fournir les précisions demandées.', tip: 'Gardez le même ticket de support pour un même problème.' },
    { title: 'Confirmer la résolution', description: 'Vérifiez que le problème est corrigé avant de considérer la demande comme résolue.', tip: 'Signalez si le dysfonctionnement persiste.' },
  ]),
  audit: guide('Journal d’audit', 'Le journal conserve une trace des actions importantes et facilite les contrôles.', [
    { title: 'Filtrer les événements', description: 'Utilisez les filtres disponibles pour retrouver une période, une station ou un type d’action.', tip: 'Le journal est destiné à la vérification, pas à la modification des opérations.' },
    { title: 'Lire le détail', description: 'Contrôlez l’auteur, la date et les éléments de contexte associés à l’événement.', tip: 'Une action d’audit ne prouve pas à elle seule qu’un paiement a été reçu.' },
    { title: 'Traiter une anomalie', description: 'En cas d’écart, vérifiez le ticket, la caisse et les droits de l’utilisateur concernés avant toute correction.', tip: 'N’effacez pas une trace pour faire disparaître une anomalie.' },
  ]),
  settings: guide('Paramètres et personnalisation', 'Conservez ici les réglages du compte et de la station ; les opérations courantes restent dans leurs rubriques dédiées.', [
    { title: 'Identité de la station', description: 'Personnalisez le nom affiché, le logo, les couleurs et les informations visibles sur les documents.', tip: 'Préférez un logo lisible et des couleurs suffisamment contrastées.' },
    { title: 'Expérience client', description: 'Ajustez les reçus, les messages et les éléments de communication destinés aux clients.', tip: 'Vérifiez un reçu après chaque modification importante.' },
    { title: 'Gérer les stations', description: 'Créez, sélectionnez ou modifiez les stations autorisées par votre plan.', tip: 'Vérifiez la station active avant une modification.' },
    { title: 'Sécuriser le compte', description: 'Mettez à jour le profil et le mot de passe. Gérez les permissions de l’équipe dans la section prévue.', tip: 'Utilisez un mot de passe unique et ne le partagez pas.' },
  ]),
  'webmaster-dashboard': guide('Console Webmaster', 'Le tableau de bord résume l’activité globale du réseau LavePro CI.', [
    { title: 'Suivre les indicateurs', description: 'Consultez les comptes, stations, tickets, abonnements et demandes en attente.', tip: 'Les chiffres globaux servent au pilotage ; ouvrez le détail avant une décision.' },
    { title: 'Traiter les priorités', description: 'Utilisez les raccourcis pour ouvrir les demandes de paiement, les clients ou le support.', tip: 'Traitez les demandes les plus anciennes et les cas bloquants en priorité.' },
    { title: 'Contrôler les tendances', description: 'Comparez l’activité du réseau et consultez les événements récents.', tip: 'Vérifiez les filtres de période avant de comparer les volumes.' },
  ]),
  'webmaster-clients': guide('Clients et stations', 'Cette rubrique centralise les comptes et leurs stations.', [
    { title: 'Rechercher un compte', description: 'Retrouvez un utilisateur ou une station à partir des informations affichées.', tip: 'Vérifiez l’identité et la station avant toute action.' },
    { title: 'Contrôler le statut', description: 'Consultez l’état du compte et les informations de souscription ou d’essai.', tip: 'Une extension d’essai doit répondre à une demande justifiée.' },
    { title: 'Intervenir avec prudence', description: 'Modifiez un statut ou une période uniquement lorsque la demande est vérifiée et autorisée.', tip: 'Conservez la traçabilité des opérations sensibles.' },
  ]),
  'webmaster-payments': guide('Abonnements et paiements', 'Cette rubrique suit les demandes et leur validation administrative.', [
    { title: 'Examiner la demande', description: 'Contrôlez le propriétaire, la station, le plan, le montant et les informations de référence.', tip: 'Ne validez jamais une demande sans preuve de paiement.' },
    { title: 'Émettre ou transmettre une référence', description: 'Utilisez les actions prévues pour générer et transmettre une référence de paiement au propriétaire.', tip: 'Une référence doit être unique et rester liée à une seule demande.' },
    { title: 'Finaliser le suivi', description: 'Vérifiez le statut après validation ou rejet et assurez-vous que le propriétaire a reçu l’information.', tip: 'Ne communiquez jamais de secrets d’administration.' },
  ]),
  'webmaster-support': guide('Centre de support Webmaster', 'Le Webmaster traite les demandes remontées par les stations.', [
    { title: 'Filtrer les conversations', description: 'Recherchez par sujet, propriétaire, station ou contenu et filtrez par statut.', tip: 'Utilisez la recherche pour éviter d’ouvrir plusieurs demandes identiques.' },
    { title: 'Répondre au client', description: 'Ouvrez la conversation, demandez les informations manquantes et donnez une réponse concrète.', tip: 'Ne demandez jamais de mot de passe, code de validation ou clé privée.' },
    { title: 'Mettre à jour le statut', description: 'Faites évoluer le statut selon le traitement réel et confirmez la résolution avec le client.', tip: 'Ne marquez pas une demande résolue tant que le problème reste actif.' },
  ]),
  'webmaster-audit': guide('Audit réseau', 'Le journal d’audit permet de contrôler les opérations sensibles sur le réseau.', [
    { title: 'Choisir les filtres', description: 'Filtrez les événements par station, acteur, période ou type d’action.', tip: 'Commencez par réduire le périmètre avant d’analyser les détails.' },
    { title: 'Examiner une action', description: 'Vérifiez l’auteur, l’heure, le contexte et les données de l’événement.', tip: 'Comparez avec les tickets et les paiements concernés.' },
    { title: 'Documenter une anomalie', description: 'Enregistrez le contexte de l’anomalie et faites intervenir un administrateur habilité.', tip: 'N’altérez pas les traces d’audit.' },
  ]),
  'webmaster-access': guide('Accès et rôles', 'Cette zone contrôle qui peut accéder à la console et aux stations.', [
    { title: 'Examiner les comptes', description: 'Vérifiez le compte, le rôle et les invitations en attente.', tip: 'Un rôle doit correspondre à une responsabilité réelle.' },
    { title: 'Contrôler les invitations', description: 'Vérifiez la station et le destinataire avant de créer, révoquer ou accepter une invitation.', tip: 'Révoquez les invitations obsolètes ou envoyées à la mauvaise personne.' },
    { title: 'Limiter les droits', description: 'Attribuez le niveau d’accès minimal nécessaire et révisez-le régulièrement.', tip: 'Gardez les droits SuperAdmin strictement réservés.' },
  ]),
  'webmaster-password': guide('Sécurité du compte Webmaster', 'Protégez l’accès à l’administration centrale.', [
    { title: 'Choisir un mot de passe robuste', description: 'Utilisez un mot de passe long, unique et non réutilisé sur un autre service.', tip: 'Un gestionnaire de mots de passe facilite la gestion.' },
    { title: 'Mettre à jour l’accès', description: 'Saisissez le nouveau mot de passe et sa confirmation, puis validez la modification.', tip: 'Ne partagez pas les identifiants entre administrateurs.' },
    { title: 'Vérifier la session', description: 'Après modification, vérifiez que la connexion fonctionne et déconnectez les appareils qui ne doivent plus avoir accès.', tip: 'En cas de doute, révoquez les sessions et vérifiez les comptes autorisés.' },
  ]),
  'webmaster-seasonal': guide('Campagnes saisonnières', 'Les campagnes ajoutent une expérience visuelle temporaire à l’application.', [
    { title: 'Choisir une campagne', description: 'Sélectionnez le thème, la période et les surfaces sur lesquelles il doit apparaître.', tip: 'Prévoyez une date de fin explicite.' },
    { title: 'Prévisualiser', description: 'Testez les animations sur les surfaces prévues et vérifiez le rendu mobile.', tip: 'Respectez les préférences de réduction des animations et les performances.' },
    { title: 'Publier et surveiller', description: 'Publiez uniquement après validation et contrôlez que la campagne s’active et se termine aux dates prévues.', tip: 'Évitez de lancer plusieurs campagnes concurrentes sur la même surface.' },
  ]),
  'webmaster-catalog': guide('Catalogue global', 'Le catalogue global fournit une base de services partagée que les stations peuvent personnaliser.', [
    { title: 'Examiner le catalogue', description: 'Consultez les catégories, prestations, forfaits, suppléments et équipements partagés.', tip: 'Le catalogue global ne doit pas écraser les tarifs personnalisés des stations.' },
    { title: 'Modifier un élément', description: 'Vérifiez le libellé, la catégorie, la compatibilité et les informations tarifaires avant validation.', tip: 'Privilégiez la désactivation lorsque des stations utilisent déjà un élément.' },
    { title: 'Contrôler l’impact', description: 'Vérifiez que la modification est cohérente pour les stations et que les anciennes données restent lisibles.', tip: 'Les tickets existants doivent conserver leur historique et leur prix snapshot.' },
  ]),
};

export const OWNER_GUIDE_IDS: readonly OwnerTab[] = [
  'dashboard', 'bays', 'tickets', 'fleets', 'loyalty', 'team', 'payroll',
  'attendance', 'performance', 'pricing', 'finance', 'cash', 'reports',
  'subscription', 'support', 'audit', 'settings',
];

export const WEBMASTER_GUIDE_IDS: readonly `webmaster-${WebmasterGuideTab}`[] = [
  'webmaster-dashboard', 'webmaster-clients', 'webmaster-payments',
  'webmaster-support', 'webmaster-audit', 'webmaster-access',
  'webmaster-password', 'webmaster-seasonal', 'webmaster-catalog',
];

export function getPracticalGuide(id: GuideId): PracticalGuide {
  return PRACTICAL_GUIDES[id];
}
