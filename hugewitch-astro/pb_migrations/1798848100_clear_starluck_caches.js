migrate((app) => {
  // Kerykeion swap: cached charts and forecasts are Starluck-shaped and must
  // be recomputed. Clear the person chart cache and the cache collections.
  for (const record of app.findRecordsByFilter("people", "", "", 0, 0)) {
    record.set("chart", null);
    record.set("chart_birth_hash", "");
    app.save(record);
  }
  for (const name of ["natal_cache", "transit_cache"]) {
    for (const row of app.findRecordsByFilter(name, "", "", 0, 0)) {
      app.delete(row);
    }
  }
}, (app) => {
  // Irreversible data clear; nothing to restore.
});
