// Anshar · refrigeração parte 6 (36-refrigeracao6.sql): regras sem tela, para a tela e para os testes.
// Causa do retorno em garantia, peças trocadas, código da etiqueta do aparelho, PMOC do mês atrasado, respostas do lembrete e ferramentas.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const dataBR = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '');
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

// ---------------------------------------------------------------- retorno em garantia
export const CAUSAS = [['tecnico', 'Serviço mal feito', 'o técnico'], ['peca', 'Peça com defeito', 'a peça'], ['cliente', 'Uso do cliente', 'o cliente'], ['aparelho', 'Defeito do aparelho', 'o aparelho']];
export const causaNome = (k) => (CAUSAS.find((c) => c[0] === k) || [k, 'Sem causa marcada'])[1];
// período da fila: últimos N dias até hoje
export const PERIODOS_G = [[30, 'Últimos 30 dias'], [90, 'Últimos 90 dias'], [180, 'Últimos 6 meses'], [365, 'Último ano']];

// ---------------------------------------------------------------- peças trocadas
export const COMPONENTES = ['Compressor', 'Capacitor', 'Placa eletrônica', 'Motor do ventilador', 'Sensor de temperatura', 'Válvula de expansão', 'Serpentina', 'Contatora', 'Hélice ou turbina', 'Controle remoto'];
// "Outra peça" escrita pelo técnico: 2 a 60 letras, espaços juntados
export function componente(escolha, outro) {
  const t = String(escolha === 'outra' ? outro : escolha || '').replace(/\s+/g, ' ').trim();
  if (t.length < 2) throw new Error(escolha === 'outra' ? 'Escreva qual peça foi trocada.' : 'Escolha a peça trocada.');
  return t.slice(0, 60);
}
export const linhaPeca = (x) => `${dataBR(x.data)}: ${x.componente}${x.descricao ? ` (${x.descricao})` : ''}${x.numero != null ? `, OS ${x.numero}` : ''}${x.tecnico ? `, ${x.tecnico}` : ''}${x.garantia ? ', na garantia' : ''}`;

// ---------------------------------------------------------------- código da etiqueta do aparelho
// 6 letras e números; o que a pessoa digita pode vir com espaço, traço ou minúscula
export const limpaCodigo = (t) => String(t || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export const codigoOk = (t) => /^[A-Z0-9]{6}$/.test(limpaCodigo(t));
export const codigoBonito = (k) => { const c = limpaCodigo(k); return c.length === 6 ? `${c.slice(0, 3)}-${c.slice(3)}` : c; };
// o QR leva o link do app com o código: a câmera do celular abre a ficha direto
export const linkEtiqueta = (base, k) => `${String(base).split('#')[0]}#/rf-aparelhos?c=${limpaCodigo(k)}`;
// o código que veio de uma leitura (QR com o link ou só o código)
export function codigoLido(t) {
  const s = String(t || '').trim(), m = s.match(/[?&]c=([A-Za-z0-9-]{6,8})/);
  const k = limpaCodigo(m ? m[1] : s);
  return k.length === 6 ? k : '';
}
// etiqueta para imprimir e colar no aparelho (qr: o SVG pronto)
export function etiquetaHTML(e, { qr, empresa, telefone } = {}) {
  const dados = [e.marca, e.modelo, e.btu && `${e.btu} BTU`].filter(Boolean).join(' · ');
  return `<article class="rf6-etq"><div class="rf6-etq-qr">${qr || ''}</div><div class="rf6-etq-t"><b>${esc(empresa || '')}</b><span class="rf6-etq-cod">${esc(codigoBonito(e.codigo))}</span><span>${esc(e.etiqueta || e.nome || '')}</span>${dados ? `<small>${esc(dados)}</small>` : ''}${e.cliente ? `<small>${esc(e.cliente)}</small>` : ''}${telefone ? `<small>Assistência: ${esc(telefone)}</small>` : ''}</div></article>`;
}
export const TENSOES = ['', '127 V', '220 V', '380 V (trifásico)'];

// ---------------------------------------------------------------- PMOC do mês atrasado
export const SIT_MES = { sem_visita: 'Visita do mês não foi agendada', sem_data: 'Visita do mês sem data marcada', passou: 'Passou o dia da visita e não foi feita', nao_concluiu: 'O técnico não conseguiu concluir' };
export const faltamTexto = (n) => (n <= 0 ? 'o mês acaba hoje' : `faltam ${plural(n, 'dia', 'dias')} para o mês acabar`);

// ---------------------------------------------------------------- lembrete de limpeza
export const RESPOSTAS = [['', 'Ainda não respondeu'], ['quer', 'Quer marcar a limpeza'], ['nao_agora', 'Agora não'], ['nao_quer', 'Não quer mais']];
export const respostaNome = (k) => (RESPOSTAS.find((r) => r[0] === (k || '')) || ['', 'Ainda não respondeu'])[1];
// o lembrete de hoje deste cliente, se alguém já lembrou (ninguém lembra duas vezes no mesmo dia)
export const lembradoHoje = (lista, cliente, hoje) => (lista || []).find((x) => x.cliente_id === cliente && String(x.dia || '').slice(0, 10) === hoje) || null;

// ---------------------------------------------------------------- ferramentas
export const TIPOS_FERR = ['Manifold', 'Bomba de vácuo', 'Alicate amperímetro', 'Balança de gás', 'Vacuômetro', 'Detector de vazamento', 'Termômetro', 'Flangeador', 'Lavadora', 'Escada', 'Outro'];
export const diasCom = (desde, hoje) => (desde ? Math.max(0, Math.round((new Date(hoje + 'T12:00:00') - new Date(String(desde).slice(0, 10) + 'T12:00:00')) / 864e5)) : 0);

// ---------------------------------------------------------------- fila sem internet (peça trocada): cada item guarda quem fez e só sobe o da pessoa logada
export const daPessoa = (fila, eu) => (fila || []).filter((x) => x && x.eu && x.eu === eu);
export const semOs = (fila, ref) => (fila || []).filter((x) => x.ref !== ref);
// peças trocadas dentro do histórico do aparelho (janela "Histórico do aparelho")
export const pecasHist = (l) => ((l || []).length ? `<h4 class="rf6-sub">Peças trocadas</h4><ul class="rf6-pecas-h">${l.map((x) => `<li>${esc(linhaPeca(x))}</li>`).join('')}</ul>` : '');
// responsável técnico no relatório do cliente: nome, registro (CREA/CFT) e ART do contrato, com linha de assinatura
export const rtRel = (rt) => (rt?.nome ? `<section class="pm-assina rf6-rt"><div><span>${esc(rt.nome)}</span><small>Responsável técnico${rt.registro ? `, ${esc(rt.registro)}` : ''}${rt.art ? `. ${esc(rt.art_tipo || 'ART')} ${esc(rt.art)}` : ''}</small></div><div><span></span><small>Responsável pelo cliente</small></div></section>` : '');
