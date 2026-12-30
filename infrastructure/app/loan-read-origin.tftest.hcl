# terraform test: invented providers, no credentials and no contact with Google.
mock_provider "google" {
  override_during = plan
  mock_resource "google_service_account" {
    defaults = {
      email  = "mw-pf-api-dev@example.iam.gserviceaccount.com"
      member = "serviceAccount:mw-pf-api-dev@example.iam.gserviceaccount.com"
    }
  }
}
mock_provider "google-beta" {}

variables {
  environment = "dev"
  api_image   = "asia-southeast1-docker.pkg.dev/clever-oasis-508610-n7/mw-personal-financials/api@sha256:0000000000000000000000000000000000000000000000000000000000000000"
}

run "off_unless_given" {
  command = plan
  assert {
    condition     = toset(google_cloud_run_v2_service.api[0].template[0].containers[0].env[*].name) == toset(["APP_ENV", "DB_INSTANCE", "DB_NAME", "DB_USER", "FIREBASE_PROJECT_ID", "WEB_ORIGINS"])
    error_message = "Without the setting the API must have exactly its six earlier settings."
  }
}

run "dev_address_reaches_the_api" {
  command = plan
  variables { loan_read_origin = "https://mw-credit-app-command-dev-pvrgvyg3oq-as.a.run.app" }
  assert {
    condition     = length(google_cloud_run_v2_service.api[0].template[0].containers[0].env) == 7 && one([for env in google_cloud_run_v2_service.api[0].template[0].containers[0].env : env.value if env.name == "LOAN_READ_ORIGIN"]) == var.loan_read_origin
    error_message = "The API must get LOAN_READ_ORIGIN as given."
  }
}

run "prod_refuses_the_dev_address" {
  command = plan
  variables {
    environment      = "prod"
    loan_read_origin = "https://mw-credit-app-command-dev-pvrgvyg3oq-as.a.run.app"
  }
  expect_failures = [var.loan_read_origin]
}

run "dev_refuses_the_prod_address" {
  command = plan
  variables { loan_read_origin = "https://mw-credit-app-command-prod-pvrgvyg3oq-as.a.run.app" }
  expect_failures = [var.loan_read_origin]
}

# It does not have the partner list.
run "the_reading_service_is_refused" {
  command = plan
  variables { loan_read_origin = "https://mw-credit-app-read-dev-pvrgvyg3oq-as.a.run.app" }
  expect_failures = [var.loan_read_origin]
}

run "a_longer_address_is_refused" {
  command = plan
  variables { loan_read_origin = "https://mw-credit-app-command-dev-pvrgvyg3oq-as.a.run.app/" }
  expect_failures = [var.loan_read_origin]
}

run "an_empty_address_is_refused" {
  command = plan
  variables { loan_read_origin = "" }
  expect_failures = [var.loan_read_origin]
}

run "prod_address_reaches_the_api_in_prod" {
  command = plan
  variables {
    environment      = "prod"
    loan_read_origin = "https://mw-credit-app-command-prod-pvrgvyg3oq-as.a.run.app"
  }
  assert {
    condition     = one([for env in google_cloud_run_v2_service.api[0].template[0].containers[0].env : env.value if env.name == "LOAN_READ_ORIGIN"]) == var.loan_read_origin && one([for env in google_cloud_run_v2_service.api[0].template[0].containers[0].env : env.value if env.name == "DB_NAME"]) == "personal_financials_prod"
    error_message = "The PROD API must get LOAN_READ_ORIGIN as given, and its own database."
  }
}

run "prod_without_it_is_fine" {
  command = plan
  variables { environment = "prod" }
}
