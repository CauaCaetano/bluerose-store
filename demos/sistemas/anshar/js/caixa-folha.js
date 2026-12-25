// Anshar · certificado de limpeza e desinfecção de caixa d'água. Só monta o HTML; tudo passa por esc().
// Usado pelo app (novo-dedetizacao.js) e pela página grátis /certificado-limpeza-caixa-dagua/.
// Base: RDC Anvisa 216/2004 (itens 4.4.4, 4.11.5 e 4.11.7), Portaria CVS-SP 3/2026 (arts. 122 e 176) e Comunicado CVS 6/2011 (dose e passos).
import { esc, dataBR } from './util.js';
export const PASSOS = ['Esvaziou e tampou a saída', 'Esfregou sem sabão nem detergente', 'Tirou a água suja por cima', 'Desinfetou paredes, fundo e tampa', 'Descartou a solução pelas torneiras', 'Tampou e protegeu contra insetos'];
const lista = (v) => (Array.isArray(v) ? v : []).filter(Boolean), n = (v) => Number(v) || 0;
// Comunicado CVS 6/2011: 1 litro de água sanitária a 2,5% para cada 1.000 litros retidos no fundo (10 cm de água)
export function litrosNoFundo({ forma, largura, comprimento, diametro } = {}, altura = 0.1) {
  const area = forma === 'redonda' ? Math.PI * (n(diametro) / 2) ** 2 : n(largura) * n(comprimento); return area * altura * 1000;
}
export const doseMl = (litros, cloro = 2.5) => (n(litros) > 0 && n(cloro) > 0 ? (n(litros) * 2.5) / n(cloro) : 0);
export const maisMeses = (dia, m) => { const [a, b, c] = dia.split('-').map(Number), u = new Date(Date.UTC(a, b - 1 + m + 1, 0)).getUTCDate(); return new Date(Date.UTC(a, b - 1 + m, Math.min(c, u))).toISOString().slice(0, 10); };
export function faltaCaixa(o = {}) {
  const f = [], q = (v, t) => { if (!v) f.push(t); }, r = lista(o.caixas);
  q(o.empresa, 'o nome da empresa'); q(o.cliente, 'o nome do cliente'); q(o.endereco, 'o endereço do local'); q(o.dia, 'o dia do serviço'); q(r.length, 'qual caixa foi limpa'); q(o.produto, 'o produto usado'); q(o.ativo, 'o princípio ativo');
  q(o.concentracao, 'a concentração de uso'); q(o.contato, 'o tempo de contato'); q(lista(o.passos).length, 'o método'); q(o.executor, 'quem fez o serviço'); return f;
}
export function caixaHTML(o = {}) {
  const d = (t, v) => (v ? `<div><dt>${t}</dt><dd>${esc(v)}</dd></div>` : ''), ate = (x, v) => (x ? `${x}${v ? `, vale até ${dataBR(v)}` : ''}` : ''), r = lista(o.caixas);
  return `<article class="cert cert-agua" data-sem-termos>
  <header class="cert-topo"><div>${o.logo ? `<img class="cert-logo" src="${esc(o.logo)}" alt="">` : ''}<b class="cert-emp">${esc(o.empresa || '')}</b><span>${esc([o.documento && `CNPJ/CPF ${o.documento}`, o.endereco_empresa, o.telefone].filter(Boolean).join(', '))}</span></div><div class="cert-num">Certificado<b>${esc(o.numero || '')}</b><span>${o.dia ? dataBR(o.dia) : ''}</span></div></header>
  <h1>Certificado de limpeza e desinfecção de caixa d’água</h1>
  <dl class="cert-dados">${d('Cliente', o.cliente)}${d('CNPJ ou CPF', o.cliente_doc)}${d('Local', o.endereco)}${d('Dia do serviço', [o.dia && dataBR(o.dia), o.inicio && o.fim ? `das ${o.inicio} às ${o.fim}` : o.inicio && `às ${o.inicio}`].filter(Boolean).join(', '))}</dl>
  <h2>Caixas limpas</h2><table class="cert-prod"><thead><tr><th>Caixa</th><th>Capacidade</th><th>Material</th><th>Como estava</th></tr></thead><tbody>${r.map((x) => `<tr><td data-r="Caixa">${esc(x.nome || '')}</td><td data-r="Capacidade">${x.litros ? `${n(x.litros).toLocaleString('pt-BR')} litros` : ''}</td><td data-r="Material">${esc(x.material || '')}</td><td data-r="Como estava">${esc(x.estado || '')}</td></tr>`).join('')}</tbody></table>
  <h2>Desinfecção</h2><dl class="cert-dados">${d('Produto', o.produto)}${d('Princípio ativo', o.ativo)}${d('Registro na Anvisa', o.registro)}${d('Concentração de uso', o.concentracao)}${d('Tempo de contato', o.contato)}${d('Temperatura', o.temperatura)}${d('Cloro na água depois de encher', o.cloro)}</dl>
  ${lista(o.passos).length ? `<h2>Como foi feito</h2><ol class="cert-passos">${lista(o.passos).map((p) => `<li>${esc(p)}</li>`).join('')}</ol>` : ''}
  ${o.obs ? `<p class="cert-obs"><b>Observações:</b> ${esc(o.obs)}</p>` : ''}
  ${o.proxima ? `<div class="cert-garantia"><p><b>Próxima limpeza até ${dataBR(o.proxima)}.</b></p><p>Limpe antes se entrar sujeira ou bicho, ou se a água mudar de cor ou de cheiro.</p></div>` : ''}
  <p class="cert-lic">${esc([ate(o.licenca && `Licença sanitária ${o.licenca}`, o.licenca_validade), o.resp_tecnico && `Responsável técnico: ${[o.resp_tecnico, o.resp_registro].filter(Boolean).join(', ')}`].filter(Boolean).join('. '))}</p>
  <div class="cert-assina"><div><b>${esc(o.executor || '')}&nbsp;</b><small>Quem fez o serviço</small></div><div><b>&nbsp;</b><small>Cliente</small></div></div>
  <p class="cert-aviso">Este certificado comprova a limpeza. Ele não é análise de potabilidade, que só o laboratório faz.</p>
</article>`;
}
