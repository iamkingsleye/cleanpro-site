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

    form.addEventListener('submit', function () { input.disabled = !input.files.length; });
    window.addEventListener('pageshow', function () { input.disabled = false; });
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
