/* Redesign helpers, loaded only at /new. They move or relabel existing controls; nothing here sends anything. */
/* Speed: every helper below watches the page for changes. Run each at most once per frame, not once per change. */
/* Width checks use media queries: reading innerWidth made the browser re-measure the whole page each time. */
const ui2Wide = matchMedia('(min-width: 900px)');
const ui2Tab = matchMedia('(min-width: 700px)');
const ui2Frame = (fn) => {
  let queued = false;
  return () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      fn();
    });
  };
};
// Row rendering does not change the chrome, menus or other screens these helpers manage.
function ui2Observe(run, options) {
  new MutationObserver((records) => {
    const rows = document.getElementById('donorRows');
    if (!rows || records.some(({ target }) => !rows.contains(target))) run();
  }).observe(document.body, { childList: true, subtree: true, ...options });
}
(() => {
  function arrangeReader() {
    const screen = document.getElementById('messageFocus');
    const workspace = screen?.querySelector('.focus-workspace');
    const paper = workspace?.querySelector('.focus-paper');
    const rail = workspace?.querySelector('.focus-rail');
    if (!screen || !workspace || !paper || !rail || screen.dataset.ui2Layout) return;
    const header = screen.querySelector(':scope > header');
    const top = document.createElement('div');
    top.className = 'ui2-reader-top';
    const status = document.getElementById('focusState');
    if (status) status.classList.add('ui2-reader-status', 'sr-only');
    const version = document.getElementById('focusVersion');
    const back = document.getElementById('focusBack');
    if (!version || !back) return;
    const backTop = document.createElement('button');
    backTop.type = 'button';
    backTop.className = 'back-action ui2-reader-back';
    backTop.textContent = '← Back';
    backTop.setAttribute('aria-label', 'Back to messages');
    backTop.addEventListener('click', () => back.click());
    top.append(backTop, version);
    header?.prepend(top);

    const actions = document.createElement('div');
    actions.className = 'ui2-reader-actions';
    for (const id of ['focusNext', 'focusTest']) {
      const button = document.getElementById(id);
      if (button) actions.append(button);
    }
    const more = rail.querySelector('.focus-rail-more');
    if (more) actions.append(more);
    paper.after(actions);

    const dock = document.createElement('nav');
    dock.className = 'ui2-reader-dock';
    dock.setAttribute('aria-label', 'Message actions');
    for (const id of ['focusEdit', 'focusCopy', 'focusSave', 'focusBack']) {
      const button = document.getElementById(id);
      if (button) dock.append(button);
    }
    screen.append(dock);
    screen.dataset.ui2Layout = '1';
  }
  function arrangeStatus() {
    const app = document.querySelector('.app');
    const live = document.getElementById('live');
    const brand = app?.querySelector(':scope > .brandbar');
    if (!app || !live || !brand || document.querySelector('.ui2-status-row')) return;
    const whatsapp = document.getElementById('whatsappConnection');
    const amount = document.getElementById('leftChip');
    if (!whatsapp || !amount) return;
    whatsapp.setAttribute('aria-label', 'WhatsApp status');
    whatsapp.title = 'WhatsApp status';
    const row = document.createElement('div');
    row.className = 'ui2-status-row';
    row.append(whatsapp, amount);
    live.before(row);
  }
  const run = () => {
    arrangeReader();
    arrangeStatus();
  };
  run();
  ui2Observe(ui2Frame(run));
})();

/* 1. The home screen shows the message above the send controls without opening the reader. */

/* 2. DM speed dialog (PDF page 24, V4 page 21): How fast? Slow / Normal / Fast, the four wait times, one summary
   line, and everything else folded under "More options (poster, follow-up, vary gap, test DM)".
   Every choice still sets the dialog's own fields, so saving and sending are unchanged. */
(() => {
  const LABELS = {
    batchCount: 'How many people',
    batchLimit: 'DMs in each batch',
    batchPause: 'Rest between batches',
  };
  const PRESETS = [
    ['slow', 'Slow', 8, '10', '30'],
    ['normal', 'Normal', 4, '20', '20'],
    ['fast', 'Fast', 2, '20', '20'],
  ];
  const $ = (id) => document.getElementById(id);
  const mk = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const set = (sel, v) => {
    if (!sel || sel.value === v) return;
    sel.value = v;
    sel.dispatchEvent(new Event('input', { bubbles: true }));
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  };
  function build(picker) {
    const form = $('donorBatchForm'),
      gapRow = picker.querySelector('.bm-gap');
    if (!form || !gapRow || $('ui2Speed')) return;
    const close = mk('button', 'ui2-x', '×');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close');
    close.addEventListener('click', () => $('batchCancel')?.click());
    picker.prepend(close);
    const speed = mk('div', 'bm-row ui2-speed');
    speed.id = 'ui2Speed';
    speed.append(mk('label', '', 'How fast?'));
    const row = mk('div', 'ui2-speed-row');
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', 'How fast');
    for (const [key, label, gap, per, rest] of PRESETS) {
      const b = mk('button', 'ui2-speed-btn', label);
      b.type = 'button';
      b.dataset.speed = key;
      b.addEventListener('click', () => {
        picker.querySelector(`.batch-gap-btn[data-gap="${gap}"]`)?.click();
        set($('batchLimit'), per);
        set($('batchPause'), rest);
        paint();
      });
      row.append(b);
    }
    speed.append(row);
    gapRow.before(speed);
    const sum = mk('p', 'ui2-speed-sum');
    sum.id = 'ui2SpeedSum';
    gapRow.after(sum);
    const more = mk('details', 'ui2-speed-more');
    more.id = 'ui2SpeedMore';
    more.innerHTML =
      '<summary>More options (poster, follow-up, vary gap, test DM)</summary><div></div>';
    const box = more.querySelector('div');
    for (const id of ['batchLimit', 'batchPause']) {
      const r = $(id)?.closest('.bm-row');
      if (r) box.append(r);
    }
    const custom = mk('button', 'ui2-custom-gap', 'Custom wait…');
    custom.type = 'button';
    custom.addEventListener('click', () =>
      picker.querySelector('.batch-gap-btn[data-gap="custom"]')?.click(),
    );
    box.append(custom);
    for (const id of ['batchPauseCustom', 'batchEachRow', 'batchChips', 'batchRandomRow'])
      if ($(id)) box.append($(id));
    const test = [...picker.querySelectorAll('button')].find(
      (b) => b.textContent.trim() === 'Test DM',
    );
    if (test) box.append(test);
    sum.after(more);
    picker.addEventListener('close', () => (more.open = false));
    for (const el of [gapRow, $('batchLimit'), $('batchPause')])
      el?.addEventListener('click', () => setTimeout(paint));
    for (const id of ['batchLimit', 'batchPause', 'batchGap'])
      $(id)?.addEventListener('change', paint);
  }
  function paint() {
    const per = $('batchLimit')?.value,
      rest = $('batchPause'),
      gapBtn = document.querySelector('#donorBatchPicker .batch-gap-btn[aria-pressed="true"]');
    const gap = gapBtn?.dataset.gap;
    for (const b of document.querySelectorAll('.ui2-speed-btn')) {
      const p = PRESETS.find((x) => x[0] === b.dataset.speed);
      const on = String(String(p[2]) === gap && p[3] === per && p[4] === rest?.value);
      if (b.getAttribute('aria-pressed') !== on) b.setAttribute('aria-pressed', on);
    }
    const sum = $('ui2SpeedSum');
    if (sum && rest) {
      const restText = rest.selectedOptions[0]?.textContent || '';
      const text = per + ' per batch, then rest ' + restText.replace(/…$/, '');
      if (sum.textContent !== text) sum.textContent = text;
    }
  }
  function relabel() {
    const picker = $('donorBatchPicker');
    if (!picker) return;
    build(picker);
    for (const [id, text] of Object.entries(LABELS)) {
      const l = picker.querySelector('label[for="' + id + '"]');
      if (l && l.textContent !== text) l.textContent = text;
    }
    const start = $('batchStart');
    const title = picker.querySelector('h2');
    if (start && start.textContent === 'Save gap') start.textContent = 'Save speed';
    const speedOnly = start && start.textContent === 'Save speed';
    if (title) {
      const want = speedOnly
        ? 'DM speed'
        : /^DM .+ · \d+ (person|people)$/.test(title.textContent)
          ? title.textContent // "DM Giki · 12 people" (donors.js)
          : 'Send DMs';
      if (title.textContent !== want) title.textContent = want;
    }
    picker.toggleAttribute('data-ui2-speed-only', !!speedOnly);
    paint();
  }
  ui2Observe(ui2Frame(relabel), {
    characterData: true,
  });
  relabel();
})();

/* 3. Computer (owner, 2026-12-15 redesign): the bottom bar keeps what is used every run: Back, Test DM, Auto, Poster,
   Timer (they stay in the bar) and the DM button of the open tab. "⋯" in the title row holds the rare options: the
   follow-up message switch and the hide / deselect chips. Below 900px the phone and tablet layouts are unchanged. */
(() => {
  const wide = matchMedia('(min-width: 900px)');
  let follow = null;
  let hideRow = null;
  let searchHome = null;
  let tabsHome = null;
  let toolsHome = [];
  let lastList = 'all';
  /* Bottom centre (owner, 2026-12-15): two buttons, Donors and Messages. Messages is the real tab button; Donors goes
     back to the list tab that was open before (All at first). */
  function segBuild() {
    const bar = document.querySelector('.donor-bottom');
    const msgs = document.querySelector('.donor-message-tablist');
    if (!bar || !msgs || document.getElementById('ddSeg')) return;
    const seg = document.createElement('div');
    seg.id = 'ddSeg';
    seg.className = 'dd-seg';
    seg.setAttribute('role', 'group');
    seg.setAttribute('aria-label', 'Donors or Messages');
    const donors = document.createElement('button');
    donors.type = 'button';
    donors.id = 'ddDonors';
    donors.textContent = 'Donors';
    donors.addEventListener('click', () => {
      const on =
        document.getElementById('donorMessagesTab')?.getAttribute('aria-selected') === 'true';
      if (!on) return;
      document.querySelector('.donor-tabs [data-tab="' + lastList + '"]')?.click();
    });
    tabsHome = [msgs, msgs.parentElement, msgs.nextSibling];
    seg.append(donors, msgs);
    bar.append(seg);
    segPaint();
  }
  function segPaint() {
    const donors = document.getElementById('ddDonors');
    if (!donors) return;
    const on =
      document.getElementById('donorMessagesTab')?.getAttribute('aria-selected') === 'true';
    const pick = document.querySelector('.donor-tabs [data-tab][aria-selected="true"]');
    if (pick && !['messages', 'volunteers'].includes(pick.dataset.tab)) lastList = pick.dataset.tab;
    const v = String(!on);
    if (donors.getAttribute('aria-pressed') !== v) donors.setAttribute('aria-pressed', v);
  }
  function build(head) {
    if (document.getElementById('ui2Options')) return;
    const box = document.createElement('details');
    box.id = 'ui2Options';
    box.className = 'ui2-options';
    box.innerHTML =
      '<summary aria-label="More options"><span aria-hidden="true">⋯</span></summary><div class="ui2-options-panel"></div>';
    const panel = box.querySelector('div');
    const fu = document.getElementById('donorFollowUpOpt');
    if (fu) {
      follow = [fu, fu.parentElement, fu.nextSibling];
      panel.append(fu);
    }
    const hide = document.getElementById('donorHideRow');
    if (hide) {
      hideRow = [hide, hide.parentElement, hide.nextSibling];
      panel.append(hide);
    }
    /* The search box moves up into the title row (computer); below 900px it goes back to the filter row. */
    const find = document.getElementById('donorSearch');
    if (find && find.parentElement !== head) {
      searchHome = [find, find.parentElement, find.nextSibling];
      head.insertBefore(find, document.getElementById('donorNavMore') || null);
    }
    /* The tools (Test DM, Auto, Poster, Timer) and the DM button of the open tab sit in the title row; the bottom
       bar keeps only Donors | Messages and Back. */
    const bar = document.querySelector('.donor-bottom');
    if (bar) {
      const want = [
        document.getElementById('donorTest'),
        document.querySelector('label[for="donorAuto"]'),
        document.querySelector('label[for="donorRowPoster"]'),
        document.getElementById('donorPace'),
        document.getElementById('donorSendImportant'),
        bar.querySelector(':scope > .donor-thanks'),
      ].filter((n) => n && n.parentElement === bar);
      toolsHome = want.map((n) => [n, [...bar.children].indexOf(n)]);
      for (const [n] of toolsHome) head.append(n);
    }
    head.append(box);
    segBuild();
    /* Escape closes only this list, never the Donors screen under it */
    document.addEventListener(
      'keydown',
      (e) => {
        if (e.key !== 'Escape' || !box.open || !box.isConnected) return;
        e.preventDefault();
        e.stopPropagation();
        box.open = false;
        box.querySelector('summary')?.focus({ preventScroll: true });
      },
      true,
    );
    document.addEventListener('pointerdown', (e) => {
      if (box.open && !box.contains(e.target)) box.open = false;
    });
  }
  /* Put a node back where it was. The sibling it sat before may have moved since: then it goes last, never throws. */
  function put(node, parent, ref) {
    if (!node || !parent?.isConnected) return;
    parent.insertBefore(node, ref && ref.parentNode === parent ? ref : null);
  }
  function restore() {
    const box = document.getElementById('ui2Options');
    if (!box) return;
    if (follow) put(follow[0], follow[1], follow[2]);
    if (hideRow) put(hideRow[0], hideRow[1], hideRow[2]);
    if (tabsHome) put(tabsHome[0], tabsHome[1], tabsHome[2]);
    tabsHome = null;
    const home = document.querySelector('.donor-bottom');
    if (home)
      for (const [n, i] of toolsHome.sort((a, b) => a[1] - b[1]))
        home.insertBefore(n, home.children[i] || null);
    toolsHome = [];
    document.getElementById('ddSeg')?.remove();
    if (searchHome) put(searchHome[0], searchHome[1], searchHome[2]);
    searchHome = null;
    follow = null;
    hideRow = null;
    box.remove();
  }
  function sync() {
    const head = document.querySelector('.donor-head');
    if (!head) return;
    if (wide.matches) {
      build(head);
      segPaint();
    } else restore();
  }
  wide.addEventListener('change', sync);
  ui2Observe(ui2Frame(sync), {
    characterData: true,
    attributes: true,
    attributeFilter: ['aria-selected'],
  });
  sync();
})();

/* 4. DM messages page (PDF page 25): one row Edit, Copy, ⋯, Back. Next, Regenerate, Test, Bold, Italic and
   Base message live inside ⋯ and press the real buttons. */
(() => {
  const mk = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  function proxy(label, sel) {
    const b = mk('button', 'tool ui2-proxy', label);
    b.type = 'button';
    b.dataset.ui2Proxy = sel;
    b.addEventListener('click', () => document.querySelector(sel)?.click());
    return b;
  }
  function bank() {
    const box = document.querySelector('#donorMessages .bank-actions');
    if (!box) return;
    let more = box.querySelector('#ui2BankMore');
    if (!more) {
      more = mk('details', 'ui2-bank-more');
      more.id = 'ui2BankMore';
      more.innerHTML =
        '<summary aria-label="More: Next, Regenerate, Test, Bold, Italic, Base message">More</summary><div></div>';
      box.append(more);
    }
    const panel = more.querySelector(':scope > div');
    /* One small message navigation row, using the existing buttons' handlers. */
    const previous = box.querySelector('[data-bank-nav="previous"]');
    const next = box.querySelector('[data-bank-nav="next"]');
    const hasVersions = previous && next && (!previous.disabled || !next.disabled);
    if (hasVersions && !box.previousElementSibling?.classList.contains('ui2-bank-nav')) {
      const nav = mk('div', 'ui2-bank-nav');
      nav.append(
        proxy('‹ Previous', '#donorMessages [data-bank-nav="previous"]'),
        proxy('↻ Regenerate', '#donorMessages .bank-gen-icon'),
        proxy('Next ›', '#donorMessages .bank-next-arrow'),
      );
      box.before(nav);
    } else if (
      !hasVersions &&
      !panel.querySelector('[data-ui2-proxy]') &&
      document.querySelector('#donorMessages .bank-gen-icon')
    ) {
      panel.append(proxy('Generate 10 versions', '#donorMessages .bank-gen-icon'));
    }
    const controls = box.parentElement.querySelectorAll(
      '.ui2-bank-nav [data-ui2-proxy], #ui2BankMore [data-ui2-proxy]',
    );
    for (const button of controls) {
      const target = document.querySelector(button.dataset.ui2Proxy);
      button.disabled = !target || target.disabled;
    }
    for (const t of box.querySelectorAll(':scope > button.tool')) {
      if (ui2Wide.matches && t.matches('[data-bank-save-id], .bank-copy')) continue;
      const x = t.textContent.trim();
      if (x === 'Edit' || x === 'Done' || x === 'Copy') {
        t.style.setProperty('order', x === 'Copy' ? '2' : '1', 'important');
        continue;
      }
      panel.append(t);
    }
    const back = [...box.querySelectorAll('.bank-pagination button')].find((b) =>
      /Back/.test(b.textContent),
    );
    if (back) {
      box.querySelectorAll('.ui2-bank-back').forEach((o) => o !== back && o.remove());
      back.classList.add('ui2-bank-back');
      box.append(back);
    }
    if (!box.nextElementSibling?.classList.contains('ui2-bank-hint')) {
      const hint = mk('p', 'ui2-bank-hint', 'Base message · Test · Bold/Italic live inside More');
      box.after(hint);
    }
  }
  document.addEventListener('pointerdown', (event) => {
    const more = document.querySelector('#donorMessages #ui2BankMore[open]');
    if (more && !more.contains(event.target)) more.open = false;
  });
  ui2Observe(ui2Frame(bank));
  bank();
})();

/* 5. Settings: grouped under four headings, with one line of help under the two switches that decide who gets DMs. */
(() => {
  function mk(text) {
    const h = document.createElement('div');
    h.className = 'ui2-set-head';
    h.textContent = text;
    return h;
  }
  function help(input, text) {
    const t = input?.closest('label')?.querySelector('.t');
    if (t && !t.querySelector('small')) {
      const s = document.createElement('small');
      s.textContent = text;
      t.append(s);
    }
  }
  function group() {
    const body = document.querySelector('#set .body');
    if (!body || body.querySelector('.ui2-set-head')) return;
    const rowOf = (id) => document.getElementById(id)?.closest('.row, label.row');
    const first = body.querySelector(':scope > .row, :scope > label.row');
    const spots = [
      [first, 'Look'],
      [rowOf('swDm'), 'Sending safety'],
      [rowOf('openMemory'), 'Tools'],
      [rowOf('waOut'), 'WhatsApp'],
    ];
    for (const [row, name] of spots) if (row) row.before(mk(name));
    help(document.getElementById('swDm'), 'Turn on only when you want the app to DM by itself');
    help(document.getElementById('swNew'), 'New donors get a DM automatically');
  }
  ui2Observe(ui2Frame(group));
  group();
})();

/* 6. Stop DMs only shows while DMs are actually going out (sending, starting or waiting between batches).
   "Resume DMs" and "Change resume" always stay visible. */
(() => {
  function sync() {
    const toggle = document.getElementById('donorToggle');
    const prog = document.getElementById('donorProgress');
    if (!toggle || !prog) return;
    const running = !prog.hidden && prog.dataset.active === 'true';
    const idle = !running && toggle.textContent.trim() === 'Stop DMs';
    toggle.toggleAttribute('data-ui2-idle', idle);
  }
  ui2Observe(ui2Frame(sync), {
    characterData: true,
    attributes: true,
    attributeFilter: ['data-active', 'hidden'],
  });
  sync();
})();

/* 7. Home (PDF pages 1-9, 13). Phone: one bottom bar (Message, Donors, Chat, More) and a bottom sheet for the rest.
   Tablet: message and send list side by side. Computer: one top bar, today's message beside the send list,
   and the chat as one slim bar with quick chips. Every button below presses an existing control. */
