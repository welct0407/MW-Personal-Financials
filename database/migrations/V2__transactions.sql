-- Transactions and their effect on accounts: opening balances, expenses, refunds, income, transfers and corrections.
-- Amounts are whole numbers in the currency's smallest unit (satang, cents, yen).
DO $$
BEGIN
  IF current_user <> '${owner_role}' THEN
    RAISE EXCEPTION 'Run this migration as the owner role';
  END IF;
END $$;

-- A transaction belongs to the person who entered it, and only they change it. A transfer may go to another person's
-- account: counterparty_user_id is that person, who sees the transaction and their own line of it. It never changes, so
-- one who was shown a transfer keeps seeing what becomes of it.
-- original_* is what was paid or received; the entry is what the account was charged;
-- baht_amount is the value in baht.
CREATE TABLE app.transactions (
  transaction_id uuid CONSTRAINT transactions_pkey PRIMARY KEY,
  owner_user_id uuid NOT NULL REFERENCES app.users,
  counterparty_user_id uuid REFERENCES app.users,
  kind text NOT NULL CHECK (kind IN ('opening', 'expense', 'refund', 'income', 'transfer', 'adjustment')),
  occurred_on date NOT NULL CHECK (occurred_on >= '2000-01-01'),
  category_id uuid,
  category_kind text GENERATED ALWAYS AS (CASE WHEN kind IN ('expense', 'refund') THEN 'expense' WHEN kind = 'income' THEN 'income' END) STORED,
  original_currency char(3) CONSTRAINT transactions_original_currency_fkey REFERENCES app.currencies,
  original_amount bigint CHECK (original_amount BETWEEN 1 AND 999999999999),
  baht_amount bigint CHECK (baht_amount BETWEEN 0 AND 999999999999),
  is_estimate boolean NOT NULL DEFAULT false,
  note text CHECK (note = btrim(note) AND char_length(note) BETWEEN 1 AND 200),
  voided_at timestamptz,
  version int NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL REFERENCES app.users,
  updated_by uuid NOT NULL REFERENCES app.users,
  CONSTRAINT transactions_owner_key UNIQUE (owner_user_id, transaction_id),
  -- With the kind in the key, an expense cannot use an income category.
  CONSTRAINT transactions_category_fkey FOREIGN KEY (category_id, category_kind) REFERENCES app.categories (category_id, kind),
  CONSTRAINT transactions_shape CHECK (num_nonnulls(category_id, original_currency, original_amount, baht_amount)
    = CASE WHEN kind IN ('expense', 'refund', 'income') THEN 4 ELSE 0 END),
  CONSTRAINT transactions_estimate_kind CHECK (NOT is_estimate OR kind NOT IN ('opening', 'adjustment')),
  CONSTRAINT transactions_counterparty_kind CHECK (counterparty_user_id IS NULL OR (kind = 'transfer' AND counterparty_user_id <> owner_user_id))
);
CREATE INDEX transactions_latest_idx ON app.transactions (owner_user_id, occurred_on DESC, created_at DESC, transaction_id DESC);
CREATE INDEX transactions_received_idx ON app.transactions (counterparty_user_id, occurred_on DESC, created_at DESC, transaction_id DESC) WHERE counterparty_user_id IS NOT NULL;

-- The amount added to an account (negative takes away), in the account's currency. A transfer has two lines: from, then to.
-- owner_user_id is whose account it is, and transaction_owner_user_id who entered it. They differ only where money comes
-- in: nobody can take any out of another person's account.
CREATE TABLE app.entries (
  owner_user_id uuid NOT NULL,
  transaction_owner_user_id uuid NOT NULL,
  transaction_id uuid NOT NULL,
  line_no smallint NOT NULL CHECK (line_no IN (1, 2)),
  account_id uuid NOT NULL,
  amount bigint NOT NULL CHECK (amount <> 0 AND amount BETWEEN -999999999999 AND 999999999999),
  PRIMARY KEY (transaction_id, line_no),
  CONSTRAINT entries_others_account CHECK (owner_user_id = transaction_owner_user_id OR (line_no = 2 AND amount > 0)),
  CONSTRAINT entries_transaction_fkey FOREIGN KEY (transaction_owner_user_id, transaction_id) REFERENCES app.transactions (owner_user_id, transaction_id),
  CONSTRAINT entries_account_fkey FOREIGN KEY (owner_user_id, account_id) REFERENCES app.accounts (owner_user_id, account_id)
);
CREATE INDEX entries_account_idx ON app.entries (account_id);

-- Everything that changes a balance waits here for other changes to the same account, until the end of the database
-- transaction, always in the same order, so two people who send to each other cannot block each other. The first account
-- must be the person's own; otherwise nothing is held and the answer is false. So nobody can keep someone else waiting, or
-- find out by waiting that something is being entered, except by sending money there. The account rows are not locked: a
-- super user who renames an account must not have to wait for, or notice, what its owner is entering.
CREATE FUNCTION app.hold_accounts(wanted uuid[]) RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  held uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app.accounts WHERE account_id = wanted[1] AND owner_user_id = app.writer()) THEN
    RETURN false;
  END IF;
  FOR held IN SELECT account_id FROM app.accounts WHERE account_id = ANY (wanted) ORDER BY account_id LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended(held::text, 0));
  END LOOP;
  RETURN true;
