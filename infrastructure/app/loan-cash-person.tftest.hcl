# terraform test: invented providers and an invented person, no credentials and no contact with Google.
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
  environment      = "dev"
  api_image        = "asia-southeast1-docker.pkg.dev/clever-oasis-508610-n7/mw-personal-financials/api@sha256:0000000000000000000000000000000000000000000000000000000000000000"
  loan_read_origin = "https://mw-credit-app-command-dev-pvrgvyg3oq-as.a.run.app"
}

run "off_unless_given" {
  command = plan
  assert {
    condition     = !contains(google_cloud_run_v2_service.api[0].template[0].containers[0].env[*].name, "LOAN_CASH_PERSON")
    error_message = "Without the setting the API must not get LOAN_CASH_PERSON."
  }
}

run "the_person_reaches_the_api" {
  command = plan
  variables { loan_cash_person = "3f0e2f2a-5b1c-4d7e-8a9b-0c1d2e3f4a5b" }
  assert {
    condition     = length(google_cloud_run_v2_service.api[0].template[0].containers[0].env) == 8 && one([for env in google_cloud_run_v2_service.api[0].template[0].containers[0].env : env.value if env.name == "LOAN_CASH_PERSON"]) == var.loan_cash_person
    error_message = "The API must get LOAN_CASH_PERSON as given."
  }
}

run "without_the_loan_app_it_is_refused" {
  command = plan
  variables {
    loan_read_origin = null
    loan_cash_person = "3f0e2f2a-5b1c-4d7e-8a9b-0c1d2e3f4a5b"
  }
  expect_failures = [var.loan_cash_person]
}

run "it_works_in_prod_too" {
  command = plan
  variables {
    environment      = "prod"
    loan_read_origin = "https://mw-credit-app-command-prod-pvrgvyg3oq-as.a.run.app"
    loan_cash_person = "3f0e2f2a-5b1c-4d7e-8a9b-0c1d2e3f4a5b"
  }
  assert {
    condition     = one([for env in google_cloud_run_v2_service.api[0].template[0].containers[0].env : env.value if env.name == "LOAN_CASH_PERSON"]) == var.loan_cash_person
    error_message = "The PROD API must get LOAN_CASH_PERSON as given."
  }
}

run "what_is_no_user_id_is_refused" {
  command = plan
  variables { loan_cash_person = "someone@example.test" }
  expect_failures = [var.loan_cash_person]
}

run "an_empty_one_is_refused" {
  command = plan
  variables { loan_cash_person = "" }
  expect_failures = [var.loan_cash_person]
}
