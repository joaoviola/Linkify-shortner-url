/**
 * Ponto de entrada para HOSPEDAGEM COMPARTILHADA (cPanel, Plesk, CloudLinux
 * "Setup Node.js App"), que roda Node sob o Phusion Passenger.
 *
 * O Passenger procura por "app.js" na raiz do projeto por convencao, entao
 * este arquivo existe apenas para adaptar o ambiente e delegar para o servidor
 * real em server/server.js. Nenhuma funcionalidade e alterada.
 *
 * Em VPS nao use este arquivo: rode "npm start" (ou pm2/systemd), que executa
 * server/server.js diretamente.
 */

// O painel normalmente nao define NODE_ENV. Sem ele o Express fica em modo
// development (sem cache de views, stack traces expostas).
if (!process.env.NODE_ENV) {
  process.env.NODE_ENV = "production";
}

// O Passenger pode exportar PORT como caminho de socket Unix em vez de numero.
// A validacao de ambiente do Kutt (envalid) exige um numero e abortaria o boot.
// O Passenger ignora a porta passada para app.listen() e usa o proprio socket,
// portanto descartar um valor nao numerico aqui e seguro.
if (process.env.PORT && !/^\d+$/.test(process.env.PORT)) {
  delete process.env.PORT;
}

// Garante que caminhos relativos (db/data, custom/, static/) resolvam a partir
// da raiz do projeto, e nao do diretorio de onde o Passenger foi iniciado.
process.chdir(__dirname);

require("./server/server.js");
