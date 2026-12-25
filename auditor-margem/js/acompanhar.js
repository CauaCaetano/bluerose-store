/*
 * Acompanhamento das reclamações do Auditor de Margem. Guarda só neste navegador (localStorage), nunca envia nada.
 * Entra na lista o que a pessoa marcou: número da venda, anúncio, motivo, valor e data. Nenhum dado de comprador.
 */
(function (raiz, fab) { if (typeof module === 'object' && module.exports) module.exports = fab(); else raiz.AuditorAcompanhar = fab(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  // as gavetas sem dono, da primeira versão, são apagadas: não dá para saber de quem eram
  try { localStorage.removeItem('am-reclamacoes-1'); localStorage.removeItem('am-custos-1'); } catch (e) { /* sem armazenamento */ }
  // uma gaveta por conta: em computador dividido, quem entra com outra conta não vê a lista da primeira
  var CHAVE = '', CUSTOS = '', LIMITE = 2000;
  function usar(dono) { var d = String(dono || '').replace(/[^\w-]/g, ''); CHAVE = d ? 'am-reclamacoes-1:' + d : ''; CUSTOS = d ? 'am-custos-1:' + d : ''; }
  // só nestas regras a planilha de vendas prova que o valor voltou: a venda continua lá e o saldo negativo sumiu
  var PROVA = { cancelada_cobrada: 1, devolucao_saldo: 1, shopee_cancelado: 1 };
  function arred(x) { return Math.round(x * 100) / 100; }
  function id(a) { return [a.plat, a.venda, a.anuncio || '', a.regra].join('|'); }
  function achar(lista, k) { for (var i = 0; i < lista.length; i++) if (lista[i].id === k) return lista[i]; return null; }
  function marcar(lista, a, hoje) {
    if (achar(lista, id(a))) return lista;
    return [{ id: id(a), plat: a.plat, venda: String(a.venda), anuncio: a.anuncio || '', titulo: String(a.titulo || '').slice(0, 80), regra: a.regra, rotulo: a.rotulo, valor: arred(a.valor), voltou: 0, estado: 'esperando', desde: hoje, em: null, auto: false }].concat(lista).slice(0, LIMITE);
  }
  function mudar(lista, k, estado, hoje) {
    return lista.map(function (r) { return r.id !== k ? r : Object.assign({}, r, { estado: estado, voltou: estado === 'voltou' ? r.valor : 0, em: estado === 'esperando' ? null : hoje, auto: false }); });
  }
  function tirar(lista, k) { return lista.filter(function (r) { return r.id !== k; }); }
  // compara com uma planilha nova: devolve a lista atualizada e quantas voltaram agora
  function conferir(lista, res, hoje) {
    var tem = {}, ainda = {}, novas = 0, valor = 0;
    (res.vendas || []).forEach(function (v) { if (v.plat) tem[v.plat + '|' + v.id] = 1; });
    (res.achados || []).forEach(function (a) { ainda[id(a)] = a.valor; });
    var l = lista.map(function (r) {
      if (r.estado !== 'esperando' || !PROVA[r.regra] || !tem[r.plat + '|' + r.venda]) return r;
      var falta = ainda[r.id] || 0, volta = arred(r.valor - falta);
      if (falta > 0.05 || volta <= 0) return r;
      novas++; valor += r.valor;
      return Object.assign({}, r, { estado: 'voltou', voltou: r.valor, em: hoje, auto: true });
    });
    return { lista: l, novas: novas, valor: arred(valor) };
  }
  function resumo(lista) {
    var s = { n: lista.length, pedido: 0, voltou: 0, esperando: 0, negado: 0 };
    lista.forEach(function (r) { s.pedido += r.valor; if (r.estado === 'voltou') s.voltou += r.voltou || r.valor; else s[r.estado] += r.valor; });
    ['pedido', 'voltou', 'esperando', 'negado'].forEach(function (k) { s[k] = arred(s[k]); });
    return s;
  }
  function ler(k, vazio) { if (!k) return vazio; try { var v = JSON.parse(localStorage.getItem(k)); return v && typeof v === 'object' ? v : vazio; } catch (e) { return vazio; } }
  function guardar(k, v) { if (!k) return false; try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function lerLista() {
    var l = ler(CHAVE, []); if (!Array.isArray(l)) return [];
    return l.filter(function (r) { return r && typeof r.id === 'string' && isFinite(r.valor) && /^(esperando|voltou|negado)$/.test(r.estado); });
  }
  return { usar: usar, id: id, achar: achar, marcar: marcar, mudar: mudar, tirar: tirar, conferir: conferir, resumo: resumo,
    lerLista: lerLista, gravarLista: function (l) { return guardar(CHAVE, l); },
    lerCustos: function () { var c = ler(CUSTOS, null); return c && !Array.isArray(c) ? c : null; }, gravarCustos: function (c) { return guardar(CUSTOS, c); },
    apagarCustos: function () { try { localStorage.removeItem(CUSTOS); } catch (e) { /* sem armazenamento */ } },
    apagarLista: function () { try { localStorage.removeItem(CHAVE); } catch (e) { /* sem armazenamento */ } } };
});
