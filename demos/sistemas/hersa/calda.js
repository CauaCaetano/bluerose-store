// Hersa · calda por tanque (F18): quantas cargas, quanto de cada produto em cada carga, quanta água, sobra prevista.
// Sem DOM: roda no navegador e no Node (testes). A DOSE vem sempre da receita/bula digitada pelo agrônomo:
// o catálogo do Agrofit (dados abertos do MAPA) não tem dose, então este arquivo nunca inventa nenhuma.
//
// API
//   itensDaReceita(r)                 itens [{ produtoId, dose, unidade, ordem }] da receita; a receita antiga de
//                                     um produto (produtoId + dose) vira itens[0].
//   calcularCalda({ areaHa, taxaLha, tanqueL, itens, produtos })
//                                     -> { ok, erros[], avisos[], caldaL, nCargas, cargasCheias, ultimaL, haPorCarga,
//                                          haUltima, cargas[], itens[] (com total), aguaTotalL, sobraSeEncherL }
//   conferirMistura(conta, lidos)     dupla checagem do auxiliar: produto e quantidade lidos contra a receita.
//   ordemSugerida(formulacao)         posição padrão de entrada no tanque pela formulação (quando a receita não diz).
//   UNIDADES                          unidades de dose aceitas.

export const UNIDADES = { 'L/ha': { base: 'L', k: 1, liquido: true }, 'mL/ha': { base: 'L', k: 0.001, liquido: true },
  'kg/ha': { base: 'kg', k: 1, liquido: false }, 'g/ha': { base: 'kg', k: 0.001, liquido: false } };

// arredonda sem o lixo do ponto flutuante (0,1 + 0,2): 3 casas para litro/quilo, 4 para hectare
const r = (x, d = 3) => { const k = 10 ** d; return Math.round((x + Number.EPSILON) * k) / k; };
const ehNum = (x) => x !== null && x !== '' && x !== undefined && isFinite(+x);

// ordem de entrada no tanque mais usada no campo (vale a da bula/receita quando houver):
// água até a metade → pós/grânulos (WG, WP, DF) → suspensões (SC, SE, CS) → emulsões e óleos (EC, EW, OD, ME) →
// soluções (SL, SG) → adjuvantes e óleo mineral → completar a água.
const GRUPOS = [
  [/\b(WG|WDG|WP|DF|DG|SP|GD|PM)\b|granulad|p[óo] molh|dispers[íi]vel/i, 1],
  [/\b(SC|SE|CS|FS|ZC)\b|suspens/i, 2],
  [/\b(EC|EW|OD|ME|CE|EO|DC|OL)\b|emuls|dispers[ãa]o em [óo]leo|microemuls|concentrado emulsion/i, 3],
  [/\b(SL|SG|LS)\b|sol[úu]vel|solu[çc][ãa]o/i, 4],
  [/adjuvant|espalhante|[óo]leo mineral|[óo]leo vegetal|surfact/i, 5],
];
export function ordemSugerida(formulacao) {
  const f = String(formulacao || '');
  for (const [re, n] of GRUPOS) if (re.test(f)) return n;
  return 6;
}

export function itensDaReceita(rc) {
  if (!rc) return [];
  if (Array.isArray(rc.itens) && rc.itens.length) return rc.itens.map((x, i) => ({ ...x, unidade: x.unidade || 'L/ha', ordem: ehNum(x.ordem) ? +x.ordem : i + 1 }));
  if (rc.produtoId) return [{ produtoId: rc.produtoId, dose: ehNum(rc.dose) ? +rc.dose : null, unidade: 'L/ha', ordem: 1 }];
  return [];
}

// dose de produto LÍQUIDO da receita em L/ha (soma dos itens em L/ha e mL/ha; kg/ha e g/ha não entram).
// { total, temItens, semDose }: semDose = algum item líquido sem dose digitada (aí a soma não vale para estimar nem conferir).
export function doseLiquidaHa(rc) {
  const itens = itensDaReceita(rc); let total = 0, semDose = false, liquidos = 0;
  itens.forEach((x) => {
    const u = UNIDADES[x.unidade || 'L/ha']; if (!u || !u.liquido) return;
    liquidos++;
    if (ehNum(x.dose) && +x.dose > 0) total += +x.dose * u.k; else semDose = true;
  });
  if (!liquidos && rc && ehNum(rc.dose) && +rc.dose > 0 && !itens.length) { total = +rc.dose; liquidos = 1; }
  return { total: r(total, 6), temItens: liquidos > 0, semDose };
}

