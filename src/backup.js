import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { db } from './db.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = process.env.DB_FILE === ':memory:' ? null : path.resolve(ROOT, process.env.DB_FILE || './data/barber-mafia.db');
if (!src || !fs.existsSync(src)) { console.error('[backup] Base de dados não encontrada:', src); process.exit(1); }

db.pragma('wal_checkpoint(TRUNCATE)');
const dir = path.join(ROOT, 'data/backups');
fs.mkdirSync(dir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
const dest = path.join(dir, `barber-mafia-${stamp}.db`);
fs.copyFileSync(src, dest);

const keep = Math.max(1, +process.env.BACKUP_KEEP || 7);
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.db')).sort();
for (const f of files.slice(0, Math.max(0, files.length - keep))) fs.unlinkSync(path.join(dir, f));
console.log('[backup] Cópia guardada em', dest, `(${files.length} no total, mantém ${keep})`);
