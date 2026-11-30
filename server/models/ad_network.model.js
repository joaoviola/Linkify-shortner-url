async function createAdNetworkTable(knex) {
  const hasTable = await knex.schema.hasTable("ad_networks");
  if (!hasTable) {
    await knex.schema.createTable("ad_networks", table => {
      table.increments("id").primary();

      // nome que o admin dá à rede ("AdSense do blog", "Adsterra popunder")
      table.string("name").notNullable();

      // adsense | adsterra | custom — define o logo exibido na lista
      table
        .string("provider")
        .notNullable()
        .defaultTo("custom");

      // onde o código é renderizado: topo, pos_encurtador, lateral, rodape,
      // intersticial_topo, intersticial_meio
      table
        .string("position")
        .notNullable()
        .defaultTo("intersticial_meio");

      // script de inicialização, que a rede manda colocar no <head>
      table.text("script_head");

      // código da unidade de anúncio, renderizado na posição escolhida
      table.text("script_body");

      // desligar sem apagar: é o ponto principal do pedido — não perder o
      // código por acidente
      table
        .boolean("enabled")
        .notNullable()
        .defaultTo(true);

      // ordem de exibição quando há mais de uma rede na mesma posição
      table
        .integer("sort_order")
        .notNullable()
        .defaultTo(0);

      table.timestamps(false, true);
    });
  }
}

module.exports = {
  createAdNetworkTable
}
