-- A small round picture for each account, kept with it as the address of an image: what an <img> takes as it is. It has the
-- rights, the row policies, the versions and the history of the rest of the account. That the image is what it says it is,
-- and square, is checked by the API.
DO $$
BEGIN
  IF current_user <> '${owner_role}' THEN
    RAISE EXCEPTION 'Run this migration as the owner role';
  END IF;
END $$;
-- As in V3 to V7: after five seconds the whole migration is given up, and can be run again.
SET LOCAL lock_timeout = '5s';

-- Empty for none: then the app draws one for the type of account.
ALTER TABLE app.accounts ADD COLUMN logo text NOT NULL DEFAULT ''
  CONSTRAINT accounts_logo_check CHECK (logo = '' OR (char_length(logo) <= 16384 AND logo ~ '^data:image/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$'));
