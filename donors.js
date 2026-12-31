/* Donor data never contains a phone number in this client. IDs go to the server. */
(() => {
  const el = (id) => document.getElementById(id),
    make = (tag, cls, text) => {
      const n = document.createElement(tag);
      if (cls) n.className = cls;
      if (text != null) n.textContent = text;
      return n;
    };
  /* /giki: the same Volunteers screen, pointed at the Giki list and the Giki WhatsApp (see giki.js). */
  const GIKI = !!window.GIKI_LINE,
    VOL = GIKI ? (window.GIKI_BASE || '/giki') + '/volunteers' : '/volunteers';
  /* Owner, 2026-12-20: on the donors page the Volunteers tab is now a simple list like the others (names, every row option,
     one extra: a Uni name in front of the name). The old Volunteers screen (showVolunteers: batches, timing, its own
     message) is kept below, not deleted, and still runs on the Giki pages. `tab` is read when called. */
  const onVolScreen = () => GIKI && tab === 'volunteers';
  const page = make('dialog', 'donor-page');
  page.id = 'donorsPage';
  page.setAttribute('aria-label', 'Donor Hub');
  page.innerHTML = `<div class="donor-shell"><header class="donor-head"><div class="donor-title"><h1>Donors <span class="donor-count" id="donorTotal"></span></h1></div><span class="donor-total"><small>Total donated</small> <strong id="donorTotalAmount">PKR 0</strong></span><span class="donor-total"><small>Normal total</small> <strong id="donorNormalTotal">PKR 0</strong></span><span class="donor-message-tablist" role="tablist" aria-label="Message bank"><button role="tab" class="donor-msgs" id="donorMessagesTab" data-tab="messages" aria-selected="false" aria-label="Messages">Messages</button></span><button class="donor-bulk" id="donorBulk">Bulk message</button><button class="donor-bulk" id="donorNumbers" type="button">Add numbers</button><button class="donor-add" id="donorAdd">+ Add</button></header><div class="donor-toolbar"><div class="donor-tabs" role="tablist" tabindex="-1" aria-label="Donor filters"><button role="tab" data-tab="all" aria-selected="true">All</button><button role="tab" data-tab="important" aria-selected="false">★ Important</button><button role="tab" data-tab="top" aria-selected="false">Top donors</button><button role="tab" data-tab="giki" aria-selected="false">Giki</button><button role="tab" data-tab="fast" aria-selected="false">Fast</button><button role="tab" data-tab="lse" aria-selected="false">LSE</button><button role="tab" data-tab="lums" aria-selected="false">LUMS</button><button role="tab" data-tab="sorted" aria-selected="false">Sorted</button><button role="tab" data-tab="donated" aria-selected="false">Donated</button><button role="tab" data-tab="not_contacted" aria-selected="false">Not contacted</button><button role="tab" data-tab="today" aria-selected="false">To DM today</button><button role="tab" data-tab="volunteers" aria-selected="false">Volunteers</button></div><input class="donor-search" id="donorSearch" name="donor_search" type="search" autocomplete="off" placeholder="Search donors…" aria-label="Search donor names or private numbers"></div><div id="donorHideRow" class="hide-row" hidden><button type="button" id="donorHideSent" class="hide-chip"></button><button type="button" id="donorDeselectAll" class="hide-chip deselect-chip">Deselect all</button></div><div id="donorNotice" class="donor-notice" role="status" aria-live="polite"></div><div class="donor-table" id="donorTable" role="region" aria-label="Donor list" tabindex="0"><div class="donor-columns" aria-hidden="false"><span>★</span><span>Name</span><span>DM</span><span>Status</span><span>PKR</span><span><button type="button" class="donor-expand-btn" id="donorExpand" aria-label="Expand to full screen" title="Expand to full screen">⤢</button></span></div><div id="donorRows"></div></div><section id="donorMessages" class="donor-messages" aria-label="DM wording bank" hidden></section><section id="donorVolunteers" class="donor-volunteers" aria-label="Volunteers" hidden></section><div class="donor-progress" id="donorProgress" hidden><button type="button" class="dp-hide" id="donorProgressHide" aria-label="Hide sending details" title="Hide">Hide ⌄</button><span></span><div class="dp-facts" id="donorProgressFacts" aria-label="Batch plan"></div><button id="donorContinue" hidden>Restart</button><button id="donorEditBatch" title="Edit future sends without pausing the running batch">Edit settings</button><button id="donorStop">Pause</button></div><button type="button" class="dp-show" id="donorProgressShow" hidden aria-label="Show sending details" title="Show sending details">⌃ DM sending status</button><details id="donorBatchList" class="batch-list" hidden><summary id="donorBatchSummary"></summary><div class="batch-cols"><section><h3>Sent</h3><ol id="batchSent"></ol></section><section><h3>Next</h3><ol id="batchNext"></ol></section></div><p id="batchOther"></p></details><footer class="donor-bottom"><button type="button" class="donor-back-bottom back-action" id="donorMainBottom" aria-label="Back to main screen">← Back</button><button type="button" class="donor-gap" id="donorPace" data-gap="4 min">Timer 4 min</button><input id="donorGap" type="hidden" value="240"><button type="button" class="donor-mini" id="donorTest" title="Send one clearly marked test DM to your own WhatsApp">Test DM</button><button type="button" class="donor-mini" id="donorToggle" title="Stop all DMs. Press again to resume everything.">Stop DMs</button><label class="donor-poster-toggle donor-auto-toggle" for="donorAuto" title="Auto: DM every Top donor not yet contacted, 10 per batch, 5 min apart, 15 min rest. Turn off to pause."><input type="checkbox" id="donorAuto"> Auto</label><label class="donor-poster-toggle" for="donorRowPoster" title="Attach the poster to the single-tap DM button beside each donor"><input type="checkbox" id="donorRowPoster" checked> Poster on DM</label><span class="donor-message-info">Saved DM · Important first</span><button class="send-important" id="donorSendImportant">DM ★ Important</button><button class="send-donors" id="donorSendAll">DM all</button></footer></div>`;
  document.body.append(page);
  /* The Hide / Deselect chips live in the top bar, so showing them never pushes the donor list down. */
  page
    .querySelector('.donor-head')
    .insertBefore(
      page.querySelector('#donorHideRow'),
      page.querySelector('.donor-message-tablist'),
    );

  /* Batch DM count, shown on its own at the right side of the donor list. */
  const dmBadge = make('div', 'donor-dm-badge');
  dmBadge.id = 'donorDmBadge';
  dmBadge.hidden = true;
  dmBadge.setAttribute('role', 'status');
  page.querySelector('.donor-shell').append(dmBadge);
  /* Follow-up: ON by default once a follow-up message is saved (the owner can switch it off; the choice is remembered). */
  let followUpOn = false;
  try {
    const stored = localStorage.getItem('givelife-follow-up');
    if (stored !== null) {
      followUpOn = stored === '1';
      setTimeout(() => saveFollowTick(), 0); // tell the server once per page open
    } else
      api('/donor-messages')
        .then((d) => {
          if (stored === null && d && String(d.follow_up || '').trim()) setFollowUp(true, false);
        })
        .catch(() => {});
  } catch (e) {}
  /* PDF and video that follow each DM (poster + caption first): the case's files saved in the Poster dialog. Each can be
     ticked on its own, so both, one, or none go. */
  const dmExtra = { pdf: false, video: false };
  try {
    dmExtra.pdf = localStorage.getItem('givelife-dm-pdf') === '1';
    dmExtra.video = localStorage.getItem('givelife-dm-video') === '1';
  } catch (e) {}
  const EXTRA_NAME = { pdf: 'PDF', video: 'Video' };
  /* The Msgs tab's PDF / Video ticks: under the message on a phone; in the heading row on a computer (a short
     screen has no spare height under the message). The current render sets placeBankExtras. */
  const bankExtrasWide = matchMedia('(min-width: 900px)');
  let placeBankExtras = () => {};
  bankExtrasWide.addEventListener('change', () => placeBankExtras());
  function paintDmExtras() {
    for (const [kind, ids] of [
      ['pdf', ['donorPdf', 'batchPdf', 'msgPdf']],
      ['video', ['donorVideo', 'batchVideo', 'msgVideo']],
    ])
      for (const id of ids) if (el(id)) el(id).checked = dmExtra[kind];
    dispatchEvent(
      new CustomEvent('dm-extras-changed', { detail: { pdf: dmExtra.pdf, video: dmExtra.video } }),
    );
  }
  /* The reader (message view) has the same two ticks for the open DM; it asks here so they are checked, remembered
     and applied to a running Auto in one place. */
  addEventListener('dm-extra-request', (e) => setDmExtra(e.detail.kind, !!e.detail.on));
  /* A ticked file must exist: if it does not (a new case starts with none), say so and untick it. */
  async function setDmExtra(kind, on, remember = true) {
    if (on) {
      try {
        const have = await api('/group-extras');
        if (!have[kind] || !have[kind].has) {
          dmExtra[kind] = false;
          paintDmExtras();
          notice(
            'No ' +
              EXTRA_NAME[kind] +
              ' is saved yet. Add it in Poster → Sent after the poster in groups.',
            true,
          );
          return;
        }
      } catch (e) {
        dmExtra[kind] = false;
        paintDmExtras();
        notice(e.message, true);
        return;
      }
    }
    dmExtra[kind] = !!on;
    paintDmExtras();
    if (remember)
      try {
        localStorage.setItem('givelife-dm-' + kind, on ? '1' : '0');
      } catch (e) {}
    if (remember) saveDmExtra(kind, dmExtra[kind]);
    if (remember && autoOn) autoOptions({ [kind]: dmExtra[kind] });
  }
  /* The tick is also saved on the server, so every DM start (the Auto cards in Report, the chat's "send dms", the Test
     button) sends the same files as this screen says. Before, only this browser knew it. */
  function saveDmExtra(kind, on) {
    api('/group-extras', { action: 'setup', profile: 'dm', field: kind, value: !!on }).catch(
      () => {},
    );
  }
  /* Opening Donors: untick what is no longer saved (for example after a new case). The server's saved ticks win; the
     very first time, a tick this browser already had is sent up to the server so nothing the owner chose is lost. */
  async function syncDmExtras() {
    try {
      const have = await api('/group-extras'),
        server = (have.setup && have.setup.dm) || {};
      let moved = false;
      try {
        moved = localStorage.getItem('givelife-dm-extras-saved') === '1';
      } catch (e) {}
      for (const kind of ['pdf', 'video']) {
        const saved = !!(have[kind] && have[kind].has);
        if (!saved) dmExtra[kind] = false;
        else if (!moved && dmExtra[kind] && !server[kind]) saveDmExtra(kind, true);
        else if (moved || server[kind]) dmExtra[kind] = !!server[kind];
      }
      try {
        localStorage.setItem('givelife-dm-extras-saved', '1');
        for (const kind of ['pdf', 'video'])
          localStorage.setItem('givelife-dm-' + kind, dmExtra[kind] ? '1' : '0');
      } catch (e) {}
    } catch (e) {}
    paintDmExtras();
  }
  function setFollowUp(on, remember = true) {
    followUpOn = !!on;
    if (el('donorFollowUp')) el('donorFollowUp').checked = followUpOn;
    if (el('batchFollowUp')) el('batchFollowUp').checked = followUpOn;
    if (el('msgFollowUp')) el('msgFollowUp').checked = followUpOn;
    paintDmExtras(); // the Order line on the Msgs tab lists the follow-up
    if (remember)
      try {
        localStorage.setItem('givelife-follow-up', followUpOn ? '1' : '0');
      } catch (e) {}
    if (remember && autoOn) autoOptions({ follow_up: followUpOn });
    saveFollowTick();
  }
  /* The server keeps this tick too, so the Report's DM Top / DM Important Auto send the follow-up when it is on. */
  let tickSent = null;
  function saveFollowTick() {
    if (tickSent === followUpOn) return;
    tickSent = followUpOn;
    api('/donor-messages', { action: 'follow_tick', on: followUpOn }).catch(
      () => (tickSent = null),
    );
  }
  /* Donors Auto switch (server runs it; this only mirrors state and sends live option changes). */
  let autoOn = false;
  function autoOptions(options) {
    api('/donor-delivery', { auto_options: options }).catch((e) => notice(e.message, true));
  }
  /* ---- fullscreen expand ---- */
  {
    const btn = page.querySelector('#donorExpand');
    function updateExpandBtn(expanded) {
      btn.textContent = expanded ? '⤡' : '⤢';
      btn.setAttribute('aria-label', expanded ? 'Exit full screen' : 'Expand to full screen');
      btn.setAttribute('title', expanded ? 'Exit full screen' : 'Expand to full screen');
      page.classList.toggle('donor-expanded', expanded);
    }
    function tryNativeFS(enter) {
      try {
        // The Donors page is its own top layer, so it is the element that goes full screen.
        if (enter && !window.NativeFS?.isOn()) window.NativeFS?.toggle();
        else if (!enter && window.NativeFS?.isOn()) window.NativeFS.toggle();
      } catch (e) {}
    }
    /* The button floats over the list's top-right corner, so it shows on phones too (the header row is hidden there). */
    {
      const table = page.querySelector('#donorTable'),
        wrap = document.createElement('div');
      wrap.className = 'donor-table-wrap';
      table.parentNode.insertBefore(wrap, table);
      wrap.append(table, btn);
      /* On phones the full-screen icon sits in the header beside the title, not floating over the list. */
      const headMq = matchMedia('(max-width:700px)');
      const placeExpand = () => {
        const title = page.querySelector('.donor-title');
        if (headMq.matches && title) title.append(btn);
        else wrap.append(btn);
      };
      placeExpand();
      headMq.addEventListener('change', placeExpand);
      /* One group (one spot above the list): follow-up, then PDF, then Video, side by side. */
      const opt = make('div', 'donor-fu-opt');
      opt.id = 'donorFollowUpOpt';
      const item = (id, name, text, title, on, onchange) => {
        const lab = make('label', 'donor-fu-item'),
          b = make('input');
        b.type = 'checkbox';
        b.id = id;
        b.name = name;
        b.checked = on;
        b.onchange = () => onchange(b.checked);
        if (title) lab.title = title;
        lab.append(b, make('span', '', text));
        return lab;
      };
      opt.append(
        item('donorFollowUp', 'send_follow_up', 'Send with follow-up', '', followUpOn, setFollowUp),
        ...['pdf', 'video'].map((kind) =>
          item(
            kind === 'pdf' ? 'donorPdf' : 'donorVideo',
            'send_' + kind,
            EXTRA_NAME[kind],
            'Also send the case ' + EXTRA_NAME[kind] + ' after each DM (poster and caption first)',
            dmExtra[kind],
            (on) => setDmExtra(kind, on),
          ),
        ),
      );
      wrap.prepend(opt);
    }
    /* Real browser full screen (browser bar hidden); where a phone browser can't, the list still fills the page. */
    btn.onclick = () => {
      const entering = !page.classList.contains('donor-expanded');
      updateExpandBtn(entering);
      tryNativeFS(entering);
    };
    document.addEventListener('fullscreenchange', () => {
      if (!document.fullscreenElement && page.classList.contains('donor-expanded'))
        updateExpandBtn(false);
    });
  }

  let msgSub = 'dm'; /* Messages sub-tab: 'dm' versions or 'follow' up */
  const resumeStatus = make('div', 'donor-resume-status');
  resumeStatus.id = 'donorResumeStatus';
  resumeStatus.hidden = true;
  resumeStatus.innerHTML =
    '<span role="status" aria-live="polite"></span><div class="donor-resume-actions"><button type="button" class="primary" id="donorResumeNowInline">Resume now</button><button type="button" id="donorResumeAtInline">At a time…</button><button type="button" id="donorResumeCancel">Stop scheduled resume</button></div>';
  page
    .querySelector('.donor-shell')
    .insertBefore(resumeStatus, page.querySelector('.donor-bottom'));
  const resumeDialog = make('dialog', 'donor-form-dialog donor-resume-dialog');
  resumeDialog.id = 'donorResumeDialog';
  resumeDialog.setAttribute('aria-labelledby', 'donorResumeTitle');
  resumeDialog.innerHTML = `<h2 id="donorResumeTitle">Resume donor DMs</h2><p>Continue your saved automatic setup: same audience, gaps, batches, pauses and poster. People already handled are skipped.</p><div class="donor-resume-choices"><button type="button" class="primary" id="donorResumeNow">Resume now</button><button type="button" id="donorResumeSchedule">Resume at a time</button></div><form id="donorResumeClock" hidden><label for="donorResumeDate">Date (Pakistan)</label><input type="date" id="donorResumeDate" required><label for="donorResumeTime">Time (PKT)</label><input type="time" id="donorResumeTime" required step="60"><p>Pakistan time (UTC+5). The saved setup runs on the server when it is available; you can close the app.</p><div class="donor-form-actions"><button type="submit" class="primary" id="donorResumeSave">Schedule resume</button></div></form><p id="donorResumeNote" role="status" aria-live="polite"></p><div class="donor-form-actions"><button type="button" id="donorResumeClose">Cancel</button></div>`;
  document.body.append(resumeDialog);
  const volTiming = make('dialog', 'donor-form-dialog volunteer-timing-dialog');
  volTiming.id = 'volTimingDialog';
  volTiming.setAttribute('aria-labelledby', 'volTimingTitle');
  volTiming.innerHTML = `<h2 id="volTimingTitle">DM all volunteers</h2><p id="volTimingAudience"></p><form id="volTimingForm"><label for="volStartDelay">Start sending</label><select id="volStartDelay" name="delay_seconds"><option value="0">Send now</option><option value="300">In 5 minutes</option><option value="600">In 10 minutes</option><option value="900">In 15 minutes</option><option value="1800">In 30 minutes</option><option value="3600">In 1 hour</option><option value="7200">In 2 hours</option></select><p id="volTimingPlan" role="status"></p><p>Your message and poster choice will be queued on the server. You can close the app. Sending starts when the server is available.</p><p id="volTimingNote" role="status" aria-live="polite"></p><div class="donor-form-actions"><button type="button" id="volTimingCancel">Cancel</button><button type="submit" class="primary" id="volTimingStart">Send now</button></div></form>`;
  document.body.append(volTiming);
  let volSendPlan = null,
    volTimingPending = false;
  function volunteerDelaySeconds(raw) {
    if (!/^(0|300|600|900|1800|3600|7200)$/.test(String(raw)))
      throw Error('Choose when to start sending.');
    return Number(raw);
  }
  function paintVolunteerTiming() {
    const delay = volunteerDelaySeconds(el('volStartDelay').value);
    el('volTimingStart').textContent = delay ? 'Schedule DMs' : 'Send now';
    const pace = vols.pace;
    el('volTimingPlan').textContent =
      (delay ? 'First DM in ' + delay / 60 + ' minutes. ' : 'First DM now. ') +
      (GIKI && pace
        ? 'One person every ' +
          pace.gap_minutes +
          ' minutes, ' +
          pace.batch_size +
          ' per batch, with ' +
          pace.rest_minutes +
          ' minutes rest between batches.'
        : 'Then one DM every 3 minutes.');
  }
  function openVolunteerTiming(text, poster) {
    if (volTimingPending) return;
    if (!text.trim()) {
      notice('Write the message for volunteers first.', true);
      el('volMessage')?.focus();
      return;
    }
    volSendPlan = { text, poster, request_id: 'v' + requestId() };
    el('volTimingTitle').textContent = GIKI ? 'DM all Giki' : 'DM all volunteers';
    el('volStartDelay').value = '0';
    el('volTimingNote').textContent = '';
    el('volTimingAudience').textContent = GIKI
      ? 'The case goes first (poster and your Group msgs message), then your share message. ' +
        (vols.waiting ?? vols.items.length) +
        ((vols.waiting ?? vols.items.length) === 1 ? ' person is waiting' : ' people are waiting') +
        (vols.items.length > (vols.waiting ?? vols.items.length)
          ? ' (' + (vols.items.length - vols.waiting) + ' already messaged for this case).'
          : '.')
      : 'Send to the volunteers still waiting in your list (' + vols.items.length + ' total).';
    paintVolunteerTiming();
    if (!volTiming.open) volTiming.showModal();
    el('volStartDelay').focus();
  }
  el('volStartDelay').onchange = paintVolunteerTiming;
  el('volTimingCancel').onclick = () => volTiming.close();
  el('volTimingForm').onsubmit = async (e) => {
    e.preventDefault();
    if (volTimingPending || !volSendPlan) return;
    volTimingPending = true;
    el('volTimingStart').disabled = true;
    el('volStartDelay').disabled = true;
    el('volTimingNote').textContent = 'Saving your send…';
    try {
      const plan = volSendPlan,
        delay = volunteerDelaySeconds(el('volStartDelay').value);
      await api(VOL, { action: 'message', text: plan.text });
      await api(VOL, {
        action: 'send_all',
        request_id: plan.request_id,
        poster: plan.poster,
        gap_seconds: 180,
        delay_seconds: delay,
      });
      volTiming.close();
      await loadVolunteers();
      if (onVolScreen()) showVolunteers(true);
    } catch (error) {
      el('volTimingNote').textContent = error.message;
    } finally {
      volTimingPending = false;
      el('volTimingStart').disabled = false;
      el('volStartDelay').disabled = false;
    }
  };
  let resumePending = false;
  function openResumeChoice() {
    el('donorResumeClock').hidden = true;
    el('donorResumeNote').textContent = '';
    if (!resumeDialog.open) resumeDialog.showModal();
    el('donorResumeNow').focus({ preventScroll: true });
  }
  function paintDMControl(st) {
    const pending = st.resume?.state === 'Pending';
    el('donorToggle').dataset.paused = String(!!st.paused);
    el('donorToggle').textContent = pending
      ? 'Change resume'
      : st.paused
        ? 'Resume DMs'
        : 'Stop DMs';
    const attention = ['Failed', 'Uncertain'].includes(st.resume?.state),
      paused = !!st.paused;
    resumeStatus.hidden = !pending && !attention && !paused;
    /* The status owns a full-width footer row; it never shares a button cell. */
    const bottomRow = page.querySelector('.donor-bottom');
    if (bottomRow && resumeStatus.parentElement !== bottomRow) bottomRow.prepend(resumeStatus);
    /* Folded: the panel shows as a small pill until tapped open again (remembered). */
    let folded = false;
    try {
      folded = localStorage.getItem('givelife-resume-folded') === '1';
    } catch (e) {}
    resumeStatus.classList.toggle('rs-folded', folded && !attention);
    if (!resumeStatus.querySelector('.rs-fold')) {
      const fold = make('button', 'rs-fold', 'Hide ⌄');
      fold.type = 'button';
      fold.setAttribute('aria-label', 'Hide the resume panel');
      const pill = make('button', 'rs-pill', '⏸ DMs paused · Show');
      pill.type = 'button';
      pill.setAttribute('aria-label', 'Show the resume panel');
      const set = (v) => {
        try {
          localStorage.setItem('givelife-resume-folded', v ? '1' : '0');
        } catch (e) {}
        resumeStatus.classList.toggle('rs-folded', v);
      };
      fold.onclick = () => set(true);
      pill.onclick = () => set(false);
      resumeStatus.append(fold, pill);
    }
    resumeStatus.dataset.state = pending ? 'scheduled' : attention ? 'attention' : 'paused';
    /* This bar takes the progress bar's place on a phone, so it carries the counts too. */
    const done = (st.previous_sent || 0) + (st.sent || 0),
      whole = st.original_total || st.total || 0,
      counts = whole ? ` · ${done} of ${whole} sent · ${Math.max(0, whole - done)} left` : '';
    resumeStatus.querySelector('span').textContent = pending
      ? 'DMs paused · Resume at ' + st.resume.label + counts
      : attention
        ? 'Resume needs attention: ' + (st.resume?.error || '')
        : 'DMs paused' + counts;
    el('donorResumeNowInline').hidden = attention || !(pending || paused);
    el('donorResumeAtInline').hidden = attention || !(pending || paused);
    el('donorResumeAtInline').textContent = pending ? 'Change time' : 'At a time…';
    el('donorResumeCancel').hidden = !pending;
  }
  function resumeClockValue(date, time) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time))
      throw Error('Choose both a date and a clock time.');
    const stamp = Date.parse(date + 'T' + time + ':00+05:00');
    if (!Number.isFinite(stamp) || stamp <= Date.now())
      throw Error('Choose a future time in Pakistan time (PKT).');
    return date + 'T' + time;
  }
  async function submitResume(when) {
    if (resumePending) return;
    resumePending = true;
    for (const id of ['donorResumeNow', 'donorResumeSchedule', 'donorResumeSave'])
      el(id).disabled = true;
    el('donorResumeNote').textContent = when
      ? 'Saving your resume time…'
      : 'Resuming your saved setup…';
    try {
      await api(
        '/donor-delivery',
        when
          ? { resume_at: when, request_id: requestId() }
          : { resume: true, request_id: requestId() },
      );
      resumeDialog.close();
      await syncToggle();
      await poll();
    } catch (e) {
      el('donorResumeNote').textContent = e.message;
      if (!resumeDialog.open) notice(e.message, true);
    } finally {
      resumePending = false;
      for (const id of ['donorResumeNow', 'donorResumeSchedule', 'donorResumeSave'])
        el(id).disabled = false;
    }
  }
  el('donorResumeNow').onclick = () => submitResume();
  el('donorResumeClose').onclick = () => resumeDialog.close();
  el('donorResumeSchedule').onclick = () => {
    const next = new Date(Date.now() + 5 * 60000 + 5 * 3600000).toISOString();
    el('donorResumeDate').value = next.slice(0, 10);
    el('donorResumeDate').min = new Date(Date.now() + 5 * 3600000).toISOString().slice(0, 10);
    el('donorResumeTime').value = next.slice(11, 16);
    el('donorResumeClock').hidden = false;
    el('donorResumeDate').focus();
  };
  el('donorResumeClock').onsubmit = (e) => {
    e.preventDefault();
    try {
      submitResume(resumeClockValue(el('donorResumeDate').value, el('donorResumeTime').value));
    } catch (error) {
      el('donorResumeNote').textContent = error.message;
      el('donorResumeTime').focus();
    }
  };
  /* Resume restarts real DMs: the first tap asks on the button itself, the second (within 4 s) resumes */
  el('donorResumeNowInline').onclick = () => {
    const b = el('donorResumeNowInline');
    if (b.dataset.sure !== '1') {
      b.dataset.sure = '1';
      b.textContent = 'Tap again to resume';
      clearTimeout(b._sure);
      b._sure = setTimeout(() => {
        delete b.dataset.sure;
        b.textContent = 'Resume now';
      }, 4000);
      return;
    }
    clearTimeout(b._sure);
    delete b.dataset.sure;
    b.textContent = 'Resume now';
    submitResume();
  };
  el('donorResumeAtInline').onclick = () => {
    openResumeChoice();
    el('donorResumeSchedule').click();
  };
  el('donorResumeCancel').onclick = async () => {
    el('donorResumeCancel').disabled = true;
    try {
      await api('/donor-delivery', { stop: true });
      await syncToggle();
      await poll();
    } catch (e) {
      notice(e.message, true);
    } finally {
      el('donorResumeCancel').disabled = false;
    }
  };
  const add = make('dialog', 'donor-form-dialog');
  add.id = 'donorAddDialog';
  add.setAttribute('aria-label', 'Add donor');
  add.innerHTML = `<h2>Add donor</h2><form id="donorAddForm"><label for="donorNewName">Name or saved label</label><input id="donorNewName" name="donor_name" aria-describedby="donorAddNote" maxlength="120" placeholder="Ali Donor or D25" autocomplete="off"><label for="donorNewPhone">Phone number (optional)</label><input id="donorNewPhone" name="donor_phone" aria-describedby="donorAddNote" type="tel" inputmode="tel" autocomplete="off" placeholder="Optional. Country code, or Pakistani 03 number"><p id="donorAddNote" role="status"></p><div class="donor-form-actions"><button type="button" id="donorAddCancel">Cancel</button><button type="submit" class="primary" id="donorAddSave">Add donor</button></div></form><details><summary>Import verified contacts</summary><button type="button" id="donorImport">Choose contacts file</button><input type="file" id="donorImportFile" accept="application/json,.json" hidden></details>`;
  document.body.append(add);
  /* Drag to reorder, one helper for every order list (Apple's reorder control): hold ≡ and move, the others make
     room, and the new order is saved when you let go. A light buzz on a phone. Keyboard: focus ≡, then ↑ / ↓. */
  function sortable(list, items, onDrop, axis = 'y') {
    /* axis 'x': a row of tiles (the posters), left and right; 'y': a list, up and down */
    const X = axis === 'x';
    const at0 = (r) => (X ? r.left : r.top);
    const at1 = (r) => (X ? r.right : r.bottom);
    const len = (r) => (X ? r.width : r.height);
    const pos = (e) => (X ? e.clientX : e.clientY);
    const move = (px) => (X ? `translateX(${px}px)` : `translateY(${px}px)`);
    let drag = null;
    const shown = () => items().filter((x) => !x.hidden);
    const settle = (save) => {
      const d = drag;
      if (!d) return;
      drag = null;
      cancelAnimationFrame(d.raf);
      for (const x of d.all) {
        x.style.transform = '';
        x.style.transition = '';
      }
      d.item.classList.remove('gl-dragging');
      list.classList.remove('gl-sorting');
      if (!save || d.at === d.from) return;
      const now = d.all.slice();
      now.splice(d.from, 1);
      now.splice(d.at, 0, d.item);
      onDrop(now, d.item);
    };
    /* A long list scrolls inside its own box: the nearest ancestor that scrolls up and down. */
    const scrollerOf = () => {
      if (X) return null;
      for (let n = list.parentElement; n; n = n.parentElement) {
        const o = getComputedStyle(n).overflowY;
        if ((o === 'auto' || o === 'scroll') && n.scrollHeight > n.clientHeight + 1) return n;
      }
      return null;
    };
    /* Rows are drawn a few at a time as a long list is scrolled: the ones that appear below mid-drag join the drag. */
    const grow = (d, sc) => {
      const now = shown();
      if (now.length <= d.all.length || !d.all.every((x, i) => now[i] === x)) return;
      for (let i = d.all.length; i < now.length; i++) {
        const r = now[i].getBoundingClientRect();
        d.all.push(now[i]);
        d.rects.push({
          left: r.left,
          right: r.right,
          top: r.top + sc,
          bottom: r.bottom + sc,
          width: r.width,
          height: r.height,
        });
      }
    };
    /* Where the finger is now: the picked row follows it, the others make room. `sc` = how far the list has scrolled
       since the pick-up (the rows were measured then). */
    const update = () => {
      const d = drag;
      if (!d) return;
      const sc = d.box ? d.box.scrollTop - d.sc0 : 0;
      grow(d, sc);
      const r0 = d.rects[d.from];
      const last = d.rects[d.rects.length - 1];
      const dy = Math.max(at0(d.rects[0]) - at0(r0), Math.min(at1(last) - at1(r0), d.p - d.y + sc));
      d.item.style.transform = move(dy);
      const mid = at0(r0) + len(r0) / 2 + dy;
      let at = d.from;
      d.rects.forEach((r, i) => {
        const m = at0(r) + len(r) / 2;
        if (i < d.from && mid <= m && at === d.from) at = i;
        if (i > d.from && mid >= m) at = i;
      });
      if (at !== d.at) navigator.vibrate?.(4);
      d.at = at;
      d.all.forEach((x, i) => {
        if (x === d.item) return;
        const up = d.from < at && i > d.from && i <= at;
        const down = d.from > at && i < d.from && i >= at;
        // Reduce Motion: the rows change place at once, without travel (Astryx reordering DR8)
        x.style.transition = matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'none'
          : 'transform 0.2s ease';
        x.style.transform = up ? move(-d.room) : down ? move(d.room) : '';
      });
    };
    /* Near the top or bottom edge of the box the list scrolls by itself, faster the closer the finger is to the edge. */
    const tick = () => {
      const d = drag;
      if (!d) return;
      if (d.box) {
        const b = d.box.getBoundingClientRect();
        const edge = Math.min(80, b.height / 4);
        const up = b.top + edge - d.p;
        const down = d.p - (b.bottom - edge);
        const v = up > 0 ? -Math.min(1, up / edge) : down > 0 ? Math.min(1, down / edge) : 0;
        if (v && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
          const was = d.box.scrollTop;
          d.box.scrollTop = was + v * 16;
          if (d.box.scrollTop !== was) update();
        }
      }
      d.raf = requestAnimationFrame(tick);
    };
    list.addEventListener('pointerdown', (e) => {
      const grip = e.target.closest?.('.gl-grip');
      if (!grip || drag || e.button > 0 || grip.disabled || !list.contains(grip)) return;
      const all = shown();
      const item = all.find((x) => x.contains(grip));
      if (!item || all.length < 2) return;
      e.preventDefault();
      const rects = all.map((x) => x.getBoundingClientRect());
      const from = all.indexOf(item);
      const box = scrollerOf();
      drag = {
        item,
        all,
        rects,
        from,
        at: from,
        y: pos(e),
        p: pos(e),
        id: e.pointerId,
        box,
        sc0: box ? box.scrollTop : 0,
        room: len(rects[from]) + Math.max(0, at0(rects[1]) - at1(rects[0])),
      };
      grip.setPointerCapture?.(e.pointerId);
      item.classList.add('gl-dragging');
      list.classList.add('gl-sorting');
      navigator.vibrate?.(8);
      drag.raf = requestAnimationFrame(tick);
    });
    list.addEventListener('pointermove', (e) => {
      const d = drag;
      if (!d || e.pointerId !== d.id) return;
      e.preventDefault();
      d.p = pos(e);
      update();
    });
    list.addEventListener('pointerup', (e) => drag && e.pointerId === drag.id && settle(true));
    list.addEventListener('pointercancel', () => settle(false));
    list.addEventListener('keydown', (e) => {
      const grip = e.target.closest?.('.gl-grip');
      const back = X ? 'ArrowLeft' : 'ArrowUp';
      const fwd = X ? 'ArrowRight' : 'ArrowDown';
      if (!grip || (e.key !== back && e.key !== fwd)) return;
      const all = shown();
      const item = all.find((x) => x.contains(grip));
      const from = all.indexOf(item);
      const at = from + (e.key === back ? -1 : 1);
      e.preventDefault();
      if (from < 0 || at < 0 || at >= all.length) return;
      all.splice(from, 1);
      all.splice(at, 0, item);
      Promise.resolve(onDrop(all, item)).finally(() => grip.focus());
    });
  }
  window.GLDrag = sortable;
  window.GLChoose = (title, choices) => chooseAction(title, choices);
  /* Paste puts in what was copied, in one tap. Only a copy that is clearly no case message (a few words, or no amount
     and no phone number in it) is asked about: one wrong copy never becomes the message that is sent. `few`: a short
     message without numbers is normal (volunteers). */
  window.GLPasteOk = async (text, few = false) => {
    const t = String(text || '').trim();
    const number =
      /[\d۰-۹][\d۰-۹,٬.\s]{2,}[\d۰-۹]|[\d۰-۹]\s*(?:k|lakh|lac|hazar|hazaar|thousand)\b/i;
    if (few ? t.split(/\s+/).length > 2 : t.length >= 80 && number.test(t)) return true;
    const said = t.replace(/\s+/g, ' ');
    const short = said.length > 60 ? said.slice(0, 58).trim() + '…' : said;
    const pick = await chooseAction(`You copied “${short}”. This is not a case message.`, [
      ['Use it anyway', 'use'],
    ]);
    return pick === 'use';
  };
  /* Apple's action sheet: the choices for one thing (Remove in red), then Cancel; from the bottom on a phone. */
  const actionSheet = make('dialog', 'ios-actions');
  actionSheet.id = 'iosActions';
  actionSheet.setAttribute('aria-label', 'Choose');
  document.body.append(actionSheet);
  function chooseAction(title, choices) {
    return new Promise((resolve) => {
      let picked = null;
      const group = make('div', 'ios-actions-group');
      if (title) group.append(make('p', 'ios-actions-title', title));
      for (const [label, value, red] of choices) {
        const b = make('button', red ? 'ios-red' : '', label);
        b.type = 'button';
        b.onclick = () => {
          picked = value;
          actionSheet.close();
        };
        group.append(b);
      }
      const cancel = make('button', 'ios-actions-cancel', 'Cancel');
      cancel.type = 'button';
      cancel.onclick = () => actionSheet.close();
      actionSheet.replaceChildren(group, cancel);
      actionSheet.onclick = (e) => e.target === actionSheet && actionSheet.close(); // a tap outside cancels
      actionSheet.onclose = () => resolve(picked);
      actionSheet.showModal();
    });
  }
  const poster = make('dialog', 'poster-dialog');
  poster.id = 'posterDialog';
  poster.setAttribute('aria-label', 'Poster and files');
  poster.dataset.state = 'loading';
  poster.innerHTML = `<h2>Poster and files</h2><p class="poster-sub">Sent in this order, in groups and DMs.</p><p class="ios-head" id="posterHeadMsg">Message</p><section class="ios-group poster-first" aria-labelledby="posterHeadMsg"><div class="poster-first-row"><span class="poster-num">1</span><button type="button" class="poster-frame" id="posterFrame" data-state="loading" aria-label="See the poster bigger"><img id="posterCurrent" alt="Current poster" hidden><video id="posterCurrentVideo" controls playsinline preload="metadata" aria-label="Saved campaign video" hidden></video></button><div class="poster-first-text"><b id="posterLeadTitle">Photo + message text</b><span id="posterLead" class="poster-lead" hidden></span><label class="poster-choose" for="posterFile">Change photo</label></div></div><div class="poster-text-row"><span>Text goes with</span></div></section><input type="file" id="posterFile" accept="image/*,video/mp4" hidden><p id="posterNote" role="status" aria-live="polite"></p><div id="posterProgress" class="poster-save-progress" hidden><div id="posterProgressTrack" class="poster-save-track" role="progressbar" aria-label="Poster upload progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span id="posterProgressFill"></span></div><span id="posterProgressText" role="status" aria-live="polite"></span></div><div class="donor-form-actions"><button id="posterClose" type="button">Done</button><button id="posterSave" type="button" class="primary" disabled hidden>Save photo</button></div>`;
  document.body.append(poster);
  // a picture that cannot be shown never shows a broken picture: the frame offers to add one instead
  el('posterCurrent').onerror = () => {
    el('posterCurrent').hidden = true;
    el('posterFrame').dataset.state = 'empty';
  };
  /* After the message, one by one in the owner's order: the extra photo, the video (unless it carries the text) and the
     PDF. Each can be switched off without being removed; drag ≡ to change the order. They belong to the case. */
  const extrasHead = make('p', 'ios-head', 'Then, in this order');
  extrasHead.id = 'posterHeadFiles';
  const extrasBox = make('section', 'ios-group poster-extras');
  extrasBox.id = 'posterExtras';
  extrasBox.setAttribute('aria-labelledby', 'posterHeadFiles');
  const extrasFoot = make(
    'p',
    'ios-foot',
    'Tap a file to replace or remove it. Hold ≡ and drag to change the order.',
  );
  /* clear line icons (the app's style); a word stays only where an icon alone could be misread */
  const ICON = {
    photo:
      '<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="8.5" cy="9.5" r="1.8"/><path d="m21 16-5-5-8 9"/>',
    video:
      '<rect x="2.5" y="6" width="13" height="12" rx="2.5"/><path d="m15.5 10.5 6-3.5v10l-6-3.5"/>',
    pdf: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
    trash:
      '<path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
    grip: '<path d="M4 8h16M4 12h16M4 16h16"/>',
  };
  const icon = (name) => {
    const span = make('span', 'poster-ico');
    span.setAttribute('aria-hidden', 'true');
    span.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICON[name]}</svg>`;
    return span;
  };
  const KIND_ICON = { poster: 'photo', video: 'video', pdf: 'pdf' };
  /* 1: the message text goes with the photo or with the video: Apple's segmented control (one choice, per case) */
  const textOn = make('div', 'poster-text-on');
  textOn.setAttribute('role', 'group');
  textOn.setAttribute('aria-label', 'The message text goes with');
  for (const [v, label] of [
    ['poster', 'Photo'],
    ['video', 'Video'],
  ]) {
    const b = make('button', '', label);
    b.type = 'button';
    b.dataset.v = v;
    b.id = 'posterTextOn-' + v;
    b.setAttribute('aria-pressed', 'false');
    b.onclick = () =>
      b.getAttribute('aria-pressed') !== 'true' &&
      extrasCall(
        { action: 'text_on', value: v },
        'Saved: the message text goes with the ' + label.toLowerCase() + '.',
      );
    textOn.append(b);
  }
  poster.querySelector('.poster-text-row').append(textOn);
  const leadRemove = make('button', 'poster-lead-rm');
  leadRemove.type = 'button';
  leadRemove.id = 'posterLeadRemove';
  leadRemove.title = 'Remove';
  leadRemove.hidden = true;
  leadRemove.setAttribute('aria-label', 'Remove the video');
  leadRemove.append(icon('trash'));
  leadRemove.onclick = () =>
    extrasCall({ action: 'remove', kind: 'video' }, 'Video removed. The photo goes with the text.');
  poster.querySelector('.poster-first-row').append(leadRemove);
  const LABELS = { pdf: 'PDF', video: 'Video', poster: 'Extra photo' };
  const ORDER0 = ['poster', 'video', 'pdf'];
  const extraRows = {};
  let extrasBusy = false;
  let lastView = null; // the newest answer: a drag paints from it at once, then the server's answer
  let setHook = () => {}; // repaints the posters row (poster 1 follows the photo / video choice)
  const extrasMsg = make('p', 'poster-extras-msg', '');
  extrasMsg.id = 'posterExtrasMsg';
  extrasMsg.setAttribute('role', 'status');
  /* the last list this phone saw: shown at once on a slow connection, until the fresh one arrives */
  const EXTRAS_KEY = 'givelife-group-extras';
  const remembered = () => {
    try {
      return JSON.parse(localStorage.getItem(EXTRAS_KEY) || 'null');
    } catch (e) {
      return null;
    }
  };
  /* the video carries the text only when it is saved and on; otherwise the photo does */
  const leadOf = (v) => !!v && v.text_on === 'video' && !!v.video?.has && !!v.video?.on;
  const size = (kb) => (kb > 1024 ? (kb / 1024).toFixed(1) + ' MB' : kb + ' KB');
  const paintExtras = (v, fresh = true) => {
    if (fresh && v) {
      poster.dataset.state = 'ready';
      try {
        localStorage.setItem(EXTRAS_KEY, JSON.stringify(v));
      } catch (e) {}
    }
    lastView = v || lastView;
    const withVideo = (v && v.text_on) === 'video';
    const lead = leadOf(v);
    for (const b of textOn.querySelectorAll('button'))
      b.setAttribute('aria-pressed', String((withVideo ? 'video' : 'poster') === b.dataset.v));
    /* 1: the photo (shown) or the video (named), and the one button that changes it */
    poster.dataset.lead = lead ? 'video' : 'photo';
    el('posterLeadTitle').textContent = lead ? 'Video + message text' : 'Photo + message text';
    const leadLine = el('posterLead');
    leadLine.hidden = !withVideo;
    leadRemove.hidden = !lead;
    leadLine.textContent = lead
      ? 'Video: ' + v.video.name
      : 'No video yet. Until one is added, the photo goes with the text.';
    const choose = poster.querySelector('.poster-choose');
    choose.textContent = withVideo
      ? v && v.video?.has
        ? 'Change video'
        : 'Add a video'
      : 'Change photo';
    choose.htmlFor = withVideo ? 'posterExtraFile-video' : 'posterFile';
    /* then the files, in the saved order, numbered from 2 */
    let n = 1;
    for (const kind of (v && v.order) || ORDER0) {
      const r = extraRows[kind];
      if (!r) continue;
      extrasBox.append(r.row);
      r.row.hidden = kind === 'video' && lead; // it went with the text, above
      if (!r.row.hidden) r.num.textContent = String(++n);
      if (r.row.dataset.up) continue; // an upload is showing its own live percentage
      const x = (v && v[kind]) || {};
      r.small.textContent = x.has ? x.name + (x.kb ? ' · ' + size(x.kb) : '') : 'Not added';
      r.row.dataset.has = x.has ? '1' : '0';
      r.add.hidden = !!x.has;
      r.sw.hidden = !x.has;
      r.sw.setAttribute('aria-checked', String(!!x.on));
      r.row.dataset.on = x.on ? '1' : '0';
    }
    const many = Object.values(extraRows).filter((r) => !r.row.hidden).length > 1;
    for (const r of Object.values(extraRows)) r.grip.hidden = !many;
    setHook();
  };
  const extrasCall = async (body, done) => {
    if (extrasBusy) return;
    extrasBusy = true;
    extrasMsg.textContent = '';
    try {
      paintExtras(await api('/group-extras', body));
      dispatchEvent(new CustomEvent('group-extras-changed'));
      if (done) extrasMsg.textContent = done;
    } catch (e) {
      extrasMsg.textContent = e.message;
      try {
        paintExtras(await api('/group-extras'));
      } catch (x) {}
    } finally {
      extrasBusy = false;
    }
  };
  /* Upload one file with a live percentage in its row (and at the top when it is the message's video).
     True when it was saved. */
  async function uploadExtra(kind, f) {
    const label = LABELS[kind];
    const { row, small, addText } = extraRows[kind];
    if (extrasBusy) return false;
    if (f.size > 15_000_000) {
      extrasMsg.textContent = 'Choose a ' + label + ' under 15 MB.';
      return false;
    }
    extrasBusy = true;
    extrasMsg.textContent = '';
    row.dataset.up = '1';
    row.setAttribute('aria-busy', 'true');
    const mb = (n) => (n / 1048576).toFixed(1);
    const top = kind === 'video' && poster.dataset.lead === 'video';
    /* Live percentage: the bar fills behind the row, the line shows percent and megabytes. */
    const show = (sent, total, phase) => {
      const pct = total ? Math.min(99, Math.floor((sent / total) * 100)) : 0;
      row.style.setProperty('--p', (phase === 'saving' ? 100 : pct) + '%');
      small.textContent =
        phase === 'saving'
          ? 'Saving…'
          : 'Uploading ' + pct + '% · ' + mb(sent) + ' of ' + mb(total) + ' MB';
      if (top || kind === 'video') el('posterNote').textContent = small.textContent;
      addText.textContent = phase === 'saving' ? 'Saving' : pct + '%';
    };
    const done = () => {
      row.removeAttribute('data-up'); // before painting, so the final answer is shown
      row.removeAttribute('aria-busy');
      row.style.removeProperty('--p');
      addText.textContent = 'Add';
    };
    try {
      const saved = await uploadFile(
        '/group-extras-file',
        f,
        { 'X-Extra-Kind': kind, 'X-File-Name': encodeURIComponent(f.name) },
        show,
      );
      done();
      paintExtras(saved);
      dispatchEvent(new CustomEvent('group-extras-changed'));
      el('posterNote').textContent = '';
      extrasMsg.textContent = label + ' saved. It goes out in the order shown.';
      return true;
    } catch (e) {
      done();
      extrasMsg.textContent = e.message;
      el('posterNote').textContent = '';
      try {
        paintExtras(await api('/group-extras'));
      } catch (x) {}
      return false;
    } finally {
      extrasBusy = false;
      done();
    }
  }
  for (const [kind, accept] of [
    ['poster', 'image/jpeg,image/png,image/webp'],
    ['video', 'video/mp4'],
    ['pdf', 'application/pdf'],
  ]) {
    const label = LABELS[kind];
    const row = make('div', 'poster-extra');
    row.dataset.kind = kind;
    /* the row itself: tap it to add the file, or (once saved) to replace or remove it */
    const main = make('button', 'poster-extra-main');
    main.type = 'button';
    const num = make('span', 'poster-num', String(ORDER0.indexOf(kind) + 2));
    const name = make('span', 'poster-extra-name');
    const small = make('small', '', 'Loading…');
    const title = make('b');
    title.append(icon(KIND_ICON[kind]), label);
    name.append(title, small);
    main.append(num, name);
    const file = make('input');
    file.type = 'file';
    file.accept = accept;
    file.hidden = true;
    file.id = 'posterExtraFile-' + kind;
    const add = make('label', 'poster-extra-add');
    add.htmlFor = file.id;
    const addText = make('span', '', 'Add');
    add.append(addText);
    const sw = make('button', 'poster-extra-sw');
    sw.type = 'button';
    sw.hidden = true;
    sw.setAttribute('role', 'switch');
    sw.setAttribute('aria-label', 'Send the ' + label);
    const grip = make('button', 'gl-grip poster-extra-grip');
    grip.type = 'button';
    grip.id = 'posterGrip-' + kind;
    grip.title = 'Drag to change the order';
    grip.setAttribute('aria-label', 'Move the ' + label + ' (drag, or the arrow keys)');
    grip.append(icon('grip'));
    sw.onclick = () =>
      extrasCall({ action: 'toggle', kind, on: sw.getAttribute('aria-checked') !== 'true' });
    main.onclick = async () => {
      if (row.dataset.up) return;
      if (row.dataset.has !== '1') return file.click();
      const what = await chooseAction(label + ': ' + small.textContent, [
        ['Replace ' + label, 'replace'],
        ['Remove ' + label, 'remove', true],
      ]);
      if (what === 'replace') file.click();
      if (what === 'remove') extrasCall({ action: 'remove', kind }, label + ' removed.');
    };
    file.onchange = () => {
      const f = file.files[0];
      file.value = '';
      if (f) uploadExtra(kind, f);
    };
    row.append(main, add, sw, grip, file);
    extrasBox.append(row);
    extraRows[kind] = { row, num, small, add, addText, sw, grip };
  }
  /* the new order: what is on screen, the hidden one (the video that carries the text) kept where it was */
  sortable(
    extrasBox,
    () => [...extrasBox.querySelectorAll('.poster-extra')],
    (rows, moved) => {
      if (extrasBusy || !lastView) return undefined;
      const shown = rows.map((r) => r.dataset.kind);
      const full = (lastView.order || ORDER0).slice();
      const order = shown.slice();
      for (const k of full) if (!order.includes(k)) order.splice(full.indexOf(k), 0, k);
      paintExtras({ ...lastView, order }, false); // where the finger let go, at once
      return extrasCall(
        { action: 'order', order },
        LABELS[moved.dataset.kind] + ' moved. Sent in this order.',
      );
    },
  );
  poster.querySelector('.donor-form-actions').before(extrasHead, extrasBox, extrasFoot, extrasMsg);
  /* Posters take turns (poster_set.py): each group post sends the next poster, never the same one twice in a row.
     Poster 1 is the photo above (or, when the video carries the text, the photo sent after it). ＋ adds more (up to
     10 in all); tap one: Send next / Replace / Remove; hold ≡ and drag left or right to change the order. */
  const setWrap = make('div', 'poster-set-wrap');
  setWrap.id = 'posterSetWrap';
  const setHead = make('p', 'ios-head pic-head', 'Posters');
  setHead.append(make('span', 'pic-note', 'take turns'));
  setHead.id = 'posterSetHead';
  const setBox = make('div', 'poster-set');
  setBox.id = 'posterSet';
  setBox.setAttribute('role', 'group');
  setBox.setAttribute('aria-labelledby', 'posterSetHead');
  const setFoot = make(
    'p',
    'ios-foot',
    'Each group post sends the next one. Tap a poster to change it, hold ≡ to move it.',
  );
  setFoot.id = 'posterSetFoot';
  const setMsg = make('p', 'poster-extras-msg', '');
  setMsg.id = 'posterSetMsg';
  setMsg.setAttribute('role', 'status');
  const setFile = make('input');
  setFile.type = 'file';
  setFile.accept = 'image/*';
  setFile.multiple = true;
  setFile.hidden = true;
  setFile.id = 'posterSetFile';
  /* a new case: Remove all takes the old case's posters away in one go (poster 1 stays); it asks first */
  const setClear = make('button', 'pt-clear', 'Remove all');
  setClear.type = 'button';
  setClear.id = 'posterSetClear';
  setClear.hidden = true;
  setClear.onclick = async () => {
    const n = setView?.items?.length || 0;
    if (setBusy || !n) return;
    const what = await chooseAction(
      'Remove posters 2' + (n > 1 ? '–' + (n + 1) : '') + '? Poster 1 stays.',
      [['Remove all', 'clear', true]],
    );
    if (what === 'clear')
      setCall({ action: 'clear' }, 'Posters removed. Only poster 1 is sent now.');
  };
  /* See bigger: the whole poster on the screen; tap anywhere (or Esc) closes it */
  const bigView = make('dialog', 'poster-big');
  bigView.id = 'posterBig';
  bigView.innerHTML = '<img alt=""><button type="button" class="poster-big-done">Done</button>';
  bigView.onclick = () => bigView.close();
  document.body.append(bigView);
  const seeBig = (src, name) => {
    const img = bigView.querySelector('img');
    img.src = src;
    img.alt = name;
    bigView.showModal();
  };
  window.GLSeeBig = seeBig;
  window.GLLoadPosterSet = () => loadSet();
  /* Pictures page uploads (posters, money proof): every chosen picture gets a tile at once with its own bar, and the
     bytes sent are counted for real, so a slow connection never looks like "nothing happened". */
  const PIC_EXT = /\.(jpe?g|png|webp|heic|heif)$/i;
  const isPicture = (f) => /^image\//.test(f.type) || (!f.type && PIC_EXT.test(f.name || ''));
  const pendingTile = (file, n) => {
    const t = make('div', 'poster-tile pt-pending');
    const label = make('span', 'pt-state');
    const bar = make('span', 'pt-bar');
    const fill = make('i');
    bar.append(fill);
    t.append(label, bar);
    t.setState = (state, text, pct) => {
      t.dataset.state = state;
      label.textContent = text;
      if (pct !== undefined) fill.style.width = Math.max(0, Math.min(100, pct)) + '%';
      t.setAttribute('aria-label', (file.name || 'Picture ' + n) + ': ' + text);
    };
    t.setState('wait', 'Waiting', 0);
    return t;
  };
  /* a JSON post that reports how much has gone up (0-100, then saving = true); the key and the plain messages are
     those of api() */
  function postJson(path, body, onProgress) {
    const once = () =>
      new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', (window.GIVELIFE_API || '') + path);
        xhr.timeout = 120000;
        xhr.setRequestHeader('Content-Type', 'application/json');
        const key = localStorage.getItem('givelife-cloud-key');
        if (key) xhr.setRequestHeader('Authorization', 'Bearer ' + key);
        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable && e.total > 0)
            onProgress?.(Math.min(99, Math.floor((e.loaded / e.total) * 100)), false);
        };
        xhr.upload.onload = () => onProgress?.(100, true);
        xhr.onload = () => {
          let d;
          try {
            d = JSON.parse(xhr.responseText);
          } catch (e) {
            return reject(
              Error('The app is restarting after an update. Wait a minute, then tap again.'),
            );
          }
          if (xhr.status === 401)
            return reject(Object.assign(Error('Session expired.'), { s: 401 }));
          if (xhr.status < 200 || xhr.status >= 300)
            return reject(Error(d.error || 'The request could not complete.'));
          resolve(d);
        };
        xhr.onerror = () =>
          reject(Error('Could not reach the cloud. Check your internet and try again.'));
        xhr.ontimeout = () => reject(Error('No answer. Check your connection and try again.'));
        try {
          xhr.send(JSON.stringify(body));
        } catch (e) {
          reject(Error('Could not start the upload. ' + e.message));
        }
      });
    return (async () => {
      if (!localStorage.getItem('givelife-cloud-key')) await fetch(path).catch(() => {}); // the wrapper unlocks the studio
      try {
        return await once();
      } catch (e) {
        if (e.s !== 401) throw e;
        try {
          localStorage.removeItem('givelife-cloud-key');
        } catch (x) {}
        await fetch(path).catch(() => {});
        return once();
      }
    })();
  }
  /* a row that scrolls sideways: it fades at the edge while there is more to see, and a new tile is brought into view */
  const fade = (row) => {
    const upd = () =>
      row.toggleAttribute('data-more', row.scrollWidth - row.clientWidth - row.scrollLeft > 4);
    row.addEventListener('scroll', upd, { passive: true });
    new MutationObserver(upd).observe(row, { childList: true });
    if (window.ResizeObserver) new ResizeObserver(upd).observe(row);
    upd();
  };
  const reveal = (el) =>
    el?.scrollIntoView?.({
      block: 'nearest',
      inline: 'nearest',
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  fade(setBox);
  window.GLPending = { isPicture, tile: pendingTile, post: postJson, fade, reveal };
  setWrap.append(setHead, setBox, setFoot, setClear, setMsg, setFile);
  poster.querySelector('.poster-first').after(setWrap);
  const FIRST = 'first';
  let setView = null;
  let setBusy = false;
  let replacing = null; // the poster a Replace is for
  const queue = []; // pictures chosen with ＋ and still going up: {file, tile}
  let setStamp = Date.now(); // a changed poster 1 shows fresh, not from the browser's copy
  /* poster 1: the message photo, or the photo after the video when the video carries the text */
  const firstSrc = () => {
    if (!leadOf(lastView)) return '/poster-preview?v=' + setStamp;
    return lastView?.poster?.has ? '/group-extras-media/poster?v=' + setStamp : '';
  };
  /* the pictures need the access key, so they are fetched (not an <img src>) and kept while the page is open: an added
     poster never changes (a replaced one gets a new id), poster 1's address carries the time it last changed */
  const tilePics = new Map();
  const tilePicture = (src) => {
    if (!tilePics.has(src)) {
      if (tilePics.size > 24) {
        for (const p of tilePics.values()) p.then((u) => URL.revokeObjectURL(u)).catch(() => {});
        tilePics.clear();
      }
      const p = fetch(src.split('?')[0], { cache: 'no-cache' }).then((r) => {
        if (!r.ok) throw Error('no picture');
        return r.blob().then((blob) => URL.createObjectURL(blob));
      });
      p.catch(() => tilePics.delete(src));
      tilePics.set(src, p);
    }
    return tilePics.get(src);
  };
  const posterTile = (id, src, n, next) => {
    const t = make('div', 'poster-tile');
    t.dataset.id = id;
    if (next) t.classList.add('is-next');
    const b = make('button', 'poster-tile-main');
    b.type = 'button';
    b.id = 'posterTile-' + n;
    b.dataset.empty = 'No photo';
    b.setAttribute(
      'aria-label',
      'Poster ' + n + (next ? ', goes next' : '') + '. Tap to change it.',
    );
    if (src) {
      const img = make('img');
      img.alt = '';
      img.onerror = () => (img.remove(), t.classList.add('no-pic'));
      b.append(img);
      tilePicture(src)
        .then((url) => (img.src = url))
        .catch(() => {
          img.remove();
          t.classList.add('no-pic');
        });
    } else t.classList.add('no-pic');
    b.append(make('span', 'pt-num', String(n)));
    if (next) b.append(make('span', 'pt-next', 'Next'));
    b.onclick = () => tileMenu(id, n);
    t.append(b);
    if (id !== FIRST) {
      const grip = make('button', 'gl-grip pt-grip');
      grip.type = 'button';
      grip.title = 'Drag to change the order';
      grip.setAttribute('aria-label', 'Move poster ' + n + ' (drag, or the arrow keys)');
      grip.append(icon('grip'));
      t.append(grip);
    }
    return t;
  };
  const paintSet = (v) => {
    if (v) setView = v;
    const items = setView?.items || [];
    const next = setView?.next || FIRST;
    const tiles = [posterTile(FIRST, firstSrc(), 1, next === FIRST && items.length > 0)];
    items.forEach((p, i) =>
      tiles.push(posterTile(p.id, '/poster-set-media/' + p.id, i + 2, next === p.id)),
    );
    for (const q of queue) tiles.push(q.tile); // pictures on their way up
    if (items.length + 1 + queue.length < (setView?.max || 10)) {
      const add = make('button', 'poster-tile pt-add');
      add.type = 'button';
      add.id = 'posterSetAdd';
      add.setAttribute('aria-label', 'Add posters');
      add.innerHTML = '<span aria-hidden="true">＋</span>';
      add.onclick = () => {
        replacing = null; // a cancelled Replace must never turn this ＋ into a Replace
        setFile.click();
      };
      tiles.push(add);
    }
    setBox.replaceChildren(...tiles);
    const lead = leadOf(lastView);
    tiles[0].querySelector('.poster-tile-main').dataset.empty = lead ? 'Add photo' : 'No photo';
    setFoot.textContent = lead
      ? 'The video carries the text; the photo sent after it takes turns. Tap a poster to change it, hold ≡ to move it.'
      : 'Each group post sends the next one. Tap a poster to change it, hold ≡ to move it.';
    setClear.hidden = !items.length;
    setWrap.dataset.count = String(items.length + 1);
    setWrap.dataset.state = setView ? 'ready' : 'loading';
  };
  let setNoteTimer = 0;
  const setNote = (text, bad) => {
    setMsg.textContent = text;
    if (bad) setMsg.dataset.kind = 'err';
    else delete setMsg.dataset.kind;
    /* a done note goes after a few seconds; an error or a "…" still working note stays */
    clearTimeout(setNoteTimer);
    if (text && !bad && !/…$/.test(text))
      setNoteTimer = setTimeout(() => setMsg.textContent === text && setNote(''), 6000);
  };
  /* up = { progress(pct, saving), before() }: an upload with live progress; before() runs just ahead of the repaint */
  async function setCall(body, done, up) {
    if (setBusy) return false;
    setBusy = true;
    setWrap.setAttribute('aria-busy', 'true');
    if (!up) setNote('');
    try {
      const v = up
        ? await postJson('/poster-set', body, up.progress)
        : await api('/poster-set', body);
      up?.before?.();
      paintSet(v);
      if (done) setNote(done);
      return true;
    } catch (e) {
      up?.before?.();
      setNote(e.message, true);
      try {
        paintSet(await api('/poster-set'));
      } catch (x) {}
      return false;
    } finally {
      setBusy = false;
      setWrap.removeAttribute('aria-busy');
    }
  }
  async function loadSet() {
    setStamp = Date.now();
    paintSet(null);
    try {
      paintSet(await api('/poster-set'));
    } catch (e) {
      setMsg.textContent = e.message;
    }
  }
  /* each picture goes as JPEG at most 1600 px (the size WhatsApp sends), one after another. Every chosen picture has
     its tile at once (Waiting, Preparing, Sending 40%, Saving…); more can be chosen while others are still going. */
  let run = { total: 0, done: 0, added: 0, bad: [] };
  let pumping = false;
  const nap = (ms) => new Promise((r) => setTimeout(r, ms));
  async function pump() {
    if (pumping) return;
    pumping = true;
    try {
      while (queue.length) {
        const q = queue[0];
        run.done++;
        setNote('Adding ' + run.done + ' of ' + run.total + '…');
        q.tile.setState('run', 'Preparing…', 4);
        let data;
        try {
          data = await shrink(q.file, 1600);
        } catch (e) {
          run.bad.push((q.file.name || 'A picture') + ' could not be read. Choose a JPEG or PNG.');
          queue.shift();
          paintSet(null);
          continue;
        }
        while (setBusy) await nap(60); // a Remove or a move in between goes first
        q.tile.setState('run', 'Sending 0%', 8);
        const gone = () => {
          if (queue[0] === q) queue.shift();
        };
        const ok = await setCall({ action: 'add', data, name: q.file.name }, '', {
          progress: (pct, saving) =>
            q.tile.setState(
              'run',
              saving ? 'Saving…' : 'Sending ' + pct + '%',
              saving ? 100 : 8 + pct * 0.9,
            ),
          before: gone,
        });
        if (ok) run.added++;
        else {
          run.bad.push(setMsg.textContent || 'It was not added.');
          if (/Remove one to add another/.test(setMsg.textContent)) queue.length = 0;
        }
      }
    } finally {
      pumping = false;
      const { added, bad } = run;
      run = { total: 0, done: 0, added: 0, bad: [] };
      if (bad.length)
        setNote((added ? added + ' added. ' : '') + bad.length + ' not added: ' + bad[0], true);
      else if (added) setNote(added + (added > 1 ? ' posters' : ' poster') + ' added ✓');
      paintSet(null);
      reveal(setBox.querySelector('.pt-add') || setBox.lastElementChild);
    }
  }
  async function addPosters(files) {
    const list = [...files].filter(isPicture);
    if (!list.length) return void setNote('Choose a picture (JPEG, PNG or WebP).', true);
    if (replacing) {
      const id = replacing;
      replacing = null;
      const f = list[0];
      setNote('Saving…');
      let data;
      try {
        data = await shrink(f, 1600);
      } catch (e) {
        return void setNote('This picture could not be read. Choose a JPEG or PNG.', true);
      }
      while (setBusy) await nap(60);
      const ok = await setCall({ action: 'replace', id, data, name: f.name }, '', {
        progress: (pct, saving) => setNote(saving ? 'Saving…' : 'Sending ' + pct + '%'),
      });
      if (ok) setNote('Poster replaced ✓');
      return;
    }
    const room = (setView?.max || 10) - 1 - (setView?.items?.length || 0) - queue.length;
    if (room < 1) return void setNote('You have 10 posters. Remove one to add another.', true);
    const take = list.slice(0, room);
    take.forEach((f, i) => queue.push({ file: f, tile: pendingTile(f, queue.length + i + 1) }));
    run.total += take.length;
    paintSet(null);
    reveal(queue[queue.length - 1].tile);
    if (list.length > take.length)
      run.bad.push('Only ' + take.length + ' more fit (10 posters in all).');
    pump();
  }
  setFile.onchange = () => {
    const files = [...setFile.files];
    setFile.value = '';
    if (files.length) addPosters(files);
    else replacing = null;
  };
  async function tileMenu(id, n) {
    if (setBusy) return;
    const isNext = (setView?.next || FIRST) === id;
    const choices = [];
    const pic = setBox.querySelector('.poster-tile[data-id="' + id + '"] img');
    if (pic?.src) choices.push(['See bigger', 'see']);
    if (!isNext && (setView?.items?.length || 0) > 0) choices.push(['Send next', 'next']);
    if (id === FIRST) choices.push(['Change poster 1', 'change']);
    else choices.push(['Replace', 'replace'], ['Remove', 'remove', true]);
    const what = await chooseAction('Poster ' + n, choices);
    if (what === 'see') seeBig(pic.src, 'Poster ' + n);
    if (what === 'next')
      setCall({ action: 'next', id }, 'Poster ' + n + ' goes next in every group.');
    if (what === 'remove') setCall({ action: 'remove', id }, 'Poster ' + n + ' removed.');
    if (what === 'replace') {
      replacing = id;
      setFile.click();
    }
    if (what === 'change') {
      if (!leadOf(lastView)) el('posterFile').click();
      else extraRows.poster.row.querySelector('.poster-extra-main').click();
    }
  }
  sortable(
    setBox,
    () =>
      [...setBox.querySelectorAll('.poster-tile[data-id]')].filter((t) => t.dataset.id !== FIRST),
    (tiles, moved) => {
      if (setBusy || !setView) return undefined;
      const order = tiles.map((t) => t.dataset.id);
      paintSet({ ...setView, items: order.map((id) => setView.items.find((p) => p.id === id)) });
      return setCall({ action: 'order', order }, 'Poster moved. They take turns in this order.');
    },
    'x',
  );
  setHook = () => paintSet(null);
  for (const ev of ['group-extras-changed', 'poster-changed'])
    addEventListener(ev, () => {
      setStamp = Date.now();
      paintSet(null);
    });
  /* a computer: drop pictures on the row to add them */
  setBox.addEventListener('dragover', (e) => {
    if (![...(e.dataTransfer?.types || [])].includes('Files')) return;
    e.preventDefault();
    e.stopPropagation();
    setWrap.dataset.drop = '1';
  });
  setBox.addEventListener('dragleave', (e) => {
    if (!setBox.contains(e.relatedTarget)) delete setWrap.dataset.drop;
  });
  setBox.addEventListener('drop', (e) => {
    e.preventDefault();
    e.stopPropagation();
    delete setWrap.dataset.drop;
    delete poster.dataset.drop;
    if (e.dataTransfer?.files?.length) addPosters(e.dataTransfer.files);
  });
  /* On a slow connection the last list shows at once (its buttons rest until the fresh one arrives); the very first
     time, the rows show by name. A failed answer is asked once more. */
  async function loadExtras() {
    const old = remembered();
    if (old) {
      paintExtras(old, false);
      poster.dataset.state = 'stale';
    } else poster.dataset.state = 'loading';
    for (let i = 0; i < 2; i++) {
      try {
        paintExtras(await api('/group-extras'));
        return;
      } catch (e) {
        if (i)
          extrasMsg.textContent = old ? 'No connection. This is the last saved list.' : e.message;
      }
    }
  }
  /* Drop files on the dialog (a computer): a photo is the message photo (or the extra photo when dropped on its row),
     a video and a PDF go to their own row. */
  const dropTarget = (e) => e.target.closest?.('.poster-extra')?.dataset.kind || '';
  poster.addEventListener('dragover', (e) => {
    if (![...(e.dataTransfer?.types || [])].includes('Files')) return;
    e.preventDefault();
    poster.dataset.drop = dropTarget(e) || 'message';
  });
  poster.addEventListener('dragleave', (e) => {
    if (!poster.contains(e.relatedTarget)) delete poster.dataset.drop;
  });
  poster.addEventListener('drop', (e) => {
    const f = e.dataTransfer?.files?.[0];
    if (!f) return;
    e.preventDefault();
    const on = dropTarget(e);
    delete poster.dataset.drop;
    if (f.type === 'application/pdf') return void uploadExtra('pdf', f);
    if (on === 'video' && f.type.startsWith('video/')) return void uploadExtra('video', f);
    if (on === 'poster' && f.type.startsWith('image/')) return void uploadExtra('poster', f);
    if (f.type.startsWith('image/') || f.type.startsWith('video/')) return void choosePoster(f);
    extrasMsg.textContent = 'Drop a photo, an MP4 video or a PDF.';
  });
  const launch = make('button', 'primary donor-launch donor-launch-foot', 'Donors');
  launch.type = 'button';
  launch.id = 'openDonors';
  launch.setAttribute('aria-label', 'Open Donors');
  /* Keep Donors at the bottom centre on every screen size. */
  document.querySelector('.foot')?.insertBefore(launch, document.getElementById('keyboardHelp'));
  const tools = document.querySelector('.overflow-tools>div');
  if (tools) {
    const b = make('button', 'tool', 'Change poster');
    b.type = 'button';
    b.onclick = openPoster;
    tools.append(b);
  }
  let vols = { items: [], message: '', delivery: null },
    volPoll = 0,
    gikiTab = 'waiting'; // Giki page: Waiting or DMed
  let drawEpoch = 0;
  const FIRST_CHUNK = 14; // one screenful: painted in the same frame as the tap
  const DRAW_CHUNK = 10;
  let quietDraw = false; // set while only a row's own icons change: keep the drawn rows
  let drawView = ''; // tab + search of the list on screen
  let drawSig = ''; // what the list on screen is drawn from (or being drawn from): the same list is never drawn twice
  /* school tabs (owner): the server marks each donor with d.school; one table for labels */
  const SCHOOLS = { giki: 'Giki', fast: 'Fast', lse: 'LSE', lums: 'LUMS' };
  // Someone in a school tab who can be sent a DM (has a saved number).
  const schoolDm = (d, school) => d.school === school && d.has_number !== false;
  let tab = 'all',
    data = { items: [], counts: {} },
    searchTimer,
    sendPending = false,
    pollTimer,
    posterData = null,
    posterPreview = null, // the small copy of a new photo, sent with it for the screens
    posterUrl = null,
    posterSaving = false,
    noticeTimer;
  let singlePosterOn = true;
  try {
    singlePosterOn = sessionStorage.getItem('givelife-donor-row-poster') !== '0';
  } catch (e) {}
  /* Search: fancy letters match plain ones; 4+ digits ask the server, which alone holds the numbers. */
  const plain = (t) =>
    String(t || '')
      .normalize('NFKC')
      .toLocaleLowerCase();
  const numberHits = { q: '', ids: new Set() };
  async function findNumbers(q) {
    const digits = q.replace(/\D/g, '');
    if (digits.length < 4) return void ((numberHits.q = q), (numberHits.ids = new Set()));
    if (numberHits.q === q) return;
    numberHits.q = q;
    try {
      const r = await api('/donors?tab=all&q=' + encodeURIComponent(digits));
      if (numberHits.q !== q) return;
      numberHits.ids = new Set((r.items || []).map((d) => d.id));
      applyFilters();
    } catch (_) {}
  }
  let allDonors = [],
    loaded = false,
    loadPromise = null,
    bankData = null,
    bankLoad = null,
    bankPaint = 0,
    bankPage = 10;
  const rowQueues = new Map(),
    rowVersions = new Map(),
    confirmedRows = new Map(),
    amountTimers = new Map();
  let pickerScope = null;
  const bankEdits = new Map();
  try {
    for (const [id, text] of JSON.parse(sessionStorage.getItem('givelife-bank-edits') || '[]'))
      if (typeof id === 'string' && typeof text === 'string') bankEdits.set(id, text);
  } catch (e) {}
  function keepBankEdits() {
    try {
      sessionStorage.setItem('givelife-bank-edits', JSON.stringify([...bankEdits]));
    } catch (e) {}
  }
  const requestId = () => crypto.randomUUID();
  let filterEpoch = 0;
  function cancelAmount(id) {
    clearTimeout(amountTimers.get(id));
    amountTimers.delete(id);
  }
  /* Cached once and updated on resize: reading sizes during a DOM change forces a full page layout. */
  const narrow560 = { matches: false },
    narrow600 = { matches: false },
    narrow700 = { matches: false },
    narrow900 = { matches: false },
    narrow1180 = { matches: false };
  const redesigned = document.body.classList.contains('ui2');
  /* Phone (owner, 2026-12-12): one-line rows; a name opens its own sheet. */
  const phoneSheet = () => redesigned && narrow600.matches;
  const wideDesk = matchMedia('(min-width: 900px)'); // computer: lean rows, name opens the menu
  for (const [flag, q] of [
    [narrow560, '(max-width:559.98px)'],
    [narrow600, '(max-width:599.98px)'],
    [narrow700, '(max-width:699.98px)'],
    [narrow900, '(max-width:899.98px)'],
    [narrow1180, '(max-width:1179.98px)'],
  ]) {
    const mq = matchMedia(q);
    flag.matches = mq.matches;
    mq.addEventListener('change', (e) => {
      flag.matches = e.matches;
      updateCounts();
      if (page.open) revealSelectedTab();
    });
  }
  function updateCounts() {
    const counts = {
      all: allDonors.length,
      sorted: allDonors.length, // everyone, the biggest amount in the name first
      top: 0,
      important: 0,
      donated: 0,
      not_contacted: 0,
      today: 0,
      ...Object.fromEntries(Object.keys(SCHOOLS).map((k) => [k, 0])),
      donated_amount: 0,
    };
    for (const d of allDonors) {
      if (d.school in SCHOOLS) counts[d.school]++;
      if (waitingToday(d)) counts.today++;
      if (d.top_donor) counts.top++;
      if (d.important) counts.important++;
      if (d.donated) {
        counts.donated++;
        counts.donated_amount += Number(d.amount) || 0;
      } else if (!d.dm_sent) counts.not_contacted++;
    }
    data.counts = counts;
    el('donorTotal').textContent = loaded || allDonors.length ? counts.all : '';
    el('donorTotalAmount').textContent = 'PKR ' + counts.donated_amount.toLocaleString('en-PK');
    const labels = {
      all: 'All',
      important: phoneSheet()
        ? 'Important'
        : redesigned && narrow900.matches
          ? '★ Star'
          : '★ Important',
      top: redesigned ? 'Top' : 'Top donors',
      sorted: 'Sorted',
      ...SCHOOLS,
      donated: 'Donated',
      // matchMedia, not innerWidth: reading innerWidth right after a DOM change forces a full page layout.
      not_contacted: phoneSheet()
        ? 'Not DMed'
        : redesigned
          ? 'Not messaged'
          : narrow560.matches
            ? 'Not DMed'
            : 'Not contacted',
      today: narrow1180.matches ? 'Today' : 'To DM today',
      volunteers: redesigned || !narrow700.matches ? 'Volunteers' : 'Helpers',
      messages: redesigned && narrow900.matches ? 'Msgs' : 'Messages',
    };
    // OLD (kept): counts.volunteers = vols.items.length;
    counts.volunteers = GIKI ? vols.items.length : allDonors.filter((d) => d.volunteer).length;
    for (const b of page.querySelectorAll('[data-tab]')) {
      paintTab(b, labels[b.dataset.tab], counts[b.dataset.tab]);
      b.setAttribute(
        'aria-label',
        {
          all: 'All donors',
          important: 'Important donors',
          top: 'Top donors',
          sorted: 'Donors sorted by the amount in the name',
          giki: 'Giki donors (Gikians)',
          fast: 'Fast donors (Fastians)',
          lse: 'LSE donors (Lahore School of Economics)',
          lums: 'LUMS donors (Lahore University of Management Sciences)',
          donated: 'Donated donors',
          not_contacted: 'Not contacted donors',
          today: 'To DM today',
          volunteers: 'Volunteers',
          messages: 'Messages',
        }[b.dataset.tab] + (b.dataset.tab === 'messages' ? '' : ' (' + counts[b.dataset.tab] + ')'),
      );
    }
  }
  function paintTab(b, label, count) {
    if (b.dataset.tab === 'messages') {
      if (b.textContent !== label) b.textContent = label;
      return;
    }
    let name = b.querySelector('.tab-name'),
      n = b.querySelector('.tab-count');
    if (!name) {
      b.textContent = '';
      name = make('span', 'tab-name');
      n = make('span', 'tab-count');
      b.append(name, n);
    }
    if (name.textContent !== label) {
      name.textContent = '';
      if (label.startsWith('★ '))
        name.append(make('span', 'tab-star', '★'), ' ', make('span', 'tab-word', label.slice(2)));
      else name.textContent = label;
    }
    const value = count == null || (!loaded && !allDonors.length) ? '' : String(count);
    if (n.textContent !== value) n.textContent = value;
    b.toggleAttribute('data-zero', value === '0'); // an empty tab fades
  }
  /* Top donors, Sorted and the Giki / Fast / LSE tabs: hold ≡ and drag. The donor is inserted where it lands and the
     ones between shift by one (never swapped). The order is saved once, on drop; DM Top / DM Sorted / DM Giki ... send in it. */
  sortable(
    el('donorRows'),
    () => [...el('donorRows').querySelectorAll('.donor-row[data-sort]')],
    (shownRows, moved) => {
      const id = moved.dataset.donorId;
      const ids = shownRows.map((r) => r.dataset.donorId);
      const rest = fullOrder().filter((x) => x !== id);
      const at = ids.indexOf(id);
      const next = ids[at + 1],
        prev = ids[at - 1];
      rest.splice(next ? rest.indexOf(next) : prev ? rest.indexOf(prev) + 1 : rest.length, 0, id);
      return commitOrder(rest, id);
    },
  );
  /* The whole list of the tab in its saved order (the drawn rows can be a first screenful only). */
  function fullOrder() {
    return (
      tab === 'top'
        ? allDonors.filter((d) => d.top_donor).sort(topListCmp)
        : tab === 'sorted'
          ? allDonors.slice().sort(sortedListCmp)
          : allDonors.filter((d) => d.school === tab).sort(listCmp)
    ).map((d) => d.id);
  }
  /* Save a new order: `rest` is the whole list. The rows move at once; the server keeps it (1..N). */
  function commitOrder(rest, id) {
    const school = tab in SCHOOLS ? tab : '';
    const sortedTab = tab === 'sorted';
    const byId = new Map(allDonors.map((d) => [d.id, d]));
    rest.forEach((x, n) => {
      const mark = school
        ? { list_order: n + 1 }
        : sortedTab
          ? { sorted_order: n + 1, sorted_pinned: true }
          : { top_order: n + 1, top_pinned: true };
      Object.assign(byId.get(x), mark);
      const saved = confirmedRows.get(x);
      if (saved) Object.assign(saved, mark);
    });
    const fromKeys = document.activeElement?.classList.contains('donor-grip');
    applyFilters(); // the rows are drawn in the new order at once
    if (fromKeys)
      requestAnimationFrame(() =>
        el('donorRows')
          .querySelector('[data-donor-id="' + id + '"] .donor-grip')
          ?.focus({ preventScroll: true }),
      );
    notice(
      byId.get(id).name +
        ' is now number ' +
        (rest.indexOf(id) + 1) +
        '. ' +
        (school ? 'DM ' + SCHOOLS[school] : sortedTab ? 'DM Sorted' : 'DM Top') +
        ' sends in this order.',
    );
    return api(
      '/donors',
      school
        ? { action: 'list_order', school, ids: rest }
        : { action: sortedTab ? 'sorted_order' : 'top_order', ids: rest },
    ).catch((e) => {
      notice(e.message, true);
      return refresh(true); // the saved order comes back
    });
  }
  /* Move up / Move down in a donor's name menu: the same order as the ≡ drag, one place at a time. */
  function moveStep(id, step) {
    const list = fullOrder();
    const from = list.indexOf(id),
      to = from + step;
    if (from < 0 || to < 0 || to >= list.length) return false;
    list.splice(from, 1);
    list.splice(to, 0, id);
    commitOrder(list, id);
    requestAnimationFrame(() =>
      el('donorRows')
        .querySelector('[data-donor-id="' + CSS.escape(id) + '"]')
        ?.scrollIntoView({ block: 'nearest' }),
    );
    return true;
  }
  /* The two lines for the menus (computer and phone): only where the tab has an order. */
  function moveLines(d, after, phone = false) {
    if (!orderable()) return [];
    const list = fullOrder(),
      at = list.indexOf(d.id);
    if (at < 0) return [];
    return [
      ['Move up', 'up', -1, at === 0],
      ['Move down', 'down', 1, at === list.length - 1],
    ].map(([label, kind, step, off]) => {
      const b = make('button', 'donor-menu-move' + (phone ? ' dp-switch-row' : ''), label);
      b.type = 'button';
      b.dataset.move = kind;
      b.disabled = off;
      b.setAttribute('aria-label', label + ': ' + d.name);
      b.onclick = () => {
        if (moveStep(d.id, step)) after?.(b);
      };
      return b;
    });
  }
  /* The Uni name sits in front of the person's name, on every tab, phone and computer: a small tag inside .donor-name
     (a CSS ::before is already used there for the rank numbers). Call it after the name text is set. */
  function paintUni(nameEl, d) {
    if (!nameEl) return;
    let tag = nameEl.querySelector(':scope > .donor-uni');
    if (d.uni) {
      if (!tag) {
        tag = make('span', 'donor-uni');
        nameEl.prepend(tag);
      }
      if (tag.textContent !== d.uni) tag.textContent = d.uni;
      nameEl.dataset.uni = d.uni;
      nameEl.title = d.uni + ' · ' + d.name;
    } else {
      tag?.remove();
      delete nameEl.dataset.uni;
      nameEl.title = d.name;
    }
  }
  /* Move a person to the Volunteers tab, or take them off it, from any tab (the Uni name stays). */
  async function toggleVolunteer(id) {
    const d = allDonors.find((x) => x.id === id);
    if (!d) return false;
    const on = !d.volunteer;
    const saved = await change(id, { volunteer: on });
    if (!saved) return false;
    notice(on ? d.name + ' is on Volunteers.' : d.name + ' is off Volunteers.');
    if (tab === 'volunteers') applyFilters(); // the row leaves this tab at once
    return true;
  }
  function paintRow(d) {
    const row = [...el('donorRows').children].find((n) => n.dataset.donorId === d.id);
    if (!row) return;
    row.dataset.important = !!d.important;
    row.dataset.donated = !!d.donated;
    row.dataset.sent = !!d.dm_sent;
    row.dataset.today = String(waitingToday(d)); // lighter row: picked for To DM today
    row.dataset.count = d.sent_count || 0;
    const star = row.querySelector('.donor-star');
    star.textContent = d.important ? '★' : '☆';
    star.setAttribute('aria-pressed', !!d.important);
    star.setAttribute(
      'aria-label',
      (d.important ? 'Remove star and take off Top donors: ' : 'Star and add to Top donors: ') +
        d.name,
    );
    const top = row.querySelector('.donor-top-chip');
    if (top) {
      top.textContent = d.top_donor ? 'Top ✓' : '+ Top';
      top.setAttribute('aria-pressed', !!d.top_donor);
      top.setAttribute(
        'aria-label',
        (d.top_donor ? 'Remove from Top donors: ' : 'Add to Top donors: ') + d.name,
      );
    }
    const topBtn = row.querySelector('.donor-top-btn');
    if (topBtn) paintTop(topBtn, d);
    const topMenu = row.querySelector('.donor-menu-top');
    if (topMenu) topMenu.textContent = d.top_donor ? 'Remove from Top donors' : 'Add to Top donors';
    row.querySelector('.donor-name').textContent = d.name;
    paintUni(row.querySelector('.donor-name'), d);
    {
      const ident = row.querySelector('.donor-identity');
      let tag = ident?.querySelector('.donor-normal-tag');
      if (d.normal_amount > 0) {
        if (!tag && ident) {
          tag = document.createElement('small');
          tag.className = 'donor-normal-tag';
          ident.append(tag);
        }
        if (tag) tag.textContent = 'Usually Rs. ' + Number(d.normal_amount).toLocaleString('en-PK');
      } else tag?.remove();
      const ni = row.querySelector('.donor-normal');
      if (ni && document.activeElement !== ni) ni.value = d.normal_amount || '';
    }
    const status = row.querySelector('.donor-status');
    status.textContent = d.donated ? 'Donated ✓' : 'Not donated';
    status.setAttribute('aria-pressed', !!d.donated);
    status.setAttribute('aria-label', 'Mark ' + d.name + (d.donated ? ' Not donated' : ' Donated'));
    const amount = row.querySelector('.donor-amount');
    if (document.activeElement !== amount) amount.value = d.amount || '';
    paintDelivery(row, d.delivery || 'Not contacted');
  }
  /* Top donors: the owner's dragged order first (top_pinned, 1..N); anyone added after that follows, highest known
     total first, then more records, then the saved manual order. */
  function topCmp(a, b) {
    const pin = (d) => (d.top_pinned && d.top_order ? d.top_order : 0);
    return (
      (pin(a) ? 0 : 1) - (pin(b) ? 0 : 1) ||
      pin(a) - pin(b) ||
      (b.known_total || 0) - (a.known_total || 0) ||
      (b.activity || 0) - (a.activity || 0) ||
      (a.top_order ?? Number.MAX_SAFE_INTEGER) - (b.top_order ?? Number.MAX_SAFE_INTEGER) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
    );
  }
  /* The Top tab is one list (owner, 2026-12-15: no group headings): the dragged order first, a Giki / Fast / LSE donor
     included; then the others by what they gave; then a named group's donors in their own order. */
  function topListCmp(a, b) {
    const pin = (d) => (d.top_pinned && d.top_order ? 1 : 0);
    const last = Number.MAX_SAFE_INTEGER;
    return (
      pin(b) - pin(a) ||
      (pin(a) ? a.top_order - b.top_order : 0) ||
      Number(!!a.group) - Number(!!b.group) ||
      (a.group || '').localeCompare(b.group || '') ||
      (a.group ? (a.group_order ?? last) - (b.group_order ?? last) : topCmp(a, b))
    );
  }
  /* Giki / Fast / LSE tabs (owner, 2026-12-20): the owner's dragged order (list_order, 1..N) first, then the usual order;
     a donor added later joins after them. */
  function pinCmp(a, b) {
    const n = (d) => d.list_order || 0;
    return (n(a) ? 0 : 1) - (n(b) ? 0 : 1) || n(a) - n(b);
  }
  function listCmp(a, b) {
    return (
      (tab === 'top' ? topListCmp(a, b) : 0) ||
      (tab in SCHOOLS ? pinCmp(a, b) : 0) ||
      Number(b.important) - Number(a.important) ||
      // Top is an owner-controlled priority, not a receipt requirement.
      (tab === 'all' ? Number(!!b.top_donor) - Number(!!a.top_donor) : 0) ||
      (tab === 'all' && a.top_donor && b.top_donor
        ? (a.top_order ?? Number.MAX_SAFE_INTEGER) - (b.top_order ?? Number.MAX_SAFE_INTEGER)
        : 0) ||
      Number(!!a.dm_sent) - Number(!!b.dm_sent) ||
      (a.dm_sent ? (a.last_sent_at || 0) - (b.last_sent_at || 0) : 0) ||
      (a.important_order ?? Number.MAX_SAFE_INTEGER) -
        (b.important_order ?? Number.MAX_SAFE_INTEGER) ||
      a.name.localeCompare(b.name)
    );
  }
  /* Which tabs the owner can put in order by hand: Top donors, and each school tab (not while searching). */
  function orderable() {
    return (tab === 'top' || tab === 'sorted' || tab in SCHOOLS) && !el('donorSearch').value;
  }
  /* The Sorted tab (owner, 2026-12-16): the amount written in the name ("Ali 10k", "Aiman 1.5k") decides, the biggest first;
     the same amount: what is saved as given, then A-Z; nobody with an amount in the name goes last. The server reads the
     amount (`name_amount`), so a new or renamed donor lands in the right place by itself. */
  function sortedCmp(a, b) {
    const none = (d) => (d.name_amount == null ? 1 : 0);
    return (
      none(a) - none(b) ||
      (b.name_amount || 0) - (a.name_amount || 0) ||
      (b.known_total || 0) - (a.known_total || 0) ||
      a.name.localeCompare(b.name) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
    );
  }
  /* Sorted, one list the owner can arrange (2026-12-17): the dragged order first (any donor), then everyone else by the
     amount in the name. Same rule as Top: the moved donor is inserted, the ones between shift by one. */
  function sortedListCmp(a, b) {
    const pin = (d) => (d.sorted_pinned && d.sorted_order ? 1 : 0);
    return pin(b) - pin(a) || (pin(a) ? a.sorted_order - b.sorted_order : sortedCmp(a, b));
  }
  /* Sort = the server's sending order: Important first, not-yet-sent before sent, sent sink in the order sent; the top row is always next. */
  function applyFilters() {
    const switched = page.dataset.panel !== tab;
    page.dataset.list = tab;
    showSelectedTab();
    const epoch = ++filterEpoch;
    updateCounts();
    if (switched) revealSelectedTab();
    // OLD (kept): the donors page Volunteers tab was its own screen.
    // if (tab === 'volunteers') { showVolunteers(); return; }
    if (onVolScreen()) {
      showVolunteers();
      return;
    }
    if (tab === 'messages') {
      showMessages();
      return;
    }
    if (tab === 'important')
      allDonors
        .filter((d) => d.important)
        .sort(
          (a, b) =>
            (a.important_order ?? Number.MAX_SAFE_INTEGER) -
            (b.important_order ?? Number.MAX_SAFE_INTEGER),
        )
        .forEach((d, i) => (d.important_rank = i + 1));
    /* Top donors: the number is the place in the one list, a group's donors included. */
    if (tab === 'top')
      allDonors
        .filter((d) => d.top_donor)
        .sort(topListCmp)
        .forEach((d, i) => (d.top_rank = i + 1));
    {
      // Only people with a saved number can be sent to.
      const ready =
        tab === 'today'
          ? allDonors.filter((d) => waitingToday(d) && d.has_number !== false).length
          : 0;
      /* How many people this button will DM (not DMed yet, in its own list). The button always names the list that is
         open: "DM all", "DM Important", "DM Top", "DM Today", "DM Giki". New-ui.js adds " · N" after it. */
      const left =
        tab === 'today'
          ? ready
          : tab === 'volunteers' && !GIKI
            ? 0 // no bulk DM for the Volunteers list yet: it must never fall back to "DM Important"
            : allDonors.filter((d) => inScope(d, dmScope(tab)) && !d.dm_sent).length;
      const label =
        tab === 'today'
          ? 'DM Today'
          : tab === 'top'
            ? 'DM Top'
            : tab === 'sorted'
              ? 'DM Sorted'
              : tab === 'volunteers' && !GIKI
                ? 'DM Volunteers'
                : tab in SCHOOLS
                  ? 'DM ' + SCHOOLS[tab]
                  : dmScope(tab) === 'not_donated'
                    ? 'DM all'
                    : 'DM Important';
      el('donorSendImportant').textContent = label;
      el('donorSendImportant').dataset.short = label;
      el('donorSendImportant').dataset.n = String(left);
      if (tab in SCHOOLS) el('donorSendImportant').dataset.school = tab;
      else delete el('donorSendImportant').dataset.school;
      el('donorSendImportant').disabled =
        (tab === 'volunteers' && !GIKI) ||
        (tab === 'today' && !ready) ||
        (tab === 'sorted' && !allDonors.some((d) => d.has_number !== false && !d.donated)) ||
        (tab in SCHOOLS && !allDonors.some((d) => schoolDm(d, tab)));
    }
    const q = el('donorSearch').value.trim().toLocaleLowerCase();
    data.items = allDonors
      .filter(
        (d) =>
          (tab === 'all' ||
            tab === 'sorted' ||
            (tab === 'important' && d.important) ||
            (tab === 'top' && d.top_donor) ||
            (tab in SCHOOLS && d.school === tab) ||
            (tab === 'volunteers' && d.volunteer) ||
            (tab === 'donated' && d.donated) ||
            (tab === 'not_contacted' && !d.donated && !d.dm_sent) ||
            (tab === 'today' && waitingToday(d))) &&
          !(tab === 'important' && hideSent && d.dm_sent && !q) &&
          (!q ||
            plain(d.name).includes(plain(q)) ||
            numberHits.ids.has(d.id) ||
            plain(d.uni).includes(plain(q)) ||
            (d.notes || '').toLocaleLowerCase().includes(q)),
      )
      .sort((a, b) => (tab === 'sorted' ? sortedListCmp(a, b) : listCmp(a, b)));
    draw();
    paintHideRow();
    if (q && /^[+\d ()-]+$/.test(q) && q.replace(/\D/g, '').length >= 4) {
      const currentSearch = () => page.open && filterEpoch === epoch;
      api('/donors?tab=' + tab + '&q=' + encodeURIComponent(q))
        .then((r) => {
          if (!currentSearch()) return;
          data.items = r.items.map((d) => allDonors.find((x) => x.id === d.id) || d);
          draw();
        })
        .catch((e) => {
          if (currentSearch()) notice(e.message, true);
        });
    }
  }
  let hideSent = (() => {
    try {
      return localStorage.getItem('givelife-hide-contacted') !== '0';
    } catch (e) {
      return true;
    }
  })();
  /* Deselect all, in the Important, Top donors and Donated tabs: the same quiet chip in the top bar, one per tab. */
  const DESELECT = {
    important: {
      flag: 'important',
      action: 'clear_important',
      title: 'Remove the star from every Important donor',
      ask: (n) => 'Remove the star from all ' + n + ' Important donors?',
    },
    top: {
      flag: 'top_donor',
      action: 'clear_top',
      title: 'Take every donor off Top donors (their ★ stars are not changed)',
      ask: (n) => 'Take all ' + n + ' donors off Top donors? Their ★ stars are not changed.',
    },
    today: {
      flag: 'dm_today',
      action: 'today_clear',
      title: 'Take everyone off To DM today',
      ask: (n) => 'Take all ' + n + ' people off To DM today?',
    },
    donated: {
      flag: 'donated',
      action: 'clear_donated',
      title: 'Unmark every donor as Donated for this case',
      ask: (n) =>
        'Unmark all ' + n + ' donors as Donated? Their amounts for this case are cleared too.',
    },
  };
  function paintHideRow() {
    const box = el('donorHideRow');
    if (!box) return;
    const n = allDonors.filter((d) => d.important && d.dm_sent).length;
    const flag = DESELECT[tab]?.flag;
    const starred = flag
      ? allDonors.filter((d) => (tab === 'today' ? waitingToday(d) : d[flag])).length
      : 0;
    box.hidden = !starred;
    const tool = el('donorDeselectTool');
    if (tool) {
      tool.hidden = !starred;
      if (starred) {
        tool.dataset.n = String(starred);
        tool.title = DESELECT[tab].title;
        tool.setAttribute('aria-label', 'Deselect all ' + starred + '. ' + DESELECT[tab].title);
      }
    }
    if (box.hidden) return;
    el('donorHideSent').hidden = tab !== 'important' || !n;
    el('donorHideSent').textContent = hideSent
      ? n + ' contacted hidden · Show'
      : 'Showing contacted · Hide';
    el('donorHideSent').setAttribute('aria-pressed', String(!hideSent));
    el('donorDeselectAll').textContent = 'Deselect all ' + starred;
    el('donorDeselectAll').title = DESELECT[tab].title;
  }
  const picker = make('dialog', 'donor-form-dialog batch-dialog');
  picker.setAttribute('aria-label', 'Donor batch settings');
  picker.innerHTML = `<h2>Send DMs</h2><form id="donorBatchForm">
