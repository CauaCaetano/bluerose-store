// Quíron · cobrança: Pix com QR e "copia e cola" (com a chave da própria clínica) e saldo de banhos do pacote.
// A confirmação do pagamento é feita por quem recebeu. O sistema só gera o código; não envia nem recebe dinheiro.
import { esc, ico, brl, copiar, toast } from './util.js?v=14';
import { S, creditosDoPet } from './dados.js?v=14';
import { pixCopiaECola, chavePix } from '../base/pix.js';
import { qrSVG } from '../base/qr.js';

export const pixPronto = () => !!chavePix(S.cfg.chave_pix);

// código BR Code com o valor exato da cobrança (reais). Sem chave, devolve ''.
export function codigoPix(valor, txid) {
  if (!pixPronto()) return '';
  return pixCopiaECola({
    chave: S.cfg.chave_pix, nome: S.cfg.nome || S.espacoNome, cidade: S.cfg.cidade || 'BRASIL',
    valor: Number(valor) > 0 ? Number(valor) : null, txid: String(txid || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || '***',
  });
}

const LINK_CONFIG = '<a href="#/config?aba=geral" data-ir="#/config?aba=geral">Cadastrar chave e cidade</a>';

// bloco do Pix: QR + copia e cola + botão de confirmação. acaoRecebi é o data-acao do botão; extra são atributos já escapados.
export function pixBloco({ valor, txid = '', acaoRecebi, extra = '', rotuloBotao = 'Recebi, marcar como pago' }) {
  const botao = acaoRecebi ? `<button type="button" class="bt bt-pri bn-cheio" data-acao="${esc(acaoRecebi)}" ${extra}>${ico('check')} ${esc(rotuloBotao)}</button>` : '';
  const nota = '<p class="sub pix-nota">Quem confirma o pagamento é quem recebeu: só marque como pago depois de ver o Pix na sua conta.</p>';
  if (!pixPronto()) {
    return `<div class="pix-bl pix-sem"><p class="aviso">${ico('alerta')}<span>Sem chave Pix cadastrada, o QR não aparece. ${LINK_CONFIG} em Configurações &gt; Geral. A venda não fica travada.</span></p>${botao}${nota}</div>`;
  }
  const cod = codigoPix(valor, txid);
  return `<div class="pix-bl">
    ${S.demo ? '<p class="aviso pix-exemplo">' + ico('alerta') + '<span><b>QR de exemplo, não pague.</b> Chave fictícia da demonstração.</span></p>' : ''}
    <div class="pix-topo"><div class="pix-qr" role="img" aria-label="QR Code do Pix de ${esc(brl(valor))}">${qrSVG(cod, 190)}</div>
      <div class="pix-info"><span>Valor a receber</span><b>${esc(brl(valor))}</b><small>Chave: ${esc(S.cfg.chave_pix)}</small><small>${esc(S.cfg.nome || S.espacoNome)}</small></div></div>
    <div class="pix-cod"><span>Pix copia e cola</span><code>${esc(cod)}</code><button type="button" class="bt bt-peq" data-acao="pix-copiar" data-code="${esc(cod)}">${ico('copiar')} Copiar código</button></div>
    ${botao}${nota}</div>`;
}

// ações do bloco Pix (copiar). Devolve true quando tratou a ação.
export function acaoPix(acao, el) {
  if (acao !== 'pix-copiar') return false;
  copiar(el.dataset.code || '').then(() => toast('Código Pix copiado.')).catch(() => toast('Não foi possível copiar. Selecione o código e copie.', 'erro'));
  return true;
}

// saldo do pacote ativo do pet: "2 de 4 banhos" (o que ainda resta de quantos vieram) e, se houver, o vencimento da cobrança atual
export function saldoAssinatura(a) {
  const resta = Number(a.creditos_total) - Number(a.creditos_usados);
  const venc = a.proxima_cobranca ? ` · vence ${String(a.proxima_cobranca).slice(8, 10)}/${String(a.proxima_cobranca).slice(5, 7)}` : '';
  return `${resta} de ${a.creditos_total} ${a.creditos_total === 1 ? 'banho' : 'banhos'}${venc}`;
}
export function saldoPacote(petId) { const a = creditosDoPet(petId)[0]; return a ? saldoAssinatura(a) : ''; }
