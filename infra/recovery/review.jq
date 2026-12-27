.variables.project_key.value as $key |
.errored == false and (.resource_drift // []) == [] and
(.resource_changes | length == 1) and
(.resource_changes[0] |
  .mode == "managed" and .address == "github_actions_secret.project" and
  .previous_address == null and .change.importing == null and
  .change.actions == ["create"] and .change.before == null and
  .change.after.repository == "portfolio" and
  .change.after.secret_name == "PROJECT_STATE_PASSPHRASE" and
  .change.after.value == $key) and
all(.checks[]?; .status == "pass")
