/*
 * Blue Rose · pagar a mensalidade sem sair do app (21/12/2026).
 * Usado pela porta (base/porta.js, acesso vencido) e pelo bloco "Plano" (base/assinatura.js, dentro do sistema).
 * A lógica do Pix é a mesma de js/conta.js (Minha conta): ação 'pix' gera o QR Code, 'pix_conferir' a cada 5 s
 * pergunta se entrou; quando o pago_ate muda e o status fica 'ativa', o pagamento entrou.
 *
 *   BRPagar.pix(area, { chamar, produto, trocaDe, aoPagar(r), seguirFora })  → { parar() }
 *     chamar: função que fala com nexo-pagamentos e devolve Promise (porta: pagamentos; app: veltriaNuvem.pagamentos)
 *     seguirFora: continua conferindo mesmo com a área fora da tela (o Jano guarda o bloco entre um redesenho e outro)
 *   BRPagar.cartao({ chamar, produto, emailMp, teste, volta })  → abre o Mercado Pago (cartão, cobrança automática)
 *     volta: endereço do app para onde a pessoa volta depois do Mercado Pago. O back_url do servidor é sempre
 *     conta.html?volta=<id>; js/conta-pagina.js lê esta marca e devolve a pessoa ao app (ver lerVolta).
 *   BRPagar.vencimento(assinatura) → { fim, dias } quando a renovação depende da pessoa (Pix ou cancelada); senão null
 *   BRPagar.textoVence(dias, fim) → "Seu plano vence em 3 dias" etc.
 *   BRPagar.avisos: { pode(), estado(), pedir(), mostrar(titulo, corpo, { tag, url, icone }) }  (Notification API)
 *     + podePush(), inscrever(chaveVapidPublica, salvar)  (Web Push: o aviso chega com o app fechado; só o Jano por enquanto)
 * Nada aqui guarda dado de pagamento: só o id da assinatura e o endereço de volta, no próprio aparelho.
 */
