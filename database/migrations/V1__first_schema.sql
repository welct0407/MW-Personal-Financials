-- First schema: people, currencies, accounts, categories, command results and the audit log.
-- Everybody keeps the one list of categories. Each account belongs to one person, who keeps it and sees what happens in
-- it (V2); a super user may also keep the details of other people's accounts. Row policies hold the API role to this.
-- The runner supplies two role names: owner_role (owns everything, no login) and api_role (the API's login).
DO $$
BEGIN
  IF current_user <> '${owner_role}' THEN
    RAISE EXCEPTION 'Run this migration as the owner role';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${api_role}' AND (rolsuper OR rolbypassrls)) OR pg_has_role('${api_role}', '${owner_role}', 'MEMBER') THEN
    RAISE EXCEPTION 'The API role must not be able to get around the row policies';
  END IF;
END $$;

-- Nothing is open to every login. The default applies to functions of later migrations too.
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
CREATE SCHEMA app;
REVOKE ALL ON SCHEMA app FROM PUBLIC;
GRANT USAGE ON SCHEMA app TO "${api_role}";

CREATE TABLE app.currencies (
  code char(3) PRIMARY KEY CHECK (code ~ '^[A-Z]{3}$'),
  exponent smallint NOT NULL CHECK (exponent BETWEEN 0 AND 3),
  name_en text NOT NULL,
  name_th text NOT NULL,
  sort_order int NOT NULL
);

-- The allowed people. Rows are added by the owner role only; firebase_uid is set at the first sign-in.
-- is_super lets a person look at another person's data, read only, and keep the details of their accounts. The owner role
-- grants it by hand.
CREATE TABLE app.users (
  user_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL CONSTRAINT users_email_key UNIQUE
    CHECK (email = lower(btrim(email)) AND char_length(email) BETWEEN 3 AND 254),
  firebase_uid text CONSTRAINT users_firebase_uid_key UNIQUE CHECK (char_length(firebase_uid) BETWEEN 1 AND 128),
  display_name text NOT NULL CHECK (display_name = btrim(display_name) AND char_length(display_name) BETWEEN 1 AND 60),
  default_currency char(3) NOT NULL DEFAULT 'THB' CONSTRAINT users_default_currency_fkey REFERENCES app.currencies,
  language text NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'th')),
  active boolean NOT NULL DEFAULT true,
  is_super boolean NOT NULL DEFAULT false,
  version int NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- An account belongs to one person. The person and the currency never change: a refusal that depended on use would tell a
-- super user what happens in it. A wrong choice means archive and add again. The person is part of the key that entries
-- point at, so an entry always says truly whose account it is in.
CREATE TABLE app.accounts (
  account_id uuid CONSTRAINT accounts_pkey PRIMARY KEY,
  name text NOT NULL CHECK (name = btrim(name) AND char_length(name) BETWEEN 1 AND 60),
  account_type text NOT NULL CHECK (account_type IN ('cash', 'bank', 'card', 'loan', 'other')),
  owner_user_id uuid NOT NULL CONSTRAINT accounts_owner_fkey REFERENCES app.users,
  currency char(3) NOT NULL CONSTRAINT accounts_currency_fkey REFERENCES app.currencies,
  archived_at timestamptz,
  version int NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL REFERENCES app.users,
  updated_by uuid NOT NULL REFERENCES app.users,
  CONSTRAINT accounts_owner_key UNIQUE (owner_user_id, account_id)
);
CREATE UNIQUE INDEX accounts_live_name_key ON app.accounts (owner_user_id, lower(name)) WHERE archived_at IS NULL;

