// Geral, parte 9: contas e textos sem tela (usados por geral9.js, ponte.js e pelos testes).
const so = (t) => String(t ?? '').replace(/\D/g, '');
const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const dBR = (d) => String(d).slice(0, 10).split('-').reverse().join('/');
const nBR = (n) => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const dias = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);

// ---------------------------------------------------------------- 1 · atendimento rápido
// o que foi digitado é telefone (só número e sinais, 8 dígitos ou mais) ou nome
export const ehTelefone = (t) => /^[\d\s()+.-]+$/.test(String(t || '').trim()) && so(t).length >= 8;
export function acharClientes(clientes, texto, max = 5) {
  const t = String(texto || '').trim(); if (t.length < 2) return [];
  const sem = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), d = /^[\d\s()+.-]+$/.test(t) ? so(t) : '', ps = sem(t).split(/\s+/);
  return clientes.filter((c) => c.ativo !== false && (d.length >= 3 ? so(c.telefone).includes(d.length > 11 && d.startsWith('55') ? d.slice(2) : d) : ps.every((p) => sem(c.nome).includes(p)))).slice(0, max);
}

// ---------------------------------------------------------------- 3 · previsto x usado
export function diferenca(l) {
  const p = Number(l.previsto) || 0, u = Number(l.usado) || 0, d = Math.round((u - p) * 1000) / 1000, un = l.unidade || 'un';
  return { d, texto: d === 0 ? 'Igual ao previsto' : d > 0 ? `${nBR(d)} ${un} a mais` : `${nBR(-d)} ${un} a menos` };
}

// ---------------------------------------------------------------- 4 · manutenção do carro
export const CUIDADOS = { oleo: 'Troca de óleo', pneus: 'Pneus', revisao: 'Revisão', seguro: 'Seguro', licenciamento: 'Licenciamento', outro: 'Outro' };
export const nomeCuidado = (x) => (x.tipo === 'outro' && x.nome) || CUIDADOS[x.tipo] || 'Manutenção';
export const AVISO_DIAS = 30, AVISO_KM = 1000;
// passou, está perto (30 dias ou 1.000 km) ou em dia; vale o que chegar primeiro
export function situacao(x, km, hoje) {
  const fd = x.prox_dia ? dias(hoje, String(x.prox_dia).slice(0, 10)) : null, fk = x.prox_km && km ? x.prox_km - km : null;
  const s = (fd !== null && fd < 0) || (fk !== null && fk <= 0) ? 'passou' : (fd !== null && fd <= AVISO_DIAS) || (fk !== null && fk <= AVISO_KM) ? 'perto' : 'ok';
  const t = [];
  if (fd !== null) t.push(fd < 0 ? `venceu em ${dBR(x.prox_dia)}` : fd === 0 ? 'vence hoje' : `até ${dBR(x.prox_dia)}`);
  if (x.prox_km) t.push(fk === null ? `aos ${nBR(x.prox_km)} km` : fk <= 0 ? `passou ${nBR(-fk)} km do combinado` : `faltam ${nBR(fk)} km`);
  return { s, texto: t.join(' ou ') };
}
export const avisosCarros = (carros, hoje) => (carros || []).flatMap((c) => (c.vence || []).map((x) => ({ carro: c.nome, nome: nomeCuidado(x), ...situacao(x, c.km, hoje) })).filter((x) => x.s !== 'ok'));

// ---------------------------------------------------------------- 5 · contatos do cliente
export const PAPEIS = { contrata: 'Contrata', acompanha: 'Acompanha o serviço', paga: 'Paga', assina: 'Assina' };
// o contato certo para cada conversa; sem ninguém marcado, vale o telefone do cadastro
export function contatoPara(contatos, cliente, papel) {
  const l = (contatos || []).filter((k) => k.cliente_id === cliente?.id && so(k.telefone).length >= 8);
  for (const p of papel === 'acompanha' ? ['acompanha', 'contrata'] : [papel]) { const k = l.find((x) => (x.papeis || []).includes(p)); if (k) return { nome: k.nome, telefone: k.telefone, papel: p }; }
  return { nome: cliente?.nome || '', telefone: cliente?.telefone || '', papel: null };
}

