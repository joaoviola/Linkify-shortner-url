/**
 * Execução como processo de longa duração: VPS (pm2, systemd) e cPanel.
 *
 * O app em si mora em server/app.js, compartilhado com o caminho serverless
 * (api/index.js). Aqui ficam só as partes que dependem de haver um processo
 * vivo: o cron interno e o listen.
 */
const env = require("./env");

// run the cron jobs
// the app might be running in cluster mode (multiple instances) so run the cron job only on one cluster (the first one)
// NODE_APP_INSTANCE variable is added by pm2 automatically, if you're using something else to cluster your app, then make sure to set this variable
//
// Em serverless este arquivo não é usado: setInterval não sobrevive ao fim da
// requisição. Lá a limpeza é agendada pelo cron da plataforma, que chama
// /api/cron (ver vercel.json).
if (env.NODE_APP_INSTANCE === 0) {
  require("./cron");
}

const settings = require("./settings");
const app = require("./app");

// carrega as configurações do banco antes de aceitar requisições, para que o
// primeiro acesso já veja o nome do site e o domínio dos links corretos
settings.load(true).finally(function () {
  // confere se o domínio configurado para os links realmente chega aqui; até a
  // resposta voltar, os links saem pelo domínio da plataforma
  require("./dominio").iniciar();

  const server = app.listen(env.PORT, () => {
    console.log(`> Ready on http://localhost:${env.PORT}`);
  });

  /**
   * Encerramento ordenado.
   *
   * Em container (Docker, Cloudflare Containers, Fly) a plataforma manda SIGTERM
   * e espera o processo sair; sem tratar o sinal, o Node é morto à força depois
   * do tempo limite, cortando requisições em andamento e deixando conexões de
   * banco abertas. Também é o que diferencia um deploy limpo de um com erro 502
   * durante a troca de versão.
   */
  function encerrar(sinal) {
    console.log(`> ${sinal} recebido, encerrando`);

    server.close(async function () {
      try {
        await require("./knex").destroy();
      } catch {
        // falha ao fechar o pool não deve impedir a saída
      }
      process.exit(0);
    });

    // se alguma conexão travar, não espera para sempre
    setTimeout(() => process.exit(0), 10_000).unref();
  }

  process.on("SIGTERM", () => encerrar("SIGTERM"));
  process.on("SIGINT", () => encerrar("SIGINT"));
});
