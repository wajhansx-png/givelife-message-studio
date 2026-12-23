/* One page to run the whole case (/new only). Everything it shows comes from /case-run, which drives the existing
   engines; every other tool (Donors, Messages, Notes, Reports, Settings) is the existing one, opened from Tools. */
(() => {
  const $ = (id) => document.getElementById(id);
  const make = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const btn = (text, cls, fn) => {
    const b = make('button', cls, text);
    b.type = 'button';
    if (fn) b.onclick = fn;
    return b;
  };
  const GEAR =
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';
  const ROWS = ['group', 'giki1', 'giki2', 'top', 'volunteers', 'important'];
  const rs = (n) => 'Rs. ' + Number(n || 0).toLocaleString('en-PK');
  const GIKI = {
    waiting: 'Waiting',
    agreed: 'Agreed',
    shared: 'Share messages sent',
    needs: 'Needs you',
    declined: 'Not agreed',
    uncertain: 'Check WhatsApp',
    cancelled: 'Cancelled',
  };
  const FIELDS = {
    // [field, label, lowest, highest, step of the − / + buttons]
    group: [['every_minutes', 'Minutes between posts', 15, 1440, 15]],
    dm: [
      ['gap_minutes', 'Minutes between DMs', 1, 10, 1],
      ['batch_size', 'DMs per batch', 1, 20, 1],
      ['rest_minutes', 'Rest between batches', 1, 120, 5],
    ],
  };

  const KEPT = 'givelife-case-run'; // the last answer, kept on this phone
  const POSTER_READ = 'givelife-poster-read'; // what each poster says ("Rs. N LEFT"), read once per picture
  let posterSays = null; // {tag, amount} of the poster that goes out now
  let posterChecked = false;
  let posterSeen = {}; // tag -> amount: posters take turns, each is read only once
  try {
    posterSeen = JSON.parse(localStorage.getItem(POSTER_READ) || '{}') || {};
  } catch (_) {}

  let data = null,
    sig = '',
    timer = 0,
    busy = false,
    inflight = null; // the request being answered: one at a time, so a slow server is never asked twice

  /* ---------------------------------------------------------------- server */
  async function post(body) {
    const r = await fetch('/case-run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Error(d.error || 'That did not work. Nothing was changed.');
    return d;
  }
  /* Next does not wait for its check mark (owner, 2026-12-22: "the next button works slow"): the page goes on at once and
     the mark is saved behind it. Until the server has answered, an older answer never takes the mark away again. */
  const marking = new Map(); // 'group' / 'donor' -> the request on its way
  const marked = (d) => {
    if (d?.checks) for (const k of marking.keys()) d.checks[k] = 'ok';
    return d;
  };
  function markChecked(name, title) {
    const ask = post({ action: 'check', name });
    marking.set(name, ask);
    marked(data);
    ask
      .then(
        (d) => {
          marking.delete(name);
          take(d);
        },
        () => {
          marking.delete(name);
          $('csError').textContent =
            `${title} was not marked as checked (connection). Open it and tap Next again.`;
          return load();
        },
      )
      .catch(() => {});
  }
  /* The newest view from the server. A slow answer is given up after 12 s with a note, and asked again. */
  function load() {
    if (inflight) return inflight.then(load); // after a change: a fresh answer, not the one already on its way
    const ask = new AbortController();
    const stop = setTimeout(() => ask.abort(), 12000);
    inflight = (async () => {
      try {
        const r = await fetch('/case-run', { signal: ask.signal });
        if (!r.ok) throw Error('down'); // the server answered with a problem (not slow)
        data = marked(await r.json());
        if (page.dataset.stale === '1') {
          page.dataset.stale = '0'; // the fresh answer: buttons work again, "Updating…" goes
          sig = '';
        }
        try {
          localStorage.setItem(KEPT, JSON.stringify(data));
        } catch (e) {}
        say('');
      } catch (e) {
        say(
          e.message === 'down'
            ? 'The case page is unavailable right now. It keeps trying by itself.'
            : data
              ? 'Could not refresh just now. It keeps trying by itself.'
              : 'Still loading. It keeps trying by itself.',
        );
      } finally {
        clearTimeout(stop);
        inflight = null;
      }
      paint();
      return data;
    })();
    return inflight;
  }
  let trail = []; // the steps passed with Next: Back goes to the one before, then to the list
  let directStep = false; // a step opened straight from the main screen (its Back goes back there)
  const take = (d) => {
    if (d && d.rows) {
      data = marked(d);
      paint();
    } else load();
  };

  /* ---------------------------------------------------------------- shell */
  const page = make('dialog', 'case-page');
  page.id = 'casePage';
  page.setAttribute('aria-label', 'Case');
  page.innerHTML =
    '<div class="cr-shell"><header class="cr-top"><button type="button" id="crWa" class="cr-wa" aria-label="WhatsApp connection"></button></header>' +
    '<main class="cr-main"><p class="cr-say" id="crSay" role="status"></p>' +
    '<div class="cr-list cr-prep-row"><div class="cr-li"><b>Prepare case</b><button type="button" id="crPrepare" class="cr-tx">Open</button></div>' +
    '</div>' +
    '<section id="crNeedsSec" aria-labelledby="crNeedsH" hidden><h2 id="crNeedsH">Needs you <small id="crNeedsN"></small></h2><div id="crNeeds" class="cr-list"></div></section>' +
    '<section aria-labelledby="crPlanH"><h2 id="crPlanH"><span class="cr-num" aria-hidden="true">2</span>Sending plan</h2><div id="crRows" class="cr-list"></div>' +
    '<p class="cr-plan-foot" id="crPlanFoot">Switch a row on and it starts sending. Edit = its message. ⚙ = its timing.</p></section>' +
    '<section id="crDone" class="cr-done" hidden></section></main>' +
    '<footer class="cr-foot"><div class="cr-bar" hidden><button type="button" id="crResume" class="cr-go">Resume all</button>' +
    '<button type="button" id="crPause" class="cr-stop">Pause all</button>' +
    '<button type="button" id="crFinish" class="cr-end">Finish case</button></div>' +
    '<nav class="cr-nav" aria-label="Case menu"><button type="button" id="crTools" class="cr-link">Tools</button>' +
    '<button type="button" id="crSettings" class="cr-link">Settings</button>' +
    '<button type="button" id="crBack" class="cr-link">Close</button></nav></footer></div>';
  document.body.append(page);
  const sheet = make('dialog', 'case-sheet');
  sheet.id = 'caseSheet';
  sheet.innerHTML =
    '<header><span class="cr-grab" aria-hidden="true"></span><h2 id="csTitle"></h2></header><div id="csBody"></div><p id="csError" class="cr-error" role="alert"></p><footer id="csFoot"></footer><button type="button" id="csHome" class="cr-home" aria-label="Main screen"></button>';
  document.body.append(sheet);
  const say = (t) => {
    const n = $('crSay');
    if (n) n.textContent = t || '';
  };
  /* Before the first answer the page already looks like itself (the rows by name, no buttons): never blank. */
  const TITLES = [
    'GiveLife Group',
    'GIKI 1',
    'GIKI 2',
    'Top Donors',
    'Volunteers',
    'Important Donors',
  ];
  $('crWa').replaceChildren(make('span', 'cr-state', 'Loading…'));
  $('crRows').replaceChildren(
    ...TITLES.map((t) => {
      const li = make('article', 'cr-li cr-row-wait');
      li.append(make('b', '', t), make('span', 'cr-cnt', '…'));
      return li;
    }),
  );

  /* ---------------------------------------------------------------- the sheet (one reusable pop-up) */
  function openSheet(title, body, buttons = [], full = false) {
    sheet.classList.toggle('cr-full', full); // Prepare case: the whole screen, nothing scrolls
    $('csTitle').textContent = title;
    $('csBody').replaceChildren(body);
    $('csError').textContent = '';
    const foot = $('csFoot');
    foot.replaceChildren();
    foot.classList.remove('cr-foot3'); // a message step's three-button row is set again by that step
    sheet.classList.remove('cr-typing', 'cr-mstep');
    /* every sheet closes from the bottom, in thumb reach: add Close when nothing else dismisses it */
    if (!buttons.some((b) => !b[2] || b[0] === 'Main screen'))
      buttons = [...buttons, ['Close', 'cr-soft', null]];
    for (const [label, cls, run, keep] of buttons) {
      const b = btn(label, cls);
      b.onclick = async () => {
        if (b.disabled) return;
        for (const x of foot.children) x.disabled = true;
        $('csError').textContent = '';
        try {
          const out = run ? await run() : null;
          if (!keep) sheet.close();
          if (out !== undefined) take(out);
        } catch (e) {
          $('csError').textContent = e.message;
          for (const x of foot.children) x.disabled = false;
        }
      };
      foot.append(b);
    }
    if (!sheet.open) sheet.showModal();
    page.classList.toggle('cr-side', !full); // computer: the page moves left beside the side panel
  }
  /* the keyboard: the editor fits the part of the screen the keyboard leaves (iPhone does not shrink the page) */
  if (window.visualViewport)
    visualViewport.addEventListener('resize', () =>
      sheet.style.setProperty('--vvh', Math.round(visualViewport.height) + 'px'),
    );
  sheet.addEventListener('close', () => {
    sheet.classList.remove('cr-typing', 'cr-mstep');
    page.classList.remove('cr-side');
    sheet.classList.remove('cr-full');
  });
  /* A step never closes by accident (owner: "if I click on the sides, or press a key, the screen backs out, it should
     never happen"): no click on the dark side area closes it, and Esc (the dialog's native cancel) is ignored. Only the
     buttons on the screen (Back, Close, Done, Finish) leave it. */
  sheet.addEventListener('cancel', (e) => e.preventDefault());
  /* The phone's Back gesture is a real Back: it does what the screen's own ‹ Back (or Close / Cancel) does, so a
     changed text is saved first. */
  sheet.onBack = () => {
    const foot = [...$('csFoot').querySelectorAll('button:not(:disabled)')];
    const b =
      foot.find((x) => x.classList.contains('cr-back')) ||
      foot.find((x) => /^(Close|Cancel|Done)$/.test(x.textContent.trim()));
    b?.click();
  };

  /* ---------------------------------------------------------------- painting */
  /* the top line says what is happening, in words */
  function stateText() {
    const n = (data.needs || []).length;
    if (!data.whatsapp || data.status === 'idle') return '';
    if (data.status === 'paused') return 'Paused';
    if (data.status === 'finished') return 'Case finished';
    if (data.night) return 'Resumes at ' + data.opens_at;
    if (n) return n === 1 ? '1 thing needs you' : `${n} things need you`;
    if (!data.rows.some((r) => ['running', 'queued', 'night'].includes(r.state)))
      return 'Everything sent';
    const next = data.rows
      .map((r) => r.next_at)
      .filter(Boolean)
      .sort((a, b) => a - b)[0];
    if (!next) return 'All fine';
    if (next * 1000 <= Date.now()) return 'All fine · sending now';
    const at = new Date(next * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return 'All fine · next ' + at;
  }
  /* under "Prepare case": what is still missing, in words ('' = ready) */
  /* the same order as the blue button of Case setup: message, poster, then one look at the messages */
  function prepText(c) {
    if (c.case !== 'ok') return 'Set the amount left';
    if (c.written === false) return 'Add the message';
    if (c.poster !== 'ok') return 'Add the poster';
    return c.group === 'ok' && c.donor === 'ok' ? '' : 'Check the messages';
  }
  function paint() {
    if (!data) return;
    const s = JSON.stringify(data);
    if (s === sig) return;
    sig = s;
    dispatchEvent(new Event('case-run-data')); // the main screen's case line follows
    if (!posterChecked) {
      posterChecked = true; // the main screen's case line also says when the poster shows an old amount
      setTimeout(
        () =>
          readPoster()
            .then((fresh) => fresh && posterWrong() && dispatchEvent(new Event('case-run-data')))
            .catch(() => {}),
        5000,
      );
    }
    const wa = $('crWa');
    wa.replaceChildren(
      make('span', 'cr-dot'),
      make('span', '', data.whatsapp ? 'WhatsApp' : 'WhatsApp off'),
    );
    const words = page.dataset.stale === '1' ? 'Updating…' : stateText();
    if (words) wa.append(make('span', 'cr-state', '· ' + words));
    wa.dataset.ok = data.whatsapp ? '1' : '0';
    const checks = data.checks || {};
    const ready = Object.values(checks).every((v) => v === 'ok');
    const why = prepText({ ...checks, written: data.written });
    const li = $('crPrepare').closest('.cr-li');
    const num = make('span', 'cr-num', ready ? '✓' : '1');
    num.setAttribute('aria-hidden', 'true');
    num.dataset.s = ready ? 'ok' : 'todo';
    li.querySelector('b').replaceChildren(num, 'Prepare case');
    li.querySelector('b').append(
      why
        ? make('small', 'cr-prep-why', why)
        : make('small', 'cr-prep-sub', 'Ready. Now switch rows on below.'),
    );
    /* step 2 says plainly what to do, and waits for step 1 */
    $('crPlanFoot').textContent = !data.whatsapp
      ? 'Connect WhatsApp first. Then switch a row on and it starts sending.'
      : ready
        ? 'Switch a row on and it starts sending. Edit = its message. ⚙ = its timing.'
        : 'First finish step 1. Then switch a row on and it starts sending.';
    $('crPrepare').replaceChildren(make('span', 'cr-open', 'Open'));
    li.dataset.todo = ready ? '0' : '1';
    $('crPrepare').setAttribute('aria-label', why ? 'Prepare case: ' + why : 'Prepare case');
    paintNeeds();
    paintRows();
    const run = data.status === 'running',
      paused = data.status === 'paused',
      idle = data.status === 'idle',
      fin = data.status === 'finished';
    $('crResume').hidden = !paused;
    $('crPause').hidden = !run;
    $('crFinish').hidden = !(run || paused);
    $('crPause').disabled = !run;
    $('crFinish').disabled = !(run || paused);
    document.querySelector('#casePage .cr-bar').hidden = fin || idle; // nothing to press before a row is switched on
    const done = $('crDone');
    done.hidden = !fin;
    $('crPlanH').parentElement.hidden = fin;
    if (!done.hidden) paintDone(done);
  }
  function needRow(it) {
    const row = make('article', 'cr-li cr-need');
    row.dataset.type = it.type;
    const text = make('div', 'cr-need-text');
    text.append(make('b', '', it.title));
    if (it.text) text.append(make('small', '', '“' + it.text + '”'));
    row.append(text, ...needButtons(it));
    return row;
  }
  function paintNeeds() {
    const box = $('crNeeds'),
      head = $('crNeedsH'),
      items = data.needs || [];
    head.querySelector('.cr-more-needs')?.remove();
    $('crNeedsN').textContent = items.length ? String(items.length) : '';
    box.replaceChildren();
    $('crNeedsSec').hidden = !items.length;
    if (!items.length) return;
    box.append(needRow(items[0]));
    if (items.length > 1)
      head.append(
        btn(`See all ${items.length}`, 'cr-more-needs', () => {
          const list = make('div', 'cr-sum');
          for (const it of data.needs) list.append(needRow(it));
          openSheet('Needs you', list, [['Close', 'cr-soft', null]]);
        }),
      );
  }
  function needButtons(it) {
    const one = (label, fn) => btn(label, 'cr-tx', fn);
    switch (it.type) {
      case 'payment':
        return [one('Check payment', () => paySheet(it))];
      case 'giki_reply':
        return [one('Read and decide', () => replySheet(it, true))];
      case 'question':
        return [one('Reply', () => replySheet(it, false))];
      case 'thank':
        return [one('Review thanks', () => thankSheet(it))];
      case 'whatsapp':
        return [
          one('Reconnect', async () => {
            try {
              await post({ action: 'need', id: it.id, op: 'reconnect' });
            } catch (e) {
              say(e.message);
            }
            document.getElementById('whatsappConnection')?.click();
          }),
        ];
      case 'uncertain':
        return it.id.startsWith('giki-')
          ? [one('Checked', () => quick(it, 'giki_checked'))]
          : [
              one('Check before retrying', () =>
                openSheet(
                  'Check before retrying',
                  make(
                    'p',
                    '',
                    'Open WhatsApp and look. Then say what you found. Nothing is retried by itself.',
                  ),
                  [
                    [
                      'It was sent',
                      'cr-go',
                      () => post({ action: 'need', id: it.id, op: 'mark_sent' }),
                    ],
                    [
                      'It was not sent',
                      'cr-soft',
                      () => post({ action: 'need', id: it.id, op: 'mark_not_sent' }),
                    ],
                  ],
                ),
              ),
            ];
      case 'goal':
        /* every row stops by itself after 15 minutes; Keep open stops that */
        return it.actions.includes('keep_open')
          ? [one('Finish now', finishSheet), one('Keep open', () => quick(it, 'keep_open'))]
          : [one('Finish case', finishSheet)];
      case 'stopped':
        return [
          one('Start again', () => quick(it, 'restart')),
          one('OK', () => quick(it, 'dismiss')),
        ];
      case 'changed':
        return [
          one('Read it', () => window.CaseSetup.open()),
          one("It's fine", () => quick(it, 'review')),
        ];
      case 'all_done':
        return [one('Finish case', finishSheet), one('OK', () => quick(it, 'dismiss'))];
      default:
        return [one('Review', () => quick(it, 'review'))];
    }
  }
  async function quick(it, op) {
    try {
      take(await post({ action: 'need', id: it.id, op }));
    } catch (e) {
      say(e.message);
    }
  }
  /* one switch per row: ON = this row sends. Nothing else on the page decides that. */
  const rowBusy = new Set();
  let asking = ''; // the row whose "Start …?" question is open keeps its switch on
  const repaint = () => {
    sig = '';
    paint();
  };
  function paintRows() {
    const box = $('crRows');
    box.replaceChildren();
    const live = data.status === 'running' || data.status === 'paused';
    const noPeople = !((data.plan_ids && data.plan_ids.important) || []).length;
    for (const r of data.rows) {
      const li = make('article', 'cr-li cr-row');
      li.dataset.key = r.key;
      /* r.live: already ON outside this case run (the main page's Auto, or a batch from the Donors page). */
      /* "night": outside the sending hours the row waits and starts again by itself, so it stays ON */
      const on =
        (live && ['running', 'queued', 'night'].includes(r.state)) || asking === r.key || !!r.live;
      li.dataset.state = live ? r.state : 'idle';
      const name = make('button', 'cr-name', '');
      name.append(make('b', '', r.title));
      if (r.live)
        name.append(
          make(
            'small',
            'cr-live-line',
            r.key === 'group'
              ? 'On now · from the main page'
              : 'Sending now · from the Donors page',
          ),
        );
      if (r.note) name.append(make('small', 'cr-warn-line', r.note));
      name.onclick = () => rowSheet(r.key);
      name.setAttribute('aria-label', `${r.title}: messages and settings`);
      li.append(name);
      const acts = make('div', 'cr-acts');
      const total = (r.sent || 0) + (r.left == null ? 0 : r.left);
      if (live && r.state === 'off') acts.append(make('span', 'cr-cnt', 'Off'));
      else if (live && r.key === 'group') acts.append(make('span', 'cr-cnt', String(r.sent || 0)));
      else if (live) acts.append(make('span', 'cr-cnt', `${r.sent || 0}/${total}`));
      if (!live) {
        // before the case runs: the message word and the timing icon, then the switch
        const choose = r.key === 'important' && noPeople;
        const edit = btn('', 'cr-tx', () =>
          choose ? rowSheet(r.key, 'people') : editSheet(r.key),
        );
        const add = !choose && !r.has_msg;
        edit.append(choose ? 'Choose' : add ? 'Add' : 'Edit');
        if (!choose) edit.append(make('span', 'cr-w', ' message')); // " message" hides on tiny phones
        edit.setAttribute(
          'aria-label',
          choose ? `Choose people: ${r.title}` : `${add ? 'Add' : 'Edit'} message: ${r.title}`,
        );
        if (add) edit.dataset.add = '1';
        acts.append(edit);
      }
      if (data.status !== 'running') {
        // timing is locked while sending, so the icon only shows when it can be changed
        const gear = btn('', 'cr-gear', () => rowSheet(r.key, 'timing'));
        gear.innerHTML = GEAR;
        gear.setAttribute('aria-label', `Edit timing: ${r.title}`);
        acts.append(gear);
      }
      if (r.state === 'done' && live) {
        acts.append(make('span', 'cr-cnt', 'Done'));
      } else {
        const sw = btn('', 'cr-sw', null);
        sw.setAttribute('role', 'switch');
        sw.setAttribute('aria-checked', on ? 'true' : 'false');
        sw.setAttribute('aria-label', `Send: ${r.title}`);
        if (!on && !data.whatsapp) sw.setAttribute('aria-disabled', 'true'); // WhatsApp off: it waits
        sw.onclick = () =>
          !on && !data.whatsapp
            ? say('Connect WhatsApp first. Nothing can send while it is off.')
            : toggleRow(r, !on);
        acts.append(sw);
      }
      li.append(acts);
      box.append(li);
    }
  }
  /* A switch never trusts itself: it asks the server and then repaints from the server's answer, so a refused or
     failed tap always snaps back to what is really happening. Each row has its own busy flag. */
  async function toggleRow(r, want) {
    if (rowBusy.has(r.key)) return;
    rowBusy.add(r.key);
    const sw = document.querySelector(`.cr-row[data-key="${r.key}"] .cr-sw`);
    if (sw) sw.setAttribute('aria-checked', want ? 'true' : 'false'); // answer the tap at once
    try {
      const live = data.status === 'running' || data.status === 'paused';
      if (!want && r.live) {
        // It is on outside this case run: the same switch the main page / Donors page use, so this overwrites it.
        take(await post({ action: 'live_off', key: r.key }));
        return;
      }
      if (!want && !live) return repaint();
      if (!live || r.state === 'off') asking = r.key;
      if (!live) {
        // only this row is switched on for the start: nothing sends until "Start sending" is tapped
        const only = {};
        for (const k of ROWS) only[k] = { enabled: k === r.key };
        take(await post({ action: 'plan', plan: only }));
        await startRowSheet(r, false);
      } else if (r.state === 'off') {
        if (want) await startRowSheet(r, true);
        else repaint();
      } else {
        take(await post({ action: 'row', key: r.key, op: want ? 'start' : 'pause' }));
      }
    } catch (e) {
      asking = '';
      await load().catch(() => {}); // heal first: the page shows what is really happening
      repaint();
      say(e.message);
      if (r.key === 'important' && /Important donors/i.test(e.message)) rowSheet(r.key, 'people');
    } finally {
      rowBusy.delete(r.key);
    }
  }
  function rowSummary(s, key) {
    const box = make('div', 'cr-sum');
    for (const t of s.blockers) box.append(make('p', 'cr-block', t));
    for (const t of s.warnings) box.append(make('p', 'cr-warn', t));
    const r = s.rows[key],
      p = r.plan || {};
    const line = (a, b) => {
      const row = make('div', 'cr-sum-row');
      row.append(make('b', '', a), make('span', '', b));
      box.append(row);
    };
    const message =
      s.messages[key === 'group' ? 'group' : key === 'volunteers' ? 'volunteers' : 'dm'] || '';
    box.append(
      make(
        'p',
        'cr-sub',
        `Mode: ${r.title} → ${r.count ?? 1} ${key === 'group' ? 'group' : 'people'} → ${message.slice(0, 40)}`,
      ),
    );
    if (key === 'group') line('Posts every', `${p.every_minutes} min`);
    else {
      line(key === 'volunteers' ? 'People waiting' : 'Donors waiting', String(r.count));
      line('One message every', `${p.gap_minutes} min`);
      line('Then rest after each', `${p.batch_size} DMs`);
    }
    return box;
  }
  /* Top Donors and Important Donors can also send the case PDF and video after each poster + caption. They are the
     files saved for the groups (Poster dialog); ticked here, they go with this start. */
  const EXTRA_ROWS = ['top', 'important'];
  async function extrasPicker(plan) {
    let have = {};
    try {
      have = await (await fetch('/group-extras')).json();
    } catch (e) {}
    const box = make('div', 'cr-extras');
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', 'Also send after each poster and caption');
    box.append(make('b', 'cr-extras-label', 'Also send:'));
    const state = { pdf: false, video: false };
    for (const [kind, label] of [
      ['pdf', 'PDF'],
      ['video', 'Video'],
    ]) {
      const saved = !!(have[kind] && have[kind].has);
      const lab = make('label', 'cr-xi');
      lab.dataset.kind = kind;
      lab.dataset.off = saved ? '0' : '1';
      const cb = make('input');
      cb.type = 'checkbox';
      cb.id = 'crX-' + kind;
      cb.disabled = !saved;
      cb.checked = state[kind] = saved && !!plan[kind];
      cb.onchange = () => (state[kind] = cb.checked);
      lab.append(cb, make('span', '', label));
      box.append(lab);
    }
    if (!(have.pdf && have.pdf.has) || !(have.video && have.video.has))
      box.append(
        make(
          'small',
          'cr-extras-note',
          'A greyed one is not added yet: add it in Poster → Sent after the poster in groups.',
        ),
      );
    return { el: box, get: () => ({ ...state }) };
  }
  /* "Start Top Donors?" (before the case runs) or the same question for a row that was not approved yet. */
  async function startRowSheet(r, add) {
    // donors: the message of a new case is shown once first
    if (r.key !== 'group' && r.key !== 'volunteers' && !(await window.CaseSetup.look())) {
      asking = ''; // Back: the switch snaps back
      return void repaint();
    }
    const s = await post(add ? { action: 'summary', key: r.key } : { action: 'summary' });
    const pick = EXTRA_ROWS.includes(r.key) ? await extrasPicker(s.rows[r.key].plan || {}) : null;
    const extras = () => (pick ? { extras: { [r.key]: pick.get() } } : {});
    const buttons = [['Cancel', 'cr-soft', null]];
    if (!s.blockers.length)
      buttons.push([
        'Start sending',
        'cr-go',
        async () => {
          try {
            return await post(
              add
                ? { action: 'add_row', key: r.key, token: s.token, ...extras() }
                : { action: 'start', token: s.token, ...extras() },
            );
          } catch (e) {
            // the plan moved under us: show the fresh summary and let the owner decide again
            if (/changed since/i.test(e.message)) {
              await startRowSheet(r, add);
              throw Error(
                'The plan changed, so this was reloaded. Check it and tap Start sending again.',
              );
            }
            throw e;
          }
        },
      ]);
    sheet.addEventListener(
      'close',
      () => {
        asking = '';
        repaint();
      },
      { once: true },
    ); // Cancel or swipe away: the switch snaps back
    const body = rowSummary(s, r.key);
    if (pick) body.append(pick.el);
    openSheet(`Start ${r.title}?`, body, buttons);
  }
  async function resumeAll() {
    try {
      take(await post({ action: 'resume' }));
    } catch (e) {
      await load().catch(() => {});
      repaint();
      say(e.message);
    }
  }
  function paintDone(box) {
    box.replaceChildren(make('h2', '', 'Case finished'));
    const next = make('div', 'cr-row-actions');
    next.append(
      btn('Thank donors', 'cr-run', () => window.DonorThanks?.open?.()),
      btn('Start a new case', 'cr-more', () => window.CaseSetup.open({ fresh: true })),
    );
    box.append(next);
    box.append(
      make(
        'p',
        'cr-sub',
        'Sending is stopped and the history is kept. Nothing below is sent until you send it yourself.',
      ),
    );
    for (const [k, label] of [
      ['update', 'Final update (for approval)'],
      ['thanks', 'Thank-you (for approval)'],
    ]) {
      const text = (data.drafts || {})[k];
      if (!text) continue;
      const area = make('textarea', 'cr-draft');
      area.value = text;
      area.readOnly = true;
      area.setAttribute('aria-label', label);
      const copy = btn('Copy', 'cr-soft', async () => {
        try {
          await navigator.clipboard.writeText(text);
          copy.textContent = 'Copied';
        } catch (e) {}
      });
      box.append(make('b', '', label), area, copy);
    }
  }

  /* ---------------------------------------------------------------- actions */
  async function pauseAll() {
    try {
      take(await post({ action: 'pause' }));
    } catch (e) {
      say(e.message);
    }
  }
  async function finishSheet() {
    try {
      const ask = await post({ action: 'finish' });
      const body = make('div', 'cr-sum');
      body.append(
        make('p', '', `Confirmed so far: ${rs(ask.confirmed)}. ${rs(ask.left)} left.`),
        make(
          'p',
          'cr-sub',
          'This stops all future sends and group reminders, cancels sharing requests that were not sent, keeps the whole history, and prepares the final update and thank-you for your approval.',
        ),
      );
      openSheet('Finish case', body, [
        ['Finish case', 'cr-end', () => post({ action: 'finish', confirm: true })],
        ['Keep running', 'cr-soft', null],
      ]);
    } catch (e) {
      say(e.message);
    }
  }
  function field(label, input) {
    const l = make('label', 'cr-field');
    l.append(make('span', '', label), input);
    return l;
  }
  function paySheet(it) {
    const body = make('div', 'cr-sum');
    const amount = make('input');
    amount.type = 'number';
    amount.min = '1';
    amount.inputMode = 'numeric';
    amount.placeholder = 'Amount you received';
    body.append(
      make('p', '', `${it.name || 'They'} wrote:`),
      make('p', 'cr-quote', it.text || ''),
      make(
        'p',
        'cr-sub',
        'This is only a claim. Check your account, then enter what you really received.',
      ),
      field('Amount received (Rs.)', amount),
    );
    openSheet('Check payment', body, [
      [
        'Confirm payment',
        'cr-go',
        () =>
          post({ action: 'need', id: it.id, op: 'check_payment', amount: Number(amount.value) }),
      ],
      ['Not paid', 'cr-soft', () => post({ action: 'need', id: it.id, op: 'not_paid' })],
    ]);
  }
  function replySheet(it, giki) {
    const body = make('div', 'cr-sum');
    const text = make('textarea');
    text.rows = 3;
    text.placeholder = 'Your reply';
    body.append(
      make('p', '', `${it.name || 'They'} wrote:`),
      make('p', 'cr-quote', it.text || ''),
      field('Your reply (optional)', text),
    );
    const b = [];
    if (giki) {
      b.push(['Agreed', 'cr-go', () => post({ action: 'need', id: it.id, op: 'agreed' })]);
      b.push([
        'Not agreed',
        'cr-soft',
        () => post({ action: 'need', id: it.id, op: 'not_agreed' }),
      ]);
    } else b.push(['Dismiss', 'cr-soft', () => post({ action: 'need', id: it.id, op: 'dismiss' })]);
    b.unshift([
      'Send reply',
      'cr-act',
      () => {
        if (!text.value.trim()) throw Error('Write the reply first.');
        return post({ action: 'need', id: it.id, op: 'reply', text: text.value });
      },
    ]);
    openSheet(giki ? 'Read and decide' : 'Reply', body, b);
  }
  function thankSheet(it) {
    const text = make('textarea');
    text.rows = 8;
    text.value = it.text || '';
    openSheet('Thank you', field('Edit if you like, then send', text), [
      [
        'Send thanks',
        'cr-go',
        () => post({ action: 'need', id: it.id, op: 'send_thanks', text: text.value }),
      ],
      ['Not now', 'cr-soft', () => post({ action: 'need', id: it.id, op: 'dismiss' })],
    ]);
  }

  /* Row details: timing, who, what, and (Important) who to include. Saving never starts sending. */
  /* One place to write each message: the same saved messages the rest of the app sends. */
  const EDITORS = {
    group: {
      title: 'GiveLife Group message',
      load: async () => (await call('/focus-bank?kind=group')).source || '',
      save: async (text) => {
        await call('/focus-bank', { kind: 'group', text });
        await call('/focus-bank', { kind: 'group', action: 'generate' }).catch(() => {});
      },
    },
    dm: {
      title: 'Donor message',
      load: async () => {
        const d = await call('/donor-messages');
        return d.base || d.origin || ((d.items || [])[0] || {}).text || '';
      },
      save: async (text) => {
        await call('/donor-messages', { action: 'base', text });
        await call('/donor-messages', { action: 'regenerate' }).catch(() => {});
      },
    },
    question: {
      title: 'Share question',
      load: async () => (await call('/donor-messages')).follow_up || '',
      save: (text) => call('/donor-messages', { action: 'follow_up', text }),
    },
    volunteers: {
      title: 'Volunteers message',
      load: async () => (await call('/volunteers')).message || '',
      save: (text) => call('/volunteers', { action: 'message', text }),
    },
  };
  async function editSheet(key, part) {
    const kind = part || (key === 'group' ? 'group' : key === 'volunteers' ? 'volunteers' : 'dm');
    const ed = EDITORS[kind];
    const text = make('textarea', 'cr-text');
    text.rows = 10;
    text.placeholder = 'Loading…';
    text.disabled = true;
    text.setAttribute('aria-label', ed.title);
    openSheet(ed.title, text, [
      [
        'Save',
        'cr-go',
        async () => {
          if (text.disabled) throw Error('Still loading. Try again in a moment.');
          await ed.save(text.value);
          await load();
        },
      ],
      ['Close', 'cr-soft', null],
    ]);
    try {
      text.value = await ed.load();
      text.disabled = false;
      text.placeholder = kind === 'volunteers' ? 'What should volunteers share?' : '';
      text.focus({ preventScroll: true });
    } catch (e) {
      $('csError').textContent = e.message;
    }
  }
  async function rowSheet(key, tab = 'message') {
    const r = data.rows.find((x) => x.key === key);
    openSheet(r.title, make('p', 'cr-sub', 'Loading…'), [['Close', 'cr-soft', null]]); // answer the tap at once
    let s = null;
    try {
      s = await post({ action: 'summary' });
    } catch (e) {}
    const body = make('div', 'cr-sum');
    const panes = {
      message: make('div', 'cr-pane'),
      timing: make('div', 'cr-pane'),
      people: make('div', 'cr-pane'),
    };
    const seg = make('div', 'cr-seg');
    const count = s && s.rows[key] && s.rows[key].count != null ? s.rows[key].count : r.left || 0;
    const show = (name) => {
      for (const [k, el] of Object.entries(panes)) el.hidden = k !== name;
      const lit = name === 'people' ? 'timing' : name; // People is opened from Settings
      for (const b of seg.children) b.dataset.on = b.dataset.k === lit ? '1' : '0';
      const save = $('csFoot').firstElementChild;
      if (save && sheet.open) save.hidden = name === 'message'; // Save is for settings and people only
    };
    for (const [k, label] of [
      ['message', 'Message'],
      ['timing', 'Settings'],
    ]) {
      const b = btn(label, 'cr-seg-b', () => show(k));
      b.dataset.k = k;
      seg.append(b);
    }
    body.append(seg, panes.message, panes.timing, panes.people);
    /* Message */
    const kind = key === 'group' ? 'group' : key === 'volunteers' ? 'volunteers' : 'dm';
    const mtext = s ? (kind === 'dm' ? s.messages.dm : s.messages[kind]) : '';
    const block = (label, text, editLabel, fn) => {
      const w = make('div', 'cr-block');
      w.append(make('b', '', label));
      if (text) w.append(make('p', 'cr-quote', text));
      else w.append(make('p', 'cr-sub', 'Nothing written yet.'));
      w.append(btn(editLabel, text ? 'cr-more' : 'cr-act', fn));
      return w;
    };
    panes.message.append(
      block(
        kind === 'volunteers'
          ? 'Volunteers message'
          : kind === 'group'
            ? 'Group message'
            : 'Donor message',
        mtext,
        mtext ? 'Edit message' : 'Add message',
        () => editSheet(key),
      ),
    );
    if (key === 'volunteers' && !mtext)
      panes.message.append(
        btn('Use the case message', 'cr-more', async () => {
          try {
            const g = (await call('/focus-bank?kind=group')).source || '';
            await call('/volunteers', { action: 'message', text: g });
            await load();
            sheet.close();
          } catch (e) {
            $('csError').textContent = e.message;
          }
        }),
      );
    if (key === 'giki1' || key === 'giki2')
      panes.message.append(
        block('Share question', s ? s.messages.question : '', 'Edit question', () =>
          editSheet(key, 'question'),
        ),
      );
    /* Timing */
    /* Settings: plain rows and − / + buttons so nothing needs typing. Whether a row sends is the switch on the page. */
    const inputs = {};
    for (const [name, label, lo, hi, step] of FIELDS[key === 'group' ? 'group' : 'dm']) {
      const i = make('input', 'cr-num');
      i.type = 'number';
      i.min = lo;
      i.max = hi;
      i.inputMode = 'numeric';
      i.value = r.plan[name];
      i.setAttribute('aria-label', `${label} (${lo}–${hi})`);
      i.dataset.label = label;
      /* a typed number out of range is marked at once, and Save says the range */
      i.oninput = () => {
        const v = Number(i.value);
        i.toggleAttribute('aria-invalid', !(Number.isInteger(v) && v >= lo && v <= hi));
      };
      inputs[name] = i;
      const bump = (dir) => {
        const v = Number(i.value);
        i.value = Math.min(hi, Math.max(lo, (Number.isFinite(v) ? v : lo) + dir * step));
      };
      const less = btn('−', 'cr-step', () => bump(-1));
      less.setAttribute('aria-label', `Less: ${label}`);
      const more = btn('+', 'cr-step', () => bump(1));
      more.setAttribute('aria-label', `More: ${label}`);
      const stepper = make('div', 'cr-stepper');
      stepper.append(less, i, more);
      const line = make('div', 'cr-set-row');
      line.append(make('span', '', label), stepper);
      panes.timing.append(line);
    }
    if (key !== 'group') {
      const people = btn('', 'cr-set-row cr-set-link', () => show('people'));
      people.append(make('span', '', 'People'), make('span', 'cr-set-val', String(count)));
      panes.timing.append(people);
    }
    /* People */
    let picked = null;
    if (key === 'important') picked = await importantPicker(panes.people, s);
    if (s && s.names && s.names[key] && s.names[key].length)
      panes.people.append(make('p', 'cr-names', s.names[key].join(', ')));
    if (r.giki && r.giki.people && r.giki.people.length)
      panes.people.append(
        make('b', '', 'Sharing'),
        make(
          'p',
          'cr-names',
          r.giki.people.map((p) => `${p.name}: ${GIKI[p.step] || p.step}`).join(' · '),
        ),
      );
    if (!panes.people.children.length) panes.people.append(make('p', 'cr-sub', 'No one yet.'));
    panes.people.prepend(btn('Back to settings', 'cr-tx cr-back', () => show('timing')));
    const locked = data.status === 'running';
    if (locked)
      body.append(make('p', 'cr-warn', 'The plan is running. Pause all to change timing.'));
    show(tab === 'people' && key === 'group' ? 'message' : tab);
    openSheet(r.title, body, [
      [
        'Save',
        'cr-go',
        () => {
          if (locked) throw Error('Pause all first, then change the plan.');
          const row = {};
          for (const [n, i] of Object.entries(inputs)) {
            const v = Number(i.value);
            if (!(i.value.trim() && Number.isInteger(v) && v >= +i.min && v <= +i.max))
              throw Error(`${i.dataset.label}: type ${i.min} to ${i.max}.`);
            row[n] = v;
          }
          if (picked) row.ids = picked();
          return post({ action: 'plan', plan: { [key]: row } });
        },
      ],
      ['Close', 'cr-soft', null],
    ]);
    show(tab === 'people' && key === 'group' ? 'message' : tab);
  }
  async function importantPicker(body, s) {
    let items = [];
    try {
      const d = await (await fetch('/donors?tab=important')).json();
      items = (d.items || []).filter((x) => !x.dm_sent);
    } catch (e) {}
    const chosen = new Set(((data.plan_ids && data.plan_ids.important) || []).concat([]));
    const box = make('div', 'cr-pick');
    const count = make('b', '', '');
    const upd = () => (count.textContent = `Important donors to include: ${chosen.size}`);
    for (const d of items.slice(0, 300)) {
      const l = make('label', 'cr-check');
      const c = make('input');
      c.type = 'checkbox';
      c.checked = chosen.has(d.id);
      c.onchange = () => (c.checked ? chosen.add(d.id) : chosen.delete(d.id), upd());
      l.append(c, make('span', '', d.name));
      box.append(l);
    }
    const all = btn('Select everyone shown', 'cr-soft', () => {
      for (const d of items.slice(0, 300)) chosen.add(d.id);
      for (const c of box.querySelectorAll('input')) c.checked = true;
      upd();
    });
    upd();
    body.append(
      count,
      items.length ? all : make('p', 'cr-sub', 'No Important donors are waiting.'),
      box,
    );
    return () => [...chosen];
  }

  /* ---------------------------------------------------------------- prepare case: everything in one panel */
  /* The last answer for each message step, kept on this phone for the open case: a step shows its message at once, and
     the fresh answer (always asked too) replaces it. Any change to a message throws its kept copy away. */
  const KEEP = 'givelife-step-messages';
  const STEP_URL = {
    group: '/focus-bank?kind=group',
    donor: '/donor-messages',
    volunteers: '/volunteers',
  };
  let keep = { id: null, u: {} },
    keepRev = 0; // counts changes: an answer asked before a change is not kept
  try {
    const k = JSON.parse(localStorage.getItem(KEEP) || 'null');
    if (k?.u) keep = k;
  } catch {}
  const storeKeep = () => {
    try {
      localStorage.setItem(KEEP, JSON.stringify(keep));
    } catch {}
  };
  const peek = (key) => {
    const kept = keep.id && keep.id === data?.case?.id ? keep.u[STEP_URL[key]] : null;
    if (kept || key !== 'group') return kept;
    const t = document.getElementById('group')?.value || ''; // the main screen has the group message already
    return t.trim() ? { source: t, items: [] } : null;
  };
  const forget = (key) => {
    keepRev++;
    delete keep.u[STEP_URL[key]];
    storeKeep();
  };
  addEventListener('message-base-saved', (e) =>
    forget(e.detail?.kind === 'group' ? 'group' : 'donor'),
  );
  /* all the messages, asked for before their step is opened */
  let warmAt = 0,
    warmId = null;
  function warm() {
    const id = data?.case?.id;
    if (!id || (warmId === id && Date.now() - warmAt < 15000)) return;
    warmAt = Date.now();
    warmId = id;
    for (const u of Object.values(STEP_URL)) call(u).catch(() => {});
  }
  async function call(url, body) {
    const key = Object.keys(STEP_URL).find((k) => STEP_URL[k].split('?')[0] === url.split('?')[0]);
    if (key && body) forget(key);
    const rev = keepRev,
      id = data?.case?.id;
    const r = await fetch(
      url,
      body
        ? {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          }
        : {},
    );
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d.error) throw Error(d.error || 'That did not work. Nothing was changed.');
    if (key && !body && id && url === STEP_URL[key] && rev === keepRev && id === data?.case?.id) {
      if (keep.id !== id) keep = { id, u: {} };
      // only what a step shows (the volunteers' answer also holds the whole list of people)
      keep.u[url] =
        key === 'group'
          ? { source: d.source, items: d.items }
          : key === 'donor'
            ? { base: d.base, origin: d.origin, items: d.items, follow_up: d.follow_up }
            : { message: d.message };
      storeKeep();
    }
    return d;
  }
  /* line icons for Prepare case (the same stroke as the poster dialog) */
  const PI = {
    send: '<path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4z"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    back: '<path d="m15 18-6-6 6-6"/>',
    home: '<path d="M4 11 12 4l8 7"/><path d="M6 10v9h12v-9"/>',
    next: '<path d="m9 18 6-6-6-6"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
    redo: '<path d="M21 12a9 9 0 1 1-2.6-6.4L21 8"/><path d="M21 3v5h-5"/>',
    spark:
      '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 16l.7 1.8L21.5 18.5l-1.8.7L19 21l-.7-1.8-1.8-.7 1.8-.7z"/>',
    mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M12 17v5"/>',
    paste: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M9 11h6M9 15h4"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    more: '<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>',
    copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
    lang: '<path d="M4 5h9M8.5 3v2M6 5c0 4 3 7 6 8M11 5c-1 4-4 7-7 8"/><path d="m13 21 4-9 4 9M14.5 18h5"/>',
    abc: '<path d="M4 18 8 6l4 12M5.5 14h5"/><path d="M14 6h3.5a2.5 2.5 0 0 1 0 5H14zM14 11h4a3 3 0 0 1 0 6h-4z"/>',
    case: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    money: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/>',
    card: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>',
    photo:
      '<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="8.5" cy="9.5" r="1.8"/><path d="m21 16-5-5-8 9"/>',
    video:
      '<rect x="2.5" y="6" width="13" height="12" rx="2.5"/><path d="m15.5 10.5 6-3.5v10l-6-3.5"/>',
    pdf: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
  };
  const svg = (name) =>
    `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" focusable="false">${PI[name]}</svg>`;
  const ico = (name) => {
    const s = make('span', 'cr-ico');
    s.setAttribute('aria-hidden', 'true');
    s.innerHTML = svg(name);
    return s;
  };
  /* a button with an icon and a short word (the word is its name for screen readers) */
  const ibtn = (name, text, cls, fn) => {
    const b = btn('', (cls ? cls + ' ' : '') + 'cr-ib', fn);
    b.append(ico(name), make('span', 'cr-ib-t', text));
    return b;
  };
  const relabel = (b, text) => (b.querySelector('.cr-ib-t').textContent = text);
  /* The tap answers on the button itself: "Sending…" while it works, then a tick and "Sent" for a moment. */
  async function react(b, doing, done, fn) {
    if (b.disabled) return undefined;
    const t = b.querySelector('.cr-ib-t');
    const ic = b.querySelector('.cr-ico');
    /* The resting face is kept from the first tap until it is put back: a second tap while "Saved" still shows must
       never take "Saved" for the resting word (the step model walk found Save stuck on "Saved"). */
    clearTimeout(b._restT);
    if (b._was === undefined) {
      b._was = t.textContent;
      b._icon = ic.innerHTML;
    }
    const rest = () => {
      // only if nothing else has re-labelled the button meanwhile
      if (t.textContent === doing || t.textContent === done) {
        t.textContent = b._was;
        ic.innerHTML = b._icon;
      }
      b._was = undefined;
    };
    b.disabled = true;
    t.textContent = doing;
    try {
      const out = await fn();
      t.textContent = done;
      ic.innerHTML = svg('check');
      b._restT = setTimeout(rest, 1800);
      return out;
    } catch (e) {
      rest();
      throw e;
    } finally {
      b.disabled = false;
    }
  }
  /* ---- Prepare case, Apple style: one list of the steps; a step opens on its own page inside the sheet, with
     ‹ Back and its main action at the bottom (thumb reach). Looks right goes back to the list by itself. ---- */
  /* `hint` = the one line that says what to do on that step (easy words, short enough for one line on a phone) */
  const STEP = {
    /* the case (name, amount left) sits on top of the list, not as a numbered step: 4 steps, not 5 */
    /* the final design (owner, 2026-12-02): 5 steps, one job each, the same layout, one big Next */
    case: { n: 1, title: 'Case', hint: 'How much is still needed? Check it, then tap Next.' },
    poster: { n: 2, title: 'Poster and files', hint: 'Add the case photo. A PDF is optional.' },
    group: { n: 3, title: 'Group message', hint: 'Read it. Change it if you need to.' },
    donor: { n: 4, title: 'Donor message', hint: 'Read it. Change it if you need to.' },
    volunteers: {
      n: 5,
      title: 'Volunteer request',
      hint: 'Asks volunteers to share. Tap Finish to save.',
    },
  };
  const MUST = ['case', 'poster', 'group', 'donor']; // what "2 of 4 ready" counts
  const NUMBERED = ['case', 'poster', 'group', 'donor', 'volunteers']; // the steps, in order
  const FILE = { poster: 'Extra photo', pdf: 'PDF', video: 'Video' };
  let volText = null; // the volunteers' message, once read (the list says Optional or Saved)
  let posterWords = ''; // "Photo · PDF", once read
  /* The poster's own amount (test report: it said Rs 22,000 LEFT while the case needed Rs 12,000). The poster that
     goes out is read once per picture (kept on this phone); a different amount makes the poster step To do again. */
  const posterWrong = () =>
    !!(posterSays?.amount && data?.case?.left > 0 && posterSays.amount !== data.case.left);
  async function readPoster() {
    if (!window.GLReadText) return false;
    const r = await fetch('/poster', { cache: 'no-cache' });
    if (!r.ok || !/jpeg/.test(r.headers.get('content-type') || '')) return false;
    const tag =
      r.headers.get('etag') || r.headers.get('last-modified') || r.headers.get('content-length');
    if (tag in posterSeen) {
      const same = posterSays?.tag === tag;
      posterSays = { tag, amount: posterSeen[tag] };
      return !same;
    }
    const text = (await window.GLReadText(await r.blob())).map((l) => l.text).join('\n');
    const m = /(?:Rs\.?|PKR)?\s*(\d[\d,]{2,})\s*(?:\/-)?\s*LEFT/i.exec(text);
    posterSays = { tag, amount: m ? Number(m[1].replace(/,/g, '')) : null };
    posterSeen = Object.fromEntries(
      [...Object.entries(posterSeen), [tag, posterSays.amount]].slice(-12),
    );
    try {
      localStorage.setItem(POSTER_READ, JSON.stringify(posterSeen));
    } catch (_) {}
    return true;
  }
  const stepState = (k) =>
    k === 'volunteers'
      ? volText && volText.trim()
        ? 'ok'
        : 'optional'
      : k === 'poster' && posterWrong()
        ? 'again'
        : data.checks[k];
  function stepDetail(k) {
    const c = data.case;
    const s = stepState(k);
    if (k === 'case')
      return s === 'ok' ? `${c.name || 'This case'} · ${rs(c.left)} left` : 'Set the amount left';
    if (k === 'poster' && posterWrong())
      return `Poster says ${rs(posterSays.amount)} · case is ${rs(c.left)}. New poster needed`;
    if (k === 'poster') return posterWords || (s === 'ok' ? 'Saved' : 'Add a photo');
    if (k === 'volunteers') return 'Asks volunteers to share the case';
    return s === 'ok'
      ? 'Checked'
      : s === 'again'
        ? 'Changed since you checked'
        : 'Read it, then tap Next';
  }
  /* what goes with the message, in order: the list's poster line, and the poster step's rows */
  async function posterSummary() {
    const x = await call('/group-extras');
    const video = x.text_on === 'video' && x.video?.has && x.video?.on; // the video carries the text
    const order = x.order || ['poster', 'video', 'pdf'];
    const after = order.filter((k) => x[k]?.has && !(k === 'video' && video));
    const lead = video ? 'Video' : { image: 'Photo', video: 'Video' }[x.poster_kind];
    posterWords = lead
      ? [lead, ...after.map((k) => FILE[k] + (x[k].on ? '' : ' (off)'))].join(' · ')
      : '';
    return posterWords;
  }
  function prepareSheet() {
    warm();
    directStep = false;
    trail = [];
    const body = make('div', 'cr-prepare');
    const todo = MUST.filter((k) => stepState(k) !== 'ok'); // a poster with the wrong amount is To do too
    const top = make('p', 'cr-prep-top');
    top.setAttribute('role', 'status');
    top.append(
      make(
        'b',
        '',
        `${NUMBERED.filter((k) => stepState(k) === 'ok').length} of ${NUMBERED.length} done`,
      ),
      todo.length ? ` · Next: ${STEP[todo[0]].title}` : ' · You can switch rows on.',
    );
    const list = make('div', 'cr-steps');
    const caseList = make('div', 'cr-steps cr-steps-case'); // the case itself, above the numbered steps
    const rows = {};
    const paintRow = (k) => {
      const s = stepState(k);
      const r = rows[k];
      r.el.dataset.s = s;
      r.badge.replaceChildren(
        s === 'ok' ? ico('check') : k === 'case' ? ico('case') : String(STEP[k].n),
      );
      r.detail.textContent = stepDetail(k);
      r.state.textContent = s === 'ok' ? '' : s === 'optional' ? 'Optional' : 'To do';
      r.el.setAttribute(
        'aria-label',
        `${STEP[k].n ? STEP[k].n + '. ' : ''}${STEP[k].title}: ${r.detail.textContent}. ${s === 'ok' ? 'Ready' : r.state.textContent}`,
      );
    };
    for (const k of Object.keys(STEP)) {
      const el = btn('', 'cr-srow', () => openStep(k));
      el.dataset.k = k;
      const badge = make('span', 'cr-stepno');
      const text = make('span', 'cr-step-text');
      const detail = make('small', 'cr-prep-detail');
      text.append(make('b', '', STEP[k].title), detail);
      const state = make('span', 'cr-step-state');
      el.append(badge, text, state);
      (k === 'case' ? caseList : list).append(el);
      rows[k] = { el, badge, detail, state };
      paintRow(k);
    }
    body.append(top, caseList, list);
    openSheet('Prepare case', body, [['Done', 'cr-go', null]], true);
    /* something is still to do: the big button goes on to it, Back leaves (the same two places as on every step) */
    if (todo.length) {
      const on = btn(`Continue · ${STEP[todo[0]].title}`, 'cr-go');
      on.onclick = () => void openStep(todo[0]);
      const back = ibtn('back', 'Back', 'cr-soft cr-back');
      back.onclick = () => sheet.close();
      $('csFoot').replaceChildren(back, on);
    }
    posterSummary()
      .then(() => paintRow('poster'))
      .catch(() => {});
    readPoster()
      .then((fresh) => fresh && sheet.open && paintRow('poster'))
      .catch(() => {});
    if (volText === null)
      call('/volunteers')
        .then((d) => {
          volText = d.message || '';
          paintRow('volunteers');
        })
        .catch(() => {});
  }
  function openStep(k, onTrail = false) {
    if (!onTrail) trail = [];
    warm();
    if (k === 'poster') return editPoster(); // the poster screen is the step's page
    if (k === 'case') return casePage();
    return messagePage(MESSAGES[k]());
  }
  /* the four steps as bars on top of every step page: done, this one, still to do (the case page has none) */
  function progress(k) {
    const el = make('div', 'cr-progress');
    const top = make('div', 'cr-ptop');
    const all = btn('All steps', 'cr-allsteps', () => prepareSheet());
    top.append(make('small', '', `Step ${STEP[k].n} of ${NUMBERED.length}`), all);
    const bars = make('span', 'cr-bars');
    bars.setAttribute('role', 'img');
    bars.setAttribute('aria-label', `Step ${STEP[k].n} of ${NUMBERED.length}: ${STEP[k].title}`);
    for (const j of NUMBERED) {
      const d = make('span', 'cr-dot');
      d.dataset.s = j === k ? 'now' : stepState(j) === 'ok' ? 'ok' : 'todo';
      bars.append(d);
    }
    /* computer (laptop): the steps are named pills on top, a click goes to that step. A phone keeps the bars. */
    const pills = make('nav', 'cr-top');
    pills.setAttribute('aria-label', 'Steps');
    for (const j of NUMBERED) {
      const p = btn('', 'cr-pill');
      p.dataset.go = j;
      p.dataset.s = j === k ? 'now' : stepState(j) === 'ok' ? 'ok' : 'todo';
      p.disabled = j === k;
      p.append(make('i', '', stepState(j) === 'ok' && j !== k ? '✓' : String(STEP[j].n)), PILL[j]);
      pills.append(p);
    }
    el.append(top, bars, pills);
    return el;
  }
  const PILL = {
    case: 'Case',
    poster: 'Poster',
    group: 'Group message',
    donor: 'Donor message',
    volunteers: 'Volunteers',
  };
  /* Looks right, Next and Done go on to the next step by themselves; after the last one, back to the list */
  const NEXT = { case: 'poster', poster: 'group', group: 'donor', donor: 'volunteers' };
  /* the plain starting text the server writes for a new case (build_group / build_dm): no story in it yet */
  const STARTER = /Please review the case details (?:and help if you can|before donating)\./;
  const goNext = (k) => {
    if (!NEXT[k]) return caseReady();
    trail.push(k);
    return openStep(NEXT[k], true);
  };
  /* after the last step: the case is ready (each line opens its step), then choose where to send */
  function caseReady() {
    const body = make('div', 'cr-prepare cr-ready');
    const todo = MUST.filter((k) => data.checks[k] !== 'ok');
    body.append(
      make('div', 'cr-ready-ok', todo.length ? '!' : '✓'),
      make('h3', 'cr-ready-h', todo.length ? 'Almost ready' : 'The case is ready'),
      make(
        'p',
        'cr-ready-p',
        todo.length
          ? `Still to do: ${todo.map((k) => STEP[k].title).join(', ')}.`
          : 'Now choose where it goes. Tap a line to change it.',
      ),
    );
    const list = make('div', 'cr-steps');
    for (const k of NUMBERED) {
      const r = btn('', 'cr-srow', () => openStep(k));
      r.dataset.k = k;
      r.dataset.s = stepState(k);
      r.append(
        make('span', 'cr-stepno', stepState(k) === 'ok' ? '✓' : String(STEP[k].n)),
        make('span', 'cr-step-text', STEP[k].title),
      );
      list.append(r);
    }
    body.append(list);
    openSheet(
      todo.length ? 'Almost ready' : 'Case ready',
      body,
      [
        todo.length
          ? ['Continue', 'cr-go', () => void openStep(todo[0]), true]
          : // the sending plan is on the Case page under this sheet: stay there, even when Prepare was opened from
            // the main screen (Close, and the phone's Back, still go back to where it was opened from)
            ['Choose where to send', 'cr-go', () => void (fromMain = false)],
        ['Main screen', 'cr-soft cr-back', () => void (fromMain = true)],
      ],
      true,
    );
  }
  /* Main: one tap from any step straight to the main screen, however many steps were passed. */
  const homeFace = (b) => {
    b.replaceChildren(ico('home'), make('span', '', 'Main'));
    b.setAttribute('aria-label', 'Main screen');
  };
  function goMain() {
    trail = [];
    fromMain = true; // the sheet's close goes on to the main screen
    sheet.close();
  }
  /* A step's own page: the title, the content, and at the bottom ‹ Back (to the list) and the main action.
     Back saves a changed text first, so nothing typed is lost. */
  function stepSheet(k, body, primary, unsaved) {
    body.classList.add('cr-prepare', 'cr-page');
    body.dataset.k = k;
    body.prepend(progress(k), make('p', 'cr-hint', STEP[k].hint));
    openSheet(STEP[k].title, body, [], true);
    const back = ibtn('back', 'Back', 'cr-soft cr-back');
    /* Back never saves (only Save base does). Unsaved text: the first tap says so, a second tap leaves without it. */
    back.onclick = () => {
      if (unsaved?.changed() && back.dataset.sure !== '1') {
        back.dataset.sure = '1';
        relabel(back, 'Leave');
        $('csError').textContent =
          'Not saved. Tap Save to keep it, or Leave to go back without it.';
        setTimeout(() => {
          delete back.dataset.sure;
          relabel(back, 'Back');
        }, 5000);
        return;
      }
      // opened straight from the main screen's message: Back goes back there, not to the list
      if (trail.length) openStep(trail.pop(), true);
      else if (directStep) sheet.close();
      else prepareSheet();
    };
    const home = $('csHome');
    homeFace(home);
    delete home.dataset.sure;
    home.onclick = () => {
      if (unsaved?.changed() && home.dataset.sure !== '1') {
        home.dataset.sure = '1';
        $('csError').textContent =
          'Not saved. Tap Save to keep it, or tap Main again to leave without it.';
        setTimeout(() => delete home.dataset.sure, 5000);
        return;
      }
      goMain();
    };
    for (const b of body.querySelectorAll('.cr-stepnav[data-go], .cr-pill[data-go]'))
      b.onclick = () => {
        if (unsaved?.changed() && b.dataset.sure !== '1') {
          b.dataset.sure = '1';
          $('csError').textContent =
            'Not saved. Tap Save to keep it, or tap again to go without it.';
          setTimeout(() => delete b.dataset.sure, 5000);
          return;
        }
        openStep(b.dataset.go);
      };
    $('csFoot').replaceChildren(back, ...(primary ? [primary] : []));
  }
  /* an Apple grouped section: a small header (with an optional control on its right), the card, a footer line */
  function section(head, card, foot, right) {
    const box = make('section', 'cr-sec');
    const h = make('div', 'cr-sec-head');
    const label = make('span', 'cr-text-label', head);
    h.append(label, ...(right || []));
    const c = make('div', 'cr-card');
    c.append(...card);
    box.append(h, c);
    if (foot) box.append(make('p', 'cr-sec-foot', foot));
    return { box, label, card: c };
  }
  /* 1. Which case, and the amount still needed: one row each, tap to change */
  function casePage() {
    const c = data.case;
    const row = (icon, name, value, action, fn) => {
      const r = fn ? btn('', 'cr-li2', fn) : make('div', 'cr-li2');
      r.append(ico(icon), make('span', 'cr-li2-name', name), make('span', 'cr-li2-val', value));
      if (fn) r.setAttribute('aria-label', `${name}: ${value}. ${action}`);
      return r;
    };
    const body = make('div');
    body.append(
      section(
        'This case',
        [
          row('case', 'Case', c.name || 'This case', 'Switch or new case', () => caseSheet()),
          row('money', 'Amount left', rs(c.left), 'Change amount', () => amountSheet(casePage)),
          row('card', 'Payment', `${data.payment?.number || ''} · Easypaisa`),
        ],
        'Tap Case to switch, start a new case or delete one.',
      ).box,
    );
    const nextB = ibtn('next', 'Next', 'cr-go');
    nextB.onclick = () => goNext('case');
    stepSheet('case', body, nextB);
  }
  /* 3, 4 and 5: the messages */
  const MESSAGES = {
    group: () => ({
      key: 'group',
      head: 'Message',
      where: 'Main screen',
      foot: 'Posted in the GiveLife group with the poster.',
      done: 'Checked. It goes to the group as it is.',
      check: 'group',
      testLabel: 'Send 3 tests to the Test group',
      testShort: '3 tests to Test group',
      example: 'Write the group message here.',
      read: (d) => ({ text: d.source, items: d.items }),
      save: (text) => call('/focus-bank', { kind: 'group', text }),
      versions: () => call('/focus-bank', { kind: 'group', action: 'generate' }),
      test: testGroup,
    }),
    donor: () => donorMessage(),
    volunteers: () => ({
      key: 'volunteers',
      head: 'Message',
      where: 'Volunteers tab',
      foot: 'Volunteers get the case first, then this.',
      example: 'Please share this case in your groups. JazakAllah.',
      read: (d) => ({ text: (volText = d.message || '') }),
      save: async (text) => {
        await call('/volunteers', { action: 'message', text });
        volText = text;
      },
    }),
  };
  function donorMessage() {
    /* the GIKI share question goes right after the donor message: both are checked together */
    const ask = make('textarea', 'cr-text');
    ask.rows = 2;
    ask.setAttribute('aria-label', 'Share question (GIKI)');
    ask.placeholder = '{name}, please do consider helping.';
    const askSave = ibtn('check', 'Save', 'cr-save');
    askSave.hidden = true;
    let askSaved = null;
    const changed = () => askSaved !== null && ask.value !== askSaved;
    const save = async () => {
      if (!changed()) return false;
      await call('/donor-messages', { action: 'follow_up', text: ask.value });
      askSaved = ask.value;
      return true;
    };
    const o = {
      key: 'donor',
      head: 'Message',
      where: 'Donors › Msgs',
      foot: 'Each donor gets this first.',
      done: 'Checked, with the share question.',
      check: 'donor',
      testLabel: 'Send me 3 tests on WhatsApp',
      testShort: '3 tests to my WhatsApp',
      example: 'Write the donor message here.',
      read: (d) => {
        const items = (d.items || []).map((x) => x.text).filter(Boolean);
        if (!changed()) ask.value = askSaved = d.follow_up || ''; // typed words are never replaced
        paintAsk();
        return { text: d.base || d.origin || items[0] || '', items };
      },
      save: (text) => call('/donor-messages', { action: 'base', text }),
      versions: () => call('/donor-messages', { action: 'regenerate' }),
      test: testDonor,
    };
    const sec = section('Share question for GIKI', [ask], 'Sent right after the donor message.', [
      askSave,
    ]);
    /* closed it is one row (its words, tap to change), so the donor message keeps its room; open it is the box */
    sec.box.classList.add('cr-ask');
    const askRow = btn('', 'cr-ask-row');
    askRow.setAttribute('aria-label', 'Change the share question');
    const askWords = make('small', 'cr-ask-words');
    askRow.append(make('b', '', 'Share question'), askWords, ico('pen'));
    sec.card.prepend(askRow);
    const paintAsk = () => {
      askWords.textContent = ask.value.trim() || 'Not set. Tap to write it.';
      sec.box.dataset.open = sec.box.dataset.open === '1' || changed() ? '1' : '0';
    };
    askRow.onclick = () => {
      sec.box.dataset.open = '1';
      ask.focus();
    };
    /* left without a change: it closes back to the row (a change stays open, with its Save) */
    ask.addEventListener('blur', () =>
      setTimeout(() => {
        if (changed()) return;
        sec.box.dataset.open = '0';
        paintAsk();
      }, 150),
    );
    paintAsk();
    o.extra = { el: sec.box, changed, save, value: () => ask.value };
    ask.addEventListener('input', () => {
      askSave.hidden = !changed();
      o.repaint?.();
    });
    askSave.onclick = async () => {
      try {
        await react(askSave, 'Saving…', 'Saved', save);
        await load();
      } catch (e) {
        $('csError').textContent = e.message;
      }
      askSave.hidden = !changed();
      o.repaint?.();
    };
    return o;
  }
  /* The message as it reads in WhatsApp: every line is its own block, so an Urdu line sits right and an English line sits
     left (as in WhatsApp), with bold, italic, bullets and quotes as written. Mini read (the main screen's rule): a blank
     line is a small gap and a ——— line a short thin rule. Only for reading: the text itself is never changed. */
  /* One base everywhere (owner: "every change appears in all screens"): a saved message replaces the main screen's
     copy at once, clears any old unsaved draft there, and tells the other screens and tabs to read it again. */
  function spread(key, t) {
    const id = key === 'group' ? 'group' : key === 'donor' ? 'dm' : null;
    if (!id) return;
    const el = id === 'group' ? document.getElementById('group') : null;
    if (el && el.value !== t) {
      el.value = t;
      window.paint?.('group');
    }
    try {
      sessionStorage.removeItem('focus-draft-' + id);
      localStorage.setItem('givelife-base-saved', JSON.stringify({ kind: id, at: Date.now() }));
    } catch {
      /* private window: this screen is still right, the others read it when they open */
    }
    dispatchEvent(new CustomEvent('message-base-saved', { detail: { kind: id } }));
  }
  const miniRead = (t) => {
    const fmt = (line) =>
      window.waFormat
        ? window.waFormat(line)
        : line.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
    const out = [];
    let last = 'start';
    let at = -1; // the line's place in the message (a selected line is found again by it)
    for (const line of String(t || '')
      .replace(/\r\n/g, '\n')
      .split('\n')) {
      at++;
      if (!line.trim()) {
        if (last === 'line') out.push('<span class="wa-gap"></span>');
        last = 'gap';
      } else if (/^[ \t]*[—–─_-]{3,}[ \t]*$/.test(line)) {
        if (last !== 'rule') out.push('<span class="wa-rule" role="separator"></span>');
        last = 'rule';
      } else {
        out.push(`<div class="wa-ln" data-ln="${at}" dir="auto">${fmt(line)}</div>`);
        last = 'line';
      }
    }
    return out.join('');
  };
  /* A message page: the text (Save shows on the header only while it is changed; ‹ › reads the wordings the app
     wrote from it, in the same place), a Test row, and Looks right at the bottom. */
  function messagePage(o) {
    const saveB = ibtn('check', 'Save base', 'cr-save');
    const nav = make('span', 'cr-nav');
    const prev = btn('‹', 'cr-nav-b');
    const next = btn('›', 'cr-nav-b');
    prev.setAttribute('aria-label', 'Previous version');
    next.setAttribute('aria-label', 'Next version');
    const count = make('span', 'cr-count');
    nav.append(prev, count, next);
    /* ↻ makes new versions of the message (same idea, other words) */
    const regen = btn('', 'cr-nav-b cr-regen');
    regen.innerHTML = svg('refresh');
    regen.setAttribute('aria-label', 'Generate versions');
    regen.title = 'Generate versions: other wordings of this message. Use ‹ › to read them.';
    regen.hidden = !o.versions;
    const text = make('textarea', 'cr-text');
    text.rows = 7;
    text.setAttribute('aria-label', STEP[o.key].title);
    text.placeholder = 'Loading…';
    text.dir = 'auto';
    /* reading comes first: the message as it reads in WhatsApp, fitted to the screen. Tap it (or ✎) to edit. */
    const read = make('div', 'cr-read');
    read.tabIndex = 0;
    const editB = btn('', 'cr-nav-b cr-regen cr-edit');
    /* Undo (owner: "if I do something by mistake, Undo should work"): every change to the message (a rewrite, Style fix,
       Paste, Clear, typing, a version taken in) can be taken back, one step at a time */
    const undoB = ibtn('redo', 'Undo', 'cr-undo');
    undoB.querySelector('.cr-ico').style.transform = 'scaleX(-1)';
    undoB.setAttribute('aria-label', 'Undo the last change');
    const history = [];
    const remember = (before) => {
      if (before === undefined || before === null) return; // called just before a change, with the text as it was
      if (history[history.length - 1] !== before) history.push(before);
      if (history.length > 30) history.shift();
    };
    const main = section(o.head, [text, read], o.foot, []);
    /* the main message page's layout (owner, 2026-12-01: "no much differences"): inside the message at the bottom one
       dark capsule [Copy · Edit · Save · New] and the ‹ n of N › capsule */
    const copyB = ibtn('copy', 'Copy', 'cr-capb');
    copyB.setAttribute('aria-label', 'Copy the message');
    const vrow = make('div', 'cr-vrow cr-caprow');
    const vright = make('span', 'cr-vright cr-cap');
    regen.classList.add('cr-capb');
    regen.insertAdjacentHTML(
      'beforeend',
      '<span class="cr-ib-t" data-short="Generate">Generate versions</span>',
    );
    editB.classList.add('cr-capb');
    saveB.classList.add('cr-capb');
    vright.append(copyB, editB, saveB, regen);
    vrow.append(vright, nav);
    const note = make('p', 'cr-sub');
    note.setAttribute('role', 'status');
    let saved = null,
      items = [],
      at = -1, // -1 = your message; 0, 1, … = the wordings the app wrote from it (read only)
      flash = '',
      okB = null,
      warned = null, // the text the rules warned about: the next Looks right keeps it
      editing = false, // reading (false) or typing in the box (true)
      wantEdit = false, // Edit tapped while the message was still loading: it opens when the message is here
      loaded = false;
    let fit = () => {}; // set below: the read view shrinks to fill its box
    let saving = null; // the Save on its way (one at a time)
    const changed = () => saved !== null && text.value !== saved;
    const paintText = () => {
      const ch = changed();
      saveB.hidden = false; // always in its place (nothing moves): grey when there is nothing to save
      saveB.disabled = !ch || !!saving;
      saveB.dataset.draft = ch ? '1' : '';
      regen.hidden = !o.versions;
      regen.disabled = ch || editing || !!saving; // not while a save is on its way (it would write twice)
      nav.hidden = ch || editing || !items.length;
      count.textContent = at < 0 ? '' : `${at + 1} of ${items.length}`; // the label above says Version N
      prev.disabled = at < 0;
      next.disabled = at >= items.length - 1;
      const typing = editing && at < 0;
      text.hidden = !typing;
      read.hidden = typing;
      doneEdit.hidden = !typing;
      etools.hidden = !typing;
      /* typing: the whole screen is the message box and one big green Done under it (the rest waits) */
      if ($('csBody').contains(main.box)) sheet.classList.toggle('cr-typing', typing && !!o.check);
      if (!typing) {
        const shownText = at < 0 ? text.value : items[at] || '';
        read.innerHTML = `<div class="cr-read-in">${
          shownText.trim()
            ? miniRead(shownText)
            : `<span class="cr-read-empty">${loaded ? 'Tap to write the message' : 'Loading…'}</span>`
        }</div>`;
        read.setAttribute('role', at < 0 ? 'button' : 'text');
        read.setAttribute('aria-label', at < 0 ? 'Edit the message' : `Version ${at + 1}`);
      }
      editB.hidden = !typing && matchMedia('(max-width: 339px)').matches; // a very narrow phone: tap the message to edit
      undoB.disabled = !history.length;
      editB.disabled = !loaded;
      editB.innerHTML =
        svg(typing ? 'check' : 'pen') + `<span>${typing ? 'Preview' : 'Edit'}</span>`;
      editB.setAttribute('aria-label', typing ? 'Done editing' : 'Edit message');
      editB.title = typing ? 'Done editing' : 'Edit message';
      main.label.textContent = ch
        ? 'Not saved'
        : flash ||
          (typing
            ? 'Editing'
            : at < 0
              ? `${matchMedia('(max-width: 299px)').matches ? '' : matchMedia('(max-width: 380px)').matches ? 'To ' : 'Goes to '}${o.where || 'its place'}`
              : `Version ${at + 1}`);
      requestAnimationFrame(() => fit());
      if (okB) {
        /* checked and unchanged: the button says so and rests; a change makes it the next tap again */
        const done = data.checks[o.check] === 'ok' && !ch && !o.extra?.changed();
        if (warned !== null && warned !== text.value) {
          warned = null; // changed since the warning: the rules run again
          note.className = 'cr-sub';
          note.textContent = '';
        }
        okB.disabled = !text.value.trim(); // nothing written: nothing to check
        paintPath(done);
      }
    };
    /* The message's own steps, in order: 1 Write, 2 Test, 3 Looks right. The row on top shows where you are, the
       line under it says what to do now, and the big button at the bottom is always that next thing; the others wait
       in the card under the message. */
    const tkey = () => `givelife-tested:${data.case?.name || ''}:${o.key}`;
    const testedText = () => text.value + '\n' + (o.extra?.value?.() ?? '');
    const tested = () => {
      try {
        return !!o.test && !!text.value.trim() && localStorage.getItem(tkey()) === testedText();
      } catch {
        return false;
      }
    };
    const path = make('ol', 'cr-path');
    path.setAttribute('aria-label', 'Steps for this message');
    const pathItems = {};
    for (const [k, w] of [
      ['write', 'Write'],
      ['test', 'Test'],
      ['ok', 'Looks right'],
    ]) {
      const li = make('li', 'cr-pstep');
      li.dataset.k = k;
      pathItems[k] = li;
      path.append(li);
    }
    let newMain = null,
      saveMain = null,
      nextB = null,
      buildB = null,
      testB = null,
      acts = null;
    function paintPath(done) {
      if (!o.check) return;
      const ch = changed() || !!o.extra?.changed();
      // the app's plain starting text of a new case (no story yet) counts as not written: Write a new one, not Next
      const starter = STARTER.test(text.value);
      const has = !!text.value.trim() && !starter;
      const t = has && !ch && tested();
      const st = {
        write: has && !ch ? 'ok' : 'now',
        test: t ? 'ok' : has ? (done ? 'todo' : 'now') : 'todo',
        ok: done ? 'ok' : t ? 'now' : 'todo',
      };
      ['write', 'test', 'ok'].forEach((k, i) => {
        const li = pathItems[k];
        li.dataset.s = st[k];
        li.replaceChildren(
          make('span', 'cr-pno', st[k] === 'ok' ? '✓' : String(i + 1)),
          make('span', '', k === 'write' ? 'Write' : k === 'test' ? 'Test' : 'Looks right'),
        );
        if (st[k] === 'now') li.setAttribute('aria-current', 'step');
        else li.removeAttribute('aria-current');
        li.setAttribute(
          'aria-label',
          `${i + 1}. ${li.textContent.slice(1)}: ${st[k] === 'ok' ? 'done' : st[k] === 'now' ? 'now' : 'later'}`,
        );
      });
      const hint = body.querySelector('.cr-hint');
      if (hint) {
        hint.textContent = !loaded
          ? 'Loading the message…'
          : !has
            ? starter
              ? 'Only a starting text. Paste yours, or tap Write a new one.'
              : 'Write it: Paste what you copied, or tap Write a new one.'
            : ch
              ? 'Changed. Undo, or Save & Next.'
              : STEP[o.key].hint;
        /* owner, 2026-12-06 ("reduce text so much"): the line shows only when it says something to do now */
        const quiet = hint.textContent === STEP[o.key].hint;
        hint.classList.toggle('cr-quiet', quiet);
        if (hint.parentElement?.classList.contains('cr-hrow'))
          hint.parentElement.classList.toggle('cr-quiet', quiet);
      }
      /* the big button: Next (it saves a change first and checks the message); an empty message starts with New */
      const main = loaded && !has ? newMain : okB;
      if (okB) relabel(okB, ch ? 'Save & Next' : warned !== null ? 'Next anyway' : 'Next');
      const foot = $('csFoot');
      const back = foot.querySelector('.cr-back');
      if (!main || !back || !$('csBody').contains(body)) return;
      if (back.dataset.sure === '1' && !ch) {
        delete back.dataset.sure;
        relabel(back, 'Back');
        $('csError').textContent = '';
      }
      foot.classList.remove('cr-foot3');
      if (foot.children[0] !== main || foot.children[1] !== back || foot.children.length !== 2)
        foot.replaceChildren(main, back);
    }
    o.repaint = paintText;
    let fresh = false, // the server's own answer is on the screen (not only this phone's kept copy)
      found = null; // the message rules, asked before Next is tapped: { sig, problems }
    const rulesSig = () => `${data.case?.left}|${text.value}`;
    const fetchIt = async (force = false) => {
      use(o.read(await call(STEP_URL[o.key])), force);
      fresh = true;
      const sig = rulesSig();
      if (o.check && data.checks[o.check] !== 'ok' && !changed() && text.value.trim())
        post({ action: 'problems', name: o.check })
          .then((r) => (found = { sig, problems: r.problems || [] }))
          .catch(() => {});
    };
    const use = (d, force = false) => {
      const seen = at >= 0 ? items[at] : null;
      // the wordings the app wrote: never the message itself again
      items = (d.items || []).filter((t) => t && t.trim() !== (d.text || '').trim());
      // typing while it loads (a slow connection) is kept: the loaded text only fills an untouched box
      if (force || (saved === null ? !text.value : text.value === saved)) text.value = d.text || '';
      saved = d.text || '';
      text.placeholder = o.example || '';
      if (seen !== null && items.includes(seen)) at = items.indexOf(seen); // the version being read stays
      if (at >= items.length) at = -1;
      if (!loaded) {
        loaded = true;
        // nothing written yet: the volunteers' step opens ready to type; a Group / Donor message shows "Tap to write"
        // with Build message as the big button (a new person starts there)
        if (!(d.text || '').trim() && !o.check) editing = true;
      }
      paintText();
      if (wantEdit) {
        wantEdit = false;
        if (body.isConnected && !editing) startEdit();
      }
    };
    /* One Save at a time (a model test found that a late answer, repainting while a save was on its way, made Save
       tappable again). What is kept as saved is the text that was SENT: a word typed while it was sending is still
       unsaved. */
    const saveText = async () => {
      while (saving) await saving.catch(() => {});
      if (!changed()) return false;
      if (marking.size) await Promise.allSettled([...marking.values()]); // a mark on its way is for the old text
      const sent = text.value;
      saving = (async () => {
        await o.save(sent);
        saved = sent;
        spread(o.key, sent);
      })();
      paintText();
      try {
        await saving;
      } finally {
        saving = null;
      }
      return true;
    };
    /* Test, Looks right and Back save first, so what is tested and checked is what is on the screen */
    const saveAll = async (wait = true) => {
      const a = await saveText();
      const b = o.extra ? await o.extra.save() : false;
      if ((a || b) && wait) await load();
    };
    undoB.onclick = () => {
      if (!history.length) return void (note.textContent = 'Nothing to undo.');
      text.value = history.pop();
      at = -1;
      editing = false;
      warned = null;
      paintText();
      read.classList.remove('cr-new');
      void read.offsetWidth;
      read.classList.add('cr-new');
      note.className = 'cr-sub';
      note.textContent = changed()
        ? 'Undone. Tap Save to keep it.'
        : 'Undone. This is your saved message.';
    };
    copyB.onclick = async () => {
      const t = at < 0 ? text.value : items[at] || '';
      if (!t.trim()) return void (note.textContent = 'Write the message first.');
      try {
        await react(copyB, 'Copying…', 'Copied', async () => {
          try {
            await navigator.clipboard.writeText(t);
          } catch {
            const ta = make('textarea');
            ta.value = t;
            ta.style.cssText = 'position:fixed;opacity:0';
            document.body.append(ta);
            ta.select();
            document.execCommand('copy');
            ta.remove();
          }
        });
      } catch (e) {
        note.textContent = e.message;
      }
    };
    saveB.onclick = async () => {
      try {
        await react(saveB, 'Saving…', 'Saved', saveText);
        /* at once, before the slow reload: Save rests, Generate and ‹ › come back, "Changed" goes (owner: it showed
           Saved, then Save again, with Generate grey, until the page had reloaded) */
        flash = '✓ Saved';
        setTimeout(() => {
          flash = '';
          paintText();
        }, 1800);
        note.textContent = '';
        paintText();
        writeVersions();
        await load();
      } catch (e) {
        note.textContent = e.message;
      }
      paintText();
    };
    /* after a save: the app writes new wordings from the message (read them with ‹ ›) */
    function writeVersions() {
      if (!o.versions) return;
      items = [];
      at = -1;
      paintText();
      regen.classList.add('cr-busy');
      note.textContent = 'Making new versions from it…';
      /* live count (owner, 2026-12-05): the app saves each accepted version at once, so ask how many are ready */
      let live = o.key === 'group';
      const shortEl = regen.querySelector('.cr-ib-t');
      const word = shortEl?.dataset.short;
      const watch = async () => {
        let before = null;
        while (live) {
          await new Promise((r) => setTimeout(r, 1500));
          if (!live) break;
          try {
            const d = await call('/focus-bank?kind=group');
            const n = (d.items || []).length;
            const goal = Number(d.batch?.goal) || n;
            if (before === null) before = Math.min(n, Math.max(0, goal - 5));
            const got = Math.max(0, n - before);
            const all = Math.max(got, goal - before);
            if (d.state === 'Generating' && live) {
              note.textContent = `Writing versions: ${got} of ${all} ready…`;
              if (shortEl) shortEl.dataset.short = `${got}/${all}`;
            } else break;
          } catch {
            break;
          }
        }
      };
      void watch();
      o.versions()
        .finally(() => {
          live = false;
          if (shortEl && word) shortEl.dataset.short = word;
        })
        .then(() => fetchIt())
        .then(
          () =>
            (note.textContent = items.length
              ? `${items.length} versions ready. Read them with ‹ ›.`
              : ''),
        )
        .catch((e) => (note.textContent = e.message))
        .finally(() => regen.classList.remove('cr-busy'));
    }
    const show = (i) => {
      at = i;
      if (i >= 0) editing = false;
      paintText();
    };
    let editStart = null; // the text when the editor opened: Undo after Done goes back to it
    const startEdit = () => {
      if (!loaded) return void (wantEdit = true); // not while it loads: a slow answer must never meet a half-typed box
      if (at >= 0) {
        // a version on screen: Edit takes it into the editor as the new message (Save base keeps it)
        remember(text.value);
        text.value = items[at] || '';
        at = -1;
      }
      editStart = text.value;
      editing = true;
      paintText();
      // a phone: the whole message shows first and the keyboard opens only where you tap; a computer: type at once
      if (!matchMedia('(pointer: coarse)').matches) {
        text.focus();
        text.setSelectionRange(text.value.length, text.value.length);
      }
    };
    editB.onclick = () => {
      if (editing) {
        editing = false;
        paintText();
      } else startEdit();
    };
    /* Select a line (or lines) in the reading view, without editing: one button puts the copied text in its place.
       Each line can be exchanged on its own. Nothing is saved until Save base; Undo takes it back. */
    const lineB = btn('', 'cr-linebar-b');
    lineB.onmousedown = (e) => e.preventDefault(); // keep the selection
    const lineBar = make('div', 'cr-linebar');
    lineBar.hidden = true;
    lineBar.append(lineB);
    let picked = null; // { from, to }: the first and last source line of the selection
    const linesOfSelection = () => {
      const s = getSelection();
      if (!s || s.isCollapsed || !s.rangeCount || at >= 0 || editing || !loaded || read.hidden)
        return null;
      if (!read.contains(s.anchorNode) || !read.contains(s.focusNode)) return null;
      const range = s.getRangeAt(0);
      // a line counts only when the selection really covers some of its letters (a triple click ends at the
      // start of the next line: that one is not selected)
      const hit = [...read.querySelectorAll('.wa-ln')].filter((el) => {
        const r = document.createRange();
        r.selectNodeContents(el);
        return (
          range.compareBoundaryPoints(Range.START_TO_END, r) > 0 &&
          range.compareBoundaryPoints(Range.END_TO_START, r) < 0
        );
      });
      if (!hit.length) return null;
      const n = hit.map((el) => Number(el.dataset.ln));
      return { from: Math.min(...n), to: Math.max(...n), rect: range.getBoundingClientRect() };
    };
    const onSel = () => {
      if (!document.body.contains(main.box))
        return document.removeEventListener('selectionchange', onSel);
      const hit = linesOfSelection();
      picked = hit && { from: hit.from, to: hit.to };
      lineBar.hidden = !hit;
      if (!hit) return;
      lineB.textContent = hit.from === hit.to ? 'Paste over this line' : 'Paste over these lines';
      const w = lineBar.offsetWidth || 190;
      const left = Math.max(
        8,
        Math.min(innerWidth - w - 8, hit.rect.left + hit.rect.width / 2 - w / 2),
      );
      const below = hit.rect.bottom + 8; // under the line: it never hides the line above
      lineBar.style.left = left + 'px';
      lineBar.style.top =
        (below + 52 < innerHeight ? below : Math.max(8, hit.rect.top - 52)) + 'px';
    };
    document.addEventListener('selectionchange', onSel);
    lineB.onclick = async () => {
      if (!picked) return;
      const { from, to } = picked;
      let t = '';
      try {
        t = await navigator.clipboard.readText();
      } catch {
        t = '';
      }
      t = String(t || '')
        .replace(/\r\n/g, '\n')
        .trim();
      if (!t) {
        note.className = 'cr-sub';
        note.textContent = 'Copy the new line first, then select the line and tap again.';
        return;
      }
      const lines = text.value.replace(/\r\n/g, '\n').split('\n');
      lines.splice(from, to - from + 1, ...t.split('\n'));
      remember(text.value);
      text.value = lines.join('\n');
      warned = null;
      picked = null;
      lineBar.hidden = true;
      getSelection()?.removeAllRanges();
      paintText();
      read.classList.remove('cr-new');
      void read.offsetWidth;
      read.classList.add('cr-new');
      note.className = 'cr-sub';
      note.textContent = 'Line exchanged. Tap Save to keep it, or Undo.';
    };
    let editTimer = 0;
    const selecting = () => {
      const s = getSelection();
      return !!s && !s.isCollapsed && read.contains(s.anchorNode);
    };
    read.onclick = (e) => {
      clearTimeout(editTimer);
      // a double or triple click (or a drag) selects a line: that is not "edit". A single click edits.
      if (e.detail >= 2 || selecting()) return;
      editTimer = setTimeout(() => !selecting() && startEdit(), 260);
    };
    read.onkeydown = (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      startEdit();
    };
    regen.onclick = async () => {
      if (regen.classList.contains('cr-busy')) return;
      try {
        await saveAll(); // the versions are made from the text on the screen
        writeVersions();
      } catch (e) {
        note.textContent = e.message;
      }
    };
    prev.onclick = () => show(Math.max(-1, at - 1));
    next.onclick = async () => {
      if (at < 0) await fetchIt().catch((e) => (note.textContent = e.message)); // the newest wordings
      if (at < items.length - 1) show(at + 1);
    };
    const body = make('div');
    /* editing: one big green Done under the text (owner's rule); it keeps the text exactly and saves it as the base */
    const doneEdit = ibtn('check', 'Done', 'cr-done-edit');
    doneEdit.setAttribute('aria-label', 'Done editing');
    doneEdit.hidden = true;
    doneEdit.onmousedown = (e) => e.preventDefault();
    /* Done only closes the editor (owner: "Done and Save base should be different"): the text stays on the screen,
       not saved, until Save base */
    doneEdit.onclick = () => {
      text.blur();
      if (editStart !== text.value) remember(editStart); // all the typing is one step back
      editStart = null;
      editing = false;
      paintText(); // the line on top says "Not saved yet. Tap Save to keep it." when it changed
    };
    /* while editing, beside Done: Clear (start again) and Paste (put in what you copied); nothing is saved here */
    const clearE = ibtn('x', 'Clear', 'cr-etool');
    clearE.setAttribute('aria-label', 'Clear the message');
    clearE.onmousedown = (e) => e.preventDefault();
    clearE.onclick = () => {
      remember(text.value);
      text.value = '';
      paintText();
      text.focus();
    };
    const pasteE = ibtn('paste', 'Paste', 'cr-etool');
    pasteE.setAttribute('aria-label', 'Paste over the message');
    pasteE.onmousedown = (e) => e.preventDefault();
    pasteE.onclick = async () => {
      let t = '';
      try {
        t = await navigator.clipboard.readText();
      } catch {
        t = '';
      }
      if (!String(t).trim()) return void text.focus(); // the phone did not give it: long-press in the box
      remember(text.value);
      text.value = String(t).replace(/\r\n/g, '\n').trim();
      paintText();
    };
    /* Cancel: leave the editor and put the message back as it was when it opened (nothing was saved, nothing is lost) */
    const cancelE = ibtn('back', 'Cancel', 'cr-etool cr-cancel-edit');
    cancelE.setAttribute('aria-label', 'Cancel editing');
    cancelE.onmousedown = (e) => e.preventDefault();
    cancelE.onclick = () => {
      text.blur();
      if (editStart !== null) text.value = editStart;
      editStart = null;
      editing = false;
      warned = null;
      paintText();
    };
    const etools = make('div', 'cr-etools');
    etools.append(cancelE, clearE, pasteE, doneEdit);
    main.card.append(etools, lineBar); // no capsule in the setup steps: versions and Copy live on the main message page
    void vrow;
    main.box.classList.add('cr-msg'); // the message card (green, as on the main message page)
    body.append(main.box);
    /* laptop: ‹ 2 of 6 › (the wordings the app wrote) and New versions, right under the message. A phone hides it. */
    const vbar = make('div', 'cr-vbar');
    vbar.append(nav, regen);
    body.append(vbar);
    /* the main screen's message tools, here too: English, Urdu + English, Trigger (much stronger, in its own
       language), Style fix (the same words in the owner's structure) and Copy. A new text is not saved until Save
       (or Test / Looks right, which save first); the message dims while it is written and fades in when it lands. */
    if (o.key === 'group' || o.key === 'donor') {
      const tools = make('div', 'cr-tools');
      tools.setAttribute('role', 'group');
      tools.setAttribute('aria-label', 'Rewrite the message');
      const kind = o.key === 'donor' ? 'dm' : 'group';
      const shownNow = () => (at < 0 ? text.value : items[at] || '');
      let busy = false;
      const put = (t, word) => {
        remember(text.value);
        at = -1;
        editing = false;
        text.value = t;
        warned = null;
        paintText();
        read.classList.remove('cr-new');
        void read.offsetWidth; // restart the fade
        read.classList.add('cr-new');
        note.className = 'cr-sub';
        note.textContent = `${word} ✓ Not saved yet: tap Save, or Test (it saves first).`;
      };
      const style = (key, word) => async (start) => {
        const d = await call('/message-style', { style: key, kind, current: start });
        if (!d.text) throw Error('Nothing was written. Your message is unchanged.');
        return () => put(d.text, word);
      };
      const copyText = async (t) => {
        try {
          await navigator.clipboard.writeText(t);
        } catch {
          const ta = make('textarea');
          ta.value = t;
          ta.style.cssText = 'position:fixed;opacity:0';
          document.body.append(ta);
          ta.select();
          document.execCommand('copy');
          ta.remove();
        }
      };
      const TOOLS = [
        ['abc', 'English', 'English: the message in easy English', style('en', 'English')],
        [
          'lang',
          'Urdu+Eng',
          'Urdu + English: Urdu first line, easy English after',
          style('ur_en', 'Urdu + English'),
        ],
        [
          'bolt',
          'Trigger',
          'Trigger: the same message, much stronger',
          style('en_more', 'Trigger'),
        ],
        [
          'spark',
          'Style',
          'Style fix: the same words in your structure',
          async (start) => {
            const d = await call('/style-fix', { text: start, kind });
            return () =>
              d.changed && d.text
                ? put(d.text, 'Style fixed')
                : ((note.className = 'cr-sub'),
                  (note.textContent = 'Already in your style. Nothing to fix.'));
          },
        ],
      ];
      for (const [icon, word, name, run] of TOOLS) {
        const b = ibtn(icon, word, 'cr-tool');
        b.setAttribute('aria-label', name);
        b.title = name;
        if (word === 'Urdu+Eng')
          b.querySelector('.cr-ib-t').innerHTML = 'Urdu<span class="cr-sm">+En</span>';
        b.onclick = async () => {
          if (busy || !loaded) return;
          const start = shownNow();
          if (!start.trim()) {
            note.textContent = 'Write the message first.';
            return;
          }
          const copy = word === 'Copy';
          busy = true;
          if (!copy) read.classList.add('cr-dim');
          for (const x of tools.children) if (x !== b) x.disabled = true;
          try {
            const land = await react(
              b,
              copy ? 'Copying…' : 'Writing…',
              copy ? 'Copied' : word === 'Style' ? 'Fixed' : 'Written',
              () => run(start),
            );
            // typed or changed while it was writing: a late answer never replaces it
            if (!copy && shownNow() !== start)
              note.textContent = `Your message changed while ${word} was writing, so it was not used.`;
            else land?.();
          } catch (e) {
            note.className = 'cr-sub';
            note.textContent = e.message;
          } finally {
            busy = false;
            read.classList.remove('cr-dim');
            for (const x of tools.children) x.disabled = false;
          }
        };
        tools.append(b);
      }
      /* Paste, in the thumb spot (owner: "copy from ChatGPT, Edit, paste, Done is too many steps"): one tap puts the copied
         message in, exactly as copied, and saves it; for a few seconds the button says Undo. When the browser does
         not hand over the copied text, the box opens for a long-press Paste instead. */
      const pasteB = ibtn('paste', 'Paste', 'cr-tool cr-paste');
      pasteB.setAttribute('aria-label', 'Paste the message you copied');
      pasteB.title = 'Paste the message you copied (from ChatGPT or anywhere) and save it';
      let undo = null,
        undoT = 0;
      const rest = () => {
        undo = null;
        relabel(pasteB, 'Paste');
        pasteB.querySelector('.cr-ico').innerHTML = svg('paste');
        delete pasteB.dataset.done;
      };
      const putSave = async (t) => {
        remember(text.value);
        at = -1;
        editing = false;
        text.value = t;
        warned = null;
        paintText();
        read.classList.remove('cr-new');
        void read.offsetWidth;
        read.classList.add('cr-new');
        // not saved: Save base keeps it (owner: nothing is saved until Save base)
      };
      pasteB.onclick = async () => {
        if (busy || !loaded || pasteB.disabled) return;
        clearTimeout(undoT);
        let t = '';
        try {
          t = await navigator.clipboard.readText();
        } catch {
          t = '';
        }
        t = String(t || '')
          .replace(/\r\n/g, '\n')
          .trim();
        if (!t) {
          startEdit();
          text.select();
          note.className = 'cr-sub';
          note.textContent = 'Press and hold in the box, then tap Paste.';
          return;
        }
        if (t === text.value.trim()) {
          note.textContent = 'This message is already here.';
          return;
        }
        const before = saved ?? text.value;
        busy = true;
        pasteB.disabled = true;
        relabel(pasteB, 'Pasting…');
        try {
          await putSave(t);
          void before; // Undo (above the message) takes it back
          relabel(pasteB, 'Pasted ✓');
          pasteB.dataset.done = '1';
          note.className = 'cr-sub';
          note.textContent = 'Pasted. Tap Save to keep it, or Undo.';
          undoT = setTimeout(rest, 1800);
        } catch (e) {
          rest();
          note.className = 'cr-sub';
          note.textContent = e.message; // e.g. a donor message without its payment lines: it stays here to fix
        } finally {
          busy = false;
          pasteB.disabled = false;
          paintText();
        }
      };
      tools.append(pasteB); // moved into the row under it (Undo · Edit · Test · Paste · New) right after
      body.append(tools); // English · Urdu+Eng · Trigger · Style fix
    }
    if (o.extra) body.append(o.extra.el);
    /* the step's other actions: tinted rows in one card (Apple's list buttons) */
    const actions = [];
    if (o.key === 'group' || o.key === 'donor') {
      /* Build message: short questions, the message builds itself; Use brings it back here */
      const b = (buildB = ibtn('pen', 'Build message', 'cr-soft'));
      b.setAttribute('aria-label', 'Build message');
      b.onclick = async () => {
        try {
          await saveAll();
          builderPage(o.key, () => messagePage(MESSAGES[o.key]()));
        } catch (e) {
          note.textContent = e.message;
        }
      };
      actions.push(b);
    }
    if (o.test) {
      const t = (testB = ibtn('send', 'Test', 'cr-soft'));
      t.setAttribute('aria-label', o.testLabel); // the short words show; the full words are its name
      t.title = o.testLabel;
      t.onclick = async () => {
        try {
          note.textContent = await react(t, 'Sending…', 'Sent', async () => {
            await saveAll();
            const out = await o.test();
            try {
              localStorage.setItem(tkey(), testedText()); // this text was tested: step 2 is done
            } catch {
              /* private window: the test still happened, the row just does not remember it */
            }
            return out;
          });
          setTimeout(paintText, 1900); // "✓ Sent" stays on the button a moment, then Looks right is the next tap
        } catch (e) {
          note.textContent = e.message;
          paintText();
        }
      };
      actions.push(t);
    }
    void actions;
    /* the row under the rewrites, in thumb reach: Undo · Edit · Test · Paste · New (Test and Paste in the
       comfortable middle-right) */
    const editT = ibtn('pen', 'Edit', 'cr-tool2');
    editT.setAttribute('aria-label', 'Edit message');
    editT.onclick = () => startEdit(true);
    undoB.classList.add('cr-tool2');
    const tools2 = make('div', 'cr-tools2');
    tools2.setAttribute('role', 'group');
    tools2.setAttribute('aria-label', 'Message tools');
    const pasteTool = body.querySelector('.cr-paste');
    if (testB) relabel(testB, 'Test');
    if (buildB) {
      relabel(buildB, 'New');
      buildB.querySelector('.cr-ico').innerHTML = svg('plus');
      buildB.setAttribute('aria-label', 'Build message');
    }
    editT.title = 'Edit the message';
    undoB.title = 'Undo the last change';
    copyB.title = 'Copy the message';
    editT.classList.add('cr-t-edit');
    testB?.classList.add('cr-t-test');
    if (testB && !testB.title)
      testB.title = 'Test: send it to your own WhatsApp to see how it looks';
    buildB?.classList.add('cr-t-build');
    if (buildB) buildB.title = 'Build message: write a whole new message from four short questions';
    for (const x of [undoB, editT, testB, pasteTool, buildB].filter(Boolean)) {
      x.classList.remove('cr-soft', 'cr-go', 'cr-tool', 'cr-ios-action');
      x.classList.add('cr-tool2');
      tools2.append(x);
    }
    body.append(tools2);
    /* laptop: Save base and Copy are on screen too (a phone keeps them off: its row is full) */
    saveB.title = 'Save base: keep this text as the message';
    saveB.classList.add('cr-lap', 'cr-t-save');
    copyB.classList.add('cr-lap', 'cr-t-copy');
    body.append(saveB, copyB);
    /* Phone and tablet (under 1180px), owner 2026-12-05 ("there is no copy, generate and save base here"; "keep the
       message box we had"): under the message box, the tools the main message page has: Copy · Save base · Generate ·
       More, then ‹ Base ›. These are the same buttons the wide screen shows in its right column, so each keeps its own
       state; they move with the width. */
    const moreB = ibtn('more', 'More', 'cr-capb cr-more');
    moreB.setAttribute('aria-label', 'More: the files sent with this message');
    moreB.title = 'More: the poster, video and PDF sent with it, in order';

    moreB.onclick = () => {
      if ((changed() || o.extra?.changed()) && moreB.dataset.sure !== '1') {
        moreB.dataset.sure = '1';
        note.textContent = 'Not saved. Tap Save to keep it, or More again to go without it.';
        setTimeout(() => delete moreB.dataset.sure, 5000);
        return;
      }
      editPoster();
    };
    const homes = new Map(); // where each one lives on a wide screen (marked before it moves)
    for (const el of [saveB, copyB]) {
      const mark = document.createComment('');
      el.before(mark);
      homes.set(el, mark);
    }
    /* two small icons in the corner of the green box (phone, tablet): Copy and Edit. They press the real buttons. */
    const ms = !!o.check; // Group / Donor message: one layout at every width (owner, 2026-12-06)
    if (o.key === 'group' || ms) {
      const corner = make('span', 'cr-corner');
      for (const [name, label, real] of [
        ['copy', 'Copy the message', () => copyB],
        ['pen', 'Edit message', () => editT],
      ]) {
        const b = btn('', 'cr-corner-b');
        b.innerHTML = svg(name);
        b.setAttribute('aria-label', label);
        b.title = label;
        b.onclick = () => {
          real().onclick?.();
          if (name !== 'copy') return;
          b.innerHTML = svg('check'); // the answer shows where the finger is
          clearTimeout(b._t);
          b._t = setTimeout(() => (b.innerHTML = svg('copy')), 1400);
        };
        corner.append(b);
      }
      main.card.append(corner);
    }
    if (ms) {
      /* owner, 2026-12-06 ("make the buttons better", "reduce text so much"): the same layout at every width.
         The card's bottom row: ‹ n of N › on the left; Undo and Save only when there is something to undo or save;
         then Copy and Edit. Under the card: English · Urdu+En · Trigger · Style, then Test · Paste · Generate · ···
         (··· holds Build new message and, for the group message, the poster and files). */
      const corner = main.card.querySelector('.cr-corner');
      saveB.setAttribute('aria-label', 'Save base');
      saveB.title = 'Save: keep this text as the message';
      relabel(saveB, 'Save');
      saveB.classList.remove('cr-lap', 'cr-capb');
      undoB.classList.remove('cr-tool2');
      corner.prepend(nav, undoB, saveB);
      copyB.classList.remove('cr-lap');
      copyB.classList.add('cr-off');
      editT.classList.add('cr-off');
      vrow.remove();
      vbar.remove();
      regen.classList.remove('cr-capb', 'cr-nav-b');
      regen.classList.add('cr-tool2', 'cr-ib');
      relabel(regen, 'Generate');
      const menu = make('div', 'cr-menu');
      menu.setAttribute('role', 'menu');
      menu.hidden = true;
      const dots = ibtn('more', 'More', 'cr-tool2 cr-dots');
      dots.setAttribute('aria-label', 'More');
      dots.setAttribute('aria-haspopup', 'menu');
      dots.setAttribute('aria-expanded', 'false');
      const shut = (e) => {
        if (e?.target && (menu.contains(e.target) || dots.contains(e.target))) return;
        menu.hidden = true;
        dots.setAttribute('aria-expanded', 'false');
        removeEventListener('pointerdown', shut, true);
      };
      dots.onclick = () => {
        if (!menu.hidden) return shut();
        menu.hidden = false;
        dots.setAttribute('aria-expanded', 'true');
        addEventListener('pointerdown', shut, true);
      };
      if (buildB) {
        relabel(buildB, 'Build new message');
        buildB.querySelector('.cr-ico').innerHTML = svg('pen');
        menu.append(buildB);
      }
      if (o.key === 'group') {
        relabel(moreB, 'Poster and files');
        moreB.setAttribute('aria-label', 'Poster and files');
        moreB.classList.remove('cr-capb');
        moreB.querySelector('.cr-ico').innerHTML = svg('photo');
        menu.append(moreB);
      }
      for (const x of menu.children) {
        x.classList.remove('cr-tool2', 'cr-off');
        x.setAttribute('role', 'menuitem');
        x.addEventListener('click', () => shut());
      }
      if (!menu.children.length) dots.hidden = true;
      tools2.replaceChildren(...[testB, pasteTool, regen, dots, editT, menu].filter(Boolean));
    }
    const wide = matchMedia('(min-width: 1180px)');
    const placeTools = () => {
      if (ms) return;
      if (o.key === 'group') {
        saveB.classList.toggle('cr-lap', wide.matches);
        /* phone: the two small icons in the green box copy and edit, so these two stay out of sight (no twins) */
        copyB.classList.toggle('cr-off', !wide.matches);
        editT.classList.toggle('cr-off', !wide.matches);
      }
      if (wide.matches) {
        vrow.remove();
        vbar.append(nav, regen);
        homes.get(saveB).after(saveB);
      } else if (o.key === 'group') {
        vright.replaceChildren(saveB, regen, moreB);
        vrow.replaceChildren(vright, nav);
        main.box.after(vrow); // under the message box, which keeps its own size
      }
    };
    const onWide = () => {
      if (!body.isConnected) return void wide.removeEventListener('change', onWide); // another page replaced this one
      placeTools();
    };
    wide.addEventListener('change', onWide);
    placeTools();
    if (o.extra) (body.querySelector('.cr-tools') || tools2).before(o.extra.el); // the GIKI question above the rewrites
    newMain = ibtn('plus', 'Write a new one', 'cr-go');
    newMain.setAttribute('aria-label', 'Write a new one');
    newMain.onclick = () => buildB?.onclick();
    body.append(note);
    if (o.check) {
      okB = ibtn('check', 'Looks right', 'cr-go');
      okB.onclick = async () => {
        if (okB.disabled) return;
        const dirty = () => changed() || !!o.extra?.changed();
        // checked before and not changed: nothing to save, go on at once
        if (data.checks[o.check] === 'ok' && !dirty()) return void goNext(o.key);
        okB.disabled = true;
        const here = () => sheet.open && $('csBody').contains(body);
        const stay = () => {
          okB.disabled = false;
          paintText();
        };
        relabel(okB, 'Saving…');
        try {
          if (!fresh) {
            /* only this phone's copy is on the screen: never mark a message that was not read */
            const shown = text.value;
            await fetchIt();
            if (!dirty() && text.value !== shown) {
              note.className = 'cr-sub cr-block';
              note.textContent = 'A newer message came in. Read it, then tap Next.';
              return stay();
            }
          }
          await saveAll(false);
          /* the owner's message rules: say what is wrong first; a second tap keeps the message as it is */
          if (warned !== text.value) {
            const problems =
              found?.sig === rulesSig()
                ? found.problems
                : (await post({ action: 'problems', name: o.check })).problems;
            if (problems?.length) {
              warned = text.value;
              note.className = 'cr-sub cr-block';
              note.textContent = `Check this: ${problems.join(' ')} Fix it, or tap again to keep it.`;
              relabel(okB, 'Next anyway');
              okB.disabled = false;
              return void load();
            }
          }
          note.className = 'cr-sub';
          markChecked(o.check, STEP[o.key].title); // saved behind the next step
          if (here()) goNext(o.key);
        } catch (e) {
          note.textContent = e.message;
          okB.disabled = false;
          paintText();
        }
      };
    }
    if (o.check) {
      nextB = ibtn('next', 'Next', 'cr-go');
      nextB.onclick = () => goNext(o.key);
      saveMain = ibtn('check', 'Save base', 'cr-go');
      saveMain.setAttribute('aria-label', 'Save the message as the base');
      saveMain.onclick = async () => {
        relabel(saveMain, 'Saving…'); // the answer shows where the finger is
        await saveB.onclick();
        relabel(saveMain, 'Save base');
      };
    }
    let doneB = null;
    if (!o.check) {
      /* a step with nothing to check (Volunteer request): Done saves and goes on */
      doneB = ibtn('check', 'Finish', 'cr-go');
      doneB.onclick = async () => {
        doneB.disabled = true;
        try {
          await saveAll(false);
          goNext(o.key);
        } catch (e) {
          note.textContent = e.message;
          doneB.disabled = false;
        }
      };
      /* optional: Skip goes straight to "Case ready" */
      const skip = btn('Skip this step', 'cr-skip', () => caseReady());
      body.append(skip);
    }
    /* mini read (the main screen's rule: 12.5px on a phone, 14px on a computer, never under 11px): small, so the whole
       message is read in one look; a long one shrinks until it fits, and nothing scrolls */
    fit = () => {
      const inner = read.firstElementChild;
      if (read.hidden || !inner || !read.clientHeight) return;
      const set = (px) => read.style.setProperty('font-size', px + 'px', 'important');
      let px = matchMedia('(min-width: 1180px)').matches
        ? 16
        : matchMedia('(min-width: 900px)').matches
          ? 14
          : 12.5;
      set(px);
      while (px > 11 && inner.offsetHeight + 24 > read.clientHeight)
        set((px = Math.max(11, px - 0.5)));
    };
    text.addEventListener('input', paintText);
    if (window.ResizeObserver) new ResizeObserver(fit).observe(read);
    stepSheet(o.key, body, okB || doneB, {
      changed: () => changed() || !!o.extra?.changed(),
      save: saveAll,
    });
    if (o.check) body.querySelector('.cr-hint').before(path);
    if (ms) {
      /* the step's name and 3/5 on one line (tap 3/5 = all steps); the sheet's own title row is not shown */
      sheet.classList.add('cr-mstep');
      const pt = body.querySelector('.cr-ptop');
      pt?.querySelector('small')?.replaceWith(make('h3', 'cr-ptitle', STEP[o.key].title));
      const all = pt?.querySelector('.cr-allsteps');
      if (all) {
        all.textContent = `${STEP[o.key].n}/${NUMBERED.length}`;
        all.setAttribute('aria-label', `All steps (step ${STEP[o.key].n} of ${NUMBERED.length})`);
      }
    }
    /* one line says what to do now, with Undo at its end (no second label line over the message) */
    const hint = body.querySelector('.cr-hint');
    const hrow = make('div', 'cr-hrow');
    hint.replaceWith(hrow);
    hrow.append(hint);
    paintText();
    const had = o.fresh ? null : peek(o.key);
    if (had) use(o.read(had)); // the message is on the screen at once
    fetchIt()
      .then(() => {
        if (!o.fresh) return;
        flash = '✓ Saved';
        setTimeout(() => {
          flash = '';
          paintText();
        }, 1800);
        writeVersions();
      })
      .catch((e) => (note.textContent = e.message));
  }
  /* ---- Build message (owner, 2026-11-30): short questions answered with a tap or a few words, and the message
     builds itself in the preview as you go. Every line has other wordings (tap the line), › makes a whole new
     version (‹ goes back), and Use saves it as the Group or Donor message; the app then writes its wordings from it.
     The amount, donor counts, verse and payment come from the case and the fixed lists: never typed, never made up.
     Owner's rules: no icon in the first line, 💔 ends the story, 🤲 after the Rs. 1,000 line, easy words, no
     "danger", no begging, the payment lines exactly as the owner wrote them, Reply Done at the end. ---- */
  const GLBuild = (() => {
    const WHO = {
      boy: { label: 'Boy', he: 'he', his: 'his', kid: 1 },
      girl: { label: 'Girl', he: 'she', his: 'her', kid: 1 },
      mother: { label: 'Mother', he: 'she', his: 'her', role: 'a mother' },
      father: { label: 'Father', he: 'he', his: 'his', role: 'a father' },
      man: { label: 'Man', he: 'he', his: 'his' },
      woman: { label: 'Woman', he: 'she', his: 'her' },
    };
    const ILL = {
      brain: ['Brain', 'brain treatment'],
      heart: ['Heart', 'heart treatment'],
      kidney: ['Kidney', 'kidney treatment'],
      liver: ['Liver', 'liver treatment'],
      cancer: ['Cancer', 'cancer treatment'],
      surgery: ['Surgery', 'surgery'],
      accident: ['Accident', 'treatment after an accident'],
      burns: ['Burns', 'burn treatment'],
      fees: ['School fees', 'school fees'],
      rent: ['Rent', 'house rent'],
      food: ['Food', 'food for the family'],
    };
    const NOT_MEDICAL = ['fees', 'rent', 'food'];
    const FOR = {
      treatment: ['Treatment', 'treatment'],
      surgery: ['Surgery', 'the surgery'],
      medicine: ['Medicine', 'medicine'],
      tests: ['Tests', 'tests'],
      fees: ['School fees', 'school fees'],
      rent: ['Rent', 'house rent'],
      food: ['Food', 'food'],
    };
    const SOON = { today: 'Today', week: 'This week', none: 'No rush' };
    const NEVER =
      /\b(danger\w*|beg|begs|begging|begged|beggar\w*|gift\w*|dying|die|dies|last chance)\b/i;
    const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
    const money = (n) => Number(n || 0).toLocaleString('en-US');
    const ppl = (n, kind) =>
      n === 1 ? `1 ${kind ? 'kind ' : ''}person` : `${money(n)} ${kind ? 'kind ' : ''}people`;
    const clean = (s) =>
      String(s || '')
        .replace(/[*_~`]+/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    const sentence = (s) => {
      s = clean(s);
      return s ? cap(s).replace(/[\s.!?]*$/, '.') : '';
    };
    const join = (a) =>
      a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1);
    const ageOf = (a) => (String(a.age || '').match(/\d{1,3}/) || [''])[0];

    /* who the message is about: name (or "this child"), pronouns, counts */
    function person(a, c) {
      const w = WHO[a.who] || {};
      const name = clean(a.name).slice(0, 40);
      const fallback = w.kid
        ? 'this child'
        : w.role
          ? 'this ' + a.who
          : a.who
            ? 'this ' + a.who
            : 'this family';
      const they = !a.who && !name;
      const left = Math.max(0, Math.round(Number(c.left) || 0));
      return {
        w,
        name,
        N: name || fallback,
        he: they ? 'they' : w.he || 'he',
        his: they ? 'their' : w.his || 'his',
        fem: w.he === 'she',
        left,
        n2: Math.ceil(left / 2000),
        n1: Math.ceil(left / 1000),
        L: money(left),
        medical: !(a.ill || []).length || (a.ill || []).some((k) => !NOT_MEDICAL.includes(k)),
      };
    }

    /* the first line: the same idea in English and in Urdu, so switching language keeps the idea */
    function hooks(a, c) {
      const p = person(a, c);
      const { N, w } = p;
      const Ns = cap(N) + "'s";
      const today = a.soon === 'today';
      const en = [
        p.medical
          ? `Doctors can treat ${cap(N)}. ${cap(p.his)} family cannot pay.`
          : `${cap(N)} needs help. ${cap(p.his)} family cannot pay.`,
        `Just ${ppl(p.n2)} can finish this today.`,
        `If you are reading this, ${N} needs you.`,
        w.kid
          ? `${Ns} mother has done all she can. Now it is our turn.`
          : a.who === 'mother'
            ? `${Ns} children are waiting for her to come home.`
            : a.who === 'father'
              ? `${Ns} children are waiting for their father.`
              : `${Ns} family has done all they can. Now it is our turn.`,
        w.kid
          ? `${cap(N)} cannot ask you for help. So we are asking.`
          : `${cap(N)} did not want to ask. The family had no choice.`,
        p.n1 === 1
          ? `One person. Rs. ${p.L}. That is all ${N} needs.`
          : `${ppl(p.n1)}. Rs. 1,000 each. That is all ${N} needs.`,
        today
          ? `${cap(N)} needs this today, not tomorrow.`
          : `Your Rs. 1,000 can be the reason ${N} gets help.`,
        `Please don't scroll past ${N}.`,
        `${cap(N)} is waiting for people like you.`,
      ];
      const ur = [
        p.medical
          ? `ڈاکٹر ${N} کا علاج کر سکتے ہیں، مگر گھر والوں کے پاس پیسے نہیں۔`
          : `${N} کو مدد چاہیے، گھر والوں کے پاس پیسے نہیں۔`,
        p.n2 === 1
          ? 'صرف ایک شخص آج یہ کام پورا کر سکتا ہے۔'
          : `صرف ${p.n2} لوگ آج یہ کام پورا کر سکتے ہیں۔`,
        `اگر آپ یہ پڑھ رہے ہیں تو ${N} کو آپ کی ضرورت ہے۔`,
        w.kid
          ? `${N} کی ماں سب کچھ کر چکی ہے، اب ہماری باری ہے۔`
          : a.who === 'mother'
            ? `${N} کے بچے ماں کے گھر آنے کا انتظار کر رہے ہیں۔`
            : a.who === 'father'
              ? `${N} کے بچے اپنے والد کا انتظار کر رہے ہیں۔`
              : `${N} کے گھر والے سب کچھ کر چکے ہیں، اب ہماری باری ہے۔`,
        `${N} خود مدد نہیں مانگ ${p.fem ? 'سکتی' : 'سکتا'}، اس لیے ہم آپ سے کہہ رہے ہیں۔`,
        p.n1 === 1
          ? `ایک شخص، ${p.L} روپے، بس اتنا ہی چاہیے۔`
          : `${p.n1} لوگ، ایک ایک ہزار روپے، بس اتنا ہی چاہیے۔`,
        today
          ? `${N} کو یہ مدد آج چاہیے، کل نہیں۔`
          : `آپ کے ایک ہزار روپے ${N} کی مدد کی وجہ بن سکتے ہیں۔`,
        `${N} کو نظر انداز نہ کریں۔`,
        `${N} آپ جیسے لوگوں کا انتظار کر ${p.fem ? 'رہی' : 'رہا'} ہے۔`,
      ];
      return a.lang === 'en' ? en : ur;
    }

    /* the case in the owner's words (typed or said), or from the chips when nothing was typed */
    function facts(a, c) {
      // the owner's own words are kept whole (medical words and every fact); a very long text ends at a full stop
      let typed = sentence(a.words);
      if (typed.length > 900)
        typed = typed.slice(0, 900).replace(/[^.!?]*$/, '') || typed.slice(0, 900);
      if (typed) return typed;
      const ill = (a.ill || []).filter((k) => ILL[k]).map((k) => ILL[k][1]);
      if (!ill.length) return '';
      const p = person(a, c);
      return `${cap(p.he)} ${p.he === 'they' ? 'need' : 'needs'} ${join(ill)}.`;
    }
    function intros(a, c) {
      const p = person(a, c);
      if (!p.name) return [''];
      const age = ageOf(a);
      const years = age ? `${age} year${age === '1' ? '' : 's'} old` : '';
      if (p.w.role)
        return age
          ? [`${p.name} is ${p.w.role}, ${years}.`, `This is ${p.name}, ${p.w.role}.`]
          : [`This is ${p.name}, ${p.w.role}.`, `${p.name} is ${p.w.role}.`];
      return age
        ? [`${p.name} is ${age}.`, `${p.name} is only ${years}.`, `This is ${p.name}, ${years}.`]
        : [`This is ${p.name}.`, `${p.name} needs our help.`];
    }

    /* the owner's payment lines, from the saved message, exactly as written (ends at the GiveLife line) */
    function payment(text) {
      const lines = String(text || '')
        .trim()
        .split('\n');
      for (let i = lines.length - 1; i >= 0; i--) {
        if (/\b0?\d{10,12}\b/.test(lines[i].replace(/[* ]/g, ''))) {
          const start = i && /easypaisa|jazz\s?cash|account/i.test(lines[i - 1]) ? i - 1 : i;
          const tail = lines.slice(start);
          const end = tail.findIndex((l) => l.includes('GiveLife'));
          let stop = end < 0 ? tail.length : end + 1;
          if (/^\s*[—-]\s*GiveLife/i.test(tail[stop] || '')) stop++; // the signature line under it
          return tail.slice(0, stop).join('\n').trim();
        }
      }
      return '';
    }

    /* every line of the message, in order: {key, label, text, n (how many wordings), glue (no blank line before)} */
    function lines(a, c) {
      const p = person(a, c);
      const pick = a.pick || {};
      const at = (key, list) =>
        list[(((pick[key] || 0) % list.length) + list.length) % list.length];
      const group = a.target === 'group';
      const ur = a.lang !== 'en';
      const out = [];
      const add = (key, label, list, glue) => {
        const text = list.length ? at(key, list) : '';
        out.push({ key, label, text, n: list.length, glue: !!glue });
      };
      const H = hooks(a, c);
      add('hook', 'First line', p.name || a.who ? H.map((h) => `*${h}*`) : []);
      const f = facts(a, c);
      const I = intros(a, c);
      add(
        'story',
        'The story',
        f || p.name ? I.map((i) => `_${clean(i + ' ' + f)}_` + (f ? ' 💔' : '')) : [],
      );
      if (group) {
        const V = (c.verses || []).map((v) => (ur ? v.ur : v.en)).filter(Boolean);
        if (V.length) add('verse', 'Verse', V);
      }
      const why = FOR[a.for] ? FOR[a.for][1] : 'treatment';
      const L = money(p.left);
      add(
        'amount',
        'Amount left',
        group
          ? [`🔴 Rs. ${L} LEFT`, `🔴 *Rs. ${L} LEFT* for ${why}`, `🔴 Only Rs. ${L} left`]
          : [
              `💰 *_Rs. ${L} still needed for ${why}._*`,
              `💰 *_Only Rs. ${L} left for ${why}._*`,
              `💰 *_Rs. ${L} more is needed for ${why}._*`,
            ],
      );
      if (a.soon === 'today')
        add('soon', 'How soon', ['_Needed today._', '_It cannot wait. Needed today._'], true);
      if (a.soon === 'week')
        add('soon', 'How soon', ['_Needed this week._', '_Needed in the next few days._'], true);
      /* Rs. 2,000 first, then Rs. 1,000; one person when Rs. 1,000 or less is left */
      const two = ppl(p.n2),
        one = ppl(p.n1),
        kind = ppl(p.n2, true);
      add(
        'people',
        'How many people',
        p.n1 <= 1
          ? group
            ? [
                `• *_Just 1 kind person donating Rs. ${L} can complete this amount._* 🤲`,
                `• *_Just 1 person giving Rs. ${L} can finish this._* 🤲`,
                `• *_1 person donating Rs. ${L} can help ${p.N}._* 🤲`,
              ]
            : [
                `*_Just 1 person donating Rs. ${L}_* 🤲`,
                `*_Just 1 person giving Rs. ${L}_* 🤲`,
                `*_1 person × Rs. ${L}_* 🤲`,
              ]
          : group
            ? [
                `• *_Just ${kind} donating Rs. 2,000 or ${one} donating Rs. 1,000 can complete this amount._* 🤲`,
                `• *_Just ${two} giving Rs. 2,000 or ${one} giving Rs. 1,000 can finish this._* 🤲`,
                `• *_${cap(two)} donating Rs. 2,000 or ${one} donating Rs. 1,000 can help ${p.N}._* 🤲`,
              ]
            : [
                `*_Just ${two} donating Rs. 2,000_*\n*_OR ${one} donating Rs. 1,000_* 🤲`,
                `*_Just ${two} giving Rs. 2,000_*\n*_OR ${one} giving Rs. 1,000_* 🤲`,
                `*_${cap(two)} × Rs. 2,000_*\n*_OR ${one} × Rs. 1,000_* 🤲`,
              ],
      );
      add(
        'ask',
        'Last line',
        ur
          ? [
              '_اگر آپ یہ پڑھ رہے ہیں تو یہ آپ ہی ہیں۔_',
              'یہ نہ سوچیں کہ کوئی اور مدد کر دے گا۔',
              '_یہ پیغام آپ تک کسی وجہ سے پہنچا ہے۔_',
            ]
          : [
              "_If you are reading this, it's you._ Don't wait for someone else.",
              "Please don't think someone else will help.",
              "_This reached you for a reason._ Don't wait for someone else.",
            ],
      );
      /* payment lines as saved; Reply Done goes before the signature line when there is one */
      const pay = (
        payment(group ? c.pay?.group : c.pay?.donor) ||
        payment(c.pay?.donor) ||
        payment(c.pay?.group) ||
        c.footer ||
        ''
      ).split('\n');
      const sign = pay.length > 1 && /^\s*[—-]/.test(pay.at(-1)) ? pay.pop() : '';
      add('pay', 'Payment', [pay.join('\n').trim()].filter(Boolean));
      add(
        'done',
        'Reply Done',
        ['Reply *Done* after you donate.', 'Reply *Done* after donating.'].map((d) =>
          sign ? d + '\n' + sign : d,
        ),
      );
      return out;
    }
    const text = (L) =>
      L.filter((l) => l.text)
        .map((l, i) => (i && l.glue ? '\n' : i ? '\n\n' : '') + l.text)
        .join('');

    /* the live check under the preview: read time, and why it cannot be used yet */
    function check(a, c, txt) {
      const p = person(a, c);
      const words = txt.split(/\s+/).filter(Boolean).length;
      const secs = Math.max(3, Math.round(words / 4)); // about 240 words a minute
      let why = '';
      const typed = clean(a.words);
      const bad = (typed + ' ' + clean(a.name)).match(NEVER);
      const said = [...typed.matchAll(/rs\.?\s*([\d,]{3,})/gi)].map((m) =>
        Number(m[1].replace(/,/g, '')),
      );
      if (p.left <= 0) why = 'The amount left is Rs. 0';
      else if (!p.name) why = 'Add a name';
      else if (!facts(a, c)) why = 'Say what is wrong';
      else if (bad) why = `Take out "${bad[0]}"`;
      else if (said.some((n) => n !== p.left))
        why = `Your words say Rs. ${money(said.find((n) => n !== p.left))}, the case says Rs. ${money(p.left)}`;
      return { ok: !why, why, secs };
    }

    /* WhatsApp's *bold* and _italic_ for the preview (the text is escaped first) */
    const esc = (s) =>
      s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
    const wa = (s) =>
      esc(s)
        .replace(/\*_([^*\n]+?)_\*/g, '<strong><em>$1</em></strong>')
        .replace(/\*([^*\n]+?)\*/g, '<strong>$1</strong>')
        .replace(/(^|[\s(])_([^_\n]+?)_(?=$|[\s.,!?)])/gm, '$1<em>$2</em>')
        .replace(/\n/g, '<br>');
    return { WHO, ILL, FOR, SOON, NEVER, hooks, lines, text, check, payment, wa };
  })();
  window.GLBuild = GLBuild; // the tests read every combination through this

  /* a small segmented control (2 or 3 choices) */
  function segmented(name, options, value, onPick) {
    const el = make('div', 'mb-seg');
    el.setAttribute('role', 'radiogroup');
    el.setAttribute('aria-label', name);
    const paint = (v) => {
      for (const b of el.children) b.setAttribute('aria-checked', String(b.dataset.v === v));
    };
    for (const [v, label, full] of options) {
      const b = btn(label, 'mb-seg-b', () => {
        paint(v);
        onPick(v);
      });
      if (full) b.setAttribute('aria-label', full); // short word on screen, the full name for screen readers
      b.dataset.v = v;
      b.setAttribute('role', 'radio');
      el.append(b);
    }
    paint(value);
    return el;
  }
  const segRow = (...els) => {
    const row = make('div', 'mb-segrow');
    row.append(...els);
    return row;
  };
  /* tap chips: one choice (tap again to clear, unless one is required) or many */
  function chips(name, options, chosen, multi, onPick, required) {
    const el = make('div', 'mb-chips');
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', name);
    const set = new Set(multi ? chosen : chosen ? [chosen] : []);
    for (const [v, label] of options) {
      const b = btn(label, 'mb-chip');
      b.dataset.v = v;
      b.setAttribute('aria-label', label); // its name stays the word (the ✓ is only a look)
      b.setAttribute('aria-pressed', String(set.has(v)));
      b.onclick = () => {
        if (multi) set.has(v) ? set.delete(v) : set.add(v);
        else if (set.has(v) && !required) set.clear();
        else {
          set.clear();
          set.add(v);
        }
        for (const x of el.children) x.setAttribute('aria-pressed', String(set.has(x.dataset.v)));
        onPick(multi ? [...set] : [...set][0] || '');
      };
      el.append(b);
    }
    return el;
  }

  const BSTEPS = ['Who needs help?', 'What is wrong?', 'Pick the first line'];
  const LAST = BSTEPS.length - 1;
  /* the Build message page, in the case sheet. target: 'group' | 'donor'; back: where ‹ Back on step 1 goes */
  function builderPage(target, back) {
    const pick0 = { hook: 0, story: 0, verse: 0, amount: 0, soon: 0, people: 0, ask: 0, done: 0 };
    const a = {
      who: '',
      name: data?.case?.name || '',
      age: '',
      ill: [],
      words: '',
      for: 'treatment',
      soon: 'none',
      lang: 'ur_en',
      target: target || 'group',
      pick: { ...pick0 },
    };
    const c = { left: data?.case?.left || 0, verses: [], footer: '', pay: {} };
    let versions = [a.pick],
      fixed = null, // the text after Style fix (null = the lines as built from the answers)
      manual = null, // Write myself: null = off, else the owner types or pastes the whole message
      manualDraft = null,
      v = 0,
      step = 0,
      hookAt = 0,
      touched = false,
      cw = null,
      timer = 0,
      queue = Promise.resolve();

    const body = make('div', 'cr-prepare cr-page cr-build');
    body.dataset.k = 'build';
    /* the live preview: a WhatsApp bubble; every line is a button that shows its next wording */
    const pv = make('div', 'mb-pv');
    const ptop = make('div', 'mb-ptop');
    const vnav = make('span', 'mb-vnav');
    const vprev = btn('‹', 'cr-nav-b');
    vprev.setAttribute('aria-label', 'Previous version');
    const vnext = ibtn('redo', 'Try another', 'mb-try'); // a whole new version of the message
    vnav.append(vprev, vnext);
    const pill = make('span', 'mb-pill');
    pill.setAttribute('role', 'status');
    ptop.append(pill); // reading time and Ready: one line on top of the preview
    const bubble = make('div', 'mb-bubble');
    bubble.setAttribute('role', 'group');
    bubble.setAttribute('aria-label', 'The message. Tap a line for another wording.');
    pv.append(ptop, bubble);
    const dots = make('div', 'mb-dots');
    dots.setAttribute('aria-label', 'Steps');
    BSTEPS.forEach((t, i) => {
      const d = btn('', 'mb-dot', () => go(i));
      d.setAttribute('aria-label', `Step ${i + 1} of ${BSTEPS.length}: ${t}`);
      dots.append(d);
    });
    const q = make('div', 'mb-q');
    /* the controls sit low, in thumb reach: the four steps (tap one to jump) and ‹ Try another */
    const ctl = make('div', 'mb-ctl');
    /* Style fix (the same one as on the message page): the same words laid out in the owner's structure */
    const styleB = ibtn('spark', 'Style fix', 'mb-try mb-style');
    styleB.setAttribute('aria-label', 'Style fix');
    const fixedEl = make('div', 'mb-fixed');
    ctl.append(dots, styleB, vnav);
    /* Write myself: the owner types or pastes the whole message (it starts from what was built) */
    const manualEl = make('textarea', 'cr-text mb-manual');
    manualEl.dir = 'auto';
    manualEl.setAttribute('aria-label', 'Write the message myself');
    manualEl.placeholder = 'Write or paste your message here';
    const mrow = make('div', 'mb-mrow');
    const writeB = ibtn('pen', 'Write myself', 'mb-try mb-write');
    writeB.setAttribute('aria-label', 'Write myself');
    body.append(pv, mrow, q, ctl); // the options, then the steps and Try another: both low, above Next
    /* the whole message shows at a small size so nothing scrolls: it shrinks (12px down to 11px) to fit its box */
    const fitBubble = () => {
      if (!bubble.clientHeight) return;
      const set = (px) => bubble.style.setProperty('font-size', px + 'px', 'important');
      let px = matchMedia('(min-width: 900px)').matches ? 13 : 12;
      set(px);
      while (px > 11 && bubble.scrollHeight > bubble.clientHeight + 1) set((px -= 0.5));
    };
    if (window.ResizeObserver) new ResizeObserver(fitBubble).observe(bubble);

    const els = {};
    let order = '';
    function paint() {
      /* no "What is the money for?" screen (owner, 2026-12-01: not needed): the money is for what the Problem answer
         says (surgery, school fees, rent, food) or treatment, and no urgency is ever added */
      a.for = (a.ill || []).find((k) => GLBuild.FOR[k]) || 'treatment';
      a.soon = 'none';
      const L = GLBuild.lines(a, c);
      for (const line of L) {
        let el = els[line.key];
        const tappable = line.n > 1 && !!line.text;
        if (!el || el.tagName !== (tappable ? 'BUTTON' : 'DIV')) {
          el = els[line.key] = tappable ? btn('', 'mb-line') : make('div', 'mb-line');
          el.dataset.key = line.key;
          el.dir = 'auto';
          el.addEventListener('animationend', () => el.classList.remove('mb-new')); // moving it never glows again
          el.dataset.text = '\u0000';
          if (tappable)
            el.onclick = () => {
              a.pick[line.key] = (a.pick[line.key] || 0) + 1;
              changed();
            };
        }
        el.classList.toggle('mb-glue', line.glue);
        el.classList.toggle('mb-sk', !line.text);
        if (el.dataset.text !== line.text) {
          const first = el.dataset.text === '\u0000';
          el.dataset.text = line.text;
          el.innerHTML = line.text ? GLBuild.wa(line.text) : '';
          if (!first && line.text) {
            el.classList.remove('mb-new');
            void el.offsetWidth; // restart the glow
            el.classList.add('mb-new');
          }
        }
        if (tappable) {
          const i = ((a.pick[line.key] || 0) % line.n) + 1;
          el.setAttribute(
            'aria-label',
            `${line.label}, wording ${i} of ${line.n}. Tap for another.`,
          );
        }
      }
      const keys = L.map((l) => l.key).join();
      if (keys !== order) {
        order = keys;
        bubble.replaceChildren(...L.map((l) => els[l.key]));
      }
      let txt = GLBuild.text(L);
      if (fixed !== null) {
        txt = fixed; // after Style fix the preview shows the fixed layout, and Use saves it
        fixedEl.innerHTML = miniRead(fixed);
        if (bubble.firstElementChild !== fixedEl || bubble.childElementCount !== 1)
          bubble.replaceChildren(fixedEl);
        order = '#fixed';
      }
      const ck = GLBuild.check(a, c, txt);
      pill.textContent = `Reads in ${ck.secs} s · ` + (ck.ok ? '✓ Ready' : ck.why);
      pill.dataset.ok = ck.ok ? '1' : '0';
      requestAnimationFrame(fitBubble);
      vprev.hidden = v === 0;
      if (step === LAST) {
        nextB.disabled = !ck.ok;
        nextB.title = ck.ok ? '' : ck.why;
      }
      return txt;
    }
    /* answers are kept with the case (phone and computer), a moment after the last change */
    const keep = () =>
      (queue = queue
        .then(async () => {
          if (!cw) return;
          const answers = {
            who: a.who,
            name: a.name,
            age: a.age,
            ill: a.ill,
            words: a.words,
            for: a.for,
            soon: a.soon,
            lang: a.lang,
            target: a.target,
            pick: a.pick,
          };
          const r = await call('/case-message', {
            action: 'save',
            case_id: cw.case_id,
            revision: cw.revision,
            details: cw.details || '',
            text: cw.text || '',
            style: cw.style || 'ur_en',
            builder: answers,
          });
          cw = { ...cw, ...r };
        })
        .catch(() =>
          call('/case-message')
            .then((d) => (cw = d))
            .catch(() => {}),
        ));
    function changed() {
      touched = true;
      fixed = null; // a new answer or version builds the lines again
      paint();
      clearTimeout(timer);
      timer = setTimeout(keep, 700);
    }
    const flush = () => {
      if (!timer) return queue;
      clearTimeout(timer);
      timer = 0;
      return keep();
    };

    vprev.onclick = () => {
      if (v > 0) a.pick = versions[--v];
      changed();
    };
    vnext.onclick = () => {
      if (v < versions.length - 1) a.pick = versions[++v];
      else {
        /* a new version: every line moves to its next wording and the first line to a new idea */
        const n = {};
        for (const k of Object.keys(pick0)) n[k] = (a.pick[k] || 0) + 1;
        n.hook = (a.pick.hook || 0) + 1;
        versions = versions.slice(0, v + 1).concat([n]);
        a.pick = versions[++v];
      }
      changed();
    };

    styleB.onclick = async () => {
      try {
        await react(styleB, 'Fixing…', 'Style OK', async () => {
          const r = await call('/style-fix', { text: manual !== null ? manualEl.value : paint() });
          if (r.changed && r.text) {
            if (manual !== null) {
              manualEl.value = r.text;
              paintManual();
            } else {
              fixed = r.text;
              paint();
            }
          }
        });
      } catch (e) {
        $('csError').textContent = e.message;
      }
    };
    const heading = (t, sub) => {
      const h = make('h3', 'mb-h', t);
      h.tabIndex = -1;
      const hr = make('div', 'mb-hrow');
      hr.append(h, writeB);
      /* the four questions as named steps: done ✓, this one (blue), still to come */
      const sp = make('ol', 'cr-path mb-step');
      sp.setAttribute('aria-label', `Step ${step + 1} of ${BSTEPS.length}`);
      ['Who', 'Problem', 'First line'].forEach((w, i) => {
        const li = make('li', 'cr-pstep');
        li.tabIndex = 0; // tap a step to go to it (the dots under the message are gone: one set of steps)
        li.setAttribute('role', 'button');
        li.onclick = () => go(i);
        li.onkeydown = (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), go(i));
        li.dataset.s = i < step ? 'ok' : i === step ? 'now' : 'todo';
        li.append(make('span', 'cr-pno', i < step ? '✓' : String(i + 1)), make('span', '', w));
        if (i === step) li.setAttribute('aria-current', 'step');
        sp.append(li);
      });
      return [sp, hr, ...(sub ? [make('p', 'mb-sub', sub)] : [])];
    };
    const label = (t) => make('p', 'mb-label', t);
    function field(name, value, attrs, onInput) {
      const row = make('label', 'mb-field');
      const input = make('input');
      Object.assign(input, attrs);
      input.value = value;
      input.setAttribute('aria-label', name);
      input.addEventListener('input', () => onInput(input.value));
      row.append(make('span', 'mb-field-k', name), input);
      return row;
    }
    const STEPS = [
      () => {
        const card = make('div', 'cr-card');
        card.append(
          field(
            'Name',
            a.name,
            { autocomplete: 'off', maxLength: 40, enterKeyHint: 'next' },
            (x) => {
              a.name = x;
              changed();
            },
          ),
          field(
            'Age',
            a.age,
            { inputMode: 'numeric', autocomplete: 'off', maxLength: 3, placeholder: 'Optional' },
            (x) => {
              a.age = x;
              changed();
            },
          ),
        );
        return [
          ...heading(BSTEPS[0]),
          chips(
            'Who',
            Object.entries(GLBuild.WHO).map(([k, w]) => [k, w.label]),
            a.who,
            false,
            (x) => {
              a.who = x;
              changed();
            },
          ),
          card,
        ];
      },
      () => {
        const card = make('div', 'cr-card mb-words');
        const t = make('textarea', 'cr-text');
        t.rows = 3;
        t.maxLength = 900;
        t.value = a.words;
        t.placeholder = 'In your words: what happened, what doctors said…';
        t.setAttribute('aria-label', 'In your words');
        t.addEventListener('input', () => {
          a.words = t.value;
          changed();
        });
        card.append(t);
        const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (SR) {
          /* say it instead of typing: the words appear in the box and in the message as you speak */
          const mic = btn('', 'mb-mic');
          mic.innerHTML = svg('mic');
          mic.setAttribute('aria-label', 'Speak');
          mic.setAttribute('aria-pressed', 'false');
          let rec = null;
          mic.onclick = () => {
            if (rec) return rec.stop();
            const base = t.value ? t.value.replace(/\s*$/, ' ') : '';
            rec = new SR();
            rec.lang = 'en-US';
            rec.interimResults = true;
            rec.onresult = (e) => {
              t.value = base + [...e.results].map((r) => r[0].transcript).join(' ');
              a.words = t.value;
              changed();
            };
            rec.onend = rec.onerror = () => {
              rec = null;
              mic.setAttribute('aria-pressed', 'false');
            };
            mic.setAttribute('aria-pressed', 'true');
            rec.start();
          };
          card.append(mic);
        }
        return [
          ...heading(BSTEPS[1], 'Tap all that fit, or type.'),
          chips(
            'What is wrong',
            Object.entries(GLBuild.ILL).map(([k, x]) => [k, x[0]]),
            a.ill,
            true,
            (x) => {
              a.ill = x;
              changed();
            },
          ),
          card,
        ];
      },
      () => {
        const list = make('div', 'cr-card mb-hooks');
        list.setAttribute('role', 'radiogroup');
        list.setAttribute('aria-label', 'First line');
        const paintHooks = () => {
          const H = GLBuild.hooks(a, c);
          const chosen = (((a.pick.hook || 0) % H.length) + H.length) % H.length;
          const rows = [0, 1, 2].map((i) => (hookAt + i) % H.length);
          if (!rows.includes(chosen)) rows[0] = chosen; // the chosen line always shows
          list.replaceChildren(
            ...rows.map((i) => {
              const b = btn('', 'mb-hook');
              b.setAttribute('role', 'radio');
              b.setAttribute('aria-checked', String(i === chosen));
              b.dir = 'auto';
              b.append(make('span', 'mb-tick', i === chosen ? '✓' : ''), make('span', '', H[i]));
              b.onclick = () => {
                a.pick.hook = i;
                changed();
                paintHooks();
              };
              return b;
            }),
            more,
          );
        };
        const more = ibtn('redo', '3 new first lines', 'cr-ios-action mb-more');
        more.onclick = () => {
          const H = GLBuild.hooks(a, c);
          hookAt = (hookAt + 3) % H.length;
          a.pick.hook = hookAt;
          changed();
          paintHooks();
        };
        paintHooks();
        return [
          ...heading(BSTEPS[2], 'Tap one. ↻ shows 3 new ones.'),
          /* language and where it goes, side by side in one row (the message keeps its room) */
          segRow(
            segmented(
              'Language',
              [
                ['en', 'English'],
                ['ur_en', 'Urdu + Eng', 'Urdu + English'],
              ],
              a.lang,
              (x) => {
                a.lang = x;
                changed();
                paintHooks();
              },
            ),
            segmented(
              'Send it as',
              [
                ['group', 'Group', 'Group message'],
                ['donor', 'Donor', 'Donor message'],
              ],
              a.target,
              (x) => {
                a.target = x;
                changed();
              },
            ),
          ),
          list,
        ];
      },
    ];

    const backB = ibtn('back', 'Back', 'cr-soft cr-back');
    const nextB = ibtn('next', 'Next', 'cr-go');
    function go(i) {
      step = i;
      q.replaceChildren(...STEPS[i]());
      [...dots.children].forEach((d, n) => {
        if (n === i) d.setAttribute('aria-current', 'step');
        else d.removeAttribute('aria-current');
        d.dataset.done = n < i ? '1' : '0';
      });
      nextB.querySelector('.cr-ico').innerHTML = svg(i === LAST ? 'check' : 'next');
      relabel(nextB, i === LAST ? 'Use this message' : 'Next');
      nextB.disabled = false;
      nextB.title = '';
      paint();
      $('csBody').scrollTop = 0; // the question sits right under the message
      if (sheet.open) q.querySelector('.mb-h')?.focus({ preventScroll: true });
    }
    /* Write myself: the box shows instead of the preview; the questions step aside */
    const manualCheck = (txt) => {
      const bad = txt.match(GLBuild.NEVER);
      const words = txt.split(/\s+/).filter(Boolean).length;
      const why = !txt.trim() ? 'Write the message' : bad ? `Take out "${bad[0]}"` : '';
      return { ok: !why, why, secs: Math.max(3, Math.round(words / 4)) };
    };
    function paintManual() {
      const ck = manualCheck(manualEl.value);
      pill.textContent = `Reads in ${ck.secs} s · ` + (ck.ok ? '✓ Ready' : ck.why);
      pill.dataset.ok = ck.ok ? '1' : '0';
      nextB.disabled = !ck.ok;
      nextB.title = ck.ok ? '' : ck.why;
    }
    manualEl.addEventListener('input', paintManual);
    mrow.append(
      label('Send it as'),
      segmented(
        'Send it as',
        [
          ['group', 'Group message'],
          ['donor', 'Donor message'],
        ],
        a.target,
        (x) => {
          a.target = x;
        },
      ),
    );
    function startManual() {
      if (manual !== null) return;
      manual = manualDraft ?? (fixed !== null ? fixed : paint());
      manualEl.value = manual;
      body.classList.add('mb-writing');
      bubble.replaceWith(manualEl);
      nextB.querySelector('.cr-ico').innerHTML = svg('check');
      relabel(nextB, 'Use this message');
      paintManual();
      manualEl.focus();
    }
    function stopManual() {
      manualDraft = manualEl.value; // kept: Write myself again continues from it
      manual = null;
      body.classList.remove('mb-writing');
      manualEl.replaceWith(bubble);
      go(step); // the questions come back, with the right button label
    }
    writeB.onclick = startManual;
    backB.onclick = async () => {
      if (manual !== null) return stopManual();
      if (step > 0) return go(step - 1);
      await flush();
      back();
    };
    /* Use: save the text as the Group or Donor message and open it (its other wordings are written from it) */
    async function use(txt) {
      try {
        await react(nextB, 'Saving…', 'Saved', async () => {
          if (a.target === 'group') await call('/focus-bank', { kind: 'group', text: txt });
          else await call('/donor-messages', { action: 'base', text: txt });
          await flush();
        });
        await load().catch(() => {});
        const o = MESSAGES[a.target]();
        o.fresh = true; // it opens on the message and writes its wordings from it (read them with ‹ ›)
        messagePage(o);
      } catch (e) {
        $('csError').textContent = e.message;
      }
    }
    nextB.onclick = async () => {
      if (manual !== null) {
        const ck = manualCheck(manualEl.value);
        if (!ck.ok) return void ($('csError').textContent = ck.why);
        return use(manualEl.value.trim());
      }
      if (step < LAST) return go(step + 1);
      const txt = paint();
      const ck = GLBuild.check(a, c, txt);
      if (!ck.ok) return void ($('csError').textContent = ck.why);
      return use(txt);
    };

    openSheet('Build message', body, [], true);
    $('csFoot').replaceChildren(backB, nextB);
    go(0);
    /* fill in what the case already knows (verses, payment, last answers) without ever waiting on it */
    call('/case-message')
      .then((d) => {
        cw = d;
        c.verses = d.verses || [];
        c.footer = d.footer || '';
        if (typeof d.left === 'number') c.left = d.left;
        const b = d.builder;
        if (b && !touched) {
          for (const k of ['who', 'name', 'age', 'words', 'for', 'soon', 'lang'])
            if (typeof b[k] === 'string') a[k] = b[k];
          if (Array.isArray(b.ill)) a.ill = b.ill.filter((k) => GLBuild.ILL[k]);
          if (!target && (b.target === 'group' || b.target === 'donor')) a.target = b.target;
          if (b.pick && typeof b.pick === 'object') a.pick = versions[0] = { ...pick0, ...b.pick };
          go(step);
        } else paint();
        if (touched) {
          clearTimeout(timer); // what was typed before the case answered is kept now
          timer = setTimeout(keep, 700);
        }
      })
      .catch(() => {});
    call('/focus-bank?kind=group')
      .then((d) => {
        c.pay.group = d.source || '';
        paint();
      })
      .catch(() => {});
    call('/donor-messages')
      .then((d) => {
        c.pay.donor = d.base || d.origin || '';
        paint();
      })
      .catch(() => {});
  }
  async function testGroup() {
    for (let i = 0; i < 3; i++) {
      const r = await call('/test', {
        message: $('csBody').querySelector('[data-k="group"] textarea').value,
      });
      if (r.code !== 'SUCCESS')
        throw Error(
          r.message || `Test ${i + 1} was not confirmed. Check the Test group before trying again.`,
        );
    }
    return 'Sent 3 to your Test group. Look at them there, then tap Looks right.';
  }
  async function testDonor() {
    for (let i = 0; i < 3; i++) {
      const r = await call('/donor-messages', { action: 'test', poster: true, files: i === 0 });
      if (r.code && r.code !== 'SUCCESS')
        throw Error(
          r.message || `Test ${i + 1} was not confirmed. Check WhatsApp before trying again.`,
        );
    }
    return 'Sent 3 tests to your WhatsApp. Check Bhai or Sister is right, then tap Looks right.';
  }
  /* The poster screen is step 2's page: closing it comes back to Prepare case (never to Settings). */
  function editPoster() {
    sheet.close();
    // computer: the page stays beside the panel, the poster takes the panel's place (after the sheet's own close)
    setTimeout(() => page.classList.add('cr-side'), 0);
    const dlg = document.getElementById('posterDialog');
    if (dlg) dlg.dataset.returnRoute = 'case';
    window.DonorHub?.openPoster?.();
    /* the poster screen is step 2: the same bars on top, and Next goes on to the Group message */
    let onward = false;
    let nextB = null;
    if (dlg) {
      dlg.querySelector('.cr-progress')?.remove();
      dlg.prepend(progress('poster'));
      const sub = dlg.querySelector('.poster-sub');
      if (sub) {
        sub.dataset.was = sub.textContent;
        sub.textContent = STEP.poster.hint;
      }
      const bar = dlg.querySelector('.donor-form-actions');
      nextB = ibtn('next', 'Next', 'cr-poster-next');
      nextB.onclick = () => {
        onward = true;
        dlg.close();
      };
      bar?.append(nextB);
      /* the step buttons on top: ‹ (none before the poster) and Group › go on, the same as Next */
      // All steps on the poster screen: close it and the list comes back
      const all = dlg.querySelector('.cr-allsteps');
      if (all)
        all.onclick = () => {
          trail = [];
          dlg.close();
        };
      /* laptop: Back in the corner goes to the step before (the case) */
      dlg.querySelector('.cr-pback')?.remove();
      const pback = ibtn('back', 'Back', 'cr-pback');
      pback.onclick = () => {
        onward = 'case';
        dlg.close();
      };
      dlg.append(pback);
      dlg.querySelector('.cr-home')?.remove();
      const home = btn('', 'cr-home');
      homeFace(home);
      home.onclick = () => {
        if (document.getElementById('posterClose')?.disabled) return; // a photo is still saving
        onward = 'main';
        dlg.close();
      };
      dlg.append(home);
      for (const b of dlg.querySelectorAll('.cr-pill[data-go]'))
        b.onclick = () => {
          onward = b.dataset.go; // close it, then that step opens (the close handler below)
          dlg.close();
        };
    }
    /* back to the list at once (never waiting for a slow answer), then it refreshes when the answer comes */
    dlg?.addEventListener(
      'close',
      () => {
        dlg.querySelector('.cr-progress')?.remove();
        dlg.querySelector('.cr-pback')?.remove();
        dlg.querySelector('.cr-home')?.remove();
        const sub = dlg.querySelector('.poster-sub');
        if (sub?.dataset.was) sub.textContent = sub.dataset.was;
        nextB?.remove();
        setTimeout(() => {
          if (onward === 'main') {
            trail = [];
            fromMain = false;
            return Nav.returnTo('');
          }
          if (!page.open) show();
          if (onward) {
            if (typeof onward === 'string') openStep(onward);
            else goNext('poster');
            return void load().catch(() => {});
          }
          // Back: the step before (when Next brought you here), else the list
          if (trail.length) return void openStep(trail.pop(), true);
          prepareSheet();
          load()
            .then(() => sheet.open && $('csTitle').textContent === 'Prepare case' && prepareSheet())
            .catch(() => {});
        }, 60);
      },
      { once: true },
    );
  }

  function amountSheet(back, after) {
    const input = make('input');
    input.type = 'number';
    input.min = '0';
    input.inputMode = 'numeric';
    input.value = data.case.left;
    /* opened from the Case step: Save and Cancel go back to it */
    openSheet(
      'Amount still needed',
      field('Rs. left for this case', input),
      back
        ? [
            [
              'Save',
              'cr-go',
              async () => {
                take(await post({ action: 'left', left: Number(input.value) }));
                back();
              },
              true,
            ],
            ['Cancel', 'cr-soft', () => back(), true],
          ]
        : [
            [
              'Save',
              'cr-go',
              async () => {
                const out = await post({ action: 'left', left: Number(input.value) });
                after?.();
                return out;
              },
            ],
            ['Cancel', 'cr-soft', null],
          ],
    );
    setTimeout(() => input.select(), 50);
  }
  async function cases(body) {
    const r = await fetch('/cases', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Error(d.error || 'That did not work. Nothing was changed.');
    location.reload(); // every screen reads the new case
  }
  /* A case change that keeps the open case (delete, restore): no reload; the Case sheet shows the result. */
  async function caseChange(body) {
    const r = await fetch('/cases', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Error(d.error || 'That did not work. Nothing was changed.');
    await load();
    return d.reply || 'Done.';
  }
  function caseSheet(note = '') {
    const body = make('div', 'cr-sum');
    if (note) body.append(make('p', 'cr-done-note', note));
    const pick = make('select');
    for (const c of data.cases || [])
      pick.append(new Option(c.name + (c.current ? ' (open now)' : ''), c.id, false, c.current));
    /* delete: never the open case; two taps; the case is kept as a backup and can be restored below */
    const del = btn('Delete this case', 'cr-more');
    const why = make('p', 'cr-sub');
    const paintDel = () => {
      const open = (data.cases || []).find((c) => c.id === pick.value)?.current;
      del.disabled = !!open;
      why.textContent = open
        ? 'This case is open. Choose another case above to delete it.'
        : 'A deleted case is kept as a backup and can be restored.';
    };
    pick.onchange = paintDel;
    let armed = 0;
    del.onclick = async () => {
      if (!armed) {
        del.textContent = 'Tap again to delete';
        del.classList.add('cr-armed');
        armed = setTimeout(() => {
          armed = 0;
          del.textContent = 'Delete this case';
          del.classList.remove('cr-armed');
        }, 4000);
        return;
      }
      clearTimeout(armed);
      del.disabled = true;
      try {
        caseSheet('✓ ' + (await caseChange({ action: 'delete', id: pick.value })));
      } catch (e) {
        $('csError').textContent = e.message;
        del.disabled = false;
      }
    };
    paintDel();
    const name = make('input'),
      left = make('input');
    name.placeholder = 'For example the child’s name';
    left.type = 'number';
    left.inputMode = 'numeric';
    left.placeholder = 'Amount needed';
    body.append(
      field('Open a saved case', pick),
      btn('Open this case', 'cr-more', async () => {
        try {
          await cases({ action: 'switch', id: pick.value });
        } catch (e) {
          $('csError').textContent = e.message;
        }
      }),
      del,
      why,
      make('b', '', 'Start a new case'),
      make('p', 'cr-sub', 'Starts from zero: no old amount, stars, sent marks or plan are reused.'),
      field('Name', name),
      field('Amount needed (Rs.)', left),
    );
    const gone = data.deleted_cases || [];
    if (gone.length) {
      const list = make('div', 'cr-list');
      for (const c of gone) {
        const row = make('div', 'cr-li');
        const back = btn('Restore', 'cr-tx');
        back.onclick = async () => {
          back.disabled = true;
          back.textContent = 'Restoring…';
          try {
            caseSheet('✓ ' + (await caseChange({ action: 'restore', id: c.id })));
          } catch (e) {
            $('csError').textContent = e.message;
            back.disabled = false;
            back.textContent = 'Restore';
          }
        };
        const when = c.deleted_at ? new Date(c.deleted_at * 1000).toLocaleDateString() : '';
        row.append(make('b', '', c.name), make('span', 'cr-cnt', when), back);
        list.append(row);
      }
      body.append(make('b', '', 'Deleted cases (backup)'), list);
    }
    openSheet('Case', body, [
      [
        'Start new case',
        'cr-go',
        () => cases({ action: 'new', name: name.value, left: Number(left.value) }),
      ],
      ['Close', 'cr-soft', null],
    ]);
  }

  /* ---------------------------------------------------------------- tools menu (the existing tools) */
  const press = (id) => () => document.getElementById(id)?.click();
  /* Nav.go only records a route; each page opens from its own button, so press the same buttons the tabs press. */
  const donors = (tab) => () => {
    document.getElementById('openDonors')?.click();
    if (tab)
      setTimeout(() => document.querySelector(`#donorsPage [data-tab="${tab}"]`)?.click(), 700);
  };
  const TOOLS = [
    ['Daily'],
    ['Donors', donors()],
    ['Message and send', () => Nav.go('')],
    ['Chat', press('chatOpen')],
    ['Notes', press('donorNotesShortcut')],
    ['Thank donors', () => window.DonorThanks?.open?.()],
    ['Reports', () => document.querySelector('.report-open')?.click()],
    ['Messages'],
    ['Message versions and tests', () => Nav.go('preview')],
    ['Case Writer', () => window.CaseWriter?.open?.()],
    ['Volunteers', donors('volunteers')],
    ['Setup'],
    ['Resume group messages', () => document.querySelector('.resume-open')?.click()],
    ['Find groups', () => (location.href = '/new/group-finder')],
  ];
  /* Each thing lives in one place: Prepare case = the case (amount, poster, messages), Settings = how it runs,
     Tools = the other pages. */
  function settingsSheet() {
    const mk = (label, value, action, fn) => {
      const row = make('div', 'cr-li');
      row.append(make('b', '', label));
      if (value) row.append(make('span', 'cr-cnt', value));
      row.append(btn(action, 'cr-tx', fn));
      return row;
    };
    const close = (fn) => () => (sheet.close(), fn());
    const alerts = data.settings.alerts;
    const body = make('div', 'cr-list');
    body.append(
      mk('Sending hours', data.settings.hours_text, 'Change', () => hoursSheet()),
      /* turning alerts on sends a first message, with what can be replied from WhatsApp */
      mk('Alerts on my WhatsApp', alerts ? 'On' : 'Off', alerts ? 'Turn off' : 'Turn on', (e) =>
        saveSetting({ alerts: !alerts }, e.currentTarget),
      ),
      mk('WhatsApp', data.whatsapp ? 'On' : 'Off', 'Open', close(press('whatsappConnection'))),
      mk(
        'Auto replies',
        '',
        'Open',
        close(() => document.querySelector('.reply-open')?.click()),
      ),
      mk('App settings', '', 'Open', close(press('gear'))),
    );
    openSheet('Settings', body, [['Close', 'cr-soft', null]], true);
  }
  /* A setting saved from a sheet: the tapped button answers ("Saving…", then "✓ Saved"), then Settings shows it. */
  async function saveSetting(change, b) {
    const title = $('csTitle').textContent;
    b.disabled = true;
    b.textContent = 'Saving…';
    $('csError').textContent = '';
    try {
      take(await post({ action: 'settings', settings: change }));
      b.textContent = '✓ Saved';
      setTimeout(() => sheet.open && $('csTitle').textContent === title && settingsSheet(), 700);
    } catch (e) {
      $('csError').textContent = e.message;
      b.disabled = false;
      b.textContent = 'Try again';
    }
  }
  const HOURS = [
    ['team', 'Team hours', '12–3:30 PM and 6–10:30 PM'],
    ['day', '9 AM–10:30 PM', 'One long window'],
    ['any', 'Any time', 'Day and night, also at 2 AM'],
  ];
  function hoursSheet() {
    const body = make('div', 'cr-sum');
    body.append(make('p', '', 'Automatic sends use these hours. Pakistan time.'));
    const list = make('div', 'cr-menu cr-one');
    for (const [key, label, note] of HOURS) {
      const chosen = data.settings.hours === key;
      const b = btn('', 'cr-tool', (e) =>
        chosen ? settingsSheet() : saveSetting({ hours: key }, e.currentTarget),
      );
      b.append(make('b', '', (chosen ? '✓ ' : '') + label), make('small', '', note));
      b.setAttribute('aria-pressed', chosen ? 'true' : 'false');
      list.append(b);
    }
    body.append(list);
    openSheet('Sending hours', body, [['Close', 'cr-soft', null]], true);
  }
  /* Tools opens as a bottom sheet (never a menu dropping from the top) */
  function toolsSheet() {
    const list = make('div', 'cr-menu');
    list.id = 'crMenu';
    for (const [label, fn] of TOOLS)
      list.append(
        fn ? btn(label, 'cr-tool', () => (sheet.close(), fn())) : make('h3', 'cr-tool-h', label),
      );
    openSheet('Tools', list, [['Close', 'cr-soft', null]], true);
  }

  /* ---------------------------------------------------------------- open / close with the address */
  const path = () => (typeof Nav !== 'undefined' ? Nav.path() : '');
  function poll() {
    clearInterval(timer);
    timer = setInterval(() => page.open && !document.hidden && !busy && !inflight && load(), 3000);
  }
  function show() {
    if (!page.open) page.showModal();
    load();
    poll();
  }
  function sync() {
    const p = path();
    if (p === 'case') show();
    else if ((p === '' || p === 'preview') && page.open) page.close('route');
  }
  page.addEventListener('close', () => {
    clearInterval(timer);
    if (page.returnValue !== 'route') Nav.leave('case');
  });
  page.addEventListener('cancel', (e) => e.preventDefault()); // Esc never leaves the Case page: Close does
  /* Chrome closes a dialog on a repeated Esc even when its cancel was blocked, so the key itself is stopped (only
     when it is pressed inside the Case page, a step or the poster step of Prepare case; Esc still works elsewhere). */
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape') return;
      const d = e.target?.closest?.('dialog') || document.activeElement?.closest?.('dialog');
      const ours = [
        page,
        sheet,
        $('posterDialog')?.dataset.returnRoute === 'case' && $('posterDialog'),
      ];
      if (d ? ours.includes(d) : page.open || sheet.open) e.preventDefault();
    },
    true,
  );
  $('crBack').onclick = () => page.close();
  $('crPrepare').onclick = () => window.CaseSetup.open();
  /* Build message lives inside the Group and Donor steps (no second Build row on the Case page) */
  $('crTools').onclick = toolsSheet;
  $('crSettings').onclick = () => data && settingsSheet();
  $('crWa').onclick = press('whatsappConnection');
  $('crResume').onclick = () => data && resumeAll();
  $('crPause').onclick = () => data && pauseAll();
  $('crFinish').onclick = () => data && finishSheet();
  addEventListener('studio-navigate', sync);
  addEventListener('popstate', sync);
  addEventListener('hashchange', sync);
  /* From the main page, one tap: the five steps of Prepare case open at once (the Case page is skipped; it shows
     behind them and comes back when they are closed). */
  /* Opened from the main screen: closing Prepare case (or the Group message step) goes straight back to the main
     screen in one step, not to the Case page behind it (owner, 2026-12-16). */
  let fromMain = false;
  sheet.addEventListener('close', () =>
    setTimeout(() => {
      if (!fromMain || sheet.open || !page.open) return;
      // the poster step (or any page opened from a step) comes back to Prepare case: only a window really on
      // screen counts (a hidden one, or an old poster mark, must not keep the Case page)
      const onTop = [...document.querySelectorAll('dialog[open]')].some(
        (d) => d !== page && d.matches(':modal'),
      );
      if (onTop) return;
      fromMain = false;
      // through the address, in turn with the sheet's own Back step (closing the page here raced it, and the page
      // opened again on the second visit)
      Nav.returnTo('');
    }, 0),
  );
  page.addEventListener('close', () => (fromMain = false));
  /* Case setup (case-setup.js) is the one place where a case is made and changed (owner, 2026-12-23). It opens over the
     screen it was asked from, and closing it is back there. */
  const prepare = () => window.CaseSetup.open();
  const groupStep = () => window.CaseSetup.open({ tools: 'group' });
  document.addEventListener(
    'click',
    (e) => {
      if (typeof Nav === 'undefined' || Nav.path() !== '') return;
      const t = e.target instanceof Element ? e.target : null;
      if (
        !t?.closest('#card') ||
        t.closest('button, a, input, textarea, select, [contenteditable]')
      )
        return;
      e.preventDefault();
      e.stopPropagation();
      groupStep();
    },
    true,
  );
  /* the main screen's case line: the case name and what is still missing ('' = ready) */
  const brief = () =>
    data
      ? {
          name: data.case?.name || '',
          why: posterWrong()
            ? 'Poster shows an old amount'
            : prepText({ ...(data.checks || {}), written: data.written }),
        }
      : null;
  /* the pencil on the computer side bar: change the money left right there, then the message follows */
  const amount = async () => {
    if (!data) await load();
    if (data) amountSheet(null, () => window.syncChatBalanceCaptions?.());
  };
  window.CaseRun = {
    open: () => Nav.go('case'),
    load,
    prepare,
    groupStep,
    brief,
    amount,
    /* for Case setup */
    id: () => (page.dataset.stale === '1' ? null : data?.case?.id),
    words: prepText,
    read: miniRead,
    spread,
    posterNote: () => (posterWrong() ? { amount: posterSays.amount, left: data.case.left } : null),
    look: () => !!data?.look,
    looked: () => data && (data.look = false),
    checkPoster: () =>
      readPoster()
        .then(() => dispatchEvent(new Event('case-run-data')))
        .catch(() => {}),
  };

  /* The last answer this phone saw shows at once (no long "Loading…" on a slow connection); the fresh answer then
     replaces it. Until then the switches and Pause / Finish rest. */
  try {
    const kept = JSON.parse(localStorage.getItem(KEPT) || 'null');
    if (kept && kept.rows) {
      data = kept;
      page.dataset.stale = '1';
      paint();
      sync();
    }
  } catch (e) {}
  /* When a case is running or paused, the app opens on this page. */
  /* The first answer is asked once and shared: opening the page meanwhile waits for the same answer. */
  load().then((d) => {
    setTimeout(warm, 1200); // the steps' messages are here before Prepare case is opened
    if (d && (d.status === 'running' || d.status === 'paused') && path() === '')
      Nav.go('case', { replace: true });
    else sync();
  });
})();
