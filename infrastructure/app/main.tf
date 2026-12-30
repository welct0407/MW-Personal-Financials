# One environment of MW Wallet. State prefix and values are chosen per environment (see ../README.md).
# The database itself is made by scripts/live-database.sh, because Terraform cannot create it closed to other logins.
terraform {
  required_version = "= 1.16.5"
  required_providers {
    google      = { source = "hashicorp/google", version = "= 8.6.0" }
    google-beta = { source = "hashicorp/google-beta", version = "= 8.6.0" }
  }
  backend "gcs" { bucket = "mw-personal-financials-tfstate-737787224638" }
}

variable "environment" {
  type = string
  validation {
    condition     = contains(["dev", "prod"], var.environment)
    error_message = "Use dev or prod."
  }
}

variable "api_image" {
  description = "The tested API image by digest. Without one no API service is created, so the database can be prepared first."
  type        = string
  default     = null
  validation {
    condition     = var.api_image == null ? true : can(regex("^asia-southeast1-docker[.]pkg[.]dev/clever-oasis-508610-n7/mw-personal-financials/api@sha256:[a-f0-9]{64}$", var.api_image))
    error_message = "Use an image of this app by its sha256 digest."
  }
}

variable "loan_read_origin" {
  description = "Address of the loan app's command service, which has its partner list, for a person's own loan profit in net worth. Null switches that off."
  type        = string
  default     = null
  validation {
    condition     = var.loan_read_origin == null ? true : var.loan_read_origin == lookup(local.loan_command_services, var.environment, null)
    error_message = "Only the loan app's command service of the same environment is allowed."
  }
}

variable "loan_cash_person" {
  description = "Wallet user id of the one person whose net worth also counts what the loan business owes them. Null switches that off."
  type        = string
  default     = null
  validation {
    condition     = var.loan_cash_person == null ? true : var.loan_read_origin != null && can(regex("^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$", var.loan_cash_person))
    error_message = "It must be a user id, and only together with loan_read_origin."
  }
}

locals {
  project    = "clever-oasis-508610-n7"
  region     = "asia-southeast1"
  instance   = "mw-credit-pg-20261017" # owned by MW-Credit-App
  labels     = { application = "mw-personal-financials", environment = var.environment }
  app_name   = var.environment == "prod" ? "MW Wallet" : "MW Wallet DEV"
  site_id    = "mw-personal-financials-${var.environment}-737787224638"
  web_host   = var.environment == "prod" ? "wallet.mw-credit.com" : "dev-wallet.mw-credit.com" # owner decisions, 26 December 2026
  web_origin = "https://${local.web_host}"
  # People's sign-in tokens go to these (owner decisions, 28 and 30 December 2026). The API holds the same list.
  loan_command_services = {
    dev  = "https://mw-credit-app-command-dev-pvrgvyg3oq-as.a.run.app"
    prod = "https://mw-credit-app-command-prod-pvrgvyg3oq-as.a.run.app"
  }
}

provider "google" {
  project = local.project
  region  = local.region
}

provider "google-beta" {
  project               = local.project
  region                = local.region
  billing_project       = local.project
  user_project_override = true
}

# Web
resource "google_firebase_web_app" "web" {
  provider     = google-beta
  display_name = local.app_name
}

resource "google_firebase_hosting_site" "web" {
  provider = google-beta
  site_id  = local.site_id
  app_id   = google_firebase_web_app.web.app_id
}

resource "google_firebase_hosting_custom_domain" "web" {
  provider              = google-beta
  site_id               = google_firebase_hosting_site.web.site_id
  custom_domain         = local.web_host
  wait_dns_verification = false
}

# API
resource "google_service_account" "api" {
  account_id   = "mw-pf-api-${var.environment}"
  display_name = "${local.app_name} API"
}

resource "google_project_iam_member" "api_database" {
  for_each = toset(["roles/cloudsql.client", "roles/cloudsql.instanceUser"])
  project  = local.project
  role     = each.value
  member   = google_service_account.api.member
  condition {
    title      = "shared-cloud-sql-only"
    expression = "resource.name == 'projects/${local.project}/instances/${local.instance}' && resource.service == 'sqladmin.googleapis.com'"
  }
}

