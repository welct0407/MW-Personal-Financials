-- Enters or corrects the two people of one environment, as the owner role. PF_PEOPLE holds JSON made from a private file:
--   [{"email": "...", "name": "...", "super": true}, {"email": "...", "name": "...", "super": false}]
-- Running it again with the same file changes nothing. A person's email and Google identity are never changed here.
\set ON_ERROR_STOP on
\set VERBOSITY terse
\getenv people PF_PEOPLE
BEGIN;
SELECT set_config('pf.people', :'people', true) \g /dev/null
CREATE TEMP TABLE wanted ON COMMIT DROP AS
  SELECT lower(btrim(email)) AS email, btrim(name) AS name, super FROM jsonb_to_recordset(current_setting('pf.people')::jsonb) AS p (email text, name text, super boolean);
DO $$
BEGIN
  IF NOT (SELECT count(*) = 2 AND count(DISTINCT email) = 2 AND count(*) FILTER (WHERE super) = 1 AND bool_and(name <> '' AND email LIKE '%_@_%' AND super IS NOT NULL) IS TRUE FROM wanted) THEN
    RAISE EXCEPTION 'Give exactly two different people, one of them super';
  END IF;
  IF EXISTS (SELECT 1 FROM app.users WHERE email NOT IN (SELECT email FROM wanted)) THEN
    RAISE EXCEPTION 'The database already holds someone who is not in the file';
  END IF;
END $$;
INSERT INTO app.users (email, display_name, is_super) SELECT email, name, super FROM wanted
  ON CONFLICT (email) DO UPDATE SET display_name = excluded.display_name, is_super = excluded.is_super, version = users.version + 1
  WHERE (users.display_name, users.is_super) IS DISTINCT FROM (excluded.display_name, excluded.is_super);
SELECT count(*) AS people, count(*) FILTER (WHERE is_super) AS super_users, count(*) FILTER (WHERE active) AS active, count(firebase_uid) AS signed_in_before FROM app.users;
COMMIT;
