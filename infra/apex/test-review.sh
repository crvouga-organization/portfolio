#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

plan='{"errored":false,"checks":[{"status":"pass"}],"resource_changes":[
  {"address":"cloudflare_dns_record.apex","mode":"managed","change":{"actions":["no-op"],"importing":{"id":"83db052d18159889dd290724ac7d52d9/caae6067f09672b8c4c23dd1acc9ba97"}}},
  {"address":"cloudflare_ruleset.apex","mode":"managed","change":{"actions":["no-op"],"importing":{"id":"zones/83db052d18159889dd290724ac7d52d9/0f4a4b7e7e63431cbce6a2bb2cee3aa7"}}}
]}'
jq -e -f review.jq <<<"$plan" >/dev/null
for edit in '.errored=true' '.checks[0].status="fail"' '.resource_changes=[]' \
  'del(.resource_changes[1])' '.resource_changes += [.resource_changes[0]]' \
  '.resource_changes[0].change.importing.id="other"' 'del(.resource_changes[1].change.importing)' \
  '.resource_changes[1].change.actions=["update"]' '.resource_changes[0].change.actions=["delete","create"]'; do
  if jq "$edit" <<<"$plan" | jq -e -f review.jq >/dev/null; then
    echo "Unsafe import passed: $edit" >&2
    exit 1
  fi
done
