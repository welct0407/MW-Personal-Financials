#!/usr/bin/env bash
# Proves scripts/live-database.sh on the throwaway server: scripts/db-test.sh scripts/live-database.test.sh
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
api=mw-pf-api-dev@clever-oasis-508610-n7.iam migrator=codex-cloud@clever-oasis-508610-n7.iam
export MW_DB_TUNNEL_PORT=$DB_PORT PF_THROWAWAY=1
private=$(mktemp -d /tmp/pf-people.XXXXXX); trap 'rm -rf "$private"' EXIT
as() { PGPASSWORD=$2 psql -X -q -At -v ON_ERROR_STOP=1 -h "$DB_HOST" -p "$DB_PORT" -U "$1" -d "$3" -c "$4" 2>&1; }
admin() { as "$DB_ADMIN_USER" "$DB_ADMIN_PASSWORD" postgres "$1"; }
live() { scripts/live-database.sh "$@"; }
ok() { echo "ok: $1"; }
is() { [ "$2" = "$3" ] || { echo "FAILED: $1: expected '$3', got '$2'" >&2; exit 1; }; ok "$1"; }
refuses() { # description, expected words, command
  local what=$1 words=$2 out; shift 2
  if out=$("$@" 2>&1); then echo "FAILED: $what was accepted" >&2; exit 1; fi
  [[ $out == *"$words"* ]] || { echo "FAILED: $what: $out" >&2; exit 1; }
  ok "refused: $what"
}
commit=$(git rev-parse HEAD)

for name in personal_financials_prod personal_financials_test loan_manager_dev loan_manager_prod postgres ''; do refuses "target '$name'" 'only database' live "$name" bootstrap; done
refuses 'a server that is not the shared one' 'not the shared server' env -u PF_THROWAWAY scripts/live-database.sh personal_financials_dev bootstrap
refuses 'a prod database' 'Only the test and dev' env PGPASSWORD="$DB_ADMIN_PASSWORD" psql -X -h "$DB_HOST" -p "$DB_PORT" -U "$DB_ADMIN_USER" -d postgres -v env=prod -v api_login=a -v migrator_login=b -f database/bootstrap.sql
refuses 'missing logins' 'Create both logins first' live personal_financials_dev bootstrap
admin "CREATE ROLE \"$api\" LOGIN PASSWORD '$DB_PASSWORD'; CREATE ROLE \"$migrator\" LOGIN PASSWORD '$DB_MIGRATOR_PASSWORD'; CREATE ROLE pf_test_outsider LOGIN PASSWORD '$DB_PASSWORD'; CREATE ROLE pf_extra; CREATE ROLE \"codex-cloud-read@clever-oasis-508610-n7.iam\" LOGIN PASSWORD '$DB_PASSWORD'"
admin "GRANT pf_extra TO \"$api\""
refuses 'an API login with other rights' 'must not have' live personal_financials_dev bootstrap
admin "REVOKE pf_extra FROM \"$api\""

# The undo of infrastructure/README.md, exactly as written there, by the administrator that is not a superuser.
undo() { sed -n '/```sql/,/```/{/```/!p}' infrastructure/README.md | PGPASSWORD=$DB_ADMIN_PASSWORD psql -X -q -v ON_ERROR_STOP=1 -h "$DB_HOST" -p "$DB_PORT" -U "$DB_ADMIN_USER" -d postgres; }
left() { admin "SELECT (SELECT count(*) FROM pg_database WHERE datname = 'personal_financials_dev') + (SELECT count(*) FROM pg_roles WHERE rolname LIKE 'pf\_dev\_%')"; }
is_open() { admin "SELECT datallowconn FROM pg_database WHERE datname = 'personal_financials_dev'"; }
powers() { admin "SELECT count(*) FROM pg_auth_members WHERE member = CURRENT_USER::regrole AND roleid::regrole::text LIKE 'pf\_dev\_%' AND (inherit_option OR set_option)"; }
reader='"codex-cloud-read@clever-oasis-508610-n7.iam"' own='GRANT pf_dev_owner TO CURRENT_USER WITH INHERIT TRUE, SET TRUE' disown='REVOKE pf_dev_owner FROM CURRENT_USER GRANTED BY CURRENT_USER'

