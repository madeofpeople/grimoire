migrate((app) => {
  // Owner-scoped rules and the unique index for the cache collections.
  // Like the people rules, these run after the collections (and their "user"
  // relation fields) exist, because PocketBase validates rules against the
  // collection's fields.
  //
  // The cache is per user: the same birth data requested by two users is
  // stored twice, once per owner, so a rule set cannot be shared.
  const natal = app.findCollectionByNameOrId("pbc_7102839401")
  unmarshal({
    "listRule": "user = @request.auth.id",
    "viewRule": "user = @request.auth.id",
    "createRule": "user = @request.auth.id",
    "updateRule": "user = @request.auth.id",
    "deleteRule": "user = @request.auth.id"
  }, natal)
  // One row per (owner, key). The key is derived from the request inputs, so
  // a duplicate key for the same owner is a bug rather than a new entry.
  // In PocketBase 0.25 collection.indexes is a plain array of SQL strings.
  natal.indexes.push("CREATE UNIQUE INDEX `idx_natal_cache_user_key` ON `natal_cache` (`user`, `key`)")
  app.save(natal)

  const transit = app.findCollectionByNameOrId("pbc_7102839402")
  unmarshal({
    "listRule": "user = @request.auth.id",
    "viewRule": "user = @request.auth.id",
    "createRule": "user = @request.auth.id",
    "updateRule": "user = @request.auth.id",
    "deleteRule": "user = @request.auth.id"
  }, transit)
  transit.indexes.push("CREATE UNIQUE INDEX `idx_transit_cache_user_key` ON `transit_cache` (`user`, `key`)")
  return app.save(transit);
}, (app) => {
  const natal = app.findCollectionByNameOrId("pbc_7102839401")
  unmarshal({
    "listRule": null,
    "viewRule": null,
    "createRule": null,
    "updateRule": null,
    "deleteRule": null
  }, natal)
  app.save(natal)

  const transit = app.findCollectionByNameOrId("pbc_7102839402")
  unmarshal({
    "listRule": null,
    "viewRule": null,
    "createRule": null,
    "updateRule": null,
    "deleteRule": null
  }, transit)
  return app.save(transit);
})
