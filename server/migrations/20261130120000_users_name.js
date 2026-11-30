/**
 * Guarda o nome informado no cadastro.
 *
 * A tela de criar conta pede "Nome completo", mas a tabela de usuários só
 * tinha e-mail e senha — o campo apareceria no formulário e seria descartado
 * no envio, o que é pior que não ter campo nenhum.
 *
 * Aceita nulo porque as contas que já existem não têm nome, e porque o
 * cadastro por OIDC e o primeiro administrador não passam por esse formulário.
 */
async function up(knex) {
  const existe = await knex.schema.hasColumn("users", "name");
  if (existe) return;

  await knex.schema.alterTable("users", function (table) {
    table.string("name", 120).nullable();
  });
}

async function down(knex) {
  const existe = await knex.schema.hasColumn("users", "name");
  if (!existe) return;

  await knex.schema.alterTable("users", function (table) {
    table.dropColumn("name");
  });
}

module.exports = { up, down };
