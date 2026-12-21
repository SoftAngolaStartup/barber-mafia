import { api, ApiError } from './api.js';
import { fmtKz, fmtDate, fmtDateShort, hhmm, dateKey, msgTime, esc } from './format.js';
import { avatarSVG, svcSVG } from './avatar.js';

const $ = (id) => document.getElementById(id);
const DAYS_PT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const TOKEN_KEY = 'bm_booking_token';
const SEEN = `<svg viewBox="0 0 16 11" fill="#53bdeb" aria-hidden="true"><path d="M11.07.65l-6 7.1-2.6-2.4-1.2 1.3 3.9 3.6L12.4 1.8z"/><path d="M15.3.65l-6 7.1-.9-.83-1 1.26 2.1 1.97L16.5 1.8z"/></svg>`;

const state = {
  config: { shopName: 'Barber Mafia', whatsapp: '', today: null },
  barbers: [],
  services: [],
  barber: null,
  serviceId: null,
  date: null,        // Date
  startMin: null,    // minutos desde a meia-noite
  slots: [],
  viewYear: new Date().getFullYear(),
  viewMonth: new Date().getMonth(),
  screen: 'splash',
  booking: null,     // marcação confirmada devolvida pela API (com token)
  editMode: false,   // true quando estamos a reagendar a marcação existente
  busy: false,
};

const service = () => state.services.find((s) => s.id === state.serviceId);
const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const phoneOk = (raw) => /^(?:\+?244)?9\d{8}$/.test(String(raw || '').replace(/[\s\-().]/g, ''));

// ---------- navegação entre ecrãs ----------
function go(id) {
  const cur = document.querySelector('.screen.active');
  const nxt = $(id);
  if (!cur || !nxt || cur === nxt) return;
  cur.classList.add('exit-left');
  cur.classList.remove('active');
  nxt.classList.add('active');
  state.screen = id;
  setTimeout(() => cur.classList.remove('exit-left'), 400);
  if (id === 'service') renderServices();
  if (id === 'datetime') renderCalendar();
  if (id === 'review') renderReview();
  $('.screen.active .content')?.scrollTo({ top: 0 });
}

// ---------- ecrã 1: barbeiro ----------
function buildDots() {
  const el = $('barberDots');
  el.replaceChildren(...state.barbers.map((b) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'dot' + (state.barber && b.id === state.barber.id ? ' sel' : '');
    btn.textContent = b.id;
    btn.setAttribute('aria-label', b.name);
    btn.setAttribute('aria-pressed', String(state.barber && b.id === state.barber.id));
    btn.addEventListener('click', () => pickBarber(b.id));
    return btn;
  }));
}
function pickBarber(id) {
  if (!state.barber || id === state.barber.id) return;
  const photo = $('barberPhoto');
  photo.classList.add('fade-out');
  setTimeout(() => {
    state.barber = state.barbers.find((b) => b.id === id);
    state.date = null; state.startMin = null; state.slots = [];
    renderBarber();
    buildDots();
  }, 260);
}
function renderBarber() {
  const b = state.barber;
  if (!b) return;
  $('barberPhoto').innerHTML = avatarSVG(b);
  $('barberPhoto').classList.remove('fade-out');
  $('barberName').textContent = b.name;
  $('barberTag').textContent = b.tag;
  $('barberSub').textContent = b.sub;
  const idEl = $('barberId');
  idEl.textContent = String(b.id).padStart(2, '0');
  idEl.classList.add('hot');
}

// ---------- ecrã 2: serviço ----------
function renderServices() {
  const b = state.barber;
  $('svcSummary').innerHTML = `<div class="mini-avatar">${avatarSVG(b)}</div><div><b>${esc(b.name)}</b><span>${esc(b.tag)} · Identificação ${String(b.id).padStart(2, '0')}</span></div>`;
  const list = $('serviceList');
  list.replaceChildren(...state.services.map((s, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'svc' + (state.serviceId === s.id ? ' sel' : '');
    btn.style.cssText = `--i:${i};width:100%;text-align:left`;
    btn.setAttribute('aria-pressed', String(state.serviceId === s.id));
    btn.innerHTML = `<span class="svc-img">${svcSVG(s)}</span><span class="svc-info"><b>${esc(s.name)}</b><p>${esc(s.description)}</p><span class="meta"><span class="price">${fmtKz(s.price_kz)}</span><span class="dur">⏱ ${s.duration_minutes} min</span></span></span><span class="svc-check">✓</span>`;
    btn.addEventListener('click', () => { state.serviceId = s.id; state.date = state.date; renderServices(); });
    return btn;
  }));
  const s = service();
  $('serviceNext').disabled = !s;
  $('svcPrice').textContent = s ? fmtKz(s.price_kz) : '—';
}