<div id="batchResume" hidden>
  <p id="batchResumeText" class="batch-hint"></p>
  <label class="batch-fresh"><input type="checkbox" id="batchFresh"> Start from the beginning</label>
</div>
<div class="bm-grid2">
  <div class="bm-row"><label for="batchCount">People</label>
  <input id="batchCount" name="count" type="number" min="1" max="1000" inputmode="numeric" required></div>
  <div class="bm-row"><label for="batchLimit">Per batch</label>
  <select id="batchLimit" name="batch_size"><option value="5">5</option><option value="10">10</option><option value="15">15</option><option value="20" selected>20</option></select></div>
<div class="bm-row"><label for="batchPause">Rest</label>
<select id="batchPause" name="pause"><option value="20">20 min</option><option value="30">30 min</option><option value="60">1 hour</option><option value="custom">Custom…</option><option value="each">Different each…</option></select></div>
</div>
<p id="batchAudience" class="batch-hint"></p>
<div class="bm-row bm-gap"><label id="batchGapLabel">Wait between DMs</label>
<div class="batch-gap-row" role="group" aria-labelledby="batchGapLabel">
  <button type="button" class="batch-gap-btn" data-gap="2">2 min</button>
  <button type="button" class="batch-gap-btn" data-gap="4">4 min</button>
  <button type="button" class="batch-gap-btn" data-gap="6">6 min</button>
  <button type="button" class="batch-gap-btn" data-gap="8">8 min</button>
  <button type="button" class="batch-gap-btn" data-gap="custom">Custom</button>
