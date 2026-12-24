/* WhatsApp Bold / Italic for the message editors.
   One pure function (toggle) does all the text work, so the selection toolbar, the editor buttons and the
   base-message dialog behave identically. The toolbar appears right under selected text in the Group and DM
   editors, the DM version editors, the base-message dialog and the volunteer message. */
(function (root) {
  const WORD = /[\p{L}\p{N}]/u;
  const isWord = (ch) => !!ch && WORD.test(ch);
  /* Complete same-mark pairs inside a line are removed before wrapping, so a selection that already
     holds *bold* never becomes the broken *a *b* c*. */
  const stripPairs = (text, mark) => {
    const m = mark.replace(/[*_~]/g, '\\$&');
    return text.replace(new RegExp(m + '(\\S(?:[^' + m + '\\n]*\\S)?)' + m, 'g'), '$1');
  };
  const wrapped = (core, mark) => core.length >= 3 && core[0] === mark && core.at(-1) === mark;

  /* toggle(value, start, end, mark) -> {changed, value, from, to, text, start, end}
     from..to is the exact range of the OLD value that text replaces; start..end is the selection to keep. */
  function toggle(value, start, end, mark) {
    value = String(value);
    if (mark !== '*' && mark !== '_') return { changed: false, value, start, end };
    start = Math.max(0, Math.min(start, value.length));
    end = Math.max(0, Math.min(end, value.length));
    if (start > end) [start, end] = [end, start];
    if (start === end) return { changed: false, value, start, end };
    /* Markers must touch the text, and WhatsApp ignores them inside a word: take the whole word. */
    while (start > 0 && isWord(value[start - 1]) && isWord(value[start])) start--;
    while (end < value.length && isWord(value[end - 1]) && isWord(value[end])) end++;
    const lines = value.slice(start, end).split('\n');
    const parts = lines.map((line) => {
      const lead = line.match(/^\s*/)[0];
      const core = line.slice(lead.length).replace(/\s+$/, '');
      return { lead, core, tail: line.slice(lead.length + core.length) };
    });
    const live = parts.filter((p) => p.core);
    if (!live.length) return { changed: false, value, start, end };
    /* Markers sitting just outside the selection (the inside of *bold* was selected) are removed. */
    if (live.length === 1) {
      const p = live[0],
        at = value.indexOf(p.core, start),
        before = at - 1,
        after = at + p.core.length;
      if (
        parts.length === 1 &&
        value[before] === mark &&
        value[after] === mark &&
        !wrapped(p.core, mark) &&
        !isWord(value[before - 1]) &&
        !isWord(value[after + 1])
      ) {
        return {
          changed: true,
          value: value.slice(0, before) + p.core + value.slice(after + 1),
          from: before,
          to: after + 1,
          text: p.core,
          start: before,
          end: before + p.core.length,
        };
      }
    }
    const off = live.every((p) => wrapped(p.core, mark));
    const next = parts.map((p) =>
      !p.core
        ? p.lead + p.tail
        : p.lead + (off ? p.core.slice(1, -1) : mark + stripPairs(p.core, mark) + mark) + p.tail,
    );
    const text = next.join('\n');
    const first = parts.findIndex((p) => p.core);
    const lastIdx = parts.length - 1 - [...parts].reverse().findIndex((p) => p.core);
    const offset = (i) =>
      next.slice(0, i).reduce((n, l) => n + l.length + 1, 0) + (parts[i].lead || '').length;
    const selStart = start + offset(first);
    const selEnd =
      start +
      offset(lastIdx) +
      (off ? parts[lastIdx].core.length - 2 : stripPairs(parts[lastIdx].core, mark).length + 2);
    return {
      changed: true,
      value: value.slice(0, start) + text + value.slice(end),
      from: start,
      to: end,
      text,
      start: selStart,
      end: selEnd,
    };
  }

  /* The line around a position (used by the editor buttons when nothing is selected). */
  function lineBounds(value, pos) {
    const a = value.lastIndexOf('\n', pos - 1) + 1;
    let z = value.indexOf('\n', pos);
    if (z < 0) z = value.length;
    return [a, z];
  }

  /* Apply to a real textarea. execCommand keeps the browser's undo history and fires the normal input
     event (so saving, dirty-tracking and version editing all see it); setRangeText is the fallback. */
  function apply(ta, mark, opts = {}) {
    let a = ta.selectionStart,
      z = ta.selectionEnd;
    if (a === z && opts.lineIfEmpty) [a, z] = lineBounds(ta.value, a);
    const r = toggle(ta.value, a, z, mark);
    if (!r.changed) return false;
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(r.from, r.to);
    let done = false;
    try {
      done = !!document.execCommand && document.execCommand('insertText', false, r.text);
    } catch (e) {
      done = false;
    }
    if (!done || ta.value !== r.value) {
      ta.value = r.value;
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    }
    ta.setSelectionRange(r.start, r.end);
    return true;
  }

  root.waMark = { toggle, apply, lineBounds };
  if (typeof module !== 'undefined') module.exports = root.waMark;
  if (typeof document === 'undefined') return;

  /* ---- the tiny toolbar under the selection ---- */
  const TARGETS =
    '#focusText, #baseMessageText, .bank-detail textarea, #volMessage, textarea.cr-text, textarea.mb-manual';
  const bar = document.createElement('div');
  bar.id = 'waMarkBar';
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', 'Text formatting');
  bar.hidden = true;
  bar.innerHTML =
    '<button type="button" data-wa-mark="*" aria-label="Bold selected text" title="Bold"><b>B</b></button>' +
    '<button type="button" data-wa-mark="_" aria-label="Italic selected text" title="Italic"><i>I</i></button>' +
    '<button type="button" data-wa-act="copy" aria-label="Copy selected text" title="Copy">Copy</button>' +
    '<button type="button" data-wa-act="cut" aria-label="Cut selected text" title="Cut">Cut</button>' +
    '<button type="button" data-wa-act="paste" aria-label="Paste over selected text" title="Paste">Paste</button>';
  let current = null,
    pointerDown = false,
    frame = 0;

  /* Where a character index sits on screen: a hidden copy of the textarea's text is measured. */
  function pointAt(ta, index) {
    const cs = getComputedStyle(ta),
      mirror = document.createElement('div');
    for (const prop of [
      'boxSizing',
      'width',
      'paddingTop',
      'paddingRight',
      'paddingBottom',
      'paddingLeft',
      'borderTopWidth',
      'borderRightWidth',
      'borderBottomWidth',
      'borderLeftWidth',
      'fontFamily',
      'fontSize',
      'fontWeight',
      'fontStyle',
      'lineHeight',
      'letterSpacing',
      'textTransform',
      'textIndent',
      'tabSize',
      'direction',
      'textAlign',
    ])
      mirror.style[prop] = cs[prop];
    mirror.style.cssText +=
      ';position:fixed;visibility:hidden;top:0;left:-9999px;white-space:pre-wrap;overflow-wrap:break-word;overflow:hidden;height:auto';
    mirror.textContent = ta.value.slice(0, index);
    const mark = document.createElement('span');
    mark.textContent = ta.value.slice(index) || '.';
    mirror.append(mark);
    document.body.append(mirror);
    const box = ta.getBoundingClientRect(),
      m = mirror.getBoundingClientRect(),
      s = mark.getClientRects()[0] || mark.getBoundingClientRect(), // the first line piece: the whole box starts at the left edge when the rest wraps
      line = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.35;
    const point = {
      x: box.left + (s.left - m.left) - ta.scrollLeft,
      bottom: box.top + (s.top - m.top) - ta.scrollTop + Math.min(line, s.height || line),
      line,
    };
    mirror.remove();
    return point;
  }

  function hide() {
    if (!bar.hidden) bar.hidden = true; // only a real change: a same-value write still wakes every page watcher
    current = null;
  }

  function place() {
    frame = 0;
    const ta = document.activeElement;
    if (
      pointerDown ||
      !ta ||
      ta.tagName !== 'TEXTAREA' ||
      !ta.matches(TARGETS) ||
      ta.hidden ||
      ta.disabled ||
      ta.readOnly ||
      ta.selectionStart === ta.selectionEnd ||
      !ta.value.slice(ta.selectionStart, ta.selectionEnd).trim()
    )
      return hide();
    current = ta;
    const end = pointAt(ta, ta.selectionEnd),
      start = pointAt(ta, ta.selectionStart),
      oneLine = Math.abs(start.bottom - end.bottom) < 4,
      vv = window.visualViewport,
      view = {
        left: vv ? vv.offsetLeft : 0,
        top: vv ? vv.offsetTop : 0,
        width: vv ? vv.width : innerWidth,
        height: vv ? vv.height : innerHeight,
      };
    /* A modal dialog makes everything outside it unclickable, so the bar lives inside it while it is open. */
    const host = ta.closest('dialog') || document.body;
    if (bar.parentNode !== host) host.append(bar);
    bar.hidden = false;
    const w = bar.offsetWidth,
      h = bar.offsetHeight,
      anchorX = oneLine ? (start.x + end.x) / 2 : end.x;
    let left = anchorX - w / 2,
      top = end.bottom + 8;
    left = Math.max(view.left + 8, Math.min(left, view.left + view.width - w - 8));
    /* No room below (keyboard or screen edge): sit just above the selection instead of off screen. */
    if (top + h > view.top + view.height - 4)
      top = Math.max(view.top + 4, start.bottom - start.line - h - 6);
    bar.style.left = Math.round(left) + 'px';
    bar.style.top = Math.round(top) + 'px';
    /* If the host has its own transform, fixed positions are relative to it: measure and correct. */
    const got = bar.getBoundingClientRect();
    if (Math.abs(got.left - left) > 1 || Math.abs(got.top - top) > 1) {
      bar.style.left = Math.round(left - (got.left - left)) + 'px';
      bar.style.top = Math.round(top - (got.top - top)) + 'px';
    }
  }

  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(place);
  };

  document.addEventListener('selectionchange', schedule);
  /* Some browsers only report a textarea's selection through select / input, not selectionchange. */
  document.addEventListener('select', schedule, true);
  document.addEventListener('input', schedule, true);
  document.addEventListener('pointerdown', (e) => {
    if (bar.contains(e.target)) return;
    pointerDown = !!e.target.closest?.(TARGETS);
    if (!pointerDown) hide();
    else if (!bar.hidden) bar.hidden = true;
  });
  document.addEventListener('pointerup', () => {
    if (pointerDown) {
      pointerDown = false;
      schedule();
    }
  });
  document.addEventListener('pointercancel', () => {
    pointerDown = false;
    schedule();
  });
  document.addEventListener('keyup', schedule);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !bar.hidden) hide();
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && current && !bar.hidden) {
      const k = e.key.toLowerCase();
      if (k === 'b' || k === 'i') {
        e.preventDefault();
        apply(current, k === 'b' ? '*' : '_');
      }
    }
  });
  document.addEventListener('scroll', schedule, true);
  addEventListener('resize', schedule);
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', schedule);
    window.visualViewport.addEventListener('scroll', schedule);
  }
  document.addEventListener('focusout', (e) => {
    if (e.target === current) setTimeout(() => document.activeElement !== current && hide(), 0);
  });
  /* Pressing the buttons must not take the selection away from the text. */
  bar.addEventListener('pointerdown', (e) => e.preventDefault());
  bar.addEventListener('mousedown', (e) => e.preventDefault());
  /* Copy, Cut and Paste work on the selected text only; Cut and Paste go through the normal input path, so saving,
     Undo and dirty-tracking see them like typing. */
  async function act(ta, name) {
    const a = ta.selectionStart,
      z = ta.selectionEnd,
      picked = ta.value.slice(a, z);
    if (!picked) return;
    const put = (text) => {
      ta.focus({ preventScroll: true });
      ta.setSelectionRange(a, z);
      let ok = false;
      try {
        ok = !!document.execCommand && document.execCommand('insertText', false, text);
      } catch (e) {
        ok = false;
      }
      if (!ok) {
        ta.setRangeText(text, a, z, 'end');
        ta.dispatchEvent(new Event('input', { bubbles: true }));
      }
    };
    try {
      if (name === 'copy' || name === 'cut') {
        await navigator.clipboard.writeText(picked);
        if (name === 'cut') put('');
      } else if (name === 'paste') {
        const text = await navigator.clipboard.readText();
        if (text) put(text);
      }
    } catch (e) {
      /* no clipboard permission: the keys (Ctrl+C / X / V) still work */
    }
  }
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('[data-wa-mark]');
    if (b && current && apply(current, b.dataset.waMark)) return schedule();
    const x = e.target.closest('[data-wa-act]');
    if (x && current) act(current, x.dataset.waAct).then(schedule);
  });
  document.body.append(bar);
})(typeof window !== 'undefined' ? window : globalThis);

