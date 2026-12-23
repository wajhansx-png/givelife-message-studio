# Handoff for another Claude: what was done, and the owner's taste

Read this first, then `CLAUDE.md` (the rules there are law). Last updated 2026-12-02.
Live site: https://129-225-68-143.sslip.io (Oracle). Repo: `wajhansx-png/givelife-message-studio`. Dev branch: `claude/relaxed-cerf-q9pqoa`.

## 1. Who the owner is and how to talk to them

- A charity-app owner, not a coder. Wants **extremely easy, short English**. Replies must be short. They interrupt often ("Push fast", "Pushed?", "Live now?"): never go quiet for long, say in a few words what you are doing.
- They test on a real phone and on a 1920x1080 desktop and send screenshots. Take every screenshot literally: fix exactly what it shows, from the root, then check the whole flow, not just that spot.
- They get tired of repeated fixing ("I am further tired of fixing app"). Think like a **brand-new person**: build a case yourself, click every button, and fix what confuses you before they see it.
- They say "decide yourself". Do not ask design questions. Show a **mock first for any new screen** (the `/design` skill and the Design artifact), get a "Yes build it", then build and push.
- Do not do extra work they did not ask for. Remove things that are not needed ("if something is extra remove").

## 2. The owner's design taste (short list; the full list is in Appendix A and B at the bottom)

