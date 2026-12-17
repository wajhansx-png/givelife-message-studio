/* GiveLife Foundation: one page. Plain JavaScript, no libraries. */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const saveData = !!(navigator.connection && navigator.connection.saveData);
  const hasIO = 'IntersectionObserver' in window;
  const fmt = (n) => Number(n).toLocaleString('en-US');
  const state = { need: 40000, gift: 2000, number: '03097458815' };

  /* a small, safe way to build elements: text goes in as text, never as HTML */
  const h = (tag, props = {}, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v === false || v == null) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    kids.flat().forEach((c) => c && el.append(c));
    return el;
  };
  const icon = (markup) => {
    const t = document.createElement('template');
    t.innerHTML = markup;
    return t.content.firstElementChild;
  };
  /* only files that live on this site (no other address, no script) */
  const local = (u) =>
    typeof u === 'string' && !/^[a-z][a-z0-9+.-]*:|^\/\//i.test(u.trim()) ? u.trim() : '';

  /* ---- nav line, and which section you are in ---- */
  const nav = $('#nav');
  const onScroll = () => nav.classList.toggle('scrolled', scrollY > 8);
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  const links = $$('.nav-links a');
  const targets = links.map((a) => $(a.getAttribute('href')));
  if (hasIO) {
    const inBand = new Map();
    const spy = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => inBand.set(e.target, e.isIntersecting));
        const now = targets.findIndex((t) => inBand.get(t));
        links.forEach((a, i) =>
          i === now ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'),
        );
      },
      { rootMargin: '-45% 0px -50% 0px' },
    );
    targets.forEach((t) => t && spy.observe(t));
  }

  /* ---- reveal on scroll (the first screen animates by CSS alone) ---- */
  const rv = $$('.rv');
  if (hasIO) {
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add('in');
            io.unobserve(e.target);
          }
        }),
      { threshold: 0.12, rootMargin: '0px 0px -6% 0px' },
    );
    rv.forEach((el) => io.observe(el));
  } else rv.forEach((el) => el.classList.add('in'));
  $('#yr').textContent = new Date().getFullYear();

  /* ---- the Give button that follows you on a phone, until the real ones are on screen ---- */
  const bar = $('#floatGive');
  if (hasIO && bar) {
    const covered = new Map();
    const away = ['#heroCta', '#reels', '#give', '#foot'].map((s) => $(s));
    const place = () => {
      const show = !away.some((el) => covered.get(el));
      bar.classList.toggle('show', show);
      bar.setAttribute('aria-hidden', String(!show));
      bar.tabIndex = show ? 0 : -1;
    };
    const watch = new IntersectionObserver((entries) => {
      entries.forEach((e) => covered.set(e.target, e.isIntersecting));
      place();
    });
    away.forEach((el) => el && watch.observe(el));
  }

  /* ---- how many people does it take ---- */
  const dots = $('#dots');
  let dotsSeen = false;
  function calc() {
    const { need, gift } = state;
    const raw = need / gift;
    const people = Math.max(1, Math.ceil(raw));
    const word = people === 1 ? 'person' : 'people';
    $('[data-people]').textContent = people;
    $('[data-people-word]').textContent =
      people === 1 ? 'kind person completes it' : 'kind people complete it';
    const shown = Number.isInteger(raw) ? raw : Math.round(raw * 10) / 10;
    const up = Number.isInteger(raw) ? '' : `, rounded up to ${people}`;
    const you = people === 1 ? 'You would be the one.' : 'You would be one of them.';
    $('[data-math]').textContent = `PKR ${fmt(need)} ÷ ${fmt(gift)} = ${shown}${up}. ${you}`;
    const n = Math.min(people, 80);
    const step = n > 30 ? 0.4 : 1;
    dots.replaceChildren(
      ...Array.from({ length: n }, (_, i) => {
        const d = document.createElement('i');
        d.style.setProperty('--i', (i * step).toFixed(1));
        return d;
      }),
    );
    dots.setAttribute('aria-label', `${people} ${word}`);
    dots.classList.remove('on');
    if (dotsSeen) {
      void dots.offsetWidth;
      requestAnimationFrame(() => dots.classList.add('on'));
    }
  }
  if (hasIO) {
    new IntersectionObserver(
      (entries, io) => {
        if (entries[0].isIntersecting) {
          dotsSeen = true;
          dots.classList.add('on');
          io.disconnect();
        }
      },
      { threshold: 0.6 },
    ).observe(dots);
  } else {
    dotsSeen = true;
    dots.classList.add('on');
  }
  $('#seg').addEventListener('change', (e) => {
    state.gift = Number(e.target.value);
    calc();
  });

  /* ---- content.json: the example amount and the payment details ---- */
  function applyContent(c) {
    const need = Number(c.exampleNeed);
    if (need > 0) state.need = need;
    $$('[data-need]').forEach((el) => (el.textContent = fmt(state.need)));
    const gifts = (Array.isArray(c.gifts) ? c.gifts : []).map(Number).filter((g) => g > 0);
    if (gifts.length) {
      const def = gifts.includes(Number(c.defaultGift)) ? Number(c.defaultGift) : gifts[0];
      state.gift = def;
      $('#seg').replaceChildren(
        ...gifts.map((g) =>
          h(
            'label',
            {},
            h('input', { type: 'radio', name: 'gift', value: g, checked: g === def }),
            h('span', { text: fmt(g) }),
          ),
        ),
      );
      $('#seg').style.gridTemplateColumns = `repeat(${gifts.length},1fr)`;
    }
    const pay = c.easypaisa || {};
    if (/^\d{10,13}$/.test(String(pay.number || ''))) {
      state.number = String(pay.number);
      $('#payNum').textContent = state.number.replace(/^(\d{4})(\d+)$/, '$1 $2');
    }
    if (pay.account) $('[data-account]').textContent = String(pay.account);
  }
  fetch('content.json', { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : {}))
    .catch(() => ({}))
    .then((c) => {
      applyContent(c || {});
      calc();
    });
  calc();

  /* ---- copy the number, share the page ---- */
  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const t = h('textarea', { 'aria-hidden': 'true', tabindex: '-1' });
      t.value = text;
      t.style.cssText = 'position:fixed;opacity:0;top:0';
      document.body.append(t);
      t.select();
      document.execCommand('copy');
      t.remove();
    }
  }
  const timers = new WeakMap();
  function flash(btn, label, done, rest, live) {
    btn.classList.add('done');
    label.textContent = done;
    live.textContent = done;
    clearTimeout(timers.get(btn));
    timers.set(
      btn,
      setTimeout(() => {
        btn.classList.remove('done');
        label.textContent = rest;
        live.textContent = '';
      }, 2000),
    );
  }
  $('#copy').addEventListener('click', async () => {
    await copyText(state.number);
    flash($('#copy'), $('#copyT'), 'Copied', 'Copy number', $('#copyS'));
  });
  $('#share').addEventListener('click', async () => {
    const url = location.href.split('#')[0];
    try {
      if (navigator.share) {
        await navigator.share({
          title: document.title,
          text: 'GiveLife Foundation: many hands, small gifts, one case at a time.',
          url,
        });
        return;
      }
    } catch (e) {
      if (e && e.name === 'AbortError') return;
    }
    await copyText(url);
    flash($('#share'), $('#shareT'), 'Link copied', 'Share this page', $('#shareS'));
  });

  /* ---- reels: the list is reels.json; empty frames show until it has reels ---- */
  const rail = $('#rail');
  const ctl = $('#railCtl');
  const section = $('#reels');
  const TICK =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const SOUND_OFF =
    '<svg class="off" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5v5h4l5 4v-13l-5 4H4z"/><path d="M17 9.5l4 5M21 9.5l-4 5"/></svg>';
  const SOUND_ON =
    '<svg class="on" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5v5h4l5 4v-13l-5 4H4z"/><path d="M16.5 9a4 4 0 010 6M19 6.5a7.5 7.5 0 010 11"/></svg>';
  let reels = [];
  let active = -1;
  let inView = false;

  function build(r, i, n) {
    const src = local(r.src);
    const poster = local(r.poster);
    const title = String(r.title || '');
    const el = h('article', {
      class: 'reel paused',
      role: 'group',
      'aria-roledescription': 'reel',
      'aria-label': `${title || 'Reel'}, ${i + 1} of ${n}`,
    });
    el.dataset.src = src;
    el._want = !reduced && !saveData;
    const v = h('video', {
      loop: true,
      playsinline: true,
      preload: 'none',
      poster,
      'aria-hidden': 'true',
      tabindex: '-1',
      disablepictureinpicture: true,
    });
    v.muted = true;
    const hit = h('button', {
      class: 'hit',
      type: 'button',
      'aria-label': `Play or pause: ${title || 'reel'}`,
    });
    const kind =
      r.kind || r.verified
        ? h('span', { class: 'kind' }, r.verified ? icon(TICK) : null, String(r.kind || 'Verified'))
        : null;
    el.append(
      poster ? h('img', { class: 'still', src: poster, alt: '', loading: 'lazy' }) : null,
      v,
      h('div', { class: 'shade' }),
      h('div', { class: 'bar' }, h('i')),
      hit,
      h('span', { class: 'play' }),
      h(
        'div',
        { class: 'meta' },
        kind,
        title ? h('div', { class: 't', text: title }) : null,
        r.caption ? h('div', { class: 'c', text: String(r.caption) }) : null,
      ),
    );
    let snd = null;
    if (r.audio === true) {
      snd = h('button', {
        class: 'snd',
        type: 'button',
        'aria-pressed': 'false',
        'aria-label': 'Sound is off. Turn it on',
      });
      snd.append(icon(SOUND_OFF), icon(SOUND_ON));
      el.append(snd);
      snd.addEventListener('click', () => {
        v.muted = !v.muted;
        snd.setAttribute('aria-pressed', String(!v.muted));
        snd.setAttribute(
          'aria-label',
          v.muted ? 'Sound is off. Turn it on' : 'Sound is on. Turn it off',
        );
      });
    }
    v.addEventListener('play', () => el.classList.remove('paused'));
    v.addEventListener('pause', () => el.classList.add('paused'));
    v.addEventListener(
      'timeupdate',
      () => v.duration && el.style.setProperty('--p', (v.currentTime / v.duration).toFixed(3)),
    );
    v.addEventListener('error', () => {
      /* the file is missing or cannot play: keep the still picture, no play button */
      v.hidden = true;
      el.classList.remove('paused');
      $('.bar', el).hidden = true;
      hit.disabled = true;
    });
    hit.addEventListener('click', () => {
      const at = reels.indexOf(el);
      if (at !== active) return go(at);
      el._want = v.paused;
      sync();
    });
    el.addEventListener('keydown', (e) => {
      const at = reels.indexOf(el);
      const keys = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: reels.length - 1 };
      if (e.key in keys) {
        e.preventDefault();
        go(keys[e.key]);
      } else if (e.key.toLowerCase() === 'm' && snd) snd.click();
    });
    return el;
  }

  const video = (el) => $('video', el);
  function load(el, preload) {
    const v = video(el);
    if (el.dataset.src && !v.getAttribute('src')) {
      v.preload = preload;
      v.src = el.dataset.src;
    }
  }

  function sync() {
    reels.forEach((el, i) => {
      const v = video(el);
      if (i === active && inView && !document.hidden && el._want && !v.hidden) {
        load(el, 'auto');
        v.play().catch(() => el.classList.add('paused'));
      } else {
        v.pause();
        if (i !== active) {
          try {
            v.currentTime = 0;
          } catch {
            /* not loaded yet */
          }
          el.style.setProperty('--p', 0);
        }
      }
    });
  }

  function setActive(i) {
    if (i === active) return;
    active = i;
    reels.forEach((el, k) => {
      el.classList.toggle('is-active', k === i);
      if (Math.abs(k - i) <= 1) load(el, 'metadata');
    });
    $('#railCount').textContent = `${i + 1} / ${reels.length}`;
    $('#prev').disabled = i === 0;
    $('#next').disabled = i === reels.length - 1;
    sync();
  }

  function go(i) {
    i = Math.max(0, Math.min(reels.length - 1, i));
    if (!reels[i]) return;
    const hadFocus = rail.contains(document.activeElement);
    reels[i].scrollIntoView({
      behavior: reduced ? 'auto' : 'smooth',
      inline: 'center',
      block: 'nearest',
    });
    setActive(i);
    if (hadFocus) $('.hit', reels[i]).focus({ preventScroll: true });
  }

  fetch('reels.json', { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : {}))
    .catch(() => ({}))
    .then((j) => {
      const list = ((j && j.reels) || []).filter((r) => r && local(r.src));
      if (!list.length) return;
      reels = list.map((r, i) => build(r, i, list.length));
      rail.replaceChildren(...reels);
      ctl.hidden = false;
      let timer;
      const pick = () => {
        const mid = rail.getBoundingClientRect().left + rail.clientWidth / 2;
        let best = 0;
        let nearest = Infinity;
        reels.forEach((el, i) => {
          const b = el.getBoundingClientRect();
          const d = Math.abs(b.left + b.width / 2 - mid);
          if (d < nearest) {
            nearest = d;
            best = i;
          }
        });
        setActive(best);
      };
      rail.addEventListener(
        'scroll',
        () => {
          clearTimeout(timer);
          timer = setTimeout(pick, 90);
        },
        { passive: true },
      );
      $('#prev').addEventListener('click', () => go(active - 1));
      $('#next').addEventListener('click', () => go(active + 1));
      if (hasIO) {
        new IntersectionObserver(
          (entries) => {
            inView = entries[0].isIntersecting;
            sync();
          },
          { threshold: 0.35 },
        ).observe(section);
      } else inView = true;
      document.addEventListener('visibilitychange', sync);
      setActive(0);
    });
})();
