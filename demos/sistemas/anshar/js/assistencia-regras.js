// Anshar · assistência técnica: textos e contas sem tela (ficha de entrada, mensagens do WhatsApp, comprovante). Fácil de ler e testar.
// A senha do aparelho nunca passa por aqui: o comprovante e as listas não recebem esse campo.
import { esc, brl, dataBR, horaBR, qtdBR, maisDias, diaDe, hoje } from './util.js';

export const TIPOS = [['celular', 'Celular'], ['notebook', 'Notebook'], ['tablet', 'Tablet'], ['outro', 'Outro']];
export const ACESSORIOS = ['Carregador', 'Capinha', 'Chip', 'Cartão de memória', 'Caneta'];
export const ESTADOS = ['Tela trincada', 'Riscos', 'Não liga', 'Molhado'];
export const GARANTIA = 90, RETIRADA = 90;

const nome1 = (c) => String(c?.nome || '').trim().split(/\s+/)[0] || '';
const minusc = (t) => (t ? t[0].toLowerCase() + t.slice(1) : '');
// "Celular Samsung Galaxy A54" vira "celular Samsung Galaxy A54" no meio da frase
export const aparelhoDe = (p) => minusc(String(p?.objeto || 'aparelho').trim());
export const rotuloSerie = (f) => (['celular', 'tablet'].includes(f?.aparelho) ? 'IMEI' : 'Número de série');

// linhas da ficha: [rótulo, valor]. A senha só aparece como "guardada"
export function ficha(f) {
  if (!f) return [];
  const tipo = TIPOS.find(([k]) => k === f.aparelho)?.[1] || 'Aparelho';
  return [['Aparelho', [tipo, f.marca, f.modelo].filter(Boolean).join(' ')], [rotuloSerie(f), f.serie || 'Não anotado'], ['Acessórios entregues', (f.acessorios || []).join(', ') || 'Nenhum'],
    ['Estado ao receber', (f.estado || []).join(', ') || 'Sem marcas anotadas'], ['Defeito relatado', f.defeito || 'Não anotado'], ['Senha', f.tem_senha ? 'Guardada no sistema' : f.senha_apagada_em ? `Deixou; apagada ${f.senha_apagada_por === 'cancelamento' ? 'no cancelamento' : 'na entrega'}` : 'Não deixou']];
}