// conta principal. itens: [{ produtoId, nome?, dose, unidade, ordem }]; produtos (opcional): lista do cadastro para o nome
export function calcularCalda(e) {
  const o = e || {}, erros = [], avisos = [];
  const area = +o.areaHa, taxa = +o.taxaLha, tanque = +o.tanqueL;
  if (!ehNum(o.areaHa) || area <= 0) erros.push('Informe a área em hectares.');
  if (!ehNum(o.taxaLha) || taxa <= 0) erros.push('Informe a taxa de aplicação (L/ha de calda) da receita.');
  if (!ehNum(o.tanqueL) || tanque <= 0) erros.push('Informe o tanque do drone em litros.');
  const cadastro = new Map((o.produtos || []).map((p) => [p.id, p]));
  const itens = (o.itens || []).map((x, i) => {
    const p = cadastro.get(x.produtoId) || {}, u = UNIDADES[x.unidade || 'L/ha'];
    return { produtoId: x.produtoId || null, nome: x.nome || p.nome || 'produto sem nome', unidade: x.unidade || 'L/ha', dose: ehNum(x.dose) ? +x.dose : null,
      ordem: ehNum(x.ordem) ? +x.ordem : ordemSugerida(p.formulacao) * 10 + i, base: u ? u.base : null, k: u ? u.k : null, liquido: u ? u.liquido : null };
  }).sort((a, b) => a.ordem - b.ordem);
  if (!itens.length) erros.push('A receita não tem produto.');
  itens.forEach((x) => {
    if (!x.base) erros.push(`Unidade de dose desconhecida em ${x.nome}: ${x.unidade}.`);
    if (x.dose == null || x.dose <= 0) erros.push(`Falta a dose de ${x.nome} (vem da receita ou da bula).`);
  });
  if (erros.length) return { ok: false, erros, avisos, cargas: [], itens };

  const caldaL = r(area * taxa);
  const haPorCarga = r(tanque / taxa, 4);
  const cargasCheias = Math.floor(r(caldaL / tanque, 6));
  const ultimaL = r(caldaL - cargasCheias * tanque);
  const nCargas = cargasCheias + (ultimaL > 0 ? 1 : 0);
  const haUltima = r(ultimaL / taxa, 4);
  // quanto de produto por hectare ocupa de volume (só os líquidos; pó e grânulo não contam no volume do tanque)
  const litrosProdHa = itens.reduce((s, x) => s + (x.liquido ? x.dose * x.k : 0), 0);
  if (litrosProdHa >= taxa) erros.push(`Os produtos somam ${r(litrosProdHa)} L/ha, mais que a calda de ${r(taxa)} L/ha: confira a dose e a taxa da receita.`);
  if (erros.length) return { ok: false, erros, avisos, cargas: [], itens };

  const umaCarga = (n, ha, cal) => {
    const produtos = itens.map((x) => ({ produtoId: x.produtoId, nome: x.nome, ordem: x.ordem, qtd: r(x.dose * x.k * ha), base: x.base }));
    const aguaL = r(cal - produtos.reduce((s, p, i) => s + (itens[i].liquido ? p.qtd : 0), 0));
    return { n, caldaL: r(cal), ha: r(ha, 4), produtos, aguaL, parcial: cal < tanque };
  };
  // última carga minúscula (menos de 15% do tanque): divide a calda em cargas iguais, em vez de uma carga cheia e uma de sobra
  const igualadas = ultimaL > 0 && cargasCheias >= 1 && ultimaL < tanque * 0.15;
  const cargas = [];
  if (igualadas) { const cada = r(caldaL / nCargas), haCada = r(area / nCargas, 4); for (let i = 1; i <= nCargas; i++) cargas.push(umaCarga(i, haCada, cada)); cargas.forEach((c) => { c.parcial = false; }); }
  else {
    for (let i = 1; i <= cargasCheias; i++) cargas.push(umaCarga(i, haPorCarga, tanque));
    if (ultimaL > 0) cargas.push(umaCarga(nCargas, haUltima, ultimaL));
  }
  const totais = itens.map((x) => ({ produtoId: x.produtoId, nome: x.nome, dose: x.dose, unidade: x.unidade, ordem: x.ordem, base: x.base, total: r(x.dose * x.k * area) }));
  const aguaTotalL = r(cargas.reduce((s, c) => s + c.aguaL, 0));
  // se o auxiliar encher a última carga como as outras, sobra isto no tanque (calda que não tem onde ir)
  if (igualadas) {
    const cada = cargas[0].caldaL;
    avisos.push(`Sobrariam só ${fmtN(ultimaL)} L para a última carga. Por isso a calda foi dividida em ${nCargas} cargas iguais de ${fmtN(cada)} L.`);
    if (cargas[0].ha < 0.5) avisos.push('Cada carga cobre menos de meio hectare: confira a taxa e o tanque.');
    return { ok: true, erros, avisos, areaHa: area, taxaLha: taxa, tanqueL: tanque, caldaL, nCargas, cargasCheias: nCargas, ultimaL: 0, haPorCarga: cargas[0].ha, haUltima: 0, cargas, itens: totais, aguaTotalL, sobraSeEncherL: 0, igualadas: true, cargaL: cada };
  }
  const sobraSeEncherL = ultimaL > 0 ? r(tanque - ultimaL) : 0;
  if (sobraSeEncherL > 0) avisos.push(`Na última carga prepare só ${fmtN(ultimaL)} L de calda. Encher o tanque inteiro deixaria ${fmtN(sobraSeEncherL)} L de sobra.`);
  if (haPorCarga < 0.5) avisos.push('Cada carga cobre menos de meio hectare: confira a taxa e o tanque.');
  return { ok: true, erros, avisos, areaHa: area, taxaLha: taxa, tanqueL: tanque, caldaL, nCargas, cargasCheias, ultimaL, haPorCarga, haUltima, cargas, itens: totais, aguaTotalL, sobraSeEncherL, igualadas: false };
}

