-- Work that is done first and paid later. A work entry is outside every balance until it is paid; then it has one income
-- transaction, with its own id, for as long as it lives. Paid means that this transaction is there and not deleted.
DO $$
BEGIN
  IF current_user <> '${owner_role}' THEN
    RAISE EXCEPTION 'Run this migration as the owner role';
  END IF;
END $$;
-- As in V3 to V6: after five seconds the whole migration is given up, and can be run again.
SET LOCAL lock_timeout = '5s';

-- A work category is an income category with this mark. It never changes: archive and add again.
ALTER TABLE app.categories ADD COLUMN work boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT categories_work_check CHECK (NOT work OR kind = 'income'),
  ADD CONSTRAINT categories_work_key UNIQUE (category_id, work);
CREATE TRIGGER guard_work BEFORE UPDATE ON app.categories FOR EACH ROW EXECUTE FUNCTION app.guard_update('work');

-- original_* is what the work brings, as typed. account_id is where the money is to go; once paid, the transaction says
-- where it went. With the mark in the key, the category is always a work category.
CREATE TABLE app.work_entries (
  work_id uuid CONSTRAINT work_entries_pkey PRIMARY KEY,
  owner_user_id uuid NOT NULL CONSTRAINT work_entries_owner_fkey REFERENCES app.users,
  worked_on date NOT NULL CONSTRAINT work_entries_worked_on_check CHECK (worked_on >= '2000-01-01'),
  category_id uuid NOT NULL,
  category_work boolean GENERATED ALWAYS AS (true) STORED,
  account_id uuid NOT NULL,
  original_currency char(3) NOT NULL CONSTRAINT work_entries_currency_fkey REFERENCES app.currencies,
  original_amount bigint NOT NULL CONSTRAINT work_entries_amount_check CHECK (original_amount BETWEEN 1 AND 999999999999),
  note text CONSTRAINT work_entries_note_check CHECK (note = btrim(note) AND char_length(note) BETWEEN 1 AND 200),
  -- Empty until it is first paid, and then the entry's own id for good.
  transaction_id uuid CONSTRAINT work_entries_transaction_check CHECK (transaction_id = work_id),
  voided_at timestamptz,
  version int NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL REFERENCES app.users,
  updated_by uuid NOT NULL REFERENCES app.users,
  CONSTRAINT work_entries_category_fkey FOREIGN KEY (category_id, category_work) REFERENCES app.categories (category_id, work),
  CONSTRAINT work_entries_account_fkey FOREIGN KEY (owner_user_id, account_id) REFERENCES app.accounts (owner_user_id, account_id),
  CONSTRAINT work_entries_transaction_fkey FOREIGN KEY (owner_user_id, transaction_id) REFERENCES app.transactions (owner_user_id, transaction_id)
);
CREATE INDEX work_entries_latest_idx ON app.work_entries (owner_user_id, worked_on, created_at, work_id);

-- While a work entry is paid, its transaction leads: whatever changes there is copied here, by whichever version of the
-- API. A transaction that comes back brings its work entry back. Every change moves the version, so that a window that
-- shows the work entry notices. It runs as the owner role, like check_transaction.
CREATE FUNCTION app.follow_transaction() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  UPDATE app.work_entries w SET version = w.version + 1, updated_by = NEW.updated_by,
    category_id = CASE WHEN NEW.voided_at IS NULL THEN NEW.category_id ELSE w.category_id END,
    original_currency = CASE WHEN NEW.voided_at IS NULL THEN NEW.original_currency ELSE w.original_currency END,
    original_amount = CASE WHEN NEW.voided_at IS NULL THEN NEW.original_amount ELSE w.original_amount END,
    note = CASE WHEN NEW.voided_at IS NULL THEN NEW.note ELSE w.note END,
    voided_at = CASE WHEN NEW.voided_at IS NULL THEN NULL ELSE w.voided_at END
  WHERE w.work_id = NEW.transaction_id AND w.transaction_id IS NOT NULL;
  RETURN NULL;
END $$;

-- Checked once all changes are in, at the end of the database transaction.
CREATE FUNCTION app.check_work() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  work app.work_entries;
  paid app.transactions;
  broken text;
BEGIN
  IF TG_TABLE_NAME = 'work_entries' THEN
    SELECT * INTO work FROM app.work_entries WHERE work_id = NEW.work_id;
    IF TG_OP = 'UPDATE' AND OLD.transaction_id IS NOT NULL AND work.transaction_id IS NULL THEN
      broken := 'work_entries_transaction_kept';
    END IF;
  ELSE
    SELECT * INTO work FROM app.work_entries WHERE work_id = NEW.transaction_id AND transaction_id IS NOT NULL;
  END IF;
  IF broken IS NULL AND work.transaction_id IS NOT NULL THEN
    SELECT * INTO paid FROM app.transactions WHERE transaction_id = work.transaction_id;
    broken := CASE
      WHEN paid.kind <> 'income' THEN 'work_entries_income'
      WHEN paid.voided_at IS NOT NULL THEN NULL
      WHEN work.voided_at IS NOT NULL THEN 'work_entries_deleted_paid'
      WHEN (work.category_id, work.original_currency, work.original_amount) IS DISTINCT FROM (paid.category_id, paid.original_currency, paid.original_amount)
        OR work.note IS DISTINCT FROM paid.note THEN 'work_entries_agree'
    END;
  END IF;
  IF broken IS NOT NULL THEN
    RAISE EXCEPTION 'The work entry breaks the rule %', broken USING ERRCODE = 'check_violation', CONSTRAINT = broken, SCHEMA = 'app', TABLE = 'work_entries';
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER guard_update BEFORE UPDATE ON app.work_entries FOR EACH ROW EXECUTE FUNCTION app.guard_update('work_id', 'owner_user_id', 'created_at', 'created_by');
CREATE TRIGGER write_audit AFTER INSERT OR UPDATE ON app.work_entries FOR EACH ROW EXECUTE FUNCTION app.write_audit('work_id');
CREATE TRIGGER follow_transaction AFTER UPDATE ON app.transactions FOR EACH ROW EXECUTE FUNCTION app.follow_transaction();
CREATE CONSTRAINT TRIGGER check_work AFTER INSERT OR UPDATE ON app.work_entries DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.check_work();
CREATE CONSTRAINT TRIGGER check_work AFTER UPDATE ON app.transactions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.check_work();

-- A person's own only; a super user sees the viewed person's and writes as the person worked for, as everywhere.
ALTER TABLE app.work_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY read_own ON app.work_entries FOR SELECT TO "${api_role}" USING (owner_user_id = (SELECT app.person()));
CREATE POLICY add_own ON app.work_entries FOR INSERT TO "${api_role}" WITH CHECK (owner_user_id = (SELECT app.writer()));
CREATE POLICY change_own ON app.work_entries FOR UPDATE TO "${api_role}" USING (owner_user_id = (SELECT app.writer()));
-- The API never deletes, and the version and the times are not its to choose on a new one.
GRANT SELECT ON app.work_entries TO "${api_role}";
GRANT INSERT (work_id, owner_user_id, worked_on, category_id, account_id, original_currency, original_amount, note, transaction_id, created_by, updated_by),
  UPDATE (worked_on, category_id, account_id, original_currency, original_amount, note, transaction_id, voided_at, version, updated_by) ON app.work_entries TO "${api_role}";
