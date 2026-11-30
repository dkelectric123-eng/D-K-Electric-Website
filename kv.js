/*
  Visit counter for D&K Electric's results on keenversion.com.
  No cookies, nothing saved in the browser, nothing about the visitor sent:
  only the page and what kind of site sent them (Google search, Facebook, typed
  the address...). Moving between our own pages is not a new visit, so it is
  not sent. Privacy page: /privacy (es: /es/privacidad).
*/
(function () {
  try {
    if (!/(^|\.)dkelectricllc\.com$/.test(location.hostname)) return // previews and local copies don't count
    var ref = document.referrer ? new URL(document.referrer).hostname.replace(/^www\./, '') : ''
    if (ref === location.hostname.replace(/^www\./, '')) return
    var q = new URLSearchParams(location.search)
    var click = ['gclid', 'wbraid', 'gbraid', 'fbclid', 'msclkid'].filter(function (k) { return q.has(k) })[0] || null
    var body = JSON.stringify({
      path: location.pathname, ref: ref || null, click: click,
      source: q.get('utm_source'), medium: q.get('utm_medium'), campaign: q.get('utm_campaign')
    })
    if (navigator.sendBeacon) navigator.sendBeacon('https://keenversion.com/api/public/client-visit', body)
  } catch (e) { /* a counter must never break the page */ }
})()
