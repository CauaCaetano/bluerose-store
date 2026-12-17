// Hersa · pedaços que mais de uma tela usa. Arquivo de apoio (começa com _): não registra tela.
import * as N from '../nucleo.js';
import { esc, ic, chip, hoje } from '../nucleo.js';
import { centro } from '../geo.js';
import { janelas } from '../clima.js';

export const db = () => N.db;
export const conta = () => !!window.veltriaConta;
export const opt = (lista, sel, rot) => lista.map((x) => `<option value="${esc(x.id)}" ${x.id === sel ? 'selected' : ''}>${esc(rot ? rot(x) : x.nome)}</option>`).join('');

// quantos vizinhos atuais da fazenda já foram avisados (cada vizinho conta uma vez)
// link gerado ainda não é avisado (F29)
export const avisadosDe = (a, viz) => { const ids = new Set((a.avisos || []).filter((x) => x && x.estado !== 'gerado').map((x) => x.vizinhoId)); return (viz || []).filter((v) => ids.has(v.id)).length; };
export const stAp = (a) => { const s = N.STATUS_AP[a.status] || ['—', 'cinza']; return chip(s[0], s[1]); };
export const drones = (a) => [...new Set((a.voos || []).map((v) => v.droneId).concat(a.drones || []))].map((id) => (N.drone(id) || {}).nome).filter(Boolean).join(' e ');
const mesNome = (m) => ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'][m];
export function mesMapa() {
  const h = hoje(), dia = +h.slice(8, 10); let ano = +h.slice(0, 4), mes = +h.slice(5, 7) - 1;
  if (dia <= 15) { mes -= 1; if (mes < 0) { mes = 11; ano -= 1; } }
  const prox = new Date(Date.UTC(ano, mes + 1, 15));
  return { ano, mes, chave: `${ano}-${String(mes + 1).padStart(2, '0')}`, nome: mesNome(mes), vence: prox.toISOString().slice(0, 10) };
}

// janela boa: na conta vem da previsão real do talhão; na demonstração, um exemplo
export async function janelaDe(a, el) {
  if (!a) return;
  const t = N.talhao(a.talhaoId), c = t && centro(t.pol);
  if (!conta() || !c) { el.innerHTML = `${ic('ok')} Janela boa: 06:00 – 09:30 <small>(exemplo)</small>`; return; }
  try {
    const r = await janelas(c[0], c[1], db().cfg), w = r.janelas.filter((x) => x.dia === a.dia);
    el.innerHTML = w.length ? `${ic('ok')} Janela boa: ${w.map((x) => `${x.ini} – ${x.fim}`).join(' e ')}` : `<span class="laranja">${ic('alerta')} Sem janela boa nesse dia: pense em reagendar</span>`;
  } catch (e) { el.textContent = 'Previsão indisponível agora.'; }
}

// receitas para um <select>: as da mesma cultura primeiro; as de outra cultura num grupo à parte
const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
export const mesmaCultura = (a, b) => { const x = semAcento(a), y = semAcento(b); return !x || !y || x.startsWith(y) || y.startsWith(x); };
export function opcoesReceita(receitas, cultura, selId, rotulo) {
  const op = (r) => `<option value="${esc(r.id)}"${r.id === selId ? ' selected' : ''}>${esc(rotulo(r))}</option>`;
  const certas = receitas.filter((r) => mesmaCultura(r.cultura, cultura)), outras = receitas.filter((r) => !mesmaCultura(r.cultura, cultura));
  return certas.map(op).join('') + (outras.length ? `<optgroup label="Outras culturas (não recomendado)">${outras.map(op).join('')}</optgroup>` : '');
}
// "1 talhão", "2 talhões": plural certo para o número
export const pl = (n, um, varios) => { const v = Number(n) || 0; return `${v} ${v === 1 ? um : (varios || um + 's')}`; };

// receita que o sistema já sugere ao agendar ou escalar: do cliente, da mesma cultura, a mais recente que não venceu
export function receitaSugerida(receitas, { clienteId, talhaoId, cultura, hoje: dia } = {}) {
  const h = dia || N.hoje();
  const boas = (receitas || []).filter((r) => r && (!clienteId || !r.clienteId || r.clienteId === clienteId)
    && (!talhaoId || !(r.talhaoIds || []).length || r.talhaoIds.includes(talhaoId))
    && cultura && r.cultura && mesmaCultura(r.cultura, cultura)
    && (!r.validade || String(r.validade).slice(0, 10) >= h));
  boas.sort((a, b) => String(b.emitida || '').localeCompare(String(a.emitida || '')));
  return boas.length ? boas[0].id : '';
}
