import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { db } from './db.js';
import { nowLocal, validDate, normalizePhone } from './time.js';
import * as B from './booking.js';
import { startWhatsAppBot } from './whatsapp-bot.js';

const app = express();
const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'");
  next();
});
app.use(express.json({ limit: '50kb' }));
app.use((err, req, res, next) => res.status(400).json({ error: 'Pedido inválido.' })); // JSON malformado
app.use(express.static(PUBLIC));

// ---------- utilitários ----------
const wrap = (fn) => (req, res) => { try { const r = fn(req, res); if (r !== undefined && !res.headersSent) res.json(r); } catch (e) { fail(res, e); } };
const fail = (res, e) => (e.status ? res.status(e.status).json({ error: e.message }) : (console.error(e), res.status(500).json({ error: 'Erro interno.' })));
const hits = new Map();
const limit = (max, windowMs) => (req, res, next) => {
  const k = req.ip + req.path, now = Date.now(), h = (hits.get(k) || []).filter((t) => now - t < windowMs);
  if (h.length >= max) return res.status(429).json({ error: 'Demasiados pedidos. Tenta daqui a pouco.' });
  h.push(now); hits.set(k, h); next();
};
setInterval(() => { const now = Date.now(); for (const [k, h] of hits) { const f = h.filter((t) => now - t < 600000); f.length ? hits.set(k, f) : hits.delete(k); } }, 600000).unref();
const cleanName = (n) => String(n || '').replace(/\s+/g, ' ').trim().slice(0, 60);

// Resposta pública de uma marcação (com token: é o cliente a gerir a sua marcação).
const pubAppt = (a) => a && ({
  ref: a.ref, status: a.status, token: a.manage_token, date: a.date, hhmm: a.hhmm, end_hhmm: a.end_hhmm,
  barberId: a.barber_id, barber: a.barber_name, serviceId: a.service_id,
  service: a.service_name, duration_minutes: a.duration_minutes, customer: a.customer_name, total_price_kz: a.total_price_kz,
});

// ---------- API pública ----------
app.get('/api/health', (req, res) => { try { db.prepare('SELECT 1').get(); res.json({ ok: true, time: new Date().toISOString() }); } catch { res.status(503).json({ ok: false }); } });
app.get('/api/config', (req, res) => res.json({
  shopName: process.env.SHOP_NAME || 'Barber Mafia',
  whatsapp: (process.env.WHATSAPP_NUMBER || '').replace(/\D/g, ''),
  today: nowLocal().date,
}));
app.get('/api/barbers', wrap(() => db.prepare('SELECT id,name,tag,sub,skin,hair,shirt FROM barbers WHERE active=1 ORDER BY id').all()));
app.get('/api/services', wrap(() => db.prepare('SELECT id,name,description,duration_minutes,price_kz,icon FROM services WHERE active=1 ORDER BY id').all()));

app.get('/api/availability', wrap((req) => {
  const { barber, service, date } = req.query;
  if (!validDate(date)) throw new B.HttpError(400, 'Data inválida.');
  const b = B.getBarber(barber), s = B.getService(service);
  return { date, barberId: b.id, serviceId: s.id, closed: B.daySlots(b.id, date, s.duration_minutes).length === 0, slots: B.daySlots(b.id, date, s.duration_minutes) };
}));

app.post('/api/bookings', limit(10, 60000), wrap((req, res) => {
  const b = req.body || {};
  const name = cleanName(b.name), phone = normalizePhone(b.phone);
  if (name.length < 2) throw new B.HttpError(400, 'Indica o teu nome.');
  if (!phone) throw new B.HttpError(400, 'Telefone inválido. Usa o formato 9XX XXX XXX.');
  if (!validDate(b.date) || !Number.isInteger(b.start_min)) throw new B.HttpError(400, 'Data ou hora inválida.');
  const a = B.createAppointment({ barberId: b.barberId, serviceId: b.serviceId, date: b.date, start_min: b.start_min, name, phone });
  res.status(201).json(pubAppt(a));
}));

app.get('/api/bookings/:token', wrap((req) => {
  const a = B.getByToken(req.params.token);
  if (!a) throw new B.HttpError(404, 'Marcação não encontrada.');
  return pubAppt(a);
}));

app.post('/api/bookings/:token/cancel', limit(10, 60000), wrap((req) => {
  B.cancel(req.params.token);
  return { ok: true };
}));

app.post('/api/bookings/:token/reschedule', limit(10, 60000), wrap((req) => {
  const b = req.body || {};
  if (!validDate(b.date) || !Number.isInteger(b.start_min)) throw new B.HttpError(400, 'Data ou hora inválida.');
  return pubAppt(B.reschedule(req.params.token, { date: b.date, start_min: b.start_min }));
}));

app.use('/api', (req, res) => res.status(404).json({ error: 'Rota não encontrada.' }));

const PORT = +process.env.PORT || 3001;
app.listen(PORT, () => console.log(`[server] Barber Mafia em http://localhost:${PORT}`));

// Bot WhatsApp opcional: arranca com `npm run whatsapp` (WHATSAPP_BOT=1) na mesma porta/processo.
if (process.env.WHATSAPP_BOT === '1') {
  startWhatsAppBot().catch((e) => console.error('[bot] Falha ao arrancar:', e.message));
}
