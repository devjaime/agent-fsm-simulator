# Citripio Lab: architecture

Citripio turns a human request into an agent-ready prompt. It asks about what is missing, keeps inferences apart from facts, and lets a person decide.

## Layers

```
src/domain/citripio/       pure TypeScript: no React, no DOM
  types.ts, schema.ts      canonical IntentSpecification and its JSON Schema validator
  fsm.ts                   state machine, limits, log and replay
  heuristics.ts, lexicon.ts, text.ts   offline engine (rules, ES and EN)
  spec.ts                  questions, answers, edits, blockers
  compile.ts               deterministic compiler (4 modes) and validation
  exporters.ts, package.ts, zip.ts, yaml.ts   ten targets and the ZIP package
  compare.ts, quality.ts, diff.ts      A/B in the simulator engine, checklist, diff
  privacy.ts, history.ts   credential detection, anonymizer, opt-in local history
  providers/               AIProvider contract, HTTP adapters, registry
  session.ts               one intent from text to package; the UI subscribes to it
src/app/lab/               React panels, loaded on demand
scripts/citripio-companion/   optional local bridge to Codex
```

## Decisions

- **The interpreter and the target are independent.** `AIProvider` produces an `IntentSpecification`. A `HarnessExporter` turns it into files. Neither knows about the other.
- **Facts and inferences never mix.** The plain lists of a specification hold only what the user stated or accepted. A model has to quote the user to claim a statement. If the quote is not in the input, the point becomes a suggestion to confirm.
- **The same rules judge every engine.** A provider never validates its own prompt. "Validated" means that the intent was confirmed, nothing blocking is open, and no requirement was lost. It does not predict success.
- **Every step is a declared transition.** An undeclared one throws. Question rounds, retries and regenerations have limits the user can change. The log stores state names, never text.
- **What you preview is what is sent.** `session.outgoing()` builds the preview with the function that prepares the call.
- **No new dependencies.** ZIP, YAML output, schema validation and diff are small modules with tests.

## State machine

```
IDLE → INPUT_RECEIVED → INTENT_EXTRACTION → CONTEXT_ANALYSIS → AMBIGUITY_DETECTION
AMBIGUITY_DETECTION → CLARIFICATION_REQUIRED → CONTEXT_ANALYSIS   (one round of questions)
AMBIGUITY_DETECTION → HUMAN_REVIEW → PROMPT_COMPILATION → VALIDATION
VALIDATION → READY_TO_EXPORT (valid) | HUMAN_REVIEW (blocked)
READY_TO_EXPORT ⇄ SIMULATION, READY_TO_EXPORT → EXPORTED
```

`ERROR` and `CANCELLED` can be reached from the working states. An incomplete draft can be exported, and it is marked as such.

## Changes to the simulator

- `Scenario.promptTokens` (optional) adds the size of a prompt to the starting context. The built-in missions do not set it, so their results are the same.
- `FsmView` accepts any diagram definition. The agent diagram is the default.
- `App` has two sections, the simulator and the lab (`#citripio`). The simulator pauses and ignores its shortcuts while the lab is open.

## The comparison

A is the original text and B the compiled prompt. Both run on the same built-in workload with the same seeds. **The engine does not read the prompt**, so the simulated numbers depend only on its size and on one optional hypothesis, the extra failure risk per open question, which starts at 0. The table labels each number as counted, estimate, simulated or real execution. Citripio runs no real execution, so that row is always "Not available".

## Citripio Intent Package v1

An experimental format of this project, not an industry standard. The ZIP always has `manifest.json`, `intent.json` and `PROMPT.md`, which is enough to import it back. `PROMPT.md` is for one task, `SKILL.md` for reuse, and `intent.json` for programs. Skills and project files (`CLAUDE.md`, `AGENTS.md`…) start unselected because they affect later sessions. Citripio never writes into your project.
