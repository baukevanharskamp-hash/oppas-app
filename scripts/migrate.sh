#!/usr/bin/env bash
# Draait alle database-updates uit supabase/migrations die nog niet gedraaid zijn, op volgorde.
# Elke update gaat in één transactie: lukt iets niet, dan verandert er niets en stopt het script.
set -euo pipefail
: "${DATABASE_URL:?Zet DATABASE_URL (de verbindingsstring van Supabase).}"
cd "$(dirname "$0")/.."
PSQL=(psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -X)

echo "Al gedraaid:"
"${PSQL[@]}" -tA -f scripts/migrate-bootstrap.sql | sed 's/^/  /'

for f in supabase/migrations/*.sql; do
  name=$(basename "$f" .sql)
  [[ "$name" =~ ^[0-9]{4}_[a-z0-9_]+$ ]] || { echo "Overgeslagen: $f (rare naam)"; continue; }
  done=$("${PSQL[@]}" -tA -c "select 1 from public.schema_migrations where name = '$name'")
  if [[ -n "$done" ]]; then continue; fi
  echo "Bezig: $name"
  { cat "$f"; printf "\ninsert into public.schema_migrations(name) values ('%s');\n" "$name"; } | "${PSQL[@]}" -1 -f -
  echo "Klaar: $name"
done
echo "Database is bij."
