/* Google Analytics 4 for dkelectricllc.com (Jaimen, 2026-12-18).
 * Counts visits, taps on a phone number (click_to_call), and sent booking /
 * contact forms (generate_lead, fired from book.js and the contact pages).
 * One file so the ID lives in one place. */
(function () {
  var ID = 'G-CBMKC1G3FD';
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { dataLayer.push(arguments); };
  gtag('js', new Date());
  gtag('config', ID);
  var s = document.createElement('script');
  s.async = true;
  s.src = 'https://www.googletagmanager.com/gtag/js?id=' + ID;
  document.head.appendChild(s);
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href^="tel:"]');
    if (a) gtag('event', 'click_to_call', { link_url: a.getAttribute('href') });
  });
})();