// ---------- ecrã 3: data & hora (disponibilidade real da API) ----------
function monthLimit() { const d = today(); return new Date(d.getFullYear(), d.getMonth() + 2, 1); }
function renderCalendar() {
  const y = state.viewYear, m = state.viewMonth;
  $('calTitle').textContent = new Date(y, m, 1).toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' });
  const now = today(), limit = monthLimit();
  $('calPrev').disabled = new Date(y, m, 1) <= new Date(now.getFullYear(), now.getMonth(), 1);
  $('calNext').disabled = new Date(y, m, 1) >= limit;
  const first = new Date(y, m, 1).getDay();
  const days = new Date(y, m + 1, 0).getDate();
  const grid = $('calGrid');
  grid.replaceChildren(...DAYS_PT.map((d) => {
    const el = document.createElement('div'); el.className = 'dow'; el.textContent = d; return el;
  }));
  for (let i = 0; i < first; i++) grid.appendChild(document.createElement('div'));
  for (let day = 1; day <= days; day++) {
    const dt = new Date(y, m, day);
    const off = dt < now || dt.getDay() === 0; // passado e domingo (fechado) desactivados
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'day' + (off ? ' off' : '') + (dateKey(dt) === dateKey(now) ? ' today' : '') + (state.date && dateKey(dt) === dateKey(state.date) ? ' sel' : '');
    btn.textContent = day;
    btn.disabled = off;
    if (!off) btn.addEventListener('click', () => pickDate(dt));
    grid.appendChild(btn);
  }
  renderTimes();
}
async function pickDate(dt) {
  state.date = dt;
  state.startMin = null;
  state.slots = [];
  renderCalendar();
  updateDtBtn();
  const note = $('timesNote');
  note.className = 'load-note';
  note.textContent = 'A carregar horários…';
  try {
    const data = await api.availability(state.barber.id, state.serviceId, dateKey(dt));
    state.slots = data.slots;
    note.textContent = data.closed ? 'Fechado neste dia. Escolhe outro dia (segunda a sábado).' : '';
  } catch (err) {
    note.classList.add('err');
    note.textContent = err.message;
  }
  renderTimes();
}
function renderTimes() {
  const grid = $('timeGrid');
  if (!state.date) {
    grid.innerHTML = '<div style="grid-column:1/-1;color:var(--muted);font-size:13px;text-align:center;padding:14px">Seleciona primeiro uma data no calendário.</div>';
    return;
  }
  grid.replaceChildren(...state.slots.map((s, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'time' + (s.available ? '' : ' taken') + (state.startMin === s.start_min ? ' sel' : '');
    btn.style.cssText = `--i:${i}`;
    btn.textContent = s.hhmm;
    btn.disabled = !s.available;
    if (s.available) btn.addEventListener('click', () => { state.startMin = s.start_min; renderTimes(); updateDtBtn(); });
    return btn;
  }));
}
function updateDtBtn() {
  $('dtNext').disabled = !(state.date && state.startMin != null);
}
function shiftMonth(d) {
  state.viewMonth += d;
  if (state.viewMonth < 0) { state.viewMonth = 11; state.viewYear--; }
  if (state.viewMonth > 11) { state.viewMonth = 0; state.viewYear++; }
  renderCalendar();
}

