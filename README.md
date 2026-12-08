# Agent FSM Simulator

A web app (React + TypeScript, Vite) that makes orchestrator/subagent behavior visible: every agent is a finite state machine, and you watch context fill up, compactions, delegation waves, loops and failures in real time.

The UI is bilingual (English / Español): use the **ES / EN** button in the top bar. The choice is remembered in the browser.

## Run

```bash
npm install
npm run dev     # http://localhost:5173
npm test        # engine, import and scanner tests
npm run build   # static bundle in dist/
npm run scan    # snapshot your local agent harness (see below)
```

## Simulate your own harness

`npm run scan` reads your local Claude Code, OpenCode and Codex CLI configuration and writes `harness-profile.json`. In the simulator, use **My harness → Import my harness** (or drop the file on the card) to run every mission with your real setup.

| Harness | What is read |
|---|---|
| Claude Code | `~/.claude/CLAUDE.md`, project `CLAUDE.md`, `skills/*/SKILL.md`, `agents/*.md`, `commands/**/*.md` (user + project), `settings.json` hooks and enabled plugins (with their skills/agents/commands/MCP), MCP servers from `~/.claude.json` and `.mcp.json` |
| OpenCode | `~/.config/opencode/opencode.json(c)` (mcp, agent, command, plugin), skill/agent/command folders, `AGENTS.md` |
| Codex CLI | `~/.codex/config.toml` (`[mcp_servers.*]`, `notify`), `AGENTS.md`, `prompts/*.md`, skills |

Options: `--project <dir>` (default: current folder), `--home <dir>`, `--out <file>`, `--stdout`.

**Privacy:** the profile holds names, counts and token estimates only (≈ characters / 4; for skills only the frontmatter metadata counts, as progressive disclosure loads it). It never stores file contents, env values, commands, URLs or absolute paths. The file is git-ignored, and the simulator reads it locally in the browser: nothing is uploaded.

With a profile loaded, the loadout sliders are locked to the measured counts and the startup-context breakdown uses the measured sizes. **Back to sliders** returns to manual mode.

Calibration matrix (naive vs tuned harness, per model):

```bash
CALIBRATE=1 MODELS=opus,sonnet,haiku,deepseek npx vitest run src/domain/calibrate.test.ts --silent=false
```

## How to play

1. Pick a **mission** (scenario). Each one starts with a *naive harness*, the classic mistake for that situation.
2. Tune the **loadout** (skills, MCP servers, plugins, subagent definitions, commands, mods, hooks) and the **harness** (delegation policy, auto-compaction, prompt caching, tool search, turn limit, budget).
3. Press Play and watch it. Earn ★ for finishing, ★ for staying under the cost goal, ★ for staying under the time goal.
4. **Benchmark** runs the same mission over 20 seeds for every model profile.

## What it models

| Concept | In the simulator |
|---|---|
| Agent lifecycle | One FSM shared by every agent (`src/domain/fsm.ts`). The engine can only move along declared transitions. |
| Context re-read per turn | Each model call bills the full context (startup + history) as input. |
| Startup cost of components | Tool schemas, skill metadata, plugins, CLAUDE.md (`src/domain/catalog.ts`). |
| Subagents | Fresh context + ~1.5k brief; only a ~2k summary returns. They cannot spawn subagents. |
| Compaction | History → ~10%, resets the cache, may lose a detail. |
| Context rot | Tool success drops past each model's *quality horizon*. |
| Tool overload | Selection degrades past each model's *tool capacity*. |
| Loops | 3 identical failures → `Looping`; escape depends on loop tendency or a loop-guard hook. |

## Fleet mode (missions 8–10)

