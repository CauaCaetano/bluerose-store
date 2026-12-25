// Anshar · certificado de execução de serviço e garantia (dedetização). Só monta o HTML: quem imprime é a tela do app ou a página do link.
// Usado pelo app (novo-dedetizacao.js) e pela página que o cliente abre sem login (certificado.js). Tudo o que vem do banco passa por esc().
// Parte 2 (23-dedetizacao2.sql): ambientes com método, produto com fabricante, lote, validade, grupo químico e antídoto, horário, reentrada,
// CEATOX, documento do RT, garantia separada do retorno preventivo, código de conferência, versão e QR.
import { esc, dataBR } from './util.js';
import { qrSVG } from './qr.js';

export const PRAGAS = ['Baratas', 'Formigas', 'Ratos e camundongos', 'Cupins', 'Escorpiões', 'Pulgas e carrapatos', 'Mosquitos', 'Moscas', 'Traças', 'Aranhas', 'Percevejos', 'Pombos'];
export const METODOS = ['Pulverização', 'Gel inseticida', 'Iscas e porta-iscas', 'Atomização (nebulização a frio)', 'Termonebulização', 'Polvilhamento', 'Barreira química no solo', 'Injeção em madeira', 'Armadilhas e placas adesivas'];
export const AMBIENTES = ['Cozinha', 'Estoque', 'Salão', 'Banheiros', 'Área externa', 'Depósito', 'Vestiário', 'Escritório', 'Quartos', 'Sala', 'Garagem', 'Jardim', 'Lixeira', 'Caixa de gordura', 'Forro e telhado', 'Rede de esgoto'];
export const RETORNOS = [[90, 'A cada 3 meses (90 dias)'], [180, 'A cada 6 meses (180 dias)'], [30, 'Todo mês (30 dias)'], [60, 'Em 60 dias'], [120, 'Em 120 dias'], [365, 'Uma vez por ano'], [0, 'Sem retorno']];
export const GARANTIA_PADRAO = 'A garantia não cobre: infestação vinda de imóvel vizinho, reforma ou obra, mudança de móveis, entrada de mercadoria infestada, falta de limpeza ou de vedação apontada pelo aplicador, e lavagem das áreas tratadas antes do tempo indicado.';
// agendar aplicação num dia em que a licença sanitária ou o documento do RT já estará vencido: o que avisar (vazio = tudo certo)
export function vencidosNoDia(cfg = {}, dia) {
  if (!dia) return []; const d = String(dia).slice(0, 10), l = [];
  if (cfg.licenca_validade && cfg.licenca_validade < d) l.push(`A licença sanitária vence em ${dataBR(cfg.licenca_validade)}, antes deste dia.`);
  if (cfg.licenca_ambiental_validade && cfg.licenca_ambiental_validade < d) l.push(`A licença ambiental vence em ${dataBR(cfg.licenca_ambiental_validade)}, antes deste dia.`);
  if (cfg.rt_validade && cfg.rt_validade < d) l.push(`O documento do responsável técnico vence em ${dataBR(cfg.rt_validade)}, antes deste dia.`);
  return l;
}
// o produto sugerido pelo modelo (princípio ativo, sem marca) bate com algum produto do catálogo da empresa?
const sem = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const casaSugerido = (sug, prod) => { const a = sem(prod?.principio).split(/[^a-z-]+/).filter((w) => w.length > 3); return a.length > 0 && a.some((w) => sem(sug).includes(w)); };
export const linkCertificado = (token, base) => new URL(`certificado.html?c=${token}`, base).href;
// texto do WhatsApp do lembrete de retorno
// retorno de 3 ou 6 meses: a mensagem diz quanto tempo passou (mais de 45 dias vira meses)
const mesesEntre = (a, b) => { const d = Math.round((new Date(String(b).slice(0, 10) + 'T12:00:00') - new Date(String(a).slice(0, 10) + 'T12:00:00')) / 864e5); return d >= 45 ? Math.round(d / 30.4) : 0; };
export const textoRetorno = ({ cliente, empresa, pragas, data, ultima }) => { const m = ultima && data ? mesesEntre(ultima, data) : 0; return `Olá${cliente ? `, ${String(cliente).split(' ')[0]}` : ''}! Aqui é da ${empresa}. ${ultima ? `A última aplicação${pragas ? ` (${pragas.toLowerCase()})` : ''} foi em ${dataBR(ultima)}${m ? `, e o retorno de ${m} ${m === 1 ? 'mês' : 'meses'} mantém a proteção em dia` : ''}. ` : ''}O retorno está marcado para ${dataBR(data)}. Qual dia e horário ficam bons para você?`; };
export const textoCertificado = ({ cliente, empresa, link }) => `Olá${cliente ? `, ${String(cliente).split(' ')[0]}` : ''}! Aqui é da ${empresa}. Segue o certificado da aplicação, com a garantia e os produtos usados: ${link}`;