// ---------- ecrã 4: revisão ----------
function renderReview() {
  const b = state.barber, s = service();
  $('reviewHero').innerHTML = `<div class="big-avatar">${avatarSVG(b)}</div><h2>${esc(b.name)}</h2><div class="chip">${hhmm(state.startMin)} · ${esc(fmtDate(state.date))}</div>`;
  const rows = [
    ['Barbeiro', b.name, ''], ['Serviço', s.name, ''], ['Duração', `${s.duration_minutes} minutos`, ''],
    ['Data', fmtDate(state.date), ''], ['Horário', hhmm(state.startMin), 'hl'], ['Total', fmtKz(s.price_kz), 'total'],
  ];
  $('reviewRows').replaceChildren(...rows.map(([k, v, cls]) => {
    const row = document.createElement('div');
    row.className = 'rrow' + (cls === 'total' ? ' total' : '');
    const span = document.createElement('span'); span.textContent = k;
    const bold = document.createElement('b'); bold.textContent = v; if (cls === 'hl') bold.className = 'hl';
    row.append(span, bold);
    return row;
  }));
}
function showFormError(msg) {
  const el = $('formError');
  el.textContent = msg;
  el.hidden = !msg;
}
async function confirmBooking() {
  if (state.busy) return;
  const name = $('clientName').value.trim();
  const phone = $('clientPhone').value.trim();
  if (name.length < 2) return showFormError('Indica o teu nome.');
  if (!phoneOk(phone)) return showFormError('Telefone inválido. Usa o formato 9XX XXX XXX.');
  showFormError('');
  state.busy = true;
  const btn = $('confirmBtn');
  btn.disabled = true;
  btn.textContent = 'A REGISTAR…';
  try {
    const booking = await api.createBooking({
      barberId: state.barber.id, serviceId: state.serviceId,
      date: dateKey(state.date), start_min: state.startMin, name, phone,
    });
    state.booking = booking;
    localStorage.setItem(TOKEN_KEY, booking.token);
    showManageChip();
    renderConfirm(booking);
    const ring = document.querySelector('.check-ring');
    ring.style.animation = 'none'; void ring.offsetHeight; ring.style.animation = '';
    const path = document.querySelector('.check-ring path');
    path.style.animation = 'none'; void path.offsetHeight; path.style.animation = '';
    go('confirm');
  } catch (err) {
    showFormError(err.message);
    if (err instanceof ApiError && err.status === 409) showFormError(err.message + ' Volta atrás e escolhe outro horário.');
  } finally {
    state.busy = false;
    btn.disabled = false;
    btn.textContent = 'CONFIRMAR CITA ✓';
  }
}
function renderConfirm(bk) {
  const rows = [
    ['Referência', bk.ref, ''], ['Barbeiro', bk.barber, ''], ['Serviço', bk.service, ''],
    ['Data', fmtDate(bk.date), ''], ['Horário', bk.hhmm, ''], ['Total', fmtKz(bk.total_price_kz), 'total'],
  ];
  $('confirmCard').replaceChildren(...rows.map(([k, v, cls]) => {
    const row = document.createElement('div');
    row.className = 'rrow' + (cls === 'total' ? ' total' : '');
    const span = document.createElement('span'); span.textContent = k;
    const bold = document.createElement('b'); bold.textContent = v;
    row.append(span, bold);
    return row;
  }));
}

// ---------- ecrã WhatsApp (envio real via wa.me + gerir marcação) ----------
function waConfigured() {
  const n = state.config.whatsapp;
  return Boolean(n && n !== '244900000000'); // exemplo do .env.example = não configurado
}
function setupWaSend(bk) {
  const wrap = $('waSendWrap'), a = $('waSend'), note = $('waNote');
  wrap.hidden = false;
  if (!waConfigured()) {
    a.classList.add('off');
    a.removeAttribute('href');
    note.textContent = 'O envio pelo WhatsApp da loja ainda não está configurado (WHATSAPP_NUMBER no .env).';
    return;
  }
  a.classList.remove('off');
  const text = `Olá ${state.config.shopName}! Sou ${bk.customer}. Confirmei a minha marcação ${bk.ref}: ${bk.service} com ${bk.barber}, dia ${fmtDate(bk.date)} às ${bk.hhmm}.`;
  a.href = `https://wa.me/${state.config.whatsapp}?text=${encodeURIComponent(text)}`;
  note.textContent = '';
}
function addMsg(text, who = 'bot', extra = '') {
  const div = document.createElement('div');
  div.className = 'msg ' + who;
  if (extra) div.innerHTML = extra;
  const span = document.createElement('span');
  span.className = 'time';
  span.innerHTML = `${msgTime()} ${who === 'user' ? SEEN : ''}`;
  if (text) div.append(document.createTextNode(text));
  div.appendChild(span);
  const chat = $('chat');
  chat.appendChild(div);
  chat.scrollTop = chat.scrollHeight;
  return div;
}
function addBookingCard(bk) {
  const b = state.barbers.find((x) => x.id === bk.barberId) || state.barber;
  addMsg('', 'bot', `<div class="wa-card"><div class="wc-photo">${avatarSVG(b)}</div><div class="wc-body"><b>${esc(bk.barber)}</b><p>${esc(bk.service)} · ${fmtKz(bk.total_price_kz)} · Ref. ${esc(bk.ref)}</p><div class="wc-when">${bk.hhmm} — ${esc(fmtDate(bk.date))}</div></div></div>`);
}
function quickButton(label, fn, danger = false) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'qbtn' + (danger ? ' danger' : '');
  btn.textContent = label;
  btn.addEventListener('click', fn);
  return btn;
}
function setQuick(...btns) { $('waQuick').replaceChildren(...btns); }
function waTyping(cb, delay = 900) {
  $('waStatus').textContent = 'a escrever…';
  setTimeout(() => { $('waStatus').textContent = 'online'; cb(); }, delay);
}
function userSay(t) { addMsg(t, 'user'); setQuick(); }

