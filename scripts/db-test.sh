#!/usr/bin/env bash
# Runs a command against a throwaway PostgreSQL 18 database that has every migration applied.
#   scripts/db-test.sh                       the SQL tests (tests/db)
#   scripts/db-test.sh npx playwright test   any other command, with the same database
# The database listens on 127.0.0.1 only, uses new random passwords and is deleted when the command ends.
# The command receives: DB_HOST DB_PORT DB_NAME, DB_USER DB_PASSWORD (the API's login),
# DB_MIGRATOR_USER DB_MIGRATOR_PASSWORD (may run SET ROLE to DB_OWNER_ROLE), DB_OWNER_ROLE, and
# DB_ADMIN_USER DB_ADMIN_PASSWORD (not a superuser, like the administrator of the live server).
# DB_TEST_MIGRATIONS may name another migration directory, for trials outside the repository.
set -euo pipefail
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
pg=/usr/lib/postgresql/18/bin
fail() { echo "db-test: $*" >&2; exit 2; }

# This script only ever talks to the cluster it creates. Settings that point elsewhere are a mistake, so stop.
for name in DB_HOST PGHOST PGHOSTADDR; do
  case "${!name:-}" in ''|127.0.0.1|localhost|::1) ;; *) fail "$name is not a loopback address" ;; esac
done
for name in DATABASE_URL FLYWAY_URL PGSERVICE; do [ -z "${!name:-}" ] || fail "$name must not be set"; done
unset "${!PG@}" "${!FLYWAY_@}"

[ $# -gt 0 ] || set -- node --test "tests/db/*.test.ts"
migrations=$(realpath -e "${DB_TEST_MIGRATIONS:-$root/database/migrations}")
compgen -G "$migrations/V*.sql" >/dev/null || fail "no migrations in $migrations"
[ -x "$pg/initdb" ] || fail 'PostgreSQL 18 is not installed'
want=$(node -p 'require(process.argv[1]).flywayVersion' "$root/database/toolchain.json")
[[ $(flyway -v 2>/dev/null) == *"Edition $want "* ]] || fail "Flyway $want is required"

# PostgreSQL refuses to run as root, so root hands the server to the postgres user.
as_server=(); [ "$(id -u)" != 0 ] || as_server=(runuser -u postgres --)
work=$(mktemp -d /tmp/pf-db-test.XXXXXX)
child=''
cleanup() {
  trap '' INT TERM HUP
  [ ! -f "$work/data/postmaster.pid" ] || "${as_server[@]}" "$pg/pg_ctl" -D "$work/data" -m immediate -w stop >/dev/null || true
  rm -rf "$work"
}
# Interrupt first and allow 10 s: Playwright then stops its own web servers, which it keeps outside this process group.
stop() {
  trap '' INT TERM HUP
  if [ -n "$child" ]; then
    kill -INT -- "-$child" 2>/dev/null || true
    for _ in {1..50}; do kill -0 "$child" 2>/dev/null || break; sleep 0.2; done
    kill -TERM -- "-$child" 2>/dev/null || true
  fi
  exit "$1"
}
trap cleanup EXIT
trap 'stop 130' INT
trap 'stop 143' TERM HUP

secret() { node -p 'require("node:crypto").randomBytes(24).toString("hex")'; }
superuser_password=$(secret) DB_PASSWORD=$(secret) DB_MIGRATOR_PASSWORD=$(secret) DB_ADMIN_PASSWORD=$(secret)
DB_HOST=127.0.0.1 DB_NAME=personal_financials_test DB_USER=pf_test_api_login DB_MIGRATOR_USER=pf_test_migrator DB_OWNER_ROLE=pf_test_owner DB_ADMIN_USER=pf_test_admin
DB_PORT=$(node -e 'const s=require("node:net").createServer().listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})')
# The live server uses en_US.UTF-8, which sorts differently from C.
locale=C.UTF-8; if locale -a | grep -qix 'en_US\.utf-\?8'; then locale=en_US.UTF-8; fi

printf '%s' "$superuser_password" > "$work/password"
[ "$(id -u)" != 0 ] || chown -R postgres "$work"
(cd "$work" && "${as_server[@]}" "$pg/initdb" -D data -U postgres --encoding=UTF8 --locale="$locale" --auth=scram-sha-256 --pwfile=password --no-sync >/dev/null)
"${as_server[@]}" "$pg/pg_ctl" -D "$work/data" -l "$work/server.log" -w -o "-c listen_addresses=127.0.0.1 -c port=$DB_PORT -c unix_socket_directories= -c fsync=off -c timezone=UTC" start >/dev/null \
  || { cat "$work/server.log" >&2; exit 1; }

PGPASSWORD=$superuser_password "$pg/psql" -X -q -v ON_ERROR_STOP=1 -h "$DB_HOST" -p "$DB_PORT" -U postgres -d postgres <<SQL
CREATE ROLE $DB_USER LOGIN PASSWORD '$DB_PASSWORD';
CREATE ROLE $DB_MIGRATOR_USER LOGIN PASSWORD '$DB_MIGRATOR_PASSWORD';
CREATE ROLE $DB_ADMIN_USER LOGIN CREATEROLE CREATEDB PASSWORD '$DB_ADMIN_PASSWORD';
-- Its grants are recorded under another name, as Cloud SQL does with those of its administrator.
CREATE ROLE pf_test_cloud_admin LOGIN SUPERUSER PASSWORD '$DB_ADMIN_PASSWORD';
SQL
PGPASSWORD=$DB_ADMIN_PASSWORD "$pg/psql" -X -q -h "$DB_HOST" -p "$DB_PORT" -U "$DB_ADMIN_USER" -d postgres \
  -v env=test -v api_login="$DB_USER" -v migrator_login="$DB_MIGRATOR_USER" -f "$root/database/bootstrap.sql"

for step in migrate validate; do
  FLYWAY_PASSWORD=$DB_MIGRATOR_PASSWORD REDGATE_DISABLE_TELEMETRY=true flyway -configFiles="$root/database/flyway.conf" -locations="filesystem:$migrations" \
    -url="jdbc:postgresql://$DB_HOST:$DB_PORT/$DB_NAME" -user="$DB_MIGRATOR_USER" -initSql="SET ROLE $DB_OWNER_ROLE" \
    -placeholders.owner_role="$DB_OWNER_ROLE" -placeholders.api_role=pf_test_api -skipCheckForUpdate "$step"
done
echo "db-test: $DB_NAME ready ($locale)"

export DB_HOST DB_PORT DB_NAME DB_USER DB_PASSWORD DB_MIGRATOR_USER DB_MIGRATOR_PASSWORD DB_OWNER_ROLE DB_ADMIN_USER DB_ADMIN_PASSWORD
cd "$root"
# Its own process group, so an interrupted run also stops servers the command started.
setsid "$@" <&0 & child=$!
status=0; wait "$child" || status=$?
kill -TERM -- "-$child" 2>/dev/null || true
exit "$status"