-- One list for everybody. created_by null means a starting category. Added categories list after the starting ones and before "Other" (9000).
CREATE TABLE app.categories (
  category_id uuid CONSTRAINT categories_pkey PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('income', 'expense')),
  name_en text CHECK (name_en = btrim(name_en) AND char_length(name_en) BETWEEN 1 AND 40),
  name_th text CHECK (name_th = btrim(name_th) AND char_length(name_th) BETWEEN 1 AND 40),
  sort_order int NOT NULL DEFAULT 1000,
  archived_at timestamptz,
  version int NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES app.users,
  updated_by uuid REFERENCES app.users,
  CONSTRAINT categories_kind_key UNIQUE (category_id, kind),
  CONSTRAINT categories_name_check CHECK (name_en IS NOT NULL OR name_th IS NOT NULL)
);
CREATE UNIQUE INDEX categories_live_name_en_key ON app.categories (kind, lower(name_en)) WHERE archived_at IS NULL;
CREATE UNIQUE INDEX categories_live_name_th_key ON app.categories (kind, lower(name_th)) WHERE archived_at IS NULL;

-- One row per accepted change request, so a repeated request returns the first result.
CREATE TABLE app.commands (
  request_id uuid PRIMARY KEY,
  owner_user_id uuid NOT NULL REFERENCES app.users,
  operation text NOT NULL,
  payload_hash text NOT NULL,
  response jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE app.audit_log (
  audit_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  table_name text NOT NULL,
  record_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('insert', 'update')),
  before jsonb,
  after jsonb NOT NULL,
  user_id uuid,
  request_id uuid,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_log_record_idx ON app.audit_log (table_name, record_id);

INSERT INTO app.currencies (code, exponent, name_en, name_th, sort_order) VALUES
  ('THB', 2, 'Thai baht', 'บาทไทย', 10),
  ('USD', 2, 'US dollar', 'ดอลลาร์สหรัฐ', 20),
  ('EUR', 2, 'Euro', 'ยูโร', 30),
  ('GBP', 2, 'British pound', 'ปอนด์สเตอร์ลิง', 40),
  ('JPY', 0, 'Japanese yen', 'เยนญี่ปุ่น', 50),
  ('SGD', 2, 'Singapore dollar', 'ดอลลาร์สิงคโปร์', 60),
  ('HKD', 2, 'Hong Kong dollar', 'ดอลลาร์ฮ่องกง', 70),
  ('CNY', 2, 'Chinese yuan', 'หยวนจีน', 80),
  ('KRW', 0, 'South Korean won', 'วอนเกาหลีใต้', 90),
  ('TWD', 2, 'New Taiwan dollar', 'ดอลลาร์ไต้หวันใหม่', 100),
  ('AUD', 2, 'Australian dollar', 'ดอลลาร์ออสเตรเลีย', 110),
  ('MYR', 2, 'Malaysian ringgit', 'ริงกิตมาเลเซีย', 120),
  ('VND', 0, 'Vietnamese dong', 'ดองเวียดนาม', 130);

INSERT INTO app.categories (category_id, kind, name_en, name_th, sort_order)
SELECT gen_random_uuid(), kind, name_en, name_th, sort_order FROM (VALUES
  ('expense', 'Food & dining', 'อาหารและเครื่องดื่ม', 10),
  ('expense', 'Groceries', 'ของสดและของใช้ในบ้าน', 20),
  ('expense', 'Transport', 'การเดินทาง', 30),
  ('expense', 'Housing', 'ที่อยู่อาศัย', 40),
  ('expense', 'Utilities', 'ค่าน้ำค่าไฟ', 50),
  ('expense', 'Phone & internet', 'โทรศัพท์และอินเทอร์เน็ต', 60),
  ('expense', 'Health', 'สุขภาพ', 70),
  ('expense', 'Shopping', 'ช้อปปิ้ง', 80),
  ('expense', 'Entertainment', 'บันเทิง', 90),
  ('expense', 'Travel', 'ท่องเที่ยว', 100),
  ('expense', 'Insurance', 'ประกัน', 110),
  ('expense', 'Family', 'ครอบครัว', 120),
  ('expense', 'Fees & taxes', 'ค่าธรรมเนียมและภาษี', 130),
  ('expense', 'Other', 'อื่น ๆ', 9000),
  ('income', 'Salary', 'เงินเดือน', 10),
  ('income', 'Business', 'ธุรกิจ', 20),
  ('income', 'Interest & dividends', 'ดอกเบี้ยและเงินปันผล', 30),
  ('income', 'Gifts', 'ของขวัญ', 40),
  ('income', 'Other income', 'รายได้อื่น', 9000)
) AS seed (kind, name_en, name_th, sort_order);

-- Every update moves the version up by one. The arguments name the columns that never change. A person's Google identity,
-- once set, is changed by hand by the owner role only; so are is_super and the email, which the API role has no right to update.
CREATE FUNCTION app.guard_update() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  old_row jsonb := to_jsonb(OLD);
  new_row jsonb := to_jsonb(NEW);
  fixed text;
BEGIN
  IF NEW.version <> OLD.version + 1 THEN
    RAISE EXCEPTION 'The version of a % row must go up by one', TG_TABLE_NAME USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  FOREACH fixed IN ARRAY TG_ARGV LOOP
    IF new_row -> fixed IS DISTINCT FROM old_row -> fixed THEN
      RAISE EXCEPTION '%.% cannot change', TG_TABLE_NAME, fixed USING ERRCODE = 'integrity_constraint_violation';
    END IF;
  END LOOP;
  IF TG_TABLE_NAME = 'users' AND current_user <> '${owner_role}' AND old_row ->> 'firebase_uid' IS NOT NULL
    AND new_row ->> 'firebase_uid' IS DISTINCT FROM old_row ->> 'firebase_uid' THEN
    RAISE EXCEPTION 'users.firebase_uid cannot change once set' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF TG_TABLE_NAME = 'users' AND current_user <> '${owner_role}' AND new_row -> 'is_super' IS DISTINCT FROM old_row -> 'is_super' THEN
    RAISE EXCEPTION 'users.is_super is changed by the owner role only' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;

-- The argument names the id column. The API sets app.user_id and app.request_id for its transaction.
CREATE FUNCTION app.write_audit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  INSERT INTO app.audit_log (table_name, record_id, action, before, after, user_id, request_id) VALUES (
    TG_TABLE_NAME, (to_jsonb(NEW) ->> TG_ARGV[0])::uuid, lower(TG_OP), CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) END, to_jsonb(NEW),
    nullif(current_setting('app.user_id', true), '')::uuid, nullif(current_setting('app.request_id', true), '')::uuid);
  RETURN NULL;
