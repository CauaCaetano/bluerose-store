// Janela "Mensagem do cliente": cola a conversa do WhatsApp, confere os campos já preenchidos, marca e devolve a confirmação pronta.
import { esc, $, janela, novoId, hoje, dataCurta, diaSemana, zap } from './util.js';
import { S, por } from './ponte.js'; import { feito } from './app.js'; import { lerConversa, confirmacao, mesmoFone } from './conversa-regras.js';
const DIAG = (r) => [r.parecido ? `Já existe ${r.parecido.nome} no cadastro com outro telefone. Vai entrar como cliente novo.` : r.talvez ? 'O telefone bate só no final. Confira se é a mesma pessoa.' : '', r.duvida ? 'A mensagem fala em mais de um dia.' : r.passou ? 'O dia da mensagem já passou.' : r.semDia ? 'Não achei o dia.' : '', !r.hora ? 'Sem hora marcada.' : '', !r.cliente && !r.nome ? 'Falta o nome.' : ''].filter(Boolean).join(' ');
// o cadastro só vale enquanto o nome é o dele e o telefone não é de outra pessoa
const ehEle = (c, nome, tel) => !!c && nome.trim() === c.nome && (!tel.trim() || String(c.telefone || '').replace(/\D/g, '').length < 8 || !!mesmoFone(c.telefone, tel));
const animais = () => (S.perfil?.ramo === 'petshop' ? S.D.equipamentos.map((x) => ({ nome: x.nome.split(',')[0], cliente_id: x.cliente_id })) : []);
export function colaZap() {
  const ref = novoId(); let r = null; const mexeu = new Set();
  janela({ titulo: 'Mensagem do cliente', botao: 'Marcar',
    corpo: `<label>Cole aqui o que o cliente mandou no WhatsApp<textarea name="msg" maxlength="6000" placeholder="Bom dia! Meu portão parou de fechar, consegue vir sexta às 14h? Rua das Flores, 120. Maria"></textarea></label>
      <p class="dica cz-ler" data-ler aria-live="polite">O Anshar separa o serviço, o nome, o endereço, o dia e a hora. Você só confere.</p>
      <div data-cz hidden><label>O que é para fazer<input name="texto" required maxlength="160" autocomplete="off"></label>
      <div class="dois"><label>Cliente<input name="nome" maxlength="120" autocomplete="off"></label><label>Telefone<input name="telefone" inputmode="tel" maxlength="30" autocomplete="off"></label></div>
      <label>Endereço<input name="endereco" maxlength="240" autocomplete="off"></label>
      <div class="dois"><label>Dia<input type="date" name="dia" required min="${hoje()}"></label><label>Hora<input type="time" name="hora"></label></div></div>`,
    aoAbrir(d) {
      const f = $('form', d), cx = $('[data-cz]', d), av = $('[data-ler]', d), bt = $('[type=submit]', d); bt.disabled = true;
      const le = () => { r = lerConversa(f.msg.value, hoje(), S.D.clientes, animais()); if (r.erro != null) { r = null; cx.hidden = true; bt.disabled = true; av.textContent = 'O Anshar separa o serviço, o nome, o endereço, o dia e a hora. Você só confere.'; return; }
        cx.hidden = false; bt.disabled = false; const v = { texto: r.texto, nome: r.cliente?.nome || r.nome, telefone: r.telefone || r.cliente?.telefone || '', endereco: r.endereco || r.cliente?.endereco || '', dia: r.dia, hora: r.hora };
        for (const k in v) if (!mexeu.has(k)) f[k].value = v[k]; const x = DIAG(r); av.innerHTML = `${r.cliente ? `<b>${esc(r.cliente.nome)}</b> já está no seu cadastro. ` : ''}${x ? `<span class="deve">${esc(x)}</span> ` : ''}Confira antes de marcar.`; };
      f.addEventListener('input', (e) => { if (e.target.name === 'msg') le(); else { mexeu.add(e.target.name); if (r?.cliente && !r.endereco && !mexeu.has('endereco') && /^(nome|telefone)$/.test(e.target.name)) f.endereco.value = ehEle(r.cliente, f.nome.value, f.telefone.value) ? r.cliente.endereco || '' : ''; } });
      // a pessoa tocou em "Colar": tenta trazer o que ela copiou. Se o aparelho não deixar, ela cola à mão
      if (navigator.clipboard?.readText) navigator.clipboard.readText().then((t) => { if (d.open && t && !f.msg.value) { f.msg.value = t.slice(0, 6000); le(); } }).catch(() => {}); f.msg.focus();
    },
    async envia(d) {
      if (!r) throw new Error('Cole a mensagem do cliente.'); if (d.dia < hoje()) throw new Error('Escolha hoje ou um dia para a frente.');
      const nome = d.nome.trim(), tel = d.telefone.trim(), mesmo = ehEle(r.cliente, nome, tel);
      const v = await S.api.rpc('g9_rapido', { p_espaco: S.espaco, p: { ref, cliente_id: mesmo ? r.cliente.id : null, nome: mesmo ? '' : nome || (tel ? '' : 'Cliente a confirmar'), telefone: mesmo ? '' : tel, item_id: null, texto: d.texto.trim(), dia: d.dia, hora: d.hora, endereco: d.endereco.trim(), responsavel: S.ctx.eu, unidade_id: S.unidade } });
      // a mensagem inteira fica nos recados do serviço, que são internos (a descrição sairia no orçamento)
      const guardou = !v?.id || await S.api.inserir('notas', { pedido_id: v.id, texto: `Mensagem do cliente:\n${r.original}`.slice(0, 2000) }).then(() => true, () => false);
      const quando = d.dia === hoje() ? 'hoje' : `${diaSemana(d.dia)}, ${dataCurta(d.dia)}`; await feito(`${d.texto.trim()}: marcado para ${quando}${d.hora ? ` às ${d.hora}` : ''}`, 'clientes', 'pedidos');
      const c = por('clientes', v?.cliente_id), txt = confirmacao({ nome: c?.nome || nome, texto: d.texto.trim(), quando, hora: d.hora, endereco: d.endereco.trim(), empresa: S.cfg?.nome }), para = tel || c?.telefone || '';
      setTimeout(() => janela({ titulo: 'Marcado. Avisar o cliente?', botao: 'Abrir no WhatsApp', corpo: `<label>Mensagem pronta<textarea name="m" rows="6" maxlength="1000">${esc(txt)}</textarea></label><p class="dica">${para ? 'Abre a conversa com o texto escrito.' : 'Você escolhe a conversa no WhatsApp.'} Só vai quando você enviar.</p>${guardou ? '' : '<p class="deve">O serviço foi marcado, mas a mensagem original não ficou guardada nos recados.</p>'}`, envia: (x) => { zap(para, x.m); } }));
    } });
}
