// Veltria · porta de entrada das versões (app/<id>/): conta, assinatura no Mercado Pago (teste grátis de 7 dias com cartão: fora de 10/11 a 19/11/2026; hoje só onde V.semTeste não está ligado),
// empresa (nexo_espacos) e os dados da empresa na nuvem (nexo_registros, coleção _estado). Depois de tudo certo,
// abre a tela do sistema em modo conta (?conta=<id>), onde conta-nuvem.js guarda cada alteração no banco.
import './mesclar.js?v=1'; // window.veltriaMesclar: junta o que ficou só neste aparelho com a nuvem
import './pagar.js?v=3'; // window.BRPagar: Pix na própria porta e volta do Mercado Pago (21/12/2026)
const ID = document.documentElement.dataset.app;
const V = window.VELTRIA_VERSOES[ID];
const RAIZ = new URL('../../', location.href).href;
const c = window.NEXO_NUVEM;
const sb = window.supabase.createClient(c.url, c.chave, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'nexo-sessao' } });
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m]);
const reais = (v) => `R$ ${Number(v).toLocaleString('pt-BR')}`;
const hoje = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const dataBR = (d) => (d ? d.split('-').reverse().join('/') : '');
const anual = (m) => Math.round(m * 12 * 0.8);
const GOOGLE = ['atria', 'peplo', 'annona', 'popina', 'tecton', 'hersa', 'quiron', 'anshar', 'agendaessencial', 'obrasessencial', 'financeiroessencial'].includes(ID); // entrar/criar conta com o Google (pedido do dono para o Atria, 12/11)

function tela(html) {
  $('#porta').innerHTML = `<header class="p-topo"><img src="${RAIZ}${V.logo}" alt="" width="56" height="56"><div><b>${esc(V.nome)}</b><small>Blue Rose Express</small></div></header>${html}`;
  $('#porta').querySelector('input, button')?.focus();
  return $('#porta');
}
const carregando = (t) => tela(`<p class="p-carrega">${esc(t)}</p>`);
async function pagamentos(corpo) {
  const { data, error } = await sb.functions.invoke('nexo-pagamentos', { body: corpo });
  if (error) { let j = {}; try { j = await error.context.json(); } catch { /* ok */ } const e = new Error(j.erro || error.message); e.dados = j; throw e; }
  return data;
}
// 21/12/2026: igual ao servidor (nexo-pagamentos, sincronizarEspacos): 'ativa' com pago_ate vale até 5 dias depois dele.
// Antes, um Pix vencido ainda com status 'ativa' contava como em dia: a porta não mostrava a tela de pagar e abria a empresa suspensa.
const mais5 = (d) => new Date(Date.parse(`${String(d).slice(0, 10)}T12:00:00Z`) + 5 * 864e5).toISOString().slice(0, 10);
const valeAssinatura = (a, h) => a.status === 'paga' || (a.status === 'ativa' && (a.forma !== 'pix' || !a.pago_ate || mais5(a.pago_ate) >= h)) || (a.status === 'teste' && a.teste_ate >= h) || (a.status === 'cancelada' && [a.teste_ate, a.pago_ate].filter(Boolean).sort().pop() >= h);
const valeEspaco = (e) => e.plano === 'ativo' || (e.plano === 'teste' && e.teste_ate >= hoje());

