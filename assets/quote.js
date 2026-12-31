// Shrinks chosen photos and joins them into one image, so the quote email
// carries a single small attachment. Location data in the originals is dropped.
(function () {
  var MAX = 6, CELL = 900, COLS = 2, GAP = 12;

  function load(file) {
    return new Promise(function (ok, fail) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () { ok({ img: img, url: url }); };
      img.onerror = function () { URL.revokeObjectURL(url); fail(new Error('unreadable')); };
      img.src = url;
    });
  }

  function sheet(items) {
    var cols = Math.min(COLS, items.length), rows = Math.ceil(items.length / cols);
    var c = document.createElement('canvas');
    c.width = cols * CELL + (cols - 1) * GAP;
    c.height = rows * CELL + (rows - 1) * GAP;
    var x = c.getContext('2d');
    x.fillStyle = '#fff';
    x.fillRect(0, 0, c.width, c.height);
    items.forEach(function (it, i) {
      var w = it.img.naturalWidth, h = it.img.naturalHeight, r = Math.min(CELL / w, CELL / h);
      var left = (i % cols) * (CELL + GAP), top = Math.floor(i / cols) * (CELL + GAP);
      x.drawImage(it.img, left + (CELL - w * r) / 2, top + (CELL - h * r) / 2, w * r, h * r);
    });
    return new Promise(function (ok, fail) {
      c.toBlob(function (b) { b ? ok(b) : fail(new Error('failed')); }, 'image/jpeg', 0.8);
    });
  }

  document.querySelectorAll('.photo-field').forEach(function (box) {
    var input = box.querySelector('input[type=file]');
    var status = box.querySelector('.photo-status');
    var form = input.form, button = form.querySelector('button[type=submit]');

    input.addEventListener('change', function () {
      var chosen = Array.prototype.slice.call(input.files);
      if (!chosen.length) { status.textContent = ''; return; }
      var use = chosen.slice(0, MAX);
      button.disabled = true;
      status.textContent = 'Preparing your photos…';
      Promise.all(use.map(load)).then(function (items) {
        return sheet(items).then(function (blob) {
          items.forEach(function (it) { URL.revokeObjectURL(it.url); });
          var dt = new DataTransfer();
          dt.items.add(new File([blob], 'photos.jpg', { type: 'image/jpeg' }));
          input.files = dt.files;
          status.textContent = use.length + (use.length === 1 ? ' photo' : ' photos') + ' ready to send.' +
            (chosen.length > MAX ? ' Only the first ' + MAX + ' were added. Send the rest on WhatsApp.' : '');
        });
      }).catch(function () {
        input.value = '';
        status.textContent = "We couldn't read those photos. Please send them on WhatsApp instead.";
      }).then(function () { button.disabled = false; });
    });

  });
})();

// The quote section has its own WhatsApp button, so hide the floating one there.
(function () {
  var button = document.querySelector('.wa-float'), quote = document.getElementById('quote');
  if (!button || !quote || !('IntersectionObserver' in window)) return;
  new IntersectionObserver(function (e) {
    button.hidden = e[e.length - 1].isIntersecting;
  }).observe(quote);
})();

// Sends the quote form without leaving the page. If it fails, the customer keeps
// what they typed and can send it on WhatsApp instead.
(function () {
  var HIDE = ['access_key', 'subject', 'botcheck', 'attachment'];

  document.querySelectorAll('.quote-form').forEach(function (form) {
    var button = form.querySelector('button[type=submit]');
    var note = document.createElement('div');
    note.className = 'quote-error';
    note.setAttribute('role', 'alert');
    button.before(note);

    function failed(data) {
      var lines = ['Quote request'];
      data.forEach(function (v, k) { if (HIDE.indexOf(k) < 0 && String(v).trim()) lines.push(k + ': ' + v); });
      var p = document.createElement('p'), a = document.createElement('a');
      p.textContent = 'Your request was not sent. Try again, send it on WhatsApp, or call 01 556 3717.' +
        (data.has('attachment') ? ' On WhatsApp, please add your photos again.' : '');
      a.className = 'btn btn-wa';
      a.href = 'https://wa.me/353852022044?text=' + encodeURIComponent(lines.join('\n'));
      a.target = '_blank';
      a.rel = 'noopener';
      a.textContent = 'Send it on WhatsApp';
      note.replaceChildren(p, a);
      button.disabled = false;
      button.textContent = 'Try again';
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (button.disabled) return;
      var data = new FormData(form), photo = data.get('attachment');
      if (!photo || !photo.size) data.delete('attachment');
      note.replaceChildren();
      button.disabled = true;
      button.textContent = 'Sending…';
      var stop = new AbortController(), timer = setTimeout(function () { stop.abort(); }, 60000);
      fetch(form.action, { method: 'POST', headers: { Accept: 'application/json' }, body: data, signal: stop.signal })
        .then(function (r) { return r.json().then(function (j) { if (!r.ok || String(j.success) !== 'true') throw new Error('not sent'); }); })
        .then(function () {
          var done = document.createElement('div'), h = document.createElement('h3'), p = document.createElement('p');
          h.textContent = 'Thanks. We have your request.';
          p.textContent = 'We will contact you with your quote. If it is urgent, call 01 556 3717.';
          done.className = 'quote-form';
          done.tabIndex = -1;
          done.setAttribute('role', 'status');
          done.append(h, p);
          form.replaceWith(done);
          done.focus();
        })
        .catch(function () { failed(data); })
        .then(function () { clearTimeout(timer); });
    });
  });
})();
