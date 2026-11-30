async function createSettingTable(knex) {
  const hasTable = await knex.schema.hasTable("settings");
  if (!hasTable) {
    await knex.schema.createTable("settings", table => {
      table.increments("id").primary();
      table
        .string("key")
        .unique()
        .notNullable();
      // text() instead of string() because ad network snippets and the terms
      // page are long, well past the 255 chars of a varchar
      table.text("value");
      table.timestamps(false, true);
    });
  }
}

module.exports = {
  createSettingTable
}
