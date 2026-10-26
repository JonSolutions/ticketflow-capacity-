const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const FRONTEND = process.env.FRONTEND_URL || 'http://localhost:3000';
const BACKEND = process.env.BACKEND_URL || 'http://localhost:5000';

const ARTIFACTS = process.env.ARTIFACTS_DIR || '/logs/artifacts';
try {
  fs.mkdirSync(ARTIFACTS, { recursive: true });
} catch (e) {
  void e;
}

function writeJson(name, data) {
  try {
    fs.writeFileSync(path.join(ARTIFACTS, name), JSON.stringify(data, null, 2));
  } catch (e) {
    void e;
  }
}

function uniqueId(tag) {
  return `qa.${tag}.${Date.now()}.${Math.floor(Math.random() * 1e6)}`;
}

async function createEvent(request, name, capacity, tierLimit, price) {
  const resp = await request.post(`${BACKEND}/api/events`, { data: { name, capacity, tierLimit, price } });
  expect(resp.ok(), `creating event "${name}" should succeed`).toBeTruthy();
  return resp.json();
}

test('[P2P] can create a new event and see it render', async ({ page }) => {
  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  const uId = uniqueId('event');
  await page.fill('input[placeholder="Event Name"]', uId);
  await page.fill('input[placeholder="Venue Cap"]', '100');
  await page.fill('input[placeholder="Tier Limit"]', '50');
  await page.fill('input[placeholder="Price ($)"]', '20');
  await page.click('[data-testid="create-event-btn"]');
  await expect(page.locator('.container')).toContainText(uId);
});

test('[F2P][D1] a 10% tax on a $19.99 ticket does not drop pennies on the gross revenue', async ({
  request,
  page
}) => {
  const ev = await createEvent(request, uniqueId('d1-float'), 10, 10, 19.99);
  await request.post(`${BACKEND}/api/events/${ev.id}/buy`, { data: { buyer: 'John Doe' } });

  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  const revLocator = page.getByTestId(`rev-${ev.id}`);

  await expect(revLocator, 'a $19.99 ticket with 10% tax must show a gross revenue of exactly $21.99').toHaveText(
    /\$21\.99(?!\d)/,
    { timeout: 8000 }
  );
});

test('[F2P][D2] refunded tickets do not count against the venue total tickets sold', async ({ request, page }) => {
  const ev = await createEvent(request, uniqueId('d2-integrity'), 10, 10, 50);
  const buyResp = await request.post(`${BACKEND}/api/events/${ev.id}/buy`, { data: { buyer: 'Refund Me' } });
  expect(buyResp.ok(), 'the initial purchase should succeed').toBeTruthy();
  const updated = await buyResp.json();
  const ticketId = updated.tickets[0].id;

  await request.delete(`${BACKEND}/api/events/${ev.id}/tickets/${ticketId}`);

  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  const soldLocator = page.getByTestId(`sold-${ev.id}`);

  await expect(
    soldLocator,
    'a refunded ticket must be completely excluded from the total tickets sold count'
  ).toHaveText('Sold: 0 / 10', { timeout: 8000 });
});

test('[F2P][D3] refunding a ticket instantly updates the sold counter on screen', async ({ request, page }) => {
  const ev = await createEvent(request, uniqueId('d3-stale'), 5, 5, 10);
  const buyResp = await request.post(`${BACKEND}/api/events/${ev.id}/buy`, { data: { buyer: 'Stale UI Buyer' } });
  const updated = await buyResp.json();
  const ticketId = updated.tickets[0].id;

  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  const soldBadge = page.getByTestId(`sold-${ev.id}`);
  await expect(soldBadge).toHaveText('Sold: 1 / 5');

  await page.getByTestId(`refund-${ticketId}`).click();

  await expect(
    soldBadge,
    'the sold counter must update immediately after a refund, without a page reload'
  ).toHaveText('Sold: 0 / 5', { timeout: 8000 });
});

test('[F2P][D4] deleting an event successfully removes it', async ({ request, page }) => {
  const ev = await createEvent(request, uniqueId('d4-delete'), 100, 100, 10);

  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  const deleteButton = page.getByTestId(`del-ev-${ev.id}`);
  await deleteButton.waitFor({ state: 'attached', timeout: 10000 });
  await deleteButton.click();

  await expect(page.getByTestId(`ev-${ev.id}`)).toHaveCount(0, { timeout: 8000 });

  const listRes = await request.get(`${BACKEND}/api/events`);
  const list = await listRes.json();
  const found = list.find((e) => e.id === ev.id);
  writeJson('d4_event_after.json', found);

  expect(found, 'the delete route must correctly coerce the ID and actually remove the event').toBeUndefined();
});

