/* The Group message step as a state machine (XState, github.com/statelyai/xstate): what each button may do in every
   state. The spec step_model.spec.cjs walks EVERY state this machine can reach (@xstate/graph) on the real page and
   checks that the screen shows exactly what the machine says. Texts are names, not words: S = the saved message,
   E0..E2 = typed texts, R0..R1 = rewrites, V = the first wording the app wrote. */
const { createMachine, assign } = require('xstate');

const MAX_EDITS = 1;
const MAX_REWRITES = 1;
const shown = (c) => (c.view === 'v1' ? 'V' : c.cur);
const changed = (c) => c.cur !== c.saved;
/* the page keeps the text as it was before each change (not twice in a row), the last two */
const remember = (hist, text) =>
  (hist[hist.length - 1] === text ? hist : [...hist, text]).slice(-2);

const machine = createMachine({
  id: 'groupStep',
  initial: 'on',
  context: {
    cur: 'S', // the text in the box
    saved: 'S', // the saved base (the server's copy)
    edits: 0,
    rn: 0, // rewrites that have landed or been dropped
    saving: null, // the text a Save in flight carries
    rw: null, // the text a rewrite in flight started from
    gen: false, // wordings are being written
    versions: false, // wordings are ready
    view: 'base', // base | v1
    hist: [], // what Undo goes back to (last 2)
  },
  states: {
    on: {
      on: {
        EDIT: {
          guard: ({ context: c }) => c.edits < MAX_EDITS && c.view === 'base',
          actions: assign(({ context: c }) => ({
            cur: 'E' + c.edits,
            edits: c.edits + 1,
            hist: remember(c.hist, c.cur),
          })),
        },
        SAVE: {
          guard: ({ context: c }) => changed(c) && c.saving === null && c.view === 'base',
          actions: assign(({ context: c }) => ({ saving: c.cur })),
        },
        SAVE_DONE: {
          guard: ({ context: c }) => c.saving !== null,
          // a save starts the wordings again from the saved text
          actions: assign(({ context: c }) => ({
            saved: c.saving,
            saving: null,
            gen: true,
            versions: false,
            view: 'base',
          })),
        },
        REWRITE: {
          guard: ({ context: c }) => c.rw === null,
          actions: assign(({ context: c }) => ({ rw: shown(c) })),
        },
        REWRITE_DONE: {
          guard: ({ context: c }) => c.rw !== null && c.rn < MAX_REWRITES,
          // a late answer never replaces what is on the screen now
          actions: assign(({ context: c }) =>
            c.rw === shown(c)
              ? {
                  cur: 'R' + c.rn,
                  rn: c.rn + 1,
                  rw: null,
                  view: 'base',
                  hist: remember(c.hist, c.cur),
                }
              : { rn: c.rn + 1, rw: null },
          ),
        },
        UNDO: {
          guard: ({ context: c }) => c.hist.length > 0,
          actions: assign(({ context: c }) => ({
            cur: c.hist[c.hist.length - 1],
            hist: c.hist.slice(0, -1),
            view: 'base',
          })),
        },
        GENERATE: {
          guard: ({ context: c }) =>
            !changed(c) && !c.gen && c.saving === null && c.view === 'base',
          actions: assign({ gen: true, versions: false, view: 'base' }),
        },
        GEN_DONE: {
          guard: ({ context: c }) => c.gen,
          actions: assign({ gen: false, versions: true }),
        },
        NEXT: {
          guard: ({ context: c }) => c.versions && c.view === 'base' && !changed(c),
          actions: assign({ view: 'v1' }),
        },
        PREV: {
          guard: ({ context: c }) => c.view === 'v1',
          actions: assign({ view: 'base' }),
        },
      },
    },
  },
});

const EVENTS = [
  'EDIT',
  'UNDO',
  'SAVE',
  'SAVE_DONE',
  'REWRITE',
  'REWRITE_DONE',
  'GENERATE',
  'GEN_DONE',
  'NEXT',
  'PREV',
].map((type) => ({ type }));
module.exports = { machine, EVENTS, shown, changed };