// WhatsApp: texto pronto, sem digitar
// modelo editável em Administração, Mensagens (chave aparelho_pronto). O que está entre chaves é preenchido na hora; chave desconhecida some.
export const MODELO_PRONTO = 'Olá, {cliente}! Seu {aparelho} está pronto. {conta} {garantia} {pix} Pode retirar aqui na {empresa}. OS {numero}.';
export const preencher = (m, v) => String(m || '').replace(/\{(\w+)\}/g, (_, x) => v[x] ?? '').replace(/ {2,}/g, ' ').replace(/ +([.,!?])/g, '$1').trim();
export function msgPronto(p, c, empresa, { modelo, pix } = {}) {
  const tot = Number(p.total) || 0, pago = Number(p.pago) || 0, falta = Math.round((tot - pago) * 100) / 100;
  const conta = tot <= 0 ? '' : falta <= 0 ? `Valor: ${brl(tot)}, já está pago.` : pago > 0 ? `Falta pagar ${brl(falta)}.` : `Valor: ${brl(tot)}.`;
  const g = Number(p.garantia_dias) || 0;
  return preencher((modelo || '').trim() || MODELO_PRONTO, { cliente: nome1(c), aparelho: aparelhoDe(p), conta, valor: tot > 0 ? brl(tot) : '', falta: falta > 0 ? brl(falta) : '', garantia: g ? `Garantia de ${g} dias.` : '',
    pix: pix && falta > 0 ? `Chave Pix: ${pix}.` : '', empresa, numero: p.numero });
}
// aparelho que volta sem conserto: o aviso diz o motivo e o que cobra (só a taxa, se tiver)
export function msgDevolver(p, c, empresa, f, { pix } = {}) {
  const tot = Number(p.total) || 0, falta = Math.round((tot - (Number(p.pago) || 0)) * 100) / 100, fim = fimDe(f?.fim);
  const pq = fim?.k === 'recusado' ? 'Como o orçamento não foi aprovado, o conserto não foi feito.' : fim?.k === 'devolvido' ? 'Combinado: devolvemos sem fazer o conserto.' : 'Infelizmente não foi possível consertar.';
  return [`Olá, ${nome1(c)}! Seu ${aparelhoDe(p)} já pode ser retirado na ${empresa}. ${pq}${f?.fim_motivo ? ` Motivo: ${f.fim_motivo}.` : ''}`,
    tot > 0 ? `Fica só a taxa de diagnóstico: ${brl(tot)}${falta <= 0 ? ', já paga' : ''}.${pix && falta > 0 ? ` Chave Pix: ${pix}.` : ''}` : 'Não há nada a pagar.', `OS ${p.numero}.`].join(' ').replace(/\.\./g, '.');
}
export function msgOrcamento(p, c, empresa, link) {
  return `Olá, ${nome1(c)}! O orçamento do seu ${aparelhoDe(p)} ficou em ${brl(p.total)}. Aprova? ${link ? `Responda por aqui: ${link}` : 'É só responder esta mensagem.'} OS ${p.numero}, ${empresa}.`;
}
// orçamento escrito por inteiro no WhatsApp: o cliente aprova respondendo SIM, sem abrir link (o link vai junto só se a empresa quiser)
export function msgOrcamentoTexto(p, c, empresa, { itens = [], link = '' } = {}) {
  const ls = itens.filter((i) => Number(i.qtd) > 0).map((i) => `- ${Number(i.qtd) !== 1 ? `${String(i.qtd).replace('.', ',')} × ` : ''}${i.descricao}: ${brl(Number(i.qtd) * Number(i.preco))}`);
  return [`Olá, ${nome1(c)}! Segue o orçamento da OS ${p.numero}, ${empresa}.`, `Aparelho: ${aparelhoDe(p)}`, ls.length ? `Serviço:\n${ls.join('\n')}` : '', Number(p.desconto) > 0 ? `Desconto: ${brl(p.desconto)}` : '',
    `Total: ${brl(p.total)}`, p.prazo ? `Prazo: pronto até ${dataBR(p.prazo)}` : '', p.validade ? `Orçamento vale até ${dataBR(p.validade)}` : '',
    'Para aprovar, responda SIM aqui mesmo. Se não quiser fazer, responda NÃO.', link ? `Se preferir, veja e aprove pelo link: ${link}` : ''].filter(Boolean).join('\n');
}
export function msgRecebido(p, c, empresa) {
  return `Olá, ${nome1(c)}! Recebemos seu ${aparelhoDe(p)} na ${empresa}. OS ${p.numero}${p.prazo ? `, previsão ${dataBR(p.prazo)}` : ''}. Avisamos por aqui quando tiver o orçamento.`;
}

// padrão de desbloqueio 3x3: pontos de 1 a 9, sem repetir, pelo menos 4
export const padraoOk = (s) => { if (!/^[1-9](-[1-9]){3,8}$/.test(s || '')) return false; const l = s.split('-'); return new Set(l).size === l.length; };
export const padraoTexto = (s) => (s ? s.split('-').join(' → ') : '');
export const segundos = (t0) => Math.round((Date.now() - t0) / 1000);

