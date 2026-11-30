const { differenceInDays, addMinutes } = require("date-fns");
const { nanoid } = require("nanoid");
const passport = require("passport");
const { randomUUID } = require("node:crypto");
const bcrypt = require("bcryptjs");

const { ROLES } = require("../consts");
const settings = require("../settings");
const query = require("../queries");
const utils = require("../utils");
const redis = require("../redis");
const mail = require("../mail");
const env = require("../env");

const CustomError = utils.CustomError;

function authenticate(type, error, isStrict, redirect) {
  return function auth(req, res, next) {
    if (req.user) return next();

    passport.authenticate(type, (err, user, info) => {
      if (
        (err || info instanceof Error) &&
        type === "oidc"
      ) {
        return next(new CustomError("Falha na autenticação SSO.", 401));
      };

      if (err) return next(err);

      if (
        req.isHTML &&
        redirect &&
        ((!user && isStrict) ||
        (user && isStrict && !user.verified) ||
        (user && user.banned))
      ) {
        if (redirect === "page") {
          res.redirect("/logout");
          return;
        }
        if (redirect === "header") {
          res.setHeader("HX-Redirect", "/logout");
          res.send("NOT_AUTHENTICATED");
          return;
        }
      }
      
      if (!user && isStrict) {
        throw new CustomError(error, 401);
      }

      if (user && user.banned) {
        throw new CustomError("Seu acesso a este site foi bloqueado.", 403);
      }

      if (user && isStrict && !user.verified) {
        throw new CustomError("Seu e-mail ainda não foi confirmado. " +
          "Cadastre-se novamente para receber um novo link de verificação.", 400);
      }

      if (user) {
        res.locals.isAdmin = utils.isAdmin(user);
        req.user = {
          ...user,
          admin: utils.isAdmin(user)
        };

        // renew token if it's been at least one day since the token has been created
        // only do it for html page requests not api requests
        if (info?.exp && req.isHTML && redirect === "page") {
          const diff = Math.abs(differenceInDays(new Date(info.exp * 1000), new Date()));
          if (diff < 6) {
            const token = utils.signToken(user);
            utils.deleteCurrentToken(res);
            utils.setToken(res, token);
          }
        }
      }
      return next();
    })(req, res, next);
  }
}

const local = authenticate("local", "E-mail ou senha incorretos.", true, null);
const jwt = authenticate("jwt", "Acesso não autorizado.", true, "header");
const jwtPage = authenticate("jwt", "Acesso não autorizado.", true, "page");
const jwtLoose = authenticate("jwt", "Acesso não autorizado.", false, "header");
const jwtLoosePage = authenticate("jwt", "Acesso não autorizado.", false, "page");
const apikey = authenticate("localapikey", "Chave de API inválida.", false, null);
const oidc = authenticate("oidc", "Acesso não autorizado", true, "page");

function admin(req, res, next) {
  if (req.user.admin) return next();
  throw new CustomError("Acesso não autorizado", 401);
}

async function signup(req, res) {
  const salt = await bcrypt.genSalt(12);
  const password = await bcrypt.hash(req.body.password, salt);

  /**
   * Com SMTP configurado, a conta nasce pendente e só é liberada pelo link do
   * e-mail. Sem SMTP, nasce já ativa.
   *
   * O motivo é prático: o e-mail de confirmação é a única forma de ativar a
   * conta, então numa instalação sem servidor de e-mail a conta pendente
   * nunca sairia desse estado — e o cadastro era recusado em bloco, deixando
   * o site sem como receber usuário nenhum.
   *
   * A troca é consciente: sem confirmação, não há prova de que o endereço
   * informado pertence a quem se cadastrou. Para um serviço aberto ao
   * público o certo é configurar o SMTP; esta é a saída para quem ainda não
   * configurou, não o destino.
   */
  const confirmarPorEmail = mail.isEnabled();

  const user = await query.user.add(
    {
      email: req.body.email,
      password,
      // o formulário de criar conta pede o nome; sem gravá-lo aqui o campo
      // seria preenchido e descartado
      name: (req.body.name || "").trim() || null,
      verified: !confirmarPorEmail,
    },
    req.user
  );

  if (confirmarPorEmail) {
    await mail.verification(user);

    if (req.isHTML) {
      res.render("partials/auth/verify");
      return;
    }

    return res.status(201).send({ message: "Enviamos um e-mail de verificação." });
  }

  /**
   * Relê a conta para pegar o id.
   *
   * query.user.add devolve o que foi enviado ao banco, não a linha gravada —
   * e o id é gerado pelo banco. Assinar o token com esse retorno produzia um
   * JWT sem "sub", isto é, sem dizer de quem é a sessão: o cadastro
   * respondia 201, o cookie era gravado, e a pessoa continuava deslogada.
   */
  const criado = await query.user.find({ email: req.body.email });

  // conta já ativa: entra direto, sem obrigar a passar pela tela de entrar
  utils.setToken(res, utils.signToken(criado));

  if (req.isHTML) {
    res.setHeader("HX-Redirect", "/");
    res.send("");
    return;
  }

  return res.status(201).send({ token: utils.signToken(criado) });
}


