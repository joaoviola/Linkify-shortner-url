const knex = require("../knex");

/** Todas as configurações salvas, como { chave: valor }. */
async function getAll() {
  const rows = await knex("settings").select("key", "value");
  const out = Object.create(null);
  rows.forEach(row => {
    out[row.key] = row.value;
  });
  return out;
}

/**
 * Grava várias configurações de uma vez, dentro de uma transação, para o painel
 * nunca salvar um formulário pela metade.
 *
 * Não usa onConflict().merge(): o better-sqlite3 e o MySQL têm sintaxes
 * diferentes para upsert, e o knex não normaliza isso em todas as versões.
 * Checar e decidir entre insert e update funciona igual nos três bancos.
 */
async function setMany(values) {
  const keys = Object.keys(values);
  if (!keys.length) return;

  await knex.transaction(async trx => {
    const existing = await trx("settings").whereIn("key", keys).select("key");
    const known = new Set(existing.map(row => row.key));

    for (const key of keys) {
      if (known.has(key)) {
        await trx("settings")
          .where("key", key)
          .update({ value: values[key], updated_at: trx.fn.now() });
      } else {
        await trx("settings").insert({ key, value: values[key] });
      }
    }
  });
}

module.exports = {
  getAll,
  setMany,
};