// comprovante de recebimento: papel 'a4' ou '80' (bobina térmica de 80 mm). Termos curtos e a assinatura.
export function comprovante({ papel = 'a4', empresa, endereco, telefone, logo, termo, p, c, f, assinatura, assinou, quem, quando }) {
  const linhas = [['Cliente', c?.nome], ['Telefone', c?.telefone], ...ficha(f), ['Previsão', p.prazo ? dataBR(p.prazo) : 'A combinar'], ['Orçamento', Number(p.total) > 0 ? brl(p.total) : 'Depois da avaliação'], ['Recebido por', quem]].filter(([, v]) => v);
  const tx = Number(f?.taxa_diagnostico) || 0;
  const termos = [`Garantia de ${GARANTIA} dias do serviço feito, contada da entrega. Não cobre queda, líquido ou aparelho aberto por outra pessoa.`, 'O conserto só começa depois que você aprovar o orçamento.', ...(tx > 0 ? [taxaTexto(tx)] : []),
    `Retire em até ${RETIRADA} dias depois do aviso de pronto. Traga este comprovante ou um documento com foto.`, 'Faça cópia dos seus arquivos: no conserto, dados podem se perder.'];
  const dia = quando || p.criado || new Date().toISOString(), cab = `${esc(empresa)}`, sub = esc([endereco, telefone].filter(Boolean).join(', '));
  const ass = `<div class="rc-ass"><div class="rc-linha">${assinatura ? `<img src="${esc(assinatura)}" alt="">` : ''}</div><span>${assinou ? esc(assinou) : 'Assinatura do cliente'}</span></div>`;
  const ck = conferencia(f);
  if (papel === '80') return `<article class="recibo p80 os-rec"><h1>${cab}</h1>${sub ? `<p>${sub}</p>` : ''}<p class="rc-num"><b>OS ${esc(p.numero)}</b> · ${dataBR(dia)} ${horaBR(dia)}</p><p><b>Comprovante de recebimento</b></p>
    <table>${linhas.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="d">${esc(v)}</td></tr>`).join('')}</table>${ck.length ? `<p><b>Conferência na entrada</b></p><table>${ck.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="d">${esc(v)}</td></tr>`).join('')}</table>` : ''}<ol class="rc-termos">${termos.map((t) => `<li>${esc(t)}</li>`).join('')}</ol>${termo ? `<p class="rc-termos">${esc(termo)}</p>` : ''}${ass}</article>`;
  return `<article class="folha os os-rec"><header><div>${logo ? `<img class="logo-emp" src="${esc(logo)}" alt="">` : ''}<h1>${cab}</h1><p>${sub}</p></div><p class="num">Comprovante de recebimento<b>OS ${esc(p.numero)}</b></p></header>
    <p>Recebido em ${dataBR(dia)} às ${horaBR(dia)}.</p><dl class="fatos">${linhas.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
    ${ck.length ? `<h2>Conferência na entrada</h2><dl class="fatos rc-conf">${ck.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}<h2>Combinados</h2><ol class="rc-termos">${termos.map((t) => `<li>${esc(t)}</li>`).join('')}</ol>${termo ? `<p class="quebra termo">${esc(termo)}</p>` : ''}${ass}</article>`;
}

// ---------------------------------------------------------------- parte 2 (22-assistencia2.sql)
// conferência de entrada: cada item ok, avaria ou não deu para testar (aparelho que não liga não testa câmera)
export const CHECK = [['tela', 'Tela'], ['traseira', 'Carcaça e traseira'], ['camera', 'Câmera'], ['botoes', 'Botões'], ['som', 'Alto-falante e microfone'], ['conector', 'Conector de carga'],
  ['biometria', 'Biometria ou Face ID'], ['liga', 'Liga?'], ['molhado', 'Sinal de líquido'], ['riscos', 'Riscos']];
// notebook tem a sua lista (parte 3, 26-assistencia3.sql): o banco recusa chave de uma lista no aparelho da outra
export const CHECK_NOTE = [['liga', 'Liga?'], ['carregador', 'Carregador'], ['bateria', 'Bateria'], ['tela', 'Tela'], ['dobradica', 'Dobradiça'], ['teclado', 'Teclado'], ['touchpad', 'Touchpad'],
  ['usb', 'Portas USB'], ['armazenamento', 'Armazenamento (HD ou SSD)'], ['molhado', 'Sinal de líquido']];
export const checkDe = (ap) => (ap === 'notebook' ? CHECK_NOTE : CHECK);
const TODOS = [...CHECK, ...CHECK_NOTE.filter(([k]) => !CHECK.some(([x]) => x === k))];
const ROT = { liga: { ok: 'Liga', avaria: 'Não liga' }, molhado: { ok: 'Seco', avaria: 'Molhado' }, riscos: { ok: 'Sem riscos', avaria: 'Com riscos' }, bateria: { ok: 'Segura carga', avaria: 'Não segura carga' },
  armazenamento: { ok: 'Reconhece', avaria: 'Não reconhece' }, dobradica: { ok: 'Firme', avaria: 'Com folga ou quebrada' } };
const AVARIA = { tela: 'Tela com avaria', traseira: 'Carcaça ou traseira com avaria', camera: 'Câmera com defeito', botoes: 'Botões com defeito', som: 'Som ou microfone com defeito', conector: 'Conector de carga com defeito', biometria: 'Biometria ou Face ID não funciona', liga: 'Não liga', molhado: 'Molhado', riscos: 'Riscos',
  carregador: 'Carregador com defeito', bateria: 'Bateria não segura carga', dobradica: 'Dobradiça com folga ou quebrada', teclado: 'Teclado com defeito', touchpad: 'Touchpad com defeito', usb: 'Portas USB com defeito', armazenamento: 'HD ou SSD não reconhece' };
export const checkTexto = (k, v) => (v === 'nt' ? 'Não testado' : ROT[k]?.[v] || (v === 'ok' ? 'OK' : v === 'avaria' ? 'Avaria' : ''));
// as avarias viram o "estado ao receber" (lista curta que já aparece na ficha antiga)
export const estadoDoCheck = (ck = {}, ap) => [...checkDe(ap), ...TODOS.filter(([k]) => !checkDe(ap).some(([x]) => x === k))].filter(([k]) => ck[k] === 'avaria').map(([k]) => AVARIA[k]);
export const conferencia = (f) => [...checkDe(f?.aparelho), ...TODOS.filter(([k]) => !checkDe(f?.aparelho).some(([x]) => x === k))].filter(([k]) => f?.checklist?.[k]).map(([k, n]) => [n.replace('?', ''), checkTexto(k, f.checklist[k])]);
// "Tudo OK, exceto…": o que não foi marcado vira OK; o que já tinha avaria ou "não testou" fica como está
export const tudoOk = (ap, ck = {}) => Object.fromEntries(checkDe(ap).map(([k]) => [k, ck[k] || 'ok']));
// no modo rápido cada toque passa para o próximo: OK, avaria, não testou e volta para OK
export const proximoCk = (v) => ({ ok: 'avaria', avaria: 'nt' })[v] || 'ok';
// trocou o tipo do aparelho: fica só o que existe na lista nova
export const ckDoTipo = (ap, ck = {}) => Object.fromEntries(Object.entries(ck).filter(([k]) => checkDe(ap).some(([x]) => x === k)));

// situação da bancada: a etapa do pedido mais a subsituação da ficha (a que não combina com a etapa é ignorada)
export const SITUACOES = [{ k: 'recebido', n: 'Recebido', e: 'orcamento' }, { k: 'diagnostico', n: 'Em diagnóstico', e: 'orcamento' }, { k: 'aprovacao', n: 'Aguardando aprovação', e: 'orcamento' },
  { k: 'peca', n: 'Aguardando peça', e: 'fila' }, { k: 'fila', n: 'Aprovado, na fila', e: 'fila' }, { k: 'reparo', n: 'Em reparo', e: 'fazendo' }, { k: 'teste', n: 'Em teste', e: 'fazendo' },
  { k: 'pronto', n: 'Pronto', e: 'pronto' }, { k: 'entregue', n: 'Entregue', e: 'concluido' }];
const SIT = Object.fromEntries(SITUACOES.map((s) => [s.k, s]));
// fim sem conserto (parte 3): o aparelho volta para o cliente pela entrega de sempre, sem cobrar o conserto
export const FINS = [{ k: 'sem_conserto', n: 'Sem conserto', e: 'pronto' }, { k: 'recusado', n: 'Orçamento recusado', e: 'pronto' }, { k: 'devolvido', n: 'Devolvido sem reparo', e: 'pronto' }];
export const fimDe = (k) => FINS.find((x) => x.k === k) || null;
export function situacaoDe(p, f) {
  const s = f?.situacao, e = p?.etapa;
  if (e === 'cancelado') return { k: 'cancelado', n: 'Cancelado', e };
  if (e === 'concluido') return f?.fim ? { k: 'entregue', n: 'Devolvido sem conserto', e } : SIT.entregue;
  if (e === 'pronto' && fimDe(f?.fim)) return fimDe(f.fim); if (e === 'pronto') return SIT.pronto;
  if (e === 'fazendo') return s === 'teste' ? SIT.teste : SIT.reparo;
  if (e === 'fila') return s === 'peca' ? SIT.peca : SIT.fila;
  if (s === 'diagnostico' || s === 'aprovacao') return SIT[s];
  return Number(p?.total) > 0 ? SIT.aprovacao : SIT.recebido;
}

// peças
export const QUALIDADES = [['original', 'Original'], ['oem', 'OEM (mesma fábrica)'], ['paralela', 'Paralela']];
export const disponivel = (r) => Math.round(((Number(r?.fisico) || 0) - (Number(r?.reservado) || 0)) * 1000) / 1000;
// garantia: dias que faltam (negativo = venceu há tantos dias)
export function garantiaResta(p) {
  if (p?.etapa !== 'concluido' || !p.concluido_em || !Number(p.garantia_dias)) return null;
  const ate = maisDias(diaDe(p.concluido_em), Number(p.garantia_dias)); return Math.round((new Date(ate + 'T12:00:00') - new Date(hoje() + 'T12:00:00')) / 864e5);
}

// comprovante de entrega: o que foi feito, quanto, a garantia, quem retirou (com documento) e a assinatura. Sem senha.
export function comprovanteEntrega({ papel = 'a4', empresa, endereco, telefone, logo, p, c, f, itens = [], ret }) {
  const dia = ret?.em || p.concluido_em || new Date().toISOString(), g = Number(p.garantia_dias) || 0, ate = g ? dataBR(maisDias(diaDe(dia), g)) : '';
  const linhas = [['Cliente', c?.nome], ['Aparelho', f ? [TIPOS.find(([k]) => k === f.aparelho)?.[1], f.marca, f.modelo].filter(Boolean).join(' ') : p.objeto], [rotuloSerie(f), f?.serie],
    ['Total', brl(p.total)], ['Pago', brl(p.pago)], ['Garantia até', f?.fim ? 'Sem garantia: não houve conserto' : ate ? `${ate} (${g} dias)` : 'Sem garantia'],
    ['Retirado por', ret ? `${ret.nome}${ret.quem === 'outro' ? ' (outra pessoa)' : ''}` : ''], ['Documento', ret?.documento]].filter(([, v]) => v);
  const its = itens.map((i) => [`${qtdBR(i.qtd)} × ${i.descricao}`, brl(Number(i.qtd) * Number(i.preco))]);
  const sub = esc([endereco, telefone].filter(Boolean).join(', '));
  const ass = `<div class="rc-ass"><div class="rc-linha">${ret?.assinatura ? `<img src="${esc(ret.assinatura)}" alt="">` : ''}</div><span>${ret ? esc(ret.nome) : 'Assinatura de quem retirou'}</span></div>`;
  const fim = fimDe(f?.fim), titulo = fim ? 'Comprovante de devolução' : 'Comprovante de entrega';
  const termo = fim ? `Recebi o aparelho de volta sem conserto${fim.k === 'sem_conserto' ? '' : ` (${fim.n.toLowerCase()})`}, no mesmo estado em que deixei.${f.fim_motivo ? ` Motivo: ${String(f.fim_motivo).replace(/\.$/, '')}.` : ''} Não há garantia de serviço, porque o conserto não foi feito.`
    : `Recebi o aparelho funcionando e conferido. A garantia cobre o serviço feito${g ? ` por ${g} dias` : ''}; não cobre queda, líquido ou aparelho aberto por outra pessoa.`;
  if (papel === '80') return `<article class="recibo p80 os-rec"><h1>${esc(empresa)}</h1>${sub ? `<p>${sub}</p>` : ''}<p class="rc-num"><b>OS ${esc(p.numero)}</b> · ${dataBR(dia)} ${horaBR(dia)}</p><p><b>${titulo}</b></p>
    ${its.length ? `<table>${its.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="d">${esc(v)}</td></tr>`).join('')}</table>` : ''}<table>${linhas.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="d">${esc(v)}</td></tr>`).join('')}</table><p class="rc-termos">${esc(termo)}</p>${ass}</article>`;
  return `<article class="folha os os-rec"><header><div>${logo ? `<img class="logo-emp" src="${esc(logo)}" alt="">` : ''}<h1>${esc(empresa)}</h1><p>${sub}</p></div><p class="num">${titulo}<b>OS ${esc(p.numero)}</b></p></header>
    <p>${fim ? 'Devolvido' : 'Entregue'} em ${dataBR(dia)} às ${horaBR(dia)}.</p>${its.length ? `<table class="itens"><tbody>${its.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="d">${esc(v)}</td></tr>`).join('')}</tbody></table>` : ''}<dl class="fatos">${linhas.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
    <p class="rc-termos">${esc(termo)}</p>${ass}</article>`;
}

