import makeWASocket, { Browsers, DisconnectReason, getInteractiveResponse, useMultiFileAuthState } from 'baileys';
import qrcode from 'qrcode-terminal';
import path from 'path';
import { writeFileSync } from 'fs';
import { randomInt } from 'crypto';
import { db } from './db.js';

const baseOf = (url) => String(url || 'http://localhost:3001').replace(/\/+$/, '');

export function menuMessage({ shopName = 'Barber Mafia', baseUrl = process.env.BASE_URL } = {}) {
  const base = baseOf(baseUrl);
  const booking = `${base}/`;
  const services = db.prepare('SELECT name, price_kz FROM services WHERE active=1 ORDER BY id').all()
    .map((s) => `• ${s.name} — ${s.price_kz.toLocaleString('pt-AO')} Kz`).join('\n');
  const body = [
    `Olá! Bem-vindo(a) à ${shopName}. ✂️`,
    'Escolhe uma opção:',
    '',
    `📅 Agendar horário: ${booking}`,
    services ? `\nServiços:\n${services}` : '',
  ].filter(Boolean).join('\n');
  return {
    text: body,
    interactive: {
      header: { title: shopName },
      body,
      footer: shopName,
      nativeFlow: {
        buttons: [{ type: 'cta_url', text: '📅 Agendar', url: booking }],
      },
    },
  };
}

export function messageText(msg) {
  try {
    const r = getInteractiveResponse(msg);
    if (r?.text) return r.text;
    if (r?.id) return r.id;
  } catch { /* Baileys variations: fall through to plain text below */ }
  const m = msg?.message || {};
  return m.conversation
    || m.extendedTextMessage?.text
    || m.imageMessage?.caption
    || m.videoMessage?.caption
    || m.documentMessage?.caption
    || m.buttonsResponseMessage?.selectedDisplayText
    || m.buttonsResponseMessage?.selectedButtonId
    || m.templateButtonReplyMessage?.selectedDisplayText
    || m.templateButtonReplyMessage?.selectedId
    || m.listResponseMessage?.singleSelectReply?.selectedRowId
    || '';
}

// Quem recebe o menu: só chats privados novos, nunca grupos. Mensagens próprias
// só contam com BOT_ALLOW_SELF_TEST=1 (teste no chat consigo mesmo, mesmo número).
export function shouldReply(msg, type = 'notify', { allowSelf = false, ownNumber = '' } = {}) {
  const jid = msg?.key?.remoteJid || '';
  if (type !== 'notify') return false;
  if (jid.endsWith('@g.us') || jid === 'status@broadcast' || jid.endsWith('@newsletter')) return false;
  if (msg?.key?.fromMe) {
    if (!allowSelf) return false;
    const digits = (v) => String(v || '').split('@')[0].split(':')[0].replace(/\D/g, '');
    const own = digits(ownNumber);
    if (!own || ![digits(jid), digits(msg.key.remoteJidAlt)].includes(own)) return false;
  }
  if (!jid.endsWith('@s.whatsapp.net') && !jid.endsWith('@lid')) return false;
  return Boolean(messageText(msg));
}

export async function startWhatsAppBot() {
  const shopName = process.env.SHOP_NAME || 'Barber Mafia';
  const base = baseOf(process.env.BASE_URL);
  if (/localhost|127\.0\.0\.1/.test(base))
    console.warn(`[bot] BASE_URL=${base} — os links só abrem neste PC. Para o cliente, usa a URL pública do túnel/domínio.`);
  const authDir = process.env.BOT_AUTH_DIR || './data/whatsapp-auth';
  const { state, saveCreds } = await useMultiFileAuthState(path.resolve(authDir));

  let pairingRequested = false;
  async function connect() {
    const sock = makeWASocket({ auth: state, printQRInTerminal: false, browser: Browsers.ubuntu('Chrome') });
    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
      if (qr) {
        console.log('[bot] Lê este QR com o WhatsApp da barbearia (Definições > Dispositivos ligados):');
        qrcode.generate(qr, { small: true });
        if (process.env.BOT_QR_FILE) { try { writeFileSync(path.resolve(process.env.BOT_QR_FILE), qr); } catch { /* QR no terminal continua válido */ } }
        if (process.env.BOT_PAIRING_CODE === '1' && !pairingRequested && !sock.authState.creds.registered) {
          pairingRequested = true;
          const phone = (process.env.WHATSAPP_NUMBER || '').replace(/\D/g, '');
          if (phone) {
            try {
              const customCode = process.env.BOT_CODE_DIGITS === '1' ? String(randomInt(10_000_000, 100_000_000)) : undefined;
              console.log(`[bot] CODIGO_DE_LIGACAO: ${await sock.requestPairingCode(phone, customCode)}`);
            }
            catch (e) { console.error('[bot] Código de ligação recusado:', e.message); }
          }
        }
      }
      if (connection === 'open') console.log(`[bot] Ligado como ${sock.user?.id || 'WhatsApp'} — responde ao menu a quem escrever.`);
      if (connection === 'close') {
        const statusCode = lastDisconnect?.error?.output?.statusCode;
        if (statusCode !== DisconnectReason.loggedOut) {
          console.log('[bot] Ligação caiu, a reconectar…');
          setTimeout(connect, 3000).unref();
        } else console.log('[bot] Sessão terminada (logout). Apaga a pasta de autenticação para ligar outro número.');
      }
    });

    sock.ev.on('messages.upsert', async ({ type, messages }) => {
      for (const msg of messages) {
        if (!shouldReply(msg, type, { allowSelf: process.env.BOT_ALLOW_SELF_TEST === '1', ownNumber: process.env.WHATSAPP_NUMBER })) continue;
        try {
          await sock.sendMessage(msg.key.remoteJid, menuMessage({ shopName, baseUrl: process.env.BASE_URL }));
        } catch (e) { console.error('[bot] Falha ao enviar menu:', e.message); }
      }
    });
    return sock;
  }
  return connect();
}
