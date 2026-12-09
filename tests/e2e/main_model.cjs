/* The main Message screen (Rewrite page: Edit, Save base box, Generate, ‹ ›, English / Trigger tools, Test) as a state
   machine (XState, github.com/statelyai/xstate): what each button may do in every state. main_model.spec.cjs walks
   every state this machine can reach (@xstate/graph) on the real page and checks the screen shows what it says.
   Texts are names, not words: S = the saved base, E0 = a typed text, R0 = a rewrite, V = the first wording. */
const { createMachine, assign } = require('xstate');

const MAX_EDITS = 1;
const MAX_REWRITES = 1;
const shown = (c) => c.cur;
/* the Save box opens for any text that is not the saved base (a rewrite, a wording on show, a typed text) */
const unsaved = (c) => c.cur !== c.saved;

const startWrite = (c) => ({
  gen: true,
  items: false, // the fresh 5 replace the old wordings at once
  view: 'base',
  genQ: [...c.genQ, 'live'],
});

const machine = createMachine({
  id: 'mainMessage',
  initial: 'on',
  context: {
    cur: 'S', // the text on the screen
    saved: 'S', // the saved base (the server's copy)
    items: false, // wordings are ready
    view: 'base', // base | v1 (a wording is on show)
    draft: false, // a text a button wrote, not saved
    edits: 0,
    rn: 0, // rewrites started
    rw: null, // the text a rewrite in flight started from
    saving: null, // the text a Save in flight carries
    dlg: 'none', // none | open | saving
    rewriteAtOpen: false, // the box was opened while wordings existed: saving also writes 5 new
    pg: false, // Generate was tapped, waiting for the save before it writes
    gen: false, // wordings are being written
    genQ: [], // writes whose answer has not come: live | stale (the base changed meanwhile)
  },
  states: {
    on: {
      on: {
        EDIT: {
          guard: ({ context: c }) => c.edits < MAX_EDITS && c.dlg === 'none' && c.saving === null,
          actions: assign(({ context: c }) => ({
            cur: 'E' + c.edits,
            edits: c.edits + 1,
            draft: false,
            saving: 'E' + c.edits, // Done saves it as the base
          })),
        },
        REWRITE: {
          guard: ({ context: c }) => c.rw === null && c.dlg === 'none' && c.rn < MAX_REWRITES,
          actions: assign(({ context: c }) => ({ rw: shown(c), rn: c.rn + 1 })),
        },
        REWRITE_DONE: {
          guard: ({ context: c }) => c.rw !== null,
          // a late answer never replaces a text that changed, one under an open Save box, or one a Generate is saving
          actions: assign(({ context: c }) =>
            c.cur === c.rw && c.dlg === 'none' && !c.pg
              ? { cur: 'R' + (c.rn - 1), draft: true, rw: null }
              : { rw: null },
          ),
        },
        OPEN_SAVE: {
          guard: ({ context: c }) => c.dlg === 'none' && c.saving === null && !c.pg,
          actions: assign(({ context: c }) => ({
            dlg: 'open',
            rewriteAtOpen: unsaved(c) && c.items,
          })),
        },
        CANCEL: {
          guard: ({ context: c }) => c.dlg === 'open',
          actions: assign({ dlg: 'none' }),
        },
        CONFIRM: {
          guard: ({ context: c }) => c.dlg === 'open',
          actions: assign(({ context: c }) =>
            unsaved(c) ? { dlg: 'saving', saving: c.cur } : { dlg: 'none' },
          ),
        },
        SAVE_DONE: {
          guard: ({ context: c }) => c.saving !== null,
          actions: assign(({ context: c }) => {
            const again = (c.dlg === 'saving' && c.rewriteAtOpen) || c.pg;
            const base = {
              saved: c.saving,
              saving: null,
              dlg: 'none',
              pg: false,
              rewriteAtOpen: false,
              items: false,
              view: 'base',
              draft: c.cur === c.saving ? false : c.draft,
              gen: false, // a new base ends the batch that was writing from the old one
              genQ: c.genQ.map(() => 'stale'),
            };
            return again ? { ...base, ...startWrite({ ...c, ...base }) } : base;
          }),
        },
        GENERATE: {
          // (a text on screen that differs from the save in flight would queue a second save: not walked here)
          guard: ({ context: c }) =>
            c.dlg === 'none' && !c.gen && !c.pg && !(c.saving !== null && c.cur !== c.saving),
          actions: assign(({ context: c }) => {
            if (c.saving !== null) return { pg: true }; // it waits for the save in flight
            if (unsaved(c)) return { saving: c.cur, pg: true };
            return { ...startWrite(c) };
          }),
        },
        GEN_DONE: {
          guard: ({ context: c }) => c.genQ.length > 0,
          actions: assign(({ context: c }) => {
            const [first, ...rest] = c.genQ;
            return first === 'live' ? { genQ: rest, items: true, gen: false } : { genQ: rest };
          }),
        },
        NEXT: {
          guard: ({ context: c }) => c.dlg === 'none',
          actions: assign(({ context: c }) => step(c)),
        },
      },
    },
  },
});

/* ‹ › : a text a button wrote goes back to the saved message; with no wordings nothing changes; a save still in
   flight is waited for (the old base's wordings never show over the new text) */
function step(c) {
  const none = {};
  if (c.saving !== null) return none;
  if (c.draft) return { cur: c.saved, draft: false, view: 'base' };
  if (!c.items) return none;
  const v1 = c.view === 'base';
  return { view: v1 ? 'v1' : 'base', cur: v1 ? 'V' : c.saved };
}

const EVENTS = [
  { type: 'EDIT' },
  { type: 'REWRITE' },
  { type: 'REWRITE_DONE' },
  { type: 'OPEN_SAVE' },
  { type: 'CANCEL' },
  { type: 'CONFIRM' },
  { type: 'SAVE_DONE' },
  { type: 'GENERATE' },
  { type: 'GEN_DONE' },
  { type: 'NEXT' },
];

/* what Test must send in a state (the spec taps Test at the end of each path): nothing for an unsaved new text */
const testSends = (c) => (c.draft ? 'refused' : c.view === 'v1' ? 'V' : c.saved);
const testAllowed = (c) => c.dlg === 'none' && c.saving === null && !c.pg;

module.exports = { machine, EVENTS, shown, unsaved, testSends, testAllowed, MAX_EDITS };
