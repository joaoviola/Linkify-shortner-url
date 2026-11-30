// log htmx on dev
// htmx.logAll();

// add text/html accept header to receive html instead of json for the requests
document.body.addEventListener("htmx:configRequest", function(evt) {
  evt.detail.headers["Accept"] = "text/html,*/*";
});

// abre e fecha o menu lateral no mobile.
// a alternativa só com CSS (checkbox + seletor de irmão) não dá semântica de
// botão nem estado para leitor de tela, e o foco não volta para o gatilho.
function toggleSidebar(open) {
  const body = document.body;
  const shouldOpen = open === undefined
    ? !body.classList.contains("sidebar-open")
    : !!open;

  body.classList.toggle("sidebar-open", shouldOpen);

  const trigger = document.querySelector(".topbar-menu");
  if (trigger) trigger.setAttribute("aria-expanded", String(shouldOpen));

  // ao fechar, devolve o foco para o botão que abriu
  if (!shouldOpen && trigger && document.activeElement && document.activeElement.closest(".sidebar")) {
    trigger.focus();
  }
}

// Página de espera: contagem regressiva e liberação do botão.
//
// O botão já existe no HTML como link normal, então sem JavaScript a página
// continua utilizável. Aqui ele é escondido durante a contagem e, no fim,
// revelado.
//
// Com "abrir em nova aba" ligado, o clique abre o destino em outra aba e ESTA
// página permanece aberta, com os anúncios carregados — é o que aumenta o tempo
// de exibição. Note que não há como forçar o foco de volta para esta aba: os
// navegadores bloqueiam isso há anos, e tentar seria inútil.
(function () {
  const contador = document.getElementById("wait-counter");
  const botao = document.getElementById("wait-continue");
  if (!contador || !botao) return;

  const total = Math.max(1, parseInt(contador.dataset.seconds, 10) || 7);
  const destino = contador.dataset.target;
  const novaAba = contador.dataset.newTab === "1";

  const numero = contador.querySelector(".wait-number");
  const barra = document.getElementById("wait-bar-fill");

  let restante = total;
  botao.classList.add("is-waiting");

  function pintar() {
    if (numero) numero.textContent = restante;
    if (barra) barra.style.width = ((total - restante) / total) * 100 + "%";
  }

  pintar();

  const timer = setInterval(function () {
    restante -= 1;

    if (restante > 0) {
      pintar();
      return;
    }

    clearInterval(timer);
    if (barra) barra.style.width = "100%";
    contador.classList.add("is-done");
    if (numero) numero.textContent = "0";

    const rotulo = contador.querySelector(".wait-label");
    if (rotulo) rotulo.textContent = "pronto";

    botao.classList.remove("is-waiting");
    botao.focus();
  }, 1000);

  if (novaAba) {
    botao.addEventListener("click", function (event) {
      // ainda contando: o clique não deve passar
      if (botao.classList.contains("is-waiting")) {
        event.preventDefault();
        return;
      }

      event.preventDefault();
      window.open(destino, "_blank", "noopener,noreferrer");

      // esta aba fica, com os anúncios na tela
      botao.textContent = "Abrir de novo";
      const aviso = document.createElement("p");
      aviso.className = "wait-message";
      aviso.textContent = "O site abriu em outra aba. Esta página pode ser fechada.";
      botao.parentNode.insertBefore(aviso, botao.nextSibling);
    });
  } else {
    botao.addEventListener("click", function (event) {
      if (botao.classList.contains("is-waiting")) event.preventDefault();
    });
  }
})();

// Libera um campo travado do painel de configurações.
//
// Campos como o domínio dos links começam somente leitura de propósito: uma
// alteração acidental ali faz todo link do site passar a exibir um endereço
// que não é seu, e o sintoma ("meu link não redireciona") não sugere a causa.
function destravarCampo(botao) {
  const caixa = botao.closest(".settings-locked");
  if (!caixa) return;

  const campo = caixa.querySelector("input");
  if (!campo) return;

  campo.removeAttribute("readonly");
  campo.focus();
  campo.select();

  caixa.dataset.locked = "0";
  botao.remove();
}

// aviso de cookies: mostra se ainda não foi aceito
(function () {
  const banner = document.getElementById("cookie-banner");
  if (!banner) return;
  try {
    if (localStorage.getItem("cookies-aceitos") !== "1") banner.hidden = false;
  } catch {
    // navegação privada pode bloquear o localStorage; nesse caso exibe sempre,
    // que é o comportamento conservador
    banner.hidden = false;
  }
})();

