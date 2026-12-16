#!/usr/bin/env bash
# Run only against a disposable migrated local database via PGHOST/PGPORT.
set -euo pipefail
case "${PGHOST:-}" in 127.0.0.1|localhost) ;; *) exit 2 ;; esac
: "${PGPORT:?Set the local test database port}"
sql() { psql -XqAt -v ON_ERROR_STOP=1 "$@"; }
actor=$(sql -c 'select gen_random_uuid()')
family=$(sql -c 'select gen_random_uuid()')
tmp=$(mktemp -d)
cleanup() {
  sql -c "delete from public.families where id='$family'; delete from auth.users where id='$actor';"
  rm -f "$tmp/first" "$tmp/second"
  rmdir "$tmp"
}
trap cleanup EXIT
proposal=$(sql <<SQL
insert into auth.users(id) values('$actor');
insert into public.families(id,name,created_by) values('$family','Test','$actor');
insert into public.family_memberships(family_id,user_id,role) values('$family','$actor','owner') on conflict do nothing;
set role authenticated;
set request.jwt.claim.sub = '$actor';
select split_part(public.task_proposal('create',null,'$family','tasks.create',null,'{"title":"Test"}')->>'proposalId',':',2);
SQL
)
confirm() {
  sql <<SQL
begin;
set local role authenticated;
set local request.jwt.claim.sub = '$actor';
select public.task_proposal('confirm','$proposal')->>'taskId';
do \$\$begin perform pg_sleep(0.25); end;\$\$;
commit;
SQL
}
confirm > "$tmp/first" &
first=$!
confirm > "$tmp/second" &
second=$!
wait "$first"
wait "$second"
cmp "$tmp/first" "$tmp/second"
test "$(sql -c "select count(*) from public.tasks where family_id='$family'")" = 1
test "$(sql -c "select task_id from public.action_executions where proposal_id='$proposal'")" = "$(cat "$tmp/first")"
echo 'Two confirmations returned the same task.'
