// Assistência técnica, parte 8: listas, textos e contas sem tela. Testadas em testes/novo-assistencia8.test.mjs.
import { esc, brl, dataBR, num } from './util.js';

export const CAUSAS = ['Queda ou pancada', 'Contato com líquido', 'Desgaste de uso', 'Defeito de fabricação da peça', 'Software ou atualização', 'Energia ou carregador ruim', 'Conserto anterior mal feito', 'Outro'];
export const QUALIDADES = { original: 'Original', premium: 'Premium', oem: 'OEM', paralela: 'Paralela', sucata: 'Retirada de sucata' };
export const CONTAS = { nv: 'Não verificado', livre: 'Livre', bloqueado: 'Bloqueado' };
export const CONTA_QUAIS = ['iCloud (Apple)', 'Conta Google', 'Conta Samsung', 'Gerenciamento de empresa (MDM)'];
export const AVISOS = { recebido: 'Aparelho recebido', diagnosticado: 'Diagnóstico feito', aprovacao: 'Aguardando aprovação', peca_encomendada: 'Peça encomendada', peca_chegou: 'Peça chegou', pronto: 'Pronto para retirar', garantia: 'Garantia acabando' };
export const ETAPAS_LOTE = [['recebido', 'Recebido'], ['diagnostico', 'Em diagnóstico'], ['aprovacao', 'Esperando aprovar'], ['fila', 'Na fila'], ['reparo', 'Em reparo'], ['pronto', 'Pronto']];

// qual aviso faz sentido agora (null = não há o que avisar)
export function avisoDaVez({ etapa, total, situacao, encomenda, resta, diag }) {
  if (etapa === 'cancelado') return null;
  if (etapa === 'concluido') return resta != null && resta >= 0 ? 'garantia' : null;
  if (etapa === 'pronto') return 'pronto';
  if (encomenda === 'encomendada') return 'peca_encomendada';
  if (encomenda === 'chegou') return 'peca_chegou';
  if (etapa === 'orcamento') return Number(total) > 0 && situacao !== 'diagnostico' ? 'aprovacao' : diag || situacao === 'diagnostico' ? 'diagnosticado' : 'recebido';
  return diag || etapa === 'fazendo' ? 'diagnosticado' : 'recebido';
}
// textos das etapas que ainda não tinham mensagem pronta
export function textoAviso(tipo, { cliente, aparelho, numero, empresa, defeito, previsao, ate }) {
  const oi = `Olá${cliente ? `, ${cliente}` : ''}!`, fim = ` OS ${numero}, ${empresa}.`;
  if (tipo === 'diagnosticado') return `${oi} Já olhamos o seu ${aparelho}.${defeito ? ` Encontramos: ${String(defeito).replace(/[.\s]+$/, '')}.` : ''} Qualquer dúvida é só responder por aqui.${fim}`;
  if (tipo === 'peca_encomendada') return `${oi} A peça para o seu ${aparelho} foi encomendada${previsao ? `, com previsão de chegada em ${dataBR(previsao)}` : ''}. Avisamos quando chegar.${fim}`;
  if (tipo === 'peca_chegou') return `${oi} A peça do seu ${aparelho} chegou e ele segue para o conserto.${fim}`;
  if (tipo === 'garantia') return `${oi} A garantia do serviço no seu ${aparelho} vai até ${dataBR(ate)}. Se notar qualquer problema, traga antes dessa data.${fim}`;
  return `${oi}${fim}`;
}
export const causaDe = (d) => (!d ? '' : d.causa === 'Outro' ? d.causa_outra || 'Outro' : [d.causa, d.causa_outra].filter(Boolean).join(': '));
export function diagHTML(d) {
  if (!d) return '';
  const l = [['Defeito encontrado', d.defeito], ['Causa provável', causaDe(d)], ['O que foi feito', d.feito], ['Peças necessárias', d.pecas]].filter((x) => x[1]);
  return l.length ? `<p><b>Diagnóstico técnico</b></p>${l.map(([k, v]) => `<p>${k}: ${esc(v)}</p>`).join('')}` : '';
}
export const pecaTexto = (x) => [x.descricao, QUALIDADES[x.qualidade], x.lote && `lote ou série ${x.lote}`, x.fornecedor && `de ${x.fornecedor}`].filter(Boolean).join(', ');
export const pecasTexto = (l) => (l?.length ? `<small>Peça instalada: ${l.map((x) => esc(pecaTexto(x))).join('; ')}</small>` : '');
export const pecasHTML = (l) => (l?.length ? `<p><b>Peças instaladas (cobertas pela garantia)</b></p>${l.map((x) => `<p>${esc([x.descricao, QUALIDADES[x.qualidade], x.lote && `lote ou série ${x.lote}`].filter(Boolean).join(', '))}</p>`).join('')}` : '');
export const tempo = (h) => (h == null ? 'sem dado' : Number(h) < 48 ? `${String(Math.round(Number(h) * 10) / 10).replace('.', ',')} h` : `${String(Math.round(Number(h) / 2.4) / 10).replace('.', ',')} dias`);
export const margemTexto = (m) => `${brl(m.total)} cobrado, menos ${brl(m.pecas)} de peças e ${brl(m.terceiro)} de terceiro = ${brl(m.margem)}`;

// linhas do caderno: o que falta em cada uma, repetidas na própria lista, e o formato que o banco grava
const so = (t) => String(t || '').replace(/\D/g, '');
export const linhaVazia = (l) => !['nome', 'telefone', 'modelo', 'defeito', 'valor'].some((k) => String(l[k] || '').trim());
export function confereLote(linhas, hojeISO) {
  const vistos = new Set();
  return linhas.filter((l) => !linhaVazia(l)).map((l) => {
    const erros = [];
    if (String(l.nome || '').trim().length < 2) erros.push('falta o nome');
    if (so(l.telefone).length < 10) erros.push('telefone sem DDD');
    if (String(l.modelo || '').trim().length < 2) erros.push('falta o modelo');
    if (String(l.defeito || '').trim().length < 3) erros.push('falta o defeito');
    if (l.data && l.data > hojeISO) erros.push('data no futuro');
    const valor = String(l.valor || '').trim() ? num(l.valor) : 0; if (valor < 0) erros.push('valor negativo');
    const k = `${so(l.telefone)}|${String(l.modelo || '').trim().toLowerCase()}`, repetida = vistos.has(k); vistos.add(k);
    return { nome: String(l.nome || '').trim(), telefone: String(l.telefone || '').trim(), modelo: String(l.modelo || '').trim(), defeito: String(l.defeito || '').trim(), etapa: l.etapa || 'recebido', data: l.data || hojeISO, valor, erros, repetida };
  });
}
