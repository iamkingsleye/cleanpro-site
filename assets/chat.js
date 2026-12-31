// Chat box: answers questions from faq.json and sends booking requests by email.
// To turn on AI answers, set AI_URL to the address of the service in /chat-service.
(function () {
  var AI_URL = '';
  var SEND_URL = 'https://api.web3forms.com/submit';
  var FORM_KEY = 'WEB3FORMS_KEY'; // Web3Forms access key. It is public by design.
  var WA = 'https://wa.me/353852022044?text=';
  var SERVICES = ['End of tenancy cleaning', 'After builders cleaning', 'Office cleaning', 'Airbnb cleaning', 'One-off deep clean', 'Regular home cleaning'];
  var SIZES = ['Studio', '1 bedroom', '2 bedrooms', '3 bedrooms', '4 bedrooms', '5 bedrooms or more', 'Office or other'];
  var TIMES = ['Morning (8am to 12pm)', 'Afternoon (12pm to 5pm)', 'Evening (5pm to 8pm)'];

  var script = document.currentScript, base = script.src.replace(/[^/]*$/, '');
  var ai = script.getAttribute('data-ai') || AI_URL;
  var faq = null, history = [], busy = false, started = false, form = null;

  function el(tag, props, kids) {
    var n = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) {
      if (k in n && k !== 'list') n[k] = props[k]; else n.setAttribute(k, props[k]);
    });
    (kids || []).forEach(function (c) { n.append(c); });
    return n;
  }

  document.head.append(el('link', { rel: 'stylesheet', href: base + 'chat.css' }));
  var log = el('div', { className: 'cp-log', role: 'log', 'aria-live': 'polite' });
  var input = el('input', { type: 'text', maxLength: 500, placeholder: 'Type your question', 'aria-label': 'Your question', autocomplete: 'off' });
  var send = el('button', { type: 'submit', textContent: 'Send' });
  var ask = el('form', { className: 'cp-ask' }, [input, send]);
  var close = el('button', { type: 'button', className: 'cp-close', textContent: 'Close' });
  var panel = el('div', { className: 'cp-chat', role: 'dialog', 'aria-label': 'Chat with Cleanpro', hidden: true }, [
    el('div', { className: 'cp-head' }, [
      el('div', {}, [el('strong', { textContent: 'Cleanpro' }), el('span', { textContent: ai ? 'AI assistant. It can make mistakes.' : 'Automated assistant' })]),
      close
    ]), log, ask
  ]);
  var launch = el('button', { type: 'button', className: 'cp-launch', textContent: 'Chat or book' });

  function add(node) { log.append(node); log.scrollTop = node.offsetTop - log.offsetTop - 12; return node; }
  function say(text, who) { return add(el('div', { className: 'cp-msg cp-' + (who || 'bot'), textContent: text })); }

  function chips(items) {
    add(el('div', { className: 'cp-chips' }, items.map(function (i) {
      if (i.href) return el('a', { href: i.href, target: '_blank', rel: 'noopener', textContent: i.text });
      return el('button', { type: 'button', className: i.main ? 'cp-main' : '', textContent: i.text, onclick: i.go });
    })));
  }
  var bookChip = { text: 'Book a clean', main: true, go: function () { say('Book a clean', 'you'); book({}); } };
  function helpChips() { return [bookChip, { text: 'WhatsApp us', href: WA + encodeURIComponent('Hi Cleanpro, I have a question.') }]; }

  // Dublin's date, whatever time zone the visitor's device is set to.
  function dublinDate(addDays) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Dublin', year: 'numeric', month: '2-digit', day: '2-digit' })
      .format(new Date(Date.now() + addDays * 864e5));
  }

  function field(label, control) { return el('label', {}, [label, control]); }
  function select(name, options, value) {
    var s = el('select', { name: name, required: true }, [el('option', { value: '', textContent: 'Choose' })].concat(options.map(function (o) {
      return el('option', { value: o, textContent: o });
    })));
    s.value = options.indexOf(value) > -1 ? value : '';
    return s;
  }

  function book(known) {
    if (form) {
      ['Service', 'Size', 'Area', 'Date', 'Time', 'Notes'].forEach(function (k) {
        var v = known[k.toLowerCase()], f = form.elements[k];
        if (!v) return;
        var before = f.value; f.value = v;
        if (!f.value) f.value = before;
      });
      if (form.elements.Date.onchange) form.elements.Date.onchange();
      add(form);
      return;
    }
    say('Pick a date and time that suit you. This is a request: we will contact you to confirm the slot and the price.');
    var date = el('input', { type: 'date', name: 'Date', required: true, min: dublinDate(1), max: dublinDate(180) });
    var time = select('Time', TIMES, known.time);
    if (known.date) { date.value = known.date; if (date.value < date.min || date.value > date.max) date.value = ''; }
    date.onchange = function () {
      var sunday = date.value && new Date(date.value + 'T12:00:00Z').getUTCDay() === 0;
      var morning = time.options[1];
      morning.disabled = !!sunday;
      morning.textContent = TIMES[0] + (sunday ? ', closed Sunday' : '');
      if (sunday && time.value === TIMES[0]) time.value = '';
    };
    date.onchange();
    var err = el('p', { className: 'cp-err', role: 'alert' });
    var button = el('button', { type: 'submit', textContent: 'Send booking request' });
    form = el('form', { className: 'cp-form' }, [
      field('Type of clean', select('Service', SERVICES, known.service)),
      field('Size', select('Size', SIZES, known.size)),
      field('Area or Eircode', el('input', { type: 'text', name: 'Area', required: true, maxLength: 80, value: known.area || '' })),
      field('Date', date), field('Time', time),
      field('Your name', el('input', { type: 'text', name: 'Name', required: true, maxLength: 80, autocomplete: 'name' })),
      field('Phone', el('input', { type: 'tel', name: 'Phone', required: true, maxLength: 25, pattern: '[0-9+\\(\\) \\-]{7,25}', title: 'A phone number, such as 085 123 4567', autocomplete: 'tel' })),
      field('Email', el('input', { type: 'email', name: 'Email', required: true, maxLength: 120, autocomplete: 'email' })),
      field('Anything else? (optional)', el('textarea', { name: 'Notes', rows: 2, maxLength: 500, value: known.notes || '' })),
      err, button, el('p', { textContent: 'We only use your details to arrange your clean.' })
    ]);
    form.onsubmit = function (e) {
      e.preventDefault();
      var f = form, d = {};
      new FormData(f).forEach(function (v, k) { d[k] = String(v).trim(); });
      err.textContent = '';
      button.disabled = true;
      button.textContent = 'Sending…';
      fetch(SEND_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(Object.assign({ access_key: FORM_KEY, subject: 'Booking request: ' + d.Service + ', ' + d.Date, replyto: d.Email }, d))
      }).then(function (r) { return r.json().then(function (j) { if (!r.ok || String(j.success) !== 'true') throw new Error('not sent'); }); })
        .then(function () {
          form = null;
          f.remove();
          say('Thanks, ' + d.Name + '. We have your request for ' + nice(d.Date) + ', ' + d.Time.toLowerCase() + '. It is not confirmed yet: we will contact you to agree the slot and the price.');
          if (d.Service !== SERVICES[1] && d.Service !== SERVICES[2]) {
            say('Send us photos of each room on WhatsApp for €15 off your first clean.');
            chips([{ text: 'Send photos on WhatsApp', href: WA + encodeURIComponent('Hi Cleanpro, I sent a booking request for ' + nice(d.Date) + '. Here are my photos. My name is ' + d.Name + '.') }]);
          }
        }).catch(function () {
          button.disabled = false;
          button.textContent = 'Try again';
          err.textContent = 'Your request was not sent. Try again, or send it to us on WhatsApp.';
          var old = f.querySelector('.cp-chips');
          if (old) old.remove();
          var text = 'Booking request\n' + ['Service', 'Size', 'Area', 'Date', 'Time', 'Name', 'Phone', 'Email', 'Notes'].filter(function (k) { return d[k]; }).map(function (k) { return k + ': ' + d[k]; }).join('\n');
          err.after(el('div', { className: 'cp-chips' }, [el('a', { href: WA + encodeURIComponent(text), target: '_blank', rel: 'noopener', textContent: 'Send it on WhatsApp' })]));
        });
    };
    add(form);
  }
  function nice(d) { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-IE', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }); }

  // Without AI: pick the FAQ entry whose key words match best.
  function match(text) {
    var t = ' ' + text.toLowerCase().replace(/[’]/g, "'").replace(/[^a-z0-9€' -]/g, ' ').replace(/\s+/g, ' ') + ' ', best = null, top = 0;
    faq.faq.forEach(function (f) {
      var score = 0;
      f.keys.forEach(function (k) {
        if (t.indexOf(' ' + k + ' ') > -1 || t.indexOf(' ' + k + 's ') > -1) score += k.length + 4;
      });
      if (score > top) { top = score; best = f; }
    });
    return best;
  }
  function wantsBooking(t) {
    return /\b(book|schedule|reserve|arrange|appointment)\b/i.test(t) && !/\b(how (far|soon|early)|ahead|advance|cancel|change|move|reschedule)\b/i.test(t);
  }

  function local(text) {
    if (/\b(cancel|reschedule)\b|\b(change|move)\b.*\b(booking|appointment|date|time)\b/i.test(text)) {
      say('To change or cancel a booking, call 01 556 3717 or message us on WhatsApp.');
      return chips([helpChips()[1]]);
    }
    if (wantsBooking(text)) return book({});
    var hit = match(text);
    say(hit ? hit.a : "I don't have an answer to that. Message us on WhatsApp or call 01 556 3717 and we'll help.");
    chips(helpChips());
  }

  function answer(text) {
    if (busy) return;
    say(text, 'you');
    history.push({ role: 'user', content: text });
    if (!ai) { local(text); return; }
    busy = send.disabled = true;
    var wait = say('Typing…');
    var stop = new AbortController(), timer = setTimeout(function () { stop.abort(); }, 30000);
    fetch(ai, { method: 'POST', signal: stop.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: history.slice(-20) }) })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (j) {
        wait.remove();
        history.push({ role: 'assistant', content: j.reply.slice(0, 1500) });
        say(j.reply);
        if (j.booking) book(j.booking);
      })
      .catch(function () { wait.remove(); history.pop(); local(text); })
      .then(function () { clearTimeout(timer); busy = send.disabled = false; });
  }

  function start() {
    started = true;
    fetch(base + 'faq.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (j) {
      faq = j;
      say('Hi. I can answer questions about our cleaning, or take a booking request.');
      chips([bookChip].concat(faq.faq.filter(function (f) { return f.chip; }).map(function (f) {
        return { text: f.q, go: function () {
          say(f.q, 'you'); say(f.a); chips(helpChips());
          history.push({ role: 'user', content: f.q }, { role: 'assistant', content: f.a });
        } };
      })));
    }).catch(function () {
      faq = { faq: [] };
      say('Hi. You can send a booking request here, or call 01 556 3717.');
      chips(helpChips());
    });
  }

  launch.onclick = function () {
    panel.hidden = false; launch.style.visibility = 'hidden';
    if (!started) start();
    input.focus({ preventScroll: true });
  };
  function shut() { panel.hidden = true; launch.style.visibility = ''; launch.focus(); }
  close.onclick = shut;
  panel.addEventListener('keydown', function (e) { if (e.key === 'Escape') shut(); });
  ask.onsubmit = function (e) {
    e.preventDefault();
    var t = input.value.trim();
    if (!t || busy || !faq) return;
    input.value = '';
    answer(t);
  };
  document.body.append(launch, panel);

  // Keep the button off the quote form, where it would cover the fields.
  var quote = document.getElementById('quote');
  if (quote && 'IntersectionObserver' in window) {
    new IntersectionObserver(function (e) { launch.hidden = e[e.length - 1].isIntersecting; }).observe(quote);
  }
})();