// ---------------------------------------------------------------- entrar ou criar conta
function telaConta(modo = 'entrar', aviso = '') {
  return new Promise((ok) => {
    const criar = modo === 'criar';
    const f = tela(`<h1>${criar ? 'Crie a sua conta' : 'Entre na sua conta'}</h1><p class="p-sub">${criar ? 'A mesma conta vale para o site e para todos os sistemas.' : 'Use o e-mail e a senha da sua conta Blue Rose.'}</p>
      ${aviso ? `<p class="p-aviso">${esc(aviso)}</p>` : ''}
      ${GOOGLE ? `<button type="button" class="p-google" data-google><svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>${criar ? 'Criar conta com o Google' : 'Entrar com o Google'}</button>
      <p class="p-google-nota">${criar ? `Ao continuar com o Google, você confirma ter 18 anos ou mais e aceita os <a href="${RAIZ}termos.html" target="_blank" rel="noopener">Termos de Serviço</a> e a <a href="${RAIZ}privacidade.html" target="_blank" rel="noopener">Política de Privacidade</a>.` : 'Sem senha: use a sua conta do Google.'}</p>
      <p class="p-ou"><span>ou com e-mail e senha</span></p>` : ''}
      <form novalidate><label>E-mail<input name="email" type="email" autocomplete="email" required></label><label>Senha<input name="senha" type="password" minlength="8" autocomplete="${criar ? 'new-password' : 'current-password'}" required>${criar ? '<small>Pelo menos 8 caracteres.</small>' : ''}</label>
      ${criar ? `<label class="p-aceite"><input type="checkbox" name="ok" required><span>Tenho 18 anos ou mais e aceito os <a href="${RAIZ}termos.html" target="_blank" rel="noopener">Termos de Serviço</a> e a <a href="${RAIZ}privacidade.html" target="_blank" rel="noopener">Política de Privacidade</a>.</span></label>` : ''}
      <p class="p-erro" role="alert"></p><button class="p-bt">${criar ? 'Criar conta' : 'Entrar'}</button></form>
      <p class="p-links">${criar ? '<a href="#" data-modo="entrar">Já tenho conta</a>' : '<a href="#" data-modo="criar">Criar conta</a><span>·</span><a href="#" data-esqueci>Esqueci a senha</a>'}<span>·</span><a href="${RAIZ}${V.pagina}">Voltar ao site</a></p>`);
    f.querySelector('[data-modo]').onclick = (e) => { e.preventDefault(); telaConta(e.target.dataset.modo).then(ok); };
    const form = f.querySelector('form'), erro = f.querySelector('.p-erro');
    f.querySelector('[data-google]')?.addEventListener('click', async (e) => {
      const bt = e.currentTarget; bt.disabled = true;
      try { localStorage.setItem('nexo-volta', location.href); } catch { /* ok */ }
      // volta por app/ (o mesmo endereço do login com Google do site); de lá o inicio.js devolve para esta porta
      const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: `${RAIZ}app/`, queryParams: { prompt: 'select_account' } } });
      if (error) { bt.disabled = false; erro.textContent = 'Não deu para abrir o Google agora. Tente de novo ou use e-mail e senha.'; }
    });
    f.querySelector('[data-esqueci]')?.addEventListener('click', async (e) => {
      e.preventDefault(); const email = form.email.value.trim(); if (!email) { erro.textContent = 'Escreva o seu e-mail acima e clique de novo.'; return; }
      try { localStorage.setItem('nexo-volta', location.href); } catch { /* ok */ }
      await sb.auth.resetPasswordForEmail(email, { redirectTo: `${RAIZ}app/` });
      erro.textContent = 'Se houver conta com este e-mail, o link para criar uma senha nova chega em alguns minutos (confira o spam).';
    });
    form.onsubmit = async (e) => {
      e.preventDefault(); if (!form.reportValidity()) return;
      const bt = form.querySelector('button'); bt.disabled = true; erro.textContent = '';
      const email = form.email.value.trim(), senha = form.senha.value;
      try { localStorage.setItem('nexo-volta', location.href); } catch { /* ok */ }
      const r = criar ? await sb.auth.signUp({ email, password: senha, options: { emailRedirectTo: `${RAIZ}app/` } }) : await sb.auth.signInWithPassword({ email, password: senha });
      bt.disabled = false;
      if (r.error) { erro.textContent = /Invalid login/i.test(r.error.message) ? 'E-mail ou senha incorretos.' : /registered/i.test(r.error.message) ? 'Já existe conta com este e-mail. Entre com a sua senha.' : /weak|pwned|leaked/i.test(r.error.message) ? 'Essa senha é fraca ou já vazou na internet. Escolha outra.' : r.error.message; return; }
      if (!r.data.session) { tela(`<h1>Confirme o seu e-mail</h1><p class="p-sub">Enviamos um link para <b>${esc(email)}</b>. Abra o link e você volta direto para cá.</p><p class="p-links"><a href="">Já confirmei</a></p>`); return; }
      ok(r.data.session);
    };
  });
}

