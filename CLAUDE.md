# BACH ATTACK!

Single-file three.js trap-defence game. Source is in `source/`; `index.html` at the root is the built game.

- **Per-change checklist:** follow `GEMINI.md` (browser test, safety audit, performance and sim checks, build). It applies to every agent, not only Gemini.
- **Method:** [whiteout-onefile](https://github.com/elcronos/whiteout-onefile). One `index.html` under 2 MB, everything new generated in code, `source/src/sim/` free of three.js and DOM.
- **Improvement plan:** `docs/iteration/PLAYBOOK.md` describes a three-iteration plan based on the review in `docs/iteration/REVIEW.md` and judged by `docs/iteration/CRITERIA.md`. Do not build anything from the review until `docs/iteration/DECISIONS.md` exists and contains Victor's go-ahead line. If `docs/iteration/STATE.json` exists, a run is in progress: read it first.
