// Anshar · regras do questionário de primeira entrada. Arquivo sem tela: só dados e contas, para ler e testar fácil.
// O que está aqui: as perguntas, o que cada ramo já vem marcado, quais telas cada resposta esconde, os termos de cada ramo,
// os números e atalhos do início, os primeiros passos e os campos extras do aparelho ou equipamento.

// ---------------------------------------------------------------- perguntas (só cliques; "varias" aceita mais de uma)
export const PERGUNTAS = [
  { id: 'ramo', titulo: 'Qual é o ramo da sua empresa?', dica: 'O sistema passa a usar as palavras do seu dia a dia.', opcoes: [
    ['refrigeracao', 'Ar-condicionado e refrigeração', 'Instalação, higienização, PMOC'], ['assistencia', 'Assistência técnica ou oficina', 'Conserto de equipamento, carro, celular'],
    ['solar', 'Energia solar', 'Projeto, instalação e manutenção'], ['dedetizacao', 'Dedetização e controle de pragas', 'Aplicação, certificado e retorno'], ['campo', 'Limpeza, jardinagem e serviço no local', 'Serviço feito no local do cliente'],
    ['predial', 'Manutenção predial, portões, serralheria', 'Obras pequenas e consertos'], ['loja', 'Loja ou varejo de balcão', 'Vende no balcão para quem entra'],
    ['atacado', 'Atacado ou distribuidora', 'Vende para outras empresas, com entrega'], ['roupas', 'Roupas e calçados', 'Tamanho, cor, troca'],
    ['construcao', 'Material de construção', 'Balcão, entrega e orçamento de obra'], ['alimentacao', 'Alimentação ou restaurante', 'Mesa, comanda, balcão e entrega'],
    ['petshop', 'Pet shop, banho e tosa', 'Ficha do animal, agenda e retorno'],
    ['escritorio', 'Escritório ou assessoria', 'Contabilidade, consultoria, agência'], ['outro', 'Outro ramo', 'Começa com tudo e você ajusta'] ] },
  { id: 'faz', varias: true, titulo: 'O que a empresa faz no dia a dia?', dica: 'Marque tudo o que acontece aí.', opcoes: [
    ['balcao', 'Vende produto no balcão', 'O cliente leva na hora'], ['entrega', 'Vende com pedido e entrega', 'Separa e leva até o cliente'],
    ['campo', 'Presta serviço no cliente', 'A equipe vai até a casa ou empresa'], ['oficina', 'Faz serviço na oficina', 'O cliente traz e busca depois'],
    ['contrato', 'Tem contrato de manutenção mensal', 'Visita de tempos em tempos, cobrança todo mês'] ] },
  { id: 'estoque', titulo: 'A empresa tem estoque?', opcoes: [['sim', 'Sim, controlo o estoque', 'Quero saber o que tem e o que comprar'], ['pouco', 'Só algumas peças', 'Peças que uso nos serviços'], ['nao', 'Não tenho estoque', 'Só presto serviço']] },
  { id: 'nota', varias: true, titulo: 'A empresa emite nota fiscal?', dica: 'Marque o que emite hoje. Nota não é obrigatória para começar: dá para ligar depois, em Administração.', opcoes: [['produto', 'Nota de produto', 'NFC-e no balcão ou NF-e'], ['servico', 'Nota de serviço', 'NFS-e da prefeitura'], ['nao', 'Não emito nota', 'Ou o contador emite fora']] },
  { id: 'cobra', varias: true, titulo: 'Como o cliente paga?', dica: 'Marque todas as formas. Boleto é opcional e pode ser ligado depois.', opcoes: [['na_hora', 'Pix, cartão ou dinheiro na hora'], ['prazo', 'Fiado ou a prazo', 'Anota e cobra depois'], ['boleto', 'Boleto'], ['mensal', 'Mensalidade', 'Valor fixo todo mês']] },
  { id: 'unidades', titulo: 'Quantas lojas ou unidades a empresa tem?', opcoes: [['uma', 'Uma só'], ['varias', 'Duas ou mais', 'Cada uma com caixa e estoque']] },
  { id: 'campo', titulo: 'Tem técnicos ou vendedores na rua?', opcoes: [['sim', 'Sim, tem gente em campo', 'Precisam ver a agenda e o endereço no celular'], ['nao', 'Não, todo mundo fica na empresa']] },
  { id: 'pessoas', titulo: 'Quantas pessoas vão usar o sistema?', opcoes: [['so_eu', 'Só eu'], ['ate5', 'De 2 a 5'], ['ate20', 'De 6 a 20'], ['mais20', 'Mais de 20']] },
];
export const RAMOS = Object.fromEntries(PERGUNTAS[0].opcoes.map(([k, n]) => [k, n]));

