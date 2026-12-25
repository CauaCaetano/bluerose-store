// Contas e textos da dedetização, parte 8 (sem tela): bairro e agrupamento dos retornos, lotes, pasta da vigilância,
// comprovante de serviço e a página do link em que o cliente confirma o serviço.
import { esc, dataBR, horaBR, maisDias, semAcento } from './util.js';

export const NIVEIS8 = ['sem sinal', 'baixo', 'médio', 'alto'];
const PONTO = { consumida: 'consumida', intacta: 'intacta', danificada: 'danificada', trocada: 'trocada', sem_acesso: 'sem acesso' };
export const br = (v) => Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
export const horas = (m) => (m == null ? '' : m < 60 ? `${Math.round(m)} min` : `${Math.floor(m / 60)} h${Math.round(m % 60) ? ` ${Math.round(m % 60)} min` : ''}`);
export const linkConfirma = (token, base) => new URL(`certificado.html?confirma=${token}`, base).href;

// o que está no depósito é o saldo menos o que está nos carros
export const deposito = (l) => (l.saldo == null ? null : Math.max(0, Math.round((Number(l.saldo) - (l.carros || []).reduce((s, c) => s + Number(c.qtd), 0)) * 1000) / 1000));
export const diasPara = (validade, hoje) => (validade ? Math.round((new Date(validade + 'T12:00:00') - new Date(hoje + 'T12:00:00')) / 864e5) : null);
export const txtVence = (d) => (d == null ? 'sem validade' : d < 0 ? `venceu há ${-d} ${d === -1 ? 'dia' : 'dias'}` : d === 0 ? 'vence hoje' : `vence em ${d} ${d === 1 ? 'dia' : 'dias'}`);

// o bairro sai do endereço: "Rua X, 10, Centro", "Rua X, 10 - Centro, Santos/SP". Sem bairro escrito, cai no grupo "Sem bairro no endereço".
export function bairroDe(end) {
  const partes = String(end || '').split(/\s*,\s*|\s+[-–]\s+/).map((x) => x.trim()).filter(Boolean).slice(1);
  const resto = /^(n[ºo°.]?\s*)?\d+[a-z]?$|^s\/?n$|^\d{5}-?\d{3}$|^[a-z]{2}$|^(apto?|apartamento|sala|loja|bloco|bl|casa|conjunto|cj|andar|fundos|galp[aã]o|quadra|qd|lote|km|box)\b/i;
  return partes.find((x) => !resto.test(x) && !/\/[A-Z]{2}$/.test(x)) || '';
}
// mesmo bairro e datas dentro da janela (contada da primeira do grupo) vão juntos
export function agrupa(lista, janela = 7) {
  const por = new Map();
  for (const r of [...lista].sort((a, b) => String(a.data).localeCompare(String(b.data)))) {
    const nome = bairroDe(r.endereco), k = semAcento(nome);
    const g = por.get(k) || por.set(k, []).get(k), u = g[g.length - 1];
    if (u && r.data <= maisDias(u.ini, janela)) { u.itens.push(r); u.fim = r.data; } else g.push({ bairro: nome || 'Sem bairro no endereço', ini: r.data, fim: r.data, itens: [r] });
  }
  return [...por.values()].flat().sort((a, b) => a.ini.localeCompare(b.ini) || b.itens.length - a.itens.length);
}