function aceitarCookies() {
  const banner = document.getElementById("cookie-banner");
  if (banner) banner.hidden = true;
  try {
    localStorage.setItem("cookies-aceitos", "1");
  } catch {
    // sem localStorage o aviso volta na próxima visita; nada a fazer
  }
}

// Esc fecha o menu
document.addEventListener("keydown", function(event) {
  if (event.key === "Escape" && document.body.classList.contains("sidebar-open")) {
    toggleSidebar(false);
  }
});

// navegar para outra página deve deixar o menu fechado
document.addEventListener("click", function(event) {
  const link = event.target.closest(".sidebar a[href]");
  if (link) document.body.classList.remove("sidebar-open");
});

// redirect to homepage
document.body.addEventListener("redirectToHomepage", function() {
  setTimeout(() => {
    window.location.replace("/");
  }, 1500);
});

// reset form if event is sent from the backend
function resetForm(id) {
  return function() {
    const form = document.getElementById(id);
    if (!form) return;
    form.reset();
  }
}
document.body.addEventListener("resetChangePasswordForm", resetForm("change-password"));
document.body.addEventListener("resetChangeEmailForm", resetForm("change-email"));

// an htmx extension to use the specifed params in the path instead of the query or body
htmx.defineExtension("path-params", {
  onEvent: function(name, evt) {
    if (name === "htmx:configRequest") {
      evt.detail.path = evt.detail.path.replace(/{([^}]+)}/g, function(_, param) {
        var val = evt.detail.parameters[param]
        delete evt.detail.parameters[param]
        return val === undefined ? "{" + param + "}" : encodeURIComponent(val)
      })
    }
  }
})

// find closest element
function closest(selector, elm) {
  let element = elm || this;

  while (element && element.nodeType === 1) {
    if (element.matches(selector)) {
      return element;
    }

    element = element.parentNode;
  }

  return null;
};

// get url query param
function getQueryParams() {
  const search = window.location.search.replace("?", "");
  const query = {};
  search.split("&").map(q => {
    const keyvalue = q.split("=");
    query[keyvalue[0]] = keyvalue[1];
  });
  return query;
}

// trim text
function trimText(selector, length) {
  const element = document.querySelector(selector);
  if (!element) return;
  let text = element.textContent;
  if (typeof text !== "string") return;
  text = text.trim();
  if (text.length > length) {
    element.textContent = text.split("").slice(0, length).join("") + "...";
  }
}

function formatDateHour(selector) {
  const element = document.querySelector(selector);
  if (!element) return;
  const dateString = element.dataset.date;
  if (!dateString) return;
  const date = new Date(dateString);
  element.textContent = date.getHours() + ":" + date.getMinutes();
}

// show QR code
function handleQRCode(element, id) {
  const dialog = document.getElementById(id || "link-dialog");
  if (!dialog) return;
  const dialogContent = dialog.querySelector(".content-wrapper");
  if (!dialogContent) return;

  const url = element.dataset.url;

  openDialog(dialog.id, "qrcode");
  dialogContent.textContent = "";

  // gerado com 400px para o download sair legível em material impresso;
  // o CSS reduz a exibição na tela
  new QRCode(dialogContent, {
    text: url,
    width: 400,
    height: 400,
    colorDark: "#000000",
    colorLight: "#ffffff",
    correctLevel: QRCode.CorrectLevel.H
  });

  // a biblioteca desenha num <canvas> e também num <img> de reserva; o canvas
  // é o que permite exportar o PNG
  const acoes = document.createElement("div");
  acoes.className = "qrcode-actions";

  const nome = "qrcode-" + url.split("/").filter(Boolean).pop() + ".png";

  const baixar = document.createElement("a");
  baixar.className = "button primary";
  baixar.textContent = "Baixar PNG";
  baixar.download = nome;
  baixar.href = "#";
  baixar.addEventListener("click", function (event) {
    const canvas = dialogContent.querySelector("canvas");
    if (!canvas) {
      // sem canvas (navegador antigo), a imagem de reserva ainda serve
      const img = dialogContent.querySelector("img");
      if (img && img.src) { baixar.href = img.src; return; }
      event.preventDefault();
      return;
    }
    baixar.href = canvas.toDataURL("image/png");
  });

  const legenda = document.createElement("p");
  legenda.className = "qrcode-url";
  legenda.textContent = url;

  acoes.appendChild(baixar);
  dialogContent.appendChild(legenda);
  dialogContent.appendChild(acoes);
}

// copy the link to clipboard
function handleCopyLink(element) {
  navigator.clipboard.writeText(element.dataset.url);
}

