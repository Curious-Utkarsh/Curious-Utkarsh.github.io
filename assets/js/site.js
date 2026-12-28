(function () {
  var doc = document.documentElement;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fine = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  var saveData = navigator.connection && navigator.connection.saveData;
  var hasIO = 'IntersectionObserver' in window;
  function all(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }

  /* theme: system by default, manual override remembered per browser */
  function store(v) { try { localStorage.setItem('theme', v); } catch (e) {} }
  function isDark() {
    var a = doc.getAttribute('data-theme');
    if (a) return a === 'dark';
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  }

  document.addEventListener('DOMContentLoaded', function () {
    var tb = document.querySelector('[data-theme-toggle]');
    function label() {
      if (tb) tb.setAttribute('aria-label', isDark() ? 'Switch to light theme' : 'Switch to dark theme');
      if (doc.hasAttribute('data-theme')) all('meta[name="theme-color"]').forEach(function (m) { m.content = isDark() ? '#0c0f14' : '#edeff1'; });
    }
    label();
    if (tb) tb.addEventListener('click', function () {
      function swap() { var next = isDark() ? 'light' : 'dark'; doc.setAttribute('data-theme', next); store(next); label(); }
      if (!document.startViewTransition || reduce) { swap(); return; }
      var r = tb.getBoundingClientRect();
      doc.style.setProperty('--sx', r.left + r.width / 2 + 'px'); doc.style.setProperty('--sy', r.top + r.height / 2 + 'px');
      doc.classList.add('theme-swap');
      var vt = document.startViewTransition(swap), end = function () { doc.classList.remove('theme-swap'); };
      vt.finished.then(end, end);
    });

    /* mobile menu */
    var nav = document.querySelector('.nav');
    var mb = document.querySelector('[data-menu]');
    if (mb && nav) {
      var menu = function (open) { nav.classList.toggle('open', open); mb.setAttribute('aria-expanded', open ? 'true' : 'false'); document.body.style.overflow = open ? 'hidden' : '';
        all('main, footer.site').forEach(function (m) { m.inert = open; });      /* keep Tab inside the open menu */
        if (open) nav.querySelector('ul a').focus({ preventScroll: true }); };
      mb.addEventListener('click', function () { menu(!nav.classList.contains('open')); });
      all('ul a, .brand', nav).forEach(function (a) { a.addEventListener('click', function () { menu(false); }); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && nav.classList.contains('open')) { menu(false); mb.focus(); } });
      window.matchMedia('(min-width:1001px)').addEventListener('change', function () { menu(false); });
    }

    /* siblings that reveal together follow each other */
    all('.reveal').forEach(function (el) {
      var p = el.parentElement, k = 0, sib = p ? p.children : [];
      if (p && !/proj-grid|out-grid|ways|notes/.test(p.className)) return;
      for (var j = 0; j < sib.length && sib[j] !== el; j++) if (sib[j].classList.contains('reveal')) k++;
      if (k) el.style.setProperty('--d', (k % 3) * 0.06 + 's');
    });

    /* scroll: progress bar, nav border, and which way MechaBot faces on the story line */
    var bar = document.querySelector('.nav .progress i');
    var bot = document.querySelector('.track .bot');
    var ticking = false, lastY = window.scrollY;
    function onScroll() {
      ticking = false;
      var y = window.scrollY, max = doc.scrollHeight - window.innerHeight;
      if (nav) nav.classList.toggle('scrolled', y > 8);
      if (bar) bar.style.setProperty('--p', max > 0 ? Math.min(1, y / max).toFixed(4) : 0);
      if (bot && Math.abs(y - lastY) > 6) { bot.classList.toggle('up', y < lastY); lastY = y; }
    }
    window.addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
    window.addEventListener('resize', onScroll);
    onScroll();

    if (hasIO) {
      /* active section in the nav */
      var links = {};
      all('.nav ul a[href^="#"]').forEach(function (a) { links[a.getAttribute('href').slice(1)] = a; });
      if (Object.keys(links).length) {
        var io = new IntersectionObserver(function (es) {
          es.forEach(function (e) {
            var a = links[e.target.id]; if (!a) return;
            a.classList.toggle('active', e.isIntersecting);
            if (e.isIntersecting) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
          });
        }, { rootMargin: '-40% 0px -59% 0px' });
        all('main > section[id]').forEach(function (s) { io.observe(s); });
      }
      /* reveal */
      var rv = new IntersectionObserver(function (es) {
        es.forEach(function (e) { if (e.isIntersecting || e.boundingClientRect.top < 0) { e.target.classList.add('in'); rv.unobserve(e.target); } });
      }, { rootMargin: '0px 0px -4% 0px' });
      all('.reveal').forEach(function (el) { rv.observe(el); });
      /* story waypoints light up once the robot has passed them */
      var wp = new IntersectionObserver(function (es) {
        es.forEach(function (e) { e.target.classList.toggle('passed', e.isIntersecting || e.boundingClientRect.top < 0); });
      }, { rootMargin: '0px 0px -40% 0px' });
      all('.chapter').forEach(function (c) { wp.observe(c); });
    } else {
      all('.reveal').forEach(function (el) { el.classList.add('in'); });
      all('.chapter').forEach(function (el) { el.classList.add('passed'); });
    }

    /* on phones the quote cards are a sideways row with nothing focusable inside, so let the keyboard reach it */
    function rows() { all('.quotes').forEach(function (q) { if (q.scrollWidth > q.clientWidth + 4) q.tabIndex = 0; else q.removeAttribute('tabindex'); }); }
    rows(); window.addEventListener('resize', rows);

    /* a thin bar under each sideways row shows how long it is and where you are in it (phones only, by CSS) */
    all('.out-grid, .showcase, .quotes, .vt-grid, .li-grid, .yt-quotes, .notes').forEach(function (row) {
      var bar = document.createElement('div'), thumb = document.createElement('i'), wait = false;
      bar.className = 'rowbar'; bar.setAttribute('aria-hidden', 'true'); bar.appendChild(thumb); row.after(bar);
      function set() {
        wait = false; if (!row.clientWidth) return;
        thumb.style.setProperty('--w', Math.min(100, row.clientWidth / row.scrollWidth * 100) + '%');
        thumb.style.setProperty('--t', row.scrollLeft / row.clientWidth * 100 + '%');
      }
      row.addEventListener('scroll', function () { if (!wait) { wait = true; requestAnimationFrame(set); } }, { passive: true });
      if ('ResizeObserver' in window) new ResizeObserver(set).observe(row); else set();
    });

    /* Builder Showcase: muted previews loop while a card is on screen */
    var cards = all('.sc-media');
    var dlg = document.getElementById('player');
    function setPlay(card, on) {
      var v = card.querySelector('.sc-prev'); if (!v) return;
      if (on && !(dlg && dlg.open)) {
        if (!v.src) { v.src = v.getAttribute('data-src'); }
        var pr = v.play(); if (pr && pr.catch) pr.catch(function () {});
      } else { v.pause(); }
    }
    cards.forEach(function (card) {
      var v = card.querySelector('.sc-prev'); if (!v) return;
      v.addEventListener('playing', function () { card.classList.add('playing'); });
      v.addEventListener('timeupdate', function () { if (v.duration) card.style.setProperty('--vp', (v.currentTime / v.duration).toFixed(3)); });
      if (fine) {
        card.addEventListener('pointerenter', function () { if (!saveData) setPlay(card, true); });
        if (reduce) card.addEventListener('pointerleave', function () { setPlay(card, false); });
      }
    });
    var onScreen = [];
    if (hasIO && !reduce && !saveData && cards.length) {
      var vio = new IntersectionObserver(function (es) {
        es.forEach(function (e) {
          onScreen = onScreen.filter(function (c) { return c !== e.target; });
          if (e.isIntersecting) onScreen.push(e.target);
          setPlay(e.target, e.isIntersecting);
        });
      }, { threshold: 0.45 });
      cards.forEach(function (c) { vio.observe(c); });
    }

    /* player dialog for website videos and YouTube */
    function closePlayer() { if (dlg && dlg.open) dlg.close(); }
    if (dlg) {
      dlg.addEventListener('close', function () {
        if (dlg.open) return; /* already showing the next one */
        dlg.querySelector('.stage').innerHTML = ''; dlg.querySelector('.tx').innerHTML = ''; dlg.classList.remove('tall');
        onScreen.forEach(function (c) { setPlay(c, true); });
      });
      dlg.addEventListener('click', function (e) { if (e.target === dlg) closePlayer(); });
      dlg.querySelector('[data-close]').addEventListener('click', closePlayer);
    }
    function ytFrame(id, title) {
      var f = document.createElement('iframe');
      f.src = 'https://www.youtube-nocookie.com/embed/' + id + '?autoplay=1&rel=0';
      f.title = title || 'YouTube video';
      f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      f.setAttribute('allowfullscreen', '');
      f.referrerPolicy = 'strict-origin-when-cross-origin';
      return f;
    }
    all('[data-video],[data-yt]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (!dlg || typeof dlg.showModal !== 'function') {
          var u = b.getAttribute('data-video') || ('https://www.youtube.com/watch?v=' + b.getAttribute('data-yt'));
          window.open(u, '_blank', 'noopener'); return;
        }
        all('.sc-prev').forEach(function (v) { v.pause(); });
        var st = dlg.querySelector('.stage');
        st.className = 'stage';
        st.innerHTML = '';
        /* portrait clips get a narrow frame with the transcript beside it; the poster tells us before play */
        var ps = b.querySelector('.sc-poster');
        dlg.classList.toggle('tall', b.hasAttribute('data-tall') || !!(ps && ps.naturalHeight > ps.naturalWidth));
        if (b.hasAttribute('data-video')) {
          var v = document.createElement('video');
          v.src = b.getAttribute('data-video'); v.controls = true; v.autoplay = true; v.playsInline = true; v.preload = 'auto';
          var poster = b.querySelector('.sc-poster'); if (poster) v.poster = poster.getAttribute('src');
          v.setAttribute('aria-label', b.getAttribute('data-title') || 'Video');
          /* a file that cannot load leaves the transcript, not an empty black player */
          v.addEventListener('error', function () { if (dlg.querySelector('.tx').textContent) st.classList.add('dead'); });
          st.appendChild(v);
        } else {
          if (b.hasAttribute('data-vertical')) st.classList.add('vertical');
          st.appendChild(ytFrame(b.getAttribute('data-yt'), b.getAttribute('data-title')));
        }
        var t = dlg.querySelector('.t'); t.innerHTML = '';
        var tt = document.createElement('span'); tt.textContent = b.getAttribute('data-title') || '';
        var sm = document.createElement('small'); sm.textContent = b.getAttribute('data-sub') || '';
        t.appendChild(tt); t.appendChild(sm);
        var txId = b.getAttribute('data-tx');
        var tx = dlg.querySelector('.tx'); tx.innerHTML = '';
        if (txId) { var src = document.getElementById(txId); if (src) tx.innerHTML = src.innerHTML; }
        var link = dlg.querySelector('[data-open]');
        if (link) {
          var href = b.getAttribute('data-href') || (b.hasAttribute('data-yt') ? 'https://www.youtube.com/watch?v=' + b.getAttribute('data-yt') : '');
          if (href) { link.href = href; link.hidden = false; } else { link.removeAttribute('href'); link.hidden = true; }
        }
        dlg.showModal();
      });
    });

    /* inline YouTube facades on project pages */
    all('[data-facade]').forEach(function (b) {
      b.addEventListener('click', function () {
        /* a player inside a button cannot be used by keyboard, so the button is replaced by a plain box */
        var box = document.createElement('div'); box.className = b.className + ' playing';
        var f = ytFrame(b.getAttribute('data-facade'), b.getAttribute('aria-label'));
        box.appendChild(f); b.replaceWith(box); f.focus();
      }, { once: true });
    });
  });
})();
