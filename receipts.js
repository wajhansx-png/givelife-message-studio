/* Donation receipt (receipts.py): More -> Receipt.

   One screen, the same with and without the keyboard. On top what is typed: Name, Amount. In the middle the receipt,
   live. At the thumb what is tapped: six amounts, Download, Send. Nobody chosen yet: the middle asks "Who gave?" (DMed
   last first; the glass finds anybody saved), so a saved donor is two taps and no keyboard. With the keyboard open the
   middle shows the part of the receipt that is being typed, as wide as the screen.
   What is nearly always the same is filled in by itself and sits behind one bar that says it: date (today), from (the
   name), for (the open case), how it was paid + its ID (kept with the receipt, not drawn on it). A tap on a line of the
   receipt changes that line. The WhatsApp box comes when Send is tapped for somebody without a number.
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
  /* only what is different is written, and in place: the rest of the app watches the page and would wake up for every
     letter typed */
  const put = (e, text) => {
    const t = e.firstChild;
    if (t && t === e.lastChild && t.nodeType === 3) t.data === text || (t.data = text);
    else if (e.textContent !== text) e.textContent = text;
  };
  const W = 1080;
  const H = 1250;
  const RED = '#e21b22';
  const INK = '#080808';
  const YELLOW = '#ffe35c';
  const DAY = 864e5;
  const DRAFT = 'givelife-receipt-draft';
  const QUICK = [500, 1000, 2000, 3000, 5000, 10000];
  const commas = new Intl.NumberFormat('en-US');
  const money = (n) => commas.format(Number(n || 0));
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
  const svg = (d, w = 2) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
  const LEFT = 'm14.500 5-7 7 7 7';
  const GLASS = 'M10.500 4a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13zM15.300 15.300 20 20';
  const CROSS = 'm7 7 10 10M17 7 7 17';
  const ARROW = 'M12 4v11m0 0 4.500-4.500M12 15l-4.500-4.500M5 19.500h14';
  const TICK = 'm5 12.500 4.500 4.500L19 7.500';
  const SCAN =
    'M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M8 12h8';
  const CARD =
    'M6 4h12a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H6zM4 8h2M4 12h2M4 16h2M12.500 11.500a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM9 16.500c.4-1.800 1.700-2.700 3.500-2.700s3.100.9 3.500 2.700';
  /* one-line text areas, not inputs: over the keyboard Chrome on Android gives every input a strip of its own (key, card,
     pin) and never a text area, so the page keeps 64px more while typing (owner's phone, 2026-12-23) */
  const cell = (id, label, attrs, cls = '') =>
    `<label class="rc-cell ${cls}" for="${id}"><span>${label}</span><textarea id="${id}" rows="1" autocomplete="off" autocorrect="off" spellcheck="false" ${attrs}></textarea></label>`;
  page.innerHTML = `<header class="rc-top"><h2 id="rcTitle" tabindex="-1" autofocus>Receipt</h2><p id="rcSaved" role="status" aria-live="polite"></p></header>
<form class="rc-form" id="rcForm" novalidate>
<div class="rc-r1"><div class="rc-pick">${cell('rcName', 'Name<em id="rcHas" hidden> · Number ✓</em>', 'aria-label="Name" maxlength="60" autocapitalize="words" enterkeyhint="next" placeholder="Type the name"')}<button type="button" class="rc-x" id="rcClear" aria-label="Clear the name" hidden>${svg(CROSS)}</button></div>${cell('rcAmount', 'Amount', 'inputmode="numeric" maxlength="10" enterkeyhint="done" placeholder="Rs"')}</div>
<div class="rc-quick" id="rcQuick" role="group" aria-label="Amount"></div>
<div class="rc-line"><h3 id="rcAskTitle">Who gave?</h3><button type="button" class="rc-ic" id="rcSeek" aria-label="Find a saved donor">${svg(GLASS)}</button><button type="button" class="rc-fold" id="rcFold" aria-expanded="false" aria-controls="rcRest"><span id="rcFoldText"></span>${svg('m6 9 6 6 6-6', 2.2)}</button><button type="button" class="rc-side" id="rcHistory" aria-label="Saved receipts">Saved</button><button type="button" class="rc-ic" id="rcMore" aria-label="More"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg></button></div>
<div class="rc-rest" id="rcRest" hidden><div class="rc-r3"><label class="rc-cell rc-date" for="rcDate"><span>Date</span><b id="rcDateText" aria-hidden="true"></b><input id="rcDate" type="date"></label>${cell('rcFrom', 'From', 'maxlength="60" autocapitalize="words" enterkeyhint="next" placeholder="Name"')}${cell('rcFor', 'For', 'maxlength="60" autocapitalize="words" enterkeyhint="next" placeholder="Child"')}</div><div class="rc-r4"><label class="rc-cell rc-method" for="rcMethod"><span>Paid by</span><select id="rcMethod"><option value="">Choose</option><option>Easypaisa</option><option>JazzCash</option><option>Bank</option><option>Cash</option></select></label>${cell('rcTid', 'Payment ID', 'maxlength="40" enterkeyhint="done" placeholder="Optional"')}</div></div>
<div class="rc-stage" id="rcStage"><div class="rc-ask" id="rcAsk" hidden><div class="rc-tiles" id="rcTiles" role="group" aria-labelledby="rcAskTitle"></div></div><div class="rc-paper" id="rcPaper"><div class="rc-sheet" id="rcSheet"><canvas id="rcCanvas" role="img" aria-label="The receipt"></canvas><button type="button" class="rc-big" id="rcBig" aria-label="See the receipt bigger"></button><button type="button" class="rc-photo" id="rcPhoto"><span></span></button></div></div><p class="rc-note" id="rcNote" role="status" aria-live="polite"></p></div>
<footer class="rc-bar"><button type="button" class="rc-round" id="rcBack" aria-label="Back">${svg(LEFT, 2.2)}</button><button type="button" class="rc-way" id="rcShot">${svg(SCAN, 1.8)}<span>Screenshot</span></button><button type="button" class="rc-way" id="rcBook" hidden>${svg(CARD, 1.8)}<span>Contacts</span></button>${cell('rcPhone', 'WhatsApp', 'inputmode="tel" maxlength="24" enterkeyhint="done" placeholder="03…"', 'rc-tel')}<button type="button" class="rc-down" id="rcDown">${svg(ARROW)}<span>Download</span></button><button type="button" class="rc-go" id="rcGo"><span>New donor</span></button></footer>
</form>
<input type="file" id="rcShotFile" accept="image/*" hidden><input type="file" id="rcPhotoFile" accept="image/*" hidden>`;
  document.body.append(page);
  $('rcBook').hidden = !navigator.contacts?.select; // the phone's own contact list: Chrome on Android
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
  let typing = false; // a text field is in use: on a phone the keyboard is open
  let finding = false; // the list follows what is typed in Name
  let telling = false; // Send was tapped for somebody without a number: its box is in the bar
  let did = 0; // just downloaded: its button says so for a moment
  /* the fields beside the receipt: a computer, or a phone on its side */
  const WIDE = matchMedia('(min-width: 900px), (min-width: 600px) and (max-height: 560px)');
  const MOUSE = matchMedia('(pointer: fine)');
  const toName = () => MOUSE.matches && WIDE.matches && F.name.focus(); // a phone shows who probably gave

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
    put(n, text || '');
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
  function tick(c, x, y) {
    disc(c, x, y, 21, RED);
    c.beginPath();
    c.moveTo(x - 7.5, y);
    c.lineTo(x - 2.5, y + 5);
    c.lineTo(x + 8, y - 6);
    c.strokeStyle = '#fff';
    c.lineWidth = 3.4;
    c.stroke();
  }
  function logo(c) {
    c.save();
    c.transform(0.856, 0, 0, 0.856, 23.2, 5.9);
    c.strokeStyle = INK;
    c.lineWidth = 14;
    c.beginPath();
    c.arc(116, 100, 38, 0.06, -0.68, false);
    c.stroke();
    c.strokeStyle = RED;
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
    c.restore();
    c.textAlign = 'left';
    line(c, 'Give', 181.6, 96.5, 46, 700, INK, 200);
    line(c, 'Life', 181.6 + c.measureText('Give').width, 96.5, 46, 700, RED, 200);
    c.fillStyle = INK;
    font(c, 14, 600);
    const gap = (147.5 - c.measureText('FOUNDATION').width) / 9;
    let x = 216;
    for (const ch of 'FOUNDATION') {
      c.fillText(ch, x, 124);
      x += c.measureText(ch).width + gap;
    }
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
    // a white card in a red frame, the amount on black
    c.fillStyle = RED;
    c.fillRect(0, 0, W, H);
    block(c, 28, 28, 1024, 1194, 28, '#fff');
    c.fillStyle = INK;
    c.fillRect(28, 156, 1024, 213);
    logo(c);
    c.textAlign = 'right';
    line(c, 'Donation receipt', 1000, 73, 24, 500, INK, 420);
    c.textAlign = 'center';
    line(c, 'From', 540, 408, 26, 500, INK, 250);
    c.strokeStyle = INK;
    c.lineWidth = 6;
    c.beginPath();
    c.moveTo(470, 670);
    c.lineTo(603, 670);
    c.moveTo(583, 654);
    c.lineTo(603, 670);
    c.lineTo(583, 686);
    c.stroke();
    // the next child: 23 dashes around a person
    disc(c, 806, 647, 24, RED);
    c.save();
    c.beginPath();
    c.rect(740, 670, 132, 49);
    c.clip();
    disc(c, 806, 723, 44, RED);
    c.restore();
    c.save();
    c.beginPath();
    c.arc(806, 667, 89, 0.063, 0.063 + Math.PI * 2);
    c.lineCap = 'butt';
    c.setLineDash([15.9, (89 * Math.PI * 2) / 23 - 15.9]);
    c.strokeStyle = RED;
    c.lineWidth = 8;
    c.stroke();
    c.restore();
    pieces(
      c,
      [
        ['Next child ', INK],
        ['needs help', RED],
      ],
      806,
      804,
      32,
      388,
    );
    // the hadith
    c.textAlign = 'center';
    const HADITH = 'The deeds Allah loves most are regular, even if small.';
    line(c, HADITH, 540, 882, 31, 700, INK, 926);
    line(c, 'Sahih Muslim 783', 540, 923, 22, 500, INK, 860);
    // the ask
    block(c, 80, 960, 920, 86, 43, RED);
    block(c, 247, 971, 112, 63, 11, YELLOW);
    c.textAlign = 'left';
    line(c, 'Your', 128, 1017, 42, 700, '#fff', 110);
    line(c, 'can answer a parent’s dua', 378, 1017, 42, 700, '#fff', 580);
    c.textAlign = 'center';
    line(c, 'YES', 303, 1017, 41, 700, INK, 90);
    c.fillStyle = INK;
    c.fillRect(80, 1092, 920, 3);
    // who signs, and where to find us
    c.textAlign = 'left';
    line(c, 'Wajdan Khan', 80, 1150, 32, 700, INK, 500);
    line(c, 'Founder, GiveLife', 80, 1189, 24, 500, INK, 500);
    line(c, 'givelife_foundation_', 720, 1144, 26, 500, INK, 281);
    line(c, 'GiveLife Foundation', 720, 1185, 26, 500, INK, 281);
    // Instagram, then Facebook
    c.save();
    c.translate(694, 1136);
    c.scale(0.9, 0.9);
    c.translate(-670.5, -1135.5);
    c.strokeStyle = INK;
    c.lineWidth = 2.6;
    c.beginPath();
    c.roundRect(658.3, 1123.3, 24.4, 24.4, 7.5);
    c.stroke();
    c.beginPath();
    c.arc(670.5, 1135.5, 6, 0, 7);
    c.stroke();
    disc(c, 677.6, 1128.4, 1.7, INK);
    c.restore();
    c.save();
    c.translate(694, 1177);
    c.scale(0.84, 0.84);
    c.translate(-670.5, -1174.5);
    disc(c, 670.5, 1174.5, 15.5, INK);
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
  /* The owner's receipt (his picture of 24 Dec 2026: the red frame, the donor's name big in the middle): the same places, sizes and colours on its 1080 x 1250 sheet. */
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
    line(c, r.number || 'GL-000000', 1000, 122, 36, 700, INK, 420);
    c.textAlign = 'center';
    line(c, 'Rs ' + (r.amount ? money(r.amount) : '…'), 540, 270, 112, 700, '#fff', 940, 60);
    // ✓ Received  23 Dec 2026, centred as one
    font(c, 34, 700);
    const got = c.measureText('Received').width;
    font(c, 34, 500);
    const day = nice(r.date);
    const x = 540 - (56 + got + 14 + c.measureText(day).width) / 2;
    tick(c, x + 21, 323);
    c.textAlign = 'left';
    line(c, 'Received', x + 56, 335, 34, 700, '#fff', 400);
    line(c, day, x + 56 + got + 14, 335, 34, 500, '#fff', 400);
    const what = r.for
      ? /['’]s\b|\b(treatment|surgery|operation|medicines?|food|zakat|sadqa|sadaqah|fund)\b/i.test(
          r.for,
        )
        ? r.for
        : r.for + "'s treatment"
      : 'a child in need';
    // who gave: the biggest words after the amount (a long name gets smaller, never cut)
    c.textAlign = 'center';
    const name = r.from || '…';
    font(c, 76, 700);
    const size = Math.max(22, Math.min(76, Math.floor((76 * 920) / c.measureText(name).width)));
    line(c, name, 540, 490 - (76 - size) * 0.35, size, 700, INK, 920); // smaller: still in the middle
    line(c, 'For ' + what, 540, 548, 31, 500, INK, 920);
    // the child helped now -> the next one
    const pic = photo(r.photo);
    if (pic) {
      c.save();
      c.beginPath();
      c.arc(274, 667, 88, 0, 7);
      c.clip();
      c.drawImage(pic, 186, 579, 176, 176);
      c.restore();
    } else {
      c.fillStyle = RED; // no photo yet: a heart
      c.beginPath();
      c.moveTo(274, 721);
      c.bezierCurveTo(196, 665, 222, 615, 252, 621);
      c.bezierCurveTo(266, 624, 272, 635, 274, 643);
      c.bezierCurveTo(276, 635, 282, 624, 296, 621);
      c.bezierCurveTo(326, 615, 352, 665, 274, 721);
      c.fill();
    }
    c.beginPath();
    c.arc(274, 667, 89, 0, 7);
    c.strokeStyle = INK;
    c.lineWidth = 8;
    c.stroke();
    const child = (r.for || '').replace(/['’]s\b.*$/, '').trim() || 'a child';
    pieces(c, [['You helped ' + child, INK]], 274, 804.5, 32, 388);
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
      if (!rec || $('rcPaper').hidden) return; // drawn when it is shown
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
  /* The whole receipt where it fits. With the keyboard open that would be a stamp: then the part that is being typed, as
     wide as the screen (on its 1250 lines the amount starts at 148, From and For end at 560) */
  function fit() {
    const { width, height } = room;
    const whole = Math.min(width / W, height / H, 1);
    if (!(whole > 0)) return;
    const part = !WIDE.matches && whole * W < width * 0.6;
    const k = part ? Math.min(width / W, 1) : whole;
    const top = part ? Math.max(0, Math.min(560 - height / k, page.dataset.detail ? H : 148)) : 0;
    const paper = $('rcPaper');
    const all = $('rcSheet');
    paper.dataset.part = part ? '1' : '';
    paper.style.width = Math.floor(W * k) + 'px';
    paper.style.height = Math.floor(Math.min(H * k, height)) + 'px';
    all.style.height = Math.floor(H * k) + 'px';
    all.style.transform = top ? `translateY(${-Math.round(top * k)}px)` : '';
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
  const tile = (main, sub) => {
    const b = make('button');
    b.type = 'button';
    b.append(make('b', '', main));
    if (sub) b.append(make('small', '', sub));
    return b;
  };
  /* Nobody chosen yet: the place of the receipt shows who probably gave. While a field is in use on a phone, and from the
     first letter on, it is the receipt */
  const asking = () =>
    !locked() && !busy && (finding || (!F.name.value.trim() && (WIDE.matches || !typing)));
  function ask() {
    const want = asking();
    page.dataset.ask = want ? '1' : '';
    page.dataset.find = finding ? '1' : '';
    const box = $('rcAsk');
    if (box.hidden === want) {
      box.hidden = !want;
      $('rcPaper').hidden = want;
      if (!want) (fit(), paint());
    }
    if (want) crowd();
  }
  /* DMed last first, without the ones who have a receipt today; the glass finds anybody saved */
  const keyIn = (d) => (d.rcKey ??= ' ' + keyOf(d.name));
  const when = (d) => Number(d.last_sent_at) || 0;
  const ago = (d) => {
    const h = (Date.now() / 1000 - when(d)) / 3600;
    if (!when(d)) return 'Saved number';
    return h < 1
      ? 'DMed just now'
      : h < 48
        ? `DMed ${Math.floor(h)}h ago`
        : `DMed ${Math.floor(h / 24)} days ago`;
  };
  let people = []; // [donor, small words], in the order of the tiles
  let peopleKey = '';
  function crowd() {
    const q = ' ' + keyOf(finding ? F.name.value : '');
    const day = today();
    const done = new Set(
      view.items.filter((r) => r.date === day && r.state !== 'void').map((r) => keyOf(r.name)),
    );
    const got = (d) => done.has(keyOf(d.name));
    people = donors
      .filter((d) => (finding ? keyIn(d).includes(q) : d.has_number && !got(d)))
      .sort((a, b) => when(b) - when(a) || (b.important || 0) - (a.important || 0))
      .map((d) => [d, got(d) ? 'Has a receipt today' : d.has_number ? ago(d) : 'No number yet']);
    put(
      $('rcAskTitle'),
      !finding ? 'Who gave?' : people.length ? 'Tap the donor' : 'Not saved yet',
    );
    const list = $('rcTiles');
    list.dataset.none = finding
      ? 'Tap New donor to use this name.'
      : 'Tap New donor and type the name.';
    const key = JSON.stringify([finding, people.map(([d, w]) => [d.id, d.name, w])]);
    if (key !== peopleKey) {
      peopleKey = key; // the same tiles stay under the finger
      list.replaceChildren();
      $('rcAsk').scrollTop = 0;
    }
    more();
  }
  /* as many as are seen; the rest while scrolling */
  function more() {
    const box = $('rcAsk');
    const list = $('rcTiles');
    for (
      let n = list.childElementCount;
      n < people.length && box.scrollHeight - box.scrollTop - box.clientHeight < 150;
      n += 24
    )
      list.append(...people.slice(n, n + 24).map(([d, words]) => tile(d.name, words)));
  }
  $('rcAsk').addEventListener('scroll', more, { passive: true });
  $('rcTiles').onclick = (e) => {
    const b = e.target.closest('button');
    if (b) pick(people[[...b.parentNode.children].indexOf(b)][0]);
  };
  /* one row of quick answers at the thumb: six amounts (what this donor usually gives takes the place of the one closest
     to it); while For is typed, the other cases */
  function quick() {
    const q = F.for.value === F.for.dataset.was ? '' : keyOf(F.for.value);
    const names =
      locked() || document.activeElement !== F.for
        ? []
        : [...new Set(cases.map((c) => child(c.name)))]
            .filter((n) => n && n !== F.for.value.trim() && keyOf(n).includes(q))
            .slice(0, 3);
    const usual = Math.round(Number(donor()?.name_amount || donor()?.normal_amount || 0));
    const list = [...QUICK];
    if (usual >= 100 && usual <= 1e7 && !list.includes(usual)) {
      const far = (n) => Math.abs(Math.log(n / usual));
      list[list.indexOf([...QUICK].sort((a, b) => far(a) - far(b))[0])] = usual;
    }
    list.sort((a, b) => a - b);
    const key = names.length ? 'cases ' + names : list + ' ' + usual;
    page.dataset.quick = locked() ? '' : names.length ? 'cases' : 'amounts';
    const box = $('rcQuick');
    if (box.dataset.key !== key) {
      box.dataset.key = key;
      const rows = names.length
        ? names.map((n) => [n, n])
        : list.map((n) => [n, money(n), n === usual ? 'Usual' : '']);
      box.setAttribute('aria-label', names.length ? 'Your cases' : 'Amount');
      box.replaceChildren(
        ...rows.map(([value, main, sub]) => {
          const b = tile(main, sub);
          b.dataset.value = value;
          return b;
        }),
      );
    }
    const at = amountOf();
    for (const b of box.children) {
      b.disabled = busy;
      b.setAttribute('aria-pressed', String(Number(b.dataset.value) === at));
    }
  }
  const hold = (e) => e.preventDefault(); // the field in use keeps the keyboard until the tap is done
  for (const id of ['rcQuick', 'rcClear'])
    for (const type of ['pointerdown', 'mousedown']) $(id).addEventListener(type, hold);
  $('rcQuick').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (page.dataset.quick === 'cases') {
      F.for.value = b.dataset.value;
      rec.ownFor = true;
    } else F.amount.value = money(b.dataset.value);
    touched(true);
    F.name.value.trim() ? rest() : F.name.focus();
  };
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
  $('rcBook').onclick = contact;
  /* the words of a button; when they do not fit, the short ones. Measured only when they change */
  function words(b, text, short) {
    const { ask, tel, typing } = page.dataset; // each one gives the button another width
    const key = [text, ask, tel, typing, room.width].join('|');
    if (b.dataset.key === key) return;
    b.dataset.key = key;
    const s = b.querySelector('span');
    const cut = () => s.clientWidth > 1 && s.scrollWidth > s.clientWidth; // 1px: only its icon is shown
    delete b.dataset.tight;
    put(s, text);
    if (short && cut()) put(s, short);
    if (cut()) b.dataset.tight = '1'; // a phone with wide letters: smaller, without the icon
  }
  const firstName = (name) => name.match(/^\S{1,2}\s+\S+|^\S+\.\s+\S+|^\S+/)?.[0] || 'donor'; // "Kh. Awais"
  /* The bar is always Back, Download, Send, in the same places; the blue one is the next thing to do. Nobody chosen yet:
     the ways to a new donor. Downloaded or sent: New receipt */
  function buttons() {
    const v = now();
    const out = locked();
    const full = !!(v.name && v.amount);
    page.dataset.state = rec?.state || 'draft';
    for (const f of Object.values(F)) f.disabled = out || busy;
    ask();
    quick();
    const asks = page.dataset.ask === '1';
    const saved = !!rec?.donor_id;
    const number = saved ? donor()?.has_number !== false : v.phone.replace(/\D/g, '').length > 9;
    const tel = !asks && !out && !saved && !rec.got && (telling || !!v.phone);
    page.dataset.tel = tel ? '1' : '';
    page.dataset.next = out || busy ? '' : !v.name ? 'name' : !v.amount ? 'amount' : '';
    $('rcHas').hidden = !saved;
    $('rcClear').hidden = out || busy || !F.name.value;
    $('rcShot').disabled = $('rcBook').disabled = busy;
    const go = $('rcGo');
    const down = $('rcDown');
    down.disabled = busy || !full || rec?.state === 'sending';
    if (busy) return void (go.disabled = true);
    const act = asks
      ? 'name'
      : rec.got || (out && !(rec.state === 'shared' && number))
        ? 'new'
        : number || tel
          ? 'send'
          : 'number';
    go.dataset.act = act;
    go.disabled =
      rec.state === 'sending' ||
      (act === 'send' && !(full && number)) ||
      (act === 'number' && !full);
    go.classList.toggle('rc-main', act !== 'number');
    down.classList.toggle('rc-main', act === 'number'); // no number yet: Download is what works at once
    if (rec.state === 'sending') words(go, 'Sending…');
    else if (act === 'send' && !tel) words(go, `Send to ${firstName(v.from)}`, 'Send');
    else words(go, { name: 'New donor', new: 'New receipt' }[act] || 'Send');
    words(down, did ? 'Downloaded' : 'Download', did && !tel && 'Done');
    down.querySelector('path').setAttribute('d', did ? TICK : ARROW);
    const p = $('rcPhoto');
    p.hidden = out || !v.for;
    put(p.querySelector('span'), photoOf() ? '' : 'Add photo');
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
  /* the number and what happened to it; the button of the list it goes to says it for a moment */
  let saidTimer = 0;
  function status(word) {
    const state = word || (rec.saved ? (locked() ? STATES[rec.state] : 'Saved ✓') : 'New');
    put($('rcSaved'), `${rec.number} · ${state}`);
    const b = $('rcHistory');
    const done = !word && rec.saved && b.textContent === 'Saving…';
    clearTimeout(saidTimer);
    put(b, word || (done ? '✓ Saved' : 'Saved'));
    b.dataset.bad = word === 'Not saved' ? '1' : '';
    if (done) saidTimer = setTimeout(status, 2500);
  }
  function fill(r) {
    F.name.value = r.name || '';
    F.phone.value = r.donor_id ? '' : r.phone || '';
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
    put($('rcDateText'), day);
    // the bar says what is behind it, so it is only opened to change something
    const v = now();
    const whom = v.for ? 'for ' + v.for : 'Add child';
    const parts = locked()
      ? [STATES[rec.state], v.for && whom]
      : [day, whom, fromTouched && v.from !== v.name && 'from ' + v.from, v.method];
    put($('rcFoldText'), parts.filter(Boolean).join(' · '));
    $('rcFold').dataset.todo = v.for || locked() ? '' : '1';
  }
  let peek = false; // opened by a tap on the receipt: closes by itself when that is changed
  function fold(open, tapped) {
    peek = !!tapped;
    $('rcRest').hidden = !open;
    $('rcFold').setAttribute('aria-expanded', String(open));
  }
  $('rcFold').onclick = () => fold($('rcRest').hidden);
  function show(r) {
    rec = r;
    rec.ownFor ??= !!r.saved; // a receipt from the list keeps its child; a new one is always for the open case
    warn = null;
    finding = telling = false;
    did = 0;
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
  /* "Baby Zohaib case · done ✓" is Zohaib on the receipt, and the same child for the photo */
  const child = (name) =>
    String(name || '')
      .replace(/ · done ✓$/, '')
      .replace(/^\s*current case\s*$/i, '') // a case nobody named yet
      .replace(/\b(case|baby)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
  const caseName = () =>
    child(cases.find((c) => c.current)?.name || $('caseSelect')?.selectedOptions[0]?.textContent);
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
        : localStorage.setItem(
            DRAFT,
            JSON.stringify({ ...rec, ...now(), ...(finding && { name: '' }), at: Date.now() }),
          );
    } catch (e) {}
  }

  /* saved by itself: half a second after the last key, one save at a time, the newest text last */
  addEventListener('pagehide', () => page.open && remember());
  document.addEventListener('visibilitychange', () => document.hidden && page.open && remember());
  let timer = 0;
  let saving = null;
  const ready = () => !locked() && !finding && !!(now().name && now().amount);
  /* now = chosen with a tap: saved at once, so Download and Send do not have to wait for it */
  function touched(now_) {
    if (locked()) return;
    rec.got = false; // changed after the download: not the picture he has
    did = 0;
    dateText();
    clearTimeout(keeping);
    keeping = setTimeout(remember, 250);
    buttons();
    paint();
    clearTimeout(timer);
    if (ready()) {
      status('Saving…');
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
      if (rec === mine) status('Not saved');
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

  /* a pasted text stays one line; a phone's Enter key arrives in one of two ways, both go on to the next thing */
  const form = $('rcForm');
  form.addEventListener('submit', (e) => e.preventDefault());
  form.addEventListener(
    'input',
    ({ target: f }) => {
      if (f.matches('textarea') && /[\r\n]/.test(f.value))
        f.value = f.value.replace(/\s*[\r\n]+\s*/g, ' ').trim();
    },
    true,
  );
  form.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !e.target.matches('textarea, input')) return;
    e.preventDefault();
    onward(e.target);
  });
  form.addEventListener('beforeinput', (e) => {
    if (!/^insert(LineBreak|Paragraph)$/.test(e.inputType)) return;
    e.preventDefault();
    onward(e.target);
  });
  function onward(f) {
    if (finding && f === F.name) return people.length === 1 ? pick(people[0][0]) : newDonor();
    const next = { rcName: F.amount, rcFrom: F.for, rcFor: F.tid }[f.id];
    next?.offsetParent ? next.focus() : rest();
  }
  /* nothing more to type: a phone puts the keyboard away, a computer is on the blue button (Enter presses it) */
  function rest() {
    const go = MOUSE.matches && page.querySelector('.rc-bar .rc-main:not(:disabled)');
    go ? go.focus() : document.activeElement?.blur?.();
  }
  /* in use = the keyboard is open on a phone. A moment longer than the field, so nothing changes twice while it closes */
  let calm = 0;
  let low = 0; // the smallest height of the page while typing
  page.addEventListener('focusin', ({ target: f }) => {
    if (!f.matches?.('textarea')) return;
    clearTimeout(calm);
    typing = true;
    page.dataset.typing = '1';
    page.dataset.detail = $('rcRest').contains(f) ? '1' : '';
    F.for.dataset.was = F.for.value;
    if (f === F.for || (f === F.name && rec.donor_id)) f.select(); // one key replaces it
    buttons();
    fit();
  });
  page.addEventListener('focusout', ({ target: f }) => {
    if (!f.matches?.('textarea')) return;
    f.scrollLeft = 0; // a long one shows its beginning again
    clearTimeout(calm);
    calm = setTimeout(rested, 400);
  });
  function rested() {
    clearTimeout(calm);
    typing = telling = false;
    low = 0;
    page.dataset.typing = page.dataset.detail = '';
    if (!F.name.value.trim()) finding = false;
    if (peek) fold(false);
    if (!page.open) return;
    buttons();
    fit();
  }
  /* the keyboard put away with the phone's own key: nobody is typing any more */
  addEventListener('resize', () => {
    if (!page.open || !typing || MOUSE.matches) return;
    low = Math.min(low || innerHeight, innerHeight);
    if (innerHeight - low > 120) document.activeElement?.blur?.();
  });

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
    touched();
  });
  for (const k of ['phone', 'date', 'method', 'tid']) F[k].addEventListener('input', touched);
  F.date.addEventListener('click', () => {
    try {
      F.date.showPicker?.();
    } catch (e) {}
  });
  F.date.addEventListener('change', () => peek && fold(false));
  F.name.addEventListener('blur', () => {
    if (!locked() && !finding && (splitNumber() || known())) touched();
  });
  F.for.addEventListener('blur', () => {
    if (!locked()) forCase(); // emptied: the open case comes back
  });

  /* ---------- a saved donor, or a new one ---------- */
  /* No list under the name (owner). A name typed exactly as it is saved, when no other donor fits it, is that donor;
     anything else stays a new donor: never guess who gave */
  function known() {
    const q = keyOf(F.name.value);
    if (!q || rec.donor_id || F.phone.value.trim()) return false;
    const fits = donors.filter((d) => keyIn(d).includes(' ' + q));
    if (fits.length !== 1 || !fits[0].has_number || keyIn(fits[0]) !== ' ' + q) return false;
    link(fits[0]);
    return true;
  }
  function link(d) {
    rec.donor_id = d.has_number ? d.id : '';
    if (!fromTouched) F.from.value = personal(d).slice(0, 60);
    F.phone.value = '';
  }
  function pick(d) {
    finding = false;
    F.name.value = d.name.slice(0, 60);
    link(d);
    touched();
    // on a computer the amount can be typed at once; on a phone the big amounts are there, without a keyboard
    !amountOf() && MOUSE.matches ? F.amount.focus() : rest();
  }
  /* the blue button of the list: the name is typed (or was, while searching) */
  function newDonor() {
    const typed = finding && F.name.value.trim();
    finding = false;
    if (typed) touched();
    (typed ? F.amount : F.name).focus();
    buttons();
  }
  $('rcSeek').onclick = () => {
    finding = true;
    buttons();
    F.name.focus();
  };
  /* another person: the number and From go with the name, the amount stays */
  function nobody() {
    F.name.value = F.from.value = F.phone.value = rec.donor_id = '';
    fromTouched = false;
    touched();
  }
  $('rcClear').onclick = () => {
    const on = document.activeElement?.matches?.('textarea');
    if (!on) finding = false;
    nobody();
    if (on) return F.name.focus();
    rested(); // also right after the keyboard closed: the list at once
    toName();
  };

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
    if (on) document.activeElement?.blur?.(); // the whole receipt is seen while it goes
    if (text) words($('rcGo'), text);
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
    working(true);
    try {
      toDevice(await picture());
      mine.got = true;
      const mark = (did = Date.now());
      setTimeout(() => did === mark && ((did = 0), buttons()), 2500);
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
  function another() {
    fresh();
    toName();
  }
  function askNumber() {
    telling = true;
    rec.got = false;
    buttons();
    F.phone.focus();
  }
  $('rcGo').onclick = () =>
    ({ name: newDonor, new: another, send, number: askNumber })[$('rcGo').dataset.act]();
  $('rcDown').onclick = download;
  $('rcMore').onclick = async () => {
    const st = rec.state;
    const v = now();
    const full = v.name && v.amount;
    const again = st === 'sent' || st === 'uncertain';
    const act = $('rcGo').dataset.act;
    const list = [
      ...(full && st !== 'void' ? [['Share', 'share']] : []),
      ...(full && st === 'draft' && act === 'new' ? [['Send on WhatsApp', 'send']] : []),
      ...(again ? [['Send again', 'again']] : []),
      ...(st === 'draft' ? [['Read a payment screenshot', 'shot']] : []),
      ...(again || st === 'shared' ? [['Fix a mistake', 'fix']] : []),
      ...((st === 'draft' || st === 'shared') && act !== 'new' ? [['New receipt', 'new']] : []),
      ...(rec.saved && st !== 'void' && st !== 'sending'
        ? [['Cancel this receipt', 'void', true]]
        : []),
    ];
    const what = await window.GLChoose(rec.number, list);
    try {
      if (what === 'share') await share();
      else if (what === 'shot') $('rcShotFile').click();
      else if (what === 'again') await send(true);
      else if (what === 'send') {
        rec.got = false;
        buttons();
        $('rcGo').onclick();
      } else if (what === 'new') {
        if (ready()) await save();
        another();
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
  /* a tap on the amount, the date, From or For changes that; anywhere else (or by key) it opens bigger */
  $('rcBig').onclick = (e) => {
    const r = $('rcBig').getBoundingClientRect();
    const y = ((e.clientY - r.top) / r.height) * H;
    const f =
      !e.detail || locked() || busy
        ? null
        : [
            [156, null],
            [290, F.amount],
            [370, F.date],
            [515, F.from],
            [560, F.for],
          ].find(([end]) => y < end)?.[1];
    if (f) {
      if (f !== F.amount && $('rcRest').hidden) fold(true, true);
      return void (f === F.date ? f.click() : f.focus());
    }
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
          if (ready()) await save().catch(() => {});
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
    if (ready()) await save().catch(() => {});
    find();
  };
  $('rcHistBack').onclick = () => hist.close();

  /* ---------- open / close ---------- */
  $('rcBack').onclick = () => page.close();
  page.addEventListener('close', () => {
    if (ready()) save().catch(() => {});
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
    typing = false;
    page.dataset.typing = page.dataset.detail = '';
    page.showModal();
    const keep = d && d.id && d.name && !d.got && Date.now() - d.at < DAY;
    if (keep && !d.ownFor) d.for = caseName() || d.for;
    show(keep ? { ...d, state: 'draft', last: '' } : blank());
    fonts().then(paint);
    load();
    if (!keep) toName();
  }
  /* the letters and the child's photo are ready before the page is opened */
  setTimeout(() => {
    fonts().then(() => (sheet ||= blankSheet()));
    photo(view.photos[keyOf(caseName())]);
  }, 2500);
  window.GLReceipt = { open, draw };
})();
