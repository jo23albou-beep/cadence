# Cadence

Assistant d'organisation scolaire : emploi du temps, to-do list et **planning de travail
généré automatiquement**, qui s'adapte à chaque changement.

> Analyse du concept, architecture, connexion Pronote / École Directe, moteur de
> planification et modèle de données : voir [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## ▶ Mettre Cadence en ligne (Vercel, gratuit)

Une adresse fixe (`https://<ton-projet>.vercel.app`), sur ordinateur et téléphone, à partager :
**chaque élève se connecte avec son propre compte École Directe** et ne voit que ses données.

1. **Compte** : https://vercel.com/signup → *Continue with GitHub*.
2. **Projet** : https://vercel.com/new → importer le dépôt `cadence` → dans
   *Environment Variables*, ajouter `APP_PASSWORD` = une longue phrase secrète (elle chiffre les identifiants
   École Directe ; personne n'a à la taper) → **Deploy**.
3. **Base de données** : dans le projet, onglet **Storage** → *Create Database* → **Turso**
   → créer (offre gratuite) → la connecter au projet.
   *Sinon* : créer une base sur https://turso.tech et ajouter à la main `DATABASE_URL`
   (`libsql://…`) et `DATABASE_AUTH_TOKEN`.
4. **Redéployer** : onglet *Deployments* → **⋯** sur le dernier → *Redeploy*.

Tant qu'une étape manque, le site affiche ce qu'il reste à faire. Le schéma de la base est
créé automatiquement. Ensuite, chaque modification poussée sur GitHub est mise en ligne
toute seule.

> Les identifiants École Directe sont chiffrés avec une clé dérivée d'`APP_PASSWORD`
> (ou de `CADENCE_SECRET` si défini) : la changer oblige chaque élève à reconnecter
> École Directe.
>
> Le fichier `vercel.json` place le serveur à Paris (`cdg1`) : depuis les États-Unis,
> École Directe refuse les connexions (« mot de passe invalide », code 505).

## Ouvrir Cadence dans GitHub Codespaces

[![Ouvrir Cadence](https://github.com/codespaces/badge.svg)](https://codespaces.new/jo23albou-beep/cadence?quickstart=1)

**https://codespaces.new/jo23albou-beep/cadence?quickstart=1**

Rien à installer : l'application tourne dans GitHub Codespaces et s'ouvre dans un nouvel
onglet. La première fois, compte 2 à 3 minutes de préparation ; ensuite le même lien
rouvre ton espace (avec tes données) en quelques secondes, à jour de la dernière version.

- Si l'onglet ne s'ouvre pas tout seul : en bas, onglet **Ports** → ligne **Cadence** → 🌐.
- L'espace s'arrête tout seul après 30 minutes d'inactivité (GitHub offre environ 60 h
  gratuites par mois). Il est supprimé après 30 jours sans utilisation.
- Pour le gérer : https://github.com/codespaces.

## Connexion à École Directe

Page **Connexion** : identifiant et mot de passe École Directe, puis la question de sécurité
si École Directe la pose. Un compte élève = un profil Cadence (un compte parent choisit
l'élève). Les sessions durent 180 jours ; Paramètres → Compte → **Se déconnecter**.
Cadence importe ensuite :

- l'**emploi du temps** des 4 prochaines semaines (cours annulés exclus : du temps libre en plus) ;
- les **devoirs** du cahier de textes, avec leurs consignes ; les interrogations deviennent
  des **contrôles** avec révisions espacées ;
- les **matières**, reconnues ou créées automatiquement.

La synchronisation se refait toute seule à chaque ouverture (si la précédente date de plus de
2 h) et le planning se recalcule. Durées et priorités réglées dans Cadence ne sont jamais
écrasées. Les identifiants sont chiffrés (AES-256-GCM) ; la clé est dans `data/.secret`
(ou la variable `CADENCE_SECRET`), jamais dans la base ni dans git.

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
│  ├─ integrations/      École Directe (client, conversion, synchro) + chiffrement
│  └─ user.ts            Utilisateur courant (seul point à changer pour l'auth)
├─ components/           UI (design system, calendrier, fenêtres d'édition)
└─ app/                  Pages (accueil, emploi du temps, tâches, planning, paramètres, onboarding)
```

## Prochaines étapes

1. Comptes utilisateurs (Auth.js / Better Auth) via `getCurrentUser()`.
2. Connecteur Pronote (École Directe : fait, voir `src/server/integrations/ecoledirecte/`).
3. Couche LLM : objectifs en langage naturel, estimation des durées, commandes vocales/texte.
4. PWA et notifications de début de session.
