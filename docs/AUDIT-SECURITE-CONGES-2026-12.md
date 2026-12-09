# FONAREDD : audit sécurité (RBAC), congés, présence et performance

Décembre 2026. Branche `claude/project-thread-6ql6hb` (basée sur la refonte UX).

## 1. Ce qui a été trouvé et corrigé

### Failles critiques (corrigées)
| Problème | Risque | Correction |
|---|---|---|
| `/api/rbac/roles-permissions`, `/api/rbac/roles/[id]/permissions`, `/api/rbac/utilisateurs` (POST) sans contrôle de droits | **N'importe quel utilisateur connecté pouvait s'attribuer tous les droits ou créer un compte administrateur** | Écriture réservée à `ROLE_MANAGE` / `USER_MANAGE` / `MODULE_ADMIN` |
| 24 API `/api/hikvision/*` (présences, rapports, import, config lecteur) sans authentification | Lecture des présences, modification de la config du lecteur par n'importe qui | Lecture : `MODULE_PERSONNEL` / `PRESENCE_VIEW` ; écriture : `PRESENCE_MANAGE` / `MODULE_PERSONNEL` |
| `/api/notifications/stream?userId=X` | Écouter en direct les notifications d'un autre agent | Le flux est désormais celui de l'utilisateur connecté, quel que soit le paramètre |
| `/api/conge/solde` (GET/PUT/POST) sans authentification | Lire et **modifier le solde de n'importe qui** | Lecture : soi-même ou gestionnaire ; modification : gestionnaires uniquement |
| `/api/conge/non-justifie-retrait*`, `scheduler/*`, `notifications/send*`, `retry-emails`, `test/services` ouverts | Retraits, recalcul des soldes, envoi d'e-mails par n'importe qui | Permissions dédiées ; tâches planifiées via en-tête `x-cron-secret` (`CRON_SECRET`) |
| Justificatifs (certificats médicaux) dans `public/uploads` | Accessibles sans connexion par URL | Stockés dans `storage/` (hors public), `/uploads/conge` bloqué, téléchargement par API avec contrôle d'accès |
| Pièces jointes visibles par toute personne ayant le module Congés | Données de santé exposées | Accès limité au **demandeur, aux validateurs assignés à la demande et aux RH** |
| Circuit d'une demande (`traitements-list?demandeId=`) visible par tous | Fuite d'information | Même règle demandeur / validateurs / RH |
| Modifier/supprimer la demande d'un autre | Altération | Réservé au demandeur ou aux gestionnaires |
| Saisie manuelle (congé validé + débit de solde) ouverte à tout demandeur | Fraude possible | Réservée à `CONGE_MANAGE`, `CONGE_TRAITEMENT(_ACT)`, `MODULE_ADMIN` |
| Pages admin/personnel ouvrables par URL directe sans le droit de la page | Écran visible (API déjà protégées) | Garde par page alignée sur le plan de navigation ; sans session, retour à la connexion |
| Marquer comme lues les notifications d'un autre | Altération | Uniquement les siennes |

