#!/usr/bin/env bash
# Run from the repository root. Generate a real encrypted plan using the
# built-in provider, then exercise mutations without touching infrastructure.
set -euo pipefail
umask 077
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cat > "$tmp/main.tf" <<'HCL'
terraform {
  encryption {
    key_provider "pbkdf2" "test" { passphrase = "disposable-plan-fixture-only-123456" }
    method "aes_gcm" "test" { keys = key_provider.pbkdf2.test }
    state {
      method   = method.aes_gcm.test
      enforced = true
    }
    plan {
      method   = method.aes_gcm.test
      enforced = true
    }
  }
}
resource "terraform_data" "test" { input = "fixture" }
HCL
tofu -chdir="$tmp" init -input=false >/dev/null
tofu -chdir="$tmp" plan -input=false -out=test.tfplan >/dev/null
plan=$(tofu -chdir="$tmp" show -json test.tfplan)
check() {
  local candidate result=reject
  candidate=$(jq -c "$2" <<<"$plan")
  if jq -e -f scripts/review-plan.jq <<<"$candidate" >/dev/null; then result=allow; fi
  if [[ $result != "$1" ]]; then
    echo "Expected $1 for $2, got $result" >&2
    exit 1
  fi
}
check allow '.'
check allow '.resource_changes[0].change.actions = ["no-op"]'
check allow '.resource_changes[0].change.actions = ["update"] | .checks = [{status:"unknown"}]'
check allow '.resource_changes += [{address:"data.lookup.id", mode:"data", change:{actions:["read"]}}]'
check reject '.resource_changes[0].change.actions = ["delete"]'
check reject '.resource_changes[0].change.actions = ["delete","create"]'
check reject '.resource_changes[0].change.actions = ["create","delete"]'
check reject '.resource_changes[0].change.actions = ["forget"]'
check reject '.resource_changes[0].change.actions = ["read"]'
check reject '.resource_changes[0].change.importing = {id:"existing"}'
check reject '.resource_changes[0].previous_address = "terraform_data.old"'
check reject '.resource_changes += [{address:"unexpected", mode:"managed", change:{actions:["other"]}}]'
check reject '.resource_drift = [.resource_changes[0] | .change.actions = ["delete"]]'
check reject '.checks = [{status:"fail"}]'
check reject '.errored = true'
check reject '.format_version = "2.0"'
check reject '.resource_changes = []'
check reject 'del(.resource_changes)'
check reject 'del(.resource_changes[0].change.actions)'
echo "All deployment plan tests passed."

# Derive module addresses from all of its source files, independently of
# the review allowlist. A new managed resource needs explicit review.
release=$(awk -F'"' '/^resource "/ {print $2 "." $4}' infra/release/rollout/*.tf |
  jq -Rsc '
    {resource_changes: (
      (split("\n") | map(select(length > 0) | "module.service[\"portfolio\"]." + .))
      | map({address:.,mode:"managed",change:{actions:["no-op"]}}))}')
jq -e -f scripts/review-release.jq <<<"$release" >/dev/null
jq '(.resource_changes[] | select(.address | test("graphql_mutation[.](settings|image)$")) | .change.actions) = ["update"]' <<<"$release" |
  jq -e -f scripts/review-release.jq >/dev/null
for edit in 'del(.resource_changes[0])' '.resource_changes += [.resource_changes[0]]' \
  '.resource_changes[1].change.actions=["create"]' '.resource_changes += [{mode:"managed",address:"railway_project.this",change:{actions:["update"]}}]' \
  'del(.resource_changes[] | select(.address | endswith(".regions")))' \
  '(.resource_changes[] | select(.address | endswith(".regions")) | .change.actions) = ["update"]' \
  '.resource_changes += [{mode:"managed",address:"railway_custom_domain.this",change:{actions:["update"]}}]' \
  '.resource_changes[2].change.actions=["delete"]'; do
  if jq "$edit" <<<"$release" | jq -e -f scripts/review-release.jq >/dev/null; then
    echo "Unsafe release passed: $edit" >&2
    exit 1
  fi
done
echo "Release resource and rollout tests passed."
