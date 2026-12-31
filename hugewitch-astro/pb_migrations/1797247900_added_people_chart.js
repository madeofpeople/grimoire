migrate((app) => {
  // Cache the natal chart on the person record. Starluck is a calculator, not
  // the database: the chart is derived from the birth data and stored here so
  // a reload does not re-hit Starluck. chart_birth_hash records the birth data
  // that produced the chart; when the birth data changes the hash mismatches
  // and the chart is recomputed.
  const collection = app.findCollectionByNameOrId("pbc_520427368");

  collection.fields.add(new Field({
    "hidden": false,
    "id": "json1797247900",
    "max": 0,
    "name": "chart",
    "presentable": false,
    "required": false,
    "system": false,
    "type": "json"
  }));

  collection.fields.add(new Field({
    "hidden": false,
    "id": "text1797247901",
    "max": 0,
    "min": 0,
    "name": "chart_birth_hash",
    "pattern": "",
    "presentable": false,
    "primaryKey": false,
    "required": false,
    "system": false,
    "type": "text"
  }));

  return app.save(collection);
}, (app) => {
  const collection = app.findCollectionByNameOrId("pbc_520427368");

  collection.fields.removeByName("chart");
  collection.fields.removeByName("chart_birth_hash");

  return app.save(collection);
})