(function () {
  'use strict';
  if (window.BRPagar) return;
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]; }); };
  var reais = function (v) { return Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); };
  var dataBR = function (s) { var p = String(s || '').slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : ''; };
  var hojeSP = function () { return new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10); };

  var CSS = '.brp{display:grid;gap:10px;justify-items:center;text-align:center;border:1px solid var(--brp-linha,rgba(127,127,127,.35));border-radius:12px;padding:14px 12px;margin-top:4px;background:var(--brp-fundo,#fff);color:var(--brp-texto,#1d2230);min-width:0}' +
    '.brp *{box-sizing:border-box}.brp p{margin:0;line-height:1.45}' +
    '.brp-valor{font-size:1.5rem;font-weight:700;letter-spacing:.01em}' +
    '.brp-qr{width:200px;height:200px;max-width:100%;image-rendering:pixelated;background:#fff;border-radius:8px;padding:6px;border:1px solid rgba(0,0,0,.12)}' +
    '.brp-mudo{font-size:.9rem;color:var(--brp-mudo,#4d5363)}' +
    '.brp-cod{display:grid;gap:4px;width:100%;text-align:left;font-size:.85rem;font-weight:600}' +
    '.brp-cod textarea{width:100%;min-height:72px;resize:none;border:1px solid rgba(127,127,127,.45);border-radius:8px;padding:8px;font:.8rem/1.35 ui-monospace,Consolas,monospace;color:#1d2230;background:#f6f5f1;overflow-wrap:anywhere;word-break:break-all}' +
    '.brp-bt{min-height:46px;width:100%;border:0;border-radius:10px;background:var(--brp-cor,#1d2230);color:var(--brp-cor-txt,#fff);font-family:inherit;font-weight:600;font-size:1rem;line-height:1.2;cursor:pointer;padding:0 14px}' +
    '.brp-bt:focus-visible{outline:3px solid #c9b37e;outline-offset:2px}.brp-bt[disabled]{opacity:.6;cursor:default}' +
    '.brp-estado{font-weight:600;font-size:.95rem}.brp-estado.ok{color:#14532d;background:#dcf3e3;border-radius:8px;padding:8px 10px;width:100%}' +
    '.brp-erro{color:#8f1d12;font-weight:600}' +
    '.brp-link{background:none;border:0;padding:0;font:inherit;font-weight:600;color:inherit;text-decoration:underline;text-underline-offset:3px;cursor:pointer}';
  function estilo() {
    if (document.getElementById('brp-css')) return;
    var s = document.createElement('style'); s.id = 'brp-css'; s.textContent = CSS; (document.head || document.documentElement).appendChild(s);
  }

  // ------------------------------------------------------------ Pix: QR Code e copia e cola na própria tela
  function pix(area, o) {
    estilo();
    var vivo = true, espera = null;
    var ctl = { parar: function () { vivo = false; clearTimeout(espera); espera = null; } };
    var fora = function () { return !vivo || (!o.seguirFora && !area.isConnected); };
    area.innerHTML = '<div class="brp"><p class="brp-mudo" role="status">Gerando o QR Code do Pix…</p></div>';
    var corpo = { acao: 'pix', produto: o.produto };
    if (o.trocaDe) corpo.troca_de = o.trocaDe;
    o.chamar(corpo).then(function (j) {
      if (!vivo) return;
      var b64 = /^[A-Za-z0-9+/=]+$/.test(j.qr_base64 || '') ? j.qr_base64 : '';
      var hora = new Date(j.expira), val = isNaN(hora) ? '' : hora.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
      area.innerHTML = '<div class="brp">' +
        '<p class="brp-valor">' + esc(reais(j.valor)) + '</p>' +
        (b64 ? '<img class="brp-qr" width="200" height="200" alt="QR Code do Pix de ' + esc(reais(j.valor)) + '" src="data:image/png;base64,' + b64 + '">' : '') +
        '<p class="brp-mudo">No celular: toque em <b>Copiar o código</b>, abra o app do banco e use <b>Pix copia e cola</b>. No computador: leia o QR Code com o app do banco.</p>' +
        '<label class="brp-cod">Pix copia e cola<textarea readonly rows="3" data-brp-cod>' + esc(j.qr_code) + '</textarea></label>' +
        '<button type="button" class="brp-bt" data-brp-copiar>Copiar o código</button>' +
        '<p class="brp-estado" role="status" aria-live="polite" data-brp-estado>Esperando o pagamento…' + (val ? ' O código vale até ' + esc(val) + '.' : '') + '</p>' +
        '<p class="brp-mudo">Pode deixar esta tela aberta: assim que o Pix entrar, o acesso é liberado sozinho.</p></div>';
      var campo = area.querySelector('[data-brp-cod]'), bc = area.querySelector('[data-brp-copiar]'), estado = area.querySelector('[data-brp-estado]');
      bc.onclick = function () {
        campo.select();
        var feito = function () { bc.textContent = 'Código copiado'; setTimeout(function () { bc.textContent = 'Copiar o código'; }, 2500); };
        var antigo = function () { try { document.execCommand('copy'); } catch (e) { /* segue */ } feito(); };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(j.qr_code).then(feito, antigo); else antigo();
      };
      try { bc.focus({ preventScroll: true }); } catch (e) { /* segue */ }
      var n = 0;
      (function conferir() {
        espera = setTimeout(function () {
          if (fora() || n++ > 360) return; // 30 minutos conferindo
          o.chamar({ acao: 'pix_conferir', id: j.id }).then(function (r) {
            if (fora()) return;
            if (!r || r.status !== 'ativa' || String(r.pago_ate || '') === String(j.pago_ate || '')) return conferir();
            vivo = false;
            estado.className = 'brp-estado ok';
            estado.textContent = 'Pagamento confirmado. Obrigado!' + (r.pago_ate ? ' Seu plano está pago até ' + dataBR(r.pago_ate) + '.' : '');
            bc.remove();
            if (o.aoPagar) o.aoPagar(r);
          }).catch(conferir);
        }, 5000);
      })();
    }).catch(function (x) {
      if (!vivo) return;
      area.innerHTML = '<div class="brp"><p class="brp-erro" role="alert">' + esc((x && x.message) || 'Não foi possível gerar o Pix agora.') + '</p><button type="button" class="brp-link" data-brp-de-novo>Tentar de novo</button></div>';
      area.querySelector('[data-brp-de-novo]').onclick = function () { ctl.parar(); var novo = pix(area, o); ctl.parar = novo.parar; };
    });
    return ctl;
  }

  // ------------------------------------------------------------ cartão: assinatura com cobrança automática no Mercado Pago
  var CHAVE_VOLTA = 'br-volta-pagamento';
  function guardaVolta(id, url) {
    try { localStorage.setItem(CHAVE_VOLTA, JSON.stringify({ id: String(id || ''), url: String(url || ''), t: Date.now() })); } catch (e) { /* sem armazenamento */ }
  }
  // só volta para dentro do próprio site, para a porta de um sistema (app/<id>/), e só nas 6 horas seguintes
  function lerVolta(id) {
    try {
      var v = JSON.parse(localStorage.getItem(CHAVE_VOLTA) || 'null');
      if (!v || (id && v.id !== id) || Date.now() - Number(v.t || 0) > 6 * 3600e3) return null;
      var u = new URL(v.url, location.href);
      if (u.origin !== location.origin || !/^\/app\/[a-z0-9-]+\/?$/.test(u.pathname)) return null;
      return u.origin + u.pathname;
    } catch (e) { return null; }
  }
  function esqueceVolta() { try { localStorage.removeItem(CHAVE_VOLTA); } catch (e) { /* segue */ } }
  function cartao(o) {
    var corpo = { acao: 'iniciar', produto: o.produto, email_mp: o.emailMp || '' };
    if (o.teste) corpo.teste = true;
    if (o.trocaDe) corpo.troca_de = o.trocaDe;
    return o.chamar(corpo).then(function (j) {
      if (o.volta) guardaVolta(j.id, o.volta);
      location.href = j.link;
      return j;
    }, function (x) {
      // o Mercado Pago recusa a assinatura quando o e-mail não é o da conta dele: diz o que conferir e o caminho que não depende disso
      if (/falar com o Mercado Pago/.test((x && x.message) || '')) x.message = 'O Mercado Pago não abriu a assinatura no cartão. Confira se o e-mail é o mesmo da sua conta do Mercado Pago. Se preferir, use Pagar com Pix: libera na hora e não precisa de conta lá.';
      throw x;
    });
  }

  // ------------------------------------------------------------ vencimento (só quando a renovação depende da pessoa)
  // Pix: vale até pago_ate, sem cobrança automática. Cancelada: acesso até o fim do período pago.
  // Cartão ativo e teste com cartão renovam sozinhos: sem aviso (a cobrança recusada já tem o aviso de pendência).
  function vencimento(a) {
    if (!a || a.brinde || !Number(a.valor)) return null;
    var fim = null;
    if (a.forma === 'pix' && a.status === 'ativa') fim = a.pago_ate;
    else if (a.status === 'cancelada') fim = [a.teste_ate, a.pago_ate].filter(Boolean).sort().pop();
    if (!fim) return null;
    var dias = Math.round((Date.parse(String(fim).slice(0, 10) + 'T12:00:00Z') - Date.parse(hojeSP() + 'T12:00:00Z')) / 864e5);
    return { fim: String(fim).slice(0, 10), dias: dias, pix: a.forma === 'pix', cancelada: a.status === 'cancelada' };
  }
  function textoVence(dias, fim) {
    if (dias > 1) return 'Seu plano vence em ' + dias + ' dias (' + dataBR(fim).slice(0, 5) + ').';
    if (dias === 1) return 'Seu plano vence amanhã. Renove para não parar.';
    if (dias === 0) return 'Seu plano vence hoje. Renove para não parar.';
    return 'Seu plano venceu em ' + dataBR(fim) + '. Renove para continuar usando.';
  }

  // ------------------------------------------------------------ avisos do sistema (Notification API)
  var avisos = {
    pode: function () { return 'Notification' in window && window.isSecureContext !== false; },
    estado: function () { return avisos.pode() ? Notification.permission : 'sem'; },
    // só chamado pelo botão "Avisar quando o plano vencer" (nunca sozinho ao abrir)
    pedir: function () {
      if (!avisos.pode()) return Promise.resolve('sem');
      try { var p = Notification.requestPermission(function (r) { return r; }); return p && p.then ? p : Promise.resolve(Notification.permission); } catch (e) { return Promise.resolve(Notification.permission); }
    },
    mostrar: function (titulo, corpo, op) {
      op = op || {};
      if (avisos.estado() !== 'granted') return Promise.resolve(false);
      var opc = { body: corpo, tag: op.tag || 'br-plano', icon: op.icone || undefined, badge: op.icone || undefined, data: { url: op.url || location.href } };
      // o service worker pode estar terminando de registrar quando o app abre: espera até 4 s por ele
      var sw = navigator.serviceWorker;
      var reg = !sw ? Promise.resolve(null) : Promise.race([sw.ready, new Promise(function (ok) { setTimeout(ok, 4000); }).then(function () { return sw.getRegistration(); })]);
      return reg.then(function (r) {
        if (r && r.showNotification) return r.showNotification(titulo, opc).then(function () { return true; });
        var n = new Notification(titulo, opc); n.onclick = function () { try { window.focus(); } catch (e) { /* segue */ } n.close(); }; return true;
      }).catch(function () { return false; });
    },
    // Web Push (21/12/2026): inscreve este aparelho para o aviso chegar com o app fechado (servidor: nexo-push-aviso).
    // chave: chave pública VAPID (base64url). salvar({ endpoint, p256dh, auth }) grava no banco e devolve Promise.
    // Só depois da permissão dada; nunca pede permissão sozinho. Devolve Promise<boolean>.
    podePush: function () { return avisos.pode() && 'serviceWorker' in navigator && 'PushManager' in window; },
    inscrever: function (chave, salvar) {
      if (!avisos.podePush() || avisos.estado() !== 'granted' || !chave || typeof salvar !== 'function') return Promise.resolve(false);
      var bytes = function (b64) { var s = String(b64).replace(/-/g, '+').replace(/_/g, '/'); s += '===='.slice(s.length % 4 || 4); var r = atob(s), u = new Uint8Array(r.length); for (var i = 0; i < r.length; i++) u[i] = r.charCodeAt(i); return u; };
      var igual = function (a, b) { if (!a || !b) return false; a = new Uint8Array(a); if (a.length !== b.length) return false; for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
      var k = bytes(chave), sw = navigator.serviceWorker;
      var reg = Promise.race([sw.ready, new Promise(function (ok) { setTimeout(ok, 6000); }).then(function () { return sw.getRegistration(); })]);
      return reg.then(function (r) {
        if (!r || !r.pushManager) return null;
        return r.pushManager.getSubscription().then(function (s) {
          if (s && igual(s.options && s.options.applicationServerKey, k)) return s;
          return (s ? s.unsubscribe().catch(function () {}) : Promise.resolve()).then(function () { return r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: k }); });
        });
      }).then(function (s) {
        if (!s) return false;
        var j = s.toJSON(), ks = j.keys || {};
        if (!j.endpoint || !ks.p256dh || !ks.auth) return false;
        return Promise.resolve(salvar({ endpoint: j.endpoint, p256dh: ks.p256dh, auth: ks.auth })).then(function () { return true; });
      }).catch(function () { return false; });
    }
  };

  window.BRPagar = { pix: pix, cartao: cartao, guardaVolta: guardaVolta, lerVolta: lerVolta, esqueceVolta: esqueceVolta, vencimento: vencimento, textoVence: textoVence, avisos: avisos, hoje: hojeSP, dataBR: dataBR };
})();