// ---------------------------------------------------------------- 6 · acordo de dívida
export function somaMes(d, n) { const [a, m, dia] = d.split('-').map(Number), u = new Date(Date.UTC(a, m + n, 0)).getUTCDate(), x = new Date(Date.UTC(a, m - 1 + n, Math.min(dia, u))); return x.toISOString().slice(0, 10); }
// entrada (opcional, hoje) e o resto em parcelas iguais todo mês; os centavos que sobram vão para a última
export function parcelar(total, n, primeira, entrada = 0, hoje = primeira) {
  total = r2(total); entrada = r2(entrada || 0); n = Math.trunc(Number(n));
  if (!(total > 0) || !(n >= 1 && n <= 36) || !/^\d{4}-\d\d-\d\d$/.test(primeira || '') || entrada < 0 || entrada >= total) return null;
  if (primeira < hoje || (entrada && n > 35)) return null;
  const resto = r2(total - entrada), v = Math.floor((resto * 100) / n + 1e-6) / 100; if (v <= 0) return null;
  const l = Array.from({ length: n }, (_, i) => ({ valor: i === n - 1 ? r2(resto - v * (n - 1)) : v, vencimento: somaMes(primeira, i) }));
  return entrada ? [{ valor: entrada, vencimento: hoje }, ...l] : l;
}

// ---------------------------------------------------------------- 7 · linha do tempo em frases
const ETAPA = { orcamento: 'Voltou para orçamento', fila: 'Pôs na fila', fazendo: 'Começou o serviço', pronto: 'Marcou como pronto', concluido: 'Concluiu o atendimento', cancelado: 'Cancelou o atendimento' };
const quando = (t) => { const d = new Date(t), o = { timeZone: 'America/Sao_Paulo' }; return `${d.toLocaleDateString('pt-BR', { ...o, day: '2-digit', month: '2-digit' })} às ${d.toLocaleTimeString('pt-BR', { ...o, hour: '2-digit', minute: '2-digit' })}`; };
export function frases(e) {
  const l = [];
  if (e.item) return [Number(e.qtd) > 0 ? `Colocou ${nBR(e.qtd)} de ${e.item}` : `Tirou ${nBR(-e.qtd)} de ${e.item}`];
  if (e.criou) l.push('Abriu o atendimento');
  if (e.tecnico) l.push(!e.tecnico.para ? `Tirou ${e.tecnico.de || 'quem estava'} do atendimento` : e.tecnico.de ? `Trocou quem faz: de ${e.tecnico.de} para ${e.tecnico.para}` : `Passou para ${e.tecnico.para}`);
  if (e.horario) l.push(!e.horario.para ? 'Tirou o horário marcado' : e.horario.de ? `Mudou o horário: de ${quando(e.horario.de)} para ${quando(e.horario.para)}` : `Marcou para ${quando(e.horario.para)}`);
  if (e.prazo) l.push(e.prazo.para ? `Combinou entregar até ${dBR(e.prazo.para)}` : 'Tirou a data de entrega');
  if (e.resposta) l.push(e.resposta === 'aceito' ? 'Cliente aprovou o orçamento' : 'Cliente recusou o orçamento');
  if (e.etapa && !e.criou) l.push(['concluido', 'cancelado'].includes(e.etapa.de) ? 'Reabriu o atendimento' : ETAPA[e.etapa.para] || 'Mudou a etapa');
  if (e.chegou) l.push(`Chegou ao local em ${quando(e.chegou)}`);
  if (e.saiu) l.push(`Saiu do local em ${quando(e.saiu)}`);
  return l;
}
// de quem é cada mensagem pronta: cobrança para quem paga, orçamento para quem contrata, visita e aviso de pronto para quem acompanha
export const papelDa = (k) => ({ cobranca: 'paga', orcamento: 'contrata', resposta: 'contrata', resumo: 'contrata', visita: 'acompanha', caminho: 'acompanha', pronto: 'acompanha' })[k] || null;
