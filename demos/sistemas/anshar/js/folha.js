// A folha do pedido como o cliente vê: usada no link público, na prévia e na impressão.
import { esc, brl, dataBR, horaBR, qtdBR, plural, maisDias, diaDe } from './util.js';
import { notaTexto } from './geral6-regras.js'; // 35-geral6: número da nota da prefeitura (ou o aviso de que não é nota fiscal)
// mão de obra separada das peças (CDC, art. 40): só quando o cadastro diz o que é cada item
function partes(o) {
  const l = o.itens || [], soma = (t) => l.filter((i) => i.tipo === t).reduce((s, i) => s + Math.round(i.qtd * i.preco * 100) / 100, 0);
  return l.length > 1 && l.every((i) => i.tipo === 'servico' || i.tipo === 'produto') && l.some((i) => i.tipo === 'servico') && l.some((i) => i.tipo === 'produto') ? `<div><dt>Mão de obra</dt><dd>${brl(soma('servico'))}</dd></div><div><dt>Peças e materiais</dt><dd>${brl(soma('produto'))}</dd></div>` : '';
}
export function folha(o) {
  const orc = o.etapa === 'orcamento';
  return `<article class="folha"><header><div>${o.logo ? `<img class="logo-emp" src="${esc(o.logo)}" alt="">` : ''}<h1>${esc(o.empresa)}</h1><p>${esc([o.documento && `CNPJ ${o.documento}`, o.endereco, o.telefone].filter(Boolean).join(', '))}</p></div><p class="num">${orc ? 'Orçamento' : 'Pedido'}<b>${esc(o.numero)}</b></p></header>
  ${o.cliente ? `<p>Para ${esc(o.cliente)}</p>` : ''}<h2>${esc(o.titulo)}</h2>${o.objeto ? `<p>${esc(o.objeto)}</p>` : ''}${o.descricao ? `<p class="quebra">${esc(o.descricao)}</p>` : ''}${o.agendado ? `<p>Marcado para ${dataBR(o.agendado)} às ${horaBR(o.agendado)}</p>` : ''}${orc && o.prazo ? `<p>Fica pronto até ${dataBR(o.prazo)}</p>` : ''}
  <table><thead><tr><th>Item</th><th class="d">Qtd.</th><th class="d">Valor</th><th class="d">Total</th></tr></thead><tbody>${(o.itens || []).map((i) => `<tr><td>${esc(i.descricao)}</td><td class="d">${qtdBR(i.qtd)}</td><td class="d">${brl(i.preco)}</td><td class="d">${brl(i.qtd * i.preco)}</td></tr>`).join('')}</tbody></table>
  <dl>${partes(o)}${Number(o.desconto) ? `<div><dt>Desconto</dt><dd>${brl(o.desconto)}</dd></div>` : ''}<div class="tot"><dt>Total</dt><dd>${brl(o.total)}</dd></div>${Number(o.pago) ? `<div><dt>Já pago</dt><dd>${brl(o.pago)}</dd></div>` : ''}</dl>
  ${Number(o.garantia_dias) ? `<p>Garantia de ${plural(Number(o.garantia_dias), 'dia', 'dias')}${o.etapa === 'concluido' && o.concluido_em ? `, até ${dataBR(maisDias(diaDe(o.concluido_em), Number(o.garantia_dias)))}` : ''}.</p>` : ''}${orc && o.pagamento ? `<p class="quebra"><b>Pagamento:</b> ${esc(o.pagamento)}</p>` : ''}${o.recado ? `<p class="quebra">${esc(o.recado)}</p>` : ''}${orc && o.validade ? `<p>Vale até ${dataBR(o.validade)}.</p>` : ''}${orc ? '' : `<p class="nota-pref">${esc(notaTexto(o.nota_prefeitura))}</p>`}${o.pix && Number(o.pago) < Number(o.total) ? `<p>Pix: <b>${esc(o.pix)}</b></p>` : ''}</article>`;
}
export function respostas(o) {
  if (o.em_revisao) return '<p class="aviso-folha">A empresa está revisando este orçamento. Volte mais tarde.</p>';
  if (o.resposta === 'recusado') return `<p class="aviso-folha">Você recusou este orçamento em ${dataBR(o.resposta_em)}. Se mudou de ideia, fale com a empresa.</p>`;
  if (o.etapa !== 'orcamento') return `<p class="aviso-folha bom">${o.resposta === 'aceito' ? `Orçamento aprovado em ${dataBR(o.resposta_em)}. ` : ''}${{ fila: 'A empresa já recebeu o seu pedido.', fazendo: 'O seu pedido está em andamento.', pronto: 'O seu pedido está pronto.', concluido: 'Pedido entregue. Obrigado!' }[o.etapa] || ''}</p>`;
  if (o.vencido) return '<p class="aviso-folha">Este orçamento venceu. Peça um novo para a empresa.</p>';
  return `<form class="responde"><label>Seu nome<input name="nome" required minlength="2" maxlength="80" autocomplete="name"></label><p class="erro" role="alert" hidden></p><div><button class="bt bt-pri" value="sim">Aprovar orçamento</button><button class="bt" value="nao">Não quero</button></div></form>`;
}
// folha que vai com quem faz o serviço: sem preço, com a lista de conferência e lugar para assinar
export function ordem(o) {
  return `<article class="folha os"><header><div>${o.logo ? `<img class="logo-emp" src="${esc(o.logo)}" alt="">` : ''}<h1>${esc(o.empresa)}</h1><p>${esc([o.endereco, o.telefone].filter(Boolean).join(', '))}</p></div><p class="num">Ordem de serviço<b>${esc(o.numero)}</b></p></header>
  <dl class="fatos">${[['Serviço', o.titulo], ['Cliente', o.cliente], ['Telefone', o.tel], ['Endereço', o.local], ['Equipamento', o.objeto], ['Marcado para', o.agendado ? `${dataBR(o.agendado)} às ${horaBR(o.agendado)}` : ''], ['Quem faz', o.quem]].filter((x) => x[1]).map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>${o.descricao ? `<p class="quebra">${esc(o.descricao)}</p>` : ''}
  ${o.itens?.length ? `<table><thead><tr><th>Item</th><th class="d">Qtd.</th></tr></thead><tbody>${o.itens.map((i) => `<tr><td>${esc(i.descricao)}</td><td class="d">${qtdBR(i.qtd)}</td></tr>`).join('')}</tbody></table>` : ''}${o.lista?.length ? `<h2>Conferir</h2><ul class="confere">${o.lista.map((x) => `<li><i>${x.ok ? 'x' : ''}</i>${esc(x.t)}</li>`).join('')}</ul>` : ''}
  ${o.termo ? `<h2>Condições</h2><p class="quebra termo">${esc(o.termo)}</p>` : ''}<h2>O que foi feito</h2><div class="pauta"><i></i><i></i><i></i><i></i></div><div class="assina"><span>Quem fez</span><span>${o.assinatura ? `<img src="${esc(o.assinatura)}" alt="">${esc(o.assinou)}` : 'Cliente'}</span><span>Data</span></div></article>`;
}
// recibo do balcão: estreito, serve na impressora de cupom
export function recibo(o) {
  return `<article class="recibo p${esc(o.papel || '80')}"><h1>${esc(o.empresa)}</h1><p>${esc([o.documento, o.endereco, o.telefone, o.site].filter(Boolean).join(', '))}</p><p>${o.numero ? `Venda ${esc(o.numero)}, ` : ''}${dataBR(o.quando)} ${horaBR(o.quando)}${o.quem ? `, ${esc(o.quem)}` : ''}</p>${o.cliente ? `<p>Cliente: ${esc(o.cliente)}</p>` : ''}<table>${o.itens.map((i) => `<tr><td>${qtdBR(i.qtd)} x ${esc(i.descricao)}</td><td class="d">${brl(i.qtd * i.preco)}</td></tr>`).join('')}${o.desconto ? `<tr><td>Desconto</td><td class="d">-${brl(o.desconto)}</td></tr>` : ''}<tr class="tot"><td>Total</td><td class="d">${brl(o.total)}</td></tr>${o.pag.map(([f, v]) => `<tr><td>${esc(f)}</td><td class="d">${brl(v)}</td></tr>`).join('')}${o.troco ? `<tr><td>Troco</td><td class="d">${brl(o.troco)}</td></tr>` : ''}</table><p>${o.nota_prefeitura ? esc(notaTexto(o.nota_prefeitura)) : 'Documento sem valor fiscal.'}</p>${o.recado ? `<p>${esc(o.recado)}</p>` : ''}</article>`;
}
// acompanhamento do pedido: o que o cliente vê pelo link (sem valores). Usado no link público e na prévia do sistema
export function acompanha(o) {
  const ord = ['orcamento', 'fila', 'fazendo', 'pronto', 'concluido'], at = ord.indexOf(o.etapa), N = { orcamento: 'Orçamento', fila: 'Na fila', fazendo: 'Em andamento', pronto: 'Pronto', concluido: 'Entregue' };
  return `<article class="folha serv-acompanha"><header><div>${o.logo ? `<img class="logo-emp" src="${esc(o.logo)}" alt="">` : ''}<h1>${esc(o.empresa)}</h1><p>${esc([o.telefone, o.horario].filter(Boolean).join(', '))}</p></div><p class="num">Pedido<b>${esc(o.numero)}</b></p></header>
  <p>Aqui você acompanha o seu pedido.</p><h2>${esc(o.titulo)}</h2>${o.objeto ? `<p>${esc(o.objeto)}</p>` : ''}${o.local ? `<p>Local: ${esc(o.local)}</p>` : ''}
  ${o.etapa === 'cancelado' ? '<p class="aviso-folha">Este pedido foi cancelado. Fale com a empresa se tiver dúvida.</p>' : `<ol class="serv-trilha">${ord.map((e, i) => `<li class="${i < at ? 'foi' : i === at ? 'aqui' : ''}" ${i === at ? 'aria-current="step"' : ''}>${N[e]}</li>`).join('')}</ol>`}
  ${o.recado ? `<p class="aviso-folha bom quebra">${esc(o.recado)}</p>` : ''}
  <dl class="fatos">${[['Situação', o.etapa === 'cancelado' ? 'Cancelado' : `${N[o.etapa]} desde ${dataBR(o.etapa_desde)}`], ['Marcado para', o.agendado && o.etapa !== 'concluido' ? `${dataBR(o.agendado)} às ${horaBR(o.agendado)}` : ''], ['Previsão de entrega', o.prazo && !['concluido', 'cancelado'].includes(o.etapa) ? dataBR(o.prazo) : ''], ['Quem cuida', o.quem], ['Entregue em', o.concluido_em ? dataBR(o.concluido_em) : ''], ['Garantia até', o.concluido_em && Number(o.garantia_dias) ? dataBR(maisDias(diaDe(o.concluido_em), Number(o.garantia_dias))) : '']].filter((x) => x[1]).map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
  ${o.passos?.length ? `<h2>O que já aconteceu</h2><ul class="serv-passos">${[...o.passos].reverse().map((x) => `<li><b>${esc(x.t)}</b><small>${dataBR(x.em)} às ${horaBR(x.em)}</small></li>`).join('')}</ul>` : ''}</article>`;
}
