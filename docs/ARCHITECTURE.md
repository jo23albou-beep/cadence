# Cadence — Analyse & architecture

> Assistant d'organisation scolaire : emploi du temps, to-do list et planning de travail
> généré automatiquement.

Ce document répond aux six points de la phase de conception, puis décrit la feuille de route.

---

## 1. Analyse du concept et fonctionnalités essentielles

### La promesse
« Je n'ai plus à me demander quoi travailler ni quand. » Tout le reste sert cette promesse.
Une fonctionnalité qui ne rend pas le planning **plus juste** ou **plus facile à suivre**
n'entre pas dans le MVP.

### Les trois sources de vérité
1. **Le temps occupé** : cours, activités, transports, créneaux bloqués.
2. **Le travail à faire** : devoirs, contrôles, tâches personnelles, avec durée et échéance.
3. **Les préférences** : quand, combien et comment l'élève veut travailler.

Le planificateur combine ces trois sources pour produire le **temps de travail planifié**.

### Fonctionnalités par priorité

| Priorité | Fonctionnalité | Pourquoi |
|---|---|---|
| **MVP** | Emploi du temps manuel (cours récurrents, semaines A/B, activités, créneaux bloqués) | Sans le temps occupé, pas de planning possible |
| **MVP** | To-do list complète (matière, échéance, durée, priorité, type, notes) | C'est la donnée d'entrée du planificateur |
| **MVP** | Disponibilités et préférences (plages par jour, durée cible, sessions courtes/longues, pauses) | Rend le planning réaliste |
| **MVP** | Moteur de planification (échéances, charge, révisions espacées, pauses, objectifs par matière) | Le cœur du produit |
| **MVP** | Replanification : sessions manquées, tâche non terminée, sessions verrouillées | Le planning doit rester vivant |
| **MVP** | Onboarding (questions de la première utilisation) | Personnalisation dès la première minute |
| **MVP** | Dashboard du jour, calendrier hebdo (glisser-déposer), vue planning | L'expérience quotidienne |
| V2 | Connexion Pronote / École Directe + synchronisation | Dépend d'API non officielles (voir §3) |
| V2 | Comptes utilisateurs, multi-appareils | Nécessaire avant la mise en ligne publique |
| V2 | Couche LLM : objectifs en langage naturel, estimation de durée, commandes (« décale mes maths à demain ») | Confort, pas fiabilité |
| V2 | Apprentissage des durées réelles (ratio temps passé / temps estimé par matière) | Affine les estimations |
| V3 | PWA + notifications (« ta session de maths commence dans 10 min »), mode hors-ligne | Usage mobile quotidien |
| V3 | Statistiques hebdomadaires, séries (streaks) | Motivation |

### Principes produit
- **L'utilisateur garde la main.** Tout ce que l'élève déplace ou modifie est *verrouillé* :
  la régénération ne le touche plus.
- **Expliquer plutôt qu'imposer.** Chaque session a une raison visible (« Révision 2/3 —
  contrôle vendredi »). Ce qui ne rentre pas est signalé avec la cause (« il manque 45 min
  avant jeudi »), jamais ignoré en silence.
- **Pas de surcharge.** Une durée cible par jour (souple) et une durée maximale (stricte).

---

## 2. Architecture technique

```
┌────────────────────────────── Next.js (App Router) ──────────────────────────────┐
│                                                                                   │
│  UI (React Server Components + composants client)                                 │
│   ├─ Dashboard · Emploi du temps · Tâches · Planning · Paramètres · Onboarding    │
│   └─ Mutations via Server Actions (validation Zod)                                │
│                                                                                   │
│  Couche serveur (src/server)                                                      │
│   ├─ actions/        → points d'entrée des mutations, déclenchent la replanif.    │
│   ├─ queries.ts      → lectures agrégées pour les pages                           │
│   ├─ planner-service → charge les données, appelle le moteur, persiste            │
│   └─ integrations/   → (V2) connecteurs Pronote / École Directe                   │
│                                                                                   │
│  Domaine pur (src/lib) — sans I/O, testé unitairement                             │
│   ├─ planner/        → moteur de planification                                    │
│   ├─ recurrence.ts   → expansion des cours récurrents (semaines A/B, exceptions)  │
│   └─ time.ts         → dates locales "YYYY-MM-DD" + minutes depuis minuit         │
│                                                                                   │
└───────────────────────────────────┬───────────────────────────────────────────────┘
                                    │ Drizzle ORM
                              SQLite (libSQL)  →  Turso ou PostgreSQL en production
```

