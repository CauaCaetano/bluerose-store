/* Abertura do Anshar: a pessoa toca no problema dela e vê a tela que resolve; depois pode escolher o ramo.
 * Vale também pelo endereço: /anshar?ramo=oficina ou /anshar?problema=estoque */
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
    sistema: ['Já tem sistema? Fique com ele e veja aqui o lucro e quem te deve.', 'No computador, aponte uma vez a pasta onde ele guarda as notas. Dali em diante cada nota vira uma venda aqui, sozinha, sem baixar arquivo nem lançar de novo. A partir de R$ 29 por mês.', 'Somar quem me deve agora']
  };
  var D = {
    prazo: ['O que é para hoje e o que já atrasou, na primeira tela.', 'Cole a mensagem do cliente, ou fale: o serviço entra com dia e hora. Um toque avisa o cliente no WhatsApp, e às 18h o seu celular lembra o que tem amanhã, mesmo com o Anshar fechado.', 'ramos/oficina', '#/hoje', 'Oficina mecânica'],
    equipe: ['Cada um abre o celular e vê só o que tem para fazer.', 'Ninguém aperta botão? Sem problema: no fim do dia você vê a lista de cada um, marca o que foi feito de uma vez e o resto fica como atrasado, com o nome de quem era.', 'anshar-abre-dia', '#/agenda', 'Ar-condicionado'],
    estoque: ['O estoque baixa a cada venda e fica escrito quem mexeu.', 'Os produtos entram pelas notas dos fornecedores, sem digitar. Você não conta a loja toda: começa só pelos que mais vendem, pelo celular, e o Anshar mostra o que falta e quanto custou.', 'ramos/autopecas', '#/itens', 'Autopeças'],
    fiado: ['Quem te deve, quanto e há quantos dias.', 'Cole a lista do caderno ou a planilha. A cobrança sai escrita, com o seu Pix, para mandar no WhatsApp.', 'anshar-abre-devendo', '#/clientes?f=devendo', 'Distribuidora'],
    sobra: ['Quanto entrou, quanto saiu e quanto ficou.', 'Não precisa anotar nada para descobrir. Escolha o extrato do seu banco e veja agora quanto entrou, quanto saiu e para onde foi o dinheiro, sem conta.', 'anshar-abre-dinheiro', '#/dinheiro', 'Loja de móveis e eletro'],
    custo: ['Chegou mais caro? Você sabe na hora e vê por quanto vender.', 'A nota do fornecedor entra e o Anshar mostra o que subiu, de quanto para quanto, e o preço que mantém o seu lucro.', 'anshar-abre-custo', '#/entrada', 'Autopeças']
  };
  // problemas que o caderno sem conta já resolve com os dados da própria pessoa
  var MEU = { prazo: 'servico', fiado: 'fiado', sobra: 'extrato' }, meu = document.getElementById('ab-meu');
  var foto = document.querySelector('#ab-foto img'), resp = document.getElementById('ab-resp'), bt = document.querySelector('.ab-cola'), qual = document.getElementById('ab-qual'), bs = document.querySelectorAll('.ab-dor button'), dor = '';
  function link(nome) { var r = null; document.querySelectorAll('.ab-ramos a').forEach(function (a) { if (a.textContent.trim() === nome) r = a.getAttribute('href'); }); return r; }
  function troca() {
    var d = D[dor], t = T[sel.value], so = t && !t[3]; if (!d && !t) return;
    var titulo = so || !d ? t : d; resp.hidden = bt.hidden = qual.hidden = false; resp.querySelector('h2').textContent = titulo[0]; resp.querySelector('p').textContent = titulo[1];
    // o problema escolhe a tela; o ramo escolhe a empresa de exemplo
    var l = so ? '#prova' : link(t ? t[3] : d[4]); if (!so && d && !(sel.value === 'restaurante' && dor === 'prazo')) l = l.replace(/#.*$/, d[3]);
    bt.setAttribute('href', l); bt.textContent = so ? t[2] : t ? t[2] : 'Abrir essa tela e mexer';
    meu.hidden = so || !MEU[dor]; if (MEU[dor]) { meu.setAttribute('href', dor === 'sobra' ? 'anshar-extrato' : 'anshar-caderno?ex=' + MEU[dor]); meu.textContent = dor === 'sobra' ? 'Ver com o extrato do meu banco' : 'Usar com os meus dados, sem conta'; }
    var arq = so ? 'anshar-abre-devendo' : t && !d ? 'ramos/' + sel.value : d[2]; foto.src = 'img/sistemas/' + arq + '.webp'; foto.alt = 'Tela do Anshar com uma empresa de exemplo: ' + titulo[0];
  }
  bs.forEach(function (b) { b.addEventListener('click', function () { dor = b.dataset.dor; bs.forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); }); if (sel.value === 'sistema') sel.value = ''; troca(); if (innerWidth < 1000) resp.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }); });
  sel.addEventListener('change', troca);
  var q = new URLSearchParams(location.search), r = q.get('ramo'), p = q.get('problema'); if (r && T[r]) sel.value = r; if (p && D[p]) { dor = p; bs.forEach(function (x) { x.setAttribute('aria-pressed', String(x.dataset.dor === p)); }); } if (dor || sel.value) troca();
  // no celular, o botão do assistente espera a pessoa passar da abertura para não cobrir nada
  var fim = document.querySelector('.ab-acao'); if (fim && window.IntersectionObserver) { document.documentElement.classList.add('ab-no-topo'); new IntersectionObserver(function (e) { document.documentElement.classList.toggle('ab-no-topo', e[0].isIntersecting || e[0].boundingClientRect.top > 0); }).observe(fim); }
})();
