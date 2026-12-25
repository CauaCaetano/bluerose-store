// Anshar · refrigeração parte 5 (32-refrigeracao5.sql): regras sem tela do serviço avulso, do lembrete de limpeza,
// do comprovante com garantia, do material quebrado, dos contratos sem plano oficial e da importação do histórico.
// Arquivo sem DOM, para ler e testar fácil. Tudo o que vem do banco passa por esc().
import { garantiaDaLei, comoUsar } from './garantia-lei.js';
import { esc, brl, dataBR, maisDias, diaDe, qtdBR, plural } from './util.js';
import { listaDoTipo, assinaturasHTML } from './refrigeracao-regras.js';
import { dataISO, semAc } from './importar-ler.js';

// ---------------------------------------------------------------- serviço avulso: o tipo põe título, lista de conferência, item do catálogo e garantia
export const LISTA_GAS = ['Achar e consertar o vazamento antes de pôr gás', 'Fazer vácuo na tubulação', 'Pesar o gás que entrou (kg)', 'Medir as pressões e a corrente', 'Medir a temperatura de saída', 'Testar 15 minutos ligado', 'Foto do manômetro'];
// [chave, nome no botão, título do pedido, lista (chave das listas de Ajustes), palavras para achar o serviço no catálogo]
export const AVULSOS = [
  ['instalacao', 'Instalação', 'Instalação de split', 'instalacao', /instala/i],
  ['limpeza', 'Limpeza', 'Limpeza de split', 'limpeza', /limpeza|higieniza/i],
  ['gas', 'Carga de gás', 'Carga de gás', 'gas', /g[aá]s/i],
  ['conserto', 'Conserto', 'Conserto de ar-condicionado', 'corretiva', /conserto|visita|reparo|corretiva/i],
];
export const avulso = (k) => AVULSOS.find((x) => x[0] === k) || AVULSOS[3];
export const listaAvulso = (k, salvas = {}) => { const a = avulso(k); return a[3] === 'gas' ? (Array.isArray(salvas?.gas) ? salvas.gas : LISTA_GAS) : listaDoTipo(a[3], salvas); };
export const tituloAvulso = (k, aparelho) => `${avulso(k)[2]}${String(aparelho || '').trim() ? ` (${String(aparelho).trim().slice(0, 60)})` : ''}`.slice(0, 160);
// serviço do catálogo que combina com o tipo (o mais barato primeiro não importa: o primeiro ativo que bate)
export const servicoDoTipo = (k, itens = []) => itens.find((i) => i.ativo !== false && i.tipo === 'servico' && avulso(k)[4].test(i.nome)) || null;
export const garantiaDe = (k, cfg = {}) => (k === 'instalacao' ? Number(cfg.garantia_inst ?? 90) : Number(cfg.garantia_serv ?? 90));
// o que o banco usa para marcar a próxima limpeza (igual a ans_privado.rf_tipo_avulso)
export const tipoAvulso = (t) => { const s = String(t || ''); return /(limpeza|higieniza)/i.test(s) ? 'limpeza' : /instala/i.test(s) && !/desinstala/i.test(s) ? 'instalacao' : null; };
export const tipoDoPedido = (p = {}, itens = []) => tipoAvulso(p.titulo) || tipoAvulso(itens.map((i) => i.descricao).join(' '));
// próxima limpeza: a data do serviço mais N meses (o mesmo dia do mês; no dia 31 cai no fim do mês)
export function proximaLimpeza(feito, meses = 6) {
  const [a, m, d] = String(feito).slice(0, 10).split('-').map(Number), alvo = new Date(Date.UTC(a, m - 1 + Number(meses), 1)), fim = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  return `${alvo.getUTCFullYear()}-${String(alvo.getUTCMonth() + 1).padStart(2, '0')}-${String(Math.min(d, fim)).padStart(2, '0')}`;
}
export const MESES_LIMPEZA = [3, 4, 6, 12];

