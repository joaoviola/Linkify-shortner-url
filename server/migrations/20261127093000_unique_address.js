/**
 * Índice único no endereço do link.
 *
 * O projeto só tinha um índice comum em `links.address`. Isso significa que a
 * unicidade dependia inteiramente de um "procura e depois insere" na aplicação
 * — uma corrida clássica: duas requisições simultâneas podem encontrar o mesmo
 * endereço livre e inserir as duas. O resultado é dois links com o mesmo
 * endereço curto, e o redirecionamento passa a devolver sempre o primeiro.
 *
 * Por que DOIS índices e não um só:
 *
 * `UNIQUE (address, domain_id)` não resolve o caso mais comum. Em SQL, NULL é
 * diferente de NULL para fins de unicidade — e `domain_id` é NULL justamente
 * nos links do domínio padrão, que são a maioria. O par ("abc", NULL) poderia
 * repetir à vontade.
 *
 * Então:
 *   - índice parcial em `address` WHERE domain_id IS NULL  -> cobre o domínio padrão
 *   - índice único em (address, domain_id)                 -> cobre domínio próprio
 *
 * Índice parcial existe no SQLite e no Postgres. O MySQL não tem; lá o primeiro
 * índice é omitido e a proteção do domínio padrão fica só na aplicação. Está
 * documentado no DEPLOY.md.
 */
const env = require("../env");

const isMySQL = env.DB_CLIENT === "mysql" || env.DB_CLIENT === "mysql2";

async function up(knex) {
  // Endereços repetidos já existentes impediriam a criação do índice.
  // Em vez de falhar a migração, renomeia os duplicados mantendo o mais antigo,
  // que é o que os links já divulgados apontam.
  const duplicados = await knex
    .select("address")
    .count({ total: "*" })
    .from("links")
    .groupBy("address")
    .havingRaw("count(*) > 1");

  for (const { address } of duplicados) {
    const linhas = await knex("links")
      .where("address", address)
      .orderBy("id", "asc")
      .select("id");

    // o primeiro fica como está; os seguintes ganham sufixo
    for (let i = 1; i < linhas.length; i++) {
      await knex("links")
        .where("id", linhas[i].id)
        .update({ address: address + "-" + linhas[i].id });
    }
  }

  if (!isMySQL) {
    await knex.raw(
      "CREATE UNIQUE INDEX IF NOT EXISTS links_address_default_domain_unique " +
      "ON links (address) WHERE domain_id IS NULL"
    );
  }

  const existe = await knex.raw(
    isMySQL
      ? "SHOW INDEX FROM links WHERE Key_name = 'links_address_domain_unique'"
      : "SELECT name FROM sqlite_master WHERE type='index' AND name='links_address_domain_unique'"
  ).catch(() => null);

  const jaTem = Array.isArray(existe) ? existe.length : (existe?.length || 0);
  if (!jaTem) {
    await knex.schema.alterTable("links", table => {
      table.unique(["address", "domain_id"], {
        indexName: "links_address_domain_unique",
      });
    }).catch(function (error) {
      // índice já existente não é motivo para abortar a migração
      if (!/exist/i.test(error.message)) throw error;
    });
  }
}

async function down(knex) {
  if (!isMySQL) {
    await knex.raw("DROP INDEX IF EXISTS links_address_default_domain_unique");
  }
  await knex.schema.alterTable("links", table => {
    table.dropUnique(["address", "domain_id"], "links_address_domain_unique");
  }).catch(() => {});
}

module.exports = {
  up,
  down
};