// o que cada ramo já vem marcado nas perguntas seguintes (a pessoa muda se quiser)
export const PRESETS = {
  refrigeracao: { faz: ['campo', 'contrato', 'balcao'], estoque: 'pouco', nota: ['servico'], cobra: ['na_hora', 'boleto', 'mensal'], unidades: 'uma', campo: 'sim', pessoas: 'ate5' },
  assistencia: { faz: ['oficina', 'balcao'], estoque: 'pouco', nota: ['servico'], cobra: ['na_hora'], unidades: 'uma', campo: 'nao', pessoas: 'ate5' },
  solar: { faz: ['campo', 'contrato'], estoque: 'pouco', nota: ['produto', 'servico'], cobra: ['na_hora', 'boleto'], unidades: 'uma', campo: 'sim', pessoas: 'ate5' },
  campo: { faz: ['campo', 'contrato'], estoque: 'pouco', nota: ['servico'], cobra: ['na_hora', 'mensal'], unidades: 'uma', campo: 'sim', pessoas: 'ate5' },
  dedetizacao: { faz: ['campo', 'contrato'], estoque: 'pouco', nota: ['servico'], cobra: ['na_hora', 'boleto', 'mensal'], unidades: 'uma', campo: 'sim', pessoas: 'ate5' },
  predial: { faz: ['campo', 'contrato'], estoque: 'pouco', nota: ['servico'], cobra: ['na_hora', 'boleto'], unidades: 'uma', campo: 'sim', pessoas: 'ate5' },
  loja: { faz: ['balcao'], estoque: 'sim', nota: ['produto'], cobra: ['na_hora', 'prazo'], unidades: 'uma', campo: 'nao', pessoas: 'ate5' },
  atacado: { faz: ['entrega'], estoque: 'sim', nota: ['produto'], cobra: ['boleto', 'prazo'], unidades: 'uma', campo: 'sim', pessoas: 'ate20' },
  roupas: { faz: ['balcao'], estoque: 'sim', nota: ['produto'], cobra: ['na_hora', 'prazo'], unidades: 'uma', campo: 'nao', pessoas: 'ate5' },
  construcao: { faz: ['balcao', 'entrega'], estoque: 'sim', nota: ['produto'], cobra: ['na_hora', 'prazo', 'boleto'], unidades: 'uma', campo: 'nao', pessoas: 'ate5' },
  alimentacao: { faz: ['balcao', 'entrega'], estoque: 'sim', nota: ['produto'], cobra: ['na_hora'], unidades: 'uma', campo: 'nao', pessoas: 'ate5' },
  petshop: { faz: ['balcao', 'oficina'], estoque: 'sim', nota: ['produto'], cobra: ['na_hora', 'prazo'], unidades: 'uma', campo: 'nao', pessoas: 'ate5' },
  escritorio: { faz: ['contrato'], estoque: 'nao', nota: ['servico'], cobra: ['mensal', 'boleto'], unidades: 'uma', campo: 'nao', pessoas: 'ate5' },
  outro: { faz: ['balcao', 'entrega', 'campo', 'oficina', 'contrato'], estoque: 'sim', nota: ['produto', 'servico'], cobra: ['na_hora', 'prazo', 'boleto', 'mensal'], unidades: 'uma', campo: 'sim', pessoas: 'ate5' },
};
export const comPreset = (ramo, r = {}) => ({ ...(PRESETS[ramo] || PRESETS.outro), ...r, ramo });

