/* Stats (owner, 2026-12-28, approved pictures): is it going better? One line graph, blue = now, grey = before, and the
   same numbers under it: Day (today and yesterday), 3 days and Week (finished days only), Case (a running total beside
   the same day of another case). Day, 3 days and Week count all cases. Tap a number to see its line. The page only shows
   facts and never sends. The app counts what it sent; the team adds its own on /team (team.js). Data: donor_stats.py. */
(() => {
  const $ = (id) => document.getElementById(id);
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
  const icon = (d) =>
    `<svg class="st-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
  const clock = (opts) => new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Karachi', ...opts });
  const isoDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' });
  const hour = clock({ hour: 'numeric', minute: '2-digit' });
  const weekday = clock({ weekday: 'short' });
  const dayMonth = clock({ day: 'numeric', month: 'short' });
  const dayOf = (iso) => new Date(iso + 'T12:00:00+05:00');
  const when = (at) => {
    const d = new Date(at * 1000);
    const today = isoDay.format(d) === data.today;
    return (today ? 'today' : dayMonth.format(d)) + ', ' + hour.format(d);
  };

  const TABS = [
    ['day', 'Day'],
    ['3', '3 days'],
    ['week', 'Week'],
    ['case', 'Case'],
  ];
  const NUMBERS = [
    ['raised', 'Raised'],
    ['donated', 'Donated'],
    ['messaged', 'Messaged'],
    ['answered', 'Answered'],
    ['left_seen', 'Left on seen'],
    ['not_seen', 'Not seen'],
  ];
  const DID = ['answered', 'left_seen', 'not_seen']; // the parts of Messaged
  const known = (v) => v !== null && v !== undefined;
  const full = (v) => (known(v) ? v.toLocaleString('en-US') : '–');
  const short = (v) =>
    !known(v) ? '–' : v < 1000 ? String(v) : +(v / 1000).toFixed(v < 100000 ? 1 : 0) + 'k';
  const amount = (key, v) => (key === 'raised' ? 'Rs. ' : '') + full(v);

  let data = null,
    tab = 'day',
    pick = 'raised',
    other = '', // the case chosen to compare with; '' = the last one
    failed = '',
    loading = false,
    job = 0;

  /* ---------- the page ---------- */
  const page = el('dialog', 'st-page');
  page.id = 'stPage';
  page.setAttribute('aria-labelledby', 'stTitle');
  page.innerHTML = `<header class="st-top"><h2 id="stTitle" tabindex="-1" autofocus>Stats</h2><div class="st-seg" id="stTabs" role="group" aria-label="Show"></div><button type="button" class="st-team"></button></header>
<div class="st-body" id="stBody"></div>
<footer class="st-foot"><button type="button" class="st-team"></button><button type="button" class="st-home" aria-label="Main page">${icon('m4 11 8-7 8 7M6 10v9h12v-9')}</button><button type="button" class="st-back">${icon('m14.5 5-7 7 7 7')}<span>Back</span></button></footer>`;
  document.body.append(page);
  const body = $('stBody');
  page.querySelectorAll('.st-team').forEach((b) => b.addEventListener('click', openTeam));
  page.querySelector('.st-back').addEventListener('click', () => page.close());
  page.querySelector('.st-home').addEventListener('click', () => window.ui2Main?.());

  /* ---------- the two sides that are compared ---------- */
  /* now and before: one row of numbers per point; heads: what stands under each point; open: now is not over yet */
  function sides() {
    const days = data.days;
    if (tab === 'case') {
      const [mine, them] = [
        data.cases.find((c) => c.current),
        data.cases.find((c) => c.id === other) || data.cases.find((c) => !c.current),
      ];
      const { first, day } = data.case;
      const last = day - first;
      const now = mine ? mine.run.slice(0, last + 1) : [];
      return {
        now,
        before: them ? them.run : [],
        sum: [now[last], them?.run[last]],
        heads: Array.from({ length: 7 }, (_, i) => (i === last ? 'Today' : `Day ${first + i}`)),
        names: ['This case', !them ? '' : other ? them.name : 'Last case'],
        open: true,
        at: last,
      };
    }
    if (tab === 'day') {
      const now = days.slice(-7);
      return {
        now,
        before: [],
        sum: [now[6], now[5]],
        heads: now.map((d, i) => (i === 6 ? 'Today' : weekday.format(dayOf(d.day)))),
        names: ['Today', 'Yesterday'],
        open: true,
        at: 6,
      };
    }
    const n = tab === 'week' ? 7 : 3;
    const now = days.slice(-1 - n, -1),
      before = days.slice(-1 - 2 * n, -1 - n);
    // a number is shown for the days that are known; the days before must all be known, or it would compare too little
    const add = (rows, all) =>
      Object.fromEntries(
        [...NUMBERS.map(([k]) => k), 'unknown'].map((key) => {
          const have = rows.map((r) => r[key]).filter(known);
          const enough = all ? have.length === rows.length : have.length;
          return [key, enough ? have.reduce((a, b) => a + b, 0) : null];
        }),
      );
    return {
      now,
      before,
      sum: [add(now), add(before, true)],
      whole: (key) => now.every((r) => known(r[key])),
      heads: now.map((d) => weekday.format(dayOf(d.day))),
      names: [`Last ${n} days`, `${n} days before`],
      at: -1,
    };
  }

  /* the one sentence: how now stands beside before. Before a day is over it is never called worse. */
  function words(side) {
    const [now, before] = side.sum.map((row) => row?.[pick]);
    if (!known(now) || !known(before) || (side.whole && !side.whole(pick))) return '';
    if (DID.includes(pick) && side.sum.some((row) => row.unknown)) return '';
    const gap = amount(pick, Math.abs(now - before));
    if (now === before) return now ? 'The same' : '';
    if (now > before) return gap + ' more';
    if (!side.open) return gap + (pick === 'raised' ? ' less' : ' fewer');
    if (pick === 'left_seen' || pick === 'not_seen') return gap + ' fewer so far';
    return gap + (tab === 'case' ? ' behind' : ' to reach yesterday');
  }

  /* ---------- the graph ---------- */
  const NOW = '#4a9bff',
    BEFORE = '#a0a0a8',
    PAST = '#5c5c64';
  function graph(side, w, h) {
    const cols = side.heads.length,
      day = tab === 'day';
    const line = side.now.map((r) => r[pick]),
      old = side.before.map((r) => r[pick]);
    const top = Math.max(1, ...[...line, ...old].filter(known));
    const x = (i) => +((w / cols) * (i + 0.5)).toFixed(1),
      y = (v) => +(h - 9 - (v / top) * (h - 20)).toFixed(1);
    /* a smooth line that never goes above or below its own points; days that are not known leave a gap */
    const path = (values) => {
      const runs = [];
      values.forEach((v, i) => {
        if (!known(v)) return;
        if (!i || !known(values[i - 1])) runs.push([]);
        runs.at(-1).push([x(i), y(v)]);
      });
      return runs
        .filter((p) => p.length > 1)
        .map((p) => {
          const n = p.length - 1,
            d = [];
          for (let i = 0; i < n; i++) d.push((p[i + 1][1] - p[i][1]) / (p[i + 1][0] - p[i][0]));
          const m = p.map((_, i) =>
            !i
              ? d[0]
              : i === n
                ? d[n - 1]
                : d[i - 1] * d[i] <= 0
                  ? 0
                  : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]),
          );
          let s = `M${p[0]}`;
          for (let i = 0; i < n; i++) {
            const q = (p[i + 1][0] - p[i][0]) / 3;
            s += `C${p[i][0] + q},${p[i][1] + m[i] * q} ${p[i + 1][0] - q},${p[i + 1][1] - m[i + 1] * q} ${p[i + 1]}`;
          }
          return s;
        })
        .join('');
    };
    const stroke = (d, color, width) =>
      `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round"/>`;
    const dot = (v, i, color, r) =>
      known(v)
        ? `<circle cx="${x(i)}" cy="${y(v)}" r="${r}" fill="${color}" stroke="#000" stroke-width="2.5"/>`
        : '';
    let inside = `<path d="M0 ${h - 1}H${w}" stroke="#26262a"/>`;
    if (day) {
      inside += stroke(path(line.slice(0, 6)), PAST, 2.5);
      if (line[6]) inside += stroke(`M${x(6)} ${h - 3}V${y(line[6])}`, NOW, 3);
      inside += line
        .map((v, i) => dot(v, i, i === 6 ? NOW : i === 5 ? BEFORE : PAST, i > 4 ? 7.5 : 4))
        .join('');
    } else {
      inside += stroke(path(old), BEFORE, 2.2) + stroke(path(line), NOW, 3);
      inside += old.map((v, i) => dot(v, i, BEFORE, 4.2)).join('');
      inside += line.map((v, i) => dot(v, i, NOW, 5.6)).join('');
    }
    return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true">${inside}</svg>`;
  }

  /* ---------- the page's parts ---------- */
  const mark = (color, text) => {
    const n = el('span', color);
    n.innerHTML = '<i aria-hidden="true"></i>';
    n.append(el('span', '', text));
    return n;
  };

  function head(side) {
    const title = NUMBERS.find(([k]) => k === pick)[1];
    const { day } = data.case;
    const box = el('div', 'st-head');
    const top = el('div', 'st-line');
    top.append(
      el('h3', '', tab !== 'case' ? title : title + (day > 1 ? ` in ${day} days` : ' on day 1')),
      el('b', '', words(side)),
    );
    const legend = el('div', 'st-legend');
    legend.append(mark('now', side.names[0]));
    if (tab === 'case' && data.cases.filter((c) => !c.current).length) {
      const b = press('st-other', '', openCases);
      b.append(mark('before', side.names[1]), el('em', '', '⌄'));
      b.setAttribute('aria-label', `Compared with: ${side.names[1]}. Choose another case`);
      legend.append(b);
    } else if (side.names[1]) legend.append(mark('before', side.names[1]));
    if (pick !== 'raised' && side.sum[0]?.[pick])
      legend.append(press('st-names', 'Names ›', openNames));
    box.append(top, legend);
    return box;
  }

  function under(side) {
    const row = el('div', 'st-axis');
    row.style.gridTemplateColumns = `repeat(${side.heads.length}, minmax(0, 1fr))`;
    side.heads.forEach((name, i) => {
      const col = el('div', i === side.at ? 'here' : '');
      col.append(el('span', '', name));
      const now = side.now[i],
        before = side.before[i];
      if (tab === 'day') {
        col.classList.add(i === 6 ? 'now' : i === 5 ? 'before' : 'past');
        col.append(el('b', '', short(now[pick])));
      } else {
        col.append(el('b', '', now ? short(now[pick]) : '\u00a0'));
        if (before)
          col.append(
            el(
              'i',
              '',
              (tab === '3' ? weekday.format(dayOf(before.day)) + ' ' : '') + short(before[pick]),
            ),
          );
      }
      row.append(col);
    });
    return row;
  }

  function list(side) {
    const box = el('div', 'st-list');
    const [now, before] = side.sum;
    const row = (key, label, tag) => {
      tag.append(el('span', '', label), el('b', '', full(now?.[key])));
      if (side.names[1]) {
        tag.append(el('i', '', full(before?.[key])));
        const say = `${label}: ${side.names[0]} ${full(now?.[key])}, ${side.names[1]} ${full(before?.[key])}`;
        tag.setAttribute('aria-label', say);
      }
      box.append(tag);
      return tag;
    };
    NUMBERS.forEach(([key, label], i) => {
      if (i === 2) box.append(el('hr'));
      const b = press(DID.includes(key) ? 'part' : '', '', () => {
        pick = key;
        render();
        box.isConnected ||
          body.querySelector('.st-list [aria-pressed="true"]')?.focus({ preventScroll: true });
      });
      b.setAttribute('aria-pressed', String(key === pick));
      row(key, label, b);
    });
    if (now?.unknown || before?.unknown) {
      const plain = el('div', 'part');
      plain.setAttribute('role', 'group');
      row('unknown', 'Not known', plain);
    }
    const blank = NUMBERS.some(([k]) => !known(now?.[k]) || (side.names[1] && !known(before?.[k])));
    if (blank) box.append(el('p', '', '– = the app did not count this yet.'));
    return box;
  }

  /* who of the team has typed */
  const missing = (mate, days) => days.filter((d) => d >= mate.since && !mate.days[d]);
  function teamWord() {
    if (!data) return '';
    const team = data.team;
    if (!team.length) return '+ Team';
    if (tab === 'day') {
      const done = team.filter((m) => m.days[data.today]).length;
      return `Team ${done} of ${team.length} ›`;
    }
    if (tab === 'case') return 'Team ›';
    const days = data.days.slice(tab === 'week' ? -8 : -4, -1).map((d) => d.day);
    const n = team.reduce((a, m) => a + missing(m, days).length, 0);
    return n ? `Team: ${n} ${n === 1 ? 'day' : 'days'} missing ›` : 'Team ✓ ›';
  }

  function render() {
    $('stTabs').replaceChildren(
      ...TABS.map(([key, label]) => {
        const b = press('', label, () => {
          tab = key;
          render();
          $('stTabs').querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
        });
        b.setAttribute('aria-pressed', String(key === tab));
        return b;
      }),
    );
    page.querySelectorAll('.st-team').forEach((b) => {
      b.textContent = teamWord();
      b.hidden = !data;
    });
    page.querySelector('.st-home').hidden = !document.querySelector(
      '#donorsPage[open], #hist[open], #casePage[open], #foundationNotes[open], dialog.report-dialog[open]',
    );
    if (!data) {
      const wait = el('div', 'st-wait');
      wait.append(el('p', '', failed || 'Loading…'));
      if (failed) wait.append(press('st-go', 'Try again', load));
      return body.replaceChildren(wait);
    }
    const side = sides();
    const left = el('div', 'st-left');
    const space = el('div', 'st-graph');
    space.setAttribute('role', 'img');
    space.setAttribute('aria-label', 'The same numbers as a line');
    left.append(head(side), space, under(side));
    const right = el('div', 'st-right');
    right.append(list(side));
    if (failed) right.append(el('p', 'st-note bad', failed));
    body.replaceChildren(left, right);
    space.innerHTML = graph(
      side,
      Math.max(100, space.clientWidth),
      Math.max(60, space.clientHeight),
    );
  }

  async function load() {
    if (loading) return;
    loading = true;
    const mine = ++job;
    failed = '';
    if (!data) render();
    try {
      const fresh = await api();
      if (mine === job) data = fresh; // something saved meanwhile is newer than this answer
    } catch (e) {
      failed = e.message;
    }
    loading = false;
    if (page.open) render();
  }
  async function change(what) {
    job++;
    const fresh = await api(what);
    job++;
    data = fresh;
    render();
  }

  /* ---------- the sheets ---------- */
  function sheet(id, label) {
    let d = $(id);
    if (!d) {
      d = el('dialog', 'st-sheet');
      d.id = id;
      document.body.append(d);
      // a tap beside a list closes it; beside a form it does not, so nothing typed is lost
      if (id !== 'stMate') d.addEventListener('click', (e) => e.target === d && d.close());
    }
    d.setAttribute('aria-label', label);
    const top = el('header');
    top.append(el('h3', '', label));
    const inside = el('div', 'st-sheet-body');
    const foot = el('footer');
    const say = el('p', 'st-note');
    say.setAttribute('role', 'status');
    foot.append(
      say,
      press('st-go', 'Done', () => d.close()),
    );
    d.replaceChildren(top, inside, foot);
    if (!d.open) d.showModal();
    return { d, inside, foot, say };
  }
  const person = (name, about) => {
    const row = el('div', 'st-person');
    const text = el('div');
    text.append(el('b', '', name), el('small', '', about));
    row.append(text);
    return row;
  };
  /* two taps for what cannot be taken back */
  const sure = (cls, label, ask, fn, say) => {
    const b = press(cls, label, async () => {
      if (b.textContent !== ask) return void (b.textContent = ask);
      b.disabled = true;
      try {
        await fn();
      } catch (e) {
        say.textContent = e.message;
        b.disabled = false;
        b.textContent = label;
      }
    });
    return b;
  };

  /* the donors behind the blue number */
  function openNames() {
    const title = NUMBERS.find(([k]) => k === pick)[1];
    const span =
      tab === 'case' ? null : tab === 'day' ? [data.today] : sides().now.map((d) => d.day);
    const field = pick === 'donated' ? 'gave' : 'day';
    const rows = data.people.filter(
      (p) =>
        (span ? span.includes(p[field]) : p.current && (pick === 'donated' ? p.donated : p.sent)) &&
        (!DID.includes(pick) || p.did === pick),
    );
    const count = sides().sum[0][pick];
    const { inside, say } = sheet('stPeople', `${title} · ${full(count)}`);
    const did = { answered: '', left_seen: 'Left on seen', not_seen: 'Not seen', unknown: '' };
    for (const p of rows) {
      const about = [
        p.seen_at ? 'Seen ' + when(p.seen_at) : p.at ? 'Sent ' + when(p.at) : '',
        p.how || (pick === 'messaged' ? did[p.did] : ''),
        p.arrived ? '' : 'Did not arrive',
        p.donated && pick !== 'donated' ? 'Donated ✓' : '',
      ];
      const row = person(p.name, about.filter(Boolean).join(' · '));
      let stopped = p.stopped;
      const paint = () => {
        stop.textContent = stopped ? 'Stopped ✓ Undo' : 'Asked to stop';
        stop.classList.toggle('st-on', stopped);
      };
      const stop = press('st-stop', '', async () => {
        stop.disabled = true;
        stop.textContent = 'Saving…';
        try {
          await change({ action: 'stop', id: p.id, on: !stopped });
          stopped = !stopped;
          say.textContent = `${p.name} ${stopped ? 'is left out of bulk DMs now' : 'gets bulk DMs again'}.`;
        } catch (e) {
          say.textContent = e.message;
        }
        stop.disabled = false;
        paint();
      });
      paint();
      row.append(stop);
      inside.append(row);
    }
    const typed = count - rows.length;
    if (typed > 0) inside.append(el('p', 'st-note', `+ ${typed} typed by the team (no names).`));
  }

  /* the other cases */
  function openCases() {
    const { d, inside } = sheet('stCases', 'Compare with');
    data.cases
      .filter((c) => !c.current)
      .forEach((c, i) => {
        const end = c.run.at(-1);
        const b = press('st-row', '', () => {
          other = i ? c.id : '';
          d.close();
          render();
        });
        const about = [`${full(end.donated)} donated`, `${full(end.messaged)} messaged`];
        b.append(...person(c.name + (i ? '' : ' (last case)'), about.join(' · ')).children);
        if (c.id === other || (!i && !other)) b.append(el('em', '', '✓'));
        inside.append(b);
      });
  }

  /* the team: who typed today, and a link for each */
  const linkOf = (mate) => location.origin + '/team#' + mate.key;
  const whatsapp = (text) =>
    window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
  const theDay = (iso) => {
    const back = data.days.length - 1 - data.days.findIndex((d) => d.day === iso);
    return back === 0
      ? 'Today'
      : back === 1
        ? 'Yesterday'
        : `${weekday.format(dayOf(iso))}, ${dayMonth.format(dayOf(iso))}`;
  };

  function openTeam() {
    if (!data) return;
    const { d, inside, say } = sheet('stTeam', 'Team today');
    inside.append(person('This app', `${data.app_today} messaged, counted by itself`));
    inside.lastChild.append(el('em', '', '✓'));
    const week = data.days.slice(-8, -1).map((x) => x.day);
    for (const mate of data.team) {
      const today = mate.days[data.today];
      const gone = missing(mate, week).map((x) => weekday.format(dayOf(x)));
      const row = el('div', 'st-person');
      const b = press('st-row', '', () => openMate(mate.id));
      const about = today ? `${today.messaged} messaged` : 'Not yet';
      b.append(
        ...person(mate.name, about + (gone.length ? ` · missing: ${gone.join(', ')}` : ''))
          .children,
      );
      row.append(b);
      if (today) row.append(el('em', '', '✓'));
      else
        row.append(
          press('st-link', 'Remind', () =>
            whatsapp(`Salam ${mate.name}, please type today's numbers here: ${linkOf(mate)}`),
          ),
        );
      inside.append(row);
    }
    const form = el('form', 'st-new');
    const name = el('input');
    name.maxLength = 30;
    name.placeholder = '+ Add teammate';
    name.autocomplete = 'off';
    name.setAttribute('aria-label', 'Name of the new teammate');
    const add = el('button', 'st-link', 'Add');
    form.append(name, add);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!name.value.trim() || add.disabled) return name.focus();
      add.disabled = true;
      add.textContent = 'Adding…';
      try {
        await change({ action: 'mate', name: name.value });
        openTeam();
        openMate(data.team.at(-1).id);
      } catch (err) {
        say.textContent = err.message;
        add.disabled = false;
        add.textContent = 'Add';
      }
    });
    inside.append(form);
    if (data.hand.length) inside.append(el('p', 'st-note', 'Typed by you before:'));
    for (const old of data.hand) {
      const row = person(dayMonth.format(dayOf(old.day)), `${old.messaged} messaged`);
      const go = async () => {
        await change({ action: 'delete', id: old.id });
        row.remove();
      };
      row.append(sure('st-stop', 'Delete', 'Delete?', go, say));
      inside.append(row);
    }
    d.querySelector('.st-sheet-body').scrollTop = 0;
  }

  const FIELDS = [
    ['messaged', 'Messaged'],
    ['answered', 'Answered'],
    ['left_seen', 'Left on seen'],
    ['donated', 'Donated'],
  ];
  function openMate(id) {
    const find = () => data.team.find((m) => m.id === id);
    const mate = find();
    const { d, inside, foot, say } = sheet('stMate', mate.name);
    d.addEventListener('close', () => $('stTeam')?.open && openTeam(), { once: true });
    const links = el('div', 'st-two');
    const copy = press('st-soft', 'Copy link', async () => {
      try {
        await navigator.clipboard.writeText(linkOf(mate));
        copy.textContent = '✓ Copied';
      } catch {
        say.textContent = linkOf(mate);
      }
      setTimeout(() => (copy.textContent = 'Copy link'), 2000);
    });
    links.append(
      press('st-soft', 'Send link', () =>
        whatsapp(
          `Salam ${mate.name}, type your numbers here every evening. This link is only for you: ${linkOf(mate)}`,
        ),
      ),
      copy,
    );
    inside.append(links, el('p', 'st-note', 'The link opens only their own numbers, no donors.'));
    const form = el('form');
    form.id = 'stMateForm';
    const field = (label, input) => {
      const l = el('label', 'st-field');
      l.append(el('span', '', label), input);
      form.append(l);
      return input;
    };
    const day = field('Numbers of', el('select'));
    for (const x of data.days.slice(-8).reverse()) {
      const o = el('option', '', theDay(x.day) + (mate.days[x.day] ? ' ✓' : ''));
      o.value = x.day;
      day.append(o);
    }
    const inputs = FIELDS.map(([key, label]) => {
      const input = field(label, el('input'));
      input.name = key;
      input.inputMode = 'numeric';
      input.autocomplete = 'off';
      input.placeholder = '0';
      return input;
    });
    const fill = () => {
      const row = find().days[day.value];
      inputs.forEach((i) => (i.value = row ? row[i.name] : ''));
    };
    day.addEventListener('change', fill);
    fill();
    const save = el('button', 'st-go', 'Save');
    const reset = () => (save.textContent = 'Save');
    form.addEventListener('input', reset);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (save.disabled) return;
      save.disabled = true;
      save.textContent = 'Saving…';
      say.textContent = '';
      const entry = Object.fromEntries(inputs.map((i) => [i.name, i.value]));
      try {
        await change({ action: 'type', id, day: day.value, entry });
        save.textContent = '✓ Saved';
      } catch (err) {
        say.textContent = err.message;
        reset();
      }
      save.disabled = false;
    });
    save.setAttribute('form', form.id);
    const remove = async () => {
      await change({ action: 'unmate', id });
      d.close();
    };
    inside.append(
      form,
      sure('st-remove', 'Remove from team', 'Remove? Their link stops', remove, say),
    );
    foot.querySelector('.st-go').className = 'st-soft';
    foot.insertBefore(save, foot.lastChild);
  }

  let waiting = 0;
  new ResizeObserver(() => {
    cancelAnimationFrame(waiting);
    waiting = requestAnimationFrame(() => {
      const space = body.querySelector('.st-graph');
      if (page.open && data && space)
        space.innerHTML = graph(
          sides(),
          Math.max(100, space.clientWidth),
          Math.max(60, space.clientHeight),
        );
    });
  }).observe(body);
  document.addEventListener('visibilitychange', () => !document.hidden && page.open && load());

  window.GLStats = {
    open() {
      if (!page.open) {
        tab = 'day';
        pick = 'raised';
        other = '';
        page.showModal();
        render();
      }
      load();
    },
  };
})();
