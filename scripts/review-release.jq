# For this existing website, permit only the two in-place rollout changes.
def service: "module.service[\"portfolio\"].";
def expected: [
  (service + "graphql_mutation.regions"),
  (service + "graphql_mutation.image"),
  (service + "graphql_mutation.settings")
];
all(.resource_changes[]; .mode == "managed") and
([.resource_changes[] | .address] | sort) == (expected | sort) and
all(.resource_changes[] | select(.mode == "managed");
    .change.actions == ["no-op"] or
    (.change.actions == ["update"] and
     (.address == (service + "graphql_mutation.image") or
      .address == (service + "graphql_mutation.settings"))))
