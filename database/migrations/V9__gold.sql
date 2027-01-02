-- Accounts that hold gold, in thousandths of a baht weight (96.5%). Buying and selling it are transfers with an account in baht.
DO $$
BEGIN
  IF current_user <> '${owner_role}' THEN
    RAISE EXCEPTION 'Run this migration as the owner role';
  END IF;
END $$;
-- As in V3 to V8: after five seconds the whole migration is given up, and can be run again.
SET LOCAL lock_timeout = '5s';

-- One more unit beside the currencies. Nothing but gold is in it, and gold is in nothing else. The currency of an account never
-- changes, so neither does whether it holds gold.
INSERT INTO app.currencies (code, exponent, name_en, name_th, sort_order) VALUES ('GLD', 3, 'Gold', 'ทองคำ', 1000);
ALTER TABLE app.accounts DROP CONSTRAINT accounts_account_type_check,
  ADD CONSTRAINT accounts_account_type_check CHECK (account_type IN ('cash', 'bank', 'card', 'loan', 'other', 'gold')),
  ADD CONSTRAINT accounts_gold_check CHECK ((account_type = 'gold') = (currency = 'GLD'));
ALTER TABLE app.users ADD CONSTRAINT users_gold_check CHECK (default_currency <> 'GLD');

-- What one baht of gold cost, in satang, as it was typed. What was paid or received in all is the line in baht, and that counts.
ALTER TABLE app.transactions ADD COLUMN gold_price bigint
    CONSTRAINT transactions_gold_price_check CHECK (gold_price IS NULL OR (kind = 'transfer' AND gold_price BETWEEN 1 AND 999999999999)),
  ADD CONSTRAINT transactions_gold_currency CHECK (original_currency <> 'GLD'),
  -- The opening of a gold account says what was paid for it. Of any other that is refused below.
  DROP CONSTRAINT transactions_shape,
  ADD CONSTRAINT transactions_shape CHECK (num_nonnulls(category_id, original_currency, original_amount, baht_amount)
    = CASE WHEN kind IN ('expense', 'refund', 'income') THEN 4 WHEN kind = 'opening' AND baht_amount IS NOT NULL THEN 1 ELSE 0 END);
GRANT INSERT (gold_price), UPDATE (gold_price) ON app.transactions TO "${api_role}";

-- The price of one baht of gold on a day is a rate like any other. `baht_amount` is what the shops pay for a bar, and what gold is
-- valued with; `selling_amount` is what they ask for one. A price that a person typed has only the first.
ALTER TABLE app.fx_rates ADD COLUMN selling_amount bigint,
  ADD CONSTRAINT fx_rates_gold_check CHECK (CASE WHEN currency = 'GLD'
    THEN currency_amount = 1000 AND (selling_amount IS NULL OR (selling_amount BETWEEN baht_amount AND 999999999900 AND selling_amount % 100 = 0))
    ELSE selling_amount IS NULL END),
  DROP CONSTRAINT fx_rates_source_check,
  ADD CONSTRAINT fx_rates_source_check CHECK (source = CASE WHEN currency = 'GLD' THEN 'gta' ELSE 'bot' END);
GRANT INSERT (selling_amount), UPDATE (selling_amount) ON app.fx_rates TO "${api_role}";

-- As in V2, with the rules for gold: it comes as the opening of its account, or from or to an account in baht of the same person.
-- And nobody has less than none of it at the end of any day, whatever was added, changed, deleted or brought back.
CREATE OR REPLACE FUNCTION app.check_transaction() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  parent app.transactions;
  line_numbers smallint[];
  line_accounts uuid[];
  line_currencies text[];
  line_amounts bigint[];
  line_owners uuid[];
  gold_accounts uuid[];
  held uuid;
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
    WHEN 'GLD' = ANY (line_currencies) AND NOT CASE parent.kind
      WHEN 'opening' THEN line_amounts[1] > 0
      WHEN 'transfer' THEN 'THB' = ANY (line_currencies) AND parent.counterparty_user_id IS NULL AND NOT parent.is_estimate
      ELSE false END THEN 'transactions_gold'
    WHEN parent.kind = 'opening' AND (parent.baht_amount IS NOT NULL) <> (line_currencies[1] = 'GLD') THEN 'transactions_baht_amount'
    WHEN (parent.gold_price IS NOT NULL) <> (parent.kind = 'transfer' AND 'GLD' = ANY (line_currencies)) THEN 'transactions_gold_price'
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
  IF broken IS NULL THEN
    -- The account that the entry was in before counts too: it can have been needed there.
    SELECT array_agg(account_id ORDER BY account_id) INTO gold_accounts FROM app.accounts WHERE currency = 'GLD'
      AND account_id = ANY (CASE WHEN TG_TABLE_NAME = 'entries' AND TG_OP = 'UPDATE' THEN line_accounts || ((to_jsonb(OLD) ->> 'account_id')::uuid) ELSE line_accounts END);
    IF gold_accounts IS NOT NULL THEN
      -- Two sales at once: as with two openings.
      IF current_setting('transaction_isolation') <> 'read committed' THEN
        RAISE EXCEPTION 'Gold needs the read committed isolation level' USING ERRCODE = 'object_not_in_prerequisite_state';
      END IF;
      FOREACH held IN ARRAY gold_accounts LOOP
        PERFORM pg_advisory_xact_lock(hashtextextended(held::text, 0));
      END LOOP;
      -- By whole days, so what was bought on a day can be sold on it.
      IF EXISTS (SELECT 1 FROM (
        SELECT sum(sum(e.amount)) OVER (PARTITION BY e.account_id ORDER BY t.occurred_on) AS weight
        FROM app.entries e JOIN app.transactions t ON t.transaction_id = e.transaction_id
        WHERE e.account_id = ANY (gold_accounts) AND t.voided_at IS NULL GROUP BY e.account_id, t.occurred_on) days WHERE weight < 0) THEN
        broken := 'transactions_gold_weight';
      END IF;
    END IF;
  END IF;
  IF broken IS NOT NULL THEN
    RAISE EXCEPTION 'The transaction breaks the rule %', broken USING ERRCODE = 'check_violation', CONSTRAINT = broken, SCHEMA = 'app', TABLE = 'transactions';
  END IF;
  RETURN NULL;
END $$;

-- Nobody is paid in gold. Once work is paid its income says so; this is for the account where it is expected.
ALTER TABLE app.work_entries ADD CONSTRAINT work_entries_gold_currency CHECK (original_currency <> 'GLD');
CREATE FUNCTION app.refuse_gold() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM app.accounts WHERE account_id = NEW.account_id AND currency = 'GLD') THEN
    RAISE EXCEPTION 'The work entry breaks the rule work_entries_gold' USING ERRCODE = 'check_violation', CONSTRAINT = 'work_entries_gold', SCHEMA = 'app', TABLE = 'work_entries';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER refuse_gold BEFORE INSERT OR UPDATE OF account_id ON app.work_entries FOR EACH ROW EXECUTE FUNCTION app.refuse_gold();
