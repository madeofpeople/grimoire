migrate((app) => {
  const collection = app.findCollectionByNameOrId("pbc_520427368");

  collection.fields.add(new Field({
    "hidden": false,
    "id": "text1797247765",
    "max": 7,
    "min": 7,
    "name": "color",
    "pattern": "^#[0-9A-Fa-f]{6}$",
    "presentable": false,
    "primaryKey": false,
    "required": false,
    "system": false,
    "type": "text"
  }));

  return app.save(collection);
}, (app) => {
  const collection = app.findCollectionByNameOrId("pbc_520427368");

  collection.fields.removeByName("color");

  return app.save(collection);
})
