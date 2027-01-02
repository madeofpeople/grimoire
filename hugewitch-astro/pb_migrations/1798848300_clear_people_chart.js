migrate((app) => {
  // Kerykeion swap: the person chart cache may still hold Starluck-shaped
  // charts. Clear it so the next load recomputes with Kerykeion.
  for (const record of app.findRecordsByFilter("people", "id != ''", "", 10000, 0)) {
    record.set("chart", null);
    record.set("chart_birth_hash", "");
    app.save(record);
  }
}, (app) => {
  // Irreversible data clear; nothing to restore.
});
