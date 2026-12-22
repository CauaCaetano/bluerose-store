// Anshar · campo, parte 10: contas puras e a página pública em que o cliente assina depois (sem login).
import { esc, dataBR, horaBR, brl } from './util.js';

export const MOTIVOS_VISITA = ['cliente ausente', 'local fechado', 'sem autorização'];
export const DESTINOS_PECA = [['cliente', 'Cliente ficou'], ['garantia', 'Garantia do fornecedor'], ['descarte', 'Descarte'], ['oficina', 'Guardada na oficina']];
export const ESTADOS_CIL = [['cheio', 'Cheio'], ['uso', 'Em uso'], ['vazio', 'Vazio']];
const SEM_RUA = ['assistencia', 'loja', 'roupas', 'alimentacao'];
export const naRua = (ramo, p) => p?.tipo === 'servico' && !SEM_RUA.includes(ramo);

// o motivo anotado em "Não consegui concluir" já vem marcado na taxa de visita
export const motivoDaFalha = (f) => ({ cliente_ausente: 'cliente ausente', sem_acesso: 'local fechado' })[f] || '';

// "Centro = 25" por linha → [{nome, valor}]
export function lerRegioes(txt) {
  return String(txt || '').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const m = l.match(/^(.+?)\s*[=:]\s*(?:R\$\s*)?(\d+(?:[.,]\d{1,2})?)$/);
    if (!m) throw new Error(`Escreva a região assim: Centro = 25. Confira a linha “${l}”.`);
    return { nome: m[1].trim(), valor: Number(m[2].replace(',', '.')) };
  });
}
export const textoRegioes = (l) => (l || []).map((r) => `${r.nome} = ${String(r.valor).replace('.', ',')}`).join('\n');

// resumo dos cilindros por gás e por local
export function resumoCil(lista) {
  const m = new Map();
  for (const c of lista || []) {
    const k = `${c.gas}|${c.local}`, x = m.get(k) || { gas: c.gas, local: c.local, cheio: 0, uso: 0, vazio: 0 };
    x[c.estado]++; m.set(k, x);
  }
  return [...m.values()].sort((a, b) => a.gas.localeCompare(b.gas) || a.local.localeCompare(b.local));
}

export const linkAssinar = (token, base) => new URL(`certificado.html#assinar=${token}`, base).href;
export const msgAssinar = ({ cliente, empresa, numero, link }) => `Olá${cliente ? ` ${String(cliente).split(' ')[0]}` : ''}! Aqui é ${empresa}. Para assinar ou confirmar o serviço nº ${numero}, abra: ${link} (vale por 7 dias).`;
export const situacaoLink = (l) => {
  if (!l) return '';
  if (l.respondido_em) return l.confirmou ? `Cliente respondeu em ${dataBR(l.respondido_em)}: ${l.nome} confirmou o serviço.` : `${l.nome} avisou um problema em ${dataBR(l.respondido_em)}: ${l.obs || ''}`;
  if (l.travado) return 'O link travou por muitas tentativas. Gere outro.';
  return l.vencido ? 'O link venceu. Gere outro.' : `Link esperando o cliente até ${dataBR(l.expira)} às ${horaBR(l.expira)}.`;
};
export const valorKm = (km, preco) => brl(Math.round(Number(String(km).replace(',', '.')) * Number(preco) * 100) / 100 || 0);

// ---------------------------------------------------------------- página pública do link
export const tokenOk = (t) => /^[0-9a-f]{64}$/.test(t || '');
function desenho(c) {
  const x = c.getContext('2d'); let on = false;
  const base = () => { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.lineWidth = 5; x.lineCap = 'round'; x.strokeStyle = '#0c1a38'; c.dataset.riscou = ''; }; base();
  const p = (e) => { const r = c.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * c.width, ((e.clientY - r.top) / r.height) * c.height]; };
  c.onpointerdown = (e) => { on = true; try { c.setPointerCapture(e.pointerId); } catch { /* sem captura */ } x.beginPath(); x.moveTo(...p(e)); };
  c.onpointermove = (e) => { if (on) { x.lineTo(...p(e)); x.stroke(); c.dataset.riscou = '1'; } };
  c.onpointerup = c.onpointercancel = () => { on = false; };
  return base;
}
function reduz(c, w, h, tipo, q) { const m = document.createElement('canvas'); m.width = w; m.height = h; m.getContext('2d').drawImage(c, 0, 0, w, h); return m.toDataURL(tipo, q); }

export async function paginaAssinar(el, rpc, token) {
  if (!tokenOk(token)) throw new Error('Este link está incompleto. Peça o link de novo para a empresa.');
  const o = await rpc('c10_assinar_ver', { p_token: token });
  if (!o) throw new Error('Link não encontrado. Peça um link novo para a empresa.');
  document.title = `Assinar o serviço · ${o.empresa}`;
  const cab = `<h1>${esc(o.empresa)}</h1><p>Serviço nº ${esc(o.numero)}: ${esc(o.titulo)}, em ${dataBR(o.data)}.</p>`;
  const fim = (t) => { el.innerHTML = `<div class="c10-conf">${cab}<p class="c10-aviso"><b>${esc(t)}</b></p></div>`; };
  if (o.respondido) return fim('Este serviço já foi respondido. Obrigado.');
  if (o.expirou || o.travado) return fim(`Este link não vale mais. Peça um novo para a empresa${o.telefone ? ` pelo telefone ${o.telefone}` : ''}.`);
  el.innerHTML = `<div class="c10-conf">${cab}<form novalidate><label>Seu nome<input name="nome" required maxlength="80" autocomplete="name"></label>
    <p class="c10-rot">Assine com o dedo (se preferir, só confirme)</p><canvas class="c10-assina" width="900" height="340" aria-label="Área da assinatura"></canvas><button type="button" class="link" data-limpa>Limpar a assinatura</button>
    <label>Observação <small>obrigatória se houver problema</small><textarea name="obs" rows="3" maxlength="400"></textarea></label><p class="erro" role="alert" hidden></p>
    <button class="bt bt-pri" name="ok" value="sim">Confirmo que o serviço foi feito</button><button class="bt" name="ok" value="nao">Há um problema</button></form></div>`;
  const f = el.querySelector('form'), c = el.querySelector('canvas'), limpa = desenho(c);
  el.querySelector('[data-limpa]').onclick = () => limpa();
  f.onsubmit = async (ev) => {
    ev.preventDefault();
    const d = new FormData(f), er = f.querySelector('.erro'), ok = ev.submitter?.value !== 'nao', ass = ok && c.dataset.riscou; er.hidden = true;
    const bts = f.querySelectorAll('button'); bts.forEach((b) => { b.disabled = true; });
    try {
      const r = await rpc('c10_assinar', { p_token: token, p_nome: d.get('nome'), p_ok: ok, p_obs: d.get('obs'), p_foto: ass ? reduz(c, 480, 182, 'image/png') : null, p_mini: ass ? reduz(c, 240, 91, 'image/jpeg', 0.6) : null });
      if (r?.ok) return fim('Resposta registrada. Obrigado.');
      er.textContent = r?.erro || 'Não deu para registrar.'; er.hidden = false;
    } catch (x) { er.textContent = x.message; er.hidden = false; }
    bts.forEach((b) => { b.disabled = false; });
  };
}