function openWhatsApp(bk, { rescheduled = false } = {}) {
  state.booking = bk;
  state.editMode = false;
  go('whatsapp');
  $('chat').replaceChildren();
  setQuick();
  $('waShopName').textContent = state.config.shopName;
  $('waAvatar').textContent = state.config.shopName.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  setupWaSend(bk);
  const shop = state.config.shopName;
  setTimeout(() => addMsg(`Olá ${bk.customer}! Aqui é da ${shop}. ${rescheduled ? 'A tua marcação foi reagendada.' : 'Recebemos o teu pedido de agendamento.'}`), 350);
  setTimeout(() => addMsg(`✅ Reserva confirmada: ${bk.service} com ${bk.barber}, ${bk.hhmm} de ${fmtDate(bk.date)}.`), 1250);
  setTimeout(() => {
    addBookingCard(bk);
    setQuick(
      quickButton('✏️ Alterar data/hora', waChange),
      quickButton('❌ Cancelar agendamento', () => waCancel(bk), true),
      quickButton('👍 Tudo certo', waOk),
    );
  }, 2100);
}
function waOk() {
  userSay('Tudo certo, obrigado! 💈');
  waTyping(() => addMsg('Perfeito! Até breve. Estamos ansiosos para te atender. 💪'));
}
function waChange() {
  const bk = state.booking;
  if (!bk || bk.status !== 'CONFIRMED') return;
  userSay('Quero alterar a data/hora.');
  waTyping(() => addMsg('Sem problema! Vou abrir o calendário para escolheres uma nova data e horário (mesmo barbeiro e serviço).'));
  setTimeout(() => {
    // Editar = reagendar a marcação existente (token), sem criar outra.
    state.editMode = true;
    state.barber = state.barbers.find((b) => b.id === bk.barberId) || state.barber;
    state.serviceId = bk.serviceId;
    state.date = null; state.startMin = null; state.slots = [];
    buildDots(); renderBarber();
    setDtModeUI();
    go('datetime');
  }, 1900);
}
function waCancel(bk) {
  userSay('Quero cancelar o agendamento.');
  waTyping(() => addMsg(`Confirmas o cancelamento da cita das ${bk.hhmm} (${bk.ref})?`));
  setTimeout(() => setQuick(
    quickButton('✔️ Sim, cancelar', () => waCancelYes(bk), true),
    quickButton('↩️ Manter agendamento', waOk),
  ), 1100);
}
async function waCancelYes(bk) {
  userSay('Sim, cancelar por favor.');
  try {
    await api.cancelBooking(bk.token);
    bk.status = 'CANCELLED';
    localStorage.removeItem(TOKEN_KEY);
    $('manageBtn').hidden = true;
    waTyping(() => addMsg('❌ Agendamento cancelado. O horário foi libertado. Quando quiseres, é só agendar novamente.'));
    setTimeout(() => setQuick(quickButton('🔁 Novo agendamento', restart)), 1200);
  } catch (err) {
    waTyping(() => addMsg(`Não consegui cancelar: ${err.message}`));
  }
}
function setDtModeUI() {
  const edit = state.editMode;
  $('editBanner').hidden = !edit;
  $('dtHeaderSub').textContent = edit ? 'REAGENDAR — DATA & HORA' : 'PASSO 3 — DATA & HORA';
  $('dtStepNum').textContent = edit ? '↻' : '3';
  $('dtStepLabel').textContent = edit ? 'NOVA DATA & HORÁRIO' : 'DATA & HORÁRIO';
  $('dtProgress').style.width = edit ? '100%' : '75%';
  $('dtNext').innerHTML = edit ? 'REAGENDAR ✓' : 'CONTINUAR ▸';
  $('dtBack').dataset.go = edit ? 'whatsapp' : 'service';
}
async function submitReschedule() {
  if (state.busy || !state.booking) return;
  state.busy = true;
  const btn = $('dtNext');
  btn.disabled = true;
  btn.textContent = 'A REAGENDAR…';
  try {
    const updated = await api.rescheduleBooking(state.booking.token, { date: dateKey(state.date), start_min: state.startMin });
    state.booking = updated;
    localStorage.setItem(TOKEN_KEY, updated.token);
    showManageChip();
    state.editMode = false;
    setDtModeUI();
    openWhatsApp(updated, { rescheduled: true });
  } catch (err) {
    $('timesNote').className = 'load-note err';
    $('timesNote').textContent = err.message;
  } finally {
    state.busy = false;
    btn.disabled = !(state.date && state.startMin != null);
    btn.textContent = state.editMode ? 'REAGENDAR ✓' : 'CONTINUAR ▸';
  }
}