/* ---- A message you change as people see it (owner, 2026-12-24: "world class easier edit screen") ----
   No * and _ on the screen: bold is bold, and a "* " line has a bullet. The text stays exactly as it was written; a
   line that cannot be shown this way is shown as typed. Bold, Italic and Remove work on the selected words, or else on
   the line the cursor is in (it is lit). Undo is its own: the same on every phone.
   WaEdit(text, tell): `el` is the editor, tell() is called after every change of the text, the cursor or the focus. */
(() => {
  if (typeof document === 'undefined') return;
  const word = (c) => !!c && /[\p{L}\p{N}\p{M}]/u.test(c);
  const RULE = /^[ \t]*[—–─_-]{3,}[ \t]*$/;
  const AROUND = '(?:\\p{Extended_Pictographic}|\\p{RI}|[\\u{1F3FB}-\\u{1F3FF}\\u200d\\ufe0f\\s])*';
  const HEAD = new RegExp('^' + AROUND, 'u'); // the emoji before the words of a line
  const TAIL = new RegExp(AROUND + '$', 'u'); // and after them
  const SIGNS = '*_~';
  const TAGS = ['strong', 'em', 's'];
  const SIGN = { STRONG: '*', B: '*', EM: '_', I: '_', S: '~', STRIKE: '~', DEL: '~' };
  const make = (tag) => document.createElement(tag);
  const br = () => make('br');

  /* what is on the screen, back to what is typed */
  function typed(node) {
    let out = '';
    for (const n of node.childNodes) {
      if (n.nodeType === 3) out += n.data;
      else if (n.nodeName === 'BR') out += n === node.lastChild ? '' : '\n';
      else {
        const t = typed(n);
        const core = SIGN[n.nodeName] && t.trim();
        out += core ? t.replace(core, () => SIGN[n.nodeName] + core + SIGN[n.nodeName]) : t;
      }
    }
    return out;
  }
  const lineText = (d) => {
    const t = typed(d);
    return t.trim() && d.dataset?.b ? d.dataset.b + ' ' + t : t;
  };
  /* one line as people see it (the same reader as every other screen: format.js) */
  function line(raw) {
    const d = make('div');
    d.dir = 'auto';
    const bullet = /^([*-]) (\s*\S.*)$/.exec(raw);
    if (bullet) d.dataset.b = bullet[1];
    const quote = /^> /.test(raw) ? '> ' : ''; // a quote and `code` keep their signs
    d.innerHTML = window.waFormat(bullet ? bullet[2] : raw.slice(quote.length));
    for (const s of d.querySelectorAll('span')) s.replaceWith(...s.childNodes);
    for (const c of d.querySelectorAll('code')) c.replaceWith('`' + c.textContent + '`');
    d.prepend(quote);
    d.normalize();
    if (lineText(d) !== raw) {
      delete d.dataset.b;
      d.textContent = raw;
    }
    if (!d.firstChild) d.append(br());
    return d;
  }
  /* a line as letters that know if they are bold, italic, struck: [letter, bold, italic, struck] */
  function letters(d) {
    const out = [];
    const walk = document.createTreeWalker(d, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const up = walk.currentNode.parentElement;
      const on = ['strong, b', 'em, i', 's, strike, del'].map((q) => d.contains(up.closest(q)));
      for (const c of walk.currentNode.data.split('')) out.push([c, ...on]);
    }
    return out;
  }
  const words = (ls) => ls.map((l) => l[0]).join('');
  /* and back: the longest style goes outside, so WhatsApp can read the signs */
  function sew(ls) {
    let out = '';
    for (let a = 0; a < ls.length;) {
      let kind = 0;
      let z = a;
      for (const k of [1, 2, 3]) {
        let e = a;
        while (ls[e]?.[k]) e++;
        if (e > z) [z, kind] = [e, k];
      }
      if (kind) {
        const inside = ls.slice(a, z).map((l) => l.map((x, k) => (k === kind ? false : x)));
        out += `<${TAGS[kind - 1]}>${sew(inside)}</${TAGS[kind - 1]}>`;
        a = z;
      } else {
        const c = ls[a++][0];
        out += { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c] || c;
      }
    }
    return out;
  }
  const raw = (ls) => {
    const d = make('div');
    d.innerHTML = sew(ls);
    return typed(d);
  };
  /* WhatsApp shows no bold that starts or ends inside a word: the whole word is bold then */
  function whole(ls) {
    let grown = false;
    for (const k of [1, 2, 3])
      for (let a = 0; a < ls.length; a++) {
        if (!ls[a][k] || !ls[a][0].trim()) continue;
        let z = a + 1; // this run, without the spaces at its end
        for (let i = z; ls[i]?.[k]; i++) if (ls[i][0].trim()) z = i + 1;
        for (let i = a - 1; word(ls[i]?.[0]); i--) ls[i][k] = grown = true;
        for (; word(ls[z]?.[0]); z++) ls[z][k] = grown = true;
        a = z - 1;
      }
    return grown;
  }
  /* signs people would see in WhatsApp: a * or _ at the edge of a word that makes nothing bold or italic */
  function lost(t) {
    if (!/[*_~]/.test(t) || !word(t.match(/[\p{L}\p{N}]/u)?.[0])) return [];
    const at = [];
    for (let i = 0; i < t.length; i++) {
      if (!SIGNS.includes(t[i]) || (word(t[i - 1]) && word(t[i + 1]))) continue;
      if (t[i] === '~' && t.split('~').length < 3) continue; // ~500 is "about 500"
      if (/\d\s$/.test(t.slice(0, i)) && /^\s\d/.test(t.slice(i + 1))) continue; // 5 * 3
      at.push(i);
    }
    return at;
  }

  /* the letters without those signs (and the space they leave at the edge); `spots` are places that move with them */
  function bare(ls, spots = []) {
    const t = words(ls);
    const at = RULE.test(t) ? [] : lost(t);
    const gone = new Set(at);
    const edge = (i, by) => {
      for (; gone.has(i) || t[i] === ' '; i += by) gone.add(i);
    };
    if (gone.has(0)) edge(0, 1);
    if (gone.has(t.length - 1)) edge(t.length - 1, -1);
    return {
      at,
      ls: at.length ? ls.filter((l, i) => !gone.has(i)) : ls,
      spots: spots.map((o) => o - [...gone].filter((i) => i < o).length),
    };
  }
  /* how a line looks (a space is never bold or plain to the eye) */
  const face = (d) =>
    JSON.stringify([d.dataset.b, letters(d).map((l) => (l[0].trim() ? l : l[0]))]);

  window.WaEdit = (start, tell = () => {}) => {
    const el = make('div');
    el.className = 'wa-ed';
    el.contentEditable = 'true';
    el.spellcheck = true;
    el.setAttribute('role', 'textbox');
    el.setAttribute('aria-multiline', 'true');
    const rows = () => [...el.children];
    const draw = (t) => el.replaceChildren(...t.split(/\r\n?|\n/).map(line));
    function text() {
      const out = [];
      let loose = null; // letters outside of every line: the browser did it, settle() puts them in one
      for (const n of el.childNodes) {
        if (n.nodeName === 'DIV' || n.nodeName === 'P') {
          if (loose !== null) out.push(loose);
          loose = null;
          out.push(lineText(n));
        } else loose = (loose || '') + (n.nodeType === 3 ? n.data : typed(n));
      }
      if (loose !== null) out.push(loose);
      return out.join('\n');
    }

    /* ---- the cursor, or the selected words: [line, letter, line, letter] ---- */
    function spot(node, off) {
      if (node === el) {
        const all = el.childNodes;
        if (off < all.length) return [off, 0];
        return [Math.max(0, all.length - 1), all[all.length - 1]?.textContent.length || 0];
      }
      let row = node;
      while (row.parentNode !== el) row = row.parentNode;
      const r = document.createRange();
      r.setStart(row, 0);
      r.setEnd(node, off);
      return [[...el.childNodes].indexOf(row), r.toString().length];
    }
    function where() {
      const s = getSelection();
      if (!s.rangeCount) return null;
      const r = s.getRangeAt(0);
      if (!el.contains(r.startContainer) || !el.contains(r.endContainer)) return null;
      return [...spot(r.startContainer, r.startOffset), ...spot(r.endContainer, r.endOffset)];
    }
    function point(l, o) {
      const row = el.childNodes[Math.min(l, el.childNodes.length - 1)] || el;
      const walk = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
      let n = null;
      while (walk.nextNode()) {
        n = walk.currentNode;
        if (o <= n.length) return [n, o];
        o -= n.length;
      }
      return n ? [n, n.length] : [row, 0];
    }
    const put = (w) => getSelection().setBaseAndExtent(...point(w[0], w[1]), ...point(w[2], w[3]));
    const last = (w) => (w[2] > w[0] && w[3] === 0 ? w[2] - 1 : w[2]); // the last line that is touched
    const one = (w) => w[0] === w[2] && w[1] === w[3];
    const focused = () => document.activeElement === el;

    /* ---- what was there before: a run of typing is one step back ---- */
    let now = { t: '', w: null };
    let past = [];
    let next = [];
    const NEVER = -1e9;
    let typedAt = NEVER; // the last letter of this run, where it is and when it began
    let began = 0;
    let onRow = -1;
    let composing = false;
    let fresh = -1; // the line that is written over lines that were selected: it starts plain
    function changed(own) {
      if (!composing) {
        plainStart();
        settle();
      }
      const t = text();
      const w = where() || now.w;
      if (t !== now.t) {
        const at = performance.now();
        const run = !own && at - typedAt < 1200 && at - began < 6000 && w?.[0] === onRow;
        if (!run) {
          past.push(now);
          began = at;
        }
        typedAt = own ? NEVER : at;
        onRow = w ? w[0] : -1;
        next = [];
        now = { t, w };
      } else now.w = w;
      look();
      tell();
    }
    const step = (from, to) => {
      if (!from.length) return;
      moved();
      to.push(now);
      now = from.pop();
      draw(now.t);
      typedAt = NEVER;
      if (focused()) focus(now.w);
      look();
      tell();
    };
    const undo = () => step(past, next);
    const redo = () => step(next, past);

    /* ---- the lines stay clean: every line its own block, no styles of the browser ---- */
    const messy = (d) =>
      [...d.querySelectorAll('*')].some(
        (n) =>
          n.nodeName !== 'BR' &&
          (!SIGN[n.nodeName] ||
            n.hasAttribute('style') ||
            n.nextSibling?.nodeName === n.nodeName ||
            SIGN[n.parentElement.closest('strong, b, em, i')?.nodeName] === SIGN[n.nodeName]),
      );
    function settle() {
      const w = where();
      let moved = false;
      if (!el.firstChild || [...el.childNodes].some((n) => n.nodeName !== 'DIV')) {
        draw(text());
        moved = true;
      }
      for (const d of el.children) {
        if (d.hasAttribute('style')) d.removeAttribute('style');
        if (!d.querySelector('*:not(br)')) continue;
        const ls = letters(d);
        if (!whole(ls) && !messy(d)) continue;
        d.innerHTML = sew(ls) || '<br>';
        moved = true;
      }
      if (moved && w) put(w);
      reread(w);
    }
    /* signs that were typed by hand: *word* is bold at once, "* " and "- " make a bullet, as in WhatsApp */
    function reread(w) {
      let moved = false;
      rows().forEach((d, i) => {
        const t = d.textContent;
        if (!/[*_~`]/.test(t) && (d.dataset.b || !/^- +\S/.test(t))) return;
        const again = line(lineText(d));
        if (face(again) === face(d)) return;
        const to = again.textContent;
        for (const at of [0, 2]) if (w?.[at] === i) w[at + 1] = follow(t, w[at + 1], to);
        if (again.dataset.b) d.dataset.b = again.dataset.b;
        else delete d.dataset.b;
        d.replaceChildren(...again.childNodes);
        moved = true;
      });
      if (moved && w) put(w);
    }
    /* the cursor stays behind the same letter when signs around it are gone */
    function follow(t, o, to) {
      const sign = (c) => SIGNS.includes(c);
      const count = (x) => [...x].filter((c) => !sign(c)).length;
      const n = count(t.slice(0, o));
      let i = 0;
      for (let k = 0; i < to.length && k < n; i++) if (!sign(to[i])) k++;
      while (i < to.length && sign(to[i]) && i < o) i++;
      return i;
    }
    function plainStart() {
      const w = fresh < 0 ? null : where();
      const d = w && w[0] === fresh && el.children[fresh];
      fresh = -1;
      if (!d) return;
      const ls = letters(d).map((l, i) => (i < w[1] ? [l[0], false, false, false] : l));
      delete d.dataset.b;
      d.innerHTML = sew(ls) || '<br>';
      put(w);
    }
    /* a new line starts plain, also after a bold line or a bullet */
    function plainLine() {
      const w = where();
      const d = w && el.children[w[0]];
      for (const x of [d, d?.previousElementSibling])
        if (x && !x.textContent) {
          delete x.dataset.b;
          x.replaceChildren(br());
        }
      if (d) put(w);
    }

    /* ---- how it looks: the line that is worked on is lit, a sign that would be seen is orange ---- */
    const tint = window.Highlight && CSS.highlights ? new Highlight() : null;
    if (tint) CSS.highlights.set('wa-lost', tint);
    let odd = ''; // those signs
    function look() {
      const w = focused() ? now.w : null;
      tint?.clear();
      odd = '';
      rows().forEach((d, i) => {
        const t = d.textContent;
        const blank = !t.trim();
        const rule = RULE.test(t);
        // a bullet whose words were all taken out waits for the new ones, as long as the cursor is there
        if (blank && d.dataset.b && w?.[0] !== i) delete d.dataset.b;
        d.classList.toggle('gap', blank);
        d.classList.toggle('rule', rule);
        d.classList.toggle('on', !!w && i >= w[0] && i <= last(w) && (!blank || one(w)));
        for (const o of rule ? [] : lost(t)) {
          odd += t[o];
          if (!tint) continue;
          const r = document.createRange();
          r.setStart(...point(i, o));
          r.setEnd(...point(i, o + 1));
          tint.add(r);
        }
      });
    }

    /* ---- the buttons ---- */
    const kind = { b: 1, i: 2 };
    /* the letters a button works on: the selected words (whole words), or the words of the line without its emoji */
    function picked() {
      const w = now.w;
      if (!w) return [];
      const out = [];
      for (let l = w[0]; l <= last(w); l++) {
        const d = el.children[l];
        if (!d) break;
        const { ls, spots } = bare(letters(d), [w[1], w[3]]);
        const t = words(ls);
        let a = HEAD.exec(t)[0].length;
        let z = t.length - TAIL.exec(t)[0].length;
        if (a >= z) [a, z] = [0, t.length];
        if (!one(w)) {
          a = l === w[0] ? spots[0] : a;
          z = l === w[2] ? spots[1] : z;
          while (a > 0 && word(t[a - 1]) && word(t[a])) a--;
          while (z < t.length && word(t[z - 1]) && word(t[z])) z++;
        }
        out.push({ d, ls, a, z, spots });
      }
      return out;
    }
    const seen = (jobs) =>
      jobs.flatMap(({ ls, a, z }) => ls.slice(a, z)).filter((l) => /[\p{L}\p{N}]/u.test(l[0]));
    const COMMAND = { b: 'bold', i: 'italic' };
    const is = (k) => {
      const all = seen(picked());
      if (!all.length) return focused() && document.queryCommandState(COMMAND[k]);
      return all.every((l) => l[kind[k]]);
    };
    function mark(k) {
      moved();
      const jobs = picked();
      const all = seen(jobs);
      if (!all.length) {
        document.execCommand(COMMAND[k]); // an empty line: the words that are typed next
        return tell();
      }
      const w = now.w;
      const on = !all.every((l) => l[kind[k]]);
      for (const { d, ls, a, z } of jobs) {
        const whole = !on && one(w);
        for (let i = whole ? 0 : a; i < (whole ? ls.length : z); i++) ls[i][kind[k]] = on;
        d.innerHTML = sew(ls) || '<br>';
      }
      const end = jobs[w[2] - w[0]]?.spots[1] ?? w[3];
      focus([w[0], jobs[0].spots[0], w[2], end]);
      changed(true);
    }
    /* the lit line goes, with one of the two empty lines around it */
    function cut() {
      moved();
      const w = now.w;
      if (!w) return;
      const all = rows();
      const blank = (i) => !all[i]?.textContent.trim();
      let a = w[0];
      let z = last(w);
      if (!all.slice(a, z + 1).every((d) => !d.textContent.trim()))
        if (blank(a - 1) && blank(z + 1)) {
          if (all[z + 1]) z++;
          else if (a) a--;
        }
      all.slice(a, z + 1).forEach((d) => d.remove());
      if (!el.firstChild) el.append(line(''));
      const at = Math.min(a, el.children.length - 1);
      const end = at < a ? el.children[at].textContent.length : 0;
      focus([at, end, at, end]);
      changed(true);
    }
    /* signs that would be seen: the words between two of them get the style that was meant, and the signs go */
    function mend() {
      moved();
      const w = focused() ? now.w : null;
      for (const d of rows()) {
        const ls = letters(d);
        const t = words(ls);
        const { at } = bare(ls);
        if (!at.length) continue;
        const wordIn = (x) => /[\p{L}\p{N}]/u.test(x);
        const meant = ls.map((l) => [...l]);
        for (const [n, sign] of [...SIGNS].entries()) {
          const p = at.filter((i) => t[i] === sign);
          if (!p.length) continue;
          let [a, z] = [p[0], p.at(-1)];
          if (p.length < 2) {
            const [left, right] = [wordIn(t.slice(0, a)), wordIn(t.slice(a))];
            if (left && right) continue; // nobody can tell which words were meant
            [a, z] = left ? [0, a] : [a, t.length];
          }
          for (let i = a; i < z; i++) meant[i][n + 1] = true;
        }
        d.innerHTML = sew(bare(meant).ls) || '<br>';
      }
      if (w) focus([w[0], 0, w[0], 0]);
      changed(true);
    }
    /* a copied text goes in exactly as it was copied */
    function insert(t) {
      const w = where() || now.w;
      if (!t || !w) return;
      const from = el.children[w[0]];
      const a = letters(from).slice(0, w[1]);
      const z = letters(el.children[w[2]]).slice(w[3]);
      typedAt = NEVER;
      if (!/[\n*_~]/.test(t) && (a.length || z.length))
        return void document.execCommand('insertText', false, t); // a word: like typing it
      const dot = from.dataset.b && (a.length || !/^[*-] |\n/.test(t)); // words into a bullet that was emptied
      const before = (dot ? from.dataset.b + ' ' : '') + raw(a);
      const made = (before + t + raw(z)).split('\n').map(line);
      const tail = words(z).length;
      rows()
        .slice(w[0], w[2] + 1)
        .forEach((d, i) => (i ? d.remove() : d.replaceWith(...made)));
      const l = w[0] + made.length - 1;
      const o = Math.max(0, made.at(-1).textContent.length - tail);
      focus([l, o, l, o]);
      changed(true);
    }

    function focus(w) {
      el.focus({ preventScroll: true });
      put(w || now.w || [0, 0, 0, 0]);
    }
    el.addEventListener('compositionstart', () => (composing = true));
    el.addEventListener('compositionend', () => {
      composing = false;
      setTimeout(() => el.isConnected && !composing && changed(), 0);
    });
    el.addEventListener('beforeinput', (e) => {
      const own = {
        historyUndo: undo,
        historyRedo: redo,
        formatBold: () => mark('b'),
        formatItalic: () => mark('i'),
        insertLineBreak: () => document.execCommand('insertParagraph'),
        formatUnderline: () => {},
        insertFromDrop: () => {},
        deleteByDrag: () => {},
      }[e.inputType];
      const w = where();
      if (own) {
        e.preventDefault();
        own();
      } else if (e.inputType === 'insertText' && /\n/.test(e.data || '')) {
        e.preventDefault(); // the clipboard of the phone's own keyboard types a whole text: it is a paste
        insert(e.data);
      } else if (w && w[2] > w[0] && !w[1]) fresh = w[0];
      else if (e.inputType === 'deleteContentBackward' && w && one(w) && !w[1]) {
        const d = el.children[w[0]];
        if (!d?.dataset.b || composing) return;
        e.preventDefault(); // the bullet goes first, then the line joins the one above
        delete d.dataset.b;
        changed(true);
      }
    });
    el.addEventListener('input', (e) => {
      if (e.inputType === 'insertParagraph') plainLine();
      changed();
    });
    el.addEventListener('keydown', (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      const own = { z: e.shiftKey ? redo : undo, y: redo, b: () => mark('b'), i: () => mark('i') }[
        k
      ];
      if (!own) return;
      e.preventDefault();
      own();
    });
    el.addEventListener('paste', (e) => {
      e.preventDefault();
      let t = e.clipboardData?.getData('text/plain') || '';
      const html = t ? '' : e.clipboardData?.getData('text/html');
      if (html)
        // some apps copy only HTML: its words, a new line for each block
        t = new DOMParser()
          .parseFromString(
            html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h[1-6])>/gi, '</$1>\n'),
            'text/html',
          )
          .body.textContent.replace(/\n{3,}/g, '\n\n')
          .trim();
      insert(t.replace(/\r\n?/g, '\n'));
    });
    /* a copy has the signs too: in WhatsApp, and pasted back here, bold stays bold */
    for (const ev of ['copy', 'cut'])
      el.addEventListener(ev, (e) => {
        const w = where();
        if (!w || one(w)) return;
        const out = [];
        for (let l = w[0]; l <= w[2]; l++) {
          const d = el.children[l];
          const [a, z] = [l === w[0] ? w[1] : 0, l === w[2] ? w[3] : Infinity];
          const t = raw(letters(d).slice(a, z));
          out.push((!a && t.trim() && d.dataset.b ? d.dataset.b + ' ' : '') + t);
        }
        e.preventDefault();
        e.clipboardData.setData('text/plain', out.join('\n'));
        if (ev === 'cut') document.execCommand('delete');
      });
    el.addEventListener('dragstart', (e) => e.preventDefault());
    /* where the cursor is now: the browser says it a moment after a tap, so every button asks first (a fast Bold or
       Remove line would work on the line before) */
    const moved = () => {
      if (!el.isConnected) return void document.removeEventListener('selectionchange', moved);
      const w = where();
      if (!w || composing || String(w) === String(now.w)) return;
      now.w = w;
      look();
      tell();
    };
    document.addEventListener('selectionchange', moved);
    for (const ev of ['focus', 'blur'])
      el.addEventListener(ev, () => {
        now.w = where() || now.w;
        look();
        tell();
      });

    draw(start);
    now.t = text();
    look();
    return {
      el,
      text,
      /* the text to save, also when the phone keyboard is still writing its last word */
      done() {
        settle();
        return text();
      },
      focus,
      undo,
      mark,
      is,
      cut,
      mend,
      focused,
      lost: () => odd,
      can: () => past.length > 0,
      lit: () => !!now.w && !!rows()[now.w[0]],
      /* another text at once (words that were not saved): Undo goes back to the first one */
      set(t) {
        draw(t);
        changed(true);
      },
      /* where the cursor is on the screen */
      caret() {
        const s = getSelection();
        if (!s.rangeCount || !el.contains(s.focusNode)) return null;
        const r = document.createRange();
        r.setStart(s.focusNode, s.focusOffset);
        const box = r.getClientRects()[0];
        return box?.height
          ? box
          : el.childNodes[spot(s.focusNode, s.focusOffset)[0]].getBoundingClientRect();
      },
    };
  };
})();
