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
    details: 'Cuéntenos el problema en unas frases (al menos 30 letras).',
    heldTitle: 'Solicitud enviada. Apartamos esta hora:',
    heldWait: 'Danny revisa su solicitud y le manda un texto para confirmar. ¿Necesita cambiarla? Llame al 331-230-5878.',
    booked: 'Listo. Su visita está reservada:',
    bookedNote: 'No enviamos confirmación por mensaje de texto. Guarde esta hora. ¿Necesita cambiarla? Llame al 331-230-5878.',
    held: 'Recibimos su solicitud, pero no pudimos apartar la hora en línea.',
    heldNote: 'Danny le llamará para confirmar la hora. ¿Prisa? Llame al 331-230-5878.',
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
    details: 'Tell us about the problem in a few sentences (at least 30 letters).',
    heldTitle: 'Request sent. We’re holding this time:',
    heldWait: 'Danny reads your request and texts you to confirm. Need to change it? Call 331-230-5878.',
    booked: 'Done. Your visit is booked:',
    bookedNote: 'We don’t send a text confirmation. Save this time. Need to change it? Call 331-230-5878.',
    held: 'We got your request, but couldn’t lock in the time online.',
    heldNote: 'Danny will call you to confirm a time. In a hurry? Call 331-230-5878.',
    fail: 'Something went wrong. Please call 331-230-5878.',
  };

  // The quick check before any times show. Fewer tire kickers, and the answers go to Danny
  // with the booking. A "stop" answer shows a useful next step instead of the calendar.
  // Towns come from tools/area_map.py (the service-area map) — keep the two in step.
  const CALL = '331-230-5878';
  const STOP = es ? {
    emergency: ['Para una emergencia no reserve en línea. Llame ahora.', 'Si hay fuego o alguien está en peligro, llame primero al 911.'],
    chicago: ['Vamos a Chicago cuando el trabajo lo requiere. Llámenos y cuéntenos del trabajo.', ''],
    outside: ['Lo sentimos, ese lugar está fuera de nuestra zona. Trabajamos en los condados de Kane y DuPage.', '¿Está cerca del límite? Llame y pregunte.'],
    owner: ['Necesitamos el permiso del dueño antes de trabajar en una propiedad.', 'Pídale permiso al dueño primero, o que él reserve la visita. ¿Preguntas? Llámenos.'],
  } : {
    emergency: ['Don’t book an emergency online. Call now.', 'If there’s fire or anyone is in danger, call 911 first.'],
    chicago: ['We go into Chicago when the job calls for it. Call and tell us about the job.', ''],
    outside: ['Sorry, that’s outside our area. We work in Kane and DuPage County.', 'Close to the line? Call and ask.'],
    owner: ['We need the owner’s OK before we work on a property.', 'Ask the owner first, or have them book the visit. Questions? Give us a call.'],
  };
  const QS = [
    { key: 'job', legend: es ? '1. ¿Qué trabajo es?' : '1. What’s the job?', opts: es ? [
      ['Algo no funciona', 'troubleshooting'], ['Cargador EV', 'ev-charger'], ['Panel', 'panel-upgrade'],
      ['Cableado, luces, tomacorrientes', 'residential'], ['Comercial', 'commercial'], ['Industrial', 'industrial'],
      ['Otro', 'other'], ['Emergencia: chispas, olor a quemado, sin luz', 'emergency', 'emergency'],
    ] : [
      ['Something stopped working', 'troubleshooting'], ['EV charger', 'ev-charger'], ['Panel upgrade', 'panel-upgrade'],
      ['Wiring, lights, outlets', 'residential'], ['Commercial', 'commercial'], ['Industrial', 'industrial'],
      ['Something else', 'other'], ['Emergency: sparks, burning smell, no power', 'emergency', 'emergency'],
    ] },
    { key: 'town', legend: es ? '2. ¿Dónde es el trabajo?' : '2. Where’s the job?', opts: [
      'Batavia', 'Geneva', 'St. Charles', 'Aurora', 'North Aurora', 'Elgin', 'South Elgin', 'Warrenville',
      'Naperville', 'Wheaton', 'Lisle', 'Downers Grove',
    ].map((t) => [t, t]).concat(es ? [
      ['Otro pueblo de Kane o DuPage', 'other Kane/DuPage'], ['Chicago', 'Chicago', 'chicago'], ['En otro lugar', 'outside', 'outside'],
    ] : [
      ['Another Kane or DuPage town', 'other Kane/DuPage'], ['Chicago', 'Chicago', 'chicago'], ['Somewhere else', 'outside', 'outside'],
    ]) },
    { key: 'owner', legend: es ? '3. ¿Es su propiedad?' : '3. Is it your property?', opts: es ? [
      ['Soy el dueño', 'owner'], ['Rento y el dueño está de acuerdo', 'renter, owner OK'], ['La administro por el dueño', 'manager'],
      ['Rento y no he preguntado', 'renter, not asked', 'owner'],
    ] : [
      ['I own it', 'owner'], ['I rent, and the owner says OK', 'renter, owner OK'], ['I manage it for the owner', 'manager'],
      ['I rent, haven’t asked yet', 'renter, not asked', 'owner'],
    ] },
    { key: 'when', legend: es ? '4. ¿Para cuándo?' : '4. When do you need it?', opts: es ? [
      ['Lo antes posible', 'ASAP'], ['En las próximas semanas', 'next few weeks'], ['En un mes o más', 'a month or more'], ['Solo comparando precios', 'just getting prices'],
    ] : [
      ['As soon as possible', 'ASAP'], ['In the next few weeks', 'next few weeks'], ['A month or more out', 'a month or more'], ['Just getting prices', 'just getting prices'],
    ] },
  ];
  const ans = {};                       // key -> { label, val, stop }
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
      [...rest.children].forEach((el) => { if (el !== msg) el.style.display = 'none'; });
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

  // Draw the four questions. Each shows once the one before it is answered; a stop answer
  // shows a next step under it and keeps the calendar hidden. Changing an answer is one tap.
  const qWrap = $('book-q'), rest = $('book-rest');
  let loaded = false;
  const qEls = QS.map((q) => {
    const fs = document.createElement('fieldset');
    fs.className = 'book__step';
    const lg = document.createElement('legend');
    lg.className = 'form-label';
    lg.textContent = q.legend;
    const box = document.createElement('div');
    box.className = 'slots';
    const stop = document.createElement('div');
    stop.className = 'book__stop';
    stop.setAttribute('role', 'status');
    stop.hidden = true;
    box.append(...q.opts.map(([label, val, why]) => chip(label, () => { ans[q.key] = { label, val, stop: why }; refresh(); }, box)));
    fs.append(lg, box, stop);
    qWrap.append(fs);
    return { fs, stop };
  });

  function refresh() {
    let open = true;                    // every question so far answered, none stopped
    QS.forEach((q, i) => {
      const { fs, stop } = qEls[i];
      fs.hidden = !open;
      const a = ans[q.key];
      const why = open && a && a.stop;
      stop.hidden = !why;
      if (why) {
        const [line1, line2] = STOP[why];
        const call = document.createElement('a');
        call.className = 'btn btn--primary btn--lg';
        call.href = 'tel:3312305878';
        call.textContent = (es ? 'Llamar al ' : 'Call ') + CALL;
        const p1 = document.createElement('p'); p1.textContent = line1;
        const p2 = document.createElement('p'); p2.textContent = line2;
        stop.replaceChildren(p1, call, ...(line2 ? [p2] : []));
      }
      if (!a || why) open = false;
    });
    rest.hidden = !open;
    if (open && !loaded) { loaded = true; load(); }
  }

  // One line for Danny: what they told the quick check.
  const checkLine = () => QS.map((q) => (es ? { job: 'Trabajo', town: 'Pueblo', owner: 'Propiedad', when: 'Cuándo' } : { job: 'Job', town: 'Town', owner: 'Property', when: 'When' })[q.key] + ': ' + ans[q.key].val).join(' · ');

  // The contact form Netlify already knows. Same email to Danny, same text alert.
  function sendLead(d, status) {
    const q = new URLSearchParams(location.search);
    const utm = ['utm_source', 'utm_medium', 'utm_campaign', 'gclid'].map((k) => q.get(k) ? k + '=' + q.get(k) : null).filter(Boolean).join(' ');
    const when = d.start ? fullFmt.format(new Date(d.start)) : '';
    const body = new URLSearchParams({
      'form-name': 'contact',
      name: d.name, phone: d.phone, email: d.email, service: d.service,
      message: `${status}: ${when}\nAddress: ${d.address}\nQuick check: ${d.check}${d.notes ? '\n' + d.notes : ''}`,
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
    const d = {
      name: f.get('name').trim(), phone: f.get('phone').trim(), email: f.get('email').trim(),
      address: f.get('address').trim(), service: ans.job.val, job: ans.job.label,
      notes: f.get('notes').trim(), company: f.get('company'), start, check: checkLine(),
      sms_consent: f.get('sms_consent') === 'yes',
    };
    if (!d.name || d.phone.replace(/\D/g, '').length < 10 || !d.address) return say(T.bad, true);
    if (d.notes.length < 30) { form.querySelector('#bk-notes').focus(); return say(T.details, true); }

    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    say(T.sending);
    let r;
    try { r = await fetch('/api/book', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) }); }
    catch { r = null; }
    btn.disabled = false;

    if (r && r.status === 409) { await load(); return say(T.taken, true); }
    if (r && r.status === 400) {
      const err = await r.json().catch(() => ({}));
      return say(err.error === 'details' ? T.details : T.bad, true);
    }
    if (d.company) return done(T.booked, '', '');               // bot: say nothing useful

    if (r && r.ok) {
      if (window.gtag) gtag('event', 'generate_lead', { form: 'booking' });
      const res = await r.json().catch(() => ({}));
      sendLead(d, res.held ? 'HELD ONLINE - DANNY TO APPROVE' : 'BOOKED ONLINE');
      return res.held
        ? done(T.heldTitle, fullFmt.format(new Date(start)), T.heldWait)
        : done(T.booked, fullFmt.format(new Date(start)), T.bookedNote);
    }
    // GHL didn't take it. Never lose the lead: it still goes to Danny by email.
    const sent = await sendLead(d, 'NOT BOOKED - CALL TO CONFIRM. Wanted');
    if (sent && window.gtag) gtag('event', 'generate_lead', { form: 'booking' });
    if (sent) return done(T.held, fullFmt.format(new Date(start)), T.heldNote);
    say(T.fail, true);
  });

  refresh();
})();
