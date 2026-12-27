-- The account a person starts with, the merchant of an expense or an income, each person's own order of the categories, and a
-- super user who works in the app of another person.
DO $$
BEGIN
  IF current_user <> '${owner_role}' THEN
    RAISE EXCEPTION 'Run this migration as the owner role';
  END IF;
END $$;
-- The new columns wait for whoever is using their tables, and everyone who comes later waits too. After five seconds the
-- whole migration is given up instead, and can be run again.
SET LOCAL lock_timeout = '5s';

-- With the person in the key it is always one of their own accounts. It stays when that is archived; the API then says none.
-- The policy on the table lets nobody but the person change it.
ALTER TABLE app.users ADD COLUMN default_account_id uuid,
  ADD CONSTRAINT users_default_account_fkey FOREIGN KEY (user_id, default_account_id) REFERENCES app.accounts (owner_user_id, account_id);
GRANT UPDATE (default_account_id) ON app.users TO "${api_role}";

-- The list of merchants is what a person wrote here so far. What has no category has no merchant either.
ALTER TABLE app.transactions ADD COLUMN merchant text CONSTRAINT transactions_merchant_check
  CHECK (merchant IS NULL OR (merchant = btrim(merchant) AND char_length(merchant) BETWEEN 1 AND 60 AND category_kind IS NOT NULL));
GRANT INSERT (merchant), UPDATE (merchant) ON app.transactions TO "${api_role}";

-- The ids of one kind in the order a person put them. One that is archived, or unknown, is skipped when it is read, and a
-- category that is not in the list comes after it, so nothing here has to follow the categories.
CREATE TABLE app.category_orders (
  owner_user_id uuid NOT NULL CONSTRAINT category_orders_owner_fkey REFERENCES app.users,
  kind text NOT NULL CONSTRAINT category_orders_kind_check CHECK (kind IN ('expense', 'income')),
  category_ids uuid[] NOT NULL CONSTRAINT category_orders_size_check CHECK (cardinality(category_ids) <= 500),
  version int NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT category_orders_pkey PRIMARY KEY (owner_user_id, kind)
);
CREATE TRIGGER guard_update BEFORE UPDATE ON app.category_orders FOR EACH ROW EXECUTE FUNCTION app.guard_update('owner_user_id', 'kind', 'created_at');
CREATE TRIGGER write_audit AFTER INSERT OR UPDATE ON app.category_orders FOR EACH ROW EXECUTE FUNCTION app.write_audit('owner_user_id');

-- A super user who is viewing someone sees that person's order.
ALTER TABLE app.category_orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY read_own ON app.category_orders FOR SELECT TO "${api_role}" USING (owner_user_id = (SELECT app.person()));
CREATE POLICY add_own ON app.category_orders FOR INSERT TO "${api_role}" WITH CHECK (owner_user_id = (SELECT app.writer()));
CREATE POLICY change_own ON app.category_orders FOR UPDATE TO "${api_role}" USING (owner_user_id = (SELECT app.writer()));
GRANT SELECT, INSERT (owner_user_id, kind, category_ids), UPDATE (category_ids, version) ON app.category_orders TO "${api_role}";

-- A super user can work as another person. The API then sets app.act_user_id for that one transaction, and app.user_id still
-- says who it really is. Whose rows that opens is decided here, for every policy at once: the other person's, and never the
-- super user's own. It is nobody when either of them is not allowed to, or during a view.
CREATE FUNCTION app.acting_for() RETURNS uuid LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT t.user_id FROM app.users a, app.users t
  WHERE a.user_id = nullif(current_setting('app.user_id', true), '')::uuid AND a.is_super AND a.active
    AND t.user_id = nullif(current_setting('app.act_user_id', true), '')::uuid AND t.active AND t.user_id <> a.user_id
    AND nullif(current_setting('app.view_user_id', true), '') IS NULL
$$;
GRANT EXECUTE ON FUNCTION app.acting_for() TO "${api_role}";
-- Without anybody to act for, the two are what they were. With somebody there is no way back to one's own rows.
CREATE OR REPLACE FUNCTION app.person() RETURNS uuid LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN nullif(current_setting('app.act_user_id', true), '') IS NOT NULL THEN app.acting_for() ELSE (
  SELECT CASE WHEN u.is_super AND u.active THEN coalesce(nullif(current_setting('app.view_user_id', true), '')::uuid, u.user_id) ELSE u.user_id END
  FROM app.users u WHERE u.user_id = nullif(current_setting('app.user_id', true), '')::uuid
  ) END
$$;
CREATE OR REPLACE FUNCTION app.writer() RETURNS uuid LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN nullif(current_setting('app.act_user_id', true), '') IS NOT NULL THEN app.acting_for() ELSE (
  SELECT CASE WHEN nullif(current_setting('app.view_user_id', true), '') IS NULL THEN nullif(current_setting('app.user_id', true), '')::uuid END
  ) END
$$;
-- The accounts of everybody are not part of it, even when the other person is a super user as well.
CREATE OR REPLACE FUNCTION app.super_writer() RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT nullif(current_setting('app.act_user_id', true), '') IS NULL AND
  EXISTS (SELECT 1 FROM app.users u WHERE u.user_id = app.writer() AND u.is_super AND u.active)
$$;

-- user_id is who really did it, and for_user_id the person it was done for.
ALTER TABLE app.audit_log ADD COLUMN for_user_id uuid;
CREATE OR REPLACE FUNCTION app.write_audit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  INSERT INTO app.audit_log (table_name, record_id, action, before, after, user_id, request_id, for_user_id) VALUES (
    TG_TABLE_NAME, (to_jsonb(NEW) ->> TG_ARGV[0])::uuid, lower(TG_OP), CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) END, to_jsonb(NEW),
    nullif(current_setting('app.user_id', true), '')::uuid, nullif(current_setting('app.request_id', true), '')::uuid, nullif(current_setting('app.act_user_id', true), '')::uuid);
  RETURN NULL;
END $$;
-- Who set a budget last. Empty for one from before.
ALTER TABLE app.budgets ADD COLUMN updated_by uuid CONSTRAINT budgets_updated_by_fkey REFERENCES app.users;
GRANT INSERT (updated_by), UPDATE (updated_by) ON app.budgets TO "${api_role}";
