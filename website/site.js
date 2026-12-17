/* GiveLife Foundation: one page. Plain JavaScript, no libraries. */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fmt = (n) => Number(n).toLocaleString('en-US');
  const state = { need: 40000, gift: 2000, number: '03097458815' };

  /* ---- nav line + reveal ---- */
  const nav = $('#nav');
  const onScroll = () => nav.classList.toggle('scrolled', scrollY > 8);
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  const rv = $$('.rv');
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(
      (es) =>
        es.forEach((e) => {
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

  /* ---- calculator + dots ---- */
  const dots = $('#dots');
  let dotsSeen = false;
  function calc() {
    const { need, gift } = state;
    const raw = need / gift;
    const people = Math.max(1, Math.ceil(raw));
    const word = people === 1 ? 'person' : 'people';
    $('[data-people]').textContent = people;
    $('[data-people-word]').textContent = word;
    const shown = Number.isInteger(raw) ? raw : Math.round(raw * 10) / 10;
    $('[data-math]').textContent =
      `PKR ${fmt(need)} ÷ ${fmt(gift)} = ${shown}, so ${people} ${word}.`;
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
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(
      (es, io) => {
        if (es[0].isIntersecting) {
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
    if (c.exampleNeed) state.need = Number(c.exampleNeed);
    $$('[data-need]').forEach((el) => (el.textContent = fmt(state.need)));
    if (Array.isArray(c.gifts) && c.gifts.length) {
      const def = c.defaultGift || c.gifts[0];
      state.gift = def;
      $('#seg').innerHTML = c.gifts
        .map(
          (g) =>
            `<label><input type="radio" name="gift" value="${g}"${g === def ? ' checked' : ''}><span>${fmt(g)}</span></label>`,
        )
        .join('');
      $('#seg').style.gridTemplateColumns = `repeat(${c.gifts.length},1fr)`;
    }
    if (c.easypaisa) {
      if (c.easypaisa.number) {
        state.number = c.easypaisa.number;
        $('#payNum').textContent = state.number.replace(/^(\d{4})(\d+)$/, '$1 $2');
      }
      if (c.easypaisa.account) $('[data-account]').textContent = c.easypaisa.account;
    }
  }
  fetch('content.json', { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : {}))
    .catch(() => ({}))
    .then((c) => {
      applyContent(c);
      calc();
    });
  calc();

  /* ---- copy the number ---- */
  const copyBtn = $('#copy');
  let copyTimer;
  copyBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(state.number);
    } catch {
      const t = document.createElement('textarea');
      t.value = state.number;
      t.style.position = 'fixed';
      t.style.opacity = '0';
      document.body.append(t);
      t.select();
      document.execCommand('copy');
      t.remove();
    }
    copyBtn.classList.add('done');
    $('#copyT').textContent = 'Copied';
    $('#copyS').textContent = 'Number copied';
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      copyBtn.classList.remove('done');
      $('#copyT').textContent = 'Copy number';
      $('#copyS').textContent = '';
    }, 2000);
  });

  /* ---- reels ---- */
  const rail = $('#rail'),
    ctl = $('#railCtl'),
    section = $('#reels');
  const SVG = {
    ok: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    off: '<svg class="off" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5v5h4l5 4v-13l-5 4H4z"/><path d="M17 9.5l4 5M21 9.5l-4 5"/></svg>',
    on: '<svg class="on" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5v5h4l5 4v-13l-5 4H4z"/><path d="M16.5 9a4 4 0 010 6M19 6.500a7.5 7.5 0 010 11"/></svg>',
  };
  let reels = [],
    active = -1,
    inView = false;

  function build(r, i, n) {
    const el = document.createElement('article');
    el.className = 'reel paused';
    el.setAttribute('role', 'group');
    el.setAttribute('aria-roledescription', 'reel');
    el.setAttribute('aria-label', `${r.title || 'Reel'}, ${i + 1} of ${n}`);
    el.dataset.src = r.src;
    el.innerHTML = `
      ${r.poster ? `<img class="still" src="${r.poster}" alt="" loading="lazy">` : ''}
      <video muted loop playsinline preload="none" ${r.poster ? `poster="${r.poster}"` : ''}></video>
      <div class="shade"></div>
      <div class="bar"><i></i></div>
      <button class="hit" type="button" aria-label="Play or pause: ${(r.title || 'reel').replace(/"/g, '&quot;')}"></button>
      <span class="play"></span>
      <div class="meta">
        ${r.kind || r.verified ? `<span class="kind">${r.verified ? SVG.ok : ''}${r.kind || 'Verified'}</span>` : ''}
        ${r.title ? `<div class="t"></div>` : ''}
        ${r.caption ? `<div class="c"></div>` : ''}
      </div>
      ${r.audio ? `<button class="snd" type="button" aria-pressed="false" aria-label="Sound">${SVG.off}${SVG.on}</button>` : ''}`;
    if (r.title) $('.t', el).textContent = r.title;
    if (r.caption) $('.c', el).textContent = r.caption;
    const v = $('video', el);
    el._want = !reduced;
    v.addEventListener('play', () => el.classList.remove('paused'));
    v.addEventListener('pause', () => el.classList.add('paused'));
    v.addEventListener(
      'timeupdate',
      () => v.duration && el.style.setProperty('--p', (v.currentTime / v.duration).toFixed(3)),
    );
    v.addEventListener('error', () => {
      v.hidden = true;
      el.classList.remove('paused');
      $('.bar', el).hidden = true;
      $('.hit', el).disabled = true;
    });
    $('.hit', el).addEventListener('click', () => {
      if (reels.indexOf(el) !== active) return go(reels.indexOf(el));
      el._want = v.paused;
      sync();
    });
    const snd = $('.snd', el);
    if (snd)
      snd.addEventListener('click', () => {
        v.muted = !v.muted;
        snd.setAttribute('aria-pressed', String(!v.muted));
        snd.setAttribute('aria-label', v.muted ? 'Sound off, turn on' : 'Sound on, turn off');
      });
    el.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        go(reels.indexOf(el) + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        go(reels.indexOf(el) - 1);
      } else if (e.key.toLowerCase() === 'm' && snd) snd.click();
    });
    return el;
  }

  function sync() {
    reels.forEach((el, i) => {
      const v = $('video', el);
      const play = i === active && inView && !document.hidden && el._want && !v.hidden;
      if (play) {
        if (!v.src) {
          v.src = el.dataset.src;
          v.preload = 'auto';
        }
        v.play().catch(() => el.classList.add('paused'));
      } else {
        v.pause();
        if (i !== active) {
          try {
            v.currentTime = 0;
          } catch {}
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
      if (Math.abs(k - i) <= 1) {
        const v = $('video', el);
        if (!v.src) {
          v.src = el.dataset.src;
          v.preload = 'metadata';
        }
      }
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
      const list = ((j && j.reels) || []).filter((r) => r && r.src);
      if (!list.length) return;
      reels = list.map((r, i) => build(r, i, list.length));
      rail.replaceChildren(...reels);
      ctl.hidden = false;
      let timer;
      const pick = () => {
        const mid = rail.getBoundingClientRect().left + rail.clientWidth / 2;
        let best = 0,
          bd = Infinity;
        reels.forEach((el, i) => {
          const b = el.getBoundingClientRect();
          const d = Math.abs(b.left + b.width / 2 - mid);
          if (d < bd) {
            bd = d;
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
      new IntersectionObserver(
        (es) => {
          inView = es[0].isIntersecting;
          sync();
        },
        { threshold: 0.35 },
      ).observe(section);
      document.addEventListener('visibilitychange', sync);
      setActive(0);
    });
})();
