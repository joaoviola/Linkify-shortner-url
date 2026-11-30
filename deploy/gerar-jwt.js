/**
 * Gera um JWT_SECRET forte.
 *
 *   node deploy/gerar-jwt.js
 *
 * Copie a saida para JWT_SECRET no .env (ou nas variaveis de ambiente do
 * painel). Guarde uma copia: trocar o valor desloga todos os usuarios.
 */
const crypto = require("node:crypto");

console.log(crypto.randomBytes(48).toString("hex"));
