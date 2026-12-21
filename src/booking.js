import crypto from 'crypto';
import { db } from './db.js';
import { nowLocal, hhmm, weekday } from './time.js';

const ACTIVE = "('CONFIRMED')";
export class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

export function getService(id) {
  const s = db.prepare('SELECT * FROM services WHERE id=? AND active=1').get(Number(id));
  if (!s) throw new HttpError(400, 'Serviço inválido.');
  return s;
}
export function getBarber(id) {
  const b = db.prepare('SELECT * FROM barbers WHERE id=? AND active=1').get(Number(id));
  if (!b) throw new HttpError(400, 'Barbeiro inválido.');
  return b;
}

const clampInt = (v, min, max, def) => { const n = parseInt(v, 10); return Number.isInteger(n) ? Math.min(max, Math.max(min, n)) : def; };

// Todos os horários de início do dia (step SLOT_STEP) com available=true/false.
// Ocupados = marcações activas do barbeiro + pausa. Domingo sem horário = lista vazia (fechado).
export function daySlots(barberId, date, duration) {
  const wh = db.prepare('SELECT * FROM work_hours WHERE barber_id=? AND weekday=?').get(barberId, weekday(date));
  if (!wh) return [];
  const busy = db.prepare(`SELECT start_min,end_min FROM appointments WHERE barber_id=? AND date=? AND status IN ${ACTIVE}`).all(barberId, date);
  if (wh.break_start != null) busy.push({ start_min: wh.break_start, end_min: wh.break_end });
  const now = nowLocal();
  if (date < now.date) return [];
  const step = clampInt(process.env.SLOT_STEP, 5, 180, 60), notice = clampInt(process.env.MIN_NOTICE, 0, 720, 60), out = [];
  for (let s = wh.start_min; s + duration <= wh.end_min; s += step) {
    const e = s + duration;
    const tooLate = date === now.date && s < now.min + notice;
    out.push({ start_min: s, hhmm: hhmm(s), available: !tooLate && busy.every((b) => e <= b.start_min || s >= b.end_min) });
  }
  return out;
}

const freeAt = (barberId, date, start, duration) => daySlots(barberId, date, duration).some((s) => s.start_min === start && s.available);

export const createAppointment = db.transaction(({ barberId, serviceId, date, start_min, name, phone }) => {
  const barber = getBarber(barberId), service = getService(serviceId);
  if (!freeAt(barber.id, date, start_min, service.duration_minutes)) throw new HttpError(409, 'Esse horário já foi ocupado. Escolhe outro.');

  const cust = db.prepare('SELECT id FROM customers WHERE phone=?').get(phone);
  if (cust) {
    const now = nowLocal();
    const open = db.prepare(`SELECT COUNT(*) c FROM appointments WHERE customer_id=? AND status IN ${ACTIVE} AND (date>? OR (date=? AND start_min>=?))`).get(cust.id, now.date, now.date, now.min).c;
    if (open >= (+process.env.MAX_ACTIVE_PER_PHONE || 2)) throw new HttpError(429, 'Já tens marcações activas. Cancela uma ou fala connosco.');
  }
  db.prepare('INSERT INTO customers(phone,name,created_at) VALUES (?,?,?) ON CONFLICT(phone) DO UPDATE SET name=excluded.name').run(phone, name, Date.now());
  const customer = db.prepare('SELECT id FROM customers WHERE phone=?').get(phone);

  const token = crypto.randomBytes(16).toString('hex');
  const id = db.prepare(`INSERT INTO appointments(customer_id,barber_id,service_id,date,start_min,end_min,total_price_kz,status,manage_token,created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?)`).run(customer.id, barber.id, service.id, date, start_min, start_min + service.duration_minutes, service.price_kz, 'CONFIRMED', token, Date.now()).lastInsertRowid;
  db.prepare('UPDATE appointments SET ref=? WHERE id=?').run('BM-' + (1000 + Number(id)), id);
  return getByToken(token);
});

const BASE = `SELECT a.*, c.name customer_name, p.name barber_name, s.name service_name, s.duration_minutes
  FROM appointments a JOIN customers c ON c.id=a.customer_id JOIN barbers p ON p.id=a.barber_id JOIN services s ON s.id=a.service_id`;

export function getByToken(token) {
  if (!token || typeof token !== 'string' || token.length > 64) return undefined;
  const a = db.prepare(BASE + ' WHERE a.manage_token=?').get(token);
  if (a) a.hhmm = hhmm(a.start_min), a.end_hhmm = hhmm(a.end_min);
  return a;
}

const isFuture = (a) => { const n = nowLocal(); return a.date > n.date || (a.date === n.date && a.start_min > n.min); };

export function cancel(token) {
  const a = getByToken(token);
  if (!a) throw new HttpError(404, 'Marcação não encontrada.');
  if (a.status !== 'CONFIRMED') throw new HttpError(409, 'Esta marcação já não pode ser cancelada.');
  if (!isFuture(a)) throw new HttpError(409, 'A hora da marcação já passou.');
  const n = nowLocal();
  const late = a.date === n.date && a.start_min - n.min < 120 ? 1 : 0; // só para estatística
  db.prepare("UPDATE appointments SET status='CANCELLED', cancelled_late=? WHERE id=?").run(late, a.id);
}

// Reagenda para nova data/hora, mantendo barbeiro e serviço (como nas acções rápidas do ecrã WhatsApp).
export const reschedule = db.transaction((token, { date, start_min }) => {
  const a = getByToken(token);
  if (!a) throw new HttpError(404, 'Marcação não encontrada.');
  if (a.status !== 'CONFIRMED' || !isFuture(a)) throw new HttpError(409, 'Esta marcação já não pode ser alterada.');
  const duration = a.end_min - a.start_min;
  db.prepare("UPDATE appointments SET status='CANCELLED' WHERE id=?").run(a.id); // liberta o próprio horário durante a validação
  if (!freeAt(a.barber_id, date, start_min, duration)) throw new HttpError(409, 'Esse horário não está livre.'); // a exceção desfaz a transação
  db.prepare('UPDATE appointments SET status=?, date=?, start_min=?, end_min=? WHERE id=?').run(a.status, date, start_min, start_min + duration, a.id);
  return getByToken(token);
});
