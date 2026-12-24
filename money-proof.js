/* Money proof (money_proof.py): payment screenshots shown to the group so others give too. It lives in the Poster
   and files page, under "Posters take turns".

   Every button on it:
   ＋ (many at once; or drop screenshots on the row) -> for each: the phone reads it, hides the sender, then the
      check sheet: amount (must be there), "Is this our account?" Yes / No (only for a new receiver, asked once),
      drag on the picture = hide more, Undo, Skip, Add.
   Tap a proof -> See bigger · Change amount · Edit text (One by one) · Remove (red) · Cancel.
   Collage | One by one (2 or more waiting).  Group sees: the picture and the exact caption -> ✎ Edit text (every word),
   Test (test group), Send now (main group, once; asks first).
   Remove all old proofs is not needed: after 3 days a proof stops by itself.

   Logic: the clear screenshot never leaves the phone (only the blurred one is sent); the same payment is refused
   twice; a collage of the 2 to 4 newest waiting proofs is made here whenever they change. */
(() => {
  const $ = (id) => document.getElementById(id);
  const poster = $('posterDialog');
  const anchor = $('posterSetWrap');
  if (!poster || !anchor) return;
  const make = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const choose = (t, c) => window.GLChoose(t, c);
  const rs = (n) => 'Rs. ' + Number(n || 0).toLocaleString('en-US');
  async function api(path, body) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 60000);
    try {
      const r = await fetch(path, {
        ...(body === undefined
          ? {}
          : {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(body),
            }),
        signal: ctl.signal,
      });
      const d = await r.json().catch(() => {
        throw Error('The app is restarting after an update. Wait a minute, then tap again.');
      });
      if (!r.ok) throw Error(d.error || 'The request could not complete.');
      return d;
    } catch (e) {
      if (e.name === 'AbortError') throw Error('No answer. Check your connection and try again.');
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }

  /* ---------- the row ---------- */
  const wrap = make('div', 'proof-wrap');
  wrap.id = 'proofWrap';
  wrap.dataset.state = 'loading';
  wrap.innerHTML = `<p class="ios-head pic-head" id="proofHead">Money proof<span class="pic-note">joins the next post</span></p>
<div class="poster-set proof-set" id="proofSet" role="list" aria-labelledby="proofHead"></div>
<div class="poster-text-on proof-mode" id="proofMode" role="group" aria-label="How proofs go" hidden>
<button type="button" id="proofMode-collage" data-v="collage" aria-pressed="false">Collage</button><button type="button" id="proofMode-single" data-v="single" aria-pressed="false">One by one</button></div>
<div class="proof-next" id="proofNext" hidden>
<button type="button" class="proof-next-pic" id="proofNextPic" aria-label="See what the group sees, bigger"><img alt=""></button>
<div class="proof-card"><p class="proof-caption" id="proofCaption"></p></div>
<div class="proof-next-tools"><button type="button" id="proofLine"><span aria-hidden="true">✎ </span>Edit text</button><button type="button" id="proofTest">Test</button><button type="button" id="proofSend">Send now</button></div></div>
<div class="proof-list" id="proofList" role="list" hidden></div>
<p class="ios-foot" id="proofFoot"></p>
<p class="poster-extras-msg" id="proofMsg" role="status" aria-live="polite"></p>
<input type="file" id="proofFile" accept="image/*" multiple hidden>`;
  /* the Pictures page (owner's pick, mock 9): ‹ Back · Pictures, Posters, Money proof, Collage | One by one, the
     next post (collage card or the one-by-one list), Done. One screen, nothing scrolls. Opened from a row in the
     Poster and files page. */
  const page = make('dialog', 'pictures-page');
  page.id = 'picturesPage';
  page.setAttribute('aria-labelledby', 'picturesTitle');
  page.innerHTML = `<header class="pic-top"><button type="button" class="pic-back" id="picturesBack">‹ Back</button><h2 id="picturesTitle">Pictures</h2><span aria-hidden="true"></span></header><div class="pic-body" id="picturesBody"></div><button type="button" class="pic-done" id="picturesDone">Done</button>`;
  document.body.append(page);
  const entry = make('button', 'pictures-row');
  entry.type = 'button';
  entry.id = 'picturesOpen';
  entry.innerHTML =
    '<span class="pictures-row-ico" aria-hidden="true">🖼</span><span class="pictures-row-text"><b>Pictures</b><small id="picturesSub">Posters take turns · Money proof</small></span><span class="pictures-row-go" aria-hidden="true">›</span>';
  anchor.before(entry);
  $('picturesBody').append(anchor, wrap);
  const closePage = () => page.open && page.close();
  $('picturesBack').onclick = closePage;
  $('picturesDone').onclick = closePage;
  page.oncancel = (e) => {
    e.preventDefault();
    closePage();
  };
  /* a phone may reload the app while the gallery is open: Pictures then opens again by itself */
  const REOPEN = 'givelife-pictures-open';
  const remember = (on) => {
    try {
      on ? sessionStorage.setItem(REOPEN, '1') : sessionStorage.removeItem(REOPEN);
    } catch (e) {}
  };
  const openPage = () => {
    if (!page.open) page.showModal();
    remember(true);
    window.GLLoadPosterSet?.();
    load();
  };
  entry.onclick = openPage;
  page.addEventListener('close', () => {
    remember(false);
    dispatchEvent(new Event('poster-changed'));
  });
  try {
    if (sessionStorage.getItem(REOPEN)) setTimeout(openPage, 400);
  } catch (e) {}
  const box = $('proofSet');
  const msg = $('proofMsg');
  window.GLPending.fade(box);
  const fileIn = $('proofFile');
  let view = null;
  let busy = false;
  const pend = []; // chosen screenshots still being read or sent: {file, tile}
  let noteTimer = 0;
  const note = (text, bad) => {
    msg.textContent = text;
    if (bad) msg.dataset.kind = 'err';
    else delete msg.dataset.kind;
    /* a done note goes after a few seconds; an error or a "…" still working note stays */
    clearTimeout(noteTimer);
    if (text && !bad && !/…$/.test(text))
      noteTimer = setTimeout(() => msg.textContent === text && note(''), 6000);
  };
  const FOOT = 'Add payment screenshots. The sender’s name and number are hidden.';
  const nth = (i) => ['Next post', 'Post after', '3rd post'][i] || i + 1 + 'th post';
  const posterNo = () => document.querySelector('#posterSet .is-next .pt-num')?.textContent || '1';

  /* pictures need the access key: fetched, kept as blob links while the page is open */
  const pics = new Map();
  const picture = (id) => {
    if (!pics.has(id)) {
      const p = fetch('/money-proof-media/' + id, { cache: 'no-cache' }).then((r) => {
        if (!r.ok) throw Error('no picture');
        return r.blob().then((b) => URL.createObjectURL(b));
      });
      p.catch(() => pics.delete(id));
      pics.set(id, p);
    }
    return pics.get(id);
  };
  const setImg = (img, id) =>
    picture(id)
      .then((u) => (img.src = u))
      .catch(() => img.removeAttribute('src'));

  const tile = (s, n) => {
    const t = make('div', 'poster-tile proof-tile');
    t.dataset.id = s.id;
    t.setAttribute('role', 'listitem');
    if (s.sent) t.classList.add('is-sent');
    const b = make('button', 'poster-tile-main');
    b.type = 'button';
    b.id = 'proofTile-' + n;
    b.setAttribute(
      'aria-label',
      'Proof ' +
        n +
        ', ' +
        rs(s.amount) +
        (s.sent ? ', sent to the group' : ', waiting') +
        '. Tap to change it.',
    );
    const img = make('img');
    img.alt = '';
    b.append(img);
    setImg(img, s.id);
    b.append(make('span', 'proof-amt', rs(s.amount)));
    if (s.sent) b.append(make('span', 'proof-sent', '✓ Sent'));
    else if (s.age_h >= 24)
      b.append(make('span', 'proof-sent proof-old', Math.floor(s.age_h / 24) + 'd'));
    b.onclick = () => tileMenu(s, n, img);
    t.append(b);
    return t;
  };

  const capHtml = (text) =>
    text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/\*([^*\n]+)\*/g, '<b>$1</b>')
      .replace(/\n/g, '<br>');

  function paint(v) {
    if (v) view = v;
    const shots = view?.shots || [];
    const tiles = shots.map((s, i) => tile(s, i + 1));
    for (const q of pend) tiles.push(q.tile); // screenshots on their way up
    if (shots.length + pend.length < (view?.max || 20)) {
      const add = make('button', 'poster-tile pt-add');
      add.type = 'button';
      add.id = 'proofAdd';
      add.setAttribute('aria-label', 'Add payment screenshots');
      add.innerHTML = '<span aria-hidden="true">＋</span>';
      add.onclick = () => fileIn.click();
      tiles.push(add);
    }
    box.replaceChildren(...tiles);
    const waiting = shots.filter((s) => !s.sent).length;
    $('proofMode').hidden = waiting < 2;
    for (const b of $('proofMode').querySelectorAll('button'))
      b.setAttribute('aria-pressed', String(b.dataset.v === (view?.mode || 'collage')));
    const next = view?.next;
    const single = (view?.mode || 'collage') === 'single' && waiting > 1;
    // Collage (or one proof): the picture and the exact caption the group sees
    $('proofNext').hidden = !next || single;
    if (next && !single) {
      setImg($('proofNextPic').querySelector('img'), next.id);
      $('proofCaption').innerHTML = capHtml(next.caption);
    }
    // One by one: each waiting proof and the post it goes with; tap one to edit it
    const list = $('proofList');
    list.hidden = !next || !single;
    if (next && single) {
      const rows = shots.filter((s) => !s.sent);
      list.replaceChildren(
        ...rows.map((s, i) => {
          const b = make('button', 'proof-row');
          b.type = 'button';
          b.id = 'proofRow-' + (i + 1);
          b.setAttribute('role', 'listitem');
          const img = make('img');
          img.alt = '';
          setImg(img, s.id);
          const t = make('span', 'proof-row-text');
          t.append(
            make('b', '', rs(s.amount) + ' came in.' + (s.line || s.text ? ' ✎' : '')),
            make('small', '', rs(view.left) + ' LEFT.'),
          );
          b.append(img, t, make('span', 'proof-row-when' + (i ? '' : ' is-next'), nth(i)));
          b.onclick = () => tileMenu(s, shots.indexOf(s) + 1, img, i === 0);
          return b;
        }),
      );
    }
    $('proofFoot').textContent =
      view?.stop ||
      (!next
        ? FOOT
        : single
          ? '1 screenshot with each post. Tap one to change it.'
          : next.of.length > 1
            ? 'Next post: this collage, then poster ' + posterNo() + ' with the text.'
            : 'Next post: this proof, then poster ' + posterNo() + ' with the text.');
    const sub = $('picturesSub');
    if (sub) {
      const pn = document.querySelectorAll('#posterSet .poster-tile[data-id]').length || 1;
      sub.textContent =
        pn +
        (pn > 1 ? ' posters take turns' : ' poster') +
        ' · ' +
        (waiting
          ? waiting + ' money proof' + (waiting > 1 ? 's' : '') + ' waiting'
          : 'Money proof');
    }
    wrap.dataset.state = view ? 'ready' : 'loading';
    wrap.dataset.count = String(shots.length);
    buildCollage();
  }

  const idle = async () => {
    for (let i = 0; i < 400 && busy; i++) await new Promise((r) => setTimeout(r, 50)); // the collage may be saving
  };
  /* up = { progress(pct, saving), before() }: an upload with live progress; before() runs just ahead of the repaint */
  async function call(body, done, up) {
    await idle();
    if (busy) return false;
    busy = true;
    wrap.setAttribute('aria-busy', 'true');
    try {
      const v = up
        ? await window.GLPending.post('/money-proof', body, up.progress)
        : await api('/money-proof', body);
      up?.before?.();
      paint(v);
      if (done) note(done);
      return true;
    } catch (e) {
      up?.before?.();
      note(e.message, true);
      try {
        paint(await api('/money-proof'));
      } catch (x) {}
      return false;
    } finally {
      busy = false;
      wrap.removeAttribute('aria-busy');
    }
  }
  async function load() {
    msg.textContent = '';
    try {
      paint(await api('/money-proof'));
    } catch (e) {
      note(e.message, true);
    }
  }

  /* ---------- a small sheet with one text box: Save / Cancel ---------- */
  const ask = make('dialog', 'proof-ask');
  ask.id = 'proofAsk';
  ask.innerHTML =
    '<form method="dialog"><label class="proof-ask-title" for="proofAskInput"></label><input id="proofAskInput" autocomplete="off"><textarea id="proofAskArea" rows="7" maxlength="700" hidden></textarea><p class="proof-ask-hint"></p><div class="proof-ask-row"><button type="button" value="cancel" id="proofAskCancel">Cancel</button><button value="save" class="primary" id="proofAskSave">Save</button></div></form>';
  document.body.append(ask);
  function askText(title, value, { numeric = false, hint = '', max = 160, multi = false } = {}) {
    return new Promise((resolve) => {
      const input = $(multi ? 'proofAskArea' : 'proofAskInput');
      $('proofAskInput').hidden = multi;
      $('proofAskArea').hidden = !multi;
      ask.querySelector('.proof-ask-title').setAttribute('for', input.id);
      ask.querySelector('.proof-ask-title').textContent = title;
      ask.querySelector('.proof-ask-hint').textContent = hint;
      input.value = value || '';
      input.maxLength = max;
      if (!multi) {
        input.inputMode = numeric ? 'numeric' : 'text';
        input.placeholder = numeric ? 'Rs.' : 'Type here (empty = no line)';
      }
      let out = null;
      $('proofAskCancel').onclick = () => ask.close();
      ask.querySelector('form').onsubmit = () => (out = input.value);
      ask.onclose = () => resolve(out);
      ask.showModal();
      input.focus();
    });
  }
  /* the whole caption the group sees: every word, emoji and number can be changed. Numbers left as they are keep
     counting by themselves; empty = the automatic wording again. */
  const editText = (title, text) =>
    askText(title, text, {
      multi: true,
      max: 700,
      hint: 'Change anything. *Stars* make words bold. Numbers you leave alone keep updating. Empty = automatic text.',
    });
  const textDone = (v) => (v.trim() ? 'Text saved ✓' : 'Back to the automatic text.');

  /* ---------- tap a proof ---------- */
  async function tileMenu(s, n, img, isNext) {
    if (busy) return;
    const choices = [];
    if (img.src) choices.push(['See bigger', 'see']);
    choices.push(['Change amount', 'amount']);
    if ((view?.mode || 'collage') === 'single' && !s.sent) choices.push(['Edit text', 'line']);
    if (isNext) choices.push(['Test', 'test'], ['Send now', 'send']);
    choices.push(['Remove', 'remove', true]);
    const what = await choose(
      'Proof ' + n + ' · ' + rs(s.amount) + (s.sent ? ' · sent' : ''),
      choices,
    );
    if (what === 'see') window.GLSeeBig(img.src, 'Proof ' + n);
    if (what === 'amount') {
      const v = await askText('Amount (Rs.)', String(s.amount), { numeric: true, max: 12 });
      if (v !== null) call({ action: 'amount', id: s.id, amount: v }, 'Amount saved ✓');
    }
    if (what === 'line') {
      const v = await editText('The text under this proof', s.caption || '');
      if (v !== null) call({ action: 'text', id: s.id, text: v }, textDone(v));
    }
    if (what === 'test') $('proofTest').onclick();
    if (what === 'send') $('proofSend').onclick();
    if (what === 'remove') call({ action: 'remove', id: s.id }, 'Proof ' + n + ' removed.');
  }

  /* ---------- Collage | One by one, Edit text, Test ---------- */
  for (const b of $('proofMode').querySelectorAll('button'))
    b.onclick = () =>
      b.getAttribute('aria-pressed') !== 'true' &&
      call(
        { action: 'mode', value: b.dataset.v },
        b.dataset.v === 'collage'
          ? 'Collage: 2 to 4 proofs go as one picture.'
          : 'One by one: one proof with each post.',
      );
  $('proofNextPic').onclick = () => {
    const src = $('proofNextPic').querySelector('img').src;
    if (src) window.GLSeeBig(src, 'What the group sees');
  };
  $('proofLine').onclick = async () => {
    const next = view?.next;
    if (!next || busy) return;
    const many = next.of.length > 1;
    const v = await editText(
      many ? 'The text under the collage' : 'The text under this proof',
      next.caption,
    );
    if (v !== null) call({ action: 'text', id: many ? '' : next.of[0], text: v }, textDone(v));
  };
  $('proofTest').onclick = async () => {
    const b = $('proofTest');
    if (busy || b.disabled) return;
    b.disabled = true;
    b.textContent = 'Sending…';
    try {
      const r = await api('/money-proof', { action: 'test' });
      msg.textContent =
        r.code === 'SUCCESS'
          ? 'Sent to the test group ✓'
          : r.message || 'Not confirmed. Check the test group.';
    } catch (e) {
      note(e.message, true);
    } finally {
      b.disabled = false;
      b.textContent = 'Test';
    }
  };

  /* Send now: this picture and text go to the main group now, once (so the next post does not repeat them) */
  $('proofSend').onclick = async () => {
    const b = $('proofSend');
    if (busy || b.disabled || !view?.next) return;
    const what = await choose('Send this to the main group now? It goes once.', [
      ['Send now', 'go'],
    ]);
    if (what !== 'go') return;
    b.disabled = true;
    b.textContent = 'Sending…';
    try {
      const r = await api('/money-proof', { action: 'send' });
      if (r.code === 'SUCCESS') note('Sent to the group ✓');
      else note(r.message || 'It was not sent. Check WhatsApp and try again.', true);
      await load();
      if (r.code === 'SUCCESS') note('Sent to the group ✓');
    } catch (e) {
      note(e.message, true);
    } finally {
      b.disabled = false;
      b.textContent = 'Send now';
    }
  };

  /* ---------- the collage: made here from the 2 to 4 newest waiting proofs ---------- */
  let building = '';
  let adding = 0; // screenshots are being added: the collage is made once, afterwards
  async function buildCollage() {
    if (adding) return;
    const need = view?.collage_needs || [];
    const key = need.join(',');
    if (
      view?.mode !== 'collage' ||
      need.length < 2 ||
      key === (view?.collage?.of || []).join(',') ||
      building === key
    )
      return;
    building = key;
    try {
      const bmps = await Promise.all(
        need.map((id) =>
          fetch('/money-proof-media/' + id)
            .then((r) => (r.ok ? r.blob() : Promise.reject()))
            .then((b) => createImageBitmap(b)),
        ),
      );
      const total = need.reduce(
        (sum, id) => sum + ((view.shots || []).find((s) => s.id === id)?.amount || 0),
        0,
      );
      const cols = need.length === 4 ? 2 : need.length;
      const rows = Math.ceil(need.length / cols);
      const W = 1600,
        gap = 12,
        band = 150;
      const cw = (W - gap * (cols + 1)) / cols;
      const ratio = Math.max(...bmps.map((b) => b.height / b.width));
      const ch = Math.min(cw * ratio, 2000 / rows);
      const c = document.createElement('canvas');
      c.width = W;
      c.height = Math.round(gap + rows * (ch + gap) + band);
      const x = c.getContext('2d');
      x.fillStyle = '#111';
      x.fillRect(0, 0, c.width, c.height);
      bmps.forEach((b, i) => {
        const k = Math.min(cw / b.width, ch / b.height);
        const w = b.width * k,
          h = b.height * k;
        const cx = gap + (i % cols) * (cw + gap) + (cw - w) / 2;
        const cy = gap + Math.floor(i / cols) * (ch + gap) + (ch - h) / 2;
        x.drawImage(b, cx, cy, w, h);
        b.close?.();
      });
      x.fillStyle = '#128c4a';
      x.fillRect(0, c.height - band, W, band);
      x.fillStyle = '#fff';
      x.font = 'bold 60px -apple-system, "Segoe UI", Roboto, sans-serif';
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.fillText(rs(total) + ' received · ' + need.length + ' donors', W / 2, c.height - band / 2);
      const data = c.toDataURL('image/jpeg', 0.85);
      if ((view?.collage_needs || []).join(',') !== key) return;
      const done = await call({ action: 'collage', of: need, data });
      // a proof came or went meanwhile: that is not an error, the next collage is made from the new set
      if (!done && /proofs changed/i.test(msg.textContent)) note('');
    } catch (e) {
      note('The collage could not be made. Proofs will go one by one.', true);
    } finally {
      building = '';
    }
  }

  /* ---------- reading a screenshot ---------- */
  const NUM = /(?:rs\.?|pkr)?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i;
  const toAmount = (t) => {
    const m = String(t || '').match(NUM);
    const n = m ? Math.floor(Number(m[1].replace(/,/g, ''))) : 0;
    return n > 0 && n <= 10000000 ? n : 0;
  };
  const RECV =
    /\b(received\s*by|receiver|beneficiary|paid\s*to|sent\s*to|to\s*account|recipient)\b/i;
  const SENT = /\b(sent\s*by|sender|paid\s*by|from\s*account|from)\b/i;
  const LABEL =
    /\b(received|receiver|beneficiary|total|amount|fee|charges|date|time|transaction|trx|tid|reference|ref|status|sent\s*to|paid\s*to|recipient)\b/i;
  /* lines: [{text, bbox:{x0,y0,x1,y1}}] -> {amount, sure, tid, receiver, hide:[{x,y,w,h}], found} */
  function readReceipt(lines, W, H) {
    const L = lines
      .filter((l) => l && l.text && l.bbox)
      .map((l) => ({ ...l, text: l.text.replace(/\s+/g, ' ').trim() }));
    const out = {
      amount: 0,
      sure: false,
      tid: '',
      receiver: '',
      sender: '',
      hide: [],
      found: false,
    };
    const after = (l, re) =>
      l.text
        .replace(re, '')
        .replace(/^[\s:.\-#]+/, '')
        .trim();
    const pad = (b, from) => {
      const x = Math.max(0, (from ?? b.x0) - 12);
      const y = Math.max(0, b.y0 - 8);
      return { x, y, w: Math.min(W, b.x1 + 12) - x, h: Math.min(H, b.y1 + 8) - y };
    };
    // amount: Total Amount first, then Amount, then any Rs.
    for (const [re, sure] of [
      [/total\s*amount/i, true],
      [/\bamount\b/i, true],
      [/\b(rs\.?|pkr)\s*[0-9]/i, false],
    ]) {
      const i = L.findIndex((l) => re.test(l.text) && !/fee|charge/i.test(l.text));
      if (i < 0) continue;
      const here = toAmount(after(L[i], sure ? re : /^$/));
      const n = here || (L[i + 1] ? toAmount(L[i + 1].text) : 0);
      if (n) {
        out.amount = n;
        out.sure = sure;
        break;
      }
    }
    // transaction ID
    const TID =
      /(transaction\s*(id|no\.?|#)|trx\s*id|trans\s*id|\btid\b|reference\s*(no\.?|#)?|ref\s*no\.?)/i;
    const ti = L.findIndex((l) => TID.test(l.text));
    if (ti >= 0) {
      const m = (after(L[ti], TID) || L[ti + 1]?.text || '').match(/[A-Z0-9][A-Z0-9-]{5,}/i);
      if (m) out.tid = m[0];
    }
    // receiver name
    const ri = L.findIndex((l) => RECV.test(l.text));
    if (ri >= 0) {
      const name = after(L[ri], RECV) || L[ri + 1]?.text || '';
      if (/[a-z]{3}/i.test(name))
        out.receiver = name
          .replace(/[^a-z .]/gi, '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 80);
    }
    // sender: the label's own value (same row) and up to 3 rows under it, until the next label or a big gap
    const si = L.findIndex((l) => SENT.test(l.text) && !RECV.test(l.text));
    if (si >= 0) {
      const lab = L[si];
      out.found = true;
      const rest = after(lab, SENT);
      // the sender's name, for the donor's own receipt (receipts.js); it stays on this phone
      const who = (/[a-z]{3}/i.test(rest) ? rest : L[si + 1]?.text || '').replace(/[^a-z .]/gi, '');
      if (/[a-z]{3}/i.test(who) && !LABEL.test(who))
        out.sender = who.replace(/\s+/g, ' ').trim().slice(0, 60);
      if (rest.replace(/[^a-z0-9]/gi, '').length >= 3) {
        const cut =
          lab.bbox.x0 +
          ((lab.bbox.x1 - lab.bbox.x0) * (lab.text.length - rest.length)) / lab.text.length;
        out.hide.push(pad(lab.bbox, cut));
      }
      let prev = lab;
      for (let j = si + 1; j < L.length && j <= si + 3; j++) {
        const l = L[j];
        const lh = Math.max(8, prev.bbox.y1 - prev.bbox.y0);
        if (LABEL.test(l.text) || SENT.test(l.text) || l.bbox.y0 - prev.bbox.y1 > lh * 3) break;
        out.hide.push(pad(l.bbox));
        prev = l;
      }
    }
    return out;
  }
  window.GLReadReceipt = readReceipt;

  /* the reader: Tesseract in the browser (loaded the first time, kept while the page is open). A test page can put
     its own window.GLProofReader. Nothing read in 40 s = the owner types the amount and drags over the sender. */
  let worker = null;
  let onRead = null; // the reader's own progress: {status, progress 0..1}
  let readerDown = false; // it did not load or took too long: the rest of this choice is checked by hand
  async function readLines(canvas) {
    if (window.GLProofReader) return (await window.GLProofReader(canvas)).lines || [];
    if (!window.Tesseract)
      await new Promise((ok, bad) => {
        const s = document.createElement('script');
        s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
        s.integrity = 'sha384-GJqSu7vueQ9qN0E9yLPb3Wtpd7OrgK8KmYzC8T1IysG1bcvxvIO4qtYR/D3A991F'; // exactly this file, or it does not run
        s.crossOrigin = 'anonymous';
        s.onload = ok;
        s.onerror = () => bad(Error('reader not loaded'));
        document.head.append(s);
      });
    worker =
      worker || (await window.Tesseract.createWorker('eng', 1, { logger: (m) => onRead?.(m) }));
    const r = await worker.recognize(canvas);
    return r.data.lines || [];
  }
  const withTime = (p, ms) =>
    Promise.race([p, new Promise((_, bad) => setTimeout(() => bad(Error('slow')), ms))]);
  /* the same reader for any picture (Prepare case reads the poster's "Rs. N LEFT"): its text lines, or [] */
  window.GLReadText = async (blob) => {
    try {
      return await withTime(readLines(await loadPicture(blob)), 40000);
    } catch (_) {
      return [];
    }
  };

  /* a payment screenshot for a donor's receipt: amount, ID, names and all its lines. Read on this phone only. */
  window.GLReadPayment = async (blob) => {
    const pic = await loadPicture(blob);
    const lines = await withTime(readLines(pic), 40000);
    return { ...readReceipt(lines, pic.width, pic.height), lines: lines.map((l) => l.text || '') };
  };

  /* ---------- the check sheet: one screenshot at a time ---------- */
  const rev = make('dialog', 'proof-review');
  rev.id = 'proofReview';
  rev.setAttribute('aria-labelledby', 'proofRevTitle');
  rev.innerHTML = `<h2 id="proofRevTitle">Check the screenshot</h2>
<div class="proof-rev-pic"><canvas id="proofRevCanvas" aria-label="The screenshot. Drag over anything to hide it."></canvas><span class="proof-rev-reading" id="proofRevReading">Reading…</span></div>
<p class="proof-rev-note" id="proofRevNote"></p>
<label class="proof-rev-amount" for="proofRevAmount"><span>Amount</span><span class="proof-rs">Rs.</span><input id="proofRevAmount" inputmode="numeric" autocomplete="off" placeholder="Tap to type"></label>
<div class="proof-rev-recv" id="proofRevRecv" hidden><p><span>Received by</span> <b id="proofRevName"></b><br>Is this our account?</p>
<div class="poster-text-on"><button type="button" id="proofRevYes" aria-pressed="false">Yes</button><button type="button" id="proofRevNo" aria-pressed="false">No</button></div></div>
<div class="proof-rev-row"><button type="button" id="proofRevUndo">Undo</button><button type="button" id="proofRevSkip">Skip</button><button type="button" class="primary" id="proofRevAdd" disabled>Add</button></div>`;
  document.body.append(rev);
  const cv = $('proofRevCanvas');

  function hideBox(ctx, b) {
    const block = Math.max(10, Math.round(b.h / 2));
    const sw = Math.max(1, Math.round(b.w / block));
    const sh = Math.max(1, Math.round(b.h / block));
    const t = document.createElement('canvas');
    t.width = sw;
    t.height = sh;
    t.getContext('2d').drawImage(ctx.canvas, b.x, b.y, b.w, b.h, 0, 0, sw, sh);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(t, 0, 0, sw, sh, b.x, b.y, b.w, b.h);
  }

  /* the picture, at most 1600 px */
  async function loadPicture(file) {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const o = document.createElement('canvas');
    o.width = Math.round(bmp.width * k);
    o.height = Math.round(bmp.height * k);
    o.getContext('2d').drawImage(bmp, 0, 0, o.width, o.height);
    bmp.close?.();
    return o;
  }
  /* the reader on one picture: what it found, or null. say(text, pct) tells how far it is. */
  async function readPicture(orig, say) {
    if (readerDown) return null;
    onRead = (m) => {
      const pct = Math.round((m.progress || 0) * 100);
      if (m.status === 'recognizing text') say('Reading ' + pct + '%', pct);
      else if (/loading|initializ/.test(m.status || ''))
        say('Getting the reader ' + pct + '%', Math.min(pct, 99));
    };
    try {
      return readReceipt(await withTime(readLines(orig), 40000), orig.width, orig.height);
    } catch (e) {
      if (!window.GLProofReader) readerDown = true;
      return null;
    } finally {
      onRead = null;
    }
  }
  /* the picture the group sees: the screenshot with the hidden boxes blurred */
  function blurred(orig, boxes) {
    const c = document.createElement('canvas');
    c.width = orig.width;
    c.height = orig.height;
    const x = c.getContext('2d');
    x.drawImage(orig, 0, 0);
    for (const b of boxes) hideBox(x, b);
    return c.toDataURL('image/jpeg', 0.85);
  }
  const isOurs = (name) => {
    const key = String(name || '')
      .toLowerCase()
      .replace(/[^a-z]/g, '');
    return (view?.ours || []).some((o) => o.toLowerCase().replace(/[^a-z]/g, '') === key);
  };

  function review(file, n, total, pre) {
    return new Promise(async (resolve) => {
      const state = { boxes: [], recv: '', answer: null, orig: null, done: false };
      const finish = (v) => {
        if (state.done) return;
        state.done = true;
        rev.close();
        resolve(v);
      };
      $('proofRevTitle').textContent =
        total > 1 ? 'Screenshot ' + n + ' of ' + total : 'Check the screenshot';
      $('proofRevAmount').value = '';
      $('proofRevRecv').hidden = true;
      $('proofRevNote').textContent = '';
      $('proofRevReading').hidden = false;
      $('proofRevReading').textContent = 'Reading…';
      for (const id of ['proofRevYes', 'proofRevNo']) $(id).setAttribute('aria-pressed', 'false');
      const ok = () => {
        const amt = Number($('proofRevAmount').value.replace(/[^\d]/g, ''));
        const recvOk = !state.recv || state.answer === 'yes';
        $('proofRevAdd').disabled = !(amt > 0 && recvOk && state.orig);
        $('proofRevUndo').disabled = !state.boxes.length;
      };
      const draw = (temp) => {
        if (!state.orig) return;
        const x = cv.getContext('2d');
        x.drawImage(state.orig, 0, 0);
        for (const b of state.boxes) hideBox(x, b);
        if (temp) {
          x.strokeStyle = '#0a84ff';
          x.lineWidth = Math.max(3, cv.width / 300);
          x.strokeRect(temp.x, temp.y, temp.w, temp.h);
        }
      };
      $('proofRevAmount').oninput = ok;
      $('proofRevYes').onclick = () => {
        state.answer = 'yes';
        $('proofRevYes').setAttribute('aria-pressed', 'true');
        $('proofRevNo').setAttribute('aria-pressed', 'false');
        $('proofRevNote').textContent = 'Saved as our account. It will not be asked again.';
        ok();
      };
      $('proofRevNo').onclick = () => {
        state.answer = 'no';
        $('proofRevNo').setAttribute('aria-pressed', 'true');
        $('proofRevYes').setAttribute('aria-pressed', 'false');
        $('proofRevNote').textContent =
          'Not our account: this screenshot will not be added. Tap Skip.';
        ok();
      };
      $('proofRevUndo').onclick = () => {
        state.boxes.pop();
        draw();
        ok();
      };
      $('proofRevSkip').onclick = () => finish(null);
      rev.oncancel = (e) => {
        e.preventDefault();
        finish(null);
      };
      $('proofRevAdd').onclick = () => {
        if ($('proofRevAdd').disabled) return;
        finish({
          data: cv.toDataURL('image/jpeg', 0.85),
          amount: $('proofRevAmount').value,
          tid: state.tid || '',
          receiver: state.recv,
          ours: state.recv && state.answer === 'yes',
        });
      };
      // drag on the picture: hide more
      let start = null;
      const at = (e) => {
        const r = cv.getBoundingClientRect();
        return {
          x: ((e.clientX - r.left) * cv.width) / r.width,
          y: ((e.clientY - r.top) * cv.height) / r.height,
        };
      };
      const rect = (a, b) => ({
        x: Math.min(a.x, b.x),
        y: Math.min(a.y, b.y),
        w: Math.abs(a.x - b.x),
        h: Math.abs(a.y - b.y),
      });
      cv.onpointerdown = (e) => {
        if (!state.orig) return;
        start = at(e);
        cv.setPointerCapture?.(e.pointerId);
      };
      cv.onpointermove = (e) => start && draw(rect(start, at(e)));
      cv.onpointerup = (e) => {
        if (!start) return;
        const b = rect(start, at(e));
        start = null;
        if (b.w > 8 && b.h > 8) state.boxes.push(b);
        draw();
        ok();
      };
      ok();
      rev.showModal();
      // the picture, at most 1600 px (already read when several were chosen at once)
      let read = null;
      if (pre) {
        state.orig = pre.orig;
        cv.width = pre.orig.width;
        cv.height = pre.orig.height;
        read = pre.read;
        draw();
      } else {
        try {
          state.orig = await loadPicture(file);
          cv.width = state.orig.width;
          cv.height = state.orig.height;
          cv.classList.add('is-reading');
          draw();
        } catch (e) {
          $('proofRevReading').hidden = true;
          $('proofRevNote').textContent =
            'This picture could not be opened. Tap Skip and choose another.';
          return;
        }
        read = await readPicture(state.orig, (text) => ($('proofRevReading').textContent = text));
      }
      if (state.done) return;
      cv.classList.remove('is-reading');
      $('proofRevReading').hidden = true;
      if (read) {
        state.boxes.push(...read.hide);
        state.tid = read.tid;
        if (read.amount) $('proofRevAmount').value = String(read.amount);
        if (
          read.receiver &&
          !(view?.ours || []).some(
            (o) =>
              o.toLowerCase().replace(/[^a-z]/g, '') ===
              read.receiver.toLowerCase().replace(/[^a-z]/g, ''),
          )
        ) {
          state.recv = read.receiver;
          $('proofRevName').textContent = read.receiver;
          $('proofRevRecv').hidden = false;
        }
      }
      draw();
      const notes = [];
      if (!read)
        notes.push(
          'Could not read it. Drag over the sender’s name and number to hide them, and type the amount.',
        );
      else {
        notes.push(
          read.hide.length
            ? 'Sender hidden ✓ Drag to hide more.'
            : 'Sender not found: drag over their name and number to hide them.',
        );
        if (!read.amount) notes.push('Type the amount.');
        else if (!read.sure) notes.push('Check the amount.');
      }
      $('proofRevNote').textContent = notes.join(' ');
      ok();
      if (!read?.amount) $('proofRevAmount').focus();
    });
  }

  /* Every chosen screenshot gets a tile at once (Waiting, Reading 40%, Sending 60%, Saving…). One screenshot: the
     check sheet as always. Several: each is read in turn and added by itself when the reader found the amount and hid
     the sender (and the account is already known as ours); the others wait as "Check me" and get their check sheet
     one after another. Nothing is sent to a group by adding: proofs wait for the next post, and tapping one shows
     exactly what the group sees. */
  const drop = (it) => {
    const at = pend.indexOf(it);
    if (at >= 0) pend.splice(at, 1);
  };
  async function addFiles(files) {
    const list = [...files].filter(window.GLPending.isPicture);
    if (!list.length) return void note('Choose a screenshot (JPEG, PNG or WebP).', true);
    const room = (view?.max || 20) - (view?.shots?.length || 0) - pend.length;
    if (room < 1) return void note('You have 20 proofs. Remove one to add another.', true);
    const take = list.slice(0, room);
    const items = take.map((f, i) => ({ file: f, tile: window.GLPending.tile(f, i + 1) }));
    pend.push(...items);
    paint();
    window.GLPending.reveal(items[items.length - 1].tile);
    readerDown = false;
    adding++;
    const many = items.length > 1;
    const bad = [];
    const left = [];
    let added = 0;
    let checked = 0;
    if (list.length > take.length)
      bad.push('Only ' + take.length + ' more fit (20 proofs in all).');
    /* the proof goes up with its own bar; true when the server kept it */
    const send = async (it, r) => {
      if (r.ours && !(await call({ action: 'ours', name: r.receiver }))) {
        drop(it);
        paint();
        return;
      }
      it.tile.setState('run', 'Sending 0%', 8);
      const ok = await call(
        { action: 'add', data: r.data, amount: r.amount, tid: r.tid, receiver: r.receiver },
        '',
        {
          progress: (pct, saving) =>
            it.tile.setState(
              'run',
              saving ? 'Saving…' : 'Sending ' + pct + '%',
              saving ? 100 : 8 + pct * 0.9,
            ),
          before: () => drop(it),
        },
      );
      if (ok) added++;
      else bad.push(msg.textContent || 'It was not added.');
    };
    try {
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (!many) {
          it.tile.setState('run', 'Checking…', 0);
          const r = await review(it.file, 1, 1);
          if (r) await send(it, r);
          else drop(it);
          continue;
        }
        note('Reading ' + (i + 1) + ' of ' + items.length + '…');
        it.tile.setState('run', 'Reading…', 3);
        let orig;
        try {
          orig = await loadPicture(it.file);
        } catch (e) {
          bad.push((it.file.name || 'A picture') + ' could not be opened. Choose a JPEG or PNG.');
          drop(it);
          paint();
          continue;
        }
        const read = await readPicture(orig, (text, pct) => it.tile.setState('run', text, pct));
        const clear =
          read &&
          read.amount > 0 &&
          read.sure &&
          read.hide.length > 0 &&
          (!read.receiver || isOurs(read.receiver));
        if (!clear) {
          it.pre = { orig, read };
          it.tile.setState('need', 'Check me', 0);
          left.push(it);
          continue;
        }
        note('Adding ' + (i + 1) + ' of ' + items.length + '…');
        await send(it, {
          data: blurred(orig, read.hide),
          amount: String(read.amount),
          tid: read.tid || '',
          receiver: read.receiver && isOurs(read.receiver) ? read.receiver : '',
          ours: false,
        });
      }
      for (let k = 0; k < left.length; k++) {
        const it = left[k];
        note('Check screenshot ' + (items.indexOf(it) + 1) + ' of ' + items.length + '.');
        const r = await review(it.file, items.indexOf(it) + 1, items.length, it.pre);
        if (r) {
          checked++;
          await send(it, r);
        } else drop(it);
      }
    } finally {
      for (const it of items) drop(it);
      adding--;
      paint();
      window.GLPending.reveal(box.querySelector('.pt-add') || box.lastElementChild);
    }
    if (bad.length && !many && !added) note(bad[0], true);
    else if (bad.length)
      note((added ? added + ' added. ' : '') + bad.length + ' not added: ' + bad[0], true);
    else if (added)
      note(
        added +
          (added > 1 ? ' proofs added ✓' : ' proof added ✓') +
          (many && added > checked ? ' Tap one to see what the group sees.' : ''),
      );
    else if (many) note('Nothing was added.');
  }
  fileIn.onchange = () => {
    const files = [...fileIn.files];
    fileIn.value = '';
    if (files.length) addFiles(files);
  };
  box.addEventListener('dragover', (e) => {
    if (![...(e.dataTransfer?.types || [])].includes('Files')) return;
    e.preventDefault();
    e.stopPropagation();
    wrap.dataset.drop = '1';
  });
  box.addEventListener(
    'dragleave',
    (e) => !box.contains(e.relatedTarget) && delete wrap.dataset.drop,
  );
  box.addEventListener('drop', (e) => {
    e.preventDefault();
    e.stopPropagation();
    delete wrap.dataset.drop;
    delete poster.dataset.drop;
    if (e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files);
  });

  // opens with the Poster and files page
  // the row in Poster and files shows the counts
  new MutationObserver(() => poster.open && load()).observe(poster, {
    attributes: true,
    attributeFilter: ['open'],
  });
  if (poster.open) load();
  window.GLMoneyProof = { load, readReceipt, open: openPage };
})();