// ---------------------------------------------------------------- respostas -> telas escondidas
// "tem(r, 'faz=campo')" = a resposta inclui o valor. As telas são o endereço do menu (ex.: 'pedidos?tipo=orcamento') ou o id da rota.
export const tem = (r, s) => { const [k, v] = s.split('='), x = r?.[k]; return Array.isArray(x) ? x.includes(v) : x === v; };
const algum = (r, ...l) => l.some((s) => tem(r, s));
const servico = (r) => algum(r, 'faz=campo', 'faz=oficina', 'faz=contrato');
const FISCAL_PRODUTO = ['fiscal', 'fiscal-produtos', 'fiscal-mes'], FISCAL_SERVICO = ['fiscal-servicos', 'fiscal-servicos-mes'];
const ESTOQUE_FINO = ['est-validade', 'est-perdas', 'est-transf', 'est-custos', 'est-revisar', 'itens?f=parados'];
export const REGRAS = [
  // [quando, telas que somem, por quê] (o porquê aparece na tela "Seu Anshar")
  [(r) => tem(r, 'estoque=nao'), ['itens?f=acabando', 'compras', 'fornecedores', 'entrada', 'entrada?modo=contagem', 'movimentos', ...ESTOQUE_FINO, 'fiscal-produtos'], 'sem estoque'],
  [(r) => tem(r, 'estoque=pouco'), ESTOQUE_FINO, 'estoque só de peças'],
  [(r) => !tem(r, 'faz=balcao'), ['venda', 'comandas', 'trocas'], 'não vende no balcão'],
  [(r) => !tem(r, 'ramo=alimentacao'), ['comandas'], 'comanda é de restaurante'],
  [(r) => !algum(r, 'faz=balcao', 'faz=entrega'), ['trocas', 'precos', 'vendaitens'], 'não vende produto'],
  [(r) => !servico(r), ['agenda', 'pedidos?tipo=atrasado', 'pedidos?tipo=solto', 'contratos', 'retornos', 'prazos', 'locais', 'clientes?f=revisao', ...FISCAL_SERVICO], 'não presta serviço'],
  [(r) => !tem(r, 'faz=contrato'), ['contratos'], 'sem contrato de manutenção'],
  [(r) => !tem(r, 'faz=oficina'), ['receber'], 'não recebe aparelho na oficina'],
  [(r) => !tem(r, 'faz=campo'), ['locais'], 'não vai até o cliente'],
  [(r) => tem(r, 'nota=nao') && !algum(r, 'nota=produto', 'nota=servico'), [...FISCAL_PRODUTO, ...FISCAL_SERVICO, 'fiscal-config'], 'não emite nota'],
  [(r) => !tem(r, 'nota=produto'), FISCAL_PRODUTO, 'não emite nota de produto'],
  [(r) => !tem(r, 'nota=servico'), FISCAL_SERVICO, 'não emite nota de serviço'],
  [(r) => !tem(r, 'cobra=prazo'), ['fiado'], 'não vende fiado'],
  [(r) => !algum(r, 'cobra=prazo', 'cobra=boleto', 'cobra=mensal'), ['clientes?f=devendo', 'quem-deve'], 'recebe tudo na hora'],
  [(r) => !tem(r, 'cobra=boleto'), ['boletos', 'boleto-config'], 'não cobra por boleto'],
  [(r) => tem(r, 'unidades=uma'), ['ajustes?aba=unidades', 'est-transf'], 'uma unidade só'],
  [(r) => tem(r, 'pessoas=so_eu'), ['comissao', 'permissoes', 'fechamento', 'pedidos?tipo=solto'], 'só você usa'],
  [(r) => tem(r, 'pessoas=ate5'), ['permissoes'], 'equipe pequena'],
  [(r) => !algum(r, 'pessoas=so_eu', 'pessoas=ate5'), ['nota-mes'], 'MEI tem no máximo um empregado'],
];
// telas que o ramo sempre quer, mesmo que outra resposta esconda
export const MANTER = { refrigeracao: ['contratos', 'pmoc', 'clientes?f=revisao', 'agenda'], assistencia: ['retornos', 'prazos', 'pedidos?tipo=orcamento'], solar: ['contratos', 'locais'], campo: ['contratos', 'locais', 'agenda'], dedetizacao: ['contratos', 'locais', 'agenda', 'aplicacoes', 'dedet-retornos', 'dedet-rota', 'dedet-produtos'], predial: ['contratos', 'locais'], loja: ['venda'], roupas: ['venda', 'trocas'], alimentacao: ['venda', 'comandas'], petshop: ['venda', 'agenda', 'clientes?f=revisao'], construcao: ['venda', 'entrada'] };
// telas de um ramo só: fora dele não aparecem no menu nem no portal (continuam abrindo pelo endereço)
export const DO_RAMO = { aplicacoes: 'dedetizacao', 'dedet-retornos': 'dedetizacao', 'dedet-rota': 'dedetizacao', 'dedet-produtos': 'dedetizacao', pmoc: 'refrigeracao' };
Object.assign(DO_RAMO, { bancada: 'assistencia', 'os-pecas': 'assistencia', 'os-producao': 'assistencia' }); // assistência parte 2 (22-assistencia2.sql)
Object.assign(DO_RAMO, { 'os-aparelho': 'assistencia', 'os-paradas': 'assistencia', 'os-rma': 'assistencia' }); // assistência parte 5 (33-assistencia5.sql)
Object.assign(DO_RAMO, { 'os-usados': 'assistencia', 'os-preorc': 'assistencia', 'os-qualidade': 'assistencia' }); // assistência parte 6 (37-assistencia6.sql)
Object.assign(DO_RAMO, { 'os-bancada': 'assistencia' }); // assistência parte 7 (40-assistencia7.sql)
Object.assign(DO_RAMO, { 'os-lote': 'assistencia', 'os-conferencia': 'assistencia', 'os-fora': 'assistencia', 'os-contestados': 'assistencia', 'os-numeros': 'assistencia' }); MANTER.assistencia.push('os-conferencia', 'os-fora', 'os-contestados', 'os-numeros', 'os-lote'); // assistência parte 8 (45-assistencia8.sql)
Object.assign(DO_RAMO, { 'os-reserva': 'assistencia', 'os-sucata': 'assistencia' }); MANTER.assistencia.push('os-reserva', 'os-sucata'); // assistência parte 9 (51-assistencia9.sql)
Object.assign(DO_RAMO, { 'dedet-pontos': 'dedetizacao', 'dedet-recebidos': 'dedetizacao', 'dedet-enderecos': 'dedetizacao' }); MANTER.dedetizacao.push('dedet-pontos', 'dedet-recebidos', 'dedet-enderecos'); // dedetização parte 5 (34-dedetizacao5.sql)
Object.assign(DO_RAMO, { 'dedet-envios': 'dedetizacao', 'dedet-reclamacoes': 'dedetizacao', 'dedet-equipe': 'dedetizacao' }); MANTER.dedetizacao.push('dedet-envios', 'dedet-reclamacoes', 'dedet-equipe'); // dedetização parte 6 (38-dedetizacao6.sql)
Object.assign(DO_RAMO, { 'dedet-contratos': 'dedetizacao' }); MANTER.dedetizacao.push('dedet-contratos'); // dedetização parte 7 (42-dedetizacao7.sql)
Object.assign(DO_RAMO, { 'dedet-lotes': 'dedetizacao', 'dedet-bairros': 'dedetizacao', 'dedet-pasta': 'dedetizacao', 'dedet-indicadores': 'dedetizacao', 'dedet-vazias': 'dedetizacao', 'dedet-licenca': 'dedetizacao' }); MANTER.dedetizacao.push('dedet-lotes', 'dedet-bairros', 'dedet-pasta', 'dedet-indicadores', 'dedet-vazias', 'dedet-licenca'); // dedetização parte 8 (46-dedetizacao8.sql)
export const doRamo = (h, ramo) => { const k = DO_RAMO[String(h).split('?')[0]]; return !k || (k[0] === '!' ? k.slice(1) !== ramo : k === ramo); };
Object.assign(DO_RAMO, { 'preco-btu': 'refrigeracao', 'rota-dia': '!dedetizacao', ocorrencias: '!dedetizacao' }); // parte 8 (47-operacao8.sql)
// nunca somem: sem elas não dá para usar nem para desfazer
export const FIXAS = ['hoje', 'pedidos', 'clientes', 'itens', 'caixa', 'ajustes?aba=equipe', 'ajustes?aba=empresa', 'ajustes?aba=sistema', 'ajustes?aba=plano'];
export const fixa = (h) => FIXAS.includes(h);

