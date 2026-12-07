/* Danny's YES / NO on a held booking: /api/approve
 *
 * Jaimen, 2026-12-04: every booking waits for Danny. GoHighLevel texts him the
 * request with two links:
 *
 *   https://dkelectricllc.com/api/approve?c={{contact.id}}&a=yes&k=APPROVE_KEY
 *   https://dkelectricllc.com/api/approve?c={{contact.id}}&a=no&k=APPROVE_KEY
 *
 * GET only shows the request and one big button. The change happens on the POST
 * from that button, because phones open links on their own to draw a preview,
 * and a preview must never approve a job.
 *
 * YES → appointment "confirmed", NO → "cancelled". GoHighLevel workflows watch
 * those statuses and text the customer, so the outcome text lives in GHL with
 * the rest of Danny's texts.
 *
 * Needs on the Netlify site: GHL_API_KEY (already there) and APPROVE_KEY, a long
 * random string that also sits in the GHL workflow's text. Without APPROVE_KEY
 * every request is refused.
 *
 * ponytail: one shared key for all links, not a key per booking. A forwarded
 * text could approve that customer's held time and nothing else, and only while
 * it is still on hold. Per-booking signatures if that ever matters.
 */
import { timingSafeEqual } from 'node:crypto';

const API = 'https://services.leadconnectorhq.com';
const TZ = 'America/Chicago';

export const config = {
  path: '/api/approve',
  rateLimit: { windowLimit: 30, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};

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

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const when = (iso) =>
  new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(iso));

const keyOk = (k) => {
  const want = process.env.APPROVE_KEY || '';
  const a = Buffer.from(String(k || '')), b = Buffer.from(want);
  return want.length >= 16 && a.length === b.length && timingSafeEqual(a, b);
};

function page(title, body, status = 200) {
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title>
<style>body{margin:0;background:#0A0F17;color:#B9C6D6;font:17px/1.5 system-ui,sans-serif}main{max-width:520px;margin:0 auto;padding:32px 20px}h1{color:#EEF2F7;font-size:24px;line-height:1.2;margin:0 0 16px}
.card{background:#13233A;border:1px solid #1C3356;border-radius:2px;padding:16px;margin:0 0 20px;white-space:pre-wrap}button{width:100%;min-height:56px;border:0;border-radius:2px;font:700 18px system-ui,sans-serif;cursor:pointer}
.yes{background:#FFC21A;color:#0A0F17}.no{background:#EEF2F7;color:#0A0F17}small{color:#8EA0B6}</style></head><body><main>${body}</main></body></html>`,
    { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } },
  );
}

// The contact's held (status "new") appointments, soonest first.
async function heldFor(contactId) {
  const { events = [] } = await ghl(`/contacts/${encodeURIComponent(contactId)}/appointments`);
  return events
    // GHL spells it "appoinmentStatus" in some responses; take whichever is there.
    .filter((e) => (e.appointmentStatus || e.appoinmentStatus || e.status) === 'new' && !e.deleted)
    .sort((x, y) => Date.parse(x.startTime) - Date.parse(y.startTime));
}

export default async (req) => {
  if (!process.env.GHL_API_KEY) return page('Not set up', '<h1>Not set up yet.</h1>', 503);
  const url = new URL(req.url);
  const form = req.method === 'POST' ? new URLSearchParams(await req.text()) : url.searchParams;
  const c = form.get('c'), a = form.get('a'), k = form.get('k');
  if (!keyOk(k) || !c || !['yes', 'no'].includes(a)) return page('Link not valid', '<h1>This link isn’t valid.</h1><p>Call or text Jaimen.</p>', 403);

  try {
    const held = await heldFor(c);
    if (!held.length) return page('Already handled', '<h1>Already handled.</h1><p>This request was already answered, or the time was moved. Nothing changed.</p>');
    const appt = held[0];
    const yes = a === 'yes';

    if (req.method !== 'POST') {
      return page(yes ? 'Confirm this job?' : 'Turn this one down?', `
<h1>${yes ? 'Book this job?' : 'Turn this one down?'}</h1>
<div class="card"><strong>${esc(when(appt.startTime))}</strong>\n${esc(appt.title)}\n\n${esc(appt.notes || appt.description || '')}</div>
<form method="post"><input type="hidden" name="c" value="${esc(c)}"><input type="hidden" name="a" value="${esc(a)}"><input type="hidden" name="k" value="${esc(k)}">
<button class="${yes ? 'yes' : 'no'}" type="submit">${yes ? 'YES, book it' : 'NO, can’t take it'}</button></form>
<p><small>If they agreed to texts, they get one either way. If not, give them a call.</small></p>`);
    }

    await ghl(`/calendars/events/appointments/${encodeURIComponent(appt.id)}`, {
      method: 'PUT',
      body: JSON.stringify({ calendarId: appt.calendarId, appointmentStatus: yes ? 'confirmed' : 'cancelled' }),
    });
    return page('Done', yes
      ? `<h1>Booked. ✅</h1><p>${esc(when(appt.startTime))}. If they agreed to texts, they get one saying it’s confirmed. If not, give them a call.</p>`
      : `<h1>Turned down.</h1><p>The time is free again. Give them a call to find another time. (If they agreed to texts, they also get one saying you’ll call.)</p>`);
  } catch (e) {
    console.log('Approve error:', e.message);
    return page('Something went wrong', '<h1>That didn’t go through.</h1><p>Nothing changed. Try again, or call the customer.</p>', 502);
  }
};
