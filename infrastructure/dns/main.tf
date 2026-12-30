# The wallet's own records in the zone mw-credit.com. Every other record of the zone belongs to someone else and is not touched.
# Apart from ../app, so that a release of the app never needs the key to the zone.
terraform {
  required_version = "= 1.16.5"
  required_providers {
    cloudflare = { source = "cloudflare/cloudflare", version = "= 5.27.0" }
  }
  backend "gcs" {
    bucket = "mw-personal-financials-tfstate-737787224638"
    prefix = "dns"
  }
}

# The key comes from Secret Manager as CLOUDFLARE_API_TOKEN, for one command at a time (see ../README.md).
provider "cloudflare" {}

locals {
  zone_id = "77d9da76cfeaaf21ae589f95a958965c"
}

resource "cloudflare_dns_record" "dev_host" {
  zone_id = local.zone_id
  name    = "dev-wallet.mw-credit.com"
  type    = "CNAME"
  content = "mw-personal-financials-dev-737787224638.web.app"
  ttl     = 1
  proxied = false
  comment = "MW Wallet DEV; managed by MW-Personal-Financials Terraform"
}

resource "cloudflare_dns_record" "prod_host" {
  zone_id = local.zone_id
  name    = "wallet.mw-credit.com"
  type    = "CNAME"
  content = "mw-personal-financials-prod-737787224638.web.app"
  ttl     = 1
  proxied = false
  comment = "MW Wallet PROD; managed by MW-Personal-Financials Terraform"
}

resource "cloudflare_dns_record" "dev_certificate" {
  zone_id = local.zone_id
  name    = "_acme-challenge.dev-wallet.mw-credit.com"
  type    = "TXT"
  content = "Guu2vchDc1mPTklXvBVaoxRQ-5k7Abdjgfw4ruKAE8o"
  ttl     = 1
  comment = "MW Wallet DEV certificate, a public value; managed by MW-Personal-Financials Terraform"
}

resource "cloudflare_dns_record" "prod_certificate" {
  zone_id = local.zone_id
  name    = "_acme-challenge.wallet.mw-credit.com"
  type    = "TXT"
  content = "2X3YYsYkBcxNrBR4khgmlAJEYURvkm31OjZwuv_vp5s"
  ttl     = 1
  comment = "MW Wallet PROD certificate, a public value; managed by MW-Personal-Financials Terraform"
}