export function montar(r) {
  if (!r || r.pulou) return [];
  const fora = new Set(); for (const [se, l] of REGRAS) if (se(r)) l.forEach((h) => fora.add(h));
  for (const h of MANTER[r.ramo] || []) fora.delete(h); for (const h of FIXAS) fora.delete(h);
  return [...fora].sort();
}
// por que a tela sumiu (a primeira regra que esconde)
export const motivo = (r, h) => (REGRAS.find(([se, l]) => l.includes(h) && se(r)) || [])[2] || 'você escondeu';
// a tela está escondida? vale o endereço exato ou a rota inteira
export const escondida = (h, lista = []) => { if (fixa(h)) return false; const s = new Set(lista), b = h.split('?')[0]; return s.has(h) || (!fixa(b) && s.has(b)); };
// áreas que somem do portal (continuam abrindo pelo endereço)
export function areasFora(r) { if (!r || r.pulou) return []; const l = []; if (tem(r, 'estoque=nao') && !algum(r, 'faz=balcao', 'faz=entrega')) l.push('estoque'); if (!servico(r) && !MANTER[r.ramo]?.includes('agenda')) l.push('servicos'); return l; }
// campos de cadastro que somem: viram classes no <body> e o perfil.css esconde
export function campos(r) { if (!r || r.pulou) return []; const l = []; if (tem(r, 'estoque=nao')) l.push('pf-sem-estoque'); if (tem(r, 'nota=nao') && !algum(r, 'nota=produto', 'nota=servico')) l.push('pf-sem-nota'); if (tem(r, 'unidades=uma')) l.push('pf-uma-unidade'); if (tem(r, 'pessoas=so_eu')) l.push('pf-so-eu'); return l; }