// ---------------------------------------------------------------- teste grátis ou assinatura
// sistemas com dois planos (V.planos, ex.: Atria Básico e Pro): as 4 opções; ?plano=pro marca o Pro;
// upgrade (Básico → Pro) mostra só o Pro. A assinatura nova cancela a antiga do mesmo sistema (nexo-pagamentos).
const PEDIU_PRO = new URLSearchParams(location.search).get('plano') === 'pro';
function opcoesDePlano(upgrade) {
  if (V.opcoes) return V.opcoes; // Quíron: três planos mensais, sem anual
  if (!V.planos) return [['', 'Assinatura mensal', V.mensal, 'equipe sem limite, histórico e até 10 empresas'], ...(V.semAnual ? [] : [['-anual', 'Assinatura anual', anual(V.mensal), '12 meses com 20% a menos']])];
  const P = V.planos.pro, pro = [['-pro', 'Pro mensal', P.mensal, P.det], ['-pro-anual', 'Pro anual', P.anual, `${P.det}; 12 meses com 20% a menos`]];
  return upgrade ? pro : [['', 'Básico mensal', V.mensal, V.planos.basico], ['-anual', 'Básico anual', V.anual || anual(V.mensal), `${V.planos.basico}; 12 meses com 20% a menos`], ...pro];
}
// 21/12/2026: o Pix fica aqui mesmo (base/pagar.js): QR Code e copia e cola na porta, conferido a cada 5 s; quando entra,
// a porta recarrega e abre o sistema sozinha. Antes, com o acesso vencido, só havia o cartão (a cliente que paga por Pix ficava presa).
function telaPlano({ email, venceu, semTeste, motivo, upgrade, ver }) {
  return new Promise(() => {
    const opcoes = opcoesDePlano(upgrade), marcado = V.padrao ? opcoes.findIndex(([s]) => s === V.padrao) : upgrade || !PEDIU_PRO ? 0 : opcoes.findIndex(([s]) => s === '-pro');
    // sistemas sem teste grátis (V.semTeste, ex.: Peplo): paga na hora, no Pix ou no cartão
    if (V.semTeste) semTeste = true;
    const pagando = venceu || semTeste || upgrade; // sem o botão do teste: o Pix vira o botão principal
    const f = tela(`<h1>${upgrade ? `Mude para o ${esc(V.nome)} Pro` : venceu ? 'O acesso venceu' : `Comece a usar o ${esc(V.nome)}`}</h1>
      <p class="p-sub">${upgrade ? `Tudo o que você já tem, mais ${esc(V.planos.pro.det.replace(/^tudo do Básico \+ /, ''))}. A assinatura do Básico é encerrada quando o Pro começar, sem cobrança em dobro.` : venceu ? 'Seus dados estão guardados. Pague por Pix ou cartão e volte de onde parou, aqui mesmo.' : V.semTeste ? `Pague por Pix ou cartão e o ${esc(V.nome)} fica liberado assim que o pagamento for aprovado. Sem fidelidade: cancele quando quiser.` : V.testeSemCartao ? 'Teste 7 dias grátis com os dados da sua empresa, sem cadastrar cartão. No fim você escolhe um plano ou para de usar. Nada é cobrado sozinho.' : 'Teste 7 dias grátis com os dados da sua empresa. Cadastre o cartão no Mercado Pago: nada é cobrado nos 7 dias e, se não cancelar, a assinatura mensal começa no 8º dia. Cancele quando quiser em Minha conta.'}</p>
      ${motivo ? `<p class="p-aviso">${esc(motivo)}</p>` : ''}
      ${pagando ? '' : `<button class="p-bt" data-teste>Começar os 7 dias grátis</button>${V.testeSemCartao ? `<p class="p-google-nota">Ao começar, você confirma ter 18 anos ou mais e aceita os <a href="${RAIZ}termos.html" target="_blank" rel="noopener">Termos de Serviço</a>.</p>` : ''}<p class="p-ou">o teste é no plano mensal escolhido · ou assine agora</p>`}
      <form novalidate><fieldset class="p-planos"><legend>Plano</legend>${opcoes.map(([suf, nome, valor, det], i) => `<label><input type="radio" name="plano" value="${suf}" ${i === Math.max(0, marcado) ? 'checked' : ''}><span><b>${nome}</b><em>${reais(valor)}${suf.includes('anual') ? '/ano' : '/mês'}</em><small>${det}</small></span></label>`).join('')}</fieldset>
      <div class="p-pix"><button type="button" class="p-bt ${pagando ? '' : 'p-bt-2'}" data-pix>Pagar com Pix</button><small>Libera na hora, sem sair daqui. Sem cobrança automática: no fim do período você paga um novo Pix.</small><div data-pix-area></div></div>
      <p class="p-ou">ou no cartão, com renovação automática</p>
      <label>E-mail da sua conta do Mercado Pago<input name="mp" type="email" value="${esc(email)}" required><small>A assinatura fica nessa conta do Mercado Pago, no cartão. Sem fidelidade: cancele quando quiser.</small></label>
      <label class="p-aceite"><input type="checkbox" name="ok" required><span>Tenho 18 anos ou mais e aceito os <a href="${RAIZ}termos.html" target="_blank" rel="noopener">Termos de Serviço</a> e a cobrança automática do plano escolhido${pagando || V.testeSemCartao ? '' : ' (no teste grátis, só a partir do 8º dia, se eu não cancelar)'}.</span></label>
      <p class="p-erro" role="alert"></p><button class="p-bt p-bt-2">Pagar com cartão</button></form>
      ${ver ? '<p class="p-links"><a href="#" data-ver>Só ver e baixar os meus dados</a></p>' : ''}
      <p class="p-links">${upgrade ? `<a href="${RAIZ}demos/sistemas/${V.pasta}/${V.entrada}?conta=${V.id}">Voltar ao app</a><span>·</span>` : ''}<a href="${RAIZ}demos/sistemas/${V.pasta}/">Ver a demonstração</a><span>·</span><a href="${RAIZ}conta.html">Minha conta</a><span>·</span><a href="#" data-sair>Sair</a></p>`);
    f.querySelector('[data-sair]').onclick = async (e) => { e.preventDefault(); await sb.auth.signOut(); location.reload(); };
    f.querySelector('[data-ver]')?.addEventListener('click', (e) => { e.preventDefault(); abrirProprio(ver); }); // vencido: o sistema abre com a gravação parada
    const form = f.querySelector('form'), erro = f.querySelector('.p-erro'), volta = location.origin + location.pathname;
    // Pix: o mesmo plano marcado acima; trocar o plano com o QR Code aberto fecha o QR Code (o valor mudou)
    let pixAtual = null;
    const bp = f.querySelector('[data-pix]'), areaPix = f.querySelector('[data-pix-area]');
    const fechaPix = () => { if (pixAtual) { pixAtual.parar(); pixAtual = null; areaPix.innerHTML = ''; bp.disabled = false; } };
    form.querySelectorAll('input[name=plano]').forEach((r) => r.addEventListener('change', fechaPix));
    bp.addEventListener('click', () => {
      if (!window.BRPagar) { erro.textContent = 'Não deu para abrir o Pix agora. Atualize a página.'; return; }
      fechaPix(); bp.disabled = true; erro.textContent = '';
      pixAtual = window.BRPagar.pix(areaPix, {
        chamar: pagamentos, produto: `a-sis-${V.id}${form.plano.value}`,
        aoPagar: () => { bp.textContent = `Abrindo o ${V.nome}…`; setTimeout(() => location.reload(), 1500); }
      });
      areaPix.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setTimeout(() => { bp.disabled = false; }, 4000); // pode pedir de novo; o servidor devolve o mesmo QR Code enquanto ele vale
    });
    const cartao = (op) => (window.BRPagar ? window.BRPagar.cartao({ chamar: pagamentos, volta, ...op }) : pagamentos({ acao: 'iniciar', produto: op.produto, teste: op.teste, email_mp: op.emailMp }).then((j) => { location.href = j.link; }));
    f.querySelector('[data-teste]')?.addEventListener('click', async (e) => {
      if (V.testeSemCartao) { // 24/12/2026: Anshar, teste sem cartão, direto no banco
        const bt = e.currentTarget; bt.disabled = true; bt.textContent = 'Preparando o seu teste…'; erro.textContent = '';
        const { error } = await sb.rpc(V.testeSemCartao, { p_produto: `a-sis-${V.id}${form.plano.value.replace(/-anual$/, '')}` }).then((r) => r, (x) => ({ error: x }));
        if (!error) { location.reload(); return; }
        bt.disabled = false; bt.textContent = 'Começar os 7 dias grátis';
        erro.textContent = error.code === 'P0001' || error.code === '28000' ? error.message : 'Não deu para começar o teste agora. Tente de novo em alguns minutos.';
        erro.scrollIntoView({ block: 'center' });
        if (error.hint === 'sem_teste') bt.remove();
        return;
      }
      if (!form.reportValidity()) return;   // o teste também pede o e-mail do Mercado Pago e o aceite; é sempre no plano mensal (o anual escolhido vira o mensal do mesmo plano)
      const bt = e.currentTarget; bt.disabled = true; bt.textContent = 'Abrindo o Mercado Pago…'; erro.textContent = '';
      try { await cartao({ produto: `a-sis-${V.id}${form.plano.value.replace(/-anual$/, '')}`, teste: true, emailMp: form.mp.value.trim() }); }
      catch (x) { bt.disabled = false; bt.textContent = 'Começar os 7 dias grátis'; if (x.dados?.sem_teste) { bt.remove(); f.querySelector('.p-ou')?.remove(); erro.textContent = `${x.message} Escolha um plano abaixo.`; } else erro.textContent = x.message; }
    });
    form.onsubmit = async (e) => {
      e.preventDefault(); if (!form.reportValidity()) return;
      const bt = form.querySelector('button.p-bt-2:not([data-pix])'); bt.disabled = true; bt.textContent = 'Abrindo o Mercado Pago…'; erro.textContent = '';
      try { await cartao({ produto: `a-sis-${V.id}${form.plano.value}`, emailMp: form.mp.value.trim() }); }
      catch (x) { bt.disabled = false; bt.textContent = 'Pagar com cartão'; erro.textContent = x.message; }
    };
  });
}