### Notifications de congés
- **In-app (file d'attente)** : déjà ciblée sur les validateurs assignés par phase (procédure `sp_conge_after_insert`). Vérifié.
- **E-mail ajouté** : à la création, seul le **premier validateur** reçoit un e-mail ; à chaque étape validée, seuls les **validateurs de l'étape suivante** ; le **demandeur** est informé en cas de refus et à l'approbation finale. Jamais d'envoi collectif.
- **Son** : volume réduit (25 %), au plus un son toutes les 20 s, et bouton « Couper le son des notifications » dans le menu utilisateur.
- La vue « tous les traitements » utilise maintenant la permission `CONGE_TRAITEMENT_VIEW_ALL` (en plus des anciens rôles 11/12/17).

### Performance et confort
- **Une seule connexion temps réel par onglet** au lieu de 4 : les navigateurs limitent à 6 connexions par site, les 4 flux SSE bloquaient les appels API (cause directe de latence).
- **Cache de 15 s du profil** : avant, chaque appel API relisait l'utilisateur, son rôle, ses permissions et services en base (avec des logs). Vidé automatiquement à chaque modification de droits.
- **Indicateur global** : barre fine en haut pour toute navigation/lecture ; au-delà de 400 ms d'une action (enregistrer, valider…), voile léger « Veuillez patienter… » qui empêche aussi les doubles clics. Aucune page à modifier.

### « Modifier » sur les saisies manuelles
- Congés : liste « Saisies récentes » avec **Modifier** (l'ancien débit est rendu puis recalculé) et **Supprimer** (solde rétabli).
- Présence : bouton **Modifier** sur les pointages manuels du jour (reprend l'heure dans le formulaire).

## 2. À configurer sur le serveur (.env)
- `JWT_SECRET` : **obligatoire**, sinon une valeur par défaut connue permettrait de forger une session.
- `EMAIL_SERVER_HOST/PORT/USER/PASSWORD`, `EMAIL_FROM`, `EMAIL_PUBLIC_BASE_URL` (lien dans les e-mails). Le mot de passe Gmail présent dans le code sert encore de secours : **le changer** puis le retirer.
- `CRON_SECRET` pour le recalcul mensuel des soldes.
- Optionnel `CONGE_UPLOADS_DIR`. Les anciens justificatifs restent lisibles ; les déplacer de `public/uploads/conge` vers `storage/uploads/conge`.

## 3. Ce qu'un SIRH congés/absences complet propose et qui manque encore
Priorité 1 (à montrer au client) :
1. **Acquisition automatique des droits** (ex. 2,5 j/mois ou selon ancienneté) et **report / expiration** des reliquats (ex. report max N jours jusqu'au 31 mars).
2. **Calendrier d'équipe / planning des absences** par service, avec alerte de chevauchement (deux personnes clés absentes).
3. **Délégation et intérim des validateurs** (absence du superviseur → délégué), relance et **escalade automatique** après N jours sans réponse (SLA).
4. **Annulation / modification d'une demande approuvée** avec re-crédit du solde et trace.
5. **Justificatif obligatoire selon le type** (ex. maladie > 2 jours), délai de dépôt, statut « en attente de justificatif ».
6. **Journal d'audit** (qui a fait quoi, quand, avant/après) sur demandes, soldes, droits et pièces jointes, consultable par l'admin.

Priorité 2 :
7. Demi-journées et heures (permissions courtes).
8. Types paramétrables : décompte jours ouvrés/calendaires, plafond annuel, pièces exigées, impact paie.
9. Relevé individuel de solde (PDF) et export paie mensuel.
10. Tableau de bord RH : taux d'absentéisme, absences par motif/service, soldes à risque de perte.
11. Politique de conservation des justificatifs médicaux (durée, purge) et consentement.

## 4. Liens congés ↔ présence à renforcer
- La présence ne compte comme « en congé » que les demandes au statut `APPROUVEE`. **À vérifier en base** : l'approbation finale du circuit doit bien passer la demande à `APPROUVEE` (aucun code applicatif ne le fait ; probablement un trigger MySQL). Sinon un agent en congé validé apparaît « absent ».
- Rapprochement automatique : absence non pointée sans congé → proposer « absence à justifier » à l'agent (avec dépôt de justificatif), au lieu d'un simple retrait « non justifié ».
- Retour de congé : comparer la date de retour déclarée au premier pointage réel.
- Pointage pendant un congé approuvé : alerte (congé à écourter ou erreur).
- Jours fériés : un seul calendrier (`calendrier`) partagé par le décompte des congés et le calcul de présence (déjà le cas pour la saisie manuelle, à généraliser).

## 5. Normes de référence
- **ISO/IEC 27001 / 27002** : contrôle d'accès par rôle et moindre privilège (A.5.15, A.8.3), journalisation (A.8.15), protection des données de test et secrets (A.8.12, A.5.17). Traités ici : moindre privilège, séparation des données sensibles ; restant : journal d'audit, gestion des secrets.
- **ISO/IEC 27701 et RGPD** (et loi congolaise n°20/017 sur les télécommunications et le numérique pour les données personnelles) : les justificatifs médicaux sont des données sensibles, accès limité au strict nécessaire, durée de conservation à définir.
- **Convention OIT n°132** (congés payés) et **Code du travail de la RDC** : durée minimale des congés, fractionnement, report ; à refléter dans le paramétrage des types et des règles de report.
- **ISO 30414** (reporting capital humain) : indicateurs d'absentéisme pour le tableau de bord RH.
