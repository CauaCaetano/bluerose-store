// Anshar · assistência técnica: textos e contas sem tela (ficha de entrada, mensagens do WhatsApp, comprovante). Fácil de ler e testar.
// A senha do aparelho nunca passa por aqui: o comprovante e as listas não recebem esse campo.
import { esc, brl, dataBR, horaBR } from './util.js';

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
    ['Estado ao receber', (f.estado || []).join(', ') || 'Sem marcas anotadas'], ['Defeito relatado', f.defeito || 'Não anotado'], ['Senha', f.tem_senha ? 'Guardada no sistema' : 'Não deixou']];
}

// WhatsApp: texto pronto, sem digitar
export function msgPronto(p, c, empresa) {
  const tot = Number(p.total) || 0, pago = Number(p.pago) || 0, falta = Math.round((tot - pago) * 100) / 100;
  const valor = tot <= 0 ? '' : falta <= 0 ? ` Valor: ${brl(tot)}, já está pago.` : pago > 0 ? ` Falta pagar ${brl(falta)}.` : ` Valor: ${brl(tot)}.`;
  return `Olá, ${nome1(c)}! Seu ${aparelhoDe(p)} está pronto.${valor} Pode retirar aqui na ${empresa}. OS ${p.numero}.`.replace(/ {2,}/g, ' ');
}
export function msgOrcamento(p, c, empresa, link) {
  return `Olá, ${nome1(c)}! O orçamento do seu ${aparelhoDe(p)} ficou em ${brl(p.total)}. Aprova? ${link ? `Responda por aqui: ${link}` : 'É só responder esta mensagem.'} OS ${p.numero}, ${empresa}.`;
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
  const termos = [`Garantia de ${GARANTIA} dias do serviço feito, contada da entrega. Não cobre queda, líquido ou aparelho aberto por outra pessoa.`, 'O conserto só começa depois que você aprovar o orçamento.',
    `Retire em até ${RETIRADA} dias depois do aviso de pronto. Traga este comprovante ou um documento com foto.`, 'Faça cópia dos seus arquivos: no conserto, dados podem se perder.'];
  const dia = quando || p.criado || new Date().toISOString(), cab = `${esc(empresa)}`, sub = esc([endereco, telefone].filter(Boolean).join(', '));
  const ass = `<div class="rc-ass"><div class="rc-linha">${assinatura ? `<img src="${esc(assinatura)}" alt="">` : ''}</div><span>${assinou ? esc(assinou) : 'Assinatura do cliente'}</span></div>`;
  if (papel === '80') return `<article class="recibo p80 os-rec"><h1>${cab}</h1>${sub ? `<p>${sub}</p>` : ''}<p class="rc-num"><b>OS ${esc(p.numero)}</b> · ${dataBR(dia)} ${horaBR(dia)}</p><p><b>Comprovante de recebimento</b></p>
    <table>${linhas.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="d">${esc(v)}</td></tr>`).join('')}</table><ol class="rc-termos">${termos.map((t) => `<li>${esc(t)}</li>`).join('')}</ol>${termo ? `<p class="rc-termos">${esc(termo)}</p>` : ''}${ass}</article>`;
  return `<article class="folha os os-rec"><header><div>${logo ? `<img class="logo-emp" src="${esc(logo)}" alt="">` : ''}<h1>${cab}</h1><p>${sub}</p></div><p class="num">Comprovante de recebimento<b>OS ${esc(p.numero)}</b></p></header>
    <p>Recebido em ${dataBR(dia)} às ${horaBR(dia)}.</p><dl class="fatos">${linhas.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
    <h2>Combinados</h2><ol class="rc-termos">${termos.map((t) => `<li>${esc(t)}</li>`).join('')}</ol>${termo ? `<p class="quebra termo">${esc(termo)}</p>` : ''}${ass}</article>`;
}