resource "google_project_iam_member" "api_sign_in" {
  project = local.project
  role    = "projects/${local.project}/roles/mwPersonalFinancialsReadSignIn" # ../shared
  member  = google_service_account.api.member
}

# The login only: scripts/live-database.sh gives it its rights, in this app's database alone.
resource "google_sql_user" "api" {
  instance = local.instance
  name     = trimsuffix(google_service_account.api.email, ".gserviceaccount.com")
  type     = "CLOUD_IAM_SERVICE_ACCOUNT"
  # PostgreSQL refuses to drop a login that still has rights; remove those by hand first.
  deletion_policy = "ABANDON"
}

resource "google_cloud_run_v2_service" "api" {
  count               = var.api_image == null ? 0 : 1
  name                = "mw-pf-api-${var.environment}"
  location            = local.region
  labels              = local.labels
  deletion_protection = true
  ingress             = "INGRESS_TRAFFIC_ALL"
  # Browsers call it directly. The API itself checks the sign-in and the list of people on every request.
  invoker_iam_disabled = true
  template {
    service_account                  = google_service_account.api.email
    timeout                          = "30s"
    max_instance_request_concurrency = 20
    scaling {
      min_instance_count = 0
      max_instance_count = 2
    }
    containers {
      image = var.api_image
      resources {
        limits            = { cpu = "1", memory = "512Mi" }
        cpu_idle          = true
        startup_cpu_boost = true
      }
      dynamic "env" {
        for_each = merge({
          APP_ENV             = var.environment
          WEB_ORIGINS         = "${local.web_origin},https://${local.site_id}.web.app"
          FIREBASE_PROJECT_ID = local.project
          DB_INSTANCE         = "${local.project}:${local.region}:${local.instance}"
          DB_NAME             = "personal_financials_${var.environment}"
          DB_USER             = google_sql_user.api.name
        }, var.loan_read_origin == null ? {} : { LOAN_READ_ORIGIN = var.loan_read_origin }, var.loan_cash_person == null ? {} : { LOAN_CASH_PERSON = var.loan_cash_person })
        content {
          name  = env.key
          value = env.value
        }
      }
      startup_probe {
        http_get { path = "/health" }
        # A new copy listens after about 1.5 s. Requests wait until this has seen it, so it looks often, for a minute.
        period_seconds    = 1
        failure_threshold = 60
      }
    }
  }
  depends_on = [google_project_iam_member.api_database, google_project_iam_member.api_sign_in]
}

# Cloud Run stops a copy that nobody calls for about 15 minutes, and the next launch then waits seconds for a new one.
resource "google_cloud_scheduler_job" "keep_awake" {
  count            = var.api_image == null ? 0 : 1
  name             = "mw-pf-api-${var.environment}-keep-awake"
  description      = "Keeps the ${local.app_name} API running: a call of /health, without data"
  region           = local.region
  schedule         = "*/2 * * * *"
  time_zone        = "Asia/Bangkok"
  attempt_deadline = "30s"
  http_target {
    http_method = "GET"
    uri         = "https://${google_cloud_run_v2_service.api[0].name}-737787224638.${local.region}.run.app/health"
  }
}

data "google_firebase_web_app_config" "web" {
  provider   = google-beta
  web_app_id = google_firebase_web_app.web.app_id
}

# Public values, compiled into the web app. None of them is a secret.
output "web_build_settings" {
  value = {
    VITE_API_ORIGIN           = one([for service in google_cloud_run_v2_service.api : "https://${service.name}-737787224638.${local.region}.run.app"])
    VITE_FIREBASE_API_KEY     = data.google_firebase_web_app_config.web.api_key
    VITE_FIREBASE_APP_ID      = google_firebase_web_app.web.app_id
    VITE_FIREBASE_PROJECT_ID  = local.project
    VITE_FIREBASE_AUTH_DOMAIN = data.google_firebase_web_app_config.web.auth_domain
  }
}

# The records that Google asks for; ../dns has them.
output "dns_records" { value = google_firebase_hosting_custom_domain.web.required_dns_updates }
