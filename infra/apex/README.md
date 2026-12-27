# Apex redirect

This operator-only root imports the existing proxied address and the zone's dynamic redirect ruleset. The website workflow verifies the redirect on every deployment. It has no step to apply this root.

## Transfer

1. Inspect the live ruleset. It must contain only the apex redirect. Preserve its ID, the DNS ID and encrypted backups of both states. Pause changes in the source root.
2. Supply a dedicated zone-scoped `CLOUDFLARE_API_TOKEN` and an independent random `TF_VAR_apex_passphrase` through protected operator storage. Use a private working directory for state and plans. Keep the passphrase separate from the backup.
3. Initialize from this directory with `tofu init -lockfile=readonly -backend-config="path=$PRIVATE/apex.tfstate"`. Run `tofu plan -parallelism=1 -out="$PRIVATE/apex.tfplan"`. This preview must import both objects without changing them. Stop on drift.
4. Confirm that the previous owner applied a reviewed state-only removal for both objects, with destruction disabled. Verify both objects still exist. Replan against the live records, review the saved plan, then run the following commands with shell pipe failure detection enabled.

```sh
set -euo pipefail
tofu show -json "$PRIVATE/apex.tfplan" | jq -e -f review.jq >/dev/null
tofu apply -parallelism=1 "$PRIVATE/apex.tfplan"
tofu plan -parallelism=1 -detailed-exitcode
```

5. Require exit code zero on the second plan. Back up the encrypted state. Check HTTPS on both hosts, the 301 status, the exact destination path and the query string. The import gate is for the first transfer only.

If adoption fails, leave the live records alone. Inspect both states before resuming. Never let two roots apply changes to the same records. A change to another redirect requires a separate ownership review because the ruleset is zone-wide.
