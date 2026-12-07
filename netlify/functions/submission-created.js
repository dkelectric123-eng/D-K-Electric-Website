/* Texts Danny when someone fills in the contact form, and puts the lead in GoHighLevel.
 *
 * Netlify calls this automatically on every form submission — the filename is
 * the trigger, nothing needs wiring up.
 *
 * Why this exists: carrier email-to-SMS gateways (vtext, txt.att.net,
 * tmomail.net) were tried first because they are free. All three were live for
 * a test submission on 2026-09-26 and none delivered. Carriers now filter mail
 * from hosting providers, which is what Netlify is. This route does not depend
 * on their goodwill.
 *
 * Needs four environment variables on the Netlify site. Without them it does
 * nothing and says so in the log — a missing variable must never break a form
 * submission, because the lead matters more than the alert:
 *
 *   TWILIO_ACCOUNT_SID   from the Twilio console
 *   TWILIO_AUTH_TOKEN    from the Twilio console  (secret)
 *   TWILIO_FROM          the Twilio number, E.164, e.g. +16305551234
 *   ALERT_TO             where the text goes, E.164, e.g. +16304860146
 *
 * And, for GoHighLevel, the same key the booking page already uses:
 *
 *   GHL_API_KEY          Private Integration token for Danny's sub-account (secret)
 *
 * With it, every form lead becomes a contact (tag "website form") and an
 * opportunity in the first stage of KEEN | Leads, so GoHighLevel's own
 * workflows can text, email or notify Danny on whatever channel he connects.
 * Bookings are skipped here: /api/book already put those in GoHighLevel.
 */

const GHL = 'https://services.leadconnectorhq.com';
const LOCATION_ID = 'wtr1yGZ6A2voCEVC5Ma9';
const PIPELINE_NAME = 'KEEN | Leads';
const NEW_STAGE = 'New Lead'; // falls back to the pipeline's first stage if not named this

async function ghl(path, init = {}) {
  const res = await fetch(GHL + path, {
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

// Exported for the self-check in tools/ — returns null when the lead should not go to GHL.
export function ghlLead(d) {
  const clean = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  if (/^BOOKED ONLINE/.test(String(d.message || ''))) return null; // already in GHL via /api/book
  const name = clean(d.name, 80), phone = clean(d.phone, 30), email = clean(d.email, 120);
  if (!name || (!phone && !email)) return null;
  return {
    contact: {
      locationId: LOCATION_ID, name,
      ...(phone && { phone }), ...(email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) && { email }),
      source: 'dkelectricllc.com ' + (clean(d.page, 80) || 'contact form'),
      // Texts only go to people who ticked the optional box (carriers require it).
      tags: ['website form', ...(d.sms_consent === 'yes' ? ['sms consent'] : [])],
    },
    title: name + (d.service ? ' — ' + clean(d.service, 60) : ''),
    note: [d.service && 'Job: ' + clean(d.service, 60), clean(d.message, 1500), d.page && 'Page: ' + clean(d.page, 120), d['came-from'] && 'Came from: ' + clean(d['came-from'], 200), d.campaign && 'Campaign: ' + clean(d.campaign, 200)].filter(Boolean).join('\n'),
  };
}

async function sendToGhl(d) {
  if (!process.env.GHL_API_KEY) return console.log('GHL_API_KEY not set — lead not sent to GoHighLevel.');
  const lead = ghlLead(d);
  if (!lead) return console.log('Not sent to GoHighLevel (booking copy, or no name and contact).');
  try {
    const up = await ghl('/contacts/upsert', { method: 'POST', body: JSON.stringify(lead.contact) });
    const { contact } = up;
    await noTextsUnlessAsked(up, d.sms_consent === 'yes');
    if (lead.note) await ghl(`/contacts/${contact.id}/notes`, { method: 'POST', body: JSON.stringify({ body: lead.note }) }).catch((e) => console.log('Note not added:', e.message));
    const { pipelines = [] } = await ghl(`/opportunities/pipelines?locationId=${LOCATION_ID}`);
    const pipe = pipelines.find((p) => p.name === PIPELINE_NAME);
    const stage = pipe?.stages?.find((st) => st.name === NEW_STAGE) || pipe?.stages?.[0];
    if (!stage) throw new Error(`Pipeline "${PIPELINE_NAME}" not found`);
    await ghl('/opportunities/upsert', {
      method: 'POST',
      body: JSON.stringify({ locationId: LOCATION_ID, pipelineId: pipe.id, pipelineStageId: stage.id, contactId: contact.id, name: lead.title, status: 'open' }),
    });
    console.log('Lead added to GoHighLevel.');
  } catch (e) {
    console.log('GoHighLevel step failed (the submission is still saved):', e.message);
  }
}
export default async (req) => {
  let d = {};
  try {
    const body = await req.json();
    d = body.payload?.data || body.data || {};
  } catch (e) {
    console.log('Could not read the submission payload:', e.message);
    return new Response('ok');
  }

  await Promise.all([sendToGhl(d), sendText(d)]); // neither can throw: the lead matters more than the alert
  return new Response('ok');
};

async function sendText(d) {
  const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM, ALERT_TO } = process.env;
  if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_FROM || !ALERT_TO) {
    return console.log('Twilio env vars not set — no text sent. The submission is still saved.');
  }

  // Everything Danny needs to act without opening anything else.
  const lines = [
    'NEW LEAD — D&K Electric',
    [d.name, d.phone].filter(Boolean).join(' · '),
    d.service ? 'Job: ' + d.service : null,
    d.message ? String(d.message).replace(/\s+/g, ' ').slice(0, 220) : null,
    d.page ? 'From: ' + d.page : null,
    d.email || null,
  ].filter(Boolean);

  const params = new URLSearchParams({
    To: ALERT_TO,
    From: TWILIO_FROM,
    Body: lines.join('\n'),
  });

  try {
    const res = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID}/Messages.json`,
      {
        method: 'POST',
        headers: {
          Authorization: 'Basic ' + Buffer.from(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`).toString('base64'),
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
      }
    );
    console.log(res.ok ? 'Text sent.' : 'Twilio rejected it: ' + res.status + ' ' + (await res.text()).slice(0, 300));
  } catch (e) {
    console.log('Could not reach Twilio:', e.message);
  }
}
