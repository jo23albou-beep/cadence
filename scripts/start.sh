#!/usr/bin/env bash
# Lancement de Cadence dans GitHub Codespaces (appelé automatiquement à chaque ouverture).
# Récupère la dernière version, installe, met la base à jour, construit si besoin, démarre.
set -e
cd "$(dirname "$0")/.."

if curl -s -o /dev/null --max-time 2 http://localhost:3000; then
  echo "✓ Cadence tourne déjà : onglet « Ports », ligne Cadence, icône 🌐."
  exit 0
fi

echo "→ Recherche de mises à jour…"
git pull --ff-only --quiet 2>/dev/null || echo "  (pas de mise à jour récupérée, on continue)"

if [ ! -d node_modules ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then
  echo "→ Installation des dépendances…"
  npm install --no-audit --no-fund
fi

npm run --silent db:migrate

COMMIT="$(git rev-parse HEAD)"
if [ ! -f .next/BUILD_ID ] || [ "$(cat .next/.cadence-commit 2>/dev/null)" != "$COMMIT" ]; then
  echo "→ Préparation de Cadence (1 à 2 minutes la première fois)…"
  npx next build > /tmp/cadence-build.log 2>&1 || { cat /tmp/cadence-build.log; exit 1; }
  echo "$COMMIT" > .next/.cadence-commit
fi

echo "✓ Cadence démarre : elle s'ouvre dans un nouvel onglet (sinon : onglet « Ports » → 🌐)."
exec npx next start -p 3000
