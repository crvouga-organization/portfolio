# Website state recovery

Only the website operator runs this root. Its local encrypted state owns
the adopted backend bucket, a bucket-specific object token, the application
encryption key and the two derived S3 inputs in GitHub Actions. The operator
key, account administration token and raw R2 token stay off the runner.
Protect the keys separately from encrypted states and saved plans.

## Existing installation

Pause deployments before maintenance. Restore the encrypted operator state
from backup and confirm its lineage. Use OpenTofu 1.13.0 with tracing
disabled and a restricted working directory. Supply `TF_VAR_operator_key`,
`TF_VAR_project_key`, `TF_VAR_account_id`, `CLOUDFLARE_API_TOKEN` and
`GITHUB_TOKEN` privately. Never log the plan JSON or provider inputs.

```bash
set -euo pipefail
umask 077
tofu init -input=false -lockfile=readonly -backend-config="path=$PRIVATE/recovery.tfstate"
tofu plan -input=false -parallelism=1 -detailed-exitcode -out="$PRIVATE/verify.tfplan"
```

A healthy installation returns zero changes. Stop on any unexpected
change. Reconcile the current encrypted state, provider metadata and
deployment history before planning again. Never start empty, replay an
old apply or replace a live bucket.

## Adoption record

These steps describe the completed ownership transfer. Do not repeat it.

1. The operator backed up the prior encrypted R2 object and its lineage
   and serial. The separate `PROJECT_STATE_PASSPHRASE` was created from an
   independent random 48-byte key using the initial version of this root
   and the [key creation gate](review.jq). The original secret remained
   available during migration. GitHub cannot export its value.
2. The operator saved an import plan targeting `cloudflare_r2_bucket.state`.
   The [backend review](review-backend.jq) in `import` mode requires one
   no-op import of the exact account, bucket and jurisdiction. The operator
   applied that saved plan serially and backed up the new encrypted state.
3. The next saved plan created one account token with only **Workers R2
   Storage Bucket Item Write** on the existing bucket and two new Actions
   entries. The operator checked metadata for existing names immediately
   before applying. The `access` gate rejects account wildcards, unrelated
   changes and replacement of existing credentials. Use the independently
   verified account ID and permission group ID for review.

```bash
tofu show -json "$PRIVATE/$phase.tfplan" |
  jq -e -f review-backend.jq --arg phase "$phase" \\
    --arg account "$TF_VAR_account_id" --arg permission "$permission" >/dev/null
```

4. The provider readback confirmed the policy. The scoped S3 credentials
   retrieved the exact encrypted deployment object. The operator verified
   all unrelated secret timestamps and an unchanged follow-up plan.
5. The deployment consumes `PROJECT_STATE_ACCESS_KEY_ID`,
   `PROJECT_STATE_SECRET_ACCESS_KEY` and `PROJECT_STATE_PASSPHRASE`. Keep
   the earlier credentials until the new deployment and a fresh restore
   have passed. Verify the state lineage, serial, all resource bindings,
   deployed image and DNS before retiring any prior access.
