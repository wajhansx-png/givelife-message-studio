/* Private foundation notebook. The password stays on the server, not in localStorage. */
(() => {
  const donor = document.getElementById('donorsPage');
  if (!donor) return;
  const make = (tag, klass, text) => {
    const e = document.createElement(tag);
    if (klass) e.className = klass;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const button = make('button', 'donor-notes-shortcut', 'Notes');
  button.type = 'button';
  button.id = 'donorNotesShortcut';
  button.setAttribute('aria-label', 'Open private foundation notes');
  const header = document.querySelector('.brandbar');
  header?.append(button);

  const page = make('dialog', 'foundation-notes');
  page.id = 'foundationNotes';
  page.setAttribute('aria-label', 'Private foundation notes');
  /* Lock page scroll while notes are open (see notes.css: a class is far cheaper than html:has()). */
  new MutationObserver(() =>
    document.documentElement.classList.toggle('notes-open', page.open),
  ).observe(page, { attributes: true, attributeFilter: ['open'] });
  page.innerHTML = String.raw`
   <section class="notes-shell">
    <header class="notes-head">
     <div class="notes-tabs" id="notesTabs" role="group" aria-label="Page" hidden><button type="button" id="notesTabNotes" data-book="notes" aria-pressed="true">Notes</button><button type="button" id="notesTabData" data-book="data" aria-pressed="false">Our data</button></div>
     <button class="notes-main" type="button" id="notesMain" aria-label="Main page" hidden><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 11l8-7 8 7v8.5a1.5 1.5 0 0 1-1.5 1.5H15v-6H9v6H5.5A1.5 1.5 0 0 1 4 19.5z"/></svg><span>Main page</span></button>
     <button class="notes-back" type="button" id="notesBack" aria-label="Back to Donors"><i>← </i>Back</button>
     <div class="notes-headline"><h1>My Notes</h1></div>
     <span class="notes-sync" id="notesSync" role="status" aria-live="polite"></span>
     <button type="button" class="notes-lock" id="notesLock" hidden>Lock</button>
     <button type="button" class="notes-fullscreen" id="notesFullscreen" aria-pressed="false" title="Hide browser chrome while writing">Full screen</button>
    </header>
    <div class="notes-center" id="notesLocked" hidden>
      <div class="notes-unlock">
       <div class="notes-lock-icon" aria-hidden="true">✦</div>
       <form id="notesUnlockForm" autocomplete="off">
        <label for="notesPassword">Notes password</label>
        <div class="notes-password-row"><input id="notesPassword" type="password" name="notes_password" autocomplete="current-password" required placeholder="Enter password" aria-label="Notes password"><button class="notes-primary" type="submit" id="notesUnlockButton">Unlock notes</button></div>
        <p class="notes-error" id="notesError" role="alert"></p>
       </form>
      </div>
    </div>
    <section class="notes-workspace" id="notesWorkspace" hidden>
      <div class="notes-toolbar" role="toolbar" aria-label="Format your notes">
        <button type="button" id="notesChecklist" aria-label="Checklist" title="Checklist">Checklist</button>
        <button type="button" data-command="insertUnorderedList" title="Bulleted list">Bullets</button>
        <button type="button" id="notesRed" class="notes-red" aria-label="Red text" aria-pressed="false" title="Red text">Red</button>
      </div>
      <div class="notes-paper-scroll">
       <main class="notes-paper">
        <div id="notesEditor" class="notes-editor" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Your foundation notes" data-placeholder="" spellcheck="true"></div>
       </main>
      </div>
      <footer class="notes-foot"><span id="notesHint">Your ideas are private · Saved to GiveLife</span><button type="button" id="notesRetry" hidden>Retry save</button></footer>
    </section>
    <footer class="notes-back-dock" hidden></footer>
   </section>`;
  document.body.append(page);
  const el = (id) => document.getElementById(id);
  // Keep the same Back control in the phone dock and desktop header.
  const backHome = document.createComment('Desktop Notes Back position');
  const notesBack = el('notesBack');
  notesBack.before(backHome);
  const backDock = page.querySelector('.notes-back-dock');
  const phoneBack = matchMedia('(max-width: 899px)');
  const placeBack = () => {
    backDock.hidden = true; // calm writer: Back sits in the top row on every screen
    backHome.after(notesBack);
  };
  placeBack();
  phoneBack.addEventListener('change', placeBack);
  const editor = el('notesEditor'),
    sync = el('notesSync'),
    retry = el('notesRetry');
  /* Text size (18px, 17px on phones) is plain CSS: no controls, nothing to remember. */
  /* Two pages with one editor: My Notes and Our data (groups we are in, numbers …). Each has its own text, its own
     save and its own place; the text of the one that is not on screen waits in `html`. */
  const books = {
    notes: {
      page: 'notes',
      html: '',
      revision: null,
      dirty: false,
      scroll: 'givelife-notes-scroll',
    },
    data: {
      page: 'data',
      html: '',
      revision: null, // nothing came from the server yet
      dirty: false,
      scroll: 'givelife-notes-scroll-data',
    },
  };
  const TAB_KEY = 'givelife-notes-tab';
  const HINTS = { notes: '', data: 'Groups we are in, numbers, links…' };
  let book = books.notes;
  const textOf = (b) => (b === book ? editor.innerHTML : b.html);
  const unsaved = () => books.notes.dirty || books.data.dirty;
  let loaded = false,
    saving = null, // the save on its way
    saveTimer = null;
  // Writing mode is fully quiet. Hover the top 125px (desktop), tap the top
  // edge (touch), or press Alt+T (keyboard) to reveal actions. Editor focus
  // alone must NOT reveal the toolbar: typing should never feel distracting.
  const notesHead = page.querySelector('.notes-head'),
    notesToolbar = page.querySelector('.notes-toolbar');
  const fullscreenButton = el('notesFullscreen');
  /* Edit tools live in a hidden side panel. Slim handles on both screen edges open it (mouse or
     thumb, either side); Esc, the handle, outside taps on narrow screens and typing close it. */
  const wideNotes = matchMedia('(min-width: 900px)'); // at this width the tools sit beside the box
  notesToolbar.id = 'notesTools';
  const edges = ['left', 'right'].map((side) => {
    const b = make('button', 'notes-edge', '⋮');
    b.type = 'button';
    b.dataset.side = side;
    b.title = 'Text tools';
    b.setAttribute('aria-controls', 'notesTools');
    b.setAttribute('aria-expanded', 'false');
    b.setAttribute('aria-label', 'Text tools, ' + side + ' side');
    // Keep the selection and the on-screen keyboard.
    b.addEventListener('mousedown', (e) => e.preventDefault());
    b.onclick = () => {
      const open = page.dataset.tools === 'open' && page.dataset.toolsSide === side;
      setTools(open ? 'closed' : 'open', side);
    };
    return b;
  });
  page.dataset.tools = 'closed';
  page.dataset.toolsSide = 'right';
  function setTools(state, side) {
    if (page.dataset.mode !== 'writing') state = 'closed';
    if (side) page.dataset.toolsSide = side;
    page.dataset.tools = state;
    for (const b of edges) {
      const on = state === 'open' && b.dataset.side === page.dataset.toolsSide;
      b.setAttribute('aria-expanded', String(on));
      b.textContent = on ? '✕' : '⋮';
      b.title = on ? 'Close text tools' : 'Text tools';
    }
  }
  editor.addEventListener('beforeinput', (e) => {
    const typing = /^insert(Text|Paragraph|LineBreak|FromPaste|Replacement)$/.test(e.inputType);
    if (page.dataset.tools === 'open' && typing) setTools('closed');
  });
  editor.addEventListener('pointerdown', () => {
    if (page.dataset.tools === 'open' && !wideNotes.matches) setTools('closed');
  });
  // Keep the same formatting controls beside the editor at every screen size.
  el('notesWorkspace').prepend(notesToolbar);
  el('notesWorkspace').append(...edges);
  page.dataset.mode = 'loading';
  page.dataset.controls = 'closed';
  function revealControls() {
    if (page.dataset.mode === 'writing') page.dataset.controls = 'open';
  }
  function concealControls(force = false) {
    if (page.dataset.mode !== 'writing') return;
    if (
      !force &&
      (notesHead.contains(document.activeElement) || notesToolbar.contains(document.activeElement))
    )
      return;
    page.dataset.controls = 'closed';
  }
  page.addEventListener('pointermove', (event) => {
    if (page.dataset.mode !== 'writing' || event.pointerType === 'touch') return;
    const top = event.clientY - page.getBoundingClientRect().top;
    if (top <= 125) revealControls();
    else if (top > 160 && !notesHead.contains(event.target) && !notesToolbar.contains(event.target))
      concealControls(true);
  });
  page.addEventListener('pointerleave', () => concealControls());
  page.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'touch' || page.dataset.mode !== 'writing') return;
    const top = event.clientY - page.getBoundingClientRect().top;
    if (top <= 38 && !notesHead.contains(event.target) && !notesToolbar.contains(event.target)) {
      event.preventDefault();
      page.dataset.controls = page.dataset.controls === 'open' ? 'closed' : 'open';
    }
  });
  page.addEventListener('focusin', (event) => {
    if (notesHead.contains(event.target) || notesToolbar.contains(event.target)) revealControls();
  });
  let shortcutFocusPending = false,
    shortcutFocusRevision = 0;
  page.addEventListener(
    'pointerdown',
    () => {
      shortcutFocusRevision++;
    },
    true,
  );
  document.addEventListener('keyup', (event) => {
    if (event.key !== 'Alt' || !shortcutFocusPending) return;
    shortcutFocusPending = false;
    requestAnimationFrame(() => {
      if (page.open && page.dataset.mode === 'writing' && page.dataset.controls === 'open')
        notesToolbar.querySelector('button:not([disabled])')?.focus({ preventScroll: true });
    });
  });
  document.addEventListener('keydown', (event) => {
    if (!page.open || page.dataset.mode !== 'writing') return;
    if (event.altKey && !event.ctrlKey && !event.metaKey && event.key.toLowerCase() === 't') {
      event.preventDefault();
      page.dataset.controls = page.dataset.controls === 'open' ? 'closed' : 'open';
      setTools(page.dataset.controls === 'open' ? 'open' : 'closed');
      // Alt keyup is the reliable moment: Chromium may restore the editor's
      // focus when the modifier is released, undoing focus set on keydown.
      shortcutFocusPending = page.dataset.controls === 'open';
      if (shortcutFocusPending) {
        const revision = ++shortcutFocusRevision;
        // Some browsers restore the contenteditable focus after Alt keyup.
        // One guarded post-keyboard retry prevents that without stealing focus
        // from any subsequent pointer interaction.
        setTimeout(() => {
          if (page.open && revision === shortcutFocusRevision && page.dataset.controls === 'open')
            notesToolbar.querySelector('button:not([disabled])')?.focus({ preventScroll: true });
        }, 140);
      }
    }
    if (event.key === 'Escape' && page.dataset.tools === 'open') {
      event.preventDefault();
      event.stopPropagation();
      setTools('closed');
      editor.focus({ preventScroll: true });
      return;
    }
    if (event.key === 'Escape' && page.dataset.controls === 'open' && !document.fullscreenElement) {
      event.preventDefault();
      event.stopPropagation();
      concealControls(true);
      editor.focus({ preventScroll: true });
    }
  });
  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        return;
      }
      // Native fullscreen rejects modal <dialog> in some browsers. Fullscreen the
      // document instead; its open Notes dialog remains the topmost visible layer.
      const target = document.documentElement;
      if (typeof target.requestFullscreen !== 'function') {
        setStatus('Full screen is unavailable on this browser.', true);
        return;
      }
      await target.requestFullscreen({ navigationUI: 'hide' });
    } catch (_) {
      setStatus('Browser did not allow full screen.', true);
    }
  }
  fullscreenButton.addEventListener('click', toggleFullscreen);
  let notesWasFullscreen = false;
  document.addEventListener('fullscreenchange', () => {
    const active = !!document.fullscreenElement;
    fullscreenButton.textContent = active ? 'Exit full screen' : 'Full screen';
    fullscreenButton.setAttribute('aria-pressed', String(active));
    if (active && page.open) {
      notesWasFullscreen = true;
      return;
    }
    if (!active && notesWasFullscreen && page.open) {
      notesWasFullscreen = false;
      // Chromium sometimes leaves the modal inert after a document-level
      // fullscreen transition. Reopen the same dialog to restore its top layer
      // without reloading Notes or touching the unsaved editor content.
      const scroll = paperScroll.scrollTop;
      page.close();
      page.showModal();
      paperScroll.scrollTop = scroll;
      scheduleSize();
      concealControls(true);
      if (!mobileNotes.matches)
        requestAnimationFrame(() => {
          if (page.open) {
            editor.focus({ preventScroll: true });
            concealControls(true);
          }
        });
    }
  });
  // A stable paper height prevents the editor itself from collapsing when a
  // mobile keyboard opens; only its scrollable viewport becomes shorter.
  const mobileNotes = matchMedia('(max-width:720px)');
  const paperScroll = page.querySelector('.notes-paper-scroll');
  let expandedHeight = 0,
    lastMobileWidth = 0,
    caretFrame = 0,
    layoutFrame = 0;
  function revealCaret() {
    if (!page.open || document.activeElement !== editor || !paperScroll) return;
    const selection = window.getSelection();
    if (!selection || !selection.rangeCount) return;
    const range = selection.getRangeAt(0).cloneRange();
    range.collapse(false);
    const caret = range.getBoundingClientRect(),
      viewport = paperScroll.getBoundingClientRect();
    if (!caret.height && !caret.width) return;
    const padding = 28;
    if (caret.bottom > viewport.bottom - padding)
      paperScroll.scrollTop += caret.bottom - (viewport.bottom - padding);
    else if (caret.top < viewport.top + padding)
      paperScroll.scrollTop -= viewport.top + padding - caret.top;
  }
  function scheduleCaret() {
    cancelAnimationFrame(caretFrame);
    caretFrame = requestAnimationFrame(() => requestAnimationFrame(revealCaret));
  }
  function sizeForKeyboard() {
    if (!page.open) return;
    if (!mobileNotes.matches) {
      page.dataset.keyboard = 'closed';
      for (const key of ('--notes-visible-height',
      '--notes-visible-top',
      '--notes-paper-min-height'))
        page.style.removeProperty(key);
      expandedHeight = 0;
      lastMobileWidth = 0;
      return;
    }
    const visual = window.visualViewport;
    const visibleHeight = Math.min(window.innerHeight, visual?.height || window.innerHeight);
    if (lastMobileWidth !== window.innerWidth) {
      lastMobileWidth = window.innerWidth;
      expandedHeight = Math.max(window.innerHeight, visibleHeight);
    }
    if (!expandedHeight) expandedHeight = Math.max(window.innerHeight, visibleHeight);
    const focused =
      document.activeElement === editor || document.activeElement === el('notesPassword');
    const keyboard =
      (focused || page.dataset.keyboard === 'open') && expandedHeight - visibleHeight > 120;
    if (!keyboard && !focused) expandedHeight = Math.max(expandedHeight, visibleHeight);
    page.dataset.keyboard = keyboard ? 'open' : 'closed';
    page.style.setProperty(
      '--notes-paper-min-height',
      Math.round(Math.max(380, expandedHeight - 80)) + 'px',
    );
    if (keyboard) {
      page.style.setProperty('--notes-visible-height', Math.round(visibleHeight) + 'px');
      page.style.setProperty('--notes-visible-top', Math.round(visual?.offsetTop || 0) + 'px');
      scheduleCaret();
    } else {
      page.style.removeProperty('--notes-visible-height');
      page.style.removeProperty('--notes-visible-top');
    }
  }
  function scheduleSize() {
    cancelAnimationFrame(layoutFrame);
    layoutFrame = requestAnimationFrame(sizeForKeyboard);
  }
  window.addEventListener('resize', scheduleSize);
  window.addEventListener('orientationchange', () => {
    expandedHeight = 0;
    lastMobileWidth = 0;
    scheduleSize();
  });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', scheduleSize);
    window.visualViewport.addEventListener('scroll', scheduleSize);
  }
  page.addEventListener('focusin', scheduleSize);
  page.addEventListener('focusout', () => setTimeout(scheduleSize, 180));
  editor.addEventListener('input', scheduleCaret);
  editor.addEventListener('keyup', scheduleCaret);

  const setStatus = (s, error = false) => {
    sync.textContent = s;
    sync.dataset.error = String(error);
  };
  async function request(body) {
    const r = await fetch(
      '/notes',
      body === undefined
        ? { credentials: 'same-origin' }
        : {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          },
    );
    let response;
    try {
      response = await r.json();
    } catch (e) {
      throw Error('Notes server did not respond correctly.');
    }
    if (!r.ok) throw Error(response.error || 'Unable to save notes.');
    return response;
  }
  function screen(locked) {
    el('notesLocked').hidden = !locked;
    el('notesWorkspace').hidden = locked;
    el('notesLock').hidden = locked;
    el('notesTabs').hidden = locked || !books.data.here;
    page.dataset.mode = locked ? 'locked' : 'writing';
    page.dataset.controls = 'closed';
    setTools('closed');
  }
  /* Come back to the same place: the scroll position is remembered (also after the tab is closed), and any
     unsaved typing is saved the moment you switch away or close the page. */
  const scroller = () => {
    for (let n = editor; n && n !== page; n = n.parentElement) {
      const o = getComputedStyle(n).overflowY;
      if ((o === 'auto' || o === 'scroll') && n.scrollHeight > n.clientHeight + 1) return n;
    }
    return editor;
  };
  let scrollTimer = 0;
  const keepScroll = () => {
    clearTimeout(scrollTimer);
    try {
      localStorage.setItem(book.scroll, String(Math.round(scroller().scrollTop)));
    } catch (e) {}
  };
  page.addEventListener(
    'scroll',
    () => {
      if (!loaded) return;
      clearTimeout(scrollTimer);
      scrollTimer = setTimeout(keepScroll, 200);
    },
    true,
  );
  function restoreScroll() {
    let y = 0;
    try {
      y = Number(localStorage.getItem(book.scroll)) || 0;
    } catch (e) {}
    if (y) requestAnimationFrame(() => requestAnimationFrame(() => (scroller().scrollTop = y)));
  }
  /* the text and the tab of one page on screen */
  function showBook(b) {
    book = b;
    editor.innerHTML = b.html;
    normalizeBlocks();
    editor.dataset.placeholder = HINTS[b.page];
    editor.setAttribute('aria-label', b.page === 'data' ? 'Our data' : 'Your foundation notes');
    for (const t of el('notesTabs').children)
      t.setAttribute('aria-pressed', String(t.dataset.book === b.page));
    markEmpty();
  }
  const markEmpty = () =>
    editor.classList.toggle(
      'is-empty',
      !editor.textContent.trim() && !editor.querySelector('li,h1,h2,h3'),
    );
  /* what the server has. Words that are not saved yet stay, also words typed before the first answer (they stand above
     the saved text), and an answer that says nothing new leaves the cursor alone */
  function take(r) {
    books.data.here = !!r.data;
    for (const b of Object.values(books)) {
      const its = b.page === 'data' ? r.data : r;
      if (!its) continue;
      const revision = its.revision || 0,
        first = b.revision === null;
      if (!first && (b.dirty || revision <= b.revision)) continue;
      b.revision = revision;
      if (first && b.dirty && editor.textContent.trim()) {
        editor.insertAdjacentHTML('beforeend', its.html || '');
        markEmpty();
        continue;
      }
      b.html = its.html || '';
      b.dirty = false;
      if (b === book) showBook(b);
    }
    if (!books.data.here && book !== books.notes) showBook(books.notes);
    loaded = true;
  }
  function turnTo(name) {
    const to = books[name];
    if (!loaded || !to || to === book) return;
    keepScroll();
    book.html = editor.innerHTML;
    showBook(to);
    try {
      localStorage.setItem(TAB_KEY, name);
    } catch (e) {}
    scroller().scrollTop = 0;
    restoreScroll();
    if (unsaved()) save();
    if (!mobileNotes.matches) editor.focus({ preventScroll: true });
  }
  for (const t of el('notesTabs').children) t.onclick = () => turnTo(t.dataset.book);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && unsaved()) save();
  });
  addEventListener('pagehide', () => {
    if (unsaved()) save();
  });
  async function load() {
    setStatus('Loading…');
    try {
      const r = await request();
      if (r.locked) {
        loaded = false;
        screen(true);
        setStatus('Locked');
        return;
      }
      take(r);
      screen(false);
      setStatus(unsaved() ? 'Saving…' : 'Saved');
      if (unsaved()) save();
      else restoreScroll();
    } catch (e) {
      setStatus(e.message, true);
      retry.hidden = false;
    }
  }
  let notesRoute = 'donors/all/notes',
    notesParentState = null;
  async function open() {
    const restoring = /(^|\/)notes$/.test(Nav.path());
    notesParentState = restoring ? window.history.state?.notesParent || null : window.history.state;
    const parent = Nav.path().replace(/(^|\/)notes$/, '');
    notesRoute = parent ? parent + '/notes' : 'notes'; // opened from the main screen: its own `notes` route
    el('notesBack').setAttribute('aria-label', parent ? 'Back to Donors' : 'Back');
    el('notesMain').hidden = !parent; // from Donors, Back is Donors
    Nav.go(notesRoute);
    if (!restoring)
      window.history.replaceState(
        { ...window.history.state, notesParent: notesParentState },
        '',
        location.href,
      );
    if (!page.open) page.showModal();
    scheduleSize();
    await load();
    if (!page.open) return;
    scheduleSize();
    if (el('notesWorkspace').hidden) el('notesPassword').focus({ preventScroll: true });
    else if (!mobileNotes.matches) editor.focus({ preventScroll: true });
  }
  const rememberDirty = () => {
    book.dirty = true;
    markEmpty();
    retry.hidden = true;
    setStatus('Saving…');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 800);
  };
  /* both pages, one after the other; a second call waits for the save on its way */
  function save() {
    clearTimeout(saveTimer);
    if (saving || !unsaved() || !loaded) return saving || Promise.resolve();
    saving = saveAll().finally(() => {
      saving = null;
      if (unsaved() && retry.hidden) saveTimer = setTimeout(save, 350);
    });
    return saving;
  }
  async function saveAll() {
    let failed = '';
    for (const b of [book, ...Object.values(books).filter((x) => x !== book)]) {
      if (!b.dirty) continue;
      const html = textOf(b);
      try {
        const r = await request({ action: 'save', page: b.page, html, revision: b.revision });
        b.revision = r.revision;
        b.dirty = textOf(b) !== html;
      } catch (e) {
        failed = e.message;
      }
    }
    retry.hidden = !failed;
    setStatus(failed || (unsaved() ? 'Saving…' : 'Saved'), !!failed);
  }
  /* before leaving: also the words typed while a save was on its way */
  async function settle() {
    for (let i = 0; i < 4 && unsaved(); i++) {
      await save();
      if (!retry.hidden) break;
    }
    clearTimeout(saveTimer);
    return !unsaved();
  }
  el('notesUnlockForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const pin = el('notesPassword').value,
      submit = el('notesUnlockButton');
    submit.disabled = true;
    el('notesError').textContent = '';
    try {
      const r = await request({ action: 'unlock', password: pin });
      el('notesPassword').value = '';
      loaded = false;
      take(r);
      screen(false);
      restoreScroll();
      setStatus(unsaved() ? 'Saving…' : 'Saved');
      if (unsaved()) save();
      scheduleSize();
      if (!mobileNotes.matches) editor.focus({ preventScroll: true });
    } catch (err) {
      el('notesError').textContent = err.message;
    } finally {
      submit.disabled = false;
    }
  });
  /* Every line is its own paragraph, so Heading / Bullets / Numbers change only the chosen line,
     never a whole block of loose text. */
  function normalizeBlocks() {
    const BLOCK = /^(P|DIV|H1|H2|H3|H4|UL|OL|LI|BLOCKQUOTE|PRE|HR|TABLE)$/;
    let run = null;
    for (const node of [...editor.childNodes]) {
      const inline =
        node.nodeType === 3
          ? node.textContent.length > 0
          : node.nodeType === 1 && !BLOCK.test(node.tagName);
      if (inline) {
        if (!run) {
          run = document.createElement('p');
          editor.insertBefore(run, node);
        }
        run.append(node);
      } else run = null;
    }
    for (const div of [...editor.children].filter((n) => n.tagName === 'DIV' && !n.className)) {
      const p = document.createElement('p');
      while (div.firstChild) p.append(div.firstChild);
      div.replaceWith(p);
    }
    for (const p of [...editor.querySelectorAll(':scope > p')]) {
      const only = [...p.childNodes].filter((n) => !(n.nodeType === 3 && !n.textContent.trim()));
      if (only.length === 1 && /^(UL|OL|H1|H2|H3)$/.test(only[0].tagName || ''))
        p.replaceWith(only[0]);
    }
  }
  try {
    document.execCommand('defaultParagraphSeparator', false, 'p');
  } catch (e) {}
  editor.addEventListener('focus', () => {
    try {
      document.execCommand('defaultParagraphSeparator', false, 'p');
    } catch (e) {}
    if (!editor.firstElementChild && !editor.textContent.trim()) editor.innerHTML = '<p><br></p>';
  });
  editor.addEventListener('input', () => {
    if ([...editor.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) {
      const sel = window.getSelection(),
        r = sel.rangeCount ? sel.getRangeAt(0) : null,
        node = r?.startContainer,
        offset = r?.startOffset;
      normalizeBlocks();
      if (node && editor.contains(node)) {
        try {
          sel.collapse(node, offset);
        } catch (e) {}
      }
    }
  });
  /* A new paragraph starts in the default colour. Text that was coloured before is left alone;
     only the empty colour wrapper the browser carries over to the new line is removed. */
  editor.addEventListener('input', (e) => {
    if (e.inputType !== 'insertParagraph') return;
    const sel = getSelection();
    let block = sel?.anchorNode;
    if (block?.nodeType === 3) block = block.parentElement;
    block = block?.closest?.('p,li,h1,h2,h3,div');
    if (!block || !editor.contains(block) || block === editor || block.textContent.trim() !== '')
      return;
    const wrappers = [...block.querySelectorAll('font[color],span[style*="color"]')];
    if (!wrappers.length) return;
    for (const w of wrappers) w.replaceWith(...w.childNodes);
    if (!block.querySelector('br') && !block.textContent)
      block.append(document.createElement('br'));
    const range = document.createRange();
    range.setStart(block, 0);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
  });
  editor.addEventListener('input', rememberDirty);
  // Paste text safely rather than allowing clipboard HTML to execute in the editor.
  editor.addEventListener('paste', (e) => {
    e.preventDefault();
    document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
    rememberDirty();
  });
  let savedRange = null;
  document.addEventListener('selectionchange', () => {
    if (!page.open || !loaded) return;
    const selection = window.getSelection();
    if (selection?.rangeCount && editor.contains(selection.anchorNode)) {
      savedRange = selection.getRangeAt(0).cloneRange();
      paintRed();
    }
  });
  const restoreSelection = () => {
    editor.focus();
    if (savedRange && editor.contains(savedRange.commonAncestorContainer)) {
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(savedRange);
    }
  };
  // Keep the selected text while clicking toolbar buttons.
  page
    .querySelectorAll('.notes-toolbar button')
    .forEach((b) => b.addEventListener('mousedown', (e) => e.preventDefault()));
  page.querySelectorAll('[data-command]').forEach((b) =>
    b.addEventListener('click', () => {
      restoreSelection();
      normalizeBlocks();
      document.execCommand(b.dataset.command, false, null);
      normalizeBlocks();
      rememberDirty();
    }),
  );
  /* Red: one tap colours the selection (or what you type next); tap again to go back to white. */
  const redButton = el('notesRed'),
    RED = '#f4a4ad',
    isRed = () => {
      try {
        return document.queryCommandValue('foreColor').replace(/\s/g, '') === 'rgb(244,164,173)';
      } catch {
        return false;
      }
    };
  function paintRed() {
    redButton.setAttribute('aria-pressed', String(isRed()));
  }
  redButton.addEventListener('click', () => {
    restoreSelection();
    document.execCommand('foreColor', false, isRed() ? '#ededed' : RED);
    rememberDirty();
    paintRed();
  });
  const findList = () => {
    let node = window.getSelection()?.anchorNode;
    if (node?.nodeType === 3) node = node.parentElement;
    return node?.closest?.('ul,ol') || null;
  };
  el('notesChecklist').addEventListener('click', () => {
    restoreSelection();
    const old = findList();
    if (old && old.tagName === 'UL') {
      old.classList.toggle('notes-checklist');
    } else {
      document.execCommand('insertUnorderedList', false, null);
      const created = findList();
      if (created?.tagName === 'UL') created.classList.add('notes-checklist');
    }
    rememberDirty();
  });
  editor.addEventListener('click', (e) => {
    const li = e.target.closest('ul.notes-checklist > li');
    if (!li) return;
    const rect = li.getBoundingClientRect();
    if (e.clientX > rect.left + 16) return; // only the checkbox gutter toggles
    li.dataset.checked = li.dataset.checked === 'true' ? 'false' : 'true';
    rememberDirty();
  });

  retry.onclick = () => {
    retry.hidden = true;
    save();
  };
  async function back(allowed = () => true) {
    if (unsaved()) {
      const safe = await settle();
      if (!allowed()) return false;
      if (!safe) {
        setStatus('Save failed. Use Retry save before leaving.', true);
        retry.hidden = false;
        return;
      }
    }
    if (!allowed()) return false;
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
    if (!allowed()) return false;
    page.close();
    page.dataset.keyboard = 'closed';
    page.dataset.controls = 'closed';
    setTools('closed');
    return true;
  }
  el('notesBack').onclick = async () => {
    if (await back()) {
      Nav.returnTo(notesRoute === 'notes' ? '' : notesRoute.replace(/\/notes$/, ''));
    }
  };
  el('notesMain').onclick = () => window.ui2Main?.(); // saves first, as Back does
  el('notesLock').onclick = async () => {
    if (unsaved() && !(await settle())) return void setStatus('Save changes before locking.', true);
    try {
      await request({ action: 'lock' });
      loaded = false;
      screen(true);
      setStatus('Locked');
    } catch (e) {
      setStatus(e.message, true);
    }
  };
  page.addEventListener('cancel', (e) => {
    e.preventDefault();
    el('notesBack').click();
  });
  window.addEventListener('beforeunload', (e) => {
    if (unsaved()) {
      e.preventDefault();
      e.returnValue = '';
    }
  });
  try {
    book = books[localStorage.getItem(TAB_KEY)] || book; // the page that was open last
  } catch (e) {}
  window.FoundationNotes = {
    show: open,
    hide: back,
    isOpen: () => page.open,
    route: () => notesRoute,
  };
  button.onclick = open;
})();
