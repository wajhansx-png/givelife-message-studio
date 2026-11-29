# Code navigation (owner's rule, forever: saves tokens)

Before reading any code, always use Graphify. Every session, every task:
- No `graphify-out/graph.json` yet (it is git-ignored): `pip install -q graphifyy && graphify update .`
- Find code with `graphify query "<question>"`, `graphify explain "<name>"` or `graphify path "<A>" "<B>"`, then open only the files and lines it names.
- Never scan folders, read whole files or grep the repo to search. grep only for an exact string inside a file Graphify named.
- After editing code: `graphify update .`
The generated `graphify-out/` directory is local development output and is excluded from Git and the production image.