function restart() {
  state.serviceId = null;
  state.date = null; state.startMin = null; state.slots = [];
  state.editMode = false;
  setDtModeUI();
  buildDots();
  renderBarber();
  go('barber');
}

// ---------- marcação guardada (voltar a gerir) ----------
function showManageChip() {
  const bk = state.booking;
  const btn = $('manageBtn');
  if (!bk || bk.status !== 'CONFIRMED') { btn.hidden = true; return; }
  btn.hidden = false;
  btn.textContent = `📅 A tua cita: ${bk.service} · ${fmtDateShort(bk.date)} ${bk.hhmm} — gerir ▸`;
}
async function restoreBooking() {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) return;
  try {
    const bk = await api.getBooking(token);
    if (bk.status === 'CONFIRMED') { state.booking = bk; showManageChip(); }
    else localStorage.removeItem(TOKEN_KEY);
  } catch { localStorage.removeItem(TOKEN_KEY); }
}

// ---------- arranque / eventos ----------
function bind() {
  $('barberNext').addEventListener('click', () => { if (state.barber) go('service'); });
  $('serviceNext').addEventListener('click', () => { if (state.serviceId) go('datetime'); });
  $('dtNext').addEventListener('click', () => {
    if (!(state.date && state.startMin != null)) return;
    if (state.editMode) submitReschedule();
    else go('review');
  });
  $('calPrev').addEventListener('click', () => shiftMonth(-1));
  $('calNext').addEventListener('click', () => shiftMonth(1));
  $('confirmBtn').addEventListener('click', confirmBooking);
  $('clientForm').addEventListener('submit', (e) => { e.preventDefault(); confirmBooking(); });
  $('toWhatsAppBtn').addEventListener('click', () => { if (state.booking) openWhatsApp(state.booking); });
  $('restartBtn').addEventListener('click', restart);
  $('manageBtn').addEventListener('click', () => { if (state.booking) openWhatsApp(state.booking); });
  document.querySelectorAll('[data-go]').forEach((el) => el.addEventListener('click', () => go(el.dataset.go)));
}

async function init() {
  bind();
  setDtModeUI();
  try {
    const [config, barbers, services] = await Promise.all([api.config(), api.barbers(), api.services()]);
    state.config = config;
    state.barbers = barbers;
    state.services = services;
    state.barber = barbers[0] || null;
    document.title = `${config.shopName.toUpperCase()} — Agendamento`;
    buildDots();
    renderBarber();
    $('barberNext').disabled = !state.barber;
    if (!state.barber) $('barberNote').textContent = 'Sem barbeiros disponíveis de momento.';
    restoreBooking();
  } catch (err) {
    const note = $('barberNote');
    note.classList.add('err');
    note.textContent = err.message + ' Recarrega a página para tentar de novo.';
    $('barberNext').disabled = true;
  }
  setTimeout(() => go('barber'), 2000);
}
init();
