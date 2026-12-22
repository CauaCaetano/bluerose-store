// Anshar · assistência, parte 9: textos e contas sem tela, e a página pública em que o cliente aceita o que apareceu no aparelho.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const dia = (s) => (s ? new Date(String(s).length === 10 ? `${s}T12:00:00` : s).toLocaleDateString('pt-BR') : '');
const reais = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const nome1 = (n) => String(n || '').trim().split(/\s+/)[0] || '';

export const linkAchado = (token, base) => new URL(`certificado.html?achado=${token}`, base).href;
export const msgAchado = ({ cliente, empresa, numero, aparelho, link }) => `Olá${cliente ? `, ${nome1(cliente)}` : ''}! Aqui é da ${empresa}. Ao abrir o seu ${aparelho || 'aparelho'} (OS ${numero}), encontramos mais uma coisa. Veja o texto e as fotos e responda por este link: ${link}`;
export const situacaoAchado = (a) => (!a.respondido_em ? 'Esperando o cliente aceitar' : a.aceitou ? `Aceito por ${a.respondeu} em ${dia(a.respondido_em)}` : `Não aceito por ${a.respondeu} em ${dia(a.respondido_em)}${a.obs ? `: ${a.obs}` : ''}`);
export const achadosHTML = (l) => (l?.length ? `<div class="a9-doc"><p><b>O que apareceu depois de abrir o aparelho</b></p>${l.map((a) => `<p>${esc(a.texto)}<br><small>${dia(a.em)}. ${esc(situacaoAchado(a))}.</small></p>`).join('')}</div>` : '');

export function msgGarantia({ cliente, empresa, numero, aparelho, decisao, diagnostico, motivo, valor, link }) {
  const ola = `Olá${cliente ? `, ${nome1(cliente)}` : ''}! Aqui é da ${empresa}. Analisamos o seu ${aparelho || 'aparelho'} (OS ${numero}).\nO que encontramos: ${diagnostico}`;
  if (decisao === 'cobre') return `${ola}\nA garantia cobre: ${motivo}\nVamos resolver sem cobrar o conserto e avisamos quando estiver pronto.`;
  return `${ola}\nEste caso não entra na garantia: ${motivo}${Number(valor) > 0 ? `\nO conserto fica em ${reais(valor)}.` : '\nVamos passar o orçamento.'}${link ? `\nPara ver e aprovar: ${link}` : '\nPode aprovar respondendo esta mensagem.'}`;
}
// o que mostrar na entrega: a conta desta OS separada da dívida antiga (que só avisa)
export function linhasConta(c) {
  const falta = Math.max(Number(c?.falta) || 0, 0), prazo = Math.min(Number(c?.prazo) || 0, falta), l = [];
  l.push(falta > 0 ? `Desta OS falta ${reais(falta)}${prazo > 0 ? ` (${reais(prazo)} já combinados a prazo)` : ''}.` : 'Desta OS não falta nada.');
  const a = c?.antiga;
  if (a?.n > 0) l.push(`Dívida antiga deste cliente: ${reais(a.total)} em ${a.n} ${a.n === 1 ? 'conta vencida' : 'contas vencidas'}, a mais antiga há ${a.dias} ${a.dias === 1 ? 'dia' : 'dias'}. É só um aviso, separado desta OS.`);
  return l;
}
export function termoReserva({ empresa, cliente, aparelho, imei, devolver, obs, hoje }) {
  return `<article class="folha a9-termo"><h1>Termo de aparelho reserva</h1><p><b>${esc(empresa || '')}</b></p>
  <p>Eu, <b>${esc(cliente || '')}</b>, recebi emprestado o aparelho <b>${esc(aparelho || '')}</b>${imei ? `, IMEI ou série <b>${esc(imei)}</b>` : ''}, enquanto o meu fica em conserto.</p>
  <p>Devo devolver até <b>${dia(devolver)}</b>, no mesmo estado em que recebi. Se ele for danificado ou perdido, combino o conserto ou o pagamento com a loja. Antes de devolver, saio das minhas contas e apago os meus dados.</p>
  ${obs ? `<p>Como saiu: ${esc(obs)}</p>` : ''}<p>Data: ${dia(hoje)}</p><p class="a9-assina">______________________________<br>${esc(cliente || 'Cliente')}</p></article>`;
}
export const NOMES_FAT = { conserto: 'Conserto', acessorios: 'Acessórios', pecas: 'Peças', usados: 'Usados' };

// ---------------------------------------------------------------- página pública do link (sem login)
export async function paginaAchado(el, rpc, token) {
  if (!/^[0-9a-f-]{36}$/i.test(token)) throw new Error('Este link está incompleto. Peça o link de novo para a empresa.');
  const o = await rpc('os9_achado_ver', { p_token: token });
  if (!o) throw new Error('Link não encontrado. Peça um link novo para a empresa.');
  document.title = `${o.empresa} · OS ${o.numero}`;
  const cab = `<h1>${esc(o.empresa)}</h1><p>OS ${esc(o.numero)}${o.aparelho ? `, ${esc(o.aparelho)}` : ''}. Ao abrir o aparelho, em ${dia(o.em)}, encontramos:</p><p class="a9-texto">${esc(o.texto)}</p>${(o.fotos || []).map((f, i) => `<img class="a9-foto" src="${esc(f)}" alt="Foto ${i + 1} do aparelho aberto">`).join('')}`;
  const fim = (t) => { el.innerHTML = `<div class="a9-conf">${cab}<p class="a9-aviso"><b>${t}</b></p></div>`; };
  if (o.respondido_em) return fim(`Resposta registrada em ${dia(o.respondido_em)}. Obrigado.`);
  if (o.expirou) return fim(`Este link venceu. Fale com a empresa${o.telefone ? ` pelo telefone ${esc(o.telefone)}` : ''}.`);
  el.innerHTML = `<div class="a9-conf">${cab}<form><label>Seu nome<input name="nome" required minlength="2" maxlength="80" autocomplete="name"></label><label>Observação <small>obrigatória se você não aceitar</small><textarea name="obs" rows="3" maxlength="400"></textarea></label><p class="erro" role="alert" hidden></p><button class="bt bt-pri" name="ok" value="sim">Li e estou de acordo</button><button class="bt" name="ok" value="nao">Não concordo</button></form><p class="dica">Aceitar aqui só registra que você viu este dano. Se mudar o valor, a empresa manda o orçamento à parte.</p></div>`;
  const f = el.querySelector('form');
  f.onsubmit = async (ev) => {
    ev.preventDefault(); const d = new FormData(f), er = f.querySelector('.erro'); er.hidden = true;
    try { await rpc('os9_achado_responder', { p_token: token, p_nome: d.get('nome'), p_ok: ev.submitter?.value === 'sim', p_obs: d.get('obs') }); fim('Resposta registrada. Obrigado.'); }
    catch (x) { er.textContent = x.message; er.hidden = false; }
  };
}