// copy the link and toggle copy button style
function handleShortURLCopyLink(element) {
  handleCopyLink(element);
  const clipboard = element.parentNode.querySelector(".clipboard") || closest(".clipboard", element);
  if (!clipboard || clipboard.classList.contains("copied")) return;
  clipboard.classList.add("copied");
  setTimeout(function() {
    clipboard.classList.remove("copied");
  }, 1000);
}

// open and close dialog
function openDialog(id, name) {
  const dialog = document.getElementById(id);
  if (!dialog) return;
  dialog.classList.add("open");
  if (name) {
    dialog.classList.add(name);
  }
}

function closeDialog() {
  const dialog = document.querySelector(".dialog");
  if (!dialog) return;
  while (dialog.classList.length > 0) {
    dialog.classList.remove(dialog.classList[0]);
  }
  dialog.classList.add("dialog");
}

window.addEventListener("click", function(event) {
  const dialog = document.querySelector(".dialog");
  if (dialog && event.target === dialog) {
    closeDialog();
  }
});

// handle navigation in the table of links
function setLinksLimit(event) {
  const buttons = Array.from(document.querySelectorAll("table .nav .limit button"));
  const limitInput = document.querySelector("#limit");
  if (!limitInput || !buttons || !buttons.length) return;
  limitInput.value = event.target.textContent;
  buttons.forEach(b => {
    b.disabled = b.textContent === event.target.textContent;
  });
}

function setLinksSkip(event, action) {
  const buttons = Array.from(document.querySelectorAll("table .nav .pagination button"));
  const limitElm = document.querySelector("#limit");
  const totalElm = document.querySelector("#total");
  const skipElm = document.querySelector("#skip");
  if (!buttons || !limitElm || !totalElm || !skipElm) return;
  const skip = parseInt(skipElm.value);
  const limit = parseInt(limitElm.value);
  const total = parseInt(totalElm.value);
  skipElm.value = action === "next" ? skip + limit : Math.max(skip - limit, 0);
  document.querySelectorAll(".pagination .next").forEach(elm => {
    elm.disabled = total <= parseInt(skipElm.value) + limit;
  });
  document.querySelectorAll(".pagination .prev").forEach(elm => {
    elm.disabled = parseInt(skipElm.value) <= 0;
  });
}

function updateLinksNav() {
  const totalElm = document.querySelector("#total");
  const skipElm = document.querySelector("#skip");
  const limitElm = document.querySelector("#limit");
  if (!totalElm || !skipElm || !limitElm) return;
  const total = parseInt(totalElm.value);
  const skip = parseInt(skipElm.value);
  const limit = parseInt(limitElm.value);
  document.querySelectorAll(".pagination .next").forEach(elm => {
    elm.disabled = total <= skip + limit;
  });
  document.querySelectorAll(".pagination .prev").forEach(elm => {
    elm.disabled = skip <= 0;
  });
}

function resetTableNav() {
  const totalElm = document.querySelector("#total");
  const skipElm = document.querySelector("#skip");
  const limitElm = document.querySelector("#limit");
  if (!totalElm || !skipElm || !limitElm) return;
  skipElm.value = 0;
  limitElm.value = 10;
  const total = parseInt(totalElm.value);
  const skip = parseInt(skipElm.value);
  const limit = parseInt(limitElm.value);
  document.querySelectorAll(".pagination .next").forEach(elm => {
    elm.disabled = total <= skip + limit;
  });
  document.querySelectorAll(".pagination .prev").forEach(elm => {
    elm.disabled = skip <= 0;
  });
  document.querySelectorAll("table .nav .limit button").forEach(b => {
    b.disabled = b.textContent === limit.toString();
  });
}

// tab click
function setTab(event, targetId) {
  const tabs = Array.from(closest("nav", event.target).children);
  tabs.forEach(function (tab) {
    tab.classList.remove("active");
  });
  if (targetId) {
    document.getElementById(targetId).classList.add("active");
  } else {
    event.target.classList.add("active");
  }
}

// show clear search button
function onSearchChange(event) {
  const clearButton = event.target.parentElement.querySelector("button.clear");
  if (!clearButton) return;
  clearButton.style.display = event.target.value.length > 0 ? "block" : "none";
}

function clearSeachInput(event) {
  event.preventDefault();
  const button = closest("button", event.target);
  const input = button.parentElement.querySelector("input");
  if (!input) return;
  input.value = "";
  button.style.display = "none";
  htmx.trigger("body", "reloadMainTable");
}