END $$;

CREATE FUNCTION app.refuse_change() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = 'integrity_constraint_violation';
END $$;

-- Whose private rows can be read: the person's own, or while a super user views someone, only that someone's. The API sets both
-- ids for one transaction at a time; with neither set there is nobody, and nothing is seen.
CREATE FUNCTION app.person() RETURNS uuid LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN u.is_super AND u.active THEN coalesce(nullif(current_setting('app.view_user_id', true), '')::uuid, u.user_id) ELSE u.user_id END
  FROM app.users u WHERE u.user_id = nullif(current_setting('app.user_id', true), '')::uuid
$$;
-- Whose private rows can be written: the person's own, and nobody's during a view.
CREATE FUNCTION app.writer() RETURNS uuid LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN nullif(current_setting('app.view_user_id', true), '') IS NULL THEN nullif(current_setting('app.user_id', true), '')::uuid END
$$;
-- Whether the details of everybody's accounts can be written: by an active super user, and not during a view. It says
-- nothing about what happens in an account.
CREATE FUNCTION app.super_writer() RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM app.users u WHERE u.user_id = app.writer() AND u.is_super AND u.active)
$$;

CREATE TRIGGER guard_update BEFORE UPDATE ON app.users FOR EACH ROW EXECUTE FUNCTION app.guard_update('user_id', 'created_at');
CREATE TRIGGER guard_update BEFORE UPDATE ON app.accounts FOR EACH ROW EXECUTE FUNCTION app.guard_update('account_id', 'owner_user_id', 'currency', 'created_at', 'created_by');
CREATE TRIGGER guard_update BEFORE UPDATE ON app.categories FOR EACH ROW EXECUTE FUNCTION app.guard_update('category_id', 'kind', 'created_at', 'created_by');
CREATE TRIGGER write_audit AFTER INSERT OR UPDATE ON app.users FOR EACH ROW EXECUTE FUNCTION app.write_audit('user_id');
CREATE TRIGGER write_audit AFTER INSERT OR UPDATE ON app.accounts FOR EACH ROW EXECUTE FUNCTION app.write_audit('account_id');
CREATE TRIGGER write_audit AFTER INSERT OR UPDATE ON app.categories FOR EACH ROW EXECUTE FUNCTION app.write_audit('category_id');
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON app.audit_log FOR EACH ROW EXECUTE FUNCTION app.refuse_change();
CREATE TRIGGER append_only_truncate BEFORE TRUNCATE ON app.audit_log FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_change();

