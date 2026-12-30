-- Makes one environment's database and closed roles. Run by scripts/live-database.sh and scripts/db-test.sh, connected to the
-- `postgres` database as an administrator that need not be a superuser. Running it again changes nothing. The database accepts
-- connections only once the last check has passed; one that already holds this app's schema is never shut.
-- Needs the psql variables env (test, dev or prod), api_login and migrator_login; both logins must exist already.
\set ON_ERROR_STOP on
SET client_min_messages = warning;
SELECT set_config('pf.env', :'env', false), set_config('pf.api_login', :'api_login', false), set_config('pf.migrator_login', :'migrator_login', false) \g /dev/null

DO $$
DECLARE
  env text := current_setting('pf.env');
  api_login text := current_setting('pf.api_login');
  migrator_login text := current_setting('pf.migrator_login');
  name text;
BEGIN
  IF env NOT IN ('test', 'dev', 'prod') THEN RAISE EXCEPTION 'Only the test, dev and prod databases can be made'; END IF;
  IF api_login = migrator_login THEN RAISE EXCEPTION 'The API and the migrator need different logins'; END IF;
  IF (SELECT count(*) FROM pg_roles WHERE rolname IN (api_login, migrator_login) AND rolcanlogin) <> 2 THEN
    RAISE EXCEPTION 'Create both logins first';
  END IF;
  -- The API login may belong to this app's API role only, and to the marker role that Cloud SQL gives every service login.
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_login AND (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb))
    OR EXISTS (SELECT 1 FROM pg_auth_members m JOIN pg_roles l ON l.oid = m.member JOIN pg_roles g ON g.oid = m.roleid
      WHERE l.rolname = api_login AND g.rolname NOT IN ('cloudsqliamserviceaccount', format('pf_%s_api', env))) THEN
    RAISE EXCEPTION 'The API login has rights it must not have';
  END IF;
  FOREACH name IN ARRAY ARRAY[format('pf_%s_owner', env), format('pf_%s_api', env)] LOOP
    IF to_regrole(name) IS NULL THEN
      EXECUTE format('CREATE ROLE %I NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS', name);
    ELSIF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = name AND (rolcanlogin OR rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)) THEN
      RAISE EXCEPTION 'Role % is not closed', name;
    END IF;
  END LOOP;
  -- Nobody else may hold these roles before anything is granted to them, and they may not belong to a role themselves.
  SELECT string_agg(format('%s in %s', m.member::regrole, m.roleid::regrole), ', ') INTO name FROM pg_auth_members m
    WHERE m.member IN (to_regrole(format('pf_%s_owner', env)), to_regrole(format('pf_%s_api', env)))
      OR (m.roleid = to_regrole(format('pf_%s_owner', env)) AND pg_get_userbyid(m.member) NOT IN (CURRENT_USER, migrator_login))
      OR (m.roleid = to_regrole(format('pf_%s_api', env)) AND pg_get_userbyid(m.member) NOT IN (CURRENT_USER, api_login));
  IF name IS NOT NULL THEN RAISE EXCEPTION 'Unexpected memberships: %', name; END IF;
  -- Switched off below: the administrator needs the owner's rights to make the database in its name.
  EXECUTE format('GRANT %I TO CURRENT_USER WITH INHERIT TRUE, SET TRUE', format('pf_%s_owner', env));
END $$;

-- A database that is there already but still empty is shut first, so that it must pass the check like a new one.
SELECT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'personal_financials_' || :'env' AND datallowconn) AS is_open, 'personal_financials_' || :'env' AS database \gset
\if :is_open
  \c :"database"
  SELECT NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'app') AS is_empty \gset
  \c postgres
  SET client_min_messages = warning;
  SELECT set_config('pf.env', :'env', false), set_config('pf.api_login', :'api_login', false), set_config('pf.migrator_login', :'migrator_login', false) \g /dev/null
  \if :is_empty
    ALTER DATABASE :"database" ALLOW_CONNECTIONS false;
  \endif
\endif

-- The limit keeps this app from using up the shared server.
SELECT format('CREATE DATABASE %I OWNER %I ENCODING ''UTF8'' ALLOW_CONNECTIONS false CONNECTION LIMIT 20', :'database', 'pf_' || :'env' || '_owner')
  WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'database') \gexec
SELECT format('REVOKE ALL ON DATABASE %I FROM PUBLIC', :'database') \gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO %I, %I', :'database', 'pf_' || :'env' || '_api', :'migrator_login') \gexec
SELECT format('GRANT %I TO %I WITH INHERIT TRUE, SET FALSE', 'pf_' || :'env' || '_api', :'api_login') \gexec
SELECT format('GRANT %I TO %I WITH INHERIT FALSE, SET TRUE', 'pf_' || :'env' || '_owner', :'migrator_login') \gexec
-- The administrator's own rights in both roles are switched off, not revoked: Cloud SQL records grants under cloudsqladmin, so
-- revoking what one granted oneself finds nothing there. This way works on both, as in MW-Credit-App.
SELECT format('GRANT %I, %I TO CURRENT_USER WITH INHERIT FALSE, SET FALSE', 'pf_' || :'env' || '_owner', 'pf_' || :'env' || '_api') \gexec

-- Check, then open. All or nothing: a failed check leaves a new or empty database shut.
DO $$
DECLARE
  env text := current_setting('pf.env');
  db pg_database;
  others text;
BEGIN
  SELECT * INTO STRICT db FROM pg_database WHERE datname = 'personal_financials_' || env;
  IF pg_get_userbyid(db.datdba) <> format('pf_%s_owner', env) OR db.datacl IS NULL OR EXISTS (SELECT 1 FROM aclexplode(db.datacl) WHERE grantee = 0) THEN
    RAISE EXCEPTION 'The database is not closed as it should be';
  END IF;
  SELECT string_agg(rolname, ', ') INTO others FROM pg_roles
    WHERE NOT rolsuper AND has_database_privilege(oid, db.oid, 'CONNECT')
      AND rolname NOT IN (format('pf_%s_owner', env), format('pf_%s_api', env), current_setting('pf.api_login'), current_setting('pf.migrator_login'));
  IF others IS NOT NULL THEN RAISE EXCEPTION 'These roles can connect too: %', others; END IF;
  SELECT string_agg(l.rolname, ', ') INTO others FROM pg_auth_members m JOIN pg_roles l ON l.oid = m.member JOIN pg_roles g ON g.oid = m.roleid
    WHERE g.rolname = format('pf_%s_owner', env) AND (m.inherit_option OR m.set_option) AND l.rolname <> current_setting('pf.migrator_login');
  IF others IS NOT NULL THEN RAISE EXCEPTION 'These roles can act as the owner too: %', others; END IF;
  IF NOT db.datallowconn THEN
    EXECUTE format('GRANT pf_%s_owner TO CURRENT_USER WITH INHERIT TRUE', env);
    EXECUTE format('ALTER DATABASE %I ALLOW_CONNECTIONS true', db.datname);
    EXECUTE format('GRANT pf_%s_owner TO CURRENT_USER WITH INHERIT FALSE, SET FALSE', env);
  END IF;
END $$;
SELECT datname AS database, pg_get_userbyid(datdba) AS owner, datconnlimit AS connection_limit, datacl AS rights FROM pg_database WHERE datname = :'database';
