# Operator-only ownership transfer. Application releases never apply this root.
terraform {
  required_version = "~> 1.13.0"
  required_providers {
    cloudflare = { source = "cloudflare/cloudflare", version = "= 5.26.0" }
  }
  backend "local" {}
  encryption {
    key_provider "pbkdf2" "apex" { passphrase = var.apex_passphrase }
    method "aes_gcm" "apex" { keys = key_provider.pbkdf2.apex }
    state {
      method   = method.aes_gcm.apex
      enforced = true
    }
    plan {
      method   = method.aes_gcm.apex
      enforced = true
    }
  }
}

provider "cloudflare" {}

variable "apex_passphrase" {
  sensitive = true
  nullable  = false
  type      = string
  validation {
    condition     = length(trimspace(var.apex_passphrase)) >= 32
    error_message = "Use an independent high-entropy passphrase for the apex state."
  }
}

locals {
  zone_id = "83db052d18159889dd290724ac7d52d9"
  apex    = "chrisvouga.dev"
  website = jsondecode(file("${path.module}/../../hosting.json")).services.portfolio.hostname
}

import {
  to = cloudflare_dns_record.apex
  id = "${local.zone_id}/caae6067f09672b8c4c23dd1acc9ba97"
}

resource "cloudflare_dns_record" "apex" {
  zone_id = local.zone_id
  name    = local.apex
  type    = "A"
  content = "192.0.2.1"
  proxied = true
  ttl     = 1
  lifecycle { prevent_destroy = true }
}

import {
  to = cloudflare_ruleset.apex
  id = "zones/${local.zone_id}/0f4a4b7e7e63431cbce6a2bb2cee3aa7"
}

resource "cloudflare_ruleset" "apex" {
  zone_id = local.zone_id
  name    = "Redirect rules ruleset"
  kind    = "zone"
  phase   = "http_request_dynamic_redirect"
  rules = [{
    action      = "redirect"
    expression  = "(http.host eq \"${local.apex}\")"
    description = "Redirect ${local.apex}"
    enabled     = true
    action_parameters = {
      from_value = {
        status_code           = 301
        preserve_query_string = true
        target_url = {
          expression = "concat(\"https://${local.website}\", http.request.uri.path)"
        }
      }
    }
  }]
  lifecycle {
    prevent_destroy = true
    precondition {
      condition     = local.website == "www.${local.apex}"
      error_message = "Review a hostname change before transferring the apex redirect."
    }
  }
}
