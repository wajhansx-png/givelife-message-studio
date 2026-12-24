/* Auto replies: the owner's own written replies for chats where someone sends a picture or says done/donated. */
(() => {
  const make = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const dlg = make('dialog', 'donor-form-dialog replies-dialog');
  dlg.setAttribute('aria-label', 'Auto replies');
  dlg.innerHTML =
    '<h2>Reply</h2><p class="rep-hint">When someone sends a payment picture or says “done”, these go out by themselves (only while Auto is on).</p>' +
    '<label class="rep-switch"><input type="checkbox" id="repEnabled" role="switch"><span>Replies ON</span></label>' +
    '<section class="rep-group"><h3>Saved contacts</h3><small>Numbers already in Donors. Ask them to share the case.</small><div id="repList"></div><button type="button" class="rep-add" id="repAdd">+ Add</button></section>' +
    '<section class="rep-group"><h3>New contacts</h3><small>Numbers not in Donors. Ask them to join GiveLife and share.</small><div id="repNewList"></div><button type="button" class="rep-add" id="repAddNew">+ Add</button></section>' +
    '<p id="repNote" role="status" aria-live="polite"></p><div class="rep-actions"><button type="button" id="repClose">Close</button><button type="button" class="primary" id="repSave">Save</button></div>';
  document.body.append(dlg);
  const $ = (id) => document.getElementById(id);
  let dirty = false;
  dlg.addEventListener('input', () => (dirty = true));
  const row = (text, list = 'repList') => {
    const box = make('div', 'rep-row');
    const ta = make('textarea', '');
    ta.rows = 2;
    ta.maxLength = 1000;
    ta.placeholder =
      list === 'repList'
        ? 'e.g. JazakAllah! Please share this case in your groups. 🤲'
        : 'e.g. JazakAllah! Join GiveLife and share: <group link>';
    ta.value = text || '';
    const rm = make('button', 'tool rep-remove', '✕');
    rm.setAttribute('aria-label', 'Remove this reply');
    rm.type = 'button';
    rm.onclick = () => {
      box.remove();
      dirty = true;
    };
    box.append(ta, rm);
    $(list).append(box);
  };
  const note = (t, bad) => {
    $('repNote').textContent = t;
    $('repNote').style.color = bad ? 'var(--red)' : '';
  };
  async function load() {
    try {
      const r = await fetch('/reply-setup');
      const d = await r.json();
      // Never set up before: start ON, so the owner only has to write the replies and Save.
      $('repEnabled').checked = d.configured ? !!d.enabled : true;
      $('repList').textContent = '';
      $('repNewList').textContent = '';
      (d.replies && d.replies.length ? d.replies : ['']).forEach((t) => row(t, 'repList'));
      (d.new_replies && d.new_replies.length ? d.new_replies : ['']).forEach((t) =>
        row(t, 'repNewList'),
      );
      dirty = false;
      note(d.autopilot ? '' : 'Auto is off. Replies are saved and go out once Auto is on.', false);
    } catch (e) {
      note('Could not load your replies.', true);
    }
  }
  const texts = (list) =>
    [...$(list).querySelectorAll('textarea')].map((t) => t.value.trim()).filter(Boolean);
  async function save(close) {
    $('repSave').disabled = true;
    try {
      const r = await fetch('/reply-setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enabled: $('repEnabled').checked,
          replies: texts('repList'),
          new_replies: texts('repNewList'),
        }),
      });
      const d = await r.json();
      if (!r.ok) throw Error(d.error || 'Could not save.');
      dirty = false;
      note('Saved ✓' + (d.enabled ? ' · replies ON' : ' · replies OFF'), false);
      if (close) setTimeout(() => dlg.open && !dirty && dlg.close(), 700);
    } catch (e) {
      note(e.message, true); // the typed text stays in the boxes
    } finally {
      $('repSave').disabled = false;
    }
  }
  $('repAdd').onclick = () => row('', 'repList');
  $('repAddNew').onclick = () => row('', 'repNewList');
  $('repEnabled').onchange = () => save(false);
  $('repSave').onclick = () => save(true);
  $('repClose').onclick = () => {
    if (dirty && !confirm('Close without saving your changes?')) return;
    dlg.close();
  };
  dlg.addEventListener('cancel', (e) => {
    if (dirty && !confirm('Close without saving your changes?')) e.preventDefault();
  });
  const open = () => {
    load();
    dlg.showModal();
  };
  /* The Reply button lives in the header More menu (and the old message tools menu as a fallback). */
  const place = () => {
    const panel =
      document.querySelector('#mainNavMore .compact-nav-panel') ||
      document.querySelector('.overflow-tools>div');
    if (!panel || panel.querySelector('.reply-open')) return !!panel;
    const b = make('button', 'tool reply-open', 'Reply');
    b.type = 'button';
    b.onclick = open;
    panel.append(b);
    return true;
  };
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', place);
  else place();
  window.AutoReplies = { open };
})();