Fleet missions model hundreds of delegated agents working off a task table in a database, inspired by the Grok Bot talk ([AI Engineer](https://www.youtube.com/watch?v=O_zcc6Xl12g)): release-triggered fuzzing, "one correction, one check", ~0.5% revert rate.

| Concept | In the simulator |
|---|---|
| Task table | Each row has its own FSM: `pending → claimed → checking → merged / reverted / dead` (`src/domain/fleet.ts`). |
| Dispatcher | Code queue (`SKIP LOCKED`) or an LLM that reads every report into its context and can overflow. |
| Claims | Atomic `UPDATE … RETURNING` vs racy read-then-update (duplicate work). |
| Leases | Crashed agents strand rows unless a lease + heartbeat returns them to the queue. |
| Retries | Max attempts, then dead letter; unlimited retries let poison rows burn budget. |
| Rate limits | Provider tokens/minute; cache reads don't count. Naive 429 retries get the fleet blocked; backoff doesn't. |
| Checks | A recurring mistake handled by nothing, a prose rule in every prompt, or a lint rule (one correction, one check). CI catches most bugs. |
| Reverts | Escaped bugs and mistakes get reverted after merge; the goal caps the revert rate. |

| Mission | Rows | Goals | Naive setup |
|---|---|---|---|
| Release fuzz swarm | 300 | ≥85% delivered, ≤$60, ≤5% reverts | no backoff, no checks |
| One correction, one check | 200 | ≥90% delivered, ≤$30, ≤2% reverts | prose rule instead of a lint rule |
| 1000 tasks in the database | 1000 | ≥95% delivered, ≤$150, ≤3% reverts | LLM dispatcher, racy claims, no lease, unlimited retries, no backoff |

Click a cell in the grid to inspect its row history and its latest agent. A 1000-agent run takes ~20 ms in TypeScript, so the engine doesn't need Rust/WASM yet.

## Honesty note on the numbers

Each profile is tagged *official*, *reported* or *hypothetical*.

| Family | Models | Source |
|---|---|---|
| Anthropic | Fable 5.2, Opus 5.5, Sonnet 5.5, Haiku 5.5 | [Claude models overview](https://platform.claude.com/docs/en/about-claude/models) — official |
| OpenAI | GPT-6.2 Astra, GPT-6.2 Sol | [OpenAI models](https://developers.openai.com/api/docs/models) — reported |
| Google | Gemini 3.1 Pro, Gemini 3.8 Flash | [Gemini API pricing (aggregator)](https://www.morphllm.com/gemini-api-pricing) — reported; 1M vs 2M context is disputed |
| Chinese labs | GLM 5.4, Kimi K3.1 Pro, Qwen 3.8 Max, DeepSeek V4.1 Flash, MiniMax M3 | [Z.ai pricing](https://docs.z.ai/guides/overview/pricing), [devtk.ai](https://devtk.ai/en/blog/chinese-ai-models-api-pricing-2026/), [convika.com](https://convika.com/guides/chinese-ai-models/) — reported |
| Teaching | Small 128K | hypothetical, to show overflow |

- OpenAI and Gemini profiles include their long-context price tier (higher price per token above a prompt size).
- Every non-official number can be edited in the *Model lab*. Check the vendor docs before drawing conclusions.
- Reliability, loop tendency, brief quality, speed, quality horizon and tool capacity are **game assumptions** chosen to show the dynamics. They are not benchmark results.

Component categories follow [claude-code-templates](https://github.com/davila7/claude-code-templates) / [aitmpl.com](https://www.aitmpl.com/).

## Layout

```
src/
  domain/          pure simulation, no DOM (tested)
    fsm.ts         states + transitions
    engine.ts      tick-based simulation
    models.ts      model profiles
    catalog.ts     loadout components, harness settings, token costs
    scenarios.ts   missions, naive setups, challenges
    fleet.ts       fleet mode: task table, dispatcher, leases, rate limits, fleet missions
    benchmark.ts   multi-seed runs
    harness.ts     harness-profile schema, validation, loadout mapping
  app/             React UI (components, hooks); the engine stays framework-free
    useSimulation.ts  drives any run (solo or fleet) on its clock; re-renders panels ~8×/s
    components/       top bar, left cards, stage, chart, log, FSM panel, inspector, modals
  ui/              canvas renderers (agent tree, fleet grid, FSM diagram, charts) + i18n dictionary
scripts/
  scan-harness.mjs local harness scanner (Node, no dependencies)
```