// ---------------------------------------------------------------- lembrete de limpeza
// "vencida há 12 dias", "vence hoje", "vence em 5 dias"
export const quandoVence = (dias) => (dias < 0 ? `vencida há ${plural(-dias, 'dia', 'dias')}` : dias === 0 ? 'vence hoje' : `vence em ${plural(dias, 'dia', 'dias')}`);
export function textoLembrete({ cliente, aparelho, feito, servico, empresa } = {}) {
  const n = String(cliente || '').trim().split(' ')[0], o = String(aparelho || '').trim();
  return `Olá${n ? `, ${n}` : ''}! Aqui é da ${empresa || 'equipe do ar-condicionado'}. ${feito ? `A última ${servico === 'instalacao' ? 'instalação' : 'limpeza'}${o ? ` do ${o}` : ' do seu ar-condicionado'} foi em ${dataBR(feito)}. ` : ''}Está na hora da limpeza: deixa o ar gelando melhor, gastando menos energia e sem cheiro ruim. Qual dia fica bom para você?`;
}
export const textoCaminho = ({ cliente, tecnico, empresa } = {}) => { const n = String(cliente || '').trim().split(' ')[0]; return `Olá${n ? `, ${n}` : ''}! ${tecnico ? `${String(tecnico).split(' ')[0]}, da ${empresa || 'equipe'}, está` : `A ${empresa || 'equipe'} está`} a caminho para o serviço. Até já!`; };

// ---------------------------------------------------------------- material quebrado: "3,5" -> 3.5 (até 3 casas). '' ou inválido -> null
export function qtdMaterial(v) {
  const s = String(v ?? '').trim().replace(/\s/g, '');
  if (!/^\d{1,4}([.,]\d{1,3})?$/.test(s)) return null;
  const n = Number(s.replace(',', '.')); return n > 0 ? n : null;
}
// atalhos de quantidade conforme a unidade do material
export const atalhosQtd = (un) => (/^(m|mt|metro|metros)$/i.test(String(un || '').trim()) ? ['1', '2', '3', '3,5', '5'] : /^(kg|quilo)$/i.test(String(un || '').trim()) ? ['0,25', '0,5', '0,8', '1', '1,5'] : ['1', '2', '3', '4']);

// ---------------------------------------------------------------- contratos sem plano oficial: precisa de ART e o plano não pode sair
// k vem da tela PMOC (contratos_painel + pmoc_painel com o prefixo pm_)
export const ehPmocK = (k = {}) => !!(k.art || k.pm_art || Number(k.versoes || k.pm_versoes) > 0 || /pmoc/i.test(k.titulo || ''));
export const semPlanoOficial = (k = {}) => ehPmocK(k) && (!!String(k.pm_bloqueio || '').trim() || !Number(k.pm_versoes));
export const motivoSemPlano = (k = {}) => (String(k.pm_bloqueio || '').trim() || (!k.pm_art ? 'Sem ART ou TRT cadastrada' : 'O plano ainda não foi emitido'));

