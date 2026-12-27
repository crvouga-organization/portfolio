# Deployment state recovery

Run the local root in this directory only as the website operator. The
application root runs in the repository's release job. The local root can
publish one new Actions secret. It never receives the previous application
key or the existing deployment credentials.

1. Confirm the repository, default branch and latest successful release.
   Check repository secret metadata to confirm `PROJECT_STATE_PASSPHRASE`
   is absent. Back up the current encrypted R2 object, its lineage and serial.
   Pause competing releases. Never start over with an empty state.
2. Generate independent random 48-byte keys as lowercase hex for
   `TF_VAR_operator_key` and `TF_VAR_project_key`. Protect both outside Git
   and back them up separately from their encrypted states. Supply the
   operator's `GITHUB_TOKEN` privately. Disable tracing and set `umask 077`.
3. Use OpenTofu 1.13.0. Set `PRIVATE` to a restricted directory and run the
   following commands here. The plan must create exactly one secret. Stop
   if the live name already exists, any other object changes, or the plan
   differs from the reviewed file. Never print or upload JSON output.

```bash
set -euo pipefail
tofu init -input=false -lockfile=readonly -backend-config="path=$PRIVATE/recovery.tfstate"
tofu plan -parallelism=1 -out="$PRIVATE/recovery.tfplan"
tofu show -json "$PRIVATE/recovery.tfplan" | jq -e -f review.jq >/dev/null
```

4. Recheck metadata immediately before applying the saved plan with
   `tofu apply -parallelism=1 "$PRIVATE/recovery.tfplan"`. Verify that only
   the new name was added and back up the encrypted operator state. Do this
   before merging the release change. Never use a new key to overwrite
   the only working copy of an existing passphrase.
5. The deployment reads the old encrypted state using the existing Actions
   secret as an OpenTofu fallback. New state and plans use the project key.
   Check the release and public probes, then restore an encrypted snapshot
   separately using only the new key. Verify lineage, serial, resource IDs,
   image revision and DNS ownership. Keep both backups until recovery is
   proven. Remove the fallback in a separate release.
6. On failure, keep both keys and the live resources. Check the actual
   state encryption metadata before retrying. An older release cannot
   read state written with the new key. Never roll the state backward or
   rerun an old deployment against it.
