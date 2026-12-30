# Infrastructure and DEV releases

**DEV was created on 26 December 2026** with the owner's go-ahead ([change note](../Change%20Logs/CHANGE_NOTES_DEV_ONLINE_VERSION_2026-12-26.md)). Publishing or changing anything below needs the owner's go-ahead for that step. The same files take PROD later, but PROD is not prepared.

| Root | State prefix | Owns |
| --- | --- | --- |
| `shared/` | `shared` | State bucket, API image repository, image builder (login, source bucket, 3 rights), role that reads sign-in status: 8 resources |
| `app/` | `dev` (later `prod`) | Web app, Hosting site, address, API login (3 rights), database login, API service, timer that keeps the API running: 10 resources |
| `dns/` | `dns` | The two records of `dev-wallet.mw-credit.com` in the zone `mw-credit.com`; nothing else of the zone |

The database is made by [`scripts/live-database.sh`](../scripts/live-database.sh), because Terraform would create it open to every login of the shared server. No secret is needed: the API signs in to the database with its own Google identity. No bucket for files: version one stores none.

Whoever can act as `codex-cloud` can open this database: that login runs its migrations. `codex-cloud-read` cannot.

The sign-in window opens on `clever-oasis-508610-n7.firebaseapp.com`. Should the app ever use the helper pages on its own address (`/__/auth/`), they need no rule of ours: Firebase Hosting answers [reserved `/__/` addresses before any rewrite](https://firebase.google.com/docs/hosting/full-config#hosting_priority_order).

From B7 the API makes one outgoing call: `https://api.frankfurter.dev/v2/providers/bot/rates` (reference rates of the Bank of Thailand), with only a currency and a day, no key and no identifying header. The service allows outgoing internet traffic already, so no Terraform change is needed; if outgoing traffic is ever restricted, this host must be allowed. A failure only means the rate stays typed by hand.

From B10 a second page of the same service can be read for one person (cash position, with the same token and limits), only when `loan_cash_person` (a wallet user id) is also set in `app/dev.tfvars`; it is off by default, accepted only in `dev` and only together with `loan_read_origin`, and switched on for DEV since B10. Remove it from `dev.tfvars` and apply to switch it off; `loan-cash-person.tftest.hcl` in `app/` is run by `terraform test`. From B8 the API can make a second outgoing call, only in DEV and only when `loan_read_origin` is set in `app/dev.tfvars`: one GET to the loan app's DEV command service (`mw-credit-app-command-dev`; the reading service does not have the partner list), with the signed-in person's own token, to read that person's unsettled loan profit (owner decision, 28 December 2026; see [AGENTS.md](../AGENTS.md)). It is off by default. The variable accepts only that one DEV address and only with `environment = "dev"`; the API refuses to start with any other value, and in `prod` with any value. No IAM change is needed, because the call goes with the person's token, not the service's. To switch it off, remove `loan_read_origin` from `dev.tfvars` and apply: the plan changes the API service only. `terraform test` in `app/` (file `loan-read-origin.tftest.hcl`, invented providers, no credentials) checks that the setting is passed on only when set and that other values are refused.

Shared parts stay in MW-Credit-App and are changed there: the server, the DNS zone with every other record, and the sign-in settings. The sign-in has one list of addresses for both apps, so it can only have one owner. No step here restarts the server.

## First set-up, in order

Run from a cloud session signed in as `codex-cloud`, with both repositories attached and this one at the tested commit. Keep `TF_DATA_DIR`, plans and local state outside every repository, review each plan, and apply only the saved plan.

```bash
export GOOGLE_OAUTH_ACCESS_TOKEN=$(gcloud auth print-access-token)   # lasts one hour
```

1. **Shared root.** Copy `shared/` to a private directory, add an `override.tf` with `terraform { backend "local" {} }`, then plan (8 to add) and apply. Copy the resulting `terraform.tfstate` back in through `terraform init -migrate-state` with the override removed. A new plan must show no changes.
2. **App root without the API.** In `app/`: `terraform init -backend-config=prefix=dev`, then plan with `-var-file=dev.tfvars` (8 to add) and apply.
3. **Database.** Open the Credit App's tunnel (`scripts/database/cloud-db-tunnel.sh` there). Give the `postgres` password from its Secret Manager entry in `DB_ADMIN_PASSWORD`, and `gcloud sql generate-login-token` in `DB_MIGRATOR_PASSWORD`, without printing them. Then, with `scripts/live-database.sh personal_financials_dev`: `bootstrap`; `migrate <commit> 0 2`; `people <private file>`; `check`. The two sign-in addresses are in the Credit App's PROD capability policy; its DEV policy holds a test account in place of the second person.
4. **API.** Build the image and deploy it as in the next section (1 to add).
5. **DNS** (`dns/`, moved here on 30 December 2026; the key to the zone is the Credit App's secret `mw-credit-app-dev-cloudflare-dns-token`, given to one command as `CLOUDFLARE_API_TOKEN` and never printed or stored): a CNAME `dev-wallet.mw-credit.com` to `mw-personal-financials-dev-737787224638.web.app`, `proxied = false`, plus the certificate's TXT record `_acme-challenge.dev-wallet`. Its value is in `cert[0].verification[0].dns` of `terraform state show google_firebase_hosting_custom_domain.web`, a minute after the domain is made and refreshed; `dns_records` names the CNAME only.
6. **Sign-in** (MW-Credit-App, `infrastructure/dev/auth-read.tf`): add `dev-wallet.mw-credit.com` and `mw-personal-financials-dev-737787224638.web.app` to the fixed list in `authorized_domains`. Plan with `-target=google_identity_platform_config.dev`. **The plan must show exactly these two additions.** `additional_authorized_domains` has to be given its present two values, or the loan app's PROD addresses are removed and nobody can sign in there.
7. **Web.** Build and publish as below, then the smoke checks.

## A DEV release

Everything runs from the session; no GitHub federation or stored key is needed.

```bash
COMMIT=$(git rev-parse HEAD)      # clean checkout, pushed, CI green
IMAGE=asia-southeast1-docker.pkg.dev/clever-oasis-508610-n7/mw-personal-financials/api
```

1. **Migrations, if any:** `scripts/live-database.sh personal_financials_dev migrate $COMMIT <from> <to>`. Migrations only add, so the running API keeps working.
2. **Image:** submit a clean copy, then read its digest. The build gives it a `keep-` tag, so the clean-up never removes it.
   ```bash
   DIR=$(mktemp -d) && git archive $COMMIT | tar -x -C "$DIR"
   gcloud builds submit "$DIR" --config="$DIR/cloudbuild.yaml" --substitutions=_COMMIT=$COMMIT --region=asia-southeast1 \
     --gcs-source-staging-dir=gs://mw-personal-financials-builds-737787224638/source
   gcloud artifacts docker images describe $IMAGE:$COMMIT --format='value(image_summary.digest)'
   ```
3. **API:** put `api_image = "<IMAGE>@<digest>"` in `app/dev.tfvars`; the plan must change the service only. Commit the pin.
4. **Web:** export the five values of `terraform output -json web_build_settings`, then `npm run build`, `node scripts/publish-hosting.mjs check`, `node scripts/publish-hosting.mjs publish`. Note the `replaced` version it prints. `check` refuses a build that is not DEV, lacks the DEV (violet) icons, names another API or holds the test sign-in.
5. **Smoke checks:**
   - API `/health` gives 200 with the commit; `/api/session` without a sign-in gives 401; a request with another `Origin` gives 403.
   - `https://dev-wallet.mw-credit.com/build-version.json` shows the new build with `cache-control: no-store`; files under `/assets/` are `immutable`; the Content-Security-Policy names the DEV API.
   - The page title is "MW Wallet DEV" with the violet icon.
   - A person signs in with Google, adds a synthetic account and transaction, and sees them again after a reload.
   - **The same sign-in on a real iPhone, in Safari and from the Home Screen.** No automated test covers it.

**Going back.** Web: `node scripts/publish-hosting.mjs rollback <replaced version>`. API: put the earlier digest back in `dev.tfvars` and apply. A migration stays; a defect in it gets a new migration. Before going back from B5 to an earlier website, say so to both people: expenses waiting on their devices stay there but are not sent until B5 or later is back.

## Undoing DEV completely

1. Remove the two sign-in addresses (MW-Credit-App) and destroy `dns/`.
2. In `app/`: set `deletion_protection = false` and apply, then `terraform destroy`. This also ends the API's connections to the database.
3. As `postgres`, connected to the `postgres` database through the tunnel. The first line is needed because `bootstrap` takes the owner's rights away from the administrator.
   ```sql
   GRANT pf_dev_owner TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
   DROP DATABASE personal_financials_dev;
   DROP ROLE pf_dev_api;
   DROP ROLE pf_dev_owner;
   ```
4. Delete the database login: `gcloud sql users delete mw-pf-api-dev@clever-oasis-508610-n7.iam --instance=mw-credit-pg-20261017`.
5. In `shared/`, the state bucket refuses to be destroyed and goes last, by hand. A deleted Hosting site name cannot be used again.

If `bootstrap` stops at its last check, it names the role that has too much. A new or empty database then stays shut; take that right away, with the first line above if needed, and run `bootstrap` again.

## Checks

`terraform fmt -check -recursive infrastructure`, then `terraform init -backend=false` and `terraform validate` in each root. `scripts/db-test.sh scripts/live-database.test.sh` proves the database script and step 3 of the undo on a throwaway server; CI runs it too.
