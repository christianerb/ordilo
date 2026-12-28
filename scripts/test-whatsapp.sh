#!/usr/bin/env bash
set -euo pipefail

# Never reuse a linked checkout, an existing database or its credentials.
work=$(mktemp -d)
project="ordilo-wa-$(basename "$work" | tr -dc '[:alnum:]' | tr '[:upper:]' '[:lower:]')"
mkdir "$work/supabase"
cp -R supabase/migrations supabase/templates "$work/supabase/"
sed -E "s/^project_id = .*/project_id = \"$project\"/; s/5432([012])/5742\1/g" supabase/config.toml > "$work/supabase/config.toml"
# The production scheduler must never send a test job to the live service.
scheduler="$work/supabase/migrations/0096_scheduler_self_provisioned_token.sql"
sed 's|https://ordilo.de|http://127.0.0.1:1|g' "$scheduler" > "$work/scheduler.sql"
mv "$work/scheduler.sql" "$scheduler"
cleanup() {
  if ! supabase stop --workdir "$work" --no-backup >/dev/null 2>&1; then
    echo "Cleanup failed for $project. Retry supabase stop --workdir '$work' --no-backup" >&2
    exit 1
  fi
  rm -rf -- "$work"
}
trap cleanup EXIT
# The CLI prints generated credentials on successful startup.
supabase start --workdir "$work" -x studio,postgres-meta,mailpit,realtime,edge-runtime,storage-api,imgproxy,logflare,vector,supavisor >/dev/null
# Interactive QA starts with just the migrated schema. CI still runs every SQL contract.
if [[ "${ORDILO_STORIES:-}" != qa ]]; then
  for file in supabase/tests/whatsapp*.sql; do
    echo "Testing $file"
    docker exec -i "supabase_db_$project" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 -q < "$file"
  done
fi
config=$(supabase status --workdir "$work" -o json)
NEXT_PUBLIC_SUPABASE_URL=$(jq -er .API_URL <<< "$config")
[[ "$NEXT_PUBLIC_SUPABASE_URL" == http://127.0.0.1:57421 ]]
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=$(jq -er .PUBLISHABLE_KEY <<< "$config")
SUPABASE_SERVICE_ROLE_KEY=$(jq -er .SERVICE_ROLE_KEY <<< "$config")
export NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY SUPABASE_SERVICE_ROLE_KEY
case "${ORDILO_STORIES:-}" in
  live|smoke|qa) suite=stories ;;
  "") suite=local ;;
  *) exit 2 ;;
esac
ORDILO_WA_LOCAL=1 ./node_modules/.bin/vitest run "src/app/api/whatsapp/__tests__/$suite.test.ts"
# Use the same disposable database sequentially. The lab intercepts all model,
# web search and Meta calls, even if a developer has a local API key.
if [[ "$suite" == local && -z "${ORDILO_FAMILY_MODEL:-}" ]]; then
  ORDILO_WA_LOCAL=1 ./node_modules/.bin/vitest run src/app/api/whatsapp/__tests__/calendar-lab.test.ts
fi
