# For this existing website, permit only the two in-place rollout changes.
def service: "module.service[\"portfolio\"].";
def expected: [
  "railway_project.this",
  (service + "railway_service.this"),
  (service + "railway_variable_collection.this"),
  (service + "railway_custom_domain.this"),
  (service + "cloudflare_dns_record.traffic"),
  (service + "cloudflare_dns_record.verification"),
  (service + "graphql_mutation.regions"),
  (service + "graphql_mutation.image"),
  (service + "graphql_mutation.settings")
];
([.resource_changes[] | select(.mode == "managed") | .address] | sort) == (expected | sort) and
all(.resource_changes[] | select(.mode == "managed");
    .change.actions == ["no-op"] or
    (.change.actions == ["update"] and
     (.address == (service + "graphql_mutation.image") or
      .address == (service + "graphql_mutation.settings"))))
