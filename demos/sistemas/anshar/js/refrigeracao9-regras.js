// Anshar · refrigeração parte 9: contas e textos sem tela (pendências, pacote do PMOC, tempos, cilindro, busca do aparelho).
import { esc, dataBR, plural, semAcento } from './util.js';

export const GRAVIDADES = [['baixa', 'Pode esperar'], ['media', 'Precisa resolver'], ['alta', 'Urgente']];
export const SITUACOES_P = { aberta: 'Aberta', orcada: 'Orçada', aprovada: 'Aprovada', resolvida: 'Resolvida', recusada: 'Cliente recusou' };
export const emAberto = (x) => x.situacao !== 'resolvida' && x.situacao !== 'recusada';
export const gravidade = (g) => (GRAVIDADES.find(([k]) => k === g) || GRAVIDADES[1])[1];
export const haDias = (x) => (x.dias === 0 ? 'anotado hoje' : `há ${plural(x.dias, 'dia', 'dias')}`);

// o que entra no papel: o que continua aberto e o que foi anotado ou encerrado dentro do período
// o banco manda a hora em UTC: depois das 21h o dia já virou lá, mas não aqui
const diaAqui = (s) => (/T/.test(String(s || '')) || s instanceof Date ? new Date(s).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }) : String(s || '').slice(0, 10));
export const pendDoPeriodo = (l, de, ate) => (l || []).filter((x) => diaAqui(x.em) <= ate && (emAberto(x) || diaAqui(x.em) >= de || diaAqui(x.fim) >= de));
export function pendHTML(l, de, ate) {
  const p = pendDoPeriodo(l, de, ate);
  if (!p.length) return '';
  return `<section><h3>Problemas encontrados nos aparelhos (${p.length})</h3><table class="pm-tab"><thead><tr><th>Anotado em</th><th>Aparelho</th><th>Problema</th><th>Gravidade</th><th>Situação</th></tr></thead><tbody>${p.map((x) => `<tr><td>${dataBR(diaAqui(x.em))}</td><td>${esc(x.aparelho)}${x.onde ? `<br><small>${esc(x.onde)}</small>` : ''}</td><td>${esc(x.descricao)}</td><td>${gravidade(x.gravidade)}</td><td>${SITUACOES_P[x.situacao] || ''}${x.fim ? ` em ${dataBR(x.fim)}` : ''}</td></tr>`).join('')}</tbody></table></section>`;
}

export function textoPacote({ cliente, empresa, de, ate }) {
  return `Olá, ${String(cliente || '').split(' ')[0]}! Aqui é da ${empresa}. Segue o pacote do PMOC de ${dataBR(de)} a ${dataBR(ate)}. O PDF vai em anexo.`;
}

export const minTxt = (m) => (m == null ? 'sem horário' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);

// diferença aceitável do cilindro. w vem do ans_rf_cilindros (kg); tol = {valor, tipo: 'g' | 'pct' do que saiu do cilindro}
export function limiteCil(w, tol) {
  const v = Number(tol?.valor ?? 50);
  return tol?.tipo === 'pct' ? Math.abs(Number(w.pesado) || 0) * v / 100 : v / 1000;
}
export const cilFora = (w, tol) => w.volta != null && Math.abs(Number(w.diferenca)) > limiteCil(w, tol) + 0.0005;
export const tolTxt = (tol) => `${String(Number(tol?.valor ?? 50)).replace('.', ',')}${tol?.tipo === 'pct' ? '% do que saiu do cilindro' : ' g'}`;

// achar o aparelho sem etiqueta: todas as palavras digitadas em qualquer lugar do nome, andar, ambiente ou etiqueta
export function acharAparelhos(lista, clienteId, texto) {
  const p = semAcento(texto || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!clienteId && !p.length) return [];
  return (lista || []).filter((e) => !e.desativado && (!clienteId || e.cliente_id === clienteId)).filter((e) => {
    const x = e.extra || {}, s = semAcento([e.nome, x.andar, x.local, x.etiqueta].filter(Boolean).join(' ')).toLowerCase();
    return p.every((w) => s.includes(w));
  });
}
