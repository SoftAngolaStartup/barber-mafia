// Cliente mínimo da API: trata JSON, erros com mensagem do servidor e timeout.
export class ApiError extends Error { constructor(msg, status) { super(msg); this.status = status; } }

async function request(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(path, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw new ApiError('Não consegui contactar o servidor. Vérifica a tua ligação e tenta outra vez.', 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error || 'Algo correu mal. Tenta outra vez.', res.status);
  return data;
}

export const api = {
  config: () => request('/api/config'),
  barbers: () => request('/api/barbers'),
  services: () => request('/api/services'),
  availability: (barberId, serviceId, date) => request(`/api/availability?barber=${barberId}&service=${serviceId}&date=${date}`),
  createBooking: (payload) => request('/api/bookings', { method: 'POST', body: payload }),
  getBooking: (token) => request(`/api/bookings/${encodeURIComponent(token)}`),
  cancelBooking: (token) => request(`/api/bookings/${encodeURIComponent(token)}/cancel`, { method: 'POST' }),
  rescheduleBooking: (token, payload) => request(`/api/bookings/${encodeURIComponent(token)}/reschedule`, { method: 'POST', body: payload }),
};