-- The policies bind the API role. They leave out the tables' owner, so that the owner role, the key checks and the audit
-- function still work. A table that the API can reach without a policy shows it nothing once row security is on.
ALTER TABLE app.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.commands ENABLE ROW LEVEL SECURITY;
-- People are looked up before it is known who is asking; the API passes on names only.
CREATE POLICY read_all ON app.users FOR SELECT TO "${api_role}" USING (true);
CREATE POLICY change_own ON app.users FOR UPDATE TO "${api_role}" USING (user_id = (SELECT app.writer()));
-- Everybody can find the details of an account to send money to it; the API shows them for that only. Its owner keeps them,
-- and a super user. During a view there are only the accounts of the person who is viewed.
CREATE POLICY read_own ON app.accounts FOR SELECT TO "${api_role}" USING (owner_user_id = (SELECT app.person()) OR ((SELECT app.person()) IS NOT NULL AND (SELECT app.writer()) IS NOT NULL));
CREATE POLICY add_own ON app.accounts FOR INSERT TO "${api_role}" WITH CHECK (owner_user_id = (SELECT app.writer()) OR (SELECT app.super_writer()));
CREATE POLICY change_own ON app.accounts FOR UPDATE TO "${api_role}" USING (owner_user_id = (SELECT app.writer()) OR (SELECT app.super_writer()));
-- Anybody signed in keeps all categories, but not during a view.
CREATE POLICY read_all ON app.categories FOR SELECT TO "${api_role}" USING ((SELECT app.person()) IS NOT NULL);
CREATE POLICY add_all ON app.categories FOR INSERT TO "${api_role}" WITH CHECK ((SELECT app.writer()) IS NOT NULL);
CREATE POLICY change_all ON app.categories FOR UPDATE TO "${api_role}" USING ((SELECT app.writer()) IS NOT NULL);
-- Not for a view either: the stored results can hold settings.
CREATE POLICY read_own ON app.commands FOR SELECT TO "${api_role}" USING (owner_user_id = (SELECT app.writer()));
CREATE POLICY add_own ON app.commands FOR INSERT TO "${api_role}" WITH CHECK (owner_user_id = (SELECT app.writer()));
CREATE POLICY change_own ON app.commands FOR UPDATE TO "${api_role}" USING (owner_user_id = (SELECT app.writer()));

-- The API never deletes. People and currencies are not its to add, and the audit log is not its to read.
GRANT EXECUTE ON FUNCTION app.person(), app.writer(), app.super_writer() TO "${api_role}";
GRANT SELECT ON app.currencies, app.users, app.accounts, app.categories, app.commands TO "${api_role}";
GRANT UPDATE (firebase_uid, default_currency, language, version) ON app.users TO "${api_role}";
GRANT INSERT, UPDATE ON app.accounts, app.categories TO "${api_role}";
GRANT INSERT, UPDATE (response) ON app.commands TO "${api_role}";
