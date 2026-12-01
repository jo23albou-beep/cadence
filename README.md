# Cadence

Assistant d'organisation scolaire : emploi du temps, to-do list et **planning de travail
généré automatiquement**, qui s'adapte à chaque changement.

> Analyse du concept, architecture, connexion Pronote / École Directe, moteur de
> planification et modèle de données : voir [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Démarrer sans rien installer (dans le navigateur)

1. Sur la page GitHub du dépôt, clique sur le bouton vert **Code**.
2. Onglet **Codespaces** → **Create codespace on main**.
3. Patiente 2 à 3 minutes : l'installation et le lancement sont automatiques, puis
   Cadence s'ouvre dans un onglet d'aperçu. Pour l'avoir en plein écran : onglet
   **Ports** en bas → ligne « Cadence » → icône 🌐.

Le codespace s'arrête tout seul après 30 minutes d'inactivité. Pour l'arrêter tout de
suite : https://github.com/codespaces → **⋯** à côté du codespace → **Stop codespace**.
Pour le relancer, même page → clic sur son nom. GitHub offre environ 60 h d'utilisation
gratuite par mois.

## Démarrer sur son ordinateur

Prérequis : Node.js 22+.

```bash
npm install
npm run dev
```

Ouvre http://localhost:3000 : l'onboarding pose quelques questions (matières, priorités,
rythme), puis propose de **commencer avec un exemple** (emploi du temps de première,
activités, une semaine de devoirs) ou de partir de zéro.

La base SQLite est créée automatiquement dans `data/cadence.db`.

| Commande | Rôle |
|---|---|
| `npm run dev` | Serveur de développement (applique les migrations avant) |
| `npm run build` puis `npm start` | Build et serveur de production |
| `npm test` | Tests unitaires (moteur de planification, dates, récurrence, calendrier) |
| `npm run lint` | Vérification TypeScript stricte |
| `npm run db:generate` | Génère une migration après modification de `src/server/db/schema.ts` |
| `npm run db:reset` | Repart d'une base vide |

Variables d'environnement facultatives : `DATABASE_URL` (par défaut `file:./data/cadence.db`,
accepte une URL Turso `libsql://…`) et `DATABASE_AUTH_TOKEN`.

## Ce que fait le MVP

- **Accueil** : la journée en un coup d'œil (cours, sessions à cocher, progression),
  tâches urgentes, prochains cours, sessions passées à confirmer.
- **Emploi du temps** : semaine (ordinateur) ou jour (mobile) ; cours récurrents avec
  semaines A/B, activités, créneaux bloqués, annulation d'un seul cours ; sessions
  **déplaçables à la souris** (glisser, ou tirer le bord pour changer la durée).
- **Tâches** : devoirs, contrôles, tâches perso ; matière, échéance, durée, priorité, type
  de travail, notes ; regroupées par échéance ou par matière ; progression et prochaine
  session affichées.
- **Planning** : charge par jour, sessions jour par jour, travail impossible à placer
  signalé **avec la raison et des pistes**, régénération, replanification automatique
  activable.
- **Paramètres** : profil, rythme (cible/max par jour, durée des sessions, pauses,
  battement après les cours, jours de repos), disponibilités par jour, matières
  prioritaires et objectifs hebdomadaires, activités.

### L'élève garde la main
Toute session déplacée ou ajoutée à la main est **verrouillée** : la régénération n'y
touche plus. « Pas faite » replace son temps ailleurs, « Je ne suis pas dispo » bloque le
créneau et replanifie, « Il me faut 15 min de plus » allonge l'estimation.

## Structure

```
src/
├─ lib/                  Domaine pur, sans I/O (testé)
│  ├─ planner/           Moteur de planification (engine.ts, types.ts)
│  ├─ recurrence.ts      Occurrences des cours (semaines A/B, exceptions)
│  └─ time.ts            Dates locales + minutes, formatage français
├─ server/
│  ├─ db/                Schéma Drizzle, client, migrations
│  ├─ actions/           Server Actions (validation Zod → mutation → replanification)
│  ├─ planner-service.ts Charge les données, appelle le moteur, persiste
│  ├─ queries.ts         Lectures agrégées pour les pages
│  ├─ integrations/      Contrat des futurs connecteurs Pronote / École Directe
│  └─ user.ts            Utilisateur courant (seul point à changer pour l'auth)
├─ components/           UI (design system, calendrier, fenêtres d'édition)
└─ app/                  Pages (accueil, emploi du temps, tâches, planning, paramètres, onboarding)
```

## Prochaines étapes

1. Comptes utilisateurs (Auth.js / Better Auth) via `getCurrentUser()`.
2. Connecteurs Pronote et École Directe (contrat dans `src/server/integrations/types.ts`).
3. Couche LLM : objectifs en langage naturel, estimation des durées, commandes vocales/texte.
4. PWA et notifications de début de session.
