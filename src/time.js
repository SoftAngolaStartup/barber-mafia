// Luanda (WAT) é UTC+1 e não tem hora de verão: usamos data local + minutos desde a meia-noite.
export function nowLocal() {
  const d = new Date(Date.now() + 60 * 60000);
  return { date: d.toISOString().slice(0, 10), min: d.getUTCHours() * 60 + d.getUTCMinutes() };
}
export const hhmm = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
// round-trip: '2026-02-30' faz parse para 2 de março (e meses inválidos geram data inválida)
export function validDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
}
export const weekday = (date) => new Date(date + 'T00:00:00Z').getUTCDay();
export const addDays = (date, n) => {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export function normalizePhone(raw) {
  const p = String(raw || '').replace(/[\s\-().]/g, '');
  if (/^9\d{8}$/.test(p)) return '+244' + p;
  if (/^244(9\d{8})$/.test(p)) return '+' + p;
  if (/^\+2449\d{8}$/.test(p)) return p;
  return null;
}
