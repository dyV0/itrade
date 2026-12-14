(function () {
  'use strict';

  var TG_DIRECT = 'https://t.me/iTradeLz?direct';
  var phones = Array.isArray(window.CATALOG) ? window.CATALOG : [];

  var grid = document.getElementById('grid');
  var empty = document.getElementById('empty');
  var filtersEl = document.getElementById('filters');
  var toastEl = document.getElementById('toast');

  document.getElementById('year').textContent = new Date().getFullYear();
  document.getElementById('statCount').textContent = phones.length || '—';

  // Hero picture: the priciest phone in stock; the logo stays if there are no photos.
  var star = phones.filter(function (p) { return p.photos && p.photos.length; })
    .sort(function (a, b) { return (b.price || 0) - (a.price || 0); })[0];
  if (star) {
    var heroImg = document.getElementById('heroImg');
    heroImg.src = star.photos[0];
    heroImg.alt = star.model;
    heroImg.parentNode.classList.add('photo');
  }

  function money(n) {
    return n == null ? '' : n.toLocaleString('uk-UA').replace(/\s/g, ' ') + ' грн';
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function series(model) {
    var m = /iPhone\s*(\d+)/i.exec(model || '');
    return m ? 'iPhone ' + m[1] : 'Інші';
  }

  function tagLabel(tag) {
    if (!tag) return '';
    if (/^(user|б\/?в|used)$/i.test(tag)) return 'Б/в';
    if (/^(new|нов)/i.test(tag)) return 'Новий';
    return tag;
  }

  function card(p, i) {
    var photos = (p.photos || []).slice(0, 8);
    var imgs = photos.map(function (src, k) {
      return '<img src="' + esc(src) + '" alt="' + esc(p.model) + ', фото ' + (k + 1) + '" loading="' + (i < 4 && k === 0 ? 'eager' : 'lazy') + '">';
    }).join('');
    var dots = photos.length > 1
      ? '<div class="gallery__dots">' + photos.map(function (_, k) { return '<i' + (k === 0 ? ' class="on"' : '') + '></i>'; }).join('') + '</div>' +
        '<button class="gallery__nav gallery__nav--prev" aria-label="Попереднє фото">‹</button>' +
        '<button class="gallery__nav gallery__nav--next" aria-label="Наступне фото">›</button>'
      : '';
    var badge = tagLabel(p.tag) ? '<span class="badge">' + esc(tagLabel(p.tag)) + '</span>' : '';

    var specs = (p.condition || []).map(function (c) { return '<li>' + esc(c) + '</li>'; });
    if (p.battery) specs.push('<li class="bat">АКБ ' + p.battery + '%</li>');
    if (p.kit) specs.push('<li>' + esc(p.kit.charAt(0).toUpperCase() + p.kit.slice(1)) + '</li>');

    var main = p.cashPrice || p.price;
    var prices = '<div class="price-cash">' + money(main) + (p.cashPrice ? '<small>за готівку</small>' : '') + '</div>';
    if (p.cashPrice && p.price && p.price !== p.cashPrice) {
      prices += '<div class="price-card">' + money(p.price) + ': картка або частинами</div>';
    }

    return '<article class="phone reveal" data-series="' + esc(series(p.model)) + '">' +
      '<div class="gallery">' + badge + '<div class="gallery__track">' + imgs + '</div>' + dots + '</div>' +
      '<div class="phone__body">' +
        '<h3 class="phone__model">' + esc(p.model) + '</h3>' +
        '<ul class="specs">' + specs.join('') + '</ul>' +
        '<div class="prices">' + prices + '</div>' +
        '<div class="phone__actions">' +
          '<a class="btn js-want" href="' + TG_DIRECT + '" target="_blank" rel="noopener" data-model="' + esc(p.model) + '" data-url="' + esc(p.url) + '">Хочу цей</a>' +
          '<a class="btn btn--ghost" href="' + esc(p.url) + '" target="_blank" rel="noopener" title="Пост у Telegram">↗</a>' +
        '</div>' +
      '</div>' +
    '</article>';
  }

  function render(filter) {
    var list = phones.filter(function (p) { return !filter || series(p.model) === filter; });
    grid.innerHTML = list.map(card).join('');
    empty.hidden = list.length > 0;
    bindGalleries();
    observe(grid.querySelectorAll('.reveal'));
  }

  function buildFilters() {
    var set = {};
    phones.forEach(function (p) { set[series(p.model)] = true; });
    var names = Object.keys(set).sort(function (a, b) {
      return (parseInt(b.replace(/\D/g, ''), 10) || 0) - (parseInt(a.replace(/\D/g, ''), 10) || 0);
    });
    if (names.length < 2) return;
    var html = '<button class="chip" aria-pressed="true" data-f="">Усі</button>' +
      names.map(function (n) { return '<button class="chip" aria-pressed="false" data-f="' + esc(n) + '">' + esc(n) + '</button>'; }).join('');
    filtersEl.innerHTML = html;
    filtersEl.addEventListener('click', function (e) {
      var b = e.target.closest('.chip');
      if (!b) return;
      filtersEl.querySelectorAll('.chip').forEach(function (c) { c.setAttribute('aria-pressed', String(c === b)); });
      render(b.getAttribute('data-f'));
    });
  }

  function bindGalleries() {
    grid.querySelectorAll('.gallery').forEach(function (g) {
      var track = g.querySelector('.gallery__track');
      var dots = g.querySelectorAll('.gallery__dots i');
      if (!dots.length) return;
      track.addEventListener('scroll', function () {
        var k = Math.round(track.scrollLeft / track.clientWidth);
        dots.forEach(function (d, j) { d.classList.toggle('on', j === k); });
      }, { passive: true });
      g.querySelector('.gallery__nav--prev').addEventListener('click', function () { track.scrollBy({ left: -track.clientWidth, behavior: 'smooth' }); });
      g.querySelector('.gallery__nav--next').addEventListener('click', function () { track.scrollBy({ left: track.clientWidth, behavior: 'smooth' }); });
    });
  }

  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toast.t);
    toast.t = setTimeout(function () { toastEl.classList.remove('show'); }, 3500);
  }

  function copy(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    return new Promise(function (ok, fail) {
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy') ? ok() : fail(); } catch (e) { fail(e); }
      ta.remove();
    });
  }

  grid.addEventListener('click', function (e) {
    var b = e.target.closest('.js-want');
    if (!b) return;
    var msg = 'Доброго дня! Цікавить ' + b.getAttribute('data-model') + ' (' + b.getAttribute('data-url') + ')';
    // The link itself opens the chat; we only put a ready message on the clipboard.
    copy(msg).then(function () {
      toast('Текст скопійовано, вставте його в чат');
    }, function () { /* clipboard unavailable: the chat still opens */ });
  });

  var io = 'IntersectionObserver' in window ? new IntersectionObserver(function (entries) {
    entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } });
  }, { rootMargin: '0px 0px -8% 0px' }) : null;

  function observe(nodes) {
    nodes.forEach(function (n) { io ? io.observe(n) : n.classList.add('in'); });
  }

  buildFilters();
  render('');
  observe(document.querySelectorAll('.reveal'));
})();
