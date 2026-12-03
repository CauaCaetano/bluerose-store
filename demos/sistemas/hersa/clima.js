// Hersa · clima do lugar pela Open-Meteo (grátis, sem chave): agora e as próximas 48 horas, com Delta T e as janelas boas.
import { deltaT } from './geo.js';

const URL_BASE = 'https://api.open-meteo.com/v1/forecast';
const cache = new Map();

async function buscar(lat, lon) {
  const k = `${lat.toFixed(2)},${lon.toFixed(2)}`, c = cache.get(k);
  if (c && Date.now() - c.em < 10 * 60e3) return c.dados;
  const q = new URLSearchParams({ latitude: lat.toFixed(4), longitude: lon.toFixed(4), timezone: 'auto', // horas no fuso do próprio talhão (MT, RO e AC não são -03:00) wind_speed_unit: 'kmh', forecast_days: '3',
    current: 'temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,wind_gusts_10m,precipitation',
    hourly: 'temperature_2m,relative_humidity_2m,wind_speed_10m,wind_gusts_10m,precipitation_probability' });
  const r = await fetch(`${URL_BASE}?${q}`); if (!r.ok) throw new Error('clima indisponível');
  const dados = await r.json(); cache.set(k, { em: Date.now(), dados }); return dados;
}

export async function climaAgora(lat, lon) {
  const j = await buscar(lat, lon), c = j.current;
  return { h: String(c.time).slice(11, 16), vento: c.wind_speed_10m, rajada: c.wind_gusts_10m, dir: c.wind_direction_10m, temp: c.temperature_2m, ur: c.relative_humidity_2m,
    dt: deltaT(c.temperature_2m, c.relative_humidity_2m), chuva: c.precipitation > 0, fonte: 'Open-Meteo (modelo de previsão para o ponto do talhão)' };
}

// horas boas para aplicar dentro das regras (vento, Delta T, temperatura, umidade, chuva) e agrupadas em janelas
export async function janelas(lat, lon, cfg) {
  const j = await buscar(lat, lon), h = j.hourly, horas = [];
  for (let i = 0; i < h.time.length; i++) {
    const t = h.temperature_2m[i], ur = h.relative_humidity_2m[i], v = h.wind_speed_10m[i], dt = deltaT(t, ur), chuva = h.precipitation_probability[i];
    const boa = v >= cfg.ventoMin && v <= cfg.ventoMax && dt >= cfg.deltaMin && dt <= cfg.deltaMax && t <= cfg.tempMax && ur >= cfg.umidMin && chuva < 30;
    horas.push({ quando: h.time[i], dia: h.time[i].slice(0, 10), h: h.time[i].slice(11, 16), vento: v, rajada: h.wind_gusts_10m[i], temp: t, ur, dt, chuva, boa });
  }
  const js = []; let atual = null;
  horas.forEach((x) => {
    const hh = +x.h.slice(0, 2); const dia = hh >= 5 && hh <= 19;
    if (x.boa && dia) { if (atual && atual.dia === x.dia) atual.fim = x.h; else { atual = { dia: x.dia, ini: x.h, fim: x.h }; js.push(atual); } } else atual = null;
  });
  js.forEach((w) => { w.fim = `${String(+w.fim.slice(0, 2) + 1).padStart(2, '0')}:00`; });
  return { horas, janelas: js };
}
