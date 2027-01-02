migrate((app) => {
  // Calendar week start preference ("sunday" | "monday") stored on the user
  // record. The users collection's update rule already scopes writes to the
  // authenticated record.
  const collection = app.findCollectionByNameOrId("_pb_users_auth_");

  collection.fields.add(new Field({
    "hidden": false,
    "id": "text1798848200",
    "max": 0,
    "min": 0,
    "name": "week_start",
    "pattern": "",
    "presentable": false,
    "primaryKey": false,
    "required": false,
    "system": false,
    "type": "text"
  }));

  return app.save(collection);
}, (app) => {
  const collection = app.findCollectionByNameOrId("_pb_users_auth_");

  collection.fields.removeByName("week_start");

  return app.save(collection);
});
