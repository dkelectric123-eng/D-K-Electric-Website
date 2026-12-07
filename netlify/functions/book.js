/* The booking page's back end: /api/book
 *
 *   GET  /api/book  → open times on the "… | Estimate Visit" calendar, next 14 days
 *   POST /api/book  → books one of them in Danny's GoHighLevel sub-account
 *
 * The visitor's browser only ever talks to dkelectricllc.com, so the CSP stays
 * connect-src 'self' and no third party sets anything in the browser.
 *
 * Needs one environment variable on the Netlify site:
 *
 *   GHL_API_KEY   a Private Integration token for Danny's sub-account
 *                 (scopes: calendars, calendars/events, contacts, opportunities)   (secret)
 *
 * And one switch:
 *
 *   HELD_BOOKINGS = on   bookings land on hold (status "new") until Danny taps YES
 *                        in the text GoHighLevel sends him (see approve.js).
 *                        Off (default): bookings are confirmed at once, as before.
 *                        Turn on only once his texting (A2P) is approved, or
 *                        nobody gets told the outcome.
 *
 * Without it GET returns no times and the page tells people to call. The page
 * also sends every booking through the existing contact form, so Danny gets the
 * same email whether or not GoHighLevel took it.
 */
const API = 'https://services.leadconnectorhq.com';
const LOCATION_ID = 'wtr1yGZ6A2voCEVC5Ma9';
// Matched by the end of the name: the prefix was renamed once (KEEN → D&K Electric) and broke it.
const CALENDAR_NAME = 'Estimate Visit';
const PIPELINE_NAME = 'KEEN | Leads';
const STAGE_NAME = 'Booked';
const TZ = 'America/Chicago';
const DAYS = 14;