### Choix structurants
- **Le moteur de planification est une fonction pure** (`plan(input) → output`) : aucune
  dépendance à la base, au réseau ou à l'heure système. On peut le tester sur des scénarios
  précis, il est déterministe et explicable.
- **Le temps est stocké en « heure murale »** : une date locale `YYYY-MM-DD` et des minutes
  depuis minuit. Un cours de 8 h reste à 8 h quel que soit le fuseau du serveur. Le fuseau
  de l'utilisateur (`Europe/Paris` par défaut) sert uniquement à calculer « maintenant ».
- **Les données externes ont une provenance** (`source`, `externalId`) : la synchronisation
  Pronote / École Directe sera une mise à jour idempotente qui ne touche pas aux saisies
  manuelles.
- **Toutes les tables sont rattachées à un `userId`.** Chaque élève a son compte
  (identifiant + mot de passe haché avec scrypt, sessions en base, cookie httpOnly :
  `src/server/auth.ts`). `getCurrentUser()` lit la session ; tout le reste filtre déjà par
  `userId`. `APP_PASSWORD` sert de code d'invitation à l'inscription.

---

## 3. Connexion à École Directe et Pronote

### Constat
**Aucune des deux plateformes ne propose d'API publique officielle** pour des applications
tierces. Tout passe par des API non documentées, que la communauté a rétro-ingéniérées.

| | Pronote (Index Éducation) | École Directe (Aplim) |
|---|---|---|
| API officielle | Non | Non |
| Bibliothèques communautaires | `pawnote` (TypeScript), `pronotepy` (Python) | Documentation communautaire de l'API JSON (`api.ecoledirecte.com`), plusieurs clients JS/Python |
| Authentification | Identifiants Pronote, **QR code / jeton** de l'app mobile, ou **ENT via CAS** (variable selon académie/région) | Identifiant + mot de passe, puis **question de double authentification** (QCM) ; jeton de session |
| Données accessibles | Emploi du temps (avec cours annulés/modifiés), cahier de textes (devoirs), évaluations/devoirs surveillés selon la configuration de l'établissement | Emploi du temps, cahier de textes, notes ; les contrôles apparaissent souvent comme devoirs |
| Stabilité | Protocole chiffré qui change avec les versions de Pronote | Changements d'API ponctuels (ex. ajout de la double authentification) |

> Points à revérifier au moment de l'intégration (l'écosystème évolue vite) : état de
> maintenance des bibliothèques, méthodes de connexion ENT supportées, conditions
> d'utilisation des éditeurs.

### Contraintes
1. **Fragilité** : une mise à jour de l'éditeur peut casser la connexion du jour au
   lendemain. → L'appli doit **fonctionner pleinement sans connexion** (saisie manuelle =
   citoyen de première classe), et une synchro en échec doit se signaler sans rien casser.
2. **Sécurité des identifiants** : on ne stocke jamais un mot de passe en clair. On
   privilégie les jetons de session/rafraîchissement (le QR code Pronote en fournit un) ;
   à défaut, chiffrement AES-256-GCM côté serveur avec une clé hors base, et suppression
   immédiate à la déconnexion.
3. **Exécution côté serveur obligatoire** : CORS et protocoles chiffrés empêchent de le
   faire depuis le navigateur.