END $$;

-- Checks a transaction with its entries once all of its changes are in, at the end of the database transaction. It runs
-- as the owner role, so it sees the rows even if the person was changed meanwhile.
CREATE FUNCTION app.check_transaction() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  parent app.transactions;
  line_numbers smallint[];
  line_accounts uuid[];
  line_currencies text[];
  line_amounts bigint[];
  line_owners uuid[];
  broken text;
BEGIN
  SELECT * INTO parent FROM app.transactions WHERE transaction_id = NEW.transaction_id;
  SELECT array_agg(e.line_no ORDER BY e.line_no), array_agg(e.account_id ORDER BY e.line_no), array_agg(a.currency::text ORDER BY e.line_no), array_agg(e.amount ORDER BY e.line_no), array_agg(e.owner_user_id ORDER BY e.line_no)
    INTO line_numbers, line_accounts, line_currencies, line_amounts, line_owners
    FROM app.entries e JOIN app.accounts a ON a.account_id = e.account_id WHERE e.transaction_id = NEW.transaction_id;
  broken := CASE
    -- Entries have no version of their own, so they only change together with their transaction.
    WHEN parent.updated_at IS DISTINCT FROM now() THEN 'transactions_touched'
    WHEN line_numbers IS DISTINCT FROM CASE WHEN parent.kind = 'transfer' THEN '{1,2}'::smallint[] ELSE '{1}'::smallint[] END THEN 'transactions_entries'
    WHEN parent.kind = 'expense' AND line_amounts[1] > 0 THEN 'transactions_entries'
    WHEN parent.kind IN ('refund', 'income') AND line_amounts[1] < 0 THEN 'transactions_entries'
    WHEN parent.kind = 'transfer' AND (line_amounts[1] > 0 OR line_amounts[2] < 0 OR line_accounts[1] = line_accounts[2]) THEN 'transactions_entries'
    WHEN parent.kind = 'transfer' AND line_currencies[1] = line_currencies[2] AND line_amounts[1] + line_amounts[2] <> 0 THEN 'transactions_entries'
    -- Whoever's account the money goes to is told so, and nobody else.
    WHEN parent.counterparty_user_id IS DISTINCT FROM nullif(line_owners[2], parent.owner_user_id) THEN 'transactions_counterparty'
    -- One day ahead of UTC covers every place where that day has already begun.
    WHEN parent.occurred_on > (now() AT TIME ZONE 'UTC')::date + 1 THEN 'transactions_date'
    WHEN parent.original_currency = line_currencies[1] AND parent.original_amount <> abs(line_amounts[1]) THEN 'transactions_amounts'
    WHEN line_currencies[1] = 'THB' AND parent.baht_amount <> abs(line_amounts[1]) THEN 'transactions_baht_amount'
    WHEN parent.original_currency = 'THB' AND parent.baht_amount <> parent.original_amount THEN 'transactions_baht_amount'
    WHEN parent.is_estimate AND line_currencies[1] = CASE WHEN parent.kind = 'transfer' THEN line_currencies[2] ELSE parent.original_currency::text END THEN 'transactions_estimate'
  END;
  IF broken IS NULL AND parent.kind = 'opening' AND parent.voided_at IS NULL THEN
    -- Two openings at once: the second waits for the first, then looks again. Only this isolation level gives it a fresh look.
    IF current_setting('transaction_isolation') <> 'read committed' THEN
      RAISE EXCEPTION 'An opening balance needs the read committed isolation level' USING ERRCODE = 'object_not_in_prerequisite_state';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended(line_accounts[1]::text, 0)); -- The same lock as in hold_accounts.
    IF EXISTS (SELECT 1 FROM app.entries e JOIN app.transactions t ON t.transaction_id = e.transaction_id
      WHERE e.account_id = line_accounts[1] AND t.kind = 'opening' AND t.voided_at IS NULL AND t.transaction_id <> parent.transaction_id) THEN
      broken := 'transactions_one_opening';
    END IF;
  END IF;
  IF broken IS NOT NULL THEN
    RAISE EXCEPTION 'The transaction breaks the rule %', broken USING ERRCODE = 'check_violation', CONSTRAINT = broken, SCHEMA = 'app', TABLE = 'transactions';
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER guard_update BEFORE UPDATE ON app.transactions FOR EACH ROW EXECUTE FUNCTION app.guard_update('transaction_id', 'owner_user_id', 'counterparty_user_id', 'kind', 'created_at', 'created_by');
CREATE TRIGGER write_audit AFTER INSERT OR UPDATE ON app.transactions FOR EACH ROW EXECUTE FUNCTION app.write_audit('transaction_id');
CREATE TRIGGER write_audit AFTER INSERT OR UPDATE ON app.entries FOR EACH ROW EXECUTE FUNCTION app.write_audit('transaction_id');
CREATE CONSTRAINT TRIGGER check_transaction AFTER INSERT OR UPDATE ON app.transactions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.check_transaction();
CREATE CONSTRAINT TRIGGER check_transaction AFTER INSERT OR UPDATE ON app.entries DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.check_transaction();

