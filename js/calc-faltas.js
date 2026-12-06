// calculadora de horários vagos (página /calculadora-prejuizo-horarios-vagos)
(function () {
  var f = document.getElementById('calc-faltas'); if (!f) return;
  var brl = function (v) { return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }); };
  var num = function (id) { var v = parseFloat(String(document.getElementById(id).value).replace(',', '.')); return isFinite(v) && v > 0 ? v : 0; };
  function calc() {
    var faltas = num('cf-faltas'), valor = num('cf-valor');
    var mes = faltas * valor, ano = mes * 12;
    document.getElementById('cf-mes').textContent = brl(mes);
    document.getElementById('cf-ano').textContent = brl(ano);
    var pl = document.getElementById('cf-plano');
    if (mes > 0) {
      var n = Math.ceil(49 / valor);
      pl.textContent = 'O Jano custa R$ 49 por mês: ' + (n <= 1 ? 'um atendimento que deixa de ficar vago já paga o mês.' : n + ' atendimentos que deixam de ficar vagos já pagam o mês.');
    } else pl.textContent = '';
  }
  f.addEventListener('input', calc);
  f.addEventListener('submit', function (e) { e.preventDefault(); calc(); });
  calc();
})();
