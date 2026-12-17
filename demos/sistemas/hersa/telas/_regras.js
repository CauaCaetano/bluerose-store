// Hersa · painel de travas e avisos (F6) para qualquer tela: OS, modo piloto, agenda, calda.
// Arquivo de apoio (começa com _): não registra tela. A conta fica em regras.js (sem DOM).
//
//   import { painelRegras } from './_regras.js';
//   const r = await painelRegras(el, { aplicacao: a, clima, dose }, { aoMudar: mostra });
//   r.pode -> true quando não sobra trava sem liberação
//
// O botão "Liberar com justificativa" abre uma janela que pede o motivo e quem libera (RT ou piloto). A liberação vai
// para alvo.liberacoes, é salva, entra no histórico e, por lacre.js, no retrato lacrado da aplicação.
import * as N from '../nucleo.js';
import { $, $$, esc, abrir, fechar, cab, toast, lerForm, salvar, registrar, quem } from '../nucleo.js';
import { avaliar, liberar, htmlItens, carregarExtras, MOTIVO_MIN } from '../regras.js';

export async function painelRegras(el, ctx, opcoes) {
  if (!el) return null;
  const o = opcoes || {};
  await carregarExtras();
  const alvo = ctx.aplicacao || ctx.ordem || {};
  const r = avaliar({ db: N.db, ...ctx });
  el.innerHTML = htmlItens(r.itens, { liberar: o.liberar });
  $$('[data-liberar]', el).forEach((b) => b.addEventListener('click', () => {
    const item = r.itens.find((i) => i.id === b.dataset.liberar); if (!item) return;
    abrir(`${cab('Liberar com justificativa', item.texto)}<form class="form" id="f-lib">
      <p class="j-txt">${esc(item.porque)}</p>
      <label>Por que é seguro seguir?<textarea name="motivo" rows="3" required minlength="${MOTIVO_MIN}" placeholder="ex.: anemômetro no talhão marca 8 km/h às 06:40"></textarea></label>
      <label>Quem libera<input name="por" required value="${esc(quem() === 'demonstração' ? '' : quem())}" placeholder="nome e função (RT ou piloto)"></label>
      <p class="dica">A justificativa entra no lacre e no relatório da aplicação. Não dá para apagar depois.</p>
      <div class="j-acoes"><button type="button" class="bt" data-fechar>Voltar</button><button class="bt bt-laranja">Liberar</button></div></form>`, (j) => {
      const ta = $('#f-lib textarea[name=motivo]', j), msg = () => ta.setCustomValidity(ta.value.trim().length < MOTIVO_MIN ? `Escreva pelo menos ${MOTIVO_MIN} letras: por que é seguro seguir?` : '');
      ta.addEventListener('input', msg); msg();
      $('#f-lib', j).addEventListener('submit', (e) => {
        e.preventDefault();
        const f = lerForm(e.target);
        try { liberar(alvo, item, { motivo: f.motivo, por: f.por }); } catch (err) { toast(err.message, true); return; }
        registrar(`liberou "${item.texto}" com justificativa`); salvar(); fechar(); toast('Liberado. A justificativa vai no lacre.');
        if (o.aoMudar) o.aoMudar(); else painelRegras(el, ctx, o);
      });
    });
  }));
  return r;
}