(() => {
  const $ = (id) => document.getElementById(id);
  const press = (el) => () => el()?.click();
  const band = () => (ui2Wide.matches ? 'desk' : ui2Tab.matches ? 'tab' : 'phone');
  const mk = (tag, cls, html) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  };

  /* Keep WhatsApp, the amount and Auto together at every width. */
  function placeStatus() {
    const row = document.querySelector('.ui2-status-row');
    const bar = document.querySelector('.app > .brandbar');
    const wa = $('whatsappConnection'),
      chip = $('leftChip'),
      live = $('live');
    if (!row || !bar || !wa || !chip || !live) return false;
    const b = band();
    if (b === 'desk') {
      // the approved design: WhatsApp and Auto stand over the message; the money left is in the side bar's case box
      const card = $('card'),
        menu = $('ui2Tabs');
      if (!card || !menu) return false;
      if (row.nextElementSibling !== card) card.before(row);
      if (wa.parentElement !== row) row.prepend(wa);
      if (live.parentElement !== row) row.append(live);
      if (chip.parentElement !== menu) menu.append(chip);
    } else {
      if (row.previousElementSibling !== bar) bar.after(row); // back under the header
      if (wa.parentElement !== row) row.prepend(wa);
      if (chip.parentElement !== row) wa.after(chip);
      if (live.parentElement !== row) row.append(live);
    }
    document.body.dataset.ui2Band = b;
    return true;
  }
  /* "Rs. 25,000 left ✎" once, whether or not the app already wrote "left". */
  function markChip() {
    const chip = $('leftChip');
    const v = chip && (/left/i.test(chip.textContent) ? '1' : '0');
    if (chip && chip.dataset.ui2Left !== v) chip.dataset.ui2Left = v;
    chip?.classList.toggle('is-long', /\d,\d{3},\d{3}|\d{7}/.test(chip.textContent)); // 10 lakh and more
  }

  /* Phone and tablet bottom bar. */
  function toMessage() {
    if (document.body.dataset.view === 'dm')
      document.querySelector('[data-view-button="group"]')?.click();
    if (typeof Nav !== 'undefined') Nav.go('');
  }
  function tabs() {
    const foot = document.querySelector('.app > .foot');
    if (!foot || $('ui2Tabs')) return;
    const nav = mk('nav', 'ui2-tabs');
    nav.id = 'ui2Tabs';
    nav.setAttribute('aria-label', 'Main');
    /* One matched set on a 24-grid: even 1.6 line, rounded ends, and a soft second tone (class "d") for depth. */
    const ico = (d) =>
      `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
    const ICONS = {
      case: ico(
        '<path class="d" d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1.2"/><path d="m9 14 2 2 4-4.2"/>',
      ),
      message: ico(
        '<rect class="d" x="2.5" y="4.5" width="19" height="15" rx="3"/><path d="m21.5 8-8.3 5.2a2 2 0 0 1-2.4 0L2.5 8"/>',
      ),
      donors: ico(
        '<path class="d" d="M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7z"/>',
      ),
      chat: ico(
        '<path class="d" d="M7.9 20A9 9 0 1 0 4 16.1L2 22z"/><path d="M8.5 10.5h7M8.5 13.5h4.5"/>',
      ),
      notes: ico(
        '<path class="d" d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z"/><path d="M14 2v4a2 2 0 0 0 2 2h4M9 13h6M9 17h6"/>',
      ),
      report: ico(
        '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><rect class="d" x="7" y="12" width="3" height="5" rx="1"/><rect class="d" x="12" y="6" width="3" height="11" rx="1"/><rect class="d" x="17" y="9" width="3" height="8" rx="1"/>',
      ),
      settings: ico(
        '<path d="M3 6h9M18 6h3M3 12h3M12 12h9M3 18h11M20 18h1"/><circle class="d" cx="15" cy="6" r="2.4"/><circle class="d" cx="9" cy="12" r="2.4"/><circle class="d" cx="17" cy="18" r="2.4"/>',
      ),
      giki: ico(
        '<path class="d" d="M17 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M21 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
      ),
      thanks: ico(
        '<path class="d" d="M20 12v9H4v-9"/><path d="M2 7h20v5H2zM12 22V7"/><path d="M12 7H7.5a2.5 2.5 0 1 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 1 0 0-5C13 2 12 7 12 7z"/>',
      ),
      more: ico(
        '<circle cx="5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="19" cy="12" r="1.6" fill="currentColor"/>',
      ),
    };
    const items = [
      /* Notes first: on the phone it takes Case's place (Case stays in More) */
      ['notes', ICONS.notes, 'Notes', press(() => $('donorNotesShortcut'))],
      /* computer: the case name = the list of cases (Case setup); the sending plan is one tap from there */
      ['case', ICONS.case, 'Case', () => window.CaseSetup?.open({ cases: true })],
      ['message', ICONS.message, 'Message', toMessage],
      /* Computer only (the phone shows Giki 1 and Giki 2 as two small buttons above the bar) */
      ['giki', ICONS.giki, 'Giki 1', () => (location.href = '/giki')],
      ['giki2', ICONS.giki, 'Giki 2', () => (location.href = '/giki2')],
      ['donors', ICONS.donors, 'Donors', press(() => $('openDonors'))],
      /* Donors › Donated with the Thank donors screen on top (its address opens both) */
      [
        'thanks',
        ICONS.thanks,
        'Thank donors',
        () => {
          if (typeof Nav === 'undefined') return;
          // a new address alone opens nothing (no hashchange): show it, as a refresh would. Closing it from here goes
          // straight back to the main screen (one step).
          const d = document.getElementById('donorThanksDialog');
          if (d && Nav.path() === '') d.dataset.returnRoute = 'main';
          Nav.go('donors/donated/thanks');
          if (typeof renderNav === 'function') renderNav();
        },
      ],
      ['chat', ICONS.chat, 'Chat', press(() => $('chatOpen'))],
      /* Computer only (the phone keeps these in More): every top-bar option is also one clear button here. */
      ['report', ICONS.report, 'Report', press(() => document.querySelector('.report-open'))],
      ['settings', ICONS.settings, 'Settings', press(() => $('gear'))],
      ['more', ICONS.more, 'More', () => sheet()],
    ];
    for (const [key, icon, label, fn] of items) {
      const b = mk('button', 'ui2-tab', '');
      b.type = 'button';
      b.dataset.tab = key;
      b.innerHTML = icon + '<span></span>';
      b.lastChild.textContent = label;
      b.addEventListener('click', () => sideSwitch(key, fn));
      nav.append(b);
    }
    /* Phone and tablet: Giki 1 and Giki 2 are in More (fewer buttons on every screen); the computer menu keeps them. */
    foot.append(nav);
    paintTabs();
    paintSide();
  }
  function paintTabs() {
    const at = typeof Nav !== 'undefined' ? Nav.path() : '';
    // the poster screen opened from the Case page keeps Case lit (its address is settings/poster)
    const from =
      at === 'settings/poster' && document.getElementById('posterDialog')?.dataset.returnRoute;
    const path = from === 'main' ? '' : from || at;
    const report = document.querySelector('dialog.report-dialog')?.open;
    const giki = /^\/giki2\b/.test(location.pathname)
      ? 'giki2'
      : /^\/giki\b/.test(location.pathname)
        ? 'giki'
        : '';
    const thanks = document.getElementById('donorThanksDialog')?.open;
    // the Giki pages and Thank donors light their own row, not Donors; Case setup belongs to the case box above
    const on =
      giki ||
      (window.CaseSetup?.isOpen() ? 'setup' : '') ||
      (thanks ? 'thanks' : '') ||
      (report
        ? 'report'
        : path === 'case'
          ? 'case'
          : path.startsWith('donors')
            ? 'donors'
            : path === 'chat'
              ? 'chat'
              : path === 'notes'
                ? 'notes'
                : path.startsWith('settings')
                  ? 'settings'
                  : path
                    ? ''
                    : 'message');
    for (const b of document.querySelectorAll('.ui2-tab')) {
      const current = String(b.dataset.tab === on);
      if (b.getAttribute('aria-current') !== current) b.setAttribute('aria-current', current);
    }
  }

  /* Desktop: the left menu stays beside every page (Case, Donors, Thank donors, Chat, Report, Notes). They sit to the
     right of it (--ui2-side). A menu button first closes what is open, then opens its own page. */
  const SIDE_PAGES = {
    case: '#casePage',
    donors: '#donorsPage',
    chat: '#hist',
    report: 'dialog.report-dialog',
  };
  const sideFoot = () => document.querySelector('.app > .foot');
  function paintSide() {
    const f = sideFoot();
    const w = ui2Wide.matches && f ? Math.round(f.getBoundingClientRect().width) : 0;
    document.documentElement.style.setProperty('--ui2-side', w + 'px');
  }
  /* Every window that is open: small windows first, then the pages under them. The log-in screen is never closed here. */
  const openDialogs = () => {
    const all = [...document.querySelectorAll('dialog[open]')].filter(
      (d) => !d.querySelector('#cloudLogin'),
    );
    const page = (d) => Number(d.matches(Object.values(SIDE_PAGES).join(',')));
    return all.sort((a, b) => page(a) - page(b));
  };
  let switching = 0;
  /* The Giki pages hold only their own list: Message and Case opened an empty screen there, Donors the Giki list again.
     From there the menu opens the real page. Report and More open on top of the list. */
  const FROM_GIKI = {
    message: '/',
    case: '/', // Case setup opens there by itself
    donors: '/#/donors/all',
    thanks: '/#/donors/donated/thanks',
    chat: '/#/chat',
    notes: '/#/notes',
    settings: '/#/settings',
    prepare: '/',
    amount: '/', // the pencil is on the main screen
  };
  async function sideSwitch(key, fn, all = ui2Wide.matches) {
    if (/^\/giki2?\b/.test(location.pathname)) {
      if (key === 'case' || key === 'prepare') sessionStorage.setItem('givelife-after', key); // case-setup.js
      if (FROM_GIKI[key]) return void (location.href = FROM_GIKI[key]);
      return fn();
    }
    if (window.CaseSetup?.isOpen() && window.CaseSetup.side(key)) return; // its own name, money or case row
    const turn = ++switching; // a newer click wins: the older one never opens its page on top of it
    const open = all ? openDialogs() : [];
    if (!open.length) return fn();
    const pages = { ...SIDE_PAGES, notes: '#foundationNotes', thanks: '#donorThanksDialog' };
    const here = key === 'case' ? '' : pages[key]; // the case name opens the list of cases, from everywhere
    const mine = (d) => d.matches(here) || (key === 'thanks' && d.id === 'donorsPage');
    // Case setup first: a changed text that is not saved yet stays, with its question
    if (window.CaseSetup?.isOpen() && !window.CaseSetup.leave(key)) return;
    if (here && open[0].matches(here) && open.every(mine)) return; // already there
    const was = typeof Nav !== 'undefined' ? Nav.path() : '';
    /* Notes saves first; a failed save keeps Notes open, so nothing written is lost. */
    if (window.FoundationNotes?.isOpen()) {
      if (!(await window.FoundationNotes.hide(() => turn === switching))) return;
    }
    /* Go home first, so closing a page never sends the address back to the page before it. */
    if (typeof Nav !== 'undefined') Nav.go('');
    for (const d of open) {
      if (!d.open) continue;
      if (d.id === 'casePage') d.close('route');
      else if (d.id === 'donorsPage') window.DonorHub?.hide();
      else if (d.id === 'hist' && typeof closeChat === 'function') closeChat();
      else if (d.id === 'set') $('setClose')?.click();
      else {
        // its own way out (the same as Esc): a window that has to ask first, or is busy saving, stays
        const ask = new Event('cancel', { cancelable: true });
        d.dispatchEvent(ask);
        if (!ask.defaultPrevented) d.close();
      }
      if (d.open) {
        if (was && typeof Nav !== 'undefined') Nav.go(was, { replace: true });
        return;
      }
    }
    setTimeout(() => turn === switching && fn(), 80);
  }
  /* A window opened with showModal() makes the rest of the page dead, the menu too: the browser hands a click on the
     menu to that window (or to the page itself). So the menu is worked by place, for EVERY window (owner, 2026-12-20
     and 2026-12-22: "left side bar no button is clickable"): where the menu shows, its buttons work and light up. */
  function menuButtonAt(e) {
    if (!ui2Wide.matches) return null;
    const open = [...document.querySelectorAll('dialog[open]')];
    const f = sideFoot();
    if (!open.length || !f || e.target?.closest?.('.app > .foot')) return null; // the real button gets it
    if (open.some((d) => d.querySelector('#cloudLogin'))) return null;
    const inside = (r) =>
      e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (!inside(f.getBoundingClientRect())) return null;
    // a window that lies over the menu keeps its own clicks
    if (
      open.some(
        (d) => (d !== e.target && d.contains(e.target)) || inside(d.getBoundingClientRect()),
      )
    )
      return null;
    return [...f.querySelectorAll('button')].find((b) => inside(b.getBoundingClientRect())) || null;
  }
  window.ui2SideSwitch = sideSwitch;
  /* "Main page" (owner, 2026-12-24): from any depth straight to the main screen, everything on top closes its own way */
  window.ui2Main = () => sideSwitch('message', () => (toMessage(), Nav.home()), true);
  addEventListener(
    'click',
    (e) => {
      const hit = e.isTrusted && menuButtonAt(e);
      if (!hit) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      hit.click();
    },
    true,
  );
  let lit = null;
  addEventListener(
    'pointermove',
    (e) => {
      const hit = e.pointerType === 'mouse' ? menuButtonAt(e) : null;
      if (hit === lit) return;
      lit?.classList.remove('ui2-hover');
      hit?.classList.add('ui2-hover');
      document.documentElement.classList.toggle('ui2-on-menu', !!hit);
      lit = hit;
    },
    { capture: true, passive: true },
  );
  addEventListener('resize', paintSide);
  ui2Wide.addEventListener('change', paintSide);
  new MutationObserver(() => {
    paintTabs();
    paintSide();
  }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] });

  /* A new case is made from one pasted message (Case setup, owner, 2026-12-23). The old case is saved first. Important
     and Top donors stay the same; donated and DM-sent marks start fresh. */
  const newCase = () => window.CaseSetup?.open({ fresh: true });
  /* The old "＋ New case from zero…" choice asks three browser pop-ups and clears the stars; here it opens Case setup. */
  $('caseSelect')?.addEventListener(
    'change',
    (e) => {
      if (e.target.value !== '__new') return;
      e.stopImmediatePropagation();
      if (typeof loadCases === 'function') loadCases();
      newCase();
    },
    true,
  );

  const MORE_ICONS = {
    settings:
      '<path d="M3 6h9M18 6h3M3 12h3M12 12h9M3 18h11M20 18h1"/><circle cx="15" cy="6" r="2.4"/><circle cx="9" cy="12" r="2.4"/><circle cx="17" cy="18" r="2.4"/>',
    report: '<path d="M4 4v16h16"/><path d="M9 16v-4M13.5 16V8M18 16v-6"/>',
    reply: '<path d="m9 7-5 5 5 5"/><path d="M4 12h10a6 6 0 0 1 6 6v1"/>',
    money: '<rect x="3" y="6" width="18" height="12" rx="2.5"/><circle cx="12" cy="12" r="2.6"/>',
    change: '<path d="M4 9h14l-3.5-3.5M20 15H6l3.5 3.5"/>',
    plus: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
    case: '<rect x="5" y="4.5" width="14" height="16.5" rx="2.5"/><path d="M9 3h6v3H9zM9 11h6M9 15h4"/>',
    pictures:
      '<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="8.5" cy="9.5" r="1.6"/><path d="m4 18 5.5-5 3.5 3 3-2.5 4.5 4"/>',
    play: '<circle cx="12" cy="12" r="9"/><path d="m10 8.5 5.5 3.5-5.5 3.5z"/>',
    receipt:
      '<path d="M6 3.5h12v17l-2.4-1.6-2.4 1.6-2.4-1.6-2.4 1.6L6 20.5z"/><path d="M9.5 8.5h5M9.5 12h5"/>',
    giki: '<circle cx="9" cy="8" r="3.4"/><path d="M3 19.5a6 6 0 0 1 12 0M16 5a3.4 3.4 0 0 1 0 6.2M18 14.4a6 6 0 0 1 3 5.1"/>',
  };
  /* More: a bottom sheet in thumb reach (page 2). */
  function sheet() {
    let d = $('ui2Sheet');
    if (!d) {
      d = mk('dialog', 'ui2-sheet');
      d.id = 'ui2Sheet';
      d.setAttribute('aria-label', 'More');
      d.innerHTML =
        '<div class="ui2-sheet-grip" aria-hidden="true"></div><h2 class="ui2-sheet-h">More</h2><button type="button" class="ui2-sheet-x" aria-label="Close">✕</button><div class="ui2-sheet-grid"></div>';
      d.querySelector('.ui2-sheet-x').addEventListener('click', () => d.close());
      d.addEventListener('click', (e) => e.target === d && d.close());
      document.body.append(d);
    }
    const grid = d.querySelector('.ui2-sheet-grid');
    grid.textContent = '';
    /* owner, 2026-12-22 ("extremely easier design"): no list. Big icon buttons with one word, like a phone's home
       screen, all on one screen without scrolling; the most used (Giki 1 · Giki 2) at the bottom, next to the thumb.
       A value shows only where it helps: the amount, and the open case. Notes is a tab, so it is not here. */
    const icon = (k) =>
      `<svg class="ui2-mi" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${MORE_ICONS[k]}</svg>`;
    const tile = (k, title, sub, fn, cls = 'ui2-tile') => {
      const b = mk('button', cls, `${icon(k)}<b></b>${sub ? '<small></small>' : ''}`);
      b.type = 'button';
      b.querySelector('b').textContent = title;
      if (sub) b.querySelector('small').textContent = sub;
      b.addEventListener('click', () => {
        d.close();
        fn();
      });
      grid.append(b);
      return b;
    };
    const amount = ($('leftChip')?.textContent || 'Rs.').trim().replace(/\s*left$/i, '');
    const tap = (q) => press(() => document.querySelector(q));
    tile('settings', 'Settings', '', tap('#gear')).dataset.dup = '1';
    tile('report', 'Report', '', tap('.report-open')).dataset.dup = '1';
    tile('reply', 'Reply', '', tap('.reply-open'));
    /* Pictures (money-proof.js): posters that take turns and payment screenshots, one tap from anywhere */
    tile('pictures', 'Pictures', '', () => window.GLMoneyProof?.open()).id = 'ui2PicturesTile';
    const resume = document.querySelector('.resume-open');
    if (resume)
      tile('play', 'Resume', '', () => resume.click(), 'ui2-resume').setAttribute(
        'aria-label',
        'Resume messages',
      );
    tile('case', 'Case page', '', () => Nav.go('case'));
    tile('plus', 'New case', '', newCase);
    const open =
      window.CaseRun?.brief?.()?.name || $('caseSelect')?.selectedOptions[0]?.textContent;
    tile(
      'change',
      'Switch case',
      (open || 'Current case').trim(),
      () => window.CaseSetup?.open({ cases: true }),
      'ui2-tile ui2-case',
    );
    tile('money', 'Amount left', amount, tap('#leftChip')).dataset.last = '1';
    /* Donation receipt (receipts.js): used each time someone gives, so it is in the row next to the thumb. */
    grid.classList.toggle('has-receipt', !!window.GLReceipt);
    if (window.GLReceipt) {
      const t = tile('receipt', 'Receipt', '', () => window.GLReceipt.open());
      t.id = 'ui2ReceiptTile';
      t.classList.add('ui2-tile-receipt');
    }
    /* The Giki pages (each with its own list and WhatsApp). On a computer they are in the left menu (data-dup). */
    for (const [n, id, to] of [
      ['Giki 1', 'ui2GikiTile', '/giki'],
      ['Giki 2', 'ui2Giki2Tile', '/giki2'],
    ]) {
      const g = tile('giki', n, '', () => (location.href = to));
      g.id = id;
      g.classList.add('ui2-tile-giki');
      g.dataset.dup = '1';
    }
    d.showModal();
    /* the most used rows (Giki 1 · Giki 2) are at the bottom: on a short phone the list opens scrolled to them */
    if (d.scrollHeight > d.clientHeight) d.scrollTop = d.scrollHeight;
  }

  /* Keep the primary destination and the three daily controls together at every width. */
  function sendList() {
    const two = document.querySelector('.group-send .group-two');
    const main = $('btnGivelife');
    const test = two?.querySelector('.test-row');
    const sheet = $('tmSheet');
    if (!two || !main || !test || !sheet || $('ui2GroupMore')) return;

    const name = main.querySelector('.gb-name');
    name.replaceChild(document.createTextNode('Send to GiveLife'), name.firstChild);
    main.querySelector('.gb-go').hidden = true;
    test.querySelector('.gb-go').hidden = true;
    /* phone: "Test" and "Timer" (the second word is hidden by responsive.css; the full name stays in aria-label) */
    const testName = test.querySelector('.gb-name');
    testName.replaceChild(
      mk('span', 'tg-word', 'Test<span class="tg-more"> group</span>'),
      testName.firstChild,
    );

    /* One button opens the Timer box: which groups, when, or send now (#tmSheet, app.js). */
    const more = mk('div', 'ui2-group-more');
    more.id = 'ui2GroupMore';
    const other = mk(
      'button',
      'ui2-dock-tool',
      '<span class="tg-word">Timer<span class="tg-more"> &amp; groups</span></span>',
    );
    other.type = 'button';
    other.id = 'ui2GroupPicker';
    other.setAttribute('aria-label', 'Timer & groups');
    other.setAttribute('aria-haspopup', 'dialog');
    other.setAttribute('aria-controls', sheet.id);
    other.setAttribute('aria-expanded', 'false');
    const emptyTestRow = test.parentElement;
    more.append(other, test);
    emptyTestRow.remove();
    two.after(more);

    /* computer: the box stands right above the send buttons, as wide as they are */
    const place = () => {
      const a = other.getBoundingClientRect(),
        z = main.getBoundingClientRect();
      if (!a.width) return;
      sheet.style.setProperty('--tm-x', Math.round(a.left) + 'px');
      sheet.style.setProperty('--tm-w', Math.round(z.right - a.left) + 'px');
      sheet.style.setProperty('--tm-b', Math.round(innerHeight - a.top + 12) + 'px');
    };
    other.addEventListener('click', () => {
      place();
      openTimerBox();
    });
    addEventListener('resize', () => sheet.open && place());
    sheet.addEventListener('tm-open', () => other.setAttribute('aria-expanded', 'true'));
    sheet.addEventListener('close', () => other.setAttribute('aria-expanded', 'false'));
    const paint = () => {
      const waits = Object.keys(groupTimers).length > 0;
      other.toggleAttribute('data-scheduled', waits);
      other.title = waits ? 'A group send is scheduled' : '';
    };
    addEventListener('group-timers', paint);
    paint();
    // opened straight on the message page (#/preview, a refresh there): the card sits inside it, outside .app, for now
    (two.closest('.app') || document.querySelector('.app'))?.classList.add('ui2-message-home');
  }
  /* Phone and tablet: every sheet closes with a pull down (owner, 2026-12-24). A sheet = an open window that does not
     start at the very top of the screen; a whole page is left with its Back. It follows the finger and closes past a third
     of it (or on a flick), a short pull springs back. Closing is the phone's Back: a sheet that has to ask first asks.
     Not a pull: a list that is scrolled down, a box to type in, a ≡ row, a second finger, words being marked. */
  function pulls() {
    const phone = matchMedia('(max-width: 899.98px)');
    const page = (d) =>
      d.matches('#rcPage, #rcHist, #picturesPage') || !!d.querySelector('#cloudLogin');
    const mark = (d) => {
      d.removeAttribute('data-pull');
      const top = d.offsetTop; // its place, not where its slide-in is now
      if (!phone.matches || top <= 4 || page(d)) return;
      d.dataset.pull = innerHeight - top - d.offsetHeight > 24 ? 'low' : ''; // it hung in the middle: down to the thumb
      if (!d.querySelector('.ui2-sheet-grip, .tm-grip, .ui2-pull')) {
        const grip = mk('i', 'ui2-pull', '');
        grip.setAttribute('aria-hidden', 'true');
        d.prepend(grip);
      }
    };
    new MutationObserver((list) => {
      for (const { target: d } of list)
        if (d.tagName === 'DIALOG' && d.open && d.matches(':modal') && !d.dataset.pulled) mark(d);
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] });
    let from = null;
    const put = (d, how, y) => {
      d.style.setProperty('transition', how, 'important');
      d.style.setProperty('transform', y ? `translateY(${y})` : 'none', 'important');
    };
    const clear = (d) => {
      for (const k of ['transition', 'transform']) d.style.removeProperty(k);
      delete d.dataset.pulled;
    };
    const end = (e) => {
      const was = from;
      from = null;
      if (!was?.on) return;
      const d = was.d;
      const gone =
        e.type === 'touchend' && (was.dy > d.offsetHeight / 3 || (was.vy > 0.6 && was.dy > 24));
      put(d, 'transform 0.2s ease-out', gone ? '110%' : '0px');
      setTimeout(() => {
        if (gone && d.tagName !== 'DIALOG') d.parentElement.open = false;
        else if (gone && d.open) {
          const ask = new Event('cancel', { cancelable: true });
          d.dispatchEvent(ask);
          if (!ask.defaultPrevented) d.close();
          else if (d.open) d.onBack?.();
        }
        clear(d);
      }, 200);
    };
    const move = (e) => {
      if (!from) return;
      const t = e.touches[0];
      const dy = t.clientY - from.y;
      if (!from.on) {
        const dx = Math.abs(t.clientX - from.x);
        if (Math.max(Math.abs(dy), dx) < 4) return;
        const marks = e.timeStamp - from.t > 450 && getSelection().type === 'Range'; // a long press marks words
        if (e.touches.length > 1 || dy <= dx || !e.cancelable || marks) return void (from = null);
        from.on = true;
        from.d.dataset.pulled = '1';
      }
      if (e.cancelable) e.preventDefault(); // the page under it must not move or reload
      from.vy = (dy - from.dy) / Math.max(1, e.timeStamp - from.last);
      from.last = e.timeStamp;
      from.dy = Math.max(0, dy);
      put(from.d, 'none', from.dy + 'px');
    };
    document.addEventListener(
      'touchstart',
      (e) => {
        if (from?.on) return;
        from = null;
        const list = phone.matches && e.target.closest?.('.focus-rail-more[open] > div'); // ⋯ More of the message page
        const d = list || e.target.closest?.('dialog[data-pull][open]');
        const t = e.touches[0];
        if (!d || e.touches.length > 1 || d.dataset.pulled) return;
        if (t.clientY < d.getBoundingClientRect().top) return; // the dark part beside it
        for (let n = e.target; n; n = n === d ? null : n.parentElement) {
          if (n.scrollTop > 0 || n.matches('input, textarea, select, [contenteditable="true"]'))
            return;
          if (n !== d && getComputedStyle(n).touchAction === 'none') return;
        }
        from = { d, x: t.clientX, y: t.clientY, t: e.timeStamp, last: e.timeStamp, dy: 0, vy: 0 };
      },
      { capture: true, passive: true },
    );
    document.addEventListener('touchmove', move, { capture: true, passive: false });
    document.addEventListener('touchend', end, true);
    document.addEventListener('touchcancel', end, true);
  }
  pulls();
  /* Main page: the sheet screens that lie on another page (Pictures on Poster on Settings …) have it left of Done */
  function mainButtons() {
    const all = [];
    for (const id of ['picturesDone', 'posterClose']) {
      const done = $(id);
      if (!done || done.dataset.main) continue;
      done.dataset.main = '1';
      const b = mk(
        'button',
        'ui2-main',
        '<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 11l8-7 8 7v8.5a1.5 1.5 0 0 1-1.5 1.5H15v-6H9v6H5.5A1.5 1.5 0 0 1 4 19.5z"/></svg><span>Main page</span>',
      );
      b.type = 'button';
      b.hidden = true;
      b.addEventListener('click', () => window.ui2Main());
      if (id === 'picturesDone') {
        const row = mk('div', 'ui2-main-row', '');
        done.before(row);
        row.append(b, done);
      } else done.before(b);
      all.push(b);
    }
    if (!all.length) return;
    new MutationObserver(() => {
      const deep = !ui2Wide.matches && document.querySelectorAll('dialog[open]').length > 1;
      for (const b of all) if (b.hidden === deep) b.hidden = !deep;
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] });
  }

  /* Computer: today's message with its style choices and keyboard letters; chat becomes a slim bar. */
  function desk() {
    const card = $('card'),
      tools = card?.querySelector('.tools');
    const talk = document.querySelector('#main-workspace .talk');
    const form = $('cmdForm'),
      log = $('log');
    if (!card || !tools || !talk || !form || !log || $('ui2Styles')) return;
    const styles = mk('div', 'ui2-styles');
    styles.id = 'ui2Styles';
    styles.setAttribute('role', 'group');
    styles.setAttribute('aria-label', 'Write a new message in another style');
    for (const [key, label, hint] of [
      ['ur', 'Urdu + English', 'Write a new message: Urdu + English'],
      ['en', 'English', 'Write a new message: English'],
      ['trigger', 'Trigger', 'Makes the message on screen stronger, in its own language.'],
      [
        'fix',
        'Style fix',
        'Same words in your style: bold and italic lines, and anything missing added. Nothing new is written.',
      ],
    ]) {
      const b = mk('button', '', label);
      b.type = 'button';
      b.dataset.style = key;
      if (key !== 'fix')
        b.setAttribute('aria-pressed', 'false'); /* Style fix is an action, not a choice */
      b.title = hint;
      b.addEventListener('click', () => {
        Nav.go('preview');
        setTimeout(
          () =>
            document
              .querySelector(
                key === 'fix'
                  ? '#focusStyleFix'
                  : key === 'trigger'
                    ? '.focus-styles [data-trigger]'
                    : `.focus-styles [data-lang="${key}"]`,
              )
              ?.click(),
          250,
        );
      });
      styles.append(b);
    }
    /* The reader tells us what it last wrote, so the chips here show the same choice. */
    addEventListener('message-style-state', (e) => {
      const { lang, trigger } = e.detail || {};
      for (const b of styles.children)
        if (b.dataset.style !== 'fix')
          b.setAttribute(
            'aria-pressed',
            String(b.dataset.style === 'trigger' ? !!lang && trigger : b.dataset.style === lang),
          );
    });
    const poster = $('previewChangePoster');
    const overflow = tools.querySelector('.overflow-tools > div');
    if (overflow) {
      const copy = $('copy');
      copy.textContent = 'Copy';
      overflow.parentElement.before(copy);
      overflow.prepend($('fresh'));
      if (poster) overflow.prepend(poster);
      overflow.append(styles);
    }
    if ($('openCase')) $('openCase').style.display = ''; // More → Case page exists on /new only
  }

  function placeholder() {
    const cmd = $('cmd');
    if (!cmd) return;
    if (band() === 'desk') {
      if (!cmd.dataset.ui2Ph) cmd.dataset.ui2Ph = cmd.placeholder;
      cmd.placeholder = 'Tell the app what changed…';
    } else if (cmd.dataset.ui2Ph) cmd.placeholder = cmd.dataset.ui2Ph;
  }

  /* Quick chips fill the box; nothing is sent until the send arrow is pressed. */
  const CHIP_TEXT = {
    'Amount left…': 'Amount left is Rs. ',
    'Amount left': 'Amount left is Rs. ',
    'Send all': 'Send all',
    'New wording': 'New wording',
    'Send to GiveLife': 'Send to GiveLife',
  };
  function addChips(box, input, names) {
    for (const name of names) {
      const b = mk('button', 'ui2-chip', '');
      b.type = 'button';
      b.textContent = name;
      b.addEventListener('click', () => {
        if (name === 'Show message') {
          $('histClose')?.click();
          setTimeout(() => (typeof Nav !== 'undefined' ? Nav.go('preview') : null), 50);
          return;
        }
        if (!input) return;
        input.value = CHIP_TEXT[name];
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
      });
      box.append(b);
    }
  }
  function chatChips() {
    const form = $('histForm');
    if (!form || $('ui2HistChips')) return;
    const chips = mk('div', 'ui2-chips ui2-hist-chips');
    chips.id = 'ui2HistChips';
    chips.setAttribute('aria-label', 'Quick commands');
    addChips(chips, $('histCmd'), ['Amount left', 'New wording', 'Send all']);
    form.before(chips);
    /* Back: the Donors dock's round ‹, in the bottom row just left of the main action (owner: near the thumb). */
    const back = $('histMain');
    if (back) {
      back.innerHTML =
        '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg>';
      back.setAttribute('aria-label', 'Back');
      chips.lastElementChild.before(back);
    }
    /* Money left sits in the chat header (tap = type a new amount) */
    const head = document.querySelector('#hist > header'),
      left = $('leftChip');
    if (head && left) {
      const m = mk('button', 'ui2-hist-left', '');
      m.type = 'button';
      m.id = 'ui2HistLeft';
      const sync = () => (m.textContent = left.textContent.trim());
      sync();
      new MutationObserver(sync).observe(left, {
        childList: true,
        subtree: true,
        characterData: true,
      });
      m.addEventListener('click', () => chips.firstChild?.click());
      head.append(m);
    }
    /* Keyboard open: the chat fits the space above it and the newest reply stays in view */
    const vv = window.visualViewport,
      hist = $('hist'),
      log = $('histLog');
    if (vv && hist) {
      /* Some phones shrink the whole page when the keyboard opens (innerHeight too), so the keyboard is the drop
         from the tallest height seen at this width, not innerHeight - vv.height. */
      let baseH = Math.max(innerHeight, vv.height),
        baseW = innerWidth;
      const fit = () => {
        if (innerWidth !== baseW) {
          baseW = innerWidth;
          baseH = Math.max(innerHeight, vv.height);
        }
        baseH = Math.max(baseH, innerHeight, vv.height);
        hist.style.setProperty('--ui2-hist-vvh', Math.round(vv.height) + 'px');
        const typing =
            document.activeElement === $('histCmd') && matchMedia('(pointer: coarse)').matches,
          kb = baseH - vv.height > 120 || (typing && baseH - vv.height > 60);
        if (kb !== hist.classList.contains('ui2-kb')) {
          hist.classList.toggle('ui2-kb', kb);
          if (kb && log) log.scrollTop = log.scrollHeight;
        }
      };
      vv.addEventListener('resize', fit);
      addEventListener('resize', fit);
      hist.addEventListener('focusin', fit);
      hist.addEventListener('focusout', () => setTimeout(fit, 120));
      fit();
    }
  }

  /* Computer: Chat is its own screen, opened from the top bar. */
  function topChat() {
    const bar = document.querySelector('.app > .brandbar'),
      notes = $('donorNotesShortcut');
    if (!bar || !notes || $('ui2TopChat')) return;
    const b = mk('button', 'ui2-top-chat', 'Chat');
    b.type = 'button';
    b.id = 'ui2TopChat';
    b.addEventListener('click', () => $('chatOpen')?.click());
    bar.insertBefore(b, notes);
  }

  const run = () => {
    topChat();
    tabs();
    sendList();
    mainButtons();
    desk();
    chatChips();
    markChip();
    if (!document.body.dataset.ui2Band) placeStatus();
  };
  const relayout = () => {
    placeStatus();
    placeholder();
  };
  run();
  relayout();
  ui2Observe(ui2Frame(run), {
    characterData: true,
  });
  for (const q of ['(min-width: 900px)', '(min-width: 700px)'])
    matchMedia(q).addEventListener('change', relayout);
  addEventListener('studio-navigate', paintTabs);
  addEventListener('popstate', paintTabs);
  addEventListener('hashchange', paintTabs);
})();

/* 8. Message reader and editor (PDF pages 10-14).
   One bottom row: Test (group message) or Copy (DM message), Edit (Done while editing), ⋯ and Back; the other one, Save Base and Next wording live inside ⋯.
   While editing, bold and italic show as bold and italic (no stars), with ONE small floating bar: B I ♥ Dua ×.
   The live editor writes WhatsApp text (*bold*, _italic_) back into the real box, so saving is unchanged. */
(() => {
  const $ = (id) => document.getElementById(id);
  function dock() {
    const screen = $('messageFocus');
    const bar = screen?.querySelector('.ui2-reader-dock');
    const more = screen?.querySelector('.focus-rail-more');
    if (!bar || !more || bar.dataset.ui2Row) return;
    const panel = more.querySelector(':scope > div');
    for (const id of ['focusNext', 'focusTest', 'focusCopy', 'focusSave']) {
      const b = $(id);
      if (b && panel) panel.prepend(b);
    }
    const sum = more.querySelector('summary');
    sum.textContent = 'More';
    /* Minimal reader (owner's pick): the message fills the screen at full width; one thin row under it with
       ‹ 1 of 5 › (a quick swipe on the message does the same) and 📎 files; then Edit | Copy | Test | More | Back.
       More holds Rewrite (Urdu + English, English, Trigger, Style fix), New versions, Save Base and the files.
       The real buttons are moved, never rebuilt. */
    /* Owner's layout: Copy, Edit, Save base and ⋯ More sit on the message (bottom right). The bottom row is
       Generate · Test · Back (Back right-most, under the thumb). The real buttons are moved, never rebuilt. */
    const tools = document.createElement('div');
    tools.id = 'ui2MsgTools';
    tools.className = 'ui2-msgtools';
    tools.setAttribute('role', 'group');
    tools.setAttribute('aria-label', 'Message tools');
    for (const id of ['focusCopy', 'focusEdit']) if ($(id)) tools.append($(id));
    tools.append(more);
    $('focusFormatted')?.after(tools);
    /* ⋯ More closes with a tap outside it (that tap does nothing else) or with Esc */
    document.addEventListener(
      'click',
      (e) => {
        if (!more.open || more.contains(e.target) || e.target.closest?.('dialog[open]')) return; // a dialog opened from More works
        more.open = false;
        e.preventDefault();
        e.stopPropagation();
      },
      true,
    );
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && more.open) more.open = false;
    });
    if ($('focusTest')) bar.append($('focusTest'));
    /* More opens upward; when there is no room above (a short message on a computer) it opens downward */
    more.addEventListener('toggle', () => {
      if (!more.open) return;
      const list = more.querySelector(':scope > div');
      more.dataset.down = '0';
      requestAnimationFrame(() => {
        if (list && list.getBoundingClientRect().top < 8) more.dataset.down = '1';
      });
    });
    if ($('focusBack')) {
      bar.append($('focusBack'));
      $('focusBack').setAttribute('aria-label', 'Back');
    }
    /* the More sheet covers the More button: a clear Done closes it (tapping outside or Esc still works) */
    const sheet = more?.querySelector(':scope > div');
    if (sheet && !sheet.querySelector('.ui2-more-done')) {
      const done = document.createElement('button');
      done.type = 'button';
      done.className = 'ui2-more-done';
      done.textContent = 'Done';
      done.addEventListener('click', () => {
        more.open = false;
        more.querySelector('summary')?.focus({ preventScroll: true });
      });
      sheet.prepend(done);
    }
    /* a short note above the rewrite row: what was written, or why it was not (the status line is hidden on phones) */
    if (!$('ui2Note')) {
      const n = document.createElement('div');
      n.id = 'ui2Note';
      n.className = 'ui2-note';
      n.setAttribute('role', 'status');
      n.hidden = true;
      screen.append(n);
      addEventListener('message-note', (e) => {
        const { text, error } = e.detail || {};
        if (!text) return;
        n.textContent = text;
        n.dataset.error = error ? '1' : '';
        n.hidden = false;
        clearTimeout(n._t);
        n._t = setTimeout(() => (n.hidden = true), error ? 8000 : 3500);
      });
      n.addEventListener('click', () => (n.hidden = true));
    }
    const rw = document.createElement('div'); // Paste · English · Urdu + English · Trigger · Style fix, one tap each
    rw.id = 'ui2RewriteRow';
    rw.className = 'ui2-rewrite-row';
    rw.setAttribute('role', 'group');
    rw.setAttribute('aria-label', 'Rewrite the message');
    const styles = screen.querySelector('.focus-styles');
    if ($('focusPaste')) rw.append($('focusPaste')); // Paste first: the owner's copied message in one tap
    if (styles) rw.append(styles);
    if ($('focusStyleFix')) rw.append($('focusStyleFix'));
    if (panel && !panel.dataset.ui2Top) {
      panel.dataset.ui2Top = '1';
      /* More keeps only the files list and Manual messages. Next version, Save Base, Generate and Replace are
         already on the screen (‹ ›, 💾, Generate), so their real buttons wait here, hidden, for those to press. */
      let keep = $('ui2Keep');
      if (!keep) {
        keep = document.createElement('span');
        keep.id = 'ui2Keep';
        keep.hidden = true;
        screen.append(keep);
      }
      for (const id of ['focusNext', 'focusSave', 'focusRetry', 'focusRegenerate'])
        if ($(id)) keep.append($(id));
    }
    const paper = $('focusFormatted')?.parentElement;
    if (paper && !$('ui2Swipe')) {
      const sw = document.createElement('div');
      sw.id = 'ui2Swipe';
      sw.className = 'ui2-swipe';
      sw.innerHTML =
        '<button type="button" class="ui2-swipe-prev" aria-label="Previous version">‹</button>' +
        '<span class="ui2-ver" aria-live="polite">Original</span>' +
        '<button type="button" class="ui2-swipe-next" aria-label="Next version">›</button>' +
        '<span class="ui2-swipe-gap"></span>' +
        '<button type="button" class="ui2-gen-btn" aria-label="Write 5 new versions" title="Delete the old versions and write 5 new ones"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></svg><span class="ui2-gen-w">Generate</span></button>' +
        '<button type="button" class="ui2-base-btn" title="Make the message you see the base message. New versions are written from it.">Save base</button>' +
        '<button type="button" class="ui2-files-btn" aria-label="Files that go with the message">📎<span class="ui2-files-w"> Files</span></button>';
      bar.before(sw);
      sw.after(rw);
      bar.prepend(sw.querySelector('.ui2-gen-btn')); // bottom row: Generate · Test · Back
      const baseBtn = sw.querySelector('.ui2-base-btn'); // Save base: a small 💾 on the message
      baseBtn.setAttribute('aria-label', 'Save base');
      baseBtn.innerHTML =
        '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8M7 3v5h8"/></svg>';
      tools.insertBefore(baseBtn, more);
      let navAt = 0; // a version change slides; any other new text (a rewrite, Generate) fades in instead
      /* ‹ ›: the next / previous version slides in from that side, like a swipe */
      const go = (dir) => {
        navAt = Date.now();
        return Promise.resolve(
          window.focusVersionStep ? window.focusVersionStep(dir) : $('focusNext')?.click(),
        ).then((changed) => {
          if (!changed) return;
          slide(dir * 28, 0);
          void msg.offsetWidth;
          slide(0, 200);
        });
      };
      baseBtn.onclick = () => $('focusSave')?.click();
      /* Write 5 new versions: presses the real Generate button; it waits while versions are being written */
      const writeBtn = bar.querySelector('.ui2-gen-btn');
      // ✦ = replace: the old versions are deleted and a fresh 5 are written from the base message
      writeBtn.onclick = () => ($('focusRegenerate') || $('focusRetry'))?.click();
      if ($('focusRetry')) {
        /* While 5 versions are being written the sparkle becomes the live count: 0/5, 1/5 … 5/5 */
        const icon = writeBtn.innerHTML;
        const sync = () => {
          const busy = $('focusRetry').disabled;
          writeBtn.disabled = busy;
          writeBtn.dataset.busy = busy ? '1' : '';
          const count = busy
            ? $('focusState')?.querySelector('.fx-count')?.textContent || '0/5'
            : '';
          if (busy) {
            if (writeBtn.textContent !== count) writeBtn.textContent = count;
            writeBtn.setAttribute('aria-label', 'Writing versions ' + count.replace('/', ' of '));
          } else if (writeBtn.dataset.count) {
            writeBtn.innerHTML = icon;
            writeBtn.setAttribute('aria-label', 'Write 5 new versions');
          }
          writeBtn.dataset.count = count;
        };
        sync();
        new MutationObserver(sync).observe($('focusRetry'), {
          attributes: true,
          attributeFilter: ['disabled'],
        });
        if ($('focusState'))
          new MutationObserver(sync).observe($('focusState'), {
            childList: true,
            subtree: true,
            characterData: true,
          });
      }
      sw.querySelector('.ui2-swipe-prev').onclick = () => go(-1);
      sw.querySelector('.ui2-swipe-next').onclick = () => go(1);
      sw.querySelector('.ui2-files-btn').onclick = () => {
        more.open = true;
        requestAnimationFrame(() => $('ui2ReaderExtras')?.scrollIntoView({ block: 'nearest' }));
      };
      const ver = sw.querySelector('.ui2-ver');
      const verBox = document.createElement('span'); // "4 of 10" with "or swipe the message" under it (phone, tablet)
      verBox.className = 'ui2-ver-box';
      ver.before(verBox);
      const hint = document.createElement('small');
      hint.className = 'ui2-swipe-hint';
      hint.textContent = 'or swipe the message';
      verBox.append(ver, hint);
      /* a new, unsaved text: the middle of the pill is a yellow "✓ Save" button; after it, "Saved" for a moment */
      let savedT = 0,
        askedAt = 0; // Save was tapped: "✓ Saved" shows when the text really is saved (after the confirm box)
      const saveDraft = () => {
        if (sw.dataset.draft !== '1') return;
        askedAt = Date.now();
        baseBtn.click();
      };
      const savedNow = () => {
        sw.dataset.saved = '1';
        clearTimeout(savedT);
        savedT = setTimeout(() => {
          sw.dataset.saved = '';
          paintDots();
        }, 1400);
      };
      // the confirm box closed: a save finishes within moments; after that a cleared draft is not a save (‹ › went back)
      $('focusBaseDialog')?.addEventListener('close', () => setTimeout(() => (askedAt = 0), 3000));
      verBox.addEventListener('click', saveDraft);
      verBox.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          saveDraft();
        }
      });
      /* minimal: ‹ 1/5 › sits inside the message (bottom left, next to the small icons), so there is one row less;
         a new, unsaved text turns the pill yellow ("Not saved") */
      tools.prepend(sw);
      const paintDots = () => {
        const v = $('focusVersion'),
          n = Number(v?.dataset.n || 0),
          i = Number(v?.dataset.i || 0);
        // phones: a short label, so it never runs into the › arrow ("1/5", "Base +5")
        const tiny = matchMedia('(max-width: 380px)').matches;
        const draft = v?.dataset.draft === '1'; // a button wrote it: not saved, never called "Base"
        if (!draft && sw.dataset.draft === '1' && askedAt && Date.now() - askedAt < 120000) {
          askedAt = 0;
          if ((Number(v?.dataset.i || 0) || 0) === 0) savedNow(); // it became the base: say so where the finger is
        }
        sw.dataset.draft = draft ? '1' : ''; // a new text: the white "Save" capsule (tap to save)
        if (draft) {
          verBox.setAttribute('role', 'button');
          verBox.tabIndex = 0;
          verBox.setAttribute('aria-label', 'Not saved. Save this text');
        } else {
          verBox.removeAttribute('role');
          verBox.removeAttribute('tabindex');
          verBox.removeAttribute('aria-label');
        }
        ver.textContent = draft
          ? 'Save'
          : sw.dataset.saved === '1'
            ? 'Saved'
            : i
              ? i + '/' + n
              : n && !tiny
                ? 'Base +' + n
                : 'Base'; // a short label: it sits in a small pill inside the message
        baseBtn.dataset.pending = i || draft ? '1' : ''; // Save base makes what is showing the base
      };
      paintDots();
      if ($('focusVersion'))
        new MutationObserver(paintDots).observe($('focusVersion'), {
          attributes: true,
          attributeFilter: ['data-n', 'data-i', 'data-draft'],
        });
      /* swipe the message sideways: it follows the finger; past 60px (or a quick flick) it slides out and the next /
         previous version slides in. With no versions yet, the swipe makes them. */
      const msg = $('focusFormatted');
      /* the message box fills the space the phone really shows (it shrinks when the keyboard opens) */
      const vv = window.visualViewport;
      const fitVv = () => {
        screen.style.setProperty('--ui2-vvh', Math.round(vv ? vv.height : innerHeight) + 'px');
        // the keyboard opened or closed: the message measures its size again for the new height
        requestAnimationFrame(() => window.focusFit?.(true));
      };
      fitVv();
      (vv || window).addEventListener('resize', fitVv);
      const still = matchMedia('(prefers-reduced-motion: reduce)');
      let start = null,
        gen = 0; // each swipe gets a number: a newer swipe cancels the animation of an older one
      const slide = (x, ms) => {
        msg.style.transition =
          ms && !still.matches
            ? 'transform ' + ms + 'ms cubic-bezier(.2,.8,.2,1), opacity ' + ms + 'ms ease'
            : x
              ? 'none'
              : '';
        msg.style.transform = x ? 'translate3d(' + x + 'px,0,0)' : '';
        msg.style.opacity = x ? String(Math.max(0.35, 1 - Math.abs(x) / 400)) : '';
      };
      /* any other new text (a rewrite, Trigger, Generate, Done) fades in, so the change is seen and never jumps */
      new MutationObserver(() => {
        if (still.matches || Date.now() - navAt < 1200 || !msg.textContent.trim()) return;
        msg.animate?.([{ opacity: 0.25 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' });
      }).observe(msg, { childList: true, characterData: true, subtree: true });
      paper.addEventListener('pointerdown', (e) => {
        if (
          !$('focusText')?.hidden ||
          e.target.closest('button, a, summary, details, textarea, [contenteditable="true"]')
        )
          return;
        if (matchMedia('(min-width: 900px)').matches) return; // the computer: Previous / Next buttons, no swipe
        gen++; // a swipe made while the last one is still sliding takes over at once
        slide(0, 0);
        start = { x: e.clientX, y: e.clientY, t: Date.now(), dx: 0, side: false };
      });
      paper.addEventListener('pointermove', (e) => {
        if (!start) return;
        const dx = e.clientX - start.x,
          dy = e.clientY - start.y;
        if (!start.side) {
          if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) return (start = null); // reading: a vertical scroll
          if (Math.abs(dx) < 6) return;
          start.side = true;
          paper.setPointerCapture?.(e.pointerId);
        }
        start.dx = dx;
        /* one paint per frame while the finger moves */
        if (!start.raf)
          start.raf = requestAnimationFrame(() => {
            if (start) {
              start.raf = 0;
              slide(start.dx, 0);
            }
          });
      });
      /* Let go past 40px (or a quick flick): the next / previous version shows AT ONCE and slides in from the side the
         finger came from. It does not wait for the old one to slide out or for the server. */
      const finish = () => {
        if (!start) return;
        const { dx, t, side, raf } = start;
        if (raf) cancelAnimationFrame(raf);
        start = null;
        if (!side) return;
        const flick = Math.abs(dx) > 20 && Date.now() - t < 300;
        if (Math.abs(dx) < 40 && !flick) return slide(0, 160);
        const mine = ++gen,
          w = paper.clientWidth || 360,
          dir = dx < 0 ? 1 : -1;
        navAt = Date.now();
        Promise.resolve(window.focusVersionStep ? window.focusVersionStep(dir, true) : false).then(
          (changed) => {
            if (mine !== gen) return; // a newer swipe took over
            slide(changed ? dir * w * 0.3 : dx, 0);
            void msg.offsetWidth;
            slide(0, 170);
          },
        );
      };
      paper.addEventListener('pointerup', finish);
      paper.addEventListener('pointercancel', () => {
        if (start?.side) slide(0, 180);
        start = null;
      });
    }
    bar.dataset.ui2Row = '1';
    dockKind();
  }
  /* Test and Copy stay in the bottom row for a group and for a DM message alike. */
  function dockKind() {
    const screen = $('messageFocus');
    const bar = screen?.querySelector('.ui2-reader-dock');
    if (!bar || !bar.dataset.ui2Row) return;
    const tools = $('ui2MsgTools');
    for (const id of ['focusEdit', 'focusCopy']) {
      const b = $(id);
      if (b && tools && b.parentElement !== tools) tools.prepend(b);
    }
    const test = $('focusTest');
    if (test && test.parentElement !== bar) bar.insertBefore(test, $('focusBack'));
    screen
      .querySelector('.focus-rail-more > summary')
      ?.setAttribute('aria-label', 'More: rewrite, new versions, Save Base and files');
  }
  addEventListener('reader-kind', dockKind);

  /* WhatsApp text <-> simple HTML for the live editor. */
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  function toHtml(text) {
    return String(text)
      .split('\n')
      .map((line) => {
        let h = esc(line)
          .replace(/(^|[^\p{L}\p{N}*])\*(\S(?:[^*\n]*\S)?)\*(?=$|[^\p{L}\p{N}*])/gu, '$1<b>$2</b>')
          .replace(/(^|[^\p{L}\p{N}_])_(\S(?:[^_\n]*\S)?)_(?=$|[^\p{L}\p{N}_])/gu, '$1<i>$2</i>');
        return '<div>' + (h || '<br>') + '</div>';
      })
      .join('');
  }
  function wrap(inner, mark) {
    const lead = inner.match(/^\s*/)[0],
      tail = inner.match(/\s*$/)[0],
      core = inner.trim();
    return core ? lead + mark + core + mark + tail : inner;
  }
  function inline(node) {
    let out = '';
    for (const n of node.childNodes) {
      if (n.nodeType === 3) out += n.nodeValue.replace(/ /g, ' ');
      else if (n.nodeName === 'BR') out += '\n';
      else if (/^(B|STRONG)$/.test(n.nodeName)) out += wrap(inline(n), '*');
      else if (/^(I|EM)$/.test(n.nodeName)) out += wrap(inline(n), '_');
      else if (/^(DIV|P)$/.test(n.nodeName))
        out += (out && !out.endsWith('\n') ? '\n' : '') + block(n);
      else out += inline(n);
    }
    return out;
  }
  function block(div) {
    const t = inline(div);
    return t === '\n' ? '' : t.replace(/\n$/, '');
  }
  function toText(root) {
    const parts = [];
    let loose = '';
    for (const n of root.childNodes) {
      if (/^(DIV|P)$/.test(n.nodeName)) {
        if (loose) (parts.push(loose), (loose = ''));
        parts.push(block(n));
      } else if (n.nodeName === 'BR') {
        parts.push(loose);
        loose = '';
      } else
        loose +=
          n.nodeType === 3 ? n.nodeValue.replace(/\u00a0/g, ' ') : inline({ childNodes: [n] });
    }
    if (loose) parts.push(loose);
    return parts.join('\n');
  }

  function live() {
    const box = $('focusText'),
      shown = $('focusFormatted');
    if (!box || !shown || $('ui2Live')) return;
    const ed = document.createElement('div');
    ed.id = 'ui2Live';
    ed.className = 'ui2-live';
    ed.contentEditable = 'true';
    ed.spellcheck = true;
    ed.setAttribute('role', 'textbox');
    ed.setAttribute('aria-multiline', 'true');
    ed.setAttribute('aria-label', 'Edit WhatsApp message');
    ed.hidden = true;
    box.after(ed);
    const tools = document.createElement('div');
    tools.className = 'ui2-float';
    tools.id = 'ui2Float';
    tools.setAttribute('role', 'toolbar');
    tools.setAttribute('aria-label', 'Text style');
    tools.hidden = true;
    tools.innerHTML =
      '<button type="button" data-cmd="bold" aria-label="Bold"><b>B</b></button>' +
      '<button type="button" data-cmd="italic" aria-label="Italic"><i>I</i></button>' +
      '<button type="button" data-ins="💔" aria-label="Heart">♥</button>' +
      '<button type="button" data-ins="🤲" aria-label="Dua">Dua</button>';
    ed.before(tools);
    let pushing = false;
    const push = () => {
      const text = toText(ed);
      if (box.value === text) return;
      box.value = text;
      pushing = true;
      box.dispatchEvent(new Event('input', { bubbles: true }));
      pushing = false;
    };
    ed.addEventListener('input', push);
    /* Paste = the text exactly as copied. The caret may sit inside an old bold / italic line (an emptied bold line
       keeps its <b>), and plain insertText would then be bold too (the whole message came out *wrapped*). So the
       caret is first lifted OUT of every <b> / <i> (splitting them around it), then the text goes in. */
    const isMark = (n) => n && n !== ed && /^(B|I|STRONG|EM)$/.test(n.nodeName);
    function liftCaretOutOfMarks() {
      const sel = getSelection();
      if (!sel.rangeCount) return;
      const range = sel.getRangeAt(0);
      let node =
        range.startContainer.nodeType === 1
          ? range.startContainer
          : range.startContainer.parentElement;
      const chain = [];
      for (let n = node; n && n !== ed; n = n.parentElement) if (isMark(n)) chain.push(n); // innermost first
      for (const f of chain) {
        const tail = document.createRange();
        tail.setStart(range.startContainer, range.startOffset);
        tail.setEnd(f, f.childNodes.length);
        const rest = tail.extractContents();
        if (rest.textContent !== '') {
          const copy = f.cloneNode(false);
          copy.append(rest);
          f.after(copy); // what was after the caret stays formatted
        }
        const empty = f.textContent === '';
        range.setStartAfter(f);
        range.collapse(true);
        if (empty) f.remove();
      }
      sel.removeAllRanges();
      sel.addRange(range);
      for (const cmd of ['bold', 'italic'])
        if (document.queryCommandState(cmd)) document.execCommand(cmd);
    }
    ed.addEventListener('paste', (e) => {
      e.preventDefault();
      let text = e.clipboardData.getData('text/plain') || '';
      if (!text) {
        // some apps copy only HTML: take its words, a line break for each <br> and block
        const html = e.clipboardData.getData('text/html');
        if (html)
          text = new DOMParser()
            .parseFromString(
              html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h[1-6])>/gi, '</$1>\n'),
              'text/html',
            )
            .body.textContent.replace(/\n{3,}/g, '\n\n')
            .replace(/\n+$/, '');
      }
      text = text.replace(/\r\n?/g, '\n');
      if (!text) return;
      const sel = getSelection();
      if (!sel.rangeCount || !ed.contains(sel.anchorNode)) return;
      if (!sel.isCollapsed) document.execCommand('delete'); // pasting over a selection replaces it
      liftCaretOutOfMarks();
      document.execCommand('insertText', false, text);
      push();
    });
    tools.addEventListener('mousedown', (e) => e.preventDefault());
    tools.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.hasAttribute('data-done')) {
        push();
        $('focusEdit')?.click();
        return;
      }
      ed.focus();
      if (b.dataset.cmd) document.execCommand(b.dataset.cmd);
      else document.execCommand('insertText', false, b.dataset.ins);
      push();
    });
    /* Follow the real editor: when it opens, the live one takes its place. */
    const sync = () => {
      const on = !box.hidden;
      if (on && ed.hidden) {
        ed.innerHTML = toHtml(box.value);
        ed.style.fontSize = box.style.fontSize || '';
        ed.hidden = false;
        tools.hidden = false;
        box.classList.add('ui2-under');
        ed.focus({ preventScroll: true });
      } else if (!on && !ed.hidden) {
        ed.hidden = true;
        tools.hidden = true;
        box.classList.remove('ui2-under');
      }
    };
    new MutationObserver(sync).observe(box, { attributes: true, attributeFilter: ['hidden'] });
    /* Text put into the real box by other buttons (new style, undo) shows up in the live editor too. */
    box.addEventListener('input', () => {
      if (!ed.hidden && !pushing && toText(ed) !== box.value) ed.innerHTML = toHtml(box.value);
    });
    sync();
  }
  const run = () => {
    dock();
    live();
  };
  run();
  ui2Observe(ui2Frame(run));
})();

/* 9. Donors (PDF pages 15-23, V4 page 40). Same tab words on phone and computer, search as an icon on a phone,
   "+ Add" opens Add numbers first, DM ★ Important shows how many, and while DMs go out the bar is ONE amber
   "Stop DMs · 3 of 7 sent". All buttons are the existing ones, moved or relabelled. */
(() => {
  const $ = (id) => document.getElementById(id);
  const wide = () => ui2Wide.matches;
  const setText = (n, t) => n && n.textContent !== t && (n.textContent = t);
  function head() {
    const h = document.querySelector('.donor-head'),
      nav = $('donorNavMore'),
      add = $('donorAdd');
    if (!h || !nav || !add) return;
    const panel = nav.querySelector('.compact-nav-panel');
    const sum = nav.querySelector('summary');
    const phone = !wide(),
      bar = document.querySelector('.donor-toolbar'),
      hide = $('donorHideRow');
    /* Phone: the menu is one "More" button at the end of the tabs row; computer: the "+ Add" button in the header. */
    setText(sum, phone ? 'More' : '+ Add');
    const label = phone ? 'More: add donors and list options' : 'Add donors';
    // Write only real changes: this runs on every page change, and a same-value write wakes every watcher again.
    if (sum.getAttribute('aria-label') !== label) sum.setAttribute('aria-label', label);
    if (!nav.classList.contains('ui2-add-menu')) nav.classList.add('ui2-add-menu');
    const numbers = $('donorNumbers'),
      bulk = $('donorBulk');
    if (panel && numbers && panel.firstElementChild !== numbers) panel.prepend(numbers);
    if (panel && add.parentElement !== panel) numbers ? numbers.after(add) : panel.prepend(add);
    setText(add, 'Add one donor');
    if (panel && bulk && add.nextElementSibling !== bulk) add.after(bulk);
    const msgs = document.querySelector('.donor-head > .donor-message-tablist'); // computer: it sits in the bottom bar
    if (msgs && nav.parentElement === h && msgs.nextElementSibling !== nav)
      h.insertBefore(msgs, nav);
    if (!$('ui2DonorSearch')) {
      const s = document.createElement('button');
      s.type = 'button';
      s.id = 'ui2DonorSearch';
      s.className = 'ui2-donor-search';
      s.setAttribute('aria-label', 'Search donors');
      s.setAttribute('aria-expanded', 'false');
      s.textContent = '⌕';
      const shell = document.querySelector('.donor-shell'),
        input = $('donorSearch');
      const close = () => {
        shell.removeAttribute('data-ui2-search');
        s.setAttribute('aria-expanded', 'false');
      };
      const clear = () => {
        if (!input?.value) return;
        input.value = '';
        input.dispatchEvent(new Event('input', { bubbles: true }));
      };
      /* Keep focus in the field while the button is pressed, so the field's blur never reopens it. */
      s.addEventListener('mousedown', (e) => e.preventDefault());
      s.addEventListener('click', () => {
        const on = !shell.hasAttribute('data-ui2-search');
        if (on) {
          shell.setAttribute('data-ui2-search', '');
          s.setAttribute('aria-expanded', 'true');
          input?.focus();
        } else {
          clear();
          close();
        }
      });
      input?.addEventListener('blur', () => {
        if (!input.value.trim()) close();
      });
      input?.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        clear();
        close();
        input.blur();
      });
      (nav.parentElement === h ? h : bar)?.insertBefore(
        s,
        nav.parentElement === h ? msgs || nav : nav,
      );
    }
    /* Phone: search icon and "More" end the tabs row; the hide / deselect chips live inside "More". Computer: back in the header. */
    const search = $('ui2DonorSearch');
    if (phone && bar) {
      if (search.parentElement !== bar) bar.append(search);
      if (nav.parentElement !== bar) bar.append(nav);
      if (hide && panel && hide.parentElement !== panel) panel.append(hide);
    } else if (!phone) {
      if (hide && hide.parentElement !== h && !hide.closest('#ui2Options'))
        h.insertBefore(hide, msgs);
      if (search.parentElement !== h) h.insertBefore(search, msgs || null);
      if (nav.parentElement !== h) h.append(nav);
    }
  }
  function bottom() {
    const bar = document.querySelector('.donor-bottom'),
      dm = $('donorSendImportant'),
      toggle = $('donorToggle'),
      prog = $('donorProgress');
    if (!bar || !dm || !toggle || !prog) return;
    // The count beside the DM button is the count of the list it sends to: people in the open tab not DMed yet.
    const n = dm.dataset.n || '';
    if (dm.dataset.ui2Count !== n) dm.dataset.ui2Count = n;
    const running =
      prog.dataset.active === 'true' && !prog.hidden && toggle.textContent.trim() === 'Stop DMs';
    bar.toggleAttribute('data-ui2-running', running);
    const m = (prog.querySelector(':scope > span')?.textContent || '').match(/(\d+) of (\d+) sent/);
    const sent = running && m ? m[1] + ' of ' + m[2] + ' sent' : '';
    if (toggle.dataset.ui2Sent !== sent) toggle.dataset.ui2Sent = sent;
  }
  const run = () => {
    head();
    bottom();
  };
  run();
  ui2Observe(ui2Frame(run), {
    characterData: true,
    attributes: true,
    attributeFilter: ['data-active', 'hidden'],
  });
  addEventListener('resize', run);
})();

/* 10. Chat, Notes, Settings, Report, Keyboard shortcuts, WhatsApp and Group finder (PDF pages 26-32). */
(() => {
  const $ = (id) => document.getElementById(id);
  const setText = (n, t) => n && n.textContent !== t && (n.textContent = t);
  const mk = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  /* Notes (calm writer): only the text on the page. The top row is just ← and a full-screen icon. The tool bar
     (Normal / Title / Heading, B I U, list, checklist, colour) appears only while text is selected. */
  const NOTE_COLORS = [
    ['Default', '#ededed'],
    ['Red', '#f4a4ad'],
    ['Orange', '#fdba74'],
    ['Yellow', '#fde047'],
    ['Green', '#86efac'],
    ['Blue', '#93c5fd'],
    ['Purple', '#c4b5fd'],
  ];
  function notes() {
    const tools = $('notesTools'),
      ed = $('notesEditor'),
      page = $('foundationNotes');
    if (!tools || !ed || !page) return;
    const full = $('notesFullscreen');
    if (full && !full.getAttribute('aria-label')) full.setAttribute('aria-label', 'Full screen');
    if (tools.querySelector('#ui2NoteStyle')) return;
    const keep = (b) => b.addEventListener('mousedown', (e) => e.preventDefault());
    const changed = () => ed.dispatchEvent(new Event('input', { bubbles: true }));
    let saved = null;
    const remember = () => {
      const sel = getSelection();
      if (sel.rangeCount && ed.contains(sel.anchorNode)) saved = sel.getRangeAt(0).cloneRange();
    };
    const restore = () => {
      ed.focus({ preventScroll: true });
      if (!saved) return;
      const sel = getSelection();
      sel.removeAllRanges();
      sel.addRange(saved);
    };
    const style = mk('select', 'ui2-note-style');
    style.id = 'ui2NoteStyle';
    style.setAttribute('aria-label', 'Text style');
    for (const [v, t] of [
      ['p', 'Normal'],
      ['h1', 'Title'],
      ['h2', 'Heading'],
    ])
      style.append(new Option(t, v));
    style.addEventListener('change', () => {
      restore();
      document.execCommand('formatBlock', false, style.value);
      changed();
      remember();
    });
    const sep = () => mk('span', 'ui2-note-sep');
    const marks = [];
    for (const [cmd, html, label] of [
      ['bold', '<b>B</b>', 'Bold'],
      ['italic', '<i>I</i>', 'Italic'],
      ['underline', '<u>U</u>', 'Underline'],
    ]) {
      const b = mk('button', 'ui2-note-' + cmd, '');
      b.type = 'button';
      b.innerHTML = html;
      b.setAttribute('aria-label', label);
      b.title = label;
      keep(b);
      b.addEventListener('click', () => {
        restore();
        document.execCommand(cmd);
        changed();
        remember();
      });
      marks.push(b);
    }
    const lists = [...tools.querySelectorAll('button')].filter((b) => b.id !== 'notesRed');
    for (const b of lists) {
      if (b.id === 'notesChecklist') b.textContent = '☑';
      else {
        b.textContent = '•≡';
        b.setAttribute('aria-label', 'Bulleted list');
      }
    }
    /* Colour: one button, a row of seven colours opens above the bar */
    const swatches = mk('div', 'ui2-note-swatches');
    swatches.hidden = true;
    swatches.setAttribute('role', 'group');
    swatches.setAttribute('aria-label', 'Text colour');
    const color = mk('button', 'ui2-note-color', '');
    color.type = 'button';
    color.setAttribute('aria-label', 'Text colour');
    color.title = 'Colour';
    keep(color);
    color.addEventListener('click', () => {
      swatches.hidden = !swatches.hidden;
      color.setAttribute('aria-expanded', String(!swatches.hidden));
    });
    for (const [name, hex] of NOTE_COLORS) {
      const c = mk('button', 'ui2-note-swatch', '');
      c.type = 'button';
      c.style.setProperty('--c', hex);
      c.setAttribute('aria-label', name);
      c.title = name;
      keep(c);
      c.addEventListener('click', () => {
        restore();
        document.execCommand('foreColor', false, hex);
        changed();
        remember();
        swatches.hidden = true;
        color.setAttribute('aria-expanded', 'false');
      });
      swatches.append(c);
    }
    const red = $('notesRed');
    if (red) red.hidden = true;
    tools.replaceChildren(swatches, style, sep(), ...marks, sep(), ...lists, color);
    if (red) tools.append(red);
    /* Show the bar only while text is selected in the note */
    let hideTimer = 0;
    const show = (on) => {
      page.toggleAttribute('data-ui2-sel', on);
      if (!on) {
        swatches.hidden = true;
        color.setAttribute('aria-expanded', 'false');
      }
    };
    document.addEventListener('selectionchange', () => {
      // typing in a field of another page: asking for the selection would make the browser measure on every key
      const at = document.activeElement;
      if (
        at?.matches('input, textarea') &&
        !page.contains(at) &&
        !page.hasAttribute('data-ui2-sel')
      )
        return;
      const sel = getSelection();
      const on = sel.rangeCount > 0 && !sel.isCollapsed && ed.contains(sel.anchorNode);
      clearTimeout(hideTimer);
      if (on) {
        remember();
        const n = sel.anchorNode.nodeType === 3 ? sel.anchorNode.parentElement : sel.anchorNode;
        const blk = n.closest('h1,h2,h3,li,p,div');
        style.value = blk && /^H[12]$/.test(blk.tagName) ? blk.tagName.toLowerCase() : 'p';
        show(true);
      } else
        hideTimer = setTimeout(() => {
          if (!tools.contains(document.activeElement)) show(false);
        }, 300);
    });
  }

  /* Settings: Look / Sending safety / Tools / WhatsApp, Appearance as one choice, neutral Done at the bottom. */
  function settings() {
    const body = document.querySelector('#set .body');
    if (!body || !body.querySelector('.ui2-set-head')) return;
    const heads = [...body.querySelectorAll('.ui2-set-head')];
    const tools = heads.find((h) => h.textContent === 'Tools');
    const wa = heads.find((h) => h.textContent === 'WhatsApp');
    const posterRow = [...body.querySelectorAll(':scope > .row')].find((r) =>
      /^Poster/.test(r.textContent.trim()),
    );
    if (tools && posterRow && tools.nextElementSibling !== posterRow) tools.after(posterRow);
    const ai = body.querySelector(':scope > details.advanced');
    if (ai && wa && ai.nextElementSibling !== wa) wa.before(ai);
    for (const r of body.querySelectorAll(':scope > .row')) {
      const t = r.textContent.trim();
      const btn = r.querySelector('button, a');
      if (/^Poster/.test(t)) setText(btn, 'Change');
      if (/^University group finder/.test(t)) {
        setText(btn, 'Open');
        if (btn && btn.getAttribute('href') === '/group-finder')
          btn.setAttribute('href', '/new/group-finder');
      }
      if (/^Case plan/.test(t)) setText(btn, 'Open');
      if (/^Appearance/.test(t) && !r.querySelector('.ui2-look')) {
        const seg = [...r.querySelectorAll('button')];
        const sel = mk('select', 'ui2-look');
        sel.setAttribute('aria-label', 'Appearance');
        // the select draws its own arrow
        for (const b of seg) sel.append(new Option(b.textContent.trim(), b.textContent.trim()));
        const sync = () => {
          const on = seg.find(
            (b) => b.getAttribute('aria-pressed') === 'true' || b.classList.contains('on'),
          );
          if (on) sel.value = on.textContent.trim();
        };
        sel.addEventListener('change', () =>
          seg.find((b) => b.textContent.trim() === sel.value)?.click(),
        );
        seg[0]?.parentElement.after(sel);
        sync();
        for (const b of seg) new MutationObserver(sync).observe(b, { attributes: true });
      }
    }
    const done = $('setCloseBottom');
    if (done) {
      setText(done, 'Done');
      if (!done.classList.contains('ui2-done')) done.classList.add('ui2-done');
    }
  }

  /* Report: Right now first, then the three Auto rows: name, "6 groups · 0 sent", ON/OFF. Tap a name for its settings. */
  function report() {
    for (const card of document.querySelectorAll('.auto-card')) {
      const dl = card.querySelector('.auto-stats');
      if (!dl) continue;
      const dt = [...dl.querySelectorAll('dt')].map((x) => x.textContent.trim());
      const dd = [...dl.querySelectorAll('dd')].map((x) => x.textContent.trim());
      let sub = card.querySelector('.ui2-auto-sub');
      if (!sub) {
        sub = mk('small', 'ui2-auto-sub');
        card.querySelector('.auto-head h4')?.after(sub);
        const h = card.querySelector('.auto-head h4');
        const edit = card.querySelector('.auto-edit');
        if (h && edit) {
          h.tabIndex = 0;
          h.setAttribute('role', 'button');
          h.title = 'Edit settings';
          h.addEventListener('click', () => edit.click());
          h.addEventListener('keydown', (e) => e.key === 'Enter' && edit.click());
        }
      }
      /* Minimal text: "4/15 · next 10:00", "6/20 · check WhatsApp", nothing at all when there is nothing to say. */
      const num = (k) => Number(dd[dt.indexOf(k)]) || 0,
        sent = num('sent'),
        total = Number(card.dataset.progressTotal) || sent + num('left'),
        at = dd[dt.indexOf('next')],
        isGroup = card.dataset.control === 'group',
        run = card.dataset.state === 'ON' || card.dataset.state === 'STOPPING',
        bits = [];
      if (sent || total) bits.push(isGroup ? sent + ' sent' : sent + '/' + total + ' sent');
      if (run && at && at !== '—') bits.push('next ' + at);
      if (card.dataset.alert === '1') bits.push('check WhatsApp');
      setText(sub, bits.join(' · '));
    }
  }

  /* Keyboard shortcuts: the five used every day first, the rest folded. */
  function keys() {
    const dl = document.querySelector('#keyboardDialog dl');
    if (!dl || dl.dataset.ui2) return;
    const rows = [...dl.children];
    const by = (t) => rows.find((r) => r.querySelector('dt')?.textContent.trim() === t);
    const top = ['Edit message', 'New wording', 'Copy message', 'Show / hide message', 'Focus chat']
      .map(by)
      .filter(Boolean);
    const head = mk('p', 'ui2-keys-head', 'MOST USED');
    dl.before(head);
    for (const r of top) dl.append(r);
    const rest = rows.filter((r) => !top.includes(r));
    const more = mk('details', 'ui2-keys-more');
    more.innerHTML = '<summary>All shortcuts (group / DM, send, scroll, close)</summary>';
    const dl2 = mk('dl');
    for (const r of rest) dl2.append(r);
    more.append(dl2);
    dl.after(more);
    for (const r of top) {
      const kbd = r.querySelector('dd kbd');
      if (kbd && r.querySelector('dt').textContent.trim() === 'Focus chat') {
        r.querySelector('dd').replaceChildren(kbd);
      }
    }
    dl.dataset.ui2 = '1';
  }

  /* WhatsApp: one short green line when connected; the full steps only when something is wrong. */
  function whatsapp() {
    const d = $('whatsappDialog'),
      h = $('waHeading');
    if (!d || !h) return;
    setText(d.querySelector('h2'), 'WhatsApp');
    const ok = /is connected/i.test(h.textContent);
    d.toggleAttribute('data-ui2-ok', ok);
    let line = d.querySelector('.ui2-wa-line');
    if (!line) {
      line = mk('p', 'ui2-wa-line');
      d.querySelector('.connect-state')?.after(line);
    }
    const detail = ($('waDetail')?.textContent || '')
      .replace(/^Ready to send from/i, 'ready from')
      .replace(/\.$/, '');
    setText(line, '✓ Connected · ' + (detail || 'ready'));
  }

  /* Chat: the old bottom Back goes (the top Back stays), chips sit above the box. */
  function chat() {
    const ret = document.querySelector('#hist .chat-return');
    if (ret && !ret.classList.contains('ui2-chat-return')) ret.classList.add('ui2-chat-return');
  }

  /* Group finder: Back returns to /new, and the main actions sit in a bottom bar. */
  function finder() {
    if (!document.body.classList.contains('ui2-gf')) return;
    const back = document.querySelector('header.top a.back');
    if (back && back.getAttribute('href') === '/') back.setAttribute('href', '/new');
    if ($('ui2GfBar')) return;
    const imp = $('importOpen'),
      find = $('findGroups');
    if (!imp || !find || !back) return;
    const bar = mk('nav', 'ui2-gf-bar');
    bar.id = 'ui2GfBar';
    bar.setAttribute('aria-label', 'Group finder actions');
    const b = mk('a', 'ui2-gf-back', '←');
    b.href = '/new';
    b.setAttribute('aria-label', 'Back');
    bar.append(b, imp, find);
    document.body.append(bar);
    const empty = $('empty');
    if (empty && !empty.querySelector('.ui2-gf-tip')) {
      const tip = mk('p', 'ui2-gf-tip', 'Tap Find groups below to start.');
      empty.append(tip);
    }
  }

  const run = () => {
    notes();
    settings();
    report();
    keys();
    whatsapp();
    chat();
    finder();
  };
  run();
  ui2Observe(ui2Frame(run), {
    characterData: true,
  });
})();

/* Back/Forward and dialog closing are owned by the shared Nav controller. */

/* 15. Phone: tapping anywhere on the Auto row switches Auto (the switch itself still works as before). */
document.addEventListener('click', (e) => {
  const live = e.target.closest?.('#live');
  if (!live || e.target.closest('#auto') || ui2Wide.matches) return;
  document.getElementById('auto')?.click();
});

/* 16. Group message: Regenerate and Next sit right under the message, like on the DM messages screen.
   Main screen: Next = the app's next saved wording (New), Regenerate = opens the reader and makes 5 new versions.
   Reader: Next version / Generate 5 Versions. Every button presses the real existing control. */
(() => {
  const $ = (id) => document.getElementById(id);
  const mk = (cls, label, svg, fn, id) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    if (id) b.id = id;
    b.innerHTML = svg + '<span></span>';
    b.lastChild.textContent = label;
    b.addEventListener('click', fn);
    return b;
  };
  const REGEN =
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20 4v5h-5"/></svg>';
  const NEXT =
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
  function row(id, regen, next, mini) {
    const r = document.createElement('div');
    r.className = 'ui2-gnav' + (mini ? ' ui2-gmini' : '');
    r.id = id;
    const a = mk('ui2-gbtn', 'Regenerate', REGEN, regen),
      b = mk('ui2-gbtn ui2-gnext', 'Next', NEXT, next);
    if (mini)
      for (const x of [a, b]) {
        x.setAttribute(
          'aria-label',
          x.textContent,
        ); /* the word stays for screen readers and tests */
        x.title = x.textContent;
      }
    r.append(a, b);
    return r;
  }
  /* Main screen: two small buttons sit inside the message, bottom right (thumb side): Rewrite opens the message page
     with every tool (Copy, Edit, Save base, ⋯, English, Urdu + English, Trigger, Style fix, Generate), and ‹ 2/6 ›
     steps through the saved versions (#ui2VerNav, added by the versions block below). */
  function main() {
    const chat = $('chat'),
      card = $('card');
    if (!chat || !card || $('ui2GnavMain')) return;
    card.classList.add('ui2-has-mini');
    const r = document.createElement('div');
    r.className = 'ui2-gnav ui2-gmini ui2-inmsg';
    r.id = 'ui2GnavMain';
    const PEN =
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>';
    const rw = mk('ui2-gbtn ui2-rewrite', 'Rewrite', PEN, () => {
      if (typeof Nav !== 'undefined') Nav.go('preview');
    });
    rw.title = 'Rewrite: English, Urdu + English, Trigger, Style fix, Generate, Copy, Edit';
    /* Pictures (money-proof.js): posters that take turns and money proof, one tap from the main screen */
    const PIC =
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/></svg>';
    const pics = mk('ui2-gbtn ui2-pics', 'Pictures', PIC, () => window.GLMoneyProof?.open());
    pics.id = 'ui2PicturesMain';
    pics.title = 'Pictures: posters that take turns, money proof';
    pics.setAttribute('aria-label', 'Pictures: posters and money proof');
    r.append(pics, rw);
    const ver = $('ui2VerNav');
    if (ver) r.append(ver);
    $('groupPreview')?.after(r);
  }
  function reader() {
    const bar = document.querySelector('#messageFocus .ui2-reader-dock');
    if (!bar || $('ui2GnavReader')) return;
    bar.before(
      row(
        'ui2GnavReader',
        () => $('focusRetry')?.click(),
        () => $('focusNext')?.click(),
      ),
    );
  }
  /* Reader (the page a message opens): "Also send:" PDF / Video under the message.
     Group message: attach the PDF and the video here (Add / Change) and tick which ones go; they follow the poster and
     caption of every group post, Auto too (every 45 minutes). They are the case's files, stored once.
     DM message: the same two ticks only; they take those same files and follow each donor's DM (poster + caption). */
  function readerExtras() {
    const nav = $('ui2GnavReader');
    if (!nav || $('ui2ReaderExtras')) return;
    const mk = (tag, cls, text) => {
      const n = document.createElement(tag);
      if (cls) n.className = cls;
      if (text != null) n.textContent = text;
      return n;
    };
    const box = mk('div', 'ui2-rx');
    box.id = 'ui2ReaderExtras';
    box.setAttribute('role', 'group');
    const rxLabel = mk('span', 'ui2-rx-label', 'Sends in this order');
    const items = {};
    let order = ['poster', 'video', 'pdf']; // 1st, 2nd, 3rd after the case message (kept on the server)
    const ORD = ['1st', '2nd', '3rd'];
    let uploading = false;
    const msg = mk('p', 'ui2-rx-msg', '');
    msg.setAttribute('role', 'status');
    for (const [kind, name, accept] of [
      ['pdf', 'PDF', 'application/pdf'],
      ['video', 'Video', 'video/mp4'],
      ['poster', 'Poster', 'image/jpeg,image/png,image/webp'], // the AFTER poster: its own picture
    ]) {
      const item = mk('div', 'ui2-rx-item');
      item.dataset.kind = kind;
      const lab = mk('label', 'ui2-rx-chip');
      const cb = mk('input');
      cb.type = 'checkbox';
      cb.id = 'ui2Rx-' + kind;
      cb.addEventListener('change', () => change(kind, cb.checked));
      const meta = mk('small', 'ui2-rx-meta', '');
      const th = mk('span', 'ui2-rx-th');
      lab.append(cb, mk('span', 'ui2-rx-name', name), meta);
      const file = mk('input');
      file.type = 'file';
      file.accept = accept;
      file.hidden = true;
      file.id = 'ui2RxFile-' + kind;
      const add = mk('label', 'ui2-rx-add');
      add.htmlFor = file.id;
      const addWord = mk('span', '', 'Add');
      add.append(addWord);
      add.title = 'Attach the ' + name + ' (the case file for every group post and every DM)';
      file.addEventListener('change', async () => {
        const f = file.files[0];
        file.value = '';
        if (!f || uploading) return;
        if (f.size > 15_000_000)
          return void (msg.textContent = 'Choose a ' + name + ' under 15 MB.');
        uploading = true;
        msg.textContent = '';
        const it = items[kind];
        it.item.dataset.up = '1';
        it.item.setAttribute('aria-busy', 'true');
        for (const x of Object.values(items)) x.cb.disabled = true;
        // Live percentage: the bar fills behind the word as the bytes go up; "Saving" while the server checks the file.
        const show = (sent, total, phase) => {
          const pct = total ? Math.min(99, Math.floor((sent / total) * 100)) : 0;
          it.item.style.setProperty('--p', (phase === 'saving' ? 100 : pct) + '%');
          it.add.textContent = phase === 'saving' ? 'Saving' : pct + '%';
        };
        try {
          const d = await uploadFile(
            '/group-extras-file',
            f,
            { 'X-Extra-Kind': kind, 'X-File-Name': encodeURIComponent(f.name) },
            show,
          );
          take(d);
          dispatchEvent(new CustomEvent('group-extras-changed'));
        } catch (e) {
          msg.textContent = e.message;
          load();
        } finally {
          uploading = false;
          it.item.removeAttribute('data-up');
          it.item.removeAttribute('aria-busy');
          it.item.style.removeProperty('--p');
          paint();
        }
      });
      const rank = mk('span', 'ui2-rx-rank', '');
      /* ≡: hold and drag to change the order (Apple's reorder control); keyboard: the arrow keys */
      const grip = mk('button', 'ui2-rx-grip gl-grip');
      grip.type = 'button';
      grip.id = 'ui2RxGrip-' + kind;
      grip.title = 'Drag to change the order';
      grip.innerHTML =
        '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 8h16M4 12h16M4 16h16"/></svg>';
      item.append(rank, th, lab, add, grip, file);
      box.append(item);
      items[kind] = { item, cb, add: addWord, file: add, lab, meta, th, rank, grip };
    }
    /* Which file carries the message text (same setting as in Poster): only shown once a video is attached */
    const textRow = mk('div', 'ui2-rx-text');
    textRow.id = 'ui2RxText';
    textRow.setAttribute('role', 'group');
    textRow.setAttribute('aria-label', 'Text goes on');
    textRow.append(mk('span', 'ui2-rx-text-label', 'Text goes on:'));
    /* Group and DM each keep their own choice (the group message view sets the groups, the DM view the DMs) */
    let setupAll = {};
    let posterKind = 'image';
    const profile = () => (isDm() ? 'dm' : 'group');
    const mine = () => setupAll[profile()] || { text_on: 'video', poster: true };
    async function saveSetup(field, value) {
      msg.textContent = '';
      try {
        // the text choice is one for groups and DMs together; the PDF / video / poster ticks stay per place
        const r = await post(
            '/group-extras',
            field === 'text_on'
              ? { action: 'text_on', value }
              : { action: 'setup', profile: profile(), field, value },
          ),
          d = await r.json().catch(() => ({}));
        if (!r.ok) throw Error(d.error || 'Could not save that.');
        take(d);
        dispatchEvent(new CustomEvent('group-extras-changed'));
      } catch (e) {
        msg.textContent = e.message;
        load();
      }
    }
    for (const [v, label] of [
      ['video', 'Video'],
      ['poster', 'Poster'],
    ]) {
      const b = mk('button', 'ui2-rx-text-b', label);
      b.type = 'button';
      b.dataset.v = v;
      b.id = 'ui2RxText-' + v;
      b.addEventListener('click', () => saveSetup('text_on', v));
      textRow.append(b);
    }
    /* "Order: 1. Video + text  2. Poster  3. PDF": what WhatsApp will get, in order, updated on every tick or tap.
       It follows the server (group_extras.lead / to_send / after_items, DonorDelivery._after_kinds): when the text
       goes on the video the case poster is not sent; the ticked Poster is the after poster. */
    const orderLine = mk('p', 'ui2-rx-order', '');
    orderLine.id = 'ui2RxOrder';
    orderLine.setAttribute('aria-live', 'polite');
    /* Top of the list: the case message itself (its poster or video is changed here), then which file carries
       its text. Then 1st / 2nd / 3rd: the files in the order they are sent. */
    const caseRow = mk('div', 'ui2-rx-case');
    caseRow.id = 'ui2RxCase';
    const caseWord = mk('span', 'ui2-rx-casew', 'Case message');
    const caseNote = mk('small', 'ui2-rx-casen', '');
    const caseTop = $('focusPoster');
    if (caseTop) {
      caseTop.textContent = 'Change';
      caseTop.title = 'Change the case poster or video';
      caseTop.setAttribute('aria-label', 'Change the case poster or video');
    }
    caseRow.append(caseWord, caseNote);
    if (caseTop) caseRow.append(caseTop);
    box.prepend(rxLabel, caseRow, textRow, orderLine);
    box.append(msg);
    /* The attached files live inside More (a row each: preview, name, tick, Add / Change), so the reader grows by
       nothing. A small preview chip for each ATTACHED and ticked file shows under the message. */
    const panel = document.querySelector('#messageFocus .focus-rail-more > div');
    if (panel) panel.prepend(box);
    else nav.after(box);
    const chips = mk('div', 'ui2-att');
    chips.id = 'ui2AttChips';
    chips.setAttribute('aria-label', 'Attached files');
    document.querySelector('#messageFocus .ui2-reader-dock')?.before(chips);
    const thumbs = {}; // the blob URL of the saved poster / video, fetched once per saved file (the promise is cached)
    const preview = (kind, name) => {
      if (kind === 'pdf') return Promise.resolve('');
      const t = thumbs[kind];
      if (t && t.name === name) return t.promise;
      t?.promise.then((u) => u && URL.revokeObjectURL(u));
      const promise = fetch('/group-extras-media/' + kind, { cache: 'no-store' })
        .then((r) => (r.ok ? r.blob() : null))
        .then((b) => (b ? URL.createObjectURL(b) : ''))
        .catch(() => '');
      thumbs[kind] = { name, promise };
      return promise;
    };
    const picture = (kind, url) => {
      if (kind === 'pdf' || !url)
        return mk(
          'span',
          'ui2-att-th ui2-att-' + kind,
          kind === 'pdf' ? 'PDF' : kind === 'video' ? '▶' : '',
        );
      const el = mk(kind === 'video' ? 'video' : 'img', 'ui2-att-th');
      if (kind === 'video') {
        el.muted = true;
        el.preload = 'metadata';
        el.playsInline = true;
        el.src = url + '#t=0.1';
      } else {
        el.src = url;
        el.alt = '';
      }
      return el;
    };
    $('messageFocus')?.classList.add('ui2-has-rx');
    const have = { pdf: false, video: false, poster: false },
      names = { pdf: '', video: '', poster: '' },
      sizes = { pdf: 0, video: 0, poster: 0 },
      groupOn = { pdf: false, video: false, poster: false };
    let dmOn = { pdf: false, video: false };
    try {
      dmOn = {
        pdf: localStorage.getItem('givelife-dm-pdf') === '1',
        video: localStorage.getItem('givelife-dm-video') === '1',
      };
    } catch (e) {}
    const isDm = () => $('messageFocus')?.dataset.kind === 'dm';
    const paint = () => {
      const dm = isDm();
      box.dataset.dm = dm ? '1' : '0';
      box.title = dm
        ? 'Also sent after each donor DM (poster and caption first). They use the PDF and video added on the group message.'
        : 'Also sent after the poster and caption in every group post, Auto too';
      box.setAttribute('aria-label', box.title);
      for (const k of ['pdf', 'video', 'poster']) {
        const it = items[k];
        // a group message can tick only what is attached; a DM tick is checked when ticked (a missing file is refused)
        it.cb.disabled = uploading || (!dm && !have[k]);
        it.item.dataset.off = have[k] ? '0' : '1';
        // the DM poster tick is kept on the server (pdf / video DM ticks are kept by the Donors page)
        const dmTick = k === 'poster' ? !!(setupAll.dm && setupAll.dm.poster) : dmOn[k];
        it.cb.checked = !!(have[k] && (dm ? dmTick : groupOn[k]));
        if (!it.item.dataset.up) it.add.textContent = have[k] ? 'Change' : 'Add';
        it.item.title = have[k] ? names[k] : '';
        it.meta.textContent = have[k]
          ? (names[k] || '') +
            (sizes[k]
              ? ' · ' + (sizes[k] >= 1024 ? (sizes[k] / 1024).toFixed(1) + ' MB' : sizes[k] + ' KB')
              : '')
          : 'Not attached';
        const stamp = have[k] ? names[k] || k : '';
        if (it.th.dataset.k !== stamp) {
          it.th.dataset.k = stamp;
          it.th.replaceChildren(
            have[k] ? picture(k, '') : mk('span', 'ui2-att-th ui2-att-none', '+'),
          );
          if (have[k])
            preview(k, names[k]).then((url) => {
              if (url && it.th.dataset.k === stamp) it.th.replaceChildren(picture(k, url));
            });
        }
        it.file.hidden = dm; // DMs only tick: the files are attached on the group message
      }
      const shown = ['pdf', 'video', 'poster'].filter((k) => have[k] && items[k].cb.checked);
      const fb = document.querySelector('#ui2Swipe .ui2-files-btn');
      if (fb) {
        // the words go away on a narrow phone (the 📎 stays) so Save base fits the same thin row
        const words = shown.length
          ? ' ' + shown.length + (shown.length === 1 ? ' file' : ' files')
          : ' Add files';
        if (fb.dataset.words !== words) {
          fb.dataset.words = words;
          fb.replaceChildren(
            '📎',
            Object.assign(document.createElement('span'), {
              className: 'ui2-files-w',
              textContent: words,
            }),
          );
        }
      }
      const sig = shown.map((k) => k + ':' + names[k]).join('|');
      if (chips.dataset.sig !== sig) {
        chips.dataset.sig = sig;
        chips.hidden = !shown.length;
        chips.replaceChildren();
        for (const k of shown) {
          const c = mk('div', 'ui2-att-chip');
          const slot = mk('span', 'ui2-att-slot');
          slot.append(picture(k, ''));
          preview(k, names[k]).then((url) => url && slot.replaceChildren(picture(k, url)));
          const x = mk('button', 'ui2-att-x', '✕');
          x.type = 'button';
          x.setAttribute('aria-label', 'Stop sending ' + (k === 'pdf' ? 'the PDF' : 'the ' + k));
          x.onclick = () => change(k, false);
          c.append(slot, mk('span', 'ui2-att-name', names[k] || k), x);
          chips.append(c);
        }
      }
      textRow.hidden = !have.video;
      $('messageFocus')?.classList.toggle('ui2-has-rx-text', have.video);
      const m = mine();
      for (const b of textRow.querySelectorAll('button'))
        b.setAttribute('aria-pressed', String(b.dataset.v === m.text_on));
      textRow.title = dm ? 'For DMs' : 'For group posts';
      const led = m.text_on === 'video' && have.video && (dm || groupOn.video);
      const noPicture = !led && posterKind !== 'image'; // the Poster is a picture only: without one nothing goes out
      orderLine.dataset.warn = noPicture ? '1' : '0';
      orderLine.textContent = noPicture
        ? 'Nothing will be sent: there is no Poster picture. Upload a picture in Poster.'
        : '';
      caseNote.textContent = led ? 'Video + text' : 'Poster + text';
      // the files in the owner's order; a video that carries the text goes with the case, not after it
      const now = [...box.querySelectorAll('.ui2-rx-item')].map((e) => e.dataset.kind).join();
      if (now !== order.join()) for (const k of order) box.insertBefore(items[k].item, msg);
      order.forEach((k, i) => {
        const it = items[k];
        it.rank.textContent = ORD[i];
        it.grip.disabled = uploading;
        it.grip.setAttribute(
          'aria-label',
          'Move the ' + (k === 'pdf' ? 'PDF' : k) + ' (drag, or the arrow keys)',
        );
        it.item.dataset.led = k === 'video' && led && it.cb.checked ? '1' : '0';
      });
    };
    const take = (v) => {
      for (const k of ['pdf', 'video', 'poster']) {
        have[k] = !!(v[k] && v[k].has);
        names[k] = have[k] ? String(v[k].name || '') : '';
        sizes[k] = have[k] ? Number(v[k].kb) || 0 : 0;
        groupOn[k] = !!(have[k] && v[k].on);
      }
      setupAll = v.setup || {};
      posterKind = v.poster_kind || 'image';
      if (Array.isArray(v.order) && v.order.length === 3) order = v.order.slice();
      paint();
    };
    const load = async () => {
      try {
        const r = await fetch('/group-extras');
        if (r.ok) take(await r.json());
      } catch (e) {}
    };
    /* a drag (or an arrow key) on ≡: the new order shows at once, then the server's answer */
    async function saveOrder(next) {
      msg.textContent = '';
      order = next;
      paint();
      try {
        const r = await post('/group-extras', { action: 'order', order: next }),
          d = await r.json().catch(() => ({}));
        if (!r.ok) throw Error(d.error || 'Could not move that.');
        take(d);
        dispatchEvent(new CustomEvent('group-extras-changed'));
      } catch (e) {
        msg.textContent = e.message;
        load();
      }
    }
    window.GLDrag?.(
      box,
      () => [...box.querySelectorAll('.ui2-rx-item')],
      (rows) => saveOrder(rows.map((r) => r.dataset.kind)),
    );
    async function change(kind, on) {
      msg.textContent = '';
      if (isDm()) {
        if (on && !have[kind]) {
          items[kind].cb.checked = false;
          msg.textContent =
            'No ' +
            (kind === 'pdf' ? 'PDF' : kind === 'poster' ? 'poster' : 'video') +
            ' yet. Attach it on the group message first.';
          return;
        }
        if (kind === 'poster') return void saveSetup('poster', on); // DMs' own poster tick
        // donors.js remembers the tick and applies it to a running Auto-DM
        dispatchEvent(new CustomEvent('dm-extra-request', { detail: { kind, on } }));
        return;
      }
      try {
        const r = await post('/group-extras', { action: 'toggle', kind, on }),
          d = await r.json().catch(() => ({}));
        if (!r.ok) throw Error(d.error || 'Could not save that.');
        take(d);
        dispatchEvent(new CustomEvent('group-extras-changed'));
      } catch (e) {
        msg.textContent = e.message;
        load();
      }
    }
    addEventListener('dm-extras-changed', (e) => {
      dmOn = { pdf: !!e.detail.pdf, video: !!e.detail.video };
      paint();
    });
    addEventListener('group-extras-changed', load);
    addEventListener('reader-kind', paint);
    addEventListener('focus', load);
    load();
  }
  const run = () => {
    main();
    reader();
    readerExtras();
  };
  run();
  ui2Observe(ui2Frame(run));
})();

/* 17. Phone: a Msgs button in the donors bottom bar on every tab (it presses the real Msgs control). */
(() => {
  const ICON =
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.7A8 8 0 1 1 21 12z"/><path d="M9 11h6M9 14h4"/></svg>';
  function proxy() {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ui2-msgs-bottom';
    b.setAttribute('aria-label', 'DM messages');
    b.innerHTML = ICON + '<span>Msgs</span>';
    b.addEventListener('click', () => document.getElementById('donorMessagesTab')?.click());
    return b;
  }
  function run() {
    for (const bar of document.querySelectorAll('#donorsPage .donor-bottom, #donorsPage .vol-foot'))
      if (!bar.querySelector(':scope > .ui2-msgs-bottom')) bar.append(proxy());
  }
  run();
  ui2Observe(ui2Frame(run));
})();

/* The shared header's Add action follows the selected directory tab. */
document.addEventListener(
  'click',
  (event) => {
    if (
      !window.GIKI_LINE || // the donors page Volunteers tab is a normal list now (2026-12-20): ⋯ opens its menu
      !event.target.closest?.('#donorNavMore > summary') ||
      document.getElementById('donorsPage')?.dataset.panel !== 'volunteers'
    )
      return;
    event.preventDefault();
    event.stopImmediatePropagation();
    document.querySelector('.vol-add-panel > summary')?.click();
  },
  true,
);

/* Desktop DM bank: navigation in the dock, quiet editing/copy icons around the message.
   The original controls keep their handlers; phone/tablet DOM and layout stay as before. */
(() => {
  const COPY =
    '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h4"/></svg>';
  const PENCIL =
    '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 4 5 5M4 20l5-1L21 7a2 2 0 0 0-5-5L4 14z"/></svg>';
  const SAVE =
    '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg>';
  function make(cls, label, content, selector) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = cls;
    button.setAttribute('aria-label', label);
    button.title = label;
    button.innerHTML = content;
    button.onclick = () => document.querySelector(selector)?.click();
    return button;
  }
  function arrange() {
    const root = document.getElementById('donorMessages');
    if (!root) return;
    if (!ui2Wide.matches) {
      root.querySelectorAll('.ui2-desktop-msg-control').forEach((e) => e.remove());
      root.querySelector('.bank-detail')?.classList.remove('ui2-desktop-editing');
      return;
    }
    const card = root.querySelector('.bank-detail'),
      preview = card?.querySelector('.bank-preview');
    const actions = root.querySelector('.bank-actions'),
      original = root.querySelector('[data-bank-save-id]');
    if (!card || !preview || !actions || !original) return;
    if (!actions.querySelector('.ui2-desktop-regenerate')) {
      actions.append(
        make(
          'ui2-desktop-msg-control ui2-desktop-regenerate',
          'Regenerate',
          '↻ Regenerate',
          '#donorMessages .bank-gen-icon',
        ),
        make(
          'ui2-desktop-msg-control ui2-desktop-next',
          'Next message',
          'Next ›',
          '#donorMessages [data-bank-nav="next"]',
        ),
      );
    }
    actions.querySelector('.ui2-desktop-regenerate').disabled =
      !!root.querySelector('.bank-regenerate')?.disabled;
    actions.querySelector('.ui2-desktop-next').disabled =
      !!root.querySelector('[data-bank-nav="next"]')?.disabled;
    let edit = card.querySelector('.ui2-desktop-edit');
    if (!edit)
      edit = make(
        'ui2-desktop-msg-control ui2-desktop-edit',
        'Edit message',
        PENCIL,
        '#donorMessages [data-bank-save-id]',
      );
    const editing = !card.querySelector('textarea').hidden;
    card.classList.toggle('ui2-desktop-editing', editing);
    const host = editing ? card : preview;
    if (edit.parentElement !== host) host.append(edit);
    const label = editing ? 'Save message' : 'Edit message';
    if (edit.getAttribute('aria-label') !== label) {
      edit.setAttribute('aria-label', label);
      edit.title = label;
      edit.innerHTML = editing ? SAVE : PENCIL;
    }
    edit.disabled = original.disabled;
    let copy = card.querySelector('.ui2-desktop-copy');
    if (!copy) {
      copy = make(
        'ui2-desktop-msg-control ui2-desktop-copy',
        'Copy message',
        COPY,
        '#donorMessages .bank-copy',
      );
      card.append(copy);
    }
    copy.hidden = editing;
  }
  const run = ui2Frame(arrange);
  ui2Observe(run, {});
  ui2Wide.addEventListener('change', run);
  arrange();
})();

/* Message home, every width: the whole message shows without scrolling. Mini read: 12.5px on a phone or tablet and
   14px on a computer; a long message on a short screen steps down (never under 11px). Only if it still cannot fit
   (very small old phones) does the text scroll inside its card, and the buttons under it stay put. */
(() => {
  const wide = matchMedia('(min-width: 900px)'),
    phone = matchMedia('(max-width: 599.98px)');
  let busy = false;
  const fit = () => {
    const app = document.querySelector('.app.ui2-message-home'),
      card = document.getElementById('card'),
      chat = document.getElementById('chat'),
      msg = document.getElementById('groupPreview');
    if (busy || !app || !card || !chat || !msg) return;
    if (msg.isContentEditable) return; // never re-size text that is being edited
    /* the message is still coming: a calm card (responsive.css) until the text is there */
    msg.classList.toggle('ui2-wait', !msg.textContent.trim());
    busy = true;
    try {
      const send = document.querySelector('.ui2-message-home .group-send');
      const room = wide.matches
        ? () => {
            const td = document.getElementById('ui2Today'),
              sf = document.getElementById('ui2SendFiles'),
              under =
                td && !td.classList.contains('is-side') && td.getClientRects().length
                  ? td.getBoundingClientRect().bottom
                  : 0,
              files = sf?.getClientRects().length ? sf.getBoundingClientRect().bottom : 0;
            return (
              window.innerHeight -
              Math.max(
                card.getBoundingClientRect().bottom,
                send?.getBoundingClientRect().bottom || 0,
                under,
                files,
              ) -
              16
            );
          }
        : () => chat.clientHeight - chat.scrollHeight + 2; // 2px for rounding
      app.classList.remove('ui2-msg-scroll');
      /* mini read: one look, the eyes do not travel down (owner, 2026-12-16: smaller on a computer too). Phone, picture A
         (owner, 2026-12-22): 15px when the message has room, a longer one steps down */
      let size = phone.matches ? 15 : !wide.matches ? 12.5 : window.innerWidth >= 1600 ? 17 : 14;
      app.style.setProperty('--home-msg-size', size + 'px');
      while (room() < 0 && size > 11) {
        size -= 0.5;
        app.style.setProperty('--home-msg-size', size + 'px');
      }
      app.classList.toggle('ui2-msg-scroll', room() < 0);
    } finally {
      busy = false;
    }
  };
  let queued = 0;
  const later = () => {
    cancelAnimationFrame(queued);
    queued = requestAnimationFrame(fit);
  };
  addEventListener('resize', later);
  wide.addEventListener('change', later);
  const watch = () => {
    const msg = document.getElementById('groupPreview'),
      chat = document.getElementById('chat');
    if (!msg || !chat) return setTimeout(watch, 500);
    new MutationObserver(later).observe(msg, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    if (typeof ResizeObserver === 'function') new ResizeObserver(later).observe(chat); // the box changed size: fit again
    later();
    /* the page is still settling while it opens (fonts, the send buttons moving in): measure again when it is calm */
    document.fonts?.ready?.then(later);
    for (const ms of [600, 1500, 3000]) setTimeout(later, ms);
  };
  watch();
})();

/* Desktop Message home: ‹ › under the message, centred, icons only: previous / next saved version in the message box
   (base → 1 → 2 … → base). Send then sends the version on screen first (same as the reader). Edit always edits the
   base message. */
(() => {
  const $ = (id) => document.getElementById(id);
  let list = [],
    index = 0,
    nav = null,
    sent = { source: false, items: [] },
    row = null;
  const take = (d) => {
    list = [d.source, ...(d.items || [])].filter((t) => typeof t === 'string' && t.trim());
    sent = d.sent && typeof d.sent === 'object' ? d.sent : { source: false, items: [] };
  };
  /* the language of a version, for the small tag under its number (Roman Urdu words = Urdu + English) */
  const lang = (t) => {
    const hits = (
      String(t)
        .toLowerCase()
        .match(
          /\b(hai|hain|ki|ka|ke|ko|aur|se|nahi|bachi|bacha|madad|zindagi|sirf|apni|apna|abhi|kar|karein|dua)\b/g,
        ) || []
    ).length;
    return hits >= 4 ? 'Urdu+Eng' : 'English';
  };
  /* Computer: the versions as one row above the message (Base · 1 · 2 …), one click to any; a green dot = already
     sent to the GiveLife group, so the same words do not go twice */
  const drawRow = () => {
    if (!row) return;
    row.hidden = list.length < 2;
    const chips = list.map((t, i) => {
      const was = i ? sent.items?.[i - 1] : sent.source;
      return (
        '<button type="button" class="ui2-vr-chip' +
        (i === index ? ' is-on' : '') +
        (was ? ' is-sent' : '') +
        '" data-i="' +
        i +
        '" aria-pressed="' +
        (i === index) +
        '" title="' +
        (i ? 'Version ' + i : 'Base message') +
        (was ? ' · already sent to GiveLife' : '') +
        '"><b>' +
        (i ? i : 'Base') +
        '</b><small>' +
        lang(t) +
        '</small></button>'
      );
    });
    row.innerHTML =
      '<div class="ui2-vr-seg" role="group" aria-label="Versions">' +
      chips.join('') +
      '</div><span class="ui2-vr-keys">← → keys</span>';
  };
  const svg = (d) =>
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
    d +
    '"/></svg>';
  const showing = () => index > 0 && list[index];
  const label = () => {
    if (!nav) return;
    const n = Math.max(0, list.length - 1),
      where =
        index > 0
          ? 'Version ' + index + ' of ' + n
          : n
            ? 'Base message (' + n + ' versions)'
            : 'Base message';
    nav.dataset.i = String(index);
    nav.title = where;
    const count = nav.querySelector('.ui2-ver-count');
    if (count && matchMedia('(min-width: 900px)').matches) {
      const was = index ? sent.items?.[index - 1] : sent.source;
      const html = list.length
        ? '<b>' +
          (index + 1) +
          ' of ' +
          list.length +
          '</b><small' +
          (was ? ' class="was">Already sent' : '>Not sent yet') +
          '</small>'
        : '';
      if (count.innerHTML !== html) count.innerHTML = html;
    } else if (count) count.textContent = list.length > 1 ? index + 1 + '/' + list.length : '';
    for (const [b, word] of [
      [nav.firstChild, 'Previous version'],
      [nav.lastChild, 'Next version'],
    ]) {
      b.setAttribute('aria-label', word + ' · now: ' + where);
      b.title = word;
    }
    window.focusShownVersion = showing() || '';
    drawRow();
  };
  const draw = (text) => {
    $('groupPreview').innerHTML = window
      .waFormat(text)
      .split('\n')
      .map(
        (l) =>
          '<div class="wa-line' +
          (l ? (/^[ \t]*[—–─_-]{3,}[ \t]*$/.test(l) ? ' rule' : '') : ' blank') +
          '">' +
          (l || '<br>') +
          '</div>',
      )
      .join('');
  };
  const reset = () => {
    index = 0;
    label();
  };
  let stepping = false;
  async function step(dir, b) {
    const msg = $('groupPreview');
    if (stepping || !msg || msg.isContentEditable) return; // never replace text that is being edited
    stepping = true;
    try {
      await go(dir, b);
    } finally {
      stepping = false;
    }
  }
  async function go(dir, b) {
    if (index === 0) {
      try {
        take(await (await fetch('/focus-bank?kind=group')).json());
      } catch (e) {
        list = [];
      }
    }
    if (list.length < 2) {
      b.title = 'No versions yet';
      b.dataset.empty = '1';
      setTimeout(() => (delete b.dataset.empty, label()), 1600);
      return;
    }
    index = (index + dir + list.length) % list.length;
    if (index === 0) window.paint?.('group');
    else draw(list[index]);
    label();
    dispatchEvent(new Event('resize')); // the message box fits the new text
  }
  function add() {
    const tools = document.querySelector('#card .tools');
    if (!tools || $('homeNext') || typeof window.paint !== 'function') return !!$('homeNext');
    nav = document.createElement('div');
    nav.id = 'ui2VerNav';
    nav.className = 'ui2-ver-nav';
    nav.setAttribute('role', 'group');
    nav.setAttribute('aria-label', 'Versions');
    for (const [id, d, dir] of [
      ['homePrev', 'm15 6-6 6 6 6', -1],
      ['homeNext', 'm9 6 6 6-6 6', 1],
    ]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.id = id;
      b.className = 'ui2-ver-btn';
      b.innerHTML = svg(d);
      b.addEventListener('click', () => step(dir, b));
      nav.append(b);
      if (dir < 0)
        nav.append(Object.assign(document.createElement('span'), { className: 'ui2-ver-count' }));
    }
    /* ‹ 2/6 › lives inside the message (main screen, every width), next to Rewrite */
    const home = $('ui2GnavMain');
    (home || tools).append(nav);
    row = document.createElement('div');
    row.id = 'ui2VerRow';
    row.className = 'ui2-ver-row';
    row.hidden = true;
    row.addEventListener('click', (e) => {
      const c = e.target.closest('.ui2-vr-chip');
      if (!c || stepping || $('groupPreview')?.isContentEditable) return;
      const i = Number(c.dataset.i);
      if (i === index) return;
      index = i;
      if (i === 0) window.paint?.('group');
      else draw(list[i]);
      label();
      dispatchEvent(new Event('resize'));
    });
    $('card')?.before(row);
    /* computer: ← → change the version (not while typing, not on another page) */
    addEventListener('keydown', (e) => {
      if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.altKey || e.ctrlKey || e.metaKey)
        return;
      if (!matchMedia('(min-width: 900px)').matches || list.length < 2 || !nav.offsetParent) return;
      if (
        e.target.closest?.(
          'input, textarea, select, [contenteditable="true"], [role="menu"], [role="listbox"], [role="radiogroup"], [role="slider"], [role="tablist"]',
        )
      )
        return;
      if ($('messageFocus')?.getClientRects().length) return; // the message page is open: it has its own keys
      e.preventDefault();
      step(e.key === 'ArrowLeft' ? -1 : 1, e.key === 'ArrowLeft' ? $('homePrev') : $('homeNext'));
    });
    label();
    matchMedia('(min-width: 900px)').addEventListener('change', label);
    /* the count (2/6) is known before the first press; it is read again when the owner comes back from another page */
    const count = async () => {
      if (index > 0) return;
      try {
        const d = await (await fetch('/focus-bank?kind=group')).json();
        if (index > 0) return;
        take(d);
      } catch (e) {}
      label();
    };
    count();
    addEventListener('message-base-saved', (e) => e.detail?.kind === 'group' && count()); // changed in Case setup
    addEventListener('hashchange', () => (label(), count())); // back from another page: Send still matches the version on screen
    // a send to the GiveLife group finished ("Sent just now"): the green dots follow at once
    const lastMain = document.querySelector('.group-send [data-last-group="main"]');
    let lastSeen = lastMain?.textContent;
    if (lastMain)
      new MutationObserver(() => {
        if (lastMain.textContent === lastSeen) return; // the same words repainted: nothing new was sent
        lastSeen = lastMain.textContent;
        if (/just now/.test(lastSeen)) count(); // only a fresh send, not the minutes ticking
      }).observe(lastMain, { childList: true, characterData: true, subtree: true });
    /* the DM screen shows the DM message: the Group version view ends (Copy and Send then use the DM text) */
    new MutationObserver(() => {
      if (document.body.dataset.view === 'dm' && index > 0) window.paint('group');
    }).observe(document.body, { attributes: true, attributeFilter: ['data-view'] });
    /* the app redraws the base message (a save, a new draft): the version view ends there */
    const paint = window.paint;
    window.paint = (k) => {
      paint(k);
      if (k === 'group' && index > 0) reset();
    };
    $('edit')?.addEventListener(
      'click',
      () => {
        if (index > 0) window.paint('group');
      },
      true,
    );
    $('copy')?.addEventListener(
      'click',
      (e) => {
        const text = showing();
        if (!text) return; // the base message: the app's own Copy
        e.stopImmediatePropagation();
        e.preventDefault();
        navigator.clipboard.writeText(text).then(
          () => window.dispatchEvent(new CustomEvent('ui2-copied')),
          () => {},
        );
      },
      true,
    );
    return true;
  }
  if (!add()) {
    const t = setInterval(() => add() && clearInterval(t), 400);
    setTimeout(() => clearInterval(t), 20000);
  }
})();

/* Desktop side menu: a Hide button folds it to a slim strip of icons (remembered); Show opens it again. */
(() => {
  const KEY = 'givelife-rail-min';
  function add() {
    const tabs = document.getElementById('ui2Tabs'),
      app = document.querySelector('.app');
    if (!tabs || !app) return false;
    if (document.getElementById('ui2RailHide')) return true;
    const b = document.createElement('button');
    b.type = 'button';
    b.id = 'ui2RailHide';
    b.className = 'ui2-rail-hide';
    const paint = () => {
      const min = app.classList.contains('ui2-rail-min');
      b.innerHTML =
        '<span aria-hidden="true">' +
        (min ? '»' : '«') +
        '</span><b>' +
        (min ? 'Show' : 'Hide') +
        '</b>';
      b.setAttribute('aria-label', min ? 'Show the menu' : 'Hide the menu');
      b.title = min ? 'Show the menu' : 'Hide the menu';
      b.setAttribute('aria-expanded', String(!min));
    };
    let min = false;
    try {
      min = localStorage.getItem(KEY) === '1';
    } catch (e) {}
    app.classList.toggle('ui2-rail-min', min);
    b.addEventListener('click', () => {
      const on = !app.classList.contains('ui2-rail-min');
      app.classList.toggle('ui2-rail-min', on);
      try {
        localStorage.setItem(KEY, on ? '1' : '0');
      } catch (e) {}
      paint();
      dispatchEvent(new Event('resize')); // the message box re-fits the new width
    });
    paint();
    tabs.prepend(b);
    /* a folded menu still names each place when the mouse rests on it */
    for (const t of tabs.querySelectorAll('.ui2-tab')) if (!t.title) t.title = t.textContent.trim();
    return true;
  }
  if (!add()) {
    const t = setInterval(() => add() && clearInterval(t), 400);
    setTimeout(() => clearInterval(t), 20000);
  }
})();

/* Desktop Message home: Copy and Edit are small icons inside the message box (bottom right), like ChatGPT / Claude.
   The real buttons are moved, never rebuilt; on a phone they go back to the row under the message. */
(() => {
  const $ = (id) => document.getElementById(id);
  const wide = matchMedia('(min-width: 900px)');
  let box = null;
  const mark = (b) => {
    const t = b.textContent.trim();
    b.dataset.state = /^(Done|Copied)/i.test(t) ? 'done' : '';
    b.setAttribute(
      'aria-label',
      b.id === 'edit'
        ? t === 'Done'
          ? 'Done editing'
          : 'Edit message'
        : t === 'Copied'
          ? 'Copied'
          : 'Copy message',
    );
  };
  function place() {
    const chat = $('chat'),
      tools = document.querySelector('#card .tools'),
      edit = $('edit'),
      copy = $('copy'),
      more = document.querySelector('#card .overflow-tools');
    if (!chat || !tools || !edit || !copy) return false;
    if (!box) {
      box = document.createElement('div');
      box.id = 'ui2MsgActions';
      box.className = 'ui2-msg-actions';
      for (const b of [copy, edit]) {
        mark(b);
        new MutationObserver(() => mark(b)).observe(b, {
          childList: true,
          characterData: true,
          subtree: true,
        });
      }
    }
    if (wide.matches) {
      if (box.parentElement !== chat) chat.append(box);
      if (copy.parentElement !== box) box.append(copy, edit);
      if (more && more.parentElement !== box) box.append(more);
    } else if (edit.parentElement === box) {
      tools.prepend(edit, copy);
      const verNav = tools.querySelector('#ui2VerNav');
      if (more) verNav ? verNav.before(more) : tools.append(more);
      box.remove();
    }
    return true;
  }
  let tick = 0;
  const copied = () => {
    const c = $('copy');
    if (!c) return;
    c.dataset.state = 'done';
    c.setAttribute('aria-label', 'Copied');
    clearTimeout(tick);
    tick = setTimeout(() => mark(c), 1400);
  };
  addEventListener('ui2-copied', copied);
  document.addEventListener('click', (e) => {
    if (e.target.closest?.('#copy') && e.target.closest('#ui2MsgActions')) setTimeout(copied, 120); // a short ✓ (never reads the clipboard: that would ask the owner for permission)
  });
  wide.addEventListener('change', place);
  if (!place()) {
    const t = setInterval(() => place() && clearInterval(t), 400);
    setTimeout(() => clearInterval(t), 20000);
  }
})();

/* Phone: a short message sits in the exact middle of its card (see responsive.css). .ui2-short means there is room to
   spare above and below it, so the strip kept for the refresh and next buttons is not needed. */
(() => {
  const FOOT = 50; // px kept at the bottom of the card for the buttons (same value as responsive.css)
  let queued = 0;
  function fit() {
    queued = 0;
    const chat = document.getElementById('chat');
    const msg = document.getElementById('groupPreview');
    if (!chat || !msg) return;
    const short =
      matchMedia('(max-width: 899px)').matches && msg.offsetHeight + 2 * FOOT <= chat.clientHeight;
    if (chat.classList.contains('ui2-short') !== short) chat.classList.toggle('ui2-short', short);
  }
  const soon = () => queued || (queued = requestAnimationFrame(fit));
  function start() {
    const chat = document.getElementById('chat');
    const msg = document.getElementById('groupPreview');
    if (!chat || !msg) return setTimeout(start, 300);
    if (typeof ResizeObserver === 'function') {
      const ro = new ResizeObserver(soon);
      ro.observe(chat);
      ro.observe(msg);
    }
    new MutationObserver(soon).observe(msg, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    addEventListener('resize', soon);
    soon();
  }
  start();
})();

/* Computer, main Message screen (owner picks 6 and 9 + reactions):
   - "Sends in this order": the case message (poster or video + text), then the files 1st / 2nd / 3rd, on or off.
   - Today: when the Test group, the GiveLife group and the other groups last got it, and what is scheduled.
   - Send to GiveLife waits 5 s with Undo before it starts (every width). */
(() => {
  const $ = (id) => document.getElementById(id);
  const ORD = ['1st', '2nd', '3rd'],
    NAME = { poster: 'Extra poster', video: 'Video', pdf: 'PDF' },
    ICON = {
      // line icons (the same stroke as the poster screen), not emoji
      poster:
        '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="8.5" cy="9.5" r="1.8"/><path d="m21 16-5-5-8 9"/></svg>',
      video:
        '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="6" width="13" height="12" rx="2.5"/><path d="m15.5 10.5 6-3.5v10l-6-3.5"/></svg>',
      pdf: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/></svg>',
    };
  let files = null,
    today = null;
  async function loadFiles() {
    if (!files) return;
    try {
      const r = await fetch('/group-extras');
      if (!r.ok) return;
      const v = await r.json();
      const order =
        Array.isArray(v.order) && v.order.length === 3 ? v.order : ['poster', 'video', 'pdf'];
      const led = v.text_on === 'video' && v.video?.has && v.video?.on;
      const tiles = ['<span class="ui2-sf-lbl">Sends in this order</span>'];
      tiles.push(
        '<span class="ui2-sf-tile is-case"><span class="ui2-sf-ic">' +
          (led ? ICON.video : ICON.poster) +
          '</span><span><b>Case</b><small>' +
          (led ? 'Video + text' : 'Poster + text') +
          '</small></span></span>',
      );
      /* only what really goes out is listed (test report: an empty "Poster: none yet" read as "no poster at all") */
      order
        .filter((k) => !(k === 'video' && led) && v[k]?.has && v[k]?.on) // a leading video is the case above
        .forEach((k, i) => {
          const f = v[k] || {},
            state = !f.has ? 'none yet' : f.on ? 'on' : 'off';
          tiles.push(
            '<span class="ui2-sf-tile' +
              (f.has && f.on ? '' : ' is-off') +
              '" title="' +
              NAME[k] +
              ': ' +
              state +
              '"><span class="ui2-sf-ic">' +
              ICON[k] +
              '</span><span><b>' +
              ORD[i] +
              ' ' +
              NAME[k] +
              '</b><small>' +
              state +
              '</small></span></span>',
          );
        });
      tiles.push('<button type="button" class="ui2-sf-change">Change</button>');
      files.innerHTML = tiles.join('');
    } catch (e) {}
  }
  function paintToday() {
    if (!today) return;
    const t = typeof groupTimers === 'object' && groupTimers ? groupTimers : {},
      now = Date.now() / 1000,
      clock = (s) =>
        typeof clockText === 'function'
          ? clockText(s)
          : new Date(s * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
      due = [
        ['main', 'GiveLife'],
        ['free', 'Other groups'],
      ]
        .filter(([k]) => t[k] && t[k].due_at > now)
        .map(([k, w]) => w + ' at ' + clock(t[k].due_at));
    const sch = today.querySelector('.ui2-td-sch');
    sch.textContent = due.length ? due.join(' · ') : 'Nothing scheduled';
    sch.classList.toggle('is-set', !!due.length);
    if (typeof paintGroupTimes === 'function') paintGroupTimes(); // fills the "Sent 5 min ago" lines
  }
  /* beside the message on a wide screen; under the send line on a smaller computer */
  function place() {
    const card = $('card');
    if (!today || !card) return;
    const wide = matchMedia('(min-width: 1280px)').matches && !!card.getClientRects().length;
    today.classList.toggle('is-side', wide);
    if (!wide) {
      today.style.top = today.style.left = '';
      today.hidden = false;
      if (files) {
        files.classList.remove('is-side');
        files.style.top = files.style.left = '';
      }
      return;
    }
    // the column moved left to make room: measure once it has
    requestAnimationFrame(() => {
      const par = today.offsetParent || card.parentElement,
        pr = par.getBoundingClientRect(),
        cr = card.getBoundingClientRect();
      today.style.top = Math.round(cr.top - pr.top - par.clientTop + par.scrollTop) + 'px';
      today.style.left = Math.round(cr.right + 24 - pr.left - par.clientLeft) + 'px';
      today.hidden = cr.right + 24 + (today.offsetWidth || 260) > window.innerWidth - 12; // never over the edge
      /* The "Sends in this order" tiles stand in a card under Today (owner, 2026-12-16: "main screen sucks, no scroll"),
         so the column under the message keeps only the send buttons and a long message never pushes them off screen. */
      if (files) {
        const side = !today.hidden;
        files.classList.toggle('is-side', side);
        if (side) {
          files.style.left = today.style.left;
          files.style.top = parseFloat(today.style.top) + today.offsetHeight + 12 + 'px';
        } else files.style.top = files.style.left = '';
      }
    });
  }
  function add() {
    const card = $('card'),
      rail =
        document.querySelector('.ui2-message-home .action-rail') ||
        document.querySelector('.ui2-message-home .group-send')?.parentElement;
    if (!card || !rail || typeof sendGroup !== 'function') return false;
    if ($('ui2SendFiles')) return true;
    files = document.createElement('div');
    files.id = 'ui2SendFiles';
    files.className = 'ui2-send-files';
    files.addEventListener('click', (e) => {
      if (!e.target.closest('.ui2-sf-change')) return;
      if (typeof Nav !== 'undefined') Nav.go('preview');
      setTimeout(() => {
        const more = document.querySelector('#messageFocus .focus-rail-more');
        if (more) more.open = true;
      }, 450);
    });
    rail.after(files); // under the send line: the send line stays right under the message
    today = document.createElement('aside');
    today.id = 'ui2Today';
    today.className = 'ui2-today';
    today.setAttribute('aria-label', 'Today');
    today.innerHTML =
      '<div class="ui2-td-t">Today</div>' +
      '<div class="ui2-td-row"><span>Test group</span><span data-last-group="test">Checking…</span></div>' +
      '<div class="ui2-td-row"><span>GiveLife group</span><span data-last-group="main">Checking…</span></div>' +
      '<div class="ui2-td-row"><span>Other groups</span><span data-last-group="free">Checking…</span></div>' +
      '<div class="ui2-td-row"><span>Scheduled</span><span class="ui2-td-sch">Nothing scheduled</span></div>';
    files.after(today);
    loadFiles();
    paintToday();
    place();
    addEventListener('group-extras-changed', loadFiles);
    addEventListener('focus', loadFiles);
    addEventListener('resize', place);
    if (typeof ResizeObserver === 'function') {
      const ro = new ResizeObserver(place);
      for (const el of [card, files, today, $('ui2VerRow')]) if (el) ro.observe(el); // the row above appearing moves the card
    }
    for (const ms of [600, 1500, 3000]) setTimeout(place, ms);
    // the timer buttons change when a send is scheduled or done: the Today line follows
    addEventListener('group-timers', paintToday);
    setInterval(paintToday, 30000);
    return true;
  }
  if (!add()) {
    const t = setInterval(() => add() && clearInterval(t), 400);
    setTimeout(() => clearInterval(t), 20000);
  }

  /* Send to GiveLife: 5 s to undo (Gmail style) instead of an "are you sure" box. Tap again = Undo. A send that is
     already running keeps its own tap-to-stop. */
  const btn = $('btnGivelife');
  if (!btn) return;
  let timer = 0,
    tick = 0,
    left = 0,
    go = false;
  const cover = document.createElement('span');
  cover.className = 'ui2-undo';
  cover.hidden = true;
  btn.append(cover);
  const stop = () => {
    clearTimeout(timer);
    clearInterval(tick);
    timer = 0;
    cover.hidden = true;
    btn.classList.remove('is-undo');
  };
  btn.addEventListener(
    'click',
    (e) => {
      if (go) return; // the real send, after the 5 s
      if (typeof stops !== 'undefined' && stops.has && stops.has('main')) return; // a running send: tap = stop
      e.preventDefault();
      e.stopImmediatePropagation();
      if (timer) {
        stop(); // Undo
        cover.hidden = false;
        cover.textContent = 'Not sent';
        setTimeout(() => !timer && (cover.hidden = true), 1200);
        return;
      }
      left = 5;
      btn.classList.add('is-undo');
      cover.hidden = false;
      cover.innerHTML =
        '<i class="ui2-undo-bar"></i><span>Sending in ' + left + '…</span><b>Undo</b>';
      tick = setInterval(() => {
        left -= 1;
        const s = cover.querySelector('span');
        if (s && left > 0) s.textContent = 'Sending in ' + left + '…';
      }, 1000);
      timer = setTimeout(() => {
        stop();
        go = true;
        try {
          btn.click();
        } finally {
          go = false;
        }
      }, 5000);
    },
    true,
  );
})();

/* The case line (owner, 2026-12-11, Apple style): one 44px line right above the message: clipboard, the case name,
   what is still missing (or Ready ✓) and Case ›. One tap opens the steps of Prepare case at once. Main screen only.
   Phone and tablet: placed right above the message; computer: the first line of the centred column. */
(() => {
  const $ = (id) => document.getElementById(id);
  const b = document.createElement('button');
  b.type = 'button';
  b.id = 'ui2SetupCase';
  b.className = 'ui2-caseline';
  b.hidden = true;
  b.innerHTML =
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4h6v3H9zM8 5H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-2M9 14l2 2 4-4"/></svg><b class="cl-name">Case</b><span class="cl-left"></span><span class="cl-why"></span><span class="cl-go" aria-hidden="true"><i>Case </i>›</span>';
  b.onclick = () => {
    const go = () => window.CaseRun?.prepare?.();
    if (window.ui2SideSwitch) window.ui2SideSwitch('prepare', go);
    else go();
  };
  document.body.append(b);
  const nameEl = b.querySelector('.cl-name'),
    whyEl = b.querySelector('.cl-why'),
    leftEl = b.querySelector('.cl-left');
  const phone = matchMedia('(max-width: 599.98px)');
  /* Phone (owner, 2026-12-22, picture A "Like WhatsApp"): the line is the chat header: round G (WhatsApp: its dot is
     the connection), case name, money left and what is missing, Auto. Under it one small pill: when GiveLife last got
     a message, or "Connect WhatsApp" (tap) while it is off. */
  const pill = document.createElement('button');
  pill.type = 'button';
  pill.id = 'ui2SentPill';
  pill.innerHTML = '<span></span>';
  pill.onclick = () => $('whatsappConnection')?.click();
  const paintPhone = () => {
    const money = ($('leftChip')?.textContent || '').replace(/\s*left\s*$/i, '').trim();
    const l = money ? money + ' left' : '';
    if (leftEl.textContent !== l) leftEl.textContent = l;
    const card = $('card');
    if (card && pill.parentElement !== card) card.append(pill);
    const off = document.body.dataset.wa === 'offline';
    const sent = $('sent-main');
    const word = off
      ? 'Connect WhatsApp'
      : sent && !sent.classList.contains('ui2-why')
        ? sent.textContent.trim()
        : null; // the button is showing a short note: keep the last words
    const span = pill.firstChild;
    if (word !== null && span.textContent !== word) span.textContent = word;
    pill.disabled = !off;
    pill.classList.toggle('is-off', off);
    pill.hidden = !span.textContent;
  };
  /* the words: the case page's own answer (what is missing, '' = ready) */
  const paint = () => {
    const d = window.CaseSetup?.brief() || window.CaseRun?.brief?.();
    const name = d?.name || 'Case';
    const desk = innerWidth >= 900;
    // before the case page has answered (or on the Giki pages) the side bar row still says where it goes
    const why = d ? d.why || (desk ? 'Case ready' : 'Ready ✓') : desk ? 'Prepare case' : '';
    if (nameEl.textContent !== name) nameEl.textContent = name;
    const short = phone.matches || desk ? why.replace(/^Check the /, 'Check ') : why;
    const w = why ? (desk ? '' : '· ') + short : ''; // short on a phone and in the side bar
    if (whyEl.textContent !== w) whyEl.textContent = w;
    whyEl.classList.toggle('is-ok', !!d && !d.why);
    whyEl.classList.toggle('is-plain', !d);
    b.setAttribute(
      'aria-label',
      'Prepare case: ' + name + (why ? ', ' + why.replace(' ✓', '') : ''),
    );
  };
  const put = (prop, v) =>
    b.style.getPropertyValue(prop) !== v && b.style.setProperty(prop, v, 'important');
  const clear = () => ['top', 'left', 'width'].forEach((p) => b.style.removeProperty(p));
  const sync = () => {
    const main = typeof Nav !== 'undefined' && Nav.path() === '';
    const msg = $('groupPreview');
    const r = msg?.getBoundingClientRect();
    if (phone.matches) {
      const row = document.querySelector('.ui2-status-row');
      if (row && b.parentElement !== row) row.append(b);
      clear();
      paintPhone();
      if (b.hidden !== !main) b.hidden = !main;
      return;
    }
    if (innerWidth >= 900) {
      /* computer: in the side bar's case box, on every page */
      const menu = $('ui2Tabs');
      if (menu && b.parentElement !== menu) menu.append(b);
      clear();
      if (b.hidden !== !menu) b.hidden = !menu;
      return;
    }
    if (!main || !r?.height) {
      if (!b.hidden) b.hidden = true;
      return;
    }
    if (b.parentElement !== document.body) document.body.append(b);
    /* a long message reaches the top bar: the line waits */
    const top = Math.round(r.top - 52); // 8px above the message
    const card = $('card')?.getBoundingClientRect();
    const show = top >= (card ? card.top : 56) - 4;
    if (b.hidden !== !show) b.hidden = !show;
    if (!show) return;
    put('top', top + 'px');
    put('left', Math.round(r.left) + 'px');
    put('width', Math.round(r.width) + 'px');
  };
  addEventListener('case-run-data', paint);
  addEventListener('case-setup', paint);
  paint();
  matchMedia('(min-width: 900px)').addEventListener('change', () => (paint(), sync()));
  for (const ev of ['studio-navigate', 'popstate', 'hashchange', 'resize', 'message-note'])
    addEventListener(ev, sync);
  /* back on the main screen: a fresh answer at most once a minute */
  let asked = 0;
  addEventListener('studio-navigate', () => {
    if (Nav.path() === '' && Date.now() - asked > 60000) {
      asked = Date.now();
      window.CaseRun?.load?.().catch?.(() => {});
    }
  });
  setInterval(sync, 700);
  /* the amount and the sent time change on their own: the header follows at once */
  for (const id of ['leftChip', 'sent-main'])
    if ($(id))
      new MutationObserver(sync).observe($(id), {
        childList: true,
        characterData: true,
        subtree: true,
      });
  paint();
  sync();
  setTimeout(paint, 0); // case-run.js loads after this file
  const follow = () =>
    $('card') && typeof ResizeObserver === 'function'
      ? new ResizeObserver(sync).observe($('card'))
      : setTimeout(follow, 500);
  follow();
})();

/* Computer (owner, 2026-12-22, approved picture, "build it"): the side bar starts with the case box (name, money left with
   a pencil, what to do next), then Message / Donors / Chat, then Giki 1 · Giki 2 · Thanks · Report · Notes · Settings,
   More · Hide at the bottom. In the middle: WhatsApp and Auto, the message, Rewrite · what goes with it · ‹ 2 of 6 ›,
   then Timer & groups · Test group · Send to GiveLife, each with its own last-time line. Today and "Sends in this
   order" are gone: their facts sit on the buttons. Layout: responsive.css end. Phone and tablet are unchanged. */
(() => {
  const $ = (id) => document.getElementById(id);
  const wide = matchMedia('(min-width: 900px)');
  const xl = matchMedia('(min-width: 1600px)');
  let asked = 0,
    goes = 'Poster';
  const set = (el, text) => el && el.textContent !== text && (el.textContent = text);
  const tab = (k) => document.querySelector('.ui2-tab[data-tab="' + k + '"]');

  function paintMenu() {
    const now = window.CaseSetup?.brief() || window.CaseRun?.brief?.();
    const name = (wide.matches && now?.name) || 'Case';
    const c = tab('case');
    if (c) {
      set(c.querySelector('span'), name);
      c.setAttribute(
        'aria-label',
        name === 'Case' ? 'Case' : 'Case: ' + name + '. Change the case',
      );
      c.title = 'Change the case, or start a new one';
      if (!c.querySelector('.ui2-down'))
        c.insertAdjacentHTML(
          'beforeend',
          '<svg class="ui2-down" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
        );
    }
    set(tab('thanks')?.querySelector('span'), wide.matches ? 'Thanks' : 'Thank donors');
  }
  async function loadCounts() {
    const d = tab('donors');
    if (!wide.matches || !d) return;
    try {
      const r = await fetch('/donors');
      if (!r.ok) return;
      const n = (await r.json()).counts?.today || 0;
      let b = d.querySelector('.ui2-todm');
      if (!b) d.append((b = Object.assign(document.createElement('b'), { className: 'ui2-todm' })));
      set(b, n ? n + ' to DM' : '');
    } catch (e) {}
  }
  function paintFiles() {
    const b = $('ui2PicturesMain');
    if (!b) return;
    const word = wide.matches ? goes : 'Pictures';
    const label = [...b.childNodes].reverse().find((n) => n.textContent.trim());
    if (label && label.textContent !== word) label.textContent = word;
    b.setAttribute(
      'aria-label',
      wide.matches
        ? 'Goes with the message: ' + goes + '. Change'
        : 'Pictures: posters and money proof',
    );
    b.title = wide.matches
      ? 'The poster and files that go with the message'
      : 'Pictures: posters that take turns, money proof';
  }
  async function loadFiles() {
    try {
      const r = await fetch('/group-extras');
      if (!r.ok) return;
      const v = await r.json();
      const led = v.text_on === 'video' && v.video?.has && v.video?.on;
      const word = { poster: 'poster', video: 'video', pdf: 'PDF' };
      const more = (Array.isArray(v.order) ? v.order : Object.keys(word))
        .filter((k) => !(k === 'video' && led) && v[k]?.has && v[k]?.on)
        .map((k) => word[k]);
      goes =
        (led ? 'Video' : 'Poster') +
        (more.length === 1 ? ' + 1 ' + more[0] : more.length ? ' + ' + more.length + ' files' : '');
      paintFiles();
    } catch (e) {}
  }
  function paintTimer() {
    const b = $('ui2GroupPicker');
    if (!b) return;
    let s = b.querySelector('small');
    if (!wide.matches) return void s?.remove(); // the phone and tablet button stays one word
    if (!s) b.append((s = document.createElement('small')));
    const t = typeof groupTimers === 'object' && groupTimers ? groupTimers : {},
      now = Date.now() / 1000,
      due = Object.values(t)
        .map((x) => x?.due_at)
        .filter((x) => x > now)
        .sort((a, z) => a - z)[0];
    set(
      s,
      due
        ? 'Next at ' +
            new Date(due * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
        : 'Nothing set',
    );
  }
  function place() {
    const menu = $('ui2Tabs'),
      card = $('card'),
      gnav = $('ui2GnavMain'),
      msg = $('groupPreview');
    if (!menu || !card || !gnav || !msg) return false;
    document.body.classList.toggle('ui2-desk', wide.matches);
    document.body.classList.toggle('ui2-desk-xl', wide.matches && xl.matches);
    if (wide.matches) {
      if (card.nextElementSibling !== gnav) card.after(gnav);
    } else if (gnav.parentElement === card.parentElement) msg.after(gnav);
    paintMenu();
    paintFiles();
    paintTimer();
    return true;
  }
  const openPoster = () => {
    const d = $('posterDialog');
    if (d) d.dataset.returnRoute = 'main';
    window.DonorHub?.openPoster?.();
  };
  const amount = () => {
    const go = () => window.CaseRun?.amount?.();
    if (window.ui2SideSwitch) window.ui2SideSwitch('amount', go);
    else go();
  };
  /* before the buttons' own handlers: on a computer the money is changed right here (never in Chat), and the files
     button opens the poster and files screen */
  document.addEventListener(
    'click',
    (e) => {
      if (!wide.matches) return;
      const run = e.target.closest?.('#leftChip')
        ? amount
        : e.target.closest?.('#ui2PicturesMain')
          ? openPoster
          : null;
      if (!run) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      run();
    },
    true,
  );
  const fresh = () => {
    if (!place() || !wide.matches) return;
    loadCounts();
    loadFiles();
  };
  wide.addEventListener('change', () => (fresh(), dispatchEvent(new Event('resize'))));
  xl.addEventListener('change', () => (place(), dispatchEvent(new Event('resize'))));
  addEventListener('case-run-data', paintMenu);
  addEventListener('case-setup', () => {
    if (!wide.matches) return;
    paintMenu();
    if (typeof paintLeft === 'function') paintLeft(left); // its money, while Case setup is open
  });
  addEventListener('group-extras-changed', loadFiles);
  addEventListener('focus', () => wide.matches && loadFiles());
  document.addEventListener('donors-changed', () => loadCounts());
  addEventListener('studio-navigate', () => {
    if (typeof Nav === 'undefined' || Nav.path() !== '' || Date.now() - asked < 30000) return;
    asked = Date.now();
    loadCounts();
    loadFiles();
  });
  setInterval(() => wide.matches && paintTimer(), 5000);
  addEventListener('group-timers', paintTimer);
  if (!place()) {
    const t = setInterval(() => place() && (clearInterval(t), fresh()), 300);
    setTimeout(() => clearInterval(t), 20000);
  } else setTimeout(fresh, 0);
  setTimeout(fresh, 1500); // the donors page and the case words load after this file
})();

/* Send waits (test report): never while the message is still coming, never while WhatsApp is off. A tap then says why,
   on the button itself, and (WhatsApp off) opens the connect screen. Auto can still be switched off. */
(() => {
  const SEL = '.group-send button[data-group], #auto[aria-checked="false"]';
  const why = (b) => {
    const msg = document.getElementById('groupPreview');
    if (b.id !== 'auto' && msg && !msg.textContent.trim()) return 'Message still loading…';
    return document.body.dataset.wa === 'offline' ? 'Connect WhatsApp first' : '';
  };
  const paint = () => {
    for (const b of document.querySelectorAll('.group-send button[data-group], #auto')) {
      const w =
        b.getAttribute('aria-busy') === 'true' || b.matches('#auto[aria-checked="true"]')
          ? ''
          : why(b);
      if ((b.dataset.why || '') === w) continue;
      b.classList.toggle('ui2-wait-send', !!w);
      if (w) b.dataset.why = w;
      else delete b.dataset.why;
      b.setAttribute('aria-disabled', String(!!w));
    }
  };
  const note = (b, w) => {
    const small = b.querySelector('.last-sent') || b.querySelector('.lbl');
    if (!small) return;
    const was = small.textContent;
    small.textContent = w;
    small.classList.add('ui2-why');
    clearTimeout(b._why);
    b._why = setTimeout(() => {
      small.classList.remove('ui2-why');
      if (small.textContent === w) small.textContent = was;
    }, 2500);
  };
  document.addEventListener(
    'click',
    (e) => {
      const b = e.target.closest?.(SEL);
      if (!b || b.getAttribute('aria-busy') === 'true') return; // a busy send: the tap is Stop
      const w = why(b);
      if (!w) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      note(b, w);
      if (/WhatsApp/.test(w)) document.getElementById('whatsappConnection')?.click();
    },
    true,
  );
  setInterval(paint, 700);
  paint();
})();

/* 18. Donors on a phone (< 600px, owner 2026-12-12; the bottom dock is the approved picture pro2, 2026-12-13). One header
   (list name and count · Msgs · Search · ⋯), one-line rows (name · DM · Today · star; a name opens its sheet), and the
   dock at the bottom, under the thumb: the five lists as equal boxes, the views as small pills, then one line: how many
   are left to DM · ‹ Back · one small DM pill. While DMs run or are paused that pill becomes "5/20" with a ⏸ or ▶ circle.
   Messages keeps its own screen. Every button here presses an existing control; nothing is rebuilt and nothing sends by itself. */
(() => {
  const $ = (id) => document.getElementById(id);
  const phone = matchMedia('(max-width: 599.98px)');
  const SCHOOLS = { giki: 'Giki', fast: 'Fast', lse: 'LSE', lums: 'LUMS' };
  const TITLE = {
    all: 'Donors',
    important: 'Important',
    top: 'Top donors',
    donated: 'Donated',
    not_contacted: 'Not DMed',
    today: 'Today',
    volunteers: 'Volunteers',
    messages: 'Messages',
    ...SCHOOLS,
  };
  const ICON = {
    msgs: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/></svg>',
    search:
      '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg>',
    back: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg>',
    pause:
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="4.5" width="4" height="15" rx="1.3"/><rect x="14" y="4.5" width="4" height="15" rx="1.3"/></svg>',
    play: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>',
  };
  const setText = (n, t) => n && n.textContent !== t && (n.textContent = t);
  const setAttr = (n, k, v) => n && n.getAttribute(k) !== v && n.setAttribute(k, v);
  function button(id, label, html, onclick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.id = id;
    b.className = 'dp-icon';
    b.setAttribute('aria-label', label);
    b.innerHTML = html;
    b.addEventListener('click', onclick);
    return b;
  }
  function switchRow(id, label, control) {
    const b = document.createElement('button');
    b.type = 'button';
    b.id = id;
    b.className = 'dp-switch-row';
    b.setAttribute('role', 'switch');
    b.innerHTML = '<span></span><span class="dp-switch"></span>';
    b.firstChild.textContent = label;
    b.addEventListener('click', (e) => {
      e.stopPropagation(); // the menu stays open, so the switch is seen to move
      $(control)?.click();
      paint();
    });
    return b;
  }
  /* The dock's last line: info (left) · ‹ Back · the DM pill (donors.js button) or this status pill (sent/total + ⏸ / ▶). */
  function buildDock(bar) {
    if (!bar || $('dpInfo')) return;
    const info = document.createElement('div');
    info.id = 'dpInfo';
    info.className = 'dp-info';
    info.setAttribute('role', 'status');
    const back = button('dpBack', 'Back to main screen', ICON.back, () =>
      $('donorMainBottom')?.click(),
    );
    back.className = 'dp-back';
    const status = document.createElement('div');
    status.id = 'dpStatus';
    status.className = 'dp-status';
    status.hidden = true;
    status.setAttribute('role', 'group');
    const main = document.createElement('button');
    main.type = 'button';
    main.id = 'dpStatusMain';
    main.addEventListener('click', () => $('donorResumeAtInline')?.click()); // paused: pick a resume time
    const act = document.createElement('button');
    act.type = 'button';
    act.id = 'dpStatusAct';
    act.addEventListener('click', () =>
      (status.dataset.mode === 'run' ? $('donorStop') : $('donorResumeNowInline'))?.click(),
    );
    const line = document.createElement('i');
    line.className = 'dp-st-line';
    line.setAttribute('aria-hidden', 'true');
    status.append(main, act, line);
    bar.append(info, back, status);
  }
  function build(shell) {
    const head = document.createElement('div');
    head.id = 'dpHead';
    head.className = 'dp-head';
    const title = document.createElement('h2');
    title.id = 'dpTitle';
    title.innerHTML = '<span></span> <small></small>';
    const msgs = button('dpMsgs', 'Messages', ICON.msgs, () => $('donorMessagesTab')?.click());
    const search = button('dpSearch', 'Search donors', ICON.search, () =>
      $('ui2DonorSearch')?.click(),
    );
    const more = button('dpMore', 'More: test, auto, add donors', '⋯', (e) => {
      e.stopPropagation();
      const nav = $('donorNavMore');
      if (nav) nav.open = !nav.open;
    });
    head.append(title, msgs, search, more);
    shell.prepend(head);
    buildDock(shell.querySelector('.donor-bottom'));
    /* ⋯ holds what the phone had no room for: Test DM, Auto, Poster on DM, DM all, then adding donors. */
    const panel = $('donorNavMore')?.querySelector('.compact-nav-panel');
    if (panel && !$('dpSendTools')) {
      const group = document.createElement('div');
      group.id = 'dpSendTools';
      group.className = 'dp-send-tools';
      const test = document.createElement('button');
      test.type = 'button';
      test.textContent = 'Test DM';
      test.addEventListener('click', () => $('donorTest')?.click());
      const all = document.createElement('button');
      all.type = 'button';
      all.textContent = 'DM all…';
      all.addEventListener('click', () => $('donorSendAll')?.click());
      group.append(
        test,
        switchRow('dpAuto', 'Auto', 'donorAuto'),
        switchRow('dpPoster', 'Poster on DM', 'donorRowPoster'),
        all,
      );
      panel.prepend(group);
      /* A stopped batch with nothing paused: its restart lives here (the bar shows only just after you stop, ten seconds). */
      const state = document.createElement('div');
      state.id = 'dpState';
      state.className = 'dp-state';
      state.hidden = true;
      state.append(document.createElement('p'));
      const restart = document.createElement('button');
      restart.type = 'button';
      restart.textContent = 'Restart the stopped batch';
      restart.addEventListener('click', () => $('donorContinue')?.click());
      /* What the old bars held: change the speed of a running batch, and cancel a saved resume time. */
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.id = 'dpEdit';
      edit.textContent = 'Change sending speed';
      edit.addEventListener('click', () => $('donorEditBatch')?.click());
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.id = 'dpCancelResume';
      cancel.textContent = 'Cancel the saved resume time';
      cancel.addEventListener('click', () => $('donorResumeCancel')?.click());
      state.append(restart, edit, cancel);
      panel.prepend(state);
      const totals = document.createElement('p');
      totals.id = 'dpTotals';
      totals.className = 'dp-totals';
      panel.append(totals);
    }
  }
  function paint() {
    const page = $('donorsPage');
    if (!page) return;
    const b = document.body.classList; // the Giki pages keep their own one-screen Volunteers layout
    const on = phone.matches && b.contains('ui2') && !b.contains('giki');
    if (page.classList.contains('gl-dp') !== on) page.classList.toggle('gl-dp', on);
    if (!on) return;
    const shell = page.querySelector('.donor-shell');
    if (!shell) return;
    if (!$('dpHead')) build(shell);
    const msgsOn = $('donorMessagesTab')?.getAttribute('aria-selected') === 'true';
    const sel = page.querySelector('.donor-tabs [data-tab][aria-selected="true"]');
    const key = msgsOn ? 'messages' : sel?.dataset.tab || 'all';
    const title = $('dpTitle');
    setText(title?.firstChild, TITLE[key] || 'Donors');
    setText(
      title?.lastChild,
      msgsOn ? '' : sel?.querySelector('.tab-count')?.textContent.trim() || '',
    );
    /* The Volunteers tab is a normal list now (owner, 2026-12-20): it uses the list layout. The old Volunteers screen's
       layout rules key on data-dp-view="volunteers" and stay in the CSS, unused. */
    const view = key === 'volunteers' ? 'all' : key;
    if (shell.dataset.dpView !== view) shell.dataset.dpView = view;
    /* The DM pill says how many people it will DM (donors.js puts the number in data-n): "DM 12". It opens the
       settings sheet first (Apple), so nothing sends by a single tap. */
    const dm = $('donorSendImportant');
    if (dm) {
      const n = dm.dataset.n;
      const want = n === undefined ? 'DM' : 'DM ' + n;
      if (dm.dataset.dp !== want) dm.dataset.dp = want;
    }
    setAttr($('dpAuto'), 'aria-checked', String(!!$('donorAuto')?.checked));
    setAttr($('dpPoster'), 'aria-checked', String(!!$('donorRowPoster')?.checked));
    const given = ($('donorTotalAmount')?.textContent || '').replace('PKR', 'Rs').trim();
    const usual = ($('donorNormalTotal')?.textContent || '').replace('PKR', 'Rs').trim();
    setText($('dpTotals'), 'Donated ' + given + ' · Usually ' + usual);
    setAttr($('dpSearch'), 'aria-expanded', String(shell.hasAttribute('data-ui2-search')));
    watchBars();
    paintState();
  }
  /* The dock's DM pill turns into the status pill while DMs run or are paused: "5/20" and a ⏸ or ▶ circle. Everything it
     shows is read from the bars donors.js already keeps (hidden on a phone), and its two buttons press their buttons. */
  function paintState() {
    const rs = $('donorResumeStatus'),
      pg = $('donorProgress'),
      state = $('dpState'),
      status = $('dpStatus'),
      dock = document.querySelector('#donorsPage .donor-bottom');
    if (!rs || !pg || !state || !status || !dock) return;
    if (!$('donorsPage')?.classList.contains('gl-dp')) return;
    const running = !pg.hidden && pg.dataset.active === 'true',
      rsOn = !rs.hidden,
      attention = rsOn && rs.dataset.state === 'attention',
      mode = attention ? 'attention' : rsOn ? 'pause' : running ? 'run' : '';
    if ((dock.dataset.dpMode || '') !== mode) {
      if (mode) dock.dataset.dpMode = mode;
      else delete dock.dataset.dpMode;
    }
    const said = ((rsOn ? rs : pg).querySelector('span')?.textContent || '').trim();
    const sent = said.match(/(\d+) of (\d+) sent/),
      left = said.match(/(\d+) left/),
      at = said.match(/Resume at (.+?)(?: ·|$)/);
    const done = sent ? +sent[1] : 0,
      whole = sent ? +sent[2] : 0;
    const live = mode === 'run' || mode === 'pause';
    if (status.hidden === live) status.hidden = !live;
    if (live) {
      const sure = $('donorResumeNowInline')?.dataset.sure === '1';
      if (status.dataset.mode !== mode) status.dataset.mode = mode;
      if (status.hasAttribute('data-sure') !== sure) status.toggleAttribute('data-sure', sure); // the pill grows to fit "Tap again"
      setText($('dpStatusMain'), sure ? 'Tap again' : whole ? done + '/' + whole : '…');
      const main = $('dpStatusMain');
      if (main.disabled !== (mode === 'run')) main.disabled = mode === 'run';
      setAttr(
        main,
        'aria-label',
        mode === 'run' ? done + ' of ' + whole + ' sent' : 'Pick a time to resume the DMs',
      );
      const act = $('dpStatusAct'),
        icon = mode === 'run' ? 'pause' : 'play';
      if (act.dataset.icon !== icon) {
        act.dataset.icon = icon;
        act.innerHTML = ICON[icon];
      }
      setAttr(
        act,
        'aria-label',
        mode === 'run' ? 'Pause the DMs' : sure ? 'Tap again to resume the DMs' : 'Resume the DMs',
      );
      status.style.setProperty('--p', (whole ? Math.min(100, (done / whole) * 100) : 0) + '%');
    }
    /* The grey line on the left: what is left, or when it resumes; an orange line says what needs you. */
    const view =
        $('donorsPage')?.dataset.list === 'volunteers'
          ? 'volunteers'
          : $('donorsPage')?.querySelector('.donor-shell')?.dataset.dpView || 'all',
      n = $('donorSendImportant')?.dataset.n;
    const info =
      mode === 'attention'
        ? said
        : live
          ? [at && mode === 'pause' ? 'Resumes ' + at[1] : '', left ? left[1] + ' left' : '']
              .filter(Boolean)
              .join(' · ')
          : view === 'donated' || view === 'volunteers' || view === 'messages' || n === undefined
            ? ''
            : n === '0'
              ? 'Everyone here is DMed'
              : n + (view === 'today' ? ' waiting today' : ' not DMed yet');
    setText($('dpInfo'), info);
    /* A stopped batch with no paused bar has no Resume in front: ⋯ gets a row to restart it, and an orange dot. */
    const cont = $('donorContinue'),
      stopped = !pg.hidden && pg.dataset.active !== 'true',
      lone = stopped && !rsOn && !!cont && !cont.hidden,
      cancel = !$('donorResumeCancel')?.hidden && rsOn;
    setText(state.firstChild, lone ? pg.querySelector('span')?.textContent.trim() || '' : '');
    const show = (sel, on) => {
      const b = state.querySelector(sel);
      if (b && b.hidden === on) b.hidden = !on;
    };
    show('p + button', lone); // Restart the stopped batch
    show('#dpEdit', running && !!$('donorEditBatch') && !$('donorEditBatch').hidden);
    show('#dpCancelResume', cancel);
    const any = lone || running || cancel;
    if (state.hidden === any) state.hidden = !any;
    const more = $('dpMore');
    if (more && more.hasAttribute('data-flag') !== lone) more.toggleAttribute('data-flag', lone);
  }
  let watched = false;
  function watchBars() {
    if (watched || !$('donorResumeStatus') || !$('donorProgress')) return;
    watched = true;
    let queued = 0;
    const later = () => {
      if (queued) return;
      queued = requestAnimationFrame(() => {
        queued = 0;
        paintState();
      });
    };
    for (const id of ['donorResumeStatus', 'donorProgress'])
      new MutationObserver(later).observe($(id), {
        attributes: true,
        attributeFilter: ['hidden', 'data-active', 'data-state'],
        childList: true,
        characterData: true,
        subtree: true,
      });
  }
  phone.addEventListener('change', paint);
  ui2Observe(ui2Frame(paint), { attributes: true, attributeFilter: ['aria-selected', 'hidden'] });
  paint();
})();
