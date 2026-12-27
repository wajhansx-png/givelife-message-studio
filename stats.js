/* Stats (owner, 2026-12-27, approved picture, "Build"): how the donor DMs of a case did. This case = raised, then
   Saw it / Answered / Donated out of 100 with the last case as a white line and who was lost at each step; Days = 3 days
   or a week against the ones before; All cases. The page only shows facts: it never says what to do and never sends.
   Data: /stats (donor_stats.py). Phone: three tabs, Back at the thumb. Computer: all of it on one screen. */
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
    lost: 'M6 4v7a3 3 0 0 0 3 3h9m-4-4 4 4-4 4',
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
  const track = (percent, mark, cls = '') => {
    const t = el('div', 'st-track ' + cls);
    const fill = el('i');
    fill.style.width = Math.min(100, percent || 0) + '%';
    t.append(fill);
    if (mark !== null && mark !== undefined) {
      const line = el('u');
      line.style.left = Math.min(100, mark) + '%';
      t.append(line);
    }
    return t;
  };
  const change = (now, before) => {
    const n = el('span', 'st-delta');
    if (now === null || before === null || before === undefined || now === before) return n;
    n.textContent = (now > before ? '▲ ' : '▼ ') + Math.abs(now - before);
    n.classList.add(now > before ? 'up' : 'down');
    return n;
  };
  const verdict = (kind, title, sub) => {
    const n = el('div', 'st-verdict ' + kind);
    const mark = el('i');
    mark.innerHTML = svg(
      ICON[kind === 'better' ? 'up' : kind === 'worse' ? 'down' : kind === 'best' ? 'up' : 'same'],
    );
    const words = el('div');
    words.append(el('b', '', title), el('small', '', sub));
    n.append(mark, words);
    return n;
  };

  function money() {
    const { raised, total, left } = data.money;
    const c = card('st-money');
    const top = el('div', 'st-money-top');
    if (total && left !== null) {
      top.append(
        el('b', '', rs(raised)),
        el('span', '', 'raised'),
        el('em', '', rs(left) + ' left'),
      );
      c.append(top, track((100 * raised) / total, null, 'st-green'));
      c.append(press('st-link', 'Total ' + rs(total) + ' · Change', openTotal));
    } else {
      if (left !== null) {
        top.append(el('b', '', rs(left)), el('span', '', 'left'));
        c.append(top);
      }
      c.append(press('st-link', 'Add the total needed, to see what is raised', openTotal));
    }
    return c;
  }

  function funnel() {
    const c = data.counts,
      rates = data.rates,
      before = data.previous || {};
    const box = card('st-funnel');
    const key = el('div', 'st-key');
    const now = el('span');
    now.append(el('i', 'blue'), el('span', '', `This case, ${c.messaged} messaged`));
    key.append(now);
    if (data.previous) {
      const was = el('span');
      was.append(el('u'), el('span', '', 'Last case'));
      was.title = data.previous.name;
      key.append(was);
    }
    box.append(key);
    const step = (name, field) => {
      const row = el('div', 'st-step');
      const head = el('div', 'st-step-head');
      const value = rates[field];
      head.append(
        el('span', '', name),
        el('b', '', value === null ? '—' : String(value)),
        el('small', '', value === null ? '' : 'of 100'),
        change(value, before[field]),
      );
      row.append(head, track(value, value === null ? null : before[field]));
      box.append(row);
      return row;
    };
    // one step is marked: the first one that lost the most people
    const losses = ['not_seen', 'left_seen', 'answered_no_gift'];
    const biggest = losses.reduce((a, b) => (c[b] > c[a] ? b : a));
    const lost = (label, count, list) => {
      const b = press('st-lost' + (count && list === biggest ? ' most' : ''), '', () =>
        openPeople(list, label),
      );
      b.innerHTML = svg(ICON.lost);
      b.append(el('span', '', label), el('b', '', String(count)), el('em', '', '›'));
      box.append(b);
    };
    step('Saw it', 'saw');
    lost('Did not see it', c.not_seen, 'not_seen');
    if (c.not_arrived) lost('Did not arrive', c.not_arrived, 'not_arrived');
    const answered = step('Answered', 'answered');
    answered.append(el('p', 'st-split', `Replied ${c.replied} · Reacted ${c.reacted}`));
    lost('Left on seen', c.left_seen, 'left_seen');
    step('Donated', 'donated');
    lost('Answered, not donated', c.answered_no_gift, 'answered_no_gift');
    if (c.stopped) lost('Asked to stop', c.stopped, 'stopped');
    for (const row of data.custom) {
      const line = el('div', 'st-lost plain');
      line.innerHTML = svg(ICON.lost);
      line.append(el('span', '', row.name), el('b', '', String(row.n)), el('em', '', ''));
      box.append(line);
    }
    return box;
  }

  function notes() {
    const out = [];
    const say = (text) => out.push(el('p', 'st-note', text));
    if (data.later) say(`${data.later} more were messaged today. They count from tomorrow.`);
    if (data.early) say('All were messaged today. These numbers will still grow.');
    if (!data.seen_works && !data.seen_hook)
      say('WhatsApp is not reporting “seen” yet, so Saw it and Answered stay empty.');
    else if (data.untracked)
      say(`For ${data.untracked} of them “seen” is not known (sent before Stats).`);
    else if (!data.seen_works) say('“Seen” shows from the next DM you send.');
    return out;
  }

  function caseView() {
    const out = [money()];
    if (!data.counts.messaged) {
      const c = card();
      c.append(
        el('p', 'st-empty', 'No donor DMs yet for this case. Numbers appear after you send.'),
      );
      out.push(c);
    } else out.push(funnel(), ...notes());
    return out;
  }

  function chart() {
    const week = span === '7';
    const bars = data.bars.slice(week ? 0 : 1);
    const box = card('st-chart');
    const key = el('div', 'st-key');
    for (const [cls, text] of [
      ['grey', 'Messaged'],
      ['blue', 'Answered'],
    ]) {
      const s = el('span');
      s.append(el('i', cls), el('span', '', text));
      key.append(s);
    }
    box.append(key);
    const top = Math.max(1, ...bars.map((b) => b.messaged));
    const row = el('div', 'st-days');
    bars.forEach((bar, i) => {
      const today = i === bars.length - 1;
      const col = el('div', 'st-day' + (today ? ' today' : !week && i < 3 ? ' before' : ''));
      const space = el('div', 'st-col');
      const label = el('span', 'st-n');
      label.append(el('span', '', String(bar.messaged)));
      if (bar.messaged) label.append(el('b', '', String(bar.answered)));
      space.append(label);
      if (bar.messaged) {
        const all = el('div', 'st-bar');
        all.style.height = `calc(${(bar.messaged / top) * 100}% - ${(bar.messaged / top) * 20}px)`;
        const part = el('i');
        part.style.height = (100 * bar.answered) / bar.messaged + '%';
        all.append(part);
        space.append(all);
      }
      col.append(space, el('span', 'st-a', today ? 'Today' : weekday.format(dayOf(bar.day))));
      col.setAttribute('role', 'img');
      col.setAttribute(
        'aria-label',
        `${today ? 'Today' : dayMonth.format(dayOf(bar.day))}: ${bar.messaged} messaged, ${bar.answered} answered`,
      );
      row.append(col);
    });
    box.append(row);
    const groups = el('div', 'st-groups');
    for (const [text, size, cls] of week
      ? [
          ['Last 7 days', 7, 'st-now'],
          ['not yet', 1, 'st-later'],
        ]
      : [
          ['3 days before', 3, ''],
          ['Last 3 days', 3, 'st-now'],
          ['not yet', 1, 'st-later'],
        ]) {
      const g = el('span', cls, text);
      g.style.flex = size;
      groups.append(g);
    }
    box.append(groups);
    return box;
  }

  function daysView() {
    const p = data.periods[span];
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
    const words = {
      better: 'Better',
      worse: 'Worse',
      same: 'About the same',
      few: 'Too few to compare',
    };
    const head = verdict(
      p.verdict,
      words[p.verdict],
      p.verdict === 'few'
        ? 'Needs 20 messaged in both periods'
        : `Out of 100, against the ${span === '7' ? '7 days' : '3 days'} before`,
    );
    const three = card('st-three');
    for (const [name, field] of [
      ['Saw it', 'saw'],
      ['Answered', 'answered'],
      ['Donated', 'donated'],
    ]) {
      const cell = el('div');
      const value = p.rates[field];
      const top = el('div');
      top.append(el('b', '', value === null ? '—' : String(value)));
      if (p.verdict !== 'few') top.append(change(value, p.before[field]));
      cell.append(top, el('small', '', name));
      three.append(cell);
    }
    const out = [seg, head, chart(), three];
    if (data.best_hour) {
      const from = data.best_hour.from;
      const h = (n) => (n % 12 || 12) + (n % 24 < 12 ? ' AM' : ' PM');
      const line = card('st-line');
      line.append(
        el('span', '', 'Most answers'),
        el('b', '', `${h(from)} – ${h(from + 2)}`),
        el('small', '', `${data.best_hour.of100} of 100`),
      );
      out.push(line);
    }
    return out;
  }

  function allView() {
    const list = data.cases.filter((c) => c.messaged);
    if (!list.length) {
      const c = card();
      c.append(el('p', 'st-empty', 'No donor DMs yet.'));
      return [c];
    }
    const top = Math.max(1, ...list.map((c) => c.rates.donated || 0));
    const mine = list.find((c) => c.current);
    const best = list.reduce((a, b) => ((b.rates.donated || 0) > (a.rates.donated || 0) ? b : a));
    const out = [];
    if (list.length > 1 && best.rates.donated)
      out.push(
        mine && mine.rates.donated === best.rates.donated
          ? verdict('best', 'Your best case so far', 'Donors out of every 100 messaged')
          : verdict('same', 'Best so far: ' + best.name, 'Donors out of every 100 messaged'),
      );
    const box = card('st-cases');
    for (const c of list) {
      const row = el('div', 'st-case' + (c.current ? ' mine' : ''));
      const head = el('div');
      head.append(
        el('span', '', c.current ? 'This case' : c.name),
        el('small', '', c.raised ? rs(c.raised) : `${c.messaged} messaged`),
        el('b', '', String(c.rates.donated)),
        el('small', '', 'of 100'),
      );
      const bar = el('i');
      bar.style.width = (100 * (c.rates.donated || 0)) / top + '%';
      row.append(head, bar);
      box.append(row);
    }
    out.push(box);
    return out;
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
          person.seen_at
            ? 'Seen ' + when(person.seen_at)
            : person.at
              ? 'Sent ' + when(person.at)
              : '',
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
