/* Booking page script, shared by /book and /es/reservar.
 * Talks only to this site: /api/book (the Netlify function) and / (the contact
 * form, so Danny gets his usual email for every booking). Stores nothing in the
 * browser — no cookies, no localStorage.
 */
(() => {
  const es = document.documentElement.lang === 'es';
  const T = es ? {
    loading: 'Buscando horarios…',
    none: 'No hay horarios abiertos en línea ahora. Llame al 331-230-5878 y le damos uno, o ',
    noneLink: 'déjenos un mensaje', noneHref: '/es/contacto',
    pickDay: 'Elija un día primero.',
    pickTime: 'Elija una hora.',
    sending: 'Reservando…',
    taken: 'Alguien acaba de tomar esa hora. Elija otra.',
    bad: 'Revise su nombre, un teléfono de 10 dígitos y la dirección.',
    booked: 'Listo. Su visita está reservada:',
    bookedNote: 'No enviamos confirmación por mensaje de texto. Guarde esta hora. ¿Necesita cambiarla? Llame al 331-230-5878.',
    held: 'Recibimos su solicitud, pero no pudimos apartar la hora en línea.',
    heldNote: 'Dany le llamará para confirmar la hora. ¿Prisa? Llame al 331-230-5878.',
    fail: 'Algo salió mal. Por favor llame al 331-230-5878.',
  } : {
    loading: 'Finding open times…',
    none: 'No open times online right now. Call 331-230-5878 and we’ll give you one, or ',
    noneLink: 'send us a message', noneHref: '/contact',
    pickDay: 'Pick a day first.',
    pickTime: 'Pick a time.',
    sending: 'Booking…',
    taken: 'Someone just took that time. Pick another.',
    bad: 'Check your name, a 10-digit phone number, and the address.',
    booked: 'Done. Your visit is booked:',
    bookedNote: 'We don’t send a text confirmation. Save this time. Need to change it? Call 331-230-5878.',
    held: 'We got your request, but couldn’t lock in the time online.',
    heldNote: 'Dany will call you to confirm a time. In a hurry? Call 331-230-5878.',
    fail: 'Something went wrong. Please call 331-230-5878.',
  };
  const loc = es ? 'es-US' : 'en-US';
  const TZ = 'America/Chicago';
  const dayFmt = new Intl.DateTimeFormat(loc, { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric' });
  const timeFmt = new Intl.DateTimeFormat(loc, { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
  const fullFmt = new Intl.DateTimeFormat(loc, { timeZone: TZ, weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });

  const $ = (id) => document.getElementById(id);
  const form = $('book-form'), daysEl = $('book-days'), timesEl = $('book-times'), msg = $('book-msg');
  if (!form) return;
  let days = {}, start = '';

  const say = (t, isErr) => { msg.textContent = t; msg.classList.toggle('book__msg--err', !!isErr); };

  function chip(label, onPick, group) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'slot';
    b.textContent = label;
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => {
      group.querySelectorAll('.slot').forEach((x) => x.setAttribute('aria-pressed', 'false'));
      b.setAttribute('aria-pressed', 'true');
      onPick();
    });
    return b;
  }

  function showTimes(day) {
    start = '';
    timesEl.replaceChildren(...days[day].map((iso) => chip(timeFmt.format(new Date(iso)), () => { start = iso; say(''); }, timesEl)));
    $('book-times-wrap').hidden = false;
  }

  async function load() {
    say(T.loading);
    daysEl.replaceChildren();
    $('book-times-wrap').hidden = true;
    start = '';
    try {
      const r = await fetch('/api/book', { headers: { Accept: 'application/json' } });
      days = (await r.json()).days || {};
    } catch { days = {}; }
    const keys = Object.keys(days).sort();
    if (!keys.length) {
      // Nothing to book: hide the form so nobody fills it in for nothing.
      [...form.children].forEach((el) => { if (el !== msg) el.style.display = 'none'; });
      say(T.none, true);
      const a = document.createElement('a');
      a.href = T.noneHref;
      a.textContent = T.noneLink;
      msg.append(a, '.');
      return;
    }
    say('');
    // Noon on the day keeps the label right whatever the visitor's own clock says.
    daysEl.replaceChildren(...keys.map((d) => chip(dayFmt.format(new Date(d + 'T12:00:00-06:00')), () => showTimes(d), daysEl)));
  }

  // The contact form Netlify already knows. Same email to Danny, same text alert.
  function sendLead(d, status) {
    const q = new URLSearchParams(location.search);
    const utm = ['utm_source', 'utm_medium', 'utm_campaign', 'gclid'].map((k) => q.get(k) ? k + '=' + q.get(k) : null).filter(Boolean).join(' ');
    const when = d.start ? fullFmt.format(new Date(d.start)) : '';
    const body = new URLSearchParams({
      'form-name': 'contact',
      name: d.name, phone: d.phone, email: d.email, service: d.service,
      message: `${status}: ${when}\nAddress: ${d.address}${d.notes ? '\n' + d.notes : ''}`,
      page: location.pathname,
      'came-from': document.referrer || 'typed in or bookmarked',
      campaign: utm,
    });
    return fetch('/', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body }).then((r) => r.ok, () => false);
  }

  function done(title, when, note) {
    form.hidden = true;
    $('book-done-title').textContent = title;
    $('book-done-when').textContent = when;
    $('book-done-note').textContent = note;
    $('book-done').hidden = false;
    $('book-done').focus();
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!daysEl.querySelector('[aria-pressed="true"]')) return say(T.pickDay, true);
    if (!start) return say(T.pickTime, true);
    const f = new FormData(form);
    const svc = form.querySelector('#bk-job');
    const d = {
      name: f.get('name').trim(), phone: f.get('phone').trim(), email: f.get('email').trim(),
      address: f.get('address').trim(), service: f.get('job'), job: svc.options[svc.selectedIndex]?.text || '',
      notes: f.get('notes').trim(), company: f.get('company'), start,
    };
    if (!d.name || d.phone.replace(/\D/g, '').length < 10 || !d.address) return say(T.bad, true);

    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    say(T.sending);
    let r;
    try { r = await fetch('/api/book', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) }); }
    catch { r = null; }
    btn.disabled = false;

    if (r && r.status === 409) { await load(); return say(T.taken, true); }
    if (r && r.status === 400) return say(T.bad, true);
    if (d.company) return done(T.booked, '', '');               // bot: say nothing useful

    if (r && r.ok) {
      sendLead(d, 'BOOKED ONLINE');
      return done(T.booked, fullFmt.format(new Date(start)), T.bookedNote);
    }
    // GHL didn't take it. Never lose the lead: it still goes to Danny by email.
    const sent = await sendLead(d, 'NOT BOOKED - CALL TO CONFIRM. Wanted');
    if (sent) return done(T.held, fullFmt.format(new Date(start)), T.heldNote);
    say(T.fail, true);
  });

  load();
})();
