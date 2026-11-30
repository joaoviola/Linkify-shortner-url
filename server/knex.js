const knex = require("knex");

const env = require("./env");

const isSQLite = env.DB_CLIENT === "sqlite3" || env.DB_CLIENT === "better-sqlite3";
const isPostgres = env.DB_CLIENT === "pg" || env.DB_CLIENT === "pg-native";
const isMySQL = env.DB_CLIENT === "mysql" || env.DB_CLIENT === "mysql2";

/**
 * Configuração de TLS da conexão.
 *
 * Postgres gerenciado (Supabase, Neon, RDS) exige TLS. O detalhe que costuma
 * travar a conexão é a validação do certificado: o driver `pg` recusa a cadeia
 * do pooler do Supabase por padrão e devolve "self-signed certificate in
 * certificate chain".
 *
 * DB_SSL_REJECT_UNAUTHORIZED=false desliga essa validação. Isso mantém a
 * conexão criptografada, mas deixa de provar que o servidor é quem diz ser —
 * aceitável dentro da rede do provedor, não ideal. Com o certificado da
 * autoridade em mãos, prefira DB_SSL_CA e mantenha a validação ligada.
 */
function sslConfig() {
  if (!env.DB_SSL) return false;

  if (env.DB_SSL_CA) {
    return { ca: env.DB_SSL_CA, rejectUnauthorized: true };
  }

  return { rejectUnauthorized: env.DB_SSL_REJECT_UNAUTHORIZED };
}

const db = knex({
  client: env.DB_CLIENT,
  connection: {
    ...(isSQLite && { filename: env.DB_FILENAME }),
    host: env.DB_HOST,
    port: env.DB_PORT,
    database: env.DB_NAME,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    ssl: sslConfig(),
  },

  // O pool tem de ficar AQUI, no topo da configuração — não dentro de
  // "connection", onde estava antes e era simplesmente ignorado pelo Knex.
  // Com isso DB_POOL_MIN e DB_POOL_MAX não tinham efeito nenhum e o pool usava
  // os valores padrão. Em banco gerenciado isso importa: o plano tem um limite
  // de conexões simultâneas, e em ambiente serverless cada instância abre o
  // próprio pool.
  //
  // SQLite é um arquivo local e não tem o que agrupar: uma conexão só evita
  // "database is locked".
  pool: isSQLite
    ? { min: 1, max: 1 }
    : { min: env.DB_POOL_MIN, max: env.DB_POOL_MAX },

  useNullAsDefault: true,
});

db.isPostgres = isPostgres;
db.isSQLite = isSQLite;
db.isMySQL = isMySQL;

db.compatibleILIKE = isPostgres ? "andWhereILike" : "andWhereLike";

module.exports = db;