// sistemas com tabelas próprias (V.proprioBanco): guarda a empresa e abre o app
function abrirProprio(esp, dono = true) {
  sessionStorage.setItem('veltria-conta', JSON.stringify({ app: V.id, espaco: esp.id, empresa: esp.nome, plano: esp.plano, ate: esp.teste_ate, nivel: esp.nivel, dono, chave: V.chave }));
  location.replace(`${RAIZ}demos/sistemas/${V.pasta}/${V.entrada}?conta=${V.id}`);
}

// ---------------------------------------------------------------- empresa
function telaEmpresa(token) {
  return new Promise((ok) => {
    const f = tela(`<h1>Qual é o nome da sua empresa?</h1><p class="p-sub">Ele aparece no sistema e nos documentos. ${esc(V.equipe || 'Depois você convida a sua equipe pelo menu Conta.')}</p>
      <form novalidate><label>Nome da empresa<input name="nome" required maxlength="120"></label>${token ? '' : '<label>Token de dono<input name="token" required autocomplete="off" spellcheck="false"><small>Enviamos para o seu e-mail quando o teste ou a assinatura começou. Ele também aparece em Minha conta.</small></label>'}
      <p class="p-erro" role="alert"></p><button class="p-bt">Abrir o sistema</button></form>`);
    const form = f.querySelector('form'), erro = f.querySelector('.p-erro');
    form.onsubmit = async (e) => {
      e.preventDefault(); if (!form.reportValidity()) return;
      const bt = form.querySelector('button'); bt.disabled = true;
      const { data, error } = await sb.rpc('nexo_criar_espaco', { p_app: V.id, p_nome: form.nome.value.trim(), p_token: token || form.token.value.trim() });
      bt.disabled = false;
      if (error) { erro.textContent = /TOKEN/.test(error.message) ? 'Token de dono incorreto. Confira no e-mail ou em Minha conta.' : /limite/.test(error.message) ? 'Você chegou ao limite de empresas do seu plano (o Pro libera até 10).' : /cartão/.test(error.message) ? 'O teste ou a assinatura ainda não está liberado. Atualize a página.' : error.message; return; }
      ok(data);
    };
  });
}

