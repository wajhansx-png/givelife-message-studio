(() => {
  const $ = (id) => document.getElementById(id);
  const screen = document.createElement('section');
  screen.id = 'messageFocus';
  screen.hidden = true;
  screen.innerHTML = `<header><span id="focusState" role="status" aria-live="polite"></span><button type="button" id="focusPaste" title="One tap: the message you copied (from ChatGPT or anywhere) becomes this message, saved. Tap Undo to go back.">Paste</button><button type="button" id="focusStyleFix" class="focus-fix" title="Same words in your style: bold and italic lines, and anything missing added. Nothing new is written.">Style fix</button><span class="focus-styles" role="group" aria-label="Write a new message"><button type="button" data-lang="ur" aria-pressed="false" title="New message: Urdu hook + English">Urdu + English</button><button type="button" data-lang="en" aria-pressed="false" title="New message in English">English</button><button type="button" data-trigger aria-pressed="false" title="Makes the message on screen stronger (same story, same language). Press it again for even stronger.">Trigger</button></span></header><div class="focus-workspace"><main class="focus-paper"><div id="focusFormatted" tabindex="0" aria-label="Message preview"></div><textarea id="focusText" aria-label="Edit WhatsApp message" spellcheck="true" hidden></textarea></main><aside class="focus-rail" aria-label="Message tools"><button id="focusEdit">Edit</button><button id="focusCopy">Copy</button><button id="focusNext">Next version</button><small id="focusVersion">Original</small><button id="focusPoster">Change poster</button><button data-mark="*"><b>Bold</b></button><button data-mark="_"><i>Italic</i></button><button data-emoji="💔">💔 Heart</button><button data-emoji="🤲">🤲 Dua</button><button id="focusRetry">Generate 5 Versions</button></aside></div>`;
  document.body.append(screen);
  // Scroll targets must clear the sticky tool dock at every viewport size.
  const focusDock = screen.querySelector('.focus-rail');
  new ResizeObserver(() => {
    screen.style.setProperty('--focus-dock-height', focusDock.offsetHeight + 'px');
    screen.style.setProperty(
      '--focus-header-height',
      screen.querySelector('header').offsetHeight + 'px',
    );
  }).observe(focusDock);
  const dmPanel = document.querySelector('.dm-send'),
    dmAnchor = document.createComment('DM sending panel home');
  if (dmPanel) dmPanel.before(dmAnchor);
  function placeDmPanel(on) {
    screen.classList.toggle('with-dm', on);
    if (!dmPanel) return;
    if (on) screen.querySelector('.focus-workspace').append(dmPanel);
    else if (dmAnchor.parentNode) dmAnchor.after(dmPanel);
  }
  const groupPanel = document.querySelector('.group-send'),
    groupAnchor = document.createComment('Group sending panel home');
  if (groupPanel) groupPanel.before(groupAnchor);
  function placeGroupPanel(on) {
    screen.classList.toggle('with-group', on);
    if (!groupPanel) return;
    if (on) screen.querySelector('.focus-workspace').append(groupPanel);
    else if (groupAnchor.parentNode) groupAnchor.after(groupPanel);
  }
  for (const button of groupPanel?.querySelectorAll('[data-group],#sendAll,[data-test]') || []) {
    const original = button.onclick;
    button.onclick = async (e) => {
      if (actionBusy) return;
      actionBusy = true;
      try {
        // Only while the reader is open does its text decide what is sent. From the home page the reader is closed
        // (often never opened: its box is empty), and writing its text here emptied the message, so the next saved
        // version was fetched and saved as the base: every Send quietly swapped the owner's message.
        if (!screen.hidden) {
          if (!ready || rewriting) return;
          const epoch = loading;
          if (editing) edit(false);
          await save();
          if (!current(epoch)) return;
          if (row?.source || $('focusText').value)
            $('group').value = row?.source || $('focusText').value;
        }
        await original?.call(button, e);
      } catch (error) {
        status(error.message);
      } finally {
        actionBusy = false;
        if (!screen.hidden) genButton();
      }
    };
  }
  const saveBase = document.createElement('button');
  saveBase.id = 'focusSave';
  saveBase.textContent = 'Save Base Message';
  saveBase.title = 'Save this message only. No versions are written.';
  screen.querySelector('.focus-rail').insertBefore(saveBase, $('focusCopy'));
  saveBase.textContent = 'Save Base';
  const baseDialog = document.createElement('dialog');
  baseDialog.id = 'focusBaseDialog';
  baseDialog.className = 'focus-base-dialog';
  baseDialog.setAttribute('aria-label', 'Save base message');
  baseDialog.innerHTML =
    '<h2>Save base message?</h2><p id="focusBaseNote"></p><div class="focus-base-actions"><button type="button" id="focusBaseCancel">Cancel</button><button type="button" class="primary" id="focusBaseSave">Save</button></div>';
  document.body.append(baseDialog);
  let baseRewrite = false; // true when this save replaces saved versions: new ones are then written from it
  let dirtyBefore = false,
    baseDone = false;
  saveBase.onclick = () => {
    if (!ready || baseDialog.open) return;
    if (editing) edit(false, true); // close the editor but keep the edit for this dialog (Save or Cancel)
    dirtyBefore = dirty;
    baseDone = false;
    // a version shown with ‹ › is a different text from the base: saving makes THAT version the base
    if (row && $('focusText').value !== row.source && $('focusText').value !== saving) dirty = true;
    const hasVersions = (row?.items?.length || 0) > 0;
    baseRewrite = dirty && hasVersions;
    $('focusBaseNote').textContent = !dirty
      ? 'Nothing has changed. This is already your base message.'
      : hasVersions
        ? 'This message becomes your base message. The ' +
          row.items.length +
          ' saved versions came from the old text, so they are replaced: 5 new versions are written from this one.'
        : 'This becomes your base message. No versions are written.';
    $('focusBaseSave').textContent = !dirty ? 'OK' : baseRewrite ? 'Save + write 5 new' : 'Save';
    baseDialog.showModal();
  };
  $('focusBaseCancel').onclick = () => baseDialog.close();
  // Cancel or Escape: a version only looked at with ‹ › must never be saved as the base later by a swipe or a send
  baseDialog.addEventListener('close', () => {
    if (!baseDone && !baseDialog.open && !screen.hidden) dirty = dirtyBefore;
  });
  $('focusBaseSave').onclick = async () => {
    if (baseDone) return;
    const epoch = loading;
    baseDone = true;
    try {
      const changed = dirty,
        rewrite = baseRewrite && changed;
      await save();
      if (!current(epoch)) return;
      baseDialog.close();
      status(changed ? 'Saved base message ✓' : 'Saved base message · nothing changed');
      if (rewrite) {
        // the saved versions were cleared with the old base: write new ones from the new base
        await generate('generate', epoch);
      }
    } catch (e) {
      if (!current(epoch)) return;
      baseDialog.close();
      status(e.message);
      note(e.message, true);
    }
  };
  const manualButton = document.createElement('button');
  manualButton.id = 'focusManual';
  manualButton.textContent = 'Manual messages';
  screen.querySelector('.focus-rail').append(manualButton);
  const testButton = document.createElement('button');
  testButton.id = 'focusTest';
  testButton.textContent = 'Test';
  testButton.title = 'Send this message to the Test group';
  screen.querySelector('.focus-rail').insertBefore(testButton, $('focusNext'));
  const regen = document.createElement('button');
  regen.id = 'focusRegenerate';
  regen.textContent = 'Replace with fresh 5';
  regen.title = 'Remove the saved versions and write a fresh 5';
  screen.querySelector('.focus-rail').append(regen);
  const backBottom = document.createElement('button');
  backBottom.id = 'focusBack';
  backBottom.className = 'back-action';
  backBottom.textContent = '← Back';
  screen.querySelector('.focus-rail').append(backBottom);
  const manual = document.createElement('dialog');
  manual.id = 'manualMessages';
  manual.setAttribute('aria-label', 'Manual messages');
  manual.innerHTML =
    '<header><b>Add your messages</b><button id="manualClose" aria-label="Close manual messages">×</button></header><div class="manual-nav"><button id="manualPrev">←</button><span id="manualSlot"></span><button id="manualNext">→</button></div><textarea id="manualText" aria-label="Manual message" rows="10" maxlength="10000"></textarea><p id="manualState" role="status"></p><button id="manualSave">Save messages</button>';
  document.body.append(manual);
  let slots = [],
    slot = 0;
  function slotShow() {
    $('manualSlot').textContent = 'Message ' + (slot + 1) + ' / 10';
    $('manualText').value = slots[slot] || '';
  }
  manualButton.onclick = async () => {
    const epoch = loading;
    try {
      if (editing) edit(false);
      await save();
      if (!current(epoch)) return;
      const fresh = await api();
      if (!current(epoch)) return;
      row = fresh;
      slots = Array.from({ length: 10 }, (_, i) => row.manual?.[i] || '');
      slot = 0;
      slotShow();
      $('manualState').textContent = '';
      manual.showModal();
    } catch (e) {
      if (current(epoch)) status(e.message);
    }
  };
  for (const [id, step] of [
    ['manualPrev', -1],
    ['manualNext', 1],
  ])
    $(id).onclick = () => {
      slots[slot] = $('manualText').value;
      slot = (slot + step + 10) % 10;
      slotShow();
    };
  $('manualClose').onclick = () => manual.close();
  $('manualSave').onclick = async () => {
    const epoch = loading;
    slots[slot] = $('manualText').value;
    $('manualSave').disabled = true;
    try {
      const saved = await api({ action: 'manual', messages: slots });
      if (!current(epoch) || !manual.open) return;
      row = saved;
      manual.close();
      status(row.items.length + ' manual messages ready');
      genButton();
    } catch (e) {
      if (current(epoch) && manual.open) $('manualState').textContent = e.message;
    } finally {
      $('manualSave').disabled = false;
    }
  };
  /* Generate: the message on the screen (pasted, edited, a version showing, a Trigger text) becomes the base, and
     the 5 versions are written from it. */
  function shownBecomesBase() {
    const text = $('focusText').value;
    if (text.trim() && row && text !== row.source && text !== saving) dirty = true;
  }
  let saving = ''; // the text a Save in flight carries (a second tap on it must not save it again)
  let writing = false; // a Generate tap is on its way (the save, then the request): a second tap must not start again
  /* The first tap makes Generate rest at once. A second tap while the save or the request is on its way used to run
     "replace" again, which drops the 5 that were being written and starts them over (twice the cost). */
  async function generate(action, epoch) {
    if (!current(epoch) || writing || rewriting || !ready) return;
    writing = true;
    genButton();
    try {
      if (editing) edit(false);
      shownBecomesBase();
      await save();
      if (!current(epoch)) return;
      const asked = $('focusText').value,
        expected = row;
      const result = await api({ action });
      if (!current(epoch) || row !== expected) return;
      row = result;
      if (action === 'regenerate') {
        index = -1;
        // A slow answer never replaces a message the owner changed meanwhile.
        if (!editing && $('focusText').value === asked) paint(row.source);
      }
      rowStatus(row);
      watch();
    } catch (e) {
      if (!current(epoch)) return;
      status(e.message);
      note(e.message, true);
    } finally {
      if (current(epoch)) {
        writing = false;
        genButton();
      }
    }
  }
  regen.onclick = () => generate('regenerate', loading);
  const groupTab = document.querySelector('[data-view-button="group"]');
  if (groupTab) {
    const original = groupTab.onclick;
    groupTab.onclick = (e) => {
      original?.call(groupTab, e);
      location.hash = 'preview';
    };
  }
  let actionBusy = false;
  let ready = false; // the saved message has arrived: Generate and Test wait for it
  let rewriting = false;
  const current = (epoch) => epoch === loading && !screen.hidden;
  for (const button of dmPanel?.querySelectorAll('#sendDm,[data-test="dm"]') || []) {
    const original = button.onclick;
    button.onclick = async (e) => {
      if (actionBusy) return;
      actionBusy = true;
      try {
        if (!screen.hidden) {
          // same rule as Group: the reader's text only counts while the reader is open
          if (!ready || rewriting) return;
          const epoch = loading;
          if (editing) edit(false);
          await save();
          if (!current(epoch)) return;
          if ($('focusText').value) $('dm').value = $('focusText').value;
        }
        await original?.call(button, e);
      } catch (error) {
        status(error.message);
      } finally {
        actionBusy = false;
        if (!screen.hidden) genButton();
      }
    };
  }
  const log = $('log');
  if (log)
    new MutationObserver(() => {
      if (!screen.hidden) {
        const last = log.querySelector('.e:last-of-type');
        if (last) {
          const text = last.cloneNode(true);
          text.querySelectorAll('.message-copy,.reply-feedback').forEach((n) => n.remove());
          status(text.textContent);
        }
      }
    }).observe(log, { childList: true, subtree: true });
  let aiDraft = '', // a text a button wrote that is on screen but not saved
    lastStyled = '', // the last text a style button wrote (typing over it starts the style buttons fresh)
    kind = 'group',
    row = null,
    index = -1,
    editing = false,
    dirty = false,
    loading = 0,
    timer,
    saveChain = Promise.resolve();
  async function api(body) {
    const r = await fetch(
      '/focus-bank' + (body ? '' : '?kind=' + kind),
      body
        ? {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ kind, ...body }),
          }
        : {},
    );
    let d;
    try {
      d = await r.json();
    } catch (e) {
      /* An empty reply means the server is restarting; the saved text is safe. */
      throw Object.assign(Error('The server is restarting. Checking again…'), { restarting: true });
    }
    if (!r.ok) throw Error(d.error || 'Could not save. Your text is still here.');
    return d;
  }
  function syncSavedDrafts(data) {
    for (const k of ['group', 'dm'])
      if (typeof data?.drafts?.[k] === 'string') $(k).value = data.drafts[k];
  }
  // One batch at a time: the button waits while versions are being written.
  function genButton() {
    const b = $('focusRetry'),
      busy = row?.state === 'Generating';
    b.disabled = busy || writing || rewriting || !ready;
    b.textContent = busy ? 'Writing 5…' : 'Generate 5 Versions';
    if ($('focusRegenerate')) $('focusRegenerate').disabled = b.disabled;
    $('focusTest').disabled = actionBusy || rewriting || !ready;
    for (const id of ['focusEdit', 'focusCopy', 'focusSave', 'focusNext', 'focusManual'])
      $(id).disabled = !ready;
  }
  /* One short line. A long generation message shows as "1 of 5 ready ⓘ"; tap it for the full reason. */
  /* Writing versions shows calm progress only (1/5, 2/5 ...), never an error: the app keeps trying by itself. */
  const BATCH_SIZE = 5;
  const isBusy = (d) => d?.state === 'Generating' || (!!d?.retry && d?.state !== 'Ready');
  function progressDone(d) {
    const n = d?.items?.length || 0,
      goal = d?.batch?.goal;
    return goal ? Math.max(0, Math.min(BATCH_SIZE, n - (goal - BATCH_SIZE))) : 0;
  }
  function showProgress(done) {
    const node = $('focusState');
    node.dataset.open = '';
    node.title = '';
    node.onclick = null;
    node.removeAttribute('tabindex');
    if (node.dataset.mode !== 'busy') {
      node.textContent = '';
      const label = document.createElement('span'),
        pips = document.createElement('span'),
        count = document.createElement('b');
      label.className = 'fx-label';
      label.textContent = 'Writing versions';
      pips.className = 'fx-pips';
      pips.setAttribute('aria-hidden', 'true');
      for (let i = 0; i < BATCH_SIZE; i++) pips.append(document.createElement('i'));
      count.className = 'fx-count';
      node.append(label, pips, count);
      node.dataset.mode = 'busy';
    }
    node.querySelectorAll('.fx-pips i').forEach((pip, i) => {
      pip.className = i < done ? 'on' : i === done ? 'next' : '';
    });
    const count = node.querySelector('.fx-count'),
      text = done + '/' + BATCH_SIZE;
    if (count.textContent !== text) {
      count.textContent = text;
      count.classList.remove('pop');
      void count.offsetWidth; /* restart the little pop animation */
      count.classList.add('pop');
    }
    node.setAttribute('aria-label', 'Writing versions ' + done + ' of ' + BATCH_SIZE);
  }
  function rowStatus(d) {
    if (isBusy(d)) return showProgress(progressDone(d));
    const n = d?.items?.length || 0;
    status(n ? n + ' versions ready' : 'Original');
  }
  /* A short note on top of the screen (the status line is hidden on a phone, so a failed write looked like nothing
     happened). */
  const note = (text, error) =>
    dispatchEvent(new CustomEvent('message-note', { detail: { text, error: !!error } }));
  function status(text) {
    const node = $('focusState'),
      full = String(text || ''),
      m = /^(\d+) of (\d+) new versions passed every check\.?\s*(.*)$/s.exec(full);
    node.dataset.open = '';
    node.dataset.mode = '';
    node.removeAttribute('aria-label');
    if (m) {
      node.textContent = m[1] + ' of ' + m[2] + ' new versions ready ⓘ';
      node.title = full;
      node.tabIndex = 0;
      node.onclick = () => {
        const open = node.dataset.open === '1';
        node.dataset.open = open ? '' : '1';
        node.textContent = open ? m[1] + ' of ' + m[2] + ' new versions ready ⓘ' : full;
      };
    } else {
      node.textContent = full;
      node.title = '';
      node.removeAttribute('tabindex');
      node.onclick = null;
    }
  }
  /* The whole message shows at once: mini size, the largest (11–11.5px) at which it fits; a very long one scrolls. */
  function fit(force) {
    const p = $('focusFormatted');
    if (editing) return;
    const vv = String(Math.round(window.visualViewport?.height || innerHeight));
    const key = [p.clientWidth, p.clientHeight, vv, $('focusText').value].join('|');
    if (force !== true && p.dataset.fitKey === key && p.style.fontSize) return; // same box + same text: nothing to measure
    p.dataset.fitKey = key;
    // the screen got taller or shorter (the keyboard opened or closed): search the whole range again, never just
    // one small step from the old size (a long message stayed tiny after Done)
    const fresh = force === true || p.dataset.fitVv !== vv;
    p.dataset.fitVv = vv;
    p.style.setProperty('line-height', '1.3', 'important');
    /* start from the size the last version fitted at: a swipe between versions of one message needs 2-3
       layout passes, not 7 (the layout passes were the stall on a slow phone) */
    const fits = (size) => {
      p.style.setProperty('font-size', size + 'px', 'important');
      return p.scrollHeight <= p.clientHeight + 2;
    };
    let lo = 11,
      hi = 11.5,
      best = lo,
      done = false;
    const prev = fresh ? NaN : parseFloat(p.dataset.fitSize || '');
    if (fresh && fits(hi)) {
      best = hi;
      done = true;
    } else if (prev >= 11 && prev <= 11.5) {
      const a = Math.max(11, prev - 0.8),
        b = Math.min(11.5, prev + 0.5);
      if (fits(b)) {
        best = b;
        done = true;
      } else if (fits(a)) {
        lo = a;
        hi = b;
      }
    }
    for (let i = 0; i < 4 && !done; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) {
        best = mid;
        lo = mid;
      } else hi = mid;
    }
    if (!done && best === 11) fits(best); // never smaller than 11px: a very long message scrolls in its card
    p.dataset.fitSize = String(best);
    p.style.setProperty('font-size', best + 'px', 'important');
    $('focusText').style.fontSize = Math.max(best, 14) + 'px';
  }
  function label() {
    const n = row?.items?.length || 0;
    if (index >= n) index = n - 1; // the shown version was removed
    $('focusVersion').textContent = index < 0 ? 'Original' : index + 1 + ' / ' + n;
    /* for the version dots under the message: how many versions, and which one shows (0 = the original) */
    $('focusVersion').dataset.n = String(n);
    $('focusVersion').dataset.i = String(index + 1);
    // Send / Test on the Group screen send THIS version first (the base: the usual rotation)
    window.focusShownVersion = kind === 'group' && index >= 0 ? row.items[index] : '';
  }
  /* Mini read (owner: "read in one look"): the same text, but a blank line is a small gap and a ——— line is a short
     thin rule, so the whole message is one compact block. Copy and Send still use the exact text. */
  function shown(text) {
    return window
      .waFormat(text)
      .replace(
        /(^|\n)[ \t]*[—–─_-]{3,}[ \t]*(?=\n|$)/g,
        '$1<span class="wa-rule" role="separator"></span>',
      )
      .replace(/\n[ \t]*\n+/g, '<span class="wa-gap"></span>')
      .replace(/\n?(<span class="wa-(?:gap|rule)"[^>]*><\/span>)\n?/g, '$1');
  }
  /* A rewrite just replaced the text: the words that are new glow blue for 2 s, so the change is seen at a glance */
  function glow(before) {
    const old = new Set(
      String(before || '')
        .toLowerCase()
        .match(/[\p{L}\p{N}']+/gu) || [],
    );
    if (!old.size || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const box = $('focusFormatted'),
      walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT),
      nodes = [];
    while (walk.nextNode()) nodes.push(walk.currentNode);
    let marked = 0;
    for (const n of nodes) {
      const parts = n.nodeValue.split(/([\p{L}\p{N}']+)/u);
      if (!parts.some((w, i) => i % 2 && !old.has(w.toLowerCase()))) continue;
      const frag = document.createDocumentFragment();
      parts.forEach((w, i) => {
        if (i % 2 && !old.has(w.toLowerCase())) {
          const m = document.createElement('mark');
          m.className = 'ui2-new-word';
          m.textContent = w;
          frag.append(m);
          marked++;
        } else if (w) frag.append(w);
      });
      n.replaceWith(frag);
    }
    if (!marked) return;
    setTimeout(
      () => box.querySelectorAll('mark.ui2-new-word').forEach((m) => m.classList.add('is-fading')),
      2000,
    );
    setTimeout(
      () => box.querySelectorAll('mark.ui2-new-word').forEach((m) => m.replaceWith(m.textContent)),
      2700,
    );
  }
  function paint(text) {
    aiDraft = ''; // whatever shows now is a saved text (base or version) unless showText marks it again
    delete $('focusVersion').dataset.draft;
    $('focusText').value = text;
    $('focusFormatted').innerHTML = shown(text);
    label();
    requestAnimationFrame(fit);
  }
  function edit(on, keep) {
    const wasEditing = editing;
    editing = on;
    $('focusText').hidden = !on;
    $('focusFormatted').hidden = on;
    $('focusEdit').textContent = on ? 'Done' : 'Edit';
    if (on) clearTimeout(timer);
    if (on) $('focusText').focus({ preventScroll: true });
    else {
      // the owner changed the text by hand: the language / Trigger buttons start fresh on THIS message
      if (
        wasEditing &&
        dirty &&
        $('focusText').value !== lastStyled &&
        typeof resetStyle === 'function'
      )
        resetStyle();
      if (dirty && !keep) save().catch(() => {}); // save already shows the error
      $('focusFormatted').innerHTML = shown($('focusText').value);
      fit();
      // the keyboard closes a moment after Done: measure again once the screen has its full height
      setTimeout(() => fit(true), 250);
      setTimeout(() => fit(true), 700);
      watch();
    }
  }
  async function save() {
    if (!dirty) return saveChain;
    const text = $('focusText').value,
      epoch = loading,
      target = kind;
    dirty = false;
    saving = text;
    status('Saving…');
    saveChain = saveChain
      .catch(() => {})
      .then(async () => {
        try {
          // the revision of the latest save (a save queued behind another one carries the newer revision)
          if (!current(epoch)) return;
          const saved = await api({ action: 'save', kind: target, text, revision: row?.revision });
          if (sessionStorage.getItem('focus-draft-' + target) === text)
            sessionStorage.removeItem('focus-draft-' + target);
          if (!current(epoch)) return;
          row = saved;
          syncSavedDrafts(row);
          if ($('focusText').value === text) sessionStorage.removeItem('focus-draft-' + kind);
          index = -1;
          if (!editing && $('focusText').value === text) paint(text);
          $(kind).value = text;
          status('Saved base message · TEST works · tap Generate 5 Versions for versions');
          genButton();
        } catch (e) {
          if (current(epoch)) {
            dirty = true;
            status(e.message);
            note(e.message, true);
          }
          throw e;
        } finally {
          if (saving === text) saving = '';
        }
      });
    return saveChain;
  }
  function watch() {
    clearTimeout(timer);
    if (screen.hidden || !isBusy(row)) return;
    const epoch = loading,
      expected = row;
    timer = setTimeout(async () => {
      try {
        const d = await api();
        if (!current(epoch) || row !== expected || editing) return;
        row = d;
        if (!aiDraft && (index < 0 || index < (d.items?.length || 0))) label();
        rowStatus(d);
        genButton();
        watch();
      } catch (e) {
        if (!current(epoch) || row !== expected || editing) return;
        /* A hiccup or a restarting server: stay calm, keep the progress on screen, look again. */
        showProgress(progressDone(row));
        watch();
      }
    }, 1000);
  }
  async function open() {
    const epoch = ++loading;
    ready = false;
    writing = false;
    clearTimeout(timer);
    clearTimeout(undoTimer);
    undoText = null;
    pasteBtn.textContent = 'Paste';
    delete pasteBtn.dataset.done;
    row = null;
    index = -1;
    editing = false;
    dirty = false;
    $('focusText').hidden = true;
    $('focusFormatted').hidden = false;
    $('focusEdit').textContent = 'Edit';
    paint('');
    lock(false);
    screen.hidden = false;
    document.body.classList.add('message-focus-open');
    kind = document.body.dataset.view === 'dm' ? 'dm' : 'group';
    screen.dataset.kind = kind; // the PDF / Video ticks under the message follow the message that is open
    dispatchEvent(new Event('reader-kind'));
    styleLang = '';
    styleTrig = false;
    markStyle();
    placeDmPanel(kind === 'dm');
    placeGroupPanel(kind === 'group');
    status('Loading saved message…');
    try {
      // A late response for Group must never replace the active DM (or vice versa).
      await saveChain.catch(() => {});
      if (!current(epoch)) return;
      const loaded = await api();
      if (!current(epoch)) return;
      row = loaded;
      syncSavedDrafts(row);
      index = -1;
      editing = false;
      dirty = false;
      paint(row.source);
      const pending = sessionStorage.getItem('focus-draft-' + kind);
      if (pending && pending !== row.source) {
        paint(pending);
        dirty = true;
        status('Unsaved text restored. Tap Done to save.');
        edit(true);
      } else {
        edit(false);
        if (isBusy(row)) rowStatus(row);
        else
          status(
            row.items?.length
              ? row.items.length + ' versions ready'
              : 'Saved message · Test sends it as it is',
          );
      }
      if (!row.revision && !dirty) {
        dirty = true;
        await save();
      }
      if (!current(epoch)) return;
      ready = true;
      lock(false);
      watch();
    } catch (e) {
      if (!current(epoch)) return;
      status(e.message);
      note(e.message + ' Go back and reopen the message to retry.', true);
    }
  }
  function sync() {
    if (location.hash.replace(/^#\/?/, '') === 'preview') {
      if (screen.hidden) open();
    } else if (!screen.hidden) {
      screen.hidden = true;
      if (baseDialog.open) baseDialog.close();
      if (manual.open) manual.close();
      if ($('ui2Note')) $('ui2Note').hidden = true;
      placeDmPanel(false);
      placeGroupPanel(false);
      document.body.classList.remove('message-focus-open');
      window.focusShownVersion = '';
      clearTimeout(timer);
      ++loading;
    }
  }
  $('focusText').oninput = () => {
    dirty = true;
    sessionStorage.setItem('focus-draft-' + kind, $('focusText').value);
    status('Editing · saved when you tap Done');
  };
  /* Clicking outside the editor saves the edit and leaves editing (buttons in the tool rail keep their own behaviour). */
  document.addEventListener('pointerdown', (e) => {
    if (screen.hidden || !editing || baseDialog.open) return;
    if (
      $('focusText').contains(e.target) ||
      e.target.closest('.focus-rail, .ui2-reader-dock, dialog, #waMarkBar, #ui2Live, #ui2Float')
    )
      return;
    edit(false);
  });
  $('focusEdit').onclick = () => edit(!editing);
  /* A small purple arrow on the card's right edge moves to the next version; the big Next button is retired. */
  {
    const arrow = document.createElement('button');
    arrow.id = 'focusNextArrow';
    arrow.className = 'focus-next-arrow';
    arrow.type = 'button';
    arrow.textContent = '›';
    arrow.title = 'Next version';
    arrow.setAttribute('aria-label', 'Next version');
    arrow.onclick = () => $('focusNext').click();
    const gen = document.createElement('button');
    gen.id = 'focusGenIcon';
    gen.className = 'focus-gen-icon';
    gen.type = 'button';
    gen.textContent = '↻';
    gen.title = 'Generate 5 versions';
    gen.setAttribute('aria-label', 'Generate 5 versions');
    gen.onclick = () => $('focusRetry').click();
    $('focusFormatted').parentElement.append(arrow, gen);
    const more = document.createElement('details');
    more.className = 'focus-rail-more';
    more.innerHTML = '<summary>More</summary><div></div>';
    for (const id of ['focusPoster', 'focusManual', 'focusRetry', 'focusRegenerate'])
      more.lastChild.append($(id));
    screen.querySelector('.focus-rail').insertBefore(more, $('focusBack'));
    document.addEventListener('pointerdown', (e) => {
      if (more.open && !more.contains(e.target)) more.open = false;
    });
  }
  $('focusFormatted').ondblclick = () => edit(true);
  $('focusBack').onclick = async () => {
    const epoch = loading;
    try {
      if (ready) {
        if (editing) edit(false);
        await save();
        if (!current(epoch) || dirty) return;
        sessionStorage.removeItem('focus-draft-' + kind);
      }
      /* go back in history (no new entry), so the phone Back never lands on a stale page */
      if (typeof Nav !== 'undefined' && Nav.top() === 'preview') Nav.leave('preview');
      else location.hash = '';
    } catch (e) {
      if (current(epoch)) status(e.message);
    }
  };
  $('focusCopy').onclick = async () => {
    try {
      await navigator.clipboard.writeText($('focusText').value);
      status('Copied');
      // the button itself says so (the status line is hidden on a phone): every action shows a reaction
      const btn = $('focusCopy');
      btn.textContent = 'Copied';
      btn.dataset.done = '1';
      clearTimeout(btn._t);
      btn._t = setTimeout(() => {
        btn.textContent = 'Copy';
        btn.dataset.done = '';
      }, 1400);
    } catch (e) {
      status('Could not copy. Select the text and copy.');
    }
  };
  /* Next (and, with a swipe the other way, the previous) version: the original, then each saved version, round. */
  /* returns true when the message changed (the swipe slides it in only then) */
  const step = async (dir, swiped) => {
    if (!ready || rewriting) return false;
    const epoch = loading;
    try {
      if (editing) edit(false);
      if (dirty || saving) await save();
      if (!current(epoch)) return false;
      /* the saved versions are already here: change at once, refresh them quietly after (a network wait made
         every swipe stall) */
      if (aiDraft && row?.source) {
        // a new, unsaved text is showing: ‹ or › first goes back to the saved message
        index = -1;
        paint(row.source);
        status('Original');
        return true;
      }
      const expected = row;
      if (!row?.items?.length) {
        const fresh = await api();
        if (!current(epoch) || editing || dirty || row !== expected) return false;
        row = fresh;
      } else
        api()
          .then((fresh) => {
            if (
              current(epoch) &&
              !editing &&
              !dirty &&
              !writing &&
              row === expected &&
              fresh?.items?.length
            ) {
              row = fresh;
              genButton();
              watch();
            }
          })
          .catch(() => {});
      if (!row.items?.length) {
        if (isBusy(row)) rowStatus(row);
        else if (swiped)
          $('focusRetry').click(); // a swipe with no versions yet makes them
        else {
          status('No versions yet. Tap Generate 5 Versions. TEST works without them.');
          note(
            row?.error
              ? 'No versions yet: ' + row.error
              : 'No versions yet. Press Generate to write 5.',
            !!row?.error,
          );
        }
        return false;
      }
      const n = row.items.length + 1;
      index = ((((index + 1 + dir) % n) + n) % n) - 1;
      paint(index < 0 ? row.source : row.items[index]);
      status(
        index < 0
          ? 'Original'
          : 'Version ' + (index + 1) + ' · edit and Done to save as your message',
      );
      return true;
    } catch (e) {
      status(e.message);
      return false;
    }
  };
  $('focusNext').onclick = () => step(1);
  window.focusVersionStep = step;
  $('focusTest').onclick = async () => {
    if (actionBusy || !ready || rewriting) return;
    const epoch = loading;
    actionBusy = true;
    $('focusTest').disabled = true;
    try {
      if (editing) edit(false);
      if (aiDraft && !dirty) {
        // Test sends saved messages only: never make the new text the base without the owner saying so
        const why = 'This new message is not saved yet. Press 💾 Save base first, then Test.';
        status(why);
        note(why, true);
        return;
      }
      await save();
      if (!current(epoch)) return;
      // the message that is open: a DM test must never be written into the Group draft
      $(kind).value = row?.source || $('focusText').value;
      await window.sendTest(kind);
    } catch (error) {
      status(error.message);
    } finally {
      actionBusy = false;
      genButton();
    }
  };
  $('focusPoster').onclick = () => {
    $('posterDialog').dataset.returnRoute = 'preview';
    window.DonorHub.openPoster();
  };
  $('focusRetry').onclick = () => generate('generate', loading);
  screen.querySelectorAll('[data-mark],[data-emoji]').forEach((b) => {
    b.onmousedown = (e) => e.preventDefault();
    b.onclick = () => {
      if (!editing) edit(true);
      const t = $('focusText');
      if (b.dataset.mark) {
        /* Nothing selected: the line the cursor is on, as before. */
        window.waMark.apply(t, b.dataset.mark, { lineIfEmpty: true });
        return;
      }
      t.setRangeText(b.dataset.emoji, t.selectionStart, t.selectionEnd, 'select');
      t.dispatchEvent(new Event('input'));
      t.focus({ preventScroll: true });
    };
  });
  /* Message buttons: pick a language (Urdu + English / English), then Trigger makes it stronger in that same
     language. Each press asks the server for a new message from the live case and puts it in the editor.
     The old text stays one Undo away, and nothing is saved until Done (the normal save path). */
  const STYLE_KEY = { ur: ['ur_en', 'ur_en_more'], en: ['en', 'en_more'] };
  const STYLE_NAME = { ur: 'Urdu + English', en: 'English' };
  let styleLang = '',
    styleTrig = false;
  function resetStyle() {
    styleLang = '';
    styleTrig = false;
    markStyle();
  }
  const styleButtons = () => [...screen.querySelectorAll('.focus-styles button')];
  function markStyle() {
    styleButtons().forEach((x) => {
      const on = x.dataset.lang ? x.dataset.lang === styleLang : !!styleLang && styleTrig;
      x.setAttribute('aria-pressed', String(on));
    });
    dispatchEvent(
      new CustomEvent('message-style-state', { detail: { lang: styleLang, trigger: styleTrig } }),
    );
  }
  const fixBtn = $('focusStyleFix');
  const busy = () => fixBtn.disabled || styleButtons().some((x) => x.disabled);
  const lock = (on) => {
    rewriting = on;
    for (const x of [...styleButtons(), fixBtn]) {
      x.disabled = on || !ready;
      if (!on) x.removeAttribute('aria-busy');
    }
    screen.toggleAttribute('data-rewriting', on);
    genButton();
  };
  /* Put a written or fixed text in front of the owner: replaced in place when typing (one Undo away), otherwise shown
     in the preview as an unsaved draft. Nothing is saved until Save Base (or Edit, then Done). */
  function showText(text, message, version) {
    lastStyled = text;
    const t = $('focusText');
    if (editing) {
      t.focus({ preventScroll: true });
      t.setSelectionRange(0, t.value.length);
      if (!(document.execCommand && document.execCommand('insertText', false, text)))
        t.value = text;
      t.dispatchEvent(new Event('input', { bubbles: true }));
      status(message + ' Edit it if you like, then press Done to save.');
    } else {
      // a written text is only shown: it never replaces the saved base by itself (Back, a swipe or Test used to
      // save it quietly). Save base, Generate, or editing it and Done keep it.
      const before = $('focusText').value;
      paint(text);
      glow(before);
      aiDraft = text;
      $('focusVersion').dataset.draft = '1';
      $('focusVersion').textContent = version;
      status(message + ' Press Save base or Generate to keep it, or Edit to change it.');
    }
  }
  async function writeStyle(lang, trig, b) {
    if (busy()) return;
    const startKind = kind,
      epoch = loading,
      startText = $('focusText').value,
      label = STYLE_NAME[lang] + (trig ? ' Trigger' : '');
    lock(true);
    b.setAttribute('aria-busy', 'true');
    status('Writing: ' + label + '…');
    try {
      const t = $('focusText'),
        r = await fetch('/message-style', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            style: STYLE_KEY[lang][trig ? 1 : 0],
            kind: startKind,
            current: t.value,
          }),
        }),
        d = await r.json().catch(() => ({}));
      if (!r.ok || !d.text)
        throw Error(d.error || 'Could not write a message. Your text is unchanged.');
      if (!current(epoch) || kind !== startKind) return;
      // the owner changed or saved the message while it was writing: a late answer never replaces it
      if (editing || baseDialog.open || writing || $('focusText').value !== startText)
        return void note(
          'Your message changed while ' + label + ' was writing, so it was not used.',
        );
      styleLang = lang;
      styleTrig = false; // Trigger is an action, not a mode: the next button writes plain again
      markStyle();
      showText(d.text, 'Written: ' + label + '.', 'New · not saved');
      note(
        trig
          ? 'Stronger ✓ · press Generate or Save base to keep it'
          : label + ' ✓ · press Generate or Save base to keep it',
      );
    } catch (e) {
      if (!current(epoch)) return;
      status(e.message || 'Could not write a message. Your text is unchanged.');
      note(e.message || 'Could not write a message. Your text is unchanged.', true);
    } finally {
      if (current(epoch)) {
        lock(false);
        b.removeAttribute('aria-busy');
      }
    }
  }
  /* Style fix: the SAME words laid out in the owner's structure (bold hook, italic story, plain verse, amount line,
     bold+italic help line, payment). The server only changes markers and adds what is missing; it never rewrites. */
  let fixTimer = 0;
  /* The status line is hidden on phones, so the button itself says what happened for a moment. */
  const fixSays = (word) => {
    clearTimeout(fixTimer);
    fixBtn.textContent = word;
    fixBtn.dataset.done = '1';
    fixTimer = setTimeout(() => {
      fixBtn.textContent = 'Style fix';
      delete fixBtn.dataset.done;
    }, 2200);
  };
  fixBtn.onmousedown = (e) => e.preventDefault();
  fixBtn.onclick = async () => {
    if (busy()) return;
    const startKind = kind,
      epoch = loading,
      t = $('focusText'),
      startText = t.value;
    if (!t.value.trim())
      return void status('There is no message to fix. Write or open a message first.');
    lock(true);
    fixBtn.setAttribute('aria-busy', 'true');
    status('Fixing the style…');
    try {
      const r = await fetch('/style-fix', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: t.value, kind: startKind }),
        }),
        d = await r.json().catch(() => ({}));
      if (!r.ok || typeof d.text !== 'string')
        throw Error(d.error || 'Could not fix the style. Your text is unchanged.');
      if (!current(epoch) || kind !== startKind) return;
      if (editing || baseDialog.open || writing || t.value !== startText)
        return void note('Your message changed while Style fix was working, so it was not used.');
      if (!d.changed) {
        fixSays('Already in your style ✓');
        return void status('Already in your style. Nothing to fix.');
      }
      fixSays('Fixed ✓');
      showText(d.text, 'Style fixed: ' + (d.changes || []).join(' · ') + '.', 'Fixed · not saved');
    } catch (e) {
      if (!current(epoch)) return;
      status(e.message || 'Could not fix the style. Your text is unchanged.');
      note(e.message || 'Could not fix the style. Your text is unchanged.', true);
    } finally {
      if (current(epoch)) {
        lock(false);
        fixBtn.removeAttribute('aria-busy');
      }
    }
  };
  /* Paste (owner, 2026-12-01: "copy from ChatGPT, Edit, paste, Done is too many steps"): one tap puts the copied
     message in, exactly as copied, and saves it as the base (as Done does). The button then says Undo for a few
     seconds: a tap puts the message back as it was. When the browser does not hand over the copied text, the box
     opens for a long-press Paste instead. */
  const pasteBtn = $('focusPaste');
  let undoText = null,
    undoTimer = 0;
  const pasteSays = (word, undo) => {
    clearTimeout(undoTimer);
    pasteBtn.textContent = word;
    pasteBtn.dataset.done = '1';
    undoTimer = setTimeout(
      () => {
        undoText = null;
        pasteBtn.textContent = 'Paste';
        delete pasteBtn.dataset.done;
      },
      undo ? 6000 : 1800,
    );
  };
  const putSaved = async (text) => {
    const before = $('focusText').value;
    if (editing) edit(false, true);
    paint(text);
    glow(before);
    if (typeof resetStyle === 'function') resetStyle(); // a new message: the language buttons start fresh on it
    dirty = true;
    await save();
  };
  pasteBtn.onmousedown = (e) => e.preventDefault();
  pasteBtn.onclick = async () => {
    if (busy() || pasteBtn.disabled || !ready) return;
    const epoch = loading;
    if (undoText !== null) {
      const back = undoText;
      undoText = null;
      try {
        await putSaved(back);
        pasteSays('Undone ✓');
        note('Your message is back as it was.');
      } catch (e) {
        note(e.message || 'Could not undo. Your message is unchanged.', true);
      }
      return;
    }
    let text = '';
    try {
      text = await navigator.clipboard.readText();
    } catch {
      text = '';
    }
    if (!current(epoch)) return;
    text = String(text || '')
      .replace(/\r\n/g, '\n')
      .trim();
    if (!text) {
      if (!editing) $('focusEdit').click(); // the real Edit, so every screen opens its box the same way
      $('focusText').select();
      return void note('Press and hold in the box, then tap Paste. Then tap Done.');
    }
    if (text === $('focusText').value.trim()) return void pasteSays('Already here ✓');
    const before = $('focusText').value;
    pasteBtn.disabled = true;
    pasteBtn.textContent = 'Pasting…';
    try {
      await putSaved(text);
      if (!current(epoch)) return;
      undoText = before;
      pasteSays('Undo', true);
      note('Pasted and saved. Tap Undo to go back.');
    } catch (e) {
      pasteBtn.textContent = 'Paste';
      note(e.message || 'Could not save the pasted message.', true);
    } finally {
      pasteBtn.disabled = false;
    }
  };
  styleButtons().forEach((b) => {
    b.onmousedown = (e) => e.preventDefault();
    b.onclick = () => {
      const text = $('focusText').value;
      // each button works on its own: a language button writes that language plain; Trigger makes the message
      // that is on screen stronger in ITS language, and only when it is pressed
      if (b.dataset.lang) writeStyle(b.dataset.lang, false, b);
      else {
        const first = text.split('\n').find((l) => l.replace(/[*_\s]/g, '')) || '';
        writeStyle(/[\u0600-\u06FF]/.test(first) ? 'ur' : 'en', true, b);
      }
    };
  });
  /* a base saved on another screen (Case page) or tab: read it again, never keep an old draft over it */
  const baseSaved = (k) => {
    if (k !== kind || editing || dirty) return;
    sessionStorage.removeItem('focus-draft-' + kind);
    if (!screen.hidden) open();
  };
  addEventListener('message-base-saved', (e) => baseSaved(e.detail?.kind));
  addEventListener('storage', (e) => {
    if (e.key !== 'givelife-base-saved' || !e.newValue) return;
    try {
      baseSaved(JSON.parse(e.newValue).kind);
    } catch {
      /* not ours */
    }
  });
  addEventListener('studio-navigate', sync);
  addEventListener('popstate', sync);
  addEventListener('hashchange', sync);
  addEventListener('resize', fit);
  window.focusFit = fit;
  addEventListener('beforeunload', () => {
    if (dirty) sessionStorage.setItem('focus-draft-' + kind, $('focusText').value);
  });
  sync();
})();