export const config = {
  path: '/api/book',
  rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

async function ghl(path, init = {}) {
  const res = await fetch(API + path, {
    ...init,
    headers: {
      Authorization: 'Bearer ' + process.env.GHL_API_KEY,
      Version: '2021-07-28',
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`GHL ${res.status} ${path.split('?')[0]}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : {};
}

// A new contact who did not tick the text box gets GHL's SMS do-not-disturb, so no
// workflow can text them. Contacts who already existed keep what they had (they may
// have called us, or replied STOP before), so their DND is never touched here.
async function noTextsUnlessAsked(res, consented) {
  if (consented || !res?.new || !res.contact?.id) return;
  await ghl(`/contacts/${res.contact.id}`, { method: 'PUT', body: JSON.stringify({ dndSettings: { SMS: { status: 'active', message: 'Did not tick the text box on the website form' } } }) })
    .catch((e) => console.log('SMS DND not set:', e.message));
}

async function calendarId() {
  const { calendars = [] } = await ghl(`/calendars/?locationId=${LOCATION_ID}`);
  const cal = calendars.find((c) => c.name?.trim().endsWith(CALENDAR_NAME));
  if (!cal) throw new Error(`No calendar ending "${CALENDAR_NAME}"`);
  return cal.id;
}

async function openSlots(calId) {
  const now = Date.now();
  const q = new URLSearchParams({
    startDate: String(now),
    endDate: String(now + DAYS * 864e5),
    timezone: TZ,
  });
  const data = await ghl(`/calendars/${calId}/free-slots?${q}`);
  // GHL answers { "2026-12-01": { slots: [iso, ...] }, ..., traceId }
  const days = {};
  for (const [day, v] of Object.entries(data)) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(day) && v?.slots?.length) days[day] = v.slots;
  }
  return days;
}

const clean = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

export default async (req) => {
  if (!process.env.GHL_API_KEY) {
    console.log('GHL_API_KEY not set — booking is off, the page will say to call.');
    return json({ days: {}, off: true }, req.method === 'GET' ? 200 : 503);
  }

  try {
    const calId = await calendarId();

    if (req.method === 'GET') return json({ days: await openSlots(calId) });
    if (req.method !== 'POST') return json({ error: 'method' }, 405);

    const b = await req.json().catch(() => ({}));
    if (b.company) return json({ ok: true });               // honeypot: pretend, book nothing

    const name = clean(b.name, 80);
    const phone = clean(b.phone, 30);
    const email = clean(b.email, 120);
    const address = clean(b.address, 160);
    const job = clean(b.job, 60);
    const notes = clean(b.notes, 1000);
    const check = clean(b.check, 300);   // the page's quick check: job, town, property, when
    const start = clean(b.start, 40);

    if (!name || phone.replace(/\D/g, '').length < 10 || !address || !start) {
      return json({ error: 'missing' }, 400);
    }
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: 'email' }, 400);
    // Jaimen, 2026-12-04: every booking says what the problem is, in a few sentences,
    // so Danny can say yes or no from the text alone.
    if (notes.length < 30) return json({ error: 'details' }, 400);
    const held = process.env.HELD_BOOKINGS === 'on';

    // Only a time GHL itself offered right now. GHL checks again on create.
    const days = await openSlots(calId);
    if (!Object.values(days).flat().includes(start)) return json({ error: 'taken' }, 409);

    const up = await ghl('/contacts/upsert', {
      method: 'POST',
      body: JSON.stringify({
        locationId: LOCATION_ID,
        name,
        phone,
        ...(email && { email }),
        address1: address,
        source: 'dkelectricllc.com booking page',
        tags: ['website booking', ...(b.sms_consent === true ? ['sms consent'] : [])],
      }),
    });
    const { contact } = up;
    await noTextsUnlessAsked(up, b.sms_consent === true);

    // Same answers as a contact note, so Danny sees them from the contact too.
    if (check) {
      await ghl(`/contacts/${contact.id}/notes`, { method: 'POST', body: JSON.stringify({ body: 'Website booking quick check: ' + check }) })
        .catch((e) => console.log('Quick-check note not added:', e.message));
    }

    const startMs = Date.parse(start);
    const appt = await ghl('/calendars/events/appointments', {
      method: 'POST',
      body: JSON.stringify({
        locationId: LOCATION_ID,
        calendarId: calId,
        contactId: contact.id,
        startTime: start,
        endTime: new Date(startMs + 60 * 60e3).toISOString(),
        title: `Estimate visit — ${name}${job ? ' — ' + job : ''}`,
        appointmentStatus: held ? 'new' : 'confirmed',
        address,
        description: [job && 'Job: ' + job, check && 'Quick check: ' + check, 'Problem: ' + notes, 'Phone: ' + phone, email && 'Email: ' + email]
          .filter(Boolean)
          .join('\n'),
      }),
    });

    // Put the job in "Booked" on the KEEN | Leads pipeline. The visit is already
    // on the calendar, so a failure here is logged, never shown to the customer.
    try {
      const { pipelines = [] } = await ghl(`/opportunities/pipelines?locationId=${LOCATION_ID}`);
      const pipe = pipelines.find((p) => p.name === PIPELINE_NAME);
      const stage = pipe?.stages?.find((st) => st.name === STAGE_NAME);
      if (!stage) throw new Error(`Stage "${STAGE_NAME}" in "${PIPELINE_NAME}" not found`);
      await ghl('/opportunities/upsert', {
        method: 'POST',
        body: JSON.stringify({
          locationId: LOCATION_ID,
          pipelineId: pipe.id,
          pipelineStageId: stage.id,
          contactId: contact.id,
          name: `${name}${job ? ' — ' + job : ''}`,
          status: 'open',
        }),
      });
    } catch (e) {
      console.log('Booked, but pipeline stage not set:', e.message);
    }

    return json({ ok: true, held, id: appt.id || appt.event?.id || null });
  } catch (e) {
    console.log('Booking error:', e.message);
    return json({ error: 'ghl' }, 502);
  }
};
