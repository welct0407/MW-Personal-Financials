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

for name in personal_financials_test personal_financials_PROD personal_financials_ loan_manager_dev loan_manager_prod postgres ''; do refuses "target '$name'" 'only database' live "$name" bootstrap; done
refuses 'a server that is not the shared one' 'not the shared server' env -u PF_THROWAWAY scripts/live-database.sh personal_financials_dev bootstrap
refuses 'a database of no environment' 'Only the test, dev and prod' env PGPASSWORD="$DB_ADMIN_PASSWORD" psql -X -h "$DB_HOST" -p "$DB_PORT" -U "$DB_ADMIN_USER" -d postgres -v env=other -v api_login=a -v migrator_login=b -f database/bootstrap.sql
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

refuses 'a different commit' 'not at that commit' live personal_financials_dev migrate 0000000 0 9
refuses 'a wrong present version' 'at version 0, not 8' live personal_financials_dev migrate "$commit" 8 9
refuses 'a wrong new version' 'the newest migration is V9' live personal_financials_dev migrate "$commit" 0 8
# The live DEV database is in use at V8, so V9 has to work on one that holds V8 data.
FLYWAY_PASSWORD=$DB_MIGRATOR_PASSWORD REDGATE_DISABLE_TELEMETRY=true flyway -configFiles=database/flyway.conf -url="jdbc:postgresql://$DB_HOST:$DB_PORT/personal_financials_dev?sslmode=disable" -user="$migrator" -initSql='SET ROLE pf_dev_owner' \
  -placeholders.owner_role=pf_dev_owner -placeholders.api_role=pf_dev_api -skipCheckForUpdate -target=8 migrate >/dev/null 2>&1
refuses 'a start from 0 at version 8' 'at version 8, not 0' live personal_financials_dev migrate "$commit" 0 9
refuses 'a stop at version 8' 'the newest migration is V9' live personal_financials_dev migrate "$commit" 8 8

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

# What a person can have entered with V8: a yen account and its rates, one of them from the bank, an estimate, an exchange between two accounts, a
# correction, a deleted entry, a changed and an added category, a budget, a default account, a merchant, an order, work that
# is not paid yet, and a logo.
person=$(as "$migrator" "$DB_MIGRATOR_PASSWORD" personal_financials_dev "SET ROLE pf_dev_owner; SELECT user_id FROM app.users WHERE email = 'sam@example.test'")
as_sam() { as "$api" "$DB_PASSWORD" personal_financials_dev "SET app.user_id = '$person'; $1"; }
as_sam "
  INSERT INTO app.accounts (account_id, name, account_type, currency, owner_user_id, created_by, updated_by) SELECT ('00000000-0000-4000-8000-00000000000' || n)::uuid, 'Account ' || n, 'bank', c, '$person', '$person', '$person' FROM (VALUES (1, 'THB'), (2, 'JPY')) AS a (n, c);
  INSERT INTO app.transactions (transaction_id, owner_user_id, kind, occurred_on, category_id, original_currency, original_amount, baht_amount, is_estimate, created_by, updated_by)
    SELECT ('10000000-0000-4000-8000-00000000000' || n)::uuid, '$person', k, '2026-01-05', CASE WHEN k = 'expense' THEN (SELECT category_id FROM app.categories WHERE kind = 'expense' ORDER BY sort_order LIMIT 1) END, c, o, b, e, '$person', '$person'
    FROM (VALUES (1, 'expense', 'JPY', 1200, 28260, true), (2, 'transfer', NULL, NULL::bigint, NULL::bigint, false), (3, 'expense', 'THB', 500, 500, false), (4, 'adjustment', NULL, NULL, NULL, false)) AS t (n, k, c, o, b, e);
  INSERT INTO app.entries (transaction_id, owner_user_id, transaction_owner_user_id, line_no, account_id, amount)
    SELECT ('10000000-0000-4000-8000-00000000000' || t)::uuid, '$person', '$person', l, ('00000000-0000-4000-8000-00000000000' || a)::uuid, m FROM (VALUES (1, 1, 1, -28260), (2, 1, 1, -100000), (2, 2, 2, 4300), (3, 1, 1, -500), (4, 1, 1, 70)) AS e (t, l, a, m)" >/dev/null
