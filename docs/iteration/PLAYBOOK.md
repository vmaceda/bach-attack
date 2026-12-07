# BACH ATTACK! — iteration playbook

Instructions for the coding agent working in this repo. Victor starts it with one prompt (see [Kickoff](#kickoff)); the agent does the rest.

There are two parts:

- **Part A is a conversation with Victor.** About an hour. The agent installs two skill sets and then asks Victor about every recommendation in the [review](REVIEW.md). Victor's answers are the decisions of record.
- **Part B runs unattended.** Three iterations of build, test and independent review against the [criteria](CRITERIA.md), implementing only what Victor confirmed.

## Rules that hold throughout

1. **Victor decides.** The review is advice. `docs/iteration/DECISIONS.md` is the only source of what to build. If it is missing, or lacks Victor's final go-ahead line, do not start Part B.
2. **A rejected recommendation stays rejected.** If a later Council review recommends something Victor rejected, or something outside what he approved, write it to `docs/iteration/PARKED.md` for him to read afterwards. Do not build it.
3. **Stay true to the method.** The game follows [whiteout-onefile](https://github.com/elcronos/whiteout-onefile): one `index.html` under 2 MB, three.js r180 bundled by esbuild, everything new generated in code, `sim/` free of three.js and DOM. The guardrails in `CRITERIA.md` are binding.
4. **`GEMINI.md` still applies.** Its per-change checklist (browser test, safety audit, performance and sim checks, build) is run for every change. Where it says to push to `main`, follow the branch decision in `DECISIONS.md` instead.
5. **Don't stop in Part B.** Diagnose errors and carry on. Stop only for a guardrail you would have to break, or a decision that only Victor can make and that blocks everything else. Anything else that needs him goes in `PARKED.md`.
6. **Report honestly.** Failed gates and low scores are written down as they are.

## Part A — with Victor

### A1. Install the skills

Victor runs these once. In a terminal:

```bash
claude plugins install mattpocock-skills
claude plugin marketplace add cgbarlow/campaign-mode
claude plugin install six-animals@campaign-mode-marketplace
claude plugin install campaign-mode@campaign-mode-marketplace
```

Or, inside a Claude Code session:

```
/plugin install mattpocock-skills
/plugin marketplace add cgbarlow/campaign-mode
/plugin install six-animals@campaign-mode-marketplace
/plugin install campaign-mode@campaign-mode-marketplace
```

Then restart Claude Code (or run `/reload-plugins`) so the skills load, and run `/campaign-setup` once in this repo.

If the agent is asked to do the install itself, it runs the terminal commands, then asks Victor to restart the session, because newly installed skills are not available until then.

Check before continuing: the skills `mattpocock-skills:grilling`, `mattpocock-skills:domain-modeling`, `campaign-mode:council` and `six-animals:bear-agent` are all listed. If any is missing, stop and tell Victor which.

Sources: [mattpocock/skills](https://github.com/mattpocock/skills), [cgbarlow/campaign-mode](https://github.com/cgbarlow/campaign-mode), [cgbarlow/simons-six-animals](https://github.com/cgbarlow/simons-six-animals).

### A2. Grill Victor on every recommendation

This is a `grill-with-docs` session from the Matt Pocock skills. That skill can only be started by the user, so either Victor types `/grill-with-docs`, or the agent loads its two halves directly: the `grilling` skill and the `domain-modeling` skill.

Before asking anything, the agent reads `REVIEW.md` and `CRITERIA.md` and checks each finding it is about to raise still holds in the current code. Facts are the agent's job; it never asks Victor something it could look up.

How to ask:

- **Use the `AskUserQuestion` tool for every decision**, not numbered questions in prose. One decision per question, up to four questions per call.
- Put the recommended answer first and mark it "(Recommended)". Always include options to reject and to change it. Victor can also type his own answer.
- Give the evidence in the question itself, in a sentence, so he doesn't have to scroll: for example, "Level 1 is a generated map about 196 m long and pests take 45–80 s to reach you. Make level 1 small?"
- Follow the grilling skill's rounds: ask every question whose prerequisites are settled, then recompute. A question that depends on an unanswered one waits for the next round.
- Don't argue. If Victor rejects something, record it and move on. If his answer raises a new question, ask it.

What to cover, in this order:

1. **Vision.** In Victor's words: what is BACH ATTACK!, who is it for, and what must never change? Record this first; later questions are tested against it.
2. **Each recommendation R1 to R17** in `REVIEW.md`: accept, change or reject. For the ones with options (R6 trap unlocks, R9 level sketch, R12 the Shaman), put the options to him.
3. **The criteria.** Are the seven criteria, their weights and the 80-point bar right? Is anything missing?
4. **Creative calls only Victor can make:**
   - Bazza's name and look: keep, or change?
   - The commentator: keep the recorded clips and change only the on-screen text, replace the clips with synthesised lines, or leave it all alone?
   - Which New Zealand references are welcome, and any that are off limits.
   - How many waves a level should have.
5. **Process:**
   - Where the work goes. Recommended: a `next` branch with a tag per iteration and `main` untouched until Victor has played the result. Alternative: straight to `main`, as `GEMINI.md` does today.
   - Whether the agent may use multi-agent workflows, and any limit on time or spend.
   - Which machine and browser the checks run on (`CHROME_PATH`), and that it has a real GPU.

Write as you go, not at the end:

- **`docs/iteration/DECISIONS.md`** — one entry per decision: ID, the question, Victor's answer in his words, status (`accepted`, `changed`, `rejected`), and what the agent will do as a result.
- **`CONTEXT.md`** at the repo root — the glossary, as the `domain-modeling` skill describes: pest, trap, mount, wave, level, bach, shrapnel, fridge, yeet, and any term that turned out to mean two things.
- **`docs/adr/`** — a short decision record for any choice that is hard to reverse or would surprise a later reader.

### A3. Read it back and get the go-ahead

When no questions are left, show Victor a summary: what will be built in each iteration, what was rejected, and the criteria as agreed. Ask one final question with `AskUserQuestion`: start the unattended build, or change something first.

On "start", append this line to `DECISIONS.md` with the date, and commit:

```
GO-AHEAD: Victor confirmed these decisions on <date>. Part B may start.
```

Part B does not begin without that line.

## Part B — unattended

### B0. Set up

- Create the working branch chosen in `DECISIONS.md`.
- Create `docs/iteration/STATE.json`: current iteration and step, scores so far, gate results, open defects with owners, and the tag of the best build. Update it after every step so a stopped run can resume from it.
- Add a short pointer to this playbook and `STATE.json` in `CLAUDE.md` if one is not already there.
- Sort the accepted recommendations into three backlogs. The default grouping is the one in `REVIEW.md` unless Victor changed it.

### B1. One iteration

Repeat three times. Each iteration is a multi-agent workflow where that helps; see [Workflows](#workflows).

1. **Plan.** Read `STATE.json`, `DECISIONS.md` and this iteration's backlog (plus the defects carried over from the last review). Split the work by file ownership so parallel agents never edit the same file:

   | Owner | Files |
   |---|---|
   | Levels and balance | `source/src/sim/`, `source/src/contracts.js` |
   | HUD and controls | `source/src/hud.js`, `input.js`, `main.js`, `touch.js`, `gamepad.js`, `template.html`, `source/src/ui/` |
   | Look | `source/src/render/scene.js`, `textures.js`, `models.js`, `fx.js`, `post.js` |
   | Words and voice | `source/src/render/view.js`, `commentator.js`, `audio.js`, string tables |
   | Tools and docs | `source/tools/`, `package.json`, `README.md`, `GEMINI.md`, `docs/` |

   An owner who needs a change in someone else's file reports it; the integrator makes it.

2. **Build.** Owners work in parallel. Each follows the `GEMINI.md` checklist for its own change and writes tests first where the `tdd` skill fits (anything in `sim/`).

3. **Integrate.** One agent merges the work, runs `npm run build` and `npm run check`, and fixes what breaks. Loop until all seven gates are green.

4. **Collect evidence.** Run `npm run evidence` to fill `docs/iteration/evidence/iter-N/` as `CRITERIA.md` describes. Run the blind tests (where-is-this, icon test, A/B) as separate subagents that see only what the test allows.

5. **Review.** Run the Council as subagents; see [The review](#the-review). Write `docs/iteration/reviews/iter-N.md`.

6. **Decide what's next.** Every recommendation from the review goes to one of three places: this iteration's fix list if a gate failed, the next iteration's backlog if it is within what Victor approved, or `PARKED.md` if it is not.

7. **Record.** Update `README.md` and any other docs the changes touched. Commit, tag `iter-N`, update `STATE.json`. If the score fell, apply the revert rule in `CRITERIA.md`.

Iteration 1 must also build the measuring tools, because the gates depend on them:

- `tools/playtest.mjs` — a reference bot that drives the real game through `window.__game` (aim, a sensible build order per level, send waves), plus a prompt-following first-timer bot and an idle player
- `tools/metrics.mjs` — level sizes, route lengths, time to first contact, clear rates
- `tools/capture.mjs` — six fixed poses and two random-yaw shots on a real GPU, the HUD at three sizes, and an icon sheet
- `npm run check` and `npm run evidence`

Run the gates once before changing anything and save the result as `evidence/iter-0/`, so there is a measured baseline to compare against.

### The review

Seven subagents, each started fresh. Each is told to load its own skill (`six-animals:bear-agent`, `cat-agent`, `owl-agent`, `puppy-agent`, `rabbit-agent`, `wolf-agent`, `simon-agent`) and is given only `CRITERIA.md`, the evidence pack and read access to the build. They are not given the plan, the builders' notes, earlier reviews or earlier scores.

Each returns, as structured output:

- a mark from 0 to 10 for each of C1–C7, with the evidence it relied on
- a list of defects, each with a severity (blocker, major, minor), the criterion it affects, and where it is
- up to five recommendations

Each animal keeps its own lens (Bear direction, Cat risk, Owl process, Puppy opportunity, Rabbit resources, Wolf balance) but marks all seven criteria. Simon marks too, then writes the synthesis: where the reviewers agree, where they differ, and the prioritised list for the next iteration.

The lead agent computes the score exactly as `CRITERIA.md` defines it and writes the review file: the gate table, the mark table with medians, the total, the defect list and the recommendations with where each one went.

A second check for the final iteration: start the `campaign-mode:dragon-agent` as a subagent with only the criteria and the final build, and ask it whether each criterion is genuinely met. Treat any blocker it finds as a failed gate.

### B2. Finish

After the third iteration:

1. Confirm all seven gates are green on a clean checkout: `cd source && npm ci && npm run build && npm run check`.
2. Open `index.html` in a browser from a plain static server and play one wave by script, with `music/` and `sfx/` present and with them removed.
3. Make sure `README.md` describes the game as it now is. Write a short `SPEC.md` (what the game is, the guardrails, the gates) so the next round of work starts from a written goal.
4. Write `docs/iteration/REPORT.md`: the score and gate table for iterations 0 to 3, what changed, what is left, and everything in `PARKED.md`.
5. Deliver as `DECISIONS.md` says (a pull request from the working branch, or a merge).
6. Tell Victor it is ready, with the score, the tag of the best build, how to run it, and the ten-minute human playtest below.

**Human playtest for Victor.** The bots cannot tell whether it is fun or funny. Play level 1 without touching settings, then levels 2 and 3. Did you find the action straight away? Did you laugh? Did anything need explaining? Could you tell your weapons and traps apart? Anything you would change goes into the next round.

## Workflows

Part B is long and parallel, which is what Claude Code's Workflow tool is for. The kickoff prompt asks for workflows by name, which is the opt-in the tool needs.

- Load the `workflow-authoring` skill before writing a script.
- One workflow per iteration, with phases Plan, Build, Integrate, Evidence, Review. Build fans out to the owners in the table above. Review fans out to the seven reviewers.
- Give every agent prompt its inputs by file path, a clear statement of what it owns, and a structured output schema.
- Start every agent prompt by saying it is one step in an automated build and should not ask the user anything.
- If a workflow stops part-way, resume it; don't start again from scratch. `STATE.json` says where things stand.

Without the Workflow tool, run the same phases with ordinary subagents: parallel for Build and Review, a single agent for Integrate.

## Kickoff

After the pull request is merged and the skills are installed (A1), Victor opens Claude Code in the repo and pastes:

```
Read docs/iteration/PLAYBOOK.md and run Part A with me now: grill me on every
recommendation in docs/iteration/REVIEW.md using AskUserQuestion, and record my
answers in docs/iteration/DECISIONS.md.

When I give the go-ahead, run Part B unattended: use workflows to orchestrate
the three iterations with subagents, review each one against
docs/iteration/CRITERIA.md, and don't stop until the third iteration is
finished, tested and ready to run.
```

To resume a run that stopped:

```
Read docs/iteration/PLAYBOOK.md and docs/iteration/STATE.json and continue Part B
from where it stopped. Use workflows. Don't stop until iteration 3 is finished.
```

For a long run without permission prompts, Victor can start Claude Code in a mode that pre-approves edits and shell commands in this repo. That is his choice to make on his own machine.

## Using a different agent

The playbook is written for Claude Code, because the Council and Workflow tools live there. With Gemini CLI or another agent:

- Install the Matt Pocock skills with `npx skills@latest add mattpocock/skills`.
- Clone `cgbarlow/campaign-mode` and `cgbarlow/simons-six-animals` and point the agent at the skill files in each repo's `skills/` folder.
- Ask the questions in Part A one at a time in plain text.
- Run the build owners and reviewers as separate sessions, or one after another, keeping the reviewers blind to the build notes.
