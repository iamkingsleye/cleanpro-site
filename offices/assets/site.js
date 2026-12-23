(function () {
  'use strict';
  var cfg = window.CLEANPRO_TRACKING || {};
  var trackingOn = !!(cfg.ga4Id || cfg.adsId);
  var CONSENT_KEY = 'cleanpro-consent';
  var LEAD_KEY = 'cleanpro-lead';
  var CLICK_KEY = 'cleanpro-ad-click';
  var AD_PARAMS = ['gclid', 'gbraid', 'wbraid', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'];

  // Storage can throw in private browsing or when blocked.
  function read(store, key) { try { return window[store].getItem(key); } catch (e) { return null; } }
  function write(store, key, value) { try { window[store].setItem(key, value); } catch (e) {} }
  function remove(store, key) { try { window[store].removeItem(key); } catch (e) {} }

  var loaded = false;
  function consented() { return trackingOn && read('localStorage', CONSENT_KEY) === 'granted'; }
  function gtag() { window.dataLayer.push(arguments); }

  function loadGoogle() {
    if (loaded) return;
    loaded = true;
    window.dataLayer = window.dataLayer || [];
    gtag('consent', 'default', {
      ad_storage: 'granted', ad_user_data: 'granted', ad_personalization: 'granted', analytics_storage: 'granted'
    });
    gtag('js', new Date());
    if (cfg.ga4Id) gtag('config', cfg.ga4Id);
    if (cfg.adsId) gtag('config', cfg.adsId);
    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(cfg.ga4Id || cfg.adsId);
    document.head.appendChild(s);
  }

  function track(event, params, label) {
    if (!loaded) return;
    if (cfg.ga4Id) gtag('event', event, Object.assign({ send_to: cfg.ga4Id }, params));
    if (cfg.adsId && label) gtag('event', 'conversion', { send_to: cfg.adsId + '/' + label });
  }

  // Ad click details from the URL; remembered between pages only with consent.
  function adClick() {
    var q = new URLSearchParams(location.search), found = {};
    AD_PARAMS.forEach(function (k) { if (q.get(k)) found[k] = q.get(k).slice(0, 300); });
    if (Object.keys(found).length) return found;
    try { return consented() ? JSON.parse(read('sessionStorage', CLICK_KEY)) || {} : {}; } catch (e) { return {}; }
  }
  var click = adClick();

  function onConsent() {
    loadGoogle();
    if (Object.keys(click).length) write('sessionStorage', CLICK_KEY, JSON.stringify(click));
  }

  function clearTracking() {
    remove('sessionStorage', CLICK_KEY);
    var parts = location.hostname.split('.');
    document.cookie.split(';').forEach(function (c) {
      var name = c.split('=')[0].trim();
      if (!/^(_ga|_gcl)/.test(name)) return;
      var expire = name + '=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
      document.cookie = expire;
      for (var i = 0; i < parts.length - 1; i++) document.cookie = expire + '; domain=.' + parts.slice(i).join('.');
    });
  }

  function showBanner() {
    if (document.querySelector('.consent')) return;
    var box = document.createElement('div');
    box.className = 'consent';
    box.setAttribute('role', 'region');
    box.setAttribute('aria-label', 'Cookie choice');
    box.innerHTML = '<p>We\'d like to use Google cookies to see which adverts lead to enquiries. They only load if you accept. <a href="privacy.html">Privacy &amp; cookies</a></p>' +
      '<div class="consent-actions"><button type="button" class="btn btn-dark" data-choice="denied">Reject</button>' +
      '<button type="button" class="btn btn-dark" data-choice="granted">Accept</button></div>';
    box.addEventListener('click', function (e) {
      var choice = e.target.getAttribute('data-choice');
      if (!choice) return;
      write('localStorage', CONSENT_KEY, choice);
      box.remove();
      if (choice === 'granted') { onConsent(); return; }
      clearTracking();
      if (loaded) location.reload();
    });
    document.body.appendChild(box);
  }

  if (trackingOn) {
    document.querySelectorAll('[data-cookie-settings]').forEach(function (b) {
      b.hidden = false;
      b.addEventListener('click', showBanner);
    });
    if (consented()) onConsent();
    else if (read('localStorage', CONSENT_KEY) !== 'denied') showBanner();
  }

  document.querySelectorAll('form[data-lead-form]').forEach(function (form) {
    function hidden(name, value) {
      var i = form.querySelector('input[type="hidden"][name="' + name + '"]') || document.createElement('input');
      i.type = 'hidden'; i.name = name; i.value = value;
      form.appendChild(i);
    }
    hidden('_next', new URL('thank-you.html', location.href).href.split(/[?#]/)[0]);
    hidden('Page', form.dataset.leadForm);
    Object.keys(click).forEach(function (k) { hidden(k, click[k]); });
    form.addEventListener('submit', function () { write('sessionStorage', LEAD_KEY, form.dataset.leadForm); });
  });

  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href^="tel:"]');
    if (a) track('phone_click', {}, cfg.callLabel);
  });

  // Count a lead once, and only after a real form submission.
  if (/\/thank-you(\.html)?$/.test(location.pathname)) {
    var lead = read('sessionStorage', LEAD_KEY);
    if (lead) {
      remove('sessionStorage', LEAD_KEY);
      track('generate_lead', { form: lead }, cfg.leadLabel);
    }
  }

  var yr = document.getElementById('yr');
  if (yr) yr.textContent = new Date().getFullYear();
})();
