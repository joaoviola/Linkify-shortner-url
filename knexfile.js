// Configuração usada apenas pelas migrações.
// O JWT_SECRET não é necessário aqui, então recebe um valor de fachada só para
// passar pela validação de ambiente.
if (!process.env.JWT_SECRET) {
  process.env.JWT_SECRET = "securekey";
}

const env = require("./server/env");

const isSQLite = env.DB_CLIENT === "sqlite3" || env.DB_CLIENT === "better-sqlite3";

// mesma regra de TLS do server/knex.js — ver o comentário lá
function sslConfig() {
  if (!env.DB_SSL) return false;
  if (env.DB_SSL_CA) return { ca: env.DB_SSL_CA, rejectUnauthorized: true };
  return { rejectUnauthorized: env.DB_SSL_REJECT_UNAUTHORIZED };
}

module.exports = {
  client: env.DB_CLIENT,
  connection: {
    ...(isSQLite && { filename: env.DB_FILENAME }),
    host: env.DB_HOST,
    database: env.DB_NAME,
    user: env.DB_USER,
    port: env.DB_PORT,
    password: env.DB_PASSWORD,
    ssl: sslConfig(),
  },
  // Migração roda uma vez e cria tabelas e índices: uma conexão só basta e
  // evita estourar o limite de conexões de um banco gerenciado.
  pool: { min: 1, max: 1 },
  useNullAsDefault: true,
  migrations: {
    tableName: "knex_migrations",
    directory: "server/migrations",
    disableMigrationsListValidation: true,
  }
};