// ---------------------------------------------------------------- em manutenção (Veltria Gestão, desde 23/10/2026)
// Novos testes e assinaturas ficam fechados; a equipe libera o acesso de quem pedir. Quem já tem empresa liberada entra.
const MANUTENCAO = V.categoria === 'gestao';
function telaManutencao(podeEntrar) {
  const wa = window.BR_WA ? `https://wa.me/${window.BR_WA}?text=${encodeURIComponent(`Olá! Quero liberar o acesso ao ${V.nome}.`)}` : `${RAIZ}#contato`;
  return new Promise((ok) => {
    const f = tela(`<h1>${esc(V.nome)} em manutenção</h1><p class="p-sub">No momento, a ${esc(V.nomeCategoria)} está em manutenção e novos acessos são liberados pela nossa equipe. Fale com a gente que liberamos o seu.</p>
      <a class="p-bt" style="display:grid;place-items:center;text-decoration:none" href="${wa}" target="_blank" rel="noopener">Falar com a equipe no WhatsApp</a>
      ${podeEntrar ? '<p class="p-ou">Já tem o acesso liberado?</p><button type="button" class="p-bt p-bt-2" data-entrar>Entrar</button>' : ''}
      <p class="p-links"><a href="${RAIZ}demos/sistemas/${V.pasta}/${V.entrada}">Ver a demonstração</a><span>·</span><a href="${RAIZ}${V.pagina}">Voltar ao site</a></p>`);
    const b = f.querySelector('[data-entrar]'); if (b) b.onclick = () => ok();
  });
}