/* Report: four numbered facts about what is happening right now, one short line each. */
(() => {
  const GROUP_NAMES = {
    main: 'GiveLife',
    community: 'Upwork Community',
    fiverr: 'Fiverr Course',
    upwork: 'Upwork Course',
    uet: 'Fiverr UET',
    toprated: 'Top Rated',
  };
  const dlg = document.createElement('dialog');
  dlg.className = 'report-dialog';
  dlg.setAttribute('aria-label', 'Report');
  dlg.innerHTML =
    '<div class="report-card"><header class="rp-head"><b>Activity Report</b></header><ol class="report-list" aria-label="Right now">' +
    [
      [
        'Groups Sent',
        'reportGroups',
        '<path d="M12 3 3 8l9 5 9-5-9-5z"/><path d="m3 12 9 5 9-5"/><path d="m3 16 9 5 9-5"/>',
      ],
      ['Replies', 'reportReplies', '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 6 6v3"/>'],
      [
        'Resumes',
        'reportResumes',
        '<path d="M21 12a9 9 0 0 0-15.5-6.2L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 15.5 6.2L21 16"/><path d="M16 16h5v5"/>',
      ],
    ]
      .map(
        ([t, id, ico], i) =>
          '<li><svg class="rp-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
          ico +
          '</svg><span class="rp-n" aria-hidden="true">' +
          (i + 1) +
          '</span><span class="rp-t">' +
          t +
          '</span><b class="rp-v" id="' +
          id +
          '">…</b><small class="rp-s" id="' +
          id +
          'Sub"></small></li>',
      )
      .join('') +
    '</ol><p id="reportToday" class="rp-today"></p><section id="autoControls" class="auto-controls" aria-label="Auto controls"><h3>Automations <small id="autoCount"></small></h3><div id="autoCards"></div><p id="autoMsg" class="auto-msg" role="alert"></p></section><button type="button" id="autoStopAll" hidden>Stop all Auto</button><footer class="report-footer"><button type="button" id="reportClose" aria-label="Close report">Back</button></footer></div>';
  document.body.append(dlg);
  const $ = (id) => document.getElementById(id);
  const clock = (sec) =>
    new Date(sec * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const put = (id, value, sub) => {
    $(id).textContent = value;
    $(id + 'Sub').textContent = sub || '';
    const li = $(id).parentElement;
    li.title = sub || '';
    // a screen reader hears the card as it reads: "Groups Sent: 37. Auto is off"
    li.setAttribute(
      'aria-label',
      li.querySelector('.rp-t').textContent + ': ' + value + (sub ? '. ' + sub : ''),
    );
    li.dataset.bad = /^Unavailable/.test(sub || '') ? '1' : '';
    const n = (k) => (/\d+/.exec($(k).textContent) || ['0'])[0];
    $('reportToday').textContent =
      'Today: ' + n('reportGroups') + ' group posts · ' + n('reportReplies') + ' replies';
  };
  async function readReport(path) {
    const response = await fetch(path);
    const data = await response.json();
    if (!response.ok) throw Error(data.error || 'Unavailable');
    return data;
  }
  async function fill() {
    for (const id of ['reportGroups', 'reportReplies', 'reportResumes']) put(id, '…');
    try {
      const d = await readReport('/autopilot'),
        st = d.status || {},
        t = st.today || {},
        next = (st.next || [])[0];
      put(
        'reportGroups',
        String(t.posts || 0),
        !d.on
          ? 'Auto is off'
          : next
            ? 'Next: ' +
              (GROUP_NAMES[next.group] || next.group) +
              (next.in ? ' in ' + next.in + ' min' : ' now')
            : 'Nothing due',
      );
    } catch (e) {
      put('reportGroups', '—', 'Unavailable · try again in a moment');
    }
  }
  const remember = (on) => {
    try {
      on
        ? localStorage.setItem('givelife-report-open', '1')
        : localStorage.removeItem('givelife-report-open');
    } catch (e) {}
  };
  async function fillExtra() {
    try {
      const d = await readReport('/report'),
        r = d.replies || {},
        list = d.resumes || [],
        last = list[0];
      put(
        'reportReplies',
        String(r.today || 0),
        (r.total || 0) + ' in total' + (r.on ? '' : ' · Reply is off'),
      );
      put(
        'reportResumes',
        String(list.length),
        last
          ? 'Latest: ' + last.what + ' · ' + last.when + (last.state ? ' · ' + last.state : '')
          : '',
      );
    } catch (e) {
      put('reportReplies', '—', 'Unavailable');
      put('reportResumes', '—', 'Unavailable');
    }
  }
  /* ---- Auto: Group Auto, DM Top Donors, DM Important Donors. Each card only talks to /auto-controls;
     the server runs everything, so closing the browser changes nothing. ---- */
  const cards = {};
  let autoTimer = 0,
    autoBusy = false,
    autoRevision = 0,
    busyNow = false;
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const autoSay = (text) => ($('autoMsg').textContent = text || '');
  /* One tap switches every running Auto off (one after the other, so the server never races). */
  $('autoStopAll').onclick = async () => {
    const stop = $('autoStopAll');
    stop.disabled = true;
    try {
      for (const [id, x] of Object.entries(cards))
        if (x.last && x.last.on && !x.giki) paint(await autoCall({ control: id, on: false }));
      autoSay('Everything is off. Nothing more will be sent.');
    } catch (e) {
      autoSay(e.message);
    }
    stop.disabled = false;
  };
  async function autoCall(body) {
    const controller = new AbortController(),
      timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const r = await fetch('/auto-controls', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(d.error || 'That did not work. Check status before retrying.');
      if (!d.controls) throw Error('Unexpected response. Check status before retrying.');
      return d;
    } catch (error) {
      if (controller.signal.aborted) throw Error('Timed out · refresh status before retrying');
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }
  function buildCard(c) {
    const card = el('article', 'auto-card'),
      head = el('div', 'auto-head'),
      sw = el('button', 'auto-switch'),
      stats = el('dl', 'auto-stats'),
      note = el('p', 'auto-note'),
      line = el('p', 'auto-line'),
      edit = el('button', 'auto-edit', '⚙︎'),
      settingsDialog = el('dialog', 'auto-settings-dialog'),
      set = el('button', 'auto-set'),
      form = el('form', 'auto-form');
    card.dataset.control = c.id;
    const identity = el('div', 'auto-identity');
    const progress = el('div', 'auto-batch-progress'),
      fill = el('span', 'auto-progress-fill');
    progress.hidden = true;
    progress.setAttribute('role', 'progressbar');
    progress.setAttribute('aria-label', c.title + ' progress');
    progress.setAttribute('aria-valuemin', '0');
    progress.setAttribute('aria-valuemax', '100');
    fill.setAttribute('aria-hidden', 'true');
    progress.append(fill);
    const who = el('small', 'auto-who');
    who.hidden = true;
    identity.append(el('h4', '', c.title), who, progress);
    if (c.giki) head.append(identity);
    else head.append(identity, edit, sw);
    edit.setAttribute('aria-label', 'Edit Settings');
    edit.title = c.title + ' settings';
    settingsDialog.setAttribute('aria-label', c.title + ' settings');
    sw.type = edit.type = set.type = 'button';
    set.title = 'Change ' + c.title + ' settings';
    sw.setAttribute('role', 'switch');
    sw.setAttribute('aria-label', c.title);
    for (const [k, label] of [
      ['recipients', c.id === 'group' ? 'groups' : c.id === 'volunteer' ? 'volunteers' : 'donors'],
      ['sent', 'sent'],
      ['pending', 'left'],
      ['next', 'next'],
    ]) {
      const row = el('div');
      row.append(el('dt', '', label), el('dd', '', '—'));
      row.dataset.stat = k;
      stats.append(row);
    }
    form.hidden = true;
    form.append(el('p', 'auto-error'));
    settingsDialog.append(form);
    if (c.giki) {
      card.dataset.giki = '1';
      const sub = el('small', 'ui2-auto-sub');
      identity.firstChild.after(sub);
      card.append(head);
      cards[c.id] = { card, line: sub, who, progress, fill, giki: true };
      $('autoCards').append(card);
      return;
    }
    card.append(head, line, stats, note, set, settingsDialog);
    cards[c.id] = {
      card,
      sw,
      stats,
      note,
      line,
      set,
      edit,
      form,
      settingsDialog,
      progress,
      fill,
      who,
      saving: false,
      fields: c.fields,
      filled: false,
    };
    set.onclick = () => edit.click();
    sw.onclick = () => toggle(c.id);
    edit.onclick = () => {
      if (settingsDialog.open) return;
      fillForm(c.id);
      form.hidden = false;
      settingsDialog.showModal();
    };
    settingsDialog.addEventListener('cancel', (event) => {
      if (cards[c.id].saving) event.preventDefault();
    });
    settingsDialog.addEventListener('close', () => {
      form.hidden = true;
      edit.focus({ preventScroll: true });
    });
    form.onsubmit = (e) => {
      e.preventDefault();
      saveForm(c.id);
    };
    $('autoCards').append(card);
  }
  function fillForm(id) {
    const x = cards[id],
      view = x.last;
    x.form.replaceChildren(
      el('b', 'auto-form-title', view.title + ' settings'),
      el('p', 'auto-form-note', view.on ? 'Sending now: changes apply from the next send.' : ''),
      el('p', 'auto-error'),
    );
    for (const f of x.fields) {
      const label = el('label'),
        text = el(
          'span',
          '',
          {
            main_every: 'GiveLife (min)',
            freelance_every: 'Other groups (min)',
            gap_minutes: 'Gap (min)',
            gap_seconds: 'Gap (sec)',
            vary_seconds: 'Variation (sec)',
            batch_size: 'Per batch',
            rest_minutes: 'Rest (min)',
            rest_seconds: 'Rest (sec)',
            count: 'Donors',
            follow_up: 'Send follow-up',
            include_contacted: 'Include contacted',
            share: 'Send share message',
          }[f.key] || f.label,
        );
      let input;
      if (f.type === 'select') {
        input = el('select');
        for (const o of f.options) input.append(new Option(o.replace('_', ' '), o));
      } else {
        input = el('input');
        input.type = f.type === 'check' ? 'checkbox' : 'number';
        if (f.type === 'number') {
          input.min = f.min;
          input.max = f.max;
          input.step = 'any';
        }
      }
      input.name = f.key;
      input.title = f.label;
      if (f.type === 'number') input.placeholder = 'Saved default';
      const value = view.settings[f.key];
      if (f.type === 'check') input.checked = !!value;
      else input.value = value == null ? '' : value;
      label.className = f.type === 'check' ? 'auto-check' : '';
      label.append(...(f.type === 'check' ? [input, text] : [text, input]));
      x.form.append(label);
    }
    const save = el('button', 'auto-save', 'Save'),
      cancel = el('button', '', 'Cancel');
    save.type = 'submit';
    cancel.type = 'button';
    cancel.onclick = () => x.settingsDialog.close();
    x.form.append(save, cancel);
  }
  async function saveForm(id) {
    const x = cards[id],
      settings = {};
    if (x.saving) return;
    for (const f of x.fields) {
      const input = x.form.elements[f.key];
      if (!input) continue;
      settings[f.key] =
        f.type === 'check'
          ? input.checked
          : f.type === 'number'
            ? input.value === ''
              ? null
              : Number(input.value)
            : input.value;
    }
    x.saving = true;
    autoRevision++;
    const actions = [...x.form.querySelectorAll('button,input,select')];
    actions.forEach((button) => {
      button.disabled = true;
    });
    x.form.setAttribute('aria-busy', 'true');
    try {
      x.form.querySelector('.auto-error').textContent = '';
      paint(await autoCall({ control: id, settings }));
      x.settingsDialog.close();
      autoSay('Saved · nothing was restarted');
    } catch (e) {
      x.form.querySelector('.auto-error').textContent = e.message;
    } finally {
      autoRevision++;
      x.saving = false;
      actions.forEach((button) => {
        button.disabled = false;
      });
      x.form.removeAttribute('aria-busy');
    }
  }
  async function toggle(id) {
    const x = cards[id];
    if (autoBusy) return;
    const turningOn = !x.last.on && x.last.state !== 'STOPPING';
    if (turningOn && id !== 'group' && id !== 'thanks') {
      const s = x.last.settings,
        what =
          id === 'important'
            ? 'up to ' + s.count + ' Important donors, ' + s.gap_minutes + ' minutes apart'
            : id === 'volunteer'
              ? 'every volunteer one by one (case + poster' +
                (s.share ? ', then the share message' : '') +
                '), ' +
                s.gap_minutes +
                ' minutes apart, ' +
                s.rest_minutes +
                ' minutes rest after every ' +
                s.batch_size
              : 'your Top donors the way you usually send';
      if (!confirm('Switch ' + x.last.title + ' ON? It will DM ' + what + '.')) return;
    }
    autoBusy = true;
    autoRevision++;
    for (const item of Object.values(cards)) if (item.sw) item.sw.disabled = true;
    x.sw.setAttribute('aria-busy', 'true');
    x.sw.textContent = turningOn ? 'Starting…' : 'Stopping…';
    autoSay('');
    try {
      paint(await autoCall({ control: id, on: turningOn }));
    } catch (e) {
      autoSay(e.message);
      paint({ controls: { [id]: x.last } });
    } finally {
      autoRevision++;
      autoBusy = false;
      x.sw.removeAttribute('aria-busy');
      for (const item of Object.values(cards)) if (item.sw) item.sw.disabled = false;
    }
  }
  /* What happened, in one plain sentence. */
  function plain(c) {
    const sent = Number(c.sent) || 0,
      total = Number(c.recipients) || 0,
      left = Number(c.pending) || 0,
      at = c.next_at ? ' · next ' + clock(c.next_at) : '';
    if (c.id === 'group') {
      if (c.state === 'ON') return 'Posting' + at;
      return sent ? 'Off · ' + sent + (sent === 1 ? ' post' : ' posts') + ' today' : 'Off';
    }
    if (c.state === 'STOPPING') return 'Stopping after this DM';
    if (c.state === 'ON') return total ? sent + ' of ' + total + ' sent' + at : 'Starting…';
    if (!total && !sent) return 'Off';
    if (left && /unconfirmed|disconnect|restrict/i.test(c.note || ''))
      return 'Stopped · check WhatsApp';
    return (left ? 'Stopped · ' : 'Done · ') + sent + ' of ' + total + ' sent';
  }
  /* The settings in one short line, so what the Auto will do is visible without opening anything. */
  function settingsLine(c) {
    const s = c.settings || {},
      usual = (v, unit) => (v == null || v === '' ? 'usual' : v + unit);
    if (c.id === 'group')
      return (
        (s.main_every ? 'GiveLife every ' + s.main_every + ' min' : 'GiveLife on schedule') +
        (s.freelance_every ? ' · Freelance every ' + s.freelance_every + ' min' : '')
      );
    if (c.id === 'thanks')
      return (
        s.gap_minutes +
        ' min apart · ' +
        s.batch_size +
        ' per batch · ' +
        s.rest_minutes +
        ' min rest'
      );
    if (c.id === 'important') return s.count + ' donors · ' + s.gap_minutes + ' min apart';
    if (c.id === 'volunteer')
      return (
        s.gap_minutes +
        ' min apart · ' +
        s.batch_size +
        ' per batch · ' +
        s.rest_minutes +
        ' min rest' +
        (s.share ? ' · + share' : '')
      );
    return usual(s.gap_minutes, ' min') + ' apart · ' + usual(s.batch_size, '') + ' per batch';
  }
  /* The person being sent to right now: their name, and how many of their messages went (4 messages = 25% each). */
  function paintPerson(x, p) {
    const pct = p ? Math.round((100 * p.done) / Math.max(1, p.steps)) : 0,
      say = p ? p.name + ' · ' + p.done + '/' + p.steps + ' · ' + pct + '%' : '';
    x.who.hidden = x.progress.hidden = !p;
    x.who.textContent = say;
    x.progress.setAttribute('aria-valuenow', String(pct));
    x.progress.setAttribute(
      'aria-valuetext',
      p ? p.name + ': ' + p.done + ' of ' + p.steps + ' messages' : '',
    );
    x.progress.title = say;
    x.fill.style.width = pct + '%';
    x.card.dataset.person = p ? '1' : '';
  }
  function paintGiki(id, g) {
    if (!cards[id]) {
      buildCard({ id, title: g.title, giki: true });
      if (id.startsWith('live_')) $('autoCards').prepend(cards[id].card); // a running batch goes first
    }
    const x = cards[id];
    x.last = g;
    const h = x.card.querySelector('h4');
    if (h && h.textContent !== g.title) h.textContent = g.title;
    x.card.dataset.state = g.active ? 'ON' : 'OFF';
    x.line.textContent = g.active
      ? g.sent +
        ' of ' +
        g.total +
        ' sent' +
        (g.person ? '' : g.current ? ' · ' + g.current : '') +
        (!g.person && g.next_at ? ' · next ' + clock(g.next_at) : '')
      : g.total
        ? (g.state === 'Completed' ? 'Done · ' : g.state + ' · ') +
          g.sent +
          ' of ' +
          g.total +
          ' sent'
        : 'Not sending';
    paintPerson(x, g.active ? g.person : null);
  }
  function paint(view) {
    for (const c of Object.values(view.controls || {})) {
      if (!cards[c.id]) buildCard(c);
      const x = cards[c.id];
      x.last = c;
      x.sw.textContent = c.state === 'STOPPING' ? 'STOPPING' : c.on ? 'ON' : 'OFF';
      x.sw.setAttribute('aria-checked', c.on ? 'true' : 'false');
      x.card.dataset.state = c.state;
      const v = {
        recipients: c.recipients,
        sent: c.sent,
        pending: c.pending,
        next: c.next_at ? clock(c.next_at) : '—',
      };
      for (const row of x.stats.children) row.lastChild.textContent = v[row.dataset.stat];
      x.note.textContent = c.note || '';
      x.line.textContent = plain(c);
      x.set.textContent = settingsLine(c);
      // Delivery progress uses the original audience. Failed/skipped recipients
      // must not turn a partly delivered batch into a false 100% when pending is zero.
      const done = Math.max(0, Number(c.sent) || 0),
        total = Math.max(done, Number(c.recipients) || 0, done + (Number(c.pending) || 0)),
        hasBatch = c.id !== 'group' && total > 0,
        ratio = hasBatch ? Math.min(1, done / total) : 0;
      x.card.dataset.progressTotal = hasBatch ? String(total) : '0';
      x.card.dataset.complete = hasBatch && done === total ? '1' : '';
      x.progress.hidden = !hasBatch;
      x.progress.setAttribute('aria-valuenow', String(Math.round(ratio * 100)));
      x.progress.setAttribute('aria-valuetext', done + ' of ' + total + ' sent');
      x.progress.title = done + ' of ' + total + ' sent';
      x.fill.style.width = ratio * 100 + '%';
      x.card.title = c.note || '';
      /* Same rule plain() already uses for "Stopped · check WhatsApp": red means it stopped and needs a look. */
      x.card.dataset.alert =
        !c.on && Number(c.pending) && /unconfirmed|disconnect|restrict/i.test(c.note || '')
          ? '1'
          : '';
      x.card.dataset.prog = c.id !== 'group' && total ? '1' : '';
      if ('person' in c) paintPerson(x, c.person); // DM cards: the bar is for the person now, not the batch
    }
    for (const [id, g] of Object.entries(view.giki || {})) paintGiki(id, g);
    /* DM batches started anywhere else (Donors tab, chat, Case page, Volunteers): live while they run, gone when done. */
    const live = view.live || [];
    for (const g of live) paintGiki(g.id, g);
    for (const id of Object.keys(cards))
      if (id.startsWith('live_') && !live.some((g) => g.id === id)) {
        cards[id].card.remove();
        delete cards[id];
      }
    // every card on the screen is counted (the Giki and live DM cards too), so "n/7 on" matches what you see
    const all = Object.values(cards).filter((x) => x.last && x.card.isConnected),
      running = all.filter((x) => x.last.on || x.last.active).length,
      count = $('autoCount');
    count.textContent = running + '/' + all.length + ' on';
    count.dataset.run = running ? '1' : '';
    $('autoStopAll').hidden = !all.some((x) => !x.giki && x.last.on);
    busyNow = Object.values(cards).some((x) => x.last && (x.last.on || x.last.active));
  }
  async function autoRefresh() {
    if (autoBusy || Object.values(cards).some((x) => x.saving)) return;
    const revision = autoRevision;
    try {
      const result = await readReport('/auto-controls');
      if (revision === autoRevision && dlg.open) {
        paint(result);
        if ($('autoMsg').textContent === 'Cannot refresh · try again') autoSay('');
      }
    } catch (e) {
      if (revision === autoRevision && dlg.open) autoSay('Cannot refresh · try again');
    }
  }
  const open = () => {
    fill();
    fillExtra();
    if (!Object.keys(cards).length) $('autoCount').textContent = 'Loading…'; // never an empty list with no word
    autoRefresh();
    clearTimeout(autoTimer);
    /* One call: every 3 s while something sends, every 15 s when nothing does (fewer calls, less CPU). */
    const tick = () => {
      autoTimer = setTimeout(
        async () => {
          if (dlg.open && !document.hidden) await autoRefresh();
          if (dlg.open) tick();
        },
        busyNow ? 3000 : 15000,
      );
    };
    tick();
    if (!dlg.open) dlg.showModal();
    remember(true);
  };
  dlg.addEventListener('close', () => {
    clearTimeout(autoTimer);
    autoRevision++;
    for (const x of Object.values(cards))
      if (x.settingsDialog && x.settingsDialog.open) x.settingsDialog.close();
    remember(false);
  });
  /* Reopening the app returns to the Report if it was open. */
  try {
    if (localStorage.getItem('givelife-report-open') === '1') {
      const back = setTimeout(open, 600);
      // never on top of a page that was opened meanwhile
      addEventListener('pointerdown', () => clearTimeout(back), { capture: true, once: true });
    }
  } catch (e) {}
  $('reportClose').onclick = () => {
    remember(false);
    dlg.close();
  };
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg) dlg.close();
  });
  const place = () => {
    const bar = document.querySelector('.brandbar');
    if (bar && !bar.querySelector('.report-open')) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'report-open';
      b.title = 'Report';
      b.setAttribute('aria-label', 'Report');
      b.textContent = 'Report';
      b.onclick = open;
      const more = bar.querySelector('#mainNavMore');
      more ? bar.insertBefore(b, more) : bar.append(b);
    }
  };
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', place);
  else place();
  window.GiveLifeReport = { open };
})();

