-- Exchange rates that people write down, what each account is worth in baht, and which of a person's own exchanges were real.
-- A rate only suggests the next amount and values a balance: no transaction refers to one, so changing it changes none.
DO $$
BEGIN
  IF current_user <> '${owner_role}' THEN
    RAISE EXCEPTION 'Run this migration as the owner role';
  END IF;
END $$;
-- Replacing a view waits for whoever is reading it, and everyone who comes later waits too. After five seconds the whole
-- migration is given up instead, and can be run again.
SET LOCAL lock_timeout = '5s';

-- One rate is two amounts of the same value, each in its currency's smallest unit: 1,000 JPY = 235 THB is 1000 and 23500.
-- The baht side is whole baht, as it is shown. A rate is shared, holds only what was typed as a rate, and never comes from
-- what a person entered elsewhere.
CREATE TABLE app.fx_rates (
  rate_id uuid CONSTRAINT fx_rates_pkey PRIMARY KEY,
  currency char(3) NOT NULL CONSTRAINT fx_rates_currency_fkey REFERENCES app.currencies CONSTRAINT fx_rates_currency_check CHECK (currency <> 'THB'),
  rate_on date NOT NULL CONSTRAINT fx_rates_rate_on_check CHECK (rate_on >= '2000-01-01'),
  currency_amount bigint NOT NULL CHECK (currency_amount BETWEEN 1 AND 999999999999),
  baht_amount bigint NOT NULL CONSTRAINT fx_rates_baht_amount_check CHECK (baht_amount BETWEEN 100 AND 999999999900 AND baht_amount % 100 = 0),
  removed_at timestamptz,
  version int NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL REFERENCES app.users,
  updated_by uuid NOT NULL REFERENCES app.users
);
-- One rate for a currency and a day. It also finds the latest one, read backwards.
CREATE UNIQUE INDEX fx_rates_live_key ON app.fx_rates (currency, rate_on) WHERE removed_at IS NULL;

-- A correction changes the amounts. A wrong currency or date is removed and added again.
CREATE TRIGGER guard_update BEFORE UPDATE ON app.fx_rates FOR EACH ROW EXECUTE FUNCTION app.guard_update('rate_id', 'currency', 'rate_on', 'created_at', 'created_by');
CREATE TRIGGER write_audit AFTER INSERT OR UPDATE ON app.fx_rates FOR EACH ROW EXECUTE FUNCTION app.write_audit('rate_id');

-- What each of the person's accounts holds, and its value in baht at the latest rate, with the day of that rate. There is
-- no value without a rate, nor for one too large to be exact in the app.
CREATE VIEW app.account_values WITH (security_invoker = true) AS
SELECT a.account_id, held.balance, CASE WHEN abs(worth.baht) <= 9007199254740991 THEN worth.baht::bigint END AS baht_value, latest.rate_on
FROM app.accounts a LEFT JOIN app.account_balances b ON b.account_id = a.account_id
CROSS JOIN LATERAL (SELECT coalesce(b.balance, 0) AS balance) held
LEFT JOIN LATERAL (SELECT r.rate_on, r.currency_amount, r.baht_amount FROM app.fx_rates r
  WHERE r.currency = a.currency AND r.removed_at IS NULL ORDER BY r.rate_on DESC LIMIT 1) latest ON true
-- The whole sum comes before the rounding, which takes a half away from zero, whether the balance is held or owed.
CROSS JOIN LATERAL (SELECT CASE WHEN a.currency = 'THB' THEN held.balance::numeric ELSE round(held.balance::numeric * latest.baht_amount / latest.currency_amount) END AS baht) worth
WHERE a.owner_user_id = (SELECT app.person());

-- The same view as in V2, with one more column at the end: whether money really changed hands at this proportion. An
-- estimate did not, and nor did the baht value of an amount charged in another currency.
CREATE OR REPLACE VIEW app.rate_pairs (occurred_on, created_at, from_currency, from_amount, to_currency, to_amount, is_real) WITH (security_invoker = true) AS
SELECT t.occurred_on, t.created_at, t.original_currency, t.original_amount, a.currency, abs(e.amount), NOT t.is_estimate
FROM app.transactions t JOIN app.entries e ON e.transaction_id = t.transaction_id JOIN app.accounts a ON a.account_id = e.account_id
WHERE t.voided_at IS NULL AND t.owner_user_id = (SELECT app.person()) AND t.original_currency <> a.currency
UNION ALL
SELECT t.occurred_on, t.created_at, a.currency, abs(e.amount), 'THB'::char(3), t.baht_amount, false
FROM app.transactions t JOIN app.entries e ON e.transaction_id = t.transaction_id JOIN app.accounts a ON a.account_id = e.account_id
WHERE t.voided_at IS NULL AND t.owner_user_id = (SELECT app.person()) AND a.currency <> 'THB' AND t.baht_amount > 0
UNION ALL
SELECT t.occurred_on, t.created_at, a1.currency, -e1.amount, a2.currency, e2.amount, NOT t.is_estimate
FROM app.transactions t
JOIN app.entries e1 ON e1.transaction_id = t.transaction_id AND e1.line_no = 1 JOIN app.accounts a1 ON a1.account_id = e1.account_id
JOIN app.entries e2 ON e2.transaction_id = t.transaction_id AND e2.line_no = 2 JOIN app.accounts a2 ON a2.account_id = e2.account_id
WHERE t.voided_at IS NULL AND t.owner_user_id = (SELECT app.person()) AND a1.currency <> a2.currency;

ALTER TABLE app.fx_rates ENABLE ROW LEVEL SECURITY;
-- Both people keep the rates. A super user who is viewing someone reads them and changes nothing.
CREATE POLICY read_all ON app.fx_rates FOR SELECT TO "${api_role}" USING ((SELECT app.person()) IS NOT NULL);
CREATE POLICY add_all ON app.fx_rates FOR INSERT TO "${api_role}" WITH CHECK ((SELECT app.writer()) IS NOT NULL);
CREATE POLICY change_all ON app.fx_rates FOR UPDATE TO "${api_role}" USING ((SELECT app.writer()) IS NOT NULL);

-- The API never deletes, and the version and the times of a new rate are not its to choose.
GRANT SELECT ON app.fx_rates, app.account_values TO "${api_role}";
GRANT INSERT (rate_id, currency, rate_on, currency_amount, baht_amount, created_by, updated_by),
  UPDATE (currency_amount, baht_amount, removed_at, version, updated_by) ON app.fx_rates TO "${api_role}";
