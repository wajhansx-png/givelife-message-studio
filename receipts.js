/* Donation receipt (receipts.py): More -> Receipt.

   One screen: Name, Amount and six amounts on top, the receipt below, live. Until there is a name, its place shows the
   people who probably gave (DMed last; the phone's contacts) in big buttons. So a saved donor is two taps and no
   keyboard. WhatsApp comes only for a new donor. What is nearly always the same is filled in by itself and sits under one bar that says it: date (today), from (the name), for (the open case), how
   it was paid + its ID (kept with the receipt, not drawn on it).
   Screenshot reads all of that from the donor's payment picture, on this phone only.
   Saved by itself while typing. Send asks one thing, "Is the money in your account?", because the receipt says
   Received; then it goes once. A receipt that went out is locked: Fix a mistake cancels it and opens a new one. */
(() => {
  const $ = (id) => document.getElementById(id);
  if (!window.GLChoose || $('rcPage')) return;
  const make = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const W = 1080;
  const H = 1249;
  const GREEN = '#148447';
  const RED = '#d61920';
  const RED_MID = '#ef9a9f';
  const RED_SOFT = '#fceced';
  const INK = '#141823';
  const GREY = '#5f6472';
  const DAY = 864e5;
  const DRAFT = 'givelife-receipt-draft';
  const QUICK = [500, 1000, 2000, 3000, 5000, 10000];
  const money = (n) => Number(n || 0).toLocaleString('en-US');
  const iso = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  // the day in Pakistan, as the server counts it, wherever this phone is
  const karachi = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' });
  const today = () => karachi.format(new Date());
  const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
  const asDate = (s) => {
    const [y, m, d] = String(s || today())
      .split('-')
      .map(Number);
    return new Date(y, m - 1, d);
  };
  const nice = (s) => {
    const d = asDate(s);
    return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  };
  const keyOf = (t) =>
    String(t || '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}_]+/gu, ' ')
      .trim();
  const newId = () =>
    [...crypto.getRandomValues(new Uint8Array(16))]
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');

  async function api(body, path = '/receipts', wait = 60000) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), wait);
    try {
      const r = await fetch(path, {
        ...(body
          ? {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(body),
            }
          : {}),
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

  /* ---------- the page ---------- */
  const page = make('dialog', 'rc-page');
  page.id = 'rcPage';
  page.setAttribute('aria-labelledby', 'rcTitle');
  const cell = (id, label, attrs, cls = '') =>
    `<label class="rc-cell ${cls}" for="${id}"><span>${label}</span><input id="${id}" autocomplete="off" enterkeyhint="next" ${attrs}></label>`;
  page.innerHTML = `<header class="rc-top"><h2 id="rcTitle" tabindex="-1" autofocus>Receipt</h2><p id="rcSaved" role="status" aria-live="polite"></p></header>
<form class="rc-form" id="rcForm" novalidate>
<div class="rc-row rc-r1"><div class="rc-pick">${cell('rcName', 'Name', 'maxlength="60" autocapitalize="words" placeholder="Who gave?" role="combobox" aria-expanded="false" aria-controls="rcDonors" aria-autocomplete="list"')}<div class="rc-list" id="rcDonors" role="listbox" aria-label="Saved donors" hidden></div><em class="rc-has" id="rcHas" hidden>Saved number ✓</em></div>${cell('rcAmount', 'Amount', 'inputmode="numeric" maxlength="10" placeholder="Rs"')}</div>
<div class="rc-quick" id="rcQuick" role="group" aria-label="Amount"></div>
<div class="rc-row rc-r5"><button type="button" class="rc-fold" id="rcFold" aria-expanded="false" aria-controls="rcRest"><span id="rcFoldText"></span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>${cell('rcPhone', 'WhatsApp', 'type="tel" inputmode="tel" maxlength="24" placeholder="03…"', 'rc-tel')}<button type="button" class="rc-shot" id="rcShot"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M8 12h8"/></svg><span>Screenshot</span></button></div>
<div class="rc-rest" id="rcRest" hidden><div class="rc-row rc-r3"><label class="rc-cell rc-date" for="rcDate"><span>Date</span><b id="rcDateText" aria-hidden="true"></b><input id="rcDate" type="date"></label>${cell('rcFrom', 'From', 'maxlength="60" autocapitalize="words" placeholder="Name"')}<div class="rc-pick">${cell('rcFor', 'For', 'maxlength="60" autocapitalize="words" placeholder="Child" role="combobox" aria-expanded="false" aria-controls="rcCases" aria-autocomplete="list"')}<div class="rc-list" id="rcCases" role="listbox" aria-label="Your cases" hidden></div></div></div>
<div class="rc-row rc-r4"><label class="rc-cell rc-method" for="rcMethod"><span>Paid by</span><select id="rcMethod"><option value="">Choose</option><option>Easypaisa</option><option>JazzCash</option><option>Bank</option><option>Cash</option></select></label>${cell('rcTid', 'Payment ID', 'maxlength="40" placeholder="Optional"')}</div></div>
</form>
<p class="rc-note" id="rcNote" role="status" aria-live="polite"></p>
<div class="rc-stage" id="rcStage"><div class="rc-ask" id="rcAsk" hidden><h3 id="rcAskTitle">Who gave?</h3><div class="rc-tiles" id="rcTiles" role="group" aria-labelledby="rcAskTitle"></div></div><div class="rc-paper" id="rcPaper"><canvas id="rcCanvas" role="img" aria-label="The receipt"></canvas><button type="button" class="rc-big" id="rcBig" aria-label="See the receipt bigger"></button><button type="button" class="rc-photo" id="rcPhoto"><span></span></button></div></div>
<footer class="rc-bar"><button type="button" class="rc-back" id="rcBack" aria-label="Back"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m14.5 5-7 7 7 7"/></svg></button><button type="button" class="rc-side" id="rcHistory">Saved</button><button type="button" class="rc-back" id="rcMore" aria-label="More"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg></button><button type="button" class="rc-back rc-down" id="rcDown" aria-label="Download" hidden><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11m0 0 4.500-4.500M12 15l-4.500-4.500M5 19.500h14"/></svg></button><button type="button" class="rc-go" id="rcGo">Send</button></footer>
<input type="file" id="rcShotFile" accept="image/*" hidden><input type="file" id="rcPhotoFile" accept="image/*" hidden>`;
  document.body.append(page);
  const canvas = $('rcCanvas');
  const F = {
    name: $('rcName'),
    phone: $('rcPhone'),
    amount: $('rcAmount'),
    date: $('rcDate'),
    from: $('rcFrom'),
    for: $('rcFor'),
    method: $('rcMethod'),
    tid: $('rcTid'),
  };

  let rec = null; // the receipt on the screen: {id, number, state, donor_id, photo, made, checked, ...}
  let view = { items: [], next: '', photos: {}, today: {}, month: {} };
  /* a child's photo is added once: which photo belongs to which name is kept on the phone too */
  const PHOTOS = 'givelife-receipt-photos';
  const NEXT = 'givelife-receipt-next'; // a free number, so a new receipt has one at once (the server decides at the save)
  try {
    view.next = localStorage.getItem(NEXT) || '';
    view.photos = JSON.parse(localStorage.getItem(PHOTOS) || '{}') || {};
  } catch (e) {}
  function keepView(v) {
    view = v;
    try {
      localStorage.setItem(PHOTOS, JSON.stringify(v.photos || {}));
      localStorage.setItem(NEXT, v.next || '');
    } catch (e) {}
  }
  let donors = [];
  let cases = [];
  let fromTouched = false; // From follows Name until it is typed by hand
  let warn = null; // the same payment is on another receipt: {number, why}
  let busy = false;

  const locked = () => !!rec && rec.state !== 'draft';
  const amountOf = () => Number(F.amount.value.replace(/[^\d]/g, '')) || 0;
  const donor = () => donors.find((d) => d.id === rec?.donor_id);
  /* "Haris Giki 1500", "Ali 10k": the saved name carries notes; the receipt wants only the person's name */
  const personal = (d) =>
    (d.dm_name || '').trim() ||
    d.name
      .replace(/\b\d[\d,.]*\s*(k|lakh|lac)?\b/gi, '')
      .replace(/\b(giki|fast|lse|lums|donor|bhai|sir)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim() ||
    d.name;
  const now = () => ({
    name: F.name.value.trim(),
    from: F.from.value.trim() || F.name.value.trim(),
    for: F.for.value.trim(),
    amount: amountOf(),
    date: F.date.value || today(),
    method: F.method.value,
    tid: F.tid.value.trim(),
    phone: rec?.donor_id ? '' : F.phone.value.trim(),
    donor_id: rec?.donor_id || '',
  });

  let noteTimer = 0;
  function note(text, kind) {
    const n = $('rcNote');
    n.textContent = text || '';
    if (kind) n.dataset.kind = kind;
    else delete n.dataset.kind;
    clearTimeout(noteTimer);
    if (text && kind === 'ok')
      noteTimer = setTimeout(() => n.textContent === text && note(''), 5000);
  }

  /* ---------- the picture ---------- */
  let fontsReady = null;
  let inked = false; // the receipt's own letters are here
  const fonts = () =>
    (fontsReady ||= Promise.all(
      [
        ['Poppins GL', '500', 'poppins-500'],
        ['Poppins GL', '600', 'poppins-600'],
        ['Poppins GL', '700', 'poppins-700'],
      ].map(async ([family, weight, file]) => {
        const f = new FontFace(family, `url(/fonts/${file}.woff2)`, { weight });
        document.fonts.add(await f.load());
      }),
    )
      .then(() => {
        inked = true;
        sheet = null;
      })
      .catch(() => {
        fontsReady = null; // tried again at the next drawing; the phone's own font is used until then
      }));
  const pics = new Map(); // photo id -> ImageBitmap (pictures need the access key, so no plain <img>)
  /* a photo never changes under its id: the phone keeps it, so it is there at once and on a weak net */
  async function photoFile(id) {
    const url = '/receipt-photo/' + id;
    const box = await window.caches?.open(PHOTOS).catch(() => null);
    const kept = await box?.match(url, { ignoreVary: true }).catch(() => null);
    if (kept) return kept.blob();
    const r = await fetch(url);
    if (!r.ok) throw Error('no photo');
    await box?.put(url, r.clone()).catch(() => {});
    return r.blob();
  }
  function photo(id) {
    if (!id) return null;
    if (pics.has(id)) return pics.get(id);
    pics.set(id, null);
    photoFile(id)
      .then(createImageBitmap)
      .then((b) => {
        pics.set(id, b);
        paint();
      })
      .catch(() => pics.delete(id));
    return null;
  }
  async function photoReady(id) {
    for (let i = 0; id && !photo(id) && i < 50; i++) await new Promise((r) => setTimeout(r, 100));
    return !id || !!photo(id);
  }
  const font = (c, size, weight) =>
    (c.font = `${weight} ${size}px "Poppins GL", Poppins, system-ui, sans-serif`);
  /* one line in the middle; a long one gets smaller, never cut */
  function line(c, text, x, y, size, weight, color, max, min = 22) {
    c.fillStyle = color;
    font(c, size, weight);
    while (size > min && c.measureText(text).width > max) font(c, --size, weight);
    c.fillText(text, x, y, max);
  }
  function tick(c, x, y, r, w) {
    c.beginPath();
    c.arc(x, y, r, 0, 7);
    c.fillStyle = GREEN;
    c.fill();
    c.beginPath();
    c.moveTo(x - r * 0.44, y + r * 0.04);
    c.lineTo(x - r * 0.12, y + r * 0.36);
    c.lineTo(x + r * 0.46, y - r * 0.3);
    c.strokeStyle = '#fff';
    c.lineWidth = w;
    c.stroke();
  }
  function logo(c) {
    c.save();
    c.transform(0.9, 0, 0, 0.9, 17.1, 15.5);
    c.strokeStyle = '#0a0a0a';
    c.lineWidth = 14;
    c.beginPath();
    c.arc(116, 100, 38, 0.06, -0.68, false);
    c.stroke();
    c.strokeStyle = '#e31e26';
    c.lineWidth = 10;
    c.beginPath();
    for (const [x, y] of [
      [109, 105],
      [119, 105],
      [124.5, 120],
      [133.5, 90],
      [138.5, 105],
      [154, 105],
    ])
      c.lineTo(x, y);
    c.stroke();
    c.textAlign = 'left';
    font(c, 52, 700);
    const w = c.measureText('GiveLife').width;
    c.save();
    c.translate(181, 106);
    c.scale(210 / w, 1);
    c.fillStyle = '#0a0a0a';
    c.fillText('Give', 0, 0);
    c.fillStyle = '#e31e26';
    c.fillText('Life', c.measureText('Give').width, 0);
    c.restore();
    c.fillStyle = '#0a0a0a';
    font(c, 14.5, 600);
    let x = 217;
    for (const ch of 'FOUNDATION') {
      c.fillText(ch, x, 138);
      x += c.measureText(ch).width + 4.9;
    }
    c.restore();
  }
  const disc = (c, x, y, r, color) => {
    c.beginPath();
    c.arc(x, y, r, 0, 7);
    c.fillStyle = color;
    c.fill();
  };
  const block = (c, x, y, w, h, r, color) => {
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.fillStyle = color;
    c.fill();
  };
  /* pieces of one line side by side, centred on x; too wide = all of them smaller, never cut */
  function pieces(c, parts, x, y, size, max) {
    font(c, size, 700);
    while (size > 20 && c.measureText(parts.map((p) => p[0]).join('')).width > max)
      font(c, --size, 700);
    x -= c.measureText(parts.map((p) => p[0]).join('')).width / 2;
    c.textAlign = 'left';
    for (const [text, color] of parts) {
      c.fillStyle = color;
      c.fillText(text, x, y);
      x += c.measureText(text).width;
    }
  }
  /* everything that is the same on every receipt, drawn once and then only copied: a key while typing costs little */
  let sheet = null;
  function blankSheet() {
    const cv = make('canvas');
    cv.width = W;
    cv.height = H;
    const c = cv.getContext('2d', { alpha: false });
    c.lineCap = c.lineJoin = 'round';
    c.textBaseline = 'alphabetic';
    // the card with its red top
    c.fillStyle = '#ebebe9';
    c.fillRect(0, 0, W, H);
    c.save();
    c.beginPath();
    c.roundRect(28, 28, 1024, 1193, 34);
    c.clip();
    c.fillStyle = '#fff';
    c.fillRect(28, 28, 1024, 1193);
    c.fillStyle = RED;
    c.fillRect(28, 28, 1024, 12);
    c.fillStyle = '#f6f6f4';
    c.fillRect(28, 168, 1024, 228);
    c.restore();
    logo(c);
    c.textAlign = 'right';
    line(c, 'Donation receipt', 1000, 92, 28, 500, GREY, 420);
    c.textAlign = 'left';
    for (const [label, y] of [
      ['From', 458],
      ['For', 531],
    ]) {
      line(c, label, 80, y, 36, 500, GREY, 250);
      c.fillStyle = '#edeef0';
      c.fillRect(80, y + 23, 920, 2);
    }
    c.strokeStyle = INK;
    c.lineWidth = 6;
    c.beginPath();
    c.moveTo(469, 692);
    c.lineTo(605, 692);
    c.moveTo(589, 678);
    c.lineTo(606, 692);
    c.lineTo(589, 706);
    c.stroke();
    disc(c, 810, 693, 104, RED_SOFT);
    disc(c, 810, 667, 40.5, RED_MID);
    c.save();
    c.beginPath();
    c.arc(810, 693, 98, 0, 7);
    c.clip();
    disc(c, 810, 799, 78, RED_MID);
    c.restore();
    c.save();
    c.beginPath();
    c.arc(810, 693, 102.5, 0, Math.PI * 2);
    c.lineCap = 'butt';
    c.setLineDash([16, 12]);
    c.strokeStyle = RED;
    c.lineWidth = 7;
    c.stroke();
    c.restore();
    pieces(
      c,
      [
        ['Next child ', INK],
        ['needs help', RED],
      ],
      810,
      842,
      34,
      400,
    );
    // the hadith
    c.textAlign = 'center';
    const HADITH = 'The deeds Allah loves most are regular, even if small.';
    line(c, HADITH, 540, 912, 34, 700, INK, 926);
    line(c, 'Sahih Muslim 783', 540, 949, 26, 500, GREY, 860);
    // the ask
    block(c, 80, 978, 920, 92, 46, RED);
    block(c, 249, 993, 108, 63, 14, '#fff');
    c.textAlign = 'left';
    line(c, 'Your', 136, 1039, 42, 700, '#fff', 110);
    line(c, 'can answer a parent’s dua', 371, 1039, 42, 700, '#fff', 580);
    c.textAlign = 'center';
    line(c, 'YES', 303, 1039, 42, 700, RED, 90);
    c.fillStyle = '#e5e7e6';
    c.fillRect(80, 1094, 920, 2);
    // who signs, and where to find us
    c.textAlign = 'left';
    line(c, 'Wajdan Khan', 80, 1146, 32, 700, INK, 500);
    line(c, 'Founder, GiveLife', 80, 1183, 25, 500, GREY, 500);
    line(c, 'givelife_foundation_', 699, 1144, 28, 500, INK, 301);
    line(c, 'GiveLife Foundation', 699, 1184, 28, 500, INK, 301);
    c.strokeStyle = INK;
    c.lineWidth = 2.6;
    c.beginPath();
    c.roundRect(658.3, 1123.3, 24.4, 24.4, 7.5);
    c.stroke();
    c.beginPath();
    c.arc(670.5, 1135.5, 6, 0, 7);
    c.stroke();
    disc(c, 677.6, 1128.4, 1.7, INK);
    disc(c, 670.5, 1174.5, 15.5, INK);
    c.save();
    c.beginPath();
    c.arc(670.5, 1174.5, 15.6, 0, 7);
    c.clip();
    c.fillStyle = '#fff';
    c.fill(
      new Path2D(
        'M667.7 1191v-11.8h-4.3v-4.8h4.3v-3.4c0-4.200 2.500-6.500 6.300-6.500 1.500 0 2.900.2 3.700.3v4.100h-2.100c-2 0-2.700 1.100-2.700 2.500v3h4.600l-.8 4.800h-3.800v11.800z',
      ),
    );
    c.restore();
    return cv;
  }
  /* The owner's receipt (his picture of 23 Dec 2026), the same places, sizes and colours on its 1080 x 1249 sheet. */
  function draw(cv, r) {
    if (cv.width !== W || cv.height !== H) {
      cv.width = W;
      cv.height = H;
    }
    const c = cv.getContext('2d', { alpha: false });
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.lineCap = c.lineJoin = 'round';
    c.textBaseline = 'alphabetic';
    c.drawImage((sheet ||= blankSheet()), 0, 0);
    c.textAlign = 'right';
    line(c, r.number || 'GL-000000', 1000, 136, 34, 700, INK, 420);
    c.textAlign = 'center';
    line(c, 'Rs ' + (r.amount ? money(r.amount) : '…'), 540, 291, 124, 700, INK, 940, 60);
    // ✓ Received  23 Dec 2026, centred as one
    font(c, 36, 700);
    const got = c.measureText('Received').width;
    font(c, 36, 500);
    const day = nice(r.date);
    const x = 540 - (55 + got + 12 + c.measureText(day).width) / 2;
    tick(c, x + 21, 351, 21, 6);
    c.textAlign = 'left';
    line(c, 'Received', x + 55, 362, 36, 700, GREEN, 400);
    line(c, day, x + 55 + got + 12, 362, 36, 500, GREY, 400);
    const what = r.for
      ? /['’]s\b|\b(treatment|surgery|operation|medicines?|food|zakat|sadqa|sadaqah|fund)\b/i.test(
          r.for,
        )
        ? r.for
        : r.for + "'s treatment"
      : 'A child in need';
    for (const [value, y] of [
      [r.from || '…', 458],
      [what, 531],
    ]) {
      line(c, value, 350, y, 36, 700, INK, 650);
    }
    // the child helped now -> the next one
    const pic = photo(r.photo);
    disc(c, 270, 693, 104, RED_SOFT);
    if (pic) {
      c.save();
      c.beginPath();
      c.arc(270, 693, 103, 0, 7);
      c.clip();
      c.drawImage(pic, 167, 590, 206, 206);
      c.restore();
    } else {
      c.fillStyle = RED; // no photo yet: a heart
      c.beginPath();
      c.moveTo(270, 747);
      c.bezierCurveTo(192, 691, 218, 641, 248, 647);
      c.bezierCurveTo(262, 650, 268, 661, 270, 669);
      c.bezierCurveTo(272, 661, 278, 650, 292, 647);
      c.bezierCurveTo(322, 641, 348, 691, 270, 747);
      c.fill();
    }
    c.beginPath();
    c.arc(270, 693, 103.5, 0, 7);
    c.strokeStyle = INK;
    c.lineWidth = 7;
    c.stroke();
    const child = (r.for || '').replace(/['’]s\b.*$/, '').trim() || 'a child';
    pieces(c, [['You helped ' + child, INK]], 270, 842, 34, 400);
  }
  const shown = () => ({
    ...rec,
    ...now(),
    number: rec?.number,
    made: rec?.made,
    photo: photoOf(),
  });
  /* a receipt that went out keeps the photo it had; a new one takes the photo saved for that name */
  const photoOf = () => (locked() ? rec.photo : view.photos[keyOf(F.for.value)] || '');
  let frame = 0;
  let drawn = '';
  function paint() {
    if (!page.open || frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!rec) return;
      const r = shown();
      const key = JSON.stringify([
        r.number,
        r.amount,
        r.date,
        r.from,
        r.for,
        r.photo,
        !!photo(r.photo),
        inked,
      ]);
      if (key === drawn) return;
      drawn = key;
      draw(canvas, r);
      canvas.setAttribute(
        'aria-label',
        `Receipt ${r.number}: Rs ${money(r.amount)} from ${r.from || '…'}${r.for ? ' for ' + r.for : ''}, ${nice(r.date)}`,
      );
    });
  }
  function fit() {
    const k = Math.min(room.width / W, room.height / H, 1);
    if (!(k > 0)) return;
    const paper = $('rcPaper');
    paper.style.width = Math.floor(W * k) + 'px';
    paper.style.height = Math.floor(H * k) + 'px';
  }
  let room = { width: 0, height: 0 }; // the stage, measured once per size: no measuring while typing
  new ResizeObserver(([e]) => {
    room = e.contentRect;
    if (page.open && rec) (ask(), fit());
  }).observe($('rcStage'));
  const asBlob = (type = 'image/jpeg') => new Promise((ok) => canvas.toBlob(ok, type, 0.95));
  const asData = (blob) =>
    new Promise((ok, bad) => {
      const f = new FileReader();
      f.onload = () => ok(f.result);
      f.onerror = () => bad(Error('The picture could not be made.'));
      f.readAsDataURL(blob);
    });
  /* the exact picture that leaves the app: real fonts and photo first, then drawn once more */
  async function picture() {
    await fonts();
    if (!fontsReady) throw Error('No connection. The receipt could not be drawn. Try again.');
    if (!(await photoReady(photoOf()))) throw Error('The photo did not load. Try again.');
    draw(canvas, shown());
    drawn = '';
    return asBlob();
  }

  /* ---------- the form ---------- */
  const tile = (main, sub, fn, cls = '') => {
    const b = make('button', cls);
    b.type = 'button';
    b.append(make('b', '', main));
    if (sub) b.append(make('small', '', sub));
    b.addEventListener('click', fn);
    return b;
  };
  /* Nobody chosen yet: the place of the receipt shows who probably gave. From the first tap on it is the receipt */
  function ask() {
    const want = !locked() && !busy && !F.name.value.trim();
    const box = $('rcAsk');
    if (box.hidden === want) {
      box.hidden = !want;
      $('rcPaper').hidden = want;
      if (!want) fit();
    }
    if (!want) return;
    const { width, height } = room;
    const cols = width >= 600 ? 3 : 2;
    const list = people(cols * Math.max(2, Math.floor((height - 34) / 62)));
    const key = JSON.stringify([cols, list.map((t) => t.slice(0, 2))]);
    if (box.dataset.key === key) return; // the same tiles stay under the finger
    box.dataset.key = key;
    box.style.setProperty('--cols', cols);
    $('rcTiles').replaceChildren(...list.map((t) => tile(...t)));
  }
  /* what this donor usually gives takes the place of the amount closest to it */
  function amounts() {
    const d = donor();
    const usual = Math.round(Number(d?.name_amount || d?.normal_amount || 0));
    const list = [...QUICK];
    if (usual >= 100 && usual <= 1e7 && !list.includes(usual)) {
      const far = (n) => Math.abs(Math.log(n / usual));
      list[list.indexOf([...QUICK].sort((a, b) => far(a) - far(b))[0])] = usual;
    }
    list.sort((a, b) => a - b);
    const box = $('rcQuick');
    if (box.dataset.key !== list + '/' + usual) {
      box.dataset.key = list + '/' + usual;
      box.replaceChildren(
        ...list.map((n) => {
          const b = tile(money(n), n === usual ? 'Usual' : '', () => {
            F.amount.value = money(n);
            document.activeElement?.blur?.();
            touched(true);
          });
          b.dataset.n = n;
          return b;
        }),
      );
    }
    const at = amountOf();
    for (const b of box.children) {
      b.disabled = locked() || busy;
      b.setAttribute('aria-pressed', String(Number(b.dataset.n) === at));
    }
  }
  /* the people DMed last who have no receipt today, the likeliest to have paid; then the ways to a new donor */
  function people(cells) {
    const day = today();
    const done = new Set(
      view.items.filter((r) => r.date === day && r.state !== 'void').map((r) => keyOf(r.name)),
    );
    const when = (d) => Number(d.last_sent_at) || 0;
    const ago = (d) => {
      const h = (Date.now() / 1000 - when(d)) / 3600;
      return h < 1 ? 'DMed just now' : h < 48 ? `DMed ${Math.floor(h)}h ago` : 'Saved number';
    };
    const more = [['New donor', 'Type the name', () => F.name.focus(), 'rc-new']];
    if (navigator.contacts?.select) more.push(['Contacts', 'Name and number', contact, 'rc-new']);
    return [
      ...donors
        .filter((d) => d.has_number && !done.has(keyOf(d.name)))
        .sort((a, b) => when(b) - when(a) || (b.important || 0) - (a.important || 0))
        .slice(0, Math.max(0, cells - more.length))
        .map((d) => [d.name, ago(d), () => pick(d)]),
      ...more,
    ];
  }
  /* the phone's own contact list (Chrome on Android): one person, name and number at once */
  async function contact() {
    const mine = rec;
    try {
      const [p] = await navigator.contacts.select(['name', 'tel']);
      if (!p || rec !== mine || locked()) return;
      F.name.value = (p.name?.[0] || '').slice(0, 60);
      F.phone.value = p.tel?.[0] || '';
      if (!fromTouched) F.from.value = F.name.value;
      touched();
    } catch (e) {
      note('The contacts could not be opened. Type the name.', 'err');
    }
  }
  /* the WhatsApp box only for somebody whose number the app does not have */
  function askPhone() {
    const saved = !!rec?.donor_id;
    const ask = !saved && !!(F.phone.value.trim() || (F.name.value.trim() && $('rcDonors').hidden));
    page.querySelector('.rc-r5').dataset.tel = ask ? '1' : '';
    $('rcHas').hidden = !saved;
  }
  function buttons() {
    const v = now();
    const out = locked();
    page.dataset.state = rec?.state || 'draft';
    for (const f of Object.values(F)) f.disabled = out || busy;
    ask();
    amounts();
    askPhone();
    page.dataset.next = out ? '' : !v.name ? 'name' : !v.amount ? 'amount' : '';
    $('rcShot').disabled = out || busy;
    if (rec?.donor_id) F.phone.disabled = true;
    const go = $('rcGo');
    const canSend = !!(rec?.donor_id ? donor()?.has_number !== false : v.phone);
    go.disabled = busy || rec?.state === 'sending' || (!out && !(v.name && v.amount));
    if (busy) return;
    go.dataset.act =
      out && rec.state !== 'shared' ? 'new' : canSend ? 'send' : rec.got ? 'new' : 'keep';
    $('rcDown').hidden = go.dataset.act === 'keep';
    $('rcDown').disabled = go.disabled;
    const says =
      rec?.state === 'sending'
        ? 'Sending…'
        : go.dataset.act === 'new'
          ? 'New receipt'
          : go.dataset.act === 'send'
            ? 'Send to ' + (v.from.split(' ')[0] || 'donor')
            : 'Download';
    if (go.dataset.says !== says) {
      go.textContent = go.dataset.says = says;
      if (go.dataset.act === 'send' && go.scrollWidth > go.clientWidth) go.textContent = 'Send'; // a long name
    }
    const p = $('rcPhoto');
    p.hidden = out || !v.for;
    p.querySelector('span').textContent = photoOf() ? '' : 'Add photo';
    p.setAttribute('aria-label', (photoOf() ? 'Change the photo of ' : 'Add a photo of ') + v.for);
    p.dataset.has = photoOf() ? '1' : '';
  }
  const STATES = {
    draft: 'Saved',
    shared: 'Shared ✓',
    sending: 'Sending…',
    sent: 'Sent ✓',
    uncertain: 'Check WhatsApp',
    void: 'Cancelled',
  };
  function status(text) {
    const s = $('rcSaved');
    s.textContent =
      text || `${rec.number} · ${rec.saved ? (locked() ? STATES[rec.state] : 'Saved ✓') : 'New'}`;
  }
  function fill(r) {
    F.name.value = r.name || '';
    F.phone.value = r.donor_id ? 'Saved number ✓' : r.phone || '';
    F.amount.value = r.amount ? money(r.amount) : '';
    F.date.max = today();
    F.date.value = r.date || today();
    F.from.value = r.from || '';
    F.for.value = r.for || '';
    F.method.value = r.method || '';
    F.tid.value = r.tid || '';
    dateText();
  }
  function dateText() {
    const day =
      (F.date.value || today()) === today() ? 'Today' : nice(F.date.value).replace(/ \d+$/, '');
    $('rcDateText').textContent = day;
    // the bar says what is under it, so it is only opened to change something
    const v = now();
    $('rcFoldText').textContent = [
      day,
      v.for ? 'for ' + v.for : 'Add child',
      fromTouched && v.from !== v.name && 'from ' + v.from,
      v.method,
    ]
      .filter(Boolean)
      .join(' · ');
    $('rcFold').dataset.todo = v.for ? '' : '1';
  }
  function fold(open) {
    $('rcRest').hidden = !open;
    page.querySelector('.rc-form').dataset.open = open ? '1' : '';
    $('rcFold').setAttribute('aria-expanded', String(open));
  }
  $('rcFold').onclick = () => fold($('rcRest').hidden);
  function show(r) {
    rec = r;
    rec.ownFor ??= !!r.saved; // a receipt from the list keeps its child; a new one is always for the open case
    warn = null;
    fromTouched = !!r.from && r.from !== r.name;
    fill(r);
    fold(false);
    note(
      r.note || (r.state === 'uncertain' ? 'Not confirmed. Check the WhatsApp chat.' : ''),
      r.note || r.state === 'uncertain' ? 'err' : '',
    );
    status();
    buttons();
    paint();
  }
  const blank = (more = {}) => ({
    id: newId(),
    number: view.next || '',
    state: 'draft',
    saved: false,
    made: today(),
    date: today(),
    for: caseName(),
    ownFor: false,
    ...more,
  });
  const caseName = () =>
    (cases.find((c) => c.current)?.name || $('caseSelect')?.selectedOptions[0]?.textContent || '')
      .replace(/ · done ✓$/, '')
      .replace(/^\s*current case\s*$/i, '') // a case nobody named yet
      .replace(/\b(case|baby)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
  function forCase() {
    const name = caseName();
    if (rec.ownFor || !name || F.for.value === name) return;
    F.for.value = name;
    touched();
  }
  async function fresh(more) {
    show(blank(more));
    remember();
    try {
      keepView(await api());
      if (!rec.saved && view.next) rec.number = view.next;
      status();
      paint();
    } catch (e) {}
  }
  /* a phone may close the app while the gallery or WhatsApp is open: the typed receipt comes back */
  let keeping = 0;
  function remember() {
    clearTimeout(keeping);
    if (!rec) return;
    try {
      locked()
        ? localStorage.removeItem(DRAFT)
        : localStorage.setItem(DRAFT, JSON.stringify({ ...rec, ...now(), at: Date.now() }));
    } catch (e) {}
  }

  /* saved by itself: half a second after the last key, one save at a time, the newest text last */
  addEventListener('pagehide', () => page.open && remember());
  document.addEventListener('visibilitychange', () => document.hidden && page.open && remember());
  let timer = 0;
  let saving = null;
  /* now = chosen with a tap: saved at once, so Download and Send do not have to wait for it */
  function touched(now_) {
    if (locked()) return;
    rec.got = false; // changed after the download: not the picture he has
    dateText();
    clearTimeout(keeping);
    keeping = setTimeout(remember, 250);
    buttons();
    paint();
    clearTimeout(timer);
    const v = now();
    if (v.name && v.amount) {
      status(`${rec.number} · Saving…`);
      timer = setTimeout(
        () => save().catch((e) => note(e.message, 'err')),
        now_ === true ? 0 : 400,
      );
    } else status();
  }
  async function save() {
    clearTimeout(timer);
    while (saving) await saving.catch(() => {});
    const mine = rec;
    if (mine.state !== 'draft') return;
    const v = now();
    const sent = JSON.stringify(v);
    if (mine.last === sent) return void status();
    saving = api({ action: 'save', id: mine.id, number: mine.number, ...v });
    let d;
    try {
      d = await saving;
    } catch (e) {
      if (rec === mine) status(`${mine.number} · Not saved`);
      throw e;
    } finally {
      saving = null;
    }
    mine.last = sent;
    mine.saved = true;
    mine.number = d.receipt.number;
    if (view.next === mine.number) keepView({ ...view, next: '' }); // used
    mine.made = d.receipt.made;
    if (rec !== mine) return;
    warn = d.twin;
    if (JSON.stringify(now()) === sent) status();
    twinNote();
    remember();
    paint();
  }
  function twinNote() {
    const n = $('rcNote');
    if (warn)
      note(
        warn.why === 'id'
          ? `This payment ID is already on ${warn.number}.`
          : `${warn.number} has the same person, amount and day.`,
        'warn',
      );
    else if (n.dataset.kind === 'warn') note('');
  }

  F.amount.addEventListener('input', () => {
    const n = amountOf();
    F.amount.value = n ? money(Math.min(n, 1e7)) : '';
    touched();
  });
  F.name.addEventListener('input', (e) => {
    if (rec.donor_id) {
      rec.donor_id = ''; // another name: the saved donor's number no longer belongs to it
      F.phone.value = '';
    }
    if (e.inputType === 'insertFromPaste') splitNumber();
    if (!fromTouched) F.from.value = F.name.value;
    suggest();
    touched();
  });
  /* "Ali 0300 1234567" in the name (a contact pasted or typed): the number goes to its own box */
  function splitNumber() {
    const m = F.name.value.match(/\+?\d[\d\s()-]{8,}\d/);
    if (!m || rec.donor_id) return false;
    F.phone.value = m[0].trim();
    F.name.value = F.name.value
      .replace(m[0], ' ')
      .replace(/[\s:,-]+/g, ' ')
      .trim();
    if (!fromTouched) F.from.value = F.name.value;
    return true;
  }
  F.from.addEventListener('input', () => {
    fromTouched = !!F.from.value.trim();
    touched();
  });
  F.for.addEventListener('input', () => {
    rec.ownFor = !!F.for.value.trim();
    suggestCases();
    touched();
  });
  for (const k of ['phone', 'date', 'method', 'tid']) F[k].addEventListener('input', touched);
  F.date.addEventListener('click', () => {
    try {
      F.date.showPicker?.();
    } catch (e) {}
  });
  $('rcForm').addEventListener('submit', (e) => e.preventDefault());
  $('rcForm').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !e.target.matches('input')) return;
    e.preventDefault();
    if (e.target === F.name) {
      // only one saved donor fits: that one. More than one: never guess who gave
      const fits = [...$('rcDonors').querySelectorAll('button:not(.rc-new)')];
      if (!$('rcDonors').hidden && now().name && fits.length === 1) return void fits[0].click();
      hide($('rcDonors'), F.name);
    }
    const all = Object.values(F).filter((f) => !f.disabled && f.offsetParent);
    const order = [F.name, F.amount, F.phone, F.date, F.from, F.for, F.method, F.tid].filter((f) =>
      all.includes(f),
    );
    const next = order[order.indexOf(e.target) + 1];
    next ? next.focus() : e.target.blur();
  });

  /* ---------- pick a saved donor / a case ---------- */
  function choices(box, input, rows) {
    box.replaceChildren(
      ...rows.map(([main, sub, fn]) => {
        const b = make('button');
        b.type = 'button';
        b.setAttribute('role', 'option');
        b.append(make('b', '', main));
        if (sub) b.append(make('small', '', sub));
        b.addEventListener('pointerdown', (e) => e.preventDefault()); // the field keeps the keyboard until the pick
        b.addEventListener('click', () => {
          hide(box, input);
          fn();
        });
        return b;
      }),
    );
    box.hidden = !rows.length;
    input.setAttribute('aria-expanded', String(!!rows.length));
    askPhone();
  }
  const hide = (box, input) => {
    box.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    askPhone();
  };
  function suggest() {
    const q = keyOf(F.name.value);
    if (rec.donor_id) return hide($('rcDonors'), F.name);
    if (!q) return hide($('rcDonors'), F.name);
    const hits = q
      ? donors
          .filter((d) => (d.rcKey ??= ' ' + keyOf(d.name)).includes(' ' + q))
          .sort((a, b) => (b.important || 0) - (a.important || 0) || a.name.length - b.name.length)
          .slice(0, 4)
      : [];
    choices(
      $('rcDonors'),
      F.name,
      hits.map((d) => [d.name, d.has_number ? 'Saved number' : 'No number', () => pick(d)]),
    );
    if (!hits.length) return;
    const b = make('button', 'rc-new', 'New donor');
    b.type = 'button';
    b.setAttribute('role', 'option');
    b.addEventListener('pointerdown', (e) => e.preventDefault());
    b.addEventListener('click', () => {
      hide($('rcDonors'), F.name);
      toAmount();
    });
    $('rcDonors').append(b);
  }
  /* on a computer the amount can be typed at once; on a phone the big amounts are there, without a keyboard */
  function toAmount() {
    if (!amountOf() && matchMedia('(pointer: fine)').matches) F.amount.focus();
    else document.activeElement?.blur?.();
  }
  function pick(d) {
    rec.donor_id = d.has_number ? d.id : '';
    F.name.value = d.name.slice(0, 60);
    if (!fromTouched) F.from.value = personal(d).slice(0, 60);
    F.phone.value = d.has_number ? 'Saved number ✓' : '';
    touched();
    toAmount();
  }
  function suggestCases() {
    const q = keyOf(F.for.value);
    const names = [...new Set(cases.map((c) => c.name.replace(/\s+/g, ' ').trim()))];
    const hits = names.filter((n) => keyOf(n) !== q && (!q || keyOf(n).includes(q))).slice(0, 4);
    choices(
      $('rcCases'),
      F.for,
      hits.map((n) => [
        n,
        '',
        () => {
          F.for.value = n;
          rec.ownFor = true;
          touched();
          F.for.blur();
        },
      ]),
    );
  }
  F.name.addEventListener('focus', () => {
    if (rec.donor_id) F.name.select(); // one key replaces a wrong pick
    if (F.name.value.trim()) suggest();
  });
  F.for.addEventListener('focus', () => {
    F.for.select();
    const names = [...new Set(cases.map((c) => c.name))].filter((n) => n !== F.for.value);
    if (names.length > 0) suggestCases();
  });
  F.name.addEventListener('blur', () => {
    hide($('rcDonors'), F.name);
    if (!locked() && splitNumber()) touched();
  });
  F.for.addEventListener('blur', () => {
    hide($('rcCases'), F.for);
    if (!locked()) forCase(); // emptied: the open case comes back
  });

  /* ---------- the payment screenshot fills the form (read on this phone; never uploaded) ---------- */
  $('rcShot').onclick = () => $('rcShotFile').click();
  $('rcShotFile').onchange = () => {
    const f = $('rcShotFile').files[0];
    $('rcShotFile').value = '';
    if (f) readShot(f);
  };
  function dateIn(text) {
    const M = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
    let m = text.match(
      /\b(\d{1,2})[\s\-/.]*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s,\-/.]*(20\d\d)/i,
    );
    let d = m && new Date(+m[3], M.indexOf(m[2].toLowerCase()), +m[1]);
    if (
      !d &&
      (m = text.match(
        /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2}),?\s+(20\d\d)/i,
      ))
    )
      d = new Date(+m[3], M.indexOf(m[1].toLowerCase()), +m[2]);
    if (!d && (m = text.match(/\b(\d{1,2})[/\-.](\d{1,2})[/\-.](20\d\d)\b/)) && +m[2] <= 12)
      d = new Date(+m[3], +m[2] - 1, +m[1]);
    return d && iso(d) <= today() && Date.now() - d < 60 * DAY ? iso(d) : '';
  }
  async function readShot(file) {
    const mine = rec;
    const b = $('rcShot').querySelector('span');
    b.textContent = 'Reading…';
    $('rcShot').disabled = true;
    note('Reading the screenshot…');
    try {
      const r = await window.GLReadPayment(file);
      if (rec !== mine || locked()) return;
      const all = r.lines.join('\n');
      if (r.amount) F.amount.value = money(r.amount);
      if (r.tid) F.tid.value = r.tid;
      const date = dateIn(all);
      if (date) F.date.value = date;
      F.method.value = /jazz\s*cash/i.test(all)
        ? 'JazzCash'
        : /easy\s*paisa/i.test(all)
          ? 'Easypaisa'
          : F.method.value;
      if (r.sender && !F.name.value.trim()) {
        F.name.value = r.sender;
        if (!fromTouched) F.from.value = r.sender;
      }
      const theirs = r.receiver && !/wajdan/i.test(r.receiver) && !/8815\b/.test(all);
      note(
        theirs
          ? `The money went to “${r.receiver}”. Is this our account?`
          : r.amount
            ? 'Filled from the screenshot. Check it.'
            : 'The amount could not be read. Type it.',
        theirs ? 'err' : r.amount ? 'ok' : 'err',
      );
      touched();
    } catch (e) {
      note('The screenshot could not be read. Type the details.', 'err');
    } finally {
      b.textContent = 'Screenshot';
      buttons();
    }
  }

  /* ---------- the child's photo: drag and zoom in a circle, once per child ---------- */
  const crop = make('dialog', 'rc-crop');
  crop.id = 'rcCrop';
  crop.setAttribute('aria-labelledby', 'rcCropTitle');
  crop.innerHTML = `<h2 id="rcCropTitle">Photo</h2><p>Drag to move it</p><canvas id="rcCropCanvas" width="480" height="480" aria-label="The photo in its circle. Drag to move it."></canvas><label for="rcZoom"><span>Zoom</span><input id="rcZoom" type="range" min="1" max="4" step="0.01" value="1"></label><div class="rc-crop-bar"><button type="button" id="rcCropCancel">Cancel</button><button type="button" id="rcCropDone" class="primary">Use photo</button></div>`;
  document.body.append(crop);
  const cc = $('rcCropCanvas');
  let shot = null; // {bmp, x, y, k}: the middle of the circle on the photo (0..1) and the zoom
  function cropPaint(g = cc.getContext('2d'), size = 480, ring = true) {
    const { bmp, k } = shot;
    const side = Math.min(bmp.width, bmp.height) / k;
    const half = side / 2;
    shot.x = Math.min(1 - half / bmp.width, Math.max(half / bmp.width, shot.x));
    shot.y = Math.min(1 - half / bmp.height, Math.max(half / bmp.height, shot.y));
    g.drawImage(
      bmp,
      shot.x * bmp.width - half,
      shot.y * bmp.height - half,
      side,
      side,
      0,
      0,
      size,
      size,
    );
    if (!ring) return;
    g.save();
    g.beginPath();
    g.rect(0, 0, size, size);
    g.arc(size / 2, size / 2, size / 2 - 4, 0, 7, true);
    g.fillStyle = 'rgba(0,0,0,.65)';
    g.fill('evenodd');
    g.restore();
  }
  $('rcPhoto').onclick = () => $('rcPhotoFile').click();
  $('rcPhotoFile').onchange = async () => {
    const f = $('rcPhotoFile').files[0];
    $('rcPhotoFile').value = '';
    if (!f) return;
    try {
      shot = { bmp: await createImageBitmap(f), x: 0.5, y: 0.4, k: 1 };
    } catch (e) {
      return void note('This photo could not be opened. Choose a JPEG or PNG.', 'err');
    }
    $('rcZoom').value = 1;
    crop.showModal();
    cropPaint();
  };
  $('rcZoom').oninput = () => {
    shot.k = Number($('rcZoom').value);
    cropPaint();
  };
  cc.onpointerdown = (e) => {
    cc.setPointerCapture(e.pointerId);
    let [px, py] = [e.clientX, e.clientY];
    cc.onpointermove = (m) => {
      const per = Math.min(shot.bmp.width, shot.bmp.height) / shot.k / cc.clientWidth;
      shot.x -= ((m.clientX - px) * per) / shot.bmp.width;
      shot.y -= ((m.clientY - py) * per) / shot.bmp.height;
      [px, py] = [m.clientX, m.clientY];
      cropPaint();
    };
  };
  cc.onpointerup = cc.onpointercancel = () => (cc.onpointermove = null);
  $('rcCropCancel').onclick = () => crop.close();
  $('rcCropDone').onclick = async () => {
    const b = $('rcCropDone');
    b.disabled = true;
    b.textContent = 'Saving…';
    try {
      const o = make('canvas');
      o.width = o.height = 480;
      cropPaint(o.getContext('2d'), 480, false);
      const d = await api({
        action: 'photo',
        for: F.for.value,
        picture: o.toDataURL('image/jpeg', 0.9),
      });
      keepView({ ...view, photos: d.photos });
      crop.close();
      rec.last = ''; // the saved receipt takes the new photo too
      note('✓ Photo saved. The next receipts have it too.', 'ok');
      touched();
    } catch (e) {
      crop.close();
      note(e.message, 'err');
    } finally {
      b.disabled = false;
      b.textContent = 'Use photo';
    }
  };

  /* ---------- it goes out ---------- */
  function working(on, text) {
    busy = on;
    page.setAttribute('aria-busy', String(on));
    if (on) $('rcGo').textContent = text;
    buttons();
  }
  /* The receipt says Received: one question, and the way out for a second receipt for the same payment. */
  async function sure(verb, donated) {
    const v = now();
    const title =
      (warn && rec.state === 'draft'
        ? warn.why === 'id'
          ? `⚠️ Payment ID already on ${warn.number}. `
          : `⚠️ Same as ${warn.number}. `
        : '') + `Is Rs ${money(v.amount)} in your account?`;
    return window.GLChoose(
      title,
      donated
        ? [
            [`Yes, ${verb} and mark as Donated`, 'donated'],
            [`Yes, only ${verb}`, 'yes'],
          ]
        : [[`Yes, ${verb}`, 'yes']],
    );
  }
  /* saved and compared with the other receipts before the question is asked */
  async function settled() {
    if (locked()) return true;
    try {
      await save();
      return true;
    } catch (e) {
      note(e.message, 'err');
      return false;
    }
  }
  async function send(again) {
    if (busy || !(await settled())) return;
    const d = donor();
    const v = now();
    const mark = !again && d && !d.donated && keyOf(v.for) === keyOf(caseName());
    const ok = again
      ? await window.GLChoose(`Send ${rec.number} to ${v.from} again?`, [['Send again', 'yes']])
      : rec.checked
        ? 'yes'
        : await sure('send', mark);
    if (!ok || busy) return;
    const mine = rec;
    working(true, 'Sending…');
    note('');
    try {
      await save();
      const pic = await asData(await picture());
      const r = await api(
        {
          action: 'send',
          id: mine.id,
          picture: pic,
          checked: true,
          twin_ok: !!warn,
          again: again === true,
          mark_donated: ok === 'donated',
        },
        '/receipts',
        400000,
      );
      busy = false;
      if (r.donated && d) d.donated = true;
      if (rec === mine) {
        show({ ...r.receipt, saved: true });
        if (r.receipt.state === 'sent')
          note(`✓ Sent to ${r.receipt.from}${r.donated ? ' · marked as Donated' : ''}`, 'ok');
      }
    } catch (e) {
      busy = false;
      await reread(mine, e);
    } finally {
      busy = false;
      page.setAttribute('aria-busy', 'false');
      remember();
      buttons();
    }
  }
  /* no clear answer: what the server saved is the truth (it may still be sending) */
  async function reread(mine, error) {
    let r = null;
    try {
      keepView(await api());
      r = view.items.find((x) => x.id === mine.id);
    } catch (e) {}
    if (rec !== mine) return;
    if (r && r.state !== 'draft') {
      show({ ...r, saved: true });
      if (r.state === 'sending')
        setTimeout(() => page.open && rec?.id === r.id && reread(rec), 4000);
    } else note(error?.message || 'Not sent. Try again.', 'err');
  }
  const fileName = () => `GiveLife receipt ${rec.number}.jpg`;
  function toDevice(blob) {
    const a = make('a');
    a.href = URL.createObjectURL(blob);
    a.download = fileName();
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  /* one tap, no question (owner, 2026-12-23). So it says nothing about the money: the receipt stays saved as it is,
     open for a correction, and Send still asks */
  async function download() {
    if (busy || !(await settled())) return;
    const mine = rec;
    working(true, 'Downloading…');
    try {
      toDevice(await picture());
      mine.got = true;
      note('✓ Downloaded and saved', 'ok');
    } catch (e) {
      note(e.message, 'err');
    } finally {
      busy = false;
      page.setAttribute('aria-busy', 'false');
      remember();
      buttons();
    }
  }
  async function share() {
    if (busy || !(await settled())) return;
    const mine = rec;
    if (!rec.checked && !locked() && !(await sure('share', false))) return;
    working(true, 'Opening…');
    try {
      await save();
      const blob = await picture();
      const file = new File([blob], fileName(), { type: 'image/jpeg' });
      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file] });
        } catch (e) {
          if (e.name === 'AbortError') return; // closed without sharing: nothing went out
          throw e;
        }
      } else toDevice(blob);
      const d = await api({ action: 'shared', id: mine.id, checked: true, twin_ok: !!warn });
      busy = false;
      if (rec === mine) {
        show({ ...d.receipt, saved: true });
        note('✓ Shared', 'ok');
      }
    } catch (e) {
      note(e.message, 'err');
    } finally {
      busy = false;
      page.setAttribute('aria-busy', 'false');
      remember();
      buttons();
    }
  }
  async function cancel() {
    const r = await api({ action: 'void', id: rec.id });
    return r.receipt;
  }
  $('rcGo').onclick = () => {
    const act = $('rcGo').dataset.act;
    if (act === 'new') return void fresh();
    act === 'send' ? send() : download();
  };
  $('rcDown').onclick = download;
  $('rcMore').onclick = async () => {
    const st = rec.state;
    const v = now();
    const full = v.name && v.amount;
    const again = st === 'sent' || st === 'uncertain';
    const list = [
      ...(full && st !== 'void' ? [['Share', 'share']] : []),
      ...(again ? [['Send again', 'again']] : []),
      // a new donor's number box is in its place
      ...(st === 'draft' && !$('rcShot').offsetParent
        ? [['Read a payment screenshot', 'shot']]
        : []),
      ...(again || st === 'shared' ? [['Fix a mistake', 'fix']] : []),
      ...(st === 'draft' || st === 'shared' ? [['New receipt', 'new']] : []),
      ...(rec.saved && st !== 'void' && st !== 'sending'
        ? [['Cancel this receipt', 'void', true]]
        : []),
    ];
    const what = await window.GLChoose(rec.number, list);
    try {
      if (what === 'share') await share();
      else if (what === 'shot') $('rcShotFile').click();
      else if (what === 'again') await send(true);
      else if (what === 'new') {
        if (!locked() && full) await save();
        await fresh();
        F.name.focus();
      } else if (what === 'fix') {
        // the donor has the old one: it is cancelled, and a new number starts with the same details
        const { name, from, amount, date, method, tid, donor_id } = rec;
        const old = rec.number;
        const forWhom = rec.for;
        await cancel();
        await fresh({ name, from, amount, date, method, tid, donor_id, for: forWhom });
        note(`${old} is cancelled. Correct it here, then send.`, 'ok');
        touched();
      } else if (what === 'void') {
        show({ ...(await cancel()), saved: true });
        note(`${rec.number} is cancelled. It stays in Saved.`, 'ok');
        remember();
      }
    } catch (e) {
      note(e.message, 'err');
    }
  };

  /* ---------- bigger ---------- */
  const big = make('dialog', 'rc-zoom');
  big.id = 'rcZoomed';
  big.setAttribute('aria-label', 'The receipt, bigger');
  big.innerHTML = '<img alt=""><button type="button">Done</button>';
  document.body.append(big);
  big.onclick = () => big.close();
  $('rcBig').onclick = () => {
    const i = big.querySelector('img');
    i.src = canvas.toDataURL('image/png');
    i.alt = canvas.getAttribute('aria-label');
    big.showModal();
  };

  /* ---------- Saved: every receipt, search, totals ---------- */
  const hist = make('dialog', 'rc-page rc-hist');
  hist.id = 'rcHist';
  hist.setAttribute('aria-labelledby', 'rcHistTitle');
  hist.innerHTML = `<header class="rc-top"><h2 id="rcHistTitle" tabindex="-1" autofocus>Saved receipts</h2><p id="rcSum"></p></header><div class="rc-rows" id="rcRows"></div><footer class="rc-bar"><button type="button" class="rc-back" id="rcHistBack" aria-label="Back"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m14.5 5-7 7 7 7"/></svg></button><label class="rc-find" for="rcFind"><span>Search receipts</span><input id="rcFind" type="search" autocomplete="off" placeholder="Name, number, amount"></label></footer>`;
  document.body.append(hist);
  function rows(v) {
    const m = nice(today()).split(' ')[1];
    $('rcSum').textContent =
      `Today Rs ${money(v.today.sum)} · ${m} Rs ${money(v.month.sum)} (${v.month.n})`;
    $('rcRows').replaceChildren(
      ...v.items.map((r) => {
        const b = make('button', 'rc-item');
        b.type = 'button';
        b.dataset.state = r.state;
        const left = make('span', 'rc-item-l');
        left.append(make('b', '', r.name), make('small', '', `${r.number} · ${nice(r.date)}`));
        const right = make('span', 'rc-item-r');
        right.append(
          make('b', '', 'Rs ' + money(r.amount)),
          make('small', '', STATES[r.state] || ''),
        );
        b.append(left, right);
        b.onclick = async () => {
          if (!locked() && rec.name !== undefined && now().name && now().amount)
            await save().catch(() => {});
          show({ ...r, saved: true });
          remember();
          hist.close();
        };
        return b;
      }),
    );
    if (!v.items.length)
      $('rcRows').append(
        make(
          'p',
          'rc-empty',
          $('rcFind').value
            ? 'No receipt found.'
            : 'No receipts yet. Every receipt you make is saved here.',
        ),
      );
  }
  let findTimer = 0;
  let findNo = 0;
  async function find() {
    const no = ++findNo;
    const q = $('rcFind').value.trim();
    try {
      const v = await api(null, '/receipts' + (q ? '?q=' + encodeURIComponent(q) : ''));
      if (no !== findNo) return;
      if (!q) keepView(v);
      rows(v);
    } catch (e) {
      if (no === findNo && !$('rcRows').childElementCount)
        $('rcRows').replaceChildren(make('p', 'rc-empty', e.message));
    }
  }
  $('rcFind').oninput = () => {
    clearTimeout(findTimer);
    findTimer = setTimeout(find, 250);
  };
  $('rcHistory').onclick = async () => {
    $('rcFind').value = '';
    if (view.month?.sum !== undefined) rows(view);
    hist.showModal();
    if (!locked() && now().name && now().amount) await save().catch(() => {});
    find();
  };
  $('rcHistBack').onclick = () => hist.close();

  /* ---------- open / close ---------- */
  $('rcBack').onclick = () => page.close();
  page.addEventListener('close', () => {
    if (!locked() && now().name && now().amount) save().catch(() => {});
  });
  async function load() {
    const [v, d, c] = await Promise.allSettled([
      api(),
      api(null, '/donors?tab=all'),
      api(null, '/cases'),
    ]);
    if (c.status === 'fulfilled') cases = c.value.cases || [];
    if (d.status === 'fulfilled') donors = d.value.items || [];
    if (v.status === 'fulfilled') {
      keepView(v.value);
      const kept = view.items.find((r) => r.id === rec.id);
      if (kept && kept.state !== 'draft') return void fresh(); // it went out from another phone
      if (kept) rec.saved = true;
      else if (!rec.saved && view.next && !now().name) rec.number = view.next;
      if (!rec.number) rec.number = view.next;
    } else note(v.reason.message, 'err');
    if (!locked()) forCase();
    status();
    buttons();
    paint();
  }
  function open() {
    if (page.open) return;
    let d = null;
    try {
      d = JSON.parse(localStorage.getItem(DRAFT) || 'null');
      donors = JSON.parse(localStorage.getItem('givelife-donor-list') || '[]');
    } catch (e) {}
    if (!Array.isArray(donors)) donors = [];
    cases = []; // the case may have been switched since the last time
    page.showModal();
    const keep = d && d.id && d.name && !d.got && Date.now() - d.at < DAY;
    if (keep && !d.ownFor) d.for = caseName() || d.for;
    show(keep ? { ...d, state: 'draft', last: '' } : blank());
    fonts().then(paint);
    load();
    if (!keep && matchMedia('(min-width: 900px)').matches) F.name.focus(); // a phone shows the receipt first
  }
  /* the letters and the child's photo are ready before the page is opened */
  setTimeout(() => {
    fonts().then(() => (sheet ||= blankSheet()));
    photo(view.photos[keyOf(caseName())]);
  }, 2500);
  window.GLReceipt = { open, draw };
})();