# Cloud SQL records every grant under its own cloudsqladmin. Taking back a grant "granted by" oneself then finds nothing.
DB_ADMIN_USER=pf_test_cloud_admin live personal_financials_dev bootstrap >/dev/null
is 'bootstrap works where grants are recorded under another name' "$(is_open)$(admin "SELECT count(*) FROM pg_auth_members WHERE member = 'pf_test_cloud_admin'::regrole AND (inherit_option OR set_option)")" t0
as pf_test_cloud_admin "$DB_ADMIN_PASSWORD" postgres 'DROP DATABASE personal_financials_dev' >/dev/null
as pf_test_cloud_admin "$DB_ADMIN_PASSWORD" postgres 'DROP ROLE pf_dev_api, pf_dev_owner' >/dev/null

for role in pf_dev_owner pf_dev_api; do
  admin "CREATE ROLE $role; GRANT $role TO pf_extra"
  refuses "$role with a stranger in it" "Unexpected memberships: pf_extra in $role" live personal_financials_dev bootstrap
  admin "REVOKE $role FROM pf_extra; GRANT pf_extra TO $role"
  refuses "$role inside another role" "Unexpected memberships: $role in pf_extra" live personal_financials_dev bootstrap
  is 'refused before the first grant' "$(powers)" 0
  admin "DROP ROLE $role"
done

# Cloud SQL may give its administrator every role it creates.
admin "ALTER ROLE CURRENT_USER SET createrole_self_grant = 'set, inherit'"
live personal_financials_dev bootstrap >/dev/null
is 'bootstrap works where the administrator is given its new roles' "$(is_open)$(powers)" t0

admin "$own; GRANT CONNECT ON DATABASE personal_financials_dev TO $reader; $disown"
refuses 'an empty database that codex-cloud-read can open' 'can connect too: codex-cloud-read' live personal_financials_dev bootstrap
is 'it is shut, and the administrator has no rights left' "$(is_open)$(powers)" f0
refuses 'codex-cloud-read' 'not currently accepting connections' as codex-cloud-read@clever-oasis-508610-n7.iam "$DB_PASSWORD" personal_financials_dev 'SELECT 1'
refuses 'the same again' 'can connect too: codex-cloud-read' live personal_financials_dev bootstrap
admin "$own; REVOKE CONNECT ON DATABASE personal_financials_dev FROM $reader; $disown"
live personal_financials_dev bootstrap >/dev/null
is 'it opens once that right is gone' "$(is_open)$(powers)" t0
undo; is 'the undo leaves nothing' "$(left)" 0
admin 'ALTER ROLE CURRENT_USER RESET createrole_self_grant'

admin 'CREATE DATABASE personal_financials_dev'
refuses 'an existing database that is open to everyone and has another owner' 'not closed as it should be' live personal_financials_dev bootstrap
is 'it is shut' "$(is_open)$(powers)" f0
undo; is 'the undo leaves nothing' "$(left)" 0

live personal_financials_dev bootstrap >/dev/null
rights=$(admin "SELECT datacl FROM pg_database WHERE datname = 'personal_financials_dev'")
live personal_financials_dev bootstrap >/dev/null
is 'a second bootstrap changes nothing' "$(admin "SELECT datacl FROM pg_database WHERE datname = 'personal_financials_dev'")" "$rights"
live personal_financials_dev check >/dev/null
refuses 'any other login' 'permission denied for database' as pf_test_outsider "$DB_PASSWORD" personal_financials_dev 'SELECT 1'
refuses 'the administrator' 'permission denied for database' as "$DB_ADMIN_USER" "$DB_ADMIN_PASSWORD" personal_financials_dev 'SELECT 1'
refuses 'the other environment for the API' 'permission denied for database' as "$api" "$DB_PASSWORD" personal_financials_test 'SELECT 1'
refuses 'the owner role for the API' 'permission denied' as "$api" "$DB_PASSWORD" personal_financials_dev 'SET ROLE pf_dev_owner'

refuses 'a different commit' 'not at that commit' live personal_financials_dev migrate 0000000 0 3
refuses 'a wrong present version' 'at version 0, not 2' live personal_financials_dev migrate "$commit" 2 3
refuses 'a wrong new version' 'the newest migration is V3' live personal_financials_dev migrate "$commit" 0 2
# The live DEV database has been in use since V2, so V3 has to work on one that holds V2 data.
FLYWAY_PASSWORD=$DB_MIGRATOR_PASSWORD REDGATE_DISABLE_TELEMETRY=true flyway -configFiles=database/flyway.conf -url="jdbc:postgresql://$DB_HOST:$DB_PORT/personal_financials_dev?sslmode=disable" -user="$migrator" -initSql='SET ROLE pf_dev_owner' \
  -placeholders.owner_role=pf_dev_owner -placeholders.api_role=pf_dev_api -skipCheckForUpdate -target=2 migrate >/dev/null 2>&1
