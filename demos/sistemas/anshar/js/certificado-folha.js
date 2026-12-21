// Anshar · certificado de execução de serviço e garantia (dedetização). Só monta o HTML: quem imprime é a tela do app ou a página do link.
// Usado pelo app (novo-dedetizacao.js) e pela página que o cliente abre sem login (certificado.js). Tudo o que vem do banco passa por esc().
import { esc, dataBR } from './util.js';

export const PRAGAS = ['Baratas', 'Formigas', 'Ratos e camundongos', 'Cupins', 'Escorpiões', 'Pulgas e carrapatos', 'Mosquitos', 'Moscas', 'Traças', 'Aranhas', 'Percevejos', 'Pombos'];
export const METODOS = ['Pulverização', 'Gel inseticida', 'Iscas e porta-iscas', 'Atomização (nebulização a frio)', 'Termonebulização', 'Polvilhamento', 'Barreira química no solo', 'Injeção em madeira', 'Armadilhas e placas adesivas'];
export const RETORNOS = [[90, 'A cada 3 meses (90 dias)'], [180, 'A cada 6 meses (180 dias)'], [60, 'Em 60 dias'], [120, 'Em 120 dias'], [365, 'Uma vez por ano'], [0, 'Sem retorno']];
export const linkCertificado = (token, base) => new URL(`certificado.html?c=${token}`, base).href;
// texto do WhatsApp do lembrete de retorno
export const textoRetorno = ({ cliente, empresa, pragas, data, ultima }) => `Olá${cliente ? `, ${String(cliente).split(' ')[0]}` : ''}! Aqui é da ${empresa}. ${ultima ? `A última aplicação${pragas ? ` (${pragas.toLowerCase()})` : ''} foi em ${dataBR(ultima)}. ` : ''}O retorno está marcado para ${dataBR(data)}. Qual dia e horário ficam bons para você?`;
export const textoCertificado = ({ cliente, empresa, link }) => `Olá${cliente ? `, ${String(cliente).split(' ')[0]}` : ''}! Aqui é da ${empresa}. Segue o certificado da aplicação, com a garantia e os produtos usados: ${link}`;

const num = (v) => (v == null || v === '' ? '' : Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 2 }));
const linha = (dt, dd) => (dd ? `<div><dt>${dt}</dt><dd>${dd}</dd></div>` : '');

export function certificadoHTML(o) {
  const pr = Array.isArray(o.produtos) ? o.produtos : [], pg = Array.isArray(o.pragas) ? o.pragas : [];
  const contato = [o.endereco_empresa, o.telefone, o.site].filter(Boolean).map(esc).join(' · ');
  return `<article class="cert" data-sem-termos>
  <div class="cert-topo"><div>${o.logo ? `<img class="cert-logo" src="${esc(o.logo)}" alt="">` : ''}<b class="cert-emp">${esc(o.empresa)}</b>${o.documento ? `<span>CNPJ ${esc(o.documento)}</span>` : ''}${contato ? `<span>${contato}</span>` : ''}</div>
    <p class="cert-num">Certificado nº<b>${esc(o.numero)}</b><span>${dataBR(o.feito_em)}</span></p></div>
  <h1>Certificado de execução de serviço e garantia</h1>
  <p>Certificamos que <b>${esc(o.empresa)}</b> fez, em <b>${dataBR(o.feito_em)}</b>, o serviço de controle de pragas descrito abaixo no endereço do cliente.</p>
  <dl class="cert-dados">${linha('Cliente', esc(o.cliente || ''))}${linha('CPF ou CNPJ', esc(o.cliente_doc || ''))}${linha('Endereço do serviço', esc([o.local, o.endereco].filter(Boolean).join(', ')))}${linha('Tipo do local', esc(o.local_tipo || ''))}${linha('Área tratada', o.area ? `${num(o.area)} m²` : '')}${linha('Serviço', esc(o.titulo || ''))}${linha('Aplicador', esc(o.aplicador || ''))}${linha('Método', esc(o.metodo || ''))}</dl>
  <h2>Pragas-alvo</h2><p class="cert-pragas">${pg.length ? pg.map((x) => `<span>${esc(x)}</span>`).join('') : 'Não informado'}</p>
  <h2>Produtos aplicados</h2>
  ${pr.length ? `<table class="cert-prod"><thead><tr><th>Nome comercial</th><th>Princípio ativo</th><th>Registro ANVISA/MS</th><th>Diluição</th><th>Quantidade</th></tr></thead><tbody>${pr.map((x) => `<tr><td data-r="Produto">${esc(x.nome)}</td><td data-r="Princípio ativo">${esc(x.ativo || '')}</td><td data-r="Registro">${esc(x.registro || '')}</td><td data-r="Diluição">${esc(x.diluicao || '')}</td><td data-r="Quantidade">${esc(x.qtd || '')}</td></tr>`).join('')}</tbody></table>` : '<p>Nenhum produto informado.</p>'}
  <section class="cert-garantia"><p><b>Garantia de ${Number(o.garantia_dias) || 0} dias</b>${Number(o.garantia_dias) ? `, válida até <b>${dataBR(o.garantia_ate)}</b>` : ''}.${o.retorno ? ` Retorno marcado para ${dataBR(o.retorno)}.` : ''}</p>
    <p>Se as pragas tratadas voltarem dentro da garantia, fale com a empresa: a reaplicação é feita sem custo. A garantia não cobre infestação vinda de reforma, mudança de móveis ou falta de limpeza do local.</p></section>
  ${o.obs ? `<p class="cert-obs"><b>Observações:</b> ${esc(o.obs)}</p>` : ''}
  <p class="cert-aviso">Mantenha crianças e animais longe das áreas tratadas pelo tempo indicado pelo aplicador. Em caso de intoxicação, ligue para o Disque-Intoxicação da Anvisa: 0800 722 6001.</p>
  <dl class="cert-dados cert-lic">${linha('Licença sanitária', esc([o.licenca, o.licenca_validade ? `válida até ${dataBR(o.licenca_validade)}` : ''].filter(Boolean).join(', ')) || 'não informada')}${linha('Responsável técnico', esc([o.resp_tecnico, o.resp_registro].filter(Boolean).join(', ')) || 'não informado')}</dl>
  <div class="cert-assina"><div><span>${esc(o.resp_tecnico || 'Responsável técnico')}</span><small>Responsável técnico${o.resp_registro ? `, ${esc(o.resp_registro)}` : ''}</small></div><div><span>${esc(o.aplicador || 'Aplicador')}</span><small>Aplicador</small></div></div>
</article>`;
}