</div></div>
<div id="batchGapCustom" class="bm-custom" hidden>
  <input id="batchGap" name="gap_value" type="number" min="1" max="600" inputmode="numeric" value="4" aria-label="Custom gap">
  <select id="batchGapUnit" name="gap_unit" aria-label="Gap unit"><option value="60">minutes</option><option value="1">seconds</option></select>
</div>
<small id="batchGapNote" class="batch-hint" hidden>Under 1 minute can get a number restricted by WhatsApp.</small>

<input id="batchPauseCustom" type="number" min="1" max="1440" inputmode="numeric" placeholder="Minutes" aria-label="Custom minutes between batches" hidden>
<div id="batchEachRow" class="bm-row" hidden><label for="batchEach">Rest after each batch (minutes, e.g. 20, 30, 60)</label>
<input id="batchEach" name="each" type="text" inputmode="text" placeholder="20, 30, 60" autocomplete="off"></div>
<div id="batchRandomRow" class="bm-jit" hidden>
  <div><label for="batchJMin">Shorter by up to (s)</label><input id="batchJMin" type="number" min="0" max="300" inputmode="numeric" value="10"></div>
  <div><label for="batchJMax">Longer by up to (s)</label><input id="batchJMax" type="number" min="0" max="600" inputmode="numeric" value="15"></div>
</div>
<div class="bm-chips" id="batchChips">
  <label class="bm-chip"><input type="checkbox" id="batchPoster" checked><span>Poster</span></label>
  <label class="bm-chip"><input type="checkbox" id="batchFollowUp"><span>Follow-up</span></label>
  <label class="bm-chip"><input type="checkbox" id="batchPdf"><span>PDF</span></label>
  <label class="bm-chip"><input type="checkbox" id="batchVideo"><span>Video</span></label>
  <label class="bm-chip"><input type="checkbox" id="batchIncl"><span>Include contacted</span></label>
  <label class="bm-chip"><input type="checkbox" id="batchRandom"><span>Vary gap</span></label>
</div>
<div class="batch-foot">
  <p id="batchPlan" class="batch-plan" role="status" aria-live="polite"></p>
  <div class="donor-form-actions">
    <button type="button" id="batchCancel">Cancel</button>
    <button type="submit" class="primary" id="batchStart">Start sending</button>
  </div>