4. **RGPD et mineurs** : données scolaires d'élèves souvent mineurs. En France, le
   consentement seul suffit à partir de 15 ans ; en dessous, accord parental requis.
   Minimisation des données (pas de notes si on n'en a pas besoin), droit à l'effacement,
   hébergement UE.
5. **Conditions d'utilisation** : l'usage d'API non officielles se fait aux risques de
   l'éditeur de l'appli ; il est prudent d'en informer l'utilisateur et de prévoir un
   repli manuel.

### État : connecteur École Directe livré

Implémenté dans `src/server/integrations/ecoledirecte/` et vérifié contre l'API réelle pour
la partie publique du protocole (cookie `GTK`, codes d'erreur) :

- `client.ts` : connexion calquée sur MoyennesED (github.com/diegofino15/moyennesed-v4),
  application en production : cookies `GTK` neufs à chaque connexion (renvoyés avec
  `X-Gtk`), identifiant et mot de passe encodés, `fa: [{ cn, cv, uniq: false }]` ; en cas de
  question de sécurité (code 250), jeton temporaire + `2fa-Token`, puis nouvelle connexion
  complète avec les clés `cn`/`cv`, réutilisées ensuite à chaque resynchronisation ;
- `mapping.ts` : cours → événements datés, cahier de textes → tâches (HTML décodé, type de
  travail et durée devinés, interrogations → contrôles), matières reconnues ou créées ;
- `service.ts` : connexion en plusieurs étapes, import idempotent (`source` + `externalId`),
  resynchronisation automatique, identifiants chiffrés (`crypto.ts`).

Le parcours complet (connexion, question de sécurité, choix de l'élève, import, planning)
est testé de bout en bout contre un faux serveur qui reproduit le protocole. La partie
authentifiée de l'API n'a pas pu être vérifiée sans compte réel : si École Directe change un
format, l'erreur s'affiche dans Paramètres sans rien casser.

### Architecture (Pronote à venir)
```ts
interface SchoolConnector {
  provider: "pronote" | "ecoledirecte";
  authenticate(credentials): Promise<Session>;          // jeton > mot de passe
  fetchTimetable(range): Promise<ExternalLesson[]>;      // y compris annulations
  fetchHomework(range): Promise<ExternalHomework[]>;
  fetchEvaluations?(range): Promise<ExternalEvaluation[]>;
}
```
- Un job de synchronisation (toutes les 2–4 h + à l'ouverture de l'app) normalise les
  données vers `events`, `event_exceptions` et `tasks` avec `source` + `externalId`.
- **Upsert idempotent** : un devoir déjà connu est mis à jour, jamais dupliqué ; les champs
  modifiés par l'élève (durée estimée, priorité) sont conservés.
- Un cours annulé devient une `event_exception` → du temps libre en plus pour le planning.
- Un nouveau devoir déclenche automatiquement une replanification (comme une saisie
  manuelle).
- L'interface de connecteur et le format normalisé sont dans `src/server/integrations/`.

---

## 4. Le système de planification intelligente

### Pourquoi un moteur algorithmique, et pas un LLM, au cœur du système
Un planning doit respecter des **contraintes dures** (pas de chevauchement, échéances,
durée maximale par jour). Un LLM peut produire un planning plausible mais faux (sessions
qui se chevauchent, devoir placé après son échéance), coûte à chaque génération et n'est
pas reproductible. Le cœur est donc un **moteur d'optimisation déterministe**, rapide
(< 10 ms), testable et explicable. Le LLM viendra en V2 *autour* du moteur :
transformer « je veux plus de maths » en poids, estimer la durée d'un devoir à partir de
sa description, piloter le planning en langage naturel. Le moteur garantit la validité de
ce qui est proposé.

### Entrées
- Créneaux occupés (cours, activités, créneaux bloqués) sur l'horizon de planification.
- Sessions fixes : déjà faites, ou verrouillées par l'utilisateur.
- Tâches à planifier avec le **temps restant** = estimé − déjà fait − déjà verrouillé.
- Préférences : plages de disponibilité par jour, durée cible/jour, durée max/jour, durée
  de session préférée et minimale, pause, battement autour des cours/activités, moment
  préféré (plutôt tôt / plutôt tard), jours de repos.
- Matières : poids (normale / prioritaire) et objectif hebdomadaire de travail en plus.

### Algorithme
1. **Calcul du temps libre**, jour par jour : plages de disponibilité − occupations (avec
   battement) − sessions fixes (avec pause) − passé.
2. **Découpage** de chaque tâche en sessions de la durée préférée (une tâche de 100 min
   avec des sessions de 45 min → 2 × 50 min, pas 45 + 45 + 10).
3. **Échéance effective** : un devoir « pour jeudi » doit être fini **mercredi soir**. Un
   contrôle aussi, avec la dernière révision idéalement la veille.
4. **Ordre de traitement** : échéance la plus proche d'abord (*Earliest Deadline First*,
   optimal pour tenir les échéances), puis priorité, puis poids de la matière.
5. **Placement par score** : pour chaque session, on évalue tous les jours possibles et on
   choisit le meilleur. Le score combine :
   - **charge du jour** (pénalité croissante quand on approche de la durée cible, forte
     au-delà ; la durée max est une contrainte dure) → répartition équilibrée ;
   - **marge avant échéance** (éviter de tout faire la veille) ;
   - **révisions espacées** pour les contrôles : les sessions visent des jours répartis
     avant le contrôle (effet d'espacement), la dernière la veille ;
   - **pas deux fois la même tâche le même jour** si on peut l'éviter ; variété des matières ;
   - **priorité** : les tâches importantes sont avancées.
6. **Repli** : si aucune place, on réduit la session à la durée minimale ; si toujours rien,
   la partie restante est signalée comme **non planifiée, avec la raison**.
7. **Objectifs par matière** : une fois les échéances assurées, le temps libre restant (sous
   la durée cible) accueille des sessions d'**approfondissement** dans les matières que
   l'élève veut renforcer, jusqu'à l'objectif hebdomadaire.

### Dynamique
- **Régénérer** remplace les sessions futures automatiques ; les sessions faites et
  verrouillées sont conservées.
- **Session non faite** : elle passe en « manquée », son temps redevient « restant » et
  est replacé à la prochaine génération.
- **Replanification automatique** (désactivable) après chaque changement : nouvelle tâche,
  cours modifié, préférences.
- **Déplacer** une session (glisser-déposer) la **verrouille**.

---

## 5. Structure de la base de données

```
users ─┬─ preferences (1:1)
       ├─ subjects ──────────────┐
       ├─ events ── event_exceptions
       ├─ tasks ─────────────────┤ (subject_id)
       ├─ work_sessions ─────────┘ (task_id, subject_id)
       ├─ plan_runs
       └─ school_connections (V2)
```

| Table | Champs clés |
|---|---|
| `users` | id, name, level, onboarded_at |
| `preferences` | availability (JSON : plages par jour), daily_target_weekday/weekend, daily_max, session_minutes, min_session_minutes, break_minutes, buffer_minutes, preferred_period, rest_days (JSON), horizon_days, auto_replan, week_a_reference, timezone |
| `subjects` | name, color, weight (1 normale · 2 prioritaire), weekly_goal_minutes |
| `events` | kind (class · activity · blocked), title, subject_id, location, recurrence (weekly · once), weekday, date, start_minute, end_minute, week_parity (all · A · B), valid_from, valid_until, source, external_id |
| `event_exceptions` | event_id, date (occurrence annulée) |
| `tasks` | title, subject_id, kind (devoir · controle · perso), work_type (exercices · révision · lecture · rédaction · oral · projet · autre), due_date, estimated_minutes, priority (1–3), notes, status (todo · done), completed_at, source, external_id |
| `work_sessions` | task_id?, subject_id?, kind (task · focus), label, date, start_minute, end_minute, status (planned · done · missed), locked, origin (auto · manual), actual_minutes, plan_run_id |
| `plan_runs` | created_at, unplaced (JSON), stats (JSON) |
| `school_connections` | provider, status, last_sync_at, encrypted_token, last_error |

---

## 6. Stack technique

| Couche | Choix | Raison |
|---|---|---|
| Framework | **Next.js 16** (App Router, Server Actions) + **React 19** | Front et back dans un seul projet, rendu serveur rapide, déploiement simple (Vercel, Docker) |
| Langage | **TypeScript** strict | Fiabilité du moteur et des données |
| Style | **Tailwind CSS 4** + variables CSS (thème clair/sombre) | Interface sur mesure, légère |
| Base | **SQLite via libSQL** + **Drizzle ORM** | Zéro configuration en dev ; passage à Turso (libSQL hébergé) ou PostgreSQL sans réécrire les requêtes |
| Validation | **Zod** | Toutes les entrées des Server Actions sont validées |
| Tests | **Vitest** | Moteur, récurrence et dates couverts par des tests unitaires |
| Icônes / toasts | lucide-react, sonner | |

### Évolutions prévues
- **Auth** : Auth.js ou Better Auth (e-mail + lien magique) → `getCurrentUser()`.
- **Jobs** : synchronisation périodique (cron Vercel / worker BullMQ).
- **LLM** : API Claude pour la couche langage naturel, toujours validée par le moteur.
- **PWA** : manifeste, service worker, notifications push.

---

## Feuille de route

1. **MVP (ce dépôt)** : emploi du temps manuel, to-do list, disponibilités, moteur,
   interface complète, onboarding.
2. **V2** : comptes, connecteurs Pronote / École Directe, couche LLM, apprentissage des
   durées réelles.
3. **V3** : PWA + notifications, statistiques, partage avec les parents (lecture seule).
