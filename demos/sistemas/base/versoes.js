// Veltria · as 24 versões vendidas (8 categorias × Essencial, Completo e Avançado).
// Usado pela porta de entrada (app/<id>/) e pelo modo conta das telas (conta-nuvem.js).
// id = categoria + versão, só letras (regra do banco: nexo_espacos.app); preço da assinatura mensal (plano único desde 23/10/2026).
(function () {
  var CAT = { obras: ['Obras', [69, 119, 249], 'obras'], juridico: ['Jurídico', [89, 149, 299], 'juridico'], oficina: ['Oficina', [69, 89, 229], 'oficina'], financeiro: ['Financeiro', [59, 109, 249], 'financeiro'], agenda: ['Agenda', [49, 79, 199], 'agenda'], crm: ['CRM', [59, 99, 229], 'crm'], farmacia: ['Farmácia', [89, 149, 299], 'farmacia'], gestao: ['Gestão', [59, 119, 199], 'gestao'] };
  var VER = [['essencial', 'Essencial'], ['completo', 'Completo'], ['avancado', 'Avançado']];
  var CHAVE_DIFERENTE = { 'gestao-essencial': 'veltria-gestao-simples-v1', 'agenda-essencial': 'veltria-agenda-essencial-v3', 'agenda-completo': 'veltria-agenda-completo-v2', 'agenda-avancado': 'veltria-agenda-avancado-v2' }; // igual ao CHAVE de cada app.js (o modo conta só sobe para a nuvem o que fica nessa chave)
  // versão dos dados de exemplo da demonstração: suba o número quando o exemplo de um sistema ganhar novidades
  // (quem já tinha a demonstração aberta recebe o exemplo novo; o que testou antes fica guardado no navegador)
  var EXEMPLO = { agendaessencial: 2, financeiroessencial: 3, financeirocompleto: 4, financeiroavancado: 4, agendacompleto: 3, agendaavancado: 3, juridicocompleto: 3, juridicoavancado: 3, obrascompleto: 3, obrasavancado: 3, crmcompleto: 3, crmavancado: 3, farmaciacompleto: 3, farmaciaavancado: 3, oficinacompleto: 3, oficinaavancado: 3, gestaocompleto: 3, gestaoavancado: 3 };
  var out = {};
  Object.keys(CAT).forEach(function (c) {
    VER.forEach(function (v, i) {
      var pasta = c + '-' + v[0];
      out[c + v[0]] = {
        id: c + v[0], categoria: c, versao: v[0], nome: 'Veltria ' + CAT[c][0] + ' ' + v[1], nomeCategoria: 'Veltria ' + CAT[c][0], nomeVersao: v[1],
        pasta: pasta, entrada: i === 0 ? 'app.html' : 'index.html', chave: CHAVE_DIFERENTE[pasta] || 'veltria-' + pasta + '-v1',
        mensal: CAT[c][1][i], exemplo: EXEMPLO[c + v[0]] || 1, pagina: 'veltria-' + c + '.html', logo: CAT[c][2] ? 'img/logos/veltria-' + CAT[c][2] + '-simbolo.png?v=6' : 'img/veltria-256.png',
        semTeste: true, // 10/11/2026: sem teste grátis para clientes novos; desde 19/11/2026 o Jano e o Arca voltam a ter (semTeste: false abaixo)
      };
    });
  });
  // Arca (18/11/2026): o Financeiro Essencial virou o Arca, financeiro para empresas, feito para o computador.
  // O id, a chave dos dados e o catálogo continuam os do Financeiro Essencial (assinantes e pagamentos seguem valendo); mudam nome, pasta, página e logo.
  Object.assign(out.financeiroessencial, { nome: 'Arca', nomeCategoria: 'Arca', nomeVersao: '', pasta: 'arca', entrada: 'app.html', pagina: 'arca.html', logo: 'img/logos/arca/arca-simbolo-256.png?v=1', marcaPropria: true, semTeste: false }); // 19/11/2026: teste grátis de 7 dias de volta (cartão no Mercado Pago)
  // Jano (18/11/2026): o Agenda Essencial virou o Jano (agenda e atendimento), com visual de calendário romano.
  // O id, a pasta (agenda-essencial), a chave dos dados, a porta app/agendaessencial/ e o catálogo continuam os mesmos
  // (há assinante real com dados): mudam só o nome mostrado, a página e a logo.
  Object.assign(out.agendaessencial, { nome: 'Jano', nomeCategoria: 'Jano', nomeVersao: '', pagina: 'jano.html', logo: 'img/logos/jano/jano-simbolo-256.png?v=1', marcaPropria: true, semTeste: false }); // 19/11/2026: teste de 7 dias de volta
  // linha Vexorin: sistemas fora das 3 versões, com o mesmo login, teste, assinatura, equipe e nuvem
  out.vetnature = { id: 'vetnature', categoria: 'vetnature', versao: '', nome: 'VetNature', nomeCategoria: 'VetNature', nomeVersao: '', pasta: 'vetnature', entrada: 'index.html',
    chave: 'vetnature-demo-v2', mensal: 129, exemplo: 1, pagina: 'index.html#produtos', logo: 'img/logos/vetnature-192.png' };
  // Peplo: sistema da loja de roupas (marca própria, fora da linha Veltria), mesma conta, nuvem e equipe; teste grátis de 7 dias com cartão (de volta em 19/11/2026), Pix ou cartão
  out.peplo = { id: 'peplo', categoria: 'peplo', versao: '', nome: 'Peplo', nomeCategoria: 'Peplo', nomeVersao: '', pasta: 'peplo', entrada: 'app.html',
    chave: 'peplo-v1', mensal: 59, exemplo: 1, pagina: 'peplo.html', logo: 'img/logos/peplo-simbolo.png' };
  // Annona: estoque e vendas do mercadinho e do bar (marca própria, fora da Veltria); teste grátis de 7 dias com cartão (19/11/2026), Pix ou cartão
  out.annona = { id: 'annona', categoria: 'annona', versao: '', nome: 'Annona', nomeCategoria: 'Annona', nomeVersao: '', pasta: 'annona', entrada: 'app.html',
    chave: 'annona-v1', mensal: 59, exemplo: 1, pagina: 'annona.html', logo: 'img/logos/annona-simbolo.png' };
  // Atria: app de celular para profissionais da construção e da reforma (marca própria); teste grátis de 7 dias no mensal (19/11/2026), mensal R$ 39 ou anual R$ 374
  out.atria = { id: 'atria', categoria: 'atria', versao: '', nome: 'Atria', nomeCategoria: 'Atria', nomeVersao: '', pasta: 'atria', entrada: 'app.html',
    chave: 'atria-v1', mensal: 39, anual: 374, exemplo: 1, pagina: 'atria.html', logo: 'demos/sistemas/atria/icone-192.png?v=2',
    // 12/11/2026: dois planos. Básico R$ 39 (anual R$ 374) e Pro R$ 50 (anual R$ 480) com Achar trabalho e lojas e preços
    planos: { basico: 'tudo, menos Achar trabalho e lojas e preços', pro: { mensal: 50, anual: 480, det: 'tudo do Básico + Achar trabalho (50 por mês) e lojas e preços' } } };
  // Popina: restaurante, lanchonete, pizzaria e bar (marca própria, 15/11/2026): comanda no celular, cozinha, caixa com Pix,
  // cardápio online com QR e delivery, estoque por ficha técnica; teste grátis de 7 dias no mensal (19/11/2026), mensal R$ 79 ou anual R$ 758
  out.popina = { id: 'popina', categoria: 'popina', versao: '', nome: 'Popina', nomeCategoria: 'Popina', nomeVersao: '', pasta: 'popina', entrada: 'app.html',
    chave: 'popina-v1', mensal: 79, anual: 758, exemplo: 1, pagina: 'popina.html', logo: 'img/logos/popina-simbolo.png' };
  // Tecton (20/11/2026): construtora e empreiteira, loja de material de construção e imobiliária num sistema só (marca própria),
  // no computador e no celular; a empresa escolhe o ramo no primeiro uso e liga um segundo em Configurações.
  // Mensal R$ 129 ou anual R$ 1.238 (20% a menos), teste grátis de 7 dias no mensal. Catálogo: a-sis-tecton e a-sis-tecton-anual.
  out.tecton = { id: 'tecton', categoria: 'tecton', versao: '', nome: 'Tecton', nomeCategoria: 'Tecton', nomeVersao: '', pasta: 'tecton', entrada: 'app.html',
    chave: 'tecton-v1', mensal: 129, anual: 1238, exemplo: 1, pagina: 'tecton.html', logo: 'img/logos/tecton-simbolo.png' };
  // Hersa (03/12/2026): empresas que prestam serviço de pulverização com drone (marca própria): talhões pelo CAR ou KML,
  // borda para o drone, clima e Delta T de cada voo, registro lacrado, contratos, relatório MAPA e relatório do produtor.
  // Mensal R$ 179 ou anual R$ 1.718 (20% a menos), teste grátis de 7 dias no mensal. Catálogo: a-sis-hersa e a-sis-hersa-anual.
  out.hersa = { id: 'hersa', categoria: 'hersa', versao: '', nome: 'Hersa', nomeCategoria: 'Hersa', nomeVersao: '', pasta: 'hersa', entrada: 'app.html',
    chave: 'hersa-v1', mensal: 179, anual: 1718, exemplo: 1, pagina: 'hersa.html', logo: 'demos/sistemas/hersa/icone-192.png' };
  // Quíron (09/12/2026): clínica veterinária pequena e pet shop com banho e tosa (marca própria). Três planos mensais, sem fidelidade e sem anual: Banho e Loja R$ 119, Clínica R$ 219, Completo R$ 349.
  // Dados em tabelas próprias (quiron_*) com RLS por espaço. Catálogo: a-sis-quiron-banho, a-sis-quiron-clinica e a-sis-quiron-completo.
  out.quiron = { id: 'quiron', categoria: 'quiron', versao: '', nome: 'Quíron', nomeCategoria: 'Quíron', nomeVersao: '', pasta: 'quiron', entrada: 'app.html',
    chave: 'quiron-v1', mensal: 119, semAnual: true, proprioBanco: true, exemplo: 1, pagina: 'quiron.html', logo: 'img/logos/quiron-simbolo.png',
    opcoes: [['-banho', 'Banho e Loja', 119, 'banho e tosa com pacotes, PDV, estoque, comissões e DRE'], ['-clinica', 'Clínica', 219, 'agenda, prontuário, vacinas, receitas, PDV, estoque e DRE'], ['-completo', 'Completo', 349, 'clínica e banho e tosa na mesma conta']] };
  // Anshar (18/12/2026): gestão geral para loja, oficina, prestador de serviço e distribuidora (marca própria). Três planos pelo tamanho da equipe;
  // no anual paga 10 meses e usa 12. Dados em tabelas próprias (ans_*) com RLS. Catálogo: a-sis-anshar-individual, -inicio, -essencial, -equipe, -operacao e os mesmos com -anual.
  out.anshar = { id: 'anshar', categoria: 'anshar', versao: '', nome: 'Anshar', nomeCategoria: 'Anshar', nomeVersao: '', pasta: 'anshar', entrada: 'app.html',
    chave: 'anshar-v1', mensal: 349, proprioBanco: true, testeSemCartao: 'ans_teste_comecar', exemplo: 1, pagina: 'anshar.html', logo: 'demos/sistemas/anshar/icone.svg', padrao: '-equipe', equipe: 'Depois você cria a conta de cada pessoa em Administração.',
    opcoes: [['-individual', 'Individual', 29, '1 acesso: tudo do Início'], ['-inicio', 'Início', 59, 'até 10 acessos (só conta quem entra): tudo do Essencial'], ['-essencial', 'Essencial', 149, 'até 30 acessos: pedidos, agenda, estoque, caixa, contas e resultado do mês'], ['-equipe', 'Equipe', 349, 'até 50 acessos: mais comissão, pedido de compra e extrato do banco'], ['-operacao', 'Operação', 699, 'acessos sem limite: mais unidades, liberação de desconto e histórico'],
      ['-individual-anual', 'Individual anual', 290, 'paga 10 meses e usa 12'], ['-inicio-anual', 'Início anual', 590, 'paga 10 meses e usa 12'], ['-essencial-anual', 'Essencial anual', 1490, 'paga 10 meses e usa 12'], ['-equipe-anual', 'Equipe anual', 3490, 'paga 10 meses e usa 12'], ['-operacao-anual', 'Operação anual', 6990, 'paga 10 meses e usa 12']] };
  window.VELTRIA_VERSOES = out;
})();