</div>
</form>`;
  picker.id = 'donorBatchPicker';
  document.body.append(picker);
  let editingJob = null;
  let batchBody = {},
    lastJob = null,
    seenSent = null;
  const waitingToday = (d) => !!d.dm_today && !d.dm_sent;
  /* Phone donor sheet (owner, 2026-12-12; Apple grouped list): name + Done, DM now, [Donated, Amount, Top donor],
     [Name, Greeting, Usually gives, Number], Delete (two taps). The forms are the menu's own; each opens under its row. */
  /* The sheet's closes are counted: a switch that was still saving when Done was tapped must not open it again,
     and a name tap right after a close (a ghost click) is ignored. */
  let sheetSeq = 0,
    sheetClosedAt = 0;
  /* Swipe down to close (owner, 2026-12-15): the grabber strip, the title, or any empty part of a short sheet follows the
     finger; a pull past a third of the sheet (or a quick flick) slides it away, a short pull springs back. No shadow;
     Reduce Motion = no travel. A pull never taps the button it started on. */
  function swipeToClose(sheet, more) {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');
    const put = (dy, ease) => {
      sheet.style.setProperty(
        'transition',
        ease && !reduce.matches ? 'transform 0.2s ease-out' : 'none',
        'important',
      );
      sheet.style.setProperty('transform', 'translateY(' + dy + 'px)', 'important');
      more.style.setProperty('--dp-drag', String(Math.min(1, dy / (sheet.offsetHeight || 1))));
    };
    const clear = () => {
      for (const k of ['transition', 'transform']) sheet.style.removeProperty(k);
      more.style.removeProperty('--dp-drag');
    };
    let st = null;
    const end = (e) => {
      document.removeEventListener('pointermove', move, true);
      document.removeEventListener('pointerup', end, true);
      document.removeEventListener('pointercancel', end, true);
      const was = st;
      st = null;
      if (!was || !was.drag) return;
      const dy = Math.max(0, e.clientY - was.y0);
      const gone =
        e.type !== 'pointercancel' && (dy > sheet.offsetHeight / 3 || (was.vy > 0.6 && dy > 24));
      const stopTap = (ev) => ev.stopPropagation();
      sheet.addEventListener('click', stopTap, { capture: true, once: true });
      setTimeout(() => sheet.removeEventListener('click', stopTap, true), 80);
      if (gone) {
        put(sheet.offsetHeight, true);
        setTimeout(
          () => {
            more.open = false;
            clear();
          },
          reduce.matches ? 0 : 200,
        );
      } else {
        put(0, true);
        setTimeout(clear, reduce.matches ? 0 : 220);
      }
    };
    const move = (e) => {
      if (!st || e.pointerId !== st.id) return;
      const dy = e.clientY - st.y0;
      if (!st.drag) {
        if (Math.abs(dy) < 8) return;
        if (dy < 0) return end(e); // upwards: the sheet's own scroll, not a pull
        st.drag = true;
        try {
          sheet.setPointerCapture(e.pointerId);
        } catch {
          /* a pointer the browser no longer tracks: the document listeners still follow it */
        }
      }
      const dt = e.timeStamp - st.lt;
      if (dt > 0) st.vy = (e.clientY - st.ly) / dt;
      st.ly = e.clientY;
      st.lt = e.timeStamp;
      put(Math.max(0, dy), false);
      e.preventDefault();
    };
    sheet.addEventListener('pointerdown', (e) => {
      if (st || (e.pointerType === 'mouse' && e.button !== 0)) return;
      if (e.target.closest('input, textarea, select, [contenteditable]')) return;
      const handle = e.target.closest('.dp-grab, .dp-sheet-head');
      if (!handle && sheet.scrollTop > 0) return; // reading further down the sheet: it scrolls
      st = { id: e.pointerId, y0: e.clientY, ly: e.clientY, lt: e.timeStamp, vy: 0, drag: false };
      document.addEventListener('pointermove', move, { capture: true, passive: false });
      document.addEventListener('pointerup', end, true);
      document.addEventListener('pointercancel', end, true);
    });
    /* A sheet that fits needs no scrolling, so a finger anywhere on it may pull it down; a long one scrolls
       (the grabber strip and the title still pull it). */
    const fit = () => {
      sheet.style.touchAction = sheet.scrollHeight > sheet.clientHeight + 1 ? 'pan-y' : 'none';
    };
    sheet.addEventListener('toggle', () => requestAnimationFrame(fit), true);
    return fit;
  }
  function phoneMenu(menu, d, p) {
    const cur = () => allDonors.find((x) => x.id === d.id) || d;
    const head = make('div', 'dp-sheet-head');
    p.closeMenu.textContent = 'Done';
    p.closeMenu.setAttribute('aria-label', 'Done');
    p.closeMenu.addEventListener('click', (e) => e.stopPropagation());
    head.append(make('strong', '', d.name), p.closeMenu);
    const dmNow = make('button', 'dp-dm-now', d.dm_sent ? 'DM again' : 'DM now');
    dmNow.type = 'button';
    dmNow.disabled = d.has_number === false;
    if (dmNow.disabled) dmNow.textContent = 'Add a number to DM';
    dmNow.onclick = () => {
      p.more.open = false;
      p.dm.dataset.again = '1'; // asked for in the sheet: no second tap needed
      p.dm.click();
    };
    const toggle = (label, on, act) => {
      const b = make('button', 'dp-switch-row');
      b.type = 'button';
      b.setAttribute('role', 'switch');
      b.setAttribute('aria-checked', String(!!on));
      b.append(make('span', '', label), make('span', 'dp-switch'));
      b.onclick = async () => {
        if (b.disabled) return;
        const seq = sheetSeq; // closed while it saved (Done, swipe, dim area): it must stay closed
        b.disabled = true;
        b.setAttribute('aria-checked', String(b.getAttribute('aria-checked') !== 'true'));
        try {
          await act();
        } finally {
          b.disabled = false;
        }
        requestAnimationFrame(() => {
          if (seq !== sheetSeq) return;
          const again = el('donorRows').querySelector(
            '.donor-row[data-donor-id="' + CSS.escape(d.id) + '"] > .donor-more',
          );
          if (again && !again.open) again.open = true;
        });
      };
      return b;
    };
    const donated = toggle('Donated', d.donated, () => {
      cancelAmount(d.id);
      return change(d.id, { donated: !cur().donated });
    });
    const top = toggle('Top donor', d.top_donor, async () => {
      const c = cur();
      if (c.top_donor) return change(d.id, { top_donor: false });
      if (!c.important) await change(d.id, { important: true });
      return change(d.id, { top_donor: true });
    });
    const volunteer = toggle('Volunteer', d.volunteer, () => toggleVolunteer(d.id));
    if (p.donatedBox.firstChild?.nodeType === 3) p.donatedBox.firstChild.nodeValue = 'Amount';
    const amountInput = p.donatedBox.querySelector('input');
    if (amountInput) amountInput.placeholder = 'Rs';
    const caseGroup = make('div', 'dp-group');
    caseGroup.append(donated, p.donatedBox, top, volunteer);
    /* Giki / Fast / LSE / Top: Move up / Move down, so a name picked in the sheet can still be put in order. The sheet
       stays open (the rows are drawn again) so the donor can be moved more than once. */
    const moves = moveLines(
      d,
      () => {
        const seq = sheetSeq;
        requestAnimationFrame(() => {
          if (seq !== sheetSeq) return;
          const again = el('donorRows').querySelector(
            '.donor-row[data-donor-id="' + CSS.escape(d.id) + '"] > .donor-more',
          );
          if (again && !again.open) again.open = true;
        });
      },
      true,
    );
    if (moves.length) {
      const orderGroup = make('div', 'dp-group');
      orderGroup.append(...moves);
      menu.dataset.orderGroup = '1';
      p.orderGroup = orderGroup;
    }
    const open = (label, value, box) => {
      const det = make('details', 'dp-acc');
      const sum = make('summary', '');
      sum.append(make('span', '', label), make('span', 'dp-val', value));
      det.append(sum, box);
      return det;
    };
    const greet =
      { Brother: 'Bhai', Sister: 'Sister', Neutral: 'Name only' }[d.dm_salutation || 'Brother'] ||
      'Bhai';
    const details = make('div', 'dp-group');
    details.append(
      open('Name', d.name, p.rename),
      open('Uni name', d.uni || 'Add', p.uni),
      open('Greeting', (d.dm_name ? d.dm_name + ' · ' : '') + greet, p.dmProfile),
      open(
        'Usually gives',
        d.normal_amount > 0 ? 'Rs ' + Number(d.normal_amount).toLocaleString('en-PK') : 'Not set',
        p.normal,
      ),
    );
    const numberBox = menu.querySelector(':scope > .donor-normal-box');
    if (numberBox) details.append(open('Number', 'Add', numberBox));
    const remove = p.del.onclick;
    p.del.onclick = (e) => {
      if (p.del.dataset.sure !== '1') {
        p.del.dataset.sure = '1';
        p.del.textContent = 'Tap again to delete';
        setTimeout(() => {
          delete p.del.dataset.sure;
          p.del.textContent = 'Delete donor';
        }, 4000);
        return;
      }
      return remove(e);
    };
    const grab = make('div', 'dp-grab');
    grab.setAttribute('aria-hidden', 'true');
    grab.append(make('span', 'dp-grab-bar'), make('span', 'dp-grab-hint', 'Swipe down to close'));
    menu.classList.add('dp-sheet');
    menu.append(
      grab,
      head,
      dmNow,
      caseGroup,
      ...(p.orderGroup ? [p.orderGroup] : []),
      details,
      p.del,
    );
    menu.fitSwipe = swipeToClose(menu, p.more);
  }
  /* The phone row's To DM today icon: calendar +, calendar ✓ (listed), or ✕ inside the To DM today tab. */
  /* Computer rows (owner, 2026-12-15): a Top button that is always visible, in every tab (the hover chip stays for tablets). */
  function paintTop(btn, d) {
    btn.dataset.on = String(!!d.top_donor);
    btn.textContent = d.top_donor ? 'Top ✓' : '+ Top';
    btn.setAttribute('aria-pressed', String(!!d.top_donor));
    btn.setAttribute(
      'aria-label',
      (d.top_donor ? 'Remove from Top donors: ' : 'Add to Top donors: ') + d.name,
    );
    btn.title = d.top_donor ? 'Remove from Top donors' : 'Add to Top donors';
    btn.onclick = async (e) => {
      e.stopPropagation();
      const now = allDonors.find((x) => x.id === d.id) || d;
      if (now.top_donor) return change(now.id, { top_donor: false });
      if (!now.important) await change(now.id, { important: true });
      await change(now.id, { top_donor: true });
    };
  }
  function paintToday(btn, d) {
    const listed = waitingToday(d),
      off = listed && tab === 'today';
    btn.dataset.on = String(listed);
    const rowEl = btn.closest('.donor-row');
    if (rowEl) rowEl.dataset.today = String(listed);
    btn.innerHTML = off
      ? '<span class="dt-tile dt-x" aria-hidden="true">✕</span>'
      : '<span class="dt-tile" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>' +
        (listed ? '<path d="m9 15.5 2.2 2.2 4-4.4"/>' : '<path d="M12 13v5M9.5 15.5h5"/>') +
        '</svg></span>';
    btn.setAttribute(
      'aria-label',
      (listed ? 'Take off To DM today: ' : 'Add to To DM today: ') + d.name,
    );
    btn.title = listed ? 'Take off To DM today' : 'Add to To DM today';
    btn.onclick = () => {
      const now = allDonors.find((x) => x.id === d.id) || d;
      setToday([now.id], !waitingToday(now));
    };
  }
  /* Only the tapped icons change: outside the To DM today tab the list is not redrawn, so nothing moves or scrolls. */
  function showToday(ids) {
    if (tab === 'today') return applyFilters(); // taking someone off this list removes their row
    quietDraw = true;
    applyFilters();
    quietDraw = false;
    for (const row of el('donorRows').querySelectorAll('.donor-row')) {
      if (!ids.includes(row.dataset.donorId)) continue;
      const d = allDonors.find((x) => x.id === row.dataset.donorId),
        btn = row.querySelector('.donor-today');
      if (d && btn) paintToday(btn, d);
    }
  }
  async function setToday(ids, on) {
    const before = new Map(
      allDonors.filter((d) => ids.includes(d.id)).map((d) => [d.id, d.dm_today]),
    );
    const now = Date.now() / 1000;
    for (const d of allDonors) if (before.has(d.id)) d.dm_today = on ? now : null;
    showToday(ids); // the icon changes at once, under the finger
    try {
      const r = await api('/donors', { action: on ? 'today_add' : 'today_remove', ids });
      for (const d of allDonors) {
        // Keep the server's new version stamp: without it the next Donated / amount edit is refused as stale.
        const fresh = r.rows?.[d.id];
        if (!fresh) continue;
        d.dm_today = fresh.dm_today;
        d.updated_at = fresh.updated_at;
        const seen = confirmedRows.get(d.id);
        if (seen) confirmedRows.set(d.id, { ...seen, ...fresh });
      }
      // The icon already changed under the finger: a note only when someone was skipped.
      if (r.skipped) notice(r.reply || '');
    } catch (e) {
      for (const d of allDonors) if (before.has(d.id)) d.dm_today = before.get(d.id);
      showToday(ids);
      notice(e.message, true);
    }
  }
  function sendToday(per, fresh) {
    const ids = allDonors.filter((d) => waitingToday(d) && d.has_number !== false).map((d) => d.id);
    if (!ids.length)
      return notice(
        "Can't send. These people have no phone number. Tap Add # next to each name to add it.",
        true,
      );
    return send('selected', ids, per, fresh);
  }
  // Giki / Fast / LSE: the people of that tab, the ones on top of the list first, then the ones not contacted yet.
  function sendSchool(school, per, fresh) {
    const again = el('batchIncl').checked;
    const ids = allDonors
      .filter((d) => schoolDm(d, school) && (again || !d.dm_sent))
      .sort(
        (a, b) =>
          pinCmp(a, b) ||
          Number(b.important) - Number(a.important) ||
          Number(!!a.dm_sent) - Number(!!b.dm_sent) ||
          (a.important_order ?? Number.MAX_SAFE_INTEGER) -
            (b.important_order ?? Number.MAX_SAFE_INTEGER) ||
          a.name.localeCompare(b.name),
      )
      .map((d) => d.id);
    if (!ids.length)
      return notice(
        'Nobody to send to: ' + SCHOOLS[school] + ' people with no phone number are left out.',
        true,
      );
    return send('selected', ids, per, fresh);
  }
  // Sorted: everyone with a saved number who has not donated yet (like DM all), in the Sorted order (biggest amount in the name first, no amount last).
  function sendSorted(per, fresh) {
    const again = el('batchIncl').checked;
    const ids = allDonors
      .filter((d) => d.has_number !== false && !d.donated && (again || !d.dm_sent))
      .sort(sortedListCmp)
      .map((d) => d.id);
    if (!ids.length)
      return notice(
        'Nobody to send to: everyone here is already DMed or has no phone number.',
        true,
      );
    return send('selected', ids, per, fresh);
  }
  /* Which list the one DM button sends to. All and Not DMed send to everyone not DMed yet (not Important). */
  function dmScope(t) {
    return t === 'today' || t === 'top' || t === 'sorted' || t in SCHOOLS
      ? t
      : t === 'all' || t === 'not_contacted'
        ? 'not_donated'
        : 'important';
  }
  const inScope = (d, scope) =>
    scope === 'important'
      ? d.important
      : scope === 'top'
        ? d.top_donor
        : scope === 'today'
          ? waitingToday(d)
          : scope === 'not_donated'
            ? !d.donated
            : scope === 'sorted'
              ? d.has_number !== false && !d.donated
              : scope in SCHOOLS
                ? schoolDm(d, scope)
                : true;
  function batchAvailable() {
    const scope = pickerScope,
      incl = el('batchIncl').checked;
    return allDonors.filter((d) => inScope(d, scope) && (incl || !d.dm_sent)).length;
  }
  function batchPauses() {
    const each = (el('batchPause').value === 'each' ? el('batchEach').value : '')
      .split(/[,\s]+/)
      .filter(Boolean)
      .map(Number);
    if (each.length) {
      if (each.some((n) => !Number.isFinite(n) || n < 1 || n > 1440)) return null;
      return each.map((n) => n * 60);
    }
    const v = el('batchPause').value;
    const m = v === 'custom' ? Number(el('batchPauseCustom').value) : Number(v);
    if (!Number.isFinite(m) || m < 1 || m > 1440) return null;
    return [m * 60];
  }
  function paintAudience() {
    const scope = pickerScope;
    el('batchPauseCustom').hidden = el('batchPause').value !== 'custom';
    el('batchEachRow').hidden = el('batchPause').value !== 'each';
    el('batchRandomRow').hidden = !el('batchRandom').checked;
    const free = batchAvailable();
    const hidden = allDonors.filter((d) => inScope(d, scope) && d.dm_sent).length;
    el('batchAudience').textContent = !scope
      ? ''
      : free +
        ' not contacted yet' +
        (!el('batchIncl').checked && hidden
          ? ' · ' + hidden + ' already contacted are left out'
          : '');
    const empty = !!scope && free === 0 && !editingJob;
    el('batchStart').disabled = empty;
    /* The sheet says who it DMs and how many: "DM Giki · 12 people" (a speed-only or running-batch edit keeps its own title). */
    if (scope && !editingJob) {
      const who =
        scope === 'today'
          ? 'today'
          : scope === 'top'
            ? 'Top donors'
            : scope === 'sorted'
              ? 'Sorted'
              : scope in SCHOOLS
                ? SCHOOLS[scope]
                : scope === 'important'
                  ? 'Important'
                  : scope === 'not_donated'
                    ? 'not contacted'
                    : 'all';
      picker.querySelector('h2').textContent =
        'DM ' + who + ' · ' + free + (free === 1 ? ' person' : ' people');
    } else if (editingJob) picker.querySelector('h2').textContent = 'Send DMs';
    const count = Number(el('batchCount').value) || 0,
      per = Math.max(1, Math.min(20, Number(el('batchLimit').value) || 20)),
      gap = gapSecs() / 60 || 4,
      pauses = batchPauses();
    const plan = el('batchPlan');
    if (!scope) {
      plan.textContent = '';
      return;
    }
    if (!count || !pauses) {
      plan.textContent = empty
        ? 'Everyone here was already contacted. Tick “Include already-contacted people” in More options to send again.'
        : !pauses
          ? 'Check the pause between batches.'
          : '';
      return;
    }
    const batches = Math.ceil(count / per);
    let secs = (count - 1) * gap * 60;
    for (let i = 0; i < batches - 1; i++) secs += pauses[Math.min(i, pauses.length - 1)];
    /* No long summary line in the modal: it lives in Start's tooltip. Only warnings show as text. */
    plan.textContent = '';
    el('batchStart').title =
      'Send to ' +
      count +
      (count === 1 ? ' person' : ' people') +
      '. Wait ' +
      gapText(gapSecs()) +
      ' between each. Poster ' +
      (el('batchPoster').checked ? 'on' : 'off') +
      '. Done by about ' +
      clock(new Date(Date.now() + secs * 1000)) +
      (batches > 1 ? ' (' + batches + ' batches, with rests)' : '') +
      '. Runs even if the app is closed.';
  }
  let pickerEpoch = 0;
  /* Gap = number + unit (minutes or seconds). Stored as seconds everywhere else. */
  const gapSecs = () => Number(el('batchGap').value) * Number(el('batchGapUnit').value);
  const gapText = (s) => (s < 60 ? Math.round(s) + ' sec' : s / 60 + ' min');
  function setGap(s) {
    const whole = s % 60 === 0;
    el('batchGapUnit').value = whole ? '60' : '1';
    el('batchGap').value = whole ? s / 60 : s;
    highlightGapBtn();
  }
  async function openBatchPicker(scope) {
    editingJob = null;
    el('batchIncl').disabled = false;
    el('batchFresh').disabled = false;
    const epoch = ++pickerEpoch,
      path = Nav.path();
    pickerScope = scope;
    el('batchFresh').checked = false;
    el('batchResume').hidden = true;
    try {
      lastJob = await api('/donor-delivery');
    } catch (e) {
      lastJob = null;
    }
    if (epoch !== pickerEpoch || path !== Nav.path() || !page.open) return;
    const left = scope && lastJob && lastJob.scope === scope ? lastJob.resumable || 0 : 0;
    el('batchResume').hidden = !left;
    if (left)
      el('batchResumeText').textContent =
        'Your last batch stopped. ' +
        left +
        ' people are still waiting; the ones already sent will be skipped.';
    customGap = false;
    el('batchFollowUp').checked = followUpOn;
    paintDmExtras();
    el('batchPoster').checked = el('donorRowPoster') ? el('donorRowPoster').checked : true;
    setGap(Math.max(5, Math.min(600, Number(el('donorGap').value) || 240)));
    el('batchIncl').checked = false;
    el('batchCount').value = scope ? Math.min(1000, batchAvailable()) || '' : '';
    el('batchCount').disabled = !scope;
    paintAudience();
    highlightGapBtn();
    el('batchStart').textContent = scope ? (left ? 'Continue' : 'Start sending') : 'Save gap';
    picker.showModal();
    el('batchStart').focus({ preventScroll: true });
  }
  el('donorPace').onclick = () => openBatchPicker(null);
  el('batchLimit').oninput = paintAudience;
  el('batchLimit').onchange = paintAudience;
  el('batchCancel').onclick = () => picker.close();
  let customGap = false;
  function highlightGapBtn() {
    const v = String(el('batchGap').value),
      min = el('batchGapUnit').value === '60',
      preset = min && ['2', '4', '6', '8'].includes(v),
      custom = customGap || !preset;
    for (const b of picker.querySelectorAll('.batch-gap-btn'))
      b.setAttribute(
        'aria-pressed',
        String(b.dataset.gap === 'custom' ? custom : !custom && b.dataset.gap === v),
      );
    el('batchGapCustom').hidden = !custom;
    el('batchGapNote').hidden = !(gapSecs() > 0 && gapSecs() < 60);
  }
  for (const b of picker.querySelectorAll('.batch-gap-btn'))
    b.onclick = () => {
      if (b.dataset.gap === 'custom') {
        customGap = true;
        highlightGapBtn();
        el('batchGap').focus();
        el('batchGap').select();
      } else {
        customGap = false;
        el('batchGapUnit').value = '60';
        el('batchGap').value = b.dataset.gap;
        highlightGapBtn();
      }
      paintAudience();
    };
  for (const id of [
    'batchCount',
    'batchGap',
    'batchLimit',
    'batchEach',
    'batchPauseCustom',
    'batchJMin',
    'batchJMax',
  ])
    el(id).oninput =
      id === 'batchGap'
        ? () => {
            highlightGapBtn();
            paintAudience();
          }
        : paintAudience;
  el('batchGapUnit').onchange = () => {
    highlightGapBtn();
    paintAudience();
  };
  el('batchFollowUp').onchange = () => setFollowUp(el('batchFollowUp').checked);
  el('batchPdf').onchange = () => {
    if (editingJob) return; // editing a running batch: the tick is applied with Save, not remembered
    setDmExtra('pdf', el('batchPdf').checked);
  };
  el('batchVideo').onchange = () => {
    if (editingJob) return;
    setDmExtra('video', el('batchVideo').checked);
  };
  el('batchPoster').onchange = () => {
    /* One poster choice for the app: the switch here also sets the single-tap DM poster. */
    if (
      !editingJob &&
      el('donorRowPoster') &&
      el('donorRowPoster').checked !== el('batchPoster').checked
    ) {
      el('donorRowPoster').checked = el('batchPoster').checked;
      el('donorRowPoster').dispatchEvent(new Event('change'));
    }
    paintAudience();
  };
  for (const id of ['batchPause', 'batchRandom', 'batchIncl'])
    el(id).onchange = () => {
      if (id === 'batchIncl' && pickerScope)
        el('batchCount').value = Math.min(1000, batchAvailable()) || '';
      paintAudience();
    };
  el('donorHideSent').onclick = () => {
    hideSent = !hideSent;
    try {
      localStorage.setItem('givelife-hide-contacted', hideSent ? '1' : '0');
    } catch (e) {}
    applyFilters();
  };
  el('donorDeselectAll').onclick = async () => {
    const d = DESELECT[tab];
    if (!d) return;
    const starred = allDonors.filter((x) => (tab === 'today' ? waitingToday(x) : x[d.flag])).length;
    if (!starred || !confirm(d.ask(starred))) return;
    el('donorDeselectAll').disabled = true;
    try {
      notice((await api('/donors', { action: d.action })).reply || '');
      await refresh(true);
    } catch (e) {
      notice(e.message, true);
    } finally {
      el('donorDeselectAll').disabled = false;
    }
  };
  /* Computer (owner, 2026-12-15: "add deselect in top tab and imp"): the same Deselect all as a tool in the title row,
     so it is not buried under ⋯ More. CSS shows it only on a computer and only in tabs that have something to deselect. */
  const deselectTool = make('button', 'donor-deselect-tool', 'Deselect');
  deselectTool.id = 'donorDeselectTool';
  deselectTool.type = 'button';
  deselectTool.hidden = true;
  deselectTool.onclick = () => el('donorDeselectAll').click();
  page.querySelector('.donor-head').append(deselectTool);
  el('donorBatchForm').onsubmit = async (e) => {
    e.preventDefault();
    const secs = gapSecs(),
      per = Number(el('batchLimit').value);
    if (!(secs >= 5 && secs <= 600)) {
      el('batchGap').focus();
      el('batchPlan').textContent = 'Choose a gap from 5 seconds to 10 minutes.';
      return;
    }
    el('donorGap').value = secs;
    el('donorPace').textContent = 'Timer ' + gapText(secs);
    el('donorPace').dataset.gap = gapText(secs);
    if (!pickerScope) {
      picker.close();
      return;
    }
    const count = Number(el('batchCount').value),
      pauses = batchPauses();
    if (!(count >= 1 && count <= 1000) || !(per >= 1 && per <= 20) || !pauses) {
      paintAudience();
      return;
    }
    const body = {
      chunk: per,
      limit: count,
      rests: pauses,
      skip_contacted: !el('batchIncl').checked,
      poster: el('batchPoster').checked,
      pdf: el('batchPdf').checked,
      video: el('batchVideo').checked,
    };
    if (el('batchRandom').checked) {
      const lo = Number(el('batchJMin').value) || 0,
        hi = Number(el('batchJMax').value) || 0;
      body.jitter = { min: -Math.abs(lo), max: Math.abs(hi) };
    }
    if (editingJob) {
      const button = el('batchStart');
      button.disabled = true;
      try {
        await api('/donor-delivery', {
          configure: editingJob,
          settings: {
            gap_seconds: secs,
            chunk: per,
            rests: pauses,
            poster: body.poster,
            pdf: body.pdf,
            video: body.video,
            jitter: body.jitter || null,
            follow_up: el('batchFollowUp').checked,
          },
        });
        editingJob = null;
        picker.close();
        await poll();
      } catch (error) {
        el('batchPlan').textContent = error.message;
      } finally {
        button.disabled = false;
      }
      return;
    }
    batchBody = body;
    picker.close();
    if (pickerScope === 'today') return sendToday(per, el('batchFresh').checked);
    if (pickerScope === 'sorted') return sendSorted(per, el('batchFresh').checked);
    if (pickerScope in SCHOOLS) return sendSchool(pickerScope, per, el('batchFresh').checked);
    send(pickerScope, undefined, per, el('batchFresh').checked);
  };
  let bankRegenerating = false,
    bankGenerationTimer = null;
  const bankSaves = new Set();
  /* One short status. The full reason (with the AI's detail) shows when the status is tapped. */
  function bankGenerationDetail() {
    const g = bankData?.generation;
    return g && g.state !== 'Generating' && g.state !== 'Ready' && g.error ? g.error : '';
  }
  function bankGenerationLabel() {
    const g = bankData?.generation;
    if (!g) return '';
    if (g.state === 'Generating') return `Generating · ${g.ready}/${g.target} saved`;
    if (g.state === 'Ready') return `${g.ready} ready`;
    if (!g.error) return '';
    const missing = Math.max(0, g.target - g.ready);
    return `${g.ready} ready · ${missing} need review ⓘ`;
  }
  function wireStatus(node) {
    const detail = bankGenerationDetail();
    node.title = detail;
    node.tabIndex = detail ? 0 : -1;
    node.onclick = () => {
      if (!detail) return;
      const open = node.dataset.open === '1';
      node.dataset.open = open ? '' : '1';
      node.textContent = open ? bankGenerationLabel() : detail;
    };
    node.onkeydown = (e) =>
      (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), node.onclick());
  }
  function queueBankGenerationPoll() {
    clearTimeout(bankGenerationTimer);
    if (!page.open || tab !== 'messages' || bankData?.generation?.state !== 'Generating') return;
    bankGenerationTimer = setTimeout(async () => {
      try {
        const fresh = await api('/donor-messages');
        if (!page.open || tab !== 'messages') return;
        const changed = JSON.stringify(fresh.generation) !== JSON.stringify(bankData?.generation);
        bankData = fresh;
        const editing = el('donorMessages').querySelector('textarea:not([hidden])');
        if (changed && !editing && !bankEdits.size) showMessages();
        else {
          const state = el('donorMessages').querySelector('.bank-generation-state');
          if (state) state.textContent = bankGenerationLabel();
          syncBankControls();
        }
      } catch (e) {
        const state = el('donorMessages').querySelector('.bank-generation-state');
        if (state)
          state.textContent = 'Connection interrupted. Saved versions are safe; checking again.';
      } finally {
        queueBankGenerationPoll();
      }
    }, 1500);
  }

  /* Leaving Messages keeps what was typed, as Done does on the message page: Back never drops it */
  async function keepBankText() {
    if (!bankData || bankRegenerating) return;
    for (const [id, text] of [...bankEdits]) {
      const item = bankData.items.find((x) => x.id === id);
      if (!item || bankSaves.has(id)) continue;
      if (text.trim() && text !== item.text) {
        try {
          await api('/donor-messages', { id, text });
          item.text = text;
          notice('✓ Message saved.');
        } catch (e) {
          notice(e.message, true);
          continue;
        }
      }
      if (bankEdits.get(id) === text) bankEdits.delete(id);
      keepBankEdits();
    }
  }
  async function showMessages(force = false) {
    const box = el('donorMessages');
    const paint = ++bankPaint;
    if (force && bankLoad) await bankLoad.catch(() => {});
    if (!bankData || force) {
      if (!box.firstElementChild && box.textContent !== 'Loading saved message variants…')
        box.textContent = 'Loading saved message variants…';
      try {
        bankLoad ??= api('/donor-messages')
          .then((fresh) => (bankData = fresh))
          .finally(() => (bankLoad = null));
        await bankLoad;
      } catch (e) {
        if (paint === bankPaint && tab === 'messages' && page.open) box.textContent = e.message;
        return;
      }
    }
    if (paint !== bankPaint || tab !== 'messages' || !page.open) return;
    box.textContent = '';
    const head = make('div', 'bank-heading');
    head.append(
      make('span', '', bankData.items.length + ' wording variants · same facts · editable'),
    );
    const regen = make(
      'button',
      'tool bank-regenerate',
      bankData.items.length > 1 ? 'Regenerate 10' : 'Generate 10 versions',
    );
    regen.onclick = async () => {
      if (bankRegenerating || bankSaves.size) return;
      const master = bankData.items[0];
      if (!master) {
        notice('Save Message 1 before regenerating.', true);
        return;
      }
      if (
        [...bankEdits.keys()].some((id) => id !== master.id) &&
        !confirm('Unsaved edits to other versions will be replaced. Continue?')
      )
        return;
      bankRegenerating = true;
      syncBankControls();
      try {
        // Saving Message 1 first avoids generating from yesterday's hidden origin.
        if (bankEdits.has(master.id)) {
          const text = bankEdits.get(master.id);
          await api('/donor-messages', { id: master.id, text });
          master.text = text;
          bankEdits.delete(master.id);
          keepBankEdits();
        }
        bankData = await api('/donor-messages', { action: 'regenerate' });
        bankEdits.clear();
        keepBankEdits();
        showMessages();
        notice(
          'Generating in the background. Message 1 is preserved; accepted versions save automatically.',
        );
      } catch (e) {
        notice(e.message, true);
        showMessages();
      } finally {
        bankRegenerating = false;
        syncBankControls();
      }
    };
    box.append(head);
    {
      const fuWrap = make('div', 'bank-followup'),
        tabs = make('div', 'bank-subtabs'),
        fuPanel = make('div', 'bank-followup-panel'),
        fuText = make('textarea'),
        fuSave = make('button', 'tool', 'Save follow-up'),
        fuNote = make(
          'small',
          '',
          'Sent as a separate message after the poster DM, only when "Send with follow-up" is ticked. {name} becomes e.g. "Sohaib Bhai".',
        );
      tabs.setAttribute('role', 'tablist');
      tabs.setAttribute('aria-label', 'Message type');
      box.dataset.sub = msgSub;
      for (const [id, label] of [
        ['dm', 'DM messages'],
        ['follow', 'Follow-up'],
      ]) {
        const t = make('button', '', label);
        t.type = 'button';
        t.setAttribute('role', 'tab');
        t.dataset.sub = id;
        t.setAttribute('aria-selected', String(msgSub === id));
        t.onclick = () => {
          msgSub = id;
          box.dataset.sub = id;
          tabs
            .querySelectorAll('button')
            .forEach((x) => x.setAttribute('aria-selected', String(x.dataset.sub === id)));
          if (id === 'follow') fuText.focus({ preventScroll: true });
        };
        tabs.append(t);
      }
      fuSave.type = 'button';
      fuText.name = 'follow_up_text';
      fuText.maxLength = 2000;
      fuText.rows = 4;
      fuText.placeholder = '{name}, please do consider helping.';
      fuText.value = bankData.follow_up || '';
      fuSave.onclick = async () => {
        fuSave.disabled = true;
        try {
          const r = await api('/donor-messages', { action: 'follow_up', text: fuText.value });
          bankData.follow_up = r.follow_up;
          notice(r.reply);
        } catch (e) {
          notice(e.message, true);
        } finally {
          fuSave.disabled = false;
        }
      };
      fuPanel.append(fuText, fuNote, fuSave);
      fuWrap.append(tabs, fuPanel);
      box.prepend(fuWrap);
    }
    const generationState = make('span', 'bank-generation-state', bankGenerationLabel());
    generationState.setAttribute('role', 'status');
    wireStatus(generationState);
    head.append(generationState);
    queueBankGenerationPoll();
    let selected;
    try {
      selected = sessionStorage.getItem('givelife-bank-selected');
    } catch (e) {}
    const savedIndex = bankData.items.findIndex((item) => item.id === selected);
    if (savedIndex >= 0) bankPage = Math.max(bankPage, savedIndex + 1);
    const items = bankData.items.slice(0, bankPage);
    if (!items.some((item) => item.id === selected)) selected = items[0]?.id;
    const currentIndex = bankData.items.findIndex((item) => item.id === selected);
    const mobileTitle = make(
      'strong',
      'bank-current',
      currentIndex < 0
        ? 'Messages'
        : 'Message ' + (currentIndex + 1) + ' of ' + bankData.items.length,
    );
    head.prepend(mobileTitle);
    const info = make('span', 'bank-top-info', 'Edit Message 1 to update all regenerated wordings');
    head.append(info);
    const writeCase = make('button', 'tool bank-write-case', 'Write Case');
    writeCase.type = 'button';
    writeCase.onclick = () => window.CaseWriter?.open();
    head.append(writeCase);
    /* The same PDF / video ticks as the Donors bar and the DM batch: after each DM (poster + caption first).
       They sit right under the message (not in the crowded heading). */
    let extrasBox;
    {
      const box = make('div', 'bank-extras');
      box.setAttribute('role', 'group');
      box.setAttribute('aria-label', 'Also send after each DM');
      box.append(make('span', 'bank-extras-label', 'Also send:'));
      /* The follow-up message after each DM. The Donors bar tick is hidden on phones, so it is here too: one choice,
         the same as the bar and the DM batch. */
      {
        const lab = make('label', 'bm-chip'),
          b = make('input');
        b.type = 'checkbox';
        b.id = 'msgFollowUp';
        b.checked = followUpOn;
        b.onchange = () => setFollowUp(b.checked);
        lab.title = 'Send the saved follow-up message after each DM (write it in Follow-up)';
        lab.append(b, make('span', '', 'Follow-up'));
        box.append(lab);
      }
      for (const kind of ['pdf', 'video']) {
        const lab = make('label', 'bm-chip'),
          b = make('input');
        b.type = 'checkbox';
        b.id = kind === 'pdf' ? 'msgPdf' : 'msgVideo';
        b.checked = dmExtra[kind];
        b.onchange = () => setDmExtra(kind, b.checked);
        lab.append(b, make('span', '', EXTRA_NAME[kind]));
        box.append(lab);
      }
      /* DMs keep their own "Text goes with" and their own after-poster tick (groups and the Giki page keep theirs) */
      const textLine = make('div', 'bank-text');
      textLine.hidden = true;
      textLine.append(make('span', 'bank-text-label', 'Text with:'));
      const textBtns = {};
      for (const [v, label] of [
        ['video', 'Video'],
        ['poster', 'Poster'],
      ]) {
        const t = make('button', 'bm-chip bank-text-b', label);
        t.type = 'button';
        t.id = 'msgTextOn-' + v;
        t.setAttribute('aria-pressed', 'false');
        textBtns[v] = t;
        textLine.append(t);
      }
      const posterLab = make('label', 'bm-chip'),
        posterCb = make('input');
      posterCb.type = 'checkbox';
      posterCb.id = 'msgPosterAfter';
      posterLab.append(posterCb, make('span', '', 'Poster'));
      posterLab.title =
        'The after poster (its own picture, added on the group message), sent after each DM';
      box.insertBefore(posterLab, textLine.parentNode === box ? textLine : null);
      /* The exact order WhatsApp gets for a DM, from the saved files and the ticks (so the owner sees what is sent). */
      const orderLine = make('div', 'bank-order');
      orderLine.id = 'msgOrder';
      orderLine.setAttribute('role', 'status');
      let lastView = null;
      const paintOrder = () => {
        const v = lastView;
        if (!v) return;
        const d = (v.setup && v.setup.dm) || { text_on: 'video', poster: true };
        const hasVideo = !!(v.video && v.video.has);
        const led = d.text_on === 'video' && hasVideo; // the video carries the text
        const pictureOk = v.poster_kind === 'image';
        const steps = [led ? 'Video + text' : 'Poster picture + text'];
        // the files go in the owner's 1st / 2nd / 3rd order (set on the message page)
        for (const k of Array.isArray(v.order) ? v.order : ['poster', 'video', 'pdf']) {
          if (k === 'poster' && d.poster === true && v.poster && v.poster.has)
            steps.push(led ? 'Poster' : '2nd poster');
          if (k === 'video' && dmExtra.video && hasVideo && !led) steps.push('Video');
          if (k === 'pdf' && dmExtra.pdf && v.pdf && v.pdf.has) steps.push('PDF');
        }
        if (followUpOn) steps.push('Follow-up');
        const warn = !led && !pictureOk;
        orderLine.dataset.warn = warn ? '1' : '0';
        orderLine.textContent = warn
          ? 'Nothing will be sent: there is no Poster picture. Upload a picture in Poster.'
          : 'Order:  ' + steps.map((t, i) => i + 1 + '. ' + t).join('   ');
      };
      addEventListener('dm-extras-changed', paintOrder);
      let paintText = (v) => {
        lastView = v || lastView;
        paintOrder();
        const d = (v && v.setup && v.setup.dm) || { text_on: 'video', poster: true };
        textLine.hidden = !(v && v.video && v.video.has); // only matters once a video is attached
        for (const [k, t] of Object.entries(textBtns))
          t.setAttribute('aria-pressed', String(d.text_on === k));
        posterLab.hidden = !(v && v.poster && v.poster.has); // only once the after poster is added
        posterCb.checked = d.poster === true;
      };
      const saveText = async (field, value) => {
        try {
          paintText(
            await api(
              '/group-extras',
              field === 'text_on'
                ? { action: 'text_on', value }
                : { action: 'setup', profile: 'dm', field, value },
            ),
          );
        } catch (e) {
          notice(e.message, true);
        }
      };
      textBtns.video.onclick = () => saveText('text_on', 'video');
      textBtns.poster.onclick = () => saveText('text_on', 'poster');
      posterCb.onchange = () => saveText('poster', posterCb.checked);
      api('/group-extras')
        .then((v) => paintText(v))
        .catch(() => {});
      box.append(textLine, orderLine);
      /* On a phone this whole block is ONE small row ("Send options · Follow-up, PDF, Video") that opens the chips
         above it, so the message keeps its height (the rows used to take two thirds of a short phone screen). The
         chips keep their ids and handlers: they are only moved into a panel. On a computer nothing changes. */
      const panel = make('div', 'bank-extras-panel');
      panel.id = 'msgExtrasPanel';
      panel.append(...box.childNodes);
      const sum = make('button', 'bank-extras-sum');
      sum.type = 'button';
      sum.setAttribute('aria-expanded', 'false');
      sum.setAttribute('aria-controls', 'msgExtrasPanel');
      const paintSum = () => {
        const parts = [];
        if (followUpOn) parts.push('Follow-up');
        if (dmExtra.pdf) parts.push('PDF');
        if (dmExtra.video) parts.push('Video');
        const text =
          !textLine.hidden && textBtns.poster.getAttribute('aria-pressed') === 'true'
            ? 'Poster'
            : 'Video';
        const warn = orderLine.dataset.warn === '1';
        sum.dataset.warn = warn ? '1' : '';
        sum.textContent = '';
        sum.append(
          make('b', '', warn ? '⚠ Send options' : 'Send options'),
          make(
            'span',
            '',
            (parts.length ? 'Also ' + parts.join(', ') : 'Nothing extra') +
              (textLine.hidden ? '' : ' · Text with ' + text),
          ),
          make('i', '', '▾'),
        );
        sum.setAttribute(
          'aria-label',
          'Send options. ' + (warn ? 'Warning. ' : '') + sum.textContent.replace('▾', ''),
        );
      };
      const setOpen = (on) => {
        box.dataset.open = on ? '1' : '0';
        sum.setAttribute('aria-expanded', String(on));
      };
      sum.onclick = () => setOpen(box.dataset.open !== '1');
      document.addEventListener('pointerdown', (e) => {
        if (box.dataset.open === '1' && !box.contains(e.target)) setOpen(false);
      });
      box.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && box.dataset.open === '1') {
          setOpen(false);
          sum.focus();
          e.stopPropagation();
        }
      });
      setOpen(false);
      box.append(sum, panel);
      addEventListener('dm-extras-changed', () => requestAnimationFrame(paintSum));
      const paintTextOrig = paintText;
      paintText = (v) => {
        paintTextOrig(v);
        paintSum();
      };
      paintSum();
      extrasBox = box;
    }
    const grid = make('div', 'bank-workspace'),
      picker = make('nav', 'bank-picker'),
      actions = make('aside', 'bank-actions');
    picker.setAttribute('aria-label', 'Saved DM messages');
    actions.setAttribute('aria-label', 'Message actions');
    picker.append(make('h2', 'bank-picker-title', 'Saved DM versions'));
    for (const [i, item] of items.entries()) {
      const pick = make('button', '', 'Message ' + (i + 1));
      pick.type = 'button';
      pick.setAttribute('aria-pressed', String(item.id === selected));
      pick.dataset.bankId = item.id;
      pick.onclick = () => {
        try {
          sessionStorage.setItem('givelife-bank-selected', item.id);
        } catch (e) {}
        showMessages();
      };
      pick.onkeydown = (e) => {
        const buttons = [...picker.querySelectorAll('[data-bank-id]')],
          index = buttons.indexOf(pick);
        let next;
        if (e.key === 'ArrowDown' || e.key === 'ArrowRight') next = (index + 1) % buttons.length;
        else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft')
          next = (index + buttons.length - 1) % buttons.length;
        else if (e.key === 'Home') next = 0;
        else if (e.key === 'End') next = buttons.length - 1;
        if (next !== undefined) {
          e.preventDefault();
          buttons[next].click();
          [...box.querySelectorAll('[data-bank-id]')]
            .find((b) => b.dataset.bankId === buttons[next].dataset.bankId)
            ?.focus({ preventScroll: true });
        }
      };
      picker.append(pick);
    }
    if (bankPage < bankData.items.length) {
      const more = make('button', 'tool', 'Show 10 more');
      more.onclick = () => {
        bankPage += 10;
        showMessages();
      };
      picker.append(more);
    }
    const index = items.findIndex((item) => item.id === selected),
      item = items[index];
    if (item) {
      const card = make('article', 'bank-message bank-detail'),
        title = make('header', '');
      card.dataset.bankDetail = item.id;
      title.append(make('strong', '', 'Message ' + (index + 1)));
      const preview = make('div', 'bank-preview');
      paintBankPreview(preview, item.text);
      const edit = make('textarea', '');
      edit.value = bankEdits.get(item.id) ?? item.text;
      edit.hidden = !bankEdits.has(item.id);
      preview.hidden = !edit.hidden;
      edit.oninput = () => {
        bankEdits.set(item.id, edit.value);
        keepBankEdits();
      };
      edit.setAttribute('aria-label', 'Edit message ' + (index + 1));
      edit.name = 'message_' + item.id;
      const button = make('button', 'tool', edit.hidden ? 'Edit' : 'Save');
      button.type = 'button';
      button.dataset.bankSaveId = item.id;
      button.onclick = async () => {
        if (bankRegenerating || bankSaves.has(item.id)) return;
        if (edit.hidden) {
          /* The editor looks exactly like the message it replaces: same font, size and spacing. */
          const look = getComputedStyle(preview);
          for (const prop of [
            'font-family',
            'font-size',
            'line-height',
            'letter-spacing',
            'padding',
          ])
            edit.style.setProperty(
              prop,
              // never under 16px: a phone zooms the whole page in when typing in smaller text
              prop === 'font-size'
                ? Math.max(16, parseFloat(look.fontSize) || 16) + 'px'
                : look.getPropertyValue(prop),
              'important',
            );
          edit.hidden = false;
          preview.hidden = true;
          button.textContent = 'Save';
          edit.focus({ preventScroll: true });
        } else {
          const submitted = edit.value;
          bankSaves.add(item.id);
          syncBankControls();
          try {
            await api('/donor-messages', { id: item.id, text: submitted });
            item.text = submitted;
            const latest = bankEdits.get(item.id) ?? edit.value;
            if (latest === submitted) bankEdits.delete(item.id);
            keepBankEdits();
            const active = [...box.querySelectorAll('[data-bank-detail]')].find(
              (node) => node.dataset.bankDetail === item.id,
            );
            if (active && !bankEdits.has(item.id)) {
              active.querySelector('textarea').hidden = true;
              const shown = active.querySelector('.bank-preview');
              shown.hidden = false;
              paintBankPreview(shown, submitted);
            }
            notice(
              bankEdits.has(item.id)
                ? 'Saved. Your newer edits are still unsaved.'
                : 'Message saved.',
            );
          } catch (e) {
            notice(e.message, true);
          } finally {
            bankSaves.delete(item.id);
            syncBankControls();
          }
        }
      };
      actions.append(button);
      for (const [mark, label] of [
        ['*', 'B'],
        ['_', 'I'],
      ]) {
        const f = make('button', 'tool bank-format', label);
        f.type = 'button';
        f.setAttribute('aria-label', mark === '*' ? 'Bold' : 'Italic');
        f.onmousedown = (e) => e.preventDefault();
        f.onclick = () => {
          if (edit.hidden) button.click();
          wrapMark(edit, mark);
          bankEdits.set(item.id, edit.value);
          keepBankEdits();
        };
        actions.append(f);
      }
      const copy = make('button', 'tool bank-copy', 'Copy');
      copy.type = 'button';
      copy.onclick = async () => {
        try {
          await navigator.clipboard.writeText(bankEdits.get(item.id) ?? item.text);
          notice('Message copied.');
        } catch (e) {
          notice('Select the text and copy it.', true);
        }
      };
      actions.append(copy);
      card.append(title, preview, edit);
      grid.append(card);
    }
    if (!item) {
      const empty = make('div', 'donor-empty bank-empty'),
        addBase = make('button', 'primary', 'Add base message');
      addBase.type = 'button';
      addBase.onclick = openBaseMessage;
      empty.append(
        make('p', '', 'No saved messages yet. Add a base message, then generate versions.'),
        addBase,
      );
      grid.append(empty);
    }
    const nav = make('nav', 'bank-pagination');
    nav.setAttribute('aria-label', 'Message navigation');
    const backBottom = make('button', 'bank-back-bottom back-action', '← Back');
    backBottom.type = 'button';
    backBottom.setAttribute('aria-label', 'Back to donors');
    backBottom.onclick = () => selectDonorTab('all');
    const position = bankData.items.findIndex((entry) => entry.id === selected);
    for (const [step, label] of [
      [-1, 'Previous'],
      [1, 'Next'],
    ]) {
      const b = make('button', step === 1 ? 'primary' : '', label);
      b.type = 'button';
      b.dataset.bankNav = step === 1 ? 'next' : 'previous';
      b.setAttribute('aria-label', step === 1 ? 'Next message' : 'Previous message');
      b.disabled = position < 0 || position + step < 0 || position + step >= bankData.items.length;
      b.onclick = () => {
        const target = position + step;
        bankPage = Math.max(bankPage, target + 1);
        try {
          sessionStorage.setItem('givelife-bank-selected', bankData.items[target].id);
        } catch (e) {}
        showMessages();
        [...box.querySelectorAll('[data-bank-nav]')]
          .find((node) => node.dataset.bankNav === b.dataset.bankNav)
          ?.focus({ preventScroll: true });
      };
      if (step === 1) {
        const count = make(
          'span',
          '',
          position < 0 ? '0 / 0' : position + 1 + ' / ' + bankData.items.length,
        );
        count.setAttribute('aria-live', 'polite');
        nav.append(count);
      }
      nav.append(b);
    }
    const baseBtn = make('button', 'tool bank-base', 'Base message');
    baseBtn.type = 'button';
    baseBtn.onclick = openBaseMessage;
    const testBtn = make('button', 'tool bank-test', 'Test');
    testBtn.type = 'button';
    testBtn.onclick = async () => {
      testBtn.disabled = true;
      try {
        const r = await api('/donor-messages', {
          action: 'test',
          poster: singlePosterOn,
          pdf: dmExtra.pdf,
          video: dmExtra.video,
        });
        notice(r.reply);
      } catch (e) {
        notice(e.message, true);
      } finally {
        testBtn.disabled = false;
      }
    };
    // Keep Generate 10 in the visible action area on phones as well as desktop.
    // Progress is derived from the saved backend generation, never a fake timer.
    const regenProgress = make('span', 'bank-regenerate-progress', bankGenerationLabel());
    regenProgress.setAttribute('role', 'status');
    nav.insertBefore(backBottom, nav.firstChild);
    actions.append(baseBtn, testBtn, regen, regenProgress, nav);
    grid.append(actions, picker);
    {
      const cardEl = grid.querySelector('.bank-detail');
      if (cardEl) {
        const arrow = make('button', 'bank-next-arrow', '›');
        arrow.type = 'button';
        arrow.title = 'Next message';
        arrow.setAttribute('aria-label', 'Next message');
        arrow.disabled = position < 0 || position + 1 >= bankData.items.length;
        arrow.onclick = () => box.querySelector('[data-bank-nav=next]')?.click();
        const gen = make('button', 'bank-gen-icon', '↻');
        gen.type = 'button';
        gen.title = 'Regenerate versions';
        gen.setAttribute('aria-label', 'Regenerate versions');
        gen.onclick = () => box.querySelector('.bank-regenerate')?.click();
        cardEl.append(arrow, gen);
      }
    }
    placeBankExtras = () => {
      if (!extrasBox.isConnected && !box.contains(grid)) return;
      const card = grid.querySelector('.bank-detail');
      if (bankExtrasWide.matches) head.append(extrasBox);
      else if (card) card.after(extrasBox);
      else grid.append(extrasBox);
    };
    box.append(grid);
    placeBankExtras();
    syncBankControls();
  }
  function syncBankControls() {
    const box = el('donorMessages');
    const generating = bankData?.generation?.state === 'Generating',
      regenerateDisabled = bankRegenerating || bankSaves.size > 0 || generating;
    for (const b of box.querySelectorAll('.bank-gen-icon')) b.disabled = regenerateDisabled;
    for (const b of box.querySelectorAll('.bank-regenerate')) {
      b.disabled = regenerateDisabled;
      b.textContent = generating
        ? 'Generating 10…'
        : (bankData?.items?.length || 0) > 1
          ? 'Regenerate 10 versions'
          : 'Generate 10 versions';
    }
    const progress = box.querySelector('.bank-regenerate-progress');
    if (progress) progress.textContent = bankGenerationLabel();
    for (const b of box.querySelectorAll('[data-bank-save-id]')) {
      b.disabled = bankRegenerating || bankSaves.has(b.dataset.bankSaveId);
      const input = box.querySelector('.bank-detail textarea');
      if (!input) continue;
      input.disabled = bankRegenerating;
      b.textContent = bankSaves.has(b.dataset.bankSaveId)
        ? 'Saving…'
        : input.hidden
          ? 'Edit'
          : 'Save';
    }
  }
  function paintBankPreview(preview, text) {
    if (window.waFormat)
      preview.innerHTML = window
        .waFormat(text)
        .split('\n')
        .map(
          (line) =>
            '<div class="bank-line' + (line ? '' : ' blank') + '">' + (line || '<br>') + '</div>',
        )
        .join('');
    else preview.textContent = text;
  }
  const api = (path, body) =>
    window.GLAsk(path, body, {
      late: 'Request timed out. The result is not confirmed. Check delivery or saved messages before retrying.',
    });
  let dismissedJob = '';
  try {
    dismissedJob = sessionStorage.getItem('givelife-dismissed-batch') || '';
  } catch (e) {}
  /* A finished batch stays on screen as the small 5/5 chip until the owner hides it; Hide then closes it for good. */
  let closedJob = '',
    terminalKey = '';
  try {
    closedJob = localStorage.getItem('givelife-closed-batch') || '';
  } catch (e) {}
  function dismissBatch(key) {
    dismissedJob = key;
    closedJob = key;
    try {
      sessionStorage.setItem('givelife-dismissed-batch', key);
      localStorage.setItem('givelife-closed-batch', key);
    } catch (e) {}
    el('donorNotice').textContent = '';
    el('donorProgress').hidden = true;
    dmBadge.hidden = true;
    el('donorBatchList').hidden = true;
  }
  function notice(text, error = false, undo) {
    clearTimeout(noticeTimer);
    const n = el('donorNotice');
    n.textContent = '';
    n.dataset.error = error;
    const message = make('span', '', text);
    n.append(message);
    const close = make('button', 'donor-notice-close', '×');
    close.type = 'button';
    close.setAttribute('aria-label', 'Dismiss notification');
    close.onclick = () => {
      n.textContent = '';
    };
    n.append(close);
    if (undo) {
      const b = make('button', '', 'Undo');
      b.onclick = async () => {
        try {
          await api('/donors', { action: 'restore', id: undo });
          await refresh(true);
          notice('Donor restored.');
        } catch (e) {
          notice(e.message, true);
        }
      };
      n.append(b);
    } else if (!error)
      noticeTimer = setTimeout(() => {
        n.textContent = '';
      }, 4000);
  }
  function when(t) {
    if (!t) return 'Not contacted';
    const mins = Math.max(0, Math.floor((Date.now() / 1000 - t) / 60));
    return mins < 1
      ? 'Sent just now'
      : mins < 60
        ? `Sent ${mins}m ago`
        : mins < 1440
          ? `Sent ${Math.floor(mins / 60)}h ago`
          : `Sent ${Math.floor(mins / 1440)}d ago`;
  }
  async function change(id, fields) {
    const donor = allDonors.find((d) => d.id === id);
    if (!donor) return false;
    if (fields.donated === false) {
      cancelAmount(id);
      fields = { ...fields, amount: 0 };
      const control = [...(el('donorRows')?.children || [])]
        .find((n) => n.dataset.donorId === id)
        ?.querySelector('.donor-amount');
      if (control) control.value = '';
    }
    const version = (rowVersions.get(id) || 0) + 1;
    rowVersions.set(id, version);
    Object.assign(donor, fields);
    paintRow(donor);
    updateCounts();
    const previous = rowQueues.get(id) || Promise.resolve();
    const pending = previous
      .catch(() => {})
      .then(() =>
        api('/donors', {
          action: 'update',
          id,
          expected_updated_at: confirmedRows.get(id)?.updated_at,
          ...fields,
        }),
      )
      .then((r) => {
        confirmedRows.set(id, { ...r.donor });
        if (rowVersions.get(id) === version) {
          Object.assign(donor, r.donor);
          paintRow(donor);
          updateCounts();
          // the row leaves a tab it no longer belongs to (e.g. unmarking Donated in the Donated tab)
          if (
            (('important' in fields || 'top_donor' in fields) &&
              ['important', 'top'].includes(tab)) ||
            ('donated' in fields && ['donated', 'not_contacted'].includes(tab)) ||
            ('name' in fields && tab === 'sorted')
          )
            applyFilters();
        }
        return true;
      })
      .catch((e) => {
        if (rowVersions.get(id) === version && confirmedRows.has(id)) {
          Object.assign(donor, confirmedRows.get(id));
          paintRow(donor);
          updateCounts();
        }
        notice(e.message, true);
        return false;
      })
      .finally(() => {
        if (rowQueues.get(id) === pending) rowQueues.delete(id);
      });
    rowQueues.set(id, pending);
    return pending;
  }
  function paintDelivery(row, state) {
    const sent = row.dataset.sent === 'true',
      count = Number(row.dataset.count) || (sent ? 1 : 0),
      pending = ['Requesting', 'Sending'].includes(state);
    /* A confirmed DM stays visible as "DM sent" whatever happens to a later attempt. */
    const confirmed = (sent && !pending) || state === 'Sent',
      check = !confirmed && ['Uncertain', 'Skipped'].includes(state);
    row.dataset.delivery = confirmed ? 'Sent' : state;
    if (confirmed) row.dataset.sent = 'true';
    const button = row.querySelector('.donor-dm');
    if (!button) return;
    if (row.dataset.noNumber === 'true' && !confirmed && !pending) {
      // No number yet: the button stays "Add #" (it opens the number box), never "DM".
      button.textContent = 'Add #';
      button.setAttribute('data-mobile-label', 'Add #');
      button.disabled = false;
      return;
    }
    const times = count > 1 ? ' ×' + count : '';
    button.textContent = pending
      ? '…'
      : confirmed
        ? 'DM sent' + times
        : check
          ? 'Check'
          : state === 'Not sent'
            ? 'Retry'
            : 'DM';
    button.setAttribute('data-mobile-label', confirmed ? 'Sent ✓' + times : button.textContent);
    button.disabled = pending;
    const later =
      sent && ['Uncertain', 'Not sent', 'Skipped'].includes(state)
        ? ' The latest attempt was not confirmed.'
        : '';
    button.title = pending
      ? 'Sending now; waiting for WhatsApp confirmation'
      : confirmed
        ? 'WhatsApp confirmed a DM' +
          (count > 1 ? ' (' + count + ' times)' : '') +
          '.' +
          later +
          ' Click to send again now.'
        : state === 'Skipped'
          ? 'Opted out or blocked. No message was sent.'
          : state === 'Uncertain'
            ? 'Delivery was uncertain. A new click explicitly sends again; no automatic retry.'
            : 'Send saved DM + poster now';
    button.setAttribute(
      'aria-label',
      (pending
        ? 'Sending DM to '
        : confirmed
          ? 'DM sent to '
          : check
            ? 'Check DM status for '
            : 'Send saved DM to ') +
        row.querySelector('.donor-name').textContent +
        (confirmed && !pending ? '. Tap to send again' : ''),
    );
  }
  /* Phone: a long name shrinks (13px down to 11px, never smaller) so the whole name fits on one line. */
  function fitNames(names) {
    // The phone design (< 600px) keeps names at 16px and ends a long one with …
    if (!names.length || !matchMedia('(max-width: 899px)').matches || phoneSheet()) return;
    // All reads first, then all writes: two layouts for the whole batch, never one per name (that was the lag).
    const ratio = (n) => {
      const box = n.parentElement || n;
      return Math.max(
        n.scrollWidth / (n.clientWidth || 1),
        box.scrollWidth / (box.clientWidth || 1),
      );
    };
    const base = parseFloat(getComputedStyle(names[0]).fontSize) || 14;
    const long = names.map((n) => [n, ratio(n)]).filter(([, r]) => r > 1.005);
    for (const [n, r] of long)
      n.style.setProperty(
        'font-size',
        Math.max(11, Math.floor((base / r) * 2) / 2 - 0.5) + 'px',
        'important',
      );
    const still = long.filter(([n]) => ratio(n) > 1.005);
    for (const [n] of still) n.style.setProperty('font-size', '11px', 'important');
  }
  function draw() {
    const normalTotal = allDonors.reduce((s, d) => s + (Number(d.normal_amount) || 0), 0);
    const nt = el('donorNormalTotal');
    if (nt) nt.textContent = 'PKR ' + normalTotal.toLocaleString('en-PK');
    el('donorTotal').textContent = data.counts.all ?? '';
    el('donorTotalAmount').textContent =
      'PKR ' + Number(data.counts.donated_amount || 0).toLocaleString('en-PK');
    const rows = el('donorRows');
    const sig = tab + '|' + el('donorSearch').value + '|' + JSON.stringify(data.items);
    if (rows.children.length && sig === drawSig) return; // identical list (drawn or still being drawn): nothing flickers
    if (quietDraw && rows.children.length) {
      drawSig = sig;
      return;
    }
    // Same tab and search (e.g. a row tapped onto To DM today): redraw in place, never jump to the top.
    const view = tab + '|' + el('donorSearch').value,
      box = el('donorTable'),
      keep =
        view === drawView && rows.children.length && box
          ? { top: box.scrollTop, count: rows.querySelectorAll('.donor-row').length }
          : null;
    dropRows();
    drawView = view;
    drawSig = sig;
    if (!data.items.length) {
      const empty = make('div', 'donor-empty');
      empty.append(
        make(
          'strong',
          '',
          el('donorSearch').value
            ? 'No matching donors'
            : tab === 'important'
              ? 'No Important donors yet'
              : tab === 'today'
                ? 'Nobody for today yet'
                : tab === 'sorted'
                  ? 'No donors yet'
                  : tab in SCHOOLS
                    ? 'Nobody with ' + SCHOOLS[tab] + ' in the name yet'
                    : 'No donors in this tab',
        ),
        make(
          'span',
          '',
          tab === 'important'
            ? 'Tap the star beside a donor in All.'
            : tab === 'today'
              ? phoneSheet()
                ? 'Tap the calendar beside a donor in All.'
                : 'Open ··· beside a donor and choose Add to To DM today.'
              : tab === 'sorted'
                ? 'Add a donor. Write the amount in the name, like Ali 10k, and it sorts by itself.'
                : tab in SCHOOLS
                  ? 'A donor shows here when the word ' + SCHOOLS[tab] + ' is in their name.'
                  : 'Add a donor, import contacts, or try another search.',
        ),
      );
      rows.append(empty);
      return;
    }
    const items = data.items,
      epoch = drawEpoch;
    let next = 0;
    /* Paint the first screenful now. Prepare the following rows as the reader approaches them. */ const paintChunk =
      () => {
        if (epoch !== drawEpoch) return;
        const frag = document.createDocumentFragment();
        for (
          const end = Math.min(
            next + (next ? DRAW_CHUNK : Math.max(FIRST_CHUNK, keep?.count || 0)),
            items.length,
          );
          next < end;
          next++
        ) {
          const d = items[next];
          const row = make('article', 'donor-row');
          row.dataset.donorId = d.id;
          row.dataset.important = !!d.important;
          row.dataset.donated = !!d.donated;
          row.dataset.sent = !!d.dm_sent;
          row.dataset.today = String(waitingToday(d)); // lighter row: picked for To DM today
          row.dataset.count = d.sent_count || 0;
          row.dataset.noNumber = d.has_number === false;
          row.dataset.school = d.school || '';
          const star = make('button', 'donor-star', d.important ? '★' : '☆');
          star.type = 'button';
          star.setAttribute('aria-pressed', !!d.important);
          star.setAttribute(
            'aria-label',
            (d.important
              ? 'Remove star and take off Top donors: '
              : 'Star and add to Top donors: ') + d.name,
          );
          /* The star adds the donor to Top donors, last in the order they were starred (owner, 2026-12-17); starred again, it takes them off both. */
          star.onclick = () =>
            change(
              d.id,
              d.important
                ? { important: false, top_donor: false }
                : { important: true, top_donor: true },
            );
          const ident = make('div', 'donor-identity');
          ident.onclick = (e) => {
            /* Phone and computer (owner, 2026-12-15): a name opens this donor's menu; only the star marks Important.
               A tap on the + Top chip keeps its own job. Tablet keeps the old tap (name = star). */
            if (
              !phoneSheet() &&
              !(redesigned && wideDesk.matches && !page.classList.contains('donor-expanded'))
            )
              return star.click();
            if (e && e.target.closest && e.target.closest('.donor-top-chip')) return;
            if (phoneSheet() && Date.now() - sheetClosedAt < 450) return; // the tap that closed the sheet is not a new tap
            more.open = !more.open || phoneSheet();
          };
          const nameEl = make('div', 'donor-name', d.name);
          nameEl.title = d.name; // a long name is cut with … on a phone: the full name shows on hover / long-press
          paintUni(nameEl, d);
          ident.append(nameEl);
          ident.firstChild.dataset.rank =
            tab === 'top'
              ? d.top_rank || ''
              : tab === 'important'
                ? d.important_rank || ''
                : tab in SCHOOLS && orderable()
                  ? String(next + 1)
                  : '';
          if (tab === 'today') {
            const off = make('button', 'donor-top-chip', 'Today ✓');
            off.type = 'button';
            off.setAttribute('aria-pressed', 'true');
            off.setAttribute('aria-label', 'Take off To DM today: ' + d.name);
            off.onclick = (e) => {
              e.stopPropagation();
              setToday([d.id], false);
            };
            ident.append(off);
          } else {
            const best = make('button', 'donor-top-chip', d.top_donor ? 'Top ✓' : '+ Top');
            best.type = 'button';
            best.setAttribute('aria-pressed', !!d.top_donor);
            best.setAttribute(
              'aria-label',
              (d.top_donor ? 'Remove from Top donors: ' : 'Add to Top donors: ') + d.name,
            );
            best.onclick = async (e) => {
              e.stopPropagation();
              if (d.top_donor) return change(d.id, { top_donor: false });
              if (!d.important) await change(d.id, { important: true });
              await change(d.id, { top_donor: true });
            };
            ident.append(best);
          }
          if (d.normal_amount > 0)
            ident.append(
              make(
                'small',
                'donor-normal-tag',
                'Usually Rs. ' + Number(d.normal_amount).toLocaleString('en-PK'),
              ),
            );
          if (tab === 'top')
            ident.append(
              make(
                'small',
                'donor-known',
                d.known_total
                  ? 'Rs. ' +
                      Number(d.known_total).toLocaleString('en-PK') +
                      (d.activity > 1 ? ' · ' + d.activity + ' records' : '')
                  : 'Unverified',
              ),
            );
          if (d.follow_up_state) {
            row.dataset.fu = d.follow_up_state;
            ident.append(
              make('small', 'donor-fu', 'Follow-up: ' + d.follow_up_state.toLowerCase()),
            );
          }
          ident.title = d.name + ' · ' + when(d.last_sent_at);
          const status = make('button', 'donor-status', d.donated ? 'Donated ✓' : 'Not donated');
          status.type = 'button';
          status.setAttribute('aria-pressed', !!d.donated);
          status.setAttribute(
            'aria-label',
            'Mark ' + d.name + (d.donated ? ' Not donated' : ' Donated'),
          );
          status.onclick = () => {
            cancelAmount(d.id);
            change(d.id, { donated: !d.donated });
          };
          const amount = make('input', 'donor-amount');
          amount.type = 'number';
          amount.name = 'donated_amount';
          amount.autocomplete = 'off';
          amount.inputMode = 'numeric';
          amount.min = '0';
          amount.max = '100000000';
          amount.step = '1';
          amount.value = d.amount || '';
          amount.placeholder = '—';
          amount.setAttribute('aria-label', 'Donated rupees for ' + d.name);
          const saveAmount = () => {
            cancelAmount(d.id);
            const current = allDonors.find((x) => x.id === d.id);
            if (current)
              change(d.id, {
                amount: Number(amount.value),
                donated: Number(amount.value) > 0 || current.donated,
              });
          };
          amount.onchange = saveAmount;
          amount.oninput = () => {
            cancelAmount(d.id);
            amountTimers.set(d.id, setTimeout(saveAmount, 400));
          };
          const dm = make('button', 'donor-dm', 'DM');
          dm.type = 'button';
          dm.setAttribute('aria-label', 'Send saved DM to ' + d.name);
          dm.onclick = () => {
            if (tab === 'donated' && window.DonorThanks?.rowMode())
              return window.DonorThanks.sendOne(d.id);
            /* Phone: a donor already sent to takes a second tap, so a stray tap never DMs twice. */
            if (phoneSheet() && row.dataset.sent === 'true' && dm.dataset.again !== '1') {
              dm.dataset.again = '1';
              dm.setAttribute('data-mobile-label', 'Again?');
              dm.setAttribute('aria-label', 'Tap again to DM ' + d.name + ' again');
              setTimeout(() => {
                if (dm.dataset.again !== '1') return;
                delete dm.dataset.again;
                paintDelivery(row, row.dataset.delivery || 'Sent');
                dm.setAttribute('aria-label', 'Send saved DM to ' + d.name);
              }, 3000);
              return;
            }
            delete dm.dataset.again;
            return send('selected', [d.id]);
          };
          if (d.has_number === false) {
            dm.textContent = 'Add #';
            dm.title = 'Add a number to send DMs';
            dm.setAttribute('aria-label', 'Add a number for ' + d.name);
            dm.onclick = () => {
              more.open = true;
              setTimeout(() => {
                const input = more.querySelector('input[name=donor_phone]');
                const fold = input?.closest('details.dp-acc'); // phone sheet: the Number row opens first
                if (fold) fold.open = true;
                input?.focus();
              }, 0);
            };
          }
          const more = make('details', 'donor-more');
          // Phone sheet: a tap on the dimmed page around it closes it.
          more.addEventListener('click', (e) => {
            if (e.target === more && phoneSheet()) more.open = false;
          });
          const summary = make('summary', '', '···');
          summary.setAttribute('aria-label', 'Manage ' + d.name);
          let menuBuilt = false;
          const buildMenu = () => {
            if (menuBuilt) return;
            menuBuilt = true;
            const menu = make('div', '');
            menu.setAttribute('role', 'group');
            menu.setAttribute('aria-label', 'Options for ' + d.name);
            const closeMenu = make('button', 'donor-menu-close', 'Close ×');
            closeMenu.type = 'button';
            closeMenu.setAttribute('aria-label', 'Close options for ' + d.name);
            closeMenu.onclick = () => {
              more.open = false;
              summary.focus({ preventScroll: true });
            };
            menu.append(closeMenu);
            const rename = make('div', 'donor-normal-box');
            const rlabel = make('label', '', 'Name');
            const rinput = make('input', 'donor-normal');
            rinput.type = 'text';
            rinput.name = 'donor_name';
            rinput.autocomplete = 'off';
            rinput.maxLength = 60;
            rinput.value = d.name;
            rlabel.append(rinput);
            const rsave = make('button', 'donor-normal-save', 'Save name');
            rsave.type = 'button';
            const saveName = async () => {
              if (rsave.disabled) return;
              const n = rinput.value.trim();
              if (!n) {
                notice('Enter a name.', true);
                rinput.focus();
                return;
              }
              if (n !== d.name) {
                rsave.disabled = true;
                const saved = await change(d.id, { name: n });
                rsave.disabled = false;
                if (!saved) return;
              }
              more.open = false;
            };
            rsave.onclick = saveName;
            rinput.onkeydown = (e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                saveName();
              }
            };
            rename.append(rlabel, rsave);
            /* Uni name: the university shown in front of this person's name. A name puts them on the Volunteers tab, a
               blank takes them off it (the server does that in one update). */
            const uniBox = make('div', 'donor-normal-box donor-uni-box');
            const ulabel = make('label', '', 'Uni name');
            const uinput = make('input', 'donor-normal');
            uinput.type = 'text';
            uinput.name = 'donor_uni';
            uinput.autocomplete = 'off';
            uinput.maxLength = 40;
            uinput.placeholder = 'e.g. LUMS · blank = not a volunteer';
            uinput.value = d.uni || '';
            ulabel.append(uinput);
            const usave = make('button', 'donor-normal-save', 'Save Uni');
            usave.type = 'button';
            const saveUni = async () => {
              if (usave.disabled) return;
              const u = uinput.value.trim().replace(/\s+/g, ' ');
              if (u !== (d.uni || '')) {
                usave.disabled = true;
                const saved = await change(d.id, { uni: u, volunteer: !!u });
                usave.disabled = false;
                if (!saved) return;
                if (tab === 'volunteers') applyFilters(); // a cleared Uni leaves this tab at once
              }
              more.open = false;
            };
            usave.onclick = saveUni;
            uinput.onkeydown = (e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                saveUni();
              }
            };
            uniBox.append(ulabel, usave);
            // DM greeting is editable: a name is not proof of someone's gender.
            const dmProfile = make('div', 'donor-normal-box donor-dm-profile');
            const dmNameLabel = make('label', '', 'DM first name');
            const dmFirst = make('input', 'donor-normal');
            dmFirst.type = 'text';
            dmFirst.maxLength = 30;
            dmFirst.value = d.dm_name || '';
            dmFirst.placeholder = 'Name, or blank';
            dmNameLabel.append(dmFirst);
            const dmTitleLabel = make('label', '', 'DM greeting');
            const dmTitle = make('select', 'donor-normal');
            for (const [value, title] of [
              ['Brother', 'Bhai'],
              ['Sister', 'Sister'],
              ['Neutral', 'Name only'],
            ]) {
              const option = make('option', '', title);
              option.value = value;
              dmTitle.append(option);
            }
            dmTitle.value = d.dm_salutation || 'Brother';
            dmTitleLabel.append(dmTitle);
            const dmPreview = make(
              'small',
              '',
              'Suggested from contact name; please correct if needed.',
            );
            const dmSave = make('button', 'donor-normal-save', 'Save DM greeting');
            dmSave.type = 'button';
            dmSave.onclick = async () => {
              const first = dmFirst.value.trim();
              if (first && !/^[A-Za-z][A-Za-z'-]{1,24}$/.test(first)) {
                notice('Enter one simple first name, or leave it blank.', true);
                dmFirst.focus();
                return;
              }
              dmSave.disabled = true;
              const saved = await change(d.id, { dm_name: first, dm_salutation: dmTitle.value });
              dmSave.disabled = false;
              if (saved) more.open = false;
            };
            dmProfile.append(dmNameLabel, dmTitleLabel, dmPreview, dmSave);
            const normal = make('div', 'donor-normal-box');
            const nlabel = make('label', '', 'Usually donates (Rs.)');
            const ninput = make('input', 'donor-normal');
            ninput.type = 'number';
            ninput.name = 'normal_amount';
            ninput.autocomplete = 'off';
            ninput.inputMode = 'numeric';
            ninput.min = '0';
            ninput.max = '100000000';
            ninput.step = '1';
            ninput.value = d.normal_amount || '';
            ninput.placeholder = 'e.g. 500';
            nlabel.append(ninput);
            const nsave = make('button', 'donor-normal-save', 'Save');
            nsave.type = 'button';
            const saveNormal = async () => {
              if (nsave.disabled) return;
              const raw = ninput.value.trim();
              const v = raw === '' ? 0 : Number(raw);
              if (!Number.isFinite(v) || v < 0 || v > 100000000) {
                notice('Enter a valid amount.', true);
                ninput.focus();
                return;
              }
              nsave.disabled = true;
              const saved = await change(d.id, { normal_amount: v });
              nsave.disabled = false;
              if (!saved) {
                ninput.value = raw;
                return;
              }
              notice(
                v
                  ? 'Saved. ' +
                      d.name +
                      ' now gets the line for Rs. ' +
                      v.toLocaleString('en-PK') +
                      '.'
                  : 'Cleared. ' + d.name + ' gets the shared message.',
              );
              more.open = false;
            };
            nsave.onclick = saveNormal;
            ninput.onkeydown = (e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                saveNormal();
              }
            };
            normal.append(nlabel, nsave);
            const del = make('button', 'remove', 'Delete donor');
            del.type = 'button';
            del.onclick = async () => {
              del.disabled = true;
              try {
                await api('/donors', { action: 'delete', id: d.id });
                await refresh(true);
                notice('Removed ' + d.name + '.', false, d.id);
              } catch (e) {
                notice(e.message, true);
              } finally {
                del.disabled = false;
              }
            };
            if (d.has_number === false) {
              const nbox = make('div', 'donor-normal-box');
              const nl = make('label', '', 'Add their number');
              const ni = make('input', 'donor-normal');
              ni.type = 'tel';
              ni.name = 'donor_phone';
              ni.autocomplete = 'off';
              ni.inputMode = 'tel';
              ni.placeholder = '03XX XXXXXXX';
              nl.append(ni);
              const ns = make('button', 'donor-normal-save', 'Save');
              ns.type = 'button';
              const saveNum = async () => {
                try {
                  await api('/donors', { action: 'update', id: d.id, phone: ni.value });
                  await refresh(true);
                  notice('Number saved for ' + d.name + '. You can send DMs now.');
                } catch (e) {
                  notice(e.message, true);
                  ni.focus();
                }
              };
              ns.onclick = saveNum;
              ni.onkeydown = (e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  saveNum();
                }
              };
              nbox.append(nl, ns);
              menu.append(nbox);
            }
            // The compact phone row keeps its amount editor under More.
            const donatedBox = make('label', 'donor-menu-amount', 'Donated amount (PKR)');
            const donatedInput = amount.cloneNode();
            donatedInput.className = 'donor-menu-amount-input';
            donatedInput.setAttribute('aria-label', 'Edit donated rupees for ' + d.name);
            donatedInput.onchange = () => {
              amount.value = donatedInput.value;
              saveAmount();
            };
            donatedBox.append(donatedInput);
            const topInMenu = make(
              'button',
              'donor-menu-top',
              d.top_donor ? 'Remove from Top donors' : 'Add to Top donors',
            );
            topInMenu.type = 'button';
            topInMenu.onclick = () => ident.querySelector('.donor-top-chip').click();
            /* Move to Volunteers from any tab (owner, 2026-12-21): one tap, no Uni name needed. */
            const volInMenu = make(
              'button',
              'donor-menu-volunteer',
              d.volunteer ? 'Remove from Volunteers' : 'Move to Volunteers',
            );
            volInMenu.type = 'button';
            volInMenu.onclick = () => {
              more.open = false;
              toggleVolunteer(d.id);
            };
            const todayInMenu = make(
              'button',
              'donor-menu-today',
              d.dm_today && !d.dm_sent ? 'Take off To DM today' : 'Add to To DM today',
            );
            todayInMenu.type = 'button';
            todayInMenu.onclick = () => {
              more.open = false;
              setToday([d.id], !(d.dm_today && !d.dm_sent));
            };
            if (phoneSheet())
              phoneMenu(menu, d, {
                more,
                closeMenu,
                rename,
                uni: uniBox,
                dmProfile,
                normal,
                donatedBox,
                del,
                dm,
              });
            else {
              /* Computer: the row has no status column, so Donated is one clear line in the name menu. */
              const statusInMenu = make(
                'button',
                'donor-menu-status',
                d.donated ? 'Unmark donated' : 'Mark donated',
              );
              statusInMenu.type = 'button';
              statusInMenu.onclick = () => {
                more.open = false;
                status.click();
              };
              if (redesigned && wideDesk.matches && !page.classList.contains('donor-expanded')) {
                /* Computer menu (owner: "fix menu ui easier"): the person's name on top, four big lines with an icon each,
                   the forms folded under Edit details. Delete is last and red. */
                const IC = {
                  today:
                    '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4M12 13v5M9.5 15.5h5"/>',
                  donated: '<circle cx="12" cy="12" r="9"/><path d="m8 12.5 3 3 5-6"/>',
                  top: '<path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.9z"/>',
                  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
                  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
                  next: '<path d="m9 6 6 6-6 6"/>',
                  vol: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3.5 19c0-3.2 2.4-5.2 5.5-5.2s5.5 2 5.5 5.2M16.5 5.8a3 3 0 0 1 0 5.4M18 14.2c2 .7 3.5 2.4 3.5 4.8"/>',
                  up: '<path d="M12 19V6M6.5 11.5 12 6l5.5 5.5"/>',
                  down: '<path d="M12 5v13M6.5 12.5 12 18l5.5-5.5"/>',
                };
                const line = (btn, icon, extra = '') => {
                  const words = btn.textContent;
                  btn.classList.add('dm-act');
                  btn.textContent = '';
                  btn.insertAdjacentHTML(
                    'afterbegin',
                    '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
                      icon +
                      '</svg>',
                  );
                  const s = document.createElement('span');
                  s.textContent = words;
                  btn.append(s);
                  if (extra)
                    btn.insertAdjacentHTML(
                      'beforeend',
                      '<svg class="dm-chev" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
                        extra +
                        '</svg>',
                    );
                  return s;
                };
                menu.className = 'dm-menu';
                const head = make('div', 'dm-menu-head');
                head.append(make('strong', 'dm-menu-title', d.name), closeMenu);
                menu.prepend(head);
                const group = make('div', 'dm-group');
                line(todayInMenu, IC.today);
                line(statusInMenu, IC.donated);
                line(topInMenu, IC.top);
                line(volInMenu, IC.vol);
                group.append(todayInMenu, statusInMenu, topInMenu, volInMenu);
                /* Giki / Fast / LSE / Top: move this donor up or down the list (the same order as the ≡ drag). */
                for (const mv of moveLines(d, () => (more.open = false))) {
                  line(mv, mv.dataset.move === 'up' ? IC.up : IC.down);
                  group.append(mv);
                }
                const editBtn = make('button', 'dm-act donor-menu-edit-toggle', 'Edit details');
                editBtn.type = 'button';
                editBtn.setAttribute('aria-expanded', 'false');
                const editWords = line(editBtn, IC.edit, IC.next);
                const edit = make('div', 'dm-edit');
                edit.hidden = true;
                edit.append(rename, uniBox, dmProfile, normal, donatedBox);
                editBtn.onclick = () => {
                  edit.hidden = !edit.hidden;
                  editBtn.setAttribute('aria-expanded', String(!edit.hidden));
                  editWords.textContent = edit.hidden ? 'Edit details' : 'Hide details';
                  editBtn.classList.toggle('open', !edit.hidden);
                  if (!edit.hidden) edit.scrollIntoView({ block: 'nearest' });
                };
                const gEdit = make('div', 'dm-group');
                gEdit.append(editBtn, edit);
                line(del, IC.trash);
                const gDel = make('div', 'dm-group');
                gDel.append(del);
                menu.append(group, gEdit, gDel);
                /* a tap on the dimmed area outside the box closes it */
                more.addEventListener('click', (e) => {
                  if (e.target === more) more.open = false;
                });
              } else
                menu.append(
                  todayInMenu,
                  rename,
                  uniBox,
                  dmProfile,
                  normal,
                  donatedBox,
                  topInMenu,
                  volInMenu,
                  ...moveLines(d, () => (more.open = false)),
                  del,
                );
            }
            more.append(menu);
          };
          more.ontoggle = () => {
            if (!more.open) {
              sheetSeq++;
              sheetClosedAt = Date.now();
              return;
            }
            // A phone-sized bottom sheet should never stack on another donor's sheet.
            for (const other of rows.querySelectorAll('.donor-more[open]'))
              if (other !== more) other.open = false;
            buildMenu();
            requestAnimationFrame(() => more.querySelector(':scope > .dp-sheet')?.fitSwipe?.());
            /* Desktop: the menu never runs off the bottom of the screen; it scrolls inside instead. */
            requestAnimationFrame(() => {
              const m = more.querySelector(':scope > div');
              if (!m || !more.open || innerWidth <= 560) return;
              m.style.maxHeight = '';
              const top = m.getBoundingClientRect().top;
              m.style.maxHeight = Math.max(200, innerHeight - Math.max(top, 8) - 8) + 'px';
              m.style.overflowY = 'auto';
            });
          };
          more.append(summary);
          /* Phone only (CSS hides it on a computer): one small icon on the row adds / takes off To DM today. */
          const todayBtn = make('button', 'donor-today');
          todayBtn.type = 'button';
          paintToday(todayBtn, d);
          const topBtn = make('button', 'donor-top-btn');
          topBtn.type = 'button';
          paintTop(topBtn, d);
          row.append(star, ident, dm, status, amount, todayBtn, topBtn, more);
          if (orderable()) {
            /* Top donors and the Giki / Fast / LSE tabs (not while searching): ≡ at the far right, hold and drag */
            const grip = make('button', 'gl-grip donor-grip');
            grip.type = 'button';
            grip.title = 'Drag to change the order';
            grip.setAttribute('aria-label', 'Move ' + d.name + ' (drag, or the arrow keys)');
            grip.append(icon('grip'));
            row.dataset.sort = '1';
            row.append(grip);
          }
          frag.append(row);
          paintDelivery(row, d.delivery || 'Not contacted');
        }
        const added = [...frag.querySelectorAll('.donor-name')];
        rows.append(frag);
        fitNames(added);
        if (next < items.length && page.open) moreOnScroll(rows, paintChunk);
      };
    paintChunk();
    if (keep) box.scrollTop = keep.top;
  }
  async function refresh(force = false) {
    try {
      if (loadPromise) await loadPromise;
      if (!loaded || force) {
        loadPromise ??= (async () => {
          const fresh = await api('/donors?tab=all');
          allDonors = (fresh.items || []).map((row) => {
            const confirmed = confirmedRows.get(row.id);
            // A GET started before an edit can arrive after its save response.
            const latest = confirmed?.updated_at > row.updated_at ? confirmed : row;
            confirmedRows.set(row.id, { ...latest });
            const pending = rowQueues.has(row.id) && allDonors.find((d) => d.id === row.id);
            return pending || { ...latest };
          });
          loaded = true;
          delete page.dataset.stale;
          try {
            localStorage.setItem(LIST_KEY, JSON.stringify(fresh.items || []));
          } catch (e) {} // full or private: the list still comes from the server
        })().finally(() => (loadPromise = null));
        await loadPromise;
      }
    } catch (e) {
      notice(e.message, true);
      return;
    }
    if (tab === 'messages' && bankData) {
      updateCounts();
      return;
    }
    applyFilters();
  }
  /* Changing data-panel restyles every donor row (many rules start with #donorsPage[data-panel]).
     The new tab redraws its rows anyway, so drop the old ones first: a tab switch no longer restyles hundreds of rows. */
  let rowsWatch = null;
  function moreOnScroll(rows, paint) {
    rowsWatch?.disconnect();
    const mark = make('div', 'donor-rows-more');
    mark.setAttribute('aria-hidden', 'true');
    rows.append(mark);
    const watch = new IntersectionObserver(
      (seen) => {
        if (!mark.isConnected || !seen.some((e) => e.isIntersecting)) return;
        watch.disconnect();
        mark.remove();
        paint();
      },
      { root: el('donorTable'), rootMargin: '0px 0px 760px 0px' },
    );
    rowsWatch = watch;
    watch.observe(mark);
  }
  function dropRows() {
    drawEpoch++; // stop any rows still being drawn
    rowsWatch?.disconnect();
    drawSig = '';
    el('donorRows').textContent = '';
  }
  function setPanel(t) {
    if (page.dataset.panel === t) return;
    dropRows();
    page.dataset.panel = t;
  }
  // Esc closes the dialog without close(): drop the rows first there too (closing restyles every row).
  page.addEventListener('cancel', dropRows);
  const TABS = [
    'all',
    'important',
    'top',
    ...Object.keys(SCHOOLS),
    'sorted',
    'donated',
    'not_contacted',
    'today',
    'volunteers',
    'messages',
  ];
  const tabStrip = page.querySelector('.donor-tabs');
  let tabReveal = null;
  let tabGesture = 0;
  function revealSelectedTab() {
    tabReveal?.disconnect();
    const selected = tabStrip.querySelector('[aria-selected="true"]');
    if (!page.open || !selected) return;
    // Observe after layout instead of forcing a reflow while the new list is being built.
    const watch = new IntersectionObserver(
      ([{ boundingClientRect: box, rootBounds: strip }]) => {
        watch.disconnect();
        if (tabReveal !== watch || !page.open || !strip?.width || !box.width) return;
        const currentLeft = tabStrip.scrollLeft;
        const maxLeft = tabStrip.scrollWidth - tabStrip.clientWidth;
        const center = currentLeft + box.left - strip.left + (box.width - strip.width) / 2;
        const targetLeft = Math.min(maxLeft, Math.max(0, center));
        if (Math.abs(targetLeft - currentLeft) > 1)
          tabStrip.scrollTo({
            left: targetLeft,
            behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
          });
      },
      { root: tabStrip },
    );
    tabReveal = watch;
    watch.observe(selected);
  }
  for (const type of ['pointerdown', 'wheel', 'touchstart'])
    tabStrip.addEventListener(
      type,
      () => {
        tabGesture++;
        tabReveal?.disconnect();
        tabReveal = null;
      },
      { passive: true },
    );

  // A mouse has no sideways swipe: the wheel slides the tab row when it is wider than its box.
  tabStrip.addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
      if (tabStrip.scrollWidth <= tabStrip.clientWidth) return;
      e.preventDefault();
      tabStrip.scrollBy({ left: e.deltaY, behavior: 'instant' });
    },
    { passive: false },
  );

  function showSelectedTab() {
    /* The donors page Volunteers tab is a normal list: it uses the list panel (the old screen's styles key on "volunteers"). */
    setPanel(tab === 'volunteers' && !GIKI ? 'all' : tab);
    for (const b of page.querySelectorAll('[data-tab]')) {
      const selected = String(tab === b.dataset.tab);
      if (b.getAttribute('aria-selected') !== selected) b.setAttribute('aria-selected', selected);
      // setAttribute (only on change), not .tabIndex: the property forces a synchronous style recalc per tab.
      const ti = b.dataset.tab === 'messages' || tab === b.dataset.tab ? '0' : '-1';
      if (b.getAttribute('tabindex') !== ti) b.setAttribute('tabindex', ti);
    }
    const hideTable = tab === 'messages' || onVolScreen();
    el('donorTable').toggleAttribute('hidden', hideTable);
    el('donorFollowUpOpt')?.toggleAttribute('hidden', hideTable);
    el('donorMessages').toggleAttribute('hidden', tab !== 'messages');
    el('donorVolunteers').toggleAttribute('hidden', !onVolScreen());
    if (tab === 'messages' && !el('donorMessages').textContent)
      el('donorMessages').textContent = 'Loading saved message variants…';
  }
  const LIST_KEY = 'givelife-donor-list';
  async function open() {
    loadVolunteers();
    syncDmExtras();
    showSelectedTab();
    if (!page.open) page.showModal();
    const gesture = tabGesture;
    Nav.go('donors/' + tab);
    el('donorMainBottom').focus({ preventScroll: true });
    if (!loaded && !allDonors.length) {
      /* The list this phone saw last shows at once (owner, 2026-12-22: the page was empty while it loaded); the fresh
         one replaces it. Until then the DM buttons rest: who was DMed can have changed. */
      try {
        allDonors = JSON.parse(localStorage.getItem(LIST_KEY) || '[]');
      } catch (e) {}
      if (!Array.isArray(allDonors)) allDonors = [];
      page.dataset.stale = '1';
    }
    if (loaded || allDonors.length) applyFilters();
    else {
      updateCounts(); // the tabs have their short names from the first moment
      el('donorRows').replaceChildren(make('div', 'donor-empty', 'Loading donors…'));
    }
    await refresh(true);
    if (page.open && gesture === tabGesture) revealSelectedTab();
    await poll();
  }
  let closedByCode = 0; // closes started by our own code (see the 'close' listener below)
  function close() {
    dropRows(); // the page closes at once (no fade-out), so emptying the list is never seen
    if (page.open) {
      closedByCode++;
      page.close();
    }
    Nav.leave('donors');
    clearTimeout(pollTimer);
    launch.focus({ preventScroll: true });
  }
  /* The address decides which tab shows, so a refresh or the Back button returns to the same place. */
  function show(name) {
    if (name === 'not_donated') name = 'not_contacted';
    const next = TABS.includes(name) ? name : 'all';
    if (next !== tab) {
      if (tab === 'messages') void keepBankText(); // the phone's Back leaves Messages this way
      tab = next;
      try {
        sessionStorage.setItem('givelife-donor-tab', tab);
      } catch (e) {}
    }
    return page.open ? (applyFilters(), undefined) : open();
  }
  function hide() {
    clearTimeout(pollTimer);
    if (page.open) (dropRows(), closedByCode++, page.close());
  }
  /* The phone Back gesture or Esc can close Donors itself; the address must follow (no dead Back).
     'close' arrives a moment after close(). When our own code closed the page (Back, the arrow button) the address
     has already been dealt with, so a late event must not step the history again; only a close the browser did
     itself (the Esc key) needs Nav.leave here. */
  page.addEventListener('close', () => {
    clearTimeout(pollTimer);
    if (!page.open) {
      // left: what was typed in a donor message is kept, and the next visit shows the whole list, not an old search
      void keepBankText();
      el('donorSearch').value = '';
      try {
        sessionStorage.setItem('givelife-donor-search', '');
      } catch (e) {}
    }
    if (closedByCode > 0) return void closedByCode--;
    if (typeof Nav !== 'undefined') Nav.leave('donors');
  });
  /* the first donor DM of a new case: its message is shown once, as donors get it (case-setup.js; not on Giki pages) */
  const firstLook = async () => !window.CaseSetup || window.CaseSetup.look();
  async function send(scope, ids, limit = 20, fresh = false) {
    if (sendPending || !(await firstLook())) return;
    sendPending = true;
    document.activeElement?.blur();
    const selected = [...el('donorRows').children].filter((row) =>
      ids?.includes(row.dataset.donorId),
    );
    selected.forEach((row) => paintDelivery(row, 'Requesting'));
    page.querySelectorAll('.send-important,.send-donors').forEach((b) => (b.disabled = true));
    try {
      if (scope === 'selected' && ids.length === 1) {
        const result = await api('/donor-send', {
          id: ids[0],
          request_id: requestId(),
          poster: singlePosterOn,
          ...(followUpOn ? { follow_up: true } : {}),
          ...(dmExtra.pdf ? { pdf: true } : {}),
          ...(dmExtra.video ? { video: true } : {}),
        });
        if (result.extras && result.extras !== 'Sent')
          notice('PDF / video: ' + result.extras + '. Check WhatsApp before resending.', true);
        if (result.follow_up && result.follow_up !== 'Sent')
          notice(
            'Follow-up ' + result.follow_up.toLowerCase() + '. Check WhatsApp before resending.',
            true,
          );
        if (result.code === 'SUCCESS') {
          const mine = allDonors.find((x) => x.id === ids[0]);
          if (mine) {
            mine.dm_sent = true;
            mine.sent_count = (mine.sent_count || 0) + 1;
          }
        }
        await refresh(true);
        selected.forEach((row) =>
          paintDelivery(row, result.code === 'SUCCESS' ? 'Sent' : 'Uncertain'),
        );
        if (result.code !== 'SUCCESS') notice(result.reply, true);
        return;
      }
      const gap = Number(el('donorGap').value);
      if (!Number.isFinite(gap) || gap < 5 || gap > 600)
        throw Error('Choose a gap from 5 seconds to 10 minutes.');
      await api('/donor-delivery', {
        scope,
        ids,
        ...(scope === 'selected' && ids.length === 1 ? { limit } : batchBody),
        gap_seconds: gap,
        request_id: requestId(),
        poster: batchBody.poster !== false,
        ...(followUpOn ? { follow_up: true } : {}),
        ...(fresh ? { fresh: true } : {}),
      });
      selected.forEach((row) => paintDelivery(row, 'Sending'));
      await poll();
    } catch (e) {
      if (scope === 'selected' && ids.length === 1) await refresh();
      selected.forEach((row) =>
        paintDelivery(
          row,
          data.items.find((d) => d.id === row.dataset.donorId)?.delivery || 'Not sent',
        ),
      );
      notice(e.message, true);
    } finally {
      sendPending = false;
      page.querySelectorAll('.send-important,.send-donors').forEach((b) => (b.disabled = false));
    }
  }
  function paintBatchList(j) {
    const box = el('donorBatchList');
    const done = (j.receipts || []).filter((r) => r.state === 'Sent'),
      other = (j.receipts || []).filter((r) => r.state !== 'Sent'),
      next = j.waiting || [];
    box.hidden = j.state === 'Idle' || !(done.length || other.length || next.length);
    if (box.hidden) return;
    const fill = (id, items, fmt) => {
      const ol = el(id);
      ol.textContent = '';
      for (const x of items.slice(0, 100)) {
        const li = document.createElement('li');
        li.textContent = fmt(x);
        ol.append(li);
      }
      if (!items.length) {
        const li = document.createElement('li');
        li.className = 'none';
        li.textContent = 'Nobody yet';
        ol.append(li);
      }
    };
    fill(
      'batchSent',
      done,
      (r) =>
        r.name +
        (r.time ? ' · ' + clock(new Date(r.time * 1000)) : '') +
        (r.follow_up ? ' · follow-up: ' + r.follow_up.toLowerCase() : ''),
    );
    fill('batchNext', next, (n) => n);
    const nb = j.next_batch_at
      ? ' · next batch ' +
        (j.batch || '') +
        (j.batches ? ' of ' + j.batches : '') +
        ' at ' +
        clock(new Date(j.next_batch_at * 1000)) +
        (j.next_batch_size ? ' (' + j.next_batch_size + ' people)' : '')
      : '';
    el('donorBatchSummary').textContent =
      '✓ ' +
      (j.sent ?? done.length) +
      ' sent · ' +
      (j.pending ?? next.length) +
      ' pending · ' +
      (j.failed || other.length) +
      ' failed' +
      nb;
    el('batchOther').textContent = other.length
      ? 'Not sent or not confirmed: ' +
        other
          .map((r) => r.name + ' (' + r.state.replace('Skipped: ', 'skipped, ').toLowerCase() + ')')
          .join('; ') +
        '. Check these in WhatsApp.'
      : '';
    el('batchOther').hidden = !other.length;
  }
  let autoNote = '',
    tableRight = 0;
  function paintAuto(a) {
    if (!a || !el('donorAuto')) return;
    if (autoOn && !a.enabled && a.note && a.note !== autoNote)
      notice(a.note, /^Auto (paused|stopped)/.test(a.note));
    autoNote = a.note || '';
    autoOn = !!a.enabled;
    el('donorAuto').checked = autoOn;
    el('donorAuto').parentNode.title = (a.plan || '') + (a.note ? ' · ' + a.note : '');
  }
  async function poll() {
    clearTimeout(pollTimer);
    if (!page.open) return;
    try {
      const j = await api('/donor-delivery');
      paintDMControl(j);
      paintAuto(j.auto);
      const active = ['Starting', 'Sending', 'Waiting'].includes(j.state);
      el('donorProgress').hidden = j.state === 'Idle';
      el('donorProgress').dataset.active = active;
      el('donorProgress').dataset.error = !!j.error || j.state === 'Nothing sent';
      paintBatchList(j);
      el('donorStop').hidden = !active;
      lastJob = j;
      el('donorContinue').hidden =
        active ||
        !(
          j.resumable > 0 && ['all', 'important', 'top', 'donated', 'not_donated'].includes(j.scope)
        );
      if (!el('donorContinue').hidden)
        el('donorContinue').textContent = 'Restart (' + j.resumable + ' left)';
      /* Whole-audience total from the donor list itself, so it stays right after an app restart. */
      const inScope = allDonors.filter((d) =>
          j.scope === 'top'
            ? d.top_donor
            : j.scope === 'important'
              ? d.important
              : j.scope === 'all'
                ? true
                : j.scope === 'not_donated'
                  ? !d.donated
                  : false,
        ),
        /* The count sits outside the list box, in the free space on the right; with no room it joins the green line. */
        shellBox = { right: tableRight || el('donorTable').getBoundingClientRect().right },
        phone = innerWidth - shellBox.right < 190;
      dmBadge.hidden = phone || !active || !inScope.length;
      dmBadge.style.left = Math.round(shellBox.right + 18) + 'px';
      if (!dmBadge.hidden) {
        dmBadge.textContent = '';
        dmBadge.append(
          make('strong', '', inScope.filter((d) => d.dm_sent).length + ' / ' + inScope.length),
          make('small', '', 'DMed'),
        );
      }
      /* The plan at a glance: batches, rest between batches, gap between messages. */
      {
        const facts = el('donorProgressFacts'),
          mins = (sec) => {
            const m = Math.round((Number(sec) || 0) / 60);
            return m >= 60 && m % 60 === 0 ? m / 60 + ' hr' : m + ' min';
          },
          rests = (
            j.rests && j.rests.length ? j.rests : j.rest_seconds ? [j.rest_seconds] : []
          ).map(mins),
          items = [];
        /* After a restart the batch number can pass the planned count; never show "4 of 2". */
        if (j.batches) {
          const now = Number(j.batch) || 0,
            of = Math.max(Number(j.batches) || 0, now);
          items.push(['Batches', (now ? now + ' of ' : '') + of]);
        }
        if (j.chunk) items.push(['Per batch', j.chunk + ' people']);
        if (j.batches > 1 && rests.length)
          items.push(['Rest between batches', [...new Set(rests)].join(' / ')]);
        if (j.gap_seconds)
          items.push([
            'Gap between messages',
            j.gap_seconds < 60 ? gapText(j.gap_seconds) : mins(j.gap_seconds),
          ]);
        facts.textContent = '';
        if (items.length) {
          const short = {
            Batches: 'batch',
            'Per batch': 'per batch',
            'Rest between batches': 'rest',
            'Gap between messages': 'gap',
          };
          facts.append(
            make(
              'small',
              'dp-plan',
              items
                .map(([k, v]) =>
                  k === 'Batches'
                    ? 'Batch ' + v
                    : k === 'Per batch'
                      ? v.replace(' people', '') + ' per batch'
                      : short[k] + ' ' + v,
                )
                .join(' · '),
            ),
          );
        }
        facts.hidden = !items.length;
      }
      el('donorProgress').querySelector('span').textContent =
        `${j.state}: ${(j.previous_sent || 0) + (j.sent || 0)} of ${j.original_total || j.total || 0} sent` +
        ` · ${j.pending ?? Math.max(0, (j.total || 0) - (j.sent || 0) - (j.skipped || 0) - (j.failed || 0))} left` +
        (j.failed ? ` · ${j.failed} not confirmed` : '') +
        (j.skipped ? ' · ' + j.skipped + ' skipped' : '') +
        (j.current ? ' · ' + j.current : '') +
        (j.next_at ? ' · ' + Math.max(0, Math.ceil(j.next_at - Date.now() / 1000)) + 's' : '') +
        (j.next_batch_at
          ? ' · next batch ' +
            (j.batch || '') +
            (j.batches ? '/' + j.batches : '') +
            ' at ' +
            clock(new Date(j.next_batch_at * 1000))
          : '') +
        (j.error ? ' · ' + j.error : '');
      if (!active && j.error && !j.sent) {
        el('donorBatchList').open = false;
      }
      const terminal = !active && j.state !== 'Idle';
      const jobKey = JSON.stringify([j.id, j.updated_at, j.state, j.sent, j.error, j.receipts]);
      terminalKey = terminal ? jobKey : '';
      if (terminal) {
        el('donorProgress').hidden = jobKey === closedJob;
        el('donorBatchList').hidden = true;
        if (jobKey !== dismissedJob) {
          /* An app update restarts the server mid-batch; the batch continues by itself, so this is news, not an error. */
          const restarting = /Starting again by itself/.test(j.error || '');
          const failed = !restarting && (!!j.error || !!j.failed || j.state === 'Nothing sent');
          const reason = (j.receipts || []).find((r) => r.state?.startsWith('Skipped: '));
          const text = restarting
            ? 'The app was updated, so sending restarted. It continues by itself ' +
              (j.sent ? '(' + j.sent + ' already sent, not repeated).' : '(nobody is sent twice).')
            : failed
              ? 'Not sent' +
                (j.sent ? ' to everyone' : '') +
                '. ' +
                (reason
                  ? reason.name + ': ' + reason.state.slice(9)
                  : j.error || 'Check delivery results.')
              : '';
          /* A finished batch is shown by the progress bar (sent / total); no extra pop-up for it. */
          if (text) {
            notice(text, failed);
            el('donorNotice').querySelector('.donor-notice-close').onclick = () =>
              dismissBatch(jobKey);
          }
          dismissedJob = jobKey;
        }
      } else if (active) {
        el('donorNotice').textContent = '';
      }
      el('donorProgress').querySelector('span').title = 'Tap to see who was sent and who is next';
      /* Folded away, the bar is one small chip: sent / total (e.g. 5/20). */
      {
        const shown = (j.previous_sent || 0) + (j.sent || 0),
          whole = j.original_total || j.total || 0;
        el('donorProgressShow').textContent = '⌃ ' + shown + '/' + whole;
        el('donorProgressShow').setAttribute(
          'aria-label',
          'Show sending details: ' + shown + ' of ' + whole + ' sent',
        );
      }
      if (!active && j.state !== 'Idle') await refresh(true);
      if (active && seenSent !== null && j.sent !== seenSent) await refresh(true);
      seenSent = j.sent || 0;
      if (j.receipts?.length) {
        const rows = new Map(
          [...el('donorRows').children].map((row) => [row.dataset.donorId, row]),
        );
        const deliveries = new Map(data.items.map((d) => [d.id, d.delivery]));
        for (const receipt of j.receipts) {
          const row = rows.get(receipt.id);
          if (!row) continue;
          const state =
            deliveries.get(receipt.id) === 'Sent'
              ? 'Sent'
              : receipt.state?.startsWith('Skipped')
                ? 'Skipped'
                : receipt.state;
          if (row.dataset.delivery !== state) paintDelivery(row, state);
        }
      }
      // every 2.5 s (5 s when this tab is hidden): live enough, half the calls and server work of 1.2 s
      if (active || j.resume?.state === 'Pending')
        pollTimer = setTimeout(poll, document.hidden ? 5000 : 2500);
    } catch (e) {
      notice('Could not refresh delivery status. Checking again; no sends were retried.', true);
      if (page.open) pollTimer = setTimeout(poll, 3000);
    }
  }
  /* ---- Volunteers: people who help share the case. A name, a private number, one message you write, and a DM to share it. ---- */
  async function loadVolunteers() {
    try {
      vols = await api(VOL);
      updateCounts();
    } catch (e) {
      notice(e.message, true);
    }
  }
  async function volAct(body, okText) {
    try {
      const r = await api(VOL, body);
      await loadVolunteers();
      if (onVolScreen()) showVolunteers(true);
      if (okText) notice(okText);
      return r;
    } catch (e) {
      notice(e.message, true);
    }
  }
  function volProgress() {
    const j = vols.delivery,
      box = el('volProgress');
    if (!box) return;
    const active = j && ['Starting', 'Sending', 'Waiting'].includes(j.state);
    box.hidden = !j || !j.total || j.state === 'Idle';
    if (box.hidden) {
      return;
    }
    const scheduled = active && j.hold_until > Date.now() / 1000;
    const stop = el('volStop');
    if (stop && active)
      stop.textContent = scheduled
        ? 'Stop DMs · Scheduled'
        : 'Stop DMs · ' + (j.sent || 0) + '/' + j.total;
    box.textContent =
      (scheduled
        ? 'Scheduled · first DM at ' +
          new Date(j.hold_until * 1000).toLocaleString('en-PK', {
            timeZone: 'Asia/Karachi',
            day: 'numeric',
            month: 'short',
            hour: 'numeric',
            minute: '2-digit',
          }) +
          ' PKT · '
        : active
          ? GIKI // Giki: what it is doing right now (sending to someone, the next DM time, waiting for WhatsApp)
            ? (j.current || 'Sending') +
              (j.next_at && j.next_at > Date.now() / 1000
                ? ' · next DM at ' +
                  new Date(j.next_at * 1000).toLocaleTimeString('en-PK', {
                    timeZone: 'Asia/Karachi',
                    hour: 'numeric',
                    minute: '2-digit',
                  })
                : '') +
              ' · '
            : 'Sending to volunteers · '
          : 'Last send · ') +
      (j.sent || 0) +
      ' sent · ' +
      Math.max(0, (j.total || 0) - (j.sent || 0) - (j.skipped || 0) - (j.failed || 0)) +
      ' left' +
      (j.error ? ' · ' + j.error : '');
    box.dataset.active = String(!!active);
    box.hidden = active && !scheduled && !j.error && !GIKI; // Giki shows it while sending too
    clearTimeout(volPoll);
    if (active && onVolScreen())
      volPoll = setTimeout(
        async () => {
          await loadVolunteers();
          if (onVolScreen()) showVolunteers(true);
        },
        document.hidden ? 20000 : 3000, // a tab nobody looks at asks rarely: the host counts every byte sent
      );
  }
  async function showVolunteers(keepDraft = false) {
    const box = el('donorVolunteers');
    if (!keepDraft || (!vols.items.length && !vols.message)) await loadVolunteers();
    if (!onVolScreen()) return;
    const focused =
      keepDraft && box.contains(document.activeElement) ? document.activeElement : null;
    const focusState = focused?.id
      ? { id: focused.id, start: focused.selectionStart, end: focused.selectionEnd }
      : null;
    const scrollTop = box.scrollTop;
    const listScrollTop = box.querySelector('.vol-list')?.scrollTop || 0;
    const workspaceScrollTop = box.querySelector('.vol-workspace')?.scrollTop || 0;
    const addOpen = box.querySelector('.vol-add-panel')?.open || false;
    const draft =
        keepDraft && box.querySelector('#volMessage')
          ? box.querySelector('#volMessage').value
          : null,
      nm = box.querySelector('#volName')?.value || '',
      ph = box.querySelector('#volPhone')?.value || '';
    box.textContent = '';
    const heading = make('header', 'vol-heading');
    const title = make('h2', '', 'Volunteers');
    title.append(make('span', 'vol-count', String(vols.items.length)));
    const addPanel = make('details', 'vol-add-panel');
    addPanel.open = addOpen;
    const addToggle = make('summary', 'tool', '+ Add');
    addToggle.setAttribute('aria-label', 'Add volunteer');
    addPanel.append(addToggle);
    heading.append(title);
    const add = make('form', 'vol-add');
    add.autocomplete = 'off';
    const name = make('input', '');
    name.id = 'volName';
    name.name = 'volunteer_name';
    name.placeholder = 'Volunteer name';
    name.setAttribute('aria-label', 'Volunteer name');
    name.maxLength = 80;
    name.value = nm;
    const phone = make('input', '');
    phone.id = 'volPhone';
    phone.name = 'volunteer_phone';
    phone.type = 'tel';
    phone.inputMode = 'tel';
    phone.placeholder = 'WhatsApp number';
    phone.setAttribute('aria-label', 'Volunteer WhatsApp number');
    phone.value = ph;
    const addBtn = make('button', 'primary', '+ Add volunteer');
    addBtn.type = 'submit';
    add.append(name, phone, addBtn);
    add.onsubmit = async (e) => {
      e.preventDefault();
      addBtn.disabled = true;
      const typed = [name.value, phone.value];
      name.value = '';
      phone.value = '';
      const r = await volAct(
        { action: 'add', name: typed[0], phone: typed[1] },
        'Added ' + typed[0].trim() + '.',
      );
      addBtn.disabled = false;
      const n = el('donorVolunteers').querySelector('#volName'),
        p2 = el('donorVolunteers').querySelector('#volPhone');
      if (!r) {
        n.value = typed[0];
        p2.value = typed[1];
      }
      el('donorVolunteers').querySelector('.vol-add-panel').open = true;
      n?.focus();
    };
    addPanel.append(add);
    const people = make('section', 'vol-people');
    people.setAttribute('aria-label', 'Volunteer list and case options');
    const caseOptions = make('div', 'vol-case-options');
    // Giki: two tabs. Waiting = still to get this case; DMed = already sent (DM all never sends to them again)
    const dmedCount = GIKI ? vols.items.filter((d) => d.dmed).length : 0;
    if (GIKI) {
      if (gikiTab === 'dmed' && !dmedCount) gikiTab = 'waiting';
      const tabs = make('div', 'giki-tabs');
      tabs.setAttribute('role', 'tablist');
      for (const [key, label, n] of [
        ['waiting', 'Waiting', vols.items.length - dmedCount],
        ['dmed', 'DMed', dmedCount],
      ]) {
        const t = make('button', 'giki-tab', label + ' · ' + n);
        t.type = 'button';
        t.id = 'gikiTab-' + key;
        t.setAttribute('role', 'tab');
        t.setAttribute('aria-selected', String(gikiTab === key));
        t.onclick = () => {
          gikiTab = key;
          showVolunteers(true);
        };
        tabs.append(t);
      }
      caseOptions.append(tabs);
      if (gikiTab === 'dmed' && dmedCount) {
        // a new case: everyone in DMed back to Waiting at once (nothing is sent now; DM all sends them the case)
        const allBack = make('button', 'giki-all-back', 'Move all to Waiting');
        allBack.type = 'button';
        allBack.id = 'gikiAllBack';
        allBack.onclick = () => {
          if (
            confirm(
              'Move all ' +
                dmedCount +
                ' DMed people back to Waiting? Nothing is sent now. DM all will send them the case again.',
            )
          )
            volAct({ action: 'all_to_waiting' }, 'Everyone is back in Waiting.');
        };
        caseOptions.append(allBack);
      }
    } else caseOptions.append(make('span', 'vol-list-label', 'People'));
    const shown = GIKI ? vols.items.filter((d) => !!d.dmed === (gikiTab === 'dmed')) : vols.items;
    const list = make('div', 'vol-list');
    if (vols.items.length) {
      list.setAttribute('role', 'list');
      list.setAttribute('aria-label', 'Volunteer names and actions');
      list.tabIndex = 0;
    }
    const active =
      vols.delivery && ['Starting', 'Sending', 'Waiting'].includes(vols.delivery.state);
    if (!shown.length)
      list.append(
        make(
          'p',
          'donor-empty',
          !GIKI
            ? 'No volunteers yet.'
            : !vols.items.length
              ? 'No one in the Giki list yet. Tap + Add, then Add many.'
              : 'Everyone has been DMed for this case. See the DMed tab.',
        ),
      );
    shown.forEach((d, i) => {
      const row = make('div', 'vol-row');
      row.setAttribute('role', 'listitem');
      row.dataset.volId = d.id;
      const nameEl = make('div', 'vol-name', i + 1 + '. ' + d.name);
      nameEl.title = d.name;
      const dmCase = make('button', 'tool vol-case', 'DM Case');
      const dmShare = make('button', 'tool vol-share', 'DM Share');
      dmCase.type = dmShare.type = 'button';
      dmCase.disabled = dmShare.disabled = !!active;
      dmCase.setAttribute('aria-label', 'DM Case to ' + d.name);
      dmShare.setAttribute('aria-label', 'DM Share to ' + d.name);
      dmCase.title = GIKI
        ? 'Send ' + d.name + ' the case, the 2nd and 3rd messages, then the share message'
        : 'Send the current case and poster to ' + d.name;
      dmShare.title = 'Send text only to ' + d.name;
      const sendVolunteer = async (action) => {
        const text = el('donorVolunteers').querySelector('#volMessage').value;
        if (action === 'send_one' && !text.trim()) {
          notice('Write the message for volunteers first.', true);
          el('donorVolunteers').querySelector('#volMessage')?.focus();
          return;
        }
        dmCase.disabled = dmShare.disabled = true;
        await volAct(
          {
            action,
            id: d.id,
            ...(action === 'send_one' ? { text } : {}),
            request_id: 'v' + crypto.randomUUID().replace(/-/g, ''),
            poster: action === 'send_case',
          },
          'Sending to ' + d.name + '…',
        );
        dmCase.disabled = dmShare.disabled = false;
      };
      dmCase.onclick = () => sendVolunteer('send_case');
      dmShare.onclick = () => sendVolunteer('send_one');
      const more = make('button', 'tool vol-manage', '···');
      more.type = 'button';
      more.setAttribute('aria-label', 'Manage ' + d.name);
      more.setAttribute('aria-expanded', 'false');
      let menu;
      const buildMenu = () => {
        if (menu) return;
        menu = make('div', 'vol-manage-menu');
        menu.id = 'volManage-' + d.id;
        menu.setAttribute('popover', 'auto');
        menu.setAttribute('aria-label', 'Manage ' + d.name);
        more.setAttribute('aria-controls', menu.id);
        menu.addEventListener('toggle', (e) =>
          more.setAttribute('aria-expanded', String(e.newState === 'open')),
        );
        const rename = make('button', '', 'Rename');
        rename.type = 'button';
        rename.onclick = () => {
          const n = prompt('Volunteer name', d.name);
          if (n?.trim()) volAct({ action: 'update', id: d.id, name: n.trim() });
          menu.hidePopover();
        };
        const del = make('button', 'remove', 'Remove');
        del.type = 'button';
        del.onclick = () => {
          if (confirm('Remove ' + d.name + ' from volunteers?'))
            volAct({ action: 'delete', id: d.id }, 'Removed ' + d.name + '.');
          menu.hidePopover();
        };
        menu.append(rename, del);
        if (GIKI && d.dmed) {
          // DMed by mistake or to send again: back to Waiting (nothing is sent now; DM all sends the full set)
          const back = make('button', '', 'Move to Waiting');
          back.type = 'button';
          back.onclick = () => {
            if (
              confirm('Move ' + d.name + ' back to Waiting? DM all will send them the case again.')
            )
              volAct({ action: 'to_waiting', id: d.id }, d.name + ' is back in Waiting.');
            menu.hidePopover();
          };
          menu.prepend(back);
        }
        row.append(menu);
      };
      more.onclick = () => {
        buildMenu();
        if (menu.matches(':popover-open')) {
          menu.hidePopover();
          return;
        }
        menu.dataset.openedAt = String(Date.now());
        menu.showPopover();
        const trigger = more.getBoundingClientRect(),
          bounds = menu.getBoundingClientRect();
        menu.style.left =
          Math.max(8, Math.min(innerWidth - bounds.width - 8, trigger.right - bounds.width)) + 'px';
        const top =
          trigger.bottom + bounds.height + 6 <= innerHeight
            ? trigger.bottom + 6
            : trigger.top - bounds.height - 6;
        menu.style.top = Math.max(8, Math.min(innerHeight - bounds.height - 8, top)) + 'px';
        menu.querySelector('button').focus({ preventScroll: true });
      };
      // Giki: DM Case also sends the share message. In DMed, a note in its place, so nobody gets it twice.
      const dmedNote = make(
        'span',
        'vol-dmed' + (d.dmed_unsure ? ' vol-dmed-unsure' : ''),
        d.dmed_unsure
          ? 'Not confirmed · check WhatsApp'
          : 'DMed' +
              (d.dmed_at
                ? ' · ' +
                  new Date(d.dmed_at * 1000).toLocaleString('en-PK', {
                    timeZone: 'Asia/Karachi',
                    day: 'numeric',
                    month: 'short',
                    hour: 'numeric',
                    minute: '2-digit',
                  })
                : ''),
      );
      row.append(nameEl, GIKI && d.dmed ? dmedNote : dmCase, ...(GIKI ? [] : [dmShare]), more);
      if (shown.length > 1 && !d.fixed) {
        /* ≡ at the far right: hold and drag the person up or down (the order is saved; DM all sends in it).
           A running batch keeps the order it started with, so the handle rests until it stops. */
        const grip = make('button', 'gl-grip vol-grip');
        grip.type = 'button';
        grip.disabled = !!active;
        grip.title = active ? 'Stop the DMs to change the order' : 'Drag to change the order';
        grip.setAttribute('aria-label', 'Move ' + d.name + ' (drag, or the arrow keys)');
        grip.append(icon('grip'));
        row.dataset.sort = '1';
        row.append(grip);
      }
      list.append(row);
    });
    sortable(
      list,
      () => [...list.querySelectorAll('.vol-row[data-sort]')],
      async (rows, moved) => {
        const id = moved.dataset.volId;
        const ids = rows.map((r) => r.dataset.volId);
        const rest = vols.items.map((x) => x.id).filter((x) => x !== id);
        const at = ids.indexOf(id);
        const next = ids[at + 1],
          prev = ids[at - 1];
        rest.splice(next ? rest.indexOf(next) : prev ? rest.indexOf(prev) + 1 : rest.length, 0, id);
        const byId = new Map(vols.items.map((x) => [x.id, x]));
        const fromKeys = document.activeElement?.classList.contains('vol-grip');
        vols.items = rest.map((x) => byId.get(x));
        showVolunteers(true); // the rows are drawn in the new order at once
        if (fromKeys)
          requestAnimationFrame(() =>
            el('donorVolunteers')
              .querySelector('[data-vol-id="' + CSS.escape(id) + '"] .vol-grip')
              ?.focus({ preventScroll: true }),
          );
        const saved = await volAct({ action: 'order', ids: rest });
        if (!saved) {
          await loadVolunteers(); // not saved: the saved order comes back
          showVolunteers(true);
        }
      },
    );
    // A real scroll closes an open ··· menu; the small scroll that opening it near the edge causes does not.
    list.onscroll = () =>
      list.querySelectorAll(':popover-open').forEach((menu) => {
        if (Date.now() - (Number(menu.dataset.openedAt) || 0) > 400) menu.hidePopover();
      });
    people.append(caseOptions, list);
    const msg = make('div', 'vol-msg');
    const msgHeading = make('div', 'vol-msg-heading');
    const label = make('label', '', GIKI ? 'Share message' : 'Message to Volunteers');
    label.htmlFor = 'volMessage';
    msgHeading.append(label, make('span', 'vol-text-badge', 'Text only'));
    const ta = make('textarea', '');
    ta.id = 'volMessage';
    ta.name = 'volunteer_message';
    ta.rows = 3;
    ta.maxLength = 4000;
    ta.placeholder =
      'Assalam o alaikum {name}, please share this case in your groups…  ({name} becomes their name)';
    ta.value = draft ?? vols.message ?? '';
    ta.dataset.problem = (draft == null && vols.share_problem) || ''; // Giki: written for another case
    const hint = make('p', 'vol-message-hint', 'Use {name} for their first name.');
    hint.id = 'volMessageHint';
    ta.setAttribute('aria-describedby', hint.id);
    const save = make('button', 'tool vol-save', 'Save message');
    save.type = 'button';
    save.disabled = ta.value.trim() === (vols.message || '').trim();
    save.onclick = () => volAct({ action: 'message', text: ta.value }, 'Message saved.');
    const msgActions = make('div', 'vol-msg-actions');
    const prog = make('div', 'donor-progress vol-progress');
    prog.id = 'volProgress';
    prog.hidden = true;
    prog.setAttribute('role', 'status');
    const foot = make('footer', 'vol-foot');
    const dmCount = GIKI && typeof vols.waiting === 'number' ? vols.waiting : vols.items.length;
    const all = make('button', 'primary send-donors', 'DM all (' + dmCount + ')');
    all.setAttribute('aria-label', GIKI ? 'DM all Giki' : 'DM all volunteers');
    all.type = 'button';
    all.disabled = !dmCount || !ta.value.trim();
    all.onclick = () => openVolunteerTiming(ta.value, false);
    // After Stop DMs (or a restart that cut a batch): Resume DMs carries on with the people still waiting
    const resume = make('button', 'primary send-donors vol-resume', 'Resume DMs');
    resume.id = 'volResume';
    resume.setAttribute('aria-label', 'Resume DMs, ' + (vols.resumable || 0) + ' left');
    resume.type = 'button';
    resume.hidden = !GIKI || !!active || !vols.resumable; // Giki page only
    resume.onclick = async () => {
      resume.disabled = true;
      await volAct({ action: 'resume' }, 'Resuming DMs…');
      resume.disabled = false;
    };
    all.hidden = !!active || !resume.hidden;
    ta.oninput = () => {
      save.disabled = ta.value.trim() === (vols.message || '').trim();
      all.disabled = !dmCount || !ta.value.trim();
    };
    msgActions.append(hint, save);
    msg.append(msgHeading, ta, msgActions);
    const pause = make('button', 'tool vol-stop', 'Stop DMs');
    pause.id = 'volStop';
    pause.setAttribute('aria-label', 'Stop DMs');
    pause.type = 'button';
    pause.hidden = !active;
    pause.onclick = () => volAct({ action: 'stop' }, 'Pausing…');
    const back = make('button', 'tool vol-back', '← Back');
    back.type = 'button';
    back.setAttribute('aria-label', GIKI ? 'Back to main screen' : 'Back to donors');
    back.onclick = () => {
      if (!GIKI) return selectDonorTab('all');
      /* Giki is its own page: go back to the main screen the page came from (no new history entry, so the phone's
         Back never returns here); opened on its own, the main screen replaces it. The pages send no referrer, so the
         browser is asked whether one of our pages lies behind. */
      const cameFromApp = window.navigation?.canGoBack ?? window.history.length > 1;
      // window.history: the bare name `history` is the chat log (app.js)
      if (!cameFromApp) return location.replace('/');
      const here = location.pathname;
      window.history.back();
      setTimeout(() => location.pathname === here && location.replace('/'), 500);
    };
    foot.append(addPanel, all, ...(resume.hidden ? [] : [resume]), pause, back);
    const workspace = make('div', 'vol-workspace');
    workspace.append(msg, people);
    box.append(heading, workspace, prog, foot);
    box.scrollTop = scrollTop;
    list.scrollTop = listScrollTop;
    workspace.scrollTop = workspaceScrollTop;
    if (focusState) {
      const field = el(focusState.id);
      field?.focus({ preventScroll: true });
      if (field && typeof focusState.start === 'number')
        field.setSelectionRange(focusState.start, focusState.end);
    }
    volProgress();
  }
  function selectDonorTab(next) {
    const was = tab;
    tab = next;
    el('donorSearch').value = '';
    try {
      sessionStorage.setItem('givelife-donor-search', '');
    } catch (e) {}
    clearTimeout(searchTimer);
    /* Phone and tablet: Messages is a screen of its own ("Back to donors"), so it is one step in and the phone's Back
       leaves it the same way. Leaving it by a button takes that step off first. On a computer it is a tab. */
    const into =
      next === 'messages' && was !== 'messages' && matchMedia('(max-width: 899.98px)').matches;
    if (was === 'messages' && next !== 'messages') {
      void keepBankText();
      const under = window.history.state?.back || '';
      if (under.startsWith('donors/')) Nav.goBack(1, under);
    }
    Nav.go('donors/' + next, { replace: !into });
    applyFilters();
  }
  launch.onclick = open;
  el('donorMainBottom').onclick = close;
  page.addEventListener('cancel', (e) => {
    e.preventDefault();
    close();
  });
  for (const b of page.querySelectorAll('[data-tab]'))
    b.onclick = () => selectDonorTab(b.dataset.tab);
  el('donorSearch').oninput = () => {
    filterEpoch++;
    try {
      sessionStorage.setItem('givelife-donor-search', el('donorSearch').value);
    } catch (e) {}
    clearTimeout(searchTimer);
    searchTimer = setTimeout(applyFilters, 80);
    findNumbers(el('donorSearch').value.trim());
  };
  const syncToggle = async () => {
    try {
      paintDMControl(await api('/donor-delivery'));
    } catch (e) {}
  };
  el('donorTest').onclick = async () => {
    el('donorTest').disabled = true;
    try {
      const r = await api('/donor-delivery', { test: true, poster: singlePosterOn });
      notice(r.reply);
    } catch (e) {
      notice(e.message, true);
    } finally {
      el('donorTest').disabled = false;
    }
  };
  el('donorToggle').onclick = async () => {
    el('donorToggle').disabled = true;
    try {
      const st = await api('/donor-delivery');
      paintDMControl(st);
      if (st.paused) {
        openResumeChoice();
        return;
      }
      await api('/donor-delivery', { stop: true });
      await syncToggle();
      await poll();
    } catch (e) {
      notice(e.message, true);
    } finally {
      el('donorToggle').disabled = false;
    }
  };
  launch.addEventListener('click', syncToggle);
  window.addEventListener('hashchange', syncToggle);
  el('donorRowPoster').checked = singlePosterOn;
  el('donorRowPoster').onchange = () => {
    singlePosterOn = el('donorRowPoster').checked;
    if (autoOn) autoOptions({ poster: singlePosterOn });
    try {
      sessionStorage.setItem('givelife-donor-row-poster', singlePosterOn ? '1' : '0');
    } catch (e) {}
  };
  el('donorAuto').onchange = async () => {
    const box = el('donorAuto'),
      want = box.checked;
    box.disabled = true;
    try {
      const r = await api('/donor-delivery', {
        auto: want,
        follow_up: followUpOn,
        poster: el('donorRowPoster').checked,
        pdf: dmExtra.pdf,
        video: dmExtra.video,
      });
      autoOn = !!r.enabled;
      await poll();
    } catch (e) {
      box.checked = !want;
      notice(e.message, true);
    } finally {
      box.disabled = false;
    }
  };
  el('donorSendAll').onclick = () => openBatchPicker('all');
  el('donorSendImportant').onclick = () => openBatchPicker(dmScope(tab));
  el('donorContinue').onclick = openResumeChoice;
  el('donorProgress').querySelector('span').onclick = () => {
    const box = el('donorBatchList');
    if (!box.hidden) box.open = !box.open;
  };
  el('donorEditBatch').onclick = async () => {
    const b = el('donorEditBatch');
    b.disabled = true;
    try {
      const job = await api('/donor-delivery').catch(() => ({}));
      if (!['Starting', 'Sending', 'Waiting'].includes(job.state))
        throw Error('Resume the paused batch first, then edit its settings.');
      await openBatchPicker(
        ['top', 'all', 'not_donated'].includes(job.scope) ? job.scope : 'important',
      );
      editingJob = job.id;
      setGap(job.gap_seconds);
      el('batchLimit').value = job.chunk || 20;
      el('batchCount').value = job.total || 1;
      el('batchCount').disabled = true;
      el('batchIncl').disabled = true;
      el('batchFresh').disabled = true;
      el('batchPoster').checked = job.poster !== false;
      el('batchFollowUp').checked = !!job.follow_up;
      el('batchPdf').checked = !!job.pdf;
      el('batchVideo').checked = !!job.video;
      el('batchEach').value = (job.rests || [job.rest_seconds || 1200])
        .map((x) => x / 60)
        .join(', ');
      el('batchPause').value = 'each';
      el('batchRandom').checked = !!job.jitter;
      if (job.jitter) {
        el('batchJMin').value = Math.abs(job.jitter.min);
        el('batchJMax').value = job.jitter.max;
      }
      paintAudience();
      el('batchStart').textContent = 'Save changes';
      el('batchPlan').textContent =
        'DMs keep sending while you edit. Changes apply to waiting donors when saved.';
    } catch (e) {
      notice(e.message, true);
    } finally {
      b.disabled = false;
      poll();
    }
  };
  /* Hide the sending bar to a small ⌃ button, and bring it back with one tap (remembered). */
  let progressHidden = false;
  try {
    progressHidden = localStorage.getItem('givelife-progress-hidden') === '1';
  } catch (e) {}
  function paintProgressHidden() {
    el('donorProgress').classList.toggle('dp-collapsed', progressHidden);
    el('donorProgressShow').hidden = !progressHidden || el('donorProgress').hidden;
  }
  for (const [id, hide] of [
    ['donorProgressHide', true],
    ['donorProgressShow', false],
  ])
    el(id).onclick = () => {
      if (hide && terminalKey) return dismissBatch(terminalKey);
      progressHidden = hide;
      try {
        localStorage.setItem('givelife-progress-hidden', hide ? '1' : '0');
      } catch (e) {}
      paintProgressHidden();
    };
  new MutationObserver(paintProgressHidden).observe(el('donorProgress'), {
    attributes: true,
    attributeFilter: ['hidden'],
  });
  /* Hide sits at the bottom of the box, within thumb reach. */
  el('donorProgress').append(el('donorProgressHide'));
  const foldProgress = () => {
    if (el('donorProgress').hidden || progressHidden) return false;
    progressHidden = true;
    try {
      localStorage.setItem('givelife-progress-hidden', '1');
    } catch (e) {}
    paintProgressHidden();
    return true;
  };
  /* Outside click or Escape closes the progress box (it stays visible as the small chip) and a row's menu. */
  document.addEventListener('pointerdown', (e) => {
    if (!page.open) return;
    const box = el('donorProgress');
    if (
      !box.hidden &&
      !progressHidden &&
      !box.contains(e.target) &&
      !el('donorProgressShow').contains(e.target) &&
      !el('donorNotice').contains(e.target) &&
      e.target.closest('dialog') === page
    )
      foldProgress();
    for (const m of page.querySelectorAll('.donor-more[open]'))
      if (!m.contains(e.target)) m.open = false;
  });
  document.addEventListener('keydown', (e) => {
    if (
      e.key !== 'Escape' ||
      e.defaultPrevented ||
      !page.open ||
      [...document.querySelectorAll('dialog[open]')].some((d) => d !== page)
    )
      return;
    const menu = page.querySelector('.donor-more[open]');
    if (menu) {
      menu.open = false;
      menu.querySelector('summary')?.focus({ preventScroll: true });
      e.preventDefault();
    } else if (foldProgress()) e.preventDefault();
  });
  paintProgressHidden();
  /* The sending panel floats above the bottom buttons (and above the paused bar), so the donor list keeps its height. */
  {
    const foot = page.querySelector('.donor-bottom'),
      shell = page.querySelector('.donor-shell'),
      rs = page.querySelector('#donorResumeStatus'),
      heights = new Map(),
      size = (n) => (heights.has(n) ? heights.get(n) : n.offsetHeight),
      sync = () => {
        /* Write only when a value changes: rewriting the same variable re-styles the whole donor screen.
           Sizes come from the ResizeObserver entries, so no extra forced layout.
           A closed page measures 0: keep the last values. Writing 0 on close and the real size on open
           restyled every element of the page twice per open/close. */
        if (!page.open) {
          // Nothing to measure on a closed page (it would force a layout just to read 0).
          if (!shell.style.getPropertyValue('--donor-foot')) {
            shell.style.setProperty('--donor-foot', '0px');
            shell.style.setProperty('--donor-rs', '0px');
          }
          return;
        }
        const footPx = (foot ? size(foot) : 72) + 'px',
          rsH = rs ? size(rs) : 0,
          rsPx = rs && rs.parentElement !== foot && !rs.hidden && rsH ? rsH + 8 + 'px' : '0px';
        if (shell.style.getPropertyValue('--donor-foot') !== footPx)
          shell.style.setProperty('--donor-foot', footPx);
        if (shell.style.getPropertyValue('--donor-rs') !== rsPx)
          shell.style.setProperty('--donor-rs', rsPx);
      };
    if (typeof ResizeObserver !== 'undefined')
      for (const n of [foot, rs])
        if (n)
          new ResizeObserver((entries) => {
            for (const e of entries)
              heights.set(
                e.target,
                Math.round(e.borderBoxSize?.[0]?.blockSize ?? e.target.offsetHeight),
              );
            sync();
          }).observe(n);
    /* Where the list box ends is read here, once layout is settled, so the status poll never forces a layout. */
    if (typeof ResizeObserver !== 'undefined')
      new ResizeObserver(() => {
        tableRight = el('donorTable').getBoundingClientRect().right;
      }).observe(el('donorTable'));
    if (rs)
      new MutationObserver(() => sync()).observe(rs, {
        attributes: true,
        attributeFilter: ['hidden', 'class'],
      });
    sync();
  }
  el('donorStop').onclick = async () => {
    try {
      await api('/donor-delivery', { stop: true });
      notice(
        'Paused. A message already in flight may still complete. Tap Resume DMs to choose now or a time.',
      );
      poll();
    } catch (e) {
      notice(e.message, true);
    }
  };
  el('donorAdd').onclick = () => {
    if (onVolScreen()) {
      // OLD (kept): the old Volunteers screen has its own add panel (Giki pages)
      page.querySelector('.vol-add-panel > summary')?.click();
      return;
    }
    /* On the Volunteers tab the same dialog adds a volunteer: the person joins that tab. */
    const vol = tab === 'volunteers';
    add.dataset.volunteer = vol ? '1' : '';
    add.querySelector('h2').textContent = vol ? 'Add volunteer' : 'Add donor';
    el('donorAddSave').textContent = vol ? 'Add volunteer' : 'Add donor';
    el('donorAddNote').textContent = '';
    add.showModal();
    el('donorNewName').focus();
  };
  el('donorAddCancel').onclick = () => {
    el('donorNewPhone').value = '';
    el('donorNewPhone').removeAttribute('aria-invalid');
    add.close();
  };
  for (const id of ['donorNewName', 'donorNewPhone'])
    el(id).addEventListener('paste', (e) => {
      const text = e.clipboardData?.getData('text') || '';
      const m = text.match(/(?:\+|00)?\d[\d ()-]{6,23}\d/);
      if (m) {
        e.preventDefault();
        el('donorNewPhone').value = m[0];
        const name = (text.slice(0, m.index) + ' ' + text.slice(m.index + m[0].length))
          .trim()
          .replace(/^[,;:\s-]+|[,;:\s-]+$/g, '');
        if (name) el('donorNewName').value = name;
      }
    });
  el('donorAddForm').onsubmit = async (e) => {
    e.preventDefault();
    el('donorAddSave').disabled = true;
    try {
      const r = await api('/donors', {
        action: 'add',
        name: el('donorNewName').value,
        phone: el('donorNewPhone').value,
        volunteer: add.dataset.volunteer === '1' ? true : undefined,
      });
      el('donorNewPhone').removeAttribute('aria-invalid');
      el('donorNewName').value = '';
      el('donorNewPhone').value = '';
      el('donorNewPhone').removeAttribute('aria-invalid');
      add.close();
      await refresh(true);
      notice(r.reply);
    } catch (e) {
      el('donorAddNote').textContent = e.message;
      el('donorNewPhone').setAttribute('aria-invalid', String(!!el('donorNewPhone').value.trim()));
      (el('donorNewPhone').value.trim() ? el('donorNewPhone') : el('donorNewName')).focus();
    } finally {
      el('donorAddSave').disabled = false;
    }
  };
  el('donorImport').onclick = () => el('donorImportFile').click();
  el('donorImportFile').onchange = async () => {
    const file = el('donorImportFile').files[0];
    if (!file) return;
    try {
      if (file.size > 2000000) throw Error('Choose a contacts JSON file under 2 MB.');
      const parsed = JSON.parse(await file.text());
      const r = await api('/donors', {
        action: 'import',
        records: Array.isArray(parsed) ? parsed : parsed.records,
      });
      el('donorAddNote').textContent = r.reply;
      await refresh(true);
    } catch (e) {
      el('donorAddNote').textContent = e.message;
    } finally {
      el('donorImportFile').value = '';
    }
  };
  function showPicture(src, video = false) {
    const img = el('posterCurrent');
    const vid = el('posterCurrentVideo');
    img.hidden = video;
    vid.hidden = !video;
    if (video) {
      img.removeAttribute('src');
      vid.src = src;
    } else {
      vid.pause();
      vid.removeAttribute('src');
      img.src = src;
    }
    el('posterFrame').dataset.state = 'ready';
  }
  function showPosterPreview(blob, mime) {
    if (posterUrl) URL.revokeObjectURL(posterUrl);
    posterUrl = URL.createObjectURL(blob);
    showPicture(posterUrl, String(mime || '').startsWith('video/'));
  }
  /* The poster on screen is its small copy (about 40 KB, also kept on this phone), so it shows at once even on a
     slow connection. Tap it to see the whole poster. */
  const PREVIEW_KEY = 'givelife-poster-preview';
  async function shrink(src, max) {
    const bmp = await createImageBitmap(src);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bmp.width * k));
    c.height = Math.max(1, Math.round(bmp.height * k));
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close?.();
    return c.toDataURL('image/jpeg', 0.8);
  }
  /* the server's fingerprint of a poster saved from here, so next time this phone already has its small copy */
  async function rememberPreview(data, small) {
    try {
      const raw = Uint8Array.from(atob(data.split(',')[1]), (ch) => ch.charCodeAt(0));
      const sum = new Uint8Array(await crypto.subtle.digest('SHA-1', raw));
      const tag = [...sum]
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
        .slice(0, 20);
      localStorage.setItem(PREVIEW_KEY, JSON.stringify({ etag: `"pv-${tag}"`, url: small }));
    } catch (e) {
      try {
        localStorage.removeItem(PREVIEW_KEY);
      } catch (x) {}
    }
  }
  async function loadSavedPoster() {
    const frame = el('posterFrame');
    let have = null;
    try {
      have = JSON.parse(localStorage.getItem(PREVIEW_KEY) || 'null');
    } catch (e) {}
    if (have?.url) showPicture(have.url);
    else frame.dataset.state = 'loading';
    const r = await fetch('/poster-preview', { cache: 'no-cache' });
    if (r.status === 404) {
      frame.dataset.state = 'empty';
      el('posterCurrent').hidden = true;
      try {
        localStorage.removeItem(PREVIEW_KEY);
      } catch (e) {}
      return;
    }
    if (!r.ok) throw Error('Could not load the poster. Check your internet.');
    const etag = r.headers.get('ETag') || '';
    if (have?.url && have.etag === etag) return; // the same poster is on screen already
    const blob = await r.blob();
    if (posterData) return; // a new photo was chosen meanwhile: it stays on screen
    showPosterPreview(blob, 'image/jpeg');
    const small = await shrink(blob, 480).catch(() => null);
    if (!small) return;
    try {
      localStorage.setItem(PREVIEW_KEY, JSON.stringify({ etag, url: small }));
    } catch (e) {}
    // an older poster has no small copy on the server: this one is given once, for every other screen
    if (etag && !etag.includes('pv-'))
      api('/poster-preview', { tag: etag.replace(/"/g, ''), data: small }).catch(() => {});
  }
  /* tap the poster: the whole poster, bigger (loaded only now); tap again: small. No photo yet: tap adds one. */
  /* Esc closes the big picture (and only it); the step itself never closes on Esc */
  poster.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !poster.classList.contains('poster-big')) return;
    e.preventDefault();
    e.stopPropagation();
    poster.classList.remove('poster-big');
    el('posterFrame').setAttribute('aria-label', 'See the poster bigger');
  });
  el('posterFrame').onclick = async () => {
    const frame = el('posterFrame');
    if (frame.dataset.state === 'empty') return void el('posterFile').click();
    if (frame.dataset.state !== 'ready') return;
    const big = poster.classList.toggle('poster-big');
    frame.setAttribute('aria-label', big ? 'See the poster smaller' : 'See the poster bigger');
    if (!big || posterData || frame.dataset.full) return;
    frame.dataset.full = '1';
    try {
      const r = await fetch('/dm-poster', { cache: 'no-cache' });
      if (r.ok && !posterData) showPosterPreview(await r.blob(), r.headers.get('Content-Type'));
    } catch (e) {}
  };
  function setPosterProgress(percent, message, state = 'uploading') {
    const value = Math.max(0, Math.min(100, Math.round(percent)));
    el('posterProgress').hidden = false;
    el('posterProgress').dataset.state = state;
    el('posterProgressTrack').setAttribute('aria-valuenow', String(value));
    el('posterProgressFill').style.width = value + '%';
    el('posterProgressText').textContent = message;
    el('posterSave').textContent =
      state === 'saved' ? 'Saved ✓' : state === 'saving' ? 'Finishing…' : 'Saving ' + value + '%';
  }
  function resetPosterProgress() {
    el('posterProgress').hidden = true;
    el('posterProgress').removeAttribute('data-state');
    el('posterProgressTrack').setAttribute('aria-valuenow', '0');
    el('posterProgressFill').style.width = '0%';
    el('posterProgressText').textContent = '';
    el('posterSave').textContent = 'Save photo';
  }
  // The upload percentage is based on bytes actually sent, not an estimated timer.
  // Reaching 100% means the server confirmed that it saved the poster.
  function uploadPosterWithProgress(data, onProgress, preview = posterPreview) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', (window.GIVELIFE_API || '') + '/upload-image');
      xhr.timeout = 120000;
      xhr.setRequestHeader('Content-Type', 'application/json');
      const key = localStorage.getItem('givelife-cloud-key');
      if (key) xhr.setRequestHeader('Authorization', 'Bearer ' + key);
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0)
          onProgress(Math.min(99, Math.floor((event.loaded / event.total) * 99)), false);
      };
      xhr.upload.onload = () => onProgress(99, true);
      xhr.onload = () => {
        let result;
        try {
          result = JSON.parse(xhr.responseText);
        } catch (e) {
          reject(Error('Server response was invalid. Check the saved poster before retrying.'));
          return;
        }
        if (xhr.status < 200 || xhr.status >= 300 || result.id !== 'poster') {
          reject(
            Error(
              result.error ||
                (xhr.status === 401
                  ? 'Session expired. Sign in again.'
                  : 'Saving was not confirmed.'),
            ),
          );
          return;
        }
        resolve(result);
      };
      xhr.onerror = () => reject(Error('Connection lost. Check the saved poster before retrying.'));
      xhr.ontimeout = () =>
        reject(Error('Save timed out. Check the saved poster before retrying.'));
      try {
        xhr.send(JSON.stringify({ use: 'dm_poster', data, preview: preview || undefined }));
      } catch (e) {
        reject(Error('Could not start the upload. ' + e.message));
      }
    });
  }
  /* as a step of Prepare case it is Back, like every other step (a computer has its own Back in the corner) */
  const closeWord = () =>
    poster.dataset.returnRoute === 'case' && !matchMedia('(min-width: 1180px)').matches
      ? 'Back'
      : 'Done';
  async function openPoster() {
    posterData = null;
    posterPreview = null;
    resetPosterProgress();
    el('posterSave').disabled = true;
    el('posterSave').hidden = true; // only once a new photo is chosen
    el('posterClose').textContent = closeWord();
    el('posterNote').textContent = '';
    extrasMsg.textContent = '';
    poster.classList.remove('poster-big');
    delete el('posterFrame').dataset.full;
    poster.showModal();
    loadExtras();
    loadSet();
    try {
      await loadSavedPoster();
    } catch (e) {
      if (el('posterFrame').dataset.state === 'loading') el('posterFrame').dataset.state = 'empty';
      el('posterNote').textContent = e.message;
    }
  }
  function closePoster() {
    if (posterSaving) return;
    poster.close();
    posterData = null;
    if (posterUrl) URL.revokeObjectURL(posterUrl);
    posterUrl = null;
    el('posterCurrentVideo').pause();
  }
  el('posterClose').onclick = closePoster;
  poster.addEventListener('cancel', (event) => {
    if (posterSaving || poster.dataset.returnRoute === 'case')
      event.preventDefault(); // saving, or step 2 of Prepare case: Esc never closes it (the buttons do)
    else {
      posterData = null;
      if (posterUrl) URL.revokeObjectURL(posterUrl);
      posterUrl = null;
      el('posterCurrentVideo').pause();
    }
  });
  /* a photo the way it is saved: a sharp JPEG, and its small copy */
  async function photoData(f) {
    if (!f.type.startsWith('image/') || f.size > 20000000)
      throw Error('Choose a photo (under 20 MB) or an MP4 video.');
    const bitmap = await createImageBitmap(f);
    const scale = Math.min(1, 2560 / Math.max(bitmap.width, bitmap.height)); // sharp: sent uncompressed
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bitmap.width * scale));
    c.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = c.getContext('2d');
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(bitmap, 0, 0, c.width, c.height);
    bitmap.close();
    return { data: c.toDataURL('image/jpeg', 0.95), small: await shrink(c, 480).catch(() => null) };
  }
  /* Case setup (case-setup.js): a photo, video or PDF chosen there is saved exactly like here, without this screen.
     onProgress(percent, saving) */
  async function addFile(kind, f, onProgress) {
    if (f.size > 15_000_000) throw Error('Choose a ' + LABELS[kind] + ' under 15 MB.');
    const saved = await uploadFile(
      '/group-extras-file',
      f,
      { 'X-Extra-Kind': kind, 'X-File-Name': encodeURIComponent(f.name) },
      (sent, total, phase) =>
        onProgress?.(
          total ? Math.min(99, Math.floor((sent / total) * 100)) : 0,
          phase === 'saving',
        ),
    );
    dispatchEvent(new CustomEvent('group-extras-changed'));
    return saved;
  }
  async function addPoster(f, onProgress) {
    if (f.type.startsWith('video/')) {
      await addFile('video', f, onProgress);
      await api('/group-extras', { action: 'text_on', value: 'video' }); // the message text goes with it
      dispatchEvent(new CustomEvent('group-extras-changed'));
      return;
    }
    const { data, small } = await photoData(f);
    await uploadPosterWithProgress(data, onProgress, small);
    if (small) await rememberPreview(data, small);
    dispatchEvent(new Event('poster-changed'));
  }
  /* A photo: shown sharp at once, saved at once (Save photo is only the Retry button). A video: it is the message's video (saved at once). */
  async function choosePoster(f) {
    if (posterSaving || !f) return;
    resetPosterProgress();
    posterData = null;
    el('posterSave').disabled = true;
    try {
      if (f.type.startsWith('video/')) {
        // a video is the message's video: saved in the Video place, and the message text goes with it
        if (await uploadExtra('video', f))
          await extrasCall(
            { action: 'text_on', value: 'video' },
            'Video saved. The message text goes with it.',
          );
        return;
      }
      ({ data: posterData, small: posterPreview } = await photoData(f));
      if (posterUrl) URL.revokeObjectURL(posterUrl);
      posterUrl = null;
      showPicture(posterData);
      el('posterSave').hidden = false;
      el('posterSave').disabled = false;
      el('posterClose').textContent = 'Cancel';
      await savePoster(); // a changed poster changes everywhere at once: no second tap, no button below the fold
    } catch (e) {
      el('posterNote').textContent = e.message;
    }
  }
  el('posterFile').onchange = () => {
    const f = el('posterFile').files[0];
    el('posterFile').value = '';
    choosePoster(f);
  };
  async function savePoster() {
    if (!posterData || posterSaving) return;
    posterSaving = true;
    el('posterSave').disabled = true;
    el('posterClose').disabled = true;
    el('posterFile').disabled = true;
    const isVideo = posterData.startsWith('data:video/');
    el('posterNote').textContent = '';
    setPosterProgress(0, 'Uploading ' + (isVideo ? 'video' : 'picture') + ' · 0%');
    try {
      await uploadPosterWithProgress(posterData, (percent, uploaded) => {
        setPosterProgress(
          percent,
          uploaded ? 'Upload complete · saving securely…' : 'Uploading · ' + percent + '%',
          uploaded ? 'saving' : 'uploading',
        );
      });
      setPosterProgress(100, 'Saved successfully', 'saved');
      if (posterPreview) await rememberPreview(posterData, posterPreview);
      el('posterNote').textContent = isVideo
        ? '✓ Video saved for groups and DMs.'
        : '✓ Poster saved. It is the new poster in groups, DMs and every screen.';
      window.dispatchEvent(new Event('poster-changed'));
      posterData = null;
      el('posterSave').hidden = true;
      el('posterClose').textContent = closeWord();
      notice(isVideo ? 'Video saved for groups and DMs.' : 'Poster saved for groups and DMs.');
      // the confirmed 100% stays visible a moment; the dialog stays open for the other files
      setTimeout(() => {
        if (!posterSaving && !posterData) resetPosterProgress();
      }, 1800);
    } catch (e) {
      el('posterProgress').dataset.state = 'error';
      el('posterProgressText').textContent = 'Save not confirmed';
      el('posterNote').textContent = e.message + ' Tap Retry save.';
      el('posterSave').textContent = 'Retry save';
      el('posterSave').disabled = false;
      el('posterSave').scrollIntoView?.({ block: 'nearest' });
    } finally {
      posterSaving = false;
      el('posterClose').disabled = false;
      el('posterFile').disabled = false;
    }
  }
  el('posterSave').onclick = savePoster; // only seen again as Retry save
  /* Add numbers: paste "1. Name - number" lines; each number is saved to the matching donor (GIKI group, no duplicates). */
  const numbers = make('dialog', 'donor-form-dialog numbers-dialog');
  numbers.id = 'donorNumbersDialog';
  numbers.setAttribute('aria-label', 'Add numbers to GIKI donors');
  numbers.innerHTML = `<h2>Add numbers</h2><label for="numbersText">Paste the list: number, name, phone</label><textarea id="numbersText" rows="8" autocomplete="off" spellcheck="false" placeholder="1. Name Giki - +92 300 1234567"></textarea><div id="numbersResult" class="paste-result" role="status" aria-live="polite"></div><div class="donor-form-actions"><button type="button" id="numbersCancel">Close</button><button type="button" class="primary" id="numbersSave">Save numbers</button></div>`;
  document.body.append(numbers);
  el('donorNumbers').onclick = () => {
    el('numbersResult').textContent = '';
    numbers.showModal();
    el('numbersText').focus({ preventScroll: true });
  };
  el('numbersCancel').onclick = () => numbers.close();
  /* Destructive buttons need two taps, so they are never pressed by accident. */
  function twoTap(label, armedLabel, run) {
    const btn = make('button', 'numbers-remove', label);
    btn.type = 'button';
    let armed = 0;
    const reset = () => {
      armed = 0;
      btn.textContent = label;
      delete btn.dataset.armed;
    };
    btn.onclick = async () => {
      if (!armed) {
        btn.textContent = armedLabel;
        btn.dataset.armed = '1';
        armed = setTimeout(reset, 4000);
        return;
      }
      clearTimeout(armed);
      reset();
      btn.disabled = true;
      try {
        await run();
      } catch (e) {
        el('numbersResult').textContent = e.message;
      } finally {
        btn.disabled = false;
      }
    };
    numbers.querySelector('.donor-form-actions').before(btn);
    return btn;
  }
  /* One step for "delete and add everything again": the pasted list is checked first, so a bad paste changes nothing. */
  twoTap(
    'Replace GIKI list with the pasted one',
    'Tap again to replace the GIKI list',
    async () => {
      if (!el('numbersText').value.trim()) {
        el('numbersResult').textContent = 'Paste the list first.';
        return;
      }
      el('numbersResult').textContent = 'Replacing…';
      const r = await api('/donors', {
        action: 'group_numbers',
        text: el('numbersText').value,
        group: 'GIKI',
        replace: true,
      });
      el('numbersText').value = '';
      el('numbersResult').textContent = '✓ ' + r.reply;
      await refresh(true);
    },
  );
  twoTap('Remove all GIKI donors', 'Tap again to remove all GIKI', async () => {
    el('numbersResult').textContent = 'Removing…';
    const r = await api('/donors', { action: 'remove_group', group: 'GIKI' });
    el('numbersResult').textContent = '✓ ' + r.reply;
    await refresh(true);
  });
  el('numbersSave').onclick = async () => {
    const b = el('numbersSave');
    if (!el('numbersText').value.trim()) return;
    b.disabled = true;
    el('numbersResult').textContent = 'Saving…';
    try {
      const r = await api('/donors', {
        action: 'group_numbers',
        text: el('numbersText').value,
        group: 'GIKI',
      });
      el('numbersText').value = '';
      el('numbersResult').textContent = '✓ ' + r.reply;
      await refresh(true);
    } catch (e) {
      el('numbersResult').textContent = e.message;
    } finally {
      b.disabled = false;
    }
  };
  const paste = make('dialog', 'donor-form-dialog paste-dialog');
  paste.id = 'donorPasteDialog';
  paste.setAttribute('aria-label', 'Bulk message');
  paste.innerHTML = `<h2>Bulk message</h2><label for="pastePeople" class="paste-step-list">Numbers and names</label><textarea id="pastePeople" name="recipients" rows="5" autocomplete="off" spellcheck="false" placeholder="0300 1234567, Ali
