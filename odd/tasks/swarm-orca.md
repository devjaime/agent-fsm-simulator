# Swarm and Orca modes

Objective: add two new simulation modes, an agent swarm (no orchestrator, shared substrate, graph DB, agent chat) and Orca-style parallel agents in git worktrees, both animated.
Branch: feat/swarm-orca · Delivery: single-pr (merge to main is the user's call) · Test runner: vitest.

## Specs

- S1 — Swarm engine. A seeded attack-surface graph of a pre-production target, with hidden vulnerabilities. Some are "obvious" for their node type; others are not. Some are chained: they need an artifact, such as a valid user ID, found on another node. Two topologies:
  - Classic orchestrator + specialized agents, each with its own skills. The orchestrator reads every report. Specialists only test their own category, which is the bias.
  - Swarm of "agentes idénticos, sin orquestador, con un sustrato compartido y un chat entre agentes" (video description). Every agent runs the shared agent FSM.
- S2 — Swarm settings:
  - Topology: orchestrator / swarm.
  - Swarm size.
  - Substrate: "cada uno antes de hacer nada revisa en el sustrato para ver si hay alguien que está ya haciendo eso". Without it, agents duplicate work.
  - Shared graph DB: "una base de datos compartida donde cada vez que encuentran algo lo van almacenando". Without it, each agent only knows its own map.
  - Agent chat: agents ask for missing information, e.g. "necesita un ID de usuario válido", and stuck agents get ideas.
  - Leaders (second version): "algunos agentes van a tener cierto liderazgo … el resto del enjambre puede decidir si lo descarta como líder".
- S3 — Two swarm scenarios with naive setups and lessons:
  - "Specialists vs identical agents" (bias).
  - "Swarm without a substrate" (coordination without an orchestrator).
- S4 — Orca engine. One git worktree per task, sharing one `.git`. Each worktree goes through a declared lifecycle: Create → Setup (`scripts.setup`) → Work → Review → CI/PR → Merge → Archive, with conflicts, rework after review notes, and discard for best-of-N losers. Agents run the shared agent FSM.
- S5 — Orca settings:
  - Worktrees vs one shared folder ("dos agentes en una carpeta se pisan").
  - `setupAgentStartupPolicy`: start-immediately / wait-for-setup.
  - `worktree.sharedDirectories` (disk use and setup time).
  - Split along real code boundaries vs overlapping files (merge conflicts).
  - Best of N.
  - Coordinator that sleeps until `worker_done` vs polling.
  - Careful review vs rubber-stamp ("si no revisás bien los diffs de un agente, cinco no van a ayudar").
  - Permission mode Manual vs Yolo (Orca's permissive default).
- S6 — Three Orca scenarios from the user's post (jaimehernandez.dev/blog/2026-12-13-orca-flota-agentes-worktrees):
  - "Feature split three ways" (api-endpoint, ui-form, e2e-tests).
  - "Best of N" (same bug, two agents, keep the better diff).
  - "Checkout QA with a coordinator" (pricing, coupons, payments, emails).
- S7 — UI integration for both modes:
  - Scenario picker groups.
  - Mission card, settings card, stats bar, inspector with the agent FSM.
  - Event log, chart, outcome modal with lesson, benchmark of every model.
  - EN/ES.
- S8 — Animation, as the user asked: "para que lo agregues y lo animes".
  - Swarm: the graph with agents moving between nodes, substrate claims, chat messages flying between agents, vulnerabilities and locks, leaders.
  - Orca: a git graph with main and one lane per worktree moving through its lifecycle, commits, merges, conflicts, the human reviewer, and the coordinator sleeping or polling.
- S9 — Calibrate each scenario so the naive setup fails or scores low and the fixed setup earns 3 stars. Check it in the browser in EN and ES, and update README and help.

## Tasks

| ID | Specs | Route | Status | Commit |
|---|---|---|---|---|
| T1 | S1–S3 | inline | done | 758a54a |
| T2 | S4–S6 | inline | done | 8104333 |
| T3 | S7 | inline | done | feat(ui) commit |
| T4 | S8 | inline | done | feat(ui) commit |
| T5 | S9 | inline | done | feat(ui) commit |

Route evidence: one coherent feature written in sequence; no parallel units launched together, so no writer trigger.

## Log

- L1 (user, 2026-12-13): "hay nuevos conceptos como enjambre de agentes https://www.youtube.com/watch?v=EgFQXsGoC5Q&t=411s entonces eso es ideal para agregar al simulador y mis mismos casos de uso con orca https://jaimehernandez.dev/blog/2026-12-13-orca-flota-agentes-worktrees para que lo agregues y lo animes"
- L2 — Video facts (José Ramón Palanco, "Cómo funciona un enjambre de agentes de IA para hacer pentest", 2026-11-23, read from the auto captions):
  - The classic design is an orchestrator plus specialized agents with skills, run in a Kali container. Specializing them "sesga" the results; per Karpathy, less context is better.
  - The new design uses identical agents with no orchestrator.
  - Agents coordinate through a substrate: before acting, each checks whether someone is already doing it.
  - Findings go into a shared graph DB.
  - At 6:50, agents chat among themselves: one asks for a valid user ID, and whoever has it shares it. Stuck agents get ideas from the chat.
  - Second version: agents with leadership, whom the swarm can depose.
- L3 — Blog facts (Orca, user's own post):
  - One worktree per task, sharing one `.git`.
  - Lifecycle: Create → Work → Review → Publish → Archive.
  - `orca.yaml` keys: `scripts.setup`, `setupAgentStartupPolicy` (start-immediately default, or wait-for-setup), `worktree.sharedDirectories`.
  - The coordinator ends its turn and is woken when a worker reports, so no tokens burn while it waits. `worker_done` has outcome succeeded or failed. Nested worker depth is 4.
  - Defaults are permissive (skip confirmations); Manual mode is recommended.
  - Worktrees isolate during work, not at integration.
  - Use cases: feature split three ways, best of N, checkout QA with a coordinator, triage with precheck, Linear bot, Design Mode, `orca serve`, emulator.
- L4 (2026-12-14): Orca engine calibrated over seeds 1–6: fixed beats naive in every scenario (feature split 17★ vs 7★, best of N 17★ vs 15★, checkout QA 17★ vs 0★). Orca mixes its seed before mulberry32 because consecutive small seeds gave correlated early draws. Next: T3 UI integration.
- L5 (2026-12-14): UI integrated (missions 11–15, settings cards, stats, inspectors, outcome modals, benchmark for every model, EN/ES strings, help, README). Animations: swarm graph (agents moving over the attack surface, claim rings, chat messages flying, finding bursts, locks, keys, leader crowns, orchestrator links) and Orca git graph (main plus one lane per worktree, lifecycle segments, merges, event glyphs, shared-folder box, reviewer queue, sleeping or polling coordinator, disk). Verified in the browser in EN and ES at 800 px and 1440 px with no console errors; `npm run build` and 49 tests pass. Not done: re-recording docs/demo.mp4.
