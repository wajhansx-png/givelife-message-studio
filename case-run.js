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
  let changes = 0; // counts at the start and the end of every change: a look that began before is old
  async function post(body) {
    changes += 1;
    let r, d;
    try {
      r = await fetch('/case-run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      d = await r.json().catch(() => ({}));
    } finally {
      changes += 1;
    }
    if (!r.ok) throw Error(d.error || 'That did not work. Nothing was changed.');
    return d;
  }
  /* The newest view from the server. A slow answer is given up after 12 s with a note, and asked again. */
  function load() {
    if (inflight) return inflight.then(load); // after a change: a fresh answer, not the one already on its way
    const ask = new AbortController();
    const stop = setTimeout(() => ask.abort(), 12000);
    const since = changes;
    inflight = (async () => {
      try {
        const r = await fetch('/case-run', { signal: ask.signal });
        if (!r.ok) throw Error('down'); // the server answered with a problem (not slow)
        const got = await r.json();
        if (data && since !== changes) return data; // something changed meanwhile: the next look has it
        data = got;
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
  const take = (d) => {
    if (d && d.rows) {
      data = d;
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
    '<header><span class="cr-grab" aria-hidden="true"></span><h2 id="csTitle"></h2></header><div id="csBody"></div><p id="csError" class="cr-error" role="alert"></p><footer id="csFoot"></footer>';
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
    sheet.classList.toggle('cr-full', full); // the whole screen, nothing scrolls
    $('csTitle').textContent = title;
    $('csBody').replaceChildren(body);
    $('csError').textContent = '';
    const foot = $('csFoot');
    foot.replaceChildren();
    /* every sheet closes from the bottom, in thumb reach: add Close when nothing else dismisses it */
    if (!buttons.some((b) => !b[2])) buttons = [...buttons, ['Close', 'cr-soft', null]];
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
    page.classList.remove('cr-side');
    sheet.classList.remove('cr-full');
  });
  /* A sheet never closes by accident (owner: "if I click on the sides, or press a key, the screen backs out, it should
     never happen"): no click on the dark side area closes it, and Esc (the dialog's native cancel) is ignored. Only the
     buttons on the screen (Close, Cancel, Done) leave it. */
  sheet.addEventListener('cancel', (e) => e.preventDefault());
  /* The phone's Back gesture is a real Back: it does what the sheet's own Close / Cancel does. */
  sheet.onBack = () =>
    [...$('csFoot').querySelectorAll('button:not(:disabled)')]
      .find((x) => /^(Close|Cancel|Done)$/.test(x.textContent.trim()))
      ?.click();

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
  const wanted = new Map(); // rows whose tap is on its way -> what the last tap wants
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
      const on = wanted.has(r.key)
        ? wanted.get(r.key)
        : (live && ['running', 'queued', 'night'].includes(r.state)) ||
          asking === r.key ||
          !!r.live;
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
     failed tap always snaps back to what is really happening. Each row is on its own. A tap while the one before
     is still on its way is never lost (ON, then a quick OFF must stop it): the last one is done right after it. */
  async function toggleRow(r, want) {
    const sw = document.querySelector(`.cr-row[data-key="${r.key}"] .cr-sw`);
    if (wanted.has(r.key)) {
      wanted.set(r.key, !wanted.get(r.key));
      sw?.setAttribute('aria-checked', String(wanted.get(r.key)));
      return;
    }
    wanted.set(r.key, want);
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
      const last = wanted.get(r.key);
      wanted.delete(r.key);
      const now = data.rows.find((x) => x.key === r.key);
      if (last !== want && !asking && now) toggleRow(now, last);
      else repaint(); // what is really happening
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

  async function call(url, body) {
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
    return d;
  }
  /* The poster's own amount (test report: it said Rs 22,000 LEFT while the case needed Rs 12,000). The poster that
     goes out is read once per picture (kept on this phone); a different amount asks for a new poster. */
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
  /* The message as it reads in WhatsApp: every line is its own block, so an Urdu line sits right and an English line sits
     left (as in WhatsApp), with bold, italic, bullets and quotes as written. Mini read (the main screen's rule): a blank
     line is a small gap and a ——— line a short thin rule. Only for reading: the text itself is never changed. */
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

  function amountSheet(after) {
    const input = make('input');
    input.type = 'number';
    input.min = '0';
    input.inputMode = 'numeric';
    input.value = data.case.left;
    openSheet('Amount still needed', field('Rs. left for this case', input), [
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
    ]);
    setTimeout(() => input.select(), 50);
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
    ['Thank donors', () => window.ui2Thanks?.()],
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
    if (!page.open) {
      page.returnValue = ''; // 'route' from the last close would stop its own Back from moving the address back
      page.showModal();
    }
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
     when it is pressed inside the Case page, its sheet or the poster screen opened from it; Esc still works elsewhere). */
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
  $('crTools').onclick = toolsSheet;
  $('crSettings').onclick = () => data && settingsSheet();
  $('crWa').onclick = press('whatsappConnection');
  $('crResume').onclick = () => data && resumeAll();
  $('crPause').onclick = () => data && pauseAll();
  $('crFinish').onclick = () => data && finishSheet();
  addEventListener('studio-navigate', sync);
  addEventListener('popstate', sync);
  addEventListener('hashchange', sync);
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
    if (data) amountSheet(() => window.syncChatBalanceCaptions?.());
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
    if (d && (d.status === 'running' || d.status === 'paused') && path() === '')
      Nav.go('case', { replace: true });
    else sync();
  });
})();
