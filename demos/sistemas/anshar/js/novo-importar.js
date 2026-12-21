// Anshar · tela "Importar planilha": clientes e aparelhos de uma vez, de um CSV ou XLSX.
// A leitura do arquivo e a adivinhação das colunas ficam em importar-ler.js; a gravação é do banco (banco/18-importar.sql).
import { esc, ico, plural, baixarCSV, toast } from './util.js';
import { S, pode, carregar } from './dados.js';
import { desenhar } from './app.js';
import { ramo } from './perfil.js';
import { extrasDe } from './perfil-regras.js';
import { lerArquivo, camposCom, adivinhar, pareceCab, montar, resumoLinha, modelo, agruparMotivos, possiveisRepetidos } from './importar-ler.js';

if (typeof document !== 'undefined' && !document.querySelector('link[href$="novo-importar.css"]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'novo-importar.css'; document.head.append(l); }

const LIMITE_ARQ = 8 * 1024 * 1024, MAX_LINHAS = 20000, LOTE = 1000;
const P = { nome: '', tab: null, temCab: true, mapa: {}, lendo: false, erro: '', indo: '', fim: null };
const zera = () => Object.assign(P, { nome: '', tab: null, temCab: true, mapa: {}, lendo: false, erro: '', indo: '', fim: null });
const campos = () => camposCom(extrasDe(ramo()));
const podeImp = () => pode('vendas') || pode('servicos') || pode('financeiro'); // igual ao 'cadastra' do banco: técnico não cadastra
const letra = (i) => { let s = ''; i++; while (i) { s = String.fromCharCode(65 + ((i - 1) % 26)) + s; i = Math.floor((i - 1) / 26); } return s; };
const dados = () => (P.temCab ? P.tab.slice(1) : P.tab);
const cabecalho = () => (P.temCab ? P.tab[0] : []);
const prontas = () => montar(dados(), P.mapa, campos(), P.temCab ? 2 : 1);
const cab = (dir = '') => `<header class="cab"><div><h1>Importar planilha</h1><p>Clientes e aparelhos de uma vez, da planilha do sistema antigo ou de uma que você montou.</p></div>${dir ? `<div class="cab-dir">${dir}</div>` : ''}</header>`;

async function abrir(f) {
  if (f.size > LIMITE_ARQ) { toast('Arquivo grande demais (mais de 8 MB). Divida a planilha em partes.', 'erro'); return; }
  Object.assign(P, { nome: f.name, tab: null, erro: '', fim: null, lendo: true }); desenhar(true);
  try {
    const r = await lerArquivo(f.name, await f.arrayBuffer());
    if (!r.linhas.length) throw new Error('A planilha está vazia.');
    if (r.linhas.length > MAX_LINHAS + 1) throw new Error(`A planilha tem ${r.linhas.length} linhas. Mande até ${MAX_LINHAS} por vez.`);
    P.tab = r.linhas; P.temCab = pareceCab(r.linhas[0], campos()) || r.linhas.length === 1; P.mapa = P.temCab ? adivinhar(r.linhas[0], campos()) : {};
  } catch (e) { P.erro = e.message || String(e); }
  P.lendo = false; desenhar(true);
}

const passo1 = () => `<section class="bloco-p imp-bloco"><h2>Escolha o arquivo</h2>
  <p>Planilha do Excel (.xlsx) ou CSV. Uma linha para cada aparelho: o mesmo cliente pode aparecer em várias linhas. Cliente sem aparelho também entra.</p>
  <div class="imp-bts"><label class="bt bt-pri">${ico('chegou')}${P.lendo ? 'Lendo o arquivo…' : 'Escolher arquivo'}<input type="file" accept=".csv,.xlsx,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" data-arq class="so-leitor" ${P.lendo ? 'disabled' : ''}></label><button class="bt" data-a="impModelo">${ico('baixar')}Baixar o modelo</button></div>
  ${P.erro ? `<p class="deve" role="alert">${esc(P.erro)}</p>` : ''}${ramo() === 'refrigeracao' ? '<p><a href="#/rf-avulso?ver=historico">Tem o histórico de manutenção (data, aparelho e serviço)? Importe o histórico</a> para a ficha do aparelho não começar vazia.</p>' : ''}
  <p class="dica">Arquivo .xls antigo, ou de outro programa: abra no Excel e use Arquivo, Salvar como, CSV. O modelo já vem com as colunas ${ramo() && extrasDe(ramo()).length ? 'do seu ramo' : 'certas'}.</p></section>`;

function passo2() {
  const cs = campos(), h = cabecalho(), d = dados(), nc = Math.max(...P.tab.slice(0, 50).map((l) => l.length));
  const usados = new Set(Object.values(P.mapa)), temQuem = ['nome', 'telefone', 'documento'].some((k) => usados.has(k));
  const ex = (i) => d.map((l) => l[i]).filter(Boolean).slice(0, 2).map((v) => esc(String(v).length > 40 ? String(v).slice(0, 38) + '…' : String(v))).join(', ');
  const opc = (i) => `<option value="">Não importar</option><optgroup label="Cliente">${cs.filter(([k]) => !k.includes('_')).map(([k, n]) => `<option value="${k}" ${P.mapa[i] === k ? 'selected' : ''}>${esc(n)}</option>`).join('')}</optgroup><optgroup label="Aparelho">${cs.filter(([k]) => k.includes('_')).map(([k, n]) => `<option value="${k}" ${P.mapa[i] === k ? 'selected' : ''}>${esc(n)}</option>`).join('')}</optgroup>`;
  const l = prontas(), rs = l.map(resumoLinha), vaz = rs.filter((r) => r.vazia).length, semNome = temQuem ? 0 : rs.filter((r) => !r.vazia).length;
  const vale = l.length - vaz, ok = temQuem && vale > 0;
  const nomeDe = (o) => o.nome || o.telefone || o.documento || '';
  return `<section class="bloco-p imp-bloco"><h2>Ligue cada coluna ao campo <button class="link" data-a="impTroca">Trocar arquivo</button></h2>
    <p><b>${esc(P.nome)}</b>: ${plural(d.length, 'linha', 'linhas')}. Já liguei as colunas pelo título; confira e mude o que estiver errado.</p>
    <label class="caixinha"><input type="checkbox" data-cab ${P.temCab ? 'checked' : ''}><span>A primeira linha tem o título das colunas</span></label>
    <div class="rola"><table class="tab imp-cols"><thead><tr><th>Coluna</th><th>Exemplo</th><th>Vai para</th></tr></thead><tbody>
    ${Array.from({ length: nc }, (_, i) => `<tr><td data-l="Coluna"><b>${esc(h[i] || `Coluna ${letra(i)}`)}</b></td><td data-l="Exemplo" class="imp-ex">${ex(i) || '<span class="nada">vazia</span>'}</td><td data-l="Vai para"><label class="so-leitor" for="imp-c${i}">Campo da coluna ${esc(h[i] || letra(i))}</label><select id="imp-c${i}" data-col="${i}">${opc(i)}</select></td></tr>`).join('')}
    </tbody></table></div>
    ${temQuem ? '' : '<p class="deve">Ligue pelo menos uma coluna ao nome do cliente, ao telefone ou ao CPF/CNPJ.</p>'}</section>
  <section class="bloco-p imp-bloco"><h2>Como vai entrar</h2>
    ${temQuem ? `<div class="rola"><table class="tab"><thead><tr><th>Linha</th><th>Cliente</th><th>Telefone</th><th>Aparelho</th></tr></thead><tbody>${l.slice(0, 5).map((o) => `<tr><td data-l="Linha">${o.linha}</td><td data-l="Cliente">${esc(nomeDe(o)) || '<span class="deve">sem nome</span>'}</td><td data-l="Telefone" class="imp-fone">${esc(o.telefone || '')}</td><td data-l="Aparelho">${o.aparelho ? esc([o.aparelho.descricao, o.aparelho.marca, o.aparelho.modelo].filter(Boolean).join(', ') || 'Aparelho') + (o.aparelho.extra ? `<small>${esc(Object.values(o.aparelho.extra).join(', '))}</small>` : '') : '<span class="nada">só o cliente</span>'}</td></tr>`).join('')}</tbody></table></div>` : ''}
    <ul class="imp-conta"><li>${plural(rs.filter((r) => r.aparelho).length, 'linha com aparelho', 'linhas com aparelho')}</li>${vaz ? `<li>${plural(vaz, 'linha vazia fica', 'linhas vazias ficam')} de fora</li>` : ''}${semNome ? `<li class="deve">${plural(semNome, 'linha sem cliente', 'linhas sem cliente')}</li>` : ''}</ul>
    <p class="dica">Cliente com o mesmo telefone ou CPF/CNPJ de um que já está cadastrado não entra de novo: o aparelho vai para ele. Linha sem telefone e sem documento junta pelo nome.</p>
    <div class="imp-bts"><button class="bt bt-pri" data-a="impVai" ${ok && !P.indo ? '' : 'disabled'}>${P.indo ? esc(P.indo) : `Importar ${plural(vale, 'linha', 'linhas')}`}</button></div></section>`;
}

function relatorio() {
  const r = P.fim, m = r.motivos, g = agruparMotivos(m), rep = r.repetidos || [], entrou = r.clientes + r.aparelhos;
  return `<section class="bloco-p imp-bloco" role="status"><h2>Pronto: confira o que entrou</h2>
    <p class="imp-res"><b>Importados ${entrou}</b> (${plural(r.clientes, 'cliente novo', 'clientes novos')} e ${plural(r.aparelhos, 'aparelho', 'aparelhos')}), <b class="${r.pulados ? 'deve' : ''}">ignorados ${r.pulados}</b>, <b class="${rep.length ? 'deve' : ''}">possíveis repetidos ${rep.length}</b>.</p>
    <ul class="imp-conta grande"><li><b>${r.clientes}</b> ${r.clientes === 1 ? 'cliente novo' : 'clientes novos'}</li><li><b>${r.aparelhos}</b> ${r.aparelhos === 1 ? 'aparelho' : 'aparelhos'}</li>${r.ja_existiam ? `<li><b>${r.ja_existiam}</b> ${r.ja_existiam === 1 ? 'linha era de cliente que já estava cadastrado' : 'linhas eram de clientes que já estavam cadastrados'}</li>` : ''}<li><b>${r.pulados}</b> ${r.pulados === 1 ? 'linha ignorada' : 'linhas ignoradas'}</li><li><b>${rep.length}</b> ${rep.length === 1 ? 'possível repetido' : 'possíveis repetidos'}</li></ul>
    ${g.length ? `<h3>Por que não entraram</h3><ul class="imp-motivos">${g.map((x) => `<li><b>${x.n}</b> ${esc(x.motivo)} <small>linha${x.n === 1 ? '' : 's'} ${x.linhas.join(', ')}${x.n > x.linhas.length ? ', …' : ''}</small></li>`).join('')}</ul>
    <h3>O que não entrou</h3><div class="rola"><table class="tab"><thead><tr><th>Linha</th><th>Por quê</th></tr></thead><tbody>${m.slice(0, 50).map((x) => `<tr><td data-l="Linha">${x.linha}</td><td data-l="Por quê">${esc(x.motivo)}</td></tr>`).join('')}</tbody></table></div>${m.length > 50 || r.pulados > m.length ? `<p class="dica">Mostrando ${Math.min(50, m.length)} de ${r.pulados}. Baixe a lista para ver todas.</p>` : ''}` : ''}
    ${rep.length ? `<h3>Possíveis repetidos <small>entraram, mas parecem com algo que já estava cadastrado</small></h3><div class="rola"><table class="tab"><thead><tr><th>O que entrou</th><th>Parece com</th><th>Por quê</th></tr></thead><tbody>${rep.slice(0, 50).map((x) => `<tr><td data-l="O que entrou">${x.tipo === 'cliente' ? `<a href="#/cliente/${esc(x.id)}">${esc(x.nome)}</a>` : `${esc(x.nome)}<small>${esc(x.cliente)}</small>`}</td><td data-l="Parece com">${x.tipo === 'cliente' ? `<a href="#/cliente/${esc(x.comId)}">${esc(x.com)}</a>` : `<a href="#/cliente/${esc(x.clienteId)}">${esc(x.com)}</a>`}</td><td data-l="Por quê">${esc(x.porque)}</td></tr>`).join('')}</tbody></table></div><p class="dica">Se for o mesmo cliente, use “Juntar dois cadastros” na ficha dele. Aparelho repetido: apague o que sobrou na ficha do cliente.</p>` : ''}
    <div class="imp-bts"><a class="bt bt-pri" href="#/clientes">Ver os clientes</a>${m.length || rep.length ? `<button class="bt" data-a="impPuladas">${ico('baixar')}Baixar o relatório</button>` : ''}<button class="bt" data-a="impTroca">Importar outra planilha</button></div></section>`;
}

const tela = {
  render() {
    if (!podeImp()) return `${cab()}<p class="vazio">A sua conta não cadastra clientes. Quem libera é o administrador.</p>`;
    if (!S.ctx.grava) return `${cab()}<p class="vazio">Gravação parada: confira a mensalidade e o número de pessoas do plano. Ver e exportar continuam liberados.</p>`;
    return cab(P.tab || P.fim ? '' : '<a class="bt" href="#/clientes">Voltar aos clientes</a>') + (P.fim ? relatorio() : P.tab ? passo2() : passo1());
  },
  muda(t) {
    if (t.matches('[data-arq]') && t.files?.[0]) { const f = t.files[0]; t.value = ''; abrir(f); }
    else if (t.matches('[data-cab]')) { P.temCab = t.checked; P.mapa = P.temCab ? adivinhar(P.tab[0], campos()) : {}; desenhar(true); }
    else if (t.matches('[data-col]')) {
      const i = t.dataset.col, k = t.value;
      if (k && k !== 'endereco') for (const [c, v] of Object.entries(P.mapa)) if (v === k && c !== i) delete P.mapa[c]; // um campo, uma coluna (endereço pode juntar rua e número)
      if (k) P.mapa[i] = k; else delete P.mapa[i]; desenhar(true);
    }
  },
  acoes: {
    impModelo() { baixarCSV(`modelo-clientes-e-aparelhos${ramo() ? '-' + ramo() : ''}.csv`, modelo(extrasDe(ramo()), ramo())); },
    impTroca() { zera(); desenhar(true); },
    impPuladas() { baixarCSV('relatorio-da-importacao.csv', [...P.fim.motivos.map((x) => ({ situacao: 'ignorado', linha: x.linha, nome: '', motivo: x.motivo })), ...(P.fim.repetidos || []).map((x) => ({ situacao: 'possível repetido', linha: '', nome: x.tipo === 'cliente' ? x.nome : `${x.nome} (${x.cliente})`, motivo: `${x.porque}: ${x.com}` }))]); },
    async impVai() {
      const l = prontas().filter((o) => !resumoLinha(o).vazia); if (!l.length) return;
      const tot = { clientes: 0, ja_existiam: 0, aparelhos: 0, pulados: 0, motivos: [], repetidos: [] }, antes = { clientes: new Set((S.D.clientes || []).map((c) => c.id)), equipamentos: new Set((S.D.equipamentos || []).map((e) => e.id)) };
      try {
        for (let i = 0; i < l.length; i += LOTE) {
          P.indo = l.length > LOTE ? `Importando ${Math.min(i + LOTE, l.length)} de ${l.length}…` : 'Importando…'; desenhar(true);
          const r = await S.api.rpc('importar_planilha', { p_espaco: S.espaco, p_linhas: l.slice(i, i + LOTE) });
          for (const k of ['clientes', 'ja_existiam', 'aparelhos', 'pulados']) tot[k] += Number(r?.[k] || 0); tot.motivos.push(...(r?.motivos || []));
        }
      } catch (e) { P.indo = ''; if (tot.clientes || tot.aparelhos) { P.fim = tot; toast(`Parou no meio: ${e.message}`, 'erro'); } else { desenhar(true); throw e; } }
      P.indo = ''; P.fim = tot; await carregar('clientes', 'equipamentos'); try { tot.repetidos = possiveisRepetidos(antes, S.D.clientes || [], S.D.equipamentos || []); } catch { tot.repetidos = []; } desenhar(true);
      toast(`${plural(tot.clientes, 'cliente novo', 'clientes novos')} e ${plural(tot.aparelhos, 'aparelho', 'aparelhos')}`);
    },
  },
};

export const rotas = { importar: ['Importar planilha', 'chegou', tela] };
export const menu = [['importar', 'Importar planilha', 'chegou']]; // Administração; Clientes tem o atalho no botão "Mais"