refuses 'a start from 0 at version 2' 'at version 2, not 0' live personal_financials_dev migrate "$commit" 0 3
refuses 'a stop at version 2' 'the newest migration is V3' live personal_financials_dev migrate "$commit" 2 2

people() { as "$migrator" "$DB_MIGRATOR_PASSWORD" personal_financials_dev "SET ROLE pf_dev_owner; SELECT string_agg(concat_ws(':', email, display_name, is_super, version), ' ' ORDER BY email) FROM app.users"; }
echo '[{"email":" Alex@example.test","name":"Alex","super":true},{"email":"sam@example.test","name":"Sam","super":false}]' > "$private/people.json"
live personal_financials_dev people "$private/people.json" >/dev/null
is 'two people, one super' "$(people)" 'alex@example.test:Alex:t:1 sam@example.test:Sam:f:1'
live personal_financials_dev people "$private/people.json" >/dev/null
is 'the same file again changes nothing' "$(people)" 'alex@example.test:Alex:t:1 sam@example.test:Sam:f:1'
sed 's/"Sam"/"Samantha"/' "$private/people.json" > "$private/new.json"; live personal_financials_dev people "$private/new.json" >/dev/null
is 'a corrected name' "$(people)" 'alex@example.test:Alex:t:1 sam@example.test:Samantha:f:2'
sed 's/sam@/kim@/' "$private/people.json" > "$private/new.json"; refuses 'a third person' 'already holds someone' live personal_financials_dev people "$private/new.json"
sed 's/true/false/' "$private/people.json" > "$private/new.json"; refuses 'no super user' 'exactly two different people' live personal_financials_dev people "$private/new.json"
refuses 'a file inside a repository' 'outside every repository' live personal_financials_dev people package.json
is 'nothing changed by the refusals' "$(people)" 'alex@example.test:Alex:t:1 sam@example.test:Samantha:f:2'

# What a person can have entered with V2: a yen account, an estimate, an exchange between two accounts and a deleted entry.
person=$(as "$migrator" "$DB_MIGRATOR_PASSWORD" personal_financials_dev "SET ROLE pf_dev_owner; SELECT user_id FROM app.users WHERE email = 'sam@example.test'")
as_sam() { as "$api" "$DB_PASSWORD" personal_financials_dev "SET app.user_id = '$person'; $1"; }
as_sam "
  INSERT INTO app.accounts (account_id, name, account_type, currency, owner_user_id, created_by, updated_by) SELECT ('00000000-0000-4000-8000-00000000000' || n)::uuid, 'Account ' || n, 'bank', c, '$person', '$person', '$person' FROM (VALUES (1, 'THB'), (2, 'JPY')) AS a (n, c);
  INSERT INTO app.transactions (transaction_id, owner_user_id, kind, occurred_on, category_id, original_currency, original_amount, baht_amount, is_estimate, created_by, updated_by)
    SELECT ('10000000-0000-4000-8000-00000000000' || n)::uuid, '$person', k, '2026-01-05', CASE WHEN k = 'expense' THEN (SELECT category_id FROM app.categories WHERE kind = 'expense' ORDER BY sort_order LIMIT 1) END, c, o, b, e, '$person', '$person'
    FROM (VALUES (1, 'expense', 'JPY', 1200, 28260, true), (2, 'transfer', NULL, NULL::bigint, NULL::bigint, false), (3, 'expense', 'THB', 500, 500, false)) AS t (n, k, c, o, b, e);
  INSERT INTO app.entries (transaction_id, owner_user_id, transaction_owner_user_id, line_no, account_id, amount)
    SELECT ('10000000-0000-4000-8000-00000000000' || t)::uuid, '$person', '$person', l, ('00000000-0000-4000-8000-00000000000' || a)::uuid, m FROM (VALUES (1, 1, 1, -28260), (2, 1, 1, -100000), (2, 2, 2, 4300), (3, 1, 1, -500)) AS e (t, l, a, m)" >/dev/null