test('[F2P][D5] rapid double-clicking Buy Ticket only purchases one ticket', async ({ page, request }) => {
  const uId = uniqueId('d5-race');
  await createEvent(request, uId, 100, 50, 10);

  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });

  const card = page.locator('.card', { hasText: uId });
  await card.locator('input[placeholder="Buyer Name"]').fill('Speed Buyer');

  const buyButton = card.locator('button:has-text("Buy Ticket")');
  await buyButton.waitFor({ state: 'attached', timeout: 10000 });

  // Dispatch two clicks back-to-back inside the page's own JS turn, before
  // either handler has had a chance to await anything -- two separate
  // locator.click() calls can get serialized by Playwright's own
  // actionability waiting and land after the first purchase already
  // completed, which would pass vacuously either way.
  await buyButton.evaluate((el) => {
    el.click();
    el.click();
  });

  await page.waitForTimeout(1000);
  const res = await request.get(`${BACKEND}/api/events`);
  const events = await res.json();
  const targetEv = events.find((e) => e.name === uId);
  writeJson('d5_tickets.json', targetEv.tickets);

  expect(targetEv.tickets.length, 'a rapid double-click on Buy Ticket must not purchase the same ticket twice').toBe(
    1
  );
});

test('[F2P][D6] long attendee lists are scrollable, not silently clipped', async ({ request, page }) => {
  const ev = await createEvent(request, uniqueId('d6-layout'), 50, 50, 5);
  for (let i = 0; i < 6; i++) {
    // eslint-disable-next-line no-await-in-loop
    await request.post(`${BACKEND}/api/events/${ev.id}/buy`, { data: { buyer: `Buyer ${i}` } });
  }

  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  const listEl = page.getByTestId(`attendees-${ev.id}`);
  await listEl.waitFor({ state: 'attached' });

  // The bug is content that's cut off and permanently unreachable, not
  // merely a container shorter than its content -- a valid fix can either
  // remove the height constraint entirely, or keep it but make the
  // overflow scrollable so every attendee is still reachable. Only a hard
  // clip (overflow: hidden while content overflows) is the actual defect.
  const clipInfo = await listEl.evaluate((el) => {
    const style = getComputedStyle(el);
    return { overflows: el.scrollHeight > el.clientHeight, overflowY: style.overflowY };
  });
  writeJson('d6_clip_info.json', clipInfo);
  const isHardClipped = clipInfo.overflows && clipInfo.overflowY === 'hidden';

  expect(
    isHardClipped,
    'the attendee list must not silently clip overflow with no way to reach it -- every attendee should be visible or reachable by scrolling'
  ).toBe(false);
});

test('[F2P][D7] buying a ticket that brings a tier exactly to its limit is accepted', async ({ request }) => {
  const ev = await createEvent(request, uniqueId('d7-boundary'), 100, 1, 10);

  const buyResp = await request.post(`${BACKEND}/api/events/${ev.id}/buy`, { data: { buyer: 'Exact Match Buyer' } });
  writeJson('d7_status.json', { status: buyResp.status() });

  expect(
    buyResp.ok(),
    'a purchase that brings a tier exactly to its limit must be permitted, not rejected'
  ).toBeTruthy();
});

test('[P2P] refunding a ticket frees up capacity so a new ticket can be purchased', async ({ request }) => {
  // tierLimit is set well above 1 here specifically so the first
  // purchase isn't itself blocked by the tier-boundary defect (D7) --
  // this test is isolating the separate behavior of whether a refund
  // frees up the venue's overall capacity, not the tier boundary.
  const ev = await createEvent(request, uniqueId('p2p-refund-frees'), 1, 5, 10);
  const buyResp = await request.post(`${BACKEND}/api/events/${ev.id}/buy`, { data: { buyer: 'First Buyer' } });
  expect(buyResp.ok(), 'the initial purchase filling the venue to capacity should succeed').toBeTruthy();
  const bought = await buyResp.json();
  const ticketId = bought.tickets[0].id;

  await request.delete(`${BACKEND}/api/events/${ev.id}/tickets/${ticketId}`);

  const secondBuy = await request.post(`${BACKEND}/api/events/${ev.id}/buy`, { data: { buyer: 'Second Buyer' } });
  expect(
    secondBuy.ok(),
    'refunding a ticket on a fully-booked event should free up capacity for a new purchase'
  ).toBeTruthy();
});
