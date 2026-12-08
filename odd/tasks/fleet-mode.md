# Fleet mode

Objective: simulate hundreds to ~1000 delegated agents fed from a task table (simulated DB), so real-world fleet configurations can be tested.
Branch: feat/react-ui · Delivery: ask-on-risk · Test runner: vitest.

## Specs

- S1 — Fleet engine: a task table (pending → claimed → checking → merged / reverted / dead) with declared transitions; one fresh agent per claimed task running the shared agent FSM; the run ends when every task is terminal.
- S2 — Configurable fleet harness: dispatcher (code queue vs LLM orchestrator), concurrency, atomic claim vs naive read-then-update (duplicates), lease timeout (crashed agents), max attempts / dead letter (poison tasks), backoff vs naive retry under a provider rate limit, checks gate (none / prose rule / lint rule) and CI tests.
- S3 — Three scenarios, quoted from the user's request "son escenarios para la máquina de estado … que realmente se pueda probar diferentes configuraciones y diferentes tareas del mundo real":
  - "Release fuzz swarm" (inspired by the release-triggered fuzzing agents in Lauren Tan's talk).
  - "One correction, one check" (prose rule vs lint rule for a recurring mistake).
  - "1000 tasks in the database" (the user's case: "como ocupo 1000 agentes delegados en la base de datos").
- S4 — UI: grid of tasks colored by status / agent state, task-status chart, DB counters, task inspector with the agent FSM, fleet outcome and benchmark, EN/ES.
- S5 — Measure performance at 1000 agents and report whether Rust/WASM is warranted.

## Tasks

| ID | Specs | Route | Status | Commit |
|---|---|---|---|---|
| T1 | S1, S2 | inline | done (RED: module missing → GREEN 9/9) | see L4 |
| T2 | S3 | inline | done (calibrated, L5) | see L4 |
| T3 | S1–S3 tests | inline | done (25 passed) | see L4 |
| T4 | S4 | inline | done (tsc, 25 tests, build, browser EN/ES) | ae57b0e |
| T5 | S5 | inline | done (L6) | ae57b0e |

## Log

- L1 (user, 2026-12-07): "si igual revisa estos videos por ejemplo el caso de grokbot como ocupo 1000 agentes delegados en la base de datos. https://www.youtube.com/watch?v=O_zcc6Xl12g" · "son escenerios para la maquina de estado que se ve muy bien y me gustan aparte que realmente se pueda probar diferentes configuraciones y diferentes tareas del mundo real" · "Sí, avanzá".
- L2: Talk facts used (ai.engineer talk page): cloud agents can scale to hundreds or thousands; release-triggered fuzzing opens auto-merged fix PRs; "one correction, one check"; ~0.5% revert rate. No database design in the talk: the DB queue is our own model.
- L3: No writer delegation: one coherent unit, parent writes inline.
- L4: Engine + scenarios + tests committed as one work unit (fleet.ts, fleet.test.ts, fleet-calibrate.test.ts).
- L5: Calibration (3 seeds): naive setups fail every model (low delivery, budget or time limit); a well-run fleet succeeds. db-1000 well-run with Sonnet: 1000 tasks in ~1300 sim-s, $159, 97% delivered, ~1.5% reverts. Revert goals set to 5% (release-fuzz) and 2% (one-check).
- L6 (S5 evidence): one 1000-agent run takes 18 ms in TS; the worst case (1.2M HTTP 429s) took 4.6 s with an O(n) window and 46 ms after switching to a ring buffer. Rust/WASM still not warranted.
- L7: UI committed as one work unit: App renders solo or fleet runs through a generic `useRunner`; fleet grid, chart, task inspector, outcome and benchmark. Browser check on db-1000: naive setup fails (budget exhausted, 93% delivered, 6% reverts); well-run (queue, atomic, lease, 3 attempts, backoff, lint, 150 workers) delivers 97% at 2% reverts in 1324 s for $150.95 (cost star needs a cheaper worker model). Fixed a doubled "≤" in fleet goal labels.
