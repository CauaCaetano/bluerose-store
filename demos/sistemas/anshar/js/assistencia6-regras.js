// Assistência técnica, parte 6: regras sem tela (etiqueta, termos, textos). Testadas em testes/novo-assistencia6.test.mjs.
import { esc, brl, dataBR } from './util.js';

export const CAUSAS = { peca: 'Peça com defeito', tecnico: 'Erro do técnico', novo: 'Defeito novo', mau_uso: 'Mau uso do cliente' };
export const DESTINOS = { guardar: 'Guardar o aparelho', vender: 'Vender para cobrir o custo', descartar: 'Descartar' };
export const CANAIS = { whatsapp: 'WhatsApp', foto: 'Mandou foto', telefone: 'Telefone', balcao: 'Perguntou no balcão' };
export const CORES = ['Preto', 'Branco', 'Azul', 'Verde', 'Roxo', 'Rosa', 'Dourado', 'Prata', 'Cinza', 'Vermelho'];
export const MEMORIAS = ['32 GB', '64 GB', '128 GB', '256 GB', '512 GB', '1 TB'];

// nome do item que o usado vira no estoque (igual ao que o banco grava)
export const nomeSeminovo = (d) => ['Seminovo', d.marca, d.modelo, d.armazenamento, d.cor].map((x) => String(x || '').trim()).filter(Boolean).join(' ');

// etiqueta adesiva de 50 x 30 mm para colar no aparelho
export function etiqueta({ numero, cliente, modelo, data, lugar, empresa, qr }) {
  const t = `${empresa ? `<small>${esc(empresa)}</small>` : ''}<b>OS ${esc(numero)}</b><span>${esc(cliente || 'Sem cliente')}</span><span>${esc(modelo || '')}</span><small>${dataBR(data)}${lugar ? `, ${esc(lugar)}` : ''}</small>`;
  return `<article class="etiqueta-50${qr ? ' com-qr' : ''}">${qr ? `<div>${t}</div>${qr}` : t}</article>`; // qr: SVG pronto, só com o endereço da OS
}

// termo de procedência assinado por quem vende o aparelho usado
export function termoProcedencia({ empresa, vendedor, documento, modelo, serie, valor }) {
  return `Eu, ${vendedor || '(nome)'}, documento ${documento || '(documento)'}, vendo para ${empresa || 'a loja'} o aparelho ${modelo || '(modelo)'}, IMEI ou série ${serie || '(número)'}, por ${brl(valor || 0)}. `
    + 'Declaro que o aparelho é meu, que não é roubado nem furtado, que não tem bloqueio de operadora ou de conta e que não está como garantia de dívida. '
    + 'Se aparecer algum problema de origem, respondo por ele e devolvo o valor recebido.';
}

// termo de abandono: datas da entrada, do pronto, dos avisos e o destino
export function termoAbandono({ empresa, numero, cliente, aparelho, recebido, pronto_desde, prazo_dias, avisos = [], destino, em, obs }) {
  const av = avisos.map((a) => `<li>${a.tipo === 'lembrete' ? 'Lembrete' : 'Aviso de pronto'} em ${dataBR(a.em)}</li>`).join('');
  return `<article class="folha termo-ab"><h1>Termo de abandono</h1><p><b>${esc(empresa || '')}</b>, OS ${esc(numero)}</p>
  <p>Cliente: <b>${esc(cliente || 'Sem cliente')}</b>. Aparelho: <b>${esc(aparelho || '')}</b>.</p>
  <dl><div><dt>Recebido em</dt><dd>${dataBR(recebido)}</dd></div><div><dt>Pronto desde</dt><dd>${dataBR(pronto_desde)}</dd></div><div><dt>Prazo dos termos para retirar</dt><dd>${esc(prazo_dias)} dias</dd></div><div><dt>Data deste termo</dt><dd>${dataBR(em)}</dd></div></dl>
  <p>Tentativas de aviso ao cliente:</p><ul>${av || '<li>Nenhuma registrada</li>'}</ul>
  <p>Passado o prazo dos termos aceitos na entrada sem a retirada, o aparelho é considerado abandonado. Destino: <b>${esc(DESTINOS[destino] || destino)}</b>.${obs ? ` ${esc(obs)}` : ''}</p>
  <p class="assina-l">______________________________<br>Responsável pela loja</p></article>`;
}

// linha de aviso ao escolher o cliente (abertura da OS e venda rápida)
export function resumoClienteTexto(r) {
  if (!r) return '';
  const x = [Number(r.vencido) > 0 && `<span class="tarde">${brl(r.vencido)} vencido${r.vencido_desde ? ` desde ${dataBR(r.vencido_desde)}` : ''}</span>`,
    Number(r.gasto) > 0 && `<span>Já gastou ${brl(r.gasto)}</span>`, Number(r.os) > 0 && `<span>${r.os} OS${Number(r.os_abertas) > 0 ? `, ${r.os_abertas} aberta${Number(r.os_abertas) > 1 ? 's' : ''}` : ''}</span>`].filter(Boolean);
  return x.length ? `<p class="vd-cli a6-cli">${x.join('')}</p>` : '';
}

// marcados no link (true = aprova) → posições recusadas, começando em 1
export const recusaDoLink = (l) => l.map((ok, i) => (ok ? 0 : i + 1)).filter(Boolean);

export const reservaTexto = (r) => (r?.os?.length ? `Reservada para a OS ${r.os.join(', ')}` : '');