// detect if search inputs have value on load to show clear button
//
// Cada campo é tratado de forma independente e tolerante à ausência do botão.
// Antes, a função assumia que todo campo de busca tinha um "button.clear" ao
// lado e usava `return` entre os blocos. Na lista de links do usuário existe o
// campo #search mas não existe o botão (ele só existe nas tabelas do admin),
// então a função estourava na primeira linha. Sendo uma chamada de topo, o erro
// abortava o resto do arquivo — e a extensão "preload" do htmx, registrada mais
// abaixo, nunca chegava a existir.
function onSearchInputLoad() {
  ["search", "search_user", "search_domain"].forEach(function(id) {
    const input = document.getElementById(id);
    if (!input) return;

    const clearButton = input.parentElement && input.parentElement.querySelector("button.clear");
    if (!clearButton) return;

    clearButton.style.display = input.value.length > 0 ? "block" : "none";
  });
}

onSearchInputLoad();

// create user checkbox control
function canSendVerificationEmail() {
  const canSendVerificationEmail = !document.getElementById("create-user-verified").checked && !document.getElementById("create-user-banned").checked;
  const checkbox = document.getElementById("send-email-label");
  if (canSendVerificationEmail)
    checkbox.classList.remove("hidden");
  if (!canSendVerificationEmail && !checkbox.classList.contains("hidden"))
    checkbox.classList.add("hidden");
}

// htmx prefetch extension
// https://github.com/bigskysoftware/htmx-extensions/blob/main/src/preload/README.md
htmx.defineExtension("preload", {
  onEvent: function(name, event) {
    if (name !== "htmx:afterProcessNode") {
      return
    }
    var attr = function(node, property) {
      if (node == undefined) { return undefined }
      return node.getAttribute(property) || node.getAttribute("data-" + property) || attr(node.parentElement, property)
    }
    var load = function(node) {
      var done = function(html) {
        if (!node.preloadAlways) {
          node.preloadState = "DONE"
        }

        if (attr(node, "preload-images") == "true") {
          document.createElement("div").innerHTML = html
        }
      }

      return function() {
        if (node.preloadState !== "READY") {
          return
        }
        var hxGet = node.getAttribute("hx-get") || node.getAttribute("data-hx-get")
        if (hxGet) {
          htmx.ajax("GET", hxGet, {
            source: node,
            handler: function(elt, info) {
              done(info.xhr.responseText)
            }
          })
          return
        }
        if (node.getAttribute("href")) {
          var r = new XMLHttpRequest()
          r.open("GET", node.getAttribute("href"))
          r.onload = function() { done(r.responseText) }
          r.send()
        }
      }
    }
    var init = function(node) {
      if (node.getAttribute("href") + node.getAttribute("hx-get") + node.getAttribute("data-hx-get") == "") {
        return
      }
      if (node.preloadState !== undefined) {
        return
      }
      var on = attr(node, "preload") || "mousedown"
      const always = on.indexOf("always") !== -1
      if (always) {
        on = on.replace("always", "").trim()
      }
      node.addEventListener(on, function(evt) {
        if (node.preloadState === "PAUSE") {
          node.preloadState = "READY"
          if (on === "mouseover") {
            window.setTimeout(load(node), 100)
          } else {
            load(node)()
          }
        }
      })
      switch (on) {
        case "mouseover":
          node.addEventListener("touchstart", load(node))
          node.addEventListener("mouseout", function(evt) {
            if ((evt.target === node) && (node.preloadState === "READY")) {
              node.preloadState = "PAUSE"
            }
          })
          break

        case "mousedown":
          node.addEventListener("touchstart", load(node))
          break
      }
      node.preloadState = "PAUSE"
      node.preloadAlways = always
      htmx.trigger(node, "preload:init")
    }
    const parent = event.target || event.detail.elt;
    parent.querySelectorAll("[preload]").forEach(function(node) {
      init(node)
      node.querySelectorAll("a,[hx-get],[data-hx-get]").forEach(init)
    })
  }
})
/**
 * Mostra ou esconde a senha digitada.
 *
 * Usado nas telas de entrar e de criar conta. Fica aqui e não inline em cada
 * página porque os dois formulários voltam do servidor quando há erro, e um
 * listener registrado na carga inicial não alcançaria o formulário novo.
 */
function alternarSenha(botao, idDoCampo) {
  const campo = document.getElementById(idDoCampo);
  if (!campo) return;

  const escondida = campo.type === "password";
  campo.type = escondida ? "text" : "password";

  const icone = botao.querySelector(".material-symbols-outlined");
  if (icone) icone.textContent = escondida ? "visibility_off" : "visibility";

  botao.setAttribute("aria-label", escondida ? "Ocultar senha" : "Mostrar senha");
}