// ---------------------------------------------------------------- parte 4 (28-assistencia4.sql)
// taxa de diagnóstico: o mesmo texto no comprovante de entrada, no link do cliente e na tela de receber
export const taxaTexto = (v) => `Se não aprovar o conserto, cobra ${brl(v)} de diagnóstico.`;
// peça de outra qualidade no lugar da original aprovada: o motivo é um toque (ou texto)
export const MOTIVOS_TROCA = ['Cliente pediu a mais barata', 'Original em falta', 'Prazo: a original demora'];
// como o cliente lê a qualidade da peça no link
export const QUAL_CLIENTE = { original: 'Original', oem: 'OEM (mesma fábrica, sem a marca)', paralela: 'Paralela (de outra fábrica)' };
// esperando o cliente aprovar (o mesmo "Aguardando aprovação" da bancada) e há quantos dias
export const esperaCliente = (p, f) => p?.etapa === 'orcamento' && Number(p?.total) > 0 && !f?.fim && f?.situacao !== 'diagnostico';
export const diasDesde = (t, h = hoje()) => (t ? Math.max(0, Math.round((new Date(h + 'T12:00:00') - new Date(diaDe(t) + 'T12:00:00')) / 864e5)) : 0);
export const haDias = (n) => (n <= 0 ? 'desde hoje' : n === 1 ? 'há 1 dia' : `há ${n} dias`);
export function msgLembrete(p, c, empresa, link, dias = 0) {
  return `Olá, ${nome1(c)}! Passando para lembrar do orçamento do seu ${aparelhoDe(p)}: ${brl(p.total)}${dias > 0 ? `, enviado ${haDias(dias)}` : ''}. O conserto começa assim que você aprovar.${link ? ` Para ver e aprovar: ${link}` : ' É só responder SIM por aqui.'} OS ${p.numero}, ${empresa}.`;
}
// bloco que aparece no link do orçamento (orcamento.html) quando é OS de aparelho: qualidade de cada peça e a taxa de diagnóstico
export function linkOS(x) {
  if (!x) return '';
  const ps = (x.pecas || []).filter((y) => QUAL_CLIENTE[y.qualidade]), tx = Number(x.taxa) || 0, espera = x.etapa === 'orcamento' && !x.fim;
  if (!ps.length && !(tx > 0 && espera)) return '';
  return `<section class="os-link">${ps.length ? `<h2>Qualidade das peças</h2><ul>${ps.map((y) => `<li><span>${esc(y.descricao)}</span> <b class="q-${esc(y.qualidade)}">${esc(QUAL_CLIENTE[y.qualidade])}</b></li>`).join('')}</ul>
    <p>Original é a peça da marca. OEM sai da mesma fábrica, sem a marca. Paralela é de outra fábrica: custa menos e pode ter acabamento diferente.</p>` : ''}${tx > 0 && espera ? `<p><b>${esc(taxaTexto(tx))}</b></p>` : ''}</section>`;
}