- **Apple iPhone Human Interface Guidelines, minimal.** Fewest things on screen. Grouped inset lists (#1c1c1e rows, #38383a lines), small section headers with an explaining footer, segmented control for 2-3 choices, toggles on the right, drag handle (three lines) at the far right, action sheet for Replace / Remove (Remove red, then Cancel), 44px tap targets, dark colours, one tint (#0a84ff, main button #0066e0 with white text).
- **Icons first**, with a short word. An icon alone only where it cannot be misread. One Back per screen. No glow or box-shadow under buttons.
- **Thumb zone.** Often-used buttons sit low. The comfy spot is middle-right (about 55-80% of the width). The last ~15% at the right edge is hard to reach: keep common taps off it. The most-used button is the biggest and lowest. **Back sits on the right** (right thumb). On desktop the approved mock has Back then Next, both bottom right.
- **A reaction for every action** where the finger is: pressed state, "Copied", "✓ Saved", "Writing…" with the message dimmed, new text fades in. Never only in a status line (hidden on a phone). A note never covers buttons.
- **One colour for steps.** Step bars/dots are one white bar, not many colours. Steps must be easy to measure ("Step 2 of 5", an "All steps" button).
- **No scrolling.** Every step must fit the screen with no scroll (phone and desktop). Reading text on a phone is 16px or more; the WhatsApp-style message preview is "mini read" (12.5px phone, 14px computer, never under 11px, blank line = 5px gap).
- One clear main action per screen (big blue **Next**). Others are quiet. Text is plain: "Looks good · Next", "Save & Next", "Write a new one", "Skip this step".
- Check no button is **missing or extra**. Every tool the owner uses must be on the screen they use it (Trigger, Style fix, English, Urdu+Eng, Undo, Edit, Test, Paste, New).
- Desktop: left step list + one centred column; hover is quiet; mouse/keyboard friendly; same rules as phone.
- Every layout change is checked at many sizes (280-1920) for overlap, cut words, contrast, thumb zone.

## 3. Workflow rules (from the owner, always)

1. **graphify first** (RULE #1 in `CLAUDE.md`): `graphify query "<question>"` / `graphify explain` before reading code; `graphify update .` after editing code. New session: `pip install -q graphifyy && graphify update .`.
2. Work on the dev branch. Ship = PR → all 8 online CI checks green → squash-merge → reset the dev branch to `origin/main` → verify live by comparing a served file (CRLF stripped) with main (`new-ui.css` is served with prefixes expanded, so grep a unique marker). Before committing: `git checkout -q data/studio_state.sqlite`.
3. Run prettier on js/cjs/css and `ruff format` on python before pushing. A Stop hook demands that unpushed work goes to the dev branch. Never force-push over another session's commits (merge instead). Do not open a PR unless asked.
4. Use background commands + a monitor for long test runs. Never put private details in outside requests.

## 4. What was built in this session (all live on main unless marked)

> 2026-12-23: the 5 steps, the message steps and Build message described here are gone. Case setup (one page: Paste message, Add poster, Done; `case-setup.js`, `case_setup.py`) replaced them: see "CASE SETUP" in `CLAUDE.md`.

**Case setup: 5 clear steps** (`case-run.js`, `new-ui.css`, `responsive.css`): Step 1 Amount, 2 Photo/Poster, 3 Group message, 4 Donor message, 5 Volunteers (optional). Each step: "Step N of 5" + **All steps** button, one white bar, one plain hint line, one big Next, Back on the right. **Case ready** screen at the end ("The case is ready" / "Almost ready" with what is missing), then "Choose where to send". Money screen removed. The second Build row on the Case page removed.

**Message steps (Group and Donor)**: the message is shown as in WhatsApp. Under it: rewrite row **English · Urdu+Eng · Trigger · Style fix**, then tools row **Undo · Edit · Test · Paste · New**. Big **Looks good · Next**; after a change it says **Save & Next** (saves, checks rules, goes on; a warning first, second tap "Next anyway"). **Done** only closes the editor; **Save base / Save & Next** saves. **Back** asks "Leave?" before dropping unsaved text. **Undo** history (`remember`/`history`). A saved base shows on every screen (`message-base-saved` event + localStorage `givelife-base-saved`). Edit mode is keyboard-aware (Clear · Paste · Done). Volunteers: Finish or Skip this step.

**One-tap Paste**: reads the clipboard, puts the text in exactly as copied, saves it, then shows Undo for 6 s (`focus-editor.js` `#focusPaste`; case steps too).

**Build message (New)**: 3 steps (Who needs help? · What is wrong? · Pick the first line), live WhatsApp preview, language + Group/Donor choice, amount/donor counts/verse/payment lines never typed by hand.

**Message generation hardened from the root** (the owner's complaint: rewrites dropped medical facts, added "gift", invented facts, broke bullets/payment/Reply Done):
- `quality.py` (`fact_words`, `lost_facts`, `keep_rule`, `taste_problems`), `dm_variants.py` (`validate`, `fact_problem`, `repair`, `hook_line`, `_PAYMENT`, `_SAME_FACT`), `focus_bank.py` (`reject_reason`, `verified_items`), `message_styles.py`, `style_fix.py` (`fix(text, left, saved, kind)`; never joins bullets, keeps already-styled lines, keeps payment block).
- Rules every writer follows: case facts (disease names, tests, treatment, body parts, months, amounts) survive; payment/signature/Reply Done/Quran verse lines never change; no never-words, no "gift", no invented facts, no fancy words; Roman Urdu not allowed in an English line; Urdu+English keeps a donor greeting and makes the hook Urdu.
- Stress tests: `tests/test_injections.py`, `tests/test_injections_all.py` (17 message kinds x tools x 16 injected errors, 3000 random corruptions per run), plus `tests/test_focus_bank.py`, `tests/test_message_styles.py`, `tests/test_build_message.py`.
- Browser tests (Playwright): `case_setup.spec.cjs`, `case_setup_more.spec.cjs`, `case_setup_fit.spec.cjs`, `case_run.spec.cjs`, `paste.spec.cjs`, `reader_actions.spec.cjs`. Last full run: 52 Case + 18 others pass; online CI 8/8 green; PR #372 merged and live.

## 5. Where things live

- `case-run.js`: the Case page (sending plan, Needs you, Settings, Tools; `openSheet`). `case-setup.js` / `case_setup.py`: making and changing a case.
- `new-ui.css` (`.UI2 dialog.case-sheet …`) and `responsive.css` (10-id prefix `html body.ui2:not(#a)…:not(#j)`; layout fixes per width band).
- Poster step (Step 2): markup in `donors.js` (~line 590, `posterDialog`: title, `.poster-first` with `.poster-frame` image, text-goes-with toggle, extras list, `.donor-form-actions`); styles `new-ui.css` ~7760-8000 and `responsive.css` ~12170-12230.
- Main message page: `focus-editor.js`, `new-ui.js`. Server: `server.py`, `case_run.py`.
- Design canvas (private artifact, type Design): https://claude.ai/artifact/CpmXVKzW9x8H3ioj3JP9Fc — boards `project/*.dc.html` + `project/canvas.json` (Main, Step1-5, CaseReady, AllSteps, EditMessage, BuildQ1-3, Step3GroupDesktop). Read it with the Artifact `read` action before changing it; the owner has hand-edited some boards.

## 6. Open work, in priority order

1. **BUG, desktop (owner's last screenshot, 1920x1080):** on Step 2 the poster is shown full size (about 400x800), so the page **scrolls**. The owner said "I don't want scroll". Cause: the poster dialog is one column with `overflow-y: auto` and the image is not limited in height (`new-ui.css` ~7760 and ~7963 "scrolls when the screen is short"). Planned fix: on desktop (>=900px) make Step 2 **two columns with no scroll**: left = the poster image fitted to the free height (`max-height`, `object-fit: contain`) with "Change photo" under it; right = "Message text goes with Photo | Video" and the "Then, in this order" file list; header on top; Back + Next bottom right. Also stop the phone Step 2 scrolling (small photo, big "Tap to add a photo" area when empty, per the Step2Photo mock).
2. **Desktop design, every click screen** (owner's last request, "each click screen so no errors"): design first, show, get "Yes build it". Boards to make at 1440x900 with the left step list (300px) + centred column: Step 1 Amount, Step 2 Photo (with photo, empty, file action sheet Replace/Remove/Cancel, "see bigger" view), Step 3 Group (exists), Step 4 Donor (Save & Next + GIKI question row), Step 5 Volunteers, Case ready, Edit message, Build message 1-3, and a click map listing what every button does. On desktop the left list replaces the "All steps" button. Check each at 1440x900 and 1366x768 for no scroll.
3. Case home screen redesign (rows = name + switch, "Set up this case · N of 5 done" with a big Continue at the bottom, Tools/Settings icons at top) — designed, not built.
4. Step 1 (big "Rs." input) and Step 2 (big "Tap to add a photo") details from the mocks are only partly built.
5. "My style" Build message option (the owner's Aon sample layout; they answered "make as I write simple") — never built.
6. Offered, unanswered: make the main message page's Done only close the editor (like the Case steps), and simplify the Sending-plan rows to name + switch.
7. One-person-team graph/PDFs (`docs/team/GiveLife-Team.pdf`, `GiveLife-Jobs.pdf`) and the artifact page https://claude.ai/artifact/FPje79uTFd7sMsGs7PkPKc await the owner's "use this".
8. `CLAUDE.md` "CASE PAGE" paragraphs ("Prepare case, full screen", "Clear steps for a new person", "Fewer steps") still describe older layouts: update them to the 5-step design above (Step N of 5 · All steps, Undo·Edit·Test·Paste·New, Done vs Save & Next, Back asks Leave, Case ready, 3-step Build message).

## 7. Checklist before you tell the owner "done"

- Open the real page at phone (390x844, 360x740) and desktop (1440x900, 1920x1080, 1366x768) and click every button on the screen you changed; no scroll, no overlap, no cut words, nothing missing or extra.
- Run the relevant Python and Playwright tests once; push; wait for 8/8 CI; merge; verify live by file comparison; then send a short message in plain English saying what changed and what is still not built.

## Appendix A: every design rule, copied word for word from CLAUDE.md

(Headings below are the same as in CLAUDE.md. The CASE PAGE section there has more layout rules for the Case page; parts of it are older than the 5-step design above, so the design above wins where they differ.)

### RESPONSIVE UI RULES
- Layout fixes go in `responsive.css` (loaded last), one rule block per width band: <=299, <=359, <=380, <=899, >=900.
- Before finishing any UI change run `python tests/responsive_dashboard.py` (needs `tests/preview_fake.py --port 3003`), open `/dash`, press "Find errors": every screen and width must show no errors.

### DESIGN TASTE (owner's rules; from GiveLife_UIUX_Visual_Only_Dark_FIXED.pdf + owner requests)
- Do not ask the owner design questions: decide what is best and do it. For a new screen, show a mock image first.
- Always follow Apple's iPhone Human Interface Guidelines with the fewest things on screen (owner, 2026-11-29): grouped inset lists with a small section header and an explaining footer, a segmented control for 2–3 choices, toggles on the right, the ≡ reorder handle at the far right (drag to reorder; never ↑ buttons), an action sheet for Replace / Remove (Remove in red, then Cancel), tinted text buttons inside lists, 44px targets, dark grouped colors (#1c1c1e rows, #38383a lines, #0a84ff tint).
- Second design reference: Meta's Astryx design specs (github.com/meta/astryx, `docs/design/*.md`; React, so rules only, never its code): one main action per group; spacing before boxes; busy states never shift layout and never rely on color alone; reorder starts from a ≡ handle, the moved row is never raised (no shadow), neighbours shift only past the midpoint, the order commits once on drop, Reduce Motion = no travel; phone reading text is 16px or more; icon glyph and tap target are separate (44px target).
- Phone: every often-used button sits in the bottom third (thumb zone); the most used is the biggest and lowest. Back in right-thumb reach.
- Main Message screen = 5 buttons (owner: "so much buttons"): Rewrite and ‹ 2/6 › (44px; phone: under the message, just above Test group, ‹ › end at ~76% width (the owner's resting-thumb spot; › where the thumb rests), Rewrite left of it; tablet/computer: inside the message bottom right), Test group · Timer & groups (one button opens other groups + Timer), Send to GiveLife. Rewrite (or the message) opens the message page with every tool (Generate, English, Urdu + English, Trigger, Style fix, Copy, Edit, Save base, ⋯). Phone/tablet: Giki 1 · Giki 2 are the last rows of More (computer: left menu).
- Simple, icons first (owner, 2026-11-29: "icons are far better than text where necessary"): an icon with a short word; an icon alone where it cannot be misread (‹ ›, ≡ drag, bin = remove), always with its name for screen readers. One Back per screen. No glow or box-shadow under buttons.
- Every action shows a reaction where the finger is (owner rule; apply wherever you find a missing one): pressed state, Copy -> "Copied", Save -> "✓ Saved", writing -> "Writing…" + the message dims, new text fades or slides in. Never only in the status line (hidden on a phone). Changes ease (0.2-0.3s); nothing jumps. A note never covers buttons (top of screen, taps pass through); a sheet has a Done; a reaction shows when the action really happened (e.g. ✓ Saved after the confirm box).
- Thumb: the most comfortable spot is the middle-right (about 55-80% of the width, low). The last ~15% at the right edge needs a bent thumb: keep often-used taps off it.
- Phone bottom bar: one floating bar, Notes, Message, Donors, Chat, More (icon above each word, labels 11px); no Giki row. More is one list: Settings · Report · Reply, then the case rows, then Giki 1 · Giki 2 at the bottom (thumb).
- Desktop left menu: Message, Case, Giki 1, Giki 2, Donors, Thank donors, Chat, Report, Notes, Settings, More; it stays beside Case, Donors, Chat, Report (Notes covers it).
- Main screen text is mini read too (12.5px phone, 14px computer, down to 11px; blank line = 5px gap, ——— = short rule; message sits low). No box behind the send buttons or the bottom bar: only buttons have a background.
- Message page text: mini read (owner: "read in one look, eyes should not go down and down"): always the full message, 11–11.5px, a blank line is a 5px gap and a ——— line a short thin rule (`focus-editor.js` `shown()`); Copy / Send use the exact text. No scroll; on the phone a short message sits in the middle of its card.
- Send buttons one line each, same height (phone/tablet 50px, computer 46px; Apple: style, not size, marks the main one), 12px apart; Send to GiveLife is the only blue (#0066e0, white text passes contrast) and the lowest on a phone. Other groups and Timer behind the one Timer & groups click.
- ⋯ More (message page) is one short list: Case message (Change), then the files as 1st / 2nd / 3rd (tick, Change, ≡ drag to reorder; the order is saved and groups and DMs follow it), then Manual messages. No Case page, Generate, Save Base, Next version or Replace in it (they are on the screen already). While the message loads: a calm card, never a strip or a blank screen.
- Editing: one big green Done (with its word) under the text, no ×; Done keeps the text exactly as pasted and saves it as the base. Each rewrite button works on its own: English / Urdu + English always write that language plain; Trigger is a one-shot action that rewrites the message on screen in place (same lines, facts, verse, payment; much harder and more urgent) in ITS language, and nothing stays triggered. The button in use says Writing…, and a failed write shows a note (the status line is hidden on a phone). After Done the text is measured again for the full screen (never left tiny). Generate first makes the message on screen the base.
- Minimal message page (Apple style, inside the message at the bottom): one dark capsule [Copy · Edit · Save · More] (icon + 11px word, 48×50), 12px, then the ‹ 3/5 › capsule (50px, hairline dividers, right after the tools, not at the edge). A new, unsaved text: the middle is a white inset "Save" capsule; tap = save, "✓ Saved" for a moment; the message sits low; under it one quiet bar English · Urdu+Eng · Trigger · Style fix, then Generate (blue) · Test · Back, one height.
- Show money left, tap to change. Auto ON/OFF easy to see without hiding the message.
- Tablet (600–899): tab bar at the top (iPad), message and send buttons side by side, send buttons on the right and low. Desktop: one quiet column, the message then one line Timer & groups · Test group · Send to GiveLife (right end); the line never moves. Computer only (owner picks): versions row Base · 1 · 2 … above the message (language under each, green dot = already sent to GiveLife via `/focus-bank` `sent`; ← → keys; no ‹ › there), "Sends in this order" tiles under the send line, Today (sent times, scheduled) beside the message at >=1280 or one line under it. Send to GiveLife waits 5 s with Undo (every width); a rewrite's new words glow 2 s. Every layout change is checked at 13 sizes (280–1920) for size, 12px gaps, overlap, cut words, contrast, thumb zone and mouse time.



## Appendix B: rules the owner added in this session (said in chat, not all in CLAUDE.md yet)

- Steps must be clear to a brand-new person: "Step N of 5", an All steps button, one plain line, one big Next, Back. One colour (a white bar), never many colours.
- Next and Back steps on every step, and Undo in the message tools.
- Every tool the owner uses is on the screen they use it, in thumb reach: English, Urdu+Eng, Trigger, Style fix, then Undo, Edit, Test, Paste, New. Check for any button missing or extra, and remove what is extra.
- Done and Save base are different: Done only closes the editor, Save base / Save & Next saves. A saved base shows on every screen at once. Back asks before dropping unsaved text.
- Editing with the keyboard open must be easy: Clear, Paste, Done stay visible above the keyboard.
- One tap to paste a copied message (no Edit, paste, Done).
- No scrolling in any step (phone or desktop). Desktop: step list on the left, one centred column, Back then Next at the bottom right. The All steps button is not needed on desktop because the list is always visible.
- Design every screen first (what each click shows), show it, wait for "Yes build it", then build and push fast. Then verify the real page before saying done.
- Message wording rules (taste): easy short English, no "gift", no invented facts, case facts (disease names, tests, amounts, months) always kept, payment lines / signature / Reply Done / Quran verse never changed, bullets kept, bold/italic markers kept.
