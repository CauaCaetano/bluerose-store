// Limite da semana do empregado: Emenda Constitucional 141/2026 (42 h desde 16/12/2026, 40 h desde 16/12/2027, sempre com 2 folgas). Mais de 6 h no dia pede 1 h de almoço (CLT, art. 71).
const min = (t) => { const m = /^(\d{1,2}):(\d{2})/.exec(t || ''); return m ? m[1] * 60 + Number(m[2]) : null; };
export const limiteSemana = (dia) => (dia >= '2027-12-16' ? 40 : dia >= '2026-12-16' ? 42 : 44);
const h = (m) => `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`;
export function somaSemana({ dias = [], ini, fim, pausa_ini, pausa_fim }, dia) {
  const a = min(ini), b = min(fim), p = min(pausa_ini), q = min(pausa_fim), n = dias.length;
  if (!n || a === null || b === null || b <= a) return null;
  const pausa = p !== null && q !== null && q > p ? q - p : 0, d = b - a - pausa, lim = limiteSemana(dia), avisos = [];
  if (d * n > lim * 60) avisos.push(`Passa das ${lim} horas por semana que a lei permite para empregado.`);
  if (n > (lim === 44 ? 6 : 5)) avisos.push(`Empregado precisa de ${lim === 44 ? '1 folga' : '2 folgas'} por semana.`);
  if (d > 360 && pausa < 60) avisos.push('Mais de 6 horas no dia pede pelo menos 1 hora de almoço.');
  return { total: d * n, texto: `${n} ${n === 1 ? 'dia' : 'dias'} de ${h(d)}: ${h(d * n)} por semana.`, avisos };
}
