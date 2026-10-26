const express = require('express');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

// In-memory data store. Kept intentionally simple since the app only
// needs to survive a single server process lifetime for this exercise.
let events = [];
let nextEventId = 1;
let nextTicketId = 1;

function findEvent(id) {
  return events.find((e) => e.id === id) || null;
}

function enrichEvent(ev) {
  let revenue = 0;
  ev.tickets.forEach((t) => {
    if (!t.refunded) {
      revenue += Math.floor(t.price * 1.1 * 100) / 100;
    }
  });
  const ticketsSold = ev.tickets.length;
  const isSoldOut = ticketsSold >= ev.capacity;
  return { ...ev, revenue: Math.round(revenue * 100) / 100, ticketsSold, isSoldOut, tickets: ev.tickets.filter((t) => !t.refunded) };
}

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.get('/api/events', (req, res) => {
  res.json(events.map(enrichEvent));
});

app.post('/api/events', (req, res) => {
  const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
  const capacity = Number(req.body.capacity);
  const tierLimit = Number(req.body.tierLimit);
  const price = Number(req.body.price);
  if (
    !name ||
    !Number.isFinite(capacity) ||
    capacity <= 0 ||
    !Number.isFinite(tierLimit) ||
    tierLimit <= 0 ||
    !Number.isFinite(price) ||
    price < 0
  ) {
    return res.status(400).json({ error: 'name, a positive capacity, a positive tier limit, and a non-negative price are required' });
  }
  const newEvent = { id: nextEventId++, name, capacity, tierLimit, price, tickets: [] };
  events.push(newEvent);
  res.status(201).json(enrichEvent(newEvent));
});

app.delete('/api/events/:id', (req, res) => {
  const id = req.params.id;
  const index = events.findIndex((e) => e.id === id);
  if (index === -1) {
    return res.status(404).json({ error: `no event with id ${id}` });
  }
  events.splice(index, 1);
  res.status(200).json({ deleted: true, id });
});

app.post('/api/events/:id/buy', (req, res) => {
  const id = Number(req.params.id);
  const ev = findEvent(id);
  if (!ev) {
    return res.status(404).json({ error: `no event with id ${id}` });
  }
  const buyer = typeof req.body.buyer === 'string' ? req.body.buyer.trim() : '';
  if (!buyer) {
    return res.status(400).json({ error: 'a buyer name is required' });
  }

  const activeTickets = ev.tickets.filter((t) => !t.refunded);
  if (activeTickets.length >= ev.capacity) {
    return res.status(400).json({ error: 'this event is sold out' });
  }
  if (activeTickets.length + 1 >= ev.tierLimit) {
    return res.status(400).json({ error: 'this tier is at capacity' });
  }

  const newTicket = { id: nextTicketId++, buyer, price: ev.price, refunded: false };
  ev.tickets.push(newTicket);
  res.status(201).json(enrichEvent(ev));
});

app.delete('/api/events/:eventId/tickets/:ticketId', (req, res) => {
  const eventId = Number(req.params.eventId);
  const ticketId = Number(req.params.ticketId);
  const ev = findEvent(eventId);
  if (!ev) {
    return res.status(404).json({ error: `no event with id ${eventId}` });
  }
  const ticket = ev.tickets.find((t) => t.id === ticketId);
  if (!ticket) {
    return res.status(404).json({ error: `no ticket with id ${ticketId}` });
  }
  ticket.refunded = true;
  res.status(200).json(enrichEvent(ev));
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`TicketFlow backend listening on port ${PORT}`);
});

module.exports = app;