const topo = (e, titulo, extra = '') => `<header class="d8-topo">${e.logo && String(e.logo).startsWith('data:image/') ? `<img src="${esc(e.logo)}" alt="">` : ''}<div><b>${esc(e.nome || e.empresa)}</b><span>${esc([e.documento && `CNPJ/CPF ${e.documento}`, e.endereco ?? e.endereco_empresa, e.telefone].filter(Boolean).join(' · '))}</span></div></header><h1>${esc(titulo)}</h1>${extra}`;
const dados = (l) => `<dl class="d8-dados">${l.filter(([, v]) => v).map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;
const tab = (cab, linhas, vazio = 'Nada no período.') => (linhas.length ? `<table class="d8-tab"><thead><tr>${cab.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${linhas.map((l) => `<tr>${l.map((v, i) => `<td data-l="${cab[i]}">${v}</td>`).join('')}</tr>`).join('')}</tbody></table>` : `<p>${vazio}</p>`);
const ate = (d) => (d ? `, válida até ${dataBR(d)}` : '');

// o que ainda falta na pasta, para a pessoa saber antes de imprimir
export function faltaPasta(d, hoje) {
  const e = d.empresa, f = [];
  if (!e.licenca || !e.licenca_validade) f.push('a licença sanitária com validade'); else if (e.licenca_validade < hoje) f.push(`a licença sanitária está vencida desde ${dataBR(maisDias(e.licenca_validade, 1))}`);
  if (e.licenca_ambiental_validade && e.licenca_ambiental_validade < hoje) f.push(`a licença ambiental está vencida desde ${dataBR(maisDias(e.licenca_ambiental_validade, 1))}`);
  if (!e.resp_tecnico) f.push('o responsável técnico');
  const semCert = d.aplicacoes.filter((a) => !a.certificado).length; if (semCert) f.push(`${semCert} ${semCert === 1 ? 'aplicação sem certificado emitido' : 'aplicações sem certificado emitido'}`);
  const com = new Set(d.docs.map((x) => x.produto_id)), sem = new Set(d.aplicacoes.flatMap((a) => a.produtos).filter((p) => p.produto_id && !com.has(p.produto_id)).map((p) => p.nome));
  if (sem.size) f.push(`FISPQ ou bula de: ${[...sem].join(', ')}`);
  return f;
}

// linkCert(token) -> endereço público do certificado, onde ficam a FISPQ e a bula daquela aplicação
export function pastaHTML(d, linkCert) {
  const e = d.empresa, c = d.cliente, ap = d.aplicacoes;
  const prods = new Map(); for (const a of ap) for (const p of a.produtos) prods.set(`${p.nome}|${p.lote || ''}`, p);
  const visitas = [...new Map(d.focos.map((f) => [f.pedido, f.quando])).entries()];
  const focos = new Map(); for (const f of d.focos) { const k = `${f.ambiente}|${f.praga}`; if (!focos.has(k)) focos.set(k, {}); focos.get(k)[f.pedido] = f.nivel; }
  const linkDe = (pid) => [...ap].reverse().find((a) => a.certificado && a.produtos.some((p) => p.produto_id === pid))?.certificado.token;
  return `<article class="d8-doc">
  <section class="d8-capa">${topo(e, 'Pasta para a Vigilância Sanitária', `<p>Controle de vetores e pragas urbanas</p>`)}${dados([['Cliente', c.nome], ['Unidade', c.unidade], ['CNPJ/CPF', c.documento], ['Endereço', c.endereco], ['Período', `${dataBR(d.ini)} a ${dataBR(d.fim)}`]])}</section>
  <section><h2>Licença e responsável técnico</h2>${dados([['Licença sanitária', e.licenca ? `${e.licenca}${ate(e.licenca_validade)}` : 'não informada'], ['Licença ambiental', e.licenca_ambiental && `${e.licenca_ambiental}${ate(e.licenca_ambiental_validade)}`], ['Protocolo de renovação', e.protocolo && `${e.protocolo}, de ${dataBR(e.protocolo_data)}`], ['Responsável técnico', [e.resp_tecnico || 'não informado', e.resp_registro].filter(Boolean).join(', ')], ['Documento do responsável', e.rt_documento && `${e.rt_documento}${e.rt_validade ? `, até ${dataBR(e.rt_validade)}` : ''}`], ['Intoxicação', e.ceatox]])}</section>
  <section><h2>Certificados e aplicações</h2>${tab(['Data', 'Aplicação', 'Pragas e ambientes', 'Equipe', 'Certificado'], ap.map((a) => [dataBR(a.quando), `${esc(a.numero)}${a.unidade ? `<small>${esc(a.unidade)}</small>` : ''}`, `${esc((a.pragas || []).join(', '))}<small>${esc((a.ambientes || []).map((x) => x.nome).join(', '))}</small>`, esc([a.aplicador, ...(a.equipe || [])].filter(Boolean).join(', ')), a.certificado ? `<a href="${esc(linkCert(a.certificado.token))}" target="_blank" rel="noopener">${esc(a.certificado.codigo)}</a><small>emitido em ${dataBR(a.certificado.emitido)}${a.certificado.garantia_ate ? `, garantia até ${dataBR(a.certificado.garantia_ate)}` : ''}</small>` : 'não emitido']))}</section>
  <section><h2>Produtos e lotes usados</h2>${tab(['Produto', 'Princípio ativo', 'Registro', 'Lote e validade', 'Método e diluição'], [...prods.values()].map((p) => [esc(p.nome), esc(p.ativo || ''), esc(p.registro || ''), esc([p.lote, p.validade && dataBR(p.validade)].filter(Boolean).join(', ') || 'não anotado'), esc([p.metodo, p.diluicao].filter(Boolean).join(', '))]))}</section>
  <section><h2>Pragas e evolução</h2>${focos.size ? tab(['Ambiente e praga', ...visitas.map(([, q]) => dataBR(q))], [...focos].map(([k, v]) => [esc(k.replace('|', ', ')), ...visitas.map(([id]) => (v[id] == null ? '' : NIVEIS8[v[id]]))])) : '<p>Sem registro de nível por ambiente no período.</p>'}</section>
  <section><h2>Mapa de iscas e armadilhas</h2>${tab(['Ponto', 'Setor', 'Tipo', 'Situação em cada visita'], d.pontos.map((p) => [esc(p.codigo), esc([p.setor, p.unidade].filter(Boolean).join(', ')), esc(p.tipo), p.visitas.map((v) => `${dataBR(v.quando)}: ${PONTO[v.situacao] || v.situacao}`).join('<br>') || 'sem visita no período']), 'Este cliente não tem pontos cadastrados.')}</section>
  <section><h2>FISPQ e bula</h2>${d.docs.length ? `<ul>${d.docs.map((x) => { const t = linkDe(x.produto_id); return `<li>${x.tipo === 'fispq' ? 'FISPQ' : 'Bula'} de ${esc(x.produto)}: ${t ? `<a href="${esc(linkCert(t))}" target="_blank" rel="noopener">${esc(linkCert(t))}</a>` : 'peça à empresa'}</li>`; }).join('')}</ul><p>O link abre o certificado, com o botão de cada documento.</p>` : '<p>Nenhuma FISPQ ou bula anexada aos produtos usados.</p>'}</section>${d.extra9 || ''}
  </article>`;
}

export function comprovanteHTML(o) {
  return `<article class="d8-doc">${topo({ ...o, nome: o.empresa, endereco: o.endereco_empresa }, 'Comprovante de serviço realizado')}
  <p class="d8-aviso"><b>Este documento não substitui o certificado de execução e garantia.</b> ${o.licenca_validade ? `A licença sanitária da empresa venceu em ${dataBR(o.licenca_validade)} e está em renovação` : 'A licença sanitária da empresa está em renovação'}, protocolo ${esc(o.protocolo)}, de ${dataBR(o.protocolo_data)}.${o.rt_vencido ? ' O documento do responsável técnico também está vencido.' : ''}</p>
  ${dados([['Cliente', o.cliente], ['Endereço', o.endereco], ['Serviço', `${o.titulo} (nº ${o.numero})`], ['Data', dataBR(o.dia)], ['Aplicador', o.aplicador], ['Pragas', (o.pragas || []).join(', ')], ['Ambientes', (o.ambientes || []).map((a) => a.nome).join(', ')], ['Licença', o.licenca], ['Responsável técnico', [o.resp_tecnico, o.resp_registro].filter(Boolean).join(', ')]])}
  <h2>Produtos aplicados</h2>${tab(['Produto', 'Registro', 'Lote e validade', 'Quantidade'], (o.produtos || []).map((p) => [esc([p.nome, p.ativo].filter(Boolean).join(', ')), esc(p.registro || ''), esc([p.lote, p.validade && dataBR(p.validade)].filter(Boolean).join(', ')), esc(p.qtd || '')]), 'Nenhum produto anotado.')}</article>`;
}

// ---------------------------------------------------------------- página pública do link (sem login)
export async function paginaConfirma(el, rpc, token) {
  if (!/^[0-9a-f-]{36}$/i.test(token)) throw new Error('Este link está incompleto. Peça o link de novo para a empresa.');
  const o = await rpc('dedet8_confirmar_ver', { p_token: token });
  if (!o) throw new Error('Link não encontrado. Peça um link novo para a empresa.');
  document.title = `Confirmar serviço · ${o.empresa}`;
  const cab = `<h1>${esc(o.empresa)}</h1><p>Serviço nº ${esc(o.numero)}: ${esc(o.titulo)}, feito em ${dataBR(o.data)} às ${horaBR(o.data)} sem a assinatura no local.</p><p>Motivo anotado: ${esc(o.motivo)}</p>`;
  const fim = (t) => { el.innerHTML = `<div class="d8-conf">${cab}<p class="d8-aviso"><b>${t}</b></p></div>`; };
  if (o.respondido_em) return fim(`Resposta registrada em ${dataBR(o.respondido_em)}. Obrigado.`);
  if (o.expirou) return fim(`Este link venceu. Fale com a empresa${o.telefone ? ` pelo telefone ${esc(o.telefone)}` : ''}.`);
  el.innerHTML = `<div class="d8-conf">${cab}<form><label>Seu nome<input name="nome" required minlength="2" maxlength="80" autocomplete="name"></label><label>Observação <small>obrigatória se houver problema</small><textarea name="obs" rows="3" maxlength="400"></textarea></label><p class="erro" role="alert" hidden></p><button class="bt bt-pri" name="ok" value="sim">Confirmo que o serviço foi feito</button><button class="bt" name="ok" value="nao">Há um problema</button></form></div>`;
  const f = el.querySelector('form');
  f.onsubmit = async (ev) => {
    ev.preventDefault(); const d = new FormData(f), er = f.querySelector('.erro'); er.hidden = true;
    try { await rpc('dedet8_confirmar', { p_token: token, p_nome: d.get('nome'), p_ok: ev.submitter?.value === 'sim', p_obs: d.get('obs') }); fim('Resposta registrada. Obrigado.'); }
    catch (x) { er.textContent = x.message; er.hidden = false; }
  };
}
