/* Abertura do Anshar para o ramo de quem abriu: troca título, texto, botão e tela. Vale também pelo endereço: /anshar?ramo=oficina */
(function () {
  'use strict';
  var sel = document.getElementById('ab-ramo'); if (!sel) return;
  var T = {
    oficina: ['Qual carro atrasou, quem te deve e quanto sobrou.', 'O serviço de cada carro com dia, mecânico e valor. Cole a mensagem do cliente e ele já entra marcado.', 'Ver a oficina de exemplo', 'Oficina mecânica'],
    refrigeracao: ['Onde está cada técnico, quem te deve e quanto sobrou.', 'Instalação e limpeza com hora marcada, por técnico. O retorno da limpeza aparece sozinho na data.', 'Ver a empresa de ar de exemplo', 'Ar-condicionado'],
    assistencia: ['Qual aparelho atrasou, quem não buscou e quanto sobrou.', 'Cada conserto com cliente, prazo e valor. A mensagem de aparelho pronto já vai escrita para o WhatsApp.', 'Ver a assistência de exemplo', 'Assistência técnica'],
    dedetizacao: ['Aplicações do dia, dose que sai do estoque e quem te deve.', 'O serviço baixa a dose usada, avisa o lote que vence e lembra a hora de voltar no cliente.', 'Ver a dedetizadora de exemplo', 'Dedetização'],
    serralheria: ['Qual portão está atrasado, quem te deve e quanto sobrou.', 'Cada serviço com prazo, material e quanto falta receber. O orçamento o cliente aprova pelo link.', 'Ver a serralheria de exemplo', 'Serralheria'],
    grafica: ['Qual pedido entrega hoje, quem te deve e quanto sobrou.', 'Cole o pedido que chegou no WhatsApp: ele entra com cliente, prazo e hora, na ordem de entrega.', 'Ver a gráfica de exemplo', 'Gráfica'],
    restaurante: ['Mesas abertas, quanto custa cada prato e quanto sobrou.', 'Abra a mesa, toque no cardápio e cobre. Subiu o queijo? O custo muda em todos os pratos que usam.', 'Ver o restaurante de exemplo', 'Restaurante'],
    roupas: ['Tamanho e cor que acabou, quem te deve e quanto sobrou.', 'Escreva os tamanhos e as cores uma vez: o Anshar cria todas as combinações, cada uma com o seu estoque.', 'Ver a loja de roupa de exemplo', 'Loja de roupa'],
    mercadinho: ['O que acabou, quem está no fiado e quanto sobrou.', 'Venda pelo código de barras ou lance só o total do dia. O fiado de cada um fica com o botão de cobrar.', 'Ver o mercadinho de exemplo', 'Mercadinho'],
    autopecas: ['Quanto sobra em cada peça e qual está acabando.', 'O XML da nota de compra cadastra as peças com o custo. Subiu? O Anshar mostra por quanto vender.', 'Ver a autopeças de exemplo', 'Autopeças'],
    construcao: ['O que falta na prateleira, quem te deve e quanto sobrou.', 'Conte e acerte o estoque pelo celular. O XML da nota de compra cadastra os produtos com o custo.', 'Ver o depósito de exemplo', 'Material de construção'],
    distribuidora: ['Quem comprou e não pagou, o que acabou e quanto sobrou.', 'Cada cliente com o que levou, o que deve e quando vence. A cobrança já vai escrita para o WhatsApp.', 'Ver a distribuidora de exemplo', 'Distribuidora'],
    loja: ['Entregas do dia, quem te deve e quanto sobrou.', 'Venda, prazo de entrega e parcela de cada cliente no mesmo lugar, com o estoque baixando sozinho.', 'Ver a loja de exemplo', 'Loja de móveis e eletro'],
    petshop: ['Banhos do dia, vacina que vence e quem te deve.', 'Cada animal com ficha, próximo banho e próxima vacina. O lembrete ao dono já vai escrito para o WhatsApp.', 'Ver o pet shop de exemplo', 'Pet shop'],
    salao: ['A agenda de cada profissional e quanto sobrou no mês.', 'Marque o horário escrevendo ou falando, e a confirmação já sai escrita para o WhatsApp. O dinheiro e o produto que está acabando ficam no mesmo lugar.', 'Ver o salão de exemplo', 'Salão'],
    sistema: ['Já tem sistema? Fique com ele e veja aqui o lucro e quem te deve.', 'Escolha o arquivo das notas que ele já gera, o mesmo do contador. Cada nota vira uma venda aqui, sem lançar de novo. A partir de R$ 29 por mês.', 'Somar quem me deve agora']
  };
  var raiz = document.querySelector('.ab-topo'), h1 = raiz.querySelector('h1'), sub = raiz.querySelector('.sub'), bt = raiz.querySelector('.ab-cola'), ab = document.getElementById('ab'), foto = document.getElementById('ab-foto'), img = foto.querySelector('img');
  var antes = { h: h1.textContent, s: sub.textContent, b: bt.textContent, u: bt.getAttribute('href') };
  function link(nome) { var r = null; document.querySelectorAll('.ab-ramos a').forEach(function (a) { if (a.textContent.trim() === nome) r = a.getAttribute('href'); }); return r; }
  function troca(k) {
    var t = T[k]; h1.textContent = t ? t[0] : antes.h; sub.textContent = t ? t[1] : antes.s; bt.textContent = t ? t[2] : antes.b; bt.setAttribute('href', t ? (t[3] ? link(t[3]) || antes.u : '#prova') : antes.u);
    var com = !!(t && t[3]); foto.hidden = !com; ab.querySelectorAll('.ab-janela:not(#ab-foto),.ab-abas,.ab-leg').forEach(function (x) { x.hidden = com; });
    if (com) { img.src = 'img/sistemas/ramos/' + k + '.webp'; img.alt = 'Tela do Anshar com uma empresa de exemplo: ' + t[3]; }
    if (k === 'sistema') ab.querySelectorAll('.ab-abas button')[1].click(); // a tela de quem deve
  }
  sel.addEventListener('change', function () { troca(sel.value); });
  var q = new URLSearchParams(location.search).get('ramo'); if (q && T[q]) sel.value = q; if (sel.value) troca(sel.value);
})();
