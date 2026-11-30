const { Router } = require("express");

const dominio = require("../dominio");

const router = Router();

/**
 * Além de servir como health check, esta rota é o que prova que um domínio
 * aponta para ESTA instalação: o cabeçalho carrega a identidade derivada do
 * JWT_SECRET, e server/dominio.js compara. Sem isso, qualquer servidor que
 * respondesse 200 passaria pela verificação.
 */
router.get("/", (_, res) => {
  res.set("X-Linkify-Install", dominio.IDENTIDADE);
  res.send("OK");
});

module.exports = router;