as_sam "UPDATE app.transactions SET voided_at = now(), version = version + 1 WHERE transaction_id = '10000000-0000-4000-8000-000000000003'" >/dev/null
rows() { # Every row of V2 and what its views show, as one text
  as "$migrator" "$DB_MIGRATOR_PASSWORD" personal_financials_dev "SET ROLE pf_dev_owner; SET app.user_id = '$person'; $(for table in users accounts categories transactions entries commands audit_log account_balances; do echo "SELECT '$table', md5(string_agg(t::text, E'\n' ORDER BY t::text)), count(*) FROM app.$table t;"; done)
    SELECT occurred_on, from_currency, from_amount, to_currency, to_amount FROM app.rate_pairs ORDER BY 2, 3"
}
before=$(rows)
is 'V2 holds data' "$(grep -c . <<<"$before") $(grep -E '^(transactions|entries)' <<<"$before" | cut -d'|' -f1,3 | paste -sd ' ')" '10 transactions|3 entries|4'
# Someone who is still reading the view that V3 replaces: it gives up instead of holding everyone else up, and nothing of it stays.
owner() { as "$migrator" "$DB_MIGRATOR_PASSWORD" personal_financials_dev "SET ROLE pf_dev_owner; $1"; }
state() { owner "SELECT string_agg(version || ':' || success, ' ' ORDER BY installed_rank) FROM public.flyway_schema_history; SELECT string_agg(c.relname, ' ' ORDER BY c.relname) FROM pg_class c WHERE relnamespace = 'app'::regnamespace; SELECT count(*) FROM information_schema.columns WHERE table_schema = 'app' AND table_name = 'rate_pairs'"; }
present=$(state)
(owner "SET application_name = 'a reader'; BEGIN; SELECT count(*) FROM app.rate_pairs; SELECT pg_sleep(120)" >/dev/null || true) & reading=$!
for _ in {1..50}; do [ "$(owner "SELECT count(*) FROM pg_locks l JOIN pg_stat_activity a USING (pid) WHERE a.application_name = 'a reader' AND l.relation = 'app.rate_pairs'::regclass AND l.granted")" = 0 ] || break; sleep 0.1; done
refuses 'V3 while someone reads the view it replaces' 'lock timeout' live personal_financials_dev migrate "$commit" 2 3
is 'the database is at V2 as before' "$(state)" "$present"
is 'with every row' "$(rows)" "$before"
as "$migrator" "$DB_MIGRATOR_PASSWORD" personal_financials_dev "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = 'a reader'" >/dev/null; wait "$reading"
live personal_financials_dev migrate "$commit" 2 3 >/dev/null 2>&1
ok 'V3 applied and validated on a database that holds V2 data'
is 'every row is as it was' "$(rows)" "$before"
is 'an estimate is no real exchange' "$(as_sam 'SELECT from_currency, from_amount, is_real FROM app.rate_pairs ORDER BY 1, 2' | paste -sd ' ')" 'JPY|1200|f THB|100000|t'
as_sam "INSERT INTO app.fx_rates (rate_id, currency, rate_on, currency_amount, baht_amount, created_by, updated_by) VALUES (gen_random_uuid(), 'JPY', '2026-01-04', 1000, 23500, '$person', '$person')" >/dev/null
is 'accounts of V2 have their value in baht' "$(as_sam 'SELECT balance, baht_value, rate_on FROM app.account_values ORDER BY balance' | paste -sd ' ')" '-128260|-128260| 4300|101050|2026-01-04'
refuses 'the same migration again from 2' 'at version 3, not 2' live personal_financials_dev migrate "$commit" 2 3
live personal_financials_dev migrate "$commit" 3 3 >/dev/null 2>&1
ok 'a second run at version 3 changes nothing'

admin "$own"; admin "GRANT CONNECT ON DATABASE personal_financials_dev TO $reader"; admin "$disown"
refuses 'a working database that codex-cloud-read can open' 'can connect too: codex-cloud-read' live personal_financials_dev bootstrap
is 'a working database is not shut' "$(is_open)$(powers)" t0
admin "$own"; admin "REVOKE CONNECT ON DATABASE personal_financials_dev FROM $reader"; admin "$disown"
live personal_financials_dev bootstrap >/dev/null
ok 'bootstrap still passes on a working database'

is 'the API login can look people up' "$(as "$api" "$DB_PASSWORD" personal_financials_dev 'SELECT count(*) FROM app.users')" 2
is 'the API login sees no accounts without a person' "$(as "$api" "$DB_PASSWORD" personal_financials_dev 'SELECT count(*) FROM app.accounts')" 0
refuses 'super rights set by the API' 'permission denied' as "$api" "$DB_PASSWORD" personal_financials_dev 'UPDATE app.users SET is_super = true'
undo; is 'the undo removes the database with its data, and both roles' "$(left)" 0
admin "DROP ROLE \"$api\""
ok 'the API login can be deleted after it'
admin 'CREATE DATABASE loan_manager_prod'
refuses 'throwaway mode where the loan database exists' 'not a throwaway server' live personal_financials_dev bootstrap
echo 'live-database: all checks passed'