// ---------------------------------------------------------------- termos de cada ramo (dicionário central)
// [como está no sistema, como fica]. Masculino troca por masculino, para o resto da frase continuar certo.
// O que não pode mudar entra igual dos dois lados (ex.: "Pedidos de compra").
const NAO_MEXE = ['Pedidos de compra', 'Pedido de compra', 'pedidos de compra', 'pedido de compra', 'Novo pedido de compra', 'Nenhum pedido de compra', 'nenhum pedido de compra'];
const ATENDE = [['Novo pedido', 'Novo atendimento'], ['novo pedido', 'novo atendimento'], ['Pedidos', 'Atendimentos'], ['pedidos', 'atendimentos'], ['Pedido', 'Atendimento'], ['pedido', 'atendimento']];
export const TERMOS = {
  refrigeracao: [...ATENDE, ['Equipamentos dos clientes', 'Aparelhos dos clientes'], ['Equipamentos', 'Aparelhos'], ['equipamentos', 'aparelhos'], ['Equipamento', 'Aparelho'], ['equipamento', 'aparelho'],
    ['Revisões chegando', 'Higienizações chegando'], ['Próxima revisão', 'Próxima higienização'], ['Revisar a cada', 'Higienizar a cada'], ['Revisões', 'Higienizações'], ['revisões', 'higienizações'], ['Revisão', 'Higienização'], ['revisão', 'higienização'],
    ['Contratos de manutenção', 'Contratos de manutenção e PMOC'], ['Contratos', 'Contratos e PMOC'], ['Agenda', 'Visitas da semana'], ['Produtos e serviços', 'Peças e serviços'], ['Sem responsável', 'Sem técnico'], ['Serviços entregues', 'Serviços feitos'], ['Atrasados', 'Visitas atrasadas'], ['Locais dos clientes', 'Endereços e aparelhos']],
  assistencia: [...ATENDE, ['Produtos e serviços', 'Peças e serviços'], ['Revisões chegando', 'Garantias e revisões'], ['Retornos em garantia', 'Voltou na garantia'], ['Sem responsável', 'Sem técnico'], ['Serviços entregues', 'Equipamentos entregues'], ['Atrasados', 'Consertos atrasados'], ['Prazos e acompanhamento', 'Prazos na bancada']],
  solar: [...ATENDE, ['Equipamentos', 'Sistemas instalados'], ['Equipamento', 'Sistema'], ['equipamento', 'sistema'], ['Contratos', 'Contratos de manutenção'], ['Produtos e serviços', 'Kits, peças e serviços']],
  dedetizacao: [['Novo pedido', 'Nova aplicação'], ['novo pedido', 'nova aplicação'], ['Pedidos', 'Aplicações'], ['pedidos', 'aplicações'], ['Pedido', 'Aplicação'], ['pedido', 'aplicação'],
    ['Nenhum pedido encerrado', 'Nenhuma aplicação encerrada'], ['Nenhum pedido', 'Nenhuma aplicação'], ['nenhum pedido', 'nenhuma aplicação'], ['Esse pedido', 'Essa aplicação'], ['esse pedido', 'essa aplicação'], ['outro pedido', 'outra aplicação'], ['Outro pedido', 'Outra aplicação'], ['primeiro pedido', 'primeira aplicação'], ['ao pedido', 'à aplicação'], ['aos pedidos', 'às aplicações'], ['pelo pedido', 'pela aplicação'],
    ['O pedido', 'A aplicação'], ['o pedido', 'a aplicação'], ['Os pedidos', 'As aplicações'], ['os pedidos', 'as aplicações'], ['do pedido', 'da aplicação'], ['dos pedidos', 'das aplicações'], ['no pedido', 'na aplicação'], ['nos pedidos', 'nas aplicações'],
    ['Este pedido', 'Esta aplicação'], ['este pedido', 'esta aplicação'], ['deste pedido', 'desta aplicação'], ['um pedido', 'uma aplicação'], ['Um pedido', 'Uma aplicação'], ['pedido entregue', 'aplicação concluída'], ['no pedido aprovado', 'na aplicação aprovada'], ['pedido aprovado', 'aplicação aprovada'], ['Pedido entregue', 'Aplicação concluída'], ['pedidos abertos', 'aplicações abertas'],
    ['Equipamentos dos clientes', 'Locais tratados dos clientes'], ['Equipamentos', 'Locais tratados'], ['equipamentos', 'locais tratados'], ['Equipamento', 'Local tratado'], ['equipamento', 'local tratado'],
    ['Responsável técnico', 'Responsável técnico'], ['responsável técnico', 'responsável técnico'], ['Técnicos', 'Aplicadores'], ['técnicos', 'aplicadores'], ['Técnico', 'Aplicador'], ['técnico', 'aplicador'], ['Sem responsável', 'Sem aplicador'],
    ['Revisões chegando', 'Locais para revisar'], ['Retornos em garantia', 'Reaplicação na garantia'], ['Voltou em garantia', 'Praga voltou na garantia'], ['Produtos e serviços', 'Produtos aplicados e serviços'],
    ['Agenda', 'Aplicações da semana'], ['Serviços entregues', 'Aplicações concluídas'], ['Atrasados', 'Aplicações atrasadas']],
  campo: [...ATENDE, ['Equipamentos', 'Locais atendidos'], ['Revisões chegando', 'Retornos chegando'], ['Contratos', 'Contratos mensais'], ['Agenda', 'Visitas da semana']],
  predial: [...ATENDE, ['Equipamentos', 'Portões e equipamentos'], ['Contratos', 'Contratos de manutenção'], ['Agenda', 'Visitas da semana']],
  loja: [['Pedidos', 'Vendas e encomendas'], ['Novo pedido', 'Nova venda']],
  roupas: [['Produtos e serviços', 'Peças e produtos'], ['Novo pedido', 'Nova venda'], ['Pedidos', 'Vendas e encomendas']],
  atacado: [['Produtos e serviços', 'Produtos'], ['Clientes para retomar', 'Clientes sem comprar']],
  construcao: [['Produtos e serviços', 'Materiais'], ['Orçamentos', 'Orçamentos de obra']],
  alimentacao: [['Produtos e serviços', 'Cardápio e insumos'], ['Novo pedido', 'Novo pedido de entrega'], ['Comandas', 'Mesas e comandas']],
  petshop: [...ATENDE, ['Equipamentos dos clientes', 'Animais dos clientes'], ['Equipamentos', 'Animais'], ['equipamentos', 'animais'], ['Equipamento', 'Animal'], ['equipamento', 'animal'], ['Revisões chegando', 'Banhos e vacinas chegando'], ['Revisão chegando', 'Banho ou vacina chegando'], ['Agenda', 'Agenda da semana']],
  escritorio: [['Pedidos', 'Trabalhos'], ['pedidos', 'trabalhos'], ['Pedido', 'Trabalho'], ['pedido', 'trabalho'], ['Novo pedido', 'Novo trabalho'], ['Produtos e serviços', 'Serviços']],
  outro: [],
};
// tabela pronta para trocar: o que não muda e o que já foi trocado ficam como estão (trocar duas vezes dá o mesmo)
export function dicionario(ramo) {
  const l = TERMOS[ramo] || []; if (!l.length) return null; const m = new Map(); for (const x of NAO_MEXE) m.set(x, x); for (const [, b] of l) m.set(b, b); for (const [a, b] of l) if (!m.has(a)) m.set(a, b);
  const chaves = [...m.keys()].sort((a, b) => b.length - a.length).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return { m, re: new RegExp(`(?<![\\p{L}\\p{N}])(${chaves.join('|')})(?![\\p{L}\\p{N}])`, 'gu') };
}
export const trocar = (t, d) => (d && t ? t.replace(d.re, (x) => d.m.get(x) ?? x) : t);

