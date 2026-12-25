// Lembrete no calendário do próprio aparelho (.ics): sem conta e sem servidor. O horário vai sem fuso: vale a hora do celular de quem abre.
const p2 = (n) => String(n).padStart(2, '0');
const limpa = (s) => String(s).replace(/[\r\n]+/g, ' ').replace(/[\\;,]/g, (c) => '\\' + c).slice(0, 200);
// linha de até 75 bytes, como o formato pede (sem partir um acento ao meio)
const dobra = (s) => { const enc = new TextEncoder(); let r = '', n = 0; for (const c of s) { const t = enc.encode(c).length; if (n + t > 73) { r += '\r\n '; n = 1; } r += c; n += t; } return r; };
export function ics({ id, texto, dia, hora }, agora = new Date()) {
  const [h, m] = (hora || '08:00').split(':').map(Number), d = dia.replace(/-/g, ''), u = agora.toISOString().replace(/[-:]|\.\d+/g, '');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Anshar//Caderno//PT', 'BEGIN:VEVENT', `UID:${id}@anshar`, `DTSTAMP:${u}`, `DTSTART:${d}T${p2(h)}${p2(m)}00`, 'DURATION:PT1H', `SUMMARY:${limpa(texto)}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${limpa(texto)}`, `TRIGGER:${hora ? '-PT1H' : 'PT0S'}`, 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', ''].map(dobra).join('\r\n');
}
export const daTempo = (x, agora = new Date()) => { const [a, b, c] = x.dia.split('-').map(Number), [h, m] = (x.hora || '08:00').split(':').map(Number); return new Date(a, b - 1, c, h, m) > agora; };
export function lembrar(x) { const a = document.createElement('a'), u = URL.createObjectURL(new Blob([ics(x)], { type: 'text/calendar;charset=utf-8' })); a.href = u; a.download = 'lembrete.ics'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 10000); }
