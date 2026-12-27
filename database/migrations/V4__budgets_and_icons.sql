-- What a person wants to spend in a category each month, and an icon for each category.
DO $$
BEGIN
  IF current_user <> '${owner_role}' THEN
    RAISE EXCEPTION 'Run this migration as the owner role';
  END IF;
END $$;
-- The new column waits for whoever is reading the categories, and everyone who comes later waits too. After five seconds
-- the whole migration is given up instead, and can be run again.
SET LOCAL lock_timeout = '5s';

-- A budget is one person's. It holds from its month until the next row of that category, so a later one is never touched by
-- an earlier one. Without an amount there is no budget from that month on. The amount is whole baht, counted in satang.
CREATE TABLE app.budgets (
  budget_id uuid CONSTRAINT budgets_pkey PRIMARY KEY,
  owner_user_id uuid NOT NULL CONSTRAINT budgets_owner_fkey REFERENCES app.users,
  category_id uuid NOT NULL,
  category_kind text NOT NULL GENERATED ALWAYS AS ('expense') STORED,
  starts_on date NOT NULL CONSTRAINT budgets_starts_on_check CHECK (starts_on >= '2000-01-01' AND EXTRACT(day FROM starts_on) = 1),
  amount bigint CONSTRAINT budgets_amount_check CHECK (amount BETWEEN 100 AND 999999999900 AND amount % 100 = 0),
  version int NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- With the kind in the key, there is no budget for an income category.
  CONSTRAINT budgets_category_fkey FOREIGN KEY (category_id, category_kind) REFERENCES app.categories (category_id, kind),
  -- It also finds the one that holds in a month.
  CONSTRAINT budgets_month_key UNIQUE (owner_user_id, category_id, starts_on)
);
CREATE TRIGGER guard_update BEFORE UPDATE ON app.budgets FOR EACH ROW EXECUTE FUNCTION app.guard_update('budget_id', 'owner_user_id', 'category_id', 'starts_on', 'created_at');
CREATE TRIGGER write_audit AFTER INSERT OR UPDATE ON app.budgets FOR EACH ROW EXECUTE FUNCTION app.write_audit('budget_id');

-- A super user who is viewing someone sees that person's budgets. Nobody sets one for somebody else.
ALTER TABLE app.budgets ENABLE ROW LEVEL SECURITY;
CREATE POLICY read_own ON app.budgets FOR SELECT TO "${api_role}" USING (owner_user_id = (SELECT app.person()));
CREATE POLICY add_own ON app.budgets FOR INSERT TO "${api_role}" WITH CHECK (owner_user_id = (SELECT app.writer()));
CREATE POLICY change_own ON app.budgets FOR UPDATE TO "${api_role}" USING (owner_user_id = (SELECT app.writer()));
GRANT SELECT, INSERT (budget_id, owner_user_id, category_id, starts_on, amount), UPDATE (amount, version) ON app.budgets TO "${api_role}";

-- The name of a drawing that the app has. Empty means that none was chosen. The API knows which names there are, so that a
-- new one needs no migration. The rights and policies on the table cover the column.
ALTER TABLE app.categories ADD COLUMN icon text NOT NULL DEFAULT '' CONSTRAINT categories_icon_check CHECK (icon ~ '^([a-z][a-z0-9-]{0,31})?$');
-- A starting category that still has both its first names gets its icon, whatever else happened to it. One that was renamed
-- may mean something else by now, so people choose an icon for it themselves.
UPDATE app.categories c SET icon = first.icon, version = c.version + 1
FROM (VALUES
  ('expense', 10, 'Food & dining', 'อาหารและเครื่องดื่ม', 'meal'),
  ('expense', 20, 'Groceries', 'ของสดและของใช้ในบ้าน', 'groceries'),
  ('expense', 30, 'Transport', 'การเดินทาง', 'transport'),
  ('expense', 40, 'Housing', 'ที่อยู่อาศัย', 'home'),
  ('expense', 50, 'Utilities', 'ค่าน้ำค่าไฟ', 'utilities'),
  ('expense', 60, 'Phone & internet', 'โทรศัพท์และอินเทอร์เน็ต', 'phone'),
  ('expense', 70, 'Health', 'สุขภาพ', 'health'),
  ('expense', 80, 'Shopping', 'ช้อปปิ้ง', 'shopping'),
  ('expense', 90, 'Entertainment', 'บันเทิง', 'entertainment'),
  ('expense', 100, 'Travel', 'ท่องเที่ยว', 'travel'),
  ('expense', 110, 'Insurance', 'ประกัน', 'insurance'),
  ('expense', 120, 'Family', 'ครอบครัว', 'family'),
  ('expense', 130, 'Fees & taxes', 'ค่าธรรมเนียมและภาษี', 'fees'),
  ('expense', 9000, 'Other', 'อื่น ๆ', 'other'),
  ('income', 10, 'Salary', 'เงินเดือน', 'salary'),
  ('income', 20, 'Business', 'ธุรกิจ', 'business'),
  ('income', 30, 'Interest & dividends', 'ดอกเบี้ยและเงินปันผล', 'interest'),
  ('income', 40, 'Gifts', 'ของขวัญ', 'gift'),
  ('income', 9000, 'Other income', 'รายได้อื่น', 'money')
) AS first (kind, sort_order, name_en, name_th, icon)
WHERE c.created_by IS NULL AND (c.kind, c.sort_order, c.name_en, c.name_th) = (first.kind, first.sort_order, first.name_en, first.name_th);
