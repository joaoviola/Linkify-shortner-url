/**
 * Cria/atualiza as tabelas do banco (migracoes do Knex).
 *
 *   node deploy/migrate.js
 *
 * Equivale a "npm run migrate", mas sem depender do binario do knex no PATH -
 * util no cPanel/Plesk, onde o painel costuma oferecer apenas "rodar um arquivo
 * .js". Pode ser executado quantas vezes quiser: migracoes ja aplicadas sao
 * ignoradas.
 *
 * Rode sempre depois de atualizar a versao do app.
 */
const path = require("node:path");

const root = path.join(__dirname, "..");

// o knexfile e o .env sao lidos em relacao ao diretorio atual
process.chdir(root);

const config = require(path.join(root, "knexfile"));

// caminho absoluto para funcionar mesmo se o painel iniciar de outra pasta
config.migrations.directory = path.join(root, "server", "migrations");

const knex = require("knex")(config);

knex.migrate
  .latest()
  .then(function ([batch, applied]) {
    if (!applied.length) {
      console.log("Banco ja esta atualizado, nada a fazer.");
    } else {
      console.log("Lote " + batch + " aplicado - " + applied.length + " migracao(oes):");
      applied.forEach(name => console.log("  - " + path.basename(name)));
    }
    return knex.destroy();
  })
  .then(function () {
    process.exit(0);
  })
  .catch(function (error) {
    console.error("Falha ao migrar o banco:");
    console.error(error.message || error);
    knex.destroy().finally(() => process.exit(1));
  });
