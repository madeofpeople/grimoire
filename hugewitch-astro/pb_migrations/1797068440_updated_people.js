migrate((app) => {
  // Owner-scoped rules for the people collection. These run in a separate
  // migration from the collection creation because PocketBase validates a
  // rule against the fields present on the collection: applying "user =
  // @request.auth.id" before the "user" relation field exists fails with
  // 'invalid left operand "user" - unknown field "user"'.
  const collection = app.findCollectionByNameOrId("pbc_520427368")

  unmarshal({
    "listRule": "user = @request.auth.id",
    "viewRule": "user = @request.auth.id",
    "createRule": "user = @request.auth.id",
    "updateRule": "user = @request.auth.id",
    "deleteRule": "user = @request.auth.id"
  }, collection)

  return app.save(collection)
}, (app) => {
  const collection = app.findCollectionByNameOrId("pbc_520427368")

  unmarshal({
    "listRule": null,
    "viewRule": null,
    "createRule": null,
    "updateRule": null,
    "deleteRule": null
  }, collection)

  return app.save(collection)
})
