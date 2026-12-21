import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// Caminhos relativos resolvem a partir da raiz do projecto (não da pasta de onde se arranca).
const raw = process.env.DB_FILE || './data/barber-mafia.db';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = raw === ':memory:' ? raw : path.resolve(ROOT, raw);
if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
export const db = new Database(file);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS customers (id INTEGER PRIMARY KEY, phone TEXT UNIQUE NOT NULL, name TEXT NOT NULL, created_at INTEGER NOT NULL);
-- skin/hair/shirt são as cores do avatar SVG gerado no cliente (public/js/avatar.js)
CREATE TABLE IF NOT EXISTS barbers (id INTEGER PRIMARY KEY, name TEXT NOT NULL, tag TEXT NOT NULL, sub TEXT NOT NULL,
  skin TEXT NOT NULL, hair TEXT NOT NULL, shirt TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS work_hours (id INTEGER PRIMARY KEY, barber_id INTEGER NOT NULL REFERENCES barbers(id), weekday INTEGER NOT NULL, start_min INTEGER NOT NULL, end_min INTEGER NOT NULL, break_start INTEGER, break_end INTEGER);
CREATE TABLE IF NOT EXISTS services (id INTEGER PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL, duration_minutes INTEGER NOT NULL, price_kz INTEGER NOT NULL, icon TEXT NOT NULL DEFAULT '💈', active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS appointments (
  id INTEGER PRIMARY KEY, customer_id INTEGER NOT NULL REFERENCES customers(id), barber_id INTEGER NOT NULL REFERENCES barbers(id),
  service_id INTEGER NOT NULL REFERENCES services(id),
  date TEXT NOT NULL, start_min INTEGER NOT NULL, end_min INTEGER NOT NULL, total_price_kz INTEGER NOT NULL,
  status TEXT NOT NULL, manage_token TEXT UNIQUE NOT NULL, ref TEXT, created_at INTEGER NOT NULL, cancelled_late INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS idx_appt_day ON appointments(barber_id, date, status);
`);

if (!db.prepare('SELECT COUNT(*) c FROM barbers').get().c) {
  // Dados de exemplo vindos do desenho original — edita aqui ou directamente na base de dados.
  const addB = db.prepare('INSERT INTO barbers(name,tag,sub,skin,hair,shirt) VALUES (?,?,?,?,?,?)');
  const addH = db.prepare('INSERT INTO work_hours(barber_id,weekday,start_min,end_min,break_start,break_end) VALUES (?,?,?,?,?,?)');
  const barbers = [
    ['Rui "Lâmina" Mendes', 'BARBEIRO SÉNIOR', 'Especialista em degradê e barboterapia', '#8d5524', '#1b1b1b', '#1a2542'],
    ['Kelson "Navalha" Silva', 'BARBEIRO MASTER', 'Especialista em navalhado clássico', '#6f4322', '#0d0d0d', '#14203f'],
    ['Adão "Risco" Ferreira', 'BARBEIRO PRO', 'Especialista em desenhos e freestyle', '#a0663a', '#241407', '#1a2542'],
    ['Bruno "Máquina" Costa', 'BARBEIRO PRO', 'Especialista em cortes modernos', '#7c4a21', '#111111', '#101a33'],
    ['Élio "Toque" Baptista', 'BARBEIRO JÚNIOR', 'Especialista em acabamento e barba', '#5f3a1c', '#181818', '#1a2542'],
  ];
  for (const b of barbers) {
    const id = addB.run(...b).lastInsertRowid;
    for (let wd = 1; wd <= 6; wd++) addH.run(id, wd, 8 * 60, 20 * 60, 13 * 60, 14 * 60); // seg–sáb 08:00–20:00, pausa 13:00–14:00; domingo fechado
  }
  const addS = db.prepare('INSERT INTO services(name,description,duration_minutes,price_kz,icon) VALUES (?,?,?,?,?)');
  addS.run('Corte Masculino', 'Degradê, social ou moicano à tua escolha', 45, 3500, '✂️');
  addS.run('Barba Completa', 'Toalha quente, navalha e óleo finalizador', 30, 2500, '🪒');
  addS.run('Corte + Barba', 'O pacote completo do homem moderno', 75, 5500, '🔥');
  addS.run('Pézinho / Acabamento', 'Contornos definidos e acabamento preciso', 20, 1500, '💈');
  addS.run('Pigmentação / Black', 'Disfarce de falhas com pigmento natural', 40, 4000, '🖌️');
}