async function createAdminUser(req, res) {
  const isThereAUser = await query.user.findAny();
  if (isThereAUser) {
    throw new CustomError("Não é possível criar o administrador: já existe um usuário cadastrado.", 400);
  }
  
  const salt = await bcrypt.genSalt(12);
  const password = await bcrypt.hash(req.body.password, salt);

  const user = await query.user.add({
    email: req.body.email, 
    password, 
    role: ROLES.ADMIN, 
    verified: true 
  });

  const token = utils.signToken(user);

  if (req.isHTML) {
    utils.setToken(res, token);
    res.render("partials/auth/welcome");
    return;
  }
  
  return res.status(201).send({ token });
}

function login(req, res) {
  const token = utils.signToken(req.user);

  if (req.isHTML) {
    utils.setToken(res, token);
    res.render("partials/auth/welcome");
    return;
  }
  
  return res.status(200).send({ token });
}

async function verify(req, res, next) {
  if (!req.params.verificationToken) return next();

  const user = await query.user.update(
    {
      verification_token: req.params.verificationToken,
      verification_expires: [">", utils.dateToUTC(new Date())]
    },
    {
      verified: true,
      verification_token: null,
      verification_expires: null
    }
  );
  
  if (user) {
    const token = utils.signToken(user);
    utils.deleteCurrentToken(res);
    utils.setToken(res, token);
    res.locals.token_verified = true;
    req.cookies.token = token;
  }
  
  return next();
}

async function changePassword(req, res) {
  const isMatch = await bcrypt.compare(req.body.currentpassword, req.user.password);
  if (!isMatch) {
    const message = "A senha atual está incorreta.";
    res.locals.errors = { currentpassword: message };
    throw new CustomError(message, 401);
  }

  const salt = await bcrypt.genSalt(12);
  const newpassword = await bcrypt.hash(req.body.newpassword, salt);
  
  const user = await query.user.update({ id: req.user.id }, { password: newpassword });
  
  if (!user) {
    throw new CustomError("Não foi possível alterar a senha. Tente novamente mais tarde.");
  }

  if (req.isHTML) {
    res.setHeader("HX-Trigger-After-Swap", "resetChangePasswordForm");
    res.render("partials/settings/change_password", {
      success: "Senha alterada."
    });
    return;
  }
  
  return res
    .status(200)
    .send({ message: "Sua senha foi alterada com sucesso." });
}

async function generateApiKey(req, res) {
  const apikey = nanoid(40);
  
  if (env.REDIS_ENABLED) {
    redis.remove.user(req.user);
  }
  
  const user = await query.user.update({ id: req.user.id }, { apikey });
  
  if (!user) {
    throw new CustomError("Não foi possível gerar a chave de API. Tente novamente mais tarde.");
  }

  if (req.isHTML) {
    res.render("partials/settings/apikey", {
      user: { apikey },
    });
    return;
  }
  
  return res.status(201).send({ apikey });
}

async function resetPassword(req, res) {
  const user = await query.user.update(
    { email: req.body.email },
    {
      reset_password_token: randomUUID(),
      reset_password_expires: utils.dateToUTC(addMinutes(new Date(), 30))
    }
  );

  if (user) {
    mail.resetPasswordToken(user).catch(error => {
      console.error("Send reset-password token email error:\n", error);
    });
  }

  if (req.isHTML) {
    res.render("partials/reset_password/request_form", {
      message: "Se o e-mail estiver cadastrado, enviaremos um link para redefinir a senha."
    });
    return;
  }
  
  return res.status(200).send({
    message: "Se o e-mail estiver cadastrado, enviamos um link para redefinir a senha."
  });
}

