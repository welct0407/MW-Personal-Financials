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

refuses 'a different commit' 'not at that commit' live personal_financials_dev migrate 0000000 0 2
refuses 'a wrong present version' 'at version 0, not 1' live personal_financials_dev migrate "$commit" 1 2
refuses 'a wrong new version' 'the newest migration is' live personal_financials_dev migrate "$commit" 0 1
live personal_financials_dev migrate "$commit" 0 2 >/dev/null 2>&1
ok 'V1 and V2 applied and validated'
refuses 'the same migration again from 0' 'at version 2, not 0' live personal_financials_dev migrate "$commit" 0 2
live personal_financials_dev migrate "$commit" 2 2 >/dev/null 2>&1
ok 'a second run at version 2 changes nothing'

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
