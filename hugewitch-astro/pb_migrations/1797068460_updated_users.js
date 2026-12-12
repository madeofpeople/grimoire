migrate((app) => {
  // The users collection is a PocketBase system auth collection. Its default
  // rules already scope reads to the authenticated record, but an earlier
  // migration set them to "" (public), which exposed every account in the
  // instance. Pin them explicitly so the collection is safe regardless of
  // the defaults shipped with a given PocketBase version.
  const collection = app.findCollectionByNameOrId("_pb_users_auth_")

  unmarshal({
    "listRule": "id = @request.auth.id",
    "viewRule": "id = @request.auth.id",
    "updateRule": "id = @request.auth.id",
    "deleteRule": "id = @request.auth.id"
  }, collection)

  return app.save(collection)
}, (app) => {
  const collection = app.findCollectionByNameOrId("_pb_users_auth_")

  unmarshal({
    "listRule": "",
    "viewRule": "",
    "updateRule": "",
    "deleteRule": ""
  }, collection)

  return app.save(collection)
})
