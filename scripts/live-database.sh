#!/usr/bin/env bash
# The only way to change this app's databases on the shared server. Needs the owner's go-ahead and an open tunnel
# (scripts/database/cloud-db-tunnel.sh in MW-Credit-App). <database> is personal_financials_dev or personal_financials_prod,
# always written in full, so that PROD is never meant by accident.
#
#   scripts/live-database.sh <database> check                          reads only
#   scripts/live-database.sh <database> bootstrap                      database and roles; needs DB_ADMIN_PASSWORD
#   scripts/live-database.sh <database> migrate <commit> <from> <to>   Flyway: tested commit, present and new version
#   scripts/live-database.sh <database> people <private JSON file>     the two people; see database/people.sql
#
# check, migrate and people need DB_MIGRATOR_PASSWORD. Passwords come from the environment only and are never shown.
# PF_THROWAWAY=1 is for scripts/live-database.test.sh and refuses the real server.
set -euo pipefail
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
fail() { echo "live-database: $*" >&2; exit 2; }

case ${1:-} in personal_financials_dev|personal_financials_prod) env=${1##*_} ;; *) fail 'the only databases this script works on are personal_financials_dev and personal_financials_prod' ;; esac
[ $# -ge 2 ] || fail 'say what to do: check, bootstrap, migrate or people'
database=$1 action=$2; shift 2
host=127.0.0.1 port=${MW_DB_TUNNEL_PORT:-15432} admin=${DB_ADMIN_USER:-postgres}
migrator=codex-cloud@clever-oasis-508610-n7.iam api_login=mw-pf-api-$env@clever-oasis-508610-n7.iam
unset "${!PG@}" "${!FLYWAY_@}"

sql() { # user, password, database, then psql arguments
  local user=$1 password=$2 name=$3; shift 3
  [ -n "$password" ] || fail "no password in the environment for $user"
  PGPASSWORD=$password PGCONNECT_TIMEOUT=15 psql -X -q -v ON_ERROR_STOP=1 -h "$host" -p "$port" -U "$user" -d "$name" "$@"
}
as_admin() { sql "$admin" "${DB_ADMIN_PASSWORD:-}" postgres "$@"; }
as_migrator() { sql "$migrator" "${DB_MIGRATOR_PASSWORD:-}" "$database" "$@"; }

# A loopback port says nothing about the server behind it, so the server is recognised by its own identity.
check_server() { # as_admin or as_migrator
  local facts live=7685391508477894672
  facts=$("$1" -At -F ' ' -c "SELECT (SELECT system_identifier FROM pg_control_system()), current_setting('server_version_num')::int / 10000, pg_is_in_recovery(), EXISTS (SELECT 1 FROM pg_database WHERE datname = 'loan_manager_prod')")
  if [ "${PF_THROWAWAY:-}" = 1 ]; then
    [[ $facts == *' 18 f f' && $facts != "$live"* ]] || fail 'this is not a throwaway server'
  else
    [ "$facts" = "$live 18 f t" ] || fail 'this is not the shared server mw-credit-pg-20261017'
  fi
}

case $action in
  check)
    [ $# = 0 ] || fail 'check takes nothing more'
    check_server as_migrator
    as_migrator -c "SELECT current_database() AS database, pg_get_userbyid(datdba) AS owner, datacl AS rights FROM pg_database WHERE datname = current_database()"
    ;;
  bootstrap)
    [ $# = 0 ] || fail 'bootstrap takes nothing more'
    check_server as_admin
    as_admin -v env="$env" -v api_login="$api_login" -v migrator_login="$migrator" -f "$root/database/bootstrap.sql"
    ;;
  migrate)
    [ $# = 3 ] || fail 'migrate needs the tested commit, the present version and the new version'
    commit=$1 from=$2 to=$3
    [ "$(git -C "$root" rev-parse HEAD)" = "$commit" ] || fail 'the checkout is not at that commit (give all 40 characters)'
    [ -z "$(git -C "$root" status --porcelain -- database/migrations database/flyway.conf database/toolchain.json)" ] || fail 'the migrations differ from the commit'
    [ "${PF_THROWAWAY:-}" = 1 ] || [ -n "$(git -C "$root" branch -r --contains "$commit")" ] || fail 'the commit is not on GitHub'
    newest=$(find "$root/database/migrations" -name 'V*__*.sql' -printf '%f\n' | sed 's/^V\([0-9]*\)__.*/\1/' | sort -n | tail -1)
    [ "$to" = "$newest" ] || fail "the newest migration is V$newest"
    want=$(node -p 'require(process.argv[1]).flywayVersion' "$root/database/toolchain.json")
    [[ $(flyway -v 2>/dev/null) == *"Edition $want "* ]] || fail "Flyway $want is required"
    check_server as_migrator
    now=0
    if [ "$(as_migrator -At -c "SELECT EXISTS (SELECT 1 FROM pg_class WHERE relname = 'flyway_schema_history')")" = t ]; then
      now=$(as_migrator -At -c "SET ROLE pf_${env}_owner" -c "SELECT CASE WHEN bool_and(success) THEN max(version::int) ELSE -1 END FROM public.flyway_schema_history WHERE version IS NOT NULL")
    fi
    [ "$now" = "$from" ] || fail "the database is at version $now, not $from"
    (cd "$root/database/migrations" && sha256sum V*.sql)
    for step in migrate validate; do
      FLYWAY_PASSWORD=$DB_MIGRATOR_PASSWORD REDGATE_DISABLE_TELEMETRY=true flyway -configFiles="$root/database/flyway.conf" -locations="filesystem:$root/database/migrations" \
        -url="jdbc:postgresql://$host:$port/$database?sslmode=disable" -user="$migrator" -initSql="SET ROLE pf_${env}_owner" \
        -placeholders.owner_role="pf_${env}_owner" -placeholders.api_role="pf_${env}_api" -skipCheckForUpdate "$step"
    done
    ;;
  people)
    { [ $# = 1 ] && [ -f "$1" ]; } || fail 'people needs a private JSON file'
    file=$(realpath "$1")
    ! git -C "$(dirname "$file")" rev-parse --show-toplevel >/dev/null 2>&1 || fail 'keep the file of people outside every repository'
    check_server as_migrator
    PF_PEOPLE=$(<"$file") as_migrator -c "SET ROLE pf_${env}_owner" -f "$root/database/people.sql"
    ;;
  *) fail 'say what to do: check, bootstrap, migrate or people' ;;
esac
echo "live-database: $action done"
