const models = require("../models");

async function up(knex) {
  await models.createSettingTable(knex);
}

async function down(knex) {
  await knex.schema.dropTableIfExists("settings");
}

module.exports = {
  up,
  down
};
