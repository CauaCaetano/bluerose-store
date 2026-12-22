// Contas e textos da dedetização, parte 9 (sem tela): litros pela área, produtos que não vão juntos, ficha de EPI, sobra/descarte e acidentes na pasta.
import { esc, brl, dataBR, horaBR } from './util.js';

const br = (v) => Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const num = (v) => { const t = String(v ?? '').trim().replace(',', '.'); return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null; };
export const UN_AREA = { m2: 'm²', m3: 'm³' };
export const DESTINOS = { reaplicada: 'Reaplicada no local', guardada: 'Guardada identificada', separado: 'Separado, esperando a coleta', recolhida: 'Recolhida para descarte', fornecedor: 'Devolvida ao fornecedor' };
export const MOTIVOS_DESC = { sobra: 'Sobra de calda', vencido: 'Produto vencido', estragado: 'Produto estragado' };
export const ACIDENTES = { derramamento: 'Derramamento', intoxicacao: 'Alguém passou mal', contato: 'Produto na pele ou nos olhos', outro: 'Outro' };
export const GRAVIDADES = { leve: 'Leve', media: 'Média', grave: 'Grave' };
export const MOTIVOS_RET = { garantia: 'Garantia', falha: 'Falha nossa', ausente: 'Cliente ausente', comercial: 'Comercial' };
export const INTOXICACAO = '0800 722 6001';

// litros de calda a preparar: área dividida pelo que um litro cobre (número que a empresa copiou do rótulo), arredondado para cima em 0,1 L
export function litrosPelaArea(area, porLitro) {
  const a = num(area), r = num(porLitro); if (!a || !r) return null;
  return Math.ceil((a / r) * 10 - 1e-9) / 10;
}
// pares cadastrados em que os dois produtos estão na mesma aplicação
export const juntos = (ids, pares = []) => { const s = new Set(ids); return pares.filter((p) => s.has(p.a) && s.has(p.b)); };
export const textoValor = (texto, valor) => (Number(valor) > 0 ? `${texto} Da última vez o serviço ficou em ${brl(Number(valor))}.` : texto);

export function fichaEpiHTML(empresa, pessoa, linhas) {
  const ass = [...linhas].filter((x) => x.assinatura).sort((a, b) => String(b.assinado_em).localeCompare(String(a.assinado_em)))[0];
  return `<article class="d9-ficha"><h1>Ficha de entrega de EPI</h1><p><b>${esc(empresa.nome || '')}</b>${empresa.documento ? `, CNPJ/CPF ${esc(empresa.documento)}` : ''}</p><p>Colaborador: <b>${esc(pessoa)}</b></p>
  <table><thead><tr><th>Entrega</th><th>Equipamento</th><th>Tamanho</th><th>CA</th><th>Qtd</th><th>Vale até</th><th>Devolução ou troca</th><th>Assinado em</th></tr></thead><tbody>${linhas.map((x) => `<tr><td>${dataBR(x.entregue_em)}${x.troca ? ' (troca)' : ''}</td><td>${esc(x.item)}</td><td>${esc(x.tamanho || '')}</td><td>${esc(x.ca || '')}</td><td>${x.qtd}</td><td>${x.validade ? dataBR(x.validade) : ''}</td><td>${x.devolvido_em ? `${dataBR(x.devolvido_em)}${x.devolvido_obs ? `, ${esc(x.devolvido_obs)}` : ''}` : ''}</td><td>${x.assinado_em ? dataBR(x.assinado_em) : 'falta assinar'}</td></tr>`).join('')}</tbody></table>
  <p>Declaro que recebi os equipamentos acima, que fui orientado sobre o uso e a guarda, e que vou devolver ou pedir a troca quando estragar ou vencer.</p>
  <div class="d9-assina">${ass && String(ass.assinatura).startsWith('data:image/') ? `<img src="${esc(ass.assinatura)}" alt="Assinatura">` : ''}<span>${esc(pessoa)}</span></div></article>`;
}

export function pastaExtraHTML(d) {
  const desc = d?.descartes || [], ac = d?.acidentes || [];
  const tab = (c, l) => `<table class="d8-tab"><thead><tr>${c.map((x) => `<th>${x}</th>`).join('')}</tr></thead><tbody>${l.map((r) => `<tr>${r.map((v, i) => `<td data-l="${c[i]}">${v}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  return `<section><h2>Sobra de calda e descarte</h2>${desc.length ? tab(['Data', 'O quê', 'Produto e lote', 'Quanto', 'Destino', 'Comprovante'], desc.map((x) => [dataBR(x.quando), `${MOTIVOS_DESC[x.motivo]}${x.numero ? `<small>aplicação ${esc(x.numero)}</small>` : ''}`, esc(x.lotes || ''), `${br(x.qtd)} ${esc(x.un || '')}`, `${DESTINOS[x.destino]}${x.onde ? `<small>${esc(x.onde)}</small>` : ''}`, x.tem_comprovante ? 'Guardado na empresa' : 'Sem comprovante'])) : '<p>Nenhuma sobra nem descarte registrado no período.</p>'}</section>
  ${ac.length ? `<section><h2>Acidentes e derramamentos</h2>${tab(['Data', 'O que houve', 'Produto', 'Providência', 'Situação'], ac.map((x) => [`${dataBR(x.quando)} ${horaBR(x.quando)}`, `${ACIDENTES[x.tipo]} (${GRAVIDADES[x.gravidade].toLowerCase()})<small>${esc(x.descricao)}</small>`, esc(x.produto || ''), esc(x.providencia || ''), x.encerrado_em ? `Encerrado em ${dataBR(x.encerrado_em)}` : 'Em acompanhamento']))}</section>` : ''}`;
}
