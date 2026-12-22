// Anshar · dedetização, parte 7: contas sem tela (quem confere tudo é o banco, 42-dedetizacao7.sql).
export const NIVEIS = ['Nenhuma', 'Baixa', 'Média', 'Alta'];
export const CEUS = [['sol', 'Sol'], ['nublado', 'Nublado'], ['garoa', 'Garoa'], ['chuva', 'Chuva']];
export const VENTOS = [['calmo', 'Sem vento ou calmo'], ['moderado', 'Moderado'], ['forte', 'Forte']];
const n = (v) => { const t = String(v ?? '').trim().replace(',', '.'); return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null; };
const br = (v) => Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const data = (d) => String(d).slice(0, 10).split('-').reverse().join('/');
// produto gasto na calda e o aviso quando passa do máximo do rótulo que a empresa cadastrou
export function calda(litros, dose, usado) {
  const l = n(litros), d = n(dose?.dose), m = n(dose?.maxima); if (l == null || !l || d == null) return null;
  const gasto = Math.round(l * d * 1000) / 1000, u = n(usado) ?? gasto;
  return { gasto, passou: m != null && u > l * m + 1e-9, teto: m != null ? Math.round(l * m * 1000) / 1000 : null };
}
// licença sanitária e responsável técnico: o que venceu, desde quando, o que fica parado e o que fazer
export function documentos(cfg = {}, hoje) {
  const um = (nome, val, vencida) => {
    if (!val || val >= hoje) return null;
    const desde = new Date(val + 'T12:00:00Z'); desde.setUTCDate(desde.getUTCDate() + 1);
    const dias = Math.round((new Date(hoje + 'T12:00:00Z') - desde) / 864e5) + 1;
    return { titulo: `${nome} ${vencida}`, quando: `Valia até ${data(val)}. Está ${vencida} desde ${data(desde.toISOString())} (${br(dias)} ${dias === 1 ? 'dia' : 'dias'}).`,
      bloqueia: `Não sai certificado de nenhuma aplicação feita depois de ${data(val)}. A agenda continua funcionando.`,
      fazer: 'Renove o documento e ponha a data nova em Administração, Empresa.' };
  };
  return [um('Licença sanitária', cfg.licenca_validade, 'vencida'), um('Documento do responsável técnico', cfg.rt_validade, 'vencido')].filter(Boolean);
}
// uma linha por ambiente e praga, com o nível em cada visita (da mais antiga para a mais nova)
export function evolucao(linhas = []) {
  const visitas = []; for (const x of linhas) if (!visitas.some((v) => v.pedido === x.pedido)) visitas.push({ pedido: x.pedido, quando: x.quando });
  const m = new Map();
  for (const x of linhas) { const k = x.ambiente + '|' + x.praga; if (!m.has(k)) m.set(k, { ambiente: x.ambiente, praga: x.praga, niveis: visitas.map(() => null) }); m.get(k).niveis[visitas.findIndex((v) => v.pedido === x.pedido)] = x.nivel; }
  return { visitas, linhas: [...m.values()] };
}
