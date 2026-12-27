# The first adoption is an import only. Neither an empty plan nor a plan
# changing a live record or any other rule is a valid transfer.
def imports:
  [
    ["cloudflare_dns_record.apex", "83db052d18159889dd290724ac7d52d9/caae6067f09672b8c4c23dd1acc9ba97"],
    ["cloudflare_ruleset.apex", "zones/83db052d18159889dd290724ac7d52d9/0f4a4b7e7e63431cbce6a2bb2cee3aa7"]
  ];

.errored == false and
(.resource_changes | type == "array") and
all(.resource_changes[]; .mode == "managed" and .change.actions == ["no-op"]) and
([.resource_changes[] | [.address, .change.importing.id]] | sort) == imports and
all(.checks[]?; .status == "pass")
