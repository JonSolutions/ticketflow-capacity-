import React, { useCallback, useEffect, useState } from 'react';
import * as api from './api';
import './App.css';

function EventCard({ ev, buyerValue, onBuyerChange, onDelete, onBuy, onRefund }) {
  async function handleBuySubmit(e) {
    e.preventDefault();
    await onBuy(ev.id);
  }

  return (
    <div className="card" data-testid={`ev-${ev.id}`}>
      <div className="header-row">
        <h2 style={{ margin: 0 }}>{ev.name}</h2>
        <div>
          <span data-testid={`sold-${ev.id}`} style={{ marginRight: '15px', fontWeight: 'bold' }}>
            Sold: {ev.ticketsSold} / {ev.capacity}
          </span>
          <span data-testid={`rev-${ev.id}`} style={{ marginRight: '15px' }}>
            Gross (w/ Tax): ${ev.revenue.toFixed(2)}
          </span>
          <button className="btn-danger btn-small" onClick={() => onDelete(ev.id)} data-testid={`del-ev-${ev.id}`}>
            Delete Event
          </button>
        </div>
      </div>

      <form onSubmit={handleBuySubmit} style={{ marginBottom: '15px' }}>
        <input
          value={buyerValue || ''}
          onChange={(e) => onBuyerChange(ev.id, e.target.value)}
          placeholder="Buyer Name"
          required
        />
        <button type="submit" disabled={ev.isSoldOut} data-testid={`buy-btn-${ev.id}`}>
          {ev.isSoldOut ? 'Sold Out' : 'Buy Ticket'}
        </button>
      </form>

      {ev.tickets.length > 0 && (
        <div>
          <h4>Attendees:</h4>
          <div className="attendee-list" data-testid={`attendees-${ev.id}`}>
            {ev.tickets.map((t) => (
              <div key={t.id} className="ticket-row" data-testid={`ticket-${t.id}`}>
                <span>{t.buyer}</span>
                <button
                  className="btn-danger btn-small"
                  onClick={() => onRefund(ev.id, t.id)}
                  data-testid={`refund-${t.id}`}
                >
                  Refund
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [events, setEvents] = useState([]);
  const [form, setForm] = useState({ name: '', capacity: '', tierLimit: '', price: '' });
  const [buyerNames, setBuyerNames] = useState({});
  const [error, setError] = useState('');

  const fetchEvents = useCallback(async () => {
    setEvents(await api.getEvents());
  }, []);

  useEffect(() => {
    fetchEvents().catch((e) => setError(e.message));
  }, [fetchEvents]);

  async function handleCreateEvent(e) {
    e.preventDefault();
    setError('');
    try {
      await api.createEvent(form.name, form.capacity, form.tierLimit, form.price);
      setForm({ name: '', capacity: '', tierLimit: '', price: '' });
      await fetchEvents();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDeleteEvent(id) {
    setError('');
    try {
      await api.deleteEvent(id);
      await fetchEvents();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleBuyTicket(eventId) {
    setError('');
    try {
      const buyer = buyerNames[eventId];
      await api.buyTicket(eventId, buyer);
      setBuyerNames((prev) => ({ ...prev, [eventId]: '' }));
      await fetchEvents();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleRefundTicket(eventId, ticketId) {
    setError('');
    try {
      await api.refundTicket(eventId, ticketId);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="container">
      <h1>TicketFlow Portal</h1>

      {error && (
        <div className="banner banner--error" data-testid="error-banner">
          {error}
        </div>
      )}

      <form className="card" onSubmit={handleCreateEvent}>
        <input
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          placeholder="Event Name"
          required
          style={{ width: '200px' }}
        />
        <input
          value={form.capacity}
          onChange={(e) => setForm({ ...form, capacity: e.target.value })}
          type="number"
          placeholder="Venue Cap"
          required
          style={{ width: '90px' }}
        />
        <input
          value={form.tierLimit}
          onChange={(e) => setForm({ ...form, tierLimit: e.target.value })}
          type="number"
          placeholder="Tier Limit"
          required
          style={{ width: '90px' }}
        />
        <input
          value={form.price}
          onChange={(e) => setForm({ ...form, price: e.target.value })}
          type="number"
          step="0.01"
          placeholder="Price ($)"
          required
          style={{ width: '90px' }}
        />
        <button type="submit" data-testid="create-event-btn">
          Add Event
        </button>
      </form>

      {events.map((ev) => (
        <EventCard
          key={ev.id}
          ev={ev}
          buyerValue={buyerNames[ev.id]}
          onBuyerChange={(id, value) => setBuyerNames((prev) => ({ ...prev, [id]: value }))}
          onDelete={handleDeleteEvent}
          onBuy={handleBuyTicket}
          onRefund={handleRefundTicket}
        />
      ))}
    </div>
  );
}