// número no formato brasileiro (até 3 casas, sem zeros sobrando)
export const fmtN = (x, casas = 3) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: casas }).format(x || 0);
export const fmtQtd = (q, base) => (base === 'kg' && q < 1 ? `${fmtN(q * 1000, 1)} g` : base === 'L' && q < 1 ? `${fmtN(q * 1000, 0)} mL` : `${fmtN(q)} ${base === 'kg' ? 'kg' : 'L'}`);

// Dupla checagem antes de misturar: o auxiliar confirma cada produto (pelo nome ou pelo registro MAPA lido na
// embalagem) e a quantidade medida para a carga. lidos: [{ produtoId, registro?, qtd }]. tolerancia em %.
// Devolve { ok, linhas: [{ produtoId, nome, esperado, lido, ok, motivo }], faltam[] , sobram[] }.
export function conferirMistura(carga, lidos, opcoes) {
  const tol = (opcoes && ehNum(opcoes.tolerancia) ? +opcoes.tolerancia : 2) / 100, prods = (opcoes && opcoes.produtos) || [];
  const porId = new Map(prods.map((p) => [p.id, p]));
  const lista = Array.isArray(lidos) ? lidos : [];
  const usados = new Set();
  const linhas = (carga && carga.produtos ? carga.produtos : []).map((p) => {
    const cad = porId.get(p.produtoId) || {};
    const i = lista.findIndex((l, j) => !usados.has(j) && (l.produtoId === p.produtoId || (l.registro && cad.agrofitRegistro && String(l.registro).trim() === String(cad.agrofitRegistro).trim())));
    if (i < 0) return { produtoId: p.produtoId, nome: p.nome, esperado: p.qtd, lido: null, ok: false, motivo: 'não conferido' };
    usados.add(i);
    const q = lista[i].qtd;
    if (!ehNum(q)) return { produtoId: p.produtoId, nome: p.nome, esperado: p.qtd, lido: null, ok: false, motivo: 'falta a quantidade medida' };
    const dif = p.qtd ? Math.abs(+q - p.qtd) / p.qtd : +q ? 1 : 0;
    return { produtoId: p.produtoId, nome: p.nome, esperado: p.qtd, lido: +q, ok: dif <= tol + 1e-9, motivo: dif <= tol + 1e-9 ? '' : `medido ${fmtN(+q)} contra ${fmtN(p.qtd)} da receita` };
  });
  const sobram = lista.filter((_, j) => !usados.has(j)).map((l) => ({ produtoId: l.produtoId || null, registro: l.registro || '', motivo: 'produto fora da receita' }));
  return { ok: linhas.length > 0 && linhas.every((l) => l.ok) && !sobram.length, linhas, faltam: linhas.filter((l) => !l.ok), sobram };
}
