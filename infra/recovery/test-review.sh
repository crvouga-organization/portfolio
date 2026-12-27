#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
plan='{"errored":false,"checks":[{"status":"pass"}],"variables":{"project_key":{"value":"fixture"}},"resource_changes":[
  {"address":"github_actions_secret.project","mode":"managed","change":{"actions":["create"],"before":null,
    "after":{"repository":"portfolio","secret_name":"PROJECT_STATE_PASSPHRASE","value":"fixture"}}}
]}'
jq -e -f review.jq <<<"$plan" >/dev/null
for edit in '.errored=true' '.checks[0].status="unknown"' '.resource_changes=[]' \
  '.resource_changes += [.resource_changes[0]]' '.resource_changes[0].previous_address="other"' \
  '.resource_changes[0].change.importing.id="existing"' '.resource_changes[0].change.after.value="different"' \
  '.resource_changes[0].change.actions=["update"]' '.resource_changes[0].change.actions=["delete","create"]' \
  '.resource_changes[0].change.after.repository="other"' '.resource_changes[0].change.after.secret_name="STATE_PASSPHRASE"'; do
  if jq "$edit" <<<"$plan" | jq -e -f review.jq >/dev/null; then
    echo "Unsafe key plan passed: $edit" >&2
    exit 1
  fi
done