-- What a balance is: the sum of an account's entries. Voided transactions do not count. There is no row for an account
-- without entries, nor for one of another person: whoever sent money to an account sees that line of it, and would take it
-- for the balance. A view runs as its owner unless told otherwise, which would pass by the row policies.
CREATE VIEW app.account_balances WITH (security_invoker = true) AS
SELECT e.account_id, sum(e.amount)::bigint AS balance
FROM app.entries e JOIN app.transactions t ON t.transaction_id = e.transaction_id
WHERE t.voided_at IS NULL AND e.owner_user_id = (SELECT app.person()) GROUP BY e.account_id;

-- The exchanges a person entered, each as two amounts. They suggest the next converted amount; nothing is converted here.
CREATE VIEW app.rate_pairs (occurred_on, created_at, from_currency, from_amount, to_currency, to_amount) WITH (security_invoker = true) AS
SELECT t.occurred_on, t.created_at, t.original_currency, t.original_amount, a.currency, abs(e.amount)
FROM app.transactions t JOIN app.entries e ON e.transaction_id = t.transaction_id JOIN app.accounts a ON a.account_id = e.account_id
WHERE t.voided_at IS NULL AND t.owner_user_id = (SELECT app.person()) AND t.original_currency <> a.currency
UNION ALL
SELECT t.occurred_on, t.created_at, a.currency, abs(e.amount), 'THB'::char(3), t.baht_amount
FROM app.transactions t JOIN app.entries e ON e.transaction_id = t.transaction_id JOIN app.accounts a ON a.account_id = e.account_id
WHERE t.voided_at IS NULL AND t.owner_user_id = (SELECT app.person()) AND a.currency <> 'THB' AND t.baht_amount > 0
UNION ALL
SELECT t.occurred_on, t.created_at, a1.currency, -e1.amount, a2.currency, e2.amount
FROM app.transactions t
JOIN app.entries e1 ON e1.transaction_id = t.transaction_id AND e1.line_no = 1 JOIN app.accounts a1 ON a1.account_id = e1.account_id
JOIN app.entries e2 ON e2.transaction_id = t.transaction_id AND e2.line_no = 2 JOIN app.accounts a2 ON a2.account_id = e2.account_id
WHERE t.voided_at IS NULL AND t.owner_user_id = (SELECT app.person()) AND a1.currency <> a2.currency;

ALTER TABLE app.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.entries ENABLE ROW LEVEL SECURITY;
-- Who entered a transaction sees all of it. Who receives a transfer sees that it is there and the line in their own
-- account; the other line, with the account and the amount it came from, stays hidden.
CREATE POLICY read_own ON app.transactions FOR SELECT TO "${api_role}" USING (owner_user_id = (SELECT app.person()) OR counterparty_user_id = (SELECT app.person()));
CREATE POLICY add_own ON app.transactions FOR INSERT TO "${api_role}" WITH CHECK (owner_user_id = (SELECT app.writer()));
CREATE POLICY change_own ON app.transactions FOR UPDATE TO "${api_role}" USING (owner_user_id = (SELECT app.writer()));
CREATE POLICY read_own ON app.entries FOR SELECT TO "${api_role}" USING (owner_user_id = (SELECT app.person()) OR transaction_owner_user_id = (SELECT app.person()));
CREATE POLICY add_own ON app.entries FOR INSERT TO "${api_role}" WITH CHECK (transaction_owner_user_id = (SELECT app.writer()));
CREATE POLICY change_own ON app.entries FOR UPDATE TO "${api_role}" USING (transaction_owner_user_id = (SELECT app.writer()));
-- In a view too, a sent transfer names the account it went to. The row policy of the entries decides which those are.
CREATE POLICY read_sent_to ON app.accounts FOR SELECT TO "${api_role}" USING (EXISTS (SELECT 1 FROM app.entries e WHERE e.account_id = accounts.account_id));

GRANT EXECUTE ON FUNCTION app.hold_accounts(uuid[]) TO "${api_role}";
-- The API never deletes, and the version and the times of a new transaction are not its to choose.
GRANT SELECT ON app.transactions, app.entries, app.account_balances, app.rate_pairs TO "${api_role}";
GRANT INSERT (transaction_id, owner_user_id, counterparty_user_id, kind, occurred_on, category_id, original_currency, original_amount, baht_amount, is_estimate, note, created_by, updated_by),
  UPDATE (occurred_on, category_id, original_currency, original_amount, baht_amount, is_estimate, note, voided_at, version, updated_by) ON app.transactions TO "${api_role}";
GRANT INSERT, UPDATE (account_id, amount) ON app.entries TO "${api_role}";
