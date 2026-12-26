# Used by every environment of this app: Terraform state, API images and the image build. Nothing here belongs to MW Credit.
terraform {
  required_version = "= 1.16.5"
  required_providers {
    google = { source = "hashicorp/google", version = "= 8.6.0" }
  }
  # The first apply creates this bucket, so it runs with local state that is then moved here (see ../README.md).
  backend "gcs" {
    bucket = "mw-personal-financials-tfstate-737787224638"
    prefix = "shared"
  }
}

locals {
  project = "clever-oasis-508610-n7"
  region  = "asia-southeast1"
  labels  = { application = "mw-personal-financials" }
}

provider "google" {
  project = local.project
  region  = local.region
}

resource "google_storage_bucket" "state" {
  name                        = "mw-personal-financials-tfstate-737787224638"
  location                    = upper(local.region)
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  force_destroy               = false
  labels                      = local.labels
  versioning { enabled = true }
  lifecycle_rule {
    condition { num_newer_versions = 20 }
    action { type = "Delete" }
  }
  lifecycle { prevent_destroy = true }
}

# Keeps the 10 newest images and every image tagged keep*; the running image and the one to go back to carry such a tag.
resource "google_artifact_registry_repository" "images" {
  location      = local.region
  repository_id = "mw-personal-financials"
  format        = "DOCKER"
  labels        = local.labels
  cleanup_policies {
    id     = "keep-newest-10"
    action = "KEEP"
    most_recent_versions { keep_count = 10 }
  }
  cleanup_policies {
    id     = "keep-tagged"
    action = "KEEP"
    condition {
      tag_state    = "TAGGED"
      tag_prefixes = ["keep"]
    }
  }
  cleanup_policies {
    id     = "delete-after-30-days"
    action = "DELETE"
    condition {
      tag_state  = "ANY"
      older_than = "2592000s"
    }
  }
}

resource "google_storage_bucket" "build" {
  name                        = "mw-personal-financials-builds-737787224638"
  location                    = upper(local.region)
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  labels                      = local.labels
  lifecycle_rule {
    condition { age = 14 }
    action { type = "Delete" }
  }
}

resource "google_service_account" "build" {
  account_id   = "mw-pf-build"
  display_name = "MW Wallet image builder"
}

resource "google_project_iam_member" "build_logs" {
  project = local.project
  role    = "roles/logging.logWriter"
  member  = google_service_account.build.member
}

resource "google_storage_bucket_iam_member" "build_source" {
  bucket = google_storage_bucket.build.name
  role   = "roles/storage.objectViewer"
  member = google_service_account.build.member
}

resource "google_artifact_registry_repository_iam_member" "build_images" {
  location   = local.region
  repository = google_artifact_registry_repository.images.name
  role       = "roles/artifactregistry.writer"
  member     = google_service_account.build.member
}

# Lets the API ask whether a sign-in was withdrawn; nothing else in Firebase Authentication.
resource "google_project_iam_custom_role" "read_sign_in" {
  role_id     = "mwPersonalFinancialsReadSignIn"
  title       = "MW Wallet API: read sign-in status"
  permissions = ["firebaseauth.users.get"]
}