as_sam "UPDATE app.transactions SET voided_at = now(), version = version + 1 WHERE transaction_id = '10000000-0000-4000-8000-000000000003'" >/dev/null
as_sam "INSERT INTO app.fx_rates (rate_id, currency, rate_on, currency_amount, baht_amount, source, created_by, updated_by) VALUES (gen_random_uuid(), 'JPY', '2026-01-04', 1000, 23500, NULL, '$person', '$person'), (gen_random_uuid(), 'JPY', '2026-01-05', 100000, 2097500, 'bot', '$person', '$person');
  UPDATE app.categories SET name_en = 'Pets', name_th = 'สัตว์เลี้ยง', icon = '', version = version + 1, updated_by = '$person' WHERE name_en = 'Shopping';
  INSERT INTO app.categories (category_id, kind, name_en, sort_order, created_by, updated_by) VALUES (gen_random_uuid(), 'expense', 'Shopping', 80, '$person', '$person');
  INSERT INTO app.budgets (budget_id, owner_user_id, category_id, starts_on, amount) SELECT gen_random_uuid(), '$person', category_id, '2026-01-01', 600000 FROM app.categories WHERE name_en = 'Pets'" >/dev/null
as_sam "UPDATE app.users SET default_account_id = '00000000-0000-4000-8000-000000000001', version = version + 1 WHERE user_id = '$person'; UPDATE app.transactions SET merchant = 'Shop', version = version + 1 WHERE transaction_id = '10000000-0000-4000-8000-000000000001'; INSERT INTO app.category_orders (owner_user_id, kind, category_ids) SELECT '$person', 'expense', array_agg(category_id) FROM app.categories WHERE kind = 'expense'" >/dev/null
as_sam "INSERT INTO app.categories (category_id, kind, work, name_en, created_by, updated_by) VALUES ('20000000-0000-4000-8000-000000000001', 'income', true, 'Work one', '$person', '$person')" >/dev/null
as_sam "INSERT INTO app.work_entries (work_id, owner_user_id, worked_on, category_id, account_id, original_currency, original_amount, created_by, updated_by) VALUES (gen_random_uuid(), '$person', '2026-01-06', '20000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'THB', 5000, '$person', '$person')" >/dev/null
as_sam "UPDATE app.accounts SET logo = 'data:image/png;base64,AAAA', version = version + 1 WHERE account_id = '00000000-0000-4000-8000-000000000001'" >/dev/null
owner() { as "$migrator" "$DB_MIGRATOR_PASSWORD" personal_financials_dev "SET ROLE pf_dev_owner; $1"; }
rows() { # Every row of V8 and what its views show, as one text, without the columns that V9 adds.
  owner "SET app.user_id = '$person'; $(for table in users accounts categories transactions entries budgets commands category_orders work_entries fx_rates audit_log account_balances account_values rate_pairs; do echo "SELECT '$table', md5(string_agg((to_jsonb(t) - 'gold_price' - 'selling_amount')::text, E'\n' ORDER BY t::text COLLATE \"C\")), count(*) FROM app.$table t;"; done)"
}
before=$(rows)
is 'V8 holds data' "$(cut -d'|' -f1,3 <<<"$before" | paste -sd ' ')" 'users|2 accounts|2 categories|21 transactions|4 entries|5 budgets|1 commands|0 category_orders|1 work_entries|1 fx_rates|2 audit_log|'"$(owner 'SELECT count(*) FROM app.audit_log')"' account_balances|2 account_values|2 rate_pairs|2'
# Someone who is still reading the transactions, which get a column: V9 gives up instead of holding everyone else up, and nothing of it stays.
state() { owner "SELECT string_agg(version || ':' || success, ' ' ORDER BY installed_rank) FROM public.flyway_schema_history; SELECT string_agg(c.relname, ' ' ORDER BY c.relname) FROM pg_class c WHERE relnamespace = 'app'::regnamespace; SELECT table_name, count(*) FROM information_schema.columns WHERE table_schema = 'app' GROUP BY 1 ORDER BY 1; SELECT string_agg(version::text, ' ' ORDER BY user_id) FROM app.users; SELECT count(*) FROM app.audit_log"; }
present=$(state)
(owner "SET application_name = 'a reader'; BEGIN; SELECT count(*) FROM app.transactions; SELECT pg_sleep(120)" >/dev/null || true) & reading=$!
for _ in {1..50}; do [ "$(owner "SELECT count(*) FROM pg_locks l JOIN pg_stat_activity a USING (pid) WHERE a.application_name = 'a reader' AND l.relation = 'app.transactions'::regclass AND l.granted")" = 0 ] || break; sleep 0.1; done
refuses 'V9 while someone reads the transactions' 'lock timeout' live personal_financials_dev migrate "$commit" 8 9
is 'the database is at V8 as before' "$(state)" "$present"
is 'with every row' "$(rows)" "$before"
as "$migrator" "$DB_MIGRATOR_PASSWORD" personal_financials_dev "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = 'a reader'" >/dev/null; wait "$reading"
live personal_financials_dev migrate "$commit" 8 9 >/dev/null 2>&1
ok 'V9 applied and validated on a database that holds V8 data'
is 'every row is as it was, with its version, its times and its history' "$(rows)" "$before"
is 'no entry and no rate so far has a price of gold' "$(owner 'SELECT (SELECT count(*) FROM app.transactions WHERE gold_price IS NOT NULL) + (SELECT count(*) FROM app.fx_rates WHERE selling_amount IS NOT NULL)')" 0
entry() { # number, kind, day, baht_amount, gold_price, lines as (line, account, amount)
  as_sam "BEGIN; INSERT INTO app.transactions (transaction_id, owner_user_id, kind, occurred_on, baht_amount${5:+, gold_price}, created_by, updated_by) VALUES ('10000000-0000-4000-8000-00000000000$1', '$person', '$2', '$3', $4${5:+, $5}, '$person', '$person');
    INSERT INTO app.entries (transaction_id, owner_user_id, transaction_owner_user_id, line_no, account_id, amount) SELECT '10000000-0000-4000-8000-00000000000$1', '$person', '$person', l, ('00000000-0000-4000-8000-00000000000' || a)::uuid, m FROM (VALUES $6) AS e (l, a, m); COMMIT"
}
add_account() { as_sam "INSERT INTO app.accounts (account_id, name, account_type, currency, owner_user_id, created_by, updated_by) VALUES ('00000000-0000-4000-8000-00000000000$1', 'Account $1', '$2', '$3', '$person', '$person', '$person')"; }
add_account 3 cash THB >/dev/null; entry 5 transfer 2026-01-07 NULL '' '(1, 1, -700), (2, 3, 700)' >/dev/null
is 'the API of before can add an account and move money to it' "$(owner "SELECT amount FROM app.entries WHERE account_id = '00000000-0000-4000-8000-000000000003'")" 700
add_account 4 gold GLD >/dev/null; entry 6 opening 2026-01-01 9000000 '' '(1, 4, 2000)' >/dev/null; entry 7 transfer 2026-01-08 NULL 5000000 '(1, 1, -5000000), (2, 4, 1000)' >/dev/null
is 'gold can be owned and bought' "$(owner "SELECT sum(amount) FROM app.entries WHERE account_id = '00000000-0000-4000-8000-000000000004'")" 3000
refuses 'a sale of more gold than there is' 'transactions_gold_weight' entry 8 transfer 2026-01-09 NULL 5000000 '(1, 4, -3001), (2, 1, 15005000)'
refuses 'the same migration again from 8' 'at version 9, not 8' live personal_financials_dev migrate "$commit" 8 9
present=$(state); live personal_financials_dev migrate "$commit" 9 9 >/dev/null 2>&1
is 'a second run at version 9 changes nothing' "$(state)" "$present"

admin "$own"; admin "GRANT CONNECT ON DATABASE personal_financials_dev TO $reader"; admin "$disown"
refuses 'a working database that codex-cloud-read can open' 'can connect too: codex-cloud-read' live personal_financials_dev bootstrap
is 'a working database is not shut' "$(is_open)$(powers)" t0
admin "$own"; admin "REVOKE CONNECT ON DATABASE personal_financials_dev FROM $reader"; admin "$disown"
live personal_financials_dev bootstrap >/dev/null
ok 'bootstrap still passes on a working database'

is 'the API login can look people up' "$(as "$api" "$DB_PASSWORD" personal_financials_dev 'SELECT count(*) FROM app.users')" 2
is 'the API login sees no accounts without a person' "$(as "$api" "$DB_PASSWORD" personal_financials_dev 'SELECT count(*) FROM app.accounts')" 0
refuses 'super rights set by the API' 'permission denied' as "$api" "$DB_PASSWORD" personal_financials_dev 'UPDATE app.users SET is_super = true'
# PROD beside a DEV database in use: its own database, roles and login, from nothing to V9, and nothing of either is open to the other.
prod_api=mw-pf-api-prod@clever-oasis-508610-n7.iam
refuses 'PROD without its login' 'Create both logins first' live personal_financials_prod bootstrap
admin "CREATE ROLE \"$prod_api\" LOGIN PASSWORD '$DB_PASSWORD'"
present=$(state); live personal_financials_prod bootstrap >/dev/null
refuses 'PROD with the version of DEV' 'at version 0, not 9' live personal_financials_prod migrate "$commit" 9 9
live personal_financials_prod migrate "$commit" 0 9 >/dev/null 2>&1
live personal_financials_prod people "$private/people.json" >/dev/null
live personal_financials_prod check >/dev/null
in_prod() { as "$prod_api" "$DB_PASSWORD" personal_financials_prod "$1"; }
is 'PROD holds the two people and the starting categories, and nothing else' "$(in_prod 'SELECT count(*) FROM app.users')$(as "$migrator" "$DB_MIGRATOR_PASSWORD" personal_financials_prod "SET ROLE pf_prod_owner; SELECT ' ' || (SELECT count(*) FROM app.accounts) + (SELECT count(*) FROM app.transactions) + (SELECT count(*) FROM app.work_entries) + (SELECT count(*) FROM app.fx_rates) || ' ' || (SELECT count(*) > 10 FROM app.categories)")" '2 0 true'
refuses 'PROD for the DEV API' 'permission denied for database' as "$api" "$DB_PASSWORD" personal_financials_prod 'SELECT 1'
refuses 'DEV for the PROD API' 'permission denied for database' as "$prod_api" "$DB_PASSWORD" personal_financials_dev 'SELECT 1'
refuses 'PROD for any other login' 'permission denied for database' as pf_test_outsider "$DB_PASSWORD" personal_financials_prod 'SELECT 1'
refuses 'PROD for codex-cloud-read' 'permission denied for database' as codex-cloud-read@clever-oasis-508610-n7.iam "$DB_PASSWORD" personal_financials_prod 'SELECT 1'
refuses 'the owner role for the PROD API' 'permission denied' in_prod 'SET ROLE pf_prod_owner'
is 'the administrator has no rights left in PROD' "$(admin "SELECT count(*) FROM pg_auth_members WHERE member = CURRENT_USER::regrole AND roleid::regrole::text LIKE 'pf\_prod\_%' AND (inherit_option OR set_option)")" 0
is 'DEV is as it was' "$(state)" "$present"

undo; is 'the undo removes the database with its data, and both roles' "$(left)" 0
admin "DROP ROLE \"$api\""
ok 'the API login can be deleted after it'
admin 'CREATE DATABASE loan_manager_prod'
refuses 'throwaway mode where the loan database exists' 'not a throwaway server' live personal_financials_dev bootstrap
echo 'live-database: all checks passed'