// o que veio do banco (título, nome, descrição, observação) é do cliente: a troca de palavras não mexe.
// add() recebe qualquer resposta do banco e guarda os textos que a troca mudaria; troca() muda o texto da tela pulando esses trechos.
// Texto cortado na tela (ex.: os 90 primeiros caracteres de um recado) também fica protegido: acha o começo e segue enquanto bate.
const CABECA = 24, escRe = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function guardaDados(d) {
  const porCabeca = new Map(), vistos = new WeakSet(); let re = null, sujo = false;
  const add = (v, n = 0) => {
    if (!d || v == null || n > 8) return;
    if (typeof v === 'string') { const t = v.trim(); if (t.length < 3 || t.length > 4000 || d.m.has(t) || trocar(t, d) === t) return; const k = t.slice(0, CABECA), l = porCabeca.get(k) || []; if (!l.includes(t)) { l.push(t); porCabeca.set(k, l); sujo = true; } return; }
    if (typeof v !== 'object') return; if (Array.isArray(v)) { for (const x of v) add(x, n + 1); return; } // lista: sempre olha de novo (pode ter ganho linha); objeto: uma vez só
    if (vistos.has(v)) return; vistos.add(v); for (const x of Object.values(v)) add(x, n + 1);
  };
  const troca = (t) => {
    if (!d || !t) return t;
    if (sujo) { re = porCabeca.size ? new RegExp([...porCabeca.keys()].sort((a, b) => b.length - a.length).map(escRe).join('|'), 'g') : null; sujo = false; }
    if (!re) return trocar(t, d);
    let o = '', i = 0, m; re.lastIndex = 0;
    while ((m = re.exec(t))) {
      let fim = m.index + m[0].length; // o trecho protegido vai até onde o texto continua igual a algum dado com esse começo
      for (const x of porCabeca.get(m[0]) || []) { let j = m[0].length; while (j < x.length && t[m.index + j] === x[j]) j++; fim = Math.max(fim, m.index + j); }
      o += trocar(t.slice(i, m.index), d) + t.slice(m.index, fim); i = fim; re.lastIndex = fim;
    }
    return o + trocar(t.slice(i), d);
  };
  return { add, troca, tamanho: () => [...porCabeca.values()].reduce((a, l) => a + l.length, 0) };
}

