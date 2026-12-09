(function () {
  'use strict';
  var f = document.getElementById('form-rntrc'), q = document.getElementById('q'),
      msg = document.getElementById('msg'), res = document.getElementById('res'), tb = document.getElementById('tab-res');
  var cache = {};
  function dig(s) { return String(s).replace(/\D/g, ''); }
  function mask(d) {
    if (d.length <= 9) return d;
    d = d.slice(0, 14);
    var o = d.slice(0, 2) + '.' + d.slice(2, 5);
    if (d.length > 5) o += '.' + d.slice(5, 8);
    if (d.length > 8) o += '/' + d.slice(8, 12);
    if (d.length > 12) o += '-' + d.slice(12);
    return o;
  }
  function cnpjFmt(d) { return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5'); }
  function data(iso) { var m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(iso || ''); return m ? m[3] + '/' + m[2] + '/' + m[1] : 'não informada'; }
  function get(path) {
    if (cache[path]) return cache[path];
    cache[path] = fetch(path).then(function (r) {
      if (r.status === 404) return {};
      if (!r.ok) throw new Error('http ' + r.status);
      return r.json();
    });
    cache[path].catch(function () { delete cache[path]; });
    return cache[path];
  }
  function status(t) { msg.textContent = t; }
  function linha(k, v, forte) {
    var tr = document.createElement('tr'), th = document.createElement('th'), td = document.createElement('td');
    th.scope = 'row'; th.textContent = k; td.textContent = v;
    if (forte) td.style.fontWeight = '700';
    tr.appendChild(th); tr.appendChild(td); tb.appendChild(tr);
  }
  function mostrar(cnpj, r) {
    tb.textContent = '';
    var sit = r[2] === 'A' ? 'ATIVO' : r[2] === 'P' ? 'PENDENTE' : r[2];
    linha('Razão social', r[0], true);
    linha('CNPJ', cnpjFmt(cnpj));
    linha('RNTRC', r[1]);
    linha('Situação', sit, true);
    linha('Data da situação', data(r[3]));
    linha('Categoria', r[4] === 'E' ? 'ETC (empresa de transporte rodoviário de cargas)' : 'CTC (cooperativa de transporte de cargas)');
    linha('Município/UF', r[5] + '/' + r[6]);
    linha('Primeiro cadastro', data(r[7]));
    res.hidden = false;
    status('Registro encontrado.');
  }
  function buscar(d) {
    status('Consultando...');
    res.hidden = true;
    var p;
    if (d.length === 14) {
      p = Promise.resolve(d);
    } else {
      p = get('dados/r/' + d.slice(4, 7) + '.json').then(function (m) { return m[d] || null; });
    }
    p.then(function (cnpj) {
      if (!cnpj) return null;
      return get('dados/c/' + cnpj.slice(0, 3) + '.json').then(function (m) {
        var r = m[cnpj.slice(3)];
        return r ? [cnpj, r] : null;
      });
    }).then(function (x) {
      if (x) { mostrar(x[0], x[1]); return; }
      status('Não encontramos esse número na base de transportadoras (ETC e CTC) da ANTT. Pode ser autônomo (TAC, que não consta aqui), registro novo ou número digitado errado. Confira na consulta oficial da ANTT.');
    }).catch(function () { status('Não foi possível carregar os dados agora. Tente de novo em instantes ou use a consulta oficial da ANTT.'); });
  }
  q.addEventListener('input', function () { q.value = mask(dig(q.value)); });
  f.addEventListener('submit', function (e) {
    e.preventDefault();
    var d = dig(q.value);
    if (d.length !== 9 && d.length !== 14) { status('Digite o CNPJ com 14 números ou o RNTRC com 9 números.'); res.hidden = true; return; }
    buscar(d);
  });
})();
