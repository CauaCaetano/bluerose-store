/*
 * Painel do Radar RJ (contas com plano Carteira, Pro ou Escritório). Só a chave publishable no front-end: tudo passa pela
 * conta do usuário (BR_CONTA) e é limitado no banco por RLS, triggers e funções (limites de CNPJs, destinatários, CSV e webhook).
 */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var plano = null, cnpjs = [], verSegredo = false, segredo = '';
  var MAX_LISTA = 300;

  function msg(id, t, erro, ok) { var m = $(id); if (!m) return; m.textContent = t || ''; m.className = 'status' + (erro ? ' erro' : ok ? ' ok' : ''); }
  function el(tag, txt, cls) { var e = document.createElement(tag); if (txt != null) e.textContent = txt; if (cls) e.className = cls; return e; }
  function erroTxt(e) { return (e && e.message) || 'Não consegui agora. Tente de novo em instantes.'; }
  function sb() { return window.BR_CONTA.sb(); }
  function fmtCnpj(c) { return /^\d{14}$/.test(c) ? c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : c; }
  function fmtData(i) { try { return new Date(i).toLocaleDateString('pt-BR'); } catch (e) { return ''; } }

  // ---------------------------------------------------------------- CSV (separador ; e BOM para abrir certo no Excel; sem fórmula)
  function celula(v) {
    var s = v == null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }
  function baixar(nome, cab, linhas) {
    var txt = '﻿' + [cab.map(celula).join(';')].concat(linhas.map(function (l) { return l.map(celula).join(';'); })).join('\r\n');
    var url = URL.createObjectURL(new Blob([txt], { type: 'text/csv;charset=utf-8' }));
    var a = el('a'); a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 20000);
  }

  // ---------------------------------------------------------------- plano
  function carregarPlano() {
    return sb().then(function (c) { return c.rpc('radar_rj_meu_plano'); }).then(function (r) {
      if (r.error) throw r.error;
      plano = r.data || { ativo: false };
      return plano;
    });
  }
  function desenharPlano() {
    $('p-sem-plano').hidden = !!plano.ativo;
    $('p-ativo').hidden = !plano.ativo;
    if (!plano.ativo) return;
    $('p-plano').textContent = plano.nome;
    $('p-uso').textContent = plano.usados_cnpjs + ' de ' + plano.max_cnpjs + ' CNPJs na carteira. ' + plano.usados_destinatarios + ' de ' + plano.max_destinatarios + (plano.max_destinatarios === 1 ? ' destinatário.' : ' destinatários.');
    $('p-csv-carteira').disabled = !plano.csv; $('p-csv-alertas').disabled = !plano.csv;
    $('p-csv-nota').textContent = plano.csv ? '' : 'A exportação em CSV é dos planos Pro e Escritório.';
    $('p-wh-bloq').hidden = !!plano.webhook; $('p-wh-aberto').hidden = !plano.webhook;
  }
  function atualizarUso() { return carregarPlano().then(desenharPlano); }

  // ---------------------------------------------------------------- carteira
  function carregarCarteira() {
    var todos = [];
    function pagina(de) {
      return sb().then(function (c) { return c.from('radar_rj_carteira').select('id,cnpj,criado').order('criado', { ascending: false }).order('id', { ascending: false }).range(de, de + 999); })
        .then(function (r) {
          if (r.error) throw r.error;
          todos = todos.concat(r.data || []);
          return (r.data || []).length === 1000 ? pagina(de + 1000) : todos;
        });
    }
    return pagina(0).then(function (t) { cnpjs = t; desenharCarteira(); });
  }
  function desenharCarteira() {
    var f = $('p-filtro').value.replace(/\D/g, ''), corpo = $('p-lista'); corpo.textContent = '';
    var ls = f ? cnpjs.filter(function (x) { return x.cnpj.indexOf(f) >= 0; }) : cnpjs;
    ls.slice(0, MAX_LISTA).forEach(function (x) {
      var tr = el('tr'); tr.appendChild(el('td', fmtCnpj(x.cnpj), 'nw')); tr.appendChild(el('td', fmtData(x.criado), 'nw'));
      var td = el('td'), b = el('button', 'Remover', 'btn btn-ghost bt-peq'); b.type = 'button';
      b.addEventListener('click', function () {
        b.disabled = true;
        sb().then(function (c) { return c.from('radar_rj_carteira').delete().eq('id', x.id); })
          .then(function (r) { if (r.error) throw r.error; return Promise.all([carregarCarteira(), atualizarUso()]); })
          .catch(function (e) { b.disabled = false; msg('p-cnpj-st', erroTxt(e), true); });
      });
      td.appendChild(b); tr.appendChild(td); corpo.appendChild(tr);
    });
    $('p-lista-nota').textContent = ls.length > MAX_LISTA ? 'Mostrando ' + MAX_LISTA + ' de ' + ls.length + '. Use a busca para achar um CNPJ.' : (ls.length ? '' : (f ? 'Nenhum CNPJ com esse trecho.' : 'A carteira está vazia.'));
  }
  function adicionarCnpjs(ev) {
    ev.preventDefault();
    var lista = $('p-cnpjs').value.split(/[\n,;]+/).map(function (x) { return x.trim(); }).filter(Boolean);
    if (!lista.length) { msg('p-cnpj-st', 'Cole ao menos um CNPJ.', true); return; }
    if (lista.length > 5000) { msg('p-cnpj-st', 'Envie até 5.000 linhas por vez.', true); return; }
    var bt = ev.target.querySelector('button'); bt.disabled = true; msg('p-cnpj-st', 'Enviando…');
    sb().then(function (c) { return c.rpc('radar_rj_carteira_importar', { p_cnpjs: lista }); })
      .then(function (r) {
        if (r.error) throw r.error;
        var d = r.data || {}, partes = [d.inseridos + ' adicionado(s)'];
        if (d.repetidos) partes.push(d.repetidos + ' já estava(m) na carteira ou repetido(s)');
        if (d.invalidos) partes.push(d.invalidos + ' inválido(s)');
        if (d.acima_do_limite) partes.push(d.acima_do_limite + ' acima do limite de ' + d.limite + ' do plano');
        msg('p-cnpj-st', partes.join('; ') + '.', !!(d.acima_do_limite || d.invalidos) && !d.inseridos, !!d.inseridos);
        if (d.inseridos) $('p-cnpjs').value = '';
        return Promise.all([carregarCarteira(), atualizarUso()]);
      })
      .catch(function (e) { msg('p-cnpj-st', erroTxt(e), true); })
      .then(function () { bt.disabled = false; });
  }
  function exportar(qual) {
    var bt = $(qual === 'carteira' ? 'p-csv-carteira' : 'p-csv-alertas'); bt.disabled = true; msg('p-msg', 'Gerando o arquivo…');
    sb().then(function (c) { return qual === 'carteira' ? c.rpc('radar_rj_exportar_carteira') : c.rpc('radar_rj_exportar_alertas', { p_dias: 90 }); })
      .then(function (r) {
        if (r.error) throw r.error;
        var d = r.data || [], hoje = new Date().toISOString().slice(0, 10);
        if (qual === 'carteira') baixar('radar-rj-carteira-' + hoje + '.csv', ['CNPJ', 'Razão social', 'Rótulo', 'Adicionado em'], d.map(function (x) { return [fmtCnpj(x.cnpj), x.razao_social, x.rotulo, x.adicionado_em]; }));
        else baixar('radar-rj-alertas-' + hoje + '.csv', ['Data', 'UF', 'Tribunal', 'Evento', 'Empresa', 'CNPJ', 'Processo', 'Link'], d.map(function (x) { return [x.data, x.uf, x.tribunal, x.tipo_evento, x.empresa, fmtCnpj(x.cnpj), x.processo, x.link]; }));
        msg('p-msg', d.length + ' linha(s) no arquivo.', false, true);
      })
      .catch(function (e) { msg('p-msg', erroTxt(e), true); })
      .then(function () { bt.disabled = !plano.csv; });
  }

  // ---------------------------------------------------------------- destinatários
  function carregarDest() {
    return sb().then(function (c) { return c.from('radar_rj_destinatarios').select('id,email,status,confirmado_em').order('id'); }).then(function (r) {
      if (r.error) throw r.error;
      var corpo = $('p-dest-lista'); corpo.textContent = '';
      (r.data || []).forEach(function (d) {
        var tr = el('tr'); tr.appendChild(el('td', d.email));
        tr.appendChild(el('td', d.status === 'descadastrado' ? 'Descadastrado pelo próprio destinatário' : d.confirmado_em ? 'Confirmado' : 'Aguardando confirmação por e-mail'));
        var td = el('td');
        if (d.status === 'ativo') {
          var b = el('button', 'Remover', 'btn btn-ghost bt-peq'); b.type = 'button';
          b.addEventListener('click', function () {
            b.disabled = true;
            sb().then(function (c) { return c.from('radar_rj_destinatarios').delete().eq('id', d.id); })
              .then(function (x) { if (x.error) throw x.error; return Promise.all([carregarDest(), atualizarUso()]); })
              .catch(function (e) { b.disabled = false; msg('p-dest-st', erroTxt(e), true); });
          });
          td.appendChild(b);
        }
        tr.appendChild(td); corpo.appendChild(tr);
      });
      if (!(r.data || []).length) { var t = el('tr'), c1 = el('td', 'Nenhum destinatário ainda. Sem destinatário confirmado, nenhum e-mail sai.'); c1.colSpan = 3; t.appendChild(c1); corpo.appendChild(t); }
    });
  }
  function adicionarDest(ev) {
    ev.preventDefault();
    var email = $('p-email').value.trim(), bt = ev.target.querySelector('button'); bt.disabled = true; msg('p-dest-st', 'Salvando…');
    sb().then(function (c) { return c.auth.getUser().then(function (u) { return c.from('radar_rj_destinatarios').insert({ usuario: u.data.user.id, email: email }); }); })
      .then(function (r) {
        if (r.error) throw (r.error.code === '23505' ? new Error('Este e-mail já está na lista.') : r.error);
        $('p-email').value = ''; msg('p-dest-st', 'Adicionado. Se não for o e-mail do seu login, ele recebe um link para confirmar.', false, true);
        return Promise.all([carregarDest(), atualizarUso()]);
      })
      .catch(function (e) { msg('p-dest-st', erroTxt(e), true); })
      .then(function () { bt.disabled = false; });
  }
  function usarMeuEmail() {
    sb().then(function (c) { return c.auth.getUser(); }).then(function (u) { if (u.data && u.data.user) $('p-email').value = u.data.user.email || ''; });
  }

  // ---------------------------------------------------------------- webhook (Escritório)
  function carregarWebhook() {
    if (!plano.webhook) return Promise.resolve();
    return sb().then(function (c) { return c.from('radar_rj_contas').select('webhook_url,webhook_segredo,webhook_ativo,webhook_ultimo_em,webhook_ultimo_status,webhook_falhas').maybeSingle(); })
      .then(function (r) {
        if (r.error) throw r.error;
        var d = r.data;
        $('p-wh-url').value = d && d.webhook_url ? d.webhook_url : '';
        $('p-wh-ativo').checked = d ? !!d.webhook_ativo || !d.webhook_url : true;
        segredo = d && d.webhook_segredo ? d.webhook_segredo : '';
        $('p-wh-seg').hidden = !(d && d.webhook_url);
        desenharSegredo();
        var u = '';
        if (d && d.webhook_url) {
          u = d.webhook_ultimo_em ? 'Última tentativa: ' + new Date(d.webhook_ultimo_em).toLocaleString('pt-BR') + ' (' + d.webhook_ultimo_status + ').' : 'Nenhuma chamada ainda.';
          if (!d.webhook_ativo) u += ' O webhook está desligado' + (d.webhook_falhas >= 20 ? ' depois de 20 falhas seguidas. Corrija a URL e ligue de novo.' : '.');
        }
        $('p-wh-ultimo').textContent = u;
      });
  }
  function desenharSegredo() { $('p-wh-segredo').textContent = segredo ? (verSegredo ? segredo : '••••••••••••••••••••') : ''; $('p-wh-ver').textContent = verSegredo ? 'Ocultar' : 'Mostrar'; }
  function salvarWebhook(ev) {
    ev.preventDefault();
    var url = $('p-wh-url').value.trim(), bt = ev.target.querySelector('button'); bt.disabled = true; msg('p-wh-st', 'Salvando…');
    sb().then(function (c) { return c.rpc('radar_rj_webhook_salvar', { p_url: url, p_ativo: $('p-wh-ativo').checked }); })
      .then(function (r) { if (r.error) throw r.error; msg('p-wh-st', 'Webhook salvo.', false, true); return carregarWebhook(); })
      .catch(function (e) { msg('p-wh-st', erroTxt(e), true); })
      .then(function () { bt.disabled = false; });
  }
  function removerWebhook() {
    sb().then(function (c) { return c.rpc('radar_rj_webhook_remover'); })
      .then(function (r) { if (r.error) throw r.error; msg('p-wh-st', 'Webhook removido.', false, true); return carregarWebhook(); })
      .catch(function (e) { msg('p-wh-st', erroTxt(e), true); });
  }
  function novoSegredo() {
    if (!window.confirm('Gerar um novo segredo? O atual deixa de valer e o seu sistema precisa do novo para conferir as chamadas.')) return;
    sb().then(function (c) { return c.rpc('radar_rj_webhook_novo_segredo'); })
      .then(function (r) { if (r.error) throw r.error; verSegredo = true; return carregarWebhook(); })
      .catch(function (e) { msg('p-wh-st', erroTxt(e), true); });
  }

  // ---------------------------------------------------------------- início
  function abrir() {
    msg('p-msg', 'Conferindo a sua assinatura…');
    return carregarPlano().then(function () {
      $('p-entrar-bloco').hidden = true; msg('p-msg', '');
      desenharPlano();
      if (plano.ativo) return Promise.all([carregarCarteira(), carregarDest(), carregarWebhook()]);
    }).catch(function (e) { msg('p-msg', erroTxt(e), true); });
  }
  function iniciar() {
    if (!window.BR_CONTA) { msg('p-msg', 'Não consegui carregar a sua conta agora. Recarregue a página.', true); return; }
    $('p-entrar').addEventListener('click', function () {
      window.BR_CONTA.exigirLogin('Entre na conta usada para assinar o Radar RJ.').then(abrir).catch(function (e) { msg('p-msg', erroTxt(e), true); });
    });
    $('p-form-cnpj').addEventListener('submit', adicionarCnpjs);
    $('p-filtro').addEventListener('input', desenharCarteira);
    $('p-csv-carteira').addEventListener('click', function () { exportar('carteira'); });
    $('p-csv-alertas').addEventListener('click', function () { exportar('alertas'); });
    $('p-form-dest').addEventListener('submit', adicionarDest);
    $('p-meu-email').addEventListener('click', usarMeuEmail);
    $('p-form-wh').addEventListener('submit', salvarWebhook);
    $('p-wh-remover').addEventListener('click', removerWebhook);
    $('p-wh-ver').addEventListener('click', function () { verSegredo = !verSegredo; desenharSegredo(); });
    $('p-wh-novo').addEventListener('click', novoSegredo);
    if (window.BR_CONTA.sessao()) abrir();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
