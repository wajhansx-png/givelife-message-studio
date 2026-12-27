/* Stats (owner, 2026-12-27, approved picture; made simpler the same day: "unclear"): what the donors did with the DMs of
   a case. Only numbers of people, never "out of 100". This case = how many were messaged and the one thing each of them
   did, so the lines add up; Days = 3 days or a week beside the ones before; All cases. The page only shows facts: it
   never says what to do and never sends. Data: /stats (donor_stats.py). Phone: three tabs, Back at the thumb.
   Computer: all of it on one screen. */
(() => {
  const $ = (id) => document.getElementById(id);
  const wide = matchMedia('(min-width: 900px)');
  const api = (body) => window.GLAsk('/stats', body);
  const el = (tag, cls = '', text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const press = (cls, text, fn) => {
    const b = el('button', cls, text);
    b.type = 'button';
    b.addEventListener('click', fn);
    return b;
  };
  const svg = (d) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
  const ICON = {
    up: 'M12 19V5m-6 6 6-6 6 6',
    down: 'M12 5v14m-6-6 6 6 6-6',
    same: 'M6 9h12M6 15h12',
    pen: 'M4 20h4L19 9l-4-4L4 16v4Z',
    back: 'm14.5 5-7 7 7 7',
    home: 'm4 11 8-7 8 7M6 10v9h12v-9',
    x: 'M7 7l10 10M17 7 7 17',
  };
  const rs = (n) => 'Rs. ' + Number(n || 0).toLocaleString('en-US');
  const clock = (opts) => new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Karachi', ...opts });
  const isoDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' });
  const hourFormat = clock({ hour: 'numeric', minute: '2-digit' });
  const weekday = clock({ weekday: 'short' });
  const dayMonth = clock({ day: 'numeric', month: 'short' });
  const dayOf = (iso) => new Date(iso + 'T12:00:00+05:00');
  const when = (at) => {
    if (!at) return '';
    const d = new Date(at * 1000);
    const today = isoDay.format(d) === data.today;
    return (today ? 'today' : dayMonth.format(d)) + ', ' + hourFormat.format(d);
  };

  let data = null,
    tab = 'case',
    span = '3',
    failed = '',
    loading = false;

  /* ---------- the page ---------- */
  const page = el('dialog', 'st-page');
  page.id = 'stPage';
  page.setAttribute('aria-labelledby', 'stTitle');
  page.innerHTML = `<header class="st-top"><h2 id="stTitle" tabindex="-1" autofocus>Stats</h2><div class="st-seg" id="stTabs" role="group" aria-label="Show"></div><button type="button" class="st-add st-add-top">+ Add numbers</button></header>
<div class="st-body" id="stBody"></div>
<footer class="st-foot"><button type="button" class="st-add">+ Add numbers</button><button type="button" class="st-home" aria-label="Main page">${svg(ICON.home)}</button><button type="button" class="st-back" aria-label="Back">${svg(ICON.back)}<span>Back</span></button></footer>`;
  document.body.append(page);
  const body = $('stBody');
  page.querySelectorAll('.st-add').forEach((b) => b.addEventListener('click', () => openAdd()));
  page.querySelector('.st-back').addEventListener('click', () => page.close());
  page.querySelector('.st-home').addEventListener('click', () => window.ui2Main?.());

  const segment = (items, chosen, pick) =>
    items.map(([key, label]) => {
      const b = press('', label, () => pick(key));
      b.setAttribute('aria-pressed', String(key === chosen));
      return b;
    });
  function paintTabs() {
    $('stTabs').replaceChildren(
      ...segment(
        [
          ['case', 'This case'],
          ['days', 'Days'],
          ['all', 'All cases'],
        ],
        tab,
        (key) => {
          tab = key;
          render();
          body.scrollTop = 0;
        },
      ),
    );
  }

  /* ---------- pieces ---------- */
  const card = (cls = '') => el('div', 'st-card ' + cls);
  const verdict = (kind, title, sub) => {
    const n = el('div', 'st-verdict ' + kind);
    const mark = el('i');
    mark.innerHTML = svg(ICON[kind === 'better' ? 'up' : kind === 'worse' ? 'down' : 'same']);
    const words = el('div');
    words.append(el('b', '', title), el('small', '', sub));
    n.append(mark, words);
    return n;
  };

  const line = (cls, ...parts) => {
    const n = el('div', cls);
    n.append(...parts);
    return n;
  };
  const people = (n) => n + (n === 1 ? ' donor' : ' donors');

  function money() {
    const { raised, total, left } = data.money;
    const known = total && left !== null;
    const c = card('st-money');
    if (known) c.append(el('b', '', rs(raised)), el('span', '', 'raised'));
    if (left !== null) c.append(el(known ? 'em' : 'b', '', rs(left) + (known ? ' left' : '')));
    if (!known && left !== null) c.append(el('span', '', 'left'));
    const change = press('st-link', known ? '' : '+ Add total', openTotal);
    if (known) {
      change.innerHTML = svg(ICON.pen);
      change.setAttribute('aria-label', 'Change the total needed');
    }
    c.append(change);
    return c;
  }

  /* one line: what they did, how many, and the names behind a tap */
  const did = (list, label, count, ...middle) => {
    const b = press('st-did', '', () => openPeople(list, label));
    b.append(el('span', '', label), ...middle, count, el('em', '', '›'));
    return b;
  };

  function messaged() {
    const c = data.counts;
    const box = card('st-people');
    box.append(line('st-big', el('b', '', String(c.messaged)), el('span', '', 'donors messaged')));
    if (c.messaged === 1) box.querySelector('.st-big span').textContent = 'donor messaged';
    if (!c.known) {
      box.append(
        el(
          'p',
          'st-why',
          data.seen_works || data.seen_hook
            ? 'These were sent before Stats started, so the app does not know who saw them.'
            : 'WhatsApp is not reporting “seen” to the app yet, so it does not know who saw them.',
        ),
      );
      if (data.seen_works || data.seen_hook)
        box.append(
          el(
            'p',
            'st-why strong',
            'Replied, Reacted, Left on seen and Not seen start with your next donor DM.',
          ),
        );
      return box;
    }
    box.append(el('p', 'st-sub', 'What each one did:'));
    const rows = [
      ['replied', 'Replied'],
      ['reacted', 'Reacted'],
      ['left_seen', 'Left on seen'],
      ['not_seen', 'Not seen'],
    ];
    if (c.not_arrived) rows.push(['not_arrived', 'Did not arrive']);
    const unknown = c.messaged - c.known;
    const top = Math.max(1, unknown, ...rows.map(([key]) => c[key]));
    const bar = (key, n) => {
      const track = el('i', 'st-bar ' + key);
      const fill = el('i');
      fill.style.width = (100 * n) / top + '%';
      track.append(fill);
      return track;
    };
    for (const [key, label] of rows)
      box.append(did(key, label, el('b', '', String(c[key])), bar(key, c[key])));
    if (unknown > 0)
      box.append(
        line(
          'st-did plain',
          el('span', '', 'Not known'),
          bar('', unknown),
          el('b', '', String(unknown)),
          el('em'),
        ),
        el('p', 'st-sub', 'Not known = sent before Stats started.'),
      );
    return box;
  }

  function caseView() {
    const c = data.counts;
    const out = [money()];
    if (!c.messaged) {
      const none = card();
      none.append(
        el('p', 'st-empty', 'No donor DMs yet for this case. Numbers appear after you send.'),
      );
      out.push(none);
    } else out.push(messaged());
    const more = card('st-more');
    const count = (n) => line('st-count', el('b', '', String(n)), people(n).replace(/^\d+/, ''));
    if (c.messaged) more.append(did('donated', 'Donated', count(c.donated)));
    if (c.stopped) more.append(did('stopped', 'Asked to stop', count(c.stopped)));
    for (const row of data.custom)
      more.append(
        line('st-did plain', el('span', '', row.name), el('b', '', String(row.n)), el('em')),
      );
    if (more.children.length) out.push(more);
    if (c.messaged) out.push(el('p', 'st-note', 'Tap a line to see the names.'));
    return out;
  }

  function daysView() {
    const p = data.periods[span];
    const days = span === '7' ? '7 days' : '3 days';
    const seg = el('div', 'st-seg st-span');
    seg.append(
      ...segment(
        [
          ['3', '3 days'],
          ['7', 'Week'],
        ],
        span,
        (key) => {
          span = key;
          render();
        },
      ),
    );
    const [title, why] = {
      better: ['Better', 'A bigger part of them answered or donated'],
      worse: ['Worse', 'A smaller part of them answered or donated'],
      same: ['About the same', 'Nearly the same part answered or donated'],
      few: ['Too few to compare', 'Needs 20 donors messaged in both'],
    }[p.verdict];

    const box = card('st-table');
    const table = el('table');
    const row = (tag, ...cells) => {
      const tr = el('tr');
      cells.forEach((text, i) => {
        const cell = el(i ? tag : 'th', '', text);
        if (tag === 'th' || !i) cell.scope = tag === 'th' ? 'col' : 'row';
        tr.append(cell);
      });
      table.append(tr);
    };
    row('th', '', days + ' before', 'Last ' + days);
    for (const [name, key] of [
      ['Messaged', 'messaged'],
      ['Answered', 'answered'],
      ['Donated', 'donated'],
    ])
      row('td', name, ...[p.before, p.now].map((side) => String(side[key] ?? '—')));
    box.append(table);
    if (p.now.answered === null || p.before.answered === null)
      box.append(el('p', 'st-sub', '— = sent before Stats started.'));

    const bars = data.bars.slice(span === '7' ? 0 : 1);
    const chart = card('st-chart');
    chart.append(el('p', 'st-name', 'Answers each day'));
    const top = Math.max(1, ...bars.map((b) => b.answered));
    const cols = el('div', 'st-days');
    bars.forEach((bar, i) => {
      const day = dayOf(bar.day);
      const col = el('div', 'st-day' + (span === '3' && i < 3 ? ' before' : ''));
      const fill = el('i');
      fill.style.height = `calc((100% - 24px) * ${bar.answered / top})`;
      col.append(
        line('st-col', el('b', '', String(bar.answered)), fill),
        el('span', '', weekday.format(day)),
      );
      col.setAttribute('role', 'img');
      col.setAttribute('aria-label', `${dayMonth.format(day)}: ${bar.answered} answered`);
      cols.append(col);
    });
    chart.append(cols);
    const out = [
      seg,
      verdict(p.verdict, title, why),
      box,
      chart,
      el('p', 'st-note', 'Today is counted here from tomorrow.'),
    ];
    if (data.best_hour) {
      const from = data.best_hour.from;
      const h = (n) => (n % 12 || 12) + (n % 24 < 12 ? ' AM' : ' PM');
      const best = card('st-line');
      best.append(el('span', '', 'Best hours for answers'));
      best.append(el('b', '', `${h(from)} – ${h(from + 2)}`));
      out.splice(4, 0, best);
    }
    return out;
  }

  function allView() {
    const list = data.cases.filter((c) => c.messaged);
    const box = card('st-cases');
    if (!list.length) {
      box.append(el('p', 'st-empty', 'No donor DMs yet.'));
      return [box];
    }
    if (wide.matches) box.append(el('p', 'st-name', 'All cases'));
    const top = Math.max(1, ...list.map((c) => c.donated));
    for (const c of list) {
      const row = el('div', 'st-case' + (c.current ? ' mine' : ''));
      row.append(
        line(
          'st-case-top',
          el('span', '', c.current ? 'This case' : c.name),
          el('b', '', String(c.donated)),
          el('small', '', 'donated'),
        ),
        el('small', '', `${c.messaged} messaged` + (c.raised ? ` · ${rs(c.raised)} raised` : '')),
      );
      if (list.length > 1) {
        const bar = el('i');
        bar.style.width = (100 * c.donated) / top + '%';
        row.append(bar);
      }
      box.append(row);
    }
    return [box];
  }

  function render() {
    paintTabs();
    page.querySelector('.st-home').hidden = !document.querySelector(
      '#donorsPage[open], #hist[open], #casePage[open], #foundationNotes[open], dialog.report-dialog[open]',
    );
    if (!data) {
      const c = card();
      c.append(el('p', 'st-empty', failed || 'Loading…'));
      if (failed) c.append(press('st-go', 'Try again', load));
      body.replaceChildren(c);
      return;
    }
    if (wide.matches) {
      const left = el('div'),
        right = el('div');
      left.append(...caseView());
      right.append(...daysView(), ...allView());
      body.replaceChildren(left, right);
    } else
      body.replaceChildren(
        ...(tab === 'case' ? caseView() : tab === 'days' ? daysView() : allView()),
      );
    if (failed) body.prepend(el('p', 'st-note bad', failed));
  }

  async function load() {
    if (loading) return;
    loading = true;
    failed = '';
    render();
    try {
      data = await api();
    } catch (e) {
      failed = e.message;
    }
    loading = false;
    if (page.open) render();
  }

  /* ---------- the small sheets ---------- */
  function sheet(id, label) {
    let d = $(id);
    if (!d) {
      d = el('dialog', 'st-sheet');
      d.id = id;
      // a tap beside the list closes it; beside a form it does not, so nothing typed is lost
      if (id === 'stPeople') d.addEventListener('click', (e) => e.target === d && d.close());
      document.body.append(d);
    }
    d.setAttribute('aria-label', label);
    const head = el('header');
    const x = press('st-x', '', () => d.close());
    x.innerHTML = svg(ICON.x);
    x.setAttribute('aria-label', 'Close');
    head.append(el('h3', '', label), x);
    const inside = el('div', 'st-sheet-body');
    const foot = el('footer');
    d.replaceChildren(head, inside, foot);
    return { d, inside, foot };
  }

  function openPeople(kind, label) {
    const rows = data.lists[kind] || [];
    const { d, inside, foot } = sheet('stPeople', `${label} · ${data.counts[kind]}`);
    const say = el('p', 'st-note');
    say.setAttribute('role', 'status');
    for (const person of rows) {
      const row = el('div', 'st-person');
      const words = el('div');
      words.append(
        el('b', '', person.name),
        el(
          'small',
          '',
          [
            person.seen_at
              ? 'Seen ' + when(person.seen_at)
              : person.at
                ? 'Sent ' + when(person.at)
                : '',
            person.donated && kind !== 'donated' ? 'Donated ✓' : '',
          ]
            .filter(Boolean)
            .join(' · '),
        ),
      );
      let stopped = person.stopped;
      const stop = press('st-stop', '', async () => {
        stop.disabled = true;
        stop.textContent = 'Saving…';
        try {
          data = await api({ action: 'stop', id: person.id, on: !stopped });
          stopped = !stopped;
          say.textContent = stopped
            ? `${person.name} is left out of bulk DMs now.`
            : `${person.name} gets bulk DMs again.`;
          render();
        } catch (e) {
          say.textContent = e.message;
        }
        stop.disabled = false;
        paint();
      });
      const paint = () => {
        stop.textContent = stopped ? 'Stopped ✓ Undo' : 'Asked to stop';
        stop.classList.toggle('st-on', stopped);
      };
      paint();
      row.append(words, stop);
      inside.append(row);
    }
    const typed = data.counts[kind] - rows.length;
    if (typed > 0) inside.append(el('p', 'st-note', `+ ${typed} typed by hand (no names).`));
    if (!rows.length && !typed) inside.append(el('p', 'st-empty', 'Nobody.'));
    foot.append(
      say,
      press('st-go', 'Done', () => d.close()),
    );
    d.showModal();
  }

  function openTotal() {
    const { d, inside, foot } = sheet('stTotal', 'Total needed for this case');
    const form = el('form');
    form.id = 'stTotalForm';
    const field = el('input');
    field.id = 'stTotalInput';
    field.inputMode = 'numeric';
    field.autocomplete = 'off';
    field.placeholder = 'Rs.';
    field.setAttribute('aria-label', 'Total needed in rupees');
    if (data.money.total) field.value = data.money.total;
    const say = el('p', 'st-note bad');
    say.setAttribute('role', 'alert');
    form.append(field, say);
    inside.append(form);
    const save = el('button', 'st-go', 'Save');
    save.type = 'submit';
    save.setAttribute('form', form.id);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      save.disabled = true;
      save.textContent = 'Saving…';
      try {
        data = await api({ action: 'total', total: field.value });
        render();
        d.close();
      } catch (err) {
        say.textContent = err.message;
        save.disabled = false;
        save.textContent = 'Save';
      }
    });
    foot.append(save);
    d.showModal();
  }

  const FIELDS = [
    ['messaged', 'Messaged'],
    ['donated', 'Donated'],
    ['rupees', 'Rupees received'],
    ['replied', 'Replied'],
    ['reacted', 'Reacted'],
    ['left_seen', 'Left on seen'],
    ['not_arrived', 'Did not arrive'],
    ['stopped', 'Asked to stop'],
  ];

  function openAdd(entry) {
    if (!data) return;
    const { d, inside, foot } = sheet('stAdd', entry ? 'Change typed numbers' : 'Add numbers');
    inside.append(
      el('p', 'st-note', 'Only for messages the app did not send, or they count twice.'),
    );
    const form = el('form');
    form.id = 'stAddForm';
    const line = (label, input) => {
      const l = el('label', 'st-field');
      l.append(el('span', '', label), input);
      form.append(l);
      return input;
    };
    const day = line('Day', el('input'));
    day.type = 'date';
    day.max = data.today;
    day.value = entry?.day || data.today;
    const which = line('Case', el('select'));
    for (const c of data.cases) {
      const o = el('option', '', c.name);
      o.value = c.id;
      which.append(o);
    }
    which.value = entry?.case || data.case.id;
    const inputs = {};
    for (const [key, label] of FIELDS) {
      const input = line(label, el('input'));
      input.inputMode = 'numeric';
      input.autocomplete = 'off';
      input.name = key;
      input.placeholder = '0';
      input.value = entry?.[key] || '';
      inputs[key] = input;
    }
    const rest = el('p', 'st-note');
    form.append(rest);
    const extras = el('div');
    form.append(extras);
    const extra = (row = {}) => {
      if (extras.children.length >= 3) return;
      const pair = el('div', 'st-field st-extra');
      const name = el('input');
      name.placeholder = 'Name, for example “Said later”';
      name.maxLength = 30;
      name.value = row.name || '';
      name.setAttribute('aria-label', 'Name of your field');
      const n = el('input');
      n.inputMode = 'numeric';
      n.placeholder = '0';
      n.value = row.n || '';
      n.setAttribute('aria-label', 'Number');
      pair.append(name, n);
      extras.append(pair);
    };
    (entry?.custom || []).forEach(extra);
    form.append(press('st-link', '+ Another field', () => extra()));
    const say = el('p', 'st-note bad');
    say.setAttribute('role', 'alert');
    form.append(say);
    const count = () => {
      const n = (k) => Number(inputs[k].value.replace(/,/g, '')) || 0;
      const left =
        n('messaged') -
        ['replied', 'reacted', 'left_seen', 'not_arrived'].reduce((a, k) => a + n(k), 0);
      rest.textContent =
        left < 0 ? 'These add up to more than Messaged.' : `Not seen yet: ${left} (counts itself)`;
      rest.classList.toggle('bad', left < 0);
    };
    form.addEventListener('input', count);
    count();
    inside.append(form);
    const save = el('button', 'st-go', 'Save');
    save.type = 'submit';
    save.setAttribute('form', form.id);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      save.disabled = true;
      save.textContent = 'Saving…';
      const typed = {
        day: day.value,
        custom: [...extras.children].map((p) => ({
          name: p.children[0].value,
          n: p.children[1].value,
        })),
      };
      for (const [key] of FIELDS) typed[key] = inputs[key].value;
      try {
        data = await api({
          action: entry ? 'edit' : 'add',
          id: entry?.id,
          case: which.value,
          entry: typed,
        });
        render();
        save.textContent = '✓ Saved';
        setTimeout(() => d.open && d.close(), 500);
      } catch (err) {
        say.textContent = err.message;
        say.scrollIntoView({ block: 'nearest' });
        save.disabled = false;
        save.textContent = 'Save';
      }
    });
    foot.append(save);
    if (!entry && data.hand.length) {
      const old = el('div', 'st-old');
      old.append(el('h4', '', 'Typed before'));
      for (const h of data.hand) {
        const row = el('div', 'st-person');
        const words = el('div');
        const name = data.cases.find((c) => c.id === h.case)?.name || data.case.name;
        words.append(
          el('b', '', `${dayMonth.format(dayOf(h.day))} · ${h.messaged} messaged`),
          el('small', '', name),
        );
        const del = press('st-stop', 'Delete', async () => {
          if (del.textContent !== 'Delete?') return void (del.textContent = 'Delete?');
          del.disabled = true;
          try {
            data = await api({ action: 'delete', id: h.id });
            render();
            row.remove();
          } catch (e) {
            say.textContent = e.message;
            del.disabled = false;
          }
        });
        row.append(
          words,
          press('st-link', 'Change', () => {
            d.close();
            setTimeout(() => openAdd(h), 80);
          }),
          del,
        );
        old.append(row);
      }
      inside.append(old);
    }
    d.showModal();
  }

  wide.addEventListener('change', () => page.open && render());
  document.addEventListener('visibilitychange', () => !document.hidden && page.open && load());

  window.GLStats = {
    open() {
      if (!page.open) {
        tab = 'case';
        // another case since last time: its old numbers are never shown as this one's
        const name = window.CaseRun?.brief?.()?.name;
        if (data && name && data.case.name !== name) data = null;
        page.showModal();
      }
      load();
    },
  };
})();
