/* Quem emite o CIOT: Lei 13.703/2018 art. 7º (Lei 15.485/2026), Resolução ANTT 5.862/2019 e Portaria SUROC 6/2026. Nada sai do aparelho. */
(function (root) {
  'use strict';
  function decidir(d) {
    if (d.leva === 'propria') return { titulo: 'Essa viagem não precisa de CIOT', texto: 'O CIOT vale para transporte pago de carga de outra pessoa. Mercadoria sua, no seu caminhão, fica fora do CIOT e do piso.', itens: [], piso: false, zap: '' };
    var peq = d.leva === 'tac' || d.leva === 'peq', itens = [], quem, texto, piso;
    if (peq) {
      quem = d.contratou === 'transp' ? 'a transportadora que passou a carga' : 'o dono da carga, que contratou o frete';
      texto = 'O CIOT é feito por uma instituição de pagamento habilitada pela ANTT, antes de o caminhão sair. Quem dirige não emite e não paga por isso.';
    } else {
      quem = 'a própria transportadora que faz a viagem';
      texto = 'Ela pode emitir direto, pelo sistema ligado à ANTT, ou por uma instituição de pagamento. O caminhão precisa estar na frota dela no RNTRC.';
    }
    if (d.carga === 'agregado' && d.leva === 'tac') {
      piso = false;
      itens.push('Tipo no cadastro: TAC-Agregado, de 10 a 30 dias, com exclusividade.');
      itens.push('Nesse prazo o caminhão só roda com esse contratante.');
    } else if (d.carga === 'varios' && d.contratou !== 'transp') {
      piso = false;
      itens.push('Tipo no cadastro: carga fracionada. Um CIOT só cobre o percurso inteiro.');
      itens.push('Carga fracionada não tem piso mínimo.');
    } else {
      piso = true;
      itens.push('Tipo no cadastro: carga lotação.' + (d.carga === 'varios' ? ' A carga é de vários clientes, mas quem contratou a viagem foi uma transportadora só.' : ''));
      itens.push('O sistema confere o piso. Com frete abaixo do mínimo, o CIOT não sai.');
      if (d.carga === 'agregado') itens.push('TAC-Agregado só existe para autônomo.');
    }
    itens.push('O CIOT traz a forma e o prazo do pagamento, que não passa de 30 dias úteis.');
    itens.push('O número vai no MDF-e da viagem.');
    return { titulo: 'Quem emite é ' + quem, texto: texto, itens: itens, piso: piso,
      zap: 'Sobre o CIOT desta viagem: quem emite é ' + quem + ', antes da saída.' + (piso ? ' Com frete abaixo do piso da ANTT, o sistema não gera o número.' : '') + ' Sem CIOT, a multa é de R$ 10.500. Regra: https://bluerose-store.com/piso-frete-antt/guias/ciot-o-que-e-quando-obrigatorio' };
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { decidir: decidir }; return; }
  var f = document.getElementById('form-ciot'), r = document.getElementById('res-ciot'); if (!f || !r) return;
  function el(tag, txt, cls) { var e = document.createElement(tag); if (txt) e.textContent = txt; if (cls) e.className = cls; return e; }
  function mostrar() {
    var d = decidir({ leva: f.elements.leva.value, contratou: f.elements.contratou.value, carga: f.elements.carga.value }), u, a, b;
    f.elements.contratou.disabled = f.elements.carga.disabled = f.elements.leva.value === 'propria';
    r.textContent = ''; r.appendChild(el('h2', d.titulo)); r.appendChild(el('p', d.texto));
    if (d.itens.length) { u = el('ul'); d.itens.forEach(function (i) { u.appendChild(el('li', i)); }); r.appendChild(u); }
    b = el('p', '', 'pf-copiar-bloco');
    if (d.piso) { a = el('a', 'Calcular o piso desta viagem', 'btn btn-primary'); a.href = '/piso-frete-antt/'; b.appendChild(a); }
    if (d.zap) { a = el('a', 'Mandar no WhatsApp', 'btn btn-ghost'); a.href = 'https://wa.me/?text=' + encodeURIComponent(d.zap); a.target = '_blank'; a.rel = 'noopener'; b.appendChild(a); }
    if (b.childNodes.length) r.appendChild(b);
  }
  f.addEventListener('change', mostrar); f.addEventListener('submit', function (e) { e.preventDefault(); mostrar(); }); mostrar();
})(typeof window !== 'undefined' ? window : this);
