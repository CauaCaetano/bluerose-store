// Hersa · só na demonstração (sem conta): as equipes de exemplo em campo hoje passam a ter o clima REAL do ponto
// de cada talhão (Open-Meteo). As leituras do anemômetro do piloto saem da previsão real daquela hora, com a pequena
// variação de um aparelho de mão, e o motivo da pausa sai do clima real (vento, rajada, inversão, Delta T...).
// Se o clima real estiver bom, a pausa vira reabastecimento. Sem sinal: fica o exemplo como está, marcado como exemplo.
// Nunca mexe em aplicação concluída ou lacrada.
import * as N from './nucleo.js';
import { centro, deltaT } from './geo.js';
import { previsao } from './clima.js';
import { localParaUTC } from './tempo.js';

const IDS = ['a2', 'a6', 'a7'];
const r1 = (v) => Math.round(v * 10) / 10;
// a hora da previsão mais perto do instante pedido
function perto(horas, iso) {
  const t = Date.parse(iso); let m = null, d = Infinity;
  (horas || []).forEach((x) => { const k = Math.abs(Date.parse(x.emUTC) + 1800e3 - t); if (k < d) { d = k; m = x; } });
  return m;
}

export async function climaRealNaDemo() {
  if (window.veltriaConta || navigator.onLine === false) return false;
  const db = N.db, h = N.hoje();
  const aps = db.aplicacoes.filter((a) => a && IDS.includes(a.id) && a.dia === h && !a.lacre && (a.status === 'andamento' || a.status === 'pausada') && a.climaReal !== h);
  let mudou = false;
  for (const a of aps) {
    const t = N.talhao(a.talhaoId); if (!t || !t.pol || t.pol.length < 3) continue;
    const c = centro(t.pol), fuso = N.fusoAp(a);
    let p; try { p = await previsao({ chave: t.id, lat: c[0], lon: c[1], fuso }); } catch (e) { p = null; }
    if (!p || p.semPrevisao || p.antiga || !(p.horas || []).length) continue; // sem sinal: o exemplo continua
    (a.clima || []).forEach((x, k) => {
      if (!x || !x.h) return;
      const em = x.emUTC || localParaUTC(a.dia, x.h, fuso), f = perto(p.horas, em); if (!f) return;
      const osc = 1 + 0.08 * Math.sin(k * 1.7); // anemômetro de mão oscila em volta do valor do modelo
      x.vento = r1(Math.max(0, f.vento * osc)); x.rajada = r1(Math.max(x.vento, (f.rajada != null ? f.rajada : f.vento * 1.3) * osc));
      x.temp = r1(f.temp); x.ur = Math.round(f.ur); x.dir = f.dir; x.dt = r1(deltaT(x.temp, x.ur)); x.chuva = (f.chuvaMm || 0) > 0;
    });
    if (a.status === 'pausada') {
      const pz = (a.pausas || []).filter((x) => x && !x.fim).slice(-1)[0];
      if (pz) {
        const med = (a.clima || []).filter((x) => x && x.origem === 'medicao').slice(-1)[0];
        const rg = med ? N.regraClima(med) : { pode: true, motivos: [] };
        pz.motivo = rg.pode ? 'reabastecendo calda e trocando bateria' : `${rg.motivos.join(' · ')} no anemômetro`;
      }
    }
    a.climaReal = h; mudou = true;
  }
  if (mudou) N.salvar();
  return mudou;
}
