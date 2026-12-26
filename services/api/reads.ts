import type {Pool} from '../lib/database.ts';
import type {User} from './people.ts';

export const ACCOUNT_COLUMNS = 'account_id AS "accountId", name, account_type AS "accountType", owner_user_id AS "ownerUserId", currency, archived_at AS "archivedAt", version, created_at AS "createdAt", updated_at AS "updatedAt"';
export const CATEGORY_COLUMNS = 'category_id AS "categoryId", kind, name_en AS "nameEn", name_th AS "nameTh", sort_order AS "sortOrder", archived_at AS "archivedAt", version, created_at AS "createdAt", updated_at AS "updatedAt"';

export async function readSession(pool: Pool, user: User) {
  const people = await pool.query('SELECT user_id AS "userId", display_name AS "displayName" FROM app.users ORDER BY display_name, user_id');
  const currencies = await pool.query('SELECT code, exponent, name_en AS "nameEn", name_th AS "nameTh" FROM app.currencies ORDER BY sort_order');
  return {user, people: people.rows, currencies: currencies.rows};
}
/** Archived rows are included; the app filters them. */
export const readAccounts = async (pool: Pool) => ({accounts: (await pool.query(`SELECT ${ACCOUNT_COLUMNS} FROM app.accounts ORDER BY lower(name), account_id`)).rows});
export const readCategories = async (pool: Pool, {language}: User) => {
  const names = language === 'th' ? 'name_th, name_en' : 'name_en, name_th';
  return {categories: (await pool.query(`SELECT ${CATEGORY_COLUMNS} FROM app.categories ORDER BY kind, sort_order, lower(coalesce(${names})), category_id`)).rows};
};