// ---------------------------------------------------------------- início: números e atalhos de criar
// números: chave da conta feita em perfil.js; atalhos: [texto, endereço, área preferida]
export const INICIO = {
  refrigeracao: { titulo: 'Hoje nos atendimentos', numeros: ['visitasHoje', 'pmocVencendo', 'higienizar', 'emGarantia', 'abertos'], atalhos: [['Nova visita', 'pedido/novo?titulo=Visita técnica&dia={hoje}', 'servicos'], ['Nova higienização', 'pedido/novo?titulo=Higienização de split', 'servicos'], ['Novo orçamento', 'pedido/novo?titulo=Orçamento de instalação', 'servicos'], ['Contratos e PMOC', 'contratos', 'servicos']] },
  assistencia: { titulo: 'Hoje na bancada', numeros: ['naBancada', 'esperandoResposta', 'prontos', 'emGarantia', 'atrasados'], atalhos: [['Receber aparelho', 'receber', 'servicos'], ['Vender acessório', 'venda', 'vendas'], ['Prontos para retirar', 'pedidos', 'servicos'], ['Voltou na garantia', 'retornos', 'servicos']],
    aviso: 'Nota fiscal e boleto são opcionais. Comece recebendo os aparelhos; quando quiser, ligue a nota e o boleto em Administração.' },
  varejo: { titulo: 'Hoje na loja', numeros: ['vendasHoje', 'estoqueBaixo', 'fiado', 'orcamentos'], atalhos: [['Vender', 'venda', 'vendas'], ['Chegou mercadoria', 'entrada', 'estoque'], ['Novo orçamento', 'pedido/novo', 'vendas'], ['Quem está devendo', 'clientes?f=devendo', 'vendas']] },
  servico: { titulo: 'Hoje nos serviços', numeros: ['visitasHoje', 'abertos', 'orcamentos', 'atrasados'], atalhos: [['Nova visita', 'pedido/novo?dia={hoje}', 'servicos'], ['Novo orçamento', 'pedido/novo', 'servicos'], ['Agenda', 'agenda', 'servicos']] },
  dedetizacao: { titulo: 'Hoje nas aplicações', numeros: ['aplicacoesHoje', 'retornosVencendo', 'certificadosVencendo', 'garantiasAbertas'], atalhos: [['Nova aplicação', 'aplicacoes?nova=1', 'servicos'], ['Retornos vencendo', 'dedet-retornos', 'servicos'], ['Emitir certificado', 'aplicacoes?f=certificado', 'servicos']] },
  escritorio: { titulo: 'Hoje no escritório', numeros: ['abertos', 'orcamentos', 'atrasados'], atalhos: [['Novo trabalho', 'pedido/novo', 'servicos'], ['Novo orçamento', 'pedido/novo', 'vendas'], ['A receber', 'contas?aba=receber', 'financeiro']] },
};
export const inicioDe = (ramo) => INICIO[{ refrigeracao: 'refrigeracao', assistencia: 'assistencia', dedetizacao: 'dedetizacao', loja: 'varejo', roupas: 'varejo', construcao: 'varejo', atacado: 'varejo', alimentacao: 'varejo', escritorio: 'escritorio' }[ramo] || 'servico'];