// ---------------------------------------------------------------- fora da venda (Completo e Avançado, desde 07/11/2026)
// Só o Essencial é vendido. Quem já tem empresa liberada (cortesia, revisão, assinatura antiga) continua entrando.
// 07/11/2026: CRM, Oficina e Farmácia saíram da venda em todas as versões; 10/11/2026: Jurídico também
const SAIU = ['crm', 'oficina', 'farmacia', 'juridico'].includes(V.categoria);
const FORA = !MANUTENCAO && (SAIU || V.versao === 'completo' || V.versao === 'avancado');
const ESS = (window.VELTRIA_VERSOES || {})[V.categoria + 'essencial']; // 18/11/2026: o Agenda Essencial virou o Jano (marca própria)
function telaFora(podeEntrar) {
  return new Promise((ok) => {
    const f = tela(`<h1>${esc(V.nome)} saiu da venda</h1><p class="p-sub">${SAIU ? `O ${esc(V.nomeCategoria)} não está mais à venda. Quem já tem acesso continua entrando normalmente.` : `Agora a ${esc(V.nomeCategoria)} é vendida só ${ESS && ESS.marcaPropria ? `como ${esc(ESS.nome)}` : 'na versão Essencial'}, o app de celular. Quem já tem acesso a esta versão continua entrando normalmente.`}</p>
      <a class="p-bt" style="display:grid;place-items:center;text-decoration:none" href="${SAIU ? `${RAIZ}sistemas.html` : `${RAIZ}app/${V.categoria}essencial/`}">${SAIU ? 'Ver os sistemas à venda' : `Conhecer o ${esc(ESS && ESS.marcaPropria ? ESS.nome : V.nomeCategoria + ' Essencial')}`}</a>
      ${podeEntrar ? '<p class="p-ou">Já tem acesso a esta versão?</p><button type="button" class="p-bt p-bt-2" data-entrar>Entrar</button>' : ''}
      <p class="p-links"><a href="${RAIZ}${V.pagina}">Voltar ao site</a></p>`);
    const b = f.querySelector('[data-entrar]'); if (b) b.onclick = () => ok();
  });
}