// ---------------------------------------------------------------- comprovante do serviço avulso, com garantia (não é nota fiscal)
// o: { empresa, endereco, telefone, documento, logo, p (pedido), itens, cliente, tecnico, lista, garantia_dias, base (data do serviço), proxima, assinatura, assinou, unidades: {item_id: 'm'} }
export function contasComp(o = {}) {
  const p = o.p || {}, base = diaDe(o.base || p.concluido_em || p.agendado || new Date().toISOString()), g = Number(o.garantia_dias ?? p.garantia_dias) || 0;
  return { base, garantia: g, ate: g ? maisDias(base, g) : '', total: Number(p.total) || 0, pago: Number(p.pago) || 0, falta: Math.max(0, (Number(p.total) || 0) - (Number(p.pago) || 0)) };
}
export const AVISO_NF = 'Este comprovante não é nota fiscal.';
export const TERMO_GARANTIA = 'A garantia cobre o serviço feito e as peças trocadas por nós. Não cobre mau uso, queda ou pico de energia, falta de limpeza no prazo e serviço feito por outra pessoa.';
export function comprovanteHTML(o = {}, { papel = 'a4' } = {}) {
  const p = o.p || {}, c = o.cliente || {}, n = contasComp(o), its = o.itens || [], un = o.unidades || {}, feitos = (o.lista || []).filter((x) => x.ok);
  const linhas = [['Cliente', c.nome], ['Telefone', c.telefone], ['Endereço', p.endereco || c.endereco], ['Aparelho', p.objeto], ['Técnico', o.tecnico], ['Data do serviço', dataBR(n.base)]].filter(([, v]) => v);
  const gar = n.garantia ? `Garantia de ${plural(n.garantia, 'dia', 'dias')}: vale até ${dataBR(n.ate)}.` : 'Garantia da lei: 90 dias.';
  const prox = o.proxima ? `Próxima limpeza recomendada: ${dataBR(o.proxima)}.` : '';
  const ass = `<div class="rf-comp-ass">${o.assinatura ? `<img src="${esc(o.assinatura)}" alt="">` : ''}<span>${o.assinou ? `${esc(o.assinou)}, cliente` : 'Assinatura do cliente'}</span></div>`;
  const qt = (i) => `${qtdBR(i.qtd)}${un[i.item_id] && un[i.item_id] !== 'un' ? ` ${esc(un[i.item_id])}` : ''}`;
  const cab = esc(o.empresa || ''), sub = esc([o.documento, o.endereco, o.telefone].filter(Boolean).join(', '));
  if (papel === '80') return `<article class="recibo p80 rf-comp"><h1>${cab}</h1>${sub ? `<p>${sub}</p>` : ''}<p><b>Comprovante de serviço ${esc(p.numero ?? '')}</b><br>${dataBR(n.base)}</p><p><b>${esc(p.titulo || '')}</b></p>
    <table>${linhas.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="d">${esc(v)}</td></tr>`).join('')}</table>
    ${its.length ? `<table>${its.map((i) => `<tr><td>${qt(i)} ${esc(i.descricao)}</td><td class="d">${brl(i.qtd * i.preco)}</td></tr>`).join('')}${Number(p.desconto) ? `<tr><td>Desconto</td><td class="d">-${brl(p.desconto)}</td></tr>` : ''}<tr class="tot"><td>Total</td><td class="d">${brl(n.total)}</td></tr>${n.pago ? `<tr><td>Pago</td><td class="d">${brl(n.pago)}</td></tr>` : ''}${n.falta ? `<tr><td>Falta pagar</td><td class="d">${brl(n.falta)}</td></tr>` : ''}</table>` : ''}
    ${feitos.length ? `<p><b>Feito</b></p><ul class="rf-comp-l">${feitos.map((x) => `<li>${esc(x.t)}</li>`).join('')}</ul>` : ''}
    <p><b>${esc(gar)}</b>${prox ? `<br>${esc(prox)}` : ''}</p><p class="rf-comp-t">${esc([TERMO_GARANTIA, comoUsar(o.telefone), garantiaDaLei(n.garantia)].filter(Boolean).join(' '))}</p>${ass}<p class="rf-comp-t">${esc(AVISO_NF)}</p></article>`;
  return `<article class="folha rf-comp"><header><div>${o.logo ? `<img class="logo-emp" src="${esc(o.logo)}" alt="">` : ''}<h1>${cab}</h1><p>${sub}</p></div><p class="num">Comprovante de serviço<b>${esc(p.numero ?? '')}</b></p></header>
    <h2>${esc(p.titulo || '')}</h2><dl class="fatos">${linhas.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
    ${its.length ? `<table><thead><tr><th>Item</th><th class="d">Qtd.</th><th class="d">Preço</th><th class="d">Total</th></tr></thead><tbody>${its.map((i) => `<tr><td>${esc(i.descricao)}</td><td class="d">${qt(i)}</td><td class="d">${brl(i.preco)}</td><td class="d">${brl(i.qtd * i.preco)}</td></tr>`).join('')}</tbody></table>
    <dl class="conta">${Number(p.desconto) ? `<div><dt>Desconto</dt><dd>-${brl(p.desconto)}</dd></div>` : ''}<div class="tot"><dt>Total</dt><dd>${brl(n.total)}</dd></div>${n.pago ? `<div><dt>Pago</dt><dd>${brl(n.pago)}</dd></div>` : ''}${n.falta ? `<div><dt>Falta pagar</dt><dd>${brl(n.falta)}</dd></div>` : ''}</dl>` : ''}
    ${feitos.length ? `<h3>O que foi feito</h3><ul class="rf-comp-l">${feitos.map((x) => `<li>${esc(x.t)}</li>`).join('')}</ul>` : ''}
    <section class="rf-comp-g"><p><b>${esc(gar)}</b></p>${prox ? `<p>${esc(prox)}</p>` : ''}<p class="rf-comp-t">${esc([TERMO_GARANTIA, comoUsar(o.telefone), garantiaDaLei(n.garantia)].filter(Boolean).join(' '))}</p></section>${ass}<p class="rf-comp-t">${esc(AVISO_NF)}</p></article>`;
}
// texto do WhatsApp com o resumo e a garantia (o PDF vai anexado à mão)
export function textoComprovante(o = {}) {
  const p = o.p || {}, n = contasComp(o), nome = String(o.cliente?.nome || '').trim().split(' ')[0];
  return [`Olá${nome ? `, ${nome}` : ''}! Segue o comprovante do serviço ${p.numero ?? ''} da ${o.empresa || 'nossa equipe'}: ${p.titulo || ''}${p.objeto ? ` (${p.objeto})` : ''}, em ${dataBR(n.base)}.`,
    `Total: ${brl(n.total)}${n.falta ? `, falta pagar ${brl(n.falta)}` : n.total ? ', pago' : ''}.`,
    n.garantia ? `Garantia de ${plural(n.garantia, 'dia', 'dias')}, até ${dataBR(n.ate)}.` : garantiaDaLei(0), o.proxima ? `Próxima limpeza recomendada: ${dataBR(o.proxima)}.` : '', o.link ? `Ver online: ${o.link}` : '', AVISO_NF].filter(Boolean).join('\n');
}

// ---------------------------------------------------------------- importar o histórico de manutenção de uma planilha
// [chave, nome, palavras do título da coluna]
export const CAMPOS_HIST = [['data', 'Data do serviço', ['data', 'dia', 'quando', 'data servico', 'data do servico', 'realizado em']], ['nome', 'Cliente', ['cliente', 'nome', 'razao social', 'nome do cliente']],
  ['telefone', 'Telefone ou WhatsApp', ['telefone', 'fone', 'celular', 'whatsapp', 'contato']], ['documento', 'CPF ou CNPJ', ['cpf', 'cnpj', 'documento', 'cpf cnpj']],
  ['aparelho', 'Aparelho', ['aparelho', 'equipamento', 'ar', 'ar condicionado', 'maquina', 'modelo', 'local']], ['servico', 'Serviço feito', ['servico', 'tipo', 'tipo de servico', 'o que foi feito', 'descricao', 'atividade']],
  ['tecnico', 'Técnico', ['tecnico', 'responsavel', 'feito por']], ['valor', 'Valor', ['valor', 'preco', 'total', 'r']], ['obs', 'Observação', ['obs', 'observacao', 'observacoes', 'anotacao', 'nota']]];
export function adivinharHist(cab = []) {
  const m = {}, usados = new Set();
  cab.forEach((t, i) => { const s = semAc(t); if (!s) return; const c = CAMPOS_HIST.find(([k, , ps]) => !usados.has(k) && ps.includes(s)) || CAMPOS_HIST.find(([k, , ps]) => !usados.has(k) && ps.some((p) => p.length > 3 && s.includes(p))); if (c) { m[i] = c[0]; usados.add(c[0]); } });
  return m;
}
// "R$ 1.234,56" -> "1234.56"; "180" -> "180"; vazio ou estranho -> ''
export function valorPlanilha(v) {
  let s = String(v ?? '').replace(/[R$\s]/g, ''); if (!s) return '';
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); else if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(',', '.');
  return /^\d{1,9}(\.\d{1,2})?$/.test(s) ? s : '';
}
// linhas da planilha -> o que vai para ans_rf_importar_historico. numPrimeira: número da primeira linha de dados no arquivo
export function montarHist(linhas = [], mapa = {}, numPrimeira = 2) {
  return linhas.map((l, n) => { const o = { linha: n + numPrimeira };
    for (const [i, k] of Object.entries(mapa)) { const v = String(l[i] ?? '').trim(); if (!v) continue; o[k] = k === 'data' ? dataISO(v) : k === 'valor' ? valorPlanilha(v) : o[k] ? `${o[k]} ${v}` : v; }
    return o; }).filter((o) => Object.keys(o).length > 1);
}
export const MODELO_HIST = [['data', 'cliente', 'telefone', 'aparelho', 'servico', 'tecnico', 'valor', 'obs'], ['15/03/2025', 'Maria Souza', '(11) 98888-7777', 'Split 12.000 BTU (Sala)', 'Limpeza', 'João', '180,00', ''], ['20/09/2025', 'Maria Souza', '(11) 98888-7777', 'Split 12.000 BTU (Sala)', 'Carga de gás', 'João', '320,00', 'Vazamento na porca']];
export { assinaturasHTML };
