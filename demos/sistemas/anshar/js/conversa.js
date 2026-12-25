// Janela "Mensagem do cliente": cola a conversa do WhatsApp, confere os campos já preenchidos, marca e devolve a confirmação pronta.
import { esc, $, janela, novoId, hoje, dataCurta, diaSemana, zap } from './util.js';
import { S, por } from './ponte.js'; import { feito } from './app.js'; import { lerConversa, confirmacao, mesmoFone } from './conversa-regras.js';
const DIAG = (r) => [r.duvida ? 'A mensagem fala em mais de um dia.' : r.passou ? 'O dia da mensagem já passou.' : r.semDia ? 'Não achei o dia.' : '', !r.hora ? 'Sem hora marcada.' : '', !r.cliente && !r.nome ? 'Falta o nome.' : ''].filter(Boolean).join(' ');
// de qual cadastro é esta mensagem. Sem certeza, só vale se a pessoa marcar a caixa; mudou o nome, deixa de valer
function dono(r, nome, tel, marcou) {
  const c = r?.cliente || r?.parecido; if (!c) return { c: null, liga: null, pergunta: false }; const igual = nome.trim() === c.nome, bate = !tel.trim() || mesmoFone(c.telefone, tel) === 'sim';
  const certo = igual && bate && (!!r.cliente || !!tel.trim()); return { c, liga: certo || (marcou && igual) ? c : null, pergunta: !certo && (igual || (!!r.parecido && !marcou && nome.trim() === r.nome)) };
}
const animais = () => (S.perfil?.ramo === 'petshop' ? S.D.equipamentos.map((x) => ({ nome: x.nome.split(',')[0], cliente_id: x.cliente_id })) : []);
export function colaZap() {
  const ref = novoId(); let r = null; const mexeu = new Set();
  janela({ titulo: 'Mensagem do cliente', botao: 'Marcar',
    corpo: `<label>Cole aqui o que o cliente mandou no WhatsApp<textarea name="msg" maxlength="6000" placeholder="Bom dia! Meu portão parou de fechar, consegue vir sexta às 14h? Rua das Flores, 120. Maria"></textarea></label>
      <p class="dica cz-ler" data-ler aria-live="polite">O Anshar separa o serviço, o nome, o endereço, o dia e a hora. Você só confere.</p>
      <div data-cz hidden><label>O que é para fazer<input name="texto" required maxlength="160" autocomplete="off"></label>
      <div class="dois"><label>Cliente<input name="nome" maxlength="120" autocomplete="off"></label><label>Telefone<input name="telefone" inputmode="tel" maxlength="30" autocomplete="off"></label></div>
      <label class="cz-par" data-par hidden><input type="checkbox" name="par"><span></span></label>
      <label>Endereço<input name="endereco" maxlength="240" autocomplete="off"></label>
      <div class="dois"><label>Dia<input type="date" name="dia" required min="${hoje()}"></label><label>Hora<input type="time" name="hora"></label></div></div>`,
    aoAbrir(d) {
      const f = $('form', d), cx = $('[data-cz]', d), av = $('[data-ler]', d), bt = $('[type=submit]', d); bt.disabled = true;
      const le = () => { r = lerConversa(f.msg.value, hoje(), S.D.clientes, animais()); if (r.erro != null) { r = null; cx.hidden = true; bt.disabled = true; av.textContent = 'O Anshar separa o serviço, o nome, o endereço, o dia e a hora. Você só confere.'; return; }
        cx.hidden = false; bt.disabled = false; f.par.checked = false; for (const [k, v] of [['texto', r.texto], ['nome', r.cliente?.nome || r.nome], ['dia', r.dia], ['hora', r.hora]]) if (!mexeu.has(k)) f[k].value = v; cadastro(true); };
      // telefone e endereço que vieram do cadastro só ficam na tela enquanto a mensagem é mesmo daquela pessoa
      const cadastro = (novo) => { if (novo) for (const k of ['telefone', 'endereco']) if (!mexeu.has(k)) f[k].value = r[k] || '';
        const tel = () => (mexeu.has('telefone') ? f.telefone.value : r.telefone), x = dono(r, f.nome.value, tel(), f.par.checked); for (const k of ['telefone', 'endereco']) if (!mexeu.has(k)) f[k].value = r[k] || x.liga?.[k] || '';
        const cp = $('[data-par]', d); cp.hidden = !(x.pergunta || (f.par.checked && x.liga)); if (cp.hidden) f.par.checked = false; else $('span', cp).textContent = `É ${x.c.nome}, do meu cadastro${x.c.telefone ? ` (telefone ${x.c.telefone})` : ' (sem telefone)'}. Sem marcar, entra como cliente novo.`;
        const g = DIAG(r); av.innerHTML = `${x.liga ? `<b>${esc(x.liga.nome)}</b> já está no seu cadastro. ` : x.pergunta ? '<span class="deve">Parece um cliente seu. Confirme abaixo.</span> ' : ''}${g ? `<span class="deve">${esc(g)}</span> ` : ''}Confira antes de marcar.`; };
      f.addEventListener('input', (e) => { const n = e.target.name; if (n === 'msg') return le(); if (n === 'par') { if (f.par.checked) f.nome.value = (r.cliente || r.parecido).nome; else if (r.parecido && !mexeu.has('nome')) f.nome.value = r.nome; } else mexeu.add(n); if (/^(par|nome|telefone)$/.test(n)) cadastro(); });
      // a pessoa tocou em "Colar": tenta trazer o que ela copiou. Se o aparelho não deixar, ela cola à mão
      if (navigator.clipboard?.readText) navigator.clipboard.readText().then((t) => { if (d.open && t && !f.msg.value) { f.msg.value = t.slice(0, 6000); le(); } }).catch(() => {}); f.msg.focus();
    },
    async envia(d) {
      if (!r) throw new Error('Cole a mensagem do cliente.'); if (d.dia < hoje()) throw new Error('Escolha hoje ou um dia para a frente.');
      const nome = d.nome.trim(), tel = d.telefone.trim(), eh = dono(r, nome, tel, !!d.par).liga, mesmo = !!eh;
      const v = await S.api.rpc('g9_rapido', { p_espaco: S.espaco, p: { ref, cliente_id: mesmo ? eh.id : null, nome: mesmo ? '' : nome || (tel ? '' : 'Cliente a confirmar'), telefone: mesmo ? '' : tel, item_id: null, texto: d.texto.trim(), dia: d.dia, hora: d.hora, endereco: d.endereco.trim(), responsavel: S.ctx.eu, unidade_id: S.unidade } });
      // a mensagem inteira fica nos recados do serviço, que são internos (a descrição sairia no orçamento)
      const guardou = !v?.id || await S.api.inserir('notas', { pedido_id: v.id, texto: `Mensagem do cliente:\n${r.original}`.slice(0, 2000) }).then(() => true, () => false);
      const quando = d.dia === hoje() ? 'hoje' : `${diaSemana(d.dia)}, ${dataCurta(d.dia)}`; await feito(`${d.texto.trim()}: marcado para ${quando}${d.hora ? ` às ${d.hora}` : ''}`, 'clientes', 'pedidos');
      const c = por('clientes', v?.cliente_id), txt = confirmacao({ nome: nome || c?.nome, texto: d.texto.trim(), quando, hora: d.hora, endereco: d.endereco.trim(), empresa: S.cfg?.nome }), para = tel || c?.telefone || '';
      setTimeout(() => janela({ titulo: 'Marcado. Avisar o cliente?', botao: 'Abrir no WhatsApp', corpo: `<label>Mensagem pronta<textarea name="m" rows="6" maxlength="1000">${esc(txt)}</textarea></label><p class="dica">${para ? 'Abre a conversa com o texto escrito.' : 'Você escolhe a conversa no WhatsApp.'} Só vai quando você enviar.</p>${!mesmo && nome && c && c.nome !== nome ? `<p class="deve">Este telefone já é de ${esc(c.nome)} no seu cadastro. O serviço ficou nesse cliente.</p>` : ''}${guardou ? '' : '<p class="deve">O serviço foi marcado, mas a mensagem original não ficou guardada nos recados.</p>'}`, envia: (x) => { zap(para, x.m); } }));
    } });
}