// parte 6 (38-dedetizacao6.sql): reentrada em horas, infestação encontrada, recomendações e FISPQ/bula congeladas na emissão
export const GRAUS = { baixo: 'Baixo', medio: 'Médio', alto: 'Alto' };
const horasTxt = (h) => { const n = Number(h); if (n >= 24 && n % 24 === 0) return `${n / 24} ${n === 24 ? 'dia' : 'dias'} (${n} horas)`; const t = n.toLocaleString('pt-BR', { maximumFractionDigits: 1 }); return `${t} ${n === 1 ? 'hora' : 'horas'}`; };
// distância em linha reta entre dois pontos [lat, lng], em km
export function distanciaKm(a, b) { const r = (x) => (x * Math.PI) / 180, dl = r(b[0] - a[0]), dg = r(b[1] - a[1]), h = Math.sin(dl / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(dg / 2) ** 2; return 12742 * Math.asin(Math.min(1, Math.sqrt(h))); }
// rota pelo vizinho mais próximo, a partir da empresa. Sem a empresa marcada: null. Quem não tem coordenada vai para o fim, na ordem de antes
export function pertoPrimeiro(base, lista, onde) {
  if (!Array.isArray(base) || base.length !== 2) return null;
  const com = lista.filter((x) => Array.isArray(onde(x))), sem = lista.filter((x) => !Array.isArray(onde(x))), ordem = []; let at = base;
  while (com.length) { let k = 0; com.forEach((x, i) => { if (distanciaKm(at, onde(x)) < distanciaKm(at, onde(com[k]))) k = i; }); const [x] = com.splice(k, 1); ordem.push(x); at = onde(x); }
  return { ordem: [...ordem, ...sem], sem };
}
// o lote válido no dia, com saldo, que vence primeiro (sem validade fica por último)
export const loteQueVencePrimeiro = (lotes, dia) => (lotes || []).filter((l) => l.ativo && (!l.validade || l.validade >= dia) && (l.saldo == null || Number(l.saldo) > 0)).sort((a, b) => (a.validade || '9999') < (b.validade || '9999') ? -1 : (a.validade || '9999') > (b.validade || '9999') ? 1 : 0)[0] || null;

// RDC 622/2022, art. 19, V: o prazo de assistência técnica vai por extenso e por praga
const UN = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'], DZ = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'], CT = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];
const ate999 = (n) => { if (n === 100) return 'cem'; const r = n % 100; return [CT[Math.floor(n / 100)], r < 20 ? UN[r] : [DZ[Math.floor(r / 10)], UN[r % 10]].filter(Boolean).join(' e ')].filter(Boolean).join(' e '); };
export function diasExtenso(v) { const n = Math.trunc(Number(v)) || 0; if (n < 1 || n > 9999) return `${n} dias`; const m = Math.floor(n / 1000), r = n % 1000, t = [m ? (m === 1 ? 'mil' : `${ate999(m)} mil`) : '', r ? ate999(r) : ''].filter(Boolean).join(m && r && (r <= 100 || r % 100 === 0) ? ' e ' : ' '); return `${t} (${n}) ${n === 1 ? 'dia' : 'dias'}`; }
const junta = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} e ${l.at(-1)}` : l[0] || '');
const num = (v) => (v == null || v === '' ? '' : Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 2 }));
const linha = (dt, dd) => (dd ? `<div><dt>${dt}</dt><dd>${dd}</dd></div>` : '');
const hora = (t) => (t ? new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }) : '');

// parte 5 (34-dedetizacao5.sql): pontos de isca e armadilha por setor, assinatura de quem recebeu o serviço e aplicação parcial
export const SITUACOES = [['consumida', 'Consumida'], ['intacta', 'Intacta'], ['danificada', 'Danificada'], ['trocada', 'Trocada'], ['sem_acesso', 'Sem acesso']];
export const TIPOS_PONTO = { isca: 'Porta-isca', placa: 'Placa adesiva', armadilha: 'Armadilha', luminosa: 'Armadilha luminosa', outro: 'Outro' };
const imgOk = (x) => /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(String(x || ''));
export function pontosSetorHTML(pt) {
  if (!pt || !Array.isArray(pt.setores) || !pt.setores.length) return '';
  const n = (v) => Number(v) || 0, col = SITUACOES.filter(([k]) => n(pt[k]) > 0 || k !== 'sem_acesso');
  return `<table class="cert-prod cert-pontos"><thead><tr><th>Setor</th><th>Pontos</th>${col.map(([, t]) => `<th>${t}</th>`).join('')}</tr></thead><tbody>${pt.setores.map((s) => `<tr><td data-r="Setor">${esc(s.setor)}</td><td data-r="Pontos">${n(s.total)}</td>${col.map(([k, t]) => `<td data-r="${t}">${n(s[k])}</td>`).join('')}</tr>`).join('')}</tbody>${pt.setores.length > 1 ? `<tfoot><tr><th>Total</th><th>${n(pt.total)}</th>${col.map(([k]) => `<th>${n(pt[k])}</th>`).join('')}</tr></tfoot>` : ''}</table>`;
}
export function certificadoHTML(o, { link } = {}) {
  const pr = Array.isArray(o.produtos) ? o.produtos : [], pg = Array.isArray(o.pragas) ? o.pragas : [], am = Array.isArray(o.ambientes) ? o.ambientes : [];
  const contato = [o.endereco_empresa, o.telefone, o.site].filter(Boolean).map(esc).join(' · ');
  const horario = o.inicio || o.fim ? `${o.inicio ? `das ${hora(o.inicio)}` : ''}${o.fim ? ` às ${hora(o.fim)}` : ''}` : '';
  const antidotos = pr.filter((x) => x.antidoto || x.grupo), gar = Number(o.garantia_dias) || 0;
  const subst = o.situacao === 'substituido', gp = Array.isArray(o.garantias) ? o.garantias : [], geral = pg.filter((x) => !gp.some((g) => g.praga === x));
  // fotos: só imagem embutida (data:image) ou https; até 4
  const x5 = o.extra && typeof o.extra === 'object' ? o.extra : {}, as5 = x5.assinatura && imgOk(x5.assinatura.img) ? x5.assinatura : null, pend = Array.isArray(x5.pendentes) ? x5.pendentes : [];
  const x6 = o.extra6 && typeof o.extra6 === 'object' ? o.extra6 : {}, rh = Number(x6.reentrada_horas), docs6 = Array.isArray(x6.docs) ? x6.docs : [], enc6 = Array.isArray(x6.encontradas) ? x6.encontradas : [];
  const fotos = (Array.isArray(o.fotos) ? o.fotos : []).filter((x) => /^(data:image\/(jpeg|png|webp);base64,|https:\/\/)/.test(String(x?.foto || ''))).slice(0, 4), rt = o.rt_conferiu && typeof o.rt_conferiu === 'object' ? o.rt_conferiu : null;
  return `<article class="cert${subst ? ' cert-subst' : ''}" data-sem-termos>
  ${subst ? `<p class="cert-faixa" role="alert"><b>Substituído.</b> Este certificado foi substituído por uma correção em ${dataBR(o.substituido_em)}${o.vigente ? `: vale a versão ${Number(o.vigente.versao)}, código ${esc(o.vigente.codigo)}` : ''}. Confira a versão válida pelo QR.</p>` : ''}
  ${o.motivo && Number(o.versao) > 1 ? `<p class="cert-subs">Substitui a versão ${Number(o.versao) - 1} — motivo: ${esc(o.motivo)}</p>` : ''}
  <div class="cert-topo"><div>${o.logo ? `<img class="cert-logo" src="${esc(o.logo)}" alt="">` : ''}<b class="cert-emp">${esc(o.empresa)}</b>${o.razao_social && o.razao_social !== o.empresa ? `<span>${esc(o.razao_social)}</span>` : ''}${o.documento ? `<span>CNPJ ${esc(o.documento)}</span>` : ''}${contato ? `<span>${contato}</span>` : ''}</div>
    <p class="cert-num">Certificado nº<b>${esc(o.numero)}</b><span>${dataBR(o.feito_em)}</span>${o.codigo ? `<span class="cert-cod">Código ${esc(o.codigo)} · Versão ${Number(o.versao) || 1}</span>` : ''}</p></div>
  <h1>Certificado de execução de serviço e garantia</h1>
  <p>Certificamos que <b>${esc(o.empresa)}</b> fez, em <b>${dataBR(o.feito_em)}</b>${horario ? `, ${horario}` : ''}, o serviço de controle de pragas descrito abaixo no endereço do cliente.</p>
  <dl class="cert-dados">${linha('Cliente', esc(o.cliente || ''))}${linha('CPF ou CNPJ', esc(o.cliente_doc || ''))}${linha('Endereço do serviço', esc([o.local, o.endereco].filter(Boolean).join(', ')))}${linha('Tipo do local', esc(o.local_tipo || ''))}${linha('Área tratada', o.area ? `${num(o.area)} m²` : '')}${linha('Serviço', esc(o.titulo || ''))}${linha('Aplicador', esc(o.aplicador || ''))}${linha('Método', esc(o.metodo || ''))}${linha('Início e fim', horario ? `${dataBR(o.feito_em)}, ${horario}` : '')}</dl>
  ${am.length ? `<h2>Ambientes tratados</h2><table class="cert-prod cert-amb"><thead><tr><th>Ambiente</th><th>Método</th></tr></thead><tbody>${am.map((x) => `<tr><td data-r="Ambiente">${esc(x.nome)}</td><td data-r="Método">${esc(x.metodo || o.metodo || '')}</td></tr>`).join('')}</tbody></table>` : ''}
  ${pend.length ? `<p class="cert-parcial"><b>Aplicação parcial.</b> Este certificado cobre só os ambientes acima. Ficaram para outra visita: ${esc(pend.map((x) => x.nome).join(', '))}${x5.resto ? ` (volta marcada para ${dataBR(x5.resto)})` : ''}. Eles entram no certificado da volta.</p>` : ''}${x5.resto_de ? `<p class="cert-parcial">Continuação da aplicação nº ${esc(x5.resto_de)}: ambientes que ficaram da primeira visita.</p>` : ''}
  ${x6.reentrada_horas != null && rh >= 0 ? `<p class="cert-reentra" role="note"><b>Reentrada:</b> Não entre nas áreas tratadas por <b>${horasTxt(rh)}</b>${o.feito_em || o.fim ? `, contadas do fim da aplicação${o.fim ? ` (${hora(o.fim)})` : ''}` : ''}. Crianças, gestantes e animais esperam o mesmo tempo.</p>` : ''}
  <h2>Pragas-alvo</h2><p class="cert-pragas">${pg.length ? pg.map((x) => `<span>${esc(x)}</span>`).join('') : 'Não informado'}</p>
  ${enc6.length || x6.grau ? `<h2>Infestação encontrada</h2><dl class="cert-dados">${linha('Pragas encontradas no local', esc(enc6.join(', ')))}${linha('Grau de infestação', esc(GRAUS[x6.grau] || ''))}</dl>` : ''}
  <h2>Produtos aplicados</h2>
  ${pr.length ? `<table class="cert-prod"><thead><tr><th>Nome comercial e fabricante</th><th>Princípio ativo</th><th>Grupo químico</th><th>Registro MS/ANVISA</th><th>Lote</th><th>Validade</th><th>Diluição</th><th>Quantidade</th></tr></thead><tbody>${pr.map((x) => `<tr><td data-r="Produto">${esc(x.nome)}${x.fabricante ? `<small>${esc(x.fabricante)}</small>` : ''}</td><td data-r="Princípio ativo">${esc([x.ativo, x.concentracao].filter(Boolean).join(' '))}</td><td data-r="Grupo químico">${esc(x.grupo || '')}</td><td data-r="Registro">${esc(x.registro || '')}</td><td data-r="Lote">${esc(x.lote || '')}</td><td data-r="Validade">${x.validade ? dataBR(x.validade) : ''}</td><td data-r="Diluição">${esc(x.diluicao || '')}</td><td data-r="Quantidade">${esc(x.qtd || '')}</td></tr>`).join('')}</tbody></table>` : '<p>Nenhum produto informado.</p>'}
  ${docs6.length ? `<p class="cert-docs"><b>Ficha de segurança (FISPQ) e bula dos produtos:</b> ${docs6.map((d) => `<a href="#" data-doc="${esc(d.id)}">${esc(d.nome || `${d.tipo === 'fispq' ? 'FISPQ' : 'Bula'} ${d.produto || ''}`)}</a>`).join(' · ')}</p>` : ''}
  <section class="cert-seg"><h2>Segurança depois da aplicação</h2>
    <dl class="cert-dados">${linha('Reentrada (carência)', esc(o.reentrada || '') || 'Conforme orientação do aplicador')}${linha('Cuidados', esc(o.cuidados || ''))}</dl>
    ${x6.recomendacoes ? `<p class="cert-recom"><b>Recomendações depois do serviço:</b> ${esc(x6.recomendacoes)}</p>` : ''}
    ${antidotos.length ? `<p><b>Grupo químico e antídoto:</b> ${antidotos.map((x) => `${esc(x.nome)}${x.grupo ? ` (${esc(x.grupo)})` : ''}${x.antidoto ? `: ${esc(x.antidoto)}` : ''}`).join('; ')}.</p>` : ''}
    <p class="cert-aviso">Mantenha crianças e animais longe das áreas tratadas pelo tempo de reentrada. Em caso de intoxicação, ligue para o Disque-Intoxicação da Anvisa: <b>0800 722 6001</b>${o.ceatox ? `, ou para o CEATOX da região: <b>${esc(o.ceatox)}</b>` : ''}. Emergência: SAMU 192. Leve este certificado ao atendimento.</p></section>
  <section class="cert-garantia"><h2>Garantia</h2><p>${gar ? `<b>Assistência técnica por ${diasExtenso(gar)}</b>${geral.length ? ` para ${esc(junta(geral).toLowerCase())}` : ''}, até <b>${dataBR(o.garantia_ate)}</b>. Se a praga voltar dentro desse prazo, fale com a empresa: a reaplicação é feita sem custo.` : 'A empresa não deu prazo extra de garantia. Valem os prazos do Código de Defesa do Consumidor.'}</p>
    ${gp.length ? `<table class="cert-prod cert-gar"><thead><tr><th>Praga</th><th>Garantia</th><th>Válida até</th><th>Não cobre</th></tr></thead><tbody>${gp.map((x) => `<tr><td data-r="Praga">${esc(x.praga)}</td><td data-r="Garantia">${Number(x.dias) ? diasExtenso(x.dias) : 'sem prazo extra'}</td><td data-r="Válida até">${Number(x.dias) && x.ate ? dataBR(x.ate) : ''}</td><td data-r="Não cobre">${esc(x.exclusoes || '')}</td></tr>`).join('')}</tbody></table>` : ''}
    <p class="cert-cond"><b>Condições e exclusões${gp.length ? ' gerais' : ''}:</b> ${esc(o.garantia_texto || GARANTIA_PADRAO)}</p>
    <p class="cert-ret"><b>Retorno preventivo:</b> ${o.retorno ? `marcado para ${dataBR(o.retorno)}` : Number(o.retorno_dias) ? `a cada ${Number(o.retorno_dias)} dias` : 'não combinado'}. É a próxima visita do plano de controle, feita mesmo sem praga aparecendo. Não é a garantia.</p></section>
  ${fotos.length ? `<h2>Fotos da aplicação</h2><div class="cert-fotos">${fotos.map((x) => `<figure><img src="${esc(x.foto)}" alt="${esc(x.legenda || 'Foto da aplicação')}">${x.legenda ? `<figcaption>${esc(x.legenda)}</figcaption>` : ''}</figure>`).join('')}</div>` : ''}
  ${x5.pontos?.total ? `<h2>Pontos de isca e armadilha vistoriados</h2>${pontosSetorHTML(x5.pontos)}` : ''}
  ${o.obs ? `<p class="cert-obs"><b>Observações:</b> ${esc(o.obs)}</p>` : ''}
  <dl class="cert-dados cert-lic">${linha('Licença sanitária', esc([o.licenca, o.licenca_validade ? `válida até ${dataBR(o.licenca_validade)}` : ''].filter(Boolean).join(', ')) || 'não informada')}${linha('Licença ambiental', esc([o.licenca_ambiental, o.licenca_ambiental_validade ? `válida até ${dataBR(o.licenca_ambiental_validade)}` : ''].filter(Boolean).join(', ')))}${linha('Responsável técnico', esc([o.resp_tecnico, o.resp_registro].filter(Boolean).join(', ')) || 'não informado')}${linha('Documento do RT', esc([o.rt_documento, o.rt_validade ? `válido até ${dataBR(o.rt_validade)}` : ''].filter(Boolean).join(', ')))}</dl>
  <div class="cert-assina"><div><span>${esc(o.resp_tecnico || 'Responsável técnico')}</span><small>Responsável técnico${o.resp_registro ? `, ${esc(o.resp_registro)}` : ''}</small></div><div><span>${esc(o.aplicador || 'Aplicador')}</span><small>Aplicador</small></div>${as5 ? `<div class="cert-cli"><img src="${esc(as5.img)}" alt="Assinatura de ${esc(as5.nome || 'quem recebeu')}"><span>${esc(as5.nome || '')}</span><small>Recebeu o serviço${as5.cargo ? ` (${esc(as5.cargo)})` : ''}${as5.em ? `, em ${dataBR(as5.em)} às ${hora(as5.em)}` : ''}</small></div>` : ''}</div>
  ${rt ? `<p class="cert-rt"><b>Conferido por RT ${esc(rt.nome || '')}</b>${rt.em ? ` em ${dataBR(rt.em)} às ${hora(rt.em)}` : ''}.</p>` : ''}
  ${link ? `<div class="cert-confere"><div class="cert-qr">${qrSVG(link, 'QR Code para conferir este certificado')}</div><p><b>Confira a versão válida pelo QR</b>Aponte a câmera do celular para o QR Code ou abra:<span class="cert-link">${esc(link)}</span>${o.codigo ? `Código ${esc(o.codigo)}, versão ${Number(o.versao) || 1}${o.emitido ? `, emitido em ${dataBR(o.emitido)}` : ''}. Se houver correção, o link mostra “Substituído” e leva à versão que vale.` : ''}</p></div>` : ''}
</article>`;
}