async function newPassword(req, res) {
  const { new_password, reset_password_token } = req.body;

  const salt = await bcrypt.genSalt(12);
  const password = await bcrypt.hash(req.body.new_password, salt);
  
  const user = await query.user.update(
    {
      reset_password_token,
      reset_password_expires: [">", utils.dateToUTC(new Date())]
    },
    { 
      reset_password_expires: null, 
      reset_password_token: null,
      password,
    }
  );

  if (!user) {
    throw new CustomError("Não foi possível definir a senha. Tente novamente mais tarde.");
  }

  res.render("partials/reset_password/new_password_success");
}

async function changeEmailRequest(req, res) {
  const { email, password } = req.body;
  
  const isMatch = await bcrypt.compare(password, req.user.password);
  
  if (!isMatch) {
    const error = "Senha incorreta.";
    res.locals.errors = { password: error };
    throw new CustomError(error, 401);
  }
  
  const user = await query.user.find({ email });
  
  if (user) {
    const error = "Não é possível usar este e-mail.";
    res.locals.errors = { email: error };
    throw new CustomError(error, 400);
  }
  
  const updatedUser = await query.user.update(
    { id: req.user.id },
    {
      change_email_address: email,
      change_email_token: randomUUID(),
      change_email_expires: utils.dateToUTC(addMinutes(new Date(), 30))
    }
  );
  
  if (updatedUser) {
    await mail.changeEmail({ ...updatedUser, email });
  }

  const message = "Enviamos um link de verificação para o e-mail informado."
  
  if (req.isHTML) {
    res.setHeader("HX-Trigger-After-Swap", "resetChangeEmailForm");
    res.render("partials/settings/change_email", {
      success: message
    });
    return;
  }
  
  return res.status(200).send({ message });
}

async function changeEmail(req, res, next) {
  const changeEmailToken = req.params.changeEmailToken;
  
  if (changeEmailToken) {
    const foundUser = await query.user.find({
      change_email_token: changeEmailToken,
      change_email_expires: [">", utils.dateToUTC(new Date())]
    });
  
    if (!foundUser) return next();
  
    const user = await query.user.update(
      { id: foundUser.id },
      {
        change_email_token: null,
        change_email_expires: null,
        change_email_address: null,
        email: foundUser.change_email_address
      }
    );
  
    if (user) {
      const token = utils.signToken(user);
      utils.deleteCurrentToken(res);
      utils.setToken(res, token);
      res.locals.token_verified = true;
      req.cookies.token = token;
    }
  }
  return next();
}

function featureAccess(features, redirect) {
  return function(req, res, next) {
    for (let i = 0; i < features.length; ++i) {
      // Uma função é avaliada a cada requisição. Isso é o que permite a um
      // interruptor do painel do admin valer na hora: passar o valor direto
      // congelaria a decisão no momento em que o arquivo de rotas é carregado.
      const enabled = typeof features[i] === "function" ? features[i]() : features[i];
      if (!enabled) {
        if (redirect) {
          return res.redirect("/");
        } else {
          throw new CustomError("Requisição não permitida.", 400);
        }
      } 
    }
    next();
  }
}

function featureAccessPage(features) {
  return featureAccess(features, true);
}

/**
 * Decide, a cada requisição, se encurtar exige login.
 *
 * Antes a escolha entre jwt e jwtLoose era feita na montagem das rotas, lendo a
 * variável de ambiente uma única vez. Com a opção no painel do admin, a decisão
 * precisa ser tomada no momento da requisição.
 */
function anonymousLinks(req, res, next) {
  if (settings.get("allow_anonymous_links")) {
    return jwtLoose(req, res, next);
  }
  return jwt(req, res, next);
}

module.exports = {
  admin,
  anonymousLinks,
  apikey,
  changeEmail,
  changeEmailRequest,
  changePassword,
  createAdminUser,
  featureAccess,
  featureAccessPage,
  generateApiKey,
  jwt,
  jwtLoose,
  jwtLoosePage,
  jwtPage,
  local,
  login,
  newPassword,
  oidc,
  resetPassword,
  signup,
  verify,
}