/* Resume messages: pick GiveLife or Freelance, then resume now or at a Pakistan time. */
(() => {
  const dlg = document.createElement('dialog');
  dlg.className = 'resume-groups-dialog';
  dlg.setAttribute('aria-label', 'Resume messages');
  dlg.innerHTML =
    '<h2>Resume messages</h2><label for="rgWhich">Which groups?</label><select id="rgWhich"><option value="main">GiveLife</option><option value="free">All freelance groups</option><option value="all">All 6 groups</option></select><label for="rgTime">Resume at (Pakistan time, optional)</label><input id="rgTime" type="time" step="60"><p id="rgNote" role="status"></p><div class="rg-actions"><button type="button" id="rgCancel">Cancel</button><button type="button" id="rgAt">Resume at time</button><button type="button" id="rgNow" class="primary">Resume now</button></div>';
  document.body.append(dlg);
  const $ = (id) => document.getElementById(id);
  async function go(at) {
    const note = $('rgNote');
    if (at === '') return (note.textContent = 'Pick a time first, or press Resume now.');
    note.textContent = 'Working…';
    for (const b of dlg.querySelectorAll('button')) b.disabled = true;
    try {
      const r = await fetch('/schedule-resume', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ which: $('rgWhich').value, at: at || '' }),
        }),
        d = await r
          .json()
          .catch(() => ({ error: 'The app is restarting. Try again in a minute.' }));
      if (!r.ok) throw Error(d.error || 'Could not resume.');
      note.textContent = '✓ ' + d.message;
      setTimeout(() => dlg.open && dlg.close(), 1600);
    } catch (e) {
      note.textContent = e.message;
    } finally {
      for (const b of dlg.querySelectorAll('button')) b.disabled = false;
    }
  }
  $('rgNow').onclick = () => go(null);
  $('rgAt').onclick = () => go($('rgTime').value);
  $('rgCancel').onclick = () => dlg.close();
  const open = () => {
    $('rgNote').textContent = '';
    dlg.showModal();
  };
  const place = () => {
    const panel = document.querySelector('#mainNavMore .compact-nav-panel');
    if (!panel || panel.querySelector('.resume-open')) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tool resume-open';
    b.textContent = 'Resume messages';
    b.onclick = open;
    panel.append(b);
  };
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', place);
  else place();
})();

/* Phone main screen: Chat | Group messages | Donors along the bottom (the top copy is hidden by CSS). */
(() => {
  const place = () => {
    const foot = document.querySelector('.app > .foot'),
      top = document.querySelector('.brandbar .seg button');
    if (!foot || !top || foot.querySelector('#navGroups')) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.id = 'navGroups';
    b.className = 'ghost';
    b.textContent = 'Group messages';
    b.onclick = () => top.click();
    const donors = foot.querySelector('#openDonors');
    donors ? donors.before(b) : foot.append(b);
  };
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', place);
  else place();
})();
