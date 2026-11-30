const models = require("../models");

async function up(knex) {
  await models.createAdNetworkTable(knex);
}

async function down(knex) {
  await knex.schema.dropTableIfExists("ad_networks");
}

module.exports = {
  up,
  down
};