Ayesha, +92 301 1234567" aria-describedby="pasteResult"></textarea><div id="pasteResult" class="paste-result" role="status" aria-live="polite"></div><ol id="pastePlan" class="paste-plan" aria-label="Planned send times" hidden></ol><label for="pasteGap" class="paste-step-time">Gap between DMs</label><select id="pasteGap" class="paste-step-time" name="gap_minutes">${Array.from({ length: 10 }, (_, i) => `<option value="${i + 1}" ${i === 3 ? 'selected' : ''}>${i + 1} minute${i ? 's' : ''}</option>`).join('')}</select><label for="pasteMessage" class="paste-step-time">Your message (optional)</label><textarea id="pasteMessage" class="paste-step-time" rows="3" maxlength="8000" placeholder="Write any message…"></textarea><p class="paste-step-time">{name} uses the pasted name; no name uses Bhai. Leave blank to use saved messages.</p><label class="paste-step-time batch-fresh"><input type="checkbox" id="pastePoster" checked> Attach poster</label><label for="pasteMedia" class="paste-step-time">Attach media</label><input id="pasteMedia" class="paste-step-time" type="file" accept="image/jpeg,image/png,image/webp,video/mp4,application/pdf"><p id="pasteMediaNote" class="paste-step-time" role="status"></p><div class="donor-form-actions"><button type="button" id="pasteCancel">Cancel</button><button type="button" id="pasteBack" class="paste-step-time">← Back</button><button type="button" class="primary paste-step-list" id="pasteNext" disabled>DM all</button><button type="button" class="primary paste-step-time" id="pasteStart" disabled>Start DMs now</button></div>`;
  document.body.append(paste);
  let pasteAttachment = null,
    mediaPending = false;
  el('pasteMedia').onchange = async () => {
    pasteAttachment = null;
    const file = el('pasteMedia').files[0];
    if (!file) {
      el('pasteMediaNote').textContent = 'No extra attachment.';
      return;
    }
    if (file.size > 15000000) {
      el('pasteMedia').value = '';
      el('pasteMediaNote').textContent = 'Choose a file under 15 MB.';
      return;
    }
    mediaPending = true;
    el('pasteStart').disabled = true;
    el('pasteMediaNote').textContent = 'Uploading privately…';
    try {
      const data = await new Promise((ok, no) => {
        const r = new FileReader();
        r.onload = () => ok(r.result);
        r.onerror = () => no(Error('Could not read file.'));
        r.readAsDataURL(file);
      });
      const mime =
        file.type ||
        {
          pdf: 'application/pdf',
          mp4: 'video/mp4',
          jpg: 'image/jpeg',
          jpeg: 'image/jpeg',
          png: 'image/png',
          webp: 'image/webp',
        }[file.name.split('.').pop().toLowerCase()];
      const payload = mime
        ? data.replace(/^data:[^;]*;base64,/, 'data:' + mime + ';base64,')
        : data;
      const result = await api('/upload-image', { use: 'bulk', data: payload });
      pasteAttachment = result.id;
      el('pastePoster').checked = false;
      el('pasteMediaNote').textContent = file.name + ' ready.';
    } catch (e) {
      el('pasteMediaNote').textContent = e.message;
      el('pasteMedia').value = '';
    } finally {
      mediaPending = false;
      el('pasteStart').disabled = !pasteToken || pastePending;
    }
  };
  let pasteTimer,
    pasteEpoch = 0,
    pasteToken = null,
    pastePending = false;
  /* Two steps: 1) paste and check the numbered list, 2) choose the gap and see every send time, then start. */
  function pasteStep(step) {
    paste.dataset.step = step;
    if (step === 'time') el('pasteStart').focus({ preventScroll: true });
  }
  function openPaste() {
    pasteStep('list');
    paste.showModal();
    el('pastePeople').focus({ preventScroll: true });
  }
  el('pasteNext').onclick = () => {
    if (pasteToken) pasteStep('time');
  };
  el('pasteBack').onclick = () => pasteStep('list');
  el('sendMoreDonors').onclick = openPaste;
  el('donorBulk').onclick = openPaste;
  el('pasteCancel').onclick = () => paste.close();
  el('pastePeople').oninput = () => {
    const epoch = ++pasteEpoch;
    clearTimeout(pasteTimer);
    pasteToken = null;
    el('pasteStart').disabled = true;
    el('pasteNext').disabled = true;
    el('pastePeople').removeAttribute('aria-invalid');
    el('pasteResult').textContent = 'Checking names and numbers…';
    if (!el('pastePeople').value.trim()) {
      el('pastePlan').hidden = true;
      el('pasteResult').textContent = '';
      return;
    }
    pasteTimer = setTimeout(async () => {
      try {
        const d = await api('/donor-paste', {
          action: 'preview',
          text: el('pastePeople').value,
          gap_seconds: Number(el('pasteGap').value) * 60,
        });
        if (epoch !== pasteEpoch) return;
        pasteToken = d.token;
        el('pasteResult').textContent =
          d.count +
          ' recipient' +
          (d.count === 1 ? '' : 's') +
          ' ready' +
          (d.duplicates ? ' · ' + d.duplicates + ' duplicate(s) removed' : '') +
          (d.count > 1 ? ' · everyone is scheduled below' : '');
        drawPlan(d);
        el('pasteStart').disabled = pastePending;
        el('pasteNext').disabled = !d.count;
        el('pasteNext').textContent = 'DM all ' + d.count;
      } catch (e) {
        if (epoch !== pasteEpoch) return;
        el('pastePeople').setAttribute('aria-invalid', 'true');
        el('pasteResult').textContent = e.message;
        el('pastePlan').hidden = true;
      }
    }, 400);
  };
  /* Every recipient with the clock time it will go out, shown before anything is sent. */
  function clock(at) {
    return at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
  function span(seconds) {
    const m = Math.round(seconds / 60);
    return m < 1
      ? 'now'
      : m < 60
        ? m + ' min'
        : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : '');
  }
  function drawPlan(d) {
    const list = el('pastePlan');
    list.textContent = '';
    const start = Date.now();
    for (const item of d.plan || []) {
      const li = make('li', '');
      li.append(
        make('span', 'plan-n', item.position),
        make('span', 'plan-name', item.name),
        make(
          'span',
          'plan-when',
          item.after_seconds
            ? clock(new Date(start + item.after_seconds * 1000)) +
                ' · in ' +
                span(item.after_seconds)
            : 'Now',
        ),
      );
      list.append(li);
    }
    list.hidden = !(d.plan || []).length;
    if (d.plan?.length > 1) {
      const last = d.plan.at(-1),
        foot = make(
          'li',
          'plan-total',
          'All ' +
            d.plan.length +
            ' done by about ' +
            clock(new Date(start + last.after_seconds * 1000)) +
            ' (about ' +
            span(d.total_seconds) +
            ' after the first)',
        );
      list.append(foot);
    }
  }
  el('pasteGap').onchange = () => {
    if (el('pastePeople').value.trim()) el('pastePeople').oninput();
  };
  el('pasteStart').onclick = async () => {
    if (pastePending || mediaPending || !pasteToken) return;
    if (!el('pasteMessage').value.trim() && !(await firstLook())) return;
    pastePending = true;
    el('pasteStart').disabled = true;
    const token = pasteToken;
    pasteToken = null;
    el('pasteResult').textContent = 'Starting your donor batch…';
    try {
      const r = await api('/donor-paste', {
        action: 'start',
        token,
        gap_seconds: Number(el('pasteGap').value) * 60,
        request_id: requestId(),
        poster: !pasteAttachment && el('pastePoster').checked,
        ...(pasteAttachment ? { attachment: pasteAttachment } : {}),
        ...(el('pasteMessage').value.trim() ? { message: el('pasteMessage').value } : {}),
      });
      paste.close();
      pasteAttachment = null;
      el('pasteMedia').value = '';
      el('pastePeople').value = '';
      el('pasteMessage').value = '';
      el('pasteResult').textContent = 'Numbers are hidden in the recipient preview.';
      el('pastePlan').hidden = true;
      el('pastePlan').textContent = '';
      await open();
      notice(r.reply);
    } catch (e) {
      el('pasteResult').textContent =
        e.message +
        ' Check Donors for saved contacts and delivery results. Nothing is retried automatically.';
    } finally {
      pastePending = false;
    }
  };
  try {
    el('donorSearch').value = sessionStorage.getItem('givelife-donor-search') || '';
  } catch (e) {}
  page.querySelector('.donor-tabs').addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    const tabs = [...e.currentTarget.querySelectorAll('[role=tab]')];
    const index = tabs.indexOf(e.target);
    if (index < 0) return;
    e.preventDefault();
    const next =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? tabs.length - 1
          : (index + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    tabs[next].click();
    tabs[next].focus({ preventScroll: true });
  });
  window.DonorHub = {
    open,
    show,
    hide,
    isOpen: () => page.open,
    refresh,
    openPoster,
    addPoster,
    addFile,
    openBaseMessage,
    openResumeChoice,
    restoreVolunteerTiming() {
      if (!volSendPlan) return false;
      paintVolunteerTiming();
      if (!volTiming.open) volTiming.showModal();
      return true;
    },
    privateChatText: (text) =>
      /\bdonors?\b/i.test(text)
        ? String(text).replace(/(?:\+|00)?\d[\d ()-]{6,23}\d/g, '[number hidden]')
        : text,
  };
  function wrapMark(input, mark) {
    if (input.selectionStart === input.selectionEnd) return input.focus();
    window.waMark.apply(input, mark);
  }

  async function openBaseMessage() {
    const path = Nav.path();
    if (!bankData) {
      try {
        const loaded = await api('/donor-messages');
        if (Nav.path() !== path || !page.open) return;
        bankData = loaded;
      } catch (error) {
        notice(error.message, true);
        if (Nav.path() === path && path.endsWith('/base'))
          Nav.returnTo(path.split('/').slice(0, -1).join('/'));
        return;
      }
    }
    let d = el('baseMessageDialog');
    if (!d) {
      d = document.createElement('dialog');
      d.id = 'baseMessageDialog';
      d.className = 'base-dialog';
      d.setAttribute('aria-label', 'Base message');
      d.innerHTML =
        '<form method="dialog"><h2>Base message</h2><p>The 10 versions are written from this. Saving keeps only this message until you press Generate 10 versions.</p><div class="base-tools"><button type="button" data-mark="*" aria-label="Bold"><b>B</b></button><button type="button" data-mark="_" aria-label="Italic"><i>I</i></button></div><textarea id="baseMessageText" rows="14" aria-label="Base message"></textarea><p id="baseMessageNote" role="status"></p><div class="base-actions"><button type="button" id="baseMessageCancel">Cancel</button><button type="button" id="baseMessageSave" class="primary">Save base message</button></div></form>';
      document.body.append(d);
      for (const b of d.querySelectorAll('[data-mark]')) {
        b.onmousedown = (e) => e.preventDefault();
        b.onclick = () => wrapMark(el('baseMessageText'), b.dataset.mark);
      }
      el('baseMessageCancel').onclick = () => d.close();
      el('baseMessageSave').onclick = async () => {
        const text = el('baseMessageText').value.trim();
        if (!text) return;
        const note = el('baseMessageNote');
        if (
          bankData &&
          bankData.items.length > 1 &&
          !confirm('This replaces all the versions with just this base message. Continue?')
        )
          return;
        el('baseMessageSave').disabled = true;
        try {
          const r = await api('/donor-messages', { action: 'base', text });
          bankData = null;
          note.textContent = r.reply || 'Saved.';
          await showMessages(true);
          d.close();
        } catch (e) {
          note.textContent = e.message;
        } finally {
          el('baseMessageSave').disabled = false;
        }
      };
    }
    const existing = bankData?.items?.[0]?.text || '';
    el('baseMessageText').value = existing;
    d.showModal();
  }

  document.addEventListener('donors-changed', () => {
    bankData = null;
    if (page.open) {
      refresh(true);
      poll();
      loadVolunteers().then(() => {
        if (onVolScreen()) showVolunteers(true);
      });
    }
  });
})();
