/**
 * Configuracao do pm2 para VPS.
 *
 *   pm2 start ecosystem.config.js
 *   pm2 save && pm2 startup     # sobe junto com o servidor
 *   pm2 logs linkify
 *
 * Alternativa sem pm2: use o servico systemd em deploy/linkify.service.
 */
module.exports = {
  apps: [
    {
      name: "linkify",
      script: "server/server.js",
      cwd: __dirname,

      // 1 processo e o padrao seguro, e obrigatorio com SQLite (varios
      // processos gravando no mesmo arquivo geram "database is locked").
      // Com MySQL ou Postgres voce pode subir para "max" e usar cluster.
      instances: 1,
      exec_mode: "fork",

      env: {
        NODE_ENV: "production",
      },

      // o cron interno (limpeza de links expirados) roda so na instancia 0.
      // o pm2 define NODE_APP_INSTANCE automaticamente em modo cluster.

      max_memory_restart: "512M",
      autorestart: true,
      // nao reinicia em loop se o app quebrar no boot (ex: JWT_SECRET vazio)
      min_uptime: "20s",
      max_restarts: 10,

      merge_logs: true,
      time: true,
      out_file: "logs/out.log",
      error_file: "logs/error.log",
    },
  ],
};