// ---------------------------------------------------------------- primeiros passos depois do questionário
// [chave da conferência em perfil.js, texto, endereço]
export const PASSOS = {
  refrigeracao: [['empresa', 'Pôr telefone e Pix da empresa', 'ajustes?aba=empresa'], ['cliente', 'Cadastrar o primeiro cliente', 'clientes'], ['aparelho', 'Cadastrar o primeiro aparelho do cliente', 'clientes'], ['contrato', 'Criar o primeiro contrato ou PMOC', 'contratos'], ['visita', 'Marcar a primeira visita', 'agenda'], ['equipe', 'Convidar um técnico', 'ajustes?aba=equipe']],
  assistencia: [['empresa', 'Pôr telefone e Pix da empresa', 'ajustes?aba=empresa'], ['cliente', 'Cadastrar o primeiro cliente', 'clientes'], ['recebido', 'Receber o primeiro aparelho', 'receber'], ['servicoCad', 'Cadastrar os consertos que você faz', 'itens'], ['equipe', 'Convidar um técnico', 'ajustes?aba=equipe']],
  varejo: [['empresa', 'Pôr telefone e Pix da empresa', 'ajustes?aba=empresa'], ['produto', 'Trazer os produtos: pela nota do fornecedor, pela planilha ou digitando', 'itens'], ['entrada', 'Dar entrada no estoque', 'entrada'], ['venda', 'Fazer a primeira venda', 'venda'], ['equipe', 'Convidar quem atende', 'ajustes?aba=equipe']],
  dedetizacao: [['licenca', 'Pôr a licença sanitária e o responsável técnico', 'ajustes?aba=empresa'], ['cliente', 'Cadastrar o primeiro cliente', 'clientes'], ['servicoCad', 'Cadastrar os serviços e preços (dedetização, desratização...)', 'itens'], ['aplicacao', 'Marcar a primeira aplicação', 'aplicacoes?nova=1'], ['certificado', 'Emitir o primeiro certificado', 'aplicacoes?f=certificado'], ['equipe', 'Convidar um aplicador', 'ajustes?aba=equipe']],
  servico: [['empresa', 'Pôr telefone e Pix da empresa', 'ajustes?aba=empresa'], ['cliente', 'Cadastrar o primeiro cliente', 'clientes'], ['servicoCad', 'Cadastrar os serviços e preços', 'itens'], ['visita', 'Marcar o primeiro serviço', 'pedido/novo'], ['equipe', 'Convidar a equipe', 'ajustes?aba=equipe']],
};
export const passosDe = (ramo) => PASSOS[{ refrigeracao: 'refrigeracao', assistencia: 'assistencia', dedetizacao: 'dedetizacao', loja: 'varejo', roupas: 'varejo', construcao: 'varejo', atacado: 'varejo', alimentacao: 'varejo' }[ramo] || 'servico'];

// ---------------------------------------------------------------- campos extras do aparelho / equipamento do cliente
// [chave, rótulo, tipo ('texto' | 'data' | lista de opções)]
export const EXTRAS = {
  petshop: [['especie', 'Espécie', ['', 'Cachorro', 'Gato', 'Ave', 'Coelho ou roedor', 'Outro']], ['porte', 'Porte', ['', 'Pequeno', 'Médio', 'Grande', 'Gigante']], ['peso', 'Peso (kg)', 'texto'], ['vacina', 'Próxima vacina', 'data'], ['cuidado', 'Alergia ou cuidado', 'texto']],
  refrigeracao: [['etiqueta', 'Identificação ou etiqueta', 'texto'], ['modelo', 'Modelo do aparelho', 'texto'], ['btu', 'Capacidade (BTU)', ['', '7.500', '9.000', '12.000', '18.000', '22.000', '24.000', '30.000', '36.000', '48.000', '60.000']], ['tipo', 'Tipo', ['', 'Split hi-wall', 'Piso-teto', 'Cassete', 'Janela', 'Multi-split', 'VRF', 'Câmara fria', 'Geladeira ou freezer']], ['gas', 'Gás', ['', 'R-410A', 'R-32', 'R-22', 'R-134a', 'R-404A']], ['tensao', 'Tensão', ['', '127 V', '220 V', '380 V (trifásico)']], ['local', 'Onde está instalado', 'texto'], ['higienizado', 'Última higienização', 'data']],
  assistencia: [['defeito', 'Defeito que o cliente relatou', 'texto'], ['acessorios', 'Acessórios entregues', 'texto'], ['estado', 'Estado ao receber', 'texto']],
  dedetizacao: [['tipo_local', 'Tipo do local', ['', 'Casa', 'Apartamento', 'Restaurante', 'Padaria ou lanchonete', 'Mercado', 'Empresa ou escritório', 'Condomínio', 'Escola', 'Clínica ou hospital', 'Indústria ou galpão']], ['area', 'Área (m²)', 'texto'], ['pragas', 'Pragas-alvo', 'texto']],
  solar: [['potencia', 'Potência (kWp)', 'texto'], ['placas', 'Quantidade de placas', 'texto'], ['inversor', 'Inversor', 'texto']],
};
export const extrasDe = (ramo) => EXTRAS[ramo] || [];
