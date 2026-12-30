-- Where a rate comes from: the Bank of Thailand, or a person who typed it.
DO $$
BEGIN
  IF current_user <> '${owner_role}' THEN
    RAISE EXCEPTION 'Run this migration as the owner role';
  END IF;
END $$;
-- The new column waits for whoever is using the table, and everyone who comes later waits too. After five seconds the
-- whole migration is given up instead, and can be run again.
SET LOCAL lock_timeout = '5s';

-- 'bot' is the Bank of Thailand. Nothing means that a person typed it, as every rate so far.
ALTER TABLE app.fx_rates ADD COLUMN source text CONSTRAINT fx_rates_source_check CHECK (source = 'bot');
GRANT INSERT (source), UPDATE (source) ON app.fx_rates TO "${api_role}";
