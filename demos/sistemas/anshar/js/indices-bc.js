// IPCA e IGP-M acumulados em 12 meses, direto do Banco Central (séries 433 e 189 do SGS). Só busca os índices: nenhum dado da empresa sai daqui.
export const SERIES = { ipca: ['IPCA', 433], igpm: ['IGP-M', 189] };
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export function acumula(meses) {
  const l = (meses || []).slice(-12); if (l.length < 12 || l.some((m) => !Number.isFinite(Number(m.valor)))) return null;
  const [, mm, aaaa] = l[11].data.split('/');
  return { pct: Math.round((l.reduce((s, m) => s * (1 + Number(m.valor) / 100), 1) - 1) * 10000) / 100, ate: `${MES[Number(mm) - 1]}/${aaaa}` };
}
export async function indices(busca = fetch) {
  const r = await Promise.all(Object.entries(SERIES).map(async ([k, [nome, serie]]) => { try { const x = await busca(`https://api.bcb.gov.br/dados/serie/bcdata.sgs.${serie}/dados/ultimos/12?formato=json`, { signal: AbortSignal.timeout?.(8000) }), a = x.ok ? acumula(await x.json()) : null; return a && { id: k, nome, ...a }; } catch { return null; } }));
  return r.filter(Boolean);
}
