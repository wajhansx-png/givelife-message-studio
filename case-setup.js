/* Case setup (owner, 2026-12-23: "extremely easier UI", approved pictures, "build it").
   One page and one blue button that never moves and always says the next thing: Paste message → Add poster → Done.
   One pasted message fills in the name, the money, the donor message and the volunteer message (case_setup.py). To
   change something, tap it: the message (its tools), the money, the name (the cases). Nothing here is sent, except by
   Test. Every change is saved at once; Back is always one step. Computer: the poster and the 3 messages at one look. */
(() => {
  if (window.GIKI_LINE || !window.CaseRun) return;
  const KEEP = 'givelife-setup'; // the last answer, kept on this phone: the page opens filled in
  const SMALL = 'givelife-poster-preview'; // the poster's small copy (donors.js)
  const TALK = 'givelife-talk'; // the language of the mic
  const TYPED = 'givelife-setup-typed'; // words that are typed but not saved: a closed tab never loses them
  const WIDE = matchMedia('(min-width: 900px)');
  const TABS = [
    ['group', 'Group', 'Your message'],
    ['donor', 'Donors', 'Written for you'],
    ['volunteers', 'Volunteers', 'Written for you'],
  ];
  const TITLE = {
    group: 'Group message',
    donor: 'Donor message',
    volunteers: 'Volunteer message',
    question: 'Share question',
  };
  const P = {
    back: '<path d="M15 5l-7 7 7 7"/>',
    main: '<path d="M4 11l8-7 8 7v8.5a1.5 1.5 0 0 1-1.5 1.5H15v-6H9v6H5.5A1.5 1.5 0 0 1 4 19.5z"/>',
    down: '<path d="M6 9l6 6 6-6"/>',
    next: '<path d="M9 5l7 7-7 7"/>',
    pen: '<path d="M4 20l1-4.2L16.6 4.2a1.6 1.6 0 0 1 2.3 0l.9.9a1.6 1.6 0 0 1 0 2.3L8.2 19 4 20z"/>',
    copy: '<rect x="8.5" y="8.5" width="11.500" height="12" rx="2.500"/><path d="M15.500 8.500V6A2.500 2.500 0 0 0 13 3.500H7A2.500 2.500 0 0 0 4.500 6v7A2.500 2.500 0 0 0 7 15.500h1.500"/>',
    paste:
      '<rect x="5" y="4.5" width="14" height="16" rx="2.5"/><path d="M9 4.5V4a1.5 1.5 0 0 1 1.500-1.500h3A1.500 1.500 0 0 1 15 4v.5a1.500 1.500 0 0 1-1.500 1.500h-3A1.500 1.500 0 0 1 9 4.500zM9 11h6M9 15h4"/>',
    pic: '<rect x="3.500" y="4.500" width="17" height="15" rx="3"/><circle cx="9" cy="10" r="1.600"/><path d="M4 17l4.800-4.400 3.400 3 3-2.600L20.500 17"/>',
    film: '<rect x="3" y="6" width="12.500" height="12" rx="2.500"/><path d="M15.500 10.500L21 7.500v9l-5.500-3"/>',
    check: '<path d="M5 12.500l4.600 4.600L19.500 7"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3"/>',
    stop: '<rect x="7" y="7" width="10" height="10" rx="2"/>',
    bolt: '<path d="M13 3L5.500 13.500H11L10 21l8-11h-5.600L13 3z"/>',
    wand: '<path d="M5 19L15 9M17.500 3.500l.8 2.200 2.200.8-2.200.8-.8 2.200-.8-2.200-2.200-.8 2.200-.8zM7 4l.5 1.500L9 6l-1.500.5L7 8l-.5-1.500L5 6l1.500-.5z"/>',
    again: '<path d="M19.500 12a7.500 7.500 0 1 1-2.300-5.400M19.500 3.500v4h-4"/>',
    test: '<path d="M10 3h4M10.500 3v6L5.400 18a2 2 0 0 0 1.800 3h9.600a2 2 0 0 0 1.800-3L13.500 9V3M8 14.500h8"/>',
    undo: '<path d="M8.500 13.500L4 9l4.500-4.500M4.500 9H14a5.500 5.500 0 0 1 0 11h-3"/>',
    bin: '<path d="M4.500 7h15M9.500 7V4.500h5V7M6.500 7l.8 12.500h9.400L17.500 7M10 10.500v5.500M14 10.500v5.500"/>',
  };
  const $ = (id) => document.getElementById(id);
  const make = (tag, cls = '', text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const icon = (n, size = 22, w = 1.8) => {
    const t = document.createElement('template');
    t.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n]}</svg>`;
    return t.content.firstChild;
  };
  const btn = (cls, fn, ...kids) => {
    const b = make('button', cls);
    b.type = 'button';
    b.append(...kids);
    b.onclick = fn;
    return b;
  };
  const rs = (n) => 'Rs. ' + Number(n || 0).toLocaleString('en-US');
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const store = (k, value) => {
    try {
      localStorage.setItem(k, JSON.stringify(value));
    } catch (e) {}
  };
  const stored = (k) => {
    try {
      return JSON.parse(localStorage.getItem(k) || 'null');
    } catch (e) {
      return null;
    }
  };

  /* ---------------------------------------------------------------- what the page knows */
  let v = null; // the server's last answer (case, cases, texts, files, checks)
  let fresh = false; // that answer came after this page was opened (not the copy kept on the phone)
  let mode = 'case'; // 'new': nothing is on the server until the message is pasted
  let at = 'home'; // home | tools | edit | money | name | cases | say | box | look
  let tab = 'group'; // the message on screen; its tools work on it
  let trail = []; // the screens before this one: Back takes the last
  let draft = null; // a pasted or written message on its way: {text, name, left, run}
  let busy = ''; // the words on the blue button while something is done
  let note = null; // {text, act, run}: a problem, in plain words, with what to tap
  let told = ''; // right after a paste: what was filled in
  let undo = null; // {kind, text, donor, word}: the last change of a message, for a few seconds
  let undoT = 0;
  let shot = null; // {url, video, name}: the photo just chosen, shown at once
  let up = null; // {pct, word, error, file}: that photo on its way
  let held = null; // a photo dropped before there is a case
  let pic = { url: '', id: '' }; // the saved poster
  let moved = false; // another case was opened or made: every screen reads it when this page closes
  let editing = null; // {kind, was, base, box, back}: box = the editor (WaEdit, format-toolbar.js)
  let sum = ''; // the typed money, digits only
  let named = null; // {id, text}: the name being typed (id: an existing case)
  let listing = false; // the cases list shows Rename / Delete / Restore
  const read = []; // wordings seen in this visit: New text writes another one

  const page = make('dialog', 'su');
  page.id = 'suPage';
  page.tabIndex = -1;
  page.setAttribute('aria-label', 'Case setup');
  page.innerHTML =
    '<header class="su-hd"><button type="button" class="su-bk" id="suBack" aria-label="Back"></button><h2 class="su-tt" id="suTitle"></h2><div class="su-sht" id="suTop" hidden></div><p class="su-sb" id="suSub"></p>' +
    '<button type="button" class="su-nm" id="suName"><span></span></button><button type="button" class="su-rs" id="suMoney"><span></span></button>' +
    '<button type="button" class="su-ed" id="suList"></button></header>' +
    '<div class="su-md" id="suMid"></div>' +
    '<section class="su-sh" id="suTools" aria-label="Change the message" hidden></section>' +
    '<footer class="su-ft" id="suFoot"><div class="su-rw" id="suRow" aria-live="polite"></div><button type="button" class="su-go" id="suGo"></button></footer>' +
    '<nav class="su-way" id="suWay" aria-label="Go back"></nav>' +
    '<input type="file" id="suPhoto" accept="image/*,video/mp4" aria-label="Poster" hidden><input type="file" id="suFile" accept="video/mp4,application/pdf" aria-label="Video or PDF" hidden>';
  document.body.append(page);
  /* ‹ 2/4 ›: every text the message had (New text, English, Paste …, the versions made on the main screen) */
  const ver = make('div', 'su-vr');
  ver.id = 'suVer';
  ver.hidden = true;
  ver.setAttribute('role', 'group');
  ver.setAttribute('aria-label', 'Versions');
  ver.append(
    btn('su-fl', () => flip(-1), icon('back', 22, 2.2)),
    make('span'),
    btn('su-fl', () => flip(1), icon('next', 22, 2.2)),
  );
  $('suBack').append(icon('back', 24, 2), make('b', '', 'Back'));
  /* a phone: Back is at the thumb, under the blue button; more than one step in, Main page stands beside it */
  const main = btn('su-bk', () => void toMain(), icon('main', 21, 2), make('b', '', 'Main page'));
  main.id = 'suMain';
  main.setAttribute('aria-label', 'Main page'); // over the tools only its house is shown
  main.hidden = true;
  /* over the tools of every message: the poster, video and PDF, and their order. It stands in the free place left of
     Back, so the message keeps its room (a computer has the poster beside the messages) */
  const toFiles = btn(
    'su-fi',
    () => !up && !busy && posterScreen(),
    icon('pic', 20),
    make('span', '', 'Poster and files'),
  );
  /* The one door to the sending plan: on a phone left of Back; on a computer under the blue button, beside "Switch
     case" (there the side bar names the case, so this page has no header) */
  const toPlan = btn(
    'su-pl',
    () => !up && !busy && leaveTo('plan'),
    make('span', '', 'Sending plan'),
    icon('next', 16, 2.2),
  );
  toPlan.id = 'suPlan';
  toPlan.hidden = true;
  const toCases = btn('su-pl', () => !up && cases(), make('span', '', 'Switch case'));
  toCases.id = 'suCases';
  const doors = make('div', 'su-doors');
  doors.hidden = true;
  $('suFoot').append(doors);
  $('suWay').append(toFiles, toPlan, main);
  $('suName').append(icon('down', 16, 2.2));
  $('suMoney').append(icon('pen', 15));

  /* ---------------------------------------------------------------- server */
  let seq = 0,
    seen = 0,
    changes = 0; // counts at the start and the end of every change
  const posting = new Set();
  function ask(body, more = {}) {
    if (!body) return glance();
    changes += 1;
    const p = call(body, more).finally(() => {
      changes += 1;
      posting.delete(p);
    });
    posting.add(p);
    return p;
  }
  /* a look while something is being changed can still say the old thing (the case before, its poster): it is thrown away
     and asked again after the change */
  async function glance() {
    for (;;) {
      await Promise.allSettled([...posting]);
      const since = changes;
      const d = await call(null, {}, () => since === changes);
      if (since === changes) return d;
    }
  }
  async function call(body, more, good = () => true) {
    if (saving && body && body.how !== 'pick') await saving; // the text that ‹ › put on screen goes first
    const n = ++seq;
    let r;
    try {
      r = await fetch(
        '/case-setup',
        body
          ? {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(body),
              ...more,
            }
          : { cache: 'no-store' },
      );
    } catch (e) {
      throw Error('No internet. Nothing was changed. Try again.');
    }
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d.error)
      throw Error(d.error || 'That did not work. Nothing was changed. Try again.');
    if (d.texts && n > seen && good()) {
      seen = n; // an older answer that comes late never replaces a newer one
      v = flipped.size ? { ...d, texts: { ...d.texts } } : d;
      flipped.forEach(onScreen);
      fresh = true;
      store(KEEP, d);
    }
    return d;
  }
  async function other(url, body) {
    let r;
    try {
      r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    } catch (e) {
      throw Error('No internet. Your message is unchanged.');
    }
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d.error) throw Error(d.error || 'That did not work. Your message is unchanged.');
    return d;
  }
  let coming = null;
  const refresh = () =>
    (coming ??= ask()
      .then(() => {
        paint();
        // the money box opened before the case was read: the amount comes into it
        const box = at === 'money' && !draft && !sum && v?.case.left > 0 && $('suSum');
        if (box && !box.value) {
          box.value = String(v.case.left);
          box.dispatchEvent(new Event('input'));
          box.select();
        }
        return poster();
      })
      .catch(() => {
        if (v || !page.open) return;
        paint(); // nothing to show yet: say why and ask again until it is there
        setTimeout(refresh, 3000);
      })
      .finally(() => (coming = null)));
  /* the main screen, the side bar and the Case page follow every change */
  function spread() {
    if (!v) return;
    if (!moved) window.CaseRun.spread('group', v.texts.group);
    window.syncChatBalanceCaptions?.();
    window.CaseRun.load().catch?.(() => {});
  }

  /* ---------------------------------------------------------------- small facts */
  const ready = () => !!v || mode === 'new';
  const textOf = (k) =>
    draft && k === 'group'
      ? draft.text || ''
      : mode === 'new' || !v
        ? ''
        : k === 'donor'
          ? v.texts.donor_shown
          : v.texts[k] || '';
  const raw = (k) => (v && mode !== 'new' ? v.texts[k] || '' : '');
  const filled = () => !!textOf('group');
  const files = () => (mode === 'new' ? {} : v?.files || {});
  const videoLeads = () => {
    const f = files();
    return f.text_on === 'video' && !!f.video?.has && !!f.video?.on;
  };
  const texts = (k = tab) => (mode !== 'new' && v?.versions?.[k]) || [];
  const pictured = () => !!shot || (mode !== 'new' && v?.checks?.poster === 'ok');
  const over = () => mode === 'case' && !!v && !(v.case.left > 0);
  const oldPoster = () => (mode === 'case' && !shot ? window.CaseRun.posterNote?.() : null);

  /* writing and tests take a while: Back leaves them, and a text that comes later changes nothing */
  let job = 0;
  let slow = false;
  const begin = (word) => {
    slow = true;
    busy = word;
    return ++job;
  };
  function drop() {
    job++;
    slow = false;
    busy = working = workWord = '';
  }
  /* another case is open on the server: every screen reads it when this page closes, or now if it was closed already */
  const another = () => {
    moved = true;
    if (!page.open) void restart('');
  };

  /* ---------------------------------------------------------------- screens: forward, and Back one step */
  function to(next, keepTrail = true) {
    if (keepTrail) trail.push({ at, mode, tab, listing });
    at = next;
    note = null;
    paint();
  }
  function back() {
    if (busy && at !== 'home' && !slow) return; // a save takes a moment
    if (slow) drop();
    if (retyped()) return void leaveText();
    step();
  }
  function step() {
    const was = at;
    if (was === 'tools') drop();
    note = null;
    told = at === 'home' ? told : '';
    stopTalk();
    if (draft && at !== 'home') {
      draft = null; // the question was left unanswered: nothing was made
      trail = trail.slice(0, 1);
    }
    const last = trail.pop();
    if (!last) return void page.close();
    ({ at, mode, tab, listing } = last);
    paint();
    if (was === 'tools') slide(at === 'tools' ? -1 : 0);
  }
  /* Next in the tools: the message after this one, or the first page for the poster */
  function onto(kind, where = 'tools') {
    drop(); // "✓ Done" of a tool belongs to the message that is left
    trail.push({ at, mode, tab, listing });
    tab = kind;
    to(where, false);
    slide(1);
  }
  /* Done in the tools: they close, however many messages were looked at; the last one stays on screen */
  function shutTools() {
    if (busy && !slow) return;
    while (trail.at(-1)?.at === 'tools') trail.pop();
    if (trail.length) trail.at(-1).tab = tab;
    back();
  }
  /* a phone: the message comes from the side it is on (1 = after, -1 = before, 0 = the same message) */
  const slide = (way, far = 40) =>
    WIDE.matches ||
    matchMedia('(prefers-reduced-motion: reduce)').matches ||
    $('suMid')
      .querySelector('.su-bub')
      ?.animate(
        [
          { opacity: 0.2, transform: `translateX(${way * far}px)` },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 200, easing: 'ease-out' },
      );
  /* a changed text is never lost by a tap on Back */
  const retyped = () => at === 'edit' && !!editing && clean(editing.box.text()) !== editing.base;
  async function leaveText() {
    const pick = await window.GLChoose('Keep what you changed?', [
      ['Save', 'save'],
      ['Throw it away', 'drop', true],
    ]);
    if (pick === 'save') return saveText();
    if (pick === 'drop') {
      forget();
      step();
    }
    return undefined;
  }
  const fail = (text, act, run) => {
    note = { text, act, run };
    busy = '';
    paint();
  };

  /* ---------------------------------------------------------------- 1. the message */
  const start = () => {
    trail = at === 'home' && mode === 'case' && !trail.length ? [] : [...trail, { at, mode, tab }];
    mode = 'new';
    at = 'home';
    tab = 'group';
    draft = held = note = null;
    told = '';
    paint();
  };
  async function paste() {
    let text = '';
    try {
      text = await navigator.clipboard.readText();
    } catch (e) {}
    if (text.trim()) return use(text);
    to('box'); // the browser did not hand it over (or nothing is copied): a box to paste in
  }
  /* what was filled in, in place of the three messages for a moment */
  let toldT = 0;
  function tell(word) {
    told = word;
    clearTimeout(toldT);
    toldT = setTimeout(() => {
      told = '';
      if (page.open) rowPaint();
    }, 6000);
    paint();
  }
  const clean = (t) =>
    String(t || '')
      .replace(/\r\n?/g, '\n')
      .trim();
  /* Paste over a message: the text before stays reachable with ‹. A copy that is clearly no case message is asked about. */
  async function inPlace(text) {
    const kind = tab;
    if (clean(raw(kind)) === text) return void says('paste', '✓ Same text');
    if (!(await window.GLPasteOk(text, kind === 'volunteers'))) return;
    if (await change(kind, text, 'Pasted', { how: 'new' })) void says('paste', '✓ Pasted');
  }
  /* The copied message: on screen at once, exactly as copied; the answer fills in the rest. */
  async function use(text, more = {}, word = 'Name and money filled in for you') {
    text = clean(text);
    if (!text) return;
    if (mode === 'case' && raw(tab)) return void inPlace(text);
    const isNew = mode === 'new';
    if (!isNew && !(await window.GLPasteOk(text))) return;
    draft = { text, ...more };
    if (at !== 'home') {
      at = 'home';
      trail = isNew ? trail.filter((s) => s.mode !== 'new') : [];
    }
    tab = 'group';
    note = null;
    busy = 'Reading…';
    paint();
    try {
      const d = await ask(
        isNew
          ? { action: 'new', text, name: more.name, left: more.left, again: more.again }
          : { action: 'message', kind: 'group', text, how: 'new' },
      );
      busy = '';
      if (d.need) return question(d, (extra) => use(text, { ...more, ...extra }, word));
      if (d.same) return void sameName(d, text, more, word);
      draft = null;
      if (isNew) {
        another();
        mode = 'case';
        trail = [];
        pic = { url: '', id: '' };
        shot = null;
      }
      tell(word);
      spread();
      if (d.said) await saysOther(d.said);
      if (held) {
        const f = held;
        held = null;
        void photo(f);
      }
    } catch (e) {
      fail(e.message, 'Try again', () => use(text, more, word));
    }
  }
  /* the message has no name or no money in it: only that is asked */
  function question(d, run) {
    draft = { ...(draft || {}), name: d.name, left: d.left, need: d.need, run };
    if (d.need[0] === 'name') {
      named = { text: d.name || '' };
      return to('name');
    }
    sum = d.left ? String(d.left) : '';
    return to('money');
  }
  async function sameName(d, text, more, word) {
    const name = d.same.name;
    const pick = await window.GLChoose(`You already have a case called ${name}.`, [
      [`Put this message in ${name}`, 'open'],
      [`Make a new case: ${name} 2`, 'new'],
    ]);
    if (pick === 'new') return void use(text, { ...more, again: true }, word);
    if (pick !== 'open') {
      draft = null; // nothing was made
      return void paint();
    }
    try {
      busy = 'Opening…';
      paint();
      await ask({ action: 'open', id: d.same.id });
      another();
      const out = await ask({ action: 'message', kind: 'group', text, how: 'new' });
      draft = null;
      busy = '';
      mode = 'case';
      trail = [];
      shot = null;
      tell('Message saved in ' + name);
      void poster();
      spread();
      if (out.said) await saysOther(out.said);
    } catch (e) {
      fail(e.message, 'Try again', () => use(text, more, word));
    }
  }
  async function saysOther(said) {
    const pick = await window.GLChoose(
      `The message says ${rs(said)}. The case says ${rs(v.case.left)}.`,
      [
        [`Use ${rs(said)}`, 'use'],
        [`Keep ${rs(v.case.left)}`, 'keep'],
      ],
    );
    if (pick !== 'use') return;
    try {
      await ask({ action: 'left', left: said });
      paint();
      spread();
    } catch (e) {
      fail(e.message);
    }
  }
  /* no message: say or type what happened */
  let talk = null;
  let words = '';
  function stopTalk() {
    talk?.stop();
    talk = null;
  }
  async function write(more = {}) {
    words = clean($('suSay')?.value ?? words);
    if (!words) return void $('suSay')?.focus();
    stopTalk();
    note = null;
    const mine = begin('Writing your message…');
    paint();
    try {
      const d = await ask({ action: 'write', words, name: more.name, left: more.left });
      if (mine !== job) return undefined;
      drop();
      if (d.need) {
        draft = { text: words };
        return question(d, (extra) => {
          at = 'say';
          trail = trail.slice(0, 1);
          draft = null;
          return write({ ...more, ...extra });
        });
      }
      const extra = { name: d.name, left: d.left };
      words = '';
      return use(d.text, extra, 'Written for you. Read it once');
    } catch (e) {
      if (mine === job) fail(e.message);
    }
    return undefined;
  }

  /* ---------------------------------------------------------------- 2. the poster */
  const choose = () => $('suPhoto').click();
  $('suPhoto').onchange = (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (f) void photo(f);
  };
  $('suFile').onchange = (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (f) void photo(f, true);
  };
  /* On screen at once; saved behind it, with the percent on the blue button. */
  async function photo(f, extra = false) {
    if (up && !up.error) return;
    const kind = f.type === 'application/pdf' ? 'pdf' : f.type.startsWith('video/') ? 'video' : '';
    if (mode === 'new' || !v || !filled()) {
      if (kind !== 'pdf') held = f;
      return void paint(); // kept until there is a case
    }
    const isPoster = !extra && kind !== 'pdf';
    if (isPoster) {
      if (shot?.url) URL.revokeObjectURL(shot.url);
      shot = {
        url: kind ? '' : URL.createObjectURL(f),
        video: !!kind,
        name: f.name,
        id: v.case.id,
      };
    }
    up = {
      pct: 0,
      word: 'Saving the ' + ({ pdf: 'PDF', video: 'video' }[kind] || 'photo'),
      error: '',
    };
    told = '';
    note = null;
    paint();
    const live = (pct, saving) => {
      if (!up) return;
      up.pct = saving ? 100 : pct;
      goPaint();
    };
    try {
      if (isPoster) await window.DonorHub.addPoster(f, live);
      else await window.DonorHub.addFile(kind || 'poster', f, live);
      up = null;
      if (isPoster && v?.checks) v.checks.poster = 'ok';
      paint();
      react('✓ Saved');
      void ask()
        .then(paint)
        .catch(() => {});
      window.CaseRun.load().catch?.(() => {});
      if (isPoster) setTimeout(() => window.CaseRun.checkPoster?.(), 400);
    } catch (e) {
      up = null;
      if (isPoster) shot = null;
      fail(e.message, 'Try again', () => photo(f, extra));
    }
  }
  /* the saved poster: the small copy kept on this phone first, then the server's */
  async function poster() {
    const id = v?.case?.id;
    if (!id || shot || mode === 'new' || v.checks.poster !== 'ok' || videoLeads()) return;
    const have = stored(SMALL);
    const known = stored(KEEP + '-pic');
    if (pic.id !== id) pic = { url: '', id };
    if (!pic.url && have?.url && known?.id === id && known.etag === have.etag) {
      pic.url = have.url;
      paint();
    }
    try {
      const r = await fetch('/poster-preview', { cache: 'no-cache' });
      if (!r.ok || v?.case?.id !== id) return;
      const etag = r.headers.get('ETag') || '';
      if (pic.etag !== etag) {
        pic = { url: URL.createObjectURL(await r.blob()), id, etag };
        paint();
      }
      store(KEEP + '-pic', { id, etag });
      if (!WIDE.matches || pic.full === etag) return;
      const all = await fetch('/poster', { cache: 'no-cache' }); // a computer shows it big: the sharp one
      if (!all.ok || !/^image\//.test(all.headers.get('content-type') || '')) return;
      if (v?.case?.id !== id || pic.etag !== etag) return;
      pic = { url: URL.createObjectURL(await all.blob()), id, etag, full: etag };
      paint();
    } catch (e) {}
  }
  addEventListener('poster-changed', () => {
    pic = { url: '', id: '' };
    if (page.open && !shot) void refresh();
  });
  addEventListener('group-extras-changed', () => page.open && !up && refresh());
  /* the poster and files screen: change, remove, order. Closing it comes back here. */
  function posterScreen() {
    const d = $('posterDialog');
    if (!d) return;
    d.dataset.returnRoute = (typeof Nav !== 'undefined' && Nav.path()) || 'main';
    window.DonorHub.openPoster();
    d.addEventListener(
      'close',
      () => {
        if (shot?.url) URL.revokeObjectURL(shot.url);
        shot = null;
        void refresh();
      },
      { once: true },
    );
  }

  /* ---------------------------------------------------------------- 3. done */
  async function done() {
    if (busy) return;
    /* what is approved is what was read: a text that changed on another phone is shown first */
    if (!fresh) {
      const was = JSON.stringify(v.texts);
      busy = 'One moment…';
      goPaint();
      await refresh();
      busy = '';
      if (!fresh) return fail('No internet. Tap Done again when it is back.');
      if (JSON.stringify(v.texts) !== was)
        return fail('A message changed just now. Read it once, then tap Done.');
    }
    if (v.ready && !saving) return leave();
    busy = '✓ Saved';
    goPaint();
    try {
      const saved = ask({ action: 'done' }, { keepalive: true });
      const late = await Promise.race([saved.then(() => false), wait(1200).then(() => true)]);
      if (late) saved.then(spread, () => {});
      else await wait(220);
      busy = '';
      leave();
    } catch (e) {
      fail(e.message);
    }
    return undefined;
  }
  function leave() {
    trail = [];
    page.close();
  }

  /* ---------------------------------------------------------------- change something: the message */
  const TOOLS = [
    ['edit', 'pen', 'Edit'],
    ['paste', 'paste', 'Paste'],
    ['new', 'again', 'New text'],
    ['test', 'test', 'Test'],
    ['en', 'A', 'English'],
    ['ur_en', 'ع A', 'Urdu + Eng'],
    ['en_more', 'bolt', 'Trigger'],
    ['style', 'wand', 'Style fix'],
  ];
  const HINT = {
    new: 'New text: 5 new ones in the group message, or the donor message in new words',
    test: 'Test: ' + 'sends 3 tests, to the Test group or (donor message) to your own WhatsApp',
    en: 'English: the message in easy English',
    ur_en: 'Urdu + English: Urdu first line, easy English after',
    en_more: 'Trigger: the same message, much stronger',
    style: 'Style fix: the same words in your structure',
  };
  function openTools(kind) {
    if (busy || draft || !raw(kind)) return;
    tab = kind;
    if (at === 'tools') return void paint();
    to('tools');
    slide(0);
  }
  const wordsOf = (kind) => (kind === 'donor' ? raw('donor') : raw(kind));
  /* a message changed: saved at once, with Undo for a few seconds */
  async function change(kind, text, word, extra = {}) {
    if (!busy) {
      busy = 'Saving…';
      paint();
    }
    await saving; // a text that ‹ › put on screen
    const before = { kind, text: raw(kind), donor: raw('donor'), word };
    if (clean(text) === clean(before.text)) {
      busy = '';
      paint();
      return true;
    }
    try {
      const d = await ask({ action: 'message', kind, text, ...extra });
      busy = '';
      read.push(before.text, text);
      if (word) {
        undo = before;
        clearTimeout(undoT);
        undoT = setTimeout(() => {
          undo = null;
          paint();
        }, 7000);
      }
      glow = kind;
      paint();
      spread();
      if (d.said) await saysOther(d.said);
      return true;
    } catch (e) {
      fail(e.message);
      return false;
    }
  }
  async function undoIt() {
    const u = undo;
    if (!u || busy) return;
    undo = null;
    clearTimeout(undoT);
    await change(u.kind, u.text, '', {
      how: 'undo',
      ...(u.kind === 'group' ? { donor: u.donor } : {}),
    });
  }
  /* ‹ ›: the text before or after this one is on screen at once and is the message from then on. It is saved behind it:
     many fast taps are one or two saves, and only the last one counts. */
  const flipped = new Map(); // kind -> {kind, text, shown}: on screen, not on the server yet
  let saving = null;
  const onScreen = (t) => {
    v.texts[t.kind] = t.text;
    if (t.kind === 'donor') v.texts.donor_shown = t.shown;
  };
  function flip(way) {
    const all = texts();
    if (busy || at !== 'tools' || all.length < 2) return;
    const i = (Math.max(0, all.indexOf(raw(tab))) + way + all.length) % all.length;
    const was = { ...v.texts };
    flipped.set(tab, { kind: tab, text: all[i], shown: v.versions.donor_shown[i] });
    onScreen(flipped.get(tab));
    clearTimeout(undoT);
    undo = note = null;
    if (working) drop(); // "✓ Done" belongs to the text before
    paint();
    slide(way, 18);
    saving ??= keepFlip(was).finally(() => (saving = null));
  }
  async function keepFlip(was) {
    while (flipped.size) {
      const [t] = flipped.values();
      const body = { action: 'message', kind: t.kind, text: t.text, how: 'pick' };
      try {
        was = (await ask(body, { keepalive: true })).texts;
      } catch (e) {
        flipped.clear();
        v = { ...v, texts: { ...was } };
        return fail(e.message);
      }
      if (flipped.get(t.kind) === t) flipped.delete(t.kind);
    }
    paint();
    void spread();
    return undefined;
  }
  /* New text for the group: 5 new ones, written in the background and shown as they come. The first one is on screen
     (Undo) unless the owner went on meanwhile; the last 5 make room; the page can be closed while they are written. */
  const five = () => (mode !== 'new' && v?.making) || null;
  let fresh5 = null; // {was, had}: the text at the tap and the texts there were
  let askT = 0;
  async function newFive() {
    if (busy || five() || fresh5) return;
    fresh5 = { was: '', had: new Set() }; // a second tap waits
    paint();
    try {
      await saving; // a text that ‹ › put on screen
      fresh5 = { was: raw('group'), had: new Set([raw('group'), ...texts('group')]) };
      await ask({ action: 'more' });
      paint();
      follow5();
    } catch (e) {
      fresh5 = null;
      fail(plain(e.message));
    }
  }
  /* while they are written: look again every 1.5 seconds */
  function follow5() {
    clearTimeout(askT);
    askT = page.open && five() ? setTimeout(look5, 1500) : 0;
  }
  async function look5() {
    let d = null;
    try {
      if (!busy && !saving) d = await ask();
    } catch (e) {} // no internet for a moment: they are written all the same
    if (!page.open) return;
    if (d && fresh5 && !flipped.size) await first5();
    paint();
    if (d && !five() && window.CaseRun) spread();
    follow5();
  }
  async function first5() {
    const { was, had } = fresh5;
    const got = texts('group').filter((t) => !had.has(t));
    if (raw('group') !== was) return void (fresh5 = null); // he went on: nothing changes under his eyes
    if (got.length && !busy && at === 'tools' && tab === 'group') {
      fresh5 = null;
      await change('group', got[0], 'New text', { how: 'pick' });
    } else if (!five()) {
      fresh5 = null;
      if (!got.length)
        fail(plain(v.making_error || 'Nothing new was written.') + ' Your message is unchanged.');
    }
  }
  const newWord = () => {
    const m = five();
    if (tab !== 'group' || (!m && !fresh5)) return '';
    return m?.done ? `${m.done} of ${m.of}…` : 'Writing 5…';
  };
  /* a word on the tool that was tapped, for a moment */
  async function says(k, word) {
    const mine = ++job;
    working = k;
    workWord = word;
    paint();
    await wait(1600);
    if (mine !== job) return;
    drop();
    paint();
  }
  /* what went wrong, without the checker's own notes in brackets */
  const plain = (t) => t.replace(/\s*\((?:[^()]|\([^()]*\))*\)/g, '').trim();
  let working = ''; // the tool that is writing
  let workWord = '';
  async function tool(k) {
    if (busy) return;
    note = null;
    const kind = tab;
    if (k === 'edit') return void edit(kind);
    if (k === 'paste') return void paste();
    if (k === 'new' && kind === 'group') return void newFive();
    working = k;
    workWord = k === 'test' ? 'Sending…' : 'Writing…';
    const mine = begin(workWord);
    paint();
    try {
      await saving; // a text that ‹ › put on screen
      if (mine !== job) return;
      const text = wordsOf(kind);
      if (k === 'test') {
        await test(kind, text, mine);
        if (mine !== job) return;
        workWord = '✓ Sent 3';
      } else {
        const dm = kind === 'donor' ? 'dm' : 'group';
        const d =
          k === 'style'
            ? await other('/style-fix', { text, kind: dm })
            : await other('/message-style', {
                style: k,
                kind: dm,
                current: text,
                avoid: [...new Set([...texts(kind), ...read])].slice(-6),
              });
        if (mine !== job) return; // Back was tapped: the message stays as it is
        if (wordsOf(kind) !== text)
          throw Error('The message changed meanwhile, so nothing was put in.');
        if (k === 'style' && !d.changed) workWord = '✓ Already fine';
        else {
          if (!d.text) throw Error('Nothing was written. Your message is unchanged.');
          slow = false;
          busy = 'Saving…';
          const name = TOOLS.find((t) => t[0] === k)[2];
          if (!(await change(kind, d.text, name, { how: 'new', same: true }))) return;
          workWord = '✓ Done';
        }
      }
      busy = '';
      slow = false;
      paint();
      await wait(1600);
    } catch (e) {
      if (mine !== job) return;
      if (k === 'test' && /poster/i.test(e.message)) noPoster();
      else fail(plain(e.message));
    } finally {
      if (mine === job) {
        drop();
        paint();
      }
    }
  }
  const noPoster = () =>
    fail('Add a poster first', 'Add poster', () => {
      onto(tab, 'home');
      choose();
    });
  /* 3 tests, as before: the group message to the Test group, the donor message to the owner's own WhatsApp */
  async function test(kind, text, mine) {
    if (!pictured()) throw Error('Add a poster first');
    if (kind === 'donor' && v.donor_made) await ask({ action: 'message', kind, text });
    for (let i = 0; i < 3; i++) {
      if (mine === job) workWord = `Sending ${i + 1} of 3`; // Back leaves it: all 3 still go
      paint();
      const r =
        kind === 'donor'
          ? await other('/donor-messages', { action: 'test', poster: true, files: i === 0 })
          : await other('/test', { message: text });
      if (r.code && r.code !== 'SUCCESS')
        throw Error(
          r.message || `Test ${i + 1} was not confirmed. Look in WhatsApp before you try again.`,
        );
    }
  }
  /* The message as people see it. A tap on a word opens the keyboard with the cursor there; `spot` is a word that was
     tapped before (the message above the tools): [line, letter]. */
  function edit(kind, spot) {
    const was = kind === 'question' ? v.texts.question || '' : wordsOf(kind);
    const box = window.WaEdit(was, typedNow);
    box.el.id = 'suText';
    box.el.setAttribute('aria-label', TITLE[kind]);
    editing = { kind, was, box, base: clean(box.text()) };
    const kept = stored(TYPED);
    if (kept?.id === v.case.id && kept.kind === kind && kept.was === was)
      if (Date.now() - kept.t < 864e5) {
        box.set(kept.text);
        editing.back = kept.text;
      }
    to('edit');
    if (spot || matchMedia('(pointer: fine)').matches) box.focus(spot && [...spot, ...spot]);
  }
  /* after every letter and every move of the cursor */
  let keepT = 0;
  function typedNow() {
    if (at !== 'edit' || !editing?.box) return;
    if (note) note = null;
    rowPaint();
    goPaint();
    fitText();
    clearTimeout(keepT);
    keepT = setTimeout(keepTyped, 300);
  }
  function keepTyped() {
    if (!retyped()) return;
    const { kind, was, box } = editing;
    store(TYPED, { id: v.case.id, kind, was, text: box.text(), t: Date.now() });
  }
  function forget() {
    clearTimeout(keepT);
    try {
      localStorage.removeItem(TYPED);
    } catch (e) {}
  }
  /* the word under the finger, in the message above the tools: [line, letter] */
  function wordAt(e, box) {
    const p = document.caretPositionFromPoint?.(e.clientX, e.clientY);
    const r = p ? null : document.caretRangeFromPoint?.(e.clientX, e.clientY);
    const node = p ? p.offsetNode : r?.startContainer;
    const all = [...box.querySelectorAll('.wa-ln')];
    const line = all.find((l) => l.contains(node));
    if (!line) {
      const near = all.filter((l) => l.getBoundingClientRect().top <= e.clientY).at(-1) || all[0];
      return near ? [Number(near.dataset.ln), 1e4] : [0, 0];
    }
    const from = document.createRange();
    from.setStart(line, 0);
    from.setEnd(node, p ? p.offset : r.startOffset);
    const dot = /^• {2}/.test(line.textContent) && line.querySelector('.wa-list') ? 3 : 0;
    return [Number(line.dataset.ln), Math.max(0, from.toString().length - dot)];
  }
  async function saveText() {
    const { kind, base, box } = editing;
    const text = box.done();
    if (clean(text) === base) {
      forget();
      return step();
    }
    if (kind !== 'question' && !clean(text)) return fail('The message is empty.', 'Undo', box.undo);
    if (kind === 'question') {
      busy = 'Saving…';
      paint();
      try {
        await ask({ action: 'message', kind, text });
        busy = '';
      } catch (e) {
        return fail(e.message);
      }
    } else if (!(await change(kind, text, 'Saved'))) return undefined;
    forget();
    editing = null;
    return step();
  }

  /* ---------------------------------------------------------------- change something: the money */
  let linesT = 0;
  function money() {
    if (busy || draft) return;
    sum = v?.case.left > 0 ? String(v.case.left) : '';
    to('money');
    void loadLines();
    const f = $('suSum');
    f?.focus();
    f?.select();
  }
  async function loadLines() {
    const n = Number(sum);
    if (draft || !v || !n) return void paintLines(null);
    try {
      const r = await fetch('/case-setup?left=' + n);
      const d = await r.json();
      if (r.ok && Number(sum) === n && at === 'money') paintLines(d);
    } catch (e) {}
  }
  const marks = (box, re) => {
    const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    const found = [];
    while (walk.nextNode()) if (re.test(walk.currentNode.data)) found.push(walk.currentNode);
    for (const t of found) {
      const bits = t.data.split(re);
      t.replaceWith(...bits.map((b, i) => (i % 2 ? make('mark', '', b) : b)));
    }
  };
  function paintLines(d) {
    const box = $('suLines');
    if (!box) return;
    box.hidden = !d?.lines?.length;
    $('suAll').hidden = box.hidden;
    if (box.hidden) return;
    box.firstChild.innerHTML = window.CaseRun.read(d.lines.join('\n\n'));
    const now = Number(d.left).toLocaleString('en-US'); // what changes: the money left, and how many people it takes
    marks(
      box,
      new RegExp(
        `((?:Rs\\.?\\s?)?\\b${now}\\b|\\b\\d+\\s(?:people|person|donors|brothers|log\\b))`,
      ),
    );
  }
  async function saveMoney() {
    const n = Number(sum);
    if (draft) {
      if (!n) return void $('suSum').focus();
      return void draft.run({ name: draft.name, left: n });
    }
    if (sum === '' || n === v.case.left) return step();
    if (!n) {
      const yes = await window.GLChoose('Rs. 0 left means this case is complete. Sending stops.', [
        ['Yes, it is complete', 'yes'],
      ]);
      if (!yes) return undefined;
    }
    busy = '✓ Saved';
    goPaint();
    try {
      await ask({ action: 'left', left: n });
      busy = '';
      glow = 'all';
      step();
      spread();
    } catch (e) {
      fail(e.message);
    }
    return undefined;
  }

  /* ---------------------------------------------------------------- change something: the case */
  function cases() {
    if (busy || draft || mode === 'new') return;
    listing = false;
    to('cases');
  }
  async function openCase(c) {
    if (c.current) return step();
    busy = 'Opening…';
    page.dataset.pick = c.id;
    paint();
    try {
      await ask({ action: 'open', id: c.id });
      another();
      busy = '';
      mode = 'case';
      at = 'home';
      tab = 'group';
      trail = [];
      shot = undo = null;
      told = '';
      paint();
      void poster();
      spread();
    } catch (e) {
      fail(e.message);
    }
    return undefined;
  }
  function rename(c) {
    named = { id: c.id, text: c.name };
    to('name');
    const f = $('suCase');
    f?.focus();
    f?.setSelectionRange(f.value.length, f.value.length);
  }
  async function saveName() {
    const name = clean($('suCase').value).replace(/\s+/g, ' ');
    if (!name) return void $('suCase').focus();
    if (draft) {
      draft.name = name;
      if (draft.need?.includes('left') && !draft.left) {
        sum = '';
        to('money');
        return void $('suSum')?.focus();
      }
      return void draft.run({ name, left: draft.left });
    }
    if (name === named.text) return step();
    busy = '✓ Saved';
    goPaint();
    try {
      await ask({ action: 'rename', id: named.id, name });
      if (typeof loadCases === 'function') loadCases();
      busy = '';
      step();
      spread();
    } catch (e) {
      fail(e.message);
    }
    return undefined;
  }
  let sure = ''; // Delete needs two taps
  async function remove(c) {
    if (sure !== c.id) {
      sure = c.id;
      paint();
      return void setTimeout(() => {
        if (sure !== c.id) return;
        sure = '';
        paint();
      }, 4000);
    }
    sure = '';
    return listed('delete', c);
  }
  async function listed(action, c) {
    busy = action === 'delete' ? 'Deleting…' : 'Restoring…';
    paint();
    try {
      await ask({ action, id: c.id });
      if (typeof loadCases === 'function') loadCases();
      busy = '';
      paint();
    } catch (e) {
      fail(e.message);
    }
  }

  /* ---------------------------------------------------------------- painting: only what changed is drawn again */
  const drawn = new WeakMap();
  const put = (box, sig, build) => {
    if (drawn.get(box) === sig) return false;
    drawn.set(box, sig);
    box.replaceChildren(...[build()].flat().filter(Boolean));
    return true;
  };
  const AIR = 12; // between the message and what is under it
  let glow = ''; // the message that just changed fades in
  let shownAt = '';
  function paint() {
    if (!page.open) return;
    page.dataset.at = at;
    page.dataset.tab = tab;
    page.dataset.new = mode === 'new' ? '1' : '';
    page.dataset.full = ready() && filled() ? '1' : '';
    page.dataset.dim = busy && at === 'tools' && !busy.startsWith('Send') ? tab : '';
    wayPaint();
    headPaint();
    const view = VIEWS[at === 'tools' ? 'home' : at];
    if (shownAt !== at + tab) $('suMid').scrollTop = 0;
    shownAt = at + tab;
    put($('suMid'), view.sig(), view.build);
    rowPaint();
    goPaint();
    toolsPaint();
    const both = at === 'home' || at === 'tools';
    if (
      v?.look &&
      fresh &&
      mode === 'case' &&
      both &&
      (WIDE.matches || tab === 'donor') &&
      raw('donor')
    )
      wasSeen(); // the donor message was on the screen
    if (glow) {
      for (const el of page.querySelectorAll('.su-msg'))
        if (
          glow === 'all' ||
          el.dataset.kind === glow ||
          (glow === 'group' && el.dataset.kind === 'donor')
        ) {
          el.classList.remove('su-in');
          void el.offsetWidth;
          el.classList.add('su-in');
        }
      glow = '';
    }
    fit();
    dispatchEvent(new Event('case-setup')); // the computer's side bar names this case
  }
  const label = (b, text) => {
    const s = b.querySelector('span');
    if (s.textContent !== text) s.textContent = text;
  };
  const INNER = {
    edit: () => TITLE[editing?.kind] || 'Message',
    money: () => (draft ? 'New case' : 'Money left'),
    name: () => (draft ? 'New case' : 'Name'),
    cases: () => 'Cases',
    say: () => 'New case',
    box: () => (mode === 'new' ? 'New case' : TITLE[tab]),
    look: () => 'Donors get this',
  };
  const ABOUT = {
    donor: '“Brother” becomes each donor’s own name',
    question: 'Sent by itself right after the message. {name} becomes the donor’s name',
  };
  function wayPaint() {
    const b = $('suBack');
    const home = WIDE.matches ? page.querySelector('.su-hd') : $('suWay');
    if (b.parentNode !== home) home[WIDE.matches ? 'prepend' : 'append'](b);
    if (WIDE.matches && toPlan.parentNode !== doors) doors.append(toCases, toPlan);
    else if (!WIDE.matches && toPlan.parentNode !== $('suWay'))
      $('suWay').insertBefore(toPlan, main);
    const first = at === 'home' && mode !== 'new' && !!v && ready() && !draft;
    toPlan.hidden = !(first && filled());
    doors.hidden = !(WIDE.matches && first);
    // another page is under this one (the Case page, Donors): Back goes there
    const under = [...document.querySelectorAll('dialog[open]')].some((d) => d !== page);
    main.hidden = WIDE.matches || at === 'look' || !(trail.length || under);
    if (!WIDE.matches && !main.hidden) toPlan.hidden = true; // one button left of Back
  }
  function headPaint() {
    const title = INNER[at]?.() || (mode === 'new' ? 'New case' : '');
    $('suTitle').textContent = title;
    $('suTitle').hidden = !title;
    $('suSub').textContent = (at === 'edit' && ABOUT[editing?.kind]) || '';
    const named = !title && !!v && (at !== 'tools' || WIDE.matches); // a phone: which message, and Done
    $('suName').hidden = $('suMoney').hidden = !named;
    if (named) {
      label($('suName'), v.case.name || 'Case');
      $('suName').setAttribute('aria-label', `Case: ${v.case.name}. Change the case`);
      label($('suMoney'), over() ? 'Complete' : `${rs(v.case.left)} left`);
      $('suMoney').setAttribute('aria-label', `${rs(v.case.left)} left. Change the money`);
    }
    $('suList').hidden = at !== 'cases';
    if (at === 'cases') $('suList').textContent = listing ? 'Done' : 'Edit';
  }

  /* ---- the message as it reads in WhatsApp ---- */
  const PAYMENT = /(?:^|\D)(?:\+?92|0)3\d{2}[\s-]?\d{7}|easy\s?paisa|jazz\s?cash/i;
  function message(kind) {
    const box = make('div', 'su-msg');
    box.dataset.kind = kind;
    box.innerHTML = window.CaseRun.read(textOf(kind));
    for (const l of box.querySelectorAll('.wa-ln'))
      if (PAYMENT.test(l.textContent)) l.classList.add('su-pale');
    if (kind === 'donor') {
      const first = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
      const t = first.nextNode() && first.currentNode;
      const m = t && /^\s*(Ali Bhai,?)/.exec(t.data);
      if (m) {
        const after = t.data.slice(m[0].length);
        t.replaceWith(make('span', 'su-who', m[1]), after); // each donor's own name goes there
      }
    }
    // Copy and Edit stand after the last words, as the time does in WhatsApp
    if (at !== 'look')
      [...box.querySelectorAll('.wa-ln:not(.wa-gap, .wa-rule)')].at(-1)?.append(make('i', 'su-by'));
    return box;
  }
  /* the two icons in the message box: Copy takes the exact text, with its * and _ */
  function boxTools(kind) {
    const row = make('div', 'su-two');
    const name = TITLE[kind].toLowerCase();
    const copy = btn(
      'su-tw',
      async () => {
        let ok = true;
        try {
          await navigator.clipboard.writeText(raw(kind) || textOf(kind));
        } catch (e) {
          ok = false;
        }
        const said = make('span', 'su-cp');
        said.setAttribute('role', 'status');
        said.append(...(ok ? [icon('check', 16, 2.6), 'Copied'] : ['Not copied']));
        row.querySelector('.su-cp')?.remove();
        row.append(said);
        setTimeout(() => said.remove(), 1600);
      },
      icon('copy', 20, 1.8),
    );
    copy.setAttribute('aria-label', 'Copy the ' + name);
    const pen = btn(
      'su-tw',
      () => {
        if (busy) return;
        if (!raw(kind)) return void openTools(kind);
        tab = kind;
        edit(kind);
      },
      icon('pen', 20, 1.8),
    );
    pen.setAttribute('aria-label', 'Edit the ' + name);
    copy.title = 'Copy';
    pen.title = 'Edit';
    row.append(copy, pen);
    return row;
  }
  const bubble = (kind, ...kids) => {
    const b = make('div', 'su-bub');
    b.dataset.kind = kind;
    b.append(
      ...kids.filter(Boolean),
      message(kind),
      at !== 'look' && textOf(kind) ? boxTools(kind) : '',
      btn('su-vh', () => openTools(kind), 'Change the ' + TITLE[kind].toLowerCase()),
    );
    b.onclick = (e) => {
      if (e.target.closest('button')) return;
      const words = b.querySelector('.su-msg');
      if (at !== 'tools' || tab !== kind || !words.contains(e.target)) openTools(kind);
      else if (!busy && raw(kind) && !String(getSelection())) edit(kind, wordAt(e, words)); // its tools are open: the word that is tapped is changed right there
    };
    return b;
  };
  function posterPlace() {
    const has = pictured();
    const src = shot ? shot.url : pic.id === v?.case?.id ? pic.url : '';
    const video = shot ? shot.video : has && videoLeads();
    const b = btn('su-po', () => {
      if (up || busy) return;
      if (has && !note) posterScreen();
      else choose();
    });
    b.dataset.has = has ? '1' : '';
    b.setAttribute('aria-label', has ? 'Poster. Change it' : 'Add the poster');
    if (video) {
      b.append(icon('film', 30, 1.5), make('b', '', 'Video'));
      const name = shot ? shot.name : files().video?.name;
      if (name) b.append(make('small', '', name));
    } else if (has) {
      const img = make('img');
      img.alt = 'Poster';
      if (src) img.src = src;
      b.append(img);
    } else
      b.append(icon('pic', 30, 1.5), make('b', '', 'Poster'), make('small', '', 'Photo or video'));
    return b;
  }
  /* what else goes with it: one tap adds the first one; then the poster and files screen changes them */
  const extra = (on, word, name, run) => {
    const b = btn(
      'su-mo',
      () => !up && !busy && run(),
      icon(on ? 'check' : 'plus', 17, on ? 2.4 : 2),
      make('span', '', word),
    );
    if (name) b.setAttribute('aria-label', name);
    b.classList.toggle('is-on', on);
    return b;
  };
  function filesRow() {
    const f = files();
    const all = [
      f.video?.has && !videoLeads() && [f.video, 'Video'],
      f.pdf?.has && [f.pdf, 'PDF'],
      f.poster?.has && [f.poster, 'Photo'],
    ].filter(Boolean);
    const go = all.filter(([x]) => x.on).map(([, word]) => word);
    return extra(
      !!go.length,
      go.join(' and ') || 'Video or PDF',
      go.length ? go.join(' and ') + ' go with it. Change' : '',
      () => (all.length ? posterScreen() : $('suFile').click()),
    );
  }
  /* one more question, asked by itself right after a donor's message */
  const shareRow = () => {
    const q = v?.texts.question || '';
    return extra(!!q, 'Share question', q ? 'Share question: ' + q + '. Change' : '', () => {
      tab = 'donor';
      edit('question');
    });
  };
  /* a wrong payment number, an old poster, a donor text that cannot go out: never the owner's style */
  function warning() {
    if (mode === 'new' || !v || draft) return null;
    const old = oldPoster();
    if (old)
      return {
        text: `The poster says ${rs(old.amount)}`,
        act: 'New poster',
        run: choose,
        on: 'poster',
      };
    if (v.texts.group && v.payment === 'none')
      return { text: 'No payment number in it', act: 'Add mine', run: pay, on: 'group' };
    if (v.payment && v.payment !== 'none')
      return {
        text: `Another payment number: ${v.payment}`,
        act: 'Edit',
        run: () => ((tab = 'group'), edit('group')),
        on: 'group',
      };
    if (v.donor_problem)
      return {
        text: v.donor_problem,
        act: 'Edit',
        run: () => ((tab = 'donor'), edit('donor')),
        on: 'donor',
      };
    return null;
  }
  const warnRow = (w) => {
    const b = btn('su-wn', () => !busy && w.run(), make('span', '', w.text), make('b', '', w.act));
    b.dataset.on = w.on;
    return b;
  };
  async function pay() {
    busy = 'Adding…';
    paint();
    try {
      await ask({ action: 'pay' });
      busy = '';
      glow = 'group';
      paint();
      spread();
    } catch (e) {
      fail(e.message);
    }
  }
  const empty = () => {
    const box = make('div', 'su-em');
    const circle = make('span', 'su-ei');
    circle.append(icon('paste', WIDE.matches ? (innerWidth >= 1600 ? 58 : 40) : 46, 1.4));
    box.append(
      circle,
      make('h3', '', 'Paste your message'),
      make(
        'p',
        '',
        'The name, the money, the donor message and the volunteer message are filled in for you.',
      ),
    );
    return box;
  };
  const NOTE = 'They get the case first, then this.';
  const under = (...kids) => {
    const d = make('div', 'su-un');
    d.append(...kids.filter(Boolean));
    return d;
  };
  function phoneHome() {
    const w = warning();
    const kind = tab;
    if (kind === 'volunteers') return [bubble(kind), make('p', 'su-nt', NOTE)];
    return [
      bubble(kind, posterPlace()),
      w && w.on !== (kind === 'group' ? 'donor' : 'group') && warnRow(w),
      pictured() && !up && under(filesRow(), kind === 'donor' && shareRow()),
    ];
  }
  function columns() {
    const w = warning();
    const head = (title, sub, run, name) => {
      const h = make('div', 'su-ch');
      const b = btn('su-pn', () => !busy && run(), icon('pen', innerWidth >= 1600 ? 19 : 15));
      b.setAttribute('aria-label', name);
      b.title = name;
      h.append(make('b', '', title), make('i', '', sub), b);
      return h;
    };
    const first = make('div', 'su-col su-col1');
    first.append(
      head('Poster', '', () => (pictured() ? posterScreen() : choose()), 'Change the poster'),
      posterPlace(),
      ...[w?.on === 'poster' && warnRow(w)].filter(Boolean),
      pictured() && !up ? filesRow() : make('div', 'su-mo su-no'), // its place is kept: nothing jumps
    );
    const box = make('div', 'su-cols');
    box.append(first);
    for (const [kind, title, sub] of TABS) {
      const c = make('div', 'su-col');
      c.dataset.kind = kind;
      c.append(
        head(title, sub, () => openTools(kind), 'Change the ' + TITLE[kind].toLowerCase()),
        bubble(kind),
        ...[w?.on === kind && warnRow(w), kind === 'volunteers' && make('p', 'su-nt', NOTE)].filter(
          Boolean,
        ),
      );
      box.append(c);
    }
    return [box];
  }
  const skeleton = () => {
    const b = make('div', 'su-bub su-wait');
    b.setAttribute('aria-label', 'Loading');
    return b;
  };
  const field = (id, cls, value, name) => {
    const t = make('textarea', cls);
    t.id = id;
    t.rows = 1;
    t.value = value;
    t.autocomplete = 'off';
    t.setAttribute('aria-label', name);
    return t;
  };
  const enterSaves = (t, run) =>
    t.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      run();
    });
  const VIEWS = {
    home: {
      sig: () =>
        JSON.stringify([
          'home',
          WIDE.matches,
          innerWidth >= 1600,
          mode,
          !ready(),
          filled(),
          WIDE.matches || tab,
          TABS.map(([k]) => textOf(k)),
          pictured(),
          shot?.url,
          shot?.name,
          pic.url.slice(-40),
          !!up,
          files(),
          v?.texts.question,
          warning()?.text,
        ]),
      build: () =>
        !ready() ? skeleton() : !filled() ? empty() : WIDE.matches ? columns() : phoneHome(),
    },
    look: {
      sig: () => 'look' + VIEWS.home.sig(),
      build: () => (raw('donor') ? phoneHome() : skeleton()),
    },
    edit: {
      sig: () => 'edit' + editing?.kind + editing?.was,
      build: () => {
        const { el } = editing.box;
        // while it is saved nothing is typed: those words would be lost
        el.addEventListener(
          'beforeinput',
          (e) => busy && (e.preventDefault(), e.stopImmediatePropagation()),
          true,
        );
        el.addEventListener('keydown', (e) => {
          if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey)) return;
          e.preventDefault();
          saveText();
        });
        return el;
      },
    },
    box: {
      sig: () => 'box',
      build: () => {
        const t = make('textarea', 'su-ta');
        t.id = 'suBox';
        t.placeholder = WIDE.matches
          ? 'Press Ctrl V here'
          : 'Hold your finger here, then tap Paste';
        t.setAttribute('aria-label', 'Paste your message here');
        t.dir = 'auto';
        t.addEventListener('paste', () => setTimeout(() => t.value.trim() && fromBox(), 0));
        setTimeout(() => t.focus(), 30);
        return t;
      },
    },
    money: {
      sig: () => 'money' + (draft ? 'q' : ''),
      build: () => {
        const big = make('label', 'su-big');
        const grow = make('span', 'su-grow');
        const shown = (s) => (s ? Number(s).toLocaleString('en-US') : '');
        const t = field('suSum', 'su-sum', shown(sum), 'Money left, in rupees');
        t.inputMode = 'numeric';
        t.maxLength = 13;
        const ghost = make('b', '', shown(sum) || '0');
        t.addEventListener('input', () => {
          sum = t.value
            .replace(/\D/g, '')
            .replace(/^0+(?=\d)/, '')
            .slice(0, 9);
          t.value = shown(sum) || (sum === '0' ? '0' : '');
          ghost.textContent = t.value || '0';
          clearTimeout(linesT);
          linesT = setTimeout(loadLines, 130);
          goPaint();
        });
        t.placeholder = '0';
        enterSaves(t, saveMoney);
        grow.append(ghost, t);
        big.append(make('span', '', 'Rs.'), grow);
        const out = make('div', 'su-mny');
        if (draft) out.append(make('h3', '', 'How much is needed?'));
        out.append(big);
        if (draft) return [out, said()];
        const box = make('div', 'su-bub su-ln');
        box.id = 'suLines';
        box.hidden = true;
        box.append(make('div', 'su-msg'));
        const all = make('p', 'su-ok');
        all.id = 'suAll';
        all.hidden = true;
        all.append(icon('check', 17, 2.4), make('span', '', 'Changes in all 3 messages'));
        out.append(box, all);
        return out;
      },
    },
    name: {
      sig: () => 'name' + (draft ? 'q' : named?.id),
      build: () => {
        const out = make('div', 'su-mny');
        const t = field('suCase', 'su-name', named?.text || '', 'Name');
        t.maxLength = 60;
        t.placeholder = 'Name';
        t.autocapitalize = 'words';
        t.addEventListener('input', () => {
          if (/\n/.test(t.value)) t.value = t.value.replace(/\s*\n\s*/g, ' ');
        });
        enterSaves(t, saveName);
        if (draft) out.append(make('h3', '', 'Who is it for?'));
        out.append(t);
        return draft ? [out, said()] : out;
      },
    },
    cases: {
      sig: () =>
        JSON.stringify(['cases', v?.cases, v?.deleted, listing, sure, busy && page.dataset.pick]),
      build: () => {
        const list = make('div', 'su-csl');
        const left = (c) => (c.left > 0 ? `${rs(c.left)} left` : c.left === 0 ? 'Complete' : '');
        for (const c of v?.cases || []) {
          const row = make('div', 'su-cs' + (c.current ? ' is-on' : ''));
          const main = btn('su-cm', () => !busy && (listing ? rename(c) : openCase(c)));
          const two = make('span');
          two.append(
            make('b', '', c.name),
            make('small', '', busy && page.dataset.pick === c.id ? 'Opening…' : left(c)),
          );
          main.append(two);
          if (c.current) main.setAttribute('aria-current', 'true');
          row.append(main);
          if (listing) {
            const p = btn('su-ic', () => !busy && rename(c), icon('pen', 20));
            p.setAttribute('aria-label', 'Rename ' + c.name);
            row.append(p);
            if (!c.current) {
              const d = btn(
                'su-ic su-red',
                () => !busy && remove(c),
                sure === c.id ? 'Delete?' : icon('bin', 20),
              );
              d.setAttribute(
                'aria-label',
                (sure === c.id ? 'Tap again to delete ' : 'Delete ') + c.name,
              );
              row.append(d);
            }
          } else if (c.current) main.append(icon('check', 22, 2.2));
          list.append(row);
        }
        if (listing && v?.deleted?.length) {
          list.append(make('h3', 'su-gone', 'Deleted'));
          for (const c of v.deleted) {
            const row = make('div', 'su-cs');
            const two = make('span', 'su-cm');
            two.append(make('b', '', c.name));
            row.append(
              two,
              btn('su-tx', () => !busy && listed('restore', c), 'Restore'),
            );
            list.append(row);
          }
        }
        return list;
      },
    },
    say: {
      sig: () => 'say',
      build: () => {
        const box = make('div', 'su-say');
        const t = make('textarea', 'su-box');
        t.id = 'suSay';
        t.maxLength = 4000;
        t.value = words;
        t.dir = 'auto';
        t.setAttribute('aria-label', 'What happened');
        t.placeholder =
          'Ihtehsam. Dimagh mein pani hai. Walid imam hain, ilaj ke paise nahi. 59,500 chahiye.';
        t.addEventListener('input', () => {
          words = t.value;
          goPaint();
        });
        box.append(
          make('h3', '', 'Say what happened'),
          make('p', '', 'Any words. Urdu or English.'),
          t,
        );
        if (window.SpeechRecognition || window.webkitSpeechRecognition) {
          const m = btn('su-mic', speak, icon('mic', 30, 1.7));
          m.id = 'suMic';
          m.setAttribute('aria-label', 'Talk');
          m.setAttribute('aria-pressed', 'false');
          const s = make('small', '', 'Tap and talk');
          s.id = 'suTalk';
          box.append(m, s);
        }
        return box;
      },
    },
  };
  /* the pasted text under a question, so it is clear what it is about */
  function said() {
    const b = make('div', 'su-bub su-ln');
    const m = make('div', 'su-msg');
    m.innerHTML = window.CaseRun.read(draft.text);
    b.append(m);
    return b;
  }
  function fromBox() {
    const text = $('suBox')?.value || '';
    if (!text.trim()) return void $('suBox')?.focus();
    const last = trail.pop();
    if (last) ({ at, mode, tab } = last);
    return use(text);
  }
  /* some phones send the sentence again and again, each time a little longer: the longer one takes the place */
  const heard = (results) =>
    [...results]
      .map((r) => r[0].transcript.trim())
      .filter(Boolean)
      .reduce((all, t) => {
        if (t.toLowerCase().startsWith(all.at(-1)?.toLowerCase() ?? '\n')) all.pop();
        return [...all, t];
      }, [])
      .join(' ');
  function speak() {
    if (talk) return stopTalk();
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const t = $('suSay');
    const base = t.value.trim() ? t.value.trim() + ' ' : '';
    const rec = new SR();
    rec.lang = stored(TALK) === 'en' ? 'en-US' : 'ur-PK';
    rec.interimResults = true;
    rec.continuous = true;
    rec.onresult = (e) => {
      t.value = words = base + heard(e.results);
      t.scrollTop = t.scrollHeight;
      goPaint();
    };
    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed')
        fail('The microphone is off for this site. You can type it instead.');
    };
    rec.onend = () => {
      if (talk === rec) talk = null;
      micPaint();
    };
    talk = rec;
    micPaint();
    try {
      rec.start();
    } catch (e) {
      talk = null;
      micPaint();
    }
    return undefined;
  }
  function micPaint() {
    const m = $('suMic');
    if (!m) return;
    m.setAttribute('aria-pressed', String(!!talk));
    m.replaceChildren(icon(talk ? 'stop' : 'mic', 30, 1.7));
    $('suTalk').textContent = talk ? 'Listening… tap to stop' : 'Tap and talk';
  }

  /* ---- the quiet row over the blue button ---- */
  const segment = (items, on, pick, name) => {
    const s = make('div', 'su-sg');
    s.setAttribute('role', 'group');
    s.setAttribute('aria-label', name);
    for (const [k, word] of items) {
      const b = btn('', () => pick(k), word);
      b.setAttribute('aria-pressed', String(k === on));
      s.append(b);
    }
    return s;
  };
  const okRow = (text) => {
    const s = make('span', 'su-ok');
    s.append(icon('check', 17, 2.4), make('span', '', text));
    return s;
  };
  function rowPaint() {
    const home = at === 'home' || at === 'tools';
    let sig = '';
    let build = () => null;
    if (note && (at !== 'tools' || WIDE.matches)) {
      sig = 'note' + note.text;
      build = () => make('span', 'su-bad', note.text);
    } else if (at === 'look') {
      sig = 'look';
      build = () =>
        make('span', 'su-hint', 'Read it once. Every donor gets it with their own name');
    } else if (at === 'edit' && editing) {
      const { kind, box, back } = editing;
      const signs = box.lost();
      const mend = () =>
        btn(
          'su-alt su-lo',
          () => {
            box.mend();
            editing.mended = box.text();
            rowPaint();
          },
          icon('wand', 18),
          make(
            'span',
            '',
            `Fix ${signs.length} loose ${[...new Set(signs)].join(' ')} sign${signs.length > 1 ? 's' : ''}`,
          ),
        );
      if (WIDE.matches || box.focused()) {
        const more = WIDE.matches && signs;
        sig = 'fx' + WIDE.matches + more;
        build = () => fx(more && mend());
      } else if (back && back === box.text()) {
        sig = 'back';
        build = () => okRow('The words you had not saved are back');
      } else if (signs) {
        sig = 'mend' + signs;
        build = mend;
      } else if (editing.mended === box.text()) {
        sig = 'mended';
        build = () => {
          const s = okRow('Fixed');
          s.append(btn('su-tx', () => box.undo(), 'Undo'));
          return s;
        };
      } else {
        sig = 'hint' + kind;
        build = () =>
          make(
            'span',
            'su-hint',
            { donor: 'Tap a word to change it. ' + ABOUT.donor, question: ABOUT.question }[kind] ||
              'Tap a word to change it',
          );
      }
    } else if (at === 'say') {
      if (window.SpeechRecognition || window.webkitSpeechRecognition) {
        const lang = stored(TALK) === 'en' ? 'en' : 'ur';
        sig = 'talk' + lang;
        build = () =>
          segment(
            [
              ['ur', 'Urdu'],
              ['en', 'English'],
            ],
            lang,
            (k) => {
              store(TALK, k);
              stopTalk();
              rowPaint();
            },
            'Language of the microphone',
          );
      }
    } else if (home && ready()) {
      if (!filled()) {
        if (held) {
          sig = 'held';
          build = () => okRow('Photo kept. Now paste the message');
        } else {
          sig = 'say';
          build = () =>
            btn(
              'su-alt',
              () => !busy && to('say'),
              icon('mic', WIDE.matches ? 20 : 18),
              make('span', '', 'No message? Write it for me'),
            );
        }
      } else if (told && !draft) {
        sig = 'told' + told;
        build = () => okRow(told);
      } else if (over()) {
        sig = 'over';
        build = () => okRow('This case is complete');
      } else if (!WIDE.matches && !draft) {
        sig = 'seg' + tab;
        build = () =>
          segment(
            TABS,
            tab,
            (k) => {
              if (k === tab) return;
              tab = k;
              paint();
            },
            'Messages',
          );
      }
    }
    put($('suRow'), sig, build);
    if (sig.startsWith('fx')) fxPaint();
  }
  /* The tools of the edit screen: above the button, and right on the keyboard while it is open. They work on the lit
     line, or on the words that are selected. */
  const FX = [
    ['cut', 'bin', 'Remove line'],
    ['b', 'B', 'Bold'],
    ['i', 'I', 'Italic'],
    ['undo', 'undo', 'Undo'],
  ];
  function fx(more) {
    const bar = make('div', 'su-fx');
    bar.setAttribute('role', 'toolbar');
    bar.setAttribute('aria-label', 'Change the text');
    for (const [k, ic, word] of FX) {
      const b = btn(
        'su-fb',
        () => {
          const { box } = editing;
          if (k === 'cut' || k === 'undo') box[k]();
          else box.mark(k);
        },
        P[ic] ? icon(ic, 23, 1.9) : make(ic === 'B' ? 'b' : 'em', '', ic),
        make('span', '', word),
      );
      b.dataset.k = k;
      b.title = word;
      b.setAttribute('aria-label', word);
      bar.append(b);
    }
    if (more) bar.append(more);
    return bar;
  }
  function fxPaint() {
    const { box } = editing;
    for (const b of $('suRow').querySelectorAll('.su-fb')) {
      const { k } = b.dataset;
      const off = k === 'undo' ? !box.can() : !box.lit();
      if (b.disabled !== off) b.disabled = off;
      if (k === 'b' || k === 'i') {
        const on = String(box.is(k));
        if (b.getAttribute('aria-pressed') !== on) b.setAttribute('aria-pressed', on);
      }
    }
  }

  /* ---- the blue button: always the next thing ---- */
  const following = () => TABS.slice(TABS.findIndex(([k]) => k === tab) + 1).find(([k]) => raw(k));
  /* while the tools are open: the messages in turn, the poster if there is none, Done */
  function onward() {
    const then = following();
    if (then) return ['next', 'Next: ' + then[1], () => onto(then[0])];
    if (!over() && (!pictured() || oldPoster()))
      return ['next', 'Next: Poster', () => onto('group', 'home')];
    return ['check', 'Done', done];
  }
  function next() {
    if (note?.run)
      return [{ Undo: 'undo', 'Add poster': 'pic' }[note.act] || 'again', note.act, note.run];
    switch (at) {
      case 'edit':
        return ['check', 'Save', saveText];
      case 'box':
        return ['check', 'Use this message', fromBox];
      case 'money':
        return draft ? ['next', 'Next', saveMoney, !Number(sum)] : ['check', 'Save', saveMoney];
      case 'name':
        return draft ? ['next', 'Next', saveName] : ['check', 'Save', saveName];
      case 'cases':
        return ['plus', 'New case', start];
      case 'say':
        return ['pen', 'Write my message', () => write(), !words.trim()];
      case 'look':
        // the second tap of a fast double tap lands here: it is not a yes
        return [
          'check',
          'OK, send',
          () => performance.now() - asked > 600 && (looked(true), page.close()),
          !raw('donor'),
        ];
      case 'tools':
        return onward();
      default:
    }
    if (!ready()) return ['', navigator.onLine ? 'Loading…' : 'No internet', null, true];
    if (!filled()) return ['paste', 'Paste message', paste];
    if (over()) return ['plus', 'New case', start];
    if (!pictured()) return ['pic', 'Add poster', choose];
    return ['check', 'Done', done];
  }
  let flash = ''; // "✓ Saved", for a moment
  function react(word) {
    flash = word;
    goPaint();
    setTimeout(() => {
      if (flash !== word) return;
      flash = '';
      goPaint();
    }, 1100);
  }
  function goPaint() {
    const b = $('suGo');
    const [ic, word, run, off] = next();
    const at0 = word === 'Paste message' && WIDE.matches;
    const load = at === 'tools' && run !== done ? null : up; // a photo on its way does not stop Next
    const doing = at === 'tools' && working ? '' : busy; // the tool itself says what it is doing
    const text = load ? `${load.word} · ${load.pct}%` : doing || flash || word;
    b.onclick = load || busy || !run ? null : run;
    b.disabled = (!!off || !!busy) && !doing && !load;
    b.setAttribute('aria-busy', String(!!(load || (doing && !doing.startsWith('✓')))));
    b.style.setProperty('--p', load ? load.pct + '%' : '0%');
    const plain = !!(load || doing || flash);
    put(b, [ic, text, plain, at0, innerWidth >= 1600].join('|'), () => {
      const i = !plain && ic && icon(ic, WIDE.matches ? (innerWidth >= 1600 ? 24 : 20) : 21, 2);
      const words = make('span');
      const [, first, rest] = /^(Next: )?(.*)$/.exec(text);
      words.append(first ? make('i', 'su-nx', first) : '', rest); // a very small phone shows only the name
      return ic === 'next' ? [words, i] : [i, words, !plain && at0 && keys()];
    });
  }
  const keys = () => {
    const k = make('span', 'su-keys');
    k.setAttribute('aria-hidden', 'true');
    k.append(
      make('kbd', '', /Mac|iP/.test(navigator.platform) ? '⌘' : 'Ctrl'),
      make('kbd', '', 'V'),
    );
    return k;
  };

  /* ---- the tools of the message on screen: a sheet on a phone, a row at the button's place on a computer ---- */
  function verPaint(open) {
    const all = open ? texts() : [];
    const on = all.length > 1;
    if (ver.hidden === on) ver.hidden = !on;
    if (!on) return;
    const now = `${Math.max(0, all.indexOf(raw(tab))) + 1}/${all.length}`;
    const [before, count, after] = ver.children;
    if (count.textContent !== now) count.textContent = now;
    before.disabled = after.disabled = !!busy;
    before.setAttribute('aria-label', `Previous version. Now ${now.replace('/', ' of ')}`);
    after.setAttribute('aria-label', `Next version. Now ${now.replace('/', ' of ')}`);
  }
  function toolsPaint() {
    const box = $('suTools');
    const open = at === 'tools';
    if (!WIDE.matches && ver.parentNode !== $('suFoot')) $('suGo').before(ver);
    verPaint(open);
    if (box.hidden === open) box.hidden = !open;
    $('suTop').hidden = !open || WIDE.matches;
    $('suFoot').hidden = open && WIDE.matches; // a phone keeps the blue button, at its place: Next
    if (!open) return;
    const last = !WIDE.matches && next()[2] === done; // the blue button says Done then
    const list = tab === 'volunteers' ? TOOLS.slice(0, 2) : TOOLS;
    const u = undo && undo.kind === tab && !busy;
    const share = WIDE.matches && tab === 'donor'; // a phone has it under the message
    /* which message, what just happened (Undo), Done: over the tools on a computer. A phone has it in the header, so the
       whole message fits over the tools */
    const head = () => {
      const row = [];
      if (note) row.push(make('span', 'su-bad', note.text));
      else if (u) {
        const two = make('span', 'su-ok');
        two.append(icon('check', 17, 2.4), make('span', '', undo.word));
        row.push(two, btn('su-tx', undoIt, 'Undo'));
      } else row.push(make('b', '', TITLE[tab]));
      if (share && !note && !u) row.push(shareRow());
      if (!last) row.push(btn('su-tx su-dn', shutTools, 'Done'));
      if (WIDE.matches) row.push(ver);
      return row;
    };
    const said = JSON.stringify([
      tab,
      !!u,
      undo?.word,
      note?.text,
      share && v?.texts.question,
      last,
    ]);
    if (!WIDE.matches) put($('suTop'), said, head);
    if (five() && !askT) follow5();
    const writes = working === 'new' ? '' : newWord();
    put(box, JSON.stringify([tab, working, workWord, writes, WIDE.matches && said]), () => {
      const tiles = make('div', 'su-tl');
      for (const [k, ic, word] of list) {
        const on = working === k;
        const t = btn(
          'su-ti',
          () => tool(k),
          P[ic] ? icon(ic, 23, 1.7) : make('em', '', ic),
          make('b', '', on ? workWord : (k === 'new' && writes) || word),
        );
        t.dataset.k = k;
        if (HINT[k]) t.title = HINT[k];
        const more = k === 'new' && !!writes;
        t.disabled = !more && !!working && !on && !workWord.startsWith('✓');
        t.setAttribute('aria-busy', String(more || (on && !workWord.startsWith('✓'))));
        tiles.append(t);
      }
      const then = WIDE.matches && following();
      if (then) {
        const t = btn(
          'su-ti su-tn',
          () => !busy && onto(then[0]),
          icon('next', 23, 2),
          make('b', '', 'Next'),
        );
        t.title = 'Next: ' + then[1];
        t.disabled = !!working && !workWord.startsWith('✓');
        tiles.append(t);
      } else if (!WIDE.matches && tab === 'volunteers') tiles.append(make('p', 'su-nt', NOTE)); // the place of the other tools: nothing jumps
      if (!WIDE.matches) return tiles;
      const top = make('div', 'su-sht');
      top.append(...head());
      return [top, tiles];
    });
  }

  /* ---- the whole message is on screen without scrolling: the letters go down to 11px, then the poster gives way.
     Group and Donors share one size, and the place of the files row is kept from the start: nothing moves when the
     poster is added or the other message is looked at. ---- */
  const SIZES = [15, 14.5, 14, 13.5, 13, 12.6, 12.3, 11.9, 11.5, 11];
  const ruler = make('div', 'su-ruler');
  ruler.setAttribute('aria-hidden', 'true');
  page.append(ruler);
  /* the edit screen: the whole message at one look; with the keyboard open, letters that are easy to type in, only the
     text and one bar right on the keyboard, and the line with the cursor in sight */
  const LEAST = /iP(hone|ad|od)/.test(navigator.userAgent) ? 16 : 12; // an iPhone zooms in on smaller letters
  let fitted = '';
  let closed = 16; // the letters while the keyboard is closed: the same when it opens, so no line breaks anew
  function fitText() {
    const kb =
      at === 'edit' && !!editing?.box.focused() && !WIDE.matches && page.clientHeight < 500;
    if (page.hasAttribute('data-kb') !== kb) page.toggleAttribute('data-kb', kb);
    if (at !== 'edit' || !editing?.box.el.isConnected) return void (fitted = '');
    const { el, caret, focused } = editing.box;
    const mid = $('suMid');
    const pad = getComputedStyle(mid);
    const room = mid.clientHeight - parseFloat(pad.paddingTop) - parseFloat(pad.paddingBottom);
    const key = [kb, room, mid.clientWidth, editing.kind, editing.was].join('|');
    if (key === fitted) return;
    fitted = key;
    const set = (size) => el.style.setProperty('--su-e', size + 'px');
    if (kb) set(Math.max(closed, 15));
    else {
      closed = WIDE.matches ? (innerWidth >= 1600 ? 20 : 17) : innerWidth >= 600 ? 18 : 16;
      set(closed);
      while (closed > LEAST && el.offsetHeight > room) set((closed -= 0.5));
    }
    const c = focused() && caret();
    const m = mid.getBoundingClientRect();
    if (c && (c.top < m.top + 34 || c.bottom > m.bottom - 34))
      mid.scrollTop += (c.top + c.bottom) / 2 - m.top - m.height * 0.45;
  }
  function fit() {
    if (page.open) fitText();
    if (!page.open || !['home', 'tools', 'look'].includes(at) || !filled()) return;
    const mid = $('suMid');
    mid.classList.remove('su-long');
    const pad = getComputedStyle(mid);
    const room =
      mid.clientHeight - parseFloat(pad.paddingTop) - (parseFloat(pad.paddingBottom) || AIR);
    if (WIDE.matches && at !== 'look') {
      const box = mid.querySelector('.su-cols');
      if (!box) return;
      const top = innerWidth >= 1600 ? 15 : 14;
      for (const s of SIZES) {
        if (s > top) continue;
        box.style.setProperty('--su-f', s + 'px');
        if (Math.max(...[...box.children].slice(1).map((c) => c.scrollHeight)) <= room) return;
      }
      mid.classList.add('su-long');
      return;
    }
    const bub = mid.querySelector('.su-bub');
    if (!bub?.querySelector('.su-msg')) return;
    const place = at === 'tools' ? null : bub.querySelector('.su-po'); // the tools change the words: no picture there
    const kinds = place && at === 'home' ? ['group', 'donor'] : [tab];
    put(ruler, JSON.stringify(kinds.map(textOf)), () => kinds.map(message));
    ruler.style.width = bub.clientWidth + 'px';
    const warn = mid.querySelector('.su-wn')?.offsetHeight || 0;
    const row = place && at === 'home' ? (innerHeight <= 700 ? 38 : 44) : 0; // Video or PDF
    const free = room - row - (at === 'look' ? 0 : warn);
    const big = innerWidth >= 600;
    const best = big ? 300 : 204;
    const most = big ? 420 : 280;
    const plans = place
      ? [
          ...SIZES.filter((s) => s >= 12.3).map((s) => [s, best]),
          [12.3, best * 0.7],
          [11.9, best * 0.7],
          [11.5, best * 0.6],
          [11.5, 84],
          [11, 84],
          [11, 44],
        ]
      : SIZES.map((s) => [s, 0]);
    const show = (s, p) => {
      bub.style.setProperty('--su-f', s + 'px');
      if (place) place.style.height = Math.floor(Math.min(most, p)) + 'px';
    };
    for (const [s, p] of plans) {
      ruler.style.setProperty('--su-f', s + 'px');
      const tall = [...ruler.children].map((el) => free - el.offsetHeight);
      const rest = Math.min(...tall);
      // a small phone: the shorter message gives its spare lines to the poster
      if (rest >= p) return show(s, Math.min(tall[kinds.indexOf(tab)], Math.max(best, rest)));
    }
    show(12.3, 120); // a very long message: it scrolls, in letters that are easy to read
    mid.classList.add('su-long');
    return undefined;
  }

  /* ---------------------------------------------------------------- open, close, keys */
  $('suBack').onclick = back;
  $('suName').onclick = cases;
  $('suMoney').onclick = money;
  $('suList').onclick = () => {
    listing = !listing;
    sure = '';
    paint();
  };
  $('suMid').addEventListener('click', (e) => {
    if (
      at === 'tools' &&
      !busy &&
      (e.target === $('suMid') || e.target.matches('.su-cols, .su-col'))
    )
      shutTools();
  });
  /* the phone's Back (app.js Sheets): one step; on the first screen it closes */
  page.addEventListener('cancel', (e) => {
    if (at === 'home' && !trail.length) return;
    e.preventDefault();
    if (e.isTrusted) back();
  });
  page.onBack = back;
  /* Main page: straight out, however deep. A changed text is asked about first; a text that was not saved stays here. */
  async function toMain() {
    if (busy && at !== 'home' && !slow) return; // a save takes a moment
    if (retyped()) await leaveText();
    if (page.open && !retyped()) window.ui2Main?.();
  }
  /* another button of the computer's side bar: leaves whole, unless a changed text would be lost */
  const leaveWhole = (key = '') => {
    if (retyped()) {
      void leaveText();
      return false;
    }
    leaveTo(key);
    return !moved; // after another case the app starts again, and opens that page itself
  };
  const onTop = () =>
    page.open && [...document.querySelectorAll('dialog[open]')].at(-1) && !covered();
  const covered = () =>
    [...document.querySelectorAll('dialog[open]')].some(
      (d) => d !== page && d.matches(':modal') && !d.matches('#casePage, #donorsPage'),
    );
  addEventListener(
    'keydown',
    (e) => {
      const way = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (way && at === 'tools' && WIDE.matches && onTop() && !e.altKey && !e.ctrlKey && !e.metaKey)
        return void flip(way);
      if (e.key !== 'Escape' || !onTop()) return;
      e.preventDefault(); // Chrome closes a dialog on a second Esc even when its cancel was stopped
      e.stopPropagation();
      back();
    },
    true,
  );
  const typing = (t) => t instanceof HTMLElement && t.matches('textarea, input');
  /* computer: Ctrl V anywhere pastes the message; a copied or dropped photo is the poster */
  addEventListener('paste', (e) => {
    if (!onTop() || typing(e.target) || busy) return;
    const file = [...(e.clipboardData?.files || [])][0];
    const text = e.clipboardData?.getData('text/plain') || '';
    if (at !== 'home' && at !== 'tools') return;
    if (file && /^(image|video)\//.test(file.type)) {
      e.preventDefault();
      return void photo(file);
    }
    // a whole message is never replaced by a stray Ctrl V: only while its tools are open
    if (!text.trim() || (filled() && at !== 'tools')) return;
    e.preventDefault();
    void use(text);
  });
  for (const ev of ['dragover', 'drop'])
    page.addEventListener(ev, (e) => {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      e.preventDefault();
      if (ev !== 'drop' || busy || at !== 'home') return;
      const f = [...e.dataTransfer.files][0];
      if (f && /^(image\/|video\/|application\/pdf$)/.test(f.type)) void photo(f);
    });
  addEventListener('resize', () => page.open && paint());
  /* Android makes the page smaller for its keyboard; an iPhone lays it over the page: the page ends above it there too */
  const eye = window.visualViewport;
  function aboveKeys() {
    if (!page.open || eye.scale > 1.01) return;
    const over = innerHeight - eye.height > 80;
    const [h, top] = over ? [eye.height + 'px', eye.offsetTop + 'px'] : ['', ''];
    if (page.style.height === h && page.style.top === top) return;
    page.style.setProperty('height', h, over ? 'important' : '');
    page.style.top = top;
    fit();
  }
  for (const ev of eye ? ['resize', 'scroll'] : []) eye.addEventListener(ev, aboveKeys);
  /* a button of the edit screen never takes the cursor (and the keyboard) away from the text */
  $('suFoot').addEventListener('mousedown', (e) => at === 'edit' && e.preventDefault());
  document.addEventListener('visibilitychange', () => document.hidden && keepTyped());
  if (window.ResizeObserver) new ResizeObserver(() => page.open && fit()).observe($('suMid'));
  document.fonts?.ready?.then(() => page.open && fit());
  addEventListener('case-run-data', () => page.open && paint()); // "Poster shows an old amount" comes from there
  page.addEventListener('close', () => {
    const key = going;
    going = '';
    looked(false); // Back from "Donors get this": nothing is sent
    drop();
    stopTalk();
    clearTimeout(askT);
    askT = 0;
    fresh5 = null;
    at = 'home';
    trail = [];
    draft = undo = held = note = editing = null;
    told = busy = flash = '';
    if (shot?.url) URL.revokeObjectURL(shot.url);
    shot = null;
    dispatchEvent(new Event('case-setup'));
    if (moved) return void restart(key);
    window.CaseRun.load().catch?.(() => {});
    if (key === 'plan') setTimeout(() => window.CaseRun.open(), 60);
    return undefined;
  });
  /* Another case: every screen reads it once. Its name stands there until the app is back, never the old case. */
  const AFTER = 'givelife-after';
  let going = ''; // the page that was asked for: a button of the side bar, or 'plan'
  /* The sending plan is opened from this page: Back from it is this page again. 'asked' = tapped, 'there' = the plan is
     up. A page opened from the plan keeps it (closing that is the plan again); a jump to the main screen forgets. */
  let planFrom = '';
  addEventListener('studio-navigate', () => {
    if (Nav.path() === 'case') planFrom &&= 'there';
    else if (Nav.path() === '') planFrom = '';
  });
  addEventListener('popstate', () => {
    if (planFrom !== 'there' || Nav.path() !== '') return;
    planFrom = '';
    setTimeout(() => open(), 60);
  });
  async function restart(key) {
    const cover = make('div', 'su-cover');
    cover.setAttribute('role', 'status');
    cover.setAttribute('popover', 'manual'); // over an open page too
    document.body.append(cover);
    cover.showPopover?.();
    const word = '✓ ' + (v?.case.name || 'Saved');
    do {
      cover.textContent = up ? `${up.word} · ${up.pct}%` : word;
      await wait(40);
    } while (up || Nav.pending); // the photo is saved first, and this page's own history entry is taken off
    try {
      if (key) sessionStorage.setItem(AFTER, key);
    } catch (e) {}
    if (navigator.onLine === false)
      return void addEventListener('online', () => location.reload(), { once: true });
    location.reload();
    return undefined;
  }
  function leaveTo(key) {
    if (key === 'plan') planFrom = 'asked';
    trail = [];
    going = key;
    page.close();
  }
  /* open({fresh}) a new case · open({cases}) the list of cases · open({tools: 'group'}) the message with its tools */
  function open(how = {}) {
    if (page.open) return;
    v ??= stored(KEEP);
    const id = window.CaseRun.id?.();
    if (v && id && v.case?.id !== id) v = null; // the copy of another case is never shown
    fresh = false;
    mode = how.fresh ? 'new' : 'case';
    at = how.money ? 'money' : how.cases ? 'cases' : how.look ? 'look' : 'home';
    tab = how.look ? 'donor' : how.tools || 'group';
    trail = [];
    if (how.tools && raw(how.tools)) at = 'tools';
    page.showModal();
    if (how.money) {
      sum = v?.case.left > 0 ? String(v.case.left) : '';
      void loadLines();
    }
    paint();
    page.focus({ preventScroll: true });
    if (how.money) {
      $('suSum')?.focus();
      $('suSum')?.select();
    }
    void poster();
    void refresh().then(() => {
      if (page.open && how.tools && at === 'home' && !trail.length && raw(how.tools)) {
        at = 'tools';
        paint();
      }
    });
    setTimeout(() => window.CaseRun.checkPoster?.(), 600);
  }
  /* The first donor DM of a new case (owner, 2026-12-23): its donor message is shown once, as donors get it, if it was
     never on this page. Resolves true = send. Used by every button that starts donor DMs (donors.js, case-run.js). */
  let answer = null,
    asked = 0; // when it came up
  const look = () =>
    answer
      ? Promise.resolve(false) // it is on the screen: only its own button sends
      : page.open || !window.CaseRun.look?.()
        ? Promise.resolve(true)
        : new Promise((ok) => {
            answer = ok;
            asked = performance.now();
            open({ look: true });
          });
  function looked(yes) {
    const ok = answer;
    answer = null;
    if (yes) wasSeen();
    ok?.(yes);
  }
  function wasSeen() {
    if (v) v.look = false;
    window.CaseRun.looked?.();
    ask({ action: 'seen' }).catch(() => {});
  }

  /* what the computer's side bar says while this page is open (null = the usual words) */
  const brief = () =>
    !page.open || !ready()
      ? null
      : mode === 'new'
        ? { name: 'New case', left: null, why: 'Add the message' }
        : {
            name: v.case.name,
            left: v.case.left,
            why: oldPoster()
              ? 'Poster shows an old amount'
              : window.CaseRun.words({ ...v.checks, written: !!v.texts.group }),
          };
  /* the case box of the side bar works on this page while it is open */
  const side = (key) => {
    if (!['case', 'prepare', 'amount'].includes(key) || busy || mode === 'new')
      return mode === 'new' && key === 'amount';
    if (at === 'edit') return false;
    if (key === 'amount') return (at === 'money' || money(), true);
    while (at !== 'home' && trail.length) step();
    return true;
  };
  window.CaseSetup = { open, brief, side, look, leave: leaveWhole, isOpen: () => page.open };
  /* the app started again after another case: the page that was asked for then */
  try {
    const key = sessionStorage.getItem(AFTER);
    sessionStorage.removeItem(AFTER);
    const giki = sessionStorage.getItem('givelife-from-giki');
    sessionStorage.removeItem('givelife-from-giki');
    if (key)
      setTimeout(() => {
        if (key === 'plan') window.CaseRun.open();
        else if (key === 'prepare') open();
        else if (key === 'amount') open({ money: true });
        else document.querySelector(`.ui2-tab[data-tab="${key}"]`)?.click();
        window.ui2FromGiki = !!giki;
      }, 300);
  } catch (e) {}
  /* Asked for from a Giki page (computer): closing it is one step back to that page, not to a main screen that was
     never visited. */
  addEventListener('popstate', () =>
    setTimeout(() => {
      const at = window.history.state || {};
      if (!window.ui2FromGiki || at.sheet || at.dead || Nav.path() !== '') return;
      if (document.querySelector('dialog[open]')) return;
      window.ui2FromGiki = false;
      window.history.back();
    }, 0),
  );
  /* asked once, quietly, so the first opening is instant */
  setTimeout(() => !page.open && ask().catch(() => {}), 2500);
})();
