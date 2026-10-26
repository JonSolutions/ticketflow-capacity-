// In development, requests are forwarded to the backend via the "proxy"
// entry in package.json, so relative paths reach it correctly regardless
// of whether the page itself is being viewed through a host/port the
// browser can otherwise reach directly (e.g. a preview environment that
// only exposes the frontend's own origin). REACT_APP_API_BASE remains
// available as an explicit override for anyone who does need to point at
// a different backend origin.
const API_BASE = process.env.REACT_APP_API_BASE || '';

async function request(path, options) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options
  });

  const contentType = res.headers.get('content-type') || '';
  let data = null;
  if (contentType.includes('application/json')) {
    data = await res.json().catch(() => null);
  }

  if (!res.ok || data === null) {
    const message = (data && data.error) || `Request to ${path} failed with ${res.status}`;
    throw new Error(message);
  }
  return data;
}

export function getEvents() {
  return request('/api/events');
}

export function createEvent(name, capacity, tierLimit, price) {
  return request('/api/events', { method: 'POST', body: JSON.stringify({ name, capacity, tierLimit, price }) });
}

export function deleteEvent(id) {
  return request(`/api/events/${id}`, { method: 'DELETE' });
}

export function buyTicket(eventId, buyer) {
  return request(`/api/events/${eventId}/buy`, { method: 'POST', body: JSON.stringify({ buyer }) });
}

export function refundTicket(eventId, ticketId) {
  return request(`/api/events/${eventId}/tickets/${ticketId}`, { method: 'DELETE' });
}
