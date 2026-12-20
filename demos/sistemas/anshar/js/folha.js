// A folha do pedido como o cliente vê: usada no link público, na prévia e na impressão.
import { esc, brl, dataBR, horaBR, qtdBR, plural, maisDias, diaDe } from './util.js';
export function folha(o) {
  const orc = o.etapa === 'orcamento';
  return `<article class="folha"><header><div>${o.logo ? `<img class="logo-emp" src="${esc(o.logo)}" alt="">` : ''}<h1>${esc(o.empresa)}</h1><p>${esc([o.endereco, o.telefone].filter(Boolean).join(', '))}</p></div><p class="num">${orc ? 'Orçamento' : 'Pedido'}<b>${esc(o.numero)}</b></p></header>
  ${o.cliente ? `<p>Para ${esc(o.cliente)}</p>` : ''}<h2>${esc(o.titulo)}</h2>${o.objeto ? `<p>${esc(o.objeto)}</p>` : ''}${o.descricao ? `<p class="quebra">${esc(o.descricao)}</p>` : ''}${o.agendado ? `<p>Marcado para ${dataBR(o.agendado)} às ${horaBR(o.agendado)}</p>` : ''}
  <table><thead><tr><th>Item</th><th class="d">Qtd.</th><th class="d">Valor</th><th class="d">Total</th></tr></thead><tbody>${(o.itens || []).map((i) => `<tr><td>${esc(i.descricao)}</td><td class="d">${qtdBR(i.qtd)}</td><td class="d">${brl(i.preco)}</td><td class="d">${brl(i.qtd * i.preco)}</td></tr>`).join('')}</tbody></table>
  <dl>${Number(o.desconto) ? `<div><dt>Desconto</dt><dd>${brl(o.desconto)}</dd></div>` : ''}<div class="tot"><dt>Total</dt><dd>${brl(o.total)}</dd></div>${Number(o.pago) ? `<div><dt>Já pago</dt><dd>${brl(o.pago)}</dd></div>` : ''}</dl>
  ${Number(o.garantia_dias) ? `<p>Garantia de ${plural(Number(o.garantia_dias), 'dia', 'dias')}${o.etapa === 'concluido' && o.concluido_em ? `, até ${dataBR(maisDias(diaDe(o.concluido_em), Number(o.garantia_dias)))}` : ''}.</p>` : ''}${o.recado ? `<p class="quebra">${esc(o.recado)}</p>` : ''}${orc && o.validade ? `<p>Vale até ${dataBR(o.validade)}.</p>` : ''}${o.pix && Number(o.pago) < Number(o.total) ? `<p>Pix: <b>${esc(o.pix)}</b></p>` : ''}</article>`;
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
  return `<article class="recibo p${esc(o.papel || '80')}"><h1>${esc(o.empresa)}</h1><p>${esc([o.documento, o.endereco, o.telefone, o.site].filter(Boolean).join(', '))}</p><p>${o.numero ? `Venda ${esc(o.numero)}, ` : ''}${dataBR(o.quando)} ${horaBR(o.quando)}${o.quem ? `, ${esc(o.quem)}` : ''}</p>${o.cliente ? `<p>Cliente: ${esc(o.cliente)}</p>` : ''}<table>${o.itens.map((i) => `<tr><td>${qtdBR(i.qtd)} x ${esc(i.descricao)}</td><td class="d">${brl(i.qtd * i.preco)}</td></tr>`).join('')}${o.desconto ? `<tr><td>Desconto</td><td class="d">-${brl(o.desconto)}</td></tr>` : ''}<tr class="tot"><td>Total</td><td class="d">${brl(o.total)}</td></tr>${o.pag.map(([f, v]) => `<tr><td>${esc(f)}</td><td class="d">${brl(v)}</td></tr>`).join('')}${o.troco ? `<tr><td>Troco</td><td class="d">${brl(o.troco)}</td></tr>` : ''}</table><p>Documento sem valor fiscal.</p>${o.recado ? `<p>${esc(o.recado)}</p>` : ''}</article>`;
}