// ---------------------------------------------------------------- caminho
async function entrar() {
  carregando('Abrindo…');
  let { data: { session } } = await sb.auth.getSession();
  if (!session && MANUTENCAO) await telaManutencao(true);
  if (!session && FORA) await telaFora(true);
  if (!session) session = await telaConta(new URLSearchParams(location.search).has('criar') ? 'criar' : 'entrar');
  carregando('Conferindo o seu acesso…');
  await sb.rpc('nexo_aceitar_convites').then(() => {}, () => {});
  let { data: espacos } = await sb.from('nexo_espacos').select('id,nome,plano,teste_ate,dono,nivel').eq('app', V.id).order('criado');
  espacos = espacos || [];
  if (PEDIU_PRO && V.planos && espacos.some(valeEspaco) && !espacos.some((e) => valeEspaco(e) && e.nivel === 'pro')) {
    const r = await pagamentos({ acao: 'status' }).catch(() => ({ assinaturas: [] })), h = hoje();
    const temPro = (r.assinaturas || []).some((a) => a.app === V.id && /-pro(-anual)?$/.test(a.produto || '') && valeAssinatura(a, h));
    if (!temPro) return telaPlano({ email: session.user.email, upgrade: true, motivo: (r.assinaturas || []).some((a) => a.app === V.id && /-pro/.test(a.produto || '') && a.status === 'pendente') ? 'Estamos esperando a confirmação do Mercado Pago. Se você já pagou, atualize a página em alguns minutos.' : '' });
  }
  const meus = espacos.filter((e) => e.dono === session.user.id);
  let esp = espacos.find((e) => e.id === localStorage.getItem(`nexo-espaco-${V.id}`) && valeEspaco(e)) || espacos.find(valeEspaco);
  if (!esp && MANUTENCAO) { await telaManutencao(false); return; }
  if (!esp) {
    // sem empresa liberada: confere teste e assinatura do próprio login
    const r = await pagamentos({ acao: 'status' }).catch(() => ({ assinaturas: [], tokens: {} }));
    const daqui = (r.assinaturas || []).filter((a) => a.app === V.id), h = hoje();
    // fora da venda: só segue quem já tem acesso liberado a esta versão (cortesia ou assinatura antiga)
    if (FORA && !daqui.some((a) => valeAssinatura(a, h))) { await telaFora(false); return; }
    if (!daqui.some((a) => valeAssinatura(a, h))) {
      if (espacos.length && !meus.length) { tela(`<h1>O acesso da empresa venceu</h1><p class="p-sub">A assinatura de ${esc(espacos[0].nome)} não está em dia. Peça ao dono da empresa para renovar em Minha conta.</p><p class="p-links"><a href="#" data-sair>Sair</a></p>`); $('[data-sair]').onclick = async (e) => { e.preventDefault(); await sb.auth.signOut(); location.reload(); }; return; }
      const pend = daqui.find((a) => a.status === 'pendente');
      return telaPlano({ email: session.user.email, venceu: (daqui.length > 0 || meus.length > 0) && !pend, ver: V.testeSemCartao ? meus[0] : null, semTeste: meus.length > 0 || daqui.some((a) => a.tipo === 'teste'), motivo: pend?.motivo || (pend ? 'Estamos esperando a confirmação do Mercado Pago. Se você já pagou, atualize a página em alguns minutos.' : '') });
    }
    // a assinatura voltou e o servidor já liberou as empresas: recarrega uma vez
    if (meus.length) { if (!sessionStorage.getItem('veltria-recarregou')) { sessionStorage.setItem('veltria-recarregou', '1'); location.reload(); return; } esp = meus[0]; }
    if (!esp) {
      const id = await telaEmpresa(r.tokens?.[V.id]?.token || '');
      ({ data: esp } = await sb.from('nexo_espacos').select('id,nome,plano,teste_ate,dono,nivel').eq('id', id).single());
    }
  }
  sessionStorage.removeItem('veltria-recarregou');
  try { localStorage.setItem(`nexo-espaco-${V.id}`, esp.id); } catch { /* ok */ }
  // Quíron guarda os dados em tabelas próprias (quiron_*), com RLS por espaço: não usa nexo_registros
  if (V.proprioBanco) { abrirProprio(esp, esp.dono === session.user.id); return; }
  carregando('Trazendo os dados da empresa…');
  const { data: reg, error: erroReg } = await sb.from('nexo_registros').select('dados,atualizado').eq('espaco', esp.id).eq('colecao', '_estado').eq('id', 'estado').maybeSingle();
  // 22/11/2026: se a leitura falhou, não dá para saber se a empresa é nova; abrir como nova apagaria a cópia deste aparelho
  // e a tela começaria em branco por cima dos dados da nuvem. Para aqui e pede para tentar de novo.
  if (erroReg) throw new Error('Não consegui trazer os dados da empresa agora. Nada foi apagado. Confira a internet e tente de novo.');
  const ns = `conta:${esp.id}:${V.chave}`, nsBase = `${ns}:base`;
  // alterações deste aparelho que não chegaram a subir (sem internet, aba fechada no meio): junta com a nuvem, item por item
  const local = localStorage.getItem(ns), base = localStorage.getItem(nsBase);
  let pendente = false;
  if (reg?.dados) {
    let dados = reg.dados;
    if (local && base && local !== base) { dados = window.veltriaMesclar(JSON.parse(base), JSON.parse(local), reg.dados); pendente = true; }
    localStorage.setItem(ns, JSON.stringify(dados)); localStorage.setItem(nsBase, JSON.stringify(reg.dados));
  } else { localStorage.removeItem(ns); localStorage.removeItem(nsBase); }
  sessionStorage.setItem('veltria-conta', JSON.stringify({ app: V.id, espaco: esp.id, empresa: esp.nome, plano: esp.plano, ate: esp.teste_ate, nivel: esp.nivel, dono: esp.dono === session.user.id, chave: V.chave, atualizado: reg?.atualizado || null, novo: !reg, pendente }));
  location.replace(`${RAIZ}demos/sistemas/${V.pasta}/${V.entrada}?conta=${V.id}`);
}
entrar().catch((e) => tela(`<h1>Não foi possível abrir</h1><p class="p-sub">${esc(e.message || e)}</p><p class="p-links"><a href="">Tentar de novo</a></p>`));
