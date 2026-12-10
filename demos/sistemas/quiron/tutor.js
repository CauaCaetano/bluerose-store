// Quíron · link do tutor: só leitura (vacinas e próximos horários). Sem login: o endereço leva um código longo e imprevisível.
(function () {
  var box = document.getElementById('t');
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]; }); };
  var br = function (d) { return d ? String(d).slice(0, 10).split('-').reverse().join('/') : ''; };
  var hora = function (iso) { var d = new Date(iso); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); };
  var token = (location.hash || '').replace(/^#\/?/, '');
  var erro = function (t) { box.innerHTML = '<h1>Link não encontrado</h1><p>' + esc(t) + '</p>'; };
  if (!/^[0-9a-f]{64}$/.test(token)) return erro('Peça um link novo para a clínica.');
  var c = window.NEXO_NUVEM;
  fetch(c.url + '/rest/v1/rpc/quiron_link_tutor', { method: 'POST', headers: { apikey: c.chave, Authorization: 'Bearer ' + c.chave, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_token: token }) })
    .then(function (r) { return r.ok ? r.json() : Promise.reject(); })
    .then(function (d) {
      if (!d || !d.pets) return erro('Este link não vale mais. Peça um novo para a clínica.');
      document.title = 'Seus pets · ' + (d.clinica || 'Quíron');
      var h = '<h1>Olá, ' + esc(d.tutor || '') + '!</h1><p class="sub">' + esc(d.clinica || '') + (d.contato ? ' · ' + esc(d.contato) : '') + '</p>';
      if (!d.pets.length) h += '<p>Nenhum pet cadastrado ainda.</p>';
      d.pets.forEach(function (p) {
        h += '<section class="card" style="margin-top:14px"><h2>' + esc(p.nome) + '</h2><h3 style="margin:12px 0 4px;font-size:1rem">Vacinas</h3>';
        h += (p.vacinas && p.vacinas.length) ? p.vacinas.map(function (v) { return '<div class="lin"><span>' + esc(v.nome) + '<br><small class="sub">Aplicada em ' + esc(br(v.aplicada_em)) + '</small></span><span>' + (v.proxima_dose ? 'Próxima: <b>' + esc(br(v.proxima_dose)) + '</b>' : '') + '</span></div>'; }).join('') : '<p class="sub">Nenhuma vacina registrada.</p>';
        h += '<h3 style="margin:14px 0 4px;font-size:1rem">Próximos horários</h3>';
        h += (p.proximos && p.proximos.length) ? p.proximos.map(function (a) { return '<div class="lin"><span>' + esc(br(a.inicio)) + ' às ' + esc(hora(a.inicio)) + '</span><span>' + esc(a.servico || (a.tipo === 'banho' ? 'Banho' : 'Consulta')) + '</span></div>'; }).join('') : '<p class="sub">Nada marcado.</p>';
        h += '</section>';
      });
      h += '<p class="sub" style="margin-top:18px">Este link é só para você. Para marcar ou mudar um horário, fale com a clínica.</p>';
      box.innerHTML = h;
    })
    .catch(function () { erro('Não consegui abrir agora. Tente de novo em alguns minutos.'); });
})();
